# The handoff and the manifest

Read this file in Final report handling, before the report is filled. Read it when the run has its own commit (Step 7.1) in some repository, in any terminal state.

Write `handoff.md` and `audit-manifest.json` in the record. Write them only from the record (`inputs.md`, `plan.md` with its review log, `run.md`, the pull request bodies the run wrote) and from git. A value the record does not hold is written as the format's `none`, `none recorded` or `not recorded`. You never invent an option, a reason, an owner or a check.

A run with no commit of its own writes neither file, and you never commit to make a handoff possible. The loop runs no check of its own on the file. The audit's `handoff.sh check` validates it when the audit reads it. Every run that has a commit of its own rewrites both files. No credential appears in either file (`record.md`, Redaction).

## Parent and links

Do this late in the run, after the pull request exists, so the run's own pull request is included. For each GitHub issue input, make these reads, one per shell call, never in a loop:

- Closing pull requests: `gh issue view <issue URL> --json closedByPullRequestsReferences`.
- The parent: `gh api --hostname <host> graphql -f query='query($owner:String!,$name:String!,$number:Int!){repository(owner:$owner,name:$name){issue(number:$number){parent{number repository{nameWithOwner}}}}}' -f owner=<owner> -f name=<repo> -F number=<n>`.

Record each result, or the failed read with its error line, in `run.md`. A failed read writes no key. The ticket gets no `parent` key or no `links` key, and you never write `links: none` for a read that failed. `links: none` is for a read that succeeded and returned no closing pull request. A ticket that is not a GitHub issue has neither key.

## Format

The file has this shape. Each section appears once, in this order.

```
---
reimagine-handoff: 1
generated: <ISO 8601 time, taken as SKILL.md, The time, says>
---

# Handoff: <one line naming the work>

## Bundles
## Tickets
## Decisions
## Raised tickets
```

Rules for every section:

- A section with no items holds the line `none`. Bundles always has an item.
- Every value is on one line and holds no tab. Join a longer text with spaces.
- Write an item key as `- <key>: <value>` at column 0, each key once, in the order given below.
- A list key (`commits`, `verified`, `options`, `links`) has an empty value followed by entries indented exactly two spaces, `  - <entry>`. A list key with no entries has the value `none` (`none recorded` for `options`).
- `generated` is the time (SKILL.md, The time), copied.

### Bundles

One item per repository with a diff of its own, primary first, then the "also edit" order:

`- <name>: repo <absolute path>; pr <github:owner/repo#n or none>; branch <branch>; base <remote>/<base branch>`

- `<name>` is the base name of the repository directory, lowercased. Turn each run of characters outside `a-z0-9._-` into `-`. Prefix `r-` when the name does not start with `a-z0-9`. Suffix `-2`, `-3` on a clash.
- In this list, the primary's repo is the `<checkout>` of Step 0, Primary checkout, never the folder below it that the session started in, and in a worktree run the worktree path. The worktree must stay until the audit has run.

### Tickets

One `### <ticket id>` per distinct input of the record's runs. Ids are normalized:

- `github:<owner>/<repo>#<n>`
- `ado:<org>/<project>#<n>`
- `sf:<case number>`
- `file:<absolute path>`. A text input uses the absolute path of its record file `text-<k>.md`.

Keys, in this order:

- `type`: `issue`, `work-item`, `case`, or `task` for a file or text input.
- `state`: the ticket's state, else `none`.
- `iteration`: the milestone or iteration, else `none`.
- `owner`: the login of the first assignee, else `none`.
- `parent` (optional, GitHub only): the parent issue as `github:<nameWithOwner>#<number>`. Omit the key when the issue has no parent or the read failed.
- `links` (optional, GitHub only): entries `  - closed by: github:<owner>/<repo>#<n>`, one per closing pull request. `none` only when the read succeeded and returned none. Omit the key when the read failed.
- `bundles`: the names of the bundles holding this input's commits, comma-separated, else the first bundle.
- `problem`: Step 1's reading of the problem.
- `decision`: the approach the plan took.
- `commits`: `  - <bundle> <sha>: <commit subject>` for each commit this record's runs made, attributed to this input. The sha is 7 to 40 lowercase hex characters copied from git output. `none` when there is none.
- `verified`: `  - <statement>; check: <command | not recorded>` for each Step 6 check that ran and passed in the first bundle. Write the command with the directory it ran in, as `<command> (run in <absolute directory>)`. `none` when there is none.

