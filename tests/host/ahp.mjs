// A client of the agent host of Visual Studio Code (Agent Host Protocol 1.2.0), with no dependencies.
// startWindow opens an Agents window on a scratch profile and connects to its own agent host;
// startHost starts a standalone `code agent host`. Both stop every process they started.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { connect as netConnect } from 'node:net';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const PROTOCOL_VERSION = '1.2.0';
// The per-user install of Visual Studio Code on Windows; --code and --tunnel of the runner name another.
const VSCODE_DIR = join(process.env.LOCALAPPDATA ?? '', 'Programs', 'Microsoft VS Code');
export const CODE_EXE = join(VSCODE_DIR, 'Code.exe');
export const TUNNEL_EXE = join(VSCODE_DIR, 'bin', 'code-tunnel.exe');
export const SECRET_VARS = ['HOST_TEST_GITHUB_TOKEN', 'GH_TOKEN', 'GITHUB_TOKEN', 'COPILOT_GITHUB_TOKEN'];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// An error the runner turns into "not shown: <reason>".
export class NotShown extends Error {
  constructor(reason) { super(reason); this.reason = reason; }
}

// The environment a window or host starts from: the caller's, with every token variable removed and the scratch homes set.
export function hostEnv(base, dirs) {
  const env = { ...base };
  for (const k of Object.keys(env)) if (SECRET_VARS.includes(k.toUpperCase())) delete env[k];
  env.COPILOT_HOME = dirs.copilotHome;
  env.COPILOT_CACHE_HOME = dirs.copilotCache;
  if (dirs.temp) { env.TEMP = dirs.temp; env.TMP = dirs.temp; }
  return env;
}

function scratchDirs(root, names) {
  const dirs = {};
  for (const [k, n] of Object.entries(names)) { dirs[k] = join(root, n); mkdirSync(dirs[k], { recursive: true }); }
  return dirs;
}

