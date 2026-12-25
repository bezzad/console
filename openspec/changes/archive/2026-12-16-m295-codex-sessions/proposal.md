# m295: Codex chats are kept and listed

## Why
The owner had a chat on Codex (model astra) in the console. Back to go on with it, the chat was not there: no Codex or GPT
chat shows on the Chat tab, the session list or the sections. Codex keeps every chat in its own file
(`~/.codex/sessions/…/rollout-…-ID.jsonl`), but the console lists only Claude's transcripts, and a chat begun on Codex
never got a session id: once its page closed, it could not be opened again.

## What changes
- CON-296: a chat begun on Codex takes its Codex thread id as its session id. The console lists Codex sessions with the
  Claude ones, read from Codex's own rollout files (so they stay after a restart): engine and provider "codex", the GPT
  model, its project, its app; its history is the owner's words, Codex's answers and its tool calls. Opening one runs on
  Codex and resumes the same thread. `/rename` names it in the console. Codex's own sub-agents and a Codex thread that runs
  under a Claude session (CON-97) are not listed. A move to Claude goes on in a new Claude session that carries the Codex one
  (one thread, as CON-101), with its words as context.

No new setting.
