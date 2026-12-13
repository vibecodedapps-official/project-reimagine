# The record

Read this file at Step 0.2 when the run's record directory exists, else at Step 0.5. It holds the record's location, its files, the completion record, and the rules for a record a prior run left. Return to it whenever a step writes a record file.

## Location

1. The record directory is `.reimagine/loop/<branch-slug>/` in the primary repository's record root. That root is the toplevel of the session's repository (Step 0, Primary checkout), or the checkout "primary <path>" names. When that named checkout is a linked worktree, the root is its main checkout, the path of the first `worktree` line of `git -C "<checkout>" worktree list --porcelain`. It stays there in a worktree run and in a multi-repository run. No additional repository, no detached worktree and no named linked worktree holds a record.
2. The branch and `<branch-slug>` are set as SKILL.md, Record, says.
3. `steps.json` keeps the exact branch name.
4. `.reimagine/` goes into the file that `git -C "<checkout>" rev-parse --git-path info/exclude` names, never into `.gitignore`, and so does an untracked `.reimagine.json`. Read a path it prints that is not absolute against the folder git ran in, the one `git -C` names. Nothing under `.reimagine/` is ever staged, and no commit contains a record file.
5. Name a record file in a shell argument by its absolute path, for example `C:/src/app/.reimagine/loop/feat-68-4567-export/pr-body.md`.
6. A file outside the record is never overwritten by a record write.

## Files

All names are relative to the record directory. Copy the times in every file from the time (SKILL.md, The time).

