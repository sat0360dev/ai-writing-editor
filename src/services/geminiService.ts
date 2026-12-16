import { GoogleGenAI, type Interactions } from '@google/genai';
import type {
  AdviceActionItem,
  AdviceCategory,
  AdviceSource,
  AdviseDocumentRequest,
  AdviseDocumentResponse,
  AnalyzeDocumentRequest,
  AnalyzeDocumentResponse,
  BlockType,
  BrainstormOutlineRequest,
  BrainstormOutlineResponse,
  BrainstormSection,
  CategoryScore,
  CommittedBlockInput,
  ConcreteExample,
  ConvertMarkdownRequest,
  ConvertMarkdownResponse,
  ExtractPdfContextRequest,
  ExtractPdfContextResponse,
  MemoToProseRequest,
  MemoToProseResponse,
  MissingElement,
  ResearchExamplesRequest,
  ResearchExamplesResponse,
  RestructureDocumentRequest,
  RestructureDocumentResponse,
  RestructuredBlockInput,
  StyleProfile,
  SyncBlockRequest,
  SyncBlockResponse,
  SyncBlocksBatchRequest,
  SyncBlocksBatchResponse,
  TocProposal,
  ToneLevel,
  TranscribeAudioRequest,
  TranscribeAudioResponse,
  WritingStyle,
} from '../types/ai';
import { formatReferenceContextsForPrompt } from '../utils/contextBatching';
import {
  formatGoalForPrompt,
  resolveGoalExemptCategories,
} from '../utils/goalProfile';

const DEFAULT_MODEL = 'gemini-4-hydrogen';

const ALLOWED_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-3.5-flash-lite',
  'gemini-3.1-flash-lite',
]);

const FAST_TIMEOUT_MS = 25_000;
const LONG_TIMEOUT_MS = 60_000;

const clientCache = new Map<string, GoogleGenAI>();

function getClient(apiKey: string, timeoutMs: number): GoogleGenAI {
  const key = `${apiKey}::${timeoutMs}`;
  const cached = clientCache.get(key);
  if (cached) return cached;

  if (clientCache.size >= 16) {
    const firstKey = clientCache.keys().next().value;
    if (firstKey) clientCache.delete(firstKey);
  }

  const client = new GoogleGenAI({
    apiKey,
    httpOptions: { timeout: timeoutMs },
  });
  clientCache.set(key, client);
  return client;
}

const STYLE_GUIDES: Record<WritingStyle, string> = {
  general: '一般文書（分かりやすく論理的で、読み手に要旨が明確に伝わる標準的な文体）',
  report: 'レポート・論文（大学・研究向けの客観的・論理的・根拠重視の学術的構成）',
  research_memo: '研究メモ・思考整理（仮説・疑問・先行知見・次の検証を簡潔に構造化するメモ）',
  tech: '技術文書・仕様（正確・簡潔・構造的。アーキテクチャ、手順、制約、コードが整理されたスタイル）',
};

function resolveStyleGuide(raw?: string): string {
  switch (raw) {
    case 'report':
    case 'academic':
      return STYLE_GUIDES.report;
    case 'research_memo':
    case 'memo':
      return STYLE_GUIDES.research_memo;
    case 'tech':
      return STYLE_GUIDES.tech;
    default:
      return STYLE_GUIDES.general;
  }
}

const TONE_GUIDES: Record<ToneLevel, string> = {
  polite: '丁寧語（「〜です」「〜ます」「〜しています」を基本とした読みやすい敬体）',
  plain: '常体（「〜だ」「〜である」「〜する」「〜している」を基本とした論文・解説向けの常体）',
  formal: 'ビジネス敬語（「〜いたします」「〜しております」「〜ございます」を取り入れた改まった敬体）',
  casual: 'カジュアル（「〜です」「〜します」を中心に硬すぎない親しみやすい文体）',
};

function formatStyleProfileGuide(profile?: StyleProfile): string | null {
  if (!profile) return null;
  const endingMap: Record<StyleProfile['endingStyle'], string> = {
    unspecified: '文末指定なし（文脈・フォーマル度に合わせる）',
    da_dearu: 'だ・である調（常体）で統一',
    desu_masu: 'です・ます調（敬体）で統一',
    taigen: '体言止め中心（スライド・箇条書き向けの簡潔な言い止め）',
  };
  const punctMap: Record<StyleProfile['punctuation'], string> = {
    comma_period_full: '全角カンマ・ピリオド「，．」を使用',
    ten_maru: '通常の読点・句点「、。」を使用',
    unspecified: '句読点ルールの指定なし',
  };
  return [
    `書体・文体パラメータ:`,
    `- 敬語・フォーマル度: ${profile.formality}/5 (1=カジュアル 〜 5=厳格・公式)`,
    `- 情報密度・文章量: ${profile.density}/5 (1=簡潔・要点絞り 〜 5=網羅・省略なし)`,
    `- 論理 vs 共感: ${profile.logicVsEmpathy}/5 (1=論理・定量徹底 〜 5=ストーリー・配慮重視)`,
    `- 語彙の専門性: ${profile.expertise}/5 (1=平易・補足付き 〜 5=専門用語維持)`,
    `- 論調・言い切り度: ${profile.assertiveness}/5 (1=慎重・根拠限定 〜 5=明快・言い切り)`,
    `- 文末スタイル: ${endingMap[profile.endingStyle]}`,
    `- 句読点・表記ルール: ${punctMap[profile.punctuation]}`,
  ].join('\n');
}

const VALID_BLOCK_TYPE_LIST: BlockType[] = [
  'paragraph',
  'heading1',
  'heading2',
  'heading3',
  'bullet',
  'numbered',
  'quote',
  'callout',
  'code',
  'todo',
  'divider',
];

const VALID_BLOCK_TYPES = new Set<BlockType>(VALID_BLOCK_TYPE_LIST);

const RESTRUCTURED_BLOCKS_RESPONSE_FORMAT = {
  type: 'text' as const,
  mime_type: 'application/json' as const,
  schema: {
    type: 'object' as const,
    properties: {
      blocks: {
        type: 'array' as const,
        items: {
          type: 'object' as const,
          properties: {
            type: { type: 'string' as const, enum: VALID_BLOCK_TYPE_LIST },
            content: { type: 'string' as const },
            indent: { type: 'number' as const },
            checked: { type: 'boolean' as const },
          },
          required: ['type', 'content'],
        },
      },
      summaryOfChanges: { type: 'string' as const },
    },
    required: ['blocks', 'summaryOfChanges'],
  },
};

function normalizeRestructuredBlocks(
  rawBlocks: unknown
): RestructuredBlockInput[] {
  return (Array.isArray(rawBlocks) ? rawBlocks : [])
    .filter(
      (b): b is { type?: string; content?: string; indent?: number; checked?: boolean } =>
        Boolean(b && (typeof b.content === 'string' || b.type === 'divider'))
    )
    .map((b) => {
      const normalizedType = normalizeBlockType(b.type, 'paragraph');
      const isList =
        normalizedType === 'bullet' ||
        normalizedType === 'numbered' ||
        normalizedType === 'todo';
      return {
        type: normalizedType,
        content: normalizedType === 'divider' ? '' : (b.content ?? '').trim(),
        indent: isList ? Math.max(0, Math.min(4, Math.round(b.indent ?? 0))) : 0,
        checked: b.checked,
      };
    });
}

function resolveModel(model?: string): string {
  if (model && ALLOWED_MODELS.has(model)) {
    return model;
  }
  return DEFAULT_MODEL;
}

function normalizeBlockType(t: unknown, fallback: BlockType = 'paragraph'): BlockType {
  if (typeof t === 'string' && VALID_BLOCK_TYPES.has(t as BlockType)) {
    return t as BlockType;
  }
  return fallback;
}

export function extractTextFromInteraction(interaction: {
  output_text?: string | null;
  steps?: unknown;
}): string {
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  if (!Array.isArray(interaction.steps)) {
    return '';
  }
  const chunks: string[] = [];
  for (const step of interaction.steps) {
    if (!step || typeof step !== 'object') continue;
    const s = step as { type?: string; content?: unknown[] };
    if (s.type !== 'model_output' || !Array.isArray(s.content)) continue;
    for (const item of s.content) {
      if (!item || typeof item !== 'object') continue;
      const part = item as { type?: string; text?: string };
      if (part.type === 'text' && typeof part.text === 'string') {
        chunks.push(part.text);
      }
    }
  }
  return chunks.join('\n').trim();
}

