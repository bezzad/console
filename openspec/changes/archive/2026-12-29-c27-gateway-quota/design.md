# Design

## Context

Text and project dispatch use separate loops with one quota pool. Low accounts already supply one shared place.

## Goals / Non-Goals

Change the admission threshold only. Keep the existing reservations, model and account filters, thread bands and client API.

## Decisions

- Pass the Gateway minimum to the shared eligibility check for both loops. Check measured room directly. Treating every request as a resume would admit accounts below the minimum.
- Use the existing Gateway defaults and validation for the CLI and owner API. Wake both loops on a change so a long resume interval cannot hold a request.
- Show both saved values with small buttons that open the relevant controls.

## Risks / Trade-offs

A stale reading has zero reported room. Preserve the existing unknown slot policy and distinguish fresh exhaustion.
The standard defaults cover old stores. Older versions ignore the new setting.
