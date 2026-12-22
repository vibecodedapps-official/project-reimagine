# Open items and tickets

Read this file once per run, before any body or comment is written: in Step 7.2 after the first push has returned; or, on a run that ends `prepared`, before its body file is written (Step 7's opening, a denial before the first push, the end of Step 6 on `other`). It holds what becomes of each open item and how a ticket is written, recorded and filed. An open item a CI repair pass adds in Step 7.3 is settled the same way when the pass finds it. A run that ends `blocked` or `stopped` before it reads this file lists each open item in the report's Open items as open. The list gives each item's description and why it is owed, for a later run on the branch to settle. What leaves the run is written for its reader (SKILL.md, What leaves the run).

## Open items

Open items are:

- deferred findings that affect correctness or risk or cost more to leave than to fix
- remainders of partial inputs
- checks not run that someone must still run
- open plan objections
- questions the run raised
- each later step the change owes

Any other deferred finding is a note: report only, never published, never filed. A check deferred to CI is settled by the CI watch, not an open item.

A later step the change owes is the removal of something the change creates in order to remove it later. Examples are a table kept as a rollback record, a flag, or an alias kept for a transition. Any other step that `plan.md` promises for later is one too. A comment that marks unfinished work is not one. Read them from `plan.md`, from the lines of `run.md` that a judgment of the risk floor logged, and from each repository's diff from its merge-base as it stands when this file is read, since a fix made after the plan can add such a thing, and keep a step only where the diff still makes what the step follows from, the thing to remove or a deprecation for one; a CI repair in Step 7.3 reads its own commit the same way.

A removal that an earlier change still owes and no open ticket holds, which the plan listed (`steps/1-plan.md`, Step 2), is an open item too.

A question whose text gives the merge, or a time before it, as when its answer is due is an open item whether or not the run raised it, when this run's section of `plan.md` lists it as open or a line this run's slices added to a document states it as open. One a document held before the run is not made an open item by this. Where the run cannot answer it, it is a decision for the user whoever its text names to answer it, never a ticket, and its line in `run.md` says it is due before the merge, so the body lists it under Before merging (`pr-body.md`) until the run that takes its answer, from its request or from the document, logs it in `run.md` as answered.

Before the run's first pull request body or comment is written (for an item a CI repair pass adds, before 7.3's body update), record each open item in `run.md` as one of three, with its evidence:

- Settled by the run: the same stretch of work can settle it. It stays inside the plan's files and acceptance criteria, needs no input the run lacks, fits the budget, and needs no edit in Step 7. A defect that `steps/1-plan.md`, Step 2, gives to a slice is inside them. Record the evidence: a check, a test, a read or a commit. An item already resolved elsewhere (an open or merged pull request that resolves it, or a ticket that already holds everything the item would add) is settled by naming where, and is not listed in Follow-ups.
- A decision for the user: an item whose answer is the user's call. Put it in full in the report's `### Decisions for you` section: the assumption every option shares, each option, the recommendation first, and what would overturn it. It does not block publishing: the pull request publishes with its pointers, and the answer comes in a later run's request on the branch.
- Filed to a ticket: everything else someone still owes, such as:
  - work outside the plan
  - an input the run cannot get (a date, an environment, a fixture, an owner)
  - a question someone other than the user owns that is not due before the merge
  - a bug found outside the change, or one in it that `steps/1-plan.md`, Step 2, gives to no slice
  - a check someone must still run
  - a later step the change owes
  - a test outside the run's repositories that still relies on behavior the change removed (`steps/4-build.md`, 5.3). Its `run.md` line says it is due before the merge. A later run that searches that checkout and no longer finds it logs it as settled.

Search the tracker first, closed tickets included. An open ticket that covers the same symptom but lacks what the item adds gets a comment and a record; a closed one is not commented on, and the new ticket's body links it; else a new ticket, one symptom each.

The remainder of a source ticket the run took up stays on that ticket. Its pull request line is `Refs`, and Step 7.4's comment says what is not done. It is not a new ticket. A source ticket is never the ticket of an open item. That holds for every ticket a run of the record took up (`steps.json`, `tickets`). One the search finds gets no comment for the item, and the new ticket's body links it.

