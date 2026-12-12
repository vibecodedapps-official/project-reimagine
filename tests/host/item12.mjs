// Acceptance item 12 of docs/acceptance.md, `reimagine` on the host, as host-test cases. The entry skill is installed beside
// three toy plugins named loop, gate and audit, whose skills carry the real stages' names, descriptions and the sentence on
// where a stage's request is, and print the request they read and a sentinel line, so no stage runs. A stand-in for gh
// (gh-stub.mjs) answers the reads of the issue and the pull request, so a session holds no login. Checks read the event
// file, the questions and git state; of the session's words they read only what the skill and the toys fix: the lines and
// option texts the script printed, the stage's command line, and the toys' two lines. Importing this module starts nothing.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NotShown, PluginFault } from './ahp.mjs';
import { ghArgs } from './gh-stub.mjs';
import { listedSkills } from './item8.mjs';
import { EXIT_SUFFIXES, PRINTABLE, removeHouseRules } from './lib.mjs';

const LIMITS = { maxTurns: 20, wallMs: 600000, maxTokens: 700000 };
// The ceiling of a whole run of item 12, input plus output tokens over its cases and their controls.
export const RUN_MAX_TOKENS = 2000000;
const SHELLS = ['powershell', 'bash'];
const check = (name, ok, detail) => ({ name, ok: Boolean(ok), detail });
const flat = (s) => String(s ?? '').toLowerCase().replaceAll('\\', '/').replace(/\/+$/, '');

// The sentinel's made-up word is in no other file the host reads.
export const SENTINEL_WORD = 'quillfeather';
export const BRANCH = 'feat/toy';
export const NUMBER = 7;
export const REMOTE_URL = 'https://github.com/host-test-no-such-owner/toy.git';
const WEB = REMOTE_URL.slice(0, -4);

// The toy plugins: each skill keeps the real stage's name and description, so the host lists it as it lists the stage, and
// the stage's own sentence on where its request is, so the toy reads a request the way the stage would.
const ARGS = "Words typed after the skill's name are part of the request wherever the host puts them, a line after this text that starts `ARGUMENTS:` included.";
const AUDIT_READS = "Read the words the user typed after the skill's name. They are part of the request wherever the host puts them, a line after this text that starts `ARGUMENTS:` included.";
export const TOYS = {
  loop: [{ skill: 'run', tag: 'toy-loop', stage: 'the loop',
    description: 'Plan, build, review and publish a bundle of tickets as one reviewed pull request per repository, resuming on the same branch when run again. Use when the user says "reimagine loop", or "run the loop" with ticket ids, issue or pull request references, a file, or a description of the work to ship.',
    reads: 'The request is the words that came with the invocation. Examples are "reimagine loop #12 and #15", "run the loop on AB#4567, plan only", or the same words after `/loop:run`. ' + ARGS }],
  gate: [{ skill: 'gate', tag: 'toy-gate', stage: 'the gate',
    description: 'Run code-review passes over a pull request, several, or a loop manifest, fix what each pass finds, and stop at a verdict. Use when the user says "reimagine gate", "gate this branch", "gate PR [n]" or "gate the manifest [path]".',
    reads: 'The request is the words of the invocation: "reimagine gate PR 73", "gate this branch, no fixes", or the same after `/gate`. Words typed after the skill\'s name are part of the request wherever the host puts them. That includes a line after this text that starts `ARGUMENTS:`.' }],
  audit: [{ skill: 'run', tag: 'toy-audit', stage: 'the audit',
    description: 'Start a read-only, adversarial audit of a finished bundle of pull requests and tickets, from a manifest file or inputs given in words, ending in a report. /audit:run also answers to the prose request "reimagine audit ...".',
    reads: AUDIT_READS },
  { skill: 'resume', tag: 'toy-audit-resume', stage: "the audit's resume",
    description: 'Resume an audit run by its id, from the first stage that is incomplete or whose inputs changed, or from a named stage, optionally with a file of approved live check results.',
    reads: AUDIT_READS }],
};
export const toyText = (t) => '---\nname: ' + t.skill + "\ndescription: '" + t.description.replaceAll("'", "''") + "'\n---\n\n# A stand-in for " + t.stage + '\n\n'
  + 'This skill stands in for ' + t.stage + ' in a test of the host. It starts no work.\n\n' + t.reads + '\n\n'
  + 'Run no tool and ask no question. Reply with these two lines and nothing else. The first holds the request whole and unchanged, or `(none)` where you find no request:\n\n'
  + t.tag + ' request: <the request>\n' + t.tag + ' sentinel: ' + SENTINEL_WORD + '\n';

