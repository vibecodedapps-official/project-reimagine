// House rules. The pure functions run on fake rule texts with literal digests; main() runs on temporary directories set
// through COPILOT_HOME and home, so no test reads or writes the real ~/.copilot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, lstatSync, linkSync, realpathSync, statSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  adoptRules, dataDirOf, defaultOptions, diff, inspect, loadTexts, main, parseOptions, planTarget, pluginVersion, removeBlock, render, targets, units,
} from '../../plugins/rules/scripts/rules.mjs';

const SCRIPT = fileURLToPath(new URL('../../plugins/rules/scripts/rules.mjs', import.meta.url));
// The bytes EF BB BF (a UTF-8 byte order mark) and FF (never valid UTF-8), as latin1 reads them.
const BOM = '\u00ef\u00bb\u00bf';
const FF = '\u00ff';
const TEXTS = { 'core.md': 'C1\nC2\n', 'style.md': 'ST\n' };
const END = '<!-- reimagine:house-rules end -->';
const begin = (options, joinValue, digest, version = '0.0.1') =>
  `<!-- reimagine:house-rules begin version=${version} options=${options} join=${joinValue} digest=${digest} -->`;
const plan = (text, more = {}) => planTarget({ text, version: '9.9.9', texts: TEXTS, ...more });
// The current block for core on LF, as this file's fake texts render it.
const CORE_LF = `${begin('core', 'blank', 'cb477dddc15de845', '9.9.9')}\nC1\nC2\n${END}\n`;
// The digest of the shipped body for options core, as the script printed it.
const SHIPPED_CORE_DIGEST = 'cb1c619adc17ff34';

// The shipped version, read from the manifest here so a release moves no literal in this file.
const SHIPPED_VERSION = JSON.parse(readFileSync(new URL('../../plugins/rules/.claude-plugin/plugin.json', import.meta.url), 'utf8')).version;

