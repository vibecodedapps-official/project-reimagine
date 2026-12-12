# Stage 3: domain map

Stage 3 applies when `audit-brief.md` classes a source of truth as a code base. It starts as soon as stage 1 completes, together with stages 2 and 4.

- Inputs: `audit-brief.md`, `common.md`, `claims.md`, `groups.md`, the `forge/<bundle>/` files, and each code base at its pinned sha.
- Outputs: one `domain/<source>-questions.md` and one `domain/<source>-map.md` per code base, and `baseline/3-check.md`.
- Agents: one `audit:mapper` per code base.

A map is a pointer for the auditors. They cite the source at its sha, never the map.

## Steps

1. **Applicability.** When the brief lists no code base, write the stage 3 entry with
   status `not_applicable`, no outputs and no agents. Stop.
2. **Entry.** Write the stage 3 entry as `running` (SKILL.md, State files). Its inputs are the
   `git -C "<run dir>" hash-object --no-filters "<run dir>/<file>"` hashes of `audit-brief.md`, `common.md`, `claims.md`,
   `groups.md` and every `forge/<bundle>/` file. They also include the pinned sha of each code base and
   `plugin_version`.
3. **Questions.** Make `domain/` in the run directory with
   `sh "<scripts>/forms.sh" mkdirs "<run dir>/domain"`. For each code base `<source>`, write `domain/<source>-questions.md`, one
   block per ticket. Each question asks how `<source>` handles something the ticket
   changes: one question per behavior, rule, input, output or edge case that the ticket
   text, its acceptance criteria, or a `claim` line of `claims.md` tagged with the ticket
   says the change adds, alters or removes. When the source is the system the change ports
   or replaces, write parity questions: does the change do what the source does, case by case.
   Number them `<ticket>-M<n>`. Give each the id of the group in `groups.md` whose files it
   concerns and the claim numbers it covers. List a ticket with no question for this source
   with `none`.
4. **Launch.** Queue one `audit:mapper` per code base (SKILL.md, Queue and Agent launch rules).
   Maps follow the digests and come before pass one. A `_test` `hold` that
   names stage 3 holds them, as `fault-injection.md` says. The scope id is `<source>`.
   The prompt names, by absolute path, `audit-brief.md` and `common.md`. It also names, by absolute path, the
   scope file `domain/<source>-questions.md`, the output file `domain/<source>-map.md`, the scripts folder `<scripts>` and the
   scratch folder `tmp/agents/domain-<source>/`. It gives the source's read path and sha from
   the brief, and those of every other code base. The agent definition holds the duties.
5. **On each completion.** Apply `_test` `fail` for role `mapper` at scope `<source>` or
   `any`. Read the output. On a failure, follow the ladder (SKILL.md, Roles). Record each
   agent in the entry. On success:
   1. When `_test` `plant_map_error` names this source, plant the error as
      `fault-injection.md` says. Do this before hashing.
   2. Run `git -C "<run dir>" hash-object --no-filters "<run dir>/domain/<source>-map.md"` and record the hash in the
      entry's `output_hashes` map. The barrier of stage 4 compares these final map hashes
      with each pass-one report's `consumed:` list.
6. **End.** When every code base is complete or failed:
   1. Run the read-only check (SKILL.md, Read-only check) and write
      `baseline/3-check.md`.
   2. Write the stage 3 entry last. Set status `complete` when every map completed, else
      `failed` with the failed sources in a `failed_scopes` list. List as outputs every question
      file, every completed map and `baseline/3-check.md`. Add `output_hashes`, and add
      `test_planted` when it is set.
   3. Print the stage boundary line (SKILL.md, Stage order and control flow). With
      `_test` `expire_budget_after_stage: 3`, the budget expires now.

A failed stage 3 counts as satisfied for the barrier, so the run goes on.
The questions never answered are coverage loss and the run ends `partial`. The stage 3 map and its hash
stay fixed. A correction from pass two goes to `domain/<source>-map.r2.md`
(`"<skill>/stages/5-pass-two.md"`). Next, go to the barrier step of
`"<skill>/stages/4-pass-one.md"` for every scope whose pass-one
report is already complete.
