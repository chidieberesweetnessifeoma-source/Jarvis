// Collects about 100 ms of microphone audio, then hands it to the page.
class Mic extends AudioWorkletProcessor {
  buffer = []; length = 0;
  process(inputs) {
    const channel = inputs[0]?.[0];
    if (channel) {
      this.buffer.push(channel.slice()); this.length += channel.length;
      if (this.length >= sampleRate / 10) {
        const all = new Float32Array(this.length); let at = 0;
        for (const b of this.buffer) { all.set(b, at); at += b.length; }
        this.port.postMessage(all, [all.buffer]); this.buffer = []; this.length = 0;
      }
    }
    return true;
  }
}
registerProcessor('mic', Mic);
