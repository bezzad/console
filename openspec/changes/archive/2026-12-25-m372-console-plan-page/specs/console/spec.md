## ADDED Requirements

### Requirement: CON-450 A button opens the provider's own plan page
The card and the edit form of every named Claude and Codex account with a subscription plan SHALL have a button that opens its provider's plan page in a new tab, with no opener and no referrer. The address SHALL be the provider's setting as it is, with no account name, email or token in it. A short line SHALL say to be signed in on the site with the same account. An account signed in with an API key SHALL have no button.

#### Scenario: The right page
- **GIVEN** the Claude account `work` and the Codex account `side`, signed in with ChatGPT
- **WHEN** the owner opens AI accounts
- **THEN** the button of `work` opens the Claude billing settings and the button of `side` the ChatGPT billing settings, each in a new tab

#### Scenario: An API key
- **GIVEN** the Codex account `key` signed in with an API key
- **THEN** its card and its edit form have no such button

#### Scenario: In the edit form
- **WHEN** the owner edits `work`, and then `side`
- **THEN** the button by the plan end date opens the page of that account's provider

### Requirement: CON-451 The plan page addresses are settings
The addresses SHALL be the settings `plan_page_claude` and `plan_page_codex`, with the providers' billing settings pages as defaults. They SHALL change only on the PC, with `dalan console plan-page`; only an https address with no user name or password in it SHALL be taken. `none` SHALL remove the button of that provider.

#### Scenario: Another address
- **WHEN** the owner runs `dalan console plan-page codex https://chatgpt.com/admin/billing`
- **THEN** the buttons of the Codex accounts open that page, and those of the Claude accounts stay

#### Scenario: A wrong address
- **WHEN** the owner gives an http address, a script address or one with a password
- **THEN** it is refused and the setting stays

#### Scenario: No address
- **WHEN** the owner runs `dalan console plan-page claude none`
- **THEN** no Claude account has the button
