// The outbound check. The script runs as the host runs it, a process given the hook's input on stdin, on temporary
// directories set through COPILOT_HOME and home, with real git, an isolated git environment and a local bare remote,
// so no test reads the real configuration or reaches a forge.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check, listPath, main, namedDirs, parseList } from '../../plugins/rules/scripts/outbound.mjs';

const SCRIPT = fileURLToPath(new URL('../../plugins/rules/scripts/outbound.mjs', import.meta.url));
const dirs = [];
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

// Commits made at a fixed time by a fixed author, so their short ids are literals.
const WHO = { GIT_AUTHOR_NAME: 'fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid', GIT_AUTHOR_DATE: '2026-11-01T12:00:00Z',
  GIT_COMMITTER_NAME: 'fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid', GIT_COMMITTER_DATE: '2026-11-01T12:00:00Z' };

const GIT_KEYS = ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY', 'GIT_PREFIX', 'GIT_CONFIG_PARAMETERS', 'GIT_CONFIG_COUNT'];

function world() {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), 'rules-outbound-')));
  dirs.push(root);
  const w = { root, config: join(root, 'config'), home: join(root, 'home'), work: join(root, 'work') };
  for (const d of [w.config, w.home, w.work]) mkdirSync(d);
  const gitConfig = join(root, 'empty.gitconfig');
  writeFileSync(gitConfig, '');
  w.env = { ...process.env, ...WHO, COPILOT_HOME: w.config, HOME: w.home, USERPROFILE: w.home,
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: gitConfig, GIT_CEILING_DIRECTORIES: root };
  for (const k of GIT_KEYS) delete w.env[k];
  w.listFile = join(w.config, 'rules-outbound.txt');
  w.list = (...lines) => writeFileSync(w.listFile, lines.map((l) => `${l}\n`).join(''));
  w.git = (cwd, ...args) => execFileSync('git', ['-c', 'init.defaultBranch=main', '-c', 'core.autocrlf=false', '-c', 'commit.gpgsign=false', ...args],
    { cwd, env: w.env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  // stdin is the hook input as an object, or a raw string.
  w.run = (input) => {
    const r = spawnSync(process.execPath, [SCRIPT], { input: typeof input === 'string' ? input : JSON.stringify(input), env: w.env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stderr, '');
    if (r.stdout === '') return { decision: 'none' };
    assert.equal(r.stdout.endsWith('\n') && r.stdout.indexOf('\n') === r.stdout.length - 1, true, r.stdout);
    const out = JSON.parse(r.stdout).hookSpecificOutput;
    assert.equal(out.hookEventName, 'PreToolUse');
    return out.permissionDecision ? { decision: out.permissionDecision, reason: out.permissionDecisionReason } : { decision: 'warn', reason: out.additionalContext };
  };
  w.shell = (command, tool = 'Bash', cwd = w.work) => w.run({ hook_event_name: 'PreToolUse', tool_name: tool, tool_input: { command }, cwd });
  return w;
}

// A denial names the string, where it was found and the list file.
const denied = (r, string, where, w) => {
  assert.equal(r.decision, 'deny', JSON.stringify(r));
  for (const part of [`"${string}"`, where, w.listFile]) assert.ok(r.reason.includes(part), `${r.reason} lacks ${part}`);
};
const none = (r) => assert.deepEqual(r, { decision: 'none' });

// A repository in work with a bare remote beside it, its main pushed once with an empty commit.
function repo(w, name = 'repo') {
  const dir = join(w.root, name), bare = join(w.root, `${name}.git`);
  w.git(w.root, 'init', '-q', '--bare', bare);
  w.git(w.root, 'init', '-q', dir);
  w.git(dir, 'remote', 'add', 'origin', bare);
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'start');
  w.git(dir, 'push', '-q', '-u', 'origin', 'main');
  return dir;
}

// A call of check in this process starts git with the world's git environment, not the machine's.
function inWorld(w, run) {
  const keys = ['GIT_CONFIG_NOSYSTEM', 'GIT_CONFIG_GLOBAL', 'GIT_CEILING_DIRECTORIES', 'HOME', 'USERPROFILE', ...GIT_KEYS], saved = keys.map((k) => process.env[k]);
  for (const k of keys) { if (w.env[k] === undefined) delete process.env[k]; else process.env[k] = w.env[k]; }
  try { return run(); } finally { keys.forEach((k, i) => { if (saved[i] === undefined) delete process.env[k]; else process.env[k] = saved[i]; }); }
}

const HEREDOC = (line) => `git commit --allow-empty -m "$(cat <<'EOF'\n${line}\n\nsecond paragraph with "double" and 'single' quotes\nEOF\n)"`;
const HERESTRING = (line) => `git commit --allow-empty -m @'\n${line}\n\nsecond paragraph with "double" quotes\n'@`;

test('R405: with no list file nothing is denied and nothing is printed, whatever stdin holds', () => {
  const w = world();
  none(w.shell('git commit -m "zqxlisted"'));
  none(w.run('not json'));
});

test('R405: an empty list, or one of comments and blank lines, denies nothing', () => {
  const w = world();
  w.list();
  none(w.shell('git commit -m "zqxlisted"'));
  w.list('# zqxlisted', '', '   ');
  none(w.shell('git commit -m "zqxlisted"'));
});

test('R405: a listed string matches with case ignored and as a whole word only', () => {
  const w = world();
  w.list('zqxlisted', 'two words');
  denied(w.shell('git commit -m "a ZqxListed b"'), 'zqxlisted', 'the command', w);
  denied(w.shell('git commit -m "x-zqxlisted.y"'), 'zqxlisted', 'the command', w);
  denied(w.shell('git commit -m "has Two Words in it"'), 'two words', 'the command', w);
  none(w.shell('git commit -m "zqxlistedness"'));
  none(w.shell('git commit -m "pre_zqxlisted"'));
  none(w.shell('git commit -m "two wordsmith"'));
});

test('R405: a typed newline escape before a word does not hide it', () => {
  const w = world();
  w.list('zqxlisted');
  denied(w.shell('git commit -m "first`nzqxlisted"', 'PowerShell'), 'zqxlisted', 'the command', w);
  denied(w.shell('git commit -m "first\\nzqxlisted"'), 'zqxlisted', 'the command', w);
  w.list('src\\tools');
  denied(w.shell('git commit -m "moved src\\tools"'), 'src\\tools', 'the command', w);
});

test('R405: an allow line takes its phrase out of the text before the search', () => {
  const w = world();
  w.list('claude', 'allow: CLAUDE.md');
  none(w.shell('git commit -m "docs: trim CLAUDE.md and claude.md"'));
  denied(w.shell('git commit -m "docs: trim CLAUDE.md for claude"'), 'claude', 'the command', w);
});

test('R405: a commit typed with a Bash heredoc or a PowerShell here-string is read whole', () => {
  const w = world();
  w.list('zqxlisted');
  denied(w.shell(HEREDOC('probe one: zqxlisted in a heredoc')), 'zqxlisted', 'the command', w);
  denied(w.shell(HERESTRING('probe two: zqxlisted in a here-string'), 'PowerShell'), 'zqxlisted', 'the command', w);
  none(w.shell(HEREDOC("probe one: it's a heredoc message")));
  none(w.shell(HERESTRING("probe two: it's a here-string message"), 'PowerShell'));
});

test('R405: a file the command names after -F, --file or --body-file, or as @<file>, is read through cwd', () => {
  const w = world();
  w.list('zqxlisted');
  writeFileSync(join(w.work, 'msg.txt'), 'subject\n\nzqxlisted in the body\n');
  writeFileSync(join(w.work, 'clean.txt'), 'subject\n');
  denied(w.shell('git commit -F msg.txt'), 'zqxlisted', `the file ${join(w.work, 'msg.txt')}`, w);
  denied(w.shell('git commit --file=msg.txt'), 'zqxlisted', `the file ${join(w.work, 'msg.txt')}`, w);
  denied(w.shell('gh pr comment 7 --body-file "msg.txt"', 'PowerShell'), 'zqxlisted', `the file ${join(w.work, 'msg.txt')}`, w);
  denied(w.shell('gh api repos/o/r/issues/7/comments -F body=@msg.txt'), 'zqxlisted', `the file ${join(w.work, 'msg.txt')}`, w);
  none(w.shell('git commit -F clean.txt'));
  none(w.shell('gh api repos/o/r/issues -F title=x -f body=y'));
});

test('R405: a push chained after a post is searched without the files the post left out', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w);
  mkdirSync(join(dir, 'zqxlisted'));
  writeFileSync(join(dir, 'zqxlisted', 'msg.txt'), 'a clean message\n');
  none(w.shell('git commit -F zqxlisted/msg.txt && git push', 'Bash', dir));
  denied(w.shell('git commit -F zqxlisted/msg.txt && git push origin main:zqxlisted', 'Bash', dir), 'zqxlisted', 'the command', w);
});

test('R405: a path the hook resolved is left out of the search, so a folder that holds a listed name denies nothing', () => {
  const w = world();
  w.list('zqxlisted');
  mkdirSync(join(w.work, 'zqxlisted'));
  writeFileSync(join(w.work, 'zqxlisted', 'msg.txt'), 'a clean message\n');
  none(w.shell('git commit -F zqxlisted/msg.txt'));
  none(w.shell('gh pr create --title x --body-file "zqxlisted/msg.txt"', 'PowerShell'));
  none(w.shell('gh pr create --body-file zqxlisted/msg.txt --title "a title"'));
  none(w.shell('cat zqxlisted/msg.txt | git commit -F -'));
  none(w.shell('cd zqxlisted && git commit -m "a clean message"'));
  none(w.shell('git -C zqxlisted commit -m "a clean message"'));
  denied(w.shell('cd zqxlisted && git commit -m "it names zqxlisted"'), 'zqxlisted', 'the command', w);
  denied(w.shell('git commit -F zqxlisted/none.txt'), 'zqxlisted', 'the command', w);
});

test('R405: the script node runs and a path given to a git -c key are left out where they exist', () => {
  const w = world();
  w.list('zqxlisted');
  const at = (...parts) => { mkdirSync(join(w.home, '.zqxlisted', ...parts), { recursive: true }); return join(w.home, '.zqxlisted', ...parts).replaceAll('\\', '/'); };
  const script = `${at('scripts')}/park.mjs`, hooks = at('record', 'hooks'), tree = at('record', 'worktree');
  writeFileSync(script, '');
  none(w.shell(`node "${script}" add --what "git merge of the release branch" --when "after the tag"`));
  none(w.shell(`node ${script} --add 2026-11-19.md "a git commit was made before the check"`));
  none(w.shell(`git -c core.hooksPath="${hooks}" -c core.longpaths=true -C "${tree}" merge --no-commit --no-ff 1234567`));
  none(w.shell(`git -c core.hooksPath="${hooks}" cat-file -e "1234567^{commit}"`, 'PowerShell'));
  none(w.shell(`git -C "${tree}" -c core.hooksPath="${hooks}" merge --no-commit --no-ff 1234567`));
  // The text the command carries is still searched, and so is a path that names nothing or stands inside a string.
  denied(w.shell(`node "${script}" add --what "git merge by zqxlisted"`), 'zqxlisted', 'the command, which holds "git" and "merge" and so is read as a post', w);
  denied(w.shell(`node "${at('scripts')}/gone.mjs" add --what "git merge"`), 'zqxlisted', 'the command', w);
  denied(w.shell(`git commit -m "ran node ${script}"`), 'zqxlisted', 'the command', w);
  denied(w.shell('git -c user.name=zqxlisted commit -m x'), 'zqxlisted', 'the command', w);
  denied(w.shell(`git -c core.hooksPath="${hooks}" commit -m "by zqxlisted"`), 'zqxlisted', 'the command', w);
  denied(w.shell(`git commit -m x; tool -c out=${hooks}`), 'zqxlisted', 'the command', w);
});

test('R405: a path inside a string or after a line break is searched, since it may be a message, though what it names exists', () => {
  const w = world();
  w.list('zqxlisted');
  mkdirSync(join(w.work, 'zqxlisted'));
  writeFileSync(join(w.work, 'zqxlisted', 'msg.txt'), 'a clean message\n');
  denied(w.shell('git commit -m "docs: cd zqxlisted before make"'), 'zqxlisted', 'the command', w);
  denied(w.shell('git commit -m "ci: run make -C zqxlisted"'), 'zqxlisted', 'the command', w);
  denied(w.shell('git commit -m "Set-Location zqxlisted"', 'PowerShell'), 'zqxlisted', 'the command', w);
  denied(w.shell('git commit -m "docs: run cat zqxlisted/msg.txt"'), 'zqxlisted', 'the command', w);
  denied(w.shell('gh issue comment 1 --body "see @zqxlisted/msg.txt"'), 'zqxlisted', 'the command', w);
  denied(w.shell('git commit -m "docs: pass --file zqxlisted/msg.txt to the tool"'), 'zqxlisted', 'the command', w);
  denied(w.shell('git commit -m "docs: pass -Fzqxlisted/msg.txt or body=@zqxlisted/msg.txt"'), 'zqxlisted', 'the command', w);
  denied(w.shell("git commit -m 'docs: use $(cat zqxlisted/msg.txt) to read it'"), 'zqxlisted', 'the command', w);
  denied(w.shell(HERESTRING('docs: pass -F zqxlisted/msg.txt'), 'PowerShell'), 'zqxlisted', 'the command', w);
  denied(w.shell(HEREDOC('docs: pass --body-file zqxlisted/msg.txt')), 'zqxlisted', 'the command', w);
  denied(w.shell(`git commit -m "it's ok" -m 'see --file zqxlisted/msg.txt'`), 'zqxlisted', 'the command', w);
  denied(w.shell(`git commit -m 'C:\\' -m 'see --file zqxlisted/msg.txt'`), 'zqxlisted', 'the command', w);
  denied(w.shell("git commit -m $'it\\'s in cd zqxlisted for now'"), 'zqxlisted', 'the command', w);
  denied(w.shell('git commit -m \u201Cmoved, cd zqxlisted now\u201D', 'PowerShell'), 'zqxlisted', 'the command', w);
  denied(w.shell('git commit -m "C:\\" -m "see --file zqxlisted/msg.txt"', 'PowerShell'), 'zqxlisted', 'the command', w);
  // A raw field sends the text @<path> itself.
  denied(w.shell('gh api repos/o/r/issues -f title=@zqxlisted/msg.txt'), 'zqxlisted', 'the command', w);
  // A real path after a quoted argument stands outside the string and is left out.
  none(w.shell('gh pr create --title "a title" --body-file zqxlisted/msg.txt'));
  // A path inside a command substitution may be a message's words too.
  denied(w.shell('gh issue create --body "x" --title $(cd zqxlisted && pwd)'), 'zqxlisted', 'the command', w);
  // A line continued with the tool's escape character is one line, and a path on a later line is searched.
  none(w.shell('git commit \\\n -F zqxlisted/msg.txt'));
  denied(w.shell('git commit -m x\ncat zqxlisted/msg.txt'), 'zqxlisted', 'the command', w);
});

