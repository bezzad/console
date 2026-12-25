# m299: Threads by topic, not by message

## Why
The owner (2026-12-16): when one message holds several tasks, the main session puts them all in one thread. A thread
should hold one topic and the part of the code it changes: two account settings tasks in one thread, the photo upload
in another. The rule must live in the console itself, not in the owner's memory.

## What changes
- CON-305: the main session's built-in rule (`Threads.TopicRule`, part of `Threads.Rule`) says: make threads by topic
  and code area, split a message with several tasks by topic, reuse an existing thread (open or done) of the same topic
  with its exact title, and a different topic gets a new thread. No code guess of topics (it would be a fake check).
