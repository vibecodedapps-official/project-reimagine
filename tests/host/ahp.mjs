// A client of the agent host of Visual Studio Code (Agent Host Protocol 1.2.0), with no dependencies.
// startWindow opens an Agents window on a scratch profile and connects to its own agent host;
// startHost starts a standalone `code agent host`. Both stop every process they started.
import { spawn, spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { connect as netConnect } from 'node:net';
import { delimiter, join, resolve } from 'node:path';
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

// A fault of the plugin under test (its install, or its script in a case's setup), which the runner turns into "failed".
export class PluginFault extends Error {
  constructor(reason) { super(reason); this.reason = reason; }
}

// Reads the token once and removes every token variable from env (the runner's own process.env), so no child of the runner
// inherits one. Returns the token, or undefined.
export function takeSecrets(env) {
  let token;
  for (const k of Object.keys(env)) {
    if (!SECRET_VARS.includes(k.toUpperCase())) continue;
    if (k.toUpperCase() === 'HOST_TEST_GITHUB_TOKEN') token = env[k];
    delete env[k];
  }
  return token;
}

// The environment a window or host starts from: the caller's, with every token variable and every COPILOT_ variable removed and
// the scratch homes set. A COPILOT_ variable of the caller can name another model, provider or skills folder for the host.
export function hostEnv(base, dirs) {
  const env = { ...base };
  for (const k of Object.keys(env)) if (SECRET_VARS.includes(k.toUpperCase()) || k.toUpperCase().startsWith('COPILOT_')) delete env[k];
  env.COPILOT_HOME = dirs.copilotHome;
  env.COPILOT_CACHE_HOME = dirs.copilotCache;
  if (dirs.temp) { env.TEMP = dirs.temp; env.TMP = dirs.temp; }
  // A session's shell inherits the window's environment, so an empty gh config keeps the owner's stored gh login from it.
  if (dirs.ghConfig) env.GH_CONFIG_DIR = dirs.ghConfig;
  // A folder put first on the search path, under every name the base environment gives it (Path on Windows).
  if (dirs.bin) { const keys = Object.keys(env).filter((x) => x.toUpperCase() === 'PATH'); for (const k of keys.length ? keys : ['PATH']) env[k] = dirs.bin + delimiter + (env[k] ?? ''); }
  return env;
}

function scratchDirs(root, names) {
  const dirs = {};
  for (const [k, n] of Object.entries(names)) { dirs[k] = join(root, n); mkdirSync(dirs[k], { recursive: true }); }
  return dirs;
}

// The process table as { pid, ppid, created }, created being the start time as a Windows file time.
export function processTable() {
  if (process.platform !== 'win32') return [];
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    'Get-CimInstance Win32_Process | ForEach-Object { "$($_.ProcessId) $($_.ParentProcessId) $(if ($_.CreationDate) { $_.CreationDate.ToFileTimeUtc() } else { 0 })" }'], { encoding: 'utf8', windowsHide: true });
  return String(r.stdout ?? '').split(/\r?\n/).map((l) => l.trim().split(' ')).filter((x) => x.length === 3).map(([pid, ppid, created]) => ({ pid: Number(pid), ppid: Number(ppid), created: created }));
}

// The process the harness started, by its id and start time, read once at spawn; null when it is already gone.
export function recordRoot(pid) {
  for (let i = 0; i < 10 && pid; i++) {
    const p = processTable().find((x) => x.pid === pid);
    if (p) return { pid, created: p.created };
  }
  return null;
}

// The root and every process descended from it, walked by parent id, or nothing when the root's id now belongs to a process
// with another start time (or none): a child counts only when it started no earlier than its parent, so a reused id is never
// taken for the harness's.
export function descendants(procs, root) {
  if (!root) return [];
  const start = procs.find((p) => p.pid === root.pid && p.created === root.created);
  if (!start) return [];
  const out = [start], seen = new Set([start.pid]);
  const queue = [start];
  while (queue.length) {
    const parent = queue.shift();
    for (const p of procs) {
      if (p.ppid !== parent.pid || seen.has(p.pid) || BigInt(p.created) < BigInt(parent.created)) continue;
      seen.add(p.pid); out.push(p); queue.push(p);
    }
  }
  return out;
}

// Stops the root and its descendants, and returns them, so survivors() can look for any still alive.
export function killTree(root) {
  if (!root) return [];
  if (process.platform !== 'win32') { try { process.kill(root.pid, 'SIGKILL'); } catch { /* gone */ } return []; }
  const tree = descendants(processTable(), root);
  if (tree.length) spawnSync('taskkill', ['/F', ...tree.flatMap((p) => ['/PID', String(p.pid)])], { stdio: 'ignore', windowsHide: true });
  return tree;
}

// The processes of a killed tree that are still alive with the same start time.
export function survivors(tree) {
  if (!tree?.length) return [];
  const now = processTable();
  return tree.filter((p) => now.some((x) => x.pid === p.pid && x.created === p.created)).map((p) => String(p.pid));
}

function readEntries(entriesDir) {
  if (!existsSync(entriesDir)) return [];
  return readdirSync(entriesDir).filter((n) => n.endsWith('.json')).map((n) => {
    try { return JSON.parse(readFileSync(join(entriesDir, n), 'utf8')); } catch { return undefined; }
  }).filter(Boolean);
}

