## Context

`pc` is the computer's own sign-in. It is always in the account lists, also when nobody signed in, so the page cannot tell "no account" today. `claude setup-token` makes a token that lasts one year, prints it once and saves it nowhere; it needs a Pro, Max, Ultra, Team or Enterprise plan (code.claude.com/docs/en/authentication). `codex login --device-auth` gives an address and a one-time code; the account or its workspace must allow device codes (learn.chatgpt.com/docs/auth).

## Decisions

- **Three states, not two.** `signed_in.claude` and `signed_in.codex` are true, false or null (not known yet, or it cannot be told). Only false on both, with no added account, means "no account". The page acts as today on null, so the welcome never flashes and a gateway user never sees it.
- **Ask the programs, not only the files.** A credentials file is a quick yes. Without it the console asks `claude auth status` and `codex login status` (the macOS keychain, an API key helper and a cloud provider are signed in with no file), in the background, kept `sign_in_ttl` seconds. A Codex folder with its own `model_provider` stays null.
- **One form.** The guide is the add form itself with its fields inside the last step. A second account later has the same help.
- **The terminal types, the person runs.** "Open the terminal" always opens a new shell tab, so the line never lands in a running program, and it never presses Enter. The console does not read the token from the terminal.
- **The default.** The first account becomes the default when the present default is a `pc` that is not signed in and the default model is not a local one. In every other case the present rules stay (CON-321).
- **The token leaves the page.** The field is a password field, it is emptied after the add and on Cancel, and nothing of it is kept in the browser. Only the name of a Codex sign-in that waits is kept, so a reload goes on with it.

## Risks

- A signed-in computer whose sign-in is refused by the provider still counts as signed in: the chat says why, as today.
- The console's terminal does not use Secure Connection, so `claude setup-token` there needs the computer's own way to the internet.
