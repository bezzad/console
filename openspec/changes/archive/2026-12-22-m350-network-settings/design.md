# Design

## Context
A receipt already tracks the background job. The owner saw a sing-box update "after 5 minutes". The console log of that
update shows 15 seconds from press to done, with one progress answer each second. The steps panel was drawn in
`#network-flow`, at the top of the Connections box and above the visible part of a phone, while the pressed button only
turned grey. The finished panel stayed there until Close, so it was first seen on a later visit to the top of the page.

## Goals / Non-Goals
Keep feedback at the action and keep SSH approval unchanged.

## Decisions
Use the same receipt and translated step names. Separate the local button state from SSH. Use the log writer lock for clearing and keep positive configured limits.

## Risks / Trade-offs
Clearing is irreversible. Confirm first and surface filesystem failures.
