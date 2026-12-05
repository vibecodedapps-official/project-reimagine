#!/usr/bin/env node
// Gate findings: reads the saved reviews of one pass and merges their findings into the identity ledger.
// Usage: node findings.mjs <pass> <findings.json> <review-output>...
//   <pass>             a whole number of 1 or more
//   <findings.json>    the ledger; a path that does not exist starts as {"findings": {}}; rewritten through <findings.json>.tmp
//   <review-output>    a host result object when the name ends in .json, any other file is a stand-in reply read as text
// On success prints the pass summary as JSON on stdout and exits 0. On failure writes nothing and prints nothing on stdout:
// exit 1 for a bad review or ledger, exit 2 for usage or IO, one line per message on stderr.
// Every review output is read before a bad one fails the run, and each bad output gets its own stderr line, in argument order;
// a usage limit reads `findings: <name>: usage limit`, and is a 429 status or a .json result of 500 characters or fewer that says so.
// A failure to read an output does not stop the others either; the exit is 2 when any output failed that way, else 1.
// On success it also prints a warning line on stderr for each element of a findings array that is not a finding, which it
// drops, naming its position and ending with its JSON text cut to 200 characters, then one for each carried or regressed entry
// new in the latest earlier pass with no match.
// Usage: node findings.mjs --check <pass> <findings.json>
//   prints the same warnings for the ledger as it stands, for entries new in <pass>, writes nothing and prints nothing on stdout;
//   exit 0, exit 1 for a ledger that is not JSON or not a ledger, exit 2 for usage or a ledger that cannot be read.
// Everything above main() but renameLedger is pure: it takes text and objects.
import { readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { pathToFileURL } from 'node:url';

export const USAGE = 'usage: node findings.mjs <pass> <findings.json> <review-output>... | node findings.mjs --check <pass> <findings.json>';
const FENCE = '```';

class Fail extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// NFC, lowercase; drop backticks and quotes; each run of <, > and =, with a ! that directly precedes an =, is a token with
// one space on each side; every other run of characters but letters, marks and digits becomes one space; trim; cut at
// 120 with no trim after.
export const normalize = (summary) =>
  summary
    .normalize('NFC')
    .toLowerCase()
    .replace(/[`'"\u2018\u2019\u201c\u201d]/g, '')
    .replace(/((?:!(?==))?[<>=]+)|(?:[^\p{L}\p{M}\p{N}<>=!]|!(?!=))+/gu, (m, op) => (op ? ` ${op} ` : ' '))
    .replace(/ {2,}/g, ' ')
    .trim()
    .slice(0, 120);

// A path as the ledger keys it: forward slashes and no leading ./, so one file has one name on every system.
const repoPath = (file) => file.replace(/\\/g, '/').replace(/^(?:\.\/)+/, '');

export const identity = (file, summary) => `${repoPath(file)}|${normalize(summary)}`;

// The host's finding shape makes the line optional, so a finding without one is read with a null line, and a missing
// failure_scenario is read as null.
const isFinding = (f) => isObject(f) && typeof f.file === 'string' && typeof f.summary === 'string';

// Takes the last fenced json block whose content is an array that is empty or holds a finding, and drops its other
// elements; the fence may be indented and its info string in any case, and an unclosed fence ends the scan.
// Returns { findings, dropped, emptyAfter, differ, before, after }, dropped being the 1-based position and JSON text of each dropped element,
// emptyAfter whether the array read is empty after an earlier one that held a finding, differ whether two arrays that
// held findings held different ones, with the trimmed text on each side of the fence lines, or null.
export function parse(result) {
  const lines = result.split('\n');
  let found = null;
  let sawFinding = false;
  let differ = false;
  let prior = null;
  for (let i = 0; i < lines.length; i++) {
    if (!/^\s*```json/i.test(lines[i])) continue;
    let j = i + 1;
    while (j < lines.length && lines[j].trim() !== FENCE) j++;
    if (j === lines.length) break;
    let value;
    try {
      value = JSON.parse(lines.slice(i + 1, j).join('\n'));
    } catch {
      value = null;
    }
    if (Array.isArray(value) && (value.length === 0 || value.some(isFinding))) {
      const dropped = value.flatMap((f, k) => (isFinding(f) ? [] : [{ position: k + 1, text: JSON.stringify(f).slice(0, 200) }]));
      found = { findings: value.filter(isFinding), dropped, emptyAfter: value.length === 0 && sawFinding, before: lines.slice(0, i).join('\n').trim(), after: lines.slice(j + 1).join('\n').trim() };
    }
    if (Array.isArray(value) && value.some(isFinding)) {
      const held = value.filter(isFinding);
      if (prior !== null && !isDeepStrictEqual(prior, held)) differ = true;
      prior = held;
      sawFinding = true;
    }
    i = j;
  }
  if (found) found.differ = differ;
  return found;
}

