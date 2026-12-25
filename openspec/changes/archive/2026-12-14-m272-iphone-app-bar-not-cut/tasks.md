## 1. The bar is never cut in the iPhone home-screen app (CON-188, CON-201)
- [x] 1.1 Browser test: short (393 by 793) and full (393 by 852) viewport of a home-screen app; `#app` and the bar end at the viewport's bottom; the root rule is there
- [x] 1.2 Remove `screenFill()`; root `100vh` in an installed app, its colour the bar's
- [x] 1.3 `docs/CONSOLE-UI.md`

## 2. Dialogs inside the safe area (CON-252)
- [x] 2.1 Browser test: project settings and each dialog kind with tall content between the top inset and the bottom bar
- [x] 2.2 `--safe-top`, `--console-dialog-end`, `--console-dialog-room`; one `dialog.modal` rule; `tabsRoom()` in `app.js`
- [x] 2.3 `docs/CONSOLE-UI.md`
