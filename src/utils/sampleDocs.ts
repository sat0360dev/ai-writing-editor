import type { DocumentData } from '../types/editor';
import { DEFAULT_DOCUMENT_GOAL } from './goalProfile';
import { getDefaultStyleProfile } from './styleProfile';

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function createWelcomeDemoDocument(
  now = new Date().toISOString()
): DocumentData {
  return {
    id: 'doc-welcome-demo',
    title: 'はじめてのガイド（インタラクティブ・デモ）',
    icon: '👋',
    updatedAt: now,
    writingStyle: 'general',
    editorMode: 'memo',
    toneLevel: 'polite',
    styleProfile: getDefaultStyleProfile('general'),
    goal: {
      preset: 'personal_memo',
      customText: 'エディタの操作感とAI支援機能を触りながら把握する',
    },
    referenceContexts: [
      {
        id: 'ref-demo-guide',
        name: 'クイックリファレンス_ショートカットと設定.md',
        fileType: 'md',
        role: 'reference',
        summary: 'キーボード操作・スラッシュコマンド・Gemini API設定・Obsidian連携の早見表',
        content: [
          '# クイックリファレンス',
          '',
          '## よく使う操作',
          '- `/`（先頭入力）: ブロック種別変更やAIコマンドメニューを開く',
          '- `Enter` / `Tab` / `Shift+Tab`: 新規ブロック作成・箇条書きの字下げ／字上げ',
          '- `Ctrl/Cmd + Z`: ドキュメント単位の元に戻す（AI変更も1クリック復元可）',
          '',
          '## Gemini API 連携（任意）',
          '- 画面右上の歯車アイコン（設定）から Gemini API キーを設定可能',
          '- キーはブラウザの localStorage にのみ保存され、外部サーバーへは送信されません',
          '- Gemini 4 Hydrogen / Neon / Carbon、Google検索グラウンディング、音声文字起こしに対応',
          '',
          '## 資料の比較・ローカル保存',
          '- 左レールの `+` から `.pdf` / `.md` / `.txt` を添付可能',
          '- アイコンにホバーで資料名を確認し、クリックで2ペイン（スプリットビュー）表示',
          '- 左上ページメニュー（▾）から Obsidian ローカルフォルダ連携や JSON バックアップも可能',
        ].join('\n'),
        sizeBytes: 780,
        enabled: true,
        addedAt: now,
      },
    ],
    adviceHistory: [
      {
        id: 'advice-demo-1',
        concern: '最初にどの機能から試すのがおすすめですか？',
        empathyAndDiagnosis:
          'まずは「書く（メモ）」→「不足チェック・相談」→「文章モードで清書」の順に触れると全体像がつかみやすくなります。右上のAPIキーを入れなくても、このページではデモAIでひと通り操作を試せます。',
        usedSearch: false,
        items: [
          {
            id: 'adv-demo-item-1',
            category: 'next_step',
            title: '左レールの「MD」アイコンで資料付き2画面を体験',
            advice:
              '左側の「MD」にマウスを乗せると資料名が確認でき、クリックすると左側に資料が開きます。その状態で右下のAIパネルを開くとMサイズで起動します。',
            rationale:
              '資料を参照しながらメモを書き、AIパネルで論点抜けを同時に確認できるため講義ノートや論文メモに最適です。',
            suggestedMemoMarkdown:
              '- 実践メモ：資料を開きながら重要ポイントと疑問点を箇条書きで書き出す',
          },
          {
            id: 'adv-demo-item-2',
            category: 'direction',
            title: '「メモ｜文章」切替で仕上げの文体を変更',
            advice:
              'メモで考えを出し終えたら、上部中央の「文章」に切り替えて「レポート・論文」「企画・提案書」などのテンプレートや語尾・句読点スライダーをお試しください。',
            rationale:
              '思考の発散と日本語の体裁調整を分離することで、書き出しの手が止まりにくくなります。',
          },
        ],
        followUpQuestions: [
          '自分のGemini APIキーを設定すると何が変わりますか？',
          '音声入力やObsidian連携はどう使いますか？',
        ],
        sources: [],
        mode: 'demo',
        createdAt: now,
      },
    ],
    brainstormOutline: null,
    blocks: [
      {
        id: 'demo-blk-callout',
        type: 'callout',
        content:
          'ようこそ！このエディタは APIキーなしの「デモAIモード」ですぐに全機能を試せます。右上の歯車（設定）からご自身の Gemini API キーを入力すると、Gemini 4・Web検索統合・高精度音声文字起こしが有効になります（キーはブラウザ内にのみ保存）。',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'demo-blk-h1',
        type: 'heading2',
        content: '1. 画面の見方と主要エリア',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'demo-blk-table',
        type: 'table',
        content: [
          '| エリア | 主なできること |',
          '| --- | --- |',
          '| 上部バー | ページ切替（▾）・メモ／文章モード切替・音声入力・AI一括同期・Markdown出力・設定 |',
          '| 左側レール | Notion風目次（ホバーで事前確認）・AI構造化パネル起動（魔法の杖）・資料のホバー確認と2画面比較 |',
          '| 右下AIパネル | 上端バーをタッチ／ドラッグで起動（資料なし=全画面 / 資料あり=Mサイズ）。相談・詳細ゴール・不足要素・履歴 |',
        ].join('\n'),
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'demo-blk-h2',
        type: 'heading2',
        content: '2. まずは試してみよう（体験チェックリスト）',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'demo-blk-todo-1',
        type: 'todo',
        checked: false,
        indent: 0,
        content:
          '左端の「目次ライン」や「MD」アイコンにマウスを乗せて、ホバー表示で中身を事前確認する',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'demo-blk-todo-2',
        type: 'todo',
        checked: false,
        indent: 0,
        content:
          '左側の「MD」アイコンをクリックして資料を左画面に開き、スプリットビューを試す',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'demo-blk-todo-3',
        type: 'todo',
        checked: false,
        indent: 0,
        content:
          '右下のAIバー上端（横線つまみ）をタッチまたは上へドラッグしてAIパネルを開く（資料あり時はMサイズ、資料なし時はフルサイズ）',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'demo-blk-todo-4',
        type: 'todo',
        checked: false,
        indent: 0,
        content:
          '上部中央の「メモ｜文章」を「文章」へ切り替え、8種類の文体テンプレートと詳細スライダーを確認する',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'demo-blk-todo-5',
        type: 'todo',
        checked: false,
        indent: 0,
        content:
          '左上のページ名（▾）から新規ページ作成・サンプルノート切替・Obsidianフォルダ連携やバックアップを試す',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'demo-blk-h3',
        type: 'heading2',
        content: '3. 執筆のコツ・便利機能',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'demo-blk-b1',
        type: 'bullet',
        indent: 0,
        content:
          'メモ入力の基本：行頭で「/」を押すと見出し・ToDo・表・AIコマンドを呼び出せます',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'demo-blk-b1-sub',
        type: 'bullet',
        indent: 1,
        content:
          'Tab / Shift+Tab で箇条書きの階層を切り替え、Enter で書き終えた行から順にAIが文脈を保って整形します',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'demo-blk-b2',
        type: 'bullet',
        indent: 0,
        content:
          '音声入力・リアルタイム講義ノート：上部のマイクアイコンからブラウザ音声／Gemini高精度文字起こしを利用可能',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'demo-blk-b2-sub',
        type: 'bullet',
        indent: 1,
        content:
          '通信エラー時は音声データを破棄せず一時保管し、再送信やダウンロードで保護します',
        rawText: '通信エラーが出ても音声が消えずに再送や保存ができる仕組み',
        editReason: '音声データの保護・再試行機能を分かりやすい箇条書きへ整えました。',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'demo-blk-b3',
        type: 'bullet',
        indent: 0,
        content:
          '保存と共有：作成したページはブラウザに自動保存されるほか、Obsidian Vault 連携・Markdown書き出し・JSONバックアップに対応しています',
        status: 'editing',
        revision: 1,
        lastSyncedRevision: 0,
      },
    ],
    proseBlocks: [
      {
        id: 'demo-prose-h1',
        type: 'heading2',
        content: 'AI文章エディターの概要と基本ワークフロー',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'demo-prose-p1',
        type: 'paragraph',
        content:
          '本エディターは、箇条書きや音声で思考を素早く書き留める「メモモード」と、目的や読者に合わせた自然な段落構成へ整える「文章モード」を分離して執筆できるツールです。初回はAPIキーなしのデモAIモードで動作し、設定画面からGemini APIキーを登録するとGemini 4による推論・Web検索・高精度音声文字起こしを利用できます。',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
      {
        id: 'demo-prose-p2',
        type: 'paragraph',
        content:
          '執筆中は左側レールの目次や参考資料アイコンにホバーして全体像を素早く確認でき、資料を開いた2画面スプリットビューにも対応しています。さらに右下のAIパネルでは相談チャットや不足要素の確認、文体・ターゲットテンプレート（一般文書・論文・企画書・技術仕様など）の調整を一貫して行えます。',
        status: 'synced',
        revision: 1,
        lastSyncedRevision: 1,
      },
    ],
    analysis: {
      summary:
        '初めての方でも主要機能（左レールのホバー確認・2画面資料比較・右下AIパネル・メモ/文章切替・各種出力）を一通り体験できるガイドページです。',
      completenessScore: 82,
      evaluatedCriteriaNote: '自分用メモ・オンボーディング用途として評価',
      categoryScores: [
        { category: 'context', label: '前提・背景', score: 92 },
        { category: 'structure', label: '構成・見出し', score: 90 },
        { category: 'evidence', label: '根拠・数値', score: 100, notRequired: true, note: 'ゴール設定により対象外' },
        { category: 'example', label: '具体例', score: 78 },
        { category: 'counterargument', label: 'リスク・対策', score: 100, notRequired: true, note: 'ゴール設定により対象外' },
        { category: 'conclusion', label: 'まとめ・結論', score: 70 },
      ],
      missingElements: [
        {
          id: 'demo-missing-1',
          category: 'example',
          title: 'ご自身の用途メモを1行追記してみましょう',
          description:
            'このガイドの下に「自分が今日書きたいテーマ」を1つ追加して、AIの自動整形や再分析を体験できます。',
          suggestedInsertMarkdown:
            '- 今日書きたいテーマ：講義メモ／企画案／研究ノートをこの形式で試してみる',
          targetBlockId: 'demo-blk-b3',
        },
        {
          id: 'demo-missing-2',
          category: 'conclusion',
          title: '書き終えた後の出力先を決める',
          description:
            '右上の「出力」ボタンからMarkdownコピー、または左上のページメニュー（▾）からObsidian Vault連携を試せます。',
          suggestedInsertMarkdown:
            '- 次のステップ：右上の「出力」からMarkdownプレビューを確認する',
          targetBlockId: 'demo-blk-b3',
        },
      ],
      suggestedToc: [
        { level: 2, title: '1. 画面の見方と主要エリア', insertBeforeBlockId: 'demo-blk-h1' },
        { level: 2, title: '2. まずは試してみよう（体験チェックリスト）', insertBeforeBlockId: 'demo-blk-h2' },
        { level: 2, title: '3. 執筆のコツ・便利機能', insertBeforeBlockId: 'demo-blk-h3' },
      ],
      mode: 'demo',
      analyzedAt: now,
    },
    examples: [
      {
        id: 'demo-ex-1',
        title: '体験ヒント：自分のメモを新規ページで始める',
        summary:
          '操作感がわかったら、左上の「👋 はじめてのガイド ▾」から「新規」を押して新しいページを作成できます。ガイドはメニューの「ガイド」ボタンからいつでも呼び出せます。',
        markdownSnippet:
          '## 自分のメモ下書き\n- 書きたいこと・思いついたメモをここに自由に入力',
        sourceTitle: 'エディタ活用ガイド',
        targetBlockId: 'demo-blk-b3',
      },
    ],
    editLogs: [
      {
        id: 'demo-log-1',
        blockId: 'demo-blk-b2-sub',
        timestamp: now,
        beforeText: '通信エラーが出ても音声が消えずに再送や保存ができる仕組み',
        afterText:
          '通信エラー時は音声データを破棄せず一時保管し、再送信やダウンロードで保護します',
        beforeType: 'bullet',
        afterType: 'bullet',
        editReason: '音声データの保護・再試行機能を分かりやすい箇条書きへ整えました。',
        mode: 'demo',
      },
    ],
  };
}

export function createInitialDocuments(): DocumentData[] {
  const now = new Date().toISOString();
  return [
    createWelcomeDemoDocument(now),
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