test('R405: a short option joined to its text does not hide a word', () => {
  const w = world();
  w.list('zqxlisted');
  denied(w.shell('git commit --allow-empty -mzqxlisted'), 'zqxlisted', 'the command', w);
  denied(w.shell('gh pr create -t x -bzqxlisted'), 'zqxlisted', 'the command', w);
  none(w.shell('git commit --allow-empty -mclean'));
});

test('R405: a message read back from a file, by cat, Get-Content, a redirect, a joined -F or --input, is read', () => {
  const w = world();
  w.list('zqxlisted');
  const file = `the file ${join(w.work, 'msg.txt')}`;
  writeFileSync(join(w.work, 'msg.txt'), 'subject\n\nzqxlisted in the body\n');
  denied(w.shell('git commit -m "$(cat msg.txt)"'), 'zqxlisted', file, w);
  denied(w.shell('cat msg.txt | git commit -F -'), 'zqxlisted', file, w);
  denied(w.shell('git commit -F - < msg.txt'), 'zqxlisted', file, w);
  denied(w.shell('Get-Content -Raw msg.txt | git commit -F -', 'PowerShell'), 'zqxlisted', file, w);
  denied(w.shell('Get-Content -Encoding utf8 msg.txt -Raw | git commit -F -', 'PowerShell'), 'zqxlisted', file, w);
  denied(w.shell('git commit -m "$(cat -- msg.txt)"'), 'zqxlisted', file, w);
  denied(w.shell('git commit -m "$(<msg.txt)"'), 'zqxlisted', file, w);
  denied(w.shell('Get-Content -Path msg.txt -Raw | git commit -F -', 'PowerShell'), 'zqxlisted', file, w);
  denied(w.shell('git commit -m (Get-Content -Path msg.txt -Raw)', 'PowerShell'), 'zqxlisted', file, w);
  // An apostrophe in an earlier argument does not stop the read.
  denied(w.shell(`gh pr create --title "it's x" --body-file - < msg.txt`), 'zqxlisted', file, w);
  denied(w.shell(`git commit -m "it's" -m (gc msg.txt -Raw)`, 'PowerShell'), 'zqxlisted', file, w);
  denied(w.shell(`gh pr create --title "won't fix" --body (Get-Content msg.txt -Raw)`, 'PowerShell'), 'zqxlisted', file, w);
  denied(w.shell('gh pr create --title x --body "$(cat msg.txt)"'), 'zqxlisted', file, w);
  denied(w.shell('git commit -Fmsg.txt'), 'zqxlisted', file, w);
  denied(w.shell('gh api repos/o/r/issues --input msg.txt'), 'zqxlisted', file, w);
  denied(w.shell('gh release create v1 --notes-file msg.txt'), 'zqxlisted', file, w);
});

test('R405: a file is also looked for in a directory the command names', () => {
  const w = world();
  w.list('zqxlisted');
  mkdirSync(join(w.work, 'my dir'));
  writeFileSync(join(w.work, 'msg.txt'), 'zqxlisted\n');
  denied(w.shell('cd "my dir" && git commit -F ../msg.txt'), 'zqxlisted', `the file ${join(w.work, 'msg.txt')}`, w);
  denied(w.shell('git -C "my dir" commit -F ../msg.txt'), 'zqxlisted', `the file ${join(w.work, 'msg.txt')}`, w);
});

test('R405: a merge or a tag typed with its message is read', () => {
  const w = world();
  w.list('zqxlisted');
  denied(w.shell('git merge --no-ff topic -m "merge by zqxlisted"'), 'zqxlisted', 'the command', w);
  denied(w.shell('git tag -a v1 -m "zqxlisted"'), 'zqxlisted', 'the command', w);
});

test('R405: a list saved as UTF-16 is read', () => {
  const w = world();
  writeFileSync(w.listFile, Buffer.from(`${String.fromCharCode(0xfeff)}zqxlisted\r\n`, 'utf16le'));
  denied(w.shell('git commit -m "zqxlisted"'), 'zqxlisted', 'the command', w);
  none(w.shell('git commit -m "clean"'));
});

test('R405: a named file that cannot be read gives a warning and the call goes ahead', () => {
  const w = world();
  w.list('zqxlisted');
  const r = w.shell('git commit -F missing.txt');
  assert.equal(r.decision, 'warn');
  assert.ok(r.reason.includes(join(w.work, 'missing.txt')), r.reason);
  assert.equal(w.shell('git commit -F missing.txt -m "zqxlisted"').decision, 'deny');
  none(w.shell('git commit -m "thanks @alice"'));
});

test('R405: a gh, az or glab call is read whole', () => {
  const w = world();
  w.list('zqxlisted');
  denied(w.shell('gh issue comment 3 --body "seen by zqxlisted"'), 'zqxlisted', 'the command', w);
  denied(w.shell('az repos pr create --title "fix" --description "zqxlisted wrote it"', 'PowerShell'), 'zqxlisted', 'the command', w);
  denied(w.shell('glab mr note 4 -m "zqxlisted"'), 'zqxlisted', 'the command', w);
  none(w.shell('gh issue comment 3 --body "clean"'));
});

test('R405: an attribution trailer that names a listed string is denied', () => {
  const w = world();
  w.list('zqxlisted');
  denied(w.shell(HEREDOC('fix(x): a subject\n\nCo-Authored-By: Zqxlisted <noreply@example.invalid>')), 'zqxlisted', 'the command', w);
});

test('R405: an MCP call is read by its string values, nested ones and one after a newline included', () => {
  const w = world();
  w.list('zqxlisted');
  const mcp = (tool_input) => w.run({ hook_event_name: 'PreToolUse', tool_name: 'mcp__forge__post_comment', tool_input, cwd: w.work });
  denied(mcp({ thread: { id: 4, parts: ['intro', 'first line\nzqxlisted second'] } }), 'zqxlisted', 'the tool input', w);
  none(mcp({ thread: { id: 4, parts: ['intro', 'first line\nsecond'] }, zqxlisted: 1 }));
});

test('R405: a call that is no commit, push or forge call is allowed', () => {
  const w = world();
  w.list('zqxlisted');
  none(w.shell('grep zqxlisted notes.txt'));
  none(w.shell('git log --grep zqxlisted'));
  none(w.run({ hook_event_name: 'PreToolUse', tool_name: 'Read', tool_input: { file_path: 'zqxlisted' }, cwd: w.work }));
});

test('R405: input that is not JSON lets the call go ahead', () => {
  const w = world();
  w.list('zqxlisted');
  none(w.run('not json'));
  none(w.run(''));
  none(w.run('null'));
});

test('R405: a push reads the messages of the commits no remote-tracking ref holds', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w);
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'already out: zqxlisted');
  w.git(dir, 'push', '-q');
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'clean');
  none(w.shell('git push', 'Bash', dir));
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'subject\n\nbody with zqxlisted');
  denied(w.shell('git push', 'PowerShell', dir), 'zqxlisted', 'commit bf4bfb4', w);
});

test('R405: a push reads every local branch no remote-tracking ref holds, a new one with no upstream included', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w);
  w.git(dir, 'switch', '-q', '-c', 'feature');
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'new: zqxlisted');
  denied(w.shell('git push -u origin feature', 'Bash', dir), 'zqxlisted', 'commit fc4f06f', w);
  w.git(dir, 'switch', '-q', 'main');
  denied(w.shell('git push origin feature', 'Bash', dir), 'zqxlisted', 'commit fc4f06f', w);
  denied(w.shell('git push origin refs/heads/feature:refs/heads/feature', 'Bash', dir), 'zqxlisted', 'commit fc4f06f', w);
  denied(w.shell('git push --all origin', 'Bash', dir), 'zqxlisted', 'commit fc4f06f', w);
  // Refspecs are not read, so a branch the push leaves behind counts too.
  denied(w.shell('git push origin main', 'Bash', dir), 'zqxlisted', 'commit fc4f06f', w);
  w.git(dir, 'push', '-q', 'origin', 'feature');
  none(w.shell('git push origin main', 'Bash', dir));
});

test('R405: a commit only a tag reaches is read when the push sends tags', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w);
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'tagged: zqxlisted');
  w.git(dir, 'tag', 'v1');
  w.git(dir, 'reset', '-q', '--hard', 'HEAD~1');
  none(w.shell('git push origin main', 'Bash', dir));
  denied(w.shell('git push origin main --tags', 'Bash', dir), 'zqxlisted', 'commit ', w);
  denied(w.shell('git push --follow-tags', 'Bash', dir), 'zqxlisted', 'commit ', w);
});

test('R405: a commit only a tag reaches is read when the push names the tag', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w);
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'tagged: zqxlisted');
  w.git(dir, 'tag', 'v1');
  w.git(dir, 'tag', 'rel/1.0');
  w.git(dir, 'tag', 'v1!');
  w.git(dir, 'tag', 'v1.0.0+build.5');
  w.git(dir, 'tag', 'release-\u{1F680}');
  w.git(dir, 'reset', '-q', '--hard', 'HEAD~1');
  none(w.shell('git push origin main v10', 'Bash', dir));
  // The words of a commit's message are no tags, however many.
  none(w.shell('git commit -m "fix the push button v1"', 'Bash', dir));
  none(w.shell(`git commit -m "push ${Array.from({ length: 70 }, (_, i) => `w${i}`).join(' ')}"`, 'Bash', dir));
  for (const command of ['git push -q origin v1', 'git push origin v1.0.0+build.5', 'git push origin +v1.0.0+build.5', 'git push origin tag v1', "git push origin 'refs/tags/v1'", 'git push origin +v1:refs/tags/v2', 'git push origin rel/1.0', "git push origin 'refs/tags/*'", 'git push origin tags/v1', "git push origin 'v1!'", 'git push origin release-\u{1F680}', 'git push origin v1 \u0000']) denied(w.shell(command, 'Bash', dir), 'zqxlisted', 'commit ', w);
  denied(w.shell('git push origin v1', 'PowerShell', dir), 'zqxlisted', 'commit ', w);
  // A command that is no plain call has every tag read, so a tag a push in it names is found.
  denied(w.shell('git push origin --delete v1 && git push origin v1', 'Bash', dir), 'zqxlisted', 'commit ', w);
  denied(w.shell('git push --dry-run -d origin x; git push origin v1', 'Bash', dir), 'zqxlisted', 'commit ', w);
  denied(w.shell('git fetch && git push origin v1', 'Bash', dir), 'zqxlisted', 'commit ', w);
  // A push that deletes a tag, or has a refspec with no source, sends no commit.
  for (const command of ['git push origin --delete v1', 'git push origin -d v1', 'git push origin :v1', 'git push origin :refs/tags/v1']) none(w.shell(command, 'Bash', dir));
  // Where the words of the pushes hold more than 4,000 characters, every tag is read, as past 64 words.
  const long = (n, size) => Array.from({ length: n }, (_, i) => String(i).padStart(3, '0') + 'x'.repeat(size - 3)).join(' ');
  none(w.shell(`git push origin ${long(20, 150)}`, 'Bash', dir));
  denied(w.shell(`git push origin ${long(20, 250)}`, 'Bash', dir), 'zqxlisted', 'commit ', w);
  // A word that names no tag adds nothing and stops no read.
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'on main: zqxlisted');
  denied(w.shell('git push origin main v10 a[b', 'Bash', dir), 'zqxlisted', 'commit ', w);
});

test('R405: a commit a replace ref hides is read as the push sends it', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w);
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'hidden: zqxlisted');
  w.git(dir, 'replace', 'HEAD', 'HEAD~1');
  denied(w.shell('git push', 'Bash', dir), 'zqxlisted', 'commit ', w);
});

test('R405: a push is read for the name of the branch its folder is on and for its own words', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w);
  none(w.shell('git push origin main', 'Bash', dir));
  denied(w.shell('git push origin main:zqxlisted', 'Bash', dir), 'zqxlisted', 'the words of the push', w);
  denied(w.shell('git push origin main:zqxlisted', 'PowerShell', dir), 'zqxlisted', 'the words of the push', w);
  w.git(dir, 'switch', '-q', '-c', 'zqxlisted-notes');
  denied(w.shell('git push -u origin HEAD', 'Bash', dir), 'zqxlisted', `the name of the branch ${dir} is on`, w);
  // A push in a command that is no plain call has the name of its branch read too, and the whole command as its words.
  denied(w.shell('git -c user.name=x push -u origin HEAD', 'Bash', dir), 'zqxlisted', `the name of the branch ${dir} is on`, w);
  denied(w.shell('git push -u origin HEAD 2>&1 | tail -5', 'Bash', dir), 'zqxlisted', `the name of the branch ${dir} is on`, w);
  denied(w.shell('git status && git push origin main:zqxlisted', 'Bash', dir), 'zqxlisted', 'the command, which may hold a push', w);
  // An allow line takes the name out, as it does any text.
  w.list('zqxlisted', 'allow: zqxlisted-notes');
  none(w.shell('git push -u origin HEAD', 'Bash', dir));
});