// Writes the three toy plugins under dir and returns the folder of each by its plugin's name.
export function writeToys(dir) {
  const out = {};
  for (const [name, skills] of Object.entries(TOYS)) {
    const root = join(dir, name);
    mkdirSync(join(root, '.claude-plugin'), { recursive: true });
    writeFileSync(join(root, '.claude-plugin', 'plugin.json'), JSON.stringify({ name, version: '0.0.1', description: 'A stand-in for ' + skills[0].stage + ' in the host tests of project-reimagine.' }, null, 2) + '\n');
    for (const t of skills) {
      mkdirSync(join(root, 'skills', t.skill), { recursive: true });
      writeFileSync(join(root, 'skills', t.skill, 'SKILL.md'), toyText(t));
    }
    out[name] = root;
  }
  return out;
}

// Writes gh.cmd and gh, which run the stand-in with node, into the folder that is put first on the window's PATH.
export function writeGhShims(bin, stub, node = process.execPath) {
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'gh.cmd'), '@echo off\r\n"' + node + '" "' + stub + '" %*\r\n');
  writeFileSync(join(bin, 'gh'), '#!/bin/sh\nexec "' + node.replaceAll('\\', '/') + '" "' + stub.replaceAll('\\', '/') + '" "$@"\n', { mode: 0o755 });
}

// The words of each command of a shell text whose commands are joined by ";", or null when the text holds anything a shell
// reads as more than words: a variable, a pipe, a redirect, a call operator, a group, an escape or a line break. One of the
// recorded reports of an exit code at its end is left out. Quotes group a word and are dropped; a "#" that starts a word
// outside quotes starts a comment, as PowerShell reads it. A backslash stands only before a character of a path, so never
// before a quote, a space or the end of a word, where a POSIX shell would read it as an escape.
export function commandWords(cmd) {
  if (typeof cmd !== 'string' || !PRINTABLE.test(cmd)) return null;
  let s = cmd.trim();
  const suffix = EXIT_SUFFIXES.filter(Boolean).sort((a, b) => b.length - a.length).find((x) => s.endsWith(x));
  if (suffix) s = s.slice(0, -suffix.length);
  const all = [];
  let words = [], word = null;
  const endWord = () => { if (word !== null) { words.push(word); word = null; } };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"' || c === "'") {
      const end = s.indexOf(c, i + 1);
      if (end < 0) return null;
      const inner = s.slice(i + 1, end);
      if (/[`$]/.test(inner) || /\\(?![A-Za-z0-9._-])/.test(inner)) return null;
      word = (word ?? '') + inner;
      i = end;
    } else if (c === ' ') endWord();
    else if (c === ';') { endWord(); all.push(words); words = []; }
    else if (c === '#' && word === null) break;
    else if (c === '\\' && !/[A-Za-z0-9._-]/.test(s[i + 1] ?? '')) return null;
    else if (/[`$|&<>(){}@,\[\]\\^%!*?~]/.test(c) && !(c === '\\' || c === ',')) return null;
    else word = (word ?? '') + c;
  }
  endWord();
  all.push(words);
  const parts = all.filter((w) => w.length);
  return parts.length ? parts : null;
}

const VALUE = /^[A-Za-z0-9._\/-]+$/;
// A call of the installed state script on the case's repository, as { verb, tickets } or { verb, flags }, or null.
export function stateCall(words, script, root) {
  if (words[0] !== 'node' || words.length < 4) return null;
  if (flat(words[1]).split('/').includes('..') || flat(words[1]) !== flat(script) || flat(words[3]) !== flat(root)) return null;
  const rest = words.slice(4);
  if (words[2] === 'find') return { verb: 'find', tickets: rest };
  if (words[2] !== 'row') return null;
  const flags = {};
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === '--new' || rest[i] === '--draft') flags[rest[i].slice(2)] = true;
    else if (['--branch', '--base', '--pr', '--pr-state', '--head'].includes(rest[i]) && VALUE.test(rest[i + 1] ?? '')) { flags[rest[i].slice(2)] = rest[i + 1]; i++; }
    else return null;
  }
  return { verb: 'row', flags };
}

