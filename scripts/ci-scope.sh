#!/usr/bin/env bash
# CI-01: does a pull request need the builds and the big tests? Reads the changed file names (one a line) on stdin and
# prints program= and page= (true or false). Documents and specs need neither; no file (a run by hand) needs both.
# Usage: git diff --name-only origin/main...HEAD | scripts/ci-scope.sh
set -euo pipefail
program=false page=false any=false
while IFS= read -r file; do
  [ -n "$file" ] || continue
  any=true
  case "$file" in
    scripts/build.sh|deploy/version.sh|deploy/changelog.mjs) program=true ;;
    *.md|openspec/*|docs/*|LICENSE|.claude/*|.agents/*) ;;
    scripts/*|deploy/*|tests/delivery/*|.github/workflows/release.yml|.github/workflows/ui-test.yml) ;;  # the part that always runs tests them
    src/Console/web/*|src/Console/ui/*) program=true page=true ;;
    tests/browser/*|tests/page/*) page=true ;;
    src/*|tests/*) program=true ;;
    *) program=true page=true ;;
  esac
done
$any || { program=true page=true; }
echo "program=$program"
echo "page=$page"