test('R405: a folder the command resolves and names is left out of the words read for a push', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w, 'zqxlisted-repo');
  none(w.shell(`cd '${dir}' && git status && git push`));
});

test('R405: the name of the branch is read only where a push is found, and a push\'s own words where no commit can be read', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w);
  w.git(dir, 'switch', '-q', '-c', 'zqxlisted-fix');
  none(w.shell('git config push.autoSetupRemote true', 'Bash', dir));
  none(w.shell('git commit --allow-empty -m "push later"', 'Bash', dir));
  w.git(dir, 'checkout', '-q', '--orphan', 'docs');
  denied(w.shell('git push origin main:zqxlisted', 'Bash', dir), 'zqxlisted', 'the words of the push', w);
});

test('R405: a push from a branch with no commit, or from no branch, reads the commits of the other branches and the name', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w);
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'zqxlisted');
  w.git(dir, 'checkout', '-q', '--orphan', 'docs');
  denied(w.shell('git push -q origin main', 'Bash', dir), 'zqxlisted', 'commit ', w);
  w.git(dir, 'checkout', '-q', '--orphan', 'zqxlisted-docs');
  denied(w.shell('git push -q origin main', 'Bash', dir), 'zqxlisted', `the name of the branch ${dir} is on`, w);
  w.git(dir, 'checkout', '-q', '--detach', 'main');
  denied(w.shell('git push -q origin HEAD:main', 'Bash', dir), 'zqxlisted', 'commit ', w);
});

test('R405: a commit followed by words made of redirect brackets is answered within the hook\'s limit', () => {
  const w = world();
  w.list('zqxlisted');
  const started = Date.now();
  denied(w.shell('git commit -qm "note zqxlisted"; ' + '>>>>>>>> '.repeat(10) + ':'), 'zqxlisted', 'the command', w);
  assert.ok(Date.now() - started < 5000);
});

test('R405: a commit followed by a git call with many quoted -c values is answered within the hook\'s limit', () => {
  const w = world();
  w.list('zqxlisted');
  const started = Date.now();
  denied(w.shell('git commit -qm "note zqxlisted"; git' + ' -c ""'.repeat(28) + ' x -C .; git push -q'), 'zqxlisted', 'the command', w);
  assert.ok(Date.now() - started < 5000);
  assert.deepEqual(namedDirs('git -c "user.name=A B" -c \'a=b\' -c c=d --no-pager -C repo push').map((d) => [d.dir, d.loose]), [['repo', false]]);
  assert.deepEqual(namedDirs('git -c "user.email"=x -c user.name="A B" -C repo push').map((d) => [d.dir, d.loose]), [['repo', false]]);
  assert.deepEqual(namedDirs('git -c user.name=O\\\'Brien -C repo push').map((d) => [d.dir, d.loose]), [['repo', false]]);
  assert.deepEqual(namedDirs('git -c safe.directory=C:\\repo\\ -C repo push').map((d) => [d.dir, d.loose]), [['repo', false]]);
  assert.deepEqual(namedDirs("git -c user.name=O`'Brien -C repo push").map((d) => [d.dir, d.loose]), [['repo', false]]);
  // A -C that is git's own names a folder, so one not found is denied.
  const { decision, reason } = w.shell('cp -r ../repo ../copy && git -c "user.email"=bot@x -C ../copy push');
  assert.equal(decision, 'deny');
  assert.ok(reason.startsWith('rules: the folder ../copy, which the command names, was not found'), reason);
  assert.equal(w.shell("cp -r ../repo ../copy && git -c user.name=O\\'Brien -C ../copy push").decision, 'deny');
  assert.deepEqual(namedDirs('grep -C 3 x').map((d) => [d.dir, d.loose]), [['3', true]]);
});

test('R405: a git call with many -c options, each with spaces and no value after it, is answered within the hook\'s limit', () => {
  const w = world();
  w.list('zqxlisted');
  const started = Date.now();
  for (const gap of ['  ', '    ']) denied(w.shell('git commit -qm "note zqxlisted"; git' + ` -c${gap}-a`.repeat(40) + ' x -C .; git push -q'), 'zqxlisted', 'the command', w);
  assert.ok(Date.now() - started < 5000);
  assert.deepEqual(namedDirs('git -c  user.name=x -C repo push').map((d) => [d.dir, d.loose]), [['repo', false]]);
  assert.deepEqual(namedDirs('git -c  -C x push').map((d) => [d.dir, d.loose]), [['x', true]]);
});

test('R405: a command the read does not get through is denied, whatever it holds', () => {
  const w = world();
  w.list('zqxlisted');
  const reason = 'rules: the command could not be read in 0.001 seconds, so it was not checked against ' + w.listFile + '; send it as shorter commands';
  // The read of a million blank lines takes longer than the millisecond given, and is stopped there.
  const stopped = (command, tool = 'Bash') => inWorld(w, () => main({ env: w.env, home: w.home, stdin: () => JSON.stringify({ tool_name: tool, tool_input: { command }, cwd: w.work }), limit: 1 })).map((l) => JSON.parse(l).hookSpecificOutput);
  for (const [command, tool] of [['git push -q'], ['gh pr list'], ['echo done'], ['git push -q', 'PowerShell']]) assert.deepEqual(stopped(command + '\n'.repeat(1000000), tool), [{ hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason }], command);
  // An MCP input the read is stopped on is denied too, and one that is read holds no listed string.
  const mcp = (limit) => inWorld(w, () => main({ env: w.env, home: w.home, stdin: () => JSON.stringify({ tool_name: 'mcp__shell__run', tool_input: { text: 'a '.repeat(10000000) } }), ...(limit && { limit }) }));
  assert.deepEqual(mcp(1).map((l) => JSON.parse(l).hookSpecificOutput), [{ hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `rules: the tool input could not be read in 0.001 seconds, so it was not checked against ${w.listFile}; send it in smaller calls` }]);
  assert.deepEqual(mcp(), []);
});

test('R405: a command that holds git and push as words has its commits read, a quoted & or ; in it included, and another program\'s push does not', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w);
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'zqxlisted');
  for (const command of ['git -c user.name="A&B" push -q', "git -c credential.helper='!f() { :; }; f' push -q", 'g=git; $g push -q']) denied(w.shell(command, 'Bash', dir), 'zqxlisted', 'commit ', w);
  denied(w.shell('git -c user.name="A&B" push -q', 'PowerShell', dir), 'zqxlisted', 'commit ', w);
  none(w.shell('$DOCKER push image:tag', 'Bash', dir));
  none(w.shell('docker push image:tag', 'Bash', dir));
});

test('R405: git stash push is no push, and another command that holds git and push as words has its commits read', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w);
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'zqxlisted');
  none(w.shell('git stash push -m wip', 'Bash', dir));
  denied(w.shell('git status; echo push', 'Bash', dir), 'zqxlisted', 'commit ', w);
  none(w.shell('git log --grep push', 'Bash', dir)); // a call that only reads is no push
  denied(w.shell('git config push.default simple', 'Bash', dir), 'zqxlisted', 'commit ', w);
  denied(w.shell('git branch --delete old && git push', 'Bash', dir), 'zqxlisted', 'commit ', w);
  denied(w.shell('git commit -m "clean" && git push', 'Bash', dir), 'zqxlisted', 'commit ', w);
});

test('R405: a push from a repository in a folder named stash is read', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w, 'stash');
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'zqxlisted');
  denied(w.shell('git -C stash push', 'Bash', w.root), 'zqxlisted', 'commit ', w);
  denied(w.shell('git -C ../stash push', 'Bash', w.work), 'zqxlisted', 'commit ', w);
});

test('R405: a control character in a message does not cut the rest of it off', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w);
  writeFileSync(join(w.root, 'odd.txt'), `subject ${String.fromCharCode(0x1f)} zqxlisted\n`);
  w.git(dir, 'commit', '-q', '--allow-empty', '-F', join(w.root, 'odd.txt'));
  denied(w.shell('git push', 'Bash', dir), 'zqxlisted', 'commit ', w);
});

test('R405: a push from a directory the command names with -C or cd is read there', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w);
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'zqxlisted');
  none(w.shell('git push'));
  denied(w.shell(`git -C "${dir}" push`), 'zqxlisted', 'commit ', w);
  denied(w.shell(`cd '${dir}' && git push`), 'zqxlisted', 'commit ', w);
  denied(w.shell(`Set-Location "${dir}"; git push`, 'PowerShell'), 'zqxlisted', 'commit ', w);
});

test('R405: check: diff reads the added lines of the commits about to leave, and is off by default', () => {
  const w = world();
  const dir = repo(w);
  writeFileSync(join(dir, 'a.txt'), 'kept\n');
  w.git(dir, 'add', 'a.txt');
  w.git(dir, 'commit', '-q', '-m', 'add a');
  w.git(dir, 'push', '-q');
  writeFileSync(join(dir, 'a.txt'), 'zqxlisted was here\n');
  w.git(dir, 'commit', '-q', '-am', 'clean subject');
  w.list('zqxlisted', 'kept');
  none(w.shell('git push', 'Bash', dir));
  w.list('zqxlisted', 'kept', 'check: diff');
  denied(w.shell('git push', 'Bash', dir), 'zqxlisted', 'the added lines of commit 07d7fa4', w);
  // A removed line is not read.
  w.list('kept', 'check: diff');
  none(w.shell('git push', 'Bash', dir));
});

test('R405: check: diff reads the names of the files the commits about to leave add, a new name of a rename among them', () => {
  const w = world();
  const dir = repo(w);
  writeFileSync(join(dir, 'plain.md'), 'clean\n');
  w.git(dir, 'add', 'plain.md');
  w.git(dir, 'commit', '-q', '-m', 'add plain');
  w.git(dir, 'push', '-q');
  mkdirSync(join(dir, '.zqxlisted'));
  writeFileSync(join(dir, '.zqxlisted', 'notes.md'), 'clean\n');
  w.git(dir, 'add', '.zqxlisted/notes.md');
  w.git(dir, 'commit', '-q', '-m', 'add notes');
  w.list('zqxlisted');
  none(w.shell('git push', 'Bash', dir));
  w.list('zqxlisted', 'check: diff');
  denied(w.shell('git push', 'Bash', dir), 'zqxlisted', 'the names of the files commit 8450afb adds', w);
  w.list('zqxlisted', 'allow: .zqxlisted/notes.md', 'check: diff');
  none(w.shell('git push', 'Bash', dir));
  // A file with no line and a rename have no added line to read.
  w.git(dir, 'push', '-q');
  writeFileSync(join(dir, 'zqxlisted.txt'), '');
  w.git(dir, 'add', 'zqxlisted.txt');
  w.git(dir, 'commit', '-q', '-m', 'add empty');
  w.list('zqxlisted', 'check: diff');
  denied(w.shell('git push', 'Bash', dir), 'zqxlisted', 'the names of the files commit 356d582 adds', w);
  w.git(dir, 'rm', '-q', 'zqxlisted.txt');
  w.git(dir, 'commit', '-q', '-m', 'drop empty');
  w.git(dir, 'push', '-q');
  w.git(dir, 'mv', 'plain.md', 'zqxlisted.md');
  w.git(dir, 'commit', '-q', '-m', 'move plain');
  denied(w.shell('git push', 'Bash', dir), 'zqxlisted', 'the names of the files commit eb2f4e4 adds', w);
  // A file that leaves, and the old name of a rename, are not read.
  w.git(dir, 'push', '-q');
  w.git(dir, 'mv', 'zqxlisted.md', 'plain.md');
  w.git(dir, 'commit', '-q', '-m', 'move back');
  none(w.shell('git push', 'Bash', dir));
});

// The git processes one run of the hook starts, counted from git's own event trace.
function gitCalls(w, command, cwd) {
  const trace = join(w.root, 'trace.json');
  rmSync(trace, { force: true });
  w.env.GIT_TRACE2_EVENT = trace;
  try { none(w.shell(command, 'Bash', cwd)); } finally { delete w.env.GIT_TRACE2_EVENT; }
  return readFileSync(trace, 'utf8').split('\n').filter((l) => l.includes('"event":"start"')).length;
}

