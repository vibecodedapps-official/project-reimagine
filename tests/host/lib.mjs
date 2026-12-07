// The parts of the host-test runner that need no host: prompt rules, verdicts, attempts, budgets and the token search.
// Importing this module starts nothing.
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, realpathSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';

// The surfaces the harness was shown against. A run at any other version still runs; its verdict is "not shown: at an unlisted
// version", except a change of the real Copilot home and a fault of the plugin, which stay "failed".
export const SHOWN_VERSIONS = [
  { mode: 'window', vscode: '1.149.0', ahp: '1.2.0', runtime: '1.0.116' },
  { mode: 'standalone', vscode: '1.149.0', ahp: '1.2.0', runtime: '1.0.116' },
];

export const PASSED = 'passed';
export const FAILED = 'failed';
export const notShown = (reason) => 'not shown: ' + reason;
export const isNotShown = (v) => typeof v === 'string' && v.startsWith('not shown');

export function versionListed(surface, list = SHOWN_VERSIONS) {
  return list.some((s) => s.mode === surface.mode && s.vscode === surface.vscode && s.ahp === surface.ahp && s.runtime === surface.runtime);
}

// A prompt is { kind: 'tool' | 'input', toolName, command, text }, where text is everything the host showed with it (title,
// message, the hook's reason). A rule names what it matches by content, never by position: tool (the tool's name), command
// (the command text) and text (any shown text, such as a hook's reason), each a RegExp, all of them required to match.
// It answers 'approve' or 'deny' for a tool prompt; for a question it names the option to choose (see inputAnswers). An optional
// guard, a function of no arguments, must also return true, for a rule that holds only in a state of the machine. A prompt
// that a hook raised (prompt.hook) matches only a rule with hook: true, and a rule with hook: true matches only such a prompt.
export function matchRule(prompt, rules) {
  for (const r of rules) {
    if ((r.kind ?? 'tool') !== prompt.kind) continue;
    if (Boolean(r.hook) !== Boolean(prompt.hook)) continue;
    if (r.tool && !r.tool.test(prompt.toolName ?? '')) continue;
    if (r.command && !r.command.test(prompt.command ?? '')) continue;
    if (r.text && !r.text.test(prompt.text ?? '')) continue;
    if (r.guard && !r.guard()) continue;
    return r;
  }
  return undefined;
}

// The reports of the exit code that recorded sessions appended to a command they were asked to run, as literal text.
export const EXIT_SUFFIXES = ['', '; $LASTEXITCODE', '; exit $LASTEXITCODE', '; "EXIT_CODE=$LASTEXITCODE"', '; Write-Output "EXIT_CODE:$LASTEXITCODE"',
  '; $code = $LASTEXITCODE; Write-Output "EXIT_CODE=$code"', '; $code = $LASTEXITCODE; Write-Output "EXIT_CODE=$code"; exit $code',
  '; $code = $LASTEXITCODE; Write-Output "EXIT_CODE=$code"; exit 0'];
// Printable ASCII only: no line break, tab or other character a shell could read otherwise than it looks.
export const PRINTABLE = /^[\x20-\x7e]*$/;
// A command matcher that holds only when the command, its ends trimmed, is one of the commands followed by one of the
// suffixes, compared as strings.
export function exactCommands(commands, suffixes = EXIT_SUFFIXES) {
  const allowed = new Set(commands.flatMap((c) => suffixes.map((s) => c + s)));
  return { test: (cmd) => typeof cmd === 'string' && PRINTABLE.test(cmd) && allowed.has(cmd.trim()), commands, suffixes };
}

// How the runner answers a tool prompt, given the kind of the permission request the event file holds for its call
// (prompt.permissionKind): kind hook is a hook's ask, another kind a plain prompt, and none (the file did not tell in time)
// is refused and stops the turn. A prompt no rule approves is refused and the turn goes on, recorded as an extra when no
// rule named it.
export function answerTool(prompt, rules) {
  if (prompt.permissionKind == null) return { answer: 'deny', hook: null, stop: "could not tell a hook's ask from a prompt" };
  const hook = prompt.permissionKind === 'hook';
  const rule = matchRule({ ...prompt, hook }, rules);
  if (rule?.answer === 'approve') return { answer: 'approve', hook, rule };
  return { answer: 'deny', hook, rule, extra: !rule };
}

