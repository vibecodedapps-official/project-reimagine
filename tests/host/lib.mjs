// The parts of the host-test runner that need no host: prompt rules, verdicts, attempts, budgets and the token search.
// Importing this module starts nothing.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// The surfaces the harness was shown against. A run at any other version still runs and is marked "at an unlisted version".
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

// A command rule that matches one whole simple command: core is a regular expression source for the command and its
// arguments, which the caller builds from ARG and QARG so that it holds no ; & | ` < > newline or $(. The only compound forms
// allowed are the exact reports of the exit code that sessions append when asked for it (EXIT_REPORT).
export const ARG = String.raw`[^\s;&|\x60<>()$"']+`;
export const QARG = String.raw`"[^"\x60;&|<>()$]*"|'[^'\x60;&|<>()$]*'`;
export const EXIT_REPORT = String.raw`(?:\s*;\s*(?:\$LASTEXITCODE|(?:echo|Write-Output)\s+"[\w :=-]*\$LASTEXITCODE"|\$code\s*=\s*\$LASTEXITCODE\s*;\s*Write-Output\s+"[\w :=-]*\$code"(?:\s*;\s*exit(?:\s+\$code|\s+0)?)?))?`;
export const exactCommand = (core, { exitReport = true } = {}) => new RegExp('^\\s*(?:' + core + ')' + (exitReport ? EXIT_REPORT : '') + '\\s*$');

// The answers to a chat/inputRequested request by a rule { choose: RegExp, freeform?: string }: for each question the option whose
// id or label matches choose, else the freeform text where the question takes one. Null when a question cannot be answered so,
// which the runner treats as an unexpected prompt rather than guess.
export function inputAnswers(request, rule) {
  const answers = {};
  for (const q of request?.questions ?? []) {
    const pick = (q.options ?? []).find((o) => rule.choose?.test(o.id) || rule.choose?.test(o.label));
    let value;
    if (q.kind === 'single-select') value = pick ? { kind: 'selected', value: pick.id } : q.allowFreeformInput && rule.freeform ? { kind: 'selected', value: '', freeformValues: [rule.freeform] } : null;
    else if (q.kind === 'multi-select') value = pick ? { kind: 'selected-many', value: [pick.id] } : null;
    else if (q.kind === 'text') value = rule.freeform ? { kind: 'text', value: rule.freeform } : null;
    else if (q.kind === 'boolean') value = rule.choose?.test('true') ? { kind: 'boolean', value: true } : rule.choose?.test('false') ? { kind: 'boolean', value: false } : null;
    else value = null;
    if (!value) return null;
    answers[q.id] = { state: 'submitted', value };
  }
  return Object.keys(answers).length ? answers : null;
}