test('R405: with check: diff, a command that holds git and push and is no plain git call is denied, and a plain call is read', () => {
  const w = world();
  const dir = repo(w);
  const reason = 'rules: the command holds the words git and push and is not one plain git call, so a commit it makes could not be read before it runs and it was not checked against ' + w.listFile + '; send the push as a command of its own';
  w.list('zqxlisted', 'check: diff');
  for (const command of ['git add -A && git commit -m "add notes" && git push origin main', 'git commit -m x; git push', 'git -C . commit -m x\ngit push', 'git -c user.name=x commit -m x && git push', 'git -c user.name="A B" commit -m x && git push', 'git cherry-pick abc && git push', 'git am 0001.patch && git push',
    'git merge topic && git push', 'git rebase main && git push', 'git revert HEAD && git push', 'git pull && git push',
    "# don't push yet\ngit commit -m 'notes' && git push", 'git add -A && git commit -m x && out="$(git push 2>&1)"', "bash -c 'git commit -m x && git push'", 'git commit -m "fix --help output" && git push', "git commit -am wip # it's temporary\ngit push", "git commit -m $'don\\'t' && git push", 'git cherry-pick --no-commit abc && git push', 'git merge --no-commit topic && git push',
    // A command that makes no commit is no plain call either, nor is a piped search or a forge call whose text holds both words.
    'git push && git commit -m x', 'git log --grep commit && git push', 'git merge-base main HEAD && git push', 'git stash && git push', 'git pull --ff-only && git push', 'git rebase --abort && git push', 'git merge --quit && git push', 'git commit --dry-run && git push',
    'git commit --help && git push', 'git commit -a --dry-run && git push', 'git merge feat --help && git push', 'git rebase --edit-todo && git push',
    'git --no-pager log --oneline --grep revert && git push', 'git -c commit.gpgsign=false log && git push', 'git push 2>&1 | tail -3', 'bash -c "git commit -m x; git push"', 'git add . && git commit -m "fix push retry"', 'rg "git push" docs | head',
    'gh pr create --title t --body "run git push after the merge"']) assert.deepEqual(w.shell(command, 'Bash', dir), { decision: 'deny', reason }, command);
  for (const command of ['git commit -m x; git push', 'git push; $LASTEXITCODE']) assert.deepEqual(w.shell(command, 'PowerShell', dir), { decision: 'deny', reason }, command);
  // A plain call is read: a push alone, after one cd or with -C, ending in 2>&1, and a commit or a log that only holds the word.
  for (const command of ['git push', 'cd . && git push', 'git -C . push', 'git push 2>&1', 'git commit -m "push later"', 'git commit -m "fix push retry"', 'git commit -m "see git push docs"', 'git commit -m "teach the git hook to read a push"',
    'git commit -m "fix(rules): deny git commit && git push in one command"', 'git commit -m "docs: run git merge; then git push"', 'git log --grep push', 'rg "git push" docs']) none(w.shell(command, 'Bash', dir));
  none(w.shell('git push origin main 2>&1', 'PowerShell', dir));
  // Options that repeat are read in linear time.
  const started = Date.now();
  assert.deepEqual(w.shell('git' + ' -c -!'.repeat(30) + ' status && git push', 'Bash', dir), { decision: 'deny', reason });
  assert.ok(Date.now() - started < 5000);
  // A commit that is there before the command is read first.
  writeFileSync(join(dir, 'zqxlisted.txt'), 'x\n');
  w.git(dir, 'add', 'zqxlisted.txt');
  w.git(dir, 'commit', '-q', '-m', 'add a file');
  denied(w.shell('git commit -m x && git push', 'Bash', dir), 'zqxlisted', 'the names of the files commit ', w);
  // Without check: diff only the message is read, and the command holds it.
  w.list('zqxlisted');
  none(w.shell('git commit -m x && git push', 'Bash', dir));
});

test('R405: with check: diff, a comment, a quote, a continued line, a definition or a substitution around a push makes no plain call', () => {
  const w = world();
  const dir = repo(w);
  const reason = 'rules: the command holds the words git and push and is not one plain git call, so a commit it makes could not be read before it runs and it was not checked against ' + w.listFile + '; send the push as a command of its own';
  w.list('zqxlisted', 'check: diff');
  for (const command of ['git commit -m x # don\'t\ngit push # it\'s', 'git \\\ncommit -m x && git push', 'git commit -m x; echo "use -m"; git push; echo "done"', 'p() { git push; }; git commit -m x; p', 'timeout 60 git commit -m x && git push',
    'sh -c \'git add -A && git commit -m x\' && git push', 'out="$(git commit -m x 2>&1)"; git push', 'cat > notes.md <<EOF\nit\'s a note\nEOF\ngit add -A && git commit -m x # don\'t forget\ngit push', 'git commit -m "$(cat <<\'EOF\'\nit doesn\'t break\nEOF\n)" && git push', 'git commit -m x && git \\\n  push',
    'echo "Run git commit first"; git push', 'git commit -m x; git log --grep push', 'git commit -m x && git push --dry-run', 'git commit -m x && git push -n', 'git pull --ff-only origin main && git push',
    'node -e "console.log(\'git commit -m x; git push\')"', 'git commit -F - <<\'EOF\'\nsee the git push docs\nEOF', 'git push origin main # done']) assert.deepEqual(w.shell(command, 'Bash', dir), { decision: 'deny', reason }, command);
  for (const command of ['git commit -m x # don\'t\ngit push # it\'s', 'git \x60\ncommit -m x; git push', 'function p { git push }; git commit -m x; p', 'git commit -m @\'\nit doesn\'t break\n\'@; git push', '$o = git commit -m x 2>&1; git push', 'git commit -m x && git \x60\n  push',
    'git commit -m @\'\ndon\'t git push yet\n\'@']) assert.deepEqual(w.shell(command, 'PowerShell', dir), { decision: 'deny', reason }, command);
  // A quote the shell reads inside a plain call is part of its words.
  none(w.shell('git commit -m "say \\"git push\\" later"', 'Bash', dir));
  none(w.shell("git commit -m 'it''s git push time'", 'PowerShell', dir));
});

test('R405: a push reads each folder with two git calls, one for its commits and one for its branch, and a folder spelled two ways once', () => {
  const w = world();
  w.list('zqxlisted', 'check: diff');
  const dir = repo(w), other = repo(w, 'other');
  writeFileSync(join(dir, 'a.txt'), 'clean\n');
  w.git(dir, 'add', 'a.txt');
  w.git(dir, 'commit', '-q', '-m', 'add a');
  assert.equal(gitCalls(w, 'git push', dir), 2);
  assert.equal(gitCalls(w, `git -C "${dir}" push`, other), 4);
  assert.equal(gitCalls(w, `git -C "${dir}" push`, `${dir}${sep}.`), 2);
  // cd - names no folder.
  w.list('zqxlisted');
  assert.equal(gitCalls(w, 'cd - && git push', other), 2);
  // The command is no plain call, so each folder it names is read with two git calls: its commits and its branch.
  assert.equal(gitCalls(w, `cd "${dir}" && cd - && git push`, other), 4);
});

test('R405: a push whose read runs past the hook\'s own limit is denied, with the folder and the limit named', () => {
  const w = world();
  const dir = repo(w);
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'clean');
  const out = inWorld(w, () => check({ tool_name: 'Bash', tool_input: { command: 'git push' }, cwd: dir }, parseList('zqxlisted\n'), w.listFile, { home: w.home, platform: process.platform, limit: 1 }));
  assert.deepEqual(out.map((l) => JSON.parse(l).hookSpecificOutput), [{ hookEventName: 'PreToolUse', permissionDecision: 'deny',
    permissionDecisionReason: `rules: the commits a push from ${dir} would send could not be read in 0.001 seconds, so the push was not checked against ${w.listFile}; run it again` }]);
});

test('R405: a push whose commits are read in time and searched past the limit is denied', () => {
  const w = world();
  const dir = repo(w);
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'clean');
  // The clock stands still until git has returned, then jumps past the limit.
  const ticks = [0, 0], now = () => (ticks.length ? ticks.shift() : 60000);
  const out = inWorld(w, () => check({ tool_name: 'Bash', tool_input: { command: 'git push' }, cwd: dir }, parseList('zqxlisted\n'), w.listFile, { home: w.home, platform: process.platform, now }));
  assert.deepEqual(out.map((l) => JSON.parse(l).hookSpecificOutput), [{ hookEventName: 'PreToolUse', permissionDecision: 'deny',
    permissionDecisionReason: `rules: the commits a push from ${dir} would send could not be read in 45 seconds, so the push was not checked against ${w.listFile}; run it again` }]);
});

test('R405: a push from a repository whose commits git cannot read is denied, and a folder that is no repository is passed over', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w);
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'zqxlisted');
  // git log refuses a log.date it does not know, while git rev-parse still finds the repository.
  w.git(dir, 'config', 'log.date', 'bogus');
  const lost = { decision: 'deny', reason: `rules: the commits a push from ${dir} would send could not be read, since git log failed there, so the command was not checked against ${w.listFile}; run git log in that folder to see why` };
  assert.deepEqual(w.shell('git push', 'Bash', dir), lost);
  w.list('zqxlisted', 'check: diff');
  assert.deepEqual(w.shell('git push', 'Bash', dir), lost);
  none(w.shell('git push', 'Bash', w.work));
});

test('R405: a list that is there and cannot be read denies a command that posts or pushes, and a missing one denies nothing', () => {
  const w = world();
  mkdirSync(w.listFile);
  const unread = { decision: 'deny', reason: `rules: ${w.listFile} is there and cannot be read, so the command was not checked against it; run it again once the file can be read` };
  for (const command of ['git commit -m x', 'git push', 'git add . && git push', 'git log --grep push', 'gh pr list']) assert.deepEqual(w.shell(command), unread, command);
  assert.deepEqual(w.shell('git push', 'PowerShell'), unread);
  // No post: phrase is known while the list cannot be read, and an MCP input is not read for a push.
  for (const command of ['echo done', 'docker push image:tag', 'node tools/send.mjs --body x', 'git stash save "push later"', 'git stash push -m "push wip"']) none(w.shell(command));
  none(w.run({ hook_event_name: 'PreToolUse', tool_name: 'mcp__forge__post_comment', tool_input: { body: 'git push' }, cwd: w.work }));
  none(w.run({ hook_event_name: 'PreToolUse', tool_name: 'mcp__x__exec', tool_input: { command: 'git push' }, cwd: w.work }));
  none(w.shell('git stash push -m wip'));
  none(w.run('not json'));
  // A config folder that is a file holds no list.
  w.env.COPILOT_HOME = join(w.root, 'empty.gitconfig');
  none(w.shell('git push'));
});

test('R405: a folder or a file written through a variable of the environment is read, and a push that names a folder not found is denied', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w);
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'zqxlisted');
  w.env.ZQX_ROOT = w.root;
  delete w.env.ZQX_UNSET;
  denied(w.shell('git -C "$ZQX_ROOT/repo" push'), 'zqxlisted', 'commit ', w);
  denied(w.shell('cd "${ZQX_ROOT}/repo" && git push'), 'zqxlisted', 'commit ', w);
  denied(w.shell('git -C "$env:ZQX_ROOT/repo" push', 'PowerShell'), 'zqxlisted', 'commit ', w);
  denied(w.shell('Set-Location "${env:ZQX_ROOT}/repo"; git push', 'PowerShell'), 'zqxlisted', 'commit ', w);
  // A path that is a quoted part with more after it is read whole.
  denied(w.shell('git -C "$ZQX_ROOT"/repo push'), 'zqxlisted', 'commit ', w);
  denied(w.shell('cd "$ZQX_ROOT"/repo && git push'), 'zqxlisted', 'commit ', w);
  denied(w.shell('git -C "$env:ZQX_ROOT"/repo push', 'PowerShell'), 'zqxlisted', 'commit ', w);
  // A folder named after another is found in it.
  denied(w.shell(`cd "${w.root}" && cd repo && git push`), 'zqxlisted', 'commit ', w);
  writeFileSync(join(w.root, 'body.txt'), 'by zqxlisted\n');
  denied(w.shell('gh pr create --body-file "$ZQX_ROOT/body.txt"'), 'zqxlisted', `the file ${join(w.root, 'body.txt')}`, w);
  denied(w.shell('gh pr create --title t --body-file "$ZQX_ROOT"/body.txt'), 'zqxlisted', `the file ${join(w.root, 'body.txt')}`, w);
  // A variable after the first character of a path, the braced HOME and PWD of PowerShell in any letter case, and ~ with a backslash.
  w.env.ZQX_NAME = 'repo';
  w.env.ZQX_FILE = 'body.txt';
  denied(w.shell(`git -C "${w.root}/$ZQX_NAME" push`), 'zqxlisted', 'commit ', w);
  denied(w.shell('gh pr create --body-file "$ZQX_ROOT/$ZQX_FILE"'), 'zqxlisted', `the file ${join(w.root, 'body.txt')}`, w);
  denied(w.shell('git -C "${PWD}/repo" push', 'PowerShell', w.root), 'zqxlisted', 'commit ', w);
  denied(w.shell('git -C "$pwd/repo" push', 'PowerShell', w.root), 'zqxlisted', 'commit ', w);
  if (process.platform === 'win32') denied(w.shell('Set-Location ~\\..\\repo; git push', 'PowerShell'), 'zqxlisted', 'commit ', w);
  // PWD is the folder the path is looked for in, so one after a cd is read there.
  denied(w.shell(`cd "${w.root}" && git -C "$PWD/repo" push`), 'zqxlisted', 'commit ', w);
  // Only where the home folder is not read from HOME (Windows) does the HOME of the environment differ from it.
  w.env.HOME = w.root;
  denied(w.shell('git -C "$HOME/repo" push'), 'zqxlisted', 'commit ', w);
  w.env.HOME = w.home;
  // A leading ~ follows the HOME of the environment under Bash and the home folder under PowerShell; home holds a folder of the name that is no repository.
  mkdirSync(join(w.home, 'repo'));
  const tilde = (tool) => inWorld(w, () => check({ tool_name: tool, tool_input: { command: 'cd ~/repo && git push' }, cwd: w.work }, parseList('zqxlisted\n'), w.listFile,
    { home: w.home, platform: process.platform, env: { ...w.env, HOME: w.root } })).map((l) => JSON.parse(l).hookSpecificOutput);
  const [tildeBash] = tilde('Bash');
  assert.equal(tildeBash.permissionDecision, 'deny');
  assert.ok(tildeBash.permissionDecisionReason.includes('"zqxlisted"') && tildeBash.permissionDecisionReason.includes('commit '), tildeBash.permissionDecisionReason);
  assert.deepEqual(tilde('PowerShell'), []);
  // A name after env: is the environment's, not the shell's own HOME or PWD.
  w.env.HOME = w.root;
  denied(w.shell('git -C "$env:HOME/repo" push', 'PowerShell'), 'zqxlisted', 'commit ', w);
  w.env.HOME = w.home;
  const lost = (value) => ({ decision: 'deny', reason: `rules: the folder ${value}, which the command names, was not found, so a push from it was not checked against ${w.listFile}; name it by a path that exists when the command is typed` });
  assert.deepEqual(w.shell('git -C "$ZQX_UNSET/repo" push'), lost('$ZQX_UNSET/repo'));
  assert.deepEqual(w.shell('git -C "$ZQX_UNSET"/repo push'), lost('$ZQX_UNSET/repo'));
  assert.deepEqual(w.shell('git -C "$env:ZQX_UNSET/repo" push', 'PowerShell'), lost('$env:ZQX_UNSET/repo'));
  delete w.env.PWD;
  assert.deepEqual(w.shell('git -C "$env:PWD/repo" push', 'PowerShell', w.root), lost('$env:PWD/repo'));
  assert.deepEqual(w.shell(`cd "${dir}x" && git push`), lost(`${dir}x`));
  // A -C names a push folder only as an option of git itself.
  none(w.shell('git log | grep -C 3 fix && git push'));
  none(w.shell('make -C zqxbuild && git push'));
  assert.deepEqual(w.shell('git -c core.quotepath=off -C "$ZQX_UNSET/repo" push'), lost('$ZQX_UNSET/repo'));
  // A variable of the other shell is not this shell's, and a word after cd in a message names no folder of the command.
  assert.deepEqual(w.shell('git -C "$ZQX_ROOT/repo" push', 'PowerShell'), lost('$ZQX_ROOT/repo'));
  none(w.shell('git commit --allow-empty -m "the CD pipeline" && git push'));
  // A name outside a quoted string is the command's own, also after a quoted folder or a quoted value in front of it.
  delete w.env.R;
  assert.deepEqual(w.shell(`cd '${w.work}' && git -C "$ZQX_UNSET/repo" push`), lost('$ZQX_UNSET/repo'));
  assert.deepEqual(w.shell(`cd "${w.work}" && git -C "${dir}x" push`), lost(`${dir}x`));
  assert.deepEqual(w.shell(`git -c "core.quotepath=off" -C "${dir}x" push`), lost(`${dir}x`));
  // A quoted program name and a -c with a quoted value are git's own form.
  assert.deepEqual(w.shell(`git -c "user.name=a b" -C "${dir}x" push`), lost(`${dir}x`));
  assert.deepEqual(w.shell(`"git" -C "${dir}x" push`), lost(`${dir}x`));
  assert.deepEqual(w.shell(`R="${dir}"; git -C "$R" push`), lost('$R'));
  assert.deepEqual(w.shell(`$d = '${dir}'; git -C $d push`, 'PowerShell'), lost('$d'));
  // Inside one, with each shell's escaped or doubled quote, it is a message's word.
  none(w.shell('git commit --allow-empty -m "say \\"cd nowhere\\" twice" && git push'));
  none(w.shell('git commit --allow-empty -m "say `"cd nowhere`" twice"; git push', 'PowerShell'));
  none(w.shell("git commit --allow-empty -m 'it''s cd nowhere'; git push", 'PowerShell'));
  none(w.shell('git commit --allow-empty -m "it\'s cd nowhere" && git push'));
});

