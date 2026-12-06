# reimagine

The port of reimagine-engine's `reimagine` plugin 0.1.0 to the Copilot harness. One typed command over the loop, the gate and the audit. `/reimagine` reads what the three recorded on this machine for a change, recommends the next stage, asks, and starts that one stage.

Status: the port's 0.1.0 ran on the host twice, on 2026-12-06, in the sessions of acceptance item 12 that the runner of `tests/host/` drove, over toy stages and a stand-in for `gh`. In the first run no case of the item passed; in the second, two of its four cases passed, one failed one check and one is not shown. The sessions showed the host's skill tool loading `loop:run`, `gate` and `audit:run` by name alone, each toy stage reading the printed line as its request, the pull request of the current branch read for "this branch", an option's cost given whole, and a closed question that starts nothing. The second run also showed two faults, changed in the skill's text since and not run again: the tool's list of options gave starting nothing last where the read has it second, and one session wrote two commands and a variable in one call, which the runner refused. No session has run it over the real stages, and no person has typed `/reimagine` in the window. On the same day the script read copies of records that the port's `loop`, `gate` and `audit` wrote in the Agents window on 2026-12-03 (`docs/acceptance.md` in the port's repository, item 12).

## Requirements

`git`, Node 22 or later, and on GitHub `gh` with a login. The loop, the gate and the audit are separate plugins of this marketplace; install the ones you want it to start.

## Install

Uninstall the source's `reimagine` first, since the plugin keeps the source's name.

In the Agents window, add the marketplace `vibecodedapps-official/project-reimagine` in the Agent Customizations editor and install `reimagine`.

In Copilot CLI or a Copilot session:

```
/plugin marketplace add vibecodedapps-official/project-reimagine
/plugin install reimagine@project-reimagine
```

These are the documented forms, and neither was run for `reimagine`; the runner installed it from its folder with `copilot plugin install <folder>` on 2026-12-06.

## Use

Type `/reimagine` followed by ticket ids, `PR <n>`, a branch name, a manifest path or words for new work. With nothing after it, it takes the current branch. Only the typed command starts it; "reimagine loop", "reimagine gate" and "reimagine audit" still reach the three stages themselves. The Agents window lists a skill named as its plugin by that name alone, as it does `/gate` and `/rules` (`docs/acceptance.md`, items 8 (g) and 9 (a)); no run has listed `/reimagine`.

It shows the state it found, then asks one question: the recommended stage first, then two or three other options, or your own answer. Each option that starts a stage says what that start approves with no further question and what the run may cost. After your answer it prints the stage's command with its request, as the line you would type, starts that stage and adds nothing after the stage's report. Type the same line again for the next stage.

It writes no file and posts, pushes and commits nothing itself. Each stage keeps its own permission statement and its own questions.

## Which stage it recommends

The first row that matches wins.

| Row | State found on this machine | Recommended | Other options |
|---|---|---|---|
| 1 | No record, no commit and no pull request | loop | loop with "plan only"; stop |
| 2 | The pull request is merged or closed | nothing | audit; loop for new work |
| 3 | A loop, gate or audit run is recorded as still running | nothing, since another session may hold it | that stage |
| 4 | The loop ended `interrupted`, `blocked`, `stopped` or `plan-only` | loop, on the same branch | gate, when the branch is pushed; stop |
| 5 | Commits and no gate record | gate | audit; loop |
| 6 | The gate ended `interrupted`, `blocked`, `stopped` or `unconverged` | gate | loop; audit |
| 7 | The gate passed at a head other than the current one | gate | audit; loop |
| 8 | The gate passed at the current head and no finished audit names it | audit, resumed when a run for this head exists | gate; stop |
| 9 | A finished audit names the current head | nothing; it gives the verdict and the report | gate |

Under row 5 a change of fewer than 500 changed lines puts "stop" first, since the loop suggests no gate at that size. The current head is the pull request's head, else the remote-tracking ref as last fetched, else the local branch.

## The cost line

Each option gives the stage's cap: the loop's run budget, the gate's budget and pass cap, the audit's tier as the changed lines set it. Beside it stand the minutes of the last finished run of that stage recorded on this machine, with that run's changed lines where git still gives them, and for the gate its passes, with the dollars of its reviews where its record holds them. It gives no forecast.

## Limits

- It reads this machine only. A stage run on another machine shows as `no record on this machine`.
- A gate or audit record counts only for the head it names.
- An audit run is matched to a change by its pull request, so a branch with no pull request never reaches row 9. An unfinished run is resumed only when the audit's registry lists it; otherwise a new run is offered.
- The base branch is the one in the request, else `base` in `.reimagine.json`, else the remote's default branch, else `main`. With none found it asks.
- On a host other than GitHub the loop opens no pull request; the gate then runs on the branch checked out in the session's repository.
- A stage's plugin that is not installed is named with its install line, and nothing starts.

## What differs from the source

- The skill has no `allowed-tools` key, and nothing is pre-approved. Under a permission level that asks, each of its reads, `git rev-parse`, a `gh` read and the script, is its own prompt.
- The start of a stage. The host's skill tool takes a skill's name and no words, from a read of the installed runtime and from the calls of the run of 2026-12-06. So the skill prints the stage's command with its request as one line, then loads the stage by the name the session's list of skills gives it, which may leave out the plugin's name, and the stage reads that line as its request. Where a session has no such tool, or the tool does not load the stage, the printed line is yours to type.
- The script finds the audit's registry at `runs.json` in `project-reimagine/audit` under the folder `COPILOT_HOME` names, else under `.copilot` in your home folder.
- The gate's skill is named `gate`, the name the Agents window lists, where the source has `gate:gate`.
- The gate's cost line gives dollars only for a run whose record holds them. The port's gate reviews with its stand-in and records none, so a run of the port's gate shows its minutes and passes alone.
- No command holds `&&`, a pipe or a redirect, a ticket goes to the script in double quotes, since a shell reads a bare `#12` as a comment, and a `gh` read for a manifest's bundle in another repository runs after a change of folder in a form that runs nothing when the change fails.
- A manifest typed after `/reimagine` goes to the gate as `the manifest "<path>"`, the form the gate reads; the source hands the gate the bare path, which the gate does not read as a target.
- The install line it gives for a missing stage names the marketplace `project-reimagine`.
- The words that name the change, such as `PR 73` or "this branch", are not handed to the stage beside its request, which already names the change.
- The current branch goes through the pull request read under its name, and each option's approval and cost are given whole and unchanged. The first run of 2026-12-06 showed a session that skipped the read for "this branch" and one that cut a cost to its ceiling; the second showed both as the text now asks.
- The list of options the question tool shows keeps the order of the read, and the toplevel is read in a call of its own. The second run of 2026-12-06 showed a list with starting nothing last, and a call that held two commands and a variable.
- A question that is closed without an answer is treated as one no one can answer: the skill prints the state, the recommendation and each option's line, and starts nothing. The source names only a session where no one can answer or that has no question tool.

The plugin keeps the source's name, `reimagine`, so the source's `reimagine` is uninstalled before this one is installed in the same profile. `docs/decisions.md`, decision 20, gives the reason for each.

## Uninstall

In the Agents window, the Agent Customizations editor's Uninstall. In Copilot CLI or a Copilot session, `/plugin uninstall reimagine`. The documentation gives the command the manifest's name alone, so with two installed plugins named `reimagine` the command does not say which one it removes.

An uninstall leaves nothing of its own: the skill and its script write no file.

## License

Apache-2.0. See `LICENSE`.
