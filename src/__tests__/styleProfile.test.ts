import { describe, expect, it } from 'vitest';
import { MEMO_GOAL_PRESETS } from '../utils/goalProfile';
import {
  WRITING_STYLE_OPTIONS,
  getDefaultStyleProfile,
  mapMemoGoalToWritingStyle,
  normalizeWritingStyle,
} from '../utils/styleProfile';

describe('styleProfile and goal template mapping', () => {
  it('maps every MemoGoalPreset cleanly to a Prose WritingStyle or null for auto', () => {
    for (const preset of MEMO_GOAL_PRESETS) {
      const mapped = mapMemoGoalToWritingStyle(preset.value);
      if (preset.value === 'auto') {
        expect(mapped).toBeNull();
      } else {
        expect(mapped).not.toBeNull();
        expect(WRITING_STYLE_OPTIONS.some((opt) => opt.value === mapped)).toBe(
          true
        );
      }
    }
  });

  it('provides valid default StyleProfile objects for all 8 WritingStyle options', () => {
    expect(WRITING_STYLE_OPTIONS).toHaveLength(8);
    for (const opt of WRITING_STYLE_OPTIONS) {
      const profile = getDefaultStyleProfile(opt.value);
      expect(profile.formality).toBeGreaterThanOrEqual(1);
      expect(profile.formality).toBeLessThanOrEqual(5);
      expect(profile.density).toBeGreaterThanOrEqual(1);
      expect(profile.density).toBeLessThanOrEqual(5);
      expect(profile.endingStyle).toBeTruthy();
      expect(profile.punctuation).toBeTruthy();
    }
  });

  it('preserves legacy WritingStyle aliases while normalizing expanded presets', () => {
    expect(normalizeWritingStyle('academic')).toBe('report');
    expect(normalizeWritingStyle('memo')).toBe('research_memo');
    expect(normalizeWritingStyle('article')).toBe('general');
    expect(normalizeWritingStyle('proposal')).toBe('proposal');
    expect(normalizeWritingStyle('essay_blog')).toBe('essay_blog');
    expect(normalizeWritingStyle('reading_note')).toBe('reading_note');
    expect(normalizeWritingStyle('meeting_notes')).toBe('meeting_notes');
    expect(normalizeWritingStyle('tech_spec')).toBe('tech');
  });
});