| File | Written | Holds |
|---|---|---|
| `inputs.md` | Step 0.5, extended in Step 1 | One section per run, headed `## Run <n>: <start time>`. It holds the request with its time, the reading block, each ticket as fetched, and files and text inputs. On an existing record it also holds the branch state (An existing record). Every run's section holds verification notes, drift corrections, buildable status and the risk floor |
| `plan.md` | Step 2, extended in Step 3 | The plan, and a review log per round. A later run appends a section for its slices and its review log (An existing record). The sections above it stay as they are |
| `run.md` | From Step 0.5 on | The durable log, one section per run headed `## Run <n>: <start time>` (see below) |
| `steps.json` | Every step start and end | The completion record (see the next section) |
| `report.md` | Every terminal state | The report, compiled from `run.md` and never from memory. Every section is present. An empty one says "none". Rewritten each time |
| `handoff.md`, `audit-manifest.json`, `export-<id-slug>.md` | After the run's own commit | The typed handoff, the audit manifest and the export of each Azure DevOps or Salesforce ticket the manifest names (`handoff.md` in the skill). Rewritten each run. The loop never commits in order to write them |
| `pre-<n>.status`, `pre-<n>.patch`, `pre-<n>.hashes` | Before every implementer or fix call, and before a question from Step 3.7 on | `git status`, a patch and file hashes of the checkout, for comparing the checkout after each call and after a reply, and for restoring it. `<n>` is one more than the highest number among the record's `pre-*.status` files, or 1 when there is none. That makes it unique across checkouts and runs |
| `commit-<k>.txt` | Before each commit | The message of commit `<k>`, passed to `git commit` with `-F`. `<k>` is one more than the highest number among the record's `commit-*.txt` files, or 1 when there is none. That makes it unique across checkouts and runs |
| `diff.patch`, `diff-<slug>.patch` | Before a review that reads a patch | The review patch of the primary checkout, and of an additional repository named by `<slug>` |
| `pr-body.md`, `pr-body-<slug>.md` | Step 7.2, or the end of Step 6 on `other` | The pull request body, and the body for an additional repository |
| `comment-<n>.md` | Step 7, or the end of Step 6 on an Azure DevOps remote | The text of the pull request comment, one per comment. On an Azure DevOps remote, the full body to post as the first comment. `<n>` is one more than the highest number among the record's `comment-*.md` files, or 1 when there is none |
| `ticket-<id-slug>.md` | Step 7.4 | The comment text for one source ticket |
| `record-<id-slug>.md` | Step 7.4 | The ticket record attached to that ticket: its criteria with their evidence |
| `item-<k>.md` | Step 7.2 or 7.3, or on a run that ends `prepared`, before its body file is written (Step 7's opening, a denial before the first push, the end of Step 6 on `other`) | The body of the new ticket for open item `<k>`, its rank in the report's Open items, or the comment on the existing ticket that covers it; several items for one existing ticket share the file of the lowest `<k>`, a section each; a draft when nothing is filed |
| `item-<k>-record.md` | Step 7.2 or 7.3, or on a run that ends `prepared`, before its body file is written (Step 7's opening, a denial before the first push, the end of Step 6 on `other`) | The record attached to that ticket: the handoff context a later session needs; for several items on one ticket, one record under the lowest `<k>`, a section each |
| `scratch/` | When the run needs a file of its own | Files the run makes for its own use, such as a scratch project or a copy of a file to compare with (SKILL.md, Failure rules). Any run writes and rewrites them |
| `text-<k>.md` | Step 0.5 | One ad-hoc description, `<k>` numbered from 1 across runs, so the handoff can name it. A description whose text, after the credentials decision, equals an existing `text-<k>.md` is that input, and no new file is written |

The bodies, comment texts and ticket records (`pr-body*.md`, `comment-<n>.md`, `ticket-*.md`, `record-*.md`, `item-*.md`) are never committed.

Every record file that holds prose, `inputs.md`, `plan.md`, `run.md` and `report.md` among them, is written and appended with the file tool, never by a shell command, a script or a one-line program of the run's own. A command that carries a record's text can be refused as a post, and each one may prompt. An append is an edit that puts the new text after the file's last line. `steps.json` is written as item 8 of its section says. The patch files are written by `git diff --output`. The files `pre-<n>.status` and `pre-<n>.hashes` hold command output and are written with the file tool (`steps/4-build.md`, Implementer snapshots, item 1).

A refused shell call, one that runs a script the run wrote for it included, whose only effect would have been to write text into one of those prose files or into `steps.json` ends no run `blocked` (SKILL.md, Approval scope, rule 3). These files belong to the file tool, so making the write with it is no route around the refusal. The run makes it so, after the question that an instruction file's rule on refused calls asks for, where one does, a non-yes to which is a denial. It sends no such write through the shell again and logs the refused call in `run.md`. A write the file tool is refused is a denial.

No run rewrites a file a prior run wrote, except `steps.json`, `plan.md`, `inputs.md` and `run.md` (the last three appended). Also excepted and rewritten are `report.md`, `handoff.md`, `audit-manifest.json`, the exports and the files under `scratch/`.

The counters keep `pre-<n>`, `comment-<n>`, `commit-<k>` and `text-<k>` apart. The other per-run files (`diff*.patch`, `pr-body*.md`, `ticket-*.md`, `record-*.md`, `item-*.md`) take a run suffix from run 2 on. The suffix is `-run<n>` before the extension, with `<n>` the run's number, as in `diff-run2.patch`, `pr-body-run2.md`, `pr-body-app-infra-run2.md`, `ticket-68-run2.md` and `item-2-record-run2.md`. Within one run, a later write of the same file replaces it.

`run.md` holds, per run:

- The start time, the base commit, the start commit, the merge-base, the planning snapshot, and each HEAD that preflight switched away from.
- On an existing record: the run that was interrupted, if any, and the step it stopped in. Each step reused, and the step resumed at, with the reason.
- The ask-first rules found, with their files, and the `instructions` entries of `.reimagine.json`, quoted.
- Each question asked and each call denied, with its answer and the times before and after.
- The checks discovered, each with its source and its baseline result.
- Every edit made after Step 5.1's last full check run.
- The Step 5 pass and each CI repair pass: the final reviewer with its patch file and effort. The documents read and the search made at 5.3. Every finding with its bucket (`fix`, `defer` or `reject`) and its reason. A note that a review passed a line names the rule it was read against, since one rule passed says nothing of another. The fix batch with the result of the read. Each fix restored and deferred.
- Every launch, logged when it is made and not after its reply. The line gives the role and the slice where it has one. It gives the model and the effort the launch carried as fields, or that it carried none.
- Each skill read from its file because the host could not load it by name, with the file's path and the host's answer (SKILL.md, Tools).
- Every launch made once more without a model or an effort field, with its reason.
- The risk floor at each judgment, with the trigger that applied, and the Step 5 level, and each thing found that the change creates in order to remove it later, with what allows the removal and the release it must come after (`risk.md`, Risk floor).
- Every decision: the choice, the reason, the options weighed with why each was rejected, who decided (`user`, `plan confirmation`, `review` or `run`), and where it was published. A point the request states as settled against a ticket's own text (`steps/1-plan.md`, 1.4) is `run`'s until an answer of the user's to a question of the run settles it, and a yes to the plan settles none of them: only its numbered answer does (`steps/4-build.md`, 3.6).
- Each commit the run made (slice commits, the snapshot commit, CI repairs), as a line `- commit <full sha> <subject>`. A later run tells the loop's own commits from foreign ones by these lines alone.
- Each pull request the run opened, whose body it edited, or on which it commented, with the file it posted, and each ticket it commented on, with its file.
- Each open item with its outcome and evidence (`tickets.md`). Each ticket the run filed, commented on or attached a record to, as one line, written when its filing or comment returns and again when its attach does, `- ticket <ref> <new | existing | source> artifact <number | none>: <one line>`; a later run reuses the ticket and the artifact number by the latest line for a ticket. A draft is a line `- draft <file>: <one line>`.
- The budget in force and every change to it, and every time taken.
- Each shell write to the record that was refused, with the tool that made the write in its place.

## steps.json

`steps.json` is the only record of completion. `run.md` is the narrative.

```json
{
  "recover": "After a compaction, or when you cannot account for your state, stop. Before any other action read the loop skill's SKILL.md again and make the reads its Compaction recovery section names.",
  "branch": "feat/68-4567-export",
  "tickets": ["github:owner/app#68", "ado:org/project#4567"],
  "runs": [
    { "n": 1, "started": "2026-10-14T18:02:11Z", "ended": "2026-10-14T19:40:02Z", "state": "done", "prs": ["github:owner/app#73"] },
    { "n": 2, "started": "2026-10-15T09:00:40Z", "ended": null, "state": "running" }
  ],
  "steps": {
    "0": { "status": "complete", "run": 2, "started": "...", "ended": "...", "inputs": { "base": "<sha>", "head": "<sha>" }, "outputs": ["inputs.md", "run.md"] },
    "1": { "status": "complete", "run": 1, "started": "...", "ended": "...", "inputs": { "github:owner/app#68": "2026-10-14T17:55:02Z" }, "outputs": ["inputs.md"] },
    "4": { "status": "running", "run": 2, "started": "...", "ended": null, "inputs": { "plan.md": "<hash>" }, "outputs": [], "slices": { "export-api": { "status": "complete", "run": 1, "tickets": ["github:owner/app#68"], "commit": "<sha>" }, "export-docs": { "status": "running", "run": 2, "tickets": ["ado:org/project#4567"] } } }
  }
}
```

1. `branch` is the exact branch name. `tickets` lists the normalized id of every ticket and file input any run of the record took, in the order first taken. They are `github:<owner>/<repo>#<n>`, `ado:<org>/<project>#<n>`, `sf:<case number>`, `file:<absolute path>`. Text inputs are not listed. Nor is a context file, which is no ticket (SKILL.md, Reading the request). Step 0.2 finds a record by these ids.
2. `runs` has one entry per run: `n`, `started`, `ended` (`null` while the run is open), `state` (`running`, then the terminal state, or `interrupted` when a later run finds it still open), and `prs` on a run that opened a pull request with `gh pr create`: one `github:<owner>/<repo>#<n>` for each repository where it opened one. Only the run that opened a pull request lists it; a run that edits or comments on one names it in `run.md`. A pull request that some entry's `prs` lists is this loop's own, so a later run may edit its body; any other pull request gets only a comment, asked for first (`steps/7-publish.md`, 7.2). An entry written with `pr`, one reference, is read as a `prs` list that holds it.
3. `steps` has the keys `"0"` to `"7"`. Each entry has `status` (`running`, `complete`, `failed` or `skipped`), `run` (the run number that last wrote it), `started`, `ended`, `inputs` (see item 5), and `outputs` (file names). Step `"4"` also has `slices`, keyed by slice name, each with its own `status`, `run` (the number of the run that built it, which a later write of its `commit` or `files` leaves as it is), `tickets` (the ids of the inputs it serves, from `plan.md`: normalized ids, and `text-<k>.md` for a description) and, once committed at Step 7.1, its `commit`. A slice that a run built to `complete` and did not commit also has `files`, and a slice that is `failed` or `running` has none, so its partial edits never count as committed. The run writes `files` when the slice's review ends with no blocking finding open (`steps/4-build.md`, 4.4), so a run that is stopped before it ends has recorded the slices it finished, again after each later edit it makes to one of the slice's paths, and when it ends (SKILL.md, Final report handling): each path the slice owns, relative to its checkout, mapped to the output of `git -C "<checkout>" hash-object -- <path>`, the working copy with the checkout's filters applied, or to `deleted` for a path the slice removed. The slices of every run stay in the map.
4. Hashes of record files are `git -C "<checkout>" hash-object --no-filters -- <absolute path>`.
5. Each step records its inputs, and every start recomputes them:
   - `"0"`: `base`, the base commit, and `head`, the branch tip Step 0.2 found, or `none` for a branch that does not exist yet.
   - `"1"` and `"2"`: one key per input the step takes up. That is every input of the run that is not done (An existing record). Each key is its normalized id, or `text-<k>.md` for a description. The value is the input's version. GitHub issue: its `updatedAt` from `gh issue view <n> --json updatedAt`. Azure DevOps work item: its `rev`. Salesforce case: its `SystemModstamp`. File or description: the hash of the file or of its `text-<k>.md`. A version the tool does not give is `unknown`, which equals nothing, so the step runs.
   - `"3"` and `"4"`: `plan.md`, by its hash. Step 3 writes the hash again with its `complete` entry, since its review log changes the file.
   - `"5"`, `"6"` and `"7"`: `plan.md`, by its hash, and `head`, the output of `git -C "<checkout>" rev-parse HEAD` in the checkout in use.
6. Write an entry as `running`, with its inputs, when the step starts. Write it `complete` only after every output exists. Mark a step you do not take `skipped` (Step 7 in a plan-only run, for example). Mark a step that ended without its outputs `failed`. A step reused by Reuse and resume keeps its entry as it is.
7. In Step 0 the entry is written at the end of 0.5, once `inputs.md` exists, and marked `complete` at 0.6.
8. Write the whole file each time with the file tool, keeping every entry you did not change. No command, script or helper of the run's own changes a field of it.
9. Only you write `steps.json`. An implementer never does.
10. `recover` is the first key and holds the sentence the example shows, word for word. Every write keeps it. It sends a session that opens this file without that section in mind to Compaction recovery in SKILL.md, which alone names the reads.

## An existing record

Follow this section at Step 0.2, after the branch has been fetched and checked there, whenever the run's record directory exists, however Step 0.2 found it. Hold every result in memory until Step 0.5. Step 0.5 writes them.

1. Read `steps.json`. A `branch` that differs from this run's branch is a slug collision: end preflight `blocked`, naming both branches. On `github`, a pull request that a `runs` entry lists in `prs` and that Step 0.2 item 7 does not list among the open pull requests of its own repository means the record's work is finished (merged or closed): end preflight `blocked`, in a plan-only run too, naming the pull request with its state from `gh pr view <n> --json state` and the "on branch <name>" form that starts a new branch for the request.
2. This run's number `<n>` is one more than the highest `n` in `runs`. A `runs` entry whose `ended` is `null` belongs to a run that was interrupted. At Step 0.5 write its `state` as `interrupted`, leave `ended` as `null`, and name in this run's `run.md` section the step it stopped in. That step is the one whose entry has `status` `running` and that run's number, else the step after its last `complete` one.
3. Find the branch tip `<tip>`, the commit the run plans at. When the branch exists, it is Step 0.2's start commit. `<tip>` is `refs/remotes/<remote>/<branch>` when the branch exists on the remote. That is because Step 0.2 item 4 holds a local branch at or behind it and items 5 and 6 fast-forward it there. It is the local branch when the branch exists only locally. The same holds when Step 0.2 item 5 plans at the local tip without fast-forwarding it (a plan-only run already on the continued branch). A plan-only run reads the tip by its ref, since it never switches the checkout. When the branch exists neither locally nor on the remote, as after a plan-only run, there is no tip. Step 3.7.2 creates the branch, every input is open, and items 4 and 5 list nothing.
4. Take the merge-base, `git -C "<checkout>" merge-base refs/remotes/<remote>/<base> <tip>`, with `<base>` the base branch of Step 0.2, and list the commits on the branch with `git -C "<checkout>" log --reverse --format='%H %an %s' <merge-base>..<tip>`.
5. Mark each commit. It is the loop's own when a `- commit <full sha> <subject>` line in `run.md` names its full sha. Note the run whose section holds the line. A sha that `run.md` names anywhere else, such as the base commit, a head or a planning snapshot, does not count. Every other commit is foreign: made by hand, by another tool, or by someone else.
6. Judge each input of this run `done` or `open`. An input is done when `plan.md` names at least one slice that serves it and every such slice has a `commit` in `steps.json` that is on the branch (`git -C "<checkout>" merge-base --is-ancestor <commit> <tip>` passes), and its text is the text it was last planned from: a ticket's title and the fields that say what it asks for (a GitHub issue's body), or a file's text, as this run records them equal the copy in the `inputs.md` section of the latest run whose part of `plan.md` holds the input. An input whose text changed is open, and the run takes it up as item 9 says. A slice is open when `plan.md` holds it and it has no such commit. A slice whose commit is on the branch is never built again. A slice with no `commit` whose `files` all match the tip (for each path, `git -C "<checkout>" cat-file -e "<tip>:<path>"` succeeds, since a path the tip lacks would hash as the empty blob, and either the recorded hash equals `git -C "<checkout>" rev-parse "<tip>:<path>"`, the blob as committed, or the checkout is at the tip (the output of `git -C "<checkout>" rev-parse HEAD` equals `<tip>`), `git -C "<checkout>" status --porcelain -- <path>` prints nothing, and the recorded hash equals `git -C "<checkout>" hash-object -- <path>`, the working copy as it is now with the checkout's filters applied, so that both hashes pass the same filter, which covers a blob that keeps CRLF endings in a checkout that converts; each command is its own call with no pipe, and where the checkout is not at the tip only the first comparison applies; and a `deleted` path is absent at the tip) was committed outside the loop, as when the user ran the commands of a `prepared` run: it counts as committed, and at Step 0.5 its `commit` becomes the newest commit at the tip that touches its paths, `git -C "<checkout>" log -1 --format=%H <tip> -- <paths>`, which stays foreign in the Branch state list.
7. At Step 0.5, write into this run's section of `inputs.md` a `### Branch state` list: the merge-base; each commit, oldest first, as `- <sha> <subject> (<author>): own, run <m>` or `- <sha> <subject> (<author>): foreign`; and each input as `- <id>: done (<commit sha>, ...)` or `- <id>: open`. Every diff review and every changed-lines count uses the merge-base with the base branch, so the foreign commits are reviewed with the loop's own whenever Step 5 runs. A pull request opened on this branch lists these commits (Step 7.2).
8. No new work: every input of the run is done and no slice serving them is open. Step 0 completes. Steps 1 to 4 are reused whatever their inputs, and Step 5 with them when its entry is `complete` and its `run` is no lower than the `run` of any slice in `slices` that has a `commit` or that item 6 counts as committed, which says that a final review read every slice; log `Steps 1 to 5 reused: no new work` in `run.md`. Otherwise no final review read every slice, as after a run that was stopped in Step 4 and whose slices were then committed by hand: 4.5 and Step 5 run before Step 6, Step 4's entry staying as it is, and the log line names Steps 1 to 4. Step 3.7 runs its items 3.7.2 and 3.7.4 (Reuse and resume, item 7), and Step 6 runs in full; it, and a Step 5 that runs, compare any failure with the baseline that the last run to reach Step 3.7.3 recorded. The record's work is published when the run that last wrote Step `"7"` in `steps.json` (its `run`) ended `done`, no slice in `slices` that has a `commit`, or that item 6 counts as committed, has a `run` above that run's, and on `github` Step 0.2 item 7 found one open pull request on the branch, whoever opened it. With no Step `"7"` entry it is not published.
   - Published, and `run.md` logs no Step 5 or Step 6 fix in this run: write Step 7 `skipped`, commit nothing, push nothing, post no comment on the pull request or on any ticket, rewrite `report.md`, and end `done`. Edit no pull request body, except this loop's own when the tip is a commit no run made and `run.md` logs no body for it, as after a fix pushed from outside the loop: write that body again as Step 7.2, item 1, does, and log it. When the tip is a commit no run made, first read `ci-watch.md` and carry out its items 1 to 4 for the branch's open pull request, with the tip in place of the last pushed sha and no two-minute wait, since no run pushed it; a result that is not green or not applicable ends the run `blocked`, with no repair.
   - Not published, as after a run that was interrupted or ended `blocked` or `prepared` at or before Step 7, or Step 5 or Step 6 made a fix: Step 7 runs in full whatever its entry holds, as `steps/7-publish.md` says. Step 7.1 finds every slice committed and commits a Step 5 or Step 6 fix on its own, 7.2 pushes what the remote lacks and opens or updates the pull request, 7.3 watches CI, and 7.4 comments on each ticket that no run's `run.md` section logs a comment on.

   A plan-only run with no new work ends `plan-only` and names the existing `plan.md`.
