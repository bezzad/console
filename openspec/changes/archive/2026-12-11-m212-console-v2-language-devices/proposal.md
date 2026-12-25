# m212: Console v2: Language page and the device flows

## Why
Step 7 of the m206 plan: ⚙︎ Settings → Language and → Devices must look and work like the approved prototype. Language
was one select; Devices sent the owner out of the console to Dalan's device page and only listed commands.

## What changes
- CON-166 (added): Language: "Interface language" as two choices (Aa English · Left to right, فا فارسی · راست به چپ)
  with a check; "Dictation" with the recognition language on its own (Follow interface language, English US/UK,
  Persian, Arabic, German, French, Spanish); a mixed-language chat preview; a note at the end.
- CON-167 (added): Devices: "Add a device"
  asks the kind (computer with the six-digit code, phone or tablet with a QR) and runs the real flow inside the console:
  the QR of Dalan's one-time link (`POST /.dalan/passkey/device`, SITE-61) with the time left, Copy link, New code and
  Cancel; or the setup command with Copy and the code field (`POST /.dalan/passkey/approve`, SITE-62) with its errors.
  "Other ways" keeps `dalan passkey link`.
- CON-96 (changed): Add a device runs inside the console, no longer a jump to the device page.
- CON-43 (changed): the dictation language is also picked in Settings → Language, and a picked one stays when the page's
  language changes.
- CON-47 (changed): the interface language is two choices in Settings → Language.

## Kept as shipped
Dalan's device page (SITE-61) stays for other sites. No new Dalan API: the list of connected devices and the device name
field of the prototype need one, so they are not shown (no sample data). The settings page heading with icon and the
settings menu look stay for m213. `docs/UI.md`, `ui/*` are not changed.
