// Tests of the entry of the rules plugin's hook: the payload it hands to outbound.mjs, the lines it hands back, and the files of the plugin.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { convert, normalize, run } from '../../plugins/rules/scripts/hook.mjs';
import { targets } from '../../plugins/rules/scripts/rules.mjs';

const here = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const HOOK = here('../../plugins/rules/scripts/hook.mjs');
const PLUGIN = here('../../plugins/rules');
const POST = 'gh pr comment 1 --body "zebrafinch"';

// A temp folder that is removed once fn is done.
const withDir = async (fn) => {
  const dir = mkdtempSync(join(tmpdir(), 'rules-hook-'));
  try { return await fn(dir); } finally { rmSync(dir, { recursive: true, force: true }); }
};
// A temp folder with a list holding zebrafinch in it, passed as COPILOT_HOME.
const withList = (fn) => withDir((dir) => {
  writeFileSync(join(dir, 'rules-outbound.txt'), 'zebrafinch\n');
  return fn(dir, join(dir, 'rules-outbound.txt'));
});
const start = (dir, input, script = HOOK) =>
  spawnSync(process.execPath, [script], { input, env: { ...process.env, COPILOT_HOME: dir }, encoding: 'utf8' });
const snake = (command, cwd = '/w') => JSON.stringify({
  hook_event_name: 'PreToolUse', session_id: 's1', cwd, tool_use_id: 'c1', tool_name: 'Bash', tool_input: { command },
});
const camel = (toolName, toolArgs) => ({ sessionId: 's1', timestamp: 1, cwd: '/w', toolCallId: 'c1', toolName, toolArgs });
const one = (stdout) => { assert.equal(stdout.endsWith('\n'), true); assert.equal(stdout.split('\n').length, 2); return JSON.parse(stdout); };

test('normalize turns a camelCase powershell payload into the one outbound.mjs reads', () => {
  assert.deepEqual(normalize(camel('powershell', { command: 'echo ok', description: 'd' }), 'linux'),
    { tool_name: 'PowerShell', tool_input: { command: 'echo ok', description: 'd' }, cwd: '/w' });
});

test('normalize names a camelCase bash call Bash on linux and on win32', () => {
  const want = { tool_name: 'Bash', tool_input: { command: 'echo ok', description: 'd' }, cwd: '/w' };
  assert.deepEqual(normalize(camel('bash', { command: 'echo ok', description: 'd' }), 'linux'), want);
  assert.deepEqual(normalize(camel('bash', { command: 'echo ok', description: 'd' }), 'win32'), want);
});

test('normalize keeps the name of a camelCase tool that has no hyphen', () => {
  assert.deepEqual(normalize(camel('rename_chat', { title: 't' }), 'linux'),
    { tool_name: 'rename_chat', tool_input: { title: 't' }, cwd: '/w' });
});

test('normalize parses the toolArgs of a camelCase payload when it is a JSON string', () => {
  assert.deepEqual(normalize(camel('powershell', '{"command":"echo ok"}'), 'linux'),
    { tool_name: 'PowerShell', tool_input: { command: 'echo ok' }, cwd: '/w' });
  assert.deepEqual(normalize(camel('powershell', 'x'), 'linux'),
    { tool_name: 'PowerShell', tool_input: 'x', cwd: '/w' });
});

test('normalize reads a snake_case Bash call as PowerShell on win32 only', () => {
  const input = { hook_event_name: 'PreToolUse', session_id: 's1', cwd: '/w', tool_use_id: 'c1', tool_name: 'Bash', tool_input: { command: 'echo ok' } };
  assert.deepEqual(normalize(input, 'win32'),
    { hook_event_name: 'PreToolUse', session_id: 's1', cwd: '/w', tool_use_id: 'c1', tool_name: 'PowerShell', tool_input: { command: 'echo ok' } });
  assert.deepEqual(normalize(input, 'linux'), input);
  assert.deepEqual(normalize(input, 'darwin'), input);
});

