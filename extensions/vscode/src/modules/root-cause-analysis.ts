import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

export interface RootCauseAnalysis {
  id: string;
  title: string;
  error: string;
  context: string;
  rootCause: string;
  contributingFactors: string[];
  suggestedFix: string;
  confidence: number;
  relatedPatterns: string[];
  timestamp: string;
}

const ANALYSES_DIR = '.errpilot/analyses';

function getAnalysesDir(): string | undefined {
  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (!workspaceFolders || workspaceFolders.length === 0) {
    return undefined;
  }
  return path.join(workspaceFolders[0].uri.fsPath, ANALYSES_DIR);
}

function ensureAnalysesDir(): string | undefined {
  const dir = getAnalysesDir();
  if (!dir) return undefined;
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
}

function saveAnalysis(analysis: RootCauseAnalysis): boolean {
  const dir = ensureAnalysesDir();
  if (!dir) return false;

  const filename = `${analysis.id}.json`;
  const filePath = path.join(dir, filename);

  try {
    fs.writeFileSync(filePath, JSON.stringify(analysis, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

function listAnalyses(): RootCauseAnalysis[] {
  const dir = getAnalysesDir();
  if (!dir || !fs.existsSync(dir)) return [];

  const analyses: RootCauseAnalysis[] = [];

  try {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
    for (const file of files) {
      const filePath = path.join(dir, file);
      try {
        const content = fs.readFileSync(filePath, 'utf8');
        analyses.push(JSON.parse(content) as RootCauseAnalysis);
      } catch {
        // Skip invalid files
      }
    }
  } catch {
    // Directory read failed
  }

  return analyses.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}

function deleteAnalysis(id: string): boolean {
  const dir = getAnalysesDir();
  if (!dir) return false;

  const filePath = path.join(dir, `${id}.json`);
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

interface ErrorContext {
  errorMessage: string;
  stackTrace: string[];
  fileContent: string;
  fileName: string;
  lineNumber: number;
  surroundingCode: string;
  diagnostics: vscode.Diagnostic[];
}

function gatherErrorContext(): ErrorContext | null {
  const editor = vscode.window.activeTextEditor;
  if (!editor) return null;

  const document = editor.document;
  const position = editor.selection.active;
  const line = position.line;

  const diagnostics = vscode.languages.getDiagnostics(document.uri);
  const lineDiagnostics = diagnostics.filter((d) => d.range.start.line === line);

  const errorMessage = lineDiagnostics.length > 0
    ? lineDiagnostics[0].message
    : 'No diagnostic at cursor position';

  const startLine = Math.max(0, line - 5);
  const endLine = Math.min(document.lineCount - 1, line + 5);
  const surroundingCode = Array.from({ length: endLine - startLine + 1 }, (_, i) =>
    document.lineAt(startLine + i).text
  ).join('\n');

  return {
    errorMessage,
    stackTrace: [],
    fileContent: document.getText(),
    fileName: document.fileName,
    lineNumber: line + 1,
    surroundingCode,
    diagnostics: lineDiagnostics,
  };
}

function analyzeErrorPattern(context: ErrorContext): RootCauseAnalysis {
  const error = context.errorMessage;
  let rootCause = 'Unable to determine root cause automatically.';
  let contributingFactors: string[] = [];
  let suggestedFix = 'Review the code around the error location.';
  let confidence = 0.5;
  let relatedPatterns: string[] = [];

  if (error.includes('Cannot read properties of') || error.includes('undefined')) {
    rootCause = 'Null reference error: attempting to access a property on an undefined or null value.';
    contributingFactors = [
      'Missing null/undefined check before property access',
      'Async data not yet loaded when accessed',
      'API response structure different than expected',
    ];
    suggestedFix = 'Use optional chaining (?.) and nullish coalescing (??) for safe access, or add explicit null checks.';
    confidence = 0.9;
    relatedPatterns = ['null-reference', 'type-mismatch'];
  } else if (error.includes('is not defined') || error.includes('ReferenceError')) {
    rootCause = 'Reference error: using a variable that has not been declared or is out of scope.';
    contributingFactors = [
      'Typo in variable name',
      'Variable declared in different scope',
      'Missing import statement',
    ];
    suggestedFix = 'Check for typos, ensure variable is declared before use, and verify scope.';
    confidence = 0.85;
    relatedPatterns = ['unresolved-variable', 'missing-import'];
  } else if (error.includes('Cannot find module')) {
    rootCause = 'Module resolution error: the imported module cannot be found.';
    contributingFactors = [
      'Package not installed',
      'Incorrect import path',
      'Missing type definitions (@types/...)',
    ];
    suggestedFix = 'Install the missing package or fix the import path.';
    confidence = 0.95;
    relatedPatterns = ['missing-import', 'type-mismatch'];
  } else if (error.includes('is not assignable to type')) {
    rootCause = 'Type mismatch: value type does not match expected type.';
    contributingFactors = [
      'Incorrect type annotation',
      'Missing type narrowing',
      'Generic type parameter mismatch',
    ];
    suggestedFix = 'Fix the value to match the expected type or update the type annotation.';
    confidence = 0.8;
    relatedPatterns = ['type-mismatch', 'null-reference'];
  } else if (error.includes('EADDRINUSE') || error.includes('address already in use')) {
    rootCause = 'Port conflict: another process is already using the requested port.';
    contributingFactors = [
      'Previous server instance not terminated',
      'Another application using the same port',
      'Zombie process holding the port',
    ];
    suggestedFix = 'Kill the process using the port or use a different port.';
    confidence = 0.9;
    relatedPatterns = ['port-in-use'];
  } else if (error.includes('Maximum call stack') || error.includes('stack size exceeded')) {
    rootCause = 'Stack overflow: infinite recursion or deeply nested calls.';
    contributingFactors = [
      'Missing base case in recursive function',
      'Circular dependency',
      'Unbounded recursion depth',
    ];
    suggestedFix = 'Add a base case to terminate recursion or convert to iterative approach.';
    confidence = 0.85;
    relatedPatterns = ['infinite-loop'];
  } else if (error.includes('ENOENT') || error.includes('no such file')) {
    rootCause = 'File not found: attempting to access a file or directory that does not exist.';
    contributingFactors = [
      'Incorrect file path',
      'File not yet created',
      'Working directory different than expected',
    ];
    suggestedFix = 'Verify the file path exists and check the working directory.';
    confidence = 0.8;
    relatedPatterns = ['missing-import'];
  } else if (error.includes('ETIMEDOUT') || error.includes('timeout')) {
    rootCause = 'Connection timeout: network request exceeded the allowed time.';
    contributingFactors = [
      'Slow network connection',
      'Server not responding',
      'Timeout value too low',
    ];
    suggestedFix = 'Increase timeout value, check network connectivity, or add retry logic.';
    confidence = 0.75;
    relatedPatterns = ['unhandled-promise'];
  } else {
    rootCause = `Error: ${error}. Manual investigation required.`;
    contributingFactors = [
      'Review the error message and stack trace',
      'Check recent code changes',
      'Verify environment configuration',
    ];
    suggestedFix = 'Analyze the error context and surrounding code for clues.';
    confidence = 0.4;
    relatedPatterns = [];
  }

  return {
    id: generateId(),
    title: `Analysis: ${error.substring(0, 50)}${error.length > 50 ? '...' : ''}`,
    error,
    context: context.surroundingCode,
    rootCause,
    contributingFactors,
    suggestedFix,
    confidence,
    relatedPatterns,
    timestamp: new Date().toISOString(),
  };
}

export async function performRootCauseAnalysis(): Promise<void> {
  const context = gatherErrorContext();
  if (!context) {
    void vscode.window.showWarningMessage('No active editor to analyze.');
    return;
  }

  const analysis = analyzeErrorPattern(context);

  saveAnalysis(analysis);

  const content = [
    `# Root Cause Analysis`,
    '',
    `**Error:** \`${analysis.error}\``,
    `**File:** ${context.fileName}`,
    `**Line:** ${context.lineNumber}`,
    `**Confidence:** ${(analysis.confidence * 100).toFixed(0)}%`,
    `**Timestamp:** ${new Date(analysis.timestamp).toLocaleString()}`,
    '',
    '## Root Cause',
    analysis.rootCause,
    '',
    '## Contributing Factors',
    ...analysis.contributingFactors.map((f, i) => `${i + 1}. ${f}`),
    '',
    '## Suggested Fix',
    analysis.suggestedFix,
    '',
    '## Context',
    '```',
    analysis.context,
    '```',
    '',
    analysis.relatedPatterns.length > 0
      ? `**Related Patterns:** ${analysis.relatedPatterns.join(', ')}`
      : '',
  ].filter(Boolean).join('\n');

  const doc = await vscode.workspace.openTextDocument({
    content,
    language: 'markdown',
  });

  await vscode.window.showTextDocument(doc, { preview: true });

  void vscode.window.showInformationMessage(
    `Root cause analysis complete (${(analysis.confidence * 100).toFixed(0)}% confidence).`
  );
}

export async function showAnalysisHistory(): Promise<void> {
  const analyses = listAnalyses();

  if (analyses.length === 0) {
    void vscode.window.showInformationMessage('No root cause analyses found.');
    return;
  }

  const items = analyses.map((a) => {
    const confidenceIcon =
      a.confidence >= 0.8 ? '$(check)' :
      a.confidence >= 0.6 ? '$(warning)' : '$(error)';
    return {
      label: `${confidenceIcon} ${a.title}`,
      description: `${(a.confidence * 100).toFixed(0)}% confidence`,
      detail: `${new Date(a.timestamp).toLocaleDateString()} • ${a.relatedPatterns.length} related patterns`,
      analysis: a,
    };
  });

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: `Browse ${analyses.length} analyses`,
  });

  if (!selected) return;

  const analysis = selected.analysis;
  const actions = ['View Details', 'Delete', 'Copy'];

  const action = await vscode.window.showQuickPick(actions, {
    placeHolder: `Actions for "${analysis.title}"`,
  });

  if (action === 'View Details') {
    const content = [
      `# ${analysis.title}`,
      '',
      `**Error:** \`${analysis.error}\``,
      `**Confidence:** ${(analysis.confidence * 100).toFixed(0)}%`,
      `**Timestamp:** ${new Date(analysis.timestamp).toLocaleString()}`,
      '',
      '## Root Cause',
      analysis.rootCause,
      '',
      '## Contributing Factors',
      ...analysis.contributingFactors.map((f, i) => `${i + 1}. ${f}`),
      '',
      '## Suggested Fix',
      analysis.suggestedFix,
      '',
      '## Context',
      '```',
      analysis.context,
      '```',
      '',
      analysis.relatedPatterns.length > 0
        ? `**Related Patterns:** ${analysis.relatedPatterns.join(', ')}`
        : '',
    ].filter(Boolean).join('\n');

    const doc = await vscode.workspace.openTextDocument({
      content,
      language: 'markdown',
    });

    await vscode.window.showTextDocument(doc, { preview: true });
  } else if (action === 'Delete') {
    const confirm = await vscode.window.showWarningMessage(
      `Delete analysis "${analysis.title}"?`,
      'Delete',
      'Cancel'
    );

    if (confirm === 'Delete') {
      const deleted = deleteAnalysis(analysis.id);
      if (deleted) {
        void vscode.window.showInformationMessage(`Analysis "${analysis.title}" deleted.`);
      }
    }
  } else if (action === 'Copy') {
    const content = JSON.stringify(analysis, null, 2);
    await vscode.env.clipboard.writeText(content);
    void vscode.window.showInformationMessage('Analysis copied to clipboard.');
  }
}

export async function analyzeSelection(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage('No active editor.');
    return;
  }

  const selectedText = editor.document.getText(editor.selection);
  if (!selectedText) {
    void vscode.window.showWarningMessage('No text selected.');
    return;
  }

  const diagnostics = vscode.languages.getDiagnostics(editor.document.uri);
  const lineDiagnostics = diagnostics.filter((d) =>
    d.range.start.line >= editor.selection.start.line &&
    d.range.end.line <= editor.selection.end.line
  );

  const errorMessages = lineDiagnostics.map((d) => d.message).join('\n');

  const context: ErrorContext = {
    errorMessage: errorMessages || 'No diagnostics in selection',
    stackTrace: [],
    fileContent: selectedText,
    fileName: editor.document.fileName,
    lineNumber: editor.selection.start.line + 1,
    surroundingCode: selectedText,
    diagnostics: lineDiagnostics,
  };

  const analysis = analyzeErrorPattern(context);
  analysis.title = `Analysis: ${path.basename(editor.document.fileName)}:${editor.selection.start.line + 1}`;

  saveAnalysis(analysis);

  const content = [
    `# Root Cause Analysis`,
    '',
    `**Error:** \`${analysis.error}\``,
    `**File:** ${context.fileName}`,
    `**Line:** ${context.lineNumber}`,
    `**Confidence:** ${(analysis.confidence * 100).toFixed(0)}%`,
    '',
    '## Root Cause',
    analysis.rootCause,
    '',
    '## Contributing Factors',
    ...analysis.contributingFactors.map((f, i) => `${i + 1}. ${f}`),
    '',
    '## Suggested Fix',
    analysis.suggestedFix,
    '',
    '## Selected Code',
    '```',
    analysis.context,
    '```',
  ].filter(Boolean).join('\n');

  const doc = await vscode.workspace.openTextDocument({
    content,
    language: 'markdown',
  });

  await vscode.window.showTextDocument(doc, { preview: true });
}

export function getAnalysisCount(): number {
  return listAnalyses().length;
}
