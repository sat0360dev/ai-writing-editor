import { describe, expect, it } from 'vitest';
import {
  RpmScheduler,
  getPresetTimings,
  getRecommendedMaxRpm,
} from '../services/rpmLimiter';

describe('rpmLimiter', () => {
  it('recommends relaxed API-safe RPM limits per model', () => {
    expect(getRecommendedMaxRpm('gemini-4-neon', 'free-safe')).toBe(5);
    expect(getRecommendedMaxRpm('gemini-4-carbon', 'free-safe')).toBe(5);
    expect(getRecommendedMaxRpm('gemini-4-hydrogen', 'free-safe')).toBe(10);
    expect(getRecommendedMaxRpm('gemini-3.5-flash-lite', 'free-safe')).toBe(15);
    expect(getRecommendedMaxRpm('gemini-4-neon', 'balanced')).toBe(10);
    expect(getRecommendedMaxRpm('gemini-4-neon', 'realtime')).toBe(45);
  });

  it('provides coalescing and idle timings for each preset', () => {
    const freeSafe = getPresetTimings('free-safe');
    const realtime = getPresetTimings('realtime');
    expect(freeSafe.batchDebounceMs).toBeGreaterThan(realtime.batchDebounceMs);
    expect(freeSafe.analysisIdleMs).toBeGreaterThan(realtime.analysisIdleMs);
    expect(freeSafe.enforceSmoothSpacing).toBe(true);
  });

  it('enforces rolling 60s window and smooth spacing per model independently', () => {
    const scheduler = new RpmScheduler();
    const t0 = 1_000_000;

    expect(scheduler.getWaitMs('gemini-4-neon', 2, t0)).toBe(0);
    scheduler.recordRequest('gemini-4-neon', t0);

    // Smooth spacing for 2 RPM is 30_000ms
    const waitAfterFirst = scheduler.getWaitMs('gemini-4-neon', 2, t0 + 1_000);
    expect(waitAfterFirst).toBe(29_000);

    // Independent model (flash-lite) is NOT blocked by neon's usage
    expect(scheduler.getWaitMs('gemini-3.5-flash-lite', 10, t0 + 1_000)).toBe(0);

    // Record second neon request after 30s -> rolling window now full (2/2)
    scheduler.recordRequest('gemini-4-neon', t0 + 30_000);
    const waitAtFullWindow = scheduler.getWaitMs('gemini-4-neon', 2, t0 + 35_000);
    expect(waitAtFullWindow).toBe(25_000);
  });

  it('enforces and clears explicit 429 cooldowns', () => {
    const scheduler = new RpmScheduler();
    const t0 = 2_000_000;

    scheduler.setCooldown('gemini-4-neon', 35, t0);
    expect(scheduler.getWaitMs('gemini-4-neon', 2, t0 + 5_000)).toBe(30_000);
    expect(scheduler.getWaitMs('gemini-4-neon', 2, t0 + 36_000)).toBe(0);

    scheduler.setCooldown('gemini-4-neon', 40, t0 + 40_000);
    scheduler.clearCooldown('gemini-4-neon');
    expect(scheduler.getWaitMs('gemini-4-neon', 2, t0 + 41_000)).toBe(0);
  });

  it('allows manual bursts within maxRpm when smooth spacing is disabled, while blocking over-cap and cooldowns', () => {
    const scheduler = new RpmScheduler();
    const t0 = 3_000_000;

    // 5 RPM allows 5 back-to-back calls within 60s when enforceSmoothSpacing=false
    for (let i = 0; i < 4; i++) {
      scheduler.recordRequest('gemini-4-carbon', t0 + i * 500);
      expect(
        scheduler.getWaitMs('gemini-4-carbon', 5, t0 + i * 500 + 100, false)
      ).toBe(0);
    }
    scheduler.recordRequest('gemini-4-carbon', t0 + 2_000);
    expect(scheduler.getWaitMs('gemini-4-carbon', 5, t0 + 2_500, false)).toBe(
      57_500
    );

    // Explicit 429 cooldown still blocks even with enforceSmoothSpacing=false
    scheduler.setCooldown('gemini-4-neon', 20, t0 + 5_000);
    expect(scheduler.getWaitMs('gemini-4-neon', 5, t0 + 6_000, false)).toBe(
      19_000
    );
  });
});