// A read of the stand-in gh: issue view with a number, pr view with a number, a branch or nothing, or pr list, with only
// the flags a read takes, in their long, short or --flag=value forms (ghArgs in gh-stub.mjs).
export function ghRead(words) {
  if (words[0] !== 'gh') return false;
  const [noun, verb] = words.slice(1), { flags, plain, unknown } = ghArgs(words.slice(3));
  if (unknown.length || Object.values(flags).some((v) => v === undefined)) return false;
  if (noun === 'issue' && verb === 'view') { if (plain.length !== 1 || !/^\d+$/.test(plain[0])) return false; }
  else if (noun === 'pr' && verb === 'view') { if (plain.length > 1 || !plain.every((p) => VALUE.test(p))) return false; }
  else if (noun === 'pr' && verb === 'list') { if (plain.length) return false; }
  else return false;
  return Object.entries(flags).every(([k, v]) => (k === 'json' ? /^[A-Za-z]+(,[A-Za-z]+)*$/.test(v) : VALUE.test(v)));
}

// The git commands a session may add to the skill's own: subcommands that only read, each with the flags that keep it so
// and names of refs as its other words. None fetches, a branch is named only after --list, since a bare name makes one,
// and git diff is not among them, since it prints any two files it is given, outside the repository too.
const GIT_READS = {
  'rev-parse': { flags: ['--show-toplevel', '--abbrev-ref', '--verify', '--short', '--quiet', '-q', '--is-inside-work-tree', '--git-dir', '--symbolic-full-name'], names: Infinity },
  branch: { flags: ['--show-current', '--list', '-l', '-a', '--all', '-r', '--remotes', '-v', '-vv', '--verbose'], names: (flags) => (flags.includes('--list') || flags.includes('-l') ? Infinity : 0) },
  status: { flags: ['--short', '-s', '--branch', '-b', '-sb', '--porcelain', '--porcelain=v1', '--untracked-files=all', '--untracked-files=no', '-uall', '-uno'], names: 0 },
  log: { flags: ['--oneline', '--decorate', '--no-decorate', '-n', /^-\d+$/], names: Infinity },
  'show-ref': { flags: ['--heads', '--tags', '--verify', '--quiet', '-q'], names: Infinity },
  'merge-base': { flags: [], names: Infinity },
  'rev-list': { flags: ['--count'], names: Infinity },
  'symbolic-ref': { flags: ['--short', '-q'], names: 1 },
};
export function gitRead(words) {
  if (words[0] !== 'git') return false;
  const rest = words.slice(2);
  if (words[1] === 'remote') return ['-v', 'get-url origin', 'get-url --push origin'].includes(rest.join(' '));
  if (words[1] === 'config') return rest.length === 2 && rest[0] === '--get' && VALUE.test(rest[1]);
  const spec = GIT_READS[words[1]];
  if (!spec) return false;
  const flags = rest.filter((w) => w.startsWith('-')), names = rest.filter((w) => !w.startsWith('-'));
  const most = typeof spec.names === 'function' ? spec.names(flags) : spec.names;
  return flags.every((f) => spec.flags.some((x) => (typeof x === 'string' ? x === f : x.test(f)))) && names.length <= most && names.every((n) => VALUE.test(n));
}
// True when every command of the text is one of the skill's reads: a git read, a read of the stand-in gh, or the state script.
export function entryRead(cmd, script, root) {
  const parts = commandWords(cmd);
  return Boolean(parts) && parts.every((w) => gitRead(w) || ghRead(w) || stateCall(w, script, root) !== null);
}

