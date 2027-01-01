# Fix paste in the message boxes

## Why

A clipboard can provide a file as an item and repeat its name as text. The composer only read the file list
and could insert a filename next to its attachment.

## What Changes

Use the existing upload for either clipboard file list, omit the repeated name or local address, and show a
toast when the browser signals a file without providing one to upload. This clarifies CON-384 for chat and Tasks
without changing Terminal or adding a control.
