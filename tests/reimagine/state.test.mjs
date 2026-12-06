// state.mjs against throwaway repositories: each row of the table from the records that give it, the request line of
// each option, the cost line, and the fields the script reads against the record files of the three plugins.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const script = join(root, 'plugins', 'reimagine', 'scripts', 'state.mjs');
const made = [];
test.after(() => { for (const dir of made) rmSync(dir, { recursive: true, force: true }); });

const git = (cwd, ...args) => {
  const r = spawnSync('git', ['-c', 'user.name=fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', '-c', 'init.defaultBranch=main', ...args], { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, 'git ' + args.join(' ') + '\n' + r.stderr);
  return r.stdout.trim();
};
const put = (dir, path, value) => {
  const file = join(dir, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, typeof value === 'string' ? value : JSON.stringify(value));
};

// A repository on feat/x, one commit ahead of main (one changed line); "empty" leaves the branch at main.
const repo = (empty = false) => {
  const dir = mkdtempSync(join(tmpdir(), 'reimagine-state-'));
  made.push(dir);
  git(dir, 'init', '-q');
  put(dir, 'a.txt', 'one\n');
  git(dir, 'add', '.');
  git(dir, 'commit', '-q', '-m', 'base');
  git(dir, 'switch', '-q', '-c', 'feat/x');
  if (!empty) {
    put(dir, 'b.txt', 'two\n');
    git(dir, 'add', '.');
    git(dir, 'commit', '-q', '-m', 'change');
  }
  return { dir, tip: git(dir, 'rev-parse', 'HEAD') };
};
const run = (dir, ...args) => {
  const config = join(dir, 'no-config');
  const r = spawnSync(process.execPath, [script, ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, COPILOT_HOME: config } });
  return { status: r.status, stderr: r.stderr, out: r.status === 0 ? JSON.parse(r.stdout) : null };
};
const row = (dir, ...args) => {
  const r = run(dir, 'row', dir, '--base', 'main', ...args);
  assert.equal(r.status, 0, r.stderr);
  return r.out;
};
const stages = (o) => [o.recommended ? o.recommended.stage : null, ...o.next.map((n) => n.stage)];

const loopRecord = (dir, state, extra = {}) => put(dir, '.reimagine/loop/feat-x/steps.json', {
  branch: 'feat/x', tickets: ['github:owner/app#12', 'ado:org/project#4567'],
  runs: [{ n: 1, started: '2026-10-14T18:00:00Z', ended: state === 'running' ? null : '2026-10-14T18:49:00Z', state }], ...extra,
});
const gateRecord = (dir, state, head, mergeBase) => put(dir, '.reimagine/gate/feat-x/passes.json', {
  branch: 'feat/x', base: 'main', merge_base: mergeBase,
  runs: [{ n: 1, started: '2026-10-25T09:00:00Z', ended: state === 'running' ? null : '2026-10-25T09:30:00Z', state }],
  passes: [
    { n: 1, run: 1, reviewed: 'aaaa', head: 'bbbb', reviews: [{ total_cost_usd: 1.23 }] },
    { n: 2, run: 1, reviewed: 'bbbb', head, reviews: [{ total_cost_usd: 1.23 }] },
  ],
});
// An audit run of pull request 5 with its report written; "failed" leaves stage 4 failed, which the audit calls partial.
const auditRun = (at, head, stage4 = 'complete') => {
  const stages = Object.fromEntries(['1', '2', '3', '5', '6', '7', '8'].map((k) => [k, { status: k === '2' ? 'not_applicable' : 'complete' }]));
  stages['4'] = { status: stage4, agents: [{ started: '2026-10-26T09:00:00Z', ended: '2026-10-26T09:20:00Z' }, { started: '2026-10-26T09:05:00Z', ended: '2026-10-26T09:41:00Z' }] };
  put(at, 'stages.json', { plugin_version: '0.1.3', stages });
  put(at, 'forge/app/pr.json', { number: 5, headRefOid: head });
  put(at, 'report.md', 'revision: sha256:00\n# audit report: 2026-10-26-0900-app-5\n\n## 1. Verdict\n\nverdict: ready to merge | counted: 0 blocker, 0 high, 0 medium, 0 low, 0 note | provisional: 0 | contested: 0 | dismissed: 0\n');
};
const RUN = '.scratch/audit/2026-10-26-0900-app-5';
const open = (tip) => ['--branch', 'feat/x', '--pr', '5', '--pr-state', 'OPEN', '--head', tip];

test('R427 row 1: a branch with no commit and no record recommends the loop, then a plan-only loop run or a stop', () => {
  const { dir } = repo(true);
  const o = row(dir);
  assert.equal(o.row, 1);
  assert.deepEqual(stages(o), ['loop', 'loop', null]);
  assert.equal(o.recommended.skill, 'loop:run');
  assert.equal(o.recommended.request, 'base main');
  assert.equal(o.next[0].add, 'plan only');
  assert.equal(o.next[0].approves, "no branch, no commit, no comment and nothing published: a plan-only run stops after the plan review; it fetches the base, writes the loop's record and its exclude lines, and may add a worktree beside the checkout");
});

