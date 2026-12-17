import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, RotateCcw, Wand2, X } from 'lucide-react';
import { AiDockPanel, type AiDockHeight, type AiDockTab } from './components/AiDockPanel';
import { BlockEditor } from './components/BlockEditor';
import { EditorLeftRail } from './components/EditorLeftRail';
import { MobileBottomBar } from './components/MobileBottomBar';
import { ReferenceSplitPane } from './components/ReferenceSplitPane';
import { TopBar } from './components/TopBar';
import { useAiSyncQueue } from './hooks/useAiSyncQueue';
import { getActiveDocBlocks, useDocuments } from './hooks/useDocuments';
import { useObsidianVault } from './hooks/useObsidianVault';
import { useVoiceInput } from './hooks/useVoiceInput';
import { buildWorkspaceBackupJson } from './services/obsidianVaultSync';
import type {
  ContextRole,
  EditorMode,
  EditorSettings,
  StyleProfile,
} from './types/editor';
import { extractToc } from './utils/markdown';
import { extractPdfTextFallback } from './utils/pdfFallback';
import { mapMemoGoalToWritingStyle } from './utils/styleProfile';
import { getVoiceChunkConfig } from './utils/voiceChunkPolicy';

const BrainstormModal = lazy(() =>
  import('./components/BrainstormModal').then((m) => ({
    default: m.BrainstormModal,
  }))
);
const MarkdownModal = lazy(() =>
  import('./components/MarkdownModal').then((m) => ({ default: m.MarkdownModal }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);

const SETTINGS_STORAGE_KEY = 'ai-writing-editor:settings:v1';

const DEFAULT_SETTINGS: EditorSettings = {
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

function loadSettings(): EditorSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<EditorSettings>) };
    }
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

