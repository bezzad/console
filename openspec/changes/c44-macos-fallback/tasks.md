## 1. One failure does not stop a release

- [x] 1.1 Failing test: `tests/delivery/fallback_test.sh` (CI-10)
- [x] 1.2 `scripts/xcode.sh`, used by `scripts/build.sh`
- [x] 1.3 The fallback images in `pr-checks.yml`, chosen by `scripts/ci-scope.sh`
- [x] 1.4 The second upload in `release.yml`
- [ ] 1.5 Both macOS files built on `macos-15-intel` in GitHub Actions
