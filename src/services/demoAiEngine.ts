import type {
  AdviceActionItem,
  AdviseDocumentRequest,
  AdviseDocumentResponse,
  AnalyzeDocumentRequest,
  AnalyzeDocumentResponse,
  BlockType,
  BrainstormOutlineRequest,
  BrainstormOutlineResponse,
  BrainstormSection,
  CategoryScore,
  CommittedBlockInput,
  ConcreteExample,
  ConvertMarkdownRequest,
  ConvertMarkdownResponse,
  EditorMode,
  ExtractPdfContextRequest,
  ExtractPdfContextResponse,
  MemoToProseRequest,
  MemoToProseResponse,
  MissingElement,
  ResearchExamplesRequest,
  ResearchExamplesResponse,
  RestructureDocumentRequest,
  RestructureDocumentResponse,
  RestructuredBlockInput,
  StyleProfile,
  SyncBlockRequest,
  SyncBlockResponse,
  SyncBlocksBatchRequest,
  SyncBlocksBatchResponse,
  TocProposal,
  ToneLevel,
  TranscribeAudioRequest,
  TranscribeAudioResponse,
  WritingStyle,
} from '../types/ai';
import {
  describeGoalExemptions,
  resolveGoalExemptCategories,
} from '../utils/goalProfile';
import {
  formatMarkdownTable,
  parseMarkdownTable,
} from '../utils/markdown';

const FILLER_PATTERNS: Array<[RegExp, string]> = [
  [/^(えーと|えっと|あの|なんか|とりあえず|まあ|要するに|ちなみに|っていうか)[、,\s]*/g, ''],
  [/(?<=[、,\sはがもをにで])(えーと|えっと|なんか|とりあえず)[、,\s]*/g, ''],
  [/[、,\s]*(みたいな感じ|的な感じ|って感じ|みたいなやつ|とかそんな感じ)(です|だ|になる)?[。．.]*$/g, ''],
  [/っていうのは/g, 'とは'],
  [/っていう/g, 'という'],
  [/じゃないかなと思います/g, 'と考えられます'],
  [/だと思います/g, 'と位置づけられます'],
  [/かもしれない/g, '可能性があります'],
  [/めっちゃ/g, '非常に'],
  [/すごく/g, '大きく'],
  [/ちゃんと/g, '適切に'],
  [/いろいろ/g, '多様な'],
  [/とか/g, 'など'],
  [/けど[、,\s]*/g, 'が、'],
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

const STYLE_LABELS: Record<WritingStyle, string> = {
  general: '一般文書・標準',
  report: 'レポート・論文',
  proposal: '企画・提案書',
  tech: '技術仕様・設計書',
  essay_blog: '記事・エッセイ',
  reading_note: '文献・学習まとめ',
  meeting_notes: '議事録・共有報告',
  research_memo: '研究メモ・考察ノート',
};

export const TONE_LABELS: Record<ToneLevel, string> = {
  polite: '丁寧語（です・ます調）',
  plain: '常体（だ・である調）',
  formal: 'ビジネス敬語',
  casual: 'カジュアル',
};

function convertSentenceToPlain(sentence: string): string {
  let s = sentence
    .replace(/ではありません([。．.]*)$/, 'ではない$1')
    .replace(/じゃありません([。．.]*)$/, 'ではない$1')
    .replace(/じゃないです([。．.]*)$/, 'ではない$1')
    .replace(/ございません([。．.]*)$/, 'ない$1')
    .replace(/でございます([。．.]*)$/, 'である$1')
    .replace(/いたしました([。．.]*)$/, 'した$1')
    .replace(/いたします([。．.]*)$/, 'する$1')
    .replace(/しております([。．.]*)$/, 'している$1')
    .replace(/できました([。．.]*)$/, 'できた$1')
    .replace(/できます([。．.]*)$/, 'できる$1')
    .replace(/なりました([。．.]*)$/, 'なった$1')
    .replace(/なります([。．.]*)$/, 'なる$1')
    .replace(/ありました([。．.]*)$/, 'あった$1')
    .replace(/あります([。．.]*)$/, 'ある$1')
    .replace(/いました([。．.]*)$/, 'いた$1')
    .replace(/います([。．.]*)$/, 'いる$1')
    .replace(/しました([。．.]*)$/, 'した$1')
    .replace(/します([。．.]*)$/, 'する$1')
    .replace(/ませんでした([。．.]*)$/, 'なかった$1')
    .replace(/ません([。．.]*)$/, 'ない$1')
    .replace(/でした([。．.]*)$/, 'であった$1')
    .replace(/です([。．.]*)$/, 'である$1')
    .replace(/([いしちりみびきぎ])ました([。．.]*)$/, '$1た$2')
    .replace(/([うくぐすつぬふぶむゆる])ます([。．.]*)$/, '$1$2')
    .replace(/ます([。．.]*)$/, 'る$1');

  if (
    s.length >= 6 &&
    /[。．]$/.test(s) &&
    !/(である|であった|だ|だった|する|した|いる|いた|ある|あった|なる|なった|できる|できた|ない|なかった|れる|られた)[。．]$/.test(
      s
    ) &&
    !/[るうくすつぬふむゆた][。．]$/.test(s)
  ) {
    s = s.replace(/([。．])$/, 'である$1');
  }
  return s;
}

function convertSentenceToPolite(sentence: string): string {
  let s = sentence
    .replace(/ではない([。．.]*)$/, 'ではありません$1')
    .replace(/じゃないです([。．.]*)$/, 'ではありません$1')
    .replace(/であった([。．.]*)$/, 'でした$1')
    .replace(/である([。．.]*)$/, 'です$1')
    .replace(/だった([。．.]*)$/, 'でした$1')
    .replace(/だ([。．.]*)$/, 'です$1')
    .replace(/ございます([。．.]*)$/, 'あります$1')
    .replace(/でございます([。．.]*)$/, 'です$1')
    .replace(/いたします([。．.]*)$/, 'します$1')
    .replace(/いたしました([。．.]*)$/, 'しました$1')
    .replace(/しております([。．.]*)$/, 'しています$1')
    .replace(/している([。．.]*)$/, 'しています$1')
    .replace(/していた([。．.]*)$/, 'していました$1')
    .replace(/できる([。．.]*)$/, 'できます$1')
    .replace(/できた([。．.]*)$/, 'できました$1')
    .replace(/となる([。．.]*)$/, 'となります$1')
    .replace(/になる([。．.]*)$/, 'になります$1')
    .replace(/なる([。．.]*)$/, 'なります$1')
    .replace(/なった([。．.]*)$/, 'なりました$1')
    .replace(/ある([。．.]*)$/, 'あります$1')
    .replace(/あった([。．.]*)$/, 'ありました$1')
    .replace(/いる([。．.]*)$/, 'います$1')
    .replace(/いた([。．.]*)$/, 'いました$1')
    .replace(/する([。．.]*)$/, 'します$1')
    .replace(/した([。．.]*)$/, 'しました$1')
    .replace(/([はがも])ない([。．.]*)$/, '$1ありません$2')
    .replace(/なかった([。．.]*)$/, 'ありませんでした$1')
    .replace(/ない([。．.]*)$/, 'ません$1');

  if (
    s.length >= 6 &&
    /[。．]$/.test(s) &&
    !/(です|でした|ます|ました|ません|ませんでした|ございます|いたします|おります)[。．]$/.test(
      s
    ) &&
    !/(高い|低い|多い|少ない|よい|良い|強い|弱い|大きい|小さい|難しい|易しい)[。．]$/.test(
      s
    )
  ) {
    s = s.replace(/([。．])$/, 'です$1');
  } else if (
    /(高い|低い|多い|少ない|よい|良い|強い|弱い|大きい|小さい|難しい|易しい)[。．]$/.test(
      s
    )
  ) {
    s = s.replace(/([。．])$/, 'です$1');
  }
  return s;
}

function convertSentenceToFormal(sentence: string): string {
  let s = convertSentenceToPolite(sentence);
  s = s
    .replace(/(確認|検討|実施|共有|報告|提案|対応|導入|整理|作成|改善)します([。．.]*)$/, '$1いたします$2')
    .replace(/(確認|検討|実施|共有|報告|提案|対応|導入|整理|作成|改善)しました([。．.]*)$/, '$1いたしました$2')
    .replace(/しています([。．.]*)$/, 'しております$1')
    .replace(/あります([。．.]*)$/, 'ございます$1')
    .replace(/([ではがも])ありません([。．.]*)$/, '$1ございません$2')
    .replace(/([^で])です([。．.]*)$/, '$1でございます$2');
  return s;
}

function convertSentenceToCasual(sentence: string): string {
  let s = convertSentenceToPolite(sentence);
  s = s
    .replace(/([ではがも])ございません([。．.]*)$/, '$1ないです$2')
    .replace(/ではありません([。．.]*)$/, 'じゃないです$1')
    .replace(/でございます([。．.]*)$/, 'です$1')
    .replace(/いたします([。．.]*)$/, 'します$1')
    .replace(/いたしました([。．.]*)$/, 'しました$1')
    .replace(/しております([。．.]*)$/, 'しています$1')
    .replace(/ございます([。．.]*)$/, 'あります$1');
  return s;
}

/**
 * Converts Japanese prose sentence endings to match the requested tone level
 * while leaving inline code spans and URLs untouched.
 */
export function applyToneToJapaneseText(
  text: string,
  toneLevel: ToneLevel
): string {
  const trimmed = text.trim();
  if (!trimmed) return text;

  const placeholders: string[] = [];
  const shielded = text.replace(/(`[^`]+`|https?:\/\/[^\s)）>]+)/g, (match) => {
    const token = `__TONE_KEEP_${placeholders.length}__`;
    placeholders.push(match);
    return token;
  });

  const convertSingle = (segment: string): string => {
    const core = segment.trim();
    if (!core || /[!?！？:：]$/.test(core)) return segment;
    const hasTrailingPeriod = /[。．]$/.test(core);
    const work = hasTrailingPeriod ? core : `${core}。`;
    let converted = work;
    switch (toneLevel) {
      case 'plain':
        converted = convertSentenceToPlain(work);
        break;
      case 'formal':
        converted = convertSentenceToFormal(work);
        break;
      case 'casual':
        converted = convertSentenceToCasual(work);
        break;
      default:
        converted = convertSentenceToPolite(work);
        break;
    }
    return hasTrailingPeriod ? converted : converted.replace(/[。．]+$/, '');
  };

  const lines = shielded.split('\n').map((line) => {
    if (!line.trim()) return line;
    const parts = line.split(/(?<=[。．])/);
    return parts.map((p) => (p.trim() ? convertSingle(p) : p)).join('');
  });

  let restored = lines.join('\n');
  for (let i = 0; i < placeholders.length; i++) {
    restored = restored.replace(`__TONE_KEEP_${i}__`, placeholders[i]);
  }
  return restored;
}

function convertToTaigenDome(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      if (!line.trim()) return line;
      return line
        .split(/(?<=[。．])/)
        .map((seg) => {
          const core = seg.trim();
          if (!core) return seg;
          const hadPeriod = /[。．]$/.test(core);
          const body = core
            .replace(/(?:です|でした|である|であった|でございます|であります)[。．]*$/, '')
            .replace(/(?:しています|しております|している)[。．]*$/, '')
            .replace(/(?:します|いたします|した|しました|ます|ました)[。．]*$/, '')
            .trim();
          if (!body) return core;
          return hadPeriod && body.length > 14 ? `${body}。` : body;
        })
        .join('');
    })
    .join('\n');
}

function applyPunctuationRuleSafe(
  text: string,
  punctuation: StyleProfile['punctuation']
): string {
  if (punctuation === 'unspecified') return text;
  const placeholders: string[] = [];
  const shielded = text.replace(
    /(`[^`]+`|https?:\/\/[^\s)）>]+|\d+[.,]\d+)/g,
    (match) => {
      const token = `__PUNCT_KEEP_${placeholders.length}__`;
      placeholders.push(match);
      return token;
    }
  );
  const replaced =
    punctuation === 'comma_period_full'
      ? shielded.replace(/、/g, '，').replace(/。/g, '．')
      : shielded.replace(/，/g, '、').replace(/．/g, '。');

  let out = replaced;
  for (let i = 0; i < placeholders.length; i++) {
    out = out.replace(`__PUNCT_KEEP_${i}__`, placeholders[i]);
  }
  return out;
}

