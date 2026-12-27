#!/usr/bin/env bash
# Rule: CI-05
# deploy/version.sh on a small repository made here: it starts from any number in src/VERSION and counts from there.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
fail() { echo "FAIL: $*"; exit 1; }
repo=$(mktemp -d); trap 'rm -rf "$repo"' EXIT
git init -q -b main "$repo"
git -C "$repo" config user.name test
git -C "$repo" config user.email test@example.invalid
commit() { mkdir -p "$repo/$(dirname "$1")"; echo "$2" > "$repo/$1"; git -C "$repo" add -A; git -C "$repo" commit -qm "$1"; }
version() { bash "$root/deploy/version.sh" "$repo" HEAD; }
is() { [ "$(version)" = "$1" ] || fail "$2: $(version), not $1"; }

commit agent/a.cs old
if version 2> /dev/null; then fail "a version with no src/VERSION"; fi
commit src/VERSION 2.230;       is v2.230.0 "the start is the number in src/VERSION"
commit src/Console/a.cs 1;      is v2.231.0 "code counts"
commit src/Console/README.md 1; is v2.231.0 "a document does not"
commit tests/a.py 1;            is v2.231.0 "a file outside src/ does not"
git -C "$repo" tag dalan-test-9999999999ff; is v2.231.0 "a tag does not (CI-03)"
echo 2 > "$repo/src/Console/b.cs"; commit src/Console/a.cs 2; is v2.232.0 "a commit counts once"

git -C "$repo" switch -qc work
commit src/Console/a.cs 3; commit src/Console/a.cs 4
git -C "$repo" switch -q main
git -C "$repo" merge -q --no-ff -m merge work; is v2.233.0 "a merge counts once"

commit src/VERSION 2.240; is v2.240.0 "a new start"
commit src/Console/a.cs 5; is v2.241.0 "and on from it"
commit src/VERSION 3;     is v3.0.0 "a new first number starts at 0"
commit src/Console/a.cs 6; is v3.1.0 "and on from it"
commit src/VERSION "3 beta"
if version 2> /dev/null; then fail "a version from a VERSION that is no number"; fi
echo "PASS CI-05 the version starts from src/VERSION and counts the commits of main that change the program"
