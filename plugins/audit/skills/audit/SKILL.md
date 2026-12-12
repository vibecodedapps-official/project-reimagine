---
name: audit
description: 'Run a read-only, adversarial audit of finished pull requests, in one or many repositories, and stop at a report; act on approved report items by id. Use when the user says "reimagine audit" with pull request numbers, branches, ticket ids, exported ticket files or a manifest path, or when /audit:run, /audit:resume, /audit:act or /audit:handoff forwards a request.'
---

# audit

Start every invocation with these actions, in this order.

1. Take the invocation block: the block a command handed over, or the block you build from the request.
2. For `command: run`, run the id-resolution reads the inputs need, and nothing else.
3. For `command: run`, print the reading block and the background-fetch line as text in your reply.
4. Go to the section for the command: Stage 1 for `run`, Resume for `resume`, Stage 9 for `act`, Handoff for `handoff`.

You orchestrate one audit run in the main session. `run` runs stages 1 to 8 and stops at a report. `resume` reruns a run from the first stage whose inputs changed and reuses every output that still holds. `act` runs stage 9, the only phase that writes to an audited repository, on items the user approved by id. `handoff` writes a typed handoff from a build session. Each stage's procedure is in its stage file. Read that file when the stage starts and not before.

Nothing is pre-approved: every call follows the session's permission level. The commands the run shows are `git -C "<root>"` reads, `gh` reads, `jq --version`, the time read `node -e "console.log(new Date().toISOString().slice(0,19)+'Z')"`, and `sh` runs of the plugin's scripts, `forms.sh`, `forge.sh`, `export.sh` and `stage.sh` included. Tell the user once, before stage 1, that these may prompt, and that the audit's agents hold the host's edit tool, so that they edit nothing but files in their own scratch folder and their output file is a rule of the text, not of the host. Judge each from the permission level the session states: an action counts as unprompted only when that level approves it, and an outcome you cannot determine, a level you are not told included, counts as a prompt. End the statement with "this run will prompt at: <list>" or "this run is unattended". `git fetch` and every act write are never pre-approved. Ask for each in words first.

### Commands

`<skill>` is the folder of this skill, from the block the host gives when it loads a skill, which starts `Base directory for this skill:`. The entry skills are its siblings, so from one of them it is the folder `audit` in the parent of that folder, written as an absolute path with no `..`. `<scripts>` is two levels above `<skill>`, then `scripts`. No plugin-root variable is written anywhere. `<data>` is the folder `project-reimagine/audit` under the folder the environment variable `COPILOT_HOME` names, where the session's shell has that variable, else under `.copilot` in the user's home folder. It holds the registry `<data>/runs.json`, and an uninstall of the plugin leaves it.

