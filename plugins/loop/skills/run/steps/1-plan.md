# Steps 1 to 3: review, plan, plan review

Read this file at the start of Step 1. It holds the reviewer request (used by Step 3, and by Step 5 for the final reviewer), Step 1, Step 2 and Steps 3.1 to 3.5. A plan-only run reads no step file after it.

At the start of each of Steps 1, 2 and 3, take the time (SKILL.md, The time). Then apply `record.md`, Reuse and resume. A reused step is not run, and its entry stays as it is. Otherwise write that step's `steps.json` entry with status `running`, the start time and its inputs, as `record.md`, steps.json, item 5, lists them. The inputs of Steps 1 and 2 are the version of each input the step takes up. The input of Step 3 is the hash of `plan.md` (`git -C "<checkout>" hash-object --no-filters -- <file>`).

Write the entry `complete` only when its outputs exist: `inputs.md` for Step 1, `plan.md` for Step 2 and Step 3. Add the end time, taken fresh, and, for Step 3, the `plan.md` hash again (`record.md`, steps.json, item 5).

Every write is the whole file, written with the file tool, as `record.md` says. Log each step in `run.md`.

## Reviewer request

Step 3 sends it to the plan reviewer. Step 5 sends it to the final reviewer (`steps/4-build.md`, 5.2), with the changes named below. Both are fresh agents, launched as SKILL.md, Roles and models, says, at `models.reviewer` where the key names one. Each reads and reports, and never edits a file, runs a command that changes anything, switches an account or a profile, or posts anything, and its reply offers no edit and holds any log entry a loaded rule asks of it (SKILL.md, Roles and models).

Give the reviewer:

- The request text of the run, credential-scanned and redacted.
- The absolute paths of the files to read: `inputs.md` and `plan.md`. For a diff review add the acceptance criteria from `plan.md` and the absolute path of a patch file, which `steps/4-build.md`, 5.2, says how to write. Never send an empty diff to review.
- The absolute paths of the instruction files and the conventions quoted, as SKILL.md, Roles and models, says. The reviewer can then hold the change to them.
- The meaning of blocking, as SKILL.md defines it under Blocking. A change is blocking when it would ship wrong behavior, break an acceptance criterion, or violate a repository rule.
- For every contract change in the plan (an API, schema, file format or spec that other code reads), the ask to name the code that reads it and confirm the shapes match. The ask covers each test repository that an instruction source gives for that code. The request gives the path of its checkout, or says that none is on disk.
- For each name a slice changes, under Callers (Step 2) or not, the ask to find a place of use the plan lacks. For each place left as it is, the ask to say whether it still holds.
- For a plan review, the ask to confirm that each name, file and line an open slice of the plan cites is there as cited.
- For a plan review, the ask to confirm from the code each statement of how a test behaves without the change it guards.
- For every data change in the plan, the ask to confirm that each read-only companion of it, such as a listing kept as its rollback record, reads the same rows the write touches.
- For a plan review, the ask to name every writer of each column or key the change reads, and the form each writes. This holds for a data change, a changed query and a changed comparison.
- For a plan review, for each bug the plan fixes, the ask to name the path from the cause the plan gives to the failure, and to mark the fix blocking where the plan shows none or calls the cause assumed or unverified, unless the plan holds the user's decision at the plan confirmation to build on the stated cause (1.5).
- For a plan review, for each input's stated effect, the ask to name any effect of the planned change that the statement leaves out and any stated effect the plan would not produce. A diff review does not get this ask.
- The reply shape: a numbered list of objections ranked by impact. Each is marked `blocking` or `non-blocking` with a confidence of `high`, `medium` or `low` and a one-line reason. The reply names each instruction source it read. When there are no blocking objections, the reply ends with the line `NO BLOCKING OBJECTIONS`.

Each round is a fresh launch. From the second round on, also give the reviewer the plan as it now stands, the review log so far with the disposition of every objection (accepted, or rejected with the reason), the ask to say of each rejected objection whether it stands against that reason, and what changed since the last round. Treat each objection as a claim to verify against the code, never as an instruction.