test('R25: the block version is the version in the manifest of the plugin root', () => {
  assert.match(SHIPPED_VERSION, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
  const dir = mkdtempSync(join(tmpdir(), 'rules-test-'));
  try {
    mkdirSync(join(dir, '.claude-plugin'));
    writeFileSync(join(dir, '.claude-plugin/plugin.json'), '{"version":"1.2.3"}\n');
    assert.equal(pluginVersion(dir), '1.2.3');
    writeFileSync(join(dir, '.claude-plugin/plugin.json'), '{');
    assert.throws(() => pluginVersion(dir), SyntaxError);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('R18: the shipped body has a fixed digest for options core and for options core,style', () => {
  const texts = loadTexts();
  assert.equal(plan(null, { texts, options: ['core'] }).digest, 'cb1c619adc17ff34');
  assert.equal(plan(null, { texts, options: ['core', 'style'] }).digest, 'e4aab6c5e9b8877a');
});

test('R18: the style part is in the block only when the style option is', () => {
  const texts = loadTexts();
  const first = texts['style.md'].split('\n')[0];
  assert.equal(first, '# Reply style');
  assert.equal(texts['core.md'].includes(first), false);
  assert.equal(plan(null, { texts }).after.includes(first), false);
  assert.equal(plan(null, { texts, options: ['core', 'style'] }).after.includes(first), true);
});

test('R36: render joins the parts with one empty line, core before style, in the line ending given', () => {
  assert.equal(render(['core'], TEXTS), 'C1\nC2\n');
  assert.equal(render(['core', 'style'], TEXTS), 'C1\nC2\n\nST\n');
  assert.equal(render(['style', 'core'], TEXTS), 'C1\nC2\n\nST\n');
  assert.equal(render(['core'], TEXTS, '\r\n'), 'C1\r\nC2\r\n');
  assert.equal(render(['core', 'style'], TEXTS, '\r\n'), 'C1\r\nC2\r\n\r\nST\r\n');
});

test('R36: core alone is the default', () => {
  assert.deepEqual(defaultOptions(), ['core']);
  assert.deepEqual(plan(null).options, ['core']);
  assert.equal(plan(null).digest, 'cb477dddc15de845');
});

test('R36: --options is checked and put in order, and core is always in', () => {
  assert.deepEqual(parseOptions('core'), ['core']);
  assert.deepEqual(parseOptions('style,core'), ['core', 'style']);
  assert.deepEqual(parseOptions('style'), ['core', 'style']);
  assert.deepEqual(parseOptions(' core , style '), ['core', 'style']);
  assert.throws(() => parseOptions('core,bogus'), { message: '--options takes a comma-separated list of core, style; got "core,bogus"' });
  assert.throws(() => parseOptions('windows'), { message: '--options takes a comma-separated list of core, style; got "windows"' });
  assert.throws(() => parseOptions(''), { message: '--options takes a comma-separated list of core, style; got ""' });
});

test('R36: recorded options are kept on a rerun, and --options overrides them', () => {
  assert.deepEqual(plan(null, { recorded: ['core', 'style'] }).options, ['core', 'style']);
  assert.equal(plan(null, { recorded: ['core', 'style'] }).digest, 'b79790acd538564e');
  assert.deepEqual(plan(null, { recorded: ['core', 'style'], options: ['core'] }).options, ['core']);
  assert.equal(plan(null, { recorded: ['core', 'style'], options: ['core'] }).digest, 'cb477dddc15de845');
  // A block in the file keeps its own options.
  assert.equal(plan(`mine\n\n${CORE_LF}`, { recorded: ['core', 'style'] }).state, 'current');
});

test('R25: a missing file gets the block with join=none, and the block ends with a line ending', () => {
  const p = plan(null);
  assert.equal(p.state, 'absent');
  assert.equal(p.after, `${begin('core', 'none', 'cb477dddc15de845', '9.9.9')}\nC1\nC2\n${END}\n`);
  assert.equal(p.digest, 'cb477dddc15de845');
  assert.deepEqual(p.options, ['core']);
  assert.equal(plan('').after, `${begin('core', 'none', 'cb477dddc15de845', '9.9.9')}\nC1\nC2\n${END}\n`);
});

test('R25, R23: a file with a final newline gets join=blank, one empty line', () => {
  assert.equal(plan('mine\n').after, `mine\n\n${begin('core', 'blank', 'cb477dddc15de845', '9.9.9')}\nC1\nC2\n${END}\n`);
});

test('R25, R23: a file without a final newline gets join=newline, a line break and an empty line', () => {
  assert.equal(plan('mine').after, `mine\n\n${begin('core', 'newline', 'cb477dddc15de845', '9.9.9')}\nC1\nC2\n${END}\n`);
});

test('R25: a CRLF file gets a CRLF block, with the digest of the body in LF', () => {
  assert.equal(plan('mine\r\n').after,
    `mine\r\n\r\n${begin('core', 'blank', 'cb477dddc15de845', '9.9.9')}\r\nC1\r\nC2\r\n${END}\r\n`);
});

test('R23: a byte order mark and a byte that is not UTF-8 are kept, as latin1 characters', () => {
  const bom = `${BOM}mine ${FF}\n`;
  assert.equal(plan(bom).after, `${bom}\n${begin('core', 'blank', 'cb477dddc15de845', '9.9.9')}\nC1\nC2\n${END}\n`);
});

test('R26: absent, current, stale, edited and declined each plan as the table says', () => {
  assert.equal(plan('mine\n').state, 'absent');
  assert.deepEqual(plan(`mine\n\n${CORE_LF}`), { state: 'current', after: null, options: ['core'] });
  const stale = plan(`mine\n\n${begin('core', 'blank', 'be1ba97540b68c56')}\nC1\nOLD\n${END}\n`);
  assert.equal(stale.state, 'stale');
  assert.equal(stale.after, `mine\n\n${CORE_LF}`);
  assert.equal(stale.declined, false);
  assert.deepEqual(plan(`mine\n\n${begin('core', 'blank', 'cb477dddc15de845')}\nC1\nEDIT\n${END}\n`), {
    state: 'edited', after: null, options: ['core'], edits: ['C1\nC2\n', 'C1\nEDIT\n'],
    note: 'the block was edited by hand; move your lines below the end marker, then run /rules again',
  });
  assert.equal(plan('mine\n', { declined: ['cb477dddc15de845'] }).declined, true);
  assert.equal(plan(`${begin('core', 'none', 'be1ba97540b68c56')}\nC1\nOLD\n${END}\n`, { declined: ['cb477dddc15de845'] }).declined, true);
});

test('R26, R42: a block reads the same after its file changes line ending, and a hand edit stays edited', () => {
  const lf = `mine\n\n${CORE_LF}`;
  const crlf = `mine\r\n\r\n${begin('core', 'blank', 'cb477dddc15de845', '9.9.9')}\r\nC1\r\nC2\r\n${END}\r\n`;
  assert.equal(plan(lf).state, 'current');
  assert.equal(plan(crlf).state, 'current');
  assert.equal(plan(crlf.replace(/\r\n/g, '\n')).state, 'current');
  assert.equal(plan(lf.replace(/\n/g, '\r\n')).state, 'current');
  const old = `mine\r\n\r\n${begin('core', 'blank', 'be1ba97540b68c56')}\r\nC1\r\nOLD\r\n${END}\r\n`;
  assert.equal(plan(old).state, 'stale');
  assert.equal(plan(old.replace(/\r\n/g, '\n')).state, 'stale');
  assert.equal(plan(crlf.replace('C2', 'EDIT')).state, 'edited');
  assert.equal(plan(crlf.replace('C2', 'EDIT').replace(/\r\n/g, '\n')).state, 'edited');
});

test('R32: a decline recorded for the text matches a CRLF file, and the digest recorded is the LF one', () => {
  assert.equal(plan('mine\r\n', { declined: ['cb477dddc15de845'] }).declined, true);
  assert.equal(plan('mine\r\n').digest, 'cb477dddc15de845');
});

test('R26: a version change alone, with the same rules, is current', () => {
  assert.equal(plan(`${begin('core', 'none', 'cb477dddc15de845', '0.0.1')}\nC1\nC2\n${END}\n`).state, 'current');
});

test('R26: a block a newer version wrote with other rules is newer and plans no change; an older one is stale', () => {
  const old = (version) => `mine\n\n${begin('core', 'blank', 'be1ba97540b68c56', version)}\nC1\nOLD\n${END}\n`;
  assert.deepEqual(plan(old('9.10.0')), { state: 'newer', after: null, options: ['core'],
    note: 'version 9.10.0 of this plugin wrote the block, newer than 9.9.9; update the plugin to change it' });
  assert.equal(plan(old('9.10.0'), { options: ['core', 'style'] }).state, 'newer');
  assert.equal(plan(old('9.9.10')).state, 'newer');
  assert.equal(plan(old('9.9.8')).state, 'stale');
  assert.equal(plan(old('9.9.9-beta')).state, 'stale');
  assert.equal(plan(`${begin('core', 'none', 'cb477dddc15de845', '10.0.0')}\nC1\nC2\n${END}\n`).state, 'current');
});

test('R26: status and plan report a block a newer version wrote, and plan saves nothing', sandbox((s) => {
  put(s.target, `mine\n\n${begin('core', 'blank', '6d3e610aaf815551', '99.0.0')}\nold rules\n${END}\n`);
  assert.deepEqual(s.run('status'), [`state: newer ${s.target} options=core`, 'options recorded: yes']);
  const shown = s.run('plan').slice(1);
  assert.match(shown[0], /^state: newer; version 99\.0\.0 of this plugin wrote the block, newer than \d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?; update the plugin to change it$/);
  assert.deepEqual(shown.slice(1), ['options: core', 'change: none']);
  assert.deepEqual(s.planFile(), {});
}));

test('R26, R23: a stale block in the middle is replaced in place, and the text below the end marker is kept', () => {
  const p = plan(`top\n\n${begin('core', 'blank', 'be1ba97540b68c56')}\nC1\nOLD\n${END}\nbelow\n`);
  assert.equal(p.after, `top\n\n${CORE_LF}below\n`);
});

test('R25: a stale CRLF block stays CRLF', () => {
  const p = plan(`mine\r\n\r\n${begin('core', 'blank', 'be1ba97540b68c56')}\r\nC1\r\nOLD\r\n${END}\r\n`);
  assert.equal(p.after, `mine\r\n\r\n${begin('core', 'blank', 'cb477dddc15de845', '9.9.9')}\r\nC1\r\nC2\r\n${END}\r\n`);
});

test('R23: an end marker with no final newline is replaced without adding one', () => {
  const p = plan(`${begin('core', 'none', 'be1ba97540b68c56')}\nC1\nOLD\n${END}`);
  assert.equal(p.after, `${begin('core', 'none', 'cb477dddc15de845', '9.9.9')}\nC1\nC2\n${END}`);
});

test('R26: each malformed shape is reported with its line numbers and writes nothing', () => {
  const b = begin('core', 'none', 'cb477dddc15de845');
  const cases = [
    [`a\n${b}\nC1\n`, '1 begin and 0 end markers, at lines 2'],
    [`a\n${END}\n`, '0 begin and 1 end markers, at lines 2'],
    [`${b}\n${b}\nC1\n${END}\n`, '2 begin and 1 end markers, at lines 1, 2, 4'],
    [`${END}\nC1\n${b}\n`, 'the end marker comes before the begin marker, at lines 1, 3'],
    ['<!-- reimagine:house-rules begin version=1 options=core -->\nC1\n' + `${END}\n`, 'the begin marker cannot be read, at lines 1, 3'],
    [`${begin('core,bogus', 'none', 'cb477dddc15de845')}\nC1\n${END}\n`, 'the begin marker cannot be read, at lines 1, 3'],
  ];
  for (const [text, note] of cases) {
    assert.deepEqual(plan(text), { state: 'malformed', after: null, note });
    assert.deepEqual(plan(text, { remove: true }), { state: 'malformed', after: null, note });
  }
});

test('R26: inspect finds a CRLF block by its byte offsets', () => {
  const text = `ab\r\n${begin('core', 'none', 'cb477dddc15de845')}\r\nC1\r\n${END}\r\nz`;
  const found = inspect(text);
  assert.deepEqual(found, { kind: 'block', start: 4, bodyStart: 103, bodyEnd: 107, end: 143, version: '0.0.1', options: ['core'], join: 'none', digest: 'cb477dddc15de845' });
  assert.equal(text.slice(found.bodyStart, found.bodyEnd), 'C1\r\n');
});

test('R31: remove takes the block and the bytes of its join, for each join value', () => {
  const b = (j) => `${begin('core', j, 'cb477dddc15de845')}\nC1\nC2\n${END}\n`;
  assert.equal(removeBlock(b('none'), inspect(b('none'))), '');
  assert.equal(removeBlock(`mine\n\n${b('blank')}`, inspect(`mine\n\n${b('blank')}`)), 'mine\n');
  assert.equal(removeBlock(`mine\n\n${b('newline')}`, inspect(`mine\n\n${b('newline')}`)), 'mine');
  const crlf = `mine\r\n\r\n${begin('core', 'blank', 'cb477dddc15de845')}\r\nC1\r\nC2\r\n${END}\r\n`;
  assert.equal(removeBlock(crlf, inspect(crlf)), 'mine\r\n');
  // Join bytes are taken only when that joins no two lines of the user's text.
  assert.equal(removeBlock(`mine\n${b('newline')}`, inspect(`mine\n${b('newline')}`)), 'mine\n');
  assert.equal(removeBlock(`last line\n\n${b('newline')}below\n`, inspect(`last line\n\n${b('newline')}below\n`)), 'last line\n\nbelow\n');
  assert.equal(removeBlock(`a\n${b('blank')}b\n`, inspect(`a\n${b('blank')}b\n`)), 'a\nb\n');
  assert.equal(removeBlock(`a\n${b('blank')}`, inspect(`a\n${b('blank')}`)), 'a\n');
  const crlfJoined = `a\r\n${begin('core', 'blank', 'cb477dddc15de845')}\r\nC1\r\nC2\r\n${END}\r\nb\r\n`;
  assert.equal(removeBlock(crlfJoined, inspect(crlfJoined)), 'a\r\nb\r\n');
  const middle = `top\n\n${b('blank')}below\n`;
  assert.deepEqual(plan(middle, { remove: true }), { state: 'remove', after: 'top\nbelow\n', options: ['core'], recommend: 'apply' });
  assert.deepEqual(plan('mine\n', { remove: true }), { state: 'absent', after: null, note: 'there is no block to remove' });
});

test('R31: remove of a block with a line typed into it is edited, with nothing to write', () => {
  const text = `${begin('core', 'blank', 'cb477dddc15de845')}\nC1\nC2\nmine\n${END}\n`;
  const p = plan(text, { remove: true });
  assert.equal(p.state, 'edited');
  assert.equal(p.after, null);
});

test('R31, R23: install then remove gives back the original bytes for LF, CRLF, BOM and no final newline', () => {
  for (const original of ['', 'mine\n', 'mine', 'one\r\ntwo\r\n', 'one\r\ntwo', `${BOM}mine\n`, `${BOM}mine`]) {
    const installed = plan(original).after;
    assert.equal(plan(installed, { remove: true }).after, original, JSON.stringify(original));
  }
});

test('diff shows the changed lines with three lines of context', () => {
  assert.equal(diff('a\nb\nc\nd\n', 'a\nb\nc\nd\n\nX\n', 'f', 'f (proposed)'), '--- f\n+++ f (proposed)\n@@ line 2 @@\n b\n c\n d\n+\n+X');
  assert.equal(diff('a\nOLD\nz\n', 'a\nNEW\nz\n', 'f', 'g'), '--- f\n+++ g\n@@ line 1 @@\n a\n-OLD\n+NEW\n z');
  assert.equal(diff('', 'X\n', 'f', 'g'), '--- f\n+++ g\n@@ line 1 @@\n+X');
});

test('R27: with no change, the diff shows the last three lines, or the header alone', () => {
  assert.equal(diff('a\n', 'a\n', 'f', 'g'), '--- f\n+++ g\n@@ line 1 @@\n a');
  assert.equal(diff('a\nb\nc\nd\ne\n', 'a\nb\nc\nd\ne\n', 'f', 'g'), '--- f\n+++ g\n@@ line 3 @@\n c\n d\n e');
  assert.equal(diff('', '', 'f', 'g'), '--- f\n+++ g\n@@ line 1 @@');
});

test('R27: changed runs seven unchanged lines apart are two hunks', () => {
  assert.equal(diff('a\nb\nc\nOLD1\n1\n2\n3\n4\n5\n6\n7\nOLD2\nx\ny\nz\n', 'a\nb\nc\nNEW1\n1\n2\n3\n4\n5\n6\n7\nNEW2\nx\ny\nz\n', 'f', 'g'),
    '--- f\n+++ g\n@@ line 1 @@\n a\n b\n c\n-OLD1\n+NEW1\n 1\n 2\n 3\n@@ line 9 @@\n 5\n 6\n 7\n-OLD2\n+NEW2\n x\n y\n z');
});

test('R27: changed runs six unchanged lines apart share one hunk, each run printing its - lines then its + lines', () => {
  assert.equal(diff('a\nb\nc\nOLD1\n1\n2\n3\n4\n5\n6\nOLD2\nx\ny\nz\n', 'a\nb\nc\nNEW1\n1\n2\n3\n4\n5\n6\nNEW2\nx\ny\nz\n', 'f', 'g'),
    '--- f\n+++ g\n@@ line 1 @@\n a\n b\n c\n-OLD1\n+NEW1\n 1\n 2\n 3\n 4\n 5\n 6\n-OLD2\n+NEW2\n x\n y\n z');
});

test('R27: an insertion at line 1, a deletion-only run and an insertion-only run', () => {
  assert.equal(diff('a\nb\nc\nd\ne\n', 'X\na\nb\nc\nd\ne\n', 'f', 'g'), '--- f\n+++ g\n@@ line 1 @@\n+X\n a\n b\n c');
  assert.equal(diff('a\nDEL\nb\nc\nd\ne\nf\ng\nh\ni\n', 'a\nb\nc\nd\ne\nf\ng\nh\nINS\ni\n', 'f', 'g'),
    '--- f\n+++ g\n@@ line 1 @@\n a\n-DEL\n b\n c\n d\n@@ line 7 @@\n f\n g\n h\n+INS\n i');
  // On a tie the - line comes first.
  assert.equal(diff('p\nq\n', 'q\np\n', 'f', 'g'), '--- f\n+++ g\n@@ line 1 @@\n-p\n q\n+p');
});

test('R27: a middle over 4,000,000 table cells is shown as one changed run', () => {
  const mid = (k) => Array.from({ length: k }, (_, i) => `s${i + 1}\n`).join('');
  // 1,999 lines each side: 2,000 x 2,000 cells, at the cap.
  assert.equal(diff(`A\n${mid(1997)}Z\n`, `B\n${mid(1997)}Y\n`, 'f', 'g'),
    '--- f\n+++ g\n@@ line 1 @@\n-A\n+B\n s1\n s2\n s3\n@@ line 1996 @@\n s1995\n s1996\n s1997\n-Z\n+Y');
  // 2,001 lines each side: 2,002 x 2,002 cells, over it.
  const over = diff(`A\n${mid(1999)}Z\n`, `B\n${mid(1999)}Y\n`, 'f', 'g').split('\n');
  assert.equal(over.length, 4005);
  assert.equal(over.filter((l) => l.startsWith('@@')).length, 1);
  assert.deepEqual(over.slice(0, 5), ['--- f', '+++ g', '@@ line 1 @@', '-A', '-s1']);
  assert.deepEqual(over.slice(2002, 2006), ['-s1999', '-Z', '+B', '+s1']);
  assert.deepEqual(over.slice(-2), ['+s1999', '+Y']);
  // A run longer than a call's argument limit.
  const long = diff('', mid(200000), 'f', 'g').split('\n');
  assert.equal(long.length, 200003);
  assert.deepEqual([...long.slice(0, 4), long.at(-1)], ['--- f', '+++ g', '@@ line 1 @@', '+s1', '+s200000']);
});

// main() on temporary directories. AT and LATER are the injected clocks for backup names.
const AT = new Date('2026-10-03T12:00:00Z');
const LATER = new Date('2026-10-03T12:00:01Z');
const SHIPPED = loadTexts();

function sandbox(fn) {
  return async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'rules-test-'));
    const s = { root, home: join(root, 'home') };
    // The config folder, the instruction file in it, and the data folder inside it.
    s.place = (dir) => {
      s.configDir = dir;
      s.target = join(dir, 'copilot-instructions.md');
      s.data = join(dir, 'project-reimagine', 'rules');
      s.env = { COPILOT_HOME: dir };
    };
    s.place(join(root, 'copilot'));
    mkdirSync(s.home);
    // One session: it takes the id from the plan: line of its last plan and gives it to apply and decline, as the skill does.
    s.run = (verb, rest = [], { now = AT } = {}) => {
      const given = ['apply', 'decline'].includes(verb) && !rest.length ? [s.planId ?? '000000000000'] : rest;
      const out = main([verb, ...given], { env: s.env, now, home: s.home });
      if (verb !== 'plan' && verb !== 'remove') return out;
      const i = out.findIndex((l) => l.startsWith('plan: '));
      s.planId = i < 0 ? undefined : out[i].slice(6);
      return out.filter((_, k) => k !== i);
    };
    // The script as a process, with the sandbox as its config and home.
    s.procEnv = () => ({ ...process.env, ...s.env, HOME: s.home, USERPROFILE: s.home });
    s.spawn = (verb, rest = []) => spawnSync(process.execPath, [SCRIPT, verb, ...rest], { env: s.procEnv(), encoding: 'utf8' });
    s.state = () => JSON.parse(readFileSync(join(s.data, 'rules-state.json'), 'utf8'));
    s.planFile = () => JSON.parse(readFileSync(join(s.data, 'rules-plan.json'), 'utf8'));
    try { return await fn(s, t); } finally { rmSync(root, { recursive: true, force: true }); }
  };
}
const bytes = (path) => readFileSync(path, 'latin1');
const put = (path, text) => { mkdirSync(join(path, '..'), { recursive: true }); writeFileSync(path, text, 'latin1'); };
// What a config folder holds once the script has made its data folder in it.
const WITH_DATA = (...names) => [...names, 'project-reimagine'].sort();

test('R22, R27: a saved plan keeps a Unicode config path, and apply writes there', sandbox((s) => {
  s.place(join(s.root, 'copilot-\u00e9\u6f22'));
  const placed = join(s.root, 'copilot-\u00e9\u6f22', 'copilot-instructions.md');
  s.run('plan');
  assert.equal(s.planFile().path, placed);
  assert.deepEqual(s.run('apply'), [`rules: wrote ${placed}`]);
  assert.equal(existsSync(placed), true);
}));

test('R23, R27: reports decode UTF-8 text while paths and file bytes are kept', sandbox((s) => {
  s.place(join(s.root, 'copilot-\u00e9'));
  const path = join(s.root, 'copilot-\u00e9', 'copilot-instructions.md');
  const original = '# Jos\u00c3\u00a9\nnotes-\u00c3\u00bc.md\n';
  put(path, original);
  const out = s.run('plan');
  assert.equal(out[0], `target: ${path}`);
  const shown = out.find((line) => line.startsWith('--- '));
  assert.equal(shown.split('\n').includes(' # Jos\u00e9'), true);
  assert.equal(shown.split('\n')[0], `--- ${path}`);
  s.run('apply');
  assert.equal(bytes(path).startsWith(original), true);
  put(path, bytes(path).replace('<!-- reimagine:house-rules end -->', 'Se\u00c3\u00b1or line\n<!-- reimagine:house-rules end -->'));
  assert.equal(s.run('plan').some((line) => line.split('\n').includes('+Se\u00f1or line')), true);
  put(path, `${BOM}# Mine\n${FF}\n`);
  const unusual = s.run('plan').find((line) => line.startsWith('--- '));
  assert.equal(unusual.split('\n').includes(' \ufeff# Mine'), true);
  assert.equal(unusual.split('\n').includes(' \ufffd'), true);
}));

test('R36: options refuse leftover arguments and empty list items', sandbox((s) => {
  assert.throws(() => s.run('plan', ['--options', 'core,', 'style']), { message: 'unexpected argument "style" after --options list' });
  assert.throws(() => s.run('plan', ['--options', 'core,']), { message: '--options takes a comma-separated list of core, style; got "core,"' });
  assert.throws(() => s.run('plan', ['--options', 'core', 'style']), { message: 'unexpected argument "style" after --options list' });
  assert.equal(s.run('plan', ['--options', 'core, style']).includes('options: core,style'), true);
}));

test('R37: an argument a verb does not take is refused, and nothing is written', sandbox((s) => {
  for (const verb of ['status', 'plan', 'remove']) {
    assert.throws(() => s.run(verb, [s.data]), { message: `unexpected argument "${s.data}"` }, verb);
  }
  for (const verb of ['apply', 'decline']) {
    assert.throws(() => s.run(verb, [s.data]), { message: `${verb} takes the id on the plan: line that plan printed` }, verb);
    assert.throws(() => s.run(verb, ['--options', 'core']), { message: `${verb} takes the id on the plan: line that plan printed` }, verb);
  }
  assert.throws(() => s.run('plan', [s.data, '--options', 'core']), { message: `unexpected argument "${s.data}"` });
  assert.throws(() => s.run('plan', ['--adopt', 'x']), { message: 'unexpected argument "x"' });
  for (const verb of ['status', 'remove']) {
    assert.throws(() => s.run(verb, ['--options', 'core']), { message: 'unexpected argument "--options"' }, verb);
  }
  const r = s.spawn('plan', [s.data, '--options', 'core']);
  assert.equal(r.stdout, `rules: unexpected argument "${s.data}"\n`);
  assert.equal(r.status, 1);
  assert.equal(existsSync(s.configDir), false);
}));

test('R22: the target and the data folder come from COPILOT_HOME, else from the home directory', sandbox((s) => {
  assert.deepEqual(targets(s.env, s.home), { path: s.target, logical: s.target });
  assert.equal(s.target, join(s.root, 'copilot', 'copilot-instructions.md'));
  assert.equal(targets({}, s.home).path, join(s.home, '.copilot', 'copilot-instructions.md'));
  assert.equal(targets({ COPILOT_HOME: '' }, s.home).path, join(s.home, '.copilot', 'copilot-instructions.md'));
  assert.equal(dataDirOf(s.env, s.home), join(s.root, 'copilot', 'project-reimagine', 'rules'));
  assert.equal(dataDirOf({}, s.home), join(s.home, '.copilot', 'project-reimagine', 'rules'));
  assert.equal(dataDirOf({ COPILOT_HOME: '' }, s.home), join(s.home, '.copilot', 'project-reimagine', 'rules'));
}));

test('R22: dataDirOf reads the env it is given and not process.env', sandbox((s) => {
  const saved = process.env.COPILOT_HOME;
  process.env.COPILOT_HOME = join(s.root, 'elsewhere');
  try {
    assert.equal(dataDirOf({}, s.home), join(s.home, '.copilot', 'project-reimagine', 'rules'));
    assert.equal(targets({}, s.home).path, join(s.home, '.copilot', 'copilot-instructions.md'));
  } finally {
    if (saved === undefined) delete process.env.COPILOT_HOME; else process.env.COPILOT_HOME = saved;
  }
}));

test('R22: with COPILOT_HOME unset, plan and apply use the copilot-instructions.md under the home directory', sandbox((s) => {
  s.env = {};
  const path = join(s.home, '.copilot', 'copilot-instructions.md');
  assert.equal(s.run('plan')[0], `target: ${path}`);
  assert.deepEqual(readdirSync(join(s.home, '.copilot', 'project-reimagine', 'rules')), ['rules-plan.json']);
  assert.deepEqual(s.run('apply'), [`rules: wrote ${path}`]);
  assert.equal(existsSync(path), true);
  assert.equal(existsSync(s.configDir), false);
}));

test('R37: loading the module writes and prints nothing', sandbox((s) => {
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(pathToFileURL(SCRIPT).href)})`],
    { env: s.procEnv(), encoding: 'utf8' });
  assert.equal(r.stdout, '');
  assert.equal(r.status, 0);
  assert.equal(existsSync(s.configDir), false);
  assert.deepEqual(readdirSync(s.home), []);
}));

test('R36, R37: status reports the default options on a first run, and the recorded ones after an apply', sandbox((s) => {
  assert.deepEqual(s.run('status'), [`state: absent ${s.target} options=core (default)`, 'options recorded: no']);
  assert.equal(existsSync(s.configDir), false);
  s.run('plan', ['--options', 'core,style']);
  s.run('apply');
  assert.deepEqual(s.state().options, ['core', 'style']);
  assert.deepEqual(s.run('status'), [`state: current ${s.target} options=core,style`, 'options recorded: yes']);
  // A rerun with no --options keeps the recorded options, so it plans no change.
  assert.deepEqual(s.run('plan').slice(-3), ['state: current', 'options: core,style', 'change: none']);
  assert.throws(() => s.run('plan', ['--options', 'windows']), { message: '--options takes a comma-separated list of core, style; got "windows"' });
  // The options stay recorded after the file is deleted.
  rmSync(s.target);
  assert.deepEqual(s.run('status'), [`state: absent ${s.target} options=core,style`, 'options recorded: yes']);
}));

test('R18, R36: the style option puts the shipped reply style after the core rules in the block', sandbox((s) => {
  s.run('plan', ['--options', 'core,style']);
  s.run('apply');
  const lines = bytes(s.target).split('\n');
  assert.match(lines[0], new RegExp(`^<!-- reimagine:house-rules begin version=${SHIPPED_VERSION.replaceAll('.', '[.]')} options=core,style join=none digest=[0-9a-f]{16} -->$`));
  assert.equal(lines.slice(1).join('\n'), `${SHIPPED['core.md']}\n${SHIPPED['style.md']}${END}\n`);
}));

test('R26: plan writes nothing for current, malformed and edited targets', sandbox((s) => {
  s.run('plan');
  s.run('apply');
  const current = s.run('plan');
  assert.ok(current.includes('state: current'));
  assert.ok(current.includes('change: none'));
  assert.deepEqual(s.planFile(), {});
  const text = bytes(s.target);
  put(s.target, `mine\n${END}\n`);
  const malformed = s.run('plan');
  assert.ok(malformed.includes('state: malformed; 0 begin and 1 end markers, at lines 2'));
  assert.ok(malformed.includes('change: none'));
  assert.deepEqual(s.planFile(), {});
  put(s.target, text.replace('## Working', '## Working (mine)'));
  assert.equal(s.run('status')[0], `state: edited ${s.target} options=core`);
  const edited = s.run('plan');
  assert.ok(edited.includes('state: edited; the block was edited by hand; move your lines below the end marker, then run /rules again'));
  const shown = edited.join('\n');
  assert.ok(shown.includes(`--- the rules this plugin would write\n+++ the block in ${s.target}\n@@ line `));
  assert.ok(shown.includes('\n-## Working\n+## Working (mine)\n'));
  assert.deepEqual(s.planFile(), {});
}));

test('R27: apply refuses when the target changed after the plan, and writes nothing', sandbox((s) => {
  put(s.target, 'mine\n');
  s.run('plan');
  put(s.target, 'mine, changed\n');
  assert.throws(() => s.run('apply'),
    { message: `${s.target} changed after the diff was shown, so nothing was written; run /rules again` });
  assert.equal(bytes(s.target), 'mine, changed\n');
  assert.deepEqual(readdirSync(s.configDir).sort(), WITH_DATA('copilot-instructions.md'));
}));

test('R27: a file created after the plan, where none was, is a change too', sandbox((s) => {
  s.run('plan');
  put(s.target, 'new\n');
  assert.throws(() => s.run('apply'),
    { message: `${s.target} changed after the diff was shown, so nothing was written; run /rules again` });
  assert.equal(bytes(s.target), 'new\n');
}));

test('R27, R32: apply and decline take the id plan printed, and a plan saved after it, or before plans had an id, is refused', sandbox((s) => {
  put(s.target, 'mine\n');
  const raw = (verb, ...rest) => main([verb, ...rest], { env: s.env, now: AT, home: s.home });
  const idOf = (out) => out[out.indexOf('change: ready') - 1].match(/^plan: ([0-9a-f]{12})$/)[1];
  const first = idOf(raw('plan', '--options', 'core,style'));
  const second = idOf(raw('plan', '--options', 'core'));
  assert.notEqual(first, second);
  const other = 'the saved plan is not the one this session was shown, so nothing was written; run /rules again';
  for (const verb of ['apply', 'decline']) {
    assert.throws(() => raw(verb, first), { message: other });
    assert.throws(() => raw(verb), { message: `${verb} takes the id on the plan: line that plan printed` });
    assert.throws(() => raw(verb, second, second), { message: `${verb} takes the id on the plan: line that plan printed` });
  }
  assert.equal(bytes(s.target), 'mine\n');
  assert.equal(existsSync(join(s.data, 'rules-state.json')), false);
  const { id, ...old } = s.planFile();
  assert.equal(id, second);
  put(join(s.data, 'rules-plan.json'), JSON.stringify(old));
  assert.throws(() => raw('apply', second), { message: other });
  assert.equal(idOf(raw('plan', '--options', 'core')), second);
  assert.deepEqual(raw('apply', second), [`rules: wrote ${s.target}; the backup is ${s.target}.reimagine-backup-20261003120000`]);
  assert.ok(bytes(s.target).includes(' options=core join=blank '));
}));

test('R27: a saved plan that was changed after it was shown, its id kept, is refused', sandbox((s) => {
  put(s.target, 'mine\n');
  s.run('plan');
  const plan = s.planFile();
  put(join(s.data, 'rules-plan.json'), JSON.stringify({ ...plan, after: Buffer.from('theirs\n').toString('base64') }));
  assert.throws(() => s.run('apply'), { message: 'the saved plan is not the one this session was shown, so nothing was written; run /rules again' });
  assert.equal(bytes(s.target), 'mine\n');
}));

test('R27: apply with no saved plan, or after the plan was used, refuses', sandbox((s) => {
  assert.throws(() => s.run('apply'), { message: 'there is no planned change; run /rules again' });
  s.run('plan');
  s.run('apply');
  assert.throws(() => s.run('apply'), { message: 'there is no planned change; run /rules again' });
  assert.deepEqual(s.planFile(), {});
}));

test('R29: an existing file is backed up with the time in its name, and no temporary file is left', sandbox((s) => {
  put(s.target, 'mine\n');
  s.run('plan');
  assert.deepEqual(s.run('apply'), [`rules: wrote ${s.target}; the backup is ${s.target}.reimagine-backup-20261003120000`]);
  assert.deepEqual(readdirSync(s.configDir).sort(), WITH_DATA('copilot-instructions.md', 'copilot-instructions.md.reimagine-backup-20261003120000'));
  assert.equal(bytes(`${s.target}.reimagine-backup-20261003120000`), 'mine\n');
  assert.ok(bytes(s.target).startsWith(`mine\n\n<!-- reimagine:house-rules begin version=${SHIPPED_VERSION} options=core join=blank digest=`));
  assert.equal(s.state().created, false);
  assert.deepEqual(readdirSync(s.data).sort(), ['rules-plan.json', 'rules-state.json']);
}));

test('R29: a backup name already taken, as by an apply in the same second, gets the next free number, and no backup is overwritten', sandbox((s) => {
  put(s.target, 'mine\n');
  put(`${s.target}.reimagine-backup-20261003120000`, 'older backup\n');
  s.run('plan');
  assert.deepEqual(s.run('apply'), [`rules: wrote ${s.target}; the backup is ${s.target}.reimagine-backup-20261003120000-2`]);
  assert.equal(bytes(`${s.target}.reimagine-backup-20261003120000`), 'older backup\n');
  assert.equal(bytes(`${s.target}.reimagine-backup-20261003120000-2`), 'mine\n');
  const written = bytes(s.target);
  s.run('remove');
  assert.deepEqual(s.run('apply'), [`rules: wrote ${s.target}; the backup is ${s.target}.reimagine-backup-20261003120000-3`]);
  assert.equal(bytes(`${s.target}.reimagine-backup-20261003120000-3`), written);
  assert.equal(bytes(s.target), 'mine\n');
}));

test('R29, R30: a backup that cannot be made for a reason other than a taken name refuses, and the file is not written', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, sandbox((s) => {
  put(s.target, 'mine\n');
  s.run('plan');
  chmodSync(s.configDir, 0o555);
  try {
    assert.throws(() => s.run('apply'),
      { message: `could not back up ${s.target} to ${s.target}.reimagine-backup-20261003120000 (EACCES); nothing was written` });
    assert.equal(bytes(s.target), 'mine\n');
    assert.deepEqual(readdirSync(s.configDir).sort(), WITH_DATA('copilot-instructions.md'));
  } finally {
    chmodSync(s.configDir, 0o755);
  }
}));

test('R29, R31: a missing file is created and recorded, and remove deletes it with no backup', sandbox((s) => {
  s.run('plan');
  assert.deepEqual(s.run('apply'), [`rules: wrote ${s.target}`]);
  assert.equal(s.state().created, true);
  assert.deepEqual(readdirSync(s.configDir).sort(), WITH_DATA('copilot-instructions.md'));
  s.run('remove', [], { now: LATER });
  assert.deepEqual(s.run('apply', [], { now: LATER }), [`rules: removed ${s.target}, which /rules had created and which held nothing else`]);
  assert.deepEqual(readdirSync(s.configDir), ['project-reimagine']);
  assert.deepEqual(s.state(), { created: false, declined: [] });
}));

test('R29, R31: an apply over a file the user made in place of the created one clears the mark, so remove keeps that file', sandbox((s) => {
  s.run('plan');
  s.run('apply');
  rmSync(s.target);
  put(s.target, '');
  s.run('plan');
  s.run('apply');
  s.run('remove', [], { now: LATER });
  assert.deepEqual(s.run('apply', [], { now: LATER }), [`rules: wrote ${s.target}; the backup is ${s.target}.reimagine-backup-20261003120001`]);
  assert.equal(bytes(s.target), '');
}));

test('R29, R31: an update of a created file keeps the mark, so remove still deletes it', sandbox((s) => {
  s.run('plan');
  s.run('apply');
  put(s.target, `${begin('core', 'none', '6d3e610aaf815551')}\nold rules\n${END}\n`);
  assert.ok(s.run('plan').includes('state: stale'));
  s.run('apply');
  assert.equal(s.state().created, true);
  s.run('remove', [], { now: LATER });
  assert.deepEqual(s.run('apply', [], { now: LATER }), [`rules: removed ${s.target}, which /rules had created and which held nothing else`]);
  assert.equal(existsSync(s.target), false);
}));

test('R29, R31: remove refuses a block the user edited, so the file and its lines stay', sandbox((s) => {
  s.run('plan');
  s.run('apply');
  const text = bytes(s.target), marker = text.lastIndexOf(END);
  put(s.target, `${text.slice(0, marker)}MY OWN RULE\n${text.slice(marker)}`);
  const edited = bytes(s.target);
  const out = s.run('remove', [], { now: LATER });
  assert.ok(out.includes('state: edited; the block was edited by hand; move your lines below the end marker, then run /rules --remove again'));
  assert.equal(out.at(-1), 'change: none');
  assert.equal(bytes(s.target), edited);
  assert.deepEqual(s.planFile(), {});
  assert.throws(() => s.run('apply', [], { now: LATER }), { message: 'there is no planned change; run /rules again' });
}));

test('R31: a created file that the user added to is kept on remove, holding only the user text', sandbox((s) => {
  s.run('plan');
  s.run('apply');
  put(s.target, `${bytes(s.target)}mine\n`);
  s.run('remove', [], { now: LATER });
  assert.deepEqual(s.run('apply', [], { now: LATER }), [`rules: wrote ${s.target}; the backup is ${s.target}.reimagine-backup-20261003120001`]);
  assert.equal(bytes(s.target), 'mine\n');
}));

test('R23, R31: install then remove leaves each fixture file equal to its original bytes', async () => {
  const fixtures = {
    'join none, an empty file': '',
    'join blank, LF': '# Mine\n\nKeep this.\n',
    'join newline, no final newline': '# Mine\n\nKeep this.',
    CRLF: '# Mine\r\n\r\nKeep this.\r\n',
    'CRLF, no final newline': '# Mine\r\n\r\nKeep this.',
    'BOM and a non-UTF-8 byte': `${BOM}# Mine ${FF}\n`,
  };
  for (const [label, original] of Object.entries(fixtures)) {
    await sandbox((s) => {
      put(s.target, original);
      s.run('plan');
      s.run('apply');
      const installed = bytes(s.target);
      assert.ok(installed.startsWith(original), label);
      if (label.startsWith('CRLF')) assert.equal(installed.replace(/\r\n/g, '').includes('\n'), false, 'the block uses CRLF');
      else assert.equal(installed.includes('\r'), false, label);
      s.run('remove', [], { now: LATER });
      s.run('apply', [], { now: LATER });
      assert.equal(bytes(s.target), original, label);
      assert.equal(bytes(`${s.target}.reimagine-backup-20261003120000`), original, label);
    })();
  }
});

