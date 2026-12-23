# project-reimagine

<!-- Reader: a user of the port who installs, updates or uses its plugins. They come to choose and install a plugin, learn what it does and what has run, and find the document that holds the rest. Cap: at most 2,400 words, and no paragraph, list item or table row over 120. -->

**This repository is frozen.** It receives no further changes. Its plugins still install from here, at their last versions.

A port of [reimagine-engine](https://github.com/vibecodedapps-official/reimagine-engine), a suite of eight Claude Code plugins, to the Copilot harness, which runs agent sessions in the Agents window of Visual Studio Code, in GitHub Copilot CLI and in the GitHub Copilot app.

- `rules`: one block of house rules in your Copilot instruction file, which says when a session asks first, how it tests and when work is done, with the reply style as an option; an outbound check on commits, pushes and forge posts; and the skills `document`, `draft` and `handoff-prompt`.
- `loop`: plan, build, review and publish a bundle of tickets as one reviewed pull request per repository, resuming on the same branch when run again.
- `gate`: review passes over your own pull request, several, or a loop manifest, fixing what each pass finds and stopping at a verdict.
- `audit`: a read-only, adversarial audit of finished pull requests that stops at a report, with an act step that commits approved items.
- `reimagine`: one typed command, `/reimagine`, over the loop, the gate and the audit: it reads what the three recorded on this machine for a change, recommends the next stage, asks, and starts that one stage.
- `review`: a review of a pull request someone else wrote, ending in drafted comments for its author and a summary for the person who gates the merge, posted only on a later request, each post approved by name.

## Versions

| Plugin | Version | Source version |
| --- | --- | --- |
| `rules` | 0.4.2 | 0.3.2 |
| `loop` | 0.2.7 | 0.3.2 |
| `gate` | 0.2.0 | 0.2.0 |
| `audit` | 0.2.1 | 0.2.2 |
| `reimagine` | 0.2.0 | 0.2.0 |
| `review` | 0.2.0 | 0.2.0 |

Each plugin is the port of that version of the source's plugin, as reimagine-engine has it at commit `cb39adf7d35d3592dbe75a6778795ad5733e92a2` of 2026-12-21. `rules`, `loop` and `audit` are the port of its commit `3d41566b2abf94aefe22f71481dd52e192f62620` of 2026-12-22, and `loop` and `audit` leave out what their READMEs name. Each plugin's README says what differs from the source for a user, and `docs/decisions.md`, decisions 7 to 12, 16, 17 and 19 to 41, records each read of the source and what the port changed.

## Status

The six plugins are on `main`, in the catalog and tagged at the versions in the table above. All six have run on the host, each in the Agents window alone: `rules`, `review`, `gate`, `loop` and `audit` by hand at their first versions, `rules` 0.2.2 by the runner, and `reimagine` 0.1.0 and 0.1.1 by the runner over toy stages only. No session has run any other version, the skills `document`, `draft` and `handoff-prompt` of `rules`, or a follow-up or the posting step of `review`. No session of Copilot CLI has run any plugin; from its shell, `review` was installed from the catalog and `rules` and `reimagine` from their folders. The source's `primer` and `guard` are not ported.

`docs/history.md` lists each re-sync to the source and what ran on which version, and `docs/acceptance.md` holds each run and its result. The Glossary below defines the terms used here. Each plugin's README says what no run has shown for it. "Not run" and "no session has run", here and there, speak of the runs `docs/acceptance.md` holds and of no user's own.

The source's rewrite of each plugin's text in plain sentences is partial: sentences over 25 words remain in all six plugins (`docs/decisions.md`, decision 33).

## Requirements

- Node 22 or later and `git`, on the PATH.
- On GitHub, `gh` with a login, for `loop`, `gate`, `review` and `reimagine`, and for the audit's reads of a pull request.
- For `audit`: a POSIX `sh` with `awk`, and `jq` (on Windows, `winget install jqlang.jq`; on macOS, `brew install jq`). Without `jq` a GitHub pull request is given to the audit as a `file:` export, and the audit says what else it skips.
- On Windows, Git for Windows, whose `sh` the audit's scripts run on.
- For `loop` on Azure DevOps work items: `az`, or an Azure DevOps MCP tool the session lists.
- In Copilot CLI on Windows, in probes of 2026-12-07 with CLI 1.0.121 in prompt mode, the CLI's OS sandbox blocked builds that start several processes and Git's shell, and a repository's build failed inside it (`docs/decisions.md`, decision 27). No workaround is known.

Each plugin's README has its own list in full.

## Install

The catalog is in this repository, and its marketplace is named `project-reimagine`.

Each plugin keeps the name it has in reimagine-engine, so uninstall the source's plugin of that name before you install the port's in the same profile. In the Agents window the hook of the source's `rules` denied every shell call (`docs/acceptance.md`, item 1 (d)), and no run shows what a profile does with two plugins of one name.

In the Agents window, add the marketplace `vibecodedapps-official/project-reimagine` in the Agent Customizations editor and install the plugins you want.

In Copilot CLI or a Copilot session:

```
/plugin marketplace add vibecodedapps-official/project-reimagine
/plugin install rules@project-reimagine
/plugin install loop@project-reimagine
/plugin install gate@project-reimagine
/plugin install audit@project-reimagine
/plugin install reimagine@project-reimagine
/plugin install review@project-reimagine
```

These are the documented forms. The `/plugin` forms inside a session were not run. In the Agents window, the add of the marketplace and the install in the editor ran for the five plugins other than `reimagine`, whose install in the editor no run has shown. From a shell, `copilot plugin marketplace add vibecodedapps-official/project-reimagine` and `copilot plugin install review@project-reimagine` ran and copy the plugin; the same from a local folder loads it from that folder (`docs/acceptance.md`, items 7, 8, 10 and 11).

`copilot plugin install <folder>`, which the runner ran for `rules` on 2026-12-05 and for `reimagine` on 2026-12-06, made a copy under `installed-plugins/_direct/` and printed a warning that direct installs are deprecated and only `plugin@marketplace` installs will be supported in a future release.

`copilot plugin marketplace add` with a local path that holds an ampersand and no space can fail through the CLI's `.cmd` form with "Local marketplace path does not exist" (seen once, on 2026-12-08; the fault is the CLI's). Workaround: add the catalog from GitHub as `vibecodedapps-official/project-reimagine`, or from a local path without an ampersand. Both forms have run, on an earlier version of the CLI (`docs/acceptance.md`, item 7).

