// The push read of the outbound check: whether a command holds a push, and whether it is one git call that the shell runs as typed.
// A command that holds more can make a commit no check before it reads, and one the shell builds is not the text that runs.
// The list's lines and the search of a text for them are here too. A module of outbound.mjs, which is at its budget.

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

// The call of a command that is one plain git call: its subcommand, '' where it has none, the words after it, each as the
// shell gives it, and at, the folders it names in their order, the one of cd first. One cd to a folder and && may come first, and
// 2>&1 may end the command. Else null: for a second command, a pipe, any other redirect, a substitution or a variable, a comment,
// a continued line, a quote left open, a program that is not git or git.exe by that name alone, and an option of git itself other
// than -C and those above. With ps the command is read as PowerShell reads it, its curly quotes as plain ones.
export function plain(command, ps) {
  const text = (ps ? command.replace(/[\u2018-\u201b]/g, "'").replace(/[\u201c-\u201e]/g, '"') : command).trim().replace(/\s2>&1$/, '').trimEnd();
  const stop = ps ? PS : BASH;
  let words = [], word = null, quote = null, led = null;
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
    else word = (word ?? '') + c;
  }
  if (quote !== null) return null;
  if (word !== null) words.push(word);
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
