## ADDED Requirements

### Requirement: CON-429 A thread has its own folder for the files it hands over
Each thread, on Claude or Codex, SHALL have its own folder in the console's files folder, writable by both engines, outside every repository and kept when its worktree goes. Every task SHALL name it. Only that thread MAY attach from it, with CON-383's checks. The page SHALL never show its path. Old files of a thread not at work SHALL go by `files_keep_days` and `files_total_mb`. `/tmp` as such SHALL stay refused.

#### Scenario: Handed over by both engines
- **WHEN** a Claude thread and a Codex thread each write a file in the folder their task names and attach it
- **THEN** the owner can download both, the main session is told each task is done, and the repository has no new file

#### Scenario: Another chat's folder
- **WHEN** a chat attaches a file from another thread's folder
- **THEN** it is refused: it belongs to a different chat

#### Scenario: Secrets and links
- **WHEN** a thread attaches `.env`, or a symlink to a file outside, from its own folder
- **THEN** both are refused

#### Scenario: Old files
- **GIVEN** `files_keep_days` is 1 and an ended thread's folder holds a file of three days ago
- **WHEN** the store is cleaned
- **THEN** the file is gone

### Requirement: CON-430 A thread fixes a refused file before its task is done
A refused file SHALL go back to its thread with its name, the reason and the folder of CON-429, and the answer MAY attach it again, at most `attach_retries` (2, 0 to 10) times. With no new line or no try left, the task SHALL fail with the name and the reason. The report SHALL say each file's last result. A blocker's reason (CON-411) on the line after its marker SHALL count.

#### Scenario: Fixed
- **GIVEN** a thread attached a file of a worktree it had removed
- **WHEN** the console refuses it and the thread writes it in its folder and attaches it again
- **THEN** the owner gets the file and the task is done

#### Scenario: Never fixed
- **GIVEN** `attach_retries` is 2
- **WHEN** a thread attaches the missing file in every answer
- **THEN** it is asked twice, then told no try is left, and the task fails with the file's name and reason

## MODIFIED Requirements

### Requirement: CON-382 An agent gives a file with the attachment line
A line `[[console:attachment]] {"path", "name"}` in an answer SHALL be taken out of the shown text, also while it streams, and its file shown under the answer, at most `attach_max` per answer. The console SHALL tell the agent each result; the answer to that message gives no file, unless the console asked a thread to fix a refused one (CON-430). Every engine's prompt SHALL say a file the owner asks for is given with this line, never only a path.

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
