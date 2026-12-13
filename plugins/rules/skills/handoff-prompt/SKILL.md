---
name: handoff-prompt
description: 'Write a handoff prompt: a prompt that carries work from this session to a later one, from a summary of a discussion or a single idea, leaving the thinking to that session. Use when the user asks for a handoff prompt, or for a prompt that carries work to a later session. Not the typed handoff file an audit reads.'
---

# Handoff prompt

Write one prompt that carries this session's work to a later session, for the user to paste.

## The definition

These three items, in the user's voice, define the prompt. Work from them as worded here.

- A handoff prompt carries work to a later session: enough context and background that the session understands what the work is and why, my settled decisions and open questions as I left them, and nothing more specific than I was. It suggests nothing, asks nothing of anyone else, and leaves the thinking to that session.
- Prose written for an agent, such as skills, prompts, and instruction files, has two readers: the agent that follows it and the person who reviews it. Write each rule as one plain sentence, with its reason. A sentence holds one idea, at most 25 words and no semicolon. A condition too long to share a sentence with its rule gets its own sentence, and the rule follows in the next. The general rule comes first, and each exception gets its own sentence. One term names one thing. Steps done in order are numbered.
- A procedure or an output shape the request didn't ask for is added only for a failure that happened. When a failure calls for a rule, first widen or replace the rule that already covers the case. Add a new rule only when none does.

## What travels

The user's request says what travels: a summary of a discussion, or one idea.

Send an idea as the idea in the user's words. Add why it came up and what is known. Say it is not worked out. Add no option, plan or answer.

In a summary, give what was settled, the facts it rests on with when and how each was checked, and the open questions for the user.

Keep both no more specific than the user was.

## Nothing suggested

An unsettled item is an open question for the user, never an ask of anyone else and never a suggested answer.

## The receiver

The receiver has nothing of this session. Unless the user names another, it is a Copilot session, so name the repository, branch, commit and the files worth reading. If the user names a receiver that cannot open files, give no paths. Define each term this session coined, or replace it.

## Output

Give the prompt in one fenced block for pasting. Write no file. After the block, add one line on what was left out on purpose or is unverified.
