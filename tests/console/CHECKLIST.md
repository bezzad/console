# Behaviour checklist

What the page and the PC see in the console (from the owner's tested console). ✅ = covered by a test in
`test_dalan_console.py` (name in brackets); ☑️ = checked by reading, no test.

## Gate and page
- ✅ No gateway secret: 401; wrong secret: 401; API without the cookie: 401; POST without CSRF: 403; foreign Origin: 403 [`test_needs_the_gateway_secret_cookie_and_csrf`]
- ✅ Every answer: CSP, nosniff, no-referrer, `Connection: close`; cookie HttpOnly, SameSite=Strict [`test_headers_csp_and_one_request_per_connection`]
- ✅ Page has the inline data: manifest and its build id; `/api/build` matches it [`test_build_matches_the_page`]
- ✅ Static files only by exact embedded name: `..`, `%2e%2e`, unknown: 404 [`test_static_files_and_traversal`]
- ☑️ Disabled console: 503; `enable` refuses without a secret (proxy auth)
- ✅ `auth dalan`: wrong forwarded host refused; a site not behind the passkey (no answer, no pass before) refuses everything [`DalanPasskey`]
- ✅ `auth dalan`: every request needs the agent's proof and `X-Dalan-Auth-Time`; the next one after `passkey off`, another program of the same user and a console run by hand get 401; page, files, API, stream, settings and upload work with both [`DalanPasskey`] (CON-85, CON-467)
- ✅ Contract v1 with `dalan`: first line, events, 401 for anything missing, no orphan, no proof in a log [`tests/contract/console_contract.sh`] (CON-468)
- ✅ The port first: a second console never removes a live one's `runtime/` files [`PortFirst`] (CON-469)
- ✅ `console` without Dalan: a link that works once for 60 s, then the cookie; forwarded, another host or another page: 401; off behind Dalan [`alone_test.py`] (CON-471)
- ✅ `console start`: again after a crash, a clean stop, no orphan, update and way back under `dalan` [`alone_test.py`] (CON-472)
- ☑️ `auth dalan`: passkey check once a minute, 10 min grace for no answer, one check at a time
- ☑️ `owner` pins the gateway's user; `X-Console-Auth-Time` feeds the shell's fresh-login check; `/reauth` sets a new cookie and goes to `#term`
- ☑️ Auth failures in the audit log at most once a minute (then a count)

## Settings and accounts
- ✅ The page turns `shell_enabled` off and on; it cannot set `public_url` (403) [`test_page_turns_the_shell_off_and_on_but_cannot_set_the_url`]
- ✅ Projects: saved resolved; missing folder, `/`, no name: 400 [`test_projects`]
- ✅ Default account: own setting only, unknown: 400; `~/.claude/settings.json` never written, no backup [`test_default_account_never_writes_claude_settings`]
- ✅ Accounts: add (token cleaned of spaces, checked), list without token, remove [`test_accounts_never_show_a_token`]
- ✅ `info --json` keeps {enabled, url, shell, local, secret_set}; no `accounts import` [`test_cli`]
- ✅ One session, one account: the chip switches only its session; the Settings default moves every open session and new ones; a session reopens on its own account [`test_one_session_one_account`] (CON-32)

## Storage
- ✅ One folder 0700; `store`, `key`, `audit.sealed` 0600; no token, secret or audit text in the clear; no temp file left [`test_one_folder_sealed_and_private`]
- ✅ The store does not open without its key [`test_store_opens_only_with_its_key`]
- ✅ Audit readable by the CLI, tokens scrubbed [`test_audit_is_readable_by_the_cli_and_scrubbed`]

## Sessions
- ✅ List: allowed/outside, project; history items; outside history: 403 [`test_sessions_and_history`]
- ✅ Archive; remove deletes the transcript; outside: 409 [`test_archive_and_remove`]
- ☑️ Newest created first; active (console, pc, recent), waiting; titles (Claude's own, else one Haiku call, kept)
- ☑️ Lock: one place at a time (open on the PC by command line or `claude agents`); takeover of a background agent; fork copy

## Chat
- ✅ Event stream + POST: stream id, hello, state, user, policy_denied (file outside the project, without asking), permission, permission_done, result, delta, assistant, done [`test_chat_turn_with_permissions`]
- ✅ pc account: token "" in env and settings, even with another token in user settings and env; settings file 0600 in `runtime/`, gone after close [`test_chat_turn_with_permissions`]
- ✅ Token account: its token in env and settings; account switch restarts with `--resume` the same session on the new account [`test_token_account_and_switch_resume_same_session`]
- ✅ Session outside the projects: fatal error event [`test_session_outside_is_refused`]
- ✅ Select sessions, archive or delete many in one call [`test_bulk_archive_and_remove`] (CON-37); the selection bar (browser test, CON-36)
- ✅ Copy button on every code block; the project badge on the chat title (browser test, `tests/client-e2e/console.spec.ts`: CON-30, CON-33)
- ✅ New session starts in the project's first folder [`test_new_session_starts_in_the_project`]
- ✅ ⏻/🗄 from the chat bar: `ended`, archived [`test_end_and_archive_from_the_chat_bar`]
- ☑️ `[[console:end]]`/`[[console:archive]]` markers hidden and acted on after the turn; message mid-answer goes to Claude; config switch refused while answering; interrupt; limited turn resumes after a switch; context ring; rate events update usage; Codex turns with the other engine's missed context; Ollama models; chats nobody watches closed after 30 min

## Terminal
- ✅ Shell off: error; on (CLI or ⚙︎ Settings): a real pty (`tty` is /dev/pts), no Claude token in its env, exit code [`test_shell_off_then_on`]
- ✅ Upload: uploads folder, safe name, 0600 [`test_upload_goes_to_the_uploads_folder`]
- ✅ Photo: kept in memory, never on disk; only a signed-in page gets it; Claude gets an image block and no path; Codex a 0600 temp file deleted after the turn [`test_a_photo_stays_in_memory_and_goes_as_an_image_block`] (CON-54)
- ✅ Photo in the history: a link from the transcript, not the bytes; a session outside the projects is refused [`test_a_photo_in_the_transcript_shows_in_the_history`] (CON-54)
- ☑️ Fresh login needed for a new shell; screen replayed on reconnect; resize; idle shell closed; refused as root
- ✅ Restart: an account added by the CLI shows on the page; Restart under `serve` reloads and keeps running; the CLI prints the folder [`test_cli_account_shows_and_restart_reloads`] (CON-35)
- ✅ Memory: every Claude gets its project's rules (not another project's), an account switch keeps them, a change reaches the open chat at its next message; Codex gets them before its first turn only; page add/edit/remove, too long refused, audited [`test_memory_for_every_account_and_engine`] (CON-33)
- ✅ Remember: the engine's marker becomes a card, the marker is not shown, the memory changes only on the owner's yes [`test_memory_for_every_account_and_engine`] (CON-34)
- ✅ Codex outside PATH: found in the usual install folders (npm, nvm, …), saved and audited; a turn has its folder first on PATH [`test_codex_found_outside_path`] (CON-81)
