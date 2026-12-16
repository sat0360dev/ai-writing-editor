import type {
  DocumentData,
  MemoGoalPreset,
  WritingStyle,
} from '../types/editor';
import { blocksToMarkdown } from './markdown';

/**
 * Sanitizes a document title into a safe Obsidian-compatible `.md` filename.
 */
export function sanitizeVaultFilename(
  title: string,
  fallbackId?: string
): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 80)
    .trim();

  if (!cleaned) {
    const suffix = fallbackId
      ? fallbackId.replace(/[^a-zA-Z0-9_-]/g, '').slice(-8)
      : 'note';
    return `untitled-${suffix || 'note'}.md`;
  }
  return cleaned.endsWith('.md') ? cleaned : `${cleaned}.md`;
}

function escapeYamlString(value: string): string {
  const normalized = value.replace(/\r?\n/g, ' ').trim();
  const escaped = normalized.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${escaped}"`;
}

function unquoteYamlString(raw: string): string {
  const t = raw.trim();
  if (
    (t.startsWith('"') && t.endsWith('"')) ||
    (t.startsWith("'") && t.endsWith("'"))
  ) {
    return t
      .slice(1, -1)
      .replace(/\\"/g, '"')
      .replace(/\\\\/g, '\\');
  }
  return t;
}

/**
 * Serializes a DocumentData object into an Obsidian-friendly Markdown string
 * with YAML frontmatter (id, title, tags, goal, references).
 */
export function documentToObsidianMarkdown(doc: DocumentData): string {
  const blocksToRender =
    doc.editorMode === 'prose' &&
    doc.proseBlocks.some((b) => b.content.trim().length > 0)
      ? doc.proseBlocks
      : doc.blocks;

  const tags = new Set<string>(['ai-editor', doc.writingStyle]);
  if (doc.goal && doc.goal.preset !== 'auto') {
    tags.add(doc.goal.preset);
  }

  const enabledRefs = (doc.referenceContexts ?? []).filter((c) => c.enabled);

  const fmLines: string[] = [
    '---',
    `id: ${escapeYamlString(doc.id)}`,
    `title: ${escapeYamlString(doc.title || '無題ドキュメント')}`,
    `icon: ${escapeYamlString(doc.icon || '📄')}`,
    `writing_style: ${doc.writingStyle}`,
    `editor_mode: ${doc.editorMode}`,
    `goal: ${doc.goal?.preset ?? 'auto'}`,
    `updated: ${doc.updatedAt}`,
    'tags:',
    ...Array.from(tags).map((t) => `  - ${t}`),
  ];

  if (enabledRefs.length > 0) {
    fmLines.push('references:');
    for (const ref of enabledRefs) {
      fmLines.push(`  - ${escapeYamlString(ref.name)}`);
    }
  }

  fmLines.push('---', '');

  const bodyMd = blocksToMarkdown(
    doc.title || '無題ドキュメント',
    blocksToRender,
    false
  );

  return `${fmLines.join('\n')}${bodyMd}\n`;
}

export interface ParsedObsidianFrontmatter {
  id?: string;
  title?: string;
  icon?: string;
  writingStyle?: WritingStyle;
  goalPreset?: MemoGoalPreset;
}

const VALID_WRITING_STYLES = new Set<WritingStyle>([
  'general',
  'report',
  'proposal',
  'tech',
  'essay_blog',
  'reading_note',
  'meeting_notes',
  'research_memo',
]);

const VALID_GOAL_PRESETS = new Set<MemoGoalPreset>([
  'auto',
  'idea_brainstorm',
  'personal_memo',
  'reading_note',
  'meeting_notes',
  'proposal',
  'academic_report',
  'tech_spec',
  'essay_blog',
]);

/**
 * Strips and parses YAML frontmatter (if present) from an Obsidian Markdown file
 * without requiring an external YAML parser.
 */
export function parseObsidianMarkdown(
  rawText: string,
  fileName: string
): {
  frontmatter: ParsedObsidianFrontmatter;
  bodyMarkdown: string;
} {
  const normalized = rawText.replace(/^\uFEFF/, '');
  const match = normalized.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    return {
      frontmatter: {},
      bodyMarkdown: rawText,
    };
  }

  const yamlText = match[1];
  const bodyMarkdown = match[2] ?? '';
  const frontmatter: ParsedObsidianFrontmatter = {};

  for (const line of yamlText.split(/\r?\n/)) {
    const kv = line.match(/^([a-zA-Z0-9_]+)\s*:\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1];
    const val = unquoteYamlString(kv[2]);
    if (!val) continue;

    if (key === 'id') {
      frontmatter.id = val;
    } else if (key === 'title') {
      frontmatter.title = val;
    } else if (key === 'icon') {
      frontmatter.icon = val;
    } else if (
      key === 'writing_style' &&
      VALID_WRITING_STYLES.has(val as WritingStyle)
    ) {
      frontmatter.writingStyle = val as WritingStyle;
    } else if (
      key === 'goal' &&
      VALID_GOAL_PRESETS.has(val as MemoGoalPreset)
    ) {
      frontmatter.goalPreset = val as MemoGoalPreset;
    }
  }

  if (!frontmatter.title && fileName) {
    frontmatter.title = fileName.replace(/\.(md|markdown|txt)$/i, '');
  }

  return {
    frontmatter,
    bodyMarkdown,
  };
}
