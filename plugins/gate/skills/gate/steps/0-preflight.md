# Step 0: Preflight

Take the targets in the order of the reading block's Targets line. Each target goes through Steps 0 to 3 and its terminal state before the next one starts. `<scripts>` in the step files is the path on the block's Scripts line, and `<r>` is the target's remote: the one whose fetch URL, https or SSH, with or without `.git`, names the host and `nameWithOwner` of `gh repo view --json nameWithOwner,url`, else `origin`.

- Take the time (SKILL.md, The time) now and keep the output as the run's start; take it again at the start of each later target.
- Run read-only commands one at a time, and retry a dropped read once.
- Nothing is written before the record below, apart from the exclude line of Clean tree. Fetched refs are not writes.
- A stop in this step ends the run `blocked` or `stopped`, as its item says.

## Instruction files and the permission statement

Do this once, before the first fetch. With a manifest, read every bundle's repository and union the rules.

1. Read the user's `copilot-instructions.md` and `instructions/**/*.instructions.md` in the folder `COPILOT_HOME` names, else `~/.copilot`. From the target's root, read `CLAUDE.md`, `.claude/CLAUDE.md`, `AGENTS.md`, `.github/copilot-instructions.md`, `.github/instructions/**/*.instructions.md` and `.claude/rules/**/*.md`, and no file they import and no folder above the root. Record every ask-first rule with the file it came from.
2. Each target takes the copy of `.reimagine.json` the reading block read at its root, which holds for that target; a branch checked out later changes none of its values. A file that does not parse ends the run `blocked`.
3. Print the permission statement. It gives the approved and the always-ask actions (SKILL.md, Approval scope), the instruction directory read, the ask-first rules found with their files, the run's checks with their source, or that no check will run, and for each action of the run whether it will prompt: the read-only git commands, the `gh` reads, the time command, fetch, the reads of a remote's refs (`git ls-remote`), checkout, the exclude file and the record, the agents, the checks, the `node` scripts, the commit and the push. Judge each from the permission level the session states. The host keeps no allow rule a session can read, so an action counts as unprompted only when that level approves it, and an outcome you cannot determine, a level you are not told included, counts as a prompt. A push that triggers a deploy always prompts and is judged before each push, so outside "no fixes" the Prompts line ends with `deploy: judged before each push`. Where the target's first push asks (`steps/2-fix.md`, The push), the push counts as a prompt. End with "this run will prompt at: <list>" or "this run is unattended".

```
Approved for this run: fix commits on each target's branch, push it.
Always asked: force push, --no-verify, merge, rebase, amend, reset, deploy, repository settings, a new issue. Instruction directory read: ~/.copilot. Ask-first rules found: 2 (<root>/AGENTS.md).
Prompts: git reads: yes; gh reads: yes; time: yes; fetch: yes; remote refs: yes; checkout: yes; exclude and record: yes; agents: yes; checks: yes; node scripts: yes; commit: yes; push: yes; deploy: judged before each push
this run will prompt at: the read-only git commands, the gh reads, the time command, fetch, the reads of the remote's refs, checkout, the exclude file and the record, the agents, the checks, the node scripts, the commit, the push, and before a push that triggers a deploy
```

## The target

1. On GitHub, a `gh` that is not authenticated, tested with the `gh repo view` above, ends the run `blocked`. A branch or a bundle on another host needs no `gh`.
2. Read a pull request with `gh pr view <n> --json number,url,state,headRefName,baseRefName,isCrossRepository`. One that is merged or closed ends the run `blocked`. One from a fork is an unresolved target: skip it.
3. A bundle's head is its `branch`. Another branch target's head is the branch `git rev-parse --abbrev-ref HEAD` prints; `HEAD`, a detached head, ends the run `blocked`.

## Clean tree

Where `git status --porcelain -- .reimagine.json` prints an untracked file, first append `.reimagine.json` to the exclude file, as The record, item 2, does. Before any checkout, `git status --porcelain` must print nothing, untracked files that are not ignored included, and `git diff --cached --quiet` must succeed. Otherwise the run ends `blocked`, naming what is dirty.

## Base and merge-base

1. The base `<b>` is as SKILL.md, The request, says. The remote's default branch is `gh repo view --json defaultBranchRef --jq .defaultBranchRef.name`, or on another host the branch `git ls-remote --symref <r> HEAD` names.
2. Fetch it with `git fetch <r> +refs/heads/<b>:refs/remotes/<r>/<b>`. A fetch that fails ends the run `blocked`, naming the branch.
3. The merge-base is `git merge-base refs/remotes/<r>/<b> <head>`, as a full sha, with `<head>` the local branch after the next section. Every review target and every line count is the three-dot range from it.

## The head

1. Fetch a pull request's head branch with `git fetch <r> +refs/heads/<head>:refs/remotes/<r>/<head>`; a fetch that fails ends the run `blocked`, naming the branch. Fetch a branch target's head the same way when it exists on the remote.
2. Keep `git rev-parse refs/remotes/<r>/<head>` as the fetched remote head, but only when that fetch found the branch, since a tracking ref can outlive a branch deleted on the remote. Step 2 compares it before every push.
3. With a fetched remote head and a local branch `<head>`, the local tip must be at or behind it: `git merge-base --is-ancestor refs/heads/<head> refs/remotes/<r>/<head>`. Behind, fast-forward it with `git merge --ff-only --no-overwrite-ignore refs/remotes/<r>/<head>` after the checkout; a fast-forward to its own remote head is not a merge of the always-ask list. Ahead or diverged ends the run `blocked`, naming the branch, with one exception: a tip one commit ahead whose parent is the remote head, when `node "<scripts>/resume.mjs" <absolute passes.json> <tip>`, run on the `passes.json` of this branch's record (The record, item 1) with the tip's full sha, prints `{"unpushed": true}`. That is a commit an earlier run made and did not push, and Resume pushes it. A non-zero exit, as when the branch has no record, gives no exception.
4. Once the tree is clean, check out the head: `git checkout --no-overwrite-ignore <head>`, or `git checkout --no-overwrite-ignore -b <head> refs/remotes/<r>/<head>` when no local branch exists. A checkout or fast-forward that fails ends the run `blocked`, naming the branch and any file git would overwrite. Another branch target is already on its branch.

## The record

1. The record is `.reimagine/gate/<slug>/` under the root, the slug as SKILL.md, Record, says.
2. Run `git check-ignore -q .reimagine/`, with the trailing slash, since git reads a directory that does not exist yet as not ignored without it. When it fails, append `.reimagine/` to the file that `git rev-parse --git-path info/exclude` names, read relative to the root when it is not absolute, never to `.gitignore`.
3. Create the record directory unless it exists. An existing `passes.json` whose `branch` differs from this run's branch is a slug collision and ends the run `blocked`, naming both branches.
4. Create `passes.json` when it is absent, with `branch` (the exact name), `base`, `merge_base`, `targets` (`github:<owner>/<repo>#<n>` for a pull request, else the branch name), `engine` (`stand-in`), `"runs": []` and `"passes": []`.
5. Append the run entry `{"n": <run>, "started": <utc>, "ended": null, "state": "running"}`, `<run>` being one more than the highest `n` in `runs`. In the same write, an earlier entry still `running`, left by a run that never reached a terminal state, becomes `"state": "interrupted"`. Every run sets its own `base`, `targets` and `engine` here. Change nothing else of an existing file here. Every write of a record file follows `record.md`, Write discipline.

With no pass in `passes.json`, read `steps/1-pass.md` and run pass 1 at `xhigh`. Otherwise the run goes to `steps/3-next.md`, section Resume, which decides where it starts.
