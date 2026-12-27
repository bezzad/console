# Project chats through the AI Gateway

## Why

A local program sometimes needs an ordinary chat in an existing project. It should be able to use the account, tools
and connection already set up in the console and read the answer through the same API.

## What Changes

- Allow an optional project and a list of files. Keep every call without a project text only.
- Let only the owner enable this, choose a permission mode and set a separate running limit.
- List account choices and project names behind the existing gateway checks.

## Capabilities

### New Capabilities

### Modified Capabilities

- `console` extends the v1 gateway with project chats (CON-538 to CON-543).

## Impact

The gateway, chat, queue, Settings page and CLI change. No new dependency or store version. Any program with the token
can act in the owner's projects when enabled.
