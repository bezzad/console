# m266: Console bottom bar docked to the bottom edge on an iPhone

## Why
The owner (2026-12-13, iPhone, iOS 18.7, Safari and the home-screen app): the bottom menu still does not stick to the
bottom of the screen. After m247 (CON-201) it still floated: a pill with a margin under it that kept 22px of the 34px
home-bar inset as an empty band, so the page showed through under the menu.

## What changes
- CON-188: on a phone the navigation is a bar docked to the bottom edge, edge to edge, with a line on top and no
  rounded corners or shadow; its buttons keep the centred row of at most 380px and the picked tab on `--brand-soft`.
- CON-201: the bar's background reaches the very bottom edge, under the home bar; the home-bar inset is padding
  inside the bar (`--console-home-bar`), so the buttons stay above the home indicator. No margin under the bar.
  Toasts stay above it. The `--console-tabs-under` and `--nav-shadow` tokens go.
- An iPhone-sized browser test (iPhone 15 size, scale and touch; portrait and landscape; English and Persian).
