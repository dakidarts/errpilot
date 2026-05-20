import * as vscode from 'vscode';

export interface WebviewProviderDeps {
  getWebviewHtml: (webview: vscode.Webview, context: vscode.ExtensionContext, viewMode: string) => string;
  postMessageToAll: (payload: unknown) => void;
  postProviderStateToWebview: (webview: vscode.Webview) => void;
  ensureProviderUiStateFresh: (maxAgeMs: number) => void;
  postPromptTemplates: (webview: vscode.Webview) => void;
  postPilotSnapshot: () => void;
  loadPromptPreview: (name: string) => string;
  applyPromptTemplate: (name: string) => Promise<void>;
  openPromptsFolder: () => void;
  createPromptTemplate: () => void;
  createPromptTemplateFromSelection: () => void;
  applyPatchToWorkspace: (diff: string, files?: string[], hunkPatch?: string) => Promise<void>;
  showDiffPreview: (diff: string, baseDir?: string, preferFile?: string, hunkPatch?: string) => Promise<void>;
  summarizeTerminal: (force: boolean) => Promise<void>;
  rerunSignature: (signature: string, mode: 'analyze' | 'fix') => Promise<void>;
  previewSignature: (signature: string) => Promise<void>;
  previewAndApplySignature: (signature: string) => Promise<void>;
  applySignatureFix: (signature: string) => Promise<void>;
  clearSignatureCache: (signature?: string) => void;
  openSignatureFile: (filePath: string, line?: number) => void;
  runFixProject: () => Promise<void>;
  runFixPwd: () => Promise<void>;
  runSelfHealFromEditor: () => Promise<void>;
  runBatchSummary: () => Promise<void>;
  runFromIncidentUrl: () => Promise<void>;
  runRuntimeTimelineFromWorkspace: () => Promise<void>;
  runRuntimeIntelFromWorkspace: () => Promise<void>;
  runPatchPreviewFromIncident: () => Promise<void>;
  runDiffIntelSnapshotFromEditor: () => Promise<void>;
  runMemorySuggestFromWorkspace: () => Promise<void>;
  runShareIncidentReportFromWorkspace: () => Promise<void>;
  runEvalBenchFromWorkspace: () => Promise<void>;
  runEvalReportFromWorkspace: () => Promise<void>;
  recentRuns: string[];
  lastTerminalSummary: string;
  liveTerminalText: string;
  lastDiff: { text: string; baseDir?: string } | null;
  recentRunDetails: Array<{ signature: string; count: number; lastSeen: string; label: string; language?: string; filePath?: string; sample?: string; lastSeenAt: number; line?: number }>;
  enrichSignatureCache: (details: Array<{ signature: string; count: number; lastSeen: string; label: string; language?: string; filePath?: string; sample?: string; lastSeenAt: number; line?: number }>) => Array<Record<string, unknown>>;
  pendingApplyDiff: { diff: string; files?: string[]; hunkPatch?: string } | null;
}

