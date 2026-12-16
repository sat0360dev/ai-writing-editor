import { describe, expect, it } from 'vitest';
import {
  getVoiceChunkConfig,
  shouldFlushVoiceSegment,
} from '../utils/voiceChunkPolicy';

describe('voiceChunkPolicy', () => {
  it('enforces safe RPM bounds per preset and clamps customMaxRpm overrides', () => {
    const freeSafe = getVoiceChunkConfig('free-safe', null);
    expect(freeSafe.maxTranscribeRpm).toBe(4);
    expect(freeSafe.minChunkSec).toBe(15);
    expect(freeSafe.maxChunkSec).toBe(25);

    const balanced = getVoiceChunkConfig('balanced', null);
    expect(balanced.maxTranscribeRpm).toBe(6);

    const customTight = getVoiceChunkConfig('realtime', 2);
    expect(customTight.maxTranscribeRpm).toBe(2);
    expect(customTight.minChunkSec).toBeGreaterThanOrEqual(30);
    expect(customTight.maxChunkSec).toBeGreaterThan(customTight.minChunkSec);
  });

  it('decides segment flushing for silence pause, max duration, and silent discard', () => {
    const base = {
      minChunkMs: 15_000,
      maxChunkMs: 25_000,
      silenceFlushMs: 1200,
    };

    // Before minChunkMs: keep recording even during a brief pause
    expect(
      shouldFlushVoiceSegment({
        ...base,
        elapsedMs: 8_000,
        silenceMs: 2_000,
        hasSpeech: true,
      })
    ).toBe('none');

    // Past minChunkMs + natural silence pause with speech -> flush
    expect(
      shouldFlushVoiceSegment({
        ...base,
        elapsedMs: 16_000,
        silenceMs: 1_400,
        hasSpeech: true,
      })
    ).toBe('silence_cut');

    // Past minChunkMs + silence without speech -> discard without wasting API quota
    expect(
      shouldFlushVoiceSegment({
        ...base,
        elapsedMs: 16_000,
        silenceMs: 1_500,
        hasSpeech: false,
      })
    ).toBe('discard_silent');

    // Reached maxChunkMs with continuous speech -> force flush
    expect(
      shouldFlushVoiceSegment({
        ...base,
        elapsedMs: 25_500,
        silenceMs: 100,
        hasSpeech: true,
      })
    ).toBe('max_duration_cut');
  });
});
