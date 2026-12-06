// The loop plugin's structure and what the host reads from its files. No case here asserts how a sentence of the skill is
// worded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const REPO = new URL('../../', import.meta.url);
const LOOP = new URL('plugins/loop/', REPO);
const SKILL_DIR = new URL('skills/run/', LOOP);
const read = (rel) => readFileSync(new URL(rel, SKILL_DIR), 'utf8').replace(/\r/g, '');

const filesUnder = (dir, rel = '') => readdirSync(new URL(rel, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? filesUnder(dir, `${rel}${e.name}/`) : [`${rel}${e.name}`]));

const frontmatter = (text) => {
  const lines = text.split('\n');
  const end = lines.indexOf('---', 1);
  assert.equal(lines[0], '---');
  assert.ok(end > 0, 'no closing frontmatter line');
  return lines.slice(1, end);
};

test('the plugin ships its manifest, LICENSE, README, the skill and its fourteen files, and nothing else', () => {
  assert.deepEqual(filesUnder(LOOP).sort(), [
    '.claude-plugin/plugin.json',
    'LICENSE',
    'README.md',
    'skills/run/SKILL.md',
    'skills/run/ci-watch.md',
    'skills/run/handoff.md',
    'skills/run/multi-repo.md',
    'skills/run/pr-body.md',
    'skills/run/record.md',
    'skills/run/report.md',
    'skills/run/risk.md',
    'skills/run/steps/0-preflight.md',
    'skills/run/steps/1-plan.md',
    'skills/run/steps/4-build.md',
    'skills/run/steps/7-publish.md',
    'skills/run/tickets.md',
    'skills/run/worktree.md',
  ]);
});

test('the frontmatter is the name run and the source\'s description line, and no other key', () => {
  assert.deepEqual(frontmatter(read('SKILL.md')), [
    'name: run',
    `description: 'Plan, build, review and publish a bundle of tickets as one reviewed pull request per repository, resuming on the same branch when run again. Use when the user says "reimagine loop", or "run the loop" with ticket ids, issue or pull request references, a file, or a description of the work to ship.'`,
  ]);
});

test('the plugin\'s LICENSE is the root LICENSE, byte for byte', () => {
  const plugin = readFileSync(new URL('LICENSE', LOOP));
  const root = readFileSync(new URL('LICENSE', REPO));
  assert.ok(plugin.equals(root));
});

test('no file of the skill names a plugin variable, which this host fills in for no session', () => {
  for (const rel of filesUnder(SKILL_DIR)) {
    const text = read(rel);
    assert.ok(!text.includes('CLAUDE_PLUGIN'), `${rel} holds CLAUDE_PLUGIN`);
    assert.ok(!text.includes('${'), `${rel} holds a dollar sign and an opening brace`);
  }
});

test('each gh pr create with a title, in the publish step, SKILL.md and report.md, ends --base <base> --draft', () => {
  for (const rel of ['steps/7-publish.md', 'SKILL.md', 'report.md']) {
    const creates = [...read(rel).matchAll(/`(gh pr create --title [^`]+)`/g)].map((m) => m[1]);
    assert.ok(creates.length > 0, `${rel} shows no gh pr create`);
    for (const create of creates) assert.ok(create.endsWith('--base <base> --draft'), `${rel} shows ${create} without --base <base> --draft`);
  }
});
