# Tasks

Owner, 2026-12-10, after m205 (decision card): the console must also LOOK exactly like the approved HTML
(`DALAN_CONSOLE_V2_BUSINESS_COMPLETE_HANDOFF/prototype/dalan-console-v2-APPROVED.html`), not only behave like it.
m195 to m205 kept the green Dalan console tokens. The skin lives only in the console's own files
(`agent/Dalan.Agent/Console/web/console-tokens.css`, `app.css`, `console-controls.css`); `docs/UI.md`, `ui/tokens.css`
and `ui/controls.css` stay untouched (Codex owns them). One step = one PR, then its archive. Each step: fa/en, light/dark,
phone and desktop screenshots side by side with the prototype at the same size.

- [x] 1. m206 (this change): the look: the prototype's palette and surfaces (canvas, surface, raised, line, text, muted,
      violet accent, success/warning/danger and their soft tones) in console-tokens.css for dark and light, its radii,
      type sizes and density; Appearance gets the accent picker (violet default, Persian Blue, Green, custom); the brand
      "Dalan Console v2" with the prototype's C/corridor icon (also the PWA icons). Contrast tests updated (CON-160). Done: tokens, accent tiles (11 colours + custom), brand and C mark in the
      header, icon.svg and PWA PNGs; `--control-line` darkened to 3:1 (WCAG 1.4.11). Side-by-side shots in project files
      `console-v2/m206/`. Left for later steps: header layout (always LTR, usage on the end), code blocks on a surface
- [x] 2. m207: each thread's own checklist (owner, 2026-12-10, after the Claude app's to-do card; not in the HTML, kept
      in its look): the thread's steps read from its real Claude to-do list (TodoWrite), done / total and percent, the
      step it is on now; done struck through with a tick, running with a turning ring, pending dotted, Show more / Show
      less; shown under each thread in the parent's task tree (the decision tree of how the parent split the work) and
      at the top of the thread itself; a thread is not resolved while steps remain (CON-161). Done: TodoWrite / Codex
      todo_list kept per thread, the prototype's grouped cards (Running … Cancelled) with model, percent, meter and the
      steps, the checklist on top of the thread's chat, open steps keep the task running (two nudges, then it waits).
      Shots in project files `console-v2/m207/`. Left for later: the threads column's All/Active/Waiting filters (m211)
- [x] 3. m208: desktop three panes like the prototype: dock, the project/chat list column, the conversation, the thread
      pane; panes collapse and resize, each scrolls on its own (CON-162). Done: list column beside the chat over 900 px,
      threads column from 1100 px (the header's popover only below that), hide/resize/keep, project rows as the
      prototype's, browser test in both languages at 1440/1024/390. Shots in project files `console-v2/m208/`. Left
      for m207/later: the threads column's content keeps the m197 checklist (the prototype's grouped cards with
      filters come with m207), list filters All/Pinned/Archived (m211), the tablet's threads drawer is the popover
- [x] 4. m209: composer as in the prototype: the box on top; tools, context ring, model and send under it; the chat
      header trimmed to the prototype's (CON-163). Done: one-row header (tile, title and grey line, threads toggle with
      count, gear, ⋯ with New/Archive/End), the two-row message box with context ring (real numbers only) and model menu
      above it, code blocks with a language head and Copy, the phone's threads as a page, the app header left to right.
      Shots in project files `console-v2/m209/`. Left for later: the account chip in the header's grey line (it stays
      in the app header, CON-119), the C mark on top of the dock
- [x] 5. m210: Memory page as in the prototype: rules by scope (global, per project) and proposed rules to accept or
      refuse, on the existing memory store (CON-164). Done: proposals of every open chat answered on the page with a
      chosen scope (`/api/memory/answer`), folders with full rules, inline Remove, budget bar, New/Edit rule form, code
      index row; the C mark on top of the dock. Shots in project files `console-v2/m210/`. Left for later: the account
      chip in the chat header's grey line (changes CON-119), the settings page heading with icon and description (m213)
- [x] 6. m211: list filters as in the prototype: chats All / Active / Pinned / Archived, projects All / Pinned /
      Archived with Pin, Archive and Restore, threads All / Active / Waiting (CON-165). Shots in project files
      `console-v2/m211/`. The project settings from the project's gear (identity, memory, instructions, coordinator and
      thread defaults, sources) move to m213 (owner's coordinator, 2026-12-11)
- [x] 7. m212: Language page (interface language, dictation language, mixed-language preview); Devices with the QR and
      the six-digit code flow inside the console where Dalan's API allows (CON-166, CON-167). Done: two language choices,
      the recognition language read by the microphone, the preview; Add a device asks the kind, then the QR of Dalan's
      one-time link (time left, Copy link, New code) or the setup command and the six-digit code, with each error in
      words. Shots in project files `console-v2/m212/`. Left out (needs a new Dalan call from the console): the list of
      connected devices and the device name of the prototype
- [x] 8. m213: project settings from the project's gear as in the prototype; final side-by-side check against the prototype at 320, 390, 768, 1024, 1440, 1920 and 740×360
      (CON-168, CON-119 changed). Done: the dialog (General, Memory, Folders, Usage) on real data, rename everywhere, goal and
      instructions in every prompt, auto-continue after a limit, page headings, the desktop Settings sidebar, the chat's
      account on the grey line. Shots in project files `console-v2/m213/`; the remaining differences are listed in the PR

## Sync, 2026-12-25
Merged by PR 464 (m206), 466 (m207), 465 (m208), 467 (m209), 474 (m210), 475 (m211), 476 (m212), 477 (m213). Archived with `--skip-specs`: the main spec was written by hand on 2026-12-25, because newer milestones changed part of it.
CON-160 has today's wording: the brand is "Dalan Console" and there are more accent swatches (CON-187).
