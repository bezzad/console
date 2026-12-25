# Tasks

- [x] 1. CON-152: `project_mains` in the store, `Threads.MainOf` (the owner's pick, else the newest console session
      with threads, else the newest), only the main session hands tasks; a carry moves it; a chat that becomes (or stops
      being) the main one starts again with its rules
- [x] 2. `POST /api/projects/main`, `project_mains` in `/api/state`, `main` in `/api/sessions`
- [x] 3. The page: the Main session badge on its card, the note and button in another chat of the project, the home's
      first message goes to the main session
- [x] 4. Black-box test (fake Claude), browser tests in both languages, docs
- [x] 5. CI green, merge, agent release, archive; the plan moves to m199
