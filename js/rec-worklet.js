// 在声音线程里收录音：页面再忙也不丢。攒够约 40 毫秒交一块
class Rec extends AudioWorkletProcessor {
  constructor() { super(); this.n = 0; this.b = new Float32Array(Math.round(sampleRate / 25 / 128) * 128); }
  process([input]) {
    const x = input[0];
    if (!x) return true;
    this.b.set(x, this.n); this.n += x.length;
    if (this.n >= this.b.length) { this.port.postMessage(this.b, [this.b.buffer]); this.b = new Float32Array(this.n); this.n = 0; }
    return true;
  }
}
registerProcessor('rec', Rec);
