## MODIFIED Requirements

### Requirement: CON-54 A photo is shown, not a path
A PNG, JPEG, GIF or WebP photo sent from the page (📎, paste, drop) SHALL be made smaller in the browser, then stored under CON-381. For photos within `image_mb`, the console SHALL also keep the image in memory for one hour and send Claude an image block. Only the agent gets the working path (CON-384). The message box SHALL show it at once as a tile with the upload percent; the user bubble SHALL show it, live and from the transcript, and a tap SHALL open it large. Only a signed-in page SHALL get a photo. Larger photos and other files SHALL use the working copy alone.

#### Scenario: Paste a screenshot
- **WHEN** the owner pastes a screenshot into the message box
- **THEN** a thumbnail of that screenshot shows in the box with a remove button, and nothing new is written to the uploads folder

#### Scenario: Send it
- **WHEN** the owner sends the message with the photo
- **THEN** Claude gets the text and an image block with the photo, the bubble shows the photo once and hides the working path

#### Scenario: Open the session again
- **WHEN** the session is opened again later
- **THEN** the bubble shows the photo, once, using the stored file when available and the transcript for older photos; a session outside the projects is refused

#### Scenario: Codex
- **WHEN** the session runs on Codex and the message has a photo
- **THEN** Codex gets it as a temporary file only the user can read, deleted when the turn ends

#### Scenario: A PDF or a big photo
- **WHEN** the owner attaches a PDF, or a photo bigger than `image_mb`
- **THEN** the console stores it and sends the working path to the agent

#### Scenario: A big screenshot on a phone
- **WHEN** the owner pastes a 1179×2556 PNG screenshot
- **THEN** its square tile shows at once with the upload percent, and the upload is a JPEG of at most 1568 px on its longest side (Claude's own limit); a GIF, or a photo the change would not make smaller, goes as it is

#### Scenario: The upload hangs
- **WHEN** a piece of an upload has not finished after `upload_wait` seconds (90)
- **THEN** that piece is tried again as a failed one (CON-304); after the last try the tile goes away and one error line says to try again

## ADDED Requirements

### Requirement: CON-381 The console keeps its own copy of every file of a chat
The console SHALL keep a protected copy of every file in the chat, with its metadata, for download and history. An upload SHALL also have an editable working copy for the agent. Files SHALL survive restarts, engine changes and deletion of their source. The console SHALL remove the oldest files beyond `files_total_mb` (5000) and remove files older than `files_keep_days` (0 = forever).

#### Scenario: Original deleted
- **GIVEN** an agent attached `report.pdf` from a worktree
- **WHEN** the worktree and the original are deleted and the console restarts
- **THEN** the chat still lists `report.pdf` and it still downloads

#### Scenario: Cap
- **WHEN** the store passes `files_total_mb`
- **THEN** the oldest files go first and the newest stays

### Requirement: CON-382 An agent gives a file with the attachment line
A line `[[console:attachment]] {"path", "name"}` in an answer SHALL be taken out of the shown text, also while it streams, and its file shown under the answer, at most `attach_max` per answer. The console SHALL tell the agent each result. Every engine's prompt SHALL say a file the owner asks for is given with this line, never only a path.

#### Scenario: Two files
- **WHEN** an answer has two attachment lines for `report.pdf` and `chart.png`
- **THEN** the chat shows the text with a PDF preview and an image, no raw line, and the agent is told both were registered

#### Scenario: Refused
- **WHEN** a line names `/home/u/.ssh/id_rsa`
- **THEN** nothing is attached and the agent is told "not allowed" with the reason

#### Scenario: A thread's file
- **WHEN** a thread attaches `out.zip`
- **THEN** the thread receives confirmation and its main chat shows the file under the thread's name

#### Scenario: A line split while streaming
- **WHEN** the line arrives in several streamed pieces
- **THEN** no piece of the line or of a working path reaches the page

#### Scenario: Original download stays unchanged
- **GIVEN** the owner uploaded a document and the engine received a working copy
- **WHEN** the engine edits its copy
- **THEN** the chat still downloads the original and the agent can attach the changed version

### Requirement: CON-383 What an agent may attach
The path SHALL resolve (symlinks followed) to a regular, non-empty file of at most `attach_mb` (50) MB inside the session's project folders, its own folder, the chat's working copies of uploaded files or `attach_dirs`. Secrets, the console's folder and the agents' own folders SHALL never be attached, in any folder. The type its name claims SHALL match its first bytes. The path SHALL never reach the page.

#### Scenario: Symlink escape
- **GIVEN** `out/link.txt` in the project is a symlink to `/etc/passwd`
- **WHEN** an agent attaches it
- **THEN** it is refused as outside the allowed folders

#### Scenario: Name lies
- **WHEN** `x.png` holds a ZIP
- **THEN** it is refused: the content does not match its type

### Requirement: CON-384 Uploads of many files for both engines
The box SHALL take several files (📎, drop, paste, camera), at most `upload_max_files` (10), any type but `upload_deny_ext`, up to `upload_mb`, each checked by its first bytes and shown with a remove button until sent. The agent SHALL get each file's path in the message (`Attached file: <path>`), so Claude and Codex can read, analyse and edit it. A sent file SHALL belong to its chat.

#### Scenario: A PDF and a photo
- **WHEN** the owner sends a PDF and a photo with a question
- **THEN** both are in the chat's files, the user's bubble shows both, and the agent has both paths

#### Scenario: Too many or denied
- **WHEN** an 11th file is added, or `setup.exe`
- **THEN** it is refused with a short reason

### Requirement: CON-385 Downloads are safe
`GET /api/file?id=` SHALL need the console login and a chat the owner may open, and send `nosniff` and a `Content-Disposition`. Only a PNG, JPEG, GIF, WebP or PDF (by first bytes) MAY be shown inline; anything else, SVG and HTML included, SHALL download as `application/octet-stream` with `Content-Security-Policy: sandbox`. Nothing SHALL go to another host (Rule 7).

#### Scenario: HTML never runs
- **WHEN** a file `page.html` is opened with `inline=1`
- **THEN** it comes as a download, not as a page

#### Scenario: No login
- **WHEN** the link is opened with no console login
- **THEN** it is refused

### Requirement: CON-386 The chat shows a file
An image SHALL show in the chat and open large (full screen, zoom, Download, Share). A PDF SHALL show a preview with
Open (full screen), Download and Share. Any other file SHALL be a card: an icon of its kind, the name, kind, size, and Download
(and Share where the device has the Web Share API). It SHALL use the design system (the button variants, tokens, logical
properties), work on a phone and a desktop, in Persian and English, light and dark.

#### Scenario: Phone
- **WHEN** a 390px phone opens a chat with a PDF and a PNG
- **THEN** both show with no sideways scroll, and Download is a 32px button

### Requirement: CON-387 A chat's files
The chat options SHALL have **Files**: a list of the files of this chat, received and sent, each with its icon, name, size, time, a
received or sent badge, and Open and Download; with an empty state.

#### Scenario: Main chat
- **WHEN** the owner opens the attachment menu in a project's main chat, which has no header menu (CON-216)
- **THEN** Files opens that chat's list on both phone and desktop

#### Scenario: Open the list
- **WHEN** the owner opens Files in a chat that got one upload and one attachment
- **THEN** both are listed, newest first, each with its direction
