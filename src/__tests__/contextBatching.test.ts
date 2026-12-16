import { describe, expect, it } from 'vitest';
import {
  formatReferenceContextsForPrompt,
  selectContextAwareBatch,
  type BatchableBlock,
} from '../utils/contextBatching';

function makeBlocks(specs: Array<{ id: string; type: BatchableBlock['type']; indent?: number }>): BatchableBlock[] {
  return specs;
}

describe('contextBatching', () => {
  it('returns all pending blocks in one batch when count is within softLimit', () => {
    const all = Array.from({ length: 12 }, (_, i) => ({
      id: `b${i + 1}`,
      type: 'bullet' as const,
      indent: 0,
    }));
    const batch = selectContextAwareBatch(all, all, 18, 24);
    expect(batch).toHaveLength(12);
    expect(batch.map((b) => b.id)).toEqual(all.map((b) => b.id));
  });

  it('extends up to hardLimit to avoid splitting before a heading boundary', () => {
    // 20 bullets in section 1, then a heading2 at index 20, then 4 more bullets -> 25 total
    const all: BatchableBlock[] = [
      ...Array.from({ length: 20 }, (_, i) => ({
        id: `s1-${i + 1}`,
        type: 'bullet' as const,
        indent: 0,
      })),
      { id: 'h2-next', type: 'heading2', indent: 0 },
      ...Array.from({ length: 4 }, (_, i) => ({
        id: `s2-${i + 1}`,
        type: 'bullet' as const,
        indent: 0,
      })),
    ];

    const batch = selectContextAwareBatch(all, all, 18, 24);
    // Should finish all 20 items of section 1 and cut right before 'h2-next'
    expect(batch).toHaveLength(20);
    expect(batch[batch.length - 1].id).toBe('s1-20');
  });

  it('walks back to a heading boundary when no boundary exists between softLimit and hardLimit', () => {
    const all: BatchableBlock[] = makeBlocks([
      ...Array.from({ length: 14 }, (_, i) => ({
        id: `s1-${i + 1}`,
        type: 'bullet' as const,
        indent: 0,
      })),
      { id: 'h2-sec2', type: 'heading2', indent: 0 },
      ...Array.from({ length: 16 }, (_, i) => ({
        id: `s2-${i + 1}`,
        type: 'bullet' as const,
        indent: 0,
      })),
    ]);

    const batch = selectContextAwareBatch(all, all, 18, 24);
    expect(batch).toHaveLength(14);
    expect(batch[batch.length - 1].id).toBe('s1-14');
  });

  it('formats before, reference, and after contexts with truncation budget', () => {
    const formatted = formatReferenceContextsForPrompt([
      {
        name: 'chapter1.md',
        fileType: 'md',
        role: 'before',
        content: '前章の要約テキスト',
      },
      {
        name: 'paper.pdf',
        fileType: 'pdf',
        role: 'reference',
        content: '参考文献の抽出Markdown',
      },
      {
        name: 'chapter3.md',
        fileType: 'md',
        role: 'after',
        content: '次章の接続予定',
      },
    ]);

    expect(formatted).not.toBeNull();
    expect(formatted).toContain('前の文脈');
    expect(formatted).toContain('参考資料');
    expect(formatted).toContain('後の文脈');
    expect(formatted).toContain('chapter1.md');
    expect(formatted).toContain('paper.pdf');
    expect(formatted).toContain('chapter3.md');
  });
});
