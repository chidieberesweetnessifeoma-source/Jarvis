/** Averages samples down to 16 kHz and packs them as base64 16-bit PCM, which the Live API expects. */
export function encodePcm16(input: Float32Array, fromRate: number, toRate = 16000): string {
  const ratio = Math.max(1, fromRate / toRate);
  const out = new DataView(new ArrayBuffer(Math.floor(input.length / ratio) * 2));
  for (let i = 0; i < out.byteLength / 2; i++) {
    const start = Math.floor(i * ratio), end = Math.floor((i + 1) * ratio);
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    const v = Math.max(-1, Math.min(1, sum / (end - start)));
    out.setInt16(i * 2, v < 0 ? v * 0x8000 : v * 0x7fff, true);
  }
  let bin = '';
  for (const b of new Uint8Array(out.buffer)) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function decodePcm16(b64: string): Float32Array {
  const bin = atob(b64);
  const out = new Float32Array(bin.length >> 1);
  for (let i = 0; i < out.length; i++) {
    const v = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8);
    out[i] = (v >= 0x8000 ? v - 0x10000 : v) / 0x8000;
  }
  return out;
}
