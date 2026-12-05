# Risk floor, level cap, effort hint

Read this file at Step 1.6, and read it again whenever you judge the risk floor (Step 2, Step 4.5), before the Step 5 pass and before every CI repair, to set the level.

## Risk floor

A change is floored when it adds, alters or removes any of these, directly or through shared code or configuration:

1. an authentication or authorization check
2. a permission rule
3. a schema or a migration
4. a row-level security policy
5. a data access path
6. the signature or behavior of a public API

Check the shared code and configuration the change touches, not only the files it names. A helper, a middleware, a base class or a config key that one of the six depends on counts.

For a schema, migration or data access change, check that every read-only companion of it, such as a listing kept as its rollback record, reads the same rows the write touches.

At each judgment of the floor on the plan or on a diff, on a run that is not floored too, look for something the change creates in order to remove it later, such as a table kept as a rollback record, a flag, or an alias kept for a transition. Log each one found in `run.md` with what allows its removal and the release the removal must come after, as far as the plan or the diff says. Each is an open item, settled when `tickets.md` is read. It adds no trigger.

An incidental edit does not trigger the floor. Examples: a typo in a migrations README, a comment in an auth module, a rename with no signature change.

Judge the floor on the plan (Step 2) and again on the actual diff after Step 4 (Step 4.5). Judge the diff itself, not the plan's promise. The floor never falls: once a judgment finds a trigger, the run stays floored for every later step, even when a later edit removes the change that triggered it.

A floored run passes effort at least `high` to every reviewer, and uses at least `high` as the final reviewer's effort, whatever the effort hint says (Step 5 level, below).

The report names the trigger. When an edit touched a sensitive area and did not trigger the floor, the report says why (for example, "a comment edit in the auth module").

## Step 5 level

The final reviewer's effort at Step 5 is its reasoning effort. The effort in force sets it:

| Effort in force | `effort` for launches | final reviewer's effort |
|---|---|---|
| no effort word | none | `high` |
| `low` | `low` | `low` |
| `medium` | `medium` | `medium` |
| `high` | `high` | `high` |
| `xhigh` | `xhigh` | `xhigh` |
| `max` | `max` | `xhigh` |

The final reviewer's effort is never above `xhigh`: the word "max" gives `xhigh` to the final reviewer while other launches keep `max`. A floored run raises the reviewers' effort and the final reviewer's effort as Risk floor, above, says. The final reviewer of Step 5 takes the last column as its reasoning effort. Record the level in `run.md`.

## Effort hint

Effort words in the request set the effort (SKILL.md, Reading the request). The hint never lowers what Risk floor, above, raises: a floored run with "quick" passes `high` to its reviewers. A hint above `high` stands.

Record the hint, the floor and the effort in force in `inputs.md`, and name all three and the Step 5 level in the report.

Return to the step that sent you here.
