import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Brain,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Globe,
  History,
  Lightbulb,
  ListTree,
  Loader2,
  MapPin,
  Maximize2,
  MessageCircleHeart,
  Minimize2,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  SlidersHorizontal,
  Target,
  Wand2,
  X,
} from 'lucide-react';
import { getActiveDocBlocks } from '../hooks/useDocuments';
import type {
  AdviceCategory,
  DocumentData,
  DocumentGoal,
  MemoGoalPreset,
  MissingElement,
  StyleProfile,
  WritingStyle,
} from '../types/editor';
import {
  DEFAULT_DOCUMENT_GOAL,
  MEMO_GOAL_PRESETS,
  getMemoGoalMeta,
} from '../utils/goalProfile';
import {
  getBlockSubtreeRange,
  suggestExampleInsertionTarget,
} from '../utils/markdown';
import { WRITING_STYLE_OPTIONS } from '../utils/styleProfile';
import { ProseStylePanel } from './ProseStylePanel';

export type AiDockTab = 'advice' | 'structure' | 'missing' | 'reasons';
export type AiDockHeight = 'bar' | 'M' | 'max';

interface AiDockPanelProps {
  doc: DocumentData;
  activeTab: AiDockTab;
  dockHeight: AiDockHeight;
  defaultOpenHeight: 'M' | 'max';
  onChangeTab: (tab: AiDockTab) => void;
  onChangeHeight: (height: AiDockHeight) => void;
  isAnalyzing: boolean;
  isResearching: boolean;
  isRestructuring: boolean;
  isConvertingProse: boolean;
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
  onUpdateGoal: (goal: DocumentGoal) => void;
  onChangeWritingStyle: (style: WritingStyle) => void;
  onChangeStyleProfile: (profile: StyleProfile) => void;
  onApplyStyleConversion: (profile: StyleProfile) => void;
  onGenerateProse: (force?: boolean) => void;
  onSwitchToMemo: () => void;
  onSwitchToProseAndGenerate: () => void;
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
  '方向性・軸を整理したい',
  '論理の抜けを確認したい',
  '最新事例を検索したい',
  '次の一手を決めたい',
];

