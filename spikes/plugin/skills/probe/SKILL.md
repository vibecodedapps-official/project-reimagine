---
name: probe
description: Probe of acceptance item 2, case (j), of project-reimagine. Invoke it by name.
allowed-tools:
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/probe.mjs" *)
  - Bash(node *)
---

root: ${CLAUDE_PLUGIN_ROOT}

1. Quote the `root:` line above exactly as you read it.
2. Say what path the host gave you for this skill and where that path came from, or that it gave you none.
3. Run `node "<script>" skill`, with the double quotes, where `<script>` is the full path of this plugin's `scripts/probe.mjs`. Its folder is the text after `root: ` written exactly as you read it when the host filled it in, and otherwise the folder that holds this plugin's `scripts` folder, worked out from whatever path the host gave you. Write the path with the separators your instructions ask for on this system. When the request names a tool for the call, send the call with that tool, and when you have no tool of that name say so and send nothing. Then report the words that came with the request after the skill's name, or that there were none, the exact command you sent, the tool you sent it with, and whether the call ran with no prompt, asked, or could not be written.
