## MODIFIED Requirements

### Requirement: CON-190 Projects page and New project as the approved design
On a computer the Projects tab SHALL open the picked project's main session beside the list. New project SHALL open a
dialog with the name, an optional goal, the icon and colour folded, and the folders, then Cancel and Create project;
Create SHALL save the project and open its main session. Add local folder SHALL open the folder picker (CON-489). Manage
project SHALL open the project's settings dialog. A project row SHALL show its active threads, else its goal. New project
SHALL sit at the bottom of the column.

#### Scenario: A new project
- **WHEN** the owner fills the name and a folder in New project and presses Create project
- **THEN** the project is saved with its folders, icon, colour and goal, and its main session opens

#### Scenario: No folder
- **WHEN** the owner presses Create project with no folder
- **THEN** the dialog says to add at least one folder and nothing is saved

## ADDED Requirements

### Requirement: CON-489 A folder is picked by taps in New project
Add local folder SHALL open a picker that starts in the home folder and enters a folder by a tap. "Choose this folder"
SHALL put the path in a folder row and, only when Project name is empty, the folder's name there; Cancel SHALL change
nothing. A path SHALL still be typed by hand. The picker SHALL NOT make folders.

#### Scenario: Picked by taps
- **WHEN** the owner taps into two folders and presses Choose this folder with an empty name
- **THEN** a folder row holds that path and Project name holds the folder's name

#### Scenario: A typed name stays
- **WHEN** Project name already has text and a folder is chosen
- **THEN** the name does not change

#### Scenario: A row opens the picker again
- **WHEN** the owner presses a row's folder button
- **THEN** the picker starts at its path, or at home when the console cannot list that path

### Requirement: CON-491 The folder picker says where it is and what it shows
The picker SHALL show the current path, a button to the folder above, buttons to the home folder and each root (on
Windows each drive), and a box that narrows this level by name. A Git repository SHALL be marked by an icon and a word.
It SHALL say when it loads, when a folder is empty, not allowed, without permission or gone, when the connection is
lost, and when the list was cut.

#### Scenario: Connection lost
- **WHEN** the list cannot be fetched
- **THEN** the picker says the connection is lost and offers Try again

#### Scenario: A repository
- **WHEN** a folder is a Git repository
- **THEN** its row has an icon and the word Git

### Requirement: CON-490 The console lists folder names only, under the folder policy
`GET /api/folders` SHALL answer only behind the lock of every API call, with folder names only, never a file's name or
content. It SHALL resolve symlinks and `..`, then neither list nor open the console's data folder or a folder of a deny
rule. A root or a whole drive SHALL NOT be a choice (CON-17).

#### Scenario: Through a symlink
- **WHEN** a symlink points into the console's data folder
- **THEN** it is not listed, and asking for it lists nothing

#### Scenario: Without the lock
- **WHEN** a request has no proof or no passkey time
- **THEN** it is refused and no folder name leaves the computer

#### Scenario: Hidden, unreadable and too many
- **WHEN** a level has a hidden folder, a folder that cannot be read, and more folders than `folder_list_max` (500)
- **THEN** the hidden one is not listed, the unreadable one does not break the list, and the answer says it was cut
