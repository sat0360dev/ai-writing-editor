import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  Clock,
  Columns2,
  FileOutput,
  FileText,
  List,
  Loader2,
  Mic,
  Redo2,
  RefreshCw,
  Settings,
  Undo2,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import type { RpmWaitInfo } from '../hooks/useAiSyncQueue';
import type { DocumentData, EditorMode, EditorSettings } from '../types/editor';
import {
  PageMenuPopover,
  type ObsidianVaultControlProps,
  type StorageStatsProps,
} from './PageMenuPopover';

interface TopBarProps {
  documents: DocumentData[];
  activeDoc: DocumentData;
  onSelectDoc: (docId: string) => void;
  onCreateDoc: () => void;
  onOpenDemoGuide?: () => void;
  onDeleteDoc: (docId: string) => void;
  onImportMarkdownFile: (rawText: string, fileName: string) => void;
  onImportWorkspaceBackup?: (rawJson: string) => void;
  onDownloadWorkspaceBackup?: () => void;
  obsidianVault?: ObsidianVaultControlProps;
  storageStats?: StorageStatsProps;
  editorMode: EditorMode;
  onChangeEditorMode: (mode: EditorMode) => void;
  exportOpen: boolean;
  settingsOpen: boolean;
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
  splitViewOpen?: boolean;
  onToggleSplitView?: () => void;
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
  documents,
  activeDoc,
  onSelectDoc,
  onCreateDoc,
  onOpenDemoGuide,
  onDeleteDoc,
  onImportMarkdownFile,
  onImportWorkspaceBackup,
  onDownloadWorkspaceBackup,
  obsidianVault,
  storageStats,
  editorMode,
  onChangeEditorMode,
  exportOpen,
  settingsOpen,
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
  splitViewOpen = false,
  onToggleSplitView,
  onOpenMarkdown,
  onOpenSettings,
}) => {
  const [pageMenuOpen, setPageMenuOpen] = useState(false);
  const [mobileAiMenuOpen, setMobileAiMenuOpen] = useState(false);
  const pageMenuWrapRef = useRef<HTMLDivElement | null>(null);
  const mobileMenuWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (
        pageMenuOpen &&
        pageMenuWrapRef.current &&
        !pageMenuWrapRef.current.contains(e.target as Node)
      ) {
        setPageMenuOpen(false);
      }
      if (
        mobileAiMenuOpen &&
        mobileMenuWrapRef.current &&
        !mobileMenuWrapRef.current.contains(e.target as Node)
      ) {
        setMobileAiMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [mobileAiMenuOpen, pageMenuOpen]);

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
        ? '文章モードへ変換中'
        : isRestructuring
          ? '構造化・見直し中'
          : '分析中'
    : rpmWaitInfo
      ? `${rpmWaitInfo.model}: ${rpmWaitInfo.usedRpm}/${rpmWaitInfo.maxRpm} RPM (${rpmWaitInfo.remainingSec}秒待機)`
      : `同期進捗: ${syncedCount}/${totalBlocksCount}${
          pendingSyncCount > 0 ? `（未同期 ${pendingSyncCount}件）` : ''
        }`;

  const renderProgressVisual = () => {
    if (isWorking) {
      return <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1E5F8A]" />;
    }
    if (rpmWaitInfo) {
      return (
        <Clock
          className={`w-3.5 h-3.5 ${
            rpmWaitInfo.reason === 'cooldown'
              ? 'text-rose-600'
              : 'text-amber-600'
          }`}
        />
      );
    }
    if (pendingSyncCount === 0) {
      return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />;
    }
    return (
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
    );
  };

  return (
    <header className="h-12 shrink-0 border-b border-[#E9E9E7] bg-white px-2.5 sm:px-3 flex items-center justify-between gap-2 select-none z-30">
      {/* Left: Page Menu Dropdown + Undo/Redo */}
      <div className="flex items-center gap-1.5 min-w-0">
        <div ref={pageMenuWrapRef} className="relative min-w-0">
          <button
            type="button"
            onClick={() => setPageMenuOpen((v) => !v)}
            aria-expanded={pageMenuOpen}
            title="ページ一覧・新規作成・Obsidian連携"
            className={`inline-flex items-center gap-1.5 h-7 px-2 rounded-md border transition-colors max-w-[160px] sm:max-w-[230px] ${
              pageMenuOpen
                ? 'bg-[#EDF4F9] border-[#BDD5E8] text-[#154363]'
                : 'bg-white border-transparent hover:border-[#E9E9E7] hover:bg-[#F7F7F5] text-[#2F3437]'
            }`}
          >
            <span className="text-base leading-none shrink-0">
              {activeDoc.icon || '✍️'}
            </span>
            <span className="text-xs sm:text-sm font-medium truncate">
              {activeDoc.title || '無題ドキュメント'}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-[#787774] shrink-0" />
          </button>

          {pageMenuOpen && (
            <div className="absolute left-0 top-9 z-50">
              <PageMenuPopover
                documents={documents}
                activeDoc={activeDoc}
                obsidianVault={obsidianVault}
                storageStats={storageStats}
                onSelectDoc={onSelectDoc}
                onCreateDoc={onCreateDoc}
                onOpenDemoGuide={onOpenDemoGuide}
                onDeleteDoc={onDeleteDoc}
                onImportMarkdownFile={onImportMarkdownFile}
                onImportWorkspaceBackup={onImportWorkspaceBackup}
                onDownloadWorkspaceBackup={onDownloadWorkspaceBackup}
                onClose={() => setPageMenuOpen(false)}
              />
            </div>
          )}
        </div>

        {/* Desktop Undo / Redo */}
        <div className="hidden md:inline-flex items-center gap-1">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title={
              canUndo
                ? `元に戻す (Ctrl+Z / 残り${undoCount})`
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
            title={canRedo ? 'やり直す (Ctrl+Y)' : 'やり直せる変更はありません'}
            aria-label="変更をやり直す"
            className={getHeaderButtonClass(false)}
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Center: Desktop [SplitView] [Memo|Prose] [Voice] / Mobile [ModePill] */}
      <div className="flex items-center gap-1.5 shrink-0">
        {onToggleSplitView && (
          <button
            type="button"
            onClick={onToggleSplitView}
            aria-pressed={splitViewOpen}
            aria-label="参考資料スプリットビュー"
            title={
              splitViewOpen
                ? '資料スプリットビューを閉じる'
                : '資料を並べて表示（API消費ゼロ）'
            }
            className={`hidden md:inline-flex ${getHeaderButtonClass(splitViewOpen)}`}
          >
            <Columns2 className="w-3.5 h-3.5" />
          </button>
        )}

        {/* Desktop Segmented Mode Switch */}
        <div
          role="tablist"
          aria-label="編集モード切り替え"
          className="hidden md:inline-flex items-center rounded-lg border border-[#E9E9E7] bg-[#F7F7F5] p-0.5 text-xs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={editorMode === 'memo'}
            onClick={() => onChangeEditorMode('memo')}
            title="構造化メモモード（ゴール設定連動）"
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
            title="文章モード（文体・ターゲット制御連動）"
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

        {/* Mobile Single Mode Pill */}
        <button
          type="button"
          onClick={() =>
            onChangeEditorMode(editorMode === 'memo' ? 'prose' : 'memo')
          }
          title="タップでメモ / 文章を切り替え"
          className={`md:hidden inline-flex items-center gap-1 h-7 px-2.5 rounded-md border text-xs font-medium transition-colors ${
            editorMode === 'prose'
              ? 'bg-[#EDF4F9] border-[#BDD5E8] text-[#1E5F8A]'
              : 'bg-[#F7F7F5] border-[#E9E9E7] text-[#2F3437]'
          }`}
        >
          {editorMode === 'prose' ? (
            <FileText className="w-3.5 h-3.5" />
          ) : (
            <List className="w-3.5 h-3.5" />
          )}
          <span>{editorMode === 'prose' ? '文章' : 'メモ'}</span>
        </button>

        {onToggleVoice && (
          <button
            type="button"
            onClick={onToggleVoice}
            aria-pressed={isVoiceActive}
            aria-label="音声入力"
            title={isVoiceActive ? '音声入力中（停止/表示）' : '音声入力'}
            className={`hidden md:inline-flex relative h-7 w-7 items-center justify-center rounded-md border transition-all active:translate-y-px ${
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

      {/* Right: Desktop AI Cluster + Output / Mobile Sync Pill (Menu) + Output */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Desktop AI Cluster */}
        <div className="hidden md:flex items-center gap-1">
          <div
            title={statusTooltip}
            className="flex items-center gap-1.5 h-7 px-2 rounded-full bg-[#F7F7F5] border border-[#E9E9E7] text-xs"
          >
            {renderProgressVisual()}
            {isWorking ? (
              <>
                <span className="text-[11px] font-medium text-[#1E5F8A]">
                  {isConvertingProse
                    ? '文章化'
                    : isRestructuring
                      ? '見直し'
                      : syncingBlockId
                        ? `${syncingCount}`
                        : '分析'}
                </span>
                <button
                  type="button"
                  onClick={onCancelSync}
                  title="キャンセル"
                  className="p-0.5 rounded-full hover:bg-[#DCEAF5] text-[#1E5F8A]"
                >
                  <X className="w-3 h-3" />
                </button>
              </>
            ) : rpmWaitInfo ? (
              <>
                <span className="text-[11px] font-medium tabular-nums text-amber-700">
                  {rpmWaitInfo.remainingSec}s
                </span>
                <button
                  type="button"
                  onClick={onCancelSync}
                  title="キャンセル"
                  className="p-0.5 rounded-full hover:bg-black/5 text-[#787774]"
                >
                  <X className="w-3 h-3" />
                </button>
              </>
            ) : (
              <span className="text-[11px] font-medium text-[#5F5E5B] tabular-nums">
                {syncedCount}/{totalBlocksCount}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onToggleAutoSync}
            aria-pressed={settings.autoSyncEnabled}
            aria-label="自動同期"
            title={`自動同期: ${settings.autoSyncEnabled ? 'ON' : 'OFF'}`}
            className={getHeaderButtonClass(settings.autoSyncEnabled)}
          >
            <Zap className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onSyncAllNow}
            disabled={isWorking}
            aria-label="今すぐ同期"
            title="確定済みブロックを同期・分析"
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
            aria-label="全体構造化"
            title="全体を見直して構造化"
            className={getHeaderButtonClass(isRestructuring)}
          >
            <Wand2 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-pressed={settingsOpen}
            aria-label="設定"
            title={
              isGeminiActive
                ? `設定（Gemini: ${effectiveSyncModel} / ${settings.model}）`
                : '設定（デモAI）'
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
        </div>

        {/* Mobile Tappable Sync Pill -> AI Action Popover */}
        <div ref={mobileMenuWrapRef} className="relative md:hidden">
          <button
            type="button"
            onClick={() => setMobileAiMenuOpen((v) => !v)}
            aria-expanded={mobileAiMenuOpen}
            title="AI操作・設定メニューを開く"
            className="flex items-center gap-1 h-7 px-2 rounded-full bg-[#F7F7F5] border border-[#E9E9E7] text-[11px] font-medium text-[#2F3437]"
          >
            {renderProgressVisual()}
            <span className="tabular-nums">
              {rpmWaitInfo
                ? `${rpmWaitInfo.remainingSec}s`
                : `${syncedCount}/${totalBlocksCount}`}
            </span>
          </button>

          {mobileAiMenuOpen && (
            <div className="absolute right-0 top-9 w-52 rounded-xl border border-[#E9E9E7] bg-white shadow-xl p-1.5 space-y-1 z-50 text-xs">
              <button
                type="button"
                onClick={() => {
                  onToggleAutoSync();
                  setMobileAiMenuOpen(false);
                }}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md hover:bg-[#F7F7F5] text-[#2F3437]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-[#1E5F8A]" />
                  自動AI同期
                </span>
                <span className="text-[10.5px] font-semibold text-[#1E5F8A]">
                  {settings.autoSyncEnabled ? 'ON' : 'OFF'}
                </span>
              </button>

              <button
                type="button"
                disabled={isWorking}
                onClick={() => {
                  onSyncAllNow();
                  setMobileAiMenuOpen(false);
                }}
                className="w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-md hover:bg-[#F7F7F5] disabled:opacity-40 text-[#2F3437]"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#1E5F8A]" />
                今すぐ同期・分析
              </button>

              <button
                type="button"
                disabled={isWorking}
                onClick={() => {
                  onRestructureNow();
                  setMobileAiMenuOpen(false);
                }}
                className="w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-md hover:bg-[#F7F7F5] disabled:opacity-40 text-[#2F3437]"
              >
                <Wand2 className="w-3.5 h-3.5 text-[#1E5F8A]" />
                全体を見直して構造化
              </button>

              {onToggleVoice && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleVoice();
                    setMobileAiMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md hover:bg-[#F7F7F5] text-[#2F3437]"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Mic className="w-3.5 h-3.5 text-[#1E5F8A]" />
                    音声入力
                  </span>
                  {isVoiceActive && (
                    <span className="text-[10px] text-rose-600 font-semibold">
                      録音中
                    </span>
                  )}
                </button>
              )}

              <div className="border-t border-[#E9E9E7] my-1" />

              <div className="grid grid-cols-2 gap-1">
                <button
                  type="button"
                  disabled={!canUndo}
                  onClick={() => {
                    onUndo();
                    setMobileAiMenuOpen(false);
                  }}
                  className="inline-flex items-center justify-center gap-1 py-1 rounded border border-[#E9E9E7] hover:bg-[#F7F7F5] disabled:opacity-35 text-[11px]"
                >
                  <Undo2 className="w-3 h-3" />
                  戻す
                </button>
                <button
                  type="button"
                  disabled={!canRedo}
                  onClick={() => {
                    onRedo();
                    setMobileAiMenuOpen(false);
                  }}
                  className="inline-flex items-center justify-center gap-1 py-1 rounded border border-[#E9E9E7] hover:bg-[#F7F7F5] disabled:opacity-35 text-[11px]"
                >
                  <Redo2 className="w-3 h-3" />
                  やり直し
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  onOpenSettings();
                  setMobileAiMenuOpen(false);
                }}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md hover:bg-[#F7F7F5] text-[#2F3437]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Settings className="w-3.5 h-3.5 text-[#5F5E5B]" />
                  AI設定
                </span>
                <span className="text-[10px] text-[#787774]">
                  {isGeminiActive ? 'Gemini' : 'デモ'}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Output Button */}
        <button
          type="button"
          onClick={onOpenMarkdown}
          aria-pressed={exportOpen}
          title="出力 (Markdown / HTML / Word)"
          className={`inline-flex items-center gap-1 h-7 px-2 sm:px-2.5 rounded-md text-xs font-medium border transition-all active:translate-y-px ${
            exportOpen
              ? 'bg-[#EDF4F9] border-[#BDD5E8] text-[#1E5F8A] shadow-inner hover:bg-[#DCEAF5]'
              : 'bg-white border-[#E9E9E7] text-[#5F5E5B] hover:bg-[#F3F3F1] hover:text-[#2F3437] active:bg-[#E5E7EB]'
          }`}
        >
          <FileOutput className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">出力</span>
        </button>
      </div>
    </header>
  );
};
