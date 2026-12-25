## 1. Agent
- [x] 1.1 `Plugins.ActionsOf` and `OptionsOf`: one table for a tool's buttons and switches; `/api/projects/tool/action` and `/api/projects/tool/option`
- [x] 1.2 Reindex now: one job per project (`reindex:<project>`), never two at once
- [x] 1.3 Auto reindex waits for the project's threads (`Threads.WorkingIn`) and the switch (`reindex_auto_off`)
- [x] 1.4 A project rename keeps `reindex_off` and `reindex_auto_off`

## 2. Page
- [x] 2.1 Plugin card: action buttons and option switches drawn from the list, English and Persian
- [x] 2.2 Settings › Projects: the plugins row asks before off and has Manage plugins

## 3. Tests and docs
- [x] 3.1 Console black-box test: the button, the switch, waiting for a thread, no second run
- [x] 3.2 Chromium test: button, switch and the project's plugins row at 390 px and desktop, LTR and RTL
- [x] 3.3 docs/CONSOLE.md, docs/CONSOLE-UI.md
