# review

<!-- Reader: a user of the port's review plugin. They come to install it, to review a pull request and post the drafts, and to see what differs from the source and what no run has shown. No paragraph, list item or table row runs over 120 words. -->

The port of reimagine-engine's `review` plugin to the Copilot harness. Review a pull request that someone else wrote, or a pair of them, and end in drafted comments for its author and a short summary for the person who gates the merge. Findings listed is a successful end. The review never commits, pushes or edits on the author's branch and writes nothing in the work tree of the repository it reviews. Posting is a separate request, and each post is approved by name.

Two sessions have run this port's 0.1.0, in the Agents window on 2026-12-02, and none its 0.1.1, 0.1.2 or 0.2.0: one refused a pull request its own user wrote, and one ran a first review to its drafts, with nothing posted. No follow-up, posting step, export or named level has run, and no session of Copilot CLI: see `docs/acceptance.md` in the port's repository, item 7.

For your own pull request the port has `gate`, which fixes what it finds and pushes on your branch.

## Requirements

Node 22 or later, and `git`. On GitHub, `gh` with a login for the reads and the posts; on another forge, a tool the session lists, else an exported pull request file.

## Install

In the Agents window, add the marketplace `vibecodedapps-official/project-reimagine` in the Agent Customizations editor and install `review`.

In Copilot CLI or a Copilot session:

```
/plugin marketplace add vibecodedapps-official/project-reimagine
/plugin install review@project-reimagine
```

These are the documented forms. `docs/acceptance.md`, item 7, records which of them were run.

## Use

Say it in plain words, or type `/review:run` in the Agents window followed by the same words. The bare `/review` is the host's own code review, not this one (`docs/acceptance.md`, item 3). In Copilot CLI the documentation gives the skill as `/review/run`, which no run has shown.

- `reimagine review PR 12`, or a pull request URL, or `PR 12 and PR 14` for a pair
- `reimagine review PR 12 in <path>` for a pull request of another local clone
- `reimagine review export <path>` for a pull request exported from a forge with no tool in the session
- `reimagine review PR 12, post` to post drafts a run already showed

Phrases it reads beside the target: `follow-up`, `level <word>` (the effort asked of the reviewing agent; with no such phrase none is asked, and the agent runs at the host's default), `gated by <name>`, `conventions <path>`, `precedent <path>`, `sample <path>` (a sample of the team's review comments), `ticket <id or path>`, `repo <path>` (another repository that consumes the change), and `gate record <path>` or `audit report <path>` to take as the first reading. The skill prints how it read your request, and what the request approves, before it reads anything.

## What a run does

- It fetches the pull request's head into a ref of its own, or for an exported pull request takes the head commit your clone already holds, with no fetch, and checks it out in a detached worktree under its record, with the repository's hooks switched off for every git command it makes. An export whose commit ids are not full ids, whose id is not one plain path segment, or whose URL holds a character a shell or a path would act on, stops the run.
- A reviewing agent of the session reads the change at the head, for correctness bugs, weak tests and breaks of the team's conventions; a gate record or audit report for the same head can stand in for that reading. The agent is the host's general-purpose agent, which is given the instruction files, and the run records the model and the effort its launch asked for, or that it asked for none.
- Each lead is then checked: every site of a shared name, the consumers of what the change alters and the documents that state its rule, the tickets' acceptance criteria, and every cited location read again at the head. Each finding and each fix says whether it was read, run or not run.
- The change's own tests are read for whether they would fail with the change they guard undone, and the pull request's title and body are held against the change: a claim the change contradicts, or one a later push made stale, is a finding. Evidence a description must carry is asked for only where the team's conventions, the repository's own or a file you name, require it.
- Every point gets a disposition, `post`, `note` or `drop`, by the team's conventions, read at the base commit: `REVIEW.md`, `AGENTS.md` and `CLAUDE.md` at the root and in the parent directories of each changed file, `.claude/CLAUDE.md`, `.github/copilot-instructions.md` and the files under `.github/instructions/` and `.claude/rules/` among them.
- The drafts are files in the record, shown whole: comments for the author, and a summary for the person who gates the merge.
- A follow-up reports each earlier item as landed or open, follows the author's replies to the code, settles the conflict status by a trial merge, reads each merge commit, and reads the description again against the new head.

