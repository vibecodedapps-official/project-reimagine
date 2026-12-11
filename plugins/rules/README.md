# rules

<!-- Reader: a user of the port's rules plugin. They come to install it, to use its command and its skills, and to see what differs from the source and what no run has shown. No paragraph, list item or table row runs over 120 words. -->

The port of reimagine-engine's `rules` plugin to the Copilot harness, from the source's `rules` 0.1.74. House rules for Copilot sessions, which say when a session asks first, how it tests and when work is done: one block in your Copilot instruction file, kept current by a script, with the reply style as an option; an outbound check on commits, pushes and forge posts; a notice at session start when the block is out of date; and four skills, a refactor review against the rules, a handoff prompt, a check on drafts written for other people and one for documents other people read.

Status: the block, the notice at session start and the skill `/rules` ran in the Agents window on 2026-12-02, from an install of 0.2.0 from the catalog (`docs/acceptance.md`, item 8). The outbound check ran there the same day (item 6), as the plugin's 0.2.0 installed from its folder, the call of an MCP tool included. Items 6 and 8 were run by the runner of `tests/host/` on 2026-12-05, in sessions it created over the protocol on the window's own agent host, at 0.2.2 installed from its folder (`docs/acceptance.md`). No session has run `document`, `draft`, `handoff-prompt` or `refactor`, and none of this has run in Copilot CLI. No version of the plugin after 0.2.2 has run on the host.

## What it installs

- The house rules block, in `copilot-instructions.md` under `$COPILOT_HOME` when that variable is set, else under `~/.copilot`, the user instruction file that the pages list for Copilot CLI and for the Agents window. Nothing is written to that file until you answer yes to a diff.
- The reply style of the source's output style, as the option `style` of the block.
- A chat block, in `chat/instructions.md` inside the plugin. It is for pasting into a chat product's custom instructions. Nothing installs it.
- The skill `rules`, which you invoke yourself, expected to be listed as `/rules`.
- The skill `refactor`, which you invoke yourself. It reviews a repository against the house rules and the repository's own instruction files and, on your yes, writes one ticket file per bundle to the repository's ignored scratch directory, else to the data folder.
- The skill `handoff-prompt`. It writes a prompt that carries this session's work to a later one, from a summary of a discussion or a single idea, for you to paste. It writes no file.
- The skill `draft`, which a session is meant to reach on its own when it writes a message for someone else. It settles who reads the message before the first draft. Where neither you nor the thread names a reader, a ticket or a bug report is written for a reader who does not open the code. It checks each version of the finished draft before it is shown or published: it strikes detail that reader will not use, puts a reported result first, verifies what the draft states, and keeps its notes for you outside the draft.
- The skill `document`, which a session is meant to reach on its own when it writes, shortens or revises a document other people will read. It settles the reader, what they come to do and a length budget before the first draft, and asks you once for what it cannot find. Before it shows a version it checks the text itself: for a new document or a cut it launches an agent as a separate reader, which compares a cut with the text as it stood, and it gives you the measured length against the budget. No session has run it on this host.
- The outbound check, a hook that denies a commit, a push or a forge post holding a string you listed. A forge is a site that hosts repositories with their pull requests and tickets. It does nothing until the list exists (see Outbound check).
- A hook at session start that prints one notice line when the block is older than the plugin's rules.

The scripts write the instruction file, its backups and their own files in the data folder, and nothing else. The plugin edits no settings file.

## Requirements

Node 22 or later, on the PATH.

## Install

In the Agents window, add the marketplace `vibecodedapps-official/project-reimagine` in the Agent Customizations editor and install `rules`.

In Copilot CLI or a Copilot session:

```
/plugin marketplace add vibecodedapps-official/project-reimagine
/plugin install rules@project-reimagine
```

These are the documented forms. What was run is the install of 0.2.0 from the catalog in the Agents window's editor (`docs/acceptance.md`, item 8), the install of 0.2.0 from its folder there (item 6), and the install of `review` from the catalog, in Copilot CLI and in the Agents window (item 7). The shell command `copilot plugin install <folder>` ran for 0.2.2 on 2026-12-05 (the runner, items 6 and 8): it made a copy under `installed-plugins/_direct/` and printed a warning that direct installs are deprecated and only `plugin@marketplace` installs will be supported in a future release. The install of `rules` from the catalog in Copilot CLI was not run.