export function formatGeminiError(
  err: unknown,
  model?: string
): { statusCode: number; message: string; retryAfterSec?: number } {
  const rawMessage = err instanceof Error ? err.message : String(err ?? '');
  const statusMatch = rawMessage.match(/\b(400|401|403|404|408|429|500|502|503|504)\b/);
  const errStatus =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : statusMatch
      ? Number(statusMatch[1])
      : 0;
  const lower = rawMessage.toLowerCase();

  const retryMatch = rawMessage.match(
    /retry(?:\s+in|\s+after|Delay["':\s]+)(\d+(?:\.\d+)?)\s*s/i
  );
  const parsedRetrySec = retryMatch
    ? Math.max(5, Math.min(120, Math.ceil(Number(retryMatch[1]))))
    : undefined;

  if (
    errStatus === 401 ||
    errStatus === 403 ||
    lower.includes('api key not valid') ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthorized')
  ) {
    return {
      statusCode: 401,
      message:
        'Gemini APIキーが無効または権限がありません。設定画面で正しいAPIキーを確認してください。',
    };
  }

  if (
    errStatus === 404 ||
    lower.includes('not found') ||
    lower.includes('not supported for')
  ) {
    return {
      statusCode: 404,
      message: `指定されたモデル（${model || DEFAULT_MODEL}）が現在のAPIキーで利用できません。設定画面で別のモデル（例: gemini-3.5-flash-lite）をお試しください。`,
    };
  }

  if (
    errStatus === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit')
  ) {
    const retryAfterSec = parsedRetrySec ?? 35;
    return {
      statusCode: 429,
      retryAfterSec,
      message: `Gemini API（${model || DEFAULT_MODEL}）の無料枠・RPM上限に達しました（約${retryAfterSec}秒後に自動再開できます）。高速な「Gemini 3.5 Flash-Lite」への切り替えもおすすめです。`,
    };
  }

  if (
    errStatus === 503 ||
    lower.includes('high demand') ||
    lower.includes('service unavailable') ||
    lower.includes('overloaded')
  ) {
    return {
      statusCode: 503,
      retryAfterSec: 12,
      message: `Gemini API（${model || DEFAULT_MODEL}）が一時的に混雑しています（503）。代替モデルへの自動切替でも混雑していたため、約12秒後に再試行します。`,
    };
  }

  if (
    errStatus === 408 ||
    errStatus === 504 ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('aborted')
  ) {
    return {
      statusCode: 504,
      message:
        'Gemini APIの応答がタイムアウトしました。高速モデル（gemini-3.5-flash-lite）への切り替え、または再試行をお試しください。',
    };
  }

  if (
    lower.includes('fetch failed') ||
    lower.includes('econnrefused') ||
    lower.includes('enotfound') ||
    lower.includes('network')
  ) {
    return {
      statusCode: 502,
      message:
        'Gemini APIサーバーへ接続できませんでした。ネットワーク接続やプロキシ設定を確認してください。',
    };
  }

  return {
    statusCode: 502,
    message: rawMessage || 'Gemini API 呼び出しに失敗しました。',
  };
}

function parseJsonResponse<T>(rawText: string | null | undefined): T {
  const text = (rawText ?? '').trim();
  if (!text) {
    throw new Error('Gemini APIから空のレスポンスが返されました。');
  }
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : text;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1)) as T;
    }
    throw new Error('Gemini APIのJSONレスポンスの解析に失敗しました。');
  }
}

function formatBlocksForPrompt(
  blocks: CommittedBlockInput[],
  maxBlocks = blocks.length,
  maxCharsPerBlock = 1500
): string {
  if (blocks.length === 0) {
    return '(確定済みブロックはまだありません)';
  }
  const sliced = blocks.slice(-maxBlocks);
  return sliced
    .map((b, idx) => {
      const content =
        b.content.length > maxCharsPerBlock
          ? `${b.content.slice(0, maxCharsPerBlock)}…`
          : b.content;
      const indentTag = b.indent ? ` indent=${b.indent}` : '';
      return `[${idx + 1}] id=${b.id} type=${b.type}${indentTag}: ${content}`;
    })
    .join('\n');
}

function formatDocumentWithTargetMarkers(
  allBlocks: CommittedBlockInput[],
  targetIds: Set<string>,
  maxBlocks = 120,
  maxCharsPerBlock = 800
): string {
  if (allBlocks.length === 0) {
    return '(確定済みブロックはまだありません)';
  }

  let sliced = allBlocks;
  if (allBlocks.length > maxBlocks) {
    let firstTarget = allBlocks.findIndex((b) => targetIds.has(b.id));
    if (firstTarget === -1) firstTarget = Math.floor(allBlocks.length / 2);
    const half = Math.floor(maxBlocks / 2);
    const start = Math.max(
      0,
      Math.min(allBlocks.length - maxBlocks, firstTarget - half)
    );
    sliced = allBlocks.slice(start, start + maxBlocks);
  }

  return sliced
    .map((b, idx) => {
      const content =
        b.content.length > maxCharsPerBlock
          ? `${b.content.slice(0, maxCharsPerBlock)}…`
          : b.content;
      const tag = targetIds.has(b.id) ? '>>> [TARGET]' : '    [CONTEXT]';
      const indentTag = b.indent ? ` indent=${b.indent}` : '';
      return `${tag} [${idx + 1}] id=${b.id} type=${b.type}${indentTag}: ${content}`;
    })
    .join('\n');
}

export function extractThoughtSummaryFromSteps(
  steps: unknown
): string | undefined {
  if (!Array.isArray(steps)) return undefined;
  const parts: string[] = [];
  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const s = step as { type?: string; summary?: unknown; content?: unknown[] };
    if (s.type !== 'thought') continue;
    if (Array.isArray(s.summary)) {
      for (const item of s.summary) {
        if (
          item &&
          typeof item === 'object' &&
          (item as { type?: string }).type === 'text' &&
          typeof (item as { text?: string }).text === 'string'
        ) {
          parts.push((item as { text: string }).text.trim());
        }
      }
    }
    if (Array.isArray(s.content)) {
      for (const item of s.content) {
        if (
          item &&
          typeof item === 'object' &&
          (item as { type?: string }).type === 'text' &&
          typeof (item as { text?: string }).text === 'string'
        ) {
          parts.push((item as { text: string }).text.trim());
        }
      }
    }
  }
  const joined = parts.filter(Boolean).join('\n').trim();
  return joined || undefined;
}

export function extractSearchQueriesFromSteps(steps: unknown): string[] {
  if (!Array.isArray(steps)) return [];
  const queries = new Set<string>();
  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const s = step as { type?: string; arguments?: { queries?: unknown } };
    if (s.type === 'google_search_call' && Array.isArray(s.arguments?.queries)) {
      for (const q of s.arguments.queries) {
        if (typeof q === 'string' && q.trim()) {
          queries.add(q.trim());
        }
      }
    }
  }
  return Array.from(queries);
}

type ThinkingLevelOpt = 'minimal' | 'low' | 'medium' | 'high';
type ModelInteractionParams =
  Interactions.InteractionCreateParams.CreateModelInteractionParamsNonStreaming;

const FALLBACK_MODELS_503: Record<string, string[]> = {
  'gemini-3.5-flash-lite': ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'],
  'gemini-3.1-flash-lite': ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
  'gemini-4-hydrogen': ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
  'gemini-4-neon': ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
  'gemini-4-carbon': ['gemini-4-neon', 'gemini-4-hydrogen'],
};

export function getFallbackModelsFor503(model: string): string[] {
  return FALLBACK_MODELS_503[model] ?? ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
}

function isHighDemand503Error(err: unknown): boolean {
  const formatted = formatGeminiError(err);
  return formatted.statusCode === 503;
}

function createAbortError(): Error {
  const err = new Error('The operation was aborted');
  err.name = 'AbortError';
  return err;
}

function isAbortLikeError(err: unknown, signal?: AbortSignal): boolean {
  return Boolean(signal?.aborted) || (err instanceof Error && err.name === 'AbortError');
}

async function runSingleModelInteraction(
  ai: GoogleGenAI,
  params: ModelInteractionParams,
  thinkingLevel: ThinkingLevelOpt,
  maxOutputTokens: number,
  reqOpts: { retries: { strategy: 'none' }; timeout_ms: number; signal?: AbortSignal },
  thinkingSummaries: 'none' | 'auto' = 'none'
) {
  try {
    return await ai.interactions.create(
      {
        ...params,
        stream: false,
        generation_config: {
          ...params.generation_config,
          thinking_level: thinkingLevel,
          thinking_summaries: thinkingSummaries,
          max_output_tokens: maxOutputTokens,
        },
      },
      reqOpts
    );
  } catch (err) {
    if (isAbortLikeError(err, reqOpts.signal)) {
      throw err;
    }
    const msg = err instanceof Error ? err.message.toLowerCase() : '';
    const isThinkingParamError =
      msg.includes('thinking') ||
      msg.includes('invalid_argument') ||
      msg.includes('400');
    if (!isThinkingParamError) {
      throw err;
    }
    return await ai.interactions.create(
      {
        ...params,
        stream: false,
        generation_config: {
          ...params.generation_config,
          max_output_tokens: maxOutputTokens,
        },
      },
      reqOpts
    );
  }
}

