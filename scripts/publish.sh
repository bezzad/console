#!/usr/bin/env bash
# CI-04: puts a signed folder out as the release v<version>: a draft first, public only when GitHub has every file with the
# right SHA-256. The notes are the commits of main that changed the program since the last release.
# Usage: scripts/publish.sh <folder> <version> <last version, or "">   (GH_TOKEN; run in a whole checkout)
set -euo pipefail
folder="${1:?folder}"; version="${2:?version}"; last="${3:-}"
repo=bezzad/console; tag="v$version"
[ -s "$folder/manifest.sig" ] || { echo "The release is not signed" >&2; exit 1; }
notes=$(mktemp); trap 'rm -f "$notes"' EXIT
if [ -n "$last" ]; then git log --first-parent --format='- %s' "v$last..HEAD" -- src ':(exclude)src/**/*.md' > "$notes"
else echo "- The first release of this repository" > "$notes"; fi

# What a broken run left: only drafts are deleted, never a release that is out.
gh api --paginate "repos/$repo/releases?per_page=100" --jq ".[] | select(.draft and .tag_name == \"$tag\") | .id" | while read -r id; do
  gh api -X DELETE "repos/$repo/releases/$id"
done
gh release create "$tag" "$folder"/* -R "$repo" --draft --target "$(git rev-parse HEAD)" --title "$tag" --notes-file "$notes"

id=$(gh api --paginate "repos/$repo/releases?per_page=100" --jq ".[] | select(.draft and .tag_name == \"$tag\") | .id")
there=$(gh api "repos/$repo/releases/$id/assets?per_page=100" --jq '.[] | "\(.digest | ltrimstr("sha256:"))  \(.name)"' | sort)
here=$(cd "$folder" && sha256sum -- * | sort)
[ "$there" = "$here" ] || { echo "GitHub has not every file of $tag; it stays a draft" >&2; exit 1; }
gh api -X PATCH "repos/$repo/releases/$id" -F draft=false -F prerelease=false -f make_latest=true --jq '"Published \(.html_url)"'
