// The push read of the outbound check: whether a command holds a push, and whether it is one git call that the shell runs as typed.
// A command that holds more can make a commit no check before it reads, and one the shell builds is not the text that runs.
// The calls the check frees, the list's lines and the search of a text for them are here too. A module of outbound.mjs, which is at its budget.

export const EDGE = 'A-Za-z0-9_-';
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const word = (w, edge = EDGE) => new RegExp(`(?<![${edge}])${w}(?![${edge}])`, 'i');

// One string per line; blank lines and # lines are ignored; "allow: <phrase>" exempts a phrase; "allow in <folder>: <phrase>", split
// at its first colon and space, exempts it for a commit or a push made in that folder; "check: diff" reads diffs;
// "post: <phrase>" has a command that holds the phrase read as a forge post.
export function parseList(text) {
  const list = { strings: [], allow: [], scoped: [], post: [], diff: false };
  for (const raw of (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('allow in ')) { const m = /^allow in (.+?): (.+)$/.exec(line); if (m) list.scoped.push({ dir: m[1].trim(), phrase: m[2].trim() }); }
    else if (line.startsWith('allow:')) { if (line.slice(6).trim()) list.allow.push(line.slice(6).trim()); }
    else if (line.startsWith('post:')) { if (line.slice(5).trim()) list.post.push(line.slice(5).trim()); }
    else if (line === 'check: diff') list.diff = true;
    else list.strings.push(line);
  }
  return list;
}

