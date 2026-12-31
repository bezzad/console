# Design

## The server

**Backward reading, no index.** A cache or an index needs one read of the whole file after each start of the console, and that first opening is the slow one the owner meets. So a page is read from its end in blocks, line by line (a line is decoded only when it is whole, so no character is cut at a block's edge), until it is full.

**The same words as the full history.** A row of a transcript becomes the same items on both ways; only the walk differs. A test joins all pages of made-up transcripts and compares them with the full history.

What a row alone cannot say is looked up around the page, within the same read limit:

| Needs | Found by |
|---|---|
| the ✓ line of a turn that began on an older page (time, tokens) | reading on back to the turn's first message |
| a turn's cost (a running total per process) | reading on back to the total before it |
| a cost or the end of a turn written after the page's end | a short look ahead |
| the clear (the first compact after its time) | reading on back until a row older than it |
| a carried parent | the next file of the chain, after this one's first row |
| Claude and Codex turns by time | a page of each, merged, cut where one of them is not known yet |

When the limit ends first, a ✓ line shows only its hour and no message is missing.

**The cursor** names the file of the chain, the byte where the page began in Claude's and in Codex's file, and the oldest time already shown. Transcripts only grow at their end, so it stays right while the chat goes on. It is checked: the file must be one of this chat's chain and the byte the start of a line. A changed file is 409, and the page opens the chat again.

**By time.** A move (CON-420), a file of a thread (CON-382) and a message not written yet (CON-317) are on the page that holds their time, so each is on one page.

**Titles.** Finding a session read its whole transcript for its name, under one lock. The history needs no name: it takes what is known and reads only the head and the tail.

## The page

One opening at a time: each gets a number, and a late answer of an older one is dropped. The same chat drawn again stays until its new list is ready, then changes in one step.

`hello` says how many missed events follow (`back`). The page keeps them until the last one is there, then shows them in one step and goes to the end, unless the reader holds a place in an answer that still runs.

An older page is drawn above when the hand rests. `chatScroll` keeps the line being read on its place, as for any change above it (CON-441); it never uses the browser's own anchoring, which iPhone Safari has not.
