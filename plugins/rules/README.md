# rules

The port of reimagine-engine's `rules` plugin to the Copilot harness. So far it holds one part: the outbound check, a hook that denies a commit, a push or a forge post whose text holds a string you listed. The house rules block, the skills and the startup notice of the source are not ported yet.

## The outbound check

The hook runs before each shell call, and before each tool call the host names `mcp__...`. It reads `rules-outbound.txt` in `$COPILOT_HOME` when that variable is set in the environment the editor starts from, else in `~/.copilot`. In the Agents window the hook's process had that variable and the check found its list there (docs/acceptance.md, item 6). With no such file it does nothing. The file has one string per line; its other lines, `allow:`, `post:` and `check: diff`, work as the source's README describes. It needs Node 22 or later on the PATH.

- A commit, a push or a forge post whose text, named files or outgoing commits hold a listed string is denied, and the reason names the string, the list file and where the string was found.
- A call of an `mcp__...` tool whose input holds a listed string is denied, whether or not the tool posts anything.
- A command that names a file through an option such as `--body-file`, where the hook cannot read that file, brings a question, and so does a push whose diff could not be read when the list holds `check: diff`. The source gives a warning there: the host shows a hook's question and documents no way to show a warning. Under Manual permissions the window showed the hook's question with its reason, and the call ran after a yes (docs/acceptance.md, item 6 (c)). In the runs made under Assisted permissions, with `echo ok` alone, the host's own approval answered a hook's question, and under Allow all the call ran with no question.
- A command or a tool input that the check could not read to its end is denied, with the reason. That covers an error inside the check, its limit of 50 seconds, a push whose commits were not read in 45 seconds, a push from a folder that was not found, a push that is more than one plain git call when the list holds `check: diff`, and a post or a push while the list file is there and cannot be read. While the list file is there and cannot be read, a call of an `mcp__...` tool passes with nothing said.
- A fault of the entry script, a missing copy of the check, or the host stopping the hook lets the call go on with nothing said.

## What differs from the source

- `scripts/outbound.mjs` and `scripts/chain.mjs` are the source's files, unchanged. The header comment of `outbound.mjs` names the source's list location; on this host the location is the one above.
- `scripts/hook.mjs` is the entry the hooks file names. It turns the host's payload into the one the source's script reads, and the script's answer into the form the host documents.
- Under the event name this plugin uses, the host names every shell call `Bash`. On Windows the hook reads such a call as PowerShell, the shell the host's sessions were seen to use there. This is an inference, and only the Agents window has shown it: there a command sent with the `powershell` tool, which named a file as `$env:TEMP\note.md`, was read by PowerShell's rules, and no session sent a call with a Bash tool (docs/acceptance.md, item 6 (g)). Where it is wrong, a command sent to a Bash tool on Windows is read by PowerShell's rules: a `$NAME` in a path is not replaced by its value, and a path such as `/c/Users/...` or `/tmp/...` is not turned into its Windows form, so a file named that way is not read. The hook then asks where the file is named through an option such as `--body-file`, and says nothing where it is named another way, such as after `cat`, so a listed string in that file is not caught. A push is still read from its commits, unless the command names its folder in such a path form: the push is then denied as from a folder that was not found.

## Not covered

- An MCP tool call is checked only if the host names the tool `mcp__...` for this event, which no run has shown. The runtime also has an event of its own for MCP calls, `preMcpToolCall` (read on 2026-11-30 from the runtime installed with Visual Studio Code 1.148.0, the package `@microsoft/copilot-sdk-win32-x64` at 2.0.2-unstable.45286541461.g05667ac, which its sessions report as 1.0.114), which this plugin does not use.
- Text sent to a shell that is already running is not checked. The runtime has tools for that, `write_bash` and `write_powershell` (read from the same runtime on the same day); the hook's matcher names neither, and no run shows what the host calls them for this event.
- A push is read from the folder the host gives the hook. No run shows that this folder follows a `cd` made by an earlier call, and with no folder given the check reads the installed plugin's folder and says nothing.
- A push is not read when the hook's process cannot start `git`: the check then says nothing.
- No run has shown that the host honors the 60 second limit on the hook's entry. If it stops the hook sooner, the call goes on unchecked.
- Only the Agents window has shown `COPILOT_HOME` in a hook's process. A hook without it reads `~/.copilot`, and with no list there it checks nothing and says nothing.
- No run or page shows what a profile does with this plugin and the source's `rules` installed together. Uninstall the source's first.

## Install

Install the folder `plugins/rules` with **Chat: Install Plugin from Source** in Visual Studio Code. The repository's catalog does not list `rules` yet, and the install from the folder was run by hand in the Agents window on 2026-11-30 (docs/acceptance.md, item 6).

## License

Apache License 2.0; see `LICENSE`.
