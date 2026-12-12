---
name: act
description: "Act on items of a finished audit report that the user names by id, such as C1 and C4: after approval and checks, the skill makes local commits for those fixes, one per item with --per-item."
---

You forward this request to the audit skill. Take the steps below in order, and write no file in steps 1 to 3.

1. Read the words the user typed after the skill's name. They are part of the request wherever the host puts them, a line after this text that starts `ARGUMENTS:` included.

   - Split the words into tokens at spaces.
   - A flag is a token that starts with `--`. The one flag is `--per-item`, which takes no value.
     Without it, per-item is `false`. Reject any other flag.
   - The first other token is the run id. It is made only of letters, digits, `.`, `_` and `-`.
     Reject any other character.
   - Every later token is an item id, `C` and a whole number from 1 up, such as `C3`. So is a comma list
     of item ids with no spaces, such as `C1,C4`. Keep a repeated id once, at its first place.
     Reject any other token.
   - There must be a run id and at least one item id.

2. Validate cheaply. Read `<data>/runs.json` with the read tool. It exists,
   parses as JSON and holds an entry whose `run_id` is the run id. `<data>` is the folder `project-reimagine/audit`. It is under the folder that the environment variable `COPILOT_HOME` names, where the session's shell has it. Otherwise it is under `.copilot` in the user's home folder.

   When a rule of step 1 or step 2 fails, reject with one short line `audit: <reason>` that
   names the token. Examples are `audit: not an item id: X4`, `audit: no item ids given` and
   `audit: run <run-id> not found in runs.json`. Then run nothing else and do not load the
   skill. Check nothing more here: the skill checks the report, its revision, the item ids and
   each repository's checkout.

3. Build the block below, with the item ids in the order typed. Every key not named in this
   step keeps the value shown.

```
command: act
request: none
manifest: none
inputs: none
run-id: <id>
items: <id>[, <id>...]
per-item: true | false
from: none
live: none
out: none
verdicts: none
memory: none
```

   Show the user a short plain-words summary, not the block. Give the run id, the item ids and
   one commit per item when `--per-item` is given.

4. `<skill>` is the absolute path, with no `..`, of the folder `audit` in the parent of this skill's own folder. The host names this skill's folder in the block that starts `Base directory for this skill:`. Read `<skill>/SKILL.md` with the read tool.
   Follow it with the key block as its request. After a compaction, do not take these steps again.
   Read `<skill>/SKILL.md` again and follow its Compaction recovery section.
   Approval, checks and commits happen in the skill, and only for the items listed. Do
   not act on any item yourself.