// Starts a standalone agent host on scratch folders under root and resolves once its endpoint is registered.
// The connection token file is written with mode 0600 inside root and deleted by stop().
export async function startHost({ tunnel = TUNNEL_EXE, root, cliDir, bin, env = process.env, timeoutMs = 300000, onStart }) {
  const dirs = scratchDirs(root, { udd: 'udd', sdd: 'sdd', copilotHome: 'copilot-home', copilotCache: 'copilot-cache', temp: 'temp', ghConfig: 'gh-config' });
  const cli = cliDir ?? join(root, 'cli');
  mkdirSync(cli, { recursive: true });
  const tokenFile = join(root, 'connection-token');
  writeFileSync(tokenFile, randomBytes(24).toString('hex'), { mode: 0o600 });
  rmSync(join(dirs.udd, 'agent-host', 'local-endpoint', 'entries'), { recursive: true, force: true });
  const child = spawn(tunnel, ['agent', 'host', '--new-instance', '--foreground', '--port', '0', '--connection-token-file', tokenFile,
    '--user-data-dir', dirs.udd, '--server-data-dir', dirs.sdd, '--cli-data-dir', cli],
  { env: hostEnv(env, { ...dirs, bin }), stdio: ['ignore', 'ignore', 'ignore'], windowsHide: true });
  let spawnError;
  child.on('error', (e) => { spawnError = e; });
  const rootProc = recordRoot(child.pid);
  const h = { tree: [] };
  const stop = () => { h.tree = killTree(rootProc); rmSync(tokenFile, { force: true }); };
  // The caller gets the handle before the endpoint is there, so it can stop a host that is still starting.
  onStart?.(Object.assign(h, { stop }));
  try {
    const entries = join(dirs.udd, 'agent-host', 'local-endpoint', 'entries');
    for (const deadline = Date.now() + timeoutMs; Date.now() < deadline;) {
      if (spawnError) throw new NotShown('missing host: ' + spawnError.message);
      if (child.exitCode !== null) throw new NotShown('missing host: the agent host exited with ' + child.exitCode + ' before it published an endpoint');
      const e = readEntries(entries).find((x) => x.endpoint?.type === 'tcp');
      if (e) {
        const token = readFileSync(tokenFile, 'utf8');
        return Object.assign(h, { mode: 'standalone', child, dirs, entry: { pid: e.pid, protocolVersion: e.protocolVersion, type: e.type },
          socket: () => new WebSocket('ws://127.0.0.1:' + e.endpoint.port + '?tkn=' + encodeURIComponent(token)), stop });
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
export async function startWindow({ code = CODE_EXE, root, folder, bin, env = process.env, timeoutMs = 120000, onStart }) {
  const dirs = scratchDirs(root, { udd: 'udd', extensions: 'extensions', copilotHome: 'copilot-home', copilotCache: 'copilot-cache', temp: 'temp', ghConfig: 'gh-config' });
  // An entry left by an earlier window of this scratch profile names a pipe that is gone.
  rmSync(join(dirs.udd, 'agent-host', 'local-endpoint', 'entries'), { recursive: true, force: true });
  const child = spawn(code, ['--user-data-dir', dirs.udd, '--extensions-dir', dirs.extensions, '--agents', folder], { env: hostEnv(env, { ...dirs, bin }), stdio: 'ignore' });
  let spawnError;
  child.on('error', (e) => { spawnError = e; });
  // The window's agent host and every session's processes are descendants of the window's process.
  const rootProc = recordRoot(child.pid);
  const h = { tree: [] };
  const stop = () => { h.tree = killTree(rootProc); };
  onStart?.(Object.assign(h, { stop }));
  try {
    const entries = join(dirs.udd, 'agent-host', 'local-endpoint', 'entries');
    for (const deadline = Date.now() + timeoutMs; Date.now() < deadline;) {
      if (spawnError) throw new NotShown('missing host: ' + spawnError.message);
      const e = readEntries(entries).find((x) => x.type === 'editor' && x.endpoint?.type === 'socket');
      if (e) return Object.assign(h, { mode: 'window', child, dirs, entry: { pid: e.pid, protocolVersion: e.protocolVersion, type: e.type }, socket: () => pipeSocket(e.endpoint.path, e.connectionToken), stop });
      await sleep(500);
    }
    throw new NotShown('the window published no endpoint');
  } catch (e) { stop(); throw e; }
}

// Connects, initializes and returns call, dispatch, waitFor and the list of received actions.
// A closed connection rejects every pending call and waiter, so nothing hangs until its timeout.
export async function connect(ws, { name = 'project-reimagine-host-tests', onAction, handshakeMs = 10000 } = {}) {
  await new Promise((res, rej) => {
    const timer = setTimeout(() => fail(new NotShown('protocol error: no WebSocket handshake in ' + handshakeMs + ' ms')), handshakeMs);
    const fail = (e) => { clearTimeout(timer); try { ws.close(); } catch { /* closed */ } rej(e); };
    ws.onopen = () => { clearTimeout(timer); res(); };
    ws.onerror = (e) => fail(new NotShown('protocol error: could not connect to the agent host: ' + (e.message ?? e.type)));
    ws.onclose = (ev) => fail(new NotShown('protocol error: the connection closed before the handshake: ' + (ev?.reason || 'closed')));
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
    if (msg.method === 'action') {
      const a = { channel: msg.params.channel, serverSeq: msg.params.serverSeq, ...msg.params.action, at: Date.now() };
      actions.push(a);
      onAction?.(a);
      for (const w of [...waiters]) w(a);
      return;
    }
    // A request of the host, whose ids count apart from this client's. The host closes a client it hears nothing from for
    // 30 seconds, so its ping gets an answer; any other request is refused.
    if (msg.method !== undefined) {
      if (msg.id !== undefined) ws.send(JSON.stringify(msg.method === 'ping' ? { jsonrpc: '2.0', id: msg.id, result: {} } : { jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'method not found: ' + msg.method } }));
      return;
    }
    if (msg.id !== undefined && pending.has(msg.id)) { const p = pending.get(msg.id); pending.delete(msg.id); p(msg); }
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