async function createInteractionWithFastFallback(
  ai: GoogleGenAI,
  params: ModelInteractionParams,
  thinkingLevel: ThinkingLevelOpt,
  maxOutputTokens: number,
  timeoutMs = FAST_TIMEOUT_MS,
  allowModelFallback = true,
  signal?: AbortSignal,
  thinkingSummaries: 'none' | 'auto' = 'none'
) {
  if (signal?.aborted) {
    throw createAbortError();
  }
  const reqOpts = {
    retries: { strategy: 'none' as const },
    timeout_ms: timeoutMs,
    ...(signal ? { signal } : {}),
  };
  try {
    return await runSingleModelInteraction(
      ai,
      params,
      thinkingLevel,
      maxOutputTokens,
      reqOpts,
      thinkingSummaries
    );
  } catch (primaryErr) {
    if (isAbortLikeError(primaryErr, signal)) {
      throw signal?.aborted ? createAbortError() : primaryErr;
    }
    if (!allowModelFallback || !isHighDemand503Error(primaryErr)) {
      throw primaryErr;
    }
    const primaryModel = String(params.model);
    const fallbacks = getFallbackModelsFor503(primaryModel);
    let lastErr: unknown = primaryErr;

    for (const fallbackModel of fallbacks) {
      await new Promise((resolve) => setTimeout(resolve, 350));
      if (signal?.aborted) {
        throw createAbortError();
      }
      console.warn(`[Gemini 503 Fallback] ${primaryModel} -> ${fallbackModel}`);
      try {
        return await runSingleModelInteraction(
          ai,
          { ...params, model: fallbackModel },
          thinkingLevel,
          maxOutputTokens,
          reqOpts,
          thinkingSummaries
        );
      } catch (fallbackErr) {
        if (isAbortLikeError(fallbackErr, signal)) {
          throw signal?.aborted ? createAbortError() : fallbackErr;
        }
        lastErr = fallbackErr;
        if (!isHighDemand503Error(fallbackErr)) {
          throw fallbackErr;
        }
      }
    }
    throw lastErr;
  }
}

export async function testGeminiConnection(
  apiKey: string,
  requestedModel?: string,
  signal?: AbortSignal
): Promise<{ ok: true; model: string; latencyMs: number }> {
  const ai = getClient(apiKey, FAST_TIMEOUT_MS);
  const model = resolveModel(requestedModel);
  const start = Date.now();

  await createInteractionWithFastFallback(
    ai,
    {
      model,
      input: 'OKとだけ返してください。',
      store: false,
    },
    'minimal',
    16,
    FAST_TIMEOUT_MS,
    false,
    signal
  );

  return {
    ok: true,
    model,
    latencyMs: Date.now() - start,
  };
}

export async function syncBlockWithGemini(
  apiKey: string,
  req: SyncBlockRequest,
  signal?: AbortSignal
): Promise<SyncBlockResponse> {
  const ai = getClient(apiKey, FAST_TIMEOUT_MS);
  const model = resolveModel(req.model);

  const isMemo = (req.editorMode ?? 'memo') === 'memo';
  const styleProfileGuide = formatStyleProfileGuide(req.styleProfile);
  const goalGuide = formatGoalForPrompt(req.goal, req.writingStyle);
  const refContextText = formatReferenceContextsForPrompt(req.referenceContexts);

  const systemInstruction = [
    isMemo
      ? 'ユーザーの入力を「構造化された箇条書きメモ」として簡潔に共同編集するエディタAIです。'
      : 'ユーザーの入力を自然で読みやすい日本語Markdown文章へ共同編集するエディタAIです。',
    '1. 前後の文脈・添付資料・メモのゴールを踏まえ、書き終えたブロックの意図を変えず冗長表現や表記ゆれを整える。',
    isMemo
      ? '2. メモモードのため、長々とした「〜です・ます」の文章へ膨らませず、簡潔な箇条書き（bullet / numbered）や体言止め・短い要点を維持・構造化する。'
      : `2. 文章モードのため、自然な段落や接続詞を保った読みやすい文体に整える。${
          styleProfileGuide
            ? `\n${styleProfileGuide}`
            : req.toneLevel
              ? `敬語レベルは必ず「${TONE_GUIDES[req.toneLevel]}」に統一する。`
              : ''
        }`,
    '3. 既に整っている文章・コード・区切り線は changed=false にする。',
    '4. 箇条書き記号（・や→）や見出し的短文・複数論点があれば suggestedType や extraBlocks（最大4個）に構造化する。',
    '5. 数値や事実を捏造しない。editReason は簡潔な日本語1文で説明する。',
    goalGuide ? `6. 以下のゴール方針に沿って表現・粒度を最適化する:\n${goalGuide}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const userPrompt = [
    `タイトル: ${req.documentTitle || '無題'} / スタイル: ${resolveStyleGuide(req.writingStyle)}`,
    refContextText ? `\n[添付・前後文脈資料]\n${refContextText}` : '',
    '',
    'ドキュメント内コンテキスト:',
    formatBlocksForPrompt(req.contextBlocks, 20, 400),
    '',
    `対象ブロック (id=${req.targetBlock.id}, type=${req.targetBlock.type}):`,
    req.targetBlock.content,
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await createInteractionWithFastFallback(
    ai,
    {
      model,
      system_instruction: systemInstruction,
      input: userPrompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            changed: { type: 'boolean' },
            refinedText: { type: 'string' },
            suggestedType: {
              type: 'string',
              enum: [
                'paragraph',
                'heading1',
                'heading2',
                'heading3',
                'bullet',
                'numbered',
                'quote',
                'callout',
                'code',
                'todo',
                'divider',
              ],
            },
            extraBlocks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  type: {
                    type: 'string',
                    enum: ['paragraph', 'heading2', 'heading3', 'bullet', 'numbered', 'quote', 'callout', 'todo'],
                  },
                  content: { type: 'string' },
                },
                required: ['type', 'content'],
              },
            },
            editReason: { type: 'string' },
          },
          required: ['changed', 'refinedText', 'suggestedType', 'editReason'],
        },
      },
    },
    'minimal',
    768,
    FAST_TIMEOUT_MS,
    true,
    signal
  );

  const parsed = parseJsonResponse<{
    changed: boolean;
    refinedText: string;
    suggestedType: string;
    extraBlocks?: Array<{ type: string; content: string }>;
    editReason: string;
  }>(extractTextFromInteraction(interaction));

  return {
    changed: Boolean(parsed.changed),
    refinedText: parsed.refinedText || req.targetBlock.content,
    suggestedType: normalizeBlockType(parsed.suggestedType, req.targetBlock.type),
    extraBlocks: Array.isArray(parsed.extraBlocks)
      ? parsed.extraBlocks
          .filter((b) => b && typeof b.content === 'string' && b.content.trim().length > 0)
          .slice(0, 4)
          .map((b) => ({
            type: normalizeBlockType(b.type, 'paragraph'),
            content: b.content.trim(),
          }))
      : undefined,
    editReason: parsed.editReason || '表現と構造を読みやすく整えました。',
    mode: 'gemini',
  };
}

export async function syncBlocksBatchWithGemini(
  apiKey: string,
  req: SyncBlocksBatchRequest,
  signal?: AbortSignal
): Promise<SyncBlocksBatchResponse> {
  const targetBlocks = req.targetBlocks.slice(0, 24);
  if (targetBlocks.length === 0) {
    return { results: [], mode: 'gemini' };
  }
  if (targetBlocks.length === 1) {
    const single = await syncBlockWithGemini(
      apiKey,
      {
        documentTitle: req.documentTitle,
        writingStyle: req.writingStyle,
        editorMode: req.editorMode,
        toneLevel: req.toneLevel,
        styleProfile: req.styleProfile,
        goal: req.goal,
        referenceContexts: req.referenceContexts,
        targetBlock: targetBlocks[0],
        contextBlocks: req.allBlocks ?? req.contextBlocks,
        model: req.model,
      },
      signal
    );
    return {
      results: [
        {
          blockId: targetBlocks[0].id,
          changed: single.changed,
          refinedText: single.refinedText,
          suggestedType: single.suggestedType,
          extraBlocks: single.extraBlocks,
          editReason: single.editReason,
        },
      ],
      mode: 'gemini',
    };
  }

  const ai = getClient(apiKey, LONG_TIMEOUT_MS);
  const model = resolveModel(req.model);

  const isMemo = (req.editorMode ?? 'memo') === 'memo';
  const styleProfileGuide = formatStyleProfileGuide(req.styleProfile);
  const goalGuide = formatGoalForPrompt(req.goal, req.writingStyle);
  const refContextText = formatReferenceContextsForPrompt(req.referenceContexts);

  const systemInstruction = [
    isMemo
      ? '複数ブロックを1回の呼び出しで「構造化された簡潔な箇条書きメモ」へ共同編集するエディタAIです。'
      : '複数ブロックを1回の呼び出しで自然な日本語Markdown文章へ共同編集するエディタAIです。',
    '1. ドキュメント全体の前後文脈・セクションの流れ・添付資料を把握した上で、[TARGET] マーク付きの各ブロック（blockId）を文脈を分断せずに一貫性を持って整え、results配列に必ず同じblockIdで返す。',
    isMemo
      ? '2. メモモードのため冗長な解説文にせず、簡潔な箇条書きや体言止め・要点整理を保つ。'
      : `2. 文章モードのため読みやすい自然な文体に整える。${
          styleProfileGuide
            ? `\n${styleProfileGuide}`
            : req.toneLevel
              ? `敬語レベルは必ず「${TONE_GUIDES[req.toneLevel]}」に統一する。`
              : ''
        }`,
    '3. 既に整っている文章・コード・区切り線は changed=false とする。',
    '4. 箇条書き記号（・や→）や見出し的短文・複数論点があれば suggestedType や extraBlocks（各最大3個）に構造化する。',
    '5. 数値や事実を捏造しない。editReason は簡潔な日本語1文で説明する。',
    goalGuide ? `6. 以下のゴール方針に沿って表現・粒度を最適化する:\n${goalGuide}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const orderedDocBlocks =
    req.allBlocks && req.allBlocks.length > 0
      ? req.allBlocks
      : [...req.contextBlocks, ...targetBlocks];
  const targetIdSet = new Set(targetBlocks.map((b) => b.id));

  const targetPrompt = targetBlocks
    .map(
      (b, idx) =>
        `(${idx + 1}) blockId=${b.id} type=${b.type} indent=${b.indent ?? 0}\n${b.content}`
    )
    .join('\n---\n');

  const userPrompt = [
    `タイトル: ${req.documentTitle || '無題'} / スタイル: ${resolveStyleGuide(req.writingStyle)}`,
    refContextText ? `\n[添付・前後文脈資料]\n${refContextText}` : '',
    '',
    'ドキュメント全体の流れ（[CONTEXT]=前後文脈 / >>> [TARGET]=今回整形対象）:',
    formatDocumentWithTargetMarkers(orderedDocBlocks, targetIdSet, 120, 800),
    '',
    `今回まとめて整形する対象ブロック（${targetBlocks.length}件）:`,
    targetPrompt,
  ]
    .filter(Boolean)
    .join('\n');

  const maxTokens = Math.min(6144, Math.max(2048, targetBlocks.length * 360));

  const interaction = await createInteractionWithFastFallback(
    ai,
    {
      model,
      system_instruction: systemInstruction,
      input: userPrompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            results: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  blockId: { type: 'string' },
                  changed: { type: 'boolean' },
                  refinedText: { type: 'string' },
                  suggestedType: {
                    type: 'string',
                    enum: [
                      'paragraph',
                      'heading1',
                      'heading2',
                      'heading3',
                      'bullet',
                      'numbered',
                      'quote',
                      'callout',
                      'code',
                      'todo',
                      'divider',
                    ],
                  },
                  extraBlocks: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        type: {
                          type: 'string',
                          enum: [
                            'paragraph',
                            'heading2',
                            'heading3',
                            'bullet',
                            'numbered',
                            'quote',
                            'callout',
                            'todo',
                          ],
                        },
                        content: { type: 'string' },
                      },
                      required: ['type', 'content'],
                    },
                  },
                  editReason: { type: 'string' },
                },
                required: [
                  'blockId',
                  'changed',
                  'refinedText',
                  'suggestedType',
                  'editReason',
                ],
              },
            },
          },
          required: ['results'],
        },
      },
    },
    'low',
    maxTokens,
    LONG_TIMEOUT_MS,
    true,
    signal
  );

  const parsed = parseJsonResponse<{
    results: Array<{
      blockId: string;
      changed: boolean;
      refinedText: string;
      suggestedType: string;
      extraBlocks?: Array<{ type: string; content: string }>;
      editReason: string;
    }>;
  }>(extractTextFromInteraction(interaction));

  const byId = new Map(
    (Array.isArray(parsed.results) ? parsed.results : []).map((r) => [
      r.blockId,
      r,
    ])
  );

  return {
    results: targetBlocks.map((orig) => {
      const hit = byId.get(orig.id);
      if (!hit) {
        return {
          blockId: orig.id,
          changed: false,
          refinedText: orig.content,
          suggestedType: orig.type,
          editReason: '変更不要と判断しました。',
        };
      }
      return {
        blockId: orig.id,
        changed: Boolean(hit.changed),
        refinedText: hit.refinedText || orig.content,
        suggestedType: normalizeBlockType(hit.suggestedType, orig.type),
        extraBlocks: Array.isArray(hit.extraBlocks)
          ? hit.extraBlocks
              .filter(
                (b) =>
                  b && typeof b.content === 'string' && b.content.trim().length > 0
              )
              .slice(0, 3)
              .map((b) => ({
                type: normalizeBlockType(b.type, 'paragraph'),
                content: b.content.trim(),
              }))
          : undefined,
        editReason: hit.editReason || '表現と構造を読みやすく整えました。',
      };
    }),
    mode: 'gemini',
  };
}

