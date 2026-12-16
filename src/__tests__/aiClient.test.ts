import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  adviseDocumentApi,
  analyzeDocumentApi,
  ApiClientError,
  brainstormOutlineApi,
  memoToProseApi,
  restructureDocumentApi,
  syncBlocksBatchApi,
  testConnectionApi,
} from '../services/aiClient';
import type { EditorSettings } from '../types/editor';

const DEMO_SETTINGS: EditorSettings = {
  apiKey: '',
  model: 'gemini-4-hydrogen',
  syncModel: 'gemini-3.5-flash-lite',
  rateLimitPreset: 'free-safe',
  customMaxRpm: null,
  autoResearchWebOnSync: false,
  autoRestructureEnabled: false,
  autoSyncEnabled: true,
  idleAutoCommitMs: 0,
  useGoogleSearch: true,
  forceDemoMode: false,
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('static aiClient', () => {
  it('runs testConnectionApi in demo mode without invoking fetch when apiKey is empty', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const res = await testConnectionApi(DEMO_SETTINGS);
    expect(res.ok).toBe(true);
    expect(res.mode).toBe('demo');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('forces demo mode even when apiKey is set if forceDemoMode is true', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const res = await testConnectionApi({
      ...DEMO_SETTINGS,
      apiKey: 'AIzaDummyKeyForForceDemoTest',
      forceDemoMode: true,
    });
    expect(res.ok).toBe(true);
    expect(res.mode).toBe('demo');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('executes sync, analyze, restructure, memoToProse, and brainstorm locally in demo mode', async () => {
    const sampleBlocks = [
      { id: 'b1', type: 'paragraph' as const, content: '・えーと、研究背景を整理する' },
      { id: 'b2', type: 'bullet' as const, content: '提案手法の有効性を検証する' },
    ];

    const syncRes = await syncBlocksBatchApi(
      {
        documentTitle: '研究ノート',
        writingStyle: 'research_memo',
        editorMode: 'memo',
        targetBlocks: [sampleBlocks[0]],
        contextBlocks: [sampleBlocks[1]],
      },
      DEMO_SETTINGS
    );
    expect(syncRes.mode).toBe('demo');
    expect(syncRes.results).toHaveLength(1);
    expect(syncRes.results[0].blockId).toBe('b1');

    const analyzeRes = await analyzeDocumentApi(
      {
        documentTitle: '研究ノート',
        writingStyle: 'research_memo',
        editorMode: 'memo',
        blocks: sampleBlocks,
      },
      DEMO_SETTINGS
    );
    expect(analyzeRes.mode).toBe('demo');
    expect(analyzeRes.completenessScore).toBeGreaterThanOrEqual(0);

    const restructureRes = await restructureDocumentApi(
      {
        documentTitle: '研究ノート',
        writingStyle: 'research_memo',
        editorMode: 'memo',
        blocks: sampleBlocks,
      },
      DEMO_SETTINGS
    );
    expect(restructureRes.mode).toBe('demo');
    expect(restructureRes.blocks.length).toBeGreaterThan(0);

    const proseRes = await memoToProseApi(
      {
        documentTitle: '研究ノート',
        writingStyle: 'report',
        toneLevel: 'plain',
        blocks: sampleBlocks,
      },
      DEMO_SETTINGS
    );
    expect(proseRes.mode).toBe('demo');
    expect(proseRes.blocks.length).toBeGreaterThan(0);

    const brainstormRes = await brainstormOutlineApi(
      {
        documentTitle: '研究ノート',
        writingStyle: 'report',
        topic: 'LLMを用いた自動構成支援',
        brainstormMode: 'starter',
      },
      DEMO_SETTINGS
    );
    expect(brainstormRes.mode).toBe('demo');
    expect(brainstormRes.sections.length).toBeGreaterThan(0);

    const adviceRes = await adviseDocumentApi(
      {
        documentTitle: '研究ノート',
        writingStyle: 'research_memo',
        blocks: sampleBlocks,
        concern: '次にどの論点を深めるべきか',
      },
      DEMO_SETTINGS
    );
    expect(adviceRes.mode).toBe('demo');
    expect(adviceRes.items.length).toBeGreaterThan(0);
  });

  it('rejects immediately with AbortError when passed an aborted signal', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      analyzeDocumentApi(
        {
          documentTitle: '中断テスト',
          writingStyle: 'general',
          blocks: [{ id: 'b1', type: 'paragraph', content: '本文' }],
        },
        DEMO_SETTINGS,
        controller.signal
      )
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('throws ApiClientError(400) when targetBlocks is empty', async () => {
    await expect(
      syncBlocksBatchApi(
        {
          documentTitle: '空配列テスト',
          writingStyle: 'general',
          targetBlocks: [],
          contextBlocks: [],
        },
        DEMO_SETTINGS
      )
    ).rejects.toBeInstanceOf(ApiClientError);
  });
});
