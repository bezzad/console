// CON-546, CON-547: a made-up recogniser with the exports of TinyASR's C API that the page uses, and tiny made-up model files.
// No real file is ever loaded in a test. Its first piece of sound gives the open word "سلام"; its end gives "سلام دنیا.".
// It loads only a model that starts with "T" and a voice detection that starts with "V" (so both were unpacked), and only "fa".
import { createHash } from "node:crypto";
import { gzipSync } from "node:zlib";

const uint = n => { const out = []; do { let b = n & 127; n >>>= 7; if (n) b |= 128; out.push(b); } while (n); return out; };
const int = n => { const out = []; for (;;) { const b = n & 127; n >>= 7; if ((n === 0 && !(b & 64)) || (n === -1 && b & 64)) return [...out, b]; out.push(b | 128); } };
const text = s => { const b = [...Buffer.from(s, "utf8")]; return [...uint(b.length), ...b]; };
const list = items => [...uint(items.length), ...items.flat()];
const section = (id, items) => { const body = list(items); return [id, ...uint(body.length), ...body]; };
const I32 = 0x7f, F64 = 0x7c, get = n => [0x20, n], i32 = n => [0x41, ...int(n)], load8 = [0x2d, 0, 0];
const readGlobal = n => [0x23, n], writeGlobal = n => [0x24, n], ADD = 0x6a, AND = 0x71, EQ = 0x46, SELECT = 0x1b;

const FIRST = 256, LATER = 1024, LAST = 1280, HEAP = 4096;
const events = {
  [FIRST]: [{ type: "partial", open: [{ text: "سلام", start: 0.1, end: 0.4 }], tail: [] }],
  [LATER]: [],
  [LAST]: [{ type: "commit", words: [{ text: "سلام", start: 0.1, end: 0.4 }, { text: "دنیا", start: 0.5, end: 0.8 }, { text: ".", start: 0.8, end: 0.8, join: true }] }, { type: "eou", at: 0.9, p: 0.9 }],
};
const types = [[[], F64], [[I32], I32], [[I32, I32], null], [Array(6).fill(I32), I32], [[], I32], [Array(7).fill(I32), I32], [[I32, I32, I32], I32], [[I32], null]];
const functions = [  // [name, type, code]
  ["tinyasr_alloc", 1, [...readGlobal(0), ...readGlobal(0), ...get(0), ADD, ...i32(15), ADD, ...i32(-16), AND, ...writeGlobal(0)]],
  ["tinyasr_dealloc", 2, []],
  ["tinyasr_load", 3, [...get(0), ...load8, ...i32(84), EQ, ...get(2), ...load8, ...i32(86), EQ, AND]],
  ["tinyasr_clock", 4, i32(0)],
  ["tinyasr_session_new", 5, [...i32(0), ...writeGlobal(1), ...get(1), ...load8, ...i32(102), EQ]],
  ["tinyasr_session_push", 6, [...i32(LATER), ...i32(FIRST), ...readGlobal(1), SELECT, ...i32(1), ...writeGlobal(1)]],
  ["tinyasr_session_finish", 1, i32(LAST)],
  ["tinyasr_session_free", 7, []],
];
export const wasm = Buffer.from([0, 97, 115, 109, 1, 0, 0, 0,
  ...section(1, types.map(([args, result]) => [0x60, ...list(args.map(a => [a])), ...(result ? [1, result] : [0])])),
  ...section(2, [[...text("env"), ...text("now"), 0, 0]]),
  ...section(3, functions.map(([, type]) => [type])),
  ...section(5, [[0, 64]]),
  ...section(6, [[I32, 1, ...i32(HEAP), 0x0b], [I32, 1, ...i32(0), 0x0b]]),
  ...section(7, [[...text("memory"), 2, 0], ...functions.map(([name], i) => [...text(name), 0, ...uint(i + 1)])]),
  ...section(10, functions.map(([, , code]) => { const body = [0, ...code, 0x0b]; return [...uint(body.length), ...body]; })),
  ...section(11, Object.entries(events).map(([at, e]) => [0, ...i32(Number(at)), 0x0b, ...text(JSON.stringify(e) + "\0")])),
]);
export const speechFiles = { plain: wasm, relaxed: wasm, vad: gzipSync("V".repeat(2000)), model: gzipSync("T".repeat(300_000)) };
export const speechState = { state: "ready", percent: 100, error: "", lang: "fa",
  files: Object.fromEntries(Object.entries(speechFiles).map(([id, file]) => [id, { v: createHash("sha256").update(file).digest("hex"), size: file.length }])) };
