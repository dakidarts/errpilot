import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

export interface PromptTemplate {
  name: string;
  description: string;
  systemPrompt: string;
  userPrompt: string;
  variables: string[];
  tags: string[];
  category: 'analysis' | 'fix' | 'security' | 'performance' | 'custom';
  createdAt: string;
  updatedAt: string;
}

const DEFAULT_PROMPTS_DIR = '.errpilot/prompts';

function getPromptsDir(): string | undefined {
  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (!workspaceFolders || workspaceFolders.length === 0) {
    return undefined;
  }
  return path.join(workspaceFolders[0].uri.fsPath, DEFAULT_PROMPTS_DIR);
}

function ensurePromptsDir(): string | undefined {
  const promptsDir = getPromptsDir();
  if (!promptsDir) {
    return undefined;
  }
  if (!fs.existsSync(promptsDir)) {
    fs.mkdirSync(promptsDir, { recursive: true });
  }
  return promptsDir;
}

function promptToFilename(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '.json';
}

function filenameToPrompt(filename: string): string {
  return filename.replace('.json', '').replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export function loadPromptTemplate(name: string): PromptTemplate | undefined {
  const promptsDir = getPromptsDir();
  if (!promptsDir) return undefined;

  const filename = promptToFilename(name);
  const filePath = path.join(promptsDir, filename);

  if (!fs.existsSync(filePath)) return undefined;

  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(content) as PromptTemplate;
  } catch {
    return undefined;
  }
}