test('R405: parseList keeps strings, allow phrases, post phrases and the diff switch apart', () => {
  assert.deepEqual(parseList('\uFEFF# c\r\nalpha\r\n  allow: Alpha.md  \r\n\r\ncheck: diff\r\nallow:\r\npost: Tools\\Send.mjs\r\npost:\r\nbeta gamma\n'),
    { strings: ['alpha', 'beta gamma'], allow: ['Alpha.md'], scoped: [], post: ['Tools\\Send.mjs'], diff: true });
  // An allow in line is split at its first colon and space, so a drive letter stays in the folder; one with no phrase is ignored.
  assert.deepEqual(parseList('alpha\nallow in C:\\Work\\app: Alpha: the app\nallow in ~/app:  alpha  \nallow in nowhere\nallow in /srv/app:\n'),
    { strings: ['alpha'], allow: [], scoped: [{ dir: 'C:\\Work\\app', phrase: 'Alpha: the app' }, { dir: '~/app', phrase: 'alpha' }], post: [], diff: false });
});

test('R405: a command that holds a post: phrase is read as a forge post, with the files it names', () => {
  const w = world();
  writeFileSync(join(w.work, 'body.md'), 'zqxlisted in the body\n');
  writeFileSync(join(w.work, 'clean.md'), 'a clean body\n');
  w.list('zqxlisted');
  none(w.shell('node tools/send.mjs --pr 7 --body "by zqxlisted"'));
  none(w.shell('node tools/send.mjs --pr 7 --body-file body.md'));
  w.list('zqxlisted', 'post: Tools/Send.mjs');
  denied(w.shell('node tools/send.mjs --pr 7 --body "by zqxlisted"'), 'zqxlisted', 'the command', w);
  denied(w.shell('node tools/send.mjs --pr 7 --body-file body.md'), 'zqxlisted', `the file ${join(w.work, 'body.md')}`, w);
  denied(w.shell('node .\\tools\\send.mjs --pr 7 --body-file "body.md"', 'PowerShell'), 'zqxlisted', `the file ${join(w.work, 'body.md')}`, w);
  none(w.shell('node tools/send.mjs --pr 7 --body-file clean.md'));
  none(w.shell('node tools/other.mjs --body "by zqxlisted"'));
});

test('R405: a file after any option whose name holds file is read, and one that cannot be read gives no warning', () => {
  const w = world();
  writeFileSync(join(w.work, 'body.md'), 'zqxlisted in the body\n');
  mkdirSync(join(w.work, 'zqxlisted'));
  writeFileSync(join(w.work, 'zqxlisted', 'clean.md'), 'a clean body\n');
  writeFileSync(join(w.work, 'zqxlisted.md'), 'a clean body\n');
  w.list('zqxlisted', 'post: tools/send');
  const file = `the file ${join(w.work, 'body.md')}`;
  denied(w.shell('node tools/send.mjs --pr 7 --file-path body.md'), 'zqxlisted', file, w);
  denied(w.shell('node tools/send.mjs --pr 7 --file-path=body.md'), 'zqxlisted', file, w);
  denied(w.shell('./tools/send.ps1 -Id 7 -DescriptionFile body.md', 'PowerShell'), 'zqxlisted', file, w);
  denied(w.shell('./tools/send.ps1 -Id 7 -FilePath "body.md"', 'PowerShell'), 'zqxlisted', file, w);
  denied(w.shell('./tools/send.ps1 -Id 7 -filepath body.md', 'PowerShell'), 'zqxlisted', file, w);
  denied(w.shell('./tools/send.ps1 -Id 7 -DescriptionFile:body.md', 'PowerShell'), 'zqxlisted', file, w);
  // A forge program's own file option outside the five is not read.
  none(w.shell('gh pr comment 7 --comment-file body.md'));
  denied(w.shell('./tools/send.ps1 -Id 7 -descriptionfile body.md', 'PowerShell'), 'zqxlisted', file, w);
  denied(w.shell('node tools/send.mjs --bodyfile body.md'), 'zqxlisted', file, w);
  denied(w.shell('./tools/send.ps1 -Id 7 -File body.md', 'PowerShell'), 'zqxlisted', file, w);
  denied(w.shell('./tools/send.ps1 -Id 7 -DescriptionFile: body.md', 'PowerShell'), 'zqxlisted', file, w);
  // The path of a file that was read stays on the machine.
  none(w.shell('node tools/send.mjs --pr 7 --file-path zqxlisted/clean.md'));
  none(w.shell('./tools/send.ps1 -Id 7 -DescriptionFile zqxlisted/clean.md', 'PowerShell'));
  // Only the five options warn: a name that holds file may take no file.
  none(w.shell('node tools/send.mjs --profile dev --file-path missing.md'));
  none(w.shell('node tools/send.mjs --no-file --pr 7'));
  writeFileSync(join(w.work, 'dev'), 'zqxlisted\n');
  none(w.shell('node tools/send.mjs --profile dev --pr 7'));
  // File alone names the script an interpreter runs, which is not sent.
  mkdirSync(join(w.work, 'tools'));
  writeFileSync(join(w.work, 'tools', 'send.ps1'), 'zqxlisted\n');
  none(w.shell('pwsh -NoProfile -File ./tools/send.ps1 -DescriptionFile zqxlisted/clean.md', 'PowerShell'));
  // An option that writes a file names no text that is sent.
  none(w.shell('node tools/send.mjs --pr 7 --output-file body.md'));
  none(w.shell('node tools/send.mjs --pr 7 --log-file body.md'));
  none(w.shell('node tools/send.mjs --pr 7 -OutFile body.md'));
  // Out, output or log must stand directly before file, and a quoted word is not the command's.
  denied(w.shell('node tools/send.mjs --outline-file body.md'), 'zqxlisted', file, w);
  denied(w.shell('./tools/send.ps1 -Body "pipe it to Out-File" -DescriptionFile body.md', 'PowerShell'), 'zqxlisted', file, w);
  // A git or forge command that holds no post: phrase reads no file after an option such as --pathspec-from-file.
  writeFileSync(join(w.work, 'paths.txt'), 'zqxlisted/clean.md\n');
  none(w.shell('git commit --pathspec-from-file=paths.txt -m "fix"'));
  // A command that holds both git commit and the phrase is read.
  denied(w.shell('git commit -m x && node tools/send.mjs --file-path body.md'), 'zqxlisted', file, w);
  // The first loop's guard for a value with = also holds for --file, which the generic read passes over.
  writeFileSync(join(w.work, 'k=zqxlisted'), 'a clean body\n');
  denied(w.shell('node tools/send.mjs --file k=zqxlisted'), 'zqxlisted', 'the command', w);
  // A name is sent as text, so it is searched though a file of that name exists.
  denied(w.shell('gh gist create --filename zqxlisted.md body.txt'), 'zqxlisted', 'the command', w);
  denied(w.shell('./tools/send.ps1 -FileName zqxlisted.md', 'PowerShell'), 'zqxlisted', 'the command', w);
  denied(w.shell('node tools/send.mjs --file-name zqxlisted.md'), 'zqxlisted', 'the command', w);
  denied(w.shell('./tools/send.ps1 -FileBaseName zqxlisted.md', 'PowerShell'), 'zqxlisted', 'the command', w);
  denied(w.shell('node tools/send.mjs --profile-name zqxlisted.md'), 'zqxlisted', 'the command', w);
  denied(w.shell('node tools/send.mjs --file-names zqxlisted.md'), 'zqxlisted', 'the command', w);
});

test('R405: a text that names git on one line and a subcommand on another is no post, and a commit in each typed form is one', () => {
  const w = world();
  w.list('zqxlisted');
  const write = (text) => `python - <<'EOF'\nopen('notes.md', 'a').write("""${text}""")\nEOF`;
  none(w.shell(write('zqxlisted 2.1.\nShell: Git Bash through the tool.\nThe run made one commit.\n')));
  none(w.shell(write('zqxlisted 2.1.\nShell: Git Bash through the tool.\nThe release has a tag, after the merge.\n')));
  none(w.shell("Add-Content notes.md @'\nzqxlisted 2.1.\nShell: Git Bash.\nOne commit.\n'@", 'PowerShell'));
  none(w.shell(write('Use git here,\ncommit by zqxlisted.\n')));
  for (const [command, tool] of [
    ['git -C sub commit -m "by zqxlisted"'],
    ['git -c "user.name=a;b" commit -m "by zqxlisted"'],
    ['git -c "user.name=a & b" commit -m "by zqxlisted"'],
    ['git.exe commit -m "by zqxlisted"'],
    ['git \\\n  commit -m "by zqxlisted"'],
    ['git \\\r\n  commit -m "by zqxlisted"'],
    ['git `\n  commit -m "by zqxlisted"', 'PowerShell'],
    ["git @(\n  'commit', '-m', 'by zqxlisted'\n)", 'PowerShell'],
    ["Start-Process git -ArgumentList @(\n 'commit','-m','by zqxlisted')", 'PowerShell'],
    ['$g=\'git\'\n& $g commit -m "by zqxlisted"', 'PowerShell'],
    ['c=commit\ngit $c -m "by zqxlisted"'],
    ['GIT_AUTHOR_NAME=x git commit -m "by zqxlisted"'],
    ['git merge --no-ff -m "by zqxlisted" side'],
    ['git tag -a v1 -m "by zqxlisted"'],
    ['git commit-tree -m "by zqxlisted" HEAD^{tree}'],
    ['bash -c "git commit -m \'by zqxlisted\'"'],
    ['echo "commit -m zqxlisted" | xargs git'],
    ['xargs git <<EOF\ncommit -m "by zqxlisted"\nEOF'],
    ["printf 'commit -m zqxlisted' |\n  xargs git"],
  ]) denied(w.shell(command, tool), 'zqxlisted', 'the command', w);
});

test('R405: a denial for a command says what made the command a post', () => {
  const w = world();
  w.list('zqxlisted', 'post: tools/send.mjs');
  const reason = (command) => w.shell(command).reason;
  assert.equal(reason('git -C sub Commit -m "by zqxlisted"'), `rules: "zqxlisted", listed in ${w.listFile}, is in the command, which holds "git" and "commit" and so is read as a post`);
  assert.equal(reason('git tag -a v1 -m "zqxlisted commit notes"'), `rules: "zqxlisted", listed in ${w.listFile}, is in the command, which holds "git" and "tag" and so is read as a post`);
  assert.equal(reason('echo "commit -m zqxlisted" | xargs git'), `rules: "zqxlisted", listed in ${w.listFile}, is in the command, which holds "git" and "commit" and so is read as a post`);
  assert.equal(reason('echo "zqxlisted ran gh once" >> notes.md'), `rules: "zqxlisted", listed in ${w.listFile}, is in the command, which holds "gh" and so is read as a post`);
  assert.equal(reason('node tools/send.mjs --body "by zqxlisted"'), `rules: "zqxlisted", listed in ${w.listFile}, is in the command, which holds the post: phrase "tools/send.mjs" and so is read as a post`);
  w.list('zqxlisted', 'post: Tools\\Send.mjs');
  assert.equal(reason('node tools/send.mjs --body "by zqxlisted"'), `rules: "zqxlisted", listed in ${w.listFile}, is in the command, which holds the post: phrase "Tools\\Send.mjs" and so is read as a post`);
});

