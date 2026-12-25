## Decisions

- The route answers with `why` (denied, permission, gone, bad) and status 200: the page shows each as its own state.
- Denied folders are the console's data folder and every folder named by a `Read`/`Edit` deny rule (no wildcard).
- A path is resolved (symlinks, `..`) before the check, and the resolved path is the one that is listed.
- The check of typed paths in project settings is unchanged: a saved project never becomes unsaveable.
- No new folders, and no switch for hidden folders: a hidden folder can still be typed by hand.
