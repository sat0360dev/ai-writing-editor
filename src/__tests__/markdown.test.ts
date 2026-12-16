import { describe, expect, it } from 'vitest';
import type { Block } from '../types/editor';
import {
  applyTocProposalsToBlocks,
  blocksToMarkdown,
  computeSimpleDiff,
  detectMarkdownShortcut,
  extractToc,
  getBlockSubtreeRange,
  getRelatedBlockIds,
  moveBlockSubtree,
  moveSectionByStep,
  normalizeMarkdownSpacing,
  parseMarkdownDocument,
  parseMarkdownSnippetToBlocks,
  parseMarkdownTable,
  formatMarkdownTable,
  renderInlineMarkdownHtml,
  suggestExampleInsertionTarget,
} from '../utils/markdown';

describe('markdown utilities', () => {
  it('detects half-width and full-width Notion-style Markdown shortcuts', () => {
    expect(detectMarkdownShortcut('# タイトル')).toEqual({
      type: 'heading1',
      strippedContent: 'タイトル',
    });
    expect(detectMarkdownShortcut('＃\u3000全角見出し')).toEqual({
      type: 'heading1',
      strippedContent: '全角見出し',
    });
    expect(detectMarkdownShortcut('＃＃ セクション')).toEqual({
      type: 'heading2',
      strippedContent: 'セクション',
    });
    expect(detectMarkdownShortcut('### 小見出し')).toEqual({
      type: 'heading3',
      strippedContent: '小見出し',
    });
    expect(detectMarkdownShortcut('・')).toEqual({
      type: 'bullet',
      strippedContent: '',
    });
    expect(detectMarkdownShortcut('・全角箇条書き')).toEqual({
      type: 'bullet',
      strippedContent: '全角箇条書き',
    });
    expect(detectMarkdownShortcut('- 箇条書き')).toEqual({
      type: 'bullet',
      strippedContent: '箇条書き',
    });
    expect(detectMarkdownShortcut('１．\u3000全角番号')).toEqual({
      type: 'numbered',
      strippedContent: '全角番号',
    });
    expect(detectMarkdownShortcut('＞ 全角引用')).toEqual({
      type: 'quote',
      strippedContent: '全角引用',
    });
    expect(detectMarkdownShortcut('［］ タスク')).toEqual({
      type: 'todo',
      strippedContent: 'タスク',
    });
    expect(detectMarkdownShortcut('ーーー')).toEqual({
      type: 'divider',
      strippedContent: '',
    });
    expect(detectMarkdownShortcut('普通の文章')).toBeNull();
  });

  it('extracts TOC and serializes indented lists cleanly', () => {
    const blocks: Block[] = [
      {
        id: '1',
        type: 'heading2',
        content: '背景と課題',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: '2',
        type: 'bullet',
        indent: 0,
        content: '親項目',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: '3',
        type: 'bullet',
        indent: 1,
        content: '子項目',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: '4',
        type: 'numbered',
        indent: 0,
        content: '手順A',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: '5',
        type: 'numbered',
        indent: 0,
        content: '手順B',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
    ];

    const toc = extractToc(blocks);
    expect(toc).toHaveLength(1);
    expect(toc[0]).toMatchObject({ level: 2, text: '背景と課題' });

    const md = blocksToMarkdown('テスト記事', blocks, true);
    expect(md).toContain('# テスト記事');
    expect(md).toContain('## 目次');
    expect(md).toContain('- [背景と課題](#背景と課題)');
    expect(md).toContain('- 親項目');
    expect(md).toContain('  - 子項目');
    expect(md).toContain('1. 手順A');
    expect(md).toContain('2. 手順B');
  });

  it('parses indented markdown snippets and full markdown files', () => {
    const parsed = parseMarkdownSnippetToBlocks(
      '## 補足\n> [!NOTE] 実例\n> 行1\n> 行2\n- 親\n  - 子'
    );
    expect(parsed[0]).toEqual({ type: 'heading2', content: '補足' });
    expect(parsed[1]).toEqual({ type: 'callout', content: '実例\n行1\n行2' });
    expect(parsed[2]).toEqual({ type: 'bullet', content: '親', indent: 0 });
    expect(parsed[3]).toEqual({ type: 'bullet', content: '子', indent: 1 });

    const doc = parseMarkdownDocument(
      '# 読み込んだタイトル\n\n## 目次\n\n- [背景](#背景)\n\n## 背景\n\n本文テスト',
      'fallback.md'
    );
    expect(doc.title).toBe('読み込んだタイトル');
    expect(doc.blocks.map((b) => b.content)).toEqual(['背景', '本文テスト']);
  });

  it('moves parent heading sections with all child blocks intact', () => {
    const makeBlock = (
      id: string,
      type: Block['type'],
      content: string
    ): Block => ({
      id,
      type,
      content,
      status: 'synced',
      revision: 1,
      lastSyncedRevision: 1,
    });

    const blocks = [
      makeBlock('h1', 'heading2', 'セクション1'),
      makeBlock('p1', 'paragraph', '内容1'),
      makeBlock('h2', 'heading2', 'セクション2'),
      makeBlock('p2', 'paragraph', '内容2'),
    ];

    expect(getBlockSubtreeRange(blocks, 'h1')).toEqual([0, 1]);

    const movedDown = moveSectionByStep(blocks, 'h1', 'down');
    expect(movedDown.map((b) => b.id)).toEqual(['h2', 'p2', 'h1', 'p1']);

    const movedUp = moveBlockSubtree(movedDown, 'h1', 'h2');
    expect(movedUp.map((b) => b.id)).toEqual(['h1', 'p1', 'h2', 'p2']);
  });

  it('suggests concrete example insertion targets and renders safe inline markdown', () => {
    const blocks: Block[] = [
      {
        id: 'h1',
        type: 'heading2',
        content: '導入メリット',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'p1',
        type: 'paragraph',
        content: '作業時間が短縮されます。',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
    ];

    const target = suggestExampleInsertionTarget(
      blocks,
      undefined,
      '導入メリットの具体例'
    );
    expect(target.afterBlockId).toBe('p1');
    expect(target.sectionLabel).toContain('導入メリット');

    const html = renderInlineMarkdownHtml('**太字**と`code`と<script>');
    expect(html).toContain('<strong');
    expect(html).toContain('<code');
    expect(html).toContain('&lt;script&gt;');
  });

  it('computes simple prefix/suffix diff segments', () => {
    const diff = computeSimpleDiff('なんか課題がある感じ', '課題が存在します');
    expect(diff.some((s) => s.kind === 'removed')).toBe(true);
    expect(diff.some((s) => s.kind === 'added')).toBe(true);
  });

  it('rebuilds TOC cleanly without duplicate or misordered headings', () => {
    const blocks: Block[] = [
      { id: 'h1', type: 'heading2', content: '古い見出し1', status: 'synced', revision: 1, lastSyncedRevision: 1 },
      { id: 'c1', type: 'bullet', content: '要点A', status: 'synced', revision: 1, lastSyncedRevision: 1 },
      { id: 'h2', type: 'heading2', content: '古い見出し2', status: 'synced', revision: 1, lastSyncedRevision: 1 },
      { id: 'c2', type: 'bullet', content: '要点B', status: 'synced', revision: 1, lastSyncedRevision: 1 },
    ];

    let seq = 0;
    const nextBlocks = applyTocProposalsToBlocks(
      blocks,
      [
        { level: 2, title: '1. 新しい背景', insertBeforeBlockId: 'h1' },
        { level: 2, title: '2. 新しい解決策', insertBeforeBlockId: 'c2' },
        { level: 3, title: '2-1. 補足見出し' },
      ],
      () => `new-${++seq}`
    );

    const headings = nextBlocks.filter(
      (b) => b.type === 'heading1' || b.type === 'heading2' || b.type === 'heading3'
    );
    expect(headings.map((h) => h.content)).toEqual([
      '1. 新しい背景',
      '2. 新しい解決策',
      '2-1. 補足見出し',
    ]);
    expect(nextBlocks.filter((b) => b.type === 'bullet').map((b) => b.id)).toEqual([
      'c1',
      'c2',
    ]);
    expect(nextBlocks.indexOf(headings[0])).toBeLessThan(
      nextBlocks.findIndex((b) => b.id === 'c1')
    );
    expect(nextBlocks.indexOf(headings[1])).toBeLessThan(
      nextBlocks.findIndex((b) => b.id === 'c2')
    );
  });

  it('selects related blocks (section subtree, sibling bullets) for Ctrl+Click', () => {
    const blocks: Block[] = [
      { id: 'h1', type: 'heading2', content: '概要', status: 'synced', revision: 1, lastSyncedRevision: 1 },
      { id: 'b1', type: 'bullet', content: '項目1', status: 'synced', revision: 1, lastSyncedRevision: 1 },
      { id: 'b2', type: 'bullet', content: '項目2', status: 'synced', revision: 1, lastSyncedRevision: 1 },
      { id: 'p1', type: 'paragraph', content: '本文段落', status: 'synced', revision: 1, lastSyncedRevision: 1 },
      { id: 'h2', type: 'heading2', content: '次章', status: 'synced', revision: 1, lastSyncedRevision: 1 },
    ];

    expect(getRelatedBlockIds(blocks, 'h1')).toEqual(['h1', 'b1', 'b2', 'p1']);
    expect(getRelatedBlockIds(blocks, 'b1')).toEqual(['b1', 'b2']);
    expect(getRelatedBlockIds(blocks, 'p1')).toEqual(['h1', 'b1', 'b2', 'p1']);
  });

  it('keeps sibling list items tight and collapses excess blank lines in Markdown', () => {
    const blocks: Block[] = [
      { id: 'h1', type: 'heading2', content: '手順', status: 'synced', revision: 1, lastSyncedRevision: 1 },
      { id: 'b1', type: 'bullet', content: '項目A', status: 'synced', revision: 1, lastSyncedRevision: 1 },
      { id: 'b2', type: 'bullet', content: '項目B', status: 'synced', revision: 1, lastSyncedRevision: 1 },
      { id: 'p1', type: 'paragraph', content: '補足段落', status: 'synced', revision: 1, lastSyncedRevision: 1 },
    ];

    const md = blocksToMarkdown('テスト', blocks, false);
    expect(md).toContain('- 項目A\n- 項目B');
    expect(md).not.toContain('- 項目A\n\n- 項目B');
    expect(normalizeMarkdownSpacing('見出し\n\n\n\n- A\n\n- B\n\n\n本文')).toBe(
      '見出し\n\n- A\n- B\n\n本文'
    );
  });

  it('parses and serializes Markdown table blocks cleanly', () => {
    const md = [
      '## 比較表',
      '| 手法 | 速度 | 精度 |',
      '| --- | --- | --- |',
      '| 案A | 高速 | 中 |',
      '| 案B | 普通 | 高 |',
    ].join('\n');

    const parsed = parseMarkdownSnippetToBlocks(md);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toEqual({ type: 'heading2', content: '比較表' });
    expect(parsed[1].type).toBe('table');

    const tbl = parseMarkdownTable(parsed[1].content);
    expect(tbl).toEqual({
      headers: ['手法', '速度', '精度'],
      rows: [
        ['案A', '高速', '中'],
        ['案B', '普通', '高'],
      ],
    });

    const formatted = formatMarkdownTable(tbl!.headers, tbl!.rows);
    const outMd = blocksToMarkdown(
      'テーブルテスト',
      [
        {
          id: 't1',
          type: 'table',
          content: formatted,
          status: 'synced',
          revision: 1,
          lastSyncedRevision: 1,
        },
      ],
      false
    );
    expect(outMd).toContain('| 手法 | 速度 | 精度 |');
    expect(outMd).toContain('| 案A | 高速 | 中 |');
  });
});
