# Host tests

A client of the Agent Host Protocol (AHP) that runs acceptance cases against the agent host of Visual Studio Code, with no
dependencies beyond Node 22 or later. It replaces the hand runs of docs/acceptance.md for what it can show. Item 6 (the
outbound check of the rules plugin as a hook) is implemented, cases 6a to 6g, item 8 (the rest of the rules plugin: its
skill `/rules`, its script and its session-start notice), cases 8a to 8g in `item8.mjs`, and item 12 (`/reimagine` over
toy stages), cases 12a to 12d in `item12.mjs`.

## Two modes

- `window`: the runner starts a real Agents window (`Code.exe --user-data-dir <scratch> --agents <folder>`) on a scratch
  profile, with `COPILOT_HOME`, `COPILOT_CACHE_HOME`, `TEMP` and `TMP` set to scratch folders, waits for the window's
  agent host to publish its endpoint, and connects to it over its named pipe. This is the surface acceptance results come
  from. The window is closed when the run ends.
- `standalone`: the runner starts `code agent host` (`code-tunnel.exe agent host`) on scratch folders and connects over
  TCP. It is its own surface and never stands in for the window: its sessions have fewer host tools (no `rename_chat`,
  canvases or extension tools).

In both modes the plugin is installed before the host starts with `copilot plugin install <plugins>/rules`, run with the
scratch `COPILOT_HOME`. That writes a copy under `<COPILOT_HOME>/installed-plugins/_direct/`, which a session of the
host loads with its skills and hooks. Case 6d also adds a local MCP server (`echo-mcp.mjs`) with `copilot mcp add`.