export function App() {
  const [settings, setSettings] = useState<EditorSettings>(loadSettings);

  const [aiDockTab, setAiDockTab] = useState<AiDockTab>('missing');
  const [aiDockHeight, setAiDockHeight] = useState<AiDockHeight>('bar');
  const [openContextNonce, setOpenContextNonce] = useState(0);

  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const [highlightedBlockId, setHighlightedBlockId] = useState<string | null>(null);
  const [insertionPreview, setInsertionPreview] = useState<{
    afterBlockId: string | null;
    label: string;
  } | null>(null);

  const [showMarkdownModal, setShowMarkdownModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showBrainstormModal, setShowBrainstormModal] = useState(false);
  const [voicePanelOpen, setVoicePanelOpen] = useState(false);
  const [deferAiSyncDuringVoice, setDeferAiSyncDuringVoice] = useState(true);
  const [voiceSessionActive, setVoiceSessionActive] = useState(false);

  const [splitViewOpen, setSplitViewOpen] = useState(false);
  const [splitContextId, setSplitContextId] = useState<string | null>(null);
  const [splitWidthPercent, setSplitWidthPercent] = useState(44);
  const [pdfBlobUrls, setPdfBlobUrls] = useState<Record<string, string>>({});
  const pdfFilesRef = useRef<Map<string, File>>(new Map());
  const pdfBlobUrlsRef = useRef<Record<string, string>>({});
  pdfBlobUrlsRef.current = pdfBlobUrls;

  const {
    documents,
    activeDoc,
    setActiveDocId,
    canUndo,
    canRedo,
    undoCount,
    undo,
    redo,
    createDocument,
    openOrCreateDemoGuide,
    deleteDocument,
    updateDocument,
    updateDocumentMeta,
    updateBlockContent,
    changeBlockType,
    toggleTodoChecked,
    commitBlock,
    commitAllEditingBlocks,
    markBlockForResync,
    insertBlockAfter,
    insertMarkdownSnippet,
    indentBlock,
    pasteBlocksAt,
    importMarkdownDocument,
    importWorkspaceBackupJson,
    deleteBlock,
    deleteBlocks,
    changeBlocksType,
    indentBlocks,
    moveBlocksDirection,
    duplicateBlocks,
    markBlocksForResync,
    reorderBlocks,
    moveSection,
    applyRestructuredBlocks,
    setProseBlocks,
    setEditorMode,
    undoLastRestructure,
    dismissRestructureSnapshot,
    revertBlockToRaw,
    applyPendingSuggestion,
    dismissPendingSuggestion,
    applyTocProposals,
    setDocumentAnalysis,
    setDocumentBrainstorm,
    setDocumentExamples,
    dismissMissingElement,
    dismissConcreteExample,
    appendEditLog,
    addReferenceContext,
    updateReferenceContext,
    removeReferenceContext,
    appendDocumentAdvice,
    clearAdviceHistory,
    appendVoiceTranscript,
    storageStats,
  } = useDocuments();

  const obsidianVault = useObsidianVault({
    documents,
    activeDoc,
    onOpenImportedDoc: (rawText, fileName) => {
      setActiveBlockId(null);
      importMarkdownDocument(rawText, fileName);
    },
    onRecordVaultFileName: (docId, fileName) => {
      updateDocument(
        docId,
        (d) => (d.vaultFileName === fileName ? d : { ...d, vaultFileName: fileName }),
        { mode: 'none' }
      );
    },
  });

  const {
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
    enqueueRecordedAudio,
    retryFailedAudio,
    downloadFailedAudio,
    dismissFailedAudio,
    clearError,
  } = useAiSyncQueue({
    activeDoc,
    activeBlockId,
    settings,
    isVoiceActive: voiceSessionActive,
    deferAiSyncDuringVoice,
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
  });

  const activeDocIdRef = useRef(activeDoc.id);
  activeDocIdRef.current = activeDoc.id;
  const activeBlockIdRef = useRef(activeBlockId);
  activeBlockIdRef.current = activeBlockId;
  const createNewBlockPerUtteranceRef = useRef(true);
  const lastVoiceBlockIdRef = useRef<string | null>(null);

  const handleVoiceTranscript = useCallback(
    (transcript: string) => {
      const hadCursorDirective = Boolean(activeBlockIdRef.current);
      const insertedId = appendVoiceTranscript(activeDocIdRef.current, transcript, {
        activeBlockId: activeBlockIdRef.current,
        createNewBlock: createNewBlockPerUtteranceRef.current,
        mergeIntoBlockId: lastVoiceBlockIdRef.current,
        autoMergeIncomplete: true,
      });
      if (insertedId) {
        lastVoiceBlockIdRef.current = insertedId;
        if (hadCursorDirective) {
          activeBlockIdRef.current = insertedId;
          setActiveBlockId(insertedId);
        } else {
          setActiveBlockId(null);
        }
      }
    },
    [appendVoiceTranscript]
  );

  const voiceChunkConfig = useMemo(
    () =>
      getVoiceChunkConfig(settings.rateLimitPreset, settings.customMaxRpm),
    [settings.customMaxRpm, settings.rateLimitPreset]
  );

  const voice = useVoiceInput({
    chunkConfig: voiceChunkConfig,
    onFinalTranscript: handleVoiceTranscript,
    onRecordedAudio: (blob) => {
      enqueueRecordedAudio(blob, handleVoiceTranscript);
    },
  });
  createNewBlockPerUtteranceRef.current = voice.createNewBlockPerUtterance;

  useEffect(() => {
    setVoiceSessionActive(voice.isActive);
  }, [voice.isActive]);

  useEffect(() => {
    lastVoiceBlockIdRef.current = null;
  }, [activeDoc.id]);

  useEffect(() => {
    if (!voice.isActive && queuedAudioCount === 0 && !isTranscribingAudio) {
      lastVoiceBlockIdRef.current = null;
    }
  }, [isTranscribingAudio, queuedAudioCount, voice.isActive]);

  useEffect(() => {
    if (
      activeBlockId &&
      lastVoiceBlockIdRef.current &&
      activeBlockId !== lastVoiceBlockIdRef.current
    ) {
      lastVoiceBlockIdRef.current = null;
    }
  }, [activeBlockId]);

  const activeBlocks = useMemo(() => getActiveDocBlocks(activeDoc), [activeDoc]);
  const tocItems = useMemo(() => extractToc(activeBlocks), [activeBlocks]);
  const totalChars = useMemo(
    () => activeBlocks.reduce((sum, b) => sum + b.content.trim().length, 0),
    [activeBlocks]
  );

  const { syncedCount, totalBlocksCount } = useMemo(() => {
    const meaningful = activeBlocks.filter(
      (b) => b.content.trim().length > 0 && b.type !== 'divider'
    );
    const synced = meaningful.filter((b) => b.status === 'synced').length;
    return { syncedCount: synced, totalBlocksCount: meaningful.length };
  }, [activeBlocks]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
  }, [settings]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-ignore-global-undo="true"]')) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        if (!canUndo) return;
        e.preventDefault();
        undo(activeDoc.id);
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        if (!canRedo) return;
        e.preventDefault();
        redo(activeDoc.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDoc.id, canRedo, canUndo, redo, undo]);

  const handleApplyStyleConversion = useCallback(
    (profile: StyleProfile) => {
      setActiveBlockId(null);
      updateDocumentMeta(activeDoc.id, { styleProfile: profile });
      if (
        activeDoc.editorMode === 'prose' &&
        activeDoc.proseBlocks.some((b) => b.content.trim().length > 0)
      ) {
        window.setTimeout(() => {
          void convertProseStyle(profile);
        }, 40);
      }
    },
    [
      activeDoc.editorMode,
      activeDoc.id,
      activeDoc.proseBlocks,
      convertProseStyle,
      updateDocumentMeta,
    ]
  );

  const updateSettings = useCallback((patch: Partial<EditorSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const jumpToBlock = useCallback((blockId: string) => {
    const el = document.getElementById(`block-row-${blockId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedBlockId(blockId);
      window.setTimeout(() => {
        setHighlightedBlockId((curr) => (curr === blockId ? null : curr));
      }, 1500);
    }
  }, []);

  const handleSyncAllNow = useCallback(() => {
    setActiveBlockId(null);
    const hasUnsyncedBlocks = activeBlocks.some(
      (b) =>
        b.content.trim().length >= 4 &&
        b.type !== 'divider' &&
        !b.aiLocked &&
        (b.status === 'editing' ||
          b.status === 'committed' ||
          b.status === 'queued' ||
          b.status === 'failed' ||
          b.revision > b.lastSyncedRevision)
    );
    commitAllEditingBlocks(activeDoc.id, false);
    window.setTimeout(() => {
      if (hasUnsyncedBlocks) {
        triggerSyncNow();
      } else {
        void analyzeNow();
      }
    }, 60);
  }, [activeBlocks, activeDoc.id, analyzeNow, commitAllEditingBlocks, triggerSyncNow]);

  const handleChangeEditorMode = useCallback(
    (mode: EditorMode) => {
      setActiveBlockId(null);
      setEditorMode(activeDoc.id, mode);
      if (mode === 'prose') {
        if (activeDoc.proseBlocks.length === 0) {
          const mappedStyle = mapMemoGoalToWritingStyle(activeDoc.goal?.preset);
          if (mappedStyle && mappedStyle !== activeDoc.writingStyle) {
            updateDocumentMeta(activeDoc.id, { writingStyle: mappedStyle });
          }
          window.setTimeout(() => {
            void generateProseFromMemo({ force: true });
          }, 40);
        }
      }
    },
    [
      activeDoc.goal?.preset,
      activeDoc.id,
      activeDoc.proseBlocks.length,
      activeDoc.writingStyle,
      generateProseFromMemo,
      setEditorMode,
      updateDocumentMeta,
    ]
  );

  const handleApplySuggestedToc = useCallback(() => {
    const proposals = activeDoc.analysis?.suggestedToc ?? [];
    if (proposals.length > 0) {
      applyTocProposals(activeDoc.id, proposals);
    } else {
      void analyzeNow();
    }
  }, [activeDoc.analysis?.suggestedToc, activeDoc.id, analyzeNow, applyTocProposals]);

  const defaultOpenAiHeight: 'M' | 'max' = splitViewOpen ? 'M' : 'max';

  useEffect(() => {
    if (splitViewOpen && aiDockHeight === 'max') {
      setAiDockHeight('M');
    }
  }, [aiDockHeight, splitViewOpen]);

  const handleAiCommand = useCallback(
    (kind: 'ai_toc' | 'ai_research' | 'ai_restructure' | 'ai_advice') => {
      setAiDockHeight((h) => (h === 'bar' ? defaultOpenAiHeight : h));
      if (kind === 'ai_toc') {
        setAiDockTab('structure');
        if (activeDoc.analysis?.suggestedToc.length) {
          applyTocProposals(activeDoc.id, activeDoc.analysis.suggestedToc);
        } else {
          void analyzeNow();
        }
      } else if (kind === 'ai_restructure') {
        setAiDockTab('structure');
        void restructureNow();
      } else if (kind === 'ai_advice') {
        setAiDockTab('advice');
      } else {
        setAiDockTab('missing');
        void researchCustomTopic('');
      }
    },
    [
      activeDoc.analysis?.suggestedToc,
      activeDoc.id,
      analyzeNow,
      applyTocProposals,
      defaultOpenAiHeight,
      researchCustomTopic,
      restructureNow,
    ]
  );

  const handleInsertSnippet = useCallback(
    (snippet: string, afterBlockId?: string) => {
      const insertedIds = insertMarkdownSnippet(
        activeDoc.id,
        snippet,
        afterBlockId
      );
      if (insertedIds.length > 0) {
        window.setTimeout(() => jumpToBlock(insertedIds[0]), 60);
      }
    },
    [activeDoc.id, insertMarkdownSnippet, jumpToBlock]
  );

  useEffect(() => {
    return () => {
      for (const url of Object.values(pdfBlobUrlsRef.current)) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  const bindLocalPdfBlob = useCallback((ctxId: string, file: File) => {
    pdfFilesRef.current.set(ctxId, file);
    const nextUrl = URL.createObjectURL(file);
    setPdfBlobUrls((prev) => {
      if (prev[ctxId]) {
        URL.revokeObjectURL(prev[ctxId]);
      }
      return { ...prev, [ctxId]: nextUrl };
    });
  }, []);

  const handleOpenLocalPdfForViewOnly = useCallback(
    async (file: File) => {
      const buffer = await file.arrayBuffer();
      const fallback = extractPdfTextFallback(buffer);
      const content = fallback.text.trim()
        ? fallback.text
        : '（左のPDF原本ビューアで閲覧中です。画像/圧縮PDFのため文字テキストもAIに読ませたい場合のみ、上部「AI文脈抽出」を押してください。）';
      const ctxId = addReferenceContext(activeDoc.id, {
        name: file.name,
        fileType: 'pdf',
        role: 'reference',
        content,
        summary: 'スプリットビュー閲覧用（API消費ゼロ・ローカル読み込み）',
        sizeBytes: file.size,
        enabled: true,
      });
      bindLocalPdfBlob(ctxId, file);
      setSplitContextId(ctxId);
      setSplitViewOpen(true);
    },
    [activeDoc.id, addReferenceContext, bindLocalPdfBlob]
  );

  const handleUploadPdfContextWithBlob = useCallback(
    async (file: File, role: ContextRole = 'reference') => {
      const ctxId = await extractPdfReference(file, role);
      if (ctxId) {
        bindLocalPdfBlob(ctxId, file);
        setSplitContextId(ctxId);
      }
    },
    [bindLocalPdfBlob, extractPdfReference]
  );

  const handleAddTextContextFileToSplit = useCallback(
    async (file: File) => {
      const text = await file.text();
      const lower = file.name.toLowerCase();
      const ctxId = addReferenceContext(activeDoc.id, {
        name: file.name,
        fileType: lower.endsWith('.txt') ? 'text' : 'md',
        role: 'reference',
        content: text,
        sizeBytes: file.size,
        enabled: true,
      });
      setSplitContextId(ctxId);
      setSplitViewOpen(true);
    },
    [activeDoc.id, addReferenceContext]
  );

  const handleDownloadWorkspaceBackup = useCallback(() => {
    const json = buildWorkspaceBackupJson(documents);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ai-editor-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [documents]);

  const handleSelectRefForSplit = useCallback(
    (ctxId: string) => {
      if (splitViewOpen && splitContextId === ctxId) {
        setSplitViewOpen(false);
      } else {
        setSplitContextId(ctxId);
        setSplitViewOpen(true);
      }
    },
    [splitContextId, splitViewOpen]
  );

  const handleRemoveReferenceWithCleanup = useCallback(
    (ctxId: string) => {
      pdfFilesRef.current.delete(ctxId);
      setPdfBlobUrls((prev) => {
        if (!prev[ctxId]) return prev;
        URL.revokeObjectURL(prev[ctxId]);
        const next = { ...prev };
        delete next[ctxId];
        return next;
      });
      removeReferenceContext(activeDoc.id, ctxId);
    },
    [activeDoc.id, removeReferenceContext]
  );

  const obsidianVaultControl = {
    isSupported: obsidianVault.isSupported,
    vaultName: obsidianVault.vaultName,
    isConnected: obsidianVault.isConnected,
    needsReconnect: obsidianVault.needsReconnect,
    autoSaveEnabled: obsidianVault.autoSaveEnabled,
    onToggleAutoSave: obsidianVault.setAutoSaveEnabled,
    isSyncing: obsidianVault.isSyncing,
    lastSavedAt: obsidianVault.lastSavedAt,
    vaultError: obsidianVault.vaultError,
    vaultFiles: obsidianVault.vaultFiles,
    onConnect: () => void obsidianVault.connectVault(),
    onReconnect: () => void obsidianVault.reconnectVault(),
    onDisconnect: () => void obsidianVault.disconnectVault(),
    onSaveAll: () => void obsidianVault.saveAllDocsNow(),
    onRefreshFiles: () => void obsidianVault.refreshVaultFiles(),
    onOpenVaultFile: (name: string) => void obsidianVault.openVaultFile(name),
    onClearError: obsidianVault.clearVaultError,
  };

  return (
    <div className="h-[100dvh] w-screen flex flex-col overflow-hidden bg-white text-[#2F3437]">
      <TopBar
        documents={documents}
        activeDoc={activeDoc}
        onSelectDoc={(id) => {
          setActiveBlockId(null);
          setActiveDocId(id);
        }}
        onCreateDoc={() => {
          setActiveBlockId(null);
          createDocument();
        }}
        onOpenDemoGuide={() => {
          setActiveBlockId(null);
          openOrCreateDemoGuide();
        }}
        onDeleteDoc={deleteDocument}
        onImportMarkdownFile={(rawText, fileName) => {
          setActiveBlockId(null);
          importMarkdownDocument(rawText, fileName);
        }}
        onImportWorkspaceBackup={(rawJson) => {
          setActiveBlockId(null);
          importWorkspaceBackupJson(rawJson);
        }}
        onDownloadWorkspaceBackup={handleDownloadWorkspaceBackup}
        obsidianVault={obsidianVaultControl}
        storageStats={storageStats}
        editorMode={activeDoc.editorMode}
        onChangeEditorMode={handleChangeEditorMode}
        exportOpen={showMarkdownModal}
        settingsOpen={showSettingsModal}
        canUndo={canUndo}
        canRedo={canRedo}
        undoCount={undoCount}
        onUndo={() => undo(activeDoc.id)}
        onRedo={() => redo(activeDoc.id)}
        syncingBlockId={syncingBlockId}
        syncingCount={syncingCount}
        isAnalyzing={isAnalyzing}
        isRestructuring={isRestructuring}
        isConvertingProse={isConvertingProse}
        rpmWaitInfo={rpmWaitInfo}
        pendingSyncCount={pendingSyncCount}
        syncedCount={syncedCount}
        totalBlocksCount={totalBlocksCount}
        settings={settings}
        onToggleAutoSync={() =>
          updateSettings({ autoSyncEnabled: !settings.autoSyncEnabled })
        }
        onSyncAllNow={handleSyncAllNow}
        onRestructureNow={() => void restructureNow()}
        onCancelSync={cancelSync}
        isVoiceActive={voice.isActive || isTranscribingAudio || queuedAudioCount > 0}
        onToggleVoice={() => {
          const next = !voicePanelOpen;
          setVoicePanelOpen(next);
          if (!next && voice.isActive) {
            voice.stopVoice();
          }
        }}
        splitViewOpen={splitViewOpen}
        onToggleSplitView={() => setSplitViewOpen((v) => !v)}
        onOpenMarkdown={() => setShowMarkdownModal(true)}
        onOpenSettings={() => setShowSettingsModal(true)}
      />

      {lastError && (
        <div className="shrink-0 border-b border-rose-200 bg-rose-50 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-800">
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span className="font-medium break-words">{lastError}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isRateLimited && (
              <button
                type="button"
                onClick={() => {
                  updateSettings({
                    syncModel: 'gemini-3.5-flash-lite',
                    model:
                      settings.model === 'gemini-4-neon'
                        ? 'gemini-4-hydrogen'
                        : settings.model,
                    rateLimitPreset: 'free-safe',
                  });
                  clearCooldownAndRetry();
                }}
                className="px-2.5 py-1 rounded bg-[#1E5F8A] hover:bg-[#164A6D] text-white font-medium"
              >
                軽量モデル(Flash-Lite)へ切替して再試行
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSettingsModal(true)}
              className="px-2.5 py-1 rounded border border-rose-300 bg-white hover:bg-rose-100/60 text-rose-800 font-medium"
            >
              設定を確認
            </button>
            <button
              type="button"
              onClick={() => {
                updateSettings({ forceDemoMode: true });
                clearError();
                commitAllEditingBlocks(activeDoc.id, false);
              }}
              className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white font-medium"
            >
              デモAIで続行
            </button>
            <button
              type="button"
              onClick={clearError}
              aria-label="エラーを閉じる"
              className="px-1.5 py-0.5 text-rose-600 hover:text-rose-900 font-bold"
            >
              ×
            </button>
          </div>
        </div>
      )}

      {activeDoc.lastRestructureSnapshot && (
        <div className="shrink-0 border-b border-[#BDD5E8] bg-[#EDF4F9]/70 px-4 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#154363]">
          <div className="flex items-center gap-1.5 min-w-0">
            <Wand2 className="w-3.5 h-3.5 text-[#1E5F8A] shrink-0" />
            <span className="truncate">
              全体を見直し・構造化しました（{activeDoc.lastRestructureSnapshot.summary}）
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => undoLastRestructure(activeDoc.id)}
              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded bg-white border border-[#BDD5E8] hover:bg-[#DCEAF5] text-[#1E5F8A] font-medium"
            >
              <RotateCcw className="w-3 h-3" />
              見直し前に戻す
            </button>
            <button
              type="button"
              onClick={() => dismissRestructureSnapshot(activeDoc.id)}
              title="この通知バナーを閉じる"
              aria-label="全体構造化バナーを閉じる"
              className="p-1 rounded hover:bg-[#DCEAF5] text-[#1E5F8A]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      <div className="flex-1 flex min-h-0 overflow-hidden relative">
        {splitViewOpen && (
          <ReferenceSplitPane
            contexts={activeDoc.referenceContexts ?? []}
            selectedContextId={splitContextId}
            pdfBlobUrls={pdfBlobUrls}
            widthPercent={splitWidthPercent}
            isExtractingPdf={isExtractingPdf}
            onSelectContext={setSplitContextId}
            onChangeWidthPercent={setSplitWidthPercent}
            onOpenLocalPdfForViewOnly={(file) =>
              void handleOpenLocalPdfForViewOnly(file)
            }
            onReattachPdfBlob={bindLocalPdfBlob}
            onExtractPdfWithAi={(ctxId) => {
              const file = pdfFilesRef.current.get(ctxId);
              if (file) {
                void extractPdfReference(file, 'reference', ctxId);
              }
            }}
            onAddTextContextFile={(file) =>
              void handleAddTextContextFileToSplit(file)
            }
            onQuoteToEditor={(snippet) =>
              handleInsertSnippet(snippet, activeBlockId ?? undefined)
            }
            onClose={() => setSplitViewOpen(false)}
          />
        )}

        <div className="flex-1 min-w-0 relative flex flex-col overflow-hidden">
          <EditorLeftRail
            doc={activeDoc}
            tocItems={tocItems}
            totalChars={totalChars}
            syncedCount={syncedCount}
            totalBlocksCount={totalBlocksCount}
            splitViewOpen={splitViewOpen}
            activeSplitContextId={splitContextId}
            structurePanelOpen={
              aiDockHeight !== 'bar' && aiDockTab === 'structure'
            }
            isRestructuring={isRestructuring}
            isExtractingPdf={isExtractingPdf}
            openContextNonce={openContextNonce}
            onJumpToBlock={jumpToBlock}
            onMoveSection={(headingId, dir) =>
              moveSection(activeDoc.id, headingId, dir)
            }
            onOpenStructureAiPanel={() => {
              setAiDockTab('structure');
              setAiDockHeight((h) => (h === 'bar' ? defaultOpenAiHeight : h));
            }}
            onApplySuggestedToc={handleApplySuggestedToc}
            onSelectRefForSplit={handleSelectRefForSplit}
            onOpenInSplitView={(ctxId) => {
              setSplitContextId(ctxId);
              setSplitViewOpen(true);
            }}
            onAddTextContext={(item) => addReferenceContext(activeDoc.id, item)}
            onUploadPdfContext={(file, role) =>
              void handleUploadPdfContextWithBlob(file, role)
            }
            onUpdateContext={(ctxId, patch) =>
              updateReferenceContext(activeDoc.id, ctxId, patch)
            }
            onRemoveContext={handleRemoveReferenceWithCleanup}
          />

          <BlockEditor
            doc={activeDoc}
            activeBlockId={activeBlockId}
            highlightedBlockId={highlightedBlockId}
            shiftLeftForAi={!splitViewOpen && aiDockHeight !== 'bar'}
            insertionPreviewBlockId={
              aiDockHeight !== 'bar' && aiDockTab === 'missing'
                ? insertionPreview?.afterBlockId ?? null
                : null
            }
            insertionPreviewLabel={
              aiDockHeight !== 'bar' && aiDockTab === 'missing'
                ? insertionPreview?.label ?? null
                : null
            }
          voiceControl={{
            panelOpen: voicePanelOpen,
            mode: voice.mode,
            geminiRealtimeChunking: voice.geminiRealtimeChunking,
            deferAiSyncDuringVoice,
            isListening: voice.isListening,
            isRecording: voice.isRecording,
            isTranscribing: isTranscribingAudio,
            queuedAudioCount,
            audioWaitSec,
            transcribedChunkCount,
            failedAudioChunks,
            interimTranscript: voice.interimTranscript,
            elapsedSec: voice.elapsedSec,
            segmentElapsedSec: voice.segmentElapsedSec,
            audioLevel: voice.audioLevel,
            chunkPolicyLabel: `約${voiceChunkConfig.minChunkSec}〜${voiceChunkConfig.maxChunkSec}秒・最大${voiceChunkConfig.maxTranscribeRpm}RPM保護`,
            voiceError: voice.voiceError,
            browserSpeechSupported: voice.browserSpeechSupported,
            mediaRecorderSupported: voice.mediaRecorderSupported,
            createNewBlockPerUtterance: voice.createNewBlockPerUtterance,
            onTogglePanel: () => {
              const next = !voicePanelOpen;
              setVoicePanelOpen(next);
              if (next && !voice.isActive) {
                voice.startVoice();
              } else if (!next && voice.isActive) {
                voice.stopVoice();
              }
            },
            onChangeMode: voice.switchMode,
            onToggleGeminiRealtimeChunking: voice.setGeminiRealtimeChunking,
            onToggleDeferAiSyncDuringVoice: setDeferAiSyncDuringVoice,
            onToggleNewBlockPerUtterance: voice.setCreateNewBlockPerUtterance,
            onFlushSegment: voice.flushCurrentSegment,
            onRetryFailedAudio: retryFailedAudio,
            onDownloadFailedAudio: downloadFailedAudio,
            onDismissFailedAudio: dismissFailedAudio,
            onStart: () => voice.startVoice(),
            onStop: voice.stopVoice,
            onCancel: () => {
              voice.cancelVoice();
              setVoicePanelOpen(false);
            },
            onClearError: voice.clearVoiceError,
          }}
          onSetActiveBlockId={setActiveBlockId}
          onUpdateMeta={(patch) => updateDocumentMeta(activeDoc.id, patch)}
          onChangeBlockContent={(blockId, content, typeOverride) =>
            updateBlockContent(activeDoc.id, blockId, content, typeOverride)
          }
          onChangeBlockType={(blockId, type, checked) =>
            changeBlockType(activeDoc.id, blockId, type, checked)
          }
          onIndentBlock={(blockId, delta) =>
            indentBlock(activeDoc.id, blockId, delta)
          }
          onToggleTodo={(blockId) => toggleTodoChecked(activeDoc.id, blockId)}
          onCommitBlock={(blockId) => commitBlock(activeDoc.id, blockId)}
          onInsertBlockAfter={(afterId, initial) =>
            insertBlockAfter(activeDoc.id, afterId, initial)
          }
          onPasteBlocks={(blockId, parsed) =>
            pasteBlocksAt(activeDoc.id, blockId, parsed)
          }
          onDeleteBlock={(blockId) => deleteBlock(activeDoc.id, blockId)}
          onBulkDelete={(ids) => deleteBlocks(activeDoc.id, ids)}
          onBulkChangeType={(ids, type) =>
            changeBlocksType(activeDoc.id, ids, type)
          }
          onBulkIndent={(ids, delta) => indentBlocks(activeDoc.id, ids, delta)}
          onBulkMoveDirection={(ids, dir) =>
            moveBlocksDirection(activeDoc.id, ids, dir)
          }
          onBulkDuplicate={(ids) => duplicateBlocks(activeDoc.id, ids)}
          onBulkResync={(ids) => {
            setActiveBlockId(null);
            markBlocksForResync(activeDoc.id, ids);
          }}
          onReorderBlocks={(srcId, tgtId) =>
            reorderBlocks(activeDoc.id, srcId, tgtId)
          }
          onMoveSection={(headingId, dir) =>
            moveSection(activeDoc.id, headingId, dir)
          }
          onRevertToRaw={(blockId) => revertBlockToRaw(activeDoc.id, blockId)}
          onResyncBlock={(blockId) => {
            setActiveBlockId(null);
            markBlockForResync(activeDoc.id, blockId);
          }}
          onApplyPending={(blockId) =>
            applyPendingSuggestion(activeDoc.id, blockId)
          }
          onDismissPending={(blockId) =>
            dismissPendingSuggestion(activeDoc.id, blockId)
          }
          onAiCommand={handleAiCommand}
          isConvertingProse={isConvertingProse}
          onGenerateProse={(force) => {
            setActiveBlockId(null);
            void generateProseFromMemo({ force });
          }}
          onOpenStyleTab={() => {
            setAiDockTab('structure');
            setAiDockHeight(defaultOpenAiHeight);
          }}
          onOpenContextTab={() => {
            if (typeof window !== 'undefined' && window.innerWidth < 768) {
              setSplitViewOpen(true);
            } else {
              setOpenContextNonce((n) => n + 1);
            }
          }}
          onOpenReferenceInSplit={(ctxId) => {
            setSplitContextId(ctxId);
            setSplitViewOpen(true);
          }}
          onUploadPdfContext={(file, role) =>
            void handleUploadPdfContextWithBlob(file, role ?? 'reference')
          }
          onImportMarkdownFile={(rawText, fileName) => {
            setActiveBlockId(null);
            importMarkdownDocument(rawText, fileName);
          }}
        />

          <AiDockPanel
            doc={activeDoc}
            activeTab={aiDockTab}
            dockHeight={aiDockHeight}
            defaultOpenHeight={defaultOpenAiHeight}
            onChangeTab={setAiDockTab}
            onChangeHeight={setAiDockHeight}
            isAnalyzing={isAnalyzing}
            isResearching={isResearching}
            isRestructuring={isRestructuring}
            isConvertingProse={isConvertingProse}
            isAdvising={isAdvising}
            defaultUseGoogleSearch={settings.useGoogleSearch}
            onAnalyzeNow={() => {
              commitAllEditingBlocks(activeDoc.id, false);
              void analyzeNow();
            }}
            onRestructureNow={() => void restructureNow()}
            onUndoRestructure={() => undoLastRestructure(activeDoc.id)}
            onOpenBrainstorm={() => setShowBrainstormModal(true)}
            onResearchCustom={(q) => void researchCustomTopic(q)}
            onAskAdvice={(concern, opts) => void askAdvice(concern, opts)}
            onClearAdviceHistory={() => clearAdviceHistory(activeDoc.id)}
            onInsertSnippet={handleInsertSnippet}
            onJumpToBlock={jumpToBlock}
            onRevertBlock={(blockId) => revertBlockToRaw(activeDoc.id, blockId)}
            onApplyToc={handleApplySuggestedToc}
            onDismissMissing={(missingId) =>
              dismissMissingElement(activeDoc.id, missingId)
            }
            onDismissExample={(exampleId) =>
              dismissConcreteExample(activeDoc.id, exampleId)
            }
            onPreviewInsertionTarget={setInsertionPreview}
            onUpdateGoal={(goal) => updateDocumentMeta(activeDoc.id, { goal })}
            onChangeWritingStyle={(writingStyle) =>
              updateDocumentMeta(activeDoc.id, { writingStyle })
            }
            onChangeStyleProfile={(styleProfile) =>
              updateDocumentMeta(activeDoc.id, { styleProfile })
            }
            onApplyStyleConversion={handleApplyStyleConversion}
            onGenerateProse={(force) => {
              setActiveBlockId(null);
              void generateProseFromMemo({ force });
            }}
            onSwitchToMemo={() => handleChangeEditorMode('memo')}
            onSwitchToProseAndGenerate={() => {
              setActiveBlockId(null);
              if (activeDoc.proseBlocks.length === 0) {
                const mappedStyle = mapMemoGoalToWritingStyle(
                  activeDoc.goal?.preset
                );
                if (mappedStyle && mappedStyle !== activeDoc.writingStyle) {
                  updateDocumentMeta(activeDoc.id, { writingStyle: mappedStyle });
                }
              }
              setEditorMode(activeDoc.id, 'prose');
              window.setTimeout(() => {
                void generateProseFromMemo({ force: true });
              }, 40);
            }}
          />
        </div>
      </div>

      <MobileBottomBar
        editorMode={activeDoc.editorMode}
        references={activeDoc.referenceContexts ?? []}
        splitViewOpen={splitViewOpen}
        activeSplitContextId={splitContextId}
        aiDockTab={aiDockTab}
        aiDockHeight={aiDockHeight}
        completenessScore={activeDoc.analysis?.completenessScore}
        onSelectRefForSplit={handleSelectRefForSplit}
        onOpenReferenceSheet={() => {
          setSplitViewOpen(true);
        }}
        onSelectAiTab={(tab) => {
          if (aiDockHeight !== 'bar' && aiDockTab === tab) {
            setAiDockHeight('bar');
          } else {
            setAiDockTab(tab);
            setAiDockHeight(defaultOpenAiHeight);
          }
        }}
      />

      <Suspense fallback={null}>
        {showBrainstormModal && (
          <BrainstormModal
            doc={activeDoc}
            isBrainstorming={isBrainstorming}
            onGenerateBrainstorm={(topic, goal, mode) =>
              void generateBrainstormOutline(topic, goal, mode)
            }
            onInsertSnippet={handleInsertSnippet}
            onSwitchToAdviceChat={() => {
              setShowBrainstormModal(false);
              setAiDockTab('advice');
              setAiDockHeight((h) => (h === 'bar' ? defaultOpenAiHeight : h));
            }}
            onClose={() => setShowBrainstormModal(false)}
          />
        )}

        {showMarkdownModal && (
          <MarkdownModal
            doc={activeDoc}
            settings={settings}
            onClose={() => setShowMarkdownModal(false)}
          />
        )}

        {showSettingsModal && (
          <SettingsModal
            settings={settings}
            onUpdateSettings={updateSettings}
            onClose={() => setShowSettingsModal(false)}
          />
        )}
      </Suspense>
    </div>
  );
}

export default App;
