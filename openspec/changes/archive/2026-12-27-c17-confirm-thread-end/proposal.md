## Why

On a phone the owner touched Cancel of a waiting thread by accident. The task was cancelled at once, and a cancelled or
closed thread cannot be brought back.

## What Changes

- A card's Cancel, Close all stopped, and End and Archive in a thread's own chat ask first (CON-150).

## Impact

- The page only: `chat.js`, `i18n.js`. No server or API change.