export async function analyzeDocumentWithGemini(
  apiKey: string,
  req: AnalyzeDocumentRequest,
  signal?: AbortSignal
): Promise<AnalyzeDocumentResponse> {
  const ai = getClient(apiKey, LONG_TIMEOUT_MS);
  const model = resolveModel(req.model);

  const isMemo = (req.editorMode ?? 'memo') === 'memo';
  const goalGuide = formatGoalForPrompt(req.goal, req.writingStyle);
  const exemptSet = resolveGoalExemptCategories(req.goal, req.writingStyle);
  const refContextText = formatReferenceContextsForPrompt(req.referenceContexts);

  const systemInstruction = [
    'あなたは文章構成・論点分析の専門家です。ユーザーがすでに書き終わったMarkdownブロック群・メモのゴール・添付前後資料を読み取り、1回の呼び出しで分析結果を返します。',
    '重要ルール（臨機応変な評価）:',
    '  - メモのゴールや用途に応じて評価基準を柔軟に調整してください。例えば「アイデア発散」「自分用メモ」「議事録」などで数値・根拠・反論・結論が不要とされている場合は、それらを不足要素として指摘せず、該当 categoryScores は notRequired=true にし、completenessScore の減点対象から除外してください。',
    '  - 前後文脈資料（before/after/reference）が提供されている場合は、既に前の章で説明済みの前提や資料でカバーされている事項を「不足」と誤指摘せず、前後とのつながりや参照整合性を踏まえて評価してください。',
    '1. 文章全体の要約 (summary)、充足度スコア (completenessScore: 0〜100)、適用した評価基準の短い説明 (evaluatedCriteriaNote)。',
    '2. 6つの観点ごとの項目別スコア (categoryScores: context=前提・背景, structure=構成・見出し, evidence=根拠・数値, example=具体例, counterargument=リスク・対策, conclusion=まとめ・結論) を返す。ゴール上不要な観点は notRequired=true, score=100, note="ゴール対象外" とする。',
    `3. ゴールを踏まえて本当に補うべき「足りない要素」(missingElements): 最大5件。具体例の補完もここに category="example" として統合してよい。${
      isMemo
        ? '現在はメモモードのため、suggestedInsertMarkdown は簡潔な箇条書きメモ（例: `- 項目：要点`）として作成する。'
        : 'suggestedInsertMarkdown はそのまま本文に差し込める自然な文章として作成する。'
    }`,
    '4. 文章全体を論理的に整理する「構造化した目次案」(suggestedToc): H2/H3中心の階層構造。既存ブロックの前に挿入すべき目安があれば insertBeforeBlockId に該当ブロックidを指定する。',
    '5. 本文の理解を深める「具体例・補足例」(quickExamples): 最大2件、そのまま本文へ挿入できる markdownSnippet を含める（ゴール上不要な場合は空配列でも可）。',
  ].join('\n');

  const userPrompt = [
    `ドキュメントタイトル: ${req.documentTitle || '無題'}`,
    `文章スタイル: ${resolveStyleGuide(req.writingStyle)}`,
    goalGuide ? `\n[メモのゴール・評価方針]\n${goalGuide}` : '',
    refContextText ? `\n[添付・前後文脈資料]\n${refContextText}` : '',
    '',
    '確定済みブロック一覧:',
    formatBlocksForPrompt(req.blocks),
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await createInteractionWithFastFallback(
    ai,
    {
      model,
      system_instruction: systemInstruction,
      input: userPrompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            completenessScore: { type: 'number' },
            evaluatedCriteriaNote: { type: 'string' },
            categoryScores: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  category: {
                    type: 'string',
                    enum: ['evidence', 'context', 'example', 'counterargument', 'conclusion', 'structure'],
                  },
                  label: { type: 'string' },
                  score: { type: 'number' },
                  notRequired: { type: 'boolean' },
                  note: { type: 'string' },
                },
                required: ['category', 'label', 'score'],
              },
            },
            missingElements: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  category: {
                    type: 'string',
                    enum: ['evidence', 'context', 'example', 'counterargument', 'conclusion', 'structure'],
                  },
                  title: { type: 'string' },
                  description: { type: 'string' },
                  suggestedInsertMarkdown: { type: 'string' },
                  targetBlockId: { type: 'string' },
                },
                required: ['id', 'category', 'title', 'description', 'suggestedInsertMarkdown'],
              },
            },
            suggestedToc: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  level: { type: 'number', enum: [1, 2, 3] },
                  title: { type: 'string' },
                  reason: { type: 'string' },
                  insertBeforeBlockId: { type: 'string' },
                },
                required: ['level', 'title'],
              },
            },
            quickExamples: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string' },
                  title: { type: 'string' },
                  summary: { type: 'string' },
                  markdownSnippet: { type: 'string' },
                  targetBlockId: { type: 'string' },
                },
                required: ['id', 'title', 'summary', 'markdownSnippet'],
              },
            },
          },
          required: ['summary', 'completenessScore', 'missingElements', 'suggestedToc'],
        },
      },
    },
    'low',
    2800,
    LONG_TIMEOUT_MS,
    true,
    signal
  );

  const parsed = parseJsonResponse<{
    summary: string;
    completenessScore: number;
    evaluatedCriteriaNote?: string;
    categoryScores?: CategoryScore[];
    missingElements: MissingElement[];
    suggestedToc: TocProposal[];
    quickExamples?: ConcreteExample[];
  }>(extractTextFromInteraction(interaction));

  const missingList = (
    Array.isArray(parsed.missingElements) ? parsed.missingElements : []
  ).filter((m) => !exemptSet.has(m.category));

  const defaultCategoryLabels: Array<{
    category: MissingElement['category'];
    label: string;
  }> = [
    { category: 'context', label: '前提・背景' },
    { category: 'structure', label: '構成・見出し' },
    { category: 'evidence', label: '根拠・数値' },
    { category: 'example', label: '具体例' },
    { category: 'counterargument', label: 'リスク・対策' },
    { category: 'conclusion', label: 'まとめ・結論' },
  ];
  const parsedScoreMap = new Map(
    (Array.isArray(parsed.categoryScores) ? parsed.categoryScores : []).map(
      (c) => [c.category, c]
    )
  );
  const missingCategories = new Set(missingList.map((m) => m.category));
  const rawOverall = Math.max(
    0,
    Math.min(100, Math.round(Number(parsed.completenessScore) || 50))
  );

  const categoryScores: CategoryScore[] = defaultCategoryLabels.map(
    ({ category, label }) => {
      const hit = parsedScoreMap.get(category);
      const isExempt = exemptSet.has(category) || Boolean(hit?.notRequired);
      if (isExempt) {
        return {
          category,
          label: hit?.label || label,
          score: 100,
          notRequired: true,
          note: hit?.note || 'ゴール設定により対象外',
        };
      }
      if (hit && typeof hit.score === 'number') {
        return {
          category,
          label: hit.label || label,
          score: Math.max(0, Math.min(100, Math.round(hit.score))),
          note: hit.note,
        };
      }
      return {
        category,
        label,
        score: missingCategories.has(category)
          ? Math.max(20, rawOverall - 25)
          : Math.min(95, rawOverall + 10),
      };
    }
  );

  const activeScores = categoryScores.filter((c) => !c.notRequired);
  const computedFromActive =
    activeScores.length > 0
      ? Math.round(
          activeScores.reduce((sum, c) => sum + c.score, 0) / activeScores.length
        )
      : rawOverall;
  const overallScore =
    parsed.completenessScore !== undefined && Number.isFinite(Number(parsed.completenessScore))
      ? rawOverall
      : computedFromActive;

  return {
    summary: parsed.summary || '文章構造を分析しました。',
    completenessScore: overallScore,
    evaluatedCriteriaNote: parsed.evaluatedCriteriaNote,
    categoryScores,
    missingElements: missingList,
    suggestedToc: Array.isArray(parsed.suggestedToc)
      ? parsed.suggestedToc.map((t) => ({
          level: t.level === 1 || t.level === 3 ? t.level : 2,
          title: t.title,
          reason: t.reason,
          insertBeforeBlockId: t.insertBeforeBlockId,
        }))
      : [],
    quickExamples: Array.isArray(parsed.quickExamples)
      ? parsed.quickExamples.slice(0, 2).map((ex, idx) => ({
          id: ex.id || `quick-ex-${idx + 1}`,
          title: ex.title,
          summary: ex.summary,
          markdownSnippet: ex.markdownSnippet,
          sourceTitle: '文章構成分析からの自動提案',
          targetBlockId: ex.targetBlockId || req.blocks[req.blocks.length - 1]?.id,
        }))
      : [],
    mode: 'gemini',
  };
}

