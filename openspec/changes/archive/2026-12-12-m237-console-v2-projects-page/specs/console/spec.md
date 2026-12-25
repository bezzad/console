## ADDED Requirements

### Requirement: CON-190 Projects page and New project as the approved design
On a computer the Projects tab SHALL open the picked project's main session beside the list. New project SHALL open a
dialog with the name, an optional goal, the icon and colour folded, and the folders, then Cancel and Create project;
Create SHALL save the project and open its main session. Manage project SHALL open the project's settings dialog. A
project row SHALL show its active threads, else its goal. New project SHALL sit at the bottom of the column.

#### Scenario: A new project
- **WHEN** the owner fills the name and a folder in New project and presses Create project
- **THEN** the project is saved with its folders, icon, colour and goal, and its main session opens

#### Scenario: No folder
- **WHEN** the owner presses Create project with no folder
- **THEN** the dialog says to add at least one folder and nothing is saved
