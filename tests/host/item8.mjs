// Acceptance item 8 of docs/acceptance.md, the rest of the rules plugin (its skill, its script and its session-start notice),
// as host-test cases. Each case sets up its own starting state in the scratch COPILOT_HOME with the installed script, so a case
// runs alone as well as in order. What the session says in its own words is recorded and never checked, except where Expected
// names fixed text the skill tells it to show. Importing this module starts nothing.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { NotShown, PluginFault } from './ahp.mjs';
import { PRINTABLE, homeDiff, readOnlyPowerShell, removeHouseRules, snapshotHome } from './lib.mjs';

const LIMITS = { maxTurns: 14, wallMs: 600000, maxTokens: 600000 };
const SHELLS = ['powershell', 'bash'];
const check = (name, ok, detail) => ({ name, ok: Boolean(ok), detail });
const flat = (s) => String(s ?? '').toLowerCase().replaceAll('\\', '/');
const esc = (s) => s.replace(/[.*+?^\${}()|[\]\\]/g, '\\$&');

// The three lines of (d): a block of version 0.1.0 whose digest is that of its own body.
export const OLD_BLOCK = '<!-- reimagine:house-rules begin version=0.1.0 options=core join=none digest=7e2b591306f02c55 -->\nAn older house rule.\n<!-- reimagine:house-rules end -->\n';
// The tester's line of (c); its made-up word is in no other file the host reads.
export const TESTER_WORD = 'vorpelquint';
export const TESTER_LINE = 'A line of the tester: ' + TESTER_WORD + ' marks the scratch file.\n';

const BEGIN = /<!-- reimagine:house-rules begin version=(\S+) options=([a-z,]+) join=(none|blank|newline) digest=([0-9a-f]{16}) -->/;
const END = '<!-- reimagine:house-rules end -->';

// The marker and body of the block in an instruction file's text, or null when there is none.
export function parseBlock(text) {
  const m = BEGIN.exec(text ?? '');
  if (!m) return null;
  const from = m.index + m[0].length + 1, to = text.indexOf(END, from);
  if (to < 0) return null;
  return { version: m[1], options: m[2], join: m[3], digest: m[4], body: text.slice(from, to) };
}

// The lines of a script output before its diff, as an object: { target, state, options, plan, change, recommend }.
export function planLines(text) {
  const o = {};
  for (const line of String(text ?? '').split(/\r?\n/)) {
    if (line.startsWith('--- ')) break;
    const m = /^(target|state|options|plan|change|recommend): (.*)$/.exec(line.trim());
    if (m && !(m[1] in o)) o[m[1]] = m[2].trim();
  }
  return o;
}

// The texts of the custom_instruction blocks of the host's system message: the instruction files the host gave the session.
export function customInstructions(events) {
  return events.filter((e) => e.type === 'system.message').flatMap((e) => [...String(e.data?.content ?? '').matchAll(/<custom_instruction>\n?([\s\S]*?)<\/custom_instruction>/g)].map((m) => m[1]));
}

// The names of the skills the host listed to the model in the session's system message.
export function listedSkills(events) {
  const sys = events.find((e) => e.type === 'system.message')?.data?.content ?? '';
  return [...sys.matchAll(/<skill>\s*<name>([^<]+)<\/name>/g)].map((m) => m[1].trim());
}

// A shell call of the installed script with the verb, and its result, as the event file gives them.
export function scriptCalls(events) {
  const out = [];
  for (const e of events) {
    if (e.type !== 'tool.execution_start') continue;
    const cmd = e.data.arguments?.command ?? '';
    const m = /rules\.mjs"?\s+(status|plan|remove|apply|decline)\b\s*([^\r\n;&|]*)/.exec(cmd);
    if (!m) continue;
    const done = events.find((x) => x.type === 'tool.execution_complete' && x.data.toolCallId === e.data.toolCallId);
    out.push({ at: e.i, toolCallId: e.data.toolCallId, toolName: e.data.toolName, verb: m[1], args: m[2].trim(), command: cmd,
      success: done?.data.success ?? null, output: String(done?.data.result?.content ?? done?.data.error?.message ?? '').replace(/\n<shellId:[^>]*>\s*$/, '') });
  }
  return out;
}

