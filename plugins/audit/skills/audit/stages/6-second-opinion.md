# Stage 6: second opinion

The orchestrator's procedure for stage 6. The preamble in
`<skill>/SKILL.md` (queue, budget, agent launch rules, `_test`
handling, `stages.json` writing, read-only check) and the run's `common.md` apply
throughout. The request's inputs, sentinel form, text, ask order and answer format are in
`<skill>/second-opinion-request.md`; this file says how to build
the request, launch the agents and check their answers. Stage 6 starts when stage 5 is
`complete` or `failed`: every scope has finished pass two and every map-correction top-up
has finished. Inputs: `ledger/5.md`, `audit-brief.md`, `common.md`, `audit-evidence.md`,
`claims.md`, every diff and stat, every `pass2/` file, and the live inputs:
`live/findings.md`, each `live/carried/<id>.md` it names, and its result copies
(`<skill>/live.md`, "Derivation"). Outputs:
`second-opinion/request.md`, `second-opinion/inputs/*`, `second-opinion/response.md`,
`second-opinion/batch-<k>.txt` for each batch when the mandatory set is split,
`second-opinion/request-<k>.md` and `second-opinion/response-<k>.md` for each batch `<k>`
from 2, `ledger/mandatory.txt`, and `ledger/6.md`.

## Steps

1. **Check the budget, then write the entry.** Stage 6 always runs unless the budget has
   expired; then it does not start (SKILL.md, Soft budget). Otherwise write the stage 6 entry as `running` with
   its input hashes (`git -C "<run dir>" hash-object --no-filters "<run dir>/<file>"`): `ledger/5.md`
   and each run-directory input above, and each live input by its hash or `absent` when
   it does not exist. The result copies are not hashed, as `live.md` says. A live input
   that goes from absent to present, or back, is a change that reruns the stage on
   resume. Then remove `tmp/missing.txt` with
   `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/tmp/missing.txt"` and
   `ledger/mandatory.txt` with
   `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/ledger/mandatory.txt"`, so no earlier
   attempt's list or mandatory set is read.

2. **Build the request.**
   1. **Sentinel copies.** Before the first copy, remove an earlier list with
      `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/tmp/sentinels.txt"`, since a rerun keeps
      `tmp/`. For each input the template lists that exists, write a copy
      at `second-opinion/inputs/<run-relative path>` whose first line is
      `audit-sentinel: <run-relative path> <token>` and whose remaining bytes are the
      input's, with `sh "<scripts>/stage.sh" sentinel "<run dir>" "<run-relative path>"`.
      The call makes the parent folder, writes the copy, appends the sentinel line to
      `tmp/sentinels.txt` and prints it; the token is new per copy (16 hex characters).
      The originals are never changed, and audited sources are never copied. Keep each
      path with its token for the entry's `sentinels` map.
   2. **The request file.** Write `second-opinion/request.md` from the template's
      `## Request` block: each input copy by absolute path, each audited source by
      absolute read path and sha from the brief, the instruction sources and conventions
      of SKILL.md, Agent launch rules, the asks in the template's order. When
      `live/carried/` holds an `X<n>`, fill ask 4 with the first free number after the
      highest carried `X<n>`; a carried id is reserved.
   3. **The mandatory set.** Run `sh "<scripts>/forms.sh" run file "<run dir>/tmp/mandatory.txt" ledger mandatory
      "<run dir>"` and, only on exit 0, `sh "<scripts>/forms.sh" move
      "<run dir>/tmp/mandatory.txt" "<run dir>/ledger/mandatory.txt"`. A nonzero exit fails
      stage 6. The file holds one id per line, sorted and unique: every `ledger/5.md` id
      at blocker, high or medium after pass two, every id pass two downgraded or dropped,
      and every id `live/findings.md` lists. Count it with `sh "<scripts>/forms.sh" count lines "<run dir>/ledger/mandatory.txt"`; never read the ids
      into the conversation, and never type one into a file or a tool argument.
   4. **Batches.** With at most 60 ids there is one batch: its ids are the whole of
      `ledger/mandatory.txt`, and asks 1 and 2 end with `for every such finding`. With
      more, split the file in id order with `sh "<scripts>/stage.sh" batches "<run dir>"`,
      which prints the number of batch files it wrote, and asks 1 and 2 end with the placeholder line
      `for these ids: IDS-BATCH-<k>`.
   5. **Later batch requests.** For each batch `<k>` from 2, write
      `second-opinion/request-<k>.md`: the same inputs, acknowledgment section and answer
      format, with asks 1 and 2 only, each ending `for these ids: IDS-BATCH-<k>`. Asks 3
      to 6, the additions and the merge verdicts belong to the first batch alone.
   6. **Fill the slots with `stage.sh fill-ids`.** In each request file that holds a
      placeholder, replace it in place with that batch's ids:
      `sh "<scripts>/stage.sh" fill-ids "<run dir>" <k> "<request file>"`, which writes
      through a temporary file of that batch's own, `tmp/request-<k>.new`, so two fills run
      at once do not write over each other. The script exits 1
      when no line held the placeholder or the ids are empty, so it moves nothing and
      stage 6 fails rather than send a slot ending in `for these ids:`.

