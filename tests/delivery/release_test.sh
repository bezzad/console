#!/usr/bin/env bash
# Rule: CI-04
# Rule: CI-05
# scripts/release-plan.sh and scripts/publish.sh with a fake gh and a small repository made here.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
fail() { echo "FAIL: $*"; exit 1; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/bin" "$tmp/release"
# RELEASES: the answer of the list of releases; ASSETS: what GitHub has of the draft.
cat > "$tmp/bin/gh" <<'GH'
#!/usr/bin/env bash
echo "gh $*" >> "$FAKE/gh.log"
jq_of() { while [ $# -gt 0 ]; do [ "$1" = --jq ] && { echo "$2"; return; }; shift; done; }
case "$*" in
  *"/assets?"*) jq -r "$(jq_of "$@")" "$FAKE/assets.json" ;;
  "api --paginate"*"/releases?"*) jq -r "$(jq_of "$@")" "$FAKE/releases.json" ;;
  "release create"*) jq '. + [{id: 7, tag_name: "v2.231.0", draft: true, prerelease: false}]' "$FAKE/releases.json" > "$FAKE/next" && mv "$FAKE/next" "$FAKE/releases.json" ;;
  *DELETE*) jq --arg id "${4##*/}" 'map(select((.id | tostring) != $id))' "$FAKE/releases.json" > "$FAKE/next" && mv "$FAKE/next" "$FAKE/releases.json" ;;
esac
GH
chmod +x "$tmp/bin/gh"
export FAKE="$tmp" PATH="$tmp/bin:$PATH"

repo="$tmp/repo"; git init -q -b main "$repo"; cd "$repo"
git config user.name test; git config user.email test@example.invalid
mkdir src; echo 2.230 > src/VERSION; git add -A; git commit -qm "Start"; git tag v2.230.0
echo 1 > src/a.cs; git add -A; git commit -qm "Faster start"
echo 1 > src/README.md; git add -A; git commit -qm "Only words"

releases() { echo "$1" > "$tmp/releases.json"; }
plan() { bash "$root/scripts/release-plan.sh" 2>&1 | tr '\n' ' '; }
releases '[]'
[ "$(plan)" = "version=2.231.0 last= new=true " ] || fail "the first release: $(plan)"
releases '[{"tag_name":"v2.99.0"},{"tag_name":"v2.230.0"},{"tag_name":"v2.300.0","prerelease":true},{"tag_name":"v2.301.0","draft":true}]'
[ "$(plan)" = "version=2.231.0 last=2.230.0 new=true " ] || fail "after 2.230.0: $(plan)"
# CI-03: the programs of the contract test, even as a full release by mistake.
releases '[{"tag_name":"dalan-test-9999999999ff","prerelease":true},{"tag_name":"dalan-test-9999999999ff"},{"tag_name":"v2.230.0"}]'
[ "$(plan)" = "version=2.231.0 last=2.230.0 new=true " ] || fail "a dalan of the tests counts as a version: $(plan)"
releases '[{"tag_name":"v2.231.0"},{"tag_name":"v2.230.0"}]'
[ "$(plan)" = "version=2.231.0 last= new=false " ] || fail "out already: $(plan)"
releases '[{"tag_name":"v2.232.0"},{"tag_name":"v2.230.0"}]'
if bash "$root/scripts/release-plan.sh" > /dev/null 2>&1; then fail "a version lower than the last full one"; fi

echo a > "$tmp/release/console-linux-x64"; echo m > "$tmp/release/manifest.json"; echo s > "$tmp/release/manifest.sig"
assets() { (cd "$tmp/release" && for file in *; do jq -n --arg name "$file" --arg digest "sha256:$(sha256sum "$file" | cut -d' ' -f1)" '{name: $name, digest: $digest}'; done) | jq -s "$1" > "$tmp/assets.json"; }
publish() { rm -f "$tmp/gh.log"; bash "$root/scripts/publish.sh" "$tmp/release" 2.231.0 2.230.0 > "$tmp/out" 2>&1; }
public() { grep -q -- '-X PATCH repos/bezzad/console/releases/7 -F draft=false -F prerelease=false -f make_latest=true' "$tmp/gh.log"; }

releases '[{"id":1,"tag_name":"v2.230.0","draft":false},{"id":5,"tag_name":"v2.231.0","draft":true}]'
assets 'map(select(.name != "manifest.sig"))'
if publish; then fail "public with a file missing"; fi
if public; then fail "public before every file was there"; fi
grep -q -- '--draft' "$tmp/gh.log" || fail "the release is not a draft first"
grep -q -- '-X DELETE repos/bezzad/console/releases/5' "$tmp/gh.log" || fail "the draft of a broken run stays"
if grep -q -- '-X DELETE repos/bezzad/console/releases/1' "$tmp/gh.log"; then fail "deleted a release that is out"; fi
assets 'map(if .name == "console-linux-x64" then .digest = "sha256:0" else . end)'
if publish || public; then fail "public with a wrong file"; fi
assets .
publish || fail "$(cat "$tmp/out")"
public || fail "every file is there and it is not public"
rm "$tmp/release/manifest.sig"
if publish; then fail "an unsigned release"; fi
echo "PASS CI-04 CI-05 a release is a higher version, a draft until GitHub has every file, and signed"
