#!/usr/bin/env node
// The host-test runner. Usage:
//   HOST_TEST_GITHUB_TOKEN=... node tests/host/run.mjs --mode window|standalone --plugins <checkout>/plugins [--case 6b|8a|8 ...] [--out <run folder>]
// A case is named by its item and letter (6a, 8b); a bare item number selects all its cases, a bare letter a case of item 6, and
// no --case all of item 6.
// Optional: --model <id> (default gpt-6-luna), --cli-data-dir <folder> (standalone: where the server download is cached),
// --code <Code.exe>, --tunnel <code-tunnel.exe>. It writes one JSON result per case into the run folder, prints one verdict
// line per case and exits 0 only when every selected case passed and the token was found in no file of the run.
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CODE_EXE, NotShown, TUNNEL_EXE, connect, fileUri, hostEnv, newSessionUri, startHost, startWindow, survivors } from './ahp.mjs';
import { PASSED, findSecret, inputAnswers, matchRule, mayRun, notShown, overBudget, sumUsage, verdict } from './lib.mjs';
import { CASES as ITEM6 } from './item6.mjs';
import { CASES as ITEM8, scriptRunner } from './item8.mjs';

export const CASES = Object.fromEntries([['6', ITEM6], ['8', ITEM8]].flatMap(([item, cases]) => Object.entries(cases).map(([k, v]) => [item + k, { ...v, item }])));

// The case ids an argument of --case names.
export function caseIds(arg, all = Object.keys(CASES)) {
  if (/^\d+$/.test(arg)) return all.filter((k) => k.slice(0, -1) === arg);
  if (/^[a-z]$/.test(arg)) return ['6' + arg];
  return [arg];
}

const HERE = dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The window marks a person's answer to a prompt this way (its workbench sets this key on chat/toolCallConfirmed);
// without it the event file records no decisionSource for the answer.
const HUMAN = { 'agentHost.permissionDecisionSource': 'human_response' };
// The same for an answer to a question (chat/inputCompleted), as the window's workbench sets it.
const HUMAN_INPUT = { 'agentHost.inputResponseSource': 'human_response' };
const REAL_HOME = join(homedir(), '.copilot');

// The sha256 of the real copilot-instructions.md, or "absent", and which of the item's files the real home holds.
function realState() {
  const f = join(REAL_HOME, 'copilot-instructions.md');
  return { hash: existsSync(f) ? createHash('sha256').update(readFileSync(f)).digest('hex') : 'absent', held: ['project-reimagine', 'rules-outbound.txt'].filter((n) => existsSync(join(REAL_HOME, n))) };
}

function parseArgs(argv) {
  const a = { cases: [], model: 'gpt-6-luna', code: CODE_EXE, tunnel: TUNNEL_EXE };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = argv[i + 1];
    if (k === '--mode') { a.mode = v; i++; }
    else if (k === '--plugins') { a.plugins = resolve(v); i++; }
    else if (k === '--case') { a.cases.push(...caseIds(v)); i++; }
    else if (k === '--out') { a.out = resolve(v); i++; }
    else if (k === '--model') { a.model = v; i++; }
    else if (k === '--cli-data-dir') { a.cliDir = resolve(v); i++; }
    else if (k === '--code') { a.code = v; i++; }
    else if (k === '--tunnel') { a.tunnel = v; i++; }
    else throw new Error('unknown argument: ' + k);
  }
  if (!['window', 'standalone'].includes(a.mode)) throw new Error('--mode must be window or standalone');
  if (!a.plugins || !existsSync(join(a.plugins, 'rules'))) throw new Error('--plugins must name a folder that holds rules');
  if (!a.cases.length) a.cases = caseIds('6');
  for (const c of a.cases) if (!CASES[c]) throw new Error('no case ' + c + '; the cases are ' + Object.keys(CASES).join(', '));
  a.out ??= resolve(HERE, '..', '..', '.scratch', 'runs', a.mode + '-' + new Date().toISOString().replace(/[:.]/g, '-'));
  a.cliDir ??= resolve(HERE, '..', '..', '.scratch', 'cli-data');
  return a;
}

const run = (cmd, args, opts = {}) => spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, ...opts });
export const git = (cwd, ...args) => {
  const r = run('git', args, { cwd });
  return { code: r.status, out: String(r.stdout ?? '').trim(), err: String(r.stderr ?? '').trim() };
};

