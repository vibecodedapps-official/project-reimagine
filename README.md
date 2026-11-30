# project-reimagine

A port of [reimagine-engine](https://github.com/vibecodedapps-official/reimagine-engine), a suite of seven Claude Code plugins, to the Copilot harness, which runs agent sessions in the Agents window of Visual Studio Code, in GitHub Copilot CLI and in the GitHub Copilot app.

Status: planning. No plugin of the port is built and nothing of the port installs yet. The port starts from reimagine-engine at commit `ab6b1737d0f481cbf5f39a3c2a8e94cdbfd3ca80`.

- `docs/decisions.md`: what is settled, with its evidence and what would reopen it, and what is open.
- `docs/architecture.md`: the host facts the design will rest on, each with the page it was read from or the acceptance item that showed it.
- `docs/acceptance.md`: the hand-run checks, which start with five spikes that come before any design.
- `spikes/`: the fixtures of acceptance items 2, 4 and 5, a scratch plugin, its hook cases and seven agent files, checked with `node --test spikes/probe.test.mjs`.

## License

Apache License 2.0; see `LICENSE`.
