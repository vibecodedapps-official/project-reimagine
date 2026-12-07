#!/usr/bin/env node
// The outbound check, a PreToolUse hook: denies a commit, a push or a forge post whose text holds a string listed in rules-outbound.txt in $CLAUDE_CONFIG_DIR, else ~/.claude. Usage: node
// outbound.mjs, with the hook's input on stdin. With no list file it does nothing; a command it cannot read to its end is denied.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';
import { EDGE, finder, parseList, plain, pushing, sends, word } from './chain.mjs';
import { configDir } from './rules.mjs';

export { parseList };
const LIST_FILE = 'rules-outbound.txt';
export const listPath = (env, home) => join(configDir(env, home), LIST_FILE);

const has = (text, w) => word(w).test(text);

// A list saved as UTF-16, as a redirect in Windows PowerShell saves it, is read as such.
function decode(buf) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.toString('utf16le');
  if (buf[0] === 0xfe && buf[1] === 0xff) return Buffer.from(buf.subarray(0, buf.length & ~1)).swap16().toString('utf16le');
  return buf.toString('utf8');
}

// A phrase is compared in lower case with its backslashes turned, so one spelling of a script's path is enough.
const flat = (s) => s.toLowerCase().replaceAll('\\', '/');

const VALUE = String.raw`((?:"[^"]*"|'[^']*'|[^\s"';|&)])+)`;
const unquote = (v, ps = false) => v.replace(ps ? /"([^"]*)"|'((?:[^']|'')*)'/g : /"([^"]*)"|'([^']*)'/g, (_, a, b) => a ?? (ps ? b.replaceAll("''", "'") : b));
const all = (command, source, flags = 'dg') => [...command.matchAll(new RegExp(source, flags))];
const fileOption = (name, value) => /file/i.test(name.replace(/profile/gi, '')) && !/names?$/i.test(name) && !/^(?:out|output|log)[-_]?file/i.test(name)
  && !(/^file$/i.test(name) && /\.ps1$/i.test(value));

// The files a command names: after a message or body option, after any option whose name holds file when own is true, as @<file>, after cat, Get-Content, gc, type or a .NET ReadAllText, ReadAllLines or ReadLines call, and after a < redirect. loud: its loss warns. With ps a doubled quote in a single-quoted path is also read as one, as PowerShell reads it, that path staying in the searched command.
function namedFiles(command, own = false, ps = false) {
  const out = [];
  const add = (m, loud, mention = false, g = 1) => { const v = unquote(m[g]), p = ps && unquote(m[g], true), twice = p && p !== v; if (v && v !== '-') out.push({ file: v, loud: loud && !twice, mention, span: m.indices[g] }); if (twice) out.push({ file: p, loud, mention: true, span: m.indices[g] }); };
  // A value with = is a file after the four long options; after -F it may be a field, so it is read where a file of that name is there, with no warning, and stays in the searched command. -F counts after one to three lower-case letters too, as -qF, where git takes an = after it as part of the file's name.
  for (const m of all(command, String.raw`(?<=^|\s)(-F|--file|--body-file|--notes-file|--input)(?:=|\s+)${VALUE}`)) { const eq = unquote(m[2]).includes('='); add(m, m[1] !== '-F' || !eq, eq, 2); }
  for (const [i, source] of [String.raw`(?<=^|\s)-F(?=[^\s=-])${VALUE}`, String.raw`(?<=^|\s)-[a-z]{1,3}F(?:\s+|(?=[^\s-]))${VALUE}`].entries()) for (const m of all(command, source)) add(m, false, i > 0 || unquote(m[1]).includes('=')); // two searches, so a cluster that ends a quoted text takes no -F<file> after it from the first; the word after a cluster may be text joined to -m, so it stays in the searched command
  // A posting script's own option, as --file-path or -DescriptionFile:<file>, read only where the command holds a post: phrase.
  if (own) for (const m of all(command, String.raw`(?<=^|\s)--?([A-Za-z][\w-]*)(?:=|:\s*|\s+)(?!-)${VALUE}`)) if (!/^--(?:file|body-file|notes-file)(?:=|\s)/.test(m[0]) && fileOption(m[1], unquote(m[2]))) add(m, false, false, 2);
  // An @<file> may be the text itself, a mention or a raw field, so its path is never left out of the search. Options before a path are passed over, one with its value included: cat -- x, Get-Content -Encoding utf8 x.
  for (const m of all(command, String.raw`(?<=^|[\s=])@([^\s"'@{(;|&)]+)`)) add(m, false, true);
  for (const [i, source] of [String.raw`(?<![${EDGE}])(?:cat|Get-Content|gc|type)\s+(?:(?:--|-\w+(?:\s+(?!-)[^\s"';|&)]+)?)\s+)*(?!-)${VALUE}`, String.raw`\[(?:System\.)?IO\.File\]::Read(?:AllText|AllLines|Lines)\(\s*("[^"]*"|'(?:[^']|'')*'|[^\s"',;|&)]+)`].entries()) for (const m of all(command, source, 'dgi')) add(m, false, i > 0); // a .NET call may stand as text, so its path stays in the searched command
  for (const m of all(command, String.raw`(?<![<\w])<(?!<)\s*${VALUE}`)) add(m, false);
  return out;
}

