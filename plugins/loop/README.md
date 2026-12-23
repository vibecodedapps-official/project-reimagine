# loop

<!-- Reader: a user of the port's loop plugin. They come to install it, to run it on their tickets, to see what it approves and records, and to see what differs from the source and what no run has shown. No paragraph, list item or table row runs over 120 words. -->

The port of reimagine-engine's `loop` plugin 0.3.2 to the Copilot harness. Plan, build, review and publish a bundle of tickets as one reviewed pull request per repository. The loop reads your tickets, writes a plan and has it reviewed, has agents build each slice, reviews the whole change with one more agent, runs the checks, and opens the pull request. It keeps a record keyed by branch, so running it again on the same tickets or the same branch continues where it stopped instead of starting over.

This port's 0.1.0 ran on the host on 2026-12-03, in the Agents window under Manual permissions, installed from the catalog. Item 10 of `docs/acceptance.md` in the port's repository holds what the runs showed and where they differed. Not run: Azure DevOps, Salesforce, an additional repository, an automatic compaction, a launch at `max`, a launch that names a model, and Copilot CLI. The port's 0.1.1, 0.1.2, 0.1.3, 0.1.4, 0.1.5, 0.1.6, 0.1.7, 0.1.8, 0.1.9, 0.1.10, 0.2.0, 0.2.1, 0.2.2, 0.2.3, 0.2.4, 0.2.5, 0.2.6 and 0.2.7 have not run on the host in a run `docs/acceptance.md` holds. The skill's text is the source's rewrite in plain sentences, which is partial: sentences over 25 words and semicolons remain (`docs/decisions.md`, decision 33).

## Requirements

`git`. On GitHub, `gh` with a login. `node` on the session's PATH: the loop reads the time with it and waits with it between the polls of a CI watch. `az`, or an Azure DevOps MCP tool the session lists, to read Azure DevOps work items; behind a proxy that intercepts TLS, `az` needs the proxy's certificate in the file `REQUESTS_CA_BUNDLE` names. A work item the loop cannot read can be pasted into the request as text. A repository's `checks` run in the session's shell, which on Windows may be PowerShell, so a check written in a POSIX form may fail there.

On a host other than GitHub the loop runs every step through the checks and ends `prepared`, with the push commands in the report.

## Install

Uninstall the source's `loop` first, since the plugin keeps the source's name.

In the Agents window, add the marketplace `vibecodedapps-official/project-reimagine` in the Agent Customizations editor and install `loop`.

In Copilot CLI or a Copilot session:

```
/plugin marketplace add vibecodedapps-official/project-reimagine
/plugin install loop@project-reimagine
```

These are the documented forms. No install of `loop` from this catalog was run.

## Use

Say it in plain words, or type `/loop:run` in the Agents window followed by the same words. `/loop:run` is the form the host listed for the source's skill there (`docs/acceptance.md`, items 1 (b) and 3) and for the port's (item 10 (a)). In Copilot CLI the documentation gives the skill as `/loop/run`, which no run has shown.

- `reimagine loop #12 and #15`
- `run the loop on AB#4567, plan only`

The bare `/loop` may be the host's own schedule command and not this skill: the runtime's command table holds a `loop` beside `every`, a command that schedules a prompt, behind a feature flag (read from the installed runtime, not run). The skill is `/loop:run`. In acceptance item 10 a bare `/loop` reached the host's command, which answered with the usage of `/every`. There are no flags; a word starting with `--` is read as prose. The skill echoes your request, reads the ticket ids it names, then prints how it read your request before it does anything else.

The skill tells a run to print a line that starts `Request:` as the first text of its reply. In a run started through `/reimagine`, the state lines, the question and the line `/loop:run` with the request come before it. A reply to a loop request that holds no `Request:` line probably means the skill did not load. No run of this version has shown the line. The host can list a skill by its name alone, with no description. In one session its list held five skills that way, and the cause is not known.

The host can also fail to load a skill by its name. In two runs it could not load a team's skills, once with the answer `No model-invocable skills available`, and each run read the skill's file from its folder. A run now does that for a skill an instruction file names, unless the load was denied, and its record names each skill read by file. That cause is not known either.

Phrases the loop recognizes:

