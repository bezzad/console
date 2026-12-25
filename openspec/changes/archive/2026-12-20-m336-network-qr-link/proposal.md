# m336 · Network: a QR that really scans, and a clear link field

## Why
On an iPhone (Safari and the home screen app) **Scan QR code** always said "Camera or QR scanning unavailable": the page
used only the browser's `BarcodeDetector`, which Safari does not have, so it failed before it even asked for the camera.
The "Link or JSON" field was empty, so the owner did not know what to paste.

## What Changes
- The QR is read in the page: the browser's `BarcodeDetector` when it reads QR codes, else jsQR 1.4.0 (Apache-2.0),
  kept in `Console/web/vendor` and loaded only when a scan starts (rule 7: nothing from another host).
- **Choose QR photo** reads a photo or screenshot of the QR (works where the camera is not allowed).
- A camera or photo failure says its real reason (not a secure address, camera denied, no camera, camera busy, no QR
  in the photo, photo not opened) and what to do instead.
- The field has made-up samples of every kind, a help line on what to paste and where to copy it, and says at once what
  the text is ("VLESS link recognized", "JSON recognized: VLESS outbound") or why not. Continue says what is missing and
  keeps the form.

## Capabilities
### New Capabilities
None.
### Modified Capabilities
- `console` adds CON-361 and CON-362.

## New settings
None.

## Impact
The embedded console's network page (`network.js`, `i18n.js`, `app.css`, a camera icon, `vendor/jsQR.js`), its browser
tests, `docs/CONSOLE.md` and `docs/CONSOLE-UI.md`.
