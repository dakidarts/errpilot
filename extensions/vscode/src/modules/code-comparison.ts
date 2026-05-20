import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

export interface CodeComparison {
  id: string;
  title: string;
  originalContent: string;
  modifiedContent: string;
  originalLanguage: string;
  modifiedLanguage: string;
  createdAt: string;
  metadata: Record<string, string>;
}

const COMPARISONS_DIR = '.errpilot/comparisons';

function getComparisonsDir(): string | undefined {
  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (!workspaceFolders || workspaceFolders.length === 0) {
    return undefined;
  }
  return path.join(workspaceFolders[0].uri.fsPath, COMPARISONS_DIR);
}

function ensureComparisonsDir(): string | undefined {
  const dir = getComparisonsDir();
  if (!dir) return undefined;
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
}

function saveComparison(comparison: CodeComparison): boolean {
  const dir = ensureComparisonsDir();
  if (!dir) return false;

  const filename = `${comparison.id}.json`;
  const filePath = path.join(dir, filename);

  try {
    fs.writeFileSync(filePath, JSON.stringify(comparison, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

function loadComparison(id: string): CodeComparison | undefined {
  const dir = getComparisonsDir();
  if (!dir) return undefined;

  const filePath = path.join(dir, `${id}.json`);
  if (!fs.existsSync(filePath)) return undefined;

  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(content) as CodeComparison;
  } catch {
    return undefined;
  }
}

function listComparisons(): CodeComparison[] {
  const dir = getComparisonsDir();
  if (!dir || !fs.existsSync(dir)) return [];

  const comparisons: CodeComparison[] = [];

  try {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
    for (const file of files) {
      const filePath = path.join(dir, file);
      try {
        const content = fs.readFileSync(filePath, 'utf8');
        comparisons.push(JSON.parse(content) as CodeComparison);
      } catch {
        // Skip invalid files
      }
    }
  } catch {
    // Directory read failed
  }

  return comparisons.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

function deleteComparison(id: string): boolean {
  const dir = getComparisonsDir();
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

export async function createComparisonFromSelection(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage('No active editor to create comparison.');
    return;
  }

  const selectedText = editor.document.getText(editor.selection);
  if (!selectedText) {
    void vscode.window.showWarningMessage('No text selected. Select code to compare.');
    return;
  }

  const title = await vscode.window.showInputBox({
    prompt: 'Comparison title',
    placeHolder: 'e.g., Before/After refactoring',
    validateInput: (value) => (!value || !value.trim() ? 'Title is required' : null),
  });

  if (!title) return;

  const modifiedContent = await vscode.window.showInputBox({
    prompt: 'Modified code',
    value: selectedText,
    placeHolder: 'Paste or edit the modified code',
  });

  if (modifiedContent === undefined) return;

  const comparison: CodeComparison = {
    id: generateId(),
    title,
    originalContent: selectedText,
    modifiedContent,
    originalLanguage: editor.document.languageId,
    modifiedLanguage: editor.document.languageId,
    createdAt: new Date().toISOString(),
    metadata: {
      file: editor.document.fileName,
      line: `${editor.selection.start.line + 1}-${editor.selection.end.line + 1}`,
    },
  };

  const saved = saveComparison(comparison);
  if (saved) {
    void vscode.window.showInformationMessage(`Comparison "${title}" saved.`);
    await openDiffEditor(comparison);
  } else {
    void vscode.window.showErrorMessage('Failed to save comparison.');
  }
}

export async function createComparisonFromClipboard(): Promise<void> {
  const clipboardContent = await vscode.env.clipboard.readText();
  if (!clipboardContent) {
    void vscode.window.showWarningMessage('Clipboard is empty.');
    return;
  }

  const editor = vscode.window.activeTextEditor;
  const originalContent = editor ? editor.document.getText(editor.selection) : '';

  const title = await vscode.window.showInputBox({
    prompt: 'Comparison title',
    placeHolder: 'e.g., Clipboard vs current selection',
    validateInput: (value) => (!value || !value.trim() ? 'Title is required' : null),
  });

  if (!title) return;

  const comparison: CodeComparison = {
    id: generateId(),
    title,
    originalContent: originalContent || clipboardContent,
    modifiedContent: originalContent ? clipboardContent : clipboardContent,
    originalLanguage: editor?.document.languageId || 'plaintext',
    modifiedLanguage: editor?.document.languageId || 'plaintext',
    createdAt: new Date().toISOString(),
    metadata: {
      source: 'clipboard',
      file: editor?.document.fileName || '',
    },
  };

  const saved = saveComparison(comparison);
  if (saved) {
    void vscode.window.showInformationMessage(`Comparison "${title}" saved.`);
    await openDiffEditor(comparison);
  } else {
    void vscode.window.showErrorMessage('Failed to save comparison.');
  }
}

async function openDiffEditor(comparison: CodeComparison): Promise<void> {
  const originalUri = vscode.Uri.parse(`errpilot-comparison:original/${comparison.id}`);
  const modifiedUri = vscode.Uri.parse(`errpilot-comparison:modified/${comparison.id}`);

  const originalDoc = await vscode.workspace.openTextDocument({
    content: comparison.originalContent,
    language: comparison.originalLanguage,
  });

  const modifiedDoc = await vscode.workspace.openTextDocument({
    content: comparison.modifiedContent,
    language: comparison.modifiedLanguage,
  });

  await vscode.commands.executeCommand(
    'vscode.diff',
    originalDoc.uri,
    modifiedDoc.uri,
    `${comparison.title} (Before ↔ After)`,
    { preview: true }
  );
}

export async function showComparisonLibrary(): Promise<void> {
  const comparisons = listComparisons();

  if (comparisons.length === 0) {
    const action = await vscode.window.showInformationMessage(
      'No saved comparisons. Select code and run "Create Comparison" to get started.',
      'Create Comparison',
      'Cancel'
    );

    if (action === 'Create Comparison') {
      await createComparisonFromSelection();
    }
    return;
  }

  const items: Array<{ label: string; description: string; detail: string; comparison: CodeComparison | null }> = comparisons.map((c) => ({
    label: `$(diff) ${c.title}`,
    description: new Date(c.createdAt).toLocaleDateString(),
    detail: `${c.originalLanguage} • ${c.metadata.file || 'unknown'}`,
    comparison: c,
  }));

  items.push({
    label: '$(add) Create New Comparison',
    description: 'From current selection',
    detail: '',
    comparison: null,
  });

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: `Browse ${comparisons.length} comparisons`,
  });

  if (!selected) return;

  if (!selected.comparison) {
    await createComparisonFromSelection();
    return;
  }

  const comparison = selected.comparison;
  const actions = ['Open Diff', 'Delete', 'Copy Original', 'Copy Modified'];

  const action = await vscode.window.showQuickPick(actions, {
    placeHolder: `Actions for "${comparison.title}"`,
  });

  if (action === 'Open Diff') {
    await openDiffEditor(comparison);
  } else if (action === 'Delete') {
    const confirm = await vscode.window.showWarningMessage(
      `Delete comparison "${comparison.title}"?`,
      'Delete',
      'Cancel'
    );

    if (confirm === 'Delete') {
      const deleted = deleteComparison(comparison.id);
      if (deleted) {
        void vscode.window.showInformationMessage(`Comparison "${comparison.title}" deleted.`);
      }
    }
  } else if (action === 'Copy Original') {
    await vscode.env.clipboard.writeText(comparison.originalContent);
    void vscode.window.showInformationMessage('Original content copied to clipboard.');
  } else if (action === 'Copy Modified') {
    await vscode.env.clipboard.writeText(comparison.modifiedContent);
    void vscode.window.showInformationMessage('Modified content copied to clipboard.');
  }
}

export async function compareWithFile(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage('No active editor.');
    return;
  }

  const currentContent = editor.document.getText();
  const currentLanguage = editor.document.languageId;
  const currentFile = editor.document.fileName;

  const fileUri = await vscode.window.showOpenDialog({
    canSelectFiles: true,
    canSelectFolders: false,
    canSelectMany: false,
    openLabel: 'Compare with...',
    filters: {
      'All Files': ['*'],
    },
  });

  if (!fileUri || fileUri.length === 0) return;

  const otherDoc = await vscode.workspace.openTextDocument(fileUri[0]);
  const otherContent = otherDoc.getText();
  const otherLanguage = otherDoc.languageId;

  const comparison: CodeComparison = {
    id: generateId(),
    title: `${path.basename(currentFile)} vs ${path.basename(otherDoc.fileName)}`,
    originalContent: currentContent,
    modifiedContent: otherContent,
    originalLanguage: currentLanguage,
    modifiedLanguage: otherLanguage,
    createdAt: new Date().toISOString(),
    metadata: {
      file1: currentFile,
      file2: otherDoc.fileName,
    },
  };

  saveComparison(comparison);
  await openDiffEditor(comparison);
}

export function getComparisonCount(): number {
  return listComparisons().length;
}
