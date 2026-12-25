# m290: The message toolbar never covers the words

## Why
The owner: on a computer the hover toolbar of a message (smiley, Reply, Copy, More) opened on the message's own words
and hid them. It should sit above the message, like Claude Desktop, so the words stay readable.

## What changes
- CON-288: the toolbar sits above the message's top edge at its inline end (mirrored in Persian), for the owner's
  message and the answer. When the list's top would cut it (the first message), it sits under the message's bottom edge;
  only when neither edge is in view, at the visible top inside the message. It is placed again on scroll and stays while
  the mouse moves from the message onto it.
- CON-276: "at its top end corner" now points to CON-288.

No new setting.
