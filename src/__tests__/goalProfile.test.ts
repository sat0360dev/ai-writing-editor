import { describe, expect, it } from 'vitest';
import { demoAnalyzeDocument } from '../services/demoAiEngine';
import {
  formatGoalForPrompt,
  resolveGoalExemptCategories,
} from '../utils/goalProfile';
import { extractPdfTextFallback } from '../utils/pdfFallback';

describe('goalProfile and flexible document analysis', () => {
  it('exempts evidence/counterargument/conclusion for idea_brainstorm preset', () => {
    const exempt = resolveGoalExemptCategories(
      { preset: 'idea_brainstorm', customText: '' },
      'research_memo'
    );
    expect(exempt.has('evidence')).toBe(true);
    expect(exempt.has('counterargument')).toBe(true);
    expect(exempt.has('conclusion')).toBe(true);
    expect(exempt.has('context')).toBe(false);
  });

  it('parses custom goal instructions like 数字は不要 / 根拠はいらない dynamically', () => {
    const exempt = resolveGoalExemptCategories(
      {
        preset: 'auto',
        customText: 'アイデア出しのラフメモなので数字は不要、反論も書かなくてよい',
      },
      'general'
    );
    expect(exempt.has('evidence')).toBe(true);
    expect(exempt.has('counterargument')).toBe(true);

    const promptGuide = formatGoalForPrompt(
      {
        preset: 'auto',
        customText: '数字不要のアイデア整理',
      },
      'general'
    );
    expect(promptGuide).toContain('数字不要のアイデア整理');
    expect(promptGuide).toContain('evidence');
  });

  it('marks exempt categories as notRequired and excludes them from missingElements in demoAnalyzeDocument', () => {
    const res = demoAnalyzeDocument({
      documentTitle: '新しい読書体験のアイデアメモ',
      writingStyle: 'research_memo',
      editorMode: 'memo',
      goal: {
        preset: 'idea_brainstorm',
        customText: 'まずは自由にアイデアを広げたい。数値や根拠は不要。',
      },
      blocks: [
        { id: 'h1', type: 'heading2', content: '背景と着眼点' },
        {
          id: 'b1',
          type: 'bullet',
          content: 'たとえば音声で思考を吐き出してそのまま構成できると良さそう',
        },
        { id: 'h2', type: 'heading2', content: '次に試したい方向性' },
      ],
    });

    const evidenceScore = res.categoryScores?.find((c) => c.category === 'evidence');
    expect(evidenceScore?.notRequired).toBe(true);
    expect(res.missingElements.some((m) => m.category === 'evidence')).toBe(false);
    expect(res.missingElements.some((m) => m.category === 'counterargument')).toBe(
      false
    );
    expect(res.evaluatedCriteriaNote).toContain('根拠・数値');
    expect(res.completenessScore).toBeGreaterThanOrEqual(70);
  });

  it('extracts plain PDF literal text operators cleanly in fallback mode', () => {
    const samplePdf =
      '%PDF-1.4\n1 0 obj << /Length 44 >> stream\nBT (Research Overview 2026) Tj [(Method) -20 (Summary)] TJ ET\nendstream\nendobj';
    const bytes = new TextEncoder().encode(samplePdf);
    const extracted = extractPdfTextFallback(bytes.buffer);
    expect(extracted.text).toContain('Research Overview 2026');
    expect(extracted.text).toContain('MethodSummary');
    expect(extracted.isLikelyCompressed).toBe(false);
  });
});
