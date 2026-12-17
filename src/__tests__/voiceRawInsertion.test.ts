import { describe, expect, it } from 'vitest';
import { applyVoiceTranscriptToBlocks } from '../hooks/useDocuments';
import type { Block } from '../types/editor';

describe('applyVoiceTranscriptToBlocks', () => {
  it('appends voice as plain paragraph with voiceRawPending when no cursor is specified in memo mode', () => {
    const blocks: Block[] = [
      {
        id: 'b-bullet',
        type: 'bullet',
        indent: 2,
        content: '既存の箇条書きメモ。',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
    ];

    const res = applyVoiceTranscriptToBlocks(
      blocks,
      '新しい講義のポイントをそのまま録音しました。',
      'memo',
      { activeBlockId: null, createNewBlock: true }
    );

    expect(res.blocks).toHaveLength(2);
    expect(res.blocks[1].type).toBe('paragraph');
    expect(res.blocks[1].indent).toBe(0);
    expect(res.blocks[1].voiceRawPending).toBe(true);
    expect(res.blocks[1].content).toBe('新しい講義のポイントをそのまま録音しました。');
    expect(res.targetBlockId).toBe(res.blocks[1].id);
  });

  it('converts an initial empty bullet block to plain paragraph with voiceRawPending when no cursor is specified', () => {
    const blocks: Block[] = [
      {
        id: 'b-empty',
        type: 'bullet',
        indent: 0,
        content: '',
        status: 'editing',
        revision: 0,
        lastSyncedRevision: 0,
      },
    ];

    const res = applyVoiceTranscriptToBlocks(
      blocks,
      '最初の音声メモです。',
      'memo',
      { activeBlockId: null }
    );

    expect(res.blocks).toHaveLength(1);
    expect(res.blocks[0].id).toBe('b-empty');
    expect(res.blocks[0].type).toBe('paragraph');
    expect(res.blocks[0].indent).toBe(0);
    expect(res.blocks[0].voiceRawPending).toBe(true);
  });

  it('appends a new plain paragraph instead of mutating a heading when createNewBlock is false without cursor', () => {
    const blocks: Block[] = [
      {
        id: 'h-1',
        type: 'heading2',
        content: 'セクション1',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
    ];

    const first = applyVoiceTranscriptToBlocks(blocks, '1文目の発話。', 'memo', {
      activeBlockId: null,
      createNewBlock: false,
    });
    expect(first.blocks).toHaveLength(2);
    expect(first.blocks[0].type).toBe('heading2');
    expect(first.blocks[1].type).toBe('paragraph');
    expect(first.blocks[1].voiceRawPending).toBe(true);

    const second = applyVoiceTranscriptToBlocks(first.blocks, '2文目の続き。', 'memo', {
      activeBlockId: null,
      createNewBlock: false,
    });
    expect(second.blocks).toHaveLength(2);
    expect(second.blocks[1].content).toContain('1文目の発話。');
    expect(second.blocks[1].content).toContain('2文目の続き。');
    expect(second.blocks[1].voiceRawPending).toBe(true);
  });

  it('inherits target block type and indent when cursor activeBlockId is explicitly placed', () => {
    const blocks: Block[] = [
      {
        id: 'b-cursor',
        type: 'bullet',
        indent: 1,
        content: '親項目。',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'b-after',
        type: 'paragraph',
        indent: 0,
        content: '末尾の段落。',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
    ];

    const res = applyVoiceTranscriptToBlocks(
      blocks,
      'カーソル位置に追加入力する項目です。',
      'memo',
      { activeBlockId: 'b-cursor', createNewBlock: true }
    );

    expect(res.blocks).toHaveLength(3);
    expect(res.blocks[1].type).toBe('bullet');
    expect(res.blocks[1].indent).toBe(1);
    expect(res.blocks[1].voiceRawPending).toBe(false);
    expect(res.blocks[2].id).toBe('b-after');
  });

  it('preserves plain paragraph and voiceRawPending on near-duplicate and incomplete utterance merges without cursor', () => {
    const initial = applyVoiceTranscriptToBlocks([], '本日は音声認識について確認して', 'memo', {
      activeBlockId: null,
      createNewBlock: true,
    });
    const prevId = initial.targetBlockId!;

    const merged = applyVoiceTranscriptToBlocks(
      initial.blocks,
      '内容をまとめます。',
      'memo',
      {
        activeBlockId: null,
        createNewBlock: true,
        mergeIntoBlockId: prevId,
        autoMergeIncomplete: true,
      }
    );
    expect(merged.blocks).toHaveLength(1);
    expect(merged.blocks[0].type).toBe('paragraph');
    expect(merged.blocks[0].voiceRawPending).toBe(true);
    expect(merged.blocks[0].content).toBe('本日は音声認識について確認して内容をまとめます。');

    const deduped = applyVoiceTranscriptToBlocks(
      merged.blocks,
      '本日は音声認識について確認して内容を綺麗にまとめます。',
      'memo',
      {
        activeBlockId: null,
        createNewBlock: true,
        mergeIntoBlockId: prevId,
      }
    );
    expect(deduped.blocks).toHaveLength(1);
    expect(deduped.blocks[0].type).toBe('paragraph');
    expect(deduped.blocks[0].voiceRawPending).toBe(true);
  });
});
