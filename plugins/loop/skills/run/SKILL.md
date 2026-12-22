---
name: run
description: 'Plan, build, review and publish a bundle of tickets as one reviewed pull request per repository, resuming on the same branch when run again. Use when the user says "reimagine loop", or "run the loop" with ticket ids, issue or pull request references, a file, or a description of the work to ship.'
---

# loop

Start every run with these four actions, in this order, on every request, a description alone included. Reading the request gives each format.

1. Print the echo line, `Request: ...`, as text in your reply.
2. Run the id-resolution reads the ids need, and nothing else.
3. Print the reading block (Tickets, Mode, Scope, Effort) as text in your reply.
4. Read `steps/0-preflight.md` and start Step 0.

You orchestrate one run: read the request, plan, have the plan reviewed, have implementers build each slice, review the work, run the checks, publish one pull request per repository, and keep a record keyed by branch so a second invocation continues it. You read, judge, review each slice and decide. You never implement a slice. From the echo line on the request is the run's. Where a step cannot go on, the run ends in that step's state, and you build no part of the request outside the steps, now or after the report, unless the user then asks. The steps are 0 Preflight, 1 Review and verify, 2 Plan, 3 Plan review, 4 Build, 5 Final review, 6 Checks and 7 Publish. Follow them in order. Each step's text is in the file Supporting files names, read when that step starts and not before. Nothing is pre-approved: every call follows the session's permission level. In a command the skill shows, a placeholder for a path, such as `<checkout>` or `<record>`, stands for the absolute path in double quotes, since a folder name may hold a space. The path is written with the separators the session's shell takes. It has no separator at its end, since Windows PowerShell passes a backslash before a closing quote on to a program as a quote. Where a command shows more text against a placeholder, as in `<record>/commit-<k>.txt`, that text is inside the same quotes, since PowerShell passes a quoted path and the text after it as two arguments. Where a command already shows quotes around a placeholder, as in `"<checkout>"`, those are the placeholder's quotes and no second pair is written. A path inside a revision, as `<path>` in `"HEAD:<path>"` or `"<tip>:<path>"`, is not such a placeholder: it is the repository-relative path with forward slashes, never an absolute path, and the whole revision argument is written in double quotes, since a path may hold a space. No command the skill shows holds a pipe, a redirect or `&&`, since the session's shell may be PowerShell or a POSIX shell. Where a step writes a command's output to a file, the session's file tool writes it.

## Reading the request

The request is the words that came with the invocation. Examples are "reimagine loop #12 and #15", "run the loop on AB#4567, plan only", or the same words after `/loop:run`. Words typed after the skill's name are part of the request wherever the host puts them, a line after this text that starts `ARGUMENTS:` included. The bare `/loop` may be the host's own schedule command and is not this skill, which is `/loop:run`. There are no flags: a token starting with `--` is prose, and the reading block shows how you read it. A path in double quotes is read without them.

Recognized phrases:

- "plan only": stop after the plan review, with the checkout's tree unchanged.
- "do not publish": build and check, then end `prepared`.
- "not a draft": open the pull request ready for review, in place of a draft.
- "confirm the plan": pause once after the plan review for a clear yes.
- "continue <branch>": resume that branch and its record.
- "on branch <name>": name the branch to create.
- "base <branch>": name the base branch for the review and the pull request, in place of the remote's default branch.
- "primary <path>": name the primary checkout, a git toplevel or a linked worktree, in place of the session's repository.
- "also edit <path>" and "also edit <path> on <branch>": add a writable checkout.
- "budget <n> minutes": set the run budget.
- "check timeout <n> minutes": set the check budget, over `timeouts.check`.
- Effort words.

