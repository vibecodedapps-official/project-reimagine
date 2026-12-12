# Step 1: A pass

`<record>` is the record directory, `<merge-base>` the full sha in `passes.json` and `<n>` the pass number. Nothing is edited while a review runs.

## The pass entry

Number the pass one more than the highest `n` in `passes[]`, counted across runs. Use `xhigh` for pass 1. Otherwise use the level Step 3 or Resume gave. Before the first review starts, append the entry to `passes[]`:

```
{"n": <n>, "run": <run>, "level": "<level>", "status": "running", "started": "<utc>", "ended": null, "reviewed": "<sha>", "reviews": [], "findings": {}, "changes": [], "files": [], "commit": null, "head": null, "checks": [], "next": null}
```

`reviewed` is the output of `git rev-parse HEAD`. For the first pass of a sequence, pass 1 or the pass after a `new-sequence`, the same write sets the record's `merge_base` to the one preflight found. A pass that Resume repeats keeps its `n` and the entry Resume rewrote.

## Size and split

Run `node "<scripts>/numstat.mjs" <root> <merge-base> <split>`, `<split>` being the configuration's `split`. It runs `git diff --numstat -z --no-renames <merge-base>...HEAD` in the root and hands the output to `split.mjs`; what that prints, `numstat.mjs` prints and exits as it does: `{"lines": <n>, "groups": [{"slug", "paths", "files", "lines"}]}`, the reviews of the pass in byte order of slug. A non-zero exit ends the run `blocked` with the script's stderr line.

- The one group `all` has no paths: one review of `<merge-base>...HEAD`, saved as `review-<n>.md`.
- Any other group is one review of `<merge-base>...HEAD` followed by its `paths` as printed, saved as `review-<n>-<slug>.md`.

In the first pass of a run, print one line before the reviews start: the changed lines, the number of groups, the minutes a pass needs (`steps/3-next.md`, Decide) and how many such passes the minutes left in the run budget hold. When they hold one or none, say that the fixes of this pass may be pushed with no review after them, and that "budget <n> minutes" in the request raises it. Tell, do not ask.

## The reviews

Each review is one launch of the stand-in (The stand-in). Run at most `parallel` launches at once. Start the first ones, in byte order of slug, in one message. Start the next batch when that one has returned. Take the time (SKILL.md, The time) before and after each batch, for the Log. A launch that ends in a tool error is a failed review.

## The stand-in

1. Write `diff-<n>[-<slug>].patch` in the record with `git --literal-pathspecs diff --no-prefix <merge-base>...HEAD`, giving `--output=<the patch's absolute path>` after the range and, for a split pass, then `-- ` and the group's `paths`.
2. Launch an agent (SKILL.md, Roles), at `models.reviewer` where the key names one, with the level word as the launch's reasoning effort, in pass 1 as in every later pass. The request names the patch's absolute path, the merge-base, the checkout's absolute path, and the instruction files and conventions of SKILL.md, Approval scope, rule 1, tells the agent to edit nothing, run no git command that writes and start no background command, and asks for a review of the whole change for correctness bugs, the reply ending in a fenced json array of objects with `file`, `line`, `summary` and `failure_scenario`, with repository-relative paths, and `[]` when there are none. Launch them as The reviews says.
3. Save the reply as `review-<n>[-<slug>].md` with the file tool. Set `engine` to `stand-in` in `passes.json`, since a record the source's gate made may say `subprocess`.

## Findings

Run `node "<scripts>/findings.mjs" <n> <record>/findings.json <output>...` with every review output of the pass. It reads them all. On exit 0 it has written the ledger and prints a summary. Otherwise it writes nothing and prints one stderr line per bad output.

On exit 0, write one `reviews[]` entry per output from the summary:

```
{"slug": "<slug>", "target": "<the exact range typed>", "output": "<output>", "duration_ms": <n>, "total_cost_usd": <n>, "denials": <n>, "denied": [<call>...], "models": [<model>...], "notes": "<notes.text>"}
```