function extractCitationsFromSteps(steps: unknown): Array<{ title?: string; url: string }> {
  const citations: Array<{ title?: string; url: string }> = [];
  if (!Array.isArray(steps)) return citations;

  for (const step of steps) {
    if (!step || typeof step !== 'object') continue;
    const s = step as { type?: string; content?: unknown[] };
    if (s.type !== 'model_output' || !Array.isArray(s.content)) continue;
    for (const item of s.content) {
      if (!item || typeof item !== 'object') continue;
      const c = item as { annotations?: unknown[] };
      if (!Array.isArray(c.annotations)) continue;
      for (const ann of c.annotations) {
        if (!ann || typeof ann !== 'object') continue;
        const a = ann as { type?: string; url?: string; title?: string };
        if (a.type === 'url_citation' && typeof a.url === 'string' && a.url) {
          citations.push({ title: a.title, url: a.url });
        }
      }
    }
  }
  return citations;
}

export async function researchExamplesWithGemini(
  apiKey: string,
  req: ResearchExamplesRequest,
  signal?: AbortSignal
): Promise<ResearchExamplesResponse> {
  const ai = getClient(apiKey, LONG_TIMEOUT_MS);
  const model = resolveModel(req.model);
  const useSearch = req.useGoogleSearch !== false;
  const goalGuide = formatGoalForPrompt(req.goal, req.writingStyle);
  const refContextText = formatReferenceContextsForPrompt(req.referenceContexts);

  const systemInstruction = [
    'あなたはリサーチ兼編集アシスタントです。ユーザーの文章内容とゴール・添付資料を踏まえ、本文の不足を補う「具体例・実例・統計データ・比較事例」を2〜3件提案してください。',
    '各項目について、タイトル(title)、背景要約(summary)、そのまま本文に挿入できるMarkdownスニペット(markdownSnippet)、出典タイトル(sourceTitle)、出典URL(sourceUrl)、関連するブロックID(targetBlockId)を返してください。',
    '必ずJSON形式（{ "examples": [...] }）で出力してください。',
  ].join('\n');

  const userPrompt = [
    `ドキュメントタイトル: ${req.documentTitle || '無題'}`,
    `文章スタイル: ${resolveStyleGuide(req.writingStyle)}`,
    goalGuide ? `\n[メモのゴール]\n${goalGuide}` : '',
    refContextText ? `\n[添付・前後文脈資料]\n${refContextText}` : '',
    req.query ? `ユーザー指定の調査トピック: ${req.query}` : '',
    '',
    '確定済みブロック一覧:',
    formatBlocksForPrompt(req.blocks),
  ]
    .filter(Boolean)
    .join('\n');

  const responseSchema = {
    type: 'text' as const,
    mime_type: 'application/json' as const,
    schema: {
      type: 'object',
      properties: {
        examples: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              title: { type: 'string' },
              summary: { type: 'string' },
              markdownSnippet: { type: 'string' },
              sourceTitle: { type: 'string' },
              sourceUrl: { type: 'string' },
              targetBlockId: { type: 'string' },
            },
            required: ['id', 'title', 'summary', 'markdownSnippet'],
          },
        },
      },
      required: ['examples'],
    },
  };

  let interaction;
  try {
    interaction = await createInteractionWithFastFallback(
      ai,
      {
        model,
        system_instruction: systemInstruction,
        input: userPrompt,
        store: false,
        tools: useSearch ? [{ type: 'google_search' }] : undefined,
        response_format: responseSchema,
      },
      'low',
      2048,
      LONG_TIMEOUT_MS,
      true,
      signal
    );
  } catch (err) {
    if (isAbortLikeError(err, signal)) {
      throw signal?.aborted ? createAbortError() : err;
    }
    const formatted = formatGeminiError(err, model);
    if (
      formatted.statusCode === 401 ||
      formatted.statusCode === 429 ||
      formatted.statusCode === 503 ||
      formatted.statusCode === 504
    ) {
      throw err;
    }
    interaction = await createInteractionWithFastFallback(
      ai,
      {
        model,
        system_instruction:
          systemInstruction +
          '\n注意: 他の説明文は書かず、有効なJSONオブジェクトのみを返してください。',
        input: userPrompt,
        store: false,
        tools: useSearch ? [{ type: 'google_search' }] : undefined,
      },
      'low',
      2048,
      LONG_TIMEOUT_MS,
      true,
      signal
    );
  }

  const parsed = parseJsonResponse<{ examples: ConcreteExample[] }>(
    extractTextFromInteraction(interaction)
  );
  const citations = extractCitationsFromSteps(interaction.steps);

  const examples = (Array.isArray(parsed.examples) ? parsed.examples : []).map((ex, idx) => {
    const fallbackCitation = citations[idx] ?? citations[0];
    return {
      id: ex.id || `example-${idx + 1}`,
      title: ex.title,
      summary: ex.summary,
      markdownSnippet: ex.markdownSnippet,
      sourceTitle: ex.sourceTitle || fallbackCitation?.title,
      sourceUrl: ex.sourceUrl || fallbackCitation?.url,
      targetBlockId: ex.targetBlockId || req.blocks[req.blocks.length - 1]?.id,
    };
  });

  return {
    examples,
    mode: 'gemini',
  };
}

