---
name: rules
description: Adds, updates, adopts, declines or removes the house rules block in the user's Copilot instruction file, and shows each change before it is made.
argument-hint: "[--remove | --decline | --adopt | --options core,style]"
disable-model-invocation: true
---

# /rules

Manage the house rules block in the user's Copilot instruction file, `copilot-instructions.md`. Only the script writes that file. You never edit it or any settings file yourself. You run the script, show its output, and ask before each change.

The arguments are the words typed after the skill's name, wherever the host puts them, a line after this text that starts `ARGUMENTS:` included.

## Scripts

The session's shell has no plugin-root variable. Resolve the plugin's folder with no tool call, from the block the host gives when it loads this skill, which starts `Base directory for this skill:`: the plugin's folder is two levels above that directory, and the scripts are in its `scripts` folder, shown here as `<scripts>`. Every command that runs the script writes that absolute path, with the separators the session's shell takes, and the whole path of the script in double quotes.

## Accepted arguments

- Empty.
- `--remove`
- `--decline`
- `--adopt`
- `--options <list>`, where the list is comma-separated `core` and `style`.
- `--adopt` together with `--options <list>`, in either order.

Anything else: tell the user these are the accepted forms, and stop. Do not run anything.

Put no text from the user into a command except the options list, written with no spaces. In `apply` and `decline`, `<id>` is the twelve characters on the `plan:` line of the last output you showed that holds one, so the script acts on that plan and no other.

Run each command with the session's shell tool.

## Step 1: report

Run exactly one command, chosen by the arguments:

- `--remove`:
  `node "<scripts>/rules.mjs" remove`
- Empty or `--decline`:
  `node "<scripts>/rules.mjs" plan`
- `--adopt`, with `--options <list>` added when given:
  `node "<scripts>/rules.mjs" plan --adopt`
- `--options <list>` alone:
  `node "<scripts>/rules.mjs" plan --options <list>`

Show the output verbatim in a fenced code block.

If a command prints a line that starts with `rules:` and exits with an error, show it verbatim, do not retry, and go to step 3.

## Step 2: ask, then act

- If the output says `change: none`, say nothing will change, and go to step 3.
- If the argument is `--decline` and the output says `change: ready`, run `node "<scripts>/rules.mjs" decline <id>` without asking. The user already said so. Show the output verbatim, and go to step 3.
- Otherwise ask the user once whether to make this change. Recommend what the `recommend:` line says.
  - `apply` or `decline`: ask apply or decline.
  - `adopt`: offer three choices: adopt (recommended), apply anyway, or decline.
- On apply, or on apply anyway, run `node "<scripts>/rules.mjs" apply <id>`.
- On decline, run `node "<scripts>/rules.mjs" decline <id>`.
- On adopt, run `node "<scripts>/rules.mjs" plan --adopt`, adding `--options <list>` only when the arguments gave `--options <list>`, with the user's list written with no spaces. Show that output verbatim in a fenced code block. If it says `change: ready`, this is a different change, so ask once more, apply or decline, and run `apply` or `decline` as above. If it says `change: none`, say nothing will change.

Show the output of each `apply` and `decline` verbatim in a fenced code block.

## Step 3: always last

Unless the argument is `--remove`, if `rules-outbound.txt` is missing from the folder the environment variable `COPILOT_HOME` names in the shell that ran the script, else from `.copilot` in the home folder, ask once whether to create the outbound list, which the plugin's hook checks commits, pushes and forge posts against. It has no starter lines. On a yes, write each string the user names, one per line, with the session's file tool.

Say that `/rules --options core,style` adds the reply style to the block.

Say that the chat block for chat products is in `chat/instructions.md` of the plugin's folder, and give its absolute path.