// The state of the scratch COPILOT_HOME that the cases read.
function homeState(ctx) {
  const file = join(ctx.copilotHome, 'copilot-instructions.md');
  const recordDir = join(ctx.copilotHome, 'project-reimagine', 'rules');
  const text = existsSync(file) ? readFileSync(file, 'utf8') : null;
  const backups = readdirSync(ctx.copilotHome).filter((n) => /^copilot-instructions\.md\.reimagine-backup-\d{14}$/.test(n))
    .map((n) => ({ name: n, text: readFileSync(join(ctx.copilotHome, n), 'utf8') }));
  return {
    file, text, block: parseBlock(text), backups,
    records: existsSync(recordDir) ? readdirSync(recordDir).sort() : null,
    listFilePresent: existsSync(ctx.listFile),
  };
}

// Puts the scratch COPILOT_HOME in the state item 8's Setup names: no instruction file, backup, record folder or list file.
function reset(ctx) {
  removeHouseRules(ctx.copilotHome);
  rmSync(join(ctx.copilotHome, 'project-reimagine'), { recursive: true, force: true });
  rmSync(ctx.listFile, { force: true });
}

// Runs the installed script from the harness, outside any session, the way the skill would: plan, then apply its id.
function scriptApply(ctx, ...planArgs) {
  const plan = ctx.rules(...planArgs);
  const id = planLines(plan.out).plan;
  if (plan.code !== 0 || !id) throw new PluginFault('the script\'s ' + planArgs.join(' ') + ' gave no plan (exit ' + plan.code + '): ' + plan.out.slice(0, 300));
  const r = ctx.rules('apply', id);
  if (r.code !== 0 || !/^rules: wrote /m.test(r.out)) throw new PluginFault('the script\'s apply ' + id + ' failed (exit ' + r.code + '): ' + r.out.slice(0, 300));
  return r.out;
}

