#!/usr/bin/env node
// Review posts: compares the drafts of a review with what the forge holds, and checks drafts for text of the reviewer's
// machine. Reads files and prints; opens no connection and runs no command.
// Usage: node posts.mjs compare <drafts directory> <threads file>
//        node posts.mjs leak --<kind> <string> [--<kind> <string>...] <draft>...
//
// A draft is one file in the drafts directory, named <nn>-<slug>.md: two digits that give the order to post or paste,
// so names sort in that order, a dash, then lowercase letters, digits and dashes. Every .md file there must be a draft; other files are ignored.
// It opens with a header and the text to post follows:
//   ---
//   kind: comment          comment, anchored to a file and line; or summary, a comment on the pull request itself
//   path: src/retry.js     comment only: the repository-relative path, as the forge names it
//   line: 42               comment only: the line at the head, a whole number of 1 or more
//   posted: 1234567        optional: the forge's id of the comment, written once the post is made
//   ---
// The body is everything after the closing line, the blank lines right after it dropped.
//
// The threads file is JSON: an object whose "threads" array holds the pull request's threads, as a forge export holds them:
//   {"threads": [{"id": "T1", "path": "src/retry.js", "line": 42, "status": "open", "comments": [{"id": "1234567", "body": "..."}]}]}
// A thread on the pull request itself has "path" and "line" null or absent. Other keys are ignored. A byte order mark at
// the start of a draft or of the threads file is dropped.
//
// compare prints one line per draft, in name order, and exits 0:
//   posted <draft> <comment id>          one comment equal to the draft
//   twice <draft> <comment id>,<id>...   two or more equal comments
//   differs <draft> <comment id>         the comment its posted id names holds another text, whatever else is equal
//   missing <draft>                      no comment equal to it
// Equal means the same text once each line's trailing white space and the text's trailing blank lines are dropped and
// CRLF or CR is read as LF; leading and inner white space count. A comment draft is compared with the threads at its path
// and line, a summary with the threads that have no path, and the comment its posted id names wherever it is now among
// the threads of its kind, since a line moves when the author pushes and a forge numbers the two kinds apart. Where a
// forge numbers comments inside each thread, posted is written <thread id>/<comment id>, names the comment of that id in
// the thread of that id, and prints in that form. A posted id that names two or more comments of its kind is a refusal,
// and so is one of that form that names none while a thread of the threads file has no id. Without a
// posted id a draft has no thread of its own, so another person's comment at
// the same line leaves it missing. A comment with no id prints as -.
// A saved comment may hold <redacted: key>, the key in any case, where the record's credential scan replaced a value. The
// marker counts only in the comment a draft's posted id names: there it equals a draft that holds any text in that place
// on the same line. The first <redacted: pem_key> there equals any text over any number of lines, and the comment's text
// after it, a marker in it included, is plain text that must end the draft. A draft with no posted id equals only
// a comment of the same text.
//
// leak takes the strings to look for as arguments, so nothing is written to disk and a path with spaces passes whole in
// double quotes. Kinds: home, user, host, record, worktree, model, plugin; each may be given more than once. A string is
// found in any case, where no letter, digit or _ touches either end. A path of home, record or worktree is looked for
// without its trailing slashes, with its slashes turned the other way, and C:/x also as /c/x and /c/x as C:/x, so one
// spelling is enough. The assistant's name and its maker's are looked for too, with no argument, as the kind assistant,
// and are found where no letter touches either end. It prints, per draft in the order given, "clean <draft>" when it
// holds none, else "leak <draft> <kind>[,<kind>...]" and under it a line "  <kind> line <n>: <string>" for each hit,
// the string as the draft holds it, ordered by line, then kind, then place on the line. It exits 1 when any draft
// leaks, else 0.
//
// A refusal prints one line "posts: <reason>", or for leak one for each draft it cannot read, in the order given, and
// exits 1, with nothing else printed. A file that holds a NUL, as UTF-16 text does, cannot be read.
import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const USAGE = 'usage: node posts.mjs compare <drafts directory> <threads file> | leak --<kind> <string>... <draft>...';
const KINDS = ['home', 'user', 'host', 'record', 'worktree', 'model', 'plugin'];
const PATH_KINDS = ['home', 'record', 'worktree'];
const ASSISTANT = ['Claude', 'Anthropic'];
const NAME = /^\d{2}-[a-z0-9][a-z0-9-]*\.md$/;
const HEADER_KEYS = ['kind', 'path', 'line', 'posted'];