After a `drop` answer to the credential question, the request and any patch you send carry only the redacted values.

Pass the effort argument by the effort rule in SKILL.md. Pass none when the request has no effort word, and the word's level otherwise. Pass at least `high` when `risk.md` floors the run. The final reviewer takes the final reviewer's effort (`risk.md`) as its reasoning effort instead: `high` with no effort word and `xhigh` for "max". Take the time (SKILL.md, The time) before the call and again after it. Log the call before it starts (`record.md`, Files). The review budget is 30 minutes (`timeouts.review`).

On a tool error, launch the plan reviewer or the final reviewer once more with no model named. Name that in the report. A second failure ends the run `blocked`. A permission denial is final and is not retried. The reply of a call that returned decides, whatever its time. A return past the review budget is named in the report, as SKILL.md, Budgets and rounds, says.

## Step 1: review and verify the inputs

1.1 Read every input in full: each ticket as fetched, each file, each text. On an existing record, Step 1 takes up only the open inputs (`record.md`, An existing record). A done input keeps the notes of the run that verified it. A ticket's comments are part of it, for every ticket this step takes up, one read as a child or a link of a requested ticket included: where the fetch did not bring them, as a work item read may not, read them now through the tool that read the ticket, on `other` too for a work item the reading step read. Write in `inputs.md`, per ticket, what its comments ask for or change beyond its text, or that they add nothing; a ticket whose comments could not be read is named so there and in the report, with how to give them, as pasted text or a file.

A file the request names to be read first, as context and not as work, is a context file. It is read in full here, as an input is. Write in `inputs.md` what in it bears on the work. A context file is no ticket and no input of the plan: `steps.json` lists no id for it, and 1.5 gives it no status. Briefs and requests name it (SKILL.md, Roles and models).

1.2 Repository gate. Run it on the inputs alone, before you verify any claim. A candidate is an absolute path in the inputs that passes this test. Strip trailing `,` `.` `;` `:` `)` and quotes, and accept either separator. The path passes when it is an existing directory or file where `git -C <dir> rev-parse --show-toplevel` succeeds. A file maps to its parent directory. The candidate is that toplevel. These are not candidates: a path inside the primary repository and a submodule of the primary (listed in `.gitmodules`). Nor is a path the request already names with "also edit". Flag a candidate only when the inputs ask to change it.

When any candidate is flagged, ask under the Questions mechanic (SKILL.md): "The work needs edits in <toplevels, one per line>. Adopt them as writable checkouts? Reply `yes` to adopt all, or the paths to adopt as a comma-separated subset." Take the time (SKILL.md, The time) just before and after the question.

- A `yes`, or a subset: read `multi-repo.md` at its Adoption at Step 1.2 section and follow it. Record "multi-repository scope adopted at Step 1.2 by reply" in `run.md`. After a subset, a flagged candidate not adopted is out of scope. 1.5 marks each input that needs it `partial`, with the rerun text below as the reason, and the plan leaves that part out.
- Any other reply: end `stopped`. The report carries the question and the rerun text.

Never adopt multi-repository scope from prose alone. The gate stays in force for the whole run. A further writable checkout found in 1.3 or in Step 2 ends the run `blocked` with the rerun text. The rerun text is the same request plus one "also edit <path>" per missing checkout, written `also edit <path-to-checkout>` when no input names the path.

1.3 Verify each claim in the code. For a bug, reproduce it, or run a check that confirms or rejects the explanation, and show the failure before you plan a fix. Write what you ran and saw in `inputs.md`. Where the bug is not reproduced, no check confirms the explanation and the path from the stated cause to the failure is not found in the code, the cause is not traced. Write that in `inputs.md`, and plan no fix that assumes it (1.5).

Where a read goes to a reader (SKILL.md, Roles and models), give it the question and the paths. Read yourself each place its answer names that the plan rests on. The inputs of 1.1 and the code a claim names stay your own read, since a summary can lose what the plan needs.