- `plan only`: write and review the plan, change nothing in your checkout, stop.
- `do not publish`: build and check, then print the commands that push and open the pull request.
- `not a draft`: open the pull request ready for review. Without it the pull request opens as a draft, and the report gives `gh pr ready <n>`, the command that marks it ready; the loop never runs it.
- `confirm the plan`: pause after the plan review and wait for a clear yes. A change you describe gets another review round and the question again while a round is left, three in all. After that the run ends `stopped` with your change as the question. Any other reply ends the run `plan-only`.

  The question also asks, each as a numbered question of its own, about every point your request states as settled that a ticket's own text leaves open, and about the budget where the work left does not fit it. A yes to the plan answers none of them. A blank budget field keeps the budget in force. A field you leave blank is asked again once, and a point still blank ends the run `plan-only`. A question about a point may show the run's pick, marked `Recommendation:`, and `<k>: as recommended` takes it. An answer that is itself a question counts as blank.
- `continue <branch>`: resume that branch and its record. Without a ticket, a file or a description, the run takes up the record's own.
- `on branch <name>`: use that branch name.
- `base <branch>`: review against and open the pull request against that branch instead of the repository's default branch.
- `primary <path>`: work in that checkout instead of the one the session opened. It must be the root of a git checkout or a linked worktree.
- `also edit <path>` and `also edit <path> on <branch>`: add a checkout the run may change, with its own pull request.
- `budget <n> minutes`: set the run budget. Time spent waiting for your answer to the loop's own questions does not count; time a permission prompt waits does. A run never raises its own budget: where the reviewed plan does not fit what is left, a run with `confirm the plan` asks, and any other run ends `stopped` with the request to run again, which reuses the plan.
- `check timeout <n> minutes`: set how long each check may run, in place of 15 minutes or `timeouts.check`. The first run of the checks and a dependency install have the same limit. A run that ends `blocked` on it gives the request to run again with twice as long. Write `check timeout`, since `budget <n> minutes` anywhere in the request sets the run budget.
- Effort words: `quick` or `low`, `medium`, `thorough` or `high`, `very thorough` or `xhigh`, `max`. They set the effort of every subagent the run starts. A word counts when it stands as its own phrase, for example after a comma (`reimagine loop #12, thorough`). Work that touches auth, permissions, schemas, row-level security, data access or a public API is always reviewed at `high` or above. The final reviewer works at the word's level, `high` without a word, and never above `xhigh`, so `max` reviews at `xhigh`.

Ticket forms:

- `#123`, or a GitHub issue or pull request URL.
- `AB#12345`, or a bare number when the repository's remote is Azure DevOps.
- A Salesforce case number or record id, when a Salesforce MCP tool is listed.
- A path to a file.
- Pasted text, which is taken as a description of the work.

A reference to an open pull request in the repository, not from a fork, continues that pull request's branch. Its tickets come from the loop's record of that branch, else from the issues the pull request closes; with neither, the run ends `blocked` and asks for a ticket, a file or a description.

## What a run does

- It reads the tickets, or takes your description, and writes a plan: slices of work, each with its files and its checks.
- An agent of the session, the plan reviewer, reviews the plan; the run fixes what it finds.
- Implementers build the slices, in one message where the slices do not share a file. Where the repository has tests, a behavior change comes with a test, which must fail with the change it guards undone; each implementer reports whether a run showed that, and a slice built beside others says that it was not shown.
- One more agent, the final reviewer, reads a patch of the whole change and reports findings. Each finding is sorted into fix, defer or reject, with a reason.
- The run's checks run (from `.reimagine.json`, else the commands the loop finds in the repository), then the run commits, pushes and opens one pull request per repository, and watches CI.
- It writes the report and prints it as its last message.

## What invoking approves

Invoking the loop by name approves, for that run only: creating a branch, committing, pushing that branch, opening one pull request per repository, editing the body of a pull request the loop opened, one comment per run on it, and comments on the source tickets. A comment on a pull request the loop did not open is asked first. For the open items it cannot settle, it also opens a ticket or comments on an existing one and attaches a ticket record to each ticket it comments on or opens. Your instruction files win: an ask-first rule there still prompts, and one question covers all the tickets of a run's open items.

These always ask: a force push, `--no-verify`, a merge, anything that deploys, a change to repository settings, and any other new issue. A permission you deny is final; the loop does not retry it or work around it. One refused call does not end the run: a shell command that would only have written text into a file of the run's own record that the file tool writes, such as `run.md` or a scratch file. The run makes that write with the file tool, after asking you where your instruction files have a refused call asked about, and names the refused call in its log.

