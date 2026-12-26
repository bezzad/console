## Why

On a slow line one message came into the chat twice, and "not sent" was a red line inside the chat.

The cause: the console takes one message id once, but after two tries with no answer the page forgot the id. The message had
arrived and only its ack was late. The page ignored that ack, said "not sent", and the owner's next press sent the same text
with a new id. Four smaller holes led to the same: the given-up message stayed in the page's queue and went later by itself;
the console forgot the ids when a chat closed or the console restarted; a new chat with no id yet became a second chat after
a dropped connection; and the page looked for the same text in the history, so a message like an older one could be dropped.

## What Changes

- An error that says a message was not sent is a toast, never a line in the chat, in main chats and threads, on both engines.
- The same message sent again after "not sent" keeps its id. A late ack frees the box and takes the toast away.
- A text or files changed after "not sent" go as a new message, and the earlier one is withdrawn if it had not arrived.
- The console remembers the ids it took over a closed chat and a restart, and the history says which ids it took.
- A new chat keeps one name for its connections, so a dropped line never makes a second chat.

## Capabilities

### Modified Capabilities

- `console` (CON-113, CON-317, new CON-492, CON-493)

## Impact

`chat.js`, `ui.js` (the toast helper returns its element), `Chat.cs`, `Api.cs`, `Config.cs`. A new key `sends` in the store
(its version stays; an older console ignores it). One new setting: `sends_kept` (500).
