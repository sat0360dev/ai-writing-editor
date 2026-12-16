import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Check,
  GripVertical,
  History,
  Lightbulb,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { Block, BlockType, EditorMode } from '../types/editor';
import {
  computeSimpleDiff,
  createDefaultMarkdownTable,
  detectMarkdownShortcut,
  formatMarkdownTable,
  hasInlineMarkdownSyntax,
  parseMarkdownSnippetToBlocks,
  parseMarkdownTable,
  renderInlineMarkdownHtml,
  type ParsedBlockItem,
} from '../utils/markdown';
import { SlashMenu, type SlashCommandItem } from './SlashMenu';

interface BlockRowProps {
  block: Block;
  editorMode: EditorMode;
  numberedIndex: number;
  isFocused: boolean;
  isHighlighted: boolean;
  isSelected: boolean;
  registerTextareaRef: (blockId: string, el: HTMLTextAreaElement | null) => void;
  onFocus: (blockId: string) => void;
  onBlur: (blockId: string) => void;
  onSelectHandle: (
    blockId: string,
    modifiers: { shiftKey: boolean; ctrlKey: boolean }
  ) => void;
  onChangeContent: (
    blockId: string,
    content: string,
    typeOverride?: BlockType
  ) => void;
  onChangeType: (blockId: string, type: BlockType, checked?: boolean) => void;
  onIndentBlock: (blockId: string, delta: 1 | -1) => void;
  onToggleTodo: (blockId: string) => void;
  onCommitAndNewBelow: (
    blockId: string,
    nextType?: BlockType,
    nextIndent?: number
  ) => void;
  onInsertBelow: (blockId: string) => void;
  onPasteBlocks: (blockId: string, parsed: ParsedBlockItem[]) => void;
  onDeleteBlock: (blockId: string) => void;
  onDeleteBlockByButton: (blockId: string) => void;
  onNavigateNeighbor: (blockId: string, direction: 'up' | 'down') => void;
  onMoveSection: (headingId: string, direction: 'up' | 'down') => void;
  onRevertToRaw: (blockId: string) => void;
  onResyncBlock: (blockId: string) => void;
  onApplyPending: (blockId: string) => void;
  onDismissPending: (blockId: string) => void;
  onAiCommand: (
    kind: 'ai_toc' | 'ai_research' | 'ai_restructure' | 'ai_advice'
  ) => void;
  onDragStartBlock: (blockId: string) => void;
  onDropOnBlock: (targetBlockId: string) => void;
}

const TEXTAREA_STYLE_BY_TYPE: Record<BlockType, string> = {
  heading1: 'text-2xl font-bold text-[#1F2326] leading-snug tracking-tight',
  heading2: 'text-xl font-bold text-[#1F2326] leading-snug mt-2',
  heading3: 'text-base font-semibold text-[#2F3437] leading-snug mt-1',
  paragraph: 'text-[15px] text-[#2F3437] leading-relaxed',
  bullet: 'text-[15px] text-[#2F3437] leading-relaxed',
  numbered: 'text-[15px] text-[#2F3437] leading-relaxed',
  todo: 'text-[15px] text-[#2F3437] leading-relaxed',
  quote: 'text-[15px] text-[#3F4448] leading-relaxed italic',
  callout: 'text-[14.5px] text-[#2F3437] leading-relaxed',
  code: 'text-[13px] font-mono text-[#1F2326] leading-relaxed',
  table: 'text-[12.5px] font-mono text-[#1F2326] leading-relaxed',
  divider: '',
};

const PLACEHOLDER_BY_TYPE: Record<BlockType, string> = {
  heading1: '見出し 1',
  heading2: '見出し 2',
  heading3: '見出し 3',
  paragraph: 'テキストを入力…（Enterで確定 / 「/」や全角「・」「＃」に対応）',
  bullet: 'メモを入力…（Tabで字下げ / Shift+Tabで戻す）',
  numbered: '番号付き項目（Tabで字下げ / Shift+Tabで戻す）',
  todo: 'ToDo項目',
  quote: '引用文を入力…',
  callout: '補足・メモを入力…',
  code: 'コードやコマンドを入力… (Ctrl+Enterで次へ)',
  table: '| 列1 | 列2 |\n| --- | --- |\n| 値1 | 値2 | (Ctrl+Enterで次へ)',
  divider: '',
};

