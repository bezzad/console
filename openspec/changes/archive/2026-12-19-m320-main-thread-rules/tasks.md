## 1. Console
- [x] 1.1 `Threads.cs`: `LiveRule` and `ControlRule` in the main session's rule; `TopicRule` reuses only a thread at work (CON-323, CON-305)
- [x] 1.2 `Threads.Queue`: a hand to an ended thread makes a new thread `Title (2)` and tells the main session (CON-324)
- [x] 1.3 `Threads.Control`: `continue` on a working thread does nothing and says so; close says a new task gets a new thread (CON-324, CON-145)
- [x] 1.4 Tests: test_dalan_console.py (CON-323, CON-324, CON-145, CON-204)
- [x] 1.5 docs/CONSOLE.md
