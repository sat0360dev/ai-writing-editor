import { marked } from 'marked';
import type { Block, DocumentData } from '../types/editor';
import {
  blocksToMarkdown,
  extractToc,
  normalizeMarkdownSpacing,
  parseMarkdownTable,
} from './markdown';

export type ExportAudience = 'self' | 'ai' | 'others';

/**
 * Strips inline Markdown syntax (`**bold**`, `*italic*`, `` `code` ``, `[label](url)`)
 * into clean human-readable plain text.
 */
export function stripInlineMarkdown(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ($2)')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/_(.+?)_/g, '$1')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/`([^`]+)`/g, '$1');
}

/**
 * Serializes editor blocks into clean, readable plain text without Markdown symbols.
 */
export function blocksToPlainText(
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
    return `${indent}・${stripInlineMarkdown(item.text)}`;
  });
  const tocSection =
    includeToc && tocLines.length > 0
      ? `■ 目次\n${tocLines.join('\n')}`
      : '';

  let numberedCounters = new Map<number, number>();
  const renderedItems: Array<{ isList: boolean; text: string }> = [];

  for (const block of nonEmpty) {
    const indentLevel = Math.max(0, Math.min(4, block.indent ?? 0));
    const indentPrefix = '  '.repeat(indentLevel);

    if (block.type !== 'numbered') {
      numberedCounters = new Map();
    }

    const clean = stripInlineMarkdown(block.content.trim());
    switch (block.type) {
      case 'heading1':
        renderedItems.push({ isList: false, text: `■ ${clean}` });
        break;
      case 'heading2':
        renderedItems.push({ isList: false, text: `■ ${clean}` });
        break;
      case 'heading3':
        renderedItems.push({ isList: false, text: `▼ ${clean}` });
        break;
      case 'bullet':
        renderedItems.push({ isList: true, text: `${indentPrefix}・${clean}` });
        break;
      case 'numbered': {
        const nextNum = (numberedCounters.get(indentLevel) ?? 0) + 1;
        numberedCounters.set(indentLevel, nextNum);
        renderedItems.push({
          isList: true,
          text: `${indentPrefix}${nextNum}. ${clean}`,
        });
        break;
      }
      case 'todo':
        renderedItems.push({
          isList: true,
          text: `${indentPrefix}${block.checked ? '[完了]' : '[未完了]'} ${clean}`,
        });
        break;
      case 'quote':
        renderedItems.push({
          isList: false,
          text: clean
            .split('\n')
            .map((line) => `｜ ${line}`)
            .join('\n'),
        });
        break;
      case 'callout':
        renderedItems.push({
          isList: false,
          text: `【補足】\n${clean}`,
        });
        break;
      case 'code':
        renderedItems.push({
          isList: false,
          text: block.content.trim(),
        });
        break;
      case 'table': {
        const tbl = parseMarkdownTable(block.content);
        if (tbl) {
          const tableText = [
            tbl.headers.map(stripInlineMarkdown).join(' | '),
            ...tbl.rows.map((r) => r.map(stripInlineMarkdown).join(' | ')),
          ].join('\n');
          renderedItems.push({ isList: false, text: tableText });
        } else {
          renderedItems.push({ isList: false, text: clean });
        }
        break;
      }
      case 'divider':
        renderedItems.push({
          isList: false,
          text: '----------------------------------------',
        });
        break;
      default:
        renderedItems.push({ isList: false, text: clean });
        break;
    }
  }

  let bodyText = '';
  for (let i = 0; i < renderedItems.length; i++) {
    const item = renderedItems[i];
    if (i === 0) {
      bodyText = item.text;
    } else {
      const prev = renderedItems[i - 1];
      const sep = prev.isList && item.isList ? '\n' : '\n\n';
      bodyText += `${sep}${item.text}`;
    }
  }

  const docTitle = stripInlineMarkdown(title.trim() || '無題ドキュメント');
  const parts = [docTitle];
  if (tocSection) parts.push(tocSection);
  if (bodyText) parts.push(bodyText);

  return parts.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Converts a Markdown string (e.g., AI-polished output) into clean plain text.
 */
