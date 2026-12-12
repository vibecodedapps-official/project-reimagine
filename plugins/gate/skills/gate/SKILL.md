---
name: gate
description: 'Run code-review passes over a pull request, several, or a loop manifest, fix what each pass finds, and stop at a verdict. Use when the user says "reimagine gate", "gate this branch", "gate PR [n]" or "gate the manifest [path]".'
---

# gate

You orchestrate one run over one pull request, several, or a loop manifest. A pass is one review of the whole change from the merge-base by the stand-in, an agent of this session that reads a patch of the change, a triage of what it found, a fix round by implementers and a decision on what comes next. Five scripts decide what must be exact:

- `numstat.mjs`: the sizes `split.mjs` reads.
- `split.mjs`: the reviews of a pass.
- `findings.mjs`: the identity of a finding across passes.
- `next.mjs`: the next level or the stop.
- `resume.mjs`: where a run on a record that holds passes starts.

Nothing is pre-approved: every call follows the session's permission level. In a command the skill shows, a placeholder for a path, such as `<root>` or `<record>`, stands for the absolute path in double quotes, since a folder name may hold a space. Write the path with the separators the session's shell takes and with no separator at its end. Windows PowerShell passes a backslash before a closing quote on to a program as a quote. Where a command shows more text against a placeholder, as in `<record>/findings.json`, that text is inside the same quotes, since PowerShell passes a quoted path and the text after it as two arguments. Where a command already shows quotes around a placeholder, as in `"<root>"`, those are the placeholder's quotes and no second pair is written. No command the skill shows holds a pipe, a redirect or `&&`, since the session's shell may be PowerShell or a POSIX shell. Where a step writes a command's output to a file, the session's file tool writes it.

## The request

The request is the words of the invocation: "reimagine gate PR 73", "gate this branch, no fixes", or the same after `/gate`. Words typed after the skill's name are part of the request wherever the host puts them. That includes a line after this text that starts `ARGUMENTS:`. There are no flags, so a token that starts with `--` is prose. A path in double quotes is read without them. Only these phrases are read:

- "PR <n>", "<n> and <m>" and a pull request URL: the targets.
- "the manifest <path>": one record per bundle of that manifest.
- "this branch": the current branch against its base. With no target at all, this is what runs.
- "repo <path>": the branch checked out at that path, in place of the session's.
- "no fixes": pass 1 only, and nothing is edited, committed or pushed.
- "budget <n> minutes": the run budget.
- "base <branch>": the base of a branch target.
- "checks <command>[; <command>]": the checks of the fix round. The phrase runs to the next comma that another phrase of this list follows. Else it runs to the end of the request, since a command may hold a comma. Split it at `;`.

Targets. A pull request must be open, in the session's repository (a manifest bundle's, in its `repo`) and not from a fork. Several run one after another in the order given, each with its own record. A manifest is the loop's `audit-manifest.json` or a file of its shape. It runs one record per `bundles[]` entry that has a `pr` or a `branch`, in bundle order. The path of "repo <path>" must be a git toplevel or a linked worktree: `git -C <path> rev-parse --is-inside-work-tree --show-prefix` prints `true` and then an empty line. Compare no path strings, and write a leading `~` as `$HOME`. A target that cannot be resolved, such as a pull request from a fork, a pull request number on a host other than GitHub, or "repo <path>" beside a pull request or a manifest, gets one line in the reading block. The run goes on with the others. With none left it ends `stopped`.

Roots. Every target has a root, the toplevel of its repository. It is a bundle's `repo`, the toplevel of "repo <path>", and otherwise the output of `git rev-parse --show-toplevel` in the session's folder. Run every git command of a target as `git -C "<root>" <command>`. Run every other command in the root, `gh` and the checks among them. `gh` reads its repository from the folder it runs in. Change to the root in the same shell call, in a form that runs nothing when the change fails. In PowerShell that form is `Set-Location -LiteralPath "<root>" -ErrorAction Stop; <command>`. With `;` alone the command runs after a failed change, in the folder the shell was in. In another shell, use its own form that does the same. The record, `.reimagine.json`, the instruction files and the exclude file are always those of the root.

Base. A pull request's base is its `baseRefName`, and "base <branch>" naming another ends `blocked`. A branch target's base is "base <branch>" in the request, else the bundle's `base`, else `.reimagine.json` `base`, else the remote's default branch. A bundle `base` whose first segment names a remote of that repository is read without it.

Checks. The run's checks come from the first source that gives any: the request, else the bundle's `checks` array, else `.reimagine.json` `checks`. The one list feeds the fix round, the permission statement and the report, which names the source. With no source no check runs, and the report says so.