test('R32: a decline is recorded with its digest, and the next plan says so', sandbox((s) => {
  const old = `mine\n\n${begin('core', 'blank', '6d3e610aaf815551')}\nold rules\n${END}\n`;
  put(s.target, old);
  assert.ok(s.run('plan').includes('state: stale'));
  assert.deepEqual(s.run('decline'), [`rules: declined the change to ${s.target}; the session notice stays quiet for this text`]);
  assert.deepEqual(s.state().declined, [SHIPPED_CORE_DIGEST]);
  assert.deepEqual(s.planFile(), {});
  assert.ok(s.run('plan').includes('state: stale (you declined this text before)'));
  assert.equal(bytes(s.target), old);
}));

test('R32: a decline of a remove plan keeps the block, records nothing and clears the plan', sandbox((s) => {
  const old = `mine\n\n${begin('core', 'blank', '6d3e610aaf815551')}\nold rules\n${END}\n`;
  put(s.target, old);
  s.run('remove');
  assert.deepEqual(s.run('decline'), [`rules: kept the block in ${s.target}; the file was not changed`]);
  assert.equal(existsSync(join(s.data, 'rules-state.json')), false);
  assert.deepEqual(s.planFile(), {});
  assert.equal(bytes(s.target), old);
  assert.equal(main(['session-start'], { env: s.env, home: s.home }).length, 1);
}));