// Kills the process tree of pid, then any process whose command line holds one of the marks (scratch paths of this run only).
export function killTree(pid, marks = []) {
  if (process.platform !== 'win32') { try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } return; }
  if (pid) spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' });
  if (!marks.length) return;
  const likes = marks.map((m) => resolve(m).replace(/\//g, '\\').replace(/'/g, "''"));
  const filter = likes.map((m) => "$_.CommandLine -like '*" + m + "*'").join(' -or ');
  const script = "Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne " + process.pid + " -and $_.ProcessId -ne $PID -and $_.CommandLine -and (" + filter + ") } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue; $_.ProcessId }";
  for (let i = 0; i < 3; i++) {
    const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' });
    if (!String(r.stdout ?? '').trim()) return;
    spawnSync('powershell.exe', ['-NoProfile', '-Command', 'Start-Sleep -Milliseconds 800']);
  }
}

// Processes still alive whose command line holds a mark; the runner reports them.
export function survivors(marks) {
  if (process.platform !== 'win32' || !marks.length) return [];
  const likes = marks.map((m) => resolve(m).replace(/\//g, '\\').replace(/'/g, "''"));
  const filter = likes.map((m) => "$_.CommandLine -like '*" + m + "*'").join(' -or ');
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    "Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne " + process.pid + " -and $_.ProcessId -ne $PID -and $_.CommandLine -and (" + filter + ") } | ForEach-Object { '' + $_.ProcessId + ' ' + $_.Name }"], { encoding: 'utf8' });
  return String(r.stdout ?? '').split(/\r?\n/).filter(Boolean);
}

function readEntries(entriesDir) {
  if (!existsSync(entriesDir)) return [];
  return readdirSync(entriesDir).filter((n) => n.endsWith('.json')).map((n) => {
    try { return JSON.parse(readFileSync(join(entriesDir, n), 'utf8')); } catch { return undefined; }
  }).filter(Boolean);
}

// Starts a standalone agent host on scratch folders under root and resolves once its endpoint is registered.
// The connection token file is written with mode 0600 inside root and deleted by stop().
export async function startHost({ tunnel = TUNNEL_EXE, root, cliDir, env = process.env, timeoutMs = 300000 }) {
  const dirs = scratchDirs(root, { udd: 'udd', sdd: 'sdd', copilotHome: 'copilot-home', copilotCache: 'copilot-cache', temp: 'temp' });
  const cli = cliDir ?? join(root, 'cli');
  mkdirSync(cli, { recursive: true });
  const tokenFile = join(root, 'connection-token');
  writeFileSync(tokenFile, randomBytes(24).toString('hex'), { mode: 0o600 });
  rmSync(join(dirs.udd, 'agent-host', 'local-endpoint', 'entries'), { recursive: true, force: true });
  const child = spawn(tunnel, ['agent', 'host', '--new-instance', '--foreground', '--port', '0', '--connection-token-file', tokenFile,
    '--user-data-dir', dirs.udd, '--server-data-dir', dirs.sdd, '--cli-data-dir', cli],
  { env: hostEnv(env, dirs), stdio: ['ignore', 'ignore', 'ignore'], windowsHide: true });
  let spawnError;
  child.on('error', (e) => { spawnError = e; });
  const marks = [dirs.udd, dirs.sdd, dirs.copilotHome];
  const stop = () => { killTree(child.pid, marks); rmSync(tokenFile, { force: true }); };
  try {
    const entries = join(dirs.udd, 'agent-host', 'local-endpoint', 'entries');
    for (const deadline = Date.now() + timeoutMs; Date.now() < deadline;) {
      if (spawnError) throw new NotShown('missing host: ' + spawnError.message);
      if (child.exitCode !== null) throw new NotShown('missing host: the agent host exited with ' + child.exitCode + ' before it published an endpoint');
      const e = readEntries(entries).find((x) => x.endpoint?.type === 'tcp');
      if (e) {
        const token = readFileSync(tokenFile, 'utf8');
        return { mode: 'standalone', child, dirs, marks, entry: { pid: e.pid, protocolVersion: e.protocolVersion, type: e.type },
          socket: () => new WebSocket('ws://127.0.0.1:' + e.endpoint.port + '?tkn=' + encodeURIComponent(token)), stop };
      }
      await sleep(500);
    }
    throw new NotShown('missing host: the agent host published no endpoint in ' + timeoutMs / 1000 + ' seconds');
  } catch (e) { stop(); throw e; }
}

// A WebSocket client over a named pipe or a Unix socket, which the built-in WebSocket does not take: text frames only,
// fragments joined, pings answered, no extension offered. It has the members connect() uses.
export function pipeSocket(path, token, { maskKey } = {}) {
  const sock = netConnect(path), ws = { onopen: null, onerror: null, onmessage: null, onclose: null };
  let buf = Buffer.alloc(0), open = false, parts = [], closed = false;
  const frame = (op, payload) => sock.write(encodeFrame(op, payload, maskKey ?? randomBytes(4)));
  const fireClose = (why) => { if (!closed) { closed = true; ws.onclose?.({ reason: why }); } };
  sock.on('connect', () => sock.write('GET /?tkn=' + encodeURIComponent(token) + ' HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: ' + randomBytes(16).toString('base64') + '\r\nSec-WebSocket-Version: 13\r\n\r\n'));
  sock.on('error', (e) => { if (!open) ws.onerror?.(e); fireClose(e.message); });
  sock.on('close', () => fireClose('the socket closed'));
  sock.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    if (!open) {
      const end = buf.indexOf('\r\n\r\n');
      if (end < 0) return;
      const status = buf.subarray(0, end).toString('latin1').split('\r\n')[0];
      buf = buf.subarray(end + 4);
      if (!/^HTTP\/1\.1 101/.test(status)) { ws.onerror?.(new Error('the upgrade was answered with: ' + status)); sock.destroy(); return; }
      open = true; ws.onopen?.();
    }
    for (;;) {
      const f = decodeFrame(buf);
      if (!f) return;
      buf = buf.subarray(f.length);
      if (f.op === 9) frame(10, f.payload);
      else if (f.op === 8) { sock.end(); fireClose('the server closed the connection'); }
      else if (f.op === 0 || f.op === 1 || f.op === 2) {
        parts.push(f.payload);
        if (f.fin) { const data = Buffer.concat(parts).toString('utf8'); parts = []; ws.onmessage?.({ data }); }
      }
    }
  });
  ws.send = (text) => frame(1, Buffer.from(text, 'utf8'));
  ws.close = () => { try { frame(8, Buffer.alloc(0)); } catch { /* already closed */ } sock.end(); };
  return ws;
}

// One client frame (always masked, as RFC 6455 requires of a client).
export function encodeFrame(op, payload, mask) {
  const n = payload.length;
  let head;
  if (n < 126) head = Buffer.from([0x80 | op, 0x80 | n]);
  else if (n < 65536) head = Buffer.from([0x80 | op, 0xfe, n >> 8, n & 255]);
  else { head = Buffer.alloc(10); head[0] = 0x80 | op; head[1] = 0xff; head.writeBigUInt64BE(BigInt(n), 2); }
  const body = Buffer.from(payload);
  for (let i = 0; i < n; i++) body[i] ^= mask[i & 3];
  return Buffer.concat([head, Buffer.from(mask), body]);
}

// The first whole frame at the start of buf, unmasked, or undefined when buf holds less than one frame.
export function decodeFrame(buf) {
  if (buf.length < 2) return undefined;
  let n = buf[1] & 127, at = 2;
  const masked = (buf[1] & 0x80) !== 0;
  if (n === 126) { if (buf.length < 4) return undefined; n = buf.readUInt16BE(2); at = 4; }
  else if (n === 127) { if (buf.length < 10) return undefined; n = Number(buf.readBigUInt64BE(2)); at = 10; }
  const maskAt = at;
  if (masked) at += 4;
  if (buf.length < at + n) return undefined;
  let payload = buf.subarray(at, at + n);
  if (masked) { payload = Buffer.from(payload); for (let i = 0; i < n; i++) payload[i] ^= buf[maskAt + (i & 3)]; }
  return { fin: (buf[0] & 0x80) !== 0, op: buf[0] & 15, payload, length: at + n };
}