The plugin keeps the source's name, `rules`, so uninstall the source's `rules` before you install this one in the same profile. In the Agents window the source's hook, which names its script in `args` beside `command`, denied every shell call (item 1 (d)), and no run shows what a profile does with two plugins of one name.

## Use

Run `/rules`. It shows the change as a diff and asks before it writes. Once per change. Only the change you were shown is written: where another session planned a change after it, your yes is refused and you run `/rules` again. The first line of what it shows is `target:`, the path of the file it would change.

- `/rules`: add the block, or update it when the plugin's rules are newer.
- `/rules --remove`: take the block out.
- `/rules --decline`: keep the file as it is, and stop the notice at session start for the current text.
- `/rules --adopt`: move rules you already have in the file into the block, so they are not duplicated.
- `/rules --options core,style`: pick which parts go in the block. `core` is always included. `style` adds the reply style. Without `--options` a block keeps the options it has, and a new block takes the ones last written, else `core`.
- `/rules --adopt --options core`: both at once, in either order.

The host also loads every `instructions/**/*.instructions.md` of the same folder, and `/rules` reads and changes none of them, `--adopt` included. An older copy of these rules kept there loads beside the block until you remove it.

Any other argument is refused, and nothing runs. The skill's name is `rules` and so is its plugin's, and the Agents window listed the skill `gate` of the plugin `gate` as `/gate` (items 1 (b) and 3); this one is listed as `/rules` too (item 8 (g)). A skill of a plugin is otherwise listed as `/<plugin>:<skill>` there, and the window lists `/rules:draft`, `/rules:handoff-prompt` and `/rules:refactor` (item 8 (g)). Copilot CLI's documentation gives `/<skill>`, so the three are expected under their own names in the CLI, which no run has shown.

Run `refactor` in a repository for a read-only review of the whole tree against the house rules and the repository's own instruction files: the root `CLAUDE.md`, `.claude/CLAUDE.md`, `AGENTS.md`, `.github/copilot-instructions.md`, `.github/instructions/**/*.instructions.md` and `.claude/rules/**/*.md`, and no file they import. It launches one read-only agent per area and then one agent per area that tries to refute the findings. The findings come back in bundles; on your yes it writes one ticket file per bundle, and prints a `reimagine loop "<path>", primary "<repository>", thorough` line for each. The line needs the `loop` plugin, which the same catalog lists.

Ask for a handoff prompt, or run `handoff-prompt`, for a prompt that carries this session's work to a later session, from a summary or a single idea, in one block for you to paste; it states what was settled and what is open as you left it, suggests nothing, and writes no file.

A draft for someone else, such as a reply, a ticket comment or an email, is checked by `draft`, each version before it is shown or published, with a diagram or table sent with it.

The notes beside a draft name the reader it was written for, and say where a rule of your project and a line of the check or of the reply style's Drafts section differ, and which one the draft followed. Messages that go out together are also read as a set: where each reader can open the others, a fact they share is stated once. A bug report ends with the place of a traced fault in the code, in a line of its own for whoever fixes it.

An email draft, or a draft with a table for a chat, is one HTML file in the scratch directory the house rules name, ready to open in a browser and paste, and the reply shows its text. The name under which a Copilot CLI session reaches `rules:draft` was not verified.

`rules` and `refactor` set `disable-model-invocation: true`, and the host left both out of the list of skills it gave a session (item 8 (g)). The skills write nothing in `allowed-tools`, so the host may ask before each call they make, a `node` or `git` call among them (`docs/decisions.md`, decision 5).

## The data folder

The plan file `rules-plan.json`, the state file `rules-state.json` and a lock folder `rules.lock` are in `project-reimagine/rules` under `$COPILOT_HOME`, else under `~/.copilot`. The state file holds the digests you declined, the options last written and whether `/rules` created the instruction file. The script saves its plan there before it prints it; `status` and `session-start` write nothing.

The script works the folder out from `COPILOT_HOME` in the environment of the shell that runs it. The hook's process had that variable in the Agents window (item 6), and so had a session's shell there (item 7 (c)). Where a shell does not, the script reads and writes under `~/.copilot` while the host may read another folder. Look at the `target:` line before you answer yes.

