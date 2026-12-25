## MODIFIED Requirements

### Requirement: CON-361 A QR scan that works on every browser
Settings › Network SHALL read a V2Ray QR code from the camera in the page, with the browser's QR detector or else a
decoder kept in the console (no other host). It SHALL offer no photo or gallery picker: the camera, or the link by hand.
A failure SHALL say its reason and to paste the link. The read text SHALL go into the field, and the camera SHALL stop
when the scan ends.

#### Scenario: iPhone with no QR detector
- **GIVEN** a browser with no `BarcodeDetector`, as Safari and the iPhone app
- **WHEN** the owner scans the QR with the camera
- **THEN** the link is in the field and recognized

#### Scenario: Camera not allowed
- **WHEN** the camera cannot be used (not https, no camera, or in use by another app)
- **THEN** the page names that reason and says to paste the link or JSON; no photo is asked for

#### Scenario: Camera refused
- **WHEN** the owner did not allow the camera
- **THEN** the page says the camera was denied, how to allow it, and to paste the link instead

#### Scenario: No QR in the photo
- **WHEN** the camera sees no QR code
- **THEN** the scan goes on until a QR is read or the owner presses Cancel, and nothing is put in the field

#### Scenario: No photo picker
- **WHEN** the owner opens New connection with the V2Ray type
- **THEN** the form has Scan QR with camera and the link field, and no photo button
