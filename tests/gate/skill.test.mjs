// The gate plugin's structure and its contract with the scripts: what the host and the scripts read from its files. No
// case here asserts how a sentence of the skill is worded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KINDS } from '../../plugins/gate/scripts/next.mjs';
import { ACTIONS } from '../../plugins/gate/scripts/resume.mjs';

const REPO = new URL('../../', import.meta.url);
const GATE = new URL('plugins/gate/', REPO);
const SKILL_DIR = new URL('skills/gate/', GATE);
const SCRIPTS = fileURLToPath(new URL('scripts/', GATE));
const FIXTURES = fileURLToPath(new URL('./fixture/', import.meta.url));
const read = (rel) => readFileSync(new URL(rel, SKILL_DIR), 'utf8').replace(/\r/g, '');
const SKILL = read('SKILL.md');
const README = readFileSync(new URL('README.md', GATE), 'utf8').replace(/\r/g, '');

const KINDS_FILE = 'steps/2-fix.md';
const RULES_FILE = 'steps/3-next.md';
const COMMAND_FILE = 'steps/1-pass.md';
const SKILL_FILES = [
  'SKILL.md', 'record.md', 'report.md',
  'steps/0-preflight.md', 'steps/1-pass.md', 'steps/2-fix.md', 'steps/3-next.md', 'steps/4-publish.md',
];

const filesUnder = (dir, rel = '') => readdirSync(new URL(rel, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? filesUnder(dir, `${rel}${e.name}/`) : [`${rel}${e.name}`]));

const frontmatter = (text) => {
  const lines = text.split('\n');
  const end = lines.indexOf('---', 1);
  assert.equal(lines[0], '---');
  assert.ok(end > 0, 'no closing frontmatter line');
  return lines.slice(1, end);
};

