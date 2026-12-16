import React, { useRef } from 'react';
import {
  ArrowDown,
  ArrowUp,
  FilePlus2,
  FileText,
  FolderOpen,
  ListTree,
  Paperclip,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { getActiveDocBlocks } from '../hooks/useDocuments';
import type {
  ContextRole,
  DocumentData,
  ReferenceContextItem,
  StyleProfile,
  TocItem,
} from '../types/editor';
import { extractToc } from '../utils/markdown';
import { ContextLibraryPanel } from './ContextLibraryPanel';
import { ProseStylePanel } from './ProseStylePanel';

export type SidebarLeftTab = 'toc' | 'context' | 'style';

interface SidebarLeftProps {
  documents: DocumentData[];
  activeDoc: DocumentData;
  activeTab: SidebarLeftTab;
  onChangeTab: (tab: SidebarLeftTab) => void;
  isConvertingProse: boolean;
  isRestructuring: boolean;
  isExtractingPdf: boolean;
  onSelectDoc: (docId: string) => void;
  onCreateDoc: () => void;
  onImportMarkdownFile: (rawText: string, fileName: string) => void;
  onDeleteDoc: (docId: string) => void;
  onJumpToBlock: (blockId: string) => void;
  onMoveSection: (headingId: string, direction: 'up' | 'down') => void;
  onApplySuggestedToc: () => void;
  onChangeStyleProfile: (profile: StyleProfile) => void;
  onApplyStyleConversion: (profile: StyleProfile) => void;
  onGenerateProse: (force?: boolean) => void;
  onSwitchToMemo: () => void;
  onSwitchToProseAndGenerate: () => void;
  onAddTextContext: (
    item: Omit<ReferenceContextItem, 'id' | 'addedAt'>
  ) => void;
  onUploadPdfContext: (file: File, role: ContextRole) => void;
  onUpdateContext: (
    ctxId: string,
    patch: Partial<
      Pick<ReferenceContextItem, 'role' | 'enabled' | 'content' | 'name' | 'summary'>
    >
  ) => void;
  onRemoveContext: (ctxId: string) => void;
}

export const SidebarLeft: React.FC<SidebarLeftProps> = ({
  documents,
  activeDoc,
  activeTab,
  onChangeTab,
  isConvertingProse,
  isRestructuring,
  isExtractingPdf,
  onSelectDoc,
  onCreateDoc,
  onImportMarkdownFile,
  onDeleteDoc,
  onJumpToBlock,
  onMoveSection,
  onApplySuggestedToc,
  onChangeStyleProfile,
  onApplyStyleConversion,
  onGenerateProse,
  onSwitchToMemo,
  onSwitchToProseAndGenerate,
  onAddTextContext,
  onUploadPdfContext,
  onUpdateContext,
  onRemoveContext,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeBlocks = getActiveDocBlocks(activeDoc);
  const tocItems: TocItem[] = extractToc(activeBlocks);
  const refContexts = activeDoc.referenceContexts ?? [];
  const enabledContextsCount = refContexts.filter((c) => c.enabled).length;

  const totalChars = activeBlocks.reduce(
    (sum, b) => sum + b.content.trim().length,
    0
  );
  const syncedCount = activeBlocks.filter(
    (b) => b.status === 'synced' && b.content.trim().length > 0
  ).length;
  const nonEmptyCount = activeBlocks.filter(
    (b) => b.content.trim().length > 0
  ).length;

  const suggestedToc = activeDoc.analysis?.suggestedToc ?? [];
  const hasProseBlocks = activeDoc.proseBlocks.some(
    (b) => b.content.trim().length > 0
  );

  return (
    <aside className="w-64 shrink-0 bg-[#F7F7F5] border-r border-[#E9E9E7] flex flex-col h-full select-none">
      {/* Page List Header Band (White band matching TOC/Style tabs & RightPanel header) */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".md,.markdown,.txt"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          file.text().then((text) => {
            onImportMarkdownFile(text, file.name);
          });
          e.target.value = '';
        }}
      />
      <div className="px-3 py-1.5 border-b border-[#E9E9E7] bg-white flex items-center justify-between gap-1 shrink-0">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#5F5E5B]">
          ページ一覧
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Markdownファイルを読み込む"
            aria-label="Markdownファイルを読み込む"
            className="h-6 w-6 inline-flex items-center justify-center rounded border border-[#E9E9E7] bg-white hover:bg-[#EDF4F9] hover:border-[#BDD5E8] text-[#5F5E5B] hover:text-[#1E5F8A] transition-colors"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onCreateDoc}
            title="新しいページを作成"
            aria-label="新しいページを作成"
            className="h-6 w-6 inline-flex items-center justify-center rounded border border-[#E9E9E7] bg-white hover:bg-[#EDF4F9] hover:border-[#BDD5E8] text-[#5F5E5B] hover:text-[#1E5F8A] transition-colors"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Scrollable Page List */}
      <div className="px-2 py-2 border-b border-[#E9E9E7] max-h-40 overflow-y-auto shrink-0">
        <div className="space-y-0.5">
          {documents.map((doc) => {
            const isActive = doc.id === activeDoc.id;
            return (
              <div
                key={doc.id}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectDoc(doc.id);
                  }
                }}
                className={`group flex items-center justify-between rounded-md px-2 py-1.5 text-xs cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-[#EFEFED] font-semibold text-[#2F3437]'
                    : 'text-[#5F5E5B] hover:bg-[#EFEFED]/70'
                }`}
                onClick={() => onSelectDoc(doc.id)}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="shrink-0">{doc.icon || '📄'}</span>
                  <span className="truncate">
                    {doc.title || '無題ドキュメント'}
                  </span>
                </div>
                {documents.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteDoc(doc.id);
                    }}
                    title="ページを削除"
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[#DFDFDC] text-[#787774] transition-opacity"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Left Panel Tab Bar: TOC vs Reference Context vs Style/Prose Conversion */}
      <div className="grid grid-cols-3 border-b border-[#E9E9E7] bg-white px-1 pt-1 text-[10.5px] font-medium">
        <button
          type="button"
          onClick={() => onChangeTab('toc')}
          className={`pb-1.5 pt-1 inline-flex items-center justify-center gap-1 border-b-2 transition-colors ${
            activeTab === 'toc'
              ? 'border-[#1E5F8A] text-[#1E5F8A] font-semibold'
              : 'border-transparent text-[#787774] hover:text-[#2F3437]'
          }`}
        >
          <ListTree className="w-3 h-3" />
          <span>目次 ({tocItems.length})</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeTab('context')}
          className={`pb-1.5 pt-1 inline-flex items-center justify-center gap-1 border-b-2 transition-colors ${
            activeTab === 'context'
              ? 'border-[#1E5F8A] text-[#1E5F8A] font-semibold'
              : 'border-transparent text-[#787774] hover:text-[#2F3437]'
          }`}
        >
          <Paperclip className="w-3 h-3" />
          <span>資料 ({enabledContextsCount})</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeTab('style')}
          className={`pb-1.5 pt-1 inline-flex items-center justify-center gap-1 border-b-2 transition-colors ${
            activeTab === 'style'
              ? 'border-[#1E5F8A] text-[#1E5F8A] font-semibold'
              : 'border-transparent text-[#787774] hover:text-[#2F3437]'
          }`}
        >
          <SlidersHorizontal className="w-3 h-3" />
          <span>文章変換</span>
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto px-2.5 py-2.5 space-y-3">
        {activeTab === 'toc' ? (
          <>
            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#787774]">
                  <ListTree className="w-3.5 h-3.5" />
                  構造化目次 (TOC)
                </div>
                <span className="text-[10px] text-[#9B9A97]">
                  {tocItems.length}件
                </span>
              </div>

              {tocItems.length > 0 ? (
                <nav className="space-y-0.5">
                  {tocItems.map((item) => (
                    <div
                      key={item.id}
                      className="group flex items-center gap-0.5 rounded hover:bg-[#EFEFED] transition-colors pr-1"
                    >
                      <button
                        type="button"
                        onClick={() => onJumpToBlock(item.blockId)}
                        className={`flex-1 min-w-0 text-left px-2 py-1 text-xs text-[#37352F] truncate ${
                          item.level === 1
                            ? 'font-semibold'
                            : item.level === 2
                              ? 'pl-3 font-medium'
                              : 'pl-6 text-[#5F5E5B]'
                        }`}
                      >
                        <span className="text-[#9B9A97] mr-1 text-[10px]">
                          {item.level === 1 ? 'H1' : item.level === 2 ? 'H2' : 'H3'}
                        </span>
                        {item.text}
                      </button>
                      <div className="opacity-0 group-hover:opacity-100 flex items-center shrink-0 transition-opacity">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onMoveSection(item.blockId, 'up');
                          }}
                          title="この見出しセクションを前へ移動"
                          className="p-0.5 rounded hover:bg-[#DFDFDC] text-[#787774]"
                        >
                          <ArrowUp className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onMoveSection(item.blockId, 'down');
                          }}
                          title="この見出しセクションを後ろへ移動"
                          className="p-0.5 rounded hover:bg-[#DFDFDC] text-[#787774]"
                        >
                          <ArrowDown className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </nav>
              ) : (
                <div className="text-xs text-[#787774] bg-white/70 border border-dashed border-[#DFDFDC] rounded-md p-2.5 leading-relaxed">
                  本文に見出し（`# `, `## `）があると自動で目次が構築されます。
                </div>
              )}
            </div>

            {/* AI Proposed TOC */}
            {suggestedToc.length > 0 && (
              <div className="bg-white border border-[#E9E9E7] rounded-lg p-2.5 shadow-2xs">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1E5F8A]">
                    <Sparkles className="w-3 h-3" />
                    AI構成・目次案
                  </span>
                </div>
                <ul className="space-y-1 mb-2.5">
                  {suggestedToc.map((t, idx) => (
                    <li
                      key={`${t.title}-${idx}`}
                      className={`text-[11px] text-[#37352F] leading-snug ${
                        t.level === 3 ? 'pl-3 text-[#787774]' : 'font-medium'
                      }`}
                    >
                      • {t.title}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  onClick={onApplySuggestedToc}
                  className="w-full py-1.5 px-2 rounded-md text-[11px] font-medium bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[#1E5F8A] transition-colors"
                >
                  目次を最新構成に再構築
                </button>
              </div>
            )}
          </>
        ) : activeTab === 'context' ? (
          <ContextLibraryPanel
            contexts={refContexts}
            isExtractingPdf={isExtractingPdf}
            onAddTextContext={onAddTextContext}
            onUploadPdfFile={onUploadPdfContext}
            onUpdateContext={onUpdateContext}
            onRemoveContext={onRemoveContext}
          />
        ) : (
          <ProseStylePanel
            editorMode={activeDoc.editorMode}
            writingStyle={activeDoc.writingStyle}
            styleProfile={activeDoc.styleProfile}
            isConvertingProse={isConvertingProse}
            isRestructuring={isRestructuring}
            hasProseBlocks={hasProseBlocks}
            onChangeStyleProfile={onChangeStyleProfile}
            onApplyStyleConversion={onApplyStyleConversion}
            onGenerateProse={onGenerateProse}
            onSwitchToMemo={onSwitchToMemo}
            onSwitchToProseAndGenerate={onSwitchToProseAndGenerate}
          />
        )}
      </div>

      {/* Bottom Stats */}
      <div className="px-3 py-2.5 border-t border-[#E9E9E7] bg-[#F2F2EF]/60 text-[11px] text-[#787774] space-y-1">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1">
            <FileText className="w-3 h-3" />
            文字数 / ブロック
          </span>
          <span className="font-medium text-[#2F3437]">
            {totalChars}字 / {nonEmptyCount}個
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>AI同期済み</span>
          <span className="font-medium text-[#1E5F8A]">
            {syncedCount} / {nonEmptyCount}
          </span>
        </div>
        {activeDoc.analysis && (
          <div className="pt-1">
            <div className="flex items-center justify-between mb-1">
              <span>構成の完成度</span>
              <span className="font-semibold text-[#2F3437]">
                {activeDoc.analysis.completenessScore}%
              </span>
            </div>
            <div className="h-1.5 bg-[#E3E3E0] rounded-full overflow-hidden">
              <div
                className="h-full bg-[#1E5F8A] rounded-full transition-all duration-300"
                style={{ width: `${activeDoc.analysis.completenessScore}%` }}
              />
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
