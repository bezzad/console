#!/usr/bin/env bash
# Rule: CI-10
# One failure does not stop a release: a second upload, a fallback image that can link, and a check that builds on it.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"; cd "$root"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
fail() { echo "FAIL: $*"; exit 1; }
json() { yq -o=json 'explode(.)' "$1"; }

# The Xcode of a macOS build. A fake xcodebuild says which one is the default.
mkdir "$tmp/bin" "$tmp/apps"
printf '#!/bin/sh\n[ -n "$FAKE_XCODE" ] || exit 1\nprintf "Xcode %%s\\nBuild version 1A1\\n" "$FAKE_XCODE"\n' > "$tmp/bin/xcodebuild"; chmod +x "$tmp/bin/xcodebuild"
xcode() { FAKE_XCODE="$1" PATH="$tmp/bin:$PATH" bash scripts/xcode.sh "$tmp/apps" 2> "$tmp/err"; }
mkdir "$tmp/apps/Xcode.app" "$tmp/apps/Xcode_16.4.app"
if xcode 16.4 > "$tmp/out"; then fail "a build goes on with only an old Xcode"; fi
grep -q 'Xcode 26' "$tmp/err" || fail "the error does not name the Xcode it needs"
mkdir "$tmp/apps/Xcode_26.3.app" "$tmp/apps/Xcode_26.0.1.app" "$tmp/apps/Xcode_26.10.app"
[ "$(xcode 16.4)" = "$tmp/apps/Xcode_26.10.app/Contents/Developer" ] || fail "not the newest Xcode: $(xcode 16.4)"
[ "$(xcode 15.2)" = "$tmp/apps/Xcode_26.10.app/Contents/Developer" ] || fail "Xcode 15 stays"
[ -z "$(xcode 26.6)" ] || fail "a new default Xcode is changed"
[ -z "$(xcode '')" ] || fail "a Mac with only the command line tools is changed"
grep -q 'scripts/xcode.sh' scripts/build.sh || fail "the build does not choose its Xcode"

# pr-checks builds on a fallback image when a change can break it.
fallback() { printf '%s\n' "$@" | bash scripts/ci-scope.sh | grep -qx 'fallback=true'; }
for file in scripts/build.sh scripts/xcode.sh global.json .github/systems.json .github/workflows/pr-checks.yml src/Console/Console.csproj Directory.Build.props; do
  fallback "$file" || fail "$file does not build on the fallback images"
  printf '%s\n' "$file" | bash scripts/ci-scope.sh | grep -qx 'program=true' || fail "$file does not build the program"
done
if fallback src/Console/Api.cs docs/CONSOLE.md; then fail "every change builds on the fallback images"; fi
bash scripts/ci-scope.sh < /dev/null | grep -qx 'fallback=true' || fail "a run by hand leaves out the fallback images"
plan=$(json .github/workflows/pr-checks.yml | jq -r '.jobs.scope.steps[] | select(.id == "scope") | .run')
# The line of the workflow itself, with each answer of the scope.
line=$(grep 'systems=' <<< "$plan")
for answer in true false; do
  GITHUB_OUTPUT="$tmp/$answer"; export GITHUB_OUTPUT; echo "fallback=$answer" > "$GITHUB_OUTPUT"; bash -euo pipefail -c "$line"
  sed -n 's/^systems=//p' "$GITHUB_OUTPUT" | jq -r '.[] | "\(.rid) \(.os)"' | sort > "$tmp/$answer.list"
done
jq -r '.[] | "\(.rid) \(.os)"' .github/systems.json | sort | cmp - "$tmp/false.list" || fail "another change does not build exactly the systems"
jq -r '.[] | "\(.rid) \(.os)", "\(.rid) \(.fallback)"' .github/systems.json | sort -u | cmp - "$tmp/true.list" || fail "a fallback image is not built"

# The release: the second upload is the same file, only after a failed first one, and it can fail the job.
release=$(json .github/workflows/release.yml)
for job in build retry; do
  uploads=$(jq -c "[.jobs.$job.steps[] | select(.uses // \"\" | startswith(\"actions/upload-artifact@\"))]" <<< "$release")
  [ "$(jq length <<< "$uploads")" = 2 ] || fail "$job does not upload twice"
  jq -e '.[0].id == "upload" and .[0]["continue-on-error"] == true' <<< "$uploads" > /dev/null || fail "$job: the first upload ends the job"
  jq -e '.[1].if == "steps.upload.outcome == '"'failure'"'" and (.[1] | has("continue-on-error") | not)' <<< "$uploads" > /dev/null || fail "$job: the second upload hides its failure, or runs always"
  jq -e '(.[0].with == (.[1].with | del(.overwrite))) and .[1].with.overwrite == true' <<< "$uploads" > /dev/null || fail "$job: the second upload is another file"
  [ "$(jq "[.jobs.$job.steps[] | select(.[\"continue-on-error\"])] | length" <<< "$release")" = 1 ] || fail "$job hides another failure"
done
[ "$(jq -r '.jobs.retry["runs-on"]' <<< "$release")" = '${{ matrix.fallback }}' ] || fail "the second build is not on the fallback image"
echo "PASS CI-10 a release goes on after one failed upload or machine, and the fallback image can build"
