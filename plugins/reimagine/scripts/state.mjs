#!/usr/bin/env node
// state.mjs: what the loop, the gate and the audit recorded on this machine for one change, and the row of the
// recommendation table that the state gives. It reads files and runs local git reads; it writes nothing and
// reads no forge, so the facts of a pull request come in as arguments.
// Usage:
//   node state.mjs find <root> <ticket>...
//     prints {"matches":[{"branch","record","state","tickets"}]}: the loop records whose tickets list holds one.
//   node state.mjs row <root> [--new] [--branch <name>] [--base <name>] [--pr <n> --pr-state OPEN|MERGED|CLOSED --head <sha> [--draft]]
//     --pr needs --branch, the pull request's head branch, since the records are kept by branch.
//     prints the state, the row and its options as one JSON object. --new is a request for work that has no change yet.
// Exit 0, or 2 with one line on stderr for wrong arguments or a path that is no repository.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join as joinPath } from 'node:path';

const fail = (message) => { console.error('state: ' + message); process.exit(2); };
const [verb, rootArg, ...rest] = process.argv.slice(2);
if (!['find', 'row'].includes(verb) || !rootArg) fail('usage: state.mjs find <root> <ticket>... | row <root> [--new] [--branch <name>] [--base <name>] [--pr <n> --pr-state <state> --head <sha> [--draft]]');

const git = (...args) => {
  const r = spawnSync('git', ['-C', rootArg, ...args], { encoding: 'utf8' });
  return r.status === 0 ? r.stdout.trim() : null;
};
const top = git('rev-parse', '--show-toplevel');
if (top === null) fail(rootArg + ' is not a git repository');
// The loop keeps its record in the main checkout, also for a run in a linked worktree.
const common = git('rev-parse', '--path-format=absolute', '--git-common-dir');
const main = common && basename(common) === '.git' ? dirname(common) : top;
const roots = [...new Set([main, top])];

