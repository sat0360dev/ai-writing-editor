import type { BlockType, CommittedBlockInput } from '../types/editor';

export type RetentionStatus = 'ok' | 'low_retention' | 'severe_loss';

export interface RestructureRetentionReport {
  inputChars: number;
  outputChars: number;
  inputBlockCount: number;
  outputBlockCount: number;
  retentionRatio: number;
  lostCodeBlocks: number;
  lostTableBlocks: number;
  status: RetentionStatus;
}

export function countMeaningfulChars(
  blocks: Array<{ type: BlockType; content: string }>
): number {
  let total = 0;
  for (const b of blocks) {
    if (b.type === 'divider') continue;
    total += b.content.replace(/\s+/g, '').length;
  }
  return total;
}

/**
 * Evaluates whether a restructured document retained the substance of the original blocks
 * rather than summarizing or truncating them.
 */
export function evaluateRestructureRetention(
  inputBlocks: Array<{ type: BlockType; content: string }>,
  outputBlocks: Array<{ type: BlockType; content: string }>
): RestructureRetentionReport {
  const inputNonDivider = inputBlocks.filter(
    (b) => b.type !== 'divider' && b.content.trim().length > 0
  );
  const outputNonDivider = outputBlocks.filter(
    (b) => b.type !== 'divider' && b.content.trim().length > 0
  );

  const inputChars = countMeaningfulChars(inputNonDivider);
  const outputChars = countMeaningfulChars(outputNonDivider);

  const inCode = inputNonDivider.filter((b) => b.type === 'code').length;
  const outCode = outputNonDivider.filter((b) => b.type === 'code').length;
  const inTable = inputNonDivider.filter((b) => b.type === 'table').length;
  const outTable = outputNonDivider.filter((b) => b.type === 'table').length;

  const lostCodeBlocks = Math.max(0, inCode - outCode);
  const lostTableBlocks = Math.max(0, inTable - outTable);

  const retentionRatio = inputChars > 0 ? outputChars / inputChars : 1;

  let status: RetentionStatus = 'ok';
  if (inputChars >= 120) {
    if (
      retentionRatio < 0.65 ||
      (outputNonDivider.length === 0 && inputNonDivider.length > 0)
    ) {
      status = 'severe_loss';
    } else if (retentionRatio < 0.8 || lostCodeBlocks > 0) {
      status = 'low_retention';
    }
  }

  return {
    inputChars,
    outputChars,
    inputBlockCount: inputNonDivider.length,
    outputBlockCount: outputNonDivider.length,
    retentionRatio,
    lostCodeBlocks,
    lostTableBlocks,
    status,
  };
}

/**
 * Splits long documents into section-aware chunks so full-document restructuring
 * stays within output token budgets without summarizing or omitting details.
 */
export function splitBlocksForLosslessRestructure(
  blocks: CommittedBlockInput[],
  maxBlocksPerChunk = 35,
  maxCharsPerChunk = 4200
): CommittedBlockInput[][] {
  if (blocks.length === 0) return [];

  const totalChars = countMeaningfulChars(blocks);
  if (blocks.length <= maxBlocksPerChunk && totalChars <= maxCharsPerChunk) {
    return [blocks];
  }

  const softBlocks = Math.max(1, Math.floor(maxBlocksPerChunk * 0.7));
  const softChars = Math.max(200, Math.floor(maxCharsPerChunk * 0.75));

  const chunks: CommittedBlockInput[][] = [];
  let current: CommittedBlockInput[] = [];
  let currentChars = 0;

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const blockChars =
      block.type === 'divider' ? 0 : block.content.replace(/\s+/g, '').length;

    const isMajorHeading =
      block.type === 'heading1' || block.type === 'heading2';
    const isTopLevel = (block.indent ?? 0) === 0;
    const prevWasDivider =
      current.length > 0 && current[current.length - 1].type === 'divider';

    const wouldExceedHard =
      current.length > 0 &&
      (current.length + 1 > maxBlocksPerChunk ||
        currentChars + blockChars > maxCharsPerChunk);

    const isPastSoft =
      current.length >= softBlocks || currentChars >= softChars;

    const shouldSplitHere =
      current.length > 0 &&
      (wouldExceedHard ||
        (isPastSoft && (isMajorHeading || prevWasDivider || isTopLevel)));

    if (shouldSplitHere) {
      chunks.push(current);
      current = [];
      currentChars = 0;
    }

    current.push(block);
    currentChars += blockChars;
  }

  if (current.length > 0) {
    chunks.push(current);
  }

  return chunks;
}
