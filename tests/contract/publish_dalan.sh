#!/usr/bin/env bash
# CI-03: puts the programs of a green run of build-dalan.yml in a pre-release of this repository, never the latest one, and
# writes their SHA-256 to tests/contract/dalan-files. It runs with the login of `gh`, by hand, for a new commit or patch only.
# Usage: tests/contract/publish_dalan.sh <owner/repository of the run> <run id>
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
from="${1:?owner/repository}"; run="${2:?run id}"; repo=bezzad/console
fail() { echo "Not published: $*" >&2; exit 1; }
tag=$(bash "$here/dalan_tag.sh")
[ "$(gh run view "$run" -R "$from" --json conclusion --jq .conclusion)" = success ] || fail "run $run of $from is not green"
if gh release view "$tag" -R "$repo" > /dev/null 2>&1; then fail "$tag is out already"; fi
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
mkdir "$work/run" "$work/files"
gh run download "$run" -R "$from" -p "$tag-*" -D "$work/run"
for rid in $(jq -r '.[] | select(.cross | not) | .rid' "$here/../../.github/systems.json"); do
  exe=""; case "$rid" in win-*) exe=.exe ;; esac
  mv "$work/run/$tag-$rid/dalan-$rid$exe" "$work/files/" || fail "the run has no dalan for $rid"
done
if grep -rlazE 'gh[oprsu]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{60}|sk-ant-[a-z0-9]+-[A-Za-z0-9_-]{40}|-----BEGIN [A-Z ]*PRIVATE KEY-----[[:space:]]+[A-Za-z0-9+/]{60}' "$work/files"; then
  fail "a program has a secret in it"
fi

gh release create "$tag" "$work"/files/dalan-* -R "$repo" --target main --prerelease --latest=false --title "dalan for the tests ($tag)" \
  --notes "Not for users, and not a version of the console. These are the programs \`dalan\` that the contract test of this repository runs (docs/CONSOLE-CONTRACT.md)."
there=$(gh api "repos/$repo/releases/tags/$tag" --jq '.assets[] | "\(.digest | ltrimstr("sha256:"))  \(.name)"' | sort)
here_now=$(cd "$work/files" && sha256sum -- * | sort)
[ "$there" = "$here_now" ] || fail "GitHub has not every file of $tag; delete that pre-release"
[ "$(gh api "repos/$repo/releases/latest" --jq .tag_name)" != "$tag" ] || fail "$tag is the latest release; delete it now"
sed "s|  |  $tag/|" <<< "$there" > "$here/dalan-files"
echo "Published $tag; commit tests/contract/dalan-files"
