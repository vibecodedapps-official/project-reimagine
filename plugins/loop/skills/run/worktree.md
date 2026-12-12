# The detached worktree run

Read this file when Step 0.3's exception applies (a flagged file differs from HEAD and the tree is clean), before the worktree is created.

## Creating it

The worktree path is `<checkout-parent>/<checkout-name>-reimagine-<branch-slug>`, for example `C:/src/app-reimagine-feat-68-export` beside `C:/src/app`. It sits beside the checkout, never inside it.

1. Do Step 0.5's work first, in the record root (`record.md`, Location). Add the `.reimagine/` exclude and create the record directory. The record exists before the worktree, and from then a stop writes the report.
2. When the path does not exist, create the worktree detached at the start commit (Step 0.2): `git -C "<checkout>" worktree add --detach <path> <start commit>`, with `<checkout>` still the main checkout.
3. When the path exists, reuse it only when both of these hold:
   - `git -C "<checkout>" worktree list --porcelain` lists it as a worktree of this repository with a `detached` line, as an earlier run on this branch leaves it.
   - `git -C <path> status --porcelain` prints nothing.
4. When the path qualifies for reuse, move it with `git -C <path> switch --no-overwrite-ignore --detach <start commit>`.
5. When the path exists and does not qualify for reuse, end the run `blocked`, naming it.
6. Record two roots in `run.md`:
   - `<checkout>`: the worktree.
   - `<record>`: the record directory, under the record root.

## Working in it

- Run every git command for the primary as `git -C "<checkout>" <command>`.
- Run every other command that acts on its tree (checks, `gh` calls that read its branch) in the checkout. Change to it in the same shell call, in a form that runs nothing when the change fails, which in PowerShell is `Set-Location -LiteralPath "<checkout>" -ErrorAction Stop; <command>` and never `;` alone, with absolute paths. A bare `cd` that outlives the call is never used.
- Install dependencies in the worktree before the baseline, with the install the repository names, under the `check` budget. When no install is known and a check fails for that reason, the check is "not run" in the worktree, not a baseline failure.
- In a run that builds, a continued branch checked out in the session's checkout cannot be checked out in the worktree. Step 0.2 detached the session in place. If the session is still on the branch, end the run `blocked`. A plan-only run plans in the worktree detached at the start commit and never checks out the branch.
- The worktree switches to the branch at Step 3.7.2, after Step 0.2 fast-forwarded a behind local branch with `git fetch . refs/remotes/<remote>/<branch>:refs/heads/<branch>`.
- Name `<checkout>` as the only checkout in every implementer brief.
- Diff reviews read `<record>/diff.patch`, written by `git -C "<checkout>" diff --output=<its absolute path> <merge-base>` after `git -C "<checkout>" add -N`.
- Step 7.2 opens the pull request with `gh pr create --head <branch> --body-file <absolute path to the body file> ...`, run in `<checkout>` as the second bullet says, naming the run's body file.

## At the end

Keep the worktree. After a plan-only run, a later run on the branch reuses it as Creating it says. After a build the worktree is on the branch, so the next run names it with "primary <path>". The report names it and the command `git -C "<primary>" worktree remove <path>`. When a handoff names the worktree, it must stay until the audit has run.

Return to Step 0.3 in `steps/0-preflight.md`.
