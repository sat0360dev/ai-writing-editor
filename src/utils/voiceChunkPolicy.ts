import type { RateLimitPreset } from '../types/editor';

export interface VoiceChunkConfig {
  minChunkSec: number;
  maxChunkSec: number;
  silenceFlushMs: number;
  maxTranscribeRpm: number;
  speechRmsThreshold: number;
}

/**
 * Returns safe real-time voice chunking & rate-limit settings for Gemini audio transcription
 * so continuous dictation stays well within RPM limits.
 */
export function getVoiceChunkConfig(
  preset: RateLimitPreset,
  customMaxRpm: number | null
): VoiceChunkConfig {
  let base: VoiceChunkConfig;
  switch (preset) {
    case 'realtime':
      base = {
        minChunkSec: 8,
        maxChunkSec: 18,
        silenceFlushMs: 1000,
        maxTranscribeRpm: 12,
        speechRmsThreshold: 0.015,
      };
      break;
    case 'balanced':
      base = {
        minChunkSec: 12,
        maxChunkSec: 22,
        silenceFlushMs: 1200,
        maxTranscribeRpm: 6,
        speechRmsThreshold: 0.015,
      };
      break;
    case 'free-safe':
    default:
      base = {
        minChunkSec: 15,
        maxChunkSec: 25,
        silenceFlushMs: 1200,
        maxTranscribeRpm: 4,
        speechRmsThreshold: 0.015,
      };
      break;
  }

  if (customMaxRpm && customMaxRpm > 0) {
    const clampedRpm = Math.min(base.maxTranscribeRpm, Math.max(1, Math.floor(customMaxRpm)));
    const minIntervalSec = Math.ceil(60 / clampedRpm);
    return {
      ...base,
      maxTranscribeRpm: clampedRpm,
      minChunkSec: Math.max(base.minChunkSec, minIntervalSec),
      maxChunkSec: Math.max(base.maxChunkSec, Math.max(base.minChunkSec, minIntervalSec) + 8),
    };
  }

  return base;
}

export type VoiceSegmentFlushDecision =
  | 'none'
  | 'silence_cut'
  | 'max_duration_cut'
  | 'discard_silent';

/**
 * Decides whether the currently recording audio segment should be flushed to Gemini,
 * discarded as silent (saving API quota), or kept recording.
 */
export function shouldFlushVoiceSegment(params: {
  elapsedMs: number;
  silenceMs: number;
  hasSpeech: boolean;
  minChunkMs: number;
  maxChunkMs: number;
  silenceFlushMs: number;
}): VoiceSegmentFlushDecision {
  const { elapsedMs, silenceMs, hasSpeech, minChunkMs, maxChunkMs, silenceFlushMs } =
    params;

  if (elapsedMs >= maxChunkMs) {
    return hasSpeech ? 'max_duration_cut' : 'discard_silent';
  }

  if (elapsedMs >= minChunkMs && silenceMs >= silenceFlushMs) {
    return hasSpeech ? 'silence_cut' : 'discard_silent';
  }

  return 'none';
}