`denied` lists each call the review was refused, and `notes` is what the reviewer wrote around its fence. For a reply the three numbers and `denied` are `null` and `models` is the one model the launch named, as a list of one, or `null` when it named none.

A failed review is a non-zero exit of `findings.mjs` or a launch that ended in a tool error. Write the pass `"status": "failed"` with its `ended`, one `reviews[]` entry per output with `null` numbers, and `next` left `null`. Keep the stderr lines for the report. End the run `unconverged`. Never write a finding list of your own.

A `findings: warning:` line naming an `element` reports one dropped as no finding. Any other warning names an entry that an earlier triage matched without writing its `match`. Before this triage, add the `match` to that entry in `findings.json`. The earlier id is the one that pass's `findings` in `passes.json` keys the finding under, else the one its reason names. Key the finding under that id in the earlier pass. With neither, leave the entry. Either way, name it in the report's Log.

## Triage

Before any fix, sort every finding of the pass into one bucket with a one-line reason. Read each against the code it cites. Finding issues is a judgment, not a count.

- `fix`: a correctness finding inside the change, or a regression.
- `defer`: reuse, simplification, efficiency, or an issue the change did not introduce.
- `reject`: a false positive, or a finding that rests on an instruction file the host does not load for the session, which the reason names.

1. A finding the script printed with a bucket keeps it and its reason. A regression arrives as `fix`, a carried rejection as `reject`, a returning deferral as `defer`. Sort the rest.
2. A finding the script marked `new` may be a defect an earlier review worded differently. The summary prints its `candidates`. They are earlier entries of the same file that no review of this pass reported, nearest line first. Entries of other files that share an identifier with it follow. When the finding is the same defect as a candidate, give it what the script gives a returning entry of the candidate's state. A fixed candidate gets `fix` and `regressed`, a rejected or carried one `reject` and `carried`, a deferred one `defer` and `deferred`. A match to a regressed entry gives no bucket. Sort it with the rest, its state staying `regressed`.
3. Write each ledger entry's bucket and reason in its `passes.<n>`. Set its state: `open` for `fix`, with a regression staying `regressed`, `deferred` for `defer`, `rejected` for `reject`. A matched finding's `match`, `{"of": "<earlier id>", "reason": "<why>"}`, goes in this same write, never a later one.
4. Write `findings` in the pass entry, `{"<id>": {"bucket": "<bucket>", "reason": "<reason>", "file": "<the summary's file>"}}` for every finding of the pass, a matched one under the earlier id, and write `findings.json`, both before the fix round. Then run `node "<scripts>/findings.mjs" --check <n> <record>/findings.json`, and repair each entry a `findings: warning:` line names, as above.

With more than 30 findings to sort, readers do the reading: read-only agents (SKILL.md, Roles), at `models.reader` where the key names one, one per batch of at most 40 findings, the launches in batches within the number the host allows at a time, each batch one message, each reader named in the Log. A reader gets its findings with file, line, summary and failure scenario, each `new` finding's `candidates`, the merge-base, the checkout path, and the instruction files and conventions of SKILL.md, Approval scope, rule 1, and is told to edit nothing, run no git command that writes and start no background command. Per finding it returns:

- the id.
- `same as`: the id of the one candidate that is the same defect, or `none`.
- `holds`: `yes`, `no` or `unsure`.
- the kind: correctness, reuse, simplification, efficiency, style or other.
- `pre-existing`: `yes`, `no` or `unsure`, read from the file at the merge-base.
- a recorded decision or rule the finding conflicts with, or an instruction file it rests on that the brief does not name, or `none`.
- one line of evidence with its file and line.

A reader never returns a bucket. You sort from the replies. Take a `same as` as given when its candidate is rejected, carried or deferred. Otherwise check it against the code. Read the cited code yourself for every finding you put in `fix` and for every `unsure`. Retry a failed reader call once. Then read that batch yourself.

In "no fixes" mode, or with an empty `fix` bucket, the run goes to `steps/3-next.md`. Otherwise it goes to `steps/2-fix.md`.
