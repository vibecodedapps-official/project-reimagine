# Architecture

The decisions are in decisions.md and the hand-run checks in acceptance.md. There is no design yet: it waits for the spikes of decision 4, so this document holds only the host facts a design will rest on.

## Host facts the design rests on

Every fact here is documented: it was read from the host's documentation on 2026-11-27, and none has been observed on the Copilot harness. A fact becomes "verified" when an acceptance item's run shows it, and the item is named then. "Not documented" means the pages read do not say. The pages, with the names used below:

- GitHub plugin reference: https://docs.github.com/en/copilot/reference/cli-plugin-reference
- GitHub plugin how-tos: https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/plugins-finding-installing and https://docs.github.com/en/copilot/how-tos/copilot-cli/customize-copilot/plugins-creating
- GitHub hooks reference: https://docs.github.com/en/copilot/reference/hooks-reference
- GitHub command reference: https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference
- GitHub configuration directory reference, read in part: https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-config-dir-reference
- GitHub programmatic reference: https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-programmatic-reference
- GitHub custom agents reference: https://docs.github.com/en/copilot/reference/custom-agents-configuration
- VS Code plugins page and plugin reference: https://code.visualstudio.com/docs/agent-customization/agent-plugins and https://code.visualstudio.com/docs/agents/reference/agent-plugin-reference
- VS Code harnesses, Agents window and approvals pages: https://code.visualstudio.com/docs/agents/agent-harnesses, https://code.visualstudio.com/docs/copilot/agents/agents-window and https://code.visualstudio.com/docs/agents/run/approvals
- VS Code hooks, skills and migration pages: https://code.visualstudio.com/docs/agent-customization/hooks, https://code.visualstudio.com/docs/agent-customization/agent-skills and https://code.visualstudio.com/docs/agent-customization/migrate-customizations
- VS Code custom agent file reference and subagents page: https://code.visualstudio.com/docs/agents/reference/custom-agent-file-reference and https://code.visualstudio.com/docs/agents/run/subagents

### Harnesses

- A session in the Agents window picks the Copilot, Claude or Codex harness, or the Cloud target, which is a place to run and not a harness. The window opens from **Open in Agents** in the title bar, the command **Chat: Open Agents window** or `code --agents` (VS Code harnesses and Agents window pages).
- The Copilot harness shares its runtime with GitHub Copilot CLI and the GitHub Copilot app, and the pages add that this does not make tools, models, permissions or customizations the same across the three (VS Code harnesses page). VS Code hooks are in public preview, and GitHub's page says not to assume that the same events, input or output work unchanged on every surface.
- The Claude harness reads `CLAUDE.md`, `.claude/rules`, `.claude/skills`, `.claude/agents` and the same under `~/.claude`. Whether it or the Codex harness loads an installed plugin is not documented. Both are off while enterprise-managed Copilot settings apply, unless an administrator lists them in `vscode.allowedHarnesses` (VS Code harnesses and migration pages).

### Plugins and catalogs