3. **Launch one agent per batch.** For each batch, launch a fresh `audit:adversary` with
   the tool the host gives for launching an agent, and wait for its reply: never in the
   background, never a general-purpose agent. Name a model on the launch only when the
   manifest `models` key or a prose override sets one for `second-opinion` (SKILL.md,
   Roles); with none, the agent runs at the session's model, and the report says that the
   second opinion was not on another model. Its scope is `second-opinion` when there is one batch, else
   `second-opinion-<k>` for batch `<k>` (batch 1 included). Each gets its own scratch
   folder `<run dir>/tmp/agents/6-second-opinion/` or
   `<run dir>/tmp/agents/6-second-opinion-<k>/`, created before the launch with
   `sh "<scripts>/forms.sh" mkdirs "<run dir>/tmp/agents/6-second-opinion"` (or
   `"<run dir>/tmp/agents/6-second-opinion-<k>"`). The prompt
   says the agent works in second-opinion mode and names by absolute path its
   request (`second-opinion/request.md` for batch 1, `second-opinion/request-<k>.md` from
   2), its output file (`second-opinion/response.md` for batch 1,
   `second-opinion/response-<k>.md` from 2), its scratch folder and the absolute path of `<scripts>`. It tells the agent to
   answer the request as it asks, write the answer to the output file itself, and end
   that file with `status: complete`. Launch the batches in one message, at most
   `max_agents` of them, and the next batch when that one has returned; a relaunch goes
   first. A launch call returns when its agent has ended, so do not end the turn before
   every launch has returned (SKILL.md, Terminal states). There is no
   timeout cap and no inline form.

