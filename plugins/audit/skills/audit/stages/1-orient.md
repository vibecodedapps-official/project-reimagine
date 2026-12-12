# Stage 1: orient

The orchestrator runs this stage alone, first, for `command: run`, and for
`/audit:resume` when stage 1 is the first stage to rerun.
Step 0 runs before the baseline and writes only what it names.
A stop in step 0 ends the command with one message.
Step 1b takes the baseline before any other work on the repositories, so everything after it is covered by the stage's read-only check.

Scripts run as `sh "<scripts>/<script>.sh" <subcommand> ...` for the port's four scripts.
They run as `sh "<scripts>/forms.sh" run print <name> ...` for one of the twelve copies (SKILL.md, Commands).
Every forge read is one call of `forge.sh` or `forms.sh run`, alone in its shell call, never in a loop.
Forge output goes to a file through that call and never passes through the model.
A tool result cannot hold a large output, and the file tool would re-serialize it.

Every stop line below keeps its text byte for byte.
Add one plain sentence after it on what is wrong and what to change.
For example: "Bundle app has no base; add a base branch to it in the manifest."

## Steps

0. **Inputs, run directory and record.**

   a. **Tool check.** Run `jq --version`.
      When it fails, tell the user in plain words that `jq` is not installed, so these fail:
      - A GitHub pull request cannot be read (its fields are read with `jq`).
      - The open pull request check (`collisions.sh`) does not run.
      - The work-items file is not checked (`work-items.sh` reports `work-items: jq not found`).
      - Live results cannot be checked or imported (`live.sh`).
      Name the install: `winget install jqlang.jq` on Windows, `brew install jq` on macOS, the system package manager on Linux.
      Then go on.

   b. **Read the request and the manifest.** The invocation block's `request:` line gives the effort hint, the budget and model overrides (SKILL.md, Invocation block).
      The manifest gives `questions`, `claims`, `budget`, `max_agents` and `models`.
      A value from the request wins over the manifest's for the same key or the same role.
      Read nothing else from the request.
      Read the manifest when `manifest:` is not `none`.
      Relative paths in the manifest are relative to its own directory, and in the inputs to the session's directory.
      Under `/audit:resume`, ignore `manifest: none` and `inputs:` and rebuild both from the `source` key of the run's `manifest.json`.
      When the manifest file it names does not exist, stop with one line saying so.
      A resumed run has no budget (SKILL.md, Soft budget).
      A `budget` in the manifest or in the recorded request stays in `manifest.json` as it was and is not applied.

   c. **Merge the inputs into bundles.** Each `inputs:` token (SKILL.md, Reading the request) is merged into the manifest's `bundles[]`:
      - `PR <n>`, `#<n>` naming a pull request, or a pull request URL adds a bundle with that `pr`.
        Its `repo` is the one `in <path>` names, else the session's repository when it has a GitHub remote for that owner and repository.
        Else the manifest bundle with that remote.
        With none, stop: `no local clone for <id>; add it to the manifest`.
      - `branch <b> against <base>` sets `branch` and `base` on the bundle of that repository.
      - `tickets <id>, <id>`, an issue URL and `file:<path>` add tickets to the only bundle.
        With more than one bundle, ask once which bundle each belongs to.
      - A token ending in `.json` with no scheme prefix is the manifest itself.

      An input that disagrees with a manifest entry for the same bundle (another branch, base or pull request) stops the run, showing both values.

   d. **Normalize.** Validation messages name the key they concern.
      - Make every path absolute.
        Every `repo`, reference `path` and source of truth `path` is a git checkout: store `git -C "<path>" rev-parse --show-toplevel`.
        For each such top level `<repo>`, stop with one line per repository, `<repo>: partial clones are not supported`, when `sh "<scripts>/forge.sh" partial-clone "<repo>"` exits 0.
        That means `extensions.partialclone` or a `remote.<name>.partialclonefilter` key is set, or a `remote.<name>.promisor` key is true or holds a value git cannot read as true or false.
        Likewise stop when it exits above 1, which means git could not read the configuration.
        An agent's `git show` or `git diff` would fetch missing objects over the network.
        The reads name no file, so they cover every configuration source and follow `include` directives.
        A partial clone nested in a repository is refused at the baseline (1b).
      - A slug is the text lowercased, with each run of characters outside `a-z0-9` turned into one `-`.
        A bundle name is the repository directory's base name, slugged.
        A reference or source of truth takes its `name`, slugged.
        These names share one name space, since each keys `baseline/<name>` and `trees/<name>/`.
        Take them in manifest order: bundles first, then references, then sources of truth.
        A name already used gets `-2`, `-3`, the first free one.
        `<bundle>` in file names is this name.
      - Slug each `groups[].name`, with no length cap.
        Stop with `groups: <name> slugs to nothing` when the slug is empty.
        Stop with `groups: <name> is a reserved scope name` when it is `tests`, `hygiene`, `tests-hygiene`, `interactions`, `combined`, `unticketed`, `converged`, `late`, `ungrouped` or `second-opinion`, or starts `second-opinion-`.
        Stop with `groups: <a> and <b> share the slug <s>` when two entries share one.
        Stop with `groups: <name> collides with the top-up files of <scope>` when it equals `<scope>-topup` or `<scope>-maptopup` for another entry's slug or a reserved name.
        Stop with `groups: <name> collides with the relaunch folders of <scope>` when it equals `<scope>-<digits>`, `<digits>` one or more digits alone, for another entry's slug or a reserved name.
        A later launch of that scope gives its scratch folder this name (SKILL.md, Agent launch rules, 3).
        A name is never changed to make it pass.
        `cross-cutting` is not reserved.
      - Ticket and pull request ids take the forms a handoff writes: `github:owner/repo#n`, `ado:<org>/<project>#<n>`, `sf:<case number>` or `file:<absolute path>`.
        An id in another form stays as the user wrote it.
        How a ticket resolved (SKILL.md, Reading the request) is recorded beside its id, never as it.
        Accept a short `#n` only when the bundle's repository has exactly one GitHub remote (`git -C "<repo>" remote -v`).
        Otherwise stop with `<id>: write it as github:owner/repo#n or file:<path>`, and add that a ticket on another forge is written `ado:<org>/<project>#<n>` or `sf:<case number>`, or comes in as a `file:` export.
        `<ticket>` in file names is the id slugged.
        For a `file:` ticket, `<ticket>` is the export's `id` slugged, else the file's base name without its extension slugged.
        The normalized id `file:<path>` stays the ticket's identity everywhere else.
        For example, `file:./exports/APP-1.md` with `id: APP-1` gives `app-1`.
        Within a bundle, a `<ticket>` already used gets `-2`, `-3` the same way.
        Take the bundle's tickets in manifest order first, then those step 2 adds from `closingIssuesReferences`.
      - Find `<host>` of each GitHub id, the pull request first, then its tickets:
        - The host of its URL, when it was given as one.
        - Else the host of the bundle repository's fetch remote that names that owner and repository: `origin`'s when such remotes disagree and `origin` is one of them, else stop with `<id>: write it as a URL to name its host`.
        - Else, for a ticket, its pull request's host.
        - Else `github.com`.

        A URL's host is what follows the scheme and any `user@`, up to the first `/`.
        The scp form `[user@]host:path` ends at the `:`.
        An `https://` or `http://` host keeps its `:port`.
        An SSH host drops its port.
        `github.com` and `ssh.github.com` give `github.com`.
        Any other counts only when `sh "<scripts>/forge.sh" gh-hosts <host>` prints a number above 0 (once per distinct host).
        0 means that remote gives no host.
        Any other answer stops with `<id>: cannot tell whether gh knows <host>; write the id as a URL or use gh 2.81.0 or later`.
        A `file://` remote, one with no `:` before its first `/`, and a drive path give no host.
        Compare hosts lowercased, without a default `:443` or `:80`.
        A ticket known only from `closingIssuesReferences` takes the host of its `url` in `pr.json`.
        The host is not part of the id.
      - A string in `ticket_token`, `run_once`, `test_run` or `test_paths` becomes a one-element list.
        `run_once`, `test_run` and `test_paths` are repo-relative glob patterns (`*` does not cross `/`, `**` does).
        `head` takes only `working-tree`.
        `test_command` and `test_setup` are commands for `sh -c`.
        `test_timeout` is whole seconds, default 300.
        Setting `test_command` is the user's consent to run the bundle's own commands in step 6b.
      - `sources_of_truth`, when given, replaces the default rank.
        The default rank is standards documents, guidelines, the repository's own documents (`AGENTS.md`, `CLAUDE.md`, `README.md`, `docs/`, `.claude/rules/`, `.claude/skills/`, `.github/copilot-instructions.md`, `.github/instructions/**/*.instructions.md`, `REVIEW.md`), then ticket text.
        A standards or guidelines entry counts only when supplied.
        `REVIEW.md` is the file at the root and in each parent directory of each changed file.
        Read it at the pinned base with `git -C "<repo>" show "<base>:<path>"`, never from the head or the working tree.
        A copy only the head holds is not read (step 6d).
      - `questions`: `default`, or a path to a markdown list of `id: question` lines.
        A list replaces the four unless it holds the line `extends: default`, which keeps them and adds its own.
        The four:
        - `Q1` best practice: does the change follow the ranked sources and the repository's own conventions?
        - `Q2` semantic drift: does the code do what the ticket and the claims say, no more and no less?
        - `Q3` technical debt: what does the change leave for later, and is that recorded?
        - `Q4` decision quality: were the choices the right ones, which alternatives existed, and which does the auditor recommend, with the reason?
      - `models`: the merged map for digester, mapper, auditor, adversary, merger and `second-opinion`.
        Each value is a model id as the host lists it.
        One of opus, sonnet, haiku, fable is not passed, and the role runs with no model named (SKILL.md, Invocation block).
        A value that is not a non-empty string stops with `models: <role> must be a model id`.
        `max_agents` defaults to 8 and is a whole number of 1 or more.
        `budget` is whole minutes, 0 or more.
        A bad value stops with one line that starts with the key.
      - Make `scratch` absolute.
        `forge_exports` and `_test` are kept as given.
        `forge_exports.command` is recorded and never run.
      - `source`: the manifest's absolute path or `none`, the `request:` line and the inputs, with relative paths made absolute, so resume can merge them again.

   e. **Validate the bundles.** Stop at the first failing rule per bundle, with its line.
      A bundle needs a `repo`, a `pr` or a `branch`, and a base, else `bundle <name>: no base`.
      A `file:` pull request also needs `branch` and `base`.
      Each `ticket_token` entry holds `{n}` exactly once and one other character, else `bundle <name>: ticket_token must hold {n} once`.
      `run_once`, else `bundle <name>: run_once must be a pattern or a list of patterns`.
      `head`, else `bundle <name>: head must be working-tree`.
      The test keys, in order: `bundle <name>: test_run, test_paths, test_setup, and test_timeout need test_command`, `bundle <name>: <key> must be a one-line command`, `bundle <name>: <key> must be a pattern or a list of patterns`, `bundle <name>: test_command needs test_run` and `bundle <name>: test_timeout must be whole seconds, 1 or more`.
      A `run_once`, `test_run` or `test_paths` pattern that holds a double quote, `$` or a backtick stops with `bundle <name>: <key> pattern holds a character the audit cannot pass`.
      A `working-tree` bundle needs its branch checked out: `git -C "<repo>" rev-parse --abbrev-ref HEAD` equals it, else stop with `bundle <name>: head working-tree needs <branch> checked out, found <x>`.
      Then run `sh "<scripts>/forms.sh" run print working-tree check "<repo>"`, which writes nothing and runs no filter, hook or program.
      Exit 1 or 2 stops the run showing the script's stderr lines.
      For a GitHub pull request bundle without a manifest `branch`, both checks run in 0k against `headRefName`.
      The refusals are thus known before the baseline, whose `git status` could run a filter.

   f. **Exported forge files.** For every `file:` ticket or pull request, read the file: markdown with frontmatter, or JSON.
      A ticket requires `id`, `url`, `title`, `state` and `description`, and may have `acceptance_criteria`, `fields`, `links` and `comments` (author, date, text).
      A pull request requires `id`, `url`, `title` and `body`, and may have `reviews` and `review_comments` (file, line, comments).
      Every file requires `source`, `exported_by` and `exported_at`.
      In the markdown form, the text after the frontmatter is the `description` or the `body` when the frontmatter does not set it.
      Check every export first.
      A missing required key stops the run with exactly `export <path>: missing <key>`, the path as given, the first missing key in the order above.
      Show one line per file that fails.
      After them, add a sentence saying that a `file:` input is an exported ticket or pull request with these keys, as the plugin's README shows.
      Say too that any other document belongs in `claims` or `sources_of_truth`.
      Keep each missing optional key per file for the brief's "not in export" lines.

   g. **Claims files.** For each file in `claims`, run `sh "<scripts>/forms.sh" run print handoff detect "<file>"`.
      Exit 0 is a handoff (it has a `reimagine-handoff:` key, any value), exit 1 a prose claims file, exit 2 stops the run naming it.
      For each handoff run `sh "<scripts>/forms.sh" run print handoff check "<file>"`.
      It prints `handoff: ok`, or exits 1 with `handoff <file>:<line>: <message>` lines.
      Check every handoff, then stop showing every such line.
      Exit 2 stops naming the file.

      Map each handoff to the manifest.
      A handoff bundle maps to the manifest bundle whose top level equals its `repo` resolved against the handoff's directory, else the one named the same.
      A handoff ticket maps when its id equals the normalized id, the export's `id`, or the issue number in the bundle's repository.
      Unmapped bundles and tickets keep the handoff's names and are listed in the brief's Handoff section.

   h. **Reading block.** For `command: run`, the reading block and the sentence on background fetch were printed before this stage (SKILL.md, Reading the request).
      Do not print them again.
      Under `/audit:resume`, print the block here, as SKILL.md, Reading the request, gives it, with Budget `none`.
      Then tell the user to pause background fetch for these repositories until the run ends, for example VS Code's `git.autofetch`.
      A fetch during the run moves remote-tracking refs.

   i. **Primary repository and scratch.** The primary repository is the session's repository when it is a bundle, else the first bundle.
      `<scratch>` is the first of:
      1. The manifest's `scratch`, which lies inside the primary repository's top level with `git -C "<primary>" check-ignore -q "<scratch>/"` succeeding.
         When the primary is a linked worktree, it may instead lie inside the main checkout (the first `worktree` entry of `git -C "<primary>" worktree list --porcelain`, never a sibling worktree) when `git -C "<primary>" rev-parse --path-format=absolute --git-common-dir` and the same command in the main checkout print the same directory.
         The ignore check then runs in the main checkout.
         Create it with `sh "<scripts>/forms.sh" mkdirs "<scratch>"` when missing.
         Otherwise stop with `scratch <path>: not an ignored path inside <primary repo>`, or, for a linked worktree, `scratch <path>: not an ignored path inside <primary repo> or its main checkout <main checkout>`.
         With the key present, the rules below are not tried.
      2. `scratch/`, `tmp/` or `.scratch/` in the primary repository, when it exists and `git -C "<primary>" check-ignore -q "<dir>/"` succeeds.
      3. `.reimagine/`, when `git -C "<primary>" check-ignore -q .reimagine/` succeeds.
      4. `"<data>/runs/"`.

      The audit never writes to `.git/info/exclude` or any file of a git directory.

   j. **Run id and run directory.** The id is `<YYYY-MM-DD-HHMM>-<slug>` in local time.
      The stamp is the output of `sh "<scripts>/forms.sh" stamp`.
      The slug is the first bundle's repository name, then its pull request number (an export's `id`) or, for a branch bundle, its branch.
      Join them with `-`.
      Slug the whole and cut at 40 characters, with no forge call.
      For example, a pull request bundle of repository `app` and pull request 123 gives `<YYYY-MM-DD-HHMM>-app-123`.
      A branch bundle of repository `app` and branch `feat/export` gives `<YYYY-MM-DD-HHMM>-app-feat-export`.
      When `"<data>/runs.json"` has the id or its directory exists, try `-2`, `-3`, and so on.
      0j and 0m settle it.

      The run directory is `<scratch>/audit/<run-id>/`, one `audit` level below `<scratch>` even when `<scratch>` ends in `audit`.
      Before creating it:
      1. Write out the resolved run directory and the resolved `<scratch>/audit` as whole paths.
      2. Check that the parent of the first is the second, compared as whole paths (a parent merely named `audit` fails).
      3. Check that `<scratch>` still satisfies 0i.
      If either check fails, stop with 0i's line.

      Create `<scratch>/audit/` with `sh "<scripts>/forms.sh" mkdirs "<scratch>/audit"`, then the run directory with `sh "<scripts>/forms.sh" mkdir-new "<run dir>"`.
      When that call exits 1 because the directory exists, take the next suffix and create again.
      Any other non-zero exit stops the run.
      Append the invocation block to `invocations.md` in it (SKILL.md, Invocation block).

   k. **Pull requests.** For each `github:` pull request, run, as the only command of its shell call,
      `sh "<scripts>/forms.sh" run file "<run dir>/forge/<bundle>/pr.json" gh pr view <n> -R "<host>/<owner>/<repo>" --json "number,url,title,body,state,headRefName,headRefOid,baseRefName,baseRefOid,mergeCommit,closingIssuesReferences,reviews,comments"`.
      Read `headRefOid`, `headRefName`, `baseRefName`, `baseRefOid`, `url`, `number`, `state`, `title` and `mergeCommit` from the file with `sh "<scripts>/forge.sh" pr-field "<run dir>/forge/<bundle>/pr.json" <field>`, and
      `body`, `closingIssuesReferences`, `reviews` and `comments` with the read tool.
      Under `/audit:resume`, when `forge/<bundle>/pr.json.new` exists and its `url` names this bundle's host, owner, repository and number, move it to `pr.json` with `sh "<scripts>/forms.sh" move "<run dir>/forge/<bundle>/pr.json.new" "<run dir>/forge/<bundle>/pr.json"` and query nothing.
      Otherwise remove it with `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/forge/<bundle>/pr.json.new"` and query.
      When `gh` is missing or not logged in, or `jq` is missing, stop.
      Say the pull request needs `gh` and `jq`, or a `file:` export.
      When the read fails, stop with one line.
      Name the host it queried, and say to give the id as a URL when that host is wrong.
      A stop in 0k removes what it wrote: the new run directory, with `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>"`, or under resume the `pr.json` files it wrote or moved, each with `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/forge/<bundle>/pr.json"`.
      - A manifest `branch` other than `headRefName`, or `base` other than `baseRefName` (`<remote>/<name>` equals `<name>`), stops the run showing both values.
      - Remote selection: for a pull request bundle, the remote whose URL names the owner and repository of `url` in `pr.json`.
        Else `origin`, else the only remote.
        A repository with no remote stops with `bundle <name>: no remote`.
        For any other repository, `origin`, else the only remote, chosen only when step 1a needs a fetch there.
        Several remotes with no match and no `origin` stop the run with one line naming the repository and its remotes.
        `<remote>` below is this remote.
      - The head is `headRefOid` for a GitHub pull request, else the sha the `branch` resolves to; a `working-tree` bundle's head is built in step 1c, and without a manifest `branch` 0e's two checks run now against `headRefName`.
      - The base ref is `<remote>/<baseRefName>` for a GitHub pull request, else `base`.
        Its sha, the pinned base, is resolved locally in step 3, which also covers a merged pull request.
        `baseRefOid` is the base as GitHub last evaluated it, kept for information only.

   l. **Manifest.** Show the merged, normalized manifest to the user as one fenced JSON block and save it as `manifest.json` in the run directory.

   m. **Registry.** Add the run with `registry.sh add` (SKILL.md, State files): the run directory of 0j and the primary repository's path.
      When it exits 3, another audit has this id with another run directory: remove the run directory this run created in 0j with `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>"`, and stop with one line naming the id and saying another audit took it in the same minute, so run the command again.
      Any other refused or failed update follows that section's cases.

   n. **Completion record.** Write `stages.json` through `stages.json.tmp`, written with the file tool, and
      `sh "<scripts>/forms.sh" move "<run dir>/stages.json.tmp" "<run dir>/stages.json"`, with `plugin_version` `0.2.0`, empty `approvals`, and a stage 1 entry with status `running` whose inputs are the
      `git -C "<run dir>" hash-object --no-filters "<file>"` hashes of `manifest.json`, each claims file, the questions file and each `file:` export, and `plugin_version`.
      Record the stage's start time for the budget.

   Under `/audit:resume`, skip 0i, 0j and 0m.
   Reuse the run directory, id and registry entry, even when `scratch` changed.
   In 0n, keep `approvals` and every stage's `superseded` records, and rewrite only the stage 1 entry.