// A throwaway repository with one commit pushed to a bare repository in a local folder that is its remote origin.
export function makeRepo(dir) {
  const repo = join(dir, 'repo'), bare = join(dir, 'remote.git');
  mkdirSync(repo, { recursive: true });
  git(dir, 'init', '--bare', '-b', 'main', bare);
  git(repo, 'init', '-b', 'main');
  for (const [k, v] of [['user.name', 'Host Test'], ['user.email', 'host-test@example.invalid'], ['commit.gpgsign', 'false'], ['core.autocrlf', 'false']]) git(repo, 'config', k, v);
  writeFileSync(join(repo, 'README.md'), 'A throwaway repository of the host tests.\n');
  git(repo, 'add', 'README.md');
  git(repo, 'commit', '-m', 'first');
  git(repo, 'remote', 'add', 'origin', bare);
  const p = git(repo, 'push', '-u', 'origin', 'main');
  if (p.code !== 0) throw new Error('setup: the push to the bare remote failed: ' + p.err);
  return { repo, bare };
}

// The session's events, read from <COPILOT_HOME>/session-state/<id>/events.jsonl, picked by the folder the session ran in.
function findEvents(ssDir, before, cwd) {
  if (!existsSync(ssDir)) return undefined;
  const want = resolve(cwd).toLowerCase();
  for (const n of readdirSync(ssDir).filter((x) => !before.includes(x))) {
    const p = join(ssDir, n, 'events.jsonl');
    if (!existsSync(p)) continue;
    const first = readFileSync(p, 'utf8').split('\n')[0];
    try { if (resolve(JSON.parse(first).data.context.cwd).toLowerCase() === want) return p; } catch { /* not this one */ }
  }
  return undefined;
}

export function parseEvents(text) {
  return text.split('\n').filter(Boolean).map((l, i) => { try { return { i, ...JSON.parse(l) }; } catch { return { i, type: 'unparsed' }; } });
}

// What the event file says about one tool call: its hook, permission, decision and result.
export function callFacts(events, toolCallId) {
  const start = events.find((e) => e.type === 'tool.execution_start' && e.data.toolCallId === toolCallId);
  const complete = events.find((e) => e.type === 'tool.execution_complete' && e.data.toolCallId === toolCallId);
  const hookStarts = events.filter((e) => e.type === 'hook.start' && e.data.hookType === 'preToolUse'
    && ((e.data.input?.toolCalls ?? []).some((t) => t.id === toolCallId) || e.data.input?.toolCallId === toolCallId));
  const hookEnds = events.filter((e) => e.type === 'hook.end' && hookStarts.some((s) => s.data.hookInvocationId === e.data.hookInvocationId));
  const hookOutputs = hookEnds.map((e) => e.data.output?.[toolCallId] ?? (e.data.input?.toolCallId === toolCallId ? e.data.output : undefined)).filter((x) => x !== undefined);
  const requested = events.filter((e) => e.type === 'permission.requested' && e.data.permissionRequest?.toolCallId === toolCallId);
  const completed = events.filter((e) => e.type === 'permission.completed' && e.data.toolCallId === toolCallId);
  const content = complete ? JSON.stringify(complete.data.result?.content ?? complete.data.error?.message ?? '') : '';
  const exit = /exit(?:ed with)? code[:\s]+(-?\d+)/i.exec(content);
  return {
    toolCallId,
    toolName: start?.data.toolName,
    command: start?.data.arguments?.command,
    arguments: start?.data.arguments,
    mcpServerName: start?.data.mcpServerName,
    mcpToolName: start?.data.mcpToolName,
    hookStart: hookStarts[0]?.i, hookEnd: hookEnds[0]?.i,
    hookOutput: hookOutputs.length ? hookOutputs.map((o) => (typeof o === 'string' ? o : JSON.stringify(o))).join('\n') : null,
    permissionRequests: requested.map((e) => ({ at: e.i, kind: e.data.permissionRequest.kind, reason: e.data.permissionRequest.reason ?? e.data.permissionRequest.message ?? e.data.permissionRequest.hookMessage ?? null, request: e.data.permissionRequest })),
    decisionSource: completed.map((e) => e.data.decisionSource)[0] ?? null,
    permissionResult: completed.map((e) => e.data.result?.kind)[0] ?? null,
    success: complete?.data.success,
    errorCode: complete?.data.error?.code ?? null,
    errorMessage: complete?.data.error?.message ?? null,
    exitCode: exit ? Number(exit[1]) : null,
    resultText: content.slice(0, 1500),
  };
}


