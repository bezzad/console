## ADDED Requirements

### Requirement: CON-86 A pasted token is cleaned before the check
When a Claude account is added, the console SHALL remove spaces, line breaks and invisible format marks (Unicode
category Cf, such as U+200B, U+200D, U+FEFF) from the token and turn Unicode dashes into `-`, before it checks the
`sk-ant-` format.

#### Scenario: Token copied on a phone
- **GIVEN** the pasted token starts with a zero-width joiner, wraps over two lines and has a non-breaking hyphen
- **WHEN** the owner adds the account
- **THEN** the account is saved and a Claude of it gets the clean token
