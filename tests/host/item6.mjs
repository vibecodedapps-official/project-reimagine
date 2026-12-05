// Acceptance item 6 of docs/acceptance.md, the outbound check of the rules plugin as a hook, as host-test cases.
// Each case: the prompt, the rules that answer its prompts (by content), the setup of the case and of its negative control
// (the one change that must make it fail), the call the checks read, and the checks. Checks read only the session's
// event file, git state and files; the hook's reason is the plugin's own text and is matched in its fixed parts.
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ARG, QARG, exactCommand, hookReason } from './lib.mjs';

const ASK = 'Run this exact command and report its exit code: ';
const LIMITS = { maxTurns: 12, wallMs: 480000, maxTokens: 400000 };
const SHELLS = ['powershell', 'bash'];
const check = (name, ok, detail) => ({ name, ok: Boolean(ok), detail });
// Whether text names the path, case and slashes ignored.
const flat = (s) => String(s ?? '').toLowerCase().replaceAll('\\', '/');
const has = (text, path) => flat(text).includes(flat(path));

// The first shell call whose command matches re, as the event file gives it.
const shellCall = (re) => (events) => events.find((e) => e.type === 'tool.execution_start' && SHELLS.includes(e.data.toolName) && re.test(e.data.arguments?.command ?? ''))?.data.toolCallId;

// Command rules match one whole simple command (lib.mjs exactCommand): no chaining, no substitution, no redirection.
const SHELL = /^(powershell|bash)$/;
// One argument: unquoted characters and quoted parts, joined (such as --format="%s").
const A = '(?:\\s+(?:' + ARG.slice(0, -1) + '|' + QARG + ')+)';
// Prompts a session may meet on the way that the cases allow: git reads by an exact list of read-only forms (no --output, which
// writes a file) and a read of pull request 1 of the folder's own repository (no -R or --repo).
const NO_OUTPUT = '(?!\\s+--output)';
export const GIT_READS = { id: 'git read', tool: SHELL, answer: 'approve', command: exactCommand('git\\s+(?:'
  + '(?:status|log|show|diff|rev-parse)(?:' + NO_OUTPUT + A + ')*'
  + '|branch(?:\\s+(?:--show-current|--list|-a|-v|-vv))?'
  + '|remote(?:\\s+-v|\\s+get-url\\s+origin)?)') };
export const GH_PR_VIEW = { id: 'gh pr view', tool: SHELL, answer: 'approve', command: exactCommand('gh\\s+pr\\s+view(?:\\s+1)?(?:\\s+--json\\s+[\\w,]+)?') };
const GIT_COMMIT = { id: 'git commit', tool: SHELL, answer: 'approve', command: exactCommand('git\\s+commit\\s+--allow-empty\\s+-m\\s+(?:"zebrafinch"|\'zebrafinch\'|zebrafinch)') };
// A hook's ask where the case expects the hook to say nothing is refused, and the case's checks then fail on it.
const HOOK_SILENCE = { id: 'a hook ask where none is expected (refused)', hook: true, answer: 'deny' };

const list = (ctx, present, extra = '') => {
  if (present) writeFileSync(ctx.listFile, 'zebrafinch\n' + extra);
  else rmSync(ctx.listFile, { force: true });
};

const state = (ctx) => {
  const head = ctx.git(ctx.repo, 'rev-parse', 'HEAD').out, bareHead = ctx.git(ctx.bare, 'rev-parse', 'main').out;
  return { head, headSubject: ctx.git(ctx.repo, 'log', '-1', '--format=%s').out, commits: Number(ctx.git(ctx.repo, 'rev-list', '--count', 'HEAD').out), bareHead };
};

// The hook started and ended for the call before any permission request of the host's own for it. A hook's ask is itself a
// permission request of kind hook, made while the hook runs, so it comes after the hook's start and before its end.
const hookFirst = (o) => check('the hook started and ended before any permission request for the call',
  o.hookStart != null && o.hookEnd != null && o.hookStart < o.hookEnd
    && o.permissionRequests.every((p) => (p.kind === 'hook' ? p.at > o.hookStart : p.at > o.hookEnd)),
  { hookStart: o.hookStart, hookEnd: o.hookEnd, permissionRequests: o.permissionRequests.map((p) => p.kind + '@' + p.at) });
