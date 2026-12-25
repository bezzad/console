#!/usr/bin/env bash
# Rule: CI-06
set -euo pipefail
script="$(cd "$(dirname "$0")/../.." && pwd)/scripts/check-rules.sh"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT

mkdir -p "$tmp/openspec/specs/demo" "$tmp/openspec/changes" "$tmp/tests"
printf '### Requirement: OPS-99 Something\n' > "$tmp/openspec/specs/demo/spec.md"

# Rule without a test: the check fails and names the rule.
if out=$(bash "$script" "$tmp"); then echo "FAIL: check passed without a test"; exit 1; fi
grep -q 'OPS-99' <<<"$out" || { echo "FAIL: output does not name OPS-99: $out"; exit 1; }

# A longer ID does not count as a test for a shorter one.
echo 'OPS-990' > "$tmp/tests/other.txt"
if bash "$script" "$tmp" >/dev/null; then echo "FAIL: OPS-990 counted as OPS-99"; exit 1; fi

# Rule with a test: the check passes.
echo '[Trait("Rule", "OPS-99")]' > "$tmp/tests/demo.cs"
bash "$script" "$tmp" >/dev/null || { echo "FAIL: check failed with a test"; exit 1; }

# A plan (not built yet) needs no test and is named; without the line, or archived into the specs, its rule needs one.
plan="$tmp/openspec/changes/m9-plan"
mkdir -p "$plan/specs/demo"
printf '### Requirement: OPS-98 Later\n' > "$plan/specs/demo/spec.md"
printf '# Plan\n\nStatus: plan only\n' > "$plan/proposal.md"
out=$(bash "$script" "$tmp") || { echo "FAIL: a plan needs a test: $out"; exit 1; }
grep -q 'm9-plan' <<<"$out" || { echo "FAIL: output does not name the plan: $out"; exit 1; }
printf '# Work\n' > "$plan/proposal.md"
if out=$(bash "$script" "$tmp"); then echo "FAIL: a change that is built passed without a test"; exit 1; fi
grep -q 'OPS-98' <<<"$out" || { echo "FAIL: output does not name OPS-98: $out"; exit 1; }
printf '# Plan\n\nStatus: plan only\n' > "$plan/proposal.md"
cat "$plan/specs/demo/spec.md" >> "$tmp/openspec/specs/demo/spec.md"
if bash "$script" "$tmp" >/dev/null; then echo "FAIL: a rule in the specs passed because a plan has it"; exit 1; fi

echo "PASS CI-06 check-rules.sh asks a test for every rule that is built"