4. **Check each completion.** The answer file is the agent's own: it is never retyped,
   copied over or edited, and nothing is appended to it. A batch's attempt fails when:
   - the agent returned an error, or its output file is missing, or the file's last
     nonblank line is not `status: complete`;
   - an input is unacknowledged: each line of `tmp/sentinels.txt` must appear in the
     output file, and no line of it may start, after spaces, with `not read:`. Run
     `sh "<scripts>/stage.sh" ack "<run dir>" <k> "<output file>"`: it writes the
     unacknowledged lines to `tmp/unack-<k>.txt`, prints `unacknowledged <n>` and
     `not-read <n>`, and exits 1 when either is above 0. When `_test.drop_ack` names an input, treat
     its acknowledgment as missing, as `fault-injection.md` says;
   - a mandatory id of its batch has no position: run
     `sh "<scripts>/forms.sh" run file "<run dir>/tmp/missing.txt" ledger missing "<run dir>"`
     (a nonzero exit fails stage 6). The script scans every `second-opinion/response*.md`,
     so for one batch count `tmp/missing.txt` with
     `sh "<scripts>/forms.sh" count lines "<run dir>/tmp/missing.txt"`; for batch `<k>` of several,
     run `sh "<scripts>/stage.sh" batch-missing "<run dir>" <k>`, which prints the count of
     that batch's ids without a position. Never read either list into the conversation;
   - a `_test.fail` entry with role `adversary` or `second-opinion` that reaches this
     batch's scope marks the completion failed, as `fault-injection.md` says.

   The ladder (SKILL.md, Roles) applies to each batch on its own. The relaunch takes the
   same prompt, scope and output file, except for a scratch folder of its own (SKILL.md,
   Agent launch rules, rule 3).
   A swap the ladder makes has the role second opinion, and its reason the error, no `status: complete`,
   the unacknowledged inputs, the count of missing positions, or `_test.fail`. When the ladder (SKILL.md, Roles) ends, stage 6 fails for that batch; its answer, when it exists, stays where it is. The other batches
   still run to the end and are checked as above.

5. **Write `ledger/6.md`,** when every batch has finished, from the answer files.
   Every part below is appended, so a `ledger/6.md` that is already there, as after a stage 6 that stopped part way
   and runs again, is removed first with `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/ledger/6.md"`;
   with no such file the command does nothing.
   First run `sh "<scripts>/forms.sh" run file "<run dir>/tmp/missing.txt" ledger missing "<run dir>"` once more; that file is the
   stage-end list of mandatory ids without a position. Each part sits under its own `## ` heading, so that a position section, which runs to
   the next `## ` line, never takes in another part. A part the session composes is written with the file tool, ending with a newline, to
   `<run dir>/tmp/ledger6-part.md` and appended with
   `sh "<scripts>/forms.sh" append "<run dir>/tmp/ledger6-part.md" "<run dir>/ledger/6.md"`;
   remove the fragment after each use with
   `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/tmp/ledger6-part.md"`. A part a script writes
   is appended by that script. In this order:
   - `## Role`: `audit:adversary`, the requested model, the number of batches with their
     scopes, and each swap with its batch and reason.
   - `## Acknowledgments`: one line per input with its sentinel line and `acknowledged`,
     or `not acknowledged` with the batch whose answer missed it.
   - One section per finding id that an answer gives a position for:

     ```
     ## <id>
     - position: <agree | disagree | restore requested | recalibrate <from> -> <to>> <reason>
     - evidence: <the evidence the answer cites>
     - answer location: second-opinion/response[-<k>].md, <heading or line>
     ```

     Each line is nonempty, and there is one section per id. When an answer states two
     positions for one id, the last one stands; both stay in the answer file. A position
     that asks to restore a dropped finding starts `restore requested`, the only phrase
     that asks the late adversary for a verdict. A carried id with a position gets its
     section like any other.
   - `## Additions`: write this heading line yourself, ending with a newline, through the
     fragment and append above; then each `### X<n>: <title>` block from `second-opinion/response.md`,
     with `- origin: second-opinion`, copied by `sh "<scripts>/stage.sh" additions "<run dir>"` (from the heading to the next
     line that ends a block (`audit-evidence.md`, Ledger parse rules) or that starts
     `refused:` or is `none refused`, trailing blanks ignored), never retyped. Their numbers are the
     ones the answer used, after the highest carried `X<n>`. Only the first batch has
     additions.
   - `## Merge verdict (non-binding)`: the answer's verdict per bundle, marked
     non-binding; it never replaces the report's verdict rules.
   - `## Seen, no position`: write this heading line yourself, ending with a newline,
     through the fragment and append above, then run
     `sh "<scripts>/forms.sh" run append "<run dir>/ledger/6.md" ledger seen "<run dir>"`,
     appended and never read. The script reads `ledger/6.md`,
     so the parts above must be on disk first. It lists every `ledger/5.md` id that is
     neither mandatory nor positioned; a mandatory id is never listed there.
   - `## Stage failure`, only when stage 6 failed: the mandatory ids still without a
     position (appended from `tmp/missing.txt` with `sh "<scripts>/forms.sh" append "<run dir>/tmp/missing.txt" "<run dir>/ledger/6.md"`, never typed), the
     unacknowledged inputs with their batches, any failed shell step, and the line
     `No finding passes the review gate on stage 6's account.`

   The file is complete then. Only the one repair of step 6 writes it again; otherwise
   step 6 may only append to `## Stage failure`.

