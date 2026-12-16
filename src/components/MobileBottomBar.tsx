import React from 'react';
import {
  AlertTriangle,
  History,
  Lightbulb,
  Plus,
  SlidersHorizontal,
  Wand2,
} from 'lucide-react';
import type { EditorMode, ReferenceContextItem } from '../types/editor';
import type { AiDockHeight, AiDockTab } from './AiDockPanel';

interface MobileBottomBarProps {
  editorMode: EditorMode;
  references: ReferenceContextItem[];
  splitViewOpen: boolean;
  activeSplitContextId: string | null;
  aiDockTab: AiDockTab;
  aiDockHeight: AiDockHeight;
  completenessScore?: number;
  onSelectRefForSplit: (ctxId: string) => void;
  onOpenReferenceSheet: () => void;
  onSelectAiTab: (tab: AiDockTab) => void;
}

export const MobileBottomBar: React.FC<MobileBottomBarProps> = ({
  editorMode,
  references,
  splitViewOpen,
  activeSplitContextId,
  aiDockTab,
  aiDockHeight,
  completenessScore,
  onSelectRefForSplit,
  onOpenReferenceSheet,
  onSelectAiTab,
}) => {
  const isProse = editorMode === 'prose';
  const aiOpen = aiDockHeight !== 'bar';

  return (
    <nav
      aria-label="モバイル資料・AIツールバー"
      className="md:hidden shrink-0 border-t border-[#E9E9E7] bg-white px-2.5 py-1.5 flex items-center justify-between gap-2 select-none z-30"
    >
      {/* Left: 資料 */}
      <div className="flex items-center gap-1 min-w-0 overflow-x-auto">
        {references.slice(0, 4).map((ctx) => {
          const isPdf = ctx.fileType === 'pdf';
          const isActive = splitViewOpen && activeSplitContextId === ctx.id;
          return (
            <button
              key={ctx.id}
              type="button"
              onClick={() => onSelectRefForSplit(ctx.id)}
              title={ctx.name}
              className={`h-7 min-w-[28px] px-1.5 rounded-md border text-[10px] font-bold shrink-0 ${
                isActive
                  ? 'border-[#1E5F8A] bg-[#EDF4F9] text-[#1E5F8A]'
                  : isPdf
                    ? 'border-[#F2C6C6] bg-[#FDF4F4] text-[#B91C1C]'
                    : 'border-[#E9E9E7] bg-[#F7F7F5] text-[#2F3437]'
              }`}
            >
              {isPdf ? 'PDF' : ctx.fileType === 'md' ? 'MD' : 'TXT'}
            </button>
          );
        })}
        <button
          type="button"
          onClick={onOpenReferenceSheet}
          aria-label="資料を開く・追加"
          className="h-7 w-7 inline-flex items-center justify-center rounded-full border border-[#E9E9E7] bg-white text-[#5F5E5B] hover:text-[#1E5F8A] shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Divider */}
      <div className="h-5 w-px bg-[#E9E9E7] shrink-0" />

      {/* Right: AI Icons + Expand */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={() => onSelectAiTab('advice')}
          aria-label="相談チャット"
          className={`h-7 w-7 inline-flex items-center justify-center rounded-md ${
            aiOpen && aiDockTab === 'advice'
              ? 'bg-[#EDF4F9] text-[#1E5F8A]'
              : 'text-[#5F5E5B]'
          }`}
        >
          <Lightbulb className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => onSelectAiTab('structure')}
          aria-label={isProse ? '文体変換' : '構造化・ゴール'}
          className={`h-7 w-7 inline-flex items-center justify-center rounded-md ${
            aiOpen && aiDockTab === 'structure'
              ? 'bg-[#EDF4F9] text-[#1E5F8A]'
              : 'text-[#5F5E5B]'
          }`}
        >
          {isProse ? (
            <SlidersHorizontal className="w-3.5 h-3.5" />
          ) : (
            <Wand2 className="w-3.5 h-3.5" />
          )}
        </button>

        <button
          type="button"
          onClick={() => onSelectAiTab('missing')}
          aria-label="不足要素・追加提案"
          className={`h-7 px-1.5 inline-flex items-center gap-1 rounded-md text-[10.5px] font-medium ${
            aiOpen && aiDockTab === 'missing'
              ? 'bg-[#EDF4F9] text-[#1E5F8A]'
              : 'text-[#5F5E5B]'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5" />
          <span className="tabular-nums">
            {completenessScore !== undefined ? `${completenessScore}%` : '-'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => onSelectAiTab('reasons')}
          aria-label="編集履歴"
          className={`h-7 w-7 inline-flex items-center justify-center rounded-md ${
            aiOpen && aiDockTab === 'reasons'
              ? 'bg-[#EDF4F9] text-[#1E5F8A]'
              : 'text-[#5F5E5B]'
          }`}
        >
          <History className="w-3.5 h-3.5" />
        </button>
      </div>
    </nav>
  );
};
