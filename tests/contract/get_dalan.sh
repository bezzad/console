#!/usr/bin/env bash
# CI-03: the ready-made `dalan` that the tests need on the other side of the contract, from a pre-release of this repository.
# It runs only when its SHA-256 is the one in tests/contract/dalan-files. How they are made: docs/CONSOLE-CONTRACT.md.
# Usage: tests/contract/get_dalan.sh <output folder> <rid>
set -euo pipefail
files="$(cd "$(dirname "$0")" && pwd)/dalan-files"
mkdir -p "${1:?output folder}"; out="$(cd "$1" && pwd)"; rid="${2:?rid}"
exe=""; case "$rid" in win-*) exe=.exe ;; esac
read -r hash path < <(tr -d '\r' < "$files" | grep -E "/dalan-$rid$exe\$") || { echo "No dalan for $rid in dalan-files" >&2; exit 1; }
curl -fsSL --retry 5 --retry-all-errors --connect-timeout 30 --max-time 300 -o "$out/download" "https://github.com/bezzad/console/releases/download/$path"
if [ "$(openssl dgst -sha256 -r "$out/download" | cut -d' ' -f1)" != "$hash" ]; then
  rm "$out/download"; echo "$path has another SHA-256 than dalan-files says" >&2; exit 1
fi
chmod 755 "$out/download"; mv "$out/download" "$out/dalan$exe"
"$out/dalan$exe" version
