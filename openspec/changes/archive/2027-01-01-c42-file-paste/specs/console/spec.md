## MODIFIED Requirements

### Requirement: CON-384 Uploads of many files for both engines
The box SHALL take several files (📎, drop, paste, camera), at most `upload_max_files` (10), any type but `upload_deny_ext`, up to `upload_mb`, each checked by its first bytes and shown with a remove button until sent. The agent SHALL get each file's path in the message (`Attached file: <path>`), so Claude and Codex can read, analyse and edit it. A sent file SHALL belong to its chat.

#### Scenario: A PDF and a photo
- **WHEN** the owner sends a PDF and a photo with a question
- **THEN** both are in the chat's files, the user's bubble shows both, and the agent has both paths

#### Scenario: Too many or denied
- **WHEN** an 11th file is added, or `setup.exe`
- **THEN** it is refused with a short reason

#### Scenario: A pasted ZIP
- **WHEN** the owner pastes a ZIP in the main chat, a thread or Tasks and the event provides it only in `clipboardData.items`
- **THEN** it uploads through the existing file chip with the same limits and checks as 📎

#### Scenario: File and text
- **WHEN** a paste supplies files in `clipboardData.files` or `clipboardData.items` and the text is only an attached file's name or local address
- **THEN** each file appears once, including a file supplied in both lists, and the repeated text is omitted
- **AND** if the paste instead includes message text, the message text is kept

#### Scenario: The paste event has no readable file
- **WHEN** the paste event declares files but provides no file to upload
- **THEN** one toast in the active language directs the user to attach with 📎
- **AND** a name supplied as ordinary text with no file indicator pastes normally