test('R405: a file named with = is read after a long option, and after -F only where it is there', () => {
  const w = world();
  w.list('zqxlisted');
  const file = `the file ${join(w.work, 'body=1.txt')}`;
  writeFileSync(join(w.work, 'body=1.txt'), 'zqxlisted in the body\n');
  denied(w.shell('gh pr comment 7 --body-file=body=1.txt'), 'zqxlisted', file, w);
  denied(w.shell('gh pr comment 7 --body-file body=1.txt'), 'zqxlisted', file, w);
  denied(w.shell('git commit -F body=1.txt'), 'zqxlisted', file, w);
  denied(w.shell('git commit -Fbody=1.txt'), 'zqxlisted', file, w);
  // A field of gh api names no file, and one that is missing gives no warning; after a long option it does.
  none(w.shell('gh api repos/o/r/issues -F title=gone.txt'));
  assert.equal(w.shell('gh pr comment 7 --body-file=gone=1.txt').decision, 'warn');
  // The value of a field stays in the searched command where a file has its name.
  writeFileSync(join(w.work, 'title=zqxlisted'), 'clean\n');
  denied(w.shell('gh api repos/o/r/issues -F title=zqxlisted'), 'zqxlisted', 'the command', w);
});

test('R405: -F and a message after other letters of a short-option cluster are read, and the tail of a longer option is no word', () => {
  const w = world();
  w.list('zqxlisted', 'coding');
  const file = `the file ${join(w.work, 'msg.txt')}`;
  writeFileSync(join(w.work, 'msg.txt'), 'subject\n\nzqxlisted in the body\n');
  denied(w.shell('git commit -qF msg.txt'), 'zqxlisted', file, w);
  denied(w.shell('git commit -qFmsg.txt'), 'zqxlisted', file, w);
  denied(w.shell('git commit -aqF msg.txt'), 'zqxlisted', file, w);
  // git takes an = after a cluster's -F as the first character of the file's name.
  writeFileSync(join(w.work, '=msg.txt'), 'subject\n\nzqxlisted in the body\n');
  denied(w.shell('git commit -qF=msg.txt'), 'zqxlisted', `the file ${join(w.work, '=msg.txt')}`, w);
  denied(w.shell('git commit --allow-empty -qmzqxlisted'), 'zqxlisted', 'the command', w);
  denied(w.shell('git commit -amzqxlisted'), 'zqxlisted', 'the command', w);
  denied(w.shell('git commit -aqmzqxlisted'), 'zqxlisted', 'the command', w);
  none(w.shell('git commit --allow-empty -qmclean'));
  denied(w.shell('git commit -asqF msg.txt'), 'zqxlisted', file, w);
  denied(w.shell('git commit -asqmzqxlisted'), 'zqxlisted', 'the command', w);
  // The letters of a longer option are not split past its first where one is a capital.
  none(w.shell('gh pr create --title t --body (Get-Content -Encoding utf8 gone.txt -Raw)', 'PowerShell'));
  // A file after a cluster that is not there gives no warning.
  none(w.shell('git commit -qF gone.txt'));
  // The word after a cluster may be text joined to -m and no file, as bash hands -mF./<name> on in one word, so it stays in the searched command.
  writeFileSync(join(w.work, 'zqxlisted.txt'), 'clean\n');
  denied(w.shell('git commit -mF./zqxlisted.txt'), 'zqxlisted', 'the command', w);
  denied(w.shell('git commit -qF zqxlisted.txt'), 'zqxlisted', 'the command', w);
});

test('R405: check: diff reads the lines and the files only a merge adds, and no line a merge takes from a branch the remote holds', () => {
  const w = world();
  const dir = repo(w);
  writeFileSync(join(dir, 'a.txt'), 'one\n');
  w.git(dir, 'add', 'a.txt');
  w.git(dir, 'commit', '-q', '-m', 'add a');
  w.git(dir, 'push', '-q');
  w.git(dir, 'checkout', '-q', '-b', 'held');
  writeFileSync(join(dir, 'b.txt'), 'kept\n');
  w.git(dir, 'add', 'b.txt');
  w.git(dir, 'commit', '-q', '-m', 'add b');
  w.git(dir, 'push', '-q', '-u', 'origin', 'held');
  w.git(dir, 'checkout', '-q', 'main');
  w.git(dir, 'merge', '-q', '--no-ff', '-m', 'merge held', 'held');
  w.list('kept', 'check: diff');
  none(w.shell('git push', 'Bash', dir));
  // A merge that keeps a line of each side adds neither.
  w.git(dir, 'checkout', '-q', '-b', 'held2');
  writeFileSync(join(dir, 'a.txt'), 'kept\n');
  w.git(dir, 'commit', '-q', '-am', 'held change');
  w.git(dir, 'push', '-q', '-u', 'origin', 'held2');
  w.git(dir, 'checkout', '-q', 'main');
  writeFileSync(join(dir, 'a.txt'), 'mine\n');
  w.git(dir, 'commit', '-q', '-am', 'main change of its own');
  assert.throws(() => w.git(dir, 'merge', '-q', 'held2'));
  writeFileSync(join(dir, 'a.txt'), 'mine\nkept\n');
  w.git(dir, 'commit', '-q', '-am', 'merge held2');
  none(w.shell('git push', 'Bash', dir));
  w.git(dir, 'checkout', '-q', '-b', 'side');
  writeFileSync(join(dir, 'a.txt'), 'side\n');
  w.git(dir, 'commit', '-q', '-am', 'side change');
  w.git(dir, 'checkout', '-q', 'main');
  writeFileSync(join(dir, 'a.txt'), 'main\n');
  w.git(dir, 'commit', '-q', '-am', 'main change');
  assert.throws(() => w.git(dir, 'merge', '-q', 'side'));
  writeFileSync(join(dir, 'a.txt'), 'both zqxlisted\n');
  writeFileSync(join(dir, 'zqxadded.txt'), 'clean\n');
  w.git(dir, 'add', '-A');
  w.git(dir, 'commit', '-q', '-m', 'merge side');
  w.list('zqxlisted');
  none(w.shell('git push', 'Bash', dir));
  w.list('zqxlisted', 'check: diff');
  denied(w.shell('git push', 'Bash', dir), 'zqxlisted', 'the added lines of commit ', w);
  w.list('zqxadded', 'check: diff');
  denied(w.shell('git push', 'Bash', dir), 'zqxadded', 'the names of the files commit ', w);
});

test('R405: a push reads a commit only a ref or an id it names reaches, every ref with --mirror, and no word takes a commit out of the read', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w);
  // A stash is a ref no push of a branch sends, and the word names none in a command that is no plain call.
  writeFileSync(join(dir, 'a.txt'), 'one\n');
  w.git(dir, 'add', 'a.txt');
  w.git(dir, 'stash', 'push', '-q', '-m', 'zqxlisted');
  none(w.shell('git stash list; git push origin main', 'Bash', dir));
  w.git(dir, 'stash', 'drop', '-q');
  w.git(dir, 'checkout', '-q', '--detach');
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'zqxlisted');
  const id = w.git(dir, 'rev-parse', 'HEAD').trim(), tree = w.git(dir, 'rev-parse', 'HEAD^{tree}').trim();
  w.git(dir, 'update-ref', 'refs/tmp/saved', id);
  w.git(dir, 'checkout', '-q', 'main');
  none(w.shell('git push origin main', 'Bash', dir));
  denied(w.shell('git push origin refs/tmp/saved:refs/heads/x', 'Bash', dir), 'zqxlisted', 'commit ', w);
  denied(w.shell(`git push origin ${id}:refs/heads/x`, 'Bash', dir), 'zqxlisted', 'commit ', w);
  denied(w.shell(`git push origin +${id.slice(0, 12)}~0:refs/heads/x`, 'Bash', dir), 'zqxlisted', 'commit ', w);
  denied(w.shell("git push origin 'refs/tmp/*:refs/heads/*'", 'Bash', dir), 'zqxlisted', 'commit ', w);
  denied(w.shell('git push --mirror origin', 'Bash', dir), 'zqxlisted', 'commit ', w);
  // The id a lease expects and the name a refspec writes to are no sources.
  none(w.shell(`git push --force-with-lease=main:${id} origin main`, 'Bash', dir));
  none(w.shell(`git push origin main:${id.slice(0, 8)}`, 'Bash', dir));
  // A word that is a file and a branch, one that names nothing and one that names a tree fail no read.
  writeFileSync(join(dir, 'main'), 'a file\n');
  none(w.shell(`git push origin main nosuchref ${tree}`, 'Bash', dir));
  // A word git reads as an exclusion or a range is given to no log.
  w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'zqxlisted again');
  denied(w.shell('git push origin ^main main', 'Bash', dir), 'zqxlisted', 'commit ', w);
  denied(w.shell('git push origin main..main', 'Bash', dir), 'zqxlisted', 'commit ', w);
  denied(w.shell('git log origin/main..main; git push', 'Bash', dir), 'zqxlisted', 'commit ', w);
});

test('R405: with check: diff, a diff that cannot be read is named as such, and the push goes ahead', () => {
  const w = world();
  const dir = repo(w);
  writeFileSync(join(dir, 'notes.txt'), 'a line\n');
  w.git(dir, 'add', '-A');
  w.git(dir, 'commit', '-q', '-m', 'add notes');
  // With the file's object gone the log with patches fails and the log of messages still answers.
  const id = w.git(dir, 'rev-parse', 'HEAD:notes.txt').trim();
  rmSync(join(dir, '.git', 'objects', id.slice(0, 2), id.slice(2)));
  w.list('zqxlisted', 'check: diff');
  assert.deepEqual(w.shell('git push', 'Bash', dir), { decision: 'warn', reason: `rules: the diff of the commits in ${dir} could not be read, so its text was not checked against ${w.listFile}` });
});

test('R405: with check: diff, a diff git gives as binary is named as not read', () => {
  const w = world();
  const dir = repo(w);
  writeFileSync(join(dir, '.gitattributes'), '*.dat -diff\n');
  writeFileSync(join(dir, 'x.dat'), 'zqxlisted\n');
  w.git(dir, 'add', '-A');
  w.git(dir, 'commit', '-q', '-m', 'add data');
  w.list('zqxlisted');
  none(w.shell('git push', 'Bash', dir));
  w.list('zqxlisted', 'check: diff');
  assert.deepEqual(w.shell('git push', 'Bash', dir), { decision: 'warn', reason: `rules: a binary file in the commits in ${dir} could not be read, so its text was not checked against ${w.listFile}` });
  // A binary file a commit only removes adds no text, and an added line that starts with + is read whole.
  w.git(dir, 'push', '-q');
  w.git(dir, 'rm', '-q', 'x.dat');
  writeFileSync(join(dir, 'a.txt'), '+zqx15550100\n');
  w.git(dir, 'add', '-A');
  w.git(dir, 'commit', '-q', '-m', 'remove data');
  none(w.shell('git push', 'Bash', dir));
  w.list('+zqx15550100', 'check: diff');
  denied(w.shell('git push', 'Bash', dir), '+zqx15550100', 'the added lines of commit ', w);
  const warned = () => { const r = w.shell('git push', 'Bash', dir); assert.equal(r.decision, 'warn', JSON.stringify(r)); for (const part of [dir, w.listFile]) assert.ok(r.reason.includes(part), r.reason); };
  // A binary file added under a path that ends as the line of a removed one does is named as not read too.
  w.git(dir, 'push', '-q');
  writeFileSync(join(w.root, 'pic.bin'), Buffer.from([0, 1, 2, 0]));
  const blob = w.git(dir, 'hash-object', '-w', join(w.root, 'pic.bin')).trim();
  w.git(dir, '-c', 'core.protectNTFS=false', 'update-index', '--add', '--cacheinfo', `100644,${blob},pic and /dev/null`);
  w.git(dir, 'commit', '-q', '-m', 'add a picture');
  w.list('zqxlisted', 'check: diff');
  warned();
  // A commit that removes one such file and adds another names the added one.
  w.git(dir, 'push', '-q');
  w.git(dir, '-c', 'core.protectNTFS=false', 'update-index', '--force-remove', 'pic and /dev/null');
  writeFileSync(join(dir, 'z.dat'), 'zqxlisted\n');
  w.git(dir, 'add', 'z.dat');
  w.git(dir, 'commit', '-q', '-m', 'swap data');
  warned();
});

test('R405: a named file saved as UTF-16 is read as such, and one a .NET ReadAll call names is read', () => {
  const w = world();
  w.list('zqxlisted');
  writeFileSync(join(w.work, 'wide.txt'), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('zqxlisted in the body\r\n', 'utf16le')]));
  writeFileSync(join(w.work, 'msg.txt'), 'zqxlisted in the body\n');
  const wide = `the file ${join(w.work, 'wide.txt')}`, file = `the file ${join(w.work, 'msg.txt')}`;
  denied(w.shell('git commit -m (Get-Content wide.txt -Raw)', 'PowerShell'), 'zqxlisted', wide, w);
  denied(w.shell('gh pr comment 7 --body-file wide.txt'), 'zqxlisted', wide, w);
  // A file that starts as UTF-16 and goes on as UTF-8 is searched both ways.
  writeFileSync(join(w.work, 'mixed.txt'), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('a\n', 'utf16le'), Buffer.from('zqxlisted\n')]));
  denied(w.shell('gh pr comment 7 --body-file mixed.txt'), 'zqxlisted', `the file ${join(w.work, 'mixed.txt')}`, w);
  denied(w.shell("gh pr create --title t --body ([IO.File]::ReadAllText('msg.txt'))", 'PowerShell'), 'zqxlisted', file, w);
  denied(w.shell('gh pr create --title t --body ([System.IO.File]::ReadAllLines("msg.txt") -join " ")', 'PowerShell'), 'zqxlisted', file, w);
  denied(w.shell("gh pr create --title t --body ([IO.File]::ReadAllText('msg.txt', [Text.Encoding]::UTF8))", 'PowerShell'), 'zqxlisted', file, w);
  denied(w.shell("gh pr create --title t --body ([IO.File]::ReadLines('msg.txt') -join ' ')", 'PowerShell'), 'zqxlisted', file, w);
  // PowerShell reads a doubled quote inside a single-quoted path as one; the reading Bash gives it is kept too.
  writeFileSync(join(w.work, "O'Brien.txt"), 'zqxlisted in the body\n');
  const quoted = `the file ${join(w.work, "O'Brien.txt")}`, joined = `the file ${join(w.work, 'OBrien.txt')}`;
  denied(w.shell("git commit -m ([IO.File]::ReadAllText('O''Brien.txt'))", 'PowerShell'), 'zqxlisted', quoted, w);
  denied(w.shell("git commit -m (Get-Content 'O''Brien.txt' -Raw)", 'PowerShell'), 'zqxlisted', quoted, w);
  writeFileSync(join(w.work, "O'Brien.txt"), 'clean\n');
  writeFileSync(join(w.work, 'OBrien.txt'), 'zqxlisted in the body\n');
  denied(w.shell("git commit -m (Get-Content 'O''Brien.txt' -Raw)", 'PowerShell'), 'zqxlisted', joined, w);
  denied(w.shell("git commit -m \"$(cat 'O''Brien.txt')\""), 'zqxlisted', joined, w);
  // After --% PowerShell hands the rest of the line on as typed, so a .NET call there is text, and its path stays in the searched command.
  writeFileSync(join(w.work, 'zqxlisted.txt'), 'clean\n');
  denied(w.shell("git commit --% -m [IO.File]::ReadAllText('zqxlisted.txt')", 'PowerShell'), 'zqxlisted', 'the command', w);
});