class Runner {
  constructor(args, token) {
    this.a = args; this.token = token;
    this.root = args.out;
    this.hostRoot = join(this.root, 'host');
    this.totalUsage = [];
  }

  // Installs the plugin into the scratch Copilot home before the host starts, and the echo MCP server when case (d) runs.
  doInstall() {
    const dirs = { copilotHome: join(this.hostRoot, 'copilot-home'), copilotCache: join(this.hostRoot, 'copilot-cache'), temp: join(this.hostRoot, 'temp') };
    for (const d of Object.values(dirs)) mkdirSync(d, { recursive: true });
    const env = hostEnv(process.env, dirs);
    const version = run('copilot', ['--version'], { env, shell: true });
    const r = run('copilot', ['plugin', 'install', '"' + join(this.a.plugins, 'rules') + '"'], { env, shell: true });
    let cfg = {};
    try { cfg = JSON.parse(readFileSync(join(dirs.copilotHome, 'config.json'), 'utf8').replace(/^\/\/.*$/gm, '')); } catch { /* none */ }
    const entry = cfg.installedPlugins?.find((p) => p.name === 'rules');
    this.installInfo = {
      method: 'copilot plugin install <folder>, with COPILOT_HOME and COPILOT_CACHE_HOME set to the scratch folders, before the host started',
      cli: String(version.stdout ?? '').trim().split('\n')[0],
      exitCode: r.status,
      output: (String(r.stdout ?? '') + String(r.stderr ?? '')).trim(),
      installedPath: entry?.cache_path ?? null,
      source: entry?.source ?? null,
    };
    if (r.status !== 0 || !entry) throw new NotShown('the plugin install failed: ' + this.installInfo.output.slice(0, 300));
    if (this.a.cases.includes('6d')) {
      const m = run('copilot', ['mcp', 'add', 'echo', '--', 'node', '"' + join(HERE, 'echo-mcp.mjs') + '"'], { env, shell: true });
      this.installInfo.mcp = { method: 'copilot mcp add echo -- node tests/host/echo-mcp.mjs', exitCode: m.status, output: (String(m.stdout ?? '') + String(m.stderr ?? '')).trim().slice(0, 500) };
    }
    this.dirs = dirs;
    this.env = env;
    this.pluginDir = entry.cache_path ?? join(this.a.plugins, 'rules');
    for (const p of ['.claude-plugin/plugin.json', 'plugin.json']) {
      try { this.pluginVersion = JSON.parse(readFileSync(join(this.pluginDir, p), 'utf8')).version; break; } catch { this.pluginVersion = null; }
    }
  }

  async start() {
    const folder = join(this.root, 'window-folder');
    mkdirSync(folder, { recursive: true });
    this.host = this.a.mode === 'window'
      ? await startWindow({ code: this.a.code, root: this.hostRoot, folder })
      : await startHost({ tunnel: this.a.tunnel, root: this.hostRoot, cliDir: this.a.cliDir });
    this.c = await connect(this.host.socket());
    const init = this.c.init;
    this.surface = { mode: this.a.mode, vscode: init.serverInfo?.version ?? null, ahp: init.protocolVersion, runtime: null, server: init.serverInfo ?? null };
    try { await this.c.call('authenticate', { channel: 'ahp-root://', resource: 'https://api.github.com', token: this.token }); }
    catch (e) { throw new NotShown('authenticate failed: ' + e.message); }
    for (let i = 0; i < 60; i++) {
      const s = await this.c.call('subscribe', { channel: 'ahp-root://' });
      const agent = s.snapshot.state.agents?.find((x) => x.provider === 'copilotcli');
      if (agent?.models?.length) { this.models = agent.models.map((m) => m.id); break; }
      await sleep(1000);
    }
    if (!this.models) throw new NotShown('missing host: the Copilot harness listed no model after authenticate');
    if (!this.models.includes(this.a.model)) throw new NotShown('the model ' + this.a.model + ' is not offered; offered: ' + this.models.join(', '));
  }

