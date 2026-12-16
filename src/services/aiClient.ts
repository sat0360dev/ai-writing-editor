import type {
  AdviseDocumentResponse,
  ExtractPdfContextResponse,
  ReferenceContextInput,
  RestructuredBlockInput,
  SyncBlockItemResult,
  TranscribeAudioResponse,
} from '../types/ai';
import type {
  BrainstormMode,
  BrainstormSection,
  CommittedBlockInput,
  ConcreteExample,
  DocumentAnalysis,
  DocumentGoal,
  EditorMode,
  EditorSettings,
  StyleProfile,
  ToneLevel,
  WritingStyle,
} from '../types/editor';

export type {
  AdviseDocumentResponse,
  ExtractPdfContextResponse,
  ReferenceContextInput,
  RestructuredBlockInput,
  SyncBlockItemResult,
  TranscribeAudioResponse,
};

export class ApiClientError extends Error {
  status?: number;
  retryAfterSec?: number;

  constructor(message: string, status?: number, retryAfterSec?: number) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.retryAfterSec = retryAfterSec;
  }
}

export interface TestConnectionApiResponse {
  ok: boolean;
  mode: 'gemini' | 'demo';
  model: string;
  latencyMs: number;
  message: string;
}

export interface SyncBlocksBatchApiResponse {
  results: SyncBlockItemResult[];
  mode: 'gemini' | 'demo';
}

export interface AnalyzeDocumentApiResponse extends Omit<DocumentAnalysis, 'analyzedAt'> {}

export interface ResearchExamplesApiResponse {
  examples: ConcreteExample[];
  mode: 'gemini' | 'demo';
}

export interface ConvertMarkdownApiResponse {
  markdown: string;
  tocMarkdown: string;
  mode: 'gemini' | 'demo';
}

export interface RestructureDocumentApiResponse {
  blocks: RestructuredBlockInput[];
  summaryOfChanges: string;
  retentionRatio?: number;
  inputChars?: number;
  outputChars?: number;
  retentionWarning?: string;
  mode: 'gemini' | 'demo';
}

export interface BrainstormOutlineApiResponse {
  topic: string;
  themeSummary: string;
  brainstormAngles: string[];
  sections: BrainstormSection[];
  brainstormMode?: BrainstormMode;
  mode: 'gemini' | 'demo';
}

type DemoEngineModule = typeof import('./demoAiEngine');
type GeminiServiceModule = typeof import('./geminiService');

let demoEnginePromise: Promise<DemoEngineModule> | null = null;
let geminiServicePromise: Promise<GeminiServiceModule> | null = null;

function loadDemoEngine(): Promise<DemoEngineModule> {
  if (!demoEnginePromise) {
    demoEnginePromise = import('./demoAiEngine');
  }
  return demoEnginePromise;
}

function loadGeminiService(): Promise<GeminiServiceModule> {
  if (!geminiServicePromise) {
    geminiServicePromise = import('./geminiService');
  }
  return geminiServicePromise;
}