/**
 * Applies the rich 5-axis StyleProfile (ending style, formality, and punctuation rules)
 * to Japanese prose while preserving inline code, URLs, and decimal numbers.
 */
export function applyStyleProfileToJapaneseText(
  text: string,
  profile: StyleProfile
): string {
  const trimmed = text.trim();
  if (!trimmed) return text;

  let result = text;
  if (profile.endingStyle === 'da_dearu') {
    result = applyToneToJapaneseText(result, 'plain');
  } else if (profile.endingStyle === 'desu_masu') {
    const tone: ToneLevel =
      profile.formality >= 4
        ? 'formal'
        : profile.formality <= 1
        ? 'casual'
        : 'polite';
    result = applyToneToJapaneseText(result, tone);
  } else if (profile.endingStyle === 'taigen') {
    result = convertToTaigenDome(result);
  } else {
    if (profile.formality >= 4) {
      result = applyToneToJapaneseText(result, 'formal');
    } else if (profile.formality <= 1) {
      result = applyToneToJapaneseText(result, 'casual');
    }
  }

  return applyPunctuationRuleSafe(result, profile.punctuation);
}

function cleanJapaneseRoughText(
  raw: string,
  style: WritingStyle,
  type: BlockType,
  editorMode: EditorMode = 'memo'
): {
  text: string;
  reasons: string[];
} {
  let text = raw.trim();
  const reasons: string[] = [];

  if (!text) {
    return { text: '', reasons };
  }

  // Normalize full-width spaces and Japanese punctuation (if not intentionally using ，．)
  const beforePunct = text;
  text = text
    .replace(/\u3000+/g, ' ')
    .replace(/\s+([、。，．])/g, '$1')
    .replace(/([、]){2,}/g, '、')
    .replace(/([。]){2,}/g, '。');

  if (text !== beforePunct) {
    reasons.push('句読点とスペースの表記を統一しました');
  }

  // Replace colloquial/filler phrases in non-code blocks
  if (type !== 'code') {
    let fillerRemoved = false;
    for (const [pattern, replacement] of FILLER_PATTERNS) {
      const next = text.replace(pattern, replacement);
      if (next !== text) {
        fillerRemoved = true;
        text = next;
      }
    }
    text = text.trim();
    if (fillerRemoved) {
      reasons.push('口語・フィラー表現（「なんか」「とりあえず」「みたいな感じ」など）を自然な書き言葉へ整えました');
    }
  }

  // Add ending period for paragraphs when missing in prose mode
  if (
    editorMode === 'prose' &&
    type === 'paragraph' &&
    text.length >= 10 &&
    !/[。．！？!?\.」』）\)]$/.test(text)
  ) {
    if (style === 'research_memo') {
      // keep concise for research memos
    } else if (/([るうくすつぬふむゆ]$|[たてだ]$)/.test(text)) {
      text = `${text}。`;
      reasons.push('文末の句点（。）を補い、読みやすい文章へ整形しました');
    } else if (!text.endsWith('：') && !text.endsWith(':')) {
      text = `${text}です。`;
      reasons.push(`${STYLE_LABELS[style]}のトーンに合わせて文末を整えました`);
    }
  }

  return { text, reasons };
}

