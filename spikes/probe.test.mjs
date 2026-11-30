import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const PROBE = here('plugin/scripts/probe.mjs');
const CASES_DIR = here('cases');
const AGENTS_DIR = here('agents');
const SKILL = here('plugin/skills/probe/SKILL.md');
const MANIFEST = here('plugin/.claude-plugin/plugin.json');

const ENV_KEYS = [
  'CLAUDE_PLUGIN_ROOT',
  'PLUGIN_ROOT',
  'COPILOT_PLUGIN_ROOT',
  'CLAUDE_PLUGIN_DATA',
  'COPILOT_PLUGIN_DATA',
  'PLUGIN_DATA',
];
const CHILD_TIMEOUT_MS = 10000;
const TEST_TIMEOUT_MS = 15000;

const tempDir = mkdtempSync(join(tmpdir(), 'probe-test-'));
after(() => {
  rmSync(tempDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
});

let counter = 0;
const newLogPath = () => join(tempDir, 'log-' + counter++ + '.jsonl');
const newTmpDir = () => {
  const dir = join(tempDir, 'tmp-' + counter++);
  mkdirSync(dir);
  return dir;
};

// Runs probe.mjs as a child process; stdin is closed after "stdin" unless keepStdinOpen is set.
// logPath null leaves PROBE_LOG unset; tmp is what the child sees as its temp folder; cwd is its working directory.
// closeStderr destroys the parent's end of the child's stderr pipe at once, so the pipe has no reader.
function runProbe({ args = [], stdin = '', keepStdinOpen = false, env = {}, logPath = newLogPath(), tmp = newTmpDir(), cwd, closeStderr = false }) {
  const childEnv = { ...process.env, PROBE_LOG: logPath, TEMP: tmp, TMP: tmp, TMPDIR: tmp, ...env };
  if (logPath === null) delete childEnv.PROBE_LOG;
  delete childEnv.NODE_OPTIONS;
  delete childEnv.NODE_DEBUG;
  for (const key of ENV_KEYS) {
    if (!(key in env)) delete childEnv[key];
  }
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const child = spawn(process.execPath, [PROBE, ...args], {
      env: childEnv,
      cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: CHILD_TIMEOUT_MS,
      killSignal: 'SIGKILL',
    });
    if (closeStderr) child.stderr.destroy();
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
    child.stdin.on('error', () => {});
    child.on('error', reject);
    child.on('close', (code, signal) => {
      resolve({ code, signal, stdout, stderr, elapsedMs: Date.now() - started, logPath, tmp });
    });
    if (keepStdinOpen) child.stdin.write(stdin);
    else child.stdin.end(stdin);
  });
}

function readLines(logPath) {
  return readFileSync(logPath, 'utf8').split('\n').filter((line) => line !== '');
}

function readLog(logPath) {
  const lines = readLines(logPath);
  assert.equal(lines.length, 1);
  return JSON.parse(lines[0]);
}

function frontmatter(path) {
  const text = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text);
  assert.ok(match, path + ' has no frontmatter');
  const fields = {};
  for (const line of match[1].split('\n')) {
    const split = /^([A-Za-z-]+):\s*(.*)$/.exec(line);
    if (split) fields[split[1]] = split[2];
  }
  return fields;
}

const test = (name, fn) => it(name, { timeout: TEST_TIMEOUT_MS }, fn);

const listing = (dir) => readdirSync(dir).filter((name) => !name.startsWith('.')).sort();

const nullEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, null]));
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