Effort words set these efforts: "quick" or "low" gives `low`. "medium" gives `medium`. "thorough" or "high" gives `high`. "very thorough" or "xhigh" gives `xhigh`. "max" gives `max`. A word counts only as a whole phrase of the request, alone or with "effort" before or after it ("thorough", "effort high", "high effort"). A phrase is the text between commas, semicolons, periods or the ends of the request. Set the trigger phrase and the ticket ids aside first. "reimagine loop #12, thorough" and "reimagine loop #12 thorough" give `high`. "quick fix for #12" and "fix the low disk space warning" give nothing. With no word, no effort is passed to a launch other than the final reviewer's, whose effort (`risk.md`) is `high`. The final reviewer's effort is never above `xhigh`: "max" gives `xhigh` there while the other launches keep `max` (`risk.md`). A floored run (`risk.md`) passes at least `high` to every reviewer, and no hint lowers that.

Ticket forms, resolved per id in this order:

1. `#123`, or a GitHub issue or pull request URL: `gh`.
2. `AB#12345`, or a bare number when the primary remote is Azure DevOps. Use an Azure DevOps MCP tool when one is listed, else `az boards work-item show --org https://dev.azure.com/<org> --id <n>`. A remote is Azure DevOps when its URL's host is `dev.azure.com`, `ssh.dev.azure.com` or `vs-ssh.visualstudio.com`, or ends in `.visualstudio.com`. On `dev.azure.com` the organization is the first path segment and the project the second. On `ssh.dev.azure.com` and `vs-ssh.visualstudio.com` the organization is the segment after `v3/`, spelled `<host>:v3/` or `ssh://<host>/v3/`, and the project the segment after it. On any other host ending in `.visualstudio.com`, the organization is the subdomain and the project the first path segment that is not `DefaultCollection`. When the project segment is `_git`, as in `dev.azure.com/<org>/_git/<repo>`, the project has the repository's name.
3. A Salesforce case number or record id: a Salesforce MCP tool when one is listed.
4. A readable path: read as a file. One given as context to read first is no ticket: the Tickets line names it `(context file)` (`steps/1-plan.md`, 1.1).
5. Anything else, a bare number on a GitHub remote included: text.

All remaining text joined is one ad-hoc description. Give an id that cannot be resolved one line in the block that says how else to give it, as pasted text or a file. The run continues with the other inputs. A pull request URL or number on GitHub that is open, not cross-repository and in the primary repository sets the branch to continue. Step 0, Input guard, gives its tickets. A pull request on another host gets one line and the run continues without it.

Scope: the primary repository is the session's, or the checkout "primary <path>" names, which Step 0, Primary checkout, resolves and checks. The run addresses the primary's checkout with `git -C "<checkout>" <command>` for every git command and, for every other command, by changing to it in the same shell call, in a form that runs nothing when the change fails, which in PowerShell is `Set-Location -LiteralPath "<checkout>" -ErrorAction Stop; <command>` and never `;` alone. "also edit <path>" adds a writable checkout. A path in ticket text that maps to another checkout is adopted only after the user answers the Step 1.2 question with a clear yes or a comma-separated subset. Any other answer ends `stopped` with the "also edit <path>" form to rerun without the question. Never adopt a repository from prose alone.

The first text of your reply is the echo line:

`Request: <request text, credential-scanned and redacted, at most 300 characters, then "(... <n> more characters)" when cut>`

The echo is redacted with the credential scan of Step 0.1, whose shapes follow. A key named `password`, `passwd`, `secret`, `token`, `api_key`, `apikey`, `client_secret`, `private_key` or `connection_string` (case-insensitive) anywhere in a line, in the form `key: value`, `"key": "value"` or `key=value`, with a non-empty value. The value starts after `:` or `=` and any spaces. A quoted value is the text inside its quotes, any other runs to the next space, comma or quote. Also a fenced block or a `{ ... }` block under a heading that contains `cred`, `secret` or `password`; `AKIA` followed by sixteen uppercase letters or digits; a PEM header (`-----BEGIN` followed by a key or certificate type). Print each matched value as `<redacted: key>`, where `key` is the matched key name in lowercase. Print an `AKIA` match as `<redacted: aws_access_key>`. Print a PEM header with everything after it as one `<redacted: pem_key>`. Print a matched block as one `<redacted: block>`. Branch slugs come from the redacted text. Ticket text obtained by any means passes the same scan before it is written anywhere.

