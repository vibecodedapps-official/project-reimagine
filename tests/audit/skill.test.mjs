// The audit plugin's structure and what the host and the scripts read from its files. No case here asserts how a
// sentence of the text is worded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = new URL('../../', import.meta.url);
const AUDIT = new URL('plugins/audit/', REPO);
const read = (rel, base = AUDIT) => readFileSync(new URL(rel, base), 'utf8').replace(/\r/g, '');

const filesUnder = (dir, rel = '') => readdirSync(new URL(rel, dir), { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? filesUnder(dir, `${rel}${e.name}/`) : [`${rel}${e.name}`]));

const frontmatter = (text) => {
  const lines = text.split('\n');
  const end = lines.indexOf('---', 1);
  assert.equal(lines[0], '---');
  assert.ok(end > 0, 'no closing frontmatter line');
  return lines.slice(1, end);
};
// The top-level keys of a frontmatter, in order; an indented line or a list entry belongs to the key above it.
const keys = (lines) => lines.map((l) => /^([A-Za-z][A-Za-z0-9_-]*):/.exec(l)?.[1]).filter(Boolean);
const value = (lines, key) => lines.find((l) => l.startsWith(`${key}:`))?.slice(key.length + 1).trim();
const listUnder = (lines, key) => {
  const at = lines.findIndex((l) => l.startsWith(`${key}:`));
  const items = [];
  for (const l of lines.slice(at + 1)) {
    if (!l.startsWith('  - ')) break;
    items.push(l.slice(4));
  }
  return items;
};

// The host shows < and > in a description escaped; a quoted empty value is still empty.
const assertDescription = (text, who) => {
  const bare = (text ?? '').replace(/^(["'])(.*)\1$/, '$2').trim();
  assert.ok(bare, `${who} has an empty description`);
  assert.ok(!bare.includes('<') && !bare.includes('>'), `${who}: the host shows < and > in a description escaped`);
};

const SKILLS = ['act', 'audit', 'handoff', 'resume', 'run'];
const AGENTS = {
  adversary: ['read', 'search', 'execute', 'edit'],
  auditor: ['read', 'search', 'execute', 'edit'],
  digester: ['read', 'search', 'execute', 'edit'],
  mapper: ['read', 'search', 'execute', 'edit'],
  merger: ['read', 'search', 'edit'],
};

test('the plugin ships its manifest, LICENSE, README, five agents, sixteen scripts and five skills, and nothing else', () => {
  assert.deepEqual(filesUnder(AUDIT).sort(), [
    '.claude-plugin/plugin.json',
    'LICENSE',
    'README.md',
    'agents/adversary.md',
    'agents/auditor.md',
    'agents/digester.md',
    'agents/mapper.md',
    'agents/merger.md',
    'scripts/collisions.sh',
    'scripts/export.sh',
    'scripts/forge.sh',
    'scripts/forms.sh',
    'scripts/handoff.sh',
    'scripts/ledger.sh',
    'scripts/live.sh',
    'scripts/memory.sh',
    'scripts/readonly.sh',
    'scripts/registry.sh',
    'scripts/report.sh',
    'scripts/revert-tests.sh',
    'scripts/run-copies.sh',
    'scripts/stage.sh',
    'scripts/work-items.sh',
    'scripts/working-tree.sh',
    'skills/act/SKILL.md',
    'skills/audit/SKILL.md',
    'skills/audit/audit-evidence.md',
    'skills/audit/common.md',
    'skills/audit/fault-injection.md',
    'skills/audit/handoff.md',
    'skills/audit/live.md',
    'skills/audit/report.md',
    'skills/audit/resume.md',
    'skills/audit/second-opinion-request.md',
    'skills/audit/stages/1-orient.md',
    'skills/audit/stages/2-digest.md',
    'skills/audit/stages/3-domain.md',
    'skills/audit/stages/4-pass-one.md',
    'skills/audit/stages/5-pass-two.md',
    'skills/audit/stages/6-second-opinion.md',
    'skills/audit/stages/7-converge-split.md',
    'skills/audit/stages/7-converge.md',
    'skills/audit/stages/8-report.md',
    'skills/audit/stages/9-act.md',
    'skills/audit/work-items.md',
    'skills/handoff/SKILL.md',
    'skills/resume/SKILL.md',
    'skills/run/SKILL.md',
  ]);
});

test('each skill\'s frontmatter is name, the folder\'s name, and description, and no other key', () => {
  for (const skill of SKILLS) {
    const lines = frontmatter(read(`skills/${skill}/SKILL.md`));
    assert.deepEqual(keys(lines), ['name', 'description'], skill);
    assert.equal(value(lines, 'name'), skill);
    assertDescription(value(lines, 'description'), skill);
  }
});

test('each agent file\'s frontmatter is name, description, tools and include-custom-instructions, with its tool list', () => {
  for (const [agent, tools] of Object.entries(AGENTS)) {
    const lines = frontmatter(read(`agents/${agent}.md`));
    assert.deepEqual(keys(lines), ['name', 'description', 'tools', 'include-custom-instructions'], agent);
    assert.equal(value(lines, 'name'), agent);
    assertDescription(value(lines, 'description'), agent);
    assert.equal(value(lines, 'tools'), '', `${agent}: tools is a list`);
    assert.deepEqual(listUnder(lines, 'tools'), tools, agent);
    assert.equal(value(lines, 'include-custom-instructions'), 'true');
  }
});

test('no .md or .json file of the plugin names a plugin variable, which this host fills in for no session', () => {
  const text = filesUnder(AUDIT).filter((rel) => /\.(md|json)$/.test(rel));
  assert.ok(text.length > 20, 'the plugin\'s text files were not found');
  for (const rel of text) {
    const body = read(rel);
    assert.ok(!body.includes('CLAUDE_PLUGIN'), `${rel} holds CLAUDE_PLUGIN`);
    assert.ok(!body.includes('${'), `${rel} holds a dollar sign and an opening brace`);
  }
});

test('the plugin\'s LICENSE is the root LICENSE, byte for byte', () => {
  const plugin = readFileSync(new URL('LICENSE', AUDIT));
  const root = readFileSync(new URL('LICENSE', REPO));
  assert.ok(plugin.equals(root));
});

// The worked example of the loop's handoff file, which the audit reads: handoff.sh is the reader.
test('handoff.sh check accepts the worked example of the loop\'s handoff.md', () => {
  const lines = read('skills/run/handoff.md', new URL('plugins/loop/', REPO)).split('\n');
  const section = lines.slice(lines.indexOf('## Example'));
  const open = section.indexOf('`handoff.md`:') + 2;
  assert.ok(open > 1 && section[open] === '```', 'the example\'s fence was not found');
  const close = section.indexOf('```', open + 1);
  assert.ok(close > open, 'the example\'s closing fence was not found');
  const example = section.slice(open + 1, close);
  const dir = mkdtempSync(join(tmpdir(), 'audit-handoff-'));
  try {
    const path = join(dir, 'handoff.md').replace(/\\/g, '/');
    writeFileSync(path, `${example.join('\n')}\n`);
    const r = spawnSync('sh', ['plugins/audit/scripts/handoff.sh', 'check', path], { cwd: fileURLToPath(REPO), encoding: 'utf8' });
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
    assert.equal(r.stdout.trim(), 'handoff: ok');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('fault-injection.md is the source file, byte for byte', () => {
  const sha = createHash('sha256').update(readFileSync(new URL('skills/audit/fault-injection.md', AUDIT))).digest('hex');
  assert.equal(sha, '49e488058c2d61242ec54f37ab0ee58f3b62b255011dccf04a1d44468d52ff73');
});
