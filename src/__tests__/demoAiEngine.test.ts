import { describe, expect, it } from 'vitest';
import {
  applyStyleProfileToJapaneseText,
  applyToneToJapaneseText,
  demoAdviseDocument,
  demoAnalyzeDocument,
  demoBrainstormOutline,
  demoConvertMarkdown,
  demoMemoToProse,
  demoResearchExamples,
  demoRestructureDocument,
  demoSyncBlock,
  demoSyncBlocksBatch,
  normalizeWritingStyle,
} from '../services/demoAiEngine';
import { evaluateRestructureRetention } from '../utils/restructureGuard';

describe('demoAiEngine', () => {
  it('cleans Japanese rough notes and converts rough bullets', () => {
    const res = demoSyncBlock({
      documentTitle: '研究計画メモ',
      writingStyle: 'report',
      targetBlock: {
        id: 'b1',
        type: 'paragraph',
        content: '・えーと、ここはなんか自動で整理されるみたいな感じ',
      },
      contextBlocks: [],
    });

    expect(res.mode).toBe('demo');
    expect(res.changed).toBe(true);
    expect(res.suggestedType).toBe('bullet');
    expect(res.refinedText).not.toContain('えーと');
    expect(res.refinedText).not.toContain('なんか');
    expect(res.editReason.length).toBeGreaterThan(5);
  });

  it('splits 【見出し】 + body into heading2 and paragraph extraBlocks', () => {
    const res = demoSyncBlock({
      documentTitle: 'テスト',
      writingStyle: 'general',
      targetBlock: {
        id: 'b2',
        type: 'paragraph',
        content: '【背景】従来のツールでは思考が止まりやすい',
      },
      contextBlocks: [],
    });

    expect(res.changed).toBe(true);
    expect(res.suggestedType).toBe('heading2');
    expect(res.refinedText).toBe('背景');
    expect(res.extraBlocks).toHaveLength(1);
    expect(res.extraBlocks?.[0].type).toBe('paragraph');
  });

  it('analyzes missing elements and proposes structured TOC', () => {
    const analysis = demoAnalyzeDocument({
      documentTitle: 'AIエディタ構想',
      writingStyle: 'report',
      blocks: [
        {
          id: 'b1',
          type: 'paragraph',
          content: '殴り書きを自動で清書して作業を楽にしたい。',
        },
      ],
    });

    expect(analysis.mode).toBe('demo');
    expect(analysis.completenessScore).toBeGreaterThan(0);
    expect(analysis.categoryScores).toHaveLength(6);
    expect(
      analysis.categoryScores?.every(
        (c) => c.score >= 0 && c.score <= 100 && c.label.length > 0
      )
    ).toBe(true);
    expect(analysis.missingElements.length).toBeGreaterThan(0);
    expect(analysis.suggestedToc.length).toBeGreaterThan(0);
    expect(analysis.quickExamples?.length).toBeGreaterThan(0);
  });

  it('batches multiple rough blocks in a single call', () => {
    const batch = demoSyncBlocksBatch({
      documentTitle: 'バッチテスト',
      writingStyle: 'research_memo',
      targetBlocks: [
        { id: 'b1', type: 'paragraph', content: '・なんかテスト項目1' },
        { id: 'b2', type: 'paragraph', content: '・えーとテスト項目2' },
      ],
      contextBlocks: [],
    });

    expect(batch.mode).toBe('demo');
    expect(batch.results).toHaveLength(2);
    expect(batch.results[0].blockId).toBe('b1');
    expect(batch.results[0].suggestedType).toBe('bullet');
    expect(batch.results[1].blockId).toBe('b2');
    expect(batch.results[1].refinedText).not.toContain('えーと');
  });

  it('researches concrete examples and converts to Markdown with TOC', () => {
    const examples = demoResearchExamples({
      documentTitle: 'AI文章エディター',
      writingStyle: 'general',
      blocks: [
        { id: 'b1', type: 'heading2', content: '概要' },
        { id: 'b2', type: 'paragraph', content: 'Markdownで素早く書く。' },
      ],
    });
    expect(examples.examples.length).toBeGreaterThan(0);

    const md = demoConvertMarkdown({
      documentTitle: 'AI文章エディター',
      writingStyle: 'general',
      blocks: [
        { id: 'b1', type: 'heading2', content: '概要' },
        { id: 'b2', type: 'paragraph', content: 'Markdownで素早く書く。' },
      ],
      includeToc: true,
    });
    expect(md.markdown).toContain('# AI文章エディター');
    expect(md.markdown).toContain('## 目次');
    expect(md.markdown).toContain('## 概要');
  });

  it('restructures rough blocks into headings and clean phrasing', () => {
    const res = demoRestructureDocument({
      documentTitle: '構成見直しテスト',
      writingStyle: 'report',
      blocks: [
        { id: '1', type: 'paragraph', content: '・なんか最初はメモだけ書く' },
        { id: '2', type: 'paragraph', content: '・あとから自動で整理される' },
        { id: '3', type: 'paragraph', content: '・目次も作れるので共有しやすい' },
      ],
    });

    expect(res.mode).toBe('demo');
    expect(res.blocks.some((b) => b.type === 'heading2')).toBe(true);
    expect(res.blocks.some((b) => b.type === 'bullet')).toBe(true);
    expect(res.summaryOfChanges.length).toBeGreaterThan(5);
  });

  it('converts concise memo bullets into natural prose paragraphs per writing style', () => {
    const prose = demoMemoToProse({
      documentTitle: '研究メモ',
      writingStyle: 'report',
      blocks: [
        { id: 'h1', type: 'heading2', content: '背景と課題' },
        { id: 'b1', type: 'bullet', content: '議事録作成に毎週3時間かかる' },
        { id: 'b2', type: 'bullet', content: 'AI自動化で工数を半減する' },
      ],
    });

    expect(prose.mode).toBe('demo');
    expect(prose.blocks.some((b) => b.type === 'heading2')).toBe(true);
    expect(prose.blocks.some((b) => b.type === 'paragraph')).toBe(true);
    expect(prose.summaryOfChanges.length).toBeGreaterThan(3);
  });

  it('keeps list items compact without excessive blank lines in Markdown conversion', () => {
    const md = demoConvertMarkdown({
      documentTitle: 'メモ出力',
      writingStyle: 'research_memo',
      editorMode: 'memo',
      blocks: [
        { id: 'b1', type: 'bullet', content: '項目1' },
        { id: 'b2', type: 'bullet', content: '項目2' },
      ],
      includeToc: false,
    });
    expect(md.markdown).toContain('- 項目1\n- 項目2');
    expect(md.markdown).not.toContain('\n\n\n');
  });

  it('converts Japanese tone levels cleanly between polite, plain, formal, and casual', () => {
    const politeSrc = 'AIが構成を自動で整理します。これは有効な機能です。';
    const plain = applyToneToJapaneseText(politeSrc, 'plain');
    expect(plain).toContain('整理する。');
    expect(plain).toContain('機能である。');

    const backToPolite = applyToneToJapaneseText(plain, 'polite');
    expect(backToPolite).toContain('整理します。');
    expect(backToPolite).toContain('機能です。');

    const formal = applyToneToJapaneseText('導入効果を確認します。問題はありません。', 'formal');
    expect(formal).toContain('確認いたします。');
    expect(formal).toContain('ございません。');

    const casual = applyToneToJapaneseText(formal, 'casual');
    expect(casual).toContain('確認します。');
  });

  it('applies toneLevel in memoToProse and toneOnly restructureDocument', () => {
    const prosePlain = demoMemoToProse({
      documentTitle: '研究ノート',
      writingStyle: 'report',
      toneLevel: 'plain',
      blocks: [
        { id: 'h1', type: 'heading2', content: '手法' },
        { id: 'b1', type: 'bullet', content: '作業時間を半分に削減します' },
      ],
    });
    const para = prosePlain.blocks.find((b) => b.type === 'paragraph');
    expect(para?.content).toMatch(/(する|である)。$/);

    const toneConverted = demoRestructureDocument({
      documentTitle: '通知文',
      writingStyle: 'general',
      editorMode: 'prose',
      toneLevel: 'formal',
      toneOnly: true,
      blocks: [
        { id: 'h1', type: 'heading2', content: '概要' },
        { id: 'p1', type: 'paragraph', content: '新機能について確認します。' },
      ],
    });
    expect(toneConverted.blocks[0]).toEqual({
      type: 'heading2',
      content: '概要',
      indent: 0,
      checked: undefined,
    });
    expect(toneConverted.blocks[1].content).toContain('確認いたします');
    expect(toneConverted.summaryOfChanges).toContain('ビジネス敬語');
  });

  it('normalizes legacy writing styles and applies StyleProfile punctuation and endings', () => {
    expect(normalizeWritingStyle('academic')).toBe('report');
    expect(normalizeWritingStyle('memo')).toBe('research_memo');
    expect(normalizeWritingStyle('article')).toBe('general');

    const styled = applyStyleProfileToJapaneseText(
      'まず、`v1.2` のログを確認します。次に、精度は95.4%です。',
      {
        formality: 3,
        density: 2,
        logicVsEmpathy: 1,
        expertise: 4,
        assertiveness: 2,
        endingStyle: 'da_dearu',
        punctuation: 'comma_period_full',
      }
    );
    expect(styled).toContain('まず，`v1.2` のログを確認する．');
    expect(styled).toContain('次に，精度は95.4%である．');

    const taigen = applyStyleProfileToJapaneseText('処理時間を半分に削減します。', {
      formality: 2,
      density: 1,
      logicVsEmpathy: 1,
      expertise: 4,
      assertiveness: 3,
      endingStyle: 'taigen',
      punctuation: 'ten_maru',
    });
    expect(taigen).toBe('処理時間を半分に削減');
  });

  it('generates brainstorm starter outlines tailored to report and research_memo styles', () => {
    const reportOutline = demoBrainstormOutline({
      documentTitle: 'ゼミ論文',
      writingStyle: 'report',
      topic: '自然言語処理による自動要約の評価',
      goal: '中間発表プロポーザル',
    });
    expect(reportOutline.mode).toBe('demo');
    expect(reportOutline.brainstormAngles.length).toBeGreaterThanOrEqual(3);
    expect(reportOutline.sections.length).toBeGreaterThanOrEqual(3);
    expect(reportOutline.sections[0].guidingQuestions.length).toBeGreaterThan(0);
    expect(reportOutline.sections[0].starterBullets.length).toBeGreaterThan(0);

    const memoOutline = demoBrainstormOutline({
      documentTitle: '',
      writingStyle: 'research_memo',
      topic: '実験データの前処理',
    });
    expect(memoOutline.sections.some((s) => s.title.includes('仮説'))).toBe(true);

    const unstuckOutline = demoBrainstormOutline({
      documentTitle: '実験報告',
      writingStyle: 'report',
      brainstormMode: 'unstuck',
      topic: '考察の切り口が出ない',
      blocks: [
        { id: 'h1', type: 'heading2', content: '実験結果' },
        { id: 'p1', type: 'paragraph', content: '提案手法はベースラインを上回った。' },
      ],
    });
    expect(unstuckOutline.brainstormMode).toBe('unstuck');
    expect(unstuckOutline.themeSummary).toContain('2ブロック');
    expect(unstuckOutline.brainstormAngles.length).toBeGreaterThanOrEqual(3);
    expect(unstuckOutline.sections.length).toBeGreaterThanOrEqual(3);
  });

  it('provides reasoning-oriented advice in demoAdviseDocument', () => {
    const advice = demoAdviseDocument({
      documentTitle: '研究方針メモ',
      writingStyle: 'research_memo',
      goal: { preset: 'idea_brainstorm', customText: '方向性を決めたい' },
      referenceContexts: [
        {
          name: 'prev.md',
          fileType: 'md',
          role: 'before',
          content: '前章のメモ内容',
        },
      ],
      blocks: [
        { id: 'b1', type: 'bullet', content: 'A手法とB手法のどちらで評価すべきか迷っている' },
      ],
      concern: '評価指標の選び方に悩んでいる',
      useGoogleSearch: true,
      deepReasoning: true,
    });

    expect(advice.mode).toBe('demo');
    expect(advice.empathyAndDiagnosis).toContain('評価指標の選び方');
    expect(advice.items.length).toBeGreaterThanOrEqual(3);
    expect(advice.followUpQuestions.length).toBeGreaterThan(0);
    expect(advice.reasoningSummary).toBeTruthy();
  });

  it('adds hierarchical indents and converts comparison runs to tables during restructure', () => {
    const res = demoRestructureDocument({
      documentTitle: '設計比較メモ',
      writingStyle: 'tech',
      blocks: [
        { id: 'h1', type: 'heading2', content: '手法の検討' },
        { id: 'b1', type: 'bullet', content: '提案方式の採用' },
        { id: 'b2', type: 'bullet', content: '理由：レイテンシを半減できるため' },
        { id: 'h2', type: 'heading2', content: '比較一覧' },
        { id: 'c1', type: 'bullet', content: '案A：高速 / コスト低' },
        { id: 'c2', type: 'bullet', content: '案B：高精度 / コスト高' },
      ],
    });

    const reasonBullet = res.blocks.find((b) => b.content.includes('理由：'));
    expect(reasonBullet?.indent).toBe(1);

    const tableBlock = res.blocks.find((b) => b.type === 'table');
    expect(tableBlock).toBeDefined();
    expect(tableBlock?.content).toContain('| 項目 | 内容・特徴 | 補足・比較 |');
    expect(tableBlock?.content).toContain('| 案A | 高速 | コスト低 |');
  });

  it('preserves high character retention across lecture-note blocks during demoRestructureDocument', () => {
    const lectureBlocks = [
      { id: 'l1', type: 'heading2' as const, content: '第3回 機械学習基礎：過学習と正則化' },
      {
        id: 'l2',
        type: 'bullet' as const,
        content: '訓練データに対する誤差（訓練誤差）は小さいのに未知データへの汎化誤差が大きくなる現象を過学習という。',
      },
      {
        id: 'l3',
        type: 'bullet' as const,
        content: 'L2正則化（Ridge）は重みの二乗和にペナルティを与え、パラメータ全体を滑らかに抑える効果がある。',
      },
      {
        id: 'l4',
        type: 'bullet' as const,
        content: 'L1正則化（Lasso）は不要な特徴量の重みを厳密に0に近づけ、スパースなモデルを得られる。',
      },
      {
        id: 'l5',
        type: 'bullet' as const,
        content: '交差検証（k-fold CV）を使って正則化係数ラムダなどのハイパーパラメータを定量的に選定する。',
      },
    ];
    const res = demoRestructureDocument({
      documentTitle: '機械学習講義ノート',
      writingStyle: 'research_memo',
      editorMode: 'memo',
      blocks: lectureBlocks,
    });
    const retention = evaluateRestructureRetention(lectureBlocks, res.blocks);
    expect(retention.retentionRatio).toBeGreaterThanOrEqual(0.9);
    expect(retention.status).toBe('ok');
  });

  it('preserves manuallyEdited/aiLocked blocks and adds headings for newly added post-TOC blocks', () => {
    const res = demoRestructureDocument({
      documentTitle: '論文読解メモ',
      writingStyle: 'research_memo',
      editorMode: 'memo',
      blocks: [
        {
          id: 'h1',
          type: 'heading2',
          content: '1. 既存セクション',
          manuallyEdited: true,
        },
        {
          id: 'm1',
          type: 'bullet',
          content: 'ユーザーが手で表現を直した大切な行（そのまま残す）',
          manuallyEdited: true,
        },
        {
          id: 'h2',
          type: 'heading2',
          content: '2. 既存手法の整理',
        },
        {
          id: 'e1',
          type: 'bullet',
          content: '既存手法は計算コストが高い',
        },
        {
          id: 'n1',
          type: 'bullet',
          content: '実験結果：提案手法はベースライン比で精度が4.2%向上した',
          isNewUnstructured: true,
        },
        {
          id: 'n2',
          type: 'bullet',
          content: '補足：アブレーション実験でも有効性を確認',
          isNewUnstructured: true,
        },
      ],
    });

    const manualBlock = res.blocks.find((b) =>
      b.content.includes('ユーザーが手で表現を直した大切な行')
    );
    expect(manualBlock).toBeDefined();
    expect(manualBlock?.content).toBe(
      'ユーザーが手で表現を直した大切な行（そのまま残す）'
    );
    expect(manualBlock?.manuallyEdited).toBe(true);

    const newHeadingIdx = res.blocks.findIndex(
      (b) => b.type === 'heading2' && b.content.includes('実験結果に関する追記')
    );
    expect(newHeadingIdx).toBeGreaterThan(-1);
    const supplementIdx = res.blocks.findIndex((b) =>
      b.content.includes('補足：アブレーション実験')
    );
    expect(supplementIdx).toBeGreaterThan(newHeadingIdx);
    expect(res.blocks[supplementIdx]?.indent).toBe(1);
  });
});