// The first listed string a text holds, case ignored, as a whole word, once the allowed phrases and those of more are taken out; else null.
// The text is searched as typed and again with each typed escape such as `n or \n read as a break.
export function finder(list, more = []) {
  const res = list.strings.map((s) => ({ s, re: word(escape(s), 'A-Za-z0-9_') }));
  const allow = list.allow.length + more.length ? new RegExp([...list.allow, ...more].sort((a, b) => b.length - a.length).map(escape).join('|'), 'gi') : null;
  return (text) => {
    const t = allow ? text.replace(allow, ' ') : text, spaced = t.replace(/`[nrt]|\\[nrt]/g, ' ');
    return res.find((r) => r.re.test(t) || r.re.test(spaced))?.s ?? null;
  };
}

const GIT = new RegExp(String.raw`(?<![.${EDGE}])git(?![\\/${EDGE}])`, 'i'), PUSH = new RegExp(String.raw`(?<![${EDGE}])(?<!(?<![.${EDGE}])git(?:\.exe)?\s+stash\s+)push(?![${EDGE}])`, 'i');
// git's own options a plain call may hold before its subcommand; -C takes the next word as its value.
const OWN = new Set(['--no-pager', '-P', '--no-optional-locks']);
// Outside a quoted text, a character that ends a command, starts another or has the shell build a word; a # and, for the
// PowerShell tool, an @ count only where they start a word.
const BASH = ';&|<>()$`\n\r', PS = BASH + '{}';

// The words of a command that is one call, each as the shell gives it; led, the folder of one cd and && before it; and glob,
// whether a word begins with an unquoted *, ? or [, which the shell may turn into any file name. Null at a character of stop
// outside a quoted text, a substitution or a variable inside double quotes, a comment, a continued line or a quote left open.
function split(text, ps, stop) {
  let words = [], word = null, quote = null, led = null, glob = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i], next = text[i + 1];
    if (quote === "'") {
      if (c !== "'") word += c;
      else if (ps && next === "'") { word += c; i += 1; } else quote = null;
    } else if (quote === '"') {
      if (c === '$' || (c === '`' && !ps)) return null;
      if (c === '"') { if (ps && next === '"') { word += c; i += 1; } else quote = null; }
      else if (ps ? c === '`' : c === '\\' && '"\\$`'.includes(next ?? ' ')) { if (next === undefined) return null; word += next; i += 1; }
      else word += c;
    } else if (c === ' ' || c === '\t') { if (word !== null) words.push(word); word = null; }
    else if (c === "'" || c === '"') { quote = c; word ??= ''; }
    else if (c === '&' && next === '&' && led === null && words.length + (word !== null) === 2 && (ps ? words[0].toLowerCase() : words[0]) === 'cd' && !(word ?? words[1]).startsWith('-')) { led = word ?? words[1]; words = []; word = null; i += 1; }
    else if (stop.includes(c) || (word === null && (c === '#' || (ps && c === '@')))) return null;
    else if (c === '\\' && !ps) { if (next === undefined || next === '\n' || next === '\r') return null; word = (word ?? '') + next; i += 1; }
    else { glob ||= !word && '*?['.includes(c); word = (word ?? '') + c; }
  }
  if (quote !== null) return null;
  if (word !== null) words.push(word);
  return { words, led, glob };
}

// A command without the blanks around it and a last 2>&1.
const trimmed = (command) => command.trim().replace(/\s2>&1$/, '').trimEnd();

// The call of a command that is one plain git call: its subcommand, '' where it has none, the words after it, each as the
// shell gives it, and at, the folders it names in their order, the one of cd first. One cd to a folder and && may come first, and
// 2>&1 may end the command. Else null: for a second command, a pipe, any other redirect, a substitution or a variable, a comment,
// a continued line, a quote left open, a program that is not git or git.exe by that name alone, and an option of git itself other
// than -C and those above. With ps the command is read as PowerShell reads it, its curly quotes as plain ones.
export function plain(command, ps) {
  const text = trimmed(ps ? command.replace(/[\u2018-\u201b]/g, "'").replace(/[\u201c-\u201e]/g, '"') : command);
  const call = split(text, ps, ps ? PS : BASH);
  if (call === null) return null;
  const { words, led } = call;
  if (!/^git(?:\.exe)?$/i.test(words[0] ?? '')) return null;
  const at = led === null ? [] : [led];
  let k = 1;
  while (k < words.length && words[k].startsWith('-')) {
    if (words[k] === '-C' && k + 1 < words.length) { at.push(words[k + 1]); k += 2; }
    else if (OWN.has(words[k])) k += 1;
    else return null;
  }
  return { sub: words[k] ?? '', args: words.slice(k + 1), at };
}

// What a command is to the push check: undefined where it does not hold git and push as words, null where it holds both and is
// no plain call, else its call. For Bash the words are looked for in the command with each backslash and line break pair removed, as
// the shell joins a continued line; git stash push is no push.
export function pushing(command, ps) {
  const text = ps ? command : command.replace(/\\\r?\n/g, '');
  return GIT.test(text) && PUSH.test(text) ? plain(command, ps) : undefined;
}

// Whether a call from pushing() sends commits: any command that holds a push, but a plain git stash call.
export const sends = (call) => call !== undefined && call?.sub !== 'stash';

// Whether the hook's environment moves git's folders or settings.
export const moved = (env) => Object.keys(env).some((k) => /^GIT_(?:DIR|WORK_TREE|COMMON_DIR|OBJECT_DIRECTORY|CONFIG_COUNT|CONFIG_PARAMETERS)$/i.test(k) && env[k]);
// Whether a plain call is written in plain characters, which every shell reads as plain() does.
export const tame = (command, one) => one !== null && /^[\t\n\r\x20-\x7e]*$/.test(command) && !/[\x60%{}]/.test(command) && ![...one.args, ...one.at].some((a) => a.includes('"'));

const READS = new Set(['status', 'log', 'show', 'diff', 'grep', 'blame', 'ls-files', 'rev-parse', 'rev-list', 'cat-file']);
// The options of those subcommands that keep a call read, since each names or starts a program, takes a setting or writes: -c, -O alone or in a cluster, and these long ones, also cut short as git takes them.
// --exec is --exec-path cut short. --help opens a manual viewer, --show-signature starts gpg, --filters runs the filters of the settings, and a remerge diff runs their merge drivers and writes objects. git's own -c, --config-env and --exec-path before the subcommand make no plain call.
const BARRED = ['--config-env', '--exec-path', '--open-files-in-pager', '--ext-diff', '--ext-grep', '--textconv', '--filters', '--output', '--remerge-diff', '--diff-merges', '--show-signature', '--help'];
const barred = (a) => a === '-c' || /^-[^-]*O/.test(a) || (a.length > 2 && a.startsWith('--') && BARRED.some((b) => b.startsWith(a.split('=')[0])));
// A pattern character in an option's name, which the shell may turn into another option.
const GLOB = /^-[^=]*[*?[]/;
// git typed bare, at the start or after the one cd a plain call may hold.
const BARE = /^[ \t]*(?:cd[ \t]+(?:"[^"]*"|'[^']*'|[^\s"'&]+)[ \t]*&&[ \t]*)?git(?:\.exe)?[ \t]/i;
// The search programs freed for each tool, typed bare at the start.
const SEARCH = /^[ \t]*(rg|grep|egrep|fgrep|findstr)(?![^ \t])/, PS_SEARCH = /^[ \t]*(?:select-string|findstr)(?![^ \t])/i;
// The options that free an rg, grep, egrep or fgrep call: flags, short letters with no value; valued, short letters with one; and
// the long names with none and with one. A list of what is allowed, since grep may be another program: ugrep starts some from an option.
const allowed = (flags, valued, long, longValued) => ({ short: new RegExp(`^-(?=.)[${flags}]*(?:[${valued}](.*))?$`), long: new Set(long.split(' ').map((n) => `--${n}`)), valued: new Set(longValued.split(' ').map((n) => `--${n}`)) });
const GREP = allowed('EFGPinrRlLcwxvohHsqIa', 'eABCm',
  'ignore-case line-number recursive dereference-recursive files-with-matches files-without-match count word-regexp line-regexp invert-match only-matching no-filename with-filename no-messages quiet text extended-regexp fixed-strings basic-regexp perl-regexp null',
  'regexp include exclude exclude-dir max-count context after-context before-context color colour');
const RG = allowed('inNlcwxvoHISsFUuPLa', 'egtTABCm',
  'ignore-case smart-case case-sensitive line-number no-line-number files-with-matches files-without-match files count count-matches word-regexp line-regexp invert-match only-matching fixed-strings multiline multiline-dotall hidden no-ignore no-ignore-vcs follow with-filename no-filename heading no-heading no-messages pcre2 text column trim stats json null vimgrep',
  'regexp glob iglob type type-not max-count max-depth context after-context before-context color sort sortr max-columns');
// Whether every option before -- is one of the list. The value of an option may be the next word, unless that starts with -.
function listed(words, list) {
  for (let i = 0; i < words.length && words[i] !== '--'; i += 1) {
    const w = words[i];
    if (!w.startsWith('-') || list.long.has(w) || (w.includes('=') && list.valued.has(w.split('=')[0]))) continue;
    const short = list.short.exec(w);
    if (!list.valued.has(w) && !short) return false;
    if ((list.valued.has(w) || short[1] === '') && words[++i]?.startsWith('-')) return false;
  }
  return true;
}
// A path that names another host, which Windows then contacts, in the spellings known: two slashes or backslashes in a row,
// the \??\ prefix, /proc/ and the word UNC. It is looked for in the command as typed and in each word as the shell joins it.
const FAR = /[\\/]{2}|\\\?\?\\|\/proc\/|\bunc\b/i;
// ugrep on Windows also reads a word that starts with / as options, a long one too, as in /-name or /n-name. A path with a second
// slash before any dash, as in /c/Users, is no option: ugrep refuses it.
const SLASH = /^\/[^/]*(?:-|$)/;
// The same test of a PowerShell search, on its text: a word that begins with an unquoted pattern character.
const PS_GLOB = /(?:^|[\s,:=])[*?[]/;

// Whether a command is one call that only reads, so that it is no commit, push or post: one plain git call for the Bash tool,
// or one search. Its own text starts no other program, names no remote and writes no commit. A control character other than a
// tab keeps every call read: shells drop one or end a word at it where split() does not.
export function reads(command, ps, env) {
  if (/[\x00-\x08\x0a-\x1f\x7f]/.test(command) || FAR.test(command)) return false;
  // PowerShell splits words otherwise than split() does, so no git call of its tool is freed, and a search there holds none of these characters.
  if (ps) return PS_SEARCH.test(command) && /^[\t\x20-\x7e]*$/.test(command) && !/[;&|<>$\x60(){}%]/.test(command) && !PS_GLOB.test(command.replace(/'[^']*'|"[^"]*"/g, 'Q')) && !FAR.test(command.replace(/['"]/g, ''));
  const git = plain(command, false), name = SEARCH.exec(command)?.[1];
  if (git === null && name === undefined) return false;
  const call = split(git ? trimmed(command) : command, false, BASH);
  if (call === null || call.glob || [call.led ?? '', ...call.words].some((w) => FAR.test(w))) return false;
  if (git) return READS.has(git.sub) && tame(command, git) && !moved(env) && BARE.test(command) && !git.args.some((a) => barred(a) || GLOB.test(a));
  const args = call.words.slice(1);
  if (call.led !== null || !tame(command, { args, at: [] })) return false;
  if (name === 'findstr') return true; // none of its options starts a program or writes a file
  return name === 'rg' ? listed(args, RG) : listed(args, GREP) && !args.some((w, i) => SLASH.test(w) && !args.slice(0, i).includes('--'));
}
