## Source

- `dkaraush/tinyasr`, commit `39021c5372df3d311c9968583c60331e03ab097b`, GPL-3.0; Silero VAD is MIT. The four files are read from
  `raw.githubusercontent.com` at that commit: `web/tinyasr.wasm`, `web/tinyasr-relaxed.wasm`, `models/fa.tzf.gz`,
  `models/silero_vad.onnx.gz`. Address, size and SHA-256 of each are in one list, `Speech.Pack`: another model is a change there only.
- The page's worker, microphone and text code are our own, written from the C API (`include/tinyasr.h`).

## Decisions

- **The page asks, the console chooses.** The page can say "get the files" and name one of four fixed words. No address, path or
  hash comes from a request.
- **SHA-256 checks.** Check the download before naming it, each file served, and the browser copy before use.
- **One thread.** The threaded build needs cross-origin isolation of the whole page. The relaxed build only where the browser has it.
- **CSP of the worker only.** A worker loaded from an address has the policy of its own answer. So only `speech-worker.js` gets
  `default-src 'none'; script-src 'wasm-unsafe-eval'; connect-src 'self'`: it can compile, and it can reach nothing but the console.
  A browser test holds this in Chromium and WebKit with the real policies of `Http.cs`.
- **Live and final text.** The recogniser gives words with their times: final ones and open ones. The page writes final + open words
  between what was before and what the person typed after. A change inside the heard words makes them the person's own.
- **Memory.** The model is unpacked straight into the memory of the WebAssembly. The worker ends when the page is hidden.
- **Persian only.** With another dictation language, ask for Persian. Only turning the switch off allows the browser's service.

## Risks

- A phone may be too slow or end the page for its memory. It is a test, and the switch turns it off.
- No real phone, no iPhone and no real model are in CI.
