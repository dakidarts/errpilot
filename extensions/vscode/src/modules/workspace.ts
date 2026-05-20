import * as vscode from 'vscode';

export interface WorkspaceFolderInfo {
  name: string;
  uri: vscode.Uri;
  index: number;
  hasErrpilotConfig: boolean;
  fileCount: number;
  languages: Set<string>;
}

export function getWorkspaceFolders(): vscode.WorkspaceFolder[] {
  return [...(vscode.workspace.workspaceFolders || [])];
}

export function isMultiRootWorkspace(): boolean {
  return getWorkspaceFolders().length > 1;
}

export function getActiveWorkspaceFolder(): vscode.WorkspaceFolder | undefined {
  const editor = vscode.window.activeTextEditor;
  if (editor) {
    return vscode.workspace.getWorkspaceFolder(editor.document.uri);
  }
  return getWorkspaceFolders()[0];
}

export async function getWorkspaceFolderInfo(folder: vscode.WorkspaceFolder): Promise<WorkspaceFolderInfo> {
  const fileCount = await countFilesInFolder(folder.uri);
  const languages = await detectLanguagesInFolder(folder.uri);

  let hasErrpilotConfig = false;
  try {
    const configUri = vscode.Uri.joinPath(folder.uri, '.errpilot.json');
    await vscode.workspace.fs.stat(configUri);
    hasErrpilotConfig = true;
  } catch {
    // Config doesn't exist
  }

  return {
    name: folder.name,
    uri: folder.uri,
    index: folder.index,
    hasErrpilotConfig,
    fileCount,
    languages,
  };
}

async function countFilesInFolder(uri: vscode.Uri, maxDepth = 5): Promise<number> {
  let count = 0;
  try {
    const entries = await vscode.workspace.fs.readDirectory(uri);
    for (const [name, type] of entries) {
      if (name.startsWith('.') || name === 'node_modules' || name === '.git') continue;
      if (type === vscode.FileType.File) {
        count++;
      } else if (type === vscode.FileType.Directory && maxDepth > 0) {
        count += await countFilesInFolder(vscode.Uri.joinPath(uri, name), maxDepth - 1);
      }
    }
  } catch {
    // Ignore permission errors
  }
  return count;
}

async function detectLanguagesInFolder(uri: vscode.Uri, maxDepth = 3): Promise<Set<string>> {
  const languages = new Set<string>();
  try {
    const entries = await vscode.workspace.fs.readDirectory(uri);
    for (const [name, type] of entries) {
      if (name.startsWith('.') || name === 'node_modules' || name === '.git') continue;
      if (type === vscode.FileType.File) {
        const ext = name.split('.').pop()?.toLowerCase();
        if (ext) languages.add(ext);
      } else if (type === vscode.FileType.Directory && maxDepth > 0) {
        const subLangs = await detectLanguagesInFolder(vscode.Uri.joinPath(uri, name), maxDepth - 1);
        for (const lang of subLangs) {
          languages.add(lang);
        }
      }
    }
  } catch {
    // Ignore permission errors
  }
  return languages;
}

export async function showWorkspaceFolderPicker(): Promise<vscode.WorkspaceFolder | undefined> {
  const folders = getWorkspaceFolders();
  if (folders.length === 0) {
    void vscode.window.showWarningMessage('No workspace folders open.');
    return undefined;
  }
  if (folders.length === 1) {
    return folders[0];
  }

  const items = folders.map((folder) => ({
    label: `$(folder) ${folder.name}`,
    description: folder.uri.fsPath,
    folder,
  }));

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: 'Select workspace folder',
  });

  return selected?.folder;
}

export async function showWorkspaceOverview() {
  const folders = getWorkspaceFolders();
  if (folders.length === 0) {
    void vscode.window.showInformationMessage('No workspace folders open.');
    return;
  }

  const lines = [
    '# Workspace Overview',
    '',
    `**Total Folders:** ${folders.length}`,
    `**Multi-root:** ${isMultiRootWorkspace() ? 'Yes' : 'No'}`,
    '',
  ];

  for (const folder of folders) {
    const info = await getWorkspaceFolderInfo(folder);
    lines.push(
      `## ${info.name}`,
      '',
      `- **Path:** ${info.uri.fsPath}`,
      `- **Files:** ${info.fileCount}`,
      `- **Languages:** ${Array.from(info.languages).sort().join(', ') || 'None detected'}`,
      `- **Has ErrPilot Config:** ${info.hasErrpilotConfig ? 'Yes' : 'No'}`,
      ''
    );
  }

  const doc = await vscode.workspace.openTextDocument({
    content: lines.join('\n'),
    language: 'markdown',
  });
  await vscode.window.showTextDocument(doc, { preview: true });
}

export function getRunCwdForFolder(folder?: vscode.WorkspaceFolder): string | undefined {
  if (folder) {
    return folder.uri.fsPath;
  }
  const folders = getWorkspaceFolders();
  if (folders.length > 0) {
    return folders[0].uri.fsPath;
  }
  const editorPath = vscode.window.activeTextEditor?.document?.uri?.fsPath;
  return editorPath ? require('path').dirname(editorPath) : undefined;
}