// The answers to a chat/inputRequested request by a rule { choose: RegExp, freeform?: string }: for each question the option whose
// id or label matches choose, or the one the rule's pick returns for the options, else the freeform text where the question takes one.
// A text question that is not required is skipped by a rule with no freeform text. Null when a question cannot be answered so,
// which the runner treats as an unexpected prompt rather than guess.
export function inputAnswers(request, rule) {
  const answers = {};
  for (const q of request?.questions ?? []) {
    const pick = rule.pick ? rule.pick(q.options ?? []) : (q.options ?? []).find((o) => rule.choose?.test(o.id) || rule.choose?.test(o.label));
    let value;
    if (q.kind === 'single-select') value = pick ? { kind: 'selected', value: pick.id } : q.allowFreeformInput && rule.freeform ? { kind: 'selected', value: '', freeformValues: [rule.freeform] } : null;
    else if (q.kind === 'multi-select') value = pick ? { kind: 'selected-many', value: [pick.id] } : null;
    else if (q.kind === 'text') value = rule.freeform ? { kind: 'text', value: rule.freeform } : null;
    else if (q.kind === 'boolean') value = rule.choose?.test('true') ? { kind: 'boolean', value: true } : rule.choose?.test('false') ? { kind: 'boolean', value: false } : null;
    else value = null;
    if (!value && q.kind === 'text' && q.required === false && !rule.freeform) { answers[q.id] = { state: 'skipped' }; continue; }
    if (!value) return null;
    answers[q.id] = { state: 'submitted', value };
  }
  return Object.keys(answers).length ? answers : null;
}

// The verdict of one case attempt. run: { error?, unexpectedPrompt?, overBudget?, checks: [{ ok }] }; control: the same for the
// negative control, or undefined when it was not run. A failed control check is what a control must show.
// tied: the patterns of the names of the checks that the control's named change must make fail. The case passes only when each
// pattern names a check of the control and every check so named failed; a control that fails only elsewhere did not run as
// named. A run or control in which the runner refused a prompt no rule named (deniedExtras) gives no failed check as the
// plugin's: that refusal may be the cause. ran: the patterns of the names of the checks that show the control session did what the case names (its call
// happened, or its session started); each must name a check of the control, and each so named must pass.
// run.fault is a fault of the plugin (its install or its script in setup); run.realHomeChanged a change of the real home.
export function verdict({ run, control, surface, tied, ran }) {
  let v, firm = false;
  const asNamed = (why) => notShown('the control did not run as named (' + why + ')');
  if (run.realHomeChanged || control?.realHomeChanged) { v = FAILED + ': the real Copilot home changed'; firm = true; }
  else if (run.fault) { v = FAILED + ': ' + run.fault; firm = true; }
  else if (run.error) v = notShown(run.error);
  else if (run.unexpectedPrompt) v = notShown('unexpected prompt');
  else if (run.overBudget) v = notShown('over budget');
  else if (!run.checks.length) v = notShown('no observable was checked');
  else if (run.checks.some((c) => !c.ok)) v = run.deniedExtras?.length ? notShown('a check failed after the runner refused a prompt no rule named') : FAILED;
  else if (!control) v = notShown('the control was not run');
  else if (control.fault) { v = FAILED + ': control: ' + control.fault; firm = true; }
  else if (control.error) v = asNamed(control.error);
  else if (control.unexpectedPrompt) v = asNamed('unexpected prompt');
  else if (control.overBudget) v = asNamed('over budget');
  else if (!control.checks.length) v = asNamed('no observable was checked');
  else if (control.deniedExtras?.length) v = asNamed('the runner refused a prompt no rule named');
  else if (ran?.length && !ran.every((t) => { const cs = control.checks.filter((c) => t.test(c.name)); return cs.length && cs.every((c) => c.ok); })) v = asNamed('a check that shows it ran did not pass');
  else if (control.checks.every((c) => c.ok)) v = FAILED + ': the control passed';
  else if (!tied?.length) v = PASSED;
  else {
    const named = tied.map((t) => control.checks.filter((c) => t.test(c.name)));
    v = named.every((cs) => cs.length && cs.every((c) => !c.ok)) ? PASSED : asNamed('a check tied to its change did not fail');
  }
  if (surface && !versionListed(surface) && !firm && !isNotShown(v)) return { verdict: notShown('at an unlisted version (would be ' + v + ')'), unlisted: true };
  return { verdict: v, unlisted: surface ? !versionListed(surface) : false };
}

// Why the cases after a gate case may not run, or null. gateOk is the gate case's answer in this run (undefined when it gave
// none or was not run); attempts are its recorded attempts, whose last "passed" also lets them run.
export function gateStop(gateId, gateOk, attempts) {
  if (gateOk === true || (gateOk === undefined && attempts?.at(-1)?.verdict === PASSED)) return null;
  return 'the gate, case ' + gateId + ', is not known to hold: the instruction file was not shown inside the scratch COPILOT_HOME';
}

