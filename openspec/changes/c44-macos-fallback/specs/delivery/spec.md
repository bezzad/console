## ADDED Requirements

### Requirement: CI-10 One failure does not stop a release
A release SHALL try the upload of a built file once more when it failed, without a new build. A system whose file is still missing SHALL be built once more on its fallback image. A build for macOS SHALL link with Xcode 26 or later, and SHALL fail when the machine has only an older one. A pull request that changes how the program is built SHALL build it on every fallback image that is not the main one. A second failure SHALL fail the run.

#### Scenario: The network fails at the upload
- **WHEN** the file is built and its first upload fails
- **THEN** the same file is uploaded again, and the release goes on

#### Scenario: The fallback has an old default Xcode
- **WHEN** the default Xcode of the machine is 16.4 and Xcode 26.3 is there too
- **THEN** the program is linked with 26.3

#### Scenario: Only an old Xcode
- **WHEN** the machine has no Xcode 26 or later
- **THEN** the build fails and says why
