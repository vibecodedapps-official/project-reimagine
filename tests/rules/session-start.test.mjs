// The session-start notice. staleNotice runs on fake rule texts; the script runs as a process on temporary directories set
// through COPILOT_HOME and home, so no test reads or writes the real ~/.copilot.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { main, staleNotice } from '../../plugins/rules/scripts/rules.mjs';

const SCRIPT = fileURLToPath(new URL('../../plugins/rules/scripts/rules.mjs', import.meta.url));
const TEXTS = { 'core.md': 'C1\nC2\n', 'style.md': 'ST\n' };
const END = '<!-- reimagine:house-rules end -->';
const block = (options, digest, body, joinValue = 'none') =>
  `<!-- reimagine:house-rules begin version=0.0.1 options=${options} join=${joinValue} digest=${digest} -->\n${body}${END}\n`;
const crlf = (text) => text.replace(/\n/g, '\r\n');
const notice = (path) => `{"additionalContext":"rules: the house rules in ${path} are older than this plugin's; tell the user that /rules updates them"}`;
const PATH = '/h/.copilot/copilot-instructions.md';
// block() bodies and their digests: C1 and C2 are the current text for core, C1 and OLD an out-of-date one. The text for
// core,style is C1, C2, an empty line and ST.
const CURRENT = block('core', 'cb477dddc15de845', 'C1\nC2\n');
const OLD = block('core', 'be1ba97540b68c56', 'C1\nOLD\n');
const OLD_RULES = `mine\n\n${block('core', '6d3e610aaf815551', 'old rules\n', 'blank')}`;

test('R41: staleNotice gives the notice line for an unedited block whose digest is not the shipped one', () => {
  assert.equal(staleNotice(PATH, OLD, TEXTS), notice(PATH));
  assert.equal(staleNotice(PATH, `mine\n\n${OLD}below\n`, TEXTS), notice(PATH));
  assert.equal(staleNotice(PATH, block('core,style', 'cb477dddc15de845', 'C1\nC2\n'), TEXTS), notice(PATH));
});

test('R41: staleNotice is empty for a block a newer version wrote, and not for an older one', () => {
  assert.equal(staleNotice(PATH, OLD.replace('version=0.0.1', 'version=1.10.0'), TEXTS, [], '1.9.0'), '');
  assert.equal(staleNotice(PATH, OLD.replace('version=0.0.1', 'version=1.8.0'), TEXTS, [], '1.9.0'), notice(PATH));
  assert.equal(staleNotice(PATH, OLD.replace('version=0.0.1', 'version=99.0.0'), TEXTS), '');
});

test('R41: staleNotice is empty for a current block, whatever the options of the block', () => {
  assert.equal(staleNotice(PATH, CURRENT, TEXTS), '');
  assert.equal(staleNotice(PATH, `mine\n\n${CURRENT}`, TEXTS), '');
  assert.equal(staleNotice(PATH, block('core,style', 'b79790acd538564e', 'C1\nC2\n\nST\n'), TEXTS), '');
});

test('R41: staleNotice is empty for an edited block, an absent block, a missing file and a malformed one', () => {
  assert.equal(staleNotice(PATH, block('core', 'cb477dddc15de845', 'C1\nEDIT\n'), TEXTS), '');
  assert.equal(staleNotice(PATH, block('core', 'be1ba97540b68c56', 'C1\nEDIT\n'), TEXTS), '');
  assert.equal(staleNotice(PATH, 'mine\n', TEXTS), '');
  assert.equal(staleNotice(PATH, '', TEXTS), '');
  assert.equal(staleNotice(PATH, null, TEXTS), '');
  assert.equal(staleNotice(PATH, `a\n${END}\n`, TEXTS), '');
});

test('R41: staleNotice stays quiet when the digest of the shipped body is declined, and not for any other digest', () => {
  assert.equal(staleNotice(PATH, OLD, TEXTS, ['cb477dddc15de845']), '');
  assert.equal(staleNotice(PATH, OLD, TEXTS, ['0000000000000000', 'cb477dddc15de845']), '');
  assert.equal(staleNotice(PATH, OLD, TEXTS, ['be1ba97540b68c56']), notice(PATH));
  assert.equal(staleNotice(PATH, OLD, TEXTS, []), notice(PATH));
  // The declined digest is that of the body for the block's own options.
  assert.equal(staleNotice(PATH, block('core,style', 'cb477dddc15de845', 'C1\nC2\n'), TEXTS, ['cb477dddc15de845']), notice(PATH));
  assert.equal(staleNotice(PATH, block('core,style', 'cb477dddc15de845', 'C1\nC2\n'), TEXTS, ['b79790acd538564e']), '');
});