// Holds one line per reason.
class Refusal extends Error {
  constructor(reasons) {
    super([reasons].flat().join('\n'));
    this.lines = [reasons].flat();
  }
}
const refuse = (message) => { throw new Refusal(message); };

const lf = (text) => text.replace(/\r\n?/g, '\n');
const normalize = (text) => lf(text).split('\n').map((l) => l.replace(/[ \t]+$/, '')).join('\n').replace(/\n+$/, '');

function readText(path, what) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return refuse(`cannot read ${what} ${path}`);
  }
  if (text.includes('\0')) refuse(`cannot read ${what} ${path}: it holds a NUL, so it is not UTF-8`);
  return text.replace(/^\uFEFF/, '');
}

// A draft file's header and body, or a refusal naming the file.
function parseDraft(name, text) {
  const lines = lf(text).split('\n');
  const end = lines[0] === '---' ? lines.indexOf('---', 1) : -1;
  if (end < 0) refuse(`${name}: no header between two --- lines`);
  const header = {};
  for (const line of lines.slice(1, end)) {
    if (line.trim() === '') continue;
    const m = /^([a-z]+):[ \t]*(.*?)[ \t]*$/.exec(line);
    if (!m || !HEADER_KEYS.includes(m[1])) refuse(`${name}: header line ${JSON.stringify(line)} is not one of ${HEADER_KEYS.join(', ')}`);
    if (Object.hasOwn(header, m[1])) refuse(`${name}: header holds ${m[1]} twice`);
    header[m[1]] = m[2];
  }
  const { kind } = header;
  if (kind === 'comment') {
    if (!header.path) refuse(`${name}: a comment needs a path`);
    if (!/^[1-9]\d*$/.test(header.line ?? '')) refuse(`${name}: a comment needs a line of 1 or more`);
  } else if (kind === 'summary') {
    if (header.path !== undefined || header.line !== undefined) refuse(`${name}: a summary has no path or line`);
  } else {
    refuse(`${name}: kind is ${kind === undefined ? 'missing' : kind}, not comment or summary`);
  }
  if (header.posted === '') refuse(`${name}: posted is empty`);
  let start = end + 1;
  while (start < lines.length && lines[start].trim() === '') start++;
  const body = lines.slice(start).join('\n');
  if (normalize(body) === '') refuse(`${name}: the body is empty`);
  return { name, kind, path: header.path ?? null, line: header.line === undefined ? null : Number(header.line), posted: header.posted ?? null, body };
}

function readDrafts(dir) {
  let names;
  try {
    names = readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && e.name.endsWith('.md')).map((e) => e.name);
  } catch {
    return refuse(`cannot read the drafts directory ${dir}`);
  }
  if (!names.length) refuse(`no draft in ${dir}`);
  for (const name of names) if (!NAME.test(name)) refuse(`${name} is not named <nn>-<slug>.md`);
  return names.sort().map((name) => parseDraft(name, readText(join(dir, name), 'the draft')));
}

const idOf = (v) => (typeof v === 'string' && v !== '' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : null);

