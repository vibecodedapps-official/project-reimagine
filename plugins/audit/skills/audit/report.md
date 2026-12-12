# Report template

Stage 8 fills this template into `<run dir>/report.md` from what is on disk:
`converged.md`, the ledger files, the `pass1/` and `pass2/` files, `claims.md`,
`stages.json`, `usage.md` and the live files. Everything between `<` and `>` is filled
in, and every section is present, with `none` when it is empty. Finding and item shapes
are those of the ledger files and `converged.md`.
`<skill>/stages/8-report.md` says where each part comes from
and how the counts and the verdict are computed; this file fixes the layout.

Beside the report, stage 8 writes `work-items.jsonl` (format in
`<skill>/work-items.md`), validated by `work-items.sh check`
and never applied, and `claims-verdicts.md`, the verdicts returned to the build session
(format in `stages/8-report.md`).

Outside sections 11 (Coverage) and 12 (Usage), which are run records, the report names no
model, agent type or tool: a position is named by its review (pass one, pass two, second
opinion, late review), never by what produced it.

## Revision line

The report's first line is its revision:

```
revision: sha256:<hex>
```

`<hex>` is the SHA-256 of every byte below that line, as written. The body is written
first, hashed and the file assembled by `stage.sh revision` from the revision line
and the body, so no byte is serialized again; nothing
edits the file afterwards. `/audit:act` binds its approval to this line and `live.sh`
binds a `--live` file to it. A resume that writes a new report gives it a new revision,
which voids every act approval given against a different revision.

## Parts

The body is joined from part files under `<run dir>/report/parts/`
(`stages/8-report.md`, step 6), in byte order of name: `00-header.md`, `01-verdict.md`,
`02-findings.md`, `03-verified.md`, `04-disagreements.md`, `05-next-steps.md`,
`06-code-fixes.md`, `07-work-item-fixes.md`, `08-decisions.md`, `08-other.md`,
`09-live.md`, `10-claims.md`, `11-coverage.md` and `12-usage.md`. In the report each section heading reads
`## <n>. <title>`; the `###` headings below name the same sections. The header part
opens with `# audit report: <run-id>` instead of a section heading, and every part ends
with one empty line. `08-decisions.md` and `10-claims.md` are written by
`scripts/report.sh parts`, and so is `claims-verdicts.body.md`, which is no part of the
body: it holds the entries of `claims-verdicts.md`, in which a claim whose evidence
names report items has `finding:` and `evidence:` both set to those items, `C1, C2`
when it names two. The other parts are written by hand.

Section 8 is `08-decisions.md`, then `08-other.md` under `### Other decisions`. Each
pass-one entry line is copied as written, followed by its pass-two line, or
`not challenged`. A claim with no pass-one entry is `not assessed`. Raised tickets
holds the pass-one `## Scope` entries. A list with no claim of its kind is `none`:

```
## 8. Decisions

### Decision ledger

- claim <n> (<ref>): <pass-one entry as written>
  pass two: <the challenge line's text after the claim number>
- claim <n> (<ref>): <pass-one entry as written>
  pass two: not challenged
- claim <n>: not assessed

### Raised tickets

- claim <n> (<ref>): <pass-one entry as written>
  pass two: not challenged
- claim <n>: not assessed

```

Section 10 has one line per claim of `claims.md`, in claim order, kinds in brackets, and
` (C<n>, ...)` after the evidence when the evidence names ledger ids that report items
absorb. A claim whose pass-two line is `overturned to ...` is `contested` with both
verdicts. A claim with no pass-one line, or a decision or scope claim with no entry, is
`not verified`. `none` stands when there is no claim. The count line holds the `other`
sentences:

```
## 10. Claims

Reproducing a stated result does not show that the build session ran its stated check.

- claim <n> [<kind>]: <verdict>; <evidence>
- claim <n> [<kind>]: <verdict>; <evidence> (C<n>, C<n>)
- claim <n> [<kind>]: contested; pass one: <verdict>; <evidence>; pass two: overturned to <verdict>; evidence: <evidence>
- claim <n> [<kind>]: not verified; no pass-one line
- claim <n> [<kind>]: not verified; not assessed

Other sentences, counted and not listed: <n>

```

