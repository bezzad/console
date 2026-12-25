## 1. Tests first
- [x] 1.1 CON-348, CON-349: a held message goes when the chat moves to another model; back on the limited model it waits
- [x] 1.2 CON-350: a Codex thread paused by its quota goes on after the reset
- [x] 1.3 CON-351: `free_models` setting, its default and a free model that is never held

## 2. Code
- [x] 2.1 The limit keeps its model; `IsLimited` only on that model, never on a free one
- [x] 2.2 Configure releases held messages when the new model is not limited
- [x] 2.3 The resume scheduler reads a Codex account's quota; a Codex main session pauses on its Codex account
- [x] 2.4 `free_models` default, validation, and in the models list

## 3. Docs
- [x] 3.1 `docs/CONSOLE.md`: rules and the new setting