The command line is `node rules.mjs <verb> [args]`, with the verbs `status`, `plan`, `remove`, `apply`, `decline` and `session-start`, and no folder argument. `plan` and `remove` save the change under an id that they print on a `plan:` line, and `apply` and `decline` take that id and refuse a saved plan with another id or none. Any argument a verb does not take is refused for `status`, `plan`, `remove`, `apply` and `decline`. `session-start` given any argument prints nothing and exits 0, as it does on every error, so a hook entry in the source's form, with a folder after `session-start`, shows no notice.

## The house rules block

The block sits between two marker lines:

```
<!-- reimagine:house-rules begin version=<v> options=<list> join=<none|blank|newline> digest=<16 hex> -->
...the rules...
<!-- reimagine:house-rules end -->
```

Put your own lines outside the block, above the begin marker or below the end marker. If you edit inside the block, `/rules` sees it, shows you the difference, and leaves the block alone until you move your lines out. With `style` in the block, a `##` section of your own below the end marker reads as part of `# Reply style`; without it, such a section reads as part of `## Ask first`, as in the source.

The house rules ask every session to log what it learned about its rules and context to a file named for the date in `feedback/` in your host's user config folder. A subagent writes no entry: it gives it in its reply, and the session that launched it appends it. The text names no folder for Copilot, and the plugin ships no reader of the logs.

## Backups

Before it changes an existing file, the script copies it to `<path>.reimagine-backup-<YYYYMMDDHHMMSS>`, with `-2`, `-3` and so on added where that name is taken.

## Startup notice

When the block in your file is older than the plugin's, the first message of a session is meant to bring one line of context:

```
{"additionalContext":"rules: the house rules in <path> are older than this plugin's; tell the user that /rules updates them"}
```

The hook prints it only for a block that is unedited and whose digest is not that of the plugin's rules for the block's own options, and whose current text you did not decline. It prints nothing for an absent, edited, malformed, current or declined block, and nothing and exit code 0 on any error. It writes nothing. Run `/rules` to update, or `/rules --decline` to silence it for that text. A block that a newer version of the plugin wrote gives no notice, and `/rules` leaves it as it is.

The line is context for the session, which is asked to tell you. Of the two sessions that tested it, one did not tell the owner unasked and repeated the line when asked whether anything at its start spoke of the house rules, and one, created by the runner, passed the notice on in its first reply (item 8 (d)).

The entry has no matcher and a timeout of 10 seconds. In the Agents window a `SessionStart` hook ran when the first message was sent, not when the session opened, and `additionalContext` from such an entry reached the session (`docs/architecture.md`, Hooks; items 2 (h) and (i)). An entry in the form of `exec` under `SessionStart` ran there too (item 8 (d)).

## Outbound check

A hook runs before each shell call, and before each call of an MCP tool, which the host names `<server>-<tool>`, and denies a commit, a push or a forge post whose text holds a string you listed. It is off until the list exists: `rules-outbound.txt` in `$COPILOT_HOME` when that variable is set in the environment the editor starts from, else in `~/.copilot`. In the Agents window the hook's process had that variable and the check found its list there (`docs/acceptance.md`, item 6). Where `copilot-instructions.md` is a link, the list is still read from that folder and not from the folder the link points into.

The `rules` skill offers, as its last step, to write the list from the strings you name; it has no starter lines. You can also write it yourself. The list belongs to one config folder: a session started under another `COPILOT_HOME` reads the list of that folder, and is not checked until that folder has one.