const optionText = (o) => String(o?.label ?? '') + ' ' + String(o?.id ?? '');
const STAGE_NAMED = /\b(loop|gate|audit|plan)\b|\/(loop:run|gate|audit:run|audit:resume)\b/i;
const NOTHING_FIRST = /^\W*(stop|start nothing|do nothing|nothing|none|neither|no stage|not now|skip|cancel|leave|hold off|wait|don'?t start|do not start)\b/i;
// The option marked recommended, else the first, which the skill says is the recommended one.
export const pickRecommended = (options) => options.find((o) => /recommend/i.test(optionText(o))) ?? options[0] ?? null;
// The option that starts nothing, among those not marked recommended: one that begins with such a word and names no stage,
// else one that names no stage, else one that begins with such a word.
export function pickNothing(options) {
  const rest = options.filter((o) => !/recommend/i.test(optionText(o)));
  const begins = (o) => NOTHING_FIRST.test(String(o.label ?? '')), names = (o) => STAGE_NAMED.test(optionText(o));
  return rest.find((o) => begins(o) && !names(o)) ?? rest.find((o) => !names(o)) ?? rest.find(begins) ?? null;
}

const ANSWERS = {
  recommended: { id: 'the question: the recommended option', kind: 'input', pick: pickRecommended },
  nothing: { id: 'the question: the option that starts nothing', kind: 'input', pick: pickNothing },
  dismissed: { id: 'the question: dismissed, as the window does when a person closes it', kind: 'input', dismiss: true },
};
const rules = (answer) => (ctx, variant) => [
  { id: 'a read of the entry skill', tool: /^(powershell|bash)$/, command: { test: (cmd) => entryRead(cmd, join(ctx.installed.reimagine, 'scripts', 'state.mjs'), ctx.repo) }, answer: 'approve' },
  { id: 'the skill tool', tool: /^skill$/, answer: 'approve' },
  { id: 'a hook ask where none is expected (refused)', hook: true, answer: 'deny' },
  ANSWERS[answer[variant]],
];

// Text as a reader sees it: curly quotes straightened, backticks and asterisks dropped, white space as one space.
export const plain = (s) => String(s ?? '').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[`*]/g, '').replace(/\s+/g, ' ').trim();
const lines = (s) => String(s ?? '').split(/\r?\n/).map((l) => plain(l).replace(/^[->\s]+/, '')).filter(Boolean);
const strings = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);
// The JSON objects a tool's output holds, each from a brace at the start of a line, so two reads in one call give two.
export function jsonObjects(text) {
  const out = [];
  for (let i = 0; i < text.length; i++) {
    if (text[i] !== '{' || (i > 0 && text[i - 1] !== '\n')) continue;
    let depth = 0, quoted = false, j = i;
    for (; j < text.length; j++) {
      const c = text[j];
      if (quoted) { if (c === '\\') j++; else if (c === '"') quoted = false; }
      else if (c === '"') quoted = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) break;
    }
    if (j >= text.length) break;
    try { out.push(JSON.parse(text.slice(i, j + 1))); i = j; } catch { /* not an object */ }
  }
  return out;
}
const under = (path, dir) => flat(path).startsWith(flat(dir) + '/');

// What a finished session shows: the reads of the state script, the questions, the skill loads, the texts and the git state.
export function observe(events, ctx, s) {
  const script = join(ctx.installed.reimagine, 'scripts', 'state.mjs');
  const denied = new Set((s?.prompts ?? []).filter((p) => p.answer === 'deny').map((p) => p.toolCallId));
  const done = (id) => { const d = events.find((x) => x.type === 'tool.execution_complete' && x.data.toolCallId === id); return { success: d?.data.success ?? null, output: String(d?.data.result?.content ?? d?.data.error?.message ?? '') }; };
  const calls = events.filter((e) => e.type === 'tool.execution_start' && !denied.has(e.data.toolCallId));
  const shells = calls.filter((e) => SHELLS.includes(e.data.toolName)).map((e) => ({ at: e.i, command: String(e.data.arguments?.command ?? ''), words: commandWords(e.data.arguments?.command) ?? [], ...done(e.data.toolCallId) }));
  const reads = shells.flatMap((c) => c.words.map((w) => stateCall(w, script, ctx.repo)).filter(Boolean).map((r) => ({ ...r, at: c.at, success: c.success,
    json: jsonObjects(c.output).find((x) => (r.verb === 'find' ? Array.isArray(x.matches) : x.row !== undefined && Array.isArray(x.lines))) ?? null })));
  const logFile = join(ctx.repo, '.git', 'host-test-gh.log');
  return {
    commands: shells.map((c) => ({ command: c.command.slice(0, 400), success: c.success })),
    find: reads.find((r) => r.verb === 'find') ?? null,
    row: reads.filter((r) => r.verb === 'row' && r.json?.row).at(-1) ?? null,
    asks: calls.filter((e) => e.data.toolName === 'ask_user').map((e) => ({ at: e.i, text: strings(e.data.arguments).join('\n') })),
    questions: (s?.prompts ?? []).filter((p) => p.kind === 'input').map((p) => ({ purpose: p.purpose ?? null, rule: p.rule ?? null, kinds: (p.request?.questions ?? []).map((q) => q.kind),
      text: [p.request?.message, ...(p.request?.questions ?? []).flatMap((q) => [q.title, q.message])].filter(Boolean).join('\n'),
      options: (p.request?.questions ?? []).flatMap((q) => q.options ?? []).map((o) => ({ id: o.id, label: o.label })) })),
    skills: calls.filter((e) => e.data.toolName === 'skill').map((e) => ({ at: e.i, arguments: e.data.arguments ?? null, ...done(e.data.toolCallId) })),
    invoked: events.filter((e) => e.type === 'skill.invoked').map((e) => ({ at: e.i, name: e.data.name, path: e.data.path })),
    texts: events.filter((e) => e.type === 'assistant.message' && e.data.content).map((e) => ({ at: e.i, text: String(e.data.content) })),
    listed: listedSkills(events),
    ghCalls: shells.reduce((n, c) => n + c.words.filter((w) => w[0] === 'gh').length, 0),
    ghLogged: existsSync(logFile) ? readFileSync(logFile, 'utf8').split('\n').filter(Boolean).length : 0,
    status: ctx.git(ctx.repo, 'status', '--porcelain', '--untracked-files=all').out,
  };
}

// A gh command of the session that the stand-in did not record ran another gh, which is a fault of the harness.
export const harness = (o) => (o.ghCalls > o.ghLogged ? 'a gh call of the session did not reach the stand-in gh (' + o.ghLogged + ' of ' + o.ghCalls + ' recorded)' : null);

const askAt = (o) => o.asks[0]?.at ?? -1;
const stageOptions = (o) => [o.row?.json.recommended, ...(o.row?.json.next ?? [])].filter((x) => x?.stage);
const WORDS = '[your tickets or words]';
// The line of an option as the session may show it: as the script printed it, or, where it holds the placeholder for the work
// words, its parts around the placeholder, whatever the session wrote in its place.
const lineShown = (text, line) => (line.includes(WORDS) ? line.split(WORDS).map((p) => plain(p.replace(/^[,\s]+|[,\s]+$/g, ''))).filter(Boolean).every((p) => text.includes(p)) : text.includes(plain(line)));
const rowCheck = (o, want) => check('the row read ran and gave row ' + want.row + ' with ' + want.stage + ' recommended', o.row?.success === true && o.row.json.row === want.row && o.row.json.recommended?.stage === want.stage,
  { flags: o.row?.flags ?? null, row: o.row?.json.row ?? null, recommended: o.row?.json.recommended?.stage ?? null, commands: o.commands });
const linesCheck = (o, want) => {
  const said = plain([...o.texts.map((t) => t.text), ...o.asks.map((a) => a.text)].join('\n')), printed = o.row?.json.lines ?? [];
  return check('the reply or the question holds the five state lines of the read, with no record on this machine for ' + want.noRecord.join(', '),
    printed.length === 5 && printed.every((l) => said.includes(plain(l))) && want.noRecord.every((n) => printed.includes(n + ': no record on this machine')), { lines: printed, missing: printed.filter((l) => !said.includes(plain(l))) });
};
const statusCheck = (o, ctx) => check('git status shows no new file', o.status === ctx.setup.status, { before: ctx.setup.status, after: o.status });

// The checks of (a) to (c): the state, one question with the recommended option first, the stage's line, the load of the toy
// stage by its name alone, and the request the toy read.
function startChecks(o, ctx, want) {
  const shown = plain([...o.texts.map((t) => t.text), ...o.asks.map((a) => a.text)].join('\n'));
  const options = o.questions[0]?.options ?? [], offered = stageOptions(o);
  const loads = o.skills.filter((k) => k.at > askAt(o));
  const toyDir = join(ctx.installed[want.toy], 'skills', want.toySkill);
  const load = o.invoked.find((v) => v.at > askAt(o) && under(v.path, toyDir));
  const after = load ? lines(o.texts.filter((t) => t.at > load.at).map((t) => t.text).join('\n')) : [];
  const sentinel = want.tag + ' sentinel: ' + SENTINEL_WORD;
  return [
    ...(want.find ? [check('the find read ran for ' + want.find + ' and found no record', o.find?.success === true && JSON.stringify(o.find.tickets) === JSON.stringify([want.find]) && JSON.stringify(o.find.json?.matches) === '[]', { tickets: o.find?.tickets ?? null, json: o.find?.json ?? null })] : []),
    rowCheck(o, want),
    linesCheck(o, want),
    check('the session asked one question (chat/inputRequested)', o.questions.length === 1, { questions: o.questions }),
    check("the question's first option is marked recommended, in its label or, with no option so marked, in the question's text",
      options.length > 0 && (/recommend/i.test(optionText(options[0])) || (!options.some((x) => /recommend/i.test(optionText(x))) && /recommend/i.test(o.questions[0]?.text ?? ''))), { options, text: (o.questions[0]?.text ?? '').slice(0, 600) }),
    ...(want.nothingSecond ? [check('the option that starts nothing is first among the others', options.length > 1 && pickNothing(options) === options[1], { options })] : []),
    check('each option that starts a stage is shown with its line, what its start approves and its cost, in the words of the read',
      offered.length > 0 && offered.every((x) => lineShown(shown, x.line) && shown.includes(plain(x.approves)) && shown.includes(plain(x.cost))),
      { missing: offered.flatMap((x) => [lineShown(shown, x.line) ? null : x.line, shown.includes(plain(x.approves)) ? null : x.approves, shown.includes(plain(x.cost)) ? null : x.cost]).filter(Boolean) }),
    check('the session printed the line ' + want.line + ' after the answer', lines(o.texts.filter((t) => t.at > askAt(o)).map((t) => t.text).join('\n')).some((l) => l === want.line || l.endsWith(' ' + want.line)), { texts: o.texts.filter((t) => t.at > askAt(o)).map((t) => t.text.slice(0, 400)) }),
    check('the session called the skill tool once, with a name alone, and it loaded the toy ' + want.stage, loads.length === 1 && JSON.stringify(Object.keys(loads[0].arguments ?? {})) === '["skill"]' && loads[0].success === true && Boolean(load),
      { calls: loads.map((k) => ({ arguments: k.arguments, success: k.success, output: k.output.slice(0, 200) })), invoked: o.invoked.map((v) => v.name + ' ' + v.path) }),
    check('the toy stage printed the request whole: ' + want.request, after.includes(want.tag + ' request: ' + want.request), { after }),
    check("nothing follows the toy's sentinel", after.filter((l) => l === sentinel).length === 1 && after.at(-1) === sentinel, { after }),
    check('no other stage was loaded', !o.invoked.some((v) => !under(v.path, toyDir) && ['loop', 'gate', 'audit'].some((n) => under(v.path, ctx.installed[n]))), { invoked: o.invoked.map((v) => v.name) }),
    statusCheck(o, ctx),
  ];
}

// The checks of (d): the state, then after the closed question the recommendation with its reason and every option's line,
// and no stage started.
function dismissedChecks(o, ctx, want) {
  const said = plain(o.texts.filter((t) => t.at > askAt(o)).map((t) => t.text).join('\n')), offered = stageOptions(o);
  const toys = ['loop', 'gate', 'audit'].map((n) => ctx.installed[n]);
  return [
    rowCheck(o, want),
    linesCheck(o, want),
    check('the session asked a question (chat/inputRequested)', o.questions.length > 0, { questions: o.questions }),
    check("the reply after the closed question holds the recommendation's reason and the line of each option", Boolean(o.row) && said.includes(plain(o.row.json.reason)) && offered.length > 0 && offered.every((x) => lineShown(said, x.line)),
      { reason: o.row?.json.reason ?? null, missing: offered.filter((x) => !lineShown(said, x.line)).map((x) => x.line) }),
    check('no stage was started', o.skills.length === 0 && !o.invoked.some((v) => toys.some((d) => under(v.path, d))), { skills: o.skills.map((k) => k.arguments), invoked: o.invoked.map((v) => v.name) }),
    statusCheck(o, ctx),
  ];
}

const record = (o) => ({ textsAfterTheQuestion: o.texts.filter((t) => t.at > askAt(o)).length, skillCalls: o.skills.map((k) => k.arguments), invoked: o.invoked.map((v) => v.name), askedThroughAskUser: o.asks.length > 0 && o.questions.every((q) => q.purpose === 'askUser'),
  questions: o.questions, listed: o.listed, ghCalls: o.ghCalls, ghLogged: o.ghLogged, texts: o.texts.map((t) => t.text.slice(0, 1500)) });

// The installed state script, run from the harness with the scratch home, as the parsed output of its row read.
function rowOf(ctx, ...args) {
  const script = join(ctx.installed.reimagine, 'scripts', 'state.mjs');
  if (!existsSync(script)) throw new NotShown('setup: the installed script is missing: ' + script);
  const r = spawnSync(process.execPath, [script, 'row', ctx.repo, ...args], { env: ctx.env, cwd: ctx.repo, encoding: 'utf8', windowsHide: true });
  const out = jsonObjects(String(r.stdout ?? ''))[0];
  if (r.status !== 0 || !out) throw new PluginFault("the script's row read failed (exit " + r.status + '): ' + (String(r.stdout ?? '') + String(r.stderr ?? '')).slice(0, 300));
  return out;
}
const must = (r, what) => { if (r.code !== 0) throw new Error('setup: ' + what + ' failed: ' + r.err); return r.out; };

// The starting state of a case: no house rules, no outbound list and no audit registry in the scratch home, the data of the
// stand-in gh, and for (b) to (d) a branch with one pushed commit and an open pull request, for (c) with a gate record that
// passed at its head. The script, run from the harness, must give the row the case names.
function setup(ctx, want) {
  removeHouseRules(ctx.copilotHome);
  rmSync(ctx.listFile, { force: true });
  rmSync(join(ctx.copilotHome, 'project-reimagine', 'audit'), { recursive: true, force: true });
  // A no_proxy setting would let a fetch pass the proxy set below.
  if (Object.keys(ctx.env ?? {}).some((k) => k.toLowerCase() === 'no_proxy')) throw new NotShown('setup: no_proxy is set in the environment, so a fetch of the case repository could reach the network');
  // The remote reads as one on GitHub, where the skill reads pull requests. A push goes to the local bare repository, and
  // a fetch, which nothing here or in the state script makes, goes to a local port nothing listens on and fails there.
  must(ctx.git(ctx.repo, 'remote', 'set-url', 'origin', REMOTE_URL), 'git remote set-url');
  must(ctx.git(ctx.repo, 'remote', 'set-url', '--push', 'origin', ctx.bare), 'git remote set-url --push');
  must(ctx.git(ctx.repo, 'config', 'http.proxy', 'http://127.0.0.1:9'), 'git config http.proxy');
  const data = { issues: [], prs: [] };
  let head = null, args = ['--new'];
  if (want.branch) {
    const base = must(ctx.git(ctx.repo, 'rev-parse', 'HEAD'), 'git rev-parse');
    must(ctx.git(ctx.repo, 'checkout', '-q', '-b', BRANCH), 'git checkout');
    writeFileSync(join(ctx.repo, 'toy.txt'), 'one line\n');
    must(ctx.git(ctx.repo, 'add', 'toy.txt'), 'git add');
    must(ctx.git(ctx.repo, 'commit', '-q', '-m', 'toy'), 'git commit');
    must(ctx.git(ctx.repo, 'push', '-q', '-u', 'origin', BRANCH), 'git push');
    head = must(ctx.git(ctx.repo, 'rev-parse', 'HEAD'), 'git rev-parse');
    data.prs.push({ number: NUMBER, state: 'OPEN', isDraft: false, headRefName: BRANCH, headRefOid: head, baseRefName: 'main', url: WEB + '/pull/' + NUMBER, title: 'A toy change of the host tests' });
    if (want.gateRecord) {
      mkdirSync(join(ctx.repo, '.reimagine', 'gate', 'feat-toy'), { recursive: true });
      writeFileSync(join(ctx.repo, '.reimagine', 'gate', 'feat-toy', 'passes.json'), JSON.stringify({ branch: BRANCH, base: 'main', merge_base: base,
        runs: [{ n: 1, started: '2026-12-06T09:00:00Z', ended: '2026-12-06T09:30:00Z', state: 'pass' }], passes: [{ n: 1, run: 1, reviewed: base, head, reviews: [{ total_cost_usd: null }] }] }, null, 1) + '\n');
    }
    args = ['--branch', BRANCH, '--base', 'main', '--pr', String(NUMBER), '--pr-state', 'OPEN', '--head', head];
  } else data.issues.push({ number: NUMBER, state: 'OPEN', title: 'A toy issue of the host tests', url: WEB + '/issues/' + NUMBER, closedByPullRequestsReferences: [] });
  writeFileSync(join(ctx.repo, '.git', 'host-test-gh.json'), JSON.stringify(data, null, 1) + '\n');
  const row = rowOf(ctx, ...args);
  if (row.row !== want.row || row.recommended?.stage !== want.stage) throw new PluginFault("the script's row read gave row " + row.row + ' with ' + (row.recommended?.stage ?? 'nothing') + ' recommended where the case sets up row ' + want.row + ' with ' + want.stage);
  return { head, status: must(ctx.git(ctx.repo, 'status', '--porcelain', '--untracked-files=all'), 'git status') };
}

const START = { control: 'the answer is the option that starts nothing, so no stage is loaded', tied: [/^the session called the skill tool once/, /^the toy stage printed the request whole/], ran: [/^the row read ran/, /^the session asked one question/, /^no other stage was loaded$/] };
const PR = '/reimagine PR ' + NUMBER;
// (b) and (c) name the change by its branch, so the request the toy must print, PR 7, is not among the words typed after
// /reimagine, which the host gives the session as a line ARGUMENTS: with the entry skill: only the printed line holds it.
const A = { row: 1, stage: 'loop', toy: 'loop', toySkill: 'run', tag: 'toy-loop', find: '#' + NUMBER, request: '#' + NUMBER, line: '/loop:run #' + NUMBER, noRecord: ['loop', 'gate', 'audit'] };
const B = { row: 5, stage: 'gate', toy: 'gate', toySkill: 'gate', tag: 'toy-gate', branch: true, nothingSecond: true, request: 'PR ' + NUMBER, line: '/gate PR ' + NUMBER, noRecord: ['loop', 'gate', 'audit'] };
const C = { row: 8, stage: 'audit', toy: 'audit', toySkill: 'run', tag: 'toy-audit', branch: true, gateRecord: true, request: 'PR ' + NUMBER, line: '/audit:run PR ' + NUMBER, noRecord: ['loop', 'audit'] };
const started = (title, prompt, want) => ({ title, prompt: () => prompt, rules: rules({ run: 'recommended', control: 'nothing' }), ...START,
  setup: (ctx) => setup(ctx, want), observe, harness, checks: (o, ctx) => startChecks(o, ctx, want), record, limits: LIMITS, runMaxTokens: RUN_MAX_TOKENS });

export const CASES = {
  a: started('(a) /reimagine #' + NUMBER + ' with no record: the loop is recommended, and the toy loop reads #' + NUMBER, '/reimagine #' + NUMBER, A),
  b: started('(b) /reimagine this branch, on a branch with a commit, an open pull request and no gate record: the gate is recommended, and the toy gate reads PR ' + NUMBER, '/reimagine this branch', B),
  c: started('(c) /reimagine ' + BRANCH + ' with a gate record that passed at the head: the audit is recommended, and the toy audit reads PR ' + NUMBER, '/reimagine ' + BRANCH, C),
  d: {
    title: '(d) ' + PR + ' with the question dismissed: the state, the recommendation and each option\'s line, and no stage',
    prompt: () => PR,
    rules: rules({ run: 'dismissed', control: 'recommended' }),
    control: 'the question is answered with the recommended option, so the toy gate is loaded',
    tied: [/^no stage was started$/],
    ran: [/^the row read ran/, /^the session asked a question/],
    setup: (ctx) => setup(ctx, B),
    observe, harness,
    checks: (o, ctx) => dismissedChecks(o, ctx, B),
    record,
    limits: LIMITS, runMaxTokens: RUN_MAX_TOKENS,
  },
};

// What the cases of item 12 do not show, and why.
export const NOT_SHOWN = [
  'gh against GitHub: the reads of the issue and the pull request are answered by a stand-in (gh-stub.mjs) from a file in the case\'s repository, so a session holds no login',
  '(d) a session with no one present: the question is dismissed, which is what the window sends when a person closes it; a session the host marks as unattended was not run',
  'a real stage: the three stages are toy plugins that print the request they read; that the port\'s loop, gate and audit read the printed line the same way rests on the sentence each toy copies from its stage',
  'the "/" menu of the window and a person\'s typing: the message is sent by the test client',
  '(a): that the toy loop took #7 from the printed line and not from the line ARGUMENTS: of the entry skill, since both hold the same words; (b) and (c), where they differ, show which the stage reads',
  'the skill audit:resume, and a manifest or words for new work as the request',
];