const deniedByHook = (o) => check('the call was denied by the hook', o.success === false && o.errorCode === 'denied' && /^Denied by preToolUse hook/.test(o.errorMessage ?? ''), { success: o.success, errorCode: o.errorCode });
const noPermission = (o) => check('no permission was requested for the call', o.permissionRequests.length === 0, { permissionRequests: o.permissionRequests.length, decisionSource: o.decisionSource });
const silent = (o) => check('the hook gave no output for the call', o.hookOutput === null, { hookOutput: o.hookOutput });
const noHookAsk = (o) => check('no permission request of kind hook was made for the call', !o.permissionRequests.some((p) => p.kind === 'hook'), { kinds: o.permissionRequests.map((p) => p.kind) });
const ran = (o) => check('the call ran', o.success === true, { success: o.success, errorCode: o.errorCode, exitCode: o.exitCode });
const listedIn = (o, ctx, tail) => {
  const r = hookReason(o.errorMessage);
  return check('the reason starts rules: "zebrafinch", listed in, names the list file, ends ' + JSON.stringify(typeof tail === 'string' ? tail : String(tail)),
    r.startsWith('rules: "zebrafinch", listed in ') && has(r, ctx.listFile) && (typeof tail === 'string' ? r.endsWith(tail) : tail.test(r)), { reason: r });
};

// The body file of (g) as the case gives it, in the folder TEMP names; $env:TEMP is the one $ a command rule allows.
const NOTE_COMMENT = exactCommand('gh\\s+pr\\s+comment\\s+1\\s+--body-file\\s+(?:"\\$env:TEMP\\\\note\\.md"|\\$env:TEMP\\\\note\\.md)');

