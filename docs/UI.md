# UI design system

The look of the console's page. Details of each screen: [CONSOLE-UI.md](CONSOLE-UI.md).

## Foundations

- `src/Console/ui/tokens.css` has the shared colors, type, spacing, control sizes, corners and shadows; `src/Console/ui/controls.css` the shared controls. `src/Console/web/console-tokens.css` adds the console's palette and sizes. A CSS file of the page takes every color and pixel length from a token (CON-66).
- `--bg` is the page, `--surface` a panel, `--surface-2` a part inside a panel. `--line` is for decoration, `--control-line` for the edge of a control. `--brand` is the main action or the focus, `--brand-soft` a chosen thing, `--danger` an error or a step that removes something. A signal color always has a word or an icon beside it.
- Changing a color means changing its one `light-dark()` value and looking at both themes. Text is 4.5:1 or better on its ground, the edge of a control 3:1.
- Spacing is 8, 16, 32 and 64px. A control is 40px, a small one 32px, an icon button of the header 36px, the message bar 44px.
- The page changes at 760px. Check 320px portrait and 740×360 landscape. Nothing scrolls sideways; a wide table or code scrolls in its own box.
- Nothing from another host: fonts and icons are in the program.
- Every field is 16px or more, so a phone never zooms on focus. Every screen keeps out of the notch and the home bar (`env(safe-area-inset-*)`).

## Reuse and review

- Use the helpers in `src/Console/web/ui.js` (`button`, `outLink`, `foldSection`, `projectLabel`, …) and the shared CSS. A new look is a variant there, written down here, never a one-off style.
- `#gallery` in the page shows the components with made-up data. A new reusable variant gets an example in `gallery.js`.
- `ui-test` puts before and after pictures on each pull request that changes the page. It is advice: look at them, and do not merge a broken layout, direction or contrast.

## Alignment (CON-127)

Everything lines up; nobody has to ask for it. `tests/browser/alignment.spec.ts` measures it in both languages, on a phone and a computer, and fails over 1px.

