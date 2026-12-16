import React, { useEffect, useState } from 'react';
import {
  CheckSquare,
  Code2,
  Heading1,
  Heading2,
  Heading3,
  Lightbulb,
  List,
  ListOrdered,
  Minus,
  Quote,
  Search,
  Sparkles,
  Table2,
  Type,
} from 'lucide-react';
import type { BlockType } from '../types/editor';

export interface SlashCommandItem {
  id: string;
  label: string;
  description: string;
  kind: 'block' | 'ai_toc' | 'ai_research' | 'ai_restructure' | 'ai_advice';
  blockType?: BlockType;
  icon: React.ReactNode;
}

const SLASH_COMMANDS: SlashCommandItem[] = [
  {
    id: 'paragraph',
    label: 'テキスト',
    description: '通常の文章ブロック',
    kind: 'block',
    blockType: 'paragraph',
    icon: <Type className="w-4 h-4" />,
  },
  {
    id: 'heading1',
    label: '見出し 1 (H1)',
    description: '大見出し (# )',
    kind: 'block',
    blockType: 'heading1',
    icon: <Heading1 className="w-4 h-4" />,
  },
  {
    id: 'heading2',
    label: '見出し 2 (H2)',
    description: '中見出し・セクション (## )',
    kind: 'block',
    blockType: 'heading2',
    icon: <Heading2 className="w-4 h-4" />,
  },
  {
    id: 'heading3',
    label: '見出し 3 (H3)',
    description: '小見出し (### )',
    kind: 'block',
    blockType: 'heading3',
    icon: <Heading3 className="w-4 h-4" />,
  },
  {
    id: 'bullet',
    label: '箇条書きリスト',
    description: 'シンプルな箇条書き (- )',
    kind: 'block',
    blockType: 'bullet',
    icon: <List className="w-4 h-4" />,
  },
  {
    id: 'numbered',
    label: '番号付きリスト',
    description: '手順や順序のリスト (1. )',
    kind: 'block',
    blockType: 'numbered',
    icon: <ListOrdered className="w-4 h-4" />,
  },
  {
    id: 'todo',
    label: 'ToDoチェックリスト',
    description: 'タスク管理 (- [ ] )',
    kind: 'block',
    blockType: 'todo',
    icon: <CheckSquare className="w-4 h-4" />,
  },
  {
    id: 'callout',
    label: 'コールアウト',
    description: '補足・具体例・注意点ボックス',
    kind: 'block',
    blockType: 'callout',
    icon: <Lightbulb className="w-4 h-4 text-amber-600" />,
  },
  {
    id: 'quote',
    label: '引用',
    description: '出典や引用文 (> )',
    kind: 'block',
    blockType: 'quote',
    icon: <Quote className="w-4 h-4" />,
  },
  {
    id: 'code',
    label: 'コードブロック',
    description: 'プログラムやコマンド (```)',
    kind: 'block',
    blockType: 'code',
    icon: <Code2 className="w-4 h-4" />,
  },
  {
    id: 'table',
    label: '表 (テーブル)',
    description: '比較表・項目一覧をMarkdownテーブルで挿入',
    kind: 'block',
    blockType: 'table',
    icon: <Table2 className="w-4 h-4 text-[#1E5F8A]" />,
  },
  {
    id: 'divider',
    label: '区切り線',
    description: 'セクションを区切る線 (---)',
    kind: 'block',
    blockType: 'divider',
    icon: <Minus className="w-4 h-4" />,
  },
  {
    id: 'ai-toc',
    label: 'AI: 構造化した目次案を適用',
    description: '確定済み内容からH2/H3見出しを自動挿入',
    kind: 'ai_toc',
    icon: <Sparkles className="w-4 h-4 text-[#1E5F8A]" />,
  },
  {
    id: 'ai-restructure',
    label: 'AI: 文章全体を見直して整形・構造化',
    description: 'これまでの記述全体を見直して構成を最適化',
    kind: 'ai_restructure',
    icon: <Sparkles className="w-4 h-4 text-[#1E5F8A]" />,
  },
  {
    id: 'ai-research',
    label: 'AI: 具体例を調査して不足要素タブへ補完',
    description: '文脈に合う実例・事例をWeb調査して不足要素タブに追加',
    kind: 'ai_research',
    icon: <Search className="w-4 h-4 text-[#1E5F8A]" />,
  },
  {
    id: 'ai-advice',
    label: 'AI: 悩み相談・推論アドバイスを開く',
    description: '推論と検索を統合したアドバイスタブで思考を深掘り',
    kind: 'ai_advice',
    icon: <Lightbulb className="w-4 h-4 text-amber-600" />,
  },
];

interface SlashMenuProps {
  query: string;
  onSelect: (item: SlashCommandItem) => void;
  onClose: () => void;
}

export const SlashMenu: React.FC<SlashMenuProps> = ({
  query,
  onSelect,
  onClose,
}) => {
  const [selectedIndex, setSelectedIndex] = useState(0);

  const normalized = query.trim().toLowerCase();
  const filtered = SLASH_COMMANDS.filter(
    (item) =>
      !normalized ||
      item.label.toLowerCase().includes(normalized) ||
      item.description.toLowerCase().includes(normalized) ||
      item.id.toLowerCase().includes(normalized)
  );

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (filtered.length === 0) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % filtered.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
      } else if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        onSelect(filtered[selectedIndex]);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [filtered, onClose, onSelect, selectedIndex]);

  return (
    <div className="absolute left-8 top-full mt-1 z-30 w-72 max-h-72 overflow-y-auto rounded-lg border border-[#E9E9E7] bg-white shadow-lg py-1.5">
      <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#9B9A97]">
        ブロックタイプ & AIコマンド
      </div>
      {filtered.length === 0 ? (
        <div className="px-3 py-2 text-xs text-[#787774]">
          一致するコマンドがありません
        </div>
      ) : (
        filtered.map((item, idx) => (
          <button
            key={item.id}
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onSelect(item);
            }}
            onMouseEnter={() => setSelectedIndex(idx)}
            className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 text-left transition-colors ${
              idx === selectedIndex ? 'bg-[#EFEFED]' : 'hover:bg-[#F7F7F5]'
            }`}
          >
            <div className="w-7 h-7 rounded border border-[#E9E9E7] bg-white flex items-center justify-center shrink-0 text-[#5F5E5B]">
              {item.icon}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-medium text-[#2F3437] truncate">
                {item.label}
              </div>
              <div className="text-[10px] text-[#787774] truncate">
                {item.description}
              </div>
            </div>
          </button>
        ))
      )}
    </div>
  );
};