test('R427 row 2: a merged pull request recommends nothing and offers the audit and a new loop run', () => {
  const { dir, tip } = repo();
  const o = row(dir, '--branch', 'feat/x', '--pr', '5', '--pr-state', 'MERGED', '--head', tip);
  assert.equal(o.row, 2);
  assert.deepEqual(stages(o), [null, 'audit', 'loop']);
  assert.equal(o.next[0].request, 'PR 5');
});

test('R427 row 3: a record still running recommends nothing and offers that stage', () => {
  const { dir, tip } = repo();
  loopRecord(dir, 'running');
  const o = row(dir, ...open(tip));
  assert.equal(o.row, 3);
  assert.deepEqual(stages(o), [null, 'loop']);
  assert.equal(o.next[0].request, 'continue feat/x, base main');
  assert.equal(o.next[0].line, '/loop:run continue feat/x, base main');
});

test('R427 row 4: a loop that ended blocked recommends the loop on the same branch', () => {
  const { dir, tip } = repo();
  loopRecord(dir, 'blocked');
  const o = row(dir, ...open(tip));
  assert.equal(o.row, 4);
  assert.deepEqual(stages(o), ['loop', 'gate', null]);
  assert.equal(o.recommended.request, 'continue feat/x, base main');
});

test('R427 row 5: commits and no gate record recommend the gate, and a small change puts the stop first', () => {
  const { dir, tip } = repo();
  loopRecord(dir, 'done');
  const o = row(dir, ...open(tip));
  assert.equal(o.row, 5);
  assert.equal(o.changed_lines, 1);
  assert.deepEqual(stages(o), ['gate', null, 'audit', 'loop']);
  assert.equal(o.recommended.skill, 'gate');
  assert.equal(o.recommended.request, 'PR 5');
  assert.ok(o.notes.includes('under 500 changed lines the loop suggests no gate'));
  assert.equal(o.lines[3], 'gate: no record on this machine');
});

test('R427 row 6: a gate that ended unconverged recommends the gate again', () => {
  const { dir, tip } = repo();
  gateRecord(dir, 'unconverged', tip, tip);
  const o = row(dir, ...open(tip));
  assert.equal(o.row, 6);
  assert.deepEqual(stages(o), ['gate', 'loop', 'audit']);
});

test('R427 row 7: a gate that passed at another head recommends the gate again', () => {
  const { dir, tip } = repo();
  gateRecord(dir, 'pass', 'cccc', tip);
  const o = row(dir, ...open(tip));
  assert.equal(o.row, 7);
  assert.deepEqual(stages(o), ['gate', 'audit', 'loop']);
});

test('R425: a pass with no head counts at the head it reviewed', () => {
  const { dir, tip } = repo();
  put(dir, '.reimagine/gate/feat-x/passes.json', { branch: 'feat/x', runs: [{ n: 1, started: '2026-10-25T09:00:00Z', ended: '2026-10-25T09:30:00Z', state: 'pass' }], passes: [{ n: 1, run: 1, reviewed: tip }] });
  assert.equal(row(dir, ...open(tip)).row, 8);
});

test('R427 row 8, R430: a gate that passed at the current head recommends the audit with the loop manifest in quotes', () => {
  const { dir, tip } = repo();
  loopRecord(dir, 'done');
  put(dir, '.reimagine/loop/feat-x/audit-manifest.json', { bundles: [{ repo: dir, pr: 'github:owner/app#5', tickets: ['github:owner/app#12'] }] });
  gateRecord(dir, 'pass-with-deferred', tip, tip);
  const o = row(dir, ...open(tip));
  assert.equal(o.row, 8);
  assert.deepEqual(stages(o), ['audit', 'gate', null]);
  assert.equal(o.recommended.skill, 'audit:run');
  assert.match(o.recommended.request, /^"[^"\\]+\/\.reimagine\/loop\/feat-x\/audit-manifest\.json"$/);
  assert.equal(o.recommended.line, '/audit:run ' + o.recommended.request);
  assert.ok(o.next[0].request.startsWith('the manifest "'), o.next[0].request);
});

test('R430: without a loop manifest the audit takes the newest manifest of the gate record, when it names the pull request', () => {
  const { dir, tip } = repo();
  gateRecord(dir, 'pass', tip, tip);
  put(dir, '.reimagine/gate/feat-x/audit-manifest.json', { bundles: [{ repo: dir, pr: 'github:owner/app#5' }] });
  put(dir, '.reimagine/gate/feat-x/audit-manifest-run2.json', { bundles: [{ repo: dir, pr: 'github:owner/app#5' }] });
  let o = row(dir, ...open(tip));
  assert.ok(o.recommended.request.endsWith('audit-manifest-run2.json"'), o.recommended.request);
  // A manifest whose bundle is a branch gives the audit no pull request to be matched by, so the pull request is named.
  put(dir, '.reimagine/gate/feat-x/audit-manifest-run2.json', { bundles: [{ repo: dir, branch: 'feat/x', base: 'origin/main' }] });
  o = row(dir, ...open(tip));
  assert.equal(o.recommended.request, 'PR 5');
  assert.equal(o.next[0].request, 'PR 5');
});

