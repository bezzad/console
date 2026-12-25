## 1. Tests first
- [x] 1.1 CON-375: a hand with account, model and effort starts the thread on them; without them it takes the main chat's model and effort; an unknown account or a model that is off is refused.
- [x] 1.2 CON-376: `setup` with an account continues a limited thread once; with a model and effort its next turn uses them.
- [x] 1.3 CON-377: `[[console:usage]]` is taken out and the next console message lists accounts, usage, models and efforts, with no token.
- [x] 1.4 CON-378: a working thread's account over `thread_limit_warn` is reported once.
- [x] 1.5 CON-379: the main session's prompt names the fields, `setup` and `[[console:usage]]`.
- [x] 1.6 CON-121, CON-142, CON-168, CON-173, CON-183, CON-354: the removed settings are ignored and dropped; the page has no default model or effort.

## 2. Implementation
- [x] 2.1 Threads: hand fields, setup control, usage report, near-limit report, rule text.
- [x] 2.2 Settings and migration; the page's Models, Project settings and new chat picker.

## 3. Docs
- [x] 3.1 CONSOLE.md, CONSOLE-UI.md.
