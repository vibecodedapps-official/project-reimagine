# Stage 8: report

Stage 8 always runs, after stage 7 or after any failed stage or expired budget, and the
orchestrator writes it alone. It does not run when the run is `blocked`: then no report
is written, the reason is printed, and every finished stage file stays on disk. The rules
in `"<skill>/SKILL.md"` and the run's `common.md` hold. The
report's headings and layout are in `"<skill>/report.md"`; this
file says where each part comes from and how the verdict is decided. Inputs:
`converged.md`, `gate.md`, `ledger/5.md`, `ledger/6.md`, `ledger/7.md`, the `pass1/` and
`pass2/` files, `claims.md`, `audit-brief.md`, `manifest.json`, `stages.json`,
`usage.md`, `baseline/*-check.md`, `late/adversary.md`, and the live files
`live/findings.md`, `live/claims.md` and each `live/carried/<id>.md`, whichever exist,
and the refused lines of every other agent output file, a `.pre-topup.md` copy left out,
found by a search for the lines that start `refused: ` or read `none refused`, never by
reading those files whole.
The results files `live/results-<k>.md` that the derived files cite are read for each
result's text, approver and time; a `result_file` result's text is its copy
`live/results-<k>/<line>.txt`, hashed in `live/results-<k>/SHA256SUMS`. Outputs:
`report.md`, `work-items.jsonl` and `claims-verdicts.md`, with the format of
`work-items.jsonl` in `"<skill>/work-items.md"` and the format of
`claims-verdicts.md` at the end of this file.

## Steps

1. **Write the stage 8 entry as `running`.** Record the input hashes with
   `git -C "<run dir>" hash-object --no-filters "<run dir>/<file>"`: `converged.md`, `gate.md`, the ledger files,
   `claims.md`, `audit-brief.md`, `manifest.json`, `late/adversary.md`, the live files,
   and each `pass1/` and `pass2/` file read, whichever exist, a live file that does not
   exist as `absent` (`"<skill>/live.md"`). `stages.json` and
   `usage.md` are run state: they are read and not hashed, since this stage writes its
   own entry into `stages.json`. The results files never change and are not hashed.

