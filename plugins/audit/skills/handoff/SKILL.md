---
name: handoff
description: "Write a typed handoff from a build session, for an audit to read as claims, optionally applying a claims verdicts file and listing memory files to reconcile."
---

You forward this request to the audit skill. Take the steps below in order, and write no file in steps 1 to 3. The skill writes the handoff.

1. Read the words the user typed after the skill's name. They are part of the request wherever the host puts them, a line after this text that starts `ARGUMENTS:` included.

   - Split the words into tokens at spaces. Text the user put in quotes stays one token,
     without its quote marks.
   - Every token is a flag or a flag's value. The flags are `--out`, `--verdicts` and
     `--memory`. Each appears at most once and takes one value: the next token, which does
     not start with `--`. Reject any other flag or token, a repeated flag and a missing value.
   - `--out` is the path the handoff is written to. Without it, out is `none`, and the skill
     picks the path.
   - `--verdicts` is the path of a claims verdicts file. Without it, verdicts is `none`.
   - `--memory` is the directory of the build session's memory files. It needs `--verdicts`:
     without that flag, reject with `audit: --memory needs --verdicts`. Without `--memory`,
     memory is `none`.

2. Validate cheaply with the read tool. Relative paths are relative to the session's directory.
   - The `--out` path does not exist yet, as a file or a directory, so no handoff is ever
     overwritten.
   - The `--verdicts` file exists.
   - The `--memory` path exists and is a directory.

   When a rule of step 1 or step 2 fails, reject with one short line `audit: <reason>` that
   names the token or path. Examples are `audit: --out already exists: <path>` and
   `audit: --verdicts file not found: <path>`. Then run nothing else and do not load the skill.
   Check nothing more here: the skill checks where the handoff may go and what the verdicts say.

3. Build the block below. Every key not named here keeps the value shown.

```
command: handoff
request: none
manifest: none
inputs: none
run-id: none
items: none
per-item: false
from: none
live: none
out: none | <path>
verdicts: none | <file>
memory: none | <dir>
```

   Show the user a short plain-words summary, not the block. Give the output path, the
   verdicts file and the memory directory, each only when given.

4. `<skill>` is the absolute path, with no `..`, of the folder `audit` in the parent of this skill's own folder. The host names this skill's folder in the block that starts `Base directory for this skill:`. Read `<skill>/SKILL.md` with the read tool.
   Follow it with the key block as its request. After a compaction, do not take these steps again.
   Read `<skill>/SKILL.md` again and follow its Compaction recovery section.
   Do not gather the record or write the handoff before the skill says how.
