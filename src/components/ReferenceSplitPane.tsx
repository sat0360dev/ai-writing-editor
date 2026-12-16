import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  Columns2,
  FileText,
  FileUp,
  Loader2,
  Quote,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { ReferenceContextItem } from '../types/editor';

interface ReferenceSplitPaneProps {
  contexts: ReferenceContextItem[];
  selectedContextId: string | null;
  pdfBlobUrls: Record<string, string>;
  widthPercent: number;
  isExtractingPdf: boolean;
  onSelectContext: (ctxId: string) => void;
  onChangeWidthPercent: (pct: number) => void;
  onOpenLocalPdfForViewOnly: (file: File) => void;
  onReattachPdfBlob: (ctxId: string, file: File) => void;
  onExtractPdfWithAi: (ctxId: string) => void;
  onAddTextContextFile: (file: File) => void;
  onQuoteToEditor: (markdownSnippet: string) => void;
  onClose: () => void;
}

const ROLE_BADGE_LABELS: Record<ReferenceContextItem['role'], string> = {
  before: '前文脈',
  reference: '参考資料',
  after: '後文脈',
};

function highlightSearchText(text: string, query: string): React.ReactNode {
  const q = query.trim();
  if (!q) return text;
  const lowerText = text.toLowerCase();
  const lowerQ = q.toLowerCase();
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let matchIdx = lowerText.indexOf(lowerQ, cursor);
  let keyCounter = 0;
  while (matchIdx !== -1) {
    if (matchIdx > cursor) {
      nodes.push(text.slice(cursor, matchIdx));
    }
    nodes.push(
      <mark
        key={`m-${keyCounter++}`}
        className="bg-amber-200/80 text-[#2F3437] rounded px-0.5"
      >
        {text.slice(matchIdx, matchIdx + q.length)}
      </mark>
    );
    cursor = matchIdx + q.length;
    matchIdx = lowerText.indexOf(lowerQ, cursor);
  }
  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }
  return nodes;
}