// The lines of each fenced block, with the fence's info string kept apart.
const fences = (text) => {
  const blocks = [];
  let open = null;
  for (const line of text.split('\n')) {
    const m = /^\s*```(.*)$/.exec(line);
    if (!m) { if (open) open.lines.push(line); continue; }
    if (open) { blocks.push(open); open = null; } else open = { info: m[1], lines: [] };
  }
  return blocks;
};
const jsonBlock = (text) => fences(text).find((b) => b.info === 'json');

// Everything a file shows as code: each fenced line and each backticked span.
const shown = (text) => [...fences(text).flatMap((b) => b.lines), ...[...text.matchAll(/`([^`\n]+)`/g)].map((m) => m[1])];

// The lines of a section, from its `## ` heading to the next one.
const section = (text, heading) => {
  const lines = text.split('\n');
  const start = lines.indexOf(`## ${heading}`);
  assert.notEqual(start, -1, `no ## ${heading}`);
  const end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  return lines.slice(start + 1, end < 0 ? lines.length : end);
};

// The backticked word that opens each list item of a text.
const itemWords = (text) => [...text.matchAll(/^\s*- `([a-z-]+)`:/gm)].map((m) => m[1]);

const sha = (url) => createHash('sha256').update(readFileSync(url)).digest('hex');

// A repository whose main holds one file and whose branch feature adds another: its root, the environment git runs in
// there, and the commit the branch starts from.
function repo(dir) {
  const config = join(dir, 'empty-gitconfig');
  writeFileSync(config, '');
  const root = join(dir, 'repo');
  mkdirSync(root);
  const env = { ...process.env };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[key];
  Object.assign(env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: config });
  const git = (...args) => {
    const r = spawnSync('git', ['-c', 'core.autocrlf=false', '-c', 'user.name=gate', '-c', 'user.email=gate@example.com', ...args], { cwd: root, env, encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${args.join(' ')}\n${r.stderr}`);
    return r.stdout.trim();
  };
  git('init', '--quiet', '--initial-branch=main');
  writeFileSync(join(root, 'base.txt'), 'line\n');
  git('add', '--all');
  git('commit', '--quiet', '--message', 'base');
  const mergeBase = git('rev-parse', 'HEAD');
  git('checkout', '--quiet', '-b', 'feature');
  writeFileSync(join(root, 'a.txt'), 'line\nline\nline\n');
  git('add', '--all');
  git('commit', '--quiet', '--message', 'head');
  return { root, env, mergeBase };
}

test('R288: the frontmatter names the skill gate, names the four phrases with no angle bracket, and sets no key but name and description', () => {
  const lines = frontmatter(SKILL);
  assert.deepEqual(lines.map((l) => l.slice(0, l.indexOf(':'))), ['name', 'description']);
  assert.ok(lines.includes('name: gate'));
  const description = lines.find((l) => l.startsWith('description:'));
  for (const phrase of ['reimagine gate', 'gate this branch', 'gate PR', 'gate the manifest']) {
    assert.ok(description.includes(phrase), `description lacks ${phrase}`);
  }
  assert.ok(!description.includes('<') && !description.includes('>'), 'the host shows < and > in a description escaped');
});

test('the plugin ships its manifest, LICENSE, README, five scripts, the skill and its seven files, and nothing else', () => {
  assert.deepEqual(filesUnder(GATE).sort(), [
    '.claude-plugin/plugin.json',
    'LICENSE',
    'README.md',
    'scripts/findings.mjs',
    'scripts/next.mjs',
    'scripts/numstat.mjs',
    'scripts/resume.mjs',
    'scripts/split.mjs',
    'skills/gate/SKILL.md',
    'skills/gate/record.md',
    'skills/gate/report.md',
    'skills/gate/steps/0-preflight.md',
    'skills/gate/steps/1-pass.md',
    'skills/gate/steps/2-fix.md',
    'skills/gate/steps/3-next.md',
    'skills/gate/steps/4-publish.md',
  ]);
});

test('R219: ## Supporting files names every file of the skill and every script among its backticked spans, and each exists', () => {
  const spans = [...section(SKILL, 'Supporting files').join('\n').matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  const files = [
    ...SKILL_FILES.filter((rel) => rel !== 'SKILL.md').map((rel) => [rel, SKILL_DIR]),
    ...['findings', 'next', 'numstat', 'resume', 'split'].map((name) => [`scripts/${name}.mjs`, GATE]),
  ];
  for (const [name, base] of files) {
    assert.ok(spans.includes(name), `## Supporting files does not name ${name}`);
    assert.ok(existsSync(new URL(name, base)), `${name} is missing`);
  }
});

test('no file of the skill names a plugin variable, which this host fills in for no session', () => {
  assert.deepEqual(filesUnder(SKILL_DIR).sort(), [...SKILL_FILES].sort());
  for (const rel of SKILL_FILES) {
    const text = read(rel);
    assert.ok(!text.includes('CLAUDE_PLUGIN'), `${rel} holds CLAUDE_PLUGIN`);
    assert.ok(!text.includes('${'), `${rel} holds a dollar sign and an opening brace`);
  }
});

test('the files copied from the export are the export\'s, byte for byte', () => {
  const pins = [
  ['plugins/gate/scripts/findings.mjs', 'fda524ae3ebc610b5c6807258964d092fdda2a23aa7b42e0484e0597620c71f0'],
  ['plugins/gate/scripts/next.mjs', 'c289cb3a09a7b4b6a0d50f075e21c4277b5cc8dfdef6bd92a35e9b110dc3521d'],
  ['plugins/gate/scripts/resume.mjs', '160a10c0296704eb30840e3d5e45bdf1d367631fab84fc0eb15c9f951ec2b1f7'],
  ['plugins/gate/scripts/split.mjs', '9bcad8c4d7898f9a57dec9f51acc66bea8508c4be176dac6afa13d90208f4ce0'],
  ['tests/gate/findings.test.mjs', '3cebec6783a36c158ebc7b5db9af1eeb0af04a782c80a1b61602e8b12d2ca431'],
  ['tests/gate/next.test.mjs', '4c2dd170a9416059c3a87250f733349671e5dda6cf4b42508b6585c53819cef9'],
  ['tests/gate/resume.test.mjs', '817353e009a458c8af1a3303d21aaebacbe5a8cf024048c9b2ff76d70cec3f80'],
  ['tests/gate/split.test.mjs', '6fd9aa6e5301997fcbcbc3e3ef9403e86af0c66de5c96cf98644627d6e476f3d'],
  ['tests/gate/fixture.test.mjs', 'f4e829fed92689f63e32c47aa98acfe2a0c244b43fda416f7e17721aaa53fabe'],
  ['tests/gate/paths.test.mjs', 'f936c303528003bc2097a43ff8fffad92dc1354bf9909a829634c79753e9fb3f'],
  ['tests/gate/fixture/build.mjs', 'd3e8e902f41dea93e202a6e70e0a32ceb0ab8ac00654c1760d4a1f331dafc4af'],
  ['tests/gate/fixture/finished-review.json', 'bf42e5429619dade7562210eca6c4f91ccff5981b39cb1a5c82dbd19cf89ebdb'],
  ['tests/gate/fixture/group-2.json', 'f1ee9a06cce4dee2c268080a9a4db0d6907ecd6173ac851651f1fa08c93ce932'],
  ['tests/gate/fixture/is-error.json', 'd6e9fb6aa404334523794e44e31f9ba09e19008e54f3b0216deee3cd12c78edc'],
  ['tests/gate/fixture/ledger-design.json', '1b9c5670ddb1bcb0f2aa3fe3e5eb19be0c33231b73c02c622aaec0eb60a778f5'],
  ['tests/gate/fixture/ledger-fixed.json', '6ee37c2dcd5055eb378ade8f811c64d0aa2983abc988f217ee2eef680c070d0a'],
  ['tests/gate/fixture/ledger-rejected.json', 'e2f9358225bdbd81745fa02f5dc20975797a95067c03f0463ae07d33be37af34'],
  ['tests/gate/fixture/limit-429.json', '183865ffeed8f359e3e1791b41d5772c4ece05ca5063c4eb33c2e887fd15e7f4'],
  ['tests/gate/fixture/limit-message.json', '86bfb038dd5d07bd4b1d186282d641317d1534510dfebd21ad9ab1fb8b50708a'],
  ['tests/gate/fixture/README.md', 'ca588e36af3cc85913488892e7ec734cfdeca90391bcd1f325875bec0dc1c83a'],
  ['tests/gate/fixture/review-with-rate-limit.json', '2b3a7415c517638199fcd2ee65c22736f0baabd6b48358d16f14006ec5c7e3bc'],
  ['tests/gate/fixture/spike1b.json', 'cb7ada39d008057cc4996bb2a9703a68b63474fb156d5a05ef121651752d3e1e'],
  ['tests/gate/fixture/spike3.json', '1635669b0e2f8c936a665f6bd5045af519ca3f93bd4e3e11008e56722b558682'],
  ['tests/gate/fixture/spike4.json', 'b7e8a54962cae3b68fe55d0c04c4dbc1ce95d2330ea7b47acad88470545f18a9'],
  ['tests/gate/fixture/spike4b.json', '562af5bf409d5258e84b5586676b070dd54b6760fae4578a0a8dab18b115e433'],
  ['tests/gate/fixture/spike4d.json', '404898c988a5925ee60a518d0946c817f79db1cd21cfbbe4bc27970ace1e6b3b'],
  ['tests/gate/fixture/standin.md', '62b829c7ad42d11e02a06892afaa81e57e8d144d1e5e699347a15eacf6cbfea2'],
  ['tests/gate/fixture/standin-schema.md', 'e866b6f7abe6ee1fef34c4abdccb251571feb990be9c6c446c975a08594d3d2e'],
  ];
  assert.equal(pins.length, 28);
  for (const [path, hash] of pins) assert.equal(sha(new URL(path, REPO)), hash, path);
});

test('the plugin\'s LICENSE is the root LICENSE, byte for byte', () => {
  const plugin = readFileSync(new URL('LICENSE', GATE));
  const root = readFileSync(new URL('LICENSE', REPO));
  assert.ok(plugin.equals(root));
});

test('R313: the configuration block is the same in SKILL.md and the README and holds the defaults', () => {
  const skill = jsonBlock(SKILL);
  const readme = jsonBlock(README);
  assert.notEqual(skill, undefined, 'SKILL.md has no json block');
  assert.notEqual(readme, undefined, 'README.md has no json block');
  assert.equal(skill.lines.join('\n'), readme.lines.join('\n'));
  assert.deepEqual(JSON.parse(skill.lines.join('\n')), {
    gate: { split: 1500, parallel: 3, 'max-passes': 4, budget: 120, 'ask-push': true, timeouts: { subagent: 20, review: 30, check: 15 } },
  });
});

test('R318: every script command the skill shows runs and exits 0, and the scripts the steps show are four of the five', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'gate-skill-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const { root, env, mergeBase } = repo(dir);
  const record = join(dir, 'record');
  mkdirSync(record);
  copyFileSync(join(FIXTURES, 'standin.md'), join(record, 'review-1.md'));
  writeFileSync(join(record, 'findings.json'), '{"findings": {}}\n');
  const pass = { n: 1, run: 1, level: 'xhigh', status: 'running', findings: { 'src/a.mjs|s': { bucket: 'fix', reason: 'r' } }, changes: ['inside-diff'], checks: [] };
  writeFileSync(join(record, 'passes.json'), JSON.stringify({ passes: [pass] }));
  // What stands in for each argument the skill shows; an argument that is not here fails the case.
  const values = {
    '<n>': '1',
    '<split>': '1500',
    '--check': '--check',
    '<record>/findings.json': join(record, 'findings.json'),
    '<output>...': join(record, 'review-1.md'),
    '<absolute passes.json>': join(record, 'passes.json'),
    '<max-passes>': '4',
    '<minutes left>': '90',
    '<minutes a pass needs>': '50',
    '<now>': '2026-10-25T09:30:00Z',
    '<head>': 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    '<tip>': 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    '<remote head>': 'none',
    '<merge-base>': mergeBase,
    '<mode>': 'fix',
    '<root>': root,
  };
  const ran = new Set();
  for (const rel of SKILL_FILES) {
    for (const span of shown(read(rel))) {
      const m = /\bnode "<scripts>\/([a-z-]+\.mjs)"(.*)$/.exec(span);
      if (!m) continue;
      const args = (m[2].match(/(?:<[^>]*>|[^\s<])+/g) ?? []).map((arg) => {
        assert.ok(Object.hasOwn(values, arg), `${rel}: no value for the argument ${arg} of ${m[1]}`);
        return values[arg];
      });
      const r = spawnSync(process.execPath, [join(SCRIPTS, m[1]), ...args], { input: '', encoding: 'utf8', env });
      assert.equal(r.status, 0, `${rel}: ${span} exits ${r.status}: ${r.stderr}`);
      ran.add(m[1]);
    }
  }
  assert.deepEqual([...ran].sort(), ['findings.mjs', 'next.mjs', 'numstat.mjs', 'resume.mjs']);
});

