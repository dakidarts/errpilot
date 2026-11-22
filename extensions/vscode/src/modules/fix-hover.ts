import * as vscode from 'vscode';

const FIX_COMMAND = 'errpilot.fixWithErrpilot';

export function createFixHoverMarkdown(message: string, range: vscode.Range): vscode.MarkdownString {
  const markdown = new vscode.MarkdownString();
  markdown.appendMarkdown('**');
  markdown.appendText(String(message || ''));
  markdown.appendMarkdown(
    `**  \n[Fix with ErrPilot](command:${FIX_COMMAND}?${encodeURIComponent(JSON.stringify([range]))})`
  );
  markdown.isTrusted = { enabledCommands: [FIX_COMMAND] };
  return markdown;
}
