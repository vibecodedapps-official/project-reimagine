# gate

<!-- Reader: a user of the port's gate plugin. They come to install it, to run it over a pull request, a branch or a loop manifest, and to see what differs from the source and what no run has shown. No paragraph, list item or table row runs over 120 words. -->

The port of reimagine-engine's `gate` plugin 0.2.0 to the Copilot harness. Run code-review passes over a pull request, several, or a loop manifest, fix what each pass finds, and stop at a verdict. The gate runs after the loop and before the audit: the loop ships a reviewed pull request, the gate converges the reviewer on it, the audit challenges the result. It keeps a record keyed by branch, so running it again on the same branch continues where it stopped.

Status: the port's 0.1.0 ran in the Agents window on 2026-12-02, installed from its folder: two branch targets to `pass`, each with one fix, and one resume (`docs/acceptance.md` in the port's repository, item 9). On 2026-12-03, installed from the catalog, it took a manifest the port's `loop` wrote, with "no fixes", and a pull request target to `pass`, each with nothing to fix (item 10 (d)). No run has shown a fix on a pull request or manifest target, or Copilot CLI. The port's 0.1.2, 0.1.3 and 0.2.0 have not run on the host.

## Requirements

Node 22 or later, and `git`. On GitHub, `gh` with a login. A repository's `checks`, and those a loop manifest's bundle carries, run in the session's shell, which on Windows may be PowerShell, so a check written in a POSIX form may fail there.

## Install

Uninstall the source's `gate` first, since the plugin keeps the source's name.

In the Agents window, add the marketplace `vibecodedapps-official/project-reimagine` in the Agent Customizations editor and install `gate`.

In Copilot CLI or a Copilot session:

```
/plugin marketplace add vibecodedapps-official/project-reimagine
/plugin install gate@project-reimagine
```

These are the documented forms. The install of `gate` from this catalog ran in the Agents window (`docs/acceptance.md`, item 10 (a)).

## Use

Say it in plain words, or type `/gate` followed by the same words. `/gate` is the name the Agents window lists for this skill (`docs/acceptance.md`, item 9 (a)).

- `reimagine gate PR 73`
- `gate PR <n>`, or `gate PR 73 and 74`, or a pull request URL
- `gate this branch`
- `gate the manifest <path>`

With no target, the current branch is gated against its base. There are no flags; a word starting with `--` is read as prose. The skill prints how it read your request before it does anything.

Phrases the gate recognizes:

- `repo <path>`: gate the branch checked out at that path in place of the session's. The path must be a git toplevel or a linked worktree, else the target is unresolved.
- A session started in a subfolder of the repository gates the whole repository: the run works from the repository's root, where its record and `.reimagine.json` are.
- `no fixes`: make the first pass only. Nothing is edited, committed or pushed; the report says what a fix run would do.
- `budget <n> minutes`: set the run budget.
- `base <branch>`: name the base branch of a branch target. A pull request keeps its own base, so a different one stops the run.
- `checks <command>[; <command>]`: the commands the fix round runs before and after its fixes, in place of a manifest bundle's `checks` and of the repository's `checks` in `.reimagine.json`. It runs to the next comma that another recognized phrase follows, such as `, no fixes`, else to the end of the request, since a command may hold a comma. Separate commands with `;`.

A pull request must be open, in the repository of the session and not from a fork. Several run one after another, each with its own record. A manifest runs one record per bundle that has a pull request or a branch.

## What a run does

- Each pass reviews the whole change from the merge-base at one level, by the stand-in: an agent of the session that reads a patch of the change. The first pass runs at `xhigh`; later passes run at `xhigh`, `high` or `medium` and never lower or higher, and the level is the stand-in's reasoning effort. A change over `split` changed lines is reviewed in groups of paths, at most `parallel` launches at once.
- Each finding is sorted into fix, defer or reject, with a reason. Only the fix bucket leads to code changes; deferred and rejected findings go to the report, never to code.
- Implementers fix the findings in the fix bucket and, where the repository has tests, add a test of each fix. No run shows that such a test fails without its fix, and the report says so. The run's checks (from the request, the manifest bundle or `.reimagine.json`, in that order) run once before the fixes and again after them; a check that fails after the fixes is fixed, with at most three check fixes in all, unless it already failed before them and shows no new failure, when it is only reported. A pass that changed anything ends with one commit and a push on the target's branch.
- The gate never edits a pull request. After it pushes fixes, the description still describes the head before them, and the report says what to bring up to date.
- The record decides the next level, or the stop, by fixed rules. A run stops when a pass finds nothing to fix. It also stops when a pass that follows another pass of the same run finds at most 3 things to fix, all in files the fix round before it changed, and its own fix round changed no file outside the diff, no exported signature and no schema or migration, made a commit and passed every check that did not already fail before its fixes, of which there is at least one. With no checks configured this stop never applies.

  A change that returns after being fixed is a regression and goes back to the fix bucket; a rejection that returns counts as nothing.
- At the end it writes the report, where the run has a record, and prints it as its last message, or gives its path when the gate is one step of a larger request. The gate posts nothing to a pull request, a ticket or an issue.

