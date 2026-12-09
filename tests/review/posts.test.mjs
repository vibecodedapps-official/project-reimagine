// Runs plugins/review/scripts/posts.mjs on drafts and threads files written here, one case per behavior of requirement 379.
// Every case writes into its own temporary directory; expected values are literals.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const script = join(root, 'plugins', 'review', 'scripts', 'posts.mjs');
const USAGE = 'posts: usage: node posts.mjs compare <drafts directory> <threads file> | leak --<kind> <string>... <draft>...';

let base;
let seq = 0;
before(() => { base = mkdtempSync(join(tmpdir(), 'review-posts-')); });
after(() => rmSync(base, { recursive: true, force: true }));

const caseDir = () => {
  const dir = join(base, `case-${++seq}`);
  mkdirSync(join(dir, 'drafts'), { recursive: true });
  return dir;
};

const exec = (args, timeout) => {
  const r = spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', timeout });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
};
const run = (...args) => exec(args);

const shown = (r) => `status ${r.status}\nstdout:\n${r.stdout}\nstderr:\n${r.stderr}`;
const expect = (r, status, lines) => {
  assert.equal(r.status, status, shown(r));
  assert.equal(r.stdout, lines.map((l) => `${l}\n`).join(''), shown(r));
  assert.equal(r.stderr, '', shown(r));
};

const comment = (path, line, body, posted) => `---\nkind: comment\npath: ${path}\nline: ${line}\n${posted ? `posted: ${posted}\n` : ''}---\n\n${body}`;
const summary = (body, posted) => `---\nkind: summary\n${posted ? `posted: ${posted}\n` : ''}---\n\n${body}`;

// Writes the drafts and the threads file of a case and runs compare on them, within the timeout in ms when one is given.
const compareCase = (drafts, threads, timeout) => {
  const dir = caseDir();
  for (const [name, text] of Object.entries(drafts)) writeFileSync(join(dir, 'drafts', name), text);
  writeFileSync(join(dir, 'threads.json'), typeof threads === 'string' ? threads : JSON.stringify({ threads }));
  return exec(['compare', join(dir, 'drafts'), join(dir, 'threads.json')], timeout);
};

const RETRY = 'Retry the read once before failing (blocks)\n\nThe loop gives up on the first timeout.\n\nBasis: run';
const SUMMARY = 'Small points\n\n- a typo in the README';

