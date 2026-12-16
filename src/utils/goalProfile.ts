import type {
  DocumentGoal,
  MemoGoalPreset,
  MissingElement,
  WritingStyle,
} from '../types/editor';

export interface MemoGoalPresetMeta {
  value: MemoGoalPreset;
  label: string;
  shortLabel: string;
  description: string;
  placeholder: string;
  exemptCategories: Array<MissingElement['category']>;
  priorityFocus: string;
  promptGuide: string;
}

export const DEFAULT_DOCUMENT_GOAL: DocumentGoal = {
  preset: 'auto',
  customText: '',
};

export const MEMO_GOAL_PRESETS: MemoGoalPresetMeta[] = [
  {
    value: 'auto',
    label: 'おまかせ（スタイル準拠）',
    shortLabel: 'おまかせ',
    description: '執筆スタイルと自由記述のゴールから評価基準を自動調整します。',
    placeholder:
      '例：ゼミでのアイデア共有用。数字や厳密な根拠はまだ不要で、着眼点の面白さを広げたい',
    exemptCategories: [],
    priorityFocus: '執筆スタイルとメモ内容に合わせたバランス評価',
    promptGuide:
      '執筆スタイルおよびユーザー指定の自由記述ゴールがあれば、それに沿って評価・整形を柔軟に調整してください。',
  },
  {
    value: 'idea_brainstorm',
    label: 'アイデア発散・構想メモ（数値・根拠不要）',
    shortLabel: 'アイデア発散',
    description:
      '思いつきや仮説を広げる段階。数値データや反論・結論の厳密さは求めません。',
    placeholder:
      '例：新規アプリのアイデア出し。まずは方向性と切り口を増やしたい',
    exemptCategories: ['evidence', 'counterargument', 'conclusion'],
    priorityFocus: '着眼点の明確さ・具体イメージ・発想の広がり',
    promptGuide:
      'これはアイデア発散・構想メモです。数値・定量根拠・反論・結論の厳密さは不要です。着眼点の明快さ・具体イメージ・関連する切り口を優先し、勝手な数値や堅苦しい結論を要求しないでください。',
  },
  {
    value: 'personal_memo',
    label: '自分用思考整理（形式・根拠不要）',
    shortLabel: '自分用メモ',
    description:
      '自分の頭の中を整理するためのメモ。見栄えや説得用データより思考のつながりを重視します。',
    placeholder:
      '例：自分の思考整理用。なぜモヤモヤしているかの言語化がゴール',
    exemptCategories: ['evidence', 'counterargument', 'conclusion'],
    priorityFocus: '論点の整理・前提の言語化・見出し構造',
    promptGuide:
      'これは自分用の思考整理メモです。対外的な説得のための数値・根拠・反論や形式的なまとめは不要です。自分の思考のつながりや未整理の論点を見やすく整えることを優先してください。',
  },
  {
    value: 'reading_note',
    label: '文献・学習ノート（理解・要点整理）',
    shortLabel: '文献・学習',
    description:
      '論文・書籍・講義の要点をまとめるメモ。新規の定量根拠よりも理解と自分の考察を重視します。',
    placeholder:
      '例：先行研究の整理と自分の研究に活かせるポイントの抽出',
    exemptCategories: ['evidence'],
    priorityFocus: '前提・背景・主張の構造化・自分の疑問や適用例',
    promptGuide:
      'これは文献・学習ノートです。筆者が独自の数値を出すことは必須ではありません。元の主張・背景・構造の正確さと、読解に基づく疑問や具体例・活用ポイントの整理を重視してください。',
  },
  {
    value: 'meeting_notes',
    label: '議事録・打合せメモ（決定事項・TODO重視）',
    shortLabel: '議事録・TODO',
    description:
      '会議や面談の記録。詳細な具体例や反論より、合意事項・課題・次のアクションを重視します。',
    placeholder:
      '例：ゼミ指導教員との面談メモ。決まったことと次回までのタスクを残す',
    exemptCategories: ['evidence', 'example', 'counterargument'],
    priorityFocus: '背景/議題・構造化・決定事項とネクストアクション',
    promptGuide:
      'これは議事録・打合せメモです。定量根拠や読み物としての具体例・反論は不要です。議題の前提・決定事項・未決課題・担当やネクストアクションが明確になるよう整理してください。',
  },
  {
    value: 'proposal',
    label: '企画・提案書（説得力・数値重視）',
    shortLabel: '企画・提案',
    description:
      '他者を納得させ意思決定を促す文書。背景・数値根拠・リスク対策・結論までバランス良く評価します。',
    placeholder:
      '例：社内稟議用のAI導入提案。投資対効果や懸念点への対策も示したい',
    exemptCategories: [],
    priorityFocus: '背景・定量根拠・具体例・リスク対策・結論の全項目',
    promptGuide:
      'これは他者へ提案・説得するための文書です。背景・課題・期待効果の定量根拠・具体例・想定リスクと対策・ネクストアクションまで説得力のある構成になるよう厳密かつ建設的に評価してください。',
  },
  {
    value: 'academic_report',
    label: 'レポート・論文（論理・先行知見重視）',
    shortLabel: 'レポート・論文',
    description:
      '学術的な提出物。研究の問い・根拠・比較/反証・結論の一貫性を重視します。',
    placeholder:
      '例：卒業論文の中間報告。先行研究との差異と検証指標を明確にしたい',
    exemptCategories: [],
    priorityFocus: '問題設定・根拠・限界/反論・考察と結論の論理性',
    promptGuide:
      'これは学術レポート・論文向けの文書です。研究背景と問い、客観的根拠・データ、比較対象や限界・反証可能性、論理的な結論の一貫性を重視してください。',
  },
  {
    value: 'tech_spec',
    label: '技術仕様・設計メモ（要件・制約重視）',
    shortLabel: '技術仕様',
    description:
      '設計・手順・アーキテクチャのメモ。前提条件・仕様構造・エッジケースや制約を重視します。',
    placeholder:
      '例：新APIの設計メモ。処理フローとエラー時の制約を漏れなく整理',
    exemptCategories: [],
    priorityFocus: '前提制約・構造・具体例/ユースケース・エラー/制約対策',
    promptGuide:
      'これは技術仕様・設計メモです。前提環境・インターフェース・データフロー・具体例（入出力例）・エッジケースや制約事項・次の実装ステップが明確かを重視してください。',
  },
  {
    value: 'essay_blog',
    label: '発信記事・エッセイ（共感・読みやすさ重視）',
    shortLabel: '記事・エッセイ',
    description:
      '読者に届ける記事やブログ。厳密な学術反論よりも導入・体験談/具体例・読後感を重視します。',
    placeholder:
      '例：note向けの体験記。読者が自分事としてイメージしやすい例を入れたい',
    exemptCategories: ['counterargument'],
    priorityFocus: '導入のフック・具体例/ストーリー・読みやすい構造と結び',
    promptGuide:
      'これは読者向けの発信記事・エッセイです。学術的な反論パートは必須ではありません。読者が引き込まれる導入、分かりやすい具体例や体験、整理された見出しと印象的な結びを重視してください。',
  },
];

