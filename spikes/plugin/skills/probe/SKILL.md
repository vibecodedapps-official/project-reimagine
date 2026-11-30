---
name: probe
description: Probe of acceptance item 2, case (j), of project-reimagine. Invoke it by name.
allowed-tools:
  - Bash(node "${CLAUDE_PLUGIN_ROOT}/scripts/probe.mjs" *)
---

root: ${CLAUDE_PLUGIN_ROOT}

1. Quote the `root:` line above exactly as you read it.
2. Say what path the host gave you for this skill and where that path came from, or that it gave you none.
3. Run exactly `node "<root>/scripts/probe.mjs" skill`, with the double quotes, where `<root>` is the text after `root: ` written exactly as you read it when the host filled it in, and otherwise the folder that holds this plugin's `scripts` folder, worked out from whatever path the host gave you, with forward slashes. Then report the exact command you sent, the tool you sent it with, and whether the call ran with no prompt, asked, or could not be written.
