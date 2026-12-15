import React, { useMemo, useState } from 'react';
import { marked } from 'marked';
import {
  AlignLeft,
  Bot,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  FileOutput,
  FileSpreadsheet,
  Loader2,
  Sparkles,
  User,
  Users,
  X,
} from 'lucide-react';
import { getActiveDocBlocks } from '../hooks/useDocuments';
import { convertMarkdownApi } from '../services/aiClient';
import type { DocumentData, EditorMode, EditorSettings } from '../types/editor';
import {
  blocksToPlainText,
  blocksToRichHtml,
  buildAiContextExport,
  buildDocxBlob,
  buildSelfExportMarkdown,
  buildSelfExportPlainText,
  markdownToPlainText,
  markdownToRichHtml,
  type ExportAudience,
} from '../utils/exportFormats';
import {
  blocksToMarkdown,
  normalizeMarkdownSpacing,
} from '../utils/markdown';
import {
  ENDING_STYLE_OPTIONS,
  PUNCTUATION_OPTIONS,
} from '../utils/styleProfile';

interface MarkdownModalProps {
  doc: DocumentData;
  settings: EditorSettings;
  onClose: () => void;
}

const AUDIENCE_TABS: Array<{
  id: ExportAudience;
  label: string;
  desc: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'self',
    label: '自分用',
    desc: '振り返り・研究ログ向けのコンパクトな出力',
    icon: <User className="w-3.5 h-3.5" />,
  },
  {
    id: 'ai',
    label: 'AIが読む用',
    desc: '他のAIへ渡しやすい構造化コンテキスト＋不足論点',
    icon: <Bot className="w-3.5 h-3.5" />,
  },
  {
    id: 'others',
    label: '他の人が読む用',
    desc: '提出・共有向けの整形・Word・Google Docs出力',
    icon: <Users className="w-3.5 h-3.5" />,
  },
];

