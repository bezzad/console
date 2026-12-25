# m194: the main session's defaults are kept on the PC

## Why
Owner (2026-12-10): "I set the model, leave the page or refresh the app, and it jumps back to the default". He asked
that every model setting is saved on the console's PC, never only in the browser.

## Findings
- Thread defaults (`thread_model` and the rest, CON-121) are already saved in the console's store on the PC and read
  back by GET /api/state. The audit log shows each save arrived; one `thread_model: default` came from a pick in
  Settings at 18:28 on 2026-12-09 (now `opus` again).
- A session's own model (chip) is on the PC (`session_models`, CON-133, CON-141).
- The main session's defaults (engine, mode, each engine's model and effort) lived only in the browser's
  localStorage (CON-121: "kept on the device"): another device, the installed app, a cleared browser or private window
  started from "default".

## What changes
- CON-142 (new): the main session's defaults are console settings on the PC (`main_engine`, `main_mode`,
  `main_model_claude`, `main_model_codex`, `main_model_cloud`, `main_effort_claude`, `main_effort_codex`), returned by
  GET /api/state as `main_defaults`; the page reads and saves them there. A browser's older values move there once.
- CON-121: the main part is kept on the PC too.

## Not changing
No page layout change. Every new setting has the old default.