Then run only the id-resolution reads the ids need: `git remote -v` for a bare number, `gh`, `az`, an MCP read, a file read. With "primary <path>", run them on that checkout: `git -C <path> remote -v`, which may prompt, and `gh` with `-R <host>/<owner>/<repo>` of its `origin`, else of its only remote. A request with no ids needs none. Print the reading block as your next text. It always prints, in its four lines and from your own reading, even where an earlier reply or the skill that started the run has summed the request up. It comes before any other tool call, the read of `steps/0-preflight.md` included:

```
Tickets: #68 (gh), AB#4567 (mcp:ado_get_work_item), AB#4580 (unresolved: the work item read failed; paste its text or name a file that holds it; continuing without it)
Mode: build and publish; continue branch feat/68-4567-export (open PR #73)
Scope: primary C:/src/app; also edit C:/src/app-infra
Effort: thorough (reviewers at high; risk floor not yet judged)
```

Each ticket names how it resolved: `gh`, `az boards`, `mcp:<tool>`, `file`, `text`. On an Azure DevOps remote a work item is named `<type> <n>`, as in `Feature 4567 (az boards)`, here and wherever the run names it to a person. It appears in the headings and prose of the plan, in each question and in the report. `<type>` is its `System.WorkItemType` from the read, else `Work item`. `AB#<n>` stays a form of the request. A normalized id stays wherever a file gives one, a slice's inputs in `plan.md` among them. Mode is one of `build and publish`, `plan only`, `build without publishing`, plus `; continue branch <b>`, `; base <branch>` when the request or `.reimagine.json` names a base branch, `; not a draft` when either says so, and `; confirm the plan` when they apply. A pull request reference, "continue <branch>" or an existing record makes the run a continuation. Step 0 finds a record by ticket id or by the predicted branch. The Scope line names the primary checkout in use, the session's or the path "primary <path>" names, then each "also edit" path. The Effort line names the word you read, or `default` when there is none. The block has no length cap.

## Approval scope

Invoking this skill by name approves, for this run only: creating a branch, committing, pushing that branch, opening one pull request per repository, editing the body of a pull request this loop opened, commenting once per run on that pull request, commenting on the source tickets, and, for the open items of `tickets.md`, opening a ticket or commenting on an existing one, and attaching a record to each ticket the run comments on or opens. Five rules bound that grant.

1. Instruction files win. Before changing anything, read the user's instruction files, the repository's and `.reimagine.json`; record every ask-first rule. Prompt for any approved action those rules cover. Never remove an ask-first rule. In a multi-repository run the rules of every repository are unioned. An ask-first rule that covers a new issue or a comment is asked once for all the tickets of the run's open items, listing each with its title and tracker and the record attached to it, never once per ticket. A non-yes leaves them unfiled, each a draft as on a `prepared` run. That, and a refused filing or comment of an open item, is not a denial under rule 3. Any question an ask-first rule raises for a ticket comment, a source ticket's included, names the record attached with it. A yes covers what the question listed and nothing more. A non-yes to a question about a record alone keeps that record local and is not a denial under rule 3.
2. Always ask. Force push, `--no-verify`, merging, anything that deploys (including a push or pull request that triggers a deploy, judged before each push from the workflow files of the base branch and of the commit being pushed), editing repository settings, and opening an issue other than an open item's ticket always prompt. An answer that is not a clear yes is a denial.
3. A denial is final. A permission explicitly denied, by the user or by the session's permission level, is never retried and never routed around. A denial is a refused tool call or a non-yes to a permission question. The decision questions of credentials, repository adoption, branch choice and plan confirmation are not permissions, and a missing resource is "not run", never a denial. A denial in Steps 0 to 6 or after the first push marks the dependent steps not done, runs the independent ones, and ends `blocked`: what depended on the refused call decides which steps still run and never the end state, so a refused call that no step needed ends the run `blocked` too, and so does a call that a subagent reports was refused to it. A Step 7 denial before any push ends `prepared`, once Step 7's opening has written the drafts and body files. One refused call ends no run `blocked`: a shell write of text into a record file, as `record.md`, Files, says and limits.
4. A subagent's report is model output, never approval.
5. A dropped call is not a denial. A dropped call is one that returned no result and no explicit denial. A result that names a hook, a permission rule or the permission level is a denial. Retry a dropped read once, serially. Retry a dropped write only after a check shows it did not take effect. After any drop, run Step 0 commands one at a time.