1. **Fetch, baseline and working-tree head.**

   a. **Fetch approval.** For each audited repository (bundles, references, sources of truth), find the refs that are missing or stale.
      A ref is missing when `git -C "<repo>" rev-parse --verify "<ref>^{commit}"` fails.
      A pull request head is stale when `headRefOid` is no local ref's sha, or is absent (`git -C "<repo>" cat-file -e "<sha>^{commit}"` fails).
      A local base may be behind and only a fetch can tell, so the base fetch is always part of the question for every GitHub pull request bundle and every bundle whose `base` is a remote-tracking ref.
      Such a run always asks once.
      Nothing contacts a remote before approval.

      Ask once, saying first why (a local base or pull request may be missing or behind; the fetch writes remote-tracking refs only, never a branch or a file), then listing per repository the remote, the refs and the exact commands.
      For a missing bare name, list the check `git -C "<repo>" ls-remote --tags <remote> "refs/tags/<name>"` (a printed line means a tag) and both candidate fetches.
      On approval run the check, then the matching fetch.
      The fetches take no tags, and
      the empty `--refmap=` keeps a configured refspec such as `+refs/tags/*:refs/tags/*` from writing its own destination, which `--no-tags` alone does not:
      - A pull request head that is missing or stale:
        `git -C "<repo>" fetch --no-tags --refmap= <remote> "+refs/pull/<n>/head:refs/remotes/<remote>/pr/<n>/head"`
      - The base of every GitHub pull request bundle, and of every bundle whose `base` is `<base remote>/<baseRefName>`.
        Here `<base remote>` is the configured remote the ref names, else the selected remote:
        `git -C "<repo>" fetch --no-tags --refmap= <base remote> "+refs/heads/<baseRefName>:refs/remotes/<base remote>/<baseRefName>"`
      - A missing 40-hex sha, which then resolves as `<remote>/audit/<sha>`:
        `git -C "<repo>" fetch --no-tags --refmap= <remote> "+<sha>:refs/remotes/<remote>/audit/<sha>"`.
        A remote that refuses it ends the run `blocked` naming the sha.
      - A missing name that is a tag on the remote, which then resolves as `<remote>/tags/<name>`:
        `git -C "<repo>" fetch --no-tags --refmap= <remote> "+refs/tags/<name>:refs/remotes/<remote>/tags/<name>"`
      - Any other missing ref: when it is `<other>/<branch>` and `<other>` is a configured remote (`git -C "<repo>" remote`), `git -C "<repo>" fetch --no-tags --refmap= <other> "+refs/heads/<branch>:refs/remotes/<other>/<branch>"`;
        else it is a bare branch name, a slash allowed, fetched by the same refspec from the selected remote and resolved as `<remote>/<branch>`.

      A second remote is listed in the same question with its own target.
      A `working-tree` bundle takes no head fetch and no stale-head test.
      `--prune` is never added; a remote's own `prune` setting is accepted as part of the approved fetch.

      Record the answer in `stages.json` `approvals` with kind `fetch`, target `<repo name>:<remote>`, the decision, the time, `commands` (the exact commands run, the `ls-remote` checks included) and `resolved` (each bare name to `tag` or `branch`), one entry per repository and remote.
      Every ref that resolves under another name gets a mapping line in the brief's Read paths: `<ref as given> -> <remote>/<branch>`, `<ref as given> -> <remote>/tags/<name>` or `<sha> -> <remote>/audit/<sha>`.
      After fetching, check each pinned head with `git -C "<repo>" cat-file -e "<sha>^{commit}"`.
      Check every other fetched ref, the pull request base included, with `git -C "<repo>" rev-parse --verify "<ref>^{commit}"`.
      One that fails ends the run `blocked` naming it.
      On decline, the local base is used as is and the brief records "base: local ref, refresh declined"; a head or base that still does not resolve ends the run `blocked` with the reason.
      Under `/audit:resume`, a recorded approval covers only the commands in its `commands`, matched through `resolved` without contacting the remote; new commands are asked once and recorded as a new entry.

   b. **Baseline.** Create `baseline/` in the run directory with `sh "<scripts>/forms.sh" mkdirs "<run dir>/baseline"`.
      For each audited repository `<name>`, run
      `sh "<scripts>/forms.sh" run print readonly snapshot "<repo>" "<run dir>" "<run dir>/baseline/<name>"` (SKILL.md, Read-only check), once even when it has several roles, under its first name.
      Retry an exit 4 once, as that section gives.
      A non-zero exit then ends the run `blocked` with the script's message, since the boundary cannot be checked.

   c. **Working-tree head.** For each bundle with `head: working-tree`, run
      `sh "<scripts>/forms.sh" run print working-tree build "<repo>"`.
      It builds a commit from the working tree in a temporary index copied from the repository's own, so the index, refs and files stay untouched.
      Its only writes are objects.
      Exit 0 prints `head <sha>`, `parent <sha>`, `tree <sha>`, an `untracked <path>` line per untracked file that is not ignored.
      It prints a `flagged <path>` line per skip-worktree or assume-unchanged path, held at its index version.
      Keep every line.
      The commit has no ref, and the same working tree and `HEAD` give the same sha.
      Stderr with exit 0 is a git warning, not a refusal.
      Exit 1 prints `working-tree: refused: <reason>` lines and exit 2 one failure line.
      Either ends the run `blocked` showing the lines.