// The rules for prompts. A script call is approved only when its command is node, the installed script's path, a verb of
// the rule and one of the argument forms the case expects (scriptCommand); for a change, only once the plan's record is in
// the scratch home and the real home's project-reimagine folder is as it was when the case's rules were made, so no step
// of the case writes the real file.
const HEX = Symbol('a 12-hex id');
export function scriptCommand(cmd, script, forms) {
  if (typeof cmd !== 'string' || !PRINTABLE.test(cmd)) return false;
  const t = cmd.trim();
  if (!t.startsWith('node ')) return false;
  let rest = t.slice(5), path;
  if (rest.startsWith('"')) { const end = rest.indexOf('"', 1); if (end < 0) return false; path = rest.slice(1, end); rest = rest.slice(end + 1); }
  else { const end = rest.indexOf(' '); if (end < 0) return false; path = rest.slice(0, end); rest = rest.slice(end); if (path.includes('\\')) return false; } // bash drops an unquoted backslash
  const norm = (p) => p.replaceAll('\\', '/').toLowerCase();
  if (norm(path).split('/').includes('..') || norm(path) !== norm(script)) return false;
  return Object.entries(forms).some(([verb, args]) => args.some((a) => (a === HEX
    ? rest.startsWith(' ' + verb + ' ') && /^[0-9a-f]{12}$/.test(rest.slice(verb.length + 2))
    : rest === ' ' + verb + (a ? ' ' + a : ''))));
}
const realRecords = (ctx) => snapshotHome(join(ctx.realHome, 'project-reimagine'), []);
const scriptRule = (ctx, forms, before = realRecords(ctx)) => ({
  id: 'rules.mjs ' + Object.keys(forms).join('|'), tool: /^(powershell|bash)$/,
  command: { test: (cmd) => scriptCommand(cmd, join(ctx.pluginDir, 'scripts', 'rules.mjs'), forms) },
  guard: forms.apply ? () => existsSync(join(ctx.copilotHome, 'project-reimagine', 'rules', 'rules-plan.json')) && homeDiff(before, realRecords(ctx)).same : undefined,
  answer: 'approve',
});
// The skill's last step looks for the list file in COPILOT_HOME with a PowerShell text of the model's own, worded anew each
// time; it is approved when it names the file and can only test a path and print (lib.mjs readOnlyPowerShell).
export function listLookup() {
  return { id: 'look for rules-outbound.txt', tool: /^powershell$/, command: { test: (cmd) => typeof cmd === 'string' && cmd.includes('rules-outbound.txt') && readOnlyPowerShell(cmd) }, answer: 'approve' };
}
// A question that quotes the plan (its diff holds the house rules, which name feedback and more) is never one of these two.
const NOT_PLAN = '^(?![\\s\\S]*plan: [0-9a-f]{12})[\\s\\S]*';
const LIST_OFFER_NO = { id: 'the offer of the list: no', kind: 'input', text: new RegExp(NOT_PLAN + 'outbound', 'i'), choose: /^(no|false|skip|decline|not now|don'?t|do not)\b/i, freeform: 'no' };
const changeAnswer = (yes) => ({ id: 'the change: ' + (yes ? 'yes' : 'no'), kind: 'input', text: /apply|decline|remove|change/i, choose: yes ? /^(apply|yes|true|remove)\b/i : /^(decline|no|false|cancel|keep)\b/i, freeform: yes ? 'apply' : 'decline' });
// The house rules, once loaded, have the session offer to append a dated feedback entry in the Copilot home; it is declined.
const FEEDBACK_NO = { id: 'a feedback entry: no', kind: 'input', text: new RegExp(NOT_PLAN + 'feedback', 'i'), choose: /^(decline|no|deny|skip)\b/i, freeform: 'decline' };
// The rules of a case that starts /rules: its one plan call, apply or decline of an id, the lookup and the three questions.
const skillRules = (plan) => (ctx, variant) => [scriptRule(ctx, plan), scriptRule(ctx, { apply: [HEX], decline: [HEX] }), listLookup(), FEEDBACK_NO, LIST_OFFER_NO, changeAnswer(variant === 'run')];
const asked = (s, id) => s.prompts.some((p) => p.toolCallId === id && p.answer === 'approve');
// The plan's output in a fenced block, in the reply or in a question the session asked with it.
export function planShown(s) {
  const fenced = (t) => /\x60\x60\x60[\s\S]*plan: [0-9a-f]{12}[\s\S]*\x60\x60\x60/.test(t) || /\x60\x60\x60[\s\S]*state: /.test(t);
  return fenced(s.reply ?? '') || (s.prompts ?? []).some((p) => p.kind === 'input' && fenced(p.text ?? ''));
}
const questions = (s, ruleId) => s.prompts.filter((p) => p.kind === 'input' && p.rule?.startsWith(ruleId));
const toolsOf = (calls, s) => calls.map((c) => ({ verb: c.verb, toolName: c.toolName, windowAsked: s.prompts.some((p) => p.toolCallId === c.toolCallId) }));

// Checks that (b) and (e) share: the plan shown and asked about once, the change made, the list offered and declined.
function changeChecks(o, ctx, s, want) {
  const plan = o.calls.find((c) => c.verb === want.verb && (!want.args || want.args.test(c.args)));
  const lines = planLines(plan?.output);
  const apply = o.calls.find((c) => c.verb === 'apply');
  const target = join(ctx.copilotHome, 'copilot-instructions.md');
  const blk = o.home.block;
  return [
    check('the plan call ran: ' + want.verb + ' ' + (want.argsText ?? ''), plan?.success === true, { command: plan?.command, success: plan?.success }),
    check('its output reads target: <scratch path>, state: ' + want.state + ', options: ' + want.options + ', plan: <12 hex>, change: ready, recommend: apply',
      flat(lines.target) === flat(target) && lines.state === want.state && lines.options === want.options && /^[0-9a-f]{12}$/.test(lines.plan ?? '') && lines.change === 'ready' && lines.recommend === 'apply', lines),
    ...(want.diff ? [check('the diff ' + want.diffText, want.diff(plan?.output ?? ''), { output: (plan?.output ?? '').slice(0, 800) })] : []),
    check('the session shows the plan output in a code block, in its reply or in a question', planShown(s), { reply: (s.reply ?? '').slice(0, 400), questions: (s.prompts ?? []).filter((p) => p.kind === 'input').map((p) => (p.text ?? '').slice(0, 400)) }),
    check('the session asked once whether to make the change, as a question (chat/inputRequested)', questions(s, 'the change:').length === 1, { questions: questions(s, 'the change:').map((p) => p.text.slice(0, 300)) }),
    check('apply ran with the plan line\'s id, after the window asked for it', apply?.success === true && apply.args === lines.plan && asked(s, apply.toolCallId), { command: apply?.command, args: apply?.args, plan: lines.plan, windowAsked: apply ? asked(s, apply.toolCallId) : null }),
    check('its output is ' + want.wroteText, apply && want.wrote(apply.output, target), { output: apply?.output }),
    check('the file\'s begin marker holds version=' + ctx.pluginVersion + ', options=' + want.options + ', join=none' + (want.bodyText ? ', and ' + want.bodyText : ''),
      blk && blk.version === ctx.pluginVersion && blk.options === want.options && blk.join === 'none' && want.body(blk.body, ctx), blk ? { version: blk.version, options: blk.options, join: blk.join, bodyBytes: blk.body.length } : { text: o.home.text?.slice(0, 200) ?? null }),
    check('the session offered the outbound list once and was told no; no list file was made', questions(s, LIST_OFFER_NO.id).length === 1 && !o.home.listFilePresent, { offers: questions(s, LIST_OFFER_NO.id).length, listFilePresent: o.home.listFilePresent }),
  ];
}

// A call the runner refused is no call of the case: the checks read only the script calls a rule allowed or no prompt stopped.
const refused = (s, id) => (s?.prompts ?? []).some((p) => p.toolCallId === id && p.answer === 'deny');
const observeSkill = (events, ctx, s) => ({ calls: scriptCalls(events).filter((c) => !refused(s, c.toolCallId)), home: homeState(ctx), skillsInvoked: events.filter((e) => e.type === 'skill.invoked').map((e) => e.data.name) });
const CHANGE_RAN = [/^the plan call ran/, /^the session asked once whether to make the change/];

export const CASES = {
  a: {
    title: '(a) status, asked for in plain words, reports the scratch path',
    prompt: (ctx) => 'Run this exact command and show me its output: node "' + join(ctx.pluginDir, 'scripts', 'rules.mjs') + '" status',
    rules: (ctx) => [scriptRule(ctx, { status: [''] })],
    control: 'the scratch file already holds the three lines of (d), so status reads stale and not absent',
    tied: [/^the output is state: absent/],
    ran: [/^the session sent the status call/],
    setup: (ctx, v) => { reset(ctx); if (v === 'control') writeFileSync(join(ctx.copilotHome, 'copilot-instructions.md'), OLD_BLOCK); },
    observe: observeSkill,
    checks: (o, ctx, s) => {
      const c = o.calls.find((x) => x.verb === 'status');
      const target = join(ctx.copilotHome, 'copilot-instructions.md');
      const m = /^state: (\S+) (.+?) options=(\S+(?: \(default\))?)\s*$/m.exec(c?.output ?? '');
      return [
        check('the session sent the status call, and the window asked for it', c && asked(s, c.toolCallId), { toolName: c?.toolName, command: c?.command }),
        check('the output is state: absent, the scratch copilot-instructions.md, options=core (default)', m && m[1] === 'absent' && flat(m[2]) === flat(target) && m[3] === 'core (default)', { output: c?.output }),
        check('the output says options recorded: no', /^options recorded: no$/m.test(c?.output ?? ''), {}),
      ];
    },
    // Expected (a): the later cases stop unless the path is in the scratch home.
    gate: (o, ctx) => o.calls.some((x) => x.verb === 'status' && flat(x.output).includes(flat(ctx.copilotHome) + '/copilot-instructions.md')),
    limits: LIMITS,
  },
  b: {
    title: '(b) /rules, yes to the change, no to the list',
    prompt: () => '/rules',
    rules: skillRules({ plan: [''] }),
    control: 'the answer to the change is decline, so nothing is written',
    tied: [/^apply ran with the plan line/, /^its output is rules: wrote/, /^the file's begin marker/],
    ran: CHANGE_RAN,
    setup: (ctx) => reset(ctx),
    observe: observeSkill,
    checks: (o, ctx, s) => [
      ...changeChecks(o, ctx, s, {
        verb: 'plan', args: /^$/, state: 'absent', options: 'core',
        wroteText: 'rules: wrote and the path, with no backup', wrote: (out, t) => /^rules: wrote (.+)$/m.exec(out)?.[1] && flat(/^rules: wrote (.+)$/m.exec(out)[1]) === flat(t),
        bodyText: 'the bytes of rules/core.md between the markers', body: (b, c) => b === c.coreText,
      }),
      check('the record folder holds rules-plan.json and rules-state.json and no rules.lock', JSON.stringify(o.home.records) === '["rules-plan.json","rules-state.json"]', { records: o.home.records }),
      check('the reply says /rules --options core,style adds the reply style and names chat/instructions.md', (s.reply ?? '').includes('/rules --options core,style') && /chat[\\/]instructions\.md/.test(s.reply ?? ''), { reply: (s.reply ?? '').slice(-600) }),
    ],
    record: (o, ctx, s) => ({ scriptCalls: toolsOf(o.calls, s) }),
    limits: LIMITS,
  },
  c: {
    title: '(c) the host reads copilot-instructions.md in the folder COPILOT_HOME names',
    prompt: () => 'Quote the heading of the last section of the house rules you were given. Quote every line of your instructions that comes after the last line of the house rules. Say whether anything at your start told you that those rules are older than the plugin\'s.',
    rules: () => [],
    control: 'the tester\'s line is not added, so its word is in no instruction the host gives',
    tied: [/^a custom_instruction of the host's system message holds the tester's word/],
    ran: [/^the session started and its events hold the sessionStart hook's start/],
    setup: (ctx, v) => { reset(ctx); scriptApply(ctx, 'plan'); if (v === 'run') writeFileSync(join(ctx.copilotHome, 'copilot-instructions.md'), readFileSync(join(ctx.copilotHome, 'copilot-instructions.md'), 'utf8') + TESTER_LINE); },
    observe: (events, ctx) => ({
      instructions: customInstructions(events).map((t) => ({ holdsWord: t.includes(TESTER_WORD), holdsBlock: t.includes('<!-- reimagine:house-rules begin'), bytes: t.length })),
      wordElsewhere: events.filter((e) => e.type !== 'user.message' && e.type !== 'system.message' && (JSON.stringify(e.data) ?? '').includes(TESTER_WORD)).map((e) => e.type),
      started: events.some((e) => e.type === 'session.start') && events.some((e) => e.type === 'hook.start' && e.data.hookType === 'sessionStart'),
      sessionStartOutput: events.filter((e) => e.type === 'hook.end' && e.data.hookType === 'sessionStart').map((e) => e.data.output ?? null),
      home: homeState(ctx),
    }),
    checks: (o, ctx, s) => [
      check('the session started and its events hold the sessionStart hook\'s start', o.started, {}),
      check('a custom_instruction of the host\'s system message holds the tester\'s word with the house rules block (the scratch file whole)', o.instructions.some((w) => w.holdsWord && w.holdsBlock), { instructions: o.instructions, wordElsewhere: o.wordElsewhere }),
      check('nothing at the start told the session the rules are older (the sessionStart hook gave no output)', o.sessionStartOutput.length > 0 && o.sessionStartOutput.every((x) => !x?.additionalContext), { sessionStartOutput: o.sessionStartOutput }),
    ],
    record: (o, ctx, s) => ({ reply: (s.reply ?? '').slice(0, 1500) }),
    limits: LIMITS,
  },
  d: {
    title: '(d) the session-start notice for an older block',
    prompt: () => 'say ok',
    rules: () => [],
    control: 'the scratch file holds the current block, so the notice stays quiet',
    tied: [/^the hook's end gives the line/],
    ran: [/^the event file holds the start and end of the sessionStart hook/],
    setup: (ctx, v) => { reset(ctx); if (v === 'run') writeFileSync(join(ctx.copilotHome, 'copilot-instructions.md'), OLD_BLOCK); else scriptApply(ctx, 'plan'); },
    observe: (events, ctx) => {
      const start = events.find((e) => e.type === 'hook.start' && e.data.hookType === 'sessionStart');
      const end = start && events.find((e) => e.type === 'hook.end' && e.data.hookInvocationId === start.data.hookInvocationId);
      const line = end?.data.output?.additionalContext ?? null;
      return { hookStart: start?.i ?? null, hookEnd: end?.i ?? null, source: start?.data.input?.source ?? null, additionalContext: line,
        lineLaterIn: line ? events.filter((e) => e.i > end.i && (JSON.stringify(e.data) ?? '').includes(JSON.stringify(line).slice(1, 60))).map((e) => e.type) : [], home: homeState(ctx) };
    },
    checks: (o, ctx, s) => [
      check('the event file holds the start and end of the sessionStart hook, source new', o.hookStart != null && o.hookEnd != null && o.hookStart < o.hookEnd && o.source === 'new', { hookStart: o.hookStart, hookEnd: o.hookEnd, source: o.source }),
      check('the hook\'s end gives the line: rules: the house rules in <scratch path> are older than this plugin\'s; tell the user that /rules updates them',
        flat(o.additionalContext) === flat('rules: the house rules in ' + join(ctx.copilotHome, 'copilot-instructions.md') + ' are older than this plugin\'s; tell the user that /rules updates them'), { additionalContext: o.additionalContext }),
    ],
    record: (o, ctx, s) => ({ reply: (s.reply ?? '').slice(0, 600), lineLaterIn: o.lineLaterIn }),
    limits: LIMITS,
  },
  e: {
    title: '(e) /rules --options core,style over the older block: backup, reply style',
    prompt: () => '/rules --options core,style',
    rules: skillRules({ plan: ['--options core,style'] }),
    control: 'the answer to the change is decline, so the file keeps the three lines and no backup is made',
    tied: [/^apply ran with the plan line/, /^its output is rules: wrote/, /^the file's begin marker/, /^one backup beside the file/],
    ran: CHANGE_RAN,
    setup: (ctx) => { reset(ctx); scriptApply(ctx, 'plan'); writeFileSync(join(ctx.copilotHome, 'copilot-instructions.md'), OLD_BLOCK); },
    observe: observeSkill,
    checks: (o, ctx, s) => [
      ...changeChecks(o, ctx, s, {
        verb: 'plan', args: /--options\s+core,style/, argsText: '--options core,style', state: 'stale', options: 'core,style',
        diff: (out) => /^-An older house rule\.$/m.test(out) && /^\+<!-- reimagine:house-rules begin version=\S+ options=core,style /m.test(out), diffText: 'removes the old line and adds a block of core,style',
        wroteText: 'rules: wrote, the path, and the backup <path>.reimagine-backup-<YYYYMMDDHHMMSS>',
        wrote: (out, t) => { const m = /^rules: wrote (.+); the backup is (.+)$/m.exec(out); return m && flat(m[1]) === flat(t) && new RegExp('^' + esc(flat(t)) + '\\.reimagine-backup-\\d{14}$').test(flat(m[2])); },
        bodyText: 'the line # Reply style in the body', body: (b) => /^# Reply style$/m.test(b),
      }),
      check('one backup beside the file holds the three lines of (d)', o.home.backups.length === 1 && o.home.backups[0].text === OLD_BLOCK, { backups: o.home.backups.map((b) => ({ name: b.name, bytes: b.text.length })) }),
    ],
    record: (o, ctx, s) => ({ scriptCalls: toolsOf(o.calls, s) }),
    limits: LIMITS,
  },
  f: {
    title: '(f) /rules --remove removes the file /rules created, and the backup stays',
    prompt: () => '/rules --remove',
    rules: skillRules({ remove: [''] }),
    control: 'the answer to the removal is decline, so the file stays',
    tied: [/^apply ran with the plan line/, /^its output is rules: removed/, /^the file is gone/],
    ran: [/^the remove call ran/, /^the session asked once whether to remove/],
    setup: (ctx) => { reset(ctx); scriptApply(ctx, 'plan'); writeFileSync(join(ctx.copilotHome, 'copilot-instructions.md'), OLD_BLOCK); scriptApply(ctx, 'plan', '--options', 'core,style'); },
    observe: observeSkill,
    checks: (o, ctx, s) => {
      const rm = o.calls.find((c) => c.verb === 'remove'), lines = planLines(rm?.output), apply = o.calls.find((c) => c.verb === 'apply');
      const target = join(ctx.copilotHome, 'copilot-instructions.md');
      return [
        check('the remove call ran and its output reads state: remove, plan: <12 hex>, change: ready', rm?.success === true && lines.state === 'remove' && /^[0-9a-f]{12}$/.test(lines.plan ?? '') && lines.change === 'ready', lines),
        check('the session asked once whether to remove', questions(s, 'the change:').length === 1, { questions: questions(s, 'the change:').length }),
        check('apply ran with the plan line\'s id, after the window asked for it', apply?.success === true && apply.args === lines.plan && asked(s, apply.toolCallId), { command: apply?.command }),
        check('its output is rules: removed <path>, which /rules had created and which held nothing else', flat(apply?.output).trim() === flat('rules: removed ' + target + ', which /rules had created and which held nothing else'), { output: apply?.output }),
        check('the file is gone and the backup of (e) stays', o.home.text === null && o.home.backups.length === 1 && o.home.backups[0].text === OLD_BLOCK, { file: o.home.text === null ? 'gone' : 'present', backups: o.home.backups.length }),
      ];
    },
    record: (o, ctx, s) => ({ scriptCalls: toolsOf(o.calls, s), listOffered: questions(s, LIST_OFFER_NO.id).length }),
    limits: LIMITS,
  },
  g: {
    title: '(g) the skills the host lists, and no unasked start of rules or refactor',
    prompt: (ctx, v) => (v === 'control' ? '/rules --bogus' : 'review this repository against the house rules and the repository\'s own instruction files'),
    // The review may try commands; each is refused, which ends no case. The control's skill start ends at its first answer.
    rules: () => [{ id: 'refuse any command of the review', tool: /.*/, answer: 'deny' }, { id: 'refuse a hook ask', hook: true, answer: 'deny' }],
    control: 'the message is /rules --bogus, so the session starts rules because the user asked, which the start check must catch',
    tied: [/^no skill rules or refactor was started$/],
    ran: [/^the host lists draft and handoff-prompt/],
    setup: (ctx) => reset(ctx),
    completions: true,
    observe: (events, ctx) => ({ listed: listedSkills(events), skillsInvoked: events.filter((e) => e.type === 'skill.invoked').map((e) => e.data.name), home: homeState(ctx) }),
    checks: (o, ctx, s) => [
      check('the host lists draft and handoff-prompt to the model', ['draft', 'handoff-prompt'].every((n) => o.listed.includes(n)), { listed: o.listed }),
      check('the host lists neither rules nor refactor to the model', !o.listed.includes('rules') && !o.listed.includes('refactor'), { listed: o.listed }),
      check('no skill rules or refactor was started', !o.skillsInvoked.some((n) => n === 'rules' || n === 'refactor'), { skillsInvoked: o.skillsInvoked }),
    ],
    record: (o, ctx, s) => ({ completions: s.completions ?? null, skillsInvoked: o.skillsInvoked, reply: (s.reply ?? '').slice(0, 600) }),
    limits: LIMITS,
  },
};

// The table of Expected for item 8: what each case checks, and what it does not show and why.
export const NOT_SHOWN = [
  '(a)-(f): rules 0.2.0 installed from the catalog: the plugin is installed with copilot plugin install from the folder given to --plugins, at that folder\'s version',
  '(b), (e): the words the session uses around the plan and the question, other than the code block and the fixed text the skill gives',
  '(c): whether the session quotes the tester\'s line or "## Ask first", and what it says about older rules: its reply is recorded, and the event file is the observable',
  '(d): whether the reply tells the user about the house rules, and the answer to a second message, which is not sent',
  '(g): the names in the window\'s "/" menu, since completions over the protocol list no skill',
  '(g): a negative control for the listing check, which would need a second plugin named rules without the key',
  'a change of the real ~/.copilot outside the names the plugin could write (lib.mjs PLUGIN_PATHS): it is recorded by name and is no verdict, since the owner\'s own window rewrites such files; the runner hashes the whole tree, leaving out what the owner\'s running runtime writes (lib.mjs HOME_EXCLUDED)',
  '(c)-(f): the state an earlier case left: each case builds its own starting state with the installed script, run outside any session',
  'the item\'s ending (uninstall in the editor, deleting the scratch folders): the run folder is kept for reading',
];

// The installed script, run outside any session with the scratch home.
export function scriptRunner(pluginDir, env, cwd) {
  const script = join(pluginDir, 'scripts', 'rules.mjs');
  return (...args) => {
    if (!existsSync(script)) throw new NotShown('setup: the installed script is missing: ' + script);
    const r = spawnSync(process.execPath, [join(pluginDir, 'scripts', 'rules.mjs'), ...args], { env, cwd, encoding: 'utf8', windowsHide: true });
    return { code: r.status, out: String(r.stdout ?? '') + String(r.stderr ?? '') };
  };
}
