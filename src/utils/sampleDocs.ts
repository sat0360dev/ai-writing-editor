import type { DocumentData } from '../types/editor';
import { DEFAULT_DOCUMENT_GOAL } from './goalProfile';
import { getDefaultStyleProfile } from './styleProfile';

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createInitialDocuments(): DocumentData[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'doc-sample-1',
      title: 'ゼミ研究テーマ検討：LLMによる思考整理支援の有効性',
      icon: '✍️',
      updatedAt: now,
      writingStyle: 'research_memo',
      editorMode: 'memo',
      toneLevel: 'plain',
      styleProfile: getDefaultStyleProfile('research_memo'),
      goal: { ...DEFAULT_DOCUMENT_GOAL },
      referenceContexts: [],
      adviceHistory: [],
      brainstormOutline: null,
      proseBlocks: [],
      blocks: [
        {
          id: 'blk-1',
          type: 'heading2',
          content: '研究背景と問題意識',
          rawText: '【研究背景と問題意識】',
          editReason: '【見出し】形式のラベルを Markdown の H2 見出しブロックへ構造化しました。',
          status: 'synced',
          revision: 1,
          lastSyncedRevision: 1,
        },
        {
          id: 'blk-2',
          type: 'bullet',
          indent: 0,
          content:
            'レポートや研究構想の初期段階ではアイデア出しと文章構成・表記統一を同時に行うため思考が停止しやすい',
          rawText:
            '・なんかレポート書き始める時ってアイデア出しと構成整理を同時にやろうとして手が止まる感じがある',
          editReason:
            '口語表現を整理し、研究メモ向けの簡潔な箇条書きへ整形しました。',
          status: 'synced',
          revision: 1,
          lastSyncedRevision: 1,
        },
        {
          id: 'blk-3',
          type: 'heading2',
          content: '検証したい仮説と構成案',
          status: 'synced',
          revision: 1,
          lastSyncedRevision: 1,
        },
        {
          id: 'blk-4',
          type: 'bullet',
          indent: 0,
          content:
            '構造化メモ単位でAIが不足論点・先行事例を補完し、後から学術レポート文体（だ・である調／，．）へ一括変換する仕組みを設計',
          rawText: '・メモ書きの段階からAIが足りない要素を指摘して最後にレポート文体に直せたら良さそう',
          editReason:
            '先頭の「・」をMarkdown箇条書きに変換し、研究仮説として明確な表現へ整えました。',
          status: 'synced',
          revision: 1,
          lastSyncedRevision: 1,
        },
        {
          id: 'blk-5',
          type: 'bullet',
          indent: 1,
          content:
            '右パネルで編集理由・不足要素スコア・具体例・ブレスト構成を確認し、文章モードで「，．」「だ・である調」を調整',
          status: 'editing',
          revision: 1,
          lastSyncedRevision: 0,
        },
      ],
      analysis: {
        summary:
          '研究テーマの背景と仮説が構造化メモとして整理されています。レポート提出に向けて定量評価指標と想定制約・まとめの補完が効果的です。',
        completenessScore: 64,
        categoryScores: [
          { category: 'context', label: '前提・背景', score: 80 },
          { category: 'structure', label: '構成・見出し', score: 78 },
          { category: 'evidence', label: '根拠・数値', score: 35 },
          { category: 'example', label: '具体例', score: 45 },
          { category: 'counterargument', label: 'リスク・対策', score: 42 },
          { category: 'conclusion', label: 'まとめ・結論', score: 40 },
        ],
        missingElements: [
          {
            id: 'init-missing-1',
            category: 'evidence',
            title: '評価指標・実験条件の定量基準がありません',
            description:
              '初稿作成時間の短縮率や構成の網羅度評価など、検証時に計測する指標を1項目定義すると研究計画の説得力が高まります。',
            suggestedInsertMarkdown:
              '- 評価指標：アイデア出し〜レポート初稿完成までの所要時間と構成充足スコアの変化を比較',
            targetBlockId: 'blk-4',
          },
          {
            id: 'init-missing-2',
            category: 'counterargument',
            title: 'AI補助による意図しない文体改変への制約対策',
            description:
              '先行研究の引用や専門用語がAI整形で変わってしまう懸念に対し、履歴保持や書体コントロールの必要性に触れると妥当性が上がります。',
            suggestedInsertMarkdown:
              '- 制約と対策：専門用語保持・変更前スナップショットの保持とワンクリック復元に対応',
            targetBlockId: 'blk-4',
          },
        ],
        suggestedToc: [
          {
            level: 2,
            title: '研究背景と問題意識',
            reason: '既存執筆フローのボトルネックを提示',
            insertBeforeBlockId: 'blk-1',
          },
          {
            level: 2,
            title: '検証したい仮説と構成案',
            reason: 'メモ整理と文体変換を分離する提案手法',
            insertBeforeBlockId: 'blk-3',
          },
          {
            level: 2,
            title: '実験手順・評価方法',
            reason: '比較対象と定量評価指標の明示',
          },
          {
            level: 2,
            title: 'まとめと今後の課題',
            reason: 'ゼミ相談事項と次期検証ステップ',
          },
        ],
        mode: 'demo',
        analyzedAt: now,
      },
      examples: [
        {
          id: 'init-ex-1',
          title: '事例: 研究メモからゼミ発表用・提出レポートへの変換フロー',
          summary:
            '思いついた実験アイデアを箇条書きメモとして残し、右パネルで構成の抜け漏れを確認後、上部の「文章」モードで常体・全角カンマピリオドへ統一する流れです。',
          markdownSnippet:
            '> [!NOTE] 活用手順：研究ノート作成〜レポート化\n> - 構成目次タブの「ブレスト構成」で問いと章立てを生成\n> - 研究メモモードで仮説・実験メモを箇条書き入力\n> - 「文章」モードで「だ・である調」「，．」を選択して体裁統一',
          sourceTitle: '大学研究ライティングワークフロー事例',
          targetBlockId: 'blk-4',
        },
      ],
      editLogs: [
        {
          id: 'log-init-1',
          blockId: 'blk-2',
          timestamp: now,
          beforeText:
            '・なんか普通のエディタだと、アイデア出しと清書を同時にやろうとして手が止まるみたいな感じがある',
          afterText:
            '従来のエディタではアイデア出しと清書・構成整理を同時に行う必要があり、思考が止まりやすい',
          beforeType: 'paragraph',
          afterType: 'bullet',
          editReason:
            '口語表現を整理し、簡潔な箇条書きメモへ整形しました。',
          mode: 'demo',
        },
        {
          id: 'log-init-2',
          blockId: 'blk-4',
          timestamp: now,
          beforeText: '・書き終わったブロックから順番にAIが読んで自動で整えてくれる感じ',
          afterText:
            '確定済みの構造化箇条書きメモから順にAIが非同期で読み取り、自動整形・構造化を実行',
          beforeType: 'paragraph',
          afterType: 'bullet',
          editReason:
            '先頭の「・」をMarkdown箇条書きに変換し、要点が明確な表現へ整えました。',
          mode: 'demo',
        },
      ],
    },
  ];
}

export function createBlankDocument(index: number): DocumentData {
  return {
    id: createId('doc'),
    title: `無題のドキュメント ${index}`,
    icon: '📝',
    updatedAt: new Date().toISOString(),
    writingStyle: 'research_memo',
    editorMode: 'memo',
    toneLevel: 'plain',
    styleProfile: getDefaultStyleProfile('research_memo'),
    goal: { ...DEFAULT_DOCUMENT_GOAL },
    referenceContexts: [],
    adviceHistory: [],
    brainstormOutline: null,
    proseBlocks: [],
    blocks: [
      {
        id: createId('blk'),
        type: 'bullet',
        indent: 0,
        content: '',
        status: 'editing',
        revision: 0,
        lastSyncedRevision: 0,
      },
    ],
    analysis: null,
    examples: [],
    editLogs: [],
  };
}
