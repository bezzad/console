# m337 · Network: the QR only by camera

## Why
The camera scan of m336 works on the iPhone. The owner wants two ways only: the camera, or the link typed or pasted by
hand. The "Choose QR photo" button goes.

## What Changes
- Settings › Network has no photo or gallery picker; the camera scan and the "Link or JSON" field stay.
- Camera errors say to paste the link instead of choosing a photo.

## Capabilities
### Modified Capabilities
- `console` changes CON-361.

## New settings
None.

## Impact
`network.js`, `i18n.js`, the network browser tests, `docs/CONSOLE.md` and `docs/CONSOLE-UI.md`.