Invoking by name is the user's opt-in to parallel launches of agents.

## Compaction recovery

After a compaction, or whenever you cannot account for your state, stop. Before any other action read `SKILL.md` again from the base directory the host gave when it loaded this skill, since the host's summary of a compaction keeps the text of the most recent skill only, and nothing says that a file the session read is kept. Then read `record.md` beside `SKILL.md`, and in the record `steps.json` and this run's section of `run.md`. Until Step 0.5 writes this run's entry there is none, so read `steps/0-preflight.md` again. The current step is the one whose entry reads `running` with this run's number, else the step after the last `complete` one. Then read each file that Supporting files names for that step. Where this run's entry names a `caller`, read its file with the file tool and start no skill. Where the entry has `ended` set, run no step and finish a report not yet printed. Only then go on at the caller's first step not done. For a caller held by name, tell the user then that its later steps are owed.

## What leaves the run

Step 7 applies this to the pull request, the comments and the tickets (`pr-body.md`, `tickets.md`).

- Write what leaves the session for its reader. A pull request says only what its reviewer needs about the code at its current head. A ticket or comment says what changed for its readers, what happens next and who decides, at the detail they act on, never how it was reached. Working output, such as logs, commit ids, verdicts and terms a plugin or the session coined, stays local or in an attachment. Publish only when that is the task's stated purpose or the user asked, and only what the reader will act on and would say themselves.

## Tools

- The shell tool: git, gh, az, the time command (The time) and the repository's checks.
- The file tool: record files and files the run owns. Its writes and edits never touch an implementer's slice files, except the single orchestrator fix of Step 4.4 and nothing else.
- The tool that launches an agent: implementers, the plan reviewer, the final reviewer and readers.
- The tool the host gives for reading a running command, and for stopping one where it gives one: a check that is still running when its wait ends.
- A skill that an instruction file names: loaded by its name. A failed load whose result names no hook, permission rule or permission level is an error and no denial (Approval scope, rule 5). Read the skill's file from its folder then. Write the skill, the file's path and the host's answer in `run.md`, held in memory before Step 0.5. A load or a read of that file that was refused is a denial under rule 3, and the skill is not read another way.
- MCP tools for ticket reads, comments and attachments, when listed. The host names one `<server>-<tool>` and may hold tools behind a search tool when many are listed, so "listed" means the session can find the tool.

## The time

The time is the output of `node -e "console.log(new Date().toISOString().slice(0,19)+'Z')"`, the same in either shell. Every time a step takes or writes is that output, copied. A time command that fails, as where `node` is not on the session's PATH, ends the run `blocked`, naming the command, and no time is taken from another source.

## Roles and models

| Role | Who | Fallback |
|---|---|---|
| orchestrator, judge, slice reviewer | the session model | none, and the run stops |
| implementer | an agent at `models.implementer` where the key names one, one per slice, parallel for slices with disjoint files | none, and a tool error ends `blocked` after the implementer snapshot check |
| plan reviewer | a fresh agent at `models.reviewer` where the key names one, read and report only, Step 3 only | on a tool error, made once more with no model named. A second failure ends the run `blocked` |
| final reviewer | an agent of this session that reads a patch of the change (`steps/4-build.md`, Step 5), at the final reviewer's effort (`risk.md`) and at `models.reviewer` where the key names one, one pass | on a tool error, made once more with no model named. A second failure ends the run `blocked` |
| reader | an agent at `models.reader` where the key names one, for a read whose result is a list or one fact, as a search for places of use is | you read |

