# m261: The threads switch means one by one, never "no threads"

## Why
The owner (2026-12-13) turned "Allow parallel threads" off only to make threads run one at a time, because parallel
threads edited the same files. But off meant "no threads at all": the main session was not told the thread rule and
its `[[console:thread]]` lines were ignored. The switch must never forbid threads.

## What changes
- CON-232: threads can always be made. The switch (key `threads`, now "Run threads at the same time", «اجرای هم‌زمان تردها»)
  only sets the number of threads that work at once: on, `thread_max`; off, exactly one. The others stay queued, by
  priority and prerequisites, and start one after another. The saved value keeps its key: an old `threads: false` now
  means one by one. The resume scheduler uses the same slots.
- CON-122 loses its "Off" scenario.