2. **Pick the source of items,** the first that applies:
   1. `converged.md`, when it exists and the stage 7 entry records
      `"converged_check": "pass"`, whatever stage 7's status: a failed late adversary
      does not discard a checked merge. Its items, gates and dispositions are used as
      they stand.
   2. Else the ledger, when `ledger/5.md` exists and the stage 5 entry does not record
      `"ledger_build": "failed"`. One item per ledger finding, in the state after its
      last verdict in `ledger/5.md` and `ledger/6.md`; a `no verdict: ...` state,
      `output failed` included, earns no credit. `ledger/7.md` verdicts are not
      applied, since this path runs only when no merge passed stage 7's check, so they
      are unchecked. `gate.md` is never reused here: it may predate the failed check.
      Recompute every gate:

      ```
      sh "<scripts>/forms.sh" run file "<run dir>/tmp/gate-report.md" ledger gate "<run dir>" --tier <tier> --stage6 <stage 6 status> --late failed
      ```

      With `--late failed` no late verdict is credited, so every `P`, `T` and `X`
      finding is provisional, and the report's limits say why; stage 6 credit stands,
      since stage 6 is `complete` only after its own check passed. When the script
      exits nonzero (its `ledger: ` lines go to stderr) or a ledger file it needs is
      missing, compute the gates by hand from the ledger files present under the rules
      of `"<skill>/stages/7-converge.md"`, step 4, and name the
      script failure in the report's limits. Add every carried finding
      (`live/carried/<id>.md` whose id `live/findings.md` lists), one item per id,
      joined with its positions in `ledger/6.md` and, marked unchecked, `ledger/7.md`,
      and gated by the live rule. A position on a finding whose live review has not
      completed is `pending review`: listed under the item, it never sets the
      severity, label or disposition. Disposition: `dismissed` when the last verdict is
      `dropped` and no one asked to restore it; `contested` when verdicts disagree on
      existence or severity; else `agreed`.
   3. Else the `pass1/` and `pass2/` files: one item per finding, every one
      `provisional`, with whatever pass-two verdicts exist, and the carried findings
      added as in path 2.

   In paths 2 and 3, stage 8 assigns `C<n>` ids itself, in ledger order (file order for
   path 3), each item naming its finding id as absorbed, so every reported item can be
   given to `/audit:act`. Remove `tmp/gate-report.md` once read, with
   `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/tmp/gate-report.md"`.

   Then apply the `REVIEW.md` rules `audit-brief.md` records, on every path, each to the
   items in the files its copy governs. The orchestrator judges whether an item falls
   under a rule, from its title, question, evidence and files, and names the rule's
   `<path>:<line>` under every item it touches. In this order:
   1. Do not report: an item the rule covers is skipped. It leaves the body (sections 2
      to 7 and 9, the counts, the verdict and the `next:` block), never counts, and
      `work-items.jsonl` drops it from every operation, and an operation left with no
      item. A claim whose verdict rests on it keeps its verdict and cites its evidence,
      not its id. Each such rule gets one line in section 2,
      `<n> findings skipped by REVIEW.md: <rule>`, `<n>` the items it skipped, `0`
      included, and `<rule>` the rule as quoted with its `(<path>:<line>)`. An item two
      rules cover is counted in the first one's line.
   2. Require evidence: an item of the rule's class that does not meet it (`common.md`,
      "REVIEW.md rules") is held: the report shows its gate as `provisional`, with
      the gate it had and `held by REVIEW.md: <rule>`, and it never counts. An item
      that meets it says `REVIEW.md evidence met: <rule>`.
   3. Severity calibration: the rule sets the severity of each item it covers, and of
      each position of a contested one, before step 4 counts. The item shows the
      calibrated severity and `reviewed <severity>, set by REVIEW.md: <rule>`, also
      when they are equal. A calibration never lifts a severity over the `medium` cap
      of an `unverified assumption`.

3. **Decide the terminal state** from stages 1 to 7; stage 8's own entry is `running`.
   The state is `reported` when every applicable stage 1 to 7 entry is `complete` or
   `not_applicable`, and `partial` when any of them failed, is `running` or missing, or
   the budget expired (`SKILL.md`, "Terminal states"). A `complete` entry that lists an
   output that does not exist counts as failed, with the missing output as its reason.
   It is final only once step 12
   writes stage 8 `complete`; a failed read-only check in step 11 makes the run
   `blocked`.

4. **Count before deciding.** An item counts only when its gate is `counts` and no
   `REVIEW.md` rule skips or holds it (step 2). Its counted severity, after calibration:
   - `agreed`: its severity.
   - `contested` with two positions: equal severities count at that severity; with one
     position `dropped`, the item counts only when the keeping position's label is
     `verified fact`, at that position's severity, and otherwise does not count; else
     the higher severity counts when the higher position's label is `verified fact`,
     and the lower one when it is not.
   - `contested` with more than two positions: when the highest position's label is
     `verified fact`, the item counts at the highest severity; otherwise apply the
     two-position rule to the highest and the lowest positions.
   - `dismissed`: never counts.
   - `provisional`: never counts, whatever its disposition.

   A label of `unverified assumption` caps a severity at `medium` (`common.md`,
   "Evidence").

5. **Decide the verdict.**
   - A `partial` run: `audit incomplete`, with the counts so far; never `ready to
     merge`.
   - Any counted item at `blocker` or `high`: `not ready`.
   - Else any counted item at `medium`: `merge after fixes`.
   - Else `ready to merge`.