- Copilot CLI finds a marketplace catalog at `marketplace.json`, `.plugin/marketplace.json`, `.github/plugin/marketplace.json` or `.claude-plugin/marketplace.json`, in that order, and a plugin manifest at `.plugin/plugin.json`, `plugin.json`, `.github/plugin/plugin.json` or `.claude-plugin/plugin.json`, in that order (GitHub plugin reference). The VS Code pages name the manifest paths and no catalog path.
- A root `plugin.json` whose `$schema` is `https://agent-plugins.org/schemas/1.0.0/plugin.schema.json` is an Agent Plugins manifest and wins over the other paths. That format fixes `skills/` and a root `mcp.json`, puts agents, commands, rules, `hooks/hooks.json` and `lsp.json` under `com.github.copilot/`, which other clients skip, takes no path fields, and reports and ignores an unknown top-level field (GitHub plugin reference, VS Code plugin reference).
- Hooks load from `com.github.copilot/hooks/hooks.json` in an Agent Plugins plugin, `hooks/hooks.json` in a Claude-format plugin and a root `hooks.json` in a Copilot-format one (VS Code plugin reference).
- In Copilot CLI and in a Copilot session, a marketplace is added with `/plugin marketplace add <owner>/<repo>` and a plugin installed with `/plugin install <plugin>@<marketplace>`; from a shell the same follow `copilot plugin`. An install also takes `<owner>/<repo>`, `<owner>/<repo>:<path>`, a git URL or a local directory. A marketplace is keyed by its catalog's name with no local rename. `copilot plugin list`, `update`, `uninstall <name>` and `marketplace remove <name>` do the rest, and `uninstall` takes the manifest's name (GitHub plugin reference and how-tos).
- In Visual Studio Code a plugin installs from the Agent Customizations editor or the command **Chat: Install Plugin from Source**, which takes a git URL or a local folder; `chat.plugins.marketplaces` adds marketplaces, `chat.pluginLocations` registers a development folder without installing it, and `chat.plugins.enabled` turns plugins on and off. The editor's **Uninstall** needs no session. The `/plugin` commands and the editor keep separate inventories (VS Code plugins page and plugin reference).
- Copilot CLI keeps installed plugins under `~/.copilot/installed-plugins/`, and Visual Studio Code discovers the ones installed there. `COPILOT_HOME` moves the directory and `COPILOT_CACHE_HOME` the marketplace cache (GitHub plugin reference and configuration directory reference). Whether either variable, or a window started with `--user-data-dir`, keeps a plugin installed in the window out of `~/.copilot` is not documented, and the VS Code plugins page says that global enablement is not isolated to the active user profile.
- An installed plugin is a cached copy, so a change to a local plugin needs another install (GitHub plugin how-tos).
- Plugin variables differ by place. `${PLUGIN_ROOT}` and `${PLUGIN_DATA}`, with the aliases `CLAUDE_PLUGIN_DATA` and `COPILOT_PLUGIN_DATA`, are expanded for an Agent Plugins plugin's MCP servers; `${CLAUDE_PLUGIN_ROOT}` and `${COPILOT_PLUGIN_ROOT}` are aliases in a plugin agent's `mcp-servers`; the GitHub hooks reference names only `$COPILOT_PLUGIN_DATA` for a hook; the VS Code plugin reference says a Claude-format plugin's hook commands take `${CLAUDE_PLUGIN_ROOT}`, and its two tables disagree on whether a Copilot-format plugin's take it too.
- A plugin can hold skills, agents, commands, hooks, MCP servers and LSP servers. An output style is not a documented component, and nothing like Claude Code's output styles is described.

### Skills

- In Copilot CLI a skill answers to `/<skill>` and to the model through its description. Two plugins with a skill of one name both stay, under `/<plugin>/<skill>`, and the bare name goes to the plugin of higher priority. A plugin's skill or agent is silently ignored when a project or personal one has its name (GitHub command reference and plugin reference).
- In Visual Studio Code a plugin's skill takes the plugin's name as a prefix, `/<plugin>:<skill>`, and a `name` that itself holds a prefix keeps the skill from loading; the GitHub command reference allows a colon in a `name`. What two plugins with one skill name do in the window is not documented (VS Code skills page).
- Copilot CLI has a built-in `/review` that runs its `code-review` agent. The documented command list holds no `/loop`, `/run`, `/rules`, `/gate`, `/audit`, `/primer` or `/guard`, and the page says the list is not complete. What a skill named like a built-in command does is not documented (GitHub command reference).
- A skill's frontmatter takes `name`, `description`, `argument-hint`, `allowed-tools`, `user-invocable` and `disable-model-invocation`. `allowed-tools` lists tools allowed without a prompt while the skill is active (GitHub command reference).

### Hooks

