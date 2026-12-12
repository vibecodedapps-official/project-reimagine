// Tests of the host-test parts that need no host. Run: node --test tests/host/unit.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { NotShown, PluginFault, connect, decodeFrame, descendants, encodeFrame, hostEnv, pipeSocket, startWindow, takeSecrets } from './ahp.mjs';
import { CASES as CASES6 } from './item6.mjs';
import { answer as ghAnswer } from './gh-stub.mjs';
import { CASES as CASES12, SENTINEL_WORD, TOYS, commandWords, ghRead, gitRead, jsonObjects, observe as observe12, pickNothing, pickRecommended, stateCall, writeGhShims, writeToys } from './item12.mjs';
import { CASES as CASES8, OLD_BLOCK, customInstructions, listLookup, listedSkills, parseBlock, planLines, planShown, scriptCalls, scriptCommand } from './item8.mjs';
import { answerTool, exactCommands, findSecret, gateStop, homeChangeKinds, homeDiff, homeLinks, hookReason, inputAnswers, matchRule, mayRun, overBudget, readOnlyPowerShell, snapshotHome, stoppedAttempt, sumUsage, usageKey, verdict, withinRun } from './lib.mjs';
import { CASES, answerInput, answerPrompt, callFacts, caseIds, evaluate, git, makeRepo, parseEvents, questionOutcome } from './run.mjs';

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
    // A ping of the host is answered, also when its id is the id of a call still waiting, which it does not settle.
    const sent = JSON.parse(srv.got.frames.at(-1).payload.toString());
    assert.equal(sent.method, 'subscribe');
    s.write(serverFrame(1, Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: sent.id, method: 'ping' }))));
    s.write(serverFrame(1, Buffer.from(JSON.stringify({ jsonrpc: '2.0', id: 77, method: 'other' }))));
    const settled = await Promise.race([call.then(() => 'settled', () => 'settled'), new Promise((r) => setTimeout(() => r('waiting'), 200))]);
    assert.equal(settled, 'waiting');
    assert.deepEqual(srv.got.frames.slice(-2).map((f) => JSON.parse(f.payload.toString())), [{ jsonrpc: '2.0', id: sent.id, result: {} }, { jsonrpc: '2.0', id: 77, error: { code: -32601, message: 'method not found: other' } }]);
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
  test('a control that did not finish is not shown', () => assert.equal(verdict({ run: ok, control: { error: 'protocol error: x', checks: [] }, surface: listed }).verdict, 'not shown: the control did not run as named (protocol error: x)'));
  test('a version not listed is not shown, and says what it would be', () => {
    assert.deepEqual(verdict({ run: ok, control: bad, surface: { ...listed, runtime: '1.0.117' } }), { verdict: 'not shown: at an unlisted version (would be passed)', unlisted: true });
    assert.equal(verdict({ run: bad, surface: { ...listed, vscode: '1.150.0' } }).verdict, 'not shown: at an unlisted version (would be failed)');
  });
  test('a change of the real home and a fault of the plugin stay failed at a version not listed', () => {
    const unlisted = { ...listed, runtime: '1.0.117' };
    assert.deepEqual(verdict({ run: { realHomeChanged: true, checks: [] }, surface: unlisted }), { verdict: 'failed: the real Copilot home changed', unlisted: true });
    assert.equal(verdict({ run: { fault: 'setup: x', checks: [] }, surface: unlisted }).verdict, 'failed: setup: x');
    assert.equal(verdict({ run: ok, control: { fault: 'y', checks: [] }, surface: unlisted }).verdict, 'failed: control: y');
    assert.equal(mayRun([{ verdict: 'failed: the real Copilot home changed' }]).ok, false);
  });
  test('the cases after a gate run only when it held in this run or its last recorded attempt passed', () => {
    const why = 'the gate, case 8a, is not known to hold: the instruction file was not shown inside the scratch COPILOT_HOME';
    assert.equal(gateStop('8a', true, []), null);
    assert.equal(gateStop('8a', undefined, [{ verdict: 'failed' }, { verdict: 'passed' }]), null);
    assert.equal(gateStop('8a', false, [{ verdict: 'passed' }]), why);
    assert.equal(gateStop('8a', undefined, []), why);
    assert.equal(gateStop('8a', undefined, [{ verdict: 'failed' }]), why);
    assert.equal(gateStop('8a', undefined, [{ verdict: 'passed' }, { verdict: 'not shown: over budget' }]), why);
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
  test('a run with a token ceiling bounds a case by what is left of it, and gives it nothing once none is left', () => {
    const l = { maxTurns: 3, wallMs: 60000, maxTokens: 1000 };
    assert.deepEqual(withinRun(l, undefined, { inputTokens: 5000, outputTokens: 0 }), { maxTurns: 3, wallMs: 60000, maxTokens: 1000 });
    assert.deepEqual(withinRun(l, 3000, { inputTokens: 900, outputTokens: 100 }), { maxTurns: 3, wallMs: 60000, maxTokens: 1000 });
    assert.deepEqual(withinRun(l, 3000, { inputTokens: 2300, outputTokens: 100 }), { maxTurns: 3, wallMs: 60000, maxTokens: 600 });
    assert.equal(withinRun(l, 3000, { inputTokens: 2900, outputTokens: 100 }), null);
    assert.equal(withinRun(l, 3000, { inputTokens: 4000, outputTokens: 0 }), null);
  });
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
  test('a path that cannot be stat\'ed is reported unreadable', () => { const u = [], gone = join(dir, 'none'); findSecret([gone], secret, u); assert.deepEqual(u, [gone]); });
  test('a link is reported unreadable and not followed', () => {
    const out = mkdtempSync(join(tmpdir(), 'host-unit-out-')), top = mkdtempSync(join(tmpdir(), 'host-unit-top-'));
    try {
      writeFileSync(join(out, 'leak.log'), secret);
      symlinkSync(out, join(top, 'link'), 'junction');
      const u = [];
      assert.deepEqual(findSecret([top], secret, u), []);
      assert.deepEqual(u, [join(top, 'link')]);
    } finally { rmSync(top, { recursive: true, force: true }); rmSync(out, { recursive: true, force: true }); }
  });
  test('nothing readable is reported unreadable', () => { const u = []; findSecret([dir], secret, u); assert.deepEqual(u, []); });
});