6. **Check the ledger.** Run
   `sh "<scripts>/forms.sh" run file "<run dir>/tmp/check6.txt" ledger check "<run dir>" --through 6 --stage6 complete`,
   with `--stage6 failed` when a batch failed, and read only its line count
   (`sh "<scripts>/forms.sh" count lines "<run dir>/tmp/check6.txt"`) and its
   first 50 lines (the read tool, lines 1 to 50). It checks one position
   per id, each position's provenance line in the answer files, the mandatory set, the
   `## Seen, no position` list and the `X<n>` additions. On a nonzero exit, when a part you
   wrote in step 5 is the cause (a position section, the additions copy or the
   `## Seen, no position` list), write `ledger/6.md` again by step 5 with it fixed
   and rerun this check once. A second nonzero exit, or a problem in an answer file
   rather than a part you wrote, fails stage 6:
   append `## Stage failure` with the review-gate line when it is not there yet, then the
   `ledger: ` lines from `tmp/check6.txt` with `sh "<scripts>/forms.sh" append "<run dir>/tmp/check6.txt" "<run dir>/ledger/6.md"`,
   and list them in the stage entry.

7. **Completion.** Stage 6 is `complete` when every batch has an answer file ending
   `status: complete`, every input is acknowledged in every batch's answer, every
   mandatory id has a position, and `ledger/6.md` is written and passes the step 6 check.
   Otherwise it is `failed`, no finding passes the review gate on its account, and the
   run will end `partial`.

8. **Read-only check.** Run the check in `<skill>/SKILL.md`,
   "Read-only check", and write `baseline/6-check.md`.

9. **Write the stage 6 entry last,** once the check has passed, through a temporary file
   (the file tool writes `<run dir>/stages.json.tmp`;
   `sh "<scripts>/stage.sh" missing-positions "<run dir>"` sets its `missing_positions`;
   `sh "<scripts>/forms.sh" move "<run dir>/stages.json.tmp" "<run dir>/stages.json"`
   replaces `stages.json`; the file must hold the line `"missing_positions": [],` on a line of
   its own, and the script exits 1 otherwise, which fails stage 6): status, inputs, outputs, `agents` (one per launch and relaunch: type
   `audit:adversary`, requested model, scope, start, end, tokens labeled as SKILL.md,
   Usage, says, duration, result), `swaps` with reasons, each `_test` fault applied, and
   these keys:

   ```json
   "sentinels": { "ledger/5.md": "<token>", "claims.md": "<token>" },
   "missing_positions": [],
   "batched": false
   ```

   `sentinels` maps each input's run-relative path to its token. `missing_positions`
   lists the mandatory ids still without a position at stage end, written from
   `tmp/missing.txt` by `sh "<scripts>/stage.sh" missing-positions "<run dir>"`. When
   `ledger/mandatory.txt` does not exist, step 2.3 built no mandatory set and no id was
   checked: the script writes `"missing_positions": null`, whatever `tmp/missing.txt` holds.
   Otherwise, when stage 6 failed before step 4 wrote `tmp/missing.txt`, the script first
   writes it from `ledger/mandatory.txt`. `batched` is true when more than one batch was launched,
   else false. A failed stage also lists its unacknowledged inputs and `ledger: ` lines.

Next, read `<skill>/stages/7-converge.md`.
