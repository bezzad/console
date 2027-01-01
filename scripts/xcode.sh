#!/usr/bin/env bash
# CI-10: which Xcode links a macOS build. With Xcode 15 or 16 the .NET SDK takes Apple's old linker (-ld_classic), and that one
# stops at an unaligned pointer in a library of .NET 11 for osx-x64 (https://github.com/dotnet/runtime/issues/136007).
# Prints the DEVELOPER_DIR of the newest Xcode 26 or later when the default one is older; prints nothing when the default is
# right, or when there is no Xcode (the command line tools alone).
# Usage: scripts/xcode.sh [folder of the programs, default /Applications]
set -euo pipefail
apps="${1:-/Applications}"
need=26
default=$(xcodebuild -version 2> /dev/null | sed -n 's/^Xcode \([0-9]*\).*/\1/p' || true)
if [ -z "$default" ] || [ "$default" -ge "$need" ]; then exit 0; fi
newest=$(ls "$apps" | sed -n 's/^Xcode_\([0-9][0-9.]*\)\.app$/\1/p' | sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1)
[ -n "$newest" ] && [ "${newest%%.*}" -ge "$need" ] || { echo "FAIL: the default Xcode is $default and there is no Xcode $need or later in $apps" >&2; exit 1; }
echo "$apps/Xcode_$newest.app/Contents/Developer"
