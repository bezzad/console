## 1. Spec
- [x] 1.1 CON-54 added
## 2. Tests first
- [x] 2.1 `tests/console/test_dalan_console.py`: photo kept in memory, not on disk; sent as an image block; shown from the history; Codex gets a temp file that is gone after
- [x] 2.2 `tests/client-e2e/console.spec.ts`: thumbnail before send, photo in the bubble, tap opens it large
## 3. Code
- [x] 3.1 Images.cs (memory store), `/api/upload` keeps photos there, GET `/api/image`
- [x] 3.2 Chat: image blocks for Claude, `-i` temp files for Codex; History lists a message's images
- [x] 3.3 Page: thumbnail chip, photos in the bubble, large view
- [x] 3.4 docs/CONSOLE.md
## 4. CI, merge, archive
- [x] 4.1 CI green, merge, release, archive
