## 1. Console
- [x] 1.1 `Request.CopyBody(dst, n, seconds)`: a receive timeout on the body; used for pieces and whole uploads (CON-306)
- [x] 1.2 Setting `upload_read_timeout` (config and `/api/settings`)
- [x] 1.3 Test: a piece that goes quiet mid-body is dropped in time, and the upload goes on from the console's offset
- [x] 1.4 docs/CONSOLE.md
