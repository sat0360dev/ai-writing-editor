import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Columns2,
  Eye,
  EyeOff,
  FileText,
  FileUp,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import type { ContextRole, ReferenceContextItem } from '../types/editor';

interface ContextLibraryPanelProps {
  contexts: ReferenceContextItem[];
  isExtractingPdf: boolean;
  onAddTextContext: (
    item: Omit<ReferenceContextItem, 'id' | 'addedAt'>
  ) => void;
  onUploadPdfFile: (file: File, role: ContextRole) => void;
  onUpdateContext: (
    ctxId: string,
    patch: Partial<
      Pick<ReferenceContextItem, 'role' | 'enabled' | 'content' | 'name' | 'summary'>
    >
  ) => void;
  onRemoveContext: (ctxId: string) => void;
  onOpenInSplitView?: (ctxId: string) => void;
}

const ROLE_OPTIONS: Array<{ value: ContextRole; label: string; badgeClass: string }> = [
  {
    value: 'before',
    label: '前の文脈',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  {
    value: 'reference',
    label: '参考資料',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  {
    value: 'after',
    label: '後の文脈',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
];

export const ContextLibraryPanel: React.FC<ContextLibraryPanelProps> = ({
  contexts,
  isExtractingPdf,
  onAddTextContext,
  onUploadPdfFile,
  onUpdateContext,
  onRemoveContext,
  onOpenInSplitView,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [defaultRole, setDefaultRole] = useState<ContextRole>('before');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualContent, setManualContent] = useState('');

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.pdf')) {
        onUploadPdfFile(file, defaultRole);
      } else if (
        lower.endsWith('.md') ||
        lower.endsWith('.markdown') ||
        lower.endsWith('.txt')
      ) {
        const text = await file.text();
        onAddTextContext({
          name: file.name,
          fileType: lower.endsWith('.txt') ? 'text' : 'md',
          role: defaultRole,
          content: text,
          sizeBytes: file.size,
          enabled: true,
        });
      }
    }
  };

  const handleAddManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualContent.trim()) return;
    onAddTextContext({
      name: manualName.trim() || 'メモ補足資料.md',
      fileType: 'md',
      role: defaultRole,
      content: manualContent.trim(),
      sizeBytes: manualContent.trim().length,
      enabled: true,
    });
    setManualName('');
    setManualContent('');
    setShowManualForm(false);
  };

  return (
    <div className="space-y-2.5 text-xs">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".md,.markdown,.txt,.pdf,application/pdf"
        className="hidden"
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="rounded-lg border border-[#DCEAF5] bg-[#F5F9FC] p-2.5 space-y-2">
        <div className="text-[11px] font-semibold text-[#154363]">
          前後の文脈・参考資料 (.md / .pdf)
        </div>
        <p className="text-[10.5px] text-[#5F5E5B] leading-relaxed">
          前の章・後の章のMarkdownやPDFを読み込ませると、自動整形・分析・アドバイス時に文脈を踏まえて判断します。
        </p>

        <div className="flex items-center gap-1.5">
          <label className="text-[10px] text-[#5F5E5B] shrink-0">種別:</label>
          <select
            aria-label="追加する資料の役割"
            value={defaultRole}
            onChange={(e) => setDefaultRole(e.target.value as ContextRole)}
            className="flex-1 rounded border border-[#BDD5E8] bg-white px-1.5 py-1 text-[11px] text-[#2F3437]"
          >
            {ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            void handleFiles(e.dataTransfer?.files ?? null);
          }}
          className={`rounded-md border border-dashed p-2.5 text-center transition-colors ${
            isDragging
              ? 'border-[#1E5F8A] bg-[#EDF4F9]'
              : 'border-[#BDD5E8] bg-white hover:bg-[#FAFBFD]'
          }`}
        >
          {isExtractingPdf ? (
            <div className="inline-flex items-center gap-1.5 text-[11px] text-[#1E5F8A] py-1">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              PDFを読み取り・構造化中…
            </div>
          ) : (
            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2 rounded bg-[#1E5F8A] hover:bg-[#164A6D] text-white text-[11px] font-medium transition-colors"
              >
                <FileUp className="w-3.5 h-3.5" />
                MD / PDF を読み込む
              </button>
              <div className="text-[10px] text-[#787774]">
                ここにファイルをドロップしても追加できます
              </div>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setShowManualForm((v) => !v)}
          className="w-full inline-flex items-center justify-center gap-1 py-1 px-2 rounded border border-[#E9E9E7] bg-white hover:bg-[#F7F7F5] text-[10.5px] text-[#5F5E5B]"
        >
          <Plus className="w-3 h-3" />
          テキストで前後文脈を貼り付け
        </button>

        {showManualForm && (
          <form onSubmit={handleAddManual} className="space-y-1.5 pt-1">
            <input
              type="text"
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder="資料名（例: 第1章まとめ.md）"
              className="w-full rounded border border-[#E9E9E7] bg-white px-2 py-1 text-[11px] text-[#2F3437]"
            />
            <textarea
              rows={4}
              value={manualContent}
              onChange={(e) => setManualContent(e.target.value)}
              placeholder="前後の文脈や前提メモを貼り付け…"
              className="w-full rounded border border-[#E9E9E7] bg-white px-2 py-1.5 text-[11px] text-[#2F3437] resize-y"
            />
            <div className="flex justify-end gap-1">
              <button
                type="button"
                onClick={() => setShowManualForm(false)}
                className="px-2 py-1 rounded text-[10px] text-[#787774] hover:bg-[#EFEFED]"
              >
                キャンセル
              </button>
              <button
                type="submit"
                className="px-2.5 py-1 rounded bg-[#1E5F8A] text-white text-[10px] font-medium"
              >
                追加
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Attached Context List */}
      {contexts.length === 0 ? (
        <div className="rounded-lg border border-dashed border-[#DFDFDC] bg-white p-3 text-[11px] text-[#787774] leading-relaxed">
          まだ参照資料はありません。最大8件までドキュメントに紐付けできます。
        </div>
      ) : (
        <div className="space-y-2">
          {contexts.map((ctx) => {
            const isExpanded = expandedId === ctx.id;
            const roleMeta =
              ROLE_OPTIONS.find((r) => r.value === ctx.role) ?? ROLE_OPTIONS[1];
            return (
              <div
                key={ctx.id}
                className={`rounded-lg border bg-white p-2 space-y-1.5 transition-opacity ${
                  ctx.enabled
                    ? 'border-[#E9E9E7]'
                    : 'border-[#EFEFED] opacity-60'
                }`}
              >
                <div className="flex items-start justify-between gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedId((curr) => (curr === ctx.id ? null : ctx.id))
                    }
                    className="flex items-center gap-1 min-w-0 text-left flex-1"
                  >
                    {isExpanded ? (
                      <ChevronDown className="w-3 h-3 text-[#787774] shrink-0" />
                    ) : (
                      <ChevronRight className="w-3 h-3 text-[#787774] shrink-0" />
                    )}
                    <FileText className="w-3 h-3 text-[#1E5F8A] shrink-0" />
                    <span className="text-[11px] font-medium text-[#2F3437] truncate">
                      {ctx.name}
                    </span>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    {onOpenInSplitView && (
                      <button
                        type="button"
                        onClick={() => onOpenInSplitView(ctx.id)}
                        title="スプリットビューで横に並べて表示"
                        className="p-1 rounded hover:bg-[#EDF4F9] text-[#5F5E5B] hover:text-[#1E5F8A]"
                      >
                        <Columns2 className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateContext(ctx.id, { enabled: !ctx.enabled })
                      }
                      title={
                        ctx.enabled
                          ? 'AI参照をオフにする'
                          : 'AI参照をオンにする'
                      }
                      className="p-1 rounded hover:bg-[#F7F7F5] text-[#5F5E5B]"
                    >
                      {ctx.enabled ? (
                        <Eye className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <EyeOff className="w-3 h-3 text-[#9B9A97]" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveContext(ctx.id)}
                      title="資料を削除"
                      className="p-1 rounded hover:bg-rose-50 text-[#9B9A97] hover:text-rose-600"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1.5">
                  <select
                    aria-label="資料の役割を変更"
                    value={ctx.role}
                    onChange={(e) =>
                      onUpdateContext(ctx.id, {
                        role: e.target.value as ContextRole,
                      })
                    }
                    className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${roleMeta.badgeClass}`}
                  >
                    {ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <span className="text-[10px] text-[#9B9A97] tabular-nums">
                    {ctx.fileType.toUpperCase()} ・ {ctx.content.length.toLocaleString()}字
                  </span>
                </div>

                {ctx.summary && (
                  <p className="text-[10px] text-[#5F5E5B] leading-snug line-clamp-2">
                    {ctx.summary}
                  </p>
                )}

                {isExpanded && (
                  <textarea
                    rows={6}
                    value={ctx.content}
                    onChange={(e) =>
                      onUpdateContext(ctx.id, { content: e.target.value })
                    }
                    className="w-full rounded border border-[#E9E9E7] bg-[#FBFBFA] p-1.5 text-[10.5px] text-[#2F3437] leading-relaxed resize-y"
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