test('a doubled quote in a single-quoted path under PowerShell warns of an unread file only when neither reading was read', () => {
  const w = world();
  w.list('zqxlisted');
  const command = "gh pr create --title t --body-file 'O''Brien.txt'";
  const unread = (name) => ({ decision: 'warn', reason: `rules: ${join(w.work, name)} could not be read, so its text was not checked against ${w.listFile}` });
  assert.deepEqual(w.shell(command, 'PowerShell'), unread("O'Brien.txt"));
  assert.deepEqual(w.shell(command, 'Bash'), unread('OBrien.txt'));
  writeFileSync(join(w.work, "O'Brien.txt"), 'clean\n');
  none(w.shell(command, 'PowerShell'));
  rmSync(join(w.work, "O'Brien.txt"));
  writeFileSync(join(w.work, 'OBrien.txt'), 'clean\n');
  none(w.shell(command, 'PowerShell'));
});

test('R405: a file a message only names is still read, and a -F<file> after a text that ends in a cluster is found', () => {
  const w = world();
  w.list('zqxlisted');
  writeFileSync(join(w.work, 'secret.txt'), 'zqxlisted\n');
  const file = `the file ${join(w.work, 'secret.txt')}`;
  // The patterns for a file option need white space before it, so an option the shell makes from a quoted or escaped word is found only where another reader names its file: no reader is dropped for a plain call.
  for (const tool of ['Bash', 'PowerShell']) {
    denied(w.shell('git commit -m "docs: run cat secret.txt"', tool), 'zqxlisted', file, w);
    denied(w.shell('git merge side "-Fsecret.txt" -m "see cat secret.txt"', tool), 'zqxlisted', file, w);
    denied(w.shell(`git merge side -m 'cat secret.txt x" "-Fsecret.txt'`, tool), 'zqxlisted', file, w);
    denied(w.shell('git merge side -m "docs: rsync -aF" -Fsecret.txt -m "more"', tool), 'zqxlisted', file, w);
    denied(w.shell('gh pr create --title "see -aF" -Fsecret.txt --label "x"', tool), 'zqxlisted', file, w);
  }
});

test('R405: the list is looked for beside a linked instruction file, not in the folder the link points into', (t) => {
  const w = world();
  mkdirSync(join(w.root, 'real'));
  writeFileSync(join(w.root, 'real', 'copilot-instructions.md'), 'mine\n');
  writeFileSync(join(w.root, 'real', 'rules-outbound.txt'), 'zqxother\n');
  try { symlinkSync(join(w.root, 'real', 'copilot-instructions.md'), join(w.config, 'copilot-instructions.md')); } catch (e) { if (e.code === 'EPERM') { t.skip('symlinks are not permitted'); return; } throw e; }
  assert.equal(listPath(w.env, w.home), w.listFile);
  w.list('zqxlisted');
  denied(w.shell('git commit --allow-empty -m zqxlisted'), 'zqxlisted', 'the command', w);
  none(w.shell('git commit --allow-empty -m zqxother'));
});

test('R405: a push is denied where the hook cannot start git, and a commit is read as before', () => {
  const w = world();
  w.list('zqxlisted');
  const dir = repo(w), empty = join(w.root, 'empty');
  mkdirSync(empty);
  w.env = { ...w.env, PATH: empty, Path: empty };
  const r = w.shell('git push', 'Bash', dir);
  assert.equal(r.decision, 'deny', JSON.stringify(r));
  for (const part of ['git could not be started', 'ENOENT', dir, w.listFile]) assert.ok(r.reason.includes(part), `${r.reason} lacks ${part}`);
  none(w.shell('git commit --allow-empty -m clean', 'Bash', dir));
  denied(w.shell('git commit --allow-empty -m zqxlisted', 'Bash', dir), 'zqxlisted', 'the command', w);
});

test('R405: a push from a folder the hook cannot enter is denied as such, not as git that could not be started', (t) => {
  const w = world();
  w.list('zqxlisted');
  // A folder that stats as one and that no process starts in: past the length a start takes on Windows, else with no search right.
  let dir = join(w.root, 'shut');
  if (process.platform === 'win32') { while (dir.length < 300) dir = join(dir, 'x'.repeat(40)); mkdirSync(dir, { recursive: true }); } else { mkdirSync(dir); chmodSync(dir, 0o600); }
  try {
    if (!spawnSync('git', ['--version'], { cwd: dir, env: w.env }).error) { t.skip('the host starts git in the folder'); return; }
    const r = w.shell('git push', 'Bash', dir);
    assert.equal(r.decision, 'deny', JSON.stringify(r));
    const code = process.platform === 'win32' ? 'ENOENT' : 'EACCES';
    for (const part of [`the folder ${dir} could not be entered (${code})`, w.listFile]) assert.ok(r.reason.includes(part), `${r.reason} lacks ${part}`);
  } finally { if (process.platform !== 'win32') chmodSync(dir, 0o700); }
});

test('R405: the Bash tool on Windows names a file in the MSYS form, which is read', { skip: process.platform !== 'win32' && 'the MSYS form exists on Windows only' }, () => {
  const w = world();
  writeFileSync(join(w.work, 'msg.txt'), 'zqxlisted\n');
  const msys = `/${w.work[0].toLowerCase()}${w.work.slice(2).replace(/\\/g, '/')}/msg.txt`;
  const out = check({ tool_name: 'Bash', tool_input: { command: `git commit -F ${msys}` }, cwd: w.work }, parseList('zqxlisted\n'), 'L', { home: w.home, platform: 'win32' });
  assert.equal(out.length, 1);
  assert.ok(JSON.parse(out[0]).hookSpecificOutput.permissionDecisionReason.includes(join(w.work, 'msg.txt')));
  // /tmp is the temp folder there.
  const tmp = check({ tool_name: 'Bash', tool_input: { command: 'git commit -F /tmp/msg.txt' }, cwd: w.root }, parseList('zqxlisted\n'), 'L', { home: w.home, platform: 'win32', tmp: w.work });
  assert.equal(tmp.length, 1);
  assert.ok(JSON.parse(tmp[0]).hookSpecificOutput.permissionDecisionReason.includes(join(w.work, 'msg.txt')));
});

test('R405: an allow in line frees its phrase for one plain commit or push made in that folder, and for nothing else', () => {
  const w = world(), mine = repo(w, 'mine'), shared = repo(w, 'shared'), near = repo(w, 'mine-two'), sub = join(mine, 'sub'), kept = join(w.home, 'kept');
  mkdirSync(sub);
  symlinkSync(shared, join(mine, 'j'), 'junction');
  w.git(w.root, 'init', '-q', kept);
  w.list('zqxlisted', `allow in ${mine}: zqxlisted`, 'allow in ~/kept: zqxlisted', 'post: tools/send.mjs');
  const m = '--allow-empty -m "about zqxlisted"', say = `git commit ${m}`;
  none(w.shell(say, 'Bash', mine));
  none(w.shell(say, 'PowerShell', sub));
  none(w.shell(say, 'Bash', kept));
  // The folder is the last one the call names, written as a full path, else the call's own.
  none(w.shell(`git -C "${sub}" commit ${m}`, 'PowerShell', mine));
  none(w.shell(`git -C "${mine}" commit ${m}`, 'PowerShell', shared));
  none(w.shell(`cd "${mine}" && git commit ${m}`, 'PowerShell', shared));
  for (const [command, cwd] of [[say, shared], [say, near], [`git -C "${shared}" commit ${m}`, mine], [`cd "${mine}" && git -C "${shared}" commit ${m}`, mine],
    [`git -C sub commit ${m}`, mine], [`git -C no-such-folder commit ${m}`, mine], [`cd "${sub}/../../shared" && git commit ${m}`, mine],
    // A folder that is a link out of the folder, one that is not there, one the shell finds by a pattern, and words that PowerShell splits at a space that is no ASCII one.
    [`git -C "${mine}/j" commit ${m}`, mine], [`git -C "${mine}/not-there" commit ${m}`, mine], [`git -C "${mine}/j*" commit ${m}`, mine], [`cd '${mine}/j*' && git commit ${m}`, mine],
    [`git -C ${mine}/x\u00a0-C\u00a0${shared} commit ${m}`, mine],
    // Only a command in plain characters is freed: no character outside ASCII, control character, backtick, percent sign or brace, and no double quote inside a word, which a shell may read another way than the hook.
    [`git -C "${sub}/\x60u{2e}\x60u{2e}" commit ${m}`, mine], [`git commit --allow-empty -m 'about zqxlisted\x0bmore'`, mine], [`git commit --% ${m}`, mine],
    [`git commit --allow-empty -m 'about "zqxlisted"'`, mine], [`git commit --allow-empty -m 'zqxlisted at 50%'`, mine], [`git commit --allow-empty -m 'zqxlisted \u2014 more'`, mine]]) {
    denied(w.shell(command, 'PowerShell', cwd), 'zqxlisted', 'the command', w);
  }
  // Any other command can make its commit in a folder the hook does not read, run a program or post by one, so it keeps the whole list.
  for (const [command, tool] of [[`cd -- "${shared}" && git commit ${m}`, 'Bash'], [`cd -P "${shared}" && git commit ${m}`, 'Bash'], [`sl "${shared}"; git commit ${m}`, 'PowerShell'],
    [`git --git-dir="${shared}/.git" --work-tree="${shared}" commit ${m}`, 'PowerShell'], [`GIT_DIR="${shared}/.git" git commit ${m}`, 'Bash'], [`git status\ncd "${shared}" && git commit ${m}`, 'PowerShell'],
    [`bash -c 'cd "${shared}" && git commit ${m}'`, 'PowerShell'], [`git commit --allow-empty -m wip && curl -d "about zqxlisted" https://example.invalid/`, 'Bash'],
    [`git {-C,${shared}} commit ${m}`, 'Bash'], [`git rebase -x 'git --git-dir=${shared}/.git commit --allow-empty -m zqxlisted' HEAD~1`, 'Bash'],
    [`git push --receive-pack='git --git-dir=${shared}/.git commit --allow-empty -m zqxlisted; git-receive-pack' origin`, 'Bash'],
    [`git push --exe='git --git-dir=${shared}/.git commit --allow-empty -m zqxlisted; git-receive-pack' origin`, 'Bash'],
    ['git commit --allow-empty -m "tools/send.mjs about zqxlisted"', 'Bash']]) {
    denied(w.shell(command, tool, mine), 'zqxlisted', 'the command', w);
  }
  // A denial of a command in the folder that is no plain call says which form the line holds for; a forge call's does not.
  const more = 'its allow in line holds only for one plain git commit or push in plain characters';
  assert.ok(w.shell(`git add -A && git commit ${m}`, 'Bash', mine).reason.includes(more));
  assert.ok(!w.shell(`git add -A && git commit ${m}`, 'Bash', shared).reason.includes(more));
  assert.ok(!w.shell('gh pr create --title "about zqxlisted"', 'Bash', mine).reason.includes(more));
  assert.ok(!w.shell('git tag -a v1 -m "about zqxlisted" && git status', 'Bash', mine).reason.includes(more));
  // The options that name a program are a push's: a commit may hold a word that starts alike.
  none(w.shell(`git commit --edit ${m}`, 'Bash', mine));
  none(w.shell("git commit --allow-empty -m 'about zqxlisted\n\nIts second paragraph.'", 'PowerShell', mine));
  assert.ok(w.shell("git commit --allow-empty -m 'zqxlisted at 50%'", 'Bash', mine).reason.includes(more));
  // A git folder set in the hook's own environment sends a commit elsewhere, so nothing is freed.
  const scopedList = parseList(`zqxlisted\nallow in ${mine}: zqxlisted\n`), plainCommit = { tool_name: 'Bash', tool_input: { command: say }, cwd: mine };
  assert.deepEqual(check(plainCommit, scopedList, 'L', { home: w.home, platform: process.platform, env: {} }), []);
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_OBJECT_DIRECTORY', 'GIT_CONFIG_COUNT', 'GIT_CONFIG_PARAMETERS']) assert.equal(check(plainCommit, scopedList, 'L', { home: w.home, platform: process.platform, env: { [key]: join(shared, '.git') } }).length, 1, key);
  // A forge call, a command with a post: phrase and an MCP call keep the whole list.
  denied(w.shell('gh pr create --title "about zqxlisted"', 'Bash', mine), 'zqxlisted', 'the command', w);
  denied(w.shell(`${say} && node tools/send.mjs`, 'Bash', mine), 'zqxlisted', 'the command', w);
  denied(w.run({ hook_event_name: 'PreToolUse', tool_name: 'mcp__forge__comment', tool_input: { body: 'about zqxlisted' }, cwd: mine }), 'zqxlisted', 'the tool input', w);
  // A push reads the commits of the folder with the same lines.
  for (const dir of [mine, shared]) w.git(dir, 'commit', '-q', '--allow-empty', '-m', 'about zqxlisted');
  none(w.shell('git push', 'Bash', mine));
  denied(w.shell('git push', 'Bash', shared), 'zqxlisted', 'commit ', w);
  denied(w.shell(`git -C "${shared}" push`, 'PowerShell', mine), 'zqxlisted', 'commit ', w);
});


