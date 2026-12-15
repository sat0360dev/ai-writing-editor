import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  ExternalLink,
  History,
  Lightbulb,
  ListTree,
  Loader2,
  MapPin,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { getActiveDocBlocks } from '../hooks/useDocuments';
import type { DocumentData, MissingElement } from '../types/editor';
import {
  getBlockSubtreeRange,
  suggestExampleInsertionTarget,
} from '../utils/markdown';

export type RightPanelTab = 'reasons' | 'missing' | 'examples' | 'structure';

interface RightPanelProps {
  doc: DocumentData;
  activeTab: RightPanelTab;
  onChangeTab: (tab: RightPanelTab) => void;
  isAnalyzing: boolean;
  isResearching: boolean;
  isRestructuring: boolean;
  onAnalyzeNow: () => void;
  onRestructureNow: () => void;
  onUndoRestructure: () => void;
  onOpenBrainstorm: () => void;
  onResearchCustom: (query: string) => void;
  onInsertSnippet: (snippet: string, afterBlockId?: string) => void;
  onJumpToBlock: (blockId: string) => void;
  onRevertBlock: (blockId: string) => void;
  onApplyToc: () => void;
  onDismissMissing: (missingId: string) => void;
  onDismissExample: (exampleId: string) => void;
  onPreviewInsertionTarget: (
    target: { afterBlockId: string | null; label: string } | null
  ) => void;
}

const CATEGORY_LABELS: Record<
  MissingElement['category'],
  { label: string; badgeClass: string }