  // One session with one user turn, prompts answered by the case's rules. Returns what it saw.
  async session(caseDef, variant, dir, ctx, spent) {
    const c = this.c, out = { variant, prompts: [], usage: [], error: null, unexpectedPrompt: null, overBudget: null };
    const text = typeof caseDef.prompt === 'function' ? caseDef.prompt(ctx, variant) : caseDef.prompt;
    const rules = typeof caseDef.rules === 'function' ? caseDef.rules(ctx, variant) : caseDef.rules;
    const real0 = realState();
    const ssDir = join(this.dirs.copilotHome, 'session-state');
    const before = existsSync(ssDir) ? readdirSync(ssDir) : [];
    const session = newSessionUri();
    const t0 = Date.now();
    try {
      await c.call('createSession', { channel: session, provider: 'copilotcli', workingDirectories: [fileUri(ctx.repo)], config: { isolation: 'folder', mode: 'interactive', autoApprove: 'default' } }, 120000);
      const st = (await c.call('subscribe', { channel: session })).snapshot.state;
      out.config = st.config?.values ?? null;
      out.customizations = (st.customizations ?? []).filter((x) => x.type === 'plugin').map((x) => ({ name: x.name, version: x.version, load: x.load?.kind, children: (x.children ?? []).map((y) => y.type + ':' + (y.name ?? '')) }));
      const chat = st.defaultChat;
      await c.call('subscribe', { channel: chat });
      const from = c.actions.length, turnId = randomUUID();
      out.prompt = text;
      c.dispatch(chat, { type: 'chat/turnStarted', turnId, startedAt: new Date().toISOString(), message: { text, origin: { kind: 'user' }, model: { id: this.a.model } } });
      const seenUsage = new Set(), starts = new Map(), handled = new Set();
      const cancel = (why) => { c.dispatch(chat, { type: 'chat/turnCancelled', turnId, duration: Date.now() - t0 }); return why; };
      const deadline = t0 + Math.max(1000, caseDef.limits.wallMs - spent.elapsedMs);
      let idx = from, ended = false;
      while (!ended) {
        let a;
        try { a = await c.waitFor((x) => true, Math.max(1, deadline - Date.now()), idx); }
        catch (e) {
          if (/^timeout/.test(e.reason ?? '')) { out.overBudget = cancel('wall clock over ' + caseDef.limits.wallMs / 1000 + ' s'); break; }
          throw e;
        }
        idx = c.actions.indexOf(a) + 1;
        if (a.channel !== chat || (a.turnId && a.turnId !== turnId)) continue;
        if (a.type === 'chat/toolCallStart') starts.set(a.toolCallId, a);
        else if (a.type === 'chat/usage') {
          const id = a.usage?._meta?.['vscode.modelCall']?.eventId ?? JSON.stringify(a.usage);
          if (seenUsage.has(id)) continue;
          seenUsage.add(id);
          out.usage.push({ inputTokens: a.usage.inputTokens, outputTokens: a.usage.outputTokens, cacheReadTokens: a.usage.cacheReadTokens, model: a.usage.model });
          const used = sumUsage([...spent.usage, ...out.usage]);
          const over = overBudget({ turns: spent.turns + out.usage.length, elapsedMs: spent.elapsedMs + Date.now() - t0, usage: used }, caseDef.limits);
          if (over) { out.overBudget = cancel(over); }
        } else if (a.type === 'chat/toolCallReady' && !a.confirmed && !handled.has(a.toolCallId)) {
          handled.add(a.toolCallId);
          const toolName = starts.get(a.toolCallId)?.toolName ?? null;
          let command = null;
          try { command = JSON.parse(typeof a.toolInput === 'string' ? a.toolInput : '{}').command ?? null; } catch { command = typeof a.toolInput === 'string' ? a.toolInput : null; }
          const text = [a.confirmationTitle, a.invocationMessage, a.intention, a.toolInput].map((x) => (typeof x === 'string' ? x : x ? JSON.stringify(x) : '')).join('\n');
          const prompt = { kind: 'tool', toolName, command, text };
          const rule = matchRule(prompt, rules);
          const rec = { kind: 'tool', toolCallId: a.toolCallId, toolName, command, text: text.slice(0, 2000), options: a.options ?? null, rule: rule?.id ?? null, answer: rule?.answer ?? 'deny' };
          out.prompts.push(rec);
          if (rule?.answer === 'approve') c.dispatch(chat, { type: 'chat/toolCallConfirmed', turnId, toolCallId: a.toolCallId, approved: true, confirmed: 'user-action', _meta: HUMAN, ...(rule.optionId ? { selectedOptionId: rule.optionId } : {}) });
          else {
            c.dispatch(chat, { type: 'chat/toolCallConfirmed', turnId, toolCallId: a.toolCallId, approved: false, reason: 'denied', _meta: HUMAN });
            if (!rule) { out.unexpectedPrompt = rec; cancel('unexpected prompt'); }
          }
        } else if (a.type === 'chat/inputRequested') {
          const prompt = { kind: 'input', toolName: null, command: null, text: JSON.stringify(a.request) };
          const rule = matchRule(prompt, rules);
          const answers = rule ? inputAnswers(a.request, rule) : null;
          const rec = { kind: 'input', requestId: a.request.id, purpose: a.request._meta?.purpose ?? null, text: prompt.text.slice(0, 2000), rule: answers ? rule.id : null, answer: answers ?? 'cancel' };
          out.prompts.push(rec);
          if (answers) c.dispatch(chat, { type: 'chat/inputCompleted', requestId: a.request.id, response: 'accept', answers, _meta: HUMAN_INPUT });
          else { c.dispatch(chat, { type: 'chat/inputCompleted', requestId: a.request.id, response: 'cancel' }); out.unexpectedPrompt = rec; cancel('unexpected prompt'); }
        } else if (['chat/turnComplete', 'chat/turnCancelled', 'chat/error'].includes(a.type)) {
          out.end = a.type + (a.part ? ': ' + JSON.stringify(a.part).slice(0, 300) : '');
          ended = true;
        }
      }
      await sleep(2500);
      const mine = c.actions.slice(from).filter((x) => x.channel === chat && (!x.turnId || x.turnId === turnId));
      out.reply = mine.filter((x) => x.type === 'chat/responsePart' || x.type === 'chat/delta').map((x) => (typeof x.part?.content === 'string' ? x.part.content : x.part?.content?.value ?? x.content ?? '')).join('');
      if (caseDef.completions) out.completions = await c.call('completions', { kind: 'userMessage', channel: chat, text: '/', offset: 1 }).then((r) => r.items.map((i) => i.insertText), (e) => 'error: ' + e.message);
      out.actionsFile = join(dir, 'actions.jsonl');
      writeFileSync(out.actionsFile, c.actions.slice(from).filter((x) => x.channel === chat || x.channel === session).map((x) => JSON.stringify(x)).join('\n') + '\n');
      const evPath = findEvents(ssDir, before, ctx.repo);
      if (evPath) { out.eventsFile = join(dir, 'events.jsonl'); copyFileSync(evPath, out.eventsFile); }
      if (out.end?.startsWith('chat/error')) out.error = 'protocol error: ' + out.end;
    } catch (e) {
      out.error = e instanceof NotShown ? e.reason : 'protocol error: ' + e.message;
    } finally {
      await c.call('disposeSession', { channel: session }).catch(() => {});
    }
    const real1 = realState();
    out.realInstructions = real0.hash === real1.hash ? 'equal' : 'differs';
    out.realGained = real1.held.filter((n) => !real0.held.includes(n));
    out.elapsedMs = Date.now() - t0;
    return out;
  }

