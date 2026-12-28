/* The microphone for speech on this device (CON-547): the device's own rate becomes 16 kHz (each new sample is the mean of the
   time it stands for), in pieces of 40 ms. */
"use strict";
const RATE = 16000, PIECE = 640;
registerProcessor("speech-mic", class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.step = sampleRate / RATE;  // samples of the device in one of ours
    this.left = this.step; this.sum = 0; this.piece = new Float32Array(PIECE); this.n = 0;
  }
  process([[channel]]) {
    for (const v of channel ?? []) {
      let part = 1;
      while (part >= this.left) {
        part -= this.left;
        this.give((this.sum + v * this.left) / this.step);
        this.sum = 0; this.left = this.step;
      }
      this.sum += v * part; this.left -= part;
    }
    return true;
  }
  give(sample) {
    this.piece[this.n++] = sample;
    if (this.n < PIECE) return;
    this.port.postMessage(this.piece, [this.piece.buffer]);
    this.piece = new Float32Array(PIECE); this.n = 0;
  }
});
