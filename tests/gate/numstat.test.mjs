// numstat.mjs against repositories built here: its output is split.mjs's over the numstat git writes, and its checks and
// failures exit as its header says. Needs git and node. Every expected value is a literal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { USAGE } from '../../plugins/gate/scripts/numstat.mjs';

const numstat = fileURLToPath(new URL('../../plugins/gate/scripts/numstat.mjs', import.meta.url));
const splitScript = fileURLToPath(new URL('../../plugins/gate/scripts/split.mjs', import.meta.url));
const text = (n) => 'line\n'.repeat(n);

// A repository whose main holds one file and whose branch feature, checked out, adds the files of `head`, a map of path to
// text. Returns its root, the environment git runs in there, and git itself.
function repo(t, head) {
  const dir = mkdtempSync(join(tmpdir(), 'gate-numstat-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const config = join(dir, 'empty-gitconfig');
  writeFileSync(config, '');
  const root = join(dir, 'repo');
  mkdirSync(root);
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: config };
  const git = (...args) => {
    const r = spawnSync('git', ['-c', 'core.autocrlf=false', '-c', 'user.name=gate', '-c', 'user.email=gate@example.com', ...args], { cwd: root, env });
    assert.equal(r.status, 0, `git ${args.join(' ')}\n${r.stderr}`);
    return r.stdout;
  };
  git('init', '--quiet', '--initial-branch=main');
  writeFileSync(join(root, 'base.txt'), text(1));
  git('add', '--all');
  git('commit', '--quiet', '--message', 'base');
  git('checkout', '--quiet', '-b', 'feature');
  for (const [path, body] of Object.entries(head)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), body);
  }
  git('add', '--all');
  git('commit', '--quiet', '--message', 'head');
  return { root, env, git };
}

const run = (args, env = process.env) => spawnSync(process.execPath, [numstat, ...args], { env });

test('a change under the split is the one group all', (t) => {
  const { root, env } = repo(t, { 'a.txt': text(3) });
  const r = run([root, 'main', '20'], env);
  assert.equal(r.stderr.toString(), '');
  assert.equal(r.status, 0);
  assert.equal(r.stdout.toString(), '{"lines":3,"groups":[{"slug":"all","paths":[],"files":1,"lines":3}]}\n');
});

test('a change over the split in two folders is two groups', (t) => {
  const { root, env } = repo(t, { 'app/a.js': text(30), 'lib/b.js': text(25) });
  const r = run([root, 'main', '20'], env);
  assert.equal(r.stderr.toString(), '');
  assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout), {
    lines: 55,
    groups: [
      { slug: 'app', paths: ['app'], files: 1, lines: 30 },
      { slug: 'lib', paths: ['lib'], files: 1, lines: 25 },
    ],
  });
});

test('a path with a space and a path outside ASCII come back unquoted', (t) => {
  const { root, env } = repo(t, { 'big/x.js': text(30), 'docs/café.md': text(1), 'notes/my notes.md': text(1) });
  const r = run([root, 'main', '20'], env);
  assert.equal(r.stderr.toString(), '');
  assert.equal(r.status, 0);
  assert.deepEqual(JSON.parse(r.stdout.toString('utf8')), {
    lines: 32,
    groups: [
      { slug: 'big', paths: ['big'], files: 1, lines: 30 },
      { slug: 'small', paths: ['docs/café.md', 'notes/my notes.md'], files: 2, lines: 2 },
    ],
  });
});

test('the output is, byte for byte, what split.mjs prints for the same git output', (t) => {
  const { root, env, git } = repo(t, { 'big/x.js': text(30), 'docs/café.md': text(1), 'notes/my notes.md': text(1) });
  const piped = spawnSync(process.execPath, [splitScript, '20'], { input: git('diff', '--numstat', '-z', '--no-renames', 'main...HEAD') });
  assert.equal(piped.status, 0);
  const r = run([root, 'main', '20'], env);
  assert.equal(r.status, 0);
  assert.deepEqual(r.stdout, piped.stdout);
  assert.ok(r.stdout.length > 0);
});

test('a wrong argument count or a bad split exits 2 with the usage line', () => {
  assert.equal(USAGE, 'usage: node numstat.mjs <root> <merge-base> <split>');
  const bad = [[], ['/no/such/folder'], ['/no/such/folder', 'main'], ['/no/such/folder', 'main', '20', 'extra'], ...['0', '01', '-1', '1.5', 'x', '', '9007199254740993'].map((split) => ['/no/such/folder', 'main', split])];
  for (const args of bad) {
    const r = run(args);
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.equal(r.stderr.toString(), 'usage: node numstat.mjs <root> <merge-base> <split>\n', JSON.stringify(args));
    assert.equal(r.stdout.length, 0, JSON.stringify(args));
  }
});

test('a merge-base that names no commit exits 1 with one line from numstat', (t) => {
  const { root, env } = repo(t, { 'a.txt': text(3) });
  const r = run([root, 'no-such-commit', '20'], env);
  assert.equal(r.status, 1);
  assert.equal(r.stdout.length, 0);
  const stderr = r.stderr.toString();
  assert.ok(stderr.startsWith('numstat: git diff failed: '), stderr);
  assert.equal(stderr.split('\n').length, 2, stderr);
  assert.ok(stderr.endsWith('\n'), stderr);
});