// Starts an Agents window on a scratch profile under root and resolves once its own agent host has published an endpoint.
export async function startWindow({ code = CODE_EXE, root, folder, env = process.env, timeoutMs = 120000 }) {
  const dirs = scratchDirs(root, { udd: 'udd', copilotHome: 'copilot-home', copilotCache: 'copilot-cache', temp: 'temp' });
  // An entry left by an earlier window of this scratch profile names a pipe that is gone.
  rmSync(join(dirs.udd, 'agent-host', 'local-endpoint', 'entries'), { recursive: true, force: true });
  const child = spawn(code, ['--user-data-dir', dirs.udd, '--agents', folder], { env: hostEnv(env, dirs), stdio: 'ignore' });
  let spawnError;
  child.on('error', (e) => { spawnError = e; });
  const marks = [dirs.udd, dirs.copilotHome];
  const stop = () => killTree(child.pid, marks);
  try {
    const entries = join(dirs.udd, 'agent-host', 'local-endpoint', 'entries');
    for (const deadline = Date.now() + timeoutMs; Date.now() < deadline;) {
      if (spawnError) throw new NotShown('missing host: ' + spawnError.message);
      const e = readEntries(entries).find((x) => x.type === 'editor' && x.endpoint?.type === 'socket');
      if (e) return { mode: 'window', child, dirs, marks, entry: { pid: e.pid, protocolVersion: e.protocolVersion, type: e.type }, socket: () => pipeSocket(e.endpoint.path, e.connectionToken), stop };
      await sleep(500);
    }
    throw new NotShown('the window published no endpoint');
  } catch (e) { stop(); throw e; }
}

// Connects, initializes and returns call, dispatch, waitFor and the list of received actions.
// A closed connection rejects every pending call and waiter, so nothing hangs until its timeout.
export async function connect(ws, { name = 'project-reimagine-host-tests', onAction } = {}) {
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = (e) => rej(new NotShown('protocol error: could not connect to the agent host: ' + (e.message ?? e.type)));
  });
  let id = 0, clientSeq = 0, closedWhy;
  const pending = new Map(), actions = [], waiters = new Set();
  const fail = (why) => {
    closedWhy = why;
    for (const [, p] of pending) p({ error: { message: 'the connection closed: ' + why } });
    pending.clear();
    for (const w of [...waiters]) w(undefined, why);
  };
  ws.onclose = (ev) => fail(ev?.reason || 'closed');
  ws.onerror = () => {};
  ws.onmessage = (ev) => {
    let msg;
    try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8')); } catch { return; }
    if (msg.id !== undefined && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); p(msg); return; }
    if (msg.method === 'action') {
      const a = { channel: msg.params.channel, serverSeq: msg.params.serverSeq, ...msg.params.action, at: Date.now() };
      actions.push(a);
      onAction?.(a);
      for (const w of [...waiters]) w(a);
    }
  };
  const call = (method, params, ms = 60000) => new Promise((res, rej) => {
    if (closedWhy) return rej(new NotShown('protocol error: ' + method + ' after the connection closed: ' + closedWhy));
    const my = ++id;
    const timer = setTimeout(() => { pending.delete(my); rej(new NotShown('timeout: ' + method + ' gave no reply in ' + ms + ' ms')); }, ms);
    pending.set(my, (msg) => { clearTimeout(timer); msg.error ? rej(new NotShown('protocol error: ' + method + ': ' + msg.error.message)) : res(msg.result); });
    ws.send(JSON.stringify({ jsonrpc: '2.0', id: my, method, params }));
  });
  const dispatch = (channel, action) => ws.send(JSON.stringify({ jsonrpc: '2.0', method: 'dispatchAction', params: { channel, clientSeq: ++clientSeq, action } }));
  // The first action from index from on that test accepts, waiting up to ms for it.
  const waitFor = (test, ms, from = 0) => new Promise((res, rej) => {
    const hit = actions.slice(from).find(test);
    if (hit) return res(hit);
    if (closedWhy) return rej(new NotShown('protocol error: the connection closed: ' + closedWhy));
    const w = (a, why) => {
      if (why) { clearTimeout(timer); waiters.delete(w); rej(new NotShown('protocol error: the connection closed: ' + why)); return; }
      if (test(a)) { clearTimeout(timer); waiters.delete(w); res(a); }
    };
    const timer = setTimeout(() => { waiters.delete(w); rej(new NotShown('timeout: no matching action in ' + ms + ' ms')); }, ms);
    waiters.add(w);
  });
  const clientId = name + '-' + process.pid + '-' + randomUUID().slice(0, 8);
  const init = await call('initialize', { channel: 'ahp-root://', protocolVersions: [PROTOCOL_VERSION], clientId, clientInfo: { name, version: '1' }, initialSubscriptions: ['ahp-root://'] });
  return { ws, call, dispatch, waitFor, actions, init, clientId, close: () => ws.close() };
}

export const fileUri = (path) => pathToFileURL(path).href;
export const newSessionUri = () => 'ahp-session:/' + randomUUID();
