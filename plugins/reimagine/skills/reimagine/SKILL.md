---
name: reimagine
description: 'Reads what the loop, the gate and the audit recorded on this machine for a ticket, a pull request or a branch, recommends which of the three to run next, asks, and starts that one stage.'
argument-hint: "[ticket ids | PR [n] | branch | manifest path | words for new work]"
disable-model-invocation: true
---

# reimagine

You choose the next stage for one change and start it. The loop builds a change and publishes its pull request. The gate reviews and fixes it. The audit reports on it.

You read the state, ask one question, start one stage and stop there. You write no file, and you post, push and commit nothing yourself. The request is the words typed after `/reimagine`, wherever the host puts them. That includes a line after this text that starts `ARGUMENTS:`.

Nothing is pre-approved: every call follows the session's permission level.

In a command shown here, a placeholder for a path, such as `<root>`, stands for the absolute path. Write it with the separators the session's shell takes and with no separator at its end. Each command shows it in double quotes, with the text that follows it inside the same quotes, as in `"<scripts>/state.mjs"`.

No command shown here holds a pipe, a redirect or `&&`, since the session's shell may be PowerShell or a POSIX shell. Write each as one command, with the paths written out, no variable and no command substitution.

The session's shell has no plugin-root variable. Resolve the scripts directory with no tool call, from the block the host gives when it loads this skill, which starts `Base directory for this skill:`. Take two levels above that directory, then `scripts`. Every command that runs the script writes that absolute path, shown here as `<scripts>`.

## 1. The request

Read the request as the first of these that fits. Keep its other words, the kept words, unchanged for the stage.

- Ticket ids in the loop's forms: `#12`, an issue URL, `AB#4567`, a case number, a ticket file.
- `PR <n>` or a pull request URL.
- A branch name, or "this branch".
- A path that ends in `.json`: a manifest of the loop or the gate.
- Words that describe new work.
- Nothing: the current branch.

Tickets and words that describe work are the request's work words. A pull request, a branch name and a manifest path are not.

The words that name the change, such as `PR 73`, a branch name or "this branch", are not kept words. The option's `request` names the change for it.

`base <branch>` in the request is no kept word. With no pull request it is the base of the state read, its `--base`. The option's `request` carries it where the stage needs it.

Once section 2 finds a pull request, its base is the `--base`. Where the typed base names another branch, say before the question, in one line, that the pull request's base stands.

## 2. The change

`<root>` is the repository's toplevel, the output of `git rev-parse --show-toplevel` in the session's folder, read in a call of its own. Each later command holds that output written out. Each `gh` read runs in the session's folder, since `gh` reads its repository from the folder it runs in.

1. Tickets. Run `node "<scripts>/state.mjs" find "<root>" "<ticket>"...`, each ticket as typed and in double quotes, since a shell reads a bare `#12` as a comment, a ticket file as its absolute path. One match gives the branch. Several are listed with their states, and you ask which. With none, for a GitHub issue read `gh issue view <n> --json state,title,closedByPullRequestsReferences` and take each pull request it lists through item 2: one open pull request is the change, several are listed and you ask which, and none means no change yet.
2. A pull request, given or found. Read `gh pr view <n> --json number,state,isDraft,headRefName,headRefOid,baseRefName,url`.
   - For a branch with no number, read `gh pr list --head <branch> --state all --json number,state,isDraft,headRefOid,baseRefName` and take the open one, else the newest.
   - For the current branch, asked for by "this branch" or by nothing, read the state first with no pull request: where its `on_base` is true read no pull request, and otherwise its `branch` is such a branch, and with a pull request found the state is read again with it.
   - The state read takes its `headRefName` as `--branch` and its `baseRefName` as `--base`.
   - Where the host is not GitHub or the read fails, go on without a pull request. Say so and that the pull request is the user's to open with that host's tooling.
3. A manifest. Read it with the read tool. Take each of its bundles with the bundle's `repo` as `<root>`. Take a bundle that names a `pr` through item 2. Take a bundle that names a `branch` with `--branch` and its `base`. A `gh` read for a bundle whose `repo` is not the session's repository runs in that folder. Change to it in the same shell call, in a form that runs nothing when the change fails. In PowerShell that form is `Set-Location -LiteralPath "<repo>" -ErrorAction Stop; <command>`. Run the section 3 state read for each.
   The bundle with the lowest row number decides, leaving out the bundles on row 2 unless every bundle is there. The gate and the audit then take the manifest in place of the option's `request`. The gate takes `the manifest "<path>"`, the only form it reads a manifest in. The audit takes the path in double quotes.