test('R427 row 8, R430: an unfinished audit run at the current head is resumed by id when the registry lists it, and started anew when not', () => {
  const { dir, tip } = repo();
  gateRecord(dir, 'pass', tip, tip);
  auditRun(join(dir, RUN), tip, 'failed');
  let o = row(dir, ...open(tip));
  assert.equal(o.row, 8);
  assert.equal(o.audit.state, 'partial');
  assert.equal(o.recommended.skill, 'audit:run');
  assert.equal(o.recommended.request, 'PR 5');
  put(dir, 'no-config/project-reimagine/audit/runs.json', [{ run_id: '2026-10-26-0900-app-5', path: join(dir, RUN), primary_repo: git(dir, 'rev-parse', '--show-toplevel'), created: '2026-10-26T09:00:00Z', state: 'partial' }]);
  o = row(dir, ...open(tip));
  assert.equal(o.recommended.skill, 'audit:resume');
  assert.equal(o.recommended.request, '2026-10-26-0900-app-5');
  assert.equal(o.recommended.line, '/audit:resume 2026-10-26-0900-app-5');
  // The registry may spell the folder another way than the scan does; the run is still one run.
  put(dir, 'no-config/project-reimagine/audit/runs.json', [{ run_id: '2026-10-26-0900-app-5', path: dir.replace(/\\/g, '/') + '/.scratch/./audit/2026-10-26-0900-app-5', primary_repo: git(dir, 'rev-parse', '--show-toplevel'), created: '2026-10-26T09:00:00Z', state: 'partial' }]);
  assert.equal(row(dir, ...open(tip)).recommended.skill, 'audit:resume');
});

test('R427: a finished audit at the current head counts over a newer unfinished one, and a running one at another head is not row 3', () => {
  const { dir, tip } = repo();
  gateRecord(dir, 'pass', tip, tip);
  auditRun(join(dir, RUN), tip);
  auditRun(join(dir, '.scratch/audit/2026-10-27-0900-app-5'), tip, 'failed');
  assert.equal(row(dir, ...open(tip)).row, 9);
  put(dir, '.scratch/audit/2026-10-28-0900-app-5/stages.json', { stages: { 1: { status: 'running' } } });
  put(dir, '.scratch/audit/2026-10-28-0900-app-5/forge/app/pr.json', { number: 5, headRefOid: 'dddd' });
  assert.equal(row(dir, ...open(tip)).row, 9);
  put(dir, '.scratch/audit/2026-10-28-0900-app-5/forge/app/pr.json', { number: 5, headRefOid: tip });
  const o = row(dir, ...open(tip));
  assert.equal(o.row, 9);
  rmSync(join(dir, RUN), { recursive: true });
  rmSync(join(dir, '.scratch/audit/2026-10-27-0900-app-5'), { recursive: true });
  const held = row(dir, ...open(tip));
  assert.equal(held.row, 3);
  assert.deepEqual(stages(held), [null, 'audit']);
});

test('R427, R430: the loop option continues the branch, and asks for tickets or words where no loop record holds any', () => {
  const { dir, tip } = repo();
  let o = row(dir, ...open(tip));
  assert.equal(o.row, 5);
  const loop = o.next.find((n) => n.stage === 'loop');
  assert.equal(loop.request, 'continue feat/x, base main');
  assert.equal(loop.words, true);
  assert.equal(loop.line, '/loop:run continue feat/x, base main, [your tickets or words]');
  loopRecord(dir, 'done');
  o = row(dir, ...open(tip));
  assert.equal(o.next.find((n) => n.stage === 'loop').words, false);
  o = row(dir, '--branch', 'feat/x', '--pr', '5', '--pr-state', 'MERGED', '--head', tip);
  // A new loop run after a merged pull request does not take that pull request's base.
  assert.equal(o.next[1].request, null);
  assert.equal(o.next[1].words, true);
});

test('R427: the base is the request, else the configuration, else main; with none found a note says so', () => {
  const { dir } = repo();
  let r = run(dir, 'row', dir);
  assert.equal(r.out.base, 'main');
  assert.equal(r.out.row, 5);
  git(dir, 'switch', '-q', 'main');
  assert.equal(run(dir, 'row', dir).out.on_base, true);
  git(dir, 'branch', '-m', 'main', 'trunk');
  r = run(dir, 'row', dir);
  assert.equal(r.out.base, null);
  assert.ok(r.out.notes.includes('no base branch was found, so the commits and the changed lines are unknown'));
  put(dir, '.reimagine.json', { base: 'trunk' });
  r = run(dir, 'row', dir);
  assert.equal(r.out.base, 'trunk');
  assert.equal(r.out.on_base, true);
  assert.equal(run(dir, 'row', dir, '--base', 'feat/x').out.base, 'feat/x');
  git(dir, 'update-ref', 'refs/remotes/origin/trunk', git(dir, 'rev-parse', 'trunk'));
  r = run(dir, 'row', dir, '--branch', 'feat/x', '--base', 'origin/trunk');
  assert.equal(r.out.changed_lines, 1);
});