A later step the change owes, and a removal an earlier change still owes, is filed to a ticket, or settled only as resolved elsewhere: by naming an open ticket that already holds what allows the step and the release it must come after, or an open or merged pull request that makes the step. The text that promises it never settles it, and it is not a decision for the user. A condition that is the user's to set is named as theirs in the ticket. Where a source ticket itself asks for the later step, the step still gets its own ticket, whose body links that one, since the merge can close a source ticket.

A later run on the branch never files a second ticket for an item the record shows filed: it comments on that ticket when the item changed, and updates its record. The `- ticket` lines of `run.md` show it (`record.md`, Files). For a `- draft` line with no later `- ticket` line, a later run on the branch searches the tracker for a ticket whose title equals the line's text. For a new ticket's draft, that text is its title. That run logs a match as `- ticket <ref> new artifact none: <one line>`, so a draft someone filed by hand keeps its line in Follow-ups.

## Filing

When an ask-first rule of the instruction files covers a new issue or a comment, ask once for all the tickets of the open items, listing each with its title and tracker and the record attached to it, never once per ticket. Any question an ask-first rule raises for a ticket comment, a source ticket's included, names the record attached with it (SKILL.md, Approval scope, rule 1). A reply that is not a clear yes files nothing, each ticket is a draft, and the run goes on. It is not a denial (SKILL.md, Approval scope, rule 1).

Which tracker: the tracker of the source tickets the item came from, the first when they differ. An item from a file or text input, or from a Salesforce case, goes to the primary repository's GitHub issues on a `github` remote. With no tracker it is a draft.

A run that ends `prepared` (a host other than `github`, "do not publish", or a denial before the first push) files nothing. Write each ticket it would file as a draft: its body and its record, in the files `record.md`, Files, names. The report lists each draft with the command or tool that files it, before the publish commands. It says to add each filed ticket to the body's Follow-ups before publishing.

Every draft, on any run, including each ticket of a non-yes reply, is logged in `run.md` as `- draft <file>: <one line>`, is listed in the report's Open items with its files and the command that files it, and, when the run writes a handoff, keeps a local id there (`handoff.md`, Raised tickets).

The pull request body and the continued comment carry at most one line per ticket: what it holds, in one line, and its ticket reference (`pr-body.md`, Follow-ups). An item settled or put to the user is not listed in Follow-ups. A new ticket's record names the branch, and the pull request once one exists.

## Ticket text and records

A ticket's body or comment is written for the ticket's readers: what changed for them, what happens next and who it waits on, what is not done and the ticket tracking each. A file or a line only where the reader opens it to act, as when the ticket asks them to run a check. Never a branch, check output, commit id, criterion evidence, run, step, pass, level, verdict or another term the loop coined.

A pull request link is allowed, as where to follow the change. A ticket body or comment for a later step the change owes says what allows the step and which release it must come after, at the earliest the one that ships what the step removes, named by what that change does and never by a version number the run guesses.

The technical detail goes in a ticket record, a Markdown file written first in the run's record. The local copy is the source of truth and an upload a copy. Attach it to the ticket.

- A new ticket's record is the handoff context a later session needs. It names what the item is, why it matters, where the evidence is (files, lines, commits, checks, the record path), and what done looks like.
- A source ticket's record holds the criteria with their evidence (a check, a test name, a commit or a line of output), each met, not met or not confirmed.

Several open items that go to one ticket take one comment and one record holding a section per item, written as `item-<k>.md` and `item-<k>-record.md` under the lowest `<k>` of them, so the ticket keeps one artifact per branch.

Every body and record file is written with the file tool first, in its own call, and its posting command then runs alone in its own shell call, naming only that path. Before each post, check that its reader will act on it and that it holds nothing they would not say themselves.

Log a ticket in `run.md` as soon as its filing or comment returns, `- ticket <ref> <new | existing | source> artifact <number | none>: <one line>`, with `none` until the attach returns. Then log it again with the artifact number. A later run reads the latest line for a ticket.

## Backends

One action, "attach a record to a ticket", has one form per tracker. Every path is absolute. A title typed in a command holds no backtick, `$` or double quote, since PowerShell reads those inside double quotes. Reword a title that would. A form that passes a file with `@` has its quotes around the whole token, `"@<absolute path>"`. This is an exception to the placeholder rule, since `@"<path>"` at the start of a token is a parse error in both PowerShells. A `gh api` endpoint is in double quotes with the owner and the name of the repository written out, since PowerShell reads an unquoted brace as a script block. A tool is listed when the session can find it: the host names an MCP tool `<server>-<tool>` and may hold tools behind a search tool.