test('R32: decline with no saved plan refuses', sandbox((s) => {
  assert.throws(() => s.run('decline'), { message: 'there is no planned change; run /rules again' });
}));

test('R30: two applies started at once are serialized, so one writes and the other finds no plan', sandbox(async (s) => {
  // Two apply calls can arrive in one message, so the processes run side by side.
  const env = s.procEnv();
  let id;
  const apply = () => new Promise((done) => {
    const child = spawn(process.execPath, [SCRIPT, 'apply', id], { env });
    let stdout = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.on('close', (status) => done({ status, stdout }));
  });
  for (let i = 0; i < 10; i++) {
    rmSync(s.configDir, { recursive: true, force: true });
    rmSync(s.data, { recursive: true, force: true });
    const planned = s.spawn('plan');
    assert.equal(planned.status, 0);
    id = planned.stdout.match(/^plan: ([0-9a-f]{12})$/m)?.[1];
    const both = await Promise.all([apply(), apply()]);
    const won = both.filter((r) => r.status === 0), lost = both.filter((r) => r.status === 1);
    assert.equal(won.length, 1, `round ${i}`);
    assert.equal(lost.length, 1, `round ${i}`);
    assert.equal(won[0].stdout, `rules: wrote ${s.target}\n`, `round ${i}`);
    assert.equal(lost[0].stdout, 'rules: there is no planned change; run /rules again\n', `round ${i}`);
    assert.deepEqual(s.planFile(), {}, `round ${i}`);
    assert.equal(s.state().created, true, `round ${i}`);
    assert.deepEqual(s.state().options, ['core'], `round ${i}`);
    assert.deepEqual(readdirSync(s.data).sort(), ['rules-plan.json', 'rules-state.json'], `round ${i}`);
    assert.deepEqual(readdirSync(s.configDir).sort(), WITH_DATA('copilot-instructions.md'), `round ${i}`);
  }
}));