6. **Fill the body** in the order of `report.md`, the header as `report.md`, "Body",
   lays it out, with the `REVIEW.md:` line from the brief. Before the report is written,
   read the head of each pull request again by stage 1's read (`stages/1-orient.md`,
   Pull requests) with `headRefOid` as its only `--json` field, its output written by
   `sh "<scripts>/forms.sh" run file "<run dir>/tmp/head-<bundle>.json" gh pr view <n> -R "<host>/<owner>/<repo>" --json headRefOid`,
   never to a file under `forge/`, and compare its `headRefOid`, read with
   `sh "<scripts>/forge.sh" pr-field "<run dir>/tmp/head-<bundle>.json" headRefOid`, with the
   `headRefOid` of `forge/<bundle>/pr.json`, read with
   `sh "<scripts>/forge.sh" pr-field "<run dir>/forge/<bundle>/pr.json" headRefOid`, the head stage 1 read,
   which for a `working-tree` bundle is not the commit step 1c built; a read that fails
   stops nothing, a `file:` pull request has no read to repeat, and the header's `heads:`
   line gives each bundle as `report.md`, "Body", says. When a head moved, every text the
   orchestrator drafts for a ticket or a pull request, in section 7, in the part of
   section 8 it writes and in `work-items.jsonl`, follows `common.md` hard rule 3;
   `08-decisions.md` is copied by
   `report.sh parts` as its entries were written, and the `heads:` line stands for it.
   The twelve sections:
   1. **Verdict**, from steps 4 and 5, then the `next:` block of step 14.
   2. **Findings by ticket**, as `report.md`, "2. Findings by ticket", says. A
      `provisional` item's missing review comes from its `gate.md` reason, or from the
      recomputed gate in path 2. Then the skip lines of step 2.
   3. **Verified as sound**: every Verified OK item of the pass-one reports, marked
      `challenged` when a pass-two `## Verified OK challenged` list names it, else
      `not challenged`, shown as `report.md`, "3. Verified as sound", says.
   4. **Disagreements kept**, as `report.md`, "4. Disagreements kept", says.
   5. **Recommended next steps**: the ordered plan of step 14.
   6. **Code fixes**, by repository and file, with item ids.
   7. **Work-item fixes**, as `report.md`, "7. Work-item fixes", says. No operation is
      written only to record, in a pull request's or a ticket's text, what the code
      does: an item its code change settles, and one whose outcome its finding calls
      right, get none. Text that says something untrue of the head is still corrected,
      and a decision comment or a raised ticket keeps its operation. The operations are
      decided here and numbered from `W1` in order, so step 7 writes the same list with
      the same ids.
   8. **Decisions**, as `report.md`, "8. Decisions", says: the entries of the pass-one
      `## Decisions` and `## Scope` lists, each with its line from
      `## Decisions challenged` or `## Scope challenged`, or `not challenged` when that
      list has no line for it, and `not assessed` for a claim the stage 4 entry records
      so.
   9. **Live checks**, as `report.md`, "9. Live checks", says. Each `status` comes from
      `live/findings.md`, `live/claims.md`, the results files they cite and the `live`
      approvals in `stages.json`, `under review` while its `gate.md` reason is
      `live result not yet reviewed`. A result kept as a file is cited by its copy and
      the hash from `SHA256SUMS`, and so is each result a newer one outranks.
   10. **Claims**, as `report.md`, "10. Claims", says, from the pass-one Claims lists
       as revised by later verdicts (a `## Claims challenged` line; for a live claim,
       the late adversary's line in `late/adversary.md`), with `not assessed` for a
       claim the stage 4 entry records so.
   11. **Coverage**, as `report.md`, "11. Coverage", says, from `stages.json`,
       `audit-brief.md` and the check files:
       - each handoff claims file from the brief;
       - the `work-items.sh` result, filled in at step 8;
       - the plugin versions of a `--live` resume from the rerun stage's entry;
       - the outward trace from the `pass1/` and `pass2/` files and the stage 4 and 5
         entries; a scope whose trace is `not assessed` is recorded there as
         `outward trace: not assessed`;
       - the files stage 2 split by byte range, from `split_files`;
       - the refused calls, from the refused lines of every agent output file.
   12. **Usage**, as `report.md`, "12. Usage", says.

   The body is built from part files under `<run dir>/report/parts/`, joined into
   `<run dir>/report.body.tmp`, not yet into `report.md`. The layout of each part is in
   `report.md`, "Parts":
   1. Start from an empty `<run dir>/report/parts/`: when it holds files from an earlier
      attempt, remove the folder with
      `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/report/parts"` and make it again with
      `sh "<scripts>/forms.sh" mkdirs "<run dir>/report/parts"`, since `assemble` joins every part file there.
   2. With the file tool, write the lists `report.sh` reads into `report/parts/`, each
      line in the form `report.sh` checks:
      - `claims-files.txt`: one line per claims file, the name `claims.md` gives it in
        its claim lines, a tab, its absolute path, a tab, `handoff` or `prose`, a tab,
        and the hash the stage 1 entry records (40 or 64 lowercase hexadecimal
        characters). Empty when there is no claims file.
      - `items.txt`: one line per report item, `C<n>: <id>, <id>`, the ledger ids it
        absorbs, with one blank after each comma and no id in two items. Empty when
        there is no item.
      - `claims-override.txt`, only when needed: `claim <n>: <verdict>; <evidence>` for
        a claim whose verdict the pass files do not give (a live claim, or one that
        cites an item a `REVIEW.md` rule skipped), and `claim <n> correction: <text>`
        for each claim whose verdict is `false`, since `parts` stops on a `false` claim
        with no correction.

      `report.sh` reads only pass files that end `status: complete`, skips blank list
      lines, and stops on a repeated claim number or a pass file missing its claims
      heading.
   3. With the file tool, write the parts that are yours: `00-header.md`,
      `01-verdict.md`, `02-findings.md`, `03-verified.md`, `04-disagreements.md`,
      `05-next-steps.md`, `06-code-fixes.md`, `07-work-item-fixes.md`, `08-other.md`
      (section 8's Other decisions only, under `### Other decisions`, since
      `08-decisions.md` holds the heading and the other two parts), `09-live.md`,
      `11-coverage.md` (without the `work-items.sh` result; when stage 6 named no model, with the line that the second opinion was not on another model) and `12-usage.md`. Sections
      3 and 9 stay yours: no format fixes the pass-two line that marks a Verified OK
      item challenged, and a Live checks status joins approvals, gate reasons and result
      copies.
   4. Run `sh "<scripts>/forms.sh" run print report parts "<run dir>"`. It writes `08-decisions.md`,
      `10-claims.md` and `claims-verdicts.body.md`, all three or none. On exit 1 or 2,
      write those three parts with the file tool in the shapes `report.md` fixes, and
      name the failure, with the script's stderr line, in `11-coverage.md`.
   5. Run `sh "<scripts>/forms.sh" run print report assemble "<run dir>"`, which joins
      every `report/parts/*.md` but `claims-verdicts.body.md`, in byte order of name,
      into `<run dir>/report.body.tmp`. On a nonzero exit stop with its message and
      write no `report.md`.

   No body passes through a command's arguments, heredoc or `printf`: a body carried in a
   command's text passes the process argument cap, and the write fails. Only the
   scripts, and `stage.sh revision` for the revision line and the assembly of `report.md`
   in step 9, run in the shell.
   Coverage is filled in two passes: everything but the `work-items.sh` result now,
   that result at step 8.

7. **Write `work-items.jsonl`** in the run directory from the operations of section 7,
   one JSON object per line, in the format of `work-items.md`. With no operations the
   file is written empty. The file is a draft for an adapter; nothing in the audit or in
   act applies it.

8. **Validate it**:

   ```
   sh "<scripts>/forms.sh" run print work-items check "<run dir>/work-items.jsonl" "<run dir>/report.body.tmp" "<run dir>/claims.md"
   ```

   Put the result in `report/parts/11-coverage.md` and run
   `sh "<scripts>/forms.sh" run print report assemble "<run dir>"` again,
   a text change that touches no item:
   - exit 0: `work-items: ok`;
   - exit 1: the file is kept, every `work-items <file>:<line>: <message>` line is
     listed, and the file is marked not ready for an adapter;
   - exit 2: the file is kept, and Coverage says it was not validated, with the
     script's message (`work-items: jq not found` when `jq` is missing).

   Nothing in the report changes to satisfy the validator; a mismatch is reported, not
   hidden.

9. **The revision line.** Hash the exact bytes of `report.body.tmp` and assemble
   `report.md` with the script, so no byte is serialized again. Use absolute paths
   and no `cd`. Stop, writing no `report.md`, unless the script prints `hex`, exactly 64
   lowercase hexadecimal characters:

   ```
   sh "<scripts>/stage.sh" revision "<run dir>"
   ```

   The file tool never writes `report.md`, and nothing edits it after this step. The
   revision is the SHA-256 of every byte after the first LF; act recomputes it with
   `stage.sh revision-of`. Remove
   `report.body.tmp` with
   `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/report.body.tmp"`.

10. **Write `claims-verdicts.md`** with the revision `<hex>` of step 9, from
    `report/parts/claims-verdicts.body.md`, in the format below. It is not hashed:

    ```
    sh "<scripts>/forms.sh" run print report claims-verdicts "<run dir>" <hex>
    ```

    On a nonzero exit, write it with the file tool in that format, its time being the output of
    `node -e "console.log(new Date().toISOString().slice(0,19)+'Z')"`.

11. **Read-only check.** Run the check in `SKILL.md`, "Read-only check", and write
    `baseline/8-check.md`. When it fails the run is `blocked`: the report stays on disk,
    and step 14 prints the reason and `blocked` in place of a verdict.

12. **Write the stage 8 entry last,** once the check has passed, as `SKILL.md`, "State
    files", says: status `complete`, the input hashes of step 1, and the outputs
    `["report.md", "claims-verdicts.md", "work-items.jsonl", "report/parts/"]`.

13. **Update `"<data>/runs.json"`:** set this run's `state` to the terminal
    state with `sh "<scripts>/forms.sh" run print registry set "<data>/runs.json" <run-id> <state>`, as `SKILL.md`, "State files", says. On a refusal or a
    failure, go on by that section's cases: a missing entry or a stale state.

14. **Print and stop,** in plain words: the verdict as a sentence, each head that moved
    after stage 1 as the header's `heads:` line gives it, the absolute path of
    `report.md`, and the terminal state. For `partial`, say that
    `/audit:resume <run-id>` finishes the missing work and print it, when the run's
    entry is in `runs.json`. When the entry is absent, whatever the state, print the
    JSON entry and the resolved registry path for adding by hand, as `SKILL.md`, "State
    files", says, in place of a bare resume command, and say that the `/audit:act` and
    `--live` lines need the entry first. Then print the closing lines, the same ones the
    report's `next:` block holds, computed from the report just written and the stage
    entries:
    - `act first: <ids, each with one short reason, or none>`. An item is listed when
      it counts, its disposition is `agreed`, its severity is `blocker`, `high` or
      `medium`, and its recommended change lies inside the bundle's repositories;
      ordered by severity, then id. A `low` or `note` item stays in the report and may
      still be given to act; one clause says that leaving it off this line dismisses
      nothing.
    - The ordered plan of section 5: two to five numbered steps, each with a reason
      clause, covering what to fix before merge, what to check live, and what to record
      for later. It names which contested or decision items it takes and why, and
      takes one option where a fix or a choice has two; contested items keep their
      status; a decision entry is named in words, never with an invented `C<n>`.
    - `/audit:act <run-id> <ids>`: the `act first` ids in that order, and only report
      items `C<n>`; omitted when none are listed. On both act lines the ids are
      separated by single spaces. A decision or scope entry has no `C<n>` and never
      appears on either act line, and a `W<n>` operation is not an act
      argument. With no registry entry the line is still printed, since act takes the
      run id, with the note that act stops at its first step until the entry is added.
    - `recommended: /audit:act <run-id> <ids>`, only when its ids differ from the strict
      line: the strict ids in order, then the contested `C<n>` items the orchestrator
      would take that are fixable inside the bundle's repositories, by severity and id,
      each addition with a line `reason: <id>: <reason>`. It may stand alone when the
      strict list is empty. The added items stay `contested`.
    - `your decision: <list, or none>`: what the run cannot settle for the user, and
      nothing an act line or a step of the plan takes. Each `contested` or `provisional`
      item that neither takes, with what it lacks; each item whose recommended change
      lies outside the bundle's repositories; and, from section 8, each entry open for
      the user's authority with the decision needed: decision claims of class `needs
      <owner>` or `stale deferral`, every scope claim with its `include` or `defer`
      recommendation, and each other decision the change needs and has not made. Entries
      the change already settled (`evidenced`, `default taken`, made decisions) stay in
      the report and are not listed.
    - `/audit:resume <run-id> --live <file>`, only when a Live checks block has
      `status` `not run: not approved` and resume would accept the import: the rerun
      stage it would compute is none or 6 or later, which here means every stage 1 to 5
      entry is `complete` or `not_applicable` with every listed output present
      (`"<skill>/resume.md"`). A `partial` run that fails this
      gets the plain `/audit:resume <run-id>` line only, since `--live` would be
      refused. With the line, say that the file holds one `## <id>` section per check
      run, with its result lines (`live.md`, "The --live file"), and that resume
      refuses the import once a bundle's recorded head or base stops matching, so the
      import comes before committing or pushing on the audited branch. A result
      already imported and `under review` needs no `--live`: plain
      `/audit:resume <run-id>` reconciles it, and the closing says so when that is the
      only open state.

    Nothing runs after this; `/audit:act` is a separate command.

## `claims-verdicts.md`

The return trip to the build session, written at step 10 from the report's Claims
section and the claims files, in this format:

```
# Claims verdicts: <run-id>

report revision: sha256:<hex>
generated: <time>

Apply a line only when its file hash and claim text match what you hold. `false` lines
are corrections: the statement is contradicted by the cited evidence. `not verified` lines
on verification claims are recheck requests: the audit could not reproduce the check, which
is not evidence the statement is wrong. `not reproducible here` lines are not recheck
requests: the check ran against an environment the audit cannot reach, so run it against
that environment and feed the result back with `/audit:resume <run-id> --live <file>`.
`contested` lines need a person to decide.

## <claims file absolute path> (handoff | prose), hash <git hash-object --no-filters>

- claim <n> [<kind>] <source file>:<line> <handoff ref or ->: <true | false | not verified | not reproducible here | contested>; finding: <C<n>, ... or none>; evidence: <pointer>
  ticket: <the claim's ticket id, or none>
  text: <the claim's text as in claims.md>
  correction: <text or none>
```

- The title, the two header lines and the paragraph are written as shown.
- One entry per `claim` line of `claims.md`: a main line, then three sub-lines indented
  two spaces, `ticket:`, `text:` and `correction:`, each holding the whole rest of its
  line, so a text or a correction may contain `; `. Entries are grouped by claims file
  in claim order. The file hash is the one stage 1 recorded for that claims file in its
  entry's `inputs`, so it names the bytes the audit read. `other` sentences are not
  listed, and a claims file with no `claim` line gets the one line `none`.
- `ticket` is the ticket the claim is about: for a handoff claim, the ticket field
  `handoff.sh claims` printed; for a prose claim, the ticket stage 1 tagged it with, an
  export written as its `id`; else `none`.
- `(handoff)` marks a file `handoff.sh detect` accepted, else `(prose)`. The handoff ref
  is the one in the claim line, or `-` for a prose claim.
- `not reproducible here` is the verdict of an environment claim that no live result
  has settled; one with a live result takes the verdict of the report's Claims section
  like any other.
- `contested` marks a claim whose auditor and adversary verdicts differ; the report's
  Claims section gives both. Otherwise the verdict is the report's. For a
  `verification` claim, `true` means reproduced and not overturned.
- `correction` is the corrected text for a `false` line, drawn from the cited evidence,
  and `none` for every other verdict. It names no model, agent or tool.
- `evidence` points to the report item `C<n>` or to the evidence the verdict rests on.

The run ends here. `SKILL.md`, "Stage order and control flow", holds what follows: the
run is over, and `/audit:act` or `/audit:resume` each start a new invocation.
