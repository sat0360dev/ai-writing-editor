import type { DocumentData } from '../types/editor';
import {
  documentToObsidianMarkdown,
  sanitizeVaultFilename,
} from '../utils/obsidianFormat';

export interface VaultFileHandleLike {
  kind: 'file';
  name: string;
  getFile: () => Promise<File>;
  createWritable: () => Promise<{
    write: (data: string) => Promise<void>;
    close: () => Promise<void>;
  }>;
}

export interface VaultDirectoryHandleLike {
  kind: 'directory';
  name: string;
  queryPermission?: (desc?: {
    mode?: 'read' | 'readwrite';
  }) => Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?: (desc?: {
    mode?: 'read' | 'readwrite';
  }) => Promise<'granted' | 'denied' | 'prompt'>;
  getFileHandle: (
    name: string,
    options?: { create?: boolean }
  ) => Promise<VaultFileHandleLike>;
  removeEntry: (name: string) => Promise<void>;
  values: () => AsyncIterable<
    VaultFileHandleLike | { kind: 'directory'; name: string }
  >;
}

export interface VaultFileInfo {
  name: string;
  lastModified: number;
}

const VAULT_DB_NAME = 'ai-writing-editor-vault-db';
const VAULT_STORE_NAME = 'handles';
const VAULT_KEY = 'obsidian-vault';

export function isFileSystemAccessSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    typeof (window as unknown as { showDirectoryPicker?: unknown })
      .showDirectoryPicker === 'function'
  );
}

function openVaultHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(VAULT_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(VAULT_STORE_NAME)) {
        db.createObjectStore(VAULT_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error('Failed to open vault IndexedDB'));
  });
}

export async function saveStoredVaultHandle(
  handle: VaultDirectoryHandleLike
): Promise<void> {
  try {
    const db = await openVaultHandleDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(VAULT_STORE_NAME, 'readwrite');
      const store = tx.objectStore(VAULT_STORE_NAME);
      store.put(handle, VAULT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error('Failed to store vault handle'));
    });
    db.close();
  } catch {
    // ignore storage errors
  }
}

export async function loadStoredVaultHandle(): Promise<VaultDirectoryHandleLike | null> {
  try {
    const db = await openVaultHandleDb();
    const handle = await new Promise<VaultDirectoryHandleLike | null>(
      (resolve, reject) => {
        const tx = db.transaction(VAULT_STORE_NAME, 'readonly');
        const store = tx.objectStore(VAULT_STORE_NAME);
        const req = store.get(VAULT_KEY);
        req.onsuccess = () =>
          resolve((req.result as VaultDirectoryHandleLike | undefined) ?? null);
        req.onerror = () =>
          reject(req.error ?? new Error('Failed to load vault handle'));
      }
    );
    db.close();
    return handle;
  } catch {
    return null;
  }
}

export async function clearStoredVaultHandle(): Promise<void> {
  try {
    const db = await openVaultHandleDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(VAULT_STORE_NAME, 'readwrite');
      const store = tx.objectStore(VAULT_STORE_NAME);
      store.delete(VAULT_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
    db.close();
  } catch {
    // ignore
  }
}

export async function pickVaultDirectory(): Promise<VaultDirectoryHandleLike> {
  const picker = (
    window as unknown as {
      showDirectoryPicker?: (opts?: {
        id?: string;
        mode?: 'read' | 'readwrite';
      }) => Promise<VaultDirectoryHandleLike>;
    }
  ).showDirectoryPicker;

  if (typeof picker !== 'function') {
    throw new Error(
      'このブラウザはローカルフォルダ連携（File System Access API）に対応していません。ChromeまたはEdgeをご利用ください。'
    );
  }

  const handle = await picker({
    id: 'ai-editor-obsidian-vault',
    mode: 'readwrite',
  });
  await saveStoredVaultHandle(handle);
  return handle;
}

export async function ensureVaultWritePermission(
  handle: VaultDirectoryHandleLike,
  interactive: boolean
): Promise<boolean> {
  if (typeof handle.queryPermission === 'function') {
    const status = await handle.queryPermission({ mode: 'readwrite' });
    if (status === 'granted') return true;
    if (!interactive) return false;
  }
  if (interactive && typeof handle.requestPermission === 'function') {
    const next = await handle.requestPermission({ mode: 'readwrite' });
    return next === 'granted';
  }
  return false;
}

export async function writeDocumentToVault(
  handle: VaultDirectoryHandleLike,
  doc: DocumentData,
  previousFileName?: string
): Promise<{ fileName: string; savedAt: string }> {
  const nextName = sanitizeVaultFilename(doc.title, doc.id);
  const content = documentToObsidianMarkdown(doc);

  const fileHandle = await handle.getFileHandle(nextName, { create: true });
  const writable = await fileHandle.createWritable();
  try {
    await writable.write(content);
  } finally {
    await writable.close();
  }

  if (previousFileName && previousFileName !== nextName) {
    try {
      await handle.removeEntry(previousFileName);
    } catch {
      // ignore if previous file doesn't exist
    }
  }

  return {
    fileName: nextName,
    savedAt: new Date().toISOString(),
  };
}

export async function listVaultMarkdownFiles(
  handle: VaultDirectoryHandleLike
): Promise<VaultFileInfo[]> {
  const files: VaultFileInfo[] = [];
  for await (const entry of handle.values()) {
    if (
      entry.kind === 'file' &&
      !entry.name.startsWith('.') &&
      /\.md$/i.test(entry.name)
    ) {
      try {
        const file = await entry.getFile();
        files.push({
          name: entry.name,
          lastModified: file.lastModified,
        });
      } catch {
        files.push({ name: entry.name, lastModified: 0 });
      }
      if (files.length >= 200) break;
    }
  }
  return files.sort((a, b) => b.lastModified - a.lastModified);
}

export async function readVaultMarkdownFile(
  handle: VaultDirectoryHandleLike,
  fileName: string
): Promise<string> {
  const fileHandle = await handle.getFileHandle(fileName, { create: false });
  const file = await fileHandle.getFile();
  return await file.text();
}

export function buildWorkspaceBackupJson(documents: DocumentData[]): string {
  return JSON.stringify(
    {
      version: 1,
      exportedAt: new Date().toISOString(),
      documentCount: documents.length,
      documents,
    },
    null,
    2
  );
}