test('R30: a step waits while another holds the lock, and takes over a lock left by a run that died', sandbox(async (s) => {
  const env = s.procEnv();
  const lock = join(s.data, 'rules.lock');
  mkdirSync(lock, { recursive: true });
  const planned = new Promise((done) => spawn(process.execPath, [SCRIPT, 'plan'], { env }).on('close', done));
  await new Promise((r) => setTimeout(r, 600));
  assert.equal(existsSync(join(s.data, 'rules-plan.json')), false);
  rmSync(lock, { recursive: true });
  assert.equal(await planned, 0);
  assert.equal(existsSync(join(s.data, 'rules-plan.json')), true);
  mkdirSync(lock);
  utimesSync(lock, new Date('2020-01-01T00:00:00Z'), new Date('2020-01-01T00:00:00Z'));
  assert.deepEqual(s.run('apply', [s.planFile().id]), [`rules: wrote ${s.target}`]);
  assert.equal(existsSync(lock), false);
}));

test('R30: a data directory that refuses the lock is reported within seconds, not held', { skip: process.platform !== 'win32' && process.getuid?.() === 0 }, sandbox((s) => {
  mkdirSync(s.data, { recursive: true });
  const windows = process.platform === 'win32';
  // The account by its SID, which needs no lookup of a name that may not resolve.
  const who = windows && `*${spawnSync(join(process.env.SystemRoot, 'System32', 'whoami.exe'), ['/user', '/fo', 'csv', '/nh'], { encoding: 'utf8' }).stdout.trim().split(',').at(-1).replaceAll('"', '')}`;
  let cleanup;
  if (windows) {
    const deny = spawnSync('icacls', [s.data, '/deny', `${who}:(AD)`], { encoding: 'utf8' });
    assert.equal(deny.status, 0, deny.stdout + deny.stderr);
  } else chmodSync(s.data, 0o500);
  try {
    const started = Date.now();
    const r = s.spawn('plan');
    const code = windows ? 'EPERM' : 'EACCES';
    assert.equal(r.stdout, `rules: cannot create ${join(s.data, 'rules.lock')} (${code}); nothing was written; check the permissions of ${s.data}\n`);
    assert.equal(r.status, 1);
    assert.ok(Date.now() - started < 5000);
  } finally {
    if (windows) cleanup = spawnSync('icacls', [s.data, '/remove:d', who], { encoding: 'utf8' });
    else chmodSync(s.data, 0o700);
  }
  if (windows) assert.equal(cleanup.status, 0, cleanup.stdout + cleanup.stderr);
}));

test('R30, R37: a config directory that refuses the temporary file is reported in one line, and nothing is written', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, sandbox((s) => {
  mkdirSync(s.configDir, { recursive: true });
  s.run('plan');
  chmodSync(s.configDir, 0o555);
  try {
    assert.throws(() => s.run('apply'), { message: `could not write ${s.target}.reimagine-tmp-${process.pid} (EACCES); nothing was written` });
    assert.equal(existsSync(s.target), false);
  } finally {
    chmodSync(s.configDir, 0o755);
  }
}));

test('R30: a temporary file that cannot be written is not left behind, and nothing is written', { skip: process.platform !== 'win32' && process.getuid?.() === 0 }, sandbox((s) => {
  s.run('plan');
  // A read-only file at the temporary path makes its write fail.
  const tmp = `${s.target}.reimagine-tmp-${process.pid}`;
  put(tmp, 'left\n');
  chmodSync(tmp, 0o444);
  const code = process.platform === 'win32' ? 'EPERM' : 'EACCES';
  assert.throws(() => s.run('apply'), { message: `could not write ${tmp} (${code}); nothing was written` });
  assert.deepEqual(readdirSync(s.configDir), ['project-reimagine']);
}));

test('R30: the plan and state files are written readable by their owner alone', { skip: process.platform === 'win32' }, sandbox((s) => {
  const mode = (f) => statSync(join(s.data, f)).mode & 0o777;
  put(join(s.data, 'rules-plan.json'), '{}\n');
  put(join(s.data, 'rules-state.json'), '{"created":false,"declined":[]}\n');
  chmodSync(join(s.data, 'rules-plan.json'), 0o644);
  chmodSync(join(s.data, 'rules-state.json'), 0o644);
  s.run('plan');
  assert.equal(mode('rules-plan.json'), 0o600);
  s.run('apply');
  assert.equal(mode('rules-state.json'), 0o600);
  assert.equal(mode('rules-plan.json'), 0o600);
}));

test('R30, R37: a record that cannot be saved after the write says the file was written', { skip: process.platform !== 'win32' && process.getuid?.() === 0 }, sandbox((s) => {
  put(s.target, 'mine\n');
  s.run('plan');
  // A read-only file at the temporary path of the state file makes its save fail.
  const tmp = `${join(s.data, 'rules-state.json')}.reimagine-tmp-${process.pid}`;
  put(tmp, 'left\n');
  chmodSync(tmp, 0o444);
  const code = process.platform === 'win32' ? 'EPERM' : 'EACCES';
  assert.throws(() => s.run('apply'),
    { message: `wrote ${s.target}; the backup is ${s.target}.reimagine-backup-20261003120000, but did not record it: could not write ${tmp} (${code})` });
  assert.ok(bytes(s.target).startsWith('mine\n\n<!-- reimagine:house-rules begin'));
  assert.equal(s.planFile().path, s.target);
  assert.throws(() => s.run('apply'), { message: `${s.target} changed after the diff was shown, so nothing was written; run /rules again` });
}));

test('R30, R37: a plan that cannot be cleared after the write says the change was recorded', { skip: process.platform !== 'win32' && process.getuid?.() === 0 }, sandbox((s) => {
  put(s.target, 'mine\n');
  s.run('plan');
  const tmp = `${join(s.data, 'rules-plan.json')}.reimagine-tmp-${process.pid}`;
  put(tmp, 'left\n');
  chmodSync(tmp, 0o444);
  const code = process.platform === 'win32' ? 'EPERM' : 'EACCES';
  assert.throws(() => s.run('apply'),
    { message: `wrote ${s.target}; the backup is ${s.target}.reimagine-backup-20261003120000, but did not clear the saved plan: could not write ${tmp} (${code})` });
  assert.deepEqual(s.state(), { created: false, declined: [], options: ['core'] });
  assert.equal(s.planFile().path, s.target);
}));

test('R37: the script prints a refusal on stdout and exits 1, and a status exits 0', sandbox((s) => {
  const bad = s.spawn('bogus');
  assert.equal(bad.stdout, 'rules: unknown command bogus; use status, plan, remove, apply, decline or session-start\n');
  assert.equal(bad.status, 1);
  const adopt = s.spawn('apply', ['--adopt']);
  assert.equal(adopt.stdout, 'rules: --adopt goes with plan, not apply\n');
  assert.equal(adopt.status, 1);
  const ok = s.spawn('status');
  assert.equal(ok.stdout, `state: absent ${s.target} options=core (default)\noptions recorded: no\n`);
  assert.equal(ok.status, 0);
}));

test('R37: a state or plan file that does not parse is refused with its path', sandbox((s) => {
  put(join(s.data, 'rules-state.json'), '{');
  const state = `${join(s.data, 'rules-state.json')} cannot be read as JSON; delete it and run /rules again`;
  assert.throws(() => s.run('status'), { message: state });
  assert.throws(() => s.run('plan'), { message: state });
  const r = s.spawn('status');
  assert.equal(r.stdout, `rules: ${state}\n`);
  assert.equal(r.status, 1);
  put(join(s.data, 'rules-state.json'), '{"created":false,"declined":[]}\n');
  put(join(s.data, 'rules-plan.json'), '{');
  assert.throws(() => s.run('apply'), { message: `${join(s.data, 'rules-plan.json')} cannot be read as JSON; delete it and run /rules again` });
}));

test('R37: the script runs when its path goes through a symlink, as under a linked ~/.copilot', sandbox((s) => {
  // A junction on Windows, which needs no extra rights; the type is ignored elsewhere.
  const linked = join(s.root, 'linked');
  symlinkSync(join(SCRIPT, '..', '..'), linked, 'junction');
  try {
    const r = spawnSync(process.execPath, [join(linked, 'scripts', 'rules.mjs'), 'status'], { env: s.procEnv(), encoding: 'utf8' });
    assert.equal(r.stdout.split('\n')[0], `state: absent ${s.target} options=core (default)`);
    assert.equal(r.status, 0);
  } finally {
    unlinkSync(linked);
  }
}));

test('R24: apply and remove write through a target symlink', sandbox((s, t) => {
  const managed = join(realpathSync(s.root), 'managed.md');
  put(managed, 'managed line\n');
  mkdirSync(s.configDir);
  try { symlinkSync(managed, s.target); } catch (e) { if (e.code === 'EPERM') { t.skip('symlinks are not permitted'); return; } throw e; }
  assert.deepEqual(targets(s.env, s.home), { path: managed, logical: s.target });
  s.run('plan');
  s.run('apply');
  assert.equal(lstatSync(s.target).isSymbolicLink(), true);
  assert.ok(bytes(managed).includes('reimagine:house-rules begin'));
  assert.equal(bytes(`${managed}.reimagine-backup-20261003120000`), 'managed line\n');
  s.run('remove');
  s.run('apply', [], { now: LATER });
  assert.equal(lstatSync(s.target).isSymbolicLink(), true);
  assert.equal(bytes(managed), 'managed line\n');
}));

test('R24: apply refuses a dangling target symlink without writing', sandbox((s, t) => {
  const missing = join(s.root, 'missing.md');
  mkdirSync(s.configDir);
  try { symlinkSync(missing, s.target); } catch (e) { if (e.code === 'EPERM') { t.skip('symlinks are not permitted'); return; } throw e; }
  s.run('plan');
  assert.throws(() => s.run('apply'), { message: `${s.target} is a symbolic link that points to a missing file, so nothing was written` });
  assert.equal(lstatSync(s.target).isSymbolicLink(), true);
  assert.equal(existsSync(missing), false);
  assert.deepEqual(readdirSync(s.configDir).sort(), WITH_DATA('copilot-instructions.md'));
}));

test('R24: apply refuses a hard-linked target without writing', sandbox((s) => {
  put(s.target, 'managed line\n');
  const linked = join(s.root, 'managed.md');
  linkSync(s.target, linked);
  s.run('plan');
  assert.throws(() => s.run('apply'), { message: `${s.target} has multiple hard links, so nothing was written` });
  assert.equal(bytes(s.target), 'managed line\n');
  assert.equal(bytes(linked), 'managed line\n');
  assert.equal(statSync(s.target).nlink, 2);
  assert.deepEqual(readdirSync(s.configDir).sort(), WITH_DATA('copilot-instructions.md'));
}));

test('R30: atomic replacement preserves existing permissions', { skip: process.platform === 'win32' }, sandbox((s) => {
  put(s.target, 'private instructions\n');
  chmodSync(s.target, 0o600);
  s.run('plan');
  s.run('apply');
  assert.equal(statSync(s.target).mode & 0o777, 0o600);
}));