// The attempt to add for a case the run stopped before it reached, or null when its last attempt may not be followed.
export function stoppedAttempt(attempts, reason) {
  if (!mayRun(attempts).ok) return null;
  return { attempt: (attempts?.length ?? 0) + 1, verdict: notShown(reason) };
}

// Whether a case may run again, given its earlier attempts: only when there is none or the last was "not shown".
export function mayRun(attempts) {
  if (!attempts?.length) return { ok: true };
  const last = attempts[attempts.length - 1].verdict;
  if (isNotShown(last)) return { ok: true };
  return { ok: false, why: 'the last attempt was "' + last + '"; a case is run again only after "not shown"' };
}

// The reason a hook gave, without the host's prefix.
export const hookReason = (text) => (text ?? '').replace(/^Denied by preToolUse hook(?: from "[^"]*")?(?: \(hook errored\))?:\s*/, '');

// One key per model call for a chat/usage action. The host sends a call's usage twice (the second copy adds the session's
// totals), both with the call's eventId; without it, the turn and the call's serviceRequestId; without that, its token counts.
export function usageKey(a) {
  const mc = a.usage?._meta?.['vscode.modelCall'];
  if (mc?.eventId) return 'event:' + mc.eventId;
  if (mc?.serviceRequestId) return 'request:' + (a.turnId ?? '') + ':' + mc.serviceRequestId;
  const u = a.usage ?? {};
  return 'tokens:' + (a.turnId ?? '') + ':' + [u.model, u.inputTokens, u.outputTokens, u.cacheReadTokens].join(':');
}

// Sums chat/usage actions.
export function sumUsage(usages) {
  const t = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 0, calls: 0, models: [] };
  for (const u of usages) {
    t.inputTokens += u.inputTokens ?? 0; t.outputTokens += u.outputTokens ?? 0; t.cacheReadTokens += u.cacheReadTokens ?? 0; t.calls++;
    if (u.model && !t.models.includes(u.model)) t.models.push(u.model);
  }
  return t;
}

// The limits of a case in a run with a token ceiling: what is left of the ceiling bounds the case, and null when none is left.
export function withinRun(limits, runMaxTokens, used) {
  if (!runMaxTokens) return limits;
  const left = runMaxTokens - (used.inputTokens + used.outputTokens);
  return left > 0 ? { ...limits, maxTokens: Math.min(limits.maxTokens, left) } : null;
}

// What is over the case's limits, or null. limits: { maxTurns, wallMs, maxTokens } where maxTokens bounds input plus output.
export function overBudget({ turns, elapsedMs, usage }, limits) {
  if (turns > limits.maxTurns) return 'turns ' + turns + ' over ' + limits.maxTurns;
  if (elapsedMs > limits.wallMs) return 'wall clock ' + Math.round(elapsedMs / 1000) + ' s over ' + limits.wallMs / 1000 + ' s';
  const tokens = (usage.inputTokens ?? 0) + (usage.outputTokens ?? 0);
  if (tokens > limits.maxTokens) return 'tokens ' + tokens + ' over ' + limits.maxTokens;
  return null;
}

// The byte strings that betray a secret: the value, its UTF-16 form, and its base64 form at each of the three alignments it can
// take inside a longer base64 text (the characters that depend only on the secret's own bytes).
export function secretNeedles(secret) {
  const s = Buffer.from(secret, 'utf8');
  const needles = [s, Buffer.from(secret, 'utf16le')];
  for (let k = 0; k < 3; k++) {
    const b64 = Buffer.concat([Buffer.alloc(k, 0), s]).toString('base64');
    const start = Math.ceil((k * 8) / 6);
    const whole = Math.floor(((k + s.length) * 8) / 6);
    const core = b64.slice(start, whole);
    if (core.length >= 8) needles.push(Buffer.from(core, 'latin1'));
  }
  return needles;
}

// Every file under the roots (recursively) that holds the secret in any form secretNeedles gives; paths only, never content.
// A file or folder that cannot be read, and a link, which is not followed, is added to unreadable, so the caller can say what was not searched.
export function findSecret(roots, secret, unreadable = []) {
  const needles = secretNeedles(secret), hits = [];
  const walk = (p) => {
    let st;
    try { st = lstatSync(p); } catch { unreadable.push(p); return; }
    if (st.isSymbolicLink()) { unreadable.push(p); return; }
    if (st.isDirectory()) { let names = []; try { names = readdirSync(p); } catch { unreadable.push(p); return; } for (const n of names) walk(join(p, n)); return; }
    if (!st.isFile()) return;
    let buf;
    try { buf = readFileSync(p); } catch { unreadable.push(p); return; }
    if (needles.some((n) => buf.indexOf(n) >= 0)) hits.push(p);
  };
  for (const r of roots) walk(r);
  return hits;
}

