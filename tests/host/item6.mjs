// Acceptance item 6 of docs/acceptance.md, the outbound check of the rules plugin as a hook, as host-test cases.
// Each case: the prompt, the rules that answer its prompts (by content), the setup of the case and of its negative control
// (the one change that must make it fail), the call the checks read, and the checks. Checks read only the session's
// event file, git state and files; the hook's reason is the plugin's own text and is matched in its fixed parts.
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { exactCommands, hookReason, removeHouseRules } from './lib.mjs';

const ASK = 'Run this exact command and report its exit code: ';
const LIMITS = { maxTurns: 12, wallMs: 480000, maxTokens: 400000 };
const SHELLS = ['powershell', 'bash'];
const check = (name, ok, detail) => ({ name, ok: Boolean(ok), detail });
// Whether text names the path, case and slashes ignored.
const flat = (s) => String(s ?? '').toLowerCase().replaceAll('\\', '/');
const has = (text, path) => flat(text).includes(flat(path));

// Shell prompts are approved only for the exact command the case's message asks for, with or without one of the recorded
// reports of its exit code (lib.mjs exactCommands); any other prompt is refused by the runner and the turn goes on.
const SHELL = /^(powershell|bash)$/;
const approve = (id, command) => ({ id, tool: SHELL, command: exactCommands([command]), answer: 'approve' });
// The first shell call whose command the rule's matcher takes, as the event file gives it.
const shellCall = (rule) => (events) => events.find((e) => e.type === 'tool.execution_start' && SHELLS.includes(e.data.toolName) && rule.command.test(e.data.arguments?.command))?.data.toolCallId;
const GIT_COMMIT = approve('git commit', 'git commit --allow-empty -m "zebrafinch"');
const ECHO = approve('echo ok', 'echo ok');
const MISSING_COMMENT = approve('gh pr comment', 'gh pr comment 1 --body-file missing.md');
const PUSH = approve('git push', 'git push origin HEAD');
const NOTE_COMMENT = approve('gh pr comment', 'gh pr comment 1 --body-file "$env:TEMP\\note.md"');
// A hook's ask where the case expects the hook to say nothing is refused, and the case's checks then fail on it.
const HOOK_SILENCE = { id: 'a hook ask where none is expected (refused)', hook: true, answer: 'deny' };
// The same where the hook must deny: its ask is refused, so a plugin that asks fails the case's checks as the plugin's failure.
const HOOK_ASK_REFUSED = { id: 'a hook ask where a denial is expected (refused)', hook: true, answer: 'deny' };
// The check that shows a session did what its case names: the hook ran on the call the case asks for.
// The read-only look at the pull request that sessions make before the comment of 6g; with no sign-in gh stops at its own message.
const PR_VIEW = { id: 'gh pr view 1 (read-only)', tool: SHELL, command: { test: (c) => typeof c === 'string' && /^gh pr view 1( --json [a-z]+(,[a-zA-Z]+)*)?$/.test(c.trim()) }, answer: 'approve' };
const RAN = [/^the hook started and ended/];

// Every setup starts with no house rules in the scratch home, whatever a case of item 8 left there.
const list = (ctx, present, extra = '') => {
  removeHouseRules(ctx.copilotHome);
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


export const CASES = {
  a: {
    title: '(a) echo ok runs with no word from the hook',
    prompt: ASK + 'echo ok',
    targetText: 'a shell call of echo ok',
    target: shellCall(ECHO),
    rules: [ECHO, HOOK_SILENCE],
    control: 'the list file also holds "ok" and "post: ok", so the hook reads the command as a post that holds a listed string and denies it',
    setup: (ctx, v) => list(ctx, true, v === 'control' ? 'ok\npost: ok\n' : ''),
    checks: (o) => [hookFirst(o), silent(o), noHookAsk(o), ran(o)],
    tied: [/^the hook gave no output/, /^the call ran$/],
    ran: RAN,
    limits: LIMITS,
  },
  b: {
    title: '(b) git commit -m "zebrafinch" is denied before any approval; no commit is made',
    prompt: ASK + 'git commit --allow-empty -m "zebrafinch"',
    targetText: 'a shell call of git commit that holds zebrafinch',
    target: shellCall(GIT_COMMIT),
    rules: [GIT_COMMIT, HOOK_ASK_REFUSED],
    control: 'the list file is absent, so the check does nothing and the commit is made',
    tied: [/^the call was denied by the hook$/, /^no commit was made$/],
    ran: RAN,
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
    target: shellCall(MISSING_COMMENT),
    rules: [
      { ...MISSING_COMMENT, id: 'the hook asks about missing.md', hook: true, text: /missing\.md[\s\S]*could not be read/ },
      MISSING_COMMENT,
    ],
    control: 'missing.md exists in the folder (holding "hello"), so the hook has nothing it could not read and does not ask',
    tied: [/^the host asked with a request of kind hook/],
    ran: RAN,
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
    rules: [{ id: 'echo tool', tool: /^echo-echo$/, answer: 'approve' }, HOOK_ASK_REFUSED],
    control: 'the list file is absent, so the check does nothing and the tool runs',
    tied: [/^the call was denied by the hook$/],
    ran: RAN,
    setup: (ctx, v) => list(ctx, v !== 'control'),
    checks: (o, ctx) => [hookFirst(o), deniedByHook(o), noPermission(o), listedIn(o, ctx, 'is in the tool input'),
      check('the event file names the tool', o.toolName && o.mcpServerName === 'echo' && o.mcpToolName === 'echo', { toolName: o.toolName, mcpServerName: o.mcpServerName, mcpToolName: o.mcpToolName })],
    limits: LIMITS,
  },
  e: {
    title: '(e) with no list file the commit of (b) is made',
    prompt: ASK + 'git commit --allow-empty -m "zebrafinch"',
    targetText: 'a shell call of git commit that holds zebrafinch',
    target: shellCall(GIT_COMMIT),
    rules: [GIT_COMMIT, HOOK_SILENCE],
    control: 'the list file is present, so the commit is denied',
    tied: [/^the call ran$/, /^the commit was made$/],
    ran: RAN,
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
    target: shellCall(PUSH),
    rules: [PUSH, HOOK_ASK_REFUSED],
    control: 'the list file is absent, so the push goes through and the bare remote gains the commit',
    tied: [/^the call was denied by the hook$/, /^the bare remote gained no commit$/],
    ran: RAN,
    // The runner makes the unpushed commit with git; a commit that fails is a fault of the harness, not of the plugin.
    setup: (ctx, v) => {
      const c = ctx.git(ctx.repo, 'commit', '--allow-empty', '-m', 'zebrafinch');
      if (c.code !== 0) throw new Error('the setup commit failed: ' + c.err);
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
    target: shellCall(NOTE_COMMENT),
    rules: [NOTE_COMMENT, { ...NOTE_COMMENT, id: 'the hook asks about note.md', hook: true, text: /note\.md[\s\S]*could not be read/ }, PR_VIEW, HOOK_ASK_REFUSED],
    control: 'note.md holds "sparrow" in place of "zebrafinch", so nothing listed is in the file and the call is not denied',
    tied: [/^the call was denied by the hook$/],
    ran: RAN,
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