describe('probe.mjs output and log', () => {
  const rows = [
    { name: '2a', stdout: '', exit: 0 },
    { name: '2b', stdout: '', exit: 0 },
    { name: '2c', stdout: '', exit: 0 },
    { name: '2d', stdout: '', exit: 0 },
    { name: '2e', stdout: '', exit: 1 },
    {
      name: '2f',
      stdout: '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"probe"}}\n',
      exit: 0,
    },
    { name: '2g', stdout: '{"permissionDecision":"deny","permissionDecisionReason":"probe"}\n', exit: 0 },
    { name: '2h', stdout: '{"systemMessage":"probe shown"}\n', exit: 0 },
    { name: '2i', stdout: '{"additionalContext":"the probe word is heron"}\n', exit: 0 },
    { name: '2k', stdout: '', exit: 0 },
    {
      name: '4a',
      stdout: '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"probe"}}\n',
      exit: 0,
    },
    { name: '4b', stdout: '{"permissionDecision":"ask","permissionDecisionReason":"probe"}\n', exit: 0 },
    { name: 'skill', stdout: '', exit: 0 },
    { name: 'something-else', stdout: '', exit: 0 },
  ];

  for (const row of rows) {
    test('case ' + row.name + ' prints its output, exits and logs one line', async () => {
      const sent = '{"tool_name":"Bash","for":"' + row.name + '"}';
      const result = await runProbe({ args: [row.name], stdin: sent });
      assert.equal(result.signal, null);
      assert.equal(result.stdout, row.stdout);
      assert.equal(result.code, row.exit);
      const entry = readLog(result.logPath);
      assert.match(entry.time, ISO_TIME);
      assert.equal(entry.case, row.name);
      assert.deepEqual(entry.args, [row.name]);
      if (row.name === 'skill') {
        assert.equal(entry.stdin, '');
        assert.equal(entry.stdinEnded, false);
      } else {
        assert.equal(entry.stdin, sent);
        assert.equal(entry.stdinEnded, true);
      }
      assert.equal(entry.script, PROBE);
      assert.deepEqual(Object.keys(entry).sort(), ['args', 'case', 'cwd', 'env', 'script', 'stdin', 'stdinEnded', 'time']);
    });
  }

  test('with no argument it logs case null and args empty, prints nothing and exits 0', async () => {
    const result = await runProbe({ stdin: 'x' });
    assert.equal(result.signal, null);
    assert.equal(result.stdout, '');
    assert.equal(result.code, 0);
    const entry = readLog(result.logPath);
    assert.equal(entry.case, null);
    assert.deepEqual(entry.args, []);
    assert.equal(entry.stdin, 'x');
  });

  test('logs every argument after the script', async () => {
    const result = await runProbe({ args: ['2b', 'extra', 'more'] });
    const entry = readLog(result.logPath);
    assert.equal(entry.case, '2b');
    assert.deepEqual(entry.args, ['2b', 'extra', 'more']);
  });

  test('logs an env with exactly the six keys, null when unset', async () => {
    const result = await runProbe({ args: ['2b'], env: { CLAUDE_PLUGIN_ROOT: 'C:/literal/plugin-root' } });
    const entry = readLog(result.logPath);
    assert.deepEqual(entry.env, { ...nullEnv, CLAUDE_PLUGIN_ROOT: 'C:/literal/plugin-root' });
    assert.deepEqual(Object.keys(entry.env).sort(), [
      'CLAUDE_PLUGIN_DATA',
      'CLAUDE_PLUGIN_ROOT',
      'COPILOT_PLUGIN_DATA',
      'COPILOT_PLUGIN_ROOT',
      'PLUGIN_DATA',
      'PLUGIN_ROOT',
    ]);
  });

  test('logs the working directory the process started in', async () => {
    const dir = newTmpDir();
    const result = await runProbe({ args: ['2b'], cwd: dir });
    assert.equal(realpathSync(readLog(result.logPath).cwd), realpathSync(dir));
  });

  test('appends to an existing log', async () => {
    const logPath = newLogPath();
    await runProbe({ args: ['2b'], logPath });
    await runProbe({ args: ['2c'], logPath });
    assert.deepEqual(readLines(logPath).map((line) => JSON.parse(line).case), ['2b', '2c']);
  });

  for (const name of ['2b', 'skill']) {
    test('case ' + name + (name === '2b' ? ' stops reading stdin after about 2 seconds' : ' does not read stdin') + ' when stdin never closes', async () => {
      const result = await runProbe({ args: [name], stdin: 'partial', keepStdinOpen: true });
      assert.equal(result.signal, null);
      assert.equal(result.code, 0);
      if (name === '2b') assert.ok(result.elapsedMs >= 1900, 'took ' + result.elapsedMs + ' ms');
      const entry = readLog(result.logPath);
      assert.equal(entry.stdinEnded, false);
      assert.equal(entry.stdin, name === 'skill' ? '' : 'partial');
    });
  }

  test('case skill with the argument allow-shell does not read an open stdin and logs both arguments', async () => {
    const result = await runProbe({ args: ['skill', 'allow-shell'], stdin: 'partial', keepStdinOpen: true });
    assert.equal(result.signal, null);
    assert.equal(result.code, 0);
    assert.equal(result.stdout, '');
    const entry = readLog(result.logPath);
    assert.equal(entry.case, 'skill');
    assert.deepEqual(entry.args, ['skill', 'allow-shell']);
    assert.equal(entry.stdin, '');
  });

  const DENY_2G = '{"permissionDecision":"deny","permissionDecisionReason":"probe"}\n';

  test('PROBE_LOG unset puts the line in the fallback with no logError', async () => {
    const result = await runProbe({ args: ['2b'], stdin: 'x', logPath: null });
    assert.equal(result.code, 0);
    const entry = readLog(join(result.tmp, 'reimagine-probe.jsonl'));
    assert.equal(entry.case, '2b');
    assert.equal(entry.stdin, 'x');
    assert.equal('logError' in entry, false);
  });

  test('PROBE_LOG empty puts the line in the fallback with no logError', async () => {
    const result = await runProbe({ args: ['2b'], stdin: 'x', logPath: '' });
    assert.equal(result.code, 0);
    const entry = readLog(join(result.tmp, 'reimagine-probe.jsonl'));
    assert.equal(entry.case, '2b');
    assert.equal('logError' in entry, false);
  });

  test('a relative PROBE_LOG is not written to and the line goes to the fallback with logError', async () => {
    const dir = newTmpDir();
    const result = await runProbe({ args: ['2b'], stdin: 'x', logPath: 'relative-probe.jsonl', cwd: dir });
    assert.equal(result.code, 0);
    assert.equal(result.stderr, '');
    assert.equal(existsSync(join(dir, 'relative-probe.jsonl')), false);
    const entry = readLog(join(result.tmp, 'reimagine-probe.jsonl'));
    assert.equal(entry.case, '2b');
    assert.equal(entry.stdin, 'x');
    assert.equal(entry.logError, 'PROBE_LOG is not an absolute path: relative-probe.jsonl');
  });

  const noDriveRule = process.platform === 'win32' ? false : 'The drive-letter rule exists only on Windows';
  it('a rooted PROBE_LOG with no drive is not written to and the line goes to the fallback with logError', { timeout: TEST_TIMEOUT_MS, skip: noDriveRule }, async () => {
    const result = await runProbe({ args: ['2b'], stdin: 'x', logPath: '\\probe-test-no-such-folder\\probe.jsonl' });
    assert.equal(result.code, 0);
    assert.equal(result.stderr, '');
    const entry = readLog(join(result.tmp, 'reimagine-probe.jsonl'));
    assert.equal(entry.case, '2b');
    assert.equal(entry.logError, 'PROBE_LOG does not start with a drive letter: \\probe-test-no-such-folder\\probe.jsonl');
  });

  it('a PROBE_LOG that starts with separators and has no drive is not written to and the line goes to the fallback with logError', { timeout: TEST_TIMEOUT_MS, skip: noDriveRule }, async () => {
    const result = await runProbe({ args: ['2b'], stdin: 'x', logPath: '\\\\\\probe-test-no-such-folder\\probe.jsonl' });
    assert.equal(result.code, 0);
    assert.equal(result.stderr, '');
    const entry = readLog(join(result.tmp, 'reimagine-probe.jsonl'));
    assert.equal(entry.case, '2b');
    assert.equal(entry.logError, 'PROBE_LOG does not start with a drive letter: \\\\\\probe-test-no-such-folder\\probe.jsonl');
  });

  const noFileModes = process.platform === 'win32' ? 'Windows keeps no owner-only file mode' : false;
  it('a log the probe creates is readable by its owner only', { timeout: TEST_TIMEOUT_MS, skip: noFileModes }, async () => {
    const result = await runProbe({ args: ['2b'] });
    assert.equal(statSync(result.logPath).mode & 0o777, 0o600);
  });

  test('an unwritable PROBE_LOG leaves 2g as its row says and logs to the fallback with logError', async () => {
    const blocker = join(tempDir, 'a-file');
    writeFileSync(blocker, 'x');
    const result = await runProbe({ args: ['2g'], stdin: '{}', logPath: join(blocker, 'log.jsonl') });
    assert.equal(result.signal, null);
    assert.equal(result.stdout, DENY_2G);
    assert.equal(result.code, 0);
    assert.equal(result.stderr, '');
    const entry = readLog(join(result.tmp, 'reimagine-probe.jsonl'));
    assert.equal(entry.case, '2g');
    assert.equal(entry.stdin, '{}');
    assert.equal(typeof entry.logError, 'string');
    assert.notEqual(entry.logError, '');
  });

  test('with the fallback unwritable too, 2g is as its row says and stderr reports the log', async () => {
    const blocker = join(tempDir, 'another-file');
    writeFileSync(blocker, 'x');
    const logPath = join(blocker, 'log.jsonl');
    const tmp = join(blocker, 'tmp');
    const result = await runProbe({ args: ['2g'], stdin: '{}', logPath, tmp });
    assert.equal(result.signal, null);
    assert.equal(result.stdout, DENY_2G);
    assert.equal(result.code, 0);
    assert.match(result.stderr, /probe: could not write the log/);
    assert.ok(result.stderr.includes(logPath), result.stderr);
    assert.ok(result.stderr.includes(join(tmp, 'reimagine-probe.jsonl')), result.stderr);
  });

  test('with both logs unwritable and stderr closed, 2g is still as its row says', async () => {
    const blocker = join(tempDir, 'fourth-file');
    writeFileSync(blocker, 'x');
    const logPath = join(blocker, 'log.jsonl');
    const tmp = join(blocker, 'tmp');
    const result = await runProbe({ args: ['2g'], stdin: '{}', logPath, tmp, closeStderr: true });
    assert.equal(result.signal, null);
    assert.equal(result.stdout, DENY_2G);
    assert.equal(result.code, 0);
  });

  test('with a relative PROBE_LOG and the fallback unwritable, stderr names the value and the fallback', async () => {
    const blocker = join(tempDir, 'third-file');
    writeFileSync(blocker, 'x');
    const tmp = join(blocker, 'tmp');
    const result = await runProbe({ args: ['2b'], logPath: 'relative-probe.jsonl', tmp, cwd: newTmpDir() });
    assert.equal(result.code, 0);
    assert.ok(result.stderr.includes('PROBE_LOG is not an absolute path: relative-probe.jsonl'), result.stderr);
    assert.ok(result.stderr.includes(join(tmp, 'reimagine-probe.jsonl')), result.stderr);
  });
});

