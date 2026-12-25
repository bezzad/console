## ADDED Requirements

### Requirement: CON-162 The desktop workspace
Over 900 px the console SHALL show the prototype's workspace: the list (Projects or Chat, picked by the dock) as a
column beside the conversation, and from 1100 px the main session's threads as a column at the end side. Each column
SHALL scroll on its own, hide and take a width at its inner edge; the browser keeps both. A narrower screen SHALL keep
one view at a time with Back.

#### Scenario: A project on a desktop
- **WHEN** the owner opens a project from the list on a 1440 px screen
- **THEN** its main session opens beside the list, the project is marked in the list, and its threads show at the end side

#### Scenario: Hide and resize
- **WHEN** the owner hides the threads column or drags the list's edge
- **THEN** the column hides (the header's threads button shows it again) or the list takes the new width, also after a reload

#### Scenario: A phone
- **WHEN** the console opens at 390 px
- **THEN** the list and the chat are separate views and the chat has Back to the list
