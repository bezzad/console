## 1. One switch, one meaning (CON-232)
- [x] 1.1 Console tests: off still gives the thread rule and makes a thread; off runs two threads one after the other; on runs them together
- [x] 1.2 `Cfg.ParallelThreads` and `Cfg.ThreadSlots`; the scheduler, the queue text and `thread_max` of the thread list use the slots; Chat.cs always tells the main session the rule
- [x] 1.3 Settings label and note in both languages; `thread_defaults.parallel`
- [x] 1.4 docs/CONSOLE.md, docs/CONSOLE-UI.md