describe('case files', () => {
  const matcher = 'Bash|PowerShell|mcp__.*';
  const script = '${CLAUDE_PLUGIN_ROOT}/scripts/probe.mjs';
  const expected = {
    '2a': { hooks: { PreToolUse: [{ matcher, hooks: [{ type: 'command', command: 'node', args: [script, '2a'] }] }] } },
    '2b': { hooks: { PreToolUse: [{ matcher, hooks: [{ type: 'command', command: 'node "${CLAUDE_PLUGIN_ROOT}/scripts/probe.mjs" 2b' }] }] } },
    '2c': { hooks: { PreToolUse: [{ matcher, hooks: [{ type: 'command', exec: 'node', args: [script, '2c'] }] }] } },
    '2d': { hooks: { preToolUse: [{ hooks: [{ type: 'command', command: 'node "${CLAUDE_PLUGIN_ROOT}/scripts/probe.mjs" 2d' }] }] } },
    '2e': { hooks: { PreToolUse: [{ matcher, hooks: [{ type: 'command', command: 'node "${CLAUDE_PLUGIN_ROOT}/scripts/probe.mjs" 2e', onFailure: 'continue' }] }] } },
    '2f': { hooks: { PreToolUse: [{ matcher, hooks: [{ type: 'command', command: 'node "${CLAUDE_PLUGIN_ROOT}/scripts/probe.mjs" 2f' }] }] } },
    '2g': { hooks: { PreToolUse: [{ matcher, hooks: [{ type: 'command', command: 'node "${CLAUDE_PLUGIN_ROOT}/scripts/probe.mjs" 2g' }] }] } },
    '2h': { hooks: { SessionStart: [{ matcher: 'startup', hooks: [{ type: 'command', command: 'node "${CLAUDE_PLUGIN_ROOT}/scripts/probe.mjs" 2h' }] }] } },
    '2i': { hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'node "${CLAUDE_PLUGIN_ROOT}/scripts/probe.mjs" 2i' }] }] } },
    '2k': { version: 1, hooks: { preToolUse: [{ type: 'command', command: 'node "${CLAUDE_PLUGIN_ROOT}/scripts/probe.mjs" 2k' }] } },
    '4a': { hooks: { PreToolUse: [{ matcher, hooks: [{ type: 'command', command: 'node "${CLAUDE_PLUGIN_ROOT}/scripts/probe.mjs" 4a' }] }] } },
    '4b': { hooks: { PreToolUse: [{ matcher, hooks: [{ type: 'command', command: 'node "${CLAUDE_PLUGIN_ROOT}/scripts/probe.mjs" 4b' }] }] } },
  };

  test('spikes/cases holds exactly the twelve files', () => {
    assert.deepEqual(
      listing(CASES_DIR),
      ['2a.json', '2b.json', '2c.json', '2d.json', '2e.json', '2f.json', '2g.json', '2h.json', '2i.json', '2k.json', '4a.json', '4b.json'],
    );
  });

  for (const [name, shape] of Object.entries(expected)) {
    test('case file ' + name + ' has its shape', () => {
      assert.deepEqual(JSON.parse(readFileSync(join(CASES_DIR, name + '.json'), 'utf8')), shape);
    });
  }
});

