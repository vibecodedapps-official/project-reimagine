// The rules plugin's skills and chat block: what the host and other files read. No case asserts how a sentence is worded.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const PLUGIN = new URL('../../plugins/rules/', import.meta.url);
const SKILLS = new URL('skills/', PLUGIN);
const read = (url) => readFileSync(url, 'utf8').replace(/\r/g, '');
const skill = (name) => read(new URL(`${name}/SKILL.md`, SKILLS));
const chatBlock = () => read(new URL('chat/instructions.md', PLUGIN)).split('```')[1];
const sha = (data) => createHash('sha256').update(data).digest('hex');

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

const definitionItems = () => section(skill('handoff-prompt'), 'The definition').filter((l) => l.startsWith('- '));

test('the skills folder holds the five skills, each a folder with SKILL.md alone', () => {
  assert.deepEqual(readdirSync(SKILLS).sort(), ['document', 'draft', 'handoff-prompt', 'refactor', 'rules']);
  for (const name of ['document', 'draft', 'handoff-prompt', 'refactor', 'rules']) {
    assert.deepEqual(readdirSync(new URL(`${name}/`, SKILLS)), ['SKILL.md'], name);
  }
});

test('each skill\'s frontmatter holds the keys the host reads, no others, and a description with no angle bracket', () => {
  const expected = {
    rules: ['name: rules', 'description', 'argument-hint: "[--remove | --decline | --adopt | --options core,style]"', 'disable-model-invocation: true'],
    refactor: ['name: refactor', 'description', 'disable-model-invocation: true'],
    'handoff-prompt': ['name: handoff-prompt', 'description'],
    draft: ['name: draft', 'description'],
    document: ['name: document', 'description'],
  };
  for (const [name, keys] of Object.entries(expected)) {
    const lines = frontmatter(skill(name));
    assert.equal(lines.length, keys.length, `${name}: frontmatter lines`);
    keys.forEach((key, i) => {
      if (key === 'description') {
        assert.ok(lines[i].startsWith('description: '), `${name}: description`);
        assert.ok(lines[i].length > 'description: '.length + 20, `${name}: description is empty`);
        assert.ok(!lines[i].includes('<') && !lines[i].includes('>'), `${name}: the host shows < and > in a description escaped`);
      } else {
        assert.equal(lines[i], key, name);
      }
    });
  }
});

test('no file of the plugin\'s skills names a plugin variable, which this host fills in for no session', () => {
  const files = filesUnder(SKILLS);
  assert.equal(files.length, 5);
  for (const name of files) {
    const text = read(new URL(name, SKILLS));
    for (const needle of ['CLAUDE_PLUGIN', 'COPILOT_PLUGIN', 'PLUGIN_ROOT', 'PLUGIN_DATA', '${']) {
      assert.ok(!text.includes(needle), `${name} holds ${needle}`);
    }
  }
});

test('the skills name the files they run or read, and each exists', () => {
  assert.ok(skill('rules').includes('node "<scripts>/rules.mjs" plan'));
  assert.ok(existsSync(new URL('scripts/rules.mjs', PLUGIN)));
  assert.ok(skill('refactor').includes('`rules/core.md`'));
  assert.ok(existsSync(new URL('rules/core.md', PLUGIN)));
  assert.ok(skill('rules').includes('`chat/instructions.md`'));
  assert.ok(existsSync(new URL('chat/instructions.md', PLUGIN)));
});

test('the definition section of the handoff-prompt skill holds three items, the last two the last two items of the Code section of core.md, wrapped lines joined', () => {
  const code = [];
  for (const line of section(read(new URL('rules/core.md', PLUGIN)), 'Code')) {
    if (line.startsWith('- ')) code.push(line);
    else if (line.startsWith('  ')) code[code.length - 1] += ` ${line.trim()}`;
  }
  assert.ok(code.length > 0, 'the Code section of core.md holds no item');
  const items = definitionItems();
  assert.equal(items.length, 3);
  assert.equal(code.includes(items[0]), false);
  assert.deepEqual(items.slice(1), code.slice(-2));
});

test('the draft skill, the document skill and the fenced block of the chat block are the source\'s, byte for byte', () => {
  assert.equal(sha(readFileSync(new URL('draft/SKILL.md', SKILLS))), 'f5327f4700165487386e27b61976cc57f6eb0d7f6b70deee181db849b8dfbbbe');
  assert.equal(sha(readFileSync(new URL('document/SKILL.md', SKILLS))), '31af8083bd82d08c83c2b991faf188e2bb4b46ad9511fa59849192df0b76156a');
  assert.equal(sha(chatBlock()), 'ef629f7b4807b0a34e397065a3ad317a26908745fda739c250c99b42ace97213');
});
