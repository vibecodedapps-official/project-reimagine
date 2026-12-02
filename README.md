# project-reimagine

A port of [reimagine-engine](https://github.com/vibecodedapps-official/reimagine-engine), a suite of seven Claude Code plugins, to the Copilot harness, which runs agent sessions in the Agents window of Visual Studio Code, in GitHub Copilot CLI and in the GitHub Copilot app.

Status: four plugins are built and the repository's catalog, named `project-reimagine`, lists all four. `plugins/review` is the port of reimagine-engine's `review`; an install of it from the catalog was run in Copilot CLI from a local folder, no session has run the skill, and the Agents window has not installed from the catalog yet (`docs/acceptance.md`, item 7). `plugins/rules` is the port's `rules`, version 0.2.0, from the source's `rules` 0.1.61: the outbound check as a hook, which was run by hand in the Agents window on 2026-11-30 with an earlier copy of the source's script, all but the case of an MCP tool (item 6); the house rules block written by a script into the Copilot instruction file, the reply style as an option of that block, a notice at session start, and the skills `rules`, `draft`, `handoff-prompt` and `refactor`, which no session has run; the install of the plugin from the catalog was not run either (item 8, not yet run). `plugins/gate` is the port of reimagine-engine's `gate` 0.1.27, read at commit `bb5d125ba0dbf7e722be296895c16214fa60a5d9`, version 0.1.0; its reviewer is an agent of the session, and no session on the host has run it (`docs/acceptance.md`, item 9, not yet run). `plugins/loop` is the port of reimagine-engine's `loop` 0.1.38, read at commit `bb5d125ba0dbf7e722be296895c16214fa60a5d9`, version 0.1.0; its reviewers are agents of the session, and no session on the host has run it (`docs/acceptance.md`, item 10, not yet run). No other plugin of the port is built. The port starts from reimagine-engine at commit `9bbf9305364a89393c66a8e0ce9431f7472aa3aa`; `plugins/review` holds the source's `review` at a later commit (`docs/decisions.md`, decision 7), and `plugins/rules` the source's `rules` at commit `c5b25859ab05b902401b5af9dad24aba8d12e271` (decision 8).

- `docs/decisions.md`: what is settled, with its evidence and what would reopen it, and what is open.
- `docs/architecture.md`: the host facts the design will rest on, each with the page it was read from, the acceptance item that showed it or, where marked so, the installed runtime it was read from and not run.
- `docs/acceptance.md`: the hand-run checks, which start with the five spikes that came before any design.
- `spikes/`: the fixtures of acceptance items 2, 4 and 5, a scratch plugin, its hook cases and seven agent files, checked with `node --test spikes/probe.test.mjs`.
- `.claude-plugin/marketplace.json`: the catalog, named `project-reimagine`, which lists `review`, `rules`, `gate` and `loop`.
- `plugins/review/`: the port of reimagine-engine's `review`; its README says how it differs from reimagine-engine's.
- `tests/review/` and `tests/catalog.test.mjs`: the tests of `plugins/review` and of the catalog, run with `node --test "tests/review/*.test.mjs" tests/catalog.test.mjs`.
- `plugins/rules/`: the port's `rules` plugin: the house rules block and its script, the outbound check as a `PreToolUse` hook, the notice at session start, the skills and the chat block. Its README says what it writes, where, and how it differs from the source's.
- `tests/rules/`: the tests of `plugins/rules`, run with `node --test "tests/rules/*.test.mjs" tests/catalog.test.mjs`, where the catalog test also checks the entry of `rules` against its manifest.
- `plugins/gate/`: the port's `gate` plugin, which runs review passes over your own pull request, fixes what they find and stops at a verdict.
- `tests/gate/`: the tests of `plugins/gate`, run with `node --test "tests/gate/*.test.mjs" tests/catalog.test.mjs`, where the catalog test also checks the entry of `gate` against its manifest.
- `plugins/loop/`: the port's `loop` plugin, which plans, builds, reviews and publishes a bundle of tickets as one pull request per repository.
- `tests/loop/`: the tests of `plugins/loop`, run with `node --test "tests/loop/*.test.mjs" tests/catalog.test.mjs`, where the catalog test also checks the entry of `loop` against its manifest.
- `plugins/audit/scripts/`: the twelve scripts of reimagine-engine's `audit`, unchanged. The plugin's text is not ported yet, so the catalog does not list it and nothing installs it.
- `tests/audit/`: the suites and fixture of those scripts, unchanged, run with `node --test "tests/audit/*.test.mjs"`. They need `git`, `jq` and a POSIX `sh` with `awk` on the PATH, and take about six minutes; on Windows the `sh` of Git for Windows brings `awk`.

## License

Apache License 2.0; see `LICENSE`.
