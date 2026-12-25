#!/usr/bin/env bash
# CI-04, CI-05: what the release run of this commit of main does: version=, last= (the last full release, "" when there is
# none) and new= (false when this version is out already). Fails when the version is lower than the last one: no console
# would install it. A draft or a pre-release is not a full release.
# Usage: scripts/release-plan.sh   (GH_TOKEN; run in a whole checkout)
set -euo pipefail
version=$(bash "$(dirname "$0")/../deploy/version.sh" . HEAD); version="${version#v}"
last=$(gh api --paginate "repos/bezzad/console/releases?per_page=100" --jq '.[] | select((.draft or .prerelease) | not) | .tag_name' |
  sed -nE 's/^v([0-9]+\.[0-9]+\.[0-9]+)$/\1/p' | sort -V | tail -n 1)
new=true
if [ "$version" = "$last" ]; then new=false; last=""
elif [ -n "$last" ] && [ "$(printf '%s\n%s\n' "$version" "$last" | sort -V | tail -n 1)" = "$last" ]; then
  echo "Version $version is not higher than the last full release $last" >&2; exit 1
fi
echo "version=$version"
echo "last=$last"
echo "new=$new"
