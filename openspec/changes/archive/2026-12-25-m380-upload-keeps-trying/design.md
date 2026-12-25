## Context

Before this change the page gave up after `upload_tries` (5) failures in a row: the tile became one red line with no way to try again, and the file object was forgotten. Pressing Send then removed every failed file from the box and sent the text alone. A browser upload also ended after `upload_wait` (90 s) in total, so a 256 KB piece never finished on a line under about 3 KB a second.

## Decisions

- Final refusals are only HTTP 413 and a 400 of the console itself. Everything else (no answer, 5xx, 404, 408, 429, a page of the relay) is a connection problem. "Upload cut short" (CON-306) is a 400 of the line, so its answer says `retry`.
- `upload_wait` counts from the last byte that moved. A browser also counts bytes that only reached its own buffer, so a piece can still look quiet on a very slow line: after a failure the next piece is half as big, down to 16 KB, and doubles again after each piece that lands.
- What wakes a waiting upload: the browser's `online`, the page visible again, the chat's stream open again, Try again. A piece that has not moved since the line broke is cut and sent again, because a phone that changes its network leaves it hanging.
- `upload_tries` stays for the Terminal tab: there is no tile to wait in, so it must end with an error.
- The held message is the box itself: the text is read-only while it waits, and the normal send runs when the last file is up. So it gets its id once, and CON-113 and CON-317 cover it from there.
- Another chat opened during the wait: nothing is sent there. Back in its chat, the wait goes on if the box is unchanged.
- A photo waits in the console's memory for an hour. If the console says a file of the message is gone (a restart), the page still has it, sends it up again and then the message.
- After a sign-in in another tab the page asks for a new csrf token, so nothing has to be loaded again.

## Risks / Trade-offs

- When only the answer to the last piece is lost, the file goes up again from 0 and a copy stays in the console's file store.
- The sign-in opens in a new tab. In the installed app on an iPhone this was not tried.
