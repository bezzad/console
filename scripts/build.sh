#!/usr/bin/env bash
# Rule: CON-470
# Publishes the program `console` with Native AOT for one system and runs it: one file, no .NET needed. Any trim or AOT
# warning fails the build (warnings are errors in Directory.Build.props).
# Usage: scripts/build.sh <output folder> [rid, default linux-x64] [--no-run: built for another CPU]
# CI-04: with CONSOLE_VERSION (a release) the file gets that version, and "console version" must print it.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
out="${1:?output folder is required}"
rid="${2:-linux-x64}"
fail() { echo "FAIL: $*"; exit 1; }

# ${versioned[@]+...}: macOS bash 3.2 calls an empty array unbound under set -u.
versioned=()
if [ -n "${CONSOLE_VERSION:-}" ]; then
  [[ "$CONSOLE_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "CONSOLE_VERSION is not like 2.230.0: $CONSOLE_VERSION"
  versioned=(-p:Version="$CONSOLE_VERSION" -p:IncludeSourceRevisionInInformationalVersion=false)
fi
# CON-487: the list of changes the program carries, from the whole history.
[ "$(git -C "$root" rev-parse --is-shallow-repository)" = false ] || fail "the history is not whole: the list of changes needs all of it (git fetch --unshallow)"
mkdir -p "$root/src/Console/obj"
bash "$root/deploy/version.sh" "$root" HEAD --list | node "$root/deploy/changelog.mjs" "$root/docs/OLD-CHANGES.md" > "$root/src/Console/obj/changelog.json"
# CI-10: an old default Xcode cannot link the program.
case "$rid" in osx-*)
  xcode=$(bash "$root/scripts/xcode.sh")
  [ -z "$xcode" ] || export DEVELOPER_DIR="$xcode"
  echo "Linked with $(xcodebuild -version 2> /dev/null | head -n 1 || true)" ;;
esac
dotnet publish "$root/src/Console/Console.csproj" -c Release -r "$rid" -o "$out" -p:CopyOutputSymbolsToPublishDirectory=false ${versioned[@]+"${versioned[@]}"}
file=console; case "$rid" in win-*) file=console.exe ;; esac
[ -f "$out/$file" ] || fail "no console file"
extra=$(ls "$out" | grep -vx "$file" || true)
[ -z "$extra" ] || fail "the console is more than one file: $extra"

if [ "${3:-}" = --no-run ]; then
  kind=$(file -b "$out/$file")
  case "$rid" in *-arm64) want='arm64|aarch64|Aarch64' ;; *) want='x86-64|x86_64' ;; esac
  grep -qE "$want" <<< "$kind" || fail "the $rid file is not for its CPU: $kind"
  # An Apple Silicon Mac runs only a signed file; the linker signs it (ad hoc) also on an Intel Mac.
  case "$rid" in osx-*) codesign --verify "$out/$file" || fail "the $rid file has no signature" ;; esac
  echo "PASS CON-470 one native console file for $rid (not run here)"; exit 0
fi
case "$rid" in
  linux-*) version=$(env -i PATH=/usr/bin:/bin HOME="$HOME" DOTNET_ROOT=/nonexistent "$out/$file" version) ;;
  *) version=$(DOTNET_ROOT=/nonexistent "$out/$file" version | tr -d '\r') ;;
esac
[[ "$version" =~ ^console\ [0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "console version said: $version"
[ -z "${CONSOLE_VERSION:-}" ] || [ "$version" = "console $CONSOLE_VERSION" ] || fail "console version said $version, not console $CONSOLE_VERSION"
echo "PASS CON-470 one native console file for $rid runs ($version)"