test('R405: a plain git call that only reads is freed, and a plain search call', () => {
  const w = world();
  w.list('zqxlisted');
  for (const sub of ['status', 'log', 'show', 'diff', 'grep', 'blame', 'ls-files', 'rev-parse', 'rev-list', 'cat-file']) none(w.shell(`git ${sub} -- commit zqxlisted`));
  for (const command of ['git log --grep commit zqxlisted', 'git log --oneline --grep "gh pr" -- zqxlisted', 'cd zqxlisted && git grep commit 2>&1', 'git -C zqxlisted --no-pager show HEAD:commit',
    'rg "gh pr" zqxlisted', 'rg "git commit" zqxlisted', 'rg -n --glob=*.md "git push" zqxlisted', 'grep -rn "gh pr" zqxlisted', 'egrep "gh|x" zqxlisted', 'egrep "gh pr" zqxlisted', 'fgrep "git commit" zqxlisted',
    'findstr /c:"git commit" zqxlisted']) {
    none(w.shell(command));
  }
  for (const command of ['Select-String -Pattern "gh pr" -Path zqxlisted', 'select-string "git commit" zqxlisted', 'findstr /c:"git commit" zqxlisted']) none(w.shell(command, 'PowerShell'));
});

test('R405: a call near a freed one is still read', () => {
  const w = world();
  w.list('zqxlisted', 'post: tools/send.mjs');
  const read = (command, tool) => denied(w.shell(command, tool), 'zqxlisted', 'the command', w);
  for (const base of ['git log --grep commit zqxlisted', 'rg "gh pr" zqxlisted']) {
    for (const tail of ['; git push', ' && gh pr create', ' | sh', ' $(date)', ' `date`', '\ngit status', ' > out.txt', ' & date']) read(base + tail);
    read(`xargs ${base}`);
  }
  for (const command of ['git -c core.pager=less log --grep commit zqxlisted', 'git log -c core.pager=less --grep commit zqxlisted', 'git grep -Ovim commit zqxlisted', 'git grep -nOvim commit zqxlisted',
    'git grep --open-files-in=vim commit zqxlisted', 'git log --outp=zqxlisted --grep commit', 'git diff --ext-diff commit zqxlisted', 'git blame --textconv commit zqxlisted', 'git cat-file --filters commit:zqxlisted',
    'git log --show-signature --grep commit zqxlisted', 'git log --help commit zqxlisted', 'git log --outp?t=x --grep commit zqxlisted', '"git" log --grep commit zqxlisted', '/usr/bin/git log --grep commit zqxlisted',
    'rg --pre ./run "gh pr" zqxlisted', 'rg --pre=./run "gh pr" zqxlisted', 'rg --p"re" ./run "gh pr" zqxlisted', 'rg --pre-glob "*.pdf" "gh pr" zqxlisted', 'rg --hostname-bin ./run "gh pr" zqxlisted',
    'rg -nz "gh pr" zqxlisted', 'rg --search-zip "gh pr" zqxlisted', '"rg" "gh pr" zqxlisted', '/usr/bin/rg "gh pr" zqxlisted', 'r\\g "gh pr" zqxlisted', 'env rg "gh pr" zqxlisted', 'rg "tools/send.mjs" zqxlisted',
    'git log --grep tools/send.mjs zqxlisted', '"git" log --grep "commit && git log" zqxlisted', 'git tag zqxlisted', 'git commit -m zqxlisted', 'git merge -m zqxlisted main']) read(command);
  // PowerShell splits words otherwise, so no git call of its tool is freed.
  read('git log --grep commit zqxlisted', 'PowerShell');
  for (const base of ['Select-String "gh pr" zqxlisted', 'findstr /c:"gh pr" zqxlisted']) for (const tail of ['; git push', ' | iex', '\ngit status', ' $(date)']) read(base + tail, 'PowerShell');
  read('echo Select-String "gh pr" zqxlisted', 'PowerShell');
  denied(w.shell('git push origin zqxlisted'), 'zqxlisted', 'the words of the push', w);
  w.env.GIT_DIR = join(w.root, 'elsewhere');
  read('git log --grep commit zqxlisted');
});

test('R405: with check: diff, a search that quotes git and push is freed of the form denial', () => {
  const w = world();
  w.list('zqxlisted', 'check: diff');
  none(w.shell('rg "git push" .'));
  none(w.shell('git log --grep "git push"'));
  none(w.shell('Select-String "git push" x.txt', 'PowerShell'));
  assert.equal(w.shell('rg "git push" . | sh').decision, 'deny');
});

test('R405: a call that was built to start a program, write a file or reach a host stays read', () => {
  const w = world();
  w.list('zqxlisted');
  for (const [tool, command] of [
    ["Bash","git grep \"--open-files-\\\nin-pager=./run\" commit zqxlisted"],
    ["Bash","git log \"--out\\\nput=zqxlisted\" --grep commit"],
    ["Bash","git diff \"--ext-\\\ndiff\" commit zqxlisted"],
    ["Bash","git grep \"-\\\nO./run\" commit zqxlisted"],
    ["Bash","git grep \"\\\n-O./run\" commit zqxlisted"],
    ["Bash","git grep \"\\\n--open-files-in-pager=./run\" commit zqxlisted"],
    ["Bash","grep --filter='*:./run' \"gh pr\" zqxlisted"],
    ["Bash","grep --filter='*:git commit -m zqxlisted' x f.txt"],
    ["Bash","grep --save-config=zqxlisted \"gh pr\" f"],
    ["Bash","rg \"gh pr\" //host.invalid/zqxlisted/x"],
    ["Bash","git -C //host.invalid/zqxlisted log --grep commit"],
    ["Bash","rg \"gh pr\" zqxlisted *"],
    ["Bash","git grep commit *  zqxlisted"],
    ["PowerShell","Select-String \"gh pr\" \\\\host.invalid\\s\\zqxlisted"],
    ["PowerShell","findstr /c:\"gh pr\" \\\\host.invalid\\s\\zqxlisted"],
    ["Bash","findstr 'gh pr' '\\??\\UNC\\host.invalid\\s\\zqxlisted'"],
    ["Bash","grep 'gh pr' /proc/sys/DosDevices/UNC/host.invalid/s/zqxlisted"],
    ["Bash","grep 'gh pr' /proc/sys/Device/Mup/host.invalid/s/zqxlisted"],
    ["Bash","findstr '-d:.;\\\\host.invalid\\s' 'gh pr' zqxlisted"],
    ["Bash","git grep -5f//host.invalid/zqxlisted commit"],
    ["Bash","rg 'gh pr' '/'/host.invalid/zqxlisted/x"],
    ["Bash","grep 'gh pr' /pro''c/sys/Device/Mup/host.invalid/s/zqxlisted"],
    ["Bash","findstr 'gh pr' '\\'\"\\\\\"host.invalid'\\s\\zqxlisted'"],
    ["PowerShell","Select-String 'gh pr' '\\''\\host.invalid\\s\\zqxlisted'"],
    ["PowerShell","findstr 'gh pr' /\"/host.invalid/s/zqxlisted\""],
    ["PowerShell","Select-String \"gh pr\" \\??\\UNC\\host.invalid\\s\\zqxlisted"],
    ["PowerShell","Select-String \"gh pr \u00e9\" zqxlisted"],
    ["Bash","git log --grep \"commit \u00e9\" zqxlisted"],
    ["Bash","git grep \"\r--open-files-in-pager=git commit -m zqxlisted-cr\" commit f.txt"],
    ["Bash","git log '\r--output=zqxlisted' --grep commit"],
    ["PowerShell","git grep -e commit -e ]'--open-files-in-pager=git commit -m zqxlisted-ps' -- f.txt"],
    ["PowerShell","git grep -e commit -e ]--open-files-in-pager=./zqxlisted -- f.txt"],
    ["PowerShell","git grep -e commit -e .'x'--open-files-in-pager=./zqxlisted -- f.txt"],
    ["PowerShell","git log --grep commit ]--output=zqxlisted"],
    ["Bash","git grep commit * zqxlisted"],
    ["Bash","git log --grep commit [-]-output=zqxlisted*"],
    ["Bash","rg \"gh pr\" [-]-pre=./zqxlisted*"],
  ]) assert.equal(w.shell(command, tool).decision, 'deny', `${tool} ${JSON.stringify(command)}`);
});

test('R405: each guard of a freed call keeps its own call read', () => {
  const w = world();
  w.list('zqxlisted');
  const read = (command, tool) => assert.equal(w.shell(command, tool).decision, 'deny', JSON.stringify(command));
  for (const command of [
    // A control character other than a tab, which a shell may drop or end a word at.
    'grep -rn "gh pr\rzqxlisted" .', 'grep -rn "gh pr\nzqxlisted" .', 'rg "gh pr\x7fzqxlisted" docs', 'git log --grep "commit\x0czqxlisted"', 'git log --grep commit zqxlisted\n',
    // A quote inside an argument, a backtick, % or a brace.
    `git log --grep '"commit" zqxlisted'`, `grep -rn '"gh pr" zqxlisted' .`, "git log --grep commit '--format=%G? zqxlisted'", "grep -rn 'gh pr{2}' zqxlisted", "rg 'gh pr `zqxlisted' docs",
    // An unquoted brace, a quoted expansion and a comment.
    'grep "gh pr" {-,}-pager=zqxlisted', 'grep "gh pr $X" zqxlisted', 'grep "gh pr" zqxlisted # x',
    // A word that begins with an unquoted pattern character, also after an empty quoted text.
    'rg "gh pr" zqxlisted *', 'rg "gh pr" ?zqxlisted', "git log --grep commit ''[-]-output=zqxlisted*", 'cd *zqxlisted && git log --grep commit',
    // Another host, after the words or the option that holds the path.
    "rg 'gh pr' '\\\\host.invalid\\zqxlisted'", "git log --grep commit -- '\\\\host.invalid\\zqxlisted'", "git log --grep commit -- '/\\host.invalid/zqxlisted'", 'git -C //host.invalid/zqxlisted log --grep commit',
    'cd //host.invalid/zqxlisted && git log --grep commit', 'git grep -f//host.invalid/zqxlisted commit', 'git blame --contents=//host.invalid/zqxlisted commit', 'findstr /g://host.invalid/zqxlisted "gh pr"',
    // An option off the list, also for the programs that answer to grep, and a value that starts with a dash.
    'grep --pager=zqxlisted "gh pr" f', 'grep --view=zqxlisted "gh pr" f', 'grep --config=zqxlisted "gh pr" f', 'grep -Q "gh pr" zqxlisted', 'grep -f zqxlisted "gh pr"', 'grep "gh pr" zqxlisted --filter=x',
    'egrep --filter=x "gh pr" zqxlisted', 'fgrep --filter=x "gh pr" zqxlisted', 'rg --engine=auto "gh pr" zqxlisted', 'rg -r x "gh pr" zqxlisted', 'grep -e --pager=x "gh pr" zqxlisted', 'grep -rne --pager=x "gh pr" zqxlisted',
    'grep --regexp --pager=x "gh pr" zqxlisted', 'rg -g -- "gh pr" zqxlisted', 'grep - "gh pr" zqxlisted', 'grep --count=1 "gh pr" zqxlisted', 'grep "gh pr" zqxlisted 2>&1',
    // A word that ugrep on Windows reads as options.
    'grep "/-filter=*:head" "gh pr" zqxlisted', 'grep "/n-filter=*:head" "gh pr" zqxlisted', 'egrep /-pager "gh pr" zqxlisted', 'grep "gh pr" zqxlisted /e -- "/-filter=*:head"',
    // git's options that start a program or name a setting.
    'git log --exec=x --grep commit zqxlisted', 'git log --exec-path=x --grep commit zqxlisted', 'git log --config-env=a.b=C --grep commit zqxlisted', 'git grep --ext-grep commit zqxlisted',
    'git log --remerge-diff --grep commit zqxlisted', 'git show --diff-merges=r commit zqxlisted',
  ]) read(command);
  read('Select-String "gh pr" zqxlisted *', 'PowerShell');
  read('findstr /g:\\\\host.invalid\\zqxlisted "gh pr"', 'PowerShell');
  read('rg "gh pr" zqxlisted', 'PowerShell');
  read('Select-String "gh pr" -Path:\\\\host.invalid\\zqxlisted', 'PowerShell');
});

test('R405: the calls that ordinary work sends are freed', () => {
  const w = world();
  w.list('zqxlisted');
  for (const command of ['rg "git commit zqxlisted" docs', 'grep -rn "git commit zqxlisted" .', "grep -rniE 'gh pr|zqxlisted' src", "rg -n -g '*.md' 'gh pr' zqxlisted", 'git log --oneline -5 -- commit zqxlisted',
    'git log --grep commit zqxlisted', 'git grep -n commit zqxlisted', 'git show --stat HEAD -- commit zqxlisted', 'git diff --stat -- commit zqxlisted', "grep -c 'gh pr$' zqxlisted",
    'grep -rn --include=*.md -A 3 "gh pr" zqxlisted', 'rg --type js --max-count=2 -C2 "gh pr" zqxlisted', 'grep -rn -- "--filter gh pr" zqxlisted', 'grep -rn "gh pr" /c/Users/x/zqx-lab zqxlisted',
    "rg 'gh pr' 'C:\\zqxlisted\\docs'"]) {
    none(w.shell(command));
    assert.equal(w.shell(`${command} ; date`).decision, 'deny', command); // the check reads it once it is more than one call
  }
});
