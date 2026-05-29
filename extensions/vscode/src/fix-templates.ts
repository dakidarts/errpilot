import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

export interface FixTemplate {
  id: string;
  name: string;
  description: string;
  pattern: string;
  language: string;
  fixDiff: string;
  created: string;
  uses: number;
  lastUsed: string | null;
}

const TEMPLATES_KEY = 'errpilot.fixTemplates';

export function getFixTemplates(): FixTemplate[] {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  return cfg.get<FixTemplate[]>('fixTemplates') || [];
}

export async function saveFixTemplate(template: FixTemplate): Promise<void> {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const templates = cfg.get<FixTemplate[]>('fixTemplates') || [];
  const existingIdx = templates.findIndex((t) => t.id === template.id);
  if (existingIdx >= 0) {
    templates[existingIdx] = template;
  } else {
    templates.push(template);
  }
  await cfg.update('fixTemplates', templates, vscode.ConfigurationTarget.Global);
}

export async function deleteFixTemplate(id: string): Promise<void> {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const templates = cfg.get<FixTemplate[]>('fixTemplates') || [];
  const filtered = templates.filter((t) => t.id !== id);
  await cfg.update('fixTemplates', filtered, vscode.ConfigurationTarget.Global);
}

export function matchTemplateToError(
  errorText: string,
  language: string,
  templates: FixTemplate[]
): FixTemplate[] {
  const lower = errorText.toLowerCase();
  return templates
    .filter((t) => {
      if (t.language && t.language !== language && t.language !== '*') return false;
      const patternParts = t.pattern.toLowerCase().split('|');
      return patternParts.some((part) => lower.includes(part.trim()));
    })
    .sort((a, b) => b.uses - a.uses);
}

export async function createFixTemplateFromDiff(
  errorText: string,
  diff: string,
  language: string
): Promise<void> {
  const name = await vscode.window.showInputBox({
    prompt: 'Template name',
    placeHolder: 'e.g., fix-null-pointer',
    validateInput: (v) => (!v || !v.trim() ? 'Name is required' : null),
  });
  if (!name) return;

  const description = await vscode.window.showInputBox({
    prompt: 'Description (what error does this fix?)',
    placeHolder: 'Fixes null pointer when accessing user.profile',
  });
  if (description === undefined) return;

  const pattern = await vscode.window.showInputBox({
    prompt: 'Error pattern (pipe-separated keywords)',
    placeHolder: 'TypeError|null|undefined|cannot read',
    validateInput: (v) => (!v || !v.trim() ? 'Pattern is required' : null),
  });
  if (!pattern) return;

  const template: FixTemplate = {
    id: `template-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    description: description || '',
    pattern,
    language,
    fixDiff: diff,
    created: new Date().toISOString(),
    uses: 0,
    lastUsed: null,
  };

  await saveFixTemplate(template);
  void vscode.window.showInformationMessage(`Fix template "${name}" saved.`);
}

export async function showFixTemplates(): Promise<void> {
  const templates = getFixTemplates();

  if (templates.length === 0) {
    const action = await vscode.window.showInformationMessage(
      'No fix templates saved yet. Save a successful fix as a template for reuse.',
      'Create Template'
    );
    if (action === 'Create Template') {
      await vscode.commands.executeCommand('errpilot.createFixTemplate');
    }
    return;
  }

  const items = templates.map((t) => ({
    label: `$(file) ${t.name}`,
    description: `${t.language} · ${t.uses} uses`,
    detail: t.description,
    template: t,
  }));

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: `Select a template (${templates.length} total)`,
  });

  if (selected) {
    const action = await vscode.window.showQuickPick([
      { label: 'Apply Template', description: 'Apply this template to current error', action: 'apply' },
      { label: 'View Diff', description: 'View the saved fix diff', action: 'view' },
      { label: 'Delete Template', description: 'Remove this template', action: 'delete' },
    ]);

    if (action?.action === 'apply') {
      await applyFixTemplate(selected.template);
    } else if (action?.action === 'view') {
      const doc = await vscode.workspace.openTextDocument({
        content: `# ${selected.template.name}\n\n${selected.template.description}\n\n## Pattern\n\n\`${selected.template.pattern}\`\n\n## Fix Diff\n\n\`\`\`diff\n${selected.template.fixDiff}\n\`\`\``,
        language: 'markdown',
      });
      await vscode.window.showTextDocument(doc, { preview: true });
    } else if (action?.action === 'delete') {
      const confirm = await vscode.window.showWarningMessage(
        `Delete template "${selected.template.name}"?`,
        'Delete',
        'Cancel'
      );
      if (confirm === 'Delete') {
        await deleteFixTemplate(selected.template.id);
        void vscode.window.showInformationMessage(`Template "${selected.template.name}" deleted.`);
      }
    }
  }
}

async function applyFixTemplate(template: FixTemplate): Promise<void> {
  const lastDiff = (globalThis as any).__ERRPILOT_LAST_DIFF__;
  if (!lastDiff?.text) {
    void vscode.window.showWarningMessage('No diff available to apply template to.');
    return;
  }

  template.uses++;
  template.lastUsed = new Date().toISOString();
  await saveFixTemplate(template);

  await vscode.commands.executeCommand('errpilot.applyDiff', { diff: template.fixDiff });
  void vscode.window.showInformationMessage(`Applied template "${template.name}" (${template.uses} uses).`);
}

export async function createFixTemplate(): Promise<void> {
  const lastDiff = (globalThis as any).__ERRPILOT_LAST_DIFF__;
  if (!lastDiff?.text) {
    void vscode.window.showWarningMessage('No diff available. Run a fix first.');
    return;
  }

  const editor = vscode.window.activeTextEditor;
  const language = editor?.document.languageId || '*';

  const errorText = await vscode.window.showInputBox({
    prompt: 'Error pattern this fix addresses',
    placeHolder: 'TypeError: cannot read property of null',
  });
  if (!errorText) return;

  await createFixTemplateFromDiff(errorText, lastDiff.text, language);
}

export async function clearFixTemplates(): Promise<void> {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  await cfg.update('fixTemplates', [], vscode.ConfigurationTarget.Global);
  void vscode.window.showInformationMessage('All fix templates cleared.');
}
