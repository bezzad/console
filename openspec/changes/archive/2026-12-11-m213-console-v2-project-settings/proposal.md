# m213: Console v2: project settings, page headings and the chat's account

## Why
Step 8 of the m206 plan: a project's gear must open the approved prototype's project settings, Settings pages must start
with the prototype's heading, and the chat's account must sit on the chat header's grey line (m209 left it in the app
header).

## What changes
- CON-168 (added): "Project settings" dialog: General (name and icon with rename everywhere, icon and colour, folders'
  count, instructions, main and thread models, auto-continue after a usage limit, Archive, Delete), Memory (initial
  goal, the project's and all projects' rules, add a rule), Folders (add, remove), Usage (tokens per session and thread
  from the transcripts, 90 days). Goal and instructions go to every session and thread of the project. New console
  calls: `POST /api/projects/rename`, `GET /api/projects/usage`. Settings pages: icon tile, title and one line; on a
  computer the menu is a sidebar.
- CON-119 (changed), CON-32 (wording): the chat's account is a small button on the chat header's grey line; the app
  header always shows the app's default.

## New settings
Per project (in the console's own settings, not Dalan's): `goal`, `instructions`, `main_model`, `thread_model`,
`auto_resume` (default on). No new admin setting.

## Left out (not in Dalan's console yet)
GitHub repositories as project sources (only local folders), the prototype's `.console/` memory files (the console's
memory store is used), and costs on the Usage tab (the transcripts give tokens; no price is shown).