function handleWebviewMessage(webview: vscode.Webview, message: any, deps: WebviewProviderDeps) {
  if (message?.type === 'prompts:request') {
    deps.postPromptTemplates(webview);
  }
  if (message?.type === 'prompts:preview') {
    const preview = deps.loadPromptPreview(message.name || '');
    void webview.postMessage({ type: 'prompts:preview', name: message.name, preview });
  }
  if (message?.type === 'prompts:apply') {
    void deps.applyPromptTemplate(message.name || '');
  }
  if (message?.type === 'prompts:open') {
    void vscode.commands.executeCommand('errpilot.openPrompts');
  }
  if (message?.type === 'prompts:openFolder') {
    deps.openPromptsFolder();
  }
  if (message?.type === 'prompts:create') {
    deps.createPromptTemplate();
  }
  if (message?.type === 'prompts:createFromSelection') {
    deps.createPromptTemplateFromSelection();
  }
  if (message?.type === 'workspace:request') {
    void webview.postMessage({ type: 'workspace:trust', trusted: vscode.workspace.isTrusted, pendingApply: Boolean(deps.pendingApplyDiff) });
  }
  if (message?.type === 'workspace:trust') {
    void vscode.commands.executeCommand('workbench.trust.manage');
  }
  if (message?.type === 'applyDiff') {
    const target = message.diff || deps.lastDiff?.text || '';
    void deps.applyPatchToWorkspace(target, message.files, message.hunkPatch);
  }
  if (message?.type === 'copyDiff') {
    void vscode.env.clipboard.writeText(message.diff || deps.lastDiff?.text || '');
    void vscode.window.showInformationMessage('ErrPilot diff copied to clipboard.');
  }
  if (message?.type === 'previewDiff') {
    if (message.filePath && message.patch) {
      void deps.showDiffPreview(message.patch, deps.lastDiff?.baseDir, message.filePath, message.hunkPatch);
    }
  }
  if (message?.type === 'summarizeTerminal') {
    void deps.summarizeTerminal(false);
  }
  if (message?.type === 'signature:analyze') {
    void deps.rerunSignature(message.signature, 'analyze');
  }
  if (message?.type === 'signature:fix') {
    void deps.rerunSignature(message.signature, 'fix');
  }
  if (message?.type === 'signature:preview') {
    void deps.previewSignature(message.signature);
  }
  if (message?.type === 'signature:applyPreview') {
    void deps.previewAndApplySignature(message.signature);
  }
  if (message?.type === 'signature:apply') {
    void deps.applySignatureFix(message.signature);
  }
  if (message?.type === 'signature:clearCache') {
    deps.clearSignatureCache(message.signature);
  }
  if (message?.type === 'signature:openFile') {
    void deps.openSignatureFile(message.filePath, message.line);
  }
  if (message?.type === 'action:fixProject') {
    void deps.runFixProject();
  }
  if (message?.type === 'action:fixPwd') {
    void deps.runFixPwd();
  }
  if (message?.type === 'action:selfHeal' || message?.type === 'action:applyValidate') {
    void deps.runSelfHealFromEditor();
  }
  if (message?.type === 'action:batchSummary') {
    void deps.runBatchSummary();
  }
  if (message?.type === 'action:incident') {
    void deps.runFromIncidentUrl();
  }
  if (message?.type === 'action:timeline') {
    void deps.runRuntimeTimelineFromWorkspace();
  }
  if (message?.type === 'action:runtimeIntel') {
    void deps.runRuntimeIntelFromWorkspace();
  }
  if (message?.type === 'action:patchPreview') {
    void deps.runPatchPreviewFromIncident();
  }
  if (message?.type === 'action:diffIntel') {
    void deps.runDiffIntelSnapshotFromEditor();
  }
  if (message?.type === 'action:memorySuggest') {
    void deps.runMemorySuggestFromWorkspace();
  }
  if (message?.type === 'action:shareIncident') {
    void deps.runShareIncidentReportFromWorkspace();
  }
  if (message?.type === 'action:attachProcess') {
    void vscode.commands.executeCommand('errpilot.attachProcess');
  }
  if (message?.type === 'action:attachProcessAutopatch') {
    void vscode.commands.executeCommand('errpilot.attachProcessAutopatch');
  }
  if (message?.type === 'action:evalBench') {
    void deps.runEvalBenchFromWorkspace();
  }
  if (message?.type === 'action:evalReport') {
    void deps.runEvalReportFromWorkspace();
  }
  if (message?.type === 'action:liveFix') {
    void vscode.commands.executeCommand('errpilot.liveFix');
  }
  if (message?.type === 'action:pilotStart') {
    void vscode.commands.executeCommand('errpilot.pilotStart');
  }
  if (message?.type === 'action:pilotTail') {
    void vscode.commands.executeCommand('errpilot.pilotTail');
  }
  if (message?.type === 'action:pilotTailLive') {
    void vscode.commands.executeCommand('errpilot.pilotTailLive');
  }
  if (message?.type === 'action:pilotExplain') {
    void vscode.commands.executeCommand('errpilot.pilotExplainLastError');
  }
  if (message?.type === 'action:pilotCiCheck') {
    void vscode.commands.executeCommand('errpilot.pilotCiCheck');
  }
}

function postInitialState(webview: vscode.Webview, deps: WebviewProviderDeps) {
  webview.postMessage({ type: 'recent', text: deps.recentRuns.join('\n') || 'No runs yet.' });
  webview.postMessage({ type: 'terminal', text: deps.lastTerminalSummary });
  webview.postMessage({ type: 'terminalLive', text: deps.liveTerminalText });
  webview.postMessage({ type: 'signatures', items: deps.enrichSignatureCache(deps.recentRunDetails) });
  deps.postProviderStateToWebview(webview);
  deps.ensureProviderUiStateFresh(20000);
  deps.postPromptTemplates(webview);
  deps.postPilotSnapshot();
}

export class ErrPilotPanel {
  private static currentPanel: ErrPilotPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private readonly context: vscode.ExtensionContext;
  private readonly deps: WebviewProviderDeps;
  private readonly disposables: vscode.Disposable[] = [];

  static createOrShow(context: vscode.ExtensionContext, deps: WebviewProviderDeps): ErrPilotPanel {
    if (ErrPilotPanel.currentPanel) {
      ErrPilotPanel.currentPanel.panel.reveal(vscode.ViewColumn.One);
      return ErrPilotPanel.currentPanel;
    }
    const panel = vscode.window.createWebviewPanel(
      'errpilotPanel',
      'ErrPilot',
      vscode.ViewColumn.One,
      {
        enableScripts: true,
        retainContextWhenHidden: true,
      }
    );
    panel.iconPath = vscode.Uri.joinPath(context.extensionUri, 'media', 'img', 'vsc-colored-logo.png');
    ErrPilotPanel.currentPanel = new ErrPilotPanel(panel, context, deps);
    return ErrPilotPanel.currentPanel;
  }