After installing `rules`, run `/rules`. It shows the change to your instruction file as a diff and writes nothing until you answer yes.

## Use

Start a skill in plain words or by its slash name. The slash names below are the Agents window's, from what it listed for the source's skills (`docs/acceptance.md`, items 1 (b) and 3). For Copilot CLI the documentation gives `/loop/run` and `/review/run` in place of `/loop:run` and `/review:run`. The Agents window lists the port's `/review:run` (item 7 (b)), `/rules`, `/rules:draft` and `/rules:handoff-prompt` (item 8 (g)), `/gate` (item 9 (a)), `/loop:run` (item 10 (a)) and `/audit`, `/audit:run`, `/audit:resume`, `/audit:act` and `/audit:handoff` (item 11 (d)); no run has listed `/reimagine` or `/rules:document`, and no run has shown any name in Copilot CLI.

- Rules: `/rules` adds the house rules block or updates it, `/rules --remove` takes it out, and `/rules --options core,style` adds the reply style. See `plugins/rules/README.md` for the outbound check and the skills `document`, `draft` and `handoff-prompt`.
- Loop: say `reimagine loop #12 and #15` or `run the loop on AB#4567, plan only`, or type `/loop:run` followed by the same words. The bare `/loop` may be the host's own command. See `plugins/loop/README.md`.
- Gate: say `reimagine gate PR 73`, `gate this branch` or `gate the manifest <path>`, or type `/gate` followed by the same words. See `plugins/gate/README.md`.
- Audit: say `reimagine audit PR 123 and 124 in app, tickets AB#4567 and AB#4580`, or pass the manifest a loop run wrote, or type `/audit:run` followed by the same words. See `plugins/audit/README.md`.
- Reimagine: type `/reimagine` followed by ticket ids, `PR 73`, a branch name or words for new work, or nothing for the current branch. It shows what the loop, the gate and the audit recorded on this machine for that change and asks which stage to start, the recommended one first, each with what its start approves and what it may cost; then it starts that one stage. Type the same line again for the next stage. See `plugins/reimagine/README.md` for the table of states.
- Review: say `reimagine review PR 12` for a pull request someone else wrote, or type `/review:run` followed by the same words; the bare `/review` is the host's own code review. The run ends in drafts and posts nothing; `reimagine review PR 12, post` posts them, each approved by name. See `plugins/review/README.md`.