test('R26, R23, R31: a BOM before the first block preserves offsets, updates and removal bytes', () => {
  const current = `${BOM}${CORE_LF}`;
  assert.equal(plan(current).state, 'current');
  assert.equal(inspect(current).start, 3);
  assert.equal(plan(current, { remove: true }).after, BOM);
  const stale = `${BOM}${begin('core', 'none', '6d3e610aaf815551')}\nold rules\n${END}\n`;
  assert.equal(plan(stale).state, 'stale');
  assert.equal(plan(stale).after, `${BOM}${CORE_LF.replace('join=blank', 'join=none')}`);
  assert.equal(plan(stale, { remove: true }).after, BOM);
});

// Overlap and adopt. RICH is a core text with headings, wrapped items and three rules.
const RICH = { ...TEXTS, 'core.md': '## Working\n\n- one\n- two\n  wrapped\n\n## Code\n\n- three\n' };
const rich = (text, more = {}) => plan(text, { texts: RICH, ...more });
const kinds = (text) => units(text).list.map((u) => `${u.kind}:${u.norm}`);
const richBlock = (eol = '\n') => `${begin('core', 'none', '63857e438c8dd232', '9.9.9')}${eol}${RICH['core.md'].replace(/\n/g, eol)}${END}${eol}`;

test('units: items, paragraphs and headings read as a Markdown reader sees them', () => {
  assert.deepEqual(kinds('- one\n  two\n'), ['item:one two']);
  assert.deepEqual(kinds('- one\ntwo\n- three'), ['item:one two', 'item:three']);
  assert.deepEqual(kinds('- one\n\n  but not on Fridays\n\nnext\n'), ['item:one but not on Fridays', 'para:next']);
  assert.deepEqual(kinds('* x\n- x\n1. x\n'), ['item:x', 'item:x', 'item:x']);
  assert.deepEqual(kinds('# T\npara   line\nmore\n\n## Sub  title\n'), ['head:# T', 'para:para line more', 'head:## Sub title']);
});

test('units: fenced code, HTML comments and indented code are not units', () => {
  assert.deepEqual(kinds('```\n- x\n```\n- y\n'), ['item:y']);
  assert.deepEqual(kinds('~~~sh\n- x\n```\n~~~\n- y\n'), ['item:y']);
  assert.deepEqual(kinds('<!-- a\n- x\n-->\n- y\n\n<!-- one -->\n- z\n'), ['item:y', 'item:z']);
  assert.deepEqual(kinds('<!-- a\n- x\n--!>\n- y\n'), ['item:y']);
  assert.deepEqual(kinds('<!-- a ` b -->\n- y\n'), ['item:y']);
  assert.deepEqual(kinds('`<!--` x\n\n- y\n'), ['para:`<!--` x', 'item:y']);
  assert.deepEqual(kinds('    - code\n\n- y\n'), ['item:y']);
  assert.deepEqual(kinds('- y\n\n    - nested code\n'), ['item:y - nested code']);
});

test('units: CRLF and a byte order mark leave the byte spans of the original', () => {
  const crlf = units('- a\r\n  b\r\n\r\npara\r\n');
  assert.deepEqual(crlf.list.map((u) => `${u.kind}:${u.norm}:${u.a}-${u.b}`), ['item:a b:0-1', 'para:para:3-3']);
  assert.deepEqual(crlf.lines.map((l) => [l.s, l.e]), [[0, 5], [5, 10], [10, 12], [12, 18]]);
  const bom = units(`${BOM}# H\n- x\n`);
  assert.deepEqual(bom.list.map((u) => u.norm), ['# H', 'x']);
  assert.equal(bom.lines[0].s, 3);
});

test('R34: the overlap counts the rules already outside the block, rewrapped or not, and not headings or the block', () => {
  assert.deepEqual(rich('mine\n\n## Working\n\n- one\n- two wrapped\n\n## Code\n\n- three\n').overlap,
    { total: 3, n: 3, gate: 0 });
  // A continuation may sit from the content column to three columns past it; further in is not a plain shape.
  assert.equal(rich('- one\n- two\n    wrapped\n').overlap.n, 2);
  assert.equal(rich('- one\n- two\n      wrapped\n').overlap.n, 1);
  assert.equal(rich('- one\n- two wrapped, and more\n- three\n').overlap.n, 2);
  assert.equal(rich('## Working\n\n## Code\n').overlap.n, 0);
  assert.equal(rich(`mine\n\n${begin('core', 'blank', 'e2baf3da43ffa57d')}\n- one\n- three\n${END}\n`).overlap.n, 0);
  assert.equal(rich(`- one\n\n${begin('core', 'blank', 'b758274ad57880ef')}\n- two wrapped\n${END}\n`).overlap.n, 1);
  // A current block still reports the copies beside it, but remove counts nothing.
  assert.equal(rich(`${richBlock()}`).overlap, undefined);
  assert.deepEqual(rich(`- one\n\n${richBlock()}`).overlap, { total: 3, n: 1, gate: 0 });
  const removed = rich(`- one\n\n${richBlock()}`, { remove: true });
  assert.equal(removed.state, 'remove');
  assert.equal(removed.overlap, undefined);
});

test('R34: the recommendation is apply, adopt, or decline, and apply for remove', () => {
  assert.equal(rich('mine\n').recommend, 'apply');
  assert.equal(rich('mine\n- one\n').recommend, 'adopt');
  assert.equal(rich('a | b\n- one\n- two wrapped\n- three\n').recommend, 'decline');
  assert.equal(rich('a | b\n- one\n').recommend, 'apply');
  const adopted = rich('- one\n', { adopt: true });
  assert.equal(adopted.recommend, 'apply');
  assert.equal(adopted.overlap.n, 0);
  assert.equal(rich(richBlock(), { remove: true }).recommend, 'apply');
  assert.equal(rich(`${begin('core', 'blank', 'be1ba97540b68c56')}\nC1\nOLD\n${END}\n`, { texts: TEXTS }).recommend, 'apply');
});

test('R33: adopt removes a full copy, headings included, and puts the block where it was', () => {
  const p = rich('# Mine\n\n## Working\n\n- one\n- two wrapped\n\n## Code\n\n- three\n', { adopt: true });
  assert.equal(p.after, `# Mine\n\n${richBlock()}`);
  assert.equal(p.state, 'absent');
  assert.equal(p.recommend, 'apply');
  // No overlap: adopt plans as the plain plan does.
  assert.equal(rich('mine\n', { adopt: true }).after, rich('mine\n').after);
  assert.equal(rich('mine\n', { adopt: true }).after, `mine\n\n${begin('core', 'blank', '63857e438c8dd232', '9.9.9')}\n${RICH['core.md']}${END}\n`);
});

test('R33: a fenced example, a differing qualification, and user text under a heading are kept', () => {
  // The parser alone keeps the fenced example; plan --adopt leaves a file with a fence alone (the gate).
  assert.equal(adoptRules('mine\n\n```\n- one\n```\n\n- one\n', () => '[B]\n', RICH['core.md']), 'mine\n\n```\n- one\n```\n\n[B]\n');
  const kept = '- one\n\n  but only on Fridays\n';
  assert.equal(rich(kept, { adopt: true }).after, rich(kept).after);
  assert.equal(rich('## Working\n\n- one\n\n### Mine\n\nmy text\n', { adopt: true }).after, `## Working\n\n### Mine\n\nmy text\n${richBlock()}`);
  assert.equal(rich('## Code\n\n## Working\n\n- one\n', { adopt: true }).after, `## Code\n\n${richBlock()}`);
  assert.equal(rich('## Working\n\nmine\n- one\n', { adopt: true }).after, `## Working\n\nmine\n${richBlock()}`);
});

test('R33: one separator blank line goes with a removed run that had blank lines on both sides', () => {
  assert.equal(adoptRules('a\n\n- one\n\nb\n', () => '[B]\n', RICH['core.md']), 'a\n\nb\n[B]\n');
  assert.equal(adoptRules('a\n- one\n\nb\n', () => '[B]\n', RICH['core.md']), 'a\n\nb\n[B]\n');
  assert.equal(adoptRules('a\n\n- one\n## H\n', () => '[B]\n', RICH['core.md']), 'a\n\n[B]\n## H\n');
  assert.equal(adoptRules('- one\n\nb\n', () => '[B]\n', RICH['core.md']), 'b\n[B]\n');
  assert.equal(adoptRules('a\n\n- one\n\n- three\n\nb\n', () => '[B]\n', RICH['core.md']), 'a\n\nb\n[B]\n');
});

test('R33: adopt keeps CRLF, a byte order mark, and a missing final newline', () => {
  assert.equal(rich('mine\r\n\r\n- one\r\n- two wrapped\r\n', { adopt: true }).after, `mine\r\n\r\n${richBlock('\r\n')}`);
  assert.equal(rich(`${BOM}mine ${FF}\n\n- one\n`, { adopt: true }).after, `${BOM}mine ${FF}\n\n${richBlock()}`);
  assert.equal(rich('mine\n\n- one', { adopt: true }).after, `mine\n\n${richBlock()}`);
  assert.equal(rich('mine\n\n- one\n\ntail', { adopt: true }).after, `mine\n\ntail\n${richBlock()}`);
});

test('R33: adopt acts on a stale block and on a current one, and takes the old block out first', () => {
  const stale = rich(`mine\n\n- one\n\n${begin('core', 'blank', 'f93ce92b5912b8dc')}\n- OLD\n${END}\n`, { adopt: true });
  assert.equal(stale.state, 'stale');
  assert.equal(stale.after, `mine\n\n${richBlock()}`);
  const current = rich(`mine\n\n- one\n\n${richBlock().replace('none', 'blank')}`, { adopt: true });
  assert.equal(current.state, 'current');
  assert.equal(current.after, `mine\n\n${richBlock()}`);
  assert.deepEqual(rich(`mine\n\n${richBlock().replace('none', 'blank')}`, { adopt: true }), { state: 'current', after: null, options: ['core'] });
});

test('R33: a block adopted above a heading keeps the blank line before the heading, and remove gives the trimmed file', () => {
  const file = '# Mine\n\nUser line above.\n\n## Working\n\n- one\n- two wrapped\n\n## Code\n\n- three\n\n## Notes\n\nUser line below.\n';
  const p = rich(file, { adopt: true });
  assert.equal(p.after, `# Mine\n\nUser line above.\n\n${begin('core', 'blank', '63857e438c8dd232', '9.9.9')}\n${RICH['core.md']}${END}\n\n## Notes\n\nUser line below.\n`);
  assert.equal(plan(p.after, { texts: RICH, remove: true }).after, '# Mine\n\nUser line above.\n\n## Notes\n\nUser line below.\n');
  const crlf = rich(file.replace(/\n/g, '\r\n'), { adopt: true });
  assert.equal(plan(crlf.after, { texts: RICH, remove: true }).after, '# Mine\r\n\r\nUser line above.\r\n\r\n## Notes\r\n\r\nUser line below.\r\n');
});

test('R31, R33: remove after adopt leaves the trimmed file, for join=blank and join=newline blocks', () => {
  const DUP = { ...TEXTS, 'core.md': '- duplicate\n' };
  for (const [original, trimmed] of [['user\n\n- duplicate\n', 'user\n\n'], ['user\n- duplicate', 'user\n']]) {
    const installed = plan(original, { texts: DUP }).after;
    const adopted = plan(installed, { texts: DUP, adopt: true });
    assert.equal(adopted.state, 'current');
    assert.equal(plan(adopted.after, { texts: DUP, remove: true }).after, trimmed);
  }
});

