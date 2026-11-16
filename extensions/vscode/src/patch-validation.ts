import * as fs from 'fs';
import * as path from 'path';
import { applyPatch } from 'diff';
import { parsePatchBlocks, resolveWorkspacePath, DiffBlock } from './diff-utils';

export interface PatchValidationResult {
  valid: boolean;
  issues: string[];
  warnings: string[];
  blocks: DiffBlock[];
  dryRunPassed: boolean;
  syntaxCheckPassed: boolean;
}

export interface DependencyOrderResult {
  ordered: DiffBlock[];
  hasCircular: boolean;
  warnings: string[];
}

export function validateDiffFormat(diff: string): string[] {
  const issues: string[] = [];

  if (!diff || !diff.trim()) {
    issues.push('Diff is empty');
    return issues;
  }

  const lines = diff.split('\n');
  let hasFileHeader = false;
  let hasHunk = false;

  for (const line of lines) {
    if (line.startsWith('diff --git') || line.startsWith('---')) {
      hasFileHeader = true;
    }
    if (line.startsWith('@@')) {
      hasHunk = true;
      const hunkMatch = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if (!hunkMatch) {
        issues.push(`Invalid hunk header: ${line}`);
      }
    }
    if (line.startsWith('+') || line.startsWith('-') || line.startsWith(' ')) {
      if (!hasHunk) {
        issues.push('Diff content before hunk header');
      }
    }
  }

  if (!hasFileHeader) {
    issues.push('Missing file header (--- or diff --git)');
  }

  if (!hasHunk) {
    issues.push('No hunk headers (@@) found');
  }

  return issues;
}

export function dryRunPatch(diff: string, baseDir: string): { passed: boolean; issues: string[] } {
  const issues: string[] = [];
  const blocks = parsePatchBlocks(diff, () => ({ sizeBytes: 0, language: '' }));

  if (blocks.length === 0) {
    return { passed: false, issues: ['No valid patch blocks found'] };
  }

  for (const block of blocks) {
    const filePath = resolveWorkspacePath(baseDir, block.filePath);

    if (!filePath) {
      issues.push(`Path escapes workspace: ${block.filePath}`);
      continue;
    }

    if (!fs.existsSync(filePath)) {
      issues.push(`File not found: ${block.filePath}`);
      continue;
    }

    const original = fs.readFileSync(filePath, 'utf8');
    const patched = applyPatch(original, block.patch);

    if (patched === false) {
      issues.push(`Patch application failed for: ${block.filePath}`);
    }
  }

  return { passed: issues.length === 0, issues };
}

export function validatePatchSyntax(diff: string, baseDir: string): { passed: boolean; issues: string[] } {
  const issues: string[] = [];
  const blocks = parsePatchBlocks(diff, () => ({ sizeBytes: 0, language: '' }));

  for (const block of blocks) {
    const filePath = resolveWorkspacePath(baseDir, block.filePath);

    if (!filePath) {
      issues.push(`Path escapes workspace: ${block.filePath}`);
      continue;
    }

    if (!fs.existsSync(filePath)) continue;

    const original = fs.readFileSync(filePath, 'utf8');
    const patched = applyPatch(original, block.patch);

    if (patched === false) continue;

    if (block.language === 'typescript' || block.language === 'javascript') {
      if (patched.includes('import ') || patched.includes('require(')) {
        const openBraces = (patched.match(/{/g) || []).length;
        const closeBraces = (patched.match(/}/g) || []).length;
        if (openBraces !== closeBraces) {
          issues.push(`Unbalanced braces in: ${block.filePath}`);
        }

        const openParens = (patched.match(/\(/g) || []).length;
        const closeParens = (patched.match(/\)/g) || []).length;
        if (openParens !== closeParens) {
          issues.push(`Unbalanced parentheses in: ${block.filePath}`);
        }
      }
    }

    if (patched.includes('<<<<<<<') || patched.includes('>>>>>>>') || patched.includes('=======')) {
      issues.push(`Merge conflict markers in: ${block.filePath}`);
    }
  }

  return { passed: issues.length === 0, issues };
}