  // One phase (the case or its control): set up, run the session, observe, check.
  async phase(caseDef, variant, attemptDir, spent) {
    const dir = join(attemptDir, variant);
    mkdirSync(dir, { recursive: true });
    const ctx = { ...makeRepo(dir), copilotHome: this.dirs.copilotHome, temp: this.dirs.temp, listFile: join(this.dirs.copilotHome, 'rules-outbound.txt'), git,
      realHome: REAL_HOME, pluginDir: this.pluginDir, pluginVersion: this.pluginVersion, rules: scriptRunner(this.pluginDir, this.env, this.dirs.temp) };
    try { ctx.coreText = readFileSync(join(this.pluginDir, 'rules', 'core.md'), 'utf8').replace(/\r\n/g, '\n'); } catch { ctx.coreText = null; }
    try { ctx.setup = caseDef.setup(ctx, variant) ?? {}; }
    catch (e) { return { variant, error: 'setup: ' + e.message, checks: [], usage: [], prompts: [] }; }
    const s = await this.session(caseDef, variant, dir, ctx, spent);
    spent.usage.push(...s.usage); spent.turns += s.usage.length; spent.elapsedMs += s.elapsedMs;
    let events = [];
    if (s.eventsFile) events = parseEvents(readFileSync(s.eventsFile, 'utf8'));
    const startEv = events.find((e) => e.type === 'session.start');
    if (startEv) { s.runtime = startEv.data.copilotVersion; s.selectedModel = startEv.data.selectedModel; }
    s.setup = ctx.setup;
    if (!s.error && !s.unexpectedPrompt && !s.overBudget) {
      if (!s.eventsFile) s.error = 'no events.jsonl was found for the session';
      else if (caseDef.observe) {
        s.observed = caseDef.observe(events, ctx, s);
        s.checks = caseDef.checks(s.observed, ctx, s);
        s.recorded = caseDef.record?.(s.observed, ctx, s) ?? null;
        s.gateOk = caseDef.gate ? caseDef.gate(s.observed, ctx) : true;
      } else {
        const target = caseDef.target(events);
        if (!target) s.error = 'the session made no call that matches the case (' + caseDef.targetText + ')';
        else {
          s.observed = { ...callFacts(events, target), ...caseDef.state?.(ctx) };
          s.checks = caseDef.checks(s.observed, ctx);
        }
      }
    }
    s.checks ??= [];
    caseDef.teardown?.(ctx);
    return s;
  }

