import { describe, expect, it } from 'vitest';
import {
  captureDocumentSnapshot,
  pushHistoryEntry,
  restoreDocumentSnapshot,
  type DocHistoryStack,
} from '../hooks/useDocuments';
import type { DocumentData } from '../types/editor';
import { getDefaultStyleProfile } from '../utils/styleProfile';

describe('document undo/redo history helpers', () => {
  const makeDoc = (content: string, syncing = false): DocumentData => ({
    id: 'doc-1',
    title: 'テスト',
    icon: '📝',
    updatedAt: '2026-12-15T00:00:00.000Z',
    writingStyle: 'research_memo',
    editorMode: 'memo',
    toneLevel: 'plain',
    styleProfile: getDefaultStyleProfile('research_memo'),
    blocks: [
      {
        id: 'b1',
        type: 'bullet',
        content,
        status: syncing ? 'syncing' : 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
    ],
    proseBlocks: [],
    analysis: null,
    examples: [],
    editLogs: [],
  });

  it('captures and restores document snapshots while normalizing syncing status', () => {
    const docBefore = makeDoc('元の内容', true);
    const snap = captureDocumentSnapshot(docBefore);

    const docAfter = makeDoc('編集後の内容', false);
    const restored = restoreDocumentSnapshot(docAfter, snap);

    expect(restored.blocks[0].content).toBe('元の内容');
    expect(restored.blocks[0].status).toBe('committed');
  });

  it('pushes snapshots onto past stack, clears future, and enforces max capacity', () => {
    let stack: DocHistoryStack | undefined;
    for (let i = 1; i <= 5; i++) {
      stack = pushHistoryEntry(stack, captureDocumentSnapshot(makeDoc(`v${i}`)), 3);
    }

    expect(stack?.past).toHaveLength(3);
    expect(stack?.past.map((s) => s.blocks[0].content)).toEqual(['v3', 'v4', 'v5']);
    expect(stack?.future).toEqual([]);
  });
});
