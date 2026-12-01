# project-reimagine

A port of [reimagine-engine](https://github.com/vibecodedapps-official/reimagine-engine), a suite of seven Claude Code plugins, to the Copilot harness, which runs agent sessions in the Agents window of Visual Studio Code, in GitHub Copilot CLI and in the GitHub Copilot app.

Status: two pieces are built. `plugins/rules` holds the outbound check of the source's `rules` as a hook, to be installed from its folder; the install and the hook were run by hand in the Agents window on 2026-11-30, all but the case of an MCP tool (`docs/acceptance.md`, item 6). `plugins/review` is the port of reimagine-engine's `review`. The repository has a marketplace catalog named `project-reimagine` that lists `review` and does not list `rules` yet. An install of `review` from the catalog was run in Copilot CLI from a local folder; no session has run the skill, and the Agents window has not installed from the catalog yet (`docs/acceptance.md`, item 7). No other skill, rule text or plugin of the port is built. The port starts from reimagine-engine at commit `9bbf9305364a89393c66a8e0ce9431f7472aa3aa`, and `plugins/review` holds the source's `review` at a later commit (`docs/decisions.md`, decision 7).

- `docs/decisions.md`: what is settled, with its evidence and what would reopen it, and what is open.
- `docs/architecture.md`: the host facts the design will rest on, each with the page it was read from or the acceptance item that showed it.
- `docs/acceptance.md`: the hand-run checks, which start with the five spikes that came before any design.
- `spikes/`: the fixtures of acceptance items 2, 4 and 5, a scratch plugin, its hook cases and seven agent files, checked with `node --test spikes/probe.test.mjs`.
- `.claude-plugin/marketplace.json`: the catalog, named `project-reimagine`, which lists `review`.
- `plugins/review/`: the port of reimagine-engine's `review`; its README says how it differs from reimagine-engine's.
- `tests/`: the tests of `plugins/review` and of the catalog, run with `node --test tests/review/posts.test.mjs tests/review/skill.test.mjs tests/catalog.test.mjs`.
- `plugins/rules/`: the port's `rules` plugin, so far the outbound check as a `PreToolUse` hook. Its README says where the list file is and what the hook does not cover.
- `tests/rules/`: the tests of that hook, run with `node --test tests/rules/chain.test.mjs tests/rules/outbound.test.mjs tests/rules/hook.test.mjs`.

## License

Apache License 2.0; see `LICENSE`.
