# m131: each microphone error says its own cause

## Why
The owner (2026-12-04), on an iPhone: in English the microphone takes permission and then does nothing; in Persian a
box tells how to give permission. Language must not decide permission. The page called every refusal
"permission refused", but `service-not-allowed` and `language-not-supported` mean the device's speech service is off or
has no such language, and a recognition that ends at once without a word was silent.

## What changes
- CON-51 (new): the error code decides the message; the box shows the error code
  and language.
- CON-52 (new): a quick end with nothing heard says so; opening the microphone no longer focuses the message box (the keyboard would take the audio away on iOS).
- No new setting.
