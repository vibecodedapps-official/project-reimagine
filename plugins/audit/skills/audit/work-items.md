# Work-items format

`work-items.jsonl` is the audit's plan for changes to tickets and pull requests. Stage 8 writes it into the run directory. It is a plan, never an action. The audit applies none of it, and neither does `/audit:act`. A person, or a forge adapter, applies it. A ticket
that does not exist yet is named by a placeholder, so a later operation can refer to it.

This file is the single home of the format. `stages/8-report.md` and
`<scripts>/work-items.sh` follow it.

## Layout

Write one JSON object per line. A blank line is an error. The ids run
`W1`, `W2`, ... in line order, with no gap. Every object has:

| Key | Value |
|---|---|
| `run` | the run id, as in the report's heading `# audit report: <run-id>` |
| `id` | `W<n>`, `<n>` the line's position |
| `op` | one of the operations below |
| `target` | the forge id a person or adapter acts on (see "Targets and placeholders") |
| `items` | a non-empty array of report item ids (`C<n>`), claim references (`claim <n>`), or ids of other operations (`W<n>`, see "Supporting operations") |
| `reason` | why, in one or two sentences |

`target_url` is optional, a string holding the forge URL when one is known (`url` from
the forge data or the export). The file carries no report revision, because it is validated
before the report is hashed. A resume that writes a new report supersedes the file
with it.

## Operations

| `op` | Fields | `target` |
|---|---|---|
| `create` | `key`, `type`, `title`, `description`, optional `fields` (object), optional `links` (array of `{ "type", "to" }`) | `$new:<key>`, its own key |
| `set_field` | `field`, `value` | forge id or `$new:<key>` |
| `set_state` | `value` | forge id or `$new:<key>` |
| `set_fields` | `fields`, a non-empty object with no null value | forge id or `$new:<key>` |
| `add_link` | `link_type`, `to` (forge id or `$new:<key>`) | forge id or `$new:<key>` |
| `remove_link` | `link_type`, `to` (forge id) | forge id |
| `add_comment` | `text`, optional `mentions` | forge id or `$new:<key>`, ticket or pull request |
| `update_comment` | `comment_id`, `text`, optional `mentions` | forge id, ticket or pull request |
| `set_description` | `text`, optional `mentions` | forge id or `$new:<key>` |
| `set_acceptance_criteria` | `text`, optional `mentions` | forge id or `$new:<key>` |
| `set_pr_description` | `text`, optional `mentions` | pull request forge id |

String fields are non-empty strings. `set_field`'s `value` is any JSON value but null,
so a number or a list can be set. The keys of `fields`, and `set_field`'s `field`, are
the forge's own field names as the forge or its export writes them. The adapter maps
them to its API, including fields that differ by work item type. `set_fields` sets
several fields in one operation by the same names. An operation takes no key beyond the
common keys and its own fields.

`text` on `set_description`, `set_pr_description`, `set_acceptance_criteria`,
`add_comment` and `update_comment` is the complete content the forge should hold after
the operation, drafted by stage 8 from the report and written for its reader as
`SKILL.md`, What leaves the run, says, with the permitted `{mention:<key>}`
placeholders and no forge markup. It holds no `C<n>`, `claim <n>` or `W<n>`. The ids
stay in `items` and `reason`. An instruction to compose the text
at apply time ("replace this with the recorded decision") does not meet this contract.
Nothing renders it.

`set_description` and `set_acceptance_criteria` each replace one field whole.

Where the forge can keep a ticket's acceptance criteria in a field of their own, a change to them is `set_acceptance_criteria` with the criteria alone as its `text`, also where the read gave the criteria inside the description and under no key of their own, as an export with no `acceptance_criteria` does.
A `set_description` there would replace the whole
description with the read's text and leave the criteria as they were. In an operation drafted from such a read, of either kind, the `reason`
says the read gave the criteria inside the description. This lets whoever applies it check which field holds them.

On a forge whose tickets have no such field, as GitHub, a criteria change is a `set_description` of
the whole description. Elsewhere, draft `set_description` only for a change to the
description itself.

One case overrides the rules above, on every forge. It is a change that only adds text to a ticket's description or criteria, where that field holds formatted text. Draft `add_comment`, whose `text` gives the added sentence and says the field is left as it is. Where the read does not show whether the field holds formatting, take it as formatted. A pull request description is no such field, so an addition to it stays a `set_pr_description`.

## Mentions

`mentions` is optional on each operation with `text`. It is an array of
`{ "name", "placeholder" }`, both non-empty strings, with no other key. A placeholder is
`{mention:<key>}`, where `<key>` is letters, digits, `.`, `_` or `-`. Placeholders are
unique in the operation, and each appears in `text`. Every `{mention:...}` in `text` has
an entry. The adapter renders each in the forge's own markup, so `text` holds none.

## Supporting operations

`items` may name a `W<n>`, for an operation that exists only because another needs it,
such as a field the forge requires before a state change. The reference may point
forward: the supporting operation comes first. An operation never names itself. Every
operation reaches a `C<n>` or a `claim <n>`, directly or through the `W<n>` it names.
A cycle of operations with no report item or claim is therefore an error.

## Targets and placeholders

- A forge id is `owner/repo#n` for GitHub, or the export's `id` for an exported ticket
  or pull request.
- `$new:<key>` is a placeholder for the ticket a `create` makes. `create` keys are
  unique, and a `create` line's `target` is `$new:<its key>`.
- Every other `$new:<key>`, in `target`, `to` or `links[].to`, names a `create` on a
  line above it. A placeholder never refers forward.
- `set_pr_description`, `update_comment` and `remove_link` (its `target` and `to`) take
  forge ids, never placeholders.
- Text in `title`, `description`, `text`, `value` and `reason` names no model, agent or
  tool (`common.md`, "Hard rules"). `title`, `description`, `text` and `value` are what
  the forge holds and follow `SKILL.md`, What leaves the run. `reason` is the run's
  record and may name ids.

## Validator

```
sh "<scripts>/forms.sh" run print work-items check "<file>" "<report body>" "<claims.md>"
```

The report body is the report without its revision line, as stage 8 holds it in
`report.body.tmp` before hashing. With `jq`, the script reads every line first, then
checks the layout, the operations' fields, and the placeholder and mentions rules above;
that `run` names the body's heading; that each `C<n>` in `items` is an item heading
`#### C<n>: ` of the body, each `claim <n>` a numbered claim line of `claims.md`, one
starting `<n>. [claim:`, and each `W<n>` another operation; and that every operation
reaches a `C<n>` or a claim.

- It prints `work-items: ok` and exits 0.
- It exits 1 and prints one line per error, `work-items <file>:<line>: <message>`. A body without the heading gives the
  one line `work-items <body>:<line>: no '# audit report: <run-id>' heading` and exit 1.
- A usage error or an unreadable file exits 2, and so does a missing `jq`, which also prints `work-items: jq not found` on stderr.

## What stage 8 does with the result

Stage 8 runs the validator on `report.body.tmp`, before the report is hashed, and puts
the result in the report's Coverage section:

- exit 0: Coverage says `work-items: ok`.
- exit 1: it keeps the file, lists the error lines in Coverage, and marks the file not
  ready for an adapter. It does not change the report to fit the file.
- exit 2: it keeps the file and says in Coverage that it did not validate the file, with the script's
  message.

`/audit:act` applies none of these operations. They are drafts, like the report's
work-item fixes.
