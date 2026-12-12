---
name: run
description: "Start a read-only, adversarial audit of a finished bundle of pull requests and tickets, from a manifest file or inputs given in words, ending in a report. /audit:run also answers to the prose request \"reimagine audit ...\"."
---

You forward this request to the audit skill. Take the steps below in order, and write no file in steps 1 to 3.

1. Read the words the user typed after the skill's name. They are part of the request wherever the host puts them, a line after this text that starts `ARGUMENTS:` included.

   - Split the words into tokens at spaces. Text the user put in quotes stays one token,
     without its quote marks.
   - This command takes no flags. When any token starts with `--`, reject with
     `audit: no flags; say it in words (effort high, budget 30 minutes, adversary on <model>)`.
   - The manifest is the first token that ends in `.json` and has no scheme prefix. With no such
     token, the manifest is `none`.
   - A scheme prefix is a name of two or more characters and a `:` at the start of the token.
     Examples: `file:` and `github:`.
   - A single letter followed by `:/` or `:\`, such as `C:/`, is a drive letter, so that token
     is a path.
   - Every other token is an input or prose. Keep it verbatim, in the order typed. Examples: a pull request number or URL, `in <path>`, ticket ids, `file:<path>` exports, or the words
     for tier, budget and model overrides. The skill tells inputs from prose.
   - There must be a manifest or at least one other token.

2. Validate cheaply. Relative paths in the request are relative to the session's directory.
   Those inside the manifest are relative to the manifest's directory.
   - The manifest, when given, exists and parses as a JSON object. Check it with the read tool.
   - Every repository path the manifest names, in `bundles[].repo`, `references[].path`,
     `sources_of_truth[].path` and `groups[].repo`, passes `git -C "<path>" rev-parse --git-dir`.
   - Every `file:<path>` input names an existing file. Check it with the read tool.

   When a rule of step 1 or step 2 fails, reject with one short line `audit: <reason>` that
   names the token or path. An example is `audit: not a git repository: <path>`. Then run
   nothing else and do not load the skill. The skill validates the manifest in full.

3. Build the block below. `request` holds the words as typed, on one line. List every token
   but the manifest as `- <token>`, or write `inputs: none`. Every other key keeps the value shown.

```
command: run
request: <the words as typed, on one line>
manifest: <path> | none
inputs:
- <token>
run-id: none
items: none
per-item: false
from: none
live: none
out: none
verdicts: none
memory: none
```

   Show the user a short plain-words summary of the manifest and the inputs, not the block.

4. `<skill>` is the absolute path, with no `..`, of the folder `audit` in the parent of this skill's own folder. The host names this skill's folder in the block that starts `Base directory for this skill:`. Read `<skill>/SKILL.md` with the read tool.
   Follow it with the key block as its request. After a compaction, do not take these steps again.
   Read `<skill>/SKILL.md` again and follow its Compaction recovery section.
   Do not read the request into bundles, plan the audit or act on it yourself.
