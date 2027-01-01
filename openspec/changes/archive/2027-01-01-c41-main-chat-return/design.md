# Design

## Context

The store maps each continuation to its parent. A thread can replace the main chat on a small screen or open beside it on a wide one.

## Goals / Non-Goals

Keep the existing history cursor, live event sequence and draft handling. The page needs no persistent message storage or new endpoint.

## Decisions

- Index continuations by parent for each store snapshot. This avoids scanning all links at every move. Walk back by parent for pages and titles. Remember visited IDs so a loop ends the walk without a fixed limit.
- When a thread replaces the main chat, detach the rendered list with its state. Reusing the nodes shows live messages immediately and avoids parsing them again. A separate copy of the message text would miss the state of tools and reactions.
- Fetch the latest page and use its session ID and event sequence to resume. Replace the list in one step. If the reader moved, fetch enough older pages to restore the visible line.

## Risks / Trade-offs

- A long list uses memory while detached. Keep only one list and release it on return, sign-out or expiry.
- A late response can belong to a different chat. Only the latest opening may update the list. A refusal clears the restored messages.