// The directories a command names after cd, pushd, Set-Location, Push-Location or -C. A -C is loose unless it is an
// option of git itself, since grep -C 3 and make -C build name no folder to push from. A -c value starts at a character that is no space and is matched whole in a lookahead, quoted parts and bare characters while they pair and then the rest of the word, so it is never tried another way.
const GIT_C = new RegExp(String.raw`(?<![${EDGE}])git(?:\.exe)?["']?(?:\s+(?:-c\s+(?=\S)(?=(?<v>(?:"[^"]*"|'[^']*'|[^\s"'])*\S*))\k<v>|-[^\sC]\S*))*\s+$`, 'i');
export function namedDirs(command) {
  const dir = (m) => ({ dir: unquote(m[1]), span: m.indices[1] });
  return [...all(command, String.raw`(?<![${EDGE}])(?:cd|pushd|Set-Location|Push-Location)\s+(?:-(?:Literal)?Path\s+)?${VALUE}`, 'dgi').map(dir),
    ...all(command, String.raw`(?<=^|\s)-C\s+${VALUE}`).map((m) => ({ ...dir(m), loose: !GIT_C.test(command.slice(0, m.index)) }))];
}

// A text with each span replaced by a space; a span that reaches into one already taken is skipped.
const without = (text, spans) => {
  let from = Infinity;
  return [...spans].sort((a, b) => b[0] - a[0]).reduce((t, [i, j]) => (j > from ? t : (from = i, `${t.slice(0, i)} ${t.slice(j)}`)), text);
};

const isDir = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } };

// A git call or a search that had no time left, a git call stopped when its time ran out, or, with unstarted, one the system could not start; folder says git starts outside its folder, so the folder could not be entered.
class Late extends Error {}

function git(dir, args, left = () => Infinity) {
  const start = (cwd, a) => { const ms = left(); if (ms <= 0) throw new Late(); return spawnSync('git', a, { cwd, encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true, timeout: ms < Infinity ? Math.ceil(ms) : undefined }); };
  const r = start(dir, args);
  if (r.error && r.error.code !== 'ENOBUFS') throw Object.assign(new Late(), r.error.code === 'ETIMEDOUT' ? {} : { unstarted: r.error.code || 'error', folder: !start(undefined, ['--version']).error });
  if (r.error || r.status !== 0) throw new Error(`git ${args[0]} exited ${r.status}`);
  return r.stdout;
}
const or = (call, other) => { try { return call(); } catch (e) { if (e instanceof Late) throw e; return other(); } }; // other's answer where the call fails with time left

