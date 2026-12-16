import type {
  Block,
  BlockType,
  DiffSegment,
  TocItem,
  TocProposal,
} from '../types/editor';

export interface ParsedBlockItem {
  type: BlockType;
  content: string;
  indent?: number;
  checked?: boolean;
}

/**
 * Detects Notion-style Markdown line-start shortcuts including full-width Japanese IME inputs
 * (e.g. `・`, `＃ `, `１． `, `＞ `, `ーーー`, full-width spaces).
 */
export function detectMarkdownShortcut(
  text: string
): { type: BlockType; strippedContent: string } | null {
  const h3 = text.match(/^(?:###|＃＃＃)[\s\u3000]([\s\S]*)$/);
  if (h3) {
    return { type: 'heading3', strippedContent: h3[1] };
  }
  const h2 = text.match(/^(?:##|＃＃)[\s\u3000]([\s\S]*)$/);
  if (h2) {
    return { type: 'heading2', strippedContent: h2[1] };
  }
  const h1 = text.match(/^(?:#|＃)[\s\u3000]([\s\S]*)$/);
  if (h1) {
    return { type: 'heading1', strippedContent: h1[1] };
  }

  const todo = text.match(
    /^(?:[-－][\s\u3000])?[\[［][\s\u3000]?[\]］][\s\u3000]([\s\S]*)$/
  );
  if (todo) {
    return { type: 'todo', strippedContent: todo[1] };
  }

  // Full-width Japanese nakaguro (`・`) converts directly like Notion's `- `
  const nakaguro = text.match(/^・[\s\u3000]?([\s\S]*)$/);
  if (nakaguro) {
    return { type: 'bullet', strippedContent: nakaguro[1] };
  }

  const bullet = text.match(/^(?:[-－*＊])[\s\u3000]([\s\S]*)$/);
  if (bullet) {
    return { type: 'bullet', strippedContent: bullet[1] };
  }

  const numbered = text.match(/^[0-9０-９]+[.．。][\s\u3000]([\s\S]*)$/);
  if (numbered) {
    return { type: 'numbered', strippedContent: numbered[1] };
  }

  const quote = text.match(/^[>＞][\s\u3000]([\s\S]*)$/);
  if (quote) {
    return { type: 'quote', strippedContent: quote[1] };
  }

  const code = text.match(/^(?:```|｀｀｀)(?:[\s\u3000]([\s\S]*))?$/);
  if (code) {
    return { type: 'code', strippedContent: (code[1] ?? '').trimStart() };
  }

  if (/^(?:---|ーーー|－－－)$/.test(text)) {
    return { type: 'divider', strippedContent: '' };
  }

  return null;
}

export function slugifyHeading(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-');
}

export function extractToc(blocks: Block[]): TocItem[] {
  const items: TocItem[] = [];
  for (const block of blocks) {
    if (
      block.type === 'heading1' ||
      block.type === 'heading2' ||
      block.type === 'heading3'
    ) {
      const text = block.content.trim();
      if (!text) continue;
      items.push({
        id: `toc-${block.id}`,
        blockId: block.id,
        level: block.type === 'heading1' ? 1 : block.type === 'heading2' ? 2 : 3,
        text,
      });
    }
  }
  return items;
}

export function normalizeMarkdownSpacing(md: string): string {
  return md
    .replace(/[ \t]+$/gm, '')
    .replace(/\r\n?/g, '\n')
    .replace(
      /^([ \t]*(?:[-*]|\d+\.)[ \t]+[^\n]+)\n{2,}(?=[ \t]*(?:[-*]|\d+\.)[ \t]+)/gm,
      '$1\n'
    )
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function blocksToMarkdown(
  title: string,
  blocks: Block[],
  includeToc = true
): string {
  const nonEmpty = blocks.filter(
    (b) => b.content.trim().length > 0 || b.type === 'divider'
  );

  const tocItems = extractToc(nonEmpty);
  const tocLines = tocItems.map((item) => {
    const indent = item.level === 3 ? '  ' : '';
    return `${indent}- [${item.text}](#${slugifyHeading(item.text)})`;
  });
  const tocSection =
    includeToc && tocLines.length > 0 ? `## 目次\n\n${tocLines.join('\n')}` : '';

  let numberedCounters = new Map<number, number>();
  const renderedItems: Array<{ isList: boolean; text: string }> = [];

  for (const block of nonEmpty) {
    const indentLevel = Math.max(0, Math.min(4, block.indent ?? 0));
    const indentPrefix = '  '.repeat(indentLevel);

    if (block.type !== 'numbered') {
      numberedCounters = new Map();
    }
    const text = block.content.trim();
    switch (block.type) {
      case 'heading1':
        renderedItems.push({ isList: false, text: `# ${text}` });
        break;
      case 'heading2':
        renderedItems.push({ isList: false, text: `## ${text}` });
        break;
      case 'heading3':
        renderedItems.push({ isList: false, text: `### ${text}` });
        break;
      case 'bullet':
        renderedItems.push({ isList: true, text: `${indentPrefix}- ${text}` });
        break;
      case 'numbered': {
        const nextNum = (numberedCounters.get(indentLevel) ?? 0) + 1;
        numberedCounters.set(indentLevel, nextNum);
        renderedItems.push({
          isList: true,
          text: `${indentPrefix}${nextNum}. ${text}`,
        });
        break;
      }
      case 'quote':
        renderedItems.push({
          isList: false,
          text: text
            .split('\n')
            .map((line) => `> ${line}`)
            .join('\n'),
        });
        break;
      case 'callout':
        renderedItems.push({
          isList: false,
          text: `> [!NOTE]\n${text
            .split('\n')
            .map((line) => `> ${line}`)
            .join('\n')}`,
        });
        break;
      case 'code':
        renderedItems.push({
          isList: false,
          text: `\`\`\`\n${block.content}\n\`\`\``,
        });
        break;
      case 'todo':
        renderedItems.push({
          isList: true,
          text: `${indentPrefix}- [${block.checked ? 'x' : ' '}] ${text}`,
        });
        break;
      case 'table':
        renderedItems.push({ isList: false, text });
        break;
      case 'divider':
        renderedItems.push({ isList: false, text: '---' });
        break;
      default:
        renderedItems.push({ isList: false, text });
        break;
    }
  }

  let bodyMarkdown = '';
  for (let i = 0; i < renderedItems.length; i++) {
    const item = renderedItems[i];
    if (i === 0) {
      bodyMarkdown = item.text;
    } else {
      const prev = renderedItems[i - 1];
      const sep = prev.isList && item.isList ? '\n' : '\n\n';
      bodyMarkdown += `${sep}${item.text}`;
    }
  }

  const parts = [`# ${title.trim() || '無題ドキュメント'}`];
  if (tocSection) parts.push(tocSection);
  if (bodyMarkdown) parts.push(bodyMarkdown);
  return normalizeMarkdownSpacing(parts.join('\n\n'));
}

function measureLeadingIndent(line: string): number {
  const match = line.match(/^([ \t\u3000]*)/);
  if (!match) return 0;
  let spaces = 0;
  for (const ch of match[1]) {
    spaces += ch === '\t' || ch === '\u3000' ? 2 : 1;
  }
  return Math.max(0, Math.min(4, Math.floor(spaces / 2)));
}

export interface ParsedMarkdownTable {
  headers: string[];
  rows: string[][];
}

export function isMarkdownTableSeparatorLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  return /^\|?\s*:?-{2,}:?\s*(?:\|\s*:?-{2,}:?\s*)+\|?$/.test(trimmed);
}

function splitTableRowCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

export function parseMarkdownTable(content: string): ParsedMarkdownTable | null {
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;
  if (!lines[0].includes('|') || !isMarkdownTableSeparatorLine(lines[1])) {
    return null;
  }

  const headers = splitTableRowCells(lines[0]);
  if (headers.length < 2) return null;

  const colCount = headers.length;
  const rows = lines.slice(2).map((line) => {
    const cells = splitTableRowCells(line);
    const normalized = Array.from({ length: colCount }, (_, idx) => cells[idx] ?? '');
    return normalized;
  });

  return { headers, rows };
}

export function formatMarkdownTable(
  headers: string[],
  rows: string[][]
): string {
  const safeHeaders = headers.length > 0 ? headers : ['項目', '内容'];
  const colCount = safeHeaders.length;
  const escapeCell = (s: string) => s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();

  const headerLine = `| ${safeHeaders.map(escapeCell).join(' | ')} |`;
  const sepLine = `| ${safeHeaders.map(() => '---').join(' | ')} |`;
  const rowLines = rows.map((r) => {
    const cells = Array.from({ length: colCount }, (_, i) => escapeCell(r[i] ?? ''));
    return `| ${cells.join(' | ')} |`;
  });
  return [headerLine, sepLine, ...rowLines].join('\n');
}

export function createDefaultMarkdownTable(): string {
  return formatMarkdownTable(
    ['項目', '内容', '備考'],
    [
      ['項目A', '詳細を記入', '-'],
      ['項目B', '詳細を記入', '-'],
    ]
  );
}

export function parseMarkdownSnippetToBlocks(snippet: string): ParsedBlockItem[] {
  const lines = snippet.replace(/^\uFEFF/, '').split(/\r?\n/);
  const result: ParsedBlockItem[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const indent = measureLeadingIndent(line);
    const trimmed = line.trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    // Markdown table block (`| col1 | col2 |` + `| --- | --- |`)
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isMarkdownTableSeparatorLine(lines[i + 1])
    ) {
      const tableLines = [trimmed, lines[i + 1].trim()];
      i += 2;
      while (i < lines.length && lines[i].trim().includes('|')) {
        tableLines.push(lines[i].trim());
        i += 1;
      }
      result.push({ type: 'table', content: tableLines.join('\n') });
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```') || trimmed.startsWith('｀｀｀')) {
      const codeLines: string[] = [];
      i += 1;
      while (
        i < lines.length &&
        !lines[i].trim().startsWith('```') &&
        !lines[i].trim().startsWith('｀｀｀')
      ) {
        codeLines.push(lines[i]);
        i += 1;
      }
      i += 1;
      result.push({ type: 'code', content: codeLines.join('\n') });
      continue;
    }

    // Callout block (`> [!NOTE] ...`)
    if (/^[>＞]\s*\[![^\]]+\]/.test(trimmed)) {
      const calloutLines: string[] = [];
      const firstHeader = trimmed
        .replace(/^[>＞]\s*\[![^\]]+\]\s*/, '')
        .trim();
      if (firstHeader) calloutLines.push(firstHeader);
      i += 1;
      while (i < lines.length && /^[>＞]/.test(lines[i].trim())) {
        calloutLines.push(lines[i].trim().replace(/^[>＞]\s?/, ''));
        i += 1;
      }
      result.push({ type: 'callout', content: calloutLines.join('\n') });
      continue;
    }

    if (/^(?:###|＃＃＃)[\s\u3000]+/.test(trimmed)) {
      result.push({
        type: 'heading3',
        content: trimmed.replace(/^(?:###|＃＃＃)[\s\u3000]+/, '').trim(),
      });
    } else if (/^(?:##|＃＃)[\s\u3000]+/.test(trimmed)) {
      result.push({
        type: 'heading2',
        content: trimmed.replace(/^(?:##|＃＃)[\s\u3000]+/, '').trim(),
      });
    } else if (/^(?:#|＃)[\s\u3000]+/.test(trimmed)) {
      result.push({
        type: 'heading1',
        content: trimmed.replace(/^(?:#|＃)[\s\u3000]+/, '').trim(),
      });
    } else if (/^(?:[-－*＊][\s\u3000]+)?[\[［][\s\u3000xX]?[\]］][\s\u3000]+/.test(trimmed)) {
      const checked = /[\[［][xX][\]］]/.test(trimmed);
      result.push({
        type: 'todo',
        content: trimmed
          .replace(/^(?:[-－*＊][\s\u3000]+)?[\[［][\s\u3000xX]?[\]］][\s\u3000]+/, '')
          .trim(),
        indent,
        checked,
      });
    } else if (/^・[\s\u3000]?/.test(trimmed)) {
      result.push({
        type: 'bullet',
        content: trimmed.replace(/^・[\s\u3000]?/, '').trim(),
        indent,
      });
    } else if (/^(?:[-－*＊])[\s\u3000]+/.test(trimmed)) {
      result.push({
        type: 'bullet',
        content: trimmed.replace(/^(?:[-－*＊])[\s\u3000]+/, '').trim(),
        indent,
      });
    } else if (/^[0-9０-９]+[.．。][\s\u3000]+/.test(trimmed)) {
      result.push({
        type: 'numbered',
        content: trimmed.replace(/^[0-9０-９]+[.．。][\s\u3000]+/, '').trim(),
        indent,
      });
    } else if (/^[>＞][\s\u3000]?/.test(trimmed)) {
      result.push({
        type: 'quote',
        content: trimmed.replace(/^[>＞][\s\u3000]?/, '').trim(),
      });
    } else if (/^(?:---|ーーー|－－－)$/.test(trimmed)) {
      result.push({ type: 'divider', content: '' });
    } else {
      result.push({ type: 'paragraph', content: trimmed });
    }
    i += 1;
  }

  return result;
}

/**
 * Parses an imported `.md` file into a document title and structured blocks.
 * Strips an auto-generated `## 目次` section if followed by anchor links.
 */
export function parseMarkdownDocument(
  rawText: string,
  fallbackTitle: string
): { title: string; blocks: ParsedBlockItem[] } {
  const parsed = parseMarkdownSnippetToBlocks(rawText);
  let title = fallbackTitle.replace(/\.(md|markdown|txt)$/i, '').trim() || '無題ドキュメント';
  let body = parsed;

  if (body.length > 0 && body[0].type === 'heading1' && body[0].content.trim()) {
    title = body[0].content.trim();
    body = body.slice(1);
  }

  // Strip auto-exported `## 目次` block + following anchor link bullets
  const tocIdx = body.findIndex(
    (b) => b.type === 'heading2' && b.content.trim() === '目次'
  );
  if (tocIdx === 0) {
    let endToc = 1;
    while (
      endToc < body.length &&
      body[endToc].type === 'bullet' &&
      /^\[[^\]]+\]\(#[^)]+\)$/.test(body[endToc].content.trim())
    ) {
      endToc += 1;
    }
    if (endToc > 1) {
      body = body.slice(endToc);
    }
  }

  return { title, blocks: body };
}

function getHeadingLevel(type: BlockType): number | null {
  if (type === 'heading1') return 1;
  if (type === 'heading2') return 2;
  if (type === 'heading3') return 3;
  return null;
}

function isListType(type: BlockType): boolean {
  return type === 'bullet' || type === 'numbered' || type === 'todo';
}

/**
 * Returns the inclusive `[start, end]` slice representing a block and its child elements
 * (a heading and all blocks beneath it until the next heading of equal or higher level,
 * or a list item and its deeper-indented sub-items).
 */
export function getBlockSubtreeRange(
  blocks: Block[],
  blockId: string
): [number, number] {
  const start = blocks.findIndex((b) => b.id === blockId);
  if (start === -1) return [-1, -1];

  const root = blocks[start];
  const rootHeadingLevel = getHeadingLevel(root.type);

  if (rootHeadingLevel !== null) {
    let end = start;
    for (let i = start + 1; i < blocks.length; i++) {
      const lvl = getHeadingLevel(blocks[i].type);
      if (lvl !== null && lvl <= rootHeadingLevel) {
        break;
      }
      end = i;
    }
    return [start, end];
  }

  if (isListType(root.type)) {
    const rootIndent = root.indent ?? 0;
    let end = start;
    for (let i = start + 1; i < blocks.length; i++) {
      if (!isListType(blocks[i].type) || (blocks[i].indent ?? 0) <= rootIndent) {
        break;
      }
      end = i;
    }
    return [start, end];
  }

  return [start, start];
}

/**
 * Moves a block together with its child subtree to `targetBlockId`.
 * Prevents moving a parent inside its own children and keeps target heading sections intact.
 */
export function moveBlockSubtree(
  blocks: Block[],
  sourceBlockId: string,
  targetBlockId: string
): Block[] {
  if (sourceBlockId === targetBlockId) return blocks;
  const [start, end] = getBlockSubtreeRange(blocks, sourceBlockId);
  if (start === -1) return blocks;

  const targetIdx = blocks.findIndex((b) => b.id === targetBlockId);
  if (targetIdx === -1 || (targetIdx >= start && targetIdx <= end)) {
    return blocks;
  }

  const movingDown = start < targetIdx;
  const srcHeadingLevel = getHeadingLevel(blocks[start].type);
  const tgtHeadingLevel = getHeadingLevel(blocks[targetIdx].type);

  let insertOriginalIdx = targetIdx;
  if (movingDown) {
    if (
      srcHeadingLevel !== null &&
      tgtHeadingLevel !== null &&
      tgtHeadingLevel <= srcHeadingLevel
    ) {
      const [, tgtEnd] = getBlockSubtreeRange(blocks, targetBlockId);
      insertOriginalIdx = tgtEnd + 1;
    } else {
      insertOriginalIdx = targetIdx + 1;
    }
  }

  const subtree = blocks.slice(start, end + 1);
  const remaining = [
    ...blocks.slice(0, start),
    ...blocks.slice(end + 1),
  ];

  const adjustedInsert =
    insertOriginalIdx > end
      ? insertOriginalIdx - subtree.length
      : insertOriginalIdx;
  const clampedInsert = Math.max(0, Math.min(remaining.length, adjustedInsert));

  const next = [...remaining];
  next.splice(clampedInsert, 0, ...subtree);
  return next;
}

/**
 * Moves a heading section (and all child blocks under it) before the previous sibling heading
 * or after the next sibling heading.
 */
export function moveSectionByStep(
  blocks: Block[],
  headingId: string,
  direction: 'up' | 'down'
): Block[] {
  const [start, end] = getBlockSubtreeRange(blocks, headingId);
  if (start === -1) return blocks;
  const srcLevel = getHeadingLevel(blocks[start].type);
  if (srcLevel === null) return blocks;

  if (direction === 'up') {
    let prevHeadingIdx = -1;
    for (let i = start - 1; i >= 0; i--) {
      const lvl = getHeadingLevel(blocks[i].type);
      if (lvl !== null && lvl <= srcLevel) {
        prevHeadingIdx = i;
        break;
      }
    }
    if (prevHeadingIdx === -1) return blocks;
    return moveBlockSubtree(blocks, headingId, blocks[prevHeadingIdx].id);
  }

  // direction === 'down'
  let nextHeadingIdx = -1;
  for (let i = end + 1; i < blocks.length; i++) {
    const lvl = getHeadingLevel(blocks[i].type);
    if (lvl !== null && lvl <= srcLevel) {
      nextHeadingIdx = i;
      break;
    }
  }
  if (nextHeadingIdx === -1) return blocks;
  return moveBlockSubtree(blocks, headingId, blocks[nextHeadingIdx].id);
}

/**
 * Rebuilds document headings cleanly from AI TOC proposals:
 * maps old heading anchors to their following content blocks, strips old headings
 * to avoid duplicates/order corruption, and inserts proposals in monotonic order.
 */
export function applyTocProposalsToBlocks(
  blocks: Block[],
  proposals: TocProposal[],
  createHeadingId: () => string
): Block[] {
  if (proposals.length === 0) return blocks;

  const headingToContentAnchor = new Map<string, string | null>();
  for (let i = 0; i < blocks.length; i++) {
    if (getHeadingLevel(blocks[i].type) === null) continue;
    let anchor: string | null = null;
    for (let j = i + 1; j < blocks.length; j++) {
      if (getHeadingLevel(blocks[j].type) === null) {
        anchor = blocks[j].id;
        break;
      }
    }
    headingToContentAnchor.set(blocks[i].id, anchor);
  }

  const contentBlocks = blocks.filter(
    (b) => getHeadingLevel(b.type) === null
  );
  const lastContent = contentBlocks[contentBlocks.length - 1];
  const appendContentIdx =
    lastContent && lastContent.content.trim() === '' && lastContent.status === 'editing'
      ? contentBlocks.length - 1
      : contentBlocks.length;

  const insertionsByIdx = new Map<number, Block[]>();
  const seenTitles = new Set<string>();
  let minIdx = 0;

  for (const proposal of proposals) {
    const cleanTitle = proposal.title.trim();
    if (!cleanTitle) continue;
    const normalized = cleanTitle.toLowerCase();
    if (seenTitles.has(normalized)) continue;
    seenTitles.add(normalized);

    let anchorId: string | null = null;
    if (proposal.insertBeforeBlockId) {
      if (headingToContentAnchor.has(proposal.insertBeforeBlockId)) {
        anchorId = headingToContentAnchor.get(proposal.insertBeforeBlockId) ?? null;
      } else {
        anchorId = proposal.insertBeforeBlockId;
      }
    }

    const foundIdx = anchorId
      ? contentBlocks.findIndex((b) => b.id === anchorId)
      : -1;
    const rawTargetIdx = foundIdx !== -1 ? foundIdx : appendContentIdx;
    const targetIdx = Math.max(minIdx, Math.min(appendContentIdx, rawTargetIdx));
    minIdx = targetIdx;

    const headingBlock: Block = {
      id: createHeadingId(),
      type:
        proposal.level === 1
          ? 'heading1'
          : proposal.level === 3
          ? 'heading3'
          : 'heading2',
      content: cleanTitle,
      status: 'synced',
      revision: 1,
      lastSyncedRevision: 1,
      editReason:
        proposal.reason ||
        'AIの構造化目次案をもとに見出しを再構成しました。',
    };

    const list = insertionsByIdx.get(targetIdx) ?? [];
    list.push(headingBlock);
    insertionsByIdx.set(targetIdx, list);
  }

  const result: Block[] = [];
  for (let i = 0; i <= contentBlocks.length; i++) {
    const before = insertionsByIdx.get(i);
    if (before) {
      result.push(...before);
    }
    if (i < contentBlocks.length) {
      result.push(contentBlocks[i]);
    }
  }
  return result;
}

/**
 * Returns IDs of related blocks when the user Ctrl/Cmd+Clicks a 6-dot block handle:
 * - Heading: the heading and its entire section subtree
 * - List item: its nested subtree if parent, or the contiguous list run
 * - Other block: all blocks in the same parent heading section (or contiguous same-type blocks)
 */
export function getRelatedBlockIds(blocks: Block[], blockId: string): string[] {
  const idx = blocks.findIndex((b) => b.id === blockId);
  if (idx === -1) return [];

  const target = blocks[idx];
  const headingLvl = getHeadingLevel(target.type);
  if (headingLvl !== null) {
    const [start, end] = getBlockSubtreeRange(blocks, blockId);
    return blocks.slice(start, end + 1).map((b) => b.id);
  }

  if (isListType(target.type)) {
    const [subStart, subEnd] = getBlockSubtreeRange(blocks, blockId);
    if (subEnd > subStart) {
      return blocks.slice(subStart, subEnd + 1).map((b) => b.id);
    }
    let start = idx;
    while (start > 0 && isListType(blocks[start - 1].type)) {
      start -= 1;
    }
    let end = idx;
    while (end < blocks.length - 1 && isListType(blocks[end + 1].type)) {
      end += 1;
    }
    return blocks.slice(start, end + 1).map((b) => b.id);
  }

  // Paragraph / quote / callout / code: select containing heading section if inside one
  let parentHeadingIdx = -1;
  for (let i = idx - 1; i >= 0; i--) {
    if (getHeadingLevel(blocks[i].type) !== null) {
      parentHeadingIdx = i;
      break;
    }
  }
  if (parentHeadingIdx !== -1) {
    const [secStart, secEnd] = getBlockSubtreeRange(
      blocks,
      blocks[parentHeadingIdx].id
    );
    return blocks.slice(secStart, secEnd + 1).map((b) => b.id);
  }

  // No parent heading: contiguous blocks of the same type
  let start = idx;
  while (start > 0 && blocks[start - 1].type === target.type) {
    start -= 1;
  }
  let end = idx;
  while (end < blocks.length - 1 && blocks[end + 1].type === target.type) {
    end += 1;
  }
  return blocks.slice(start, end + 1).map((b) => b.id);
}

/**
 * Determines the best insertion block ID and human-readable section label for a concrete example.
 */
export function suggestExampleInsertionTarget(
  blocks: Block[],
  preferredBlockId?: string,
  textHint?: string
): { afterBlockId: string | null; sectionLabel: string } {
  const nonEmpty = blocks.filter(
    (b) => b.content.trim().length > 0 && b.type !== 'divider'
  );
  if (nonEmpty.length === 0) {
    return { afterBlockId: null, sectionLabel: 'ドキュメント先頭' };
  }

  const getSectionTitleForIndex = (idx: number): string | null => {
    for (let i = idx; i >= 0; i--) {
      if (getHeadingLevel(blocks[i].type) !== null && blocks[i].content.trim()) {
        return blocks[i].content.trim();
      }
    }
    return null;
  };

  // Check if preferredBlockId points to an interior block explicitly
  if (preferredBlockId) {
    const prefIdx = blocks.findIndex((b) => b.id === preferredBlockId);
    if (prefIdx !== -1 && blocks[prefIdx].content.trim()) {
      const headingLvl = getHeadingLevel(blocks[prefIdx].type);
      if (headingLvl !== null) {
        const [, secEnd] = getBlockSubtreeRange(blocks, preferredBlockId);
        const endBlock = blocks[secEnd];
        const targetId =
          endBlock.content.trim() ? endBlock.id : preferredBlockId;
        return {
          afterBlockId: targetId,
          sectionLabel: `「${blocks[prefIdx].content.trim()}」セクションの末尾`,
        };
      }
      const secTitle = getSectionTitleForIndex(prefIdx);
      return {
        afterBlockId: preferredBlockId,
        sectionLabel: secTitle
          ? `「${secTitle}」の直後`
          : '関連ブロックの直後',
      };
    }
  }

  // Try keyword matching against existing heading sections
  if (textHint) {
    const headings = blocks
      .map((b, idx) => ({ b, idx, lvl: getHeadingLevel(b.type) }))
      .filter((x) => x.lvl !== null && x.b.content.trim().length > 0);
    for (const h of headings) {
      const titleWords = h.b.content
        .trim()
        .split(/[\s、。・:：/]+/)
        .filter((w) => w.length >= 2);
      if (titleWords.some((w) => textHint.includes(w))) {
        const [, secEnd] = getBlockSubtreeRange(blocks, h.b.id);
        const endBlock = blocks[secEnd]?.content.trim() ? blocks[secEnd] : h.b;
        return {
          afterBlockId: endBlock.id,
          sectionLabel: `「${h.b.content.trim()}」セクションの末尾`,
        };
      }
    }
  }

  const lastBlock = nonEmpty[nonEmpty.length - 1];
  const lastIdx = blocks.findIndex((b) => b.id === lastBlock.id);
  const secTitle = getSectionTitleForIndex(lastIdx);
  return {
    afterBlockId: lastBlock.id,
    sectionLabel: secTitle
      ? `「${secTitle}」セクションの末尾`
      : 'ドキュメント末尾',
  };
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function hasInlineMarkdownSyntax(text: string): boolean {
  return /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)]+\))/.test(text);
}

/**
 * Safely renders inline Markdown (`**bold**`, `*italic*`, `` `code` ``, `[label](url)`)
 * into sanitized HTML for unfocused block preview.
 */
export function renderInlineMarkdownHtml(text: string): string {
  const escaped = escapeHtml(text);
  return escaped
    .replace(
      /`([^`]+)`/g,
      '<code class="inline-md-code">$1</code>'
    )
    .replace(
      /\*\*([^*]+)\*\*/g,
      '<strong class="font-semibold text-[#1F2326]">$1</strong>'
    )
    .replace(
      /(^|[^*])\*([^*]+)\*(?!\*)/g,
      '$1<em class="italic">$2</em>'
    )
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noreferrer" class="text-[#1E5F8A] underline underline-offset-2">$1</a>'
    )
    .replace(/\n/g, '<br />');
}

/**
 * Lightweight character/token prefix-suffix diff for concise before/after inspection.
 */
export function computeSimpleDiff(before: string, after: string): DiffSegment[] {
  if (before === after) {
    return [{ kind: 'same', text: after }];
  }

  let prefixLen = 0;
  const minLen = Math.min(before.length, after.length);
  while (prefixLen < minLen && before[prefixLen] === after[prefixLen]) {
    prefixLen += 1;
  }

  let suffixLen = 0;
  while (
    suffixLen < minLen - prefixLen &&
    before[before.length - 1 - suffixLen] === after[after.length - 1 - suffixLen]
  ) {
    suffixLen += 1;
  }

  const segments: DiffSegment[] = [];
  const prefix = before.slice(0, prefixLen);
  const removed = before.slice(prefixLen, before.length - suffixLen);
  const added = after.slice(prefixLen, after.length - suffixLen);
  const suffix = before.slice(before.length - suffixLen);

  if (prefix) segments.push({ kind: 'same', text: prefix });
  if (removed) segments.push({ kind: 'removed', text: removed });
  if (added) segments.push({ kind: 'added', text: added });
  if (suffix) segments.push({ kind: 'same', text: suffix });

  return segments;
}
