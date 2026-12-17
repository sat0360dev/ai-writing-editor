import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ApiClientError,
  adviseDocumentApi,
  analyzeDocumentApi,
  brainstormOutlineApi,
  extractPdfContextApi,
  memoToProseApi,
  researchExamplesApi,
  restructureDocumentApi,
  syncBlocksBatchApi,
  transcribeAudioApi,
  type ReferenceContextInput,
  type RestructuredBlockInput,
} from '../services/aiClient';
import {
  RpmScheduler,
  getFallbackModelsFor429,
  getPresetTimings,
  getRecommendedMaxRpm,
} from '../services/rpmLimiter';
import type {
  Block,
  BrainstormMode,
  BrainstormOutline,
  CommittedBlockInput,
  ContextRole,
  DocumentAdvice,
  DocumentAnalysis,
  DocumentData,
  EditLogEntry,
  EditorSettings,
  ReferenceContextItem,
  StyleProfile,
} from '../types/editor';
import { selectContextAwareBatch } from '../utils/contextBatching';
import { prepareAudioBlobForGemini } from '../utils/audioWavEncoder';
import {
  arrayBufferToBase64,
  extractPdfTextFallback,
} from '../utils/pdfFallback';
import { evaluateRestructureRetention } from '../utils/restructureGuard';
import { getVoiceChunkConfig } from '../utils/voiceChunkPolicy';
import { createId } from '../utils/sampleDocs';
import { deriveToneLevelFromProfile } from '../utils/styleProfile';
import {
  isLikelyIncompleteJapaneseUtterance,
  isRetryableAudioError,
} from '../utils/voiceTranscriptGuard';
import { getActiveDocBlocks, type UpdateHistoryOptions } from './useDocuments';

export interface FailedAudioChunkInfo {
  id: string;
  recordedAt: string;
  sizeBytes: number;
  mimeType: string;
  error: string;
  retries: number;
}

export interface RpmWaitInfo {
  reason: 'batching' | 'rpm' | 'cooldown';
  remainingSec: number;
  usedRpm: number;
  maxRpm: number;
  model: string;
  queuedCount: number;
  targetAt: number;
}

interface UseAiSyncQueueParams {
  activeDoc: DocumentData;
  activeBlockId: string | null;
  settings: EditorSettings;
  isVoiceActive?: boolean;
  deferAiSyncDuringVoice?: boolean;
  updateDocument: (
    docId: string,
    updater: (doc: DocumentData) => DocumentData,
    historyOpt?: UpdateHistoryOptions
  ) => void;
  setDocumentAnalysis: (docId: string, analysis: DocumentAnalysis) => void;
  setDocumentBrainstorm: (
    docId: string,
    outline: BrainstormOutline | null
  ) => void;
  setDocumentExamples: (
    docId: string,
    examples: DocumentData['examples'],
    mode: 'gemini' | 'demo'
  ) => void;
  appendEditLog: (docId: string, log: EditLogEntry) => void;
  applyRestructuredBlocks: (
    docId: string,
    blocks: RestructuredBlockInput[],
    summary: string
  ) => void;
  setProseBlocks: (
    docId: string,
    blocks: RestructuredBlockInput[],
    sourceSig: string
  ) => void;
  appendDocumentAdvice: (docId: string, advice: DocumentAdvice) => void;
  addReferenceContext: (
    docId: string,
    item: Omit<ReferenceContextItem, 'id' | 'addedAt'>
  ) => string;
  updateReferenceContext?: (
    docId: string,
    ctxId: string,
    patch: Partial<
      Pick<ReferenceContextItem, 'role' | 'enabled' | 'content' | 'name' | 'summary'>
    >
  ) => void;
}

function getEnabledReferenceContexts(
  doc: DocumentData
): ReferenceContextInput[] {
  return (doc.referenceContexts ?? [])
    .filter((c) => c.enabled && c.content.trim().length > 0)
    .map((c) => ({
      name: c.name,
      fileType: c.fileType,
      role: c.role,
      content: c.content,
    }));
}

function mapDocWithModeBlocks(
  doc: DocumentData,
  mode: DocumentData['editorMode'],
  updater: (blocks: Block[]) => Block[]
): DocumentData {
  if (mode === 'prose') {
    return { ...doc, proseBlocks: updater(doc.proseBlocks) };
  }
  return { ...doc, blocks: updater(doc.blocks) };
}

function getCommittedInputs(blocks: Block[]): CommittedBlockInput[] {
  return blocks
    .filter(
      (b) =>
        b.status !== 'editing' &&
        b.content.trim().length > 0 &&
        b.type !== 'divider'
    )
    .map((b) => ({
      id: b.id,
      type: b.type,
      content: b.content,
      checked: b.checked,
      indent: b.indent,
    }));
}

