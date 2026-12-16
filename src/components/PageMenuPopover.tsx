import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Download,
  FilePlus2,
  FolderOpen,
  FolderSync,
  HardDrive,
  Loader2,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Unplug,
} from 'lucide-react';
import type { VaultFileInfo } from '../services/obsidianVaultSync';
import type { DocumentData } from '../types/editor';

export interface ObsidianVaultControlProps {
  isSupported: boolean;
  vaultName: string | null;
  isConnected: boolean;
  needsReconnect: boolean;
  autoSaveEnabled: boolean;
  onToggleAutoSave: (val: boolean) => void;
  isSyncing: boolean;
  lastSavedAt: string | null;
  vaultError: string | null;
  vaultFiles: VaultFileInfo[];
  onConnect: () => void;
  onReconnect: () => void;
  onDisconnect: () => void;
  onSaveAll: () => void;
  onRefreshFiles: () => void;
  onOpenVaultFile: (fileName: string) => void;
  onClearError: () => void;
}

export interface StorageStatsProps {
  usedBytes: number;
  quotaBytes: number;
  usagePercent: number;
  quotaExceeded: boolean;
}

interface PageMenuPopoverProps {
  documents: DocumentData[];
  activeDoc: DocumentData;
  obsidianVault?: ObsidianVaultControlProps;
  storageStats?: StorageStatsProps;
  onSelectDoc: (docId: string) => void;
  onCreateDoc: () => void;
  onOpenDemoGuide?: () => void;
  onDeleteDoc: (docId: string) => void;
  onImportMarkdownFile: (rawText: string, fileName: string) => void;
  onImportWorkspaceBackup?: (rawJson: string) => void;
  onDownloadWorkspaceBackup?: () => void;
  onClose: () => void;
}