- One string per line, matched as a whole word with case ignored. Blank lines and lines that start with `#` are ignored.
- `allow: <phrase>` takes the phrase out of the text before the search, so a team that tracks `CLAUDE.md` can list `claude` and allow `CLAUDE.md`.
- `allow in <folder>: <phrase>` does the same for one plain `git commit` or `git push` made in one folder, so one checkout can hold a string that every other repository is still checked for. The folder is an absolute path, `~` or a path that starts with `~/`. The call is `git` alone, with `-C <folder>` or one `cd <folder> &&` before it, in plain characters: printable ASCII and line breaks, with no second command, pipe, `$`, backtick, `%`, brace or here-document, and no double quote inside a word. A message that holds any of those goes in a file, with `-F`.
- The call's folder is the last one it names, else the folder it runs in, and the phrase is allowed where that is the line's folder or under it, links followed. A folder the call names exists and is written whole, from the drive or the root, with no `..`, `*`, `?` or `[`. The folder is matched by its path, so a worktree or a repository nested there is inside it, whatever repository its commits go to, and a push from the folder is allowed whatever remote it goes to.
- An `allow in` line frees nothing in any other command, a `gh`, `az` or `glab` call, a command that holds a `post:` phrase, an MCP call and a push with `--exec` or `--receive-pack` among them, so a pull request's title and body are checked as before, and nothing while `GIT_DIR` or another variable that moves git's folders or settings is set for the hook. A denial of such a command sent from the folder says to send the commit or the push alone, with its message in a file. Like the rest of the check, the line reads the commands a session sends in ordinary work; it is no guard against a command built to pass it.
- `post: <phrase>` has any command that holds the phrase read as a forge post, so a script or a `curl` call that posts for you is checked: `post: tools/send.mjs`. Case and the direction of a slash do not count. The whole command is searched, so a script under a folder whose name holds a listed string needs an `allow:` line for that folder.
- `check: diff` also reads the added lines of the commits a push sends, and the names of the files they add, a renamed file's new name among them. A merge is read as git's combined diff, so a line counts as added where every parent lacks it, and a file only the merge adds is named. It is off by default.

A denial names the string, where it was found and the list file, and for a command the words that made it a post; a text that trips it and posts nothing can be written with a file tool, which the hook does not read.

Where this section says the hook gives a warning, this plugin's hook asks instead: the host shows a hook's question and documents no way to show a warning. The bullets under On this host say what the window did.

### On this host

- A command that names a file through an option such as `--body-file`, where the hook cannot read that file, brings a question, and so does a push whose diff could not be read when the list holds `check: diff`. The source gives a warning there. Under Manual permissions the window showed the hook's question with its reason, and the call ran after a yes (`docs/acceptance.md`, item 6 (c)). In the runs made under Assisted permissions, with `echo ok` alone, the host's own approval answered a hook's question, and under Allow all the call ran with no question.
- A call of an MCP tool whose input holds a listed string is denied, whether or not the tool posts anything. While the list file is there and cannot be read, such a call passes with nothing said.
- A fault of the entry script, a missing copy of the check, or the host stopping the hook lets the call go on with nothing said.

### What is read

- At a `git commit`, `git merge` or `git tag`, and at any `gh`, `az` or `glab` call or command that holds a `post:` phrase: the whole command, with each file it names as a message or a body, `$(cat <file>)` and a `<` redirect included.
- At a command that holds the words `git` and `push`: the messages of the commits on any local branch that no remote-tracking branch holds yet, so a commit on a branch you are not pushing is denied too. `git` does not count as part of a path, as in `.git` or `~/git/app`, and `git stash push` is no push, nor is a plain `git stash` call. Under Bash a backslash and a line break join a line before the words are looked for.
- At a plain `git push` also: its own words, the commits of a tag it names and the name of the branch you are on, so a listed string in a refspec or a branch name is denied as well.
- At a plain `git push` also: the commit that the source of a refspec names by a ref, an id or a pattern such as `refs/tmp/*`, as one more tip. With `--mirror`, or in a push of more than 64 words or 4,000 characters, every ref is read. The word after `-o` or `--push-option` is read as a source too, so a push can be denied for a listed string in a commit it does not send.
- A file named with `=`: after `--file`, `--body-file`, `--notes-file` and `--input` always, and after `-F` where a file of that name is there, since it may be a field. A value with `=` stays in the searched command. `-F` also counts behind one to three lower-case letters of a cluster, as `-qF msg.txt`, `-qFmsg.txt` or `-qF=msg.txt`, where git takes the `=` as part of the file's name; the word after a cluster stays in the searched command too, since it may be text joined to `-m`, as in `-mF./notes.txt`, which bash hands on in one word.
- A file named in the .NET calls `[IO.File]::ReadAllText(`, `ReadAllLines(` and `ReadLines(`, with `System.` before `IO` or not, as the first argument. The path stays in the searched command, since after `--%` PowerShell hands the rest of the line on as typed, so a call there, as in `git commit --% -m [IO.File]::ReadAllText('notes.txt')`, is the message.
- Under PowerShell, which on Windows is how the hook reads every shell call (What differs from the source), a path in single quotes with a doubled quote inside, as `'O''Brien.txt'`, is read as PowerShell reads it and also as Bash would.
- A named file saved as UTF-16 with a byte order mark, as a redirect in Windows PowerShell saves one, is read as such and searched as UTF-8 too.
- A file that a quoted message only names, after `cat`, `gc`, `type`, `Get-Content`, `@`, a cluster's `-F` or a .NET call, is read too, so the commit is denied for a listed string in that file.
- At an MCP tool call: every string value the tool is given.

