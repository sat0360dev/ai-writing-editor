import React from 'react';
import {
  CheckCircle2,
  Clock,
  FileOutput,
  FileText,
  List,
  Loader2,
  Mic,
  PanelLeft,
  PanelRight,
  Redo2,
  RefreshCw,
  Settings,
  Undo2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import type { RpmWaitInfo } from '../hooks/useAiSyncQueue';
import type { EditorMode, EditorSettings, WritingStyle } from '../types/editor';
import { WRITING_STYLE_OPTIONS } from '../utils/styleProfile';

interface TopBarProps {
  docTitle: string;
  docIcon: string;
  writingStyle: WritingStyle;
  editorMode: EditorMode;
  onChangeWritingStyle: (style: WritingStyle) => void;
  onChangeEditorMode: (mode: EditorMode) => void;
  leftOpen: boolean;
  rightOpen: boolean;
  exportOpen: boolean;
  settingsOpen: boolean;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  onUndo: () => void;
  onRedo: () => void;
  syncingBlockId: string | null;
  syncingCount: number;
  isAnalyzing: boolean;
  isRestructuring: boolean;
  isConvertingProse: boolean;
  rpmWaitInfo: RpmWaitInfo | null;
  pendingSyncCount: number;
  syncedCount: number;
  totalBlocksCount: number;
  settings: EditorSettings;
  onToggleAutoSync: () => void;
  onSyncAllNow: () => void;
  onRestructureNow: () => void;
  onCancelSync: () => void;
  isVoiceActive?: boolean;
  onToggleVoice?: () => void;
  onOpenMarkdown: () => void;
  onOpenSettings: () => void;
}

function getHeaderButtonClass(isActive = false): string {
  const base =
    'h-7 w-7 inline-flex items-center justify-center rounded-md border transition-all active:translate-y-px disabled:opacity-35 disabled:pointer-events-none';
  return isActive
    ? `${base} bg-[#EDF4F9] border-[#BDD5E8] text-[#1E5F8A] shadow-inner hover:bg-[#DCEAF5]`
    : `${base} bg-white border-[#E9E9E7] text-[#5F5E5B] hover:bg-[#F3F3F1] hover:text-[#2F3437] active:bg-[#E5E7EB]`;
}

export const TopBar: React.FC<TopBarProps> = ({
  docTitle,
  docIcon,
  writingStyle,
  editorMode,
  onChangeWritingStyle,
  onChangeEditorMode,
  leftOpen,
  rightOpen,
  exportOpen,
  settingsOpen,
  onToggleLeft,
  onToggleRight,
  canUndo,
  canRedo,
  undoCount,
  onUndo,
  onRedo,
  syncingBlockId,
  syncingCount,
  isAnalyzing,
  isRestructuring,
  isConvertingProse,
  rpmWaitInfo,
  pendingSyncCount,
  syncedCount,
  totalBlocksCount,
  settings,
  onToggleAutoSync,
  onSyncAllNow,
  onRestructureNow,
  onCancelSync,
  isVoiceActive = false,
  onToggleVoice,
  onOpenMarkdown,
  onOpenSettings,
}) => {
  const isGeminiActive =
    !settings.forceDemoMode && Boolean(settings.apiKey.trim());

  const isWorking =
    Boolean(syncingBlockId) ||
    isAnalyzing ||
    isRestructuring ||
    isConvertingProse;

  const progressRatio =
    totalBlocksCount > 0
      ? Math.min(1, Math.max(0, syncedCount / totalBlocksCount))
      : 1;
  const ringRadius = 7;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressRatio);

  const effectiveSyncModel =
    settings.syncModel === 'same' ? settings.model : settings.syncModel;
  const statusTooltip = isWorking
    ? syncingBlockId
      ? `${syncingCount}件のブロックを整形中`
      : isConvertingProse
      ? 'メモを文章モードへ変換中'
      : isRestructuring
      ? '全体の構成・表現を見直し中'
      : '構成・不足要素・具体例を分析中'
    : rpmWaitInfo
    ? `${rpmWaitInfo.model}: ${rpmWaitInfo.usedRpm}/${rpmWaitInfo.maxRpm} RPM (${rpmWaitInfo.remainingSec}秒待機)`
    : `同期進捗: ${syncedCount}/${totalBlocksCount} ブロック完了${
        pendingSyncCount > 0 ? `（未同期 ${pendingSyncCount}件）` : ''
      }`;

  return (
    <header className="h-12 shrink-0 border-b border-[#E9E9E7] bg-white px-3 flex items-center justify-between gap-2 select-none z-20">
      {/* Left: Unified icon buttons + Document Title + Progress Ring */}
      <div className="flex items-center gap-1.5 min-w-0">
        <button
          type="button"
          onClick={onToggleLeft}
          aria-pressed={leftOpen}
          title={leftOpen ? '左パネルを閉じる' : '左パネルを開く'}
          className={getHeaderButtonClass(leftOpen)}
        >
          <PanelLeft className="w-3.5 h-3.5" />
        </button>

        {/* Undo / Redo Group */}
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title={
              canUndo
                ? `変更を元に戻す (Ctrl+Z / 残り${undoCount}件)`
                : '元に戻せる変更はありません'
            }
            aria-label="変更を元に戻す"
            className={getHeaderButtonClass(false)}
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title={canRedo ? 'やり直し (Ctrl+Y)' : 'やり直せる変更はありません'}
            aria-label="変更をやり直す"
            className={getHeaderButtonClass(false)}
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 min-w-0 pl-1">
          <span className="text-base leading-none">{docIcon}</span>
          <span className="text-sm font-medium text-[#2F3437] truncate max-w-[130px] sm:max-w-[200px]">
            {docTitle || '無題ドキュメント'}
          </span>
        </div>

        {/* Visual Sync Progress Ring / Icon Indicator */}
        <div
          title={statusTooltip}
          className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-[#F7F7F5] border border-[#E9E9E7] text-xs"
        >
          {isWorking ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1E5F8A]" />
              <span className="hidden md:inline text-[11px] font-medium text-[#1E5F8A]">
                {isConvertingProse
                  ? '文章化中'
                  : isRestructuring
                  ? '見直し中'
                  : syncingBlockId
                  ? `整形 (${syncingCount})`
                  : '分析中'}
              </span>
              <button
                type="button"
                onClick={onCancelSync}
                title="処理をキャンセル"
                className="p-0.5 rounded-full hover:bg-[#DCEAF5] text-[#1E5F8A]"
              >
                <X className="w-3 h-3" />
              </button>
            </>
          ) : rpmWaitInfo ? (
            <>
              <Clock
                className={`w-3.5 h-3.5 ${
                  rpmWaitInfo.reason === 'cooldown'
                    ? 'text-rose-600'
                    : 'text-amber-600'
                }`}
              />
              <span
                className={`text-[11px] font-medium tabular-nums ${
                  rpmWaitInfo.reason === 'cooldown'
                    ? 'text-rose-700'
                    : 'text-amber-700'
                }`}
              >
                {rpmWaitInfo.remainingSec}s
              </span>
              <button
                type="button"
                onClick={onCancelSync}
                title="待機をキャンセル"
                className="p-0.5 rounded-full hover:bg-black/5 text-[#787774]"
              >
                <X className="w-3 h-3" />
              </button>
            </>
          ) : (
            <div className="flex items-center gap-1.5">
              {pendingSyncCount === 0 ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <svg className="w-4 h-4 -rotate-90" viewBox="0 0 18 18">
                  <circle
                    cx="9"
                    cy="9"
                    r={ringRadius}
                    fill="none"
                    stroke="#E5E7EB"
                    strokeWidth="2.5"
                  />
                  <circle
                    cx="9"
                    cy="9"
                    r={ringRadius}
                    fill="none"
                    stroke="#1E5F8A"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={ringOffset}
                    className="transition-all duration-300"
                  />
                </svg>
              )}
              <span className="text-[11px] font-medium text-[#5F5E5B] tabular-nums">
                {syncedCount}/{totalBlocksCount}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Center: Memo / Prose Segmented Mode Switch */}
      <div
        role="tablist"
        aria-label="編集モード切り替え"
        className="inline-flex items-center rounded-lg border border-[#E9E9E7] bg-[#F7F7F5] p-0.5 text-xs shrink-0"
      >
        <button
          type="button"
          role="tab"
          aria-selected={editorMode === 'memo'}
          onClick={() => onChangeEditorMode('memo')}
          title="構造化された箇条書きメモとして編集します"
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors ${
            editorMode === 'memo'
              ? 'bg-white text-[#2F3437] shadow-2xs'
              : 'text-[#787774] hover:text-[#2F3437]'
          }`}
        >
          <List className="w-3.5 h-3.5" />
          <span>メモ</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={editorMode === 'prose'}
          onClick={() => onChangeEditorMode('prose')}
          title="メモをもとに自然な文章形式で段落ごとに編集します"
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-medium transition-colors ${
            editorMode === 'prose'
              ? 'bg-white text-[#1E5F8A] shadow-2xs'
              : 'text-[#787774] hover:text-[#2F3437]'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>文章</span>
        </button>
      </div>

      {/* Right: Unified Icon-Only Toolbar + Writing Purpose + Output */}
      <div className="flex items-center gap-1.5 shrink-0">
        <select
          aria-label="執筆目的・モード"
          title="執筆目的・モード"
          value={writingStyle}
          onChange={(e) => onChangeWritingStyle(e.target.value as WritingStyle)}
          className="hidden sm:block h-7 text-xs bg-white hover:bg-[#F3F3F1] border border-[#E9E9E7] rounded-md px-2 text-[#2F3437] focus:outline-none focus:ring-1 focus:ring-[#1E5F8A]"
        >
          {WRITING_STYLE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {/* Unified Icon-Only AI Controls */}
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleAutoSync}
            aria-pressed={settings.autoSyncEnabled}
            aria-label="自動同期の切り替え"
            title={`自動同期: ${
              settings.autoSyncEnabled
                ? 'ON（クリックでOFF）'
                : 'OFF（クリックでON）'
            }`}
            className={getHeaderButtonClass(settings.autoSyncEnabled)}
          >
            <Zap className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onSyncAllNow}
            disabled={isWorking}
            aria-label="今すぐ同期・分析"
            title="確定済みブロックを今すぐ同期・分析"
            className={getHeaderButtonClass(isWorking)}
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isWorking ? 'animate-spin' : ''}`}
            />
          </button>

          <button
            type="button"
            onClick={onRestructureNow}
            disabled={isWorking}
            aria-label="全体を見直して構造化"
            title="記述全体を見直して整形・構造化"
            className={getHeaderButtonClass(isRestructuring)}
          >
            <Wand2 className="w-3.5 h-3.5" />
          </button>

          {onToggleVoice && (
            <button
              type="button"
              onClick={onToggleVoice}
              aria-pressed={isVoiceActive}
              aria-label="音声入力の切り替え"
              title={
                isVoiceActive
                  ? '音声入力中（クリックでパネル表示/停止）'
                  : '音声入力を開始・パネルを開く'
              }
              className={`relative h-7 w-7 inline-flex items-center justify-center rounded-md border transition-all active:translate-y-px ${
                isVoiceActive
                  ? 'bg-rose-50 border-rose-300 text-rose-600 shadow-inner'
                  : 'bg-white border-[#E9E9E7] text-[#5F5E5B] hover:bg-[#F3F3F1] hover:text-[#2F3437]'
              }`}
            >
              <Mic className="w-3.5 h-3.5" />
              {isVoiceActive && (
                <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-rose-600 animate-pulse" />
              )}
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenMarkdown}
          aria-pressed={exportOpen}
          title="自分用 / AI用 / 他者向け 出力"
          className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-medium border transition-all active:translate-y-px ${
            exportOpen
              ? 'bg-[#EDF4F9] border-[#BDD5E8] text-[#1E5F8A] shadow-inner hover:bg-[#DCEAF5]'
              : 'bg-white border-[#E9E9E7] text-[#5F5E5B] hover:bg-[#F3F3F1] hover:text-[#2F3437] active:bg-[#E5E7EB]'
          }`}
        >
          <FileOutput className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">出力</span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-pressed={settingsOpen}
          aria-label="設定"
          title={
            isGeminiActive
              ? `設定（Gemini接続済: 整形=${effectiveSyncModel} / 分析=${settings.model}）`
              : '設定（現在デモAIモード）'
          }
          className={`relative ${getHeaderButtonClass(settingsOpen)}`}
        >
          <Settings className="w-3.5 h-3.5" />
          <span
            className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ring-1 ring-white ${
              isGeminiActive ? 'bg-emerald-500' : 'bg-[#9B9A97]'
            }`}
          />
        </button>

        <button
          type="button"
          onClick={onToggleRight}
          aria-pressed={rightOpen}
          aria-label="右パネルの切り替え"
          title={rightOpen ? 'AI補足パネルを閉じる' : 'AI補足パネルを開く'}
          className={getHeaderButtonClass(rightOpen)}
        >
          <PanelRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};