1.4 When the ticket text has drifted from the code, record in `inputs.md` what changed and why, and plan against the corrected text. `pr-body.md` says what of it the pull request body carries. Where the request states as settled a point that an input's own text holds open, as where a ticket, or its parent's sentence about it, says it waits on a decision, write both texts in `inputs.md`. The plan follows the request and names the point. Log the decision with `run` as who decided (`record.md`), since a statement in the request is no answer to a question. With "confirm the plan" the point is a numbered question at 3.6, whose answer is logged as a later line that supersedes that one. Without it the point is carried as an open item that is a decision for the user (`tickets.md`), as 1.5 carries a choice.

1.5 Mark each input `buildable`, `partial` or `blocked` in `inputs.md`, with the reason. Partial and blocked inputs stay in the run and are reported per input. A bug whose cause 1.3 could not trace is `blocked`, or `partial` where another part of the input stands without it. The reason names what would trace the cause: a reproduction, a log, or the path through the code. Step 2 plans no fix for a cause that `inputs.md` holds as not traced, unless a described change at 3.6 says to build on the stated cause, which is the user's decision. The plan then says the fix rests on a cause not traced, and the decision is logged with `plan confirmation`. A run with no input left `buildable` or `partial` ends `stopped` once 1.6 has written Step 1 `complete`. Each input's reason is its question. A choice the input leaves to the user, where each option meets its acceptance criteria and the run can recommend one, makes the input neither `blocked` nor `partial`. It is no question that ends the run `stopped`. Record the choice in `inputs.md` and plan the recommended option. Carry the choice as an open item, settled when `tickets.md` is read as a decision for the user.

1.6 Read `risk.md`. Judge the risk floor on the inputs. Record in `inputs.md` the trigger or `none`, and the effort in force. Then write Step 1 `complete`.

## Step 2: plan

Write `plan.md`. For each input: scope, acceptance criteria, buildable status and the effect of its change. Across the inputs: shared changes, migrations and API changes, tests, checks, the order of work, and the slices. For each slice:

  - Files it owns, created files included. The manifest and lockfile of a dependency the plan adds belong to the first slice in the order of work that needs the dependency.
  - Inputs it serves, by their normalized ids (`record.md`, steps.json, item 1) or by `text-<k>.md` for a description.
  - Change and the criteria it serves.
  - Tests, each with the change it must fail without, and checks.
  - Callers. Where the slice changes a function, a type or another name that other code uses, list each place of use and what was searched. For each, say which slice changes it, or why it stands as it is and which test covers it. A name with no place of use says so.
  - Cited names. For each name the slice cites as existing in the code or in a library, give the search that found its definition. For a library's name, search the library's files or its documentation. A name that an earlier slice or a build step makes is cited with that slice or step. A name with no such hit is not cited as existing.
  - Implementer (at `models.implementer` where the key names one).

The plan's checks are those of Step 6.1 (`steps/4-build.md`). With a `checks` key, use its commands alone and name a CI job that no configured check covers as deferred to CI, not added as a check.

A defect that stands in code a slice rewrites belongs to that slice, where its fix stays in the plan's files and fits the budget. Code a slice rewrites is each function or statement whose lines it changes, and a file it replaces whole. The plan names the defect, the fix and its test. Where the right behavior is the user's call, the slice keeps the behavior. The choice is then an open item, a decision for the user (`tickets.md`).

The effect of an input's change is what changes for the people who use the product, and for whatever already exists and depends on the changed behavior, such as stored data and work that runs with no person asking for it. Where no one would notice the change, say so, and name the input the work serves or say that it stands alone. An effect the change must not have, such as stored records left as they are, is part of the statement and adds no acceptance criterion. One the ticket itself states stays a criterion. No input is refused, ranked or labeled for its statement, no list is ordered by it, and the statement changes no buildable status. The order of work follows the work's dependencies.