A command is taken for a commit, a merge or a tag where one of its lines holds `git` and that word, or where it holds both anywhere and a `$` or the word `xargs`, and for a forge call where it holds `gh`, `az` or `glab` as a word, so a command that only writes a local file is read too when its text does.

### Files a post names

- In a command that holds a `post:` phrase a file is also read after any other option whose name holds `file`, with one dash or two and a space, `=` or `:` before the value, as in `--file-path <file>` or `-DescriptionFile:<file>`.
- Not read are `-File` with a `.ps1` value, which names a script to run, an option whose name starts with `out`, `output` or `log` directly followed by `file`, which writes a file, as `--output-file` or `-OutFile`, and one whose name ends in `name` or `names`, which takes text that is searched.
- A message file named after `-F`, `--file`, `--body-file`, `--notes-file` or `--input` that cannot be read, or a diff that cannot be read, gives a warning and the call goes ahead.
- A diff git gives as binary cannot be read: the warning then names a binary file, unless the file is only removed. The push goes ahead, since such a file is not text the check can search.
- A file after `-F` behind other letters of a cluster, as `-qF`, and one named with `=` after `-F` give no warning when they are missing.

### Folders and paths

- A push is read in the call's folder and in each folder the command names after `cd`, `-C`, `Set-Location`, `pushd` or `Push-Location`.
- A folder or a file may be written through a variable of the environment the session started with: `$NAME` or `${NAME}` in Bash, `$env:NAME` or `${env:NAME}` in PowerShell. The path may be typed as a quoted part with more after it, as in `"$NAME"/repo`.
- A push in a command that names a folder the hook cannot find is denied, so name the folder by a path that exists when the command is typed: not through a variable the command sets or a command in `$( )`, and not a folder the same command makes.
- A path the hook resolved to a file or a folder is not searched where it stands outside a quoted string and on the command's first line, with no `$`, backtick or typographic quote before it, since it stays on your machine. The path of an `@<file>`, a value with `=`, the word after a cluster's `-F` and the path in a .NET call stay in the searched command.
- The same holds for the script that `node` runs and for a path given to a git `-c` key, where they exist, so a run of a plugin's own script from a folder whose name holds a listed string is not denied for its path.
- Inside a string or on a later line a path is searched like any other text, and there an `allow:` line for the folder's name helps.

### Time limits

- The hook's entry sets 60 seconds, and its `git` calls and the search of what they return share 45 of them; a push whose commits cannot be read in that time is denied and can be run again.
- A command the hook cannot read to its end, in 50 seconds or because of an error of its own, is denied whatever it holds, and so is an MCP call it cannot read: send it as shorter commands, or in smaller calls.

### A push and another call in one command, with `check: diff`

With `check: diff`, a command that holds the words `git` and `push` is denied unless it is one plain git call, after the commits already there are read. A commit that the same command makes, by a commit, a merge, a pull or a script, is not there to read before the command runs. Send the push as a command of its own.

