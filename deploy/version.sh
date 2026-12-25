#!/usr/bin/env bash
# CI-05: the version of a commit, v<main>.<n>.0, from the first-parent history of main and src/VERSION.
#   src/VERSION   "2.230": the commit that writes it is v2.230.0; "3" is the same as "3.0" (the owner raises the first number)
#   n             +1 for each later commit of main that changes a file of src/ that is not .md
# Usage: deploy/version.sh <git checkout> <commit>
# The commit list goes to awk in the environment: macOS awk refuses a newline in a -v value.
set -euo pipefail
src="$1"
sha="$2"
# "<commit> <start>" for each commit of main that changed VERSION.
starts=$(git -C "$src" log --first-parent --format=%H "$sha" -- src/VERSION | while read -r commit; do
  text=$(git -C "$src" show "$commit:src/VERSION" 2>/dev/null | tr -d ' \r\n' || true)
  [[ "$text" =~ ^[0-9]+(\.[0-9]+)?$ ]] || { echo "src/VERSION of $commit is not like 3 or 2.230: $text" >&2; exit 1; }
  echo "$commit $text"
done)
[ -n "$starts" ] || { echo "No src/VERSION up to $sha" >&2; exit 1; }
git -C "$src" log --reverse --first-parent --diff-merges=first-parent --name-only --format='@@@%H' "$sha" -- src |
  STARTS="$starts" awk '
  BEGIN { lines = split(ENVIRON["STARTS"], line, "\n"); for (i = 1; i <= lines; i++) { split(line[i], part, " "); start[part[1]] = part[2] } }
  function count() {
    if (commit == "") return
    if ((commit in start) && start[commit] != now) { now = start[commit]; split(now, part, "."); main = part[1]; n = part[2] + 0 }
    else if (code) n++
    commit = ""
  }
  /^@@@/ { count(); commit = substr($0, 4); code = 0; next }
  NF && $0 !~ /\.md$/ { code = 1 }
  END { count(); printf "v%d.%d.0\n", main, n }'
