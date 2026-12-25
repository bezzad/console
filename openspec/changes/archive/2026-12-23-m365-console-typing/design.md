## Context

The composer measures its text on every input. The conversation shares a column with it. The browser can clamp the scroll position during layout, before the chat observes the final size.

## Goals / Non-Goals

Keep typing steady without changing the keyboard limits, caret visibility, draft storage or CON-441.

## Decisions

Measure a message on successive frames after each edit. Deliver stream updates between edits so normal following is measured separately. If measuring the text disturbs the chat, isolate that measurement and leave scroll decisions in scroll.js.

## Risks / Trade-offs

A final position alone can hide a jump. Check intermediate frames and exercise growth and deletion on both a touch viewport and a desktop.
