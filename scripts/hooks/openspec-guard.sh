#!/usr/bin/env bash
# Claude Code hook (PreToolUse, Bash): before a `git push` that carries openspec/ changes, run the same
# OpenSpec check as CI (same version, read from pr-checks.yml). On an error the push is blocked (exit 2)
# and the error goes back to Claude. A local `openspec` may be older and miss rules (like the 500-character limit).
input=$(cat)
cmd=$(jq -r '.tool_input.command // ""' <<<"$input")
[[ $cmd =~ (^|[^[:alnum:]_-])git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+push([[:space:]]|$) ]] || exit 0
dir=$(jq -r '.cwd // ""' <<<"$input")
[[ $cmd =~ git[[:space:]]+-C[[:space:]]+([^[:space:]]+) ]] && dir=${BASH_REMATCH[1]}
[[ $cmd =~ (^|[;&|[:space:]])cd[[:space:]]+([^[:space:];&|]+) ]] && dir=${BASH_REMATCH[2]}
dir=${dir/#\~/$HOME}
top=$(git -C "${dir:-.}" rev-parse --show-toplevel 2>/dev/null) || exit 0
[[ -f $top/.github/workflows/pr-checks.yml && -d $top/openspec ]] || exit 0
base=$(git -C "$top" merge-base HEAD origin/main 2>/dev/null) || exit 0
git -C "$top" diff --quiet "$base" -- openspec && exit 0
pkg=$(grep -o '@fission-ai/openspec@[0-9.]*' "$top/.github/workflows/pr-checks.yml" | head -1)
out=$(cd "$top" && npx --yes "${pkg:-@fission-ai/openspec}" validate --all --strict --no-interactive 2>&1) && exit 0
echo "Push blocked: OpenSpec check failed (same as CI, $pkg). Fix it, then push again:" >&2
grep -Ev '^\s*$|✓' <<<"$out" | tail -40 >&2
exit 2