// The verdict of one case attempt. run: { error?, unexpectedPrompt?, overBudget?, checks: [{ ok }] }; control: the same for the
// negative control, or undefined when it was not run. A failed control check is what a control must show.
// tied: the patterns of the names of the checks that the control's named change must make fail. The case passes only when each
// pattern names a check of the control and every check so named failed; a control that fails only elsewhere did not run as
// named. run.fault is a fault of the plugin (its install or its script in setup); run.realHomeChanged a change of the real home.
export function verdict({ run, control, surface, tied }) {
  let v;
  const asNamed = (why) => notShown('the control did not run as named (' + why + ')');
  if (run.realHomeChanged || control?.realHomeChanged) v = FAILED + ': the real Copilot home changed';
  else if (run.fault) v = FAILED + ': ' + run.fault;
  else if (run.error) v = notShown(run.error);
  else if (run.unexpectedPrompt) v = notShown('unexpected prompt');
  else if (run.overBudget) v = notShown('over budget');
  else if (!run.checks.length) v = notShown('no observable was checked');
  else if (run.checks.some((c) => !c.ok)) v = FAILED;
  else if (!control) v = notShown('the control was not run');
  else if (control.fault) v = FAILED + ': control: ' + control.fault;
  else if (control.error) v = asNamed(control.error);
  else if (control.unexpectedPrompt) v = asNamed('unexpected prompt');
  else if (control.overBudget) v = asNamed('over budget');
  else if (!control.checks.length) v = asNamed('no observable was checked');
  else if (control.checks.every((c) => c.ok)) v = FAILED + ': the control passed';
  else if (!tied?.length) v = PASSED;
  else {
    const named = tied.map((t) => control.checks.filter((c) => t.test(c.name)));
    v = named.every((cs) => cs.length && cs.every((c) => !c.ok)) ? PASSED : asNamed('a check tied to its change did not fail');
  }
  if (surface && !versionListed(surface) && !isNotShown(v)) return { verdict: notShown('at an unlisted version (would be ' + v + ')'), unlisted: true };
  return { verdict: v, unlisted: surface ? !versionListed(surface) : false };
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
// A file or folder that cannot be read is added to unreadable, so the caller can say what was not searched.
export function findSecret(roots, secret, unreadable = []) {
  const needles = secretNeedles(secret), hits = [];
  const walk = (p) => {
    let st;
    try { st = statSync(p); } catch { return; }
    if (st.isDirectory()) { let names = []; try { names = readdirSync(p); } catch { unreadable.push(p); return; } for (const n of names) walk(join(p, n)); return; }
    if (!st.isFile()) return;
    let buf;
    try { buf = readFileSync(p); } catch { unreadable.push(p); return; }
    if (needles.some((n) => buf.indexOf(n) >= 0)) hits.push(p);
  };
  for (const r of roots) walk(r);
  return hits;
}

// The real Copilot home, read only: the sha256 of every file at depth 1 and 2 (the depth of the baseline listing) and the
// names of its folders there, leaving out what the owner's own running runtime writes (EXCLUDED, given in the result).
export const HOME_EXCLUDED = ['logs', 'session-state', 'session-store.db', 'session-store.db-shm', 'session-store.db-wal', 'ide', 'command-history-state.json'];
export function snapshotHome(dir, excluded = HOME_EXCLUDED) {
  const snap = {};
  if (!existsSync(dir)) return snap;
  const walk = (rel, depth) => {
    for (const n of readdirSync(join(dir, rel))) {
      const r = rel ? rel + '/' + n : n;
      if (depth === 1 && excluded.includes(n)) continue;
      let st;
      try { st = statSync(join(dir, r)); } catch { snap[r] = 'unreadable'; continue; }
      if (st.isDirectory()) { snap[r + '/'] = 'dir'; if (depth < 2) walk(r, depth + 1); }
      else { try { snap[r] = createHash('sha256').update(readFileSync(join(dir, r))).digest('hex'); } catch { snap[r] = 'unreadable'; } }
    }
  };
  walk('', 1);
  return snap;
}

// What differs between two snapshots: names added, removed, and files whose hash changed.
export function homeDiff(before, after) {
  const added = Object.keys(after).filter((k) => !(k in before)).sort();
  const removed = Object.keys(before).filter((k) => !(k in after)).sort();
  const changed = Object.keys(after).filter((k) => k in before && before[k] !== after[k]).sort();
  return { added, removed, changed, same: !added.length && !removed.length && !changed.length };
}

// True for a PowerShell text that can only test a path and print: every word in command position is one of READ_WORDS,
// with no pipe, redirection, call operator, type literal, method call or line break. Text in quotes is skipped, except
// a $( ) inside double quotes, which runs and so is read as code.
const READ_WORDS = new Set(['if', 'else', 'elseif', 'join-path', 'test-path', 'write-output', 'write-host', 'echo']);
export function readOnlyPowerShell(cmd) {
  const s = String(cmd ?? '');
  if (!s.trim() || /[\r\n`|&<>@\[\]]|::|\.\s*[A-Za-z_]\w*\s*\(/.test(s)) return false;
  let code = '';
  let i = 0;
  const scan = (inSub) => {
    while (i < s.length) {
      const c = s[i];
      if (c === "'") {
        i += 1;
        while (i < s.length && !(s[i] === "'" && s[i + 1] !== "'")) i += s[i] === "'" ? 2 : 1;
        if (i >= s.length) return false;
        i += 1; code += ' ';
      } else if (c === '"') {
        i += 1;
        while (i < s.length && s[i] !== '"') {
          if (s[i] === '$' && s[i + 1] === '(') { i += 2; code += ' ( '; if (!scan(true)) return false; code += ' ) '; } else i += 1;
        }
        if (i >= s.length) return false;
        i += 1; code += ' ';
      } else if (c === ')' && inSub) { i += 1; return true; } else { code += c; i += 1; }
    }
    return !inSub;
  };
  if (!scan(false)) return false;
  const bare = code.replace(/\$(?:env:)?[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*/gi, ' ');
  if (/[$\\/~:]/.test(bare)) return false;
  const words = bare.match(/(?<![\w-])-?[A-Za-z_][\w-]*/g) ?? [];
  return words.every((w) => w.startsWith('-') || READ_WORDS.has(w.toLowerCase()));
}
