import { useCallback, useEffect, useState } from 'react';
import type {
  Block,
  BlockType,
  BrainstormOutline,
  ConcreteExample,
  DocumentAdvice,
  DocumentAnalysis,
  DocumentData,
  DocumentGoal,
  EditLogEntry,
  EditorMode,
  ReferenceContextItem,
  StyleProfile,
  TocProposal,
  ToneLevel,
  WritingStyle,
} from '../types/editor';
import { DEFAULT_DOCUMENT_GOAL } from '../utils/goalProfile';
import {
  applyTocProposalsToBlocks,
  moveBlockSubtree,
  moveSectionByStep,
  parseMarkdownDocument,
  parseMarkdownSnippetToBlocks,
  type ParsedBlockItem,
} from '../utils/markdown';
import type { RestructuredBlockInput } from '../services/aiClient';
import {
  createBlankDocument,
  createId,
  createInitialDocuments,
  createWelcomeDemoDocument,
} from '../utils/sampleDocs';
import {
  deriveToneLevelFromProfile,
  getDefaultStyleProfile,
  normalizeWritingStyle,
} from '../utils/styleProfile';
import { parseObsidianMarkdown } from '../utils/obsidianFormat';
import {
  isLikelyIncompleteJapaneseUtterance,
  isNearDuplicateTranscript,
  mergeContinuationText,
} from '../utils/voiceTranscriptGuard';

const STORAGE_DOCS_KEY = 'ai-writing-editor:documents:v1';
const STORAGE_ACTIVE_DOC_KEY = 'ai-writing-editor:active-doc-id:v1';
const STORAGE_QUOTA_BYTES = 5 * 1024 * 1024;
const MAX_HISTORY_ENTRIES = 50;
const COALESCE_WINDOW_MS = 900;

export interface DocumentHistorySnapshot {
  title: string;
  icon: string;
  writingStyle: WritingStyle;
  toneLevel: ToneLevel;
  styleProfile: StyleProfile;
  goal?: DocumentGoal;
  editorMode: EditorMode;
  blocks: Block[];
  proseBlocks: Block[];
  proseSourceSig?: string;
}

export interface DocHistoryStack {
  past: DocumentHistorySnapshot[];
  future: DocumentHistorySnapshot[];
}

export interface UpdateHistoryOptions {
  mode?: 'none' | 'push' | 'coalesce';
  coalesceKey?: string;
}

export function captureDocumentSnapshot(
  doc: DocumentData
): DocumentHistorySnapshot {
  return {
    title: doc.title,
    icon: doc.icon,
    writingStyle: doc.writingStyle,
    toneLevel: doc.toneLevel,
    styleProfile: { ...doc.styleProfile },
    goal: doc.goal ? { ...doc.goal } : undefined,
    editorMode: doc.editorMode,
    blocks: doc.blocks.map((b) => ({ ...b })),
    proseBlocks: doc.proseBlocks.map((b) => ({ ...b })),
    proseSourceSig: doc.proseSourceSig,
  };
}

export function restoreDocumentSnapshot(
  doc: DocumentData,
  snap: DocumentHistorySnapshot
): DocumentData {
  const normalize = (blocks: Block[]): Block[] =>
    blocks.map((b) => ({
      ...b,
      status: b.status === 'syncing' ? 'committed' : b.status,
    }));
  return {
    ...doc,
    title: snap.title,
    icon: snap.icon,
    writingStyle: snap.writingStyle,
    toneLevel: snap.toneLevel,
    styleProfile: snap.styleProfile
      ? { ...snap.styleProfile }
      : getDefaultStyleProfile(snap.writingStyle),
    goal: snap.goal ? { ...snap.goal } : doc.goal,
    editorMode: snap.editorMode,
    blocks: normalize(snap.blocks),
    proseBlocks: normalize(snap.proseBlocks),
    proseSourceSig: snap.proseSourceSig,
    updatedAt: new Date().toISOString(),
  };
}

export function pushHistoryEntry(
  stack: DocHistoryStack | undefined,
  snapshot: DocumentHistorySnapshot,
  maxEntries = MAX_HISTORY_ENTRIES
): DocHistoryStack {
  const currentPast = stack?.past ?? [];
  const nextPast = [...currentPast, snapshot];
  const trimmedPast =
    nextPast.length > maxEntries
      ? nextPast.slice(nextPast.length - maxEntries)
      : nextPast;
  return {
    past: trimmedPast,
    future: [],
  };
}

function isIndentableType(type: BlockType): boolean {
  return type === 'bullet' || type === 'numbered' || type === 'todo';
}

function createBlankBlock(editorMode: EditorMode): Block {
  return {
    id: createId('blk'),
    type: editorMode === 'prose' ? 'paragraph' : 'bullet',
    indent: 0,
    content: '',
    status: 'editing',
    revision: 0,
    lastSyncedRevision: 0,
  };
}

