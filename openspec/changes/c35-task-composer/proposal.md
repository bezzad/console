# Proposal

## Why

Adding a row currently takes a separate page. Editing a task on a phone puts the fields and their controls at different heights, and a run can overwrite the owner’s status.

## What Changes

- Add titles and attachments in succession from the list with the console composer.
- Edit the title or the single description in that same bar, with Save and Cancel.
- Show a native status picker, a project picker, photos and files, one Rewrite or Undo button and a menu for Run and Delete.
- Keep the owner’s status independent of AI work and preserve the locks on real work.

## Capabilities

### Modified Capabilities

- `console` changes the task list, editing, archive, rewrite and status rules.

## Impact

The task page, task endpoints, browser and console tests and help change. Existing task documents and local drafts must still open. No new settings, dependencies or changes to the Dalan contract.