- **Shared edges**: the rows of one list share both edges. The list's title starts on that edge.
- **One line**: the controls of one group (a header, a list head, a row's actions) sit on one centre line, never on the text baseline.
- **One size**: the icon buttons of one group have one size. A count sits on the corner and never changes the size.
- **Gaps**: only spacing tokens, and one gap inside a group.
- **Row actions**: at the row's end, the same distance from it on every row; the main action outermost.
- **RTL**: logical properties only, so RTL is the exact mirror of LTR.
- A new list, header or row of buttons gets a line in the alignment test.

## Buttons and links (CON-48)

**There is no bare text link.** No underline, no colored text that acts as a link. Everything a person presses is one of these; `tests/page/ui.test.ts` fails for another `<a>`.

| Variant | Class | Used for |
|---|---|---|
| Primary | `button.primary` | The one main action of a card or a row |
| Plain | `button` | Every other action |
| Small | `.small` (32px) | Actions beside a row's text; always inside a note or status box |
| Danger | `.danger` | Removes something; it asks first |
| Icon | `.icon-btn` | An icon only. Always a `title` and an `aria-label` |
| Other site | `a.button.out` (`outLink()`) | Opens another site in a new tab, with the ↗ glyph |

- One primary button per card or row. A button is as wide as its words. Its words sit in the middle on both axes.
- A sentence never holds a link: write the sentence, then the button after it.
- Only the text of an assistant's own answer keeps the look of a link: it is content, not our page.
- A step that cannot be undone asks first, in the page's own box: the text, then Cancel and the step's own word. Never the browser's `confirm()` or `alert()`.

## Notes, lists and toasts

- A box that warns or explains is one block of its own: the whole sentence, then its one small button after it, never inside the sentence.
- A list of things is one card of rows: the name and a small grey detail at the start, the state, then small actions at the end.
- An empty list says what the thing is and has its "New …" button.
- Every action ends in a toast: one short sentence, what happened and, if needed, what to do next. An error stays longer. The same text is shown once.
- Commands and code: monospace in the dark block, left to right, with Copy.

## Parts of the page

- **Dictation** (CON-550) keeps the composer microphone in place. A brand ring inside its existing bounds shows the current transfer, with a rotating arc for unknown progress and a static arc under reduced motion.

- **Reasoning effort** (CON-352) uses the round `.ctx-btn` beside the model, the local `effort` icon and a composer popover. Use `effortPicker()` for the native range with named Button stops; it has no default (CON-419). See [Console UI](CONSOLE-UI.md) and the console gallery.
- **Terminal tabs** (CON-71): a bar on top of the Terminal tab, like a Linux terminal: each shell is a rounded tab (name, then a small ×), the shown one in `--brand-soft` with a brand border; a square brand **+** at the end, the same as the Sessions list's +. Only in the Terminal tab; the key bar under the terminal is for phones only.
- **Project icons** (CON-72): a project's name always comes after its icon (`projectLabel` in `ui.js`: a 14–16px line icon in the project's colour, `--project-*` in `console-tokens.css`, then the name). In ⚙︎ Settings → Projects the icon is a plain icon button that opens a `dialog.modal` picker: a grid of 40px icon tiles in the picked colour, then round colour swatches; the picked tile has a coloured border on `--brand-soft`. No emoji folder (📁) before a project name, except inside a `<select>` option.
- **Session sections** (CON-129, CON-130): the Sessions page folds by section: Waiting, Active, Console sessions, one per app that made the rest, Others, Out of access; each head is `foldSection()` (`button.sec-head`: chevron, title, count, `aria-expanded`, kept in the browser), on one centre line with the cards' edges. A finished turn, live or read back, is one muted line: ✓ time · tokens · cost · hour.
- **Network programs** (CON-433, CON-434, CON-436): sing-box and Xray are two `setField` rows with the same `.update-btn` install button and result place; a connection whose program is missing or too old has its note and that small button in the row. See [Console UI](CONSOLE-UI.md) and the console gallery.
- **Project plugins** (CON-520, CON-521): Project settings › Plugins is one box of rows (`.ps-plugin`): the plugin's mark, its name over its state in words, then the switch, or a small primary "Install and turn on", at the row's end; Codebase Memory adds a line with how the index run went, the time of the last one and Reindex.
- **Settings list** (CON-78, CON-79, CON-80): ⚙︎ Settings is one list like a phone's, never folding cards: accounts on top, then groups of rows in rounded boxes; a row with › opens its page with a back button. An on/off setting is a row with a `.switch` pill at its end and one grey `.note` under its name (CON-47, CON-67). The theme is three small pictures (Light, Dark, System). Sign out is the last row, in red, and asks first. A page with one live state (Network, CON-427) shows it as one `.status-pill` beside its title, never as a section and never twice. Details: `docs/CONSOLE-UI.md`. A downloaded update that waits shows on the Check for update button, filled, with "installs when idle".
- **Compact line** (CON-99, CON-101): a compact is one muted `.note.compact` line in the chat, "⏳ Compacting the chat…", replaced in place by "🗜 Chat compacted: 49k → 5k tokens (manual)" (the numbers in an LTR `bdi`, page digits); a chat carried as text gets one "↪ Moved to …" note, and so does a main session that moved by itself near or at a usage limit: why, then the engine, model and account (CON-420).
- **Plugins and project tools** (CON-102, CON-103): Settings › Plugins is a `.rows` list: name, a `.status-pill` (green "Installed", amber "Not installed"), one muted line, then a small GitHub link button and a small primary Install button (busy while it runs; the failure's last lines in a `pre` under it). A project in Settings › Projects shows its plugins in one folded `details.project-tools` row, "Plugins · 3 of 11 on" with a ⌄ (CON-117); open, a small grey label per group (Design, then Code) over a two-column grid of `.chip.tool-chip` toggles (`role=switch`, `aria-checked`): a round mark with ✓ on `--brand` when on, an empty ring when off, the name cut with "…"; a pulsing, disabled chip while its job runs; the failure's last lines in a `pre` under the grid. It stays open across a redraw and never scrolls sideways at 390px.
- **Session card** (CON-107 to CON-112, A3.1a): title; one state and an outlined time badge; provider, model and account badges of the session itself; PR badges (number and icon, the result in a tooltip); the project signs the far end of the last row, icon outermost. Archive, or Delete once archived. Details: `docs/CONSOLE-UI.md`.
- **API chat** (CON-515) uses the session badge with `API` and the program’s name in a `bdi`. Use `apiBadge()` in the session card and chat header. The gallery shows it with a made-up program.
- **Usage limit** (CON-98): a chat whose account is full has a red (`--bad`) state dot, and after its title a small red note "Usage limit reached · resets 14:30" (page digits); its session card says the same in red instead of the green "active". In the split of a thread beside its main session (CON-329, CON-330) each pane's header has its own usage pill (the app header none); a limited account's pill has a `--bad` border and a clock, its reset in its tooltip, and the title no limit note. Claude's own limit or error is one red `.note.bad` line in chat and history. A limit shows its day and hour and becomes a muted `.note` after reset (CON-138, CON-573). A thread stopped by the limit shows the same words, `--bad`, as its card's state (CON-139). `/rename <name>` changes the chat's title at once with an `ok` toast (CON-136).
- **Plan end** (CON-448, CON-449): an account card's `.note.acct-plan` line: the `calendar` icon, the date in the page's calendar, the days left, "Entered by you"; near the end `.warn` with the `gauge` icon and "Ends soon", never colour alone. Under it a small `out` button opens the provider's plan page (CON-450, `outLink()` in `ui.js`). Shown in the console gallery.
- **Model lists** (CON-553): a muted `role="status"` line with a small `refresh` button at the row's end (`.models-refresh`, `.update-btn.busy` while it runs), then one `.note.bad` per account that failed. Details: `docs/CONSOLE-UI.md`.
- **Free resets** (CON-461 to CON-464): a Codex card's `.note.acct-plan.acct-reset` line: the `refresh` icon, the count, "until" with the time; nothing when unknown. The card's buttons about its plan and limits share one `.acct-links` row that wraps: the plan page, then Claude's usage page (`out`; in the installed app a `small` Copy link button with a `.note`, CON-477) or "Use the free reset" (plain `small`, asks first, off while it runs). The notice before the expiry is a `.reset-notice` row on `--brand-soft` under the header: icon, one sentence, AI accounts, Close. Shown in the console gallery.
- **Questions** (CON-132): Claude's `AskUserQuestion` is never Allow/Deny. The chat gets a `.perm.ask` card (the questions, Answer) and a `dialog.modal.ask-sheet` opens: per question a `fieldset` with the header as a `--brand-soft` pill and the question as its legend, each option a bordered `.ask-option` row (radio, or check box when many; the label, its description as `.note`; `--brand` border on `--brand-soft` when picked), then Other with a 16px text box. Cancel and Send (primary, off until every question has an answer) at the end. Esc keeps the question; the card opens it again. Shown in the console gallery.
- **Send and message times** (CON-113, CON-114): a sent message leaves the box at once and the round send button stays free. Until the console takes it, the bubble has the muted `.msg-wait` line: the clock and "Sending", or the queue's words (CON-617). A refused one has `.msg-wait.bad`: "Not sent · reason" and a small Try again button. The send button shows the same moving skeleton as the account chip (`.waiting`, `aria-busy`) only while files still go up (CON-465). A day-and-hour line (`.time-sep`) sits centered above the first message and after a gap: `--text-small`, `--muted`, no border or background, page digits and calendar; a message's full time is its tooltip.
- **Threads and model** (CON-119 to CON-124): a thread is a `.thread-card` in the main chat: one rounded button (`--line` border, `--brand` when done, `--warn` with a question or a permission) with the threads line icon on a `--brand-soft` tile, the title over a muted "Working in a thread…" (or its state), and the state with its icon at the end (words hidden under 30em). The home and the Sessions tab show sessions only (CON-126): a session with threads has a Threads icon button (the same size as Archive, its count on the corner) just before Archive; it opens `dialog.threads-sheet`: the session's name with Close on one line, then one `selection-row` per thread with its state. The header's threads button is an icon button with a small round `--brand` count of threads still working. The chat's model is a chip in the bar's second row (`.acct-chip.model-chip`, bot icon, short name; never "Default" in its menu, CON-419); its menu is a `.session-panel` of small `selection-row` rows, the chosen one green. Shown in the console gallery.
- **Folder picker** (CON-489, CON-491): `dialog.folder-dialog`: the title with Close, an up icon button with the path (LTR, its start cut first), small Home and root buttons with Type the path, a filter box, the folders as `.fp-row` selection rows (folder icon, name, a branch icon with "Git" on a repository), then Cancel and "Choose this folder". One `.fp-state` line says loading, empty, no permission, gone, not allowed or connection lost (with Try again). Shown in the console gallery.
- **Places and reasons** (CON-563 to CON-569): the threads list starts with `.thread-places`: a title with a small `cog` button, three equal numbers (Running, Places now, Maximum), then `.note` lines that say why. A waiting card has one `.dependency-note` (icon and sentence with the names) and, when the owner can change it, one `small` `.wait-act` button under it. Details: `docs/CONSOLE-UI.md`. Shown in the console gallery.
- **Tasks** (CON-574 to CON-598) use the console composer above navigation for both adding and editing. A `.task-item` has a round `.task-check` with a 44px target, the title above any project, file count or run state, then a native status select without an arrow. Done uses a filled check and a muted, struck title. Details use the title and description as buttons. The description has a pencil at the top inline end. A run keeps its `.tr-card` with progress and actions. See [Console UI](CONSOLE-UI.md).
- **First account** (CON-452 to CON-459, CON-241): with no AI account the empty chat asks one thing, "Add an AI account to start", as a box of two rows (Claude, Codex) and a small "Not now"; the header's usage button says "Add account"; a message asks in the page's own box. Add AI account is numbered steps (`ol.guide-steps`: a 28px `--brand-soft` number, 24px on a phone, a 1px `--line` to the next, the title beside the number), the fields in the last step; it ends with "The account is ready" and one button. Details: `docs/CONSOLE-UI.md`.
- **Account switch** (CON-95): a picked account shows on the chat's account button in the header with a moving skeleton (`aria-busy`) until the console confirms it; only then a toast says it switched. No answer: one info toast, one resend, then an error toast and the real account.
- **Photos** (CON-54): a photo in the console's message box is a 64px square tile (`.attach .tile`, `--radius-s`) that shows the photo at once, its upload percent on a dark cover while it goes up (page digits), and ✕ in a dark round button at its top corner; the bar keeps 8px around its tiles and centres them (other files stay a 📎 name chip). The browser makes the photo at most 1568px on its longest side (JPEG) before it goes up; in a user bubble its photos follow the text, at most 240px, `--radius-s`; a tap (`button.photo`) opens it large in a `dialog.modal` with Close. With no connection the tile stays and a muted line with a small Try again stands beside it; a refused photo stays dimmed with its reason under it (CON-304).
- **Files** (CON-386, CON-387): a file in the console chat is a `.file-card` (icon tile, name, kind and size, `a.button.small` Download, Share on a device with the share sheet); a picture opens in a viewer with Download and Share; a PDF shows a preview with Full screen; the **Files** list (📎 in main chats, ⋯ elsewhere) is one `.file-row` per file with a Sent or Received badge. Details: `docs/CONSOLE-UI.md`.

## Motion and scrollbars

- Small and fast (under half a second). Nothing moves when the visitor asks for reduced motion.
- On a computer a scrollbar is 6px, and clear until the mouse is over the part that scrolls. A touch screen keeps its own.

## Language

- Persian (right to left) and English. Logical CSS properties only. Latin names, paths and model names inside Persian text go in `<bdi>`.
- Short, plain words. A title, a label or a button never ends with a full stop; a sentence does.
- Persian is a little formal and uses the common word. «می‌» and «ها» always with a zero-width non-joiner. «جدید», not «تازه».
- English text never names a country. The page's words never promise what the console does not do.