Nothing is pre-approved. Under Manual permissions a run asks at each reading of the time, each `gh` read, each write of a record file where the host asks for it, each `git` command, each check, each dependency install, each agent launch, the commit, the push and the pull request, and at whatever else the host's own policy does not approve. A CI watch asks about eight times at every poll, about 700 times over a watch that lasts the whole 45 minute `ci` budget.

A permission level that approves shell reads should remove the read prompts, but no run shows that it counts the `node` calls of the time and of the watch's wait as reads, since they run inline code; those may still ask. In acceptance item 10 the window asked between 27 and 162 times in a session. Before it fetches anything, the run prints a permission statement that says where it will ask. That statement is judged from the permission level the session states (`docs/decisions.md`, decisions 9 and 10).

## Open items

What the run leaves open is sorted before anything is published: settled by the run, put to you in the report as a decision, or filed to a ticket on the tracker of the source tickets with a record attached for the next session. The pull request carries one line per ticket of the filed items and the ticket says what changed for its readers. On a run that ends `prepared` nothing is filed: the report holds each ticket as a draft.

An item from a file, a text or a Salesforce case is filed on the primary repository's GitHub issues where its remote is on GitHub; with no tracker it stays a draft. On Azure DevOps the record is attached only through the attachment tools of an Azure DevOps MCP server; without them it stays local, and the report says so.

## The record

Each run keeps its files in `.reimagine/loop/<branch-slug>/` in your checkout, or in its main checkout when `primary <path>` names a linked worktree: the inputs as fetched, the plan, a log, a completion record, and the report. The directory is excluded through `.git/info/exclude`, never `.gitignore`, and is never committed. Run the loop again on that branch and it reads the record and continues. A run that is stopped during the build leaves its edits in your tree, and the next run stops at the start on them: its report gives the commands that commit the slices the stopped run had finished, and the run after that builds only the rest.

When a file marked skip-worktree or assume-unchanged differs from its committed copy in a clean main checkout, the run works in a detached worktree beside the checkout, `<checkout-name>-reimagine-<branch-slug>`, a plan-only run too, and keeps it. A later run on that branch reuses it while it is detached and clean; any other folder at that path ends the run `blocked`. The report names it with the command that removes it. Outside such a worktree, a plan that would edit a file marked that way ends the run `blocked`, since git does not show the edit. In a linked worktree, a marked file that differs ends the run `blocked` at the start.

The folder is the one the source's loop uses in the same repository, so a branch built by both shares one record, and the files have the source's shape. The port adds `commit-<k>.txt`, the message of each commit, and writes no `post-<n>` file and no `steps.json.tmp`.

It records a slice's file hashes with git's filters applied, so a slice that the source's loop built and you committed by hand may read as open to the port's, and the port builds it again. A path whose blob was committed with CRLF endings in a checkout that converts line endings reads as committed when the run starts with the checkout on the continued branch at its tip, and may read as open, and be built again, only otherwise.

## The handoff and the manifest

When a run makes a commit of its own, it also writes `handoff.md` and `audit-manifest.json` in the record. The manifest is what `/audit:run` reads, and the port's gate reads it too (`gate the manifest <path>`); the manifest and the handoff keep the source's shape, so that the audit reads both.

Its `tickets` name a GitHub issue by its id and an Azure DevOps or Salesforce ticket as an export the loop writes beside it, and leave out a file or text input. A bundle's `checks` holds the commands of the run's local checks in that repository, which the gate takes as its own checks when it is given the manifest. Its `reviews` key holds the level of the final review and its findings by bucket.

```
{"bundles":[{"repo":"<absolute path>","pr":"github:<owner>/<repo>#<n>","tickets":["<ticket id>"],"checks":["<command>"]},{"repo":"<absolute path>","branch":"<branch>","base":"<remote>/<base branch>","tickets":["<ticket id>"],"checks":["<command>"]}],"claims":["<absolute path of handoff.md>"],"reviews":{"level":"<level>","fixed":[{"file":"<repository-relative path>","summary":"<one line>"}],"deferred":[{"file":"<repository-relative path>","summary":"<one line>"}],"rejected":[{"file":"<repository-relative path>","summary":"<one line>"}]}}
```

The gate writes its verdict into a top-level `gate` key of that file. A later loop run on the same record that makes a commit of its own writes the manifest whole and drops that key, as the source's loop does.

When the run wrote the handoff and the change has 500 or more changed lines, the report suggests `/gate the manifest` on the run's `audit-manifest.json` first, which needs the port's `gate` plugin, and `/audit:run` after a gate run whose verdict is `pass` or `pass-with-deferred`. When the run wrote the handoff and the work spans more than one repository or more than one ticket, the report gives the `/audit:run` line with the manifest's path. The line needs the port's `audit` plugin.