export function demoSyncBlock(req: SyncBlockRequest): SyncBlockResponse {
  const { targetBlock, editorMode = 'memo', toneLevel, styleProfile } = req;
  const writingStyle = normalizeWritingStyle(req.writingStyle);
  const raw = targetBlock.content.trim();

  if (!raw || targetBlock.type === 'divider' || targetBlock.type === 'code') {
    return {
      changed: false,
      refinedText: targetBlock.content,
      suggestedType: targetBlock.type,
      editReason: '変更不要と判断しました（区切り線またはコードブロック）。',
      mode: 'demo',
    };
  }

  // Keep valid Markdown tables or promote pasted GFM tables
  const parsedTable = parseMarkdownTable(raw);
  if (parsedTable) {
    const formattedTable = formatMarkdownTable(parsedTable.headers, parsedTable.rows);
    const changed = formattedTable !== raw || targetBlock.type !== 'table';
    return {
      changed,
      refinedText: formattedTable,
      suggestedType: 'table',
      editReason: changed
        ? 'Markdown表の列幅と区切りを整え、表ブロックへ構造化しました。'
        : '整った表ブロックのため変更不要と判断しました。',
      mode: 'demo',
    };
  }

  // Detect multiple lines pasted as rough notes -> split into primary block + extraBlocks
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length > 1) {
    const formattedLines = lines.map((line) => {
      const bulletMatch = line.match(/^(?:[・•\-*]|→|⇒|\d+[.)．])\s*(.+)$/);
      if (bulletMatch) {
        const cleaned = cleanJapaneseRoughText(bulletMatch[1], writingStyle, 'bullet');
        return { type: 'bullet' as BlockType, content: cleaned.text };
      }
      const cleaned = cleanJapaneseRoughText(line, writingStyle, targetBlock.type);
      return { type: targetBlock.type, content: cleaned.text };
    });

    const first = formattedLines[0];
    const rest = formattedLines.slice(1);
    return {
      changed: true,
      refinedText: first.content,
      suggestedType: first.type,
      extraBlocks: rest,
      editReason: `複数行の殴り書きメモを ${formattedLines.length} つの構造化ブロックへ分割・整形しました。`,
      mode: 'demo',
    };
  }

  let suggestedType: BlockType = targetBlock.type;
  let workingText = raw;
  const reasons: string[] = [];

  // Detect rough bullet markers like "・" or "→"
  const roughBullet = workingText.match(/^(?:・|•|→|⇒)\s*(.+)$/);
  if (roughBullet && targetBlock.type === 'paragraph') {
    suggestedType = 'bullet';
    workingText = roughBullet[1].trim();
    reasons.push('箇条書き記号（・ / →）をMarkdownのリストブロックへ変換しました');
  }

  // Detect topic-prefix headings like "課題：" or "目的:" or "【背景】"
  const bracketHeading = workingText.match(/^【([^】]{2,30})】\s*(.*)$/);
  if (bracketHeading && targetBlock.type === 'paragraph') {
    const headingTitle = bracketHeading[1].trim();
    const trailing = bracketHeading[2]?.trim();
    if (trailing) {
      const cleanedTrailing = cleanJapaneseRoughText(trailing, writingStyle, 'paragraph');
      return {
        changed: true,
        refinedText: headingTitle,
        suggestedType: 'heading2',
        extraBlocks: [{ type: 'paragraph', content: cleanedTrailing.text }],
        editReason: '【見出し】形式の殴り書きを「見出し(H2)ブロック」と「本文ブロック」に構造化しました。',
        mode: 'demo',
      };
    }
    return {
      changed: true,
      refinedText: headingTitle,
      suggestedType: 'heading2',
      editReason: '【見出し】形式のラベルを Markdown の H2 見出しブロックへ変換しました。',
      mode: 'demo',
    };
  }

  const colonHeading = workingText.match(/^([^\n。、]{2,20})[：:]\s*(.{8,})$/);
  if (colonHeading && targetBlock.type === 'paragraph') {
    const label = colonHeading[1].trim();
    const body = colonHeading[2].trim();
    if (/^(背景|目的|課題|問題点|解決策|提案|機能|メリット|注意点|まとめ|結論|手順|概要|ターゲット)/.test(label)) {
      const cleanedBody = cleanJapaneseRoughText(body, writingStyle, 'paragraph');
      return {
        changed: true,
        refinedText: label,
        suggestedType: 'heading2',
        extraBlocks: [{ type: 'paragraph', content: cleanedBody.text }],
        editReason: `冒頭のラベル「${label}：」を H2 見出しに昇格し、本文を独立した段落ブロックへ整理しました。`,
        mode: 'demo',
      };
    }
  }

  const cleaned = cleanJapaneseRoughText(
    workingText,
    writingStyle,
    suggestedType,
    editorMode
  );
  reasons.push(...cleaned.reasons);

  let finalText = cleaned.text;
  if (
    styleProfile &&
    (editorMode === 'prose' || suggestedType === 'paragraph') &&
    suggestedType !== 'heading1' &&
    suggestedType !== 'heading2' &&
    suggestedType !== 'heading3'
  ) {
    const styled = applyStyleProfileToJapaneseText(finalText, styleProfile);
    if (styled !== finalText) {
      finalText = styled;
      reasons.push('指定された書体・文体設定（文末表現・句読点）へ統一しました');
    }
  } else if (
    toneLevel &&
    (editorMode === 'prose' || suggestedType === 'paragraph') &&
    suggestedType !== 'heading1' &&
    suggestedType !== 'heading2' &&
    suggestedType !== 'heading3'
  ) {
    const toneAdjusted = applyToneToJapaneseText(finalText, toneLevel);
    if (toneAdjusted !== finalText) {
      finalText = toneAdjusted;
      reasons.push(`${TONE_LABELS[toneLevel]}に文体を統一しました`);
    }
  }

  const changed = finalText !== raw || suggestedType !== targetBlock.type;
  return {
    changed,
    refinedText: finalText,
    suggestedType,
    editReason:
      reasons.length > 0
        ? reasons.join('。') + '。'
        : '文章表現とブロック構造を確認し、現状のまま適切と判断しました。',
    mode: 'demo',
  };
}

export function demoSyncBlocksBatch(
  req: SyncBlocksBatchRequest
): SyncBlocksBatchResponse {
  const results = req.targetBlocks.map((block) => {
    const single = demoSyncBlock({
      documentTitle: req.documentTitle,
      writingStyle: req.writingStyle,
      editorMode: req.editorMode,
      toneLevel: req.toneLevel,
      styleProfile: req.styleProfile,
      targetBlock: block,
      contextBlocks: req.contextBlocks,
      model: req.model,
    });
    return {
      blockId: block.id,
      changed: single.changed,
      refinedText: single.refinedText,
      suggestedType: single.suggestedType,
      extraBlocks: single.extraBlocks,
      editReason: single.editReason,
    };
  });

  return {
    results,
    mode: 'demo',
  };
}

