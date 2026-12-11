// Each document states its word cap in its first five lines and stays within it: a cap on the whole file, or on each
// decision numbered above the last one written before the cap. The figures are here, so a document's line cannot
// raise its own cap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const CAPS = [
  { file: 'README.md', words: 2400 },
  { file: 'docs/architecture.md', words: 13000 },
  { file: 'docs/acceptance.md', words: 39000 },
  { file: 'docs/history.md', words: 1500 },
  { file: 'docs/decisions.md', words: 600, above: 29 },
];
const read = (path) => readFileSync(new URL(path, ROOT), 'utf8').replace(/\r/g, '');
// Words are counted as wc -w counts them: runs of characters between whitespace.
const count = (text) => text.split(/\s+/).filter(Boolean).length;

export function capFailures({ file, words: cap, above }, text) {
  const out = [];
  const lines = text.split('\n');
  const stated = `${above === undefined ? '' : `numbered above ${above} runs to `}at most ${cap.toLocaleString('en-US')} words`;
  if (!lines.slice(0, 5).join('\n').includes(stated)) out.push(`${file}: its first five lines do not say "${stated}"`);
  if (above === undefined) {
    const words = count(text);
    if (words > cap) out.push(`${file}: ${words} words, over its cap of ${cap}`);
    return out;
  }
  // An entry runs to the next line that starts at the margin, so an indented list or table under it counts.
  let entry = null;
  const close = () => {
    if (entry && entry.words > cap) out.push(`${file}:${entry.n}: entry ${entry.id} of ${entry.words} words, over its cap of ${cap}`);
    entry = null;
  };
  lines.forEach((line, i) => {
    const m = /^(\d+)\. /.exec(line);
    if (m) {
      close();
      if (Number(m[1]) > above) entry = { n: i + 1, id: m[1], words: 0 };
    } else if (/^\S/.test(line)) close();
    if (entry) entry.words += count(line);
  });
  close();
  return out;
}

const words = (n) => Array.from({ length: n }, () => 'word').join(' ');

test('a made-up file over its cap fails, one at its cap passes, and one that states another figure fails', () => {
  const cap = { file: 'made-up.md', words: 1000 };
  const head = '# Title\n\nIt runs to at most 1,000 words.\n\n';
  assert.deepEqual(capFailures(cap, head + words(992)), ['made-up.md: 1001 words, over its cap of 1000']);
  assert.deepEqual(capFailures(cap, head + words(991)), []);
  assert.deepEqual(capFailures(cap, '# Title\n\nIt runs to at most 2,000 words.\n'), ['made-up.md: its first five lines do not say "at most 1,000 words"']);
});

test('a made-up decision above the figure fails past its cap, one at its cap passes, and one at the figure is not checked', () => {
  const cap = { file: 'made-up.md', words: 600, above: 29 };
  const head = '# Decisions\n\nA decision numbered above 29 runs to at most 600 words.\n\n';
  assert.deepEqual(capFailures(cap, head + `29. ${words(900)}\n30. ${words(599)}\n31. ${words(600)}\n32. ${words(300)}\n\n    ${words(300)}\n## Open\n\n${words(700)}\n`), ['made-up.md:7: entry 31 of 601 words, over its cap of 600', 'made-up.md:8: entry 32 of 601 words, over its cap of 600']);
  assert.deepEqual(capFailures(cap, '# Decisions\n\n30. ' + words(10)), ['made-up.md: its first five lines do not say "numbered above 29 runs to at most 600 words"']);
});

test('each document states its cap and is within it', () => {
  assert.deepEqual(CAPS.flatMap((cap) => capFailures(cap, read(cap.file))), []);
});
