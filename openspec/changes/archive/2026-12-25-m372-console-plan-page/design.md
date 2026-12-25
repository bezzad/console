## Context

The console knows an account's plan end only from the owner (CON-447). The providers show it on their billing settings.

## Decisions

- The defaults are the links in the providers' own help, read on 2026-12-25: support.claude.com article 8325618 links Settings > Billing to `https://claude.ai/settings/billing`; help.openai.com article 9039756 gives `https://chatgpt.com/#settings/Billing` for Free, Go, Plus and Pro. A ChatGPT Business owner has `https://chatgpt.com/admin/billing` and can set that.
- The address is the setting as it is. Nothing of an account is added to it, so the browser opens the page for whoever is signed in there. One line on the page and one in the form say so.
- An account signed in with an API key has no plan and no button. The console tells it from the sign-in it already keeps (a Claude token that starts with `sk-ant-api`; Codex's own `auth.json`, read the way Codex reads it) and gives the page only yes or no.
- The addresses change only on the PC (`dalan console plan-page`), as the installers' (CON-282): a link the owner signs in on must not be changeable from the page.
- The button sits under the plan end line, not in the row of Edit and Remove, which would wrap on a phone.

## Risks / Trade-offs

- A provider can move its page. The setting changes the address without a release.