> = {
  evidence: {
    label: '根拠・数値',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  context: {
    label: '前提・背景',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  example: {
    label: '具体例',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  counterargument: {
    label: 'リスク・反論',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  conclusion: {
    label: 'まとめ・結論',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
  },
  structure: {
    label: '構成・見出し',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
};

export const RightPanel: React.FC<RightPanelProps> = ({
  doc,
  activeTab,
  onChangeTab,
  isAnalyzing,
  isResearching,
  isRestructuring,
  onAnalyzeNow,
  onRestructureNow,
  onUndoRestructure,
  onOpenBrainstorm,
  onResearchCustom,
  onInsertSnippet,
  onJumpToBlock,
  onRevertBlock,
  onApplyToc,
  onDismissMissing,
  onDismissExample,
  onPreviewInsertionTarget,
}) => {
  const [customQuery, setCustomQuery] = useState('');
  const [overrideTargets, setOverrideTargets] = useState<Record<string, string>>({});
  const [hoveredExampleId, setHoveredExampleId] = useState<string | null>(null);

  const activeBlocks = useMemo(() => getActiveDocBlocks(doc), [doc]);
  const missingCount = doc.analysis?.missingElements.length ?? 0;
  const exampleCount = doc.examples.length;
  const reasonCount = doc.editLogs.length;

  const sectionTargetOptions = useMemo(() => {
    const options: Array<{ afterBlockId: string; label: string }> = [];
    for (const b of activeBlocks) {
      if (
        (b.type === 'heading1' ||
          b.type === 'heading2' ||
          b.type === 'heading3') &&
        b.content.trim()
      ) {
        const [, secEnd] = getBlockSubtreeRange(activeBlocks, b.id);
        const endBlk = activeBlocks[secEnd]?.content.trim()
          ? activeBlocks[secEnd]
          : b;
        options.push({
          afterBlockId: endBlk.id,
          label: `「${b.content.trim()}」セクションの末尾`,
        });
      }
    }
    const nonEmpty = activeBlocks.filter(
      (b) => b.content.trim().length > 0 && b.type !== 'divider'
    );
    const last = nonEmpty[nonEmpty.length - 1];
    if (last && !options.some((o) => o.afterBlockId === last.id)) {
      options.push({
        afterBlockId: last.id,
        label: 'ドキュメント末尾',
      });
    }
    return options;
  }, [activeBlocks]);

  const resolvedExamples = useMemo(() => {
    return doc.examples.map((ex) => {
      const overrideId = overrideTargets[ex.id];
      if (overrideId) {
        const matched = sectionTargetOptions.find(
          (o) => o.afterBlockId === overrideId
        );
        return {
          ex,
          afterBlockId: overrideId,
          sectionLabel: matched?.label ?? '指定箇所の直後',
        };
      }
      const suggested = suggestExampleInsertionTarget(
        activeBlocks,
        ex.targetBlockId,
        `${ex.title} ${ex.summary}`
      );
      return {
        ex,
        afterBlockId: suggested.afterBlockId,
        sectionLabel: suggested.sectionLabel,
      };
    });
  }, [activeBlocks, doc.examples, overrideTargets, sectionTargetOptions]);

  useEffect(() => {
    if (activeTab !== 'examples' || resolvedExamples.length === 0) {
      onPreviewInsertionTarget(null);
      return;
    }
    const active =
      resolvedExamples.find((item) => item.ex.id === hoveredExampleId) ??
      resolvedExamples[0];
    onPreviewInsertionTarget({
      afterBlockId: active.afterBlockId,
      label: active.sectionLabel,
    });
  }, [activeTab, hoveredExampleId, onPreviewInsertionTarget, resolvedExamples]);

  const handleResearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customQuery.trim() && activeBlocks.length === 0) return;
    onResearchCustom(customQuery.trim());
  };

  return (
    <aside
      data-ignore-global-undo="true"
      className="w-80 lg:w-96 shrink-0 border-l border-[#E9E9E7] bg-[#FBFBFA] flex flex-col h-full"
    >
      {/* Header */}
      <div className="px-3 py-1.5 border-b border-[#E9E9E7] bg-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="w-3.5 h-3.5 text-[#1E5F8A] shrink-0" />
          <span className="text-xs font-semibold text-[#2F3437] truncate">
            AI調査アシスタント
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onOpenBrainstorm}
            title="書き出し・行き詰まりブレインストーム相談を開く"
            className="inline-flex items-center gap-1 h-6 px-2 rounded border border-[#BDD5E8] bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[11px] font-medium text-[#1E5F8A] transition-colors"
          >
            <Lightbulb className="w-3 h-3" />
            <span>ブレスト</span>
          </button>
          <button
            type="button"
            onClick={onAnalyzeNow}
            disabled={isAnalyzing || isResearching}
            aria-label="再分析"
            title="確定済みブロックから再分析・具体例調査を実行"
            className="h-6 w-6 inline-flex items-center justify-center rounded border border-[#E9E9E7] bg-white hover:bg-[#EDF4F9] hover:border-[#BDD5E8] text-[#5F5E5B] hover:text-[#1E5F8A] disabled:opacity-50 transition-colors"
          >
            <RefreshCw
              className={`w-3 h-3 ${
                isAnalyzing || isResearching ? 'animate-spin' : ''
              }`}
            />
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-4 border-b border-[#E9E9E7] bg-white px-1.5 pt-1 text-[11px] font-medium">
        <button
          type="button"
          onClick={() => onChangeTab('reasons')}
          className={`pb-2 pt-1.5 px-1 border-b-2 transition-colors flex flex-col items-center gap-0.5 ${
            activeTab === 'reasons'
              ? 'border-[#1E5F8A] text-[#1E5F8A]'
              : 'border-transparent text-[#787774] hover:text-[#2F3437]'
          }`}
        >
          <span className="inline-flex items-center gap-1">
            <History className="w-3 h-3" />
            編集理由
          </span>
          <span className="text-[10px] opacity-75">{reasonCount}件</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeTab('missing')}
          className={`pb-2 pt-1.5 px-1 border-b-2 transition-colors flex flex-col items-center gap-0.5 ${
            activeTab === 'missing'
              ? 'border-[#1E5F8A] text-[#1E5F8A]'
              : 'border-transparent text-[#787774] hover:text-[#2F3437]'
          }`}
        >
          <span className="inline-flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" />
            不足要素
          </span>
          <span className="text-[10px] opacity-75">{missingCount}件</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeTab('examples')}
          className={`pb-2 pt-1.5 px-1 border-b-2 transition-colors flex flex-col items-center gap-0.5 ${
            activeTab === 'examples'
              ? 'border-[#1E5F8A] text-[#1E5F8A]'
              : 'border-transparent text-[#787774] hover:text-[#2F3437]'
          }`}
        >
          <span className="inline-flex items-center gap-1">
            <BookOpen className="w-3 h-3" />
            具体例
          </span>
          <span className="text-[10px] opacity-75">{exampleCount}件</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeTab('structure')}
          className={`pb-2 pt-1.5 px-1 border-b-2 transition-colors flex flex-col items-center gap-0.5 ${
            activeTab === 'structure'
              ? 'border-[#1E5F8A] text-[#1E5F8A]'
              : 'border-transparent text-[#787774] hover:text-[#2F3437]'
          }`}
        >
          <span className="inline-flex items-center gap-1">
            <ListTree className="w-3 h-3" />
            構成目次
          </span>
          <span className="text-[10px] opacity-75">
            {doc.analysis ? `${doc.analysis.completenessScore}%` : '-'}
          </span>
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {/* TAB 1: REASONS */}
        {activeTab === 'reasons' && (
          <>
            {doc.editLogs.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#DFDFDC] bg-white p-4 text-xs text-[#787774] leading-relaxed">
                まだAIによる自動整形履歴はありません。左のエディタにテキストを入力し、Enterまたは別ブロックへ移動して確定すると、ここに「変更内容と理由」が記録されます。
              </div>
            ) : (
              doc.editLogs.map((log) => {
                const currentBlock = activeBlocks.find((b) => b.id === log.blockId);
                const canRevert =
                  currentBlock &&
                  currentBlock.rawText !== undefined &&
                  currentBlock.status !== 'reverted';

                return (
                  <div
                    key={log.id}
                    className="rounded-lg border border-[#E9E9E7] bg-white p-3 space-y-2 shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#EDF4F9] text-[#1E5F8A]">
                        {log.mode === 'gemini' ? 'Gemini整形' : 'デモAI整形'}
                      </span>
                      <div className="flex items-center gap-2">
                        {currentBlock && (
                          <button
                            type="button"
                            onClick={() => onJumpToBlock(log.blockId)}
                            className="text-[11px] text-[#787774] hover:text-[#1E5F8A] inline-flex items-center gap-0.5"
                          >
                            該当ブロックへ
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <p className="text-xs font-medium text-[#2F3437] leading-relaxed">
                      {log.editReason}
                    </p>

                    <div className="space-y-1.5 text-[11px]">
                      <div className="rounded bg-rose-50/60 border border-rose-200/50 px-2 py-1.5 text-[#5F5E5B]">
                        <span className="font-semibold text-rose-700 mr-1">
                          元:
                        </span>
                        {log.beforeText}
                      </div>
                      <div className="rounded bg-emerald-50/60 border border-emerald-200/50 px-2 py-1.5 text-[#2F3437]">
                        <span className="font-semibold text-emerald-700 mr-1">
                          後:
                        </span>
                        {log.afterText}
                      </div>
                    </div>

                    {canRevert && (
                      <div className="flex justify-end pt-0.5">
                        <button
                          type="button"
                          onClick={() => onRevertBlock(log.blockId)}
                          className="inline-flex items-center gap-1 text-[11px] text-[#787774] hover:text-[#2F3437] px-2 py-1 rounded border border-[#E9E9E7] hover:bg-[#F7F7F5]"
                        >
                          <RotateCcw className="w-3 h-3" />
                          元に戻す
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </>
        )}

        {/* TAB 2: MISSING ELEMENTS */}
        {activeTab === 'missing' && (
          <>
            {isAnalyzing && (
              <div className="flex items-center gap-2 rounded-lg bg-[#EDF4F9] px-3 py-2 text-xs text-[#1E5F8A]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                確定済みブロックから不足要素を分析しています…
              </div>
            )}

            {doc.analysis ? (
              <>
                <div className="rounded-lg border border-[#E9E9E7] bg-white p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#2F3437]">
                      文章の充足度スコア
                    </span>
                    <span className="font-bold text-[#1E5F8A]">
                      {doc.analysis.completenessScore} / 100
                    </span>
                  </div>
                  <div className="h-2 bg-[#EFEFED] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#1E5F8A] rounded-full transition-all duration-300"
                      style={{ width: `${doc.analysis.completenessScore}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-[#5F5E5B] leading-relaxed">
                    {doc.analysis.summary}
                  </p>

                  {doc.analysis.categoryScores && doc.analysis.categoryScores.length > 0 && (
                    <div className="pt-1.5 border-t border-[#F0F0EE] grid grid-cols-2 gap-x-3 gap-y-1.5">
                      {doc.analysis.categoryScores.map((cs) => {
                        const barColor =
                          cs.score >= 75
                            ? 'bg-emerald-500'
                            : cs.score >= 45
                              ? 'bg-amber-500'
                              : 'bg-rose-500';
                        return (
                          <div key={cs.category} className="space-y-0.5">
                            <div className="flex items-center justify-between text-[10px]">
                              <span className="text-[#5F5E5B] truncate">
                                {cs.label}
                              </span>
                              <span className="font-semibold text-[#2F3437] tabular-nums">
                                {cs.score}
                              </span>
                            </div>
                            <div className="h-1.5 bg-[#EFEFED] rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                                style={{ width: `${Math.min(100, Math.max(0, cs.score))}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {doc.analysis.missingElements.length === 0 ? (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 text-xs text-emerald-800">
                    主要な構成要素がバランスよく揃っています。
                  </div>
                ) : (
                  doc.analysis.missingElements.map((item) => {
                    const cat = CATEGORY_LABELS[item.category] ?? {
                      label: item.category,
                      badgeClass: 'bg-gray-100 text-gray-700 border-gray-200',
                    };
                    return (
                      <div
                        key={item.id}
                        className="rounded-lg border border-[#E9E9E7] bg-white p-3 space-y-2 shadow-2xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${cat.badgeClass}`}
                          >
                            {cat.label}
                          </span>
                          <div className="flex items-center gap-1.5">
                            {item.targetBlockId && (
                              <button
                                type="button"
                                onClick={() => onJumpToBlock(item.targetBlockId!)}
                                className="text-[10px] text-[#787774] hover:text-[#1E5F8A]"
                              >
                                関連箇所を見る
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onDismissMissing(item.id)}
                              title="この提案を非表示"
                              aria-label="この提案を非表示"
                              className="p-0.5 rounded text-[#9B9A97] hover:text-[#2F3437] hover:bg-[#EFEFED]"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        <div className="text-xs font-semibold text-[#2F3437]">
                          {item.title}
                        </div>
                        <p className="text-[11px] text-[#5F5E5B] leading-relaxed">
                          {item.description}
                        </p>

                        <div className="rounded bg-[#F7F7F5] border border-[#E9E9E7] p-2 text-[11px] text-[#37352F] whitespace-pre-wrap leading-relaxed">
                          {item.suggestedInsertMarkdown}
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            onInsertSnippet(
                              item.suggestedInsertMarkdown,
                              item.targetBlockId
                            );
                            onDismissMissing(item.id);
                          }}
                          className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-medium bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[#1E5F8A] transition-colors"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          この補足を本文に挿入
                        </button>
                      </div>
                    );
                  })
                )}
              </>
            ) : (
              <div className="rounded-lg border border-dashed border-[#DFDFDC] bg-white p-4 text-xs text-[#787774] leading-relaxed">
                まだ分析結果がありません。ブロックを確定するか右上の「再分析」を押すと、足りない要素を解析します。
              </div>
            )}
          </>
        )}

        {/* TAB 3: EXAMPLES & RESEARCH */}
        {activeTab === 'examples' && (
          <>
            <form onSubmit={handleResearchSubmit} className="space-y-1.5">
              <label className="block text-[11px] font-medium text-[#5F5E5B]">
                調べたい具体例・キーワード（任意）
              </label>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={customQuery}
                  onChange={(e) => setCustomQuery(e.target.value)}
                  placeholder="例: Notion AIの活用事例、導入効果データ"
                  className="flex-1 min-w-0 rounded-md border border-[#E9E9E7] bg-white px-2.5 py-1.5 text-xs text-[#2F3437] placeholder:text-[#9B9A97] focus:outline-none focus:ring-1 focus:ring-[#1E5F8A]"
                />
                <button
                  type="submit"
                  disabled={isResearching}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-[#1E5F8A] hover:bg-[#164A6D] disabled:opacity-50 text-white text-xs font-medium shrink-0"
                >
                  {isResearching ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Search className="w-3.5 h-3.5" />
                  )}
                  調査
                </button>
              </div>
              <p className="text-[10px] text-[#787774] leading-relaxed">
                通常は構成分析と同時に具体例案を生成してRPMを節約します。「調査」を押すとWeb検索で実在事例を深掘りします。
              </p>
            </form>

            {isResearching && (
              <div className="flex items-center gap-2 rounded-lg bg-[#EDF4F9] px-3 py-2 text-xs text-[#1E5F8A]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                文脈に合う具体例・参考事例を調査しています…
              </div>
            )}

            {doc.examples.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#DFDFDC] bg-white p-4 text-xs text-[#787774] leading-relaxed">
                まだ具体例がありません。上の検索欄でテーマを指定して「調査」を押すか、本文ブロックを確定するとAIが自動で具体例と保管場所を提案します。
              </div>
            ) : (
              resolvedExamples.map(({ ex, afterBlockId, sectionLabel }) => (
                <div
                  key={ex.id}
                  onMouseEnter={() => setHoveredExampleId(ex.id)}
                  onMouseLeave={() => setHoveredExampleId(null)}
                  className="rounded-lg border border-[#E9E9E7] hover:border-[#BDD5E8] bg-white p-3 space-y-2 shadow-2xs transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-semibold text-[#2F3437] leading-snug">
                      {ex.title}
                    </div>
                    <button
                      type="button"
                      onClick={() => onDismissExample(ex.id)}
                      title="この具体例を非表示"
                      aria-label="この具体例を非表示"
                      className="p-0.5 rounded text-[#9B9A97] hover:text-[#2F3437] hover:bg-[#EFEFED] shrink-0"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                  <p className="text-[11px] text-[#5F5E5B] leading-relaxed">
                    {ex.summary}
                  </p>

                  {/* Auto-suggested insertion target indicator */}
                  <div className="rounded-md bg-[#F5F9FC] border border-[#DCEAF5] px-2.5 py-1.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="inline-flex items-center gap-1 font-medium text-[#154363] truncate">
                        <MapPin className="w-3 h-3 text-[#1E5F8A] shrink-0" />
                        挿入先: {sectionLabel}
                      </span>
                      {afterBlockId && (
                        <button
                          type="button"
                          onClick={() => {
                            onPreviewInsertionTarget({
                              afterBlockId,
                              label: sectionLabel,
                            });
                            onJumpToBlock(afterBlockId);
                          }}
                          className="text-[10px] font-medium text-[#1E5F8A] hover:underline shrink-0"
                        >
                          位置を確認
                        </button>
                      )}
                    </div>
                    {sectionTargetOptions.length > 0 && (
                      <select
                        aria-label="具体例の挿入先を変更"
                        value={afterBlockId ?? ''}
                        onChange={(e) =>
                          setOverrideTargets((prev) => ({
                            ...prev,
                            [ex.id]: e.target.value,
                          }))
                        }
                        className="w-full rounded border border-[#DCEAF5] bg-white px-2 py-1 text-[11px] text-[#2F3437]"
                      >
                        {sectionTargetOptions.map((opt) => (
                          <option key={opt.afterBlockId} value={opt.afterBlockId}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="rounded bg-[#F7F6F3] border border-[#E9E9E7] p-2.5 text-[11px] text-[#37352F] whitespace-pre-wrap leading-relaxed">
                    {ex.markdownSnippet}
                  </div>

                  {(ex.sourceTitle || ex.sourceUrl) && (
                    <div className="flex items-center gap-1 text-[10px] text-[#787774] truncate">
                      <span>出典:</span>
                      {ex.sourceUrl ? (
                        <a
                          href={ex.sourceUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-0.5 text-[#1E5F8A] hover:underline truncate"
                        >
                          {ex.sourceTitle || ex.sourceUrl}
                          <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                        </a>
                      ) : (
                        <span className="truncate">{ex.sourceTitle}</span>
                      )}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onInsertSnippet(
                        ex.markdownSnippet,
                        afterBlockId ?? undefined
                      );
                      onDismissExample(ex.id);
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-medium bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[#1E5F8A] transition-colors"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    指定箇所にMarkdownとして補完
                  </button>
                </div>
              ))
            )}
          </>
        )}

        {/* TAB 4: STRUCTURE & TOC */}
        {activeTab === 'structure' && (
          <>
            <div className="rounded-lg border border-[#DCEAF5] bg-[#F5F9FC] p-3 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#154363]">
                <Wand2 className="w-3.5 h-3.5 text-[#1E5F8A]" />
                記述全体の見直し・構造化
              </div>
              <p className="text-[11px] text-[#5F5E5B] leading-relaxed">
                これまでの記述全体を読み直し、表現の統一・見出し構造・箇条書きの階層化を自動で行います。
              </p>
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={onRestructureNow}
                  disabled={isRestructuring || isAnalyzing}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-medium bg-[#1E5F8A] hover:bg-[#164A6D] disabled:opacity-50 text-white transition-colors"
                >
                  {isRestructuring ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="w-3.5 h-3.5" />
                  )}
                  {isRestructuring
                    ? '全体を見直し・構造化中...'
                    : '文章全体を見直して整形・構造化'}
                </button>
                {doc.lastRestructureSnapshot && (
                  <button
                    type="button"
                    onClick={onUndoRestructure}
                    className="w-full inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-md text-xs font-medium border border-[#E9E9E7] bg-white hover:bg-[#F7F7F5] text-[#2F3437] transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    直前の見直しを元に戻す
                  </button>
                )}
              </div>
            </div>

            {doc.analysis ? (
              <>
                <div className="rounded-lg border border-[#E9E9E7] bg-white p-3 space-y-2">
                  <div className="text-xs font-semibold text-[#2F3437]">
                    ドキュメント要約
                  </div>
                  <p className="text-[11px] text-[#5F5E5B] leading-relaxed">
                    {doc.analysis.summary}
                  </p>
                </div>

                <div className="rounded-lg border border-[#E9E9E7] bg-white p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#2F3437]">
                      AIが提案する構造化目次
                    </span>
                    <span className="text-[10px] text-[#787774]">
                      {doc.analysis.suggestedToc.length}セクション
                    </span>
                  </div>

                  <div className="space-y-1.5">
                    {doc.analysis.suggestedToc.map((item, idx) => (
                      <div
                        key={`${item.title}-${idx}`}
                        className={`rounded border border-[#EFEFED] bg-[#FAFAFA] px-2.5 py-1.5 ${
                          item.level === 3 ? 'ml-4' : ''
                        }`}
                      >
                        <div className="text-xs font-medium text-[#2F3437]">
                          <span className="text-[10px] font-mono text-[#1E5F8A] mr-1.5">
                            H{item.level}
                          </span>
                          {item.title}
                        </div>
                        {item.reason && (
                          <div className="text-[10px] text-[#787774] mt-0.5">
                            {item.reason}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={onApplyToc}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-medium bg-[#1E5F8A] hover:bg-[#164A6D] text-white transition-colors"
                  >
                    <ListTree className="w-3.5 h-3.5" />
                    目次を最新構成に再構築
                  </button>
                </div>
              </>
            ) : (
              <div className="rounded-lg border border-dashed border-[#DFDFDC] bg-white p-4 text-xs text-[#787774] leading-relaxed">
                まだ構成案がありません。右上の「再分析」を押すと、確定済みブロックから構造化した目次案を生成します。
              </div>
            )}
          </>
        )}
      </div>
    </aside>
  );
};