describe('compare', () => {
  test('R379: posted, missing, differs and twice, one line per draft in name order', () => {
    expect(compareCase({
      '01-retry.md': comment('src/retry.js', 42, RETRY),
      '02-cache.md': comment('src/cache.js', 7, 'Clear the cache on logout (blocks)'),
      '03-names.md': comment('src/names.js', 3, 'Rename the export too', '900'),
      '04-summary.md': summary(SUMMARY),
    }, [
      { id: 'T1', path: 'src/retry.js', line: 42, status: 'open', comments: [{ id: '100', body: RETRY }] },
      { id: 'T2', path: 'src/names.js', line: 3, status: 'open', comments: [{ id: '900', body: 'Rename the export too, and its test' }] },
      { id: 'T3', path: null, line: null, status: 'open', comments: [{ id: '200', body: SUMMARY }] },
      { id: 'T4', status: 'open', comments: [{ id: '201', body: SUMMARY }] },
    ]), 0, [
      'posted 01-retry.md 100',
      'missing 02-cache.md',
      'differs 03-names.md 900',
      'twice 04-summary.md 200,201',
    ]);
  });

  test('R379: a CRLF draft against an LF thread, and trailing white space on either side, are no difference', () => {
    expect(compareCase({
      '01-retry.md': comment('src/retry.js', 42, 'First line  \n\nSecond line\t\n\n\n').replaceAll('\n', '\r\n'),
      '02-summary.md': summary('One\nTwo'),
    }, [
      { id: 'T1', path: 'src/retry.js', line: 42, status: 'open', comments: [{ id: 5, body: 'First line\n\nSecond line\n' }] },
      { id: 'T2', status: 'open', comments: [{ id: 6, body: 'One   \r\nTwo\r\n\r\n' }] },
    ]), 0, ['posted 01-retry.md 5', 'posted 02-summary.md 6']);
  });

  test('R379: leading and inner white space count', () => {
    expect(compareCase({
      '01-a.md': comment('a.js', 1, 'Two  spaces'),
      '02-b.md': comment('b.js', 1, 'Indented'),
    }, [
      { id: 'T1', path: 'a.js', line: 1, status: 'open', comments: [{ id: '1', body: 'Two spaces' }] },
      { id: 'T2', path: 'b.js', line: 1, status: 'open', comments: [{ id: '2', body: '  Indented' }] },
    ]), 0, ['missing 01-a.md', 'missing 02-b.md']);
  });

  test('R377: two drafts with one text at two anchors, each posted once, are both posted', () => {
    expect(compareCase({
      '01-a.md': comment('src/a.js', 10, 'Same fix here'),
      '02-b.md': comment('src/a.js', 20, 'Same fix here'),
    }, [
      { id: 'T1', path: 'src/a.js', line: 10, status: 'open', comments: [{ id: '11', body: 'Same fix here' }] },
      { id: 'T2', path: 'src/a.js', line: 20, status: 'open', comments: [{ id: '12', body: 'Same fix here' }] },
    ]), 0, ['posted 01-a.md 11', 'posted 02-b.md 12']);
  });

  test('R377: a post made but not recorded is posted; another person\'s comment at the line leaves a draft missing', () => {
    expect(compareCase({
      '01-a.md': comment('src/a.js', 10, 'Close the handle'),
      '02-b.md': comment('src/b.js', 4, 'Check the length'),
    }, [
      { id: 'T1', path: 'src/a.js', line: 10, status: 'open', comments: [{ id: '11', body: 'Close the handle' }] },
      { id: 'T2', path: 'src/b.js', line: 4, status: 'open', comments: [{ id: '31', body: 'Why a loop here?' }] },
    ]), 0, ['posted 01-a.md 11', 'missing 02-b.md']);
  });

  test('R379: a posted id that names a comment in each of two threads is a refusal, and <thread id>/<comment id> names the one in that thread', () => {
    const threads = [
      { id: 'T1', path: 'src/b.js', line: 9, status: 'open', comments: [{ id: '1', body: 'Another thread, another text' }] },
      { id: 'T2', path: 'src/a.js', line: 12, status: 'open', comments: [{ id: 1, body: 'Keep the lock until the write ends' }, { id: 2, body: 'Done' }] },
    ];
    expect(compareCase({ '01-a.md': comment('src/a.js', 5, 'Keep the lock until the write ends', '1') }, threads),
      1, ['posts: 01-a.md: posted id 1 names 2 comments; where the forge numbers comments inside each thread, write posted as <thread id>/<comment id>']);
    expect(compareCase({
      '01-a.md': comment('src/a.js', 5, 'Keep the lock until the write ends', 'T2/1'),
      '02-b.md': comment('src/b.js', 9, 'Keep the other lock too', 'T1/1'),
      '03-c.md': comment('src/c.js', 3, 'Not there', 'T3/1'),
    }, threads), 0, ['posted 01-a.md T2/1', 'differs 02-b.md T1/1', 'missing 03-c.md']);
  });

  test('R379: <thread id>/<comment id> is read with thread ids that are numbers and for a summary, and is a refusal where a thread has no id', () => {
    expect(compareCase({
      '01-a.md': comment('src/a.js', 5, 'Keep the lock until the write ends', '7/1'),
      '02-s.md': summary(SUMMARY, '9/1'),
    }, [
      { id: 7, path: 'src/a.js', line: 5, status: 'open', comments: [{ id: 1, body: 'Keep the lock until the write ends' }] },
      { id: 8, path: null, line: null, status: 'open', comments: [{ id: 1, body: 'Thanks' }] },
      { id: 9, path: null, line: null, status: 'open', comments: [{ id: 1, body: SUMMARY }] },
    ]), 0, ['posted 01-a.md 7/1', 'posted 02-s.md 9/1']);
    expect(compareCase({ '01-a.md': comment('src/a.js', 5, 'Keep the lock until the write ends', '7/1') }, [
      { path: 'src/a.js', line: 12, status: 'open', comments: [{ id: 1, body: 'Keep the lock until the write ends' }] },
    ]), 1, ['posts: 01-a.md: posted id 7/1 names a thread, and a thread of the threads file has no id']);
  });

  test('R377: a posted id is found after its line moved, and an equal comment at the anchor beside it is twice', () => {
    expect(compareCase({
      '01-a.md': comment('src/a.js', 10, 'Close the handle', '11'),
      '02-b.md': comment('src/b.js', 4, 'Check the length', '21'),
    }, [
      { id: 'T1', path: 'src/a.js', line: 14, status: 'open', comments: [{ id: '11', body: 'Close the handle' }] },
      { id: 'T2', path: 'src/b.js', line: 4, status: 'open', comments: [{ id: '22', body: 'Check the length' }] },
      { id: 'T3', path: 'src/b.js', line: 9, status: 'resolved', comments: [{ id: '21', body: 'Check the length' }] },
    ]), 0, ['posted 01-a.md 11', 'twice 02-b.md 21,22']);
  });

  test('R379: a value the record\'s scan replaced in a saved comment, under a key in any case, equals the draft\'s text in its place, on that line only, in the comment the draft\'s posted id names', () => {
    expect(compareCase({
      '01-auth.md': comment('src/auth.js', 4, '`token: string` is logged here (blocks)\n\nBasis: read', '10'),
      '02-env.md': comment('src/env.js', 9, 'Drop `api_key=abc` from the sample\nand rotate it', '11'),
      '03-key.md': comment('src/key.js', 1, 'Remove the key below\n\n-----BEGIN PRIVATE KEY-----\nMIIB\n-----END PRIVATE KEY-----', '77'),
      '04-other.md': comment('src/auth.js', 8, '`token: string` is logged twice here', '12'),
      '05-upper.md': comment('src/env.js', 12, 'Unset `API_KEY=abc` here', '13'),
    }, [
      { id: 'T1', path: 'src/auth.js', line: 4, status: 'open', comments: [{ id: '10', body: '`token: <redacted: token>` is logged here (blocks)\n\nBasis: read' }] },
      { id: 'T2', path: 'src/env.js', line: 9, status: 'open', comments: [{ id: '11', body: 'Drop `api_key=<redacted: api_key>\nand rotate it now' }] },
      { id: 'T3', path: 'src/key.js', line: 2, status: 'open', comments: [{ id: '77', body: 'Remove the key below\n\n<redacted: pem_key>' }] },
      { id: 'T4', path: 'src/auth.js', line: 8, status: 'open', comments: [{ id: '12', body: '`token: <redacted: token>` is logged here' }] },
      { id: 'T5', path: 'src/env.js', line: 12, status: 'open', comments: [{ id: '13', body: 'Unset `API_KEY=<redacted: API_KEY>` here' }] },
    ]), 0, [
      'posted 01-auth.md 10',
      'differs 02-env.md 11',
      'posted 03-key.md 77',
      'differs 04-other.md 12',
      'posted 05-upper.md 13',
    ]);
  });

  test('R379: a draft with no posted id equals only a comment of the same text, not one that holds a marker', () => {
    expect(compareCase({
      '01-auth.md': comment('src/auth.js', 4, '`token: string` is logged here (blocks)\n\nBasis: read'),
    }, [
      { id: 'T1', path: 'src/auth.js', line: 4, status: 'open', comments: [{ id: '10', body: '`token: <redacted: token>` is logged here (blocks)\n\nBasis: read' }] },
    ]), 0, ['missing 01-auth.md']);
  });

  test('R379: a comment on the pull request that holds only a pem_key marker does not make a summary draft posted', () => {
    expect(compareCase({ '01-s.md': summary('Small points\n- a typo in the README') }, [
      { id: 'T1', path: null, line: null, status: 'open', comments: [{ id: '300', body: '<redacted: pem_key>' }] },
    ]), 0, ['missing 01-s.md']);
  });

  test('R379: a comment exactly equal to the draft before the one its posted id names is twice, the posted id first', () => {
    expect(compareCase({ '01-a.md': comment('src/a.js', 5, 'Set token: abc here', '40') }, [
      { id: 'T1', path: 'src/a.js', line: 5, status: 'open', comments: [{ id: '30', body: 'Set token: abc here' }] },
      { id: 'T2', path: 'src/a.js', line: 5, status: 'open', comments: [{ id: '40', body: 'Set token: <redacted: token> here' }] },
    ]), 0, ['twice 01-a.md 40,30']);
  });

  test('R379: a comment equal to the draft through a marker beside the posted one, which holds other text, leaves it differs', () => {
    expect(compareCase({ '01-a.md': comment('src/a.js', 5, 'Set token: abc here', '40') }, [
      { id: 'T1', path: 'src/a.js', line: 5, status: 'open', comments: [{ id: '40', body: 'Something else entirely' }] },
      { id: 'T2', path: 'src/a.js', line: 5, status: 'open', comments: [{ id: '41', body: 'Set token: <redacted: token> here' }] },
    ]), 0, ['differs 01-a.md 40']);
  });

  test('R377: a comment exactly equal to the draft beside the posted one, which holds other text, leaves it differs', () => {
    expect(compareCase({ '01-a.md': comment('src/a.js', 5, 'Close the handle', '40') }, [
      { id: 'T1', path: 'src/a.js', line: 5, status: 'open', comments: [{ id: '30', body: 'Close the handle' }] },
      { id: 'T2', path: 'src/a.js', line: 5, status: 'open', comments: [{ id: '40', body: 'Edited to say something else' }] },
    ]), 0, ['differs 01-a.md 40']);
  });

  test('R379: a comment equal to the draft through a marker beside the posted one, which is exactly the draft, leaves it posted', () => {
    expect(compareCase({ '01-a.md': comment('src/a.js', 5, 'Set token: abc here', '40') }, [
      { id: 'T1', path: 'src/a.js', line: 5, status: 'open', comments: [{ id: '41', body: 'Set token: <redacted: token> here' }] },
      { id: 'T2', path: 'src/a.js', line: 5, status: 'open', comments: [{ id: '40', body: 'Set token: abc here' }] },
    ]), 0, ['posted 01-a.md 40']);
  });

  test('R379: a literal part of a saved comment may start at the line break, and the last part is the draft\'s ending', () => {
    expect(compareCase({
      '01-a.md': comment('src/a.js', 1, 'token: abc\nnext', '50'),
      '02-b.md': comment('src/b.js', 2, 'abxb', '51'),
    }, [
      { id: 'T1', path: 'src/a.js', line: 1, status: 'open', comments: [{ id: '50', body: 'token: <redacted: token>\nnext' }] },
      { id: 'T2', path: 'src/b.js', line: 2, status: 'open', comments: [{ id: '51', body: 'a<redacted: k>b' }] },
    ]), 0, ['posted 01-a.md 50', 'posted 02-b.md 51']);
  });

  test('R379: the text after a pem_key marker in the comment a draft\'s posted id names is plain text that must end the draft', () => {
    const saved = 'Explain <redacted: pem_key> in the old text';
    expect(compareCase({
      '01-a.md': comment('src/a.js', 1, 'Explain the key in the new text', '80'),
      '02-b.md': comment('src/b.js', 1, 'Explain -----BEGIN PRIVATE KEY----- in the old text', '81'),
      '03-c.md': comment('src/c.js', 1, 'Explain KEY in the old text, and more', '90'),
      '04-d.md': comment('src/d.js', 1, 'Key:\n```\n-----BEGIN PRIVATE KEY-----\nMIIB\n-----END PRIVATE KEY-----\n```', '86'),
      '05-e.md': comment('src/e.js', 1, 'Key ab', '87'),
      '06-f.md': comment('src/f.js', 1, 'Key abb', '91'),
    }, [
      { id: 'T1', path: 'src/a.js', line: 1, status: 'open', comments: [{ id: '80', body: saved }] },
      { id: 'T2', path: 'src/b.js', line: 1, status: 'open', comments: [{ id: '81', body: saved }] },
      { id: 'T3', path: 'src/c.js', line: 1, status: 'open', comments: [{ id: '90', body: saved }] },
      { id: 'T4', path: 'src/d.js', line: 1, status: 'open', comments: [{ id: '86', body: 'Key:\n```\n<redacted: pem_key>\n```' }] },
      { id: 'T5', path: 'src/e.js', line: 1, status: 'open', comments: [{ id: '87', body: 'Key ab<redacted: pem_key>b' }] },
      { id: 'T6', path: 'src/f.js', line: 1, status: 'open', comments: [{ id: '91', body: 'Key ab<redacted: pem_key>b' }] },
    ]), 0, [
      'differs 01-a.md 80',
      'posted 02-b.md 81',
      'differs 03-c.md 90',
      'posted 04-d.md 86',
      'differs 05-e.md 87',
      'posted 06-f.md 91',
    ]);
  });

  test('R379: the first pem_key marker, the key in any case, ends the walk: a marker before it stays on its line, and a marker after it is plain text', () => {
    const saved = 'Set token: <redacted: token> and\n<redacted: pem_key>\nend';
    expect(compareCase({
      '01-a.md': comment('src/a.js', 1, 'Key:\n-----BEGIN PRIVATE KEY-----\nMIIB', '85'),
      '02-b.md': comment('src/b.js', 1, 'Set token: abc and\n-----BEGIN PRIVATE KEY-----\nMIIB\nend', '89'),
      '03-c.md': comment('src/c.js', 1, 'Set token: ab\nc and\n-----BEGIN PRIVATE KEY-----\nend', '92'),
      '04-d.md': comment('src/d.js', 1, 'Key:\n-----BEGIN PRIVATE KEY-----\nand token: abc here', '88'),
      '05-e.md': comment('src/e.js', 1, 'A\nK1\nB\nK2', '93'),
      '06-f.md': comment('src/f.js', 1, 'a\nb', '94'),
    }, [
      { id: 'T1', path: 'src/a.js', line: 1, status: 'open', comments: [{ id: '85', body: 'Key:\n<redacted: PEM_KEY>' }] },
      { id: 'T2', path: 'src/b.js', line: 1, status: 'open', comments: [{ id: '89', body: saved }] },
      { id: 'T3', path: 'src/c.js', line: 1, status: 'open', comments: [{ id: '92', body: saved }] },
      { id: 'T4', path: 'src/d.js', line: 1, status: 'open', comments: [{ id: '88', body: 'Key:\n<redacted: pem_key>\nand token: <redacted: token> here' }] },
      { id: 'T5', path: 'src/e.js', line: 1, status: 'open', comments: [{ id: '93', body: 'A\n<redacted: pem_key>\nB\n<redacted: pem_key>' }] },
      { id: 'T6', path: 'src/f.js', line: 1, status: 'open', comments: [{ id: '94', body: 'a<redacted: k>b' }] },
    ]), 0, [
      'posted 01-a.md 85',
      'posted 02-b.md 89',
      'differs 03-c.md 92',
      'differs 04-d.md 88',
      'differs 05-e.md 93',
      'differs 06-f.md 94',
    ]);
  });

  test('R379: a comment with no marker equals only a draft of the same text, not one that starts with its text', () => {
    expect(compareCase({ '01-a.md': comment('src/a.js', 1, 'Fix it now', '95') }, [
      { id: 'T1', path: 'src/a.js', line: 1, status: 'open', comments: [{ id: '95', body: 'Fix it' }] },
    ]), 0, ['differs 01-a.md 95']);
  });

  test('R379: a marker stands for text on one line only, and the first literal part of a saved comment starts the draft', () => {
    expect(compareCase({
      '01-a.md': comment('src/a.js', 1, 'ax\nyb', '70'),
      '02-b.md': comment('src/b.js', 2, 'Jello abc here', '71'),
    }, [
      { id: 'T1', path: 'src/a.js', line: 1, status: 'open', comments: [{ id: '70', body: 'a<redacted: k>b' }] },
      { id: 'T2', path: 'src/b.js', line: 2, status: 'open', comments: [{ id: '71', body: 'Hello <redacted: k> here' }] },
    ]), 0, ['differs 01-a.md 70', 'differs 02-b.md 71']);
  });

  test('R379: twelve markers in a row against a long line that does not end as the comment does are differs', () => {
    expect(compareCase({ '01-a.md': comment('src/a.js', 1, 'a'.repeat(2000), '60') }, [
      { id: 'T1', path: 'src/a.js', line: 1, status: 'open', comments: [{ id: '60', body: `${'<redacted: token>'.repeat(12)}!` }] },
    ], 120000), 0, ['differs 01-a.md 60']);
  });

  test('R379: a posted id is looked for among the threads of the draft\'s kind only', () => {
    expect(compareCase({
      '01-summary.md': summary(SUMMARY, '555'),
      '02-retry.md': comment('src/retry.js', 42, RETRY, '777'),
    }, [
      { id: 'T1', path: 'src/names.js', line: 3, status: 'open', comments: [{ id: '555', body: 'Rename the export too' }] },
      { id: 'T2', path: null, line: null, status: 'open', comments: [{ id: '777', body: 'Thanks' }] },
    ]), 0, [
      'missing 01-summary.md',
      'missing 02-retry.md',
    ]);
  });

  test('R379: a summary is not compared with an anchored comment of the same text, and a comment with no id prints -', () => {
    expect(compareCase({ '01-s.md': summary('Looks right') }, [
      { id: 'T1', path: 'a.js', line: 1, status: 'open', comments: [{ id: '1', body: 'Looks right' }] },
      { id: 'T2', status: 'open', comments: [{ body: 'Looks right' }] },
    ]), 0, ['posted 01-s.md -']);
  });

  test('R379: a forge export with other keys is a threads file, and a file in the drafts directory that is not .md is ignored', () => {
    const dir = caseDir();
    writeFileSync(join(dir, 'drafts', '01-a.md'), comment('a.js', 1, 'Fix it'));
    writeFileSync(join(dir, 'drafts', 'notes.txt'), 'not a draft');
    writeFileSync(join(dir, 'export.json'), JSON.stringify({ id: '7', url: 'https://example.invalid/pr/7', head: 'a'.repeat(40), threads: [] }));
    expect(run('compare', join(dir, 'drafts'), join(dir, 'export.json')), 0, ['missing 01-a.md']);
  });

  const refusal = (title, drafts, threads, line) => test(title, () => expect(compareCase(drafts, threads), 1, [line]));
  const ok = { '01-a.md': comment('a.js', 1, 'Fix it') };
  refusal('refuses a draft name outside <nn>-<slug>.md', { 'A.md': summary('x') }, [], 'posts: A.md is not named <nn>-<slug>.md');
  refusal('refuses a draft number of three digits, which would sort out of order', { '100-a.md': summary('x') }, [], 'posts: 100-a.md is not named <nn>-<slug>.md');
  refusal('refuses a draft with no header', { '01-a.md': 'Fix it\n' }, [], 'posts: 01-a.md: no header between two --- lines');
  refusal('refuses an unknown header key', { '01-a.md': '---\nkind: summary\nauthor: x\n---\nFix it\n' }, [],
    'posts: 01-a.md: header line "author: x" is not one of kind, path, line, posted');
  refusal('refuses a key given twice', { '01-a.md': '---\nkind: summary\nkind: summary\n---\nFix it\n' }, [], 'posts: 01-a.md: header holds kind twice');
  refusal('refuses an unknown kind', { '01-a.md': '---\nkind: vote\n---\nFix it\n' }, [], 'posts: 01-a.md: kind is vote, not comment or summary');
  refusal('refuses a missing kind', { '01-a.md': '---\n---\nFix it\n' }, [], 'posts: 01-a.md: kind is missing, not comment or summary');
  refusal('refuses a comment with no path', { '01-a.md': '---\nkind: comment\nline: 3\n---\nFix it\n' }, [], 'posts: 01-a.md: a comment needs a path');
  refusal('refuses a comment with line 0', { '01-a.md': comment('a.js', 0, 'Fix it') }, [], 'posts: 01-a.md: a comment needs a line of 1 or more');
  refusal('refuses a summary with a path', { '01-a.md': '---\nkind: summary\npath: a.js\n---\nFix it\n' }, [], 'posts: 01-a.md: a summary has no path or line');
  refusal('refuses an empty posted id', { '01-a.md': '---\nkind: summary\nposted:\n---\nFix it\n' }, [], 'posts: 01-a.md: posted is empty');
  refusal('refuses an empty body', { '01-a.md': '---\nkind: summary\n---\n\n  \n' }, [], 'posts: 01-a.md: the body is empty');
  refusal('refuses a threads file that is not JSON', ok, '{ nope', 'posts: the threads file is not JSON');
  refusal('refuses a threads file with no threads array', ok, '{"comments": []}', 'posts: the threads file has no "threads" array');
  refusal('refuses a thread with no comments array', ok, [{ id: 'T1', path: 'a.js', line: 1 }], 'posts: thread 1 has no "comments" array');
  refusal('refuses a thread line that is not a whole number', ok, [{ path: 'a.js', line: '1', comments: [] }], 'posts: thread 1 has a line that is not a whole number');
  refusal('refuses a comment with no body', ok, [{ path: 'a.js', line: 1, comments: [{ id: '1' }] }], 'posts: thread 1 comment 1 has no string "body"');

  test('R379: a byte order mark at the start of a draft or of the threads file is dropped', () => {
    const dir = caseDir();
    writeFileSync(join(dir, 'drafts', '01-summary.md'), `\uFEFF${summary(SUMMARY)}`);
    writeFileSync(join(dir, 'threads.json'), `\uFEFF${JSON.stringify({ threads: [{ id: 'T1', path: null, line: null, status: 'open', comments: [{ id: '200', body: SUMMARY }] }] })}`);
    expect(run('compare', join(dir, 'drafts'), join(dir, 'threads.json')), 0, ['posted 01-summary.md 200']);
  });

  test('refuses a drafts directory with no draft, one that does not exist and a threads file that does not exist', () => {
    const dir = caseDir();
    writeFileSync(join(dir, 'threads.json'), '{"threads": []}');
    expect(run('compare', join(dir, 'drafts'), join(dir, 'threads.json')), 1, [`posts: no draft in ${join(dir, 'drafts')}`]);
    rmSync(join(dir, 'threads.json'));
    writeFileSync(join(dir, 'drafts', '01-a.md'), comment('a.js', 1, 'Fix it'));
    expect(run('compare', join(dir, 'none'), join(dir, 'threads.json')), 1, [`posts: cannot read the drafts directory ${join(dir, 'none')}`]);
    expect(run('compare', join(dir, 'drafts'), join(dir, 'threads.json')), 1, [`posts: cannot read the threads file ${join(dir, 'threads.json')}`]);
  });
});