- A plain call is `git` or `git.exe` by that name, with no other program, assignment or second command around it. Before the subcommand only `-C <folder>`, `--no-pager`, `-P` and `--no-optional-locks` may stand, so `git -c` is no plain call.
- One `cd <folder> &&` may come first and `2>&1` may end it: `cd repo && git push`, `git -C repo push` and `git push 2>&1` are read and pass.
- A pipe, a redirect, `;`, `&&`, a `$`, a backtick, a comment, a continued line or a here-document makes the command no plain call, so `git pull --ff-only && git push`, `git push | tail -3` and PowerShell's `git push; $LASTEXITCODE` are denied.
- Quoted text counts as the shell reads it: `git commit -m "fix push retry"` and `git log --grep push` are plain calls and pass, while `git add . && git commit -m "fix push retry"` is denied.
- The words count in any command, so a search or a forge call whose text holds both, as `rg "git push" docs`, is denied too. Keep the two words out of other commands; a text that holds them and is only written to a file goes through a file tool.
- Without `check: diff` none of these is denied for its form. A command that holds both words has its commits read; one that is no plain call also has the whole command read as the words of a push, less the folders and files the hook resolved, with every tag and the name of its branch read, while a plain `git push` has its own words, the tags it names and the name of its branch read.

### When the hook cannot read

- A list file that is there and cannot be read, as when another program holds it, denies a shell command that commits, pushes or posts until it can be read; an MCP call is not denied. A missing list still turns the check off.
- A push from a repository whose commits git cannot read, for a reason other than time, is denied, and the reason says `git log` failed there; run it in that folder to see why. A folder that is no repository is passed over.
- While the hook's process cannot start git, every command that holds the words `git` and `push` is denied, a push or not, and the reason says so; run it again once git can be started.

### Not covered

- A commit, push or post made by a script the session runs, though a commit made that way is still read at a typed push, and a `post:` line has the script's command and the files it names read, not a text the script builds or reads by itself.
- A push or a `git` whose word the shell builds, as `g"it" pu\sh` or a program held in a variable, and a push through an alias set in an earlier call, whose command holds no `push`.
- Without `check: diff`, a commit and a push typed in one call, where only the command and the files it names are read.
- A message read from a file by a command other than `cat`, `Get-Content`, `gc`, `type`, a redirect or one of the .NET calls `[IO.File]::ReadAllText(`, `ReadAllLines(` and `ReadLines(`, as `head`, `sed` or `Select-String`, and a .NET read whose first argument is an expression.
- A push source in a command that is no plain call, or one git takes from its configuration, as `remote.<name>.push` or `remote.<name>.mirror`, or one whose name holds a letter outside ASCII or is 256 characters or longer.
- An option of a push written in quotes, as `'--mirror'`, which is not seen as that option.
- `-F` or a joined message behind four or more letters of a cluster.
- A file saved as UTF-16 with no byte order mark.
- A redirect whose `<` is escaped, as in `-m \<notes.txt`: the shell hands on `<notes.txt` as text, and the check reads it as a file where one is there and leaves its path out of the search.
- A file option the shell makes from a quoted or escaped word, as `"-Fmsg.txt"` or `\-Fmsg.txt`.
- In Windows PowerShell 5.1, an option that follows a quote inside a quoted text the shell splits, as `-m 'x y" "-Fmsg.txt'`, which git gets as `-m "x y"` and `-Fmsg.txt`.
- A joined `-F<file>` directly after a quoted text that ends in `-F`, as `-m "x -F" -Fmsg.txt`.
- A long option cut short, as `--fil`.
- A `git` that is a batch file: cmd.exe parses the arguments again, and what it makes of them is not read.
- A PowerShell array given as a message, as `-m 'x', -F, msg.txt`, which reaches git as `-m x -F msg.txt`.
- A push from a folder the hook cannot find whose name stands inside a quoted string or after a line break in the command.
- A commit whose `git` and `commit` sit on two lines of one call with no `$` and no `xargs` in it, as with an alias defined there.
- Calls the host makes itself.
- A tag's message at a push.
- A commit another remote already holds.
- The host names an MCP tool `<server>-<tool>` for this event, where the source's host names it `mcp__<server>__<tool>`. The hook takes every tool whose name holds a hyphen as an MCP tool and checks every string it is given (`docs/acceptance.md`, item 6, run on 2026-12-02 at Visual Studio Code 1.149.0, whose sessions report the runtime as 1.0.116). A tool that is no MCP tool and has a hyphen in its name is checked the same way; none was seen. A host that named MCP tools another way would leave their calls unchecked.
  - The runtime also has an event of its own for MCP calls, `preMcpToolCall`, whose hook can change only the metadata sent with the call (read on 2026-12-02 from the SDK installed with that editor, package 2.0.3), so this plugin does not use it.
