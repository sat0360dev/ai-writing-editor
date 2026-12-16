import type { ReferenceContextInput } from '../types/ai';
import type { BlockType, ContextRole } from '../types/editor';

export interface BatchableBlock {
  id: string;
  type: BlockType;
  indent?: number;
}

function isHeadingType(type: BlockType): boolean {
  return type === 'heading1' || type === 'heading2' || type === 'heading3';
}

/**
 * Selects a batch of pending blocks without splitting mid-section or mid-list whenever possible.
 * - If pendingBlocks.length <= softLimit, processes all pending blocks in one batch.
 * - If larger, looks in [softLimit..hardLimit] for a natural boundary (next block is heading/divider
 *   or top-level block), or walks back within [minSize..softLimit] to end cleanly at a boundary.
 */
export function selectContextAwareBatch<T extends BatchableBlock>(
  allBlocks: T[],
  pendingBlocks: T[],
  softLimit = 18,
  hardLimit = 24
): T[] {
  if (pendingBlocks.length <= softLimit) {
    return pendingBlocks;
  }

  const maxTake = Math.min(hardLimit, pendingBlocks.length);
  const minTake = Math.min(8, pendingBlocks.length);

  const indexById = new Map<string, number>();
  allBlocks.forEach((b, idx) => indexById.set(b.id, idx));

  const isCleanCutAfter = (pendingIdx: number): boolean => {
    if (pendingIdx >= pendingBlocks.length - 1) return true;
    const curr = pendingBlocks[pendingIdx];
    const nextPending = pendingBlocks[pendingIdx + 1];

    const currAllIdx = indexById.get(curr.id);
    const nextAllIdx = indexById.get(nextPending.id);

    // If there is already a gap (non-pending block) between curr and nextPending, it's a natural break
    if (
      currAllIdx !== undefined &&
      nextAllIdx !== undefined &&
      nextAllIdx - currAllIdx > 1
    ) {
      return true;
    }

    // Next block starts a new heading or follows a divider
    if (isHeadingType(nextPending.type) || curr.type === 'divider') {
      return true;
    }

    // Current block is indented list item and next returns to top-level / non-list
    const currIndent = curr.indent ?? 0;
    const nextIndent = nextPending.indent ?? 0;
    if (currIndent > 0 && nextIndent === 0) {
      return true;
    }

    // Paragraph transition from list or to non-list top level
    if (curr.type !== nextPending.type && nextIndent === 0) {
      return true;
    }

    return false;
  };

  // 1. Prefer extending slightly up to hardLimit to finish the current section cleanly
  for (let i = softLimit - 1; i < maxTake; i++) {
    if (isCleanCutAfter(i)) {
      return pendingBlocks.slice(0, i + 1);
    }
  }

  // 2. Otherwise search backward from softLimit down to minTake for a heading/section boundary
  for (let i = softLimit - 1; i >= minTake - 1; i--) {
    const curr = pendingBlocks[i];
    const nextPending = pendingBlocks[i + 1];
    if (
      nextPending &&
      (isHeadingType(nextPending.type) ||
        curr.type === 'divider' ||
        ((curr.indent ?? 0) > 0 && (nextPending.indent ?? 0) === 0))
    ) {
      return pendingBlocks.slice(0, i + 1);
    }
  }

  // 3. Fallback: take up to hardLimit so large backlogs drain smoothly without fragmentation
  return pendingBlocks.slice(0, maxTake);
}

const ROLE_LABELS: Record<ContextRole, string> = {
  before: '前の文脈（このドキュメントの直前パート・前提資料）',
  reference: '参考資料・参照ドキュメント（事実・用語・根拠の参照先）',
  after: '後の文脈（このドキュメントの後に続くパート・接続先）',
};

export function formatReferenceContextsForPrompt(
  contexts?: ReferenceContextInput[],
  maxTotalChars = 36_000
): string | null {
  if (!contexts || contexts.length === 0) return null;
  const nonEmpty = contexts.filter((c) => c.content.trim().length > 0);
  if (nonEmpty.length === 0) return null;

  const perItemBudget = Math.max(
    1500,
    Math.floor(maxTotalChars / nonEmpty.length)
  );
  const roleOrder: ContextRole[] = ['before', 'reference', 'after'];
  const sections: string[] = [];

  for (const role of roleOrder) {
    const group = nonEmpty.filter((c) => c.role === role);
    if (group.length === 0) continue;
    sections.push(`### ${ROLE_LABELS[role]}`);
    for (const item of group) {
      const trimmed = item.content.trim();
      const body =
        trimmed.length > perItemBudget
          ? `${trimmed.slice(0, perItemBudget)}\n…（以降省略・全${trimmed.length}文字）`
          : trimmed;
      sections.push(
        `#### [${item.fileType.toUpperCase()}] ${item.name}\n${body}`
      );
    }
  }

  return sections.length > 0 ? sections.join('\n\n') : null;
}
