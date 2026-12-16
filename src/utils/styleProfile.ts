import type {
  EndingStyle,
  MemoGoalPreset,
  PunctuationRule,
  StyleProfile,
  ToneLevel,
  WritingStyle,
} from '../types/editor';

export const WRITING_STYLE_OPTIONS: Array<{
  value: WritingStyle;
  label: string;
  description: string;
}> = [
  {
    value: 'general',
    label: '一般文書・標準',
    description: '連絡・説明・共有向けの標準的な文体',
  },
  {
    value: 'report',
    label: 'レポート・論文',
    description: '大学レポート・論文・研究報告（論理・根拠重視）',
  },
  {
    value: 'proposal',
    label: '企画・提案書',
    description: '課題・解決策・期待効果・リスクを明快に伝える提案文体',
  },
  {
    value: 'tech',
    label: '技術仕様・設計書',
    description: '実験手順・設計仕様・前提・制約を簡潔かつ正確に記述',
  },
  {
    value: 'essay_blog',
    label: '記事・エッセイ',
    description: '読み物・発信記事・ブログ向けの導入とストーリー重視文体',
  },
  {
    value: 'reading_note',
    label: '文献・学習まとめ',
    description: '論文要旨・講義ノートの主張と根拠を客観的に整理',
  },
  {
    value: 'meeting_notes',
    label: '議事録・共有報告',
    description: '決定事項・担当者・期限・ネクストアクションを簡潔に共有',
  },
  {
    value: 'research_memo',
    label: '研究メモ・考察ノート',
    description: '仮説出し・発散アイデア・ゼミ前の整理向け',
  },
];

export function normalizeWritingStyle(raw?: string): WritingStyle {
  switch (raw) {
    case 'report':
    case 'academic':
    case 'academic_report':
      return 'report';
    case 'proposal':
      return 'proposal';
    case 'tech':
    case 'tech_spec':
      return 'tech';
    case 'essay_blog':
      return 'essay_blog';
    case 'reading_note':
      return 'reading_note';
    case 'meeting_notes':
      return 'meeting_notes';
    case 'research_memo':
    case 'memo':
    case 'personal_memo':
    case 'idea_brainstorm':
      return 'research_memo';
    case 'general':
    case 'article':
    default:
      return 'general';
  }
}

export function mapMemoGoalToWritingStyle(
  preset?: MemoGoalPreset
): WritingStyle | null {
  switch (preset) {
    case 'academic_report':
      return 'report';
    case 'proposal':
      return 'proposal';
    case 'tech_spec':
      return 'tech';
    case 'essay_blog':
      return 'essay_blog';
    case 'reading_note':
      return 'reading_note';
    case 'meeting_notes':
      return 'meeting_notes';
    case 'personal_memo':
    case 'idea_brainstorm':
      return 'research_memo';
    case 'auto':
    default:
      return null;
  }
}

export function getDefaultStyleProfile(style: WritingStyle): StyleProfile {
  switch (style) {
    case 'report':
      return {
        formality: 3,
        density: 2,
        logicVsEmpathy: 1,
        expertise: 4,
        assertiveness: 2,
        endingStyle: 'da_dearu',
        punctuation: 'comma_period_full',
      };
    case 'proposal':
      return {
        formality: 4,
        density: 3,
        logicVsEmpathy: 2,
        expertise: 3,
        assertiveness: 4,
        endingStyle: 'desu_masu',
        punctuation: 'ten_maru',
      };
    case 'tech':
      return {
        formality: 3,
        density: 2,
        logicVsEmpathy: 1,
        expertise: 4,
        assertiveness: 4,
        endingStyle: 'da_dearu',
        punctuation: 'ten_maru',
      };
    case 'essay_blog':
      return {
        formality: 2,
        density: 3,
        logicVsEmpathy: 4,
        expertise: 2,
        assertiveness: 3,
        endingStyle: 'desu_masu',
        punctuation: 'ten_maru',
      };
    case 'reading_note':
      return {
        formality: 3,
        density: 4,
        logicVsEmpathy: 2,
        expertise: 4,
        assertiveness: 2,
        endingStyle: 'da_dearu',
        punctuation: 'ten_maru',
      };
    case 'meeting_notes':
      return {
        formality: 4,
        density: 2,
        logicVsEmpathy: 2,
        expertise: 3,
        assertiveness: 4,
        endingStyle: 'desu_masu',
        punctuation: 'ten_maru',
      };
    case 'research_memo':
      return {
        formality: 2,
        density: 1,
        logicVsEmpathy: 1,
        expertise: 4,
        assertiveness: 2,
        endingStyle: 'taigen',
        punctuation: 'ten_maru',
      };
    case 'general':
    default:
      return {
        formality: 3,
        density: 3,
        logicVsEmpathy: 3,
        expertise: 2,
        assertiveness: 3,
        endingStyle: 'desu_masu',
        punctuation: 'ten_maru',
      };
  }
}

