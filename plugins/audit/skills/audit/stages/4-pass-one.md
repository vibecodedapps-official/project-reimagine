# Stage 4: pass one

Stage 4 starts as soon as stage 1 completes, together with stages 2 and 3.
Enqueue its jobs when theirs are queued, behind them.
SKILL.md and `common.md` apply throughout and are not restated here.

- Inputs: `audit-brief.md`, `common.md`, `audit-evidence.md`, `groups.md`, `claims.md`, each `revert/<bundle>.md`, and the questions in the brief. Also whatever `guidelines/digest-N.md` and `domain/<source>-map.md` files exist when an auditor reads them.
- Outputs: `scope/<scope>.md` and `pass1/<scope>.md` for every scope, a `pass1/<scope>.pre-topup.md` copy for each scope that needed a top-up, and `baseline/4-check.md`.
- Agents: one `audit:auditor` per scope, plus a top-up auditor per barrier miss.

## Steps

1. **Entry.**
   Before the first launch, write the stage 4 entry as `running` (SKILL.md, State files).
   Include the `git -C "<run dir>" hash-object --no-filters "<run dir>/<file>"` hashes of `audit-brief.md`, `groups.md`, `claims.md`, `common.md`, `audit-evidence.md` and each `revert/<bundle>.md`.

2. **Scopes by tier.** The tier is in `audit-brief.md`.

   | Tier | Scopes |
   |---|---|
   | low | one scope, `combined`: every group of `groups.md`, plus tests and work-item hygiene |
   | medium | one scope per group of `groups.md`, `tests-hygiene`, and `interactions` when there is more than one bundle |
   | high | one scope per group of `groups.md`, `tests`, `hygiene`, and `interactions` when there is more than one bundle |

   Group scopes include `unticketed` and `cross-cutting` when `groups.md` has them.
   A group with no files gets no scope and no agent. The entry records it as "skipped: no files".
   Scope is never merged or dropped to fit `max_agents`. Extra work waits in the queue.