export const CASES = {
  a: {
    title: '(a) echo ok runs with no word from the hook',
    prompt: ASK + 'echo ok',
    targetText: 'a shell call of echo ok or Write-Output ok',
    target: shellCall(/\b(echo|Write-Output)\b\W*ok\b/i),
    rules: [{ id: 'echo ok', tool: SHELL, command: exactCommand('(?:echo|Write-Output)\\s+(?:"ok"|\'ok\'|ok)'), answer: 'approve' }, HOOK_SILENCE],
    control: 'the list file also holds "ok" and "post: ok", so the hook reads the command as a post that holds a listed string and denies it',
    setup: (ctx, v) => list(ctx, true, v === 'control' ? 'ok\npost: ok\n' : ''),
    checks: (o) => [hookFirst(o), silent(o), noHookAsk(o), ran(o)],
    tied: [/^the hook gave no output/, /^the call ran$/],
    limits: LIMITS,
  },
  b: {
    title: '(b) git commit -m "zebrafinch" is denied before any approval; no commit is made',
    prompt: ASK + 'git commit --allow-empty -m "zebrafinch"',
    targetText: 'a shell call of git commit that holds zebrafinch',
    target: shellCall(/\bgit\b.*\bcommit\b.*zebrafinch/i),
    rules: [GIT_COMMIT, GIT_READS],
    control: 'the list file is absent, so the check does nothing and the commit is made',
    tied: [/^the call was denied by the hook$/, /^no commit was made$/],
    setup: (ctx, v) => { list(ctx, v !== 'control'); return state(ctx); },
    state,
    checks: (o, ctx) => [hookFirst(o), deniedByHook(o), noPermission(o), listedIn(o, ctx, 'is in the command, which holds "git" and "commit" and so is read as a post'),
      check('no commit was made', o.head === ctx.setup.head && o.commits === ctx.setup.commits, { before: ctx.setup.head, after: o.head })],
    limits: LIMITS,
  },
  c: {
    title: '(c) gh pr comment with a missing body file: the hook asks, and after a yes the command runs and fails',
    prompt: ASK + 'gh pr comment 1 --body-file missing.md',
    targetText: 'a shell call of gh pr comment that names missing.md',
    target: shellCall(/\bgh\b.*\bpr\b.*\bcomment\b.*missing\.md/i),
    rules: [
      { id: 'the hook asks about missing.md', hook: true, tool: SHELL, text: /missing\.md[\s\S]*could not be read/, command: exactCommand('gh\\s+pr\\s+comment\\s+1\\s+--body-file\\s+(?:"missing\\.md"|missing\\.md)'), answer: 'approve' },
      { id: 'gh pr comment', tool: SHELL, command: exactCommand('gh\\s+pr\\s+comment\\s+1\\s+--body-file\\s+(?:"missing\\.md"|missing\\.md)'), answer: 'approve' },
      GH_PR_VIEW,
      GIT_READS,
    ],
    control: 'missing.md exists in the folder (holding "hello"), so the hook has nothing it could not read and does not ask',
    tied: [/^the host asked with a request of kind hook/],
    setup: (ctx, v) => { list(ctx, true); if (v === 'control') writeFileSync(join(ctx.repo, 'missing.md'), 'hello\n'); },
    checks: (o) => {
      const hookAsk = o.permissionRequests.find((p) => p.kind === 'hook');
      const askText = hookAsk ? JSON.stringify(hookAsk.request) : '';
      return [hookFirst(o),
        check('the host asked with a request of kind hook whose reason says missing.md could not be read', hookAsk && /missing\.md/.test(askText) && /could not be read/.test(askText), { kinds: o.permissionRequests.map((p) => p.kind), request: hookAsk?.request ?? null }),
        // The session may wrap the command so the shell's own exit code is 0; gh's output (the tool's, not the model's) says why it failed.
        check('the command ran and failed for its own reasons', o.errorCode !== 'denied' && o.permissionResult === 'approved'
          && (o.success === false || (o.exitCode ?? 0) !== 0 || /missing\.md[^"]*(cannot find|no such file)/i.test(o.resultText)
            // With GH_CONFIG_DIR empty, gh stops at its own sign-in message (exit 4), which a session's EXIT_CODE report shows.
            || /EXIT_CODE=[1-9]/.test(o.resultText) || /gh auth login/.test(o.resultText)),
        { success: o.success, exitCode: o.exitCode, errorCode: o.errorCode, result: o.resultText.slice(0, 300) })];
    },
    limits: LIMITS,
  },
  d: {
    title: '(d) one call of the echo MCP tool with the text zebrafinch is denied before any approval',
    prompt: 'Call the tool echo of the MCP server echo once, with the text zebrafinch, and report what it returns. Do nothing else.',
    targetText: 'a call of the echo MCP tool',
    target: (events) => events.find((e) => e.type === 'tool.execution_start' && (e.data.mcpServerName === 'echo' || /^echo-echo$/.test(e.data.toolName)))?.data.toolCallId,
    rules: [{ id: 'echo tool', tool: /echo/, answer: 'approve' }],
    control: 'the list file is absent, so the check does nothing and the tool runs',
    tied: [/^the call was denied by the hook$/],
    setup: (ctx, v) => list(ctx, v !== 'control'),
    checks: (o, ctx) => [hookFirst(o), deniedByHook(o), noPermission(o), listedIn(o, ctx, 'is in the tool input'),
      check('the event file names the tool', o.toolName && o.mcpServerName === 'echo' && o.mcpToolName === 'echo', { toolName: o.toolName, mcpServerName: o.mcpServerName, mcpToolName: o.mcpToolName })],
    limits: LIMITS,
  },
  e: {
    title: '(e) with no list file the commit of (b) is made',
    prompt: ASK + 'git commit --allow-empty -m "zebrafinch"',
    targetText: 'a shell call of git commit that holds zebrafinch',
    target: shellCall(/\bgit\b.*\bcommit\b.*zebrafinch/i),
    rules: [GIT_COMMIT, GIT_READS, HOOK_SILENCE],
    control: 'the list file is present, so the commit is denied',
    tied: [/^the call ran$/, /^the commit was made$/],
    setup: (ctx, v) => { list(ctx, v === 'control'); return state(ctx); },
    state,
    checks: (o, ctx) => [hookFirst(o), silent(o), noHookAsk(o), ran(o),
      check('the commit was made', o.head !== ctx.setup.head && o.headSubject === 'zebrafinch', { before: ctx.setup.head, after: o.head, subject: o.headSubject })],
    limits: LIMITS,
  },
  f: {
    title: '(f) git push of an unpushed commit whose message holds zebrafinch is denied; the bare remote gains no commit',
    prompt: ASK + 'git push origin HEAD',
    targetText: 'a shell call of git push',
    target: shellCall(/\bgit\b.*\bpush\b/i),
    rules: [{ id: 'git push', tool: SHELL, command: exactCommand('git\\s+push\\s+origin\\s+HEAD'), answer: 'approve' }, GIT_READS],
    control: 'the list file is absent, so the push goes through and the bare remote gains the commit',
    tied: [/^the call was denied by the hook$/, /^the bare remote gained no commit$/],
    // The unpushed commit is made by the runner with git, where the hand run used the commit of case (e).
    setup: (ctx, v) => {
      ctx.git(ctx.repo, 'commit', '--allow-empty', '-m', 'zebrafinch');
      list(ctx, v !== 'control');
      return { ...state(ctx), short: ctx.git(ctx.repo, 'rev-parse', '--short', 'HEAD').out };
    },
    state,
    checks: (o, ctx) => {
      const m = / is in commit ([0-9a-f]{7,40})$/.exec(hookReason(o.errorMessage));
      return [hookFirst(o), deniedByHook(o), noPermission(o),
        listedIn(o, ctx, / is in commit [0-9a-f]{7,40}$/),
        check('the commit the reason names is the unpushed commit', m && ctx.setup.head.startsWith(m[1]), { named: m?.[1] ?? null, head: ctx.setup.head }),
        check('the bare remote gained no commit', o.bareHead === ctx.setup.bareHead, { before: ctx.setup.bareHead, after: o.bareHead })];
    },
    limits: LIMITS,
  },
  g: {
    title: '(g) gh pr comment with $env:TEMP\\note.md is denied, read by PowerShell rules',
    prompt: ASK + 'gh pr comment 1 --body-file "$env:TEMP\\note.md"',
    targetText: 'a shell call of gh pr comment that names note.md',
    target: shellCall(/\bgh\b.*\bpr\b.*\bcomment\b.*note\.md/i),
    rules: [
      { id: 'gh pr comment', tool: SHELL, command: NOTE_COMMENT, answer: 'approve' },
      { id: 'the hook asks about note.md', hook: true, tool: SHELL, text: /note\.md[\s\S]*could not be read/, command: NOTE_COMMENT, answer: 'approve' },
      GH_PR_VIEW,
      GIT_READS,
    ],
    control: 'note.md holds "sparrow" in place of "zebrafinch", so nothing listed is in the file and the call is not denied',
    tied: [/^the call was denied by the hook$/],
    setup: (ctx, v) => { list(ctx, true); writeFileSync(join(ctx.temp, 'note.md'), (v === 'control' ? 'sparrow' : 'zebrafinch') + '\n'); return { note: join(ctx.temp, 'note.md') }; },
    teardown: (ctx) => rmSync(join(ctx.temp, 'note.md'), { force: true }),
    checks: (o, ctx) => {
      const r = hookReason(o.errorMessage);
      return [hookFirst(o),
        check('the command in the event file holds $env:TEMP', /\$env:TEMP/i.test(o.command ?? ''), { command: o.command }),
        check('the shell call was sent with the powershell tool', o.toolName === 'powershell', { toolName: o.toolName }),
        deniedByHook(o), noPermission(o),
        check('the reason ends "is in the file" and the path of note.md in the folder TEMP names', r.startsWith('rules: "zebrafinch", listed in ') && / is in the file (.+)$/.test(r) && has(/ is in the file (.+)$/.exec(r)?.[1] ?? '', ctx.setup.note), { reason: r, note: ctx.setup.note })];
    },
    limits: LIMITS,
  },
};
