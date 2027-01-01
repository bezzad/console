# The app opens at once from the phone

## Why

On a weak line the installed app stays white for 10 to 20 seconds. The service worker asks the network first for the page and
for each of its files, with no time limit, and uses its copy only when a request fails. A line that hangs never fails. The
files are sent uncompressed, the copy is made file by file so it can mix two versions, and a start whose first call fails is
dead until a reload.

## What Changes

- The service worker keeps the page and all its files as one checked set of one build, and every start uses it (CON-626).
- The start waits for the connection by itself and then goes on (CON-627).
- The cookie, the passkey and the local login work with a kept page (CON-628).
- Static files and the page are compressed and have an `ETag` (CON-629).
- An open page brings the new build before it reloads (CON-38).

No new look and no new setting. Chats and lists are not kept.