// Paths are printed with forward slashes, the form git prints and a request line takes on every system.
const join = (...parts) => joinPath(...parts).replace(/\\/g, '/');
// A path another tool wrote: on Windows a shell may give /c/x for C:/x.
const local = (path) => {
  const p = String(path).replace(/\\/g, '/');
  return process.platform === 'win32' ? p.replace(/^\/([a-zA-Z])\//, '$1:/') : p;
};
const norm = (path) => {
  const p = local(path).replace(/\/+$/, '');
  return process.platform === 'win32' ? p.toLowerCase() : p;
};
const json = (path) => { try { return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };
// A record is another tool's file and may hold any JSON: a list counts as the objects in it, an object only when it
// is no list, and a list of ids as its strings.
const list = (value) => (Array.isArray(value) ? value.filter((v) => v && typeof v === 'object') : []);
const object = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? value : null);
const strings = (value) => (Array.isArray(value) ? value.filter((v) => typeof v === 'string') : []);
const text = (value) => (typeof value === 'string' && value ? value : null);
const dirs = (path) => { try { return readdirSync(path, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { return []; } };
const slug = (branch) => branch.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60).replace(/-+$/, '');
const last = (value) => list(value).at(-1) ?? null;
const minutes = (run) => (run && run.started && run.ended ? Math.round((Date.parse(run.ended) - Date.parse(run.started)) / 60000) : null);
const finished = (runs) => last(list(runs).filter((r) => r.ended && r.state !== 'running'));
const short = (sha) => text(sha)?.slice(0, 7) ?? 'none';
const count = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');

const records = (stage, file) => roots.flatMap((r) => dirs(join(r, '.reimagine', stage))
  .map((d) => ({ dir: join(r, '.reimagine', stage, d), data: object(json(join(r, '.reimagine', stage, d, file))) })))
  .filter((rec) => rec.data);

if (verb === 'find') {
  if (!rest.length) fail('find needs a ticket');
  // The forms a request gives a ticket in, against the ids the loop's record keeps: github:<owner>/<repo>#<n>,
  // ado:<org>/<project>#<n>, sf:<case> and file:<absolute path>.
  const test = (t) => {
    const url = /^https?:\/\/[^/]+\/([^/]+)\/([^/]+)\/(?:issues|pull)\/(\d+)/.exec(t);
    if (url) return (id) => id === 'github:' + url[1] + '/' + url[2] + '#' + url[3];
    if (/^#\d+$/.test(t)) return (id) => id.startsWith('github:') && id.endsWith(t);
    if (/^AB#\d+$/i.test(t)) return (id) => id.startsWith('ado:') && id.endsWith(t.slice(2));
    if (/^\d+$/.test(t)) return (id) => id === 'sf:' + t || (/^(github|ado):/.test(id) && id.endsWith('#' + t));
    return (id) => id === t || id === 'sf:' + t || (id.startsWith('file:') && norm(id.slice(5)) === norm(t));
  };
  const holds = (ids, t) => ids.some(test(t));
  const matches = records('loop', 'steps.json')
    .filter((rec) => rest.some((t) => holds(strings(rec.data.tickets), t)))
    .map((rec) => ({ branch: text(rec.data.branch), record: rec.dir, state: text(last(rec.data.runs)?.state), tickets: strings(rec.data.tickets) }));
  console.log(JSON.stringify({ matches }, null, 2));
  process.exit(0);
}

const opt = {};
for (let i = 0; i < rest.length; i++) {
  const key = rest[i];
  if (key === '--draft' || key === '--new') opt[key.slice(2)] = true;
  else if (['--branch', '--base', '--pr', '--pr-state', '--head'].includes(key) && rest[i + 1] !== undefined) opt[key.slice(2)] = rest[++i];
  else fail('unknown argument ' + key);
}
if (opt.pr !== undefined && (!/^\d+$/.test(opt.pr) || !['OPEN', 'MERGED', 'CLOSED'].includes(opt['pr-state']) || !opt.head || !opt.branch)) fail('--pr needs a number, --pr-state OPEN, MERGED or CLOSED, --head, and --branch with the head branch');

const current = git('rev-parse', '--abbrev-ref', 'HEAD');
const branch = opt.new ? null : opt.branch ?? (current === 'HEAD' ? null : current);
const remote = (branch && git('config', '--get', 'branch.' + branch + '.remote')) || 'origin';
const rev = (ref) => (ref ? git('rev-parse', '--verify', '-q', ref + '^{commit}') : null);
const config = object(json(join(top, '.reimagine.json'))) ?? {};
// The base as the loop and the gate find it: the request, the configuration, the remote's default branch; then main,
// where a branch of that name exists.
const remoteHead = git('symbolic-ref', '--short', 'refs/remotes/' + remote + '/HEAD');
const base = opt.base ?? (typeof config.base === 'string' && config.base ? config.base : null)
  ?? (remoteHead ? remoteHead.slice(remote.length + 1) : null)
  ?? (rev('refs/remotes/' + remote + '/main') || rev('refs/heads/main') ? 'main' : null);
// The base a stage finds with no word of the request: the configuration's, else the remote's default branch. One the
// request gave that differs goes on to the stage in its form, base <branch>; a base given as <remote>/<branch> goes on
// as the branch.
const ownBase = (typeof config.base === 'string' && config.base ? config.base : null) ?? (remoteHead ? remoteHead.slice(remote.length + 1) : null);
const remotes = [...new Set([remote, ...(git('config', '--get-regexp', '^remote\\..*\\.url$') ?? '').split('\n').filter(Boolean).map((line) => line.split(' ')[0].slice(7, -4))])];
const named = opt.base && !rev('refs/heads/' + opt.base) ? remotes.find((r) => opt.base.startsWith(r + '/')) : null;
const bareBase = named ? opt.base.slice(named.length + 1) : opt.base;
const baseOnly = bareBase && bareBase !== ownBase ? 'base ' + bareBase : null;
const withBase = (request) => (baseOnly ? request + ', ' + baseOnly : request);
const localTip = branch ? rev('refs/heads/' + branch) : null;
const tracking = branch ? rev('refs/remotes/' + remote + '/' + branch) : null;
const head = opt.head ?? tracking ?? localTip;
const headSource = opt.head ? 'pull request' : tracking ? 'remote-tracking ref' : localTip ? 'local branch' : 'none';
const isAncestor = (a, b) => spawnSync('git', ['-C', rootArg, 'merge-base', '--is-ancestor', a, b]).status === 0;
let ahead = null;
if (localTip && head && localTip !== head && rev(head)) ahead = isAncestor(head, localTip) ? 'local' : isAncestor(localTip, head) ? 'remote' : 'diverged';

// A manifest gives a base as <remote>/<branch>.
const baseRef = base ? (rev('refs/remotes/' + remote + '/' + base) ?? rev('refs/heads/' + base) ?? rev('refs/remotes/' + base)) : null;
const tip = (head && rev(head)) || localTip;
const changed = (from, to) => {
  const out = from && to ? git('diff', '--numstat', from + '...' + to) : null;
  if (out === null) return null;
  return out.split('\n').filter(Boolean).reduce((sum, line) => sum + line.split('\t').slice(0, 2).reduce((n, v) => n + (Number(v) || 0), 0), 0);
};
const commits = baseRef && tip ? Number(git('rev-list', '--count', baseRef + '..' + tip)) : null;
const size = changed(baseRef, tip);

const state = (runs) => text(last(runs)?.state);
const own = (stage, file) => (branch ? records(stage, file).find((rec) => rec.data.branch === branch && basename(rec.dir) === slug(branch)) : null);

const loopRec = own('loop', 'steps.json');
const loop = loopRec ? {
  record: loopRec.dir, state: state(loopRec.data.runs), tickets: strings(loopRec.data.tickets),
  manifest: existsSync(join(loopRec.dir, 'audit-manifest.json')) ? join(loopRec.dir, 'audit-manifest.json') : null,
} : null;

const gateRec = own('gate', 'passes.json');
const gateHead = (data) => { const p = last(data.passes); return p ? (text(p.head) ?? text(p.reviewed)) : null; };
const newestManifest = (dir) => {
  const n = (name) => Number(/-run(\d+)\.json$/.exec(name)?.[1] ?? 1);
  let names = [];
  try { names = readdirSync(dir).filter((name) => /^audit-manifest(-run\d+)?\.json$/.test(name)); } catch { /* no record directory */ }
  return names.length ? join(dir, names.sort((a, b) => n(b) - n(a))[0]) : null;
};
const gate = gateRec ? { record: gateRec.dir, state: state(gateRec.data.runs), head: gateHead(gateRec.data), manifest: newestManifest(gateRec.dir) } : null;

// Audit runs: the run directories under the repository's scratch folders, and the ones the audit's registry lists
// for this repository. A run counts for a pull request by the number in its forge/<bundle>/pr.json.
const auditDirs = new Map();
const listedDirs = new Set();
for (const r of roots) for (const s of ['scratch', 'tmp', '.scratch', '.reimagine']) for (const d of dirs(join(r, s, 'audit'))) auditDirs.set(join(r, s, 'audit', d), null);
// The audit's registry on this host: runs.json in project-reimagine/audit under the folder COPILOT_HOME names, else
// under .copilot in the home folder.
const registry = join(process.env.COPILOT_HOME || join(homedir(), '.copilot'), 'project-reimagine', 'audit', 'runs.json');
for (const entry of list(json(registry))) {
  if (!entry.path || !roots.some((r) => norm(r) === norm(entry.primary_repo ?? ''))) continue;
  // A run id names one run, so an entry stands for the scanned folder of its name, however its path is spelled.
  const dir = [...auditDirs.keys()].find((k) => norm(k) === norm(entry.path) || basename(k) === basename(local(entry.path))) ?? local(entry.path);
  auditDirs.set(dir, text(entry.state));
  listedDirs.add(dir);
}
const allAudits = [];
for (const [dir, listed] of auditDirs) {
  const stages = object(json(join(dir, 'stages.json'))?.stages);
  if (!stages) continue;
  const report = existsSync(join(dir, 'report.md')) ? join(dir, 'report.md') : null;
  // The audit's own rule: reported when the report is written and every stage 1 to 7 is complete or not applicable,
  // partial when the report is written and one is not. A run with no report that the registry does not list is unfinished.
  const early = ['1', '2', '3', '4', '5', '6', '7'].map((k) => stages[k]?.status);
  const derived = report ? (early.every((v) => v === 'complete' || v === 'not_applicable') ? 'reported' : 'partial')
    : Object.values(stages).some((v) => v?.status === 'running') ? 'running' : 'unfinished';
  const times = Object.values(stages).flatMap((v) => list(v?.agents)).flatMap((a) => [Date.parse(a.started), Date.parse(a.ended)]).filter(Number.isFinite);
  let verdict = null;
  if (report) try { verdict = /^verdict: ([^|\r\n]+)/m.exec(readFileSync(report, 'utf8'))?.[1].trim() ?? null; } catch { /* unreadable report */ }
  allAudits.push({
    run: basename(dir), path: dir, state: listed ?? derived, listed: listedDirs.has(dir), report, verdict,
    minutes: times.length ? Math.round((Math.max(...times) - Math.min(...times)) / 60000) : null,
    prs: dirs(join(dir, 'forge')).map((b) => object(json(join(dir, 'forge', b, 'pr.json')))).filter(Boolean),
  });
}
allAudits.sort((a, b) => (a.run < b.run ? 1 : -1));
const audits = opt.pr === undefined ? [] : allAudits.flatMap((a) => {
  const mine = a.prs.find((p) => String(p.number) === opt.pr);
  return mine ? [{ run: a.run, path: a.path, state: a.state, listed: a.listed, head: text(mine.headRefOid), report: a.report, verdict: a.verdict }] : [];
});
// The run for the current head, a finished one first; else the newest run of the pull request, shown and never counted.
const atHead = audits.filter((a) => a.head === head);
const audit = atHead.find((a) => a.state === 'reported') ?? atHead[0] ?? audits[0] ?? null;

const pr = opt.pr !== undefined ? { number: Number(opt.pr), state: opt['pr-state'], draft: Boolean(opt.draft), head: opt.head } : null;
const running = [['loop', loop], ['gate', gate], ['audit', audit && audit.head === head ? audit : null]].filter(([, r]) => r && r.state === 'running').map(([name]) => name);

let row;
if (pr && pr.state !== 'OPEN') row = 2;
else if (running.length) row = 3;
else if (!loop && !gate && !pr && (!tip || commits === 0)) row = 1;
else if (loop && ['interrupted', 'blocked', 'stopped', 'plan-only'].includes(loop.state)) row = 4;
else if (!gate || !['interrupted', 'blocked', 'stopped', 'unconverged', 'pass', 'pass-with-deferred'].includes(gate.state)) row = 5;
else if (!gate.state.startsWith('pass')) row = 6;
else if (!head || gate.head !== head) row = 7;
else if (audit && audit.state === 'reported' && audit.head === head) row = 9;
else row = 8;

// What starting each stage approves with no further question, in the stage's own terms.
const APPROVES = {
  loop: 'a branch, commits, a push of that branch, one pull request per repository, edits of that pull request\'s body, one comment a run on it, comments on the source tickets, and for each open item a ticket opened or commented on, with a record attached',
  gate: 'fix commits on the branch and pushes of it',
  // A manifest gives the gate every bundle's branch.
  manifest: 'fix commits on the branch of each bundle of the manifest and pushes of them',
  audit: 'nothing outside its run directory and its registry of runs; it asks before each fetch',
  plan: 'no branch, no commit, no comment and nothing published: a plan-only run stops after the plan review; it fetches the base, writes the loop\'s record and its exclude lines, and may add a worktree beside the checkout',
};
const lastRun = (stage, file, mine) => {
  // This branch's record first, then the other records, the latest finished run first.
  const done = (rec) => ({ rec, run: finished(rec.data.runs) });
  const others = records(stage, file).filter((rec) => !mine || rec.dir !== mine.dir).map(done)
    .filter((f) => minutes(f.run) !== null).sort((a, b) => Date.parse(b.run.ended) - Date.parse(a.run.ended));
  const first = mine ? done(mine) : null;
  return first && minutes(first.run) !== null ? first : others[0] ?? null;
};
const cost = (stage) => {
  if (stage === 'loop') {
    const cap = 'ceiling: a run budget of ' + (config.timeouts?.run ?? 240) + ' minutes';
    const found = lastRun('loop', 'steps.json', loopRec);
    if (!found) return cap + '; no finished loop run on this machine to compare';
    const b = found.rec.data.branch;
    const from = rev(found.rec.data.steps?.['0']?.inputs?.base);
    const lines = changed(from, rev('refs/remotes/' + remote + '/' + b) ?? rev('refs/heads/' + b));
    return cap + '; the last finished loop run here, on ' + b + (lines ? ', ' + count(lines, 'changed line') : '') + ', took ' + count(minutes(found.run), 'minute');
  }
  if (stage === 'gate') {
    const cap = 'ceiling: ' + (config.gate?.budget ?? 120) + ' minutes and ' + (config.gate?.['max-passes'] ?? 4) + ' passes';
    const found = lastRun('gate', 'passes.json', gateRec);
    if (!found) return cap + '; no finished gate run on this machine to compare';
    const passes = list(found.rec.data.passes).filter((p) => p.run === found.run.n);
    // A review by the gate's stand-in records no cost; the dollars are given where the run's reviews hold them.
    const usd = passes.flatMap((p) => list(p.reviews)).map((r) => r.total_cost_usd).filter((v) => typeof v === 'number');
    const lines = changed(rev(found.rec.data.merge_base), rev(gateHead(found.rec.data)));
    return cap + '; the last finished gate run here, on ' + found.rec.data.branch + (lines ? ', ' + count(lines, 'changed line') : '') + ', took '
      + count(minutes(found.run), 'minute') + ' and ' + count(passes.length, 'pass').replace(/passs$/, 'passes')
      + (usd.length ? ', ' + usd.reduce((sum, v) => sum + v, 0).toFixed(2) + ' dollars of reviews' : '');
  }
  const tickets = loop ? loop.tickets.length : 1;
  const bundles = auditManifest ? list(json(auditManifest)?.bundles).length : 1;
  const tier = size === null ? 'set by the changed lines' : size < 500 && tickets <= 1 && bundles <= 1 ? 'low' : size < 5000 && tickets <= 5 && bundles <= 3 ? 'medium' : 'high';
  const done = allAudits.find((a) => a.minutes !== null && ['reported', 'partial'].includes(a.state));
  return 'ceiling: the audit tier, ' + tier + (size === null ? '' : ' at ' + count(size, 'changed line'))
    + (done ? '; the last finished audit run here, ' + done.run + ', took ' + count(done.minutes, 'minute') + ' from its first agent to its last' : '; no finished audit run on this machine to compare');
};
const quoted = (path) => '"' + path + '"';
// A manifest counts for a change when one of its bundles names it: the pull request, or with none known the branch.
// The audit matches a run to a change by its pull request, and the gate commits to and pushes every bundle's branch.
const names = (path) => list(json(path)?.bundles).some((b) => (pr ? String(b.pr ?? '').endsWith('#' + pr.number) : b.branch === branch));
const gateRequest = loop?.manifest && names(loop.manifest) ? 'the manifest ' + quoted(loop.manifest) : pr ? 'PR ' + pr.number : branch && branch === current ? withBase('this branch') : null;
const auditManifest = [loop?.manifest, gate?.manifest].find((m) => m && names(m)) ?? null;
// The audit reads a name that resolves locally as it is given, so a local branch of the base's name that is behind the
// remote would stand for the base the row was judged on: the request names the remote's ref where the row used it. The
// branch keeps its own name, the one the audit's act step later finds checked out.
const baseName = base && rev('refs/remotes/' + remote + '/' + base) ? remote + '/' + base : base;
const auditRequest = auditManifest ? quoted(auditManifest) : pr ? 'PR ' + pr.number : branch && base ? 'branch ' + branch + ' against ' + baseName : null;
// /audit:resume finds a run in the registry alone.
const resumable = audit && audit.listed && audit.head === head && ['partial', 'blocked', 'running'].includes(audit.state);
// The loop continues a branch by its record, also one that exists nowhere yet, as after a plan-only run. With no
// record it takes a branch only where the remote holds it, which a pull request shows too.
const continues = Boolean(branch && (loop || tracking || pr));
const make = {
  // words: the loop needs tickets or words for the work, since no record of the branch holds any.
  loop: () => ({ stage: 'loop', skill: 'loop:run', request: continues && row > 2 ? withBase('continue ' + branch) : row === 2 ? null : baseOnly, words: !loop || row <= 2 }),
  plan: () => ({ stage: 'loop', skill: 'loop:run', request: baseOnly, words: true, add: 'plan only' }),
  gate: () => ({ stage: 'gate', skill: 'gate', request: gateRequest }),
  audit: () => (resumable ? { stage: 'audit', skill: 'audit:resume', request: audit.run } : { stage: 'audit', skill: 'audit:run', request: auditRequest }),
  stop: () => ({ stage: null }),
};
const small = size !== null && size < 500;
const PLAN = {
  1: ['loop', ['plan', 'stop']],
  2: [null, ['audit', 'loop']],
  3: [null, running],
  4: ['loop', [...(tracking || pr ? ['gate'] : []), 'stop']],
  5: ['gate', small ? ['stop', 'audit', 'loop'] : ['audit', 'loop']],
  6: ['gate', ['loop', 'audit']],
  7: ['gate', ['audit', 'loop']],
  8: ['audit', ['gate', 'stop']],
  9: [null, ['gate']],
};
const option = (name) => {
  const o = make[name]();
  if (!o.stage) return o;
  const typed = { 'loop:run': '/loop:run', gate: '/gate', 'audit:run': '/audit:run', 'audit:resume': '/audit:resume' }[o.skill];
  const words = [o.request, o.words ? '[your tickets or words]' : null, o.add].filter(Boolean).join(', ');
  return { ...o, line: words ? typed + ' ' + words : null, approves: APPROVES[name === 'plan' ? 'plan' : o.stage === 'gate' && String(o.request).startsWith('the manifest ') ? 'manifest' : o.stage], cost: cost(o.stage) };
};
const [recommended, next] = PLAN[row];
const REASON = {
  1: 'nothing exists for this work yet',
  2: 'the pull request is ' + (pr ? pr.state.toLowerCase() : 'closed') + ', so nothing is left to start for it',
  3: 'a ' + running.join(' and ') + ' run is recorded as still running, and another session may hold it',
  4: 'the loop ended ' + (loop ? loop.state : '') + ' and continues on the same branch',
  5: 'the branch has commits and no gate record on this machine',
  6: 'the gate ended ' + (gate ? gate.state : '') + ' and has not passed',
  7: 'the gate passed at ' + short(gate ? gate.head : null) + ', and the head is now ' + short(head),
  8: 'the gate passed at the current head, and no finished audit names it',
  9: 'the audit is finished at the current head' + (audit && audit.verdict ? ', verdict ' + audit.verdict : '') + '; its report is ' + (audit && audit.report ? audit.report : 'in its run directory'),
};

const where = (rec, text) => (rec ? text : 'no record on this machine');
const notes = [];
if (ahead) notes.push(ahead === 'diverged' ? 'the local branch and the remote head have diverged' : 'the ' + ahead + ' branch is ahead of the other; the row is judged on the remote head');
if (!opt.new && !baseRef) notes.push('no base branch was found, so the commits and the changed lines are unknown');
if ((recommended === 'audit' || next.includes('audit')) && !resumable && !auditRequest) notes.push('the audit needs a pull request, or a base branch');
if (headSource === 'remote-tracking ref') notes.push('the head is the remote-tracking ref as last fetched');
if (row === 5 && small) notes.push('under 500 changed lines the loop suggests no gate');
if (row === 5 && gate) notes.push('the gate record holds a state this version does not know: ' + gate.state);
if (!pr && branch && row >= 5) notes.push('no pull request was given; an audit record is matched by pull request alone');
if ((recommended === 'loop' || next.includes('loop')) && branch && tip && row > 2 && !continues) notes.push('the branch has no loop record and is not on the remote, so the loop cannot continue it');
if ((recommended === 'gate' || next.includes('gate')) && !gateRequest) notes.push('the gate needs a pull request, or ' + (branch ?? 'the branch') + ' checked out here');

console.log(JSON.stringify({
  root: top, branch, base, current, on_base: !opt.new && !pr && (!branch || branch === base || branch === ownBase),
  head, head_source: headSource, local_tip: localTip, commits, changed_lines: size, pull_request: pr,
  loop, gate, audit, row, reason: REASON[row], recommended: recommended ? option(recommended) : null, next: next.map(option),
  lines: [
    'branch: ' + (branch ?? 'none') + ' at ' + short(head) + ' (' + headSource + ')',
    'pull request: ' + (pr ? '#' + pr.number + ' ' + pr.state.toLowerCase() + (pr.draft ? ', draft' : '') : 'none given'),
    'loop: ' + where(loop, loop?.state),
    'gate: ' + where(gate, gate?.state + ' at ' + short(gate?.head)),
    'audit: ' + where(audit, audit?.state + ' at ' + short(audit?.head) + ', run ' + audit?.run),
  ],
  notes,
}, null, 2));