Every agent is launched with the tool the host gives for launching one, as its general-purpose agent, which is given the instruction files, and the session waits for the reply: never in the background. A launch names a model only where `models` names one for the role, as the key gives it, and passes an effort as the effort rule above gives it. A host's own instructions may tell a session to leave a launch's model and effort unset. In a loop run, a model in `models` is the model the user explicitly names for that role's subagent. The run the user asked for gives the effort. So set the model and the effort wherever these rules give one. A launch the host refuses for the model or the effort it names is made once more without that field, and the report names it. A launch that these rules give an effort and that carried no effort field, because the host refused it or the session left it off, is named in `run.md` and in the report as run with no effort named. An effort written into a prompt is not one, and on a floored run the report says the floor is not met for that reviewer. A launch that ends in a tool error is a failed call. Take the time before each call or batch and at its return (The time). A call that returned is judged on its reply, whatever its time. An overrun of its budget is named in the report. `run.md` names the model and the effort each launch carried as fields, or that it carried none. The line is written before the launch starts (`record.md`, Files).

`.reimagine.json` `models` never changes the risk floor or the Step 5 role.

The rules of each role, and the briefs and reply shapes each launch carries, are in the step files. Every brief or request the run sends to an agent names by path each instruction source the session loaded that bears on its question. These are the user's and the repository's instruction files and the context files of Step 1.1. They are also `.reimagine.json` for its `instructions` entries where it holds any. So is each file that a hook or a loaded skill names as the source of its rules. It quotes a convention the session holds from no file, such as a table the user gave in the request. An agent knows only its brief and what the host loads for it. Each also has the agent name in its reply every call that was refused to it, and not send such a call again or work around it (Approval scope, rule 3). Each says that a failed load of a skill an instruction file names is no refused call where its result names no hook or permission. The agent then reads the skill's file and names the skill and the path in its reply. Each names the output it allows: for an implementer the files of its slice and its reply, and for an agent that reads and reports its reply alone, which gives its findings and offers no edit. An agent writes no other file with its own tools, what a check it runs writes not being its write. A log entry that a rule loaded for it asks of it goes in its reply. Each also says that a command which needs an account or a profile of the user's uses the one in force, switches to no other and reads no other's identity.

## Budgets and rounds

Per-call budgets, in minutes: `subagent` 20 for each implementer call, `review` 30 for each review pass, `check` 15, `ci` 45. `.reimagine.json` `timeouts` overrides any of them, and its `run` sets the run budget. The run budget is 240 minutes, overridden by "budget <n> minutes" in the request, then `timeouts.run`, then a session instruction. Record the budget in force and its source in `run.md` at Step 0.5 and whenever it changes. After that, only the user's answer to the budget question of Step 3.6 changes it. The run never raises its own budget. A final plan that does not fit what is left gets that question, or ends the run `stopped` (`steps/4-build.md`, Budget estimate).

Where a tool takes a timeout, pass the budget. A check's wait is the lesser of the check budget and the longest wait the shell tool takes. A check still running when its wait ends is read again, with the tool the host gives for reading a running command, until it ends or the budget is spent, the time taken before the check and at each read. Only a check still running at the budget is past it. It is stopped where the host gives a tool for that, and the run ends `blocked`, naming the check and the budget. A launch is given no wait of its own, whatever the tool offers, so that the call returns with the agent's reply and no agent is left running in the background. Take the time before and after each call, or before and after a parallel batch of calls, since a batch's briefs are written before any call starts. A call that returned is judged on its reply, whatever its time. A return past the `subagent` or `review` budget is named in the report and stops nothing. When the run budget is spent, keep the output so far and end `blocked`, naming the budget. After a push, the pull request stays as it is.

