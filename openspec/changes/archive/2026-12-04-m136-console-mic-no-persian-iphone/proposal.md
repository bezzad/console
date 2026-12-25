# m136: Persian dictation on an iPhone

## Why
The owner tested on an iPhone (console added to the Home Screen). English dictation works there. Persian fails with
`service-not-allowed · fa-IR`, but the box said "Microphone permission was refused" and that iOS does not allow speech
in a Home Screen app. Both are wrong: the permission is fine, and Home Screen apps can use it. Apple's dictation has no
Persian, so the speech service refuses `fa-IR`. The box also said the keyboard's microphone types Persian, which is
not true on an iPhone either.

## What changes
- CON-46: only `not-allowed` is a refused permission. The Home Screen case is removed.
- CON-51: `service-not-allowed` and `language-not-supported` always say the device's speech recognition has no such
  language (on every device), and the box has a button to speak in the other language.
- The keyboard hint no longer promises Persian.
