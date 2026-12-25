# m270: Console bottom bar reaches the bottom edge in the iPhone home-screen app

## Why
The owner (2026-12-13, third report, v2.129.0, iPhone, iOS 18.7): the bottom bar still ends about 59px above the
screen's bottom, with an empty band under it. m247, m266 and m268 fixed the bar's own margin and padding, but the cause
is the page: in a home-screen app with `black-translucent` and `viewport-fit=cover`, WebKit gives the page a viewport
the status bar's height shorter than the screen. `#app` is `position: fixed; inset: 0`, so it ends there, and the bar
with it. The Chromium tests never show this bug.

## What changes
- CON-201: in the iPhone home-screen app the console takes the whole screen (`screenFill()` in `app.js`: only with
  `navigator.standalone`, only when the window is as wide as the screen and the viewport is short by at most 100px).
  Android and a smaller iPad window keep the viewport. On Android the bar's buttons sit in its middle, with no margin.
- CON-188: unchanged in meaning; its scenarios name the home-screen app.
- Browser tests: an iPhone home-screen app with WebKit's short viewport (393 by 793 on a 393 by 852 screen), and
  Android (412 by 915) with the buttons centred. Real WebKit on a real iPhone cannot run in CI.