- GitHub issues: search with `gh issue list -R <owner>/<repo> --search '<terms>' --state all --json number,title,state,url`, the terms in single quotes and holding no single quote, backtick, `$` or double quote (a term that would is left out). File with `gh issue create -R <owner>/<repo> --title "<title>" --body-file <absolute path>`, whose printed URL ends in the issue number `<n>`. Comment with `gh issue comment <n> -R <owner>/<repo> --body-file <absolute path>`. Each of the three passes `-R` with the `<owner>/<repo>` of the item's tracker (off github.com, `-R <host>/<owner>/<repo>`, as `multi-repo.md`, Host, says). So every command names the repository the attach does. Attach the record as an issue artifact through the REST API, which needs no particular `gh` version: `gh api --hostname <host> --method POST "repos/<owner>/<repo>/issues/<n>/artifacts" -f name="<name>" -F "body=@<absolute path>"`, with `<name>` the text `Record for <branch-slug>`, the record's slug (SKILL.md, Record), since GitHub refuses a `/` in an artifact name, and add `--jq .number` to that command to print the artifact number, which the record keeps. On a later run update that same artifact, whose number the record keeps, with `gh api --hostname <host> --method PATCH "repos/<owner>/<repo>/issues/<n>/artifacts/<number>" -F "body=@<absolute path>"`. GitHub keeps it as a new version. One artifact per ticket and branch. Issue artifacts are in public preview.
- Azure DevOps work items (an `AB#` ticket, or a new item on the tracker of `AB#` source tickets): search, file and comment through the Azure DevOps MCP tool when one is listed, else as follows. Search with `az boards query --org https://dev.azure.com/<org> --project <project> --wiql "SELECT [System.Id], [System.Title], [System.State] FROM WorkItems WHERE [System.TeamProject] = '<project>' AND [System.Title] CONTAINS '<terms>'"`, with each `'` in `<terms>` doubled and a term that holds `"`, `$`, a backtick or a backslash left out. File with `az boards work-item create --org https://dev.azure.com/<org> --project <project> --type <type> --title "<title>" --description "@<absolute path>"` and comment with `az boards work-item update --org https://dev.azure.com/<org> --id <n> --discussion "@<absolute path>"`, the file holding the text as HTML paragraphs, since those fields render HTML. `<type>` is the work item type of the source ticket the item came from, the first where there are several, which its project's process has. A process can hold a type's text in a field other than the description, as many hold a Bug's in `Microsoft.VSTS.TCM.ReproSteps`. A line of an instruction file, or an `instructions` entry of `.reimagine.json`, names that field for a type by its reference name. With no such line, read that source ticket. Where its description is empty and one other long-text field holds its text, the new item's text goes in that field. Otherwise it goes in the description. For another field, pass `--fields "<reference name>=@<absolute path>"` in place of `--description "@<absolute path>"`, or give an MCP tool the field by that name. `<org>` and `<project>` are those of that ticket's `ado:<org>/<project>#<n>` reference. Attach the record through the MCP server's attachment tools when listed (upload, then link to the work item). Today the tools named `wit_work_item_attachment_upload` and `wit_work_item_attachment_link`, each under the host's `<server>-<tool>` name. With no such tool the record stays local and the report says so.
- Salesforce: comment only, through its MCP tool. No ticket is filed there and no record attached. An item from a Salesforce input is filed on the primary repository's tracker.

A filing or comment for an open item that fails (a non-zero exit) or is refused is handled like a non-yes to the question above, and is never retried or done another way: the item stays a draft with its files, logged as a draft, the body carries no line for it, the report names the failure or the refused call in full, and the run goes on.

It is not a denial under rule 3, so the run does not end `blocked` for it (SKILL.md, Approval scope, rule 1).

A failed, refused or impossible attach, on any tracker, is not retried and not done another way. The report names the local record and says it was not attached and why. For a `prepared` draft the report gives the file command, then the attach command with the issue number to fill in.

Return to the step that sent you here.
