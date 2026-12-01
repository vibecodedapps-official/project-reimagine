# project-reimagine

A port of [reimagine-engine](https://github.com/vibecodedapps-official/reimagine-engine), a suite of seven Claude Code plugins, to the Copilot harness, which runs agent sessions in the Agents window of Visual Studio Code, in GitHub Copilot CLI and in the GitHub Copilot app.

Status: the first plugin is built, `plugins/review`, the port of reimagine-engine's `review`. The repository has a marketplace catalog named `project-reimagine` that lists it. An install from the catalog was run in Copilot CLI from a local folder; no session has run the skill, and the Agents window has not installed from the catalog yet (`docs/acceptance.md`, item 7). No other plugin of the port is built. The port starts from reimagine-engine at commit `ab6b1737d0f481cbf5f39a3c2a8e94cdbfd3ca80`.

- `docs/decisions.md`: what is settled, with its evidence and what would reopen it, and what is open.
- `docs/architecture.md`: the host facts the design will rest on, each with the page it was read from or the acceptance item that showed it.
- `docs/acceptance.md`: the hand-run checks, which start with five spikes that come before any design.
- `spikes/`: the fixtures of acceptance items 2, 4 and 5, a scratch plugin, its hook cases and seven agent files, checked with `node --test spikes/probe.test.mjs`.
- `.claude-plugin/marketplace.json`: the catalog, named `project-reimagine`, which lists `review`.
- `plugins/review/`: the port of reimagine-engine's `review`; its README says how it differs from reimagine-engine's.
- `tests/`: the tests of `plugins/review` and of the catalog, run with `node --test tests/review/posts.test.mjs tests/review/skill.test.mjs tests/catalog.test.mjs`.

## License

Apache License 2.0; see `LICENSE`.
