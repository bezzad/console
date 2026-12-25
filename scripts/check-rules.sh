#!/usr/bin/env bash
# CI-06: fail when a rule ID in a spec has no test that names it.
# An active change with the line "Status: plan only" in its proposal.md is not built yet: its rules are skipped, its name is printed.
# Usage: scripts/check-rules.sh [repo-root]
set -euo pipefail

root="${1:-$(cd "$(dirname "$0")/.." && pwd)}"

folders=("$root/openspec/specs")
for change in "$root"/openspec/changes/*/; do
  change="${change%/}"
  [ -d "$change" ] && [ "${change##*/}" != archive ] || continue
  if grep -qxF 'Status: plan only' "$change/proposal.md" 2>/dev/null; then
    echo "Plan only, no tests yet: ${change##*/}"
  else
    folders+=("$change")
  fi
done

ids=$(find "${folders[@]}" -name spec.md -print 2>/dev/null \
  | xargs -r grep -hoE '^### Requirement: [A-Z]+-[0-9]+' \
  | awk '{print $3}' | sort -u)

missing=0
for id in $ids; do
  if ! grep -rqw --exclude-dir=node_modules -- "$id" "$root/tests" 2>/dev/null; then
    echo "No test for rule $id"
    missing=1
  fi
done

[ "$missing" -eq 0 ] && echo "All $(echo "$ids" | wc -w) rules have tests."
exit "$missing"
