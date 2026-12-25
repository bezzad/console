#!/usr/bin/env bash
# Builds the `dalan` that the tests need on the other side of the contract: always the same commit of its repository
# (tests/contract/dalan-commit), with one small change (dalan.patch): TEST_CONSOLE names the console it runs.
# Usage: tests/contract/build_dalan.sh <output folder> <rid>
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "${1:?output folder}"; out="$(cd "$1" && pwd)"; rid="${2:?rid}"
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
git init -q "$work"
cd "$work"
git config core.autocrlf false
git fetch -q --depth 1 https://github.com/bezzad/Dalan.git "$(tr -d '\r\n' < "$here/dalan-commit")"
git checkout -q FETCH_HEAD
tr -d '\r' < "$here/dalan.patch" | git apply
dotnet publish agent/Dalan.Agent/Dalan.Agent.csproj -c Release -r "$rid" -o "$out" -p:CopyOutputSymbolsToPublishDirectory=false
"$out/dalan" version