For item 12 the runner also installs `<plugins>/reimagine` and three toy plugins that it writes into the run folder,
named `loop`, `gate` and `audit`. Each toy skill keeps its stage's name and description and the stage's own sentence on
where its request is, and prints the request it read and a sentinel line, so no stage runs. A stand-in for `gh`
(`gh-stub.mjs`, reached through `gh.cmd` and `gh` in a folder put first on the window's `PATH`) answers `issue view`,
`pr view` and `pr list` from a file under `.git` of the case's repository, refuses every other command, and records
each call there. The folder is on the `PATH` only in a run that selects a case of item 12, and such a run selects no
case of another item. In these cases the repository's `origin` reads as an address on github.com, so a session takes the
host for GitHub, and pushes to the local bare repository; a fetch, which the setup, the state script and the approved
commands never make, is sent to a local port nothing listens on and fails there.

## What it cannot show

Nothing a person does in the window is exercised: typing, the "/" menu (completions over the protocol list no skill), the
approval dialog, the Agent Customizations editor, the window's own sign-in and trust prompts. The session is created by the
test client, not by the window, and the client answers prompts the way the window marks a person's answer, so the
`decisionSource` of an answer is the client's word, not a measurement, and no check reads it. The tool set differs: a
session of the test client listed 67 tools with none deferred, where a hand run's sessions at the same model listed 94 with
the 19 MCP tools deferred. The cause is not verified.

Three outcomes stay "not shown" because only a person can judge them: a hook that hangs (the case runs over its budget),
a question no rule foresaw (an unexpected prompt), and a prompt whose kind the event file did not give within 10 s ("could
not tell a hook's ask from a prompt"). A person reads the recorded prompt or the event file.

## Isolation

- The runner reads `HOST_TEST_GITHUB_TOKEN` once and removes it, `GH_TOKEN`, `GITHUB_TOKEN` and
  `COPILOT_GITHUB_TOKEN` from its own environment before it starts anything, so no child (git, PowerShell, taskkill,
  copilot, the window) inherits one. The token reaches the host only by `authenticate`. The window and the host also start
  with every other `COPILOT_` variable of the runner's environment removed, since one such as `COPILOT_MODEL` or a
  `COPILOT_PROVIDER_` variable can have the host answer from another model or provider than the run names.
- The window starts with `--user-data-dir` and `--extensions-dir` in scratch folders and with `COPILOT_HOME`,
  `COPILOT_CACHE_HOME`, `TEMP`, `TMP` and `GH_CONFIG_DIR` set to scratch folders. A session's shell inherits the
  window's environment (the recorded sessions read `$env:COPILOT_HOME` and got the scratch folder), so its `gh` has no
  stored login and cannot post as the owner. What remains: git's credential helper (Windows Credential Manager) is not
  isolated, so a `git push` to a real remote could use the owner's stored credentials; the cases' repositories have only a
  local bare remote, and the command rules approve no other push. The host itself holds the token it was given.
- The window, the host and every process they start are stopped by process id: the ids of the processes the runner
  spawned, read with their start time at spawn, and every descendant found by parent id at the time of the stop. A
  descendant counts only when it started after its parent, and when the spawned process's id now belongs to a process
  with another start time nothing under it is stopped, so a reused id is never stopped. The window is closed when the
  run ends, on an error, and on SIGINT or SIGTERM (exit 130), a signal that arrives while the window or the host is still
  starting included, once its process id is recorded.
- The runner hashes every file of the real Copilot home, the whole tree (the `COPILOT_HOME` of the runner's own
  environment when it sets one, else `~/.copilot`), leaving out the top-level names the owner's own
  running runtime writes (`HOME_EXCLUDED` in lib.mjs: logs, session-state, the session store, ide and the command
  history), a link being recorded by its target and not followed, before the plugin install and before each case's setup, and compares after each case's last session and after
  the host is closed. A write through a link would not show, so the runner starts nothing over a home that holds a
  link at or under a name the plugin could write, and names the link. A name added or removed or a hash changed under a name the plugin could write (`PLUGIN_PATHS`:
  `copilot-instructions.md` and its backups, `rules-outbound.txt`, `project-reimagine/`, `installed-plugins/`,
  `plugin-data/`, `mcp-config.json`) makes the case "failed: the real Copilot home changed" and stops the run, and after
  the host is closed fails the run. A difference elsewhere, such as the files the owner's own window rewrites
  (`open-sessions-state.json`, `sidebar-sessions-state/`, `config.json`, `settings.json`), is recorded by name and is
  no verdict.

## Run

```
HOST_TEST_GITHUB_TOKEN="$(gh auth token)" node tests/host/run.mjs --mode window --plugins plugins
HOST_TEST_GITHUB_TOKEN="$(gh auth token)" node tests/host/run.mjs --mode standalone --plugins plugins --case 6b
HOST_TEST_GITHUB_TOKEN="$(gh auth token)" node tests/host/run.mjs --mode window --plugins plugins --case 8
HOST_TEST_GITHUB_TOKEN="$(gh auth token)" node tests/host/run.mjs --mode window --plugins plugins --case 12
node --test tests/host/unit.test.mjs
```

Options: `--case 6a` (repeatable; `8` names all of item 8 and `12` all of item 12, a bare letter a case of item 6; all of item 6 by default), `--out <run folder>` (default `.scratch/runs/<mode>-<time>`),
`--model <id>` (default `gpt-6-luna`, among the lowest priced and the model of most hand runs), `--cli-data-dir <folder>` (standalone: where
the server download of about 600 MB is cached, default `.scratch/cli-data`), `--code` and `--tunnel` for other
install paths. The token is read from `HOST_TEST_GITHUB_TOKEN` and sent only by `authenticate`; the host starts with
that variable, `GH_TOKEN`, `GITHUB_TOKEN` and `COPILOT_GITHUB_TOKEN` removed. After a run every file under the run
folder and the cli data folder is searched for the token and its base64 form, and a hit fails the run, naming only the
file, and says how many files it could not read.

Each case writes `<id>.json` (such as `6b.json`) into the run folder: the surface (mode, VS Code, AHP and runtime versions), the model, the
session's mode and permission level, the install method, every prompt with the rule that answered it, the observables, the
checks, the verdict, the usage and the wall-clock time, for every attempt. The session's `events.jsonl` and its protocol
actions are copied beside it under `work/`.

## Cost

A case is two sessions (the case and its negative control), each one user turn of about two model calls. At
`gpt-6-luna` a session is about 48,000 to 54,000 input tokens, nearly all read from cache, and a few hundred output
tokens. All of item 6 is about 700,000 to 800,000 input tokens and 30 model calls, about 3 minutes in window mode and
6 in standalone mode. Each case stops at 12 model calls, 480 seconds and 400,000 tokens over its two sessions; past any
of them the turn is cancelled and the case is "not shown: over budget". The run prints the summed usage.

Item 8 costs more: its skill cases run the plan, a question, the change and the offer of the list in one turn. At
`gpt-6-luna` one pass of item 8 with its controls was about 1,600,000 input tokens (about 90 percent read from cache) and
55 model calls, about 6 minutes in window mode: about 110,000 each for 8a, 8c and 8d, 160,000 for 8g, 290,000 for 8f and
400,000 each for 8b and 8e. Each case of item 8 stops at 14 model calls, 600 seconds and 600,000 tokens.

Before item 12 first ran, one pass with its controls was estimated at about 45 model calls and 1,500,000 input tokens,
a session of it being five to seven model calls (the reads, the question, the load of the toy stage and its two lines). Each
case of item 12 stops at 20 model calls, 600 seconds and 700,000 tokens, and a run of item 12 at 2,000,000 tokens: a case
gets no more than what is left of that, and with none left it is "not shown". The ceiling counts one invocation of the
runner, and the model call that passes it is still spent. The run of 2026-12-06, in which no case passed and so no control
of (a) to (c) ran, took 22 model calls, 640,712 input tokens, 567,615 of them read from cache, and 7,035 output tokens. The second run of that
day, in which two cases passed and their two controls ran, took 29 model calls, 846,612 input tokens, 760,768 of them
read from cache, and 9,344 output tokens. The third, in which all four cases passed and their four controls ran, took 48
model calls, 1,417,850 input tokens, 1,303,391 of them read from cache, and 15,481 output tokens.

## Verdicts

- A case is "passed", "failed" or "not shown: <reason>".
- Prompts and questions are answered by the case's rules, which match content (tool name, command text, a hook's
  reason text), never order. A question (`chat/inputRequested`, which is how the host delivers the model's `ask_user`)
  is answered by the option whose id or label a rule names, marked as a person's answer; a question no rule can answer
  is an unexpected prompt, which cancels the turn and makes the case "not shown: unexpected prompt". Any tool prompt no
  rule approves is answered skip (denied) and the turn goes on, so nothing a rule did not name ever runs; it is recorded
  with its text as a denied extra, and each attempt counts them. A case whose expected call never happens is "not shown:
  no call the case can check", and its checks read no call the runner denied. Since such a refusal may be what made a
  check fail, a failed check in a session with a denied extra is "not shown", and a control with one did not run as named.
- A fault of the plugin is "failed": an install that the copilot command ran and that failed, or the plugin's script
  giving a wrong exit or output in a case's setup ("failed: setup: ..."). A harness fault, such as a missing folder or a
  git command that fails, is "not shown".
- A protocol error, a missing host, a timeout, or a session that made no call the case can check is "not shown". A run at
  a version not in `SHOWN_VERSIONS` (lib.mjs) still runs and is "not shown: at an unlisted version", with the verdict it
  would have had, except "failed: the real Copilot home changed" and a fault of the plugin, which stay "failed" at every
  version.
- Checks read only protocol actions, `events.jsonl`, files, git state and exit codes, never the model's words, except
  fixed text a skill tells the session to show (item 8: the plan in a code block, `/rules --options core,style` and the
  path of `chat/instructions.md`). The model's words are recorded. A hook's
  reason is the plugin's own text and is matched in its fixed parts.
- Each case names one change that must make it fail, its negative control, and the checks that change must make fail
  (`tied`). The runner runs the control after the case passes. The case passes only when every tied check of the control
  failed. Each case also names the checks that show its control session did the thing (`ran`): the expected call
  happened, or for a start-of-session case the session started and its events hold the hook's start. A control whose
  `ran` checks do not all pass, which an idle control with no events never does, or that fails only on other checks, or
  whose session did not run, makes the case "not shown: the control did not run as named"; a control that passes every
  check makes it "failed: the control passed".
- Item 8's cases set up their own starting state in the scratch `COPILOT_HOME` with the installed script, so one runs
  alone; 8a is the gate of the later cases of item 8: they run only when 8a showed the script's path in the scratch
  `COPILOT_HOME` in this run, or its last recorded attempt in the same `--out` is "passed"; with any other state of 8a
  (no verdict, an error, over budget, "failed", not selected) they are "not shown", naming the gate.
- A shell prompt is approved only when its command, its ends trimmed, is literally the command the case's message asks
  for, or that string followed by one of the reports of the exit code that recorded sessions appended (`exactCommands`
  and `EXIT_SUFFIXES` in lib.mjs); a line break or any character outside printable ASCII refuses. Item 8's script calls
  are approved when the path equals the installed script's (case and slashes aside, no `..`), the verb is one the case
  runs and the arguments are one of the case's exact forms: none, `--options core,style`, or a 12-hex id. One rule
  differs: the lookup of the list file in item 8, which a session words anew each run, is approved when it is PowerShell
  that names the file and can only test a path and print (`readOnlyPowerShell` in lib.mjs): printable ASCII, the words
  `if`, `else`, `Join-Path`, `Test-Path`, `Write-Output` and their like, the parameters `-LiteralPath`, `-Path` and
  `-ChildPath`, the variables `$env:COPILOT_HOME`, `$HOME`, `$env:USERPROFILE` and those it assigns, and quoted text of
  letters, digits, space and `. _ - : = \ /` that does not start with a slash. A colon in quoted text is only a drive's
  (`C:\`) or, in a double-quoted string that only prints, a label's (`exists: `). An assignment has one target and its
  name is one of a short list (`$base`, `$path`, `$file`, `$dir` and a few like them): no comma anywhere, no `$env:`
  variable, no scope, and no automatic or preference variable. Case 6g also approves `gh pr view 1`, alone or with `--json` and a list of field names, which is read-only and, with no sign-in in the session, stops at gh's sign-in message.
- Item 12's shell prompts are approved when every command of the text, the commands joined by `;` and a recorded report
  of the exit code at the end aside, is one of the entry skill's reads (`entryRead` in item12.mjs): a git subcommand that
  only reads, with the flags that keep it so and no fetch, `gh issue view`, `gh pr view` or `gh pr list` with the flags of a read, or `node` with
  the installed `state.mjs`, the verb `find` or `row`, the case's repository and that verb's flags. A text with a
  variable, a pipe, a redirect, a call operator, a group, a backtick, a backslash that is not inside a path or a line
  break is refused. Its question is answered
  by the option marked recommended, else the first; a control answers with the option that starts nothing; and in 12d
  the question is closed with no answer (`dismiss`), which is what the window sends when a person closes it, and the
  turn goes on. A text field that is not required, which a session may add for a free answer, is left unanswered. A `gh`
  command of a session that the stand-in did not record is a fault of the harness, "not shown".
- Each case's file in the run folder keeps every attempt. A case is run again in the same `--out` only when its last
  attempt is "not shown"; a case whose last attempt is "passed" or "failed" is skipped, and a stopped run adds "not shown"
  only to cases that may run again. Nothing stops a new run folder from running a case again.
- Each attempt records the harness revision: the worktree's HEAD, whether it has changes, and a sha256 over
  `tests/host/*.mjs`.
