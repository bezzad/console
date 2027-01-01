## MODIFIED Requirements

### Requirement: CON-384 Uploads of many files for both engines
The box SHALL take several files (📎, drop, paste, camera), at most `upload_max_files` (10), any type but `upload_deny_ext`, up to `upload_mb`, each checked by its first bytes and shown with a remove button until sent. The agent SHALL get each file's path in the message (`Attached file: <path>`), so Claude and Codex can read, analyse and edit it. A sent file SHALL belong to its chat.

The chat (main and thread) and Tasks boxes SHALL upload each file provided by the paste event, from either
`clipboardData.files` or file items in `clipboardData.items`, once and through the same limits and checks as 📎.
The box SHALL omit paste text that consists solely of an attached file's name or local file address, and keep genuine
message text. If the event identifies a file but supplies no readable file, the box SHALL show one toast in the active
language directing the user to 📎. An ordinary text paste SHALL keep its normal behavior, even if it looks like a filename.

#### Scenario: A PDF and a photo
- **WHEN** the owner sends a PDF and a photo with a question
- **THEN** both are in the chat's files, the user's bubble shows both, and the agent has both paths

#### Scenario: Too many or denied
- **WHEN** an 11th file is added, or `setup.exe`
- **THEN** it is refused with a short reason

#### Scenario: A pasted ZIP
- **WHEN** a ZIP is available only as a file item in the paste event
- **THEN** it uploads through the existing file chip

#### Scenario: File and text
- **WHEN** a file is available in both clipboard lists and the text is only its name or local address
- **THEN** the file appears once and the text is omitted
- **AND** if the paste instead includes message text, the message text is kept

#### Scenario: The paste event has no readable file
- **WHEN** the paste event declares files but provides no file to upload
- **THEN** one toast directs the user to attach with 📎
- **AND** a name supplied as ordinary text with no file indicator pastes normally
