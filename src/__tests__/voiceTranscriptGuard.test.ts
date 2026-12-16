import { describe, expect, it } from 'vitest';
import {
  isLikelyIncompleteJapaneseUtterance,
  isNearDuplicateTranscript,
  isRetryableAudioError,
  mergeContinuationText,
} from '../utils/voiceTranscriptGuard';

describe('voiceTranscriptGuard', () => {
  it('detects incomplete Japanese utterances and avoids false positives on completed ones', () => {
    // Incomplete utterances
    expect(isLikelyIncompleteJapaneseUtterance('今日の講義ではニューラルネットの仕組みについて')).toBe(true);
    expect(isLikelyIncompleteJapaneseUtterance('勾配消失問題が')).toBe(true);
    expect(isLikelyIncompleteJapaneseUtterance('モデルの学習率を下げることを')).toBe(true);
    expect(isLikelyIncompleteJapaneseUtterance('活性化関数にはReLUを使い、')).toBe(true);
    expect(isLikelyIncompleteJapaneseUtterance('たとえば「Transformerの注意機構')).toBe(true);
    expect(isLikelyIncompleteJapaneseUtterance('実験の結果、誤差が小さくなったので')).toBe(true);
    expect(isLikelyIncompleteJapaneseUtterance('次のスライドでは…')).toBe(true);

    // Complete utterances
    expect(isLikelyIncompleteJapaneseUtterance('今日の講義ではニューラルネットの仕組みを学んだ。')).toBe(false);
    expect(isLikelyIncompleteJapaneseUtterance('誤差逆伝播法は連鎖律を使う。')).toBe(false);
    expect(isLikelyIncompleteJapaneseUtterance('とても重要なポイント！')).toBe(false);
    expect(isLikelyIncompleteJapaneseUtterance('「注意機構」のまとめ')).toBe(false);
    expect(isLikelyIncompleteJapaneseUtterance('次のテーマへ進む')).toBe(false);
    expect(isLikelyIncompleteJapaneseUtterance('')).toBe(false);
  });

  it('stitches consecutive fragments seamlessly for Japanese and ASCII tokens', () => {
    expect(
      mergeContinuationText(
        '今日の講義ではTransformerの仕組みについて',
        '自己注意機構を中心に解説された。'
      )
    ).toBe('今日の講義ではTransformerの仕組みについて自己注意機構を中心に解説された。');

    expect(
      mergeContinuationText(
        'バッチ正規化を使うと…',
        '学習が安定する。'
      )
    ).toBe('バッチ正規化を使うと学習が安定する。');

    expect(
      mergeContinuationText('Gradient', 'descent')
    ).toBe('Gradient descent');
  });

  it('distinguishes retryable network/rate-limit errors from non-retryable auth/abort errors', () => {
    expect(isRetryableAudioError({ status: 429, message: 'Rate limited' })).toBe(true);
    expect(isRetryableAudioError({ status: 503, message: 'Service unavailable' })).toBe(true);
    expect(isRetryableAudioError({ status: 502, message: 'Bad Gateway' })).toBe(true);
    expect(isRetryableAudioError({ status: 504, message: 'Timeout' })).toBe(true);
    expect(isRetryableAudioError(new Error('Failed to fetch'))).toBe(true);
    expect(isRetryableAudioError(new Error('network error occurred'))).toBe(true);

    expect(isRetryableAudioError({ status: 401, message: 'Invalid API key' })).toBe(false);
    expect(isRetryableAudioError({ status: 403, message: 'Forbidden' })).toBe(false);
    const abortErr = new Error('The operation was aborted');
    abortErr.name = 'AbortError';
    expect(isRetryableAudioError(abortErr)).toBe(false);
  });

  it('detects near-duplicate raw/halting and formatted transcripts while keeping distinct phrases', () => {
    expect(
      isNearDuplicateTranscript(
        'えーと今日の講義では勾配降下法について説明します',
        '今日の講義では、勾配降下法について説明します。'
      )
    ).toBe(true);

    expect(
      isNearDuplicateTranscript(
        '実験の結果精度が向上した',
        '実験の結果、精度が向上した。'
      )
    ).toBe(true);

    expect(
      isNearDuplicateTranscript(
        '今日の講義では勾配降下法を学んだ。',
        '来週は誤差逆伝播法を扱う予定です。'
      )
    ).toBe(false);
  });
});
