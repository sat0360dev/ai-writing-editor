import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ListTree,
  Plus,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import type {
  ContextRole,
  DocumentData,
  ReferenceContextItem,
  TocItem,
} from '../types/editor';
import { ContextLibraryPanel } from './ContextLibraryPanel';

interface EditorLeftRailProps {
  doc: DocumentData;
  tocItems: TocItem[];
  totalChars: number;
  syncedCount: number;
  totalBlocksCount: number;
  splitViewOpen: boolean;
  activeSplitContextId: string | null;
  structurePanelOpen?: boolean;
  isRestructuring: boolean;
  isExtractingPdf: boolean;
  openContextNonce?: number;
  onJumpToBlock: (blockId: string) => void;
  onMoveSection: (headingId: string, dir: 'up' | 'down') => void;
  onOpenStructureAiPanel: () => void;
  onApplySuggestedToc: () => void;
  onSelectRefForSplit: (ctxId: string) => void;
  onOpenInSplitView: (ctxId: string) => void;
  onAddTextContext: (
    item: Omit<ReferenceContextItem, 'id' | 'addedAt'>
  ) => void;
  onUploadPdfContext: (file: File, role: ContextRole) => void;
  onUpdateContext: (
    ctxId: string,
    patch: Partial<
      Pick<
        ReferenceContextItem,
        'role' | 'enabled' | 'content' | 'name' | 'summary'
      >
    >
  ) => void;
  onRemoveContext: (ctxId: string) => void;
}

const ROLE_LABELS: Record<ContextRole, string> = {
  before: '前文',
  after: '後続',
  reference: '参考',
};

