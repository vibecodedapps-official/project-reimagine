#!/usr/bin/env node
// A stand-in for gh in the sessions of acceptance item 12. It answers three reads, of an issue, of a pull request and of the
// pull requests of a branch, from the file .git/host-test-gh.json of the repository it runs in, and refuses everything
// else, so a session's gh reaches no network and holds no login. Each call is added to .git/host-test-gh.log, which tells
// the runner that a session's gh was this file.
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const FIELDS = {
  issue: ['number', 'state', 'title', 'url', 'closedByPullRequestsReferences'],
  pr: ['number', 'state', 'isDraft', 'headRefName', 'headRefOid', 'baseRefName', 'url', 'title'],
};

const SHORT = { '-H': '--head', '-s': '--state', '-L': '--limit', '-R': '--repo' };
const TAKES = ['--json', '--head', '--state', '--limit', '--repo'];
// The words after the verb as flags with their values, in the forms --flag value, --flag=value and the short letters, the
// other words, and the flags this stand-in does not take.
export function ghArgs(rest) {
  const flags = {}, plain = [], unknown = [];
  for (let i = 0; i < rest.length; i++) {
    const eq = rest[i].startsWith('--') ? rest[i].indexOf('=') : -1;
    const name = SHORT[rest[i]] ?? (eq > 0 ? rest[i].slice(0, eq) : rest[i]);
    if (TAKES.includes(name)) flags[name.slice(2)] = eq > 0 ? rest[i].slice(eq + 1) : rest[++i];
    else if (rest[i].startsWith('-')) unknown.push(rest[i]);
    else plain.push(rest[i]);
  }
  return { flags, plain, unknown };
}

// What the stand-in prints for its arguments, its data and the branch checked out: { code, out } or { code, err }.
export function answer(args, data, branch = null) {
  const [noun, verb, ...rest] = args;
  const { flags, plain, unknown } = ghArgs(rest);
  if (unknown.length) return { code: 1, err: 'unknown flag ' + unknown[0] };
  const all = FIELDS[noun];
  if (!all || !['view', 'list'].includes(verb) || (verb === 'list' && noun !== 'pr')) return { code: 1, err: 'this stand-in answers only issue view, pr view and pr list' };
  // A field the data does not hold is given as null, so a read that names one more field than the skill does still answers.
  const fields = flags.json === undefined ? all : String(flags.json).split(',');
  const shape = (o) => Object.fromEntries(fields.map((f) => [f, o[f] ?? null]));
  const items = (noun === 'issue' ? data.issues : data.prs) ?? [];
  if (verb === 'view') {
    // A pull request is named by its number, by its branch, or by nothing, which means the branch checked out.
    if (plain.length > 1 || (noun === 'issue' && !/^\d+$/.test(plain[0] ?? ''))) return { code: 1, err: 'view takes one number' };
    const key = plain[0] ?? branch;
    const hit = items.find((o) => (/^\d+$/.test(key ?? '') ? o.number === Number(key) : noun === 'pr' && o.headRefName === key));
    if (!hit) return { code: 1, err: /^\d+$/.test(key ?? '') ? 'Could not resolve to ' + (noun === 'issue' ? 'an Issue' : 'a PullRequest') + ' with the number of ' + key + '.' : 'no pull requests found for branch "' + key + '"' };
    return { code: 0, out: JSON.stringify(shape(hit)) };
  }
  if (plain.length) return { code: 1, err: 'list takes no argument' };
  const state = String(flags.state ?? 'open').toUpperCase();
  const hits = items.filter((o) => (flags.head === undefined || o.headRefName === flags.head) && (state === 'ALL' || o.state === state));
  return { code: 0, out: JSON.stringify(hits.map(shape)) };
}

function main() {
  const args = process.argv.slice(2);
  let dir = process.cwd(), file;
  for (;;) {
    const f = join(dir, '.git', 'host-test-gh.json');
    if (existsSync(f)) { file = f; break; }
    const up = dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  if (!file) { process.stderr.write('gh stand-in of the host tests: no data for this folder\n'); process.exit(1); }
  appendFileSync(join(dirname(file), 'host-test-gh.log'), JSON.stringify(args) + '\n');
  // The branch checked out, read from the repository's HEAD file.
  let branch = null;
  try { branch = /^ref: refs\/heads\/(.+)$/m.exec(readFileSync(join(dirname(file), 'HEAD'), 'utf8'))?.[1].trim() ?? null; } catch { /* none */ }
  const r = answer(args, JSON.parse(readFileSync(file, 'utf8')), branch);
  if (r.code === 0) process.stdout.write(r.out + '\n');
  else process.stderr.write(r.err + '\n');
  process.exit(r.code);
}

if (process.argv[1] && /gh-stub\.mjs$/.test(process.argv[1])) main();