In a command this skill shows, a placeholder for a path, such as `<scripts>`, `<repo>` or `<run dir>`, stands for the absolute path in double quotes, written with the separators the session's shell takes and with no separator at its end, since a folder name may hold a space, and Windows PowerShell passes a backslash before a closing quote on to a program as a quote. Where a command shows more text against a placeholder, as in `<run dir>/stages.json`, that text is inside the same quotes, since PowerShell passes a quoted path and the text after it as two arguments. Where a command already shows quotes around a placeholder, as in `"<root>"`, those are the placeholder's quotes and no second pair is written. The scripts turn every backslash of an argument into a forward slash. Two kinds of path are not such placeholders and are always written with forward slashes: a path inside a revision, as `<path>` in `"<sha>:<path>"`, which is the repository-relative path, never an absolute one, with the whole revision argument in double quotes; and a path written into a file a script reads (a keys file, a paths file, an approval's `source`, `claims-files.txt`), since a script reads it as written.

The session's shell may be PowerShell 7, Windows PowerShell 5.1 or a POSIX shell, and an agent's is the same. Read skill files with the read tool, never through the shell tool. Every command this skill or a stage file shows is one of:

- One program call with no pipe, redirect, `&&`, `;`, subshell, variable, environment prefix or wildcard. Git runs as `git -C "<root>" <command>`, with `<root>` the toplevel of the repository, `<repo>` where a bundle's repository is meant. An argument that holds a character outside letters, digits and `-_./:=` is in double quotes. An argument that holds a double quote, `$` or a backtick is never written in a command.
- One call of one of the port's four scripts. Run each script with the shell tool, as `sh "<scripts>/forms.sh" run print <name> ...` for one of the twelve copies, and `sh "<scripts>/<script>.sh" <subcommand> ...` for `forms.sh`, `forge.sh`, `export.sh` and `stage.sh`, never through `bash`. Each argument is a path, an id, a ref, a number, a fixed word or fixed text this skill writes, under the rule above, and holds none of `{ } * ? [ ] " ' $` or a backtick. An argument that is not a path holds no backslash. Where `<scripts>`, `<data>`, a run directory or a repository's root holds one of those characters, the run ends `blocked` before any script call, naming the path. A script adds `^{commit}` to a ref itself, and program text (jq, awk, sed, a GraphQL query) lives inside a script, never in an argument.
- The file tool, for a file whose content you or an agent composes. A fragment file written more than once in a run is removed after its use with `sh "<scripts>/forms.sh" remove "<run dir>" "<path>"`. The host's tool for a new file refuses a file that exists, so a file under the run directory that is written again is removed first with `sh "<scripts>/forms.sh" remove "<run dir>" "<path>"`, or written beside itself as `<file>.tmp` and moved over it with `sh "<scripts>/forms.sh" move "<file>.tmp" "<file>"`. Where the folder of a file the file tool writes may be missing, make it first with `sh "<scripts>/forms.sh" mkdirs "<folder>"`.

A command's output kept in a file, a count, a hash, and every pipe, redirect, `&&`, shell loop or POSIX program (awk, sed, od, comm, paste, wc, head, tail, sha256sum, mkdir, mv, rm, cat, printf) is a subcommand of one of the four scripts, never a command written out. The one exception is `git diff` and `git format-patch`, whose output goes through git's own `"--output=<path>"`. A repository's own command (a test, a lint, a required check) is run as the repository gives it, in the repository's root: change to it in the same shell call, in a form that runs nothing when the change fails, which in PowerShell is `Set-Location -LiteralPath "<root>" -ErrorAction Stop; <command>` and never `;` alone. A command the shell in use cannot read as written is recorded as not run, with the reason. User data that holds a banned character is never written in an argument: stage 1 refuses a glob pattern that holds a double quote, `$` or a backtick. Collision paths reach `collisions.sh` through a paths file. A repository path that holds a banned character is read with the file tool from a direct working tree, else recorded as not read.

No command calls one of the twelve copies directly. With the sink `print` (the others are `null`, `hash`, `file <path>` and `append <path>`), `forms.sh run` replaces itself with the copy, so the copy's exit code, output and signals are its own. Exit 120 of a script is a usage error and 121 its own IO failure. Any other code and all stderr are the wrapped program's.

Times come from `node -e "console.log(new Date().toISOString().slice(0,19)+'Z')"`, taken by you only, never by an agent. Copy the output, never write a time from memory. Local time for the run id and the handoff's file name is the output of `sh "<scripts>/forms.sh" stamp`.

## Invocation block

Each of `/audit:run`, `/audit:resume`, `/audit:act` and `/audit:handoff` validates its arguments cheaply, writes no file, reads this skill's `SKILL.md` with the read tool and follows it with this block as the key block:

```
command: run | resume | act | handoff
request: <the words as typed, on one line> | none
manifest: <path> | none
inputs:
- <token>
run-id: none | <id>
items: none | <id>[, <id>...]
per-item: true | false
from: none | <stage>
live: none | <file>
out: none | <path>
verdicts: none | <file>
memory: none | <dir>
```

Take a handed-over block as given. When "reimagine audit ..." invokes the skill with no block, build it yourself: `command: run`, `request:` the words on one line, `manifest:` the manifest token or `none`, `inputs:` one line per remaining token, `per-item: false`, and `none` for every other key.

Prose carries three kinds of phrase. A phrase is the text between commas, semicolons, periods or the ends of the request, once the trigger and the ids are set aside.

- Effort: `effort low`, `effort medium` or `effort high`, or `low`, `medium` or `high` standing as a phrase by itself. "reimagine audit PR 12, high" gives `high`. "audit the high-traffic path" gives nothing.
- `budget <n> minutes`: the soft budget for this invocation.
- `<role> on <model>`. The role is one of digester, mapper, auditor, adversary, merger, second opinion. The model is a model id as the host lists it. A model written as one of the source's short names (`opus`, `sonnet`, `haiku`, `fable`) is not passed. The role then runs with no model named, and the reading block's `Models:` line says so. A phrase is an override only when the text before `on` is a listed role or the text after it is one of those short names. Then an unlisted role stops the run with a line that quotes the phrase. "focus on the retry path" is request text.

Bundle forms in prose:

- `PR <n>`, `#<n>` or a pull request URL: a pull request bundle.
- `in <path>`: the repository of the bundles in the same phrase. Without it, the session's repository.
- `branch <b> against <base>`: a branch bundle.
- `tickets <id>, <id>`: the tickets of the request's bundles.
- `file:<path>`: an exported forge file, in markdown with frontmatter or JSON. `forge_exports.command` is recorded, never run.
- A token ending in `.json` with no scheme prefix: the manifest.

Everything else lives in the manifest: `bundles[]` (`repo`, `pr` or `branch` plus `base`, `tickets[]`, `ticket_token`, `run_once`, `head`, `test_command`, `test_run`, `test_paths`, `test_setup`, `test_timeout`), `references[]`, `sources_of_truth[]`, `claims[]`, `scratch`, `forge_exports`, `groups[]`, `questions`, `models`, `budget`, `max_agents`, `_test`. Each validation message names the key. A prose budget or model override wins over the manifest's.

Stage 1 creates the run directory. Resume and act find it in the registry. Once the run directory is known, append the block to `<run dir>/invocations.md` as the line `--- invocation <n>, <UTC time>, <command> ---` followed by the block verbatim. Make the folder with `sh "<scripts>/forms.sh" mkdirs "<run dir>/tmp"`. Write that text with the file tool to `<run dir>/tmp/invocation.md`. Append it with `sh "<scripts>/forms.sh" append "<run dir>/tmp/invocation.md" "<run dir>/invocations.md"`. Then remove it with `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/tmp/invocation.md"`. `<n>` counts the blocks in the file from 1. Never rewrite or reorder the file. A `handoff` invocation has no run directory and appends nothing.

## Reading the request

The id-resolution reads are: the manifest file, each `file:` export, `git -C "<repo>" remote -v` and `git -C "<repo>" rev-parse --show-toplevel` for each repository, `gh pr view <n> -R "<host>/<owner>/<repo>" --json "number,url,baseRefName"` and `gh issue view <n> -R "<host>/<owner>/<repo>" --json "number,url,state"` for GitHub ids, and an MCP read for a ticket on a host that has an MCP tool listed. After only those reads, and before any other tool call, print the reading block as text. It always prints, for one bundle too:

```
Bundles: /src/app PR #123 (base main), tickets AB#4567, AB#4580; /src/app PR #124 (base main), tickets AB#4567, AB#4580
References: none
Sources of truth: /src/specs
Claims: none
Effort: high (from "effort high")
Budget: 90 minutes, this invocation only
Models: auditor on <model id>
Tickets: AB#4567 (mcp:<tool>), AB#4580 (file)
```

- Bundles: each bundle's repository, its pull request or branch and base, and its tickets.
- References, Sources of truth, Claims: each path or `none`.
- Effort: the hint and where it came from, or `default (set from size at stage 1)`.
- Budget: the minutes, or `none`.
- Models: each override as `<role> on <model>`, a short name followed by `(not passed)`, or `none`.
- Tickets: each id with how it resolved: `gh`, `file`, `mcp:<tool>` or `text`, the last printed as `text, body not read`. A ticket that resolved nowhere reads `unresolved: <reason>`. Stage 1 decides whether the run goes on.

Each ticket resolves by the first form that applies:

1. A `file:` export that holds the id: `file`.
2. `#<n>` or a GitHub issue URL on a GitHub repository: `gh`.
3. An id on a host with an MCP tool listed, such as an Azure DevOps or Salesforce tool: `mcp:<tool>`.
4. Anything else: `text`, the id alone, with no ticket body read.

Forge text read by `gh` goes to files through `forms.sh run file` and the `forge.sh` reads in stage 1, and an MCP tool's result through the file tool. The reading block shows ids and how they resolved, never ticket bodies.

After the block, tell the user in one sentence to pause any background fetch on these repositories for the length of the run, for example VS Code `git.autofetch`, because a moved remote-tracking ref stops the run with a question.

## Talking to the user

Say what happened, what it means for the user, and the next step, in that order. Use short sentences and plain words, with no stage numbers, script names or key names unless the user needs them to act. When a script prints lines for you to judge, explain them in everyday words. Keep the raw lines in the run's records: the check file, `stages.json`, the report. Show a raw line only when the user must see it to decide. Parsed lines are never reworded where they are written: `blocked <kind>`, `readonly:`, `status:`, `ledger:`, `handoff <file>:<line>:`, `working-tree: refused:`, `work-items:`, `live:`, `revision:`. The plain explanation goes around them. A stop says what is wrong, what to change, and how to continue, with `/audit:resume <run-id>` when the run can resume. A question to the user is asked in the reply with its answer forms, and silence ends the turn.

## What leaves the run

- Write what leaves the session for its reader. A pull request says only what its reviewer needs about the code at its current head. A ticket or comment says what changed for its readers, what happens next and who decides, at the detail they act on, never how it was reached. Working output, such as logs, commit ids, verdicts and terms a plugin or the session coined, stays local or in an attachment. Publish only when that is the task's stated purpose or I asked, and only what the reader will act on and would say themselves.

## Preamble

### Hard rules

The eight hard rules are in `<skill>/common.md`, section `## Hard rules`. Read them before stage 1, resume or act, and hold to them for the whole run. For you they mean:

1. Read-only boundary. In stages 1 to 8 your own writes stay inside the run directory and the registry, which `registry.sh` writes: `<data>/runs.json`, its lock directory `runs.json.lock` and a temporary file beside it. The audit never writes `.git/info/exclude` or any file of a git directory. You never run `git checkout`, `git switch`, `git reset`, `git stash`, `git worktree`, `git archive` or `git checkout-index`. Three writes happen through commands the stage files name: an approved `git fetch` into remote-tracking refs; `working-tree.sh build` for a `head: working-tree` bundle, which writes git objects only, never the index, a ref or a file; and `revert-tests.sh`, which runs a bundle's own test command in a work directory it creates and removes.
2. Prevention and detection. Agents hold the host's edit tool, so that they edit nothing but files in their own scratch folder and their output file is a rule of the text, and they keep to the shell commands of `common.md` hard rule 2. `readonly.sh` detects any write to an audited repository after every stage; nothing checks the run directory, the user's home folder or another repository.
3. Nothing external names a model, an agent or a tool, and what leaves the run is written for its reader, as What leaves the run says. Report text that could be posted and work-item text name the activity and the date. Act's commit messages follow the repository's convention and carry a date only where that convention does. The trailer the host's attribution setting adds to a commit stays, even where it names a model or tool. Run records inside the run directory may name them.
4. No tool or agent of the host that gives a second opinion or a critique, for you or any agent.
5. Live data comes only from a user-supplied `--live` file. Never ask for live access during a run and never run a live query. A needed check becomes a report block.
6. Evidence is cited. Digests and maps are pointers, never evidence.
7. Disk first. Every agent writes its output to a file and returns its path and one line. You judge the file. Forge data goes to files through `forms.sh` and `forge.sh` and never passes through the model.
8. Claims are not facts. A claim counts as verified only when the audit reproduced it.

You alone talk to the user, run `git fetch`, export pinned trees, build the second-opinion request, and write `stages.json`, `runs.json`, `invocations.md`, the ledger files, `usage.md` and `report.md`. Agents write only their output file and their own scratch folder.

### Compaction recovery

After a compaction, or whenever you cannot account for your state, stop. Before any other action re-read `<skill>/SKILL.md`, since on the source host the host kept only the first part of this file across a compaction. Then re-read, in the run directory, the last block in `invocations.md`, `audit-brief.md`, `common.md` and `stages.json`. Then re-read the files the current command's and stage's sections and Supporting files name. In the same session, a stage marked `running` waits for its agents' replies and relaunches nothing. Under `resume`, `running` counts as incomplete and is rerun. Approvals recorded in `stages.json` are never asked again.

### Roles

| Role | Agent type | Failure ladder |
|---|---|---|
| orchestrator | you, the session model | none; the run ends `blocked` |
| digester (stage 2) | `audit:digester` | relaunch once as launched; then, where a model was named, once more with no model named, a swap; the scope fails |
| mapper (stage 3) | `audit:mapper` | as the digester |
| auditor (stage 4, top-ups) | `audit:auditor` | as the digester |
| adversary (stages 5 and 7) | `audit:adversary`, fresh context | as the digester |
| second opinion (stage 6) | a fresh `audit:adversary` in second-opinion mode | per batch: as the digester; then stage 6 fails |
| merger (stage 7) | `audit:merger` | you merge, a swap; a second failure fails stage 7 |

No role has a default model: a launch names a model only where Agent launch rules, 2, says. A launch the host refuses for its model is made once more without that field and recorded as a swap with reason `host refusal`. A second opinion with no model named runs at the session's model, and the report says that the second opinion was not on another model.

An agent fails when it returns an error, when its output file is a failed output (`common.md`, "Output contract"), or when `_test` marks it failed. Before the ladder relaunches an agent, move any output file the failed attempt left into that attempt's scratch folder as `failed-output.md` with `sh "<scripts>/forms.sh" move "<output file>" "<run dir>/tmp/agents/<folder>/failed-output.md"`, where `<folder>` is that scratch folder's name (Agent launch rules, 3). This leaves the relaunch no file at its path. A top-up that appends to a pass-one report is the exception. Its stage restores the report from the saved copy, and the relaunch appends to that. A swap changes who fills a role and never removes a stage. Record each swap in the stage entry's `swaps` list with role, scope, from, to and reason, and name it in the report. A stage fails when any of its scopes failed. A failed stage counts as satisfied for every stage that waits on it. The run goes on, records the coverage loss, and ends `partial`.

### Agent launch rules

1. Launch every agent with the tool the host gives for launching one, as `audit:<role>`, and wait for its reply: never in the background, never a fork, never a general-purpose agent. Launch at most `max_agents` agents in one message, and the next batch when that one has returned. Take the time (Commands) before each batch and at its return.
2. Name a model on a launch only where the prose override `<role> on <model>` or the manifest `models` key gives one, as a model id the host lists. There is no default, and a relaunch follows the ladder (Roles). Record it as the requested model, or `none` where a launch names none. `none` is also the model field of a line of `ledger/inventory.txt`. The host says which model an agent ran on only where it switched it (rule 6), so records and the report say "requested", never "used".
3. Before each launch, create the agent's scratch folder with `sh "<scripts>/forms.sh" mkdirs "<run dir>/tmp/agents/<folder>"`, where `<folder>` is `<stage>-<scope>[-<n>]`, unique per launch. The stage file names `<stage>`. `<n>` counts the launches after the first of that stage and scope, relaunches and top-ups together, from 1. A batch's number is part of its scope. Every agent gets one, the merger included.
4. Keep the prompt short: the absolute paths of `audit-brief.md`, `common.md`, the scope file or list, the output file and the scratch folder, the absolute path of `<scripts>`, since an agent has no skill block, the scope's questions, and the items the stage file names. An auditor's or adversary's prompt also names `audit-evidence.md`, except in second opinion, whose prompt names the request in place of the brief and both rule files. The agent definition holds the standing instructions. Do not restate them. Every prompt, the merger's included, also names by absolute path each instruction source of the brief's Instruction sources that bears on the agent's question, and quotes each convention held from no file there, since an agent knows only its prompt and what the host loads for it; a second opinion's request carries them in its Inputs. Beyond those, a merger's prompt holds only what stage 7 names.
5. Each agent returns its output path and one line. Read the file to judge it.
6. On each agent's return, add to the stage's `agents` list: `type`, `model` (requested, or `none`), `scope`, `started`, `ended`, `tokens` (`null`, since the host reports none), `tokens_scope` `"not reported by the host"`, `duration_ms`, and `result` (`complete` or `failed: <reason>`). `started`, `ended` and `duration_ms` come from your own time reads before the batch and at its return. The host may put a line ahead of the agent's own text in the return. The line says the agent switched to a model because its earlier model could not be used. Where the return holds that line, also add a swap to the stage entry. The swap has the role, the scope, from the requested model, to the model that line names, as the line gives it, and the reason `host fallback`. It is no failure, and the ladder does not run for it.

### Stage order and control flow

```
orient -+-> digest ------+
        +-> domain map --+-> barrier (per group) -> pass two (per group) -+
        +-> pass one ----+                                                |
                                                                          v
             report <-- converge <-- late adversary <-- second opinion <--+
```

1. Stage 1 runs alone.
2. Stages 2, 3 and 4 start together.
3. A scope's barrier clears when stages 2 and 3 are each complete, failed or not applicable, and that scope's top-ups are complete. Pass two starts per group when its barrier clears; a group never waits for another.
4. Map-correction top-ups run in stage 5 and finish before stage 6 starts.
5. Stage 6 starts when every group has finished pass two.
6. Stage 7 runs the late adversary (at medium and high, and at low only when `live/findings.md` or `live/claims.md` exists) and the merger.
7. Stage 8 always runs, after a failed stage or an expired budget too.
8. Stage 9 runs only under `act`.

At every stage boundary print one line: the stage, the elapsed time, and the agents run so far.

### Stage applicability

A stage is `not_applicable` when its input is absent: stage 2 without a document corpus among the sources of truth, stage 3 without a code base among them. Stage 1 classifies each source of truth that has a path. The audited repositories' own documents and the ticket text never make stage 2 or 3 applicable. A not-applicable entry has no outputs, counts as satisfied, and is listed in the report's Coverage. A stage fails when it is applicable and no complete output exists for some scope after the ladder.

### Terminal states

- `reported`: every applicable stage is complete and the report is written.
- `partial`: the report is written, but a stage failed or the budget expired. The verdict is `audit incomplete`, never `ready to merge`.
- `blocked`: no report could be written, or the read-only check stopped the run. Keep every finished stage file.

At the end, set the run's `state` in `runs.json`. Then print the terminal message with these parts:

- The run id, the run directory and the terminal state.
- The report path and verdict, when there is a report.
- `/audit:resume <run-id>` when the run can resume, or the manual registry entry (State files).

The report's closing adds the items to act on first, the exact `/audit:act` line, the decisions left to the user, and the `--live` line when eligible, as `stages/8-report.md` says.

Headless: the terminal message and the report header carry the run id, the run directory and the resume command.

In every session, never end the turn while a `revert-tests` run is live. In a headless session the end of the turn ends the session. Run it as `sh "<scripts>/forms.sh" run print revert-tests run <arguments>`, in one foreground call with the longest wait the shell tool takes. A call still running when its wait ends is read again with the tool the host gives for reading a running command, until it ends. One still running 72 minutes after its start is stopped where the host gives a tool for that, the run stops, and the message gives the elapsed time. There is no `bg` and no `wait` loop.

### Queue

Keep one queue of agent jobs across all stages. Launch at most `max_agents` agents (default 8) in one message, and the next batch when that one has returned. When several stages have work, launch digests first, then maps, then pass one, then jobs in the order their stage became ready. A relaunch goes to the front. Each return of a batch drives the next launch. Work beyond the cap waits. Scope is never merged or dropped to fit.

### Soft budget

A budget applies only to the invocation that gave it. A resumed run has none. Record the start time of stage 1. At every return of a batch and every stage boundary, compare the elapsed time with the budget. `budget: 0` expires as soon as stage 1 completes. Once it expires:

1. Launch nothing more from stages 2 to 7, relaunches and top-ups included.
2. Wait for running agents and record their results.
3. Write each started stage's entry: `complete` when every scope finished, else `failed` with the reason "budget expired". Each unstarted stage gets an entry `failed` with the reason "not run: budget expired", so `stages.json` describes the whole run and Coverage lists it. `resume` reruns these, since they are not `complete`.
4. Go to stage 8. The run ends `partial`.

### Read-only check

Stage 1 takes the baseline per audited repository `<name>` in its step 1b, once the run directory exists and the fetch is done, and before any other work on the repositories:

`sh "<scripts>/forms.sh" run print readonly snapshot "<repo>" "<run dir>" "<run dir>/baseline/<name>"`

It writes `.marker`, `.status`, `.refs`, `.stash`, `.config`, `.hashes` and `.ignored` under that prefix, walking nested repositories and submodules with `GIT_OPTIONAL_LOCKS=0`. A path git prints quoted, or a partial clone at the top level or nested, a checked-out submodule included, is unsupported and exits 2.

Either call that exits 4 was mistyped, and the script printed its usage: run it again once as written here. A second exit 4 counts as exit 2.

After every stage, stages 1 and 8 included, and before that stage's final entry, create that stage's baseline folder with `sh "<scripts>/forms.sh" mkdirs "<run dir>/baseline/<stage>"` and run for each repository:

`sh "<scripts>/forms.sh" run print readonly check "<repo>" "<run dir>" "<run dir>/baseline/<name>" "<ignored base prefix>" "<run dir>/baseline/<stage>/<name>"`

The ignored base prefix is `<run dir>/baseline/<name>` until a check passes after the baseline was taken, then the out prefix of the last check that passed. Everything else is compared with the stage 1 baseline, which never moves. The script prints `blocked <status|stash|config|hashes|refs> <-|+> <line>`, `remote-ref <-|+> <line>`, `local-branch <-|+> <line>`, `ignored <added|deleted|changed> <path>` and `touched <path>`, and may lead with `note mtime precision: seconds`, which is not a difference.

Judge the exit status:

- `2`: the boundary could not be checked. End the run `blocked`.
- `1`: a `blocked` line, a change to tracked or untracked files, refs, index, stash or config. End the run `blocked`. The hash walk is fatal.
- `3`: only `remote-ref`, `local-branch` or `ignored` lines. Judge each as below.
- `0`: nothing to judge. `touched` lines are informational and never stop the run.

A `remote-ref` line passes when an approved fetch in `approvals`, recorded after the baseline, explains it, or a `background-fetch` entry for the same ref with the same old and new commits does. Otherwise ask the user whether a background fetch explains the moved refs. The question names each ref with its old and new commit, or "new" or "deleted"; says that an editor's or Git client's automatic fetch, such as VS Code `git.autofetch`, can move refs even with no remote configured; and recommends no answer. On yes, append one `background-fetch` approval per ref with target `<repo name>:<ref>`, decision, time, and old and new commits, then go on. A further move of the same ref asks again. On no, or no answer, end the run `blocked`.

A `local-branch` line is a new `refs/heads/<name>` other than the checkout's own branch, or a `+` config line `branch.<name>.<key>=<value>` for that name; refs and config are shared by every worktree of a repository, so the user's work in another worktree shows here. It passes when a `local-branch` approval for the same branch and commit explains it. Otherwise ask the user whether their own work in another worktree explains the branch, naming the branch and its commit, and recommend no answer. On yes, append a `local-branch` approval with target `<repo name>:<branch>`, decision, time and commit, then go on; its config lines pass with it. A later line for the same branch at another commit asks again. On no, or no answer, end the run `blocked`.

A branch that moved while another worktree has it checked out prints as a `local-branch` pair, `-` the old commit and `+` the new, with its `+` and `-` config lines `local-branch` too, and is judged the same way: the pair passes when a `local-branch` approval for the same branch and its new commit explains the `+` line, the `-` line passing with it, as its config lines do, and the question names the branch with its old and new commit. It ends the run `blocked` when it is a bundle's branch or base, since that changes what the audit read. A deleted branch, a moved branch that no other worktree has checked out, and any other config line print as `blocked`.

An `ignored` line is judged in this order:

1. Inside `<s>/audit/` of any audited repository, where `<s>` is a scratch directory the resolution below could choose, and outside this run's directory: another audit run's or a handoff's file. Accept it.
2. While any agent with the shell tool is running, or has ended since the last check: accept it as pending, under those agents.
3. Otherwise end the run `blocked`.

After every check that did not exit 1 or 2, reconcile the pending differences, from this check or one before. Once every agent a difference waits on has ended, read those agents' `runs:` logs. A difference is accounted for when a logged run's directory is inside that repository. Ignored-file changes inside a build output directory that the repository's own ignore rules exclude whole, such as `bin/`, `obj/`, `target/`, `build/` or `dist/`, group under that logged run in one record. Acceptance is per run, never blanket. Any pending difference no logged run accounts for ends the run `blocked`.

Write `baseline/<stage>-check.md`: the stage, the time, the repositories, the result (`pass` or `blocked: <reason>`), each accepted ignored-file difference with what accounts for it or `pending` with the agents it waits on, the `touched` lines as "touched, content unchanged" (for a path the brief lists as flagged, "touched, content not compared"), and the precision note when printed. A user's own edit to an audited repository during a run trips this check too. The report says so.

When a check ends the run `blocked`, say in plain words what changed and in which repository, that the audit stopped to protect it, and that `/audit:resume <run-id>` continues once the change is settled. The raw lines stay in the check file.

### Fault injection

When the manifest has a `_test` key, read `<skill>/fault-injection.md` and apply it. Its keys are `fail`, `drop_ack`, `hold`, `expire_budget_after_stage`, `plant_map_error` and `ledger_split_bytes`. Record the key in `audit-brief.md` and the report's Coverage. Without `_test`, do not read that file.

### State files

The run directory is `<scratch>/audit/<run-id>/`. `<scratch>` is the first that holds:

1. The manifest `scratch` key, which must be inside the primary repository and ignored, or inside the main checkout of a linked worktree with the same `--git-common-dir`; a key that is neither stops the run, and the rules below are not tried.
2. `scratch/`, `tmp/` or `.scratch/` in the primary repository, when present and ignored.
3. `.reimagine/`, when already ignored.
4. `<data>/runs/`.

Compare parent and child as whole resolved paths. Make `<scratch>/audit/` with `sh "<scripts>/forms.sh" mkdirs "<scratch>/audit"` and the run directory with `sh "<scripts>/forms.sh" mkdir-new "<run dir>"`, which exits 1 when it exists, so an existing id moves to the next suffix. Never add an ignore rule to make a directory ignored.

Write `stages.json` only through `stages.json.tmp` beside it, written with the file tool, then `sh "<scripts>/forms.sh" move "<run dir>/stages.json.tmp" "<run dir>/stages.json"` over the destination. Never edit a state file in place.

The registry `<data>/runs.json` is a JSON array:

```json
[ { "run_id": "2026-10-15-0912-app-123", "path": "/abs/path/to/run",
    "primary_repo": "/abs/path/to/repo", "created": "2026-10-15T09:12:00Z",
    "state": "running" } ]
```

`state` is `running` until the run ends, then `reported`, `partial` or `blocked`. `registry.sh` alone writes the registry, under a lock it takes and releases itself, with `<created>` the UTC time of the run's first invocation, which `invocations.md` holds, in the form above:

- `sh "<scripts>/forms.sh" run print registry add "<data>/runs.json" <run-id> "<run dir>" "<primary repo>" <created>` adds the run as `running`.
- `sh "<scripts>/forms.sh" run print registry set "<data>/runs.json" <run-id> <state>` sets its state.

A repeated command changes nothing, so run it again when you cannot tell that it ran. When `set` exits 3 the run has no entry: `add` it, then `set` again. On any other failure or a refusal, run the command once more. When that fails too, read `runs.json` and go on by what it holds for this run:

- No entry: `resume` and `act` cannot find this run. Say so at once. Record the limit in `audit-brief.md` when stage 1 is still writing it, else in the stage entry and `usage.md`. At the end print the JSON entry to add by hand to the absolute `runs.json` path in place of the resume command.
- An entry in the old state: say that the registry shows the old state. Record the limit in the stage entry and `usage.md`. Keep printing `/audit:resume <run-id>`.
- An entry in the new state: the registry is correct. Record nothing.

`stages.json` in the run directory:

```json
{
  "plugin_version": "0.2.0",
  "approvals": [ { "kind": "fetch", "target": "<repo name>:<remote>",
                   "decision": "approved", "time": "2026-10-15T09:15:00Z",
                   "commands": ["git -C \"<repo>\" fetch --no-tags --refmap= ..."] } ],
  "stages": {
    "4": {
      "status": "complete",
      "inputs": { "audit-brief.md": "<hash>", "groups.md": "<hash>",
                  "claims.md": "<hash>", "common.md": "<hash>",
                  "audit-evidence.md": "<hash>" },
      "outputs": ["pass1/g1.md", "pass1/tests.md"],
      "agents": [ { "type": "audit:auditor", "model": "none", "scope": "g1",
                    "started": "...", "ended": "...", "tokens": null,
                    "tokens_scope": "not reported by the host",
                    "duration_ms": 412000, "result": "complete" } ],
      "swaps": [],
      "superseded": []
    }
  }
}
```

1. Input hashes come from `git -C "<run dir>" hash-object --no-filters "<file>"`. Source and bundle inputs are recorded as shas. Stage 1 also hashes the manifest, the claims files and the questions file.
2. `status` is `running`, `complete`, `failed`, `not_applicable` or `superseded`.
3. `approvals[]` kinds are `fetch`, `live`, `export-over-1gb`, `background-fetch` and `local-branch`, each with `target`, `decision` and `time`. A `fetch` adds `commands`, the exact commands run under it, and `resolved`, each bare name with the kind it resolved to. A planned command that differs is asked again. A `live` approval adds `by` and `source` (`live/results-<k>.md:<line>`). A `background-fetch` adds the old and new commits, and a `local-branch` the branch's commit.
4. When a stage starts, write its entry `running` with its inputs. When every listed output exists and the stage's read-only check passed, write the final status. That write is the stage's last act. `stages.json` is the only record of completion.
5. Stage keys: stage 1 records `forge_hashes` and `forge_gaps` (the forge files and failed reads resume compares and retries), `review_files` (each `REVIEW.md` read at a bundle's base, by blob id) and each pull request's pinned head. Stages 2 and 3 record `output_hashes` and `failed_scopes`, stage 2 `split_files`, stage 3 `test_planted`. Stage 5 records `ledger_build` when `ledger.sh build5` never succeeded. Stage 6 records `sentinels`, `missing_positions` and `batched`. Stage 7 records `converged_check` (`pass` or `fail`) and lists split slices among its outputs. Stages 6, 7 and 8 record each live file they read, `live/findings.md`, `live/claims.md` and each `live/carried/<id>.md`, by hash or `absent`.

### Usage

At each stage boundary write `usage.md` from `stages.json`, through `<run dir>/tmp/usage.md` moved over it: per stage, each agent's type, scope, requested model, wall-clock time from `duration_ms` or start and end, and tokens labeled "not reported by the host". A number the return did not carry reads "not reported". Any sum is labeled "sum of reported numbers, not exact".

## Stage 1: orient

Read `<skill>/stages/1-orient.md` after the reading block and follow it.

## Stage 2: digest

Read `<skill>/stages/2-digest.md` when stage 1 completes. It decides applicability, chunks each document corpus, and launches the digesters.

## Stage 3: domain map

Read `<skill>/stages/3-domain.md` when stage 1 completes. It decides applicability, writes the per-ticket questions `<ticket>-M<n>`, and launches the mappers.

## Stage 4: pass one

Read `<skill>/stages/4-pass-one.md` when stage 1 completes. It launches the auditors for the tier's scopes and runs each scope's barrier and its top-ups.

## Stage 5: pass two

Read `<skill>/stages/5-pass-two.md` when the first scope clears its barrier. It launches one fresh adversary per complete pass-one report, runs the map-correction top-ups, writes `ledger/inventory.txt`, and builds and checks `ledger/5.md` with `ledger.sh`.

## Stage 6: second opinion

Read `<skill>/stages/6-second-opinion.md` and `<skill>/second-opinion-request.md` when stage 5 is complete or failed. Stage 6 runs whatever stage 5's result, unless the budget has expired. It copies the inputs with sentinel lines and writes the mandatory set with `ledger.sh mandatory`. It launches one fresh second-opinion adversary per batch of ids and checks each answer. It writes `ledger/6.md` and checks it with `ledger.sh check`.

## Stage 7: converge

Read `<skill>/stages/7-converge.md` when stage 6 is complete or failed. It runs the late adversary over `ledger.sh late-ids`, checks it with `ledger.sh late-check`, writes `gate.md` with `ledger.sh gate`, runs the merger, and checks `converged.md` with `ledger.sh check --through 7`.

## Stage 8: report

Read `<skill>/stages/8-report.md` when stage 7 is complete or failed, when the budget has expired and no agent runs, or when nothing more from stages 2 to 7 can run. It fills the report from what is on disk with `<skill>/report.md` and `<skill>/work-items.md`, applies the verdict rules, writes the `revision:` line, `claims-verdicts.md` and `work-items.jsonl`, and ends the run as Terminal states says. The report body starts `# audit report: <run-id>`.

## Stage 9: act

For `command: act`, find the run in `runs.json` by `run-id`, append the invocation block, and read `<skill>/stages/9-act.md`. Act is outside the read-only boundary and is gated by the user's approval per item.

## Resume

For `command: resume`, find the run in `runs.json` by `run-id`, append the invocation block, and read `<skill>/resume.md`. With `live: <file>`, read `<skill>/live.md` first: `live.sh` checks and imports the file, a finding result reruns stages 6 to 8, and a claim-only result reruns stages 7 and 8.

## Handoff

For `command: handoff`, read `<skill>/handoff.md` and follow its "Writing a handoff" section with the block's `out`, `verdicts` and `memory`. A handoff has no run directory and no stage entry.

## Supporting files

Read each file at its point and not before. A sentence that only says where a rule lives is not a read. The section for each command and stage names its files, Hard rules and Compaction recovery name `common.md` and this file, and Fault injection names `fault-injection.md`. Besides those:

- `report.md` and `work-items.md`: when stage 8 starts.
- `live.md`: for `resume` with `live`, and when a stage reads live files. It is a skill document, not a run file: the run's live inputs are under `live/`, and the Live checks blocks are in `<run dir>/report.md`.
- `audit-evidence.md`: never read by you. Stage 1 copies it and auditor and adversary prompts name it, except in second opinion, where it is an input copy.

All are under `<skill>/`. In the run directory: `invocations.md`, `audit-brief.md` and `stages.json`, after a compaction and at resume and act.
