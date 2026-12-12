# Stage 7: converge

Stage 7 starts once stage 6 has ended, `complete` or `failed`, unless the budget has
expired. The orchestrator runs it:

- a late adversary challenges the findings that arrived after pass one
- a script decides which findings count
- and a merger folds every ledger id into one list of items.

The rules in `<skill>/SKILL.md` and the run's `common.md`
hold throughout.

Inputs: `ledger/5.md`, `ledger/6.md`, `audit-brief.md`, `common.md`, `audit-evidence.md`, and the
live inputs `live/findings.md`, `live/claims.md` and each `live/carried/<id>.md` that
`live/findings.md` names (`<skill>/live.md`). Record each input in
the stage entry with its hash (`git -C "<run dir>" hash-object --no-filters "<run dir>/<file>"`), a live input as `absent` when it does not exist. The live
files exist only on a run resumed with live results, and a claim-only result leaves
`live/findings.md` absent.

Outputs:

- `late/adversary.md`, when the late adversary runs.
- `ledger/7.md`, `gate.md` and `converged.md`.
- In split mode, `ledger/slices/<group>.md` and `converged/<group>.md`. A group cut by size has parts `<group>-<k>`.

## Steps

1. **Budget and entry.** When the budget has expired, do not start stage 7
   (`SKILL.md`, "Soft budget"). Otherwise write the stage 7 entry as `running` with its
   input hashes. Check the budget again before every launch in this stage (`SKILL.md`,
   "Soft budget").

2. **The late adversary.** It runs at medium and high. At low it runs only when
   `live/findings.md` or `live/claims.md` exists, and then it challenges only the live ids
   and the live true claims. With no late adversary, go to step 3 with the outcome
   `not-run`.

   1. Build the list of ids by script, so no id is typed into a prompt:

      ```
      sh "<scripts>/forms.sh" mkdirs "<run dir>/tmp"
      sh "<scripts>/forms.sh" run file "<run dir>/tmp/late-ids.txt" ledger late-ids "<run dir>" --tier <tier> --stage6 <stage 6 status>
      ```

      `--stage6` is stage 6's status. A nonzero exit fails stage 7. At medium and high, the list holds every ledger id with `origin: pass2` or `origin: topup`. At medium and high, it holds every `### X<n>:` addition of `ledger/6.md` (`origin: second-opinion`). At medium and high, when stage 6 is complete, it holds every id whose stage 6 position starts `restore requested`. At every tier, it holds every `## <id>` of `live/findings.md`.

   2. Make `late/` in the run directory with `sh "<scripts>/forms.sh" mkdirs "<run dir>/late"`. Then launch one fresh `audit:adversary` in late adversary mode, per `SKILL.md`, "Agent launch rules":

      - the tool the host gives for launching an agent, waiting for its reply, never in the background
      - a model named on the launch only where a prose override or the manifest `models` key gives one for the adversary role
      - scope `late`
      - scratch folder `<run dir>/tmp/agents/7-late/` (`7-late-<n>/` for a relaunch)

      The prompt holds these paths:

      - For the adversary to read in full: `audit-brief.md`, `common.md`, `audit-evidence.md`, `tmp/late-ids.txt` and, whichever exist, `live/findings.md`, `live/claims.md`, each carried file `live/findings.md` names and each result copy the derived files cite (`live.md`, "Derivation").
      - To read only at the sections of its ids: `ledger/5.md` and `ledger/6.md`.
      - The output path `late/adversary.md`, which the agent writes itself.
      - The absolute path of `<scripts>`.

   3. What the agent writes:

      - For each listed id, one block `### verdict on <id>: <verdict>`, with `- severity:`, `- label:`, `- evidence:` and `- reason:` lines. The verdict is one of `survives`, `downgraded`, `reworded`, `dropped`.
      - The agent reads each id against the stage 5 verdicts in `ledger/5.md`. It reads a carried `X<n>` or `L<n>` from its `live/carried/<id>.md`, since the ledger may not hold it.
      - Under `## Claims challenged`, one line per claim that `live/claims.md` derives `true, reproduced`, `upheld` or `overturned` with evidence. Judge it as any claim the report marks true (`common.md`, "Pass-two verdicts").
      - A defect it finds itself is written in the `audit-evidence.md` schema as `### L<n>: <title>` with `origin: late`, numbered after the highest carried `L<n>` (a carried id is reserved). Such a finding never counts on this run, since no review follows it.
      - The file ends with `runs:`, the refused line and `status: complete`.

   4. Check the file by script, then read only the size and the head of the output (the first 50 lines, with the read tool):

      ```
      sh "<scripts>/forms.sh" run file "<run dir>/tmp/late-check.txt" ledger late-check "<run dir>" --tier <tier> --stage6 <stage 6 status>
      sh "<scripts>/forms.sh" count lines "<run dir>/tmp/late-check.txt"
      ```

      It prints one `ledger: ` line per problem:

      - a missing file
      - a last line other than `status: complete`
      - an end inside a fence
      - a malformed or duplicate heading
      - a bad verdict or finding body
      - a verdict for an id the list does not hold
      - a listed id with no verdict
      - an `L<n>` that reuses a carried id

      It exits 0 with no output when the file is sound, 1 on a problem, 2 on a
      usage error. Then check by hand that each live true claim has its
      `## Claims challenged` line.

   5. Failure: an error, a nonzero exit or any line from `late-check`, a missing
      `status: complete`, or a live true claim without its line.

      A `_test.fail` entry with `role: adversary` and scope `late` or `any` applies
      (`SKILL.md`, "Fault injection"). Follow the ladder (`SKILL.md`, "Roles"). A failed
      scope is recorded with its coverage loss, every id the list holds. The late additions
      stay provisional, and the merger still runs. The outcome for the steps below is `complete`
      or `failed`.