export function savePromptTemplate(template: PromptTemplate): boolean {
  const promptsDir = ensurePromptsDir();
  if (!promptsDir) return false;

  const filename = promptToFilename(template.name);
  const filePath = path.join(promptsDir, filename);

  try {
    fs.writeFileSync(filePath, JSON.stringify(template, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

export function deletePromptTemplate(name: string): boolean {
  const promptsDir = getPromptsDir();
  if (!promptsDir) return false;

  const filename = promptToFilename(name);
  const filePath = path.join(promptsDir, filename);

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

export function listPromptTemplates(): PromptTemplate[] {
  const promptsDir = getPromptsDir();
  if (!promptsDir || !fs.existsSync(promptsDir)) return [];

  const templates: PromptTemplate[] = [];

  try {
    const files = fs.readdirSync(promptsDir).filter((f) => f.endsWith('.json'));
    for (const file of files) {
      const filePath = path.join(promptsDir, file);
      try {
        const content = fs.readFileSync(filePath, 'utf8');
        const template = JSON.parse(content) as PromptTemplate;
        templates.push(template);
      } catch {
        // Skip invalid files
      }
    }
  } catch {
    // Directory read failed
  }

  return templates.sort((a, b) => a.name.localeCompare(b.name));
}

export function createDefaultTemplate(category: PromptTemplate['category']): PromptTemplate {
  const now = new Date().toISOString();
  const defaults: Record<string, Omit<PromptTemplate, 'name' | 'createdAt' | 'updatedAt'>> = {
    analysis: {
      description: 'Custom analysis prompt',
      systemPrompt: 'You are an expert code analyzer. Analyze the provided code and identify issues, improvements, and best practices.',
      userPrompt: 'Analyze the following code:\n\n```\n{{code}}\n```\n\nProvide:\n1. Issues found\n2. Suggested improvements\n3. Best practices recommendations',
      variables: ['code'],
      tags: ['analysis', 'code-review'],
      category: 'analysis',
    },
    fix: {
      description: 'Custom fix prompt',
      systemPrompt: 'You are an expert debugger. Fix the provided code issue with minimal, safe changes.',
      userPrompt: 'Fix the following issue:\n\nError: {{error}}\n\nCode:\n```\n{{code}}\n```\n\nProvide the fixed code with explanation.',
      variables: ['error', 'code'],
      tags: ['fix', 'debug'],
      category: 'fix',
    },
    security: {
      description: 'Custom security audit prompt',
      systemPrompt: 'You are a security expert. Audit the provided code for vulnerabilities and suggest secure alternatives.',
      userPrompt: 'Perform a security audit on:\n\n```\n{{code}}\n```\n\nIdentify:\n1. Vulnerabilities (CWE references)\n2. Severity ratings\n3. Secure remediation',
      variables: ['code'],
      tags: ['security', 'audit'],
      category: 'security',
    },
    performance: {
      description: 'Custom performance optimization prompt',
      systemPrompt: 'You are a performance optimization expert. Analyze and optimize the provided code for better performance.',
      userPrompt: 'Optimize the following code for performance:\n\n```\n{{code}}\n```\n\nProvide:\n1. Performance bottlenecks\n2. Optimized code\n3. Expected improvements',
      variables: ['code'],
      tags: ['performance', 'optimization'],
      category: 'performance',
    },
    custom: {
      description: 'Custom prompt template',
      systemPrompt: 'You are a helpful assistant.',
      userPrompt: '{{input}}',
      variables: ['input'],
      tags: ['custom'],
      category: 'custom',
    },
  };

  const defaultTemplate = defaults[category] || defaults.custom;

  return {
    name: `New ${category} Prompt`,
    ...defaultTemplate,
    createdAt: now,
    updatedAt: now,
  };
}

export async function openPromptEditor(template?: PromptTemplate) {
  const newTemplate = template || createDefaultTemplate('custom');

  const name = await vscode.window.showInputBox({
    prompt: 'Prompt template name',
    value: newTemplate.name,
    placeHolder: 'e.g., My Custom Analysis',
    validateInput: (value) => {
      if (!value || !value.trim()) return 'Name is required';
      if (value.length > 50) return 'Name must be 50 characters or less';
      return null;
    },
  });

  if (!name) return;

  const description = await vscode.window.showInputBox({
    prompt: 'Description',
    value: newTemplate.description,
    placeHolder: 'Brief description of what this prompt does',
  });

  if (description === undefined) return;

  const systemPrompt = await vscode.window.showInputBox({
    prompt: 'System Prompt',
    value: newTemplate.systemPrompt,
    placeHolder: 'System-level instructions for the AI',
  });

  if (systemPrompt === undefined) return;

  const userPrompt = await vscode.window.showInputBox({
    prompt: 'User Prompt',
    value: newTemplate.userPrompt,
    placeHolder: 'User-level prompt with {{variable}} placeholders',
  });

  if (userPrompt === undefined) return;

  const category = await vscode.window.showQuickPick(
    ['analysis', 'fix', 'security', 'performance', 'custom'].map((cat) => ({
      label: cat,
      description: `${cat} prompt template`,
    })),
    { placeHolder: 'Select category' }
  );

  if (!category) return;

  const templateToSave: PromptTemplate = {
    ...newTemplate,
    name,
    description: description || newTemplate.description,
    systemPrompt: systemPrompt || newTemplate.systemPrompt,
    userPrompt: userPrompt || newTemplate.userPrompt,
    category: category.label as PromptTemplate['category'],
    updatedAt: new Date().toISOString(),
  };

  const saved = savePromptTemplate(templateToSave);

  if (saved) {
    void vscode.window.showInformationMessage(`Prompt template "${name}" saved successfully.`);
  } else {
    void vscode.window.showErrorMessage('Failed to save prompt template.');
  }
}

export async function showPromptLibrary() {
  const templates = listPromptTemplates();

  if (templates.length === 0) {
    const action = await vscode.window.showInformationMessage(
      'No custom prompt templates found. Would you like to create one?',
      'Create Prompt',
      'Cancel'
    );

    if (action === 'Create Prompt') {
      await openPromptEditor();
    }
    return;
  }

  const items: Array<{ label: string; description: string; detail: string; template: PromptTemplate | null }> = templates.map((t) => ({
    label: `$(comment) ${t.name}`,
    description: t.category,
    detail: t.description,
    template: t,
  }));

  items.push({
    label: '$(add) Create New Prompt',
    description: 'Create a new prompt template',
    detail: '',
    template: null,
  });

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: `Browse ${templates.length} prompt templates`,
    matchOnDescription: true,
  });

  if (!selected) return;

  if (!selected.template) {
    await openPromptEditor();
    return;
  }

  const template = selected.template;
  const actions = ['Edit', 'Delete', 'Copy to Clipboard'];

  const action = await vscode.window.showQuickPick(actions, {
    placeHolder: `Actions for "${template.name}"`,
  });

  if (action === 'Edit') {
    await openPromptEditor(template);
  } else if (action === 'Delete') {
    const confirm = await vscode.window.showWarningMessage(
      `Delete prompt template "${template.name}"?`,
      'Delete',
      'Cancel'
    );

    if (confirm === 'Delete') {
      const deleted = deletePromptTemplate(template.name);
      if (deleted) {
        void vscode.window.showInformationMessage(`Prompt template "${template.name}" deleted.`);
      } else {
        void vscode.window.showErrorMessage('Failed to delete prompt template.');
      }
    }
  } else if (action === 'Copy to Clipboard') {
    const content = JSON.stringify(template, null, 2);
    await vscode.env.clipboard.writeText(content);
    void vscode.window.showInformationMessage('Prompt template copied to clipboard.');
  }
}

export async function applyPromptTemplate(name: string) {
  const template = loadPromptTemplate(name);
  if (!template) {
    void vscode.window.showErrorMessage(`Prompt template "${name}" not found.`);
    return;
  }

  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage('No active editor to apply prompt.');
    return;
  }

  const selectedText = editor.document.getText(editor.selection);
  let prompt = template.userPrompt;

  // Replace variables
  for (const variable of template.variables) {
    if (variable === 'code' && selectedText) {
      prompt = prompt.replace(`{{${variable}}}`, selectedText);
    } else {
      const value = await vscode.window.showInputBox({
        prompt: `Value for ${variable}`,
        placeHolder: `Enter value for ${variable}`,
      });
      prompt = prompt.replace(`{{${variable}}}`, value || '');
    }
  }

  // Open in new editor with the prompt
  const doc = await vscode.workspace.openTextDocument({
    content: `# System Prompt\n\n${template.systemPrompt}\n\n# User Prompt\n\n${prompt}`,
    language: 'markdown',
  });

  await vscode.window.showTextDocument(doc, { preview: true });
}
