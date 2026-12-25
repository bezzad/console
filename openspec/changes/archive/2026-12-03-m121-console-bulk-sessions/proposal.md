# m121: console sessions: select many, archive or delete them together

## Why
The owner (2026-12-03): the Sessions page shows too many sessions to delete one by one, and sessions archived in the old
ArcaneBot console show again (that archive was that console's own hidden list; Dalan's console keeps its own, so the old
list did not come over).

## What changes
- CON-36 (new): every session card has a checkbox. While anything is selected, a bar at the top shows the count,
  "Select all" (the sessions shown), Archive (Unarchive for archived ones), Delete and Cancel. Delete asks once for all.
- CON-37 (new): `POST /api/sessions/bulk` does archive, unarchive or remove for many sessions in one call (one write of
  the sealed store for archive), and names those that failed (outside the folders, open, busy). Audited per session.
- Archive stays the console's own persistent list (CON-04), as before; archiving many at once is the way to hide the
  old ones. The old ArcaneBot list can not be read from here.
- No new setting.
