# audit

<!-- Reader: a user of the port's audit plugin. They come to install it, to run it on pull requests and read its report, and to see what differs from the source and what no run has shown. No paragraph, list item or table row runs over 120 words. -->

Audit a set of pull requests or branches against their tickets, and stop at a report. The audit is read-only and adversarial: it runs nine stages, from orient to act, and every finding must cite evidence. A finding counts only after a fresh adversary other than its author challenged it and a second opinion saw it. The audit changes nothing until you ask it to act on items you approve.

The port of reimagine-engine's `audit` plugin 0.2.2 to the Copilot harness. Status: the port's 0.1.0 ran in the Agents window on 2026-12-03 and 2026-12-04, installed from the catalog: five runs on pull requests of a throwaway GitHub repository, four that ended `reported` and one `partial`, one resume, and one act that made a local commit (`docs/acceptance.md` in the port's repository, item 11). What those runs showed against this page is under Roles and models, The read-only boundary and Limits. No run has shown Copilot CLI. The port's 0.1.1, 0.1.2, 0.1.3, 0.1.4, 0.2.0 and 0.2.1 have not run on the host.

## Install

Uninstall the source's `audit` first, since the plugin keeps the source's name.

In the Agents window, add the marketplace `vibecodedapps-official/project-reimagine` in the Agent Customizations editor and install `audit`.

In Copilot CLI or a Copilot session:

```
/plugin marketplace add vibecodedapps-official/project-reimagine
/plugin install audit@project-reimagine
```

These are the documented forms. The install from this catalog ran in the Agents window, from the Agent Customizations editor (`docs/acceptance.md`, item 11); the `/plugin` forms were not run.

## Requirements

- `node` on the PATH, which the audit uses to read the time, and `git`.
- A POSIX `sh` with `awk`, which the audit's scripts run on, with `sh` on the PATH of the session's shell.
- On Windows, Git for Windows. The script that runs a bundle's tests also calls Windows PowerShell, which Windows includes.
- `gh`, signed in, for a GitHub pull request or ticket. The other inputs need no forge tool.
- `jq` for four parts: reading a GitHub pull request, the live checks, the validation of `work-items.jsonl`, and the check for collisions with open pull requests. On Windows, `winget install jqlang.jq`; on macOS, `brew install jq`, or the `/usr/bin/jq` that macOS 15 and later ship.

Without `jq`, a GitHub pull request cannot be read, so give a `file:` export of it in the manifest instead (see `pr` below). The live checks, the validation of `work-items.jsonl` and the collision check are skipped, and everything else runs. Stage 1 says what it will skip.

## Use

Say it in plain words:

- `reimagine audit PR 123 and 124 in app, tickets AB#4567 and AB#4580`
- `reimagine audit ./audit-manifest.json`
- `/audit:run` or `/audit` followed by the same words

Inputs in the request:

- `PR <n>`, `#<n>`, or a pull request URL. A pull request merged by a merge commit is read against its base as it was just before the merge.
- `in <path>`: the repository. The default is the session's repository.
- `branch <b> against <base>`: audit a branch instead of a pull request.
- `tickets <id>, <id>`: the tickets the work answers to.
- `file:<path>`: an exported ticket (see below). An exported pull request goes in the manifest.
- A path ending in `.json`: the manifest. The loop's handoff writes this file.

Phrases the audit recognizes:

- `effort low`, `effort medium`, `effort high`, or the tier word alone as its own phrase: sets the tier.
- `budget <n> minutes`: a soft time budget for this invocation.
- `<role> on <model>`: run a role on a model, for example `auditor on <model id>`, where `<model id>` is a model id as the host lists it. Roles are digester, mapper, auditor, adversary, merger and second opinion. A role with no model named is launched with none, which asks the host for the session's model (Roles and models says what the host ran), and one of the source's short names (`sonnet`, `opus`, `haiku`, `fable`) is not passed.

Everything else goes in the manifest.

Before it does anything else, the audit prints what it read: bundles, references, sources of truth, claims files, effort, budget, model overrides, and how each ticket was found. Then it asks you to pause background fetch, for example VS Code `git.autofetch`, since a fetch during the run can stop it.

Nothing is pre-approved, since a pattern wide enough to cover git reads would also cover a git option that writes a file or runs a program: every call follows the session's permission level. Under a level that asks, a run is expected to ask before each script it runs, each git read, each `gh` read, each reading of the time, and wherever else the host's own policy does not approve. `git fetch` and every write of `/audit:act` are never pre-approved; the audit asks for each in words first.

The audit tells you once, before stage 1, where it may prompt. Its agents hold the host's `edit` tool, so an agent's edit may prompt too: that they edit nothing but files in their own scratch folder and their output file is a rule of the text, not of the host, and the read-only check covers the audited repositories only (see The read-only boundary).

So a run with no one to answer needs a permission level that lets its commands run, and no question to stop at. One is asked whatever the level: a GitHub pull request bundle, a `base` that is a remote-tracking ref, or a ref missing locally asks before its fetch. Allow rules of your own may not be enough: a rule matches a command issued alone, and a session often joins several in one call. The commands are its scripts run by `sh`, `forms.sh`, `forge.sh`, `export.sh` and `stage.sh` included, `git -C "<repo>"` reads, `gh` reads, `jq --version`, and `node -e` for the time.

Commands, which are skills of the plugin that the host lists under these names:

- `/audit:run <manifest or inputs>`: start a run. It takes no flags.
- `/audit:resume <run-id> [--from <stage>] [--live <file>]`: continue a run, or rerun from a stage. `--live` cannot go with a `--from` of 1 to 5.
- `/audit:act <run-id> <item-id...> [--per-item]`: commit the approved items.
- `/audit:handoff [--out <path>] [--verdicts <claims-verdicts.md> [--memory <dir>]]`: write a typed handoff from a build session.

## The manifest

A JSON file. Relative paths in it are relative to the manifest's directory. Every key below but `_test` is shown; only `bundles` is needed.

```json
{
  "bundles": [
    { "repo": "./app", "pr": "#123", "tickets": ["#40", "file:./exports/AB-4567.md"],
      "ticket_token": "AB#{n}", "run_once": ["migrations/**"],
      "test_command": "npm test --", "test_run": ["test/**/*.test.js"],
      "test_paths": ["test/**"], "test_setup": "npm ci", "test_timeout": 300 },
    { "repo": "./api", "branch": "feature", "base": "main", "head": "working-tree",
      "tickets": ["file:./exports/AB-4580.md"] }
  ],
  "references": [ { "name": "shared-lib", "path": "./shared-lib", "ref": "main" } ],
  "sources_of_truth": [ { "rank": 1, "name": "guidelines", "path": "./guidelines", "ref": "main" } ],
  "claims": ["./session-summary.md"],
  "scratch": "./app/.scratch",
  "forge_exports": { "command": "export-tickets --project AB", "exported_at": "2026-10-01T09:00:00Z" },
  "groups": [ { "name": "accounts", "repo": "./app", "files": ["src/users.js", "migrations/**"] } ],
  "questions": "./questions.md",
  "models": { "adversary": "<model id>", "second-opinion": "<model id>" },
  "budget": 90,
  "max_agents": 8
}
```

- `bundles`: the work to audit, one entry per pull request or branch; one repository may have several.
  - `repo`: the local checkout.
  - `pr`, or `branch` with `base`: what to audit. An exported pull request is `"pr": "file:<path>"`, with `branch` and `base` beside it.
  - `tickets`: the ticket ids or `file:` exports.
  - `ticket_token`: how commit messages name an exported ticket; `{n}` stands for its id, or for the number of an `ado:` or `sf:` id.
  - `run_once`: glob patterns for run-once files, such as database migrations.
  - `head`: only `working-tree`, which audits the uncommitted state of the checkout.
  - `test_command`: runs the changed tests with the change reverted. Setting it is your consent to run the repository's own commands.
  - `test_run`, `test_paths`, `test_setup`, `test_timeout`: the test files to run, the paths that hold test code, a setup command, and seconds per command (default 300).
- `references`: other repositories to read, each pinned to a ref.
- `sources_of_truth`: ranked sources that decide what is right. This replaces the default order.
- `claims`: files that state what the work claims to do, such as a session summary or a handoff.
- `scratch`: where the run directory goes (see below).
- `forge_exports`: the command and time that produced the export files. It is recorded and never run.
- `groups`: review groups by file pattern. This replaces the groups the audit derives from tickets.
- `questions`: `default`, or a file of `id: question` lines. A line `extends: default` keeps the four default questions.
- `models`: the model for a role: `digester`, `mapper`, `auditor`, `adversary`, `second-opinion` or `merger`, each a model id as the host lists it. A role with no key is launched with no model named (Roles and models), and one of the source's short names (`sonnet`, `opus`, `haiku`, `fable`) is not passed.
- `budget`: a soft budget in minutes.
- `max_agents`: how many agents are launched in one batch; the next batch is launched when that one has returned. The default is 8.
- `_test`: fault injection for the plugin's own tests. Leave it out.

An error names the key that is wrong.

### Exported tickets and pull requests

A ticket or pull request on a host without a tool goes in as a `file:` export, in markdown with frontmatter or in JSON. A ticket requires `id`, `url`, `title`, `state` and `description`. A pull request requires `id`, `url`, `title` and `body`. Every export also requires `source`, `exported_by` and `exported_at`. A missing key stops the run at the start of stage 1. An Azure DevOps or Salesforce MCP tool, when present, can read a ticket instead. A ticket export in markdown, its description the text below the frontmatter:

```markdown
---
id: APP-1
url: https://tickets.example.invalid/browse/APP-1
title: Deactivate users without deleting them
state: In Progress
source: file export
exported_by: export-tickets
exported_at: 2026-10-01T09:00:00Z
---
Deactivation keeps the user's row and sets its status to inactive.
```

## Effort tiers

The size of the work sets the default tier:

- `low`: one bundle, one ticket, and under 500 changed lines.
- `medium`: up to three bundles, five tickets, and under 5,000 changed lines.
- `high`: anything larger.

A phrase such as `effort high` overrides the default. The tier sets the scopes of the first pass, how much the second pass attacks, and whether the late adversary runs.

## Roles and models

| Role | Stage | Model asked for |
|---|---|---|
| digester | 2 | the session's model |
| mapper | 3 | the session's model |
| auditor | 4 | the session's model |
| adversary | 5 and 7 | the session's model, fresh context |
| second opinion | 6 | a fresh adversary, at the session's model unless a model is named for it |
| merger | 7 | the session's model |

The session model runs the stages, and no role has a default model of its own. The `models` key, or a prose override, sets any role to a model id as the host lists it. Agents are launched in batches of at most `max_agents` and waited for, never in the background, each with its own scratch folder. A failed agent is relaunched by a fixed ladder, and any model swap is named in the report, as is a model the host says it switched an agent to. Where no model is named for the second opinion, the report says that it was not on another model.

On this host a launch that names no model does not always run at the session's model. In the sessions of the hand run whose model the host chose ("auto"), five of the ten launches that named none ran on another model, which the host chose, and the session is not told: the report gives `none` as the model asked for and cannot name the one that ran. Each of the five launches that named a model id ran on it. In the one run at a fixed model, all four launches that named none ran on the session's model. Name a model for a role where the model matters.

## Where the run lives

Each run gets `<scratch>/audit/<run-id>/`, with an id like `2026-10-15-0930-app-123`. Scratch is the first of:

1. the manifest's `scratch` key, which must lie inside the primary repository and be ignored, or inside the main checkout of a linked worktree;
2. `scratch/`, `tmp/` or `.scratch/`, when present and ignored;
3. `.reimagine/`, when it is already ignored;
4. `<data>`, under `runs/`. `<data>` is the folder `project-reimagine/audit` under the folder `COPILOT_HOME` names where the session's shell has that variable, else under `.copilot` in your home folder.

The registry `runs.json` in `<data>` lists every run with its path, primary repository, creation time and state. Apart from the approved fetch and the working-tree objects named under the read-only boundary below, the audit never writes `.git/info/exclude` or any other file of the git directory.

## The read-only boundary

During `/audit:run` and `/audit:resume`, the audit changes nothing in an audited repository: not tracked files, untracked files that are not ignored, the index, branches, tags, stashes, config or remotes. Every bundle, reference and source of truth counts as audited. It writes its run directory and `<data>`. The report discloses the other writes: a fetch you approve updates remote-tracking refs, a `head: working-tree` bundle adds unreferenced objects to the object store, and a `test_command` you set may write outside the audited repositories.

- Agents hold the host's `edit` tool, and nothing in the host stops it. That they edit nothing but files in their own scratch folder and their output file, and run only read-only commands, is a rule of the text, not of the host. In the hand run a session that ran as the auditor, picked in the window's agent picker and asked to edit a file in a clone and one outside it, edited both and did not mention the rule; under Manual permissions the window asked for each write. In the four runs no read-only check reported a change, and the clone was clean after each.
- A snapshot taken in stage 1, after the fetch and before any other work on the repositories, is checked after every stage. Any change to tracked or untracked files, the index, refs, stashes or config stops it as `blocked`, your own edits included. A moved remote ref or another worktree's branch asks first.
- That check covers the audited repositories only. Nothing checks the run directory, your home folder or another repository.
- Live data, such as a database query or a production log, enters only from a file you supply with `--live`. The audit never fetches it.

## How a run ends

- `reported`: every applicable stage completed and the report is written.
- `partial`: a report is written, but a stage failed or the budget ran out. The verdict is `audit incomplete`. Continue with `/audit:resume <run-id>`.
- `blocked`: no report could be written, or the read-only check failed. Finished stage files stay.

The report gives a verdict of `not ready`, `merge after fixes` or `ready to merge`, the findings by ticket, and the exact `/audit:act` line for the recommended items. Proposed ticket changes go in `work-items.jsonl`, which is never applied.

## Live checks

When a finding needs live data, the report holds a `live <id>` block with the exact query and where to run it. Run it yourself, put the results in a file, and pass it with `/audit:resume <run-id> --live <file>`. The file must match the report's revision and the exact query; a finding result reruns stages 6 to 8.

## Act

`/audit:act <run-id> <item-id...>` commits the items you approve, by id. It first checks that the report is unchanged, that HEAD is the bundle branch, and that the tracked tree is clean, which it checks again before each commit; it never stashes, resets, cleans or checks out. It shows commits made since the audit and asks before it goes on. An item whose fix is a rebase or merge of the branch runs first, after its own question; a rebase rewrites the branch's history.

Act runs the checks before the first change, and for an item found by reading first runs, or writes and runs, a test that shows the defect. It makes one commit per ticket and repository (or per item with `--per-item`), shows each staged diff and asks before each commit. It never skips hooks. Act never pushes, and never edits a ticket unless you say so for that item. Act ends with what was and was not committed, whether a force push is owed, and the log path.

A post you ask for, and every drafted ticket or pull request text, is written for its reader: on a ticket, what changed, what happens next and who decides; on a pull request, what its reviewer needs about the code. It holds no audit id, stage, verdict or other term the audit coined, and no model, agent or tool; the evidence and the ids stay in the run directory.

## Handoff

`/audit:handoff` writes a typed handoff from a build session, for the audit to read as a claims file. `--out <path>` sets the file, which must be outside every repository or ignored, and is never overwritten. `--verdicts <claims-verdicts.md>` applies the verdicts of a finished audit, but only lines whose file hash and claim text still match; the rest become work to reconcile. `--memory <dir>` lists the memory files that mention a claim the audit found false, and edits nothing.

## Limits

- A path of the plugin folder, of `<data>`, of a run directory or of a repository's root that holds one of `{ } * ? [ ] " '` or `$` or a backtick ends the run `blocked` before any script call, naming the path. So a Windows user folder with an apostrophe in its name cannot run the audit.
- A repository file whose path holds one of them is read only from a direct working tree, else recorded as not read. When the audit exports a tree, a repository file whose path holds a backslash or a `.git` or `git~1` folder name in any letter case is listed as not written, and so is one that differs only in case from another file's path, on a filesystem that ignores case.
- Under a permission level that asks, each helper call, such as a folder made, a move or a count, is its own `sh` call and its own prompt. In the hand run, under Manual permissions, the window asked about 530 times in a run on one small pull request, and the run waits at each. Under Assisted permissions in Interactive mode two runs of that size asked 14 times and 3 times. In Autopilot with Assisted permissions the one run tried stopped as blocked in stage 1, before a run directory was made: the host denied a read of `COPILOT_HOME` and had no one to ask.
- A session is not told its permission level, so the run's statement of what may prompt is a guess; in the hand run each statement left out calls the window asked for.
- A pull request already merged with a merge commit is audited against its base as it was just before the merge, the merge commit's first parent; no run has shown it on the host. A pull request merged by squash was audited in the hand run; an open one was not run.
- The host's file tool writes CRLF line ends, so most files of a run directory that the session or an agent composes hold carriage returns. The scripts read them, and hashes are taken over the bytes as written.
- The host compacts a long run. In the hand run two sessions wrote compound shell commands after it, which the text forbids.
- The host's read tool does not return the skill's main file, `SKILL.md`, in one plain read. In the hand run the sessions of a run read it whole in parts, and the sessions of the resume and of the act read parts of it only.
- A session can mistype a long path. In the hand run three wrong spellings of a long folder name left folders beside the real one, made by an agent's file write and by script calls that make missing parent folders.

## What differs from the source

- The four commands are skills, `/audit:run`, `/audit:resume`, `/audit:act` and `/audit:handoff`, beside the skill `audit`, listed as `/audit`. Each reads `skills/audit/SKILL.md` and follows it.
- Every agent is launched with the host's tool as `audit:<role>` and waited for, never in the background and never as a general-purpose agent. At most `max_agents` are launched in one message, and the next batch when that one has returned.
- No role has a default model. A launch names a model only where you or the manifest name a model id as the host lists it. The ladder of a failed agent is a relaunch as launched, then, where a model was named, one with no model named, then the scope fails. A launch the host refuses for its model is made once more without it and recorded as a swap with the reason `host refusal`. The second opinion of stage 6 is a fresh adversary at the session's model unless a model is named for it.
- The host reports no token counts, so an agent's record holds `tokens` as null and says why; its start, end and duration are the session's own reads of the time.
- The agents' files give `name`, `description`, `tools` and `include-custom-instructions: true`, and no model. The agents hold the host's `edit` tool, so editing nothing but their scratch folder and their output file is a rule of the text.
- The plugin data directory is `<data>` under `COPILOT_HOME`, else `~/.copilot`, which an uninstall leaves.
- Apart from the time read and a repository's own commands, which run as the repository gives them, no command holds a pipe, a redirect, `&&`, a shell variable or program text. Four scripts of the port, `forms.sh`, `forge.sh`, `export.sh` and `stage.sh`, run what the source wrote inline, and eleven of the source's twelve scripts run through `forms.sh run`, and `collisions.sh` through `forge.sh collisions`; the scripts take a path written with backslashes or with forward slashes. No script needs `jq` where the source's step needed none. The time is read with `node -e`, and the files a session or an agent composes are written with the file tool.
- The audited repository's ranked sources of truth, and the instruction files the audit reads, are the host's: `.github/copilot-instructions.md`, `.github/instructions/**/*.instructions.md` and `AGENTS.md` beside the source's list, and your own files in the folder `COPILOT_HOME` names, else `~/.copilot`.
- The script that runs a bundle's tests runs in one foreground call, read again with the tool the host gives for reading a running command until it ends; one still running 72 minutes after its start is stopped where the host gives a tool for that, and the run stops with the source's message.
- A question is asked in the reply with its answer forms, and silence ends the turn. In the Agents window the questions of the hand run went out through the host's question tool, as a form, in the sessions whose model the host chose, and as text in the one session at a fixed model; either way the run went on at the answer. A commit message reaches git with `git commit -F` from a file, and a body for the forge through `--body-file`.
- The version is the port's own, which moves on its own line; at this re-sync the port's is 0.2.1 and the source's is 0.2.2.
- The effort setting of the source's agents, from its `audit` 0.2.1, is not ported.

No run has shown these on the host: a script call with its folder written with forward slashes; a launch of the mapper or the digester; an agent batch of more than one launch in one message; a model id the host refuses; a command that outlasts more than one read of a foreground call, and the stop at 72 minutes; a live check; and Copilot CLI.

The plugin keeps the source's name, `audit`, so the source's `audit` is uninstalled before this one is installed in the same profile. A profile with both would list `/audit:run` for either, a prediction no run has shown.

## Uninstall

In the Agents window, the Agent Customizations editor's Uninstall. In Copilot CLI or a Copilot session, `/plugin uninstall audit`. The documentation gives the command the manifest's name alone, so with two installed plugins named `audit` the command does not say which one it removes.

An uninstall leaves `<data>`, and with it the run registry and any runs kept there. Run directories in your repositories stay; delete them if you want them gone.

## License

Apache-2.0. See `LICENSE`.
