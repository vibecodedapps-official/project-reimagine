import { appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';

const STDIN_LIMIT_MS = 2000;
const ENV_KEYS = [
  'CLAUDE_PLUGIN_ROOT',
  'PLUGIN_ROOT',
  'COPILOT_PLUGIN_ROOT',
  'CLAUDE_PLUGIN_DATA',
  'COPILOT_PLUGIN_DATA',
  'PLUGIN_DATA',
];

const nested = (hookSpecificOutput) => ({ hookSpecificOutput });
const preToolUse = (permissionDecision) => ({
  hookEventName: 'PreToolUse',
  permissionDecision,
  permissionDecisionReason: 'probe',
});

const OUTPUTS = {
  '2e': { exit: 1 },
  '2f': { out: nested(preToolUse('deny')) },
  '2g': { out: { permissionDecision: 'deny', permissionDecisionReason: 'probe' } },
  '2h': { out: { systemMessage: 'probe shown' } },
  '2i': { out: { additionalContext: 'the probe word is heron' } },
  '4a': { out: nested(preToolUse('ask')) },
  '4b': { out: { permissionDecision: 'ask', permissionDecisionReason: 'probe' } },
};

// Every touch of process.stdin is inside the try: the getter itself can throw on an invalid handle.
function readStdin(limitMs) {
  return new Promise((resolve) => {
    let text = '';
    let settled = false;
    let timer;
    const finish = (ended) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ text, ended });
    };
    try {
      if (process.stdin.isTTY) return finish(false);
      timer = setTimeout(() => finish(false), limitMs);
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', (chunk) => { text += chunk; });
      process.stdin.on('end', () => finish(true));
      process.stdin.on('error', () => finish(false));
    } catch {
      finish(false);
    }
  });
}

const args = process.argv.slice(2);
const caseName = args[0] ?? null;

let stdin = { text: '', ended: false };
if (caseName !== 'skill') {
  stdin = await readStdin(STDIN_LIMIT_MS);
}

const currentDirectory = () => {
  try {
    return process.cwd();
  } catch {
    return null;
  }
};

const entry = {
  time: new Date().toISOString(),
  case: caseName,
  args,
  stdin: stdin.text,
  stdinEnded: stdin.ended,
  script: process.argv[1] ?? null,
  cwd: currentDirectory(),
  env: Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key] ?? null])),
};
// On Windows a path that starts with separators, such as \logs\x or a share path, is absolute to Node but does not start with a drive letter.
const hasDriveLetter = (path) => process.platform !== 'win32' || /^[A-Za-z]:[\\/]/.test(path);
// The log holds whole payloads, so a file this script creates is readable by its owner only, where the system keeps file modes.
const appendEntry = (path, value) => appendFileSync(path, JSON.stringify(value) + '\n', { mode: 0o600 });
function writeLog() {
  const fallbackPath = join(tmpdir(), 'reimagine-probe.jsonl');
  const logPath = process.env.PROBE_LOG;
  if (!logPath) return appendEntry(fallbackPath, entry);
  let firstError;
  try {
    if (!isAbsolute(logPath)) throw new Error(`PROBE_LOG is not an absolute path: ${logPath}`);
    if (!hasDriveLetter(logPath)) throw new Error(`PROBE_LOG does not start with a drive letter: ${logPath}`);
    return appendEntry(logPath, entry);
  } catch (error) {
    firstError = error;
  }
  try {
    appendEntry(fallbackPath, { ...entry, logError: firstError.message });
  } catch (error) {
    throw new Error(`${logPath}: ${firstError.message}; ${fallbackPath}: ${error.message}`);
  }
}
try {
  writeLog();
} catch (error) {
  // A stderr the host closed must not end the probe before it prints.
  await new Promise((resolve) => {
    process.stderr.on('error', resolve);
    process.stderr.write(`probe: could not write the log: ${error.message}\n`, resolve);
  });
}

const { out, exit = 0 } = OUTPUTS[caseName] ?? {};
const finish = () => process.exit(exit);
if (out === undefined) {
  finish();
} else {
  process.stdout.on('error', finish);
  process.stdout.write(JSON.stringify(out) + '\n', finish);
}