### Decisions

One `### D<n>` per choice in the report's Decisions section, numbered in that order. Review passes are not decisions. Keys, in this order:

- `ticket`: the id of the ticket the decision concerns. For a decision about the whole run, the first ticket id.
- `decision`: what was decided.
- `rationale`: why.
- `options`: `  - chosen: <option>` and `  - rejected: <option>; why: <reason>`, or `none recorded`.
- `decided_by`, from who decided, as the record names it:
  - user: `role: session user`
  - plan confirmation: `role: session user (plan confirmation)`
  - review: `checkpoint (recommended option taken)`
  - run: `role: orchestrator`
  - Never a person's name, and never a model, an agent or a tool.
- `recorded_at`: `commit <sha>` when a commit's message states the decision, the sha written as in the ticket's `commits` entry. Else `url <link>` when it is published in a pull request or comment. Else `checkpoint: <step>`.
- `status`: `taken`, `default taken` or `deferred`.

### Raised tickets

One `### R<n>` per filed open item and per draft, in the report's Open items order. When several items went to one existing ticket, write one entry per ticket (`tickets.md`). Read a filed GitHub ticket with `gh issue view <n> -R <owner>/<repo> --json state,milestone,assignees,labels`. Keys, in this order:

- `ticket`: the filed ticket's reference, in the form the Tickets section uses (`github:<owner>/<repo>#<n>` or `ado:<org>/<project>#<n>`). A draft keeps the local id `<branch-slug>/deferred-<k>`, where `<k>` is the item's rank. A source ticket is never one, since the ids of Tickets and Raised tickets stay apart.
- `type`: for a filed ticket, new or existing, what the forge shows. On GitHub, the first label, else `issue`. On Azure DevOps, the work item's type. A draft: `task`.
- `state`: the forge's state for a filed ticket. On GitHub, lowercase `open` or `closed`. On Azure DevOps, as the work item shows it. A draft: `new`.
- `iteration`: the forge's milestone (GitHub) or iteration path (Azure DevOps) for a filed ticket, `none` where it shows none. A draft: `none`.
- `owner`: the forge's assignee (GitHub) or assigned-to (Azure DevOps) for a filed ticket, `none` where it shows none. A draft: `none`.
- `bundles`: the bundle names the item touches, else the first bundle.
- `summary`: one line.
- `rank`: the item's position in the report's Open items, from 1.
- `in_bundle_confidence`: `defer`
- `reason`: why the item is owed and not settled by the run.

## Manifest

Write `audit-manifest.json` beside the handoff:

```
{"bundles":[{"repo":"<absolute path>","pr":"github:<owner>/<repo>#<n>","tickets":["<ticket id>"],"checks":["<command>"]},{"repo":"<absolute path>","branch":"<branch>","base":"<remote>/<base branch>","tickets":["<ticket id>"],"checks":["<command>"]}],"claims":["<absolute path of handoff.md>"],"reviews":{"level":"<level>","fixed":[{"file":"<repository-relative path>","summary":"<one line>"}],"deferred":[{"file":"<repository-relative path>","summary":"<one line>"}],"rejected":[{"file":"<repository-relative path>","summary":"<one line>"}]}}
```