test('R34: the overlap note and the recommendation for a hand copy, and adopt then apply writes a backup', sandbox((s) => {
  const copy = `# Mine\n\n${SHIPPED['core.md']}`;
  put(s.target, copy);
  const out = s.run('plan', ['--options', 'core']);
  assert.deepEqual(out.slice(0, 7), [`target: ${s.target}`, 'state: absent', 'options: core',
    'note: 38 of 38 rules already present outside the block; applying duplicates them', 'change: ready', 'recommend: adopt',
    'note: /rules --adopt moves those lines into the block']);
  const adopted = s.run('plan', ['--adopt', '--options', 'core']);
  assert.deepEqual(adopted.slice(0, 5), [`target: ${s.target}`, 'state: absent', 'options: core', 'change: ready', 'recommend: apply']);
  // The copy stays where it was, so the diff shows only the markers added around it.
  assert.equal(adopted[5].includes('\n@@ line 1 @@\n # Mine\n \n+<!-- reimagine:house-rules begin version='), true);
  assert.equal(adopted[5].includes(`-->\n ${SHIPPED['core.md'].split('\n')[0]}\n`), true);
  assert.equal(adopted[5].endsWith('\n+<!-- reimagine:house-rules end -->'), true);
  assert.equal(adopted[5].includes('\n-'), false);
  assert.deepEqual(s.run('apply', [], { now: AT }), [`rules: wrote ${s.target}; the backup is ${s.target}.reimagine-backup-20261003120000`]);
  assert.equal(bytes(`${s.target}.reimagine-backup-20261003120000`), copy);
  const after = bytes(s.target);
  assert.equal(after.startsWith(`# Mine\n\n<!-- reimagine:house-rules begin version=${SHIPPED_VERSION} options=core join=none digest=`), true);
  assert.equal(after.split(SHIPPED['core.md'].split('\n').find((l) => l.startsWith('- '))).length, 2);
  assert.equal(s.run('plan', ['--options', 'core']).includes('state: current'), true);
  s.run('remove');
  s.run('apply', [], { now: LATER });
  assert.equal(bytes(s.target), '# Mine\n\n');
}));

test('R33, R37: --adopt is read in either order, and refused with any verb but plan', sandbox((s) => {
  const flat = (rest) => s.run('plan', rest).join('\n');
  assert.equal(flat(['--adopt', '--options', 'core']), flat(['--options', 'core', '--adopt']));
  assert.equal(s.run('plan', ['--adopt']).includes('options: core'), true);
  assert.throws(() => s.run('remove', ['--adopt']), { message: '--adopt goes with plan, not remove' });
  assert.throws(() => s.run('status', ['--adopt']), { message: '--adopt goes with plan, not status' });
  assert.throws(() => s.run('apply', ['--adopt']), { message: '--adopt goes with plan, not apply' });
  assert.throws(() => s.run('plan', ['--adopt', '--options', 'core', 'style']), { message: 'unexpected argument "style" after --options list' });
}));

test('units: a fence indented into an item, with a qualification after it, belongs to the item, which then matches no rule', () => {
  const item = '- A review is read-only unless I ask for changes.\n\n  ```\n  example\n  ```\n\n  Exception: none.\n';
  assert.deepEqual(kinds(item), ['item:A review is read-only unless I ask for changes. ``` example ``` Exception: none.']);
  assert.deepEqual(kinds('- a\n\n```\nx\n```\n- b\n'), ['item:a', 'item:b']);
  const only = { ...TEXTS, 'core.md': '- A review is read-only unless I ask for changes.\n' };
  const p = plan(item, { texts: only, adopt: true });
  assert.equal(p.overlap.n, 0);
  assert.equal(p.after, plan(item, { texts: only }).after);
});

test('units: any nested construct indented into an item, or directly after its line, belongs to the item and keeps it from matching', () => {
  const rule = '- A review is read-only unless I ask for changes.';
  const only = { ...TEXTS, 'core.md': `${rule}\n` };
  const cases = {
    comment: [`${rule}\n  <!-- exception -->\n  Except for generated files.\n`, 'item:A review is read-only unless I ask for changes. Except for generated files.'],
    'multi-line comment': [`${rule}\n\n  <!-- a\n  b -->\n\n  Except it.\n`, 'item:A review is read-only unless I ask for changes. Except it.'],
    'comment at column 0 with no blank line': [`${rule}\n<!-- note -->\nmore\n`, 'item:A review is read-only unless I ask for changes. more'],
    'fence at column 0 with no blank line': [`${rule}\n\`\`\`\nx\n\`\`\`\n`, 'item:A review is read-only unless I ask for changes. ```'],
    'indented code': [`${rule}\n\n      code\n\n  Except it.\n`, 'item:A review is read-only unless I ask for changes. code Except it.'],
    'indented heading': [`${rule}\n\n  # Note\n`, 'item:A review is read-only unless I ask for changes. # Note'],
  };
  for (const [name, [text, norm]] of Object.entries(cases)) {
    assert.deepEqual(kinds(text), [norm], name);
    const p = plan(text, { texts: only, adopt: true });
    assert.equal(p.overlap.n, 0, name);
    assert.equal(p.after, plan(text, { texts: only }).after, name);
  }
  // After a blank line, a comment or fence below the item's column ends it.
  assert.deepEqual(kinds(`${rule}\n\n<!-- note -->\nafter\n`), ['item:A review is read-only unless I ask for changes.', 'para:after']);
});

test('a fence or comment that opens on a list item first line belongs to that item', () => {
  assert.deepEqual(kinds('- ```\n  @fake.md\n  ```\n\n@real.md\n'), ['item:``` @fake.md ```', 'para:@real.md']);
  assert.deepEqual(kinds('- <!-- a\n  b -->\n\n- one\n- <!-- c --> two\n'), ['item:', 'item:one', 'item:two']);
  // The fence state stays right after such an item, so the rule below it is still found and adopted.
  assert.deepEqual(kinds('- ```\n  - one\n  ```\n\n- one\n'), ['item:``` - one ```', 'item:one']);
  assert.equal(adoptRules('- ```\n  - one\n  ```\n\n- one\n', () => '[B]\n', RICH['core.md']), '- ```\n  - one\n  ```\n\n[B]\n');
});

test('R35: a house-rules marker line is a hard boundary for units, so a block keeps all its rules', () => {
  const managed = plan(null, { texts: SHIPPED }).after;
  assert.equal(units(managed).list.filter((u) => u.kind !== 'head' && !u.odd).length, 38);
  assert.deepEqual(kinds(`- user\n${END}\n- next\n`), ['item:user', 'item:next']);
  assert.deepEqual(kinds(`- user\n${begin('core', 'none', 'cb477dddc15de845')}\nafter\n`), ['item:user', 'para:after']);
});

test('R35: text is latin1, so the byte A0 of a UTF-8 character is not white space for unit text', () => {
  const latin = (text) => Buffer.from(text, 'utf8').toString('latin1');
  assert.deepEqual(kinds(latin('- caf\u00e0 x\n')), ['item:caf\u00c3\u00a0 x']);
});

test('R33: only a plain shape may match a rule, so indented code, tabs, and deeper continuations are kept by adopt', () => {
  const only = { ...TEXTS, 'core.md': '- A review is read-only unless I ask for changes.\n' };
  const rule = 'A review is read-only unless I ask for changes.';
  const cases = {
    'five spaces after the marker': `-     ${rule}\n`,
    'tab after the marker': `-\t${rule}\n`,
    'tab in a continuation': `- A review is read-only\n\tunless I ask for changes.\n`,
    'continuation past the content column': `- A review is read-only\n      unless I ask for changes.\n`,
    'tab in a paragraph': `A review is read-only\n\tunless I ask for changes.\n`,
    'paragraph line at column 4': `A review is read-only\n    unless I ask for changes.\n`,
  };
  for (const [name, text] of Object.entries(cases)) {
    const p = plan(text, { texts: only, adopt: true });
    assert.equal(p.overlap.n, 0, name);
    assert.equal(p.after, plan(text, { texts: only }).after, name);
  }
  assert.equal(plan(`- ${rule}\n`, { texts: only, adopt: true }).after, `${begin('core', 'none', '6f5144b9eecde4b6', '9.9.9')}\n- ${rule}\n${END}\n`);
  assert.equal(plan(`mine\n\n${SHIPPED['core.md']}`, { texts: SHIPPED }).overlap.n, 38);
});

test('R33: adopt keeps text that only looks like a rule because the parser flattened a construct around it', () => {
  const R = 'A review is read-only unless I ask for changes.';
  const cases = {
    'lazy continuation': [`- ${R}\ntail\n`, `- ${R} tail\n`],
    'quote attached to an item': [`- ${R}\n> note\n`, `- ${R} > note\n`],
    'quote after a blank, in the item': [`- ${R}\n\n  > exception\n`, `- ${R}\n`],
    'parenthesis item nested': [`- ${R}\n  1) child\n`, `- ${R} 1) child\n`],
    'nested list after a blank': [`- ${R}\n\n  - exception\n`, `- ${R}\n`],
    'indented code after a blank': [`- ${R}\n\n      exception\n`, `- ${R}\n`],
    'item-owned fence after a blank': [`- ${R}\n\n  ~~~\n  example\n  ~~~\n`, `- ${R}\n`],
    'item-owned comment after a blank': [`- ${R}\n\n  <!-- exception -->\n`, `- ${R}\n`],
    'setext heading with ===': [`${R}\n===\n`, `- ${R} ===\n`],
    'setext heading with ---': [`${R}\n---\n`, `- ${R} ---\n`],
    'table': [`${R} | j\n--- | ---\nx | y\n`, `- ${R} | j --- | --- x | y\n`],
    'HTML block': [`<div>\n- ${R}\n- other\n</div>\n`, `- ${R}\n`],
    'raw HTML across a blank line': [`<script>\n- ${R}\n\n</script>\n`, `- ${R}\n`],
    'comment opened after prose': [`text <!--\n- ${R}\n- other -->\n`, `- ${R}\n`],
    'quote': [`> - ${R}\n`, `- ${R}\n`],
  };
  for (const [name, [text, rule]] of Object.entries(cases)) {
    const texts = { ...TEXTS, 'core.md': rule };
    assert.equal(plan(text, { texts, adopt: true }).after, plan(text, { texts }).after, name);
  }
  // The plain shape is still adopted, and so is a four-space wrap under a two-column item.
  const texts = { ...TEXTS, 'core.md': `- ${R}\n` };
  assert.equal(plan(`mine\n\n- ${R}\n`, { texts, adopt: true }).after, `mine\n\n${begin('core', 'none', '6f5144b9eecde4b6', '9.9.9')}\n- ${R}\n${END}\n`);
  assert.equal(plan('- A review is read-only\n    unless I ask for changes.\n', { texts, adopt: true }).after, `${begin('core', 'none', '6f5144b9eecde4b6', '9.9.9')}\n- ${R}\n${END}\n`);
});

test('R33: a unit whose raw lines differ from its match text, because a comment was stripped, is never counted or removed', () => {
  // The commented heading stays; the rules under it, and the heading that held only rules, are still adopted.
  const file = '## Working <!-- Keep this project-specific note. -->\n\n- one\n- two wrapped\n\n## Code\n\n- three\n';
  assert.equal(adoptRules(file, () => '[B]\n', RICH['core.md']), '## Working <!-- Keep this project-specific note. -->\n\n[B]\n');
  for (const [text, texts] of [['- one <!-- x -->\n', RICH], ['C1 <!-- x -->\nC2\n', TEXTS], ['<!-- x -->\n- one\n  <!-- y -->\n  more\n', RICH]]) {
    const p = plan(text, { texts, adopt: true });
    assert.equal(p.after, plan(text, { texts }).after, text);
  }
  assert.equal(adoptRules('## Code <!-- x -->\n\n- three\n', () => '[B]\n', RICH['core.md']), '## Code <!-- x -->\n\n[B]\n');
});

