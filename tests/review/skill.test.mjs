// The review plugin's structure: what the host and the scripts read from its files. No case here asserts how a
// sentence of the skill is worded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const REVIEW = new URL('../../plugins/review/', import.meta.url);
const SKILL_DIR = new URL('skills/run/', REVIEW);
const SKILL = readFileSync(new URL('SKILL.md', SKILL_DIR), 'utf8').replace(/\r/g, '');

const filesUnder = (dir, rel = '') => readdirSync(new URL(rel, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? filesUnder(dir, `${rel}${e.name}/`) : [`${rel}${e.name}`]));

const frontmatter = (text) => {
  const lines = text.split('\n');
  const end = lines.indexOf('---', 1);
  assert.equal(lines[0], '---');
  assert.ok(end > 0, 'no closing frontmatter line');
  return lines.slice(1, end);
};

const section = (text, heading) => {
  const lines = text.split('\n');
  const start = lines.indexOf(`## ${heading}`);
  assert.notEqual(start, -1, `no ## ${heading}`);
  const end = lines.findIndex((l, i) => i > start && l.startsWith('## '));
  return lines.slice(start + 1, end < 0 ? lines.length : end);
};

const sha = (url) => createHash('sha256').update(readFileSync(url)).digest('hex');

test('the frontmatter names the skill run, names "reimagine review" in its description with no angle bracket, and sets no key the host would act on', () => {
  const lines = frontmatter(SKILL);
  assert.ok(lines.includes('name: run'));
  const description = lines.find((l) => l.startsWith('description:'));
  assert.notEqual(description, undefined);
  assert.ok(description.includes('reimagine review'));
  assert.ok(!description.includes('<') && !description.includes('>'), 'the host shows < and > in a description escaped');
  for (const key of ['allowed-tools:', 'paths:', 'user-invocable: false', 'disable-model-invocation:']) {
    assert.ok(!lines.some((l) => l.startsWith(key)), `the frontmatter holds ${key}`);
  }
});

test('the plugin ships its manifest, LICENSE, README, the skill and its three mode files, and posts.mjs, and nothing else', () => {
  assert.deepEqual(filesUnder(REVIEW).sort(), [
    '.claude-plugin/plugin.json',
    'LICENSE',
    'README.md',
    'scripts/posts.mjs',
    'skills/run/SKILL.md',
    'skills/run/first.md',
    'skills/run/follow-up.md',
    'skills/run/post.md',
  ]);
});

test('## Supporting files names first.md, follow-up.md, post.md and scripts/posts.mjs among its backticked spans, and each file exists', () => {
  const spans = [...section(SKILL, 'Supporting files').join('\n').matchAll(/`([^`]+)`/g)].map((m) => m[1]);
  const files = [['first.md', SKILL_DIR], ['follow-up.md', SKILL_DIR], ['post.md', SKILL_DIR], ['scripts/posts.mjs', REVIEW]];
  for (const [name, base] of files) {
    assert.ok(spans.includes(name), `## Supporting files does not name ${name}`);
    assert.ok(existsSync(new URL(name, base)), `${name} is missing`);
  }
});

test('no file of the skill names a plugin variable, which this host fills in for no session', () => {
  for (const name of ['SKILL.md', 'first.md', 'follow-up.md', 'post.md']) {
    const text = readFileSync(new URL(name, SKILL_DIR), 'utf8');
    assert.ok(!text.includes('CLAUDE_PLUGIN'), `${name} holds CLAUDE_PLUGIN`);
    assert.ok(!text.includes('${'), `${name} holds a dollar sign and an opening brace`);
  }
});

test('posts.mjs and its test are the source files, byte for byte', () => {
  assert.equal(sha(new URL('scripts/posts.mjs', REVIEW)), 'e455b43bb93fb9f4d2120f940eb69af640e4f41f0a40e2b22e9cf7703119c8af');
  assert.equal(sha(new URL('posts.test.mjs', import.meta.url)), '608f9d8a1ac650cca3ced8062d30942ff237c412fe4d434ea30b2b0f469d6fc3');
});

test('follow-up.md is the source file, byte for byte', () => {
  assert.equal(sha(new URL('skills/run/follow-up.md', REVIEW)), '6a619ee1cf2f2d02e3bb9605549fb53b3ed057e333cbde98b0bd747b2e2f243a');
});

test('the plugin\'s LICENSE is the root LICENSE, byte for byte', () => {
  const plugin = readFileSync(new URL('LICENSE', REVIEW));
  const root = readFileSync(new URL('../../LICENSE', import.meta.url));
  assert.ok(plugin.equals(root));
});
