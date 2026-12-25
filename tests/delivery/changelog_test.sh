#!/usr/bin/env bash
# Rule: CON-487
# The list of changes the build embeds: the old list, then one change for each version of the history, newest first.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
fail() { echo "FAIL: CON-487 $*"; exit 1; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT

repo="$tmp/repo"; git init -q -b main "$repo"; cd "$repo"
git config user.name test; git config user.email test@example.invalid
commit() { git add -A; GIT_COMMITTER_DATE="$1" git commit -qm "$2"; }
mkdir src docs; echo old > src/a.cs; commit 2026-01-01T10:00:00+00:00 "Before any version"
echo 2.230 > src/VERSION; commit 2026-02-01T10:00:00+00:00 "Start here (#1)"
echo 1 > src/a.cs; commit 2026-02-02T10:00:00+00:00 'Fix the "quoted" \ title of Claude for bezzad (#2)'
echo 2 > src/README.md; commit 2026-02-03T10:00:00+00:00 "Only words (#3)"
echo 3 > src/a.cs; commit 2026-02-04T10:00:00+00:00 "Read CLAUDE.md of Claude Code"
cat > docs/OLD-CHANGES.md <<'OLD'
# Changes before this repository

Words that are no change.

- 2025-12-02 · 2.0.0 · Console: the crash is fixed (Dalan PR 9)
- 2025-12-01 · - · The first one (m1) (Dalan PR 8)
OLD

bash "$root/deploy/version.sh" "$repo" HEAD --list | node "$root/deploy/changelog.mjs" docs/OLD-CHANGES.md > "$tmp/out.json"
got=$(jq -r '.[] | [.date, .version // "-", (.fix|tostring), .title] | join("|")' "$tmp/out.json")
want='2026-02-04|2.232.0|false|Read project rules of the AI tool
2026-02-02|2.231.0|true|Fix the "quoted" \ title of AI for the owner
2026-02-01|2.230.0|false|Start here
2025-12-02|2.0.0|true|Console: the crash is fixed
2025-12-01|-|false|The first one (m1)'
[ "$got" = "$want" ] || fail "the list is: $got"
jq -e '.[-1] | has("version") | not' "$tmp/out.json" > /dev/null || fail "a made-up version"
# the plain call of version.sh is as before
[ "$(bash "$root/deploy/version.sh" "$repo" HEAD)" = v2.232.0 ] || fail "version.sh changed"

# the list of this repository itself: every old line, and no private name
grep -c '^- ' "$root/docs/OLD-CHANGES.md" > "$tmp/lines"
: | node "$root/deploy/changelog.mjs" "$root/docs/OLD-CHANGES.md" > "$tmp/old.json"
[ "$(jq length "$tmp/old.json")" = "$(cat "$tmp/lines")" ] || fail "an old change is lost"
if jq -r '.[].title' "$tmp/old.json" | grep -qiE 'bezzad|behzad|claude|merge dalan pull request'; then fail "a private name or a merge title"; fi

# the builds have the whole history, and a build without it fails
grep -q 'is-shallow-repository' "$root/scripts/build.sh" || fail "a build from a short history does not fail"
for job in ".github/workflows/pr-checks.yml build" ".github/workflows/release.yml build"; do
  read -r file name <<< "$job"
  [ "$(yq -o=json 'explode(.)' "$root/$file" | jq -r ".jobs.$name.steps[] | select(.uses // \"\" | startswith(\"actions/checkout\")) | .with[\"fetch-depth\"]")" = 0 ] ||
    fail "$file builds from a short history"
done
echo "PASS CON-487 the list of changes is made from the old list and the history"
