// tools/resync.mjs against a made-up source of two commits and a made-up port.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classify, imports, main, missingExports, movePins } from '../../tools/resync.mjs';

// The tool reads its port from its own location, so a copy of it runs inside the made-up port.
const cli = (port, ...args) => {
  mkdirSync(join(port, 'tools'), { recursive: true });
  copyFileSync(fileURLToPath(new URL('../../tools/resync.mjs', import.meta.url)), join(port, 'tools/resync.mjs'));
  const r = spawnSync(process.execPath, [join(port, 'tools/resync.mjs'), ...args], { encoding: 'utf8' });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
};

const put = (root, files) => { for (const [p, text] of Object.entries(files)) { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), text); } };

// A source with a first commit and a second one that changes four files, and a port that holds the first commit's a.mjs
// and b.mjs unchanged, an edited c.md and no d.md, and a test file that pins a.mjs by the sha256 of its first bytes.
// first, second and ported add files to the first commit, the second commit and the port; remove deletes files in the second commit.
function setup(t, secondA = "import { x } from './b.mjs';\nexport const a = 2;\n", { first: more = {}, second = {}, ported = {}, remove = [] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'resync-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const source = join(dir, 'source'), port = join(dir, 'port');
  mkdirSync(source);
  const env = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: join(dir, 'none') };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[key];
  const git = (...args) => { const r = spawnSync('git', ['-C', source, '-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'core.autocrlf=false', ...args], { env, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  git('init', '-q');
  const first = { 'plugins/p/scripts/a.mjs': "import { x } from './b.mjs';\nexport const a = 1;\n", 'plugins/p/scripts/b.mjs': 'export const x = 1;\n', 'plugins/p/c.md': 'one\n', 'plugins/p/d.md': 'one\n', 'docs/e.md': 'one\n' };
  put(source, { ...first, ...more }); git('add', '-A'); git('commit', '-q', '-m', 'first');
  const oldRev = git('rev-parse', 'HEAD');
  put(source, { 'plugins/p/scripts/a.mjs': secondA, 'plugins/p/c.md': 'two\n', 'plugins/p/d.md': 'two\n', 'docs/e.md': 'two\n', ...second });
  for (const p of remove) rmSync(join(source, p));
  git('add', '-A'); git('commit', '-q', '-m', 'second');
  put(port, { 'plugins/p/scripts/a.mjs': first['plugins/p/scripts/a.mjs'].replace(/\n/g, '\r\n'), 'plugins/p/scripts/b.mjs': first['plugins/p/scripts/b.mjs'], 'plugins/p/c.md': 'the port\'s one\n',
    'tests/p/pin.test.mjs': "['plugins/p/scripts/a.mjs', '6c2d6c206cbf1e19e0b15e83d5e1df8724e2afe4279ac4bf95ac09701d5ec898']\n", ...ported });
  return { source, port, oldRev, newRev: git('rev-parse', 'HEAD'), git };
}

test('a file equal to the source at the old commit is a copy, whatever its line ends; a differing one is edited; a missing one is absent; a path outside plugins and tests is not listed', (t) => {
  const { source, port, oldRev, newRev } = setup(t);
  assert.deepEqual(classify(source, oldRev, newRev, port).map((e) => [e.path, e.kind]),
    [['plugins/p/c.md', 'edited'], ['plugins/p/d.md', 'absent'], ['plugins/p/scripts/a.mjs', 'copy']]);
});

test('--apply writes the copy as the source\'s new bytes, moves its pin in the test file and leaves an edited file as it was', (t) => {
  const { source, port, oldRev, newRev } = setup(t);
  assert.equal(main([source, oldRev, newRev, '--apply'], port), 0);
  assert.equal(readFileSync(join(port, 'plugins/p/scripts/a.mjs'), 'utf8'), "import { x } from './b.mjs';\nexport const a = 2;\n");
  assert.equal(readFileSync(join(port, 'plugins/p/c.md'), 'utf8'), 'the port\'s one\n');
  // sha256 of a.mjs as the second commit has it
  assert.equal(readFileSync(join(port, 'tests/p/pin.test.mjs'), 'utf8'), "['plugins/p/scripts/a.mjs', '912f28e7d3c695a1eb356edc56e4a09fdeb9e92eb1cf58ebcd4625270ff5fecf']\n");
});

// sha256 of "one\n" is 2c8b08da5ce60398e1f19af0e5dccc744df274b826abe585eaba68c525434806
const removal = { first: { 'plugins/p/f.md': 'one\n' }, remove: ['plugins/p/f.md'],
  ported: { 'plugins/p/f.md': 'one\n', 'tests/p/old.test.mjs': "['plugins/p/f.md', '2c8b08da5ce60398e1f19af0e5dccc744df274b826abe585eaba68c525434806']\n" } };

test('a file the source removed is a copy with no new bytes; --apply deletes the port\'s file and names the test file that still pins it', (t) => {
  const { source, port, oldRev, newRev } = setup(t, undefined, removal);
  const listing = ['copy\tplugins/p/f.md (removed in the source)', 'copy\tplugins/p/scripts/a.mjs', 'edited\tplugins/p/c.md', 'absent\tplugins/p/d.md'];
  const listed = cli(port, source, oldRev, newRev);
  assert.deepEqual(listed, { status: 0, stdout: listing.join('\n') + '\n', stderr: '' });
  assert.equal(existsSync(join(port, 'plugins/p/f.md')), true);
  const applied = cli(port, source, oldRev, newRev, '--apply');
  assert.deepEqual(applied, { status: 0, stdout: [...listing, 'stale pin\tplugins/p/f.md\ttests/p/old.test.mjs'].join('\n') + '\n', stderr: '' });
  assert.equal(existsSync(join(port, 'plugins/p/f.md')), false);
});

test('a file the source removed and the port edited is listed as edited and removed, and --apply leaves it as it was', (t) => {
  const { source, port, oldRev, newRev } = setup(t, undefined, { first: { 'plugins/p/g.md': 'one\n' }, remove: ['plugins/p/g.md'], ported: { 'plugins/p/g.md': 'the port\'s one\n' } });
  const listing = ['copy\tplugins/p/scripts/a.mjs', 'edited\tplugins/p/c.md', 'edited\tplugins/p/g.md (removed in the source)', 'absent\tplugins/p/d.md'].join('\n') + '\n';
  assert.deepEqual(cli(port, source, oldRev, newRev), { status: 0, stdout: listing, stderr: '' });
  assert.deepEqual(cli(port, source, oldRev, newRev, '--apply'), { status: 0, stdout: listing, stderr: '' });
  assert.equal(readFileSync(join(port, 'plugins/p/g.md'), 'utf8'), 'the port\'s one\n');
});

test('a blob the source cannot read is an error, not a removal', (t) => {
  const { source, port, oldRev, newRev, git } = setup(t);
  const oid = git('rev-parse', `${newRev}:plugins/p/scripts/a.mjs`);
  rmSync(join(source, '.git', 'objects', oid.slice(0, 2), oid.slice(2)), { force: true });
  assert.throws(() => classify(source, oldRev, newRev, port), /cat-file/);
});

test('an argument other than three positionals and --apply returns 2 and writes nothing', (t) => {
  const { source, port, oldRev, newRev } = setup(t);
  const usage = 'usage: node tools/resync.mjs <source repository> <old commit> <new commit> [--apply]\n';
  for (const argv of [[source, oldRev, newRev, '--aply'], [source, oldRev, newRev, '--apply', '-apply'], [source, oldRev, '--aply'], [source, oldRev, '--apply']]) assert.deepEqual(cli(port, ...argv), { status: 2, stdout: '', stderr: usage });
  assert.equal(readFileSync(join(port, 'plugins/p/scripts/a.mjs'), 'utf8'), "import { x } from './b.mjs';\r\nexport const a = 1;\r\n");
});

test('a change to a path the port keeps elsewhere is edited at the port\'s path', (t) => {
  const { source, port, oldRev, newRev } = setup(t, undefined, { first: { 'plugins/rules/output-styles/concise-plain.md': 'one\n' }, second: { 'plugins/rules/output-styles/concise-plain.md': 'two\n' }, ported: { 'plugins/rules/rules/style.md': 'one\n' } });
  assert.deepEqual(classify(source, oldRev, newRev, port).map((e) => [e.path, e.at, e.kind]), [
    ['plugins/p/c.md', 'plugins/p/c.md', 'edited'], ['plugins/p/d.md', 'plugins/p/d.md', 'absent'],
    ['plugins/p/scripts/a.mjs', 'plugins/p/scripts/a.mjs', 'copy'], ['plugins/rules/output-styles/concise-plain.md', 'plugins/rules/rules/style.md', 'edited']]);
});

test('a copy that imports a name the port\'s module does not export stops the run with exit 1 and nothing written', (t) => {
  const { source, port, oldRev, newRev } = setup(t, "import { x, y } from './b.mjs';\nexport const a = 2;\n");
  assert.equal(main([source, oldRev, newRev, '--apply'], port), 1);
  assert.equal(readFileSync(join(port, 'plugins/p/scripts/a.mjs'), 'utf8'), "import { x } from './b.mjs';\r\nexport const a = 1;\r\n");
});

test('imports gives each named import of a sibling module with the module\'s path, and none of a node module', () => {
  assert.deepEqual(imports("import { join } from 'node:path';\nimport { a, b as c } from './m.mjs';\n", 'plugins/p/scripts/s.mjs'),
    [['plugins/p/scripts/m.mjs', 'a'], ['plugins/p/scripts/m.mjs', 'b']]);
});

test('missingExports names an import of a module that is not there', () => {
  const copies = [{ at: 'x/s.mjs', after: Buffer.from("import { a } from './m.mjs';\n") }];
  assert.deepEqual(missingExports(copies, () => null), ['x/s.mjs imports a from x/m.mjs']);
  assert.deepEqual(missingExports(copies, () => 'export function a() {}\n'), []);
});

test('movePins replaces the sha256 of a copy\'s old bytes by that of its new bytes and names the copy', () => {
  // sha256 of "one\n" and of "two\n"
  const one = '2c8b08da5ce60398e1f19af0e5dccc744df274b826abe585eaba68c525434806', two = '27dd8ed44a83ff94d557f9fd0412ed5a8cbca69ea04922d88c01184a07300a5a';
  const copies = [{ at: 'x/f.md', before: Buffer.from('one\n'), after: Buffer.from('two\n') }];
  assert.deepEqual(movePins(`['x/f.md', '${one}'], ['x/g.md', 'abc']`, copies), { text: `['x/f.md', '${two}'], ['x/g.md', 'abc']`, moved: ['x/f.md'] });
});
