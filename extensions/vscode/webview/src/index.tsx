import React, { useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';

declare function acquireVsCodeApi(): any;

const vscode = acquireVsCodeApi();

const VALID_MESSAGE_TYPES = new Set([
  'status', 'result', 'steps', 'recent', 'terminal', 'terminalLive',
  'settings:data', 'signatures', 'providers:data', 'providers:auto',
  'providers:doctor', 'providers:models', 'prompts:data', 'prompts:preview',
  'prompts:active', 'diagnostics:data', 'diagnostics:checkerStatus',
  'diagnostics:exported', 'liveFix', 'workspace:trust', 'provider:state',
  'pilot:data', 'pilot:state', 'clipboard:fallback', 'toast', 'progress',
  'info', 'applyDiff', 'copyDiff', 'previewDiff', 'summarizeTerminal',
  'signature:analyze', 'signature:fix', 'signature:preview',
  'signature:applyPreview', 'signature:apply', 'signature:clearCache',
  'signature:openFile', 'action:fixProject', 'action:fixPwd',
  'action:selfHeal', 'action:applyValidate', 'action:batchSummary',
  'action:incident', 'action:timeline', 'action:runtimeIntel',
  'action:patchPreview', 'action:diffIntel', 'action:memorySuggest',
  'action:shareIncident', 'action:attachProcess',
  'action:attachProcessAutopatch', 'action:evalBench', 'action:evalReport',
  'action:liveFix', 'action:pilotStart', 'action:pilotTail',
  'action:pilotTailLive', 'action:pilotExplain', 'action:pilotCiCheck',
  'action:analyzeFile', 'action:fixFile', 'action:checkProvider',
  'prompts:request', 'prompts:open', 'prompts:openFolder',
  'prompts:create', 'prompts:createFromSelection', 'prompts:apply',
  'workspace:request', 'workspace:trust', 'providers:request',
  'providers:switch', 'providers:doctor', 'providers:doctorAll',
  'providers:models', 'providers:auto', 'settings:request',
  'settings:update', 'settings:applyPreset', 'settings:applyProfile',
  'settings:deleteProfile', 'settings:export', 'settings:exportProfiles',
  'settings:import', 'settings:importProfiles', 'settings:resetAnimation',
  'settings:resetDotColors', 'settings:resetSafetyThresholds',
  'settings:saveProfile', 'diagnostics:request', 'diagnostics:export',
  'diagnostics:copy', 'diagnostics:copyJson', 'diagnostics:copyJsonl',
  'diagnostics:copyCsv', 'diagnostics:run', 'diagnostics:batch',
  'diagnostics:batchClear', 'diagnostics:cache', 'diagnostics:cacheClear',
  'diagnostics:confidence', 'diagnostics:confidenceClear',
  'diagnostics:context', 'diagnostics:contextClear', 'diagnostics:incident',
  'diagnostics:incidentClear', 'diagnostics:metrics',
  'diagnostics:metricsClear', 'diagnostics:plugins',
  'diagnostics:pluginsClear', 'diagnostics:redact',
  'diagnostics:redactClear', 'diagnostics:rollback',
  'diagnostics:rollbackClear', 'diagnostics:summary',
  'diagnostics:summaryClear', 'diagnostics:telemetry',
  'diagnostics:telemetryClear', 'diagnostics:triage',
  'diagnostics:triageClear', 'mcp:probeAll', 'mcp:quickAdd',
  'runtime:request', 'runtime:refresh', 'runtime:openFile',
  'runtime:explain', 'runtime:explainConfidence',
  'runtime:settings:request', 'runtime:settings:update', 'ready',
  'link:open',
]);

const QUICK_RUNTIME_ACTIONS = [
  { label: 'Refresh', type: 'runtime:refresh' },
  { label: 'Explain Last Error', type: 'runtime:explain' },
  { label: 'Live Feed', type: 'action:pilotTailLive' },
  { label: 'Attach Process', type: 'action:attachProcess' },
] as const;

const ADVANCED_RUNTIME_ACTIONS = [
  { label: 'Why Confidence', type: 'runtime:explainConfidence' },
  { label: 'Pilot Tail', type: 'action:pilotTail' },
  { label: 'Attach + Autopatch', type: 'action:attachProcessAutopatch' },
  { label: 'Incident From URL', type: 'action:incident' },
  { label: 'Apply + Validate', type: 'action:applyValidate' },
  { label: 'Timeline', type: 'action:timeline' },
  { label: 'Runtime Intel', type: 'action:runtimeIntel' },
  { label: 'Patch Preview', type: 'action:patchPreview' },
  { label: 'Diff Intel', type: 'action:diffIntel' },
  { label: 'Memory Suggest', type: 'action:memorySuggest' },
  { label: 'Share Incident', type: 'action:shareIncident' },
  { label: 'Pilot CI Check', type: 'action:pilotCiCheck', primary: true },
] as const;

function isValidMessage(message: unknown): message is Record<string, unknown> {
  if (!message || typeof message !== 'object') return false;
  const obj = message as Record<string, unknown>;
  return typeof obj.type === 'string' && VALID_MESSAGE_TYPES.has(obj.type);
}

type State = {
  status: string;
  steps: string;
  recent: string;
  result: string;
  diff: string;
  fixSafety: string;
  fixSafetyScore: number | null;
  terminal: string;
  terminalLastSummaryAt: number | null;
  terminalLive: string;
  terminalErrorsOnly: boolean;
  diffFiles: Array<{ filePath: string; patch: string; added: number; removed: number; hunks: number; risk: string; sizeBytes: number; language: string; hunkHeaders: string[]; hunkSnippets: string[]; hunkPatches: string[]; selected: boolean }>;
  confidence: { score?: number; level?: string } | null;
  confidenceReason: string;
  triage: { lanes?: Record<string, string>; failedLanes?: number; laneCount?: number } | null;
  mcp: { environment?: string; reason?: string; calls?: Array<{ server?: string; tool?: string; sourcePlatform?: string; sourceId?: string }>; errors?: Array<{ server?: string; error?: string }> } | null;
  mcpSources: Array<{ platform?: string; path?: string; serverCount?: number; callableCount?: number; exists?: boolean }>;
  citations: Array<{ filePath: string; startLine: number; endLine: number; score: number; excerpt: string }>;
  policy: { summary?: { total?: number; high?: number; medium?: number; low?: number }; violations?: Array<{ id: string; severity: string; filePath: string; message: string; suggestion: string }> } | null;
  diffIntelligence: { summary?: { totalHunks?: number; highRisk?: number; mediumRisk?: number; lowRisk?: number }; hunks?: Array<{ commentary: string; risk: string; filePath: string; header: string }> } | null;
  similarFixes: Array<{ signature?: string; summary?: string; score?: number; outcome?: string }>;
  skills: { selected?: Array<{ id?: string; name?: string; score?: number; sourceType?: string; sourcePlatform?: string; summary?: string }>; contextChars?: number } | null;
  memoryStats: { total?: number; accepted?: number; rejected?: number; acceptanceRate?: number } | null;
  pilotWorkspace: string;
  pilotEvents: Array<{ id?: string; ts?: string; source?: string; severity?: string; message?: string; location?: { file?: string; line?: number; col?: number } }>;
  pilotClusters: Array<{ clusterId?: string; groupingMode?: string; count?: number; severity?: string; message?: string; rootCause?: string; suggestion?: string; lastSeen?: string }>;
  settings: Record<string, any> | null;
  promptTemplates: Array<{ name: string; title?: string; tags?: string[]; summary?: string }>;
  promptPreview: string;
  promptActive: string;
  promptSelected: string;
  promptSearch: string;
  promptTag: string;
  promptAutoOpened: boolean;
  signatures: string;
  signatureItems: Array<{ signature: string; count: number; lastSeen: string; label: string; language?: string; filePath?: string; sample?: string; lastSeenAt?: number; line?: number; cacheAgeMs?: number }>;
  signatureGroupBy: 'none' | 'language' | 'file';
  trendWindow: 'last10' | 'lastHour';
  providers: Array<{ id: string; label: string; type: string; baseUrl: string; apiKeyEnv: string; apiKeySet: boolean; active: boolean; fallbackProviders?: string[]; fallbackAuto?: boolean; deprecated?: boolean; capabilities?: { streaming?: boolean; toolUse?: boolean; vision?: boolean; reasoning?: boolean; embeddings?: boolean; modelDiscovery?: boolean }; perf?: { total: number; success: number; failure: number; avgLatencyMs: number; lastLatencyMs: number; successRate: number; latencyP50Ms?: number; latencyP95Ms?: number; lastModel?: string; lastSeen?: string; lastTs?: number; modelCount?: number; latencies?: number[] } | null }>;
  providerAuto: Array<{ id: string; ok: boolean; host: string }>;
  providerAutoTs: number | null;
  providerDoctor: { provider: string; baseUrl?: string; message: string; ok?: boolean } | null;
  providerModels: { provider: string; count: number; text: string; list: string[]; cached: boolean } | null;
  providerModelsFilter: string;
  providerFilter: 'all' | 'local' | 'cloud';
  providerSort: 'name' | 'success' | 'latency';
  settingsSearch: string;
  diagnostics: string;
  diagnosticsCheckerStatus: string;
  diagnosticsExportNote: string;
  diagnosticsSearch: string;
  liveFixActive: boolean;
  liveFixPath: string;
  workspaceTrusted: boolean;
  trustPendingApply: boolean;
  recentUpdates: Record<string, number>;
  updateDotFadeMs: number;
  updateDotPulseEnabled: boolean;
  updateDotColors: { error?: string; warning?: string; info?: string };
  providerStatus: {
    state: 'checking' | 'connected' | 'warning' | 'offline';
    text: string;
    provider?: string;
    detail?: string;
    checkedAt?: number;
    consecutiveFailures?: number;
    isOffline?: boolean;
  };
  toasts: Array<{ id: number; message: string; type: 'info' | 'success' | 'warning' | 'error' }>;
  progress: { visible: boolean; label: string; percent?: number };
};

type IconName =
  | 'actions' | 'overview' | 'analysis' | 'runtime' | 'fix' | 'signatures'
  | 'provider' | 'behavior' | 'intelligence' | 'output' | 'terminal'
  | 'catalog' | 'health' | 'prompt' | 'incidents'
  | 'system' | 'moon' | 'sun';

type MenuItem = {
  key: string;
  label: string;
  icon: IconName;
};

const ICON_PATHS: Record<IconName, string> = {
  actions: 'M9 5v14l11-7-11-7Z',
  overview: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
  analysis: 'M10.8 17.6a6.8 6.8 0 1 1 0-13.6 6.8 6.8 0 0 1 0 13.6Z M16 16l4.5 4.5',
  runtime: 'M3 12h3l2-6 4 12 3-9 2 3h4',
  fix: 'M14.7 6.3a5 5 0 0 0-6.4 6.4L3.5 17.5a2.1 2.1 0 0 0 3 3l4.8-4.8a5 5 0 0 0 6.4-6.4L14.5 12.5l-3-3 3.2-3.2Z',
  signatures: 'M12 3 21 8l-9 5-9-5 9-5Z M3 12l9 5 9-5 M3 16l9 5 9-5',
  provider: 'M7 18h10a4 4 0 0 0 .3-8 6 6 0 0 0-11.4 1.8A3.5 3.5 0 0 0 7 18Z',
  behavior: 'M4 6h16 M4 12h16 M4 18h16 M8 4v4 M15 10v4 M11 16v4',
  intelligence: 'M12 3v3 M12 18v3 M3 12h3 M18 12h3 M5.6 5.6l2.1 2.1 M16.3 16.3l2.1 2.1 M18.4 5.6l-2.1 2.1 M7.7 16.3l-2.1 2.1 M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
  output: 'M6 3h9l4 4v14H6z M15 3v5h5 M9 12h7 M9 16h7',
  terminal: 'M4 5h16v14H4z M7 9l3 3-3 3 M13 15h4',
  catalog: 'M4 5h16 M4 12h16 M4 19h16 M7 5v.01 M7 12v.01 M7 19v.01',
  health: 'M12 3 20 6v5c0 5-3.4 8.4-8 10-4.6-1.6-8-5-8-10V6l8-3Z M12 8v7 M8.5 11.5h7',
  prompt: 'M5 3h10l4 4v8 M15 3v5h5 M8 12h4 M8 16h3 M14 18l5-5 2 2-5 5-3 1 1-3Z',
  incidents: 'M12 3 21 19H3L12 3Z M12 9v4 M12 16v.01',
  system: 'M4 5h16v11H4z M9 20h6 M12 16v4',
  moon: 'M19.5 14.5A8 8 0 0 1 9.5 4.5 8 8 0 1 0 19.5 14.5Z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z M12 2v3 M12 19v3 M4.9 4.9 7 7 M17 17l2.1 2.1 M2 12h3 M19 12h3 M4.9 19.1 7 17 M17 7l2.1-2.1',
};

const SettingsSearchContext = React.createContext('');

function AppIcon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      className={className ? `app-icon ${className}` : 'app-icon'}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

function SearchableSetting({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: React.ReactNode;
}) {
  const query = useContext(SettingsSearchContext).trim().toLocaleLowerCase();
  const searchableText = `${label} ${help || ''}`.toLocaleLowerCase();
  const matches = !query || searchableText.includes(query);
  return (
    <div className="setting" hidden={!matches}>
      {children}
    </div>
  );
}

function matchesSettingsSearch(query: string, text: string) {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  return !normalizedQuery || text.toLocaleLowerCase().includes(normalizedQuery);
}

const initialState: State = {
  status: 'Ready',
  steps: 'Idle',
  recent: 'No runs yet.',
  result: 'Run “ErrPilot: Analyze Selection” to get started.',
  diff: 'No diff yet.',
  fixSafety: 'No safety notes yet.',
  fixSafetyScore: null,
  terminal: 'No terminal summary yet.',
  terminalLastSummaryAt: null,
  terminalLive: 'No terminal stream yet.',
  terminalErrorsOnly: false,
  diffFiles: [],
  confidence: null,
  confidenceReason: '',
  triage: null,
  mcp: null,
  mcpSources: [],
  citations: [],
  policy: null,
  diffIntelligence: null,
  similarFixes: [],
  skills: null,
  memoryStats: null,
  pilotWorkspace: '',
  pilotEvents: [],
  pilotClusters: [],
  settings: null,
  promptTemplates: [],
  promptPreview: 'Select a template to preview.',
  promptActive: '',
  promptSelected: '',
  promptSearch: '',
  promptTag: '',
  promptAutoOpened: false,
  signatures: 'No signatures yet.',
  signatureItems: [],
  signatureGroupBy: 'language',
  trendWindow: 'last10',
  providers: [],
  providerAuto: [],
  providerAutoTs: null,
  providerDoctor: null,
  providerModels: null,
  providerModelsFilter: '',
  providerFilter: 'all',
  providerSort: 'name',
  settingsSearch: '',
  diagnostics: 'Diagnostics will appear here.',
  diagnosticsCheckerStatus: 'Syntax checkers: none yet. | CI runtime: local (not detected)',
  diagnosticsExportNote: '',
  liveFixActive: false,
  liveFixPath: '',
  workspaceTrusted: true,
  trustPendingApply: false,
  recentUpdates: {},
  updateDotFadeMs: 4000,
  updateDotPulseEnabled: true,
  updateDotColors: {},
  providerStatus: {
    state: 'warning',
    text: 'Connect Provider',
    provider: '',
    detail: 'Provider not connected yet.',
    checkedAt: 0,
  },
  toasts: [],
  progress: { visible: false, label: '' },
};

function getDefaultSection(view: string): string {
  switch (view) {
    case 'settings':
      return 'provider';
    case 'providers':
      return 'catalog';
    case 'diagnostics':
      return 'health';
    case 'prompts':
      return 'library';
    case 'runtime':
      return 'incidents';
    case 'sidebar':
    case 'panel':
      return 'overview';
    default:
      return 'overview';
  }
}

function getMenuItems(view: string): MenuItem[] {
  switch (view) {
    case 'settings':
      return [
        { key: 'provider', label: 'Provider', icon: 'provider' },
        { key: 'behavior', label: 'Behavior', icon: 'behavior' },
        { key: 'intelligence', label: 'AI', icon: 'intelligence' },
        { key: 'output', label: 'Output', icon: 'output' },
        { key: 'terminal', label: 'Terminal', icon: 'terminal' },
      ];
    case 'providers':
      return [{ key: 'catalog', label: 'Catalog', icon: 'catalog' }];
    case 'diagnostics':
      return [{ key: 'health', label: 'Health', icon: 'health' }];
    case 'prompts':
      return [{ key: 'library', label: 'Prompts', icon: 'prompt' }];
    case 'runtime':
      return [{ key: 'incidents', label: 'Incidents', icon: 'incidents' }];
    case 'sidebar':
    case 'panel':
      return [
        { key: 'actions', label: 'Actions', icon: 'actions' },
        { key: 'overview', label: 'Overview', icon: 'overview' },
        { key: 'analysis', label: 'Analysis', icon: 'analysis' },
        { key: 'runtime', label: 'Runtime', icon: 'runtime' },
        { key: 'fix', label: 'Fix', icon: 'fix' },
        { key: 'signatures', label: 'Signatures', icon: 'signatures' },
      ];
    default:
      return [{ key: 'overview', label: 'Overview', icon: 'overview' }];
  }
}

const WORKSPACE_COPY: Record<string, { title: string; description: string }> = {
  actions: { title: 'Quick actions', description: 'Run a focused workflow or start a live runtime session.' },
  overview: { title: 'Workspace overview', description: 'Your recent activity, active prompt, and latest analysis confidence.' },
  analysis: { title: 'Analysis workspace', description: 'Review the result, supporting evidence, and diagnostic signals.' },
  runtime: { title: 'Runtime workspace', description: 'Follow live events, grouped incidents, and terminal summaries.' },
  fix: { title: 'Fix review', description: 'Inspect proposed changes, safety notes, and patch decisions.' },
  signatures: { title: 'Error signatures', description: 'Track recurring errors and changes across recent runs.' },
};

function App() {
  const [state, setState] = useState<State>(initialState);
  const viewMode = (window as any).__ERRPILOT_VIEW__ || 'panel';
  const brandIcon = (window as any).__ERRPILOT_BRAND_ICON__ as string | undefined;
  const [activeSection, setActiveSection] = useState<string>(() => getDefaultSection(viewMode));
  const [renderedSections, setRenderedSections] = useState<Set<string>>(() => new Set([getDefaultSection(viewMode)]));
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [runtimeSeverity, setRuntimeSeverity] = useState<'all' | 'critical' | 'error' | 'warning'>('all');
  const [runtimeQuery, setRuntimeQuery] = useState('');
  const [runtimeGrouping, setRuntimeGrouping] = useState<'all' | 'semantic' | 'signature'>('all');
  const [runtimeSelectedCluster, setRuntimeSelectedCluster] = useState<string>('');
  const [theme, setTheme] = useState<'auto' | 'dark' | 'light'>('auto');
  const [compactLayout, setCompactLayout] = useState(false);
  const [showChangelog, setShowChangelog] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState<{ message: string; onConfirm: () => void; onCancel: () => void } | null>(null);
  const navItems = useMemo(() => getMenuItems(viewMode), [viewMode]);
  const activeWorkspaceCopy = WORKSPACE_COPY[activeSection];
  const version = (window as any).__ERRPILOT_VERSION__ || '0.1.0';

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 760px)');
    const updateLayout = () => setCompactLayout(mediaQuery.matches);
    updateLayout();
    mediaQuery.addEventListener('change', updateLayout);
    return () => mediaQuery.removeEventListener('change', updateLayout);
  }, []);

  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.style.colorScheme = 'dark';
    } else if (theme === 'light') {
      document.documentElement.style.colorScheme = 'light';
    } else {
      document.documentElement.style.colorScheme = '';
    }
  }, [theme]);

  useEffect(() => {
    if (!navItems.some((item) => item.key === activeSection)) {
      setActiveSection(getDefaultSection(viewMode));
    }
    setRenderedSections((prev) => new Set(prev).add(activeSection));
  }, [activeSection, navItems, viewMode]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        const firstInput = document.querySelector('input[type="text"], input[type="search"]') as HTMLInputElement;
        if (firstInput) firstInput.focus();
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const idx = navItems.findIndex((item) => item.key === activeSection);
        if (e.key === 'ArrowLeft' && idx > 0) {
          setActiveSection(navItems[idx - 1].key);
          setRenderedSections((prev) => new Set(prev).add(navItems[idx - 1].key));
        }
        if (e.key === 'ArrowRight' && idx < navItems.length - 1) {
          setActiveSection(navItems[idx + 1].key);
          setRenderedSections((prev) => new Set(prev).add(navItems[idx + 1].key));
        }
      }
      if (e.key >= '1' && e.key <= '9') {
        const num = Number(e.key) - 1;
        if (num < navItems.length) {
          setActiveSection(navItems[num].key);
          setRenderedSections((prev) => new Set(prev).add(navItems[num].key));
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [activeSection, navItems]);

  useEffect(() => {
    if (!showChangelog) return;
    const previousActive = document.activeElement as HTMLElement;
    const modal = document.querySelector('.modal-overlay');
    const closeBtn = modal?.querySelector('.modal-close') as HTMLButtonElement;
    if (closeBtn) closeBtn.focus();
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setShowChangelog(false);
        if (previousActive && typeof previousActive.focus === 'function') {
          previousActive.focus();
        }
      }
    };
    document.addEventListener('keydown', handler);
    return () => {
      document.removeEventListener('keydown', handler);
    };
  }, [showChangelog]);

  useEffect(() => {
    if (!confirmDialog?.message) return;
    const previousActive = document.activeElement as HTMLElement;
    const dialog = document.querySelector('.confirm-dialog');
    const confirmBtn = dialog?.querySelector('.danger') as HTMLButtonElement;
    if (confirmBtn) confirmBtn.focus();
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        confirmDialog.onCancel?.();
        if (previousActive && typeof previousActive.focus === 'function') {
          previousActive.focus();
        }
      }
    };
    document.addEventListener('keydown', handler);
    return () => {
      document.removeEventListener('keydown', handler);
    };
  }, [confirmDialog?.message]);

