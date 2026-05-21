import * as vscode from 'vscode';

let decorationType: vscode.TextEditorDecorationType | null = null;
let currentDecorations: Map<string, vscode.DecorationOptions[]> = new Map();

export function showInlineFixPreview(
  editor: vscode.TextEditor,
  filePath: string,
  originalLine: number,
  newContent: string,
  risk: 'low' | 'medium' | 'high'
): void {
  clearInlineFixPreview(editor);

  const colorMap = {
    low: 'rgba(0, 200, 0, 0.15)',
    medium: 'rgba(255, 200, 0, 0.15)',
    high: 'rgba(255, 100, 0, 0.15)',
  };

  const borderColorMap = {
    low: 'rgba(0, 200, 0, 0.5)',
    medium: 'rgba(255, 200, 0, 0.5)',
    high: 'rgba(255, 100, 0, 0.5)',
  };

  decorationType = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    backgroundColor: colorMap[risk],
    borderColor: borderColorMap[risk],
    borderWidth: '0 0 0 2px',
    borderStyle: 'solid',
    overviewRulerColor: borderColorMap[risk],
    overviewRulerLane: vscode.OverviewRulerLane.Right,
    after: {
      contentText: ` ErrPilot fix (${risk} risk)`,
      color: new vscode.ThemeColor('descriptionForeground'),
      margin: '0 0 0 8px',
    },
  });

  const lines = newContent.split('\n');
  const decorations: vscode.DecorationOptions[] = lines.map((line, i) => ({
    range: new vscode.Range(originalLine + i, 0, originalLine + i, 0),
    hoverMessage: new vscode.MarkdownString(`**Proposed change**\n\`\`\`\n${line}\n\`\`\``),
  }));

  editor.setDecorations(decorationType, decorations);
  currentDecorations.set(filePath, decorations);
}

export function clearInlineFixPreview(editor: vscode.TextEditor): void {
  if (decorationType) {
    editor.setDecorations(decorationType, []);
    decorationType.dispose();
    decorationType = null;
  }
  currentDecorations.clear();
}

export function showInlineFixPreviewForDiff(
  editor: vscode.TextEditor,
  diffFiles: Array<{ filePath: string; patch: string; risk: string; hunkPatches?: string[] }>
): void {
  clearInlineFixPreview(editor);

  const allDecorations: vscode.DecorationOptions[] = [];

  for (const file of diffFiles) {
    const hunks = file.hunkPatches || [file.patch];
    for (const hunk of hunks) {
      const lines = hunk.split('\n');
      let currentLine = 0;

      for (const line of lines) {
        if (line.startsWith('@@')) {
          const match = line.match(/\+(\d+)/);
          if (match) {
            currentLine = parseInt(match[1], 10) - 1;
          }
        } else if (line.startsWith('+') && !line.startsWith('+++')) {
          const decoration: vscode.DecorationOptions = {
            range: new vscode.Range(currentLine, 0, currentLine, 0),
            hoverMessage: new vscode.MarkdownString(`**Proposed: ${file.filePath}**\n\`\`\`diff\n${line}\n\`\`\``),
          };
          allDecorations.push(decoration);
        }
        if (!line.startsWith('-')) {
          currentLine++;
        }
      }
    }
  }

  if (allDecorations.length === 0) return;

  decorationType = vscode.window.createTextEditorDecorationType({
    isWholeLine: true,
    backgroundColor: 'rgba(0, 200, 0, 0.1)',
    borderColor: 'rgba(0, 200, 0, 0.4)',
    borderWidth: '0 0 0 2px',
    borderStyle: 'solid',
    overviewRulerColor: 'rgba(0, 200, 0, 0.4)',
    overviewRulerLane: vscode.OverviewRulerLane.Right,
    after: {
      contentText: ' ← ErrPilot fix',
      color: new vscode.ThemeColor('descriptionForeground'),
      margin: '0 0 0 8px',
    },
  });

  editor.setDecorations(decorationType, allDecorations);
}
