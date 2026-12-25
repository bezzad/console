## Why

On a phone, typing an absolute path of the computer in New project is hard and easy to get wrong.

## What Changes

Add local folder opens a folder picker that browses the computer's folders by taps. A new read-only route lists folder
names only, under the same lock as every route and the folder policy.

## Capabilities

### Modified Capabilities

- `console` (CON-190, CON-489..CON-491)

## Impact

New-project dialog, one new GET route `/api/folders`, one new setting (`folder_list_max`, 500).
