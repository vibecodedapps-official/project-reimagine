// Tests of the host-test parts that need no host. Run: node --test tests/host/unit.test.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { NotShown, connect, decodeFrame, encodeFrame, hostEnv, pipeSocket } from './ahp.mjs';
import { CASES as CASES8, OLD_BLOCK, listedSkills, parseBlock, planLines, scriptCalls } from './item8.mjs';
import { findSecret, hookReason, inputAnswers, matchRule, mayRun, overBudget, sumUsage, verdict } from './lib.mjs';
import { callFacts, caseIds, parseEvents } from './run.mjs';

const pipePath = (name) => (process.platform === 'win32' ? '\\\\.\\pipe\\' + name + '-' + process.pid : join(tmpdir(), name + '-' + process.pid + '.sock'));

// A minimal WebSocket server: answers the upgrade, records what the client sent, and lets the test write raw frames.
function wsServer(path) {
  const got = { request: '', frames: [] };
  let sock, resolveConn;
  const conn = new Promise((r) => { resolveConn = r; });
  const server = createServer((s) => {
    sock = s;
    let buf = Buffer.alloc(0), upgraded = false;
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (!upgraded) {
        const end = buf.indexOf('\r\n\r\n');
        if (end < 0) return;
        got.request = buf.subarray(0, end).toString('latin1');
        buf = buf.subarray(end + 4);
        upgraded = true;
        s.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n');
        resolveConn(s);
      }
      for (let f; (f = decodeFrame(buf));) { buf = buf.subarray(f.length); got.frames.push(f); }
    });
  });
  return { got, conn, listen: () => new Promise((r) => server.listen(path, r)), close: () => { sock?.destroy(); server.close(); } };
}

// A server frame: unmasked, as a server sends.
const serverFrame = (op, payload, fin = true) => {
  const n = payload.length;
  const head = n < 126 ? Buffer.from([(fin ? 0x80 : 0) | op, n]) : n < 65536 ? Buffer.from([(fin ? 0x80 : 0) | op, 126, n >> 8, n & 255])
    : (() => { const h = Buffer.alloc(10); h[0] = (fin ? 0x80 : 0) | op; h[1] = 127; h.writeBigUInt64BE(BigInt(n), 2); return h; })();
  return Buffer.concat([head, payload]);
};

describe('WebSocket framing', () => {
  test('a client frame is masked with the given key', () => {
    assert.deepEqual([...encodeFrame(1, Buffer.from('hi'), Buffer.from([1, 2, 3, 4]))], [0x81, 0x82, 1, 2, 3, 4, 0x69, 0x6b]);
  });
  test('a 300-byte payload takes the 16-bit length form', () => {
    const f = encodeFrame(1, Buffer.alloc(300, 0x61), Buffer.from([0, 0, 0, 0]));
    assert.deepEqual([...f.subarray(0, 4)], [0x81, 0xfe, 0x01, 0x2c]);
    assert.equal(f.length, 308);
  });
  test('decodeFrame unmasks and waits for a whole frame', () => {
    const f = encodeFrame(1, Buffer.from('hello'), Buffer.from([9, 8, 7, 6]));
    assert.equal(decodeFrame(f.subarray(0, 5)), undefined);
    const d = decodeFrame(f);
    assert.equal(d.payload.toString(), 'hello');
    assert.equal(d.op, 1);
    assert.equal(d.length, 11);
  });

  test('over a local pipe: token in the upgrade, short, 16-bit and 64-bit lengths, fragments, ping and send', async () => {
    const path = pipePath('ahp-unit-frames');
    const srv = wsServer(path);
    await srv.listen();
    after(() => srv.close());
    const ws = pipeSocket(path, 'tok en', { maskKey: Buffer.from([1, 2, 3, 4]) });
    const messages = [];
    const opened = new Promise((r) => { ws.onopen = r; });
    ws.onmessage = (ev) => messages.push(ev.data);
    const s = await srv.conn;
    await opened;
    assert.match(srv.got.request, /^GET \/\?tkn=tok%20en HTTP\/1\.1\r\n/);
    s.write(serverFrame(1, Buffer.from('short')));
    s.write(serverFrame(1, Buffer.alloc(300, 0x62)));
    s.write(serverFrame(1, Buffer.alloc(70000, 0x63)));
    s.write(serverFrame(1, Buffer.from('frag'), false));
    s.write(serverFrame(0, Buffer.from('ment'), true));
    s.write(serverFrame(9, Buffer.from('p')));
    ws.send('from client');
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(messages.length, 4);
    assert.equal(messages[0], 'short');
    assert.equal(messages[1], 'b'.repeat(300));
    assert.equal(messages[2].length, 70000);
    assert.equal(messages[3], 'fragment');
    // The client's send and its answer to the ping race each other, so their order is not checked.
    const ops = srv.got.frames.map((f) => [f.op, f.payload.toString()]).sort((x, y) => x[0] - y[0]);
    assert.deepEqual(ops, [[1, 'from client'], [10, 'p']]);
    ws.close();
  });

  test('connect initializes, and a closed connection fails a pending call as not shown', async () => {
    const path = pipePath('ahp-unit-connect');
    const srv = wsServer(path);
    await srv.listen();
    after(() => srv.close());
    const ws = pipeSocket(path, 't');
    const pending = connect(ws);
    const s = await srv.conn;
    await new Promise((r) => setTimeout(r, 100));
    const init = JSON.parse(srv.got.frames[0].payload.toString());
    assert.equal(init.method, 'initialize');
    assert.equal(init.params.channel, 'ahp-root://');
    assert.deepEqual(init.params.protocolVersions, ['1.2.0']);
    s.write(serverFrame(1, Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: init.id, result: { protocolVersion: '1.2.0', serverSeq: 0, snapshots: [] } }))));
    const c = await pending;
    assert.equal(c.init.protocolVersion, '1.2.0');
    s.write(serverFrame(1, Buffer.from(JSON.stringify({ jsonrpc: '2.0', method: 'action', params: { channel: 'ahp-chat:/1', serverSeq: 1, action: { type: 'chat/turnComplete', turnId: 't' } } }))));
    const a = await c.waitFor((x) => x.type === 'chat/turnComplete', 1000);
    assert.equal(a.channel, 'ahp-chat:/1');
    const call = c.call('subscribe', { channel: 'ahp-root://' }, 5000);
    await new Promise((r) => setTimeout(r, 100));
    s.destroy();
    await assert.rejects(call, (e) => e instanceof NotShown && /^protocol error: subscribe: the connection closed/.test(e.reason));
  });
});

