// Sorts the files the source changed between two of its commits by what the port holds, and with --apply takes the copies.
// copy: the port's file is the source's bytes at the old commit, so it takes the new bytes and its sha256 pins move.
// edited: the port's file differs, so the change is written into it by hand. absent: the port has no such file.
// --apply also deletes a copy the source removed, and names each test file that still holds the sha256 of its old bytes.
// Usage: node tools/resync.mjs <source repository> <old commit> <new commit> [--apply]
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOTS = ['plugins', 'tests'];
// A file the port keeps under another path. Its text differs from the source's, so it is always edited.
const MOVED = { 'plugins/rules/output-styles/concise-plain.md': 'plugins/rules/rules/style.md' };

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const blobId = (buf) => createHash('sha1').update(`blob ${buf.length}\0`).update(buf).digest('hex');

function git(repo, args, encoding) {
  const r = spawnSync('git', ['-C', repo, ...args], { encoding, maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed in ${repo}: ${String(r.stderr).trim()}`);
  return r.stdout;
}
// A file of the source at a commit, as bytes.
const show = (source, rev, path) => git(source, ['cat-file', 'blob', `${rev}:${path}`]);
// The port's file as git would store it: line ends as LF, which .gitattributes sets for every text file.
const stored = (path) => { const b = readFileSync(path); return b.includes(0) ? b : Buffer.from(b.toString('latin1').replace(/\r\n/g, '\n'), 'latin1'); };

// The changed paths, each with its diff status and kind and, for a copy, the old and new bytes.
export function classify(source, oldRev, newRev, port) {
  const fields = git(source, ['diff', '--name-status', '--no-renames', '-z', oldRev, newRev, '--', ...ROOTS], 'utf8').split('\0').filter(Boolean);
  const changes = [];
  for (let i = 0; i < fields.length; i += 2) changes.push({ status: fields[i], path: fields[i + 1] });
  return changes.map(({ status, path }) => {
    const at = MOVED[path] ?? path, file = join(port, at);
    if (!existsSync(file)) return { path, at, status, kind: 'absent' };
    const before = status === 'A' ? null : show(source, oldRev, path), after = status === 'D' ? null : show(source, newRev, path);
    if (MOVED[path] || before === null || blobId(stored(file)) !== blobId(before)) return { path, at, status, kind: 'edited' };
    return { path, at, status, kind: 'copy', before, after };
  });
}

// The names a script imports from a sibling module: [[module path, name], ...].
export function imports(text, from) {
  const out = [];
  for (const m of text.matchAll(/^import\s*\{([^}]*)\}\s*from\s*'(\.[^']+)'/gm)) {
    for (const n of m[1].split(',').map((s) => s.trim().split(/\s+as\s+/)[0]).filter(Boolean)) out.push([posix.join(posix.dirname(from), m[2]), n]);
  }
  return out;
}
const exported = (text) => new Set([...text.matchAll(/^export\s+(?:async\s+)?(?:const|let|function\*?|class)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]));

// The names a copied script would import that the port's module does not export, given the files as they will be.
export function missingExports(copies, read) {
  const out = [];
  for (const c of copies) {
    if (!c.at.endsWith('.mjs') || c.after === null) continue;
    for (const [mod, name] of imports(c.after.toString('utf8'), c.at)) {
      const text = read(mod);
      if (text === null || !exported(text).has(name)) out.push(`${c.at} imports ${name} from ${mod}`);
    }
  }
  return out;
}

// Each sha256 of a copy's old bytes that a text holds, replaced by that of its new bytes: the text and the paths moved.
export function movePins(text, copies) {
  const moved = [];
  for (const c of copies) {
    if (c.after === null) continue;
    const a = sha256(c.before), b = sha256(c.after);
    if (a !== b && text.includes(a)) { text = text.replaceAll(a, b); moved.push(c.at); }
  }
  return { text, moved };
}

const walk = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });

export function main(argv, port = fileURLToPath(new URL('..', import.meta.url))) {
  const apply = argv.includes('--apply'), args = argv.filter((a) => a !== '--apply'), [source, oldRev, newRev] = args;
  if (args.length !== 3 || args.some((a) => a.startsWith('-'))) { console.error('usage: node tools/resync.mjs <source repository> <old commit> <new commit> [--apply]'); return 2; }
  const list = classify(source, oldRev, newRev, port), copies = list.filter((e) => e.kind === 'copy');
  const read = (rel) => { const c = copies.find((e) => e.at === rel); if (c) return c.after?.toString('utf8') ?? null; const f = join(port, rel); return existsSync(f) ? readFileSync(f, 'utf8') : null; };
  const missing = missingExports(copies, read);
  for (const kind of ['copy', 'edited', 'absent']) for (const e of list.filter((x) => x.kind === kind)) console.log(`${kind}\t${e.path}${e.at === e.path ? '' : ` (the port's ${e.at})`}${e.status === 'D' ? ' (removed in the source)' : ''}`);
  for (const m of missing) console.log(`missing\t${m}`);
  if (missing.length) { console.error('a copied script imports a name the port does not export; nothing was written'); return 1; }
  if (!apply) return 0;
  for (const c of copies) {
    const file = join(port, c.at);
    if (c.after === null) rmSync(file); else { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, c.after); }
  }
  const pinned = new Set(), removed = copies.filter((c) => c.after === null);
  for (const file of walk(join(port, 'tests')).filter((f) => f.endsWith('.test.mjs'))) {
    const before = readFileSync(file, 'utf8'), { text, moved } = movePins(before, copies);
    if (text !== before) { writeFileSync(file, text); for (const m of moved) pinned.add(m); }
    for (const c of removed) if (before.includes(sha256(c.before))) console.log(`stale pin\t${c.at}\t${relative(port, file).replaceAll('\\', '/')}`);
  }
  for (const c of copies) if (c.after !== null && !pinned.has(c.at)) console.log(`no pin\t${c.at}`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) process.exitCode = main(process.argv.slice(2));