9. Otherwise the run continues the record. Step 1 verifies only the open inputs, and a done input keeps the notes of the run that verified it. Step 2 appends to `plan.md` a section `## Run <n> slices` with the open inputs and their slices. It holds none for an input whose new text the branch already meets. A prior run's open slice stays in its own section and is built in this run. Step 3 reviews the whole plan with this run's section named as the part to review, and appends its review log. Step 4 builds only the open slices. Step 5 reviews the whole diff from the merge-base. Step 7 publishes as `steps/7-publish.md` says for a continued branch.
10. Steps 1 to 7 then follow Reuse and resume.

## Reuse and resume

1. Step 0 runs in every run, and so does its clean-tree check. A run stopped during Steps 4 to 6 leaves its edits uncommitted, so the rerun ends `blocked` at Step 0.3 naming them, and never stashes, resets or cleans. The `pre-<n>` snapshots show what each call changed. The report of that stop gives the commands that commit the slices the interrupted run finished (`report.md`, Blocked, stopped or prepared). The run after them builds only the rest.
2. From Step 1 on, at the start of each step and before its entry is written, recompute the step's inputs (steps.json, item 5). Reuse the step when all of these hold. Its entry is `complete`. Every file its `outputs` lists exists. Every recomputed input equals the recorded one. Every step before it in this run, from Step 1 on, was reused. Step 4 also needs every slice in its `slices` that serves an input of this run to have a `commit` on the branch. The test is in An existing record, item 6. The reason: an uncommitted slice was built into a working tree that Step 0.3 has since found clean.
3. A reused step is not run, and its entry stays as it is. Log `Step <k> reused (entry of run <m>)` in `run.md`.
4. The first step that is not reused is where the run resumes. Log `resumed at Step <k>` in `run.md` with the reason: no entry, an entry that is not `complete`, a missing output, or the input that changed. That step and every step after it run, and each writes its entry with this run's number.
5. Within Step 4, a slice whose commit is on the branch is skipped. Only open slices are built.
6. A run with no new work (An existing record, item 8) reuses its steps by that item, not by this section.
7. Step 3.7 sets up the checkout of each run that builds or checks, so it runs also when Step 3 is reused. When Step 3 is reused in a run that is not plan-only, read `steps/4-build.md`. Then run Step 3.6 (when the request says "confirm the plan") and Step 3.7 before Step 4. Step 3's entry stays as it is unless a revision gives Step 3 a round. On the no-new-work path (An existing record, item 8), run only 3.7.2 and 3.7.4, then go on as that item says.

