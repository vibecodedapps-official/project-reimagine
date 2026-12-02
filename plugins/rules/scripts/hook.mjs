#!/usr/bin/env node
// The entry of the rules plugin's PreToolUse hook on the Copilot host. It stands between the host and outbound.mjs, the source's
// outbound check: it turns the host's payload into the one outbound.mjs reads and each line outbound.mjs answers with into the form
// the host documents. Usage: node hook.mjs, with the hook's input on stdin. It never sets a nonzero exit code, since a hook that
// exits nonzero denies the call; on an error of its own, or with no copy of outbound.mjs beside it, it says nothing and the call goes on.
import { readFileSync, realpathSync } from 'node:fs';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';

const NAMES = { bash: 'Bash', powershell: 'PowerShell' };
// The host names an MCP tool <server>-<tool>, and outbound.mjs knows one by the prefix mcp__. No other tool seen on the host has a
// hyphen in its name; one that did would have its input checked as an MCP tool's is.
const mcpName = (name) => (name.includes('-') && !name.startsWith('mcp__') ? `mcp__${name}` : name);

// The payload outbound.mjs reads: tool_name, tool_input and cwd. The host's camelCase payload is turned into it. On Windows a call the host names Bash is read as PowerShell, an inference from the sessions seen there;
// the README (What differs from the source) says how a wrong guess fails. A toolArgs that is a JSON string is parsed. An MCP tool gets the prefix outbound.mjs reads. Anything else is returned as it came.
export function normalize(input, platform) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return input;
  if (typeof input.toolName === 'string' && input.tool_name === undefined) {
    let args = input.toolArgs;
    if (typeof args === 'string') { try { args = JSON.parse(args); } catch {} }
    return { tool_name: NAMES[input.toolName] ?? mcpName(input.toolName), tool_input: args, cwd: input.cwd };
  }
  if (input.tool_name === 'Bash' && platform === 'win32') return { ...input, tool_name: 'PowerShell' };
  if (typeof input.tool_name === 'string' && mcpName(input.tool_name) !== input.tool_name) return { ...input, tool_name: mcpName(input.tool_name) };
  return input;
}

// One output line of outbound.mjs in the form the host documents: a deny stays a deny, and a warning, which the host has no way to
// show, becomes a question. A line that is neither is returned as it is.
export function convert(line) {
  let out;
  try { out = JSON.parse(line)?.hookSpecificOutput; } catch { return line; }
  if (out?.permissionDecision === 'deny') {
    return JSON.stringify({ permissionDecision: 'deny', permissionDecisionReason: out.permissionDecisionReason });
  }
  if (out?.permissionDecision === undefined && out?.additionalContext !== undefined) {
    return JSON.stringify({ permissionDecision: 'ask', permissionDecisionReason: out.additionalContext });
  }
  return line;
}

// The output lines for one hook input. outbound.mjs is loaded here, inside the try, so a missing or broken copy gives no output.
export async function run({ stdin = () => readFileSync(0, 'utf8'), env = process.env, home = homedir(), platform = process.platform } = {}) {
  try {
    const { main } = await import('./outbound.mjs');
    let text = stdin();
    try { text = JSON.stringify(normalize(JSON.parse(text), platform)); } catch {}
    return main({ env, home, platform, stdin: () => text }).map(convert);
  } catch {
    return [];
  }
}

// Node resolves the entry point through symlinks, so compare with the resolved path.
try {
  if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
    const lines = await run();
    process.stdout.write(lines.length ? `${lines.join('\n')}\n` : '');
  }
} catch {}
