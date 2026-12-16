import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  FileText,
  IndentDecrease,
  IndentIncrease,
  Loader2,
  Mic,
  Paperclip,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getActiveDocBlocks } from '../hooks/useDocuments';
import type { VoiceInputMode } from '../hooks/useVoiceInput';
import type {
  BlockType,
  ContextRole,
  DocumentData,
  DocumentGoal,
  MemoGoalPreset,
} from '../types/editor';
import {
  DEFAULT_DOCUMENT_GOAL,
  MEMO_GOAL_PRESETS,
  getMemoGoalMeta,
} from '../utils/goalProfile';
import { getRelatedBlockIds, type ParsedBlockItem } from '../utils/markdown';
import { BlockRow } from './BlockRow';
import { VoiceInputBar } from './VoiceInputBar';

interface VoiceControlProps {
  panelOpen: boolean;
  mode: VoiceInputMode;
  isListening: boolean;
  isRecording: boolean;
  isTranscribing: boolean;
  interimTranscript: string;
  elapsedSec: number;
  voiceError: string | null;
  browserSpeechSupported: boolean;
  mediaRecorderSupported: boolean;
  createNewBlockPerUtterance: boolean;
  onTogglePanel: () => void;
  onChangeMode: (mode: VoiceInputMode) => void;
  onToggleNewBlockPerUtterance: (val: boolean) => void;
  onStart: () => void;
  onStop: () => void;
  onCancel: () => void;
  onClearError: () => void;
}

interface BlockEditorProps {
  doc: DocumentData;
  activeBlockId: string | null;
  highlightedBlockId: string | null;
  insertionPreviewBlockId: string | null;
  insertionPreviewLabel: string | null;
  isConvertingProse: boolean;
  voiceControl?: VoiceControlProps;
  onSetActiveBlockId: (blockId: string | null) => void;
  onUpdateMeta: (
    patch: Partial<Pick<DocumentData, 'title' | 'icon' | 'styleProfile' | 'goal'>>
  ) => void;
  onGenerateProse: (force?: boolean) => void;
  onOpenStyleTab: () => void;
  onOpenContextTab: () => void;
  onUploadPdfContext: (file: File, role?: ContextRole) => void;
  onChangeBlockContent: (
    blockId: string,
    content: string,
    typeOverride?: BlockType
  ) => void;
  onChangeBlockType: (blockId: string, type: BlockType, checked?: boolean) => void;
  onIndentBlock: (blockId: string, delta: 1 | -1) => void;
  onToggleTodo: (blockId: string) => void;
  onCommitBlock: (blockId: string) => void;
  onInsertBlockAfter: (
    afterBlockId: string | null,
    initial?: { type?: BlockType; indent?: number }
  ) => string;
  onPasteBlocks: (blockId: string, parsed: ParsedBlockItem[]) => string | null;
  onDeleteBlock: (blockId: string) => string | null;
  onBulkDelete: (blockIds: Set<string>) => void;
  onBulkChangeType: (blockIds: Set<string>, type: BlockType) => void;
  onBulkIndent: (blockIds: Set<string>, delta: 1 | -1) => void;
  onBulkMoveDirection: (blockIds: Set<string>, direction: 'up' | 'down') => void;
  onBulkDuplicate: (blockIds: Set<string>) => void;
  onBulkResync: (blockIds: Set<string>) => void;
  onReorderBlocks: (sourceId: string, targetId: string) => void;
  onMoveSection: (headingId: string, direction: 'up' | 'down') => void;
  onRevertToRaw: (blockId: string) => void;
  onResyncBlock: (blockId: string) => void;
  onApplyPending: (blockId: string) => void;
  onDismissPending: (blockId: string) => void;
  onAiCommand: (
    kind: 'ai_toc' | 'ai_research' | 'ai_restructure' | 'ai_advice'
  ) => void;
  onImportMarkdownFile: (rawText: string, fileName: string) => void;
}

