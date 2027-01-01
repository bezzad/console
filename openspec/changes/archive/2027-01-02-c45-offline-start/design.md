# Design

- **One cache per build**, `console-shell-v4:<build>:<address>`. The files go in first and the page last: a set with its page is
  complete, and the newest complete set is the one in use. So the switch is one write and does not wait for the life cycle of the
  service worker, which an iPhone ends at any time. A cut transfer goes on at the next check.
- **One build**: `static/files.json` names each file with its size and SHA-256. A file that is not the one of the list ends the
  transfer. The build id is now made from every file and the version, so each release is a new build.
- **Less to fetch**: a file with the same SHA-256 is taken from the set in use, except `speech-worker.js`, whose answer has its
  own policy (CON-549). On the first visit the files come from the browser's own cache, which needs the `ETag`: WebKit
  does not store an answer with `no-cache` and no validator.
- **The cookie**: the check fetches `./`, which gives and renews it as each page load did. It runs after the first good answer of
  the API, so it never races that call. A call that finds the cookie over already asks `./` itself (CON-476).
- **No loop**: to load the page from the console the page goes to `index.html`, which the service worker leaves alone.
- **gzip**, not Brotli: it is already in the program, so the file does not grow. Dalan passes the answer on as it is.
- The page's style sheets are linked with their build, not imported, so they come together and never from another build.