export function demoAnalyzeDocument(req: AnalyzeDocumentRequest): AnalyzeDocumentResponse {
  const { documentTitle, blocks, editorMode = 'memo', goal, referenceContexts } = req;
  const writingStyle = normalizeWritingStyle(req.writingStyle);
  const nonEmpty = blocks.filter((b) => b.content.trim().length > 0 && b.type !== 'divider');
  const fullText = nonEmpty.map((b) => b.content).join('\n');
  const refText = (referenceContexts ?? []).map((r) => r.content).join('\n');
  const combinedText = `${fullText}\n${refText}`;
  const headings = nonEmpty.filter((b) =>
    b.type === 'heading1' || b.type === 'heading2' || b.type === 'heading3'
  );
  const isMemo = editorMode === 'memo';

  const exemptSet = resolveGoalExemptCategories(goal, writingStyle);
  const missingElements: MissingElement[] = [];

  const hasNumbers = /\d+(?:%|％|円|万|億|件|人|倍|時間|日|週間|ヶ月|年)/.test(fullText);
  if (!hasNumbers && !exemptSet.has('evidence')) {
    missingElements.push({
      id: 'missing-evidence',
      category: 'evidence',
      title: '定量的な数値・根拠データが不足しています',
      description:
        '主張の説得力を高めるため、想定規模・改善率・所要時間・コストなどの具体的な数値を1〜2点追加するのがおすすめです。',
      suggestedInsertMarkdown: isMemo
        ? '- 想定効果：作業時間を約30〜40%削減（初稿作成〜公開のリードタイム短縮）'
        : '想定効果として、作業時間を約30〜40%削減し、初稿作成から公開までのリードタイムを短縮することを目標とします。',
      targetBlockId: nonEmpty[nonEmpty.length - 1]?.id,
    });
  }

  const hasContext = /(背景|なぜ|目的|きっかけ|現状|課題|問題)/.test(combinedText);
  if (!hasContext && !exemptSet.has('context')) {
    missingElements.push({
      id: 'missing-context',
      category: 'context',
      title: '「背景・なぜ必要か」の導入が弱いです',
      description:
        '読者が前提を共有できるよう、現在の課題やこの記事・企画を書いた背景を冒頭に1項目置くと理解しやすくなります。',
      suggestedInsertMarkdown: isMemo
        ? '- 背景：アイデア出しと清書・構成整理の同時進行による思考停止の解消'
        : '背景として、従来の執筆フローでは「アイデア出し」と「清書・構成整理」を同時に行う必要があり、思考が止まりやすい課題がありました。',
      targetBlockId: nonEmpty[0]?.id,
    });
  }

  const hasExample = /(例えば|たとえば|ケース|事例|具体的|実際)/.test(fullText);
  if (!hasExample && !exemptSet.has('example')) {
    missingElements.push({
      id: 'missing-example',
      category: 'example',
      title: '読者がイメージしやすい具体例がありません',
      description:
        '抽象的な説明だけでなく、実際の利用シーンやBefore/Afterの具体例を1つ差し込むと理解度が高まります。',
      suggestedInsertMarkdown: isMemo
        ? '- 具体例：週次レポート作成時に箇条書きを入力 → 右パネルで不足指標を補完してMarkdown出力'
        : '具体例：たとえば週次レポート作成時に箇条書きのメモを書き終えるだけで、右側のAIが不足指標を指摘し、そのまま提出用のMarkdownへ変換できます。',
      targetBlockId: nonEmpty[Math.min(1, Math.max(0, nonEmpty.length - 1))]?.id,
    });
  }

  const hasRisk = /(課題|リスク|注意点|懸念|デメリット|対策|制約)/.test(fullText);
  if (!hasRisk && !exemptSet.has('counterargument')) {
    missingElements.push({
      id: 'missing-risk',
      category: 'counterargument',
      title: '懸念点・制約や対策への言及がありません',
      description:
        'メリットだけでなく、想定されるリスクや運用上の注意点と緩和策に触れると、実務的な信頼性が上がります。',
      suggestedInsertMarkdown: isMemo
        ? '- 注意点：AI整形のニュアンス差異対策として編集前履歴の保持・1クリック復元を提供'
        : '注意点として、AIによる自動整形が意図と異なるニュアンスに変えてしまった場合でも、編集前のテキストへワンクリックで復元できる履歴保持が重要です。',
      targetBlockId: nonEmpty[nonEmpty.length - 1]?.id,
    });
  }

  const hasConclusion = /(まとめ|結論|今後|ネクスト|次のステップ|おわりに)/.test(fullText);
  if (!hasConclusion && !exemptSet.has('conclusion')) {
    missingElements.push({
      id: 'missing-conclusion',
      category: 'conclusion',
      title: 'まとめ・ネクストアクションが未記載です',
      description:
        '文章の最後に要点の要約と、読者が次に取るべきアクション（Next Step）を配置しましょう。',
      suggestedInsertMarkdown: isMemo
        ? '- ネクストステップ：まず小セクション単位で箇条書きを作成し、AI補完で構成を確定'
        : 'まとめとして、まずは小さなセクション単位で素案を書き切り、AIと対話しながら構成を磨いていく進め方が最も効果的です。',
      targetBlockId: nonEmpty[nonEmpty.length - 1]?.id,
    });
  }

  if (headings.length < 2 && nonEmpty.length >= 2 && !exemptSet.has('structure')) {
    missingElements.push({
      id: 'missing-structure',
      category: 'structure',
      title: '見出し（H2/H3）によるセクション分割が不足しています',
      description:
        '長い段落や箇条書きに見出しを付けることで、左側の目次が構造化され、全体の見通しが良くなります。',
      suggestedInsertMarkdown: '## 主要ポイントの整理',
      targetBlockId: nonEmpty[0]?.id,
    });
  }

  // Per-category scores for intuitive right-panel breakdown
  const baseDepth = Math.min(25, nonEmpty.length * 5);
  const rawCategories: Array<{
    category: MissingElement['category'];
    label: string;
    score: number;
  }> = [
    {
      category: 'context',
      label: '前提・背景',
      score: Math.min(98, (hasContext ? 68 : 25) + baseDepth),
    },
    {
      category: 'structure',
      label: '構成・見出し',
      score: Math.min(
        98,
        (headings.length >= 2 ? 65 : headings.length === 1 ? 45 : 22) + baseDepth
      ),
    },
    {
      category: 'evidence',
      label: '根拠・数値',
      score: Math.min(98, (hasNumbers ? 70 : 20) + Math.round(baseDepth * 0.8)),
    },
    {
      category: 'example',
      label: '具体例',
      score: Math.min(98, (hasExample ? 68 : 22) + Math.round(baseDepth * 0.8)),
    },
    {
      category: 'counterargument',
      label: 'リスク・対策',
      score: Math.min(98, (hasRisk ? 66 : 24) + Math.round(baseDepth * 0.7)),
    },
    {
      category: 'conclusion',
      label: 'まとめ・結論',
      score: Math.min(98, (hasConclusion ? 70 : 22) + Math.round(baseDepth * 0.8)),
    },
  ];

  const categoryScores: CategoryScore[] = rawCategories.map((c) =>
    exemptSet.has(c.category)
      ? {
          ...c,
          score: 100,
          notRequired: true,
          note: 'ゴール設定により対象外',
        }
      : c
  );

  // Build structured TOC proposal
  const suggestedToc: TocProposal[] = buildDemoToc(documentTitle, nonEmpty, headings);

  const evaluated = categoryScores.filter((c) => !c.notRequired);
  const avgCategory =
    evaluated.length > 0
      ? Math.round(evaluated.reduce((acc, c) => acc + c.score, 0) / evaluated.length)
      : 80;
  const score = nonEmpty.length === 0 ? 15 : Math.max(15, Math.min(96, avgCategory));

  const refCount = (referenceContexts ?? []).length;
  const refNote = refCount > 0 ? `（参照資料 ${refCount}件を考慮）` : '';
  const evaluatedCriteriaNote =
    goal && (goal.preset !== 'auto' || goal.customText.trim().length > 0)
      ? describeGoalExemptions(exemptSet)
      : undefined;

  const summary =
    nonEmpty.length === 0
      ? 'まだ確定済みのブロックがありません。左のエディタに入力し、Enterで確定すると分析が始まります。'
      : `「${documentTitle || '無題ドキュメント'}」（${STYLE_LABELS[writingStyle]}）の確定済み ${nonEmpty.length} ブロック${refNote}を読み取りました。${
          missingElements.length > 0
            ? `ゴール基準に基づき ${missingElements.length} 件の補強ポイントを提案しています。`
            : '設定されたゴールに対して十分な内容が揃っています。'
        }`;

  const quickExamples =
    nonEmpty.length > 0 && !exemptSet.has('example')
      ? demoResearchExamples({
          documentTitle,
          writingStyle,
          blocks: nonEmpty,
        }).examples.slice(0, 2)
      : [];

  return {
    summary,
    completenessScore: score,
    evaluatedCriteriaNote,
    categoryScores,
    missingElements,
    suggestedToc,
    quickExamples,
    mode: 'demo',
  };
}

function buildDemoToc(
  documentTitle: string,
  nonEmpty: CommittedBlockInput[],
  existingHeadings: CommittedBlockInput[]
): TocProposal[] {
  if (existingHeadings.length >= 3) {
    return existingHeadings.map((h) => ({
      level: h.type === 'heading1' ? 1 : h.type === 'heading3' ? 3 : 2,
      title: h.content.trim(),
      reason: '既存の見出し構造を維持しています',
      insertBeforeBlockId: h.id,
    }));
  }

  const proposals: TocProposal[] = [];
  const firstId = nonEmpty[0]?.id;
  const midId = nonEmpty[Math.floor(nonEmpty.length / 2)]?.id;
  const lastId = nonEmpty[nonEmpty.length - 1]?.id;

  proposals.push({
    level: 2,
    title: '1. 背景と解決したい課題',
    reason: `${documentTitle || '本テーマ'}の前提と狙いを冒頭で明確化するため`,
    insertBeforeBlockId: firstId,
  });

  if (nonEmpty.length >= 2) {
    proposals.push({
      level: 2,
      title: '2. コアとなる仕組み・アプローチ',
      reason: '中心となるアイデアや仕様を整理するセクション',
      insertBeforeBlockId: midId !== firstId ? midId : undefined,
    });
  }

  proposals.push({
    level: 3,
    title: '2.1 具体的な活用イメージ',
    reason: '具体例やユースケースを差し込むサブセクション',
  });

  proposals.push({
    level: 2,
    title: '3. 想定される課題と今後のステップ',
    reason: 'リスク対策とまとめで文章を締めくくるため',
    insertBeforeBlockId: lastId && lastId !== firstId ? lastId : undefined,
  });

  return proposals;
}

