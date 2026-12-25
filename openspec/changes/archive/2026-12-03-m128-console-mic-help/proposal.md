# m128: console microphone: why it was refused, and the language by long press

## Why
The owner (2026-12-03): on an iPhone the microphone button at once said "Microphone permission was refused", with no
prompt and no way to go on (on iOS, speech recognition is not allowed to a website added to the Home Screen, and it needs
Dictation on). Also: too many buttons take room on a phone, so the FA/EN button should go.

## What changes
- CON-46 (new): a refused or unavailable speech service shows a box with step-by-step instructions for this device
  (iPhone app, iPhone browser, others) and names the phone keyboard's own microphone as another way.
- CON-43 (modified): the dictation language is chosen from a menu opened by a long press on the microphone; the
  separate FA/EN button is removed. A tiny badge on the microphone shows the language (no extra width).
- No new setting.