3. **Write `ledger/7.md` once.** One section per challenged id, copied from the
   verdicts in `late/adversary.md`:

   ```
   ## <finding id>
   - verdict: <survives | downgraded | reworded | dropped> by audit:adversary (late, model <requested model>)
   - reason: <text>
   - evidence: <as cited>
   ```

   Then the agent's `### L<n>:` additions in the `audit-evidence.md` schema with
   `origin: late`, each marked provisional. With no late adversary, the file holds the one
   line `No late adversary at low tier; late additions stay provisional.` At low with live
   files, that line comes first and the live ids' sections follow. When the late
   adversary failed, add `## Late adversary failed` with the ids it would have challenged. Put it under its own heading so no finding section runs on into it.

4. **The review gate.** `gate.md` is the one source of each id's gate. Write it by script
   through a temporary file:

   ```
   sh "<scripts>/forms.sh" mkdirs "<run dir>/tmp"
   sh "<scripts>/forms.sh" run file "<run dir>/tmp/gate.md" ledger gate "<run dir>" --tier <tier> --stage6 <stage 6 status> --late <late outcome>
   ```

   Only on exit 0 run `sh "<scripts>/forms.sh" move "<run dir>/tmp/gate.md" "<run dir>/gate.md"`. A nonzero exit
   moves nothing, leaves no `gate.md`, and fails stage 7. Stage 8 then recomputes the
   gates from the ledger. The merger and the check of step 8 need `gate.md`, so skip
   steps 5 to 9, leave `converged_check` absent, and go to step 10. Remove `tmp/gate.md` with `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/tmp/gate.md"` when done.

   The script writes one line per id of the universe, `<id>: counts; <reason>` or `<id>: provisional; <reason>`, in this order:

   - the `ledger/5.md` ids in ledger order
   - the `### X<n>:` ids of `ledger/6.md`
   - the `### L<n>:` ids of `ledger/7.md`
   - then the carried ids

   A carried id is a file `live/carried/<id>.md` whose id
   `live/findings.md` lists. No other file is in the universe.

   A finding counts only after a fresh adversary other than its author challenged it
   and the second opinion saw it. The rows the script applies:

   | Origin | Counts when | Otherwise |
   |---|---|---|
   | `pass1`, with barrier top-up findings | a stage 5 verdict from a complete pass two, stage 6 `complete`, and at severity medium or above a stage 6 position | provisional |
   | `pass2`, `topup` | stage 6 `complete`, a late verdict, and at severity medium or above a stage 6 position | provisional; always at low tier unless the live rule credits it |
   | `second-opinion` (`X<n>`) | a late verdict | provisional; always at low tier unless the live rule credits it |
   | `late` (`L<n>`) | never, except a carried `L<n>` under the live rule | provisional |

   The severity is the state after pass two. At severity low or note, a complete stage 6 that
   requested the id (its acknowledgment) is enough, and the reason says
   `acknowledged`. A late verdict stands in place of the stage 5 verdict for the
   `pass2` and `topup` rows. When stage 6 failed, nothing passes on its account. A
   finding whose stage 5 scope failed has no stage 5 verdict. A `dropped` verdict is
   still a challenge. The disposition decides what follows from it.

   The live rule, checked first on every row: a finding in `live/findings.md` counts
   only when stage 6 completed with a position on it and the late adversary gave it a
   verdict, and it still needs the rest of its own row. A carried `X<n>` follows the
   `second-opinion` row plus the live rule. A carried `L<n>` counts under the live rule alone. By then a second opinion and a fresh adversary other than its author have
   both challenged it.

   The reasons are fixed strings, exactly as `ledger.sh gate` prints them. For a
   provisional id the first that applies wins, in this order: live, stage 6 failed,
   low tier, no stage 5 or late verdict, severity medium without a position.

   - `counts; stage 5 verdict, stage 6 position`
   - `counts; stage 5 verdict, stage 6 acknowledged (low or note)`
   - `counts; late verdict, stage 6 position`
   - `counts; late verdict, stage 6 acknowledged (low or note)`
   - `counts; late verdict` (an `X<n>`)
   - `counts; live review completed` (a live-listed id, and a carried `L<n>`)
   - `provisional; live result not yet reviewed`
   - `provisional; stage 6 failed`
   - `provisional; no stage 5 verdict`
   - `provisional; medium or above without a stage 6 position`
   - `provisional; late addition at low tier`
   - `provisional; no late verdict`
   - `provisional; late finding` (an `L<n>` raised on this run)