export async function convertMarkdownWithGemini(
  apiKey: string,
  req: ConvertMarkdownRequest,
  signal?: AbortSignal
): Promise<ConvertMarkdownResponse> {
  const ai = getClient(apiKey, LONG_TIMEOUT_MS);
  const model = resolveModel(req.model);

  const styleProfileGuide = formatStyleProfileGuide(req.styleProfile);
  const goalGuide = formatGoalForPrompt(req.goal, req.writingStyle);
  const refContextText = formatReferenceContextsForPrompt(req.referenceContexts);

  const systemInstruction = [
    'あなたは技術・ビジネス編集者です。ブロック一覧を、そのまま公開・共有できる完成度の高い日本語Markdownドキュメントに清書変換してください。',
    req.includeToc !== false
      ? '先頭のタイトル（# タイトル）の直後に、階層構造を持った「## 目次」セクション（アンカーリンク付き）を作成してください。'
      : '目次は不要です。',
    styleProfileGuide
      ? `以下の書体・文体設定を厳守してください。\n${styleProfileGuide}`
      : req.toneLevel
        ? `文章の文体・敬語レベルは必ず「${TONE_GUIDES[req.toneLevel]}」に統一してください。`
        : '',
    goalGuide ? `メモのゴール:\n${goalGuide}` : '',
    '重要: 不要な長い空行（3行以上の連続改行やリスト項目間の空行）は入れず、読みやすく引き締まったMarkdownレイアウトにしてください。',
    '元のブロックに含まれる情報や意図は落とさず、見出しレベル・箇条書き・引用・コールアウト・段落を整えてください。',
  ]
    .filter(Boolean)
    .join('\n');

  const userPrompt = [
    `タイトル: ${req.documentTitle || '無題'}`,
    `スタイル: ${resolveStyleGuide(req.writingStyle)}`,
    refContextText ? `\n[参考・前後文脈資料（用語や接続の整合参照用）]\n${refContextText}` : '',
    '',
    'ブロック一覧:',
    formatBlocksForPrompt(req.blocks),
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await createInteractionWithFastFallback(
    ai,
    {
      model,
      system_instruction: systemInstruction,
      input: userPrompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            markdown: { type: 'string' },
            tocMarkdown: { type: 'string' },
          },
          required: ['markdown', 'tocMarkdown'],
        },
      },
    },
    'low',
    4096,
    LONG_TIMEOUT_MS,
    true,
    signal
  );

  const parsed = parseJsonResponse<{ markdown: string; tocMarkdown: string }>(
    extractTextFromInteraction(interaction)
  );

  const cleanedMarkdown = (parsed.markdown || '')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    markdown: cleanedMarkdown,
    tocMarkdown: parsed.tocMarkdown || '',
    mode: 'gemini',
  };
}

