# project-reimagine

A port of [reimagine-engine](https://github.com/vibecodedapps-official/reimagine-engine), a suite of eight Claude Code plugins, to the Copilot harness, which runs agent sessions in the Agents window of Visual Studio Code, in GitHub Copilot CLI and in the GitHub Copilot app.

- `rules`: one block of house rules in your Copilot instruction file, which says when a session asks first, how it tests and when work is done, with the reply style as an option; an outbound check on commits, pushes and forge posts; and the skills `draft`, `handoff-prompt` and `refactor`.
- `loop`: plan, build, review and publish a bundle of tickets as one reviewed pull request per repository, resuming on the same branch when run again.
- `gate`: review passes over your own pull request, several, or a loop manifest, fixing what each pass finds and stopping at a verdict.
- `audit`: a read-only, adversarial audit of finished pull requests that stops at a report, with an act step that commits approved items.
- `reimagine`: one typed command, `/reimagine`, over the loop, the gate and the audit: it reads what the three recorded on this machine for a change, recommends the next stage, asks, and starts that one stage.
- `review`: a review of a pull request someone else wrote, ending in drafted comments for its author and a summary for the person who gates the merge, posted only on a later request, each post approved by name.

Status: the five plugins are on `main` and in the catalog, each tagged at its first version of the port: `rules--v0.2.0`, and `review--v0.1.0`, `gate--v0.1.0`, `loop--v0.1.0` and `audit--v0.1.0`. Since those tags, `main` also holds two re-syncs to the source, to its releases of 2026-12-04 and of 2026-12-05 (`docs/decisions.md`, decisions 16 and 17), which leave `rules` at 0.2.2, `gate`, `loop` and `audit` at 0.1.2 and `review` at 0.1.1; these versions are tagged `rules--v0.2.2`, `gate--v0.1.2`, `loop--v0.1.2`, `audit--v0.1.2` and `review--v0.1.1`; of them only `rules` 0.2.2 has run on the host, in acceptance items 6 and 8 as the runner of `tests/host/` ran them on 2026-12-05 (decision 18), and no session has run `gate`, `loop` and `audit` 0.1.2 or `review` 0.1.1; a third re-sync, to the source's releases of 2026-12-06 (decision 19), leaves `loop` and `audit` at 0.1.3, tagged `loop--v0.1.3` and `audit--v0.1.3`, which no session has run; a fourth re-sync, to the source's releases of 2026-12-07 (decision 22), leaves `rules` at 0.2.3 and `loop` at 0.1.4, tagged `rules--v0.2.3` and `loop--v0.1.4`, which no session has run; a fifth re-sync, to the source's `loop` 0.1.44 (decision 23), leaves `loop` at 0.1.5, tagged `loop--v0.1.5`, which no session has run; a sixth re-sync, to the source's `loop` 0.1.45 (decision 24), leaves `loop` at 0.1.6, tagged `loop--v0.1.6`, which no session has run; a seventh re-sync, to the source's `rules` 0.1.68 and `loop` 0.1.46 (decision 25), leaves `rules` at 0.2.4 and `loop` at 0.1.7, tagged `rules--v0.2.4` and `loop--v0.1.7`, which no session has run; an eighth re-sync, to the source's `rules` 0.1.69, `loop` 0.1.47, `gate` 0.1.30, `audit` 0.1.40 and `review` 0.1.10 (decision 26), leaves `rules` at 0.2.5, `loop` at 0.1.8, `gate` at 0.1.3, `audit` at 0.1.4 and `review` at 0.1.2, tagged `rules--v0.2.5`, `loop--v0.1.8`, `gate--v0.1.3`, `audit--v0.1.4` and `review--v0.1.2`, which no session has run; a ninth re-sync, to the source's `rules` 0.1.70 and `loop` 0.1.48 (decision 27), leaves `rules` at 0.2.6 and `loop` at 0.1.9, tagged `rules--v0.2.6` and `loop--v0.1.9`, which no session has run; a tenth re-sync, to the source's `rules` 0.1.71 and `loop` 0.1.49 (decision 28), leaves `rules` at 0.2.7 and `loop` at 0.1.10, tagged `rules--v0.2.7` and `loop--v0.1.10`, which no session has run; an eleventh re-sync, to the source's `rules` 0.1.72 (decision 29), leaves `rules` at 0.2.8, tagged `rules--v0.2.8`, which no session has run; what follows was run by hand on the versions of the first tags. All five plugins have run on the host, each in the Agents window alone. In the Agents window, `rules` and `review` were installed from the catalog on GitHub; the outbound check of `rules`, its block, its notice at session start and its skill `/rules` ran, and `review` ran one first review to its drafts; `gate`, installed from its folder, took two branches to `pass`, each with one fix, and resumed one record; `loop`, installed from the catalog with `gate`, ran 14 sessions on a throwaway GitHub repository, plan-only, prepared and published, with two pull requests opened, CI watched, tickets commented and a branch continued, and `gate` took a manifest and a pull request of those runs to `pass`; `audit`, installed from the catalog, ran five audits on pull requests of a throwaway GitHub repository, four of which ended `reported`, resumed one and acted on one item of it with a local commit. In Copilot CLI, `review` was installed from the catalog, on GitHub and in a local folder. No session has run the skills `draft`, `handoff-prompt` and `refactor` of `rules`, or a follow-up or the posting step of `review`, and no session of Copilot CLI has run any of them. `docs/acceptance.md` holds each run and its result, and each plugin's README says what no run has shown for it; "not run" and "no session has run", here and there, speak of the runs that file holds and of no user's own. A sixth plugin, `reimagine` 0.1.1, the port of the source's typed command over the loop, the gate and the audit (decisions 20 and 21), is in the catalog, tagged `reimagine--v0.1.1`. The runner ran its acceptance item 12 three times on 2026-12-06, over toy stages: at 0.1.0 no case passed in the first run and two of four in the second, and at 0.1.1 all four passed (`docs/acceptance.md`, item 12); no session has run it over the real stages. The source's `primer` and `guard` are not ported.

## Requirements

- Node 22 or later and `git`, on the PATH.
- On GitHub, `gh` with a login, for `loop`, `gate`, `review` and `reimagine`, and for the audit's reads of a pull request.
- For `audit`: a POSIX `sh` with `awk`, and `jq` (on Windows, `winget install jqlang.jq`; on macOS, `brew install jq`). Without `jq` a GitHub pull request is given to the audit as a `file:` export, and the audit says what else it skips.
- On Windows, Git for Windows, whose `sh` the audit's scripts run on.
- For `loop` on Azure DevOps work items: `az`, or an Azure DevOps MCP tool the session lists.
- In Copilot CLI on Windows, by a report of probes of 2026-12-07 with CLI 1.0.121 in prompt mode, which are no run of this record: the CLI's OS sandbox blocked builds that start several processes and Git's shell, and a repository's build failed inside it.

Each plugin's README has its own list in full.

## Install

The catalog is this repository, and its marketplace is named `project-reimagine`.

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

These are the documented forms. What was run (`docs/acceptance.md`, items 7, 8, 10 and 11): in the Agents window, the add of the marketplace and the install in the editor, for the five plugins other than `reimagine`, whose install in the editor no run has shown; and from a shell, for `review`, `copilot plugin marketplace add vibecodedapps-official/project-reimagine` and `copilot plugin install review@project-reimagine`, which copy the plugin, and the same from a local folder, which loads it from that folder; and, for `rules` on 2026-12-05 and for `reimagine` on 2026-12-06, `copilot plugin install <folder>`, which the runner ran and which made a copy under `installed-plugins/_direct/` and printed a warning that direct installs are deprecated and only `plugin@marketplace` installs will be supported in a future release. The `/plugin` forms inside a session were not run.

From a report, which is no run of this record: on 2026-12-08, `copilot plugin marketplace add` with a local path that held an ampersand and no space failed through the CLI's `.cmd` form with "Local marketplace path does not exist". The fault is the CLI's.

After installing `rules`, run `/rules`. It shows the change to your instruction file as a diff and writes nothing until you answer yes.

## Use

Start a skill in plain words or by its slash name. The slash names below are the Agents window's, from what it listed for the source's skills (`docs/acceptance.md`, items 1 (b) and 3). For Copilot CLI the documentation gives `/loop/run` and `/review/run` in place of `/loop:run` and `/review:run`. The Agents window lists the port's `/review:run` (item 7 (b)), `/rules`, `/rules:draft`, `/rules:handoff-prompt` and `/rules:refactor` (item 8 (g)), `/gate` (item 9 (a)), `/loop:run` (item 10 (a)) and `/audit`, `/audit:run`, `/audit:resume`, `/audit:act` and `/audit:handoff` (item 11 (d)); no run has listed `/reimagine`, and no run has shown any name in Copilot CLI.

- Rules: `/rules` adds the house rules block or updates it, `/rules --remove` takes it out, and `/rules --options core,style` adds the reply style. See `plugins/rules/README.md` for the outbound check and the skills `draft`, `handoff-prompt` and `refactor`.
- Loop: say `reimagine loop #12 and #15` or `run the loop on AB#4567, plan only`, or type `/loop:run` followed by the same words. The bare `/loop` may be the host's own command. See `plugins/loop/README.md`.
- Gate: say `reimagine gate PR 73`, `gate this branch` or `gate the manifest <path>`, or type `/gate` followed by the same words. See `plugins/gate/README.md`.
- Audit: say `reimagine audit PR 123 and 124 in app, tickets AB#4567 and AB#4580`, or pass the manifest a loop run wrote, or type `/audit:run` followed by the same words. See `plugins/audit/README.md`.
- Reimagine: type `/reimagine` followed by ticket ids, `PR 73`, a branch name or words for new work, or nothing for the current branch. It shows what the loop, the gate and the audit recorded on this machine for that change and asks which stage to start, the recommended one first, each with what its start approves and what it may cost; then it starts that one stage. Type the same line again for the next stage. See `plugins/reimagine/README.md` for the table of states.
- Review: say `reimagine review PR 12` for a pull request someone else wrote, or type `/review:run` followed by the same words; the bare `/review` is the host's own code review. The run ends in drafts and posts nothing; `reimagine review PR 12, post` posts them, each approved by name. See `plugins/review/README.md`.

There are no flags on `loop`, `gate` and `audit:run`: each prints how it read your request before it does anything.

## Update and uninstall

From a shell, `copilot plugin update` and `copilot plugin uninstall <name>`; in a session, `/plugin uninstall <name>`; in the Agents window, the Uninstall of the Agent Customizations editor. These are the documented forms, and none was run on the port. When the house rules changed, a notice at session start tells the session that `/rules` updates them; of the two sessions that tested it, one passed that on when asked and not before and one, created by the runner, in its first reply (`docs/acceptance.md`, item 8 (d)).

Run `/rules --remove` before you uninstall `rules` if you want the block out of your instruction file. Each plugin's README says what an uninstall leaves behind, such as the records under `.reimagine/` in your repositories.

## Versions

| Plugin | Version | Source version |
| --- | --- | --- |
| `rules` | 0.2.8 | 0.1.72 |
| `loop` | 0.1.10 | 0.1.49 |
| `gate` | 0.1.3 | 0.1.30 |
| `audit` | 0.1.4 | 0.1.40 |
| `reimagine` | 0.1.1 | 0.1.1 |
| `review` | 0.1.2 | 0.1.10 |

Each plugin is the port of that version of the source's plugin, as reimagine-engine has it at commit `acd8b9f3b7f4f7a7c4f89043be3dc4093ccb1ea7` of 2026-12-10. Each plugin's README says what differs from the source for a user, and `docs/decisions.md`, decisions 7 to 12, 16, 17 and 19 to 29, records each read of the source and what the port changed.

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
```

The audit suites need `git`, `jq` and a POSIX `sh` with `awk` on the PATH, and those of the twelve scripts copied from the source take about six minutes; on Windows the `sh` of Git for Windows brings `awk`. `tests/catalog.test.mjs` checks each entry of the catalog, `.claude-plugin/marketplace.json`, against its plugin's manifest. `tools/resync.mjs` sorts the files the source changed between two of its commits into copies, edited files and files the port lacks, and with `--apply` takes the copies, deletes a copy the source removed, moves their pins, and prints a `stale pin` line for a test file that still pins a deleted copy and a `no pin` line for a copy that no test pins (`docs/decisions.md`, decision 17): `node tools/resync.mjs <source repository> <old commit> <new commit> [--apply]`. `tests/host/` also holds a runner of acceptance cases against a real agent host, which spends Copilot credits and is in no suite; its README says how to run it.

Design documents:

- `docs/decisions.md`: what is settled, with its evidence and what would reopen it, and what is open.
- `docs/architecture.md`: the host facts the design rests on, each with the page it was read from, the acceptance item that showed it or, where marked so, the installed runtime it was read from and not run.
- `docs/acceptance.md`: the checks on the host, run by hand until 2026-12-04 and by the runner of `tests/host/` since, which start with the five spikes that came before any design.

`spikes/` holds the fixtures of acceptance items 2, 4 and 5: a scratch plugin, its hook cases and seven agent files.

## License

Apache License 2.0; see `LICENSE`.