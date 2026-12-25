# m302: a phone's settings row lights up round, like the computer's

## Why
On an iPhone (console v2.160.0) a tapped or picked row of the ⚙︎ Settings list (Language, for example) lights up as one
square rectangle from edge to edge. On a computer the same row lights up as a clean rounded pill. CON-237 made the phone
list flat rows over lines with `border-radius: 0`, so `:hover`, `:active` and the picked row paint the whole row square,
and iOS adds its own grey tap rectangle on top.

## What changes
- CON-308 (new): under 50em a Settings row's highlight (hover, press, keyboard focus, the picked row) is a rounded block
  with the computer's corner (`--radius-m`) and colours (`--surface-2`, `--brand-soft`), drawn a little inside the row
  so the 1 px line under it stays whole; iOS's own grey tap rectangle is off there. The rows keep their height, lines,
  edges and alignment (CON-237, CON-253), in both directions.

No new setting.
