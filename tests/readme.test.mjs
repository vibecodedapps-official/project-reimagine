// The root README and the README of rules hold no paragraph, list item or table row, outside a code fence, of more than 120 words.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);
const CAP = 120;

// The lines outside code fences, each with its line number.
function outsideFences(text) {
  const out = [];
  let inside = false;
  text.split('\n').forEach((line, i) => {
    if (/^\s*```/.test(line)) inside = !inside;
    else if (!inside) out.push({ n: i + 1, line });
  });
  return out;
}

// A block ends at a blank line, at a line that starts a list item or a table row, or where a code fence left a gap.
export function blockFailures(path, text) {
  const out = [];
  let start = 0;
  let last = 0;
  let words = 0;
  const end = () => {
    if (words > CAP) out.push(`${path}:${start}: a paragraph, list item or table row of ${words} words, over the ${CAP}-word cap`);
    words = 0;
  };
  for (const { n, line } of outsideFences(text.replace(/\r/g, ''))) {
    if (n !== last + 1 || /^\s*([-*|]|\d+\.)(\s|$)/.test(line)) end();
    if (words === 0) start = n;
    words += line.split(/\s+/).filter(Boolean).length;
    if (!line.trim()) end();
    last = n;
  }
  end();
  return out;
}

const words = (n) => Array.from({ length: n }, () => 'word').join(' ');

test('a made-up paragraph of 121 words fails at its line, and one of 120 words passes', () => {
  assert.deepEqual(blockFailures('made-up.md', `# Title\n\n${words(121)}\n`), ['made-up.md:3: a paragraph, list item or table row of 121 words, over the 120-word cap']);
  assert.deepEqual(blockFailures('made-up.md', `# Title\n\n${words(120)}\n`), []);
});

test('a list item, a table row and a code fence each end a block', () => {
  const text = `${words(70)}\n- ${words(70)}\n| ${words(70)} |\n\n${words(70)}\n\`\`\`\n${words(200)}\n\`\`\`\n${words(70)}\n`;
  assert.deepEqual(blockFailures('made-up.md', text), []);
});

test('no paragraph, list item or table row of README.md runs past 120 words', () => {
  assert.deepEqual(blockFailures('README.md', readFileSync(new URL('README.md', ROOT), 'utf8')), []);
});

test('no paragraph, list item or table row of plugins/rules/README.md runs past 120 words', () => {
  assert.deepEqual(blockFailures('plugins/rules/README.md', readFileSync(new URL('plugins/rules/README.md', ROOT), 'utf8')), []);
});