test('R41, R42: a block whose file changed line ending keeps its state, and a hand edit stays quiet', () => {
  assert.equal(staleNotice(PATH, crlf(OLD), TEXTS), notice(PATH));
  assert.equal(staleNotice(PATH, crlf(`mine\n\n${OLD}`), TEXTS), notice(PATH));
  assert.equal(staleNotice(PATH, crlf(CURRENT), TEXTS), '');
  assert.equal(staleNotice(PATH, crlf(block('core', 'cb477dddc15de845', 'C1\nEDIT\n')), TEXTS), '');
  assert.equal(staleNotice(PATH, crlf(OLD), TEXTS, ['cb477dddc15de845']), '');
});

function sandbox(fn) {
  return () => {
    const root = mkdtempSync(join(tmpdir(), 'rules-session-'));
    const s = { root, configDir: join(root, 'copilot'), home: join(root, 'home') };
    s.data = join(s.configDir, 'project-reimagine', 'rules');
    mkdirSync(s.configDir);
    mkdirSync(s.home);
    s.target = join(s.configDir, 'copilot-instructions.md');
    s.env = { COPILOT_HOME: s.configDir };
    s.spawn = (...argv) => spawnSync(process.execPath, [SCRIPT, ...argv],
      { env: { ...process.env, ...s.env, HOME: s.home, USERPROFILE: s.home }, encoding: 'utf8' });
    // The expected line has the path as JSON writes it: a backslash doubled.
    s.notice = () => notice(s.target.replace(/\\/g, '\\\\'));
    try { fn(s); } finally { rmSync(root, { recursive: true, force: true }); }
  };
}

test('R41: session-start prints the notice line and a newline for a stale block, writes nothing, and exits 0', sandbox((s) => {
  writeFileSync(s.target, OLD_RULES);
  const r = s.spawn('session-start');
  assert.equal(r.stdout, `${s.notice()}\n`);
  assert.equal(r.status, 0);
  assert.equal(existsSync(join(s.configDir, 'project-reimagine')), false);
  assert.deepEqual(readdirSync(s.configDir), ['copilot-instructions.md']);
}));

test('R41: session-start prints the literal notice with the path of the target', sandbox((s) => {
  writeFileSync(s.target, OLD_RULES);
  const r = s.spawn('session-start');
  const parsed = JSON.parse(r.stdout);
  assert.deepEqual(Object.keys(parsed), ['additionalContext']);
  assert.equal(parsed.additionalContext, `rules: the house rules in ${s.target} are older than this plugin's; tell the user that /rules updates them`);
}));

test('R41: session-start prints nothing for a current block made by plan and apply', sandbox((s) => {
  const planned = s.spawn('plan');
  assert.equal(planned.status, 0);
  assert.equal(s.spawn('apply', planned.stdout.match(/^plan: ([0-9a-f]{12})$/m)?.[1]).status, 0);
  const r = s.spawn('session-start');
  assert.equal(r.stdout, '');
  assert.equal(r.status, 0);
}));

test('R41: session-start prints nothing after the stale text is declined', sandbox((s) => {
  writeFileSync(s.target, OLD_RULES);
  assert.equal(s.spawn('session-start').stdout, `${s.notice()}\n`);
  const planned = s.spawn('plan');
  assert.equal(planned.status, 0);
  assert.equal(s.spawn('decline', planned.stdout.match(/^plan: ([0-9a-f]{12})$/m)?.[1]).status, 0);
  const r = s.spawn('session-start');
  assert.equal(r.stdout, '');
  assert.equal(r.status, 0);
}));

test('R41: session-start exits 0 and prints nothing when it is given an argument, as a folder in the source form', sandbox((s) => {
  writeFileSync(s.target, OLD_RULES);
  const r = s.spawn('session-start', s.data);
  assert.equal(r.stdout, '');
  assert.equal(r.status, 0);
  assert.equal(existsSync(s.data), false);
}));

