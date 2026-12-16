/**
 * Pure utilities for protecting Japanese voice transcripts from premature splitting,
 * context drift, and transient network errors.
 */

const TERMINAL_PUNCTUATION_RE = /[。．.！!？?」』）)\]]$/;
const TRAILING_CONTINUATION_PUNCT_RE = /[、，,…・：:]$/;
const DANGLING_PARTICLE_OR_CONNECTOR_RE =
  /(?:が|を|に|で|と|は|の|も|へ|から|けど|けれど|けれども|ので|のに|ため|って|という|つまり|また|そして|しかし|だが|なお|例えば|要するに|ちなみに|すなわち|あるいは|もしくは|または|について|に関して|によって|に対して|において|として|ように|ながら|つつ|たり|て)$/;

const BRACKET_PAIRS: Array<[string, string]> = [
  ['「', '」'],
  ['『', '』'],
  ['（', '）'],
  ['(', ')'],
];

function hasUnclosedBracket(text: string): boolean {
  for (const [open, close] of BRACKET_PAIRS) {
    let depth = 0;
    for (const ch of text) {
      if (ch === open) depth += 1;
      else if (ch === close) depth = Math.max(0, depth - 1);
    }
    if (depth > 0) return true;
  }
  return false;
}

/**
 * Determines whether a transcribed Japanese utterance looks cut off mid-sentence
 * so the next chunk should be merged into it rather than split across blocks.
 */
export function isLikelyIncompleteJapaneseUtterance(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;

  if (hasUnclosedBracket(trimmed)) {
    return true;
  }

  if (TERMINAL_PUNCTUATION_RE.test(trimmed)) {
    return false;
  }

  if (TRAILING_CONTINUATION_PUNCT_RE.test(trimmed)) {
    return true;
  }

  if (trimmed.length <= 2) {
    return true;
  }

  if (DANGLING_PARTICLE_OR_CONNECTOR_RE.test(trimmed)) {
    return true;
  }

  return false;
}

/**
 * Stitches two consecutive transcript fragments smoothly without breaking
 * Japanese phrasing or collapsing ASCII words together.
 */
export function mergeContinuationText(prevText: string, nextText: string): string {
  const prevClean = prevText.trim().replace(/(?:…|\.\.\.)+$/, '').trim();
  const nextClean = nextText.trim();

  if (!prevClean) return nextClean;
  if (!nextClean) return prevClean;

  const prevLast = prevClean[prevClean.length - 1];
  const nextFirst = nextClean[0];
  const needsSpace =
    /[A-Za-z0-9]/.test(prevLast) && /[A-Za-z0-9]/.test(nextFirst);

  return needsSpace ? `${prevClean} ${nextClean}` : `${prevClean}${nextClean}`;
}

const RETRYABLE_HTTP_STATUSES = new Set([408, 429, 500, 502, 503, 504]);
const NON_RETRYABLE_HTTP_STATUSES = new Set([400, 401, 403, 404]);

/**
 * Identifies transient network/rate-limit/server errors where audio blobs should be
 * retried automatically rather than abandoned.
 */
export function isRetryableAudioError(err: unknown): boolean {
  if (!err) return false;
  if (err instanceof Error && err.name === 'AbortError') {
    return false;
  }

  const status =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : undefined;

  if (status !== undefined) {
    if (NON_RETRYABLE_HTTP_STATUSES.has(status)) return false;
    if (RETRYABLE_HTTP_STATUSES.has(status)) return true;
  }

  const msg =
    err instanceof Error
      ? err.message.toLowerCase()
      : typeof err === 'string'
        ? err.toLowerCase()
        : '';

  if (!msg) return false;

  if (
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('fetch failed') ||
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('econnreset') ||
    msg.includes('econnrefused') ||
    msg.includes('offline') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('429') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('接続できません') ||
    msg.includes('ネットワーク') ||
    msg.includes('タイムアウト') ||
    msg.includes('混雑') ||
    msg.includes('上限')
  ) {
    return true;
  }

  return false;
}

const FILLER_STRIP_RE =
  /(?:えーと|えっと|あのー|あの|うーん|まあ|そのー)/g;
const PUNCT_AND_SPACE_RE = /[、。，．,.！!？?・…\s\u3000「」『』（）()]+/g;

/**
 * Normalizes Japanese/ASCII transcripts for near-duplicate detection by stripping
 * conversational fillers, punctuation, and whitespace differences between raw and cleaned text.
 */
export function normalizeForTranscriptComparison(text: string): string {
  return text
    .toLowerCase()
    .replace(FILLER_STRIP_RE, '')
    .replace(PUNCT_AND_SPACE_RE, '')
    .trim();
}

function getBigrams(str: string): Set<string> {
  const bigrams = new Set<string>();
  for (let i = 0; i < str.length - 1; i++) {
    bigrams.add(str.slice(i, i + 2));
  }
  return bigrams;
}

/**
 * Returns true if two consecutive transcripts represent the same spoken utterance
 * (e.g. a halting interim transcript and a formatted final transcript).
 */
export function isNearDuplicateTranscript(
  prevText: string,
  nextText: string
): boolean {
  const a = normalizeForTranscriptComparison(prevText);
  const b = normalizeForTranscriptComparison(nextText);
  if (!a || !b) return false;
  if (a === b) return true;

  const minLen = Math.min(a.length, b.length);
  const maxLen = Math.max(a.length, b.length);
  if (minLen >= 4 && (a.includes(b) || b.includes(a)) && minLen / maxLen >= 0.72) {
    return true;
  }

  if (minLen >= 5) {
    const bgA = getBigrams(a);
    const bgB = getBigrams(b);
    let intersection = 0;
    for (const item of bgA) {
      if (bgB.has(item)) intersection += 1;
    }
    const dice = (2 * intersection) / (bgA.size + bgB.size);
    if (dice >= 0.75) {
      return true;
    }
  }

  return false;
}