describe('leak', () => {
  const draftsOf = (texts) => {
    const dir = caseDir();
    return Object.entries(texts).map(([name, text]) => {
      const path = join(dir, 'drafts', name);
      writeFileSync(path, text);
      return path;
    });
  };

  test('R379: exits 1 and names each draft that holds a string, with the kinds it holds', () => {
    const [a, b, c] = draftsOf({
      '01-a.md': summary('See C:\\Work Area\\Alice Home\\repo\\x.js and ask alice'),
      '02-b.md': summary('Written by Opus at host build-7'),
      '03-c.md': summary('Nothing of the machine here'),
    });
    expect(run('leak', '--home', 'C:/Work Area/Alice Home', '--user', 'alice', '--host', 'build-7', '--model', 'opus', a, b, c), 1, [
      `leak ${a} home,user`,
      '  home line 5: C:\\Work Area\\Alice Home',
      '  user line 5: Alice',
      '  user line 5: alice',
      `leak ${b} host,model`,
      '  host line 5: build-7',
      '  model line 5: Opus',
      `clean ${c}`,
    ]);
  });

  test('R379: exits 0 and prints clean for each draft when none holds a string', () => {
    const [a] = draftsOf({ '01-a.md': summary('The retry loop gives up early') });
    expect(run('leak', '--plugin', 'review:run', '--plugin', 'reimagine', '--user', 'al', a), 0, [`clean ${a}`]);
  });

  test('R379: a path is found in its other slash form and its /c/ form, the record and worktree kinds too', () => {
    const [a, b, c] = draftsOf({
      '01-a.md': summary('Run it in /c/Data/reviews/github.com/o/r/1/worktree now'),
      '02-b.md': summary('Read D:\\Data\\Reviews\\github.com\\o\\r\\1\\notes.md'),
      '03-c.md': summary('Saved under c:/data/reviews/github.com/o/r/1'),
    });
    expect(run('leak', '--worktree', 'C:\\Data\\reviews\\github.com\\o\\r\\1\\worktree', '--record', 'D:/Data/reviews/github.com/o/r/1', a, b), 1, [
      `leak ${a} worktree`,
      '  worktree line 5: /c/Data/reviews/github.com/o/r/1/worktree',
      `leak ${b} record`,
      '  record line 5: D:\\Data\\Reviews\\github.com\\o\\r\\1',
    ]);
    expect(run('leak', '--record', 'C:\\Data\\reviews\\github.com\\o\\r\\1', c), 1, [
      `leak ${c} record`,
      '  record line 5: c:/data/reviews/github.com/o/r/1',
    ]);
  });

  test('R379: a path found in another spelling and case than the one given shows the string as the draft holds it, line by line', () => {
    const [a] = draftsOf({ '01-a.md': 'Open c:\\users\\alice\\x.txt and /c/Users/ALICE/y.txt\n\nSee C:/USERS/alice again' });
    expect(run('leak', '--home', 'C:/Users/Alice/', a), 1, [
      `leak ${a} home`,
      '  home line 1: c:\\users\\alice',
      '  home line 1: /c/Users/ALICE',
      '  home line 3: C:/USERS/alice',
    ]);
  });

  test('R379: a path given with its trailing slash is found, and a /c/ form finds the drive form', () => {
    const [a, b] = draftsOf({
      '01-a.md': summary('See C:/Data/reviews/github.com/o/r/1/round-1/notes.md'),
      '02-b.md': summary('Open C:\\Users\\alice\\x.txt'),
    });
    expect(run('leak', '--record', 'C:/Data/reviews/github.com/o/r/1/', '--home', '/c/Users/alice', a, b), 1, [
      `leak ${a} record`,
      '  record line 5: C:/Data/reviews/github.com/o/r/1',
      `leak ${b} home`,
      '  home line 5: C:\\Users\\alice',
    ]);
  });

  test('R379: a string is found only where no letter, digit or _ touches it', () => {
    const [a, b] = draftsOf({
      '01-a.md': summary('anny and ann_x and xann stay clean'),
      '02-b.md': summary("It is ann's call"),
    });
    expect(run('leak', '--user', 'Ann', a, b), 1, [`clean ${a}`, `leak ${b} user`, '  user line 5: ann']);
  });

  test('R379: the header of a draft is read too', () => {
    const [a] = draftsOf({ '01-a.md': comment('home/alice/src/a.js', 3, 'Fix it') });
    expect(run('leak', '--user', 'alice', a), 1, [`leak ${a} user`, '  user line 3: alice']);
  });

  test('R379: the assistant\'s name and its maker\'s are looked for with no string given for them', () => {
    const [a, b, c, d] = draftsOf({
      '01-a.md': summary('Co-Authored-By: Claude <noreply@anthropic.com>'),
      '02-b.md': summary('Generated with claude-code'),
      '03-c.md': summary('As Anthropic says of it'),
      '04-d.md': summary('The claudette and anthropics spellings stay clean'),
    });
    expect(run('leak', '--user', 'al', a, b, c, d), 1, [
      `leak ${a} assistant`,
      '  assistant line 5: Claude',
      '  assistant line 5: anthropic',
      `leak ${b} assistant`,
      '  assistant line 5: claude',
      `leak ${c} assistant`,
      '  assistant line 5: Anthropic',
      `clean ${d}`,
    ]);
  });

  test('R379: the assistant\'s name is found joined to _ or a digit, where only a letter touching it keeps it clean', () => {
    const [a] = draftsOf({ '01-a.md': summary('Set ANTHROPIC_API_KEY and claude_code for Claude3') });
    expect(run('leak', '--user', 'zed', a), 1, [
      `leak ${a} assistant`,
      '  assistant line 5: ANTHROPIC',
      '  assistant line 5: claude',
      '  assistant line 5: Claude',
    ]);
  });

  test('R379: each hit of a kind is named with its line, so one of them does not stand for another', () => {
    const [a] = draftsOf({ '01-a.md': 'Per CLAUDE.md the loop retries.\n\nCo-Authored-By: Claude <noreply@anthropic.com>' });
    expect(run('leak', '--user', 'zed', a), 1, [
      `leak ${a} assistant`,
      '  assistant line 1: CLAUDE',
      '  assistant line 3: Claude',
      '  assistant line 3: anthropic',
    ]);
  });

  const refusal = (title, args, line) => test(title, () => expect(run('leak', ...args), 1, [line]));
  refusal('refuses an unknown kind', ['--path', 'x', 'a.md'], 'posts: unknown option --path; the kinds are home, user, host, record, worktree, model, plugin');
  refusal('refuses a kind with no string', ['--user'], 'posts: --user needs a string');
  refusal('refuses an empty string', ['--user', ' ', 'a.md'], 'posts: --user is empty');
  refusal('refuses no string', ['a.md'], 'posts: leak needs at least one --<kind> <string>');
  refusal('refuses no draft', ['--user', 'alice'], 'posts: leak needs at least one draft');

  test('refuses a draft it cannot read', () => {
    const missing = join(caseDir(), 'none.md');
    expect(run('leak', '--user', 'alice', missing), 1, [`posts: cannot read the draft ${missing}`]);
  });

  test('R379: refuses a draft that holds a NUL, as UTF-16 text does, with a byte order mark or without', () => {
    const dir = caseDir();
    const text = summary('See C:/Users/alice/x.js and ask alice');
    const marked = join(dir, '01-a.md');
    const bare = join(dir, '02-b.md');
    writeFileSync(marked, Buffer.from(`\uFEFF${text}`, 'utf16le'));
    writeFileSync(bare, Buffer.from(text, 'utf16le'));
    expect(run('leak', '--home', 'C:/Users/alice', '--user', 'alice', marked, bare), 1, [
      `posts: cannot read the draft ${marked}: it holds a NUL, so it is not UTF-8`,
      `posts: cannot read the draft ${bare}: it holds a NUL, so it is not UTF-8`,
    ]);
  });

  test('names every draft it cannot read, and prints nothing of the others', () => {
    const [held] = draftsOf({ '01-a.md': 'The user alice wrote this.' });
    const dir = caseDir();
    const first = join(dir, 'none.md');
    const second = join(dir, 'gone.md');
    expect(run('leak', '--user', 'alice', first, held, second), 1, [`posts: cannot read the draft ${first}`, `posts: cannot read the draft ${second}`]);
  });
});

describe('script', () => {
  test('refuses an unknown verb, no verb and compare with one argument', () => {
    expect(run('post'), 1, [USAGE]);
    expect(run(), 1, [USAGE]);
    expect(run('compare', 'drafts'), 1, [USAGE]);
  });

  test('R379: posts.mjs is at most 300 lines, imports only node: built-ins and names no network or child process', () => {
    const text = readFileSync(script, 'utf8');
    assert.ok(text.split('\n').length - 1 <= 300, `posts.mjs holds ${text.split('\n').length - 1} lines`);
    const specs = [...text.matchAll(/\bfrom\s*'([^']+)'/g)].map((m) => m[1]);
    assert.deepEqual(specs, ['node:fs', 'node:path', 'node:url']);
    assert.doesNotMatch(text, /child_process|node:(net|http|https|tls|dgram|dns)\b|\bfetch\(/);
  });
});
