import { describe, expect, it } from 'vitest';
import {
  createInitialDocuments,
  createWelcomeDemoDocument,
} from '../utils/sampleDocs';

describe('sampleDocs interactive welcome demo', () => {
  it('places the interactive welcome guide first on initial load alongside sample doc', () => {
    const docs = createInitialDocuments();
    expect(docs.length).toBeGreaterThanOrEqual(2);
    expect(docs[0].id).toBe('doc-welcome-demo');
    expect(docs[1].id).toBe('doc-sample-1');
  });

  it('populates interactive blocks, prose preview, reference context, analysis, and advice', () => {
    const demo = createWelcomeDemoDocument('2026-12-17T00:00:00.000Z');
    expect(demo.blocks.some((b) => b.type === 'todo')).toBe(true);
    expect(demo.blocks.some((b) => b.type === 'table')).toBe(true);
    expect(demo.proseBlocks.length).toBeGreaterThan(0);
    expect(demo.referenceContexts?.length).toBe(1);
    expect(demo.referenceContexts?.[0].fileType).toBe('md');
    expect(demo.analysis?.missingElements.length).toBeGreaterThan(0);
    expect(demo.adviceHistory?.length).toBeGreaterThan(0);
    expect(demo.editLogs.length).toBeGreaterThan(0);
  });
});
