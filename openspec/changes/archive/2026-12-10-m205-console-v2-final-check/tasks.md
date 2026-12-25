# Tasks

One step = one milestone and PR (plain-word title), then its archive. Rule IDs are picked from origin/main when a step
starts. Visual reference: the owner's approved prototype and arrow close-ups; the SVG paths are in the m196 archive's `proposal.md` and in `ARROWS` in `chat.js`.
Each UI step is checked in Persian and English, phone and desktop, with screenshots.

- [x] 1. m195: audit, decisions and plan
- [x] 2. m195: the orchestration engine (CON-143 to CON-147): tasks with priority and prerequisites, the queue and
      `thread_max`, the parent's controls (stop, continue, cancel, close, priority) by marker and by
      `POST /api/threads/control`, the queue told to the parent, restart without double starts; black-box tests of
      spec 07's scenario with the fake Claude; docs (CONSOLE.md)
- [x] 3. m196: thread references under each parent message with the frozen curved arrows (delegation, follow-up,
      result); the thread's header (back, title, one state, no threads button). Done: CON-148, CON-149, browser tests
      in both languages on a phone and a desktop, docs/CONSOLE-UI.md, the gallery
- [x] 4. m197: the threads panel: grouped by state, priority and prerequisites, the controls (same API); the parent's
      task list as a checklist card (owner, 2026-12-10, after the Claude app's to-do card): done struck through with a
      tick, running with a turning ring, queued dotted, blocked with a lock, the priority, Show more / Show less; a
      folded copy above the parent's message box and an "N threads" chip there that opens the panel. Done: CON-150,
      CON-151, browser and alignment tests in both languages, docs/CONSOLE-UI.md
- [x] 5. m198: one main session per project, nothing deleted (CON-152; owner's pick on a card: the newest
      session with threads)
- [x] 6. m199: on a desktop (1100px or more) the thread opens in a second pane beside the main session, both live
      (owner, 2026-12-10, after the Claude app's thread view; the prototype has no split view, so this is the one
      owner-asked addition), on a phone full screen with Back. Done: CON-153, browser test in both languages,
      `frame-ancestors 'self'` for the pane, docs/CONSOLE.md and docs/CONSOLE-UI.md
- [x] 6b. m200: projects-first navigation (phone bottom nav Projects / Chat / Terminal / Settings, a dock on a computer,
      back stack, edge swipe). Done: CON-154, CON-68 modified, browser and alignment tests in both languages, docs
- [x] 7. m201: swipe a message to reply, the reply kept with the message. Done: CON-155, browser test in both
      languages, docs
- [x] 8. m202: chat list cards with Pin and Archive inside, source filter beside Search. Done: CON-156, black-box
      and browser tests, docs
- [x] 9. m203: usage as two concentric rings, non-modal popover. Done: CON-157, browser test in both languages,
      docs/CONSOLE-UI.md
- [x] 10. m204: Settings (one title, General first, Updates in Console, Devices, project settings), new-project form.
      Done: CON-158, CON-78 modified, browser and alignment tests in both languages, docs
- [x] 11. m205: final check against the prototype at 320, 390, 768, 1024, 1440, 1920 and 740×360, both languages and
      themes; archive m195
      Done: CON-159 (every screen at every size, both languages), landscape dock, 320 px header; 168 screenshots
      reviewed. Console v2 plan complete.