const passKeys = (entry) =>
  Object.keys(entry.passes)
    .filter((k) => /^[0-9]+$/.test(k))
    .map(Number)
    .sort((a, b) => b - a);

// The highest pass of an entry whose bucket is `bucket`, or null.
const lastIn = (entry, bucket) => {
  const k = passKeys(entry).find((key) => isObject(entry.passes[key]) && entry.passes[key].bucket === bucket);
  return k === undefined ? null : { pass: k, reason: entry.passes[k].reason };
};

const validLedger = (l) => isObject(l) && isObject(l.findings) && Object.values(l.findings).every((e) => isObject(e) && typeof e.state === 'string' && isObject(e.passes));

// What pass n records for a finding the ledger already holds, by the entry's state before the pass.
function reseen(entry, n, line) {
  const prior = entry.state;
  if (prior === 'fixed') {
    const fix = lastIn(entry, 'fix');
    entry.state = 'regressed';
    return { line, bucket: 'fix', reason: fix ? `regression: fixed in pass ${fix.pass}` : 'regression: fixed in an earlier pass', prior };
  }
  if (prior === 'rejected' || prior === 'carried') {
    const reject = lastIn(entry, 'reject');
    entry.state = 'carried';
    return { line, bucket: 'reject', reason: reject && reject.reason != null ? reject.reason : 'rejected in an earlier pass', prior };
  }
  if (prior === 'deferred') {
    const defer = lastIn(entry, 'defer');
    return { line, bucket: 'defer', reason: defer && defer.reason != null ? defer.reason : 'deferred in an earlier pass', prior };
  }
  return { line, bucket: null, reason: null, prior };
}

const CANDIDATE_STATES = ['fixed', 'rejected', 'carried', 'deferred', 'regressed'];

// The line of an entry's latest pass, or null.
const latestLine = (entry) => {
  const [k] = passKeys(entry);
  const pass = k === undefined ? undefined : entry.passes[k];
  return isObject(pass) && pass.line !== undefined ? pass.line : null;
};

// The key identifiers of a raw summary, of 3 characters or more: each camelCase (a lowercase start, a capital inside) or
// snake_case word, and the trimmed content of each backticked span that is such a word or holds a character other than a
// letter, a digit or a space (so not `null` or GitHub).
const CAMEL = /^[a-z][A-Za-z0-9]*[A-Z][A-Za-z0-9]*$/;
const SNAKE = /^[A-Za-z0-9]+(_[A-Za-z0-9]+)+$/;
const identifiers = (summary) => {
  if (typeof summary !== 'string') return new Set();
  const spans = [...summary.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim()).filter((s) => CAMEL.test(s) || SNAKE.test(s) || /[^A-Za-z0-9 ]/.test(s));
  const words = summary.split(/[^A-Za-z0-9_]+/).filter((w) => CAMEL.test(w) || SNAKE.test(w));
  return new Set([...spans, ...words].filter((s) => s.length >= 3));
};

