import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Brain,
  ChevronDown,
  ChevronRight,
  Compass,
  ExternalLink,
  Globe,
  History,
  Lightbulb,
  ListTree,
  Loader2,
  MapPin,
  MessageCircleHeart,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Target,
  Wand2,
  X,
} from 'lucide-react';
import { getActiveDocBlocks } from '../hooks/useDocuments';
import type {
  AdviceCategory,
  DocumentData,
  MissingElement,
} from '../types/editor';
import { getMemoGoalMeta } from '../utils/goalProfile';
import {
  getBlockSubtreeRange,
  suggestExampleInsertionTarget,
} from '../utils/markdown';

export type RightPanelTab = 'reasons' | 'missing' | 'advice' | 'structure';

interface RightPanelProps {
  doc: DocumentData;
  activeTab: RightPanelTab;
  onChangeTab: (tab: RightPanelTab) => void;
  isAnalyzing: boolean;
  isResearching: boolean;
  isRestructuring: boolean;
  isAdvising: boolean;
  defaultUseGoogleSearch: boolean;
  onAnalyzeNow: () => void;
  onRestructureNow: () => void;
  onUndoRestructure: () => void;
  onOpenBrainstorm: () => void;
  onResearchCustom: (query: string) => void;
  onAskAdvice: (
    concern: string,
    opts?: { deepReasoning?: boolean; useGoogleSearch?: boolean }
  ) => void;
  onClearAdviceHistory: () => void;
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

const ADVICE_CATEGORY_META: Record<
  AdviceCategory,
  { label: string; badgeClass: string }
> = {
  direction: {
    label: '方向性',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  reasoning: {
    label: '推論・論理',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  research: {
    label: '検索・知見',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  perspective: {
    label: '別視点',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  next_step: {
    label: '次の一歩',
    badgeClass: 'bg-slate-100 text-slate-800 border-slate-300',
  },
};

const QUICK_CONCERN_CHIPS = [
  '方向性や軸が定まらない',
  '論理の飛躍や見落としがないか確認したい',
  '最新動向や先行事例を検索して判断したい',
  'このメモの次に決めるべき一歩は何か？',
];

export const RightPanel: React.FC<RightPanelProps> = ({
  doc,
  activeTab,
  onChangeTab,
  isAnalyzing,
  isResearching,
  isRestructuring,
  isAdvising,
  defaultUseGoogleSearch,
  onAnalyzeNow,
  onRestructureNow,
  onUndoRestructure,
  onOpenBrainstorm,
  onResearchCustom,
  onAskAdvice,
  onClearAdviceHistory,
  onInsertSnippet,
  onJumpToBlock,
  onRevertBlock,
  onApplyToc,
  onDismissMissing,
  onDismissExample,
  onPreviewInsertionTarget,
}) => {
  const [customQuery, setCustomQuery] = useState('');
  const [overrideTargets, setOverrideTargets] = useState<Record<string, string>>(
    {}
  );
  const [hoveredExampleId, setHoveredExampleId] = useState<string | null>(null);

  const [concernInput, setConcernInput] = useState('');
  const [deepReasoning, setDeepReasoning] = useState(true);
  const [useSearchForAdvice, setUseSearchForAdvice] = useState(
    defaultUseGoogleSearch
  );
  const [showReasoningId, setShowReasoningId] = useState<string | null>(null);
  const [showPastAdvices, setShowPastAdvices] = useState(false);

  const activeBlocks = useMemo(() => getActiveDocBlocks(doc), [doc]);
  const missingCount = doc.analysis?.missingElements.length ?? 0;
  const exampleCount = doc.examples.length;
  const missingTotalBadge = missingCount + exampleCount;
  const reasonCount = doc.editLogs.length;
  const adviceHistory = doc.adviceHistory ?? [];
  const latestAdvice = adviceHistory[0] ?? null;

  const goalMeta = getMemoGoalMeta(doc.goal?.preset);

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
    if (activeTab !== 'missing' || resolvedExamples.length === 0) {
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

  const handleAdviceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onAskAdvice(concernInput.trim(), {
      deepReasoning,
      useGoogleSearch: useSearchForAdvice,
    });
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
            AI統合パートナー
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
            title="確定済みブロックから再分析を実行"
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
            不足・補完
          </span>
          <span className="text-[10px] opacity-75">{missingTotalBadge}件</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeTab('advice')}
          className={`pb-2 pt-1.5 px-1 border-b-2 transition-colors flex flex-col items-center gap-0.5 ${
            activeTab === 'advice'
              ? 'border-[#1E5F8A] text-[#1E5F8A]'
              : 'border-transparent text-[#787774] hover:text-[#2F3437]'
          }`}
        >
          <span className="inline-flex items-center gap-1">
            <Compass className="w-3 h-3" />
            アドバイス
          </span>
          <span className="text-[10px] opacity-75">
            {adviceHistory.length > 0 ? `${adviceHistory.length}件` : '相談'}
          </span>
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
                const currentBlock = activeBlocks.find(
                  (b) => b.id === log.blockId
                );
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

        {/* TAB 2: MISSING ELEMENTS & INTEGRATED EXAMPLE SUPPLEMENT */}
        {activeTab === 'missing' && (
          <>
            {/* Active Goal Summary Chip */}
            <div className="rounded-lg border border-[#DCEAF5] bg-[#F5F9FC] px-3 py-2 text-[11px] space-y-1">
              <div className="flex items-center gap-1.5 font-semibold text-[#154363]">
                <Target className="w-3.5 h-3.5 text-[#1E5F8A]" />
                <span>評価基準：{goalMeta.shortLabel}</span>
              </div>
              {doc.goal?.customText?.trim() && (
                <div className="text-[#37352F] leading-snug">
                  ゴール：{doc.goal.customText}
                </div>
              )}
              {doc.analysis?.evaluatedCriteriaNote && (
                <div className="text-[10px] text-[#1E5F8A]">
                  {doc.analysis.evaluatedCriteriaNote}
                </div>
              )}
            </div>

            {isAnalyzing && (
              <div className="flex items-center gap-2 rounded-lg bg-[#EDF4F9] px-3 py-2 text-xs text-[#1E5F8A]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ゴールと前後文脈を踏まえて充足度を分析しています…
              </div>
            )}

            {doc.analysis ? (
              <>
                <div className="rounded-lg border border-[#E9E9E7] bg-white p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#2F3437]">
                      ゴールに対する充足度スコア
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

                  {doc.analysis.categoryScores &&
                    doc.analysis.categoryScores.length > 0 && (
                      <div className="pt-1.5 border-t border-[#F0F0EE] grid grid-cols-2 gap-x-3 gap-y-1.5">
                        {doc.analysis.categoryScores.map((cs) => {
                          if (cs.notRequired) {
                            return (
                              <div
                                key={cs.category}
                                title={cs.note || '設定ゴールにより不要'}
                                className="space-y-0.5 opacity-60"
                              >
                                <div className="flex items-center justify-between text-[10px]">
                                  <span className="text-[#787774] truncate">
                                    {cs.label}
                                  </span>
                                  <span className="text-[9.5px] px-1 rounded bg-[#EFEFED] text-[#787774]">
                                    対象外
                                  </span>
                                </div>
                                <div className="h-1.5 bg-[#EFEFED] rounded-full overflow-hidden">
                                  <div className="h-full w-full bg-[#D6D6D3] rounded-full" />
                                </div>
                              </div>
                            );
                          }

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
                                  style={{
                                    width: `${Math.min(100, Math.max(0, cs.score))}%`,
                                  }}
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
                    現在のメモゴールに対して必要な要素が十分に揃っています。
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
                まだ分析結果がありません。ブロックを確定するか右上の「再分析」を押すと、ゴール基準に合わせて足りない要素を解析します。
              </div>
            )}

            {/* Integrated Concrete Example Supplement Section */}
            <div className="pt-2 border-t border-[#E9E9E7] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2F3437]">
                  <BookOpen className="w-3.5 h-3.5 text-[#1E5F8A]" />
                  具体例・裏付けデータの補完 ({doc.examples.length})
                </span>
              </div>

              <form onSubmit={handleResearchSubmit} className="space-y-1.5">
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={customQuery}
                    onChange={(e) => setCustomQuery(e.target.value)}
                    placeholder="補いたい具体例や統計をWeb調査（任意）"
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
                    補完調査
                  </button>
                </div>
              </form>

              {isResearching && (
                <div className="flex items-center gap-2 rounded-lg bg-[#EDF4F9] px-3 py-2 text-xs text-[#1E5F8A]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  文脈に合う具体例・参考事例を検索しています…
                </div>
              )}

              {resolvedExamples.map(({ ex, afterBlockId, sectionLabel }) => (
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
                          <option
                            key={opt.afterBlockId}
                            value={opt.afterBlockId}
                          >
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
                    指定箇所に具体例を挿入
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {/* TAB 3: INTEGRATED AI ADVICE (REASONING + SEARCH + CONCERN COACHING) */}
        {activeTab === 'advice' && (
          <>
            <div className="rounded-lg border border-[#DCEAF5] bg-[#F5F9FC] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#154363]">
                  <Compass className="w-3.5 h-3.5 text-[#1E5F8A]" />
                  悩み相談・思考パートナー
                </div>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-[#BDD5E8] text-[#1E5F8A] font-medium">
                  推論 + Web検索統合
                </span>
              </div>

              <p className="text-[11px] text-[#5F5E5B] leading-relaxed">
                文章の修正だけでなく、いま迷っていること・判断基準・最新知見を推論とWeb検索を組み合わせて一緒に考えます。
              </p>

              {/* Quick Concern Chips */}
              <div className="flex flex-wrap gap-1">
                {QUICK_CONCERN_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => setConcernInput(chip)}
                    className="text-[10px] px-2 py-0.5 rounded-full border border-[#BDD5E8] bg-white hover:bg-[#EDF4F9] text-[#154363] transition-colors"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <form onSubmit={handleAdviceSubmit} className="space-y-2">
                <textarea
                  rows={3}
                  value={concernInput}
                  onChange={(e) => setConcernInput(e.target.value)}
                  placeholder="例：A案とB案で迷っている／この仮説の弱い点は？／空欄なら本文から悩みを先読み診断します"
                  className="w-full rounded-md border border-[#E9E9E7] bg-white px-2.5 py-2 text-xs text-[#2F3437] placeholder:text-[#9B9A97] focus:outline-none focus:ring-1 focus:ring-[#1E5F8A] resize-y leading-relaxed"
                />

                <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#5F5E5B]">
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={deepReasoning}
                      onChange={(e) => setDeepReasoning(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-[#C7C7C2] text-[#1E5F8A]"
                    />
                    <Brain className="w-3 h-3 text-[#1E5F8A]" />
                    深掘り推論 (High)
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useSearchForAdvice}
                      onChange={(e) => setUseSearchForAdvice(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-[#C7C7C2] text-[#1E5F8A]"
                    />
                    <Globe className="w-3 h-3 text-[#1E5F8A]" />
                    Web検索連携
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={isAdvising}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-md bg-[#1E5F8A] hover:bg-[#164A6D] disabled:opacity-50 text-white text-xs font-medium transition-colors"
                >
                  {isAdvising ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  {isAdvising
                    ? '推論と検索を実行しながら考えています…'
                    : concernInput.trim()
                      ? '悩みにアドバイスをもらう'
                      : '本文から迷いどころを先読み診断'}
                </button>
              </form>
            </div>

            {latestAdvice ? (
              <div className="space-y-3">
                {/* Empathy & Diagnosis */}
                <div className="rounded-lg border border-[#BDD5E8] bg-white p-3 space-y-2 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#154363]">
                      <MessageCircleHeart className="w-3.5 h-3.5 text-[#1E5F8A]" />
                      見立て・診断
                    </span>
                    <div className="flex items-center gap-1 text-[10px] text-[#787774]">
                      {latestAdvice.usedSearch && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                          検索済
                        </span>
                      )}
                      <span>
                        {latestAdvice.mode === 'gemini' ? 'Gemini' : 'デモAI'}
                      </span>
                    </div>
                  </div>
                  <div className="text-[10.5px] font-medium text-[#787774]">
                    相談：{latestAdvice.concern}
                  </div>
                  <p className="text-xs text-[#2F3437] leading-relaxed">
                    {latestAdvice.empathyAndDiagnosis}
                  </p>

                  {/* Collapsible Reasoning Summary & Search Queries */}
                  {(latestAdvice.reasoningSummary ||
                    (latestAdvice.searchQueries &&
                      latestAdvice.searchQueries.length > 0)) && (
                    <div className="pt-1 border-t border-[#F0F0EE]">
                      <button
                        type="button"
                        onClick={() =>
                          setShowReasoningId((curr) =>
                            curr === latestAdvice.id ? null : latestAdvice.id
                          )
                        }
                        className="inline-flex items-center gap-1 text-[10.5px] font-medium text-[#1E5F8A] hover:underline"
                      >
                        {showReasoningId === latestAdvice.id ? (
                          <ChevronDown className="w-3 h-3" />
                        ) : (
                          <ChevronRight className="w-3 h-3" />
                        )}
                        AIの推論プロセス・検索クエリを見る
                      </button>

                      {showReasoningId === latestAdvice.id && (
                        <div className="mt-2 space-y-1.5 rounded bg-[#F7F7F5] border border-[#E9E9E7] p-2 text-[10.5px] text-[#5F5E5B]">
                          {latestAdvice.searchQueries &&
                            latestAdvice.searchQueries.length > 0 && (
                              <div>
                                <span className="font-semibold text-[#2F3437]">
                                  検索クエリ:{' '}
                                </span>
                                {latestAdvice.searchQueries.join(' / ')}
                              </div>
                            )}
                          {latestAdvice.reasoningSummary && (
                            <div className="whitespace-pre-wrap leading-relaxed">
                              {latestAdvice.reasoningSummary}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Actionable Advice Items */}
                {latestAdvice.items.map((item) => {
                  const meta =
                    ADVICE_CATEGORY_META[item.category] ??
                    ADVICE_CATEGORY_META.direction;
                  return (
                    <div
                      key={item.id}
                      className="rounded-lg border border-[#E9E9E7] bg-white p-3 space-y-2 shadow-2xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-[#2F3437]">
                        {item.title}
                      </div>
                      <p className="text-[11.5px] text-[#2F3437] leading-relaxed">
                        {item.advice}
                      </p>
                      {item.rationale && (
                        <div className="rounded bg-[#F7F7F5] border border-[#EFEFED] px-2 py-1.5 text-[10.5px] text-[#5F5E5B] leading-relaxed">
                          <span className="font-semibold text-[#37352F]">
                            理由・推論:{' '}
                          </span>
                          {item.rationale}
                        </div>
                      )}
                      {item.suggestedMemoMarkdown && (
                        <div className="space-y-1.5 pt-0.5">
                          <div className="rounded bg-[#F5F9FC] border border-[#DCEAF5] p-2 text-[11px] text-[#154363] whitespace-pre-wrap">
                            {item.suggestedMemoMarkdown}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onInsertSnippet(item.suggestedMemoMarkdown!)
                            }
                            className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-medium bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[#1E5F8A] transition-colors"
                          >
                            <PlusCircle className="w-3.5 h-3.5" />
                            メモに反映する
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Grounded Web Sources */}
                {latestAdvice.sources.length > 0 && (
                  <div className="rounded-lg border border-[#E9E9E7] bg-white p-2.5 space-y-1.5">
                    <div className="text-[10.5px] font-semibold text-[#2F3437]">
                      参考にしたWeb出典 ({latestAdvice.sources.length})
                    </div>
                    <div className="space-y-1">
                      {latestAdvice.sources.map((src, idx) => (
                        <a
                          key={`${src.url}-${idx}`}
                          href={src.url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1 text-[10.5px] text-[#1E5F8A] hover:underline truncate"
                        >
                          <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                          <span className="truncate">
                            {src.title || src.url}
                          </span>
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {/* Follow-up Questions */}
                {latestAdvice.followUpQuestions.length > 0 && (
                  <div className="rounded-lg border border-amber-200/80 bg-amber-50/50 p-3 space-y-1.5">
                    <div className="text-[11px] font-semibold text-amber-900">
                      さらに深掘りする質問（クリックで相談）
                    </div>
                    <div className="space-y-1">
                      {latestAdvice.followUpQuestions.map((q, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            setConcernInput(q);
                            onAskAdvice(q, {
                              deepReasoning,
                              useGoogleSearch: useSearchForAdvice,
                            });
                          }}
                          className="w-full text-left text-[11px] px-2 py-1.5 rounded border border-amber-200/80 bg-white hover:bg-amber-50 text-[#37352F] transition-colors"
                        >
                          ？ {q}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Past Advice History */}
                {adviceHistory.length > 1 && (
                  <div className="pt-1">
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => setShowPastAdvices((v) => !v)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-[#5F5E5B] hover:text-[#2F3437]"
                      >
                        {showPastAdvices ? (
                          <ChevronDown className="w-3 h-3" />
                        ) : (
                          <ChevronRight className="w-3 h-3" />
                        )}
                        過去の相談履歴 ({adviceHistory.length - 1}件)
                      </button>
                      <button
                        type="button"
                        onClick={onClearAdviceHistory}
                        className="text-[10px] text-[#9B9A97] hover:text-rose-600"
                      >
                        履歴をクリア
                      </button>
                    </div>
                    {showPastAdvices && (
                      <div className="mt-2 space-y-2">
                        {adviceHistory.slice(1).map((hist) => (
                          <div
                            key={hist.id}
                            className="rounded border border-[#E9E9E7] bg-white p-2.5 space-y-1 text-[11px]"
                          >
                            <div className="font-semibold text-[#2F3437]">
                              {hist.concern}
                            </div>
                            <p className="text-[#5F5E5B] leading-relaxed">
                              {hist.empathyAndDiagnosis}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed border-[#DFDFDC] bg-white p-4 text-xs text-[#787774] leading-relaxed">
                まだ相談履歴はありません。上の欄に今の悩みや迷いを入力するか、「本文から迷いどころを先読み診断」を押してみてください。
              </div>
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
                これまでの記述全体・メモのゴール・添付資料を読み直し、表現の統一・見出し構造・箇条書きの階層化を自動で行います。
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
