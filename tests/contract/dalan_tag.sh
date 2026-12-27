#!/usr/bin/env bash
# CI-03: the name of the pre-release with the ready-made `dalan` of this commit (dalan-commit) and this patch (dalan.patch).
set -euo pipefail
cd "$(dirname "$0")"
echo "dalan-test-$(cat dalan-commit dalan.patch | tr -d '\r' | openssl dgst -sha256 -r | cut -c1-12)"
