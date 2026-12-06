// What the host and the state script's caller read of the plugin: the manifest, the skill's frontmatter, the stage
// skills the script names, and that the script holds no call that writes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);
const plugins = (path) => readFileSync(new URL('plugins/' + path, ROOT), 'utf8').replace(/\r/g, '');
const read = (path) => plugins('reimagine/' + path);
const SKILL = read('skills/reimagine/SKILL.md');
const header = (text) => text.match(/^---\n([\s\S]*?)\n---\n/)[1].split('\n');
const frontmatter = header(SKILL);

test('R421: the manifest names the plugin reimagine and declares no dependency, hook or agent', () => {
  const manifest = JSON.parse(read('.claude-plugin/plugin.json'));
  assert.equal(manifest.name, 'reimagine');
  assert.deepEqual(Object.keys(manifest), ['name', 'version', 'description', 'author', 'repository', 'license']);
});

test('R421, R422: the skill is named reimagine, starts only when typed, and its description names no trigger phrase', () => {
  assert.ok(frontmatter.includes('name: reimagine'));
  assert.ok(frontmatter.includes('disable-model-invocation: true'));
  const description = frontmatter.find((line) => line.startsWith('description:'));
  assert.ok(!description.includes('"'), 'the description quotes a phrase');
  assert.ok(!/use when/i.test(description), 'the description names when to use it');
});

test('R433: the skill pre-approves nothing: its frontmatter holds the four keys and no allowed-tools', () => {
  assert.deepEqual(frontmatter.map((line) => line.split(':')[0]), ['name', 'description', 'argument-hint', 'disable-model-invocation']);
});

test('neither the skill nor the script names a plugin variable, which this host fills in for no session', () => {
  for (const path of ['skills/reimagine/SKILL.md', 'scripts/state.mjs']) assert.ok(!/PLUGIN_(ROOT|DATA)/.test(read(path)), path);
});

test('the plugin\'s LICENSE is the root LICENSE, byte for byte', () => {
  assert.ok(readFileSync(new URL('plugins/reimagine/LICENSE', ROOT)).equals(readFileSync(new URL('LICENSE', ROOT))));
});

test('R431, R433: state.mjs imports no call that writes and starts no process but git', () => {
  const source = read('scripts/state.mjs');
  const imports = [...source.matchAll(/^import \{([^}]+)\} from '([^']+)';$/gm)].map((m) => [m[2], m[1].split(',').map((name) => name.trim())]);
  assert.deepEqual(imports, [
    ['node:child_process', ['spawnSync']],
    ['node:fs', ['existsSync', 'readFileSync', 'readdirSync']],
    ['node:os', ['homedir']],
    ['node:path', ['basename', 'dirname', 'join as joinPath']],
  ]);
  assert.deepEqual([...new Set([...source.matchAll(/spawnSync\('([^']+)'/g)].map((m) => m[1]))], ['git']);
  const verbs = [...source.matchAll(/\bgit\('([a-z-]+)'/g)].map((m) => m[1]).concat([...source.matchAll(/'-C', rootArg, '([a-z-]+)'/g)].map((m) => m[1]));
  assert.deepEqual([...new Set(verbs)].sort(), ['config', 'diff', 'merge-base', 'rev-list', 'rev-parse', 'symbolic-ref']);
});

test('R430: each skill state.mjs names is a skill of the port that a session may load by that name', () => {
  const source = read('scripts/state.mjs');
  assert.deepEqual([...new Set([...source.matchAll(/skill: '([^']+)'/g)].map((m) => m[1]))].sort(), ['audit:resume', 'audit:run', 'gate', 'loop:run']);
  // The host lists a skill named as its plugin by that name alone, and another as <plugin>:<skill>; its skill tool
  // refuses a skill that sets disable-model-invocation.
  for (const [folder, name] of [['audit/skills/resume', 'resume'], ['audit/skills/run', 'run'], ['gate/skills/gate', 'gate'], ['loop/skills/run', 'run']]) {
    const keys = header(plugins(folder + '/SKILL.md'));
    assert.ok(keys.includes('name: ' + name), folder);
    assert.ok(!keys.some((line) => line.startsWith('disable-model-invocation')), folder);
  }
  for (const typed of ['/loop:run', '/gate', '/audit:run', '/audit:resume']) assert.ok(source.includes("'" + typed + "'"), typed);
});