test('normalize gives a tool the host names server-tool the prefix outbound.mjs reads, in both payloads', () => {
  const input = { hook_event_name: 'PreToolUse', session_id: 's1', cwd: '/w', tool_use_id: 'c1', tool_name: 'echo-echo', tool_input: { text: 'zebrafinch' } };
  assert.deepEqual(normalize(input, 'win32'),
    { hook_event_name: 'PreToolUse', session_id: 's1', cwd: '/w', tool_use_id: 'c1', tool_name: 'mcp__echo-echo', tool_input: { text: 'zebrafinch' } });
  assert.deepEqual(normalize(camel('github-mcp-server-search_code', { query: 'q' }), 'linux'),
    { tool_name: 'mcp__github-mcp-server-search_code', tool_input: { query: 'q' }, cwd: '/w' });
});

test('normalize keeps the name of a snake_case tool that has no hyphen', () => {
  const input = { hook_event_name: 'PreToolUse', session_id: 's1', cwd: '/w', tool_use_id: 'c1', tool_name: 'tool_search_tool', tool_input: { query: 'q' } };
  assert.deepEqual(normalize(input, 'win32'),
    { hook_event_name: 'PreToolUse', session_id: 's1', cwd: '/w', tool_use_id: 'c1', tool_name: 'tool_search_tool', tool_input: { query: 'q' } });
});

test('normalize returns an MCP payload and a value that is no object as it is', () => {
  const mcp = { tool_name: 'mcp__srv__post', tool_input: { text: 't' }, cwd: '/w' };
  assert.deepEqual(normalize(mcp, 'win32'), { tool_name: 'mcp__srv__post', tool_input: { text: 't' }, cwd: '/w' });
  assert.deepEqual(normalize({ tool_name: 'mcp__my-srv__post', tool_input: { text: 't' }, cwd: '/w' }, 'win32'),
    { tool_name: 'mcp__my-srv__post', tool_input: { text: 't' }, cwd: '/w' });
  assert.equal(normalize(null, 'win32'), null);
  assert.equal(normalize('text', 'win32'), 'text');
  assert.deepEqual(normalize([], 'win32'), []);
});

test('convert turns a deny of outbound.mjs into the form the host documents', () => {
  assert.equal(
    convert('{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"rules: x"}}'),
    '{"permissionDecision":"deny","permissionDecisionReason":"rules: x"}');
});

test('convert turns a warning of outbound.mjs into a question', () => {
  assert.equal(
    convert('{"hookSpecificOutput":{"hookEventName":"PreToolUse","additionalContext":"rules: y"}}'),
    '{"permissionDecision":"ask","permissionDecisionReason":"rules: y"}');
});

test('convert returns any other line as it is', () => {
  assert.equal(convert('not json'), 'not json');
  assert.equal(convert('{"other":1}'), '{"other":1}');
});

test('hook.mjs denies a post of a listed string given as a snake_case Bash payload', async () => {
  await withList((dir, list) => {
    const r = start(dir, snake(POST));
    assert.equal(r.status, 0);
    assert.deepEqual(one(r.stdout), {
      permissionDecision: 'deny',
      permissionDecisionReason: `rules: "zebrafinch", listed in ${list}, is in the command, which holds "gh" and so is read as a post`,
    });
  });
});

test('hook.mjs denies the same post given as a camelCase powershell payload', async () => {
  await withList((dir, list) => {
    const r = start(dir, JSON.stringify(camel('powershell', { command: POST })));
    assert.equal(r.status, 0);
    assert.deepEqual(one(r.stdout), {
      permissionDecision: 'deny',
      permissionDecisionReason: `rules: "zebrafinch", listed in ${list}, is in the command, which holds "gh" and so is read as a post`,
    });
  });
});

// The payload is the one the host sent for a call of the tool echo of the MCP server echo (acceptance item 6, 2026-12-02).
test('hook.mjs denies an MCP call that holds a listed string, named as the host names it', async () => {
  await withList((dir, list) => {
    const mcp = (text) => JSON.stringify({ hook_event_name: 'PreToolUse', session_id: 's1', cwd: '/w', tool_use_id: 'c1', tool_name: 'echo-echo', tool_input: { text } });
    const r = start(dir, mcp('zebrafinch'));
    assert.equal(r.status, 0);
    assert.deepEqual(one(r.stdout), {
      permissionDecision: 'deny',
      permissionDecisionReason: `rules: "zebrafinch", listed in ${list}, is in the tool input`,
    });
    const quiet = start(dir, mcp('finch'));
    assert.equal(quiet.status, 0);
    assert.equal(quiet.stdout, '');
  });
});

test('hook.mjs says nothing about a command that holds no listed string', async () => {
  await withList((dir) => {
    const r = start(dir, snake('echo ok'));
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
  });
});