export function applyVoiceTranscriptToBlocks(
  blocks: Block[],
  rawText: string,
  editorMode: EditorMode,
  options?: {
    activeBlockId?: string | null;
    createNewBlock?: boolean;
    mergeIntoBlockId?: string | null;
    autoMergeIncomplete?: boolean;
  }
): { blocks: Block[]; targetBlockId: string | null } {
  const text = rawText.trim();
  if (!text) return { blocks, targetBlockId: null };

  const createNew = options?.createNewBlock ?? true;
  const activeIdx = options?.activeBlockId
    ? blocks.findIndex((b) => b.id === options.activeBlockId)
    : -1;
  const hasCursorDirective = activeIdx >= 0;

  // When cursor is NOT explicitly placed, record all voice input as plain paragraph text
  // (`voiceRawPending: true`) so full-document analysis -> structuring organizes it afterward.
  if (!hasCursorDirective) {
    const lastIdx = blocks.length - 1;
    const trailing = lastIdx >= 0 ? blocks[lastIdx] : undefined;

    if (
      trailing &&
      trailing.content.trim() === '' &&
      trailing.type !== 'divider'
    ) {
      return {
        targetBlockId: trailing.id,
        blocks: blocks.map((b) =>
          b.id === trailing.id
            ? {
                ...b,
                type: 'paragraph',
                indent: 0,
                content: text,
                status: 'committed',
                revision: b.revision + 1,
                aiLocked: false,
                voiceRawPending: true,
                syncError: undefined,
              }
            : b
        ),
      };
    }

    if (options?.mergeIntoBlockId) {
      const prevVoiceBlock = blocks.find(
        (b) => b.id === options.mergeIntoBlockId
      );
      const prevTrimmed = prevVoiceBlock?.content.trim() ?? '';
      if (
        prevVoiceBlock &&
        prevVoiceBlock.type !== 'divider' &&
        prevTrimmed.length > 0 &&
        isNearDuplicateTranscript(prevTrimmed, text)
      ) {
        if (text.length > prevTrimmed.length) {
          return {
            targetBlockId: prevVoiceBlock.id,
            blocks: blocks.map((b) =>
              b.id === prevVoiceBlock.id
                ? {
                    ...b,
                    type: 'paragraph',
                    indent: 0,
                    content: text,
                    status: 'committed',
                    revision: b.revision + 1,
                    aiLocked: false,
                    voiceRawPending: true,
                    syncError: undefined,
                  }
                : b
            ),
          };
        }
        return { targetBlockId: prevVoiceBlock.id, blocks };
      }
    }

    if (
      createNew &&
      options?.autoMergeIncomplete !== false &&
      options?.mergeIntoBlockId
    ) {
      const prevVoiceBlock = blocks.find(
        (b) => b.id === options.mergeIntoBlockId
      );
      const prevTrimmed = prevVoiceBlock?.content.trim() ?? '';
      if (
        prevVoiceBlock &&
        prevVoiceBlock.type !== 'divider' &&
        (prevVoiceBlock.status === 'committed' ||
          prevVoiceBlock.status === 'editing') &&
        prevTrimmed.length > 0 &&
        prevTrimmed.length < 320 &&
        isLikelyIncompleteJapaneseUtterance(prevTrimmed)
      ) {
        const merged = mergeContinuationText(prevTrimmed, text);
        const keepRawPending = prevVoiceBlock.voiceRawPending ?? true;
        return {
          targetBlockId: prevVoiceBlock.id,
          blocks: blocks.map((b) =>
            b.id === prevVoiceBlock.id
              ? {
                  ...b,
                  content: merged,
                  status: 'committed',
                  revision: b.revision + 1,
                  aiLocked: false,
                  voiceRawPending: keepRawPending,
                  syncError: undefined,
                }
              : b
          ),
        };
      }
    }

    if (
      !createNew &&
      trailing &&
      trailing.type === 'paragraph'
    ) {
      const joined = mergeContinuationText(trailing.content, text);
      return {
        targetBlockId: trailing.id,
        blocks: blocks.map((b) =>
          b.id === trailing.id
            ? {
                ...b,
                content: joined,
                status: 'committed',
                revision: b.revision + 1,
                aiLocked: false,
                voiceRawPending: true,
                syncError: undefined,
              }
            : b
        ),
      };
    }

    const newBlockId = createId('blk');
    const newPlainBlock: Block = {
      id: newBlockId,
      type: 'paragraph',
      indent: 0,
      content: text,
      status: 'committed',
      revision: 1,
      lastSyncedRevision: 0,
      voiceRawPending: true,
    };
    return {
      targetBlockId: newBlockId,
      blocks: [...blocks, newPlainBlock],
    };
  }

  // Cursor explicitly placed on a target block: follow target block structure/indent
  const target = blocks[activeIdx];
  const defaultType: BlockType =
    editorMode === 'prose' ? 'paragraph' : 'bullet';

  if (target && target.content.trim() === '' && target.type !== 'divider') {
    return {
      targetBlockId: target.id,
      blocks: blocks.map((b) =>
        b.id === target.id
          ? {
              ...b,
              content: text,
              status: 'committed',
              revision: b.revision + 1,
              aiLocked: false,
              voiceRawPending: false,
              syncError: undefined,
            }
          : b
      ),
    };
  }

  if (options?.mergeIntoBlockId) {
    const prevVoiceBlock = blocks.find(
      (b) => b.id === options.mergeIntoBlockId
    );
    const prevTrimmed = prevVoiceBlock?.content.trim() ?? '';
    if (
      prevVoiceBlock &&
      prevVoiceBlock.type !== 'divider' &&
      prevTrimmed.length > 0 &&
      isNearDuplicateTranscript(prevTrimmed, text)
    ) {
      if (text.length > prevTrimmed.length) {
        return {
          targetBlockId: prevVoiceBlock.id,
          blocks: blocks.map((b) =>
            b.id === prevVoiceBlock.id
              ? {
                  ...b,
                  content: text,
                  status: 'committed',
                  revision: b.revision + 1,
                  aiLocked: false,
                  voiceRawPending: false,
                  syncError: undefined,
                }
              : b
          ),
        };
      }
      return { targetBlockId: prevVoiceBlock.id, blocks };
    }
  }

  if (
    createNew &&
    options?.autoMergeIncomplete !== false &&
    options?.mergeIntoBlockId
  ) {
    const prevVoiceBlock = blocks.find(
      (b) => b.id === options.mergeIntoBlockId
    );
    const prevTrimmed = prevVoiceBlock?.content.trim() ?? '';
    if (
      prevVoiceBlock &&
      prevVoiceBlock.type !== 'divider' &&
      (prevVoiceBlock.status === 'committed' ||
        prevVoiceBlock.status === 'editing') &&
      prevTrimmed.length > 0 &&
      prevTrimmed.length < 320 &&
      isLikelyIncompleteJapaneseUtterance(prevTrimmed)
    ) {
      const merged = mergeContinuationText(prevTrimmed, text);
      return {
        targetBlockId: prevVoiceBlock.id,
        blocks: blocks.map((b) =>
          b.id === prevVoiceBlock.id
            ? {
                ...b,
                content: merged,
                status: 'committed',
                revision: b.revision + 1,
                aiLocked: false,
                voiceRawPending: false,
                syncError: undefined,
              }
            : b
        ),
      };
    }
  }

  if (!createNew && target && target.type !== 'divider') {
    const joined = mergeContinuationText(target.content, text);
    return {
      targetBlockId: target.id,
      blocks: blocks.map((b) =>
        b.id === target.id
          ? {
              ...b,
              content: joined,
              status: 'committed',
              revision: b.revision + 1,
              aiLocked: false,
              voiceRawPending: false,
              syncError: undefined,
            }
          : b
      ),
    };
  }

  const newBlockId = createId('blk');
  const nextBlock: Block = {
    id: newBlockId,
    type:
      target &&
      (target.type === 'bullet' ||
        target.type === 'numbered' ||
        target.type === 'todo')
        ? target.type
        : defaultType,
    indent: target?.indent ?? 0,
    content: text,
    status: 'committed',
    revision: 1,
    lastSyncedRevision: 0,
    voiceRawPending: false,
  };
  const nextBlocks = [...blocks];
  nextBlocks.splice(activeIdx + 1, 0, nextBlock);
  return {
    targetBlockId: newBlockId,
    blocks: nextBlocks,
  };
}

export function getActiveDocBlocks(doc: DocumentData): Block[] {
  return doc.editorMode === 'prose' ? doc.proseBlocks : doc.blocks;
}

