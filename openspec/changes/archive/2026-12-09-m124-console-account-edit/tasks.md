## 1. Spec
- [x] 1.1 CON-32 modified, CON-45 added
## 2. Tests first
- [x] 2.1 `tests/console/test_dalan_console.py`: CON-32 default follows the pick; CON-45 add with label and note, edit, CLI edit
- [x] 2.2 `tests/client-e2e/console.spec.ts`: CON-45 the form survives a refresh and a blur
## 3. Code
- [x] 3.1 Accounts.Edit, `/api/accounts/edit`, `/api/accounts/add` takes label, CLI `accounts edit`
- [x] 3.2 A chat's account pick sets `default_account`
- [x] 3.3 Settings: add form with label and note, edit button, form not rebuilt by the refresh
- [x] 3.4 docs/CONSOLE.md
## 4. CI, merge, archive
- [x] 4.1 CI green, merge, archive