  static getCurrent(): ErrPilotPanel | undefined {
    return ErrPilotPanel.currentPanel;
  }

  private constructor(panel: vscode.WebviewPanel, context: vscode.ExtensionContext, deps: WebviewProviderDeps) {
    this.panel = panel;
    this.context = context;
    this.deps = deps;
    this.panel.webview.html = deps.getWebviewHtml(this.panel.webview, this.context, 'panel');
    this.disposables.push(
      this.panel.onDidDispose(() => {
        ErrPilotPanel.currentPanel = undefined;
        for (const d of this.disposables) {
          try { d.dispose(); } catch { /* ignore */ }
        }
        this.disposables.length = 0;
      })
    );
    this.disposables.push(
      this.panel.webview.onDidReceiveMessage((message) => {
        handleWebviewMessage(this.panel.webview, message, deps);
        if (message?.type === 'ready') {
          postInitialState(this.panel.webview, deps);
        }
      })
    );
  }

  public postMessage(payload: unknown) {
    void this.panel.webview.postMessage(payload);
  }
}

export class ErrPilotSidebarProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private readonly deps: WebviewProviderDeps;

  constructor(private readonly context: vscode.ExtensionContext, deps: WebviewProviderDeps) {
    this.deps = deps;
  }

  resolveWebviewView(webviewView: vscode.WebviewView) {
    this.view = webviewView;
    webviewView.webview.options = { enableScripts: true };
    webviewView.webview.html = this.deps.getWebviewHtml(webviewView.webview, this.context, 'sidebar');
    webviewView.webview.onDidReceiveMessage((message) => {
      handleWebviewMessage(webviewView.webview, message, this.deps);
      if (message?.type === 'ready') {
        postInitialState(webviewView.webview, this.deps);
      }
    });
  }

  postMessage(payload: unknown) {
    if (!this.view) return;
    void this.view.webview.postMessage(payload);
  }
}

export class ErrPilotSettingsProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private readonly deps: WebviewProviderDeps;

  constructor(private readonly context: vscode.ExtensionContext, deps: WebviewProviderDeps) {
    this.deps = deps;
  }

  resolveWebviewView(webviewView: vscode.WebviewView) {
    this.view = webviewView;
    webviewView.webview.options = { enableScripts: true };
    webviewView.webview.html = this.deps.getWebviewHtml(webviewView.webview, this.context, 'settings');
    webviewView.webview.onDidReceiveMessage((message) => {
      if (message?.type === 'ready') {
        this.deps.postProviderStateToWebview(webviewView.webview);
        this.deps.ensureProviderUiStateFresh(20000);
      }
      if (message?.type === 'settings:update') {
        const cfg = vscode.workspace.getConfiguration('errpilot');
        let value = message.value;
        if (message.key === 'mcpServerConfigs') {
          const raw = typeof message.value === 'string' ? message.value.trim() : '';
          if (!raw) {
            value = [];
          } else {
            try {
              const parsed = JSON.parse(raw);
              if (Array.isArray(parsed)) {
                value = parsed;
              } else if (parsed && typeof parsed === 'object') {
                value = [parsed];
              } else {
                return;
              }
            } catch {
              return;
            }
          }
        }
        if (['mcpCustomPaths', 'skillsCustomPaths', 'ragCustomPaths', 'memoryCustomPaths', 'promptCustomPaths', 'providerFallbacks'].includes(message.key)) {
          value = typeof message.value === 'string'
            ? message.value.split(',').map((part: string) => part.trim()).filter(Boolean)
            : [];
        }
        void cfg.update(message.key, value, vscode.ConfigurationTarget.Global);
      }
      if (message?.type === 'settings:export') {
        const cfg = vscode.workspace.getConfiguration('errpilot');
        const settings: Record<string, unknown> = {};
        for (const key of Object.keys(cfg)) {
          settings[key] = cfg.get(key);
        }
        void vscode.env.clipboard.writeText(JSON.stringify(settings, null, 2));
        void vscode.window.showInformationMessage('ErrPilot settings copied to clipboard.');
      }
      if (message?.type === 'settings:import') {
        void vscode.window.showOpenDialog({
          canSelectMany: false,
          openLabel: 'Import Settings',
          filters: { 'JSON': ['json'] },
        }).then((uris) => {
          if (!uris || uris.length === 0) return;
          const fs = require('fs');
          const content = fs.readFileSync(uris[0].fsPath, 'utf8');
          const settings = JSON.parse(content);
          const cfg = vscode.workspace.getConfiguration('errpilot');
          for (const [key, value] of Object.entries(settings)) {
            void cfg.update(key, value, vscode.ConfigurationTarget.Global);
          }
          void vscode.window.showInformationMessage('ErrPilot settings imported.');
        });
      }
    });
  }

  postMessage(payload: unknown) {
    if (!this.view) return;
    void this.view.webview.postMessage(payload);
  }
}
