## Why

The owner wants voice settings without anything about downloading, and the files brought in the background by the service worker.

## What Changes

Settings keep only the language and the on/off switch. The service worker fetches, checks and keeps the speech files after startup.
Progress, readiness and errors of preparation show only at the message box's microphone.

## Capabilities

### Modified Capabilities

- `console` changes CON-545, CON-548 and CON-550 and adds CON-556.

## Impact

`sw.js`, `speech-worker.js`, `speech.js`, `voice.js`, Settings › Language, the composer and browser tests. No server, policy or
storage format change.