export const BlockRow: React.FC<BlockRowProps> = ({
  block,
  editorMode,
  numberedIndex,
  isFocused,
  isHighlighted,
  isSelected,
  registerTextareaRef,
  onFocus,
  onBlur,
  onSelectHandle,
  onChangeContent,
  onChangeType,
  onIndentBlock,
  onToggleTodo,
  onCommitAndNewBelow,
  onInsertBelow,
  onPasteBlocks,
  onDeleteBlock,
  onDeleteBlockByButton,
  onNavigateNeighbor,
  onMoveSection,
  onRevertToRaw,
  onResyncBlock,
  onApplyPending,
  onDismissPending,
  onAiCommand,
  onDragStartBlock,
  onDropOnBlock,
}) => {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const isComposingRef = useRef(false);
  const isDraggingHandleRef = useRef(false);
  const [showDiff, setShowDiff] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const slashOpen =
    isFocused &&
    block.type !== 'code' &&
    block.type !== 'divider' &&
    (block.content.startsWith('/') || block.content.startsWith('／')) &&
    !block.content.includes('\n');

  const slashQuery = slashOpen ? block.content.slice(1) : '';

  const resizeTextarea = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.max(26, el.scrollHeight)}px`;
  };

  useLayoutEffect(() => {
    resizeTextarea();
  }, [block.content, block.type, block.indent, isFocused]);

  useEffect(() => {
    if (textareaRef.current) {
      registerTextareaRef(block.id, textareaRef.current);
    }
    return () => registerTextareaRef(block.id, null);
  }, [block.id, registerTextareaRef]);

  const tryApplyMarkdownShortcut = (value: string): boolean => {
    if (block.type !== 'paragraph' && block.type !== 'bullet') return false;
    const shortcut = detectMarkdownShortcut(value);
    if (!shortcut) return false;
    if (block.type === 'bullet' && shortcut.type === 'bullet') {
      // Avoid clearing an already-bullet block when user types `・` inside bullet unless empty prefix
      if (value.startsWith('・') || value.startsWith('- ')) {
        onChangeContent(block.id, shortcut.strippedContent, 'bullet');
        return true;
      }
      return false;
    }
    onChangeContent(block.id, shortcut.strippedContent, shortcut.type);
    if (shortcut.type === 'divider') {
      onCommitAndNewBelow(block.id, 'paragraph', 0);
    }
    return true;
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextValue = e.target.value;
    if (!isComposingRef.current && tryApplyMarkdownShortcut(nextValue)) {
      return;
    }
    onChangeContent(block.id, nextValue);
  };

  const handleCompositionEnd = (
    e: React.CompositionEvent<HTMLTextAreaElement>
  ) => {
    isComposingRef.current = false;
    tryApplyMarkdownShortcut(e.currentTarget.value);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (block.type === 'code') return;
    const text = e.clipboardData.getData('text/plain');
    if (!text) return;

    const looksStructured =
      text.includes('\n') ||
      detectMarkdownShortcut(text.trimStart()) !== null;
    if (!looksStructured) return;

    const parsed = parseMarkdownSnippetToBlocks(text);
    if (parsed.length === 0) return;

    if (
      parsed.length === 1 &&
      parsed[0].type === 'paragraph' &&
      !text.includes('\n')
    ) {
      return;
    }

    e.preventDefault();
    onPasteBlocks(block.id, parsed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      isComposingRef.current ||
      e.nativeEvent.isComposing ||
      e.keyCode === 229
    ) {
      return;
    }

    if (slashOpen && ['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key)) {
      return;
    }

    if (
      e.key === 'Tab' &&
      (block.type === 'bullet' ||
        block.type === 'numbered' ||
        block.type === 'todo')
    ) {
      e.preventDefault();
      onIndentBlock(block.id, e.shiftKey ? -1 : 1);
      return;
    }

    if (e.key === 'Enter') {
      if (block.type === 'code' || block.type === 'table') {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          onCommitAndNewBelow(
            block.id,
            editorMode === 'prose' ? 'paragraph' : 'bullet',
            0
          );
        }
        return;
      }

      if (e.shiftKey) {
        return;
      }

      e.preventDefault();
      if (
        (block.type === 'bullet' ||
          block.type === 'numbered' ||
          block.type === 'todo') &&
        block.content.trim() === ''
      ) {
        if ((block.indent ?? 0) > 0) {
          onIndentBlock(block.id, -1);
        } else {
          onChangeType(block.id, 'paragraph');
        }
        return;
      }

      const defaultNextType: BlockType =
        editorMode === 'prose' ? 'paragraph' : 'bullet';
      const continueType: BlockType =
        block.type === 'bullet' ||
        block.type === 'numbered' ||
        block.type === 'todo'
          ? block.type
          : defaultNextType;
      onCommitAndNewBelow(
        block.id,
        continueType,
        continueType === 'paragraph' ? 0 : block.indent ?? 0
      );
      return;
    }

    if (e.key === 'Backspace' && block.content === '') {
      e.preventDefault();
      if (
        (block.type === 'bullet' ||
          block.type === 'numbered' ||
          block.type === 'todo') &&
        (block.indent ?? 0) > 0
      ) {
        onIndentBlock(block.id, -1);
      } else if (block.type !== 'paragraph') {
        onChangeType(block.id, 'paragraph');
      } else {
        onDeleteBlock(block.id);
      }
      return;
    }

    const el = textareaRef.current;
    if (e.key === 'ArrowUp' && el && el.selectionStart === 0 && el.selectionEnd === 0) {
      e.preventDefault();
      onNavigateNeighbor(block.id, 'up');
    } else if (
      e.key === 'ArrowDown' &&
      el &&
      el.selectionStart === block.content.length &&
      el.selectionEnd === block.content.length
    ) {
      e.preventDefault();
      onNavigateNeighbor(block.id, 'down');
    }
  };

  const handleSlashSelect = (item: SlashCommandItem) => {
    if (item.kind === 'block' && item.blockType) {
      const initialContent =
        item.blockType === 'table' ? createDefaultMarkdownTable() : '';
      onChangeContent(block.id, initialContent, item.blockType);
      if (item.blockType === 'divider') {
        onCommitAndNewBelow(
          block.id,
          editorMode === 'prose' ? 'paragraph' : 'bullet',
          0
        );
      } else {
        window.setTimeout(() => textareaRef.current?.focus(), 0);
      }
    } else if (item.kind === 'ai_toc') {
      onChangeContent(block.id, '');
      onAiCommand('ai_toc');
    } else if (item.kind === 'ai_research') {
      onChangeContent(block.id, '');
      onAiCommand('ai_research');
    } else if (item.kind === 'ai_restructure') {
      onChangeContent(block.id, '');
      onAiCommand('ai_restructure');
    } else if (item.kind === 'ai_advice') {
      onChangeContent(block.id, '');
      onAiCommand('ai_advice');
    }
  };

  const hasDiff =
    block.rawText !== undefined && block.rawText.trim() !== block.content.trim();
  const isSyncing = block.status === 'syncing';
  const isSynced = block.status === 'synced';
  const isCommitted = block.status === 'committed' || block.status === 'queued';
  const isReverted = block.status === 'reverted';
  const isFailed = block.status === 'failed';
  const isHeading =
    block.type === 'heading1' ||
    block.type === 'heading2' ||
    block.type === 'heading3';
  const isList =
    block.type === 'bullet' ||
    block.type === 'numbered' ||
    block.type === 'todo';
  const indentLevel = isList ? Math.max(0, Math.min(4, block.indent ?? 0)) : 0;

  const showInlineMarkdownPreview =
    !isFocused &&
    block.type !== 'code' &&
    block.type !== 'table' &&
    block.type !== 'divider' &&
    hasInlineMarkdownSyntax(block.content);

  const parsedTable =
    block.type === 'table' ? parseMarkdownTable(block.content) : null;
  const showTablePreview =
    !isFocused && block.type === 'table' && parsedTable !== null;

  return (
    <div
      ref={rowRef}
      id={`block-row-${block.id}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        onDropOnBlock(block.id);
      }}
      className={`group relative flex items-start gap-1.5 rounded-lg px-1.5 py-1 transition-colors ${
        dragOver ? 'border-t-2 border-[#1E5F8A]' : ''
      } ${
        isSelected
          ? 'bg-[#EDF4F9] ring-1 ring-[#3B82A6]'
          : isHighlighted
          ? 'bg-[#EDF4F9]/70 ring-1 ring-[#BDD5E8]'
          : isSyncing
          ? 'bg-[#F5F9FC]'
          : 'hover:bg-[#FAFAF9]'
      }`}
    >
      {/* Left gutter: AI status stripe + insert + 6-dot handle (click=select, Shift=range, Ctrl=related, drag=reorder) */}
      <div className="flex items-center gap-0.5 pt-1 shrink-0 select-none">
        <div
          className={`w-1 h-5 rounded-full mr-0.5 transition-colors ${
            isSyncing
              ? 'bg-[#1E5F8A] ai-sync-bar'
              : isFailed
              ? 'bg-rose-500'
              : isCommitted
              ? 'bg-amber-400'
              : isSynced && block.editReason
              ? 'bg-emerald-400/70'
              : 'bg-transparent'
          }`}
          title={
            isSyncing
              ? 'AIが読み取り・整形中'
              : isFailed
              ? 'AI同期に失敗'
              : isCommitted
              ? 'AI同期待ち'
              : isSynced
              ? 'AI同期済み'
              : ''
          }
        />

        <button
          type="button"
          onClick={() => onInsertBelow(block.id)}
          title="下にブロックを追加"
          className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[#EFEFED] text-[#9B9A97] hover:text-[#2F3437] transition-opacity"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          draggable
          onDragStart={(e) => {
            isDraggingHandleRef.current = true;
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', block.id);
            if (rowRef.current) {
              e.dataTransfer.setDragImage(rowRef.current, 24, 16);
            }
            onDragStartBlock(block.id);
          }}
          onDragEnd={() => {
            window.setTimeout(() => {
              isDraggingHandleRef.current = false;
            }, 60);
          }}
          onClick={(e) => {
            if (isDraggingHandleRef.current) return;
            onSelectHandle(block.id, {
              shiftKey: e.shiftKey,
              ctrlKey: e.ctrlKey || e.metaKey,
            });
          }}
          title="クリックで選択 / Shift+クリックで範囲選択 / Ctrl+クリックで関連ブロックを一括選択 / ドラッグで並び替え"
          className={`p-0.5 rounded transition-all cursor-grab active:cursor-grabbing ${
            isSelected
              ? 'opacity-100 bg-[#1E5F8A] text-white'
              : 'opacity-0 group-hover:opacity-100 hover:bg-[#EFEFED] text-[#9B9A97]'
          }`}
        >
          <GripVertical className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Block content body */}
      <div
        className="relative flex-1 min-w-0"
        style={
          indentLevel > 0 ? { paddingLeft: `${indentLevel * 24}px` } : undefined
        }
      >
        {block.type === 'divider' ? (
          <div className="flex items-center justify-between py-3">
            <hr className="flex-1 border-t border-[#E3E3E0]" />
            <button
              type="button"
              onClick={() => onDeleteBlockByButton(block.id)}
              title="区切り線を削除"
              className="opacity-0 group-hover:opacity-100 ml-2 p-1 rounded hover:bg-[#EFEFED] text-[#9B9A97]"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div
            className={`flex items-start gap-2 ${
              block.type === 'callout'
                ? 'bg-[#F7F6F3] border border-[#E9E9E7] rounded-lg px-3.5 py-2.5'
                : block.type === 'quote'
                ? 'border-l-[3px] border-[#1E5F8A]/60 pl-3.5 py-0.5'
                : block.type === 'code'
                ? 'bg-[#F7F6F3] border border-[#E9E9E7] rounded-lg px-3.5 py-2.5'
                : ''
            }`}
          >
            {/* Block prefix marker */}
            {block.type === 'bullet' && (
              <span className="mt-2 shrink-0 flex items-center justify-center w-3">
                {indentLevel === 0 ? (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#37352F]" />
                ) : indentLevel === 1 ? (
                  <span className="w-1.5 h-1.5 rounded-full border border-[#37352F]" />
                ) : (
                  <span className="w-1.5 h-1.5 bg-[#5F5E5B]" />
                )}
              </span>
            )}
            {block.type === 'numbered' && (
              <span className="mt-0.5 text-[14px] font-medium text-[#5F5E5B] shrink-0 min-w-[1.25rem]">
                {numberedIndex}.
              </span>
            )}
            {block.type === 'todo' && (
              <button
                type="button"
                onClick={() => onToggleTodo(block.id)}
                className={`mt-1 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                  block.checked
                    ? 'bg-[#1E5F8A] border-[#1E5F8A] text-white'
                    : 'border-[#C7C7C2] hover:border-[#1E5F8A] bg-white'
                }`}
              >
                {block.checked && <Check className="w-3 h-3 stroke-[3]" />}
              </button>
            )}
            {block.type === 'callout' && (
              <Lightbulb className="w-4 h-4 text-amber-600 mt-1 shrink-0" />
            )}

            {showTablePreview && parsedTable ? (
              <div
                role="textbox"
                tabIndex={0}
                onClick={() => {
                  onFocus(block.id);
                  window.setTimeout(() => textareaRef.current?.focus(), 0);
                }}
                onFocus={() => {
                  onFocus(block.id);
                  window.setTimeout(() => textareaRef.current?.focus(), 0);
                }}
                className="w-full overflow-x-auto rounded-lg border border-[#E9E9E7] bg-white cursor-pointer hover:border-[#BDD5E8] transition-colors"
              >
                <table className="w-full border-collapse text-xs text-left">
                  <thead>
                    <tr className="bg-[#EDF4F9] text-[#154363] border-b border-[#DCEAF5]">
                      {parsedTable.headers.map((h, hi) => (
                        <th
                          key={hi}
                          className="px-3 py-1.5 font-semibold border-r last:border-r-0 border-[#DCEAF5]"
                          dangerouslySetInnerHTML={{
                            __html: renderInlineMarkdownHtml(h),
                          }}
                        />
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {parsedTable.rows.map((row, ri) => (
                      <tr
                        key={ri}
                        className="border-b last:border-b-0 border-[#F0F0EE] even:bg-[#FBFBFA]"
                      >
                        {row.map((cell, ci) => (
                          <td
                            key={ci}
                            className="px-3 py-1.5 text-[#2F3437] border-r last:border-r-0 border-[#F0F0EE]"
                            dangerouslySetInnerHTML={{
                              __html: renderInlineMarkdownHtml(cell),
                            }}
                          />
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : showInlineMarkdownPreview ? (
              <div
                role="textbox"
                tabIndex={0}
                onClick={(e) => {
                  if ((e.target as HTMLElement).closest('a')) return;
                  onFocus(block.id);
                  window.setTimeout(() => textareaRef.current?.focus(), 0);
                }}
                onFocus={() => {
                  onFocus(block.id);
                  window.setTimeout(() => textareaRef.current?.focus(), 0);
                }}
                className={`w-full cursor-text whitespace-pre-wrap break-words ${
                  TEXTAREA_STYLE_BY_TYPE[block.type]
                } ${
                  block.type === 'todo' && block.checked
                    ? 'line-through text-[#9B9A97]'
                    : ''
                }`}
                dangerouslySetInnerHTML={{
                  __html: renderInlineMarkdownHtml(block.content),
                }}
              />
            ) : (
              <textarea
                ref={textareaRef}
                rows={1}
                value={block.content}
                placeholder={
                  isFocused || block.type !== 'paragraph'
                    ? PLACEHOLDER_BY_TYPE[block.type]
                    : editorMode === 'prose'
                    ? '文章を入力…（Enterで段落確定）'
                    : 'メモを入力…（Enterで確定・AI整形）'
                }
                onFocus={() => onFocus(block.id)}
                onBlur={() => onBlur(block.id)}
                onCompositionStart={() => {
                  isComposingRef.current = true;
                }}
                onCompositionEnd={handleCompositionEnd}
                onChange={handleChange}
                onPaste={handlePaste}
                onKeyDown={handleKeyDown}
                className={`w-full resize-none bg-transparent border-none outline-none focus:ring-0 p-0 overflow-hidden cursor-text placeholder:text-[#B8B7B4] ${
                  TEXTAREA_STYLE_BY_TYPE[block.type]
                } ${
                  block.type === 'todo' && block.checked
                    ? 'line-through text-[#9B9A97]'
                    : ''
                }`}
              />
            )}
          </div>
        )}

        {/* Table quick-add row/col controls when editing a table block */}
        {isFocused && block.type === 'table' && parsedTable && (
          <div className="mt-1 flex items-center gap-1.5 text-[10.5px]">
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                const emptyRow = Array.from(
                  { length: parsedTable.headers.length },
                  () => ''
                );
                onChangeContent(
                  block.id,
                  formatMarkdownTable(parsedTable.headers, [
                    ...parsedTable.rows,
                    emptyRow,
                  ])
                );
              }}
              className="px-2 py-0.5 rounded border border-[#DCEAF5] bg-[#F5F9FC] hover:bg-[#EDF4F9] text-[#1E5F8A] font-medium"
            >
              + 行を追加
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                const nextHeaders = [
                  ...parsedTable.headers,
                  `列${parsedTable.headers.length + 1}`,
                ];
                const nextRows = parsedTable.rows.map((r) => [...r, '']);
                onChangeContent(
                  block.id,
                  formatMarkdownTable(nextHeaders, nextRows)
                );
              }}
              className="px-2 py-0.5 rounded border border-[#DCEAF5] bg-[#F5F9FC] hover:bg-[#EDF4F9] text-[#1E5F8A] font-medium"
            >
              + 列を追加
            </button>
            <span className="text-[#9B9A97]">Ctrl+Enter で確定</span>
          </div>
        )}

        {/* Slash Command Menu */}
        {slashOpen && (
          <SlashMenu
            query={slashQuery}
            onSelect={handleSlashSelect}
            onClose={() => onChangeContent(block.id, '')}
          />
        )}

        {/* Pending suggestion banner */}
        {block.pendingSuggestion && (
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-[#BDD5E8] bg-[#EDF4F9] px-2.5 py-1.5 text-xs">
            <div className="flex items-center gap-1.5 text-[#154363] min-w-0">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                AI整形案: 「{block.pendingSuggestion.refinedText}」
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onApplyPending(block.id)}
                className="px-2 py-0.5 rounded bg-[#1E5F8A] text-white font-medium hover:bg-[#164A6D]"
              >
                適用
              </button>
              <button
                type="button"
                onClick={() => onDismissPending(block.id)}
                className="p-0.5 rounded text-[#3B82A6] hover:bg-[#DCEAF5]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Failed sync error banner */}
        {isFailed && block.syncError && (
          <div className="mt-1.5 flex items-center justify-between gap-2 rounded-md border border-rose-200 bg-rose-50/80 px-2.5 py-1.5 text-[11px] text-rose-800">
            <div className="flex items-center gap-1.5 min-w-0">
              <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span className="truncate">{block.syncError}</span>
            </div>
            <button
              type="button"
              onClick={() => onResyncBlock(block.id)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white font-medium shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              再試行
            </button>
          </div>
        )}

        {/* Inline Diff & Revert Card */}
        {showDiff && (hasDiff || block.editReason) && (
          <div className="mt-2 rounded-lg border border-[#E9E9E7] bg-[#FAFAFA] p-3 text-xs space-y-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 font-semibold text-[#1E5F8A]">
                <History className="w-3.5 h-3.5" />
                AI自動編集の履歴と理由
              </span>
              <button
                type="button"
                onClick={() => setShowDiff(false)}
                className="text-[#787774] hover:text-[#2F3437]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {block.editReason && (
              <p className="text-[#5F5E5B] leading-relaxed">{block.editReason}</p>
            )}

            {hasDiff && block.rawText !== undefined && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1">
                <div className="rounded border border-rose-200/70 bg-rose-50/40 p-2">
                  <div className="text-[10px] font-semibold text-rose-700 mb-1">
                    編集前のテキスト
                  </div>
                  <div className="text-[#37352F] whitespace-pre-wrap leading-relaxed">
                    {block.rawText}
                  </div>
                </div>
                <div className="rounded border border-emerald-200/70 bg-emerald-50/40 p-2">
                  <div className="text-[10px] font-semibold text-emerald-700 mb-1">
                    AI整形後（差分ハイライト）
                  </div>
                  <div className="text-[#2F3437] whitespace-pre-wrap leading-relaxed">
                    {computeSimpleDiff(block.rawText, block.content).map(
                      (seg, i) => (
                        <span
                          key={i}
                          className={
                            seg.kind === 'added'
                              ? 'bg-emerald-200/60 text-emerald-950 rounded px-0.5'
                              : seg.kind === 'removed'
                              ? 'bg-rose-200/50 text-rose-900 line-through px-0.5'
                              : ''
                          }
                        >
                          {seg.text}
                        </span>
                      )
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              {hasDiff && !isReverted && (
                <button
                  type="button"
                  onClick={() => onRevertToRaw(block.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#E9E9E7] bg-white hover:bg-[#F7F7F5] text-[#2F3437] font-medium"
                >
                  <RotateCcw className="w-3 h-3" />
                  編集前のテキストに戻す
                </button>
              )}
              <button
                type="button"
                onClick={() => onResyncBlock(block.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[#1E5F8A] font-medium"
              >
                <Sparkles className="w-3 h-3" />
                AIで再整形
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Right inline controls: icon-first (no verbose "確認済" text!) */}
      {block.type !== 'divider' && (
        <div className="shrink-0 pt-1 flex items-center gap-1 select-none">
          {isHeading && (
            <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 transition-opacity">
              <button
                type="button"
                onClick={() => onMoveSection(block.id, 'up')}
                title="この見出しセクション全体を前の見出しへ移動"
                className="p-0.5 rounded hover:bg-[#EFEFED] text-[#787774] hover:text-[#2F3437]"
              >
                <ArrowUp className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => onMoveSection(block.id, 'down')}
                title="この見出しセクション全体を次の見出しへ移動"
                className="p-0.5 rounded hover:bg-[#EFEFED] text-[#787774] hover:text-[#2F3437]"
              >
                <ArrowDown className="w-3 h-3" />
              </button>
            </div>
          )}

          {isSyncing && (
            <span
              title="AI整形中"
              className="inline-flex items-center justify-center p-1 rounded bg-[#EDF4F9] text-[#1E5F8A]"
            >
              <Loader2 className="w-3 h-3 animate-spin" />
            </span>
          )}
          {!isSyncing && isFailed && (
            <button
              type="button"
              onClick={() => onResyncBlock(block.id)}
              title={block.syncError || 'クリックして再試行'}
              className="inline-flex items-center justify-center p-1 rounded bg-rose-50 text-rose-600 border border-rose-200 hover:bg-rose-100 transition-colors"
            >
              <AlertCircle className="w-3 h-3" />
            </button>
          )}
          {!isSyncing && !isFailed && (hasDiff || isReverted) && (
            <button
              type="button"
              onClick={() => setShowDiff((prev) => !prev)}
              title={
                isReverted
                  ? '編集前に復元済み（クリックで履歴を確認）'
                  : 'AIが整形済み（クリックで差分・理由を表示）'
              }
              className={`inline-flex items-center justify-center p-1 rounded transition-colors ${
                showDiff
                  ? 'bg-[#1E5F8A] text-white'
                  : isReverted
                  ? 'bg-[#F7F7F5] text-[#787774] border border-[#E9E9E7]'
                  : 'bg-[#EDF4F9]/80 text-[#1E5F8A] hover:bg-[#DCEAF5]'
              }`}
            >
              {isReverted ? (
                <RotateCcw className="w-3 h-3" />
              ) : (
                <Sparkles className="w-3 h-3" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => onDeleteBlockByButton(block.id)}
            title="このブロックを削除"
            className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-rose-50 text-[#9B9A97] hover:text-rose-600 transition-opacity"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