function buildContentSignature(doc: DocumentData, committed: CommittedBlockInput[]): string {
  const goalSig = doc.goal
    ? `${doc.goal.preset}:${doc.goal.customText}`
    : 'auto:';
  const refSig = (doc.referenceContexts ?? [])
    .filter((c) => c.enabled)
    .map((c) => `${c.id}:${c.role}:${c.content.length}`)
    .join(',');
  return `${doc.id}::${doc.editorMode}::${doc.title}::${doc.writingStyle}::${goalSig}::${refSig}::${committed
    .map((b) => `${b.id}:${b.type}:${b.indent ?? 0}:${b.content}`)
    .join('|')}`;
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

export function useAiSyncQueue({
  activeDoc,
  activeBlockId,
  settings,
  isVoiceActive = false,
  deferAiSyncDuringVoice = true,
  updateDocument,
  setDocumentAnalysis,
  setDocumentBrainstorm,
  setDocumentExamples,
  appendEditLog,
  applyRestructuredBlocks,
  setProseBlocks,
  appendDocumentAdvice,
  addReferenceContext,
  updateReferenceContext,
}: UseAiSyncQueueParams) {
  const [syncingBlockId, setSyncingBlockId] = useState<string | null>(null);
  const [syncingCount, setSyncingCount] = useState(0);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isResearching, setIsResearching] = useState(false);
  const [isRestructuring, setIsRestructuring] = useState(false);
  const [isConvertingProse, setIsConvertingProse] = useState(false);
  const [isBrainstorming, setIsBrainstorming] = useState(false);
  const [isAdvising, setIsAdvising] = useState(false);
  const [isExtractingPdf, setIsExtractingPdf] = useState(false);
  const [isTranscribingAudio, setIsTranscribingAudio] = useState(false);
  const [queuedAudioCount, setQueuedAudioCount] = useState(0);
  const [audioWaitSec, setAudioWaitSec] = useState(0);
  const [transcribedChunkCount, setTranscribedChunkCount] = useState(0);
  const [failedAudioChunks, setFailedAudioChunks] = useState<FailedAudioChunkInfo[]>([]);
  const [lastError, setLastError] = useState<string | null>(null);
  const [isRateLimited, setIsRateLimited] = useState(false);
  const [rpmWaitInfo, setRpmWaitInfo] = useState<RpmWaitInfo | null>(null);

  const activeDocRef = useRef(activeDoc);
  activeDocRef.current = activeDoc;
  const activeBlockIdRef = useRef(activeBlockId);
  activeBlockIdRef.current = activeBlockId;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const isVoiceActiveRef = useRef(isVoiceActive);
  isVoiceActiveRef.current = isVoiceActive;
  const deferAiSyncDuringVoiceRef = useRef(deferAiSyncDuringVoice);
  deferAiSyncDuringVoiceRef.current = deferAiSyncDuringVoice;
  const isTranscribingAudioRef = useRef(isTranscribingAudio);
  isTranscribingAudioRef.current = isTranscribingAudio;
  const queuedAudioCountRef = useRef(queuedAudioCount);
  queuedAudioCountRef.current = queuedAudioCount;

  const rpmSchedulerRef = useRef(new RpmScheduler());
  const isSyncingBlockRef = useRef(false);
  const batchTimerRef = useRef<number | null>(null);
  const analyzeTimerRef = useRef<number | null>(null);
  const restructureTimerRef = useRef<number | null>(null);
  const runRestructureRef = useRef<((opts?: { auto?: boolean }) => Promise<void>) | null>(null);
  const audioTimerRef = useRef<number | null>(null);
  const audioCountdownRef = useRef<number | null>(null);
  const audioQueueRef = useRef<
    Array<{
      id: string;
      recordedAt: string;
      blob: Blob;
      onTranscribed: (text: string) => void;
      retries: number;
    }>
  >([]);
  const failedAudioMapRef = useRef<
    Map<
      string,
      {
        id: string;
        recordedAt: string;
        blob: Blob;
        onTranscribed: (text: string) => void;
        retries: number;
        error: string;
      }
    >
  >(new Map());
  const isProcessingAudioRef = useRef(false);
  const syncAbortRef = useRef<AbortController | null>(null);
  const analysisAbortRef = useRef<AbortController | null>(null);
  const restructureAbortRef = useRef<AbortController | null>(null);
  const proseAbortRef = useRef<AbortController | null>(null);
  const brainstormAbortRef = useRef<AbortController | null>(null);
  const adviceAbortRef = useRef<AbortController | null>(null);
  const lastAnalyzedSigRef = useRef<string>('');
  const consecutive503Ref = useRef(0);
  const syncedSinceRestructureRef = useRef(0);

  const isGeminiModeActive = useCallback(() => {
    const s = settingsRef.current;
    return !s.forceDemoMode && Boolean(s.apiKey.trim());
  }, []);

  const getEffectiveSyncModel = useCallback(() => {
    const s = settingsRef.current;
    return s.syncModel === 'same' ? s.model : s.syncModel;
  }, []);

  const getEffectiveMaxRpm = useCallback((model: string) => {
    const s = settingsRef.current;
    if (s.customMaxRpm && s.customMaxRpm > 0) {
      return s.customMaxRpm;
    }
    return getRecommendedMaxRpm(model, s.rateLimitPreset);
  }, []);

  const tryAcquireRpm = useCallback(
    (model: string, actionLabel: string): boolean => {
      if (!isGeminiModeActive()) return true;
      const maxRpm = getEffectiveMaxRpm(model);
      // Explicit user actions allow bursts within the rolling 60s maxRpm window
      // without artificial smooth-spacing pauses, while strictly respecting 429 cooldowns.
      const waitMs = rpmSchedulerRef.current.getWaitMs(
        model,
        maxRpm,
        Date.now(),
        false
      );
      if (waitMs > 0) {
        setLastError(
          `API上限（RPM）保護のため、${Math.ceil(
            waitMs / 1000
          )}秒後に${actionLabel}を実行できます。`
        );
        return false;
      }
      rpmSchedulerRef.current.recordRequest(model);
      return true;
    },
    [getEffectiveMaxRpm, isGeminiModeActive]
  );

  const handleAiRequestError = useCallback(
    (err: unknown, model: string, fallbackMessage: string) => {
      if (isAbortError(err)) return;
      if (
        err instanceof ApiClientError &&
        (err.status === 429 || err.status === 503)
      ) {
        const retrySec = err.retryAfterSec ?? (err.status === 503 ? 12 : 35);
        rpmSchedulerRef.current.setCooldown(model, retrySec);
        if (err.status === 429) setIsRateLimited(true);
      }
      setLastError(err instanceof Error ? err.message : fallbackMessage);
    },
    []
  );

  useEffect(() => {
    if (!rpmWaitInfo) return undefined;
    const interval = window.setInterval(() => {
      setRpmWaitInfo((curr) => {
        if (!curr) return null;
        const remainingSec = Math.max(0, Math.ceil((curr.targetAt - Date.now()) / 1000));
        if (remainingSec <= 0 && curr.reason !== 'cooldown') {
          return { ...curr, remainingSec: 0 };
        }
        return { ...curr, remainingSec };
      });
    }, 500);
    return () => window.clearInterval(interval);
  }, [Boolean(rpmWaitInfo)]);

  const runAnalysisAndResearch = useCallback(
    async (
      docSnapshot: DocumentData,
      options?: {
        customQuery?: string;
        force?: boolean;
        structureAfterAnalysis?: boolean;
      }
    ) => {
      const modeBlocks = getActiveDocBlocks(docSnapshot);
      const committed = getCommittedInputs(modeBlocks);
      if (committed.length === 0) return;

      const hasRawVoiceInSnapshot = modeBlocks.some(
        (b) => b.voiceRawPending && b.content.trim().length > 0
      );
      const sig = buildContentSignature(docSnapshot, committed);
      if (
        !options?.force &&
        !options?.customQuery &&
        !(hasRawVoiceInSnapshot && options?.structureAfterAnalysis !== false) &&
        sig === lastAnalyzedSigRef.current
      ) {
        return;
      }

      const s = settingsRef.current;
      const timings = getPresetTimings(s.rateLimitPreset);
      const analysisModel = s.model;
      const maxRpm = getEffectiveMaxRpm(analysisModel);
      const useGemini = isGeminiModeActive();

      const enforceSpacing = !options?.force && timings.enforceSmoothSpacing;

      if (useGemini) {
        const waitMs = rpmSchedulerRef.current.getWaitMs(
          analysisModel,
          maxRpm,
          Date.now(),
          enforceSpacing
        );
        if (waitMs > 0) {
          if (analyzeTimerRef.current) {
            window.clearTimeout(analyzeTimerRef.current);
          }
          const snap = rpmSchedulerRef.current.getStatus(
            analysisModel,
            maxRpm,
            Date.now(),
            enforceSpacing
          );
          setRpmWaitInfo({
            reason: snap.cooldownMs > 0 ? 'cooldown' : 'rpm',
            remainingSec: Math.ceil(waitMs / 1000),
            usedRpm: snap.usedInLastMinute,
            maxRpm: snap.maxRpm,
            model: analysisModel,
            queuedCount: 0,
            targetAt: Date.now() + waitMs,
          });
          analyzeTimerRef.current = window.setTimeout(() => {
            setRpmWaitInfo(null);
            void runAnalysisAndResearch(activeDocRef.current, options);
          }, waitMs + 50);
          return;
        }
      }

      analysisAbortRef.current?.abort();
      const controller = new AbortController();
      analysisAbortRef.current = controller;

      setIsAnalyzing(true);
      if (s.autoResearchWebOnSync || options?.customQuery) {
        setIsResearching(true);
      }
      setLastError(null);
      setIsRateLimited(false);

      try {
        if (useGemini) {
          rpmSchedulerRef.current.recordRequest(analysisModel);
        }

        const referenceContexts = getEnabledReferenceContexts(docSnapshot);
        const analysisRes = await analyzeDocumentApi(
          {
            documentTitle: docSnapshot.title,
            writingStyle: docSnapshot.writingStyle,
            editorMode: docSnapshot.editorMode,
            goal: docSnapshot.goal,
            referenceContexts,
            blocks: committed,
          },
          s,
          controller.signal
        );

        lastAnalyzedSigRef.current = sig;
        setDocumentAnalysis(docSnapshot.id, {
          ...analysisRes,
          analyzedAt: new Date().toISOString(),
        });
        setIsAnalyzing(false);

        const hasVoiceRawPendingNow = getActiveDocBlocks(
          activeDocRef.current
        ).some((b) => b.voiceRawPending && b.content.trim().length > 0);
        if (hasVoiceRawPendingNow && options?.structureAfterAnalysis !== false) {
          if (restructureTimerRef.current) {
            window.clearTimeout(restructureTimerRef.current);
          }
          restructureTimerRef.current = window.setTimeout(() => {
            void runRestructureRef.current?.({ auto: true });
          }, 120);
        }

        if (
          Array.isArray(analysisRes.quickExamples) &&
          analysisRes.quickExamples.length > 0 &&
          !options?.customQuery
        ) {
          setDocumentExamples(
            docSnapshot.id,
            analysisRes.quickExamples,
            analysisRes.mode
          );
        }

        if (s.autoResearchWebOnSync || options?.customQuery) {
          if (useGemini) {
            const searchWait = rpmSchedulerRef.current.getWaitMs(
              analysisModel,
              maxRpm,
              Date.now(),
              timings.enforceSmoothSpacing
            );
            if (searchWait > 0) {
              await new Promise((resolve) => window.setTimeout(resolve, searchWait));
            }
            rpmSchedulerRef.current.recordRequest(analysisModel);
          }

          const examplesRes = await researchExamplesApi(
            {
              documentTitle: docSnapshot.title,
              writingStyle: docSnapshot.writingStyle,
              goal: docSnapshot.goal,
              referenceContexts,
              blocks: committed,
              query: options?.customQuery,
            },
            s,
            controller.signal
          );

          setDocumentExamples(
            docSnapshot.id,
            examplesRes.examples,
            examplesRes.mode
          );
        }
      } catch (err) {
        if (!isAbortError(err)) {
          if (err instanceof ApiClientError && (err.status === 429 || err.status === 503)) {
            const retrySec = err.retryAfterSec ?? (err.status === 503 ? 12 : 35);
            rpmSchedulerRef.current.setCooldown(analysisModel, retrySec);
            if (err.status === 429) {
              setIsRateLimited(true);
            }
            setRpmWaitInfo({
              reason: 'cooldown',
              remainingSec: retrySec,
              usedRpm: maxRpm,
              maxRpm,
              model: analysisModel,
              queuedCount: 0,
              targetAt: Date.now() + retrySec * 1000,
            });
          }
          setLastError(
            err instanceof Error ? err.message : 'AI分析中にエラーが発生しました。'
          );
        }
      } finally {
        if (analysisAbortRef.current === controller) {
          analysisAbortRef.current = null;
        }
        setIsAnalyzing(false);
        setIsResearching(false);
      }
    },
    [getEffectiveMaxRpm, isGeminiModeActive, setDocumentAnalysis, setDocumentExamples]
  );

  const scheduleAnalysis = useCallback(
    (delayMs?: number) => {
      if (analyzeTimerRef.current) {
        window.clearTimeout(analyzeTimerRef.current);
      }
      const s = settingsRef.current;
      const timings = getPresetTimings(s.rateLimitPreset);
      const wait = isGeminiModeActive()
        ? delayMs ?? timings.analysisIdleMs
        : 600;
      analyzeTimerRef.current = window.setTimeout(() => {
        void runAnalysisAndResearch(activeDocRef.current);
      }, wait);
    },
    [isGeminiModeActive, runAnalysisAndResearch]
  );

  const runRestructure = useCallback(
    async (opts?: { auto?: boolean }) => {
      const doc = activeDocRef.current;
      const modeBlocks = getActiveDocBlocks(doc);
      const nonEmpty = modeBlocks
        .filter((b) => b.content.trim().length > 0 || b.type === 'divider')
        .map((b) => ({
          id: b.id,
          type: b.type,
          content: b.content,
          checked: b.checked,
          indent: b.indent,
          aiLocked: b.aiLocked,
          manuallyEdited: b.manuallyEdited,
          isNewUnstructured:
            !b.aiLocked &&
            !b.manuallyEdited &&
            (b.lastSyncedRevision === 0 || Boolean(b.voiceRawPending)),
        }));
      if (nonEmpty.length === 0) return;
      if (opts?.auto && activeBlockIdRef.current) return;

      const s = settingsRef.current;
      const model = s.model;
      if (isGeminiModeActive()) {
        const maxRpm = getEffectiveMaxRpm(model);
        const timings = getPresetTimings(s.rateLimitPreset);
        const enforceSpacing = Boolean(opts?.auto) && timings.enforceSmoothSpacing;
        const waitMs = rpmSchedulerRef.current.getWaitMs(
          model,
          maxRpm,
          Date.now(),
          enforceSpacing
        );
        if (waitMs > 0) {
          if (opts?.auto) {
            if (restructureTimerRef.current) {
              window.clearTimeout(restructureTimerRef.current);
            }
            restructureTimerRef.current = window.setTimeout(() => {
              void runRestructure({ auto: true });
            }, waitMs + 100);
            return;
          }
          setLastError(
            `API上限（RPM）保護のため、${Math.ceil(
              waitMs / 1000
            )}秒後に「全体見直し・構造化」を実行できます。`
          );
          return;
        }
        rpmSchedulerRef.current.recordRequest(model);
      }

      restructureAbortRef.current?.abort();
      const controller = new AbortController();
      restructureAbortRef.current = controller;

      setIsRestructuring(true);
      setLastError(null);

      try {
        const res = await restructureDocumentApi(
          {
            documentTitle: doc.title,
            writingStyle: doc.writingStyle,
            editorMode: doc.editorMode,
            toneLevel: doc.toneLevel,
            styleProfile: doc.styleProfile,
            goal: doc.goal,
            referenceContexts: getEnabledReferenceContexts(doc),
            blocks: nonEmpty,
          },
          s,
          controller.signal
        );
        syncedSinceRestructureRef.current = 0;
        if (res.blocks.length > 0) {
          const retention = evaluateRestructureRetention(nonEmpty, res.blocks);
          if (retention.status === 'severe_loss') {
            setLastError(
              `全体見直しで元の内容が大きく削減されたため（情報保持率 ${Math.round(
                retention.retentionRatio * 100
              )}%）、データ保護のため自動反映を中止しました。元の内容はそのまま保持されています。`
            );
            return;
          }
          const summarySuffix =
            retention.inputChars >= 120
              ? `・情報保持率 ${Math.round(retention.retentionRatio * 100)}%${
                  retention.status === 'low_retention'
                    ? '・差分は「見直し前に戻す」でいつでも復元可能'
                    : ''
                }`
              : '';
          applyRestructuredBlocks(
            doc.id,
            res.blocks,
            `${res.summaryOfChanges}${summarySuffix}`
          );
        }
      } catch (err) {
        handleAiRequestError(err, model, '全体の整形・構造化に失敗しました。');
      } finally {
        if (restructureAbortRef.current === controller) {
          restructureAbortRef.current = null;
        }
        setIsRestructuring(false);
      }
    },
    [
      applyRestructuredBlocks,
      getEffectiveMaxRpm,
      handleAiRequestError,
      isGeminiModeActive,
    ]
  );
  runRestructureRef.current = runRestructure;

  const processCommittedBatch = useCallback(async (options?: { forceIncludeIncomplete?: boolean }) => {
    if (isSyncingBlockRef.current) return;
    const doc = activeDocRef.current;
    const targetMode = doc.editorMode;
    const modeBlocks = getActiveDocBlocks(doc);
    const s = settingsRef.current;
    const timings = getPresetTimings(s.rateLimitPreset);
    const useGemini = isGeminiModeActive();
    const syncModel = getEffectiveSyncModel();
    const maxRpm = getEffectiveMaxRpm(syncModel);
    const isVoiceBusy = Boolean(
      isVoiceActiveRef.current ||
        isTranscribingAudioRef.current ||
        queuedAudioCountRef.current > 0
    );

    let allPendingBlocks = modeBlocks.filter(
      (b) =>
        (b.status === 'committed' || b.status === 'queued') &&
        !b.aiLocked &&
        !b.voiceRawPending &&
        b.id !== activeBlockIdRef.current &&
        b.content.trim().length >= 4 &&
        b.revision > b.lastSyncedRevision &&
        b.type !== 'divider'
    );

    if (
      isVoiceBusy &&
      !options?.forceIncludeIncomplete &&
      allPendingBlocks.length > 0
    ) {
      const lastPending = allPendingBlocks[allPendingBlocks.length - 1];
      if (isLikelyIncompleteJapaneseUtterance(lastPending.content)) {
        allPendingBlocks = allPendingBlocks.slice(0, -1);
      }
    }

    const readyBlocks = selectContextAwareBatch(
      modeBlocks,
      allPendingBlocks,
      timings.softBatchSize,
      timings.maxBatchSize
    );

    if (readyBlocks.length === 0) {
      setRpmWaitInfo(null);
      return;
    }

    if (useGemini) {
      const waitMs = rpmSchedulerRef.current.getWaitMs(
        syncModel,
        maxRpm,
        Date.now(),
        timings.enforceSmoothSpacing
      );
      if (waitMs > 0) {
        const snap = rpmSchedulerRef.current.getStatus(
          syncModel,
          maxRpm,
          Date.now(),
          timings.enforceSmoothSpacing
        );
        const reason = snap.cooldownMs > 0 ? 'cooldown' : 'rpm';
        setRpmWaitInfo({
          reason,
          remainingSec: Math.max(1, Math.ceil(waitMs / 1000)),
          usedRpm: snap.usedInLastMinute,
          maxRpm: snap.maxRpm,
          model: syncModel,
          queuedCount: readyBlocks.length,
          targetAt: Date.now() + waitMs,
        });
        if (batchTimerRef.current) {
          window.clearTimeout(batchTimerRef.current);
        }
        batchTimerRef.current = window.setTimeout(() => {
          void processCommittedBatch();
        }, waitMs + 80);
        return;
      }
    }

    setRpmWaitInfo(null);
    isSyncingBlockRef.current = true;
    setSyncingBlockId(readyBlocks[0].id);
    setSyncingCount(readyBlocks.length);
    setLastError(null);
    setIsRateLimited(false);

    const controller = new AbortController();
    syncAbortRef.current = controller;

    const sentMap = new Map(
      readyBlocks.map((b) => [
        b.id,
        { revision: b.revision, content: b.content, type: b.type },
      ])
    );
    const batchIds = new Set(readyBlocks.map((b) => b.id));

    updateDocument(doc.id, (d) =>
      mapDocWithModeBlocks(d, targetMode, (blocks) =>
        blocks.map((b) =>
          batchIds.has(b.id)
            ? { ...b, status: 'syncing', syncError: undefined }
            : b
        )
      )
    );

    try {
      if (useGemini) {
        rpmSchedulerRef.current.recordRequest(syncModel);
      }

      const allOrderedBlocks = modeBlocks
        .filter(
          (b) =>
            (batchIds.has(b.id) || b.status !== 'editing') &&
            b.content.trim().length > 0 &&
            b.type !== 'divider'
        )
        .map((b) => ({
          id: b.id,
          type: b.type,
          content: b.content,
          checked: b.checked,
          indent: b.indent,
        }));
      const contextBlocks = allOrderedBlocks.filter((b) => !batchIds.has(b.id));

      const res = await syncBlocksBatchApi(
        {
          documentTitle: doc.title,
          writingStyle: doc.writingStyle,
          editorMode: targetMode,
          toneLevel: doc.toneLevel,
          styleProfile: doc.styleProfile,
          goal: doc.goal,
          referenceContexts: getEnabledReferenceContexts(doc),
          targetBlocks: readyBlocks.map((b) => ({
            id: b.id,
            type: b.type,
            content: b.content,
            checked: b.checked,
            indent: b.indent,
          })),
          contextBlocks,
          allBlocks: allOrderedBlocks,
          model: syncModel,
        },
        s,
        controller.signal
      );

      consecutive503Ref.current = 0;
      const resultById = new Map(res.results.map((r) => [r.blockId, r]));
      const latestDoc = activeDocRef.current;

      const logsToAppend: EditLogEntry[] = [];

      updateDocument(
        latestDoc.id,
        (d) =>
          mapDocWithModeBlocks(d, targetMode, (blocks) => {
          const nextBlocks: Block[] = [];

          for (const current of blocks) {
            const sent = sentMap.get(current.id);
            if (!sent) {
              nextBlocks.push(current);
              continue;
            }

            const itemRes = resultById.get(current.id);
            const userReturnedToEdit =
              activeBlockIdRef.current === current.id ||
              current.revision !== sent.revision;

            if (userReturnedToEdit) {
              const nextStatus =
                activeBlockIdRef.current === current.id
                  ? 'editing'
                  : current.revision !== sent.revision
                  ? 'committed'
                  : 'synced';
              nextBlocks.push({
                ...current,
                status: nextStatus,
                syncError: undefined,
                lastSyncedRevision:
                  nextStatus === 'synced'
                    ? sent.revision
                    : current.lastSyncedRevision,
                pendingSuggestion:
                  itemRes && itemRes.changed
                    ? {
                        refinedText: itemRes.refinedText,
                        suggestedType: itemRes.suggestedType,
                        suggestedIndent: itemRes.suggestedIndent,
                        editReason: itemRes.editReason,
                        extraBlocks: itemRes.extraBlocks,
                      }
                    : undefined,
              });
              continue;
            }

            if (!itemRes) {
              nextBlocks.push({
                ...current,
                status: 'synced',
                syncError: undefined,
                lastSyncedRevision: sent.revision,
              });
              continue;
            }

            const resolvedType = itemRes.changed
              ? itemRes.suggestedType
              : current.type;
            const resolvedIsList =
              resolvedType === 'bullet' ||
              resolvedType === 'numbered' ||
              resolvedType === 'todo';
            const resolvedIndent =
              itemRes.changed &&
              resolvedIsList &&
              typeof itemRes.suggestedIndent === 'number'
                ? Math.max(0, Math.min(4, Math.round(itemRes.suggestedIndent)))
                : resolvedIsList
                  ? current.indent ?? 0
                  : 0;

            nextBlocks.push({
              ...current,
              rawText: itemRes.changed
                ? current.rawText ?? sent.content
                : current.rawText,
              content: itemRes.changed ? itemRes.refinedText : current.content,
              type: resolvedType,
              indent: resolvedIndent,
              editReason: itemRes.editReason,
              status: 'synced',
              syncError: undefined,
              lastSyncedRevision: sent.revision,
              pendingSuggestion: undefined,
            });

            if (itemRes.changed && itemRes.extraBlocks?.length) {
              for (const eb of itemRes.extraBlocks) {
                const ebIsList =
                  eb.type === 'bullet' ||
                  eb.type === 'numbered' ||
                  eb.type === 'todo';
                nextBlocks.push({
                  id: createId('blk'),
                  type: eb.type,
                  content: eb.content,
                  indent:
                    ebIsList && typeof eb.indent === 'number'
                      ? Math.max(0, Math.min(4, Math.round(eb.indent)))
                      : 0,
                  status: 'synced',
                  revision: 1,
                  lastSyncedRevision: 1,
                  editReason: itemRes.editReason,
                });
              }
            }

            if (itemRes.changed) {
              logsToAppend.push({
                id: createId('log'),
                blockId: current.id,
                timestamp: new Date().toISOString(),
                beforeText: sent.content,
                afterText: itemRes.refinedText,
                beforeType: sent.type,
                afterType: itemRes.suggestedType,
                editReason: itemRes.editReason,
                mode: res.mode,
              });
            }
          }

          return nextBlocks;
        }),
        { mode: 'push' }
      );

      for (const log of logsToAppend) {
        appendEditLog(latestDoc.id, log);
      }

      if (logsToAppend.length > 0) {
        syncedSinceRestructureRef.current += logsToAppend.length;
      }

      const currentBlocksAfter = getActiveDocBlocks(activeDocRef.current);
      const hasMorePending = currentBlocksAfter.some(
        (b) =>
          !batchIds.has(b.id) &&
          (b.status === 'committed' || b.status === 'queued') &&
          !b.aiLocked &&
          b.id !== activeBlockIdRef.current &&
          b.content.trim().length >= 4 &&
          b.revision > b.lastSyncedRevision &&
          b.type !== 'divider'
      );

      if (!hasMorePending) {
        scheduleAnalysis();
        if (
          settingsRef.current.autoRestructureEnabled &&
          syncedSinceRestructureRef.current >= 4
        ) {
          if (restructureTimerRef.current) {
            window.clearTimeout(restructureTimerRef.current);
          }
          restructureTimerRef.current = window.setTimeout(() => {
            void runRestructure({ auto: true });
          }, 25_000);
        }
      }
    } catch (err) {
      if (isAbortError(err)) {
        updateDocument(doc.id, (d) =>
          mapDocWithModeBlocks(d, targetMode, (blocks) =>
            blocks.map((b) =>
              batchIds.has(b.id) && b.status === 'syncing'
                ? {
                    ...b,
                    status:
                      activeBlockIdRef.current === b.id ? 'editing' : 'committed',
                  }
                : b
            )
          )
        );
      } else if (err instanceof ApiClientError && err.status === 429) {
        const retrySec = err.retryAfterSec ?? 35;
        rpmSchedulerRef.current.setCooldown(syncModel, retrySec);
        setIsRateLimited(true);
        setLastError(err.message);
        updateDocument(doc.id, (d) =>
          mapDocWithModeBlocks(d, targetMode, (blocks) =>
            blocks.map((b) =>
              batchIds.has(b.id) && b.status === 'syncing'
                ? { ...b, status: 'committed' }
                : b
            )
          )
        );
        const snap = rpmSchedulerRef.current.getStatus(
          syncModel,
          maxRpm,
          Date.now(),
          timings.enforceSmoothSpacing
        );
        setRpmWaitInfo({
          reason: 'cooldown',
          remainingSec: retrySec,
          usedRpm: snap.usedInLastMinute,
          maxRpm: snap.maxRpm,
          model: syncModel,
          queuedCount: readyBlocks.length,
          targetAt: Date.now() + retrySec * 1000,
        });
      } else if (err instanceof ApiClientError && err.status === 503) {
        if (consecutive503Ref.current < 2) {
          consecutive503Ref.current += 1;
          const retrySec = err.retryAfterSec ?? 12;
          rpmSchedulerRef.current.setCooldown(syncModel, retrySec);
          setLastError(err.message);
          updateDocument(doc.id, (d) =>
            mapDocWithModeBlocks(d, targetMode, (blocks) =>
              blocks.map((b) =>
                batchIds.has(b.id) && b.status === 'syncing'
                  ? { ...b, status: 'committed' }
                  : b
              )
            )
          );
          const snap = rpmSchedulerRef.current.getStatus(
            syncModel,
            maxRpm,
            Date.now(),
            timings.enforceSmoothSpacing
          );
          setRpmWaitInfo({
            reason: 'cooldown',
            remainingSec: retrySec,
            usedRpm: snap.usedInLastMinute,
            maxRpm: snap.maxRpm,
            model: syncModel,
            queuedCount: readyBlocks.length,
            targetAt: Date.now() + retrySec * 1000,
          });
        } else {
          const message =
            err.message ||
            'Gemini APIの混雑（503）が続いているため一時停止しました。少し待ってから「再試行」を押してください。';
          setLastError(message);
          updateDocument(doc.id, (d) =>
            mapDocWithModeBlocks(d, targetMode, (blocks) =>
              blocks.map((b) =>
                batchIds.has(b.id)
                  ? { ...b, status: 'failed', syncError: message }
                  : b
              )
            )
          );
        }
      } else {
        const message =
          err instanceof Error ? err.message : 'ブロック同期に失敗しました。';
        setLastError(message);
        updateDocument(doc.id, (d) =>
          mapDocWithModeBlocks(d, targetMode, (blocks) =>
            blocks.map((b) =>
              batchIds.has(b.id)
                ? { ...b, status: 'failed', syncError: message }
                : b
            )
          )
        );
      }
    } finally {
      if (syncAbortRef.current === controller) {
        syncAbortRef.current = null;
      }
      isSyncingBlockRef.current = false;
      setSyncingBlockId(null);
      setSyncingCount(0);
    }
  }, [
    appendEditLog,
    getEffectiveMaxRpm,
    getEffectiveSyncModel,
    isGeminiModeActive,
    runRestructure,
    scheduleAnalysis,
    updateDocument,
  ]);

  const activeBlocks = getActiveDocBlocks(activeDoc);
  const isVoiceBusy = Boolean(
    isVoiceActive || isTranscribingAudio || queuedAudioCount > 0
  );

  useEffect(() => {
    if (!settings.autoSyncEnabled) {
      setRpmWaitInfo(null);
      return;
    }

    if (deferAiSyncDuringVoice && isVoiceBusy) {
      if (batchTimerRef.current) {
        window.clearTimeout(batchTimerRef.current);
        batchTimerRef.current = null;
      }
      setRpmWaitInfo(null);
      return;
    }

    const pendingBlocks = activeBlocks.filter(
      (b) =>
        (b.status === 'committed' || b.status === 'queued') &&
        !b.aiLocked &&
        !b.voiceRawPending &&
        b.id !== activeBlockId &&
        b.content.trim().length >= 4 &&
        b.revision > b.lastSyncedRevision &&
        b.type !== 'divider'
    );

    if (pendingBlocks.length === 0) {
      if (!isSyncingBlockRef.current && !isAnalyzing) {
        setRpmWaitInfo(null);
      }
      return;
    }

    if (isSyncingBlockRef.current) return;

    const useGemini = isGeminiModeActive();
    const timings = getPresetTimings(settings.rateLimitPreset);
    const syncModel = getEffectiveSyncModel();
    const maxRpm = getEffectiveMaxRpm(syncModel);

    const debounceMs = useGemini ? timings.batchDebounceMs : 200;
    const rpmWait = useGemini
      ? rpmSchedulerRef.current.getWaitMs(
          syncModel,
          maxRpm,
          Date.now(),
          timings.enforceSmoothSpacing
        )
      : 0;
    const totalDelay = Math.max(debounceMs, rpmWait);

    if (useGemini) {
      const snap = rpmSchedulerRef.current.getStatus(
        syncModel,
        maxRpm,
        Date.now(),
        timings.enforceSmoothSpacing
      );
      const reason =
        snap.cooldownMs > 0
          ? 'cooldown'
          : rpmWait > debounceMs
          ? 'rpm'
          : 'batching';
      setRpmWaitInfo({
        reason,
        remainingSec: Math.max(1, Math.ceil(totalDelay / 1000)),
        usedRpm: snap.usedInLastMinute,
        maxRpm: snap.maxRpm,
        model: syncModel,
        queuedCount: pendingBlocks.length,
        targetAt: Date.now() + totalDelay,
      });
    }

    if (batchTimerRef.current) {
      window.clearTimeout(batchTimerRef.current);
    }
    batchTimerRef.current = window.setTimeout(() => {
      void processCommittedBatch();
    }, totalDelay);

    return () => {
      if (batchTimerRef.current) {
        window.clearTimeout(batchTimerRef.current);
      }
    };
  }, [
    activeBlockId,
    activeBlocks,
    getEffectiveMaxRpm,
    getEffectiveSyncModel,
    isAnalyzing,
    isGeminiModeActive,
    processCommittedBatch,
    settings.autoSyncEnabled,
    settings.customMaxRpm,
    settings.model,
    settings.rateLimitPreset,
    settings.syncModel,
    syncingBlockId,
    deferAiSyncDuringVoice,
    isVoiceBusy,
  ]);

  const hasVoiceRawPending = activeBlocks.some(
    (b) => b.voiceRawPending && b.content.trim().length > 0
  );

  // Two-stage voice pipeline: once recording & transcription finish (or after idle delay),
  // analyze the full document first and then structure the plain voice paragraphs cleanly.
  useEffect(() => {
    if (!settings.autoSyncEnabled) return;
    if (!hasVoiceRawPending) return;
    if (activeBlockId || isAnalyzing || isRestructuring) return;
    if (deferAiSyncDuringVoice && isVoiceBusy) return;

    const useGemini = isGeminiModeActive();
    const timings = getPresetTimings(settings.rateLimitPreset);
    const delayMs = useGemini
      ? isVoiceBusy
        ? timings.analysisIdleMs
        : 1800
      : 450;

    if (analyzeTimerRef.current) {
      window.clearTimeout(analyzeTimerRef.current);
    }
    analyzeTimerRef.current = window.setTimeout(() => {
      void runAnalysisAndResearch(activeDocRef.current, {
        force: true,
        structureAfterAnalysis: true,
      });
    }, delayMs);

    return () => {
      if (analyzeTimerRef.current) {
        window.clearTimeout(analyzeTimerRef.current);
      }
    };
  }, [
    activeBlockId,
    deferAiSyncDuringVoice,
    hasVoiceRawPending,
    isAnalyzing,
    isGeminiModeActive,
    isRestructuring,
    isVoiceBusy,
    runAnalysisAndResearch,
    settings.autoSyncEnabled,
    settings.rateLimitPreset,
  ]);

  useEffect(() => {
    return () => {
      if (batchTimerRef.current) window.clearTimeout(batchTimerRef.current);
      if (analyzeTimerRef.current) window.clearTimeout(analyzeTimerRef.current);
      if (restructureTimerRef.current) window.clearTimeout(restructureTimerRef.current);
      if (audioTimerRef.current) window.clearTimeout(audioTimerRef.current);
      if (audioCountdownRef.current) window.clearInterval(audioCountdownRef.current);
      syncAbortRef.current?.abort();
      analysisAbortRef.current?.abort();
      restructureAbortRef.current?.abort();
      proseAbortRef.current?.abort();
      brainstormAbortRef.current?.abort();
      adviceAbortRef.current?.abort();
    };
  }, []);

  const generateProseFromMemo = useCallback(
    async (opts?: { force?: boolean }) => {
      const doc = activeDocRef.current;
      const memoBlocks = doc.blocks
        .filter((b) => b.content.trim().length > 0 || b.type === 'divider')
        .map((b) => ({
          id: b.id,
          type: b.type,
          content: b.content,
          checked: b.checked,
          indent: b.indent,
        }));
      if (memoBlocks.length === 0) return;

      const sp = doc.styleProfile;
      const sig = `${doc.title}::${doc.writingStyle}::${doc.toneLevel}::${sp.formality},${sp.density},${sp.logicVsEmpathy},${sp.expertise},${sp.assertiveness},${sp.endingStyle},${sp.punctuation}::${memoBlocks
        .map((b) => `${b.id}:${b.type}:${b.indent ?? 0}:${b.content}`)
        .join('|')}`;
      if (!opts?.force && doc.proseBlocks.length > 0 && doc.proseSourceSig === sig) {
        return;
      }

      const s = settingsRef.current;
      const model = s.model;
      if (!tryAcquireRpm(model, '文章モードへの変換')) return;

      proseAbortRef.current?.abort();
      const controller = new AbortController();
      proseAbortRef.current = controller;

      setIsConvertingProse(true);
      setLastError(null);

      try {
        const res = await memoToProseApi(
          {
            documentTitle: doc.title,
            writingStyle: doc.writingStyle,
            toneLevel: doc.toneLevel,
            styleProfile: doc.styleProfile,
            goal: doc.goal,
            referenceContexts: getEnabledReferenceContexts(doc),
            blocks: memoBlocks,
          },
          s,
          controller.signal
        );
        setProseBlocks(doc.id, res.blocks, sig);
      } catch (err) {
        handleAiRequestError(err, model, '文章モードへの変換に失敗しました。');
      } finally {
        if (proseAbortRef.current === controller) {
          proseAbortRef.current = null;
        }
        setIsConvertingProse(false);
      }
    },
    [handleAiRequestError, setProseBlocks, tryAcquireRpm]
  );

  const syncFailedAudioState = useCallback(() => {
    setFailedAudioChunks(
      Array.from(failedAudioMapRef.current.values()).map((item) => ({
        id: item.id,
        recordedAt: item.recordedAt,
        sizeBytes: item.blob.size,
        mimeType: item.blob.type || 'audio/webm',
        error: item.error,
        retries: item.retries,
      }))
    );
  }, []);

  const preserveFailedAudioChunk = useCallback(
    (
      item: {
        id: string;
        recordedAt: string;
        blob: Blob;
        onTranscribed: (text: string) => void;
        retries: number;
      },
      errorMessage: string
    ) => {
      failedAudioMapRef.current.set(item.id, {
        ...item,
        error: errorMessage,
      });
      syncFailedAudioState();
      setLastError(
        `音声文字起こしが一時中断しましたが、録音データ（${Math.max(
          1,
          Math.round(item.blob.size / 1024)
        )}KB）は破棄せず保持しています。「再試行」または「音声保存」が可能です。`
      );
    },
    [syncFailedAudioState]
  );

  const cancelSync = useCallback(() => {
    if (batchTimerRef.current) {
      window.clearTimeout(batchTimerRef.current);
      batchTimerRef.current = null;
    }
    if (analyzeTimerRef.current) {
      window.clearTimeout(analyzeTimerRef.current);
      analyzeTimerRef.current = null;
    }
    if (restructureTimerRef.current) {
      window.clearTimeout(restructureTimerRef.current);
      restructureTimerRef.current = null;
    }
    if (audioTimerRef.current) {
      window.clearTimeout(audioTimerRef.current);
      audioTimerRef.current = null;
    }
    if (audioCountdownRef.current) {
      window.clearInterval(audioCountdownRef.current);
      audioCountdownRef.current = null;
    }
    if (audioQueueRef.current.length > 0) {
      for (const pendingItem of audioQueueRef.current) {
        failedAudioMapRef.current.set(pendingItem.id, {
          ...pendingItem,
          error: '同期キャンセルにより一時保留（録音データは保持済み）',
        });
      }
      audioQueueRef.current = [];
      syncFailedAudioState();
    }
    isProcessingAudioRef.current = false;
    setQueuedAudioCount(0);
    setAudioWaitSec(0);
    setIsTranscribingAudio(false);
    syncAbortRef.current?.abort();
    analysisAbortRef.current?.abort();
    restructureAbortRef.current?.abort();
    proseAbortRef.current?.abort();
    brainstormAbortRef.current?.abort();
    adviceAbortRef.current?.abort();
    syncAbortRef.current = null;
    analysisAbortRef.current = null;
    restructureAbortRef.current = null;
    proseAbortRef.current = null;
    brainstormAbortRef.current = null;
    adviceAbortRef.current = null;
    isSyncingBlockRef.current = false;
    setSyncingBlockId(null);
    setSyncingCount(0);
    setIsAnalyzing(false);
    setIsResearching(false);
    setIsRestructuring(false);
    setIsConvertingProse(false);
    setIsBrainstorming(false);
    setIsAdvising(false);
    setRpmWaitInfo(null);

    const doc = activeDocRef.current;
    const resetSyncing = (blocks: Block[]): Block[] =>
      blocks.map((b) =>
        b.status === 'syncing'
          ? {
              ...b,
              status:
                activeBlockIdRef.current === b.id ? 'editing' : 'committed',
            }
          : b
      );
    updateDocument(doc.id, (d) => ({
      ...d,
      blocks: resetSyncing(d.blocks),
      proseBlocks: resetSyncing(d.proseBlocks),
    }));
  }, [syncFailedAudioState, updateDocument]);

  const clearCooldownAndRetry = useCallback(() => {
    rpmSchedulerRef.current.clearCooldown();
    consecutive503Ref.current = 0;
    setIsRateLimited(false);
    setLastError(null);
    setRpmWaitInfo(null);
    if (batchTimerRef.current) {
      window.clearTimeout(batchTimerRef.current);
    }
    void processCommittedBatch();
  }, [processCommittedBatch]);

  const researchCustomTopic = useCallback(
    async (query: string) => {
      const doc = activeDocRef.current;
      const committed = getCommittedInputs(getActiveDocBlocks(doc));
      const s = settingsRef.current;
      const analysisModel = s.model;
      if (!tryAcquireRpm(analysisModel, '「調査」')) return;

      setIsResearching(true);
      setLastError(null);
      setIsRateLimited(false);
      try {
        const res = await researchExamplesApi(
          {
            documentTitle: doc.title,
            writingStyle: doc.writingStyle,
            goal: doc.goal,
            referenceContexts: getEnabledReferenceContexts(doc),
            blocks: committed,
            query,
          },
          s
        );
        setDocumentExamples(doc.id, res.examples, res.mode);
      } catch (err) {
        handleAiRequestError(err, analysisModel, '具体例の調査に失敗しました。');
      } finally {
        setIsResearching(false);
      }
    },
    [handleAiRequestError, setDocumentExamples, tryAcquireRpm]
  );

  const analyzeNow = useCallback(async () => {
    await runAnalysisAndResearch(activeDocRef.current, { force: true });
  }, [runAnalysisAndResearch]);

  const restructureNow = useCallback(async () => {
    await runRestructure({ auto: false });
  }, [runRestructure]);

  const convertProseStyle = useCallback(
    async (profile: StyleProfile) => {
      const doc = activeDocRef.current;
      const proseBlocks = doc.proseBlocks.filter(
        (b) => b.content.trim().length > 0 || b.type === 'divider'
      );
      if (proseBlocks.length === 0) return;

      const s = settingsRef.current;
      const model = s.model;
      if (!tryAcquireRpm(model, '書体・文体変換')) return;

      restructureAbortRef.current?.abort();
      const controller = new AbortController();
      restructureAbortRef.current = controller;

      setIsRestructuring(true);
      setLastError(null);

      try {
        const res = await restructureDocumentApi(
          {
            documentTitle: doc.title,
            writingStyle: doc.writingStyle,
            editorMode: 'prose',
            toneLevel: deriveToneLevelFromProfile(profile),
            styleProfile: profile,
            goal: doc.goal,
            referenceContexts: getEnabledReferenceContexts(doc),
            toneOnly: true,
            blocks: proseBlocks.map((b) => ({
              id: b.id,
              type: b.type,
              content: b.content,
              checked: b.checked,
              indent: b.indent,
            })),
          },
          s,
          controller.signal
        );
        if (res.blocks.length > 0) {
          applyRestructuredBlocks(doc.id, res.blocks, res.summaryOfChanges);
        }
      } catch (err) {
        handleAiRequestError(err, model, '書体・文体の変換に失敗しました。');
      } finally {
        if (restructureAbortRef.current === controller) {
          restructureAbortRef.current = null;
        }
        setIsRestructuring(false);
      }
    },
    [applyRestructuredBlocks, handleAiRequestError, tryAcquireRpm]
  );

  const generateBrainstormOutline = useCallback(
    async (
      topic: string,
      goal?: string,
      brainstormMode: BrainstormMode = 'starter'
    ) => {
      const doc = activeDocRef.current;
      const effectiveTopic =
        topic.trim() ||
        doc.title.trim() ||
        (brainstormMode === 'unstuck' ? '次の展開・案出し相談' : '新規テーマ');
      const s = settingsRef.current;
      const model = s.model;
      if (!tryAcquireRpm(model, 'ブレスト構成生成')) return;

      brainstormAbortRef.current?.abort();
      const controller = new AbortController();
      brainstormAbortRef.current = controller;

      setIsBrainstorming(true);
      setLastError(null);
      setIsRateLimited(false);

      try {
        const activeBlocks = getActiveDocBlocks(doc)
          .filter((b) => b.content.trim().length > 0 && b.type !== 'divider')
          .map((b) => ({
            id: b.id,
            type: b.type,
            content: b.content,
            checked: b.checked,
            indent: b.indent,
          }));
        const res = await brainstormOutlineApi(
          {
            documentTitle: doc.title,
            writingStyle: doc.writingStyle,
            topic: effectiveTopic,
            goal: goal?.trim() || undefined,
            documentGoal: doc.goal,
            referenceContexts: getEnabledReferenceContexts(doc),
            brainstormMode,
            blocks: activeBlocks,
          },
          s,
          controller.signal
        );
        setDocumentBrainstorm(doc.id, {
          ...res,
          brainstormMode: res.brainstormMode ?? brainstormMode,
          generatedAt: new Date().toISOString(),
        });
      } catch (err) {
        handleAiRequestError(err, model, 'ブレスト構成の生成に失敗しました。');
      } finally {
        if (brainstormAbortRef.current === controller) {
          brainstormAbortRef.current = null;
        }
        setIsBrainstorming(false);
      }
    },
    [handleAiRequestError, setDocumentBrainstorm, tryAcquireRpm]
  );

  const askAdvice = useCallback(
    async (
      concern: string,
      opts?: { deepReasoning?: boolean; useGoogleSearch?: boolean }
    ) => {
      const doc = activeDocRef.current;
      const s = settingsRef.current;
      let effectiveModel = s.model;

      if (isGeminiModeActive()) {
        const candidates = Array.from(
          new Set([
            s.model,
            ...(s.syncModel && s.syncModel !== 'same' ? [s.syncModel] : []),
            ...getFallbackModelsFor429(s.model),
          ])
        );
        const now = Date.now();
        let chosen: string | null = null;
        let minWaitMs = Number.POSITIVE_INFINITY;

        for (const candidate of candidates) {
          const wait = rpmSchedulerRef.current.getWaitMs(
            candidate,
            getEffectiveMaxRpm(candidate),
            now,
            false
          );
          if (wait === 0) {
            chosen = candidate;
            break;
          }
          if (wait < minWaitMs) {
            minWaitMs = wait;
          }
        }

        if (!chosen) {
          setLastError(
            `API上限（RPM）保護のため、${Math.ceil(
              minWaitMs / 1000
            )}秒後に「AIアドバイス相談」を実行できます。`
          );
          return;
        }
        effectiveModel = chosen;
        rpmSchedulerRef.current.recordRequest(effectiveModel);
      }

      adviceAbortRef.current?.abort();
      const controller = new AbortController();
      adviceAbortRef.current = controller;

      setIsAdvising(true);
      setLastError(null);
      setIsRateLimited(false);

      try {
        const blocks = getActiveDocBlocks(doc)
          .filter((b) => b.content.trim().length > 0 && b.type !== 'divider')
          .map((b) => ({
            id: b.id,
            type: b.type,
            content: b.content,
            checked: b.checked,
            indent: b.indent,
          }));
        const prevAdvice = doc.adviceHistory?.[0];
        const res = await adviseDocumentApi(
          {
            documentTitle: doc.title,
            writingStyle: doc.writingStyle,
            editorMode: doc.editorMode,
            goal: doc.goal,
            referenceContexts: getEnabledReferenceContexts(doc),
            blocks,
            concern: concern.trim() || undefined,
            useGoogleSearch: opts?.useGoogleSearch ?? s.useGoogleSearch,
            deepReasoning: opts?.deepReasoning ?? true,
            previousAdviceSummary: prevAdvice
              ? `${prevAdvice.concern}: ${prevAdvice.empathyAndDiagnosis}`
              : undefined,
            model: effectiveModel,
          },
          s,
          controller.signal
        );
        appendDocumentAdvice(doc.id, {
          ...res,
          id: createId('adv'),
          createdAt: new Date().toISOString(),
        });
      } catch (err) {
        handleAiRequestError(
          err,
          effectiveModel,
          'AIアドバイスの生成に失敗しました。'
        );
      } finally {
        if (adviceAbortRef.current === controller) {
          adviceAbortRef.current = null;
        }
        setIsAdvising(false);
      }
    },
    [
      appendDocumentAdvice,
      getEffectiveMaxRpm,
      handleAiRequestError,
      isGeminiModeActive,
    ]
  );

  const extractPdfReference = useCallback(
    async (
      file: File,
      role: ContextRole = 'reference',
      existingCtxId?: string
    ): Promise<string | null> => {
      const doc = activeDocRef.current;
      const s = settingsRef.current;
      const useGemini = isGeminiModeActive();

      setIsExtractingPdf(true);
      setLastError(null);
      try {
        const buffer = await file.arrayBuffer();
        if (useGemini) {
          if (!tryAcquireRpm(s.model, 'PDF読み込み')) return null;
          const base64Data = arrayBufferToBase64(buffer);
          const res = await extractPdfContextApi(
            { fileName: file.name, base64Data },
            s
          );
          const nextContent = res.extractedMarkdown || res.summary;
          if (existingCtxId && updateReferenceContext) {
            updateReferenceContext(doc.id, existingCtxId, {
              content: nextContent,
              summary: res.summary,
              enabled: true,
            });
            return existingCtxId;
          }
          return addReferenceContext(doc.id, {
            name: file.name,
            fileType: 'pdf',
            role,
            content: nextContent,
            summary: res.summary,
            sizeBytes: file.size,
            enabled: true,
          });
        } else {
          const fallback = extractPdfTextFallback(buffer);
          const content = fallback.text.trim()
            ? fallback.text
            : '（このPDFは圧縮または画像中心のため、デモモードでは文字を自動抽出できませんでした。設定でGemini APIキーを入力するとPDF全体を高精度に読み込めます。テキストを手動で貼り付けて利用することも可能です。）';
          const summary = fallback.isLikelyCompressed
            ? 'ローカル抽出（圧縮PDF：Gemini API接続で全文抽出可能）'
            : `ローカル抽出により「${file.name}」のテキストを取得しました。`;
          if (existingCtxId && updateReferenceContext) {
            updateReferenceContext(doc.id, existingCtxId, {
              content,
              summary,
              enabled: true,
            });
            return existingCtxId;
          }
          return addReferenceContext(doc.id, {
            name: file.name,
            fileType: 'pdf',
            role,
            content,
            summary,
            sizeBytes: file.size,
            enabled: true,
          });
        }
      } catch (err) {
        handleAiRequestError(err, s.model, 'PDF資料の読み込みに失敗しました。');
        return null;
      } finally {
        setIsExtractingPdf(false);
      }
    },
    [
      addReferenceContext,
      handleAiRequestError,
      isGeminiModeActive,
      tryAcquireRpm,
      updateReferenceContext,
    ]
  );

  const transcribeRecordedAudio = useCallback(
    async (blob: Blob): Promise<string | null> => {
      const doc = activeDocRef.current;
      const s = settingsRef.current;
      const voiceCfg = getVoiceChunkConfig(s.rateLimitPreset, s.customMaxRpm);
      const useGemini = isGeminiModeActive();

      setIsTranscribingAudio(true);
      setLastError(null);
      try {
        const prepared = await prepareAudioBlobForGemini(blob);
        if (!prepared.base64Data || !prepared.mimeType) {
          if (prepared.skippedReason === 'corrupted') {
            setLastError(
              '録音音声チャンクの解析に失敗したため、破損データの送信をスキップしました。'
            );
          }
          return null;
        }

        if (useGemini) {
          const waitMs = rpmSchedulerRef.current.getWaitMs(
            'gemini-3.5-transcribe',
            voiceCfg.maxTranscribeRpm,
            Date.now(),
            true
          );
          if (waitMs > 0) {
            setLastError(
              `API上限保護のため、約${Math.ceil(waitMs / 1000)}秒後に音声文字起こしを実行できます。`
            );
            return null;
          }
          rpmSchedulerRef.current.recordRequest('gemini-3.5-transcribe');
        }

        const recentBlocks = getActiveDocBlocks(doc)
          .filter((b) => b.content.trim().length > 0)
          .slice(-3)
          .map((b) => b.content.trim())
          .join(' / ');
        const res = await transcribeAudioApi(
          {
            base64Data: prepared.base64Data,
            mimeType: prepared.mimeType,
            documentTitle: doc.title,
            goal: doc.goal,
            contextHint: recentBlocks || undefined,
          },
          s
        );
        return res.text.trim() || null;
      } catch (err) {
        handleAiRequestError(
          err,
          'gemini-3.5-transcribe',
          '音声の文字起こしに失敗しました。'
        );
        return null;
      } finally {
        setIsTranscribingAudio(false);
      }
    },
    [handleAiRequestError, isGeminiModeActive]
  );

  const processAudioQueue = useCallback(async () => {
    if (isProcessingAudioRef.current) return;
    if (audioQueueRef.current.length === 0) {
      setQueuedAudioCount(0);
      setAudioWaitSec(0);
      return;
    }

    const s = settingsRef.current;
    const useGemini = isGeminiModeActive();
    const voiceCfg = getVoiceChunkConfig(s.rateLimitPreset, s.customMaxRpm);

    if (
      useGemini &&
      typeof navigator !== 'undefined' &&
      navigator.onLine === false
    ) {
      setQueuedAudioCount(audioQueueRef.current.length);
      setAudioWaitSec(0);
      setLastError(
        'オフラインのため音声文字起こしを一時保留しています。録音データは破棄されず、オンライン復帰後に自動で再開します。'
      );
      return;
    }

    if (useGemini) {
      const waitMs = rpmSchedulerRef.current.getWaitMs(
        'gemini-3.5-transcribe',
        voiceCfg.maxTranscribeRpm,
        Date.now(),
        true
      );
      if (waitMs > 0) {
        const targetAt = Date.now() + waitMs;
        setAudioWaitSec(Math.max(1, Math.ceil(waitMs / 1000)));
        if (audioCountdownRef.current) {
          window.clearInterval(audioCountdownRef.current);
        }
        audioCountdownRef.current = window.setInterval(() => {
          const rem = Math.max(0, Math.ceil((targetAt - Date.now()) / 1000));
          setAudioWaitSec(rem);
          if (rem <= 0 && audioCountdownRef.current) {
            window.clearInterval(audioCountdownRef.current);
            audioCountdownRef.current = null;
          }
        }, 500);
        if (audioTimerRef.current) {
          window.clearTimeout(audioTimerRef.current);
        }
        audioTimerRef.current = window.setTimeout(() => {
          audioTimerRef.current = null;
          setAudioWaitSec(0);
          void processAudioQueue();
        }, waitMs + 80);
        return;
      }
    }

    const item = audioQueueRef.current.shift();
    if (!item) return;
    setQueuedAudioCount(audioQueueRef.current.length);
    setAudioWaitSec(0);
    isProcessingAudioRef.current = true;
    setIsTranscribingAudio(true);
    setLastError(null);

    try {
      const prepared = await prepareAudioBlobForGemini(item.blob);
      if (!prepared.base64Data || !prepared.mimeType) {
        if (prepared.skippedReason === 'corrupted') {
          setLastError(
            '壊れたまたは空の音声チャンクを検知したため、APIエラー防止のため送信をスキップしました。'
          );
        }
        return;
      }
      if (useGemini) {
        rpmSchedulerRef.current.recordRequest('gemini-3.5-transcribe');
      }
      const doc = activeDocRef.current;
      const recentBlocks = getActiveDocBlocks(doc)
        .filter((b) => b.content.trim().length > 0)
        .slice(-3)
        .map((b) => b.content.trim())
        .join(' / ');
      const res = await transcribeAudioApi(
        {
          base64Data: prepared.base64Data,
          mimeType: prepared.mimeType,
          documentTitle: doc.title,
          goal: doc.goal,
          contextHint: recentBlocks || undefined,
        },
        s
      );
      const text = res.text.trim();
      if (text) {
        item.onTranscribed(text);
        setTranscribedChunkCount((c) => c + 1);
      }
    } catch (err) {
      const errMsg =
        err instanceof Error
          ? err.message
          : 'リアルタイム音声文字起こしに失敗しました。';
      const retryable = isRetryableAudioError(err);
      if (retryable && item.retries < 3) {
        audioQueueRef.current.unshift({
          ...item,
          retries: item.retries + 1,
        });
        setQueuedAudioCount(audioQueueRef.current.length);
        const retrySec =
          err instanceof ApiClientError &&
          (err.status === 429 || err.status === 503)
            ? err.retryAfterSec ?? (err.status === 503 ? 12 : 35)
            : Math.min(20, 3 * Math.pow(2, item.retries));
        rpmSchedulerRef.current.setCooldown('gemini-3.5-transcribe', retrySec);
        if (err instanceof ApiClientError && err.status === 429) {
          setIsRateLimited(true);
        }
        setLastError(
          `${errMsg}（録音データは保持済み。約${retrySec}秒後に自動再試行します ${
            item.retries + 1
          }/3）`
        );
      } else {
        preserveFailedAudioChunk(item, errMsg);
      }
    } finally {
      isProcessingAudioRef.current = false;
      setIsTranscribingAudio(false);
      const isOfflineNow =
        typeof navigator !== 'undefined' && navigator.onLine === false;
      if (!isOfflineNow && audioQueueRef.current.length > 0) {
        void processAudioQueue();
      } else if (audioQueueRef.current.length === 0) {
        setQueuedAudioCount(0);
      }
    }
  }, [isGeminiModeActive, preserveFailedAudioChunk]);

  const enqueueRecordedAudio = useCallback(
    (blob: Blob, onTranscribed: (text: string) => void) => {
      if (blob.size < 512) return;
      audioQueueRef.current.push({
        id: createId('aud'),
        recordedAt: new Date().toISOString(),
        blob,
        onTranscribed,
        retries: 0,
      });
      setQueuedAudioCount(audioQueueRef.current.length);
      void processAudioQueue();
    },
    [processAudioQueue]
  );

  const retryFailedAudio = useCallback(
    (chunkId?: string) => {
      const entries = Array.from(failedAudioMapRef.current.entries());
      let moved = 0;
      for (const [id, item] of entries) {
        if (chunkId && id !== chunkId) continue;
        failedAudioMapRef.current.delete(id);
        audioQueueRef.current.push({
          id: item.id,
          recordedAt: item.recordedAt,
          blob: item.blob,
          onTranscribed: item.onTranscribed,
          retries: 0,
        });
        moved += 1;
      }
      if (moved === 0 && audioQueueRef.current.length === 0) return;
      syncFailedAudioState();
      rpmSchedulerRef.current.clearCooldown('gemini-3.5-transcribe');
      setQueuedAudioCount(audioQueueRef.current.length);
      setLastError(null);
      void processAudioQueue();
    },
    [processAudioQueue, syncFailedAudioState]
  );

  const downloadFailedAudio = useCallback((chunkId: string) => {
    const item = failedAudioMapRef.current.get(chunkId);
    if (!item || typeof document === 'undefined') return;
    const mime = item.blob.type || 'audio/webm';
    const ext = mime.includes('mp4')
      ? 'm4a'
      : mime.includes('ogg')
        ? 'ogg'
        : 'webm';
    const ts = item.recordedAt.replace(/[:.]/g, '-').slice(0, 19);
    const url = URL.createObjectURL(item.blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lecture-audio-${ts}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, []);

  const dismissFailedAudio = useCallback(
    (chunkId: string) => {
      if (failedAudioMapRef.current.delete(chunkId)) {
        syncFailedAudioState();
      }
    },
    [syncFailedAudioState]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOnline = () => {
      let moved = 0;
      for (const [id, item] of Array.from(failedAudioMapRef.current.entries())) {
        if (isRetryableAudioError(new Error(item.error))) {
          failedAudioMapRef.current.delete(id);
          audioQueueRef.current.push({
            id: item.id,
            recordedAt: item.recordedAt,
            blob: item.blob,
            onTranscribed: item.onTranscribed,
            retries: 0,
          });
          moved += 1;
        }
      }
      if (moved > 0) {
        syncFailedAudioState();
      }
      if (audioQueueRef.current.length > 0) {
        rpmSchedulerRef.current.clearCooldown('gemini-3.5-transcribe');
        setQueuedAudioCount(audioQueueRef.current.length);
        setLastError(null);
        void processAudioQueue();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [processAudioQueue, syncFailedAudioState]);

  const triggerSyncNow = useCallback(() => {
    if (batchTimerRef.current) {
      window.clearTimeout(batchTimerRef.current);
      batchTimerRef.current = null;
    }
    const modeBlocks = getActiveDocBlocks(activeDocRef.current);
    const hasNormalPending = modeBlocks.some(
      (b) =>
        !b.voiceRawPending &&
        (b.status === 'committed' || b.status === 'queued' || b.status === 'failed') &&
        !b.aiLocked &&
        b.content.trim().length >= 4 &&
        b.type !== 'divider'
    );
    const hasVoiceRaw = modeBlocks.some(
      (b) => b.voiceRawPending && b.content.trim().length > 0
    );
    if (hasNormalPending) {
      void processCommittedBatch({ forceIncludeIncomplete: true });
    }
    if (hasVoiceRaw && !isAnalyzing && !isRestructuring) {
      void runAnalysisAndResearch(activeDocRef.current, {
        force: true,
        structureAfterAnalysis: true,
      });
    }
  }, [isAnalyzing, isRestructuring, processCommittedBatch, runAnalysisAndResearch]);

  const pendingSyncCount = activeBlocks.filter(
    (b) =>
      b.content.trim().length >= 4 &&
      b.type !== 'divider' &&
      !b.aiLocked &&
      (b.status === 'committed' ||
        b.status === 'queued' ||
        b.status === 'failed' ||
        (b.status === 'editing' && b.revision > b.lastSyncedRevision))
  ).length;

  return {
    syncingBlockId,
    syncingCount,
    isAnalyzing,
    isResearching,
    isRestructuring,
    isConvertingProse,
    isBrainstorming,
    isAdvising,
    isExtractingPdf,
    isTranscribingAudio,
    queuedAudioCount,
    audioWaitSec,
    transcribedChunkCount,
    failedAudioChunks,
    lastError,
    isRateLimited,
    rpmWaitInfo,
    pendingSyncCount,
    triggerSyncNow,
    cancelSync,
    clearCooldownAndRetry,
    analyzeNow,
    restructureNow,
    convertProseStyle,
    generateBrainstormOutline,
    generateProseFromMemo,
    researchCustomTopic,
    askAdvice,
    extractPdfReference,
    transcribeRecordedAudio,
    enqueueRecordedAudio,
    retryFailedAudio,
    downloadFailedAudio,
    dismissFailedAudio,
    clearError: () => {
      setLastError(null);
      setIsRateLimited(false);
    },
  };
}