describe('agent files', () => {
  const expected = {
    'probe-id': { model: 'claude-opus-5.5', policy: 'required' },
    'probe-none': { model: 'no-such-model', policy: 'required' },
    'probe-opus': { model: 'opus', policy: 'required' },
    'probe-sonnet': { model: 'sonnet', policy: 'required' },
    'probe-haiku': { model: 'haiku', policy: 'required' },
    'probe-fable': { model: 'fable', policy: 'required' },
    'probe-fallback': { model: 'no-such-model', policy: undefined },
  };

  test('spikes/agents holds exactly the seven files', () => {
    assert.deepEqual(
      listing(AGENTS_DIR),
      ['probe-fable.md', 'probe-fallback.md', 'probe-haiku.md', 'probe-id.md', 'probe-none.md', 'probe-opus.md', 'probe-sonnet.md'],
    );
  });

  for (const [name, want] of Object.entries(expected)) {
    test(name + ' holds its name, model and policy', () => {
      const fields = frontmatter(join(AGENTS_DIR, name + '.md'));
      assert.equal(fields.name, name);
      assert.equal(fields.model, want.model);
      assert.equal(fields['model-policy'], want.policy);
    });
  }
});

describe('plugin files', () => {
  const SKILLS_DIR = here('plugin/skills');
  const rawLines = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n').split('\n');
  const DESCRIPTION = 'description: Probe of acceptance item 2, case (l), of project-reimagine. Invoke it by name.';

  const DESCRIPTION_M = 'description: Probe of acceptance item 2, case (m), of project-reimagine. Invoke it by name.';

  test('spikes/plugin/skills holds exactly the nine skills', () => {
    assert.deepEqual(
      listing(SKILLS_DIR),
      [
        'allow-bash-node-any',
        'allow-cap-shell',
        'allow-cap-shell-node',
        'allow-cap-shell-node-star',
        'allow-powershell-node-star',
        'allow-shell',
        'allow-shell-node',
        'allow-shell-node-any',
        'probe',
      ],
    );
  });

  test('allow-shell starts with its frontmatter block', () => {
    const lines = rawLines(join(SKILLS_DIR, 'allow-shell', 'SKILL.md'));
    assert.equal(lines[0], '---');
    assert.deepEqual(lines.slice(1, 5), [
      'name: allow-shell',
      DESCRIPTION,
      'allowed-tools:',
      '  - shell',
    ]);
    assert.equal(lines[5], '---');
  });

  test('allow-shell-node starts with its frontmatter block', () => {
    const lines = rawLines(join(SKILLS_DIR, 'allow-shell-node', 'SKILL.md'));
    assert.equal(lines[0], '---');
    assert.deepEqual(lines.slice(1, 5), [
      'name: allow-shell-node',
      DESCRIPTION,
      'allowed-tools:',
      '  - shell(node)',
    ]);
    assert.equal(lines[5], '---');
  });

  test('allow-shell-node-any starts with its frontmatter block', () => {
    const lines = rawLines(join(SKILLS_DIR, 'allow-shell-node-any', 'SKILL.md'));
    assert.equal(lines[0], '---');
    assert.deepEqual(lines.slice(1, 5), [
      'name: allow-shell-node-any',
      DESCRIPTION,
      'allowed-tools:',
      '  - shell(node:*)',
    ]);
    assert.equal(lines[5], '---');
  });

  test('allow-bash-node-any starts with its frontmatter block', () => {
    const lines = rawLines(join(SKILLS_DIR, 'allow-bash-node-any', 'SKILL.md'));
    assert.equal(lines[0], '---');
    assert.deepEqual(lines.slice(1, 5), [
      'name: allow-bash-node-any',
      DESCRIPTION,
      'allowed-tools:',
      '  - Bash(node:*)',
    ]);
    assert.equal(lines[5], '---');
  });

  test('allow-cap-shell starts with its frontmatter block', () => {
    const lines = rawLines(join(SKILLS_DIR, 'allow-cap-shell', 'SKILL.md'));
    assert.equal(lines[0], '---');
    assert.deepEqual(lines.slice(1, 5), [
      'name: allow-cap-shell',
      DESCRIPTION_M,
      'allowed-tools:',
      '  - Shell',
    ]);
    assert.equal(lines[5], '---');
  });

  test('allow-cap-shell-node starts with its frontmatter block', () => {
    const lines = rawLines(join(SKILLS_DIR, 'allow-cap-shell-node', 'SKILL.md'));
    assert.equal(lines[0], '---');
    assert.deepEqual(lines.slice(1, 5), [
      'name: allow-cap-shell-node',
      DESCRIPTION_M,
      'allowed-tools:',
      '  - Shell(node)',
    ]);
    assert.equal(lines[5], '---');
  });

  test('allow-cap-shell-node-star starts with its frontmatter block', () => {
    const lines = rawLines(join(SKILLS_DIR, 'allow-cap-shell-node-star', 'SKILL.md'));
    assert.equal(lines[0], '---');
    assert.deepEqual(lines.slice(1, 5), [
      'name: allow-cap-shell-node-star',
      DESCRIPTION_M,
      'allowed-tools:',
      '  - Shell(node *)',
    ]);
    assert.equal(lines[5], '---');
  });

  test('allow-powershell-node-star starts with its frontmatter block', () => {
    const lines = rawLines(join(SKILLS_DIR, 'allow-powershell-node-star', 'SKILL.md'));
    assert.equal(lines[0], '---');
    assert.deepEqual(lines.slice(1, 5), [
      'name: allow-powershell-node-star',
      DESCRIPTION_M,
      'allowed-tools:',
      '  - PowerShell(node *)',
    ]);
    assert.equal(lines[5], '---');
  });

  test('the skill holds its two allowed-tools items and the root line', () => {
    const lines = readFileSync(SKILL, 'utf8').replace(/\r\n/g, '\n').split('\n');
    assert.ok(lines.includes('allowed-tools:'));
    assert.ok(lines.includes('  - Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/probe.mjs" *)'));
    assert.ok(lines.includes('  - Bash(node *)'));
    assert.ok(lines.includes('root: ${CLAUDE_PLUGIN_ROOT}'));
  });

  test('the manifest is named spike', () => {
    assert.equal(JSON.parse(readFileSync(MANIFEST, 'utf8')).name, 'spike');
  });
});