## Never rewrite

The loop never force pushes, rebases, resets or amends, on a new branch or a continued one. Fast-forwarding a local branch to the remote head belongs to Step 0.2 alone. Before every push, Step 7.2 reads the remote head with `git -C "<checkout>" ls-remote`. A head that differs from the one Step 0.2 fetched, or exists where Step 0.2 found none, or for a CI repair differs from the last sha this run pushed, ends the run `blocked`.

## Commit snapshot

With `.reimagine.json` `commit: true`:

1. A run that publishes commits a snapshot at Step 7.1, after its slice commits and before its first push. It writes `docs/runs/<branch-slug>/plan.md`, a copy of the record's `plan.md`, and `docs/runs/<branch-slug>/report-<n>.md`, the report filled as at a terminal state but with the terminal state `publishing`, in its external form (item 3), where `<n>` is this run's number and `<branch-slug>` the record's slug. Stage the two paths by name and commit them alone, as `docs(runs): record the plan and report of run <n>`, with a body that says the repository keeps a snapshot of each run. Log it in `run.md` with its `- commit` line, like every commit of the run.
2. A run that publishes nothing (no new work on published work, `plan-only`, `prepared`, or `blocked` before its first push) commits no snapshot.
3. The external form of the report keeps, in this order: the header without its Record, Worktree, Repositories, Handoff, Gate and Audit lines, which name local paths; What changed; Checks; and Blocked, stopped or prepared. It leaves out Attended or unattended, Risk, Decisions, Decisions for you, Findings rejected and why, Open items, and Log. Like every published text (`pr-body.md`), it names no model, agent or tool and no local path; a check's directory is written relative to the repository root.
4. The report is not posted on the pull request: the run posts what it posts without `commit: true`.

## Redaction

1. After the answer `drop` at Step 0.1a, every record file carries a marker in place of each match. The marker is the one the echo prints for it (SKILL.md, Reading the request).
2. Scan each patch file git writes (`diff.patch`, `diff-<slug>.patch`, `pre-<n>.patch`) the same way as soon as it is written. Replace each match by its marker with the file tool, before any agent is given the file's path and before the next step reads it. Scan a live diff the run compares with a snapshot's patch the same way, and read each match as its marker, before the comparison (`steps/4-build.md`, Implementer snapshots, item 3).
3. Whatever the answer, and when the scan matched nothing, every text that leaves the run is scanned the same way before it is written: the pull request title, every commit message, the bodies and comment texts, the ticket and item records, the committed snapshot, the handoff and the manifest.
4. After `keep`, nothing else is redacted. `keep` covers the local record and the agents' briefs alone. Do not read the original values back from the record to answer a question. The session holds them.

Return to the item of `steps/0-preflight.md` that sent you here.
