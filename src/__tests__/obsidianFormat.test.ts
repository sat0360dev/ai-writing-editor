import { describe, expect, it } from 'vitest';
import type { DocumentData } from '../types/editor';
import {
  documentToObsidianMarkdown,
  parseObsidianMarkdown,
  sanitizeVaultFilename,
} from '../utils/obsidianFormat';
import { getDefaultStyleProfile } from '../utils/styleProfile';

function makeSampleDoc(overrides?: Partial<DocumentData>): DocumentData {
  return {
    id: 'doc_lecture_01',
    title: '第4回 強化学習：Q学習と方策勾配',
    icon: '📘',
    updatedAt: '2026-12-16T08:00:00.000Z',
    writingStyle: 'research_memo',
    editorMode: 'memo',
    toneLevel: 'plain',
    styleProfile: getDefaultStyleProfile('research_memo'),
    goal: { preset: 'reading_note', customText: '' },
    referenceContexts: [
      {
        id: 'ctx_1',
        name: 'paper_sutton.pdf',
        fileType: 'pdf',
        role: 'reference',
        content: 'Sutton & Barto textbook chapter 6',
        sizeBytes: 1200,
        enabled: true,
        addedAt: '2026-12-16T07:50:00.000Z',
      },
    ],
    blocks: [
      {
        id: 'b1',
        type: 'heading2',
        content: 'TD誤差の定義',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'b2',
        type: 'bullet',
        indent: 0,
        content: '即時報酬と次状態価値の差分から更新する',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'b3',
        type: 'bullet',
        indent: 1,
        content: '割引率ガンマは将来報酬の重みを表す',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
    ],
    proseBlocks: [],
    analysis: null,
    examples: [],
    editLogs: [],
    ...overrides,
  };
}

describe('obsidianFormat', () => {
  it('sanitizes document titles into OS-safe .md filenames with fallback IDs', () => {
    expect(sanitizeVaultFilename('第1回: 機械学習 / 基礎*メモ?', 'doc_123456')).toBe(
      '第1回 機械学習 基礎 メモ.md'
    );
    expect(sanitizeVaultFilename('すでに拡張子あり.md')).toBe(
      'すでに拡張子あり.md'
    );
    expect(sanitizeVaultFilename('   ', 'doc_99887766')).toBe(
      'untitled-99887766.md'
    );
  });

  it('serializes DocumentData to Obsidian Markdown with YAML frontmatter and round-trips via parseObsidianMarkdown', () => {
    const doc = makeSampleDoc();
    const exported = documentToObsidianMarkdown(doc);

    expect(exported.startsWith('---\n')).toBe(true);
    expect(exported).toContain('id: "doc_lecture_01"');
    expect(exported).toContain('title: "第4回 強化学習：Q学習と方策勾配"');
    expect(exported).toContain('writing_style: research_memo');
    expect(exported).toContain('goal: reading_note');
    expect(exported).toContain('  - "paper_sutton.pdf"');
    expect(exported).toContain('## TD誤差の定義');
    expect(exported).toContain('  - 割引率ガンマは将来報酬の重みを表す');

    const parsed = parseObsidianMarkdown(
      exported,
      '第4回 強化学習：Q学習と方策勾配.md'
    );
    expect(parsed.frontmatter.id).toBe('doc_lecture_01');
    expect(parsed.frontmatter.title).toBe('第4回 強化学習：Q学習と方策勾配');
    expect(parsed.frontmatter.writingStyle).toBe('research_memo');
    expect(parsed.frontmatter.goalPreset).toBe('reading_note');
    expect(parsed.bodyMarkdown).toContain('## TD誤差の定義');
    expect(parsed.bodyMarkdown).not.toContain('writing_style:');
  });
});