## Configuration

An optional `.reimagine.json` at the repository root. Every key is optional; the values shown are the defaults, except `checks`, `base` and `branch-prefix`, which are examples. An untracked one is added to `.git/info/exclude`, so it does not make the tree dirty; to commit it after that, use `git add -f .reimagine.json`. When a branch the run switches to tracks an ignored file, one the exclude file hides such as `.reimagine.json` included, the run ends `blocked` and names it, instead of letting git overwrite your copy. A run in a linked worktree that has no `.reimagine.json` of its own reads the main checkout's.

```json
{
  "commit": false,
  "checks": ["npm test", "npm run lint"],
  "timeouts": { "subagent": 20, "review": 30, "check": 15, "ci": 45, "run": 240 },
  "base": "main",
  "draft": true,
  "branch-prefix": "feature/",
  "instructions": []
}
```

- `commit`: with `true`, the run commits a snapshot of the plan and report to the branch.
- `checks`: the commands to run as checks. Without it the loop finds the repository's test, lint, typecheck and build commands. With a `checks` key those commands are the ones run, and the loop still reads the manifests and the CI jobs and names each CI job no configured check covers as deferred to CI, in its log and the report. `dotnet build` and `dotnet test` are found only where the root holds one solution or one project, so a repository that keeps its solution in a subfolder names its commands here. When it finds no local check, the loop says so before it starts work and goes on with none.
- `timeouts`: minutes for each implementer call (`subagent`), each review pass (`review`), each check (`check`) and the CI wait (`ci`), and the whole run (`run`). `subagent` and `review` stop no call, so an agent that does not return holds the run; an overrun is named in the report.

  `check` is the limit of each check: a check waits the lesser of that budget and the longest wait the shell tool takes, and is read again until it ends or the budget is spent. `run` counts the waits at the host's prompts, which a session cannot time, so under Manual permissions a run can reach it sooner than its minutes suggest; the wait for an answer to a question the run asks is left out.
- `base`: the branch the review and the pull request are based on; without it, the repository's default branch. `base <branch>` in the request wins over the key.
- `draft`: with `false`, the pull request opens ready for review instead of as a draft, as `not a draft` in the request does.
- `branch-prefix`: the start of the name the loop gives a new branch, in place of `fix/`, `feat/` or `work/`: `feature/` gives `feature/<ids>-<slug>`. The value is used as written, so end it with `/`; one that makes no valid branch name ends the run `blocked` at preflight when the loop would name the branch. A run that had only pasted text or a description finds its earlier record by that name, so changing the key starts such work over on a new branch. A file you do not commit can hold your own segment, as in `feature/<you>/`. `on branch <name>` in the request still names the whole branch.
- `instructions`: sentences on how the work in this repository is to be done, such as what every change holds or how a gap is recorded. Every run follows them as it follows your instruction files. An entry adds no approval and has the loop skip nothing; one that holds back something the loop would do unasked, such as a ticket comment or a check, makes the loop ask first. A value that is no list of strings ends the run `blocked`. In a run over several repositories each one's entries are read with its instruction files. Text in a request is read as work to build, so what every run should follow goes here or in an instruction file.

`models` holds `implementer`, `reviewer` and `reader`, each a model id as the host lists it; a role with no key is launched with no model named, and there is no default name. `reviewer` serves the plan reviewer and the final reviewer. A value that is one of the source's short names (`sonnet`, `opus`, `haiku`, `fable`) is not passed: the role runs with no model named, and the report says so.

`fallback-reviewer` is the source's key and is skipped without a report. So a `.reimagine.json` written for the source's loop serves the port, and one that holds a host's id is reported as a bad value by the source's loop. The key never changes the risk floor or the final review's effort. The port's gate calls the root `models` key the loop's and takes the `subagent`, `review` and `check` values of `timeouts` when its own are absent.

The `gate` key belongs to the gate plugin and is skipped without a report. Any other unknown key, and every bad value, is reported and ignored, except a bad `branch-prefix` as said above and a bad `instructions`, which ends the run `blocked` at preflight. A file that does not parse ends the run `blocked` at preflight.

The loop reads this file and never changes it for its own use. A run's checks run on edits it has not yet committed, so a `checks` command that reads commits and not your working tree, such as a diff over a range that ends at `HEAD`, cannot fail on them: the loop says so before it starts work and in its report, and leaves the command as you wrote it.