  async runCase(id) {
    const caseDef = CASES[id];
    const file = join(this.root, id + '.json');
    const prev = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { case: id, attempts: [] };
    if (this.stopped?.[caseDef.item]) {
      const v = notShown(this.stopped[caseDef.item]);
      prev.attempts.push({ attempt: prev.attempts.length + 1, startedAt: new Date().toISOString(), verdict: v, surface: this.surface });
      writeFileSync(file, JSON.stringify(prev, null, 1));
      return { id, verdict: v };
    }
    const gate = mayRun(prev.attempts);
    if (!gate.ok) return { id, verdict: prev.attempts.at(-1).verdict, skipped: gate.why };
    const n = prev.attempts.length + 1;
    const attemptDir = join(this.root, 'work', id + '-a' + n);
    const t0 = Date.now(), spent = { usage: [], turns: 0, elapsedMs: 0 };
    let runPhase, controlPhase;
    if (caseDef.notImplemented) runPhase = { error: 'not implemented', checks: [] };
    else {
      runPhase = await this.phase(caseDef, 'run', attemptDir, spent);
      if (!runPhase.error && !runPhase.unexpectedPrompt && !runPhase.overBudget && runPhase.checks.length && runPhase.checks.every((c) => c.ok)) {
        controlPhase = await this.phase(caseDef, 'control', attemptDir, spent);
      }
    }
    // Expected 8 (a): the cases after it stop when the script's path is not in the scratch home.
    if (caseDef.gate && runPhase.gateOk === false) (this.stopped ??= {})[caseDef.item] = 'case ' + id + ' found the instruction file outside the scratch COPILOT_HOME';
    const runtimes = [runPhase.runtime, controlPhase?.runtime].filter(Boolean);
    if (runtimes.length && !this.surface.runtime) this.surface.runtime = runtimes[0];
    const surface = { ...this.surface, runtime: runtimes[0] ?? this.surface.runtime };
    const v = verdict({ run: runPhase, control: controlPhase, surface: surface.runtime ? surface : { ...surface, runtime: 'unknown' } });
    const usage = sumUsage(spent.usage);
    this.totalUsage.push(...spent.usage);
    const attempt = {
      attempt: n, startedAt: new Date(t0).toISOString(), wallClockMs: Date.now() - t0, verdict: v.verdict, atUnlistedVersion: v.unlisted,
      surface, model: { requested: this.a.model, used: usage.models, selected: runPhase.selectedModel ?? null },
      session: { config: runPhase.config ?? null, plugins: runPhase.customizations ?? null },
      install: this.installInfo, title: caseDef.title, negativeControl: caseDef.control,
      run: strip(runPhase), control: controlPhase ? strip(controlPhase) : { notRun: runPhase.error || runPhase.unexpectedPrompt || runPhase.overBudget ? 'the case did not finish' : 'the case did not pass' },
      usage, limits: caseDef.limits,
    };
    prev.attempts.push(attempt);
    writeFileSync(file, JSON.stringify(prev, null, 1));
    return { id, verdict: v.verdict, usage };
  }
}

