import { describe, expect, it } from 'vitest';
import {
  extractSearchQueriesFromSteps,
  extractTextFromInteraction,
  extractThoughtSummaryFromSteps,
  formatGeminiError,
  getFallbackModelsFor429,
  getFallbackModelsFor503,
} from '../services/geminiService';

describe('geminiService helpers', () => {
  it('formats 401/403 API key errors into clear Japanese messages', () => {
    const res = formatGeminiError(new Error('403 API_KEY_INVALID: API key not valid'));
    expect(res.statusCode).toBe(401);
    expect(res.message).toContain('APIキー');
  });

  it('formats 404 model unavailable errors', () => {
    const res = formatGeminiError(
      new Error('404 models/gemini-4-hydrogen is not found'),
      'gemini-4-hydrogen'
    );
    expect(res.statusCode).toBe(404);
    expect(res.message).toContain('gemini-4-hydrogen');
  });

  it('formats 429 rate limit / quota errors and parses retryAfterSec', () => {
    const res = formatGeminiError(
      new Error('429 RESOURCE_EXHAUSTED: Quota exceeded. Please retry in 34.2s.')
    );
    expect(res.statusCode).toBe(429);
    expect(res.retryAfterSec).toBe(35);
    expect(res.message).toContain('上限');
  });

  it('formats 503 high-demand errors with short retryAfterSec', () => {
    const res = formatGeminiError(
      new Error(
        '503 gemini-3.5-flash-lite is currently experiencing high demand, spikes in demand are usually temporary. Please try again later.'
      ),
      'gemini-3.5-flash-lite'
    );
    expect(res.statusCode).toBe(503);
    expect(res.retryAfterSec).toBe(12);
    expect(res.message).toContain('混雑');
  });

  it('returns fallback model chain for 503 high-demand errors', () => {
    expect(getFallbackModelsFor503('gemini-3.5-flash-lite')).toEqual([
      'gemini-3.1-flash-lite',
      'gemini-4-hydrogen',
    ]);
  });

  it('formats timeout errors', () => {
    const res = formatGeminiError(new Error('Request timed out after 25000ms'));
    expect(res.statusCode).toBe(504);
    expect(res.message).toContain('タイムアウト');
  });

  it('extracts text from output_text or falls back to model_output steps', () => {
    expect(extractTextFromInteraction({ output_text: ' {"ok": true} ' })).toBe(
      '{"ok": true}'
    );

    const fromSteps = extractTextFromInteraction({
      output_text: null,
      steps: [
        { type: 'thought', content: [{ type: 'text', text: 'internal' }] },
        { type: 'model_output', content: [{ type: 'text', text: '{"changed":false}' }] },
      ],
    });
    expect(fromSteps).toBe('{"changed":false}');
  });

  it('extracts thought summaries and google search queries from interaction steps', () => {
    const steps = [
      {
        type: 'thought',
        summary: [{ type: 'text', text: '論点の優先順位を比較検討した。' }],
      },
      {
        type: 'google_search_call',
        id: 'gs-1',
        arguments: { queries: ['AI ライティング 思考整理 研究', '音声入力 メモ エディタ'] },
      },
    ];

    expect(extractThoughtSummaryFromSteps(steps)).toBe('論点の優先順位を比較検討した。');
    expect(extractSearchQueriesFromSteps(steps)).toEqual([
      'AI ライティング 思考整理 研究',
      '音声入力 メモ エディタ',
    ]);
  });

  it('provides 429 fallback chains and specific grounding / zero-quota hints', () => {
    expect(getFallbackModelsFor429('gemini-4-carbon')).toEqual([
      'gemini-4-neon',
      'gemini-4-hydrogen',
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
    ]);
    expect(getFallbackModelsFor429('gemini-4-hydrogen')).toEqual([
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
    ]);

    const grounding429 = formatGeminiError(
      new Error('429 RESOURCE_EXHAUSTED: Google Search grounding quota exceeded'),
      'gemini-4-hydrogen'
    );
    expect(grounding429.statusCode).toBe(429);
    expect(grounding429.message).toContain('上限');
    expect(grounding429.message).toContain('Google検索連携');

    const zeroLimit429 = formatGeminiError(
      new Error('429 RESOURCE_EXHAUSTED: Quota exceeded for metric limit: 0'),
      'gemini-4-carbon'
    );
    expect(zeroLimit429.statusCode).toBe(429);
    expect(zeroLimit429.message).toContain('利用枠が0');
  });
});
