#!/usr/bin/env bash
# Rule: CI-02
# scripts/pr-merge.sh with a fake gh: it merges only a green, finished pr-checks run of the PR's head commit.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
fail() { echo "FAIL: $*"; exit 1; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
mkdir "$tmp/bin"
cat > "$tmp/bin/gh" <<'GH'
#!/bin/bash
echo "gh $*" >> "$FAKE_DIR/gh.log"
case "$1 $2" in
  "pr view") echo "${FAKE_BASE:-main} abc123 ${FAKE_STATE:-OPEN}" ;;
  "run list") [ -n "$FAKE_RUN" ] && echo "$FAKE_RUN"; true ;;
  "pr merge") echo merged ;;
esac
GH
chmod +x "$tmp/bin/gh"
merge() { rm -f "$tmp/gh.log"; PATH="$tmp/bin:$PATH" FAKE_DIR="$tmp" bash "$root/scripts/pr-merge.sh" 42 > "$tmp/out" 2>&1; }
merged() { grep -q '^gh pr merge' "$tmp/gh.log"; }

FAKE_RUN="7 completed success" merge || fail "a green run did not merge: $(cat "$tmp/out")"
grep -qF 'gh pr merge 42 -R bezzad/console --squash --match-head-commit abc123' "$tmp/gh.log" || fail "the merge is not pinned to the checked commit"
grep -qF -- '--workflow pr-checks.yml --commit abc123' "$tmp/gh.log" || fail "it does not read the pr-checks run of the head commit"
for run in "7 completed failure" "7 completed cancelled" "7 completed skipped" "7 in_progress " "7 queued " ""; do
  FAKE_RUN="$run" merge && fail "merged with pr-checks run '$run'"
  merged && fail "called gh pr merge with pr-checks run '$run'"
  grep -q '^NO MERGE' "$tmp/out" || fail "no reason for run '$run': $(cat "$tmp/out")"
done
FAKE_RUN="7 completed success" FAKE_BASE=develop merge && fail "merged a PR that does not target main"
FAKE_RUN="7 completed success" FAKE_STATE=MERGED merge && fail "merged a PR that is not open"
merged && fail "called gh pr merge for a closed PR"
echo "PASS CI-02 scripts/pr-merge.sh merges only a finished, green pr-checks run of the head commit"