export function markdownToPlainText(markdown: string): string {
  const lines = normalizeMarkdownSpacing(markdown).split('\n');
  const out: string[] = [];
  let inCodeFence = false;
  let isFirstTitle = true;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (/^```/.test(trimmed)) {
      inCodeFence = !inCodeFence;
      continue;
    }
    if (inCodeFence) {
      out.push(rawLine);
      continue;
    }
    if (!trimmed) {
      out.push('');
      continue;
    }
    if (/^#\s+/.test(trimmed) && isFirstTitle) {
      isFirstTitle = false;
      out.push(stripInlineMarkdown(trimmed.replace(/^#\s+/, '')));
      continue;
    }
    isFirstTitle = false;
    if (/^#{1,2}\s+/.test(trimmed)) {
      out.push(`■ ${stripInlineMarkdown(trimmed.replace(/^#{1,2}\s+/, ''))}`);
    } else if (/^#{3,6}\s+/.test(trimmed)) {
      out.push(`▼ ${stripInlineMarkdown(trimmed.replace(/^#{3,6}\s+/, ''))}`);
    } else if (/^>\s*\[!NOTE\]/i.test(trimmed)) {
      out.push('【補足】');
    } else if (/^>\s*/.test(trimmed)) {
      out.push(`｜ ${stripInlineMarkdown(trimmed.replace(/^>\s*/, ''))}`);
    } else if (/^[-*]\s+\[[xX ]\]\s+/.test(trimmed)) {
      const done = /^[-*]\s+\[[xX]\]/.test(trimmed);
      const leading = rawLine.match(/^(\s*)/)?.[1] ?? '';
      const indent = '  '.repeat(Math.floor(leading.length / 2));
      const body = trimmed.replace(/^[-*]\s+\[[xX ]\]\s+/, '');
      out.push(`${indent}${done ? '[完了]' : '[未完了]'} ${stripInlineMarkdown(body)}`);
    } else if (/^([ \t]*)[-*]\s+/.test(rawLine)) {
      const leading = rawLine.match(/^([ \t]*)/)?.[1] ?? '';
      const indent = '  '.repeat(Math.floor(leading.length / 2));
      const body = trimmed.replace(/^[-*]\s+/, '');
      const tocLink = body.match(/^\[([^\]]+)\]\(#[^)]+\)$/);
      out.push(
        `${indent}・${stripInlineMarkdown(tocLink ? tocLink[1] : body)}`
      );
    } else if (/^([ \t]*)\d+\.\s+/.test(rawLine)) {
      const leading = rawLine.match(/^([ \t]*)/)?.[1] ?? '';
      const indent = '  '.repeat(Math.floor(leading.length / 2));
      out.push(`${indent}${stripInlineMarkdown(trimmed)}`);
    } else if (/^---+$/.test(trimmed)) {
      out.push('----------------------------------------');
    } else {
      out.push(stripInlineMarkdown(trimmed));
    }
  }

  return out
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Renders rich HTML suitable for pasting into Google Docs via ClipboardItem.
 */
export function blocksToRichHtml(
  title: string,
  blocks: Block[],
  includeToc = true
): string {
  const md = blocksToMarkdown(title, blocks, includeToc);
  const bodyHtml = marked.parse(md, { async: false }) as string;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="font-family: 'Noto Sans JP', 'Yu Gothic UI', sans-serif; color: #1f2326; line-height: 1.7;">${bodyHtml}</body></html>`;
}

export function markdownToRichHtml(markdown: string): string {
  const bodyHtml = marked.parse(normalizeMarkdownSpacing(markdown), {
    async: false,
  }) as string;
  return `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body style="font-family: 'Noto Sans JP', 'Yu Gothic UI', sans-serif; color: #1f2326; line-height: 1.7;">${bodyHtml}</body></html>`;
}

// ============================================================================
// Minimal zero-dependency OOXML (.docx) generator using STORE ZIP archive
// ============================================================================

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildInlineRunsXml(text: string, forceBold = false): string {
  const segments: Array<{ text: string; bold: boolean }> = [];
  const regex = /\*\*(.+?)\*\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        text: stripInlineMarkdown(text.slice(lastIndex, match.index)),
        bold: forceBold,
      });
    }
    segments.push({ text: stripInlineMarkdown(match[1]), bold: true });
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) {
    segments.push({
      text: stripInlineMarkdown(text.slice(lastIndex)),
      bold: forceBold,
    });
  }
  if (segments.length === 0) {
    return '<w:r><w:t xml:space="preserve"></w:t></w:r>';
  }
  return segments
    .map((seg) => {
      const rPr = seg.bold ? '<w:rPr><w:b/></w:rPr>' : '';
      return `<w:r>${rPr}<w:t xml:space="preserve">${escapeXml(seg.text)}</w:t></w:r>`;
    })
    .join('');
}

function makeParagraphXml(
  text: string,
  options: {
    styleId?: string;
    indentLeftTwips?: number;
    bold?: boolean;
    bottomBorder?: boolean;
  } = {}
): string {
  const pPrParts: string[] = [];
  if (options.styleId) {
    pPrParts.push(`<w:pStyle w:val="${options.styleId}"/>`);
  }
  if (options.indentLeftTwips && options.indentLeftTwips > 0) {
    pPrParts.push(`<w:ind w:left="${options.indentLeftTwips}"/>`);
  }
  if (options.bottomBorder) {
    pPrParts.push(
      '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="4" w:color="CCCCCC"/></w:pBdr>'
    );
  }
  const pPr = pPrParts.length > 0 ? `<w:pPr>${pPrParts.join('')}</w:pPr>` : '';

  const lines = text.split('\n');
  const runs = lines
    .map((line, i) => {
      const lineRuns = buildInlineRunsXml(line, Boolean(options.bold));
      return i < lines.length - 1 ? `${lineRuns}<w:r><w:br/></w:r>` : lineRuns;
    })
    .join('');

  return `<w:p>${pPr}${runs}</w:p>`;
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = CRC32_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function createStoreZip(files: Array<{ name: string; content: string }>): Uint8Array {
  const encoder = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = encoder.encode(file.name);
    const dataBytes = encoder.encode(file.content);
    const checksum = crc32(dataBytes);

    // Local file header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true); // version needed
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // compression method: STORE
    lv.setUint16(10, 0, true); // mod time
    lv.setUint16(12, 0x5421, true); // mod date
    lv.setUint32(14, checksum, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, dataBytes);

    // Central directory header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, checksum, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = centralParts.reduce((sum, arr) => sum + arr.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const archive = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of localParts) {
    archive.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    archive.set(part, cursor);
    cursor += part.length;
  }
  archive.set(eocd, cursor);
  return archive;
}

/**
 * Generates an OOXML `.docx` byte array from editor blocks.
 * Compatible with Microsoft Word, Google Docs import, and LibreOffice.
 */
export function buildDocxBytes(
  title: string,
  blocks: Block[],
  includeToc = true
): Uint8Array {
  const nonEmpty = blocks.filter(
    (b) => b.content.trim().length > 0 || b.type === 'divider'
  );
  const paragraphs: string[] = [];

  paragraphs.push(
    makeParagraphXml(stripInlineMarkdown(title.trim() || '無題ドキュメント'), {
      styleId: 'Title',
      bold: true,
    })
  );

  const tocItems = extractToc(nonEmpty);
  if (includeToc && tocItems.length > 0) {
    paragraphs.push(makeParagraphXml('目次', { styleId: 'Heading2', bold: true }));
    for (const item of tocItems) {
      paragraphs.push(
        makeParagraphXml(`・${stripInlineMarkdown(item.text)}`, {
          indentLeftTwips: item.level === 3 ? 640 : 320,
        })
      );
    }
  }

  let numberedCounters = new Map<number, number>();
  for (const block of nonEmpty) {
    const indentLevel = Math.max(0, Math.min(4, block.indent ?? 0));
    const indentTwips = 320 + indentLevel * 320;
    if (block.type !== 'numbered') {
      numberedCounters = new Map();
    }
    const text = block.content.trim();

    switch (block.type) {
      case 'heading1':
        paragraphs.push(makeParagraphXml(text, { styleId: 'Heading1', bold: true }));
        break;
      case 'heading2':
        paragraphs.push(makeParagraphXml(text, { styleId: 'Heading2', bold: true }));
        break;
      case 'heading3':
        paragraphs.push(makeParagraphXml(text, { styleId: 'Heading3', bold: true }));
        break;
      case 'bullet':
        paragraphs.push(
          makeParagraphXml(`• ${text}`, { indentLeftTwips: indentTwips })
        );
        break;
      case 'numbered': {
        const nextNum = (numberedCounters.get(indentLevel) ?? 0) + 1;
        numberedCounters.set(indentLevel, nextNum);
        paragraphs.push(
          makeParagraphXml(`${nextNum}. ${text}`, { indentLeftTwips: indentTwips })
        );
        break;
      }
      case 'todo':
        paragraphs.push(
          makeParagraphXml(`${block.checked ? '☑' : '☐'} ${text}`, {
            indentLeftTwips: indentTwips,
          })
        );
        break;
      case 'quote':
        paragraphs.push(
          makeParagraphXml(text, { indentLeftTwips: 480 })
        );
        break;
      case 'callout':
        paragraphs.push(
          makeParagraphXml(`【補足】${text}`, { indentLeftTwips: 320 })
        );
        break;
      case 'code':
        paragraphs.push(
          makeParagraphXml(block.content, { indentLeftTwips: 320 })
        );
        break;
      case 'table': {
        const tbl = parseMarkdownTable(block.content);
        if (tbl) {
          const colCount = tbl.headers.length;
          const makeRowXml = (cells: string[], isHeader: boolean) => {
            const cellXml = Array.from({ length: colCount }, (_, ci) => {
              const val = stripInlineMarkdown(cells[ci] ?? '');
              const shd = isHeader
                ? '<w:tcPr><w:shd w:val="clear" w:color="auto" w:fill="EDF4F9"/></w:tcPr>'
                : '';
              return `<w:tc>${shd}${makeParagraphXml(val, { bold: isHeader })}</w:tc>`;
            }).join('');
            return `<w:tr>${cellXml}</w:tr>`;
          };
          const tblPr =
            '<w:tblPr><w:tblBorders>' +
            '<w:top w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>' +
            '<w:left w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>' +
            '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>' +
            '<w:right w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>' +
            '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="DDDDDD"/>' +
            '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="DDDDDD"/>' +
            '</w:tblBorders></w:tblPr>';
          const rowsXml = [
            makeRowXml(tbl.headers, true),
            ...tbl.rows.map((r) => makeRowXml(r, false)),
          ].join('');
          paragraphs.push(`<w:tbl>${tblPr}${rowsXml}</w:tbl>`);
        } else {
          paragraphs.push(makeParagraphXml(text));
        }
        break;
      }
      case 'divider':
        paragraphs.push(makeParagraphXml('', { bottomBorder: true }));
        break;
      default:
        paragraphs.push(makeParagraphXml(text));
        break;
    }
  }

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const documentRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
    <w:pPr><w:spacing w:after="120" w:line="320" w:lineRule="auto"/></w:pPr>
    <w:rPr><w:rFonts w:ascii="Noto Sans JP" w:eastAsia="Noto Sans JP" w:hAnsi="Noto Sans JP"/><w:sz w:val="22"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Title">
    <w:name w:val="Title"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:before="120" w:after="200"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="36"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading1">
    <w:name w:val="heading 1"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="32"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading2">
    <w:name w:val="heading 2"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:before="200" w:after="100"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="28"/></w:rPr>
  </w:style>
  <w:style w:type="paragraph" w:styleId="Heading3">
    <w:name w:val="heading 3"/>
    <w:basedOn w:val="Normal"/>
    <w:pPr><w:spacing w:before="160" w:after="80"/></w:pPr>
    <w:rPr><w:b/><w:sz w:val="24"/></w:rPr>
  </w:style>
</w:styles>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${paragraphs.join('\n    ')}
    <w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr>
  </w:body>
</w:document>`;

  return createStoreZip([
    { name: '[Content_Types].xml', content: contentTypesXml },
    { name: '_rels/.rels', content: relsXml },
    { name: 'word/_rels/document.xml.rels', content: documentRelsXml },
    { name: 'word/styles.xml', content: stylesXml },
    { name: 'word/document.xml', content: documentXml },
  ]);
}

export function buildDocxBlob(
  title: string,
  blocks: Block[],
  includeToc = true
): Blob {
  const bytes = buildDocxBytes(title, blocks, includeToc);
  const buffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

// ============================================================================
// 3-Audience Export Helpers: Self / AI / Others
// ============================================================================

/**
 * Generates a compact, personal-archive Markdown export for self-reference
 * (memo & thought logs with tight list spacing and minimal metadata).
 */
export function buildSelfExportMarkdown(
  doc: Pick<DocumentData, 'title' | 'writingStyle' | 'updatedAt'>,
  blocks: Block[],
  includeToc = false
): string {
  const dateStr = doc.updatedAt.slice(0, 10);
  const body = normalizeMarkdownSpacing(
    blocksToMarkdown(doc.title, blocks, includeToc)
  );
  return normalizeMarkdownSpacing(`<!-- self-memo | ${doc.writingStyle} | ${dateStr} -->\n\n${body}`);
}

export function buildSelfExportPlainText(
  doc: Pick<DocumentData, 'title' | 'writingStyle' | 'updatedAt'>,
  blocks: Block[],
  includeToc = false
): string {
  const dateStr = doc.updatedAt.slice(0, 10);
  const plain = blocksToPlainText(doc.title, blocks, includeToc);
  return `[自分用メモ | ${dateStr}]\n\n${plain}`;
}

/**
 * Generates a structured context document optimized for pasting into LLMs / AI agents:
 * clear XML-style section delimiters, compact Markdown body, and optional open questions.
 */
export function buildAiContextExport(
  doc: Pick<
    DocumentData,
    'title' | 'writingStyle' | 'editorMode' | 'styleProfile' | 'analysis'
  >,
  blocks: Block[],
  options: { includeAnalysis?: boolean } = {}
): string {
  const includeAnalysis = options.includeAnalysis !== false;
  const bodyMd = normalizeMarkdownSpacing(
    blocksToMarkdown(doc.title, blocks, false)
  );

  const lines: string[] = [
    `<document title="${(doc.title || '無題ドキュメント').replace(/"/g, "'")}" purpose="${doc.writingStyle}" mode="${doc.editorMode}" ending="${doc.styleProfile.endingStyle}" punctuation="${doc.styleProfile.punctuation}">`,
    '',
    bodyMd,
  ];

  if (includeAnalysis && doc.analysis) {
    lines.push('', '<analysis_context>');
    if (doc.analysis.summary) {
      lines.push(`summary: ${doc.analysis.summary}`);
    }
    if (doc.analysis.missingElements.length > 0) {
      lines.push('open_gaps:');
      for (const m of doc.analysis.missingElements) {
        lines.push(`- [${m.category}] ${m.title}: ${m.description}`);
      }
    }
    lines.push('</analysis_context>');
  }

  lines.push('', '</document>');
  return normalizeMarkdownSpacing(lines.join('\n'));
}