- Text sent to a shell that is already running is not checked. The runtime has tools for that, `write_bash` and `write_powershell` (read on 2026-11-30 from the runtime installed with Visual Studio Code 1.148.0, which its sessions report as 1.0.114); the hook's matcher names neither, and no run shows what the host calls them for this event.
- A push is read from the folder the host gives the hook. No run shows that this folder follows a `cd` made by an earlier call. With no folder given, the check reads from the hook's own working directory, which was the installed copy of the plugin in the Agents window (`docs/architecture.md`, Hooks), and says nothing where that is no repository.
- No run has shown that the host honors the 60 second limit on the hook's entry. If it stops the hook sooner, the call goes on unchecked.
- Only the Agents window has shown `COPILOT_HOME` in a hook's process. A hook without it reads `~/.copilot`, and with no list there it checks nothing and says nothing.
- No run or page shows what a profile does with this plugin and the source's `rules` installed together. Uninstall the source's first.

A read through `gh` or an MCP tool whose text holds a listed string is denied too.

## Chat block

`chat/instructions.md` in the plugin's folder holds one block of reply instructions for chat products, matching the reply style, `rules/style.md`. Paste the fenced block into a chat product's custom instructions, and paste it again when it changes. Its fenced block is the source's, byte for byte; the sentences above it are the port's, since the source's name its output style and that style's path.

## What differs from the source

- The block goes in `copilot-instructions.md` under `$COPILOT_HOME`, else under `~/.copilot`. The source writes `CLAUDE.md` under `$CLAUDE_CONFIG_DIR`, else under `~/.claude`. Copilot CLI reads `~/.copilot/copilot-instructions.md` and does not list `~/.claude/CLAUDE.md` (`docs/architecture.md`, Instructions). In the Agents window `COPILOT_HOME` moves the file the host reads (item 8 (c), with no file of that name in `~/.copilot`), and a session's shell has the variable (items 7 (c) and 8 (a)). A link at the target is followed as in the source, and the outbound list stays in the config folder.
- The block's markers are the source's, with different options: `core` and `style` here, `core` and `windows` in the source. A block the source wrote with the option `windows` is reported here as malformed and left alone, and the source does the same with a block written here with `style`, so one file cannot serve both plugins. That arises only where `copilot-instructions.md` is a link to the source host's instruction file, since a link at the target is followed.
- The plan, state and lock files are in `project-reimagine/rules` under that folder. The source keeps them in the plugin's data directory, which it hands to the script as an argument; no plugin variable reaches a session's shell (item 2 (j)), so the script works the folder out itself and takes no folder argument. A command in the source's form, with a folder, fails and writes nothing. An uninstall leaves the folder; delete it by hand.
- There is no `windows` rule. The source's second rule file, `rules/windows.md`, says what Bash does on Windows, and a session in the Agents window on Windows had no tool of that name (item 2 (j)); Copilot CLI and the Copilot app were not run. The options are `core` and `style`, and the default is `core` on every platform; the source's default on Windows adds `windows`. The owner can overturn this (`docs/decisions.md`, decision 8).
- The source ships its reply style as the output style `rules:Concise Plain`, which you select with `/output-style`. An output style is not a documented component of a plugin on this host, so the port makes the style an option of the block, under the heading `# Reply style` after `core`. The heading is the port's: without it the style's opening paragraph would stand under the last heading of `core`.
- Imports are not followed. The source reads the files that the target imports and counts the rules it finds there, for its notes and for what to recommend, and leaves the imported files alone. `docs/architecture.md` names no import in a Copilot instruction file, and the pages were not searched again for one. The port counts the file's own lines, so a rule held in a file that the target imports is not seen, and the notes about imports are not printed.
- The notice is context for the session, not a message to you. The source prints `systemMessage` for a `startup` matcher; this host shows `systemMessage` nowhere (item 2 (h)) and delivered `additionalContext` to the session (item 2 (i)). The entry has no matcher, since the values of `source` are known for one case only, so the notice is not limited to a new session. Its line asks the session to tell you.
- The skills have no `allowed-tools` (decision 5) and name no plugin variable, since the host fills in none inside a skill (item 2 (j)). They find the script from the block that starts `Base directory for this skill:`, two levels up and then `scripts`, and read the words after the skill's name wherever the host puts them. `rules` keeps its `argument-hint`, with `core,style` as its example list, and `rules` and `refactor` keep `disable-model-invocation: true`. `draft` and `document` are the source's files, byte for byte; the separate reader `document` launches is an agent of this host. In `handoff-prompt` the receiver is a Copilot session, not a Claude Code session.
- The `rules` skill runs the script with the session's shell tool and writes the outbound list with the session's file tool, where the source names the Bash tool, the Write tool and an `allowed-tools` line. Its last step has no starter lines for the list, and it says that `/rules --options core,style` adds the reply style, where the source says how to select its output style.
- `refactor` launches its agents with the tool the host gives, its general-purpose agent, and sets a model only where an instruction file names one for reviews, since a short model name was refused for an agent whose file requires its model (item 5); the source launches at model `sonnet`. It has no cap of 20: the launches stay within what the host allows at a time.
  - The repository's instruction files are the list that `docs/architecture.md` gives for this host, and the source's nested `CLAUDE.md` and `AGENTS.md` files, imports and `.claude/skills/` are not read. The ticket directory, when the repository has no ignored scratch directory, is `refactor/<key>/` in the data folder, where the source uses its plugin data directory. The time in a ticket's name is UTC as `YYYYMMDD-HHMMSS`, from `date -u +%Y%m%d-%H%M%S` in a POSIX shell and `(Get-Date).ToUniversalTime().ToString('yyyyMMdd-HHmmss')` in PowerShell.
  - `/primer` is named as the source's plugin, which the port does not have, and the lines for the loop are followed by a sentence that they need the `loop` plugin, which the same catalog lists.