export async function restructureDocumentWithGemini(
  apiKey: string,
  req: RestructureDocumentRequest,
  signal?: AbortSignal
): Promise<RestructureDocumentResponse> {
  const ai = getClient(apiKey, LONG_TIMEOUT_MS);
  const model = resolveModel(req.model);
  const isMemo = (req.editorMode ?? 'memo') === 'memo';
  const styleProfileGuide = formatStyleProfileGuide(req.styleProfile);
  const toneGuide = req.toneLevel ? TONE_GUIDES[req.toneLevel] : null;
  const activeStyleRule = styleProfileGuide ?? (toneGuide ? `敬語レベル: ${toneGuide}` : null);
  const goalGuide = formatGoalForPrompt(req.goal, req.writingStyle);
  const refContextText = formatReferenceContextsForPrompt(req.referenceContexts);

  const systemInstruction = req.toneOnly && activeStyleRule
    ? [
        'あなたは日本語の文章表現・文体・学術表記の専門編集者です。',
        `入力されたブロック構造（ブロック数・見出し・コード・区切り線・箇条書きの順序と階層）および事実内容は保持したまま、以下の指定に合わせて各テキストブロックの文体・フォーマル度・情報密度・専門性・言い切り度・文末表現・句読点ルールを厳密に変換・調整してください。\n${activeStyleRule}`,
        'blocks配列と変更点まとめ (summaryOfChanges) を返してください。',
      ].join('\n')
    : [
        isMemo
          ? 'あなたは構造化メモの編集者です。入力ブロック全体を見直し、簡潔な箇条書きメモ（bullet/numbered/todo）と見出しH2/H3・インデント（indent:0〜3）に整理してください。冗長な文章にはせず、要点が瞬時に把握できるメモ形式に保ってください。'
          : `あなたはプロの構成編集者です。ユーザーがこれまでに入力したドキュメント全体のブロックを見直し、文章の流れ・表記統一・階層構造（見出しH2/H3・段落・箇条書き）を最適化して再構築してください。${activeStyleRule ? `\n${activeStyleRule}` : ''}`,
        goalGuide ? `メモのゴール方針:\n${goalGuide}` : '',
        'ルール:',
        '1. 著者の主張・事実・コードブロックの内容は失わず、文脈の重複や口語表現を整える。',
        '2. 見出しが不足している場合は適切な H2/H3 見出しブロックを補い、関連する箇条書きは必要に応じて indent (0〜3) を付けて階層化する。',
        '3. 空ブロックや意味のない重複ブロックは整理し、ブロック配列 (blocks) と変更点の要約 (summaryOfChanges) を返す。',
      ]
        .filter(Boolean)
        .join('\n');

  const userPrompt = [
    `タイトル: ${req.documentTitle || '無題'}`,
    `スタイル: ${resolveStyleGuide(req.writingStyle)}`,
    refContextText ? `\n[添付・前後文脈資料]\n${refContextText}` : '',
    '',
    '現在のブロック一覧:',
    req.blocks
      .map(
        (b, idx) =>
          `[${idx + 1}] type=${b.type} indent=${b.indent ?? 0}: ${b.content}`
      )
      .join('\n'),
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await createInteractionWithFastFallback(
    ai,
    {
      model,
      system_instruction: systemInstruction,
      input: userPrompt,
      store: false,
      response_format: RESTRUCTURED_BLOCKS_RESPONSE_FORMAT,
    },
    'low',
    4096,
    LONG_TIMEOUT_MS,
    true,
    signal
  );

  const parsed = parseJsonResponse<{
    blocks: unknown;
    summaryOfChanges: string;
  }>(extractTextFromInteraction(interaction));

  return {
    blocks: normalizeRestructuredBlocks(parsed.blocks),
    summaryOfChanges:
      parsed.summaryOfChanges || '全体の文章表現と階層構造を整理しました。',
    mode: 'gemini',
  };
}

export async function memoToProseWithGemini(
  apiKey: string,
  req: MemoToProseRequest,
  signal?: AbortSignal
): Promise<MemoToProseResponse> {
  const ai = getClient(apiKey, LONG_TIMEOUT_MS);
  const model = resolveModel(req.model);

  const styleProfileGuide = formatStyleProfileGuide(req.styleProfile);
  const toneGuide = req.toneLevel ? TONE_GUIDES[req.toneLevel] : null;
  const goalGuide = formatGoalForPrompt(req.goal, req.writingStyle);
  const refContextText = formatReferenceContextsForPrompt(req.referenceContexts);

  const systemInstruction = [
    'あなたはプロの編集者兼ライターです。構造化された箇条書きメモをもとに、読者が読みやすい自然な日本語の「文章モード（段落ベース）」へ変換してください。',
    `目標スタイル: ${resolveStyleGuide(req.writingStyle)}`,
    styleProfileGuide
      ? styleProfileGuide
      : toneGuide
        ? `敬語レベル・文末表現: ${toneGuide}`
        : '',
    goalGuide ? `メモのゴール方針:\n${goalGuide}` : '',
    'ルール:',
    '1. 元のメモに含まれる事実・論点・数値・ニュアンスを一切落とさない。',
    '2. 見出し（heading1/heading2/heading3）、引用、コールアウト、コードブロックは構成として活かしながら、箇条書きメモ（bullet/numbered）のまとまりを自然な接続詞を含む段落（paragraph）ブロックへ滑らかに文章化する（必要な箇所のみ箇条書きを残してもよい）。',
    '3. 段落ごとにユーザーが後から編集しやすいよう、適切な粒度（1論点＝1段落）の blocks 配列として返す。',
  ]
    .filter(Boolean)
    .join('\n');

  const userPrompt = [
    `タイトル: ${req.documentTitle || '無題'}`,
    refContextText ? `\n[添付・前後文脈資料（前後の接続や用語統一用）]\n${refContextText}` : '',
    '',
    '変換元のメモブロック一覧:',
    req.blocks
      .map(
        (b, idx) =>
          `[${idx + 1}] type=${b.type} indent=${b.indent ?? 0}: ${b.content}`
      )
      .join('\n'),
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await createInteractionWithFastFallback(
    ai,
    {
      model,
      system_instruction: systemInstruction,
      input: userPrompt,
      store: false,
      response_format: RESTRUCTURED_BLOCKS_RESPONSE_FORMAT,
    },
    'low',
    4096,
    LONG_TIMEOUT_MS,
    true,
    signal
  );

  const parsed = parseJsonResponse<{
    blocks: unknown;
    summaryOfChanges: string;
  }>(extractTextFromInteraction(interaction));

  return {
    blocks: normalizeRestructuredBlocks(parsed.blocks),
    summaryOfChanges:
      parsed.summaryOfChanges || '箇条書きメモを自然な文章構成へ変換しました。',
    mode: 'gemini',
  };
}

export async function brainstormOutlineWithGemini(
  apiKey: string,
  req: BrainstormOutlineRequest,
  signal?: AbortSignal
): Promise<BrainstormOutlineResponse> {
  const ai = getClient(apiKey, LONG_TIMEOUT_MS);
  const model = resolveModel(req.model);
  const brainstormMode = req.brainstormMode ?? 'starter';
  const goalGuide = formatGoalForPrompt(req.documentGoal, req.writingStyle);
  const refContextText = formatReferenceContextsForPrompt(req.referenceContexts);

  const systemInstruction =
    brainstormMode === 'unstuck'
      ? [
          'あなたは大学の研究指導・執筆相談に長けたブレインストーム相談パートナーAIです。',
          'ユーザーが文章やメモを書いている途中で行き詰まっています。これまでの既存メモ・本文・添付資料を踏まえて、「次の展開の選択肢・掘り下げる視点・反論/比較アイデア・橋渡しメモ」を提案してください。',
          'ルール:',
          '1. themeSummary: 現在の記述の良い点と、行き詰まりを突破する方向性を1〜2文で示す。',
          '2. brainstormAngles: 詰まりを解消する発想転換の切り口を3〜4個、短い案として返す。',
          '3. sections: 3〜4個の提案ブロック（level: 2または3、title: 見出しや展開案、guidingQuestions: 思考を促す問い1〜2個、starterBullets: そのまま本文へ挿入して続けられるメモ種2〜3個）。',
          '4. 既存内容と重複せず、先へ進むための具体的な足場を提供すること。',
        ].join('\n')
      : [
          'あなたは大学の研究・論文指導や構成設計に長けた思考パートナーAIです。',
          'ユーザーがこれから書きたいテーマ・背景メモ・添付資料をもとに、最初のブレインストームのきっかけとなる「構造化目次＋各章の問いかけ＋書き出しメモ種」を提案してください。',
          'ルール:',
          '1. themeSummary: テーマの整理と書き出しの方向性を1〜2文で示す。',
          '2. brainstormAngles: 発想を広げる切り口を3〜4個、短い箇条書きで返す。',
          '3. sections: 3〜5個のセクション（level: 2または3、title: 見出し名、guidingQuestions: 考えるきっかけとなる問いを1〜2個、starterBullets: そのままメモへ挿入できる書き出し用の短い箇条書きを2〜3個）。',
          '4. 内容はユーザーのテーマと目標スタイルに最適化し、大学生・研究者がすぐ手を動かせる具体性を持たせる。',
        ].join('\n');

  const contextLimit = brainstormMode === 'unstuck' ? 20 : 10;
  const contextChars = brainstormMode === 'unstuck' ? 300 : 200;
  const userPrompt = [
    `タイトル: ${req.documentTitle || '無題'}`,
    `スタイル: ${resolveStyleGuide(req.writingStyle)}`,
    brainstormMode === 'unstuck'
      ? `詰まっている点・相談したいこと: ${req.topic || '次の展開・案出し'}`
      : `書くべきテーマ・内容: ${req.topic || req.documentTitle || '未定'}`,
    req.goal ? `目的・想定読者: ${req.goal}` : '',
    goalGuide ? `[ドキュメントのゴール]\n${goalGuide}` : '',
    refContextText ? `[添付・前後文脈資料]\n${refContextText}` : '',
    req.blocks && req.blocks.length > 0
      ? `現在書かれているメモ・本文:\n${formatBlocksForPrompt(req.blocks, contextLimit, contextChars)}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await createInteractionWithFastFallback(
    ai,
    {
      model,
      system_instruction: systemInstruction,
      input: userPrompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            themeSummary: { type: 'string' },
            brainstormAngles: {
              type: 'array',
              items: { type: 'string' },
            },
            sections: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  level: { type: 'number', enum: [2, 3] },
                  title: { type: 'string' },
                  guidingQuestions: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                  starterBullets: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                },
                required: ['level', 'title', 'guidingQuestions', 'starterBullets'],
              },
            },
          },
          required: ['themeSummary', 'brainstormAngles', 'sections'],
        },
      },
    },
    'low',
    2048,
    LONG_TIMEOUT_MS,
    true,
    signal
  );

  const parsed = parseJsonResponse<{
    themeSummary: string;
    brainstormAngles: string[];
    sections: Array<{
      level: number;
      title: string;
      guidingQuestions: string[];
      starterBullets: string[];
    }>;
  }>(extractTextFromInteraction(interaction));

  const sections: BrainstormSection[] = (
    Array.isArray(parsed.sections) ? parsed.sections : []
  )
    .filter((s) => s && typeof s.title === 'string' && s.title.trim())
    .slice(0, 6)
    .map((s) => ({
      level: s.level === 3 ? 3 : 2,
      title: s.title.trim(),
      guidingQuestions: Array.isArray(s.guidingQuestions)
        ? s.guidingQuestions.filter((q) => typeof q === 'string' && q.trim()).slice(0, 3)
        : [],
      starterBullets: Array.isArray(s.starterBullets)
        ? s.starterBullets.filter((b) => typeof b === 'string' && b.trim()).slice(0, 4)
        : [],
    }));

  return {
    topic: req.topic.trim() || req.documentTitle || '新規テーマ',
    themeSummary:
      parsed.themeSummary || '書くべき内容を分解し、ブレスト用の構成案を作成しました。',
    brainstormAngles: Array.isArray(parsed.brainstormAngles)
      ? parsed.brainstormAngles.filter((a) => typeof a === 'string' && a.trim()).slice(0, 5)
      : [],
    sections,
    mode: 'gemini',
  };
}

const VALID_ADVICE_CATEGORIES = new Set<AdviceCategory>([
  'direction',
  'reasoning',
  'research',
  'next_step',
  'perspective',
]);

function normalizeAdviceCategory(raw: unknown): AdviceCategory {
  if (typeof raw === 'string' && VALID_ADVICE_CATEGORIES.has(raw as AdviceCategory)) {
    return raw as AdviceCategory;
  }
  return 'direction';
}

export async function adviseDocumentWithGemini(
  apiKey: string,
  req: AdviseDocumentRequest,
  signal?: AbortSignal
): Promise<AdviseDocumentResponse> {
  const ai = getClient(apiKey, LONG_TIMEOUT_MS);
  const model = resolveModel(req.model);
  const useSearch = req.useGoogleSearch !== false;
  const thinkingLevel: ThinkingLevelOpt = req.deepReasoning ? 'high' : 'medium';
  const goalGuide = formatGoalForPrompt(req.goal, req.writingStyle);
  const refContextText = formatReferenceContextsForPrompt(req.referenceContexts);
  const concernText = req.concern?.trim() ?? '';

  const systemInstruction = [
    'あなたは「文章の修正」にとどまらず、深い推論とWeb検索を活用してユーザーの思考・悩み・意思決定を伴走支援する統合型AIメンター／リサーチアドバイザーです。',
    '役割:',
    '1. ユーザーのメモ・本文・メモのゴール・添付された前後文脈/PDF資料・そして相談された悩みを統合的に読み解き、表面的な誤字修正ではなく「考えの方向性・判断基準・論理の飛躍・見落としがちな視点・Web検索に基づく最新動向や比較知見」を助言する。',
    '2. 相談内容（concern）が空の場合は、現在の本文・ゴール・前後資料から「著者が今まさに迷っていそうな点／次に決断・検証すべき核心」を先読みして診断し、アドバイスを提示する。',
    '3. Web検索ツールが有効で外部知見・最新事例・定義・比較データを確認すべき場合は積極的にGoogle検索を行い、推測で語らず検索で得た事実や出典を踏まえて助言する。',
    '4. 出力は必ずJSON形式とし、以下の構造を返す:',
    '   - empathyAndDiagnosis: ユーザーの状況・悩みの核心への共感と的確な見立て（2〜3文）',
    '   - items: 3〜4件の実践的アドバイス配列。各要素は { id, category("direction"|"reasoning"|"research"|"perspective"|"next_step"), title, advice(具体的助言), rationale(なぜそう言えるかの推論・根拠), suggestedMemoMarkdown(任意: そのままメモ欄に追記できる箇条書き等) }',
    '   - followUpQuestions: 思考をさらに深めるための問いかけ2〜3件',
  ].join('\n');

  const userPrompt = [
    `ドキュメントタイトル: ${req.documentTitle || '無題'}`,
    `執筆スタイル: ${resolveStyleGuide(req.writingStyle)}`,
    goalGuide ? `\n[メモのゴール・前提]\n${goalGuide}` : '',
    refContextText ? `\n[添付・前後文脈資料]\n${refContextText}` : '',
    req.previousAdviceSummary
      ? `\n[前回のアドバイス要約（重複を避け一歩先を提案）]\n${req.previousAdviceSummary}`
      : '',
    '',
    concernText
      ? `ユーザーからの悩み・相談内容:\n${concernText}`
      : 'ユーザーからの相談内容: （指定なし：本文とゴールから、今最も迷いやすい論点・次の一手を先読みして助言してください）',
    '',
    '現在の本文ブロック一覧:',
    formatBlocksForPrompt(req.blocks),
  ]
    .filter(Boolean)
    .join('\n');

  const responseSchema = {
    type: 'text' as const,
    mime_type: 'application/json' as const,
    schema: {
      type: 'object',
      properties: {
        empathyAndDiagnosis: { type: 'string' },
        items: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              category: {
                type: 'string',
                enum: ['direction', 'reasoning', 'research', 'next_step', 'perspective'],
              },
              title: { type: 'string' },
              advice: { type: 'string' },
              rationale: { type: 'string' },
              suggestedMemoMarkdown: { type: 'string' },
            },
            required: ['id', 'category', 'title', 'advice', 'rationale'],
          },
        },
        followUpQuestions: {
          type: 'array',
          items: { type: 'string' },
        },
      },
      required: ['empathyAndDiagnosis', 'items', 'followUpQuestions'],
    },
  };

  let interaction;
  try {
    interaction = await createInteractionWithFastFallback(
      ai,
      {
        model,
        system_instruction: systemInstruction,
        input: userPrompt,
        store: false,
        tools: useSearch ? [{ type: 'google_search' }] : undefined,
        response_format: responseSchema,
      },
      thinkingLevel,
      4096,
      LONG_TIMEOUT_MS,
      true,
      signal,
      'auto'
    );
  } catch (err) {
    if (isAbortLikeError(err, signal)) {
      throw signal?.aborted ? createAbortError() : err;
    }
    const formatted = formatGeminiError(err, model);
    if (
      formatted.statusCode === 401 ||
      formatted.statusCode === 429 ||
      formatted.statusCode === 503 ||
      formatted.statusCode === 504
    ) {
      throw err;
    }
    interaction = await createInteractionWithFastFallback(
      ai,
      {
        model,
        system_instruction:
          systemInstruction +
          '\n注意: 他の説明文やマークダウン装飾は書かず、有効なJSONオブジェクトのみを返してください。',
        input: userPrompt,
        store: false,
        tools: useSearch ? [{ type: 'google_search' }] : undefined,
      },
      thinkingLevel,
      4096,
      LONG_TIMEOUT_MS,
      true,
      signal,
      'auto'
    );
  }

  const parsed = parseJsonResponse<{
    empathyAndDiagnosis: string;
    items: Array<{
      id?: string;
      category?: string;
      title: string;
      advice: string;
      rationale: string;
      suggestedMemoMarkdown?: string;
    }>;
    followUpQuestions?: string[];
  }>(extractTextFromInteraction(interaction));

  const citations = extractCitationsFromSteps(interaction.steps);
  const searchQueries = extractSearchQueriesFromSteps(interaction.steps);
  const reasoningSummary = extractThoughtSummaryFromSteps(interaction.steps);

  const uniqueSources: AdviceSource[] = [];
  const seenUrls = new Set<string>();
  for (const c of citations) {
    if (!seenUrls.has(c.url)) {
      seenUrls.add(c.url);
      uniqueSources.push(c);
    }
  }

  const items: AdviceActionItem[] = (
    Array.isArray(parsed.items) ? parsed.items : []
  )
    .filter((it) => it && typeof it.title === 'string' && typeof it.advice === 'string')
    .slice(0, 5)
    .map((it, idx) => ({
      id: it.id || `adv-${idx + 1}`,
      category: normalizeAdviceCategory(it.category),
      title: it.title.trim(),
      advice: it.advice.trim(),
      rationale: (it.rationale || '').trim(),
      suggestedMemoMarkdown: it.suggestedMemoMarkdown?.trim() || undefined,
    }));

  return {
    concern: concernText || '現在のメモ内容に対する総合診断・次の方向性',
    empathyAndDiagnosis:
      parsed.empathyAndDiagnosis ||
      '現在の記述とゴールを踏まえて、考えを深めるための視点を整理しました。',
    reasoningSummary,
    usedSearch: useSearch && (searchQueries.length > 0 || uniqueSources.length > 0),
    searchQueries: searchQueries.length > 0 ? searchQueries : undefined,
    items,
    followUpQuestions: Array.isArray(parsed.followUpQuestions)
      ? parsed.followUpQuestions
          .filter((q) => typeof q === 'string' && q.trim())
          .slice(0, 4)
      : [],
    sources: uniqueSources.slice(0, 8),
    mode: 'gemini',
    model,
  };
}

export async function extractPdfContextWithGemini(
  apiKey: string,
  req: ExtractPdfContextRequest,
  signal?: AbortSignal
): Promise<ExtractPdfContextResponse> {
  const ai = getClient(apiKey, LONG_TIMEOUT_MS);
  const model = resolveModel(req.model);

  const systemInstruction = [
    'あなたはPDF資料を文脈参照用の構造化Markdownへ正確に文字起こし・整理するドキュメント解析アシスタントです。',
    '添付されたPDFファイルを読み取り、元の見出し構造・重要な箇条書き・数値・図表の要点を保ったまま日本語（または原文言語）のMarkdownに整理してください。',
    'また、全体の概要を2〜3文の summary として出力してください。',
  ].join('\n');

  const interaction = await createInteractionWithFastFallback(
    ai,
    {
      model,
      system_instruction: systemInstruction,
      input: [
        {
          type: 'document',
          mime_type: 'application/pdf',
          data: req.base64Data,
        },
        {
          type: 'text',
          text: `ファイル名「${req.fileName}」の内容を、文章執筆の前後文脈・参考資料として参照しやすい構造化Markdownへ抽出してください。`,
        },
      ],
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            summary: { type: 'string' },
            extractedMarkdown: { type: 'string' },
          },
          required: ['summary', 'extractedMarkdown'],
        },
      },
    },
    'low',
    8192,
    LONG_TIMEOUT_MS,
    true,
    signal
  );

  const parsed = parseJsonResponse<{
    summary: string;
    extractedMarkdown: string;
  }>(extractTextFromInteraction(interaction));

  const md = (parsed.extractedMarkdown || '').trim().slice(0, 25_000);
  return {
    summary: (parsed.summary || `${req.fileName} のPDF内容を読み込みました。`).trim(),
    extractedMarkdown: md,
    mode: 'gemini',
  };
}

export async function transcribeAudioWithGemini(
  apiKey: string,
  req: TranscribeAudioRequest,
  signal?: AbortSignal
): Promise<TranscribeAudioResponse> {
  const ai = getClient(apiKey, LONG_TIMEOUT_MS);
  const transcribeModel = 'gemini-3.5-transcribe';
  const fallbackModel = resolveModel(req.model);

  const hintParts = [
    req.documentTitle ? `ドキュメントタイトル: ${req.documentTitle}` : '',
    req.goal?.customText ? `メモのゴール: ${req.goal.customText}` : '',
    req.contextHint ? `直前の文脈: ${req.contextHint.slice(0, 300)}` : '',
  ].filter(Boolean);

  const promptText = [
    '音声を日本語のテキストへ正確に文字起こししてください。フィラー（「えーと」「あの」など）の過剰な繰り返しは自然な範囲で整えつつ、話者の意図や専門用語を忠実に書き起こしてください。文字起こし結果のテキストのみを返してください。',
    hintParts.length > 0 ? `\n参考文脈:\n${hintParts.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const reqOpts = {
    retries: { strategy: 'none' as const },
    timeout_ms: LONG_TIMEOUT_MS,
    ...(signal ? { signal } : {}),
  };

  try {
    const interaction = await ai.interactions.create(
      {
        model: transcribeModel,
        input: [
          {
            type: 'audio',
            mime_type: req.mimeType || 'audio/webm',
            data: req.base64Data,
          },
          {
            type: 'text',
            text: promptText,
          },
        ],
        store: false,
      },
      reqOpts
    );
    const text = extractTextFromInteraction(interaction).trim();
    if (text) {
      return { text, mode: 'gemini', usedModel: transcribeModel };
    }
  } catch (err) {
    if (isAbortLikeError(err, signal)) {
      throw signal?.aborted ? createAbortError() : err;
    }
    const formatted = formatGeminiError(err, transcribeModel);
    if (
      formatted.statusCode === 401 ||
      formatted.statusCode === 429
    ) {
      throw err;
    }
    console.warn(
      `[Audio Transcribe Fallback] ${transcribeModel} -> ${fallbackModel}`,
      err
    );
  }

  const fallbackInteraction = await createInteractionWithFastFallback(
    ai,
    {
      model: fallbackModel,
      input: [
        {
          type: 'audio',
          mime_type: req.mimeType || 'audio/webm',
          data: req.base64Data,
        },
        {
          type: 'text',
          text: promptText,
        },
      ],
      store: false,
    },
    'minimal',
    2048,
    LONG_TIMEOUT_MS,
    true,
    signal
  );

  return {
    text: extractTextFromInteraction(fallbackInteraction).trim(),
    mode: 'gemini',
    usedModel: fallbackModel,
  };
}
