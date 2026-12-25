# console

A web page for AI chat and a terminal on your own computer: talk with Claude, Codex or a local model per project, split work
into threads, see and resume your sessions, and open a real terminal. One file for Linux, macOS and Windows, with nothing to
install beside it. Everything stays on your computer.

## Start

Download the file of your system from the [latest release](https://github.com/bezzad/console/releases/latest):
`console-linux-x64`, `console-linux-arm64`, `console-macos-x64`, `console-macos-arm64`, `console-windows-x64.exe` or
`console-windows-arm64.exe`. On Linux, as your own user (never root):

```sh
curl -fLo console https://github.com/bezzad/console/releases/latest/download/console-linux-x64
chmod +x console
./console projects add work ~/src/app    # a project and its folder
./console start                          # keep it running
./console open                           # in a second terminal: logs in this computer's browser
```

Claude Code or Codex does the AI part, with your own account; the console offers to install them.

## Security

The console gives a terminal, so it is made to be closed:

- It listens on `127.0.0.1` only. A link of `console open` works once, for 60 seconds, in a browser on the same computer. A
  request that was forwarded in any way is refused.
- To use it from your phone, put a gateway with a real login in front: [Dalan](https://dalanet.ir) with your passkey, or your
  own (`auth proxy`). See [docs/CONSOLE.md](docs/CONSOLE.md), "Who gets in". Never put its port on the internet.
- Accounts and tokens are in one sealed file with a key of this computer.

## Updates

The console updates itself from the releases here, when nothing works in it. Each release has `manifest.json` with the SHA-256
of every file, and `manifest.sig`, its signature. The program installs only a newer version that one of these two keys signed
(the second is a spare):

```
-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEuNtHdeBHUM6DORZpW1b+EqKLQdto
u3ZiJu1IFaTjQbkXYF682PXVbFX4MI+EHVoHKKwKvAzUoG3Rte7W+g522A==
-----END PUBLIC KEY-----
-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEfax3WU7/gKJhInxOaXvSXLjNiKWa
iUkjmMpPUSWxmGUZZ47w1D+C/rfLEVNOZYf1T1U5T/bLdby7PpTewbLHww==
-----END PUBLIC KEY-----
```

To check a download by hand, save the first key as `console.pub`:

```sh
openssl dgst -sha256 -verify console.pub -signature manifest.sig manifest.json
sha256sum console-linux-x64    # the same as in manifest.json
```

## More

- [docs/CONSOLE.md](docs/CONSOLE.md): the guide, the commands, the settings and security
- [CLAUDE.md](CLAUDE.md): how to work on the code
- [docs/OLD-CHANGES.md](docs/OLD-CHANGES.md): what changed before this repository

Licence: [Unlicense](LICENSE).