## How a run ends

- `done`: the pull request is open, CI is green or not applicable, and the report is written.
- `plan-only`: the plan was reviewed and nothing in your checkout changed, or the plan confirmation got neither a clear yes nor a change.
- `prepared`: everything through the checks is done and nothing was pushed; the report has the exact commands. A rerun builds nothing again once you have committed the slices, apart from the two cases named under The record.
- `blocked`: a blocking defect, a denied permission, a refused call the work did not need included (one denied while publishing, before anything is pushed, ends `prepared`, and a refused shell write of text to the record ends nothing), a budget exceeded, a failed launch or a preflight failure. Nothing more is published; pushed work stays.
- `stopped`: a question the run could not settle, before it created a new branch or built on a continued one, a reviewed plan that does not fit the budget included.

When a skill or an instruction file of yours starts the loop as one step and has steps of its own after it, the report names that caller, and the session goes on to those steps after the report.

A request the loop has taken is built by the run or not at all: where a step cannot go on, as where a branch to continue is checked out in a worktree you want left alone, the run ends with that as its question, and the session does not build the work another way.

## What differs from the source

- The source's run sizes, its consult of a second model and its effort defaults, all from its `loop` 0.3.0, are not ported. Nor are two changes of its 0.3.1 that belong to them: where the consult sits, and what a small run may fix.
- The final reviewer is the stand-in alone: an agent of the session that reads a patch of the change, launched and waited for. No `code-review` skill is called. The stand-in runs with the final reviewer's effort as its reasoning effort (`high` with no effort word, the word's level otherwise, `xhigh` for `max`, and at least `high` on a run the risk rules floor) and at `models.reviewer` where the key names an id. The built-in review agent and the host's review command are not used, since no run shows their reply. `REVIEW.md` at the merge-base is still an input of the review. A worktree and an additional repository are reviewed by the same stand-in.
- Every agent (the plan reviewer, an implementer, the final reviewer, a reader) is launched with the host's tool as its general-purpose agent and waited for, never in the background. There is no launch line, no completion notice and no late notice. An implementer or a reviewer is never continued by a message, so a fix goes to a fresh agent with the findings, the slice's files and its current diff.

  A call that returned is judged on its reply, and an overrun of the subagent or review budget is named in the report; only the run budget ends a run on time, and it is read between calls, so it does not end a call that does not return. A launch passes the model and the effort these rules give even where the host's own instructions tell a session to leave them unset. The host does not enforce that: in acceptance item 10, nine of the 13 floored runs that launched a reviewer set no effort on a reviewer launch, as the host's instructions ask.

  So the floor of `high` is a request on this host, and the report names each launch made with no effort and says the floor is not met for it. A launch the host refuses for the model or the effort it names is made once more without that field, and the report says so. A launch that ends in a tool error is a failed call: for the reviewers it is made once more with no model named, and a second failure ends the run `blocked`; for an implementer it ends the run `blocked` after the snapshot check. The source's reviewer swap goes.
- `models` takes model ids as the host lists them, with no default; the source's short names are not passed. The block above drops the key and the section Configuration describes it in prose.
- The time is read with `node -e`, so the loop needs Node, where the source's loop needs none. A question is asked with the host's question tool where the session has one, as every question of acceptance item 10 was, else as text in the reply, and the turn ends.
- A CI watch waits with one shell call, `node -e` with a timer of 30 seconds, which is also the poll's reading of the time. Where the shell tool takes a wait, the call names one of at least 40 seconds, and a call that moves to the background all the same is read until it ends before the poll starts.

  The reads are the source's, each its own shell call, and every `gh api` endpoint is written in double quotes with the owner and the name written out, never `{owner}` or `{repo}`, since both PowerShells read braces as a script block. There is no `sleep`, no launch in the background and no schedule tool. In acceptance item 10 a call of 30 seconds that named a wait of 45 returned inside the shell tool's own wait, and a poll cost seven to nine prompts under Manual permissions.