export const MarkdownModal: React.FC<MarkdownModalProps> = ({
  doc,
  settings,
  onClose,
}) => {
  const [audience, setAudience] = useState<ExportAudience>('others');
  const [outputFormat, setOutputFormat] = useState<'markdown' | 'text'>(
    'markdown'
  );
  const [viewMode, setViewMode] = useState<'preview' | 'source'>('preview');
  const [includeToc, setIncludeToc] = useState(true);
  const [includeAnalysisForAi, setIncludeAnalysisForAi] = useState(true);
  const [polishTargetMode, setPolishTargetMode] = useState<EditorMode>('prose');
  const [aiPolishedMd, setAiPolishedMd] = useState<string | null>(null);
  const [isConverting, setIsConverting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copiedDocs, setCopiedDocs] = useState(false);

  const activeBlocks = useMemo(() => getActiveDocBlocks(doc), [doc]);

  // Audience-specific rendered contents
  const othersMarkdown = useMemo(
    () =>
      normalizeMarkdownSpacing(
        aiPolishedMd ?? blocksToMarkdown(doc.title, activeBlocks, includeToc)
      ),
    [activeBlocks, aiPolishedMd, doc.title, includeToc]
  );

  const othersPlainText = useMemo(
    () =>
      aiPolishedMd
        ? markdownToPlainText(aiPolishedMd)
        : blocksToPlainText(doc.title, activeBlocks, includeToc),
    [activeBlocks, aiPolishedMd, doc.title, includeToc]
  );

  const selfMarkdown = useMemo(
    () => buildSelfExportMarkdown(doc, activeBlocks, false),
    [activeBlocks, doc]
  );

  const selfPlainText = useMemo(
    () => buildSelfExportPlainText(doc, activeBlocks, false),
    [activeBlocks, doc]
  );

  const aiContextText = useMemo(
    () =>
      buildAiContextExport(doc, activeBlocks, {
        includeAnalysis: includeAnalysisForAi,
      }),
    [activeBlocks, doc, includeAnalysisForAi]
  );

  const activeContent = useMemo(() => {
    if (audience === 'ai') return aiContextText;
    if (audience === 'self') {
      return outputFormat === 'markdown' ? selfMarkdown : selfPlainText;
    }
    return outputFormat === 'markdown' ? othersMarkdown : othersPlainText;
  }, [
    aiContextText,
    audience,
    othersMarkdown,
    othersPlainText,
    outputFormat,
    selfMarkdown,
    selfPlainText,
  ]);

  const renderedHtml = useMemo(() => {
    const mdSource = audience === 'self' ? selfMarkdown : othersMarkdown;
    return marked.parse(mdSource, { async: false }) as string;
  }, [audience, othersMarkdown, selfMarkdown]);

  const safeFileBase = useMemo(
    () => (doc.title || 'document').replace(/[\\/:*?"<>|]/g, '_'),
    [doc.title]
  );

  const endingLabel =
    ENDING_STYLE_OPTIONS.find((o) => o.value === doc.styleProfile.endingStyle)
      ?.label ?? '指定なし';
  const punctLabel =
    PUNCTUATION_OPTIONS.find((o) => o.value === doc.styleProfile.punctuation)
      ?.label ?? '指定なし';

  const handleAiConvert = async (targetMode: EditorMode = polishTargetMode) => {
    setIsConverting(true);
    setError(null);
    try {
      const committed = activeBlocks
        .filter((b) => b.content.trim().length > 0 || b.type === 'divider')
        .map((b) => ({
          id: b.id,
          type: b.type,
          content: b.content,
          checked: b.checked,
          indent: b.indent,
        }));
      const res = await convertMarkdownApi(
        {
          documentTitle: doc.title,
          writingStyle: doc.writingStyle,
          editorMode: targetMode,
          toneLevel: doc.toneLevel,
          styleProfile: doc.styleProfile,
          blocks: committed,
          includeToc,
        },
        settings
      );
      setAiPolishedMd(normalizeMarkdownSpacing(res.markdown));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : '出力用ドキュメントの生成に失敗しました。'
      );
    } finally {
      setIsConverting(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadPrimary = () => {
    const isMd = audience === 'ai' || outputFormat === 'markdown';
    const ext = isMd ? 'md' : 'txt';
    const suffix =
      audience === 'self' ? '_memo' : audience === 'ai' ? '_ai_context' : '';
    const mime = isMd
      ? 'text/markdown;charset=utf-8'
      : 'text/plain;charset=utf-8';
    const blob = new Blob([activeContent], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeFileBase}${suffix}.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadDocx = () => {
    const blob = buildDocxBlob(doc.title, activeBlocks, includeToc);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${safeFileBase}.docx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyForGoogleDocs = async () => {
    const html = aiPolishedMd
      ? markdownToRichHtml(aiPolishedMd)
      : blocksToRichHtml(doc.title, activeBlocks, includeToc);
    try {
      if (
        typeof ClipboardItem !== 'undefined' &&
        navigator.clipboard?.write
      ) {
        const item = new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([othersPlainText], { type: 'text/plain' }),
        });
        await navigator.clipboard.write([item]);
      } else {
        await navigator.clipboard.writeText(othersPlainText);
      }
      setCopiedDocs(true);
      window.setTimeout(() => setCopiedDocs(false), 2200);
    } catch {
      try {
        await navigator.clipboard.writeText(othersPlainText);
        setCopiedDocs(true);
        window.setTimeout(() => setCopiedDocs(false), 2200);
      } catch {
        // ignore
      }
    }
  };

  return (
    <div
      data-ignore-global-undo="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-[1px] p-4"
    >
      <div className="w-full max-w-4xl max-h-[88vh] bg-white rounded-xl border border-[#E9E9E7] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3 border-b border-[#E9E9E7] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileOutput className="w-4 h-4 text-[#1E5F8A]" />
            <h2 className="text-sm font-bold text-[#2F3437]">出力・エクスポート</h2>
            {audience === 'others' && aiPolishedMd && (
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#EDF4F9] text-[#1E5F8A]">
                AI清書版
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-md text-[#787774] hover:bg-[#F7F7F5]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Audience Selector Tabs */}
        <div className="px-5 py-2.5 border-b border-[#E9E9E7] bg-[#FBFBFA] grid grid-cols-3 gap-2">
          {AUDIENCE_TABS.map((tab) => {
            const active = audience === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-pressed={active}
                onClick={() => setAudience(tab.id)}
                className={`text-left rounded-lg border px-3 py-2 transition-all ${
                  active
                    ? 'bg-[#EDF4F9] border-[#BDD5E8] text-[#154363] shadow-2xs'
                    : 'bg-white border-[#E9E9E7] text-[#5F5E5B] hover:bg-[#F3F3F1]'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold">
                  {tab.icon}
                  <span>{tab.label}</span>
                </div>
                <div className="text-[10px] opacity-80 mt-0.5 truncate">
                  {tab.desc}
                </div>
              </button>
            );
          })}
        </div>

        {/* Sub-toolbar */}
        <div className="px-5 py-2 border-b border-[#E9E9E7] bg-white flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            {audience !== 'ai' ? (
              <>
                <div className="inline-flex rounded-md border border-[#E9E9E7] bg-[#F7F7F5] p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setOutputFormat('markdown')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded transition-colors ${
                      outputFormat === 'markdown'
                        ? 'bg-white font-semibold text-[#2F3437] shadow-2xs'
                        : 'text-[#787774] hover:text-[#2F3437]'
                    }`}
                  >
                    <FileCode2 className="w-3.5 h-3.5" />
                    Markdown
                  </button>
                  <button
                    type="button"
                    onClick={() => setOutputFormat('text')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded transition-colors ${
                      outputFormat === 'text'
                        ? 'bg-white font-semibold text-[#2F3437] shadow-2xs'
                        : 'text-[#787774] hover:text-[#2F3437]'
                    }`}
                  >
                    <AlignLeft className="w-3.5 h-3.5" />
                    テキスト
                  </button>
                </div>

                {outputFormat === 'markdown' && (
                  <div className="inline-flex rounded-md border border-[#E9E9E7] bg-[#F7F7F5] p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setViewMode('preview')}
                      className={`px-2.5 py-1 rounded ${
                        viewMode === 'preview'
                          ? 'bg-white font-semibold text-[#2F3437] shadow-2xs'
                          : 'text-[#787774]'
                      }`}
                    >
                      プレビュー
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('source')}
                      className={`px-2.5 py-1 rounded ${
                        viewMode === 'source'
                          ? 'bg-white font-semibold text-[#2F3437] shadow-2xs'
                          : 'text-[#787774]'
                      }`}
                    >
                      ソース
                    </button>
                  </div>
                )}

                {audience === 'others' && (
                  <label className="inline-flex items-center gap-1.5 text-xs text-[#5F5E5B] cursor-pointer ml-1">
                    <input
                      type="checkbox"
                      checked={includeToc}
                      onChange={(e) => {
                        setIncludeToc(e.target.checked);
                        setAiPolishedMd(null);
                      }}
                      className="rounded border-[#C7C7C2] text-[#1E5F8A] focus:ring-[#1E5F8A]"
                    />
                    目次を含める
                  </label>
                )}
              </>
            ) : (
              <div className="flex items-center gap-3 text-xs text-[#5F5E5B]">
                <span className="font-medium text-[#2F3437]">
                  LLM向け構造化コンテキスト
                </span>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeAnalysisForAi}
                    onChange={(e) => setIncludeAnalysisForAi(e.target.checked)}
                    className="rounded border-[#C7C7C2] text-[#1E5F8A] focus:ring-[#1E5F8A]"
                  />
                  不足論点・分析要約を含める
                </label>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {audience === 'others' && (
              <>
                <span
                  title="現在の書体・文体設定がAI清書に適用されます"
                  className="hidden lg:inline-flex items-center px-2 py-0.5 rounded-full bg-[#F7F7F5] border border-[#E9E9E7] text-[10px] text-[#5F5E5B]"
                >
                  {endingLabel} / {punctLabel}
                </span>
                <div className="inline-flex rounded-md border border-[#E9E9E7] bg-[#F7F7F5] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setPolishTargetMode('prose')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      polishTargetMode === 'prose'
                        ? 'bg-white font-semibold text-[#2F3437] shadow-2xs'
                        : 'text-[#787774] hover:text-[#2F3437]'
                    }`}
                  >
                    自然な文章
                  </button>
                  <button
                    type="button"
                    onClick={() => setPolishTargetMode('memo')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      polishTargetMode === 'memo'
                        ? 'bg-white font-semibold text-[#2F3437] shadow-2xs'
                        : 'text-[#787774] hover:text-[#2F3437]'
                    }`}
                  >
                    箇条書き
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => handleAiConvert(polishTargetMode)}
                  disabled={isConverting}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-[#1E5F8A] hover:bg-[#164A6D] disabled:opacity-50 text-white transition-colors"
                >
                  {isConverting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  AI清書
                </button>
                {aiPolishedMd && (
                  <button
                    type="button"
                    onClick={() => setAiPolishedMd(null)}
                    className="text-xs text-[#787774] hover:text-[#2F3437]"
                  >
                    元に戻す
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E9E9E7] bg-white hover:bg-[#F7F7F5] text-xs font-medium text-[#2F3437]"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  コピー済
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#787774]" />
                  コピー
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownloadPrimary}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E9E9E7] bg-white hover:bg-[#F7F7F5] text-xs font-medium text-[#2F3437]"
            >
              <Download className="w-3.5 h-3.5 text-[#787774]" />
              {audience === 'ai' || outputFormat === 'markdown'
                ? '.md 保存'
                : '.txt 保存'}
            </button>
          </div>
        </div>

        {error && (
          <div className="mx-5 mt-3 rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {audience !== 'ai' &&
          outputFormat === 'markdown' &&
          viewMode === 'preview' ? (
            <div
              className="markdown-preview max-w-2xl mx-auto text-[15px]"
              dangerouslySetInnerHTML={{ __html: renderedHtml }}
            />
          ) : (
            <pre className="w-full rounded-lg border border-[#E9E9E7] bg-[#F7F6F3] p-4 text-xs font-mono text-[#2F3437] whitespace-pre-wrap leading-relaxed">
              {activeContent}
            </pre>
          )}
        </div>

        {/* Footer Bar (External exports highlighted for Others, always accessible) */}
        <div className="px-5 py-2.5 border-t border-[#E9E9E7] bg-[#FBFBFA] flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[11px] text-[#787774]">
            {audience === 'self'
              ? '自分用アーカイブ：日付・用途付きの軽量メモ形式で出力します。'
              : audience === 'ai'
                ? 'AI用プロンプト出力：そのままChatGPT / Claude / Geminiへ貼り付けて相談できます。'
                : '他者向け共有・提出エクスポート：'}
          </span>

          {audience === 'others' && (
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleDownloadDocx}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#E9E9E7] bg-white hover:bg-[#F7F7F5] font-medium text-[#2F3437]"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600" />
                Word (.docx) 保存
              </button>

              <button
                type="button"
                onClick={handleCopyForGoogleDocs}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#BDD5E8] bg-[#EDF4F9] hover:bg-[#DCEAF5] font-medium text-[#1E5F8A]"
              >
                {copiedDocs ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    コピー済（Docsに貼付可）
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Googleドキュメント用にコピー
                  </>
                )}
              </button>

              <a
                href="https://docs.new"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#E9E9E7] bg-white hover:bg-[#F7F7F5] font-medium text-[#5F5E5B]"
              >
                Google Docsを開く
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