export const ReferenceSplitPane: React.FC<ReferenceSplitPaneProps> = ({
  contexts,
  selectedContextId,
  pdfBlobUrls,
  widthPercent,
  isExtractingPdf,
  onSelectContext,
  onChangeWidthPercent,
  onOpenLocalPdfForViewOnly,
  onReattachPdfBlob,
  onExtractPdfWithAi,
  onAddTextContextFile,
  onQuoteToEditor,
  onClose,
}) => {
  const openFileInputRef = useRef<HTMLInputElement | null>(null);
  const reattachInputRef = useRef<HTMLInputElement | null>(null);
  const [viewMode, setViewMode] = useState<'pdf' | 'text'>('pdf');
  const [searchQuery, setSearchQuery] = useState('');
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const selected = useMemo(
    () =>
      contexts.find((c) => c.id === selectedContextId) ?? contexts[0] ?? null,
    [contexts, selectedContextId]
  );

  const blobUrl = selected ? pdfBlobUrls[selected.id] : undefined;
  const isPdf = selected?.fileType === 'pdf';
  const effectiveViewMode: 'pdf' | 'text' =
    isPdf && viewMode === 'pdf' ? 'pdf' : 'text';

  useEffect(() => {
    if (selected?.fileType === 'pdf') {
      setViewMode('pdf');
    } else if (selected) {
      setViewMode('text');
    }
  }, [selected?.id, selected?.fileType]);

  const lines = useMemo(() => {
    if (!selected) return [];
    return selected.content.split(/\r?\n/);
  }, [selected]);

  const matchCount = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || !selected) return 0;
    let count = 0;
    const text = selected.content.toLowerCase();
    let idx = text.indexOf(q);
    while (idx !== -1) {
      count += 1;
      idx = text.indexOf(q, idx + q.length);
    }
    return count;
  }, [searchQuery, selected]);

  const handleFilesDrop = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    if (/\.pdf$/i.test(file.name)) {
      onOpenLocalPdfForViewOnly(file);
    } else if (/\.(md|markdown|txt)$/i.test(file.name)) {
      onAddTextContextFile(file);
    }
  };

  const handleQuoteSelection = () => {
    if (!selected) return;
    const picked =
      typeof window !== 'undefined'
        ? window.getSelection()?.toString().trim() ?? ''
        : '';
    if (picked) {
      const quoted = picked
        .split(/\r?\n/)
        .map((line) => `> ${line}`)
        .join('\n');
      onQuoteToEditor(`${quoted}\n> — *${selected.name}*`);
    } else {
      onQuoteToEditor(`> [!NOTE] 参考資料「${selected.name}」より\n> `);
    }
  };

  const handleStartResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const paneEl = e.currentTarget.parentElement;
    const containerEl = paneEl?.parentElement;
    if (!containerEl) return;

    const onMove = (moveEvt: PointerEvent) => {
      const rect = containerEl.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = Math.round(((moveEvt.clientX - rect.left) / rect.width) * 100);
      onChangeWidthPercent(Math.max(28, Math.min(62, pct)));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <section
      aria-label="参考資料スプリットビュー"
      style={{ '--split-w': `${widthPercent}%` } as React.CSSProperties}
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          setIsDraggingFile(true);
        }
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        handleFilesDrop(e.dataTransfer?.files ?? null);
      }}
      className={`fixed inset-0 z-40 w-full md:static md:inset-auto md:z-auto md:w-[var(--split-w)] md:min-w-[280px] md:max-w-[65%] shrink-0 border-r border-[#E9E9E7] bg-[#FAFBFD] flex flex-col h-full ${
        isDraggingFile ? 'ring-2 ring-inset ring-[#1E5F8A]' : ''
      }`}
    >
      <input
        ref={openFileInputRef}
        type="file"
        accept=".pdf,.md,.markdown,.txt,application/pdf"
        className="hidden"
        onChange={(e) => {
          handleFilesDrop(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={reattachInputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && selected) {
            onReattachPdfBlob(selected.id, file);
          }
          e.target.value = '';
        }}
      />

      {/* Top Toolbar */}
      <div className="px-2.5 py-2 border-b border-[#E9E9E7] bg-white flex flex-wrap items-center justify-between gap-1.5 shrink-0">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <Columns2 className="w-3.5 h-3.5 text-[#1E5F8A] shrink-0" />
          <select
            aria-label="表示する参考資料を選択"
            value={selected?.id ?? ''}
            onChange={(e) => onSelectContext(e.target.value)}
            disabled={contexts.length === 0}
            className="min-w-0 flex-1 rounded border border-[#E9E9E7] bg-white px-2 py-1 text-xs text-[#2F3437] truncate"
          >
            {contexts.length === 0 ? (
              <option value="">参考資料なし（PDF / MDを開く）</option>
            ) : (
              contexts.map((c) => (
                <option key={c.id} value={c.id}>
                  [{ROLE_BADGE_LABELS[c.role]}] {c.name}
                </option>
              ))
            )}
          </select>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => openFileInputRef.current?.click()}
            title="論文PDF・講義スライド・Markdownを開いて並べて表示（API消費ゼロ）"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#BDD5E8] bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[#1E5F8A] text-[11px] font-medium"
          >
            <FileUp className="w-3 h-3" />
            資料を開く
          </button>

          {isPdf && (
            <div className="inline-flex rounded border border-[#E9E9E7] bg-[#F7F7F5] p-0.5 text-[10.5px]">
              <button
                type="button"
                onClick={() => setViewMode('pdf')}
                className={`px-1.5 py-0.5 rounded ${
                  effectiveViewMode === 'pdf'
                    ? 'bg-white text-[#1E5F8A] font-semibold shadow-2xs'
                    : 'text-[#5F5E5B]'
                }`}
              >
                PDF原本
              </button>
              <button
                type="button"
                onClick={() => setViewMode('text')}
                className={`px-1.5 py-0.5 rounded ${
                  effectiveViewMode === 'text'
                    ? 'bg-white text-[#1E5F8A] font-semibold shadow-2xs'
                    : 'text-[#5F5E5B]'
                }`}
              >
                テキスト
              </button>
            </div>
          )}

          {isPdf && selected && blobUrl && (
            <button
              type="button"
              disabled={isExtractingPdf}
              onClick={() => onExtractPdfWithAi(selected.id)}
              title="このPDFをGeminiで構造化テキスト抽出し、AIの文脈参照に使います（1 API消費）"
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E9E9E7] bg-white hover:bg-[#F7F7F5] disabled:opacity-50 text-[#2F3437] text-[10.5px] font-medium"
            >
              {isExtractingPdf ? (
                <Loader2 className="w-3 h-3 animate-spin text-[#1E5F8A]" />
              ) : (
                <Sparkles className="w-3 h-3 text-[#1E5F8A]" />
              )}
              AI文脈抽出
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="スプリットビューを閉じる"
            title="資料ビューを閉じる"
            className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded hover:bg-[#EFEFED] text-[#5F5E5B] text-[11px]"
          >
            <ChevronLeft className="w-4 h-4" />
            <span className="md:hidden">戻る</span>
          </button>
        </div>
      </div>

      {/* Search & Quick Quote Bar */}
      {selected && (
        <div className="px-2.5 py-1.5 border-b border-[#E9E9E7] bg-[#F7F7F5] flex flex-wrap items-center justify-between gap-2 shrink-0 text-[11px]">
          {effectiveViewMode === 'text' ? (
            <div className="flex items-center gap-1.5 flex-1 min-w-[140px]">
              <div className="relative flex-1">
                <Search className="w-3 h-3 text-[#9B9A97] absolute left-2 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="資料内を検索…"
                  className="w-full pl-6 pr-2 py-1 rounded border border-[#E9E9E7] bg-white text-[11px] text-[#2F3437] focus:outline-none focus:ring-1 focus:ring-[#1E5F8A]"
                />
              </div>
              {searchQuery.trim() && (
                <span className="text-[10px] text-[#5F5E5B] tabular-nums shrink-0">
                  {matchCount}件
                </span>
              )}
            </div>
          ) : (
            <span className="text-[10.5px] text-[#5F5E5B] truncate">
              PDF表示中（API消費ゼロ）
            </span>
          )}

          <button
            type="button"
            onClick={handleQuoteSelection}
            title="選択中のテキスト（未選択なら引用テンプレート）を右のエディタへ挿入"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E9E9E7] bg-white hover:bg-[#EDF4F9] hover:border-[#BDD5E8] text-[#1E5F8A] text-[10.5px] font-medium shrink-0"
          >
            <Quote className="w-3 h-3" />
            選択テキストをメモへ引用
          </button>
        </div>
      )}

      {/* Drag & Drop Banner */}
      {isDraggingFile && (
        <div className="m-2 rounded-lg border border-[#1E5F8A] bg-[#EDF4F9] px-3 py-2 text-xs text-[#154363] flex items-center justify-center gap-1.5 shrink-0">
          <Upload className="w-3.5 h-3.5" />
          ここにPDF / MDファイルをドロップして並べて閲覧（API消費なし）
        </div>
      )}

      {/* Body Viewer */}
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
        {!selected ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
            <FileText className="w-8 h-8 text-[#9B9A97]" />
            <div className="space-y-1 max-w-xs">
              <p className="text-xs font-semibold text-[#2F3437]">
                論文PDFや講義スライドを並べて閲覧できます
              </p>
              <p className="text-[11px] text-[#5F5E5B] leading-relaxed">
                「資料を開く」またはファイルをここにドラッグ＆ドロップすると、Gemini API上限を消費せずに即座に横へ並べて参照・メモできます。
              </p>
            </div>
            <button
              type="button"
              onClick={() => openFileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#1E5F8A] hover:bg-[#164A6D] text-white text-xs font-medium"
            >
              <FileUp className="w-3.5 h-3.5" />
              PDF / Markdownを開く（API消費ゼロ）
            </button>
          </div>
        ) : effectiveViewMode === 'pdf' ? (
          blobUrl ? (
            <iframe
              src={blobUrl}
              title={selected.name}
              className="w-full h-full border-0 bg-white"
            />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
              <FileText className="w-7 h-7 text-[#9B9A97]" />
              <div className="space-y-1 max-w-xs">
                <p className="text-xs font-semibold text-[#2F3437]">
                  「{selected.name}」のPDF原本ファイルが再読み込みで未接続です
                </p>
                <p className="text-[11px] text-[#5F5E5B] leading-relaxed">
                  セキュリティ仕様上、ブラウザ再読み込み後はPDFファイルをもう一度選ぶと原本ビューアを再表示できます（API消費ゼロ）。抽出済みテキストはすぐに閲覧できます。
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => reattachInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#1E5F8A] hover:bg-[#164A6D] text-white text-[11px] font-medium"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  ローカルPDFを再表示（API消費0）
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('text')}
                  className="px-2.5 py-1.5 rounded-md border border-[#E9E9E7] bg-white hover:bg-[#F7F7F5] text-[#2F3437] text-[11px] font-medium"
                >
                  抽出済みテキストを表示
                </button>
              </div>
            </div>
          )
        ) : (
          <div className="flex-1 overflow-y-auto p-4 space-y-1.5 text-xs leading-relaxed text-[#2F3437] select-text">
            {lines.map((line, i) => {
              const trimmed = line.trim();
              if (!trimmed) {
                return <div key={`ln-${i}`} className="h-2" />;
              }
              const isHeading = /^#{1,3}\s/.test(trimmed);
              return (
                <div
                  key={`ln-${i}`}
                  className={`group flex items-start justify-between gap-2 rounded px-1.5 py-0.5 hover:bg-white ${
                    isHeading ? 'font-semibold text-[#154363] pt-1.5' : ''
                  }`}
                >
                  <span className="flex-1 whitespace-pre-wrap break-words">
                    {highlightSearchText(line, searchQuery)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onQuoteToEditor(
                        `> ${trimmed.replace(/^#{1,3}\s+/, '')}\n> — *${selected.name}*`
                      )
                    }
                    title="この行をメモへ引用挿入"
                    className="opacity-0 group-hover:opacity-100 shrink-0 px-1.5 py-0.5 rounded bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[#1E5F8A] text-[10px] font-medium transition-opacity"
                  >
                    引用
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Right-Edge Resize Handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        title="ドラッグして幅を調整"
        onPointerDown={handleStartResize}
        className="absolute top-0 right-0 w-1.5 h-full cursor-col-resize hover:bg-[#1E5F8A]/30 active:bg-[#1E5F8A]/50 transition-colors z-10"
      />
    </section>
  );
};