5. **Cut the slices, then choose the mode.** Add the byte sizes (`sh "<scripts>/forms.sh" count bytes "<run dir>/<file>"`, one call per file) of
   `ledger/5.md`, `ledger/6.md`, `ledger/7.md` and, when they exist, `live/findings.md` and
   every `live/carried/<id>.md`. The threshold is 450,000 bytes, or
   `_test.ledger_split_bytes` when that is set. It sizes one merger's context, which the
   sum does not measure.

   When the sum is under the threshold, no slice cut from those files can pass it. Record
   the sum, `not cut` as the largest slice and the threshold in the stage entry. Use normal
   mode (step 6) without building the slices.

   Otherwise assign every universe id to a group. For `pass1`, `pass2` and `topup` findings,
   use the scope in the id. For `X<n>` and `L<n>` findings, carried ones included, use the group whose files the recommended change or the evidence names. If neither names a group, use `ungrouped`. Read `<skill>/stages/7-converge-split.md` and build each group's slice, `ledger/slices/<group>.md`, with `stage.sh slice-add`, one call per id (7-converge-split.md, step 1). The
   orchestrator reads none of a slice. Measure each slice with `sh "<scripts>/forms.sh" count bytes "<run dir>/ledger/slices/<group>.md"`. Record the sum, the
   largest slice and the threshold in the stage entry. Use split mode (step 7) when any
   slice is over the threshold, or when the sum is over three times it. Otherwise remove
   `ledger/slices/` with `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/ledger/slices"` and use normal mode.

6. **Normal mode.** Launch one `audit:merger` by the same launch rules:

   - the merger role's model named only from a prose override or the manifest
   - scope `converged`
   - scratch folder `<run dir>/tmp/agents/7-converged/`

   The prompt holds:

   - The paths of `common.md`, `ledger/5.md`, `ledger/6.md`, `ledger/7.md` and `gate.md`, with the instruction to take each item's gate from `gate.md`.
   - The paths of `live/findings.md` and each carried file, when they exist.
   - The path of a complete `converged.md` already on disk for the same ledger files, when there is one.
   - The line count of each of these files, from `sh "<scripts>/forms.sh" count records "<file>"`, which also counts a last line with no newline.
   - The output path `converged.md`.

   The merger reads each of these files to its last line, in pages, and never edits them.
   It writes one item per distinct defect, in this shape, which `agents/merger.md`
   holds byte for byte because the merger never reads this file:

   ```
   ## C<n>: <title>
   - absorbs: <id>, <id>, ... (every ledger id this item takes in)
   - sources: <each id with its origin, author, and model>
   - gate: counts | provisional (the word alone, nothing after it)
   - disposition: agreed | contested | dismissed
   - severity: <the agreed severity, for agreed>
   - positions: <for contested, each reviewer's severity, label, verdict, and evidence pointer (ledger file and section)>
   - reason: <for dismissed, why it was dropped and not restored>
   - tickets: <work-item impact>
   - recommended change: <repo, path, change>
   ```

   Each item has exactly one `- absorbs:` line, with its ids on one line separated by a comma and a space. It also has exactly one `- gate:` line. The check of step 8 reads both in
   those forms. Item ids are `C<n>`, the id the report, act and the claims verdicts
   use.

   The merger's rules:
   - Absorb every ledger id and every carried id (a `live/carried/<id>.md` finding, which
     the ledger need not hold) in exactly one item.
   - `agreed`: the reviewers who saw the defect accept it at one severity. `contested`: they
     disagree on its existence or its severity. Every position is kept with its evidence
     and no side is picked. `dismissed`: dropped and not restored, kept with the reason.
   - When the ids an item absorbs give the defect more than one site, its
     `recommended change` names every site they give, never a sample or a word such as
     "several".
   - No severity or label changes without citing the verdict that changed it.
   - An item's gate is `counts` when any id it absorbs counts in `gate.md`. A counted
     item's severity, label and disposition come only from absorbed ids that count. A
     provisional duplicate never raises them.
   - A finding in `live/findings.md` whose `gate.md` reason is `live result not yet reviewed`
     is pending review. Every position this run's stages 6 and 7 gave on it, and its
     derivation, are listed under the item marked `pending review`. They set none of its
     severity, label or disposition, even through a reviewed duplicate. Once its live
     review has completed they are ordinary positions, and the derivation reads
     `live result, approved by <who> at <time>`.
   - Ids run in ledger order and are stable once written. A relaunched merger, and the
     orchestrator's own merge, keep the ids of a complete `converged.md` for the same
     ledger files.
   - The file ends with `status: complete`.

