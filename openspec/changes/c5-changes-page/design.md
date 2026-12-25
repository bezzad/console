The list is made at build time, so no person writes it and the page asks no other host.

`scripts/build.sh` pipes `deploy/version.sh <repo> HEAD --list` (one line for each version of this repository) to
`deploy/changelog.mjs`, which adds the fixed `docs/OLD-CHANGES.md` and writes `src/Console/obj/changelog.json`. The project
embeds that file as `web/changelog.json`. A build needs the whole history, so both workflows fetch it.