export function deriveToneLevelFromProfile(profile: StyleProfile): ToneLevel {
  if (profile.endingStyle === 'da_dearu') return 'plain';
  if (profile.endingStyle === 'desu_masu') {
    if (profile.formality >= 4) return 'formal';
    if (profile.formality <= 1) return 'casual';
    return 'polite';
  }
  if (profile.formality >= 4) return 'formal';
  if (profile.formality <= 1) return 'casual';
  return 'polite';
}

export interface StyleSliderDef {
  key: 'formality' | 'density' | 'logicVsEmpathy' | 'expertise' | 'assertiveness';
  title: string;
  leftLabel: string;
  rightLabel: string;
  shortLabels: Record<1 | 2 | 3 | 4 | 5, string>;
  levelLabels: Record<1 | 2 | 3 | 4 | 5, string>;
}

export const STYLE_SLIDER_DEFS: StyleSliderDef[] = [
  {
    key: 'formality',
    title: '敬語・フォーマル度',
    leftLabel: 'カジュアル',
    rightLabel: '厳格・公式',
    shortLabels: {
      1: '1/5 カジュアル',
      2: '2/5 やや柔らか',
      3: '3/5 標準',
      4: '4/5 丁寧',
      5: '5/5 厳格',
    },
    levelLabels: {
      1: '1/5・親しみやすいカジュアル調',
      2: '2/5・柔らかな標準トーン',
      3: '3/5・標準的な礼節を保ったビジネス・学術標準トーン',
      4: '4/5・丁寧な公式・指導教員向けトーン',
      5: '5/5・厳格・公式提出物トーン',
    },
  },
  {
    key: 'density',
    title: '情報密度・文章量',
    leftLabel: '簡潔・要点',
    rightLabel: '網羅・詳述',
    shortLabels: {
      1: '1/5 要点のみ',
      2: '2/5 簡潔',
      3: '3/5 標準',
      4: '4/5 詳細',
      5: '5/5 網羅',
    },
    levelLabels: {
      1: '1/5・超簡潔・キーポイントのみ',
      2: '2/5・簡潔・スリム',
      3: '3/5・標準的な説明密度',
      4: '4/5・背景と根拠を丁寧に詳述',
      5: '5/5・網羅的・省略なし',
    },
  },
  {
    key: 'logicVsEmpathy',
    title: '論理 vs 共感',
    leftLabel: '論理・定量',
    rightLabel: '物語・配慮',
    shortLabels: {
      1: '1/5 論理優先',
      2: '2/5 根拠中心',
      3: '3/5 中庸',
      4: '4/5 配慮寄り',
      5: '5/5 共感重視',
    },
    levelLabels: {
      1: '1/5・論理・ファクト最優先',
      2: '2/5・根拠と筋道中心',
      3: '3/5・論理と読みやすさのバランス',
      4: '4/5・背景ストーリー・読み手配慮寄り',
      5: '5/5・共感・ストーリー重視',
    },
  },
  {
    key: 'expertise',
    title: '語彙の専門性',
    leftLabel: '平易・補足',
    rightLabel: '専門用語維持',
    shortLabels: {
      1: '1/5 平易',
      2: '2/5 補足付き',
      3: '3/5 標準',
      4: '4/5 専門寄り',
      5: '5/5 専門厳密',
    },
    levelLabels: {
      1: '1/5・専門外の読者向けに平易化',
      2: '2/5・専門用語に短い補足を追加',
      3: '3/5・一般的な専門用語を使用',
      4: '4/5・専門寄り',
      5: '5/5・学会・専門分野の語彙を厳密維持',
    },
  },
  {
    key: 'assertiveness',
    title: '論調・言い切り度',
    leftLabel: '慎重・限定',
    rightLabel: '明快・断定',
    shortLabels: {
      1: '1/5 慎重',
      2: '2/5 客観型',
      3: '3/5 標準',
      4: '4/5 明快',
      5: '5/5 言い切り',
    },
    levelLabels: {
      1: '1/5・極めて慎重・留保付き表現',
      2: '2/5・客観・考察型',
      3: '3/5・標準的な主張の強さ',
      4: '4/5・要点が伝わる明快な論調',
      5: '5/5・断定的・明快な言い切り',
    },
  },
];

export const ENDING_STYLE_OPTIONS: Array<{
  value: EndingStyle;
  label: string;
  shortLabel: string;
}> = [
  { value: 'unspecified', label: '指定なし', shortLabel: '指定なし' },
  { value: 'da_dearu', label: 'だ・である調(常体)', shortLabel: 'だ・である' },
  { value: 'desu_masu', label: 'です・ます調(敬体)', shortLabel: 'です・ます' },
  { value: 'taigen', label: '体言止め中心(スライド向け)', shortLabel: '体言止め' },
];

export const PUNCTUATION_OPTIONS: Array<{
  value: PunctuationRule;
  label: string;
  shortLabel: string;
}> = [
  { value: 'comma_period_full', label: '「，．」を使用(既定)', shortLabel: '，．(既定)' },
  { value: 'ten_maru', label: '「、。」を使用', shortLabel: '、。' },
  { value: 'unspecified', label: '指定なし', shortLabel: '指定なし' },
];
