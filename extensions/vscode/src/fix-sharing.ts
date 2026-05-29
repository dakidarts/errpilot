import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

export interface FixExport {
  version: string;
  exportedAt: string;
  author: string;
  description: string;
  errorText: string;
  diff: string;
  language: string;
  provider: string;
  model: string;
  safetyScore: number;
  confidenceScore: number;
  policyViolations: number;
  tags: string[];
}

export async function exportFix(): Promise<void> {
  const lastDiff = (globalThis as any).__ERRPILOT_LAST_DIFF__;
  if (!lastDiff?.text) {
    void vscode.window.showWarningMessage('No diff available to export. Run a fix first.');
    return;
  }

  const description = await vscode.window.showInputBox({
    prompt: 'Fix description',
    placeHolder: 'e.g., Fix null pointer in user profile',
    validateInput: (v) => (!v || !v.trim() ? 'Description is required' : null),
  });
  if (!description) return;

  const tagsInput = await vscode.window.showInputBox({
    prompt: 'Tags (comma-separated)',
    placeHolder: 'e.g., null-safety, user-profile, urgent',
  });
  const tags = tagsInput ? tagsInput.split(',').map((t) => t.trim()).filter(Boolean) : [];

  const errorText = await vscode.window.showInputBox({
    prompt: 'Original error text (optional)',
    placeHolder: 'The error that this fix addresses',
  });

  const cfg = vscode.workspace.getConfiguration('errpilot');
  const provider = cfg.get<string>('provider') || 'unknown';
  const model = cfg.get<string>('model') || 'unknown';

  const exportData: FixExport = {
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    author: os.userInfo().username,
    description,
    errorText: errorText || '',
    diff: lastDiff.text,
    language: vscode.window.activeTextEditor?.document.languageId || '*',
    provider,
    model,
    safetyScore: 0,
    confidenceScore: 0,
    policyViolations: 0,
    tags,
  };

  const saveUri = await vscode.window.showSaveDialog({
    filters: { 'Fix Export': ['json'] },
    defaultUri: vscode.Uri.file(
      path.join(
        lastDiff.baseDir || os.homedir(),
        `errpilot-fix-${description.replace(/\s+/g, '-').substring(0, 30)}-${new Date().toISOString().split('T')[0]}.json`
      )
    ),
    title: 'Export Fix',
  });

  if (!saveUri) return;

  fs.writeFileSync(saveUri.fsPath, JSON.stringify(exportData, null, 2), 'utf8');
  void vscode.window.showInformationMessage(`Fix exported to ${saveUri.fsPath}`);
}

export async function importFix(): Promise<void> {
  const openUri = await vscode.window.showOpenDialog({
    filters: { 'Fix Export': ['json'] },
    canSelectMany: false,
    title: 'Import Fix',
  });

  if (!openUri || openUri.length === 0) return;

  const content = fs.readFileSync(openUri[0].fsPath, 'utf8');
  let exportData: FixExport;

  try {
    exportData = JSON.parse(content);
  } catch {
    void vscode.window.showErrorMessage('Invalid fix export file.');
    return;
  }

  if (!exportData.diff) {
    void vscode.window.showErrorMessage('No diff found in fix export.');
    return;
  }

  const content2 = [
    `# Imported Fix`,
    '',
    `**Description:** ${exportData.description}`,
    `**Author:** ${exportData.author}`,
    `**Date:** ${new Date(exportData.exportedAt).toLocaleString()}`,
    `**Provider:** ${exportData.provider} / ${exportData.model}`,
    `**Language:** ${exportData.language}`,
    `**Tags:** ${exportData.tags.join(', ') || 'none'}`,
    '',
    `## Error`,
    '',
    exportData.errorText || 'N/A',
    '',
    `## Fix Diff`,
    '',
    `\`\`\`diff`,
    exportData.diff,
    `\`\`\``,
  ].join('\n');

  const doc = await vscode.workspace.openTextDocument({
    content: content2,
    language: 'markdown',
  });

  await vscode.window.showTextDocument(doc, { preview: true });

  const apply = await vscode.window.showInformationMessage(
    `Import fix by ${exportData.author}? (${exportData.description})`,
    'Apply',
    'View Only',
    'Cancel'
  );

  if (apply === 'Apply') {
    await vscode.commands.executeCommand('errpilot.applyDiff', { diff: exportData.diff });
  }
}

export async function exportFixHistory(): Promise<void> {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const outcomes = cfg.get<any[]>('fixOutcomes') || [];
  const clusters = cfg.get<any[]>('errorClusters') || [];
  const templates = cfg.get<any[]>('fixTemplates') || [];
  const comparisons = cfg.get<any[]>('providerComparisons') || [];

  const exportData = {
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    author: os.userInfo().username,
    fixOutcomes: outcomes,
    errorClusters: clusters,
    fixTemplates: templates,
    providerComparisons: comparisons,
  };

  const saveUri = await vscode.window.showSaveDialog({
    filters: { 'Fix History Export': ['json'] },
    defaultUri: vscode.Uri.file(
      path.join(os.homedir(), `errpilot-history-${new Date().toISOString().split('T')[0]}.json`)
    ),
    title: 'Export Fix History',
  });

  if (!saveUri) return;

  fs.writeFileSync(saveUri.fsPath, JSON.stringify(exportData, null, 2), 'utf8');
  void vscode.window.showInformationMessage(`Fix history exported to ${saveUri.fsPath}`);
}

export async function importFixHistory(): Promise<void> {
  const openUri = await vscode.window.showOpenDialog({
    filters: { 'Fix History Export': ['json'] },
    canSelectMany: false,
    title: 'Import Fix History',
  });

  if (!openUri || openUri.length === 0) return;

  const content = fs.readFileSync(openUri[0].fsPath, 'utf8');
  let exportData: any;

  try {
    exportData = JSON.parse(content);
  } catch {
    void vscode.window.showErrorMessage('Invalid fix history file.');
    return;
  }

  const cfg = vscode.workspace.getConfiguration('errpilot');

  if (exportData.fixOutcomes) {
    const existing = cfg.get<any[]>('fixOutcomes') || [];
    await cfg.update('fixOutcomes', [...exportData.fixOutcomes, ...existing].slice(0, 200), vscode.ConfigurationTarget.Global);
  }

  if (exportData.errorClusters) {
    const existing = cfg.get<any[]>('errorClusters') || [];
    await cfg.update('errorClusters', [...exportData.errorClusters, ...existing].slice(0, 200), vscode.ConfigurationTarget.Global);
  }

  if (exportData.fixTemplates) {
    const existing = cfg.get<any[]>('fixTemplates') || [];
    await cfg.update('fixTemplates', [...exportData.fixTemplates, ...existing], vscode.ConfigurationTarget.Global);
  }

  if (exportData.providerComparisons) {
    const existing = cfg.get<any[]>('providerComparisons') || [];
    await cfg.update('providerComparisons', [...exportData.providerComparisons, ...existing].slice(0, 50), vscode.ConfigurationTarget.Global);
  }

  void vscode.window.showInformationMessage('Fix history imported successfully.');
}
