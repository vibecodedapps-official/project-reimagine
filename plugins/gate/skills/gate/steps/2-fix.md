# Step 2: The fix round

Take the time (SKILL.md, The time) before and after each implementer call or parallel batch and each check, for the report's Log. A file named here without a directory is in the record.

Every `blocked` ending below records the pass `failed` with its `ended`, the `changes` and `checks` known so far and, once the commit exists, its sha as `commit`, with `next` left null. A commit recorded so and not pushed is a kept commit, which the next run on the branch pushes first (`steps/3-next.md`, Resume).

With checks, run them as Checks says before the first implementer call, recording them as the pass's `baseline`, a `fail` with its `failures`, the names or messages of the tests that failed. One `denied` or `not run` there is copied to `checks`.

## Groups and implementers

1. Sort the fix bucket into groups so that no file is in two groups: findings on one file share a group, and a finding whose failure scenario spans several files merges the groups it touches.
2. Each group gets one implementer: an agent (SKILL.md, Roles), at `models.implementer` where the key names one. Run groups with independent files as parallel calls in one message. When one group's files import from another's, run them one at a time. An implementer runs no checks.
3. A call that ends in a tool error is a failed call. Take the time (SKILL.md, The time) before the call or the batch and at its return, for the Log.

## The brief

The brief is the implementer's whole prompt:

- The group's findings, each with its file, line, summary, failure scenario, `also` and triage reason. The failure scenarios come from the saved review output, the rest from the record and Step 1's summary.
- The instruction files to read first and the conventions of SKILL.md, Approval scope, rule 1. A rule the host loaded for those files binds too.
- The checkout path. Every path in the brief is absolute.
- The line endings to keep, from `git ls-files --eol -- ":(literal)<path>"...` for the group's files: an `eol=` attribute is matched. `text` or `text=auto` with no `eol=` allows any ending. Otherwise the majority ending of the file's directory, else of the repository. An implementer never changes the endings of a file it edits.
- The scope: change nothing outside the group's files but a test file named for one of them, add nothing the findings do not ask for but, where the repository has tests, a test of each fix that fails without it, and report anything else instead of editing it. No git command that writes, no install, no `gh`, and no background command.
- The subagent budget in minutes, and the reply wanted: the files changed, the tests added and anything it could not do.

## Snapshots

Take a snapshot before every implementer call, a check fix included, and for a parallel batch one per group before any call starts. It is three files, `<k>` being one more than the highest `pre-<k>` in the record, across runs: `pre-<k>.status` holds the output of `git status --porcelain --untracked-files=all`, `pre-<k>.patch` the output of `git diff`, and `pre-<k>.hashes` one line per untracked, non-ignored file outside `.reimagine/`, the output of `git hash-object -- <path>` and then the path. Write `pre-<k>.status` and `pre-<k>.hashes` with the file tool from the commands' output, and `pre-<k>.patch` with `git diff --output=<its absolute path>`. Read a status line's path unquoted and unescaped when quoted, and take a rename's new path.

After a failed call, compare the tree with the snapshot, for a batch once every call has returned. Restore every path that was clean before the call and is now new or changed, the group's own files included: a tracked file with `git checkout -- ":(literal)<path>"`, an untracked non-ignored file by deleting it. Never touch an ignored path or anything under `.reimagine/`. A path that was already dirty and now differs, or an untracked file whose hash changed, stays and is named in the report. Then end the run `blocked`, naming the call. A failed call is never retried or swapped.

## Reading the fix

After every call has returned, list the changed paths with `git status --porcelain --untracked-files=all`. Read them: `git diff -- ":(literal)<path>"...` for tracked files, the file itself for a new one, then `git ls-files --eol -c -o -- ":(literal)<path>"...`. Send a new file with the wrong line ending to a fresh implementer once, after a snapshot, with the file's path and the ending to write. A test file a reply names is in its group's files, and a new one is in the diff the pass reviewed. A changed file outside every group's files is restored as Snapshots restores a path, and named in the report.

Then work out the round's `files`, the changed paths, repository-relative with forward slashes, and its `changes`, every kind that applies, in these words only. The diff the pass reviewed is the files of `git diff --name-only <merge-base>...HEAD`, read before the commit. A round that changed nothing has `[]` for both.

- `inside-diff`: every changed file is in that diff.
- `outside-diff`: at least one changed file is not.
- `exported-signature`: an exported function, class, type or public API signature changed.
- `schema-or-migration`: a schema or migration file changed.
- `docs-only`: every changed file is documentation. Documentation means prose for people that no build, test or runtime reads, such as a README, a changelog or a design document. A file the host loads as instructions is not documentation. Examples: a `CLAUDE.md` or `AGENTS.md`, a rule, a skill or step file, and an agent or prompt file. Code and configuration are not documentation. A document that an instruction file only tells an agent to read is.

