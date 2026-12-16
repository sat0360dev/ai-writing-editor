import type {
  AdviceActionItem,
  AdviceCategory,
  AdviceSource,
  BlockType,
  BrainstormMode,
  BrainstormSection,
  CategoryScore,
  CommittedBlockInput,
  ConcreteExample,
  ContextRole,
  DocumentAdvice,
  DocumentGoal,
  EditorMode,
  EndingStyle,
  MemoGoalPreset,
  MissingElement,
  PunctuationRule,
  ReferenceContextItem,
  StyleProfile,
  TocProposal,
  ToneLevel,
  WritingStyle,
} from './editor';

export type {
  AdviceActionItem,
  AdviceCategory,
  AdviceSource,
  BlockType,
  BrainstormMode,
  BrainstormSection,
  CategoryScore,
  CommittedBlockInput,
  ConcreteExample,
  ContextRole,
  DocumentAdvice,
  DocumentGoal,
  EditorMode,
  EndingStyle,
  MemoGoalPreset,
  MissingElement,
  PunctuationRule,
  ReferenceContextItem,
  StyleProfile,
  TocProposal,
  ToneLevel,
  WritingStyle,
};

export interface ReferenceContextInput {
  name: string;
  fileType: 'md' | 'pdf' | 'text';
  role: ContextRole;
  content: string;
}

export interface SyncBlockRequest {
  documentTitle: string;
  writingStyle: WritingStyle;
  editorMode?: EditorMode;
  toneLevel?: ToneLevel;
  styleProfile?: StyleProfile;
  goal?: DocumentGoal;
  referenceContexts?: ReferenceContextInput[];
  targetBlock: CommittedBlockInput;
  contextBlocks: CommittedBlockInput[];
  model?: string;
}

export interface SyncBlockResponse {
  changed: boolean;
  refinedText: string;
  suggestedType: BlockType;
  suggestedIndent?: number;
  extraBlocks?: Array<{ type: BlockType; content: string; indent?: number }>;
  editReason: string;
  mode: 'gemini' | 'demo';
}

export interface SyncBlocksBatchRequest {
  documentTitle: string;
  writingStyle: WritingStyle;
  editorMode?: EditorMode;
  toneLevel?: ToneLevel;
  styleProfile?: StyleProfile;
  goal?: DocumentGoal;
  referenceContexts?: ReferenceContextInput[];
  targetBlocks: CommittedBlockInput[];
  contextBlocks: CommittedBlockInput[];
  allBlocks?: CommittedBlockInput[];
  model?: string;
}

export interface SyncBlockItemResult {
  blockId: string;
  changed: boolean;
  refinedText: string;
  suggestedType: BlockType;
  suggestedIndent?: number;
  extraBlocks?: Array<{ type: BlockType; content: string; indent?: number }>;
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
  goal?: DocumentGoal;
  referenceContexts?: ReferenceContextInput[];
  blocks: CommittedBlockInput[];
  model?: string;
}

export interface AnalyzeDocumentResponse {
  summary: string;
  completenessScore: number;
  evaluatedCriteriaNote?: string;
  categoryScores?: CategoryScore[];
  missingElements: MissingElement[];
  suggestedToc: TocProposal[];
  quickExamples?: ConcreteExample[];
  mode: 'gemini' | 'demo';
}

export interface ResearchExamplesRequest {
  documentTitle: string;
  writingStyle: WritingStyle;
  goal?: DocumentGoal;
  referenceContexts?: ReferenceContextInput[];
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
  goal?: DocumentGoal;
  referenceContexts?: ReferenceContextInput[];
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
  aiLocked?: boolean;
  manuallyEdited?: boolean;
}

export interface RestructureDocumentRequest {
  documentTitle: string;
  writingStyle: WritingStyle;
  editorMode?: EditorMode;
  toneLevel?: ToneLevel;
  styleProfile?: StyleProfile;
  goal?: DocumentGoal;
  referenceContexts?: ReferenceContextInput[];
  toneOnly?: boolean;
  blocks: CommittedBlockInput[];
  model?: string;
}

export interface RestructureDocumentResponse {
  blocks: RestructuredBlockInput[];
  summaryOfChanges: string;
  retentionRatio?: number;
  inputChars?: number;
  outputChars?: number;
  retentionWarning?: string;
  mode: 'gemini' | 'demo';
}

export interface MemoToProseRequest {
  documentTitle: string;
  writingStyle: WritingStyle;
  toneLevel?: ToneLevel;
  styleProfile?: StyleProfile;
  goal?: DocumentGoal;
  referenceContexts?: ReferenceContextInput[];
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
  documentGoal?: DocumentGoal;
  referenceContexts?: ReferenceContextInput[];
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

export interface AdviseDocumentRequest {
  documentTitle: string;
  writingStyle: WritingStyle;
  editorMode?: EditorMode;
  goal?: DocumentGoal;
  referenceContexts?: ReferenceContextInput[];
  blocks: CommittedBlockInput[];
  concern?: string;
  useGoogleSearch?: boolean;
  deepReasoning?: boolean;
  previousAdviceSummary?: string;
  model?: string;
}

export type AdviseDocumentResponse = Omit<DocumentAdvice, 'id' | 'createdAt'>;

export interface ExtractPdfContextRequest {
  fileName: string;
  base64Data: string;
  model?: string;
}

export interface ExtractPdfContextResponse {
  summary: string;
  extractedMarkdown: string;
  mode: 'gemini' | 'demo';
}

export interface TranscribeAudioRequest {
  base64Data: string;
  mimeType: string;
  documentTitle?: string;
  goal?: DocumentGoal;
  contextHint?: string;
  model?: string;
}

export interface TranscribeAudioResponse {
  text: string;
  mode: 'gemini' | 'demo';
  usedModel?: string;
}