export function getMemoGoalMeta(preset?: MemoGoalPreset): MemoGoalPresetMeta {
  return (
    MEMO_GOAL_PRESETS.find((p) => p.value === preset) ?? MEMO_GOAL_PRESETS[0]
  );
}

const EXEMPTION_RULES: Array<{
  category: MissingElement['category'];
  patterns: RegExp[];
}> = [
  {
    category: 'evidence',
    patterns: [
      /(?:数値|数字|定量|データ|統計|根拠|エビデンス)(?:は|が|も)?(?:いら|要ら|不要|なし|無し|省|書かなくて)/,
      /(?:不要|なし)(?:[：:\s]*)?(?:数値|数字|定量|根拠)/,
    ],
  },
  {
    category: 'example',
    patterns: [
      /(?:具体例|事例|ケース|例え)(?:は|が|も)?(?:いら|要ら|不要|なし|無し|省)/,
    ],
  },
  {
    category: 'counterargument',
    patterns: [
      /(?:反論|リスク|懸念|デメリット|制約)(?:は|が|も)?(?:いら|要ら|不要|なし|無し|省)/,
    ],
  },
  {
    category: 'conclusion',
    patterns: [
      /(?:結論|まとめ|ネクストアクション|おわりに)(?:は|が|も)?(?:いら|要ら|不要|なし|無し|省)/,
    ],
  },
  {
    category: 'structure',
    patterns: [
      /(?:見出し|目次|構造化)(?:は|が|も)?(?:いら|要ら|不要|なし|無し)/,
    ],
  },
  {
    category: 'context',
    patterns: [/(?:背景|前提)(?:は|が|も)?(?:いら|要ら|不要|なし|無し)/],
  },
];

