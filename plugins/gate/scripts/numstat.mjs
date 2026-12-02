#!/usr/bin/env node
// Gate numstat: runs git for the numstat of a change and hands it to split.mjs, so that no command the skill shows holds a pipe.
// Usage: node numstat.mjs <root> <merge-base> <split>
//   <root>        the folder of the repository
//   <merge-base>  the commit the change starts from: not empty, and not starting with "-"
//   <split>       as split.mjs reads it: a whole number of 1 or more
// Runs `git -C <root> diff --numstat -z --no-renames <merge-base>...HEAD` with no shell, and runs split.mjs beside this file
// with git's bytes, undecoded, as its stdin and <split> as its argument. Prints what split.mjs prints on stdout and stderr
// and exits as it does (0, or 1 for input that is not numstat records).
// Exit 1 for a git that cannot start or fails: one line `numstat: git diff failed: <why>` on stderr, nothing on stdout.
// Exit 2 for usage, one line on stderr, nothing on stdout; the arguments are checked before anything runs.
import { realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const USAGE = 'usage: node numstat.mjs <root> <merge-base> <split>';

function main(argv) {
  const fail = (code, message) => {
    process.stderr.write(message + '\n');
    process.exitCode = code;
  };
  if (argv.length !== 3 || argv[1] === '' || argv[1].startsWith('-') || !/^[1-9][0-9]*$/.test(argv[2]) || !Number.isSafeInteger(Number(argv[2]))) return fail(2, USAGE);
  const [root, mergeBase, split] = argv;
  const git = spawnSync('git', ['-C', root, 'diff', '--numstat', '-z', '--no-renames', mergeBase + '...HEAD'], { maxBuffer: Infinity });
  if (git.error || git.status !== 0) {
    const why = git.error ? git.error.message : git.stderr.toString().split(/\r?\n/)[0] || `exit ${git.signal ?? git.status}`;
    return fail(1, `numstat: git diff failed: ${why}`);
  }
  const script = fileURLToPath(new URL('split.mjs', import.meta.url));
  const out = spawnSync(process.execPath, [script, split], { input: git.stdout, maxBuffer: Infinity });
  if (out.error) return fail(1, `numstat: split.mjs failed: ${out.error.message}`);
  process.stdout.write(out.stdout);
  process.stderr.write(out.stderr);
  process.exitCode = out.status ?? 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main(process.argv.slice(2));