## Partial and blocked runs

- When a stage failed or the budget expired, the report is still written from what is
  on disk, by the item sources of `stages/8-report.md`, step 2. Every finding that has
  not passed the review gate is marked `provisional`. The verdict is `audit incomplete`,
  with the counts so far, never `ready to merge`, and the terminal state is `partial`.
- When no report can be written, or a read-only check before stage 8 failed, the run is
  `blocked`: this template is not used, and the reason is printed.

## Body

```
# audit report: <run-id>

run: <run-id> | terminal state: <reported | partial>
run directory: <absolute path of the run directory>
manifest: <absolute path of <run dir>/manifest.json> (source: <the manifest file given, or prose inputs>)
resume: /audit:resume <run-id>
tier: <tier> (<reason>)
bundles: <bundle> <repo> <head sha> against <base> <base sha> (merge-base <sha>), ...
heads: <bundle> unchanged | <bundle> moved to <sha now>, evidence checked at <head sha> | <bundle> not read again (<reason>), ...
REVIEW.md: <bundle> <path> at <base sha>, ... | <bundle> none applied at the base | not read[; head-only REVIEW.md not applied: <bundle> <path>, ...][; head change not applied: <bundle> <path>, ...]
generated: <time>
```

The header carries everything a reader needs to find the record when nothing else was
shown, as in a headless session: the run id, the run directory, the manifest path, the
terminal state and the resume command. For a `head: working-tree` bundle, `<head sha>` is
followed by `(working tree on <parent sha>)`, the built commit and the `HEAD` it sits on.
The `heads:` line gives each bundle's head as stage 8 read it again
(`stages/8-report.md`, step 6); a bundle that is not a pull request, a `file:` pull
request, or one whose read failed, is `not read again`, never `unchanged`.
The `REVIEW.md:` line names each copy applied, read at the bundle's base, or says none
applied there, or `not read` when `sources_of_truth` replaced the default rank; a copy
only the head holds, or changes, is named as not applied.

### 1. Verdict

The counts come first, then the verdict, then the rule that decided it, so a reader can
check it. `stages/8-report.md`, steps 4 and 5, count the items and decide the verdict.

Counts table: for each severity (blocker, high, medium, low, note), the number of items
by gate (`counts`, `provisional`) and by disposition (`agreed`, `contested`,
`dismissed`).

The verdict line reads:

`verdict: <verdict> | counted: <n> blocker, <n> high, <n> medium, <n> low, <n> note | provisional: <n> | contested: <n> | dismissed: <n>`

After the verdict line, a plain line `next:` heads the closing lines of
`stages/8-report.md`, step 14, the same lines here and there. Each labeled line starts
with its label; each plan step is one plain line starting `1. `, `2. ` and so on, with no
heading or nested item block. No line of the block starts with `#### C`, `- claim ` or
`#### live `, which `work-items.sh`, `memory.sh` and `live.sh` parse, and the block adds
no `###` or `####` heading. It is part of the body the revision hashes.

### 2. Findings by ticket

Per ticket, then `unticketed`, then `cross-cutting`, items severity first. Each item sits
under a heading `#### C<n>: <title>`, which the work-items validator reads. Under it:
the effective severity, gate, disposition, absorbed ledger ids, the evidence as cited in
the ledger, every site its findings give with the search that found them, or that the
list is partial and how far the search went, never a sample, what breaks and for whom, and the item's state after each review (pass-two
verdict, second opinion, late review). A provisional item is marked `provisional` and
says which review it still lacks, or `held by REVIEW.md: <rule>` beside the gate it
had. Under each item a `REVIEW.md` rule touches, the rule with its `<path>:<line>`: a
calibrated severity with `reviewed <severity>, set by REVIEW.md: <rule>`, and
`REVIEW.md evidence met: <rule>` for an item that meets a require-evidence rule.

After the items, one line per `REVIEW.md` do-not-report rule, `0` included, the items it
removed from every section of the body:

`<n> findings skipped by REVIEW.md: <rule>`

### 3. Verified as sound

Every Verified OK item of pass one, marked `challenged` or `not challenged` by the tier's
pass-two rule: none at low, up to five per report at medium, all at high. At low tier
every Verified OK item shows in full. At medium and high tier an item marked
`challenged` shows in full, and an item marked `not challenged` shows as its first line
cut at 150 characters, then its pass-one file path, grouped by scope with the scope's
count. A challenged item that failed its challenge moves to section 2 as the finding it
became and is noted here.

### 4. Disagreements kept

Every `contested` item: each position with its review, severity, label and evidence,
and the severity the counting rule counted it at. No side is picked.

### 5. Recommended next steps

The ordered plan of `stages/8-report.md`, step 14, the same as in `next:` and the
closing.

### 6. Code fixes

By repository, then file: each change, with the item ids it resolves, at every site its
item gives.

### 7. Work-item fixes

Per ticket: the ticket text to change, drafted, with the item ids beside it, never in it.
Drafted text is written for its reader as `common.md` hard rule 3 says.

Then each operation of `work-items.jsonl`, one line each: its `W<n>` id, the op, the
target, the item ids it covers and its reason. These are drafts for a person or an
adapter; act applies none of them.

### 8. Decisions

The Decision ledger and Raised tickets take the shapes of Parts. Then:

- Other decisions: each decision the change made or needs that is not a `decision`
  claim, with the recommendation, the reason and a reversibility class (`reversible`,
  `hard to reverse` or `contract change`). A named owner, from the tickets only, for
  `hard to reverse` and `contract change`; otherwise "owner not recorded". Act posts a
  decision to its ticket as a drafted comment only when the user says so for that item.

Decision and scope entries are report entries, not findings: they get no item id, never
enter a ledger and never change the counts; a finding an entry names in its `finding:`
field is in section 2 like any other.

### 9. Live checks

One block per live check: each finding with a live check, and each environment claim,
keyed by claim number, in the form of `<skill>/live.md`, "The
report's Live checks blocks":

```
#### live <finding id> | live claim <n>
- item: C<n> | claim <n>
- query: <the query or command, exactly as the check states it>
- where: <where it runs>                  (finding)
- env: <name>                             (env claim)
- results: <what each result changes>     (finding)
- status: not run: not approved | run, approved by <who> at <time>: <result>; derived: <derived>; <reviewed | under review: <what it lacks>>
```

For a result kept as a file, `<result>` is `in live/results-<k>/<line>.txt, sha256:<hex>`,
the copy and its hash from `SHA256SUMS`. A result returns through
`/audit:resume <run-id> --live <file>`. Every approved live access is logged here, each
result with its approver and time. `none` when no finding has a live check and no claim
is an environment claim.

### 10. Claims

Each line takes the shape of Parts. A claim with a live result takes its derived verdict,
`contested` when the late review overturned it, or `not verified, not reproduced`, reason
`live result not challenged`, when the late review gave no line.

`claims-verdicts.md`, beside this report, carries these verdicts back to the build
session, where `/audit:handoff --verdicts` applies the ones whose file hash and claim
text still match.

### 11. Coverage

A run record.

- Handoffs: each handoff claims file, its path, its hash, and whether
  `handoff.sh check` validated it.
- Work items: the `work-items.sh check` result for `work-items.jsonl`: `work-items: ok`;
  or the error lines and that the file is not ready for an adapter; or that it was not
  validated, and why.
- Stages: each stage 1 to 7 as `complete`, `not applicable`, `failed`, `swapped` or
  `not run: budget expired`, with the reason and the read-only checks it accepted. Then
  the stage 8 line, written as it stands, because the report is hashed before stage 8's
  check runs: ``Stage 8: its read-only check runs after this report is hashed; its result is in `baseline/8-check.md`.``
- Plugin version: when a `--live` resume went on with a recorded `plugin_version` other
  than the current one, the recorded and the current plugin version.
- Swaps: every swap, with stage, role, scope, the requested model it left, the model it
  went to (`none` where no model was named), which the ladder requested or, for a host
  fallback, the host named, and the reason.