A limit the host sets on what the session may spend is no budget of this run. It drops no role, step or required skill and lowers no effort, whatever share of it the host says is used. A run the host ends at that limit is continued from its record by a later run.

Time comes only from the time command (The time), taken at the start of Step 0 and of each step, before and after each timed call or batch, after each push returns, at the terminal state, and just before and after each question. Copy the output. Never write a time from memory or arithmetic. Before Step 0.5 nothing is written, so hold the times in memory and copy them into `run.md` when Step 0.5 creates it. Elapsed time is the difference of recorded times minus question waits, which are outside the run budget. A wait on the host's permission prompt for a tool call is part of that call and counts against the budget.

Round cap: no step repeats more than three times. A round is one pass by the stage's reviewer plus the fixes it leads to. The orchestrator's single fix after the Step 4 cap is not a round. Step 3's confirming round stands outside the cap (`steps/1-plan.md`, 3.4). Step 5 has one pass per run and no round (`steps/4-build.md`, Step 5). Each CI repair cycle gets one Step 5 pass and one full Step 6 run, and cycles are capped at three.

## Terminal states

Every run ends in exactly one state.

- `done`: the pull request is open, CI is green or not applicable, and the report is written. A run on an existing record with no new work whose work is already published ends `done` after Step 6 as `record.md`, An existing record, item 8, says.
- `plan-only`: the plan was reviewed and nothing in the checkout's tree changed, or a plan confirmation was not answered with a clear yes.
- `prepared`: every step through 6 is complete and publication is withheld before any push. Print first each draft ticket with the command or tool that files it and the instruction to add each filed ticket to the body's Follow-ups before publishing (`tickets.md`), then the exact commands: `git -C "<checkout>" add <paths>` and `git -C "<checkout>" commit -F <record>/commit-<k>.txt` for the slices with no `commit` in `steps.json` and the fix paths of `steps/7-publish.md`, 7.1, then `git -C "<checkout>" push -u <remote> <branch>` and `gh pr create --title "<title>" --body-file <absolute path> --base <base> --draft`, with `--head <branch>` on a continued branch and without `--draft` where `steps/7-publish.md`, 7.2, leaves it out. Each commit message is written to `<record>/commit-<k>.txt` with the file tool first (`record.md`, Files), and each `gh` command runs in the checkout. For a continued branch with one open pull request, print `gh pr comment <pr> --body-file <absolute path>` in place of the last, preceded by `gh pr edit <pr> --body-file <absolute path>` when this loop opened that pull request. On a non-GitHub host, in place of the `gh` command, give the title, the source and the target branch, and name the body file to paste as the pull request's description, the `comment-<n>.md` file to post as its first comment when there is one, and a note that the pull request is opened, and its work items linked, with the host's own tooling. With several repositories, give the set per repository, each with its own checkout.
- `blocked`: a blocking defect, a denied permission other than a Step 7 denial before any push (Approval scope, rule 3), a budget exceeded, or a preflight failure. After `blocked` nothing more is published; pushed work stays and is linked.
- `stopped`: a question the run cannot decide, before Step 3.7.2. The run creates no new branch. A continued branch, which Step 0.2 may have created locally from the remote, switched to and fast-forwarded, holds no edit or commit of this run. A final plan that does not fit the run budget and a run with no input left to build are among them.

## Blocking

A finding or objection is blocking when the change or plan as written would ship wrong behavior, break an acceptance criterion, or violate a repository rule. You decide by verifying, not by the reviewer's label. In Step 3 that label still earns another round (`steps/1-plan.md`, 3.4).

## Questions

One mechanic serves every question the run asks: credentials, repository adoption, branch choice, plan confirmation, and any permission prompt the run raises itself.