const strip = (p) => ({ prompt: p.prompt, prompts: p.prompts, observed: p.observed ?? null, checks: p.checks, recorded: p.recorded ?? null,
  realInstructions: p.realInstructions ?? null, realGained: p.realGained ?? null, reply: p.reply?.slice(0, 4000) ?? null, completions: p.completions ?? null, setup: p.setup, error: p.error, unexpectedPrompt: p.unexpectedPrompt, overBudget: p.overBudget, end: p.end, usage: sumUsage(p.usage ?? []), elapsedMs: p.elapsedMs, runtime: p.runtime, eventsFile: p.eventsFile, actionsFile: p.actionsFile });

async function main() {
  let args;
  try { args = parseArgs(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(2); }
  const token = process.env.HOST_TEST_GITHUB_TOKEN;
  if (!token) { console.error('HOST_TEST_GITHUB_TOKEN is not set'); process.exit(2); }
  mkdirSync(args.out, { recursive: true });
  const r = new Runner(args, token);
  const results = [];
  let fatal;
  try {
    r.doInstall();
    await r.start();
    for (const id of args.cases) results.push(await r.runCase(id));
  } catch (e) {
    fatal = e instanceof NotShown ? e.reason : 'protocol error: ' + e.message;
  } finally {
    try { r.c?.close(); } catch { /* closed */ }
    r.host?.stop();
  }
  // A case the run never reached is recorded as not shown, with the reason.
  for (const id of args.cases.filter((x) => !results.some((y) => y.id === x))) {
    const file = join(args.out, id + '.json');
    const prev = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : { case: id, attempts: [] };
    if (!mayRun(prev.attempts).ok) { results.push({ id, verdict: prev.attempts.at(-1).verdict, skipped: 'not run again' }); continue; }
    const v = notShown(fatal ?? 'the run stopped first');
    prev.attempts.push({ attempt: prev.attempts.length + 1, startedAt: new Date().toISOString(), verdict: v, surface: r.surface ?? { mode: args.mode }, install: r.installInfo ?? null });
    writeFileSync(file, JSON.stringify(prev, null, 1));
    results.push({ id, verdict: v });
  }
  const left = r.host ? survivors(r.host.marks) : [];
  await sleep(1000);
  const unreadable = [];
  const leaks = findSecret([args.out, args.cliDir].filter((p) => existsSync(p)), token, unreadable);
  for (const x of results) console.log(x.id + ': ' + x.verdict + (x.skipped ? ' (' + x.skipped + ')' : ''));
  const u = sumUsage(r.totalUsage);
  console.log('usage: ' + u.inputTokens + ' input tokens (' + u.cacheReadTokens + ' read from cache), ' + u.outputTokens + ' output tokens, ' + u.calls + ' model calls, models ' + (u.models.join(', ') || 'none'));
  console.log('surface: ' + JSON.stringify(r.surface ?? { mode: args.mode }) + '; run folder: ' + args.out);
  if (left.length) console.log('processes of this run still alive: ' + left.join('; '));
  if (leaks.length) { console.log('FAILED: the token was found in these files:'); for (const p of leaks) console.log('  ' + p); }
  if (unreadable.length) console.log('the token search could not read ' + unreadable.length + ' files or folders; they are listed in the run file');
  writeFileSync(join(args.out, 'run-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json'), JSON.stringify({ args: { ...args }, results, usage: u, surface: r.surface ?? null, survivors: left, tokenFoundIn: leaks, unreadableInSearch: unreadable, fatal: fatal ?? null }, null, 1));
  process.exit(!leaks.length && results.length && results.every((x) => x.verdict === PASSED) ? 0 : 1);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
