import React, { useMemo, useState } from 'react';
import {
  Check,
  Compass,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  Plus,
  PlusCircle,
  Sparkles,
  X,
} from 'lucide-react';
import { getActiveDocBlocks } from '../hooks/useDocuments';
import type { BrainstormMode, DocumentData } from '../types/editor';

interface BrainstormModalProps {
  doc: DocumentData;
  isBrainstorming: boolean;
  onGenerateBrainstorm: (
    topic: string,
    goal: string,
    mode: BrainstormMode
  ) => void;
  onInsertSnippet: (snippet: string, afterBlockId?: string) => void;
  onSwitchToAdviceChat?: () => void;
  onClose: () => void;
}

const PRESET_PROMPTS: Record<BrainstormMode, string[]> = {
  starter: [
    'テーマの全体章立てを作る',
    '研究の問い(RQ)と仮説を整理',
    'ゼミ発表・レポートの構成案',
  ],
  unstuck: [
    '新しい章・セクション案を広げる',
    '比較軸・論点のバリエーションを増やす',
    '反論・検証観点のチェックリストを作る',
    '導入〜結論までの不足パートを補う',
  ],
};

export const BrainstormModal: React.FC<BrainstormModalProps> = ({
  doc,
  isBrainstorming,
  onGenerateBrainstorm,
  onInsertSnippet,
  onSwitchToAdviceChat,
  onClose,
}) => {
  const nonEmptyCount = useMemo(
    () =>
      getActiveDocBlocks(doc).filter(
        (b) => b.content.trim().length > 0 && b.type !== 'divider'
      ).length,
    [doc]
  );

  const [mode, setMode] = useState<BrainstormMode>(() =>
    doc.brainstormOutline?.brainstormMode ??
    (nonEmptyCount >= 2 ? 'unstuck' : 'starter')
  );
  const [topic, setTopic] = useState('');
  const [goal, setGoal] = useState('');
  const [insertedKeys, setInsertedKeys] = useState<Record<string, boolean>>({});

  const outline = doc.brainstormOutline ?? null;

  const markInserted = (key: string) => {
    setInsertedKeys((prev) => ({ ...prev, [key]: true }));
    window.setTimeout(() => {
      setInsertedKeys((prev) => {
        if (!prev[key]) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }, 1800);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onGenerateBrainstorm(topic.trim() || doc.title, goal.trim(), mode);
  };

  const handleInsertAllSections = () => {
    if (!outline || outline.sections.length === 0) return;
    const fullSnippet = outline.sections
      .map((sec) => {
        const hp = sec.level === 3 ? '###' : '##';
        return [
          `${hp} ${sec.title}`,
          ...sec.starterBullets.map((b) => `- ${b}`),
        ].join('\n');
      })
      .join('\n\n');
    onInsertSnippet(fullSnippet);
    markInserted('all');
  };

  return (
    <div
      data-ignore-global-undo="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 backdrop-blur-[1px] p-4"
    >
      <div className="w-full max-w-4xl max-h-[86vh] bg-white rounded-xl border border-[#E9E9E7] shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3 border-b border-[#E9E9E7] flex items-center justify-between gap-2 bg-white">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center">
              <Lightbulb className="w-4 h-4 text-amber-600" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-[#2F3437]">
                  ブレスト・構成ボード
                </h2>
                <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#EDF4F9] text-[#1E5F8A] border border-[#BDD5E8]">
                  {mode === 'unstuck' ? '既存メモから展開案' : '白紙から章立て'}
                </span>
              </div>
              <p className="text-[11px] text-[#787774]">
                章立て（H2/H3）と発散アイデアを一覧設計して本文へ挿入します（個別の迷い・Web調査は右下の「相談チャット」が便利です）
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onSwitchToAdviceChat && (
              <button
                type="button"
                onClick={onSwitchToAdviceChat}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#BDD5E8] bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[#1E5F8A] text-[11px] font-medium"
              >
                <Compass className="w-3.5 h-3.5" />
                相談チャットへ切替
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="閉じる"
              className="p-1.5 rounded-md text-[#787774] hover:bg-[#F7F7F5]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 2-Column Body */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[310px_1fr] overflow-hidden">
          {/* Left Consultation Form */}
          <div className="border-b md:border-b-0 md:border-r border-[#E9E9E7] bg-[#FBFBFA] p-4 overflow-y-auto space-y-3.5">
            {/* Mode Switch */}
            <div className="grid grid-cols-2 rounded-lg border border-[#E9E9E7] bg-white p-0.5 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setMode('starter')}
                className={`py-1.5 px-2 rounded-md transition-colors ${
                  mode === 'starter'
                    ? 'bg-[#EDF4F9] text-[#1E5F8A] font-semibold'
                    : 'text-[#5F5E5B] hover:text-[#2F3437]'
                }`}
              >
                白紙から章立て
              </button>
              <button
                type="button"
                onClick={() => setMode('unstuck')}
                className={`py-1.5 px-2 rounded-md transition-colors ${
                  mode === 'unstuck'
                    ? 'bg-[#EDF4F9] text-[#1E5F8A] font-semibold'
                    : 'text-[#5F5E5B] hover:text-[#2F3437]'
                }`}
              >
                既存メモから展開案
              </button>
            </div>

            <div className="flex items-center justify-between text-[11px] px-2.5 py-1.5 rounded-md bg-white border border-[#E9E9E7] text-[#5F5E5B]">
              <span>現在の本文コンテキスト</span>
              <span className="font-semibold text-[#1E5F8A]">
                {nonEmptyCount} ブロック参照
              </span>
            </div>

            {/* Quick Prompt Presets */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-medium text-[#5F5E5B]">
                発散テーマ例（クリックで入力）
              </div>
              <div className="flex flex-wrap gap-1.5">
                {PRESET_PROMPTS[mode].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() =>
                      setTopic((curr) =>
                        curr.trim() ? `${curr.trim()}／${preset}` : preset
                      )
                    }
                    className="text-left text-[11px] px-2 py-1 rounded-md border border-[#E9E9E7] bg-white hover:bg-[#EDF4F9] hover:border-[#BDD5E8] hover:text-[#1E5F8A] text-[#37352F] transition-colors"
                  >
                    + {preset}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSubmit} className="space-y-2.5">
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-[#2F3437]">
                  {mode === 'unstuck'
                    ? '広げたい展開・追加したい章のイメージ'
                    : '書きたいテーマ・入れたい要素'}
                </label>
                <textarea
                  rows={4}
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder={
                    mode === 'unstuck'
                      ? '例: 比較実験・リスク対策の章を増やしたい、別の切り口から考察を広げたい'
                      : `例: ${doc.title || '研究テーマ'} の背景・比較軸・評価方法を整理したい`
                  }
                  className="w-full rounded-lg border border-[#E9E9E7] bg-white px-2.5 py-2 text-xs text-[#2F3437] placeholder:text-[#9B9A97] focus:outline-none focus:ring-1 focus:ring-[#1E5F8A] resize-none leading-relaxed"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-medium text-[#5F5E5B]">
                  目的・提出先・読者（任意）
                </label>
                <input
                  type="text"
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder="例: ゼミの中間発表、指導教員への相談"
                  className="w-full rounded-md border border-[#E9E9E7] bg-white px-2.5 py-1.5 text-xs text-[#2F3437] placeholder:text-[#9B9A97] focus:outline-none focus:ring-1 focus:ring-[#1E5F8A]"
                />
              </div>

              <button
                type="submit"
                disabled={isBrainstorming}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-[#BDD5E8] bg-[#EDF4F9] hover:bg-[#DCEAF5] disabled:opacity-50 text-[#1E5F8A] text-xs font-semibold transition-colors"
              >
                {isBrainstorming ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                <span>
                  {isBrainstorming
                    ? '章立て・展開案を生成中...'
                    : mode === 'unstuck'
                      ? '既存メモから展開案を生成'
                      : 'ゼロから章立てを生成'}
                </span>
              </button>
            </form>
          </div>

          {/* Right Idea & Outline Board */}
          <div className="p-5 overflow-y-auto space-y-4 bg-white">
            {outline ? (
              <>
                {/* Summary + Bulk Insert */}
                <div className="rounded-lg border border-[#BDD5E8] bg-[#F5F9FC] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#154363]">
                      <Compass className="w-3.5 h-3.5 text-[#1E5F8A]" />
                      {outline.brainstormMode === 'unstuck'
                        ? '行き詰まり突破の方向性'
                        : '構成・書き出し方針'}
                    </span>
                    <button
                      type="button"
                      onClick={handleInsertAllSections}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#BDD5E8] bg-white hover:bg-[#EDF4F9] text-[#1E5F8A] text-[11px] font-medium transition-colors"
                    >
                      {insertedKeys.all ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-600" />
                          <span>すべて挿入済</span>
                        </>
                      ) : (
                        <>
                          <PlusCircle className="w-3 h-3" />
                          <span>全提案を本文へ挿入</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-xs text-[#2F3437] leading-relaxed">
                    {outline.themeSummary}
                  </p>
                </div>

                {/* Brainstorm Angles */}
                {outline.brainstormAngles.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[#2F3437]">
                      発想の切り口・アイデアの種
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {outline.brainstormAngles.map((angle, idx) => {
                        const key = `angle-${idx}`;
                        return (
                          <div
                            key={key}
                            className="rounded-lg border border-[#E9E9E7] bg-[#FBFBFA] p-2.5 flex items-start justify-between gap-2"
                          >
                            <span className="text-[11px] text-[#37352F] leading-relaxed">
                              {angle}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                onInsertSnippet(`- ${angle}`);
                                markInserted(key);
                              }}
                              title="箇条書きメモとして本文へ追加"
                              className="shrink-0 inline-flex items-center gap-0.5 px-2 py-0.5 rounded border border-[#E9E9E7] bg-white hover:bg-[#EDF4F9] hover:border-[#BDD5E8] text-[10px] font-medium text-[#1E5F8A]"
                            >
                              {insertedKeys[key] ? (
                                <>
                                  <Check className="w-2.5 h-2.5 text-emerald-600" />
                                  追加
                                </>
                              ) : (
                                <>
                                  <Plus className="w-2.5 h-2.5" />
                                  メモ
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Proposed Sections */}
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-[#2F3437]">
                    章立て・掘り下げメモ案
                  </div>
                  {outline.sections.map((sec, idx) => {
                    const key = `sec-${idx}`;
                    const hp = sec.level === 3 ? '###' : '##';
                    const snippet = [
                      `${hp} ${sec.title}`,
                      ...sec.starterBullets.map((b) => `- ${b}`),
                    ].join('\n');
                    return (
                      <div
                        key={`${sec.title}-${idx}`}
                        className="rounded-lg border border-[#E9E9E7] bg-white p-3 space-y-2 shadow-2xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#EDF4F9] text-[#1E5F8A]">
                              H{sec.level}
                            </span>
                            <span className="text-xs font-semibold text-[#2F3437]">
                              {sec.title}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              onInsertSnippet(snippet);
                              markInserted(key);
                            }}
                            className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded border border-[#BDD5E8] bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[#1E5F8A] text-[11px] font-medium transition-colors"
                          >
                            {insertedKeys[key] ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-600" />
                                挿入済
                              </>
                            ) : (
                              <>
                                <MessageSquarePlus className="w-3 h-3" />
                                本文へ挿入
                              </>
                            )}
                          </button>
                        </div>

                        {sec.guidingQuestions.length > 0 && (
                          <div className="rounded-md border border-amber-200/80 bg-amber-50/60 px-2.5 py-1.5 space-y-0.5 text-[11px] text-amber-900">
                            {sec.guidingQuestions.map((q, qi) => (
                              <div key={qi}>？ {q}</div>
                            ))}
                          </div>
                        )}

                        {sec.starterBullets.length > 0 && (
                          <ul className="space-y-1 text-xs text-[#5F5E5B] pl-1">
                            {sec.starterBullets.map((b, bi) => (
                              <li key={bi}>・{b}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="h-full min-h-[260px] rounded-xl border border-dashed border-[#DFDFDC] bg-[#FBFBFA] p-6 flex flex-col items-center justify-center text-center space-y-2">
                <Lightbulb className="w-7 h-7 text-amber-500" />
                <div className="text-xs font-semibold text-[#2F3437]">
                  左側のフォームから章立て（H2/H3）と発散案を生成できます
                </div>
                <p className="text-[11px] text-[#787774] max-w-md leading-relaxed">
                  「白紙から章立て」では全体の骨格と各章の問いかけを一括作成し、「既存メモから展開案」では現在の本文を踏まえた追加セクションや発想の切り口を生成します。個別の悩み相談・Web検索は右下の「相談チャット」をご利用ください。
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