## Checks

Run the checks one command at a time, in order, and record each as `{"command": "<command>", "result": "pass"|"fail"|"denied"|"not run"[, "reason": "<line>"]}`. With no checks, nothing runs and `checks` stays empty.

- A check's wait is the lesser of the check budget and the longest wait the shell tool takes. A check still running when its wait ends is read again, with the tool the host gives for reading a running command, until it ends or the budget is spent, the time taken before the check and at each read. Only a check still running at the budget is past it. Stop it where the host gives a tool for that, and end the run `blocked`, naming the check and the budget.
- A check the permission level refuses is `denied`. One that cannot start for another cause, such as a tool error, is `not run`, with the error's first line as its `reason`. Neither is retried, run again or run another way, and the next one runs.
- Fix a check in the same round when it passed in `baseline` and fails. Fix it also when it failed there and fails with a failure not among its `failures`. Do these in order:
  1. Take a snapshot.
  2. Send a fresh implementer the failure output and the current diff of the group that holds the failing code.
  3. Read the fix as above.
  4. Run the list again, recording each result.

  A check's last result counts. There are at most three check fixes in all. Such a check still failing after the third ends the run `blocked`, naming the check. A check that failed in `baseline` and fails with none new is only reported.

## The commit

A round that changed nothing commits nothing: go to the last section. Where the run has checks and the last result of each is `denied` or `not run`, commit nothing and end the run `blocked`, naming each check.

1. The message follows the commit convention of the instruction files and of `git log -n 10 --format=%s`. It names no model, agent, tool, review pass or level, and no term the suite or a run coined. Type no attribution trailer of your own, and keep one the host's attribution setting gives, even though it names a tool. A `Co-authored-by` line that the host's instructions ask for on a commit is that setting, so add it as the host words it, and add none where the host asks for none.
2. An ask-first rule recorded at preflight still prompts before the commit.
3. Run `git status --porcelain --untracked-files=all` again. A path outside every group's files, such as a file a check regenerated, is restored and named in the report. Stage each path the round changed by name, `git add -- ":(literal)<path>"`, one call per path, and confirm that `git diff --cached --name-only` lists exactly those paths.
4. Make one commit for the pass. Write its message as `commit-<n>.txt` in the record with the file tool. Put the subject in it and, when the convention has a body, an empty line and the body. Then add the host's line where item 1 gives one. Run `git commit -F <record>/commit-<n>.txt`. Type no message in a command, since the shell reads it first. In a double-quoted PowerShell string a backtick is an escape and `$name` expands. A commit that is denied or fails ends the run `blocked`, with the tree left as it is.
5. Read the sha with `git rev-parse HEAD`. Before anything else, write the pass's `changes`, `files`, `checks` and `commit` in one write, the pass still `running`. Then set each fix-bucket entry of the pass to `fixed` in `findings.json`.

## The push

1. Before each push, judge whether it triggers a deploy. Read the workflow files of the base branch and of the commit being pushed: `git ls-tree --full-tree --name-only <ref> .github/workflows/` lists them, `<ref>` being `refs/remotes/<r>/<b>` and then `HEAD`, and `git show "<ref>:<file>"` prints each one that ends in `.yml` or `.yaml`, `<file>` being the repository-relative path as listed, unquoted. A `push` trigger counts, and so does a `pull_request` trigger when the branch has an open pull request, each with its filters as GitHub applies them to this push. `gh pr list --head <branch> --state open --json number,baseRefName` shows whether a branch target has one. A `pull_request_target` workflow is judged from the base branch's file. A workflow that deploys in either set counts, and so does a deploy the files cannot settle, such as an open pull request whose base is not `<b>`. When the push triggers a deploy, ask first, naming the workflow. Any answer but a clear yes is a denial of the push. A yes covers that push only. Where no remote matched `gh repo view`, the host is not known to be GitHub. Unless `ask-push` is `false`, also ask once before the target's first push, saying so. A clear yes covers that target's pushes, and any other answer denies the push.
2. Read the remote head with `git ls-remote <r> refs/heads/<branch>`. It must be the head preflight fetched, or none when preflight found no such branch on the remote, or the last sha this run pushed. Any other head ends the run `blocked`, naming the kept local commit's sha, the remote head and the branch.
3. Push with `git push <r> <branch>`, never forced. A denied or failed push ends the run `blocked`, the local commit kept and named.
4. From here the run's last pushed sha is the output of `git rev-parse HEAD`.

## The record

Write the pass's `head`, the output of `git rev-parse HEAD`, in one write, the pass still `running`. For a round that changed nothing, the same write holds its `changes`, `files`, `checks` and a null `commit`.

Next is `steps/3-next.md`.
