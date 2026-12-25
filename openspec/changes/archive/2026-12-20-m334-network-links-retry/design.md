# Design

## Decisions
- Read only the link parameters the console uses; every other one (`spx`, `extra`, `x_padding_bytes`,
  `support-x25519mlkem768`, ...) is ignored. The outbound keeps the console's own shape (CON-338).
- XHTTP becomes a sing-box `xhttp` transport (path, host, mode). sing-box decides at the check: when its check says
  `unknown transport type`, the console answers `net_xhttp` (or `net_transport` for another transport). sing-box's own
  text is read only for this test and never logged or sent.
- A transport the console does not know at all (kcp, ...) is refused at once with `net_transport`.
- Recovery: a miss is checked again after the first wait, so a drop is seen in seconds. After `network_failures`
  misses, or when sing-box exits, the route is "retrying": each try waits the next value of `network_retry`, the last
  one repeats. A success ends it. Off and Reset start a new recovery.

## Risks
A future sing-box with XHTTP under other option names may refuse our fields; the error then still names XHTTP.