// The settled entries pass n did not report that a new finding may be the same defect as: first those on the same file,
// nearest line first, a null distance last, then by id; then those on other files that share a key identifier of the
// raw summary, by id.
function candidatesFor(ledger, n, file, line, summary) {
  const settled = Object.entries(ledger.findings).filter(([, e]) => e.passes[n] === undefined && CANDIDATE_STATES.includes(e.state));
  const same = settled
    .filter(([, e]) => e.file === file)
    .map(([otherId, e]) => {
      const at = latestLine(e);
      return { id: otherId, state: e.state, line: at, distance: Number.isInteger(line) && Number.isInteger(at) ? Math.abs(line - at) : null };
    })
    .sort((a, b) => {
      if (a.distance !== b.distance) return a.distance === null ? 1 : b.distance === null ? -1 : a.distance - b.distance;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
  const mine = identifiers(summary);
  const other = settled
    .filter(([, e]) => e.file !== file)
    .map(([otherId, e]) => ({ id: otherId, state: e.state, line: latestLine(e), distance: null, file: e.file, shared: [...identifiers(e.summary)].filter((s) => mine.has(s)).sort() }))
    .filter((c) => c.shared.length > 0)
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return [...same, ...other];
}

const highestPass = (ledger) => Math.max(0, ...Object.values(ledger.findings).flatMap(passKeys));

// A warning line, in id order, for each carried or regressed entry new in pass n that has no match;
// only a match gives a new finding either state.
function unmatched(ledger, n) {
  return Object.entries(ledger.findings)
    .filter(([, e]) => e.first_pass === n && (e.state === 'carried' || e.state === 'regressed') && !isObject(e.match))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([id, e]) => `findings: warning: ${id} is ${e.state} with no match; write the match of Step 1, Triage`);
}

const read = (path, optional) => {
  try {
    return readFileSync(path, 'utf8').replace(/^\ufeff/, '');
  } catch (e) {
    if (optional && e.code === 'ENOENT') return null;
    throw new Fail(2, `findings: cannot read ${path}`);
  }
};

const parseLedger = (raw, path) => {
  let ledger;
  try {
    ledger = JSON.parse(raw);
  } catch {
    throw new Fail(1, `findings: ${basename(path)}: not JSON`);
  }
  if (!validLedger(ledger)) throw new Fail(1, `findings: ${basename(path)}: not a findings ledger`);
  return ledger;
};

const count = (v) => (typeof v === 'number' ? v : null);

// The host's wording of a usage limit is not on record, so this pattern is a best guess.
const LIMIT_TEXT = /\b(usage|rate|session|weekly|5-hour) limit\b|\blimit reached\b|\bhit your (usage )?limit\b/i;

// The sorted keys of a result's modelUsage, or null when it has none.
const modelsOf = (o) => (isObject(o.modelUsage) ? Object.keys(o.modelUsage).sort() : null);

// What the review was refused, each call once: the tool, then the first line of its command or path, cut at 120
// characters, with ` ...` where something was cut. Null when the result lists no denials.
function deniedOf(o) {
  if (!Array.isArray(o.permission_denials)) return null;
  const out = [];
  for (const d of o.permission_denials) {
    const input = isObject(d) && isObject(d.tool_input) ? d.tool_input : {};
    const detail = [input.command, input.file_path].find((v) => typeof v === 'string') ?? '';
    const full = `${isObject(d) && typeof d.tool_name === 'string' ? d.tool_name : 'tool'}${detail ? ': ' + detail : ''}`;
    const first = full.split('\n')[0].slice(0, 120);
    const line = first === full ? full : first + ' ...';
    if (!out.includes(line)) out.push(line);
  }
  return out;
}

// Reads one review output into { review, findings }; a bad one throws a Fail with its stderr line.
function readReview(path) {
  const name = basename(path);
  const raw = read(path);
  let text = raw;
  let isError = false;
  let limited = false;
  let meta = { duration_ms: null, total_cost_usd: null, denials: null, denied: null, models: null };
  if (path.toLowerCase().endsWith('.json')) {
    let o;
    try {
      o = JSON.parse(raw);
    } catch {
      throw new Fail(1, `findings: ${name}: not JSON`);
    }
    if (!isObject(o)) throw new Fail(1, `findings: ${name}: not JSON`);
    if (o.api_error_status === 429) throw new Fail(1, `findings: ${name}: usage limit`);
    isError = o.is_error === true;
    text = typeof o.result === 'string' ? o.result : '';
    limited = text.trim().length <= 500 && LIMIT_TEXT.test(text);
    meta = {
      duration_ms: count(o.duration_ms),
      total_cost_usd: count(o.total_cost_usd),
      denials: Array.isArray(o.permission_denials) ? o.permission_denials.length : null,
      denied: deniedOf(o),
      models: modelsOf(o),
    };
  }
  const parsed = parse(text);
  if (!parsed && limited) throw new Fail(1, `findings: ${name}: usage limit`);
  if (isError) throw new Fail(1, `findings: ${name}: is_error is true`);
  if (!parsed) throw new Fail(1, `findings: ${name}: no fenced json array of findings`);
  if (parsed.emptyAfter) throw new Fail(1, `findings: ${name}: an empty array follows one that holds findings`);
  if (parsed.differ) throw new Fail(1, `findings: ${name}: two arrays hold different findings`);
  const notes = { before: parsed.before, after: parsed.after, text: [parsed.before, parsed.after].filter(Boolean).join('\n\n') };
  const warnings = parsed.dropped.map((d) => `findings: warning: ${name}: element ${d.position} is not a finding and is dropped: ${d.text}`);
  return { name, review: { output: name, ...meta, notes }, findings: parsed.findings, warnings };
}

// A pass number of 1 or more, else a usage failure.
const passArg = (arg) => {
  if (!/^[1-9][0-9]*$/.test(arg) || !Number.isSafeInteger(Number(arg))) throw new Fail(2, USAGE);
  return Number(arg);
};

// Merges the reviews into the ledger text; returns { ledgerPath, ledger, summary, warnings }, the text to write and print
// and the warning lines.
function ingest(argv) {
  if (argv.length < 3) throw new Fail(2, USAGE);
  const n = passArg(argv[0]);
  const ledgerPath = argv[1];

  const ledgerRaw = read(ledgerPath, true);
  const ledger = ledgerRaw === null ? { findings: {} } : parseLedger(ledgerRaw, ledgerPath);
  const later = highestPass(ledger);
  if (later > n) throw new Fail(1, `findings: ${basename(ledgerPath)}: holds pass ${later}, later than ${n}`);

  const reviews = [];
  const found = new Map();
  const bad = [];
  const warned = [];
  for (const path of argv.slice(2)) {
    let got;
    try {
      got = readReview(path);
    } catch (e) {
      if (!(e instanceof Fail)) throw e;
      bad.push(e);
      continue;
    }
    const { name, review, findings } = got;
    reviews.push(review);
    warned.push(...got.warnings);
    for (const f of findings) {
      const id = identity(f.file, f.summary);
      const seen = found.get(id);
      const line = f.line ?? null;
      const scenario = f.failure_scenario ?? null;
      if (!seen) {
        found.set(id, { id, file: repoPath(f.file), line, summary: f.summary, failure_scenario: scenario, outputs: [name], also: [] });
        continue;
      }
      if (!seen.outputs.includes(name)) seen.outputs.push(name);
      // Another finding under the same identity keeps its location unless one already given matches it.
      const same = (l) => l.line === line && JSON.stringify(l.failure_scenario) === JSON.stringify(scenario);
      if (!same(seen) && !seen.also.some(same)) seen.also.push({ output: name, line, failure_scenario: scenario });
    }
  }

  if (bad.length > 0) throw new Fail(bad.some((e) => e.code === 2) ? 2 : 1, bad.map((e) => e.message).join('\n'));

  for (const [id, entry] of Object.entries(ledger.findings)) {
    const earlier = entry.passes[n];
    if (earlier === undefined) continue;
    const prior = isObject(earlier) ? earlier.prior : null;
    delete entry.passes[n];
    // An entry no earlier pass saw is pass n's own; one without a prior keeps the state it has, for want of another.
    if (passKeys(entry).length === 0) delete ledger.findings[id];
    else if (prior !== null && prior !== undefined) entry.state = prior;
  }

  const warnings = [...warned, ...unmatched(ledger, highestPass(ledger))];

  const findings = [];
  for (const f of found.values()) {
    let entry = ledger.findings[f.id];
    if (entry === undefined) {
      entry = { file: f.file, summary: f.summary, first_pass: n, state: 'new', passes: { [n]: { line: f.line, bucket: null, reason: null, prior: null } } };
      ledger.findings[f.id] = entry;
    } else {
      entry.passes[n] = reseen(entry, n, f.line);
    }
    const { bucket, reason } = entry.passes[n];
    const also = f.also.length > 0 ? { also: f.also } : {};
    findings.push({ id: f.id, file: f.file, line: f.line, summary: f.summary, failure_scenario: f.failure_scenario, outputs: f.outputs, ...also, state: entry.state, bucket, reason });
  }
  for (const finding of findings) {
    if (finding.state === 'new') finding.candidates = candidatesFor(ledger, n, finding.file, finding.line, finding.summary);
  }
  return { ledgerPath, ledger: JSON.stringify(ledger, null, 2) + '\n', summary: JSON.stringify({ pass: n, reviews, findings }, null, 2) + '\n', warnings };
}

// The warning lines for the ledger as it stands; writes nothing.
function check(argv) {
  if (argv.length !== 3) throw new Fail(2, USAGE);
  const n = passArg(argv[1]);
  return unmatched(parseLedger(read(argv[2]), argv[2]), n);
}

// Renames the written ledger into place. Windows refuses a rename for a moment while another process, such as a virus
// scanner, holds the file open, so a refusal is tried again up to `tries` times in all, `waitMs` apart.
export function renameLedger(from, to, rename = renameSync, waitMs = 100, tries = 5) {
  for (let k = 1; ; k++) {
    try {
      return rename(from, to);
    } catch (e) {
      if (k >= tries || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, waitMs);
    }
  }
}

function main(argv) {
  try {
    if (argv[0] === '--check') {
      for (const w of check(argv)) process.stderr.write(w + '\n');
      return;
    }
    const { ledgerPath, ledger, summary, warnings } = ingest(argv);
    const tmp = ledgerPath + '.tmp';
    try {
      writeFileSync(tmp, ledger);
      renameLedger(tmp, ledgerPath);
    } catch {
      rmSync(tmp, { force: true });
      throw new Fail(2, `findings: cannot write ${ledgerPath}`);
    }
    process.stdout.write(summary);
    for (const w of warnings) process.stderr.write(w + '\n');
  } catch (e) {
    if (!(e instanceof Fail)) throw e;
    process.stderr.write(e.message + '\n');
    process.exitCode = e.code;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main(process.argv.slice(2));
