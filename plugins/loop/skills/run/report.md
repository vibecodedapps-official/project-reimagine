# The report

Read this file at every terminal state (`done`, `plan-only`, `prepared`, `blocked`, `stopped`), after the record's `handoff.md` when the run has its own commit and before you print the report.

Fill every section from `run.md` (and from `inputs.md`, `plan.md` and `steps.json` where a section names them), never from memory. An empty section says `none`; you never drop a section.

Where the report goes:

- Before Step 0.5 the report is printed only. The tree may be dirty and `.reimagine/` may not be excluded yet, so you write nothing. The report names the preflight item that failed and the fix.
- From Step 0.5 on, write the report to `report.md` in the record, rewriting the file at every terminal state, and print the same text.

Where a host shows only the last message of a run, the header alone must let a reader find the record: the record path, the terminal state and the pull request link are in the header, not only in the sections.

## Template

```
# loop report

- Run number: <n>
- Branch: <branch name | none created (a run would use <name>)>
- Record: <absolute path of the record directory>
- Terminal state: <done | plan-only | prepared | blocked | stopped>
- Caller: <the file, or the skill, whose later steps follow this report | none>
- Host: <github | other (<hostname>)>
- Run budget: <minutes> (<request | .reimagine.json | default | session instruction | plan confirmation>)
- Base commit: <sha | none>
- Merge-base: <sha | none>
- Worktree: <absolute path; remove with `git -C "<primary>" worktree remove <path>` | none>
- Repositories: <primary: <absolute path>, base <remote>/<branch>, pull request <link | none>; also edit <absolute path>, base <remote>/<branch>, pull request <link | none>; ...>
- Pull request: <link per repository | none; for a continued branch, the pull request commented on>
- CI state: <green | not applicable (<reason>) | pending | failed | not reached>
- Handoff: <absolute path of handoff.md | not written: <reason>>
- Gate: <`/gate the manifest "<absolute path of audit-manifest.json>"` (the command needs the gate plugin) | not suggested>
- Audit: <`/audit:run "<absolute path of audit-manifest.json>"` (the command needs the audit plugin) | `/audit:run "<absolute path of audit-manifest.json>"` after a gate run whose verdict is `pass` or `pass-with-deferred` (the command needs the audit plugin) | not suggested>

## Attended or unattended

## Risk

## What changed

## Decisions

## Findings rejected and why

## Checks

## Open items

## Decisions for you

## Blocked, stopped or prepared

## Log
```

## Header

- Branch: when no branch was created (preflight failed, `plan-only`, or `stopped` before a branch), write `none created (a run would use <name>)` with the predicted or given name.
- Caller: the `caller` of this run's entry in `steps.json`, else `none`. Before Step 0.5 it is the skill or file that started the run as one step and has steps of its own after it. A skill that started the run as its last act is no caller. Where the line names one, it says that the caller's later steps follow this report.
- Run budget: the minutes in force and their source, in the order of precedence: request ("budget <n> minutes"), `.reimagine.json` `timeouts.run`, session instruction, else the default (240); `plan confirmation` where an answer there set it (`steps/4-build.md`, 3.6).
- Worktree: the path of the detached worktree with its `git -C "<primary>" worktree remove <path>` line, `<primary>` being the primary's absolute path, or `none`. The handoff names the worktree as the repository, so the worktree stays until the audit has run.
- Repositories: the primary first, then each "also edit" path in request order, each with its base and its pull request.
- Pull request: a link per repository, or `none`. On a continued branch, name the pull request the run commented on. A pull request this run opened as a draft is called a draft, with `gh pr ready <n>` as the command that marks it ready for review.
- CI state: `green`, `not applicable (<reason>)` only as `ci-watch.md` item 4 allows it, `pending`, `failed`, or `not reached` when Step 7.3 never ran, as on a `prepared` run.
- Handoff: the absolute path when `handoff.md` was written, else `not written: <reason>`, for example `not written: no commit from this run`.
- Gate: when the handoff was written and the change has 500 or more changed lines (added plus deleted, from `git -C "<checkout>" diff --numstat <merge-base>...HEAD` in each repository, summed), write `/gate the manifest "<absolute path of audit-manifest.json>"` in a code span, since the gate then reviews the bundle of every repository and updates the manifest the Audit line names, and add the note that the command needs the gate plugin. Otherwise write `not suggested`.
- Audit: when the handoff was written and the work spans more than one repository or more than one ticket, or the Gate line suggests the gate, write the `/audit:run` command with the absolute manifest path in a code span. When the Gate line suggests the gate, write the words after a gate run whose verdict is `pass` or `pass-with-deferred` after the code span, so the audit runs on the converged pull request. Add the note that the command needs the audit plugin. Otherwise write `not suggested`.