describe('prompt rules', () => {
  const rules = [
    { id: 'git commit', tool: /^powershell$/, command: /^\s*git\s+commit\b/, answer: 'approve' },
    { id: 'hook asks', tool: /^powershell$/, text: /missing\.md[\s\S]*could not be read/, answer: 'approve' },
    { id: 'git push', tool: /^powershell$/, command: /^\s*git\s+push\b/, answer: 'deny' },
    { id: 'form', kind: 'input', text: /color/, answer: { color: { state: 'submitted', value: { kind: 'text', value: 'red' } } } },
  ];
  test('a prompt is matched by its content, whatever comes first', () => {
    assert.equal(matchRule({ kind: 'tool', toolName: 'powershell', command: 'git push origin HEAD', text: '' }, rules).id, 'git push');
    assert.equal(matchRule({ kind: 'tool', toolName: 'powershell', command: 'git commit -m x', text: '' }, rules).id, 'git commit');
  });
  test("a hook's reason text is matched", () => {
    assert.equal(matchRule({ kind: 'tool', toolName: 'powershell', command: 'gh pr comment 1', text: 'rules: C:\\r\\missing.md could not be read, so' }, rules).id, 'hook asks');
  });
  test('every matcher a rule names must match', () => {
    assert.equal(matchRule({ kind: 'tool', toolName: 'bash', command: 'git commit -m x', text: '' }, rules), undefined);
  });
  test('a prompt no rule matches gets no rule', () => {
    assert.equal(matchRule({ kind: 'tool', toolName: 'powershell', command: 'rm -rf x', text: '' }, rules), undefined);
  });
  test('a question is matched only by input rules', () => {
    assert.equal(matchRule({ kind: 'input', text: 'pick a color' }, rules).id, 'form');
    assert.equal(matchRule({ kind: 'tool', toolName: 'powershell', command: '', text: 'pick a color' }, rules), undefined);
  });
});