function withActiveDocBlocks(
  doc: DocumentData,
  updater: (blocks: Block[]) => Block[]
): DocumentData {
  if (doc.editorMode === 'prose') {
    return { ...doc, proseBlocks: updater(doc.proseBlocks) };
  }
  return { ...doc, blocks: updater(doc.blocks) };
}

function normalizeLoadedBlocks(blocks: unknown): Block[] {
  if (!Array.isArray(blocks)) return [];
  return (blocks as Block[]).map((b) =>
    b.status === 'syncing' ? { ...b, status: 'committed' } : b
  );
}

function loadInitialDocs(): DocumentData[] {
  try {
    const raw = localStorage.getItem(STORAGE_DOCS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DocumentData[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((doc) => {
          const normalizedStyle = normalizeWritingStyle(doc.writingStyle);
          const styleProfile =
            doc.styleProfile ?? getDefaultStyleProfile(normalizedStyle);
          return {
            ...doc,
            writingStyle: normalizedStyle,
            editorMode: doc.editorMode ?? 'memo',
            toneLevel:
              doc.toneLevel ?? deriveToneLevelFromProfile(styleProfile),
            styleProfile,
            goal: doc.goal ?? { ...DEFAULT_DOCUMENT_GOAL },
            referenceContexts: Array.isArray(doc.referenceContexts)
              ? doc.referenceContexts
              : [],
            adviceHistory: Array.isArray(doc.adviceHistory)
              ? doc.adviceHistory
              : [],
            brainstormOutline: doc.brainstormOutline ?? null,
            blocks: normalizeLoadedBlocks(doc.blocks),
            proseBlocks: normalizeLoadedBlocks(doc.proseBlocks),
          };
        });
      }
    }
  } catch {
    // ignore storage errors
  }
  return createInitialDocuments();
}

interface DocumentsStoreState {
  documents: DocumentData[];
  historyByDocId: Record<string, DocHistoryStack>;
  lastCoalesce: { docId: string; key: string; ts: number } | null;
}

