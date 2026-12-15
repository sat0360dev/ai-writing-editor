import type {
  BlockType,
  BrainstormMode,
  BrainstormSection,
  CategoryScore,
  CommittedBlockInput,
  ConcreteExample,
  EditorMode,
  EndingStyle,
  MissingElement,
  PunctuationRule,
  StyleProfile,
  TocProposal,
  ToneLevel,
  WritingStyle,
} from './editor';

export type {
  BlockType,
  BrainstormMode,
  BrainstormSection,
  CategoryScore,
  CommittedBlockInput,
  ConcreteExample,
  EditorMode,
  EndingStyle,
  MissingElement,
  PunctuationRule,
  StyleProfile,
  TocProposal,
  ToneLevel,
  WritingStyle,
};

export interface SyncBlockRequest {
  documentTitle: string;
  writingStyle: WritingStyle;
  editorMode?: EditorMode;
  toneLevel?: ToneLevel;
  styleProfile?: StyleProfile;
  targetBlock: CommittedBlockInput;
  contextBlocks: CommittedBlockInput[];
  model?: string;
}

export interface SyncBlockResponse {
  changed: boolean;
  refinedText: string;
  suggestedType: BlockType;
  extraBlocks?: Array<{ type: BlockType; content: string }>;
  editReason: string;
  mode: 'gemini' | 'demo';
}

export interface SyncBlocksBatchRequest {
  documentTitle: string;
  writingStyle: WritingStyle;
  editorMode?: EditorMode;
  toneLevel?: ToneLevel;
  styleProfile?: StyleProfile;
  targetBlocks: CommittedBlockInput[];
  contextBlocks: CommittedBlockInput[];
  model?: string;
}

export interface SyncBlockItemResult {
  blockId: string;
  changed: boolean;
  refinedText: string;
  suggestedType: BlockType;
  extraBlocks?: Array<{ type: BlockType; content: string }>;
  editReason: string;
}

export interface SyncBlocksBatchResponse {
  results: SyncBlockItemResult[];
  mode: 'gemini' | 'demo';
}

export interface AnalyzeDocumentRequest {
  documentTitle: string;
  writingStyle: WritingStyle;
  editorMode?: EditorMode;
  blocks: CommittedBlockInput[];
  model?: string;
}

export interface AnalyzeDocumentResponse {
  summary: string;
  completenessScore: number;
  categoryScores?: CategoryScore[];
  missingElements: MissingElement[];
  suggestedToc: TocProposal[];
  quickExamples?: ConcreteExample[];
  mode: 'gemini' | 'demo';
}

export interface ResearchExamplesRequest {
  documentTitle: string;
  writingStyle: WritingStyle;
  blocks: CommittedBlockInput[];
  query?: string;
  useGoogleSearch?: boolean;
  model?: string;
}

export interface ResearchExamplesResponse {
  examples: ConcreteExample[];
  mode: 'gemini' | 'demo';
}

export interface ConvertMarkdownRequest {
  documentTitle: string;
  writingStyle: WritingStyle;
  editorMode?: EditorMode;
  toneLevel?: ToneLevel;
  styleProfile?: StyleProfile;
  blocks: CommittedBlockInput[];
  includeToc?: boolean;
  model?: string;
}

export interface ConvertMarkdownResponse {
  markdown: string;
  tocMarkdown: string;
  mode: 'gemini' | 'demo';
}

export interface RestructuredBlockInput {
  type: BlockType;
  content: string;
  indent?: number;
  checked?: boolean;
}

export interface RestructureDocumentRequest {
  documentTitle: string;
  writingStyle: WritingStyle;
  editorMode?: EditorMode;
  toneLevel?: ToneLevel;
  styleProfile?: StyleProfile;
  toneOnly?: boolean;
  blocks: CommittedBlockInput[];
  model?: string;
}

export interface RestructureDocumentResponse {
  blocks: RestructuredBlockInput[];
  summaryOfChanges: string;
  mode: 'gemini' | 'demo';
}

export interface MemoToProseRequest {
  documentTitle: string;
  writingStyle: WritingStyle;
  toneLevel?: ToneLevel;
  styleProfile?: StyleProfile;
  blocks: CommittedBlockInput[];
  model?: string;
}

export interface MemoToProseResponse {
  blocks: RestructuredBlockInput[];
  summaryOfChanges: string;
  mode: 'gemini' | 'demo';
}

export interface BrainstormOutlineRequest {
  documentTitle: string;
  writingStyle: WritingStyle;
  topic: string;
  goal?: string;
  brainstormMode?: BrainstormMode;
  blocks?: CommittedBlockInput[];
  model?: string;
}

export interface BrainstormOutlineResponse {
  topic: string;
  themeSummary: string;
  brainstormAngles: string[];
  sections: BrainstormSection[];
  brainstormMode?: BrainstormMode;
  mode: 'gemini' | 'demo';
}