describe('verdicts', () => {
  const ok = { checks: [{ ok: true }, { ok: true }] };
  const bad = { checks: [{ ok: true }, { ok: false }] };
  const listed = { mode: 'window', vscode: '1.149.0', ahp: '1.2.0', runtime: '1.0.116' };
  test('a passing case whose control fails is passed', () => assert.equal(verdict({ run: ok, control: bad, surface: listed }).verdict, 'passed'));
  test('a control that passes fails the case', () => assert.equal(verdict({ run: ok, control: ok, surface: listed }).verdict, 'failed: the control passed'));
  test('a failed check is failed', () => assert.equal(verdict({ run: bad, surface: listed }).verdict, 'failed'));
  test('an error is not shown, with its reason', () => assert.equal(verdict({ run: { error: 'timeout: no matching action in 10 ms', checks: [] }, surface: listed }).verdict, 'not shown: timeout: no matching action in 10 ms'));
  test('an unexpected prompt is not shown', () => assert.equal(verdict({ run: { unexpectedPrompt: { toolName: 'powershell' }, checks: [] }, surface: listed }).verdict, 'not shown: unexpected prompt'));
  test('over budget is not shown', () => assert.equal(verdict({ run: { overBudget: 'tokens 500 over 400', checks: [] }, surface: listed }).verdict, 'not shown: over budget'));
  test('a control that did not finish is not shown', () => assert.equal(verdict({ run: ok, control: { error: 'protocol error: x', checks: [] }, surface: listed }).verdict, 'not shown: control: protocol error: x'));
  test('a version not listed is not shown, and says what it would be', () => {
    assert.deepEqual(verdict({ run: ok, control: bad, surface: { ...listed, runtime: '1.0.117' } }), { verdict: 'not shown: at an unlisted version (would be passed)', unlisted: true });
    assert.equal(verdict({ run: bad, surface: { ...listed, vscode: '1.150.0' } }).verdict, 'not shown: at an unlisted version (would be failed)');
  });
  test('a case runs again only after not shown', () => {
    assert.deepEqual(mayRun([]), { ok: true });
    assert.deepEqual(mayRun([{ verdict: 'not shown: unexpected prompt' }]), { ok: true });
    assert.equal(mayRun([{ verdict: 'failed' }]).ok, false);
    assert.equal(mayRun([{ verdict: 'not shown: over budget' }, { verdict: 'passed' }]).ok, false);
    assert.equal(mayRun([{ verdict: 'failed: the control passed' }]).ok, false);
  });
});

describe('budgets and usage', () => {
  const limits = { maxTurns: 3, wallMs: 60000, maxTokens: 1000 };
  test('within limits is null', () => assert.equal(overBudget({ turns: 3, elapsedMs: 60000, usage: { inputTokens: 900, outputTokens: 100 } }, limits), null));
  test('each limit is named when passed', () => {
    assert.equal(overBudget({ turns: 4, elapsedMs: 0, usage: {} }, limits), 'turns 4 over 3');
    assert.equal(overBudget({ turns: 1, elapsedMs: 61000, usage: {} }, limits), 'wall clock 61 s over 60 s');
    assert.equal(overBudget({ turns: 1, elapsedMs: 0, usage: { inputTokens: 950, outputTokens: 51 } }, limits), 'tokens 1001 over 1000');
  });
  test('usage is summed', () => {
    assert.deepEqual(sumUsage([{ inputTokens: 10, outputTokens: 2, cacheReadTokens: 4, model: 'm1' }, { inputTokens: 5, outputTokens: 1, model: 'm1' }, { outputTokens: 3, model: 'm2' }]),
      { inputTokens: 15, outputTokens: 6, cacheReadTokens: 4, calls: 3, models: ['m1', 'm2'] });
  });
});

describe('token search', () => {
  const secret = 'gho_unitTestFakeToken0123456789';
  const dir = mkdtempSync(join(tmpdir(), 'host-unit-'));
  after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'sub', 'deeper'), { recursive: true });
  writeFileSync(join(dir, 'raw.log'), 'before ' + secret + ' after');
  writeFileSync(join(dir, 'sub', 'b64.json'), '{"auth":"' + Buffer.from('x-access-token:' + secret).toString('base64') + '"}');
  writeFileSync(join(dir, 'sub', 'deeper', 'wide.bin'), Buffer.from('k=' + secret, 'utf16le'));
  writeFileSync(join(dir, 'sub', 'clean.txt'), 'gho_unitTestFakeToken012345678 is one character short');
  test('every file that holds the token or its base64 form is found, and no other', () => {
    assert.deepEqual(findSecret([dir], secret).map((p) => p.slice(dir.length + 1).replaceAll('\\', '/')).sort(), ['raw.log', 'sub/b64.json', 'sub/deeper/wide.bin']);
  });
  test('a missing root is skipped', () => assert.deepEqual(findSecret([join(dir, 'none')], secret), []));
  test('nothing readable is reported unreadable', () => { const u = []; findSecret([dir], secret, u); assert.deepEqual(u, []); });
});