function createAbortError(): Error {
  const err = new Error('Aborted');
  err.name = 'AbortError';
  return err;
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

function resolveClientTimeoutMs(baseMs: number, model?: string): number {
  const m = (model ?? '').toLowerCase();
  if (m.includes('carbon') || m.includes('neon')) {
    return Math.max(baseMs, baseMs >= 120_000 ? 240_000 : 120_000);
  }
  return baseMs;
}

interface RunAiCallOptions<T> {
  settings: EditorSettings;
  model?: string;
  contextLabel: string;
  timeoutMs: number;
  signal?: AbortSignal;
  runDemo: (demo: DemoEngineModule) => T | Promise<T>;
  runGemini: (
    gemini: GeminiServiceModule,
    apiKey: string,
    signal: AbortSignal
  ) => Promise<T>;
}

async function runAiCall<T>({
  settings,
  model,
  contextLabel,
  timeoutMs,
  signal,
  runDemo,
  runGemini,
}: RunAiCallOptions<T>): Promise<T> {
  if (signal?.aborted) {
    throw createAbortError();
  }

  const apiKey = settings.apiKey.trim();
  const useDemo = settings.forceDemoMode || apiKey.length === 0;

  if (useDemo) {
    const demo = await loadDemoEngine();
    if (signal?.aborted) {
      throw createAbortError();
    }
    return await runDemo(demo);
  }

  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => {
    controller.abort(signal?.reason);
  };
  if (signal) {
    if (signal.aborted) {
      controller.abort(signal.reason);
    } else {
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  let loadedGemini: GeminiServiceModule | null = null;
  try {
    loadedGemini = await loadGeminiService();
    if (signal?.aborted) {
      throw createAbortError();
    }
    return await runGemini(loadedGemini, apiKey, controller.signal);
  } catch (err) {
    if (timedOut) {
      throw new ApiClientError(
        `${contextLabel}: AI応答がタイムアウトしました（${Math.round(timeoutMs / 1000)}秒）。モデルを高速な「gemini-3.5-flash-lite」に変更するか、再試行してください。`,
        504
      );
    }
    if (signal?.aborted || isAbortError(err)) {
      throw createAbortError();
    }
    if (err instanceof ApiClientError) {
      throw err;
    }
    if (loadedGemini) {
      const { statusCode, message, retryAfterSec } =
        loadedGemini.formatGeminiError(err, model);
      throw new ApiClientError(
        `${contextLabel}: ${message}`,
        statusCode,
        retryAfterSec
      );
    }
    const fallbackMsg = err instanceof Error ? err.message : String(err ?? '');
    throw new ApiClientError(
      `${contextLabel}: ${fallbackMsg || 'AI処理に失敗しました。'}`,
      502
    );
  } finally {
    globalThis.clearTimeout(timer);
    if (signal) {
      signal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function testConnectionApi(
  settings: EditorSettings
): Promise<TestConnectionApiResponse> {
  return runAiCall<TestConnectionApiResponse>({
    settings,
    model: settings.model,
    contextLabel: '接続テストに失敗しました',
    timeoutMs: resolveClientTimeoutMs(60_000, settings.model),
    runDemo: () => ({
      ok: true,
      mode: 'demo',
      model: settings.model || 'demo',
      latencyMs: 1,
      message:
        'デモAIモードで正常に動作しています（APIキー未設定または強制デモ）。',
    }),
    runGemini: async (gemini, apiKey, abortSignal) => {
      const result = await gemini.testGeminiConnection(
        apiKey,
        settings.model,
        abortSignal
      );
      return {
        ok: true,
        mode: 'gemini',
        model: result.model,
        latencyMs: result.latencyMs,
        message: `Gemini API（${result.model}）への接続に成功しました（${result.latencyMs}ms）。`,
      };
    },
  });
}

export async function syncBlocksBatchApi(
  payload: {
    documentTitle: string;
    writingStyle: WritingStyle;
    editorMode?: EditorMode;
    toneLevel?: ToneLevel;
    styleProfile?: StyleProfile;
    goal?: DocumentGoal;
    referenceContexts?: ReferenceContextInput[];
    targetBlocks: CommittedBlockInput[];
    contextBlocks: CommittedBlockInput[];
    allBlocks?: CommittedBlockInput[];
    model?: string;
  },
  settings: EditorSettings,
  signal?: AbortSignal
): Promise<SyncBlocksBatchApiResponse> {
  if (!Array.isArray(payload.targetBlocks) || payload.targetBlocks.length === 0) {
    throw new ApiClientError('targetBlocks 配列が必要です。', 400);
  }
  const effectiveModel =
    payload.model ??
    (settings.syncModel === 'same' ? settings.model : settings.syncModel);
  const req = { ...payload, model: effectiveModel };

  return runAiCall({
    settings,
    model: effectiveModel,
    contextLabel: 'バッチブロック整形エラー',
    timeoutMs: resolveClientTimeoutMs(90_000, effectiveModel),
    signal,
    runDemo: (demo) => demo.demoSyncBlocksBatch(req),
    runGemini: (gemini, apiKey, abortSignal) =>
      gemini.syncBlocksBatchWithGemini(apiKey, req, abortSignal),
  });
}

export async function analyzeDocumentApi(
  payload: {
    documentTitle: string;
    writingStyle: WritingStyle;
    editorMode?: EditorMode;
    goal?: DocumentGoal;
    referenceContexts?: ReferenceContextInput[];
    blocks: CommittedBlockInput[];
  },
  settings: EditorSettings,
  signal?: AbortSignal
): Promise<AnalyzeDocumentApiResponse> {
  const req = { ...payload, model: settings.model };

  return runAiCall({
    settings,
    model: settings.model,
    contextLabel: 'ドキュメント分析エラー',
    timeoutMs: resolveClientTimeoutMs(180_000, settings.model),
    signal,
    runDemo: (demo) => demo.demoAnalyzeDocument(req),
    runGemini: (gemini, apiKey, abortSignal) =>
      gemini.analyzeDocumentWithGemini(apiKey, req, abortSignal),
  });
}

export async function researchExamplesApi(
  payload: {
    documentTitle: string;
    writingStyle: WritingStyle;
    goal?: DocumentGoal;
    referenceContexts?: ReferenceContextInput[];
    blocks: CommittedBlockInput[];
    query?: string;
  },
  settings: EditorSettings,
  signal?: AbortSignal
): Promise<ResearchExamplesApiResponse> {
  const req = {
    ...payload,
    useGoogleSearch: settings.useGoogleSearch,
    model: settings.model,
  };

  return runAiCall({
    settings,
    model: settings.model,
    contextLabel: '具体例調査エラー',
    timeoutMs: resolveClientTimeoutMs(180_000, settings.model),
    signal,
    runDemo: (demo) => demo.demoResearchExamples(req),
    runGemini: (gemini, apiKey, abortSignal) =>
      gemini.researchExamplesWithGemini(apiKey, req, abortSignal),
  });
}

export async function convertMarkdownApi(
  payload: {
    documentTitle: string;
    writingStyle: WritingStyle;
    editorMode?: EditorMode;
    toneLevel?: ToneLevel;
    styleProfile?: StyleProfile;
    goal?: DocumentGoal;
    referenceContexts?: ReferenceContextInput[];
    blocks: CommittedBlockInput[];
    includeToc?: boolean;
  },
  settings: EditorSettings
): Promise<ConvertMarkdownApiResponse> {
  const req = { ...payload, model: settings.model };

  return runAiCall({
    settings,
    model: settings.model,
    contextLabel: 'Markdown変換エラー',
    timeoutMs: resolveClientTimeoutMs(180_000, settings.model),
    runDemo: (demo) => demo.demoConvertMarkdown(req),
    runGemini: (gemini, apiKey, abortSignal) =>
      gemini.convertMarkdownWithGemini(apiKey, req, abortSignal),
  });
}

export async function restructureDocumentApi(
  payload: {
    documentTitle: string;
    writingStyle: WritingStyle;
    editorMode?: EditorMode;
    toneLevel?: ToneLevel;
    styleProfile?: StyleProfile;
    goal?: DocumentGoal;
    referenceContexts?: ReferenceContextInput[];
    toneOnly?: boolean;
    blocks: CommittedBlockInput[];
  },
  settings: EditorSettings,
  signal?: AbortSignal
): Promise<RestructureDocumentApiResponse> {
  const req = { ...payload, model: settings.model };

  return runAiCall({
    settings,
    model: settings.model,
    contextLabel: '全体構造化エラー',
    timeoutMs: resolveClientTimeoutMs(180_000, settings.model),
    signal,
    runDemo: (demo) => demo.demoRestructureDocument(req),
    runGemini: (gemini, apiKey, abortSignal) =>
      gemini.restructureDocumentWithGemini(apiKey, req, abortSignal),
  });
}

export async function memoToProseApi(
  payload: {
    documentTitle: string;
    writingStyle: WritingStyle;
    toneLevel?: ToneLevel;
    styleProfile?: StyleProfile;
    goal?: DocumentGoal;
    referenceContexts?: ReferenceContextInput[];
    blocks: CommittedBlockInput[];
  },
  settings: EditorSettings,
  signal?: AbortSignal
): Promise<RestructureDocumentApiResponse> {
  const req = { ...payload, model: settings.model };

  return runAiCall({
    settings,
    model: settings.model,
    contextLabel: '文章変換エラー',
    timeoutMs: resolveClientTimeoutMs(180_000, settings.model),
    signal,
    runDemo: (demo) => demo.demoMemoToProse(req),
    runGemini: (gemini, apiKey, abortSignal) =>
      gemini.memoToProseWithGemini(apiKey, req, abortSignal),
  });
}

export async function brainstormOutlineApi(
  payload: {
    documentTitle: string;
    writingStyle: WritingStyle;
    topic: string;
    goal?: string;
    documentGoal?: DocumentGoal;
    referenceContexts?: ReferenceContextInput[];
    brainstormMode?: BrainstormMode;
    blocks?: CommittedBlockInput[];
  },
  settings: EditorSettings,
  signal?: AbortSignal
): Promise<BrainstormOutlineApiResponse> {
  if (typeof payload.topic !== 'string' && typeof payload.documentTitle !== 'string') {
    throw new ApiClientError('テーマ（topic）またはタイトルが必要です。', 400);
  }
  const req = { ...payload, model: settings.model };

  return runAiCall({
    settings,
    model: settings.model,
    contextLabel: 'ブレスト構成生成エラー',
    timeoutMs: resolveClientTimeoutMs(180_000, settings.model),
    signal,
    runDemo: (demo) => demo.demoBrainstormOutline(req),
    runGemini: (gemini, apiKey, abortSignal) =>
      gemini.brainstormOutlineWithGemini(apiKey, req, abortSignal),
  });
}

export async function adviseDocumentApi(
  payload: {
    documentTitle: string;
    writingStyle: WritingStyle;
    editorMode?: EditorMode;
    goal?: DocumentGoal;
    referenceContexts?: ReferenceContextInput[];
    blocks: CommittedBlockInput[];
    concern?: string;
    useGoogleSearch?: boolean;
    deepReasoning?: boolean;
    previousAdviceSummary?: string;
    model?: string;
  },
  settings: EditorSettings,
  signal?: AbortSignal
): Promise<AdviseDocumentResponse> {
  const effectiveModel = payload.model ?? settings.model;
  const req = {
    ...payload,
    useGoogleSearch: payload.useGoogleSearch ?? settings.useGoogleSearch,
    model: effectiveModel,
  };

  return runAiCall({
    settings,
    model: effectiveModel,
    contextLabel: 'AIアドバイス生成エラー',
    timeoutMs: resolveClientTimeoutMs(
      payload.deepReasoning ? 240_000 : 180_000,
      effectiveModel
    ),
    signal,
    runDemo: (demo) => demo.demoAdviseDocument(req),
    runGemini: (gemini, apiKey, abortSignal) =>
      gemini.adviseDocumentWithGemini(apiKey, req, abortSignal),
  });
}

export async function extractPdfContextApi(
  payload: {
    fileName: string;
    base64Data: string;
  },
  settings: EditorSettings,
  signal?: AbortSignal
): Promise<ExtractPdfContextResponse> {
  const req = { ...payload, model: settings.model };

  return runAiCall({
    settings,
    model: settings.model,
    contextLabel: 'PDF読み込みエラー',
    timeoutMs: resolveClientTimeoutMs(180_000, settings.model),
    signal,
    runDemo: (demo) => demo.demoExtractPdfContext(req),
    runGemini: (gemini, apiKey, abortSignal) =>
      gemini.extractPdfContextWithGemini(apiKey, req, abortSignal),
  });
}

export async function transcribeAudioApi(
  payload: {
    base64Data: string;
    mimeType: string;
    documentTitle?: string;
    goal?: DocumentGoal;
    contextHint?: string;
  },
  settings: EditorSettings,
  signal?: AbortSignal
): Promise<TranscribeAudioResponse> {
  const req = { ...payload, model: settings.model };

  return runAiCall({
    settings,
    model: 'gemini-3.5-transcribe',
    contextLabel: '音声文字起こしエラー',
    timeoutMs: 90_000,
    signal,
    runDemo: (demo) => demo.demoTranscribeAudio(req),
    runGemini: (gemini, apiKey, abortSignal) =>
      gemini.transcribeAudioWithGemini(apiKey, req, abortSignal),
  });
}
