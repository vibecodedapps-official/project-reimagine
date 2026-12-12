# The posting step

Take `<record>`, `<round>`, `<worktree>` and `git <c>` from `SKILL.md`, Record and workspace, and `<scripts>` from its Scripts paragraph. A record with no drafts, or a draft that the round's `reading.md` does not record as shown whole, ends the step with one line saying to run the review first.

## The forge

Posting needs four things of a forge: a comment, its anchor to a file and line, a vote, and the threads with their status. On GitHub they come from `gh`, through `gh api` where no subcommand gives one. On another forge the step posts only when the session lists a tool that gives all four. A thread resolution, a ticket edit and a merge run only where the session has a tool for each. Otherwise, and whenever the user asks, write the export below. No run fails for a missing forge tool.

## Before any post

1. Leaks. Run `node "<scripts>/posts.mjs" leak --home "<home>" --user "<user>" --host <hostname> --record "<record>" --worktree "<worktree>" --model <model> --plugin "review:run" --plugin "review/run" --plugin reimagine "<draft>"...` over every draft and, for a vote that asks for changes, the file of its one line, `<round>/outbox/vote.txt`, written now, with this machine's home directory, user name and host name, `<hostname>` being the machine's and `<host>` below the forge's, `--model` once for each name of the session's model, and of the model the reviewing agent's launch named where it named one, since the host shows a session no other model of a launch, the family name as one word and the full id, and once for `Copilot`, this host's assistant, a hit on which inside a file name of the reviewed repository, `.github/copilot-instructions.md` for one, is the repository's own as below, and `--worktree` once more for each other local path the request named or resolved: the reviewed clone, and every repository or file given by path.

   The script looks by itself, as the kind `assistant`, for the assistant of the host it was written for and that assistant's maker, names a model of this host can carry too. Exit 1 names each draft that leaks and the kinds. Under it, each hit gives its kind, its line in the draft and the string found. Such a draft is rewritten in `drafts/` and not posted until the check is clean. A hit may be the reviewed repository's own, in the path of a draft's header or in code a comment quotes, a folder named as the model is or a file named for the assistant, for one. That is no leak, and the draft is posted once the user, shown every hit the check printed with the line it sits on, has said of each by name that it is the repository's own. A yes for one hit covers no other, one of the same string included. Read each draft too for a model, agent, tool or term of the run, which the script cannot know.
2. The gate. On GitHub read what the base branch requires and what the user may do: the `pull_request` rules of `gh api --hostname <host> repos/<owner>/<repo>/rules/branches/<base branch> --paginate`; `gh api --hostname <host> repos/<owner>/<repo>/branches/<base branch> --jq .protection.enabled`, true for a classic rule, whose terms this read does not give; and `gh api --hostname <host> repos/<owner>/<repo> --jq .permissions.push`.

   Beside each draft show its effect on the merge gate from those reads alone. A vote that asks for changes blocks, and an approval counts as a vote, where any `pull_request` rule's `required_approving_review_count` is 1 or more and the user can push. An anchored comment blocks until its thread is resolved where any `pull_request` rule's `required_review_thread_resolution` is true. With no classic rule on, a draft changes nothing where no `pull_request` rule applies, and a comment where none requires resolved threads. Every other case, a refused read and another forge among them, is `not determined`, with the read that left it open. Check that the summary for the person who gates the merge agrees with them.
3. Approvals. Ask for each outward action by name: each comment by its file name, the vote and its kind, each thread resolution, each ticket edit and a merge. Nothing runs without its own yes. The summary for the person who gates the merge is posted only as a comment approved by name; otherwise the user sends it.
4. Fresh reads. Just before the first post, read the head and the threads again, saving the threads as `SKILL.md`, Record and workspace, says. A head that moved after the drafts were checked stops the step and names the citations to read again. Where that round kept a `description.md` and the title or body, scanned for credentials the same way, differs from it now, show the new text and ask again by name for each draft that holds a point on the description.
5. Compare. Run `node "<scripts>/posts.mjs" compare "<round>/drafts" "<round>/threads.json"`. A `posted` draft is not posted again. A `differs` or `twice` draft is reported with both texts and left for the user. Only a `missing` draft is posted.

## The posts

Post one at a time, each from its draft's file, the body being the text under the header, written to `<round>/outbox/<draft>` first. Right after each, write the forge's id of the new comment into the draft's header as `posted: <id>`, or as `posted: <thread id>/<comment id>` where the forge numbers comments inside each thread, and add a line to `<round>/posted.md`, before the next post.

- An anchored comment on GitHub: `gh api --hostname <host> repos/<owner>/<repo>/pulls/<n>/comments -f commit_id=<head sha> -f "path=<path>" -F line=<line> -f side=RIGHT -F "body=@<outbox file>"`, its `id` taken from the reply.
- A summary: `gh api --hostname <host> repos/<owner>/<repo>/issues/<n>/comments -F "body=@<outbox file>"`, its `id` taken from the reply.
- The vote: read the user's vote first, the state and `commit_id` of the user's latest review in `gh api --hostname <host> repos/<owner>/<repo>/pulls/<n>/reviews --paginate` that is `APPROVED`, `CHANGES_REQUESTED` or `DISMISSED`, since each comment posted on its own makes a `COMMENTED` review.
  An approval the user approved is cast unless that review is an approval whose `commit_id` is the head sha read again in Before any post, item 4, since an approval of an earlier head does not count where a rule requires approval of the latest push.
  A request for changes the user approved is cast only when that review is not one.
  An approval names the commit the round read. Just before it, read the head once more, `gh api --hostname <host> repos/<owner>/<repo>/pulls/<n> --jq .head.sha`, and where it is not that head sha cast no approval, make no merge and say the head moved while the comments were posted. Else `gh api --hostname <host> repos/<owner>/<repo>/pulls/<n>/reviews -f commit_id=<head sha> -f event=APPROVE`.
  A request for changes is `gh pr review <n> -R <host>/<owner>/<repo> --request-changes --body-file "<outbox file>"`, the file `<round>/outbox/vote.txt` holding one line that names the blocking comments by title, checked by `leak` and shown with the vote's approval.
- A thread resolution, a ticket edit or a merge: through the tool the session has for it, each after its own yes.

A post the forge refuses stops the step. Name the draft, quote the forge's answer, and post nothing after it. A step that stopped part way is run again with the same request, once a refused draft is corrected. The compare above leaves out what is already posted.

## After posting

Read the threads again, save them, and run the compare once more. Every posted draft prints `posted`. Any other line is reported with the draft's text and the forge's. Then end as `SKILL.md`, The end of a run, says.

## The export

Run the leak check of Before any post, item 1, first. A draft that leaks is rewritten, and nothing is exported until the check is clean or the user has said by name, as that item has it, that each hit left is the reviewed repository's own. Then write `<round>/export/`: one file per draft, under the draft's name, in the order to paste. Each starts with its anchor, `Anchor: <path>, line <line>` or `Anchor: the pull request itself`, a blank line, and the text. Say where it is and that the user pastes each file and its vote by hand. Return to `SKILL.md` for the end of the run.
