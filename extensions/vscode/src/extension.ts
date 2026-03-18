import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import { analyzeErrorDetailed } from '../../packages/cli-node/src/engine.js';
import { analyzeFixDetailed } from '../../packages/cli-node/src/engine.js';
import { resolveProviderConfig } from '../../packages/cli-node/src/config.js';
import { queryProvider } from '../../packages/cli-node/src/providers/index.js';
import { isOllamaAvailable } from '../../packages/cli-node/src/providers/ollama.js';
import { isLmStudioAvailable } from '../../packages/cli-node/src/providers/lmstudio.js';
import { applyPatch as applyUnifiedPatch } from 'diff';

let statusItem: vscode.StatusBarItem | undefined;
const recentRuns: string[] = [];
let lastDiff: { text: string; baseDir?: string } | null = null;
const diagnostics = vscode.languages.createDiagnosticCollection('errpilot');

function recordRun(panel: ErrPilotPanel, label: string, status: string) {
  const ts = new Date().toLocaleTimeString();
  recentRuns.unshift(`${ts} • ${label} — ${status}`);
  if (recentRuns.length > 5) recentRuns.pop();
  panel.postMessage({ type: 'recent', text: recentRuns.join('\\n') });
}

function scanForErrors(document: vscode.TextDocument) {
  if (document.uri.scheme !== 'file') return;
  const maxLines = Math.min(document.lineCount, 5000);
  const diagnosticsList: vscode.Diagnostic[] = [];
  const pattern = /(Exception|Error|Traceback|TypeError|ReferenceError|panic:|Segmentation fault|NullPointerException|IndexError|KeyError|ValueError)/i;
  for (let i = 0; i < maxLines; i += 1) {
    const line = document.lineAt(i);
    if (pattern.test(line.text)) {
      const range = new vscode.Range(i, 0, i, Math.min(line.text.length, 200));
      const diag = new vscode.Diagnostic(range, 'ErrPilot detected an error-like line. Run ErrPilot to analyze.', vscode.DiagnosticSeverity.Information);
      diagnosticsList.push(diag);
    }
  }
  diagnostics.set(document.uri, diagnosticsList);
}

class ErrPilotPanel {
  private static currentPanel: ErrPilotPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private readonly context: vscode.ExtensionContext;

  static createOrShow(context: vscode.ExtensionContext): ErrPilotPanel {
    if (ErrPilotPanel.currentPanel) {
      ErrPilotPanel.currentPanel.panel.reveal(vscode.ViewColumn.Beside);
      return ErrPilotPanel.currentPanel;
    }
    const panel = vscode.window.createWebviewPanel(
      'errpilotPanel',
      'ErrPilot',
      vscode.ViewColumn.Beside,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
      }
    );
    ErrPilotPanel.currentPanel = new ErrPilotPanel(panel, context);
    return ErrPilotPanel.currentPanel;
  }

  private constructor(panel: vscode.WebviewPanel, context: vscode.ExtensionContext) {
    this.panel = panel;
    this.context = context;
    this.panel.webview.html = this.getHtml();
    this.panel.onDidDispose(() => {
      ErrPilotPanel.currentPanel = undefined;
    });
    this.panel.webview.onDidReceiveMessage((message) => {
      if (message?.type === 'applyDiff') {
        const target = message.diff || lastDiff?.text || '';
        void applyPatchToWorkspace(target);
      }
      if (message?.type === 'copyDiff') {
        void vscode.env.clipboard.writeText(message.diff || lastDiff?.text || '');
        void vscode.window.showInformationMessage('ErrPilot diff copied to clipboard.');
      }
    });
  }

  public postMessage(payload: unknown) {
    void this.panel.webview.postMessage(payload);
  }

  private getHtml(): string {
    const nonce = String(Date.now());
    const scriptUri = this.panel.webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'media', 'webview.js')
    );
    const styleUri = this.panel.webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'media', 'webview.css')
    );
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ErrPilot</title>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${this.panel.webview.cspSource}; script-src 'nonce-${nonce}';" />
  <link rel="stylesheet" href="${styleUri}">