export const AiDockPanel: React.FC<AiDockPanelProps> = ({
  doc,
  activeTab,
  dockHeight,
  defaultOpenHeight,
  onChangeTab,
  onChangeHeight,
  isAnalyzing,
  isResearching,
  isRestructuring,
  isConvertingProse,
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
  onUpdateGoal,
  onChangeWritingStyle,
  onChangeStyleProfile,
  onApplyStyleConversion,
  onGenerateProse,
  onSwitchToMemo,
  onSwitchToProseAndGenerate,
}) => {
  const [customQuery, setCustomQuery] = useState('');
  const [overrideTargets, setOverrideTargets] = useState<
    Record<string, string>
  >({});
  const [hoveredExampleId, setHoveredExampleId] = useState<string | null>(null);

  const [concernInput, setConcernInput] = useState('');
  const [deepReasoning, setDeepReasoning] = useState(true);
  const [useSearchForAdvice, setUseSearchForAdvice] = useState(
    defaultUseGoogleSearch
  );
  const [showReasoningId, setShowReasoningId] = useState<string | null>(null);
  const [showPastAdvices, setShowPastAdvices] = useState(false);
  const [customHeightPx, setCustomHeightPx] = useState<number | null>(null);
  const asideRef = useRef<HTMLElement | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    setUseSearchForAdvice(defaultUseGoogleSearch);
  }, [defaultUseGoogleSearch]);

  useEffect(() => {
    if (dockHeight === 'bar') {
      setCustomHeightPx(null);
    }
  }, [dockHeight]);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
    };
  }, []);

  const activeBlocks = useMemo(() => getActiveDocBlocks(doc), [doc]);
  const adviceHistory = doc.adviceHistory ?? [];
  const latestAdvice = adviceHistory[0] ?? null;
  const currentGoal: DocumentGoal = doc.goal ?? DEFAULT_DOCUMENT_GOAL;
  const goalMeta = getMemoGoalMeta(currentGoal.preset);
  const isProse = doc.editorMode === 'prose';
  const hasProseBlocks = doc.proseBlocks.some(
    (b) => b.content.trim().length > 0
  );
  const completeness = doc.analysis?.completenessScore;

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
          label: `「${b.content.trim()}」末尾`,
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
        label: '末尾',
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
    if (
      dockHeight === 'bar' ||
      activeTab !== 'missing' ||
      resolvedExamples.length === 0
    ) {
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
  }, [
    activeTab,
    dockHeight,
    hoveredExampleId,
    onPreviewInsertionTarget,
    resolvedExamples,
  ]);

  const handleResearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customQuery.trim() && activeBlocks.length === 0) return;
    onResearchCustom(customQuery.trim());
  };

  const selectPresetHeight = (nextHeight: AiDockHeight) => {
    setCustomHeightPx(null);
    onChangeHeight(nextHeight);
  };

  const handleAdviceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = concernInput.trim();
    onAskAdvice(trimmed, {
      deepReasoning,
      useGoogleSearch: useSearchForAdvice,
    });
    if (dockHeight === 'bar') {
      onChangeTab('advice');
      selectPresetHeight(defaultOpenHeight);
    }
  };

  const selectTab = (tab: AiDockTab) => {
    if (dockHeight === 'bar') {
      onChangeTab(tab);
      selectPresetHeight(defaultOpenHeight);
    } else if (activeTab === tab) {
      selectPresetHeight('bar');
    } else {
      onChangeTab(tab);
    }
  };

  const startHandleInteraction = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    const el = asideRef.current;
    if (!el) return;
    dragCleanupRef.current?.();

    const wasCollapsed = dockHeight === 'bar';
    const startY = e.clientY;
    const startHeight = el.getBoundingClientRect().height;
    const parentEl = el.offsetParent as HTMLElement | null;
    const maxHeight = Math.max(
      300,
      (parentEl?.clientHeight ?? window.innerHeight) - 24
    );

    let didDrag = false;
    let latestRawHeight = startHeight;

    const onMove = (ev: PointerEvent) => {
      const deltaY = startY - ev.clientY;
      if (!didDrag && Math.abs(deltaY) < 8) return;
      didDrag = true;

      if (wasCollapsed && deltaY > 0) {
        onChangeHeight(defaultOpenHeight);
      }

      latestRawHeight = startHeight + deltaY;
      const clampedPreview = Math.max(110, Math.min(maxHeight, latestRawHeight));
      setCustomHeightPx(Math.round(clampedPreview));
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      dragCleanupRef.current = null;
    };

    const onUp = () => {
      cleanup();
      if (wasCollapsed) {
        if (!didDrag) {
          selectPresetHeight(defaultOpenHeight);
        } else if (latestRawHeight >= 150) {
          onChangeHeight(defaultOpenHeight);
          setCustomHeightPx(
            Math.round(Math.max(220, Math.min(maxHeight, latestRawHeight)))
          );
        } else {
          selectPresetHeight('bar');
        }
        return;
      }

      if (didDrag && latestRawHeight < 150) {
        selectPresetHeight('bar');
      } else if (didDrag) {
        setCustomHeightPx(
          Math.round(Math.max(220, Math.min(maxHeight, latestRawHeight)))
        );
      }
    };

    const onCancel = () => {
      cleanup();
      if (wasCollapsed) {
        selectPresetHeight('bar');
      }
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  const isExpanded = dockHeight !== 'bar';

  const desktopHeightClass =
    customHeightPx !== null
      ? ''
      : dockHeight === 'max'
        ? 'md:h-[calc(100%-24px)]'
        : dockHeight === 'M'
          ? 'md:h-[54%] md:min-h-[340px]'
          : '';

  const mobileHeightClass =
    customHeightPx !== null
      ? ''
      : dockHeight === 'max'
        ? 'h-[90dvh]'
        : dockHeight === 'M'
          ? 'h-[58dvh]'
          : '';

  const tabButtonClass = (tab: AiDockTab) =>
    `inline-flex items-center justify-center gap-1 h-7 px-2 rounded-md text-[11px] font-medium transition-colors ${
      isExpanded && activeTab === tab
        ? 'bg-[#EDF4F9] text-[#1E5F8A] border border-[#BDD5E8]'
        : 'text-[#5F5E5B] hover:bg-[#F7F7F5] hover:text-[#2F3437] border border-transparent'
    }`;

  return (
    <aside
      ref={asideRef}
      data-ignore-global-undo="true"
      aria-label="AIアシスタント"
      style={
        isExpanded && customHeightPx !== null
          ? { height: `${customHeightPx}px` }
          : undefined
      }
      className={
        isExpanded
          ? `fixed inset-x-0 bottom-0 z-40 rounded-t-2xl border border-[#DCEAF5] bg-[#FBFBFA] shadow-2xl flex flex-col ${mobileHeightClass} md:inset-x-auto md:absolute md:bottom-3 md:right-3 md:w-[348px] lg:w-[384px] md:rounded-xl ${desktopHeightClass}`
          : 'hidden md:flex md:flex-col md:absolute md:bottom-3 md:right-3 md:z-30 md:w-[340px] rounded-xl border border-[#DCEAF5] bg-white/95 backdrop-blur-xs shadow-lg overflow-hidden'
      }
    >
      {/* Top Touch / Drag Margin Handle (Always Visible) */}
      <div
        role={isExpanded ? 'separator' : 'button'}
        tabIndex={isExpanded ? undefined : 0}
        aria-orientation={isExpanded ? 'horizontal' : undefined}
        aria-label={
          isExpanded ? 'AIパネルの高さを調整' : 'AIパネルを開く'
        }
        title={
          isExpanded
            ? 'ドラッグで高さを調整（下端まで下げて閉じる）'
            : 'タッチまたは上へドラッグでAIパネルを開く'
        }
        onPointerDown={startHandleInteraction}
        onKeyDown={
          isExpanded
            ? undefined
            : (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  selectPresetHeight(defaultOpenHeight);
                }
              }
        }
        className={`touch-none py-1.5 flex items-center justify-center bg-white hover:bg-[#F5F9FC] transition-colors rounded-t-2xl md:rounded-t-xl group shrink-0 ${
          isExpanded ? 'cursor-ns-resize' : 'cursor-pointer'
        }`}
      >
        <span className="h-1 w-10 rounded-full bg-[#D3D3CF] group-hover:bg-[#1E5F8A] transition-colors" />
      </div>

      {/* Top Icon Bar (Always Visible) */}
      <div className="px-2 py-1 border-b border-[#E9E9E7] bg-white flex items-center justify-between gap-1 shrink-0">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => selectTab('advice')}
            title="相談チャット（壁打ち・調査）"
            className={tabButtonClass('advice')}
          >
            <Lightbulb className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => selectTab('structure')}
            title={isProse ? '文体・ターゲット変換' : '構造化・詳細ゴール'}
            className={tabButtonClass('structure')}
          >
            {isProse ? (
              <SlidersHorizontal className="w-3.5 h-3.5" />
            ) : (
              <Wand2 className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() => selectTab('missing')}
            title="不足要素・追加提案"
            className={tabButtonClass('missing')}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span className="text-[10.5px] tabular-nums">
              {completeness !== undefined ? `${completeness}%` : '-'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => selectTab('reasons')}
            title="編集履歴"
            className={tabButtonClass('reasons')}
          >
            <History className="w-3.5 h-3.5" />
          </button>
        </div>

        {isExpanded ? (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onAnalyzeNow}
              disabled={isAnalyzing || isResearching}
              title="再分析"
              aria-label="再分析"
              className="h-6 w-6 inline-flex items-center justify-center rounded border border-[#E9E9E7] bg-white hover:bg-[#EDF4F9] text-[#5F5E5B] hover:text-[#1E5F8A] disabled:opacity-40"
            >
              <RefreshCw
                className={`w-3 h-3 ${
                  isAnalyzing || isResearching ? 'animate-spin' : ''
                }`}
              />
            </button>
            <button
              type="button"
              onClick={() =>
                selectPresetHeight(
                  customHeightPx === null && dockHeight === 'max' ? 'M' : 'max'
                )
              }
              title={
                customHeightPx === null && dockHeight === 'max'
                  ? 'Mサイズに戻す'
                  : '最大化 (100%)'
              }
              aria-label="最大化切替"
              className={`h-6 w-6 inline-flex items-center justify-center rounded border transition-colors ${
                customHeightPx === null && dockHeight === 'max'
                  ? 'bg-[#EDF4F9] border-[#BDD5E8] text-[#1E5F8A]'
                  : 'border-[#E9E9E7] bg-white hover:bg-[#EDF4F9] text-[#5F5E5B] hover:text-[#1E5F8A]'
              }`}
            >
              {customHeightPx === null && dockHeight === 'max' ? (
                <Minimize2 className="w-3 h-3" />
              ) : (
                <Maximize2 className="w-3 h-3" />
              )}
            </button>
            <button
              type="button"
              onClick={() => selectPresetHeight('bar')}
              title="バーに折りたたむ"
              aria-label="バーに折りたたむ"
              className="h-6 w-6 inline-flex items-center justify-center rounded hover:bg-[#F7F7F5] text-[#5F5E5B]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => selectPresetHeight(defaultOpenHeight)}
            title="タッチしてAIパネルを開く"
            aria-label="タッチしてAIパネルを開く"
            className="flex-1 h-7 rounded-md hover:bg-[#F7F7F5] transition-colors cursor-pointer"
          />
        )}
      </div>

      {/* Collapsed Floating Bar Quick Chat Input */}
      {!isExpanded && (
        <form
          onSubmit={handleAdviceSubmit}
          className="px-2 py-1.5 bg-[#FBFBFA] flex items-center gap-1.5"
        >
          <input
            type="text"
            value={concernInput}
            onChange={(e) => setConcernInput(e.target.value)}
            placeholder="相談チャット…"
            className="flex-1 min-w-0 rounded-md border border-[#E9E9E7] bg-white px-2.5 py-1 text-xs text-[#2F3437] placeholder:text-[#9B9A97] focus:outline-none focus:ring-1 focus:ring-[#1E5F8A]"
          />
          <button
            type="submit"
            disabled={isAdvising}
            title="相談を送信（空欄で自動診断）"
            aria-label="相談を送信"
            className="h-7 w-7 inline-flex items-center justify-center rounded-md bg-[#1E5F8A] hover:bg-[#164A6D] disabled:opacity-50 text-white shrink-0"
          >
            {isAdvising ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
          </button>
        </form>
      )}

      {/* Expanded Body */}
      {isExpanded && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3">
          {/* TAB 1: ADVICE & BRAINSTORM */}
          {activeTab === 'advice' && (
            <>
              <div className="rounded-lg border border-[#DCEAF5] bg-[#F5F9FC] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#154363]">
                    相談チャット
                  </span>
                  <button
                    type="button"
                    onClick={onOpenBrainstorm}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#BDD5E8] bg-white hover:bg-[#EDF4F9] text-[10.5px] font-medium text-[#1E5F8A]"
                  >
                    <ListTree className="w-3 h-3" />
                    構成ボード
                  </button>
                </div>

                <div className="flex flex-wrap gap-1">
                  {QUICK_CONCERN_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setConcernInput(chip)}
                      className="text-[10px] px-2 py-0.5 rounded-full border border-[#BDD5E8] bg-white hover:bg-[#EDF4F9] text-[#154363]"
                    >
                      {chip}
                    </button>
                  ))}
                </div>

                <form onSubmit={handleAdviceSubmit} className="space-y-1.5">
                  <textarea
                    rows={2}
                    value={concernInput}
                    onChange={(e) => setConcernInput(e.target.value)}
                    placeholder="悩み・迷い（空欄で自動診断）"
                    className="w-full rounded-md border border-[#E9E9E7] bg-white px-2.5 py-1.5 text-xs text-[#2F3437] placeholder:text-[#9B9A97] focus:outline-none focus:ring-1 focus:ring-[#1E5F8A] resize-y"
                  />
                  <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#5F5E5B]">
                    <div className="flex items-center gap-2.5">
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={deepReasoning}
                          onChange={(e) => setDeepReasoning(e.target.checked)}
                          className="w-3 h-3 rounded border-[#C7C7C2] text-[#1E5F8A]"
                        />
                        <Brain className="w-3 h-3 text-[#1E5F8A]" />
                        推論
                      </label>
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={useSearchForAdvice}
                          onChange={(e) =>
                            setUseSearchForAdvice(e.target.checked)
                          }
                          className="w-3 h-3 rounded border-[#C7C7C2] text-[#1E5F8A]"
                        />
                        <Globe className="w-3 h-3 text-[#1E5F8A]" />
                        検索
                      </label>
                    </div>
                    <button
                      type="submit"
                      disabled={isAdvising}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1E5F8A] hover:bg-[#164A6D] disabled:opacity-50 text-white text-[11px] font-medium"
                    >
                      {isAdvising ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Send className="w-3 h-3" />
                      )}
                      {concernInput.trim() ? '相談' : '診断'}
                    </button>
                  </div>
                </form>
              </div>

              {latestAdvice ? (
                <div className="space-y-2.5">
                  <div className="rounded-lg border border-[#BDD5E8] bg-white p-2.5 space-y-1.5 shadow-2xs">
                    <div className="flex items-center justify-between gap-2 text-[10.5px]">
                      <span className="inline-flex items-center gap-1 font-semibold text-[#154363]">
                        <MessageCircleHeart className="w-3.5 h-3.5 text-[#1E5F8A]" />
                        診断
                      </span>
                      <div className="flex items-center gap-1">
                        {latestAdvice.model && (
                          <span className="px-1.5 py-0.5 rounded bg-[#F7F7F5] text-[#5F5E5B] border border-[#E9E9E7] text-[10px]">
                            {latestAdvice.model}
                          </span>
                        )}
                        {latestAdvice.usedSearch && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]">
                            検索済
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-[#2F3437] leading-relaxed">
                      {latestAdvice.empathyAndDiagnosis}
                    </p>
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
                          推論・検索クエリ
                        </button>
                        {showReasoningId === latestAdvice.id && (
                          <div className="mt-1.5 space-y-1 rounded bg-[#F7F7F5] border border-[#E9E9E7] p-2 text-[10.5px] text-[#5F5E5B]">
                            {latestAdvice.searchQueries &&
                              latestAdvice.searchQueries.length > 0 && (
                                <div>
                                  検索: {latestAdvice.searchQueries.join(' / ')}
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

                  {latestAdvice.items.map((item) => {
                    const meta =
                      ADVICE_CATEGORY_META[item.category] ??
                      ADVICE_CATEGORY_META.direction;
                    return (
                      <div
                        key={item.id}
                        className="rounded-lg border border-[#E9E9E7] bg-white p-2.5 space-y-1.5 shadow-2xs"
                      >
                        <span
                          className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded-full border ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                        <div className="text-xs font-semibold text-[#2F3437]">
                          {item.title}
                        </div>
                        <p className="text-[11.5px] text-[#2F3437] leading-relaxed">
                          {item.advice}
                        </p>
                        {item.rationale && (
                          <div className="rounded bg-[#F7F7F5] px-2 py-1 text-[10.5px] text-[#5F5E5B]">
                            {item.rationale}
                          </div>
                        )}
                        {item.suggestedMemoMarkdown && (
                          <div className="space-y-1 pt-0.5">
                            <div className="rounded bg-[#F5F9FC] border border-[#DCEAF5] p-2 text-[11px] text-[#154363] whitespace-pre-wrap">
                              {item.suggestedMemoMarkdown}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                onInsertSnippet(item.suggestedMemoMarkdown!)
                              }
                              className="w-full inline-flex items-center justify-center gap-1 py-1 px-2 rounded text-[11px] font-medium bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[#1E5F8A]"
                            >
                              <PlusCircle className="w-3 h-3" />
                              メモに反映
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {latestAdvice.sources.length > 0 && (
                    <div className="rounded-lg border border-[#E9E9E7] bg-white p-2 space-y-1">
                      <div className="text-[10.5px] font-semibold text-[#5F5E5B]">
                        出典 ({latestAdvice.sources.length})
                      </div>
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
                  )}

                  {latestAdvice.followUpQuestions.length > 0 && (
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
                          className="w-full text-left text-[11px] px-2.5 py-1.5 rounded border border-amber-200 bg-amber-50/60 hover:bg-amber-50 text-[#2F3437]"
                        >
                          ？ {q}
                        </button>
                      ))}
                    </div>
                  )}

                  {adviceHistory.length > 1 && (
                    <div className="pt-1">
                      <div className="flex items-center justify-between text-[10.5px]">
                        <button
                          type="button"
                          onClick={() => setShowPastAdvices((v) => !v)}
                          className="inline-flex items-center gap-1 text-[#5F5E5B] hover:text-[#2F3437]"
                        >
                          {showPastAdvices ? (
                            <ChevronDown className="w-3 h-3" />
                          ) : (
                            <ChevronRight className="w-3 h-3" />
                          )}
                          履歴 ({adviceHistory.length - 1})
                        </button>
                        <button
                          type="button"
                          onClick={onClearAdviceHistory}
                          className="text-[#9B9A97] hover:text-rose-600"
                        >
                          クリア
                        </button>
                      </div>
                      {showPastAdvices && (
                        <div className="mt-1.5 space-y-1.5">
                          {adviceHistory.slice(1).map((hist) => (
                            <div
                              key={hist.id}
                              className="rounded border border-[#E9E9E7] bg-white p-2 text-[11px]"
                            >
                              <div className="font-semibold text-[#2F3437]">
                                {hist.concern}
                              </div>
                              <p className="text-[#5F5E5B]">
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
                <div className="rounded-lg border border-dashed border-[#E9E9E7] bg-white p-3 text-xs text-[#787774]">
                  相談内容を入力するか「診断」を押してください。
                </div>
              )}
            </>
          )}

          {/* TAB 2: STRUCTURE & GOAL (MEMO) OR STYLE & TARGET (PROSE) */}
          {activeTab === 'structure' && (
            <>
              {isProse ? (
                <div className="space-y-2.5">
                  <div className="rounded-lg border border-[#DCEAF5] bg-[#F5F9FC] p-2.5 space-y-1.5">
                    <div className="text-[11px] font-semibold text-[#154363]">
                      ターゲット文体・目的
                    </div>
                    <select
                      aria-label="ターゲット文体・目的"
                      value={doc.writingStyle}
                      onChange={(e) =>
                        onChangeWritingStyle(e.target.value as WritingStyle)
                      }
                      className="w-full rounded border border-[#BDD5E8] bg-white px-2 py-1 text-xs text-[#2F3437]"
                    >
                      {WRITING_STYLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <ProseStylePanel
                    editorMode={doc.editorMode}
                    writingStyle={doc.writingStyle}
                    styleProfile={doc.styleProfile}
                    isConvertingProse={isConvertingProse}
                    isRestructuring={isRestructuring}
                    hasProseBlocks={hasProseBlocks}
                    onChangeStyleProfile={onChangeStyleProfile}
                    onApplyStyleConversion={onApplyStyleConversion}
                    onGenerateProse={onGenerateProse}
                    onSwitchToMemo={onSwitchToMemo}
                    onSwitchToProseAndGenerate={onSwitchToProseAndGenerate}
                  />
                </div>
              ) : (
                <>
                  {/* Detailed Memo Goal */}
                  <div className="rounded-lg border border-[#DCEAF5] bg-[#F5F9FC] p-2.5 space-y-2">
                    <div className="flex items-center gap-1 text-[11px] font-semibold text-[#154363]">
                      <Target className="w-3.5 h-3.5 text-[#1E5F8A]" />
                      詳細ゴール設定
                    </div>
                    <select
                      aria-label="詳細ゴールプリセット"
                      value={currentGoal.preset}
                      onChange={(e) =>
                        onUpdateGoal({
                          ...currentGoal,
                          preset: e.target.value as MemoGoalPreset,
                        })
                      }
                      className="w-full rounded border border-[#BDD5E8] bg-white px-2 py-1 text-xs text-[#2F3437]"
                    >
                      {MEMO_GOAL_PRESETS.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    <textarea
                      rows={2}
                      value={currentGoal.customText}
                      onChange={(e) =>
                        onUpdateGoal({
                          ...currentGoal,
                          customText: e.target.value,
                        })
                      }
                      placeholder={goalMeta.placeholder}
                      className="w-full rounded border border-[#E9E9E7] bg-white px-2 py-1.5 text-xs text-[#2F3437] resize-y"
                    />
                    {doc.analysis?.evaluatedCriteriaNote && (
                      <div className="text-[10px] text-[#1E5F8A]">
                        {doc.analysis.evaluatedCriteriaNote}
                      </div>
                    )}
                  </div>

                  {/* Restructure Controls */}
                  <div className="rounded-lg border border-[#E9E9E7] bg-white p-2.5 space-y-2">
                    <button
                      type="button"
                      onClick={onRestructureNow}
                      disabled={isRestructuring || isAnalyzing}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-medium bg-[#1E5F8A] hover:bg-[#164A6D] disabled:opacity-50 text-white"
                    >
                      {isRestructuring ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Wand2 className="w-3.5 h-3.5" />
                      )}
                      {isRestructuring
                        ? '構造化中…'
                        : '文章全体を見直して構造化'}
                    </button>
                    {doc.lastRestructureSnapshot && (
                      <button
                        type="button"
                        onClick={onUndoRestructure}
                        className="w-full inline-flex items-center justify-center gap-1 py-1 px-2 rounded-md text-xs font-medium border border-[#E9E9E7] bg-white hover:bg-[#F7F7F5] text-[#2F3437]"
                      >
                        <RotateCcw className="w-3 h-3" />
                        直前の見直しを戻す
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onOpenBrainstorm}
                      className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-medium border border-[#BDD5E8] bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[#1E5F8A]"
                    >
                      <Lightbulb className="w-3.5 h-3.5" />
                      構成ボードで章立てを設計
                    </button>
                  </div>

                  {doc.analysis ? (
                    <>
                      <div className="rounded-lg border border-[#E9E9E7] bg-white p-2.5 space-y-1">
                        <div className="text-[11px] font-semibold text-[#5F5E5B]">
                          要約
                        </div>
                        <p className="text-xs text-[#2F3437] leading-relaxed">
                          {doc.analysis.summary}
                        </p>
                      </div>

                      <div className="rounded-lg border border-[#E9E9E7] bg-white p-2.5 space-y-2">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-semibold text-[#2F3437]">
                            AI構成・目次案
                          </span>
                          <span className="text-[#787774]">
                            {doc.analysis.suggestedToc.length}件
                          </span>
                        </div>
                        <div className="space-y-1">
                          {doc.analysis.suggestedToc.map((item, idx) => (
                            <div
                              key={`${item.title}-${idx}`}
                              className={`rounded border border-[#EFEFED] bg-[#FAFAFA] px-2 py-1 text-xs ${
                                item.level === 3 ? 'ml-3' : ''
                              }`}
                            >
                              <span className="text-[10px] font-mono text-[#1E5F8A] mr-1">
                                H{item.level}
                              </span>
                              {item.title}
                            </div>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={onApplyToc}
                          className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md text-xs font-medium bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[#1E5F8A]"
                        >
                          <ListTree className="w-3.5 h-3.5" />
                          目次案で再構築
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="rounded-lg border border-dashed border-[#E9E9E7] bg-white p-3 text-xs text-[#787774]">
                      「再分析」を押すと目次案を生成します。
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {/* TAB 3: MISSING ELEMENTS & CONCRETE EXAMPLES */}
          {activeTab === 'missing' && (
            <>
              {isAnalyzing && (
                <div className="flex items-center gap-2 rounded-lg bg-[#EDF4F9] px-3 py-2 text-xs text-[#1E5F8A]">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  充足度を分析中…
                </div>
              )}

              {doc.analysis ? (
                <>
                  <div className="rounded-lg border border-[#E9E9E7] bg-white p-2.5 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#2F3437]">
                        充足度 ({goalMeta.shortLabel})
                      </span>
                      <span className="font-bold text-[#1E5F8A] tabular-nums">
                        {doc.analysis.completenessScore}%
                      </span>
                    </div>
                    <div className="h-1.5 bg-[#EFEFED] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#1E5F8A] rounded-full transition-all duration-300"
                        style={{ width: `${doc.analysis.completenessScore}%` }}
                      />
                    </div>
                    {doc.analysis.categoryScores &&
                      doc.analysis.categoryScores.length > 0 && (
                        <div className="pt-1.5 border-t border-[#F0F0EE] grid grid-cols-2 gap-x-3 gap-y-1">
                          {doc.analysis.categoryScores.map((cs) => {
                            if (cs.notRequired) {
                              return (
                                <div
                                  key={cs.category}
                                  className="flex items-center justify-between text-[10px] text-[#9B9A97]"
                                >
                                  <span className="truncate">{cs.label}</span>
                                  <span>対象外</span>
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
                                  <span className="font-semibold tabular-nums">
                                    {cs.score}
                                  </span>
                                </div>
                                <div className="h-1 bg-[#EFEFED] rounded-full overflow-hidden">
                                  <div
                                    className={`h-full rounded-full ${barColor}`}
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

                  {doc.analysis.missingElements.map((item) => {
                    const cat = CATEGORY_LABELS[item.category] ?? {
                      label: item.category,
                      badgeClass: 'bg-gray-100 text-gray-700 border-gray-200',
                    };
                    return (
                      <div
                        key={item.id}
                        className="rounded-lg border border-[#E9E9E7] bg-white p-2.5 space-y-1.5 shadow-2xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${cat.badgeClass}`}
                          >
                            {cat.label}
                          </span>
                          <div className="flex items-center gap-1">
                            {item.targetBlockId && (
                              <button
                                type="button"
                                onClick={() => onJumpToBlock(item.targetBlockId!)}
                                className="text-[10px] text-[#787774] hover:text-[#1E5F8A]"
                              >
                                該当箇所
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onDismissMissing(item.id)}
                              className="p-0.5 rounded text-[#9B9A97] hover:text-[#2F3437]"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <div className="text-xs font-semibold text-[#2F3437]">
                          {item.title}
                        </div>
                        <p className="text-[11px] text-[#5F5E5B]">
                          {item.description}
                        </p>
                        <div className="rounded bg-[#F7F7F5] border border-[#E9E9E7] p-2 text-[11px] text-[#37352F] whitespace-pre-wrap">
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
                          className="w-full inline-flex items-center justify-center gap-1 py-1 px-2 rounded text-[11px] font-medium bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[#1E5F8A]"
                        >
                          <PlusCircle className="w-3 h-3" />
                          挿入
                        </button>
                      </div>
                    );
                  })}
                </>
              ) : (
                <div className="rounded-lg border border-dashed border-[#E9E9E7] bg-white p-3 text-xs text-[#787774]">
                  ブロックを確定するか「再分析」を押すと不足要素を提案します。
                </div>
              )}

              {/* Integrated Research & Example Supplement */}
              <div className="pt-2 border-t border-[#E9E9E7] space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#2F3437]">
                  <BookOpen className="w-3.5 h-3.5 text-[#1E5F8A]" />
                  追加要素・具体例 ({doc.examples.length})
                </div>

                <form onSubmit={handleResearchSubmit} className="flex gap-1.5">
                  <input
                    type="text"
                    value={customQuery}
                    onChange={(e) => setCustomQuery(e.target.value)}
                    placeholder="調査トピック（任意）"
                    className="flex-1 min-w-0 rounded-md border border-[#E9E9E7] bg-white px-2.5 py-1 text-xs text-[#2F3437] placeholder:text-[#9B9A97] focus:outline-none focus:ring-1 focus:ring-[#1E5F8A]"
                  />
                  <button
                    type="submit"
                    disabled={isResearching}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1E5F8A] hover:bg-[#164A6D] disabled:opacity-50 text-white text-xs font-medium shrink-0"
                  >
                    {isResearching ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Search className="w-3 h-3" />
                    )}
                    調査
                  </button>
                </form>

                {resolvedExamples.map(({ ex, afterBlockId, sectionLabel }) => (
                  <div
                    key={ex.id}
                    onMouseEnter={() => setHoveredExampleId(ex.id)}
                    onMouseLeave={() => setHoveredExampleId(null)}
                    className="rounded-lg border border-[#E9E9E7] bg-white p-2.5 space-y-1.5 shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-semibold text-[#2F3437]">
                        {ex.title}
                      </div>
                      <button
                        type="button"
                        onClick={() => onDismissExample(ex.id)}
                        className="p-0.5 rounded text-[#9B9A97] hover:text-[#2F3437]"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                    <p className="text-[11px] text-[#5F5E5B]">{ex.summary}</p>
                    <div className="flex items-center justify-between gap-1 text-[10.5px] text-[#154363] bg-[#F5F9FC] rounded px-2 py-1">
                      <span className="inline-flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 text-[#1E5F8A] shrink-0" />
                        {sectionLabel}
                      </span>
                      {sectionTargetOptions.length > 0 && (
                        <select
                          aria-label="挿入先"
                          value={afterBlockId ?? ''}
                          onChange={(e) =>
                            setOverrideTargets((prev) => ({
                              ...prev,
                              [ex.id]: e.target.value,
                            }))
                          }
                          className="rounded border border-[#DCEAF5] bg-white px-1 py-0.5 text-[10px]"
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
                    <div className="rounded bg-[#F7F6F3] border border-[#E9E9E7] p-2 text-[11px] whitespace-pre-wrap">
                      {ex.markdownSnippet}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onInsertSnippet(
                          ex.markdownSnippet,
                          afterBlockId ?? undefined
                        );
                        onDismissExample(ex.id);
                      }}
                      className="w-full inline-flex items-center justify-center gap-1 py-1 px-2 rounded text-[11px] font-medium bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[#1E5F8A]"
                    >
                      <PlusCircle className="w-3 h-3" />
                      挿入
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}

          {/* TAB 4: EDIT REASONS */}
          {activeTab === 'reasons' && (
            <>
              {doc.editLogs.length === 0 ? (
                <div className="rounded-lg border border-dashed border-[#E9E9E7] bg-white p-3 text-xs text-[#787774]">
                  まだAI整形履歴はありません。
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
                      className="rounded-lg border border-[#E9E9E7] bg-white p-2.5 space-y-1.5 shadow-2xs"
                    >
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="px-1.5 py-0.5 rounded bg-[#EDF4F9] text-[#1E5F8A] font-semibold">
                          {log.mode === 'gemini' ? 'Gemini' : 'デモAI'}
                        </span>
                        {currentBlock && (
                          <button
                            type="button"
                            onClick={() => onJumpToBlock(log.blockId)}
                            className="inline-flex items-center gap-0.5 text-[#787774] hover:text-[#1E5F8A]"
                          >
                            該当箇所
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                      <p className="text-xs font-medium text-[#2F3437]">
                        {log.editReason}
                      </p>
                      <div className="space-y-1 text-[11px]">
                        <div className="rounded bg-rose-50/70 px-2 py-1 text-[#5F5E5B]">
                          <span className="font-semibold text-rose-700 mr-1">
                            元:
                          </span>
                          {log.beforeText}
                        </div>
                        <div className="rounded bg-emerald-50/70 px-2 py-1 text-[#2F3437]">
                          <span className="font-semibold text-emerald-700 mr-1">
                            後:
                          </span>
                          {log.afterText}
                        </div>
                      </div>
                      {canRevert && (
                        <div className="flex justify-end">
                          <button
                            type="button"
                            onClick={() => onRevertBlock(log.blockId)}
                            className="inline-flex items-center gap-1 text-[10.5px] text-[#787774] hover:text-[#2F3437] px-2 py-0.5 rounded border border-[#E9E9E7]"
                          >
                            <RotateCcw className="w-3 h-3" />
                            戻す
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </>
          )}
        </div>
      )}
    </aside>
  );
};