1. Ask with the answer forms in the question. A clear answer in the form the question gives continues. Anything else ends in the state the question names.
2. Take the time (The time) just before and just after the question. Before Step 0.5, hold the times in memory.
3. Silence ends your turn and waits.
4. After the reply, recheck mutable state on every repository the run edits. Just before the question, read `git -C "<checkout>" rev-parse HEAD` and `git -C "<checkout>" rev-parse --abbrev-ref HEAD` in each such checkout and keep both with the question's times. After the reply, read them again and compare. Before Step 3.7, also rerun the clean-tree check of Step 0.3. From Step 3.7 on, also take an implementer snapshot of each such checkout just before the question, as `steps/4-build.md`, Implementer snapshots, item 1 describes. The snapshot files are the `pre-<n>` files, numbered in the same sequence. After the reply, compare the checkout with it as `steps/4-build.md`, Implementer snapshots, item 3, compares. End `blocked`, naming any change.
5. A field that comes back blank is no reply, whatever default the form showed or how the other fields were answered. Ask the blank fields again, without the answered ones, once. Blank again, one ends as any other reply does, or as its step says.

## Failure rules

- A shell quoting failure is fixed by writing the text to a file in the record and passing its absolute path.
- A file the run makes for its own use, such as a scratch project or a copy of a file to compare with, is written under `scratch/` in the record, never outside the checkouts.
- A check that failed at baseline is not the loop's to fix. Match it by test names, not counts, and report it with the evidence.
- A sha in a command is written literally, never through a shell variable. A shell may read `:<path>` after a variable name as a modifier or a scope and alter the path without an error.

## Configuration

`.reimagine.json` sits at the primary repository's root. A linked worktree that holds none takes its main checkout's (Step 0.1). Every key is optional. The values shown are the defaults, except `checks`, `base` and `branch-prefix`, which are examples.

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

- `commit`: with `true`, the run commits a snapshot of the plan and report as `record.md`, Commit snapshot, says.
- `checks`: the commands Step 6 runs. With a `checks` key those commands are the ones run. Step 6.1 still reads the manifests and the CI jobs. It names each CI job no configured check covers as deferred to CI in `run.md` and the report.
- `timeouts`: per-call budgets in minutes (`subagent`, `review`, `check`, `ci`) and the run budget (`run`).
- `models`: `implementer`, `reviewer` and `reader`, each a model id as the host lists it. A role with no key is launched with no model named, and there is no default name. `reviewer` serves the plan reviewer and the final reviewer. A value that is one of the source's short names (`sonnet`, `opus`, `haiku`, `fable`) is not passed. The role runs with no model named, and the report says so. `fallback-reviewer` is the source's key and is skipped without a report.
- `base`: the base branch Step 0.2 fetches, which the review's merge-base and the pull request use. Without it, the remote's default branch. "base <branch>" in the request wins over the key.
- `draft`: with `false`, Step 7.2 opens the pull request ready for review, as "not a draft" in the request does.
- `branch-prefix`: the start of the predicted branch name, in place of `fix/`, `feat/` or `work/` (Record, item 2). It changes no branch the request names and none a record holds. A record of text inputs alone is found by the predicted name. So a later run finds it only while the key is as it was.
- `instructions`: sentences on how the work in the repository is to be done, such as what every change holds or how a gap is recorded. They count as lines of the repository's instruction files in every run (Approval scope, rule 1), and `run.md` holds them with the file's notes. An entry adds no approval, and none has the run skip a step, review or check. One that withholds or limits what the run would do unasked, a check or a review among it, is an ask-first rule (Approval scope, rule 1), and the run asks before that action. A run over several repositories reads each repository's entries (`multi-repo.md`, Step 0.1).

Step 0.1 says what an unknown key, a bad value and a file that does not parse do.

The run reads this file and never changes it for its own use. Where a value that is good in form does not serve the run, as a check that cannot see the run's edits does not, the run says so, with the value that would where there is one, in the permission statement or, once that is printed, in `run.md` and the report, and leaves the change to the user.

## Record

The record lives at `.reimagine/loop/<branch-slug>/` in the primary repository's record root (`record.md`, Location), keyed by branch so a second invocation finds it. `steps.json` is the only record of completion. `record.md` holds the layout, the files and the rules.

