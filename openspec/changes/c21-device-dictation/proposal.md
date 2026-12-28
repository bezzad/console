# Speech to text on this device (test)

## Why

An iPhone has no Persian dictation, and the browser's dictation sends the voice to its maker. The owner wants to try Persian
speech to text that runs in the phone's own browser, and approved it as a test: off by default, one switch.

## What Changes

- One switch in ⚙︎ Settings › Language, kept in this browser, off at first. Off: dictation is as before.
- On: the microphone button writes Persian with TinyASR as WebAssembly in a worker of the page. The audio stays on the device.
- The console downloads the program and the Persian model once, from one fixed commit, checks each SHA-256 and gives them to the
  page behind its lock. The files are GPL-3.0 and are neither in this repository nor in the program.
- Only the answer of the worker's own script allows WebAssembly. The page's policy does not change.

## Capabilities

### New Capabilities

### Modified Capabilities

- `console`: CON-545 to CON-549 are new; CON-42 and CON-44 name the exception.

## Impact

`Speech.cs` is new; `Http.cs`, `Api.cs`, `Store.cs` and `Main.cs` change a little. A new folder `speech` in the data folder, about
40 MB, only after the switch was used; `console uninstall` removes it. New routes: `GET` and `POST /api/speech`, `GET /api/speech/file`.
No new setting: the download uses `network_stall_timeout` and `install_timeout`, the page `upload_wait` and `send_wait`.
The contract with `dalan` and the version of the store do not change.
