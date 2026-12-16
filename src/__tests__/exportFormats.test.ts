import { describe, expect, it } from 'vitest';
import type { Block, DocumentData } from '../types/editor';
import {
  blocksToPlainText,
  blocksToRichHtml,
  buildAiContextExport,
  buildDocxBytes,
  buildSelfExportMarkdown,
  buildSelfExportPlainText,
  markdownToPlainText,
  stripInlineMarkdown,
} from '../utils/exportFormats';
import { getDefaultStyleProfile } from '../utils/styleProfile';

describe('exportFormats utilities', () => {
  const sampleBlocks: Block[] = [
    {
      id: 'b1',
      type: 'heading2',
      content: '背景と目的',
      status: 'synced',
      revision: 1,
      lastSyncedRevision: 1,
    },
    {
      id: 'b2',
      type: 'paragraph',
      content: '**重要**な論点と`CLI`ツールの[公式](https://example.com)参照 <tag>&"quote"。',
      status: 'synced',
      revision: 1,
      lastSyncedRevision: 1,
    },
    {
      id: 'b3',
      type: 'bullet',
      indent: 0,
      content: '箇条書き1',
      status: 'synced',
      revision: 1,
      lastSyncedRevision: 1,
    },
    {
      id: 'b4',
      type: 'bullet',
      indent: 1,
      content: '箇条書き2',
      status: 'synced',
      revision: 1,
      lastSyncedRevision: 1,
    },
    {
      id: 'b5',
      type: 'todo',
      checked: true,
      content: '完了タスク',
      status: 'synced',
      revision: 1,
      lastSyncedRevision: 1,
    },
  ];

  it('strips inline Markdown formatting for plain text', () => {
    expect(stripInlineMarkdown('**強調**と`コード`と[リンク](https://a.test)')).toBe(
      '強調とコードとリンク (https://a.test)'
    );
  });

  it('serializes blocks to clean plain text without Markdown symbols', () => {
    const txt = blocksToPlainText('テスト文書', sampleBlocks, true);
    expect(txt).toContain('テスト文書');
    expect(txt).toContain('■ 目次');
    expect(txt).toContain('■ 背景と目的');
    expect(txt).toContain('・箇条書き1\n  ・箇条書き2\n[完了] 完了タスク');
    expect(txt).not.toContain('**');
    expect(txt).not.toContain('##');
  });

  it('converts Markdown string to plain text cleanly', () => {
    const plain = markdownToPlainText(
      '# タイトル\n\n## セクション\n\n- **項目A**\n- 項目B\n\n本文です。'
    );
    expect(plain).toContain('タイトル');
    expect(plain).toContain('■ セクション');
    expect(plain).toContain('・項目A\n・項目B');
    expect(plain).not.toContain('**');
  });

  it('produces rich HTML for Google Docs clipboard paste', () => {
    const html = blocksToRichHtml('タイトル', sampleBlocks, false);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<h2');
    expect(html).toContain('<strong>重要</strong>');
  });

  it('generates a valid OOXML .docx ZIP archive with escaped XML', () => {
    const bytes = buildDocxBytes('Word & <テスト>', sampleBlocks, true);
    // ZIP local file header signature: PK\x03\x04
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);

    const decoded = new TextDecoder().decode(bytes);
    expect(decoded).toContain('[Content_Types].xml');
    expect(decoded).toContain('word/document.xml');
    expect(decoded).toContain('word/styles.xml');
    expect(decoded).toContain('Word &amp; &lt;テスト&gt;');
    expect(decoded).toContain('&lt;tag&gt;&amp;&quot;quote&quot;');
  });

  it('builds audience-specific exports for self and AI consumption', () => {
    const mockDoc: Pick<
      DocumentData,
      'title' | 'writingStyle' | 'editorMode' | 'updatedAt' | 'styleProfile' | 'analysis'
    > = {
      title: '研究ログ',
      writingStyle: 'report',
      editorMode: 'prose',
      updatedAt: '2026-12-15T10:00:00.000Z',
      styleProfile: getDefaultStyleProfile('report'),
      analysis: {
        summary: '背景と仮説を整理済み。',
        completenessScore: 60,
        missingElements: [
          {
            id: 'm1',
            category: 'evidence',
            title: '定量指標',
            description: '精度や速度のベースライン値を記載',
            suggestedInsertMarkdown: '- 指標: F1スコア',
          },
        ],
        suggestedToc: [],
        mode: 'demo',
        analyzedAt: '2026-12-15T10:00:00.000Z',
      },
    };

    const selfMd = buildSelfExportMarkdown(mockDoc, sampleBlocks, false);
    expect(selfMd).toContain('self-memo | report | 2026-12-15');
    expect(selfMd).toContain('## 背景と目的');

    const selfTxt = buildSelfExportPlainText(mockDoc, sampleBlocks, false);
    expect(selfTxt).toContain('[自分用メモ | 2026-12-15]');
    expect(selfTxt).toContain('■ 背景と目的');

    const aiCtx = buildAiContextExport(mockDoc, sampleBlocks, {
      includeAnalysis: true,
    });
    expect(aiCtx).toContain('<document title="研究ログ" purpose="report"');
    expect(aiCtx).toContain('<analysis_context>');
    expect(aiCtx).toContain('定量指標');
    expect(aiCtx).toContain('</document>');
  });

  it('exports table blocks cleanly to plain text, HTML, and .docx XML', () => {
    const tableBlocks: Block[] = [
      {
        id: 'tbl-1',
        type: 'table',
        content: '| 案 | 速度 | コスト |\n| --- | --- | --- |\n| 案A | 速い | 低 |',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
    ];

    const plain = blocksToPlainText('比較', tableBlocks, false);
    expect(plain).toContain('案 | 速度 | コスト');
    expect(plain).toContain('案A | 速い | 低');

    const html = blocksToRichHtml('比較', tableBlocks, false);
    expect(html).toContain('<table>');
    expect(html).toContain('<th>案</th>');

    const docx = buildDocxBytes('比較', tableBlocks, false);
    const decoded = new TextDecoder().decode(docx);
    expect(decoded).toContain('<w:tbl>');
    expect(decoded).toContain('案A');
  });
});
