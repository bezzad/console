## Why

The release run of v2.264.0 (53126024282) stopped after one network failure on macOS Intel:

- `macos-26-intel` built the program, then the upload of the file ended with `Failed to CreateArtifact: Unable to make request: ENOTFOUND`.
- The second build on the fallback `macos-15-intel` ended with `ld: unaligned pointer(s) for architecture x86_64`.

The cause of the second one: that image has Xcode 16.4 as its default. For Xcode 15 and 16 the .NET SDK (`Microsoft.NETCore.Native.Unix.targets`)
gives `-ld_classic` to the linker. The old linker stops at an unaligned pointer in `libSystem.Net.Security.Native.a` of .NET 11 for
`osx-x64` ([dotnet/runtime 136007](https://github.com/dotnet/runtime/issues/136007)). With Xcode 26 the SDK uses the new linker, which links the
same file with a warning. Nobody saw it, because no check ever built on the fallback.

## What Changes

- A macOS build with an Xcode older than 26 takes the newest Xcode 26 or later of the machine; with none it fails and says so (CI-10).
- `pr-checks` builds on the fallback images too when a change touches how the program is built (CI-10).
- A failed upload of a built file is tried once more, before a new build (CI-10).

Other ways, and why not:

- **`-no_fixup_chains`.** It works around the error with the old linker, which Apple removes. The two images would also link in two ways.
- **`macos-26-intel` as its own fallback.** A fault or a queue of that image would then stop the release.

## Impact

- `release.yml`, `pr-checks.yml`, `scripts`, `tests/delivery`. The program does not change: no release.