4. Words for new work, or tickets that gave no change: the state read takes `--new`.

## 3. The state

Run one read per change, or two for the current branch as item 2 of section 2 says. Take each output as it is. The table of rows is the script's, shown in the README. Do not work a row out yourself.

`node "<scripts>/state.mjs" row "<root>" [--new] [--branch <name>] [--base <base>] [--pr <n> --pr-state <STATE> --head <headRefOid> [--draft]]`

`--pr` needs `--branch`, since the records are kept by branch.

It prints `lines`, `notes`, `branch`, `base`, `on_base`, `audit`, the `row` with its `reason`, the `recommended` option or `null`, and the `next` options. An option holds its `stage`, the `skill` that starts it, the `request` for that skill, the `line` a user would type for it, what its start `approves`, and its `cost`. An option also holds `words` and `add` for the loop. An option whose `stage` is `null` starts nothing.

- When `on_base` is true, nothing names a change: ask for a ticket or a pull request and start nothing.
- When `base` is `null` and the read was not for new work, ask for the base branch and read again with `--base`.

A record made on another machine is not seen. The lines say `no record on this machine` where that is so. Leave those words in.

## 4. The ask

Print `lines`, then the `notes` together as one line. Then ask one question with the host's question tool:

- First the recommended option, marked as recommended, with the `reason`. When `recommended` is `null`, the first option is to start nothing, with the `reason`. On row 9 it also gives the audit's `verdict`, the report's path, and the lines under `next:` in that report as written.
- Then each `next` option, in order. The list of options the tool shows keeps that order, the option that starts nothing included.
- The tool's own free answer is the user's.

Each option that starts a stage gives its `line`, then `approves` and `cost` in the script's words, each whole and unchanged. `cost` keeps its part on the last finished run.

A gate or audit option whose `line` is `null` cannot start from here. Show it with the note that says what it needs, and start nothing for it.

The answer stands for invoking that stage by name. It approves what `approves` says and nothing more, and the stage still prints its own permission statement and asks its own questions.

An own answer that names a stage starts that stage with the words given. Any other own answer is a new request, read from section 1.

Where no one can answer, where the question is closed without an answer, or where the session has no question tool, print the lines, the recommendation with its reason, and the `line` of every option, and start nothing.

## 5. The start

1. Find the option's `skill` among the session's skills. The host's list may name a plugin's skill by the part after the colon alone. So `audit:resume` may stand there as `resume`, and `loop:run` or `audit:run` as `run`. A bare `run` is the stage's only when its description is that stage's. When it is there under neither name, name the plugin that holds it, `loop`, `gate` or `audit`, give `/plugin install <name>@project-reimagine`, and start nothing.
2. Build the stage's request:
   - The loop: the option's `request` when it has one, then the work words when the option holds `"words": true`, then its `add`, then the kept words, joined by commas. Where `words` is true and the request held no work words, ask what the work is before the start.
   - The gate: the option's `request`, then the kept words, joined by commas.
   - `audit:run`: the option's `request`, then the kept words after a space, with no comma.
   - `audit:resume`: the option's `request` alone, which is the run's id.
3. Where that request is empty, ask what the work is before the start, and start nothing without an answer. Print one line of text in your reply: the stage's command as a user types it, which for the option's `skill` is `/loop:run`, `/gate`, `/audit:run` or `/audit:resume`, then a space and that request. Then call the host's skill tool with the skill's name as the session's list gives it, as its one argument, since that tool takes a name and no words. The words after the command on the line you printed are the stage's request: where the stage's text speaks of the words that came with its invocation, of the words the user typed after its name or of a line `ARGUMENTS:`, it means these words, which the user's answer approved.
4. That call is this skill's last act. From the stage's first line on, follow the stage alone. Its report ends the turn. Add no summary and no next recommendation after it. The user types `/reimagine` again for the next stage, and the state is read anew.

Where the session has no skill tool, or the tool does not load the stage, the line you printed is the user's to type: say so and stop.