- One bundle per Bundles item, in the same order. `tickets` lists the tickets whose `bundles` value names that bundle, in a form the audit can read. List a GitHub issue by its id. List an Azure DevOps or Salesforce ticket as `file:<absolute path of its export>`. Do not list a file or text input, since the handoff carries it as claims.
- An export is `<record>/export-<id-slug>.md`, rewritten with the manifest. Its frontmatter holds `id` (the ticket's id in Tickets), `url`, `title`, `state`, `source` (`azure-devops` or `salesforce`), `exported_by` (`loop`) and `exported_at` (the handoff's `generated`). The description follows as the text below it. Each comes from the latest copy of the ticket in `inputs.md`, and one it lacks is `none`.
- `checks` holds the commands of the local checks in that repository. Give them in the order of the list the last run to reach Step 3.7.3 recorded in `run.md`. Leave the key out where that list holds none in that repository. The gate takes them as its checks when it is given the manifest. The audit ignores the key.
- A bundle names its pull request only when the live remote head equals the local HEAD of that branch. Compare the first field of `git -C "<repo>" ls-remote --heads <remote> refs/heads/<branch>` with `git -C "<repo>" rev-parse HEAD`. Otherwise the bundle carries `branch` and `base` and no `pr`.
- In `repo`, the primary's repo is the `<checkout>` of Step 0, Primary checkout, never the folder below it that the session started in, and in a worktree run the worktree path.
- `reviews` holds the level of the Step 5 pass (`steps/4-build.md`, 5.2) and every finding of this run's Step 5 pass and CI repair passes. Put each finding in the bucket the triage gave it. Use `fixed` for the `fix` bucket, `deferred` for `defer` (a fix restored and deferred counts here), and `rejected` for `reject`. Each finding is its repository-relative `file` and a one-line `summary`. Write a list the pass left empty as `[]`. The audit ignores the key.

## Example

A run on one GitHub issue, one repository at `/home/dev/widget-app` (owner `acme`), branch `feat/12-sync-retry`, one decision and one filed open item. The record is `/home/dev/widget-app/.reimagine/loop/feat-12-sync-retry/`.

`handoff.md`:

```
---
reimagine-handoff: 1
generated: 2026-10-14T19:41:07Z
---

# Handoff: retry failed syncs with backoff in widget-app

## Bundles

- widget-app: repo /home/dev/widget-app; pr github:acme/widget-app#14; branch feat/12-sync-retry; base origin/main

## Tickets

### github:acme/widget-app#12

- type: issue
- state: open
- iteration: v1.4
- owner: widget-dev
- parent: github:acme/widget-app#9
- links:
  - closed by: github:acme/widget-app#14
- bundles: widget-app
- problem: A failed sync is dropped after one attempt, so a short network outage loses the queued changes.
- decision: Retry a failed sync up to three times with growing delays, then keep the change queued for the next scheduled sync.
- commits:
  - widget-app 4e1a9c2: feat(sync): retry failed syncs with backoff
- verified:
  - A failed sync is retried three times with growing delays and then queued; check: npm test (run in /home/dev/widget-app)

## Decisions

### D1

- ticket: github:acme/widget-app#12
- decision: Retry up to three times with exponential backoff, then queue the change.
- rationale: Bounded retries keep a stuck sync from holding the worker, and the queue keeps the data.
- options:
  - chosen: three retries with exponential backoff, then queue
  - rejected: retry until the connection returns; why: a long outage would hold the sync worker with no bound
- decided_by: role: session user (plan confirmation)
- recorded_at: commit 4e1a9c2
- status: taken

## Raised tickets

### R1

- ticket: github:acme/widget-app#31
- type: issue
- state: open
- iteration: none
- owner: none
- bundles: widget-app
- summary: Show the retry count on the sync status screen.
- rank: 1
- in_bundle_confidence: defer
- reason: The status screen belongs to another ticket and the plan did not cover it.
```

`audit-manifest.json` (the remote head of `feat/12-sync-retry` equals the local HEAD):

```
{"bundles":[{"repo":"/home/dev/widget-app","pr":"github:acme/widget-app#14","tickets":["github:acme/widget-app#12"],"checks":["npm test","npm run lint"]}],"claims":["/home/dev/widget-app/.reimagine/loop/feat-12-sync-retry/handoff.md"],"reviews":{"level":"high","fixed":[{"file":"src/sync.js","summary":"the retry delay starts at zero, so the first retry fires at once"}],"deferred":[],"rejected":[]}}
```

Return to Final report handling in SKILL.md.