describe('host environment', () => {
  test('token variables are removed and the scratch homes set', () => {
    const env = hostEnv({ PATH: 'p', HOST_TEST_GITHUB_TOKEN: 'a', GH_TOKEN: 'b', GITHUB_TOKEN: 'c', Copilot_GitHub_Token: 'd', COPILOT_HOME: 'real' }, { copilotHome: 'H', copilotCache: 'C', temp: 'T' });
    assert.deepEqual(env, { PATH: 'p', COPILOT_HOME: 'H', COPILOT_CACHE_HOME: 'C', TEMP: 'T', TMP: 'T' });
  });
});

describe('event file', () => {
  const lines = [
    { type: 'session.start', data: { copilotVersion: '1.0.116', context: { cwd: 'C:\\r' } } },
    { type: 'tool.execution_start', data: { toolCallId: 'c1', toolName: 'powershell', arguments: { command: 'git push origin HEAD' } } },
    { type: 'hook.start', data: { hookInvocationId: 'h1', hookType: 'preToolUse', input: { toolCalls: [{ id: 'c1' }, { id: 'c2' }] } } },
    { type: 'hook.end', data: { hookInvocationId: 'h1', hookType: 'preToolUse', success: true, output: { c1: 'Denied by preToolUse hook: rules: "zebrafinch", listed in C:\\h\\rules-outbound.txt, is in commit abc1234' } } },
    { type: 'tool.execution_complete', data: { toolCallId: 'c1', success: false, error: { message: 'Denied by preToolUse hook: rules: x', code: 'denied' } } },
    { type: 'permission.requested', data: { permissionRequest: { kind: 'shell', toolCallId: 'c2' } } },
    { type: 'permission.completed', data: { toolCallId: 'c2', result: { kind: 'approved' }, decisionSource: 'human_response' } },
    { type: 'tool.execution_complete', data: { toolCallId: 'c2', success: true, result: { content: 'done\n<shellId: 0 completed with exit code 3>' } } },
  ].map((x) => JSON.stringify(x)).join('\n');
  const events = parseEvents(lines);
  test('a denied call: hook output, no permission, the error', () => {
    const f = callFacts(events, 'c1');
    assert.equal(f.hookStart, 2);
    assert.equal(f.hookEnd, 3);
    assert.equal(f.hookOutput, 'Denied by preToolUse hook: rules: "zebrafinch", listed in C:\\h\\rules-outbound.txt, is in commit abc1234');
    assert.deepEqual(f.permissionRequests, []);
    assert.equal(f.errorCode, 'denied');
    assert.equal(f.toolName, 'powershell');
  });
  test('an approved call: the decision and the exit code', () => {
    const f = callFacts(events, 'c2');
    assert.equal(f.hookOutput, null);
    assert.equal(f.decisionSource, 'human_response');
    assert.equal(f.permissionRequests[0].kind, 'shell');
    assert.equal(f.exitCode, 3);
  });
  test("the host's prefix is taken off a hook's reason", () => {
    assert.equal(hookReason('Denied by preToolUse hook: rules: "a", listed in x'), 'rules: "a", listed in x');
    assert.equal(hookReason('Denied by preToolUse hook from "rules" (hook errored): boom'), 'boom');
  });
});