const SOFT_GOAL_HINTS =
  /(ブレスト|アイデア出し|発散|雑メモ|殴り書き|感想|日記|つぶやき|ひとりごと|ラフメモ)/;

export function resolveGoalExemptCategories(
  goal?: DocumentGoal,
  writingStyle?: WritingStyle
): Set<MissingElement['category']> {
  const exempt = new Set<MissingElement['category']>();
  const preset = goal?.preset ?? 'auto';
  const meta = getMemoGoalMeta(preset);

  for (const cat of meta.exemptCategories) {
    exempt.add(cat);
  }

  if (preset === 'auto' && writingStyle === 'research_memo') {
    // Research memo defaults to lightweight unless custom goal asks for formal rigor
  }

  const custom = (goal?.customText ?? '').trim();
  if (custom) {
    for (const rule of EXEMPTION_RULES) {
      if (rule.patterns.some((re) => re.test(custom))) {
        exempt.add(rule.category);
      }
    }
    if (preset === 'auto' && SOFT_GOAL_HINTS.test(custom)) {
      exempt.add('evidence');
      exempt.add('counterargument');
      exempt.add('conclusion');
    }
  }

  return exempt;
}

export function describeGoalExemptions(
  exempt: Set<MissingElement['category']>
): string {
  if (exempt.size === 0) {
    return '全6観点をバランスよく評価します';
  }
  const names: Record<MissingElement['category'], string> = {
    evidence: '根拠・数値',
    context: '前提・背景',
    example: '具体例',
    counterargument: 'リスク・反論',
    conclusion: 'まとめ・結論',
    structure: '構成・見出し',
  };
  const labels = Array.from(exempt).map((c) => names[c]);
  return `ゴール設定により「${labels.join(' / ')}」は必須対象外として評価します`;
}

export function formatGoalForPrompt(
  goal?: DocumentGoal,
  writingStyle?: WritingStyle
): string | null {
  const preset = goal?.preset ?? 'auto';
  const custom = (goal?.customText ?? '').trim();
  if (preset === 'auto' && !custom) {
    return null;
  }

  const meta = getMemoGoalMeta(preset);
  const exempt = resolveGoalExemptCategories(goal, writingStyle);
  const lines = [
    `メモのゴール種別: ${meta.label}`,
    `ゴール方針: ${meta.promptGuide}`,
  ];
  if (custom) {
    lines.push(`ユーザー指定のゴール・要望: ${custom}`);
  }
  if (exempt.size > 0) {
    lines.push(
      `評価・補完の免除カテゴリ（重要: これらはゴール上不要なため、スコア減点や不足要素の指摘をしないこと）: ${Array.from(
        exempt
      ).join(', ')}`
    );
  }
  return lines.join('\n');
}