- Failed scopes, scopes not run because the budget expired, and the files, rules or
  questions they left unreviewed, with the last byte offset of a digest that ended
  `status: failed at byte <offset>`.
- Each `decision` or `scope` claim that is `not assessed` (the pass-one report has no
  entry for it), and each entry `not challenged` because pass two wrote no line for it.
  Neither fails a scope or changes a count.
- Brief errata: each line of the stage 5 entry's `brief_errata`, as the adversaries
  wrote it.
- Refused calls: the number of calls on the refused lines of every agent output file, a
  top-up's included (`common.md`, "Output contract"), then each distinct call with the
  agents it was refused to; or `none refused`. An output with no refused line is named.
- Outward trace, from the pass files and stage entries, so it shows even when pass two
  failed or never ran: each scope whose trace is `not assessed`; each `not traced:`
  symbol; each entry with result `incomplete`; each entry cut to `(<k> of <n> checked)`,
  a cut decision list included, with its `not listed:` locations; each `outward trace:`
  line of a pass-two `## Coverage gaps`; and the number of trace entries
  `not challenged`. A symbol shows once. None fails a scope or changes a count.
- Each bundle whose base refresh the user declined (the brief's `base: local ref,
  refresh declined`): its base commit list and overlap set are as of that ref.
- Each `head: working-tree` bundle: the loose objects `working-tree.sh build` wrote to
  the object store (an allowed write); that the head commit has no ref and `git gc` may
  prune it; the files untracked and the paths flagged at audit time, each flagged path
  held at its index version, so its local content is not in the head and a change to it
  during the run may escape the read-only check.
- Each bundle with `test_command`: whether the changed test files ran with the change
  reverted, or none were found to run; the setup exit status per copy when `test_setup`
  is set; the verdict counts; every `not run` with its reason; the changed paths outside
  `test_paths`, whose tests were not measured; and that the bundle's own commands ran
  with the user's environment and credentials, in copies under `<run dir>/tmp/revert-work/` that
  were removed, and may have written outside the audited repositories
  (an allowed write).
- Stage 6: whether the mandatory ids went out in batches (`batched`), each sentinel
  acknowledgment that failed (`sentinels`), every mandatory id left without a position
  (`missing_positions`) or, when that key is `null`, that the mandatory set was never
  built, so which ids lack a position is unknown, each batch relaunched, with its model,
  or failed, and, when no model was named for it, that the second opinion was not on
  another model.
- Corpus files stage 2 split by byte range: source, path, size, each range, and the
  chunk id (`digest-N`) that covered it, with that chunk's status.
- Unanswered questions, and questions marked "not run".
- Map corrections not applied, from `ledger/5.md`.
- At low tier, that one auditor covered the ticket, the tests and work-item hygiene; and
  any other departure from the stage plan.
- Read-only check: each `baseline/<stage>-check.md` result for stages 1 to 7, and every
  ignored file accepted, with the run that wrote it. What the check does not detect: an ignored file
  replaced at the same size with a restored modification time; changes inside `.git/`
  other than refs, stashes and config; a nested repository's changes other than its
  HEAD, stashes or config; changes inside a repository that sits in an ignored
  directory, such as a linked worktree, other than a top-level entry added or removed;
  and changes outside the audited repositories. When a check file carries
  `note mtime precision: seconds`, the ignored-file comparison used whole seconds, so a
  same-size rewrite within one second went unseen. A user's own edit to an audited
  repository during the run would also have tripped the check.
- Forge: the bundles not queried, each ticket whose body was not read, and each export's "not in export" keys.
- Test injection: the manifest's `_test` key, when present.

### 12. Usage

A run record, per stage, from `usage.md` and the stage entries: the agents run, each
with its requested model, or `none` (the report says "requested", never "used"), wall-clock time,
and tokens, "not reported" for every agent, since the host reports none. The stage 6 agents are listed like any other. Each stage names its swaps: role,
scope, the requested model before, the model after, and the reason. Any sum is labeled "sum of
reported numbers, not exact".
