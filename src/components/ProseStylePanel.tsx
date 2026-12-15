import React from 'react';
import {
  ArrowLeft,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { EditorMode, StyleProfile, WritingStyle } from '../types/editor';
import {
  ENDING_STYLE_OPTIONS,
  PUNCTUATION_OPTIONS,
  STYLE_SLIDER_DEFS,
  getDefaultStyleProfile,
} from '../utils/styleProfile';

interface ProseStylePanelProps {
  editorMode: EditorMode;
  writingStyle: WritingStyle;
  styleProfile: StyleProfile;
  isConvertingProse: boolean;
  isRestructuring: boolean;
  hasProseBlocks: boolean;
  onChangeStyleProfile: (next: StyleProfile) => void;
  onApplyStyleConversion: (profile: StyleProfile) => void;
  onGenerateProse: (force?: boolean) => void;
  onSwitchToMemo: () => void;
  onSwitchToProseAndGenerate: () => void;
}

export const ProseStylePanel: React.FC<ProseStylePanelProps> = ({
  editorMode,
  writingStyle,
  styleProfile,
  isConvertingProse,
  isRestructuring,
  hasProseBlocks,
  onChangeStyleProfile,
  onApplyStyleConversion,
  onGenerateProse,
  onSwitchToMemo,
  onSwitchToProseAndGenerate,
}) => {
  const isBusy = isConvertingProse || isRestructuring;

  return (
    <div className="space-y-2.5">
      {/* Compact Header + Reset */}
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#787774]">
          書体・文体パラメータ
        </span>
        <button
          type="button"
          onClick={() =>
            onChangeStyleProfile(getDefaultStyleProfile(writingStyle))
          }
          title="現在の執筆モードの既定値に戻す"
          aria-label="既定値に戻す"
          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] text-[#787774] hover:text-[#1E5F8A] hover:bg-[#EFEFED] transition-colors"
        >
          <RotateCcw className="w-3 h-3" />
          <span>既定</span>
        </button>
      </div>

      {/* Unified Compact Card: 5 Flat Bar Sliders */}
      <div className="rounded-lg border border-[#E9E9E7] bg-white px-2.5 py-1 divide-y divide-[#F2F2EF] shadow-2xs">
        {STYLE_SLIDER_DEFS.map((slider) => {
          const value = styleProfile[slider.key];
          const fillPct = (value / 5) * 100;
          return (
            <div
              key={slider.key}
              title={slider.levelLabels[value]}
              className="py-2 space-y-1"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-medium text-[#2F3437] truncate">
                  {slider.title}
                </span>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#EDF4F9] text-[#1E5F8A] shrink-0">
                  {slider.shortLabels[value]}
                </span>
              </div>

              {/* Simple flat progress-style bar slider without large circular thumb */}
              <div className="relative py-1 group">
                <div className="h-1.5 w-full bg-[#EFEFED] rounded-full overflow-hidden group-focus-within:ring-1 group-focus-within:ring-[#1E5F8A]">
                  <div
                    className="h-full bg-[#1E5F8A] rounded-full transition-all duration-150"
                    style={{ width: `${fillPct}%` }}
                  />
                </div>
                <input
                  type="range"
                  min={1}
                  max={5}
                  step={1}
                  aria-label={slider.title}
                  value={value}
                  onChange={(e) => {
                    const num = Number(e.target.value) as 1 | 2 | 3 | 4 | 5;
                    onChangeStyleProfile({
                      ...styleProfile,
                      [slider.key]: num,
                    });
                  }}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </div>

              <div className="flex items-center justify-between text-[10px] text-[#9B9A97]">
                <span>{slider.leftLabel}</span>
                <span>{slider.rightLabel}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Unified Compact Card: Ending Style + Punctuation Rules */}
      <div className="rounded-lg border border-[#E9E9E7] bg-white p-2.5 space-y-2.5 shadow-2xs">
        <div className="space-y-1">
          <div className="text-[11px] font-medium text-[#2F3437]">
            文末スタイル
          </div>
          <div className="grid grid-cols-2 gap-1">
            {ENDING_STYLE_OPTIONS.map((opt) => {
              const selected = styleProfile.endingStyle === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  title={opt.label}
                  aria-pressed={selected}
                  onClick={() =>
                    onChangeStyleProfile({
                      ...styleProfile,
                      endingStyle: opt.value,
                    })
                  }
                  className={`px-1.5 py-1 rounded border text-[11px] truncate transition-colors ${
                    selected
                      ? 'bg-[#EDF4F9] border-[#BDD5E8] text-[#1E5F8A] font-semibold'
                      : 'bg-[#FBFBFA] border-[#E9E9E7] text-[#5F5E5B] hover:bg-[#EFEFED] hover:text-[#2F3437]'
                  }`}
                >
                  {opt.shortLabel}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1 pt-2 border-t border-[#F2F2EF]">
          <div className="text-[11px] font-medium text-[#2F3437]">
            句読点ルール
          </div>
          <div className="grid grid-cols-3 gap-1">
            {PUNCTUATION_OPTIONS.map((opt) => {
              const selected = styleProfile.punctuation === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  title={opt.label}
                  aria-pressed={selected}
                  onClick={() =>
                    onChangeStyleProfile({
                      ...styleProfile,
                      punctuation: opt.value,
                    })
                  }
                  className={`px-1.5 py-1 rounded border text-[11px] truncate transition-colors ${
                    selected
                      ? 'bg-[#EDF4F9] border-[#BDD5E8] text-[#1E5F8A] font-semibold'
                      : 'bg-[#FBFBFA] border-[#E9E9E7] text-[#5F5E5B] hover:bg-[#EFEFED] hover:text-[#2F3437]'
                  }`}
                >
                  {opt.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Pale-Accented Action Buttons Matching Other Panels */}
      <div className="space-y-1.5">
        {editorMode === 'prose' && hasProseBlocks ? (
          <>
            <button
              type="button"
              onClick={() => onApplyStyleConversion(styleProfile)}
              disabled={isBusy}
              className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md border border-[#BDD5E8] bg-[#EDF4F9] hover:bg-[#DCEAF5] disabled:opacity-50 text-[#1E5F8A] text-xs font-medium transition-colors"
            >
              {isRestructuring ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>この設定で文章変換</span>
            </button>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onGenerateProse(true)}
                disabled={isBusy}
                title="メモから文章を再生成"
                className="inline-flex items-center justify-center gap-1 py-1 px-2 rounded-md border border-[#E9E9E7] bg-white hover:bg-[#EFEFED] disabled:opacity-50 text-[#2F3437] text-[11px] font-medium transition-colors"
              >
                {isConvertingProse ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <RefreshCw className="w-3 h-3" />
                )}
                <span>再生成</span>
              </button>
              <button
                type="button"
                onClick={onSwitchToMemo}
                className="inline-flex items-center justify-center gap-1 py-1 px-2 rounded-md border border-[#E9E9E7] bg-white hover:bg-[#EFEFED] text-[#2F3437] text-[11px] font-medium transition-colors"
              >
                <ArrowLeft className="w-3 h-3" />
                <span>メモへ</span>
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            onClick={onSwitchToProseAndGenerate}
            disabled={isBusy}
            className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-md border border-[#BDD5E8] bg-[#EDF4F9] hover:bg-[#DCEAF5] disabled:opacity-50 text-[#1E5F8A] text-xs font-medium transition-colors"
          >
            {isConvertingProse ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>この設定で文章を生成</span>
          </button>
        )}
      </div>
    </div>
  );
};
