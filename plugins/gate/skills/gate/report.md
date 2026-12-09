# The report

Fill every section from `passes.json`, `findings.json` and the saved reviews, never from memory. A run's passes are those whose `run` is its number, or, after Resume's `end`, those of the last pass's run. Every section is present, and an empty one says `none`.

With a record, write the report to `report.md` in it, as `record.md`, Write discipline, says. With no record, the report names the preflight item that failed and its fix, or each target that did not resolve and why. A headless caller sees only the last message, so the header alone must let a reader find the record.

The report may name models, agents and tools: it stays in the record.

## Template

```
# gate report

- Run number: <n>
- Branch: <branch>
- Record: <absolute path of the record directory | none written>
- Terminal state: <pass | pass-with-deferred | unconverged | blocked | stopped>
- Base: <remote>/<branch>
- Merge-base: <sha | none>
- Targets: <github:<owner>/<repo>#<n> (<link>) | the branch <name>>
- Run budget: <minutes> (<request | .reimagine.json | session instruction | default>); elapsed <minutes>
- Passes: <n> at <level> (<rule>), ... | none
- Engine: stand-in
- Audit: /audit:run "<absolute path of the manifest>" (the command needs the audit plugin) | not suggested (<reason>)

## Findings

## Checks

## Commits and pushes

## Open findings

## Blocked or stopped

## Log
```

## Header

- Merge-base is `none` when the run ended before preflight found it.
- Run budget gives the minutes and their source as the reading block did. Elapsed is from the run's `started` to its `ended`, with the waits for an answer left out.
- Passes gives each pass of the run in order. The rule is the `rule` of the pass's own `next`, with `, capped <cap>` after it when the `next` is capped. A pass with no `next` shows its `status` instead.
- Engine is `stand-in`, the port's one reviewer.
- Audit names the manifest Step 4 wrote or updated after `pass` or `pass-with-deferred`, adding `; names no ticket: add "tickets <id>, <id>" after the path` when minimal, and otherwise reads `not suggested (<state>)`.

## Sections

Findings. Per pass of the run, each finding by bucket with its file, summary and triage reason.

- One defect is one finding that lists every location its reviews gave for it, whether in a finding's text, its `also`, or as findings whose summaries match apart from the file; never a sample or a word such as "several". Open findings are grouped the same way. A location whose bucket or state differs from the others' is given with its own, and a location of a fixed finding in a file the fix round did not change is marked `not changed`.

- A fixed finding is marked `fixed`. When the last pass's `next` has the rule `fix-of-fix`, its fixed findings are marked `fixed, no review after`, and one line names the checks that passed on them.
- A finding carried, regressed or matched to an earlier one says so, with the match's reason.
- In "no fixes", the fix bucket is headed as what a fix run would do.
- A failed review is named with its saved result file.
- When the run pushed a kept commit, the `kept` of its entry in `runs`, the findings of the pass that made it are listed under a heading that names that pass and the commit, as fixed by it. A finding that a pass of this run also fixed is listed once, under this run's pass.

Checks. The source of the checks: the request, the manifest bundle or `.reimagine.json`. Each check run, with its command and result, and its `baseline` result. Each check not run, with its exact command and the reason; `denied` only for a refused permission. With no source, that no check ran.

Commits and pushes. Each commit of the run with its full sha and subject, and whether it was pushed or is kept local only, from `git ls-remote <r> refs/heads/<branch>` and the record; a kept commit this run pushed, with the pass that made it. After `blocked`, every pushed commit and every commit kept local, an earlier run's included. When the run pushed to a branch that has an open pull request, one line says that the description was written before these commits and what to bring up to date in it: what changed and the checks run.

Open findings. For `unconverged`, each open finding by file and summary (`steps/3-next.md`, Decide), and the cap or failure that ended the run, by name. A `budget` cap is named as the next pass the run budget could not hold.

Blocked or stopped. What is blocked, or the question with both positions; where the work is: the branch, the pull request link, the head and the paths left as they are; what would unblock it; and the exact commands in order, ending with the request that runs the gate again, such as `/gate PR <n>`. A budget that ran out is given with its value. A check still failing after three fixes is named here and under Checks. When a fix round's edits stay in the tree, the commands give both ways to the clean tree the next run needs: keeping them, the check by hand, `git add -- ":(literal)<path>"` per path, the commit and the push; or dropping them, `git checkout -- ":(literal)<path>"` per tracked path and deleting each new file, and the pass repeats from its saved reviews. A kept commit, or a `.reimagine.json` committed and pushed to raise `gate.timeouts.check` after a check past its budget, starts a new sequence.

Log. Each review with its slug, the model the launch named, that it was launched without its level where it was, and the times around its batch, and its notes as the reviewer wrote them; each launch made again without a field; each repair of a `match`; each dropped element; each reader call with its batch's size, whether it was retried and the times around it; each implementer call with its group's files, the tests it added, none shown to fail, and the times around it; each call that ran past its budget; and the elapsed time against the run budget.

Return to `steps/4-publish.md`.
