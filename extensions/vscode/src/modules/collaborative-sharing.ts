import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as crypto from 'crypto';

export interface SharedIncident {
  id: string;
  shareId: string;
  title: string;
  description: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'investigating' | 'resolved' | 'closed';
  files: Array<{
    path: string;
    content: string;
    language: string;
  }>;
  errors: Array<{
    message: string;
    file: string;
    line: number;
    stack?: string;
  }>;
  analysis: string;
  fix: string;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  sharedAt?: string;
  sharedWith: string[];
}

const SHARED_DIR = '.errpilot/shared';

function getSharedDir(): string | undefined {
  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (!workspaceFolders || workspaceFolders.length === 0) {
    return undefined;
  }
  return path.join(workspaceFolders[0].uri.fsPath, SHARED_DIR);
}

function ensureSharedDir(): string | undefined {
  const dir = getSharedDir();
  if (!dir) return undefined;
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
}

function generateShareId(): string {
  return crypto.randomBytes(4).toString('hex');
}

function saveIncident(incident: SharedIncident): boolean {
  const dir = ensureSharedDir();
  if (!dir) return false;

  const filename = `${incident.id}.json`;
  const filePath = path.join(dir, filename);

  try {
    fs.writeFileSync(filePath, JSON.stringify(incident, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

function loadIncident(id: string): SharedIncident | undefined {
  const dir = getSharedDir();
  if (!dir) return undefined;

  const filePath = path.join(dir, `${id}.json`);
  if (!fs.existsSync(filePath)) return undefined;

  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(content) as SharedIncident;
  } catch {
    return undefined;
  }
}

function listIncidents(): SharedIncident[] {
  const dir = getSharedDir();
  if (!dir || !fs.existsSync(dir)) return [];

  const incidents: SharedIncident[] = [];

  try {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
    for (const file of files) {
      const filePath = path.join(dir, file);
      try {
        const content = fs.readFileSync(filePath, 'utf8');
        incidents.push(JSON.parse(content) as SharedIncident);
      } catch {
        // Skip invalid files
      }
    }
  } catch {
    // Directory read failed
  }

  return incidents.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

function deleteIncident(id: string): boolean {
  const dir = getSharedDir();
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

export async function shareIncident(): Promise<void> {
  const incidents = listIncidents();

  if (incidents.length === 0) {
    void vscode.window.showInformationMessage(
      'No incidents to share. Create an incident first using the incident panel.'
    );
    return;
  }

  const items = incidents.map((i) => ({
    label: `$(issue-opened) ${i.title}`,
    description: i.status,
    detail: `${i.severity} • ${i.errors.length} errors • ${new Date(i.updatedAt).toLocaleDateString()}`,
    incident: i,
  }));

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: 'Select incident to share',
  });

  if (!selected) return;

  const incident = selected.incident;

  const shareEmail = await vscode.window.showInputBox({
    prompt: 'Share with (email or identifier)',
    placeHolder: 'e.g., teammate@example.com',
    validateInput: (value) => (!value || !value.trim() ? 'Recipient is required' : null),
  });

  if (!shareEmail) return;

  incident.sharedWith = [...new Set([...incident.sharedWith, shareEmail])];
  incident.sharedAt = new Date().toISOString();
  incident.updatedAt = new Date().toISOString();

  const saved = saveIncident(incident);
  if (saved) {
    const shareCode = generateShareId();
    const shareMessage = [
      `# Incident Shared: ${incident.title}`,
      '',
      `**Share Code:** \`${shareCode}\``,
      `**Shared with:** ${shareEmail}`,
      `**Severity:** ${incident.severity}`,
      `**Status:** ${incident.status}`,
      '',
      '## Description',
      incident.description,
      '',
      '## Errors',
      ...incident.errors.map((e) => `- \`${e.message}\` in ${e.file}:${e.line}`),
      '',
      '## Analysis',
      incident.analysis,
      '',
      '## Fix',
      incident.fix,
      '',
      `**Tags:** ${incident.tags.join(', ')}`,
    ].join('\n');

    const actions = ['Copy to Clipboard', 'Open in Editor'];
    const action = await vscode.window.showInformationMessage(
      `Incident "${incident.title}" shared with ${shareEmail}.`,
      ...actions
    );

    if (action === 'Copy to Clipboard') {
      await vscode.env.clipboard.writeText(shareMessage);
      void vscode.window.showInformationMessage('Share details copied to clipboard.');
    } else if (action === 'Open in Editor') {
      const doc = await vscode.workspace.openTextDocument({
        content: shareMessage,
        language: 'markdown',
      });
      await vscode.window.showTextDocument(doc, { preview: true });
    }
  } else {
    void vscode.window.showErrorMessage('Failed to save shared incident.');
  }
}

export async function importSharedIncident(): Promise<void> {
  const shareData = await vscode.window.showInputBox({
    prompt: 'Paste shared incident data (JSON)',
    placeHolder: 'Paste the JSON data from a shared incident',
  });

  if (!shareData) return;

  try {
    const incident = JSON.parse(shareData) as SharedIncident;

    if (!incident.title || !incident.id) {
      throw new Error('Invalid incident data');
    }

    incident.id = generateId();
    incident.createdAt = new Date().toISOString();
    incident.updatedAt = new Date().toISOString();
    incident.sharedWith = [];

    const saved = saveIncident(incident);
    if (saved) {
      void vscode.window.showInformationMessage(`Incident "${incident.title}" imported successfully.`);
    } else {
      void vscode.window.showErrorMessage('Failed to import incident.');
    }
  } catch {
    void vscode.window.showErrorMessage('Invalid shared incident data. Please check the format.');
  }
}

export async function showSharedIncidents(): Promise<void> {
  const incidents = listIncidents();

  if (incidents.length === 0) {
    void vscode.window.showInformationMessage('No shared incidents.');
    return;
  }

  const statuses = Array.from(new Set(incidents.map((i) => i.status))).sort();

  const statusItems: Array<{ label: string; description: string; status: string }> = statuses.map((status) => ({
    label: `$(folder) ${status}`,
    description: `${incidents.filter((i) => i.status === status).length} incidents`,
    status,
  }));

  statusItems.push({
    label: '$(list-flat) Show All Incidents',
    description: `${incidents.length} incidents total`,
    status: 'all',
  });

  const selectedStatus = await vscode.window.showQuickPick(statusItems, {
    placeHolder: 'Browse shared incidents by status',
  });

  if (!selectedStatus) return;

  const filtered =
    selectedStatus.status === 'all'
      ? incidents
      : incidents.filter((i) => i.status === selectedStatus.status);

  const items = filtered.map((i) => {
    const statusIcon =
      i.status === 'resolved' ? '$(check)' :
      i.status === 'closed' ? '$(circle-slash)' :
      i.status === 'investigating' ? '$(search)' : '$(issue-opened)';
    return {
      label: `${statusIcon} ${i.title}`,
      description: i.severity,
      detail: `${i.status} • ${i.errors.length} errors • ${i.sharedWith.length} shared`,
      incident: i,
    };
  });

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: `${selectedStatus.status === 'all' ? '' : selectedStatus.status + ' '}incidents`,
  });

  if (!selected) return;

  const incident = selected.incident;
  const actions = ['View Details', 'Share', 'Update Status', 'Delete', 'Export'];

  const action = await vscode.window.showQuickPick(actions, {
    placeHolder: `Actions for "${incident.title}"`,
  });

  if (action === 'View Details') {
    await showIncidentDetails(incident);
  } else if (action === 'Share') {
    await shareIncident();
  } else if (action === 'Update Status') {
    await updateIncidentStatus(incident);
  } else if (action === 'Delete') {
    const confirm = await vscode.window.showWarningMessage(
      `Delete incident "${incident.title}"?`,
      'Delete',
      'Cancel'
    );

    if (confirm === 'Delete') {
      const deleted = deleteIncident(incident.id);
      if (deleted) {
        void vscode.window.showInformationMessage(`Incident "${incident.title}" deleted.`);
      }
    }
  } else if (action === 'Export') {
    const content = JSON.stringify(incident, null, 2);
    await vscode.env.clipboard.writeText(content);
    void vscode.window.showInformationMessage('Incident exported to clipboard.');
  }
}

async function showIncidentDetails(incident: SharedIncident): Promise<void> {
  const content = [
    `# ${incident.title}`,
    '',
    `**Status:** ${incident.status}`,
    `**Severity:** ${incident.severity}`,
    `**Created:** ${new Date(incident.createdAt).toLocaleString()}`,
    `**Updated:** ${new Date(incident.updatedAt).toLocaleString()}`,
    incident.sharedAt ? `**Shared:** ${new Date(incident.sharedAt).toLocaleString()}` : '',
    '',
    '## Description',
    incident.description,
    '',
    '## Errors',
    ...incident.errors.map((e) => `- \`${e.message}\` in \`${e.file}:${e.line}\`${e.stack ? `\n  \`\`\`\n  ${e.stack}\n  \`\`\`` : ''}`),
    '',
    '## Analysis',
    incident.analysis,
    '',
    '## Fix',
    incident.fix,
    '',
    '## Files',
    ...incident.files.map((f) => `- \`${f.path}\` (${f.language})`),
    '',
    `**Tags:** ${incident.tags.join(', ')}`,
    `**Shared with:** ${incident.sharedWith.join(', ') || 'None'}`,
  ].filter(Boolean).join('\n');

  const doc = await vscode.workspace.openTextDocument({
    content,
    language: 'markdown',
  });

  await vscode.window.showTextDocument(doc, { preview: true });
}

