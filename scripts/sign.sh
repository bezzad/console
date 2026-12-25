#!/usr/bin/env bash
# CI-04: signs the files of a release. Writes <folder>/manifest.json ({"version", "contract", "files": {name: sha256}}) and
# <folder>/manifest.sig (DER ECDSA P-256 over SHA-256), with the private key in CONSOLE_SIGNING_KEY (a secret of the
# environment "production", only in the release run). The files are exactly those of .github/systems.json, the contract's
# number is the program's. A key the program does not know (Releases.cs) signs nothing.
# Usage: scripts/sign.sh <folder> <version> [<source with the public keys>]
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
folder="${1:?folder}"; version="${2:?version}"; source="${3:-$root/src/Console/Releases.cs}"
fail() { echo "$*" >&2; exit 1; }
[ -n "${CONSOLE_SIGNING_KEY:-}" ] || fail "No CONSOLE_SIGNING_KEY: a release is never unsigned."
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "Bad version: $version"
contract=$(sed -nE 's/^ *internal const int Contract = ([0-9]+);$/\1/p' "$root/src/Console/Tunnel.cs")
[[ "$contract" =~ ^[0-9]+$ ]] || fail "No contract number in src/Console/Tunnel.cs"

key=$(mktemp); trap 'rm -f "$key"' EXIT
(umask 077 && printf '%s\n' "$CONSOLE_SIGNING_KEY" > "$key")
public=$(openssl pkey -in "$key" -pubout 2> /dev/null) || fail "CONSOLE_SIGNING_KEY is not a private key"
known=$(tr -d ' \r\n' < "$source")
[[ "$known" == *"$(sed '/-----/d' <<< "$public" | tr -d '\n')"* ]] || fail "The program does not know this key: its users could not install the release."

names=$(jq -r '.[].file' "$root/.github/systems.json" | tr -d '\r' | sort)
have=$(cd "$folder" && find . -type f ! -name 'manifest.*' | sed 's|^\./||' | sort)
[ "$names" = "$have" ] || fail "The release has not exactly the files of .github/systems.json: $(tr '\n' ' ' <<< "$have")"
files='{}'
for name in $names; do
  files=$(jq -c --arg name "$name" --arg hash "$(sha256sum "$folder/$name" | cut -d' ' -f1)" '.[$name] = $hash' <<< "$files")
done
jq -cnj --arg version "$version" --argjson contract "$contract" --argjson files "$files" '{version: $version, contract: $contract, files: $files}' > "$folder/manifest.json"
openssl dgst -sha256 -sign "$key" -out "$folder/manifest.sig" "$folder/manifest.json"
echo "Signed $(wc -w <<< "$names") files of $version, contract $contract"
