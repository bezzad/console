#!/usr/bin/env bash
# Rule: CI-03
# Rule: CI-09
# The ready-made `dalan` of the contract test: only the files with the SHA-256 in dalan-files run, they are in a pre-release,
# and nothing here reads the repository of Dalan. With a fake curl and a fake gh.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"; cd "$root"
fail() { echo "FAIL: $*"; exit 1; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT

# CI-09: the name of that repository, in any letter case, and a checkout of another repository in a workflow.
reads_dalan() {
  grep -rnIiE 'bezzad/dalan|/dalan\.git|github(usercontent)?\.com[:/][^/ ]+/dalan\b' "$1" --exclude=dalan_test.sh --exclude-dir=node_modules ||
    { [ -d "$1/workflows" ] && grep -rnE '^[^#]*\brepository:' "$1/workflows"; }
}
for bad in 'git fetch https://github.com/bezzad/Dalan.git main' 'gh run download 1 -R bezzad/dalan' 'git clone git@github.com:bezzad/Dalan' \
  'curl https://raw.githubusercontent.com/someone/Dalan/main/a' '        repository: ${{ vars.OTHER }}'; do
  mkdir -p "$tmp/bad/workflows"; echo "$bad" > "$tmp/bad/workflows/a.yml"
  reads_dalan "$tmp/bad" > /dev/null || fail "not seen: $bad"
done
for folder in .github scripts deploy src tests; do
  if reads_dalan "$folder"; then fail "$folder reads the repository of Dalan, which may be private"; fi
done

# CI-03: every system whose file runs in CI has its program, and they belong to this commit and patch.
tag=$(bash tests/contract/dalan_tag.sh)
[[ "$tag" =~ ^dalan-test-[0-9a-f]{12}$ ]] || fail "the tag $tag"
rids=$(jq -r '.[] | select(.cross | not) | .rid' .github/systems.json)
want=$(for rid in $rids; do case "$rid" in win-*) echo "$tag/dalan-$rid.exe" ;; *) echo "$tag/dalan-$rid" ;; esac; done | sort)
[ "$(awk '{print $2}' tests/contract/dalan-files | sort)" = "$want" ] || fail "dalan-files is not of $tag: renew it (docs/CONSOLE-CONTRACT.md)"
if grep -qvE '^[0-9a-f]{64}  [^ ]+$' tests/contract/dalan-files; then fail "dalan-files has a line with no SHA-256"; fi
grep -q 'get_dalan.sh dalan-out' .github/workflows/pr-checks.yml || fail "pr-checks does not get dalan"

mkdir -p "$tmp/bin" "$tmp/.github" "$tmp/tests/contract"
cat > "$tmp/bin/curl" <<'C'
#!/usr/bin/env bash
echo "$*" >> "$FAKE/curl.log"
while [ $# -gt 0 ]; do [ "$1" = -o ] && cp "$FAKE/served" "$2"; shift; done
C
cat > "$tmp/bin/gh" <<'G'
#!/usr/bin/env bash
echo "gh $*" >> "$FAKE/gh.log"
case "$*" in
  "run view"*) echo success ;;
  "run download"*) while [ "$1" != -D ]; do shift; done; cp -r "$FAKE/built/." "$2" ;;
  "release view"*) exit 1 ;;
  "release create"*) while [ $# -gt 0 ]; do case "$1" in */dalan-*) cp "$1" "$FAKE/there/" ;; esac; shift; done ;;
  *"/releases/tags/"*) (cd "$FAKE/there" && sha256sum -- *) ;;
  *"/releases/latest"*) cat "$FAKE/latest" ;;
esac
G
chmod +x "$tmp/bin/"*
export FAKE="$tmp" PATH="$tmp/bin:$PATH"
cp .github/systems.json "$tmp/.github"; cp tests/contract/*.sh tests/contract/dalan* "$tmp/tests/contract"
printf '#!/bin/sh\necho "x" >> "%s/ran"\necho "dalan $1"\n' "$tmp" > "$tmp/served"
echo "$(sha256sum "$tmp/served" | cut -d' ' -f1)  $tag/dalan-linux-x64" > "$tmp/tests/contract/dalan-files"

bash "$tmp/tests/contract/get_dalan.sh" "$tmp/got" linux-x64 > /dev/null || fail "the right file is refused"
[ -x "$tmp/got/dalan" ] && [ -f "$tmp/ran" ] || fail "the right file is not there, or does not run"
grep -q "https://github.com/bezzad/console/releases/download/$tag/dalan-linux-x64" "$tmp/curl.log" || fail "from another place: $(cat "$tmp/curl.log")"
rm "$tmp/ran"; echo "# more" >> "$tmp/served"
if bash "$tmp/tests/contract/get_dalan.sh" "$tmp/other" linux-x64 > /dev/null 2>&1; then fail "a file with another SHA-256 is taken"; fi
[ ! -e "$tmp/ran" ] || fail "a file with another SHA-256 ran"
[ -z "$(ls -A "$tmp/other")" ] || fail "a file with another SHA-256 stays"
if bash "$tmp/tests/contract/get_dalan.sh" "$tmp/none" osx-arm64 > /dev/null 2>&1; then fail "a system with no file"; fi

# Renewing them: a pre-release that is never the latest, and only when every file is there.
mkdir "$tmp/built" "$tmp/there"; echo v2.247.0 > "$tmp/latest"
for name in ${want//$tag\//}; do rid=${name#dalan-}; mkdir "$tmp/built/$tag-${rid%.exe}"; echo "$name" > "$tmp/built/$tag-${rid%.exe}/$name"; done
publish() { rm -f "$tmp/gh.log"; bash "$tmp/tests/contract/publish_dalan.sh" someone/built 7 > "$tmp/out" 2>&1; }
publish || fail "$(cat "$tmp/out")"
grep -q -- "gh run download 7 -R someone/built" "$tmp/gh.log" || fail "the run is not read"
grep -qE -- "^gh release create $tag .*--prerelease --latest=false" "$tmp/gh.log" || fail "not a pre-release, or it can be the latest"
[ "$(awk '{print $2}' "$tmp/tests/contract/dalan-files" | sort)" = "$want" ] || fail "dalan-files is not written"
before=$(cat "$tmp/tests/contract/dalan-files")
echo "$tag" > "$tmp/latest"
if publish; then fail "the programs became the latest release"; fi
echo v2.247.0 > "$tmp/latest"
printf 'x ghp_%036d x' 1 > "$tmp/built/$tag-linux-x64/dalan-linux-x64"
if publish; then fail "a program with a token in it"; fi
if grep -q 'release create' "$tmp/gh.log"; then fail "a program with a token in it is out"; fi
rm -r "$tmp/built/$tag-linux-x64"
if publish; then fail "a program is missing"; fi
[ "$(cat "$tmp/tests/contract/dalan-files")" = "$before" ] || fail "a failed run changed dalan-files"
echo "PASS CI-03 CI-09 the ready-made dalan is the pinned one, and nothing reads the repository of Dalan"