const ICONS = ['✍️', '📝', '💡', '🚀', '📘', '🧠', '📊', '⚡'];

const BULK_TYPE_OPTIONS: Array<{ value: BlockType; label: string }> = [
  { value: 'paragraph', label: 'テキスト' },
  { value: 'heading2', label: '見出し2 (H2)' },
  { value: 'heading3', label: '見出し3 (H3)' },
  { value: 'bullet', label: '箇条書き' },
  { value: 'numbered', label: '番号付きリスト' },
  { value: 'todo', label: 'ToDo' },
  { value: 'quote', label: '引用' },
  { value: 'callout', label: 'コールアウト' },
];

export const BlockEditor: React.FC<BlockEditorProps> = ({
  doc,
  activeBlockId,
  highlightedBlockId,
  insertionPreviewBlockId,
  insertionPreviewLabel,
  isConvertingProse,
  voiceControl,
  onSetActiveBlockId,
  onUpdateMeta,
  onGenerateProse,
  onOpenStyleTab,
  onOpenContextTab,
  onUploadPdfContext,
  onChangeBlockContent,
  onChangeBlockType,
  onIndentBlock,
  onToggleTodo,
  onCommitBlock,
  onInsertBlockAfter,
  onPasteBlocks,
  onDeleteBlock,
  onBulkDelete,
  onBulkChangeType,
  onBulkIndent,
  onBulkMoveDirection,
  onBulkDuplicate,
  onBulkResync,
  onReorderBlocks,
  onMoveSection,
  onRevertToRaw,
  onResyncBlock,
  onApplyPending,
  onDismissPending,
  onAiCommand,
  onImportMarkdownFile,
}) => {
  const textareaRefs = useRef<Map<string, HTMLTextAreaElement>>(new Map());
  const draggingBlockIdRef = useRef<string | null>(null);
  const lastSelectedIdRef = useRef<string | null>(null);

  const [selectedBlockIds, setSelectedBlockIds] = useState<Set<string>>(
    () => new Set()
  );
  const [isFileDragging, setIsFileDragging] = useState(false);

  const activeBlocks = getActiveDocBlocks(doc);

  // Clear stale selection when switching documents/modes or deleting blocks
  useEffect(() => {
    setSelectedBlockIds((prev) => {
      if (prev.size === 0) return prev;
      const validIds = new Set(activeBlocks.map((b) => b.id));
      const next = new Set<string>();
      for (const id of prev) {
        if (validIds.has(id)) next.add(id);
      }
      return next.size === prev.size ? prev : next;
    });
  }, [activeBlocks, doc.editorMode, doc.id]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedBlockIds.size > 0) {
        setSelectedBlockIds(new Set());
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedBlockIds.size]);

  const registerTextareaRef = useCallback(
    (blockId: string, el: HTMLTextAreaElement | null) => {
      if (el) {
        textareaRefs.current.set(blockId, el);
      } else {
        textareaRefs.current.delete(blockId);
      }
    },
    []
  );

  const focusBlock = useCallback((blockId: string, toEnd = true) => {
    window.setTimeout(() => {
      const el = textareaRefs.current.get(blockId);
      if (!el) return;
      el.focus();
      if (toEnd) {
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }
    }, 10);
  }, []);

  const handleSelectHandle = useCallback(
    (
      blockId: string,
      modifiers: { shiftKey: boolean; ctrlKey: boolean }
    ) => {
      setSelectedBlockIds((prev) => {
        const next = new Set(prev);

        // Ctrl/Cmd+Click selects related blocks (section subtree, sibling list, or same section)
        if (modifiers.ctrlKey) {
          const relatedIds = getRelatedBlockIds(activeBlocks, blockId);
          const allSelected =
            relatedIds.length > 0 && relatedIds.every((id) => next.has(id));
          if (allSelected) {
            for (const id of relatedIds) next.delete(id);
          } else {
            for (const id of relatedIds) next.add(id);
          }
          lastSelectedIdRef.current = blockId;
          return next;
        }

        // Shift+Click selects contiguous range from anchor to target
        if (modifiers.shiftKey && lastSelectedIdRef.current) {
          const anchorIdx = activeBlocks.findIndex(
            (b) => b.id === lastSelectedIdRef.current
          );
          const targetIdx = activeBlocks.findIndex((b) => b.id === blockId);
          if (anchorIdx !== -1 && targetIdx !== -1) {
            const [start, end] =
              anchorIdx < targetIdx
                ? [anchorIdx, targetIdx]
                : [targetIdx, anchorIdx];
            for (let i = start; i <= end; i++) {
              next.add(activeBlocks[i].id);
            }
            return next;
          }
        }

        // Plain click toggles individual block selection
        if (next.has(blockId)) {
          next.delete(blockId);
        } else {
          next.add(blockId);
        }
        lastSelectedIdRef.current = blockId;
        return next;
      });
    },
    [activeBlocks]
  );

  const handleCommitAndNewBelow = useCallback(
    (
      blockId: string,
      nextType: BlockType = doc.editorMode === 'prose' ? 'paragraph' : 'bullet',
      nextIndent = 0
    ) => {
      onCommitBlock(blockId);
      const newId = onInsertBlockAfter(blockId, {
        type: nextType,
        indent: nextIndent,
      });
      onSetActiveBlockId(newId);
      focusBlock(newId, false);
    },
    [doc.editorMode, focusBlock, onCommitBlock, onInsertBlockAfter, onSetActiveBlockId]
  );

  const handleInsertBelow = useCallback(
    (blockId: string) => {
      const newId = onInsertBlockAfter(blockId, {
        type: doc.editorMode === 'prose' ? 'paragraph' : 'bullet',
      });
      onSetActiveBlockId(newId);
      focusBlock(newId, false);
    },
    [doc.editorMode, focusBlock, onInsertBlockAfter, onSetActiveBlockId]
  );

  const handlePasteBlocks = useCallback(
    (blockId: string, parsed: ParsedBlockItem[]) => {
      const lastId = onPasteBlocks(blockId, parsed);
      if (lastId) {
        onSetActiveBlockId(lastId);
        focusBlock(lastId, true);
      }
    },
    [focusBlock, onPasteBlocks, onSetActiveBlockId]
  );

  const handleDeleteBlock = useCallback(
    (blockId: string) => {
      const fallbackId = onDeleteBlock(blockId);
      if (fallbackId) {
        onSetActiveBlockId(fallbackId);
        focusBlock(fallbackId, true);
      }
    },
    [focusBlock, onDeleteBlock, onSetActiveBlockId]
  );

  const handleDeleteBlockByButton = useCallback(
    (blockId: string) => {
      onDeleteBlock(blockId);
    },
    [onDeleteBlock]
  );

  const handleNavigateNeighbor = useCallback(
    (blockId: string, direction: 'up' | 'down') => {
      const idx = activeBlocks.findIndex((b) => b.id === blockId);
      if (idx === -1) return;
      const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= activeBlocks.length) return;
      const target = activeBlocks[targetIdx];
      if (target.type === 'divider') return;
      onSetActiveBlockId(target.id);
      focusBlock(target.id, direction === 'up');
    },
    [activeBlocks, focusBlock, onSetActiveBlockId]
  );

  const handleDropFile = (e: React.DragEvent<HTMLElement>) => {
    setIsFileDragging(false);
    const files = e.dataTransfer?.files;
    if (!files || files.length === 0) return;
    const file = files[0];
    if (/\.pdf$/i.test(file.name)) {
      e.preventDefault();
      onUploadPdfContext(file, 'reference');
      onOpenContextTab();
      return;
    }
    if (!/\.(md|markdown|txt)$/i.test(file.name)) return;
    e.preventDefault();
    file.text().then((text) => {
      onImportMarkdownFile(text, file.name);
    });
  };

  const currentGoal: DocumentGoal = doc.goal ?? DEFAULT_DOCUMENT_GOAL;
  const currentGoalMeta = getMemoGoalMeta(currentGoal.preset);
  const enabledRefs = (doc.referenceContexts ?? []).filter((c) => c.enabled);

  const cycleIcon = () => {
    const idx = ICONS.indexOf(doc.icon);
    const next = ICONS[(idx + 1) % ICONS.length];
    onUpdateMeta({ icon: next });
  };

  let numberedCounters = new Map<number, number>();
  const anySelected = selectedBlockIds.size > 0;

  return (
    <main
      className={`flex-1 overflow-y-auto bg-white relative ${
        isFileDragging ? 'ring-2 ring-inset ring-[#1E5F8A] bg-[#F5F9FC]/40' : ''
      }`}
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          setIsFileDragging(true);
        }
      }}
      onDragLeave={() => setIsFileDragging(false)}
      onDrop={handleDropFile}
    >
      {isFileDragging && (
        <div className="sticky top-4 z-30 mx-auto max-w-md rounded-lg border border-[#1E5F8A] bg-[#EDF4F9] px-4 py-2.5 text-xs font-medium text-[#154363] shadow-md flex items-center justify-center gap-2">
          <Upload className="w-4 h-4" />
          .md は新規ページとして、.pdf は参照資料として読み込みます
        </div>
      )}

      {/* Bulk action floating bar */}
      {anySelected && (
        <div className="sticky top-2 z-30 mx-auto mt-2 w-fit max-w-[95%] rounded-lg border border-[#BDD5E8] bg-white/95 backdrop-blur-xs shadow-lg px-3 py-1.5 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="font-semibold text-[#1E5F8A] px-1">
            {selectedBlockIds.size}件選択
          </span>

          <button
            type="button"
            onClick={() =>
              setSelectedBlockIds(new Set(activeBlocks.map((b) => b.id)))
            }
            className="px-2 py-1 rounded hover:bg-[#F7F7F5] text-[#5F5E5B]"
          >
            全選択
          </button>

          <select
            aria-label="選択ブロックのタイプを一括変更"
            defaultValue=""
            onChange={(e) => {
              const val = e.target.value as BlockType;
              if (val) {
                onBulkChangeType(selectedBlockIds, val);
                e.target.value = '';
              }
            }}
            className="rounded border border-[#E9E9E7] bg-[#F7F7F5] px-2 py-1 text-xs text-[#2F3437]"
          >
            <option value="" disabled>
              タイプ変更…
            </option>
            {BULK_TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => onBulkIndent(selectedBlockIds, -1)}
            title="字下げ戻し"
            className="p-1.5 rounded hover:bg-[#F7F7F5] text-[#5F5E5B]"
          >
            <IndentDecrease className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onBulkIndent(selectedBlockIds, 1)}
            title="字下げ"
            className="p-1.5 rounded hover:bg-[#F7F7F5] text-[#5F5E5B]"
          >
            <IndentIncrease className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onBulkMoveDirection(selectedBlockIds, 'up')}
            title="上へ移動"
            className="p-1.5 rounded hover:bg-[#F7F7F5] text-[#5F5E5B]"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onBulkMoveDirection(selectedBlockIds, 'down')}
            title="下へ移動"
            className="p-1.5 rounded hover:bg-[#F7F7F5] text-[#5F5E5B]"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onBulkResync(selectedBlockIds)}
            title="選択ブロックをAI整形"
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[#1E5F8A] font-medium"
          >
            <Sparkles className="w-3 h-3" />
            整形
          </button>

          <button
            type="button"
            onClick={() => onBulkDuplicate(selectedBlockIds)}
            title="複製"
            className="p-1.5 rounded hover:bg-[#F7F7F5] text-[#5F5E5B]"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              onBulkDelete(selectedBlockIds);
              setSelectedBlockIds(new Set());
            }}
            title="一括削除"
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 font-medium"
          >
            <Trash2 className="w-3 h-3" />
            削除
          </button>

          <button
            type="button"
            onClick={() => setSelectedBlockIds(new Set())}
            title="選択解除"
            className="p-1 rounded hover:bg-[#F7F7F5] text-[#787774]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="max-w-3xl mx-auto px-6 sm:px-12 py-10 pb-28">
        {/* Page Header */}
        <div className="mb-6">
          <div className="flex items-center gap-3 mb-2">
            <button
              type="button"
              onClick={cycleIcon}
              title="クリックしてアイコンを変更"
              className="text-3xl leading-none hover:scale-110 transition-transform"
            >
              {doc.icon || '✍️'}
            </button>
            <input
              type="text"
              value={doc.title}
              onChange={(e) => onUpdateMeta({ title: e.target.value })}
              placeholder="無題のドキュメント"
              className="w-full text-3xl font-bold text-[#1F2326] placeholder:text-[#C7C7C2] bg-transparent border-none outline-none focus:ring-0 tracking-tight cursor-text"
            />
          </div>

          {doc.editorMode === 'prose' ? (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5F5E5B] pl-1">
              <span className="inline-flex items-center gap-1 text-[#1E5F8A] bg-[#EDF4F9] px-2 py-0.5 rounded-full font-medium">
                <FileText className="w-3 h-3" />
                文章モード（段落ごとに編集・AI同期）
              </span>
              <button
                type="button"
                onClick={onOpenStyleTab}
                className="inline-flex items-center gap-1 text-[#1E5F8A] hover:underline font-medium"
              >
                <SlidersHorizontal className="w-3 h-3" />
                左パネルで書体・文体を調整
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#787774] pl-1">
              <span className="inline-flex items-center gap-1 text-[#1E5F8A] bg-[#EDF4F9] px-2 py-0.5 rounded-full font-medium">
                <Sparkles className="w-3 h-3" />
                研究・思考整理メモ（簡潔な箇条書き）
              </span>
              <span>
                ⋮⋮クリック/Shift/Ctrlで選択 ・ Tab字下げ ・ 全角「・」「＃」対応
              </span>
            </div>
          )}

          {/* Memo Goal Bar & Reference Context Pills */}
          <div className="mt-3 rounded-lg border border-[#E9E9E7] bg-[#FBFBFA] px-3 py-2 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#154363] shrink-0">
                <Target className="w-3.5 h-3.5 text-[#1E5F8A]" />
                メモのゴール
              </span>
              <select
                aria-label="メモのゴールプリセット"
                title={currentGoalMeta.description}
                value={currentGoal.preset}
                onChange={(e) =>
                  onUpdateMeta({
                    goal: {
                      ...currentGoal,
                      preset: e.target.value as MemoGoalPreset,
                    },
                  })
                }
                className="rounded border border-[#DCEAF5] bg-white px-2 py-1 text-[11px] font-medium text-[#2F3437] focus:outline-none focus:ring-1 focus:ring-[#1E5F8A]"
              >
                {MEMO_GOAL_PRESETS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                aria-label="メモのゴール詳細"
                value={currentGoal.customText}
                onChange={(e) =>
                  onUpdateMeta({
                    goal: { ...currentGoal, customText: e.target.value },
                  })
                }
                placeholder={currentGoalMeta.placeholder}
                className="flex-1 min-w-[200px] rounded border border-[#E9E9E7] bg-white px-2.5 py-1 text-[11px] text-[#2F3437] placeholder:text-[#9B9A97] focus:outline-none focus:ring-1 focus:ring-[#1E5F8A]"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
              <span className="text-[#787774] inline-flex items-center gap-1">
                <Paperclip className="w-3 h-3" />
                文脈資料:
              </span>
              {enabledRefs.length > 0 ? (
                enabledRefs.map((ref) => (
                  <button
                    key={ref.id}
                    type="button"
                    onClick={onOpenContextTab}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[#BDD5E8] bg-white hover:bg-[#EDF4F9] text-[#154363]"
                  >
                    <span className="font-semibold">
                      {ref.role === 'before'
                        ? '前'
                        : ref.role === 'after'
                          ? '後'
                          : '参考'}
                    </span>
                    <span className="truncate max-w-[140px]">{ref.name}</span>
                  </button>
                ))
              ) : (
                <span className="text-[#9B9A97]">なし</span>
              )}
              <button
                type="button"
                onClick={onOpenContextTab}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-dashed border-[#BDD5E8] text-[#1E5F8A] hover:bg-[#EDF4F9] font-medium"
              >
                + MD/PDF資料を追加・管理
              </button>
            </div>
          </div>
        </div>

        {/* Prose mode empty / generating state */}
        {doc.editorMode === 'prose' && activeBlocks.length === 0 && (
          <div className="rounded-lg border border-dashed border-[#BDD5E8] bg-[#F5F9FC] p-6 text-center space-y-3 my-4">
            {isConvertingProse ? (
              <div className="inline-flex items-center gap-2 text-xs font-medium text-[#1E5F8A]">
                <Loader2 className="w-4 h-4 animate-spin" />
                メモの箇条書きをもとに自然な文章を生成しています…
              </div>
            ) : (
              <>
                <p className="text-xs text-[#5F5E5B]">
                  メモモードの内容をもとに、段落ごとに編集可能な自然な文章を作成します。
                </p>
                <button
                  type="button"
                  onClick={() => onGenerateProse(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md bg-[#1E5F8A] hover:bg-[#164A6D] text-white text-xs font-medium"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  メモから文章を生成する
                </button>
              </>
            )}
          </div>
        )}

        {/* Insertion indicator at top if no interior anchor block */}
        {insertionPreviewLabel && insertionPreviewBlockId === null && (
          <div className="my-2 flex items-center gap-2 text-[11px] font-medium text-[#1E5F8A]">
            <div className="h-0.5 flex-1 bg-[#1E5F8A] rounded-full" />
            <span className="px-2 py-0.5 rounded-full bg-[#EDF4F9] border border-[#BDD5E8]">
              ここに補足・具体例を挿入（{insertionPreviewLabel}）
            </span>
            <div className="h-0.5 flex-1 bg-[#1E5F8A] rounded-full" />
          </div>
        )}

        {/* Blocks List */}
        <div className="space-y-1">
          {activeBlocks.map((block) => {
            let currentNumber = 0;
            if (block.type === 'numbered') {
              const lvl = Math.max(0, Math.min(4, block.indent ?? 0));
              currentNumber = (numberedCounters.get(lvl) ?? 0) + 1;
              numberedCounters.set(lvl, currentNumber);
              for (const key of numberedCounters.keys()) {
                if (key > lvl) numberedCounters.delete(key);
              }
            } else {
              numberedCounters = new Map();
            }

            const showInsertionLineAfter =
              insertionPreviewLabel && insertionPreviewBlockId === block.id;

            return (
              <React.Fragment key={block.id}>
                <BlockRow
                  block={block}
                  editorMode={doc.editorMode}
                  numberedIndex={currentNumber}
                  isFocused={activeBlockId === block.id}
                  isHighlighted={highlightedBlockId === block.id}
                  isSelected={selectedBlockIds.has(block.id)}
                  registerTextareaRef={registerTextareaRef}
                  onFocus={(id) => onSetActiveBlockId(id)}
                  onBlur={(id) => {
                    onSetActiveBlockId(null);
                    onCommitBlock(id);
                  }}
                  onSelectHandle={handleSelectHandle}
                  onChangeContent={onChangeBlockContent}
                  onChangeType={onChangeBlockType}
                  onIndentBlock={onIndentBlock}
                  onToggleTodo={onToggleTodo}
                  onCommitAndNewBelow={handleCommitAndNewBelow}
                  onInsertBelow={handleInsertBelow}
                  onPasteBlocks={handlePasteBlocks}
                  onDeleteBlock={handleDeleteBlock}
                  onDeleteBlockByButton={handleDeleteBlockByButton}
                  onNavigateNeighbor={handleNavigateNeighbor}
                  onMoveSection={onMoveSection}
                  onRevertToRaw={onRevertToRaw}
                  onResyncBlock={onResyncBlock}
                  onApplyPending={onApplyPending}
                  onDismissPending={onDismissPending}
                  onAiCommand={onAiCommand}
                  onDragStartBlock={(id) => {
                    draggingBlockIdRef.current = id;
                  }}
                  onDropOnBlock={(targetId) => {
                    if (draggingBlockIdRef.current) {
                      onReorderBlocks(draggingBlockIdRef.current, targetId);
                      draggingBlockIdRef.current = null;
                    }
                  }}
                />
                {showInsertionLineAfter && (
                  <div className="my-1.5 flex items-center gap-2 text-[11px] font-medium text-[#1E5F8A] px-6">
                    <div className="h-0.5 flex-1 bg-[#1E5F8A] rounded-full" />
                    <span className="px-2 py-0.5 rounded-full bg-[#EDF4F9] border border-[#BDD5E8] shrink-0">
                      ここに補足・具体例を挿入（{insertionPreviewLabel}）
                    </span>
                    <div className="h-0.5 flex-1 bg-[#1E5F8A] rounded-full" />
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>

        {/* Bottom quick-add area + Voice input trigger */}
        <div className="mt-6 pt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const last = activeBlocks[activeBlocks.length - 1];
              if (last && last.content.trim() === '') {
                onSetActiveBlockId(last.id);
                focusBlock(last.id, false);
              } else {
                const newId = onInsertBlockAfter(last?.id ?? null, {
                  type: doc.editorMode === 'prose' ? 'paragraph' : 'bullet',
                  indent: 0,
                });
                onSetActiveBlockId(newId);
                focusBlock(newId, false);
              }
            }}
            className="inline-flex items-center gap-1.5 text-xs text-[#9B9A97] hover:text-[#2F3437] hover:bg-[#F7F7F5] px-2.5 py-1.5 rounded-md transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            新しいブロックを追加
          </button>

          {voiceControl && (
            <button
              type="button"
              onClick={voiceControl.onTogglePanel}
              className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-md border transition-colors ${
                voiceControl.isListening || voiceControl.isRecording
                  ? 'border-rose-300 bg-rose-50 text-rose-700 font-medium'
                  : voiceControl.panelOpen
                    ? 'border-[#BDD5E8] bg-[#EDF4F9] text-[#1E5F8A] font-medium'
                    : 'border-[#E9E9E7] bg-white text-[#5F5E5B] hover:bg-[#F7F7F5] hover:text-[#2F3437]'
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              {voiceControl.isListening || voiceControl.isRecording
                ? '音声入力中…'
                : '音声で入力'}
            </button>
          )}
        </div>

        {voiceControl &&
          (voiceControl.panelOpen ||
            voiceControl.isListening ||
            voiceControl.isRecording ||
            voiceControl.isTranscribing) && (
            <VoiceInputBar
              mode={voiceControl.mode}
              isListening={voiceControl.isListening}
              isRecording={voiceControl.isRecording}
              isTranscribing={voiceControl.isTranscribing}
              interimTranscript={voiceControl.interimTranscript}
              elapsedSec={voiceControl.elapsedSec}
              voiceError={voiceControl.voiceError}
              browserSpeechSupported={voiceControl.browserSpeechSupported}
              mediaRecorderSupported={voiceControl.mediaRecorderSupported}
              createNewBlockPerUtterance={voiceControl.createNewBlockPerUtterance}
              onChangeMode={voiceControl.onChangeMode}
              onToggleNewBlockPerUtterance={
                voiceControl.onToggleNewBlockPerUtterance
              }
              onStart={voiceControl.onStart}
              onStop={voiceControl.onStop}
              onCancel={voiceControl.onCancel}
              onClearError={voiceControl.onClearError}
            />
          )}
      </div>
    </main>
  );
};