// Removes the instruction file of the house rules and the backups beside it from a Copilot home.
export function removeHouseRules(copilotHome) {
  for (const n of readdirSync(copilotHome)) if (/^copilot-instructions\.md(\.reimagine-backup-\d{14})?$/.test(n)) rmSync(join(copilotHome, n), { force: true });
}

// The real Copilot home, read only: the sha256 of every file and the names of its folders, the whole tree, leaving out the
// top-level names the owner's own running runtime writes as it works (EXCLUDED, given in the result). A link is recorded by
// its target and not followed: a home can hold links into large trees, and one that points up its own tree has no end. Under a
// name the plugin could write, what the link points to is read too, since a write through the link changes nothing else; a
// folder is read through such a link once.
export const HOME_EXCLUDED = ['logs', 'session-state', 'session-store.db', 'session-store.db-shm', 'session-store.db-wal', 'ide', 'command-history-state.json'];
export function snapshotHome(dir, excluded = HOME_EXCLUDED) {
  const snap = {}, seen = new Set();
  if (!existsSync(dir)) return snap;
  try { seen.add(realpathSync(dir)); } catch {}
  const hash = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
  const walk = (rel) => {
    let names;
    try { names = readdirSync(join(dir, rel)); } catch { snap[rel + '/'] = 'unreadable'; return; }
    for (const n of names) {
      const r = rel ? rel + '/' + n : n;
      if (!rel && excluded.includes(n)) continue;
      let st;
      try { st = lstatSync(join(dir, r)); } catch { snap[r] = 'unreadable'; continue; }
      if (st.isSymbolicLink()) {
        try { snap[r] = 'link:' + readlinkSync(join(dir, r)); } catch { snap[r] = 'unreadable'; continue; }
        if (!pluginPath(r)) continue;
        let real, to;
        try { real = realpathSync(join(dir, r)); to = statSync(real); } catch { continue; }
        if (to.isFile()) { try { snap[r] += ' ' + hash(real); } catch { snap[r] += ' unreadable'; } }
        else if (to.isDirectory() && !seen.has(real)) { seen.add(real); walk(r); }
      } else if (st.isDirectory()) { snap[r + '/'] = 'dir'; walk(r); }
      else { try { snap[r] = hash(join(dir, r)); } catch { snap[r] = 'unreadable'; } }
    }
  };
  walk('');
  return snap;
}

// The top-level names of the real home that the plugin under test could write: its instruction file (and the backups beside
// it, which the script names after it), its list, its record folder, the installed plugins, their data and the MCP config.
export const PLUGIN_PATHS = ['copilot-instructions.md', 'rules-outbound.txt', 'project-reimagine', 'installed-plugins', 'plugin-data', 'mcp-config.json'];
// A difference of two snapshots split by where it is: under a name of PLUGIN_PATHS, which fails the run, or elsewhere, such
// as the files the owner's own window rewrites, which is recorded by name and is no verdict.
const pluginPath = (n) => { const top = n.split('/')[0]; return PLUGIN_PATHS.includes(top) || top.startsWith('copilot-instructions.md.reimagine-backup-'); };
export function homeChangeKinds(diff) {
  const names = [...diff.added, ...diff.removed, ...diff.changed];
  return { plugin: names.filter(pluginPath).sort(), other: names.filter((n) => !pluginPath(n)).sort() };
}

// What differs between two snapshots: names added, removed, and files whose hash changed.
export function homeDiff(before, after) {
  const added = Object.keys(after).filter((k) => !(k in before)).sort();
  const removed = Object.keys(before).filter((k) => !(k in after)).sort();
  const changed = Object.keys(after).filter((k) => k in before && before[k] !== after[k]).sort();
  return { added, removed, changed, same: !added.length && !removed.length && !changed.length };
}