test('R427 row 9: a finished audit at the current head recommends nothing; one at another head leaves row 8', () => {
  const { dir, tip } = repo();
  gateRecord(dir, 'pass', tip, tip);
  auditRun(join(dir, RUN), tip);
  const o = row(dir, ...open(tip));
  assert.equal(o.row, 9);
  assert.deepEqual(stages(o), [null, 'gate']);
  assert.equal(o.audit.state, 'reported');
  assert.equal(o.audit.verdict, 'ready to merge');
  assert.equal(o.lines[4], 'audit: reported at ' + tip.slice(0, 7) + ', run 2026-10-26-0900-app-5');
  auditRun(join(dir, RUN), 'dddd');
  assert.equal(row(dir, ...open(tip)).row, 8);
});

test('R429: the gate option gives the caps and the minutes, passes and dollars of the last finished gate run', () => {
  const { dir, tip } = repo();
  const base = git(dir, 'rev-parse', 'main');
  gateRecord(dir, 'unconverged', tip, base);
  put(dir, '.reimagine.json', { gate: { budget: 180 } });
  const o = row(dir, ...open(tip));
  assert.equal(o.recommended.cost, 'ceiling: 180 minutes and 4 passes; the last finished gate run here, on feat/x, 1 changed line, took 30 minutes and 2 passes, 2.46 dollars of reviews');
  assert.equal(o.recommended.approves, 'fix commits on the branch and pushes of it');
  assert.equal(o.next[0].cost, 'ceiling: a run budget of 240 minutes; no finished loop run on this machine to compare');
  assert.equal(o.next[1].cost, 'ceiling: the audit tier, low at 1 changed line; no finished audit run on this machine to compare');
});

test('R429: a gate run whose reviews record no cost, as a stand-in review does, gives no dollars', () => {
  const { dir, tip } = repo();
  put(dir, '.reimagine/gate/feat-x/passes.json', {
    branch: 'feat/x', base: 'main', merge_base: git(dir, 'rev-parse', 'main'),
    runs: [{ n: 1, started: '2026-10-25T09:00:00Z', ended: '2026-10-25T09:30:00Z', state: 'unconverged' }],
    passes: [{ n: 1, run: 1, reviewed: tip, head: tip, reviews: [{ total_cost_usd: null }] }],
  });
  assert.equal(row(dir, ...open(tip)).recommended.cost, 'ceiling: 120 minutes and 4 passes; the last finished gate run here, on feat/x, 1 changed line, took 30 minutes and 1 pass');
});

test('R429: the loop and audit options give the minutes of the last finished run, the loop with its changed lines', () => {
  const { dir, tip } = repo();
  loopRecord(dir, 'done', { steps: { 0: { inputs: { base: git(dir, 'rev-parse', 'main'), head: tip } } } });
  gateRecord(dir, 'pass', tip, tip);
  auditRun(join(dir, RUN), 'dddd');
  const o = row(dir, ...open(tip));
  assert.equal(o.recommended.cost, 'ceiling: the audit tier, medium at 1 changed line; the last finished audit run here, 2026-10-26-0900-app-5, took 41 minutes from its first agent to its last');
  put(dir, '.reimagine.json', { timeouts: { run: 90 } });
  put(dir, '.reimagine/gate/feat-x/passes.json', { branch: 'feat/x', runs: [{ n: 1, started: '2026-10-25T09:00:00Z', ended: '2026-10-25T09:30:00Z', state: 'blocked' }], passes: [] });
  assert.equal(row(dir, ...open(tip)).next[0].cost, 'ceiling: a run budget of 90 minutes; the last finished loop run here, on feat/x, 1 changed line, took 49 minutes');
});

test('R425: an audit run the registry lists for this repository counts with the state the registry gives', () => {
  const { dir, tip } = repo();
  gateRecord(dir, 'pass', tip, tip);
  const away = mkdtempSync(join(tmpdir(), 'reimagine-run-'));
  made.push(away);
  auditRun(join(away, '2026-10-26-0900-app-5'), tip, 'failed');
  assert.equal(row(dir, ...open(tip)).audit, null);
  const top = git(dir, 'rev-parse', '--show-toplevel');
  put(dir, 'no-config/project-reimagine/audit/runs.json', [
    { run_id: '2026-10-26-0900-app-5', path: join(away, '2026-10-26-0900-app-5'), primary_repo: top, created: '2026-10-26T09:00:00Z', state: 'reported' },
    { run_id: '2026-10-27-0900-other-5', path: join(away, 'none'), primary_repo: join(away, 'other'), created: '2026-10-27T09:00:00Z', state: 'reported' },
  ]);
  const o = row(dir, ...open(tip));
  assert.equal(o.row, 9);
  assert.equal(o.audit.state, 'reported');
});