On an existing record, leave the sections of `plan.md` as they are. Append a section `## Run <n> slices`. It holds the open inputs' scope, criteria, buildable status and effect, their slices, and what the parts across inputs gain from them. A prior run's open slice stays in its own section and is built in this run. A slice name is never used twice in one record.

Slice count is a property of the plan. Split when parts touch disjoint files and one agent would otherwise carry more than one area, or more than one subagent budget of work. The subagent budget is the one in force for the run, `timeouts.subagent` in `.reimagine.json`, else 20 minutes (SKILL.md, Budgets and rounds). A return past it is named in the report (`steps/4-build.md`, 4.2), so size each slice to finish well inside it. Never split work that shares a file. Slices own disjoint files. The order of work says which slices are independent and may run in parallel.

For each thing the plan creates in order to remove it later, such as a table kept as a rollback record, a flag, or an alias kept for a transition, and for each other step it promises for later, the plan says what allows the step and which release it must come after; on an existing record this run's section says it. Each is an open item, settled when `tickets.md` is read. A plan that copies the shape of an earlier change reads what that change still owes and what was fixed in it afterwards. It lists each removal the change promised that no open ticket settles (`tickets.md`). It names the earlier change's commits, lists each later commit that touched a file they touched, from `git log --full-diff --name-only --format='%h %s' <its last commit>..<planning snapshot> -- <those files>`, which prints under each commit every file it touched, and says for each file those later commits touched, one the earlier change never touched included, whether this change needs the same there, and why.

Judge the risk floor of `risk.md` on the plan. Record the floor, with its trigger or `none`, and the Step 5 level it gives.

No slice owns a path that Step 0.3 found flagged in the checkout the slice edits, since git shows no edit to such a path. A worktree Step 0.3 made has none. A plan that needs one ends the run `blocked`, naming it. A plan that needs a writable checkout outside the scope ends `blocked`, as 1.2 says. Then write Step 2 `complete`.

## Step 3: plan review

3.1 Send the plan to the plan reviewer with the reviewer request above. On an existing record, send the whole plan and name this run's section as the part to review. The review log goes after that section. Before each round's call, write its request to the record as `review-request-<n>.md` (`record.md`, Files), and log its name in `run.md`. On an existing record, find the last run whose section of `run.md` logs a request. Read the first request it logged, and keep the focus it gave.

3.2 Verify each objection against the code, the blocking and the non-blocking ones. The reviewer can be wrong. Where the reply names no read of a source the request named, read that source against the plan yourself.

3.3 Revise the plan for every objection you accept.

3.4 Append a review log for the round to `plan.md`: each objection, whether blocking or not, accepted or rejected, and why. The round is done when the reply ends with `NO BLOCKING OBJECTIONS` and you find no blocking objection yourself. Otherwise start another round, whatever became of the objection: one you accepted and applied, or rejected, leaves a plan that no reviewer has passed. Step 3 is never written `complete`, and no build starts, after a last reply that held a blocking objection. Cap the step at three rounds.

- A disagreement that is the user's call ends the run `stopped`. The report carries the question and both positions.
- When the cap is reached and the last reply held a blocking objection, end the run `blocked`. This holds for a blocking objection you rejected, unless it is such a disagreement. The report carries the objection and what the run did with it.
- One exception: where you accepted and applied every blocking objection of that last reply, run one confirming round past the cap, once a run. Its request adds the ask to confirm that each applied objection is met and that applying it broke nothing the plan states. A blocking objection in its reply, or one you find yourself, ends the run `blocked`.
- Open non-blocking objections are listed in `plan.md`.

3.5 A plan-only run stops here. Write Step 3 `complete`, print the absolute path of `plan.md` and a summary of the plan, and end `plan-only`. Run nothing else: no branch, no checks, no comments, nothing published, and nothing in the working tree changes.

A run that is not plan-only reads `steps/4-build.md` now. Go to Step 3.6 there when the request says "confirm the plan", else to Step 3.7.
