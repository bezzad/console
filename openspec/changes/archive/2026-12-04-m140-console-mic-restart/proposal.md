# m140: Dictation that stops and starts again, and a send that survives a dropped stream

## Why
The owner tested 2.2.0 on a phone: after stopping the microphone to fix the text and starting it again, nothing more
was typed. After two or three stops and starts, a message could not be sent ("The session is not connected") until
the text was cleared or a new session opened. English results were also garbled.

Causes found in `voice.js`: a new recognition started while the old one was still ending (the browser gives the new
one nothing, or an `aborted` error the page ignored); the old one's late results still wrote into the box, with the
new start's text as their base; and a browser that repeats the whole phrase in each result (iOS) doubled words. In
`chat.js`, a send while the event stream was reconnecting was refused instead of waiting for it.

## What changes
- CON-60: a new dictation starts only after the old one ended; late results of an old one are ignored; repeated
  phrases are not doubled.
- CON-61: a message sent while the session's stream is reconnecting is kept, the stream reconnects at once, and the
  message goes out when it is back.