test('R424: a pull request is read by its head branch, whatever branch is checked out', () => {
  const { dir, tip } = repo();
  gateRecord(dir, 'pass', tip, tip);
  git(dir, 'switch', '-q', 'main');
  const o = row(dir, ...open(tip));
  assert.equal(o.branch, 'feat/x');
  assert.equal(o.row, 8);
  assert.equal(o.on_base, false);
  assert.equal(o.next[0].request, 'PR 5');
});

test('R423: on the base branch with no pull request nothing names a change, and --new gives row 1 there', () => {
  const { dir } = repo();
  git(dir, 'switch', '-q', 'main');
  assert.equal(row(dir).on_base, true);
  const o = row(dir, '--new');
  assert.equal(o.on_base, false);
  assert.equal(o.row, 1);
  assert.equal(o.branch, null);
  assert.equal(o.recommended.line, '/loop:run base main, [your tickets or words]');
  assert.equal(o.next[0].line, '/loop:run base main, [your tickets or words], plan only');
  // Another base in the request does not make the branch a stage finds as its base a change.
  git(dir, 'branch', 'develop', 'main');
  put(dir, '.reimagine.json', { base: 'main' });
  assert.equal(run(dir, 'row', dir, '--base', 'develop').out.on_base, true);
});

test('R427: with no pull request the head is the remote-tracking ref, the base comes from the remote, and a local branch ahead is said', () => {
  const { dir, tip } = repo();
  const base = git(dir, 'rev-parse', 'main');
  git(dir, 'update-ref', 'refs/remotes/origin/main', base);
  git(dir, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
  git(dir, 'update-ref', 'refs/remotes/origin/feat/x', tip);
  put(dir, 'c.txt', 'three\n');
  git(dir, 'add', 'c.txt');
  git(dir, 'commit', '-q', '-m', 'more');
  const r = run(dir, 'row', dir);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.out.base, 'main');
  assert.equal(r.out.head, tip);
  assert.equal(r.out.head_source, 'remote-tracking ref');
  assert.equal(r.out.changed_lines, 1);
  assert.equal(r.out.recommended.request, 'this branch');
  assert.ok(r.out.notes.includes('the local branch is ahead of the other; the row is judged on the remote head'));
});

test('R424: find gives the loop record of a ticket in each form a request takes, and none for another', () => {
  const { dir } = repo();
  const ticketFile = join(dir, 'ticket.md');
  loopRecord(dir, 'done', { tickets: ['github:owner/app#12', 'ado:org/project#4567', 'sf:00012345', 'file:' + ticketFile] });
  for (const ticket of ['github:owner/app#12', '#12', '12', 'AB#4567', '4567', 'https://github.com/owner/app/issues/12', '00012345', ticketFile]) {
    const r = run(dir, 'find', dir, ticket);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(r.out.matches.map((m) => [m.branch, m.state]), [['feat/x', 'done']], ticket);
  }
  assert.deepEqual(run(dir, 'find', dir, '#13').out.matches, []);
  assert.deepEqual(run(dir, 'find', dir, 'AB#12').out.matches, []);
  assert.deepEqual(run(dir, 'find', dir, 'https://github.com/other/app/issues/12').out.matches, []);
});

test('R425: wrong arguments and a folder that is no repository exit 2 with one line', () => {
  const { dir } = repo();
  const outside = mkdtempSync(join(tmpdir(), 'reimagine-none-'));
  made.push(outside);
  for (const args of [['row', dir, '--pr', '5'], ['row', dir, '--pr', '5', '--pr-state', 'OPEN', '--head', 'aaaa'], ['row', dir, '--nope'], ['find', dir], ['list', dir], ['row', outside]]) {
    const r = run(dir, ...args);
    assert.equal(r.status, 2, args.join(' '));
    assert.match(r.stderr, /^state: .+\n$/);
  }
});

test('R431: the script leaves the repository as it found it', () => {
  const { dir, tip } = repo();
  loopRecord(dir, 'done');
  const before = git(dir, 'status', '--porcelain', '--ignored');
  row(dir, ...open(tip));
  assert.equal(git(dir, 'status', '--porcelain', '--ignored'), before);
});

// The first fenced json block after a heading or a marker line of a plugin file.
const example = (path, after) => {
  const text = readFileSync(join(root, path), 'utf8').replace(/\r/g, '');
  const from = text.indexOf(after);
  assert.notEqual(from, -1, path + ' lacks ' + after);
  const start = text.indexOf('```json\n', from) + 8;
  return JSON.parse(text.slice(start, text.indexOf('\n```', start)));
};

