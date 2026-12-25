## Why

The console was a part of the program `dalan`. It is a project of its own now: anybody can run it without Dalan, and it gets its
own releases.

## What Changes

- The code of the console moves here with its history (`git filter-repo`), from Dalan 2.224.0.
- The program updates itself from the releases of this repository, signed with a key of its own; a spare key is known too.
- Checks, releases and the test of a real update run by themselves (new spec `delivery`).
- The names in the specs follow the program: `console …` in place of `dalan console …`. `dalan console setup` stays Dalan's.

## Impact

- Specs: `console` (changed), `delivery` (new). The data, the settings, the contract and the page stay; only the row "Source" in
  Settings names this repository.
