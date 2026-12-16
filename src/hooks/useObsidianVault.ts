import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearStoredVaultHandle,
  ensureVaultWritePermission,
  isFileSystemAccessSupported,
  listVaultMarkdownFiles,
  loadStoredVaultHandle,
  pickVaultDirectory,
  readVaultMarkdownFile,
  writeDocumentToVault,
  type VaultDirectoryHandleLike,
  type VaultFileInfo,
} from '../services/obsidianVaultSync';
import type { DocumentData } from '../types/editor';

interface UseObsidianVaultParams {
  documents: DocumentData[];
  activeDoc: DocumentData;
  onOpenImportedDoc: (rawText: string, fileName: string) => void;
  onRecordVaultFileName?: (docId: string, fileName: string) => void;
}

export function useObsidianVault({
  documents,
  activeDoc,
  onOpenImportedDoc,
  onRecordVaultFileName,
}: UseObsidianVaultParams) {
  const isSupported = isFileSystemAccessSupported();
  const [vaultName, setVaultName] = useState<string | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [needsReconnect, setNeedsReconnect] = useState(false);
  const [autoSaveEnabled, setAutoSaveEnabled] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [vaultFiles, setVaultFiles] = useState<VaultFileInfo[]>([]);

  const handleRef = useRef<VaultDirectoryHandleLike | null>(null);
  const writtenFileNameByDocIdRef = useRef<Map<string, string>>(new Map());
  const autoSaveTimerRef = useRef<number | null>(null);

  const activeDocRef = useRef(activeDoc);
  activeDocRef.current = activeDoc;
  const documentsRef = useRef(documents);
  documentsRef.current = documents;

  const refreshVaultFiles = useCallback(async () => {
    const handle = handleRef.current;
    if (!handle) return;
    try {
      const list = await listVaultMarkdownFiles(handle);
      setVaultFiles(list);
    } catch {
      // ignore listing errors
    }
  }, []);

  useEffect(() => {
    if (!isSupported) return;
    let cancelled = false;
    void (async () => {
      const saved = await loadStoredVaultHandle();
      if (!saved || cancelled) return;
      handleRef.current = saved;
      setVaultName(saved.name);
      try {
        const granted = await ensureVaultWritePermission(saved, false);
        if (cancelled) return;
        if (granted) {
          setIsConnected(true);
          setNeedsReconnect(false);
          const list = await listVaultMarkdownFiles(saved);
          if (!cancelled) setVaultFiles(list);
        } else {
          setIsConnected(false);
          setNeedsReconnect(true);
        }
      } catch {
        if (!cancelled) {
          setIsConnected(false);
          setNeedsReconnect(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isSupported]);

  const connectVault = useCallback(async () => {
    setVaultError(null);
    try {
      const handle = await pickVaultDirectory();
      const granted = await ensureVaultWritePermission(handle, true);
      if (!granted) {
        setVaultError('フォルダへの書き込み権限が許可されませんでした。');
        return;
      }
      handleRef.current = handle;
      setVaultName(handle.name);
      setIsConnected(true);
      setNeedsReconnect(false);
      await refreshVaultFiles();
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      setVaultError(
        err instanceof Error
          ? err.message
          : 'Obsidianフォルダの選択に失敗しました。'
      );
    }
  }, [refreshVaultFiles]);

  const reconnectVault = useCallback(async () => {
    const handle = handleRef.current ?? (await loadStoredVaultHandle());
    if (!handle) {
      await connectVault();
      return;
    }
    setVaultError(null);
    try {
      const granted = await ensureVaultWritePermission(handle, true);
      if (!granted) {
        setVaultError('フォルダへのアクセス許可が得られませんでした。');
        return;
      }
      handleRef.current = handle;
      setVaultName(handle.name);
      setIsConnected(true);
      setNeedsReconnect(false);
      await refreshVaultFiles();
    } catch (err) {
      setVaultError(
        err instanceof Error ? err.message : 'フォルダ再接続に失敗しました。'
      );
    }
  }, [connectVault, refreshVaultFiles]);

  const disconnectVault = useCallback(async () => {
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    handleRef.current = null;
    writtenFileNameByDocIdRef.current.clear();
    setIsConnected(false);
    setNeedsReconnect(false);
    setVaultName(null);
    setVaultFiles([]);
    setLastSavedAt(null);
    setVaultError(null);
    await clearStoredVaultHandle();
  }, []);

  const saveDocToVault = useCallback(
    async (doc: DocumentData) => {
      const handle = handleRef.current;
      if (!handle) return;
      setIsSyncing(true);
      setVaultError(null);
      try {
        const prevName =
          writtenFileNameByDocIdRef.current.get(doc.id) ?? doc.vaultFileName;
        const result = await writeDocumentToVault(handle, doc, prevName);
        writtenFileNameByDocIdRef.current.set(doc.id, result.fileName);
        if (doc.vaultFileName !== result.fileName && onRecordVaultFileName) {
          onRecordVaultFileName(doc.id, result.fileName);
        }
        setLastSavedAt(result.savedAt);
        await refreshVaultFiles();
      } catch (err) {
        setVaultError(
          err instanceof Error
            ? `Obsidian保存エラー: ${err.message}`
            : 'Obsidianフォルダへの保存に失敗しました。'
        );
      } finally {
        setIsSyncing(false);
      }
    },
    [onRecordVaultFileName, refreshVaultFiles]
  );

  const saveActiveDocNow = useCallback(async () => {
    await saveDocToVault(activeDocRef.current);
  }, [saveDocToVault]);

  const saveAllDocsNow = useCallback(async () => {
    const handle = handleRef.current;
    if (!handle) return;
    setIsSyncing(true);
    setVaultError(null);
    try {
      for (const doc of documentsRef.current) {
        const prevName =
          writtenFileNameByDocIdRef.current.get(doc.id) ?? doc.vaultFileName;
        const result = await writeDocumentToVault(handle, doc, prevName);
        writtenFileNameByDocIdRef.current.set(doc.id, result.fileName);
        if (doc.vaultFileName !== result.fileName && onRecordVaultFileName) {
          onRecordVaultFileName(doc.id, result.fileName);
        }
      }
      setLastSavedAt(new Date().toISOString());
      await refreshVaultFiles();
    } catch (err) {
      setVaultError(
        err instanceof Error
          ? `一括保存エラー: ${err.message}`
          : '全ページのObsidian保存に失敗しました。'
      );
    } finally {
      setIsSyncing(false);
    }
  }, [onRecordVaultFileName, refreshVaultFiles]);

  const openVaultFile = useCallback(
    async (fileName: string) => {
      const handle = handleRef.current;
      if (!handle) return;
      setVaultError(null);
      try {
        const raw = await readVaultMarkdownFile(handle, fileName);
        onOpenImportedDoc(raw, fileName);
      } catch (err) {
        setVaultError(
          err instanceof Error
            ? `Vault読み込みエラー: ${err.message}`
            : 'Obsidianファイルの読み込みに失敗しました。'
        );
      }
    },
    [onOpenImportedDoc]
  );

  // Debounced auto-save when active document updates
  useEffect(() => {
    if (!isConnected || !autoSaveEnabled || !handleRef.current) return;
    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }
    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null;
      void saveDocToVault(activeDocRef.current);
    }, 1500);

    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [activeDoc.id, activeDoc.updatedAt, autoSaveEnabled, isConnected, saveDocToVault]);

  return {
    isSupported,
    vaultName,
    isConnected,
    needsReconnect,
    autoSaveEnabled,
    setAutoSaveEnabled,
    isSyncing,
    lastSavedAt,
    vaultError,
    vaultFiles,
    connectVault,
    reconnectVault,
    disconnectVault,
    saveActiveDocNow,
    saveAllDocsNow,
    refreshVaultFiles,
    openVaultFile,
    clearVaultError: () => setVaultError(null),
  };
}
