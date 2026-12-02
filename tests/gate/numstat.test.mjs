// numstat.mjs against repositories built here: its output is the grouping split.mjs makes of the numstat git writes, and its
// checks and failures exit as its header says. Needs git and node. Every expected value is a literal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { USAGE } from '../../plugins/gate/scripts/numstat.mjs';

const numstat = fileURLToPath(new URL('../../plugins/gate/scripts/numstat.mjs', import.meta.url));
const text = (n) => 'line\n'.repeat(n);

// A repository whose main holds one file and whose branch feature, checked out, adds the files of `head`, a map of path to
// text. Returns its root and the environment git runs in there.
function repo(t, head) {
  const dir = mkdtempSync(join(tmpdir(), 'gate-numstat-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const config = join(dir, 'empty-gitconfig');
  writeFileSync(config, '');
  const root = join(dir, 'repo');
  mkdirSync(root);
  const env = { ...process.env };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[key];
  Object.assign(env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: config });
  const git = (...args) => {
    const r = spawnSync('git', ['-c', 'core.autocrlf=false', '-c', 'user.name=gate', '-c', 'user.email=gate@example.com', ...args], { cwd: root, env });
    assert.equal(r.status, 0, `git ${args.join(' ')}\n${r.stderr}`);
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
  return { root, env };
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

test('the output is, byte for byte, one JSON line with its newline', (t) => {
  const { root, env } = repo(t, { 'big/x.js': text(30), 'docs/café.md': text(1), 'notes/my notes.md': text(1) });
  const r = run([root, 'main', '20'], env);
  assert.equal(r.stderr.toString(), '');
  assert.equal(r.status, 0);
  const expected = '{"lines":32,"groups":[{"slug":"big","paths":["big"],"files":1,"lines":30},{"slug":"small","paths":["docs/café.md","notes/my notes.md"],"files":2,"lines":2}]}\n';
  assert.deepEqual(r.stdout, Buffer.from(expected, 'utf8'));
});

test('a git variable that redirects a command to another repository does not reach the repositories built here', (t) => {
  const outer = mkdtempSync(join(tmpdir(), 'gate-outer-'));
  t.after(() => rmSync(outer, { recursive: true, force: true }));
  const config = join(outer, 'empty-gitconfig');
  writeFileSync(config, '');
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: config };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[key];
  const outerRoot = join(outer, 'outer');
  const init = spawnSync('git', ['init', '--quiet', '--initial-branch=main', outerRoot], { env });
  assert.equal(init.status, 0, init.stderr.toString());
  const before = process.env.GIT_DIR;
  process.env.GIT_DIR = join(outerRoot, '.git');
  try {
    repo(t, { 'a.txt': text(3) });
  } finally {
    if (before === undefined) delete process.env.GIT_DIR;
    else process.env.GIT_DIR = before;
  }
  const refs = spawnSync('git', ['-C', outerRoot, 'for-each-ref'], { env });
  assert.equal(refs.status, 0, refs.stderr.toString());
  assert.equal(refs.stdout.toString(), '');
  assert.equal(spawnSync('git', ['-C', outerRoot, 'rev-parse', '--verify', '--quiet', 'HEAD'], { env }).status, 1);
});

test('a wrong argument count or a bad split exits 2 with the usage line', () => {
  assert.equal(USAGE, 'usage: node numstat.mjs <root> <merge-base> <split>');
  const bad = [[], ['/no/such/folder'], ['/no/such/folder', 'main'], ['/no/such/folder', 'main', '20', 'extra'], ...['0', '01', '-1', '1.5', 'x', '', '9007199254740993'].map((split) => ['/no/such/folder', 'main', split]), ...['', '-x', '--output=x'].map((mergeBase) => ['/no/such/folder', mergeBase, '20'])];
  for (const args of bad) {
    const r = run(args);
    assert.equal(r.status, 2, JSON.stringify(args));
    assert.equal(r.stderr.toString(), 'usage: node numstat.mjs <root> <merge-base> <split>\n', JSON.stringify(args));
    assert.equal(r.stdout.length, 0, JSON.stringify(args));
  }
});

test('an empty merge-base or one that starts with a dash exits 2 and runs no git', (t) => {
  const { root, env } = repo(t, { 'a.txt': text(3) });
  for (const mergeBase of ['', '--output=x', '-x']) {
    const r = run([root, mergeBase, '20'], env);
    assert.equal(r.status, 2, JSON.stringify(mergeBase));
    assert.equal(r.stderr.toString(), 'usage: node numstat.mjs <root> <merge-base> <split>\n', JSON.stringify(mergeBase));
    assert.equal(r.stdout.length, 0, JSON.stringify(mergeBase));
  }
  assert.equal(existsSync(join(root, 'x...HEAD')), false);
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
