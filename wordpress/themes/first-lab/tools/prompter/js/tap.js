// 소리 줄기에서 알갱이를 모아 화면 쪽으로 보냄 (소리 전용 일꾼)
const SIZE = 2048;
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.kept = new Float32Array(SIZE); this.count = 0; }

  process([input]) {
    const wave = input[0];
    if (!wave) return true;
    this.kept.set(wave, this.count);
    this.count += wave.length;
    if (this.count >= SIZE) { this.port.postMessage(this.kept); this.kept = new Float32Array(SIZE); this.count = 0; }
    return true;
  }
}
registerProcessor('fl-tap', Tap);