7. **Split mode.** Read `<skill>/stages/7-converge-split.md`
   and follow its steps: one `audit:merger` per group, then one final merger, over the
   slices step 5 built.

8. **Check the merge against the ledger,** once `converged.md` exists:

   ```
   sh "<scripts>/forms.sh" run file "<run dir>/tmp/check7.txt" ledger check "<run dir>" --through 7 --tier <tier> --stage6 <stage 6 status> --late <late outcome>
   sh "<scripts>/forms.sh" count lines "<run dir>/tmp/check7.txt"
   ```

   Read only the line count and the first 50 lines (the read tool, lines 1 to 50). The script checks that:

   - every universe id sits in the `- absorbs:` list of exactly one item, and no list names an unknown id.
   - each item's gate is `counts` exactly when an absorbed id counts.
   - `gate.md` equals the `gate` output.
   - no `C<n>` is used twice.
   - when the late adversary completed, `ledger/7.md` matches `late/adversary.md`, and every id of the `late-ids` list has a `- verdict:` in `ledger/7.md`.

   That guards the copy of step 3. `late-check` guarded the agent's own file. Then check by hand:
   - No item's severity differs from its source finding's without a cited verdict that sets it (a pass-two `downgraded`, a stage 6 recalibration, a late verdict).
   - No severity or label follows a position marked `pending review`.
   - A counted item's severity, label and disposition follow only absorbed ids that count.
   - Every `contested` item keeps each position with its evidence.

   Any line from the script or any failed hand check is a merger failure. Record
   `"converged_check": "pass"` or `"fail"`.

9. **Merger failure.** A merger fails when it returns an error, when its file's last line is not `status: complete` (such as `status: failed at <file>:<line>` for a file it could not read to its end), or when the check of step 8 fails.

   A `_test.fail` entry with `role: merger` and scope `any`, `converged` or the group
   applies. Ladder: the orchestrator merges itself, by step 6 or 7 (in split mode from the same slices), writing the same files, recorded as a swap from `audit:merger` to the orchestrator. It reads each input as step 2 of `agents/merger.md`, in the folder `agents` two levels above `<skill>`, says: a file it reads whole to its last line, in pages, and a ledger file for duplicate checks only by the section the search tool finds. A second failure, the orchestrator's merge failing the check or an input it cannot read to its end, fails stage 7, and stage 8 writes the report from the ledger.

10. **Stage status.** Stage 7 is `complete` when `ledger/7.md`, `gate.md` and
    `converged.md` are written and pass the check of step 8. The late adversary, where it runs, must also have succeeded.

    Otherwise it is `failed` and the run ends `partial`. A failed late scope fails the
    stage but does not discard a `converged.md` that passed the check. Stage 8 uses it.

11. **Read-only check.** Run the check in `SKILL.md`, "Read-only check", and write
    `baseline/7-check.md`.

12. **Write the stage 7 entry last,** once the read-only check has passed, as `SKILL.md`, "State files", says:

    - status
    - inputs with hashes, the live inputs by hash or `absent`
    - outputs
    - agents with requested model, scope, times, result and tokens labeled as `SKILL.md`, "Usage", says
    - swaps
    - the mode with the byte total, the largest slice and the threshold, and each part marked `over threshold`
    - `converged_check`, absent when no merge was attempted
    - failed scopes with their coverage loss
    - and each `_test` fault applied.

Next, read `<skill>/stages/8-report.md` and write the report.
