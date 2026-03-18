import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { analyzeErrorDetailed } from '../../packages/cli-node/src/engine.js';
import { resolveProviderConfig } from '../../packages/cli-node/src/config.js';
import { queryProvider } from '../../packages/cli-node/src/providers/index.js';
import { isOllamaAvailable } from '../../packages/cli-node/src/providers/ollama.js';
import { isLmStudioAvailable } from '../../packages/cli-node/src/providers/lmstudio.js';

let statusItem: vscode.StatusBarItem | undefined;
const recentRuns: string[] = [];

function recordRun(panel: ErrPilotPanel, label: string, status: string) {
  const ts = new Date().toLocaleTimeString();
  recentRuns.unshift(`${ts} • ${label} — ${status}`);
  if (recentRuns.length > 5) recentRuns.pop();
  panel.postMessage({ type: 'recent', text: recentRuns.join('\\n') });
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
        void applyPatchToWorkspace(message.diff);
      }
      if (message?.type === 'copyDiff') {
        void vscode.env.clipboard.writeText(message.diff || '');
        void vscode.window.showInformationMessage('ErrPilot diff copied to clipboard.');
      }
    });
  }

  public postMessage(payload: unknown) {
    void this.panel.webview.postMessage(payload);
  }

  private getHtml(): string {
    const nonce = String(Date.now());
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ErrPilot</title>
  <style>
    :root {
      color-scheme: light dark;
    }
    body {
      font-family: var(--vscode-font-family);
      color: var(--vscode-foreground);
      background: var(--vscode-editor-background);
      margin: 0;
      padding: 16px;
    }
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid var(--vscode-panel-border);
      padding-bottom: 12px;
      margin-bottom: 16px;
    }
    .title {
      font-size: 18px;
      font-weight: 600;
    }
    .status {
      font-size: 12px;
      color: var(--vscode-descriptionForeground);
    }
    .card {
      border: 1px solid var(--vscode-panel-border);
      border-radius: 8px;
      padding: 12px;
      margin-bottom: 12px;
      background: var(--vscode-editorWidget-background);
    }
    pre {
      white-space: pre-wrap;
      word-wrap: break-word;
      font-family: var(--vscode-editor-font-family);
      font-size: 12px;
    }
    .actions {
      display: flex;
      gap: 8px;
      margin-top: 8px;
    }
    button {
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      border: none;
      padding: 6px 10px;
      border-radius: 6px;
      cursor: pointer;
    }
    button.secondary {
      background: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="title">ErrPilot</div>
    <div class="status" id="status">Ready</div>
  </div>

  <div class="card">
    <strong>Result</strong>
    <pre id="result">Run “ErrPilot: Analyze Selection” to get started.</pre>
  </div>

  <div class="card">
    <strong>Steps</strong>
    <pre id="steps">Idle</pre>
  </div>

  <div class="card">
    <strong>Recent Runs</strong>
    <pre id="recent">No runs yet.</pre>
  </div>

  <div class="card">
    <strong>Diff</strong>
    <pre id="diff">No diff yet.</pre>
    <div class="actions">
      <button id="apply">Apply</button>
      <button class="secondary" id="copy">Copy</button>
    </div>
  </div>

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const statusEl = document.getElementById('status');
    const resultEl = document.getElementById('result');
    const stepsEl = document.getElementById('steps');
    const recentEl = document.getElementById('recent');
    const diffEl = document.getElementById('diff');
    const applyBtn = document.getElementById('apply');
    const copyBtn = document.getElementById('copy');

    applyBtn.addEventListener('click', () => {
      vscode.postMessage({ type: 'applyDiff', diff: diffEl.textContent || '' });
    });
    copyBtn.addEventListener('click', () => {
      vscode.postMessage({ type: 'copyDiff', diff: diffEl.textContent || '' });
    });

    window.addEventListener('message', (event) => {
      const message = event.data || {};
      if (message.type === 'status') {
        statusEl.textContent = message.text || 'Ready';
      }
      if (message.type === 'result') {
        resultEl.textContent = message.text || '';
        diffEl.textContent = message.diff || 'No diff found.';
      }
      if (message.type === 'steps') {
        stepsEl.textContent = message.text || 'Idle';
      }
      if (message.type === 'recent') {
        recentEl.textContent = message.text || 'No runs yet.';
      }
    });
  </script>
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
  const result = await analyzeErrorDetailed(input, { noSpinner: true, highlight: false });
  if (cwd) {
    process.chdir(prevCwd);
  }
  return { raw: result.raw || '', meta: result.meta || {} };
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

async function runProviderDoctor(): Promise<string> {
  const cfg = resolveProviderConfig({});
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
  const runCwd = getRunCwd();
  if (!runCwd) {
    void vscode.window.showErrorMessage('Open a file or folder first.');
    return;
  }
  if (!diff || diff.trim().length === 0) {
    void vscode.window.showWarningMessage('No diff to apply.');
    return;
  }
  const tmp = path.join(os.tmpdir(), `errpilot-${Date.now()}.patch`);
  fs.writeFileSync(tmp, diff, 'utf8');
  execFile('git', ['apply', tmp], { cwd: runCwd }, (err, _stdout, stderr) => {
    if (err) {
      void vscode.window.showErrorMessage(`Failed to apply patch: ${stderr || err.message}`);
      return;
    }
    void vscode.window.showInformationMessage('ErrPilot patch applied.');
  });
}

export function activate(context: vscode.ExtensionContext) {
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

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.openPanel', () => {
      ErrPilotPanel.createOrShow(context);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.analyzeSelection', async () => {
      const panel = ErrPilotPanel.createOrShow(context);
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        void vscode.window.showErrorMessage('No active editor.');
        return;
      }
      const selection = editor.selection;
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
    vscode.commands.registerCommand('errpilot.fixWithErrpilot', async () => {
      void vscode.commands.executeCommand('errpilot.analyzeSelection');
    })
  );
}

export function deactivate() {
  if (statusItem) {
    statusItem.dispose();
    statusItem = undefined;
  }
}