test('R301: the change kinds a fix round records are the kinds next.mjs accepts', () => {
  const kinds = ['docs-only', 'exported-signature', 'inside-diff', 'outside-diff', 'schema-or-migration'];
  assert.deepEqual([...KINDS].sort(), kinds);
  assert.deepEqual(itemWords(read(KINDS_FILE)).sort(), kinds);
});

test('R301: the rules the skill lists are the rules next.mjs returns', () => {
  const rules = ['docs-only', 'fix-of-fix', 'nothing-to-fix', 'otherwise', 'wide-fix'];
  const source = readFileSync(join(SCRIPTS, 'next.mjs'), 'utf8');
  const returned = [...new Set([...source.matchAll(/(?:rule: |stop\()'([a-z-]+)'/g)].map((m) => m[1]))];
  assert.deepEqual(returned.sort(), rules);
  assert.deepEqual(itemWords(section(read(RULES_FILE), 'Decide').join('\n')).sort(), rules);
});

test('R312: the actions Resume lists are the actions resume.mjs returns', () => {
  const actions = ['blocked', 'continue', 'decide', 'end', 'new-sequence', 'repeat'];
  assert.deepEqual([...ACTIONS].sort(), actions);
  assert.deepEqual(itemWords(section(read(RULES_FILE), 'Resume').join('\n')).sort(), actions);
});

test('R310: the passes.json that record.md shows is a record next.mjs reads, with the next the script gives it', (t) => {
  const sample = jsonBlock(read('record.md'));
  assert.notEqual(sample, undefined, 'record.md has no json block');
  const text = sample.lines.join('\n');
  const dir = mkdtempSync(join(tmpdir(), 'gate-record-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(join(dir, 'passes.json'), text);
  const r = spawnSync(process.execPath, [join(SCRIPTS, 'next.mjs'), join(dir, 'passes.json'), '4', '90', '50'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout), { level: 'high', rule: 'otherwise' });
  assert.deepEqual(JSON.parse(text).passes[0].next, { level: 'high', rule: 'otherwise' });
});

test('R310: the pass entry a pass starts with has the keys of the pass record.md shows', () => {
  const keys = ['n', 'run', 'level', 'status', 'started', 'ended', 'reviewed', 'reviews', 'findings', 'changes', 'files', 'commit', 'head', 'checks', 'next'];
  const started = fences(read(COMMAND_FILE)).map((b) => b.lines.join('\n')).find((x) => x.startsWith('{"n": <n>'));
  assert.notEqual(started, undefined, `${COMMAND_FILE} has no fenced pass entry`);
  assert.deepEqual([...started.matchAll(/"([a-z_]+)":/g)].map((m) => m[1]), keys);
  assert.deepEqual(Object.keys(JSON.parse(jsonBlock(read('record.md')).lines.join('\n')).passes[0]), keys);
});

test('R315: the step that ends a run shows the gate key the manifest gets', () => {
  assert.ok(read('steps/4-publish.md').includes('{"verdict": "<state>", "passes": <n>, "record": "<absolute path of passes.json>"}'));
});

test('R353: every checkout of a branch and fast-forward preflight shows refuses to overwrite an ignored file', () => {
  const spans = shown(read('steps/0-preflight.md')).filter((s) => /\bgit checkout (?!--\s)/.test(s) || /\bgit merge --ff-only\b/.test(s));
  assert.ok(spans.length >= 3, 'the scan does not see the checkouts and the fast-forward');
  for (const span of spans) assert.ok(span.includes(' --no-overwrite-ignore '), `preflight shows a command that can overwrite an ignored file: ${span}`);
});

test('R353: every path the fix round and the report give git after -- is a literal pathspec', () => {
  // git hash-object takes a file, not a pathspec.
  const spans = ['steps/2-fix.md', 'report.md'].flatMap((rel) => shown(read(rel))).filter((s) => /\bgit (?!hash-object\b)\S+( .*)? -- /.test(s));
  assert.ok(spans.length >= 6, 'the scan does not see the commands that give git a path');
  for (const span of spans) {
    const paths = span.slice(span.indexOf(' -- ') + 4);
    assert.match(paths, /^":\(literal\)<path>"(\.\.\.)?$/, `a path is not a literal pathspec: ${span}`);
  }
});