3. **Scope files.** Make `scope/` in the run directory with `sh "<scripts>/forms.sh" mkdirs "<run dir>/scope"`. Write `scope/<scope>.md` for each scope, holding:
   - The scope id and its role: group, `combined`, `tests`, `hygiene`, `tests-hygiene` or `interactions`.
   - The changed files it covers, with their notes from `groups.md`. A specialist scope gets every changed file of every bundle.
   - The run-once entries: for a group scope, the brief's run-once entries for its files. For `combined`, every entry of every bundle. Each with its change status, its old path when the status is `R` or `C`, and whether it exists at the merge-base. A specialist scope gets `none`.
   - Its claims, by number and kind, as stage 1 assigned them. `combined` gets every claim. Every `hygiene` claim goes to one scope: `hygiene` at high, `tests-hygiene` at medium, `combined` at low.
   - The revert files it reads: every `revert/<bundle>.md` for `tests`, `tests-hygiene` and `combined`. For a group scope, each one whose verdict list names a file of the scope. Else `none`.
   - The tickets it concerns, and the read path of each repository from the brief.
   - The question ids to answer: every question, at every tier.
   - For a group scope and `combined`, the duty to write the outward trace (`## Outward trace` in `audit-evidence.md`). A specialist scope writes none.
   - Its checklist rows from the table below. Give a specialist scope or `combined` the role's row, with any rows it names written out in full. Give every scope assigned a `decision` claim the decision row.
   - The brief's `REVIEW.md` rules whose copy governs a file of the scope, each quoted with its `<path>:<line>`: each always-check rule as a checklist row, asked of every file of the scope the copy governs, and each require-evidence rule, so a finding of its class cites a quote or a run (`common.md`, "REVIEW.md rules"); or `none`. Severity calibration and do-not-report rules are not listed: the report applies them.

   | Role | Checklist |
   |---|---|
   | tests | Coverage of new behavior. Weakened, deleted or skipped tests. CI configuration changes. Read each added or changed test and flag one that asserts the code's own constant or a value computed the way the code computes it, pins text without running the code that makes it, or accepts a wrong outcome among those it allows. A flag is a lead. It becomes a finding only when it names the regression the test would miss, with the test quoted. With the default questions it goes under Q2 (the test would pass without the change, so the change is not shown to do what the ticket says). With a custom list, under the question closest to test coverage, else the first, and the finding says so. Tests are read, not run, except that a revert file the scope lists is a run, read as `### Reverted test runs` in `audit-evidence.md` says. Apart from that, flag an added or changed test, step or scenario that runs as an account, role or credential with write or admin rights when everything it runs as that account only reads. Flag the test that picks the account, not a shared step that takes the role as a parameter. A grant or role definition shows the rights; code outside the tests that writes as the account (found with `git -C "<repo>" grep -n -F -f "<scratch folder>/pattern-<n>.txt" <sha>`, the name written to that file with the file tool, one file per search), or a name that says writer, owner or admin, only points to them; with neither, the account is not flagged, since an accounts file holds a name and a secret reference, not rights. Name the account, where its rights come from, and the narrower role the test needs, such as a read-only role a sibling test uses. One finding per account, naming each test. With a quoted grant, label it as `## Evidence` in `common.md` says. When the rights are only pointed to, label it `unverified assumption`. In that case, fill `live check` with a query on the account's grants and on whether a read-only role exists, per environment the test runs in. With the default questions it goes under Q1 (the test holds more rights than it uses). With a custom list, under the question closest to best practice, else the first, and the finding says so. |
   | hygiene | Each ticket matches the change. Each acceptance criterion met or not, with evidence. Deferred work recorded on a ticket. Each `status` claim's parent and links checked against the forge data. Every key the brief lists as "not in export" reported as a gap in what could be checked. The scope check for every `scope` claim (`## Scope` in `audit-evidence.md`). |
   | tests-hygiene | Both rows above. |
   | interactions | Contracts, schemas and APIs changed in one bundle and used in another. The stack order and the combined state the brief states. |
   | combined | The group review of every changed file with its outward trace, plus the tests and hygiene rows, in one report. |
   | decision (every scope assigned a `decision` claim) | The decision ledger for each `decision` claim of the scope (`## Decisions` in `audit-evidence.md`): three dimensions, class, reversibility, recommendation. |

   At low tier the report's Coverage says that one auditor covered the tickets, the tests and work-item hygiene with this checklist.

4. **Launch.** Make `pass1/` in the run directory with `sh "<scripts>/forms.sh" mkdirs "<run dir>/pass1"`. Queue one `audit:auditor` per scope (SKILL.md, Queue and Agent launch rules).
   Name a model only where the manifest `models` key or a prose override names one.
   The prompt names, by absolute path, `audit-brief.md`, `common.md`, `audit-evidence.md`, the scope file `scope/<scope>.md`, the output file `pass1/<scope>.md`, the scripts folder `<scripts>` and the scratch folder `tmp/agents/pass1-<scope>/`.
   It gives the scope's question ids and text.
   Finding ids are `<scope>-F<n>`.
   Record each launch: type, requested model (`none` when none was named), scope, start time.
   Launch no auditor for a scope whose `pass1/<scope>.md` resume kept (`resume.md`, step 7). List that file among the stage's outputs.

5. **Hold.** A `_test` `hold` that names stage 4 holds the jobs of step 4, and one that waits on stage 4 waits for the auditors of step 4, as `fault-injection.md` says.
   Record the hold in the entry.

6. **On each completion** of a pass-one auditor:
   1. Record the end time, `duration_ms` from the session's time reads before the batch and at its return, and `tokens` as `null`, labeled as SKILL.md, Usage, says, in the entry and in `usage.md`.
   2. The agent failed as SKILL.md, Roles, says. The `## Claims` heading is in every report, with `none` when no claim is assigned. A `_test` `fail` entry with role `auditor` and this scope or `any` applies.
   3. On a failure, follow the ladder (SKILL.md, Roles). Its relaunch as launched takes the same prompt except for a scratch folder of its own (SKILL.md, Agent launch rules, rule 3). A failed scope counts as done for the barrier and for the stage, and gets no pass two.
   4. On success, check that the report has a `runs:` heading and a `consumed:` heading. Either may say none. `consumed:` names each digest and map read, with its hash. Then check coverage. The report's `## Decisions` must name every `decision` claim of the scope. A scope that holds `hygiene` claims must have a `## Scope` naming every `scope` claim of the scope. A miss is not a failure. Record each claim missed as `not assessed` in the entry. The report gives it the verdict `not verified` with the reason "not assessed". A group or `combined` report without `## Outward trace` is not a failure either. Record "outward trace: not assessed" for the scope. The report lists it.

