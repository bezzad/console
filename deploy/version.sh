#!/usr/bin/env bash
# CI-05: the version of a commit, v<main>.<n>.0, from the first-parent history of main and src/VERSION.
#   src/VERSION   "2.230": the commit that writes it is v2.230.0; "3" is the same as "3.0" (the owner raises the first number)
#   n             +1 for each later commit of main that changes a file of src/ that is not .md
# Usage: deploy/version.sh <git checkout> <commit> [--list]
#   --list        CON-487: every version up to the commit, oldest first: version <tab> day <tab> title of its commit
# The commit list goes to awk in the environment: macOS awk refuses a newline in a -v value.
set -euo pipefail
src="$1"
sha="$2"
list=0; [ "${3:-}" != --list ] || list=1
# "<commit> <start>" for each commit of main that changed VERSION.
starts=$(git -C "$src" log --first-parent --format=%H "$sha" -- src/VERSION | while read -r commit; do
  text=$(git -C "$src" show "$commit:src/VERSION" 2>/dev/null | tr -d ' \r\n' || true)
  [[ "$text" =~ ^[0-9]+(\.[0-9]+)?$ ]] || { echo "src/VERSION of $commit is not like 3 or 2.230: $text" >&2; exit 1; }
  echo "$commit $text"
done)
[ -n "$starts" ] || { echo "No src/VERSION up to $sha" >&2; exit 1; }
git -C "$src" log --reverse --first-parent --diff-merges=first-parent --name-only --format='@@@%H%x09%cs%x09%s' "$sha" -- src |
  STARTS="$starts" LIST="$list" awk '
  BEGIN { list = ENVIRON["LIST"] + 0; lines = split(ENVIRON["STARTS"], line, "\n"); for (i = 1; i <= lines; i++) { split(line[i], part, " "); start[part[1]] = part[2] } }
  function count() {
    if (commit == "") return
    new = 0
    if ((commit in start) && start[commit] != now) { now = start[commit]; split(now, part, "."); main = part[1]; n = part[2] + 0; new = 1 }
    else if (code) { n++; new = 1 }
    if (list && new && now != "") printf "%d.%d.0\t%s\n", main, n, about
    commit = ""
  }
  /^@@@/ { count(); cut = index($0, "\t"); commit = substr($0, 4, cut - 4); about = substr($0, cut + 1); code = 0; next }
  NF && $0 !~ /\.md$/ { code = 1 }
  END { count(); if (!list) printf "v%d.%d.0\n", main, n }'
