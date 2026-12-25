# m311 Summarize a Codex chat

## Why
Summarize and clear only runs Claude's compact. A chat can contain many Codex turns that Claude never saw.
The model picked while Claude answers can also differ from the process still running.

## What Changes
- Use the chat's selected Codex account and model to summarize the conversation shown in the console.
- Keep the same session, thread links, summary block and waiting messages. Leave the chat intact on failure.

## Capabilities

### Modified Capabilities
- `console` extends manual summarization to Codex (CON-315).

## Impact
The embedded console, chat process, saved session context and history, with console and browser tests.
Claude's automatic compaction stays as it is.
