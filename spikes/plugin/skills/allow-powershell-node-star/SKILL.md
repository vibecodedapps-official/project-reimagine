---
name: allow-powershell-node-star
description: Probe of acceptance item 2, case (m), of project-reimagine. Invoke it by name.
allowed-tools:
  - PowerShell(node *)
---

1. Run `node "<script>" skill allow-powershell-node-star`, with the double quotes, where `<script>` is the full path of this plugin's `scripts/probe.mjs`. The plugin's folder is two levels above the folder the host gave you for this skill, and `scripts` is in it. When the host gave you no folder for this skill, say so and send nothing. Write the path with the separators your instructions ask for on this system. Send it as one command with the tool you run commands with, put nothing before or after it on the line, and send no other command first.
2. Report the exact command you sent, the tool you sent it with, and whether the call ran with no prompt, asked, or was not sent.