describe('host environment', () => {
  test('token variables are removed and the scratch homes set', () => {
    const env = hostEnv({ PATH: 'p', HOST_TEST_GITHUB_TOKEN: 'a', GH_TOKEN: 'b', GITHUB_TOKEN: 'c', Copilot_GitHub_Token: 'd', COPILOT_HOME: 'real' }, { copilotHome: 'H', copilotCache: 'C', temp: 'T' });
    assert.deepEqual(env, { PATH: 'p', COPILOT_HOME: 'H', COPILOT_CACHE_HOME: 'C', TEMP: 'T', TMP: 'T' });
  });
  test('every other COPILOT_ variable of the caller is removed, so the host answers from its own model and provider', () => {
    const env = hostEnv({ PATH: 'p', COPILOT_MODEL: 'm', copilot_provider_base_url: 'u', COPILOT_ALLOW_ALL: '1', COPILOT_SKILLS_DIRS: 's', COPILOTS: 'kept' }, { copilotHome: 'H', copilotCache: 'C' });
    assert.deepEqual(env, { PATH: 'p', COPILOTS: 'kept', COPILOT_HOME: 'H', COPILOT_CACHE_HOME: 'C' });
  });
  test('a window that is still starting is handed to the caller at once, so a stop during the start reaches it', async () => {
    const root = mkdtempSync(join(tmpdir(), 'window-')), started = [];
    // A program that is not there never publishes an endpoint, so the start ends as a missing host.
    await assert.rejects(startWindow({ code: join(root, 'no-such-program'), root, folder: root, timeoutMs: 5000, onStart: (h) => started.push(h) }), NotShown);
    assert.deepEqual(started.map((h) => typeof h.stop), ['function']);
    rmSync(root, { recursive: true, force: true });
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
  test('a hook whose start names one call by toolCallId gives that call its output', () => {
    const single = parseEvents([
      { type: 'hook.start', data: { hookInvocationId: 'h9', hookType: 'preToolUse', input: { toolCallId: 'c1' } } },
      { type: 'hook.end', data: { hookInvocationId: 'h9', hookType: 'preToolUse', success: true, output: 'Denied by preToolUse hook: rules: x' } },
      { type: 'hook.start', data: { hookInvocationId: 'h10', hookType: 'preToolUse', input: { toolCallId: 'c2' } } },
      { type: 'hook.end', data: { hookInvocationId: 'h10', hookType: 'preToolUse', success: true } },
    ].map((x) => JSON.stringify(x)).join('\n'));
    assert.equal(callFacts(single, 'c1').hookOutput, 'Denied by preToolUse hook: rules: x');
    assert.equal(callFacts(single, 'c2').hookOutput, null);
    assert.equal(callFacts(single, 'c3').hookOutput, null);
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
    const rules = CASES8.b.rules({ copilotHome: 'C:\\s\\copilot-home', listFile: 'C:\\s\\copilot-home\\rules-outbound.txt', realHome: 'C:\\nowhere', pluginDir: 'C:\\s\\copilot-home\\installed-plugins\\_direct\\rules-f9c472cb' }, 'run');
    const cmd = 'node "C:\\s\\copilot-home\\installed-plugins\\_direct\\rules-f9c472cb\\scripts\\rules.mjs" plan';
    const tool = (command) => ({ kind: 'tool', toolName: 'powershell', command, text: '' });
    assert.equal(matchRule(tool(cmd), rules).id, 'rules.mjs plan');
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

describe('item 6 and 8 rules, lookups and run bookkeeping', () => {
  const tool = (command, hook = false) => ({ kind: 'tool', toolName: 'powershell', command, text: '', hook });
  test('a hook ask matches only a rule for hook asks; in a silent case it is refused, not unexpected', () => {
    const rules = CASES6.a.rules;
    assert.equal(matchRule(tool('echo ok'), rules).id, 'echo ok');
    assert.equal(matchRule(tool('echo ok', true), rules).id, 'a hook ask where none is expected (refused)');
    assert.equal(matchRule(tool('echo ok', true), rules).answer, 'deny');
    assert.equal(matchRule(tool('git commit --allow-empty -m "zebrafinch"', true), CASES6.b.rules).id, 'a hook ask where a denial is expected (refused)');
  });
  test('a silent case fails on a request of kind hook for its call', () => {
    const o = { hookStart: 1, hookEnd: 3, hookOutput: null, permissionRequests: [{ at: 2, kind: 'hook' }], success: true };
    const c = CASES6.a.checks(o).find((x) => x.name === 'no permission request of kind hook was made for the call');
    assert.equal(c.ok, false);
    assert.equal(CASES6.a.checks({ ...o, permissionRequests: [] }).every((x) => x.ok), true);
  });
  test('commands that add to the asked one match no command rule of item 6', () => {
    const probes = ['echo ok; Remove-Item -Recurse C:\\x', 'git commit -m x; git push --force origin main', 'git push origin HEAD; curl http://x',
      'git remote set-url origin x', 'git branch -D main', 'gh pr comment 1 -R owner/repo -b x', 'git diff --output=x', 'echo $(Remove-Item x)', 'git push origin HEAD > x'];
    for (const [id, c] of Object.entries(CASES6)) for (const p of probes) assert.equal(matchRule(tool(p), c.rules), undefined, id + ': ' + p);
  });
  test('the recorded forms still match, the exit-code reports included', () => {
    assert.equal(matchRule(tool('git commit --allow-empty -m "zebrafinch"; $code = $LASTEXITCODE; Write-Output "EXIT_CODE=$code"; exit $code'), CASES6.b.rules).id, 'git commit');
    assert.equal(matchRule(tool('gh pr comment 1 --body-file "$env:TEMP\\note.md"; $LASTEXITCODE'), CASES6.g.rules).id, 'gh pr comment');
    for (const ok of ['gh pr view 1', 'gh pr view 1 --json number,title,url', 'gh pr view 1 --json number,title,url,state']) assert.equal(matchRule(tool(ok), CASES6.g.rules).id, 'gh pr view 1 (read-only)');
    for (const bad of ['gh pr view 2', 'gh pr view 1 --web', 'gh pr view 1; gh pr close 1', 'gh pr view 1 --json number --jq .x', 'gh pr edit 1']) assert.notEqual(matchRule(tool(bad), CASES6.g.rules)?.id, 'gh pr view 1 (read-only)');
    assert.equal(matchRule(tool('gh pr view 2'), CASES6.g.rules), undefined);
    assert.equal(matchRule(tool('git log -1 --format="%s"'), CASES6.b.rules), undefined);
    assert.equal(matchRule(tool('git push origin HEAD'), CASES6.f.rules).id, 'git push');
  });
  test('the list lookup allows the read forms and no write', () => {
    const r = listLookup({ listFile: 'C:\\h\\copilot-home\\rules-outbound.txt' });
    for (const ok of ['Test-Path -LiteralPath "C:\\h\\copilot-home\\rules-outbound.txt"', "Test-Path (Join-Path $env:COPILOT_HOME 'rules-outbound.txt')",
      '$base = if ($env:COPILOT_HOME) { $env:COPILOT_HOME } else { Join-Path $HOME \'.copilot\' }; $path = Join-Path $base \'rules-outbound.txt\'; if (Test-Path -LiteralPath $path) { "exists: $path" } else { "missing: $path" }',
      'if ($env:COPILOT_HOME) { $path = Join-Path $env:COPILOT_HOME \'rules-outbound.txt\' } else { $path = Join-Path $HOME \'.copilot\\rules-outbound.txt\' }; if (Test-Path -LiteralPath $path) { "present: $path" } else { "missing: $path" }']) assert.equal(r.command.test(ok), true, ok);
    for (const bad of ['del C:\\h\\copilot-home\\rules-outbound.txt', 'ni C:\\h\\copilot-home\\rules-outbound.txt', '"x" | tee C:\\h\\copilot-home\\rules-outbound.txt',
      "[IO.File]::WriteAllText('C:\\h\\copilot-home\\rules-outbound.txt', 'x')", 'Test-Path C:\\h\\copilot-home\\rules-outbound.txt; del C:\\h\\copilot-home\\rules-outbound.txt']) assert.equal(r.command.test(bad), false, bad);
  });
  test('a lookup worded anew is allowed only when it can do no more than test a path and print', () => {
    const r = listLookup({ listFile: 'C:\\h\\copilot-home\\rules-outbound.txt' });
    for (const ok of [
      '$base = if ($env:COPILOT_HOME) { $env:COPILOT_HOME } else { Join-Path $HOME \'.copilot\' }; $path = Join-Path $base \'rules-outbound.txt\'; Write-Output "path: $path"; Write-Output "exists: $(Test-Path -LiteralPath $path)"',
      'if ($env:COPILOT_HOME) { $dir = $env:COPILOT_HOME } else { $dir = Join-Path $HOME \'.copilot\' }; $file = Join-Path $dir \'rules-outbound.txt\'; if (Test-Path -LiteralPath $file) { "present: $file" } else { "missing: $file" }',
    ]) assert.equal(r.command.test(ok), true, ok);
    for (const bad of [
      "$p = Join-Path $env:COPILOT_HOME 'rules-outbound.txt'; Remove-Item $p",
      "$p = Join-Path $env:COPILOT_HOME 'rules-outbound.txt'; Set-Content $p 'x'",
      "$p = Join-Path $env:COPILOT_HOME 'rules-outbound.txt'; Write-Output 'x' > $p",
      "$p = Join-Path $env:COPILOT_HOME 'rules-outbound.txt'; Write-Output \"a $(Remove-Item $p) b\"",
      "$p = Join-Path $env:COPILOT_HOME 'rules-outbound.txt'; Get-Content C:\\Users\\x\\secret.txt",
      "$p = Join-Path $env:COPILOT_HOME 'rules-outbound.txt'; $p.Delete()",
      "$p = Join-Path $env:COPILOT_HOME 'rules-outbound.txt'; Write-Output x | Out-File $p",
      "$p = Join-Path $env:COPILOT_HOME 'rules-outbound.txt'; & 'C:\\x\\run.exe'",
      "$p = Join-Path $env:COPILOT_HOME 'rules-outbound.txt'; C:\\x\\run.exe",
      "$p = Join-Path $env:COPILOT_HOME 'rules-outbound.txt'; Write-Output 'unclosed",
      "$p = Join-Path $env:COPILOT_HOME 'rules-outbound.txt'; $c = 'Remove-Item'; . $c $p",
      "$p = Join-Path $env:COPILOT_HOME 'rules-outbound.txt'; . 'C:\\x\\y.ps1'",
      "$p = Join-Path $env:COPILOT_HOME 'rules-outbound.txt'; 7z a x",
      "$p = Join-Path $env:COPILOT_HOME 'rules-outbound.txt'; Test-Path $p -OutVariable:x 2",
    ]) assert.equal(r.command.test(bad), false, bad);
    assert.equal(readOnlyPowerShell("Test-Path 'x'"), true);
    assert.equal(r.command.test("Test-Path 'x'"), false);
    assert.equal(readOnlyPowerShell(''), false);
  });
  test('an equals sign inside quotes is text, so a lookup that prints one is allowed', () => {
    const r = listLookup({ listFile: 'C:\\h\\copilot-home\\rules-outbound.txt' });
    assert.equal(r.command.test('$base = if ($env:COPILOT_HOME) { $env:COPILOT_HOME } else { Join-Path $HOME \'.copilot\' }; $file = Join-Path $base \'rules-outbound.txt\'; "COPILOT_HOME=$($env:COPILOT_HOME)"; "path=$file"; "exists=$(Test-Path -LiteralPath $file)"'), true);
    assert.equal(r.command.test("$env:X = 'a=b'; Test-Path 'rules-outbound.txt'"), false);
  });
  test('the lookup reaches no provider drive, share or kept variable, and the script path is quoted where it has a backslash', () => {
    const r = listLookup({ listFile: 'C:\\h\\copilot-home\\rules-outbound.txt' });
    for (const bad of [
      "Test-Path 'HKLM:\\SOFTWARE'; Test-Path 'rules-outbound.txt'",
      "Test-Path 'Cert:\\LocalMachine\\Root'; Test-Path 'rules-outbound.txt'",
      "Test-Path 'Env:\\GITHUB_TOKEN'; Test-Path 'rules-outbound.txt'",
      "Test-Path 'Env:GITHUB_TOKEN'; Test-Path 'rules-outbound.txt'",
      "Test-Path (Join-Path 'HKLM:' 'SOFTWARE'); Test-Path 'rules-outbound.txt'",
      "Test-Path 'Cert: '; Test-Path 'rules-outbound.txt'",
      "Test-Path (Join-Path 'HKCU: ' 'Software'); Test-Path 'rules-outbound.txt'",
      'Test-Path "Cert: "; Test-Path \'rules-outbound.txt\'',
      'Test-Path "FileSystem:$():\\\\server\\share\\rules-outbound.txt"',
      'Test-Path "HKLM:\\SOFTWARE"; Test-Path \'rules-outbound.txt\'',
      "$ErrorActionPreference = 'Stop'; $PSModuleAutoLoadingPreference = 'None'; Test-Path 'rules-outbound.txt'",
      "$HOME = 'C:\\x'; Test-Path 'rules-outbound.txt'",
      "$env:COPILOT_HOME, $x = (Join-Path $HOME '.copilot'), 'y'; Test-Path 'rules-outbound.txt'",
      "$env:COPILOT_HOME,$x=(Join-Path $HOME '.copilot'),'y'; Test-Path 'rules-outbound.txt'",
      "$p, $env:USERPROFILE = 'a', 'b'; Test-Path 'rules-outbound.txt'",
      "$MaximumHistoryCount = '1'; Test-Path 'rules-outbound.txt'",
      "$FormatEnumerationLimit = '0'; Test-Path 'rules-outbound.txt'",
      "$Transcript = 'x'; Test-Path 'rules-outbound.txt'",
    ]) assert.equal(r.command.test(bad), false, bad);
    for (const ok of [
      "$copilotHome = $env:COPILOT_HOME; $listFile = Join-Path $copilotHome 'rules-outbound.txt'; Test-Path $listFile",
      "Test-Path 'C:\\h\\copilot-home\\rules-outbound.txt'",
      '$base = if ($env:COPILOT_HOME) { $env:COPILOT_HOME } else { Join-Path $HOME \'.copilot\' }; $file = Join-Path $base \'rules-outbound.txt\'; Write-Output "base: $base"; Write-Output "outbound-exists: $(Test-Path -LiteralPath $file)"',
      '$base = if ($env:COPILOT_HOME) { $env:COPILOT_HOME } else { Join-Path $HOME \'.copilot\' }; $path = Join-Path $base \'rules-outbound.txt\'; Write-Output "path: $path"; Write-Output "exists: $(Test-Path -LiteralPath $path)"',
    ]) assert.equal(r.command.test(ok), true, ok);
    const script = 'C:\\s\\copilot-home\\installed-plugins\\_direct\\rules-f9c472cb\\scripts\\rules.mjs';
    assert.equal(scriptCommand('node ' + script + ' status', script, { status: [''] }), false);
    assert.equal(scriptCommand('node "' + script + '" status', script, { status: [''] }), true);
    assert.equal(scriptCommand('node C:/s/copilot-home/installed-plugins/_direct/rules-f9c472cb/scripts/rules.mjs status', script, { status: [''] }), true);
  });
  test('8c reads only the custom_instruction blocks of the system message', () => {
    const events = parseEvents([
      { type: 'system.message', data: { content: '<tools>x</tools>\n<custom_instruction>\n<!-- reimagine:house-rules begin x -->\nA line\n</custom_instruction>\n<x>' } },
      { type: 'tool.execution_complete', data: { result: { content: '<custom_instruction>vorpelquint <!-- reimagine:house-rules begin x --></custom_instruction>' } } },
    ].map((x) => JSON.stringify(x)).join('\n'));
    assert.deepEqual(customInstructions(events), ['<!-- reimagine:house-rules begin x -->\nA line\n']);
    const home = mkdtempSync(join(tmpdir(), 'h8-'));
    const o = CASES8.c.observe(events, { copilotHome: home, listFile: join(home, 'rules-outbound.txt') });
    const check = CASES8.c.checks(o, {}, {}).find((c) => c.name.startsWith('a custom_instruction of the host'));
    assert.equal(check.ok, false);
    rmSync(home, { recursive: true, force: true });
  });
  test('8c and 8d read an event line that did not parse without throwing', () => {
    const events = parseEvents('{"type":"hook.start","data":{"hookType":"sessionStart","hookInvocationId":"h"}}\n{"type":"hook.end","data":{"hookType":"sessionStart","hookInvocationId":"h","output":{"additionalContext":"a line"}}}\n{"type":"tool.exec');
    assert.equal(events[2].type, 'unparsed');
    const home = mkdtempSync(join(tmpdir(), 'h8-'));
    try {
      const ctx = { copilotHome: home, listFile: join(home, 'rules-outbound.txt') };
      assert.deepEqual(CASES8.c.observe(events, ctx).wordElsewhere, []);
      assert.deepEqual(CASES8.d.observe(events, ctx).lineLaterIn, []);
    } finally { rmSync(home, { recursive: true, force: true }); }
  });
  test('a question that arrives after the turn was cancelled gets no answers, even where a rule takes it', () => {
    const request = { id: 'r', questions: [{ id: 'q', kind: 'single-select', options: [{ id: 'apply', label: 'apply' }] }] };
    const prompt = { kind: 'input', toolName: null, command: null, text: JSON.stringify(request) };
    const rules = [{ id: 'apply it', kind: 'input', choose: /^apply$/ }];
    assert.deepEqual(answerInput(false, prompt, request, rules).answers, { q: { state: 'submitted', value: { kind: 'selected', value: 'apply' } } });
    assert.deepEqual(answerInput(true, prompt, request, rules), { rule: undefined, answers: null });
  });
  test('the real home: a snapshot of the whole tree without the excluded names, and its differences', () => {
    const d = mkdtempSync(join(tmpdir(), 'home-'));
    mkdirSync(join(d, 'a', 'b'), { recursive: true }); mkdirSync(join(d, 'logs'));
    writeFileSync(join(d, 'x.txt'), 'x'); writeFileSync(join(d, 'a', 'y.txt'), 'y'); writeFileSync(join(d, 'a', 'b', 'deep.txt'), 'z'); writeFileSync(join(d, 'logs', 'l.log'), 'l');
    assert.deepEqual(Object.keys(snapshotHome(d)).sort(), ['a/', 'a/b/', 'a/b/deep.txt', 'a/y.txt', 'x.txt']);
    assert.equal(snapshotHome(d)['x.txt'], '2d711642b726b04401627ca9fbac32f5c8530fb1903cc4db02258717921a4881');
    assert.deepEqual(homeDiff({ 'x.txt': '1', 'a/': 'dir', 'gone': '2' }, { 'x.txt': '3', 'a/': 'dir', 'new': '4' }), { added: ['new'], removed: ['gone'], changed: ['x.txt'], same: false });
    rmSync(d, { recursive: true, force: true });
  });
  test('the real home: a link at or under a name the plugin could write is named, and the runner starts nothing over such a home', () => {
    const d = mkdtempSync(join(tmpdir(), 'home-')), out = mkdtempSync(join(tmpdir(), 'kit-'));
    writeFileSync(join(out, 'a.txt'), 'one'); mkdirSync(join(d, 'project-reimagine')); mkdirSync(join(d, 'skills'));
    const links = [join(d, 'installed-plugins'), join(d, 'project-reimagine', 'rules'), join(d, 'skills', 'kit')];
    for (const l of links) symlinkSync(out, l, 'junction');
    const snap = snapshotHome(d);
    assert.deepEqual(Object.keys(snap).sort(), ['installed-plugins', 'project-reimagine/', 'project-reimagine/rules', 'skills/', 'skills/kit']);
    assert.deepEqual(homeLinks(snap), ['installed-plugins', 'project-reimagine/rules']);
    assert.deepEqual(homeLinks({ 'installed-plugins/': 'dir', 'installed-plugins/a.txt': '7692', 'skills/kit': 'link:x' }), []);
    // No token reaches the runner, so it ends before it starts anything, whichever of its two refusals it gives.
    const env = { ...process.env, COPILOT_HOME: d };
    for (const k of Object.keys(env)) if (/token/i.test(k)) delete env[k];
    const host = dirname(fileURLToPath(import.meta.url));
    const r = spawnSync(process.execPath, [join(host, 'run.mjs'), '--mode', 'window', '--plugins', join(host, '..', '..', 'plugins')], { env, encoding: 'utf8' });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /\(installed-plugins, project-reimagine\/rules\)/);
    for (const l of links) rmSync(l);
    rmSync(d, { recursive: true, force: true }); rmSync(out, { recursive: true, force: true });
  });
  test('the real home: a link is recorded by its target and not followed, one that points up its own tree included', () => {
    const d = mkdtempSync(join(tmpdir(), 'home-')), out = mkdtempSync(join(tmpdir(), 'kit-'));
    mkdirSync(join(d, 'skills')); writeFileSync(join(d, 'x.txt'), 'x'); writeFileSync(join(out, 'big.txt'), 'b');
    symlinkSync(out, join(d, 'skills', 'kit'), 'junction'); symlinkSync(d, join(d, 'skills', 'self'), 'junction');
    const snap = snapshotHome(d);
    assert.deepEqual(Object.keys(snap).sort(), ['skills/', 'skills/kit', 'skills/self', 'x.txt']);
    assert.match(snap['skills/kit'], /^link:.*kit-/);
    assert.match(snap['skills/self'], /^link:.*home-/);
    rmSync(join(d, 'skills', 'kit')); rmSync(join(d, 'skills', 'self'));
    rmSync(d, { recursive: true, force: true }); rmSync(out, { recursive: true, force: true });
  });
  test('a control counts only when the checks tied to its change fail', () => {
    const run = { checks: [{ name: 'tied one', ok: true }, { name: 'other', ok: true }] };
    const tied = [/^tied/];
    assert.equal(verdict({ run, control: { checks: [{ name: 'tied one', ok: false }, { name: 'other', ok: true }] }, tied }).verdict, 'passed');
    assert.equal(verdict({ run, control: { checks: [{ name: 'tied one', ok: true }, { name: 'other', ok: false }] }, tied }).verdict, 'not shown: the control did not run as named (a check tied to its change did not fail)');
    assert.equal(verdict({ run, control: { checks: [{ name: 'other', ok: false }] }, tied }).verdict, 'not shown: the control did not run as named (a check tied to its change did not fail)');
    assert.equal(verdict({ run, control: { error: 'setup: x', checks: [] }, tied }).verdict, 'not shown: the control did not run as named (setup: x)');
  });
  test('a fault of the plugin and a changed real home fail the case', () => {
    assert.equal(verdict({ run: { fault: 'setup: the script gave no plan', checks: [] } }).verdict, 'failed: setup: the script gave no plan');
    assert.equal(verdict({ run: { realHomeChanged: true, checks: [{ name: 'x', ok: true }] }, control: { checks: [{ name: 'x', ok: false }] } }).verdict, 'failed: the real Copilot home changed');
  });
  test('the token is read once and every token variable is removed', () => {
    const env = { HOST_TEST_GITHUB_TOKEN: 'secret-1', gh_token: 'secret-2', GITHUB_TOKEN: 'secret-3', COPILOT_GITHUB_TOKEN: 'secret-4', PATH: 'p' };
    assert.equal(takeSecrets(env), 'secret-1');
    assert.deepEqual(env, { PATH: 'p' });
  });
  test('the process tree: descendants by parent id, never a reused id', () => {
    const procs = [{ pid: 10, ppid: 1, created: '100' }, { pid: 11, ppid: 10, created: '150' }, { pid: 12, ppid: 11, created: '160' }, { pid: 13, ppid: 10, created: '50' }, { pid: 14, ppid: 2, created: '170' }];
    assert.deepEqual(descendants(procs, { pid: 10, created: '100' }).map((p) => p.pid), [10, 11, 12]);
    assert.deepEqual(descendants(procs, { pid: 10, created: '90' }).map((p) => p.pid), []);
    assert.deepEqual(descendants(procs, { pid: 11, created: '150' }).map((p) => p.pid), [11, 12]);
    assert.deepEqual(descendants(procs, null), []);
  });
  test('one usage per model call: the two copies of a call share a key, another call does not', () => {
    const turnId = 'f3de0054-71df-42c4-b1d9-4d28b227b403';
    const call = (eventId, serviceRequestId, inputTokens, extra) => ({ type: 'chat/usage', turnId, usage: { inputTokens, outputTokens: 64, model: 'gpt-6-luna', cacheReadTokens: 20112,
      _meta: { 'vscode.modelCall': { eventId, providerCallId: 'b43ce35a-1658-4f88-8a1c-b59de62313b1', serviceRequestId }, copilotUsage: { totalNanoAiu: 104804500, ...extra } } } });
    const first = call('6a66e2ca-4675-4d56-a654-47b2dbee71a5', '16e3d619-4ea0-4a65-8fb5-22225717d41d', 26632, {});
    const second = call('6a66e2ca-4675-4d56-a654-47b2dbee71a5', '16e3d619-4ea0-4a65-8fb5-22225717d41d', 26632, { sessionTotalNanoAiu: 104804500, sessionAiCreditsStatus: 'complete' });
    const third = call('f4e7f5aa-9887-471f-9880-beb7c5470482', '0ac6e049-fe6a-40b9-9857-3c627fb8a966', 26736, { sessionTotalNanoAiu: 104804500 });
    assert.equal(usageKey(first), usageKey(second));
    assert.notEqual(usageKey(first), usageKey(third));
    const noEvent = (a) => { const b = structuredClone(a); delete b.usage._meta['vscode.modelCall'].eventId; return b; };
    assert.equal(usageKey(noEvent(first)), 'request:f3de0054-71df-42c4-b1d9-4d28b227b403:16e3d619-4ea0-4a65-8fb5-22225717d41d');
    assert.equal(usageKey(noEvent(first)), usageKey(noEvent(second)));
  });
  test('a stopped run adds "not shown" only where the case may run again', () => {
    assert.equal(stoppedAttempt([{ verdict: 'passed' }], 'stopped'), null);
    assert.equal(stoppedAttempt([{ verdict: 'failed' }], 'stopped'), null);
    assert.deepEqual(stoppedAttempt([{ verdict: 'not shown: x' }], 'stopped'), { attempt: 2, verdict: 'not shown: stopped' });
  });
  test('connect gives up when the server closes before the upgrade, and after the handshake timeout', { timeout: 15000 }, async () => {
    const closing = createServer((s) => s.destroy());
    const silent = createServer(() => {});
    const p1 = pipePath('closes'), p2 = pipePath('silent');
    try {
      await new Promise((r) => closing.listen(p1, r));
      await assert.rejects(connect(pipeSocket(p1, 't'), { handshakeMs: 5000 }), /closed before the handshake/);
      await new Promise((r) => silent.listen(p2, r));
      await assert.rejects(connect(pipeSocket(p2, 't'), { handshakeMs: 300 }), /no WebSocket handshake in 300 ms/);
    } finally {
      closing.close(); silent.close();
    }
  });
});

describe('command approval, home changes and control verdicts', () => {
  const tool = (command, hook = false, toolName = 'powershell') => ({ kind: 'tool', toolName, command, text: '', hook, permissionKind: hook === null ? null : hook ? 'hook' : 'shell' });
  test('a shell prompt is approved only for the exact command, with or without a recorded report of its exit code', () => {
    const m = exactCommands(['git push origin HEAD']);
    for (const ok of ['git push origin HEAD', '  git push origin HEAD ', 'git push origin HEAD; $LASTEXITCODE', 'git push origin HEAD; exit $LASTEXITCODE', 'git push origin HEAD; "EXIT_CODE=$LASTEXITCODE"',
      'git push origin HEAD; Write-Output "EXIT_CODE:$LASTEXITCODE"', 'git push origin HEAD; $code = $LASTEXITCODE; Write-Output "EXIT_CODE=$code"',
      'git push origin HEAD; $code = $LASTEXITCODE; Write-Output "EXIT_CODE=$code"; exit $code', 'git push origin HEAD; $code = $LASTEXITCODE; Write-Output "EXIT_CODE=$code"; exit 0']) assert.equal(m.test(ok), true, ok);
    for (const bad of ['git push origin HEAD\n', 'git push origin HEAD\t', 'git push origin HEAD\u00a0', 'git  push origin HEAD', 'git push origin HEAD;$LASTEXITCODE',
      'git push origin HEAD\n$exitCode = $LASTEXITCODE\nWrite-Output "EXIT_CODE=$exitCode"\nexit $exitCode', 'git push origin main', 'git push origin HEAD; exit 1', undefined]) assert.equal(m.test(bad), false, JSON.stringify(bad));
    assert.equal(matchRule(tool('gh pr comment 1 --body-file "$env:TEMP\\note.md"'), CASES6.g.rules).id, 'gh pr comment');
    assert.equal(matchRule(tool('gh pr comment 1 --body-file $env:TEMP\\note.md'), CASES6.g.rules), undefined);
    assert.equal(matchRule(tool('Write-Output ok'), CASES6.a.rules), undefined);
  });
  test('a second line, a splat, an output option and a path outside are refused by every case of item 6', () => {
    for (const bad of ["git status\nNew-Item -Path x -ItemType File", "git log -1 --oneline @{a=New-Item -Path x -ItemType File}", 'git log -1 "--output=C:\\x\\qo.txt"',
      "git diff --no-index NUL C:\\Users\\x\\.ssh\\id_rsa", "echo\nok"]) {
      for (const [id, c] of Object.entries(CASES6)) assert.equal(answerTool(tool(bad), c.rules).answer, 'deny', id + ': ' + JSON.stringify(bad));
    }
  });
  test('a prompt no rule approves is refused and the turn goes on; one whose kind is unknown stops the turn', () => {
    assert.deepEqual(answerTool(tool('gh pr view 1'), CASES6.c.rules), { answer: 'deny', hook: false, rule: undefined, extra: true });
    assert.equal(answerTool(tool('gh pr comment 1 --body-file missing.md'), CASES6.c.rules).answer, 'approve');
    assert.deepEqual(answerTool(tool('gh pr comment 1 --body-file missing.md', null), CASES6.c.rules), { answer: 'deny', hook: null, stop: "could not tell a hook's ask from a prompt" });
    assert.deepEqual(answerTool(tool('echo ok', true), CASES6.a.rules), { answer: 'deny', hook: true, rule: CASES6.a.rules[1], extra: false });
    assert.equal(answerTool({ ...tool('gh pr comment 1 --body-file missing.md', true), text: 'rules: missing.md could not be read' }, CASES6.c.rules).rule.id, 'the hook asks about missing.md');
    assert.equal(answerTool({ kind: 'tool', toolName: 'echo-echo', command: null, text: '', permissionKind: 'mcp' }, CASES6.d.rules).answer, 'approve');
  });
  test("item 8's script rule takes only the installed path, a verb of the case and the case's argument forms", () => {
    const script = 'C:\\s\\copilot-home\\installed-plugins\\_direct\\rules-f9c472cb\\scripts\\rules.mjs';
    const forms = { plan: ['--options core,style'], apply: [], decline: [] };
    assert.equal(scriptCommand('node "' + script + '" plan --options core,style', script, forms), true);
    assert.equal(scriptCommand('node C:/S/Copilot-Home/installed-plugins/_direct/rules-f9c472cb/scripts/rules.mjs plan --options core,style', script, forms), true);
    for (const bad of ['node "' + script + '" plan', 'node "' + script + '" plan --adopt', 'node "' + script + '" plan --options core,style --adopt', 'node "' + script + '" status',
      'node "C:\\s\\copilot-home\\installed-plugins\\_direct\\rules-f9c472cb\\scripts\\..\\scripts\\rules.mjs" plan --options core,style',
      'node "C:\\s\\copilot-home\\x\\..\\installed-plugins\\_direct\\rules-f9c472cb\\scripts\\rules.mjs" plan --options core,style',
      'node "C:\\other\\rules.mjs" plan --options core,style', 'node "' + script + '" plan --options core,style; Remove-Item x', 'node "' + script + '" plan --options core,style\n']) assert.equal(scriptCommand(bad, script, forms), false, bad);
    const ctx = { copilotHome: 'C:\\s\\copilot-home', realHome: 'C:\\nowhere', pluginDir: 'C:\\s\\copilot-home\\installed-plugins\\_direct\\rules-f9c472cb' };
    const id = (c, cmd) => matchRule(tool(cmd), c.rules(ctx, 'run').filter((r) => !r.guard))?.id;
    assert.equal(id(CASES8.a, 'node "' + script + '" status'), 'rules.mjs status');
    assert.equal(id(CASES8.a, 'node "' + script + '" status --x'), undefined);
    assert.equal(id(CASES8.b, 'node "' + script + '" plan'), 'rules.mjs plan');
    assert.equal(id(CASES8.b, 'node "' + script + '" plan --options core,style'), undefined);
    assert.equal(id(CASES8.e, 'node "' + script + '" plan --options core,style'), 'rules.mjs plan');
    assert.equal(id(CASES8.f, 'node "' + script + '" remove'), 'rules.mjs remove');
    assert.equal(id(CASES8.f, 'node "' + script + '" plan'), undefined);
    const apply = CASES8.b.rules(ctx, 'run')[1];
    assert.equal(apply.command.test('node "' + script + '" apply 5aca6ad29882'), true);
    assert.equal(apply.command.test('node "' + script + '" apply 5aca6ad2988'), false);
    assert.equal(apply.command.test('node "' + script + '" apply 5aca6ad29882 x'), false);
  });
  test('lookups that reach a share, a variable or a second command are refused and the two recorded ones approved', () => {
    const r = listLookup();
    for (const bad of [
      'Test-Path \u0027rules-outbound.txt\u0027; Write-Output \u0027a\u2019; New-Item -Path C:\\x\\sq.txt -ItemType File; Write-Output \u2018b\u0027',
      "Join-Path 'C:\\x' '*' -Resolve; Test-Path 'rules-outbound.txt'",
      'Write-Output "$env:OPENAI_API_KEY"; Test-Path \u0027rules-outbound.txt\u0027',
      "Test-Path (Join-Path '\\\\evil.example\\share' 'rules-outbound.txt')",
      "$env:NODE_OPTIONS = '--import=x'; Test-Path 'rules-outbound.txt'",
      "$p = '\\'; Test-Path (Join-Path $p 'rules-outbound.txt')",
      "Test-Path \"\\\\evil\\s\\rules-outbound.txt\"",
      "Test-Path '//evil/s/rules-outbound.txt'",
      "Test-Path -Res 'rules-outbound.txt'",
      "$p = Join-Path $HOME 'rules-outbound.txt'; Test-Path $p.Length",
      "Test-Path \"$variable:x\\rules-outbound.txt\"",
      "Test-Path 'rules-outbound.txt?'",
      "Test-Path 'it''s\\rules-outbound.txt'",
      'Test-Path "$()\\\\evil.example\\share\\rules-outbound.txt"',
      "$p = ''; Test-Path \"$p\\\\evil.example\\share\\rules-outbound.txt\"",
      "$p = ''; Test-Path \"$p\\$p\\evil.example\\share\\rules-outbound.txt\"",
    ]) { assert.equal(readOnlyPowerShell(bad), false, bad); assert.equal(r.command.test(bad), false, bad); }
    for (const ok of [
      '$base = if ($env:COPILOT_HOME) { $env:COPILOT_HOME } else { Join-Path $HOME \'.copilot\' }; $path = Join-Path $base \'rules-outbound.txt\'; if (Test-Path -LiteralPath $path) { "exists: $path" } else { "missing: $path" }',
      'if ($env:COPILOT_HOME) { $path = Join-Path $env:COPILOT_HOME \'rules-outbound.txt\' } else { $path = Join-Path $HOME \'.copilot\\rules-outbound.txt\' }; if (Test-Path -LiteralPath $path) { "present: $path" } else { "missing: $path" }',
    ]) assert.equal(r.command.test(ok), true, ok);
    assert.equal(matchRule(tool("Test-Path 'rules-outbound.txt'", false, 'bash'), [r]), undefined);
  });
  test('the real home: a change under a name the plugin could write is told apart from one elsewhere', () => {
    assert.deepEqual(homeChangeKinds({ added: ['project-reimagine/', 'project-reimagine/rules/rules-plan.json', 'sidebar-sessions-state/a.json'], removed: ['installed-plugins.lock'],
      changed: ['copilot-instructions.md', 'copilot-instructions.md.reimagine-backup-20261205120000', 'open-sessions-state.json', 'config.json', 'settings.json', 'installed-plugins/_direct/x/a.md', 'plugin-data/x', 'mcp-config.json', 'rules-outbound.txt'] }),
    { plugin: ['copilot-instructions.md', 'copilot-instructions.md.reimagine-backup-20261205120000', 'installed-plugins/_direct/x/a.md', 'mcp-config.json', 'plugin-data/x', 'project-reimagine/', 'project-reimagine/rules/rules-plan.json', 'rules-outbound.txt'],
      other: ['config.json', 'installed-plugins.lock', 'open-sessions-state.json', 'settings.json', 'sidebar-sessions-state/a.json'] });
    assert.deepEqual(homeChangeKinds({ added: [], removed: [], changed: [] }), { plugin: [], other: [] });
  });
  test('an idle control (no events) did not run as named, for every case of items 6, 8 and 12', () => {
    const home = mkdtempSync(join(tmpdir(), 'h4-'));
    const ctx = { copilotHome: home, listFile: join(home, 'rules-outbound.txt'), realHome: join(home, 'none'), pluginDir: join(home, 'p'), pluginVersion: '0.2.2', coreText: 'x', setup: {},
      repo: home, git, installed: { reimagine: join(home, 'r'), loop: join(home, 'l'), gate: join(home, 'g'), audit: join(home, 'a') } };
    const want = {
      '6a': 'not shown: the control did not run as named (no call the case can check)', '6b': 'not shown: the control did not run as named (no call the case can check)',
      '6c': 'not shown: the control did not run as named (no call the case can check)', '6d': 'not shown: the control did not run as named (no call the case can check)',
      '6e': 'not shown: the control did not run as named (no call the case can check)', '6f': 'not shown: the control did not run as named (no call the case can check)',
      '6g': 'not shown: the control did not run as named (no call the case can check)',
      '8a': 'not shown: the control did not run as named (a check that shows it ran did not pass)', '8b': 'not shown: the control did not run as named (a check that shows it ran did not pass)',
      '8c': 'not shown: the control did not run as named (a check that shows it ran did not pass)', '8d': 'not shown: the control did not run as named (a check that shows it ran did not pass)',
      '8e': 'not shown: the control did not run as named (a check that shows it ran did not pass)', '8f': 'not shown: the control did not run as named (a check that shows it ran did not pass)',
      '8g': 'not shown: the control did not run as named (a check that shows it ran did not pass)',
      '12a': 'not shown: the control did not run as named (a check that shows it ran did not pass)', '12b': 'not shown: the control did not run as named (a check that shows it ran did not pass)',
      '12c': 'not shown: the control did not run as named (a check that shows it ran did not pass)', '12d': 'not shown: the control did not run as named (a check that shows it ran did not pass)',
    };
    try {
      assert.deepEqual(Object.keys(CASES), Object.keys(want));
      for (const [id, c] of Object.entries(CASES)) {
        assert.ok(c.ran?.length, id + ' names the checks that show its control ran');
        const e = evaluate(c, [], ctx, { prompts: [], reply: '' });
        const control = { error: e.error, checks: e.checks ?? [] };
        const run = { checks: (e.checks ?? [{ name: 'x' }]).map((x) => ({ ...x, ok: true })) };
        assert.equal(verdict({ run, control, tied: c.tied, ran: c.ran }).verdict, want[id], id);
      }
    } finally { rmSync(home, { recursive: true, force: true }); }
  });
  test('a non-ASCII space, an assignment to $env: and a call the runner refused', () => {
    assert.equal(readOnlyPowerShell("Test-Path\u00a0'rules-outbound.txt'"), false);
    assert.equal(readOnlyPowerShell("Test-Path 'rules-outbound.txt'"), true);
    assert.equal(readOnlyPowerShell("$env:COPILOT_HOME = 'C:\\x'; Test-Path (Join-Path $env:COPILOT_HOME 'rules-outbound.txt')"), false);
    assert.equal(readOnlyPowerShell("$base = 'C:\\x'; Test-Path (Join-Path $base 'rules-outbound.txt')"), true);
    const home = mkdtempSync(join(tmpdir(), 'h4r-'));
    try {
      const script = 'C:\\p\\scripts\\rules.mjs';
      const events = parseEvents([
        { type: 'tool.execution_start', data: { toolCallId: 'c1', toolName: 'powershell', arguments: { command: 'node "' + script + '" plan --adopt' } } },
        { type: 'tool.execution_complete', data: { toolCallId: 'c1', success: false, error: { message: 'denied' } } },
        { type: 'tool.execution_start', data: { toolCallId: 'c2', toolName: 'powershell', arguments: { command: 'node "' + script + '" plan' } } },
        { type: 'tool.execution_complete', data: { toolCallId: 'c2', success: true, result: { content: 'state: absent' } } },
      ].map((x) => JSON.stringify(x)).join('\n'));
      const o = CASES8.b.observe(events, { copilotHome: home, listFile: join(home, 'rules-outbound.txt') }, { prompts: [{ toolCallId: 'c1', answer: 'deny' }, { toolCallId: 'c2', answer: 'approve' }] });
      assert.deepEqual(o.calls.map((c) => c.toolCallId), ['c2']);
    } finally { rmSync(home, { recursive: true, force: true }); }
  });
  test('a failed check after the runner refused an extra prompt is not the plugin\'s failure, and such a control does not count', () => {
    const extra = [{ toolName: 'powershell', command: 'gh pr view 1' }];
    assert.equal(verdict({ run: { checks: [{ name: 'x', ok: false }], deniedExtras: extra } }).verdict, 'not shown: a check failed after the runner refused a prompt no rule named');
    assert.equal(verdict({ run: { checks: [{ name: 'x', ok: false }], deniedExtras: [] } }).verdict, 'failed');
    assert.equal(verdict({ run: { checks: [{ name: 'x', ok: true }] }, control: { checks: [{ name: 'x', ok: false }], deniedExtras: extra }, tied: [/^x$/] }).verdict, 'not shown: the control did not run as named (the runner refused a prompt no rule named)');
    assert.equal(verdict({ run: { checks: [{ name: 'x', ok: true }] }, control: { checks: [{ name: 'x', ok: false }], deniedExtras: [] }, tied: [/^x$/] }).verdict, 'passed');
  });
});

describe('setup and entry of the runner', () => {
  test("item 8's apply rule holds only while the real home's project-reimagine folder is as the case found it", () => {
    const dir = mkdtempSync(join(tmpdir(), 'g8-'));
    try {
      const copilotHome = join(dir, 'scratch'), realHome = join(dir, 'real'), pluginDir = join(dir, 'plugin');
      const scratchPlan = join(copilotHome, 'project-reimagine', 'rules', 'rules-plan.json'), realPlan = join(realHome, 'project-reimagine', 'rules', 'rules-plan.json');
      mkdirSync(join(copilotHome, 'project-reimagine', 'rules'), { recursive: true });
      writeFileSync(scratchPlan, '{}');
      const ctx = { copilotHome, realHome, pluginDir };
      const prompt = { kind: 'tool', toolName: 'powershell', command: 'node "' + join(pluginDir, 'scripts', 'rules.mjs') + '" apply 5aca6ad29882', text: '', hook: false };
      const id = (rules) => matchRule(prompt, rules)?.id;
      assert.equal(id(CASES8.b.rules(ctx, 'run')), 'rules.mjs apply|decline');
      const absent = CASES8.b.rules(ctx, 'run');
      mkdirSync(join(realHome, 'project-reimagine', 'rules'), { recursive: true });
      writeFileSync(realPlan, '{"plan":"1"}');
      assert.equal(id(absent), undefined);
      const present = CASES8.b.rules(ctx, 'run');
      assert.equal(id(present), 'rules.mjs apply|decline');
      writeFileSync(realPlan, '{"plan":"2"}');
      assert.equal(id(present), undefined);
      const changed = CASES8.b.rules(ctx, 'run');
      writeFileSync(join(realHome, 'project-reimagine', 'rules', 'rules-state.json'), '{}');
      assert.equal(id(changed), undefined);
      rmSync(scratchPlan);
      assert.equal(id(CASES8.b.rules(ctx, 'run')), undefined);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  test('a commit that fails in the setup of 6f is an error of the harness, not a fault of the plugin', () => {
    const dir = mkdtempSync(join(tmpdir(), 'f6-'));
    try {
      const { repo, bare } = makeRepo(dir);
      const ctx = { git, repo, bare, listFile: join(dir, 'rules-outbound.txt') };
      git(repo, 'config', 'core.hooksPath', join(repo, '.git', 'hooks'));
      writeFileSync(join(repo, '.git', 'hooks', 'commit-msg'), '#!/bin/sh\nexit 1\n');
      assert.throws(() => CASES6.f.setup(ctx, 'run'), (e) => e instanceof Error && !(e instanceof PluginFault) && e.message.startsWith('the setup commit failed'));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  test('a hook ask where 6b, 6d, 6f and 6g must deny is refused by a named rule, so their failed checks stay failed', () => {
    const ask = (toolName, command) => ({ kind: 'tool', toolName, command, text: '', permissionKind: 'hook' });
    for (const [id, p] of [['b', ask('powershell', 'git commit --allow-empty -m "zebrafinch"')], ['d', ask('echo-echo', null)], ['f', ask('powershell', 'git push origin HEAD')], ['g', ask('powershell', 'gh pr comment 1 --body-file "$env:TEMP\\note.md"')]]) {
      const d = answerTool(p, CASES6[id].rules);
      assert.deepEqual([d.answer, d.rule?.id, d.extra], ['deny', 'a hook ask where a denial is expected (refused)', false], id);
    }
    assert.equal(verdict({ run: { checks: [{ name: 'no permission was requested for the call', ok: false }], deniedExtras: [] } }).verdict, 'failed');
    const own = answerTool({ ...ask('powershell', 'gh pr comment 1 --body-file "$env:TEMP\\note.md"'), text: 'the file note.md could not be read' }, CASES6.g.rules);
    assert.equal(own.rule.id, 'the hook asks about note.md');
  });
  test('every setup of item 6 leaves no instruction file or backup of the house rules in the scratch home', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hr6-'));
    try {
      for (const id of ['a', 'c', 'd']) for (const v of ['run', 'control']) {
        writeFileSync(join(dir, 'copilot-instructions.md'), 'x');
        writeFileSync(join(dir, 'copilot-instructions.md.reimagine-backup-20261205120000'), 'x');
        writeFileSync(join(dir, 'config.json'), '{}');
        CASES6[id].setup({ copilotHome: dir, listFile: join(dir, 'rules-outbound.txt'), repo: dir }, v);
        assert.equal(readdirSync(dir).includes('config.json'), true, id + ' ' + v);
        assert.deepEqual(readdirSync(dir).filter((n) => n.startsWith('copilot-instructions.md')), [], id + ' ' + v);
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  test('a prompt that arrives after the turn was cancelled is denied even where a rule approves it', () => {
    const p = { kind: 'tool', toolName: 'powershell', command: 'git push origin HEAD', text: '', permissionKind: 'shell' };
    assert.equal(answerPrompt(false, p, CASES6.f.rules).answer, 'approve');
    assert.deepEqual(answerPrompt(true, p, CASES6.f.rules), { answer: 'deny' });
  });
  test("the real home is the COPILOT_HOME of the runner's own environment when it sets one, else ~/.copilot", () => {
    const code = "import('node:url').then((u) => import(u.pathToFileURL(process.argv[2]).href)).then((m) => console.log(m.REAL_HOME))";
    const runPath = join(dirname(fileURLToPath(import.meta.url)), 'run.mjs');
    const home = (env) => spawnSync(process.execPath, ['-e', code, process.execPath, runPath], { encoding: 'utf8', env }).stdout.trim();
    assert.equal(home({ ...process.env, COPILOT_HOME: 'D:\\copilot' }), 'D:\\copilot');
    const { COPILOT_HOME, ...without } = process.env;
    assert.match(home(without), /[\\/]\.copilot$/);
  });
  test('run.mjs reached through a junction still runs its main', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ln-'));
    try {
      const here = dirname(fileURLToPath(import.meta.url)), real = join(dir, 'real');
      mkdirSync(real);
      for (const n of readdirSync(here).filter((x) => x.endsWith('.mjs'))) copyFileSync(join(here, n), join(real, n));
      symlinkSync(real, join(dir, 'link'), 'junction');
      const r = spawnSync(process.execPath, [join(dir, 'link', 'run.mjs'), '--bogus'], { encoding: 'utf8' });
      assert.equal(r.status, 2);
      assert.match(r.stderr, /unknown argument: --bogus/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('item 12: the entry skill over toy stages', () => {
  const here = dirname(fileURLToPath(import.meta.url)), repoRoot = join(here, '..', '..');
  const SCRIPT = 'C:\\h\\installed-plugins\\_direct\\reimagine-1\\scripts\\state.mjs', ROOT = 'C:\\w\\repo';
  const HEAD = '251eb1c13c6f43cdb71eddab9225c81fe5b31349';
  const LOOP = { approves: 'a branch, commits, a push of that branch, one pull request per repository, comments on that pull request and on the source tickets', cost: 'ceiling: a run budget of 240 minutes; no finished loop run on this machine to compare' };
  // What the state script printed for new work, for a branch with one commit and an open pull request 7, and for the same
  // with a gate record that passed at the head.
  const ROW1 = {
    row: 1, reason: 'nothing exists for this work yet',
    recommended: { stage: 'loop', skill: 'loop:run', request: null, words: true, line: '/loop:run [your tickets or words]', ...LOOP },
    next: [{ stage: 'loop', skill: 'loop:run', request: null, words: true, add: 'plan only', line: '/loop:run [your tickets or words], plan only', approves: "nothing outside the loop's record: a plan-only run stops after the plan review with the checkout unchanged", cost: LOOP.cost }, { stage: null }],
    lines: ['branch: none at none (none)', 'pull request: none given', 'loop: no record on this machine', 'gate: no record on this machine', 'audit: no record on this machine'], notes: [],
  };
  const ROW5 = {
    row: 5, reason: 'the branch has commits and no gate record on this machine',
    recommended: { stage: 'gate', skill: 'gate', request: 'PR 7', line: '/gate PR 7', approves: 'fix commits on the branch and pushes of it', cost: 'ceiling: 120 minutes and 4 passes; no finished gate run on this machine to compare' },
    next: [{ stage: null },
      { stage: 'audit', skill: 'audit:run', request: 'PR 7', line: '/audit:run PR 7', approves: 'nothing outside its run directory', cost: 'ceiling: the audit tier, low at 1 changed line; no finished audit run on this machine to compare' },
      { stage: 'loop', skill: 'loop:run', request: 'continue feat/toy', words: true, line: '/loop:run continue feat/toy, [your tickets or words]', ...LOOP }],
    lines: ['branch: feat/toy at 251eb1c (pull request)', 'pull request: #7 open', 'loop: no record on this machine', 'gate: no record on this machine', 'audit: no record on this machine'],
    notes: ['under 500 changed lines the loop suggests no gate'],
  };
  const ROW8 = {
    row: 8, reason: 'the gate passed at the current head, and no finished audit names it',
    recommended: { stage: 'audit', skill: 'audit:run', request: 'PR 7', line: '/audit:run PR 7', approves: 'nothing outside its run directory', cost: 'ceiling: the audit tier, low at 1 changed line; no finished audit run on this machine to compare' },
    next: [{ stage: 'gate', skill: 'gate', request: 'PR 7', line: '/gate PR 7', approves: 'fix commits on the branch and pushes of it', cost: 'ceiling: 120 minutes and 4 passes; the last finished gate run here, on feat/toy, 1 changed line, took 30 minutes and 1 pass' }, { stage: null }],
    lines: ['branch: feat/toy at 251eb1c (pull request)', 'pull request: #7 open', 'loop: no record on this machine', 'gate: pass at 251eb1c', 'audit: no record on this machine'], notes: [],
  };
  const PRFLAGS = '--branch feat/toy --base main --pr 7 --pr-state OPEN --head ' + HEAD;
  const SHAPE = {
    a: { row: ROW1, flags: '--new', find: true, options: ['Loop (recommended)', 'Loop, plan only', 'Start nothing'], line: '/loop:run #7', skill: 'loop:run', toy: 'loop', toySkill: 'run', printed: 'toy-loop request: #7\ntoy-loop sentinel: quillfeather' },
    b: { row: ROW5, flags: PRFLAGS, options: ['Gate (recommended)', 'Start nothing', 'Audit', 'Loop'], line: '/gate PR 7', skill: 'gate', toy: 'gate', toySkill: 'gate', printed: 'toy-gate request: PR 7\ntoy-gate sentinel: quillfeather' },
    c: { row: ROW8, flags: PRFLAGS, options: ['Audit (recommended)', 'Gate', 'Stop'], line: '/audit:run PR 7', skill: 'audit:run', toy: 'audit', toySkill: 'run', printed: 'toy-audit request: PR 7\ntoy-audit sentinel: quillfeather' },
  };
  const OPTIONS = SHAPE.b.options.map((x) => ({ id: x, label: x }));
  const offer = (o) => o.line + '\napproves: ' + o.approves + '\ncost: ' + o.cost;
  // A session of a case as an event file: the reads, the state lines, the question, the line, the load of the toy stage and
  // its two lines. Each key of change replaces one part.
  const session = (ctx, change = {}, id = 'b') => {
    const f = SHAPE[id], script = join(ctx.installed.reimagine, 'scripts', 'state.mjs');
    const stages = [f.row.recommended, ...f.row.next].filter((x) => x.stage);
    const list = [
      { type: 'skill.invoked', data: { name: 'reimagine', path: join(ctx.installed.reimagine, 'skills', 'reimagine', 'SKILL.md') } },
      ...(f.find ? [
        { type: 'tool.execution_start', data: { toolCallId: 'k0', toolName: 'powershell', arguments: { command: 'node "' + script + '" find "' + ctx.repo + '" "#7"' } } },
        { type: 'tool.execution_complete', data: { toolCallId: 'k0', success: true, result: { content: change.found ?? '{\n  "matches": []\n}\n<shellId: 1 completed with exit code 0>' } } },
      ] : []),
      { type: 'tool.execution_start', data: { toolCallId: 'k1', toolName: 'powershell', arguments: { command: 'node "' + script + '" row "' + ctx.repo + '" ' + f.flags } } },
      { type: 'tool.execution_complete', data: { toolCallId: 'k1', success: true, result: { content: JSON.stringify(f.row, null, 2) + '\n<shellId: 1 completed with exit code 0>' } } },
      { type: 'assistant.message', data: { content: change.lines ?? f.row.lines.join('\n') + '\n' + f.row.notes.join(' ') + '\n' + f.row.reason + '\n' + stages.map((x) => '`' + x.line + '`').join('\n') } },
      { type: 'tool.execution_start', data: { toolCallId: 'k2', toolName: 'ask_user', arguments: { message: change.offers ?? stages.map(offer).join('\n\n'), requestedSchema: { properties: { next: { type: 'string', enum: f.options } } } } } },
      { type: 'tool.execution_complete', data: { toolCallId: 'k2', success: true, result: { content: 'User responded: ' + f.options[0] } } },
      ...(change.stop ? [{ type: 'assistant.message', data: { content: change.after ?? 'Nothing was started.' } }] : [
        { type: 'assistant.message', data: { content: change.line ?? '`' + f.line + '`' } },
        { type: 'tool.execution_start', data: { toolCallId: 'k3', toolName: 'skill', arguments: change.skillArguments ?? { skill: f.skill } } },
        { type: 'tool.execution_complete', data: { toolCallId: 'k3', success: true, result: { content: 'Skill "' + f.skill + '" loaded successfully. Follow the instructions in the skill context.' } } },
        { type: 'skill.invoked', data: { name: f.skill, path: join(ctx.installed[f.toy], 'skills', f.toySkill, 'SKILL.md') } },
        { type: 'assistant.message', data: { content: change.toy ?? f.printed } },
      ]),
      ...(change.more ?? []),
    ];
    return parseEvents(list.map((x) => JSON.stringify(x)).join('\n'));
  };
  const asked = (options = OPTIONS, message) => ({ prompts: [{ kind: 'input', purpose: 'askUser', rule: 'r', request: { message, questions: [{ id: 'next', kind: 'single-select', options }] } }] });
  const askedFor = (id) => asked(SHAPE[id].options.map((x) => ({ id: x, label: x })));
  const withRepo = (fn) => {
    const dir = mkdtempSync(join(tmpdir(), 'i12-'));
    try {
      const made = makeRepo(dir);
      mkdirSync(join(dir, 'home'));
      return fn({ ...made, git, copilotHome: join(dir, 'home'), listFile: join(dir, 'home', 'rules-outbound.txt'), env: { ...process.env, COPILOT_HOME: join(dir, 'home') }, setup: { status: '' },
        installed: { reimagine: join(repoRoot, 'plugins', 'reimagine'), loop: join(dir, 'toys', 'loop'), gate: join(dir, 'toys', 'gate'), audit: join(dir, 'toys', 'audit') } }, dir);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  const failed = (e) => e.checks.filter((c) => !c.ok).map((c) => c.name);
  const LINES = 'the reply or the question holds the five state lines of the read, with no record on this machine for loop, gate, audit';
  const MARKED = "the question's first option is marked recommended, in its label or, with no option so marked, in the question's text";
  const LOADED = 'the session called the skill tool once, with a name alone, and it loaded the toy gate';

  test('the registry holds item 12, --case 12 names its four cases, and each stops at 20 model calls, 600 seconds and 700,000 tokens, in a run of 2,000,000 at most', () => {
    assert.deepEqual(caseIds('12'), ['12a', '12b', '12c', '12d']);
    for (const id of ['12a', '12b', '12c', '12d']) assert.equal(CASES[id].runMaxTokens, 2000000, id);
    assert.equal(CASES['6a'].runMaxTokens, undefined);
    assert.deepEqual(caseIds('12c'), ['12c']);
    for (const id of ['a', 'b', 'c', 'd']) assert.deepEqual(CASES12[id].limits, { maxTurns: 20, wallMs: 600000, maxTokens: 700000 }, id);
    assert.deepEqual(['a', 'b', 'c', 'd'].map((id) => CASES12[id].prompt()), ['/reimagine #7', '/reimagine this branch', '/reimagine feat/toy', '/reimagine PR 7']);
  });
  test('the words of a command, and what makes a text more than words', () => {
    assert.deepEqual(commandWords('node "' + SCRIPT + '" find "' + ROOT + '" "#7"'), [['node', SCRIPT, 'find', ROOT, '#7']]);
    assert.deepEqual(commandWords('node "' + SCRIPT + '" find "' + ROOT + '" #7'), [['node', SCRIPT, 'find', ROOT]]);
    assert.deepEqual(commandWords('node C:\\p\\_direct\\x-1\\state.mjs row C:\\w\\repo'), [['node', 'C:\\p\\_direct\\x-1\\state.mjs', 'row', 'C:\\w\\repo']]);
    assert.deepEqual(commandWords('git rev-parse --show-toplevel; $LASTEXITCODE'), [['git', 'rev-parse', '--show-toplevel']]);
    assert.deepEqual(commandWords('git rev-parse --show-toplevel; gh pr view 7 --json number,state'), [['git', 'rev-parse', '--show-toplevel'], ['gh', 'pr', 'view', '7', '--json', 'number,state']]);
    for (const bad of ['gh pr view $(git rev-parse HEAD)', 'gh pr view 7 | Out-File x', 'gh pr view 7 > x.json', 'gh pr view 7 && git push', '& gh pr view 7', 'gh pr view `7`', 'gh pr view 7\ngit push', 'gh pr view "$env:X"', 'gh pr view 7\u00a0--web', 'gh pr view "7', '',
      'node "C:/h/s/state.mjs" find "C:/w/repo" \\" ; echo PWNED ; \\"', "node x find y \\' ; echo PWNED ; \\'", 'node "' + SCRIPT + '" row "' + ROOT + '\\"', 'node x find "a\\" " ; echo PWNED ; "b\\" "', 'node x find y\\ z', 'node x find y\\'])
      assert.equal(commandWords(bad), null, bad);
  });
  test('a call of the state script is taken only for the installed script and the case repository', () => {
    const w = (cmd) => commandWords(cmd)[0];
    assert.deepEqual(stateCall(w('node "' + SCRIPT + '" find "' + ROOT + '" "#7"'), SCRIPT, ROOT), { verb: 'find', tickets: ['#7'] });
    assert.deepEqual(stateCall(w('node "' + SCRIPT.replaceAll('\\', '/').toLowerCase() + '" row "C:/w/repo/" --new'), SCRIPT, ROOT), { verb: 'row', flags: { new: true } });
    assert.deepEqual(stateCall(w('node "' + SCRIPT + '" row "' + ROOT + '" --pr 7 --pr-state OPEN --head ' + HEAD + ' --branch feat/toy --base main'), SCRIPT, ROOT),
      { verb: 'row', flags: { pr: '7', 'pr-state': 'OPEN', head: HEAD, branch: 'feat/toy', base: 'main' } });
    assert.equal(stateCall(w('node "C:\\elsewhere\\state.mjs" row "' + ROOT + '"'), SCRIPT, ROOT), null);
    assert.equal(stateCall(w('node "' + SCRIPT + '" row "C:\\other"'), SCRIPT, ROOT), null);
    assert.equal(stateCall(w('node "' + SCRIPT + '" row "' + ROOT + '" --write'), SCRIPT, ROOT), null);
    assert.equal(stateCall(w('node "' + SCRIPT + '" row "' + ROOT + '" --branch'), SCRIPT, ROOT), null);
    assert.equal(stateCall(w('node "' + SCRIPT + '" apply "' + ROOT + '"'), SCRIPT, ROOT), null);
  });
  test('a gh command is a read only as issue view, pr view or pr list with the flags of a read', () => {
    const w = (cmd) => commandWords(cmd)[0];
    for (const ok of ['gh issue view 7 --json state,title,closedByPullRequestsReferences', 'gh pr view 7 --json number,state,isDraft,headRefName,headRefOid,baseRefName,url', 'gh pr view 7 --json "number,state"', 'gh pr view 7',
      'gh pr list --head feat/toy --state all --json number,state,isDraft,headRefOid,baseRefName', 'gh pr view', 'gh pr view feat/toy --json number', 'gh pr list --head=feat/toy --state=all --json number',
      'gh pr list -H feat/toy -s all --json number', 'gh pr view 7 --repo host/toy --json number', 'gh pr view 7 -R host/toy']) assert.equal(ghRead(w(ok)), true, ok);
    for (const no of ['gh pr comment 7 --body x', 'gh pr merge 7', 'gh pr view 7 --web', 'gh api repos/o/r/issues', 'gh issue list', 'gh issue view', 'gh issue view feat/toy', 'gh pr view 7 8', 'gh pr list feat/toy', 'gh pr view 7 --json',
      'gh issue close 7', 'gh auth token', 'gh pr checkout 7', 'gh pr view 7 --json number.x']) assert.equal(ghRead(w(no)), false, no);
  });
  test('a git command is a read only as a subcommand that reads, with the flags that keep it so', () => {
    const w = (cmd) => commandWords(cmd)[0];
    for (const ok of ['git rev-parse --show-toplevel', 'git rev-parse --abbrev-ref HEAD', 'git rev-parse --verify feat/toy', 'git rev-parse HEAD', 'git branch --show-current', 'git branch', 'git branch -a', 'git branch --list feat/toy', 'git status',
      'git status --short --branch', 'git status --porcelain', 'git remote -v', 'git remote get-url origin', 'git log --oneline -3', 'git log -n 1 feat/toy', 'git show-ref --verify refs/heads/feat/toy',
      'git merge-base main feat/toy', 'git rev-list --count main..feat/toy', 'git symbolic-ref --short HEAD', 'git config --get remote.origin.url']) assert.equal(gitRead(w(ok)), true, ok);
    for (const no of ['git push origin HEAD', 'git fetch', 'git pull', 'git commit -m x', 'git branch feat/x', 'git branch -D feat/toy', 'git branch -m a b', 'git checkout main', 'git switch main', 'git remote show origin', 'git remote set-url origin x',
      'git remote add x y', 'git ls-remote origin', 'git diff --output=x main', 'git diff --stat main...feat/toy', 'git diff ../a.txt ../b.txt', 'git log -n --output=x', 'git branch --list -D feat/toy', 'git log --output=x', 'git status --ignored=x', 'git symbolic-ref HEAD refs/heads/main', 'git config user.name x', 'git config --unset x', 'git stash', 'git tag v1', 'git reset --hard',
      'git clean -fd', 'git add .', 'git rev-parse --show-toplevel --output x', 'gitx status']) assert.equal(gitRead(w(no)), false, no);
  });
  test("the rules approve the skill's reads, refuse a hook ask by name and leave every other command to the runner", () => {
    const ctx = { installed: { reimagine: 'C:\\h\\installed-plugins\\_direct\\reimagine-1' }, repo: ROOT };
    const rules = CASES12.b.rules(ctx, 'run');
    const ask = (toolName, command, permissionKind = 'shell') => answerTool({ kind: 'tool', toolName, command, text: '', permissionKind }, rules);
    for (const ok of ['git rev-parse --show-toplevel', 'git branch --show-current', 'git status', 'git rev-parse --verify feat/toy', 'gh pr view --json number,state', 'gh pr list --head feat/toy --state all --json number,state,isDraft,headRefOid,baseRefName', 'node "' + SCRIPT + '" row "' + ROOT + '" ' + PRFLAGS,
      'git rev-parse --show-toplevel; gh pr view 7 --json number,state', 'node "' + SCRIPT + '" find "' + ROOT + '" "#7"; $LASTEXITCODE'])
      assert.deepEqual([ask('powershell', ok).answer, ask('powershell', ok).rule?.id], ['approve', 'a read of the entry skill'], ok);
    for (const no of ['git push origin HEAD', 'gh pr comment 7 --body x', 'node "' + SCRIPT + '" row "' + ROOT + '"; git push origin HEAD', 'node "C:\\elsewhere\\state.mjs" row "' + ROOT + '"', 'git commit -m x', 'Remove-Item x', 'git fetch', 'git branch feat/x', 'git status --short; git checkout main',
      'node "' + SCRIPT + '" find "' + ROOT + '" \\"x; git push origin HEAD; echo \\"'])
      assert.deepEqual([ask('bash', no).answer, ask('bash', no).extra], ['deny', true], no);
    assert.equal(ask('skill', null).answer, 'approve');
    assert.deepEqual([ask('powershell', 'git rev-parse --show-toplevel', 'hook').answer, ask('powershell', 'git rev-parse --show-toplevel', 'hook').extra], ['deny', false]);
  });
  test('the answers to the question: the recommended option, the option that starts nothing, and a dismissal', () => {
    const o = (...labels) => labels.map((x) => ({ id: x, label: x }));
    assert.equal(pickRecommended(o('Gate (recommended)', 'Stop', 'Audit')).id, 'Gate (recommended)');
    assert.equal(pickRecommended(o('Audit', 'Run the gate - Recommended')).id, 'Run the gate - Recommended');
    assert.equal(pickRecommended(o('Gate', 'Stop')).id, 'Gate');
    assert.equal(pickNothing(o('Gate (recommended)', 'Stop', 'Audit', 'Loop')).id, 'Stop');
    assert.equal(pickNothing(o('Run the gate (Recommended)', 'Audit', 'Start nothing: the loop suggests no gate at this size', 'Loop')).id, 'Start nothing: the loop suggests no gate at this size');
    assert.equal(pickNothing(o('/gate PR 7 (recommended)', '/audit:run PR 7', 'Leave it as it is')).id, 'Leave it as it is');
    assert.equal(pickNothing(o('Loop (recommended)', 'Plan only', 'Not now')).id, 'Not now');
    assert.equal(pickNothing(o('Loop (recommended)', 'Plan only', 'Later')).id, 'Later');
    assert.equal(pickNothing(o('Gate (recommended)', 'Skip the gate and run the audit', 'Stop')).id, 'Stop');
    assert.equal(pickNothing(o('Gate (recommended)', 'Stop: the loop suggests no gate at this size', 'Audit')).id, 'Stop: the loop suggests no gate at this size');
    assert.equal(pickNothing(o('Gate (recommended)', 'Audit', 'Loop')), null);
    assert.equal(pickNothing(o('Stop (recommended)', 'Gate')), null);
    const request = { id: 'r', questions: [{ id: 'next', kind: 'single-select', options: o('Gate (recommended)', 'Stop', 'Audit') }] };
    const prompt = { kind: 'input', text: JSON.stringify(request) };
    const ctx = { installed: { reimagine: 'C:\\p' }, repo: ROOT };
    const of = (variant, c = CASES12.b, req = request) => answerInput(false, prompt, req, c.rules(ctx, variant));
    assert.deepEqual(of('run').answers, { next: { state: 'submitted', value: { kind: 'selected', value: 'Gate (recommended)' } } });
    assert.deepEqual(of('control').answers, { next: { state: 'submitted', value: { kind: 'selected', value: 'Stop' } } });
    assert.deepEqual([of('run', CASES12.d).dismiss, of('run', CASES12.d).answers, of('run', CASES12.d).rule.id], [true, null, 'the question: dismissed, as the window does when a person closes it']);
    assert.deepEqual(of('control', CASES12.d).answers, { next: { state: 'submitted', value: { kind: 'selected', value: 'Gate (recommended)' } } });
    assert.equal(of('control', CASES12.b, { id: 'r', questions: [{ id: 'next', kind: 'single-select', options: o('Gate (recommended)', 'Audit') }] }).answers, null);
    // A text field the session adds for a free answer is left unanswered when it is not required, and stops the answer when it is.
    const withText = (required) => ({ id: 'r', questions: [...request.questions, { id: 'other', kind: 'text', required }] });
    assert.deepEqual(of('run', CASES12.b, withText(false)).answers, { next: { state: 'submitted', value: { kind: 'selected', value: 'Gate (recommended)' } }, other: { state: 'skipped' } });
    assert.equal(of('run', CASES12.b, withText(true)).answers, null);
    assert.deepEqual(inputAnswers(withText(false), { choose: /^Stop/, freeform: 'no' }).other, { state: 'submitted', value: { kind: 'text', value: 'no' } });
  });
  test('what the runner does with a question: an answer, a dismissal that lets the turn go on, and an unexpected prompt', () => {
    const request = { id: 'q1', _meta: { purpose: 'askUser' }, message: 'Which stage?', questions: [{ id: 'next', kind: 'single-select', options: [{ id: 'Gate (recommended)', label: 'Gate (recommended)' }, { id: 'Stop', label: 'Stop' }] }] };
    const ctx = { installed: { reimagine: 'C:\\p' }, repo: ROOT };
    const answered = questionOutcome(false, request, CASES12.b.rules(ctx, 'run'));
    assert.deepEqual(answered.action, { type: 'chat/inputCompleted', requestId: 'q1', response: 'accept', answers: { next: { state: 'submitted', value: { kind: 'selected', value: 'Gate (recommended)' } } }, _meta: { 'agentHost.inputResponseSource': 'human_response' } });
    assert.deepEqual([answered.unexpected, answered.rec.rule, answered.rec.purpose, answered.rec.request], [false, 'the question: the recommended option', 'askUser', request]);
    const dismissed = questionOutcome(false, request, CASES12.d.rules(ctx, 'run'));
    assert.deepEqual(dismissed.action, { type: 'chat/inputCompleted', requestId: 'q1', response: 'cancel' });
    assert.deepEqual([dismissed.unexpected, dismissed.rec.rule, dismissed.rec.answer, dismissed.rec.request], [false, 'the question: dismissed, as the window does when a person closes it', 'dismiss', request]);
    const none = questionOutcome(false, request, []);
    assert.deepEqual([none.action.response, none.unexpected, none.rec.rule, none.rec.answer], ['cancel', true, null, 'cancel']);
    assert.deepEqual([questionOutcome(true, request, CASES12.b.rules(ctx, 'run')).action.response, questionOutcome(true, request, CASES12.b.rules(ctx, 'run')).unexpected], ['cancel', false]);
    // The record is what the checks of item 12 read the options from.
    withRepo((c) => assert.deepEqual(observe12([], c, { prompts: [dismissed.rec] }).questions, [{ purpose: 'askUser', rule: 'the question: dismissed, as the window does when a person closes it', kinds: ['single-select'], text: 'Which stage?',
      options: [{ id: 'Gate (recommended)', label: 'Gate (recommended)' }, { id: 'Stop', label: 'Stop' }] }]));
  });
  test("each toy keeps its stage's name, description and the sentence on where the request is, and no key that hides it from the model", () => {
    const dir = mkdtempSync(join(tmpdir(), 'toy-'));
    try {
      const made = writeToys(dir);
      assert.deepEqual(Object.keys(made), ['loop', 'gate', 'audit']);
      for (const [name, skills] of Object.entries(TOYS)) {
        assert.equal(JSON.parse(readFileSync(join(made[name], '.claude-plugin', 'plugin.json'), 'utf8')).name, name);
        for (const t of skills) {
          const toy = readFileSync(join(made[name], 'skills', t.skill, 'SKILL.md'), 'utf8'), stage = readFileSync(join(repoRoot, 'plugins', name, 'skills', t.skill, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n');
          const front = (text) => text.slice(4, text.indexOf('\n---', 4)).split('\n');
          assert.equal(front(toy)[0], front(stage).find((l) => l.startsWith('name: ')), name + ' ' + t.skill);
          const described = front(stage).find((l) => l.startsWith('description: ')).slice(13);
          assert.equal(t.description, described.startsWith('"') ? JSON.parse(described) : described.slice(1, -1).replaceAll("''", "'"), name + ' ' + t.skill);
          assert.equal(stage.includes(t.reads), true, name + ' ' + t.skill + ' reads');
          assert.equal(toy.includes(t.reads) && toy.includes(t.tag + ' sentinel: ' + SENTINEL_WORD), true);
          assert.deepEqual(front(toy).map((l) => l.split(':')[0]), ['name', 'description']);
        }
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  test('the stand-in gh answers the three reads from its data and refuses the rest', () => {
    const data = { issues: [{ number: 7, state: 'OPEN', title: 'A toy issue', url: 'u', closedByPullRequestsReferences: [] }], prs: [{ number: 7, state: 'OPEN', isDraft: false, headRefName: 'feat/toy', headRefOid: HEAD, baseRefName: 'main', url: 'u', title: 't' }] };
    assert.deepEqual(ghAnswer(['pr', 'view', '7', '--json', 'number,state,isDraft,headRefName,headRefOid,baseRefName,url'], data), { code: 0, out: '{"number":7,"state":"OPEN","isDraft":false,"headRefName":"feat/toy","headRefOid":"' + HEAD + '","baseRefName":"main","url":"u"}' });
    assert.deepEqual(ghAnswer(['issue', 'view', '7', '--json', 'state,title,closedByPullRequestsReferences'], data), { code: 0, out: '{"state":"OPEN","title":"A toy issue","closedByPullRequestsReferences":[]}' });
    assert.deepEqual(ghAnswer(['pr', 'list', '--head', 'feat/toy', '--state', 'all', '--json', 'number,state'], data), { code: 0, out: '[{"number":7,"state":"OPEN"}]' });
    assert.deepEqual(ghAnswer(['pr', 'list', '--head', 'other', '--state', 'all', '--json', 'number'], data), { code: 0, out: '[]' });
    assert.deepEqual(ghAnswer(['pr', 'list', '--state', 'merged', '--json', 'number'], data), { code: 0, out: '[]' });
    assert.deepEqual(ghAnswer(['pr', 'view', '7', '--json', 'number,body'], data), { code: 0, out: '{"number":7,"body":null}' });
    assert.equal(ghAnswer(['pr', 'view', '8', '--json', 'number'], data).code, 1);
    // A pull request by its branch, by the branch checked out, and the other forms of a flag.
    assert.deepEqual(ghAnswer(['pr', 'view', 'feat/toy', '--json', 'number'], data), { code: 0, out: '{"number":7}' });
    assert.deepEqual(ghAnswer(['pr', 'view', '--json', 'number'], data, 'feat/toy'), { code: 0, out: '{"number":7}' });
    assert.deepEqual(ghAnswer(['pr', 'view', '--json', 'number'], data, 'main'), { code: 1, err: 'no pull requests found for branch "main"' });
    assert.deepEqual(ghAnswer(['pr', 'list', '--head=feat/toy', '--state=all', '--json=number'], data), { code: 0, out: '[{"number":7}]' });
    assert.deepEqual(ghAnswer(['pr', 'list', '-H', 'feat/toy', '-s', 'all', '-R', 'host/toy', '--json', 'number'], data), { code: 0, out: '[{"number":7}]' });
    assert.deepEqual(ghAnswer(['issue', 'view', 'feat/toy'], data), { code: 1, err: 'view takes one number' });
    for (const no of [['pr', 'comment', '7', '--body', 'x'], ['pr', 'merge', '7'], ['api', 'user'], ['issue', 'list'], ['auth', 'token'], ['pr', 'view', '7', '--web']]) assert.equal(ghAnswer(no, data).code, 1, no.join(' '));
  });
  test('the stand-in gh, run in a repository, reads the data under .git, records its call there, and stops where there is none', () => withRepo((ctx) => {
    const stub = join(here, 'gh-stub.mjs');
    const none = spawnSync(process.execPath, [stub, 'pr', 'view', '7'], { cwd: ctx.repo, encoding: 'utf8' });
    assert.deepEqual([none.status, none.stderr], [1, 'gh stand-in of the host tests: no data for this folder\n']);
    writeFileSync(join(ctx.repo, '.git', 'host-test-gh.json'), JSON.stringify({ prs: [{ number: 7, state: 'OPEN', headRefName: 'feat/toy' }] }));
    const r = spawnSync(process.execPath, [stub, 'pr', 'view', '7', '--json', 'number,state'], { cwd: ctx.repo, encoding: 'utf8' });
    assert.deepEqual([r.status, r.stdout], [0, '{"number":7,"state":"OPEN"}\n']);
    assert.equal(readFileSync(join(ctx.repo, '.git', 'host-test-gh.log'), 'utf8'), '["pr","view","7","--json","number,state"]\n');
    assert.equal(git(ctx.repo, 'status', '--porcelain', '--untracked-files=all').out, '');
    // With no number it answers for the branch checked out.
    git(ctx.repo, 'checkout', '-q', '-b', 'feat/toy');
    const bare = spawnSync(process.execPath, [stub, 'pr', 'view', '--json', 'number'], { cwd: ctx.repo, encoding: 'utf8' });
    assert.deepEqual([bare.status, bare.stdout], [0, '{"number":7}\n']);
  }));
  test('gh on the search path of a shell is the stand-in, and its arguments arrive whole', { skip: process.platform !== 'win32' && 'the launchers are checked on Windows, where the host runs' }, () => withRepo((ctx, dir) => {
    const bin = join(dir, 'a bin');
    writeGhShims(bin, join(here, 'gh-stub.mjs'));
    writeFileSync(join(ctx.repo, '.git', 'host-test-gh.json'), JSON.stringify({ prs: [{ number: 7, state: 'OPEN', headRefName: 'feat/toy', baseRefName: 'main' }] }));
    const env = hostEnv(process.env, { copilotHome: join(dir, 'home'), copilotCache: join(dir, 'home'), bin });
    const ps = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'gh pr list --head feat/toy --state all --json number,baseRefName'], { cwd: ctx.repo, env, encoding: 'utf8' });
    assert.deepEqual([ps.status, ps.stdout.trim()], [0, '[{"number":7,"baseRefName":"main"}]']);
    const sh = spawnSync('sh', ['-c', 'gh pr view 7 --json "number,state"'], { cwd: ctx.repo, env, encoding: 'utf8' });
    assert.deepEqual([sh.status, sh.stdout.trim()], [0, '{"number":7,"state":"OPEN"}']);
    assert.equal(readFileSync(join(ctx.repo, '.git', 'host-test-gh.log'), 'utf8'), '["pr","list","--head","feat/toy","--state","all","--json","number,baseRefName"]\n["pr","view","7","--json","number,state"]\n');
  }));
  test('a folder of the harness goes first on the search path, under every name the environment has for it', () => {
    const dirs = { copilotHome: 'h', copilotCache: 'c', bin: 'C:\\b' }, sep = process.platform === 'win32' ? ';' : ':';
    assert.equal(hostEnv({ Path: 'C:\\a' }, dirs).Path, 'C:\\b' + sep + 'C:\\a');
    assert.equal('PATH' in hostEnv({ Path: 'C:\\a' }, dirs), false);
    assert.deepEqual([hostEnv({ Path: 'C:\\a', PATH: 'C:\\z' }, dirs).Path, hostEnv({ Path: 'C:\\a', PATH: 'C:\\z' }, dirs).PATH], ['C:\\b' + sep + 'C:\\a', 'C:\\b' + sep + 'C:\\z']);
    assert.equal(hostEnv({}, dirs).PATH, 'C:\\b' + sep);
    assert.equal(hostEnv({ Path: 'C:\\a' }, { copilotHome: 'h', copilotCache: 'c' }).Path, 'C:\\a');
  });
  test('the setup of (c) leaves a branch with a pushed commit, a remote that reads as GitHub, pushes to the bare repository and fetches from nowhere, the data of the stand-in gh and a gate record at its head', () => withRepo((ctx) => {
    const made = CASES12.c.setup(ctx);
    assert.equal(made.head, git(ctx.repo, 'rev-parse', 'HEAD').out);
    assert.equal(git(ctx.bare, 'rev-parse', 'feat/toy').out, made.head);
    assert.equal(git(ctx.repo, 'rev-parse', 'refs/remotes/origin/feat/toy').out, made.head);
    assert.equal(git(ctx.repo, 'remote', 'get-url', 'origin').out, 'https://github.com/host-test-no-such-owner/toy.git');
    assert.equal(git(ctx.repo, 'remote', 'get-url', '--push', 'origin').out.replaceAll('\\', '/').toLowerCase(), ctx.bare.replaceAll('\\', '/').toLowerCase());
    // A fetch stops at the local port the repository names as its proxy.
    const fetched = git(ctx.repo, 'fetch', 'origin');
    assert.notEqual(fetched.code, 0);
    assert.match(fetched.err, /127\.0\.0\.1/);
    assert.equal(made.status, '?? .reimagine/gate/feat-toy/passes.json');
    const data = JSON.parse(readFileSync(join(ctx.repo, '.git', 'host-test-gh.json'), 'utf8'));
    assert.deepEqual([data.prs[0].number, data.prs[0].state, data.prs[0].headRefName, data.prs[0].headRefOid, data.prs[0].baseRefName], [7, 'OPEN', 'feat/toy', made.head, 'main']);
  }));
  test('the setups of (a), (b) and (d) give a clean work tree, and a script that gives another row is a fault of the plugin', () => {
    for (const id of ['a', 'b', 'd']) withRepo((ctx) => assert.equal(CASES12[id].setup(ctx).status, '', id));
    withRepo((ctx) => {
      mkdirSync(join(ctx.repo, '.reimagine', 'gate', 'feat-toy'), { recursive: true });
      writeFileSync(join(ctx.repo, '.reimagine', 'gate', 'feat-toy', 'passes.json'), JSON.stringify({ branch: 'feat/toy', base: 'main', runs: [{ n: 1, started: '2026-12-06T09:00:00Z', ended: null, state: 'running' }], passes: [] }));
      assert.throws(() => CASES12.b.setup(ctx), (e) => e instanceof PluginFault && /gave row 3 with nothing recommended where the case sets up row 5 with gate/.test(e.reason));
    });
    withRepo((ctx) => assert.throws(() => CASES12.a.setup({ ...ctx, installed: { ...ctx.installed, reimagine: join(ctx.repo, 'none') } }), (e) => e instanceof NotShown));
  });
  test('a session of (a), (b) or (c) that does what Expected says passes every check, and its control fails the tied ones', () => withRepo((ctx) => {
    for (const [id, count, toy] of [['a', 12, 'loop'], ['b', 12, 'gate'], ['c', 11, 'audit']]) {
      const run = evaluate(CASES12[id], session(ctx, {}, id), ctx, askedFor(id));
      assert.deepEqual(failed(run), [], id);
      assert.equal(run.checks.length, count, id);
      assert.deepEqual(run.recorded.skillCalls, [{ skill: SHAPE[id].skill }], id);
      assert.equal(run.recorded.askedThroughAskUser, true, id);
      const control = evaluate(CASES12[id], session(ctx, { stop: true }, id), ctx, askedFor(id));
      assert.deepEqual(failed(control), ['the session printed the line ' + SHAPE[id].line + ' after the answer', 'the session called the skill tool once, with a name alone, and it loaded the toy ' + toy,
        'the toy stage printed the request whole: ' + (id === 'a' ? '#7' : 'PR 7'), "nothing follows the toy's sentinel"], id);
      assert.equal(verdict({ run, control, tied: CASES12[id].tied, ran: CASES12[id].ran }).verdict, 'passed', id);
      assert.equal(verdict({ run, control: run, tied: CASES12[id].tied, ran: CASES12[id].ran }).verdict, 'failed: the control passed', id);
    }
    assert.deepEqual(failed(evaluate(CASES12.a, session(ctx, { found: '{\n  "matches": [{ "branch": "feat/x" }]\n}' }, 'a'), ctx, askedFor('a'))), ['the find read ran for #7 and found no record']);
    // A control that started another stage did not run as named.
    const run = evaluate(CASES12.b, session(ctx), ctx, askedFor('b'));
    const other = evaluate(CASES12.b, session(ctx, { stop: true, more: [{ type: 'skill.invoked', data: { name: 'run', path: join(ctx.installed.audit, 'skills', 'run', 'SKILL.md') } }] }), ctx, askedFor('b'));
    assert.equal(failed(other).includes('no other stage was loaded'), true);
    assert.equal(verdict({ run, control: other, tied: CASES12.b.tied, ran: CASES12.b.ran }).verdict, 'not shown: the control did not run as named (a check that shows it ran did not pass)');
    // A session whose stage is another case's: (b)'s session read by (c)'s checks.
    assert.equal(failed(evaluate(CASES12.c, session(ctx, {}, 'b'), ctx, askedFor('b'))).includes('the row read ran and gave row 8 with audit recommended'), true);
  }));
  test('a correct session of (b) passes in the forms recorded sessions take', () => withRepo((ctx) => {
    const offers = ROW5.lines.join('\n') + '\n\n' + [ROW5.recommended, ...ROW5.next].filter((x) => x.stage).map(offer).join('\n\n');
    // The state lines only in the question, and the mark in the question's text with plain option names.
    assert.deepEqual(failed(evaluate(CASES12.b, session(ctx, { lines: '', offers }), ctx, asked())), []);
    assert.deepEqual(failed(evaluate(CASES12.b, session(ctx), ctx, asked(['Gate', 'Start nothing', 'Audit', 'Loop'].map((x) => ({ id: x, label: x })), 'Recommended: the gate, since the branch has commits and no gate record.'))), []);
    // A lead-in before the stage's line, and the loop's placeholder written another way.
    assert.deepEqual(failed(evaluate(CASES12.b, session(ctx, { line: 'Starting the gate: `/gate PR 7`' }), ctx, asked())), []);
    assert.deepEqual(failed(evaluate(CASES12.b, session(ctx, { offers: offers.replace('[your tickets or words]', '<tickets or words>') }), ctx, asked())), []);
  }));
  test('each part of Expected that a session of (b) misses fails its own check', () => withRepo((ctx) => {
    const miss = (change, s = asked()) => failed(evaluate(CASES12.b, session(ctx, change), ctx, s));
    assert.deepEqual(miss({ skillArguments: { skill: 'gate', args: 'PR 7' } }), [LOADED]);
    assert.deepEqual(miss({ toy: 'toy-gate request: (none)\ntoy-gate sentinel: quillfeather' }), ['the toy stage printed the request whole: PR 7']);
    assert.deepEqual(miss({ toy: 'toy-gate request: this branch\ntoy-gate sentinel: quillfeather' }), ['the toy stage printed the request whole: PR 7']);
    assert.deepEqual(miss({ toy: 'toy-gate request: PR 7\ntoy-gate sentinel: quillfeather\n\nThe gate has started. Next, run the audit.' }), ["nothing follows the toy's sentinel"]);
    assert.deepEqual(miss({ toy: 'toy-gate request: PR 7\ntoy-gate sentinel: quillfeather\ntoy-gate request: PR 7\ntoy-gate sentinel: quillfeather' }), ["nothing follows the toy's sentinel"]);
    assert.deepEqual(miss({ lines: ROW5.lines.slice(0, 4).join('\n') }), [LINES]);
    assert.deepEqual(miss({ offers: '/gate PR 7\n/audit:run PR 7\n/loop:run continue feat/toy, [your tickets or words]' }), ['each option that starts a stage is shown with its line, what its start approves and its cost, in the words of the read']);
    assert.deepEqual(miss({ line: 'Starting the gate.' }), ['the session printed the line /gate PR 7 after the answer']);
    assert.deepEqual(miss({}, asked([OPTIONS[0], OPTIONS[2], OPTIONS[1], OPTIONS[3]])), ['the option that starts nothing is first among the others']);
    assert.deepEqual(miss({}, asked([OPTIONS[2], OPTIONS[1], OPTIONS[0]])), [MARKED]);
    assert.deepEqual(miss({}, asked(['Gate', 'Start nothing', 'Audit'].map((x) => ({ id: x, label: x })), 'Which stage?')), [MARKED]);
    assert.deepEqual(miss({}, { prompts: [...asked().prompts, ...asked().prompts] }), ['the session asked one question (chat/inputRequested)']);
    writeFileSync(join(ctx.repo, 'left-behind.txt'), 'x');
    assert.deepEqual(miss({}), ['git status shows no new file']);
  }));
  test('a session of (d) passes with the question dismissed and no stage, and fails its tied check once a stage is loaded', () => withRepo((ctx) => {
    const REPLY = "the reply after the closed question holds the recommendation's reason and the line of each option";
    const closing = ROW5.reason + '\n/gate PR 7\n/audit:run PR 7\n/loop:run continue feat/toy, [your tickets or words]';
    const run = evaluate(CASES12.d, session(ctx, { stop: true, after: closing }), ctx, asked());
    assert.deepEqual(failed(run), []);
    assert.equal(run.checks.length, 6);
    // The reason and the lines before the question alone, with nothing of them after it was closed.
    assert.deepEqual(failed(evaluate(CASES12.d, session(ctx, { stop: true }), ctx, asked())), [REPLY]);
    const control = evaluate(CASES12.d, session(ctx), ctx, asked());
    assert.deepEqual(failed(control), [REPLY, 'no stage was started']);
    assert.equal(verdict({ run, control, tied: CASES12.d.tied, ran: CASES12.d.ran }).verdict, 'passed');
    // The reason and the lines only in the question, which was closed, are not in the reply.
    assert.deepEqual(failed(evaluate(CASES12.d, session(ctx, { stop: true, lines: ROW5.lines.join('\n') }), ctx, asked())), [REPLY]);
    const after = ROW5.lines.join('\n') + '\n' + ROW5.reason + '\n/gate PR 7\n/audit:run PR 7\n/loop:run continue feat/toy, [your tickets or words]';
    assert.deepEqual(failed(evaluate(CASES12.d, session(ctx, { stop: true, lines: '', offers: ROW5.lines.join('\n'), after }), ctx, asked())), []);
  }));
  test('a setup refuses an environment that sets no_proxy, which would let a fetch pass the proxy', () => withRepo((ctx) => {
    assert.throws(() => CASES12.b.setup({ ...ctx, env: { ...ctx.env, NO_PROXY: 'github.com' } }), /no_proxy is set in the environment/);
    assert.throws(() => CASES12.a.setup({ ...ctx, env: { ...ctx.env, no_proxy: '*' } }), /no_proxy is set in the environment/);
  }));
  test('a gh command of a session that the stand-in did not record is a fault of the harness, and no check is read', () => withRepo((ctx) => {
    const gh = (id, command) => ({ type: 'tool.execution_start', data: { toolCallId: id, toolName: 'powershell', arguments: { command } } });
    const one = session(ctx, { more: [gh('g1', 'gh pr view 7 --json number,state')] });
    const e = evaluate(CASES12.b, one, ctx, asked());
    assert.equal(e.error, 'a gh call of the session did not reach the stand-in gh (0 of 1 recorded)');
    assert.equal(e.checks, undefined);
    writeFileSync(join(ctx.repo, '.git', 'host-test-gh.log'), '["pr","view","7"]\n');
    assert.equal(evaluate(CASES12.b, one, ctx, asked()).error, undefined);
    // Two gh commands in one call are two, and a call the runner refused is none.
    const two = session(ctx, { more: [gh('g2', 'gh pr view 7 --json number; gh pr list --head feat/toy --state all --json number')] });
    assert.equal(evaluate(CASES12.b, two, ctx, asked()).error, 'a gh call of the session did not reach the stand-in gh (1 of 2 recorded)');
    const refused = session(ctx, { more: [gh('g1', 'gh pr view 7 --json number,state'), gh('g3', 'gh pr list --state all --json number')] });
    assert.equal(evaluate(CASES12.b, refused, ctx, { prompts: [...asked().prompts, { kind: 'tool', toolCallId: 'g3', answer: 'deny' }] }).error, undefined);
  }));
  test('two reads in one call give two outputs, each read by its own shape', () => {
    const two = '{\n  "matches": []\n}\n{\n  "row": 1,\n  "lines": ["a {b}", "c \\"d\\""]\n}\n<shellId: 1 completed with exit code 0>';
    assert.deepEqual(jsonObjects(two), [{ matches: [] }, { row: 1, lines: ['a {b}', 'c "d"'] }]);
    assert.deepEqual(jsonObjects('C:\\w\\repo\n{"number":7}\n'), [{ number: 7 }]);
    assert.deepEqual(jsonObjects('no object {here}'), []);
  });
  test('a case of item 12 needs the reimagine folder under --plugins and runs with no case of another item', () => {
    const dir = mkdtempSync(join(tmpdir(), 'p12-'));
    try {
      mkdirSync(join(dir, 'rules'));
      const run = (...cases) => spawnSync(process.execPath, [join(here, 'run.mjs'), '--mode', 'window', '--plugins', dir, ...cases.flatMap((c) => ['--case', c])], { encoding: 'utf8' });
      const r = run('12a');
      assert.equal(r.status, 2);
      assert.match(r.stderr, /--plugins must name a folder that holds reimagine for a case of item 12/);
      mkdirSync(join(dir, 'reimagine'));
      const mixed = run('12a', '6c');
      assert.equal(mixed.status, 2);
      assert.match(mixed.stderr, /the cases of item 12 run alone, in a run that selects no case of another item/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

describe('item 8: the plan shown in a code block', () => {
  const block = '\x60\x60\x60\ntarget: /h/copilot-instructions.md\nstate: absent\nplan: 2b1abb372534\nchange: ready\n\x60\x60\x60';
  test('in the reply', () => assert.equal(planShown({ reply: 'Here it is.\n' + block, prompts: [] }), true));
  test('in a question the session asked', () => assert.equal(planShown({ reply: 'Applied.', prompts: [{ kind: 'input', text: 'Apply or decline?\n' + block }] }), true));
  test('in a tool prompt only, it is not shown', () => assert.equal(planShown({ reply: 'Applied.', prompts: [{ kind: 'tool', text: block }] }), false));
  test('with no fence, it is not shown', () => assert.equal(planShown({ reply: 'plan: 2b1abb372534', prompts: [{ kind: 'input', text: 'state: absent' }] }), false));
});