test('R425: the fields the script reads are fields the three plugins write', () => {
  const steps = example('plugins/loop/skills/run/record.md', '## steps.json');
  assert.deepEqual(['branch', 'tickets', 'runs'].filter((k) => !(k in steps)), []);
  assert.deepEqual(['started', 'ended', 'state'].filter((k) => !(k in steps.runs[0])), []);
  const passes = example('plugins/gate/skills/gate/record.md', '## passes.json');
  assert.deepEqual(['branch', 'merge_base', 'runs', 'passes'].filter((k) => !(k in passes)), []);
  assert.deepEqual(['n', 'started', 'ended', 'state'].filter((k) => !(k in passes.runs[0])), []);
  assert.deepEqual(['run', 'reviewed', 'head', 'reviews'].filter((k) => !(k in passes.passes[0])), []);
  assert.ok('total_cost_usd' in passes.passes[0].reviews[0]);
  assert.ok('base' in steps.steps['0'].inputs);
  const audit = readFileSync(join(root, 'plugins/audit/skills/audit/SKILL.md'), 'utf8');
  const registry = example('plugins/audit/skills/audit/SKILL.md', 'The registry');
  assert.deepEqual(['path', 'primary_repo', 'state'].filter((k) => !(k in registry[0])), []);
  assert.match(registry[0].run_id, /^\d{4}-\d{2}-\d{2}-\d{4}-/);
  const stagesFile = example('plugins/audit/skills/audit/SKILL.md', '`stages.json` in the run directory:');
  assert.equal(stagesFile.stages['4'].status, 'complete');
  assert.deepEqual(['started', 'ended'].filter((k) => !(k in stagesFile.stages['4'].agents[0])), []);
  for (const state of ['reported', 'partial', 'not_applicable']) assert.ok(audit.includes('`' + state + '`'), state);
  const orient = readFileSync(join(root, 'plugins/audit/skills/audit/stages/1-orient.md'), 'utf8');
  assert.match(orient, /forms\.sh" run file "<run dir>\/forge\/<bundle>\/pr\.json" gh pr view <n> [^`]*--json "number,[^`]*headRefOid/);
  assert.ok(readFileSync(join(root, 'plugins/audit/skills/audit/report.md'), 'utf8').includes('`verdict: <verdict> |'));
  const source = readFileSync(script, 'utf8');
  for (const state of ['blocked', 'stopped', 'plan-only', 'prepared', 'done']) assert.ok(readFileSync(join(root, 'plugins/loop/skills/run/SKILL.md'), 'utf8').includes('`' + state + '`'), state);
  assert.ok(readFileSync(join(root, 'plugins/loop/skills/run/record.md'), 'utf8').includes('`interrupted`'));
  for (const state of ['pass', 'pass-with-deferred', 'unconverged', 'blocked', 'stopped']) assert.ok(readFileSync(join(root, 'plugins/gate/skills/gate/SKILL.md'), 'utf8').includes('`' + state + '`'), state);
  assert.ok(source.includes("'pass-with-deferred'"));
});

test('R430: a base the request gave goes to the loop and to a gate run on the branch as base <branch>, and is left out where the stage finds the same base or takes a pull request', () => {
  const { dir, tip } = repo();
  git(dir, 'branch', 'develop', 'main');
  loopRecord(dir, 'blocked');
  let o = run(dir, 'row', dir, '--base', 'develop').out;
  assert.equal(o.row, 4);
  assert.equal(o.recommended.request, 'continue feat/x, base develop');
  assert.equal(o.recommended.line, '/loop:run continue feat/x, base develop');
  rmSync(join(dir, '.reimagine/loop'), { recursive: true });
  o = run(dir, 'row', dir, '--base', 'develop').out;
  assert.equal(o.row, 5);
  assert.equal(o.recommended.request, 'this branch, base develop');
  assert.equal(o.recommended.line, '/gate this branch, base develop');
  // A loop start that continues nothing carries the base alone: new work, and its plan-only run.
  o = run(dir, 'row', dir, '--new', '--base', 'develop').out;
  assert.equal(o.recommended.request, 'base develop');
  assert.equal(o.recommended.line, '/loop:run base develop, [your tickets or words]');
  assert.equal(o.next[0].line, '/loop:run base develop, [your tickets or words], plan only');
  // A pull request keeps its own base, which the gate reads from it.
  assert.equal(run(dir, 'row', dir, '--base', 'develop', ...open(tip)).out.recommended.request, 'PR 5');
  // The base a stage finds by itself is not repeated: the configuration's, else the remote's default branch.
  put(dir, '.reimagine.json', { base: 'develop' });
  assert.equal(run(dir, 'row', dir, '--base', 'develop').out.recommended.request, 'this branch');
  rmSync(join(dir, '.reimagine.json'));
  git(dir, 'update-ref', 'refs/remotes/origin/main', git(dir, 'rev-parse', 'main'));
  git(dir, 'update-ref', 'refs/remotes/origin/develop', git(dir, 'rev-parse', 'develop'));
  git(dir, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/develop');
  assert.equal(run(dir, 'row', dir, '--base', 'develop').out.recommended.request, 'this branch');
  // A base given as <remote>/<branch> goes on as the branch.
  assert.equal(run(dir, 'row', dir, '--base', 'origin/main').out.recommended.request, 'this branch, base main');
  // Also when the remote it names is not the branch's own.
  git(dir, 'remote', 'add', 'upstream', dir);
  git(dir, 'update-ref', 'refs/remotes/upstream/main', git(dir, 'rev-parse', 'main'));
  assert.equal(run(dir, 'row', dir, '--base', 'upstream/main').out.recommended.request, 'this branch, base main');
  // A local branch whose name starts like a remote's is a branch.
  git(dir, 'branch', 'upstream/next', 'main');
  assert.equal(run(dir, 'row', dir, '--base', 'upstream/next').out.recommended.request, 'this branch, base upstream/next');
});

test('R430: the gate and the audit take a manifest only when one of its bundles names the change: the pull request, or with none the branch', () => {
  const { dir, tip } = repo();
  loopRecord(dir, 'done');
  put(dir, '.reimagine/loop/feat-x/audit-manifest.json', { bundles: [{ repo: dir, pr: 'github:owner/app#9' }] });
  let o = row(dir, ...open(tip));
  assert.equal(o.row, 5);
  assert.equal(o.recommended.request, 'PR 5');
  assert.equal(o.next.find((n) => n.stage === 'audit').request, 'PR 5');
  // With no pull request known, a manifest that names another change by its pull request is not taken either.
  o = row(dir);
  assert.equal(o.recommended.request, 'this branch, base main');
  assert.equal(o.next.find((n) => n.stage === 'audit').request, 'branch feat/x against main');
  put(dir, '.reimagine/loop/feat-x/audit-manifest.json', { bundles: [{ repo: dir, branch: 'feat/x', base: 'origin/main' }] });
  o = row(dir);
  assert.match(o.recommended.request, /^the manifest "[^"\\]+\/\.reimagine\/loop\/feat-x\/audit-manifest\.json"$/);
  assert.match(o.next.find((n) => n.stage === 'audit').request, /^"[^"\\]+\/\.reimagine\/loop\/feat-x\/audit-manifest\.json"$/);
});

test('R430: the audit\'s branch request names the remote\'s ref for the base where the row was judged on it, and the branch by its own name', () => {
  const { dir, tip } = repo();
  const audit = (...args) => run(dir, 'row', dir, ...args).out.next.find((n) => n.stage === 'audit').request;
  assert.equal(audit('--base', 'main'), 'branch feat/x against main');
  git(dir, 'update-ref', 'refs/remotes/origin/main', git(dir, 'rev-parse', 'main'));
  git(dir, 'update-ref', 'refs/remotes/origin/feat/x', tip);
  assert.equal(audit('--base', 'main'), 'branch feat/x against origin/main');
  // A base given as <remote>/<branch> is not prefixed again.
  assert.equal(audit('--base', 'origin/main'), 'branch feat/x against origin/main');
});

test('R430: a loop record whose branch exists nowhere, as after a plan-only run, continues by its record', () => {
  const { dir } = repo(true);
  git(dir, 'switch', '-q', 'main');
  git(dir, 'branch', '-q', '-D', 'feat/x');
  loopRecord(dir, 'plan-only');
  const o = row(dir, '--branch', 'feat/x');
  assert.equal(o.row, 4);
  assert.equal(o.recommended.request, 'continue feat/x, base main');
  assert.equal(o.recommended.words, false);
  assert.equal(o.recommended.line, '/loop:run continue feat/x, base main');
});

test('R430: a branch with no loop record and no copy on the remote is not offered to the loop to continue', () => {
  const { dir, tip } = repo();
  const NOTE = 'the branch has no loop record and is not on the remote, so the loop cannot continue it';
  let o = row(dir);
  assert.equal(o.row, 5);
  let loop = o.next.find((n) => n.stage === 'loop');
  assert.equal(loop.request, 'base main');
  assert.equal(loop.line, '/loop:run base main, [your tickets or words]');
  assert.ok(o.notes.includes(NOTE), o.notes.join('; '));
  // On the remote, or with a pull request, which only a pushed branch has, it continues.
  assert.equal(row(dir, ...open(tip)).next.find((n) => n.stage === 'loop').request, 'continue feat/x, base main');
  git(dir, 'update-ref', 'refs/remotes/origin/feat/x', tip);
  o = row(dir);
  assert.equal(o.next.find((n) => n.stage === 'loop').request, 'continue feat/x, base main');
  assert.equal(o.notes.includes(NOTE), false);
});

test('R428: what a start approves is the stage\'s own statement: the loop\'s edits and tickets, the gate\'s every bundle, the audit\'s registry, and what a plan-only run still does', () => {
  const { dir, tip } = repo();
  let o = row(dir, ...open(tip));
  assert.equal(o.recommended.approves, 'fix commits on the branch and pushes of it');
  assert.equal(o.next.find((n) => n.stage === 'audit').approves, 'nothing outside its run directory and its registry of runs; it asks before each fetch');
  assert.equal(o.next.find((n) => n.stage === 'loop').approves, 'a branch, commits, a push of that branch, one pull request per repository, edits of that pull request\'s body, one comment a run on it, comments on the source tickets, and for each open item a ticket opened or commented on, with a record attached');
  loopRecord(dir, 'done');
  put(dir, '.reimagine/loop/feat-x/audit-manifest.json', { bundles: [{ repo: dir, pr: 'github:owner/app#5' }, { repo: dir + '-api', pr: 'github:owner/api#8' }] });
  o = row(dir, ...open(tip));
  assert.ok(o.recommended.request.startsWith('the manifest "'), o.recommended.request);
  assert.equal(o.recommended.approves, 'fix commits on the branch of each bundle of the manifest and pushes of them');
  const fresh = repo(true);
  assert.equal(row(fresh.dir).next[0].approves, 'no branch, no commit, no comment and nothing published: a plan-only run stops after the plan review; it fetches the base, writes the loop\'s record and its exclude lines, and may add a worktree beside the checkout');
});

test('R425: a record file of any JSON shape is read without a stack trace, and one that starts with a byte order mark is read as it is written', () => {
  const { dir, tip } = repo();
  const files = ['.reimagine/loop/feat-x/steps.json', '.reimagine/gate/feat-x/passes.json', '.reimagine/loop/feat-x/audit-manifest.json', '.reimagine/gate/feat-x/audit-manifest.json',
    RUN + '/stages.json', RUN + '/forge/app/pr.json', 'no-config/project-reimagine/audit/runs.json', '.reimagine.json'];
  const run1 = '"runs":[{"n":1,"started":"2026-10-25T09:00:00Z","ended":"2026-10-25T09:30:00Z","state":"pass"}]';
  const shapes = ['null', '5', '"text"', '{}', '[null]', '[5]', '[{}]',
    '{"branch":"feat/x","runs":5,"passes":{},"tickets":5,"bundles":{},"stages":[null],"steps":"x","gate":5,"timeouts":"x"}',
    '{"branch":"feat/x","runs":[null],"passes":[null],"tickets":[null],"bundles":[null],"stages":{"4":{"agents":[null]},"5":"x"}}',
    '{"branch":"feat/x",' + run1 + ',"passes":[{"n":1,"run":1,"head":"' + tip + '","reviews":[null,5,{"total_cost_usd":"x"}]}],"tickets":[5],"bundles":[5,"x"],"stages":{"4":{"status":"complete","agents":[5]}},"number":5,"headRefOid":"' + tip + '"}'];
  shapes.push('{"branch":"feat/x","runs":[{"n":1,"started":5,"ended":5,"state":5}],"passes":[{"n":1,"run":1,"head":5,"reviewed":5,"reviews":5}],"tickets":"x","bundles":[{"pr":5,"branch":5}],"stages":{"4":{"status":5,"agents":[{"started":5,"ended":{}}]}},"number":5,"headRefOid":5,"merge_base":5,"base":5,"timeouts":{"run":{}},"gate":{"budget":[]}}',
    '[{"path":5,"primary_repo":5,"state":5},{"path":{},"primary_repo":[]}]', '{"branch":5,"runs":[{"state":"pass","ended":"x","started":"y"}],"passes":[{"head":{}}],"steps":{"0":{"inputs":{"base":5}}}}');
  for (const shape of shapes) {
    for (const f of files) put(dir, f, shape);
    for (const args of [['row', dir, '--base', 'main', ...open(tip)], ['row', dir, '--base', 'main'], ['row', dir, '--new'], ['find', dir, '#12']]) {
      const r = run(dir, ...args);
      assert.equal(r.status, 0, args[0] + ' with ' + shape + '\n' + r.stderr);
    }
  }
  for (const f of files) rmSync(join(dir, f));
  put(dir, '.reimagine/loop/feat-x/steps.json', '\uFEFF' + JSON.stringify({ branch: 'feat/x', tickets: ['github:owner/app#12'], runs: [{ n: 1, started: '2026-10-14T18:00:00Z', ended: '2026-10-14T18:49:00Z', state: 'done' }] }));
  put(dir, '.reimagine/gate/feat-x/passes.json', '\uFEFF' + JSON.stringify({ branch: 'feat/x', runs: [{ n: 1, started: '2026-10-25T09:00:00Z', ended: '2026-10-25T09:30:00Z', state: 'pass' }], passes: [{ n: 1, run: 1, head: tip, reviews: [] }] }));
  const o = row(dir, ...open(tip));
  assert.equal(o.loop.state, 'done');
  assert.equal(o.gate.state, 'pass');
  assert.equal(o.row, 8);
  assert.deepEqual(run(dir, 'find', dir, '#12').out.matches.map((m) => m.branch), ['feat/x']);
});