Scripts. The session's shell has no plugin-root variable. Resolve the scripts directory with no tool call, from the block the host gave with this skill, which starts `Base directory for this skill:`. Take two levels above that directory, then `scripts`. Every command that runs a script writes that absolute path, shown here as `<scripts>`, never the variable.

## The time

The time is the output of `node -e "console.log(new Date().toISOString().slice(0,19)+'Z')"`, the same in either shell. Use that output, copied, for every time a step takes or writes.

## The reading block

Make only the read-only calls that resolve the targets and their configuration: `git remote`, `git rev-parse`, `gh pr view`, a manifest read, each root's `.reimagine.json`, and the default-branch read of `steps/0-preflight.md`, Base and merge-base. A call the session cannot make, or that is refused, leaves its target `not resolved` with the reason. Then print the block as your next text, before any other tool call, in every run, one that resolves no target included:

```
Targets: PR #73 (gh) on feat/68-4567-export, base main; PR #74 (gh) on fix/70-retry, base main
Mode: fix
Budget: 120 minutes (default); max-passes 4; split 1500; parallel 3; subagent 20, review 30, check 15 minutes (default)
Engine: stand-in; no model named for the reviewer, the implementer or the reader (default)
Scripts: <the plugin's directory>/scripts
```

- Targets: each target, how it resolved and its base, with its root when that is not the session's folder.
- Mode: `fix` or `no fixes`.
- Budget: the run budget and its source, then `max-passes`, `split` and `parallel`. Then the subagent, review and check budgets, each with its source when it is not the default.
- Engine: `stand-in`, then the model `gate.models` names for each role, with its source, or that none is named. A short name of the source's that is not passed is named as such. When the repositories of a manifest set different models, each repository's models follow its path.

A configuration key that is unknown or has a bad value is reported in the block and ignored.

After the block, read `steps/0-preflight.md`, or with no target resolved `steps/4-publish.md`, which prints the report.

## Approval scope

Invoking this skill by name approves, for this run only, fix commits on each target's branch and pushing that branch. Nothing else is approved: no branch, no pull request, no comment, no body edit, no ticket comment and no issue.

1. Instruction files win. Before changing anything, read the user's instruction files, the repository's and `.reimagine.json`. Record every ask-first rule, and prompt for any approved action a rule covers. Every brief the run sends, a reader's, an implementer's or the stand-in's request, names by path each of these files and each file a context loader names as its source that bears on its question, and quotes a convention the session holds from no file, such as a table the user gave in the request.
2. Always ask before a force push, `--no-verify`, a merge, rebase, amend or reset, anything that deploys, a push that triggers a deploy, a target's first push to a host not known to be GitHub unless `ask-push` is `false`, a change to repository settings and a new issue.
3. A denial is final. What the user or the permission level denies is never retried or done another way. A denied commit or push ends the run `blocked`, with the pass recorded `failed` and the tree left as it is.
4. The gate never stashes, resets, cleans or forces, and never stages anything under `.reimagine/`.

## What leaves the run

The gate posts nothing to a forge. Its findings, deferred list, checks, commits and verdict live in `passes.json`, `findings.json` and `report.md` in the record. A fix push leaves a pull request's description on the head before it. The gate does not edit it, and the report says so.

- Write what leaves the session for its reader. A pull request says only what its reviewer needs about the code at its current head. A ticket or comment says what changed for its readers, what happens next and who decides, at the detail they act on, never how it was reached. Working output, such as logs, commit ids, verdicts and terms a plugin or the session coined, stays local or in an attachment. Publish only when that is the task's stated purpose or I asked, and only what the reader will act on and would say themselves.

## Roles

| Role | Who | When it fails |
|---|---|---|
| orchestrator, triage | the session model | the run stops |
| reviewer | the stand-in, launched as `steps/1-pass.md`, The stand-in, says, at `models.reviewer` where the key names one | a failed review: the run ends `unconverged` |
| reader | read-only agents at `models.reader` where the key names one, when a pass has more than 30 findings to sort | retried once, then the orchestrator reads that batch |
| implementer | an agent at `models.implementer` where the key names one, per fix group | the tree is restored from its snapshot and the run ends `blocked` |