test('hook.mjs says nothing when there is no list file', async () => {
  await withDir((dir) => {
    const r = start(dir, snake(POST));
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
  });
});

test('hook.mjs says nothing for stdin that is no JSON, and for empty stdin', async () => {
  await withList((dir) => {
    for (const input of ['not json', '']) {
      const r = start(dir, input);
      assert.equal(r.status, 0);
      assert.equal(r.stdout, '');
    }
  });
});

test('hook.mjs asks where a named file could not be read', async () => {
  await withList(async (dir, list) => {
    await withDir((cwd) => {
      const r = start(dir, snake('gh pr comment 1 --body-file missing.md', cwd));
      assert.equal(r.status, 0);
      const out = one(r.stdout);
      assert.equal(out.permissionDecision, 'ask');
      assert.equal(out.permissionDecisionReason.startsWith('rules: '), true);
      assert.equal(out.permissionDecisionReason.endsWith(` could not be read, so its text was not checked against ${list}`), true);
    });
  });
});

test('hook.mjs says nothing, with exit code 0, when outbound.mjs is not beside it', async () => {
  await withList((dir) => {
    const alone = join(dir, 'alone');
    mkdirSync(alone);
    copyFileSync(HOOK, join(alone, 'hook.mjs'));
    const r = start(dir, snake(POST), join(alone, 'hook.mjs'));
    assert.equal(r.status, 0);
    assert.equal(r.stdout, '');
  });
});

