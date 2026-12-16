import { describe, expect, it } from 'vitest';
import type { CommittedBlockInput } from '../types/editor';
import {
  evaluateRestructureRetention,
  splitBlocksForLosslessRestructure,
} from '../utils/restructureGuard';

describe('restructureGuard', () => {
  it('evaluates retention ratios and detects severe content loss and dropped code blocks', () => {
    const input: CommittedBlockInput[] = [
      {
        id: '1',
        type: 'heading2',
        content: 'アルゴリズムと計算量の解析',
      },
      {
        id: '2',
        type: 'bullet',
        content:
          'クイックソートは平均時間計算量 O(n log n) であり、最悪時間計算量は O(n^2) となるため、ピボット選択の工夫が重要である。',
      },
      {
        id: '3',
        type: 'bullet',
        content:
          'マージソートは安定ソートかつ最悪でも O(n log n) を保証するが、追加メモリ領域として O(n) の補助配列を必要とする。',
      },
      {
        id: '4',
        type: 'code',
        content: 'function quickSort(arr) { return arr; }',
      },
    ];

    const okReport = evaluateRestructureRetention(input, [
      {
        type: 'heading2',
        content: 'アルゴリズムと計算量の解析',
      },
      {
        type: 'bullet',
        content:
          'クイックソートは平均時間計算量 O(n log n) であり、最悪計算量 O(n^2) を避けるためにピボット選択の工夫が重要。',
      },
      {
        type: 'bullet',
        content:
          'マージソートは安定ソートで最悪でも O(n log n) を保証する一方、追加メモリ O(n) の補助配列が必要。',
      },
      {
        type: 'code',
        content: 'function quickSort(arr) { return arr; }',
      },
    ]);
    expect(okReport.status).toBe('ok');
    expect(okReport.retentionRatio).toBeGreaterThanOrEqual(0.8);
    expect(okReport.lostCodeBlocks).toBe(0);

    const lowReport = evaluateRestructureRetention(input, [
      {
        type: 'heading2',
        content: 'アルゴリズムと計算量の解析',
      },
      {
        type: 'bullet',
        content:
          'クイックソートは平均 O(n log n)、最悪 O(n^2) であり、マージソートは安定ソートだが補助配列として O(n) のメモリが必要となる。',
      },
    ]);
    expect(lowReport.status).toBe('severe_loss');
    expect(lowReport.lostCodeBlocks).toBe(1);
    expect(lowReport.retentionRatio).toBeLessThan(0.65);

    const codeDropOnly = evaluateRestructureRetention(input, [
      {
        type: 'heading2',
        content: 'アルゴリズムと計算量の解析（詳細メモ・補足説明付き）',
      },
      {
        type: 'bullet',
        content:
          'クイックソートは平均時間計算量 O(n log n) であり、最悪時間計算量は O(n^2) となるため、ピボット選択の工夫が非常に重要である。',
      },
      {
        type: 'bullet',
        content:
          'マージソートは安定ソートかつ最悪でも O(n log n) を保証するが、追加メモリ領域として O(n) の補助配列を常に必要とする。',
      },
    ]);
    expect(codeDropOnly.lostCodeBlocks).toBe(1);
    expect(codeDropOnly.status).toBe('low_retention');
  });

  it('splits long documents at heading boundaries without splitting indented children mid-tree', () => {
    const blocks: CommittedBlockInput[] = [
      { id: 'h1', type: 'heading2', content: '第1章', indent: 0 },
      { id: 'b1', type: 'bullet', content: '親項目1', indent: 0 },
      { id: 'b2', type: 'bullet', content: '子項目1-1', indent: 1 },
      { id: 'b3', type: 'bullet', content: '子項目1-2', indent: 1 },
      { id: 'h2', type: 'heading2', content: '第2章', indent: 0 },
      { id: 'b4', type: 'bullet', content: '親項目2', indent: 0 },
      { id: 'b5', type: 'bullet', content: '子項目2-1', indent: 1 },
      { id: 'h3', type: 'heading2', content: '第3章', indent: 0 },
      { id: 'b6', type: 'bullet', content: '親項目3', indent: 0 },
    ];

    const single = splitBlocksForLosslessRestructure(blocks, 35, 4200);
    expect(single).toHaveLength(1);
    expect(single[0]).toHaveLength(blocks.length);

    const split = splitBlocksForLosslessRestructure(blocks, 5, 4200);
    expect(split.length).toBeGreaterThanOrEqual(2);
    expect(split[0].some((b) => b.id === 'b3')).toBe(true);
    expect(split[1][0].id).toBe('h2');
    expect(split.flat().map((b) => b.id)).toEqual(blocks.map((b) => b.id));
  });
});
