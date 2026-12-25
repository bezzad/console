#!/usr/bin/env bash
# Rule: CI-04
# scripts/sign.sh with keys made here: a manifest of exactly the six files, signed by a key the program knows.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
fail() { echo "FAIL: $*"; exit 1; }
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
for name in first spare other; do openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$tmp/$name.pem" 2> /dev/null; done
for name in first spare; do echo '"""'; openssl pkey -in "$tmp/$name.pem" -pubout | sed 's/^/        /'; done > "$tmp/keys.cs"
files=$(jq -r '.[].file' "$root/.github/systems.json")
[ "$(wc -w <<< "$files")" = 6 ] || fail "not six systems"
mkdir "$tmp/release"
for file in $files; do echo "$file" > "$tmp/release/$file"; done
sign() { CONSOLE_SIGNING_KEY="$(cat "$tmp/$1.pem" 2> /dev/null || true)" bash "$root/scripts/sign.sh" "$tmp/release" "${2:-2.230.0}" "$tmp/keys.cs" > "$tmp/out" 2>&1; }
good() { openssl dgst -sha256 -verify <(openssl pkey -in "$tmp/$1.pem" -pubout) -signature "$tmp/release/manifest.sig" "$tmp/release/manifest.json" > /dev/null 2>&1; }

if sign none; then fail "signed with no key"; fi
grep -q CONSOLE_SIGNING_KEY "$tmp/out" || fail "no word about the missing secret"
if sign other; then fail "signed with a key the program does not know"; fi
[ ! -e "$tmp/release/manifest.sig" ] || fail "a signature is left"

for key in first spare; do
  sign "$key" || fail "$key: $(cat "$tmp/out")"
  good "$key" || fail "the signature of the $key key does not check"
done
if good first; then fail "the wrong key checks"; fi
manifest="$tmp/release/manifest.json"
[ "$(jq -r .version "$manifest")" = 2.230.0 ] || fail "no version"
[ "$(jq .contract "$manifest")" = 1 ] || fail "no contract number"
[ "$(jq -r '.files | keys[]' "$manifest" | sort)" = "$(sort <<< "$files")" ] || fail "not exactly the six files"
for file in $files; do
  [ "$(jq -r --arg name "$file" '.files[$name]' "$manifest")" = "$(sha256sum "$tmp/release/$file" | cut -d' ' -f1)" ] || fail "the hash of $file"
done
if grep -rq 'PRIVATE KEY' "$tmp/release"; then fail "a private key is in the release"; fi
printf ' ' >> "$manifest"
if good spare; then fail "a changed manifest still checks"; fi

if sign first "2.230"; then fail "signed a version that is no x.y.z"; fi
rm "$tmp/release/console-linux-x64"
if sign first; then fail "signed a release with a file missing"; fi
echo x > "$tmp/release/console-linux-x64"; echo x > "$tmp/release/notes.txt"
if sign first; then fail "signed a release with a file too many"; fi
echo "PASS CI-04 the manifest names exactly the six files and the contract, signed by a key of the program"