// The texts of the commits a push from dir could send: those HEAD, a local branch or a tag the push names reaches and no remote-tracking ref holds; with diff, their added lines and file names too, lost naming what could not be read, the diff or a binary file.
// sent holds the words of the push, the whole command where it is no plain call, and gives the tag patterns and, for a plain call, the source of each refspec that names a commit by a ref, an id or a pattern as one more tip; with every, or past 64 words or 4,000 characters of them, every tag is read, and past those or with --mirror every ref. A merge is read as a combined diff, and a diff git gives as binary is lost. One git call; a call with no time left, or that could not be started, throws Late.
function leaving(dir, command, diff, left, sent = null, every = false) {
  const del = (t) => t === '--delete' || /^-[46fquv]*d[46fquv]*$/.test(t);
  const part = (pick) => (sent ?? '').split('\n').flatMap((line) => { const words = line.split(/[\s"'`,]+/); return words.some(del) ? [] : pick(words); }); // the words of each line that deletes nothing
  const names = [...new Set(part((ws) => ws.filter((t) => !/^\+?:/.test(t)).flatMap((t) => t.replace(/^\+/, '').split(':'))))].filter((t) => t && t.length < 256 && !t.startsWith('-') && !/[\0-\x1f\x7f]/.test(t));
  const many = names.length > 64 || names.join('').length > 4000, tags = every || many || new RegExp(String.raw`(?<=^|\s)--(?:tags|follow-tags|mirror)(?![${EDGE}])`).test(command) ? ['--tags'] : [...new Set(names.flatMap((t) => [t, t.replace(/^(?:refs\/)?tags\//, '')]))].filter(Boolean).map((t) => `--tags=${/[*?[]/.test(t) ? t : t.at(-1) > '\x7f' ? `${t}*` : `${t.slice(0, -1)}[\\${t.at(-1)}]`}`);
  const tips = new RegExp(String.raw`(?<=^|\s)--mirror(?![${EDGE}])`).test(command) || (many && !every) ? ['--all'] : every ? [] : part((ws) => ws.filter((t) => !t.startsWith('-')).map((t) => t.replace(/^\+/, '').split(':')[0])).filter((t) => t.length < 256 && /^(?!.*\.\.)[A-Za-z0-9_*][\w./*-]*(?:[~^]\d*)*$/.test(t)).map((t) => (t.includes('*') ? `--glob=${t}` : t));
  const id = randomBytes(8).toString('hex');
  const args = (patch, tip = ['HEAD']) => ['--no-replace-objects', '-c', 'core.quotepath=off', 'log', '--no-color', '--no-show-signature', ...(patch ? ['--no-ext-diff', '--no-textconv', '-p', '--cc', '-U0'] : []),
    `--format=%x1e${id}m%h%x1f%B%x1e${id}p`, ...tip, '--branches', ...tags, '--ignore-missing', ...tips, '--not', '--remotes', '--'];
  // On a branch with no commit yet HEAD names none, and only there the other branches are read without it.
  const log = (patch) => or(() => git(dir, args(patch), left), () => { git(dir, ['symbolic-ref', '-q', 'HEAD'], left); if (or(() => git(dir, ['rev-parse', '-q', '--verify', 'HEAD'], left), () => '')) throw new Error('git log failed'); return git(dir, args(patch, []), left); });
  let out, lost = false;
  try { out = log(diff); } catch (e) { if (!diff || e instanceof Late) throw e; out = log(false); lost = 'diff'; }
  const texts = [], added = [];
  let commit = '', head = '';
  for (const piece of out.split(`\x1e${id}`).slice(1)) {
    if (piece[0] === 'm') {
      const i = piece.indexOf('\x1f');
      commit = piece.slice(1, i);
      texts.push({ where: `commit ${commit}`, text: piece.slice(i + 1) });
      continue;
    }
    let hunk = false, gone = false;
    const names = [], lines = piece.split('\n').flatMap((l) => {
      if (/^diff --(?:git|cc) /.test(l)) [hunk, gone, head] = [false, false, l.slice(l.indexOf(' ', 7) + 1)];
      else if (l.startsWith('@@')) hunk = /^@+/.exec(l)[0].length - 1; else if (!hunk && l.startsWith('deleted file mode ')) gone = true; else if (!hunk && l.startsWith('Binary files ') && !gone) lost ||= 'binary'; // hunk: the number of parents, one + for each on a line all of them lack
      // The header of a new file gives its name twice, each after a prefix; a rename gives the new name by itself.
      else if (!hunk && /^(new file mode|rename to|copy to) /.test(l)) names.push(l.startsWith('new') ? head : l.slice(l.indexOf(' to ') + 4));
      else return hunk > 0 && l.startsWith('+'.repeat(hunk)) ? [l.slice(hunk)] : [];
      return [];
    });
    if (names.length) added.push({ where: `the names of the files commit ${commit} adds`, text: names.join('\n') });
    if (lines.length) added.push({ where: `the added lines of commit ${commit}`, text: lines.join('\n') });
  }
  return { texts: [...texts, ...added], lost };
}

const strings = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);
const deny = (reason) => JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason } });
const warn = (text) => JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext: text } });

const TEXT = ['commit', 'commit-tree', 'merge', 'tag'], FORGE = ['gh', 'az', 'glab'];
const CONTINUED = /(?:[\\`]|\([ \t]*)\r?\n/g;
const firstText = (s) => TEXT.map((w) => [w, word(w).exec(s)?.index ?? Infinity]).reduce((a, b) => (b[1] < a[1] ? b : a), ['', Infinity])[0];
// What makes a command a forge post, as the denial names it, or null. git and a subcommand count where one line holds both, a line continued with a backslash, a backtick or an open parenthesis at its end being one,
// so a text that names git and holds the word on another line is no post; beside a $ or the word xargs they count anywhere in the command, since a variable or the input of xargs may hold either. The denial names
// the subcommand word that comes first after git, else the first.
function postWord(command, list) {
  const lines = command.includes('$') || has(command, 'xargs') ? [command] : command.replace(CONTINUED, ' ').split('\n');
  const sub = lines.map((l) => { const g = word('git').exec(l); return g && (firstText(l.slice(g.index + 3)) || firstText(l)); }).find(Boolean);
  if (sub) return `"git" and "${sub}"`;
  const forge = FORGE.find((w) => has(command, w));
  if (forge) return `"${forge}"`;
  const flatCommand = flat(command), phrase = list.post.find((p) => flatCommand.includes(flat(p)));
  return phrase === undefined ? null : `the post: phrase "${phrase}"`;
}

// The output lines for one hook input: a deny on the first hit, else one warning that names what could not be read. The git calls of one input and the search of what they return share limit
// milliseconds, kept under the timeout of the hook's entry, since a hook the host stops lets the call go ahead: a push whose commits were not read in that time, or from a folder not found,
// is denied.
export function check(input, list, path, { home, platform, tmp = tmpdir(), env = process.env, limit = 45000, now = Date.now }) {
  const until = now() + limit, left = () => until - now();
  let find = finder(list), near = null;
  const tool = String(input?.tool_name ?? ''), ti = input?.tool_input ?? {};
  const hit = (texts, time) => {
    for (const { where, text } of texts) {
      if (time && time() <= 0) throw new Late();
      const s = find(text);
      if (s !== null) return [deny(`rules: "${s}", listed in ${path}, is in ${where}${near?.(text) === null ? '; its allow in line holds only for one plain git commit or push in plain characters, so send that as a command of its own, with its message in a file' : ''}`)];
    }
    return null;
  };
  if (tool.startsWith('mcp__')) return hit([{ where: 'the tool input', text: strings(ti).join('\n') }]) ?? [];
  if ((tool !== 'Bash' && tool !== 'PowerShell') || typeof ti.command !== 'string') return [];
  const command = ti.command, cwd = resolve(typeof input.cwd === 'string' && isDir(input.cwd) ? input.cwd : process.cwd());
  // A variable in a path is read from the hook's environment, $NAME and ${NAME} for Bash, $env:NAME and ${env:NAME} for PowerShell, with the shell's own HOME the home folder, for Bash the
  // HOME of the environment when set, and its own PWD the folder the path is looked for in; one that is not set stays as written.
  const vars = tool === 'Bash' ? /\$(?:\{\w+\}|\w+)/g : /\$(?:\{env:\w+\}|env:\w+|\{(?:HOME|PWD)\}|(?:HOME|PWD)(?!\w))/gi;
  const value = (name) => { const key = tool === 'PowerShell' ? name.toUpperCase() : name; return key === 'HOME' ? (tool === 'Bash' ? env.HOME ?? home : home) : key === 'PWD' ? '.' : env[name]; };
  // The Bash tool on Windows names paths in the MSYS form: /c/... for a drive and /tmp for the temp folder.
  const local = (written, base = cwd) => {
    const p = written.replace(vars, (all) => {
      const name = all.replace(/^\$\{?|\}$/g, '');
      return (/^env:/i.test(name) ? env[name.slice(4)] : value(name)) ?? all;
    });
    if (p === '~' || /^~[\\/]/.test(p)) return join(value('HOME'), p.slice(2));
    if (platform === 'win32' && tool === 'Bash') {
      if (p === '/tmp' || p.startsWith('/tmp/')) return join(tmp, p.slice(5));
      const m = /^\/([A-Za-z])(\/.*|)$/.exec(p);
      if (m) return resolve(`${m[1].toUpperCase()}:${m[2] || '/'}`);
    }
    return resolve(base, p);
  };
  const why = postWord(command, list), posts = why !== null, call = pushing(command, tool === 'PowerShell');
  const pushes = sends(call);
  const flatCommand = flat(command), own = list.post.some((p) => flatCommand.includes(flat(p)));
  if (!posts && !pushes) return [];
  // Whether a place in the command is outside a quoted string and on its first line, read with the tool's escape
  // character: after a line break or inside a string, a path, cd and -C may be a message's words.
  const esc = tool === 'Bash' ? '\\' : '`';
  const bare = (i) => {
    let quote = null;
    for (let k = 0; k < i; k += 1) {
      const c = command[k];
      if (c === '\n') return false;
      if (c === esc && quote !== "'") k += 1;
      else if (quote === null ? c === '"' || c === "'" : c === quote) quote = quote === null ? c : null;
    }
    return quote === null;
  };
  // A path the hook resolved stays on the machine, so it is left out of the search where it stands outside a string and on the first line, with no dollar sign, backtick or typographic quote
  // before it, which bare() does not read: a scratch folder may hold a listed name.
  const typed = ([i]) => bare(i) && !/[$`\u2018\u2019\u201C\u201D]/.test(command.slice(0, i));
  // A folder is looked for in the call's folder and in each folder named before it, as cd a && cd b names a/b. One
  // not found is named as typed, unless it is a loose -C or starts with -, an option or cd -, not a folder.
  const dirs = [], missing = [];
  for (const d of namedDirs(command).sort((a, b) => a.span[0] - b.span[0])) {
    const found = [...new Set([cwd, ...dirs.map((x) => x.dir)].map((base) => local(d.dir, base)))].filter(isDir);
    dirs.push(...found.map((dir) => ({ ...d, dir })));
    if (!found.length && bare(d.span[0]) && !d.dir.startsWith('-') && !d.loose) missing.push(d.dir);
  }
  // A phrase of an "allow in" line is allowed for one plain git commit or push, as chain.mjs reads it, made in the line's folder or under it: the last folder the call names, else the call's own, each
  // an existing folder with its links followed, on Windows in any letter case. A named folder is written whole, from the drive or the root, with no .., $ or pattern character, since the shell or a
  // cd before it can take any other spelling elsewhere. The command is in plain characters, tame below: a shell splits or rewrites the others in ways plain() does not read. Nothing is freed for a
  // push that names a program for the remote's end, in any short form of the option, for a command with a post: phrase, or with a git folder or setting in the hook's environment.
  const at = (p) => { try { const r = realpathSync.native(p); return (platform === 'win32' ? flat(r) : r).replace(/[\\/]+$/, ''); } catch { return null; } };
  const lines = (dir) => list.scoped.filter((s) => {
    const top = /^~(?=$|[\\/])/.test(s.dir) ? join(home, s.dir.slice(1)) : s.dir, a = at(dir), t = isAbsolute(top) ? at(top) : null;
    return a !== null && t !== null && `${a}/`.startsWith(`${t}/`);
  }).map((s) => s.phrase);
  const whole = (d) => (platform === 'win32' ? /^[a-z]:[\\/]/i.test(d) || (tool === 'Bash' && /^\/[a-z]\//i.test(d)) : d.startsWith('/')) && !/[$*?[\]]|(?:^|[\\/])\.\.(?:[\\/]|$)/.test(d);
  const one = plain(command, tool === 'PowerShell'), safe = !own && !Object.keys(env).some((k) => /^GIT_(?:DIR|WORK_TREE|COMMON_DIR|OBJECT_DIRECTORY|CONFIG_COUNT|CONFIG_PARAMETERS)$/i.test(k) && env[k]);
  const tame = one !== null && /^[\t\n\r\x20-\x7e]*$/.test(command) && !/[\x60%{}]/.test(command) && ![...one.args, ...one.at].some((a) => a.includes('"'));
  const free = !safe ? [] : one === null ? ((pushes || has(command, 'commit')) && !FORGE.some((w) => has(command, w)) ? lines(cwd) : [])
    : (one.sub === 'commit' || (one.sub === 'push' && !one.args.some((a) => /^--(?:rece|e)/.test(a)))) && one.at.every(whole) ? lines(one.at.length ? local(one.at.at(-1)) : cwd) : [];
  // near: the search a freed call would get, so a denial of any other command with a commit or a push that the folder's line would free can say which form the line holds for.
  if (free.length && tame) find = finder(list, free); else if (free.length) near = finder(list, free);
  const texts = [], notes = [], kept = dirs.map((d) => d.span).filter(typed);
  if (posts) {
    const seen = new Set(), got = new Set(), lost = [];
    for (const { file, loud, mention, span } of namedFiles(command, own, tool === 'PowerShell')) {
      let read = false;
      for (const full of new Set([cwd, ...dirs.map((d) => d.dir)].map((base) => local(file, base)))) {
        let both;
        try { const buf = readFileSync(full), text = decode(buf); both = buf[0] >= 0xfe && buf[1] >= 0xfe && buf[0] !== buf[1] ? [text, buf.toString('utf8')] : [text]; } catch { continue; } // a file that starts as UTF-16 is searched as UTF-8 too, each reading a text of its own
        read = true;
        if (!seen.has(full)) for (const text of both) texts.push({ where: `the file ${full}`, text });
        seen.add(full);
      }
      if (read) got.add(span);
      if (read && !mention && typed(span)) kept.push(span);
      if (!read && loud) lost.push({ file, span });
    }
    for (const { file, span } of lost) if (!got.has(span)) notes.push(local(file)); // two readings of one span warn only when neither was read
    // The script node runs and a path given to a git -c key stay on the machine too, where they exist.
    const there = (v) => [cwd, ...dirs.map((d) => d.dir)].some((base) => { try { return !!statSync(local(v, base)); } catch { return false; } });
    for (const m of all(command, String.raw`(?:(?<![${EDGE}])node(?:\.exe)?\s+|(?<=(?<![${EDGE}])git(?:\.exe)?\s+(?:-[Cc]\s+\S+\s+)*)-c\s+[\w.-]+=)${VALUE}`, 'dgi')) if (/[\\/]/.test(m[1]) && typed(m.indices[1]) && there(unquote(m[1]))) kept.push(m.indices[1]);
    // Searched again with a joined short option such as -mtext split, so the option's letter does not hide a word.
    const sent = without(command, kept);
    texts.unshift({ where: `the command, which holds ${why} and so is read as a post`, text: [sent, ...[1, 2, 3, 4].map((k) => sent.replace(new RegExp(String.raw`(?<=^|\s)-(${k > 1 ? '[a-z]' : '[A-Za-z]'}{${k}})(?=[^\s=-])`, 'g'), '-$1 '))].join('\n') });
  }
  const first = hit(texts);
  if (first) return first;
  if (pushes) {
    const sent = call === null ? without(command, kept) : call.sub === 'push' ? call.args.join(' ') : null, mine = sent !== null && hit([{ where: call === null ? 'the command, which may hold a push' : 'the words of the push', text: sent }]); if (mine) return mine;
    // A folder spelled two ways is read once.
    const real = (p) => { try { return realpathSync.native(p); } catch { return p; } }, read = new Set();
    for (const dir of [cwd, ...dirs.map((d) => d.dir)]) {
      if (read.has(real(dir))) continue;
      read.add(real(dir));
      let out, found;
      try { out = leaving(dir, command, list.diff, left, sent, call === null); found = hit([...(sent === null ? [] : [{ where: `the name of the branch ${dir} is on`, text: or(() => git(dir, ['symbolic-ref', '-q', '--short', 'HEAD'], left), () => '') }]), ...out.texts], left); } catch (e) {
        if (e instanceof Late) return [deny(e.folder ? `rules: the folder ${dir} could not be entered (${e.unstarted}), so the commits a push from it would send were not read and the command was not checked against ${path}; run it again once the hook's process can enter that folder` : e.unstarted ? `rules: git could not be started (${e.unstarted}), so the commits a push from ${dir} would send were not read and the command was not checked against ${path}; run it again once the hook's process can start git` : `rules: the commits a push from ${dir} would send could not be read in ${limit / 1000} seconds, so the push was not checked against ${path}; run it again`)];
        if (or(() => git(dir, ['rev-parse', '--git-dir'], left), () => '')) return [deny(`rules: the commits a push from ${dir} would send could not be read, since git log failed there, so the command was not checked against ${path}; run git log in that folder to see why`)];
        continue; // A folder that is no repository sends nothing.
      }
      if (found) return found;
      if (out.lost) notes.push(out.lost === 'binary' ? `a binary file in the commits in ${dir}` : `the diff of the commits in ${dir}`);
    }
    if (list.diff && call === null) return [deny(`rules: the command holds the words git and push and is not one plain git call, so a commit it makes could not be read before it runs and it was not checked against ${path}; send the push as a command of its own`)];
    if (missing.length) return [deny(`rules: the folder ${missing[0]}, which the command names, was not found, so a push from it was not checked against ${path}; name it by a path that exists when the command is typed`)];
  }
  return notes.length ? [warn(`rules: ${notes.join(', ')} could not be read, so ${notes.length === 1 ? 'its text was' : 'their texts were'} not checked against ${path}`)] : [];
}

// The read of one input runs under a limit of its own, so the host is answered while it still waits. A command or an MCP input the read did not get through, stopped at the limit or by an error of the script, is denied:
// no search of its text tells whether it pushes or posts, since a quote the shell reads and an expansion that gives nothing can stand inside a program's name. A list that is there and cannot be read checks nothing, so a command that posts or pushes is denied until it can be.
export function main({ env = process.env, home = homedir(), platform = process.platform, stdin = () => readFileSync(0, 'utf8'), limit = 50000 } = {}) {
  const path = listPath(env, home);
  let list, input;
  try { list = parseList(decode(readFileSync(path))); } catch (e) { if (e?.code === 'ENOENT' || e?.code === 'ENOTDIR') return []; }
  try { input = JSON.parse(stdin()); } catch { return []; }
  const typed = input?.tool_input?.command, ps = input?.tool_name === 'PowerShell', call = typeof typed === 'string' ? pushing(typed, ps) : undefined;
  if (!list) return (ps || input?.tool_name === 'Bash') && typeof typed === 'string' && (postWord(typed, { post: [] }) !== null || sends(call)) ? [deny(`rules: ${path} is there and cannot be read, so the command was not checked against it; run it again once the file can be read`)] : [];
  try { return runInNewContext('run()', { run: () => check(input, list, path, { home, platform, env }) }, { timeout: limit }); } catch (e) {
    const late = e?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT' ? ` in ${limit / 1000} seconds` : '', shell = typeof input?.tool_input?.command === 'string';
    return [deny(`rules: the ${shell ? 'command' : 'tool input'} could not be read${late}, so it was not checked against ${path}; send it ${shell ? 'as shorter commands' : 'in smaller calls'}`)];
  }
}

// Node resolves the entry point through symlinks, so compare with the resolved path.
if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  try {
    const lines = main();
    process.stdout.write(lines.length ? `${lines.join('\n')}\n` : '');
  } catch {}
}
