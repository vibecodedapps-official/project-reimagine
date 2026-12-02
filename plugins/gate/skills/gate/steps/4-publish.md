# Step 4: End the run

After `blocked` nothing more is pushed.

## The run entry

A run that ended before preflight made the record takes no time and writes nothing: no run entry, no manifest and no report file. It goes to The report. Its report is printed only, in one message with the reading block above it.

Otherwise take the time (SKILL.md, The time). Write this run's entry in `runs` with that time as `ended` and the terminal state as `state`, keeping every other key of the entry, `kept` among them.

## The manifest

The audit reads the verdict from a manifest. This run's value is:

```
{"verdict": "<state>", "passes": <n>, "record": "<absolute path of passes.json>"}
```

`passes` counts the passes of `passes.json` whose `run` is this run's number.

- From a manifest: set the value in that file's top-level `gate` object, under the bundle's `repo` path as the manifest gives it, adding the object when it is absent. Read the file again just before the write, and keep every other key as read.
- Without one: write a minimal manifest in the record, `audit-manifest.json`, or `audit-manifest-run<n>.json` from run 2 on:

  `{"bundles":[{"repo":"<absolute path>","pr":"github:<owner>/<repo>#<n>","tickets":[]}],"claims":[],"gate":{"<absolute path>": <value>}}`

  `repo` is the target's root. A branch target has `"branch":"<name>","base":"<base>"` in place of `"pr"`. `tickets` is empty.

Either file is written with the file tool. The report's Audit line names the manifest the run came from, else the one written here, and says the port's audit is not built yet.

## The report

Read `report.md` and write the report from the record to `<record>/report.md`. Then print its whole text, unchanged, as the last text of this target, with no summary, note or offer, since a headless caller sees only the last message. Where a recorded run is one step of a larger request, give the report's path instead, and the session's instructions end that reply.

With another target left in the reading block's order, read `steps/0-preflight.md` for it, without its section on instruction files and the permission statement, which ran once. Otherwise the run is over.