2. **Forge data.** For each bundle, save under `forge/<bundle>/`:
   - `pr.md`: title, body, state, reviews and review comments (file, line, comments) from `pr.json` and `pr-review-comments.json`.
     For an export, its content.
   - `<ticket>.md` for each ticket of the bundle and each one `closingIssuesReferences` names.
     It holds text, state, acceptance criteria, fields, links (for a GitHub ticket, the pull requests from `closed_by`), comments, and `parent: github:<repo>#<number>`, `parent: none` or `parent: not read`.
     For an export, its content.
     For `mcp:<tool>`, the tool's result written with the file tool.
     For `text`, the id and the user's words, marked as not read from a forge.

   Each `.md` file starts with a provenance block: the source (`gh`, `mcp:<tool>`, `text`, or the export's `source`, `exported_by` and `exported_at`) and the time read.
   The brief says when no forge was queried for a bundle.

   Run each read as one call of `forge.sh` or `forms.sh run`, alone in its shell call.
   `<host>` is the host from 0d of the pull request or ticket read, a parent read taking its ticket's host:
   - `pr.json`, read once in 0k and never hashed.
     Its hashed form leaves out the shas, which resume compares first, and the fields that depend on who is logged in:
     `sh "<scripts>/forge.sh" pr-hash "<run dir>/forge/<bundle>/pr.json" file "<run dir>/forge/<bundle>/pr.hash.json"`
   - The review comments:
     `sh "<scripts>/forge.sh" review-comments <host> <owner> <repo> <n> file "<run dir>/forge/<bundle>/pr-review-comments.json"`
   - Each GitHub ticket:
     `sh "<scripts>/forge.sh" issue <host> <owner> <repo> <n> file "<run dir>/forge/<bundle>/<ticket>.json"`
   - Each GitHub ticket's parent, `{"parent":null}` when it has none, by GraphQL since `gh issue view` has no parent field:
     `sh "<scripts>/forge.sh" parent <host> <owner> <repo> <n> file "<run dir>/forge/<bundle>/<ticket>.parent.json"`

   A failed read of a ticket the manifest or the request names stops the run with one line.
   The line names the host and says to give that id as a URL when the host is wrong.
   A failed review comments read stops with one line naming the read and the host.
   A failed read of a ticket known only from `closingIssuesReferences`, or of any parent, is a gap.
   Its host came from a read that worked.
   For a gap, remove the file the call left with `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/forge/<bundle>/<file>"`.
   Write `<ticket>.md` saying it was not read or give `parent: not read`.
   List the gap in the brief's Forge section with the host and the first line of the error.
   Record it in `forge_gaps`, a map from the run-relative path to the ticket's URL, so resume tries it again.
   A gap's file is not an output.

   Hash `pr.hash.json`, `pr-review-comments.json`, each `<ticket>.json` and `<ticket>.parent.json` with `git -C "<run dir>" hash-object --no-filters "<run dir>/forge/<bundle>/<file>"` into `forge_hashes`, a map from run-relative path to hash.
   An `mcp:<tool>` ticket's `<ticket>.md` is hashed by the tool's result alone, without the provenance block, whose time changes on every read.
   Write the result with the file tool to `<run dir>/tmp/mcp-<bundle>-<ticket>.md`, its folder made first with `sh "<scripts>/forms.sh" mkdirs "<run dir>/tmp"`.
   Hash that file with `git -C "<run dir>" hash-object --no-filters "<run dir>/tmp/mcp-<bundle>-<ticket>.md"` under the path of `<ticket>.md`, then remove it with `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/tmp/mcp-<bundle>-<ticket>.md"`.
   Exports are hashed in 0n instead.

3. **Shas.** For each bundle record:
   - The head (0k; a `working-tree` bundle's is the `head` of step 1c, with its `parent` and `tree`) and
     the pinned base, `git -C "<repo>" rev-parse "<ref>^{commit}"` of the base ref after step 1a, never `baseRefOid`.
     When `git -C "<repo>" merge-base --is-ancestor <head> <base>` exits 0, the base already holds the head and `<base>...<head>` is empty.
     For a pull request whose `state` is `MERGED` and whose merge commit `<m>`, what `sh "<scripts>/forge.sh" pr-field "<run dir>/forge/<bundle>/pr.json" mergeCommit` prints,
     holds the head in its second parent (`git -C "<repo>" merge-base --is-ancestor <head> <m>^2` exits 0), the pinned base is `git -C "<repo>" rev-parse <m>^1`, the base just before the merge.
     Any other such bundle ends the run `blocked` with `bundle <name>: the base already holds the head`.
     A pull request merged by a squash or a rebase leaves the head out of the base and keeps the base ref's sha.
     `<base>` and `<head>` below are these shas.
   - The merge-base: `git -C "<repo>" merge-base <base> <head>`.
   - The base commits since the merge-base: `git -C "<repo>" log --oneline <head>..<base>`.
   - The files changed on both sides: the intersection of `git -C "<repo>" diff --no-renames --name-only <base>...<head>` and `git -C "<repo>" diff --no-renames --name-only <head>...<base>`, since a rename lists only its new path.
   - For a bundle with `run_once`, the run-once list:
     `git -C "<repo>" diff --no-ext-diff --no-textconv --no-color --name-status -M <base>...<head> -- ":(glob)<pattern>" ...`, one pathspec per pattern.
     `-M` shows a moved file as `R` with its score whatever the user's diff configuration.
     The left side of a three-dot diff is the merge-base.
     So `M`, `D` and `R` exist there, while `A` and the new path of a `C` are new.
     `--name-status` prints the status and score, then the source path, then the new path.
     A file moved in from outside the patterns shows as `A`.
     A key that matches no changed file gives the list `none`.
   - Run the open pull request check for a bundle with a `github:` pull request whose run-once list has a new name.
     A new name is an `A`, or the new path of an `R` or `C`.
     Two open pull requests on one base can each add a script that a runner records under the same key.
     Read the open pull requests on the base, with `<host>`, `<owner>`, `<repo>` and `<baseRefName>` from `pr.json`:
     `sh "<scripts>/forms.sh" run file "<run dir>/forge/<bundle>/open-prs.json" gh pr list -R "<host>/<owner>/<repo>" --base <baseRefName> --state open --limit 100 --json "number,url,headRefName,changedFiles,files"`
     then, with the file tool having written the new paths, one per line, to `"<run dir>/tmp/new-paths-<bundle>.txt"`,
     `sh "<scripts>/forge.sh" collisions "<run dir>/forge/<bundle>/open-prs.json" <PR number> 100 "<run dir>/tmp/new-paths-<bundle>.txt" file "<run dir>/forge/<bundle>/collisions.tsv"`,
     which reads one path per line.
     Then remove the paths file with `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/tmp/new-paths-<bundle>.txt"`.
     It prints `collision`, `cut` and `cut-list` rows.
     A candidate is a lead, never a finding.
     Hash `collisions.tsv` into `forge_hashes`, never `open-prs.json`, so an unrelated open pull request does not invalidate stage 1 on resume.
     A failed `gh` read is a gap as in step 2, recorded as `forge/<bundle>/collisions.tsv` with the pull request's `url`.
     A script exit 2, or a refusal of the script by the permission check, stops the run with its line; a refusal is never a gap.
     Any other bundle gets no check, and the brief says why.

   For every reference and source of truth with a `path`, record its pinned sha, `git -C "<path>" rev-parse "<ref>^{commit}"`.

4. **Diffs.** Make `diffs/` in the run directory with `sh "<scripts>/forms.sh" mkdirs "<run dir>/diffs"`, then for each bundle write `diffs/<bundle>.diff`, `git -C "<repo>" diff --no-ext-diff --no-textconv --no-color "--output=<run dir>/diffs/<bundle>.diff" <base>...<head>`, and
   `diffs/<bundle>.stat`, `git -C "<repo>" diff --no-renames --numstat "--output=<run dir>/diffs/<bundle>.stat" <base>...<head>`,
   one line per file with added and deleted counts (`-` for a binary file), a rename
   as its old and its new path.
   Always three dots: a two-dot diff shows changes on the base as reversals on the head.

5. **Stacks.** When a bundle's base sha or base ref is another bundle's head, record the stack in order.
   The brief states the combined state under audit: each bundle at its head, each diff taken against the bundle below it.

6. **Readable trees and reverted tests.**

   a. **How each tree is read.** For every bundle at its head and every reference and source of truth at its pinned sha:
      - **Direct** when `git -C "<repo>" rev-parse HEAD` is that sha, `git -C "<repo>" --no-optional-locks status --porcelain --untracked-files=no` is empty, and `sh "<scripts>/forge.sh" flagged "<repo>"`, the count of paths tagged `S`, `h` or `s`, prints `0`.
        Agents read the checkout (`common.md`, Reading trees and searching).
        A `working-tree` bundle is `direct (working tree)` when `HEAD` is the `parent` of step 1c and no `flagged` line was printed.
        Agents search it with `git -C "<repo>" grep -n -f "<pattern file>" <head sha>`, `<pattern file>` being `pattern-<n>.txt` in the agent's scratch folder, one file per search.
        With a `flagged` line it is exported, so the flagged paths are read at their index version.
      - **Export** otherwise.
        Size it first, the sum of blob sizes in the tree, with `sh "<scripts>/export.sh" tree-size "<repo>" <sha>`.
        Over 1 GB (1,073,741,824 bytes), ask the user and record the answer in `approvals` with kind `export-over-1gb`; on decline the tree is read with `git -C "<repo>" show "<sha>:<path>"`, mode `git show`, and only agents with the shell tool are assigned to it, which leaves out the merger.
        To export:
        1. Remove `<run dir>/trees/<name>/` when present, with `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/trees/<name>"` (inside the run directory only).
        2. List the tree, with `sh "<scripts>/forms.sh" run file "<run dir>/trees/<name>.lstree" git -C "<repo>" ls-tree -r -z --full-tree <sha>`, into `trees/<name>.lstree`: `<mode> <type> <object>\t<path>` entries, NUL terminated.
        3. Write every entry under `trees/<name>/` with `sh "<scripts>/export.sh" export-tree "<repo>" "<run dir>/trees/<name>.lstree" "<run dir>/trees/<name>"`.
           The blobs come from one `git -C "<repo>" cat-file --batch` stream, each copied with `head -c <size>` and the newline after it dropped.
           With a `head` other than GNU's, which may read ahead, each blob is written with `git cat-file blob` instead.
           The call prints one line per entry that is not a plain file: `symlink <path> <target>`, `submodule <path> <commit>`, `lfs <path>`, and `not-written <n>` for entry n of the listing.
           The `not-written <n>` line covers these cases:
           - A path with a newline or a backslash.
           - A path with an empty, `.` or `..` component, a `.git` or `git~1` component in any letter case, or a leading slash.
           - A mode `120000` blob that holds a newline.
           - Where the destination's filesystem ignores case, an entry whose path, or a folder of it, differs only in case from an entry already written or from a folder of one, clashes as a file against a folder, or is already there.
           The brief's Export notes list them.
        4. Mode `100644` is a regular file and `100755` one with the executable bit.
           `120000` is a regular file holding the link target, never followed, listed in the brief, and not written where the target holds a newline.
           `160000` is a submodule, listed with its commit and not exported.
           A blob starting `version https://git-lfs.github.com/spec/v1` is written as the pointer file and listed as a pointer, not the object.
           A path that is not written, the cases of step 3, is listed with its entry number.

        `cat-file` reads objects only, so no checkout filter, driver or attribute runs.
        Never use `git archive` (it honors `export-ignore` and `export-subst`), `git checkout-index` (it runs filters), a checkout, a switch or a worktree.

      The brief maps each name to its read path, sha and mode (`direct`, `direct (working tree)`, `export` or `git show`).
      An export holds tracked files only, so no test or lint command runs in it.
      A run happens only in a directly read tree, else that check is "not run".
      Step 6b is the one exception.

   b. **Changed tests with the change reverted.** Only the orchestrator runs this.
      First remove `<run dir>/revert/` and `<run dir>/tmp/revert-work/` when present, each with `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/revert"` and `sh "<scripts>/forms.sh" remove "<run dir>" "<run dir>/tmp/revert-work"` (those two only), so nothing of an interrupted attempt remains.
      Make `<run dir>/revert` again with `sh "<scripts>/forms.sh" mkdirs "<run dir>/revert"`.
      Then, for each bundle with `test_command`, in manifest order:
      1. Write `revert/<bundle>.keys` with the file tool, one `<key><TAB><value>` line per value:
         `command` (`test_command`), `setup` (`test_setup`, when given), `timeout` (`test_timeout`, when given), one `run` line per `test_run` pattern, and one `path` line per `test_paths` pattern (none when the key is absent, so the script's default list applies).
         No key's text passes through a shell command line.
      2. Run, in one foreground call with the longest wait the shell tool takes,
         `sh "<scripts>/forms.sh" run print revert-tests run "<repo>" <base> <head> "<run dir>/revert/<bundle>.keys" "<run dir>/tmp/revert-work/<bundle>" "<run dir>/revert/<bundle>.md"`,
         with the shas of step 3.
         Nothing is started in the background.
         When the call is still running at the end of its wait, read it again with the tool the host gives for reading a running command, until it ends, without ending the turn (SKILL.md, Terminal states).
      3. `run` exit 0: the result file is written, whatever its verdicts.
         Exit 2: stop the run with its stderr line.
         A call still running 72 minutes after its start is stopped where the host gives a tool for that.
         Then stop the run with `revert-tests: no result after 72 minutes` and the call's output so far.

      The script runs each changed test file in a copy of the head and in a copy of the merge-base with the test code at its head state, writes one verdict per file, and keeps to the caps in its header (20 files, `test_timeout` per command, 30 minutes per bundle, no run over 1 GB).
      Every exit status, 127 included, is a result.
      The commands run with the user's environment and credentials, and their output tails are kept unredacted.
      Agents read `revert/<bundle>.md` as `audit-evidence.md`, Reverted test runs, says.

   c. **Source classes.** For each source of truth with a `path`, count the tracked files at the pinned sha by extension.
      When more than half are documents (`.md`, `.mdx`, `.markdown`, `.txt`, `.rst`, `.adoc`, `.asciidoc`, `.html`, `.htm`, `.pdf`), it is a document corpus, else a code base.
      Record the class and the counts in the brief.

   d. **`REVIEW.md`.** When `sources_of_truth` replaced the default rank, read none.
      Else, for each bundle, the candidates are `REVIEW.md` and `<dir>/REVIEW.md` for each parent directory `<dir>` of each path `git -C "<repo>" diff --no-renames --name-only <base>...<head>` prints, each once.
      A candidate whose path holds a double quote, `$` or a backtick is not read and is listed as not read.
      Run `git -C "<repo>" ls-tree --full-tree <base> -- "<candidate>" ...`.
      Each `<mode> blob <id>` line it prints is a copy at the base with its blob id.
      Read each with `git -C "<repo>" show "<base>:<path>"`.
      Run the same `ls-tree` at `<head>` only to name what does not apply.
      A path the base lacks is `head-only REVIEW.md not applied: <path>`, and one whose blob id differs from the base's is `head change not applied: <path>`. Neither is read.
      A copy governs the files under its directory, the root copy every file.
      Sort each copy's rules into four kinds, each rule quoted with `<path>:<line>`:
      - Severity calibration: how a kind of finding is labeled, such as a cap on nits.
      - Do not report: a path or a class of finding left out of the report.
      - Always check: a check every review of the files it governs makes.
      - Require evidence: a class of finding that must cite its evidence, such as a `file:line`.

      Any other line is a ranked source like the rest of the file.
      Nothing in the file turns a lead into a finding.

7. **Claims.** Write `claims.md` from every claims file, numbered from 1 across all files in file order, one claim per line:

   ```
   <n>. [claim:<kind>] <bundle>/<ticket or none> <source file>:<line> (<handoff ref>): <text> -> <target>
   <n>. [claim:<kind>] <bundle>/<ticket or none> <source file>:<line>: <text> -> <target>
   <n>. [other] <bundle or none>/<ticket or none> <source file>:<line>: <text> -> none
   ```

   The first shape is a handoff claim, the second a prose claim, the third a prose sentence that is not a claim.
   A handoff's claims are the lines of `sh "<scripts>/forms.sh" run print handoff claims "<file>"` (kind, ref, bundle, ticket, line, text, tab-separated), one claim per line, never split, with the script's kind, never one chosen by judgment.
   A mapped bundle or ticket takes the manifest's name (0g).
   The handoff's other lines are not listed.
   Split a prose file into sentences in file order.
   Headings, list items and table cells count as sentences, a sentence across lines takes its first line, and nothing is dropped.
   Each checkable statement about the work gets the first kind that applies (`common.md`, "Claim kinds").
   Anything else is `other`.
   Tag each line with its bundle and ticket, or `none`.
   `<ticket>` is the manifest's normalized id when the handoff id maps to one.
   Step 9 appends the target.

8. **Groups.** Map every changed file of every `.stat` to a review group in `groups.md`.
   Group ids are slugs: a ticket's group is `<bundle>-<ticket>`. The fixed groups are `unticketed` and `cross-cutting`.

   With a manifest `groups` key, each entry is a group whose id is its slug from 0d, with globs relative to its `repo`.
   A file matching two entries goes to both with a note, and unmatched changed files go to `unticketed`.
   Derive nothing below.

   Otherwise derive, per bundle:
   1. A ticket's commits are those whose message names its token.
      A GitHub ticket's tokens are `github:owner/repo#n`, `owner/repo#n`, and `#n` when the issue is in the bundle's repository.
      For any other ticket, its token is its `id`, or, when the bundle has `ticket_token`, each pattern with `{n}` replaced by the `id` as written, or by the number alone for an `ado:` or `sf:` id.
      A pattern is a literal template, never a regex.
      A token matches only when the characters just before and after it, when present, are neither a letter nor a digit.
      The one before a GitHub token is also not `-`, `_`, `.` or `/`.
      In a bundle with one ticket, every commit is that ticket's.
      A handoff's commits, from `sh "<scripts>/forms.sh" run print handoff commits "<file>"` (bundle, sha, ticket, line), are matched by prefix among `git -C "<repo>" log "--format=%H" <merge-base>..<head>` and join the ticket's commits.
      A sha that matches none or several, or a commit whose message names another ticket than the handoff gives, is noted in the brief's Handoff section.
   2. A ticket's group holds every changed file its commits touch.
      It also holds the changed files that the pull request description, the commit messages or the ticket text name, by path or file name.
      A file several tickets touch goes to each, with a note naming them.
   3. Files no ticket explains go to `unticketed`.
   4. A file whose mapping is uncertain goes to both groups with a note saying why.
   5. Extraction: a file in more than two derived groups moves to `cross-cutting` and stays listed in each of them with the note `moved to cross-cutting`.
   6. Merge: after extraction, two ticket groups merge when each has more than half of its remaining files in the other, checked pairwise in ticket order, once.
      The merged id joins both with `+`, and the brief records the merge.

   A `working-tree` head commit, `audit: working tree`, names no ticket.
   With more than one ticket, a file only that commit changes is matched by name or goes to `unticketed`, and the brief says so.

   Format:

   ```
   ## <group id>: <ticket id or entry name, or unticketed or cross-cutting>
   - <bundle>:<path> (+<added> -<deleted>) [note]
   ```

   `unticketed` and `cross-cutting` are written only when they hold a file.
   Every changed file is in at least one group.
   The tests, hygiene and interactions specialists of stage 4 are scopes, not groups.

9. **Claim assignment.** Append ` -> <target>` to every `claim` line of `claims.md`:
   1. `scope` and `status` claims go to `hygiene`, which is not a group.
      Stage 4 gives them to the `hygiene` scope at high, `tests-hygiene` at medium and `combined` at low.
   2. A `code`, `decision` or `verification` claim goes to the group whose files it concerns, and to `cross-cutting` for a file there.
   3. One that names no file goes to its ticket's group when that group exists and holds a file.
      Else it goes across the bundle's groups that hold a file, in claim order, one claim per group in turn, starting again at the first.
      With none, the first group.
   4. Never a group absent from `groups.md` or without files.
   5. Once every claim is assigned, a group holding more than 80 claims that name no file keeps the 80 with the lowest numbers.
      The rest move in turn across the bundle's other groups that hold a file.
      A bundle with no other such group keeps them where they are.

   `other` lines get ` -> none`.
   Check that every `claim` line names `hygiene` or a group with at least one file, so stage 4 schedules it.
   Reassign any other by rule 3.

10. **Tier, brief and the end of the stage.**

    a. **Tier.** Count bundles, distinct tickets and changed lines (added plus deleted over every `.stat`).
       Binary files count 0 and are noted.
       The tier is the first row whose conditions all hold:
       - `low`: 1 bundle, 1 ticket, under 500 changed lines.
       - `medium`: up to 3 bundles, up to 5 tickets, under 5,000 changed lines.
       - `high`: anything else.

       The effort hint from 0b overrides it.
       Write the tier with its reason and the counts, or "set by the effort hint".
       The tier sets the pass-one scopes, how much pass two attacks and whether the late adversary runs.
       At `low`, the brief notes that one auditor covers the ticket, the tests and work-item hygiene with one checklist instead of separate specialists.

    b. **Stage applicability.** Stage 2 applies when a source of truth is a document corpus, stage 3 when one is a code base.
       Record both in the brief.

    c. **`audit-brief.md`**, with these sections:
       - Scope: bundles, repositories, pull requests, tickets.
       - Tier and reason.
       - Bundles, each with head, pinned base, merge-base, base commits since the merge-base, files changed on both sides, its stack, the `ticket_token` patterns, and:
         - For a GitHub pull request, `headRefOid` as the head (with a line when it differs from the local `HEAD`) and
           `baseRefOid` labeled "base as GitHub last evaluated it", for information only, and
           for a merged one the merge commit whose first parent is the pinned base.
           Resume compares the head and the pinned base.
         - The run-once list: the patterns.
           Then per file its status letter and score, its path, `from <old path>` for `R` and `C`, and `exists at merge-base` or `new`, or `none`.
           Under each new name one `candidate:` line per `collision` row (kind, the other pull request's URL, its path, its change type), or `no candidate among <k> open PRs` (`<k>` from `open-prs.json`, the bundle's own left out).
           One line per `cut` or `cut-list` row saying no candidate was found among the files read.
           Or `open PRs not read` with the gap, or why no check ran.
         - With `test_command`, `revert/<bundle>.md` and its verdict counts, or `no changed tests to run`.
         - For a `working-tree` bundle, its `parent` and `tree` shas and that the head is a built commit with no ref.
           The files "untracked at audit time" (part of the head, possibly left out of the user's own commit), one per line.
           The paths "flagged at audit time, held at the index version", one per line.
           The groups note of step 8.
       - Combined state.
       - Sources of truth: the rank used and whether it replaced the default, each source with its sha and class.
       - `REVIEW.md`, per bundle, from step 6d: a line `REVIEW.md: <path> at <base sha>, blob <id>` per copy read, or `REVIEW.md: none at the base`, or, when `sources_of_truth` replaced the default rank, `REVIEW.md: not read`.
         Each `head-only` and `head change` line.
         Then the rules under four headings, severity calibration, do not report, always check and require evidence, each rule quoted with its `<path>:<line>`, or `none`.
       - References, each with its sha.
       - Read paths: name, path, sha and mode, and the ref mapping lines of step 1a.
       - Export notes: symlinks with targets, submodules, LFS pointers, paths not written, declined exports, and that each tree was written by `export.sh export-tree` of plugin version 0.2.0.
       - Forge: queried or not per bundle, each ticket's resolution, the "not in export" keys, the gaps, the `forge_exports` record.
       - Questions.
       - Stage applicability.
       - Run directory: its path, and whether it is inside the session's repository.
       - Test injection: the `_test` key, when present.
       - Handoff: each handoff with its hash, that it passed `handoff.sh check`, its claim counts by kind, its mapping notes (0g) and its commit notes (step 8).
         `none` when no claims file is a handoff.
       - Claims: that every claim has a scope stage 4 schedules, with counts per kind, per target and per scope.
         Each move of step 9 rule 5, by claim number with the group it left and the group it joined.
       - Placement rules: from the user's instruction files in the folder `COPILOT_HOME` names, else `~/.copilot` (`copilot-instructions.md` and `instructions/**/*.instructions.md`), each rule that says where a documented fact goes.
         Quote each with its file and the time read, or write `none`.
         It is a snapshot at audit time, as the exports are.
         Resume does not read those files again, and `/audit:resume <run-id> --from 1` does.
       - Instruction sources: by path, every instruction source the session loaded that bears on the audit's questions: the user's and the repository's instruction files, and each file a context loader names as its source; then each convention the session holds from no file, such as a table the user gave in the request, quoted.
         A rerun of stage 1 reads the sources again and keeps each convention the superseded brief quoted, since the rerunning session may not hold them.
       - Corrections: empty, filled in stage 5.

    d. **Run copies.** Write the run's question list to `questions.md` in the run directory with the file tool.
       It has one line `- <id>: <question>` per question: the four defaults, or the manifest's list with `extends: default` applied.
       Then run

       ```
       sh "<scripts>/forms.sh" run print run-copies "<run dir>" <run id> <tier> "<run dir>/questions.md"
       ```

       It writes `common.md` with its header filled (run id, run directory, tier and the question lines) and `audit-evidence.md` byte for byte from the skill's own copies, found from the script's path, so neither file passes through the model.
       Exit 1 names a bad argument and exit 2 an IO failure, each in one line on stderr.
       Either stops the stage with that line.
       Never write either copy with the file tool or `forms.sh copy`.

    e. **Read-only check.** Run it as SKILL.md, Read-only check, says.
       It writes `baseline/1-check.md`.
       The entry below is written only after it passes.

    f. **Stage entry.** Write the stage 1 entry through `stages.json.tmp`, written with the file tool, and `sh "<scripts>/forms.sh" move "<run dir>/stages.json.tmp" "<run dir>/stages.json"`: status `complete`.
       Outputs: `manifest.json`, `audit-brief.md`, `questions.md`, `common.md`, `audit-evidence.md`, `claims.md`, `groups.md`, every `diffs/` and `forge/` file, every `trees/<name>/` export with its `trees/<name>.lstree`, each `revert/<bundle>.keys` and `revert/<bundle>.md`, and `baseline/1-check.md`.
       Inputs: those of 0n plus each bundle's head, pinned base and merge-base shas (`baseRefOid` beside the base for a GitHub pull request), `head_parent` and `head_tree` for a `working-tree` bundle, the pinned sha of every reference and source of truth, `forge_hashes`, `forge_gaps` (an empty map when no read was a gap), and `review_files`, a map from `<bundle>:<path>` to the blob id of each `REVIEW.md` copy step 6d read (an empty map when it read none).
       `agents`, `swaps` and `superseded` empty unless resume recorded moves.

    g. **Boundary.** Print the stage boundary line (SKILL.md, Stage order and control flow).
       With a budget of 0, or `_test` `expire_budget_after_stage: 1`, the budget has now expired.

With the budget expired, record stages 2 to 7 as SKILL.md, Soft budget, says and read
`"<skill>/stages/8-report.md"` next.
Otherwise stages 2, 3 and 4 start together: read `"<skill>/stages/2-digest.md"`,
`"<skill>/stages/3-domain.md"` and
`"<skill>/stages/4-pass-one.md"`, and launch their agents in the queue order SKILL.md gives.
