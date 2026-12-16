/**
 * Converts an ArrayBuffer to a base64 string in safe chunks to avoid call-stack limits.
 */
export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Lightweight local fallback for PDF text extraction when operating offline / in demo mode
 * without Gemini API. Handles uncompressed literal text operators (`(...) Tj` / `[...] TJ`).
 */
export function extractPdfTextFallback(buffer: ArrayBuffer): {
  text: string;
  isLikelyCompressed: boolean;
} {
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder('latin1');
  const raw = decoder.decode(bytes);

  const hasFlateStream = /\/Filter\s*\/FlateDecode/i.test(raw);
  const segments: string[] = [];

  // Extract literal PDF strings before Tj or inside TJ arrays
  const tjMatches = raw.matchAll(/\(([^()\\]{2,200}(?:\\.[^()\\]{0,80})*)\)\s*Tj/g);
  for (const m of tjMatches) {
    const cleaned = decodePdfLiteral(m[1]);
    if (isReadableSnippet(cleaned)) {
      segments.push(cleaned);
    }
  }

  const tjArrayMatches = raw.matchAll(/\[([^\]]{3,800})\]\s*TJ/g);
  for (const m of tjArrayMatches) {
    const inner = m[1];
    const parts: string[] = [];
    for (const sub of inner.matchAll(/\(([^()\\]*(?:\\.[^()\\]*)*)\)/g)) {
      parts.push(decodePdfLiteral(sub[1]));
    }
    const joined = parts.join('');
    if (isReadableSnippet(joined)) {
      segments.push(joined);
    }
  }

  const uniqueLines = Array.from(
    new Set(
      segments
        .map((s) => s.replace(/\s+/g, ' ').trim())
        .filter((s) => s.length >= 2)
    )
  );

  return {
    text: uniqueLines.join('\n'),
    isLikelyCompressed: hasFlateStream && uniqueLines.length < 3,
  };
}

function decodePdfLiteral(raw: string): string {
  return raw
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, ' ')
    .replace(/\\t/g, ' ')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\');
}

function isReadableSnippet(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 2) return false;
  // Keep strings containing ASCII words or CJK characters
  const readableChars = (
    trimmed.match(/[\p{L}\p{N}\u3040-\u30ff\u4e00-\u9fff]/gu) ?? []
  ).length;
  return readableChars >= Math.max(2, Math.floor(trimmed.length * 0.35));
}