</head>
<body>
  <div id="root"></div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}

function getWorkspaceRoot(): string | undefined {
  const folder = vscode.workspace.workspaceFolders?.[0];
  return folder?.uri.fsPath;
}

function getRunCwd(fallbackPath?: string): string | undefined {
  const workspaceRoot = getWorkspaceRoot();
  if (workspaceRoot) return workspaceRoot;
  if (fallbackPath) return path.dirname(fallbackPath);
  const editorPath = vscode.window.activeTextEditor?.document?.uri?.fsPath;
  return editorPath ? path.dirname(editorPath) : undefined;
}

async function runErrpilot(input: string, cwd?: string): Promise<{ raw: string; meta: any }> {
  if (!input || !input.trim()) {
    throw new Error('No error text provided.');
  }
  const prevCwd = process.cwd();
  if (cwd) {
    process.chdir(cwd);
  }
  const options = buildEngineOptions();
  const result = await analyzeErrorDetailed(input, { ...options, noSpinner: true, highlight: false });
  if (cwd) {
    process.chdir(prevCwd);
  }
  return { raw: result.raw || '', meta: result.meta || {} };
}

async function runErrpilotFix(input: string, cwd?: string): Promise<{ raw: string; formatted: string; meta: any }> {
  if (!input || !input.trim()) {
    throw new Error('No error text provided.');
  }
  const prevCwd = process.cwd();
  if (cwd) {
    process.chdir(cwd);
  }
  const options = buildEngineOptions();
  const result = await analyzeFixDetailed(input, { ...options, noSpinner: true, highlight: false });
  if (cwd) {
    process.chdir(prevCwd);
  }
  return { raw: result.raw || '', formatted: result.formatted || result.raw || '', meta: result.meta || {} };
}

function extractDiff(text: string): string | null {
  const fenced = text.match(/```diff\n([\s\S]*?)\n```/i);
  if (fenced) return fenced[1].trim();
  const idx = text.indexOf('diff --git');
  if (idx >= 0) return text.slice(idx).trim();
  const plusMinus = text.match(/(^---[\s\S]*?^\+\+\+)/m);
  if (plusMinus) return plusMinus[0].trim();
  return null;
}

function formatSteps(steps: Array<{ label: string; ms: number }>): string {
  if (!steps.length) return 'Idle';
  return steps.map((step) => `${step.label.padEnd(22)} ${step.ms}ms`).join('\\n');
}

function buildEngineOptions() {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  return {
    provider: cfg.get<string>('provider'),
    model: cfg.get<string>('model'),
    apiKey: cfg.get<string>('apiKey'),
    baseUrl: cfg.get<string>('baseUrl'),
    cache: cfg.get<boolean>('cache'),
    cacheTtlHours: cfg.get<number>('cacheTtlHours'),
    redact: cfg.get<boolean>('redact'),
    redactEmails: cfg.get<boolean>('redactEmails'),
    theme: cfg.get<string>('theme'),
    compact: cfg.get<boolean>('compact'),
    highlight: cfg.get<boolean>('highlight'),
    security: cfg.get<boolean>('security'),
    debug: cfg.get<boolean>('debug'),
  };
}

async function runProviderDoctor(): Promise<string> {
  const cfg = resolveProviderConfig(buildEngineOptions());
  const lines: string[] = [];
  lines.push(`Provider: ${cfg.provider}`);
  if (cfg.baseUrl) lines.push(`Base URL: ${cfg.baseUrl}`);
  if (cfg.host) lines.push(`Host: ${cfg.host}`);

  if (cfg.provider === 'ollama') {
    const ok = await isOllamaAvailable(cfg.host);
    lines.push(ok ? 'Ollama: reachable' : 'Ollama: not reachable');
    return lines.join('\n');
  }
  if (cfg.provider === 'lmstudio') {
    const ok = await isLmStudioAvailable(cfg.host);
    lines.push(ok ? 'LM Studio: reachable' : 'LM Studio: not reachable');
    if (!cfg.model) lines.push('Model: missing (set lmstudioModel or config model)');
    return lines.join('\n');
  }

  if (!cfg.apiKey) lines.push('API key: missing');
  if (!cfg.model) lines.push('Model: missing');
  if (!cfg.apiKey || !cfg.model) return lines.join('\n');

  const prompt = { system: 'You are a terse assistant.', user: 'ping' };
  try {
    await queryProvider(cfg, prompt);
    lines.push('Probe: ok');
  } catch (err: any) {
    lines.push(`Probe: failed (${err?.message || 'error'})`);
  }
  return lines.join('\n');
}

