## Why
The console takes a photo or a file from the page (CON-54, CON-304) but an agent cannot send a file back, uploads vanish after
7 days, and a chat has no place for its files. From a phone, the owner cannot get a PDF or a PNG the agent made.
Goal: files both ways, like ChatGPT: the agent gives a file with one line, the page shows it (image, PDF, card),
downloads and shares it; uploads go into a store the console owns.

## What changes
- A file store the console owns: protected originals kept per chat, with a list of the chat's files and editable copies of uploads for the agent.
- `[[console:attachment]] {"path","name"}` in an answer of Claude, Codex, a thread or a main session: the console checks the
  path, copies the file, shows it and tells the agent the result. A thread's file also shows in its main chat.
- Update CON-54 so the photo in the transcript and the protected copy appear as one photo. Main chats reach Files through the attachment menu (CON-216).
- One rule for every engine: a file the owner asks for is given with the attachment line, never as a path.
- The page: images inline with a viewer, PDF with a preview, other files as cards; download and Share; a Files list per
  chat; many files, drop, paste and camera in the box, with a preview and remove.
- Safety: downloads need the console login; only the workspace, the session's folder and `attach_dirs` can be attached; secrets
  never; symlinks resolved; type checked by the first bytes; only images and PDF open inline, anything else downloads.

## New settings (Rule 4)
`attach_mb` 50, `attach_max` 10, `attach_dirs` [], `upload_max_files` 10, `upload_deny_ext`, `files_keep_days` 0 (forever),
`files_total_mb` 5000.