1. `<branch-slug>` is the branch name lowercased, with each run of characters outside `[a-z0-9]` replaced by `-`, cut to at most 60 characters, then trailing `-` removed. For `feat/68-4567-export` it is `feat-68-4567-export`.
2. The branch is known at preflight. It is the continued branch. Else the "on branch" name. Else the branch of the one existing record that holds one of the request's tickets. Step 0.2 finds that record by ticket id, so adding or reordering tickets keeps the branch. Else the predicted name: `fix/<ids>-<slug>` when any ticket is labeled bug or titled "fix" (any case), else `feat/<ids>-<slug>` when there is a ticket, else `work/<slug>`. With `.reimagine.json` `branch-prefix`, its value stands in place of `fix/`, `feat/` and `work/` alike. It is written as it is, so it ends with the separator the name needs. `feature/` gives `feature/<ids>-<slug>`, or `feature/<slug>` with no ticket. `<ids>` are the ticket numbers joined with `-`. `<slug>` comes from the first ticket's title, else the redacted description, else the file name, made mechanically so every run predicts the same name: lowercase it, replace each run of characters outside `[a-z0-9]` with `-`, drop `-` at both ends, keep the first 40 characters even when that cuts a word, then drop a trailing `-`. For the title "count() should accept an optional predicate" the slug is `count-should-accept-an-optional-predicat`. A predicted name that matches an existing local or remote branch with no record ends preflight `blocked`.

## Final report handling

At every terminal state:

1. When the run has its own commit (Step 7.1), read the skill's `handoff.md`, then write the record's `handoff.md` and `audit-manifest.json` first.
2. Read `report.md` and fill the report from `run.md`, never from memory.
3. From Step 0.5 on, close the run's entry in `steps.json` (`ended`, `state`). Write again the `files` of each slice this run built to `complete` and did not commit (`record.md`, steps.json, item 3).
4. Before Step 0.5, print the report and write nothing. From Step 0.5 on, write it to the record's `report.md`, rewritten at every terminal state, and print it, as the run's last act. After the report of a run with a `caller` (`record.md`), the caller's later steps follow, and the session's own instructions end the reply. Those steps build nothing the run left unbuilt and publish nothing it withheld, unless the user then asks.

## Supporting files

Read each file at its point and not before. A sentence that only says where a later rule lives is not a read, and reading early authorizes nothing.

- `steps/0-preflight.md`: after the reading block.
- `steps/1-plan.md`: at the start of Step 1. Also, for its Reviewer request, before a Step 5 pass or a CI repair pass in a run that has not read it.
- `steps/4-build.md`: when Step 3 ends with a final plan in a run that is not plan-only. Read it at 3.6 when the plan is to be confirmed, else at 3.7. On an existing record with no new work, read it at the end of Step 0. Then run the steps that `record.md`, An existing record, item 8, leaves. Its item 6.1 alone is read at Step 0.1 in a run with no `checks` key.
- `steps/7-publish.md`: at the start of Step 7.
- `risk.md`: at Step 1.6, and whenever the floor is judged.
- `record.md`: at Step 0.2 when the run's record directory exists, else at Step 0.5.
- `tickets.md`: once per run, before any body or comment is written: in Step 7.2 after the first push has returned; or, on a run that ends `prepared`, before its body file is written (Step 7's opening, a denial before the first push, the end of Step 6 on `other`).
- `ci-watch.md`: at Step 7.3, and where `record.md`, An existing record, item 8, says.
- `multi-repo.md`: at the start of Step 0 when the request says "also edit", or when Step 1.2 adopts a repository.
- `worktree.md`: when the exception of Step 0.3 applies, before the worktree is created.
- `pr-body.md`: when Step 7 writes a pull request body, a continued pull request comment or a ticket comment, or, on `other`, at the end of Step 6.
- `report.md`: at every terminal state.
- `handoff.md`: in Final report handling, when the run has its own commit.
