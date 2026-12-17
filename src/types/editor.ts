export type BlockType =
  | 'paragraph'
  | 'heading1'
  | 'heading2'
  | 'heading3'
  | 'bullet'
  | 'numbered'
  | 'quote'
  | 'callout'
  | 'code'
  | 'todo'
  | 'table'
  | 'divider';

export type WritingStyle =
  | 'general'
  | 'report'
  | 'proposal'
  | 'tech'
  | 'essay_blog'
  | 'reading_note'
  | 'meeting_notes'
  | 'research_memo';

export type EditorMode = 'memo' | 'prose';

export type BrainstormMode = 'starter' | 'unstuck';

export type ToneLevel = 'polite' | 'plain' | 'formal' | 'casual';

export type EndingStyle = 'unspecified' | 'da_dearu' | 'desu_masu' | 'taigen';

export type PunctuationRule = 'comma_period_full' | 'ten_maru' | 'unspecified';

export interface StyleProfile {
  formality: 1 | 2 | 3 | 4 | 5;
  density: 1 | 2 | 3 | 4 | 5;
  logicVsEmpathy: 1 | 2 | 3 | 4 | 5;
  expertise: 1 | 2 | 3 | 4 | 5;
  assertiveness: 1 | 2 | 3 | 4 | 5;
  endingStyle: EndingStyle;
  punctuation: PunctuationRule;
}

export interface BrainstormSection {
  level: 2 | 3;
  title: string;
  guidingQuestions: string[];
  starterBullets: string[];
}

export interface BrainstormOutline {
  topic: string;
  themeSummary: string;
  brainstormAngles: string[];
  sections: BrainstormSection[];
  brainstormMode?: BrainstormMode;
  mode: 'gemini' | 'demo';
  generatedAt: string;
}

export interface CategoryScore {
  category: MissingElement['category'];
  label: string;
  score: number;
  notRequired?: boolean;
  note?: string;
}

export type ContextRole = 'before' | 'after' | 'reference';

export interface ReferenceContextItem {
  id: string;
  name: string;
  fileType: 'md' | 'pdf' | 'text';
  role: ContextRole;
  content: string;
  summary?: string;
  sizeBytes: number;
  enabled: boolean;
  addedAt: string;
}

export type MemoGoalPreset =
  | 'auto'
  | 'idea_brainstorm'
  | 'personal_memo'
  | 'reading_note'
  | 'meeting_notes'
  | 'proposal'
  | 'academic_report'
  | 'tech_spec'
  | 'essay_blog';

export interface DocumentGoal {
  preset: MemoGoalPreset;
  customText: string;
}

export type AdviceCategory =
  | 'direction'
  | 'reasoning'
  | 'research'
  | 'next_step'
  | 'perspective';

export interface AdviceSource {
  title?: string;
  url: string;
}

export interface AdviceActionItem {
  id: string;
  category: AdviceCategory;
  title: string;
  advice: string;
  rationale: string;
  suggestedMemoMarkdown?: string;
  sources?: AdviceSource[];
}

export interface DocumentAdvice {
  id: string;
  concern: string;
  empathyAndDiagnosis: string;
  reasoningSummary?: string;
  usedSearch: boolean;
  searchQueries?: string[];
  items: AdviceActionItem[];
  followUpQuestions: string[];
  sources: AdviceSource[];
  mode: 'gemini' | 'demo';
  model?: string;
  createdAt: string;
}

export type RateLimitPreset = 'free-safe' | 'balanced' | 'realtime';

export interface CommittedBlockInput {
  id: string;
  type: BlockType;
  content: string;
  checked?: boolean;
  indent?: number;
  aiLocked?: boolean;
  manuallyEdited?: boolean;
  isNewUnstructured?: boolean;
}

export type BlockSyncStatus =
  | 'editing'
  | 'committed'
  | 'queued'
  | 'syncing'
  | 'synced'
  | 'reverted'
  | 'failed';

export interface PendingSuggestion {
  refinedText: string;
  suggestedType: BlockType;
  suggestedIndent?: number;
  editReason: string;
  extraBlocks?: Array<{ type: BlockType; content: string; indent?: number }>;
}

export interface Block {
  id: string;
  type: BlockType;
  content: string;
  checked?: boolean;
  indent?: number;
  rawText?: string;
  editReason?: string;
  status: BlockSyncStatus;
  revision: number;
  lastSyncedRevision: number;
  aiLocked?: boolean;
  manuallyEdited?: boolean;
  voiceRawPending?: boolean;
  syncError?: string;
  pendingSuggestion?: PendingSuggestion;
}

export interface MissingElement {
  id: string;
  category: 'evidence' | 'context' | 'example' | 'counterargument' | 'conclusion' | 'structure';
  title: string;
  description: string;
  suggestedInsertMarkdown: string;
  targetBlockId?: string;
  sourceTitle?: string;
  sourceUrl?: string;
}

export interface TocProposal {
  level: 1 | 2 | 3;
  title: string;
  reason?: string;
  insertBeforeBlockId?: string;
}

export interface DocumentAnalysis {
  summary: string;
  completenessScore: number;
  evaluatedCriteriaNote?: string;
  categoryScores?: CategoryScore[];
  missingElements: MissingElement[];
  suggestedToc: TocProposal[];
  quickExamples?: ConcreteExample[];
  mode: 'gemini' | 'demo';
  analyzedAt: string;
}

export interface ConcreteExample {
  id: string;
  title: string;
  summary: string;
  markdownSnippet: string;
  sourceTitle?: string;
  sourceUrl?: string;
  targetBlockId?: string;
}

export interface EditLogEntry {
  id: string;
  blockId: string;
  timestamp: string;
  beforeText: string;
  afterText: string;
  beforeType: BlockType;
  afterType: BlockType;
  editReason: string;
  mode: 'gemini' | 'demo';
}

export interface DocumentData {
  id: string;
  title: string;
  icon: string;
  updatedAt: string;
  writingStyle: WritingStyle;
  editorMode: EditorMode;
  toneLevel: ToneLevel;
  styleProfile: StyleProfile;
  goal?: DocumentGoal;
  referenceContexts?: ReferenceContextItem[];
  blocks: Block[];
  proseBlocks: Block[];
  proseSourceSig?: string;
  analysis: DocumentAnalysis | null;
  brainstormOutline?: BrainstormOutline | null;
  examples: ConcreteExample[];
  examplesMode?: 'gemini' | 'demo';
  adviceHistory?: DocumentAdvice[];
  editLogs: EditLogEntry[];
  vaultFileName?: string;
  lastRestructureSnapshot?: {
    blocks: Block[];
    summary: string;
    timestamp: string;
  };
}

export interface EditorSettings {
  apiKey: string;
  model: string;
  syncModel: string;
  rateLimitPreset: RateLimitPreset;
  customMaxRpm: number | null;
  autoResearchWebOnSync: boolean;
  autoRestructureEnabled: boolean;
  autoSyncEnabled: boolean;
  idleAutoCommitMs: number;
  useGoogleSearch: boolean;
  forceDemoMode: boolean;
}

export interface TocItem {
  id: string;
  blockId: string;
  level: 1 | 2 | 3;
  text: string;
}

export interface DiffSegment {
  kind: 'same' | 'removed' | 'added';
  text: string;
}