export const EditorLeftRail: React.FC<EditorLeftRailProps> = ({
  doc,
  tocItems,
  totalChars,
  syncedCount,
  totalBlocksCount,
  splitViewOpen,
  activeSplitContextId,
  structurePanelOpen = false,
  isRestructuring,
  isExtractingPdf,
  openContextNonce = 0,
  onJumpToBlock,
  onMoveSection,
  onOpenStructureAiPanel,
  onApplySuggestedToc,
  onSelectRefForSplit,
  onOpenInSplitView,
  onAddTextContext,
  onUploadPdfContext,
  onUpdateContext,
  onRemoveContext,
}) => {
  const [tocOpen, setTocOpen] = useState(false);
  const [tocHovered, setTocHovered] = useState(false);
  const [hoveredRefId, setHoveredRefId] = useState<string | null>(null);
  const [contextOpen, setContextOpen] = useState(false);
  const railRef = useRef<HTMLDivElement | null>(null);
  const tocHoverTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (tocHoverTimerRef.current !== null) {
        window.clearTimeout(tocHoverTimerRef.current);
      }
    };
  }, []);

  const clearTocHoverTimer = () => {
    if (tocHoverTimerRef.current !== null) {
      window.clearTimeout(tocHoverTimerRef.current);
      tocHoverTimerRef.current = null;
    }
  };

  const handleTocMouseEnter = () => {
    if (contextOpen) return;
    clearTocHoverTimer();
    setTocHovered(true);
  };

  const handleTocMouseLeave = () => {
    clearTocHoverTimer();
    tocHoverTimerRef.current = window.setTimeout(() => {
      setTocHovered(false);
      tocHoverTimerRef.current = null;
    }, 180);
  };

  useEffect(() => {
    if (openContextNonce > 0) {
      setContextOpen(true);
      setTocOpen(false);
      setTocHovered(false);
      setHoveredRefId(null);
    }
  }, [openContextNonce]);

  useEffect(() => {
    if (!tocOpen && !contextOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (railRef.current && !railRef.current.contains(e.target as Node)) {
        setTocOpen(false);
        setContextOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTocOpen(false);
        setContextOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [contextOpen, tocOpen]);

  const refContexts = doc.referenceContexts ?? [];
  const suggestedToc = doc.analysis?.suggestedToc ?? [];
  const syncRatio =
    totalBlocksCount > 0
      ? Math.min(100, Math.round((syncedCount / totalBlocksCount) * 100))
      : 100;

  const showTocPopover = (tocOpen || tocHovered) && !contextOpen;

  return (
    <div
      ref={railRef}
      className="hidden md:flex flex-col justify-between items-start pointer-events-none absolute inset-y-0 left-0 z-20 p-2.5 select-none"
    >
      {/* Top & Middle Clusters */}
      <div className="flex flex-col items-start gap-4 mt-1 pointer-events-auto">
        {/* 1. Notion-style Mini TOC Lines (Hover + Click Preview) + Open Right AI Panel Icon */}
        <div className="relative flex flex-col items-start gap-1">
          <div
            className="relative"
            onMouseEnter={handleTocMouseEnter}
            onMouseLeave={handleTocMouseLeave}
          >
            <button
              type="button"
              onClick={() => {
                setTocOpen((v) => !v);
                setContextOpen(false);
              }}
              title={`目次 (${tocItems.length}件) — ホバー・クリックで確認`}
              aria-expanded={showTocPopover}
              className={`group flex flex-col items-start gap-1.5 px-1.5 py-2 rounded-lg transition-colors ${
                showTocPopover
                  ? 'bg-[#EDF4F9] ring-1 ring-[#BDD5E8]'
                  : 'hover:bg-[#F7F7F5]/90'
              }`}
            >
              {tocItems.length > 0 ? (
                tocItems.slice(0, 12).map((item) => {
                  const widthClass =
                    item.level === 1
                      ? 'w-4 bg-[#2F3437]'
                      : item.level === 2
                        ? 'w-3 bg-[#787774]'
                        : 'w-2 ml-1 bg-[#B4B4B0]';
                  return (
                    <span
                      key={item.id}
                      className={`block h-[2px] rounded-full transition-colors group-hover:bg-[#1E5F8A] ${widthClass}`}
                    />
                  );
                })
              ) : (
                <>
                  <span className="block h-[2px] w-4 rounded-full bg-[#D3D3CF]" />
                  <span className="block h-[2px] w-3 rounded-full bg-[#D3D3CF]" />
                  <span className="block h-[2px] w-2.5 ml-0.5 rounded-full bg-[#E3E3E0]" />
                </>
              )}
            </button>

            {/* TOC Hover / Pinned Popover (pl-2 acts as hover bridge) */}
            {showTocPopover && (
              <div className="absolute left-full top-0 pl-2 z-40">
                <div className="w-64 rounded-xl border border-[#E9E9E7] bg-white shadow-xl p-2.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5F5E5B]">
                      <ListTree className="w-3.5 h-3.5 text-[#1E5F8A]" />
                      目次 ({tocItems.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setTocOpen(false);
                        setTocHovered(false);
                      }}
                      className="p-0.5 rounded hover:bg-[#F7F7F5] text-[#787774]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {tocItems.length > 0 ? (
                    <nav className="max-h-64 overflow-y-auto space-y-0.5">
                      {tocItems.map((item) => (
                        <div
                          key={item.id}
                          className="group flex items-center gap-0.5 rounded hover:bg-[#F7F7F5] pr-1"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              onJumpToBlock(item.blockId);
                              setTocOpen(false);
                              setTocHovered(false);
                            }}
                            className={`flex-1 min-w-0 text-left px-2 py-1 text-xs text-[#2F3437] truncate ${
                              item.level === 1
                                ? 'font-semibold'
                                : item.level === 2
                                  ? 'pl-3 font-medium'
                                  : 'pl-5 text-[#5F5E5B]'
                            }`}
                          >
                            <span className="text-[10px] text-[#9B9A97] mr-1">
                              H{item.level}
                            </span>
                            {item.text}
                          </button>
                          <div className="opacity-0 group-hover:opacity-100 flex items-center shrink-0">
                            <button
                              type="button"
                              onClick={() => onMoveSection(item.blockId, 'up')}
                              title="上へ移動"
                              className="p-0.5 rounded hover:bg-[#E9E9E7] text-[#787774]"
                            >
                              <ArrowUp className="w-2.5 h-2.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onMoveSection(item.blockId, 'down')}
                              title="下へ移動"
                              className="p-0.5 rounded hover:bg-[#E9E9E7] text-[#787774]"
                            >
                              <ArrowDown className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </nav>
                  ) : (
                    <div className="text-[11px] text-[#787774] rounded border border-dashed border-[#E9E9E7] p-2">
                      見出し（# / ##）を追加すると目次が表示されます。
                    </div>
                  )}

                  {suggestedToc.length > 0 && (
                    <div className="pt-2 border-t border-[#E9E9E7] space-y-1.5">
                      <div className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-[#1E5F8A]">
                        <Sparkles className="w-3 h-3" />
                        AI構成案
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onApplySuggestedToc();
                          setTocOpen(false);
                          setTocHovered(false);
                        }}
                        className="w-full py-1 px-2 rounded-md text-[11px] font-medium bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[#1E5F8A]"
                      >
                        AI目次案を適用
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenStructureAiPanel}
            title="AI構造化・構成パネルを開く"
            aria-label="AI構造化・構成パネルを開く"
            className={`h-6 w-7 inline-flex items-center justify-center rounded-md border shadow-2xs transition-colors ${
              structurePanelOpen
                ? 'bg-[#EDF4F9] border-[#1E5F8A] text-[#1E5F8A]'
                : 'border-[#E9E9E7] bg-white/95 hover:bg-[#EDF4F9] hover:border-[#BDD5E8] text-[#5F5E5B] hover:text-[#1E5F8A]'
            }`}
          >
            <Wand2
              className={`w-3 h-3 ${isRestructuring ? 'animate-pulse text-[#1E5F8A]' : ''}`}
            />
          </button>
        </div>

        {/* 2. Compact Reference Icons (Hover Name Card) + Add (+) Button */}
        <div className="relative flex flex-col items-start gap-1.5">
          {refContexts.map((ctx) => {
            const isPdf = ctx.fileType === 'pdf';
            const isSplitActive =
              splitViewOpen && activeSplitContextId === ctx.id;
            const badgeLabel = isPdf
              ? 'PDF'
              : ctx.fileType === 'md'
                ? 'MD'
                : 'TXT';
            const isHovered = hoveredRefId === ctx.id && !contextOpen;
            return (
              <div
                key={ctx.id}
                className="relative"
                onMouseEnter={() => setHoveredRefId(ctx.id)}
                onMouseLeave={() =>
                  setHoveredRefId((curr) => (curr === ctx.id ? null : curr))
                }
              >
                <button
                  type="button"
                  onClick={() => {
                    setHoveredRefId(null);
                    onSelectRefForSplit(ctx.id);
                  }}
                  title={`${ctx.name}（クリックで並べて表示）`}
                  className={`h-7 w-7 inline-flex items-center justify-center rounded-md border text-[9.5px] font-bold tracking-tight shadow-2xs transition-all ${
                    isSplitActive
                      ? 'ring-2 ring-[#1E5F8A] bg-[#EDF4F9] border-[#1E5F8A] text-[#1E5F8A]'
                      : isPdf
                        ? 'bg-[#FDF4F4] border-[#F2C6C6] text-[#B91C1C] hover:border-[#E08E8E]'
                        : 'bg-white border-[#E9E9E7] text-[#2F3437] hover:bg-[#EDF4F9] hover:border-[#BDD5E8] hover:text-[#1E5F8A]'
                  }`}
                >
                  {badgeLabel}
                </button>

                {isHovered && (
                  <div className="pointer-events-none absolute left-9 top-1/2 -translate-y-1/2 z-40 w-56 rounded-lg border border-[#E9E9E7] bg-white/98 shadow-lg px-2.5 py-2 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded border shrink-0 ${
                          isPdf
                            ? 'bg-[#FDF4F4] border-[#F2C6C6] text-[#B91C1C]'
                            : 'bg-[#F7F7F5] border-[#E9E9E7] text-[#2F3437]'
                        }`}
                      >
                        {badgeLabel}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#EDF4F9] text-[#1E5F8A] font-medium shrink-0">
                        {ROLE_LABELS[ctx.role] ?? '参考'}
                      </span>
                      {isSplitActive && (
                        <span className="text-[9.5px] text-emerald-700 font-semibold ml-auto shrink-0">
                          表示中
                        </span>
                      )}
                    </div>
                    <div className="text-[11.5px] font-semibold text-[#2F3437] truncate">
                      {ctx.name}
                    </div>
                    {ctx.summary && (
                      <div className="text-[10px] text-[#787774] line-clamp-2 leading-snug">
                        {ctx.summary}
                      </div>
                    )}
                    <div className="text-[9.5px] text-[#9B9A97]">
                      {isSplitActive ? 'クリックで閉じる' : 'クリックで並べて表示'}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          <button
            type="button"
            onClick={() => {
              setContextOpen((v) => !v);
              setTocOpen(false);
            }}
            aria-expanded={contextOpen}
            title="参考資料 (.pdf / .md) を追加・管理"
            className={`h-7 w-7 inline-flex items-center justify-center rounded-full border shadow-2xs transition-colors ${
              contextOpen
                ? 'bg-[#EDF4F9] border-[#1E5F8A] text-[#1E5F8A]'
                : 'bg-white border-[#E9E9E7] text-[#5F5E5B] hover:bg-[#EDF4F9] hover:border-[#BDD5E8] hover:text-[#1E5F8A]'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
          </button>

          {contextOpen && (
            <div className="absolute left-10 top-0 w-72 max-h-[68vh] overflow-y-auto rounded-xl border border-[#E9E9E7] bg-white shadow-xl p-2.5 z-40">
              <div className="flex items-center justify-between mb-2">
                <span className="text-[11px] font-semibold text-[#5F5E5B]">
                  資料管理 ({refContexts.length})
                </span>
                <button
                  type="button"
                  onClick={() => setContextOpen(false)}
                  className="p-0.5 rounded hover:bg-[#F7F7F5] text-[#787774]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <ContextLibraryPanel
                contexts={refContexts}
                isExtractingPdf={isExtractingPdf}
                onAddTextContext={onAddTextContext}
                onUploadPdfFile={onUploadPdfContext}
                onUpdateContext={onUpdateContext}
                onRemoveContext={onRemoveContext}
                onOpenInSplitView={(ctxId) => {
                  onOpenInSplitView(ctxId);
                  setContextOpen(false);
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* 3. Fixed Bottom-Left Compact Status Pill */}
      <div className="pointer-events-auto rounded-lg border border-[#E9E9E7] bg-white/95 backdrop-blur-xs shadow-xs px-2.5 py-1.5 space-y-1 min-w-[104px]">
        <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#5F5E5B] tabular-nums">
          <span>{totalChars.toLocaleString()}字</span>
          <span className="font-semibold text-[#1E5F8A]">
            {syncedCount}/{totalBlocksCount}
          </span>
        </div>
        <div className="h-1 bg-[#EFEFED] rounded-full overflow-hidden">
          <div
            className="h-full bg-[#1E5F8A] rounded-full transition-all duration-300"
            style={{ width: `${syncRatio}%` }}
          />
        </div>
      </div>
    </div>
  );
};
