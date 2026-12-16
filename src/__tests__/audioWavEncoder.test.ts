import { describe, expect, it } from 'vitest';
import {
  analyzePcmSamples,
  downsampleToTargetRate,
  encodeMonoPcm16Wav,
  normalizeAudioMimeType,
} from '../utils/audioWavEncoder';

describe('audioWavEncoder', () => {
  it('strips codec parameters and normalizes audio MIME types', () => {
    expect(normalizeAudioMimeType('audio/webm;codecs=opus')).toBe('audio/webm');
    expect(normalizeAudioMimeType('audio/ogg; codecs=opus')).toBe('audio/ogg');
    expect(normalizeAudioMimeType('AUDIO/WAV')).toBe('audio/wav');
    expect(normalizeAudioMimeType('audio/x-m4a')).toBe('audio/m4a');
    expect(normalizeAudioMimeType(undefined)).toBe('audio/webm');
    expect(normalizeAudioMimeType('')).toBe('audio/webm');
  });

  it('downsamples 48kHz audio cleanly to 16kHz mono', () => {
    const src = new Float32Array(48000);
    for (let i = 0; i < src.length; i++) {
      src[i] = Math.sin((2 * Math.PI * 440 * i) / 48000) * 0.5;
    }
    const dst = downsampleToTargetRate(src, 48000, 16000);
    expect(dst.length).toBe(16000);
    const stats = analyzePcmSamples(dst, 16000);
    expect(stats.durationSec).toBeCloseTo(1.0, 2);
    expect(stats.peakAbs).toBeGreaterThan(0.4);
    expect(stats.isLikelyEmptyOrSilent).toBe(false);
  });

  it('encodes canonical 16-bit mono PCM RIFF/WAVE header and payload', () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const wav = encodeMonoPcm16Wav(samples, 16000);
    expect(wav.byteLength).toBe(44 + samples.length * 2);

    const view = new DataView(wav);
    const readAscii = (offset: number, len: number) =>
      String.fromCharCode(
        ...Array.from({ length: len }, (_, i) => view.getUint8(offset + i))
      );

    expect(readAscii(0, 4)).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(36 + samples.length * 2);
    expect(readAscii(8, 4)).toBe('WAVE');
    expect(readAscii(12, 4)).toBe('fmt ');
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16000);
    expect(view.getUint16(34, true)).toBe(16);
    expect(readAscii(36, 4)).toBe('data');
    expect(view.getUint32(40, true)).toBe(samples.length * 2);
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBeGreaterThan(16000);
    expect(view.getInt16(48, true)).toBeLessThan(-16000);
  });

  it('flags silent or too-short PCM buffers', () => {
    const tooShort = new Float32Array(1600).fill(0.4); // 0.1s @ 16kHz
    expect(analyzePcmSamples(tooShort, 16000).isLikelyEmptyOrSilent).toBe(true);

    const silent = new Float32Array(16000).fill(0.0005); // 1.0s near zero
    expect(analyzePcmSamples(silent, 16000).isLikelyEmptyOrSilent).toBe(true);
  });
});