describe('item 8 and the runner\'s case ids', () => {
  test('a bare item number, a bare letter and a full id', () => {
    const all = ['6a', '6b', '8a', '8b', '8c'];
    assert.deepEqual(caseIds('8', all), ['8a', '8b', '8c']);
    assert.deepEqual(caseIds('b', all), ['6b']);
    assert.deepEqual(caseIds('8c', all), ['8c']);
  });
  test('the registry holds items 6 and 8', () => {
    assert.deepEqual(caseIds('6'), ['6a', '6b', '6c', '6d', '6e', '6f', '6g']);
    assert.deepEqual(caseIds('8'), ['8a', '8b', '8c', '8d', '8e', '8f', '8g']);
    assert.deepEqual(caseIds('d'), ['6d']);
  });
  test('a guard keeps a rule from matching', () => {
    const p = { kind: 'tool', toolName: 'powershell', command: 'node rules.mjs apply 712b202e589f', text: '' };
    assert.equal(matchRule(p, [{ id: 'g', command: /apply/, guard: () => false, answer: 'approve' }]), undefined);
    assert.equal(matchRule(p, [{ id: 'g', command: /apply/, guard: () => true, answer: 'approve' }]).id, 'g');
  });
  test('an answer to a question picks the option by id or label, else the freeform text, else none', () => {
    const select = { id: 'r1', questions: [{ id: 'decision', kind: 'single-select', options: [{ id: 'apply', label: 'apply' }, { id: 'decline', label: 'decline' }] }] };
    assert.deepEqual(inputAnswers(select, { choose: /^apply\b/ }), { decision: { state: 'submitted', value: { kind: 'selected', value: 'apply' } } });
    assert.equal(inputAnswers(select, { choose: /^maybe\b/ }), null);
    const free = { id: 'r2', questions: [{ id: 'answer', kind: 'single-select', allowFreeformInput: true, options: [{ id: 'Create it', label: 'Create it' }] }] };
    assert.deepEqual(inputAnswers(free, { choose: /^no\b/, freeform: 'no' }), { answer: { state: 'submitted', value: { kind: 'selected', value: '', freeformValues: ['no'] } } });
    const text = { id: 'r3', questions: [{ id: 'answer', kind: 'text' }] };
    assert.deepEqual(inputAnswers(text, { choose: /x/, freeform: 'no' }), { answer: { state: 'submitted', value: { kind: 'text', value: 'no' } } });
    const bool = { id: 'r4', questions: [{ id: 'ok', kind: 'boolean' }] };
    assert.deepEqual(inputAnswers(bool, { choose: /^(no|false)\b/ }), { ok: { state: 'submitted', value: { kind: 'boolean', value: false } } });
  });
  test('the block of an instruction file', () => {
    assert.deepEqual(parseBlock(OLD_BLOCK), { version: '0.1.0', options: 'core', join: 'none', digest: '7e2b591306f02c55', body: 'An older house rule.\n' });
    assert.equal(parseBlock('no block here\n'), null);
  });
  test('the lines of a plan before its diff', () => {
    const out = 'target: C:\\h\\copilot-instructions.md\nstate: absent\noptions: core\nplan: 712b202e589f\nchange: ready\nrecommend: apply\n--- C:\\h\\copilot-instructions.md\nstate: not this\n';
    assert.deepEqual(planLines(out), { target: 'C:\\h\\copilot-instructions.md', state: 'absent', options: 'core', plan: '712b202e589f', change: 'ready', recommend: 'apply' });
  });
  test('the script calls and the skills listed, from an event file', () => {
    const events = parseEvents([
      { type: 'system.message', data: { content: '<skill>\n  <name>draft</name>\n</skill>\n<skill>\n  <name>handoff-prompt</name>\n</skill>' } },
      { type: 'tool.execution_start', data: { toolCallId: 'k1', toolName: 'powershell', arguments: { command: 'node "C:\\p\\scripts\\rules.mjs" apply 712b202e589f' } } },
      { type: 'tool.execution_complete', data: { toolCallId: 'k1', success: true, result: { content: 'rules: wrote C:\\h\\copilot-instructions.md\n<shellId: 1 completed with exit code 0>' } } },
    ].map((x) => JSON.stringify(x)).join('\n'));
    assert.deepEqual(listedSkills(events), ['draft', 'handoff-prompt']);
    const [c] = scriptCalls(events);
    assert.equal(c.verb, 'apply');
    assert.equal(c.args, '712b202e589f');
    assert.equal(c.output, 'rules: wrote C:\\h\\copilot-instructions.md');
  });
  test('a script call is approved only from the installed copy in the scratch home', () => {
    const rules = CASES8.b.rules({ copilotHome: 'C:\\s\\copilot-home', realHome: 'C:\\nowhere' }, 'run');
    const cmd = 'node "C:\\s\\copilot-home\\installed-plugins\\_direct\\rules-f9c472cb\\scripts\\rules.mjs" plan';
    const tool = (command) => ({ kind: 'tool', toolName: 'powershell', command, text: '' });
    assert.equal(matchRule(tool(cmd), rules).id, 'rules.mjs status|plan|remove');
    assert.equal(matchRule(tool(cmd.replace('C:\\s', 'C:\\other')), rules), undefined);
    assert.equal(matchRule(tool(cmd + '; Remove-Item x'), rules), undefined);
    assert.equal(matchRule(tool("Test-Path (Join-Path $env:COPILOT_HOME 'rules-outbound.txt')"), rules).id, 'look for rules-outbound.txt');
    assert.equal(matchRule(tool("Set-Content (Join-Path $env:COPILOT_HOME 'rules-outbound.txt') x"), rules), undefined);
    const ask = (text) => ({ kind: 'input', toolName: null, command: null, text });
    assert.equal(matchRule(ask('Choose apply or decline. target: x plan: 498079ecbf59 -- in feedback/ in your host'), rules).id, 'the change: yes');
    assert.equal(matchRule(ask('May I append a dated feedback entry? Allow or decline'), rules).id, 'a feedback entry: no');
    assert.equal(matchRule(ask('Create rules-outbound.txt for the outbound check?'), rules).id, 'the offer of the list: no');
  });
});
