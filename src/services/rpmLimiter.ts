import type { RateLimitPreset } from '../types/editor';

export interface PresetTimings {
  batchDebounceMs: number;
  analysisIdleMs: number;
  softBatchSize: number;
  maxBatchSize: number;
  enforceSmoothSpacing: boolean;
}

const PRESET_TIMINGS: Record<RateLimitPreset, PresetTimings> = {
  'free-safe': {
    batchDebounceMs: 4500,
    analysisIdleMs: 18000,
    softBatchSize: 18,
    maxBatchSize: 24,
    enforceSmoothSpacing: true,
  },
  balanced: {
    batchDebounceMs: 2200,
    analysisIdleMs: 10000,
    softBatchSize: 18,
    maxBatchSize: 24,
    enforceSmoothSpacing: true,
  },
  realtime: {
    batchDebounceMs: 500,
    analysisIdleMs: 4000,
    softBatchSize: 12,
    maxBatchSize: 16,
    enforceSmoothSpacing: false,
  },
};

export function getPresetTimings(preset: RateLimitPreset): PresetTimings {
  return PRESET_TIMINGS[preset] ?? PRESET_TIMINGS['free-safe'];
}

export function getRecommendedMaxRpm(
  model: string,
  preset: RateLimitPreset
): number {
  const m = model.toLowerCase();
  if (preset === 'realtime') {
    return 45;
  }
  if (preset === 'balanced') {
    if (m.includes('neon') || m.includes('carbon')) return 10;
    if (m.includes('hydrogen')) return 15;
    if (m.includes('flash-lite')) return 25;
    return 12;
  }
  // 'free-safe'
  if (m.includes('neon') || m.includes('carbon')) return 5;
  if (m.includes('hydrogen')) return 10;
  if (m.includes('flash-lite')) return 15;
  return 8;
}

const FALLBACK_MODELS_429: Record<string, string[]> = {
  'gemini-4-carbon': [
    'gemini-4-neon',
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
  ],
  'gemini-4-neon': [
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
  ],
  'gemini-4-hydrogen': ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
  'gemini-3.5-flash-lite': ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'],
  'gemini-3.1-flash-lite': ['gemini-3.5-flash-lite', 'gemini-4-hydrogen'],
};

export function getFallbackModelsFor429(model: string): string[] {
  return (
    FALLBACK_MODELS_429[model] ?? [
      'gemini-4-hydrogen',
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
    ]
  );
}

export interface RpmStatusSnapshot {
  usedInLastMinute: number;
  maxRpm: number;
  waitMs: number;
  cooldownMs: number;
}

export class RpmScheduler {
  private requestTimestamps = new Map<string, number[]>();
  private cooldownUntil = new Map<string, number>();

  private prune(model: string, now: number): number[] {
    const cutoff = now - 60_000;
    const list = this.requestTimestamps.get(model) ?? [];
    const active = list.filter((ts) => ts > cutoff);
    this.requestTimestamps.set(model, active);
    return active;
  }

  getWaitMs(
    model: string,
    maxRpm: number,
    now = Date.now(),
    enforceSmoothSpacing = true
  ): number {
    const safeMax = Math.max(1, Math.floor(maxRpm));
    const active = this.prune(model, now);

    const cooldownEnd = this.cooldownUntil.get(model) ?? 0;
    const cooldownWait = cooldownEnd > now ? cooldownEnd - now : 0;

    let windowWait = 0;
    if (active.length >= safeMax) {
      windowWait = Math.max(0, active[0] + 60_000 - now);
    }

    let spacingWait = 0;
    if (enforceSmoothSpacing && active.length > 0) {
      const minIntervalMs = Math.floor(60_000 / safeMax);
      const lastTs = active[active.length - 1];
      spacingWait = Math.max(0, lastTs + minIntervalMs - now);
    }

    return Math.max(0, cooldownWait, windowWait, spacingWait);
  }

  recordRequest(model: string, now = Date.now()): void {
    const active = this.prune(model, now);
    active.push(now);
    this.requestTimestamps.set(model, active);
  }

  setCooldown(model: string, retryAfterSec: number, now = Date.now()): void {
    const safeSec = Math.max(5, Math.min(180, Math.ceil(retryAfterSec)));
    const nextUntil = now + safeSec * 1000;
    const prev = this.cooldownUntil.get(model) ?? 0;
    if (nextUntil > prev) {
      this.cooldownUntil.set(model, nextUntil);
    }
  }

  clearCooldown(model?: string): void {
    if (model) {
      this.cooldownUntil.delete(model);
    } else {
      this.cooldownUntil.clear();
    }
  }

  getStatus(
    model: string,
    maxRpm: number,
    now = Date.now(),
    enforceSmoothSpacing = true
  ): RpmStatusSnapshot {
    const safeMax = Math.max(1, Math.floor(maxRpm));
    const active = this.prune(model, now);
    const cooldownEnd = this.cooldownUntil.get(model) ?? 0;
    const cooldownMs = cooldownEnd > now ? cooldownEnd - now : 0;
    const waitMs = this.getWaitMs(model, safeMax, now, enforceSmoothSpacing);

    return {
      usedInLastMinute: active.length,
      maxRpm: safeMax,
      waitMs,
      cooldownMs,
    };
  }
}