export const PageMenuPopover: React.FC<PageMenuPopoverProps> = ({
  documents,
  activeDoc,
  obsidianVault,
  storageStats,
  onSelectDoc,
  onCreateDoc,
  onOpenDemoGuide,
  onDeleteDoc,
  onImportMarkdownFile,
  onImportWorkspaceBackup,
  onDownloadWorkspaceBackup,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pageQuery, setPageQuery] = useState('');
  const [vaultDrawerOpen, setVaultDrawerOpen] = useState(false);

  const filteredDocuments = useMemo(() => {
    const q = pageQuery.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter((d) =>
      (d.title || '無題ドキュメント').toLowerCase().includes(q)
    );
  }, [documents, pageQuery]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-label="ページ一覧・保存設定"
      className="w-72 sm:w-80 rounded-xl border border-[#E9E9E7] bg-white shadow-xl overflow-hidden text-xs z-50"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".md,.markdown,.txt,.json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          file.text().then((text) => {
            if (/\.json$/i.test(file.name) && onImportWorkspaceBackup) {
              onImportWorkspaceBackup(text);
            } else {
              onImportMarkdownFile(text, file.name);
            }
            onClose();
          });
          e.target.value = '';
        }}
      />

      {/* Top Action Header */}
      <div className="px-3 py-2 border-b border-[#E9E9E7] bg-[#FBFBFA] flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-[#5F5E5B]">
          ページ ({documents.length})
        </span>
        <div className="flex items-center gap-1">
          {onOpenDemoGuide && (
            <button
              type="button"
              onClick={() => {
                onOpenDemoGuide();
                onClose();
              }}
              title="使い方デモガイドを開く"
              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E9E9E7] bg-white hover:bg-[#EDF4F9] hover:border-[#BDD5E8] text-[#5F5E5B] hover:text-[#1E5F8A] text-[11px] font-medium transition-colors"
            >
              <BookOpen className="w-3 h-3" />
              ガイド
            </button>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Markdown / JSONバックアップを読み込む"
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#E9E9E7] bg-white hover:bg-[#EDF4F9] hover:border-[#BDD5E8] text-[#5F5E5B] hover:text-[#1E5F8A] text-[11px] font-medium transition-colors"
          >
            <FolderOpen className="w-3 h-3" />
            読込
          </button>
          <button
            type="button"
            onClick={() => {
              onCreateDoc();
              onClose();
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#BDD5E8] bg-[#EDF4F9] hover:bg-[#DCEAF5] text-[#1E5F8A] text-[11px] font-medium transition-colors"
          >
            <FilePlus2 className="w-3 h-3" />
            新規
          </button>
        </div>
      </div>

      {/* Search + Page List */}
      <div className="p-2 border-b border-[#E9E9E7] space-y-1.5">
        {documents.length >= 4 && (
          <div className="relative">
            <Search className="w-3 h-3 text-[#9B9A97] absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={pageQuery}
              onChange={(e) => setPageQuery(e.target.value)}
              placeholder="ページを検索…"
              className="w-full pl-6 pr-2 py-1 rounded border border-[#E9E9E7] bg-[#FBFBFA] text-[11px] text-[#2F3437] focus:outline-none focus:ring-1 focus:ring-[#1E5F8A]"
            />
          </div>
        )}

        <div className="max-h-56 overflow-y-auto space-y-0.5">
          {filteredDocuments.map((doc) => {
            const isActive = doc.id === activeDoc.id;
            return (
              <div
                key={doc.id}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectDoc(doc.id);
                    onClose();
                  }
                }}
                onClick={() => {
                  onSelectDoc(doc.id);
                  onClose();
                }}
                className={`group flex items-center justify-between rounded-md px-2 py-1.5 cursor-pointer transition-colors ${
                  isActive
                    ? 'bg-[#EDF4F9] font-semibold text-[#154363]'
                    : 'text-[#2F3437] hover:bg-[#F7F7F5]'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="shrink-0">{doc.icon || '📄'}</span>
                  <span className="truncate">
                    {doc.title || '無題ドキュメント'}
                  </span>
                </div>
                {documents.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteDoc(doc.id);
                    }}
                    title="ページを削除"
                    className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-[#E9E9E7] text-[#787774] transition-opacity"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
          {filteredDocuments.length === 0 && (
            <div className="px-2 py-2 text-[11px] text-[#787774]">
              一致するページがありません
            </div>
          )}
        </div>
      </div>

      {/* Obsidian Vault & Backup */}
      {obsidianVault && (
        <div className="px-3 py-2 border-b border-[#E9E9E7] bg-[#F7F7F5] space-y-1.5 text-[10.5px]">
          {obsidianVault.isConnected ? (
            <>
              <div className="flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={() => setVaultDrawerOpen((v) => !v)}
                  className="flex items-center gap-1 min-w-0 text-left font-medium text-emerald-800 hover:underline"
                >
                  {vaultDrawerOpen ? (
                    <ChevronDown className="w-3 h-3 shrink-0" />
                  ) : (
                    <ChevronRight className="w-3 h-3 shrink-0" />
                  )}
                  <FolderSync className="w-3 h-3 text-emerald-700 shrink-0" />
                  <span className="truncate">Obsidian: {obsidianVault.vaultName}</span>
                </button>
                <div className="flex items-center gap-1 shrink-0">
                  {obsidianVault.isSyncing && (
                    <Loader2 className="w-3 h-3 animate-spin text-[#1E5F8A]" />
                  )}
                  <button
                    type="button"
                    onClick={obsidianVault.onSaveAll}
                    title="全ページを書き出し"
                    className="px-1.5 py-0.5 rounded border border-[#E9E9E7] bg-white hover:bg-[#EDF4F9] text-[#1E5F8A] inline-flex items-center gap-0.5"
                  >
                    <Save className="w-2.5 h-2.5" />
                    全保存
                  </button>
                  <button
                    type="button"
                    onClick={obsidianVault.onDisconnect}
                    title="連携解除"
                    className="p-0.5 rounded hover:bg-[#E9E9E7] text-[#787774]"
                  >
                    <Unplug className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <div className="flex items-center justify-between text-[10px] text-[#5F5E5B]">
                <label className="inline-flex items-center gap-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={obsidianVault.autoSaveEnabled}
                    onChange={(e) =>
                      obsidianVault.onToggleAutoSave(e.target.checked)
                    }
                    className="w-3 h-3 rounded border-[#C7C7C2] text-[#1E5F8A]"
                  />
                  自動.md保存
                </label>
                {obsidianVault.lastSavedAt && (
                  <span className="tabular-nums text-[#787774]">
                    {obsidianVault.lastSavedAt.slice(11, 16)} 保存済
                  </span>
                )}
              </div>
              {vaultDrawerOpen && (
                <div className="rounded border border-[#E9E9E7] bg-white p-1.5 space-y-1">
                  <div className="flex items-center justify-between text-[10px] text-[#787774]">
                    <span>Vault内 .md ({obsidianVault.vaultFiles.length})</span>
                    <button
                      type="button"
                      onClick={obsidianVault.onRefreshFiles}
                      className="p-0.5 rounded hover:bg-[#F7F7F5]"
                    >
                      <RefreshCw className="w-2.5 h-2.5" />
                    </button>
                  </div>
                  <div className="max-h-28 overflow-y-auto space-y-0.5">
                    {obsidianVault.vaultFiles.map((vf) => (
                      <button
                        key={vf.name}
                        type="button"
                        onClick={() => {
                          obsidianVault.onOpenVaultFile(vf.name);
                          onClose();
                        }}
                        className="w-full text-left px-1.5 py-0.5 rounded hover:bg-[#EDF4F9] text-[10.5px] text-[#2F3437] truncate"
                      >
                        {vf.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : obsidianVault.needsReconnect ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={obsidianVault.onReconnect}
                className="flex-1 inline-flex items-center justify-center gap-1 py-1 px-2 rounded bg-[#EDF4F9] border border-[#BDD5E8] text-[#1E5F8A] font-medium"
              >
                <FolderSync className="w-3 h-3" />
                再接続 ({obsidianVault.vaultName})
              </button>
              {onDownloadWorkspaceBackup && (
                <button
                  type="button"
                  onClick={onDownloadWorkspaceBackup}
                  title="JSONバックアップ"
                  className="p-1 rounded border border-[#E9E9E7] bg-white hover:bg-[#F7F7F5] text-[#5F5E5B]"
                >
                  <Download className="w-3 h-3" />
                </button>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1">
              {obsidianVault.isSupported ? (
                <button
                  type="button"
                  onClick={obsidianVault.onConnect}
                  className="flex-1 inline-flex items-center justify-center gap-1 py-1 px-2 rounded border border-[#E9E9E7] bg-white hover:bg-[#EDF4F9] hover:border-[#BDD5E8] text-[#2F3437] hover:text-[#1E5F8A] font-medium"
                >
                  <FolderSync className="w-3 h-3 text-[#1E5F8A]" />
                  Obsidian連携
                </button>
              ) : (
                <span className="flex-1 text-[10px] text-[#787774]">
                  ローカル連携はChrome/Edge対応
                </span>
              )}
              {onDownloadWorkspaceBackup && (
                <button
                  type="button"
                  onClick={onDownloadWorkspaceBackup}
                  title="JSON一括保存"
                  className="inline-flex items-center gap-1 py-1 px-2 rounded border border-[#E9E9E7] bg-white hover:bg-[#F7F7F5] text-[#5F5E5B]"
                >
                  <Download className="w-3 h-3" />
                  JSON
                </button>
              )}
            </div>
          )}
          {obsidianVault.vaultError && (
            <div className="flex items-center justify-between gap-1 rounded bg-rose-50 border border-rose-200 px-1.5 py-1 text-[10px] text-rose-700">
              <span className="truncate">{obsidianVault.vaultError}</span>
              <button
                type="button"
                onClick={obsidianVault.onClearError}
                className="font-bold shrink-0"
              >
                ×
              </button>
            </div>
          )}
        </div>
      )}

      {/* Compact Storage Quota Bar */}
      {storageStats && (
        <div className="px-3 py-1.5 bg-[#FBFBFA] flex items-center justify-between text-[10.5px] text-[#5F5E5B]">
          <span className="inline-flex items-center gap-1">
            {storageStats.quotaExceeded ? (
              <AlertTriangle className="w-3 h-3 text-rose-600" />
            ) : (
              <HardDrive className="w-3 h-3" />
            )}
            ブラウザ容量
          </span>
          <span
            className={`font-medium tabular-nums ${
              storageStats.quotaExceeded
                ? 'text-rose-700'
                : storageStats.usagePercent >= 75
                  ? 'text-amber-700'
                  : 'text-[#2F3437]'
            }`}
          >
            {storageStats.quotaExceeded
              ? '上限超過・Obsidian保存推奨'
              : `${storageStats.usagePercent}%`}
          </span>
        </div>
      )}
    </div>
  );
};
