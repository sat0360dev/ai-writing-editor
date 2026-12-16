import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, RotateCcw, Wand2, X } from 'lucide-react';
import { BlockEditor } from './components/BlockEditor';
import { RightPanel, type RightPanelTab } from './components/RightPanel';
import { SidebarLeft, type SidebarLeftTab } from './components/SidebarLeft';
import { TopBar } from './components/TopBar';
import { useAiSyncQueue } from './hooks/useAiSyncQueue';
import { getActiveDocBlocks, useDocuments } from './hooks/useDocuments';
import { useVoiceInput } from './hooks/useVoiceInput';
import type { EditorMode, EditorSettings, StyleProfile } from './types/editor';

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

  const [leftOpen, setLeftOpen] = useState(true);
  const [leftTab, setLeftTab] = useState<SidebarLeftTab>('toc');
  const [rightOpen, setRightOpen] = useState(true);
  const [rightTab, setRightTab] = useState<RightPanelTab>('missing');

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
  } = useDocuments();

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
    clearError,
  } = useAiSyncQueue({
    activeDoc,
    activeBlockId,
    settings,
    updateDocument,
    setDocumentAnalysis,
    setDocumentBrainstorm,
    setDocumentExamples,
    appendEditLog,
    applyRestructuredBlocks,
    setProseBlocks,
    appendDocumentAdvice,
    addReferenceContext,
  });

  const activeDocIdRef = useRef(activeDoc.id);
  activeDocIdRef.current = activeDoc.id;
  const activeBlockIdRef = useRef(activeBlockId);
  activeBlockIdRef.current = activeBlockId;
  const createNewBlockPerUtteranceRef = useRef(true);

  const handleVoiceTranscript = useCallback(
    (transcript: string) => {
      const insertedId = appendVoiceTranscript(activeDocIdRef.current, transcript, {
        activeBlockId: activeBlockIdRef.current,
        createNewBlock: createNewBlockPerUtteranceRef.current,
      });
      if (insertedId) {
        setActiveBlockId(null);
      }
    },
    [appendVoiceTranscript]
  );

  const voice = useVoiceInput({
    onFinalTranscript: handleVoiceTranscript,
    onRecordedAudio: async (blob) => {
      const text = await transcribeRecordedAudio(blob);
      if (text) {
        handleVoiceTranscript(text);
      }
    },
  });
  createNewBlockPerUtteranceRef.current = voice.createNewBlockPerUtterance;

  const activeBlocks = useMemo(() => getActiveDocBlocks(activeDoc), [activeDoc]);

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
        setLeftOpen(true);
        setLeftTab('style');
        if (activeDoc.proseBlocks.length === 0) {
          window.setTimeout(() => {
            void generateProseFromMemo({ force: true });
          }, 40);
        }
      }
    },
    [
      activeDoc.id,
      activeDoc.proseBlocks.length,
      generateProseFromMemo,
      setEditorMode,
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

  const handleAiCommand = useCallback(
    (kind: 'ai_toc' | 'ai_research' | 'ai_restructure' | 'ai_advice') => {
      setRightOpen(true);
      if (kind === 'ai_toc') {
        setRightTab('structure');
        if (activeDoc.analysis?.suggestedToc.length) {
          applyTocProposals(activeDoc.id, activeDoc.analysis.suggestedToc);
        } else {
          void analyzeNow();
        }
      } else if (kind === 'ai_restructure') {
        setRightTab('structure');
        void restructureNow();
      } else if (kind === 'ai_advice') {
        setRightTab('advice');
      } else {
        setRightTab('missing');
        void researchCustomTopic('');
      }
    },
    [
      activeDoc.analysis?.suggestedToc,
      activeDoc.id,
      analyzeNow,
      applyTocProposals,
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

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-white text-[#2F3437]">
      <TopBar
        docTitle={activeDoc.title}
        docIcon={activeDoc.icon}
        writingStyle={activeDoc.writingStyle}
        editorMode={activeDoc.editorMode}
        onChangeWritingStyle={(writingStyle) =>
          updateDocumentMeta(activeDoc.id, { writingStyle })
        }
        onChangeEditorMode={handleChangeEditorMode}
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        exportOpen={showMarkdownModal}
        settingsOpen={showSettingsModal}
        onToggleLeft={() => setLeftOpen((v) => !v)}
        onToggleRight={() => setRightOpen((v) => !v)}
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
        isVoiceActive={voice.isActive || isTranscribingAudio}
        onToggleVoice={() => {
          setVoicePanelOpen((prev) => {
            const next = !prev;
            if (!next && voice.isActive) {
              voice.stopVoice();
            }
            return next;
          });
        }}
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

      <div className="flex-1 flex min-h-0 overflow-hidden">
        {leftOpen && (
          <SidebarLeft
            documents={documents}
            activeDoc={activeDoc}
            activeTab={leftTab}
            onChangeTab={setLeftTab}
            isConvertingProse={isConvertingProse}
            isRestructuring={isRestructuring}
            isExtractingPdf={isExtractingPdf}
            onSelectDoc={(id) => {
              setActiveBlockId(null);
              setActiveDocId(id);
            }}
            onCreateDoc={() => {
              setActiveBlockId(null);
              createDocument();
            }}
            onImportMarkdownFile={(rawText, fileName) => {
              setActiveBlockId(null);
              importMarkdownDocument(rawText, fileName);
            }}
            onDeleteDoc={deleteDocument}
            onJumpToBlock={jumpToBlock}
            onMoveSection={(headingId, dir) =>
              moveSection(activeDoc.id, headingId, dir)
            }
            onApplySuggestedToc={handleApplySuggestedToc}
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
              setEditorMode(activeDoc.id, 'prose');
              window.setTimeout(() => {
                void generateProseFromMemo({ force: true });
              }, 40);
            }}
            onAddTextContext={(item) => addReferenceContext(activeDoc.id, item)}
            onUploadPdfContext={(file, role) =>
              void extractPdfReference(file, role)
            }
            onUpdateContext={(ctxId, patch) =>
              updateReferenceContext(activeDoc.id, ctxId, patch)
            }
            onRemoveContext={(ctxId) =>
              removeReferenceContext(activeDoc.id, ctxId)
            }
          />
        )}

        <BlockEditor
          doc={activeDoc}
          activeBlockId={activeBlockId}
          highlightedBlockId={highlightedBlockId}
          insertionPreviewBlockId={
            rightOpen && rightTab === 'missing'
              ? insertionPreview?.afterBlockId ?? null
              : null
          }
          insertionPreviewLabel={
            rightOpen && rightTab === 'missing'
              ? insertionPreview?.label ?? null
              : null
          }
          voiceControl={{
            panelOpen: voicePanelOpen,
            mode: voice.mode,
            isListening: voice.isListening,
            isRecording: voice.isRecording,
            isTranscribing: isTranscribingAudio,
            interimTranscript: voice.interimTranscript,
            elapsedSec: voice.elapsedSec,
            voiceError: voice.voiceError,
            browserSpeechSupported: voice.browserSpeechSupported,
            mediaRecorderSupported: voice.mediaRecorderSupported,
            createNewBlockPerUtterance: voice.createNewBlockPerUtterance,
            onTogglePanel: () => {
              setVoicePanelOpen((prev) => {
                const next = !prev;
                if (next && !voice.isActive) {
                  voice.startVoice();
                } else if (!next && voice.isActive) {
                  voice.stopVoice();
                }
                return next;
              });
            },
            onChangeMode: voice.switchMode,
            onToggleNewBlockPerUtterance: voice.setCreateNewBlockPerUtterance,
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
            setLeftOpen(true);
            setLeftTab('style');
          }}
          onOpenContextTab={() => {
            setLeftOpen(true);
            setLeftTab('context');
          }}
          onUploadPdfContext={(file, role) =>
            void extractPdfReference(file, role ?? 'reference')
          }
          onImportMarkdownFile={(rawText, fileName) => {
            setActiveBlockId(null);
            importMarkdownDocument(rawText, fileName);
          }}
        />

        {rightOpen && (
          <RightPanel
            doc={activeDoc}
            activeTab={rightTab}
            onChangeTab={setRightTab}
            isAnalyzing={isAnalyzing}
            isResearching={isResearching}
            isRestructuring={isRestructuring}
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
          />
        )}
      </div>

      <Suspense fallback={null}>
        {showBrainstormModal && (
          <BrainstormModal
            doc={activeDoc}
            isBrainstorming={isBrainstorming}
            onGenerateBrainstorm={(topic, goal, mode) =>
              void generateBrainstormOutline(topic, goal, mode)
            }
            onInsertSnippet={handleInsertSnippet}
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