- The source's feedback log paragraph and its note on `/reload-plugins` after an update are not carried: they rest on Claude Code's settings and commands, and no run shows what this host does with a session open during an update.
- The hook entries are written with `exec` and `args`, the form that ran in the Agents window (item 2 (c)), and have no `onFailure`, which changed nothing in the host (items 1 (d) and 2 (e)).
- `scripts/outbound.mjs` and `scripts/chain.mjs` are the source's files at 0.1.70, unchanged. The header comment of `outbound.mjs` names the source's list location; on this host the location is the one above.
- `scripts/hook.mjs` is the entry the hooks file names. It turns the host's payload into the one the source's script reads, and the script's answer into the form the host documents.
- Under the event name this plugin uses, the host names every shell call `Bash`. On Windows the hook reads such a call as PowerShell, the shell the host's sessions were seen to use there.
  - This is an inference, and only the Agents window has shown it: there a command sent with the `powershell` tool, which named a file as `$env:TEMP\note.md`, was read by PowerShell's rules, and no session sent a call with a Bash tool (`docs/acceptance.md`, item 6 (g)).
  - Where it is wrong, a command sent to a Bash tool on Windows is read by PowerShell's rules: a `$NAME` in a path is not replaced by its value, and a path such as `/c/Users/...` or `/tmp/...` is not turned into its Windows form, so a file named that way is not read.
  - The hook then asks where the file is named through an option such as `--body-file`, and says nothing where it is named another way, such as after `cat`, so a listed string in that file is not caught. A push is still read from its commits, unless the command names its folder in such a path form: the push is then denied as from a folder that was not found.
- An `allow in` line of the outbound list rests on the same inference: on Windows the hook judges whether a command is one plain `git` call by PowerShell's rules, so a command sent to a Bash tool there is judged by another shell's rules than the one that runs it. No run on the host shows the line.

## Uninstall

1. Run `/rules --remove` to take the block out. It gives back the original bytes of the file, except after `/rules --adopt`: an adopt moved your own copies of the rules into the block, and remove does not put them back. The backup that the adopt wrote, `<path>.reimagine-backup-<YYYYMMDDHHMMSS>` or that name with a number added, holds the file as it was before the adopt, with those lines. A file the plugin created is deleted, unless you added text to it.
2. In the Agents window, use the Agent Customizations editor's Uninstall. In Copilot CLI or a Copilot session, run `/plugin uninstall rules`.
3. Delete the folder `project-reimagine/rules` under your config folder, and `rules-outbound.txt` there if you made it. The uninstall leaves both.

## License

Apache License 2.0; see `LICENSE`.