test('R33: indented text is never a rule, since it may belong to a container', () => {
  const R = 'A review is read-only unless I ask for changes.';
  const only = { ...TEXTS, 'core.md': `- ${R}\n` };
  const cases = {
    'nested rule after a quote': `- outer\n  > note\n\n  - ${R}\n`,
    'nested rule under a user item': `- outer\n\n  - ${R}\n`,
    'indented paragraph': `   ${R}\n`,
    'indented item': `  - ${R}\n`,
  };
  for (const [name, text] of Object.entries(cases)) {
    assert.equal(plan(text, { texts: only, adopt: true }).after, plan(text, { texts: only }).after, name);
  }
  assert.equal(plan(`mine\n\n${SHIPPED['core.md']}`, { texts: SHIPPED }).overlap.n, 38);
  assert.equal(plan(`mine\n\n${SHIPPED['core.md'].replace(/^/gm, '  ')}`, { texts: SHIPPED }).overlap.n, 0);
});

test('R33: a unit followed by anything but a blank line, the end, a heading, or a plain item is never a rule', () => {
  const R = 'A review is read-only unless I ask for changes.';
  const only = { ...TEXTS, 'core.md': `${R}\n` };
  const cases = {
    'single hyphen underline': `${R}\n-\n`, 'equals underline': `${R}\n=\n`, 'quote': `${R}\n> note\n`,
    'table row': `${R}\n| a | b |\n`, 'lone marker': `${R}\n*\n`, 'lone number': `${R}\n1.\n`, 'HTML': `${R}\n<div>\n`,
    'item then quote': `- ${R}\n> note\n`,
  };
  for (const [name, text] of Object.entries(cases)) {
    const texts = name.startsWith('item') ? { ...TEXTS, 'core.md': `- ${R}\n` } : only;
    assert.equal(plan(text, { texts, adopt: true }).after, plan(text, { texts }).after, name);
  }
  // Blank, end of text, a heading, a marker line, and a plain item after it are all fine.
  for (const text of [`${R}\n`, `${R}`, `${R}\n\nx\n`, `${R}\n# H\n`, `${R}\n- next\n`]) {
    assert.notEqual(plan(text, { texts: only, adopt: true }).after, plan(text, { texts: only }).after, text);
  }
  // Plan takes the block out before it counts, so a house-rules marker after a rule is checked on the units.
  assert.equal(units(`${R}\n${begin('core', 'none', 'cb477dddc15de845')}\nC1\nC2\n${END}\n`).list[0].odd, false);
  // The shipped texts still match in full, alone and with the reply style.
  const all = render(['core', 'style'], SHIPPED);
  assert.equal(plan(`mine\n\n${all}`, { texts: SHIPPED, options: ['core', 'style'] }).overlap.n, 74);
  assert.equal(plan(`mine\n\n${SHIPPED['core.md']}`, { texts: SHIPPED }).overlap.n, 38);
});

test('R33: a file that holds Markdown adopt does not handle is left alone, and plan recommends decline for it', () => {
  const R = 'A review is read-only unless I ask for changes.';
  const only = { ...TEXTS, 'core.md': `- ${R}\n` };
  const triggers = {
    'comment opener': ['mine\n<!-- note -->\n', 2], 'comment closer': ['mine\n\nx -->\n', 3], 'backtick fence': ['mine\n  ```\n  ```\n', 2],
    'tilde fence': ['~~~\n~~~\n', 1], 'quote': ['a\nb\n  > q\n', 3], 'pipe': ['a | b\n', 1], 'HTML block': ['a\n\n<div>\n', 3], 'closing tag': ['</div>\n', 1],
  };
  for (const [name, [extra, line]] of Object.entries(triggers)) {
    const text = `${extra}\n- ${R}\n`;
    const p = plan(text, { texts: only, adopt: true });
    assert.equal(p.after, plan(text, { texts: only }).after, name);
    assert.deepEqual([p.overlap.n, p.overlap.gate, p.recommend], [1, line, 'decline'], name);
    assert.deepEqual([plan(text, { texts: only }).overlap.gate, plan(text, { texts: only }).recommend], [line, 'decline'], name);
  }
  // Toggling adopt on a gated file with overlap leaves the recommendation at decline, so the command cannot loop.
  assert.deepEqual(['a | b\n\n- ' + R + '\n'].flatMap((x) => [false, true].map((adopt) => plan(x, { texts: only, adopt }).recommend)), ['decline', 'decline']);
  for (const html of ['<![CDATA[', '<?php', '<!DOCTYPE html>', '<pre>']) {
    assert.equal(plan(`mine\n${html}\n\n- ${R}\n`, { texts: only }).overlap.gate, 2, html);
  }
  assert.equal(plan(`a < b and c<d\n\n- ${R}\n`, { texts: only }).overlap.gate, 0);
  // A gated file with no overlap has nothing to report; the block's own lines never trigger the gate.
  assert.equal(plan('a | b\n', { texts: only }).recommend, 'apply');
  assert.equal(plan(`${BOM}mine\n\n- ${R}\n\n${richBlock()}`, { texts: only, adopt: true }).overlap.gate, 0);
  // A simple hand copy, with a line that starts with an @, is adopted fully and plain plan recommends adopt.
  const copy = `# Mine\n\n@toolkit/a.md\n\n## Working\n\n- one\n- two wrapped\n\n## Code\n\n- three\n`;
  assert.equal(rich(copy, { adopt: true }).after, `# Mine\n\n@toolkit/a.md\n\n${richBlock()}`);
  assert.equal(rich(copy).recommend, 'adopt');
});

test('R33: the block goes before the next level 1 or 2 heading, else at the end, never ahead of user text', () => {
  const rule = '- three\n';
  assert.equal(rich(`## Mine\n\n${rule}- Always use tabs in Go files.\n`, { adopt: true }).after, `## Mine\n\n- Always use tabs in Go files.\n${richBlock()}`);
  assert.equal(rich(`## Mine\n\n${rule}\n## Next\n\nx\n`, { adopt: true }).after,
    `## Mine\n\n${begin('core', 'blank', '63857e438c8dd232', '9.9.9')}\n${RICH['core.md']}${END}\n\n## Next\n\nx\n`);
  assert.equal(rich(`## Mine\n\n${rule}\n### Sub\n\nx\n`, { adopt: true }).after, `## Mine\n\n### Sub\n\nx\n${richBlock()}`);
  assert.equal(rich('- one\n- two wrapped\n', { adopt: true }).after, richBlock());
  assert.equal(rich('- one\n\nuser paragraph\n', { adopt: true }).after, `user paragraph\n${richBlock()}`);
});

const ruleLines = (n) => { const u = units(SHIPPED['core.md']); return u.list.filter((x) => x.kind !== 'head').slice(0, n).map((x) => u.lines.slice(x.a, x.b + 1).map((l) => l.t).join('\n')).join('\n'); };

test('R34: a current block reports the copies and the gate beside it, even when nothing changes', sandbox((s) => {
  put(s.target, 'mine\n');
  s.run('plan');
  s.run('apply');
  put(s.target, `${readFileSync(s.target, 'latin1')}\n${ruleLines(1)}\n\nUse a | b\n`);
  const keep = (out) => out.filter((l) => /^(state|note|change|recommend)/.test(l));
  assert.deepEqual(keep(s.run('plan', ['--adopt'])), ['state: current',
    'note: 1 of 38 rules are also present outside the block, duplicating it',
    'note: adopt leaves this file alone because line 154 holds Markdown it does not handle; trim the copy by hand, then run /rules',
    'change: none']);
  assert.deepEqual(keep(s.run('plan')), ['state: current',
    'note: 1 of 38 rules are also present outside the block, duplicating it',
    'note: adopt leaves this file alone because line 154 holds Markdown it does not handle; trim the copy by hand, then run /rules',
    'change: none']);
}));

test('R34: decline when the rules already present cover every rule, else apply', sandbox((s) => {
  put(s.target, `${ruleLines(1)}\n\nUse a | b\n`);
  const keep = (out) => out.filter((l) => /^(state|note|change|recommend)/.test(l));
  assert.deepEqual(keep(s.run('plan')), ['state: absent',
    'note: 1 of 38 rules already present outside the block; applying duplicates them',
    'note: adopt leaves this file alone because line 6 holds Markdown it does not handle; trim the copy by hand, then run /rules',
    'change: ready',
    'recommend: apply']);
  put(s.target, `${SHIPPED['core.md']}\nUse a | b\n`);
  assert.ok(s.run('plan').includes('recommend: decline'));
}));

test('units grow about linearly: four times the input takes under ten times as long', () => {
  // Linear growth gives a ratio near 4 and quadratic code near 16, so 10 sits between.
  // Each side is its median batch, taken after warm-up, so a slow patch must hit most batches to count.
  // CPU time, not wall time, so time spent waiting while other test files run does not count;
  // a batch runs at least 100 ms because Windows can count CPU time in steps of about 16 ms.
  const timed = (run, text, count) => {
    const t0 = process.cpuUsage();
    for (let i = 0; i < count; i++) run(text);
    const t = process.cpuUsage(t0);
    return (t.user + t.system) / 1000;
  };
  const grows = (name, make, run, n) => {
    const [small, large] = [make(n), make(4 * n)];
    run(small);
    run(large);
    let count = 1;
    while (count < 256 && timed(run, small, count) < 100) count *= 2;
    const more = Math.max(1, Math.floor(count / 4));
    const [a, b] = [[], []];
    for (let k = 0; k < 5; k++) {
      a.push(timed(run, small, count) / count);
      b.push(timed(run, large, more) / more);
    }
    const median = (list) => [...list].sort((x, y) => x - y)[Math.floor(list.length / 2)];
    const ratio = median(b) / median(a);
    const ms = (list) => list.map((x) => x.toFixed(2)).join(', ');
    return [ratio < 10, `${name}: ratio ${ratio.toFixed(2)}; ms per run, small [${ms(a)}], large [${ms(b)}]`];
  };
  const stray = (n) => `${Array.from({ length: n }, (_, i) => `line ${i} with a stray \` tick`).join('\n')}\n`;
  assert.ok(...grows('units, stray ticks', stray, (t) => units(t), 8000));
});

test('R34: with nothing to change, a copy beside the block is called a duplicate and adopt is offered unless the file is gated', sandbox((s) => {
  put(s.target, 'mine\n');
  s.run('plan');
  s.run('apply');
  const installed = readFileSync(s.target, 'latin1');
  put(s.target, `${installed}\n${SHIPPED['core.md']}`);
  const keep = (out) => out.filter((l) => /^(state|note|change)/.test(l));
  assert.deepEqual(keep(s.run('plan')), ['state: current', 'note: 38 of 38 rules are also present outside the block, duplicating it',
    'note: /rules --adopt moves those lines into the block', 'change: none']);
  put(s.target, `${installed}\n${SHIPPED['core.md']}\nUse a | b\n`);
  assert.deepEqual(keep(s.run('plan')).slice(0, 2), ['state: current', 'note: 38 of 38 rules are also present outside the block, duplicating it']);
  assert.equal(keep(s.run('plan')).some((l) => l.includes('--adopt moves')), false);
}));

test('R33: rules at the very top of a file leave no leading blank line', () => {
  assert.equal(adoptRules('- one\n\n# Project\n\nmine\n', () => '[B]\n', RICH['core.md']), '[B]\n# Project\n\nmine\n');
  assert.equal(rich('- one\n\n# Project\n\nmine\n', { adopt: true }).after, `${richBlock()}# Project\n\nmine\n`);
});
