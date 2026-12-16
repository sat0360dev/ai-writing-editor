import { arrayBufferToBase64 } from './pdfFallback';

const SUPPORTED_AUDIO_MIMES = new Set([
  'audio/wav',
  'audio/webm',
  'audio/mp4',
  'audio/m4a',
  'audio/ogg',
  'audio/mp3',
  'audio/mpeg',
  'audio/flac',
  'audio/aac',
  'audio/opus',
  'audio/l16',
]);

/**
 * Strips `;codecs=...` or extra parameters and maps to a Gemini-supported bare audio MIME type.
 */
export function normalizeAudioMimeType(rawMimeType?: string): string {
  const base = (rawMimeType ?? '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  if (!base) return 'audio/webm';
  if (base === 'audio/x-wav' || base === 'audio/wave') return 'audio/wav';
  if (base === 'audio/x-m4a') return 'audio/m4a';
  if (SUPPORTED_AUDIO_MIMES.has(base)) return base;
  return 'audio/webm';
}

/**
 * Linearly downsamples mono PCM float samples to targetRate (default 16kHz).
 */
export function downsampleToTargetRate(
  input: Float32Array,
  sourceRate: number,
  targetRate = 16000
): Float32Array {
  if (
    input.length === 0 ||
    !Number.isFinite(sourceRate) ||
    sourceRate <= 0 ||
    sourceRate <= targetRate
  ) {
    return input;
  }

  const ratio = sourceRate / targetRate;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const output = new Float32Array(outLength);

  for (let i = 0; i < outLength; i++) {
    const srcPos = i * ratio;
    const idx = Math.floor(srcPos);
    const frac = srcPos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    output[i] = s0 + (s1 - s0) * frac;
  }

  return output;
}

export function analyzePcmSamples(
  samples: Float32Array,
  sampleRate: number
): {
  durationSec: number;
  peakAbs: number;
  rms: number;
  isLikelyEmptyOrSilent: boolean;
} {
  const durationSec = sampleRate > 0 ? samples.length / sampleRate : 0;
  let peakAbs = 0;
  let sumSq = 0;

  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    const abs = v < 0 ? -v : v;
    if (abs > peakAbs) peakAbs = abs;
    sumSq += v * v;
  }

  const rms = samples.length > 0 ? Math.sqrt(sumSq / samples.length) : 0;
  const isLikelyEmptyOrSilent = durationSec < 0.3 || peakAbs < 0.005;

  return {
    durationSec,
    peakAbs,
    rms,
    isLikelyEmptyOrSilent,
  };
}

/**
 * Encodes mono [-1, 1] float PCM samples into a canonical 16-bit PCM RIFF/WAVE ArrayBuffer.
 */
export function encodeMonoPcm16Wav(
  samples: Float32Array,
  sampleRate: number
): ArrayBuffer {
  const safeRate = Math.max(8000, Math.round(sampleRate || 16000));
  const dataLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, safeRate, true);
  view.setUint32(28, safeRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(36, 'data');
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 =
      clamped < 0
        ? Math.round(clamped * 0x8000)
        : Math.round(clamped * 0x7fff);
    view.setInt16(offset, int16, true);
    offset += 2;
  }

  return buffer;
}

export interface PreparedAudioForGemini {
  base64Data?: string;
  mimeType?: string;
  durationSec?: number;
  skippedReason?: 'too_small' | 'silent' | 'corrupted';
}

/**
 * Validates and normalizes recorded browser audio blobs (typically WebM/Opus or MP4)
 * into clean 16kHz mono PCM16 WAV (`audio/wav`) before sending to Gemini,
 * catching empty, silent, or corrupted containers locally so no 400 errors or wasted RPM occur.
 */
export async function prepareAudioBlobForGemini(
  blob: Blob
): Promise<PreparedAudioForGemini> {
  if (!blob || blob.size < 512) {
    return { skippedReason: 'too_small' };
  }

  const rawBuffer = await blob.arrayBuffer();
  const AudioCtx =
    typeof window !== 'undefined'
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext
      : undefined;

  if (!AudioCtx) {
    return {
      base64Data: arrayBufferToBase64(rawBuffer),
      mimeType: normalizeAudioMimeType(blob.type),
    };
  }

  const ctx = new AudioCtx();
  try {
    let decoded: AudioBuffer;
    try {
      decoded = await ctx.decodeAudioData(rawBuffer.slice(0));
    } catch {
      return { skippedReason: 'corrupted' };
    }

    const numChannels = Math.max(1, decoded.numberOfChannels);
    const length = decoded.length;
    if (length === 0) {
      return { skippedReason: 'silent', durationSec: 0 };
    }

    const mono = new Float32Array(length);
    for (let ch = 0; ch < numChannels; ch++) {
      const chData = decoded.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        mono[i] += chData[i] / numChannels;
      }
    }

    const mono16k = downsampleToTargetRate(mono, decoded.sampleRate, 16000);
    const stats = analyzePcmSamples(mono16k, 16000);
    if (stats.isLikelyEmptyOrSilent) {
      return { skippedReason: 'silent', durationSec: stats.durationSec };
    }

    const wavBuffer = encodeMonoPcm16Wav(mono16k, 16000);
    return {
      base64Data: arrayBufferToBase64(wavBuffer),
      mimeType: 'audio/wav',
      durationSec: stats.durationSec,
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}