test('R41: session-start exits 0 and prints nothing when rules-state.json cannot be parsed', sandbox((s) => {
  writeFileSync(s.target, OLD_RULES);
  mkdirSync(s.data, { recursive: true });
  writeFileSync(join(s.data, 'rules-state.json'), '{ not json');
  const r = s.spawn('session-start');
  assert.equal(r.stdout, '');
  assert.equal(r.status, 0);
  assert.deepEqual(readdirSync(s.data), ['rules-state.json']);
}));

test('R41: session-start exits 0 and prints nothing when COPILOT_HOME does not exist, and creates nothing', sandbox((s) => {
  s.env.COPILOT_HOME = join(s.root, 'missing');
  mkdirSync(join(s.home, '.copilot'));
  writeFileSync(join(s.home, '.copilot', 'copilot-instructions.md'), OLD_RULES);
  const r = s.spawn('session-start');
  assert.equal(r.stdout, '');
  assert.equal(r.status, 0);
  assert.equal(existsSync(join(s.root, 'missing')), false);
}));

test('R41: session-start never creates the data directory or a lock, and does not wait for a held lock', sandbox((s) => {
  writeFileSync(s.target, OLD_RULES);
  assert.equal(s.spawn('session-start').status, 0);
  assert.equal(existsSync(s.data), false);
  mkdirSync(s.data, { recursive: true });
  writeFileSync(join(s.data, 'rules-state.json'), '{"created":false,"declined":[]}\n');
  const quiet = s.spawn('session-start');
  assert.equal(quiet.stdout, `${s.notice()}\n`);
  assert.deepEqual(readdirSync(s.data), ['rules-state.json']);
  mkdirSync(join(s.data, 'rules.lock'));
  const started = Date.now();
  const held = s.spawn('session-start');
  // A step that waits for the lock gives up after about ten seconds.
  assert.ok(Date.now() - started < 5000);
  assert.equal(held.stdout, `${s.notice()}\n`);
  assert.equal(held.status, 0);
  assert.deepEqual(readdirSync(s.data).sort(), ['rules-state.json', 'rules.lock']);
}));

test('R41: main returns the notice as one output line for a stale block, and none otherwise', sandbox((s) => {
  const run = () => main(['session-start'], { env: s.env, home: s.home });
  assert.deepEqual(run(), []);
  writeFileSync(s.target, OLD_RULES);
  assert.deepEqual(run(), [s.notice()]);
  assert.equal(existsSync(s.data), false);
}));

test('R41: main reads the state under the data folder of the config folder, and nowhere else', sandbox((s) => {
  const run = () => main(['session-start'], { env: s.env, home: s.home });
  writeFileSync(s.target, OLD_RULES);
  mkdirSync(join(s.home, '.copilot', 'project-reimagine', 'rules'), { recursive: true });
  writeFileSync(join(s.home, '.copilot', 'project-reimagine', 'rules', 'rules-state.json'), '{"declined":["a237b27d9f302fc1"]}\n');
  assert.deepEqual(run(), [s.notice()]);
  mkdirSync(s.data, { recursive: true });
  writeFileSync(join(s.data, 'rules-state.json'), '{"declined":["a237b27d9f302fc1"]}\n');
  assert.deepEqual(run(), []);
}));

test('R41: session-start runs when its path goes through a symlink, as under a linked ~/.copilot', sandbox((s) => {
  // A junction on Windows, which needs no extra rights; the type is ignored elsewhere.
  const linked = join(s.root, 'linked');
  symlinkSync(join(SCRIPT, '..', '..'), linked, 'junction');
  try {
    writeFileSync(s.target, OLD_RULES);
    const r = spawnSync(process.execPath, [join(linked, 'scripts', 'rules.mjs'), 'session-start'],
      { env: { ...process.env, ...s.env, HOME: s.home, USERPROFILE: s.home }, encoding: 'utf8' });
    assert.equal(r.stdout, `${s.notice()}\n`);
    assert.equal(r.status, 0);
  } finally {
    unlinkSync(linked);
  }
}));