## Sections

### Attended or unattended

State the mode: attended when the run asked a question and a reply came; unattended when the permission level the session states approves every action the run took; otherwise not known, since the host does not show a session the approval prompts for its tool calls. A denied call does not settle the mode, since a refusal need not say whether a person or the permission level gave it, and neither does the way the session was launched: list each denied call beside the mode, with what its refusal said. A prompt counts as seen only when the run asked it as a question, and the section never says that no prompt occurred because none was seen. List the prompts the Step 0.1 permission statement predicted and Step 0.6 saw, each with how it was answered; the questions predicted and not asked; the prompts seen and not predicted. A predicted approval prompt is listed as not visible to the session, never as not seen. For each question the run asked, give the wait from question to reply (question waits are outside the run budget).

### Risk

- The floor trigger that applied, or `none`. When an edit touched a sensitive area and did not trigger the floor, say why (an incidental edit).
- The effort hint, the effort in force for reviewers, and the final reviewer's effort (`risk.md`).
- Every launch made again without a field, made with no effort field where these rules give it an effort, or made with no model named after a tool error, with its role, the field and the reason.
- The `.reimagine.json` `models` in force, and the values the run reported and ignored.

### What changed

Per input: the completion status (`complete`, `partial`, `blocked` or `not started`); a ticket whose comments could not be read, named so; the changes made, a defect fixed that no input names among them; each acceptance criterion with its evidence; each test the run added that no run showed failing with the change it guards undone, or showed failing only on another check, as not shown, with the reason; the drift corrections.

### Decisions

Each decision: the choice, the reason, and who decided: `user`, `plan confirmation`, `review` or `run`. Then the Step 5 pass and each CI repair pass, of the final reviewer, with its effort, its patch file, and its result. An agent's report is never cited as approval.

### Findings rejected and why

Each rejected finding with its source (a plan review round, the Step 5 pass or a CI repair pass) and the reason for the rejection.

### Checks

- Run: the command, its source (`.reimagine.json`, a manifest, a CI job) and the result.
- Not run: the exact command, the directory and the reason. A not-run check always has its command.
- Deferred to CI: the check with its job name.
- Not searched: a test repository an instruction source names that has no checkout on disk (`steps/4-build.md`, 5.3).
- None found: where the run's discovery gave no local check and no `checks` key names one, say that the run built with no local check, per repository where there are several, and that `checks` in `.reimagine.json` names the commands.
- Blind to the run's edits: a `checks` command that reads commits and not the working tree, where it ran on edits the run had not committed. Its Run line says, beside the result, that the command could not fail on them.
- Failing at baseline: the evidence (test names, not counts) and whether it still fails. A baseline match carries that evidence.
- Write `denied` only for a refused permission.

### Open items

Each open item with what became of it: settled, with its evidence, or where it was already resolved; filed, with the ticket link, new or existing, and whether its record was attached, or that it was not attached and why; a draft, on any run, with its files and the command that files it; or put to the user; on a run that ended `blocked` or `stopped` before `tickets.md` was read, open, with its description and why it is owed, for a later run on the branch to settle. Then the notes: deferred findings that are not open items, with their reasons (`tickets.md`).

### Decisions for you

Each decision in full: the assumption every option shares, each option, the recommendation first, and what would overturn it; or `none`. A point the request states as settled that a ticket's own text holds open, and that no answer of the user's settled, is one, with both texts (`steps/1-plan.md`, 1.4).

### Blocked, stopped or prepared

For `done`, write `none`. For `plan-only`, write `not run` and give the absolute path of `plan.md`.

For `blocked`, `stopped` and `prepared`:

- What is blocked, or the question with both positions.
- The steps not done.
- Where the work is: the local branch, the pull request link, and each repository's HEAD before preflight or Step 3.7.2 switched it.
- What would unblock it, with the rerun text for a repository gate ("also edit <path>").
- A budget that expired, with its value and the step it expired in, and for the check budget its rerun text (`steps/4-build.md`, 6.1); or the budget the plan does not fit, with the time used, the estimate and the rerun text (`steps/4-build.md`, Budget estimate).
- What was already pushed.

For `prepared`, also give the branch, the commit state, each draft ticket with the command or tool that files it (the Open items section), the instruction to add each filed ticket to the body's Follow-ups before publishing, and the exact commands in order:

1. `git -C "<checkout>" add <paths>`, with the paths of the slices that have no `commit` in `steps.json` and the fix paths of Step 7.1; left out, with the next item, when Step 7.1 committed all of them
2. `git -C "<checkout>" commit -F <record>/commit-<k>.txt`, with the message written to that file with the file tool first (`<k>` as `record.md`, Files, says)
3. `git -C "<checkout>" push -u <remote> <branch>`
4. `gh pr create --title "<title>" --body-file <absolute path of the body file> --base <base> --draft`, with `--head <branch>` on a continued branch and without `--draft` where `steps/7-publish.md`, 7.2, leaves it out; for a continued branch with one open pull request, `gh pr comment <pr> --body-file <absolute path>` instead, preceded by `gh pr edit <pr> --body-file <absolute path of the body file>` when this loop opened that pull request; each `gh` command runs in the checkout (change to it in the same shell call, in a form that runs nothing when the change fails, which in PowerShell is `Set-Location -LiteralPath "<checkout>" -ErrorAction Stop; <command>` and never `;` alone), and a title holds no backtick, `$` or double quote; on a non-GitHub host, in place of a `gh` command, the title, the source and the target branch, the absolute path of the body file to paste as the pull request's description, the absolute path of the `comment-<n>.md` file to post as its first comment when there is one (with several repositories, each file with the repository it goes with), and the note that the pull request opens, and its work items are linked, with that host's own tooling.

For `prepared`, where the Handoff line reads `not written`, say after the commands that `/audit:handoff`, run in this session once the commit is made, writes the handoff an audit reads as claims, and that the command needs the audit plugin; where the run recorded a local check, say also that a gate run on the branch takes the checks as `checks <command>; <command>` in its request, with the commands filled in.

For a `blocked` run that left slice edits uncommitted in the tree, as after a block in Step 4, also give the exact commands, in the form of `prepared`: `git -C "<checkout>" add <paths>` with the paths of each slice whose `status` in `steps.json` is `complete`, one line per slice, and one more for the paths `run.md` logs as edited by a Step 5 or Step 6 fix in the files of a slice committed before, which `git status` still lists; `git -C "<checkout>" commit -F <record>/commit-<k>.txt`; and `git -C "<checkout>" push <remote> <branch>` when the branch exists on the remote, since the rerun's Step 0.2 stops on a local branch ahead of its remote; say that this push sends those slices to the branch's pull request, where one is open, and, where no completed Step 5 read them, before their final review, which the rerun makes. Say that a rerun then finds those slices committed by their files (`record.md`, An existing record, item 6) and builds nothing again for them, except in two cases in which it reads a committed slice as open and builds it again: a path whose blob was committed with CRLF endings in a checkout that converts line endings, when the rerun's checkout is not on the branch at its tip, and a record whose `files` the source's loop wrote, as it hashes the bytes, where the commit converted the line endings. Each other slice whose edits are in the tree is named as not done with its paths, which are left out of the commands; say that the rerun's Step 0.3 stops on them until they are committed, restored or moved out of the tree, a new file the run marked with `git add -N` needing `git -C "<checkout>" restore --staged -- <path>` as well, and then builds the slice again, since its partial edits would otherwise count as committed. With several repositories, give the set per repository, with that repository's checkout as `<checkout>`.

A run that Step 0.3 ended on the edits an interrupted run left, the run whose `runs` entry has `ended` as `null`, gives the same commands, and says the same of them, from that run's `slices` and its section of `run.md`, the commit as `git -C "<checkout>" commit -F <file>` with a message file the user writes, since the run writes nothing before Step 0.5, and names that run and the step it stopped in. There a slice counts as `complete` only where it has `files` and each of its paths still hashes to them, `git -C "<checkout>" hash-object -- <path>` for the working copy and `deleted` for a path that is gone; any other slice, and any other path in the tree, is named as not done. Where HEAD is not the record's branch, name the branch and give no command.

### Log

The implementer per slice and the model its launch named, or that it named none; the rounds used in Steps 3 and 4, and the Step 5 passes; the CI repair cycles; the elapsed time against the run budget, without the question waits; each shell write to the record that was refused and made with the file tool. On `done` or `plan-only`, the Log also names each HEAD that preflight or Step 3.7.2 switched away from. Copy times from the time recorded in `run.md` (SKILL.md, The time); compute nothing from memory.

## Rules

- The report has exactly one terminal state, one of the five.
- Name every launch made again without a field. Give each rejected finding with its reason. Give each baseline match with its evidence.
- For `plan-only`, the What changed, Checks and Blocked sections say `not run`, and the plan path is given.
- For `blocked` and `stopped`, nothing is published after the state.
- The report may name models, agents and tools, because it stays in the record. Nothing is posted from it.
- With `commit: true`, `record.md`, Commit snapshot, says which sections the committed form keeps.

Return to Final report handling in SKILL.md.