// The threads as [{ path, line, comments: [{ id, body }] }], or a refusal.
function parseThreads(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return refuse('the threads file is not JSON');
  }
  if (data === null || typeof data !== 'object' || !Array.isArray(data.threads)) refuse('the threads file has no "threads" array');
  return data.threads.map((t, i) => {
    if (t === null || typeof t !== 'object' || Array.isArray(t)) refuse(`thread ${i + 1} is not an object`);
    if (!Array.isArray(t.comments)) refuse(`thread ${i + 1} has no "comments" array`);
    const path = t.path === undefined || t.path === null ? null : t.path;
    if (path !== null && (typeof path !== 'string' || path === '')) refuse(`thread ${i + 1} has a path that is not a string`);
    const line = t.line === undefined || t.line === null ? null : t.line;
    if (line !== null && !Number.isInteger(line)) refuse(`thread ${i + 1} has a line that is not a whole number`);
    const comments = t.comments.map((c, j) => {
      if (c === null || typeof c !== 'object' || typeof c.body !== 'string') refuse(`thread ${i + 1} comment ${j + 1} has no string "body"`);
      return { id: idOf(c.id), thread: idOf(t.id), body: normalize(c.body) };
    });
    return { path, line, comments };
  });
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// True when a saved comment equals a draft's text, a value the credential scan replaced standing for any text there.
const MARK = /<redacted: [A-Za-z_]+>/;
const PEM = /<redacted: [Pp][Ee][Mm]_[Kk][Ee][Yy]>/;
function same(saved, draft) {
  if (saved === draft) return true;
  const cut = saved.search(PEM);
  const open = cut >= 0;
  const tail = open ? saved.slice(cut).replace(PEM, '') : '';
  const lits = (open ? saved.slice(0, cut) : saved).split(MARK);
  if (lits.length === 1 && !open) return false;
  if (!draft.startsWith(lits[0])) return false;
  let pos = lits[0].length;
  for (let i = 1; i < lits.length; i++) {
    const nl = draft.indexOf('\n', pos);
    const lineEnd = nl < 0 ? draft.length : nl;
    const closing = i === lits.length - 1 && !open;
    const at = closing ? draft.length - lits[i].length : draft.indexOf(lits[i], pos);
    if (at < pos || at > lineEnd || (closing && !draft.endsWith(lits[i]))) return false;
    pos = at + lits[i].length;
  }
  return !open || (draft.length - tail.length >= pos && draft.endsWith(tail));
}

function compare(drafts, threads) {
  return drafts.map((d) => {
    const body = normalize(d.body);
    const kind = threads.filter((t) => (t.path === null) === (d.kind === 'summary'));
    const scope = d.kind === 'summary' ? kind : kind.filter((t) => t.path === d.path && t.line === d.line);
    const equal = scope.flatMap((t) => t.comments).filter((c) => c.body === body);
    const named = d.posted === null ? [] : kind.flatMap((t) => t.comments).filter((c) => c.id !== null && (c.id === d.posted || (c.thread !== null && `${c.thread}/${c.id}` === d.posted)));
    if (named.length > 1) refuse(`${d.name}: posted id ${d.posted} names ${named.length} comments; where the forge numbers comments inside each thread, write posted as <thread id>/<comment id>`);
    if (!named.length && d.posted?.includes('/') && kind.some((t) => t.comments.some((c) => c.thread === null))) refuse(`${d.name}: posted id ${d.posted} names a thread, and a thread of the threads file has no id`);
    const own = named[0] ?? null;
    const full = own !== null && own.id !== d.posted;
    const ids = (list) => list.map((c) => (full && c.thread !== null ? `${c.thread}/${c.id}` : c.id ?? '-')).join(',');
    if (own && !same(own.body, body)) return `differs ${d.name} ${ids([own])}`;
    if (own && !equal.includes(own)) equal.unshift(own);
    if (equal.length > 1) return `twice ${d.name} ${ids(equal)}`;
    if (equal.length === 1) return `posted ${d.name} ${ids(equal)}`;
    return `missing ${d.name}`;
  });
}

