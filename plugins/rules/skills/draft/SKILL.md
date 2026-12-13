---
name: draft
description: 'Check a draft written for someone else, such as an email, a reply, a ticket or review comment, a bug report or a pull request description: settle its reader before the first draft, and run the check before each version is shown or published. Use whenever this session writes a message that another person will read. Not for a commit message or a code comment.'
---

# Draft

This covers a message to someone else and a diagram or table sent with it. Run the check on the finished text of each version, before that version is shown or published, even when the skill is already loaded. Run it yourself and launch no agent for it, since verifying needs what this session did. The check strikes, moves and verifies. It never adds detail.

## The reader

Before the first draft, settle who reads the message and what it is for. Check a draft written before this skill was loaded against the reader settled now.

If the user names no reader, and the thread and earlier messages in the same place show none, the place the message goes gives one:

- A ticket, in every field and comment, and a bug report go to a reader who does not open the code and has no agent to explain the text.
- A pull request description and a review comment on code go to a reader who opens the code.

Where nothing gives one, pick one. A bug report has a second reader, whoever fixes it. Where the sender has traced the fault, put its place in the code in a line of its own at the end, for them.

## Strike

- Each that no reader of the draft will use:
  - a commit id, build number, file name, test id or count;
  - a name from the code, the database or the pipeline;
  - an explanation of a mechanism or of how a check was made.

  For a reader who does not open the code, a struck name the text still needs becomes what the reader sees. Else it becomes what the thing does.
- A decision handed to the reader that is the sender's to settle. That includes an invitation to reverse or approve again what the sender already did, and a stated plan to go on doing what the message already shows.
- A sentence that restates a source the draft names.
- More than one sentence on what was not checked. A single sentence says what, and what stands in its place.
- A heading or phrase about the draft itself, such as its length or that it summarizes.

## Move

For a message whose purpose is to report a result, such as the evidence of a test, put the result first, after any greeting. Move what stood before it after it. Write the result in the reader's words: passed, failed or not checked, and what they see. Put where, when and on which build the check ran in one last line, when the reader needs it to trust or repeat the check.

## Messages that go out together

Check each against its own reader, then read them as a set. Where each reader can open the others, state a fact they share once, in the message the others belong to or else the first, and the others point to it. A bug report keeps what repeating it needs.

Where the user has accepted no draft of that kind, write one of a batch first and show it. Write the rest once the user accepts the form. A batch the user asked to see together, or whose posting is already approved, is written whole.

A turn can hold more drafts than one message can show whole. Then show whole only each draft whose approval the turn asks, which narrows the style's rule on whole drafts for that turn. Put the rest in the scratch directory the house rules name, in one file where their format allows, and name each file in the reply.

## Verify

- Verify each statement the sender has not checked. Settle the ones within your reach and list the rest beside the draft. A claim the draft took from this session's own brief or prompt is such a statement. A draft never asks its reader to verify what the sender can.
- A statement that something was not done or not covered is a claim about state. Check it against the record.
- Read a name or an example again at its source, as you would a location.
- Read side by side each pair of sentences that tell the reader about the same thing. Where two disagree, settle which is true and fix the other.
- In a copy shown for pasting, link an id at first mention where its base is verified.
- A statement about another draft, a post or a check is true at the moment of sending. Read it again when either side changes. A summary whose verdict rests on checks still running waits for them.
- What another person will do is written as asked, never as agreed, unless they agreed.

## Notes for the owner

Notes stay outside the draft:

- the reader the draft was written for, and whether the user named it; the style's Tone measure taken, as which earlier messages gave the voice, the density and the form, or that none was taken, and why;
- where a project rule and a line here or in the style's Drafts section differ, and which one the draft followed; what was left out and why;
- what could not be verified and how far you looked; and which sentence to check before sending.

A doubt in the notes excuses no sentence of the draft that states it as fact.

## Email

Write an email draft, or a draft with a table for a chat, as one HTML file with its links and tables. Put it in the scratch directory the house rules name, ready to open in a browser and paste. It is the only stored copy. The reply shows the draft as text taken from that file. Every other draft is Markdown. No draft is kept in two formats.