Every agent is launched with the tool the host gives for launching one, as its general-purpose agent, which is given the instruction files, and the session waits for the reply: never in the background. Name a model in a launch only where `gate.models` names one for the role, as the key gives it. A review launch passes its pass's level as the reasoning effort, the first of a run included. A host's own instructions may tell a session to leave a launch's model and effort unset. In a gate run the level is what a pass is, and a model in `gate.models` is the user's own choice. So set the level on every review launch and the model wherever the key names one. Name in the report's Log a review that was launched without its level. A launch the host refuses for the model or the effort it names is made once more without that field, and the report's Log names it. A launch that ends in a tool error is a failed call. Take the time before each call or batch and at its return. A call that returned is judged on its reply, whatever its time. Name an overrun of its budget in the report's Log.

## Levels, stops and caps

The first pass of a sequence runs at `xhigh`. After each pass you do not choose what follows. `next.mjs` reads the record and returns the next level or the stop, with the rule that produced it (`steps/3-next.md`). Only `xhigh`, `high` and `medium` are ever given. The level is the stand-in's reasoning effort.

- The run budget is "budget <n> minutes" in the request, else `gate.budget`, else a session instruction, else the default. A wait for an answer to a question the run asks is outside it.
- A cap on passes or the run budget ends the run `unconverged` with every open finding listed. A check past its budget ends it `blocked`. What the pass saved is kept, and a pushed commit stays.

## Configuration

`.reimagine.json` at the target's root may hold a `gate` key. Every value is optional. The values shown are the defaults.

```json
{
  "gate": {
    "split": 1500,
    "parallel": 3,
    "max-passes": 4,
    "budget": 120,
    "ask-push": true,
    "timeouts": { "subagent": 20, "review": 30, "check": 15 }
  }
}
```

- `split`: the changed lines above which a pass has one review per group of paths.
- `parallel`: the reviews of one pass that run at once.
- `max-passes`: the passes one run may make.
- `budget`: the run budget in minutes.
- `ask-push`: on a host that is not known to be GitHub, where no file shows a deploy, the run asks before each target's first push. Only `false` drops the question.
- `timeouts`: `subagent` and `review` are the minutes a pass is sized by. An overrun is named in the report's Log, and they stop no call. `check` is the limit of each check. A key absent here takes the root `timeouts` value of the same name, then the default.
- `models`: `reviewer`, `implementer` and `reader`, each a model id as the host lists it. A role with no key is launched with no model named, and there is no default name. A value that is one of the source's short names (`sonnet`, `opus`, `haiku`, `fable`) is not passed. The role runs with no model named, and the reading block says so. `fallback-reviewer` is the source's key and is skipped without a report. The reviewer's is never the root `models` key, which is the loop's.

`split`, `parallel`, `max-passes` and `budget` are whole numbers of 1 or more, and `timeouts` holds positive numbers. A file that does not parse ends the run `blocked`.

## Terminal states

Every run ends in exactly one state, and then reads `steps/4-publish.md`.

- `pass`: a stop of `next.mjs`, or a "no fixes" run with an empty fix bucket, with nothing deferred in any pass of the run.
- `pass-with-deferred`: the same stop, with deferred findings in the report.
- `unconverged`: a cap was reached, a review failed, or a "no fixes" run has something to fix. Every open finding is listed.
- `blocked`: a preflight failure, a denied permission, a remote head that is neither preflight's nor the run's own, a failed implementer call, a failed push, a "no fixes" run that meets an unpushed commit of an earlier run, a round that changed a file, with checks each ended `denied` or `not run`, or a check still failing after three fixes. Nothing more is pushed for its target, and the next target still runs. Pushed commits stay and are named.
- `stopped`: no target resolved, or a question the run cannot decide, before any commit.

## Record

The record is `.reimagine/gate/<branch-slug>/` under the target's root: the branch name in lowercase, each run of characters outside `[a-z0-9]` written as `-`, cut to 60 characters, trailing `-` removed. `passes.json` in it is the only record of completion, and `record.md` describes every file. A second invocation on the same branch adds a run to the record.

## Supporting files

- `steps/0-preflight.md`: after the reading block, for each target in turn.
- `steps/1-pass.md`: at the start of each pass, for the reviews and the triage.
- `steps/2-fix.md`: after a triage that leaves something to fix, outside "no fixes".
- `steps/3-next.md`: after the fix round or a triage with nothing to fix, for the decision. Its Resume section applies when preflight finds a record that holds passes.
- `steps/4-publish.md`: at every terminal state, for the run's end, the manifest, the report and the next target.
- `record.md`: when a step writes a record file.
- `report.md`: when the run ends, for the report.
- `scripts/numstat.mjs`: Step 1.
- `scripts/split.mjs`: Step 1.
- `scripts/findings.mjs`: Step 1.
- `scripts/next.mjs`: Step 3.
- `scripts/resume.mjs`: Steps 0 and 3.
