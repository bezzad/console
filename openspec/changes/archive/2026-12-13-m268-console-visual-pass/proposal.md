# m268: Console visual pass on the latest screens

## Why
The owner (2026-12-13): a second visual pass. m260 checked the chat list, the projects and search. The screens added since (the settings frame, AI accounts, model rows, Token history, Devices, Language, the Console page, the threads switch) were never measured. Words must sit on the middle of their buttons, long titles must never touch badges or buttons, and nothing may overlap or be cut.

## What changes
- CON-248: the words of every button, chip, tab and badge sit on the middle of their box, in Persian (Vazirmatn) and English.
- CON-249: no text, icon, badge or button overlaps another on any console screen.
- CON-250: no text is cut without an ellipsis and nothing leaves the screen or makes it scroll sideways.

One browser test walks every console screen (chat list, threads sheet, projects, a chat and its threads panel, terminal, every settings page) in both languages at 320, 768 and 1280 px, light and dark, with long mixed titles and six PR badges, and names each problem. The fixes are CSS only; no placement, hierarchy, flow or behaviour changes. No new setting.
