## Context

The speech worker already fetches, checks and keeps the files in IndexedDB.

## Decisions

- The service worker imports `speech-worker.js` and uses its fetch, check and store code, so there is one copy and the same
  storage. The page asks the console to have the files (POST with CSRF), then asks the service worker to bring them.
- No service worker, or none that answers: the speech worker fetches them itself, as before.
- One job per service worker. Every open page hears its progress; it stops when no page wants it.
- While preparing, the button is `aria-disabled`, not `disabled`, so a long press still opens the language menu.
- A failed preparation is a small note at the microphone, not a toast. Errors while dictating stay as they are.

## Risks / Trade-offs

A browser may stop a long-running service worker; the page's waiting limit then reports it and a press tries again.