- A command hook entry takes `bash`, `powershell`, `command` as the fallback for both, `exec` with `args`, `cwd`, `env`, `timeoutSec` and its alias `timeout`, in seconds with a default of 30, and on some events a `matcher`. `args` is documented only beside `exec`, and `exec` is not combined with `command`. `onFailure` is not documented. The GitHub hooks reference says `exec` is supported only in Copilot CLI; the VS Code hooks page says the Copilot harness has it and that arguments otherwise belong in the command string.
- An event spelled in PascalCase, such as `PreToolUse`, gets a payload in snake_case, Claude's matcher rules, and Claude's tool names, so a shell call is `Bash` on every platform. Spelled `preToolUse` the payload holds `toolName` and `toolArgs`, a shell call is `bash` or `powershell`, and the matcher is a regular expression that must match the whole name. `UserPromptSubmit` and `Stop` are the PascalCase names of `userPromptSubmitted` and `agentStop` (GitHub hooks reference).
- A preToolUse hook answers with `permissionDecision`, `permissionDecisionReason` and `modifiedArgs` at the top level of its stdout JSON. The nested `hookSpecificOutput` form that the source's scripts print is not documented as accepted, and the VS Code migration page says a PascalCase input alias does not establish support for it. `additionalContext` is not listed as a preToolUse output and is one of postToolUse, sessionStart and subagentStart.
- A preToolUse command hook that crashes or exits nonzero, exit 2 included, denies the call whatever its stdout says. A timeout lets the call go on. Output that is not JSON counts as no output. What a command that cannot be started does is not documented (GitHub hooks reference).
- sessionStart consumes only `additionalContext`, takes no matcher, and tells a startup from a resume in its input's `source`. `systemMessage`, which the source's startup notices print, is not a documented output (GitHub hooks reference, VS Code migration page).
- `ask` shows a prompt in an interactive Copilot CLI session. In autopilot mode no prompt is shown and `ask` is denied, and a cloud session treats it as deny. For Visual Studio Code the page says only not to assume that `ask` pauses an unattended session. What it does under Assisted permissions, Allow all, a worktree session and `copilot -p` is not documented.
- Hooks load from policy files, a repository's `.github/hooks/*.json`, `~/.copilot/hooks/*.json`, the `hooks` of settings files, a repository's `.claude/settings.json` among them, and plugins, and every source runs. A cloud session has only the repository's `.github/hooks/*.json` (GitHub hooks reference).
- The events are agentStop, errorOccurred, notification, permissionRequest, postToolUse, postToolUseFailure, preCompact, preToolUse, sessionEnd, sessionStart, subagentStart, subagentStop, userPromptSubmitted and userPromptTransformed. None follows a denial. The built-in `general-purpose` agent emits no subagentStart or subagentStop (GitHub hooks reference).

### Instructions

- Copilot CLI merges `CLAUDE.md`, `.claude/CLAUDE.md`, `AGENTS.md`, `.github/copilot-instructions.md`, `.github/instructions/**/*.instructions.md`, `.claude/rules/**/*.md`, `~/.copilot/copilot-instructions.md` and `~/.copilot/instructions/**/*.instructions.md`, with no order of precedence. It does not list `~/.claude/CLAUDE.md` (GitHub command reference).
- The VS Code pages list for the Copilot harness `.github/copilot-instructions.md`, `AGENTS.md`, `.github/instructions` and the two `~/.copilot` locations, and no `CLAUDE.md`. Whether the Copilot harness in the window reads a repository's `CLAUDE.md` as Copilot CLI does is not documented.
- A custom agent run as a subagent gets the instruction files only with `include-custom-instructions: true`, and of the built-in agents only `general-purpose` gets them (GitHub command reference).

### Agents and models

- A custom agent is a `.agent.md` or `.md` file under `~/.copilot/agents/`, `.github/agents/`, `.claude/agents/` or a plugin's `agents/`, and its id is its file path. Claude's tool names are mapped, `Read` to `read`, `Grep` and `Glob` to `search`, `Bash` to `execute`, and an unknown tool name is ignored (GitHub custom agents reference and command reference).
- The model names the GitHub command reference lists are ids such as `claude-opus-5.5`, `claude-sonnet-5.5` and `claude-haiku-5.5`, and `/model` prints the ones an account has; the list holds no id with `fable` in it. The VS Code custom agent file reference gives a Claude-format agent's `model` as `sonnet`, `opus`, `haiku` or `inherit`. What the Copilot harness resolves such a name to, and whether an agent file outside a Claude-format plugin may use one, is not documented.
- An agent's model that cannot be honored falls back to the session's model without failing the launch, unless the agent sets the required model policy, which refuses the launch. The field is `modelPolicy` in the GitHub command reference and `model-policy` in a GitHub how-to and the VS Code custom agent file reference, and the VS Code reference lists `model-policy` among the fields it does not forward for a converted agent.
- The GitHub command reference ranks "an explicit per-call value" first when a subagent's model and effort are resolved; the parameters of the `task` tool that launches one are not documented, and the VS Code pages document a per-call model only for the Local harness.
- The command reference gives two sets of subagent limits on one page: a concurrency default of 32 in its table of environment variables, and a limit by plan, from 2 to 32, in its section on limits.

### Modes and permissions

- On the Copilot harness in Visual Studio Code the permission levels are Manual permissions, the default, Assisted permissions and Allow all, and Autopilot is a mode beside them. A worktree isolates files and not the agent's access; the permission level is separate from it (VS Code approvals page). The worktrees page was not read.
- Copilot CLI's modes are interactive, plan and autopilot. `copilot -p` runs headless, denies a request that needs approval unless a permission option allows it, and prints JSON lines with `--output-format=json` (GitHub command reference and programmatic reference).
