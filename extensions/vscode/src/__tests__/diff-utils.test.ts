import { extractDiff, countDiffChangedLines, parsePatchBlocks, extractFirstHunkLine } from '../diff-utils';

describe('diff-utils', () => {
  describe('extractDiff', () => {
    it('extracts fenced diff blocks', () => {
      const input = 'Some text\n```diff\ndiff --git a/file.ts b/file.ts\n--- a/file.ts\n+++ b/file.ts\n@@ -1 +1 @@\n-old\n+new\n```\nMore text';
      const result = extractDiff(input);
      expect(result).toContain('diff --git');
    });

    it('extracts raw diff starting with diff --git', () => {
      const input = 'diff --git a/file.ts b/file.ts\n--- a/file.ts\n+++ b/file.ts';
      const result = extractDiff(input);
      expect(result).toBe('diff --git a/file.ts b/file.ts\n--- a/file.ts\n+++ b/file.ts');
    });

    it('returns null for non-diff content', () => {
      expect(extractDiff('just some text')).toBeNull();
    });
  });

  describe('countDiffChangedLines', () => {
    it('counts added and removed lines', () => {
      const diff = 'diff --git a/file.ts b/file.ts\n--- a/file.ts\n+++ b/file.ts\n@@ -1,3 +1,3 @@\n context\n-old line\n+new line\n another context\n-yet another\n+yet another new';
      expect(countDiffChangedLines(diff)).toBe(4);
    });

    it('ignores header lines', () => {
      const diff = '--- a/file.ts\n+++ b/file.ts\n@@ -1 +1 @@';
      expect(countDiffChangedLines(diff)).toBe(0);
    });
  });

  describe('parsePatchBlocks', () => {
    const getFileStats = () => ({ sizeBytes: 100, language: 'typescript' });

    it('parses single file diff', () => {
      const diff = 'diff --git a/file.ts b/file.ts\n--- a/file.ts\n+++ b/file.ts\n@@ -1 +1 @@\n-old\n+new';
      const blocks = parsePatchBlocks(diff, getFileStats);
      expect(blocks).toHaveLength(1);
      expect(blocks[0].filePath).toBe('file.ts');
      expect(blocks[0].added).toBe(1);
      expect(blocks[0].removed).toBe(1);
      expect(blocks[0].hunks).toBe(1);
    });

    it('parses multi-file diff', () => {
      const diff = [
        'diff --git a/a.ts b/a.ts\n--- a/a.ts\n+++ b/a.ts\n@@ -1 +1 @@\n-old\n+new',
        'diff --git a/b.ts b/b.ts\n--- a/b.ts\n+++ b/b.ts\n@@ -1 +1 @@\n-old\n+new',
      ].join('\n');
      const blocks = parsePatchBlocks(diff, getFileStats);
      expect(blocks).toHaveLength(2);
      expect(blocks[0].filePath).toBe('a.ts');
      expect(blocks[1].filePath).toBe('b.ts');
    });

    it('returns empty array for empty input', () => {
      expect(parsePatchBlocks('', getFileStats)).toEqual([]);
    });
  });

  describe('extractFirstHunkLine', () => {
    it('extracts the first hunk start line', () => {
      const patch = 'diff --git a/file.ts b/file.ts\n--- a/file.ts\n+++ b/file.ts\n@@ -10,3 +15,3 @@\n context';
      expect(extractFirstHunkLine(patch)).toBe(15);
    });

    it('returns null for no hunk', () => {
      expect(extractFirstHunkLine('no hunk here')).toBeNull();
    });
  });
});
