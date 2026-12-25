## ADDED Requirements

### Requirement: CON-422 A Codex thread works with git and GitHub
A Codex thread SHALL fetch, commit, push and use `gh` in its project's repositories and worktrees, as a Claude thread does. The console SHALL start it with a permission profile in its launch arguments: Codex's workspace sandbox, the network, and write access to its project's git folders. `.git/config` and `.git/hooks` SHALL stay read-only, and Dalan's folder and the engines' sign-in files unreadable. Any other Codex chat SHALL keep the plain sandbox. The owner's `config.toml` SHALL not change.

#### Scenario: Push from a thread
- **GIVEN** a project whose folder is a git repository
- **WHEN** a Codex thread starts
- **THEN** its profile has the network on, `.git` writable with its `config` and `hooks` read-only, and asks no approvals

#### Scenario: Secrets
- **WHEN** a Codex thread runs with the PC's sign-in or a named account
- **THEN** its commands cannot read `~/.config/dalan`, `~/.aws`, `~/.gnupg`, `~/.kube` or an engine's sign-in file

#### Scenario: The owner's own Codex chat
- **WHEN** the owner sends a message in a Codex chat that is not a thread
- **THEN** Codex runs with `codex_sandbox`, no network and a read-only `.git`

#### Scenario: No profile
- **WHEN** Codex is older than 0.179.0, the PC runs Windows, or `codex_sandbox` is not `workspace-write`
- **THEN** a thread keeps the plain sandbox too

#### Scenario: A forged pointer
- **GIVEN** a project folder whose `.git` file names a folder that does not know it
- **WHEN** a Codex thread starts
- **THEN** that folder is not writable

### Requirement: CON-423 A thread hands its files to its main session
A file a thread attaches SHALL reach the owner and its main session, also from a git worktree of the project outside its folder or from the console's files folder. The thread's report SHALL name a working copy the main session can read, attach and hand to another thread. A main session and its threads MAY attach each other's stored files; another project's chat SHALL not. The page SHALL never show the copy's path.

#### Scenario: A patch in the files folder
- **WHEN** a thread writes `site.patch` in the console's files folder and attaches it
- **THEN** the owner can download it in the main chat and the main session's report names its copy

#### Scenario: On to another thread
- **WHEN** the main session names that copy's path in a new thread's task
- **THEN** the thread gets the whole path and can read and attach the file, and the page shows only its name

#### Scenario: Another project's chat
- **WHEN** a chat of another project attaches that copy
- **THEN** it is refused: the upload belongs to a different chat

## MODIFIED Requirements

### Requirement: CON-383 What an agent may attach
The path SHALL resolve (symlinks followed) to a regular, non-empty file of at most `attach_mb` (50) MB inside the project folders, a git worktree of their repositories, the session's folder, the console's files folder (CON-423) or `attach_dirs`. Secrets, the console's folder and the agents' own folders SHALL never be attached, in any folder. The type its name claims SHALL match its first bytes. The path SHALL never reach the page.

#### Scenario: Symlink escape
- **GIVEN** `out/link.txt` in the project is a symlink to `/etc/passwd`
- **WHEN** an agent attaches it
- **THEN** it is refused as outside the allowed folders

#### Scenario: Name lies
- **WHEN** `x.png` holds a ZIP
- **THEN** it is refused: the content does not match its type
