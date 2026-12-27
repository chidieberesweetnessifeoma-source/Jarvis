import { expect, test } from 'vitest';
import { decodePcm16, encodePcm16 } from '../src/lib/audio';

test('audio is downsampled to 16 kHz and survives a round trip', () => {
  const out = decodePcm16(encodePcm16(new Float32Array(4800).fill(0.5), 48000));
  expect(out).toHaveLength(1600);
  expect(out[0]).toBeCloseTo(0.5, 3);
  expect(decodePcm16(encodePcm16(new Float32Array([-1, 1]), 16000))[0]).toBe(-1);
});