const updateSetting = (key: string, value: any) => {
  setState((prev) => ({
    ...prev,
    settings: applySettingUpdate(prev.settings || {}, key, value),
  }));
  if (key !== 'profileName') {
    vscode.postMessage({ type: 'settings:update', key, value });
  }
};

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      const message = event.data || {};
      if (!isValidMessage(message)) return;
      if (message.type === 'clipboard:fallback') {
        void navigator.clipboard.writeText(String(message.text || '')).catch(() => {});
        return;
      }
      setState((prev) => {
        const next = { ...prev };
        if (message.type === 'status') next.status = message.text || 'Ready';
        if (message.type === 'result') {
          next.result = message.text || '';
          next.diff = message.diff || 'No diff found.';
          next.confidence = message.confidence || null;
          next.confidenceReason = message.confidenceReason || '';
          next.triage = message.triage || null;
          next.mcp = message.mcp || null;
          next.mcpSources = Array.isArray(message.mcpSources) ? message.mcpSources : [];
          next.citations = Array.isArray(message.citations) ? message.citations : [];
          next.policy = message.policy || null;
          next.diffIntelligence = message.diffIntelligence || null;
          next.similarFixes = Array.isArray(message.similarFixes) ? message.similarFixes : [];
          next.skills = message.skills || null;
          next.memoryStats = message.memoryStats || null;
          if (message.fixSafety) next.fixSafety = message.fixSafety;
          if (typeof message.fixSafetyScore === 'number') {
            next.fixSafetyScore = message.fixSafetyScore;
          } else if (message.fixSafety !== undefined) {
            next.fixSafetyScore = null;
          }
          if (Array.isArray(message.diffFiles)) {
            next.diffFiles = message.diffFiles.map((item: any) => ({
              filePath: item.filePath,
              patch: item.patch,
              added: item.added ?? 0,
              removed: item.removed ?? 0,
              hunks: item.hunks ?? 0,
              risk: item.risk ?? 'low',
              sizeBytes: item.sizeBytes ?? 0,
              language: item.language ?? 'unknown',
              hunkHeaders: Array.isArray(item.hunkHeaders) ? item.hunkHeaders : [],
              hunkSnippets: Array.isArray(item.hunkSnippets) ? item.hunkSnippets : [],
              hunkPatches: Array.isArray(item.hunkPatches) ? item.hunkPatches : [],
              selected: true,
            }));
          }
        }
        if (message.type === 'pilot:data') {
          next.pilotWorkspace = message.workspaceRoot || '';
          next.pilotEvents = Array.isArray(message.events) ? message.events : [];
          next.pilotClusters = Array.isArray(message.clusters) ? message.clusters : [];
        }
        const pulse = (key: string) => {
          setTimeout(() => {
            const el = document.querySelector(`.card[data-pulse="${key}"]`);
            if (!el) return;
            el.classList.remove('pulse');
            void (el as HTMLElement).offsetWidth;
            el.classList.add('pulse');
            setState((prev) => ({ ...prev, recentUpdates: { ...prev.recentUpdates, [key]: Date.now() } }));
          }, 50);
        };
        if (message.type === 'result') {
          pulse('result');
          if (message.diff) pulse('diff');
          if (Array.isArray(message.diffFiles) && message.diffFiles.length) pulse('fix');
        }
        if (message.type === 'terminal') pulse('terminal');
        if (message.type === 'signatures') pulse('signatures');
        if (message.type === 'steps') next.steps = message.text || 'Idle';
        if (message.type === 'recent') next.recent = message.text || 'No runs yet.';
        if (message.type === 'terminal') {
          next.terminal = message.text || 'No terminal summary yet.';
          next.terminalLastSummaryAt = Date.now();
        }
        if (message.type === 'terminalLive') next.terminalLive = message.text || 'No terminal stream yet.';
        if (message.type === 'settings:data') {
          const incoming = message.data || null;
          const profiles = message.profiles || [];
          next.settings = incoming ? { ...incoming, profiles, profileName: incoming.profileName || '' } : null;
          next.updateDotFadeMs = Number(incoming?.updateDotFadeMs ?? 4000);
          next.updateDotPulseEnabled = Boolean(incoming?.updateDotPulseEnabled ?? true);
          next.updateDotColors = incoming?.updateDotColors || {};
        }
        if (message.type === 'signatures') {
          if (Array.isArray(message.items)) {
            next.signatureItems = message.items;
          } else {
            next.signatures = message.text || 'No signatures yet.';
          }
        }
        if (message.type === 'providers:data') next.providers = message.items || [];
        if (message.type === 'providers:auto') {
          next.providerAuto = message.items || [];
          next.providerAutoTs = typeof message.ts === 'number' ? message.ts : next.providerAutoTs;
        }
        if (message.type === 'providers:doctor') {
          next.providerDoctor = {
            provider: message.provider || '',
            baseUrl: message.baseUrl || '',
            ok: typeof message.ok === 'boolean' ? message.ok : undefined,
            message: message.message || '',
          };
        }
        if (message.type === 'providers:models') {
          const list = Array.isArray(message.models) ? message.models : [];
          next.providerModels = {
            provider: message.provider || '',
            count: Number(message.count || 0),
            text: list.join('\\n') || message.message || '',
            list,
            cached: Boolean(message.cached),
          };
        }
        if (message.type === 'prompts:data') {
          next.promptTemplates = message.items || [];
          next.promptActive = message.active || '';
          if (!next.promptSelected) next.promptSelected = message.active || '';
          if ((window as any).__ERRPILOT_VIEW__ === 'sidebar' && !next.promptAutoOpened && next.promptTemplates.length === 0) {
            vscode.postMessage({ type: 'prompts:open' });
            next.promptAutoOpened = true;
          }
        }
        if (message.type === 'prompts:preview') {
          next.promptPreview = message.preview || '';
          next.promptSelected = message.name || next.promptSelected;
        }
        if (message.type === 'prompts:active') {
          next.promptActive = message.active || '';
          next.promptSelected = message.active || next.promptSelected;
        }
        if (message.type === 'diagnostics:data') {
          next.diagnostics = message.report || '';
          if (typeof message.checkerStatus === 'string') next.diagnosticsCheckerStatus = message.checkerStatus;
        }
        if (message.type === 'diagnostics:checkerStatus' && typeof message.checkerStatus === 'string') {
          next.diagnosticsCheckerStatus = message.checkerStatus;
        }
        if (message.type === 'diagnostics:exported') {
          if (message.error) {
            next.diagnosticsExportNote = `Export failed: ${message.error}`;
          } else if (message.path) {
            next.diagnosticsExportNote = `Exported to ${message.path}`;
          }
        }
        if (message.type === 'liveFix') {
          next.liveFixActive = Boolean(message.active);
          next.liveFixPath = message.path || '';
        }
        if (message.type === 'workspace:trust') {
          next.workspaceTrusted = Boolean(message.trusted);
          next.trustPendingApply = Boolean(message.pendingApply);
        }
        if (message.type === 'provider:state') {
          next.providerStatus = {
            state: message.state || 'warning',
            text: message.text || 'Connect Provider',
            provider: message.provider || '',
            detail: message.detail || '',
            checkedAt: typeof message.checkedAt === 'number' ? message.checkedAt : Date.now(),
          };
        }
        if (message.type === 'toast') {
          const id = Date.now();
          const toast = { id, message: String(message.text || ''), type: String(message.toastType || 'info') as State['toasts'][number]['type'] };
          next.toasts = [...(prev.toasts || []), toast];
          setTimeout(() => {
            setState((s) => ({ ...s, toasts: s.toasts.filter((t) => t.id !== id) }));
          }, Number(message.duration || 4000));
        }
        if (message.type === 'progress') {
          next.progress = {
            visible: Boolean(message.visible),
            label: String(message.label || ''),
            percent: typeof message.percent === 'number' ? message.percent : undefined,
          };
        }
        return next;
      });
    };
    window.addEventListener('message', handler);
    vscode.postMessage({ type: 'ready' });
    if ((window as any).__ERRPILOT_VIEW__ === 'settings') {
      vscode.postMessage({ type: 'settings:request' });
    }
    if ((window as any).__ERRPILOT_VIEW__ === 'providers') {
      vscode.postMessage({ type: 'providers:request' });
    }
    if ((window as any).__ERRPILOT_VIEW__ === 'diagnostics') {
      vscode.postMessage({ type: 'diagnostics:request' });
    }
    if ((window as any).__ERRPILOT_VIEW__ === 'runtime') {
      vscode.postMessage({ type: 'runtime:request' });
      vscode.postMessage({ type: 'runtime:settings:request' });
    }
    vscode.postMessage({ type: 'workspace:request' });
    if ((window as any).__ERRPILOT_VIEW__ === 'sidebar' || (window as any).__ERRPILOT_VIEW__ === 'panel' || (window as any).__ERRPILOT_VIEW__ === 'prompts') {
      vscode.postMessage({ type: 'prompts:request' });
    }
    return () => window.removeEventListener('message', handler);
  }, []);

  const workActivity = useMemo(() => getWorkActivity(state.status), [state.status]);
  const busyStatus = Boolean(workActivity) || state.providerStatus.state === 'checking';
  const statusAnimationEnabled = state.settings?.statusAnimationEnabled !== false;
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.result && resultRef.current) {
      resultRef.current.focus({ preventScroll: true });
    }
  }, [state.result]);

  const statusView = useMemo(() => {
    if (workActivity) {
      return {
        text: `${workActivity.label}…`,
        tone: 'busy',
        phase: workActivity.phase,
        detail: state.status,
      } as const;
    }
    if (state.providerStatus.state === 'checking') {
      return {
        text: `${(state.providerStatus.text || 'Checking provider').replace(/[.…]+$/u, '')}…`,
        tone: 'busy',
        phase: 'checking',
        detail: state.providerStatus.detail || 'Checking the configured AI provider.',
      } as const;
    }
    if (state.providerStatus.state === 'connected') {
      return {
        text: state.providerStatus.text || 'Provider Connected',
        tone: 'success',
        phase: 'idle',
        detail: state.providerStatus.detail || '',
      } as const;
    }
    if (state.providerStatus.state === 'offline' || state.providerStatus.isOffline) {
      return {
        text: 'Offline',
        tone: 'error',
        phase: 'idle',
        detail: 'AI provider unavailable. Retrying automatically...',
      } as const;
    }
    return {
      text: state.providerStatus.text || 'Connect Provider',
      tone: 'warning',
      phase: 'idle',
      detail: state.providerStatus.detail || '',
    } as const;
  }, [workActivity, state.providerStatus, state.status]);

  const hasFiles = state.diffFiles.length > 0;
  const safetyScore = typeof state.fixSafetyScore === 'number' ? Math.round(state.fixSafetyScore * 100) : null;
  const highThreshold = Number(getSettingValue(state.settings || {}, 'fixSafetyHighThreshold') ?? 75);
  const mediumThreshold = Number(getSettingValue(state.settings || {}, 'fixSafetyMediumThreshold') ?? 50);
  const safeHigh = Number.isFinite(highThreshold) ? highThreshold : 75;
  const safeMedium = Number.isFinite(mediumThreshold) ? mediumThreshold : 50;
  const safetyClass = safetyScore === null ? 'unknown' : safetyScore >= safeHigh ? 'high' : safetyScore >= safeMedium ? 'medium' : 'low';
  const safetyLabel = safetyScore === null ? 'No signal' : safetyScore >= safeHigh ? 'High' : safetyScore >= safeMedium ? 'Medium' : 'Low';
  const runtimeClustersFiltered = useMemo(() => {
    const query = runtimeQuery.trim().toLowerCase();
    return state.pilotClusters.filter((cluster) => {
      if (runtimeSeverity !== 'all' && (cluster.severity || 'warning') !== runtimeSeverity) return false;
      if (runtimeGrouping !== 'all' && (cluster.groupingMode || 'signature') !== runtimeGrouping) return false;
      if (!query) return true;
      const haystack = `${cluster.message || ''} ${cluster.rootCause || ''} ${cluster.suggestion || ''}`.toLowerCase();
      return haystack.includes(query);
    });
  }, [state.pilotClusters, runtimeSeverity, runtimeQuery, runtimeGrouping]);
  const runtimeSelected = useMemo(() => {
    if (!runtimeClustersFiltered.length) return null;
    if (!runtimeSelectedCluster) return runtimeClustersFiltered[0];
    return runtimeClustersFiltered.find((cluster) => (cluster.clusterId || '') === runtimeSelectedCluster) || runtimeClustersFiltered[0];
  }, [runtimeClustersFiltered, runtimeSelectedCluster]);
  const runtimeEventsForSelection = useMemo(() => {
    if (!runtimeSelected) return state.pilotEvents;
    const fingerprint = (runtimeSelected.clusterId || '').split(':').slice(1).join(':');
    if (!fingerprint) return state.pilotEvents;
    return state.pilotEvents.filter((event) => ((event.id || '').includes(fingerprint) || (event.message || '').toLowerCase().includes((runtimeSelected.message || '').toLowerCase())));
  }, [state.pilotEvents, runtimeSelected]);

  const filteredProviders = useMemo(() => {
    let list = state.providers;
    if (state.providerFilter === 'local') {
      list = list.filter((p) => p.type === 'ollama' || p.type === 'lmstudio');
    } else if (state.providerFilter === 'cloud') {
      list = list.filter((p) => p.type !== 'ollama' && p.type !== 'lmstudio');
    }
    if (state.providerSort === 'success') {
      list = [...list].sort((a, b) => (b.perf?.successRate || 0) - (a.perf?.successRate || 0));
    } else if (state.providerSort === 'latency') {
      list = [...list].sort((a, b) => (a.perf?.avgLatencyMs || 999999) - (b.perf?.avgLatencyMs || 999999));
    }
    return list;
  }, [state.providers, state.providerFilter, state.providerSort]);

  const filteredTerminal = useMemo(() => {
    if (!state.terminalErrorsOnly) return state.terminalLive;
    const pattern = /(Exception|Error|Traceback|TypeError|ReferenceError|panic:|Segmentation fault|NullPointerException|UnhandledPromiseRejection|FATAL|ERROR:|WARN|Warning)/i;
    return state.terminalLive.split('\n').filter((line) => pattern.test(line)).join('\n');
  }, [state.terminalLive, state.terminalErrorsOnly]);

  const filteredDiagnostics = useMemo(() => {
    if (!state.diagnosticsSearch) return state.diagnostics;
    const q = state.diagnosticsSearch.toLowerCase();
    return state.diagnostics.split('\n').filter((line) => line.toLowerCase().includes(q)).join('\n');
  }, [state.diagnostics, state.diagnosticsSearch]);

  const filteredPromptsMemo = useMemo(() => filterPrompts(state.promptTemplates, state.promptSearch, state.promptTag), [state.promptTemplates, state.promptSearch, state.promptTag]);

  const selectedDiffFiles = useMemo(() => state.diffFiles.filter((f) => f.selected), [state.diffFiles]);

  const filteredProviderModels = useMemo(() => {
    if (!state.providerModels) return { list: [], count: 0, filteredCount: 0 };
    const q = state.providerModelsFilter.toLowerCase();
    const list = state.providerModels.list.filter((m) => m.toLowerCase().includes(q));
    return { list, count: state.providerModels.list.length, filteredCount: list.length };
  }, [state.providerModels, state.providerModelsFilter]);

  return (
    <div className={`app ${viewMode}`}>
      <header className="header">
        <div className="brand-block">
          <div className="title-row">
            {brandIcon && <img className="brand-icon" src={brandIcon} alt="ErrPilot" />}
            <div className="title">ERR<span className="title-accent">PILOT</span></div>
            <button className="version-badge" onClick={() => setShowChangelog(true)} title="View changelog" aria-label="View changelog">
              v{version}
            </button>
          </div>
          <div className="subtitle">SELF-HEALING RUNTIME RESPONDER</div>
        </div>
        <div className="header-controls">
          <div className="theme-toggle" role="radiogroup" aria-label="Theme selection">
            {(['auto', 'dark', 'light'] as const).map((t) => (
              <button
                key={t}
                className={`theme-btn ${theme === t ? 'active' : ''}`}
                onClick={() => setTheme(t)}
                role="radio"
                aria-checked={theme === t}
                aria-label={`${t} theme`}
                title={`${t.charAt(0).toUpperCase() + t.slice(1)} theme`}
              >
                <AppIcon name={t === 'auto' ? 'system' : t === 'dark' ? 'moon' : 'sun'} />
              </button>
            ))}
          </div>
          <div
            className={`status status-${statusView.tone} status-phase-${statusView.phase}${statusAnimationEnabled ? '' : ' status-motion-disabled'}`}
            data-phase={statusView.phase}
            aria-busy={busyStatus}
            aria-label={statusView.detail || statusView.text}
            title={statusView.detail || statusView.text}
          >
            <span className="status-led" aria-hidden="true">
              <span className={`status-dot dot-${statusView.tone}`} />
              {busyStatus && <span className={`status-motion status-motion-${statusView.phase}`} />}
            </span>
            <span className="status-label">SYS</span>
            <span className="status-text">{statusView.text}</span>
          </div>
        </div>
      </header>
      <a href="#workspace-main" className="skip-link">Skip to main content</a>
      <div aria-live="polite" aria-atomic="true" className="sr-only" role="status">
        {state.status}
        {busyStatus && 'ErrPilot is working.'}
        {state.progress.visible && `Progress: ${state.progress.label}${state.progress.percent != null ? `, ${Math.round(state.progress.percent)} percent complete` : ''}`}
        {state.toasts.length > 0 && state.toasts[state.toasts.length - 1].message}
      </div>
      {state.progress.visible && (
        <div
          className="progress-bar"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={state.progress.percent ?? undefined}
          aria-busy={state.progress.percent == null}
          aria-label={state.progress.label}
        >
          <div className="progress-leds" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => (
              <span
                key={i}
                className={`progress-led${state.progress.percent != null && (i + 1) / 12 <= state.progress.percent / 100 ? ' lit' : ''}${state.progress.percent == null ? ' indeterminate' : ''}`}
              />
            ))}
          </div>
          <span className="progress-bar-label">{state.progress.label}</span>
        </div>
      )}
      <div className="toast-container" aria-live="polite">
        {state.toasts.map((toast) => (
          <div key={toast.id} className={`toast toast-${toast.type}`} role="alert">
            <span className="toast-message">{toast.message}</span>
            <button className="toast-close" onClick={() => setState((s) => ({ ...s, toasts: s.toasts.filter((t) => t.id !== toast.id) }))} aria-label="Dismiss">×</button>
          </div>
        ))}
      </div>
      <div className="workspace-shell">
        <aside className="side-nav" aria-label="ErrPilot navigation">
          <div role="tablist" aria-orientation={viewMode === 'panel' && !compactLayout ? 'vertical' : 'horizontal'}>
            {navItems.map((item, itemIndex) => (
              <button
                key={item.key}
                id={`tab-${item.key}`}
                className={`nav-item ${activeSection === item.key ? 'active' : ''}`}
                onClick={() => {
                  setActiveSection(item.key);
                  setRenderedSections((prev) => new Set(prev).add(item.key));
                }}
                role="tab"
                aria-selected={activeSection === item.key}
                aria-controls="workspace-main"
                tabIndex={activeSection === item.key ? 0 : -1}
                onKeyDown={(e) => {
                  const verticalPanelNav = viewMode === 'panel' && !compactLayout;
                  const compactGridNav = viewMode !== 'panel' && window.matchMedia('(max-width: 380px)').matches;
                  const compactGridColumns = window.matchMedia('(max-width: 300px)').matches ? 2 : 3;
                  let nextIndex: number | null = null;

                  if (e.key === 'Home') {
                    e.preventDefault();
                    nextIndex = 0;
                  } else if (e.key === 'End') {
                    e.preventDefault();
                    nextIndex = navItems.length - 1;
                  } else if (verticalPanelNav && e.key === 'ArrowDown') {
                    e.preventDefault();
                    nextIndex = (itemIndex + 1) % navItems.length;
                  } else if (verticalPanelNav && e.key === 'ArrowUp') {
                    e.preventDefault();
                    nextIndex = (itemIndex - 1 + navItems.length) % navItems.length;
                  } else if (compactGridNav && e.key === 'ArrowDown') {
                    e.preventDefault();
                    nextIndex = (itemIndex + compactGridColumns) % navItems.length;
                  } else if (compactGridNav && e.key === 'ArrowUp') {
                    e.preventDefault();
                    nextIndex = (itemIndex - compactGridColumns + navItems.length) % navItems.length;
                  } else if (!verticalPanelNav && (e.key === 'ArrowRight' || (!compactGridNav && e.key === 'ArrowDown'))) {
                    e.preventDefault();
                    nextIndex = (itemIndex + 1) % navItems.length;
                  } else if (!verticalPanelNav && (e.key === 'ArrowLeft' || (!compactGridNav && e.key === 'ArrowUp'))) {
                    e.preventDefault();
                    nextIndex = (itemIndex - 1 + navItems.length) % navItems.length;
                  }

                  if (nextIndex !== null) {
                    const next = navItems[nextIndex];
                    setActiveSection(next.key);
                    setRenderedSections((prev) => new Set(prev).add(next.key));
                    document.getElementById(`tab-${next.key}`)?.focus();
                  }
                }}
                title={`${item.label} (${itemIndex + 1})`}
              >
                <span className="nav-index" aria-hidden="true">{String(itemIndex + 1).padStart(2, '0')}</span>
                <span className="nav-icon"><AppIcon name={item.icon} /></span>
                <span className="nav-label">{item.label}</span>
              </button>
            ))}
          </div>
        </aside>
        <main className="workspace-main" id="workspace-main" role="tabpanel" aria-labelledby={`tab-${activeSection}`}>
      {(viewMode === 'panel' || viewMode === 'sidebar') && activeSection === 'actions' && (
        <>
        <div className="workspace-heading">
          <div>
            <div className="workspace-kicker">ERRPILOT WORKSPACE</div>
            <h1 className="workspace-title">Quick actions</h1>
            <p className="workspace-description">Run a focused workflow or start a live runtime session.</p>
          </div>
          <span className="workspace-position" aria-label={`Section ${navItems.findIndex((item) => item.key === activeSection) + 1} of ${navItems.length}`}>
            {String(navItems.findIndex((item) => item.key === activeSection) + 1).padStart(2, '0')} <span>/</span> {String(navItems.length).padStart(2, '0')}
          </span>
        </div>
        <div className="header-actions" role="toolbar" aria-label="ErrPilot quick actions">
          <div className="action-group">
            <div className="action-group-title">Quick Fix</div>
            <div className="action-group-buttons">
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:fixProject' })} title="Apply ErrPilot fix across the whole workspace">Fix Project</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:fixPwd' })} title="Apply ErrPilot fix to the current working directory">Fix PWD</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:selfHeal' })} title="Run self-healing on the active error">Self Heal</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:applyValidate' })} title="Apply pending patch and run its validate command">Apply + Validate</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:patchPreview' })} title="Preview pending patch before applying">Patch Preview</button>
            </div>
          </div>
          <div className="action-group">
            <div className="action-group-title">Pilot & Runtime</div>
            <div className="action-group-buttons">
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:pilotStart' })} title="Start the autonomous pilot">Pilot Start</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:pilotTail' })} title="Show pilot log">Pilot Tail</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:pilotTailLive' })} title="Live stream pilot events">Live Feed</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:attachProcess' })} title="Attach ErrPilot to a running process">Attach Process</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:attachProcessAutopatch' })} title="Attach and auto-patch on signal">Attach + Autopatch</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:runtimeIntel' })} title="Open runtime intelligence snapshot">Runtime Intel</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:timeline' })} title="Show incident timeline">Timeline</button>
            </div>
          </div>
          <div className="action-group">
            <div className="action-group-title">Analysis & Intel</div>
            <div className="action-group-buttons">
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:pilotExplain' })} title="Explain the latest pilot decision">Pilot Explain</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:pilotCiCheck' })} title="Run CI policy check">Pilot CI</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:evalBench' })} title="Run evaluation benchmark">Eval Bench</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:evalReport' })} title="Show evaluation report">Eval Report</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:diffIntel' })} title="Open diff intelligence">Diff Intel</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:memorySuggest' })} title="Suggest similar past incidents">Memory Suggest</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:incident' })} title="Open incident from URL">Incident URL</button>
            </div>
          </div>
          <div className="action-group">
            <div className="action-group-title">Sharing & Export</div>
            <div className="action-group-buttons">
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:shareIncident' })} title="Export incident as markdown report">Share Incident</button>
              <button onClick={() => vscode.postMessage({ type: 'action:batchSummary' })} title="Show batch run summary">Batch Summary</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:liveFix' })} title={state.liveFixActive ? 'Live Fix is on — click the ON pill to stop' : 'Start Live Fix (file watcher)'} disabled={state.liveFixActive}>Live Fix {state.liveFixActive ? 'started' : 'start'}</button>
            </div>
          </div>
          {state.liveFixActive && (
            <div className="status-pill" role="status" aria-live="polite" title={state.liveFixPath ? `Watching ${state.liveFixPath}` : 'Live Fix active'}>
              <span aria-hidden="true">●</span> Live Fix ON
              {state.liveFixPath ? <span className="muted" style={{ marginLeft: 6 }}>· {state.liveFixPath.split(/[\\/]/).pop()}</span> : null}
            </div>
          )}
        </div>
        </>
      )}

      {!state.workspaceTrusted && (viewMode === 'panel' || viewMode === 'sidebar') && (
        <div className="trust-banner">
          <div>
            <strong>Workspace Untrusted</strong>
            <div className="muted">
              ErrPilot won’t apply patches until you trust this workspace.
              {renderHint('VS Code blocks file edits in untrusted workspaces to keep you safe.')}
            </div>
          </div>
          <button onClick={() => vscode.postMessage({ type: 'workspace:trust' })}>Manage Trust</button>
        </div>
      )}

      {state.providerStatus.isOffline && (viewMode === 'panel' || viewMode === 'sidebar') && (
        <div className="offline-banner">
          <div>
            <strong>$(cloud-download) AI Provider Offline</strong>
            <div className="muted">
              ErrPilot cannot reach the configured AI provider. Retrying with exponential backoff.
              {state.providerStatus.consecutiveFailures && state.providerStatus.consecutiveFailures > 0 && (
                <> ({state.providerStatus.consecutiveFailures} consecutive failures)</>
              )}
            </div>
          </div>
          <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:checkProvider' })}>Reconnect</button>
        </div>
      )}

      {viewMode === 'settings' && (
        <SettingsSearchContext.Provider value={state.settingsSearch}>
        <section className="settings" data-active-section={activeSection} data-search-active={String(Boolean(state.settingsSearch.trim()))}>
          <input
            type="search"
            className="settings-search"
            placeholder="Search settings… (matches label and description)"
            aria-label="Filter settings"
            value={state.settingsSearch ?? ''}
            onChange={(e) => setState((s) => ({ ...s, settingsSearch: e.target.value }))}
          />
          <div className="card" data-section="provider" data-search-match={String(matchesSettingsSearch(state.settingsSearch, 'Provider Choose your LLM provider and defaults used by the extension. Import Export Preset Local Preset Cloud Preset CI Workspace profile MCP Server'))}>
            <div className="card-title">Provider</div>
            <div className="card-desc">Choose your LLM provider and defaults used by the extension.</div>
            <div className="settings-grid">
              {renderInput('provider', 'Provider', state.settings, updateSetting, 'text', 'Choose a provider from the Providers view to see the complete supported list.')}
              {renderInput('model', 'Model', state.settings, updateSetting, 'text', 'Default model for the selected provider.')}
              {renderInput('apiKey', 'API Key (current provider)', state.settings, updateSetting, 'password', 'Stored in SecretStorage for the selected provider, never in settings.json.')}
              {renderInput('providerFallbacks', 'Provider Fallbacks (CSV)', state.settings, updateSetting, 'text', 'Ordered fallback provider ids, comma-separated (for example: openai, anthropic, google).')}
              {renderToggle('providerAutoFallback', 'Auto Fallback Chain', state.settings, updateSetting, 'Append standard fallback providers automatically when manual fallback list is exhausted.')}
              {renderInput('prompt', 'Prompt Template', state.settings, updateSetting, 'text', 'Force a prompt template name from /prompts.')}
              {renderInput('baseUrl', 'Base URL', state.settings, updateSetting, 'text', 'Override base URL for OpenAI-compatible providers.')}
            </div>
            <div className="settings-actions">
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'settings:import' })}>Import</button>
              <button onClick={() => vscode.postMessage({ type: 'settings:export' })}>Export</button>
            </div>
            <div className="settings-actions">
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'settings:applyPreset', preset: 'local' })}>Preset: Local</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'settings:applyPreset', preset: 'cloud' })}>Preset: Cloud</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'settings:applyPreset', preset: 'ci' })}>Preset: CI</button>
            </div>
            <div className="settings-actions">
              <input
                type="text"
                placeholder="Workspace profile name"
                value={(state.settings?.profileName as string) || ''}
                onChange={(event) => updateSetting('profileName', event.target.value)}
              />
              <button onClick={() => vscode.postMessage({ type: 'settings:saveProfile', name: state.settings?.profileName })}>Save Workspace Profile</button>
            </div>
            {state.settings?.profiles && Array.isArray(state.settings.profiles) && state.settings.profiles.length > 0 && (
              <div className="settings-actions">
                {state.settings.profiles.map((p: any) => (
                <div key={p.name} className="profile-pill">
                  <span>{p.name}</span>
                  <button className="secondary" onClick={() => vscode.postMessage({ type: 'settings:applyProfile', name: p.name })}>Apply</button>
                  <button onClick={() => vscode.postMessage({ type: 'settings:deleteProfile', name: p.name })}>Delete</button>
                </div>
              ))}
            </div>
            )}
            <div className="settings-actions">
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'settings:importProfiles' })}>Import Profiles</button>
              <button onClick={() => vscode.postMessage({ type: 'settings:exportProfiles' })}>Export Profiles</button>
            </div>
          </div>
          <div className="card" data-section="behavior" data-search-match={String(matchesSettingsSearch(state.settingsSearch, 'Behavior Control caching, redaction, and security guidance.'))}>
            <div className="card-title">Behavior</div>
            <div className="card-desc">Control caching, redaction, and security guidance.</div>
            <div className="settings-grid">
              {renderToggle('cache', 'Cache', state.settings, updateSetting, 'Reuse recent responses to speed up repeated analyses.')}
              {renderInput('cacheTtlHours', 'Cache TTL (hrs)', state.settings, updateSetting, 'number')}
              {renderToggle('signatureCachePersist', 'Persist Signature Cache', state.settings, updateSetting, 'Store signature diff previews on disk for faster reloads.')}
              {renderInput('signatureCacheMax', 'Signature Cache Max', state.settings, updateSetting, 'number', 'Limit the number of cached signature diffs (LRU).')}
              {renderInput('signatureHistoryMax', 'Signature History Max', state.settings, updateSetting, 'number', 'Limit the number of recent signature entries.')}
              {renderToggle('redact', 'Redact', state.settings, updateSetting, 'Mask secrets before sending to providers.')}
              {renderToggle('redactEmails', 'Redact Emails', state.settings, updateSetting, 'Also mask email addresses in prompts.')}
              {renderToggle('security', 'Security Mode', state.settings, updateSetting, 'Adds defensive security guidance to outputs.', {
                label: 'Learn more',
                url: 'https://github.com/dakidarts/errpilot/blob/main/docs/security.md',
              })}
              {renderToggle('debug', 'Debug', state.settings, updateSetting, 'Logs provider metadata to the ErrPilot output channel.', {
                label: 'Learn more',
                url: 'https://github.com/dakidarts/errpilot/blob/main/docs/troubleshooting.md',
              })}
            </div>
          </div>
          <div className="card" data-section="intelligence" data-search-match={String(matchesSettingsSearch(state.settingsSearch, 'Intelligence MCP tools, multi-agent triage, RAG citations, self-heal, and skills discovery. Add MCP Server Probe MCP Servers'))}>
            <div className="card-title">Intelligence</div>
            <div className="card-desc">MCP tools, multi-agent triage, RAG citations, self-heal, and skills discovery.</div>
            <div className="settings-grid">
              {renderInput('promptTopK', 'Prompt Top K', state.settings, updateSetting, 'number', 'Number of runtime prompt templates to include.')}
              {renderInput('promptMaxChars', 'Prompt Max Chars', state.settings, updateSetting, 'number', 'Maximum prompt runtime context characters per run.')}
              <label className="setting">
                <span className="setting-label">Prompt Environment</span>
                <select
                  className="input"
                  value={String(state.settings?.promptEnvironment || 'auto')}
                  onChange={(event) => updateSetting('promptEnvironment', event.target.value)}
                >
                  <option value="auto">auto</option>
                  <option value="dev">dev</option>
                  <option value="prod">prod</option>
                </select>
              </label>
              {renderInput('promptCustomPaths', 'Prompt Custom Paths (CSV)', state.settings, updateSetting, 'text', 'Comma-separated directories/files for prompt template discovery.')}
              {renderToggle('mcpEnabled', 'MCP Enabled', state.settings, updateSetting, 'Use configured MCP servers for context/tool calls.')}
              {renderInput('mcpServerConfigs', 'MCP Server Configs (JSON)', state.settings, updateSetting, 'text', 'JSON array: [{\"name\":\"filesystem\",\"command\":\"npx\",\"args\":[\"-y\",\"@modelcontextprotocol/server-filesystem\"]}]')}
              {renderInput('mcpTimeoutMs', 'MCP Timeout (ms)', state.settings, updateSetting, 'number', 'MCP call timeout in milliseconds.')}
              {renderInput('mcpMaxContextChars', 'MCP Max Chars', state.settings, updateSetting, 'number', 'Maximum MCP context characters per run.')}
              {renderInput('mcpMaxCalls', 'MCP Max Calls', state.settings, updateSetting, 'number', 'Maximum MCP server calls per run.')}
              <label className="setting">
                <span className="setting-label">MCP Environment</span>
                <select
                  className="input"
                  value={String(state.settings?.mcpEnvironment || 'auto')}
                  onChange={(event) => updateSetting('mcpEnvironment', event.target.value)}
                >
                  <option value="auto">auto</option>
                  <option value="dev">dev</option>
                  <option value="prod">prod</option>
                </select>
              </label>
              {renderInput('mcpCustomPaths', 'MCP Custom Paths (CSV)', state.settings, updateSetting, 'text', 'Comma-separated directories or JSON files for MCP adapter discovery.')}
              {renderToggle('triageEnabled', 'Multi-Agent Triage', state.settings, updateSetting, 'Run root-cause/fix/risk lanes and merge consensus.')}
              <label className="setting">
                <span className="setting-label">Triage Environment</span>
                <select
                  className="input"
                  value={String(state.settings?.triageEnvironment || 'auto')}
                  onChange={(event) => updateSetting('triageEnvironment', event.target.value)}
                >
                  <option value="auto">auto</option>
                  <option value="dev">dev</option>
                  <option value="prod">prod</option>
                </select>
              </label>
              <label className="setting">
                <span className="setting-label">Triage Profile</span>
                <select
                  className="input"
                  value={String(state.settings?.triageProfile || 'auto')}
                  onChange={(event) => updateSetting('triageProfile', event.target.value)}
                >
                  <option value="auto">auto</option>
                  <option value="lean">lean</option>
                  <option value="standard">standard</option>
                  <option value="deep">deep</option>
                </select>
              </label>
              {renderToggle('telemetry', 'Telemetry', state.settings, updateSetting, 'Enable telemetry delivery for analyze/fix runs.')}
              {renderInput('telemetryEndpoint', 'Telemetry Endpoint', state.settings, updateSetting, 'text', 'HTTP endpoint URL for telemetry events.')}
              <label className="setting">
                <span className="setting-label">Telemetry Environment</span>
                <select
                  className="input"
                  value={String(state.settings?.telemetryEnvironment || 'auto')}
                  onChange={(event) => updateSetting('telemetryEnvironment', event.target.value)}
                >
                  <option value="auto">auto</option>
                  <option value="dev">dev</option>
                  <option value="prod">prod</option>
                </select>
              </label>
              {renderInput('telemetryTimeoutMs', 'Telemetry Timeout (ms)', state.settings, updateSetting, 'number')}
              {renderInput('telemetrySampleRate', 'Telemetry Sample Rate', state.settings, updateSetting, 'number', 'Sampling rate from 0 to 1.')}
              {renderInput('telemetryMaxPayloadBytes', 'Telemetry Max Bytes', state.settings, updateSetting, 'number', 'Maximum telemetry payload bytes before drop.')}
              {renderToggle('ragEnabled', 'RAG Enabled', state.settings, updateSetting, 'Include local code/docs citations in context.')}
              {renderInput('ragTopK', 'RAG Top K', state.settings, updateSetting, 'number')}
              {renderInput('ragMaxChars', 'RAG Max Chars', state.settings, updateSetting, 'number', 'Maximum citation context characters per run.')}
              <label className="setting">
                <span className="setting-label">RAG Environment</span>
                <select
                  className="input"
                  value={String(state.settings?.ragEnvironment || 'auto')}
                  onChange={(event) => updateSetting('ragEnvironment', event.target.value)}
                >
                  <option value="auto">auto</option>
                  <option value="dev">dev</option>
                  <option value="prod">prod</option>
                </select>
              </label>
              {renderToggle('ragAutoBuild', 'RAG Auto Build', state.settings, updateSetting, 'Build workspace RAG index automatically when missing.')}
              {renderInput('ragCustomPaths', 'RAG Custom Paths (CSV)', state.settings, updateSetting, 'text', 'Comma-separated directories or index files for extra RAG sources.')}
              {renderToggle('selfHealEnabled', 'Self-Heal Enabled', state.settings, updateSetting, 'Enable one-click Apply + Validate loop.')}
              {renderInput('selfHealMaxAttempts', 'Self-Heal Attempts', state.settings, updateSetting, 'number')}
              {renderInput('selfHealValidateCommand', 'Validate Command', state.settings, updateSetting, 'text', 'Validation command (example: npm test).')}
              <label className="setting">
                <span className="setting-label">Attach Autopatch Policy</span>
                <select
                  className="input"
                  value={String(state.settings?.autopatchPolicy || 'balanced')}
                  onChange={(event) => updateSetting('autopatchPolicy', event.target.value)}
                >
                  <option value="strict">strict</option>
                  <option value="balanced">balanced</option>
                  <option value="aggressive">aggressive</option>
                </select>
              </label>
              {renderInput('autopatchMaxLines', 'Autopatch Max Lines Override', state.settings, updateSetting, 'number', 'Set 0 to use policy defaults.')}
              {renderInput('autopatchMaxAttempts', 'Autopatch Max Attempts Override', state.settings, updateSetting, 'number', 'Set 0 to use policy defaults.')}
              {renderInput('autopatchMinConfidence', 'Autopatch Min Confidence Override', state.settings, updateSetting, 'number', 'Set -1 to use policy defaults.')}
              {renderToggle('confidenceCalibrate', 'Confidence Calibration', state.settings, updateSetting, 'Adjust confidence from historical fix outcomes.')}
              {renderToggle('skillsEnabled', 'Skills Runtime', state.settings, updateSetting, 'Enable builtin ErrPilot dev/prod skills plus external Codex/Claude/VS Code skills.')}
              <label className="setting">
                <span className="setting-label">Skills Environment</span>
                <select
                  className="input"
                  value={String(state.settings?.skillsEnvironment || 'auto')}
                  onChange={(event) => updateSetting('skillsEnvironment', event.target.value)}
                >
                  <option value="auto">auto</option>
                  <option value="dev">dev</option>
                  <option value="prod">prod</option>
                </select>
              </label>
              {renderInput('skillsCustomPaths', 'Skills Custom Paths (CSV)', state.settings, updateSetting, 'text', 'Comma-separated absolute paths for custom skills.')}
              {renderToggle('policyEnabled', 'Policy Guardrails', state.settings, updateSetting, 'Run security/license/style checks before apply.')}
              {renderInput('policyMaxLineLength', 'Policy Max Line', state.settings, updateSetting, 'number', 'Max allowed line length for style policy.')}
              {renderToggle('streamDiffIntelligence', 'Stream Diff Intel', state.settings, updateSetting, 'Stream hunk risk commentary while patch is generated.')}
              {renderToggle('teamMemoryEnabled', 'Team Memory', state.settings, updateSetting, 'Learn from accepted/rejected fixes and suggest similar patterns.')}
              {renderInput('memoryTopK', 'Memory Top K', state.settings, updateSetting, 'number', 'Number of memory matches to include in runtime context.')}
              {renderInput('memoryMaxChars', 'Memory Max Chars', state.settings, updateSetting, 'number', 'Maximum memory context characters per run.')}
              <label className="setting">
                <span className="setting-label">Memory Environment</span>
                <select
                  className="input"
                  value={String(state.settings?.memoryEnvironment || 'auto')}
                  onChange={(event) => updateSetting('memoryEnvironment', event.target.value)}
                >
                  <option value="auto">auto</option>
                  <option value="dev">dev</option>
                  <option value="prod">prod</option>
                </select>
              </label>
              {renderInput('memoryCustomPaths', 'Memory Custom Paths (CSV)', state.settings, updateSetting, 'text', 'Comma-separated memory files or directories for adapter discovery.')}
              {renderToggle('pilotAiGroupEnabled', 'Pilot AI Grouping', state.settings, updateSetting, 'Use semantic runtime clustering in pilot workflows.')}
              {renderInput('pilotSemanticMergeThreshold', 'Pilot Merge Threshold', state.settings, updateSetting, 'number', 'Semantic merge threshold (0-1).')}
              {renderInput('pilotSemanticLexicalThreshold', 'Pilot Lexical Threshold', state.settings, updateSetting, 'number', 'Lexical fallback threshold (0-1).')}
              {renderInput('pilotSemanticEmbeddingThreshold', 'Pilot Embedding Threshold', state.settings, updateSetting, 'number', 'Embedding similarity floor (0-1).')}
              {renderToggle('pilotProviderEmbeddings', 'Pilot Provider Embeddings', state.settings, updateSetting, 'Enable provider-backed embeddings for runtime clustering.')}
              {renderInput('pilotEmbeddingModel', 'Pilot Embedding Model', state.settings, updateSetting, 'text', 'Optional embedding model override.')}
              {renderInput('pilotEmbeddingCacheTtlHours', 'Pilot Embedding TTL (h)', state.settings, updateSetting, 'number')}
              {renderInput('pilotEmbeddingCacheMax', 'Pilot Embedding Cache Max', state.settings, updateSetting, 'number')}
            </div>
            <div className="settings-actions">
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'mcp:quickAdd' })}>Add MCP Server</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'mcp:probeAll' })}>Probe MCP Servers</button>
            </div>
          </div>
          <div className="card" data-section="output" data-search-match={String(matchesSettingsSearch(state.settingsSearch, 'Output Tune formatting, theme, and compact mode.'))}>
            <div className="card-title">Output</div>
            <div className="card-desc">Tune formatting, theme, and compact mode.</div>
            <div className="settings-grid">
              {renderInput('theme', 'Theme', state.settings, updateSetting)}
              {renderToggle('compact', 'Compact', state.settings, updateSetting, 'Use a shorter, minimal output format.')}
              {renderToggle('highlight', 'Highlight', state.settings, updateSetting, 'Enable syntax highlighting in responses.')}
              {renderToggle('statusAnimationEnabled', 'Status Anim', state.settings, updateSetting, 'Animate the VS Code status message and activity indicator while work is active.')}
              {renderSlider(
                'statusAnimationMs',
                'Status Speed',
                state.settings,
                updateSetting,
                600,
                2000,
                100,
                !Boolean(state.settings?.statusAnimationEnabled),
                'Controls how quickly the VS Code status message cycles through work cues.'
              )}
              {renderSlider(
                'updateDotFadeMs',
                'Update Dot Fade',
                state.settings,
                updateSetting,
                2000,
                8000,
                500,
                false,
                'Controls how long the “new” dot stays visible.'
              )}
              {renderToggle('updateDotPulseEnabled', 'Dot Pulse', state.settings, updateSetting, 'Animate the “new” dot with a subtle pulse.')}
              {renderInput('updateDotColors.error', 'Dot Color (Error)', state.settings, updateSetting, 'text', 'Hex color override for error dots (e.g., #ef4444).')}
              {renderInput('updateDotColors.warning', 'Dot Color (Warning)', state.settings, updateSetting, 'text', 'Hex color override for warning dots (e.g., #f59e0b).')}
              {renderInput('updateDotColors.info', 'Dot Color (Info)', state.settings, updateSetting, 'text', 'Hex color override for info dots. Leave blank to use theme accent.')}
              {renderInput('fixSafetyHighThreshold', 'Safety High Threshold (%)', state.settings, updateSetting, 'number', 'Scores at or above this value are labeled High.')}
              {renderInput('fixSafetyMediumThreshold', 'Safety Medium Threshold (%)', state.settings, updateSetting, 'number', 'Scores at or above this value are labeled Medium.')}
            </div>
            <div className="settings-actions">
              <div className="dot-legend">
                <span className="legend-item"><span className="new-dot dot-error" /> Error</span>
                <span className="legend-item"><span className="new-dot dot-warning" /> Warning</span>
                <span className="legend-item"><span className="new-dot dot-info" /> Info</span>
              </div>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'settings:resetDotColors' })}>Reset Dot Colors</button>
              <button className="secondary" title="Restore default safety thresholds (High 75, Medium 50)." onClick={() => vscode.postMessage({ type: 'settings:resetSafetyThresholds' })}>Reset Safety Thresholds</button>
            </div>
            <div className="settings-actions">
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'settings:resetAnimation' })}>Restore Animation Defaults</button>
            </div>
          </div>
          <div className="card" data-section="terminal" data-search-match={String(matchesSettingsSearch(state.settingsSearch, 'Terminal Capture terminal output and auto-summarize on errors.'))}>
            <div className="card-title">Terminal</div>
            <div className="card-desc">Capture terminal output and auto-summarize on errors.</div>
            <div className="settings-grid">
              {renderToggle('terminalCapture', 'Capture', state.settings, updateSetting, 'Keep recent terminal output for summaries.')}
              {renderInput('terminalCaptureMaxChars', 'Max Chars', state.settings, updateSetting, 'number')}
              {renderToggle('terminalAutoSummary', 'Auto Summary', state.settings, updateSetting, 'Auto-run summaries when errors are detected.')}
              {renderInput('terminalAutoCooldownMs', 'Auto Cooldown (ms)', state.settings, updateSetting, 'number')}
              {renderToggle('terminalAutoNotify', 'Auto Notify', state.settings, updateSetting, 'Show a notification when auto summaries finish.')}
            </div>
          </div>
        </section>
        </SettingsSearchContext.Provider>
      )}

      {viewMode === 'providers' && (
        <section className="settings" data-active-section={activeSection}>
          <div className="card" data-section="catalog">
            <div className="card-title">Providers</div>
            <div className="card-desc">Full list, missing keys, models, and health checks.</div>
            <div className="provider-filter" role="group" aria-label="Filter providers">
              <button
                className={`provider-filter-chip ${state.providerFilter === 'all' ? 'is-active' : ''}`}
                onClick={() => setState((s) => ({ ...s, providerFilter: 'all' }))}
                aria-pressed={state.providerFilter === 'all'}
              >
                All
              </button>
              <button
                className={`provider-filter-chip ${state.providerFilter === 'local' ? 'is-active' : ''}`}
                onClick={() => setState((s) => ({ ...s, providerFilter: 'local' }))}
                aria-pressed={state.providerFilter === 'local'}
              >
                Local
              </button>
              <button
                className={`provider-filter-chip ${state.providerFilter === 'cloud' ? 'is-active' : ''}`}
                onClick={() => setState((s) => ({ ...s, providerFilter: 'cloud' }))}
                aria-pressed={state.providerFilter === 'cloud'}
              >
                Cloud
              </button>
              <select
                className="input"
                style={{ marginLeft: 'auto', width: 'auto', minWidth: 180 }}
                value={state.providerSort}
                onChange={(e) => setState((s) => ({ ...s, providerSort: e.target.value }))}
                aria-label="Sort providers"
              >
                <option value="name">Sort by Name</option>
                <option value="success">Sort by Success Rate</option>
                <option value="latency">Sort by Latency</option>
              </select>
            </div>
            <div className="provider-list">
              {filteredProviders.length === 0 && <EmptyState icon="$(plug)" title="No providers" desc="Add and configure LLM providers to get started." />}
              {filteredProviders.map((p) => (
                <div key={p.id} className={`provider-item interactive ${p.active ? 'active' : ''}`}>
                  <div className="provider-main">
                    <strong>{p.label}</strong> <span className="muted">({p.id})</span>
                    {p.deprecated && <span className="provider-badge fail">deprecated</span>}
                    {p.capabilities && (
                      <span className="provider-capabilities">
                        {p.capabilities.streaming && <span className="provider-capability" role="img" aria-label="Streaming" title="Streaming">⚡</span>}
                        {p.capabilities.toolUse && <span className="provider-capability" role="img" aria-label="Tool use" title="Tool use">🔧</span>}
                        {p.capabilities.vision && <span className="provider-capability" role="img" aria-label="Vision" title="Vision">👁</span>}
                        {p.capabilities.reasoning && <span className="provider-capability" role="img" aria-label="Reasoning" title="Reasoning">🧠</span>}
                        {p.capabilities.embeddings && <span className="provider-capability" role="img" aria-label="Embeddings" title="Embeddings">📐</span>}
                      </span>
                    )}
                  </div>
                  <div className="provider-meta">
                    {p.apiKeyEnv ? `Env: ${p.apiKeyEnv}` : 'No API key required'} · {p.apiKeySet ? 'Key set' : 'Key missing'}
                    {p.active && (
                      <> · Fallback {p.fallbackAuto ? 'auto+manual' : 'manual'}{Array.isArray(p.fallbackProviders) && p.fallbackProviders.length ? ` (${p.fallbackProviders.join(', ')})` : ''}</>
                    )}
                  </div>
                  {p.perf ? (
                    <div className="provider-perf">
                      <div className="provider-perf-line">
                        {`Perf: avg ${Math.round(p.perf.avgLatencyMs || 0)}ms · p50 ${Math.round(p.perf.latencyP50Ms || 0)}ms · p95 ${Math.round(p.perf.latencyP95Ms || 0)}ms · ${p.perf.successRate ?? 0}% ok · last ${Math.round(p.perf.lastLatencyMs || 0)}ms${p.perf.lastModel ? ` · ${p.perf.lastModel}` : ''}`}
                      </div>
                      <div className="provider-sparkline">{renderSparkline(p.perf.latencies || [])}</div>
                      <div className="provider-perf-meta">
                        {`Last updated: ${p.perf.lastSeen || (p.perf.lastTs ? new Date(p.perf.lastTs).toLocaleTimeString() : 'n/a')} · ${p.perf.total || 0} samples · ${p.perf.modelCount ?? 0} models`}
                      </div>
                    </div>
                  ) : (
                    <div className="provider-perf muted">No perf samples yet.</div>
                  )}
                  <div className="provider-actions">
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'providers:doctor', provider: p.id })}>Doctor</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'providers:models', provider: p.id })}>Models</button>
                    <button onClick={() => vscode.postMessage({ type: 'providers:switch', provider: p.id })}>Use</button>
                  </div>
                </div>
              ))}
            </div>
            <div className="settings-actions">
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'providers:doctorAll' })}>Doctor All</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'providers:auto' })}>Auto-detect</button>
            </div>
            {state.providerAuto.length > 0 && (
              <div className="provider-auto-list">
                {state.providerAutoTs && (
                  <div className="provider-output-meta">Last scan: {new Date(state.providerAutoTs).toLocaleTimeString()}</div>
                )}
                {state.providerAuto.map((item) => (
                  <div key={`${item.id}-${item.host}`} className="provider-auto-item">
                    <strong>{item.id}</strong>
                    <span className="muted"> · {item.ok ? (item.keySource === 'env' ? 'key from env' : item.keySource === 'config' ? 'key from config' : 'reachable') : 'not configured'}</span>
                    <span className="muted"> · {item.host}</span>
                  </div>
                ))}
              </div>
            )}
            {state.providerDoctor && (
              <div className="provider-output">
                <div className="provider-output-title">
                  Doctor · {state.providerDoctor.provider}
                  {typeof state.providerDoctor.ok === 'boolean' && (
                    <span className={`provider-badge ${state.providerDoctor.ok ? 'ok' : 'fail'}`}>
                      {state.providerDoctor.ok ? 'ok' : 'fail'}
                    </span>
                  )}
                </div>
                {state.providerDoctor.baseUrl && (
                  <div className="provider-output-meta">Base URL: {state.providerDoctor.baseUrl}</div>
                )}
                <pre className="mono">{state.providerDoctor.message}</pre>
              </div>
            )}
            {state.providerModels && (
              <div className="provider-output">
                <div className="provider-output-title">
                  Models · {state.providerModels.provider} ({state.providerModels.count})
                  {state.providerModels.cached && <span className="provider-output-pill">cached</span>}
                  {!state.providerModels.cached && state.providerModels.count > 0 && <span className="provider-output-pill ok">auto-discovered</span>}
                </div>
                {state.providerModels.list.length > 0 && (
                  <div className="provider-output-filter">
                    <input
                      className="input"
                      type="search"
                      placeholder="Filter models…"
                      aria-label="Filter provider models"
                      value={state.providerModelsFilter}
                      onChange={(e) => setState((prev) => ({ ...prev, providerModelsFilter: e.target.value }))}
                    />
                  </div>
                )}
                {state.providerModels && state.providerModels.list.length > 0 && (
                  <div className="provider-output-meta">
                    Showing {filteredProviderModels.filteredCount} of {filteredProviderModels.count}
                  </div>
                )}
                {state.providerModels && filteredProviderModels.filteredCount === 0 && filteredProviderModels.list.length > 0 && (
                  <div className="provider-output-meta">No matches. Try clearing the filter.</div>
                )}
                {state.providerModels && state.providerModels.count === 0 && (
                  <EmptyState icon="$(plug)" title={state.providerModels.text ? 'Model discovery unavailable' : 'No models returned'} desc={state.providerModels.text || 'Check your API key or base URL configuration.'} />
                )}
                {(filteredProviderModels.list.length > 0 || !state.providerModels?.text) && (
                  <pre className="mono">
                    {filteredProviderModels.list.length
                      ? filteredProviderModels.list.join('\n')
                      : (state.providerModels?.text || 'No models available')}
                  </pre>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {viewMode === 'diagnostics' && (
        <section className="settings" data-active-section={activeSection}>
          <div className="card" data-section="health">
            <div className="card-title">Diagnostics</div>
            <div className="card-desc">Health checks, versions, provider status, and metrics snapshots.</div>
            <div className="muted">CLI bonus: try `errpilot check build.log --severity critical` or `errpilot fix error.log --tui`.</div>
            <div className="provider-output-meta">{state.diagnosticsCheckerStatus}</div>
            <div className="prompt-search" style={{ marginBottom: '12px' }}>
              <input
                className="input"
                placeholder="Search diagnostics..."
                value={state.diagnosticsSearch}
                onChange={(event) => setState((prev) => ({ ...prev, diagnosticsSearch: event.target.value }))}
                aria-label="Search diagnostics report"
              />
            </div>
            <pre className="mono">
              {state.diagnosticsSearch
                ? filteredDiagnostics
                : state.diagnostics}
            </pre>
            {state.diagnosticsExportNote && (
              <div className="provider-output-meta">{state.diagnosticsExportNote}</div>
            )}
            <div className="settings-actions diagnostics-primary-actions" role="group" aria-label="Primary diagnostics actions">
              <button onClick={() => vscode.postMessage({ type: 'diagnostics:run' })}>Run Health Checks</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:metrics' })}>Metrics Snapshot</button>
              <button className="secondary" title="Copy the human-readable diagnostics report" onClick={() => vscode.postMessage({ type: 'diagnostics:copy' })}>Copy Report</button>
              <div className="select-wrap">
                <select className="input" aria-label="Export diagnostics report" onChange={(e) => e.currentTarget.value && vscode.postMessage({ type: 'diagnostics:export', format: e.currentTarget.value })} defaultValue="">
                  <option value="" disabled>Export…</option>
                  <option value="json">Export JSON</option>
                  <option value="csv">Export CSV</option>
                </select>
              </div>
            </div>
            <details className="diagnostics-advanced">
              <summary><span>Advanced diagnostics</span></summary>
              <div className="diagnostics-groups">
                <section className="diagnostics-action-group" aria-labelledby="diagnostics-cache-title">
                  <h3 id="diagnostics-cache-title">Metrics &amp; cache</h3>
                  <div className="diagnostics-action-grid" role="group" aria-label="Metrics and cache snapshots">
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:metricsClear' })}>Clear Metrics</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:cache' })}>Cache Snapshot</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:cacheClear' })}>Clear Cache</button>
                  </div>
                </section>
                <section className="diagnostics-action-group" aria-labelledby="diagnostics-context-title">
                  <h3 id="diagnostics-context-title">Context &amp; incident snapshots</h3>
                  <div className="diagnostics-action-grid" role="group" aria-label="Context and incident snapshots">
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:context' })}>Context Snapshot</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:contextClear' })}>Clear Context</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:summary' })}>Summary Snapshot</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:summaryClear' })}>Clear Summary</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:batch' })}>Batch Snapshot</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:batchClear' })}>Clear Batch</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:incident' })}>Incident Snapshot</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:incidentClear' })}>Clear Incident</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:confidence' })}>Confidence Snapshot</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:confidenceClear' })}>Clear Confidence</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:triage' })}>Triage Snapshot</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:triageClear' })}>Clear Triage</button>
                  </div>
                </section>
                <section className="diagnostics-action-group" aria-labelledby="diagnostics-integrations-title">
                  <h3 id="diagnostics-integrations-title">Telemetry &amp; integrations</h3>
                  <div className="diagnostics-action-grid" role="group" aria-label="Telemetry and integration snapshots">
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:telemetry' })}>Telemetry Snapshot</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:telemetryClear' })}>Clear Telemetry</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:redact' })}>Redaction Snapshot</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:redactClear' })}>Clear Redaction</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:plugins' })}>Plugin Snapshot</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:pluginsClear' })}>Clear Plugins</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:rollback' })}>Rollback Snapshot</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'diagnostics:rollbackClear' })}>Clear Rollback</button>
                  </div>
                </section>
                <section className="diagnostics-action-group" aria-labelledby="diagnostics-eval-title">
                  <h3 id="diagnostics-eval-title">Evaluation &amp; report formats</h3>
                  <div className="diagnostics-action-grid" role="group" aria-label="Evaluation and report format actions">
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:evalBench' })}>Run Eval Bench</button>
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'action:evalReport' })}>Show Eval Report</button>
                    <button className="secondary" title="Copy structured JSON for scripts and bug reports" onClick={() => vscode.postMessage({ type: 'diagnostics:copyJson' })}>Copy JSON</button>
                    <button className="secondary" title="Copy CSV for spreadsheets and quick filters" onClick={() => vscode.postMessage({ type: 'diagnostics:copyCsv' })}>Copy CSV</button>
                    <button className="secondary" title="Copy JSONL for streaming pipelines" onClick={() => vscode.postMessage({ type: 'diagnostics:copyJsonl' })}>Copy JSONL</button>
                  </div>
                </section>
              </div>
            </details>
          </div>
        </section>
      )}

      {viewMode === 'prompts' && (
        <section className="settings" data-active-section={activeSection}>
          <div className="card" data-section="library">
            <div className="card-title">Prompt Templates</div>
            <div className="card-desc">Search, preview, and force-apply templates.</div>
            <div className="settings-actions">
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'prompts:openFolder' })}>Open Prompts Folder</button>
              <button onClick={() => vscode.postMessage({ type: 'prompts:create' })}>Create Template</button>
              <button className="secondary" onClick={() => vscode.postMessage({ type: 'prompts:createFromSelection' })}>Create From Selection</button>
            </div>
            <div className="prompt-search">
              <input
                type="search"
                placeholder="Search prompts…"
                aria-label="Search prompt templates"
                value={state.promptSearch}
                onChange={(event) => setState((prev) => ({ ...prev, promptSearch: event.target.value }))}
              />
              <select
                value={state.promptTag}
                aria-label="Filter prompt templates by tag"
                onChange={(event) => setState((prev) => ({ ...prev, promptTag: event.target.value }))}
              >
                <option value="">All tags</option>
                {collectTags(state.promptTemplates).map((tag) => (
                  <option key={tag} value={tag}>{tag}</option>
                ))}
              </select>
            </div>
            {(() => {
              return (
                <div className="prompt-list">
                  {filteredPromptsMemo.length === 0 && (
                    <EmptyState icon="$(note)" title="No prompts found" desc="Create a template or adjust your search filters." />
                  )}
                  {filteredPromptsMemo.map((tpl) => (
                <div key={tpl.name} className={`prompt-item ${state.promptActive === tpl.name ? 'active' : ''}`}>
                  <div className="prompt-title">{tpl.title || tpl.name}</div>
                  {tpl.summary && <div className="prompt-summary">{tpl.summary}</div>}
                  {tpl.tags && tpl.tags.length > 0 && (
                    <div className="prompt-tags">
                      {tpl.tags.map((tag) => (
                        <button
                          key={`${tpl.name}-${tag}`}
                          className={`prompt-tag ${state.promptTag === tag ? 'active' : ''}`}
                          onClick={() => setState((prev) => ({ ...prev, promptTag: prev.promptTag === tag ? '' : tag }))}
                        >
                          {tag}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="prompt-actions">
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'prompts:preview', name: tpl.name })}>Preview</button>
                    <button onClick={() => vscode.postMessage({ type: 'prompts:apply', name: tpl.name })}>Force Apply</button>
                  </div>
                </div>
                  ))}
                </div>
              );
            })()}
            <div className="prompt-preview">
              <div className="prompt-preview-title">Preview</div>
              <pre className="mono">{state.promptPreview}</pre>
              <div className="actions">
                <button className="secondary" onClick={() => vscode.postMessage({ type: 'prompts:apply', name: '' })}>Clear</button>
              </div>
            </div>
          </div>
        </section>
      )}

      {viewMode === 'runtime' && (
        <section className="settings" data-active-section={activeSection}>
          <div className="card" data-section="incidents">
            <div className="card-title">Runtime Incidents</div>
            <div className="card-desc">Live runtime clusters with drilldown and quick actions.</div>
            <div className="runtime-quick-actions" role="group" aria-label="Quick runtime actions">
              {QUICK_RUNTIME_ACTIONS.map((action) => (
                <button key={action.type} className="secondary" onClick={() => vscode.postMessage({ type: action.type })}>
                  {action.label}
                </button>
              ))}
            </div>
            <details className="runtime-more-tools">
              <summary>
                <span>More runtime tools</span>
                <span className="runtime-tool-count">{ADVANCED_RUNTIME_ACTIONS.length}</span>
              </summary>
              <div className="runtime-tool-actions" role="group" aria-label="Additional runtime actions">
                {ADVANCED_RUNTIME_ACTIONS.map((action) => (
                  <button
                    key={action.type}
                    className={'primary' in action && action.primary ? undefined : 'secondary'}
                    onClick={() => vscode.postMessage({ type: action.type })}
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            </details>
            <div className="runtime-filters">
              <input
                className="input"
                type="search"
                placeholder="Search incidents…"
                aria-label="Search runtime incidents"
                value={runtimeQuery}
                onChange={(event) => setRuntimeQuery(event.target.value)}
              />
              <select aria-label="Filter incidents by severity" value={runtimeSeverity} onChange={(event) => setRuntimeSeverity(event.target.value as any)}>
                <option value="all">All severities</option>
                <option value="critical">Critical</option>
                <option value="error">Error</option>
                <option value="warning">Warning</option>
              </select>
              <select aria-label="Filter incidents by grouping" value={runtimeGrouping} onChange={(event) => setRuntimeGrouping(event.target.value as any)}>
                <option value="all">All grouping modes</option>
                <option value="semantic">Semantic</option>
                <option value="signature">Signature</option>
              </select>
            </div>
            <details className="runtime-settings-disclosure">
              <summary>
                <span>Runtime Tuning</span>
                <span className="runtime-tool-count">14</span>
              </summary>
              <div className="runtime-controls">
                <label className="setting">
                  <span className="setting-label">Autopatch Policy</span>
                  <select
                    value={String(state.settings?.autopatchPolicy || 'balanced')}
                    onChange={(event) => vscode.postMessage({ type: 'runtime:settings:update', key: 'autopatchPolicy', value: event.target.value })}
                  >
                    <option value="strict">strict</option>
                    <option value="balanced">balanced</option>
                    <option value="aggressive">aggressive</option>
                  </select>
                </label>
                <label className="setting">
                  <span className="setting-label">Autopatch Max Lines Override</span>
                  <input
                    type="number"
                    min="0"
                    value={state.settings?.autopatchMaxLines ?? 0}
                    onChange={(event) => vscode.postMessage({ type: 'runtime:settings:update', key: 'autopatchMaxLines', value: Number(event.target.value) })}
                  />
                </label>
                <label className="setting">
                  <span className="setting-label">Autopatch Max Attempts Override</span>
                  <input
                    type="number"
                    min="0"
                    value={state.settings?.autopatchMaxAttempts ?? 0}
                    onChange={(event) => vscode.postMessage({ type: 'runtime:settings:update', key: 'autopatchMaxAttempts', value: Number(event.target.value) })}
                  />
                </label>
                <label className="setting">
                  <span className="setting-label">Autopatch Min Confidence Override</span>
                  <input
                    type="number"
                    step="0.01"
                    min="-1"
                    max="1"
                    value={state.settings?.autopatchMinConfidence ?? -1}
                    onChange={(event) => vscode.postMessage({ type: 'runtime:settings:update', key: 'autopatchMinConfidence', value: Number(event.target.value) })}
                  />
                </label>
                <label className="setting">
                  <span className="setting-label">Semantic Grouping</span>
                  <input
                    type="checkbox"
                    checked={Boolean(state.settings?.pilotAiGroupEnabled ?? true)}
                    onChange={(event) => vscode.postMessage({ type: 'runtime:settings:update', key: 'pilotAiGroupEnabled', value: event.target.checked })}
                  />
                </label>
                <label className="setting">
                  <span className="setting-label">Merge Threshold</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="1"
                    value={state.settings?.pilotSemanticMergeThreshold ?? 0.74}
                    onChange={(event) => vscode.postMessage({ type: 'runtime:settings:update', key: 'pilotSemanticMergeThreshold', value: Number(event.target.value) })}
                  />
                </label>
                <label className="setting">
                  <span className="setting-label">Lexical Threshold</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="1"
                    value={state.settings?.pilotSemanticLexicalThreshold ?? 0.62}
                    onChange={(event) => vscode.postMessage({ type: 'runtime:settings:update', key: 'pilotSemanticLexicalThreshold', value: Number(event.target.value) })}
                  />
                </label>
                <label className="setting">
                  <span className="setting-label">Embedding Threshold</span>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="1"
                    value={state.settings?.pilotSemanticEmbeddingThreshold ?? 0.84}
                    onChange={(event) => vscode.postMessage({ type: 'runtime:settings:update', key: 'pilotSemanticEmbeddingThreshold', value: Number(event.target.value) })}
                  />
                </label>
                <label className="setting">
                  <span className="setting-label">Embedding Cache TTL (h)</span>
                  <input
                    type="number"
                    min="1"
                    value={state.settings?.pilotEmbeddingCacheTtlHours ?? 24}
                    onChange={(event) => vscode.postMessage({ type: 'runtime:settings:update', key: 'pilotEmbeddingCacheTtlHours', value: Number(event.target.value) })}
                  />
                </label>
                <label className="setting">
                  <span className="setting-label">Embedding Cache Max</span>
                  <input
                    type="number"
                    min="20"
                    value={state.settings?.pilotEmbeddingCacheMax ?? 400}
                    onChange={(event) => vscode.postMessage({ type: 'runtime:settings:update', key: 'pilotEmbeddingCacheMax', value: Number(event.target.value) })}
                  />
                </label>
                <label className="setting">
                  <span className="setting-label">Runtime SLO Target (%)</span>
                  <input
                    type="number"
                    step="0.01"
                    min="50"
                    max="99.999"
                    value={state.settings?.runtimeSloTarget ?? 99.9}
                    onChange={(event) => vscode.postMessage({ type: 'runtime:settings:update', key: 'runtimeSloTarget', value: Number(event.target.value) })}
                  />
                </label>
                <label className="setting">
                  <span className="setting-label">Runtime SLO Window (h)</span>
                  <input
                    type="number"
                    min="1"
                    value={state.settings?.runtimeSloWindowHours ?? 24}
                    onChange={(event) => vscode.postMessage({ type: 'runtime:settings:update', key: 'runtimeSloWindowHours', value: Number(event.target.value) })}
                  />
                </label>
                <label className="setting">
                  <span className="setting-label">Patch Verify Command</span>
                  <input
                    type="text"
                    value={String(state.settings?.patchPreviewVerifyCommand ?? '')}
                    onChange={(event) => vscode.postMessage({ type: 'runtime:settings:update', key: 'patchPreviewVerifyCommand', value: event.target.value })}
                  />
                </label>
                <label className="setting">
                  <span className="setting-label">Patch Verify Timeout (s)</span>
                  <input
                    type="number"
                    min="10"
                    value={state.settings?.patchPreviewVerifyTimeout ?? 300}
                    onChange={(event) => vscode.postMessage({ type: 'runtime:settings:update', key: 'patchPreviewVerifyTimeout', value: Number(event.target.value) })}
                  />
                </label>
              </div>
            </details>
            <div className="runtime-layout">
              <div className="runtime-list">
                {runtimeClustersFiltered.length === 0 && <EmptyState icon="$(search)" title="No incidents match" desc="Try adjusting severity, grouping, or search filters." />}
                {runtimeClustersFiltered.map((cluster, idx) => {
                  const id = cluster.clusterId || `cluster-${idx}`;
                  const active = (runtimeSelected?.clusterId || `cluster-${idx}`) === id;
                  return (
                    <button
                      key={id}
                      className={`runtime-cluster ${active ? 'active' : ''}`}
                      onClick={() => setRuntimeSelectedCluster(id)}
                    >
                      <div className="runtime-cluster-head">
                        <span className={`risk risk-${cluster.severity || 'warning'}`}>{(cluster.severity || 'warning').toUpperCase()}</span>
                        <span className="muted">x{cluster.count || 0}</span>
                      </div>
                      <div className="runtime-cluster-title">{cluster.message || 'Unknown incident'}</div>
                      <div className="runtime-cluster-meta">mode: {cluster.groupingMode || 'signature'}</div>
                    </button>
                  );
                })}
              </div>
              <div className="runtime-detail">
                {!runtimeSelected && <div className="muted">Select an incident cluster.</div>}
                {runtimeSelected && (
                  <>
                    <div className="runtime-detail-title">{runtimeSelected.message || 'Unknown incident'}</div>
                    <pre className="mono">
                      {`Severity: ${runtimeSelected.severity || 'warning'}\nCount: ${runtimeSelected.count || 0}\nGrouping: ${runtimeSelected.groupingMode || 'signature'}\nLast Seen: ${runtimeSelected.lastSeen || 'n/a'}\n\nRoot Cause:\n${runtimeSelected.rootCause || 'Unknown'}\n\nSuggested Fix:\n${runtimeSelected.suggestion || 'No suggestion.'}`}
                    </pre>
                    <div className="runtime-events">
                      <div className="card-title">Events</div>
                      {runtimeEventsForSelection.length === 0 && <EmptyState icon="$(inbox)" title="No matching events" desc="Select a different cluster or refresh the runtime data." />}
                      {runtimeEventsForSelection.slice(0, 20).map((event, idx) => (
                        <div key={`${event.id || idx}`} className="runtime-event">
                          <div className="runtime-event-head">
                            <span className={`risk risk-${event.severity || 'warning'}`}>{(event.severity || 'warning').toUpperCase()}</span>
                            <span className="muted">{event.source || 'unknown'} · {event.ts || ''}</span>
                          </div>
                          <div>{event.message || 'Runtime error'}</div>
                          {event.location?.file && (
                            <button className="secondary" onClick={() => vscode.postMessage({ type: 'runtime:openFile', filePath: event.location?.file, line: event.location?.line })}>
                              Open {event.location.file}:{event.location.line || '?'}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
            {state.pilotWorkspace && <div className="provider-output-meta">Workspace: {state.pilotWorkspace}</div>}
          </div>
        </section>
      )}

      {(viewMode === 'panel' || viewMode === 'sidebar') && activeSection !== 'actions' && (
      <>
      <div className="workspace-heading">
        <div>
          <div className="workspace-kicker">ERRPILOT WORKSPACE</div>
          <h1 className="workspace-title">{activeWorkspaceCopy?.title || navItems.find((item) => item.key === activeSection)?.label || 'Workspace'}</h1>
          <p className="workspace-description">{activeWorkspaceCopy?.description}</p>
        </div>
        <span className="workspace-position" aria-label={`Section ${navItems.findIndex((item) => item.key === activeSection) + 1} of ${navItems.length}`}>
          {String(navItems.findIndex((item) => item.key === activeSection) + 1).padStart(2, '0')} <span>/</span> {String(navItems.length).padStart(2, '0')}
        </span>
      </div>
      <section className="grid panel-grid" data-active-section={activeSection}>
        <div className="card" data-section="overview">
          <div className="card-title">Prompt Templates</div>
          <div className="card-desc">Pick a template to force-apply and preview its content.</div>
          <div className="prompt-picker">
            <select
              value={state.promptSelected}
              onChange={(event) => {
                const name = event.target.value;
                if (!name) return;
                setState((prev) => ({ ...prev, promptSelected: name }));
                vscode.postMessage({ type: 'prompts:preview', name });
              }}
            >
              <option value="">Select template</option>
              {state.promptTemplates.map((tpl) => (
                <option key={tpl.name} value={tpl.name}>{tpl.name}</option>
              ))}
            </select>
            <div className="prompt-active">Active: {state.promptActive || 'none'}</div>
          </div>
          <pre className="mono">{state.promptPreview}</pre>
          <div className="actions">
            <button onClick={() => vscode.postMessage({ type: 'prompts:apply', name: state.promptSelected })}>Force Apply</button>
            <button className="secondary" onClick={() => vscode.postMessage({ type: 'prompts:apply', name: '' })}>Clear</button>
          </div>
        </div>
        <div className="card interactive" data-section="analysis" data-pulse="result">
          <div className="card-title">Result {renderNewDot(state.recentUpdates, 'result', state.updateDotFadeMs, state.updateDotPulseEnabled, 'info', state.updateDotColors)}</div>
          {busyStatus ? (
            <div aria-label="Loading analysis results">
              <div className="shimmer" style={{ height: '16px', marginBottom: '8px', width: '80%' }} />
              <div className="shimmer" style={{ height: '16px', marginBottom: '8px', width: '100%' }} />
              <div className="shimmer" style={{ height: '16px', marginBottom: '8px', width: '60%' }} />
              <div className="shimmer" style={{ height: '16px', marginBottom: '8px', width: '90%' }} />
              <div className="shimmer" style={{ height: '16px', width: '45%' }} />
            </div>
          ) : state.result ? (
            <ResultView text={state.result} textRef={resultRef} />
          ) : (
            <EmptyState
              icon="$(output)"
              title="No result yet"
              desc="Run an analysis or fix to see results here."
              actions={[
                { label: 'Analyze File', onClick: () => vscode.postMessage({ type: 'action:analyzeFile' }), primary: true },
                { label: 'Fix File', onClick: () => vscode.postMessage({ type: 'action:fixFile' }) },
              ]}
            />
          )}
        </div>
        <div className="card" data-section="overview">
          <div className="card-title">Confidence</div>
          {state.confidence ? (
            <pre className="mono">
              {`Level: ${state.confidence.level || 'unknown'}\nScore: ${state.confidence.score ?? 'n/a'}\n${state.confidenceReason || ''}`}
            </pre>
          ) : (
            <EmptyState icon="$(target)" title="No confidence metadata" desc="Confidence scores appear after analysis runs." />
          )}
        </div>
        <div className="card" data-section="analysis">
          <div className="card-title">Triage Lanes</div>
          {state.triage?.lanes ? (
            <pre className="mono">{Object.entries(state.triage.lanes).map(([k, v]) => `${k}\n${String(v).slice(0, 500)}`).join('\n\n')}</pre>
          ) : (
            <EmptyState icon="$(list-flat)" title="No triage lanes" desc="Multi-agent triage results will appear here." />
          )}
        </div>
        <div className="card" data-section="analysis">
          <div className="card-title">MCP Runtime</div>
          {state.mcp ? (
            <pre className="mono">
              {`Env: ${state.mcp.environment || 'auto'}\nReason: ${state.mcp.reason || 'n/a'}\nCalls: ${(state.mcp.calls || []).length}\nErrors: ${(state.mcp.errors || []).length}\n\n${(state.mcp.calls || []).slice(0, 8).map((call, idx) => `${idx + 1}. ${call.server || 'unknown'}#${call.tool || ''} [${call.sourcePlatform || 'unknown'}/${call.sourceId || 'unknown'}]`).join('\n') || 'No successful calls.'}${(state.mcp.errors || []).length ? `\n\n${(state.mcp.errors || []).slice(0, 6).map((err, idx) => `E${idx + 1}. ${err.server || 'unknown'}: ${err.error || 'error'}`).join('\n')}` : ''}`}
            </pre>
          ) : (
            <EmptyState icon="$(plug)" title="No MCP metadata" desc="MCP server calls and errors appear here when enabled." />
          )}
          {state.mcpSources.length > 0 && (
            <div className="provider-output-meta">
              Sources: {state.mcpSources.filter((item) => item.exists).length}/{state.mcpSources.length} · callable {(state.mcpSources || []).reduce((acc, item) => acc + Number(item.callableCount || 0), 0)}
            </div>
          )}
        </div>
        <div className="card" data-section="analysis">
          <div className="card-title">RAG Citations</div>
          {state.citations.length ? (
            <pre className="mono">{state.citations.map((c) => `${c.filePath}:${c.startLine}-${c.endLine} (score ${c.score})\n${c.excerpt}`).join('\n\n')}</pre>
          ) : (
            <EmptyState icon="$(book)" title="No citations yet" desc="RAG citations from local code/docs appear after analysis." />
          )}
        </div>
        <div className="card" data-section="analysis">
          <div className="card-title">Policy Violations</div>
          {state.policy?.summary?.total ? (
            <pre className="mono">
              {`Total: ${state.policy.summary.total} (high ${state.policy.summary.high || 0}, medium ${state.policy.summary.medium || 0}, low ${state.policy.summary.low || 0})\n\n${(state.policy.violations || []).slice(0, 12).map((v) => `[${v.severity}] ${v.id} @ ${v.filePath}\n${v.message}\nAutofix: ${v.suggestion}`).join('\n\n')}`}
            </pre>
          ) : (
            <EmptyState icon="$(shield)" title="No policy violations" desc="Security, license, and style checks will appear here." />
          )}
        </div>
        <div className="card" data-section="analysis">
          <div className="card-title">Diff Intelligence</div>
          {state.diffIntelligence?.summary?.totalHunks ? (
            <pre className="mono">
              {`Hunks: ${state.diffIntelligence.summary.totalHunks} (high ${state.diffIntelligence.summary.highRisk || 0}, medium ${state.diffIntelligence.summary.mediumRisk || 0}, low ${state.diffIntelligence.summary.lowRisk || 0})\n\n${(state.diffIntelligence.hunks || []).slice(0, 12).map((h) => `${h.filePath} ${h.header}\n${h.commentary}`).join('\n\n')}`}
            </pre>
          ) : (
            <EmptyState icon="$(brain)" title="No diff intelligence" desc="Hunk risk commentary streams while patches are generated." />
          )}
        </div>
        <div className="card" data-section="analysis">
          <div className="card-title">Similar Past Fixes</div>
          {state.similarFixes.length ? (
            <pre className="mono">
              {state.similarFixes.slice(0, 8).map((item, idx) => `${idx + 1}. [${item.outcome || 'unknown'}] score=${item.score ?? 0}\n${item.signature || '(no signature)'}\n${item.summary || ''}`).join('\n\n')}
            </pre>
          ) : (
            <EmptyState icon="$(git-pull-request)" title="No similar fixes yet" desc="Team memory learns from accepted and rejected fixes over time." />
          )}
          {state.memoryStats && (
            <div className="provider-output-meta">
              Memory: {state.memoryStats.total || 0} entries · accepted {state.memoryStats.accepted || 0} · rejected {state.memoryStats.rejected || 0}
            </div>
          )}
        </div>
        <div className="card" data-section="analysis">
          <div className="card-title">Applied Skills</div>
          {state.skills?.selected?.length ? (
            <pre className="mono">
              {state.skills.selected.map((skill, idx) => `${idx + 1}. ${skill.name || '(unnamed)'} (score: ${skill.score ?? 0}) [${skill.sourceType || 'builtin'}:${skill.sourcePlatform || 'errpilot'}]\n   ${skill.summary || ''}`).join('\n\n')}
            </pre>
          ) : (
            <EmptyState icon="$(lightbulb)" title="No skills applied" desc="Skills are auto-selected based on error context and environment." />
          )}
          {state.skills?.contextChars != null && (
            <div className="provider-output-meta">
              Skills context: {state.skills.contextChars} chars injected into prompt
            </div>
          )}
        </div>
        <div className="card" data-section="runtime">
          <div className="card-title">Runtime Pilot Stream</div>
          {state.pilotEvents.length ? (
            <pre className="mono">
              {state.pilotEvents.slice(0, 8).map((event, idx) => {
                const loc = event.location?.file ? ` (${event.location.file}:${event.location.line || '?'})` : '';
                return `${idx + 1}. [${event.severity || 'warning'}] ${event.message || 'Runtime error'}${loc}\n   ${event.source || 'unknown'} • ${event.ts || ''}`;
              }).join('\n\n')}
            </pre>
          ) : (
            <EmptyState
              icon="$(broadcast)"
              title="No pilot events yet"
              desc="Start Pilot to stream runtime events here."
              actions={[
                { label: 'Start Pilot', onClick: () => vscode.postMessage({ type: 'action:pilotStart' }), primary: true },
                { label: 'Live Feed', onClick: () => vscode.postMessage({ type: 'action:pilotTailLive' }) },
              ]}
            />
          )}
          {state.pilotWorkspace && (
            <div className="provider-output-meta">Workspace: {state.pilotWorkspace}</div>
          )}
        </div>
        <div className="card" data-section="runtime">
          <div className="card-title">Grouped Incidents</div>
          {state.pilotClusters.length ? (
            <pre className="mono">
              {state.pilotClusters.slice(0, 8).map((cluster, idx) => `${idx + 1}. [${cluster.severity || 'warning'}] ${cluster.message || 'Unknown'} (${cluster.count || 0})\nmode=${cluster.groupingMode || 'signature'}\n${cluster.rootCause || ''}`).join('\n\n')}
            </pre>
          ) : (
            <EmptyState
              icon="$(folder-opened)"
              title="No incident clusters"
              desc="Runtime incidents are grouped by signature or semantic similarity."
              actions={[
                { label: 'Runtime Intel', onClick: () => vscode.postMessage({ type: 'action:runtimeIntel' }), primary: true },
                { label: 'Pilot Tail', onClick: () => vscode.postMessage({ type: 'action:pilotTail' }) },
              ]}
            />
          )}
        </div>
        <div className="card" data-section="overview">
          <div className="card-title">Steps</div>
          <pre className="mono">{state.steps}</pre>
        </div>
        <div className="card" data-section="overview">
          <div className="card-title">Recent Runs</div>
          {renderRecentRuns(state.recent)}
        </div>
        <div className="card interactive" data-section="signatures" data-pulse="signatures">
          <div className="card-title">Error Signatures {renderNewDot(state.recentUpdates, 'signatures', state.updateDotFadeMs, state.updateDotPulseEnabled, 'error', state.updateDotColors)}</div>
          <div className="toggle-row">
            <label>
              <input type="radio" name="sig-group" checked={state.signatureGroupBy === 'language'} onChange={() => setState((prev) => ({ ...prev, signatureGroupBy: 'language' }))} />
              By language
            </label>
            <label>
              <input type="radio" name="sig-group" checked={state.signatureGroupBy === 'file'} onChange={() => setState((prev) => ({ ...prev, signatureGroupBy: 'file' }))} />
              By file
            </label>
            <label>
              <input type="radio" name="sig-group" checked={state.signatureGroupBy === 'none'} onChange={() => setState((prev) => ({ ...prev, signatureGroupBy: 'none' }))} />
              Flat
            </label>
          </div>
          {renderSignatures(state.signatureItems, state.signatureGroupBy, vscode)}
        </div>
        <div className="card" data-section="signatures">
          <div className="card-title">Signature Trends</div>
          <div className="toggle-row">
            <label>
              <input type="radio" name="trend-window" checked={state.trendWindow === 'last10'} onChange={() => setState((prev) => ({ ...prev, trendWindow: 'last10' }))} />
              Last 10 runs
            </label>
            <label>
              <input type="radio" name="trend-window" checked={state.trendWindow === 'lastHour'} onChange={() => setState((prev) => ({ ...prev, trendWindow: 'lastHour' }))} />
              Last hour
            </label>
          </div>
          {renderSignatureChart(state.signatureItems, state.trendWindow)}
        </div>
        <div className="card interactive" data-section="runtime" data-pulse="terminal">
          <div className="card-title">Terminal Summary {renderNewDot(state.recentUpdates, 'terminal', state.updateDotFadeMs, state.updateDotPulseEnabled, 'warning', state.updateDotColors)}</div>
          {busyStatus && !state.terminal ? (
            <div aria-label="Loading terminal summary">
              <div className="shimmer" style={{ height: '14px', marginBottom: '8px', width: '70%' }} />
              <div className="shimmer" style={{ height: '14px', marginBottom: '8px', width: '90%' }} />
              <div className="shimmer" style={{ height: '14px', width: '50%' }} />
            </div>
          ) : state.terminal && state.terminal !== 'No terminal summary yet.' ? (
            <pre className="mono">{state.terminal}</pre>
          ) : (
            <EmptyState icon="$(terminal)" title="No terminal summary" desc="Capture terminal output to get auto-summaries on errors." />
          )}
          {state.terminalLastSummaryAt && (
            <div className="provider-output-meta">Last summary: {new Date(state.terminalLastSummaryAt).toLocaleTimeString()}</div>
          )}
          <div className="actions">
            <button className="secondary" onClick={() => vscode.postMessage({ type: 'summarizeTerminal' })}>Summarize</button>
          </div>
        </div>
        <div className="card" data-section="runtime">
          <div className="card-title">Terminal Live Feed</div>
          <div className="toggle-row">
            <label>
              <input
                type="checkbox"
                checked={state.terminalErrorsOnly}
                onChange={(event) => setState((prev) => ({ ...prev, terminalErrorsOnly: event.target.checked }))}
              />
              Errors only
            </label>
          </div>
          <pre className="mono terminal-live">{filteredTerminal}</pre>
        </div>
        <div className="card interactive" data-section="fix" data-pulse="diff">
          <div className="card-title">Diff {renderNewDot(state.recentUpdates, 'diff', state.updateDotFadeMs, state.updateDotPulseEnabled, 'info', state.updateDotColors)}</div>
          {busyStatus && (!state.diff || state.diff === 'No diff found.') ? (
            <div aria-label="Loading diff">
              <div className="shimmer" style={{ height: '14px', marginBottom: '6px', width: '85%' }} />
              <div className="shimmer" style={{ height: '14px', marginBottom: '6px', width: '65%' }} />
              <div className="shimmer" style={{ height: '14px', marginBottom: '6px', width: '95%' }} />
              <div className="shimmer" style={{ height: '14px', width: '40%' }} />
            </div>
          ) : state.diff && state.diff !== 'No diff found.' ? (
            <>
              <ResultView text={state.diff} mode="diff" gutter={false} />
              <div className="actions">
                <button onClick={() => vscode.postMessage({ type: 'applyDiff', diff: state.diff })}>Apply</button>
                <button className="secondary" onClick={() => vscode.postMessage({ type: 'copyDiff', diff: state.diff })}>Copy</button>
              </div>
            </>
          ) : (
            <EmptyState
              icon="$(diff)"
              title="No diff yet"
              desc="Run a fix to generate a code diff."
              actions={[
                { label: 'Fix File', onClick: () => vscode.postMessage({ type: 'action:fixFile' }), primary: true },
                { label: 'Fix Project', onClick: () => vscode.postMessage({ type: 'action:fixProject' }) },
              ]}
            />
          )}
        </div>
        <div className="card" data-section="fix">
          <div className="card-title">Fix Safety</div>
          {state.fixSafety ? <pre className="mono">{state.fixSafety}</pre> :             <EmptyState icon="$(lock)" title="No safety notes yet" desc="Safety rationale appears after fix generation." />}
        </div>
        <div className="card interactive" data-section="fix" data-pulse="fix">
          <div className="card-title">Fix Review {renderNewDot(state.recentUpdates, 'fix', state.updateDotFadeMs, state.updateDotPulseEnabled, 'info', state.updateDotColors)}</div>
          {busyStatus && !hasFiles ? (
            <div aria-label="Loading fix review">
              <div className="safety-score unknown" style={{ opacity: 0.5 }}>
                <div className="safety-label">Safety score</div>
                <div className="safety-bar"><div className="safety-bar-fill" style={{ width: '0%' }} /></div>
                <div className="safety-value">—</div>
              </div>
              <div className="shimmer" style={{ height: '40px', marginTop: '12px', borderRadius: 'var(--radius-md)' }} />
              <div className="shimmer" style={{ height: '40px', marginTop: '8px', borderRadius: 'var(--radius-md)' }} />
            </div>
          ) : (
            <>
          <div className={`safety-score ${safetyClass}`}>
            <div className="safety-label">
              Safety score
              {renderHint('Estimated safety based on the fix rationale. Higher means smaller, well-tested, low-impact changes.')}
            </div>
            <div className="safety-bar">
              <div className="safety-bar-fill" style={{ width: `${safetyScore ?? 0}%` }} />
            </div>
            <div className="safety-value">{safetyScore === null ? '—' : `${safetyScore}%`}</div>
          <div className="safety-meta">{safetyLabel} · High ≥ {safeHigh} · Medium ≥ {safeMedium}</div>
          <button className="secondary small" onClick={() => vscode.postMessage({ type: 'settings:resetSafetyThresholds' })}>Reset safety thresholds</button>
          <div className="safety-sliders">
              <label className="safety-slider">
                <span className="slider-label">High {renderHint('Set the threshold for High safety.')}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={safeHigh}
                  onChange={(event) => updateSetting('fixSafetyHighThreshold', Number(event.target.value))}
                />
                <span>{safeHigh}</span>
              </label>
              <label className="safety-slider">
                <span className="slider-label">Medium {renderHint('Set the threshold for Medium safety.')}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={safeMedium}
                  onChange={(event) => updateSetting('fixSafetyMediumThreshold', Number(event.target.value))}
                />
                <span>{safeMedium}</span>
              </label>
            </div>
          </div>
          {!state.workspaceTrusted && (
            <div className="trust-banner inline">
              <div>
                <strong>Workspace Untrusted</strong>
                <div className="muted">Trust to apply fixes.</div>
              </div>
              <button onClick={() => vscode.postMessage({ type: 'workspace:trust' })}>
                {state.trustPendingApply ? 'Trust & Apply' : 'Trust Workspace'}
              </button>
            </div>
          )}
          {hasFiles ? (
            <div className="review-list">
              <div className="review-summary">
                <span>{selectedDiffFiles.length} of {state.diffFiles.length} files selected</span>
                <span>· +{selectedDiffFiles.reduce((s, f) => s + f.added, 0)} / -{selectedDiffFiles.reduce((s, f) => s + f.removed, 0)} lines</span>
                <span>· {state.diffFiles.filter(f => f.selected && f.risk === 'high').length} high-risk</span>
                <button className="secondary small" onClick={() => {
                  const allSelected = state.diffFiles.every(f => f.selected);
                  setState((prev) => ({ ...prev, diffFiles: prev.diffFiles.map(f => ({ ...f, selected: !allSelected })) }));
                }}>
                  {state.diffFiles.every(f => f.selected) ? 'Deselect All' : 'Select All'}
                </button>
              </div>
              {state.diffFiles.map((file, idx) => (
                <div className={`review-item ${file.selected ? '' : 'review-item-rejected'}`} key={`${file.filePath}-${idx}`}>
                  <label>
                    <input
                      type="checkbox"
                      checked={file.selected}
                      onChange={(event) => {
                        const next = [...state.diffFiles];
                        next[idx] = { ...next[idx], selected: event.target.checked };
                        setState((prev) => ({ ...prev, diffFiles: next }));
                      }}
                    />
                    <span>{file.filePath}</span>
                  </label>
                  <div className={`risk risk-${file.risk}`}>{file.risk.toUpperCase()}</div>
                  <div className="stats">{`+${file.added} / -${file.removed} · ${file.hunks} hunks · ${(file.sizeBytes / 1024).toFixed(1)}kb · ${file.language}`}</div>
                  <div className="review-actions">
                    <button className="secondary small" onClick={() => vscode.postMessage({ type: 'previewDiff', filePath: file.filePath, patch: file.patch })}>Preview</button>
                    <button className="secondary small danger" onClick={() => {
                      const next = [...state.diffFiles];
                      next[idx] = { ...next[idx], selected: false };
                      setState((prev) => ({ ...prev, diffFiles: next }));
                    }}>Reject</button>
                  </div>
                  {file.hunkHeaders.length > 0 && (
                    <div className="hunks">
                      {file.hunkHeaders.map((hunk, hIdx) => (
                        <span key={`${file.filePath}-h${hIdx}`} className="hunk-chip">{hunk}</span>
                      ))}
                    </div>
                  )}
                  {file.hunkSnippets && file.hunkSnippets.length > 0 && (
                    <div className="hunk-preview">
                      <pre className="mono">{file.hunkSnippets[0]}</pre>
                      {file.hunkSnippets.length > 1 && (
                        <button
                          className="secondary"
                          onClick={() => setExpanded((prev) => ({ ...prev, [file.filePath]: !prev[file.filePath] }))}
                        >
                          {expanded[file.filePath] ? 'Hide hunks' : `Show ${file.hunkSnippets.length - 1} more`}
                        </button>
                      )}
                      {expanded[file.filePath] && file.hunkSnippets.slice(1).map((snippet, sIdx) => (
                        <pre key={`${file.filePath}-snippet-${sIdx}`} className="mono">{snippet}</pre>
                      ))}
                      {file.hunkPatches && file.hunkPatches.length > 0 && (
                        <div className="hunk-actions">
                          {file.hunkPatches.map((patch, pIdx) => (
                            <div key={`${file.filePath}-hunk-${pIdx}`} className="hunk-action">
                              <button
                                className="secondary"
                                onClick={() => vscode.postMessage({ type: 'previewDiff', filePath: file.filePath, patch: file.patch, hunkPatch: patch })}
                              >
                                Preview Hunk {pIdx + 1}
                              </button>
                              <button
                                onClick={() => vscode.postMessage({ type: 'applyDiff', diff: file.patch, hunkPatch: patch })}
                              >
                                Apply Hunk {pIdx + 1}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
              <div className="actions">
                <button onClick={() => vscode.postMessage({ type: 'applyDiff', diff: state.diff, files: selectedDiffFiles.map(f => f.filePath) })}>Apply Selected ({selectedDiffFiles.length})</button>
                <button className="secondary danger" onClick={() => {
                  setState((prev) => ({ ...prev, diffFiles: prev.diffFiles.map(f => ({ ...f, selected: false })) }));
                }}>Reject All</button>
              </div>
            </div>
          ) : (
            <EmptyState
              icon="$(folder)"
              title="No fix files"
              desc="Run a fix to review and apply file changes here."
              actions={[
                { label: 'Analyze File', onClick: () => vscode.postMessage({ type: 'action:analyzeFile' }), primary: true },
                { label: 'Fix File', onClick: () => vscode.postMessage({ type: 'action:fixFile' }) },
              ]}
            />
          )}
            </>
          )}
        </div>
      </section>
      </>
      )}
        </main>
      </div>

      {showChangelog && (
        <div
          className="modal-overlay"
          onClick={() => setShowChangelog(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="changelog-heading"
        >
          <div className="modal-content" onClick={(e) => e.stopPropagation()} onKeyDown={trapModalTab}>
            <div className="modal-header">
              <h3 id="changelog-heading">Changelog</h3>
              <button className="modal-close" onClick={() => setShowChangelog(false)} aria-label="Close changelog">×</button>
            </div>
            <div className="modal-body">
              <div className="changelog-entry">
                <div className="changelog-version">v0.1.0 <span className="changelog-date">2026-05-20</span></div>
                <ul className="changelog-list">
                  <li><strong>Empty State CTAs:</strong> Added actionable buttons to empty states</li>
                  <li><strong>Theme Toggle:</strong> Added auto/dark/light theme toggle</li>
                  <li><strong>Retry Logic:</strong> Exponential backoff retry for AI provider requests</li>
                  <li><strong>Offline Mode:</strong> Detection after 5 consecutive failures</li>
                  <li><strong>Timeout Handling:</strong> 2-minute timeout with user cancellation</li>
                  <li><strong>Incident Badge:</strong> Status bar item for pending incidents</li>
                  <li><strong>Settings UI:</strong> Proper grouping with markdown descriptions</li>
                  <li><strong>Rollback System:</strong> Persistent rollback history for applied patches</li>
                  <li><strong>Diff Preview:</strong> Multi-file inline diff preview support</li>
                  <li><strong>Quick Workflow:</strong> Categorized command palette interface</li>
                  <li><strong>Export Reports:</strong> Markdown and CSV incident export</li>
                  <li><strong>WCAG 2.2 AA:</strong> Compliant color tokens and screen reader support</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}
      {confirmDialog && (
        <ConfirmDialog
          message={confirmDialog.message}
          onConfirm={confirmDialog.onConfirm}
          onCancel={confirmDialog.onCancel}
        />
      )}
    </div>
  );
}

function renderHint(help: string, label = '?') {
  return <Hint help={help} label={label} />;
}

/** Keep Tab/Shift+Tab cycling inside an open modal instead of escaping it. */
function trapModalTab(event: React.KeyboardEvent<HTMLElement>) {
  if (event.key !== 'Tab') return;
  const root = event.currentTarget as HTMLElement;
  const focusables = Array.from(
    root.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'),
  ).filter((el) => !el.hasAttribute('disabled'));
  if (!focusables.length) return;
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  if (event.shiftKey && (document.activeElement === first || document.activeElement === root)) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function Hint({ help, label = '?' }: { help: string; label?: string }) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const cardRef = useRef<HTMLSpanElement | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const tooltipId = useId();
  const [open, setOpen] = useState(false);
  const [positioned, setPositioned] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number; side: 'right' | 'left' | 'top' | 'bottom' }>({
    top: 0,
    left: 0,
    side: 'right',
  });

  useLayoutEffect(() => {
    if (!open) {
      setPositioned(false);
      return undefined;
    }

    const updatePosition = () => {
      const trigger = triggerRef.current;
      const card = cardRef.current;
      if (!trigger || !card) return;

      const margin = 12;
      const gap = 8;
      const triggerRect = trigger.getBoundingClientRect();
      const cardRect = card.getBoundingClientRect();
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const rightSpace = viewportWidth - triggerRect.right - gap - margin;
      const leftSpace = triggerRect.left - gap - margin;
      const topSpace = triggerRect.top - gap - margin;
      const bottomSpace = viewportHeight - triggerRect.bottom - gap - margin;
      const centeredLeft = triggerRect.left + (triggerRect.width / 2) - (cardRect.width / 2);
      const centeredTop = triggerRect.top + (triggerRect.height / 2) - (cardRect.height / 2);
      const candidates = [
        { side: 'right' as const, left: triggerRect.right + gap, top: centeredTop, fits: rightSpace >= cardRect.width },
        { side: 'left' as const, left: triggerRect.left - gap - cardRect.width, top: centeredTop, fits: leftSpace >= cardRect.width },
        { side: 'bottom' as const, left: centeredLeft, top: triggerRect.bottom + gap, fits: bottomSpace >= cardRect.height },
        { side: 'top' as const, left: centeredLeft, top: triggerRect.top - gap - cardRect.height, fits: topSpace >= cardRect.height },
      ].map((candidate) => ({
        ...candidate,
        left: clamp(candidate.left, margin, viewportWidth - cardRect.width - margin),
        top: clamp(candidate.top, margin, viewportHeight - cardRect.height - margin),
      }));
      const fittingCandidates = candidates.filter((candidate) => candidate.fits);
      const choices = fittingCandidates.length ? fittingCandidates : candidates;
      const interactiveRects = Array.from(document.querySelectorAll<HTMLElement>(
        'button, input, select, textarea, a[href], [role="button"], [role="tab"]',
      ))
        .filter((element) => element !== trigger && !element.hasAttribute('disabled'))
        .map((element) => {
          const rect = element.getBoundingClientRect();
          const style = window.getComputedStyle(element);
          return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0
            ? rect
            : null;
        })
        .filter((rect): rect is DOMRect => rect !== null);
      const next = choices
        .map((candidate) => {
          const collisionArea = interactiveRects.reduce((area, rect) => {
            const overlapWidth = Math.max(0, Math.min(candidate.left + cardRect.width, rect.right) - Math.max(candidate.left, rect.left));
            const overlapHeight = Math.max(0, Math.min(candidate.top + cardRect.height, rect.bottom) - Math.max(candidate.top, rect.top));
            return area + overlapWidth * overlapHeight;
          }, 0);
          return { ...candidate, collisionArea };
        })
        .sort((a, b) => a.collisionArea - b.collisionArea)[0];

      setPosition((current) => (
        current.side === next.side
          && Math.abs(current.left - next.left) < 1
          && Math.abs(current.top - next.top) < 1
          ? current
          : next
      ));
      setPositioned(true);
    };

    updatePosition();
    const onReposition = () => updatePosition();
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onReposition);
    if (observer && triggerRef.current && cardRef.current) {
      observer.observe(triggerRef.current);
      observer.observe(cardRef.current);
    }
    return () => {
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
      observer?.disconnect();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !triggerRef.current?.contains(target) && !cardRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleClose = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      const trigger = triggerRef.current;
      const card = cardRef.current;
      if (document.activeElement !== trigger && !trigger?.matches(':hover') && !card?.matches(':hover')) {
        setOpen(false);
      }
    }, 140);
  };

  const handleTriggerClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (window.matchMedia('(hover: none)').matches) {
      setOpen(true);
    }
  };

  return (
    <span
      className="hint-wrap"
      onMouseEnter={() => { clearCloseTimer(); setOpen(true); }}
      onMouseLeave={scheduleClose}
    >
      <button
        type="button"
        ref={triggerRef}
        className="hint"
        aria-label={`Help: ${help}`}
        aria-expanded={open}
        aria-controls={open ? tooltipId : undefined}
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={() => { clearCloseTimer(); setOpen(true); }}
        onFocus={() => { clearCloseTimer(); setOpen(true); }}
        onBlur={scheduleClose}
        onClick={handleTriggerClick}
      >
        {label}
      </button>
      {open && createPortal(
        <span
          ref={cardRef}
          id={tooltipId}
          className="hint-card open"
          data-side={position.side}
          style={{ top: `${position.top}px`, left: `${position.left}px`, visibility: positioned ? 'visible' : 'hidden' }}
          role="tooltip"
          onMouseEnter={clearCloseTimer}
          onMouseLeave={scheduleClose}
        >
          {help}
        </span>,
        document.body,
      )}
    </span>
  );
}

function renderInput(key: string, label: string, settings: Record<string, any> | null, update: (key: string, value: any) => void, type = 'text', help?: string) {
  const value = settings ? getSettingValue(settings, key) ?? '' : '';
  const isPassword = type === 'password' || key.toLowerCase().includes('key') || key.toLowerCase().includes('secret') || key.toLowerCase().includes('token');
  const controlId = `errpilot-setting-${key.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  return (
    <SearchableSetting label={label} help={help}>
      <div className="setting-label">
        <label className="setting-control-label" htmlFor={controlId}>{label}</label>
        {help && renderHint(help)}
      </div>
      <input
        id={controlId}
        type={type}
        value={value}
        placeholder={key === 'apiKey' && settings?.apiKeySet ? 'Stored securely in SecretStorage' : undefined}
        onChange={(event) => update(key, type === 'number' ? Number(event.target.value) : event.target.value)}
        autoComplete={isPassword ? 'new-password' : 'off'}
        autoCorrect="off"
        spellCheck={false}
      />
    </SearchableSetting>
  );
}

function getSettingValue(settings: Record<string, any>, key: string) {
  if (!key.includes('.')) return settings[key];
  return key.split('.').reduce((acc: any, part) => (acc ? acc[part] : undefined), settings);
}

function applySettingUpdate(settings: Record<string, any>, key: string, value: any) {
  if (!key.includes('.')) return { ...settings, [key]: value };
  const parts = key.split('.');
  const next = { ...settings };
  let cursor: any = next;
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i];
    cursor[part] = { ...(cursor[part] || {}) };
    cursor = cursor[part];
  }
  cursor[parts[parts.length - 1]] = value;
  return next;
}

function renderToggle(
  key: string,
  label: string,
  settings: Record<string, any> | null,
  update: (key: string, value: any) => void,
  help?: string,
  link?: { label: string; url: string }
) {
  const value = settings ? Boolean(settings[key]) : false;
  const controlId = `errpilot-setting-${key.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  return (
    <SearchableSetting label={label} help={help}>
      <span className="setting-label">
        <span className="setting-title">
          <label className="setting-control-label" htmlFor={controlId}>{label}</label>
          {help && renderHint(help)}
        </span>
        {link && (
          <button className="link-chip" onClick={() => vscode.postMessage({ type: 'link:open', url: link.url })}>
            <span className="chip-icon">↗</span>
            {link.label}
          </button>
        )}
      </span>
      <input
        id={controlId}
        type="checkbox"
        checked={value}
        onChange={(event) => update(key, event.target.checked)}
      />
    </SearchableSetting>
  );
}

function renderSlider(
  key: string,
  label: string,
  settings: Record<string, any> | null,
  update: (key: string, value: any) => void,
  min: number,
  max: number,
  step: number,
  disabled = false,
  help?: string
) {
  const value = settings ? Number(settings[key] ?? min) : min;
  const controlId = `errpilot-setting-${key.replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  return (
    <SearchableSetting label={label} help={help}>
      <div className="setting-label">
        <label className="setting-control-label" htmlFor={controlId}>
          {label}{disabled ? '' : ` (${value}ms)`}
        </label>
        {help && renderHint(help)}
      </div>
      <input
        id={controlId}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => update(key, Number(event.target.value))}
      />
    </SearchableSetting>
  );
}

function renderSparkline(values: number[]) {
  if (!values || values.length === 0) return '—';
  const recent = values.slice(-12);
  const min = Math.min(...recent);
  const max = Math.max(...recent);
  const range = max - min || 1;
  const blocks = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];
  return recent
    .map((value) => {
      const idx = Math.min(blocks.length - 1, Math.floor(((value - min) / range) * (blocks.length - 1)));
      return blocks[idx];
    })
    .join('');
}

type WorkActivity = {
  phase: 'analyzing' | 'auditing' | 'checking' | 'evaluating' | 'generating' | 'applying' | 'healing' | 'loading' | 'preparing' | 'running' | 'streaming' | 'summarizing' | 'retrying';
  label: string;
};

function getWorkActivity(status: string): WorkActivity | null {
  const text = String(status || '').trim().replace(/[.…]+$/u, '').trim();
  const lower = text.toLowerCase();
  if (!lower) return null;

  if (/^(?:re-)?analy[sz]ing\b/.test(lower)) return { phase: 'analyzing', label: 'Analyzing' };
  if (/^running security audit\b/.test(lower)) return { phase: 'auditing', label: 'Security audit' };
  if (/^running providers doctor\b/.test(lower)) return { phase: 'checking', label: 'Checking providers' };
  if (/^running eval bench\b/.test(lower)) return { phase: 'evaluating', label: 'Running benchmark' };
  if (/^generating\b/.test(lower)) {
    const label = lower.includes('preview')
      ? 'Building preview'
      : lower.includes('project fix')
        ? 'Building project fix'
        : lower.includes('fix')
          ? 'Generating fix'
          : 'Generating';
    return { phase: 'generating', label };
  }
  if (/^applying\b/.test(lower)) return { phase: 'applying', label: 'Applying fix' };
  if (/^(?:self-heal attempt|healing|fixing)\b/.test(lower)) return { phase: 'healing', label: 'Self-healing' };
  if (/^(?:checking|probing|reconnecting)\b/.test(lower)) return { phase: 'checking', label: 'Checking provider' };
  if (/^loading\b/.test(lower)) return { phase: 'loading', label: 'Loading' };
  if (/^(?:collecting|preparing)\b/.test(lower)) return { phase: 'preparing', label: 'Collecting context' };
  if (/^summarizing\b/.test(lower)) return { phase: 'summarizing', label: 'Summarizing' };
  if (/^ingesting\b/.test(lower)) return { phase: 'analyzing', label: 'Processing events' };
  if (/^(?:tailing|streaming|pilot tail live|live fix)\b/.test(lower)) return { phase: 'streaming', label: lower.startsWith('live fix') ? 'Live Fix' : 'Live runtime' };
  if (/^retrying\b/.test(lower)) return { phase: 'retrying', label: 'Retrying' };
  if (/^refresh(?:ing)?\b/.test(lower)) return { phase: 'running', label: 'Refreshing' };
  if (/^(?:running|starting)\b/.test(lower)) return { phase: 'running', label: lower.includes('quickstart') ? 'Preparing workspace' : 'Running' };
  return null;
}

function filterTerminal(text: string, errorsOnly: boolean) {
  if (!errorsOnly) return text;
  const pattern = /(Exception|Error|Traceback|TypeError|ReferenceError|panic:|Segmentation fault|NullPointerException|UnhandledPromiseRejection|FATAL|ERROR:|WARN|Warning)/i;
  return text
    .split('\n')
    .filter((line) => pattern.test(line))
    .join('\n');
}

function renderSignatures(items: Array<{ signature: string; count: number; lastSeen: string; label: string; language?: string; filePath?: string; sample?: string }>, groupBy: 'none' | 'language' | 'file', vscodeApi: any) {
  if (!items || items.length === 0) {
    return <EmptyState icon="$(edit)" title="No signatures yet" desc="Error signatures are collected as you run analyses." />;
  }
  if (groupBy === 'none') {
    return (
      <div className="sig-list">
        {items.map((item, idx) => (
          <div className="sig-item" key={`${item.signature}-${idx}`}>
            <div className="sig-main">{item.signature}</div>
            <div className="sig-meta">{item.label} · x{item.count} · {item.lastSeen}</div>
            <div className="sig-meta">{renderCacheStatus(item.cacheAgeMs)}</div>
            <div className="sig-actions">
              <button className="secondary" onClick={() => vscodeApi.postMessage({ type: 'signature:analyze', signature: item.signature })}>Re‑analyze</button>
              <button onClick={() => vscodeApi.postMessage({ type: 'signature:fix', signature: item.signature })}>Fix</button>
              <button className="secondary" onClick={() => vscodeApi.postMessage({ type: 'signature:preview', signature: item.signature })}>Preview Diff</button>
              <button className="secondary" onClick={() => vscodeApi.postMessage({ type: 'signature:applyPreview', signature: item.signature })}>Apply (Preview)</button>
              {item.filePath && (
                <button className="secondary" onClick={() => vscodeApi.postMessage({ type: 'signature:openFile', filePath: item.filePath, line: item.line })}>Open File</button>
              )}
              <button onClick={() => vscodeApi.postMessage({ type: 'signature:apply', signature: item.signature })}>Apply Fix</button>
              <button className="secondary" onClick={() => vscodeApi.postMessage({ type: 'signature:clearCache', signature: item.signature })}>Clear Cache</button>
            </div>
          </div>
        ))}
      </div>
    );
  }

  const groups: Record<string, typeof items> = {};
  for (const item of items) {
    const key = groupBy === 'language' ? (item.language || 'unknown') : (item.filePath || 'unknown');
    if (!groups[key]) groups[key] = [];
    groups[key].push(item);
  }
  return (
    <div className="sig-list">
      {Object.entries(groups).map(([key, group]) => (
        <div className="sig-group" key={key}>
          <div className="sig-group-title">{key}</div>
          {group.map((item, idx) => (
            <div className="sig-item" key={`${item.signature}-${idx}`}>
              <div className="sig-main">{item.signature}</div>
              <div className="sig-meta">{item.label} · x{item.count} · {item.lastSeen}</div>
              <div className="sig-meta">{renderCacheStatus(item.cacheAgeMs)}</div>
              <div className="sig-actions">
                <button className="secondary" onClick={() => vscodeApi.postMessage({ type: 'signature:analyze', signature: item.signature })}>Re‑analyze</button>
                <button onClick={() => vscodeApi.postMessage({ type: 'signature:fix', signature: item.signature })}>Fix</button>
                <button className="secondary" onClick={() => vscodeApi.postMessage({ type: 'signature:preview', signature: item.signature })}>Preview Diff</button>
                <button className="secondary" onClick={() => vscodeApi.postMessage({ type: 'signature:applyPreview', signature: item.signature })}>Apply (Preview)</button>
                {item.filePath && (
                  <button className="secondary" onClick={() => vscodeApi.postMessage({ type: 'signature:openFile', filePath: item.filePath, line: item.line })}>Open File</button>
                )}
                <button onClick={() => vscodeApi.postMessage({ type: 'signature:apply', signature: item.signature })}>Apply Fix</button>
                <button className="secondary" onClick={() => vscodeApi.postMessage({ type: 'signature:clearCache', signature: item.signature })}>Clear Cache</button>
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function renderSignatureChart(items: Array<{ signature: string; count: number; lastSeenAt?: number }>, window: 'last10' | 'lastHour') {
  if (!items || items.length === 0) {
    return <EmptyState icon="$(graph)" title="No signatures yet" desc="Signature trends will appear after collecting error data." />;
  }
  const filtered = window === 'lastHour'
    ? items.filter((item) => item.lastSeenAt && Date.now() - item.lastSeenAt < 60 * 60 * 1000)
    : items.slice(0, 10);
  if (filtered.length === 0) {
    return <EmptyState icon="$(graph)" title="No signatures in window" desc="Try a different time window or run more analyses." />;
  }
  const top = [...filtered].sort((a, b) => b.count - a.count).slice(0, 6);
  const max = top[0]?.count || 1;
  return (
    <div className="sig-chart">
      {top.map((item, idx) => (
        <div className="sig-chart-row" key={`${item.signature}-${idx}`}>
          <span className="sig-chart-label">{item.signature}</span>
          <div className="sig-chart-bar">
            <div className="sig-chart-fill" style={{ width: `${(item.count / max) * 100}%` }} />
          </div>
          <span className="sig-chart-count">x{item.count}</span>
        </div>
      ))}
    </div>
  );
}

function renderCacheStatus(cacheAgeMs?: number) {
  if (cacheAgeMs === undefined) return 'Cache: none';
  const minutes = Math.round(cacheAgeMs / 60000);
  const freshness = cacheAgeMs < 10 * 60 * 1000 ? 'fresh' : 'stale';
  return `Cache: ${freshness} · ${minutes}m`;
}

function renderNewDot(
  recent: Record<string, number>,
  key: string,
  fadeMs: number,
  pulseEnabled: boolean,
  severity: 'error' | 'warning' | 'info',
  colors: { error?: string; warning?: string; info?: string }
) {
  const last = recent[key];
  if (!last) return null;
  const age = Date.now() - last;
  const duration = Math.max(1000, fadeMs || 4000);
  if (age > duration) return null;
  const fade = Math.max(0, 1 - age / duration);
  const className = `new-dot ${pulseEnabled ? 'pulse' : ''} ${severity ? `dot-${severity}` : ''}`;
  const override = colors?.[severity] || '';
  const style: React.CSSProperties = { opacity: fade };
  if (override) {
    style.background = override;
    style.boxShadow = `0 0 6px ${override}`;
  }
  return <span className={className} style={style} />;
}

function collectTags(items: Array<{ tags?: string[] }>) {
  const set = new Set<string>();
  for (const item of items) {
    (item.tags || []).forEach((tag) => set.add(tag));
  }
  return Array.from(set).sort();
}

type RecentRunTone = 'ok' | 'error' | 'pending' | 'warning' | 'neutral';

function classifyRecentRunTone(line: string): RecentRunTone {
  const text = line.toLowerCase();
  if (/(fail|error|rollback)/.test(text)) return 'error';
  if (/(warn|skip|partial)/.test(text)) return 'warning';
  if (/(running|starting|analyzing|generating|probing|summarizing|tail|watch|attach|apply)/.test(text)) return 'pending';
  if (/(done|success|ok|passed|applied|connected)/.test(text)) return 'ok';
  return 'neutral';
}

function renderRecentRuns(text: string) {
  const lines = String(text || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (!lines.length) {
    return <EmptyState icon="$(clock)" title="No runs yet" desc="Your recent analysis and fix runs will appear here." />;
  }
  return (
    <ul className="recent-list">
      {lines.map((line, idx) => {
        const tone = classifyRecentRunTone(line);
        return (
          <li key={`${line}-${idx}`} className="recent-item">
            <span className={`recent-dot${tone === 'neutral' ? '' : ` recent-dot-${tone}`}`} />
            <span className="recent-text">{line}</span>
          </li>
        );
      })}
    </ul>
  );
}

function filterPrompts(
  items: Array<{ name: string; title?: string; tags?: string[]; summary?: string }>,
  search: string,
  tag: string
) {
  const needle = search.trim().toLowerCase();
  return items.filter((item) => {
    const matchesSearch = !needle
      || item.name.toLowerCase().includes(needle)
      || (item.title || '').toLowerCase().includes(needle)
      || (item.summary || '').toLowerCase().includes(needle);
    const matchesTag = !tag || (item.tags || []).includes(tag);
    return matchesSearch && matchesTag;
  });
}

function EmptyState({ icon, title, desc, actions }: { icon: string; title: string; desc?: string; actions?: Array<{ label: string; onClick: () => void; primary?: boolean }> }) {
  const isCodicon = icon.startsWith('$(') && icon.endsWith(')');
  const iconClass = isCodicon ? `codicon ${icon.slice(2, -1)}` : '';
  return (
    <div className="empty-state" role="status">
      <div className="empty-state-icon" aria-hidden="true">
        {isCodicon ? <span className={iconClass} /> : icon}
      </div>
      <div className="empty-state-title">{title}</div>
      {desc && <div className="empty-state-desc">{desc}</div>}
      {actions && actions.length > 0 && (
        <div className="empty-state-actions">
          {actions.map((action, idx) => (
            <button key={idx} className={action.primary ? '' : 'secondary'} onClick={action.onClick}>
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CollapsibleSection({ title, section, isExpanded, onToggle, children, defaultExpanded = false, badge }: { title: string; section: string; isExpanded: boolean; onToggle: () => void; children: React.ReactNode; defaultExpanded?: boolean; badge?: string }) {
  return (
    <div className={`collapsible-section ${isExpanded ? 'expanded' : ''}`}>
      <button className="collapsible-header" onClick={onToggle} aria-expanded={isExpanded} aria-controls={`collapsible-${section}`}>
        <span className="collapsible-title">{title}</span>
        {badge && <span className="collapsible-badge">{badge}</span>}
        <span className={`codicon codicon-chevron-${isExpanded ? 'down' : 'right'} collapsible-icon`} />
      </button>
      <div id={`collapsible-${section}`} className="collapsible-content" hidden={!isExpanded}>
        {children}
      </div>
    </div>
  );
}

class ErrorBoundary extends React.Component<{ children: React.ReactNode; fallback?: React.ReactNode }, { hasError: boolean; error: Error | null }> {
  constructor(props: { children: React.ReactNode; fallback?: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }
  render() {
    if (this.state.hasError) {
      return this.props.fallback || (
        <div className="empty-state" role="alert">
          <div className="empty-state-icon" aria-hidden="true"><span className="codicon error" /></div>
          <div className="empty-state-title">Something went wrong</div>
          <div className="empty-state-desc">{this.state.error?.message || 'An unexpected error occurred.'}</div>
          <button className="secondary" onClick={() => this.setState({ hasError: false, error: null })}>Try Again</button>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * Instrument readout for raw analysis text.
 * Renders section headers, numbered lines, and diff +/- coloring as React
 * elements (no innerHTML — fully escaped), keeping the pre semantics.
 */
function ResultView({ text, textRef, gutter = true, mode = 'text' }: { text: string; textRef?: React.Ref<HTMLPreElement>; gutter?: boolean; mode?: 'text' | 'diff' }) {
  const lines = String(text || '').split('\n');
  return (
    <pre className={`mono result-view mode-${mode}`} ref={textRef} tabIndex={-1}>
      {lines.map((line, i) => {
        const trimmed = line.trim();
        const isHeader = trimmed.length > 0 && trimmed.length <= 90
          && (/^#{1,3}\s/.test(trimmed)
            || /^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}\u{2705}\u{2714}\u{2716}\u{2728}\u{26A0}\u{26D4}\u{2B50}]/u.test(trimmed)
            || /^[A-Z][A-Z0-9 /&()\-,.']{3,64}:\s*$/.test(trimmed));
        const isRule = /^[-─━=]{8,}$/.test(trimmed);
        const isDiffFile = /^(diff --git|---|\+\+\+)\s/.test(trimmed);
        const isDiffHunk = /^@@\s/.test(trimmed);
        const isAdd = mode === 'diff' && /^\+[^+]/.test(trimmed);
        const isDel = mode === 'diff' && /^-[^-]/.test(trimmed);
        const cls = ['rv-line']
          .concat(isHeader ? ['rv-header'] : [])
          .concat(isRule ? ['rv-rule'] : [])
          .concat(isDiffFile ? ['rv-diff-file'] : [])
          .concat(isDiffHunk ? ['rv-diff-hunk'] : [])
          .concat(isAdd ? ['rv-add'] : [])
          .concat(isDel ? ['rv-del'] : [])
          .join(' ');
        return (
          <span key={i} className={cls}>
            {gutter && <span className="rv-gutter">{String(i + 1).padStart(3, '0')}</span>}
            <span className="rv-content">{line || ' '}</span>
          </span>
        );
      })}
    </pre>
  );
}

function CopyButton({ text, label = 'Copy' }: { text: string; label?: string }) {  const [copied, setCopied] = useState(false);
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      vscode.postMessage({ type: 'clipboard:fallback', text });
    }
  };
  return (
    <button className="secondary small" onClick={handleCopy} aria-label={copied ? 'Copied' : label}>
      {copied ? '✓ Copied' : label}
    </button>
  );
}

function ConfirmDialog({ message, onConfirm, onCancel }: { message: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="confirm-overlay" role="dialog" aria-modal="true" aria-label="Confirmation">
      <div className="confirm-dialog" onKeyDown={trapModalTab}>
        <div className="confirm-message">{message}</div>
        <div className="confirm-actions">
          <button className="danger" onClick={onConfirm}>Confirm</button>
          <button className="secondary" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}

function useConfirm() {
  const confirm = (message: string): Promise<boolean> => {
    return new Promise((resolve) => {
      setConfirmDialog({
        message,
        onConfirm: () => { setConfirmDialog(null); resolve(true); },
        onCancel: () => { setConfirmDialog(null); resolve(false); },
      });
    });
  };
  return { confirm, dialog: confirmDialog };
}

function renderBootError(error: unknown) {
  const rootElement = document.getElementById('root');
  if (!rootElement) return;
  const message = error instanceof Error ? error.message : String(error || 'Unknown webview boot error.');
  rootElement.innerHTML = `
    <div class="empty-state boot-error" role="alert">
      <div class="empty-state-title">ErrPilot failed to start</div>
      <div class="empty-state-desc">${message.replace(/[<>&"]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[char] || char))}</div>
    </div>
  `;
}

try {
  const rootElement = document.getElementById('root');
  if (!rootElement) {
    throw new Error('ErrPilot webview root element was not found.');
  }
  const root = createRoot(rootElement);
  root.render(<ErrorBoundary><App /></ErrorBoundary>);
} catch (error) {
  renderBootError(error);
}