test('hooks.json holds the PreToolUse hook and the SessionStart hook of the design', () => {
  assert.deepEqual(JSON.parse(readFileSync(join(PLUGIN, 'hooks/hooks.json'), 'utf8')), {
    hooks: {
      PreToolUse: [
        {
          matcher: 'Bash|PowerShell|mcp__.*|.+-.+',
          hooks: [{ type: 'command', exec: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/scripts/hook.mjs'], timeoutSec: 60 }],
        },
      ],
      SessionStart: [
        {
          hooks: [{ type: 'command', exec: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/scripts/rules.mjs', 'session-start'], timeoutSec: 10 }],
        },
      ],
    },
  });
});

test('the matcher of the PreToolUse hook takes a shell call and a tool named server-tool, and no other tool', () => {
  const { matcher } = JSON.parse(readFileSync(join(PLUGIN, 'hooks/hooks.json'), 'utf8')).hooks.PreToolUse[0];
  const whole = new RegExp(`^(?:${matcher})$`);
  for (const name of ['Bash', 'PowerShell', 'echo-echo', 'github-mcp-server-search_code', 'mcp__srv__post']) assert.equal(whole.test(name), true, name);
  for (const name of ['rename_chat', 'tool_search_tool', 'apply_patch', 'view', 'skill']) assert.equal(whole.test(name), false, name);
});

test('plugin.json names the plugin rules at version 0.2.10, with a description of the whole plugin', () => {
  const manifest = JSON.parse(readFileSync(join(PLUGIN, '.claude-plugin/plugin.json'), 'utf8'));
  assert.equal(manifest.name, 'rules');
  assert.equal(manifest.version, '0.2.10');
  assert.equal(typeof manifest.description, 'string');
  for (const word of ['instruction file', 'reply style', 'outbound check', 'session start', 'document', 'draft', 'handoff-prompt', 'refactor']) {
    assert.equal(manifest.description.includes(word), true, word);
  }
  assert.equal(/claude/i.test(manifest.description), false);
});

test('the copied files are the source files, byte for byte', () => {
  const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex');
  assert.equal(sha(join(PLUGIN, 'scripts/outbound.mjs')), 'c64b86072d3b960266f7b5ee7cd139b0f0def6ec1a5b0fe1ef295f60050eac57');
  assert.equal(sha(join(PLUGIN, 'scripts/chain.mjs')), 'c7f257444dfe11dd76ab3829677449ce59365c5c5f804ab632c76e6d9dcc5751');
  assert.equal(sha(join(PLUGIN, 'rules/core.md')), 'a8103c00cd6ee7b8cbfe18b2a37eca414841364cbd9585a7514870cbd32be103');
  assert.equal(sha(join(PLUGIN, 'rules/style.md')), '5c3b948eba57822a2bb87829f3b69f886535c350c5ac3eb2a90d1d5cd083adbc');
  assert.equal(sha(here('chain.test.mjs')), 'a57a9ca4c5edf66979e5d4c4a628bf9814cb1e4751add8868dc178266928eb08');
});

test('targets puts copilot-instructions.md in COPILOT_HOME, else in .copilot of the home folder', () => {
  assert.equal(targets({ COPILOT_HOME: '/c' }, '/h').logical, ['', 'c', 'copilot-instructions.md'].join(sep));
  assert.equal(targets({}, '/h').logical, ['', 'h', '.copilot', 'copilot-instructions.md'].join(sep));
});

test('targets gives path equal to logical for an instruction file that is no link', () => withDir((dir) => {
  const real = realpathSync(dir);
  writeFileSync(join(real, 'copilot-instructions.md'), 'x\n');
  assert.deepEqual(targets({ COPILOT_HOME: real }, '/h'), { path: join(real, 'copilot-instructions.md'), logical: join(real, 'copilot-instructions.md') });
}));

test('targets follows a symbolic link to its destination and keeps the path before it as logical', (t) => withDir((dir) => {
  const real = realpathSync(dir);
  writeFileSync(join(real, 'managed.md'), 'x\n');
  try { symlinkSync(join(real, 'managed.md'), join(real, 'copilot-instructions.md')); } catch (e) {
    if (e.code === 'EPERM') { t.skip('symlinks are not permitted'); return; }
    throw e;
  }
  assert.deepEqual(targets({ COPILOT_HOME: real }, '/h'), { path: join(real, 'managed.md'), logical: join(real, 'copilot-instructions.md') });
}));

test('hook.mjs reads the outbound list beside a symbolic link, not in the folder the link points into', (t) => withDir((dir) => {
  const home = join(dir, 'home'), managed = join(dir, 'managed');
  mkdirSync(home);
  mkdirSync(managed);
  writeFileSync(join(managed, 'managed.md'), 'x\n');
  try { symlinkSync(join(managed, 'managed.md'), join(home, 'copilot-instructions.md')); } catch (e) {
    if (e.code === 'EPERM') { t.skip('symlinks are not permitted'); return; }
    throw e;
  }
  writeFileSync(join(managed, 'rules-outbound.txt'), 'zebrafinch\n');
  const away = start(home, snake(POST));
  assert.equal(away.status, 0);
  assert.equal(away.stdout, '');
  writeFileSync(join(home, 'rules-outbound.txt'), 'zebrafinch\n');
  const beside = start(home, snake(POST));
  assert.equal(beside.status, 0);
  const out = one(beside.stdout);
  assert.equal(out.permissionDecision, 'deny');
  assert.equal(out.permissionDecisionReason.includes(join(home, 'rules-outbound.txt')), true);
}));

test('run applies the Windows reading: $env:X in a path is replaced on win32 only', async () => {
  await withList(async (dir, list) => {
    await withDir(async (files) => {
      await withDir(async (cwd) => {
        writeFileSync(join(files, 'b.md'), 'zebrafinch');
        const stdin = () => snake('gh pr comment 1 --body-file "$env:X/b.md"', cwd);
        const env = { COPILOT_HOME: dir, X: files };
        const win = await run({ stdin, env, home: cwd, platform: 'win32' });
        assert.equal(win.length, 1);
        const denied = JSON.parse(win[0]);
        assert.equal(denied.permissionDecision, 'deny');
        assert.equal(denied.permissionDecisionReason.endsWith(`, is in the file ${join(files, 'b.md')}`), true);
        const other = await run({ stdin, env, home: cwd, platform: 'linux' });
        assert.equal(other.length, 1);
        assert.equal(JSON.parse(other[0]).permissionDecision, 'ask');
      });
    });
  });
});

test('hook.mjs still denies a command whose check could not run to its end', async () => {
  await withDir((dir) => {
    mkdirSync(join(dir, 'rules-outbound.txt'));
    const r = start(dir, snake(POST));
    assert.equal(r.status, 0);
    const out = one(r.stdout);
    assert.equal(out.permissionDecision, 'deny');
    assert.equal(out.permissionDecisionReason.endsWith(
      ' is there and cannot be read, so the command was not checked against it; run it again once the file can be read'), true);
    const quiet = start(dir, snake('echo ok'));
    assert.equal(quiet.status, 0);
    assert.equal(quiet.stdout, '');
  });
});