async function runQuickstartSample(cwd?: string): Promise<string> {
  const sample = `Traceback (most recent call last):\n  File \"app.py\", line 2, in <module>\n    print(\"age: \" + 42)\nTypeError: can only concatenate str (not \"int\") to str`;
  const prevCwd = process.cwd();
  if (cwd) process.chdir(cwd);
  const result = await analyzeErrorDetailed(sample, { noSpinner: true, highlight: false });
  if (cwd) process.chdir(prevCwd);
  return result.formatted || result.raw || '';
}

async function applyPatchToWorkspace(diff: string) {
  const runCwd = lastDiff?.baseDir || getRunCwd();
  if (!runCwd) {
    void vscode.window.showErrorMessage('Open a file or folder first.');
    return;
  }
  if (!diff || diff.trim().length === 0) {
    void vscode.window.showWarningMessage('No diff to apply.');
    return;
  }
  const blocks = parsePatchBlocks(diff);
  if (!blocks.length) {
    void vscode.window.showWarningMessage('No patch blocks found.');
    return;
  }
  let applied = 0;
  for (const block of blocks) {
    const filePath = path.isAbsolute(block.filePath) ? block.filePath : path.join(runCwd, block.filePath);
    if (!fs.existsSync(filePath)) continue;
    const original = fs.readFileSync(filePath, 'utf8');
    const patched = applyUnifiedPatch(original, block.patch);
    if (patched === false) continue;
    fs.writeFileSync(filePath, patched, 'utf8');
    applied += 1;
  }
  if (applied > 0) {
    void vscode.window.showInformationMessage(`ErrPilot applied patch to ${applied} file(s).`);
  } else {
    void vscode.window.showErrorMessage('Failed to apply patch.');
  }
}

function parsePatchBlocks(diff: string): Array<{ filePath: string; patch: string }> {
  const trimmed = diff.trim();
  if (!trimmed) return [];
  const chunks = trimmed.split(/^diff --git /m).filter(Boolean);
  const blocks = chunks.map((chunk) => `diff --git ${chunk}`.trim());
  return blocks.map((block) => {
    const match = block.match(/^\+\+\+\s+b\/(.+)$/m) || block.match(/^\+\+\+\s+(.+)$/m);
    const filePath = match ? match[1].trim() : '';
    return { filePath, patch: block };
  }).filter((entry) => entry.filePath.length > 0);
}

async function showDiffPreview(diff: string, baseDir?: string) {
  const blocks = parsePatchBlocks(diff);
  if (!blocks.length) return;
  const first = blocks[0];
  const root = baseDir || getRunCwd();
  if (!root) return;
  const originalPath = path.isAbsolute(first.filePath) ? first.filePath : path.join(root, first.filePath);
  if (!fs.existsSync(originalPath)) return;
  const original = fs.readFileSync(originalPath, 'utf8');
  const patched = applyUnifiedPatch(original, first.patch);
  if (patched === false) return;
  const originalDoc = await vscode.workspace.openTextDocument(originalPath);
  const patchedDoc = await vscode.workspace.openTextDocument({ content: patched, language: originalDoc.languageId });
  await vscode.commands.executeCommand('vscode.diff', originalDoc.uri, patchedDoc.uri, 'ErrPilot: Proposed Fix');
}