There are no flags on `loop`, `gate` and `audit:run`: each prints how it read your request before it does anything.

## Update and uninstall

From a shell, `copilot plugin update` and `copilot plugin uninstall <name>`; in a session, `/plugin uninstall <name>`; in the Agents window, the Uninstall of the Agent Customizations editor. These are the documented forms, and none was run on the port. When the house rules changed, a notice at session start tells the session that `/rules` updates them; of the two sessions that tested it, one passed that on when asked and not before and one, created by the runner, in its first reply (`docs/acceptance.md`, item 8 (d)). So run `/rules` after you update `rules`, whether or not a session tells you to.

Run `/rules --remove` before you uninstall `rules` if you want the block out of your instruction file. Each plugin's README says what an uninstall leaves behind, such as the records under `.reimagine/` in your repositories.

## Glossary

- Source: reimagine-engine, the suite of Claude Code plugins this repository ports, read at the commit the Versions section names.
- Port: this repository's version of a source plugin, changed to run on the Copilot harness. It keeps the source plugin's name.
- Re-sync: a change that takes into the port what the source changed between two of its commits, with a new version for each plugin it changes (`docs/decisions.md`, decisions 16 and 17).
- Runner: the client under `tests/host/` that runs acceptance cases on the Agents window's own agent host, with a profile of its own and not yours, in place of hand runs since 2026-12-05 (decision 18). A run spends Copilot credits.
- Toy stages: three throwaway plugins named `loop`, `gate` and `audit` that only print the request they read. The runner installs them to test `reimagine` without running a real stage.
- Host: the program that runs agent sessions and loads the plugins. Here it is the Copilot harness, which the Agents window, Copilot CLI and the Copilot app share (decision 1).
- Catalog: the file `.claude-plugin/marketplace.json` of this repository, which lists each plugin with its folder and version. Its marketplace is named `project-reimagine`.
- Pin: a sha256 in a test file equal to that of a file, or a part of one, that the port takes byte for byte from the source. A re-sync moves it to the new bytes.

## Development

Node 22 or later, no dependencies. There is no CI yet; the suites are run by hand:

```
node --test spikes/probe.test.mjs
node --test "tests/rules/*.test.mjs"
node --test "tests/review/*.test.mjs" tests/catalog.test.mjs
node --test "tests/gate/*.test.mjs"
node --test "tests/loop/*.test.mjs"
node --test "tests/audit/*.test.mjs"
node --test "tests/reimagine/*.test.mjs"
node --test tests/tools/resync.test.mjs
node --test tests/host/unit.test.mjs
node --test tests/readme.test.mjs tests/docs.test.mjs
```

The audit suites need `git`, `jq` and a POSIX `sh` with `awk` on the PATH, and those of the twelve scripts copied from the source take about six minutes; on Windows the `sh` of Git for Windows brings `awk`. `tests/catalog.test.mjs` checks each entry of the catalog, `.claude-plugin/marketplace.json`, against its plugin's manifest. `tests/readme.test.mjs` fails on a paragraph, list item or table row over 120 words in this README or in `plugins/rules/README.md`, and `tests/docs.test.mjs` on a document that is over its word cap or does not state it in its first lines.

`tools/resync.mjs` sorts the files the source changed between two of its commits into copies, edited files and files the port lacks (`docs/decisions.md`, decision 17): `node tools/resync.mjs <source repository> <old commit> <new commit> [--apply]`. With `--apply` it takes the copies, deletes a copy the source removed and moves their pins, and it prints a `stale pin` line for a test file that still pins a deleted copy and a `no pin` line for a copy that no test pins.

`tests/host/` also holds a runner of acceptance cases against a real agent host, which spends Copilot credits and is in no suite; its README says how to run it.

Design documents:

- `docs/decisions.md`: what is settled, with its evidence and what would reopen it, and what is open.
- `docs/architecture.md`: the host facts the design rests on, each with the page it was read from, the acceptance item that showed it or, where marked so, the installed runtime it was read from and not run.
- `docs/acceptance.md`: the checks on the host, run by hand until 2026-12-04 and by the runner of `tests/host/` since, which start with the five spikes that came before any design.
- `docs/history.md`: each re-sync to the source with the versions and tags it left, and what ran on the host on which version.

`spikes/` holds the fixtures of acceptance items 2, 4 and 5: a scratch plugin, its hook cases and seven agent files.

## License

Apache License 2.0; see `LICENSE`.