7. **Barrier.** Once stages 2 and 3 each have status `complete`, `failed` or `not_applicable`, compute the barrier for each scope whose pass-one report is complete:
   1. The final set is every file in the `output_hashes` of the stage 2 and stage 3 entries, with those hashes. Confirm each with `git -C "<run dir>" hash-object --no-filters "<run dir>/<file>"`. A file whose hash differs from its entry counts at its current hash. A `not_applicable` stage adds nothing. A `failed` stage adds the outputs it completed.
   2. Compare the set with the report's `consumed:` lists. A top-up appends a list, so per file the hash in the last list that names it is the report's hash. A final file no list names, or named with another hash, is a miss.
   3. No miss: the scope clears the barrier. Start its pass two at once, per `"<skill>/stages/5-pass-two.md"`, without waiting for other scopes.
   4. A miss: copy `pass1/<scope>.md` to `pass1/<scope>.pre-topup.md` with `sh "<scripts>/forms.sh" copy "<run dir>/pass1/<scope>.md" "<run dir>/pass1/<scope>.pre-topup.md"`, then queue a top-up `audit:auditor` for the scope. Its prompt says "mode: top-up after the barrier". It names by absolute path `audit-brief.md`, `common.md`, `audit-evidence.md`, the scope file `scope/<scope>.md`, the output file `pass1/<scope>.md`, the scripts folder `<scripts>` and the scratch folder `tmp/agents/pass1-<scope>-<n>/`. The number `<n>` is the next free number (SKILL.md, Agent launch rules, rule 3). It gives each missed digest and map path with its hash, and the scope's questions. The agent definition holds the top-up duties.
   5. A top-up succeeded when the file ends with `status: complete`, holds a top-up section, and keeps the saved report. To compare, strip CR from every line. Take the saved copy less its last `status: complete` line and trailing empty lines. Compare it line by line with the same number of leading lines of the new file. A `## Top-up` or `## top-up` heading must follow them. On a failure, restore the file from the saved copy with `sh "<scripts>/forms.sh" copy "<run dir>/pass1/<scope>.pre-topup.md" "<run dir>/pass1/<scope>.md"` and follow the ladder with scope id `<scope>-topup`. A `_test` `fail` entry naming that id or `any` applies. When the top-up scope fails, the scope still clears the barrier with its pass-one report. In that case the missed files are coverage loss.
   6. After a top-up succeeds, compute the barrier again, since a digest or a map may have changed while it ran. Repeat from sub-step 2 on a new miss. The scope clears once no miss remains.

8. **Budget.** Before every launch, relaunch and top-up, check the budget (SKILL.md, Soft budget).
   Once it has expired, record each scope or top-up not run as "not run: budget expired".

9. **Completion.** Stage 4 is done when three things hold. Every scope has a complete report or has failed. Every scope has cleared the barrier. Every top-up has finished or failed.
   Its status is `complete` when no scope failed and the budget cut no job, else `failed`, and the run ends `partial`.
   Pass two may already run for the scopes that cleared. It does not wait for this step.

10. **Read-only check.** Run the check of SKILL.md (Read-only check) and write `baseline/4-check.md`.

11. **Entry last.** Once the check has passed, write the stage 4 entry (SKILL.md, State files).
    It holds status, inputs (each consumed digest and map hash included), outputs (every `scope/` and `pass1/` file and each `.pre-topup.md` copy).
    Also agents, swaps, failed scopes with reasons, each claim recorded as `not assessed`, each scope recorded as "outward trace: not assessed" and each `_test` fault applied.

Next, for each scope as it clears the barrier, read `"<skill>/stages/5-pass-two.md"` and start its pass two.
Early scopes do not wait for late ones.