export async function validatePatch(
  diff: string,
  baseDir: string
): Promise<PatchValidationResult> {
  const formatIssues = validateDiffFormat(diff);
  const dryRun = dryRunPatch(diff, baseDir);
  const syntaxCheck = validatePatchSyntax(diff, baseDir);
  const blocks = parsePatchBlocks(diff, (filePath: string) => {
    const fullPath = resolveWorkspacePath(baseDir, filePath);
    if (!fullPath || !fs.existsSync(fullPath)) {
      return { sizeBytes: 0, language: '' };
    }
    const content = fs.readFileSync(fullPath, 'utf8');
    const ext = path.extname(filePath).toLowerCase();
    const languageMap: Record<string, string> = {
      '.ts': 'typescript',
      '.tsx': 'typescript',
      '.js': 'javascript',
      '.jsx': 'javascript',
      '.py': 'python',
      '.java': 'java',
      '.go': 'go',
      '.rs': 'rust',
      '.rb': 'ruby',
      '.php': 'php',
      '.css': 'css',
      '.scss': 'scss',
      '.html': 'html',
      '.json': 'json',
      '.yaml': 'yaml',
      '.yml': 'yaml',
      '.md': 'markdown',
      '.sh': 'shell',
      '.bash': 'shell',
      '.zsh': 'shell',
    };
    return {
      sizeBytes: content.length,
      language: languageMap[ext] || '',
    };
  });

  const warnings: string[] = [];
  const allIssues = [...formatIssues];

  if (!dryRun.passed) {
    allIssues.push(...dryRun.issues);
  }

  if (!syntaxCheck.passed) {
    allIssues.push(...syntaxCheck.issues);
  }

  const largeFiles = blocks.filter((b) => b.sizeBytes > 10000);
  if (largeFiles.length > 0) {
    warnings.push(`Large files will be modified: ${largeFiles.map((b) => b.filePath).join(', ')}`);
  }

  const highRisk = blocks.filter((b) => b.risk === 'high');
  if (highRisk.length > 0) {
    warnings.push(`High-risk files will be modified: ${highRisk.map((b) => b.filePath).join(', ')}`);
  }

  return {
    valid: allIssues.length === 0,
    issues: allIssues,
    warnings,
    blocks,
    dryRunPassed: dryRun.passed,
    syntaxCheckPassed: syntaxCheck.passed,
  };
}

function extractImports(content: string, language: string): string[] {
  const imports: string[] = [];

  if (language === 'typescript' || language === 'javascript') {
    const importMatches = content.matchAll(/(?:import\s+.*?from\s+['"](.+?)['"]|require\s*\(\s*['"](.+?)['"]\s*\))/g);
    for (const match of importMatches) {
      const path = match[1] || match[2];
      if (path && !path.startsWith('.') === false) {
        imports.push(path);
      }
    }
  } else if (language === 'python') {
    const importMatches = content.matchAll(/(?:from\s+(\S+)\s+import|import\s+(\S+))/g);
    for (const match of importMatches) {
      const path = match[1] || match[2];
      if (path) {
        imports.push(path);
      }
    }
  } else if (language === 'java') {
    const importMatches = content.matchAll(/import\s+([\w.]+);/g);
    for (const match of importMatches) {
      imports.push(match[1]);
    }
  }

  return imports;
}

function resolveDependencyGraph(
  blocks: DiffBlock[],
  baseDir: string
): Map<string, Set<string>> {
  const graph = new Map<string, Set<string>>();
  const fileContents = new Map<string, string>();

  for (const block of blocks) {
    const filePath = resolveWorkspacePath(baseDir, block.filePath);
    if (filePath && fs.existsSync(filePath)) {
      fileContents.set(block.filePath, fs.readFileSync(filePath, 'utf8'));
    }
    graph.set(block.filePath, new Set());
  }

  for (const [filePath, content] of fileContents.entries()) {
    const block = blocks.find((b) => b.filePath === filePath);
    if (!block) continue;

    const imports = extractImports(content, block.language);
    for (const imp of imports) {
      const resolvedPath = imp.replace(/\./g, path.sep);
      for (const otherPath of graph.keys()) {
        if (otherPath.includes(resolvedPath) || resolvedPath.includes(otherPath.replace(/\.\w+$/, ''))) {
          graph.get(filePath)?.add(otherPath);
        }
      }
    }
  }

  return graph;
}

function topologicalSort(graph: Map<string, Set<string>>): { ordered: string[]; hasCircular: boolean } {
  const visited = new Set<string>();
  const inStack = new Set<string>();
  const ordered: string[] = [];
  let hasCircular = false;

  const visit = (node: string) => {
    if (inStack.has(node)) {
      hasCircular = true;
      return;
    }
    if (visited.has(node)) return;

    inStack.add(node);
    const deps = graph.get(node) || new Set();
    for (const dep of deps) {
      visit(dep);
    }
    inStack.delete(node);
    visited.add(node);
    ordered.push(node);
  };

  for (const node of graph.keys()) {
    visit(node);
  }

  return { ordered, hasCircular };
}

export function orderPatchesByDependency(
  blocks: DiffBlock[],
  baseDir: string
): DependencyOrderResult {
  if (blocks.length <= 1) {
    return { ordered: blocks, hasCircular: false, warnings: [] };
  }

  const graph = resolveDependencyGraph(blocks, baseDir);
  const { ordered, hasCircular } = topologicalSort(graph);

  const warnings: string[] = [];
  if (hasCircular) {
    warnings.push('Circular dependency detected; using original order');
  }

  const orderedBlocks = hasCircular
    ? blocks
    : ordered.map((filePath) => blocks.find((b) => b.filePath === filePath)!).filter(Boolean);

  return { ordered: orderedBlocks, hasCircular, warnings };
}