async function updateIncidentStatus(incident: SharedIncident): Promise<void> {
  const statuses = ['open', 'investigating', 'resolved', 'closed'].map((s) => ({
    label: s,
    description: `Mark as ${s}`,
  }));

  const selected = await vscode.window.showQuickPick(statuses, {
    placeHolder: `Current status: ${incident.status}`,
  });

  if (!selected) return;

  incident.status = selected.label as SharedIncident['status'];
  incident.updatedAt = new Date().toISOString();

  const saved = saveIncident(incident);
  if (saved) {
    void vscode.window.showInformationMessage(`Incident status updated to "${selected.label}".`);
  } else {
    void vscode.window.showErrorMessage('Failed to update incident.');
  }
}

export async function createSharedIncident(): Promise<void> {
  const title = await vscode.window.showInputBox({
    prompt: 'Incident title',
    placeHolder: 'e.g., API timeout on production',
    validateInput: (value) => (!value || !value.trim() ? 'Title is required' : null),
  });

  if (!title) return;

  const description = await vscode.window.showInputBox({
    prompt: 'Description',
    placeHolder: 'Describe the incident',
  });

  if (description === undefined) return;

  const severity = await vscode.window.showQuickPick(
    ['low', 'medium', 'high', 'critical'].map((s) => ({
      label: s,
      description: `${s} severity`,
    })),
    { placeHolder: 'Select severity' }
  );

  if (!severity) return;

  const editor = vscode.window.activeTextEditor;
  const selectedText = editor ? editor.document.getText(editor.selection) : '';

  const analysis = await vscode.window.showInputBox({
    prompt: 'Analysis',
    value: selectedText ? `Selected code:\n\`\`\`\n${selectedText}\n\`\`\`` : '',
    placeHolder: 'Root cause analysis',
  });

  if (analysis === undefined) return;

  const fix = await vscode.window.showInputBox({
    prompt: 'Fix / Solution',
    placeHolder: 'How was this resolved?',
  });

  if (fix === undefined) return;

  const incident: SharedIncident = {
    id: generateId(),
    shareId: generateShareId(),
    title,
    description: description || '',
    severity: severity.label as SharedIncident['severity'],
    status: 'open',
    files: editor
      ? [{
          path: path.basename(editor.document.fileName),
          content: selectedText || editor.document.getText(),
          language: editor.document.languageId,
        }]
      : [],
    errors: [],
    analysis: analysis || '',
    fix: fix || '',
    tags: ['custom'],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    sharedWith: [],
  };

  const saved = saveIncident(incident);
  if (saved) {
    void vscode.window.showInformationMessage(`Incident "${title}" created.`);
    await showIncidentDetails(incident);
  } else {
    void vscode.window.showErrorMessage('Failed to create incident.');
  }
}
