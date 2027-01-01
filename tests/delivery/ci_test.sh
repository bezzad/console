#!/usr/bin/env bash
# Rule: CI-01
# Rule: CI-04
# Rule: CI-07
# The workflows: checks and releases start by themselves, every part is in Result, and only the release sees the secret.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"; cd "$root"
fail() { echo "FAIL: $*"; exit 1; }
json() { yq -o=json 'explode(.)' "$1"; }
checks=$(json .github/workflows/pr-checks.yml); release=$(json .github/workflows/release.yml)
of() { jq -r "$2" <<< "$1"; }

[ "$(of "$checks" '.on.pull_request.branches | join(",")')" = main ] || fail "pr-checks does not start for a pull request to main"
[ "$(of "$checks" '.on.pull_request | has("paths") or has("paths-ignore")')" = false ] || fail "a pull request can miss pr-checks"
[ "$(of "$checks" '[.jobs | keys[] | select(. != "result")] - .jobs.result.needs | length')" = 0 ] || fail "a part is not in Result"
[ "$(of "$checks" '.jobs.result.if')" = 'always()' ] || fail "Result can be skipped"
for script in gitleaks check-rules.sh openspec 'dotnet test' build.sh console_contract.sh tests/console/run tests/page 'playwright test'; do
  grep -qF "$script" .github/workflows/pr-checks.yml || fail "pr-checks does not run $script"
done
[ "$(of "$release" '.on.push.branches | join(",")')" = main ] || fail "a merge to main starts no release"
[ "$(of "$release" '.jobs.plan.if')" = "github.ref == 'refs/heads/main'" ] || fail "a release from another branch"
[ "$(of "$release" '.jobs.publish.environment')" = production ] || fail "the release is not in the environment production"

# Rights and secrets.
for file in .github/workflows/*.yml; do
  workflow=$(json "$file")
  [ "$(of "$workflow" '.permissions.contents')" = read ] || fail "$file has more than read rights"
  if [ "$(of "$workflow" '.on | keys - ["workflow_dispatch"] | length')" = 0 ]; then fail "$file starts only by hand"; fi
  if grep -q pull_request_target "$file"; then fail "$file runs a stranger's code with rights"; fi
  used=$(of "$workflow" '[.jobs | to_entries[] | . as $job | .value.steps[]? | tostring | scan("secrets\\.[A-Za-z_]+") | "\($job.key) \(.)"] | unique | join(",")')
  case "$file" in */release.yml) want="publish secrets.CONSOLE_SIGNING_KEY" ;; *) want="" ;; esac
  [ "$used" = "$want" ] || fail "$file uses: $used"
done
! grep -rniE 'ssh |scp |dalanet\.ir|deploy_host' .github || fail "a workflow knows a server"

scope() { printf '%s\n' "$@" | bash scripts/ci-scope.sh | grep -v '^fallback=' | tr '\n' ' '; }
[ "$(bash scripts/ci-scope.sh < /dev/null | tr '\n' ' ')" = "program=true page=true fallback=true " ] || fail "a run by hand does not run everything"
[ "$(scope docs/CONSOLE.md openspec/specs/console/spec.md README.md)" = "program=false page=false " ] || fail "documents"
[ "$(scope src/Console/Api.cs)" = "program=true page=false " ] || fail "the program"
[ "$(scope src/Console/web/app.js)" = "program=true page=true " ] || fail "the page"
[ "$(scope tests/browser/console.spec.ts)" = "program=false page=true " ] || fail "a browser test"
[ "$(scope tests/console/alone_test.py)" = "program=true page=false " ] || fail "a console test"
[ "$(scope .github/workflows/pr-checks.yml)" = "program=true page=true " ] || fail "the gate itself"
echo "PASS CI-01 CI-04 CI-07 checks and releases start by themselves, and only the release sees the one secret"