export function activate(context: vscode.ExtensionContext) {
  context.subscriptions.push(diagnostics);
  const workspacePrompts = getWorkspaceRoot()
    ? path.join(getWorkspaceRoot() as string, 'prompts')
    : null;
  const extensionPrompts = path.join(context.extensionPath, 'prompts');
  if (!process.env.ERRPILOT_PROMPTS_DIR) {
    if (workspacePrompts && fs.existsSync(workspacePrompts)) {
      process.env.ERRPILOT_PROMPTS_DIR = workspacePrompts;
    } else if (fs.existsSync(extensionPrompts)) {
      process.env.ERRPILOT_PROMPTS_DIR = extensionPrompts;
    }
  }

  statusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusItem.text = 'ErrPilot';
  statusItem.command = 'errpilot.openPanel';
  statusItem.show();
  context.subscriptions.push(statusItem);

  vscode.workspace.textDocuments.forEach(scanForErrors);
  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument(scanForErrors),
    vscode.workspace.onDidChangeTextDocument((event) => scanForErrors(event.document))
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.openPanel', () => {
      ErrPilotPanel.createOrShow(context);
    })
  );

  const codelensProvider: vscode.CodeLensProvider = {
    provideCodeLenses(document) {
      const lenses: vscode.CodeLens[] = [];
      const pattern = /(Exception|Error|Traceback|TypeError|ReferenceError|panic:|Segmentation fault|NullPointerException|IndexError|KeyError|ValueError)/i;
      for (let i = 0; i < document.lineCount; i += 1) {
        const line = document.lineAt(i);
        if (pattern.test(line.text)) {
          const range = new vscode.Range(i, 0, i, line.text.length);
          lenses.push(new vscode.CodeLens(range, {
            title: 'ErrPilot: Analyze',
            command: 'errpilot.analyzeSelection',
            arguments: [range],
          }));
          lenses.push(new vscode.CodeLens(range, {
            title: 'ErrPilot: Fix',
            command: 'errpilot.fixWithErrpilot',
            arguments: [range],
          }));
        }
      }
      return lenses;
    },
  };
  context.subscriptions.push(
    vscode.languages.registerCodeLensProvider({ scheme: 'file' }, codelensProvider)
  );

  context.subscriptions.push(
    vscode.languages.registerHoverProvider({ scheme: 'file' }, {
      provideHover(document, position) {
        const line = document.lineAt(position.line);
        const pattern = /(Exception|Error|Traceback|TypeError|ReferenceError|panic:|Segmentation fault|NullPointerException|IndexError|KeyError|ValueError)/i;
        if (!pattern.test(line.text)) return null;
        const range = new vscode.Range(position.line, 0, position.line, line.text.length);
        const args = encodeURIComponent(JSON.stringify([range]));
        const md = new vscode.MarkdownString(
          `[Analyze with ErrPilot](command:errpilot.analyzeSelection?${args}) · ` +
          `[Fix with ErrPilot](command:errpilot.fixWithErrpilot?${args})`
        );
        md.isTrusted = true;
        return new vscode.Hover(md, range);
      },
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.analyzeSelection', async (range?: vscode.Range) => {
      const panel = ErrPilotPanel.createOrShow(context);
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        void vscode.window.showErrorMessage('No active editor.');
        return;
      }
      const selection = range ?? editor.selection;
      const text = selection && !selection.isEmpty ? editor.document.getText(selection) : editor.document.lineAt(selection.active.line).text;
      const filePath = editor.document.uri.fsPath;
      panel.postMessage({ type: 'status', text: 'Analyzing selection...' });
      const start = Date.now();
      const steps: Array<{ label: string; ms: number }> = [];
      steps.push({ label: 'Collect input', ms: 0 });
      panel.postMessage({ type: 'steps', text: formatSteps(steps) });
      try {
        const result = await runErrpilot(text, getRunCwd(filePath));
        const diff = extractDiff(result.raw);
        lastDiff = diff ? { text: diff, baseDir: getRunCwd(filePath) } : null;
        steps.push({ label: 'Run provider', ms: Date.now() - start });
        steps.push({ label: 'Render output', ms: Date.now() - start });
        panel.postMessage({ type: 'steps', text: formatSteps(steps) });
        panel.postMessage({ type: 'result', text: result.raw, diff: diff || 'No diff found.' });
        panel.postMessage({ type: 'status', text: 'Done' });
        recordRun(panel, 'Analyze Selection', 'Done');
      } catch (err: any) {
        panel.postMessage({ type: 'status', text: 'Failed' });
        void vscode.window.showErrorMessage(err?.message || 'ErrPilot failed.');
        recordRun(panel, 'Analyze Selection', 'Failed');
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.analyzeFile', async () => {
      const panel = ErrPilotPanel.createOrShow(context);
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        void vscode.window.showErrorMessage('No active editor.');
        return;
      }
      const text = editor.document.getText();
      const filePath = editor.document.uri.fsPath;
      panel.postMessage({ type: 'status', text: 'Analyzing file...' });
      const start = Date.now();
      const steps: Array<{ label: string; ms: number }> = [];
      steps.push({ label: 'Collect input', ms: 0 });
      panel.postMessage({ type: 'steps', text: formatSteps(steps) });
      try {
        const result = await runErrpilot(text, getRunCwd(filePath));
        const diff = extractDiff(result.raw);
        lastDiff = diff ? { text: diff, baseDir: getRunCwd(filePath) } : null;
        steps.push({ label: 'Run provider', ms: Date.now() - start });
        steps.push({ label: 'Render output', ms: Date.now() - start });
        panel.postMessage({ type: 'steps', text: formatSteps(steps) });
        panel.postMessage({ type: 'result', text: result.raw, diff: diff || 'No diff found.' });
        panel.postMessage({ type: 'status', text: 'Done' });
        recordRun(panel, 'Analyze File', 'Done');
      } catch (err: any) {
        panel.postMessage({ type: 'status', text: 'Failed' });
        void vscode.window.showErrorMessage(err?.message || 'ErrPilot failed.');
        recordRun(panel, 'Analyze File', 'Failed');
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.analyzeLog', async () => {
      const panel = ErrPilotPanel.createOrShow(context);
      const picked = await vscode.window.showOpenDialog({
        canSelectMany: false,
        openLabel: 'Analyze Log',
        filters: { Logs: ['log', 'txt'], All: ['*'] },
      });
      if (!picked || picked.length === 0) {
        return;
      }
      const uri = picked[0];
      const text = fs.readFileSync(uri.fsPath, 'utf8');
      panel.postMessage({ type: 'status', text: `Analyzing ${path.basename(uri.fsPath)}...` });
      const start = Date.now();
      const steps: Array<{ label: string; ms: number }> = [];
      steps.push({ label: 'Collect input', ms: 0 });
      panel.postMessage({ type: 'steps', text: formatSteps(steps) });
      try {
        const result = await runErrpilot(text, getRunCwd(uri.fsPath));
        const diff = extractDiff(result.raw);
        lastDiff = diff ? { text: diff, baseDir: getRunCwd(uri.fsPath) } : null;
        steps.push({ label: 'Run provider', ms: Date.now() - start });
        steps.push({ label: 'Render output', ms: Date.now() - start });
        panel.postMessage({ type: 'steps', text: formatSteps(steps) });
        panel.postMessage({ type: 'result', text: result.raw, diff: diff || 'No diff found.' });
        panel.postMessage({ type: 'status', text: 'Done' });
        recordRun(panel, `Analyze Log (${path.basename(uri.fsPath)})`, 'Done');
      } catch (err: any) {
        panel.postMessage({ type: 'status', text: 'Failed' });
        void vscode.window.showErrorMessage(err?.message || 'ErrPilot failed.');
        recordRun(panel, `Analyze Log (${path.basename(uri.fsPath)})`, 'Failed');
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.providersDoctor', async () => {
      const panel = ErrPilotPanel.createOrShow(context);
      panel.postMessage({ type: 'status', text: 'Running providers doctor...' });
      const start = Date.now();
      const steps: Array<{ label: string; ms: number }> = [];
      steps.push({ label: 'Collect input', ms: 0 });
      panel.postMessage({ type: 'steps', text: formatSteps(steps) });
      try {
        const stdout = await runProviderDoctor();
        steps.push({ label: 'Run provider', ms: Date.now() - start });
        steps.push({ label: 'Render output', ms: Date.now() - start });
        panel.postMessage({ type: 'steps', text: formatSteps(steps) });
        panel.postMessage({ type: 'result', text: stdout.trim(), diff: 'No diff found.' });
        panel.postMessage({ type: 'status', text: 'Done' });
        recordRun(panel, 'Providers Doctor', 'Done');
      } catch (err: any) {
        panel.postMessage({ type: 'status', text: 'Failed' });
        void vscode.window.showErrorMessage(err?.message || 'ErrPilot failed.');
        recordRun(panel, 'Providers Doctor', 'Failed');
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.quickstart', async () => {
      const panel = ErrPilotPanel.createOrShow(context);
      panel.postMessage({ type: 'status', text: 'Running quickstart...' });
      const start = Date.now();
      const steps: Array<{ label: string; ms: number }> = [];
      steps.push({ label: 'Collect input', ms: 0 });
      panel.postMessage({ type: 'steps', text: formatSteps(steps) });
      try {
        const stdout = await runQuickstartSample(getRunCwd());
        steps.push({ label: 'Run provider', ms: Date.now() - start });
        steps.push({ label: 'Render output', ms: Date.now() - start });
        panel.postMessage({ type: 'steps', text: formatSteps(steps) });
        panel.postMessage({ type: 'result', text: stdout.trim(), diff: 'No diff found.' });
        panel.postMessage({ type: 'status', text: 'Done' });
        recordRun(panel, 'Quickstart', 'Done');
      } catch (err: any) {
        panel.postMessage({ type: 'status', text: 'Failed' });
        void vscode.window.showErrorMessage(err?.message || 'ErrPilot failed.');
        recordRun(panel, 'Quickstart', 'Failed');
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.fixWithErrpilot', async (range?: vscode.Range) => {
      const panel = ErrPilotPanel.createOrShow(context);
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        void vscode.window.showErrorMessage('No active editor.');
        return;
      }
      const selection = range ?? editor.selection;
      const text = selection && !selection.isEmpty ? editor.document.getText(selection) : editor.document.lineAt(selection.active.line).text;
      const filePath = editor.document.uri.fsPath;
      panel.postMessage({ type: 'status', text: 'Generating fix...' });
      const start = Date.now();
      const steps: Array<{ label: string; ms: number }> = [];
      steps.push({ label: 'Collect input', ms: 0 });
      panel.postMessage({ type: 'steps', text: formatSteps(steps) });
      try {
        const result = await runErrpilotFix(text, getRunCwd(filePath));
        const diff = extractDiff(result.raw);
        lastDiff = diff ? { text: diff, baseDir: getRunCwd(filePath) } : null;
        steps.push({ label: 'Run provider', ms: Date.now() - start });
        steps.push({ label: 'Render output', ms: Date.now() - start });
        panel.postMessage({ type: 'steps', text: formatSteps(steps) });
        panel.postMessage({ type: 'result', text: result.formatted, diff: diff || 'No diff found.' });
        panel.postMessage({ type: 'status', text: 'Done' });
        recordRun(panel, 'Fix with ErrPilot', 'Done');
        if (diff) {
          void showDiffPreview(diff, getRunCwd(filePath));
        }
      } catch (err: any) {
        panel.postMessage({ type: 'status', text: 'Failed' });
        void vscode.window.showErrorMessage(err?.message || 'ErrPilot failed.');
        recordRun(panel, 'Fix with ErrPilot', 'Failed');
      }
    })
  );
}

export function deactivate() {
  if (statusItem) {
    statusItem.dispose();
    statusItem = undefined;
  }
}