## What invoking approves

Reads of the repository and the forge, a fetch of the head and of the base branch, a scratch worktree under the record, and a reviewing agent. Running any code from the pull request's head, its checks included, is asked for by name first, since that code is the author's.

Every comment, the vote, each thread resolution, each ticket edit and a merge is approved by name in the posting step. No command that reaches a package registry runs; packages you installed are reached only when the head changes no dependency manifest or lockfile. The host may still ask before each call the skill makes, a `node`, `git` or `gh` call among them (`docs/decisions.md` in the port's repository, decision 5); a no there is a denial.

## Posting

`reimagine review PR 12, post` checks each draft for your machine's paths, user name and host name and for the names of the session's model, of the model the reviewing agent's launch named where it named one, and of `Copilot`, and, by the script's own list, those of the assistant of the host the script was written for and that assistant's maker.

It then reads the head, the description and the threads again, and posts only the drafts the forge does not hold yet, one at a time, each recorded before the next, so a step that stopped part way can run again. Where a saved comment holds `<redacted: key>` in place of a value the credential scan hid, that marker stands for the draft's text only in the comment whose id the step recorded for the draft; any other comment counts as the draft's post only when its text is the same.

An approval is cast again when your standing approval is of an earlier head; otherwise the vote is cast only when it differs from your vote on the forge. An approval names the commit the review read, through `gh api` and not `gh pr review`, and none is cast, and no merge made, where the head moved while the comments were posted. Afterwards every post is read back and compared with its draft. Without a forge tool that gives comments, anchors, a vote and threads, the step writes a paste-ready export instead.

Beside each draft the step shows its effect on the merge gate, read on GitHub from the base branch's rules and your access to the repository. Where those do not settle it, it says `not determined`.

## The record

Each pull request has a record in the folder `project-reimagine/review`, under the folder the environment variable `COPILOT_HOME` names where the session's shell has that variable, else under `.copilot` in your home folder, at `reviews/<repo>/<pull request id>/`, where `<repo>` is the host and path of the repository: `reading.md`, the pull request's title and body, the notes, the drafts, what was posted, and the scratch worktree. Another clone of the same repository finds the earlier round there, and stops until the worktree the first clone made is removed in that clone.

The run ends by listing the worktree, the refs and the files it created, with the commands that remove them, and removes none without your yes. Until they are removed, a push from that repository with `--mirror` or a `refs/*` refspec sends the refs, whose names hold `reimagine`; a plain push, `--all` and `--tags` do not. An uninstall of the plugin leaves the record. After the worktrees and the refs are removed, delete the folder `project-reimagine/review` by hand.

## What differs from the source

- The record's folder is fixed, since no plugin variable reaches the session's shell, and an uninstall leaves it.
- `level <word>` asks for an effort only when the request names it; the source defaults to `xhigh`.
- The reviewing agent's launch names a model only where an instruction file names one for reviews; the source passes the session's own model otherwise.
- `scripts/posts.mjs` is the source's file, unchanged; the posting step adds `--model Copilot` for this host's assistant.
- The conventions read at the base commit also name `AGENTS.md`, `.claude/CLAUDE.md`, `.github/copilot-instructions.md`, `.github/instructions/` and `.claude/rules/`.
- Paths in commands are left to the separators the session's shell takes, and a GraphQL query goes through a file.
- A status file is written with the session's file tool and `change.patch` with git's `--output` option, where the source also allows the shell's `>` redirect, which in Windows PowerShell 5.1 writes UTF-16.

The plugin keeps the source's name, `review`, so the source's `review` is uninstalled before this one is installed in the same profile. `docs/decisions.md`, decision 7, gives the reason for each.

## Uninstall

In the Agents window, the Agent Customizations editor's Uninstall. In Copilot CLI or a Copilot session, `/plugin uninstall review`. The documentation gives the command the manifest's name alone, so with two installed plugins named `review` the command does not say which one it removes.

Remove the worktrees and the refs first with the commands a run listed, since a worktree's entry and the run's refs, under `refs/reimagine/review/`, stay in the reviewed repository's git directory.

## License

Apache-2.0. See `LICENSE`.
