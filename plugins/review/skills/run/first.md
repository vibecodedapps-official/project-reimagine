# A first review

Take `<record>`, `<round>`, `<worktree>` and `git <c>` from `SKILL.md`, Record and workspace. The round is `round-1`. Set up the workspace there first.

## The change

With the merge-base the workspace's setup found, write `<round>/change.patch`, as `SKILL.md`, Record and workspace, says a file is written, from `git <c> diff --no-ext-diff --no-textconv <merge-base> <head sha>`, so no driver a head's attributes name runs.

Save the title and body the resolve read or the export gave as `<round>/description.md`. For a pair, each target has its own patch, description and reading.

## The first reading

When the request names a gate record or an audit report that covers this head, it is the first reading and no review runs.

A gate record covers this head by the `reviewed` sha of the last pass in its `passes.json`, that pass being `complete`. Use findings in `findings.json` whose state is not `fixed`, since a fixed one is of an earlier head. An audit report covers this head by the head sha of the entry of its `bundles:` line that names this repository. Where several name it, use the one holding this head.

A report for another head is refused with both shas, a gate record whose last pass is not `complete` with that pass's status, and the run stops for that target, saying that a request without the report takes a reviewing agent.

Otherwise a reviewing agent of this session makes the first reading. Start no child session.

Launch one agent, once, with the tool the host gives for launching one. Launch it as the general-purpose agent, which is given the instruction files.

Set the launch's model only where an instruction file names one for reviews. Set its reasoning effort only where the request names a level, and set it to that word.

A launch the host refuses for the model or the effort it names is made once more without that field, and `reading.md` records the refusal beside what the second launch asked for. `reading.md` records the model and the effort the launch asked for, or that it asked for none.

Its brief names the absolute paths of `change.patch` and of the worktree, the merge-base, the conventions, and the rules of `SKILL.md`, Record and workspace, for a brief. It asks for a review of the whole change, read in the worktree at the head, for correctness bugs, for tests of the change that would pass with the change they guard undone, assert what cannot fail or leave a new branch untested, and for breaks of the conventions the brief carries, the reply ending in a fenced json array of objects with `file`, `line`, `summary` and `failure_scenario`, with repository-relative paths, and `[]` when there are none, and naming above the fence every read or call it was refused.

Save the reply as `<round>/first-reading.md`. In a background call, the reply is the report given when the call ends, not the launch line given at once.

## After the reading

Run the checks of `SKILL.md`, Checks before any draft, on every lead and on the change. Record each in `notes.md` with its disposition. Write and show the drafts as `SKILL.md`, Drafts, has them.

The run ends as `SKILL.md`, The end of a run, says, and its last message says that "reimagine review <target as asked>, post" posts the drafts. Return to `SKILL.md` for that end.