export function useDocuments() {
  const [storeState, setStoreState] = useState<DocumentsStoreState>(() => ({
    documents: loadInitialDocs(),
    historyByDocId: {},
    lastCoalesce: null,
  }));
  const [activeDocId, setActiveDocId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_ACTIVE_DOC_KEY);
      if (saved) return saved;
    } catch {
      // ignore
    }
    return loadInitialDocs()[0].id;
  });

  const [storageBytes, setStorageBytes] = useState(0);
  const [quotaExceeded, setQuotaExceeded] = useState(false);

  const documents = storeState.documents;

  useEffect(() => {
    try {
      const serialized = JSON.stringify(documents);
      setStorageBytes(serialized.length * 2);
      localStorage.setItem(STORAGE_DOCS_KEY, serialized);
      setQuotaExceeded(false);
    } catch {
      setQuotaExceeded(true);
    }
  }, [documents]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ACTIVE_DOC_KEY, activeDocId);
    } catch {
      // ignore
    }
  }, [activeDocId]);

  const activeDoc =
    documents.find((d) => d.id === activeDocId) ?? documents[0];

  const updateDocument = useCallback(
    (
      docId: string,
      updater: (doc: DocumentData) => DocumentData,
      historyOpt?: UpdateHistoryOptions
    ) => {
      const mode = historyOpt?.mode ?? 'none';
      const coalesceKey = historyOpt?.coalesceKey ?? '';
      const nowMs = Date.now();

      setStoreState((prev) => {
        const targetIndex = prev.documents.findIndex((d) => d.id === docId);
        if (targetIndex === -1) return prev;
        const currentDoc = prev.documents[targetIndex];
        const nextDocRaw = updater(currentDoc);
        if (nextDocRaw === currentDoc) return prev;

        const nextDoc: DocumentData = {
          ...nextDocRaw,
          updatedAt: new Date().toISOString(),
        };
        const nextDocs = [...prev.documents];
        nextDocs[targetIndex] = nextDoc;

        if (mode === 'none') {
          return {
            ...prev,
            documents: nextDocs,
          };
        }

        if (mode === 'coalesce') {
          const sameWindow =
            prev.lastCoalesce !== null &&
            prev.lastCoalesce.docId === docId &&
            prev.lastCoalesce.key === coalesceKey &&
            nowMs - prev.lastCoalesce.ts < COALESCE_WINDOW_MS;

          if (sameWindow) {
            return {
              ...prev,
              documents: nextDocs,
              lastCoalesce: { docId, key: coalesceKey, ts: nowMs },
            };
          }

          return {
            documents: nextDocs,
            historyByDocId: {
              ...prev.historyByDocId,
              [docId]: pushHistoryEntry(
                prev.historyByDocId[docId],
                captureDocumentSnapshot(currentDoc)
              ),
            },
            lastCoalesce: { docId, key: coalesceKey, ts: nowMs },
          };
        }

        // mode === 'push'
        return {
          documents: nextDocs,
          historyByDocId: {
            ...prev.historyByDocId,
            [docId]: pushHistoryEntry(
              prev.historyByDocId[docId],
              captureDocumentSnapshot(currentDoc)
            ),
          },
          lastCoalesce: null,
        };
      });
    },
    []
  );

  const undo = useCallback((docId: string) => {
    setStoreState((prev) => {
      const stack = prev.historyByDocId[docId];
      if (!stack || stack.past.length === 0) return prev;
      const idx = prev.documents.findIndex((d) => d.id === docId);
      if (idx === -1) return prev;
      const currentDoc = prev.documents[idx];
      const snap = stack.past[stack.past.length - 1];
      const nextPast = stack.past.slice(0, -1);
      const nextFuture = [captureDocumentSnapshot(currentDoc), ...stack.future].slice(
        0,
        MAX_HISTORY_ENTRIES
      );
      const nextDocs = [...prev.documents];
      nextDocs[idx] = restoreDocumentSnapshot(currentDoc, snap);
      return {
        documents: nextDocs,
        historyByDocId: {
          ...prev.historyByDocId,
          [docId]: { past: nextPast, future: nextFuture },
        },
        lastCoalesce: null,
      };
    });
  }, []);

  const redo = useCallback((docId: string) => {
    setStoreState((prev) => {
      const stack = prev.historyByDocId[docId];
      if (!stack || stack.future.length === 0) return prev;
      const idx = prev.documents.findIndex((d) => d.id === docId);
      if (idx === -1) return prev;
      const currentDoc = prev.documents[idx];
      const snap = stack.future[0];
      const nextFuture = stack.future.slice(1);
      const nextPast = [...stack.past, captureDocumentSnapshot(currentDoc)].slice(
        -MAX_HISTORY_ENTRIES
      );
      const nextDocs = [...prev.documents];
      nextDocs[idx] = restoreDocumentSnapshot(currentDoc, snap);
      return {
        documents: nextDocs,
        historyByDocId: {
          ...prev.historyByDocId,
          [docId]: { past: nextPast, future: nextFuture },
        },
        lastCoalesce: null,
      };
    });
  }, []);

  const createDocument = useCallback(() => {
    const next = createBlankDocument(documents.length + 1);
    setStoreState((prev) => ({
      ...prev,
      documents: [next, ...prev.documents],
      lastCoalesce: null,
    }));
    setActiveDocId(next.id);
    return next.id;
  }, [documents.length]);

  const openOrCreateDemoGuide = useCallback(() => {
    const existing = documents.find((d) => d.id === 'doc-welcome-demo');
    if (existing) {
      setActiveDocId(existing.id);
      return existing.id;
    }
    const demoDoc = createWelcomeDemoDocument();
    setStoreState((prev) => ({
      ...prev,
      documents: [demoDoc, ...prev.documents],
      lastCoalesce: null,
    }));
    setActiveDocId(demoDoc.id);
    return demoDoc.id;
  }, [documents]);

  const deleteDocument = useCallback(
    (docId: string) => {
      setStoreState((prev) => {
        if (prev.documents.length <= 1) {
          const fresh = createBlankDocument(1);
          setActiveDocId(fresh.id);
          return {
            documents: [fresh],
            historyByDocId: {},
            lastCoalesce: null,
          };
        }
        const filtered = prev.documents.filter((d) => d.id !== docId);
        if (activeDocId === docId) {
          setActiveDocId(filtered[0].id);
        }
        const nextHistory = { ...prev.historyByDocId };
        delete nextHistory[docId];
        return {
          documents: filtered,
          historyByDocId: nextHistory,
          lastCoalesce: null,
        };
      });
    },
    [activeDocId]
  );

  const updateDocumentMeta = useCallback(
    (
      docId: string,
      patch: Partial<
        Pick<
          DocumentData,
          'title' | 'icon' | 'writingStyle' | 'toneLevel' | 'styleProfile' | 'goal'
        >
      >
    ) => {
      const isTitleOrGoal =
        (patch.title !== undefined || patch.goal !== undefined) &&
        Object.keys(patch).length === 1;
      updateDocument(
        docId,
        (doc) => {
          let next = { ...doc, ...patch };
          if (patch.writingStyle && !patch.styleProfile) {
            const nextProfile = getDefaultStyleProfile(patch.writingStyle);
            next = {
              ...next,
              styleProfile: nextProfile,
              toneLevel: deriveToneLevelFromProfile(nextProfile),
            };
          } else if (patch.styleProfile && !patch.toneLevel) {
            next = {
              ...next,
              toneLevel: deriveToneLevelFromProfile(patch.styleProfile),
            };
          }
          return next;
        },
        isTitleOrGoal
          ? {
              mode: 'coalesce',
              coalesceKey: patch.goal !== undefined ? 'goal' : 'title',
            }
          : { mode: 'push' }
      );
    },
    [updateDocument]
  );

  const setEditorMode = useCallback(
    (docId: string, editorMode: EditorMode) => {
      updateDocument(docId, (doc) => ({ ...doc, editorMode }), {
        mode: 'none',
      });
    },
    [updateDocument]
  );

  const setProseBlocks = useCallback(
    (
      docId: string,
      restructured: RestructuredBlockInput[],
      sourceSig: string
    ) => {
      updateDocument(
        docId,
        (doc) => ({
          ...doc,
          proseSourceSig: sourceSig,
          proseBlocks:
            restructured.length > 0
              ? restructured.map((item) => ({
                  id: createId('blk'),
                  type: item.type,
                  content: item.content,
                  indent: item.indent,
                  checked: item.checked,
                  status: 'synced',
                  revision: 1,
                  lastSyncedRevision: 1,
                }))
              : [createBlankBlock('prose')],
        }),
        { mode: 'push' }
      );
    },
    [updateDocument]
  );

  const updateBlockContent = useCallback(
    (docId: string, blockId: string, content: string, typeOverride?: BlockType) => {
      updateDocument(
        docId,
        (doc) =>
          withActiveDocBlocks(doc, (blocks) =>
            blocks.map((b) => {
              if (b.id !== blockId) return b;
              return {
                ...b,
                type: typeOverride ?? b.type,
                content,
                status: 'editing',
                revision: b.revision + 1,
                aiLocked: false,
                voiceRawPending: false,
                manuallyEdited: b.manuallyEdited || b.lastSyncedRevision > 0,
                syncError: undefined,
                pendingSuggestion: undefined,
              };
            })
          ),
        { mode: 'coalesce', coalesceKey: `block:${blockId}` }
      );
    },
    [updateDocument]
  );

  const changeBlockType = useCallback(
    (docId: string, blockId: string, type: BlockType, checked?: boolean) => {
      updateDocument(
        docId,
        (doc) =>
          withActiveDocBlocks(doc, (blocks) =>
            blocks.map((b) => {
              if (b.id !== blockId) return b;
              return {
                ...b,
                type,
                voiceRawPending: false,
                checked: checked !== undefined ? checked : b.checked,
                revision: b.revision + 1,
              };
            })
          ),
        { mode: 'push' }
      );
    },
    [updateDocument]
  );

  const toggleTodoChecked = useCallback(
    (docId: string, blockId: string) => {
      updateDocument(
        docId,
        (doc) =>
          withActiveDocBlocks(doc, (blocks) =>
            blocks.map((b) =>
              b.id === blockId ? { ...b, checked: !b.checked } : b
            )
          ),
        { mode: 'push' }
      );
    },
    [updateDocument]
  );

  const commitBlock = useCallback(
    (docId: string, blockId: string) => {
      updateDocument(docId, (doc) =>
        withActiveDocBlocks(doc, (blocks) =>
          blocks.map((b) => {
            if (b.id !== blockId) return b;
            const trimmed = b.content.trim();
            if (trimmed.length === 0 || b.type === 'divider') {
              return b;
            }
            if (b.aiLocked) return b;
            if (b.revision <= b.lastSyncedRevision && b.status === 'synced') {
              return b;
            }
            if (b.status === 'syncing') return b;
            return {
              ...b,
              syncError: undefined,
              status: 'committed',
            };
          })
        )
      );
    },
    [updateDocument]
  );

  const commitAllEditingBlocks = useCallback(
    (docId: string, forceAll = false) => {
      updateDocument(docId, (doc) =>
        withActiveDocBlocks(doc, (blocks) =>
          blocks.map((b) => {
            const trimmed = b.content.trim();
            if (!trimmed || b.type === 'divider') return b;
            if (b.status === 'syncing') return b;
            if (forceAll) {
              return {
                ...b,
                aiLocked: false,
                syncError: undefined,
                revision: Math.max(b.revision, b.lastSyncedRevision + 1),
                status: 'committed',
              };
            }
            if (
              !b.aiLocked &&
              (b.status === 'editing' ||
                b.status === 'failed' ||
                b.revision > b.lastSyncedRevision)
            ) {
              return { ...b, syncError: undefined, status: 'committed' };
            }
            return b;
          })
        )
      );
    },
    [updateDocument]
  );

  const markBlockForResync = useCallback(
    (docId: string, blockId: string) => {
      updateDocument(docId, (doc) =>
        withActiveDocBlocks(doc, (blocks) =>
          blocks.map((b) =>
            b.id === blockId && b.content.trim().length > 0
              ? {
                  ...b,
                  aiLocked: false,
                  syncError: undefined,
                  revision: Math.max(b.revision, b.lastSyncedRevision + 1),
                  status: 'committed',
                }
              : b
          )
        )
      );
    },
    [updateDocument]
  );

  const insertBlockAfter = useCallback(
    (
      docId: string,
      afterBlockId: string | null,
      initial?: Partial<Block>
    ): string => {
      const newBlock: Block = {
        id: createId('blk'),
        type: initial?.type ?? 'bullet',
        content: initial?.content ?? '',
        checked: initial?.checked,
        indent: initial?.indent,
        rawText: initial?.rawText,
        editReason: initial?.editReason,
        status: initial?.status ?? 'editing',
        revision: initial?.revision ?? 0,
        lastSyncedRevision: initial?.lastSyncedRevision ?? 0,
        aiLocked: initial?.aiLocked,
      };

      updateDocument(
        docId,
        (doc) =>
          withActiveDocBlocks(doc, (blocks) => {
            if (!afterBlockId) {
              return [...blocks, newBlock];
            }
            const idx = blocks.findIndex((b) => b.id === afterBlockId);
            if (idx === -1) {
              return [...blocks, newBlock];
            }
            const nextBlocks = [...blocks];
            nextBlocks.splice(idx + 1, 0, newBlock);
            return nextBlocks;
          }),
        { mode: 'push' }
      );

      return newBlock.id;
    },
    [updateDocument]
  );

  const insertMarkdownSnippet = useCallback(
    (docId: string, snippet: string, afterBlockId?: string): string[] => {
      const parsed = parseMarkdownSnippetToBlocks(snippet);
      if (parsed.length === 0) return [];

      const newBlocks: Block[] = parsed.map((item) => ({
        id: createId('blk'),
        type: item.type,
        content: item.content,
        indent: item.indent,
        checked: item.checked,
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
        editReason: '右パネルのAI提案（補足・具体例）から本文へ挿入しました。',
      }));

      updateDocument(
        docId,
        (doc) =>
          withActiveDocBlocks(doc, (blocks) => {
            const nextBlocks = [...blocks];
            const idx = afterBlockId
              ? nextBlocks.findIndex((b) => b.id === afterBlockId)
              : -1;
            if (idx >= 0) {
              nextBlocks.splice(idx + 1, 0, ...newBlocks);
            } else {
              const last = nextBlocks[nextBlocks.length - 1];
              if (last && last.content.trim() === '' && last.status === 'editing') {
                nextBlocks.splice(nextBlocks.length - 1, 0, ...newBlocks);
              } else {
                nextBlocks.push(...newBlocks);
              }
            }
            return nextBlocks;
          }),
        { mode: 'push' }
      );

      return newBlocks.map((b) => b.id);
    },
    [updateDocument]
  );

  const indentBlock = useCallback(
    (docId: string, blockId: string, delta: 1 | -1) => {
      updateDocument(
        docId,
        (doc) =>
          withActiveDocBlocks(doc, (blocks) =>
            blocks.map((b) => {
              if (b.id !== blockId) return b;
              if (!isIndentableType(b.type)) {
                return b;
              }
              const nextIndent = Math.max(0, Math.min(4, (b.indent ?? 0) + delta));
              return { ...b, indent: nextIndent, revision: b.revision + 1 };
            })
          ),
        { mode: 'push' }
      );
    },
    [updateDocument]
  );

  const pasteBlocksAt = useCallback(
    (docId: string, targetBlockId: string, parsed: ParsedBlockItem[]): string | null => {
      if (parsed.length === 0) return null;
      const newBlocks: Block[] = parsed.map((item) => ({
        id: createId('blk'),
        type: item.type,
        content: item.content,
        indent: item.indent,
        checked: item.checked,
        status: 'committed',
        revision: 1,
        lastSyncedRevision: 0,
      }));

      updateDocument(
        docId,
        (doc) =>
          withActiveDocBlocks(doc, (blocks) => {
            const idx = blocks.findIndex((b) => b.id === targetBlockId);
            if (idx === -1) {
              return [...blocks, ...newBlocks];
            }
            const next = [...blocks];
            const target = next[idx];
            if (target.content.trim() === '') {
              next.splice(idx, 1, ...newBlocks);
            } else {
              next.splice(idx + 1, 0, ...newBlocks);
            }
            return next;
          }),
        { mode: 'push' }
      );

      return newBlocks[newBlocks.length - 1]?.id ?? null;
    },
    [updateDocument]
  );

  const importMarkdownDocument = useCallback(
    (rawText: string, fileName: string): string => {
      const { frontmatter, bodyMarkdown } = parseObsidianMarkdown(
        rawText,
        fileName
      );
      const { title: parsedTitle, blocks: parsedBlocks } = parseMarkdownDocument(
        bodyMarkdown,
        fileName
      );
      const resolvedTitle = frontmatter.title || parsedTitle;
      const docId = frontmatter.id || createId('doc');
      const blocks: Block[] =
        parsedBlocks.length > 0
          ? parsedBlocks.map((item) => ({
              id: createId('blk'),
              type: item.type,
              content: item.content,
              indent: item.indent,
              checked: item.checked,
              status: 'synced',
              revision: 1,
              lastSyncedRevision: 1,
            }))
          : [createBlankBlock('memo')];

      const resolvedStyle = frontmatter.writingStyle ?? 'research_memo';
      const styleProfile = getDefaultStyleProfile(resolvedStyle);

      setStoreState((prev) => {
        const existing = frontmatter.id
          ? prev.documents.find((d) => d.id === frontmatter.id)
          : undefined;
        if (existing) {
          return {
            ...prev,
            documents: prev.documents.map((d) =>
              d.id === existing.id
                ? {
                    ...d,
                    title: resolvedTitle || d.title,
                    icon: frontmatter.icon || d.icon,
                    updatedAt: new Date().toISOString(),
                    blocks,
                    vaultFileName: fileName,
                  }
                : d
            ),
            lastCoalesce: null,
          };
        }

        const importedDoc: DocumentData = {
          id: docId,
          title: resolvedTitle,
          icon: frontmatter.icon || '📄',
          updatedAt: new Date().toISOString(),
          writingStyle: resolvedStyle,
          editorMode: 'memo',
          toneLevel: deriveToneLevelFromProfile(styleProfile),
          styleProfile,
          goal: frontmatter.goalPreset
            ? { preset: frontmatter.goalPreset, customText: '' }
            : { ...DEFAULT_DOCUMENT_GOAL },
          referenceContexts: [],
          adviceHistory: [],
          brainstormOutline: null,
          proseBlocks: [],
          blocks,
          analysis: null,
          examples: [],
          editLogs: [],
          vaultFileName: fileName,
        };

        return {
          ...prev,
          documents: [importedDoc, ...prev.documents],
          lastCoalesce: null,
        };
      });
      setActiveDocId(docId);
      return docId;
    },
    []
  );

  const importWorkspaceBackupJson = useCallback((rawJson: string): number => {
    try {
      const parsed = JSON.parse(rawJson) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed &&
            typeof parsed === 'object' &&
            Array.isArray((parsed as { documents?: unknown }).documents)
          ? (parsed as { documents: unknown[] }).documents
          : [];
      if (list.length === 0) return 0;

      const validDocs: DocumentData[] = (list as DocumentData[])
        .filter((d) => d && typeof d.id === 'string' && Array.isArray(d.blocks))
        .map((doc) => {
          const normalizedStyle = normalizeWritingStyle(doc.writingStyle);
          const styleProfile =
            doc.styleProfile ?? getDefaultStyleProfile(normalizedStyle);
          return {
            ...doc,
            writingStyle: normalizedStyle,
            editorMode: doc.editorMode ?? 'memo',
            toneLevel:
              doc.toneLevel ?? deriveToneLevelFromProfile(styleProfile),
            styleProfile,
            goal: doc.goal ?? { ...DEFAULT_DOCUMENT_GOAL },
            referenceContexts: Array.isArray(doc.referenceContexts)
              ? doc.referenceContexts
              : [],
            adviceHistory: Array.isArray(doc.adviceHistory)
              ? doc.adviceHistory
              : [],
            brainstormOutline: doc.brainstormOutline ?? null,
            blocks: normalizeLoadedBlocks(doc.blocks),
            proseBlocks: normalizeLoadedBlocks(doc.proseBlocks),
          };
        });
      if (validDocs.length === 0) return 0;

      setStoreState((prev) => {
        const byId = new Map(prev.documents.map((d) => [d.id, d]));
        for (const incoming of validDocs) {
          byId.set(incoming.id, incoming);
        }
        return {
          documents: Array.from(byId.values()),
          historyByDocId: prev.historyByDocId,
          lastCoalesce: null,
        };
      });
      setActiveDocId(validDocs[0].id);
      return validDocs.length;
    } catch {
      return 0;
    }
  }, []);

  const deleteBlock = useCallback(
    (docId: string, blockId: string): string | null => {
      let fallbackFocusId: string | null = null;
      updateDocument(
        docId,
        (doc) =>
          withActiveDocBlocks(doc, (blocks) => {
            const idx = blocks.findIndex((b) => b.id === blockId);
            if (idx === -1) return blocks;
            if (blocks.length <= 1) {
              const fresh = createBlankBlock(doc.editorMode);
              fallbackFocusId = fresh.id;
              return [fresh];
            }
            const prevBlock = blocks[idx - 1] ?? blocks[idx + 1];
            fallbackFocusId = prevBlock?.id ?? null;
            return blocks.filter((b) => b.id !== blockId);
          }),
        { mode: 'push' }
      );
      return fallbackFocusId;
    },
    [updateDocument]
  );

  const reorderBlocks = useCallback(
    (docId: string, sourceBlockId: string, targetBlockId: string) => {
      if (sourceBlockId === targetBlockId) return;
      updateDocument(
        docId,
        (doc) =>
          withActiveDocBlocks(doc, (blocks) =>
            moveBlockSubtree(blocks, sourceBlockId, targetBlockId)
          ),
        { mode: 'push' }
      );
    },
    [updateDocument]
  );

  const moveSection = useCallback(
    (docId: string, headingId: string, direction: 'up' | 'down') => {
      updateDocument(
        docId,
        (doc) =>
          withActiveDocBlocks(doc, (blocks) =>
            moveSectionByStep(blocks, headingId, direction)
          ),
        { mode: 'push' }
      );
    },
    [updateDocument]
  );

  const deleteBlocks = useCallback(
    (docId: string, blockIds: Set<string>) => {
      if (blockIds.size === 0) return;
      updateDocument(
        docId,
        (doc) =>
          withActiveDocBlocks(doc, (blocks) => {
            const remaining = blocks.filter((b) => !blockIds.has(b.id));
            return remaining.length === 0 ? [createBlankBlock(doc.editorMode)] : remaining;
          }),
        { mode: 'push' }
      );
    },
    [updateDocument]
  );

  const changeBlocksType = useCallback(
    (docId: string, blockIds: Set<string>, type: BlockType) => {
      if (blockIds.size === 0) return;
      updateDocument(
        docId,
        (doc) =>
          withActiveDocBlocks(doc, (blocks) =>
            blocks.map((b) =>
              blockIds.has(b.id)
                ? {
                    ...b,
                    type,
                    indent: isIndentableType(type) ? b.indent ?? 0 : 0,
                    revision: b.revision + 1,
                  }
                : b
            )
          ),
        { mode: 'push' }
      );
    },
    [updateDocument]
  );

  const indentBlocks = useCallback(
    (docId: string, blockIds: Set<string>, delta: 1 | -1) => {
      if (blockIds.size === 0) return;
      updateDocument(
        docId,
        (doc) =>
          withActiveDocBlocks(doc, (blocks) =>
            blocks.map((b) => {
              if (!blockIds.has(b.id) || !isIndentableType(b.type)) {
                return b;
              }
              const nextIndent = Math.max(0, Math.min(4, (b.indent ?? 0) + delta));
              return { ...b, indent: nextIndent, revision: b.revision + 1 };
            })
          ),
        { mode: 'push' }
      );
    },
    [updateDocument]
  );

  const moveBlocksDirection = useCallback(
    (docId: string, blockIds: Set<string>, direction: 'up' | 'down') => {
      if (blockIds.size === 0) return;
      updateDocument(
        docId,
        (doc) =>
          withActiveDocBlocks(doc, (blocks) => {
            const next = [...blocks];
            if (direction === 'up') {
              for (let i = 1; i < next.length; i++) {
                if (blockIds.has(next[i].id) && !blockIds.has(next[i - 1].id)) {
                  [next[i - 1], next[i]] = [next[i], next[i - 1]];
                }
              }
            } else {
              for (let i = next.length - 2; i >= 0; i--) {
                if (blockIds.has(next[i].id) && !blockIds.has(next[i + 1].id)) {
                  [next[i], next[i + 1]] = [next[i + 1], next[i]];
                }
              }
            }
            return next;
          }),
        { mode: 'push' }
      );
    },
    [updateDocument]
  );

  const duplicateBlocks = useCallback(
    (docId: string, blockIds: Set<string>) => {
      if (blockIds.size === 0) return;
      updateDocument(
        docId,
        (doc) =>
          withActiveDocBlocks(doc, (blocks) => {
            const next: Block[] = [];
            for (const b of blocks) {
              next.push(b);
              if (blockIds.has(b.id)) {
                next.push({
                  ...b,
                  id: createId('blk'),
                  status: 'synced',
                  revision: 1,
                  lastSyncedRevision: 1,
                });
              }
            }
            return next;
          }),
        { mode: 'push' }
      );
    },
    [updateDocument]
  );

  const markBlocksForResync = useCallback(
    (docId: string, blockIds: Set<string>) => {
      if (blockIds.size === 0) return;
      updateDocument(docId, (doc) =>
        withActiveDocBlocks(doc, (blocks) =>
          blocks.map((b) =>
            blockIds.has(b.id) && b.content.trim().length > 0
              ? {
                  ...b,
                  aiLocked: false,
                  syncError: undefined,
                  revision: Math.max(b.revision, b.lastSyncedRevision + 1),
                  status: 'committed',
                }
              : b
          )
        )
      );
    },
    [updateDocument]
  );

  const applyRestructuredBlocks = useCallback(
    (docId: string, restructured: RestructuredBlockInput[], summary: string) => {
      if (restructured.length === 0) return;
      updateDocument(
        docId,
        (doc) => {
          const currentBlocks = getActiveDocBlocks(doc);
          const snapshot = {
            blocks: currentBlocks,
            summary,
            timestamp: new Date().toISOString(),
          };
          const nextBlocks: Block[] = restructured.map((item) => ({
            id: createId('blk'),
            type: item.type,
            content: item.content,
            indent: item.indent,
            checked: item.checked,
            aiLocked: item.aiLocked,
            manuallyEdited: item.manuallyEdited,
            status: 'synced',
            revision: 1,
            lastSyncedRevision: 1,
            editReason: `全体見直し・構造化により整理されました（${summary}）`,
          }));
          return {
            ...withActiveDocBlocks(doc, () => nextBlocks),
            lastRestructureSnapshot: snapshot,
          };
        },
        { mode: 'push' }
      );
    },
    [updateDocument]
  );

  const undoLastRestructure = useCallback(
    (docId: string) => {
      updateDocument(
        docId,
        (doc) => {
          if (!doc.lastRestructureSnapshot) return doc;
          const restored = doc.lastRestructureSnapshot.blocks;
          return {
            ...withActiveDocBlocks(doc, () => restored),
            lastRestructureSnapshot: undefined,
          };
        },
        { mode: 'push' }
      );
    },
    [updateDocument]
  );

  const dismissRestructureSnapshot = useCallback(
    (docId: string) => {
      updateDocument(
        docId,
        (doc) =>
          doc.lastRestructureSnapshot
            ? { ...doc, lastRestructureSnapshot: undefined }
            : doc,
        { mode: 'none' }
      );
    },
    [updateDocument]
  );

  const revertBlockToRaw = useCallback(
    (docId: string, blockId: string) => {
      updateDocument(
        docId,
        (doc) =>
          withActiveDocBlocks(doc, (blocks) =>
            blocks.map((b) => {
              if (b.id !== blockId || b.rawText === undefined) return b;
              return {
                ...b,
                content: b.rawText,
                status: 'reverted',
                aiLocked: true,
                lastSyncedRevision: b.revision,
                pendingSuggestion: undefined,
              };
            })
          ),
        { mode: 'push' }
      );
    },
    [updateDocument]
  );

  const applyPendingSuggestion = useCallback(
    (docId: string, blockId: string) => {
      updateDocument(
        docId,
        (doc) =>
          withActiveDocBlocks(doc, (blocks) => {
            const idx = blocks.findIndex((b) => b.id === blockId);
            if (idx === -1) return blocks;
            const target = blocks[idx];
            if (!target.pendingSuggestion) return blocks;
            const sug = target.pendingSuggestion;
            const sugIsList =
              sug.suggestedType === 'bullet' ||
              sug.suggestedType === 'numbered' ||
              sug.suggestedType === 'todo';
            const updatedTarget: Block = {
              ...target,
              rawText: target.rawText ?? target.content,
              content: sug.refinedText,
              type: sug.suggestedType,
              indent:
                sugIsList && typeof sug.suggestedIndent === 'number'
                  ? Math.max(0, Math.min(4, Math.round(sug.suggestedIndent)))
                  : sugIsList
                    ? target.indent ?? 0
                    : 0,
              editReason: sug.editReason,
              status: 'synced',
              lastSyncedRevision: target.revision,
              pendingSuggestion: undefined,
            };
            const nextBlocks = [...blocks];
            nextBlocks[idx] = updatedTarget;
            if (sug.extraBlocks && sug.extraBlocks.length > 0) {
              const extras: Block[] = sug.extraBlocks.map((eb) => ({
                id: createId('blk'),
                type: eb.type,
                content: eb.content,
                indent: eb.indent ?? 0,
                status: 'synced',
                revision: 1,
                lastSyncedRevision: 1,
                editReason: sug.editReason,
              }));
              nextBlocks.splice(idx + 1, 0, ...extras);
            }
            return nextBlocks;
          }),
        { mode: 'push' }
      );
    },
    [updateDocument]
  );

  const dismissPendingSuggestion = useCallback(
    (docId: string, blockId: string) => {
      updateDocument(docId, (doc) =>
        withActiveDocBlocks(doc, (blocks) =>
          blocks.map((b) =>
            b.id === blockId ? { ...b, pendingSuggestion: undefined } : b
          )
        )
      );
    },
    [updateDocument]
  );

  const applyTocProposals = useCallback(
    (docId: string, proposals: TocProposal[]) => {
      if (proposals.length === 0) return;
      updateDocument(
        docId,
        (doc) => {
          const currentBlocks = getActiveDocBlocks(doc);
          const nextBlocks = applyTocProposalsToBlocks(
            currentBlocks,
            proposals,
            () => createId('blk')
          );
          return {
            ...withActiveDocBlocks(doc, () => nextBlocks),
            lastRestructureSnapshot: {
              blocks: currentBlocks,
              summary: 'AIの目次案をもとに見出し構造を更新しました',
              timestamp: new Date().toISOString(),
            },
          };
        },
        { mode: 'push' }
      );
    },
    [updateDocument]
  );

  const dismissMissingElement = useCallback(
    (docId: string, missingId: string) => {
      updateDocument(docId, (doc) => {
        if (!doc.analysis) return doc;
        const target = doc.analysis.missingElements.find(
          (m) => m.id === missingId
        );
        const remaining = doc.analysis.missingElements.filter(
          (m) => m.id !== missingId
        );
        if (remaining.length === doc.analysis.missingElements.length) {
          return doc;
        }
        const nextCategories = doc.analysis.categoryScores?.map((cs) =>
          target && cs.category === target.category
            ? { ...cs, score: Math.min(96, cs.score + 18) }
            : cs
        );
        const nextOverall =
          nextCategories && nextCategories.length > 0
            ? Math.round(
                nextCategories.reduce((sum, c) => sum + c.score, 0) /
                  nextCategories.length
              )
            : Math.min(96, doc.analysis.completenessScore + 8);
        return {
          ...doc,
          analysis: {
            ...doc.analysis,
            completenessScore: nextOverall,
            categoryScores: nextCategories,
            missingElements: remaining,
          },
        };
      });
    },
    [updateDocument]
  );

  const dismissConcreteExample = useCallback(
    (docId: string, exampleId: string) => {
      updateDocument(docId, (doc) => ({
        ...doc,
        examples: doc.examples.filter((ex) => ex.id !== exampleId),
      }));
    },
    [updateDocument]
  );

  const setDocumentAnalysis = useCallback(
    (docId: string, analysis: DocumentAnalysis) => {
      updateDocument(docId, (doc) => ({ ...doc, analysis }));
    },
    [updateDocument]
  );

  const setDocumentBrainstorm = useCallback(
    (docId: string, brainstormOutline: BrainstormOutline | null) => {
      updateDocument(docId, (doc) => ({ ...doc, brainstormOutline }));
    },
    [updateDocument]
  );

  const setDocumentExamples = useCallback(
    (docId: string, examples: ConcreteExample[], mode: 'gemini' | 'demo') => {
      updateDocument(docId, (doc) => ({
        ...doc,
        examples,
        examplesMode: mode,
      }));
    },
    [updateDocument]
  );

  const appendEditLog = useCallback(
    (docId: string, log: EditLogEntry) => {
      updateDocument(docId, (doc) => ({
        ...doc,
        editLogs: [log, ...doc.editLogs].slice(0, 40),
      }));
    },
    [updateDocument]
  );

  const addReferenceContext = useCallback(
    (
      docId: string,
      item: Omit<ReferenceContextItem, 'id' | 'addedAt'>
    ): string => {
      const id = createId('ctx');
      const clippedContent = item.content.trim().slice(0, 25_000);
      const nextItem: ReferenceContextItem = {
        ...item,
        id,
        content: clippedContent,
        addedAt: new Date().toISOString(),
      };
      updateDocument(docId, (doc) => {
        const current = doc.referenceContexts ?? [];
        const updated = [nextItem, ...current].slice(0, 8);
        return { ...doc, referenceContexts: updated };
      });
      return id;
    },
    [updateDocument]
  );

  const updateReferenceContext = useCallback(
    (
      docId: string,
      ctxId: string,
      patch: Partial<Pick<ReferenceContextItem, 'role' | 'enabled' | 'content' | 'name' | 'summary'>>
    ) => {
      updateDocument(docId, (doc) => ({
        ...doc,
        referenceContexts: (doc.referenceContexts ?? []).map((ctx) =>
          ctx.id === ctxId
            ? {
                ...ctx,
                ...patch,
                content:
                  patch.content !== undefined
                    ? patch.content.slice(0, 25_000)
                    : ctx.content,
              }
            : ctx
        ),
      }));
    },
    [updateDocument]
  );

  const removeReferenceContext = useCallback(
    (docId: string, ctxId: string) => {
      updateDocument(docId, (doc) => ({
        ...doc,
        referenceContexts: (doc.referenceContexts ?? []).filter(
          (ctx) => ctx.id !== ctxId
        ),
      }));
    },
    [updateDocument]
  );

  const appendDocumentAdvice = useCallback(
    (docId: string, advice: DocumentAdvice) => {
      updateDocument(docId, (doc) => ({
        ...doc,
        adviceHistory: [advice, ...(doc.adviceHistory ?? [])].slice(0, 10),
      }));
    },
    [updateDocument]
  );

  const clearAdviceHistory = useCallback(
    (docId: string) => {
      updateDocument(docId, (doc) => ({
        ...doc,
        adviceHistory: [],
      }));
    },
    [updateDocument]
  );

  const appendVoiceTranscript = useCallback(
    (
      docId: string,
      rawText: string,
      options?: {
        activeBlockId?: string | null;
        createNewBlock?: boolean;
        mergeIntoBlockId?: string | null;
        autoMergeIncomplete?: boolean;
      }
    ): string | null => {
      if (!rawText.trim()) return null;

      let targetBlockId: string | null = null;

      updateDocument(
        docId,
        (doc) =>
          withActiveDocBlocks(doc, (blocks) => {
            const res = applyVoiceTranscriptToBlocks(
              blocks,
              rawText,
              doc.editorMode,
              options
            );
            targetBlockId = res.targetBlockId;
            return res.blocks;
          }),
        { mode: 'push' }
      );

      return targetBlockId;
    },
    [updateDocument]
  );

  const activeHistory = storeState.historyByDocId[activeDoc.id];
  const canUndo = (activeHistory?.past.length ?? 0) > 0;
  const canRedo = (activeHistory?.future.length ?? 0) > 0;
  const undoCount = activeHistory?.past.length ?? 0;

  return {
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
    setEditorMode,
    setProseBlocks,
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
    undoLastRestructure,
    dismissRestructureSnapshot,
    revertBlockToRaw,
    applyPendingSuggestion,
    dismissPendingSuggestion,
    applyTocProposals,
    dismissMissingElement,
    dismissConcreteExample,
    setDocumentAnalysis,
    setDocumentBrainstorm,
    setDocumentExamples,
    appendEditLog,
    addReferenceContext,
    updateReferenceContext,
    removeReferenceContext,
    appendDocumentAdvice,
    clearAdviceHistory,
    appendVoiceTranscript,
    storageStats: {
      usedBytes: storageBytes,
      quotaBytes: STORAGE_QUOTA_BYTES,
      usagePercent: Math.min(
        100,
        Math.round((storageBytes / STORAGE_QUOTA_BYTES) * 100)
      ),
      quotaExceeded,
    },
  };
}