// Every spelling of a string the leak check looks for.
function spellings(kind, value) {
  if (!PATH_KINDS.includes(kind)) return [value];
  const bare = value.replace(/[\\/]+$/, '') || value;
  const out = new Set([bare, bare.replaceAll('\\', '/'), bare.replaceAll('/', '\\')]);
  const drive = /^([A-Za-z]):[\\/](.*)$/.exec(bare);
  if (drive) out.add(`/${drive[1].toLowerCase()}/${drive[2].replaceAll('\\', '/')}`);
  const posix = /^\/([A-Za-z])\/(.*)$/.exec(bare);
  if (posix) for (const sep of ['/', '\\']) out.add(`${posix[1]}:${sep}${posix[2].replaceAll('/', sep)}`);
  return [...out];
}

function parseLeak(args) {
  const wanted = [];
  let i = 0;
  while (i < args.length && args[i].startsWith('--')) {
    const kind = args[i].slice(2);
    if (!KINDS.includes(kind)) refuse(`unknown option ${args[i]}; the kinds are ${KINDS.join(', ')}`);
    const value = args[i + 1];
    if (value === undefined) refuse(`${args[i]} needs a string`);
    if (value.trim() === '') refuse(`${args[i]} is empty`);
    wanted.push({ kind, value });
    i += 2;
  }
  const drafts = args.slice(i);
  if (!wanted.length) refuse('leak needs at least one --<kind> <string>');
  if (!drafts.length) refuse('leak needs at least one draft');
  return { wanted, drafts };
}

function leak(wanted, drafts) {
  const patterns = [...KINDS, 'assistant']
    .map((kind) => ({ kind, strings: kind === 'assistant' ? ASSISTANT : wanted.filter((w) => w.kind === kind).flatMap((w) => spellings(kind, w.value)) }))
    .filter(({ strings }) => strings.length)
    .map(({ kind, strings }) => {
      const longestFirst = [...new Set(strings)].sort((a, b) => b.length - a.length);
      const edge = kind === 'assistant' ? 'A-Za-z' : 'A-Za-z0-9_';
      return { kind, re: new RegExp(`(?<![${edge}])(?:${longestFirst.map(escape).join('|')})(?![${edge}])`, 'gi') };
    });
  // Every draft is read before any is searched, so one run names each that cannot be read.
  const unread = [];
  const texts = drafts.map((draft) => {
    try {
      return readText(draft, 'the draft');
    } catch (e) {
      if (!(e instanceof Refusal)) throw e;
      unread.push(...e.lines);
      return '';
    }
  });
  if (unread.length) throw new Refusal(unread);
  return drafts.flatMap((draft, n) => {
    const hits = lf(texts[n]).split('\n').flatMap((line, i) => patterns.flatMap(({ kind, re }) => (
      [...line.matchAll(re)].map((m) => ({ kind, text: `  ${kind} line ${i + 1}: ${m[0]}` }))
    )));
    if (!hits.length) return [`clean ${draft}`];
    const kinds = patterns.map((p) => p.kind).filter((k) => hits.some((h) => h.kind === k));
    return [`leak ${draft} ${kinds.join(',')}`, ...hits.map((h) => h.text)];
  });
}

// Returns { lines, code }. A refusal throws.
function main(argv) {
  const [verb, ...rest] = argv;
  if (verb === 'compare') {
    if (rest.length !== 2) refuse(USAGE);
    const drafts = readDrafts(rest[0]);
    return { lines: compare(drafts, parseThreads(readText(rest[1], 'the threads file'))), code: 0 };
  }
  if (verb === 'leak') {
    const { wanted, drafts } = parseLeak(rest);
    const lines = leak(wanted, drafts);
    return { lines, code: lines.some((l) => l.startsWith('leak ')) ? 1 : 0 };
  }
  return refuse(USAGE);
}

// Node resolves the entry point through symlinks, so compare with the resolved path.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const { lines, code } = main(process.argv.slice(2));
    process.stdout.write(`${lines.join('\n')}\n`);
    process.exitCode = code;
  } catch (e) {
    const reasons = e instanceof Refusal ? e.lines : [`unexpected error: ${e?.message ?? e}`];
    process.stdout.write(reasons.map((reason) => `posts: ${reason}\n`).join(''));
    process.exitCode = 1;
  }
}
