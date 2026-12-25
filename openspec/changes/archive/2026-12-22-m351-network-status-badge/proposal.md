## Why
The Connection status box says "Off" twice and holds little else, inside a card that is itself a box. An error toast shows
sing-box's colour codes ("[31mFATAL [0m[0000] decode config at stdin…").

## What Changes
- The Connection status section goes. The state is one badge beside the page's title. What lived only in the section moves
  to the active connection's row: its name was there already, the reason of a problem and Reset join it.
- A row says only whether it is in use, never the state again.
- sing-box's output loses its terminal codes before it is shown or logged. A transport sing-box cannot run gets one plain
  sentence; sing-box's own words go only to the network log.
- The page loses the outer card around its boxes, like the other settings pages.

## Capabilities
### Modified Capabilities
- `console` Settings network page and its errors

## Impact
Embedded console page, its texts and styles, the network error path and the network log. No Xray or XHTTP support.
