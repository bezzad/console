## ADDED Requirements

### Requirement: CON-361 A QR scan that works on every browser
Settings › Network SHALL read a V2Ray QR code in the page, with the browser's QR detector or else a decoder kept in the
console (no other host), from the camera or from a chosen photo. A failure SHALL say its reason and what to do instead.
The read text SHALL go into the field, and the camera SHALL stop when the scan ends.

#### Scenario: iPhone with no QR detector
- **GIVEN** a browser with no `BarcodeDetector`, as Safari and the iPhone app
- **WHEN** the owner scans the QR with the camera, or chooses its screenshot
- **THEN** the link is in the field and recognized

#### Scenario: Camera not allowed
- **WHEN** the owner presses **Choose QR photo** and picks a screenshot of the QR
- **THEN** the link is read from the photo with no camera

#### Scenario: Camera refused
- **WHEN** the owner did not allow the camera
- **THEN** the page says the camera was denied, how to allow it, and that a QR photo works too

#### Scenario: No QR in the photo
- **WHEN** the chosen photo has no QR code
- **THEN** the page says no QR was found and to choose a sharper photo or paste the link

### Requirement: CON-362 A clear link field
The V2Ray "Link or JSON" field SHALL show made-up samples of each kind and a help line on what to paste. While the
owner types, it SHALL say the text's kind or why it is not recognized, showing only the kind and the reason. Continue SHALL
keep the form and say what is missing; the console still checks the link in full (CON-338).

#### Scenario: Samples
- **WHEN** the owner opens New connection
- **THEN** the field shows vless, vmess, trojan, ss and JSON `outbounds` samples with no real address, id or key

#### Scenario: A pasted link
- **WHEN** the owner pastes a complete vless link
- **THEN** the field says "VLESS link recognized"

#### Scenario: Something else
- **WHEN** the owner pastes a hysteria2 link and presses Continue
- **THEN** the field says hysteria2 is not supported and which links are, the form stays and nothing is sent

#### Scenario: Reasons
- **WHEN** the text is an incomplete link, more than one line, invalid JSON or JSON with no supported outbound
- **THEN** the field names that reason