export function demoResearchExamples(req: ResearchExamplesRequest): ResearchExamplesResponse {
  const { documentTitle, blocks, query } = req;
  const combined = `${documentTitle} ${query ?? ''} ${blocks.map((b) => b.content).join(' ')}`;

  const examples: ConcreteExample[] = [];
  const targetId = blocks[blocks.length - 1]?.id;

  if (/(AI|エディタ|文章|Markdown|Notion|執筆|ドキュメント|メモ)/i.test(combined)) {
    examples.push(
      {
        id: 'ex-notion-ai-workflow',
        title: '具体例1: エンジニア日報・技術ブログの「音声/箇条書き→清書」フロー',
        summary:
          'まず見出しや構成を気にせず箇条書きで10行ほど素案を入力し、ブロックを確定するたびにAIが「背景・課題・解決策」に分類して補完する運用例です。',
        markdownSnippet:
          '> [!NOTE] 活用例：5分で技術記事の下書きを作る手順\n> 1. まず「起きたエラー」「試したこと」「結局直った理由」をそのまま箇条書きで入力\n> 2. AIが各ブロックを整形し、足りない前提条件（OSやバージョン情報）を右パネルで指摘\n> 3. ワンクリックで補足ブロックを挿入し、最後に目次付きMarkdownとして出力',
        sourceTitle: 'デモAIナレッジベース（ライティング支援事例）',
        targetBlockId: targetId,
      },
      {
        id: 'ex-progressive-summarization',
        title: '具体例2: Progressive Summarization（段階的要約）との組み合わせ',
        summary:
          'Tiago Forte氏が提唱する段階的要約のように、最初は生の思考（Layer 1）を残しつつ、AIが清書・構造化（Layer 2）を並走させることで、元の意図を失わずに記事品質を高められます。',
        markdownSnippet:
          '例えば、会議中の生のメモ（「API遅い→キャッシュ必要？Redisとか」）をそのまま確定すると、AIが「課題：APIレスポンス遅延へのキャッシュ導入検討」と清書しつつ、比較表や導入時の注意点を補完案として提示します。',
        sourceTitle: 'デモAIナレッジベース（情報整理フレームワーク）',
        targetBlockId: targetId,
      }
    );
  } else {
    const topic = (query || documentTitle || '本テーマ').slice(0, 28);
    examples.push(
      {
        id: 'ex-generic-case-1',
        title: `具体例1: 「${topic}」における Before / After の比較事例`,
        summary:
          '抽象的な説明に続けて「導入前（課題）」と「導入後（変化）」を対比させる具体例を入れることで、読者の納得感が大きく向上します。',
        markdownSnippet:
          `> [!TIP] 具体例：${topic}の実践イメージ\n> - **導入前**：情報が断片的に散らばり、全体像の把握に時間がかかる\n> - **導入後**：論点ごとに見出しと根拠が整理され、関係者への共有が数分で完了する`,
        sourceTitle: 'デモAI構成テンプレート',
        targetBlockId: targetId,
      },
      {
        id: 'ex-generic-case-2',
        title: `具体例2: 「${topic}」を小さく始めるスモールスタート例`,
        summary:
          'いきなり全体適用を目指すのではなく、限定された対象で検証して数値を測る具体例を補足します。',
        markdownSnippet:
          `実際の適用ステップとしては、まず「${topic}」の中でも効果が見えやすい1つの領域（例：週次報告や特定チーム）から2週間の試行を行い、改善効果を確認したうえで横展開するアプローチが有効です。`,
        sourceTitle: 'デモAI実務パターン集',
        targetBlockId: targetId,
      }
    );
  }

  return { examples, mode: 'demo' };
}

