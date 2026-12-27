#!/usr/bin/env bash
# Builds the `dalan` of the contract test from a checkout of its repository at the commit in dalan-commit, with one small change
# (dalan.patch): TEST_CONSOLE names the console it runs. Only build-dalan.yml runs this; the tests take the ready file (get_dalan.sh).
# Usage: tests/contract/build_dalan.sh <checkout> <output folder> <rid>
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "${2:?output folder}"; out="$(cd "$2" && pwd)"; rid="${3:?rid}"
cd "${1:?checkout}"
[ "$(git rev-parse HEAD)" = "$(tr -d '\r\n' < "$here/dalan-commit")" ] || { echo "The checkout is not the commit in dalan-commit" >&2; exit 1; }
tr -d '\r' < "$here/dalan.patch" | git apply
dotnet publish agent/Dalan.Agent/Dalan.Agent.csproj -c Release -r "$rid" -o "$out/publish" -p:CopyOutputSymbolsToPublishDirectory=false
exe=""; case "$rid" in win-*) exe=.exe ;; esac
"$out/publish/dalan$exe" version
mv "$out/publish/dalan$exe" "$out/dalan-$rid$exe"
[ -z "$(ls -A "$out/publish")" ] || { echo "dalan is more than one file:" >&2; ls "$out/publish" >&2; exit 1; }
rmdir "$out/publish"