The gate never gives a level of `low`, `max` or `ultra`.

## What invoking approves

Invoking the gate by name approves, for that run only: fix commits on each target's branch and pushing that branch. Nothing else: no new branch, no pull request, no comment, no edit of a pull request body, no ticket comment and no issue. Your instruction files win: an ask-first rule there still prompts.

These always ask: a force push, `--no-verify`, a merge, a rebase, an amend, a reset, anything that deploys, such as a push that triggers a deploy, a change to repository settings and a new issue. A target's branch that is behind its remote is fast-forwarded with `git merge --ff-only`, which is not a merge of that list. A pull request's head branch, or a manifest bundle's branch, is checked out in your checkout, and the run does not switch back. A permission you deny is final; the gate does not retry it or work around it, and a denied commit or push ends the run `blocked`.

Nothing is pre-approved. Under Manual permissions the window asked for a script call (`docs/acceptance.md` in the port's repository, item 2), so a run is expected to ask at each script call, each reading of the time, the `gh` reads, the commit and the push, and at whatever else the host's own policy does not approve (`docs/decisions.md`, decisions 5 and 9). In the two runs of item 9 the window asked 70 and 81 times, at each of those but the `gh` reads, which the runs did not make, and at most git commands; it did not ask at the agent launches or at the writes of the record's files, but for the one patch that also changed the exclude file.

The commit of a refused push stays local, and the next run on the branch pushes it first, also to a branch the remote does not have yet, asking again where a push must ask, then reviews the branch afresh; when the remote has moved on, the run ends `blocked`, naming the branch; a "no fixes" run ends `blocked` on the commit instead. A dirty working tree ends the run `blocked` before it starts; the gate never stashes, resets or cleans.

## Configuration

An optional `.reimagine.json` at the repository root, with a `gate` key beside the loop's. Every value is optional; the values shown are the defaults.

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

`split` is the number of changed lines above which a pass reviews in groups of paths: folders at the first depth that gives more than one group, a folder still over `split` grouped again one level deeper, and groups under one fifth of `split` merged. A group's paths stay within 8,000 characters, which a command line holds, so many small files can give many groups.

`parallel` is the number of reviews of one pass that run at once. `max-passes` is the most passes one run makes, and `budget` is the run budget in minutes; the four are whole numbers of 1 or more. When a request names several targets, `max-passes` and `budget` count for each target separately. The run budget leaves out the wait for an answer to a question the run asks, and not the waits at the host's prompts, which a session cannot time, so under Manual permissions a run can reach its budget cap sooner than its minutes suggest.

`timeouts`: `subagent` and `review` are the minutes a pass is sized by; an overrun is named in the report's Log, and they stop no call, so an agent that does not return holds the run. `check` is the limit of each check, positive numbers as the loop's `timeouts` takes them; a key absent from `gate.timeouts` takes the root `.reimagine.json` `timeouts` value of the same name, then the default.

Set `check` to hold your slowest check with room: a check stopped at its budget ends the run `blocked` with that pass's fixes uncommitted, and the report gives the commands that keep or drop them before the next run. That run needs a clean tree and a branch that is not ahead of its remote, so a changed `.reimagine.json` is committed and pushed first, and the run after it reviews from the start.

`models` holds `reviewer`, `implementer` and `reader`, each a model id as the host lists it; a role with no key is launched with no model named, and there is no default name. A value that is one of the source's short names (`sonnet`, `opus`, `haiku`, `fable`) is not passed: the role runs with no model named, and the reading block says so. `fallback-reviewer` is the source's key and is skipped without a report. So a `.reimagine.json` written for the source's gate serves the port, and one that holds a host's id is reported as a bad value by the source's gate.

Unknown keys and bad values are reported and ignored. A file that does not parse stops the run. The gate reads the file once, as your work tree holds it when the run starts: a branch it checks out later changes none of its values, so start the run on the branch whose values you want. Of its values, the request can name only the checks, the run budget and the base of a branch target.

Forges. On GitHub the gate takes a pull request or a branch, and judges before each push whether it triggers a deploy, from the workflow files under `.github/workflows`. On any other host, such as Azure DevOps or a local remote, it takes a branch only and has no file to read a deploy from, so it asks once before each target's first push.

With nobody to answer, as in a `copilot -p` run, the run is denied at its first call that asks unless an option of that command approves calls, and with such an option it stops at the push question with its fix committed and not pushed, and the record names the commit. `"ask-push": false` drops the question, which a run that must finish alone on such a host needs.

An untracked `.reimagine.json` is added to the repository's git exclude file, which all its worktrees share, so it does not make the tree dirty; a tracked one is read as it is. To commit the file after that, use `git add -f .reimagine.json`. Where the run's checkout or fast-forward would overwrite an ignored or excluded file, as on a branch that commits one, the run ends `blocked`, naming it.

## How a run ends

- `pass`: a pass found nothing left to fix, or only a few corrections to the last fixes of the same run, made in a round that changed no file outside the diff, no exported signature and no schema or migration, and passed every check that did not already fail before those fixes, of which there is at least one; nothing was deferred.
- `pass-with-deferred`: the same, with deferred findings listed in the report.
- `unconverged`: the pass cap or the budget was reached, a review failed, or a `no fixes` run found something to fix. Every open finding is listed.
- `blocked`: a failed preflight, a denied permission, a remote branch that moved, a failed implementer call, a push that failed, a "no fixes" run that meets a kept commit, a check past its budget, a fix round that changed a file, in a run with checks, whose every check was refused or could not start when last run, or a check still failing after three fixes. Nothing more is pushed for that target, and the next target still runs; pushed commits stay.
- `stopped`: no target resolved, or a question the run could not settle, before any commit.

## The record

Each run keeps its files in `.reimagine/gate/<branch-slug>/` in your checkout: `passes.json` (the completion record), `findings.json` (the findings across passes), `report.md` (rewritten at every terminal state), each review's saved output, `review-<n>.md` or `review-<n>-<slug>.md`, snapshots taken before the implementers edit, and, when the run did not come from a manifest, the minimal manifest `audit-manifest.json` for the first run on the branch or `audit-manifest-run<n>.json` from the second run on. The directory is excluded through the git exclude file, never `.gitignore`, and is never committed.

Run the gate again on that branch and it reads the record and continues; on a new commit it starts a new sequence of passes and keeps the findings it already rejected. Push a new commit before you run the gate again: a local branch ahead of its remote ends preflight `blocked`, apart from one commit an earlier run of the gate made and did not push.

The folder is the one the source's gate uses in the same repository, so a branch gated by both shares one record; the scripts are the same bytes, so either reads the other's. The port's `review` takes this record as its first reading (`gate record <path>`).

## The manifest

When the run came from a manifest, that file gains a top-level `gate` key with the verdict, the number of passes and the record path of each bundle; every other key is kept. Otherwise the run writes a minimal manifest in the record: `audit-manifest.json` for the first run on a branch and `audit-manifest-run<n>.json` from the second run on. After `pass` or `pass-with-deferred`, the report suggests `/audit:run`, which needs the audit plugin, on the manifest the run updated or wrote. A manifest the gate wrote names no ticket, and the report's line says how to give the audit the tickets.

## What differs from the source

- The reviewer is the stand-in alone: no child session is started and no engine is detected. The record's `engine` is `stand-in`, and a review's saved output is a `.md` file.
- Every agent is launched with the host's tool as its general-purpose agent and waited for, never in the background. A review launch passes its pass's level as the reasoning effort even where the host's own instructions tell a session to leave it unset, and the report's Log names a review that was launched without it. The host does not enforce that: two of the ten review launches of acceptance items 9 and 10 went out with no level, as the host's instructions ask, so a pass's level is a request on this host.

  A launch the host refuses for the model or the effort it names is made once more without it, and the report's Log names it. A call that returned is judged on its reply, and an overrun of a budget is named in the Log.
- `gate.models` takes model ids as the host lists them, with no default; the source's short names are not passed.
- No command holds `&&`, a pipe or a redirect; every git command is `git -C "<root>"`, every other command runs after a change of folder in a form that runs nothing when the change fails (in PowerShell `Set-Location -LiteralPath "<root>" -ErrorAction Stop; <command>`), and `scripts/numstat.mjs`, the port's one new script, runs git and `split.mjs` itself.

  The time is read with `node -e`, and the record files are written with the session's file tool. The message of a commit is one of them and reaches git with `git commit -F`, so no shell reads it. It ends with the host's `Co-authored-by` line when the host's attribution setting asks a session for one, and with none when it does not: in the editor the setting is `chat.agentHost.copilot.includeCoAuthoredBy`, and with it off a session's instructions held no such request (one session, 2026-12-02).
- The instruction files read are the host's: `copilot-instructions.md` and `instructions/**/*.instructions.md` in the folder `COPILOT_HOME` names, else `~/.copilot`, and the repository's `CLAUDE.md`, `.claude/CLAUDE.md`, `AGENTS.md`, `.github/copilot-instructions.md`, `.github/instructions/` and `.claude/rules/`.
- The skill has no `allowed-tools` key. The permission statement is judged from the permission level the session states, and nothing is pre-approved.
- A check waits the lesser of the check budget and the longest wait the shell tool takes, and is read again until it ends or the budget is spent.
- The report has no line on the interactive review level and carries no usage-limit wording.

The plugin keeps the source's name, `gate`, so the source's `gate` is uninstalled before this one is installed in the same profile. A profile with both would list `/gate` for either, a prediction no run has shown. `docs/decisions.md`, decision 9, gives the reason for each.

## Uninstall

In the Agents window, the Agent Customizations editor's Uninstall. In Copilot CLI or a Copilot session, `/plugin uninstall gate`. The documentation gives the command the manifest's name alone, so with two installed plugins named `gate` the command does not say which one it removes.

An uninstall leaves each repository's record under `.reimagine/gate/`, the exclude lines a run added, and the commits and pushes of its fixes.

## License

Apache-2.0. See `LICENSE`.