- No command the skill shows holds a pipe, a redirect, `&&`, `date`, `sleep`, `mv` or a `cd <path> && <command>` form. Every git command is `git -C "<checkout>"`, and every other command runs after a change of folder in the same shell call, in a form that runs nothing when the change fails (in PowerShell `Set-Location -LiteralPath "<checkout>" -ErrorAction Stop; <command>`). A commit's message is written to `commit-<k>.txt` in the record with the file tool and reaches git with `git commit -F`, a CI repair's and the snapshot commit's included.

  It ends with the host's `Co-authored-by` line when the host's attribution setting asks a session for one, and with none when it does not; in the editor the setting is `chat.agentHost.copilot.includeCoAuthoredBy`. Record files are written with the file tool. The flagged-file check of preflight counts a path as unchanged when its committed blob equals the working file's hash with the checkout's filters applied or without them.

  A title typed in a command is in double quotes and holds no backtick, `$` or double quote; the terms of `gh issue list --search` are in single quotes. A body goes through `--body-file`. A patch is written by `git diff --output`, and after a `drop` answer to the credentials question each patch git wrote is scanned and redacted before any agent is given its path. The `az` commands, their `--wiql` form included, are not verified on Windows.
- The instruction files read are the host's: `copilot-instructions.md` and `instructions/**/*.instructions.md` in the folder `COPILOT_HOME` names when it is set, else `~/.copilot`, never both, and the repository's `CLAUDE.md`, `.claude/CLAUDE.md`, `AGENTS.md`, `.github/copilot-instructions.md`, `.github/instructions/` and `.claude/rules/`. The skill has no `allowed-tools` key. The permission statement is judged from the permission level the session states, an outcome the session cannot determine counts as a prompt, and nothing is pre-approved.

  The host does not show a session the approval prompts for its tool calls, so the report's Attended or unattended section lists the questions asked and the calls denied, and gives the mode as not known unless a question was answered or the session's stated permission level approves every action. A denied call does not make a run attended.
- Copilot CLI's prompt mode (`copilot -p`) has nobody to answer a prompt. The CLI's help, read at 1.0.121, says that this mode denies a tool request no allow rule approves, and that `--add-dir` allows file access to a folder. The user's instruction files are in the Copilot home, outside the working folder, and a refused read of that folder at Step 0 ends the run `blocked` (rule 3 of the approval scope), so a prompt-mode launch names the Copilot home with `--add-dir`.

  `--max-ai-credits` limits a session's credits, which the loop's budgets, in minutes, do not; the skill has such a limit drop no role, step or required skill, and a session it stops during the build is taken up as The record says. No run in `docs/acceptance.md` is a prompt-mode launch, with these flags or without.
- After a compaction the session reads the skill again from its base directory, then `record.md`, `steps.json`, this run's section of `run.md` and the files the current step names. A compaction the user starts with `/compact` ends the running turn, and the run goes on at the user's next message, for which "continue" is enough (acceptance item 10; an automatic compaction was not run).

  The runtime's summary of a compaction keeps the text of the most recent skill and marks an earlier skill's instructions as not retained, and nothing says that a file the session read is kept (read from the installed runtime; in item 10 the size of what was kept fits the skill's text, and the kept messages are not recorded).
- Tickets: GitHub through `gh`; Azure DevOps through an MCP tool when one is listed, else `az`; Salesforce through an MCP tool when one is listed. The host names an MCP tool `<server>-<tool>` and may hold tools behind a search tool when many are listed, so "listed" means the session can find the tool. Every Azure DevOps and Salesforce path is not verified and not run; the attach of a record to a GitHub issue ran in acceptance item 10.
- The report's gate and audit lines are the source's, `/gate the manifest "<absolute path of audit-manifest.json>"` and `/audit:run "<absolute path of audit-manifest.json>"`, the second followed, when the gate is suggested, by the words that it runs after a gate run whose verdict is `pass` or `pass-with-deferred`; the port's `gate` and `audit` take each. A gate run sent `PR <n>` in place of the manifest does not read the loop's manifest: it writes one of its own, with no tickets and no handoff (acceptance item 10 (d)), and takes none of the loop's `checks`.

The plugin keeps the source's name, `loop`, so the source's `loop` is uninstalled before this one is installed in the same profile. A profile with both would list `/loop:run` for either, a prediction no run has shown. `docs/decisions.md`, decision 10, gives the reason for each and what is not verified.

## Uninstall

In the Agents window, the Agent Customizations editor's Uninstall. In Copilot CLI or a Copilot session, `/plugin uninstall loop`. The documentation gives the command the manifest's name alone, so with two installed plugins named `loop` the command does not say which one it removes.

An uninstall leaves each repository's record under `.reimagine/loop/`, the exclude lines a run added, a detached worktree beside the checkout where a run made one, named `<checkout-name>-reimagine-<branch-slug>`, and the branches, commits, pushes and pull requests of its runs. The run's report gives the `git worktree remove` line for the worktree.

## License

Apache-2.0. See `LICENSE`.