export function demoConvertMarkdown(req: ConvertMarkdownRequest): ConvertMarkdownResponse {
  const { documentTitle, blocks, includeToc = true, toneLevel, editorMode, styleProfile } = req;
  const nonEmpty = blocks.filter((b) => b.content.trim().length > 0 || b.type === 'divider');

  const headings = nonEmpty.filter(
    (b) => b.type === 'heading1' || b.type === 'heading2' || b.type === 'heading3'
  );

  const tocLines = headings.map((h) => {
    const indent = h.type === 'heading3' ? '  ' : '';
    const slug = h.content
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s-]/gu, '')
      .replace(/\s+/g, '-');
    return `${indent}- [${h.content.trim()}](#${slug})`;
  });

  const tocMarkdown =
    tocLines.length > 0 ? `## 目次\n\n${tocLines.join('\n')}` : '';

  let numberedCounters = new Map<number, number>();
  const renderedItems: Array<{ isList: boolean; text: string }> = [];

  for (const block of nonEmpty) {
    const indentLevel = Math.max(0, Math.min(4, block.indent ?? 0));
    const indentPrefix = '  '.repeat(indentLevel);
    if (block.type !== 'numbered') {
      numberedCounters = new Map();
    }
    const rawBlockText = block.content.trim();
    const shouldStyle =
      block.type !== 'code' &&
      block.type !== 'heading1' &&
      block.type !== 'heading2' &&
      block.type !== 'heading3';
    const text =
      shouldStyle && styleProfile && (editorMode === 'prose' || block.type === 'paragraph')
        ? applyStyleProfileToJapaneseText(rawBlockText, styleProfile)
        : shouldStyle && toneLevel && (editorMode === 'prose' || block.type === 'paragraph')
          ? applyToneToJapaneseText(rawBlockText, toneLevel)
          : rawBlockText;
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
        renderedItems.push({ isList: true, text: `${indentPrefix}${nextNum}. ${text}` });
        break;
      }
      case 'quote':
        renderedItems.push({
          isList: false,
          text: text
            .split('\n')
            .map((l) => `> ${l}`)
            .join('\n'),
        });
        break;
      case 'callout':
        renderedItems.push({
          isList: false,
          text: `> [!NOTE]\n${text
            .split('\n')
            .map((l) => `> ${l}`)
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

  const parts = [`# ${documentTitle || '無題ドキュメント'}`];
  if (includeToc && tocMarkdown) {
    parts.push(tocMarkdown);
  }
  if (bodyMarkdown) {
    parts.push(bodyMarkdown);
  }

  const cleanMarkdown = parts
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return {
    markdown: cleanMarkdown,
    tocMarkdown,
    mode: 'demo',
  };
}

export function demoMemoToProse(req: MemoToProseRequest): MemoToProseResponse {
  const { blocks, toneLevel, styleProfile } = req;
  const writingStyle = normalizeWritingStyle(req.writingStyle);
  const effectiveTone: ToneLevel =
    toneLevel ?? (writingStyle === 'report' ? 'plain' : 'polite');
  const applyStyle = (t: string) =>
    styleProfile
      ? applyStyleProfileToJapaneseText(t, styleProfile)
      : applyToneToJapaneseText(t, effectiveTone);
  const nonEmpty = blocks.filter(
    (b) => b.content.trim().length > 0 || b.type === 'divider'
  );
  if (nonEmpty.length === 0) {
    return {
      blocks: [],
      summaryOfChanges: '変換対象のメモブロックがありませんでした。',
      mode: 'demo',
    };
  }

  const result: RestructuredBlockInput[] = [];
  let pendingListTexts: string[] = [];

  const flushListBuffer = () => {
    if (pendingListTexts.length === 0) return;
    const sentences = pendingListTexts.map((raw) => {
      const clean = raw
        .replace(/^([^：:]{2,18})[：:]\s*/, '$1については、')
        .replace(/[。．.]+$/, '')
        .trim();
      const base = /([るうくすつぬふむゆた]$)/.test(clean)
        ? `${clean}。`
        : `${clean}です。`;
      return applyStyle(base);
    });
    const joiner =
      styleProfile?.punctuation === 'comma_period_full' ? 'また，' : 'また、';
    result.push({
      type: 'paragraph',
      content: sentences.join(joiner),
      indent: 0,
    });
    pendingListTexts = [];
  };

  for (const block of nonEmpty) {
    if (
      block.type === 'bullet' ||
      block.type === 'numbered' ||
      block.type === 'todo'
    ) {
      const cleaned = cleanJapaneseRoughText(
        block.content,
        writingStyle,
        block.type,
        'prose'
      );
      pendingListTexts.push(cleaned.text);
      continue;
    }

    flushListBuffer();
    if (
      block.type === 'heading1' ||
      block.type === 'heading2' ||
      block.type === 'heading3' ||
      block.type === 'code' ||
      block.type === 'table' ||
      block.type === 'divider' ||
      block.type === 'quote' ||
      block.type === 'callout'
    ) {
      result.push({
        type: block.type,
        content: block.content,
        indent: 0,
        checked: block.checked,
      });
    } else {
      const cleaned = cleanJapaneseRoughText(
        block.content,
        writingStyle,
        'paragraph',
        'prose'
      );
      result.push({
        type: 'paragraph',
        content: applyStyle(cleaned.text),
        indent: 0,
      });
    }
  }
  flushListBuffer();

  return {
    blocks: result,
    summaryOfChanges: `箇条書きメモを読みやすい${STYLE_LABELS[writingStyle]}（${TONE_LABELS[effectiveTone]}）の段落構成へ変換しました。`,
    mode: 'demo',
  };
}

export function demoRestructureDocument(
  req: RestructureDocumentRequest
): RestructureDocumentResponse {
  const { documentTitle, blocks, editorMode, toneLevel, toneOnly, styleProfile } = req;
  const writingStyle = normalizeWritingStyle(req.writingStyle);
  const nonEmpty = blocks.filter(
    (b) => b.content.trim().length > 0 || b.type === 'divider'
  );

  if (nonEmpty.length === 0) {
    return {
      blocks: [],
      summaryOfChanges: '見直し対象のブロックがありませんでした。',
      mode: 'demo',
    };
  }

  if (toneOnly && (styleProfile || toneLevel)) {
    const toneBlocks: RestructuredBlockInput[] = nonEmpty.map((block) => {
      if (
        block.type === 'heading1' ||
        block.type === 'heading2' ||
        block.type === 'heading3' ||
        block.type === 'code' ||
        block.type === 'table' ||
        block.type === 'divider'
      ) {
        return {
          type: block.type,
          content: block.content,
          indent: block.indent ?? 0,
          checked: block.checked,
        };
      }
      return {
        type: block.type,
        content: styleProfile
          ? applyStyleProfileToJapaneseText(block.content, styleProfile)
          : applyToneToJapaneseText(block.content, toneLevel!),
        indent:
          block.type === 'bullet' ||
          block.type === 'numbered' ||
          block.type === 'todo'
            ? Math.max(0, Math.min(4, block.indent ?? 0))
            : 0,
        checked: block.checked,
      };
    });
    const label = styleProfile
      ? `${
          styleProfile.endingStyle === 'da_dearu'
            ? 'だ・である調'
            : styleProfile.endingStyle === 'desu_masu'
            ? 'です・ます調'
            : styleProfile.endingStyle === 'taigen'
            ? '体言止め中心'
            : `フォーマル度 ${styleProfile.formality}/5`
        }・${
          styleProfile.punctuation === 'comma_period_full'
            ? '「，．」表記'
            : styleProfile.punctuation === 'ten_maru'
            ? '「、。」表記'
            : '句読点指定なし'
        }`
      : TONE_LABELS[toneLevel!];
    return {
      blocks: toneBlocks,
      summaryOfChanges: `文章の書体・文体を「${label}」へ統一しました。`,
      mode: 'demo',
    };
  }

  type InternalRestructureBlock = RestructuredBlockInput & { _isNew?: boolean };
  const restructured: InternalRestructureBlock[] = [];
  let editedCount = 0;
  let headingCount = 0;
  let protectedCount = 0;

  for (const block of nonEmpty) {
    if (
      block.type === 'heading1' ||
      block.type === 'heading2' ||
      block.type === 'heading3'
    ) {
      headingCount += 1;
    }

    if (block.aiLocked) {
      protectedCount += 1;
      restructured.push({
        type: block.type,
        content: block.content,
        indent: block.indent ?? 0,
        checked: block.checked,
        aiLocked: true,
      });
      continue;
    }

    if (block.manuallyEdited) {
      protectedCount += 1;
      restructured.push({
        type: block.type,
        content: block.content,
        indent: block.indent ?? 0,
        checked: block.checked,
        manuallyEdited: true,
      });
      continue;
    }

    const syncRes = demoSyncBlock({
      documentTitle,
      writingStyle,
      editorMode,
      toneLevel,
      styleProfile,
      targetBlock: block,
      contextBlocks: nonEmpty,
      model: req.model,
    });
    if (syncRes.changed) {
      editedCount += 1;
    }
    const primaryType = syncRes.suggestedType;
    if (
      (primaryType === 'heading1' ||
        primaryType === 'heading2' ||
        primaryType === 'heading3') &&
      block.type !== 'heading1' &&
      block.type !== 'heading2' &&
      block.type !== 'heading3'
    ) {
      headingCount += 1;
    }
    restructured.push({
      type: primaryType,
      content: syncRes.refinedText,
      indent:
        primaryType === 'bullet' ||
        primaryType === 'numbered' ||
        primaryType === 'todo'
          ? Math.max(0, Math.min(4, block.indent ?? 0))
          : 0,
      checked: block.checked,
      _isNew: Boolean(block.isNewUnstructured),
    });
    if (syncRes.extraBlocks?.length) {
      for (const eb of syncRes.extraBlocks) {
        if (
          eb.type === 'heading1' ||
          eb.type === 'heading2' ||
          eb.type === 'heading3'
        ) {
          headingCount += 1;
        }
        restructured.push({
          type: eb.type,
          content: eb.content,
          indent: eb.indent ?? 0,
          _isNew: Boolean(block.isNewUnstructured),
        });
      }
    }
  }

  // Apply hierarchical indents for child details/examples/reasons following parent list items
  let indentedCount = 0;
  for (let i = 1; i < restructured.length; i++) {
    const prev = restructured[i - 1];
    const curr = restructured[i];
    if (curr.aiLocked || curr.manuallyEdited) continue;
    if (
      (curr.type === 'bullet' || curr.type === 'numbered' || curr.type === 'todo') &&
      (curr.indent ?? 0) === 0 &&
      (prev.type === 'bullet' || prev.type === 'numbered' || prev.type === 'todo') &&
      /^(?:詳細|補足|理由|背景|根拠|具体例|例|注意点|対策|メリット|デメリット|→)[：:\s]/.test(
        curr.content.trim()
      )
    ) {
      restructured[i] = { ...curr, indent: Math.min(2, (prev.indent ?? 0) + 1) };
      indentedCount += 1;
    }
  }

  // Convert contiguous key-value comparison bullets (e.g. `項目：A / B` or `案A：特徴`) into a Markdown table
  let tablesCreated = 0;
  const tableConverted: InternalRestructureBlock[] = [];
  let idx = 0;
  while (idx < restructured.length) {
    const curr = restructured[idx];
    if (
      curr.type === 'bullet' &&
      (curr.indent ?? 0) === 0 &&
      !curr.aiLocked &&
      !curr.manuallyEdited
    ) {
      const run: InternalRestructureBlock[] = [];
      let j = idx;
      while (
        j < restructured.length &&
        restructured[j].type === 'bullet' &&
        (restructured[j].indent ?? 0) === 0 &&
        !restructured[j].aiLocked &&
        !restructured[j].manuallyEdited
      ) {
        run.push(restructured[j]);
        j += 1;
      }

      const kvPairs = run
        .map((r) => {
          const m = r.content.match(/^([^：:]{2,22})[：:]\s*(.+)$/);
          if (!m) return null;
          const cols = m[2].split(/\s*[／/｜|]\s*/).filter(Boolean);
          return { key: m[1].trim(), rest: m[2].trim(), cols };
        })
        .filter((x): x is { key: string; rest: string; cols: string[] } => x !== null);

      const isComparisonRun =
        run.length >= 2 &&
        kvPairs.length === run.length &&
        (kvPairs.every((p) => p.cols.length >= 2) ||
          (run.length >= 3 &&
            kvPairs.some((p) => /^(?:比較|案|手法|項目|メリット|デメリット|課題|対策)/.test(p.key))));

      if (isComparisonRun) {
        const hasMultiCol = kvPairs.every((p) => p.cols.length >= 2);
        const headers = hasMultiCol
          ? ['項目', '内容・特徴', '補足・比較']
          : ['項目', '内容'];
        const rows = kvPairs.map((p) =>
          hasMultiCol ? [p.key, p.cols[0], p.cols.slice(1).join(' / ')] : [p.key, p.rest]
        );
        tableConverted.push({
          type: 'table',
          content: formatMarkdownTable(headers, rows),
          indent: 0,
          _isNew: run.some((r) => Boolean(r._isNew)),
        });
        tablesCreated += 1;
        idx = j;
        continue;
      }
    }
    tableConverted.push(curr);
    idx += 1;
  }
  restructured.splice(0, restructured.length, ...tableConverted);

  // Insert logical H2 section headings when document has >= 3 blocks and fewer than 2 headings
  let addedHeadings = 0;
  if (headingCount < 2 && restructured.length >= 3) {
    const firstNonHeadingIdx = restructured.findIndex(
      (b) =>
        b.type !== 'heading1' && b.type !== 'heading2' && b.type !== 'heading3'
    );
    if (firstNonHeadingIdx === 0) {
      restructured.unshift({
        type: 'heading2',
        content: '1. 概要・背景',
        indent: 0,
      });
      addedHeadings += 1;
    }
    const midIdx = Math.floor(restructured.length / 2);
    if (
      midIdx > 1 &&
      restructured[midIdx].type !== 'heading1' &&
      restructured[midIdx].type !== 'heading2' &&
      restructured[midIdx].type !== 'heading3'
    ) {
      restructured.splice(midIdx, 0, {
        type: 'heading2',
        content: '2. 詳細とポイント',
        indent: 0,
      });
      addedHeadings += 1;
    }
  } else if (headingCount >= 1) {
    // Also structure newly added post-TOC blocks that lack their own heading
    let lastHeadingIdx = -1;
    for (let i = restructured.length - 1; i >= 0; i--) {
      if (
        restructured[i].type === 'heading1' ||
        restructured[i].type === 'heading2' ||
        restructured[i].type === 'heading3'
      ) {
        lastHeadingIdx = i;
        break;
      }
    }
    if (lastHeadingIdx !== -1 && lastHeadingIdx < restructured.length - 1) {
      const firstNewAfterHeadingIdx = restructured.findIndex(
        (b, i) =>
          i > lastHeadingIdx &&
          Boolean(b._isNew) &&
          b.type !== 'heading1' &&
          b.type !== 'heading2' &&
          b.type !== 'heading3'
      );
      if (
        firstNewAfterHeadingIdx !== -1 &&
        firstNewAfterHeadingIdx > lastHeadingIdx + 1
      ) {
        const firstNew = restructured[firstNewAfterHeadingIdx];
        const topicMatch = firstNew.content
          .trim()
          .match(/^([^：:。．.\n]{2,18})[：:]\s*.+$/);
        const headingTitle = topicMatch
          ? `${topicMatch[1].trim()}に関する追記`
          : '追記・追加メモの整理';
        restructured.splice(firstNewAfterHeadingIdx, 0, {
          type: 'heading2',
          content: headingTitle,
          indent: 0,
        });
        addedHeadings += 1;
      }
    }
  }

  const finalBlocks: RestructuredBlockInput[] = restructured.map(
    ({ _isNew, ...clean }) => clean
  );

  const changes: string[] = [];
  if (editedCount > 0) changes.push(`${editedCount}個のブロックの表現・形式を整形`);
  if (indentedCount > 0) changes.push(`${indentedCount}項目をインデントで階層化`);
  if (tablesCreated > 0) changes.push(`${tablesCreated}件の比較・一覧を表(Table)へ整理`);
  if (addedHeadings > 0) changes.push(`${addedHeadings}個の見出しを追加して構造化`);
  if (protectedCount > 0) changes.push(`手動編集 ${protectedCount}件を保持`);

  return {
    blocks: finalBlocks,
    summaryOfChanges:
      changes.length > 0
        ? `${changes.join('し、')}しました。`
        : '全体の文章表現と階層構造を見直し、最新の状態へ整理しました。',
    mode: 'demo',
  };
}

/**
 * Generates a brainstorm starter outline or mid-writing breakthrough consultation
 * ("考えるきっかけ" + guiding questions + starter bullets) from a topic and/or existing blocks.
 */
export function demoBrainstormOutline(
  req: BrainstormOutlineRequest
): BrainstormOutlineResponse {
  const writingStyle = normalizeWritingStyle(req.writingStyle);
  const brainstormMode = req.brainstormMode ?? 'starter';
  const topic = req.topic.trim() || req.documentTitle.trim() || '新規研究テーマ';
  const goalHint = req.goal?.trim() ? `（目的・読者: ${req.goal.trim()}）` : '';
  const existingBlocks = (req.blocks ?? []).filter(
    (b) => b.content.trim().length > 0 && b.type !== 'divider'
  );

  if (brainstormMode === 'unstuck') {
    const existingHeadings = existingBlocks
      .filter(
        (b) => b.type === 'heading1' || b.type === 'heading2' || b.type === 'heading3'
      )
      .map((h) => h.content.trim());
    const lastHeading =
      existingHeadings[existingHeadings.length - 1] ||
      req.documentTitle.trim() ||
      '現在のパート';

    const unstuckAngles = [
      '「なぜそう言えるのか？」根拠・データ・具体例を1つ足す',
      '逆の立場や想定される反論・制約から論点を切り出す',
      '「つまり読者にとって何が嬉しいか」比較対象やBefore/Afterを置く',
      `現在の記述（${existingBlocks.length}ブロック）と結論をつなぐ橋渡しを1行書く`,
    ];

    const unstuckSections: BrainstormSection[] = [
      {
        level: 2,
        title: `突破案1：「${topic}」を掘り下げる追加論点`,
        guidingQuestions: [
          `「${lastHeading}」を書いた今、次に説明しないと読者が疑問に思う点は何か？`,
          '主張を1段具体化するとしたら、どの条件・数値・事例を出せるか？',
        ],
        starterBullets: [
          `補足視点：${topic} に関して見落とされがちな前提・条件`,
          '比較軸：従来アプローチとの違い（コスト・精度・手間の観点）',
        ],
      },
      {
        level: 2,
        title: '突破案2：反論・制約への先回り回答',
        guidingQuestions: [
          'ゼミ発表や査読で「ここはどうなの？」と突っ込まれそうな箇所はどこか？',
        ],
        starterBullets: [
          '想定される懸念・例外ケース：〜の場合は適用範囲外となる点',
          '現実的な緩和策・今後の検証課題としての整理',
        ],
      },
      {
        level: 2,
        title: '突破案3：結論・次のステップへの着地',
        guidingQuestions: [
          'ここまで書いた内容を一言でまとめると、読者や自分は何を次にすべきか？',
        ],
        starterBullets: [
          '小まとめ：ここまでの記述から言える暫定的な結論',
          '次の作業メモ：不足している根拠・確認事項のTODO',
        ],
      },
    ];

    return {
      topic,
      brainstormMode: 'unstuck',
      themeSummary: `現在の記述（${existingBlocks.length}ブロック${
        existingHeadings.length > 0 ? `・見出し${existingHeadings.length}件` : ''
      }）と相談内容「${topic}」${goalHint}を踏まえた、行き詰まり打破・案出し提案です。気になる角度やブロックを本文へ追加して思考を動かしてみてください。`,
      brainstormAngles: unstuckAngles,
      sections: unstuckSections,
      mode: 'demo',
    };
  }

  let sections: BrainstormSection[];
  let brainstormAngles: string[];

  if (writingStyle === 'report') {
    brainstormAngles = [
      'なぜ今この課題が重要か（社会的・学術的背景）',
      '既存研究・先行手法で未解決のギャップは何か',
      '自分の提案・分析アプローチの独自性と検証基準',
      '反証・限界点から先回りして考察を厚くする',
    ];
    sections = [
      {
        level: 2,
        title: `1. 研究背景と問題意識（${topic}）`,
        guidingQuestions: [
          'このテーマが解決しようとしている本質的な困りごとは何か？',
          '従来手法や既存レポートでは何が足りていないか？',
        ],
        starterBullets: [
          `背景：${topic} が注目されている理由・対象領域`,
          '課題：現状の手法におけるボトルネック・制約',
        ],
      },
      {
        level: 2,
        title: '2. 目的とリサーチクエスチョン',
        guidingQuestions: [
          'このレポート／論文で「何を明らかにすればゴール」と言えるか？',
        ],
        starterBullets: [
          '目的：本稿で検証・解明する中心的な問い（RQ）',
          'スコープ：今回扱う範囲と対象外とする前提条件',
        ],
      },
      {
        level: 2,
        title: '3. 提案手法・調査アプローチ',
        guidingQuestions: [
          'どのようなデータ・実験・比較条件を用いれば再現性のある検証になるか？',
        ],
        starterBullets: [
          '対象・条件：使用データセット、実験環境、比較ベースライン',
          '評価指標：定量的・定性的に何をもって有効と判断するか',
        ],
      },
      {
        level: 2,
        title: '4. 期待される結果と考察の切り口',
        guidingQuestions: [
          '仮説通りの結果が出た場合／出なかった場合、それぞれ何が言えるか？',
          '制約や今後の課題として何を残しておくべきか？',
        ],
        starterBullets: [
          '考察のポイント：結果から導かれるメカニズム・意義',
          '限界と今後の展開：追加検証すべき条件や発展テーマ',
        ],
      },
    ];
  } else if (writingStyle === 'research_memo') {
    brainstormAngles = [
      '最初に浮かんだ素朴な疑問・違和感を言語化する',
      '仮説と検証アイデアを小さく分けて書き出す',
      'まだ分かっていない点（調べることリスト）を切り出す',
      '指導教員・ゼミ発表で聞かれそうな突っ込みを想定する',
    ];
    sections = [
      {
        level: 2,
        title: `思考の起点：${topic} について気になっていること`,
        guidingQuestions: [
          'このテーマに惹かれたきっかけや、最初に見つけた現象・違和感は何か？',
        ],
        starterBullets: [
          `着眼点：${topic} に関して面白い・不思議だと感じた点`,
          '関連キーワード：調べておくべき概念・用語・論文キーワード',
        ],
      },
      {
        level: 2,
        title: '仮説メモ・検証したいこと',
        guidingQuestions: [
          'もし自分の考えが正しいなら、どんな現象や数値が観測されるはずか？',
        ],
        starterBullets: [
          '仮説A：〜という条件なら〜になるのではないか',
          '小さく試す方法：最初に1〜2日で確認できる簡易検証',
        ],
      },
      {
        level: 2,
        title: '未解決の疑問・次に調べること',
        guidingQuestions: [
          '先行研究や文献でまだ確認できていない事実は何か？',
        ],
        starterBullets: [
          '調べること：関連論文・統計データ・実装例の確認',
          '相談したい点：ゼミや研究室ミーティングで意見を聞きたい論点',
        ],
      },
    ];
  } else if (writingStyle === 'tech') {
    brainstormAngles = [
      '対象システム・前提要件と非機能制約（性能・コスト）',
      'モジュール分割とデータフローの明確化',
      'エッジケース・エラーハンドリング・検証手順',
    ];
    sections = [
      {
        level: 2,
        title: `1. 概要・設計目標（${topic}）`,
        guidingQuestions: [
          '何を実現する仕組みで、何をゴール（完了条件）とするか？',
        ],
        starterBullets: [
          `概要：${topic} の役割と利用シナリオ`,
          '前提条件・制約：使用言語・ライブラリ・環境要件',
        ],
      },
      {
        level: 2,
        title: '2. アーキテクチャと処理フロー',
        guidingQuestions: [
          '入力から出力までのデータ変換と主要コンポーネントの責務は何か？',
        ],
        starterBullets: [
          '主要コンポーネント：責務分担とインターフェース',
          'エラー時・境界条件の挙動',
        ],
      },
      {
        level: 2,
        title: '3. 検証計画と運用上の注意点',
        guidingQuestions: [
          '単体・結合テストでどこまで保証し、再現コマンドは何か？',
        ],
        starterBullets: [
          'テスト観点：正常系・異常系・パフォーマンス確認',
          '既知の制約・今後の改善候補',
        ],
      },
    ];
  } else {
    brainstormAngles = [
      '読み手が最初に知りたい結論・価値は何か',
      '事実や具体例で裏付けられるポイントはどれか',
      '読後に取ってほしい行動・まとめは何か',
    ];
    sections = [
      {
        level: 2,
        title: `1. テーマの背景と要点（${topic}）`,
        guidingQuestions: [
          'なぜこの話を今伝える必要があるのか？一言で言うと結論は何か？',
        ],
        starterBullets: [
          `結論・要点：${topic} で最も伝えたいメッセージ`,
          '背景：共有するに至った経緯・課題',
        ],
      },
      {
        level: 2,
        title: '2. 具体的な内容・根拠と事例',
        guidingQuestions: [
          '納得感を高める具体的なエピソード・数値・比較はあるか？',
        ],
        starterBullets: [
          'ポイント1：理由や裏付けとなる事実',
          '具体例：イメージしやすい事例・ケース',
        ],
      },
      {
        level: 2,
        title: '3. まとめと次のステップ',
        guidingQuestions: [
          '読んだあとに誰が何をすればよいか？',
        ],
        starterBullets: [
          'まとめ：全体の振り返り',
          '次のアクション：直近で取り組むこと',
        ],
      },
    ];
  }

  return {
    topic,
    brainstormMode: 'starter',
    themeSummary: `「${topic}」${goalHint}を${STYLE_LABELS[writingStyle]}として書き始めるためのブレインストーム構成案です。各セクションの問いかけを手がかりに、思いついた箇条書きから埋めてみてください。`,
    brainstormAngles,
    sections,
    mode: 'demo',
  };
}

export function demoAdviseDocument(
  req: AdviseDocumentRequest
): AdviseDocumentResponse {
  const writingStyle = normalizeWritingStyle(req.writingStyle);
  const nonEmpty = req.blocks.filter(
    (b) => b.content.trim().length > 0 && b.type !== 'divider'
  );
  const concern = req.concern?.trim() ?? '';
  const refCount = (req.referenceContexts ?? []).length;
  const goalLabel = req.goal?.customText?.trim()
    ? req.goal.customText.trim()
    : req.goal?.preset && req.goal.preset !== 'auto'
      ? req.goal.preset
      : STYLE_LABELS[writingStyle];

  const items: AdviceActionItem[] = [
    {
      id: 'demo-adv-1',
      category: 'direction',
      title: concern
        ? `悩み「${concern.slice(0, 24)}${concern.length > 24 ? '…' : ''}」の整理軸`
        : 'いま優先して決めるべき方向性',
      advice:
        'いま書かれている論点を「読者・自分にとって一番残したい1つの核」と「補助的な詳細」に二分すると、迷いが減り次のブロックを書き進めやすくなります。',
      rationale: `現在の記述（${nonEmpty.length}ブロック）とゴール（${goalLabel}）を照合すると、論点同士の優先順位を言語化することで文章の推進力が高まります。`,
      suggestedMemoMarkdown:
        '- 核心メモ：このテーマで最も伝えたい・確かめたい1点は何か？',
    },
    {
      id: 'demo-adv-2',
      category: 'reasoning',
      title: '論理の飛びや暗黙の前提を1つだけ言語化する',
      advice:
        '「なぜそう言えるのか？」「別の解釈はないか？」を1行だけ自問して補うと、自分用メモであっても後から見返したときの納得感が大きく変わります。',
      rationale:
        'メモ段階では頭の中の前提が省略されやすいため、判断の根拠や違和感を短い問い・仮説として残すのが効果的です。',
      suggestedMemoMarkdown:
        '- 前提チェック：この主張が成り立つ条件・例外ケースは何か',
    },
    {
      id: 'demo-adv-3',
      category: req.useGoogleSearch !== false ? 'research' : 'perspective',
      title:
        req.useGoogleSearch !== false
          ? '比較視点・外部知見を取り入れるポイント'
          : '反対・第三者視点からの見直し',
      advice:
        req.useGoogleSearch !== false
          ? 'Gemini APIキーを設定すると、Google検索と深い推論（Thinking）を組み合わせて最新事例や研究動向を調べながら具体的な判断材料を提示できます。'
          : '「初めてこのメモを読む人や異なる立場の人」が最初に疑問を持ちそうな点から逆算して1ブロック補うと視野が広がります。',
      rationale:
        refCount > 0
          ? `添付された参照資料 ${refCount}件とのつながりも意識しつつ、外部の比較軸を1つ持つことで判断精度が上がります。`
          : '単一の視点だけで煮詰まったときは、比較対象や対立仮説を並べることで突破口が見つかります。',
    },
    {
      id: 'demo-adv-4',
      category: 'next_step',
      title: '次の一手（10分でできるアクション）',
      advice:
        '完璧な文章を目指さず、いま気になっている疑問や比較したい選択肢を2〜3個の箇条書きメモとして音声またはテキストで吐き出してみましょう。',
      rationale:
        'AIが前後の文脈を踏まえて後から構造化・整形できるため、まずは思考の種を外に出すことが最短ルートです。',
    },
  ];

  return {
    concern: concern || '現在のメモ内容に対する総合診断・次の方向性',
    empathyAndDiagnosis: `「${req.documentTitle || '無題ドキュメント'}」（${nonEmpty.length}ブロック${
      refCount > 0 ? `・参照資料${refCount}件` : ''
    }）を読み取りました。${
      concern
        ? `「${concern}」という迷いに対して、`
        : '全体の構成とゴールを踏まえ、'
    }思考を深めて次の一歩を決めるための視点を整理しました（現在デモAIモードのため、Gemini APIキーを設定すると推論プロセス＋Google検索を統合した助言が有効になります）。`,
    reasoningSummary:
      '【デモ推論プロセス】1) 現在のブロック数・見出し・ゴールの照合 → 2) 思考が止まりやすい箇所の特定 → 3) 優先順位付け・前提確認・次のアクションの3段階で助言を構成しました。',
    usedSearch: false,
    items,
    followUpQuestions: [
      'この中で一番しっくり来た切り口はどれですか？',
      'いま一番避けたいリスクや、譲れない前提条件はありますか？',
      '次に誰に読ませる（または何に使う）予定ですか？',
    ],
    sources: [],
    mode: 'demo',
    model: 'demo',
  };
}

export function demoExtractPdfContext(
  req: ExtractPdfContextRequest
): ExtractPdfContextResponse {
  return {
    summary: `「${req.fileName}」をローカルモードで読み込みました（複雑なPDFはGemini APIキー設定で高精度に構造化抽出できます）。`,
    extractedMarkdown: '',
    mode: 'demo',
  };
}

export function demoTranscribeAudio(
  _req: TranscribeAudioRequest
): TranscribeAudioResponse {
  return {
    text: '（デモAIモードでは録音音声のクラウド文字起こしを行いません。設定画面でGemini APIキーを入力するか、「リアルタイム認識（ブラウザ音声入力）」をご利用ください。）',
    mode: 'demo',
    usedModel: 'demo',
  };
}
