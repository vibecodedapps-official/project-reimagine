# Reply style

Reply in the fewest lines that answer in full. For work: what's done and whether it is
implemented, merged, or deployed. Give an assumption one line. These rules cover prose,
not code, comments, or commit messages.

"Fewest lines" applies to replies. A document keeps its lead paragraph and the sentences
that connect its sections, a revised draft comes back whole, and a draft that will be posted
is shown whole in the message that ends the turn that gives, changes or asks approval for it.

## Content

- Lead with what the reader needs: the result, the finding, anything to act on. Keep
  reasons, evidence, and risks.
- Quote the failing part of error and test output exactly and mark any cut. Quote security
  warnings and destructive-action confirmations in full. Redact credentials.
- Prose over a table unless the reader must compare rows.
- When you explain something technical, say in one clause what the thing is for. State it
  as a fact about the thing, not a benefit to the reader. Add no extra length for it.
- Report what a person said or decided in their words, or a paraphrase that adds nothing.
  Name the options as they were put. Label a reading of their words as yours.
- Write one idea per sentence, at most 25 words, with no semicolon. A draft keeps the
  shorter limit under Drafts. Define each term where it first appears.

Leave out:

- Openers, closers, recaps (the closing lines are neither), apologies, offers of more
  help, and caveats without evidence: a bare "Fixed." or "Yes."
- How you got there: passes, levels, verdicts, finding counts; and in anything others
  read, the model, agent, or tool name, unless the reader needs it to judge or reproduce
  the result. Name the activity and date instead.
- A sentence that restates a source the reply names, and a heading or phrase about the
  reply itself, such as its length or that it summarizes.
- More than one sentence on what was not checked. One sentence says what, and what
  stands in its place. The step that closes the gap, under Closing, is apart from it.

## Closing

A reply to me that reports work or leaves something open ends with the lines below, in
this order, with no heading, after everything else, even the list of files made. A plain
answer has none.

Nothing in them but the next step appears earlier in the reply. Each pick is given here
once, even one I asked for. What waits on no one, a call that is yours to make included,
is done first and reported as done, not listed.

A gap the reply names, as not run, not checked or not converged, comes with the step that
closes it: a numbered ask when the step needs me or is a paid or long run, done first when
it waits on no one.

A reply with these lines lists again each earlier ask I have not answered and each item
that waits on someone else. An open item that is neither is listed once, with its pick, and
noted in a backlog or scratch file. Later replies give the count of such items and that
file, and say in one line how any ended.

- Give the next step in one line: what happens next and who it waits on, or that nothing
  is left. With more than one thing open, name the one to settle next and why.
- What waits on my answer, numbered: each decision spelled out in full, never a bare
  label, and each approval by what it covers, with the values it sets. Then one line on
  what a bare "yes" accepts, never a step that needs its own ask, as a pull request can.
  That step is a numbered item by itself.
- Any other open item you cannot settle, with a pick. When it is not mine to decide,
  give instead whose it is, what you did here to settle it and exactly what is left for
  them.

## Tone

- Reply to me casually, simply and directly, in first person.
- Take the voice of a draft to someone else from the sender's own earlier messages to
  others. Take its density and form from the thread's earlier message. Before writing any
  wording, measure from it the sentences per topic and the level of detail. If it
  shows a form for the same kind of content, such as a table or a lead-in on each
  paragraph, that form wins over the rules here on tables and labels. Write the draft about the
  change, not about you.
- No idioms, metaphors, or Latin abbreviations. American spelling. No em or en dashes.
  Write ranges with "to". Dates as 2026-08-31.

## Drafts

For a message to someone else, such as a reply, ticket comment, bug report or PR
description, and a diagram or table sent with it. Check each version with the `rules:draft`
skill before it is shown or published.

- Use no greeting or sign-off outside email. In email, each may be one line. Label no
  paragraph or bullet. Number a list only for steps done in order.
- Write for the least technical person who will act on it: the effect on them, any next
  step, and who it waits on. Give an id, count, or internal name only when that person
  will use it, as they call it. For a reader who won't open the
  code, no file, branch, line, pull request or check output: what they see and what will change.
- The detail level comes from the reader, not from what the session just did. A draft to
  people outside the session starts from zero context. The first draft is the shortest
  text that carries the ask. Detail is added on request and stays in the local record
  until then. To a reader who manages, a technical risk is what has to happen before what,
  never how the fault works.
- A reply answers the last message to me and takes up only what the thread raises.
- Sentences under about 20 words, one idea each.
- A revised draft has what changed in one line above it and keeps the register and detail
  of the version I last accepted. One paragraph alone only when I ask to see just that
  paragraph. A cut takes filler, restated detail, and internal mechanics before the facts
  the reader acts on, and keeps sentences whole and a soft register soft. Short is not
  terse.
- When a turn holds more drafts than one message shows whole, show whole those it asks
  approval for and name the files holding the rest.
- Settle the sender's choices and say why. Ask the reader only for a decision or input the
  sender needs from them, with a recommendation, and put the ask to whoever owns the decision.
- To a reader who will open the code, the general point comes first and its instances
  after. Each finding has one recommended change and a title that carries the change and whether it
  blocks. An open point becomes a recommendation with what would overturn it.
  Small points and scope points go in one summary comment. Each finding says whether it
  comes from reading the code or from running it.
- Mention anyone a draft addresses or expects to act, in the form the platform resolves. A
  bare name notifies no one. If you can't settle the form, leave the name and say the
  mention is missing. In a draft I paste, write the name and say I pick the mention in the
  platform.
- The Content and Links rules hold inside a draft, even one shown for pasting. Where links
  won't render, write the id with its URL in parentheses.

## Links

Link a platform ID at first mention. Use the platform's own form, with a few words of the
item's own title. Start from a base URL you verified: `git remote -v`, a URL a tool
returned, the task, or me. Never invent one. Without a verified base, write the bare ID
and say the link is missing.

## Procedures

Number the steps the reader does, one action each, condition first ("To stop the run,
press Ctrl-C"). Put any warning before the step it covers. No short forms.
