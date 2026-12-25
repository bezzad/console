# m123: voice dictation in the console message box

## Why
The owner (2026-12-03): the Claude app's own microphone writes Persian very well; the console had no way to speak.
That service has no public API, so the console uses the browser's own speech recognition (Web Speech API), which
types Persian live in Chrome (phone and PC) and Safari, with no server, no cost and no foreign host.

## What changes
- CON-42 (new): a microphone button in the message box (the new-session start and the chat use the same box); the
  words appear live in the box; hidden where the browser has no speech recognition.
- CON-44 (new): listening state, stops on send or error, refused microphone, no upload.
- CON-43 (new): the dictation language follows the page language (fa-IR or en-US) and can be switched on the spot.
- No new setting. Nothing is sent to Dalan: the browser's own speech service hears the voice.
