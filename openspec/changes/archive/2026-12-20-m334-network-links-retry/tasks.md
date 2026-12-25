## 1. Tests first
- [x] 1.1 CON-358: a Reality XHTTP link with unknown parameters, empty host and flow, punycode host and port 2 parses; transport errors are named.
- [x] 1.2 CON-359: recovery tries after 2, 5, 10, 30, 60, 60 seconds, counts attempts and ends on success.

## 2. Implementation
- [x] 2.1 Link reader, xhttp and quic transports, named errors from the sing-box check.
- [x] 2.2 Recovery schedule, sing-box exit starts it, status gives the attempt, `network_retry` setting.
- [x] 2.3 Page: "Retrying (attempt N)" pill, faster poll while retrying, new error texts.

## 3. Guide
- [x] 3.1 CONSOLE.md and CONSOLE-UI.md.