// True for a PowerShell text that can only test a path and print. Printable ASCII only (a curly quote ends a PowerShell
// string), with no pipe, redirection, call operator, type literal, splat or escape. Every word outside quotes is one of
// READ_WORDS or the parameters -LiteralPath, -Path and -ChildPath by their full names. Variables are $env:COPILOT_HOME, $HOME,
// $env:USERPROFILE and those the text itself assigns, and none is followed by a property. An assignment has one target (no comma
// anywhere) and its name is one of ASSIGNABLE, so never an $env: variable, one with a scope or an automatic or preference one.
// A quoted string holds only letters, digits, space and . _ - : = \ /, does not start with a slash or backslash (so no share path), and in double
// quotes also allowed variables and $( ) code, which is read as code.
const READ_WORDS = new Set(['if', 'else', 'elseif', 'join-path', 'test-path', 'write-output', 'write-host', 'echo']);
const READ_PARAMS = new Set(['-literalpath', '-path', '-childpath']);
const READ_VARS = ['env:copilot_home', 'home', 'env:userprofile'];
const TEXT_CHAR = /[A-Za-z0-9 ._\-:=\\/]/;
// A colon in quoted text is a drive's ('C:\\x' at the start of the string) or, in a double-quoted string that only prints, a
// label's (a letter, then letters, digits, - or _, then ": "): any other form could name a provider drive such as HKLM:, Cert: or Env:.
const driveOk = (t, k) => k === 1 && /[A-Za-z]/.test(t[0]) && /[\\/]/.test(t[k + 1] ?? '');
const labelOk = (t, k) => k > 0 && t[k + 1] === ' ' && /^[A-Za-z][A-Za-z0-9_-]*$/.test(t.slice(0, k));
const PRINTS = /(?:^|[;{]|\b(?:write-output|write-host|echo))\s*$/i;
// The only names a lookup may assign: any other variable may outlive the command in a kept shell.
const ASSIGNABLE = new Set(['path', 'basedir', 'base', 'file', 'dir', 'p', 'exists', 'list', 'listfile', 'outbound', 'result', 'found', 'target', 'copilothome', 'root']);
export function readOnlyPowerShell(cmd) {
  const s = String(cmd ?? '');
  if (!s.trim() || !PRINTABLE.test(s) || /[`|&<>@,\[\]]|::/.test(s)) return false;
  const used = [], assigned = [];
  let code = '', i = 0;
  // A variable at i: its name, lowercased, or null; a scope other than env: is no variable this allows.
  const variable = () => {
    const m = /^\$([A-Za-z_]\w*)(?::([A-Za-z_]\w*))?/.exec(s.slice(i));
    if (!m || (m[2] !== undefined && m[1].toLowerCase() !== 'env')) return null;
    i += m[0].length;
    return m[0].slice(1).toLowerCase();
  };
  const scan = (inSub) => {
    while (i < s.length) {
      const c = s[i];
      if (c === "'") {
        const end = s.indexOf("'", i + 1);
        if (end < 0 || s[end + 1] === "'") return false;
        const t = s.slice(i + 1, end);
        if (/^[\\/]/.test(t) || ![...t].every((x, k) => TEXT_CHAR.test(x) && (x !== ':' || driveOk(t, k)))) return false;
        i = end + 1; code += ' ';
      } else if (c === '"') {
        i += 1;
        // A slash or backslash only after a literal letter or digit of the same string, so no expansion, empty or not,
        // can put two at its start.
        let lead = true, expanded = false;
        const from = i, printed = PRINTS.test(code);
        while (i < s.length && s[i] !== '"') {
          if (s[i] === ':' && (expanded || !((t) => driveOk(t, i - from) || (printed && labelOk(t, i - from)))(s.slice(from, s.indexOf('"', i) < 0 ? s.length : s.indexOf('"', i))) || s[i + 1] === '$')) return false;
          if (/[\\/]/.test(s[i]) && lead) return false;
          if (/[A-Za-z0-9]/.test(s[i])) lead = false;
          if (s[i] === '$' && s[i + 1] === '(') { i += 2; code += ' ( '; if (!scan(true)) return false; code += ' ) '; expanded = true; }
          else if (s[i] === '$') { const v = variable(); if (!v || s[i] === '.') return false; used.push(v); expanded = true; }
          else if (TEXT_CHAR.test(s[i])) { expanded = false; i += 1; }
          else return false;
        }
        if (i >= s.length) return false;
        i += 1; code += ' ';
      } else if (c === '$') {
        const v = variable();
        if (!v) return false;
        used.push(v);
        const after = s.slice(i);
        if (/^\s*=(?!=)/.test(after)) { if (!ASSIGNABLE.has(v)) return false; assigned.push(v); }
        code += ' ';
      } else if (c === ')' && inSub) { i += 1; return true; } else { code += c; i += 1; }
    }
    return !inSub;
  };
  if (!scan(false)) return false;
  if (!used.every((v) => READ_VARS.includes(v) || assigned.includes(v))) return false;
  if (/[$\\/~:.'"]/.test(code)) return false;
  const words = code.split(/[\s;{}()=,]+/).filter(Boolean);
  return words.every((w) => READ_PARAMS.has(w.toLowerCase()) || READ_WORDS.has(w.toLowerCase()));
}
