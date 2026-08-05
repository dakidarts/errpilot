import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';
import * as os from 'os';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { analyzeErrorDetailed, analyzeFixDetailed } from '@errpilot/cli-node/engine';
import { resolveProviderConfig, getConfig } from '@errpilot/cli-node/config';
import { getProviderMetrics, getObservabilityMetrics } from '@errpilot/cli-node/metrics';
import { getSummaryObservability, clearSummaryHistory } from '@errpilot/cli-node/summary';
import { getConfidenceObservability, clearConfidenceHistory } from '@errpilot/cli-node/confidence-calibration';
import { getTriageObservability, clearTriageHistory } from '@errpilot/cli-node/triage';
import { getTelemetryObservability, clearTelemetryHistory } from '@errpilot/cli-node/telemetry';
import { queryProvider } from '@errpilot/cli-node/providers';
import { isOllamaAvailable } from '@errpilot/cli-node/providers/ollama';
import { isLmStudioAvailable, listLmStudioModels } from '@errpilot/cli-node/providers/lmstudio';
import { listProviderPresets } from '@errpilot/cli-node/providers/presets';
import { buildPwdContext } from '@errpilot/cli-node/fix';
import { detectLanguage } from '@errpilot/cli-node/detector';
import { getPluginObservability, clearPluginHistory } from '@errpilot/cli-node/plugins';
import { extractErrorBlocks, extractBatchFromInputs, getBatchObservability, clearBatchHistory } from '@errpilot/cli-node/batch';
import { clearCache, getCacheObservability, clearCacheHistory } from '@errpilot/cli-node/cache';
import { getContextObservability, clearContextHistory } from '@errpilot/cli-node/context';
import { getRedactObservability, clearRedactHistory } from '@errpilot/cli-node/redact';
import { detectCiRuntime, resolveCiAdapter, buildCiRuntimeStatusLine } from '@errpilot/cli-node/ci';
import { runPolicyChecks } from '@errpilot/cli-node/policy';
import { buildDiffIntelligence, formatDiffIntelligenceReport } from '@errpilot/cli-node/diff-intel';
import {
  loadIncidentInput,
  buildFailingTestFirstPrompt,
  recordIncidentEvent,
  getIncidentObservability,
  clearIncidentHistory,
} from '@errpilot/cli-node/incident';
import { runEvalBench, loadEvalReport, listEvalReports, parseVariantSpec } from '@errpilot/cli-node/eval-bench';
import { searchSimilarFixes, getTeamMemoryStats, detectMemorySources } from '@errpilot/cli-node/team-memory';
import { probeMcpServer, detectMcpSources } from '@errpilot/cli-node/mcp';
import { computeRuntimeSloSignal, computeIncidentImpactScore, buildMemoryRecommendations, computeRuntimeIntelSnapshot } from '@errpilot/cli-node/runtime-intel';
import { parseStructuredResponse } from '@errpilot/cli-node/formatter';
import {
  getTouchedDiffPaths,
  captureRollbackSnapshot,
  restoreRollbackSnapshot,
  getRollbackObservability,
  clearRollbackHistory,
} from '@errpilot/cli-node/rollback';
import {
  ingestRuntimeText,
  ingestRuntimeEvents,
  analyzeRuntimeText,
  enrichRuntimeEventsEmbeddings,
  getRuntimeEvents,
  getLastRuntimeEvent,
  getRuntimeClusterStats,
  getKnownFingerprintSet,
  buildRuntimeFingerprint,
  buildSemanticClusterKey,
} from '@errpilot/cli-node/pilot';
import { applyPatch as applyUnifiedPatch } from 'diff';
import { extractDiff, countDiffChangedLines, parsePatchBlocks, extractFirstHunkLine } from './diff-utils';
import { validatePatch, orderPatchesByDependency } from './patch-validation';
import { showInlineFixPreviewForDiff, clearInlineFixPreview } from './inline-fix-preview';
import { WebviewProviderDeps } from './modules/webview-providers';
import { createStatusBarItems, setStatusAll as setStatusAllFn, resetStatus, updateTrustStatus as updateTrustStatusFn, updateIncidentBadge, disposeStatusBar, updateSkillsStatus } from './modules/status-bar';
import { showWorkflowQuickPick } from './modules/command-quickpick';
import { exportIncidentReports, IncidentReport } from './modules/export-reports';
import { setLocale, getLocale, getAvailableLocales, t } from './modules/i18n';
import { initPerformanceMonitoring, setActivationTime, measureCommand, showMetricsPanel, clearMetrics, getMetricsSnapshot } from './modules/performance';
import { withAnalysisLock } from './modules/analysis-lock';
import { getWorkspaceFolders, isMultiRootWorkspace, getActiveWorkspaceFolder, showWorkspaceFolderPicker, showWorkspaceOverview, getRunCwdForFolder } from './modules/workspace';
import { showSettingsRecommendations, getRecommendationsSummary } from './modules/settings-recommendations';
import { startOnboarding, resetOnboarding, showOnboardingQuickPick } from './modules/onboarding';
import { runHealthCheck, showHealthCheck, getHealthSummary } from './modules/health-check';
import { registerQuickFixProvider } from './modules/quick-fix';
import { initNotificationCenter, showNotificationCenter, getNotificationSummary, addNotification, getUnreadCount, clearNotificationHistory } from './modules/notification-center';
import { insertSnippet, showSnippetLibrary } from './modules/snippet-library';
import { openPromptEditor, showPromptLibrary, applyPromptTemplate as applyPromptFromModule, listPromptTemplates } from './modules/prompt-editor';
import { checkForUpdates, showUpdateHistory, recordUpdate, configureUpdateSettings } from './modules/update-checker';
import { showShortcutReference, searchShortcuts } from './modules/shortcut-reference';
import { showWorkspaceTemplates, createCustomTemplate } from './modules/workspace-templates';
import { showTelemetryDashboard, resetAllMetrics, recordEvent, incrementMetric, collectMetrics } from './modules/telemetry-dashboard';
import { createComparisonFromSelection, createComparisonFromClipboard, showComparisonLibrary, compareWithFile } from './modules/code-comparison';
import { searchErrorPatterns, showErrorPatternLibrary, createCustomPattern, getPatternCount } from './modules/error-patterns';
import { startRecording, stopRecording, showSessionRecordings, isCurrentlyRecording, getRecordingStatus } from './modules/session-recording';
import { importSharedIncident, showSharedIncidents, createSharedIncident } from './modules/collaborative-sharing';
import { performRootCauseAnalysis, showAnalysisHistory, analyzeSelection as analyzeSelectionRCA } from './modules/root-cause-analysis';
import { showSkillsBrowser, createCustomSkill, getSkillsStatus, selectSkillsForContext, buildSkillsPrompt, detectSkillSources, inferSkillsEnvironment, scoreSelection, recommendSkillsForFile, toggleSkillDisabled, getDisabledSkills, showSkillHistory, clearSkillHistory, recordSkillUsage, startSkillFileWatcher, editSkill, validateSkill, exportSkills, importSkills, showSkillEffectiveness, clearSkillEffectiveness, recordSkillEffectiveness } from './modules/skills-manager';

export interface FixOutcome {
  id: string;
  timestamp: number;
  signature: string;
  provider: string;
  model: string;
  diffSize: number;
  filesChanged: number;
  safetyScore: number;
  confidenceScore: number;
  policyViolations: number;
  applied: boolean;
  accepted: boolean;
  rolledBack: boolean;
  validationPassed: boolean;
}

const FIX_OUTCOMES_KEY = 'errpilot.fixOutcomes';

export function getFixOutcomes(): FixOutcome[] {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  return cfg.get<FixOutcome[]>('fixOutcomes') || [];
}

export async function recordFixOutcome(outcome: FixOutcome): Promise<void> {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const history = cfg.get<FixOutcome[]>('fixOutcomes') || [];
  history.unshift(outcome);
  const maxEntries = 200;
  if (history.length > maxEntries) {
    history.length = maxEntries;
  }
  await cfg.update('fixOutcomes', history, vscode.ConfigurationTarget.Global);
}

export async function showFixHistory(): Promise<void> {
  const outcomes = getFixOutcomes();

  if (outcomes.length === 0) {
    void vscode.window.showInformationMessage('No fix history yet. Apply some fixes to start tracking.');
    return;
  }

  const stats = {
    total: outcomes.length,
    applied: outcomes.filter((o) => o.applied).length,
    accepted: outcomes.filter((o) => o.accepted).length,
    rolledBack: outcomes.filter((o) => o.rolledBack).length,
    validationPassed: outcomes.filter((o) => o.validationPassed).length,
    avgSafety: outcomes.reduce((sum, o) => sum + o.safetyScore, 0) / outcomes.length,
    avgConfidence: outcomes.reduce((sum, o) => sum + o.confidenceScore, 0) / outcomes.length,
  };

  const content = [
    `# Fix History & Audit Report`,
    '',
    `**Total Fixes:** ${stats.total}`,
    `**Applied:** ${stats.applied} (${Math.round((stats.applied / stats.total) * 100)}%)`,
    `**Accepted:** ${stats.accepted} (${Math.round((stats.accepted / stats.total) * 100)}%)`,
    `**Rolled Back:** ${stats.rolledBack} (${Math.round((stats.rolledBack / stats.total) * 100)}%)`,
    `**Validation Passed:** ${stats.validationPassed} (${Math.round((stats.validationPassed / stats.total) * 100)}%)`,
    `**Avg Safety Score:** ${Math.round(stats.avgSafety * 100)}%`,
    `**Avg Confidence:** ${Math.round(stats.avgConfidence * 100)}%`,
    '',
    '## Recent Fixes',
    '',
    ...outcomes.slice(0, 20).map((o, i) => {
      const time = new Date(o.timestamp).toLocaleString();
      return [
        `### Fix ${i + 1} - ${time}`,
        `- **Signature:** ${o.signature}`,
        `- **Provider:** ${o.provider} / ${o.model}`,
        `- **Files Changed:** ${o.filesChanged}`,
        `- **Diff Size:** ${o.diffSize} lines`,
        `- **Safety Score:** ${Math.round(o.safetyScore * 100)}%`,
        `- **Confidence:** ${Math.round(o.confidenceScore * 100)}%`,
        `- **Policy Violations:** ${o.policyViolations}`,
        `- **Applied:** ${o.applied ? 'Yes' : 'No'}`,
        `- **Accepted:** ${o.accepted ? 'Yes' : 'No'}`,
        `- **Rolled Back:** ${o.rolledBack ? 'Yes' : 'No'}`,
        `- **Validation:** ${o.validationPassed ? 'Passed' : 'Failed'}`,
        '',
      ];
    }).flat(),
  ].join('\n');

  const doc = await vscode.workspace.openTextDocument({
    content,
    language: 'markdown',
  });

  await vscode.window.showTextDocument(doc, { preview: true });
}

export async function clearFixHistory(): Promise<void> {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  await cfg.update('fixOutcomes', [], vscode.ConfigurationTarget.Global);
  void vscode.window.showInformationMessage('Fix history cleared.');
}

export async function showFixQualityMetrics(): Promise<void> {
  const outcomes = getFixOutcomes();

  if (outcomes.length === 0) {
    void vscode.window.showInformationMessage('No fix data yet. Apply some fixes to see quality metrics.');
    return;
  }

  const total = outcomes.length;
  const applied = outcomes.filter((o) => o.applied).length;
  const accepted = outcomes.filter((o) => o.accepted).length;
  const rolledBack = outcomes.filter((o) => o.rolledBack).length;
  const validationPassed = outcomes.filter((o) => o.validationPassed).length;

  const avgSafety = outcomes.reduce((sum, o) => sum + o.safetyScore, 0) / total;
  const avgConfidence = outcomes.reduce((sum, o) => sum + o.confidenceScore, 0) / total;
  const avgDiffSize = outcomes.reduce((sum, o) => sum + o.diffSize, 0) / total;
  const avgFilesChanged = outcomes.reduce((sum, o) => sum + o.filesChanged, 0) / total;
  const avgPolicyViolations = outcomes.reduce((sum, o) => sum + o.policyViolations, 0) / total;

  const providerStats: Record<string, { count: number; accepted: number; avgSafety: number; avgConfidence: number }> = {};
  for (const o of outcomes) {
    const key = `${o.provider}/${o.model}`;
    if (!providerStats[key]) {
      providerStats[key] = { count: 0, accepted: 0, avgSafety: 0, avgConfidence: 0 };
    }
    providerStats[key].count++;
    if (o.accepted) providerStats[key].accepted++;
    providerStats[key].avgSafety += o.safetyScore;
    providerStats[key].avgConfidence += o.confidenceScore;
  }

  const providerRows = Object.entries(providerStats)
    .sort((a, b) => b[1].count - a[1].count)
    .map(([key, stats]) => {
      const rate = stats.count > 0 ? Math.round((stats.accepted / stats.count) * 100) : 0;
      return `- **${key}**: ${stats.count} fixes, ${rate}% accepted, avg safety ${Math.round((stats.avgSafety / stats.count) * 100)}%, avg confidence ${Math.round((stats.avgConfidence / stats.count) * 100)}%`;
    });

  const recentTrend = outcomes.slice(0, 10);
  const recentAcceptance = recentTrend.filter((o) => o.accepted).length;
  const recentRate = recentTrend.length > 0 ? Math.round((recentAcceptance / recentTrend.length) * 100) : 0;

  const content = [
    `# Fix Quality Metrics Dashboard`,
    '',
    `**Total Fixes:** ${total}`,
    `**Applied:** ${applied} (${Math.round((applied / total) * 100)}%)`,
    `**Accepted:** ${accepted} (${Math.round((accepted / total) * 100)}%)`,
    `**Rolled Back:** ${rolledBack} (${Math.round((rolledBack / total) * 100)}%)`,
    `**Validation Passed:** ${validationPassed} (${Math.round((validationPassed / total) * 100)}%)`,
    '',
    '## Averages',
    '',
    `- **Safety Score:** ${Math.round(avgSafety * 100)}%`,
    `- **Confidence:** ${Math.round(avgConfidence * 100)}%`,
    `- **Diff Size:** ${Math.round(avgDiffSize)} lines`,
    `- **Files Changed:** ${avgFilesChanged.toFixed(1)}`,
    `- **Policy Violations:** ${avgPolicyViolations.toFixed(2)}`,
    '',
    '## Recent Trend (Last 10)',
    '',
    `- **Acceptance Rate:** ${recentRate}%`,
    '',
    '## Provider Performance',
    '',
    ...providerRows,
    '',
    '## Health Indicators',
    '',
    `- ${rolledBack === 0 ? '✅' : '⚠️'} Rollback rate: ${Math.round((rolledBack / total) * 100)}%`,
    `- ${avgSafety > 0.6 ? '✅' : '⚠️'} Avg safety score: ${Math.round(avgSafety * 100)}%`,
    `- ${avgConfidence > 0.6 ? '✅' : '⚠️'} Avg confidence: ${Math.round(avgConfidence * 100)}%`,
    `- ${avgPolicyViolations < 0.5 ? '✅' : '⚠️'} Avg policy violations: ${avgPolicyViolations.toFixed(2)}`,
  ].join('\n');

  const doc = await vscode.workspace.openTextDocument({
    content,
    language: 'markdown',
  });

  await vscode.window.showTextDocument(doc, { preview: true });
}

let statusItem: vscode.StatusBarItem | undefined;
let trustStatusItem: vscode.StatusBarItem | undefined;
const recentRuns: string[] = [];
const recentRunDetails: Array<{ signature: string; count: number; lastSeen: string; label: string; language?: string; filePath?: string; sample?: string; lastSeenAt: number; line?: number }> = [];
let lastDiff: { text: string; baseDir?: string } | null = null;
const syntaxDiagnostics = vscode.languages.createDiagnosticCollection('errpilot.syntax');
const policyDiagnostics = vscode.languages.createDiagnosticCollection('errpilot.policy');
let sidebarProvider: ErrPilotSidebarProvider | null = null;
let settingsProvider: ErrPilotSettingsProvider | null = null;
let providersProvider: ErrPilotProvidersProvider | null = null;
let lastProviderMetricsHash = '';
let diagnosticsProvider: ErrPilotDiagnosticsProvider | null = null;
let runtimeProvider: ErrPilotRuntimeProvider | null = null;
let promptsProvider: ErrPilotPromptsProvider | null = null;
let extensionContext: vscode.ExtensionContext | null = null;
let outputChannel: vscode.OutputChannel | null = null;
let lastAutoDetectSnapshot: { ts: number; items: Array<{ id: string; ok: boolean; host: string }> } | null = null;
let liveFixWatcher: fs.FSWatcher | null = null;
let liveFixPath: string | null = null;
let liveFixAutoApply = false;
let liveFixMaxLines = 6;
let liveFixLastHash = '';
let liveFixDebounce: NodeJS.Timeout | null = null;
let livePilotWatcher: fs.FSWatcher | null = null;
let livePilotPath: string | null = null;
let livePilotDebounce: NodeJS.Timeout | null = null;
let livePilotCursor = 0;
let liveAttachProcess: ReturnType<typeof spawn> | null = null;
let liveAttachBuffer = '';
let liveAttachTargetPid: number | null = null;
let pendingApplyDiff: { diff: string; files?: string[]; hunkPatch?: string } | null = null;
let lastApplyStatusText = '';
let applyStatusTimer: NodeJS.Timeout | null = null;
let workStatusTimer: NodeJS.Timeout | null = null;
let lastWorkStatusText = '';
let currentWorkStatus = '';
let currentWorkMode: 'analyze' | 'fix' | 'batch' | 'doctor' | 'quickstart' | 'generic' = 'generic';
let activeOperationToken: vscode.CancellationTokenSource | null = null;
const DEFAULT_ANALYSIS_TIMEOUT_MS = 120000; // 2 minutes

const syntaxScanVersions = new Map<string, number>();
const syntaxScanTimers = new Map<string, NodeJS.Timeout>();
let globalScanDebounce: NodeJS.Timeout | null = null;
const GLOBAL_SCAN_COOLDOWN_MS = 150;

type RollbackEntry = {
  id: string;
  timestamp: number;
  label: string;
  snapshots: Map<string, string>;
  files: string[];
  baseDir: string;
};
const ROLLBACK_HISTORY_KEY = 'errpilot.rollbackHistory';
let rollbackHistory: RollbackEntry[] = [];
let rollbackHistoryMax = 20;
const terminalBuffers = new Map<string, string>();
let lastTerminalSummary = 'No terminal summary yet.';
let terminalAutoTimer: NodeJS.Timeout | null = null;
let lastAutoSummaryAt = 0;
const terminalErrorPattern = /(Exception|Error|Traceback|TypeError|ReferenceError|panic:|Segmentation fault|NullPointerException|IndexError|KeyError|ValueError|UnhandledPromiseRejection|EADDRINUSE|ECONNREFUSED)/i;
const syntaxIgnoreLanguageIds = new Set([
  'markdown',
  'mdx',
]);
const syntaxLogLikeLanguageIds = new Set([
  'log',
  'plaintext',
  'shellscript',
  'powershell',
  'dockerfile',
]);
const syntaxLogLikeExtensions = new Set([
  '.log',
  '.out',
  '.err',
  '.trace',
  '.stacktrace',
  '.stderr',
  '.stdout',
  '.journal',
]);
const syntaxSourceLikeExtensions = new Set([
  '.py',
  '.ts',
  '.mts',
  '.cts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.jsx',
  '.java',
  '.kt',
  '.kts',
  '.go',
  '.rs',
  '.php',
  '.rb',
  '.cs',
  '.dart',
  '.swift',
  '.cpp',
  '.cc',
  '.cxx',
  '.c',
  '.h',
  '.hpp',
  '.hh',
  '.hxx',
  '.json',
  '.yml',
  '.yaml',
]);
const syntaxDetectorHintPattern = /\b(syntax|parse|parsing|unexpected|unterminated|invalid syntax|invalid token|expected|missing|indentation|eof|end of file|token)\b/i;
let liveTerminalText = '';
let liveTerminalPostTimer: NodeJS.Timeout | null = null;
let liveTerminalPostPending = false;
const signatureDiffCache = new Map<string, { diff: string; baseDir?: string; createdAt: number; lastAccessed: number }>();
let signaturePersistTimer: NodeJS.Timeout | null = null;
const SIGNATURE_STATE_KEY = 'errpilot.signatureState';
const STATUS_BAR_BRAND = '$(shield) ErrPilot';
type ProviderUiState = {
  state: 'checking' | 'connected' | 'warning' | 'offline';
  text: string;
  provider: string;
  detail: string;
  checkedAt: number;
  consecutiveFailures: number;
};
let providerUiState: ProviderUiState = {
  state: 'warning',
  text: 'Connect Provider',
  provider: '',
  detail: 'Provider health not checked yet.',
  checkedAt: 0,
  consecutiveFailures: 0,
};
let providerUiProbeInFlight: Promise<void> | null = null;
let providerUiProbeTimer: NodeJS.Timeout | null = null;

function getSignatureCacheConfig() {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const max = Number(cfg.get('signatureCacheMax', 50)) || 50;
  const historyMax = Number(cfg.get('signatureHistoryMax', 20)) || 20;
  return {
    max: Math.max(5, max),
    historyMax: Math.max(5, historyMax),
    persist: cfg.get<boolean>('signatureCachePersist', true),
  };
}

function schedulePersistSignatureState() {
  if (!extensionContext) return;
  const { persist } = getSignatureCacheConfig();
  if (!persist) return;
  if (signaturePersistTimer) clearTimeout(signaturePersistTimer);
  signaturePersistTimer = setTimeout(() => {
    void persistSignatureState();
  }, 500);
}

async function persistSignatureState() {
  if (!extensionContext) return;
  const { persist } = getSignatureCacheConfig();
  if (!persist) return;
  const diffCache = Array.from(signatureDiffCache.entries()).map(([signature, entry]) => ({
    signature,
    diff: entry.diff,
    baseDir: entry.baseDir,
    createdAt: entry.createdAt,
    lastAccessed: entry.lastAccessed,
  }));
  const history = recentRunDetails.map((entry) => ({ ...entry }));
  await extensionContext.globalState.update(SIGNATURE_STATE_KEY, { diffCache, history });
}

function loadSignatureState() {
  if (!extensionContext) return;
  const { persist } = getSignatureCacheConfig();
  if (!persist) return;
  const stored = extensionContext.globalState.get(SIGNATURE_STATE_KEY) as
    | { diffCache?: Array<{ signature: string; diff: string; baseDir?: string; createdAt: number; lastAccessed?: number }>; history?: typeof recentRunDetails }
    | undefined;
  if (!stored) return;
  if (Array.isArray(stored.diffCache)) {
    signatureDiffCache.clear();
    const sorted = [...stored.diffCache].sort((a, b) => {
      const aTime = Number(a.lastAccessed ?? a.createdAt ?? 0);
      const bTime = Number(b.lastAccessed ?? b.createdAt ?? 0);
      return aTime - bTime;
    });
    for (const entry of sorted) {
      if (!entry?.signature || !entry?.diff) continue;
      const createdAt = Number(entry.createdAt) || Date.now();
      signatureDiffCache.set(entry.signature, {
        diff: entry.diff,
        baseDir: entry.baseDir,
        createdAt,
        lastAccessed: Number(entry.lastAccessed) || createdAt,
      });
    }
  }
  if (Array.isArray(stored.history)) {
    recentRunDetails.splice(0, recentRunDetails.length, ...stored.history);
  }
  pruneSignatureCache();
  pruneSignatureHistory();
}

function pruneSignatureCache() {
  const { max } = getSignatureCacheConfig();
  if (signatureDiffCache.size <= max) return;
  while (signatureDiffCache.size > max) {
    const firstKey = signatureDiffCache.keys().next().value as string | undefined;
    if (!firstKey) break;
    signatureDiffCache.delete(firstKey);
  }
}

function pruneSignatureHistory() {
  const { historyMax } = getSignatureCacheConfig();
  if (recentRunDetails.length <= historyMax) return;
  recentRunDetails.splice(historyMax);
}

function touchSignatureCache(signature: string) {
  const existing = signatureDiffCache.get(signature);
  if (!existing) return;
  signatureDiffCache.delete(signature);
  signatureDiffCache.set(signature, { ...existing, lastAccessed: Date.now() });
}

function setSignatureCache(signature: string, entry: { diff: string; baseDir?: string; createdAt: number }) {
  signatureDiffCache.set(signature, { ...entry, lastAccessed: Date.now() });
  pruneSignatureCache();
  schedulePersistSignatureState();
}

function getSignatureCache(signature: string) {
  const cached = signatureDiffCache.get(signature);
  if (!cached) return undefined;
  touchSignatureCache(signature);
  return cached;
}

function recordRun(panel: ErrPilotPanel, label: string, status: string) {
  const ts = new Date().toLocaleTimeString();
  recentRuns.unshift(`${ts} • ${label} — ${status}`);
  if (recentRuns.length > 5) recentRuns.pop();
  panel.postMessage({ type: 'recent', text: recentRuns.join('\n') });
  sidebarProvider?.postMessage({ type: 'recent', text: recentRuns.join('\n') });
}

function recordSignature(signature: string, label: string, options: { language?: string; filePath?: string; sample?: string; line?: number } = {}) {
  if (!signature) return;
  const now = new Date();
  const nowText = now.toLocaleTimeString();
  const existingIndex = recentRunDetails.findIndex((entry) => entry.signature === signature);
  if (existingIndex >= 0) {
    const existing = recentRunDetails[existingIndex];
    existing.count += 1;
    existing.lastSeen = nowText;
    existing.lastSeenAt = now.getTime();
    if (options.language) existing.language = options.language;
    if (options.filePath) existing.filePath = options.filePath;
    if (options.line) existing.line = options.line;
    if (options.sample) existing.sample = options.sample;
    if (existingIndex > 0) {
      recentRunDetails.splice(existingIndex, 1);
      recentRunDetails.unshift(existing);
    }
  } else {
    recentRunDetails.unshift({
      signature,
      count: 1,
      lastSeen: nowText,
      label,
      language: options.language,
      filePath: options.filePath,
      line: options.line,
      sample: options.sample,
      lastSeenAt: now.getTime(),
    });
  }
  pruneSignatureHistory();
  schedulePersistSignatureState();
  postToOpenViews({ type: 'signatures', items: enrichSignatureCache(recentRunDetails) });
}

function enrichSignatureCache(items: typeof recentRunDetails) {
  return items.map((item) => {
    const cached = signatureDiffCache.get(item.signature);
    const cacheAgeMs = cached ? Date.now() - cached.createdAt : undefined;
    return { ...item, cacheAgeMs };
  });
}

function postAll(panel: ErrPilotPanel, payload: unknown) {
  panel.postMessage(payload);
  sidebarProvider?.postMessage(payload);
}

function postToOpenViews(payload: unknown) {
  ErrPilotPanel.getCurrent()?.postMessage(payload);
  sidebarProvider?.postMessage(payload);
  settingsProvider?.postMessage(payload);
  providersProvider?.postMessage(payload);
  diagnosticsProvider?.postMessage(payload);
  runtimeProvider?.postMessage(payload);
  promptsProvider?.postMessage(payload);
  if (payload && typeof payload === 'object' && (payload as any).type === 'result') {
    const metrics = getProviderMetrics();
    const hash = createHash('sha1').update(JSON.stringify(metrics)).digest('hex');
    if (hash !== lastProviderMetricsHash) {
      lastProviderMetricsHash = hash;
      providersProvider?.postProviders();
    }
  }
}

function getProviderLabel(providerId: string) {
  const preset = listProviderPresets().find((item) => item.id === providerId);
  return preset?.label || providerId || 'Provider';
}

function postProviderStateToWebview(webview: vscode.Webview) {
  void webview.postMessage({
    type: 'provider:state',
    state: providerUiState.state,
    text: providerUiState.text,
    provider: providerUiState.provider,
    detail: providerUiState.detail,
    checkedAt: providerUiState.checkedAt,
  });
}

function setProviderUiState(next: ProviderUiState) {
  if (next.state === 'warning' || next.state === 'offline') {
    providerUiState.consecutiveFailures = (providerUiState.consecutiveFailures || 0) + 1;
  } else if (next.state === 'connected') {
    providerUiState.consecutiveFailures = 0;
  }
  const isOffline = providerUiState.consecutiveFailures >= 5;
  const resolvedState = isOffline ? 'offline' : next.state;
  providerUiState = { ...next, state: resolvedState, consecutiveFailures: providerUiState.consecutiveFailures };
  postToOpenViews({
    type: 'provider:state',
    state: resolvedState,
    text: next.text,
    provider: next.provider,
    detail: next.detail,
    checkedAt: next.checkedAt,
    consecutiveFailures: providerUiState.consecutiveFailures,
    isOffline,
  });
}

function promiseWithTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | null = null;
  return new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
    promise.then(
      (value) => {
        if (timer) clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        if (timer) clearTimeout(timer);
        reject(error);
      }
    );
  });
}

async function refreshProviderUiState(force = false) {
  if (providerUiProbeInFlight && !force) return providerUiProbeInFlight;
  providerUiProbeInFlight = (async () => {
    let cfg: ReturnType<typeof resolveProviderConfig>;
    try {
      cfg = resolveProviderConfig(buildEngineOptions());
    } catch (error: any) {
      setProviderUiState({
        state: 'warning',
        text: 'Connect Provider',
        provider: '',
        detail: error?.message || 'Provider configuration is invalid.',
        checkedAt: Date.now(),
        consecutiveFailures: providerUiState.consecutiveFailures,
      });
      return;
    }
    const providerLabel = getProviderLabel(cfg.provider);
    if (force || providerUiState.state !== 'connected') {
      setProviderUiState({
        state: 'checking',
        text: `Checking ${providerLabel}`,
        provider: cfg.provider,
        detail: `Verifying ${providerLabel} endpoint and model handshake...`,
        checkedAt: Date.now(),
        consecutiveFailures: providerUiState.consecutiveFailures,
      });
    }

    try {
      if (cfg.type !== 'ollama' && cfg.type !== 'lmstudio' && !cfg.apiKey) {
        setProviderUiState({
          state: 'warning',
          text: 'Connect Provider',
          provider: cfg.provider,
          detail: `${providerLabel} API key is missing.`,
          checkedAt: Date.now(),
          consecutiveFailures: providerUiState.consecutiveFailures,
        });
        return;
      }
      if (cfg.provider === 'ollama') {
        const reachable = await promiseWithTimeout(isOllamaAvailable(cfg.host), 3500, 'Ollama probe');
        if (!reachable) {
          setProviderUiState({
            state: 'warning',
            text: 'Connect Provider',
            provider: cfg.provider,
            detail: `Ollama endpoint not reachable at ${cfg.host || 'configured host'}.`,
            checkedAt: Date.now(),
            consecutiveFailures: providerUiState.consecutiveFailures,
          });
          return;
        }
      }
      if (cfg.provider === 'lmstudio') {
        const reachable = await promiseWithTimeout(isLmStudioAvailable(cfg.host), 3500, 'LM Studio probe');
        if (!reachable) {
          setProviderUiState({
            state: 'warning',
            text: 'Connect Provider',
            provider: cfg.provider,
            detail: `LM Studio endpoint not reachable at ${cfg.host || 'configured host'}.`,
            checkedAt: Date.now(),
            consecutiveFailures: providerUiState.consecutiveFailures,
          });
          return;
        }
      }
      const probeResult = await promiseWithTimeout(
        withRetry(
          () => queryProvider(cfg, { system: 'You are a provider health checker.', user: 'Reply with: OK' }),
          {
            maxAttempts: 2,
            baseDelayMs: 1000,
            maxDelayMS: 5000,
            backoffFactor: 2,
          }
        ),
        15000,
        `${providerLabel} model handshake`
      );
      const runtimeProvider = (probeResult as any)?.stats?.providerExecution?.selectedProvider || cfg.provider;
      const runtimeLabel = getProviderLabel(runtimeProvider);
      const usedFallback = Boolean((probeResult as any)?.stats?.providerExecution?.usedFallback);
      setProviderUiState({
        state: 'connected',
        text: `Provider: ${runtimeLabel}`,
        provider: runtimeProvider,
        detail: usedFallback
          ? `${providerLabel} failed over to ${runtimeLabel} and responded successfully.`
          : `${runtimeLabel} endpoint and model responded successfully.`,
        checkedAt: Date.now(),
        consecutiveFailures: providerUiState.consecutiveFailures,
      });
    } catch (error: any) {
      setProviderUiState({
        state: 'warning',
        text: 'Connect Provider',
        provider: cfg.provider,
        detail: error?.message || `${providerLabel} is not reachable right now.`,
        checkedAt: Date.now(),
        consecutiveFailures: providerUiState.consecutiveFailures,
      });
    }
  })().finally(() => {
    providerUiProbeInFlight = null;
  });
  return providerUiProbeInFlight;
}

function ensureProviderUiStateFresh(maxAgeMs = 60000) {
  if (!providerUiState.checkedAt || Date.now() - providerUiState.checkedAt > maxAgeMs) {
    void refreshProviderUiState();
  } else {
    postToOpenViews({
      type: 'provider:state',
      state: providerUiState.state,
      text: providerUiState.text,
      provider: providerUiState.provider,
      detail: providerUiState.detail,
      checkedAt: providerUiState.checkedAt,
    });
  }
}

function postPilotSnapshot(workspaceRoot?: string) {
  const root = workspaceRoot || getRunCwd() || getWorkspaceRoot() || process.cwd();
  const events = getRuntimeEvents({ workspaceRoot: root, limit: 12 });
  const clusters = getRuntimeClusterStats({ workspaceRoot: root, limit: 8 });
  postToOpenViews({
    type: 'pilot:data',
    workspaceRoot: root,
    events,
    clusters,
  });
}

function setPilotState(state: Record<string, unknown>, ctx: { workspaceRoot?: string } = {}) {
  postToOpenViews({ type: 'pilot:state', ...state, workspaceRoot: ctx.workspaceRoot || '' });
}

function classifySeverity(block: string): string {
  const lower = block.toLowerCase();
  if (lower.includes('fatal') || lower.includes('panic') || lower.includes('critical')) return 'critical';
  if (lower.includes('error') || lower.includes('exception') || lower.includes('failed')) return 'error';
  return 'warning';
}

function postLiveFixStatus(active: boolean, filePath?: string | null) {
  postToOpenViews({ type: 'liveFix', active, path: filePath || '' });
}

function setStatus(text: string) {
  postToOpenViews({ type: 'status', text });
  updateWorkStatus(text);
}

function setStatusAll(panel: ErrPilotPanel, text: string) {
  postAll(panel, { type: 'status', text });
  updateWorkStatus(text);
}

async function focusSettingsView() {
  await vscode.commands.executeCommand('workbench.view.extension.errpilot');
  try {
    await vscode.commands.executeCommand('errpilot.settings.focus');
  } catch {
    // Fallback when generated focus command is unavailable.
  }
  settingsProvider?.postSettings();
}

function logDebug(message: string) {
  if (!outputChannel) return;
  const cfg = vscode.workspace.getConfiguration('errpilot');
  if (!cfg.get<boolean>('debug', false)) return;
  outputChannel.appendLine(`[debug] ${message}`);
}

function logInfo(message: string) {
  if (!outputChannel) return;
  outputChannel.appendLine(message);
}

function logProviderMeta(context: string, options: ReturnType<typeof buildEngineOptions>) {
  const cfg = resolveProviderConfig(options);
  logDebug(`${context}: provider=${cfg.provider} model=${cfg.model || 'n/a'} baseUrl=${cfg.baseUrl || 'n/a'} host=${cfg.host || 'n/a'}`);
}

function getApplyStatusText() {
  const choices = [...new Set([
    'Applying patch...',
    'Hammering bugs...',
    'Summoning diff gremlins...',
    'Refactoring reality...',
    'Untangling the stack...',
    'Hotfix in flight...',
    'Patching the universe...',
    'Welding code paths...',
    'Defusing exceptions...',
    'Compiling calm...',

    // 🔥 New additions
    'Negotiating with the compiler...',
    'Aligning types with destiny...',
    'Tracing the stack backwards...',
    'Rewriting questionable life choices...',
    'Calibrating the fix engine...',
    'Reducing entropy in your code...',
    'Converting chaos to clarity...',
    'Resolving existential nulls...',
    'Massaging the stack trace...',
    'Coaxing the runtime into cooperation...',
    'Stabilizing unstable states...',
    'Applying controlled mutations...',
    'Reconstructing intent...',
    'Translating panic into logic...',
    'Deobfuscating the obvious...',
    'Mapping cause to effect...',
    'Isolating the culprit...',
    'Replaying the failure...',
    'Narrowing the blast radius...',
    'Rebinding broken references...',
    'Aligning brackets with reality...',
    'Rebalancing the call stack...',
    'Softening sharp edges...',
    'Turning errors into insights...',
    'Guiding the fix to safe landing...',
    'Peeking behind the stack trace...',
    'Normalizing unexpected behavior...',
    'Smoothing out edge cases...',
    'Reassembling the code puzzle...',
    'Debugging the timeline...',
    'Resolving undefined intentions...',
    'Cooling down hot paths...',
    'Reconnecting lost signals...',
    'Polishing the rough stack...',
    'Extracting signal from noise...',
    'Rewriting the unhappy path...',
    'Untying recursive knots...',
    'Reconciling conflicting states...',
    'Refining the failure narrative...',
    'Tuning the fix parameters...',
    'Simulating better outcomes...',
    'Reconstructing the error scene...',
    'Following the breadcrumbs...',
    'Restoring logical order...',
    'Balancing parentheses and karma...',
    'Making sense of nonsense...',
    'Turning stack traces into stories...',
    'Tracing the stack...',
    'Negotiating with the compiler...',
    'Teaching the AI to debug...',
    'Inspecting the call stack...',
    'Aligning code constellations...',
    'Consulting the stack trace...',
    'Rewriting fate (one patch at a time)...',
    'Massaging the codebase...',
    'Realigning semicolons...',
    'Chasing runaway variables...',

    'Untying recursive knots...',
    'Hunting null pointers...',
    'Calibrating the bug radar...',
    'Mapping the error galaxy...',
    'Stabilizing the code matrix...',
    'Reconciling the diff...',
    'Debugging the multiverse...',
    'Reassembling broken logic...',
    'Tracing the exception trail...',
    'Polishing the patch...',

    'Convincing the code to cooperate...',
    'Negotiating with legacy code...',
    'Consulting ancient stack traces...',
    'Summoning deterministic behavior...',
    'Decoding compiler hieroglyphs...',
    'Taming rogue functions...',
    'Aligning curly braces...',
    'Pacifying runtime spirits...',
    'Debugging the timeline...',
    'Reweaving the control flow...',

    'Stitching up the codebase...',
    'Reading the tea leaves of logs...',
    'Calming the exception storm...',
    'Untangling spaghetti code...',
    'Applying duct tape (carefully)...',
    'Fixing it live...',
    'Turning bugs into features...',
    'Staring intensely at the stack trace...',
    'Bribing the compiler...',
    'Convincing the bug to leave...',
  ])];
  const pick = choices[Math.floor(Math.random() * choices.length)] || 'Applying patch...';
  if (pick === lastApplyStatusText && choices.length > 1) {
    return choices[(choices.indexOf(pick) + 1) % choices.length];
  }
  lastApplyStatusText = pick;
  return pick;
}

function getWorkStatusText(base: string, mode: typeof currentWorkMode) {
  const pools: Record<typeof currentWorkMode, string[]> = {
    analyze: [
      'Tracing the stack...',
      'Interpreting the trace...',
      'Reading the tea leaves...',
      'Decoding the error...',
    ],
    fix: [
      'Crafting the patch...',
      'Soldering the fix...',
      'Stitching the diff...',
      'Tightening the bolts...',
    ],
    batch: [
      'Crunching the logs...',
      'Correlating failures...',
      'Summarizing the chaos...',
      'Clustering root causes...',
    ],
    doctor: [
      'Probing providers...',
      'Checking the pulse...',
      'Running diagnostics...',
      'Testing the wires...',
    ],
    quickstart: [
      'Spinning up the demo...',
      'Booting the sample...',
      'Preparing the walkthrough...',
      'Warming the engines...',
    ],
    generic: [
      'Hunting the bug...',
      'Parsing the chaos...',
      'Debugging the unknown...',
      'Working the magic...',
    ],
  };
  const choices = pools[mode] || pools.generic;
  const pick = choices[Math.floor(Math.random() * choices.length)] || base;
  if (pick === lastWorkStatusText && choices.length > 1) {
    return choices[(choices.indexOf(pick) + 1) % choices.length];
  }
  lastWorkStatusText = pick;
  return pick;
}

function inferWorkMode(text: string): typeof currentWorkMode {
  const value = text.toLowerCase();
  if (value.includes('fix')) return 'fix';
  if (value.includes('batch') || value.includes('summarizing logs')) return 'batch';
  if (value.includes('doctor')) return 'doctor';
  if (value.includes('quickstart')) return 'quickstart';
  if (value.includes('analyzing') || value.includes('re-analyzing')) return 'analyze';
  return 'generic';
}

function isActiveStatus(text: string) {
  const value = text.toLowerCase();
  return (
    value.includes('analyzing') ||
    value.includes('generating') ||
    value.includes('running') ||
    value.includes('summarizing') ||
    value.includes('collecting') ||
    value.includes('re-analyzing') ||
    value.includes('quickstart') ||
    value.includes('doctor')
  );
}

function startWorkStatusTicker() {
  if (!statusItem || workStatusTimer) return;
  const cfg = vscode.workspace.getConfiguration('errpilot');
  if (!cfg.get<boolean>('statusAnimationEnabled', true)) {
    statusItem.text = `${STATUS_BAR_BRAND}: ${currentWorkStatus}`;
    statusItem.tooltip = currentWorkStatus;
    return;
  }
  statusItem.text = `${STATUS_BAR_BRAND}: ${getWorkStatusText(currentWorkStatus, currentWorkMode)}`;
  statusItem.tooltip = currentWorkStatus;
  const interval = Math.max(300, Number(cfg.get('statusAnimationMs', 1000)) || 1000);
  workStatusTimer = setInterval(() => {
    if (!statusItem) return;
    statusItem.text = `${STATUS_BAR_BRAND}: ${getWorkStatusText(currentWorkStatus, currentWorkMode)}`;
    statusItem.tooltip = currentWorkStatus;
  }, interval);
}

function stopWorkStatusTicker() {
  if (workStatusTimer) {
    clearInterval(workStatusTimer);
    workStatusTimer = null;
  }
  if (statusItem) {
    statusItem.text = STATUS_BAR_BRAND;
    statusItem.tooltip = '';
  }
}

function updateWorkStatus(text: string) {
  currentWorkStatus = text;
  currentWorkMode = inferWorkMode(text);
  if (isActiveStatus(text)) {
    startWorkStatusTicker();
  } else {
    stopWorkStatusTicker();
  }
}

function startApplyStatusTicker() {
  if (applyStatusTimer) return;
  applyStatusTimer = setInterval(() => {
    if (!trustStatusItem || !pendingApplyDiff || !vscode.workspace.isTrusted) {
      stopApplyStatusTicker();
      return;
    }
    trustStatusItem.text = `$(sync~spin) ${getApplyStatusText()}`;
    trustStatusItem.show();
  }, 1000);
}

function stopApplyStatusTicker() {
  if (!applyStatusTimer) return;
  clearInterval(applyStatusTimer);
  applyStatusTimer = null;
}

function updateTrustStatus(trusted: boolean) {
  if (!trustStatusItem) return;
  if (trusted) {
    if (pendingApplyDiff) {
      trustStatusItem.text = `$(sync~spin) ${getApplyStatusText()}`;
      trustStatusItem.command = 'errpilot.openPanel';
      trustStatusItem.tooltip = 'ErrPilot is applying a pending patch.';
      trustStatusItem.show();
      startApplyStatusTicker();
    } else {
      trustStatusItem.hide();
      stopApplyStatusTicker();
    }
    return;
  }
  if (pendingApplyDiff) {
    trustStatusItem.text = '$(shield) Trust & Apply';
    trustStatusItem.command = 'workbench.trust.manage';
    trustStatusItem.tooltip = 'Trust this workspace to apply the pending patch.';
  } else {
    trustStatusItem.text = '$(shield) Trust Workspace';
    trustStatusItem.command = 'workbench.trust.manage';
    trustStatusItem.tooltip = 'ErrPilot requires workspace trust to apply patches.';
  }
  trustStatusItem.show();
  stopApplyStatusTicker();
}

function scanForErrors(document: vscode.TextDocument) {
  if (document.uri.scheme !== 'file') return;
  if (globalScanDebounce) return; // Global cooldown active, skip
  globalScanDebounce = setTimeout(() => {
    globalScanDebounce = null;
  }, GLOBAL_SCAN_COOLDOWN_MS);

  const key = document.uri.toString();
  const version = (syntaxScanVersions.get(key) || 0) + 1;
  syntaxScanVersions.set(key, version);
  const existing = syntaxScanTimers.get(key);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    void scanEstablishedSyntaxDiagnostics(document.uri, version);
  }, 280);
  syntaxScanTimers.set(key, timer);
}

function clearSyntaxScanState(uri: vscode.Uri) {
  const key = uri.toString();
  const timer = syntaxScanTimers.get(key);
  if (timer) clearTimeout(timer);
  syntaxScanTimers.delete(key);
  syntaxScanVersions.delete(key);
}

async function scanEstablishedSyntaxDiagnostics(uri: vscode.Uri, expectedVersion: number) {
  const key = uri.toString();
  if ((syntaxScanVersions.get(key) || 0) !== expectedVersion) return;
  const document = vscode.workspace.textDocuments.find((item) => item.uri.toString() === key);
  if (!document || document.uri.scheme !== 'file') return;
  if (shouldSkipSyntaxScan(document)) {
    syntaxDiagnostics.set(document.uri, []);
    postSyntaxCheckerStatusToViews();
    return;
  }
  const toolDiagnostics = await collectToolSyntaxDiagnostics(document);
  if ((syntaxScanVersions.get(key) || 0) !== expectedVersion) return;
  if (toolDiagnostics) {
    syntaxDiagnostics.set(document.uri, toolDiagnostics);
    postSyntaxCheckerStatusToViews();
    return;
  }
  syntaxDiagnostics.set(document.uri, await collectLanguageServiceSyntaxDiagnostics(document));
  postSyntaxCheckerStatusToViews();
}

function shouldSkipSyntaxScan(document: vscode.TextDocument): boolean {
  const extension = path.extname(document.fileName || '').toLowerCase();
  const languageId = (document.languageId || '').toLowerCase();
  const baseName = path.basename(document.fileName || '').toLowerCase();
  if (syntaxIgnoreLanguageIds.has(languageId) || extension === '.md' || extension === '.mdx') return true;
  if (syntaxLogLikeLanguageIds.has(languageId) || syntaxLogLikeExtensions.has(extension)) return true;
  const hasLogLikeName = /\b(log|logs|runtime|trace|stacktrace|stderr|stdout|journal)\b/.test(baseName);
  return hasLogLikeName && !syntaxSourceLikeExtensions.has(extension);
}

type ExecCommandResult = {
  command: string;
  args: string[];
  exitCode: number | null;
  stdout: string;
  stderr: string;
  signal: string | null;
  notFound: boolean;
  timedOut: boolean;
};

type ToolExecResult = ExecCommandResult;

type SyntaxIssue = {
  line: number;
  column: number;
  endLine?: number;
  endColumn?: number;
  message: string;
  source: string;
  code?: string;
};

type ToolCheckResult = {
  handled: boolean;
  issues: SyntaxIssue[];
};

type SyntaxContext = {
  document: vscode.TextDocument;
  languageId: string;
  extension: string;
  fileName: string;
  cwd: string;
  input: string;
};

async function collectToolSyntaxDiagnostics(document: vscode.TextDocument): Promise<vscode.Diagnostic[] | null> {
  const context: SyntaxContext = {
    document,
    languageId: (document.languageId || '').toLowerCase(),
    extension: path.extname(document.fileName || '').toLowerCase(),
    fileName: document.fileName || document.uri.fsPath || 'stdin',
    cwd: getRunCwd(document.fileName || document.uri.fsPath) || getWorkspaceRoot() || process.cwd(),
    input: document.getText(),
  };

  const checks = [
    checkPythonSyntax,
    checkTypeScriptSyntax,
    checkJavaScriptSyntax,
    checkPhpSyntax,
    checkRubySyntax,
    checkGoSyntax,
    checkRustSyntax,
    checkJavaSyntax,
    checkKotlinSyntax,
    checkDartSyntax,
    checkSwiftSyntax,
    checkCSharpSyntax,
    checkCppSyntax,
    checkCSyntax,
  ];
  for (const check of checks) {
    const result = await check(context);
    if (!result) continue;
    if (!result.handled) return null;
    return toDiagnostics(document, dedupeSyntaxIssues(result.issues));
  }
  return null;
}

async function checkPythonSyntax(context: SyntaxContext): Promise<ToolCheckResult | null> {
  if (context.languageId !== 'python' && context.extension !== '.py') return null;

  const ruffRun = await runToolCommand('ruff', [
    'check',
    '--select',
    'E9,F63,F7,F82',
    '--output-format',
    'json',
    '--stdin-filename',
    context.fileName,
    '-',
  ], { cwd: context.cwd, input: context.input, timeoutMs: 5000 });
  if (!ruffRun.notFound && !ruffRun.timedOut) {
    const parsed = parseRuffSyntaxIssues(ruffRun.stdout);
    if (parsed !== null) return { handled: true, issues: parsed };
  }

  const flakeRun = await runToolCommand('flake8', [
    '--select=E9,F63,F7,F82',
    '--format=%(row)d:%(col)d:%(code)s:%(text)s',
    '--stdin-display-name',
    context.fileName,
    '-',
  ], { cwd: context.cwd, input: context.input, timeoutMs: 5000 });
  if (!flakeRun.notFound && !flakeRun.timedOut) {
    return { handled: true, issues: parseFlake8SyntaxIssues(flakeRun.stdout) };
  }

  return { handled: false, issues: [] };
}

async function checkJavaScriptSyntax(context: SyntaxContext): Promise<ToolCheckResult | null> {
  const jsExts = new Set(['.js', '.jsx', '.mjs', '.cjs']);
  if (context.languageId !== 'javascript' && !jsExts.has(context.extension)) return null;
  return withTempDocumentFile(context.document, context.extension || '.js', async (tmpPath) => {
    const run = await runToolCommand('node', ['--check', tmpPath], { cwd: context.cwd, timeoutMs: 5000 });
    if (run.notFound || run.timedOut) return { handled: false, issues: [] };
    if (run.exitCode === 0) return { handled: true, issues: [] };
    const output = combineToolOutput(run);
    const issues = parseNodeCheckIssues(output, tmpPath);
    return issues.length ? { handled: true, issues } : { handled: false, issues: [] };
  });
}

async function checkTypeScriptSyntax(context: SyntaxContext): Promise<ToolCheckResult | null> {
  const tsExts = new Set(['.ts', '.tsx', '.mts', '.cts']);
  const isTs = context.languageId === 'typescript' || context.languageId === 'typescriptreact' || tsExts.has(context.extension);
  if (!isTs) return null;
  const tempExt = context.extension || (context.languageId === 'typescriptreact' ? '.tsx' : '.ts');
  return withTempDocumentFile(context.document, tempExt, async (tmpPath) => {
    const args = [
      '--pretty',
      'false',
      '--noEmit',
      '--allowNonTsExtensions',
      '--skipLibCheck',
      '--target',
      'ESNext',
      '--module',
      'esnext',
    ];
    if (tmpPath.endsWith('.tsx')) args.push('--jsx', 'preserve');
    args.push(tmpPath);
    const run = await runAvailableCommand([
      { command: 'tsc', args, cwd: context.cwd, timeoutMs: 7000 },
      { command: 'npx', args: ['--no-install', 'tsc', ...args], cwd: context.cwd, timeoutMs: 7000 },
    ]);
    if (!run || run.timedOut) return { handled: false, issues: [] };
    if (run.exitCode === 0) return { handled: true, issues: [] };
    const issues = parseTypeScriptIssues(combineToolOutput(run), tmpPath);
    return issues.length ? { handled: true, issues } : { handled: false, issues: [] };
  });
}

async function checkPhpSyntax(context: SyntaxContext): Promise<ToolCheckResult | null> {
  if (context.languageId !== 'php' && context.extension !== '.php') return null;
  return withTempDocumentFile(context.document, '.php', async (tmpPath) => {
    const run = await runToolCommand('php', ['-l', tmpPath], { cwd: context.cwd, timeoutMs: 5000 });
    if (run.notFound || run.timedOut) return { handled: false, issues: [] };
    if (run.exitCode === 0) return { handled: true, issues: [] };
    const issues = parsePhpIssues(combineToolOutput(run), tmpPath, run.command);
    return issues.length ? { handled: true, issues } : { handled: false, issues: [] };
  });
}

async function checkRubySyntax(context: SyntaxContext): Promise<ToolCheckResult | null> {
  if (context.languageId !== 'ruby' && context.extension !== '.rb') return null;
  return withTempDocumentFile(context.document, '.rb', async (tmpPath) => {
    const run = await runToolCommand('ruby', ['-wc', tmpPath], { cwd: context.cwd, timeoutMs: 5000 });
    if (run.notFound || run.timedOut) return { handled: false, issues: [] };
    if (run.exitCode === 0) return { handled: true, issues: [] };
    const issues = parsePathBasedIssues(combineToolOutput(run), tmpPath, 'ruby');
    return issues.length ? { handled: true, issues } : { handled: false, issues: [] };
  });
}

async function checkGoSyntax(context: SyntaxContext): Promise<ToolCheckResult | null> {
  if (context.languageId !== 'go' && context.extension !== '.go') return null;
  return withTempDocumentFile(context.document, '.go', async (tmpPath) => {
    const compileRun = await runToolCommand('go', ['tool', 'compile', tmpPath], { cwd: context.cwd, timeoutMs: 7000 });
    if (!compileRun.notFound && !compileRun.timedOut) {
      if (compileRun.exitCode === 0) return { handled: true, issues: [] };
      const compileIssues = parsePathBasedIssues(combineToolOutput(compileRun), tmpPath, compileRun.command);
      if (compileIssues.length) return { handled: true, issues: compileIssues };
    }
    const fmtRun = await runToolCommand('gofmt', ['-e', tmpPath], { cwd: context.cwd, timeoutMs: 5000 });
    if (fmtRun.notFound || fmtRun.timedOut) return { handled: false, issues: [] };
    if (fmtRun.exitCode === 0) return { handled: true, issues: [] };
    const fmtIssues = parsePathBasedIssues(combineToolOutput(fmtRun), tmpPath, fmtRun.command);
    return fmtIssues.length ? { handled: true, issues: fmtIssues } : { handled: false, issues: [] };
  });
}

async function checkRustSyntax(context: SyntaxContext): Promise<ToolCheckResult | null> {
  if (context.languageId !== 'rust' && context.extension !== '.rs') return null;
  return withTempDocumentFile(context.document, '.rs', async (tmpPath, tmpDir) => {
    const outPath = path.join(tmpDir, 'out.rmeta');
    const run = await runToolCommand('rustc', [
      '--emit=metadata',
      '--crate-type',
      'lib',
      '--error-format=short',
      tmpPath,
      '-o',
      outPath,
    ], { cwd: context.cwd, timeoutMs: 7000 });
    if (run.notFound || run.timedOut) return { handled: false, issues: [] };
    if (run.exitCode === 0) return { handled: true, issues: [] };
    const issues = parsePathBasedIssues(combineToolOutput(run), tmpPath, 'rustc');
    return issues.length ? { handled: true, issues } : { handled: false, issues: [] };
  });
}

async function checkJavaSyntax(context: SyntaxContext): Promise<ToolCheckResult | null> {
  if (context.languageId !== 'java' && context.extension !== '.java') return null;
  return withTempDocumentFile(context.document, '.java', async (tmpPath) => {
    const run = await runToolCommand('javac', ['-Xlint:none', tmpPath], { cwd: context.cwd, timeoutMs: 7000 });
    if (run.notFound || run.timedOut) return { handled: false, issues: [] };
    if (run.exitCode === 0) return { handled: true, issues: [] };
    const issues = parsePathBasedIssues(combineToolOutput(run), tmpPath, 'javac');
    return issues.length ? { handled: true, issues } : { handled: false, issues: [] };
  });
}

async function checkKotlinSyntax(context: SyntaxContext): Promise<ToolCheckResult | null> {
  const kotlinExts = new Set(['.kt', '.kts']);
  if (context.languageId !== 'kotlin' && !kotlinExts.has(context.extension)) return null;
  return withTempDocumentFile(context.document, context.extension || '.kt', async (tmpPath, tmpDir) => {
    const outPath = path.join(tmpDir, 'out.jar');
    const run = await runToolCommand('kotlinc', [tmpPath, '-d', outPath], { cwd: context.cwd, timeoutMs: 7000 });
    if (run.notFound || run.timedOut) return { handled: false, issues: [] };
    if (run.exitCode === 0) return { handled: true, issues: [] };
    const issues = parseKotlinIssues(combineToolOutput(run), tmpPath);
    return issues.length ? { handled: true, issues } : { handled: false, issues: [] };
  });
}

async function checkDartSyntax(context: SyntaxContext): Promise<ToolCheckResult | null> {
  if (context.languageId !== 'dart' && context.extension !== '.dart') return null;
  return withTempDocumentFile(context.document, '.dart', async (tmpPath, tmpDir) => {
    const outPath = path.join(tmpDir, 'out.dill');
    const run = await runToolCommand('dart', ['compile', 'kernel', tmpPath, '-o', outPath], { cwd: context.cwd, timeoutMs: 10000 });
    if (run.notFound || run.timedOut) return { handled: false, issues: [] };
    if (run.exitCode === 0) return { handled: true, issues: [] };
    const issues = parsePathBasedIssues(combineToolOutput(run), tmpPath, 'dart');
    return issues.length ? { handled: true, issues } : { handled: false, issues: [] };
  });
}

async function checkSwiftSyntax(context: SyntaxContext): Promise<ToolCheckResult | null> {
  if (context.languageId !== 'swift' && context.extension !== '.swift') return null;
  return withTempDocumentFile(context.document, '.swift', async (tmpPath) => {
    const run = await runToolCommand('swiftc', ['-parse', tmpPath], { cwd: context.cwd, timeoutMs: 7000 });
    if (run.notFound || run.timedOut) return { handled: false, issues: [] };
    if (run.exitCode === 0) return { handled: true, issues: [] };
    const issues = parsePathBasedIssues(combineToolOutput(run), tmpPath, 'swiftc');
    return issues.length ? { handled: true, issues } : { handled: false, issues: [] };
  });
}

async function checkCSharpSyntax(context: SyntaxContext): Promise<ToolCheckResult | null> {
  if (context.languageId !== 'csharp' && context.extension !== '.cs') return null;
  return withTempDocumentFile(context.document, '.cs', async (tmpPath, tmpDir) => {
    const outPath = path.join(tmpDir, 'out.dll');
    const run = await runAvailableCommand([
      { command: 'csc', args: ['/nologo', '/target:library', `/out:${outPath}`, tmpPath], cwd: context.cwd, timeoutMs: 7000 },
      { command: 'mcs', args: ['-nologo', '-target:library', `-out:${outPath}`, tmpPath], cwd: context.cwd, timeoutMs: 7000 },
    ]);
    if (!run || run.timedOut) return { handled: false, issues: [] };
    if (run.exitCode === 0) return { handled: true, issues: [] };
    const issues = parsePathBasedIssues(combineToolOutput(run), tmpPath, run.command);
    return issues.length ? { handled: true, issues } : { handled: false, issues: [] };
  });
}

async function checkCSyntax(context: SyntaxContext): Promise<ToolCheckResult | null> {
  const cExts = new Set(['.c', '.h']);
  if (context.languageId !== 'c' && !cExts.has(context.extension)) return null;
  return withTempDocumentFile(context.document, context.extension || '.c', async (tmpPath) => {
    const args = ['-fsyntax-only'];
    if (tmpPath.endsWith('.h')) args.push('-x', 'c-header');
    args.push(tmpPath);
    const run = await runAvailableCommand([
      { command: 'clang', args, cwd: context.cwd, timeoutMs: 7000 },
      { command: 'gcc', args, cwd: context.cwd, timeoutMs: 7000 },
    ]);
    if (!run || run.timedOut) return { handled: false, issues: [] };
    if (run.exitCode === 0) return { handled: true, issues: [] };
    const issues = parsePathBasedIssues(combineToolOutput(run), tmpPath, run.command);
    return issues.length ? { handled: true, issues } : { handled: false, issues: [] };
  });
}

async function checkCppSyntax(context: SyntaxContext): Promise<ToolCheckResult | null> {
  const cppExts = new Set(['.cpp', '.cc', '.cxx', '.hpp', '.hh', '.hxx']);
  if (context.languageId !== 'cpp' && context.languageId !== 'c_cpp' && !cppExts.has(context.extension)) return null;
  return withTempDocumentFile(context.document, context.extension || '.cpp', async (tmpPath) => {
    const args = ['-fsyntax-only', '-std=c++17'];
    if (/\.(hpp|hh|hxx)$/.test(tmpPath) || tmpPath.endsWith('.h')) args.push('-x', 'c++-header');
    args.push(tmpPath);
    const run = await runAvailableCommand([
      { command: 'clang++', args, cwd: context.cwd, timeoutMs: 7000 },
      { command: 'g++', args, cwd: context.cwd, timeoutMs: 7000 },
    ]);
    if (!run || run.timedOut) return { handled: false, issues: [] };
    if (run.exitCode === 0) return { handled: true, issues: [] };
    const issues = parsePathBasedIssues(combineToolOutput(run), tmpPath, run.command);
    return issues.length ? { handled: true, issues } : { handled: false, issues: [] };
  });
}

function dedupeSyntaxIssues(issues: SyntaxIssue[]): SyntaxIssue[] {
  const seen = new Set<string>();
  const out: SyntaxIssue[] = [];
  for (const issue of issues) {
    const key = `${issue.line}:${issue.column}:${issue.code || ''}:${issue.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(issue);
  }
  return out;
}

function combineToolOutput(run: ToolExecResult): string {
  return [run.stdout, run.stderr].filter((item) => item && item.trim()).join('\n');
}

function stripAnsi(value: string): string {
  return value.replace(/\u001b\[[0-9;]*m/g, '');
}

function normalizeSlashes(value: string): string {
  return value.replace(/\\/g, '/');
}

function lineReferencesFile(line: string, filePath: string): boolean {
  const normalized = normalizeSlashes(line);
  const target = normalizeSlashes(filePath);
  return normalized.includes(target) || normalized.includes(path.basename(target));
}

function cleanIssueMessage(raw: string): { code?: string; message: string } {
  const withoutPrefix = raw.replace(/^(fatal error|error|warning)\s*:?\s*/i, '').trim();
  const withCode = withoutPrefix.match(/^([A-Z]{1,4}\d{2,5})\s*:\s*(.*)$/);
  if (withCode) return { code: withCode[1], message: withCode[2].trim() };
  return { message: withoutPrefix.trim() };
}

function isSyntaxLikeIssue(message: string, code?: string): boolean {
  const details = `${code || ''} ${message}`.toLowerCase();
  if (/^(ts1\d{3}|cs1\d{3}|e9|f63|f7|f82)$/i.test(String(code || ''))) return true;
  return /(?:syntax|parse|unexpected|expected|unterminated|invalid token|invalid syntax|end of file|eof|unclosed|indentation|delimiter|token)/i.test(details);
}

function parsePathBasedIssues(output: string, filePath: string, source: string): SyntaxIssue[] {
  const issues: SyntaxIssue[] = [];
  for (const rawLine of output.split(/\r?\n/)) {
    const line = stripAnsi(rawLine).trim();
    if (!line || !lineReferencesFile(line, filePath)) continue;

    let match = line.match(/\((\d+)\s*,\s*(\d+)\)\s*:\s*(.+)$/);
    if (match) {
      const parsed = cleanIssueMessage(match[3]);
      if (!isSyntaxLikeIssue(parsed.message, parsed.code)) continue;
      issues.push({ line: Number(match[1]), column: Number(match[2]), message: parsed.message, code: parsed.code, source });
      continue;
    }

    match = line.match(/:(\d+):(\d+):\s*(.+)$/);
    if (match) {
      const parsed = cleanIssueMessage(match[3]);
      if (!isSyntaxLikeIssue(parsed.message, parsed.code)) continue;
      issues.push({ line: Number(match[1]), column: Number(match[2]), message: parsed.message, code: parsed.code, source });
      continue;
    }

    match = line.match(/:(\d+):\s*(.+)$/);
    if (match) {
      const parsed = cleanIssueMessage(match[2]);
      if (!isSyntaxLikeIssue(parsed.message, parsed.code)) continue;
      issues.push({ line: Number(match[1]), column: 1, message: parsed.message, code: parsed.code, source });
    }
  }
  return issues;
}

function parseNodeCheckIssues(output: string, filePath: string): SyntaxIssue[] {
  const parsed = parsePathBasedIssues(output, filePath, 'node');
  if (parsed.length) return parsed;
  const lines = output.split(/\r?\n/);
  let lineNo = 1;
  for (const rawLine of lines) {
    const line = stripAnsi(rawLine).trim();
    if (!line || !lineReferencesFile(line, filePath)) continue;
    const match = line.match(/:(\d+)(?::(\d+))?\s*$/);
    if (match) {
      lineNo = Number(match[1]) || 1;
      break;
    }
  }
  const syntaxMatch = output.match(/SyntaxError:\s*([^\n]+)/i);
  const message = syntaxMatch ? syntaxMatch[1].trim() : 'JavaScript syntax error';
  if (!isSyntaxLikeIssue(message)) return [];
  return [{ line: lineNo, column: 1, message, source: 'node' }];
}

function parseTypeScriptIssues(output: string, filePath: string): SyntaxIssue[] {
  const issues: SyntaxIssue[] = [];
  for (const rawLine of output.split(/\r?\n/)) {
    const line = stripAnsi(rawLine).trim();
    if (!line || !lineReferencesFile(line, filePath)) continue;
    let match = line.match(/\((\d+),\s*(\d+)\):\s*error\s*(TS\d+):\s*(.+)$/i);
    if (!match) match = line.match(/:(\d+):(\d+)\s*-\s*error\s*(TS\d+):\s*(.+)$/i);
    if (!match) continue;
    if (!isSyntaxLikeIssue(match[4], match[3])) continue;
    issues.push({
      line: Number(match[1]),
      column: Number(match[2]),
      code: match[3],
      message: match[4].trim(),
      source: 'tsc',
    });
  }
  return issues;
}

function parseKotlinIssues(output: string, filePath: string): SyntaxIssue[] {
  const issues: SyntaxIssue[] = [];
  for (const rawLine of output.split(/\r?\n/)) {
    const line = stripAnsi(rawLine).trim();
    if (!line || !lineReferencesFile(line, filePath)) continue;
    const match = line.match(/\((\d+),\s*(\d+)\):\s*(.+)$/);
    if (!match) continue;
    const parsed = cleanIssueMessage(match[3]);
    if (!isSyntaxLikeIssue(parsed.message, parsed.code)) continue;
    issues.push({
      line: Number(match[1]),
      column: Number(match[2]),
      code: parsed.code,
      message: parsed.message,
      source: 'kotlinc',
    });
  }
  return issues;
}

function parsePhpIssues(output: string, _filePath: string, source = 'php'): SyntaxIssue[] {
  const issues: SyntaxIssue[] = [];
  for (const rawLine of output.split(/\r?\n/)) {
    const line = stripAnsi(rawLine).trim();
    if (!line || /No syntax errors detected/i.test(line)) continue;
    const lineMatch = line.match(/on line (\d+)/i);
    const lineNo = lineMatch ? Number(lineMatch[1]) : 1;
    const message = line
      .replace(/^PHP\s+(Parse error|Fatal error):\s*/i, '')
      .replace(/\s+in\s+.+?\s+on line \d+$/i, '')
      .trim();
    if (!isSyntaxLikeIssue(message)) continue;
    issues.push({
      line: lineNo,
      column: 1,
      message: message || 'PHP syntax error',
      source,
    });
  }
  return issues;
}

function sanitizeFileName(value: string): string {
  const cleaned = value.replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned || 'buffer';
}

async function withTempDocumentFile<T>(
  document: vscode.TextDocument,
  fallbackExtension: string,
  callback: (tmpPath: string, tmpDir: string) => Promise<T>
): Promise<T> {
  const original = document.fileName || 'buffer';
  const ext = path.extname(original) || fallbackExtension || '.txt';
  const stem = sanitizeFileName(path.basename(original, path.extname(original)) || 'buffer');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'errpilot-syntax-'));
  const tmpPath = path.join(tmpDir, `${stem}${ext.startsWith('.') ? ext : `.${ext}`}`);
  fs.writeFileSync(tmpPath, document.getText(), 'utf8');
  try {
    return await callback(tmpPath, tmpDir);
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
}

async function runAvailableCommand(commands: Array<{ command: string; args: string[]; cwd?: string; input?: string; timeoutMs?: number }>): Promise<ToolExecResult | null> {
  for (const spec of commands) {
    const run = await runToolCommand(spec.command, spec.args, {
      cwd: spec.cwd,
      input: spec.input,
      timeoutMs: spec.timeoutMs,
    });
    if (run.notFound) continue;
    return run;
  }
  return null;
}

function toDiagnostics(document: vscode.TextDocument, issues: SyntaxIssue[]): vscode.Diagnostic[] {
  return issues.map((issue) => {
    const range = toDiagnosticRange(document, issue);
    const diagnostic = new vscode.Diagnostic(range, issue.message, vscode.DiagnosticSeverity.Error);
    diagnostic.source = `ErrPilot/${issue.source}`;
    if (issue.code) diagnostic.code = issue.code;
    return diagnostic;
  });
}

function toDiagnosticRange(document: vscode.TextDocument, issue: SyntaxIssue): vscode.Range {
  const maxLine = Math.max(0, document.lineCount - 1);
  const startLine = Math.min(maxLine, Math.max(0, Number(issue.line || 1) - 1));
  const startLineText = document.lineAt(startLine).text;
  const startChar = Math.min(startLineText.length, Math.max(0, Number(issue.column || 1) - 1));
  const rawEndLine = Number.isFinite(issue.endLine) ? Number(issue.endLine) : issue.line;
  const rawEndColumn = Number.isFinite(issue.endColumn) ? Number(issue.endColumn) : (issue.column || 1) + 1;
  const endLine = Math.min(maxLine, Math.max(startLine, Number(rawEndLine || issue.line || 1) - 1));
  const endLineText = document.lineAt(endLine).text;
  const minEndColumn = endLine === startLine ? startChar + 1 : 1;
  const endChar = Math.min(endLineText.length, Math.max(minEndColumn, Number(rawEndColumn || startChar + 1) - 1));
  return new vscode.Range(startLine, startChar, endLine, endChar);
}

function parseRuffSyntaxIssues(stdout: string): SyntaxIssue[] | null {
  const trimmed = stdout.trim();
  if (!trimmed) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;
  const issues: SyntaxIssue[] = [];
  for (const item of parsed) {
    const row = Number((item as any)?.location?.row);
    const column = Number((item as any)?.location?.column);
    if (!Number.isFinite(row) || !Number.isFinite(column)) continue;
    issues.push({
      line: row,
      column,
      endLine: Number((item as any)?.end_location?.row),
      endColumn: Number((item as any)?.end_location?.column),
      message: String((item as any)?.message || 'Python syntax error'),
      code: String((item as any)?.code || ''),
      source: 'ruff',
    });
  }
  return issues;
}

function parseFlake8SyntaxIssues(stdout: string): SyntaxIssue[] {
  const lines = stdout.split(/\r?\n/);
  const issues: SyntaxIssue[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const match = line.match(/^(\d+):(\d+):([A-Z]\d+):(.*)$/);
    if (!match) continue;
    issues.push({
      line: Number(match[1]),
      column: Number(match[2]),
      code: match[3],
      message: `${match[3]} ${String(match[4] || '').trim()}`.trim(),
      source: 'flake8',
    });
  }
  return issues;
}

function normalizeDiagnosticCode(code: vscode.Diagnostic['code']): string {
  if (typeof code === 'string' || typeof code === 'number') return String(code);
  if (!code || typeof code !== 'object') return '';
  const value = (code as any).value;
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

async function collectLanguageServiceSyntaxDiagnostics(document: vscode.TextDocument): Promise<vscode.Diagnostic[]> {
  let upstream: vscode.Diagnostic[] = [];
  try {
    const fresh = await vscode.commands.executeCommand<vscode.Diagnostic[]>('vscode.executeDocumentDiagnostics', document.uri);
    upstream = Array.isArray(fresh) ? fresh : [];
  } catch {
    upstream = vscode.languages.getDiagnostics(document.uri);
  }
  const syntaxLike = upstream.filter((diag) => {
    if (diag.severity !== vscode.DiagnosticSeverity.Error) return false;
    const source = String(diag.source || '').toLowerCase();
    if (source.startsWith('errpilot')) return false;
    const details = `${diag.message} ${normalizeDiagnosticCode(diag.code)}`;
    return syntaxDetectorHintPattern.test(details);
  });
  return syntaxLike.map((diag) => {
    const cloned = new vscode.Diagnostic(diag.range, diag.message, diag.severity);
    cloned.source = `ErrPilot/${diag.source || 'language-service'}`;
    if (diag.code !== undefined) cloned.code = diag.code;
    if (diag.tags) cloned.tags = [...diag.tags];
    if (diag.relatedInformation) cloned.relatedInformation = [...diag.relatedInformation];
    return cloned;
  });
}

interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMS?: number;
  backoffFactor?: number;
  retryableErrors?: string[];
  onRetry?: (attempt: number, error: Error, delayMs: number) => void;
}

async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 3;
  const baseDelayMS = options.baseDelayMs ?? 1000;
  const maxDelayMS = options.maxDelayMS ?? 30000;
  const backoffFactor = options.backoffFactor ?? 2;
  const retryableErrors = options.retryableErrors ?? ['ETIMEDOUT', 'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'NETWORK_ERROR', 'timeout', 'rate_limit'];

  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      const isRetryable = retryableErrors.some((pattern) =>
        lastError!.message.toLowerCase().includes(pattern.toLowerCase()) ||
        (lastError as any)?.code?.toLowerCase?.().includes(pattern.toLowerCase())
      );

      if (!isRetryable || attempt === maxAttempts) {
        throw lastError;
      }

      const jitter = Math.random() * 0.3 + 0.85;
      const delayMs = Math.min(maxDelayMS, baseDelayMS * Math.pow(backoffFactor, attempt - 1)) * jitter;
      options.onRetry?.(attempt, lastError, delayMs);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw lastError ?? new Error('Retry failed');
}

async function runExecCommand(
  command: string,
  args: string[] = [],
  options: {
    cwd?: string;
    input?: string;
    timeoutMs?: number;
    shell?: boolean;
    stdio?: 'pipe' | 'inherit';
    maxOutputBytes?: number;
  } = {}
): Promise<ExecCommandResult> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;
    let timedOut = false;
    let signal: string | null = null;
    const maxOutputBytes = Math.max(4096, Number(options.maxOutputBytes || 1024 * 1024));
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: process.env,
      stdio: options.stdio || 'pipe',
      shell: Boolean(options.shell),
    });
    const timeoutMs = Number(options.timeoutMs || 0);
    const timeout = timeoutMs > 0
      ? setTimeout(() => {
        timedOut = true;
        child.kill();
      }, Math.max(1000, timeoutMs))
      : null;

    child.stdout?.on('data', (chunk: Buffer | string) => {
      stdout += chunk.toString();
      if (stdout.length > maxOutputBytes) stdout = stdout.slice(-maxOutputBytes);
    });
    child.stderr?.on('data', (chunk: Buffer | string) => {
      stderr += chunk.toString();
      if (stderr.length > maxOutputBytes) stderr = stderr.slice(-maxOutputBytes);
    });
    child.on('error', (error: any) => {
      if (settled) return;
      settled = true;
      if (timeout) clearTimeout(timeout);
      resolve({
        command,
        args: [...args],
        exitCode: null,
        stdout,
        stderr: `${stderr}${error?.message ? `\n${error.message}` : ''}`.trim(),
        signal: null,
        notFound: error?.code === 'ENOENT',
        timedOut: false,
      });
    });
    child.on('close', (code, closeSignal) => {
      if (settled) return;
      settled = true;
      if (timeout) clearTimeout(timeout);
      signal = typeof closeSignal === 'string' ? closeSignal : null;
      resolve({
        command,
        args: [...args],
        exitCode: code,
        stdout,
        stderr,
        signal,
        notFound: false,
        timedOut,
      });
    });

    if (options.input !== undefined) child.stdin?.write(options.input);
    child.stdin?.end();
  });
}

async function runToolCommand(
  command: string,
  args: string[],
  options: { cwd?: string; input?: string; timeoutMs?: number } = {}
): Promise<ToolExecResult> {
  return runExecCommand(command, args, {
    cwd: options.cwd,
    input: options.input,
    timeoutMs: options.timeoutMs,
    stdio: 'pipe',
    shell: false,
    maxOutputBytes: 512 * 1024,
  });
}

function getTerminalKey(terminal: vscode.Terminal): string {
  return String(terminal.processId || terminal.name);
}

function appendTerminalData(terminal: vscode.Terminal, data: string) {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  if (!cfg.get<boolean>('terminalCapture', true)) return;
  const maxChars = cfg.get<number>('terminalCaptureMaxChars', 12000);
  const key = getTerminalKey(terminal);
  const current = terminalBuffers.get(key) || '';
  const next = (current + data).slice(-maxChars);
  terminalBuffers.set(key, next);
  liveTerminalText = (liveTerminalText + data).slice(-4000);
  if (liveTerminalPostTimer) {
    liveTerminalPostPending = true;
  } else {
    postToOpenViews({ type: 'terminalLive', text: liveTerminalText });
    liveTerminalPostTimer = setTimeout(() => {
      liveTerminalPostTimer = null;
      if (liveTerminalPostPending) {
        liveTerminalPostPending = false;
        postToOpenViews({ type: 'terminalLive', text: liveTerminalText });
      }
    }, 100);
  }

  const autoEnabled = cfg.get<boolean>('terminalAutoSummary', true);
  if (autoEnabled && terminalErrorPattern.test(data)) {
    const cooldown = cfg.get<number>('terminalAutoCooldownMs', 15000);
    const now = Date.now();
    if (now - lastAutoSummaryAt < cooldown) return;
    if (terminalAutoTimer) clearTimeout(terminalAutoTimer);
    terminalAutoTimer = setTimeout(async () => {
      lastAutoSummaryAt = Date.now();
      await summarizeTerminal(true);
    }, 1200);
  }
}

function registerTerminalCapture(context: vscode.ExtensionContext) {
  context.subscriptions.push(
    vscode.window.onDidCloseTerminal((terminal) => {
      terminalBuffers.delete(getTerminalKey(terminal));
    })
  );

  const windowAny = vscode.window as any;
  let captureEnabled = false;

  const onDidStartExecution = windowAny.onDidStartTerminalShellExecution;
  if (typeof onDidStartExecution === 'function') {
    captureEnabled = true;
    context.subscriptions.push(
      onDidStartExecution.call(vscode.window, (event: any) => {
        const terminal = event?.terminal as vscode.Terminal | undefined;
        const raw = event?.execution?.commandLine;
        const command = String(raw?.value ?? raw ?? '').trim();
        if (!terminal || !command) return;
        appendTerminalData(terminal, `\n$ ${command}\n`);
      })
    );
  }

  const onDidEndExecution = windowAny.onDidEndTerminalShellExecution;
  if (typeof onDidEndExecution === 'function') {
    captureEnabled = true;
    context.subscriptions.push(
      onDidEndExecution.call(vscode.window, (event: any) => {
        const terminal = event?.terminal as vscode.Terminal | undefined;
        if (!terminal) return;
        const exitCode = Number(event?.exitCode);
        if (Number.isFinite(exitCode)) {
          const statusLine = exitCode === 0
            ? `[exit ${exitCode}]`
            : `[error] command exited with code ${exitCode}`;
          appendTerminalData(terminal, `${statusLine}\n`);
          return;
        }
        appendTerminalData(terminal, '[command finished]\n');
      })
    );
  }

  try {
    const onDidWrite = windowAny.onDidWriteTerminalData;
    if (typeof onDidWrite === 'function') {
      captureEnabled = true;
      context.subscriptions.push(
        onDidWrite.call(vscode.window, (event: { terminal: vscode.Terminal; data: string }) => {
          appendTerminalData(event.terminal, event.data);
        })
      );
      outputChannel?.appendLine('[ErrPilot] Terminal capture enabled (raw stream + shell integration).');
      return;
    }
  } catch (error: any) {
    const message = error?.message || String(error);
    outputChannel?.appendLine(`[ErrPilot] Raw terminal stream unavailable: ${message}`);
  }

  if (captureEnabled) {
    outputChannel?.appendLine('[ErrPilot] Terminal capture enabled (shell integration events).');
  } else {
    outputChannel?.appendLine('[ErrPilot] Terminal capture unavailable in this VS Code build.');
  }
}

async function summarizeTerminal(auto = false) {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const notify = cfg.get<boolean>('terminalAutoNotify', true);
  const terminal = vscode.window.activeTerminal;
  const key = terminal ? getTerminalKey(terminal) : Array.from(terminalBuffers.keys()).pop();
  if (!key) {
    void vscode.window.showWarningMessage('No terminal output captured yet.');
    return;
  }
  const buffer = terminalBuffers.get(key) || '';
  if (!buffer.trim()) {
    void vscode.window.showWarningMessage('Terminal buffer is empty.');
    return;
  }
  setStatus('Summarizing terminal output...');
  try {
    await withAnalysisLock(async () => {
      const prevCwd = process.cwd();
      const runCwd = getRunCwd();
      if (runCwd) process.chdir(runCwd);
      try {
        const options = buildEngineOptions();
        logProviderMeta('terminal summary', options);
        const result = await analyzeErrorDetailed(buffer, { ...options, noSpinner: true, highlight: false, extraContext: 'Summarize the terminal output, highlight key errors, and suggest fixes.' });
        lastTerminalSummary = result.raw || result.formatted || '';
        postToOpenViews({ type: 'terminal', text: lastTerminalSummary });
        setStatus('Done');
        const panel = ErrPilotPanel.getCurrent();
        if (panel) recordRun(panel, 'Terminal Summary', 'Done');
        if (auto && notify) {
          void vscode.window.showInformationMessage('ErrPilot auto-summary ready from terminal output.');
        }
      } finally {
        if (runCwd) process.chdir(prevCwd);
      }
    });
  } catch (err: any) {
    setStatus('Failed');
    void vscode.window.showErrorMessage(err?.message || 'ErrPilot failed.');
  }
}

async function rerunSignature(signature: string, mode: 'analyze' | 'fix') {
  const entry = recentRunDetails.find((item) => item.signature === signature);
  if (!entry || !entry.sample) {
    void vscode.window.showWarningMessage('No stored sample for this signature.');
    return;
  }
  const panel = ErrPilotPanel.getCurrent() || ErrPilotPanel.createOrShow(extensionContext || ({} as vscode.ExtensionContext), buildWebviewDeps());
  const cwd = entry.filePath ? getRunCwd(entry.filePath) : getRunCwd();
  setStatus(mode === 'fix' ? 'Generating fix...' : 'Re-analyzing...');
  const start = Date.now();
  const steps: Array<{ label: string; ms: number }> = [];
  steps.push({ label: 'Collect input', ms: 0 });
  postToOpenViews({ type: 'steps', text: formatSteps(steps) });
  try {
    if (mode === 'fix') {
      const result = await runErrpilotFix(entry.sample, cwd);
      const diff = extractDiff(result.raw);
      const baseDir = cwd;
      lastDiff = diff ? { text: diff, baseDir } : null;
      steps.push({ label: 'Run provider', ms: Date.now() - start });
      steps.push({ label: 'Render output', ms: Date.now() - start });
      postToOpenViews({ type: 'steps', text: formatSteps(steps) });
      postToOpenViews({
        ...withFixSafety({ type: 'result', text: result.formatted, diff: diff || 'No diff found.', diffFiles: parsePatchBlocks(diff || '', getFileStats) }, result.raw),
        ...buildInsightsPayload(result.meta),
      });
      setStatus('Done');
      recordRun(panel, 'Signature Fix', 'Done');
    } else {
      const result = await runErrpilot(entry.sample, cwd);
      const diff = extractDiff(result.raw);
      steps.push({ label: 'Run provider', ms: Date.now() - start });
      steps.push({ label: 'Render output', ms: Date.now() - start });
      postToOpenViews({ type: 'steps', text: formatSteps(steps) });
      postToOpenViews({
        ...withFixSafety({ type: 'result', text: result.raw, diff: diff || 'No diff found.', diffFiles: parsePatchBlocks(diff || '', getFileStats) }, result.raw),
        ...buildInsightsPayload(result.meta),
      });
      setStatus('Done');
      recordRun(panel, 'Signature Analyze', 'Done');
    }
  } catch (err: any) {
    setStatus('Failed');
    void vscode.window.showErrorMessage(err?.message || 'ErrPilot failed.');
  }
}

async function previewSignature(signature: string) {
  const entry = recentRunDetails.find((item) => item.signature === signature);
  if (!entry || !entry.sample) {
    void vscode.window.showWarningMessage('No stored sample for this signature.');
    return;
  }
  const cwd = entry.filePath ? getRunCwd(entry.filePath) : getRunCwd();
  setStatus('Generating preview...');
  try {
    const cached = getSignatureCache(signature);
    const ttlOk = cached && Date.now() - cached.createdAt < 30 * 60 * 1000;
    if (cached && !ttlOk) {
      signatureDiffCache.delete(signature);
      schedulePersistSignatureState();
    }
    let diff = ttlOk ? cached?.diff || null : null;
    let formatted = '';
    if (!diff) {
      const result = await runErrpilotFix(entry.sample, cwd);
      diff = extractDiff(result.raw);
      formatted = result.formatted;
      if (diff) setSignatureCache(signature, { diff, baseDir: cwd, createdAt: Date.now() });
    }
    if (diff) {
      lastDiff = { text: diff, baseDir: cwd };
      if (formatted) {
        postToOpenViews({
          ...withFixSafety({ type: 'result', text: formatted, diff, diffFiles: parsePatchBlocks(diff, getFileStats) }, formatted),
          ...buildInsightsPayload({}),
        });
      }
      await showDiffPreview(diff, cwd, entry.filePath);
    } else {
      void vscode.window.showWarningMessage('No diff found for this signature.');
    }
  } catch (err: any) {
    setStatus('Failed');
    void vscode.window.showErrorMessage(err?.message || 'ErrPilot failed.');
  }
}

function clearSignatureCache(signature: string) {
  if (!signature) return;
  signatureDiffCache.delete(signature);
  schedulePersistSignatureState();
  postToOpenViews({ type: 'signatures', items: enrichSignatureCache(recentRunDetails) });
  void vscode.window.showInformationMessage(`Cleared cache for ${signature}`);
}

async function applySignatureFix(signature: string) {
  const entry = recentRunDetails.find((item) => item.signature === signature);
  if (!entry || !entry.sample) {
    void vscode.window.showWarningMessage('No stored sample for this signature.');
    return;
  }
  const confirm = await vscode.window.showWarningMessage(`Apply fix for ${signature}?`, 'Apply', 'Cancel');
  if (confirm !== 'Apply') return;
  const cwd = entry.filePath ? getRunCwd(entry.filePath) : getRunCwd();
  const cached = getSignatureCache(signature);
  const ttlOk = cached && Date.now() - cached.createdAt < 30 * 60 * 1000;
  if (cached && !ttlOk) {
    signatureDiffCache.delete(signature);
    schedulePersistSignatureState();
  }
  let diff = ttlOk ? cached?.diff || null : null;
  if (!diff) {
    const result = await runErrpilotFix(entry.sample, cwd);
    diff = extractDiff(result.raw);
    if (diff) setSignatureCache(signature, { diff, baseDir: cwd, createdAt: Date.now() });
  }
  if (!diff) {
    void vscode.window.showWarningMessage('No diff found for this signature.');
    return;
  }
  lastDiff = { text: diff, baseDir: cwd };
  await applyPatchToWorkspace(diff);
}

async function previewAndApplySignature(signature: string) {
  const entry = recentRunDetails.find((item) => item.signature === signature);
  if (!entry || !entry.sample) {
    void vscode.window.showWarningMessage('No stored sample for this signature.');
    return;
  }
  const cwd = entry.filePath ? getRunCwd(entry.filePath) : getRunCwd();
  const cached = getSignatureCache(signature);
  const ttlOk = cached && Date.now() - cached.createdAt < 30 * 60 * 1000;
  if (cached && !ttlOk) {
    signatureDiffCache.delete(signature);
    schedulePersistSignatureState();
  }
  let diff = ttlOk ? cached?.diff || null : null;
  let formatted = '';
  if (!diff) {
    const result = await runErrpilotFix(entry.sample, cwd);
    diff = extractDiff(result.raw);
    formatted = result.formatted;
    if (diff) setSignatureCache(signature, { diff, baseDir: cwd, createdAt: Date.now() });
  }
  if (!diff) {
    void vscode.window.showWarningMessage('No diff found for this signature.');
    return;
  }
  lastDiff = { text: diff, baseDir: cwd };
  if (formatted) {
    postToOpenViews({
      ...withFixSafety({ type: 'result', text: formatted, diff, diffFiles: parsePatchBlocks(diff, getFileStats) }, formatted),
      ...buildInsightsPayload({}),
    });
  }
  await showDiffPreview(diff, cwd, entry.filePath);
  const confirm = await vscode.window.showWarningMessage(`Apply fix for ${signature}?`, 'Apply', 'Cancel');
  if (confirm !== 'Apply') return;
  await applyPatchToWorkspace(diff);
}

async function openSignatureFile(filePath: string, line?: number) {
  if (!filePath) return;
  const abs = path.isAbsolute(filePath) ? filePath : path.join(getWorkspaceRoot() || '', filePath);
  if (!fs.existsSync(abs)) {
    void vscode.window.showWarningMessage('File not found.');
    return;
  }
  const doc = await vscode.workspace.openTextDocument(abs);
  const editor = await vscode.window.showTextDocument(doc, { preview: false });
  if (line && Number.isFinite(line)) {
    const pos = new vscode.Position(Math.max(0, line - 1), 0);
    editor.selection = new vscode.Selection(pos, pos);
    editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
  }
}

async function runFixProject() {
  const root = getWorkspaceRoot();
  if (!root) {
    void vscode.window.showErrorMessage('Open a workspace folder first.');
    return;
  }
  const goal = await vscode.window.showInputBox({
    prompt: 'Describe the goal for project fix',
    value: 'Review the project and propose minimal fixes.',
  });
  const panel = ErrPilotPanel.getCurrent() || ErrPilotPanel.createOrShow(extensionContext || ({} as vscode.ExtensionContext), buildWebviewDeps());
  setStatus('Collecting project context...');
  const context = await buildPwdContext({ baseDir: root, files: [], dirs: [], discover: true, options: { maxFiles: 20 } });
  const detection = detectLanguage(context.detectionText || '');
  const analysisOptions = {
    ...buildEngineOptions(),
    extraContext: context.contextText,
    languageHint: detection.language !== 'unknown' ? detection : undefined,
  };
  logProviderMeta('fix project', analysisOptions);
  setStatus('Generating project fix...');
  const result = await withAnalysisLock(() => analyzeFixDetailed(goal || 'Review the project and propose minimal fixes.', { ...analysisOptions, noSpinner: true, highlight: false }));
  const diff = extractDiff(result.raw);
  lastDiff = diff ? { text: diff, baseDir: root } : null;
  postToOpenViews({
    ...withFixSafety({ type: 'result', text: result.formatted, diff: diff || 'No diff found.', diffFiles: parsePatchBlocks(diff || '', getFileStats) }, result.raw),
    ...buildInsightsPayload(result.meta),
  });
  recordRun(panel, 'Fix Project', 'Done');
}

async function runFixPwd() {
  const root = getWorkspaceRoot() || getRunCwd();
  if (!root) {
    void vscode.window.showErrorMessage('Open a file or folder first.');
    return;
  }
  const files = await vscode.window.showOpenDialog({
    canSelectMany: true,
    openLabel: 'Select Files',
    canSelectFiles: true,
    canSelectFolders: false,
  });
  const dirs = await vscode.window.showOpenDialog({
    canSelectMany: true,
    openLabel: 'Select Folders',
    canSelectFiles: false,
    canSelectFolders: true,
  });
  const discover = await vscode.window.showQuickPick(['yes', 'no'], { placeHolder: 'Auto-discover files?' });
  const goal = await vscode.window.showInputBox({
    prompt: 'Describe the goal for fix',
    value: 'Review the provided code and fix the most likely bugs.',
  });

  const panel = ErrPilotPanel.getCurrent() || ErrPilotPanel.createOrShow(extensionContext || ({} as vscode.ExtensionContext), buildWebviewDeps());
  setStatus('Collecting context...');
  const context = await buildPwdContext({
    baseDir: root,
    files: (files || []).map((f) => f.fsPath),
    dirs: (dirs || []).map((d) => d.fsPath),
    discover: discover === 'yes',
    options: { maxFiles: 20 },
  });
  const detection = detectLanguage(context.detectionText || '');
  const analysisOptions = {
    ...buildEngineOptions(),
    extraContext: context.contextText,
    languageHint: detection.language !== 'unknown' ? detection : undefined,
  };
  logProviderMeta('fix pwd', analysisOptions);
  setStatus('Generating fix...');
  const result = await withAnalysisLock(() => analyzeFixDetailed(goal || 'Review the provided code and fix the most likely bugs.', { ...analysisOptions, noSpinner: true, highlight: false }));
  const diff = extractDiff(result.raw);
  lastDiff = diff ? { text: diff, baseDir: root } : null;
  postToOpenViews({
    ...withFixSafety({ type: 'result', text: result.formatted, diff: diff || 'No diff found.', diffFiles: parsePatchBlocks(diff || '', getFileStats) }, result.raw),
    ...buildInsightsPayload(result.meta),
  });
  recordRun(panel, 'Fix PWD', 'Done');
}

async function runBatchSummary() {
  const picks = await vscode.window.showOpenDialog({
    canSelectMany: true,
    openLabel: 'Select Log Files',
    canSelectFiles: true,
    canSelectFolders: false,
    filters: { Logs: ['log', 'txt'], All: ['*'] },
  });
  if (!picks || picks.length === 0) return;
  const inputRows: Array<{ source: string; text: string }> = [];
  for (const pick of picks) {
    inputRows.push({ source: pick.fsPath, text: fs.readFileSync(pick.fsPath, 'utf8') });
  }
  const parsedBatch = extractBatchFromInputs(inputRows, {
    maxBlocks: 40,
    maxLinesPerBlock: 80,
    command: 'batchSummary',
    mode: 'analyze',
    source: 'vscode',
  });
  const blocks = parsedBatch.blocks;
  if (blocks.length === 0) {
    void vscode.window.showWarningMessage('No error blocks found.');
    return;
  }
  const panel = ErrPilotPanel.getCurrent() || ErrPilotPanel.createOrShow(extensionContext || ({} as vscode.ExtensionContext), buildWebviewDeps());
  setStatus('Summarizing logs...');
  const summaryPrompt = `Summarize these error logs. Group by root cause, list counts and top fixes:\\n\\n${blocks.map((b, i) => `#${i + 1}\\n${b}`).join('\\n\\n')}`;
  const options = buildEngineOptions();
  logProviderMeta('batch summary', options);
  const result = await withAnalysisLock(() => analyzeErrorDetailed(summaryPrompt, { ...options, noSpinner: true, highlight: false }));
  const batchSummary = parsedBatch.summary || {};
  const report = [
    `Batch parser: ${batchSummary.totalBlocks || 0} block(s) from ${batchSummary.totalInputs || 0} input(s) • avg lines/block ${Number(batchSummary.avgLinesPerBlock || 0).toFixed(2)}`,
    '',
    result.raw,
  ].join('\n');
  postToOpenViews({ type: 'result', text: report, diff: 'No diff found.', diffFiles: [], ...buildInsightsPayload(result.meta) });
  recordRun(panel, 'Batch Summary', 'Done');
}

async function runPilotStartFromLog() {
  const pick = await vscode.window.showOpenDialog({
    canSelectMany: false,
    canSelectFiles: true,
    canSelectFolders: false,
    openLabel: 'Ingest Runtime Log',
    filters: { Logs: ['log', 'txt'], All: ['*'] },
  });
  if (!pick || pick.length === 0) return;

  const logPath = pick[0].fsPath;
  const workspaceRoot = getRunCwd(logPath) || getWorkspaceRoot() || process.cwd();
  const text = fs.readFileSync(logPath, 'utf8');
  const semantic = getPilotSemanticOptions();
  let events = analyzeRuntimeText(text, {
    source: logPath,
    maxBlocks: 50,
  });
  if (semantic.enabled) {
    events = await enrichRuntimeEventsEmbeddings(events, {
      workspaceRoot,
      providerConfig: resolveProviderConfig(buildEngineOptions()),
      embeddingModel: semantic.embeddingModel,
      cacheTtlHours: semantic.cacheTtlHours,
      cacheMax: semantic.cacheMax,
      providerEmbeddings: semantic.providerEmbeddings,
      semanticMergeThreshold: semantic.semanticMergeThreshold,
      lexicalMergeThreshold: semantic.lexicalMergeThreshold,
      embeddingMergeThreshold: semantic.embeddingMergeThreshold,
    });
  }
  const result = ingestRuntimeEvents(events, {
    workspaceRoot,
    groupingMode: semantic.enabled ? 'semantic' : 'signature',
    semantic: {
      semanticMergeThreshold: semantic.semanticMergeThreshold,
      lexicalMergeThreshold: semantic.lexicalMergeThreshold,
      embeddingMergeThreshold: semantic.embeddingMergeThreshold,
    },
  });
  const clusters = getRuntimeClusterStats({ workspaceRoot, limit: 5 });

  const panel = ErrPilotPanel.getCurrent() || ErrPilotPanel.createOrShow(extensionContext || ({} as vscode.ExtensionContext), buildWebviewDeps());
  const lines = [
    `Pilot ingest completed for ${path.basename(logPath)}`,
    `Workspace: ${workspaceRoot}`,
    `Ingested events: ${result.ingested || 0}`,
    '',
    'Top Runtime Clusters:',
    ...(clusters.length > 0
      ? clusters.map((cluster: any, idx: number) => `${idx + 1}. [${cluster.severity || 'warning'}] ${cluster.message || 'unknown'} (${cluster.count || 0})`)
      : ['No clusters yet.']),
  ];
  postToOpenViews({ type: 'result', text: lines.join('\n'), diff: 'No diff found.', diffFiles: [], ...buildInsightsPayload({}) });
  postPilotSnapshot(workspaceRoot);
  setStatus('Pilot ingest complete');
  recordRun(panel, `Pilot Start (${path.basename(logPath)})`, 'Done');
}

async function runPilotTailFromWorkspace() {
  const workspaceRoot = getRunCwd() || getWorkspaceRoot() || process.cwd();
  const events = getRuntimeEvents({ workspaceRoot, limit: 20 });
  const clusters = getRuntimeClusterStats({ workspaceRoot, limit: 10 });
  const panel = ErrPilotPanel.getCurrent() || ErrPilotPanel.createOrShow(extensionContext || ({} as vscode.ExtensionContext), buildWebviewDeps());
  if (events.length === 0) {
    postToOpenViews({ type: 'result', text: 'No runtime events found. Run Pilot Start first.', diff: 'No diff found.', diffFiles: [], ...buildInsightsPayload({}) });
    return;
  }
  if (clusters.length > 0) {
    const lines = [
      `Live Incident Feed (${clusters.length} groups)`,
      `Workspace: ${workspaceRoot}`,
      '',
      ...clusters.map((cluster: any) => {
        const hint = (cluster.suggestion || '').split('\n')[0] || 'No fix hint yet';
        const confidence = runtimeIncidentConfidence(cluster);
        return `• [${cluster.severity || 'warning'}] ${cluster.rootCause || cluster.message || 'Runtime error'} (${cluster.count || 0}) [conf ${confidence.toFixed(2)}]\n  fix: ${hint}`;
      }),
    ];
    postToOpenViews({ type: 'result', text: lines.join('\n'), diff: 'No diff found.', diffFiles: [], ...buildInsightsPayload({}) });
    postPilotSnapshot(workspaceRoot);
    setStatus('Pilot tail ready');
    recordRun(panel, 'Pilot Tail', 'Done');
    return;
  }
  const lines = [
    `Runtime Tail (${events.length})`,
    `Workspace: ${workspaceRoot}`,
    '',
    ...events.map((event: any) => {
      const loc = event.location?.file ? ` (${event.location.file}:${event.location.line || '?'})` : '';
      return `• [${event.severity || 'warning'}] ${event.message || 'Runtime error'}${loc}\n  ${event.source || 'unknown'} • ${event.ts || ''}`;
    }),
  ];
  postToOpenViews({ type: 'result', text: lines.join('\n'), diff: 'No diff found.', diffFiles: [], ...buildInsightsPayload({}) });
  postPilotSnapshot(workspaceRoot);
  setStatus('Pilot tail ready');
  recordRun(panel, 'Pilot Tail', 'Done');
}

function runtimeIncidentConfidence(item: any): number {
  const root = String(item?.rootCause || '');
  if (!root || /not yet classified/i.test(root)) return 0.46;
  if (item?.severity === 'critical') return 0.74;
  if (item?.severity === 'error') return 0.82;
  return 0.7;
}

function stopPilotTailLive() {
  if (livePilotWatcher) {
    livePilotWatcher.close();
    livePilotWatcher = null;
  }
  if (livePilotDebounce) {
    clearTimeout(livePilotDebounce);
    livePilotDebounce = null;
  }
  livePilotPath = null;
  livePilotCursor = 0;
}

async function startPilotTailLive(logPath: string) {
  stopPilotTailLive();
  livePilotPath = logPath;
  const workspaceRoot = getRunCwd(logPath) || getWorkspaceRoot() || process.cwd();
  const panel = ErrPilotPanel.getCurrent() || ErrPilotPanel.createOrShow(extensionContext || ({} as vscode.ExtensionContext), buildWebviewDeps());
  const semantic = getPilotSemanticOptions();
  try {
    const initial = fs.readFileSync(logPath, 'utf8');
    livePilotCursor = initial.length;
  } catch {
    livePilotCursor = 0;
  }

  const processChunk = async () => {
    if (!livePilotPath) return;
    let buffer = '';
    try {
      buffer = fs.readFileSync(livePilotPath, 'utf8');
    } catch {
      return;
    }
    const start = buffer.length < livePilotCursor ? 0 : livePilotCursor;
    const chunk = buffer.slice(start);
    livePilotCursor = buffer.length;
    if (chunk.trim()) {
      let events = analyzeRuntimeText(chunk, {
        source: livePilotPath,
        maxBlocks: 25,
      });
      if (semantic.enabled) {
        events = await enrichRuntimeEventsEmbeddings(events, {
          workspaceRoot,
          providerConfig: resolveProviderConfig(buildEngineOptions()),
          embeddingModel: semantic.embeddingModel,
          cacheTtlHours: semantic.cacheTtlHours,
          cacheMax: semantic.cacheMax,
          providerEmbeddings: semantic.providerEmbeddings,
          semanticMergeThreshold: semantic.semanticMergeThreshold,
          lexicalMergeThreshold: semantic.lexicalMergeThreshold,
          embeddingMergeThreshold: semantic.embeddingMergeThreshold,
        });
      }
      ingestRuntimeEvents(events, {
        workspaceRoot,
        groupingMode: semantic.enabled ? 'semantic' : 'signature',
        semantic: {
          semanticMergeThreshold: semantic.semanticMergeThreshold,
          lexicalMergeThreshold: semantic.lexicalMergeThreshold,
          embeddingMergeThreshold: semantic.embeddingMergeThreshold,
        },
      });
    }
    const clusters = getRuntimeClusterStats({ workspaceRoot, limit: 10 });
    const lines = [
      `Live Incident Feed (${clusters.length} groups)`,
      `Source: ${path.basename(logPath)}`,
      '',
      ...(clusters.length > 0
        ? clusters.map((cluster: any) => {
            const hint = (cluster.suggestion || '').split('\n')[0] || 'No fix hint yet';
            const confidence = runtimeIncidentConfidence(cluster);
            return `• [${cluster.severity || 'warning'}] ${cluster.rootCause || cluster.message || 'Runtime error'} (${cluster.count || 0}) [conf ${confidence.toFixed(2)}]\n  fix: ${hint}`;
          })
        : ['No grouped incidents yet.']),
    ];
    postToOpenViews({ type: 'result', text: lines.join('\n'), diff: 'No diff found.', diffFiles: [], ...buildInsightsPayload({}) });
    postPilotSnapshot(workspaceRoot);
    recordRun(panel, `Pilot Tail Live (${path.basename(logPath)})`, 'Running');
  };

  await processChunk();
  try {
    livePilotWatcher = fs.watch(logPath, () => {
      if (livePilotDebounce) clearTimeout(livePilotDebounce);
      livePilotDebounce = setTimeout(() => {
        void processChunk();
      }, 250);
    });
    livePilotWatcher.on('error', (err) => {
      void vscode.window.showErrorMessage(`Pilot tail watcher error: ${err.message}`);
    });
  } catch (err: any) {
    void vscode.window.showErrorMessage(`Cannot watch ${logPath}: ${err?.message || 'unknown error'}`);
    return;
  }
  setStatus(`Pilot tail live: watching ${path.basename(logPath)}`);
}

async function runPilotExplainLastError(options: { ai?: boolean; whyConfidence?: boolean } = {}) {
  const workspaceRoot = getRunCwd() || getWorkspaceRoot() || process.cwd();
  const event = getLastRuntimeEvent({ workspaceRoot });
  if (!event) {
    void vscode.window.showWarningMessage('No runtime event found. Run Pilot Start first.');
    return;
  }
  const lines = [
    `Runtime Error: ${event.message || 'unknown'}`,
    '',
    `Root Cause: ${event.rootCause || 'Unknown'}`,
    `Suggested Fix: ${event.suggestion || 'No suggestion available.'}`,
  ];
  if (options.ai && event.block) {
    try {
      const analysis = await withAnalysisLock(() => analyzeErrorDetailed(event.block, { ...buildEngineOptions(), noSpinner: true, highlight: false }));
      const sections = parseStructuredResponse(analysis.raw || '');
      lines.push('', `AI Root Cause: ${(sections.why_happened || sections.what_happened || '').split('\n')[0] || 'Unknown'}`);
      if (options.whyConfidence && analysis.meta?.analysisConfidence) {
        const reason = analysis.meta.analysisConfidence?.calibration?.reason || 'No calibration reason captured.';
        lines.push(`Confidence: ${analysis.meta.analysisConfidence?.score ?? 'n/a'} (${analysis.meta.analysisConfidence?.level || 'unknown'})`);
        lines.push(`Why confidence changed: ${reason}`);
      }
    } catch {
      // Best effort; keep heuristic explanation.
    }
  }
  if (event.location?.file) {
    lines.push('', `Location: ${event.location.file}:${event.location.line || '?'}${event.location.col ? `:${event.location.col}` : ''}`);
  }
  postToOpenViews({ type: 'result', text: lines.join('\n'), diff: 'No diff found.', diffFiles: [], ...buildInsightsPayload({}) });
  postPilotSnapshot(workspaceRoot);
  setStatus('Pilot explain ready');
}

function listRuntimeEventsChrono(workspaceRoot: string, limit = 5000): any[] {
  const events = getRuntimeEvents({ workspaceRoot, limit: Math.max(50, Number(limit) || 5000) });
  return [...events].reverse();
}

function findRuntimeEventById(workspaceRoot: string, incidentId: string): any | null {
  const events = listRuntimeEventsChrono(workspaceRoot, 5000);
  return events.find((item: any) => item?.id === incidentId) || null;
}

function summarizeRuntimeSpikes(events: any[]): Array<{ hour: string; count: number }> {
  const buckets = new Map<string, number>();
  for (const event of events) {
    const ts = String(event?.ts || '');
    const bucket = ts.length >= 13 ? `${ts.slice(0, 13)}:00:00Z` : 'unknown';
    buckets.set(bucket, (buckets.get(bucket) || 0) + 1);
  }
  const windows = [...buckets.entries()].map(([hour, count]) => ({ hour, count })).sort((a, b) => b.count - a.count);
  if (!windows.length) return [];
  const avg = windows.reduce((acc, item) => acc + item.count, 0) / windows.length;
  return windows.filter((item) => item.count >= Math.max(2, Math.ceil(avg * 1.8))).slice(0, 5);
}

function buildIncidentScope(target: any, allEvents: any[]) {
  if (!target) {
    return { related: [], firstSeen: '', lastSeen: '' };
  }
  const semanticKey = buildSemanticClusterKey(target.rootCause || target.message || target.block || '');
  const related = (Array.isArray(allEvents) ? allEvents : []).filter((item: any) => (
    item.id === target.id
    || item.fingerprint === target.fingerprint
    || buildSemanticClusterKey(item.rootCause || item.message || item.block || '') === semanticKey
  )).sort((a: any, b: any) => String(a.ts || '').localeCompare(String(b.ts || '')));
  const firstSeen = related[0]?.ts || target.ts || '';
  const lastSeen = related[related.length - 1]?.ts || target.ts || '';
  return { related, firstSeen, lastSeen };
}

async function collectDeployHints(firstSeen: string, lastSeen: string): Promise<Array<{ sha: string; ts: string; subject: string }>> {
  const args = ['log', '--pretty=format:%h|%ad|%s', '--date=iso'];
  if (firstSeen) args.push(`--since=${firstSeen}`);
  if (lastSeen) args.push(`--until=${lastSeen}`);
  args.push('-n', '6');
  const run = await runExecCommand('git', args, {
    cwd: getRunCwd() || getWorkspaceRoot() || process.cwd(),
    timeoutMs: 5000,
  });
  if (run.exitCode !== 0 || !(run.stdout || '').trim()) return [];
  return String(run.stdout || '')
    .split('\n')
    .map((line) => {
      const [sha = '', ts = '', ...rest] = line.split('|');
      return { sha: sha.trim(), ts: ts.trim(), subject: rest.join('|').trim() };
    })
    .filter((item) => item.sha && item.subject);
}

async function buildIncidentTimelinePayload(
  incidentId: string,
  workspaceRoot: string,
  options: { sloTarget?: number; sloWindowHours?: number } = {},
) {
  const target = findRuntimeEventById(workspaceRoot, incidentId);
  if (!target) throw new Error(`Incident id not found: ${incidentId}`);
  const events = listRuntimeEventsChrono(workspaceRoot, 5000);
  const scope = buildIncidentScope(target, events);
  const related = scope.related;
  const firstSeen = scope.firstSeen;
  const lastSeen = scope.lastSeen;
  const spikes = summarizeRuntimeSpikes(related);
  const sourceSet = new Set<string>();
  const fileSet = new Set<string>();
  const severityRank: Record<string, number> = { warning: 1, error: 2, critical: 3 };
  let highest = 'warning';
  for (const event of related) {
    sourceSet.add(String(event.source || 'unknown'));
    if (event.location?.file) fileSet.add(String(event.location.file));
    if ((severityRank[event.severity] || 0) > (severityRank[highest] || 0)) highest = event.severity;
  }
  const impact = computeIncidentImpactScore({
    occurrences: related.length,
    highestSeverity: highest,
    spikes,
    blastRadius: { sources: sourceSet.size, files: fileSet.size },
  });
  const slo = computeRuntimeSloSignal(related, {
    target: Number(options.sloTarget || 99.9),
    windowHours: Math.max(1, Number(options.sloWindowHours || 24)),
  });
  return {
    incidentId,
    firstSeen,
    lastSeen,
    occurrences: related.length,
    spikes,
    deployHints: await collectDeployHints(firstSeen, lastSeen),
    blastRadius: {
      sources: sourceSet.size,
      files: fileSet.size,
      highestSeverity: highest,
      uniqueSources: [...sourceSet].slice(0, 20),
      touchedFiles: [...fileSet].slice(0, 20),
    },
    rootCause: target.rootCause || '',
    suggestion: target.suggestion || '',
    impact,
    slo,
    target,
  };
}

async function runRuntimeTimelineFromWorkspace() {
  try {
  const incidentId = await vscode.window.showInputBox({
    prompt: 'Incident ID for timeline',
    placeHolder: '1761234567890-ab12cd',
  });
  if (!incidentId) return;
  const workspaceRoot = getRunCwd() || getWorkspaceRoot() || process.cwd();
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const timeline = await buildIncidentTimelinePayload(incidentId, workspaceRoot, {
    sloTarget: Number(cfg.get('runtimeSloTarget', 99.9)),
    sloWindowHours: Number(cfg.get('runtimeSloWindowHours', 24)),
  });
  const lines = [
    `Incident Timeline: ${incidentId}`,
    `First Seen: ${timeline.firstSeen || 'n/a'}`,
    `Last Seen: ${timeline.lastSeen || 'n/a'}`,
    `Occurrences: ${timeline.occurrences}`,
    `Blast Radius: ${timeline.blastRadius.sources} source(s), ${timeline.blastRadius.files} file(s), highest=${timeline.blastRadius.highestSeverity}`,
    `Impact Score: ${timeline.impact?.score ?? 0} (${timeline.impact?.level || 'low'})`,
    `SLO Burn: ${timeline.slo?.burnRate ?? 0} (target ${timeline.slo?.targetPct ?? 99.9}% • ${timeline.slo?.status || 'unknown'})`,
    '',
    'Frequency Spikes:',
    ...(timeline.spikes.length ? timeline.spikes.map((item: any) => `- ${item.hour}: ${item.count}`) : ['- none detected']),
    '',
    'Deploy Correlation Hints:',
    ...(timeline.deployHints.length ? timeline.deployHints.map((item: any) => `- ${item.sha} ${item.ts} ${item.subject}`) : ['- none found']),
  ];
  postToOpenViews({ type: 'result', text: lines.join('\n'), diff: 'No diff found.', diffFiles: [], ...buildInsightsPayload({}) });
  setStatus('Timeline ready');
  void vscode.window.showInformationMessage(`Incident timeline ready for ${incidentId}.`);
  } catch (err: any) {
    setStatus('Timeline failed');
    void vscode.window.showErrorMessage(err?.message || 'Timeline generation failed.');
  }
}

async function runRuntimeIntelFromWorkspace() {
  const incidentRaw = await vscode.window.showInputBox({
    prompt: 'Incident ID (optional, blank uses latest runtime event)',
    placeHolder: '1761234567890-ab12cd',
    value: '',
  });
  if (incidentRaw === undefined) return;
  const memoryQueryRaw = await vscode.window.showInputBox({
    prompt: 'Memory query override (optional)',
    placeHolder: 'TypeError undefined is not a function',
    value: '',
  });
  if (memoryQueryRaw === undefined) return;

  const workspaceRoot = getRunCwd() || getWorkspaceRoot() || process.cwd();
  const allEvents = listRuntimeEventsChrono(workspaceRoot, 5000);
  if (!allEvents.length) {
    void vscode.window.showWarningMessage('No runtime events found. Run Pilot Start or Pilot Tail first.');
    return;
  }

  const incidentId = String(incidentRaw || '').trim();
  const target = incidentId
    ? findRuntimeEventById(workspaceRoot, incidentId)
    : allEvents[allEvents.length - 1];
  if (!target) {
    void vscode.window.showErrorMessage(`Incident id not found: ${incidentId}`);
    return;
  }

  const scope = buildIncidentScope(target, allEvents);
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const query = String(memoryQueryRaw || target.message || target.rootCause || '').trim();
  const memoryTopK = Math.max(1, Number(cfg.get<number>('memoryTopK', 5) || 5));
  const memoryEnv = String(cfg.get<string>('memoryEnvironment', 'auto') || 'auto');
  const hits = query
    ? await searchSimilarFixes(query, {
      rootDir: workspaceRoot,
      topK: memoryTopK,
      environment: memoryEnv,
      mode: 'fix',
    })
    : [];
  const stats = getTeamMemoryStats({ rootDir: workspaceRoot });
  const snapshot = computeRuntimeIntelSnapshot({
    events: allEvents,
    relatedEvents: scope.related,
    query,
    hits,
    stats,
    sloTarget: Number(cfg.get<number>('runtimeSloTarget', 99.9)),
    sloWindowHours: Number(cfg.get<number>('runtimeSloWindowHours', 24)),
    incident: target,
  });

  const lines = [
    `Runtime Intel Snapshot: ${snapshot.incidentId || 'latest'}`,
    `Scope: ${snapshot.scopeSize}/${snapshot.totalEvents} event(s)`,
    `SLO Burn: ${snapshot.slo?.burnRate ?? 0} (target ${snapshot.slo?.targetPct ?? 99.9}% • ${snapshot.slo?.status || 'unknown'})`,
    `Impact Score: ${snapshot.impact?.score ?? 0} (${snapshot.impact?.level || 'low'})`,
    `Blast Radius: ${snapshot.blastRadius?.sources ?? 0} source(s), ${snapshot.blastRadius?.files ?? 0} file(s), highest=${snapshot.blastRadius?.highestSeverity || 'warning'}`,
    '',
    'Frequency Spikes:',
    ...((snapshot.spikes || []).length
      ? (snapshot.spikes || []).map((item: any) => `- ${item.hour}: ${item.count}`)
      : ['- none detected']),
    '',
    `Memory Acceptance: ${Math.round(Number(stats.acceptanceRate || 0) * 100)}% (${stats.accepted || 0}/${stats.total || 0})`,
    ...(hits.length
      ? [
        '',
        'Top Memory Matches:',
        ...hits.slice(0, 3).map((item: any, idx: number) => {
          const source = item.sourcePlatform && item.sourceId ? ` ${item.sourcePlatform}/${item.sourceId}` : '';
          return `${idx + 1}. [${item.outcome}] score=${item.score}${source} ${item.signature || '(no signature)'}`;
        }),
      ]
      : []),
    ...((snapshot.recommendations || []).length
      ? [
        '',
        'Recommendations:',
        ...(snapshot.recommendations || []).map((item: string) => `- ${item}`),
      ]
      : []),
  ];
  postToOpenViews({ type: 'result', text: lines.join('\n'), diff: 'No diff found.', diffFiles: [], ...buildInsightsPayload({}) });
  setStatus('Runtime intel ready');
}

async function runPatchPreviewVerification({
  diffBody = '',
  verifyCommand = '',
  verifyTimeoutSec = 300,
  workspaceRoot = process.cwd(),
}: {
  diffBody: string;
  verifyCommand: string;
  verifyTimeoutSec: number;
  workspaceRoot: string;
}) {
  const command = String(verifyCommand || '').trim();
  if (!command) {
    return { enabled: false, status: 'skipped', reason: 'No verification command configured.' };
  }
  if (!String(diffBody || '').trim()) {
    return { enabled: true, status: 'skipped', reason: 'No diff body generated for preview.' };
  }
  const timeoutMs = Math.max(1, Math.floor(Number(verifyTimeoutSec) || 300)) * 1000;
  const touched = getTouchedDiffPaths(diffBody, { command: 'patch', mode: 'fix', source: 'vscode' });
  const rollbackState = captureRollbackSnapshot(touched, { baseDir: workspaceRoot, command: 'patch', mode: 'fix', source: 'vscode' });
  let applyCheck: any = { ok: false, status: 'not-run', output: '' };
  let validate: any = { ok: false, status: 'not-run', exitCode: null, output: '' };
  try {
    const applyRun = await runExecCommand('git', ['apply', '--whitespace=nowarn', '-'], {
      cwd: workspaceRoot,
      input: `${String(diffBody || '').trim()}\n`,
      timeoutMs: 15000,
    });
    applyCheck = {
      ok: Number(applyRun.exitCode) === 0,
      status: Number(applyRun.exitCode) === 0 ? 'ok' : 'failed',
      output: String(applyRun.stderr || applyRun.stdout || '').trim(),
    };
    if (Number(applyRun.exitCode) !== 0) {
      return {
        enabled: true,
        status: 'apply-failed',
        verifyCommand: command,
        timeoutSec: Math.floor(timeoutMs / 1000),
        applyCheck,
        validate,
      };
    }
    const validateRun = await runExecCommand(command, [], {
      shell: false,
      cwd: workspaceRoot,
      timeoutMs,
      maxOutputBytes: 1024 * 1024,
    });
    const timedOut = Boolean(validateRun.timedOut);
    const status = timedOut ? 'timeout' : Number(validateRun.exitCode) === 0 ? 'passed' : 'failed';
    validate = {
      ok: Number(validateRun.exitCode) === 0 && !timedOut,
      status,
      exitCode: validateRun.exitCode,
      output: String(validateRun.stdout || validateRun.stderr || '').trim(),
    };
    return {
      enabled: true,
      status,
      verifyCommand: command,
      timeoutSec: Math.floor(timeoutMs / 1000),
      applyCheck,
      validate,
    };
  } finally {
    restoreRollbackSnapshot(rollbackState, { unstage: false, command: 'patch', mode: 'fix', source: 'vscode' });
  }
}

function normalizeDiffIntelInput(raw = ''): string {
  const text = String(raw || '').trim();
  if (!text) return '';
  if (text.includes('```diff')) {
    return text.split('```diff')[1].split('```')[0].trim();
  }
  if (text.startsWith('```') && text.endsWith('```')) {
    return text.slice(3, -3).trim();
  }
  return text;
}

async function runDiffIntelSnapshotFromEditor() {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage('Open a diff or patch text before running Diff Intel.');
    return;
  }
  const selected = editor.selection && !editor.selection.isEmpty ? editor.document.getText(editor.selection) : '';
  const source = selected || editor.document.getText();
  const normalized = normalizeDiffIntelInput(source);
  if (!normalized) {
    void vscode.window.showWarningMessage('No diff content found in the current editor.');
    return;
  }
  const intel = buildDiffIntelligence(normalized);
  const report = formatDiffIntelligenceReport(intel, { risk: 'all', top: 12 });
  void vscode.commands.executeCommand('workbench.view.extension.errpilot');
  postToOpenViews({
    type: 'result',
    text: report,
    diff: normalized,
    diffFiles: parsePatchBlocks(normalized, getFileStats),
    diffIntelligence: intel,
    confidence: null,
    confidenceReason: '',
  });
  setStatus('Diff intel snapshot ready');
}

async function runPatchPreviewFromIncident() {
  const incidentId = await vscode.window.showInputBox({
    prompt: 'Incident ID for patch preview',
    placeHolder: '1761234567890-ab12cd',
  });
  if (!incidentId) return;
  const workspaceRoot = getRunCwd() || getWorkspaceRoot() || process.cwd();
  const event = findRuntimeEventById(workspaceRoot, incidentId);
  if (!event?.block) {
    void vscode.window.showWarningMessage(`Incident id not found: ${incidentId}`);
    return;
  }
  const result = await withAnalysisLock(() => analyzeFixDetailed(event.block, { ...buildEngineOptions(), noSpinner: true, highlight: false }));
  const diff = extractDiff(result.raw || '');
  const diffBody = diff ? diff.split('\n').slice(1).join('\n').trim() : '';
  const intel = diffBody ? buildDiffIntelligence(diffBody) : { summary: { totalHunks: 0, highRisk: 0, mediumRisk: 0, lowRisk: 0 }, hotspots: [] };
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const verify = await runPatchPreviewVerification({
    diffBody,
    verifyCommand: String(cfg.get('patchPreviewVerifyCommand', '')),
    verifyTimeoutSec: Number(cfg.get('patchPreviewVerifyTimeout', 300)),
    workspaceRoot,
  });
  const touchedFiles = diffBody
    ? getTouchedDiffPaths(diffBody, { command: 'patch', mode: 'fix', source: 'vscode', record: false })
    : [];
  const rollbackLines = [
    '1. Save patch artifact from this preview output.',
    '2. Apply patch in feature branch and run validate command.',
    '3. Rollback with `git apply -R <patch-file>` if validation fails.',
    '4. Restore only touched files if worktree has unrelated edits.',
  ];
  const text = [
    `Patch Preview: ${incidentId}`,
    `Message: ${event.message || ''}`,
    `Root Cause: ${event.rootCause || 'Unknown'}`,
    '',
    `Risk Summary: hunks=${intel.summary.totalHunks}, high=${intel.summary.highRisk}, medium=${intel.summary.mediumRisk}, low=${intel.summary.lowRisk}`,
    ...(intel.hotspots || []).slice(0, 8).map((item: any) => `- [${item.risk}] ${item.filePath || item.file || 'unknown'}:${item.startLine || item.line || '?'} ${item.summary || ''}`),
    '',
    'Rollback Plan:',
    ...rollbackLines,
    ...(touchedFiles.length ? [`Touched files: ${touchedFiles.join(', ')}`] : []),
    '',
    'Verification:',
    ...(verify.enabled
      ? [
        `Command: ${verify.verifyCommand}`,
        `Status: ${verify.status}`,
        ...(verify.validate?.exitCode !== null && verify.validate?.exitCode !== undefined ? [`Exit Code: ${verify.validate.exitCode}`] : []),
        ...(verify.validate?.output ? [String(verify.validate.output).slice(0, 700)] : []),
      ]
      : ['Disabled (set errpilot.patchPreviewVerifyCommand to enable).']),
  ].join('\n');
  postToOpenViews({
    ...withFixSafety({ type: 'result', text, diff: diff || 'No diff found.', diffFiles: parsePatchBlocks(diff || '', getFileStats) }, result.raw),
    ...buildInsightsPayload(result.meta),
  });
  setStatus('Patch preview ready');
}

async function runMemorySuggestFromWorkspace() {
  const query = await vscode.window.showInputBox({
    prompt: 'Error text for memory suggestions',
    placeHolder: 'TypeError: undefined is not a function',
  });
  if (!query) return;
  const workspaceRoot = getRunCwd() || getWorkspaceRoot() || process.cwd();
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const memoryTopK = Number(cfg.get<number>('memoryTopK', 5));
  const memoryEnv = String(cfg.get<string>('memoryEnvironment', 'auto') || 'auto');
  const memoryCustomPaths = cfg.get<string[]>('memoryCustomPaths') || [];
  const hits = await searchSimilarFixes(query, {
    rootDir: workspaceRoot,
    topK: Number.isFinite(memoryTopK) && memoryTopK > 0 ? memoryTopK : 5,
    mode: 'fix',
    environment: memoryEnv,
    customPaths: memoryCustomPaths,
  });
  const stats = getTeamMemoryStats({ rootDir: workspaceRoot, customPaths: memoryCustomPaths });
  const sources = detectMemorySources({ rootDir: workspaceRoot, customPaths: memoryCustomPaths });
  const recommendations = buildMemoryRecommendations({ query, hits, stats });
  const lines = [
    `Memory Suggestions`,
    `Query: ${query}`,
    `Team acceptance: ${Math.round((stats.acceptanceRate || 0) * 100)}% (${stats.accepted}/${stats.total || 0})`,
    `Environment: ${memoryEnv}`,
    '',
    ...(hits.length
      ? hits.map((item: any, idx: number) => {
        const source = item.sourcePlatform && item.sourceId ? ` ${item.sourcePlatform}/${item.sourceId}` : '';
        return `${idx + 1}. [${item.outcome}] score=${item.score}${source} ${item.signature || '(no signature)'}${item.summary ? `\n   ${String(item.summary).slice(0, 180)}` : ''}`;
      })
      : ['No similar past fixes found.']),
    ...(sources.length
      ? ['', 'Memory Sources:', ...sources.map((source: any) => `- ${source.platform}: ${source.path} (${source.exists ? `${source.entryCount || 0} entries` : 'missing'})`)]
      : []),
    ...(recommendations.length ? ['', 'Learning Recommendations:', ...recommendations.map((item: string) => `- ${item}`)] : []),
  ];
  postToOpenViews({ type: 'result', text: lines.join('\n'), diff: 'No diff found.', diffFiles: [], ...buildInsightsPayload({}) });
  setStatus('Memory suggestions ready');
}

async function runShareIncidentReportFromWorkspace() {
  const incidentId = await vscode.window.showInputBox({
    prompt: 'Incident ID to export report',
    placeHolder: '1761234567890-ab12cd',
  });
  if (!incidentId) return;
  const workspaceRoot = getRunCwd() || getWorkspaceRoot() || process.cwd();
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const timeline = await buildIncidentTimelinePayload(incidentId, workspaceRoot, {
    sloTarget: Number(cfg.get('runtimeSloTarget', 99.9)),
    sloWindowHours: Number(cfg.get('runtimeSloWindowHours', 24)),
  });
  const event = timeline.target || {};
  const provider = cfg.get('provider', 'unknown');
  const model = cfg.get('model') || cfg.get(`${provider}Model`) || 'default';
  const version = extensionContext?.extension?.packageJSON?.version || 'unknown';
  const vscodeVersion = vscode.version;

  let report = [
    '# ErrPilot Incident Report',
    '',
    `- Incident ID: ${incidentId}`,
    `- Severity: ${event.severity || 'warning'}`,
    `- First Seen: ${timeline.firstSeen || 'n/a'}`,
    `- Last Seen: ${timeline.lastSeen || 'n/a'}`,
    `- Occurrences: ${timeline.occurrences}`,
    `- Provider: ${provider} (${model})`,
    `- ErrPilot: v${version}`,
    `- VS Code: v${vscodeVersion}`,
    '',
    '## Root Cause',
    '',
    timeline.rootCause || 'Unknown',
    '',
    '## One-Line Fix Plan',
    '',
    timeline.suggestion || 'No fix suggestion available.',
    '',
    '## Blast Radius',
    '',
    `- Sources: ${timeline.blastRadius.sources}`,
    `- Files: ${timeline.blastRadius.files}`,
    `- Highest Severity: ${timeline.blastRadius.highestSeverity}`,
    '',
    '## Error Snippet',
    '',
    '```',
    String(event.block || '').slice(0, 2400),
    '```',
    '',
  ].join('\n');
  report = report
    .replace(/\b(?:sk|rk|pk|ghp|xoxb|xoxp|AKIA|AIza)[A-Za-z0-9_\-]{8,}\b/g, '[REDACTED_SECRET]')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[REDACTED_IP]');
  const outFile = path.join(workspaceRoot, '.errpilot', 'shares', `incident-${incidentId}.md`);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, report, 'utf8');
  await vscode.commands.executeCommand('vscode.open', vscode.Uri.file(outFile));
  postToOpenViews({ type: 'result', text: `Incident report exported:\n${outFile}`, diff: 'No diff found.', diffFiles: [], ...buildInsightsPayload({}) });
  setStatus('Incident report exported');
}

async function resolvePowerShellShell(): Promise<string | null> {
  if (process.platform !== 'win32') return null;
  const whichPwsh = await runExecCommand('where', ['pwsh'], { timeoutMs: 3000 });
  if (!whichPwsh.notFound && whichPwsh.exitCode === 0) return 'pwsh';
  const whichPowershell = await runExecCommand('where', ['powershell'], { timeoutMs: 3000 });
  if (!whichPowershell.notFound && whichPowershell.exitCode === 0) return 'powershell';
  return null;
}

async function commandExists(command: string): Promise<boolean> {
  const lookup = process.platform === 'win32' ? 'where' : 'which';
  const run = await runExecCommand(lookup, [command], { timeoutMs: 3000 });
  return !run.notFound && run.exitCode === 0;
}

async function listAttachableWorkspaceProcesses(workspaceRoot: string, limit = 30): Promise<Array<{ pid: number; command: string }>> {
  if (process.platform === 'win32') {
    const shell = await resolvePowerShellShell();
    if (!shell) return [];
    const script = [
      'Get-CimInstance Win32_Process |',
      'Select-Object ProcessId,CommandLine |',
      'ForEach-Object {',
      '$cmd=$_.CommandLine;',
      'if($null -eq $cmd){$cmd=""};',
      'Write-Output ("{0}|{1}" -f $_.ProcessId, $cmd)',
      '}',
    ].join(' ');
    const run = await runExecCommand(shell, ['-NoProfile', '-Command', script], { timeoutMs: 10000 });
    if (run.exitCode !== 0) return [];
    const root = path.resolve(workspaceRoot).replace(/\//g, '\\').toLowerCase();
    return String(run.stdout || '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const idx = line.indexOf('|');
        if (idx <= 0) return null;
        const pid = Number(line.slice(0, idx).trim());
        const command = line.slice(idx + 1).trim();
        return { pid, command };
      })
      .filter((item): item is { pid: number; command: string } => Boolean(item && item.pid && item.command))
      .filter((item) => item.command.replace(/\//g, '\\').toLowerCase().includes(root))
      .filter((item) => !/errpilot(\.js)?\b/i.test(item.command))
      .sort((a, b) => b.pid - a.pid)
      .slice(0, Math.max(1, limit));
  }
  const run = await runExecCommand('ps', ['-ax', '-o', 'pid=,command='], { timeoutMs: 8000 });
  if (run.exitCode !== 0) return [];
  const root = path.resolve(workspaceRoot);
  return String(run.stdout || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.match(/^(\d+)\s+(.+)$/);
      if (!parts) return null;
      return { pid: Number(parts[1]), command: parts[2] };
    })
    .filter((item): item is { pid: number; command: string } => Boolean(item && item.pid && item.command))
    .filter((item) => item.command.includes(root))
    .filter((item) => !/errpilot(\.js)?\b/.test(item.command))
    .sort((a, b) => b.pid - a.pid)
    .slice(0, Math.max(1, limit));
}

async function buildAttachCommandForPid(pid: number, tailLines = 200): Promise<{ cmd: string; args: string[]; label: string } | null> {
  const hasJournalctl = process.platform === 'linux' ? await commandExists('journalctl') : false;
  const hasLog = process.platform === 'darwin' ? await commandExists('log') : false;
  if (hasJournalctl) {
    return {
      cmd: 'journalctl',
      args: ['-n', String(Math.max(1, Number(tailLines) || 200)), '-f', '--no-pager', `_PID=${pid}`],
      label: 'journald',
    };
  }
  if (hasLog) {
    return {
      cmd: 'log',
      args: ['stream', '--style', 'compact', '--process', String(pid), '--level', 'debug'],
      label: 'macos-log',
    };
  }
  if (process.platform === 'win32') {
    const shell = await resolvePowerShellShell();
    if (!shell) return null;
    const script = [
      `$pidTarget=${Number(pid)};`,
      '$last=0;',
      'while($true){',
      '$events=Get-WinEvent -LogName Application -MaxEvents 200 -ErrorAction SilentlyContinue |',
      'Where-Object { (($_.ProcessId -eq $pidTarget) -or ($_.Message -match ("pid[:= ]*" + $pidTarget))) -and ($_.RecordId -gt $last) } |',
      'Sort-Object RecordId;',
      'foreach($e in $events){',
      '$last=[Math]::Max($last,[int64]$e.RecordId);',
      '$msg=($e.Message -replace "[\\r\\n]+"," ").Trim();',
      'Write-Output ("{0} [{1}] {2}" -f $e.TimeCreated.ToString("o"), $e.LevelDisplayName, $msg);',
      '}',
      'Start-Sleep -Seconds 2;',
      '}',
    ].join('');
    return {
      cmd: shell,
      args: ['-NoProfile', '-Command', script],
      label: 'windows-eventlog',
    };
  }
  return null;
}

function stopPilotAttachProcess() {
  if (liveAttachProcess) {
    try { liveAttachProcess.kill('SIGTERM'); } catch { /* ignore */ }
    liveAttachProcess = null;
  }
  liveAttachBuffer = '';
  liveAttachTargetPid = null;
}

async function runPilotAttachProcessFromWorkspace(options: { autoPatch?: boolean } = {}) {
  const workspaceRoot = getRunCwd() || getWorkspaceRoot() || process.cwd();
  const candidates = await listAttachableWorkspaceProcesses(workspaceRoot, 40);
  if (!candidates.length) {
    void vscode.window.showWarningMessage('No running workspace processes detected for attach.');
    return;
  }
  const pick = await vscode.window.showQuickPick(
    candidates.map((item) => ({
      label: `pid ${item.pid}`,
      description: item.command.slice(0, 140),
      pid: item.pid,
    })),
    { placeHolder: 'Select a running process to attach' },
  );
  if (!pick) return;
  const attachSpec = await buildAttachCommandForPid(pick.pid, 200);
  if (!attachSpec) {
    void vscode.window.showErrorMessage('No supported process-log attach backend found on this OS.');
    return;
  }

  stopPilotAttachProcess();
  liveAttachTargetPid = pick.pid;
  setPilotState({
    running: true,
    pid: process.pid,
    startedAt: new Date().toISOString(),
    sources: [`attach:pid:${pick.pid}`],
    mode: 'process-attach',
    attachment: {
      targetPid: pick.pid,
      backend: attachSpec.label,
      workspaceRoot,
    },
  }, { workspaceRoot });
  setStatus(`Attach: pid ${pick.pid} (${attachSpec.label})`);

  const semantic = getPilotSemanticOptions();
  const autoPatchSeen = new Map<string, number>();
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const validateCommand = String(cfg.get<string>('selfHealValidateCommand', '') || '').trim();
  const autoPatchPolicy = getAttachAutopatchPolicy();
  const autoPatchEnabled = Boolean(options.autoPatch);
  if (autoPatchEnabled && !validateCommand) {
    void vscode.window.showWarningMessage('Attach autopatch requires errpilot.selfHealValidateCommand.');
  }
  if (autoPatchEnabled) {
    postToOpenViews({
      type: 'status',
      text: `Attach autopatch policy=${autoPatchPolicy.profile} maxLines=${autoPatchPolicy.maxLines} maxAttempts=${autoPatchPolicy.maxAttempts} minConfidence=${autoPatchPolicy.minConfidence.toFixed(2)}`,
    });
  }
  liveAttachProcess = spawn(attachSpec.cmd, attachSpec.args, {
    cwd: workspaceRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const consumeChunk = async (chunk: Buffer | string) => {
    if (!liveAttachProcess || !liveAttachTargetPid) return;
    liveAttachBuffer += String(chunk || '');
    const parts = liveAttachBuffer.split('\n');
    liveAttachBuffer = parts.pop() || '';
    const text = parts.join('\n').trim();
    if (!text) return;
    let events = analyzeRuntimeText(text, {
      source: `attach:pid:${liveAttachTargetPid}`,
      maxBlocks: 25,
    });
    if (!events.length) return;
    const options = buildEngineOptions();
    const enriched = [];
    for (const event of events.slice(0, 3)) {
      let next = { ...event };
      try {
        const analysis = await withAnalysisLock(() => analyzeErrorDetailed(event.block, { ...options, noSpinner: true, highlight: false }));
        const sections = parseStructuredResponse(analysis.raw || '');
        const root = (sections.why_happened || sections.what_happened || '').split('\n')[0];
        const fix = (sections.how_to_fix || sections.suggested_fix || '').split('\n')[0];
        if (root) next.rootCause = root;
        if (fix) next.suggestion = fix;
      } catch {
        // Keep heuristic fields on failure.
      }
      enriched.push(next);
    }
    if (events.length > enriched.length) {
      enriched.push(...events.slice(enriched.length));
    }
    events = enriched;
    if (semantic.enabled) {
      events = await enrichRuntimeEventsEmbeddings(events, {
        workspaceRoot,
        providerConfig: resolveProviderConfig(buildEngineOptions()),
        embeddingModel: semantic.embeddingModel,
        cacheTtlHours: semantic.cacheTtlHours,
        cacheMax: semantic.cacheMax,
        providerEmbeddings: semantic.providerEmbeddings,
        semanticMergeThreshold: semantic.semanticMergeThreshold,
        lexicalMergeThreshold: semantic.lexicalMergeThreshold,
        embeddingMergeThreshold: semantic.embeddingMergeThreshold,
      });
    }
    ingestRuntimeEvents(events, {
      workspaceRoot,
      groupingMode: semantic.enabled ? 'semantic' : 'signature',
      semantic: {
        semanticMergeThreshold: semantic.semanticMergeThreshold,
        lexicalMergeThreshold: semantic.lexicalMergeThreshold,
        embeddingMergeThreshold: semantic.embeddingMergeThreshold,
      },
    });
    if (autoPatchEnabled && validateCommand) {
      for (const event of events.slice(0, 2)) {
        const key = String(event.fingerprint || event.id || '');
        const used = Number(autoPatchSeen.get(key) || 0);
        if (used >= autoPatchPolicy.maxAttempts) continue;
        autoPatchSeen.set(key, used + 1);
        try {
          const fixResult = await runErrpilotFix(event.block || event.message || '', workspaceRoot);
          const confidenceScore = Number(fixResult?.meta?.analysisConfidence?.score);
          if (Number.isFinite(confidenceScore) && confidenceScore < autoPatchPolicy.minConfidence) {
            postToOpenViews({
              type: 'status',
              text: `Attach autopatch skipped (${key}): confidence ${confidenceScore.toFixed(2)} below ${autoPatchPolicy.minConfidence.toFixed(2)}.`,
            });
            continue;
          }
          const diff = extractDiff(fixResult.raw || '');
          if (!diff) continue;
          const changed = countDiffChangedLines(diff);
          if (changed > autoPatchPolicy.maxLines) {
            postToOpenViews({ type: 'status', text: `Attach autopatch skipped (${key}): ${changed} lines exceeds cap ${autoPatchPolicy.maxLines}.` });
            continue;
          }
          const { applied, snapshots } = applyDiffWithSnapshots(diff, workspaceRoot);
          if (!applied) continue;
          const validation = await runExecCommand(validateCommand, [], {
            shell: false,
            cwd: workspaceRoot,
            stdio: 'inherit',
          });
          if (Number(validation.exitCode) !== 0) {
            restoreSnapshots(snapshots);
            postToOpenViews({ type: 'status', text: `Attach autopatch rollback (${key}): validation failed.` });
            continue;
          }
          postToOpenViews({ type: 'status', text: `Attach autopatch applied (${key}) and validated.` });
        } catch {
          // Best effort autopatch path.
        }
      }
    }
    const clusters = getRuntimeClusterStats({ workspaceRoot, limit: 8 });
    const lines = [
      `Attach Feed: pid ${liveAttachTargetPid} (${attachSpec.label})`,
      '',
      ...(clusters.length
        ? clusters.map((cluster: any) => {
            const hint = (cluster.suggestion || '').split('\n')[0] || 'No fix hint yet';
            const confidence = runtimeIncidentConfidence(cluster);
            return `• [${cluster.severity || 'warning'}] ${cluster.rootCause || cluster.message || 'Runtime error'} (${cluster.count || 0}) [conf ${confidence.toFixed(2)}]\n  fix: ${hint}`;
          })
        : ['No grouped incidents yet.']),
    ];
    postToOpenViews({ type: 'result', text: lines.join('\n'), diff: 'No diff found.', diffFiles: [], ...buildInsightsPayload({}) });
    postPilotSnapshot(workspaceRoot);
  };

  liveAttachProcess.stdout?.on('data', (chunk: Buffer) => { void consumeChunk(chunk); });
  liveAttachProcess.stderr?.on('data', (chunk: Buffer) => { void consumeChunk(chunk); });
  liveAttachProcess.on('close', () => {
    setPilotState({ running: false, pid: null }, { workspaceRoot });
    setStatus('Attach stopped');
    stopPilotAttachProcess();
  });

  void vscode.window.showInformationMessage(`Attached to process ${pick.pid}.`);
}

async function runPilotCiCheckFromLogs() {
  const picks = await vscode.window.showOpenDialog({
    canSelectMany: true,
    canSelectFiles: true,
    canSelectFolders: false,
    openLabel: 'Select Log Files for CI Check',
    filters: { Logs: ['log', 'txt'], All: ['*'] },
  });
  if (!picks || picks.length === 0) return;

  const workspaceRoot = getRunCwd(picks[0].fsPath) || getWorkspaceRoot() || process.cwd();
  const semantic = getPilotSemanticOptions();
  const thresholdPick = await vscode.window.showQuickPick(['critical', 'error', 'warning'], {
    placeHolder: 'Severity threshold',
  });
  const threshold = thresholdPick || 'critical';
  const ciAdapter = resolveCiAdapter({ enabled: true });
  const levelOrder: Record<string, number> = { warning: 0, error: 1, critical: 2 };
  const thresholdRank = levelOrder[threshold] ?? 2;
  const known = getKnownFingerprintSet({ workspaceRoot });

  const findings: Array<{ severity: string; recurring: boolean; fail: boolean; block: string }> = [];
  const blocksByFile: string[] = [];
  for (const item of picks) {
    const text = fs.readFileSync(item.fsPath, 'utf8');
    blocksByFile.push(text);
    const blocks = extractErrorBlocks(text, { maxBlocks: 100, maxLinesPerBlock: 120 });
    for (const block of blocks) {
      const severity = classifySeverity(block);
      const recurring = known.has(buildRuntimeFingerprint(block));
      const fail = (levelOrder[severity] ?? 0) >= thresholdRank || recurring;
      findings.push({ severity, recurring, fail, block });
    }
  }
  let runtimeEvents = analyzeRuntimeText(blocksByFile.join('\n\n'), {
    source: 'vscode-ci-check',
    maxBlocks: 100,
  });
  if (semantic.enabled) {
    runtimeEvents = await enrichRuntimeEventsEmbeddings(runtimeEvents, {
      workspaceRoot,
      providerConfig: resolveProviderConfig(buildEngineOptions()),
      embeddingModel: semantic.embeddingModel,
      cacheTtlHours: semantic.cacheTtlHours,
      cacheMax: semantic.cacheMax,
      providerEmbeddings: semantic.providerEmbeddings,
      semanticMergeThreshold: semantic.semanticMergeThreshold,
      lexicalMergeThreshold: semantic.lexicalMergeThreshold,
      embeddingMergeThreshold: semantic.embeddingMergeThreshold,
    });
  }
  ingestRuntimeEvents(runtimeEvents, {
    workspaceRoot,
    groupingMode: semantic.enabled ? 'semantic' : 'signature',
    semantic: {
      semanticMergeThreshold: semantic.semanticMergeThreshold,
      lexicalMergeThreshold: semantic.lexicalMergeThreshold,
      embeddingMergeThreshold: semantic.embeddingMergeThreshold,
    },
  });
  const failing = findings.filter((item) => item.fail);
  const recurring = findings.filter((item) => item.recurring);

  const lines = [
    'Pilot CI Check',
    `Threshold: ${threshold}`,
    `Emitter: ${ciAdapter.provider}`,
    buildCiRuntimeStatusLine(ciAdapter.runtime),
    `Findings: ${findings.length}`,
    `Failing: ${failing.length}`,
    `Recurring: ${recurring.length}`,
    '',
    ...failing.slice(0, 10).map((item, idx) => `${idx + 1}. [${item.severity}] ${item.block.split('\n')[0]}${item.recurring ? ' [KNOWN-PATTERN]' : ''}`),
  ];
  postToOpenViews({ type: 'result', text: lines.join('\n'), diff: 'No diff found.', diffFiles: [], ...buildInsightsPayload({}) });
  postPilotSnapshot(workspaceRoot);
  setStatus(failing.length ? `Pilot ci-check failed (${ciAdapter.provider})` : `Pilot ci-check passed (${ciAdapter.provider})`);
  if (failing.length) {
    void vscode.window.showWarningMessage(`Pilot ci-check (${ciAdapter.provider}) found ${failing.length} failing issue(s).`);
  } else {
    void vscode.window.showInformationMessage(`Pilot ci-check passed (${ciAdapter.provider}).`);
  }
}

async function runFromIncidentUrl() {
  const input = await vscode.window.showInputBox({
    prompt: 'Incident URL or local JSON/log path',
    placeHolder: 'https://sentry.io/api/... or ./incident.json',
  });
  if (!input) return;
  const panel = ErrPilotPanel.getCurrent() || ErrPilotPanel.createOrShow(extensionContext || ({} as vscode.ExtensionContext), buildWebviewDeps());
  setStatus('Loading incident...');
  const startedAt = Date.now();
  try {
    const incident = await loadIncidentInput(input, {
      command: 'incident',
      mode: 'fix',
      source: 'vscode',
    });
    const extra = buildFailingTestFirstPrompt(incident);
    const options = buildEngineOptions();
    const result = await withAnalysisLock(() => analyzeFixDetailed(incident.errorText || incident.raw, {
      ...options,
      extraContext: extra,
      noSpinner: true,
      highlight: false,
    }));
    const diff = extractDiff(result.raw);
    recordIncidentEvent({
      stage: 'fix',
      command: 'incident',
      mode: 'fix',
      source: 'vscode',
      sourceType: incident.sourceType || 'unknown',
      payloadFormat: incident.payloadFormat || 'unknown',
      provider: result.meta?.provider || options.provider || 'unknown',
      model: result.meta?.model || options.model || 'unknown',
      severity: incident.severity || 'unknown',
      rawChars: String(incident.raw || '').length,
      errorChars: String(incident.errorText || '').length,
      errorLines: String(incident.errorText || '').split('\n').filter(Boolean).length,
      incidentId: incident.incidentId || '',
      hasPayload: Boolean(incident.payload),
      hasErrorText: Boolean(incident.errorText),
      confidenceScore: result.meta?.analysisConfidence?.score,
      diffDetected: Boolean(diff),
      success: true,
      latencyMs: Date.now() - startedAt,
    });
    lastDiff = diff ? { text: diff, baseDir: getRunCwd() } : null;
    postToOpenViews({
      ...withFixSafety({ type: 'result', text: result.formatted, diff: diff || 'No diff found.', diffFiles: parsePatchBlocks(diff || '', getFileStats) }, result.raw),
      ...buildInsightsPayload(result.meta),
      incident: {
        source: incident.source,
      },
    });
    recordRun(panel, 'Incident Fix', 'Done');
    setStatus('Incident analysis complete');
  } catch (err: any) {
    recordIncidentEvent({
      stage: 'fix',
      command: 'incident',
      mode: 'fix',
      source: 'vscode',
      sourceType: /^https?:\/\//i.test(String(input || '')) ? 'url' : 'unknown',
      success: false,
      error: err?.message || String(err),
      latencyMs: Date.now() - startedAt,
    });
    setStatus('Incident analysis failed');
    void vscode.window.showErrorMessage(err?.message || 'Failed to process incident.');
  }
}

async function runEvalBenchFromWorkspace() {
  const picks = await vscode.window.showOpenDialog({
    canSelectMany: false,
    canSelectFiles: true,
    canSelectFolders: false,
    openLabel: 'Select eval corpus JSON',
    filters: { JSON: ['json'] },
  });
  if (!picks || picks.length === 0) return;
  const modePick = await vscode.window.showQuickPick(['analyze', 'fix'], { placeHolder: 'Eval mode' });
  const mode = modePick === 'fix' ? 'fix' : 'analyze';
  const profilePick = await vscode.window.showQuickPick(['standard', 'quick', 'exhaustive'], { placeHolder: 'Eval profile' });
  if (!profilePick) return;
  const environmentPick = await vscode.window.showQuickPick(['auto', 'dev', 'prod'], { placeHolder: 'Eval environment' });
  if (!environmentPick) return;
  const variantRaw = await vscode.window.showInputBox({
    prompt: 'Optional variants (comma/newline separated): name=provider:model',
    placeHolder: 'fast=openai:gpt-4o-mini, quality=anthropic:claude-sonnet-4-20250514',
  });
  const variants = String(variantRaw || '')
    .split(/[\n,]/)
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => parseVariantSpec(item));
  const rootDir = getRunCwd(picks[0].fsPath) || getWorkspaceRoot() || process.cwd();
  setStatus('Running eval bench...');
  try {
    const report = await runEvalBench({
      corpusFile: picks[0].fsPath,
      mode,
      options: buildEngineOptions(),
      variants,
      profile: profilePick,
      environment: environmentPick,
      rootDir,
      persist: true,
    });
    if (extensionContext) {
      await extensionContext.workspaceState.update('errpilot.evalReport', report);
    }
    postToOpenViews({
      type: 'diagnostics:data',
      report: formatEvalReportForDiagnostics(report),
      checkerStatus: buildDiagnosticsCheckerStatusLine(),
    });
    setStatus('Eval bench complete');
    void vscode.window.showInformationMessage(`Eval complete. Winner: ${report.winner?.name || 'n/a'}`);
  } catch (err: any) {
    setStatus('Eval bench failed');
    void vscode.window.showErrorMessage(err?.message || 'Eval bench failed.');
  }
}

function formatEvalReportForDiagnostics(report: any): string {
  const env = report?.environment || {};
  const variants = Array.isArray(report?.variants) ? report.variants : [];
  const lines = [
    `Eval Mode: ${report?.mode || 'analyze'}`,
    `Profile: ${report?.profile || 'standard'}`,
    `Environment: ${env.resolved || 'dev'} (${env.reason || 'default-dev'})`,
    `Corpus Size: ${Number(report?.corpusSize || 0)} (executed ${Number(report?.executedCases || 0)})`,
    `Duration: ${Number(report?.durationMs || 0)}ms`,
    report?.reportPath ? `Report Path: ${report.reportPath}` : '',
    '',
  ].filter(Boolean);
  variants.forEach((variant: any, idx: number) => {
    const score = Number(variant?.score || 0).toFixed(3);
    const passPct = Math.round(Number(variant?.passRate || 0) * 100);
    lines.push(`${idx + 1}. ${variant?.name || 'variant'} -> score ${score} • pass ${passPct}% • ${Number(variant?.durationMs || 0)}ms`);
  });
  if (report?.winner?.name) {
    lines.push('', `Winner: ${report.winner.name} (${Number(report.winner.score || 0).toFixed(3)})`);
  }
  return lines.join('\n');
}

async function runEvalReportFromWorkspace() {
  const rootDir = getRunCwd() || getWorkspaceRoot() || process.cwd();
  const action = await vscode.window.showQuickPick(
    [
      { label: 'Latest', value: 'latest' as const, description: 'Load most recent persisted eval report' },
      { label: 'Pick Report ID', value: 'pick' as const, description: 'Choose from recent persisted reports' },
      { label: 'Last In-Memory', value: 'memory' as const, description: 'Use last report stored in workspace state' },
    ],
    { placeHolder: 'Eval report source' }
  );
  if (!action) return;
  setStatus('Loading eval report...');
  try {
    let report: any = null;
    if (action.value === 'memory') {
      report = extensionContext?.workspaceState.get<any>('errpilot.evalReport') || null;
      if (!report) {
        throw new Error('No in-memory eval report found. Run Eval Bench first.');
      }
    } else if (action.value === 'pick') {
      const reports = listEvalReports({ rootDir, limit: 20 });
      if (!reports.length) {
        throw new Error('No persisted eval reports found. Run Eval Bench first.');
      }
      const picked = await vscode.window.showQuickPick(
        reports.map((item: any) => ({
          label: String(item.id || ''),
          description: `${item.mode || 'analyze'}/${item.profile || 'standard'} • score ${Number(item.score || 0).toFixed(3)} • pass ${Math.round(Number(item.passRate || 0) * 100)}%`,
          detail: String(item.path || ''),
        })),
        { placeHolder: 'Select eval report id' }
      );
      if (!picked) return;
      report = loadEvalReport({ rootDir, timestamp: picked.label, last: false });
    } else {
      report = loadEvalReport({ rootDir, last: true });
    }
    if (extensionContext) {
      await extensionContext.workspaceState.update('errpilot.evalReport', report);
    }
    postToOpenViews({
      type: 'diagnostics:data',
      report: formatEvalReportForDiagnostics(report),
      checkerStatus: buildDiagnosticsCheckerStatusLine(),
    });
    setStatus('Eval report loaded');
    void vscode.window.showInformationMessage(`Eval report loaded. Winner: ${report?.winner?.name || 'n/a'}`);
  } catch (err: any) {
    setStatus('Eval report load failed');
    void vscode.window.showErrorMessage(err?.message || 'Failed to load eval report.');
  }
}

function applyDiffWithSnapshots(diff: string, baseDir: string) {
  const blocks = parsePatchBlocks(diff, getFileStats);
  const snapshots = new Map<string, string>();
  let applied = 0;
  for (const block of blocks) {
    const filePath = path.isAbsolute(block.filePath) ? block.filePath : path.join(baseDir, block.filePath);
    if (!fs.existsSync(filePath)) continue;
    const original = fs.readFileSync(filePath, 'utf8');
    snapshots.set(filePath, original);
    const patched = applyUnifiedPatch(original, block.patch);
    if (patched === false) continue;
    fs.writeFileSync(filePath, patched, 'utf8');
    applied += 1;
  }
  return { applied, snapshots };
}

function restoreSnapshots(snapshots: Map<string, string>) {
  for (const [filePath, content] of snapshots.entries()) {
    fs.writeFileSync(filePath, content, 'utf8');
  }
}

async function runSelfHealFromEditor() {
  if (!vscode.workspace.isTrusted) {
    void vscode.window.showWarningMessage('Workspace is not trusted; self-heal is disabled. Trust the workspace to continue.');
    return;
  }
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage('Open a file with an error context first.');
    return;
  }
  const cwd = getRunCwd(editor.document.uri.fsPath);
  if (!cwd) {
    void vscode.window.showWarningMessage('Open a workspace folder first.');
    return;
  }
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const attempts = Number(cfg.get<number>('selfHealMaxAttempts', 3) || 3);
  const validateCommand = cfg.get<string>('selfHealValidateCommand', '');
  if (!validateCommand) {
    void vscode.window.showWarningMessage('Set errpilot.selfHealValidateCommand before running self-heal.');
    return;
  }

  const selected = editor.selection && !editor.selection.isEmpty
    ? editor.document.getText(editor.selection)
    : editor.document.getText();
  let input = selected.trim();
  if (!input) {
    void vscode.window.showWarningMessage('Selection is empty.');
    return;
  }

  const panel = ErrPilotPanel.getCurrent() || ErrPilotPanel.createOrShow(extensionContext || ({} as vscode.ExtensionContext), buildWebviewDeps());
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    setStatus(`Self-heal attempt ${attempt}/${attempts}...`);
    const result = await runErrpilotFix(input, cwd);
    const diff = extractDiff(result.raw);
    if (!diff) {
      void vscode.window.showWarningMessage('Self-heal produced no diff.');
      break;
    }
    lastDiff = { text: diff, baseDir: cwd };
    postToOpenViews({
      ...withFixSafety({ type: 'result', text: result.formatted, diff, diffFiles: parsePatchBlocks(diff, getFileStats) }, result.raw),
      ...buildInsightsPayload(result.meta),
    });
    const { applied, snapshots } = applyDiffWithSnapshots(diff, cwd);
    if (applied === 0) {
      input = `${selected}\n\nPrevious attempt failed to apply patch cleanly. Produce a narrower patch.`;
      continue;
    }
    const validation = await runExecCommand(validateCommand, [], {
      shell: false,
      cwd,
      stdio: 'inherit',
    });
    if (Number(validation.exitCode) === 0) {
      setStatus('Self-heal passed validation');
      recordRun(panel, 'Self Heal', 'Done');
      void vscode.window.showInformationMessage(`Self-heal succeeded on attempt ${attempt}.`);
      return;
    }
    restoreSnapshots(snapshots);
    input = `${selected}\n\nPrevious patch failed validation command: ${validateCommand}. Produce a safer and smaller patch.`;
  }

  setStatus('Self-heal failed');
  void vscode.window.showWarningMessage('Self-heal exhausted attempts without passing validation.');
}

function postErrorToast(webview: vscode.Webview, err: unknown, prefix = 'Action failed') {
  const msg = err instanceof Error ? err.message : String(err);
  void webview.postMessage({ type: 'toast', message: `${prefix}: ${msg}`, toastType: 'error' });
}

function handleSharedWebviewMessage(webview: vscode.Webview, message: any) {
  if (!message || typeof message !== 'object') return;
  switch (message.type) {
    case 'prompts:request':
      postPromptTemplates(webview);
      break;
    case 'prompts:preview':
      webview.postMessage({ type: 'prompts:preview', name: message.name, preview: loadPromptPreview(message.name || '') });
      break;
    case 'prompts:apply':
      void applyPromptTemplate(message.name || '');
      break;
    case 'workspace:request':
      void webview.postMessage({ type: 'workspace:trust', trusted: vscode.workspace.isTrusted, pendingApply: Boolean(pendingApplyDiff) });
      break;
    case 'workspace:trust':
      void vscode.commands.executeCommand('workbench.trust.manage');
      break;
    case 'applyDiff': {
      const diff = typeof message.diff === 'string' ? message.diff : (lastDiff?.text || '');
      void applyPatchToWorkspace(diff,
        Array.isArray(message.files) ? message.files.map((f: any) => String(f)) : undefined,
        typeof message.hunkPatch === 'string' ? message.hunkPatch : undefined);
      break;
    }
    case 'copyDiff':
      void vscode.env.clipboard.writeText(message.diff || lastDiff?.text || '');
      void vscode.window.showInformationMessage('ErrPilot diff copied to clipboard.');
      break;
    case 'previewDiff':
      if (message.filePath && message.patch) {
        void showDiffPreview(message.patch, lastDiff?.baseDir, message.filePath, message.hunkPatch);
      }
      break;
    case 'summarizeTerminal':
      void summarizeTerminal(false);
      break;
    case 'signature:analyze': void rerunSignature(message.signature, 'analyze'); break;
    case 'signature:fix': void rerunSignature(message.signature, 'fix'); break;
    case 'signature:preview': void previewSignature(message.signature); break;
    case 'signature:applyPreview': void previewAndApplySignature(message.signature); break;
    case 'signature:apply': void applySignatureFix(message.signature); break;
    case 'signature:clearCache': clearSignatureCache(message.signature); break;
    case 'signature:openFile': void openSignatureFile(message.filePath, message.line); break;
    case 'action:fixProject':
      try { void runFixProject(); } catch (e) { postErrorToast(webview, e, 'Fix Project'); }
      break;
    case 'action:fixPwd':
      try { void runFixPwd(); } catch (e) { postErrorToast(webview, e, 'Fix PWD'); }
      break;
    case 'action:selfHeal':
      try { void runSelfHealFromEditor(); } catch (e) { postErrorToast(webview, e, 'Self Heal'); }
      break;
    case 'action:applyValidate':
      try { void runSelfHealFromEditor(); } catch (e) { postErrorToast(webview, e, 'Apply + Validate'); }
      break;
    case 'action:batchSummary':
      try { void runBatchSummary(); } catch (e) { postErrorToast(webview, e, 'Batch Summary'); }
      break;
    case 'action:incident':
      try { void runFromIncidentUrl(); } catch (e) { postErrorToast(webview, e, 'Incident URL'); }
      break;
    case 'action:timeline':
      try { void runRuntimeTimelineFromWorkspace(); } catch (e) { postErrorToast(webview, e, 'Timeline'); }
      break;
    case 'action:runtimeIntel':
      try { void runRuntimeIntelFromWorkspace(); } catch (e) { postErrorToast(webview, e, 'Runtime Intel'); }
      break;
    case 'action:patchPreview':
      try { void runPatchPreviewFromIncident(); } catch (e) { postErrorToast(webview, e, 'Patch Preview'); }
      break;
    case 'action:diffIntel':
      try { void runDiffIntelSnapshotFromEditor(); } catch (e) { postErrorToast(webview, e, 'Diff Intel'); }
      break;
    case 'action:memorySuggest':
      try { void runMemorySuggestFromWorkspace(); } catch (e) { postErrorToast(webview, e, 'Memory Suggest'); }
      break;
    case 'action:shareIncident':
      try { void runShareIncidentReportFromWorkspace(); } catch (e) { postErrorToast(webview, e, 'Share Incident'); }
      break;
    case 'action:attachProcess':
      try { void vscode.commands.executeCommand('errpilot.attachProcess'); } catch (e) { postErrorToast(webview, e, 'Attach Process'); }
      break;
    case 'action:attachProcessAutopatch':
      try { void vscode.commands.executeCommand('errpilot.attachProcessAutopatch'); } catch (e) { postErrorToast(webview, e, 'Attach + Autopatch'); }
      break;
    case 'action:evalBench':
      try { void runEvalBenchFromWorkspace(); } catch (e) { postErrorToast(webview, e, 'Eval Bench'); }
      break;
    case 'action:evalReport':
      try { void runEvalReportFromWorkspace(); } catch (e) { postErrorToast(webview, e, 'Eval Report'); }
      break;
    case 'action:liveFix':
      try { void vscode.commands.executeCommand('errpilot.liveFix'); } catch (e) { postErrorToast(webview, e, 'Live Fix'); }
      break;
    case 'action:pilotStart':
      try { void vscode.commands.executeCommand('errpilot.pilotStart'); } catch (e) { postErrorToast(webview, e, 'Pilot Start'); }
      break;
    case 'action:pilotTail':
      try { void vscode.commands.executeCommand('errpilot.pilotTail'); } catch (e) { postErrorToast(webview, e, 'Pilot Tail'); }
      break;
    case 'action:pilotTailLive':
      try { void vscode.commands.executeCommand('errpilot.pilotTailLive'); } catch (e) { postErrorToast(webview, e, 'Pilot Tail Live'); }
      break;
    case 'action:pilotExplain':
      try { void vscode.commands.executeCommand('errpilot.pilotExplainLastError'); } catch (e) { postErrorToast(webview, e, 'Pilot Explain'); }
      break;
    case 'action:pilotCiCheck':
      try { void vscode.commands.executeCommand('errpilot.pilotCiCheck'); } catch (e) { postErrorToast(webview, e, 'Pilot CI'); }
      break;
    case 'action:analyzeFile':
      try { void vscode.commands.executeCommand('errpilot.analyzeFile'); } catch (e) { postErrorToast(webview, e, 'Analyze File'); }
      break;
    case 'action:fixFile':
      try { void vscode.commands.executeCommand('errpilot.fixWithErrpilot'); } catch (e) { postErrorToast(webview, e, 'Fix File'); }
      break;
    case 'action:checkProvider':
      try { void vscode.commands.executeCommand('errpilot.providersDoctor'); } catch (e) { postErrorToast(webview, e, 'Check Provider'); }
      break;
    case 'clipboard:fallback':
      void vscode.env.clipboard.writeText(message.text || '');
      void vscode.window.showInformationMessage('ErrPilot copied text to clipboard (fallback).');
      break;
  }
}

class ErrPilotPanel {
  private static currentPanel: ErrPilotPanel | undefined;
  private readonly panel: vscode.WebviewPanel;
  private readonly context: vscode.ExtensionContext;
  private readonly disposables: vscode.Disposable[] = [];

  static createOrShow(context: vscode.ExtensionContext, _deps?: WebviewProviderDeps): ErrPilotPanel {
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
        localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'media')],
      }
    );
    panel.iconPath = vscode.Uri.joinPath(context.extensionUri, 'media', 'img', 'vsc-colored-logo.png');
    ErrPilotPanel.currentPanel = new ErrPilotPanel(panel, context);
    return ErrPilotPanel.currentPanel;
  }

  static getCurrent(): ErrPilotPanel | undefined {
    return ErrPilotPanel.currentPanel;
  }

  private constructor(panel: vscode.WebviewPanel, context: vscode.ExtensionContext) {
    this.panel = panel;
    this.context = context;
    this.panel.webview.html = getWebviewHtml(this.panel.webview, this.context, 'panel');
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
        handleSharedWebviewMessage(this.panel.webview, message);
        if (message?.type === 'ready') {
          this.panel.webview.postMessage({ type: 'recent', text: recentRuns.join('\n') || 'No runs yet.' });
          this.panel.webview.postMessage({ type: 'terminal', text: lastTerminalSummary });
          this.panel.webview.postMessage({ type: 'terminalLive', text: liveTerminalText });
          this.panel.webview.postMessage({ type: 'signatures', items: enrichSignatureCache(recentRunDetails) });
          postProviderStateToWebview(this.panel.webview);
          ensureProviderUiStateFresh(20000);
          postPromptTemplates(this.panel.webview);
          try { postPilotSnapshot(); } catch { /* non-critical */ }
        }
      })
    );
  }

  public postMessage(payload: unknown) {
    void this.panel.webview.postMessage(payload);
  }
}

class ErrPilotSidebarProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  constructor(private readonly context: vscode.ExtensionContext) {}

  resolveWebviewView(webviewView: vscode.WebviewView) {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')],
    };
    webviewView.webview.html = getWebviewHtml(webviewView.webview, this.context, 'sidebar');
    webviewView.webview.onDidReceiveMessage((message) => {
      handleSharedWebviewMessage(webviewView.webview, message);
      if (message?.type === 'prompts:request') {
        postPromptTemplates(webviewView.webview);
      }
      if (message?.type === 'prompts:preview') {
        const preview = loadPromptPreview(message.name || '');
        void webviewView.webview.postMessage({ type: 'prompts:preview', name: message.name, preview });
      }
      if (message?.type === 'prompts:apply') {
        void applyPromptTemplate(message.name || '');
      }
      if (message?.type === 'prompts:open') {
        void vscode.commands.executeCommand('errpilot.openPrompts');
      }
      if (message?.type === 'prompts:openFolder') {
        void openPromptsFolder();
      }
      if (message?.type === 'prompts:create') {
        void createPromptTemplate();
      }
      if (message?.type === 'prompts:createFromSelection') {
        void createPromptTemplateFromSelection();
      }
      if (message?.type === 'workspace:request') {
        void webviewView.webview.postMessage({ type: 'workspace:trust', trusted: vscode.workspace.isTrusted, pendingApply: Boolean(pendingApplyDiff) });
      }
      if (message?.type === 'workspace:trust') {
        void vscode.commands.executeCommand('workbench.trust.manage');
      }
      if (message?.type === 'applyDiff') {
        const target = typeof message.diff === 'string' ? message.diff : (lastDiff?.text || '');
        void applyPatchToWorkspace(target,
          Array.isArray(message.files) ? message.files.map((f: any) => String(f)) : undefined,
          typeof message.hunkPatch === 'string' ? message.hunkPatch : undefined);
      }
      if (message?.type === 'previewDiff') {
        if (message.filePath && message.patch) {
          void showDiffPreview(message.patch, lastDiff?.baseDir, message.filePath, message.hunkPatch);
        }
      }
      if (message?.type === 'summarizeTerminal') {
        void summarizeTerminal(false);
      }
      if (message?.type === 'signature:analyze') {
        void rerunSignature(message.signature, 'analyze');
      }
      if (message?.type === 'signature:fix') {
        void rerunSignature(message.signature, 'fix');
      }
      if (message?.type === 'signature:preview') {
        void previewSignature(message.signature);
      }
      if (message?.type === 'signature:applyPreview') {
        void previewAndApplySignature(message.signature);
      }
      if (message?.type === 'signature:apply') {
        void applySignatureFix(message.signature);
      }
      if (message?.type === 'signature:clearCache') {
        clearSignatureCache(message.signature);
      }
      if (message?.type === 'signature:openFile') {
        void openSignatureFile(message.filePath, message.line);
      }
      if (message?.type === 'action:fixProject') {
        void runFixProject();
      }
      if (message?.type === 'action:fixPwd') {
        void runFixPwd();
      }
      if (message?.type === 'action:selfHeal') {
        void runSelfHealFromEditor();
      }
      if (message?.type === 'action:applyValidate') {
        void runSelfHealFromEditor();
      }
      if (message?.type === 'action:batchSummary') {
        void runBatchSummary();
      }
      if (message?.type === 'action:incident') {
        void runFromIncidentUrl();
      }
      if (message?.type === 'action:timeline') {
        void runRuntimeTimelineFromWorkspace();
      }
      if (message?.type === 'action:runtimeIntel') {
        void runRuntimeIntelFromWorkspace();
      }
      if (message?.type === 'action:patchPreview') {
        void runPatchPreviewFromIncident();
      }
      if (message?.type === 'action:diffIntel') {
        void runDiffIntelSnapshotFromEditor();
      }
      if (message?.type === 'action:memorySuggest') {
        void runMemorySuggestFromWorkspace();
      }
      if (message?.type === 'action:shareIncident') {
        void runShareIncidentReportFromWorkspace();
      }
      if (message?.type === 'action:attachProcess') {
        void vscode.commands.executeCommand('errpilot.attachProcess');
      }
      if (message?.type === 'action:attachProcessAutopatch') {
        void vscode.commands.executeCommand('errpilot.attachProcessAutopatch');
      }
      if (message?.type === 'action:evalBench') {
        void runEvalBenchFromWorkspace();
      }
      if (message?.type === 'action:evalReport') {
        void runEvalReportFromWorkspace();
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
      if (message?.type === 'ready') {
        webviewView.webview.postMessage({ type: 'recent', text: recentRuns.join('\n') || 'No runs yet.' });
        webviewView.webview.postMessage({ type: 'terminal', text: lastTerminalSummary });
        webviewView.webview.postMessage({ type: 'terminalLive', text: liveTerminalText });
        webviewView.webview.postMessage({ type: 'signatures', items: enrichSignatureCache(recentRunDetails) });
        postProviderStateToWebview(webviewView.webview);
        ensureProviderUiStateFresh(20000);
        postPromptTemplates(webviewView.webview);
        try { postPilotSnapshot(); } catch { /* non-critical */ }
      }
    });
  }

  postMessage(payload: unknown) {
    if (!this.view) return;
    void this.view.webview.postMessage(payload);
  }
}

class ErrPilotSettingsProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  constructor(private readonly context: vscode.ExtensionContext) {}

  resolveWebviewView(webviewView: vscode.WebviewView) {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')],
    };
    webviewView.webview.html = getWebviewHtml(webviewView.webview, this.context, 'settings');
    webviewView.webview.onDidReceiveMessage((message) => {
      handleSharedWebviewMessage(webviewView.webview, message);
      if (message?.type === 'ready') {
        postProviderStateToWebview(webviewView.webview);
        ensureProviderUiStateFresh(20000);
      }
      if (message?.type === 'settings:update') {
        const cfg = vscode.workspace.getConfiguration('errpilot');
        // Allowlist, not denylist: the webview must never be able to rewrite
        // secrets (apiKey, telemetryEndpoint, ...) or undeclared keys even if
        // one of the views is ever compromised.
        if (typeof message.key !== 'string' || !WEBVIEW_ALLOWED_SETTINGS.has(message.key)) {
          return;
        }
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
              // Ignore transient invalid JSON while the user is still editing.
              return;
            }
          }
        }
        if (message.key === 'mcpCustomPaths') {
          value = typeof message.value === 'string'
            ? message.value.split(',').map((part: string) => part.trim()).filter(Boolean)
            : [];
        }
        if (message.key === 'skillsCustomPaths') {
          value = typeof message.value === 'string'
            ? message.value.split(',').map((part: string) => part.trim()).filter(Boolean)
            : [];
        }
        if (message.key === 'ragCustomPaths') {
          value = typeof message.value === 'string'
            ? message.value.split(',').map((part: string) => part.trim()).filter(Boolean)
            : [];
        }
        if (message.key === 'memoryCustomPaths') {
          value = typeof message.value === 'string'
            ? message.value.split(',').map((part: string) => part.trim()).filter(Boolean)
            : [];
        }
        if (message.key === 'promptCustomPaths') {
          value = typeof message.value === 'string'
            ? message.value.split(',').map((part: string) => part.trim()).filter(Boolean)
            : [];
        }
        if (message.key === 'providerFallbacks') {
          value = typeof message.value === 'string'
            ? message.value.split(',').map((part: string) => part.trim()).filter(Boolean)
            : [];
        }
        void cfg.update(message.key, value, vscode.ConfigurationTarget.Global);
      }
      if (message?.type === 'settings:request') {
        this.postSettings();
      }
      if (message?.type === 'settings:export') {
        void exportSettings();
      }
      if (message?.type === 'settings:import') {
        void importSettings();
      }
      if (message?.type === 'settings:applyPreset') {
        void applyPreset(message.preset);
      }
      if (message?.type === 'settings:saveProfile') {
        void saveWorkspaceProfile(message.name);
      }
      if (message?.type === 'settings:applyProfile') {
        void applyWorkspaceProfile(message.name);
      }
      if (message?.type === 'settings:deleteProfile') {
        void deleteWorkspaceProfile(message.name);
      }
      if (message?.type === 'settings:exportProfiles') {
        void exportWorkspaceProfiles();
      }
      if (message?.type === 'settings:importProfiles') {
        void importWorkspaceProfiles();
      }
      if (message?.type === 'settings:resetAnimation') {
        void resetAnimationSettings();
      }
      if (message?.type === 'settings:resetDotColors') {
        void resetDotColors();
      }
      if (message?.type === 'settings:resetSafetyThresholds') {
        void resetSafetyThresholds();
      }
      if (message?.type === 'mcp:quickAdd') {
        void quickAddMcpServer();
      }
      if (message?.type === 'mcp:probeAll') {
        void probeMcpServers();
      }
      if (message?.type === 'link:open') {
        const rawUrl = typeof message.url === 'string' ? message.url : '';
        try {
          const uri = vscode.Uri.parse(rawUrl, true);
          if (uri.scheme !== 'https' && uri.scheme !== 'http') {
            logDebug(`blocked non-http link from webview: ${uri.scheme}:`);
            return;
          }
          void vscode.env.openExternal(uri);
        } catch {
          // malformed URL: ignore
        }
      }
    });
  }

  postSettings() {
    if (!this.view) return;
    const settings = getSettingsSnapshot();
    const profiles = (extensionContext?.workspaceState.get('errpilot.profiles') as Array<{ name: string; settings: Record<string, any> }> | undefined) || [];
    void this.view.webview.postMessage({ type: 'settings:data', data: settings, profiles });
  }

  postMessage(payload: unknown) {
    if (!this.view) return;
    void this.view.webview.postMessage(payload);
  }
}

function getSettingsSnapshot() {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const rawApiKey = cfg.get('apiKey', '');
  return {
    provider: cfg.get('provider', ''),
    model: cfg.get('model', ''),
    apiKey: '',
    apiKeySet: Boolean(rawApiKey),
    prompt: cfg.get('prompt', ''),
    promptTopK: cfg.get('promptTopK', 4),
    promptMaxChars: cfg.get('promptMaxChars', 2800),
    promptEnvironment: cfg.get('promptEnvironment', 'auto'),
    promptCustomPaths: (cfg.get<string[]>('promptCustomPaths', []) || []).join(', '),
    providerFallbacks: (cfg.get<string[]>('providerFallbacks', []) || []).join(', '),
    providerAutoFallback: cfg.get('providerAutoFallback', true),
    baseUrl: cfg.get('baseUrl', ''),
    mcpEnabled: cfg.get('mcpEnabled', false),
    mcpServerConfigs: (() => { const arr = cfg.get('mcpServerConfigs', []); return arr && arr.length ? JSON.stringify(arr) : ''; })(),
    mcpTimeoutMs: cfg.get('mcpTimeoutMs', 3500),
    mcpMaxContextChars: cfg.get('mcpMaxContextChars', 5000),
    mcpEnvironment: cfg.get('mcpEnvironment', 'auto'),
    mcpMaxCalls: cfg.get('mcpMaxCalls', 3),
    mcpCustomPaths: (cfg.get<string[]>('mcpCustomPaths', []) || []).join(', '),
    ragEnabled: cfg.get('ragEnabled', false),
    ragTopK: cfg.get('ragTopK', 4),
    ragMaxChars: cfg.get('ragMaxChars', 3500),
    ragEnvironment: cfg.get('ragEnvironment', 'auto'),
    ragAutoBuild: cfg.get('ragAutoBuild', true),
    ragCustomPaths: (cfg.get<string[]>('ragCustomPaths', []) || []).join(', '),
    triageEnabled: cfg.get('triageEnabled', false),
    triageEnvironment: cfg.get('triageEnvironment', 'auto'),
    triageProfile: cfg.get('triageProfile', 'auto'),
    telemetry: cfg.get('telemetry', false),
    telemetryEndpoint: cfg.get('telemetryEndpoint', ''),
    telemetryEnvironment: cfg.get('telemetryEnvironment', 'auto'),
    telemetryTimeoutMs: cfg.get('telemetryTimeoutMs', 2000),
    telemetrySampleRate: cfg.get('telemetrySampleRate', 1),
    telemetryMaxPayloadBytes: cfg.get('telemetryMaxPayloadBytes', 24000),
    selfHealEnabled: cfg.get('selfHealEnabled', false),
    selfHealMaxAttempts: cfg.get('selfHealMaxAttempts', 3),
    selfHealValidateCommand: cfg.get('selfHealValidateCommand', ''),
    autopatchPolicy: cfg.get('autopatchPolicy', 'balanced'),
    autopatchMaxLines: cfg.get('autopatchMaxLines', 0),
    autopatchMaxAttempts: cfg.get('autopatchMaxAttempts', 0),
    autopatchMinConfidence: cfg.get('autopatchMinConfidence', -1),
    confidenceCalibrate: cfg.get('confidenceCalibrate', true),
    skillsEnabled: cfg.get('skillsEnabled', true),
    skillsEnvironment: cfg.get('skillsEnvironment', 'auto'),
    skillsCustomPaths: (cfg.get<string[]>('skillsCustomPaths', []) || []).join(', '),
    policyEnabled: cfg.get('policyEnabled', true),
    policyMaxLineLength: cfg.get('policyMaxLineLength', 140),
    streamDiffIntelligence: cfg.get('streamDiffIntelligence', false),
    teamMemoryEnabled: cfg.get('teamMemoryEnabled', true),
    memoryTopK: cfg.get('memoryTopK', 5),
    memoryMaxChars: cfg.get('memoryMaxChars', 2400),
    memoryEnvironment: cfg.get('memoryEnvironment', 'auto'),
    memoryCustomPaths: (cfg.get<string[]>('memoryCustomPaths', []) || []).join(', '),
    pilotAiGroupEnabled: cfg.get('pilotAiGroupEnabled', true),
    pilotSemanticMergeThreshold: cfg.get('pilotSemanticMergeThreshold', 0.74),
    pilotSemanticLexicalThreshold: cfg.get('pilotSemanticLexicalThreshold', 0.62),
    pilotSemanticEmbeddingThreshold: cfg.get('pilotSemanticEmbeddingThreshold', 0.84),
    pilotProviderEmbeddings: cfg.get('pilotProviderEmbeddings', true),
    pilotEmbeddingModel: cfg.get('pilotEmbeddingModel', ''),
    pilotEmbeddingCacheTtlHours: cfg.get('pilotEmbeddingCacheTtlHours', 24),
    pilotEmbeddingCacheMax: cfg.get('pilotEmbeddingCacheMax', 400),
    runtimeSloTarget: cfg.get('runtimeSloTarget', 99.9),
    runtimeSloWindowHours: cfg.get('runtimeSloWindowHours', 24),
    patchPreviewVerifyCommand: cfg.get('patchPreviewVerifyCommand', ''),
    patchPreviewVerifyTimeout: cfg.get('patchPreviewVerifyTimeout', 300),
    cache: cfg.get('cache', true),
    cacheTtlHours: cfg.get('cacheTtlHours', 48),
    signatureCachePersist: cfg.get('signatureCachePersist', true),
    signatureCacheMax: cfg.get('signatureCacheMax', 50),
    signatureHistoryMax: cfg.get('signatureHistoryMax', 20),
    redact: cfg.get('redact', true),
    redactEmails: cfg.get('redactEmails', false),
    theme: cfg.get('theme', ''),
    compact: cfg.get('compact', false),
    highlight: cfg.get('highlight', true),
    security: cfg.get('security', false),
    debug: cfg.get('debug', false),
    terminalCapture: cfg.get('terminalCapture', true),
    terminalCaptureMaxChars: cfg.get('terminalCaptureMaxChars', 12000),
    terminalAutoSummary: cfg.get('terminalAutoSummary', true),
    terminalAutoCooldownMs: cfg.get('terminalAutoCooldownMs', 15000),
    terminalAutoNotify: cfg.get('terminalAutoNotify', true),
    statusAnimationMs: cfg.get('statusAnimationMs', 1000),
    statusAnimationEnabled: cfg.get('statusAnimationEnabled', true),
    updateDotFadeMs: cfg.get('updateDotFadeMs', 4000),
    updateDotPulseEnabled: cfg.get('updateDotPulseEnabled', true),
    updateDotColors: cfg.get('updateDotColors', {}),
    fixSafetyHighThreshold: cfg.get('fixSafetyHighThreshold', 75),
    fixSafetyMediumThreshold: cfg.get('fixSafetyMediumThreshold', 50),
  };
}

class ErrPilotProvidersProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private modelCache = new Map<string, { ts: number; models: string[]; message: string }>();
  private lastAutoDetect: { ts: number; items: Array<{ id: string; ok: boolean; host: string }> } | null = null;
  constructor(private readonly context: vscode.ExtensionContext) {}

  private async probeProvider(cfg: ReturnType<typeof resolveProviderConfig>) {
    let ok = false;
    let message = '';
    try {
      if (cfg.provider === 'ollama') {
        ok = await isOllamaAvailable(cfg.host);
        message = ok ? 'Ollama reachable' : 'Ollama not reachable';
      } else if (cfg.provider === 'lmstudio') {
        ok = await isLmStudioAvailable(cfg.host);
        message = ok ? 'LM Studio reachable' : 'LM Studio not reachable';
      } else {
        if (!cfg.apiKey) {
          ok = false;
          message = 'API key missing';
          logDebug(`doctor probe skipped: provider=${cfg.provider} reason=missing_api_key`);
        } else {
          await queryProvider(cfg, { system: 'You are a terse assistant.', user: 'ping' });
          ok = true;
          message = `Provider responded${cfg.baseUrl ? ` (${cfg.baseUrl})` : ''}`;
        }
      }
    } catch (err: any) {
      ok = false;
      message = err?.message || 'Probe failed';
    }
    return { ok, message, baseUrl: cfg.baseUrl || cfg.host || '' };
  }

  resolveWebviewView(webviewView: vscode.WebviewView) {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')],
    };
    webviewView.webview.html = getWebviewHtml(webviewView.webview, this.context, 'providers');
    webviewView.webview.onDidReceiveMessage((message) => {
      handleSharedWebviewMessage(webviewView.webview, message);
      if (message?.type === 'ready') {
        postProviderStateToWebview(webviewView.webview);
        ensureProviderUiStateFresh(20000);
      }
      if (message?.type === 'providers:request') {
        void this.postProviders();
        if (this.lastAutoDetect) {
          void this.view?.webview.postMessage({
            type: 'providers:auto',
            items: this.lastAutoDetect.items,
            ts: this.lastAutoDetect.ts,
          });
        }
      }
      if (message?.type === 'providers:doctor') {
        void this.postDoctor(message.provider);
      }
      if (message?.type === 'providers:doctorAll') {
        void this.postDoctorAll();
      }
      if (message?.type === 'providers:auto') {
        void this.postAutoDetect();
      }
      if (message?.type === 'providers:models') {
        void this.postModels(message.provider);
      }
      if (message?.type === 'providers:switch') {
        void switchProvider(message.provider);
      }
    });
  }

  async postProviders() {
    if (!this.view) return;
    const active = resolveProviderConfig(buildEngineOptions());
    const fallbackProviders = Array.isArray((active as any).providerFallbacks) ? (active as any).providerFallbacks : [];
    const fallbackAuto = (active as any).providerAutoFallback !== false;
    const presets = listProviderPresets();
    const metrics = getProviderMetrics();
    const items = presets.map((preset) => {
      const apiKey = preset.apiKeyConfig ? getConfig(preset.apiKeyConfig) : '';
      const envKey = preset.apiKeyEnv ? process.env[preset.apiKeyEnv] : '';
      const m = metrics[preset.id] || null;
      return {
        id: preset.id,
        label: preset.label,
        type: preset.type,
        baseUrl: preset.baseUrl || '',
        apiKeyEnv: preset.apiKeyEnv || '',
        apiKeySet: Boolean(envKey || apiKey),
        active: preset.id === active.provider,
        fallbackProviders: preset.id === active.provider ? fallbackProviders : [],
        fallbackAuto: preset.id === active.provider ? fallbackAuto : false,
        deprecated: Boolean((preset as any).deprecated),
        perf: m ? {
          ...m,
          latencyP50Ms: m.latencyP50Ms ?? 0,
          latencyP95Ms: m.latencyP95Ms ?? 0,
          modelCount: m.modelCount ?? 0,
          lastSeen: m.lastSeen || '',
        } : null,
      };
    });
    void this.view.webview.postMessage({ type: 'providers:data', items });
  }

  async postDoctor(providerId?: string) {
    if (!this.view) return;
    const cfg = resolveProviderConfig({ ...(buildEngineOptions()), provider: providerId || buildEngineOptions().provider });
    logDebug(`doctor probe start: provider=${cfg.provider} model=${cfg.model || 'n/a'} baseUrl=${cfg.baseUrl || 'n/a'} host=${cfg.host || 'n/a'}`);
    const result = await this.probeProvider(cfg);
    logDebug(`doctor probe result: provider=${cfg.provider} ok=${result.ok} message=${result.message}`);
    void this.view.webview.postMessage({ type: 'providers:doctor', provider: cfg.provider, ok: result.ok, message: result.message, baseUrl: result.baseUrl });
    return result.ok;
  }

  async postDoctorAll() {
    if (!this.view) return;
    const presets = listProviderPresets();
    const lines: string[] = [];
    let okAll = true;
    for (const preset of presets) {
      const cfg = resolveProviderConfig({ ...(buildEngineOptions()), provider: preset.id });
      const result = await this.probeProvider(cfg);
      okAll = okAll && result.ok;
      lines.push(`${preset.id}: ${result.ok ? 'ok' : 'fail'}${result.baseUrl ? ` · ${result.baseUrl}` : ''}${result.message ? ` · ${result.message}` : ''}`);
    }
    const message = lines.join('\n');
    void this.view.webview.postMessage({
      type: 'providers:doctor',
      provider: 'all',
      ok: okAll,
      message,
      baseUrl: '',
    });
  }

  async postAutoDetect() {
    if (!this.view) return;
    const ollamaHost = getConfig('ollamaHost') || 'http://localhost:11434';
    const lmstudioHost = getConfig('lmstudioHost') || 'http://localhost:1234';
    const probe = async (url: string) => {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
        return res.ok;
      } catch {
        return false;
      }
    };
    const ollama = await isOllamaAvailable(ollamaHost);
    const lmstudio = await isLmStudioAvailable(lmstudioHost);
    const vllm = await probe('http://localhost:8000/v1/models');
    const localai = await probe('http://localhost:8080/v1/models');
    const presets = listProviderPresets();
    const cloudItems = presets
      .filter((p) => p.type !== 'ollama' && p.type !== 'lmstudio')
      .map((p) => {
        const envKey = p.apiKeyEnv ? Boolean(process.env[p.apiKeyEnv]) : false;
        const cfgKey = p.apiKeyConfig ? Boolean(getConfig(p.apiKeyConfig)) : false;
        const caps = getProviderCapabilities(p.id);
        return { id: p.id, ok: envKey || cfgKey, host: p.baseUrl || 'configured', keySource: envKey ? 'env' : cfgKey ? 'config' : 'none', capabilities: caps };
      });
    logDebug(`auto-detect results: ollama=${ollama} lmstudio=${lmstudio} vllm=${vllm} localai=${localai}`);
    const items = [
      { id: 'ollama', ok: ollama, host: ollamaHost, capabilities: getProviderCapabilities('ollama') },
      { id: 'lmstudio', ok: lmstudio, host: lmstudioHost, capabilities: getProviderCapabilities('lmstudio') },
      { id: 'vllm', ok: vllm, host: 'http://localhost:8000', capabilities: { streaming: true, toolUse: false, vision: false, reasoning: false, embeddings: false, modelDiscovery: true } },
      { id: 'localai', ok: localai, host: 'http://localhost:8080', capabilities: { streaming: true, toolUse: false, vision: false, reasoning: false, embeddings: false, modelDiscovery: true } },
      ...cloudItems,
    ];
    this.lastAutoDetect = { ts: Date.now(), items };
    lastAutoDetectSnapshot = this.lastAutoDetect;
    void this.view.webview.postMessage({
      type: 'providers:auto',
      items,
      ts: this.lastAutoDetect.ts,
    });
  }

  async postModels(providerId?: string) {
    if (!this.view) return;
    const cfg = resolveProviderConfig({ ...(buildEngineOptions()), provider: providerId || buildEngineOptions().provider });
    const cacheKey = `${cfg.provider}|${cfg.baseUrl || ''}|${cfg.host || ''}`;
    const cacheTtlMs = 2 * 60 * 1000;
    const cached = this.modelCache.get(cacheKey);
    if (cached && Date.now() - cached.ts < cacheTtlMs) {
      logDebug(`models cache hit: provider=${cfg.provider} count=${cached.models.length}`);
      void this.view.webview.postMessage({
        type: 'providers:models',
        provider: cfg.provider,
        models: cached.models,
        message: cached.message,
        count: cached.models.length,
        cached: true,
      });
      return cached.models;
    }
    let models: string[] = [];
    let message = '';
    try {
      if (cfg.provider === 'lmstudio') {
        models = await listLmStudioModels(cfg.host);
      } else if (cfg.provider === 'ollama') {
        const res = await fetch(`${cfg.host}/api/tags`);
        const data: any = await res.json();
        models = Array.isArray(data.models) ? data.models.map((m: any) => m.name).filter(Boolean) : [];
      } else if (cfg.provider === 'anthropic') {
        // Anthropic doesn't have a public /models endpoint, use curated list
        models = [
          'claude-opus-4-20250514',
          'claude-sonnet-4-20250514',
          'claude-3-5-sonnet-20241022',
          'claude-3-5-haiku-20241022',
          'claude-3-opus-20240229',
          'claude-3-sonnet-20240229',
          'claude-3-haiku-20240307',
        ];
      } else if (cfg.provider === 'google') {
        // Google Gemini uses /v1beta/models endpoint
        const url = `${(cfg.baseUrl || 'https://generativelanguage.googleapis.com')}/v1beta/models`;
        const res = await fetch(url, { headers: { 'x-goog-api-key': cfg.apiKey || '' } });
        if (!res.ok) throw new Error(`Model list failed (${res.status})`);
        const data: any = await res.json();
        const apiModels = data.models || [];
        models = apiModels
          .filter((m: any) => m.supportedGenerationMethods?.includes('generateContent'))
          .map((m: any) => m.name?.replace('models/', '') || m.displayName)
          .filter(Boolean);
        if (models.length === 0) {
          // Fallback to curated list
          models = [
            'gemini-2.5-pro',
            'gemini-2.5-flash',
            'gemini-2.0-flash',
            'gemini-2.0-flash-lite',
            'gemini-1.5-pro',
            'gemini-1.5-flash',
          ];
        }
      } else {
        const url = `${(cfg.baseUrl || '').replace(/\/+$/, '')}/models`;
        const res = await fetch(url, { headers: { Authorization: `Bearer ${cfg.apiKey}` } });
        if (!res.ok) throw new Error(`Model list failed (${res.status})`);
        const data: any = await res.json();
        models = Array.isArray(data.data) ? data.data.map((m: any) => m.id).filter(Boolean) : [];
      }
    } catch (err: any) {
      message = err?.message || 'Model list failed';
    }
    this.modelCache.set(cacheKey, { ts: Date.now(), models, message });
    logDebug(`models fetched: provider=${cfg.provider} count=${models.length}`);
    void this.view.webview.postMessage({ type: 'providers:models', provider: cfg.provider, models, message, count: models.length, cached: false });
    return models;
  }

  postMessage(payload: unknown) {
    if (!this.view) return;
    void this.view.webview.postMessage(payload);
  }
}

/**
 * Get provider capability flags for a given provider.
 */
function getProviderCapabilities(providerId: string): {
  streaming: boolean;
  toolUse: boolean;
  vision: boolean;
  reasoning: boolean;
  embeddings: boolean;
  modelDiscovery: boolean;
} {
  const capabilities: Record<string, { streaming: boolean; toolUse: boolean; vision: boolean; reasoning: boolean; embeddings: boolean; modelDiscovery: boolean }> = {
    ollama: { streaming: true, toolUse: true, vision: true, reasoning: false, embeddings: true, modelDiscovery: true },
    lmstudio: { streaming: true, toolUse: true, vision: true, reasoning: false, embeddings: true, modelDiscovery: true },
    openai: { streaming: true, toolUse: true, vision: true, reasoning: true, embeddings: true, modelDiscovery: true },
    anthropic: { streaming: true, toolUse: true, vision: true, reasoning: false, embeddings: false, modelDiscovery: false },
    google: { streaming: true, toolUse: true, vision: true, reasoning: true, embeddings: true, modelDiscovery: true },
    mistral: { streaming: true, toolUse: true, vision: true, reasoning: false, embeddings: true, modelDiscovery: true },
    deepseek: { streaming: true, toolUse: true, vision: false, reasoning: true, embeddings: false, modelDiscovery: true },
    xai: { streaming: true, toolUse: true, vision: true, reasoning: false, embeddings: false, modelDiscovery: true },
    groq: { streaming: true, toolUse: true, vision: true, reasoning: false, embeddings: true, modelDiscovery: true },
    together: { streaming: true, toolUse: true, vision: true, reasoning: false, embeddings: true, modelDiscovery: true },
    fireworks: { streaming: true, toolUse: true, vision: false, reasoning: false, embeddings: true, modelDiscovery: true },
    deepinfra: { streaming: true, toolUse: true, vision: true, reasoning: false, embeddings: true, modelDiscovery: true },
    openrouter: { streaming: true, toolUse: true, vision: true, reasoning: false, embeddings: false, modelDiscovery: true },
    cerebras: { streaming: true, toolUse: true, vision: false, reasoning: false, embeddings: false, modelDiscovery: true },
    sambanova: { streaming: true, toolUse: true, vision: false, reasoning: false, embeddings: false, modelDiscovery: true },
    azure: { streaming: true, toolUse: true, vision: true, reasoning: true, embeddings: true, modelDiscovery: true },
    perplexity: { streaming: true, toolUse: false, vision: false, reasoning: false, embeddings: false, modelDiscovery: true },
    ai21: { streaming: true, toolUse: true, vision: false, reasoning: false, embeddings: true, modelDiscovery: true },
    alibaba: { streaming: true, toolUse: true, vision: true, reasoning: false, embeddings: true, modelDiscovery: true },
    kimi: { streaming: true, toolUse: true, vision: true, reasoning: false, embeddings: false, modelDiscovery: true },
    zai: { streaming: true, toolUse: true, vision: false, reasoning: false, embeddings: false, modelDiscovery: true },
    nvidia: { streaming: true, toolUse: true, vision: false, reasoning: false, embeddings: true, modelDiscovery: true },
    'meta-llama': { streaming: true, toolUse: true, vision: true, reasoning: false, embeddings: false, modelDiscovery: true },
    meta: { streaming: true, toolUse: true, vision: false, reasoning: false, embeddings: true, modelDiscovery: true },
    nemotron: { streaming: true, toolUse: true, vision: false, reasoning: false, embeddings: true, modelDiscovery: true },
    cohere: { streaming: true, toolUse: true, vision: false, reasoning: false, embeddings: true, modelDiscovery: true },
    huggingface: { streaming: true, toolUse: true, vision: true, reasoning: false, embeddings: true, modelDiscovery: true },
    bedrock: { streaming: true, toolUse: true, vision: true, reasoning: false, embeddings: false, modelDiscovery: true },
    chutes: { streaming: true, toolUse: true, vision: false, reasoning: false, embeddings: false, modelDiscovery: true },
  };
  return capabilities[providerId] || { streaming: true, toolUse: false, vision: false, reasoning: false, embeddings: false, modelDiscovery: true };
}

/**
 * Get provider pricing comparison data.
 */
function getProviderPricing(): Array<{
  provider: string;
  model: string;
  inputPrice: number;
  outputPrice: number;
  contextWindow: number;
  speed: string;
  useCase: string;
}> {
  return [
    { provider: 'groq', model: 'llama-3.3-70b-versatile', inputPrice: 0.59, outputPrice: 0.79, contextWindow: 128000, speed: 'fastest', useCase: 'Fast inference' },
    { provider: 'groq', model: 'llama-3.1-8b-instant', inputPrice: 0.05, outputPrice: 0.08, contextWindow: 128000, speed: 'ultra-fast', useCase: 'Ultra low latency' },
    { provider: 'deepseek', model: 'deepseek-chat', inputPrice: 0.14, outputPrice: 0.28, contextWindow: 64000, speed: 'medium', useCase: 'Budget coding' },
    { provider: 'deepseek', model: 'deepseek-reasoner', inputPrice: 0.55, outputPrice: 2.19, contextWindow: 64000, speed: 'medium', useCase: 'Reasoning' },
    { provider: 'openai', model: 'gpt-4o-mini', inputPrice: 0.15, outputPrice: 0.60, contextWindow: 128000, speed: 'fast', useCase: 'General' },
    { provider: 'openai', model: 'gpt-4.1-nano', inputPrice: 0.10, outputPrice: 0.40, contextWindow: 1000000, speed: 'fast', useCase: 'Ultra cheap' },
    { provider: 'google', model: 'gemini-2.5-flash', inputPrice: 0.15, outputPrice: 0.60, contextWindow: 1000000, speed: 'fast', useCase: 'General' },
    { provider: 'anthropic', model: 'claude-3-5-haiku-20241022', inputPrice: 0.80, outputPrice: 4, contextWindow: 200000, speed: 'fast', useCase: 'Fast Claude' },
    { provider: 'mistral', model: 'codestral-latest', inputPrice: 0.30, outputPrice: 0.90, contextWindow: 256000, speed: 'fast', useCase: 'Code generation' },
    { provider: 'openai', model: 'o3-mini', inputPrice: 1.10, outputPrice: 4.40, contextWindow: 200000, speed: 'medium', useCase: 'Reasoning' },
    { provider: 'anthropic', model: 'claude-sonnet-4-20250514', inputPrice: 3, outputPrice: 15, contextWindow: 200000, speed: 'medium', useCase: 'Balanced' },
    { provider: 'openai', model: 'gpt-4.1', inputPrice: 2, outputPrice: 8, contextWindow: 1000000, speed: 'medium', useCase: 'Flagship' },
    { provider: 'google', model: 'gemini-2.5-pro', inputPrice: 1.25, outputPrice: 10, contextWindow: 1000000, speed: 'medium', useCase: 'Advanced' },
    { provider: 'xai', model: 'grok-3', inputPrice: 3, outputPrice: 15, contextWindow: 131072, speed: 'medium', useCase: 'Real-time data' },
    { provider: 'meta-llama', model: 'llama-4-maverick', inputPrice: 0.30, outputPrice: 0.90, contextWindow: 1000000, speed: 'medium', useCase: 'Open source' },
    { provider: 'anthropic', model: 'claude-opus-4-20250514', inputPrice: 15, outputPrice: 75, contextWindow: 200000, speed: 'slow', useCase: 'Complex tasks' },
    { provider: 'openai', model: 'gpt-4.1', inputPrice: 2, outputPrice: 8, contextWindow: 1000000, speed: 'medium', useCase: 'Flagship' },
    { provider: 'openai', model: 'gpt-5', inputPrice: 1.25, outputPrice: 10, contextWindow: 400000, speed: 'medium', useCase: 'Reasoning' },
    { provider: 'openai', model: 'o3', inputPrice: 10, outputPrice: 40, contextWindow: 200000, speed: 'slow', useCase: 'Advanced reasoning' },
  ];
}

/**
 * Get provider recommendations based on use case.
 */
function getProviderRecommendations(): Array<{
  useCase: string;
  providers: Array<{ provider: string; model: string; reason: string }>;
}> {
  return [
    {
      useCase: 'Fastest Inference',
      providers: [
        { provider: 'groq', model: 'llama-3.3-70b-versatile', reason: '840 tok/s on LPU hardware' },
        { provider: 'cerebras', model: 'llama-3.3-70b', reason: '~120ms TTFT on wafer-scale' },
        { provider: 'sambanova', model: 'llama-3.3-70b', reason: 'Fast RDU inference' },
      ],
    },
    {
      useCase: 'Budget Coding',
      providers: [
        { provider: 'deepseek', model: 'deepseek-chat', reason: '$0.14/MTok input, strong coding' },
        { provider: 'openai', model: 'gpt-4.1-nano', reason: '$0.10/MTok input, 1M context' },
        { provider: 'groq', model: 'llama-3.1-8b-instant', reason: '$0.05/MTok input, fastest' },
      ],
    },
    {
      useCase: 'Code Generation',
      providers: [
        { provider: 'mistral', model: 'codestral-latest', reason: 'Purpose-built for code' },
        { provider: 'openai', model: 'gpt-4.1', reason: 'Strong coding capabilities' },
        { provider: 'anthropic', model: 'claude-sonnet-4-20250514', reason: 'Excellent code quality' },
      ],
    },
    {
      useCase: 'Complex Reasoning',
      providers: [
        { provider: 'openai', model: 'o3', reason: 'Extended thinking, highest accuracy' },
        { provider: 'anthropic', model: 'claude-opus-4-20250514', reason: 'Most capable Claude model' },
        { provider: 'deepseek', model: 'deepseek-reasoner', reason: 'R1 reasoning model' },
      ],
    },
    {
      useCase: 'Long Context',
      providers: [
        { provider: 'google', model: 'gemini-2.5-pro', reason: '1M context window' },
        { provider: 'openai', model: 'gpt-4.1', reason: '1M context window' },
        { provider: 'meta-llama', model: 'llama-4-scout', reason: '10M context window' },
      ],
    },
    {
      useCase: 'Enterprise (HIPAA/SOC2)',
      providers: [
        { provider: 'azure', model: 'gpt-4o', reason: 'Azure OpenAI with enterprise compliance' },
        { provider: 'bedrock', model: 'anthropic.claude-sonnet-4-20250514-v1:0', reason: 'AWS Bedrock with enterprise compliance' },
        { provider: 'openai', model: 'gpt-4.1', reason: 'OpenAI with enterprise tier' },
      ],
    },
    {
      useCase: 'Open Source Models',
      providers: [
        { provider: 'ollama', model: 'llama-3.3-70b', reason: 'Local inference, no API costs' },
        { provider: 'together', model: 'meta-llama/llama-3.3-70b', reason: '200+ open models' },
        { provider: 'fireworks', model: 'accounts/fireworks/models/llama-v3p3-70b', reason: 'Fast open model inference' },
      ],
    },
  ];
}

class ErrPilotDiagnosticsProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  private lastReport = '';
  constructor(private readonly context: vscode.ExtensionContext) {}

  resolveWebviewView(webviewView: vscode.WebviewView) {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')],
    };
    webviewView.webview.html = getWebviewHtml(webviewView.webview, this.context, 'diagnostics');
    webviewView.webview.onDidReceiveMessage((message) => {
      handleSharedWebviewMessage(webviewView.webview, message);
      if (message?.type === 'ready') {
        postProviderStateToWebview(webviewView.webview);
        ensureProviderUiStateFresh(20000);
      }
      if (message?.type === 'diagnostics:request') {
        void this.postDiagnostics();
      }
      if (message?.type === 'diagnostics:run') {
        void this.postDiagnostics(true);
      }
      if (message?.type === 'diagnostics:metrics') {
        runMetricsSnapshot();
      }
      if (message?.type === 'diagnostics:metricsClear') {
        runMetricsSnapshot({ clear: true });
      }
      if (message?.type === 'diagnostics:cache') {
        runCacheSnapshot();
      }
      if (message?.type === 'diagnostics:cacheClear') {
        runCacheSnapshot({ clear: true });
      }
      if (message?.type === 'diagnostics:context') {
        runContextSnapshot();
      }
      if (message?.type === 'diagnostics:contextClear') {
        runContextSnapshot({ clear: true });
      }
      if (message?.type === 'diagnostics:summary') {
        runSummarySnapshot();
      }
      if (message?.type === 'diagnostics:summaryClear') {
        runSummarySnapshot({ clear: true });
      }
      if (message?.type === 'diagnostics:batch') {
        runBatchSnapshot();
      }
      if (message?.type === 'diagnostics:batchClear') {
        runBatchSnapshot({ clear: true });
      }
      if (message?.type === 'diagnostics:incident') {
        runIncidentSnapshot();
      }
      if (message?.type === 'diagnostics:incidentClear') {
        runIncidentSnapshot({ clear: true });
      }
      if (message?.type === 'diagnostics:confidence') {
        runConfidenceSnapshot();
      }
      if (message?.type === 'diagnostics:confidenceClear') {
        runConfidenceSnapshot({ clear: true });
      }
      if (message?.type === 'diagnostics:triage') {
        runTriageSnapshot();
      }
      if (message?.type === 'diagnostics:triageClear') {
        runTriageSnapshot({ clear: true });
      }
      if (message?.type === 'diagnostics:telemetry') {
        runTelemetrySnapshot();
      }
      if (message?.type === 'diagnostics:telemetryClear') {
        runTelemetrySnapshot({ clear: true });
      }
      if (message?.type === 'diagnostics:redact') {
        runRedactSnapshot();
      }
      if (message?.type === 'diagnostics:redactClear') {
        runRedactSnapshot({ clear: true });
      }
      if (message?.type === 'diagnostics:plugins') {
        runPluginsSnapshot();
      }
      if (message?.type === 'diagnostics:pluginsClear') {
        runPluginsSnapshot({ clear: true });
      }
      if (message?.type === 'diagnostics:rollback') {
        runRollbackSnapshot();
      }
      if (message?.type === 'diagnostics:rollbackClear') {
        runRollbackSnapshot({ clear: true });
      }
      if (message?.type === 'diagnostics:copy') {
        if (this.lastReport) {
          void vscode.env.clipboard.writeText(this.lastReport);
          void vscode.window.showInformationMessage('Diagnostics copied to clipboard.');
        }
      }
      if (message?.type === 'diagnostics:export') {
        void exportDiagnostics(message.format);
      }
      if (message?.type === 'diagnostics:copyJson') {
        void copyDiagnosticsJson();
      }
      if (message?.type === 'diagnostics:copyCsv') {
        void copyDiagnosticsCsv();
      }
      if (message?.type === 'diagnostics:copyJsonl') {
        void copyDiagnosticsJsonl();
      }
    });
  }

  async postDiagnostics(force = false) {
    if (!this.view) return;
    const report = await buildDiagnosticsReport(force);
    this.postReport(report, buildDiagnosticsCheckerStatusLine());
  }

  postReport(report: string, checkerStatus: string) {
    if (!this.view) return;
    this.lastReport = report;
    void this.view.webview.postMessage({ type: 'diagnostics:data', report, checkerStatus });
  }

  postMessage(payload: unknown) {
    if (!this.view) return;
    void this.view.webview.postMessage(payload);
  }
}

class ErrPilotRuntimeProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  constructor(private readonly context: vscode.ExtensionContext) {}

  resolveWebviewView(webviewView: vscode.WebviewView) {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')],
    };
    webviewView.webview.html = getWebviewHtml(webviewView.webview, this.context, 'runtime');
    webviewView.webview.onDidReceiveMessage((message) => {
      handleSharedWebviewMessage(webviewView.webview, message);
      if (message?.type === 'runtime:request' || message?.type === 'runtime:refresh' || message?.type === 'ready') {
        try { postPilotSnapshot(); } catch { /* non-critical */ }
        if (message?.type === 'ready') {
          postProviderStateToWebview(webviewView.webview);
          ensureProviderUiStateFresh(20000);
        }
      }
      if (message?.type === 'runtime:openFile') {
        void openSignatureFile(message.filePath, message.line);
      }
      if (message?.type === 'runtime:settings:request') {
        void webviewView.webview.postMessage({ type: 'settings:data', data: getSettingsSnapshot(), profiles: [] });
      }
      if (message?.type === 'runtime:settings:update') {
        const cfg = vscode.workspace.getConfiguration('errpilot');
        void cfg.update(message.key, message.value, vscode.ConfigurationTarget.Workspace);
        void webviewView.webview.postMessage({ type: 'settings:data', data: getSettingsSnapshot(), profiles: [] });
        settingsProvider?.postSettings();
      }
      if (message?.type === 'runtime:explain') {
        void vscode.commands.executeCommand('errpilot.pilotExplainLastError');
      }
      if (message?.type === 'runtime:explainConfidence') {
        void runPilotExplainLastError({ ai: true, whyConfidence: true });
      }
      if (message?.type === 'action:incident') {
        void runFromIncidentUrl();
      }
      if (message?.type === 'action:applyValidate') {
        void runSelfHealFromEditor();
      }
      if (message?.type === 'action:timeline') {
        void runRuntimeTimelineFromWorkspace();
      }
      if (message?.type === 'action:runtimeIntel') {
        void runRuntimeIntelFromWorkspace();
      }
      if (message?.type === 'action:patchPreview') {
        void runPatchPreviewFromIncident();
      }
      if (message?.type === 'action:diffIntel') {
        void runDiffIntelSnapshotFromEditor();
      }
      if (message?.type === 'action:memorySuggest') {
        void runMemorySuggestFromWorkspace();
      }
      if (message?.type === 'action:shareIncident') {
        void runShareIncidentReportFromWorkspace();
      }
      if (message?.type === 'action:attachProcess') {
        void vscode.commands.executeCommand('errpilot.attachProcess');
      }
      if (message?.type === 'action:attachProcessAutopatch') {
        void vscode.commands.executeCommand('errpilot.attachProcessAutopatch');
      }
      if (message?.type === 'action:pilotTail') {
        void vscode.commands.executeCommand('errpilot.pilotTail');
      }
      if (message?.type === 'action:pilotTailLive') {
        void vscode.commands.executeCommand('errpilot.pilotTailLive');
      }
      if (message?.type === 'action:pilotCiCheck') {
        void vscode.commands.executeCommand('errpilot.pilotCiCheck');
      }
    });
  }

  postMessage(payload: unknown) {
    if (!this.view) return;
    void this.view.webview.postMessage(payload);
  }
}

class ErrPilotPromptsProvider implements vscode.WebviewViewProvider {
  private view?: vscode.WebviewView;
  constructor(private readonly context: vscode.ExtensionContext) {}

  resolveWebviewView(webviewView: vscode.WebviewView) {
    this.view = webviewView;
    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, 'media')],
    };
    webviewView.webview.html = getWebviewHtml(webviewView.webview, this.context, 'prompts');
    webviewView.webview.onDidReceiveMessage((message) => {
      handleSharedWebviewMessage(webviewView.webview, message);
      if (message?.type === 'ready') {
        postProviderStateToWebview(webviewView.webview);
        ensureProviderUiStateFresh(20000);
      }
      if (message?.type === 'prompts:request') {
        postPromptTemplates(webviewView.webview);
      }
      if (message?.type === 'prompts:preview') {
        const preview = loadPromptPreview(message.name || '');
        void webviewView.webview.postMessage({ type: 'prompts:preview', name: message.name, preview });
      }
      if (message?.type === 'prompts:apply') {
        void applyPromptTemplate(message.name || '');
      }
      if (message?.type === 'prompts:openFolder') {
        void openPromptsFolder();
      }
      if (message?.type === 'prompts:create') {
        void createPromptTemplate();
      }
      if (message?.type === 'prompts:createFromSelection') {
        void createPromptTemplateFromSelection();
      }
      if (message?.type === 'workspace:request') {
        void webviewView.webview.postMessage({ type: 'workspace:trust', trusted: vscode.workspace.isTrusted, pendingApply: Boolean(pendingApplyDiff) });
      }
      if (message?.type === 'workspace:trust') {
        void vscode.commands.executeCommand('workbench.trust.manage');
      }
    });
  }

  postPrompts() {
    if (!this.view) return;
    postPromptTemplates(this.view.webview);
  }

  postMessage(payload: unknown) {
    if (!this.view) return;
    void this.view.webview.postMessage(payload);
  }
}

async function switchProvider(providerId: string) {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const prevProvider = cfg.get<string>('provider');
  const prevModel = cfg.get<string>('model');
  await cfg.update('provider', providerId, vscode.ConfigurationTarget.Global);
  const preset = listProviderPresets().find((p) => p.id === providerId);
  if (preset?.modelConfig) {
    let defaultModel = getConfig(preset.modelConfig) || '';
    if (!defaultModel) {
      try {
        const models = await (providersProvider?.postModels(providerId) as any);
        if (Array.isArray(models) && models.length > 0) {
          defaultModel = models[0];
        }
      } catch {
        // ignore
      }
    }
    if (defaultModel) {
      await cfg.update('model', defaultModel, vscode.ConfigurationTarget.Global);
    }
  }
  const ok = await providersProvider?.postDoctor(providerId);
  if (ok === false) {
    await cfg.update('provider', prevProvider, vscode.ConfigurationTarget.Global);
    if (prevModel !== undefined) {
      await cfg.update('model', prevModel, vscode.ConfigurationTarget.Global);
    }
    providersProvider?.postProviders();
    settingsProvider?.postSettings();
    void refreshProviderUiState(true);
    void vscode.window.showWarningMessage(`Provider ${providerId} failed health check. Rolled back.`);
    return;
  }
  providersProvider?.postProviders();
  settingsProvider?.postSettings();
  void refreshProviderUiState(true);
  void vscode.window.showInformationMessage(`ErrPilot provider switched to ${providerId}`);
}

const SETTINGS_KEYS = [
  'provider',
  'model',
  'prompt',
  'promptTopK',
  'promptMaxChars',
  'promptEnvironment',
  'promptCustomPaths',
  'providerFallbacks',
  'providerAutoFallback',
  'baseUrl',
  'cache',
  'cacheTtlHours',
  'signatureCachePersist',
  'signatureCacheMax',
  'signatureHistoryMax',
  'redact',
  'redactEmails',
  'theme',
  'compact',
  'highlight',
  'security',
  'debug',
  'terminalCapture',
  'terminalCaptureMaxChars',
  'terminalAutoSummary',
  'terminalAutoCooldownMs',
  'terminalAutoNotify',
  'triageEnabled',
  'triageEnvironment',
  'triageProfile',
  'telemetry',
  'telemetryEndpoint',
  'telemetryEnvironment',
  'telemetryTimeoutMs',
  'telemetrySampleRate',
  'telemetryMaxPayloadBytes',
  'autopatchPolicy',
  'autopatchMaxLines',
  'autopatchMaxAttempts',
  'autopatchMinConfidence',
  'pilotAiGroupEnabled',
  'pilotSemanticMergeThreshold',
  'pilotSemanticLexicalThreshold',
  'pilotSemanticEmbeddingThreshold',
  'pilotProviderEmbeddings',
  'pilotEmbeddingModel',
  'pilotEmbeddingCacheTtlHours',
  'pilotEmbeddingCacheMax',
  'statusAnimationMs',
  'statusAnimationEnabled',
  'updateDotFadeMs',
  'updateDotPulseEnabled',
  'updateDotColors',
];

// Keys the settings webview may update. Secrets and exfiltration-sensitive
// knobs (apiKey, telemetryEndpoint, telemetrySampleRate, update checking)
// are intentionally excluded even if present in SETTINGS_KEYS.
const WEBVIEW_FORBIDDEN_SETTINGS = new Set<string>([
  'apiKey',
  'telemetryEndpoint',
  'telemetrySampleRate',
  'updateCheckIntervalHours',
  'autoCheckUpdates',
]);
const WEBVIEW_ALLOWED_SETTINGS = new Set<string>(
  SETTINGS_KEYS.filter((key) => !WEBVIEW_FORBIDDEN_SETTINGS.has(key)),
);

async function exportSettings() {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const data: Record<string, any> = {};
  for (const key of SETTINGS_KEYS) {
    data[key] = cfg.get(key);
  }
  const uri = await vscode.window.showSaveDialog({
    saveLabel: 'Export ErrPilot Settings',
    filters: { JSON: ['json'] },
  });
  if (!uri) return;
  await vscode.workspace.fs.writeFile(uri, Buffer.from(JSON.stringify(data, null, 2), 'utf8'));
  void vscode.window.showInformationMessage('ErrPilot settings exported.');
}

async function importSettings() {
  const uri = await vscode.window.showOpenDialog({
    canSelectMany: false,
    openLabel: 'Import ErrPilot Settings',
    filters: { JSON: ['json'] },
  });
  if (!uri || uri.length === 0) return;
  const raw = await vscode.workspace.fs.readFile(uri[0]);
  const parsed = JSON.parse(new TextDecoder().decode(raw));
  const cfg = vscode.workspace.getConfiguration('errpilot');
  for (const key of SETTINGS_KEYS) {
    if (key in parsed) {
      await cfg.update(key, parsed[key], vscode.ConfigurationTarget.Global);
    }
  }
  settingsProvider?.postSettings();
  void vscode.window.showInformationMessage('ErrPilot settings imported.');
}

async function applyPreset(preset: 'local' | 'cloud' | 'ci') {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const presets: Record<string, Record<string, any>> = {
    local: {
      provider: 'ollama',
      model: '',
      providerFallbacks: [],
      providerAutoFallback: true,
      prompt: '',
      baseUrl: '',
      cache: true,
      redact: true,
      security: false,
      compact: false,
      highlight: true,
      terminalAutoSummary: true,
    },
    cloud: {
      provider: 'openai',
      model: 'gpt-4o-mini',
      providerFallbacks: [],
      providerAutoFallback: true,
      prompt: '',
      cache: true,
      redact: true,
      security: false,
      compact: false,
      highlight: true,
      terminalAutoSummary: true,
    },
    ci: {
      provider: 'openai',
      model: 'gpt-4o-mini',
      providerFallbacks: [],
      providerAutoFallback: true,
      prompt: '',
      cache: false,
      redact: true,
      compact: true,
      highlight: false,
      terminalAutoSummary: false,
    },
  };
  const selected = presets[preset];
  if (!selected) return;
  for (const [key, value] of Object.entries(selected)) {
    await cfg.update(key, value, vscode.ConfigurationTarget.Global);
  }
  settingsProvider?.postSettings();
  void vscode.window.showInformationMessage(`ErrPilot preset applied: ${preset}`);
}

async function saveWorkspaceProfile(name: string) {
  if (!extensionContext || !name) return;
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const settings: Record<string, any> = {};
  for (const key of SETTINGS_KEYS) {
    settings[key] = cfg.get(key);
  }
  const profiles = (extensionContext.workspaceState.get('errpilot.profiles') as Array<{ name: string; settings: Record<string, any> }> | undefined) || [];
  const existing = profiles.find((p) => p.name === name);
  if (existing) {
    existing.settings = settings;
  } else {
    profiles.push({ name, settings });
  }
  await extensionContext.workspaceState.update('errpilot.profiles', profiles);
  settingsProvider?.postSettings();
  void vscode.window.showInformationMessage(`ErrPilot profile saved: ${name}`);
}

async function applyWorkspaceProfile(name: string) {
  if (!extensionContext || !name) return;
  const profiles = (extensionContext.workspaceState.get('errpilot.profiles') as Array<{ name: string; settings: Record<string, any> }> | undefined) || [];
  const profile = profiles.find((p) => p.name === name);
  if (!profile) return;
  const cfg = vscode.workspace.getConfiguration('errpilot');
  for (const [key, value] of Object.entries(profile.settings)) {
    await cfg.update(key, value, vscode.ConfigurationTarget.Workspace);
  }
  settingsProvider?.postSettings();
  void vscode.window.showInformationMessage(`ErrPilot profile applied: ${name}`);
}

async function deleteWorkspaceProfile(name: string) {
  if (!extensionContext || !name) return;
  const profiles = (extensionContext.workspaceState.get('errpilot.profiles') as Array<{ name: string; settings: Record<string, any> }> | undefined) || [];
  const next = profiles.filter((p) => p.name !== name);
  await extensionContext.workspaceState.update('errpilot.profiles', next);
  settingsProvider?.postSettings();
  void vscode.window.showInformationMessage(`ErrPilot profile deleted: ${name}`);
}

async function exportWorkspaceProfiles() {
  if (!extensionContext) return;
  const profiles = (extensionContext.workspaceState.get('errpilot.profiles') as Array<{ name: string; settings: Record<string, any> }> | undefined) || [];
  const uri = await vscode.window.showSaveDialog({
    saveLabel: 'Export ErrPilot Profiles',
    filters: { JSON: ['json'] },
  });
  if (!uri) return;
  await vscode.workspace.fs.writeFile(uri, Buffer.from(JSON.stringify(profiles, null, 2), 'utf8'));
  void vscode.window.showInformationMessage('ErrPilot profiles exported.');
}

async function importWorkspaceProfiles() {
  if (!extensionContext) return;
  const uri = await vscode.window.showOpenDialog({
    canSelectMany: false,
    openLabel: 'Import ErrPilot Profiles',
    filters: { JSON: ['json'] },
  });
  if (!uri || uri.length === 0) return;
  const raw = await vscode.workspace.fs.readFile(uri[0]);
  const parsed = JSON.parse(new TextDecoder().decode(raw));
  if (!Array.isArray(parsed)) {
    void vscode.window.showErrorMessage('Invalid profiles file.');
    return;
  }
  await extensionContext.workspaceState.update('errpilot.profiles', parsed);
  settingsProvider?.postSettings();
  void vscode.window.showInformationMessage('ErrPilot profiles imported.');
}

async function resetAnimationSettings() {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  await cfg.update('statusAnimationEnabled', true, vscode.ConfigurationTarget.Global);
  await cfg.update('statusAnimationMs', 1000, vscode.ConfigurationTarget.Global);
  settingsProvider?.postSettings();
  void vscode.window.showInformationMessage('ErrPilot animation settings restored.');
}

async function resetDotColors() {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  await cfg.update('updateDotColors', { error: '#ef4444', warning: '#f59e0b', info: '' }, vscode.ConfigurationTarget.Global);
  settingsProvider?.postSettings();
  void vscode.window.showInformationMessage('ErrPilot dot colors restored.');
}

async function resetSafetyThresholds() {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  await cfg.update('fixSafetyHighThreshold', 75, vscode.ConfigurationTarget.Global);
  await cfg.update('fixSafetyMediumThreshold', 50, vscode.ConfigurationTarget.Global);
  settingsProvider?.postSettings();
  void vscode.window.showInformationMessage('ErrPilot safety thresholds restored.');
}

async function quickAddMcpServer() {
  const name = await vscode.window.showInputBox({ prompt: 'MCP server name', value: 'filesystem' });
  if (!name) return;
  const command = await vscode.window.showInputBox({ prompt: 'MCP command', value: 'npx' });
  if (!command) return;
  const argsRaw = await vscode.window.showInputBox({ prompt: 'Arguments (space separated)', value: '-y @modelcontextprotocol/server-filesystem' });
  const args = (argsRaw || '').trim().split(/\s+/).filter(Boolean);
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const current = cfg.get<any[]>('mcpServerConfigs', []) || [];
  const next = current.filter((entry) => String(entry?.name || '') !== name);
  next.push({ name, command, args, enabled: true });
  await cfg.update('mcpServerConfigs', next, vscode.ConfigurationTarget.Workspace);
  await cfg.update('mcpEnabled', true, vscode.ConfigurationTarget.Workspace);
  settingsProvider?.postSettings();
  void vscode.window.showInformationMessage(`Added MCP server "${name}" to workspace settings.`);
}

async function probeMcpServers() {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const servers = (cfg.get<any[]>('mcpServerConfigs', []) || []).filter((entry) => entry?.enabled !== false);
  if (!servers.length) {
    void vscode.window.showWarningMessage('No MCP servers configured.');
    return;
  }
  const timeoutMs = Number(cfg.get<number>('mcpTimeoutMs', 3500)) || 3500;
  const checks = await Promise.all(servers.map((server) => probeMcpServer(server, { timeoutMs })));
  const ok = checks.filter((check) => check.ok).length;
  const failed = checks.length - ok;
  if (failed === 0) {
    void vscode.window.showInformationMessage(`MCP probe passed: ${ok}/${checks.length} servers reachable.`);
  } else {
    const summary = checks.filter((check) => !check.ok).map((check) => `${check.server}: ${check.error}`).slice(0, 3).join(' | ');
    void vscode.window.showWarningMessage(`MCP probe: ${ok}/${checks.length} ok. ${summary}`);
  }
}

function getWebviewHtml(webview: vscode.Webview, context: vscode.ExtensionContext, view: 'panel' | 'sidebar' | 'settings' | 'providers' | 'diagnostics' | 'runtime' | 'prompts'): string {
  const nonce = createHash('sha256').update(`${Date.now()}-${Math.random()}`).digest('base64').slice(0, 32);
  const scriptUri = webview.asWebviewUri(
    vscode.Uri.joinPath(context.extensionUri, 'media', 'webview.js')
  );
  const styleUri = webview.asWebviewUri(
    vscode.Uri.joinPath(context.extensionUri, 'media', 'webview.css')
  );
  const brandIconUri = webview.asWebviewUri(
    vscode.Uri.joinPath(context.extensionUri, 'media', 'img', 'vsc-colored-logo.png')
  );
  const extensionVersion = String(context.extension.packageJSON.version || '0.1.0');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>ErrPilot</title>
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; img-src ${webview.cspSource} data:; style-src ${webview.cspSource} 'unsafe-inline'; script-src ${webview.cspSource} 'nonce-${nonce}';" />
  <link rel="stylesheet" href="${styleUri}">
</head>
<body>
  <div id="root" data-view="${view}"></div>
  <script nonce="${nonce}">window.__ERRPILOT_VIEW__ = "${view}"; window.__ERRPILOT_BRAND_ICON__ = "${brandIconUri}"; window.__ERRPILOT_VERSION__ = "${extensionVersion}";</script>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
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

function getPilotSemanticOptions() {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  return {
    enabled: cfg.get<boolean>('pilotAiGroupEnabled', true),
    semanticMergeThreshold: Number(cfg.get<number>('pilotSemanticMergeThreshold', 0.74)),
    lexicalMergeThreshold: Number(cfg.get<number>('pilotSemanticLexicalThreshold', 0.62)),
    embeddingMergeThreshold: Number(cfg.get<number>('pilotSemanticEmbeddingThreshold', 0.84)),
    providerEmbeddings: cfg.get<boolean>('pilotProviderEmbeddings', true),
    embeddingModel: cfg.get<string>('pilotEmbeddingModel', ''),
    cacheTtlHours: Number(cfg.get<number>('pilotEmbeddingCacheTtlHours', 24)),
    cacheMax: Number(cfg.get<number>('pilotEmbeddingCacheMax', 400)),
  };
}

function resolveAutopatchPolicy(profile: string, overrides: { maxLines?: number; maxAttempts?: number; minConfidence?: number } = {}) {
  const normalized = String(profile || 'balanced').trim().toLowerCase();
  const presets: Record<string, { maxLines: number; maxAttempts: number; minConfidence: number }> = {
    strict: { maxLines: 4, maxAttempts: 1, minConfidence: 0.8 },
    balanced: { maxLines: 8, maxAttempts: 2, minConfidence: 0.65 },
    aggressive: { maxLines: 20, maxAttempts: 4, minConfidence: 0.5 },
  };
  const base = presets[normalized] || presets.balanced;
  const pickNumber = (value: unknown, fallback: number) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };
  return {
    profile: presets[normalized] ? normalized : 'balanced',
    maxLines: Math.max(1, Math.round(pickNumber(overrides.maxLines, base.maxLines))),
    maxAttempts: Math.max(1, Math.round(pickNumber(overrides.maxAttempts, base.maxAttempts))),
    minConfidence: Math.min(1, Math.max(0, pickNumber(overrides.minConfidence, base.minConfidence))),
  };
}

function getAttachAutopatchPolicy() {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const maxLinesOverride = Number(cfg.get<number>('autopatchMaxLines', 0));
  const maxAttemptsOverride = Number(cfg.get<number>('autopatchMaxAttempts', 0));
  const minConfidenceOverride = Number(cfg.get<number>('autopatchMinConfidence', -1));
  return resolveAutopatchPolicy(String(cfg.get<string>('autopatchPolicy', 'balanced') || 'balanced'), {
    maxLines: maxLinesOverride > 0 ? maxLinesOverride : undefined,
    maxAttempts: maxAttemptsOverride > 0 ? maxAttemptsOverride : undefined,
    minConfidence: minConfidenceOverride >= 0 ? minConfidenceOverride : undefined,
  });
}

/**
 * Serialize analyses that chdir() into a workspace: process.cwd() is global
 * extension-host state, so two concurrent analyses with different cwd targets
 * would race (provider calls would resolve context/RAG paths against the
 * wrong workspace). LLM analyses are heavyweight anyway; a strict queue keeps
 * cwd scoping correct.
 */
async function runErrpilot(input: string, cwd?: string): Promise<{ raw: string; meta: any; signature?: string; location?: { file?: string; line?: number } }> {
  return withAnalysisLock(async () => {
    if (!input || !input.trim()) {
      throw new Error('No error text provided.');
    }
    const prevCwd = process.cwd();
    if (cwd) {
      try { process.chdir(cwd); } catch { /* ignore invalid cwd */ }
    }
    try {
      const options = buildEngineOptions();
      logProviderMeta('analyze request', options);
      const result = await withRetry(
        () => analyzeErrorDetailed(input, { ...options, noSpinner: true, highlight: false }),
        {
          maxAttempts: 3,
          baseDelayMs: 1500,
          maxDelayMS: 15000,
          backoffFactor: 2,
          onRetry: (attempt, error, delayMs) => {
            outputChannel?.appendLine(`[ErrPilot] Analysis retry ${attempt}/3 after ${Math.round(delayMs)}ms: ${error.message}`);
            vscode.window.setStatusBarMessage(`Retrying analysis (${attempt}/3)...`, 3000);
          },
        }
      );
      const requestedProvider = resolveProviderConfig(options);
      const runtimeProvider = result.meta?.provider || requestedProvider.provider;
      setProviderUiState({
        state: 'connected',
        text: `Provider: ${getProviderLabel(runtimeProvider)}`,
        provider: runtimeProvider,
        detail: runtimeProvider !== requestedProvider.provider
          ? `${getProviderLabel(requestedProvider.provider)} failed over to ${getProviderLabel(runtimeProvider)} for analysis.`
          : `${getProviderLabel(runtimeProvider)} responded to analysis request.`,
        checkedAt: Date.now(),
        consecutiveFailures: providerUiState.consecutiveFailures,
      });
      const sig = extractSignature(result.raw);
      return { raw: result.raw || '', meta: result.meta || {}, signature: sig.signature, location: sig.location };
    } finally {
      if (cwd) {
        try { process.chdir(prevCwd); } catch { /* ignore restore failure */ }
      }
    }
  });
}

let fixCancellationTokenSource: vscode.CancellationTokenSource | null = null;

async function runErrpilotFix(input: string, cwd?: string, token?: vscode.CancellationToken): Promise<{ raw: string; formatted: string; meta: any; signature?: string; location?: { file?: string; line?: number } }> {
  return withAnalysisLock(async () => {
    if (!input || !input.trim()) {
      throw new Error('No error text provided.');
    }
    const prevCwd = process.cwd();
    if (cwd) {
      try { process.chdir(cwd); } catch { /* ignore invalid cwd */ }
    }
    try {
      const options = buildEngineOptions();
    logProviderMeta('fix request', options);
    const result = await withRetry(
      () => {
        if (token?.isCancellationRequested) {
          throw new Error('Fix generation cancelled.');
        }
        return analyzeFixDetailed(input, { ...options, noSpinner: true, highlight: false });
      },
      {
        maxAttempts: 3,
        baseDelayMs: 1500,
        maxDelayMS: 15000,
        backoffFactor: 2,
        onRetry: (attempt, error, delayMs) => {
          if (token?.isCancellationRequested) {
            throw new Error('Fix generation cancelled.');
          }
          outputChannel?.appendLine(`[ErrPilot] Fix retry ${attempt}/3 after ${Math.round(delayMs)}ms: ${error.message}`);
          vscode.window.setStatusBarMessage(`Retrying fix generation (${attempt}/3)...`, 3000);
        },
      }
    );
    const requestedProvider = resolveProviderConfig(options);
    const runtimeProvider = result.meta?.provider || requestedProvider.provider;
    setProviderUiState({
      state: 'connected',
      text: `Provider: ${getProviderLabel(runtimeProvider)}`,
      provider: runtimeProvider,
      detail: runtimeProvider !== requestedProvider.provider
        ? `${getProviderLabel(requestedProvider.provider)} failed over to ${getProviderLabel(runtimeProvider)} for fix mode.`
        : `${getProviderLabel(runtimeProvider)} responded to fix request.`,
      checkedAt: Date.now(),
      consecutiveFailures: providerUiState.consecutiveFailures,
    });
    const diff = extractDiff(result.raw || '');
    const diffBody = diff
      ? diff.split('\n').slice(1).join('\n').trim()
      : '';
    const policyEnabled = options.policy ?? true;
    if (policyEnabled && diffBody) {
      result.meta = result.meta || {};
      result.meta.policy = runPolicyChecks(diffBody, {
        maxLineLength: Number(options.policyMaxLine || 140),
      });
      publishPolicyDiagnostics(result.meta.policy, cwd);
    }
    if (diffBody) {
      result.meta = result.meta || {};
      result.meta.diffIntelligence = buildDiffIntelligence(diffBody);
      if (options.streamCommentary) {
        streamDiffIntelToViews(result.meta.diffIntelligence);
      }
      if (options.memory !== false && options.teamMemoryEnabled !== false) {
        result.meta.similarFixes = searchSimilarFixes(result.raw || input, {
          rootDir: cwd || getWorkspaceRoot() || process.cwd(),
          topK: Number(options.memoryTopK) || 5,
          mode: 'fix',
          environment: options.memoryEnv,
          customPaths: options.memoryCustomPaths,
        });
      }
    }
    const sig = extractSignature(result.raw);
    const skills = result.meta?.skills?.selected || [];
    setLastAppliedSkills(skills.map((s: any) => ({ id: s.id || '', name: s.name || '' })));
    return { raw: result.raw || '', formatted: result.formatted || result.raw || '', meta: result.meta || {}, signature: sig.signature, location: sig.location };
  } finally {
    if (cwd) {
      try { process.chdir(prevCwd); } catch { /* ignore restore failure */ }
    }
  }
  });
}

async function startLiveFix(logPath: string, autoApplySafe: boolean, maxLines: number) {
  if (!logPath) return;
  if (liveFixAutoApply && !vscode.workspace.isTrusted) {
    void vscode.window.showWarningMessage('Workspace is not trusted; Live Fix auto-apply is disabled. Trust the workspace to enable.');
    liveFixAutoApply = false;
  }
  stopLiveFix();
  liveFixPath = logPath;
  liveFixAutoApply = autoApplySafe;
  liveFixMaxLines = maxLines;
  liveFixLastHash = '';
  setStatus(`Live Fix: watching ${path.basename(logPath)}`);
  postLiveFixStatus(true, logPath);
  const cwd = getRunCwd(logPath);

  const runOnce = async () => {
    try {
      const buffer = fs.readFileSync(logPath, 'utf8');
      if (!buffer.trim()) return;
      const result = await runErrpilotFix(buffer, cwd);
      const diff = extractDiff(result.raw);
      const safety = extractFixSafety(result.raw);
      const safetyScore = computeFixSafetyScore(safety);
      if (diff) {
        lastDiff = { text: diff, baseDir: cwd };
        const files = parsePatchBlocks(diff, getFileStats);
        postToOpenViews({
          type: 'result',
          text: result.formatted,
          diff,
          diffFiles: files,
          fixSafety: safety,
          fixSafetyScore: safetyScore ?? undefined,
          ...buildInsightsPayload(result.meta),
        });
        const hash = diff ? createHash('sha1').update(diff).digest('hex') : '';
        if (hash === liveFixLastHash) return;
        liveFixLastHash = hash;
        if (liveFixAutoApply) {
          const changed = countDiffChangedLines(diff);
          const cfg = vscode.workspace.getConfiguration('errpilot');
          const minConfidence = cfg.get<number>('liveFixMinConfidence', 0.6);
          const minSafetyScore = cfg.get<number>('liveFixMinSafetyScore', 0.5);
          const requirePolicyPass = cfg.get<boolean>('liveFixRequirePolicyPass', true);

          const confidenceScore = result.meta?.analysisConfidence?.score || 0;
          const policyViolations = result.meta?.policy?.violations?.length || 0;
          const hasHighSeverityPolicy = result.meta?.policy?.violations?.some((v: any) => v.severity === 'high') || false;

          const confidenceOk = confidenceScore >= minConfidence;
          const safetyOk = (safetyScore ?? 0) >= minSafetyScore;
          const policyOk = !requirePolicyPass || (policyViolations === 0 && !hasHighSeverityPolicy);
          const sizeOk = changed <= liveFixMaxLines;

          if (confidenceOk && safetyOk && policyOk && sizeOk) {
            const trusted = vscode.workspace.isTrusted;
            const preview = diff.split('\n').slice(0, 12).join('\n');
            const choice = await vscode.window.showInformationMessage(
              `Live Fix proposes ${changed} line(s) change (confidence: ${Math.round(confidenceScore * 100)}%, safety: ${Math.round((safetyScore ?? 0) * 100)}%). Preview:\n${preview}${changed > 12 ? '\n...' : ''}`,
              { modal: true, detail: trusted ? 'Workspace is trusted.' : 'WARNING: workspace is NOT trusted.' },
              'Apply',
              'Skip'
            );
            if (choice === 'Apply') {
              await applyPatchToWorkspace(diff);
              void vscode.window.showInformationMessage(`Live Fix applied (${changed} lines).`);
            } else {
              void vscode.window.showInformationMessage('Live Fix skipped.');
            }
          } else {
            const reasons: string[] = [];
            if (!confidenceOk) reasons.push(`confidence ${Math.round(confidenceScore * 100)}% < ${Math.round(minConfidence * 100)}%`);
            if (!safetyOk) reasons.push(`safety ${Math.round((safetyScore ?? 0) * 100)}% < ${Math.round(minSafetyScore * 100)}%`);
            if (!policyOk) reasons.push(`policy violations: ${policyViolations}`);
            if (!sizeOk) reasons.push(`${changed} lines > ${liveFixMaxLines} max`);
            void vscode.window.showWarningMessage(
              `Live Fix auto-apply skipped: ${reasons.join('; ')}`
            );
          }
        }
      } else {
        postToOpenViews({
          type: 'result',
          text: result.formatted,
          diff: 'No diff found.',
          diffFiles: [],
          fixSafety: safety,
          fixSafetyScore: safetyScore ?? undefined,
          ...buildInsightsPayload(result.meta),
        });
      }
    } catch (err: any) {
      void vscode.window.showErrorMessage(err?.message || 'Live Fix failed.');
    }
  };

  await runOnce();
  try {
    liveFixWatcher = fs.watch(logPath, () => {
      if (liveFixDebounce) clearTimeout(liveFixDebounce);
      liveFixDebounce = setTimeout(runOnce, 300);
    });
    liveFixWatcher.on('error', (err) => {
      void vscode.window.showErrorMessage(`Live Fix watcher error: ${err.message}`);
    });
  } catch (err: any) {
    void vscode.window.showErrorMessage(`Cannot watch ${logPath}: ${err?.message || 'unknown error'}`);
  }
}

function stopLiveFix() {
  if (liveFixWatcher) {
    liveFixWatcher.close();
    liveFixWatcher = null;
  }
  liveFixPath = null;
  liveFixLastHash = '';
  if (liveFixDebounce) {
    clearTimeout(liveFixDebounce);
    liveFixDebounce = null;
  }
  postLiveFixStatus(false, null);
}

function extractSection(text: string, header: string, stops: string[]): string | null {
  const start = text.indexOf(header);
  if (start === -1) return null;
  const tail = text.slice(start + header.length);
  let end = tail.length;
  for (const stop of stops) {
    const idx = tail.indexOf(stop);
    if (idx >= 0 && idx < end) end = idx;
  }
  const body = tail.slice(0, end).trim();
  return body || null;
}

function extractFixSafety(text: string): string | null {
  return extractSection(text, '✅ Why this fix is safe:', ['📁 Patched Files:', '🧾 Diff:', '🧪 Tests:', '⚠️ Notes:']);
}

function computeFixSafetyScore(text: string | null, diff?: string, policy?: any): number | null {
  if (!text || !text.trim()) return null;
  const lower = text.toLowerCase();
  let score = 0.5;

  if (/minimal|localized|scoped|narrow|small change|tiny diff|small diff|one-?line/.test(lower)) score += 0.18;
  if (/single file|one file|single module/.test(lower)) score += 0.08;
  if (/no behavior change|non-?breaking|backwards compatible|backward compatible|safe|no runtime impact/.test(lower)) score += 0.18;
  if (/tests?|tested|verified|validated|lint|build/.test(lower)) score += 0.12;
  if (/docs? only|comments? only|formatting only|refactor only/.test(lower)) score += 0.06;
  if (/risk|breaking|side effect|unsafe|unknown|impact|needs review|unverified/.test(lower)) score -= 0.22;
  if (/large change|many files|broad change|touches many files/.test(lower)) score -= 0.12;

  if (diff) {
    const blocks = parsePatchBlocks(diff, getFileStats);
    const totalFiles = blocks.length;
    const totalLines = blocks.reduce((sum, b) => sum + b.added + b.removed, 0);
    const highRisk = blocks.filter((b) => b.risk === 'high').length;

    if (totalFiles === 1) score += 0.1;
    else if (totalFiles > 3) score -= 0.1;

    if (totalLines <= 10) score += 0.15;
    else if (totalLines <= 30) score += 0.05;
    else if (totalLines > 100) score -= 0.15;

    if (highRisk > 0) score -= 0.2 * highRisk;
  }

  if (policy) {
    const violations = policy.violations || [];
    const highSeverity = violations.filter((v: any) => v.severity === 'high').length;
    if (highSeverity > 0) score -= 0.25 * highSeverity;
    if (violations.length > 3) score -= 0.1;
  }

  return Math.max(0.05, Math.min(0.95, score));
}

function withFixSafety(payload: Record<string, unknown>, text: string) {
  const safety = extractFixSafety(text);
  const diff = (payload as any).diff || '';
  const policy = (payload as any).policy || null;
  const safetyScore = computeFixSafetyScore(safety, diff !== 'No diff found.' ? diff : undefined, policy);
  return { ...payload, fixSafety: safety, fixSafetyScore: safetyScore ?? undefined };
}

function buildInsightsPayload(meta: any) {
  const confidence = meta?.analysisConfidence || null;
  const calibration = confidence?.calibration || null;
  const triage = meta?.triage || null;
  const citations = Array.isArray(meta?.ragCitations) ? meta.ragCitations : [];
  const rag = meta?.rag || null;
  const mcp = meta?.mcp || null;
  const memory = meta?.memory || null;
  const policy = meta?.policy || null;
  const diffIntelligence = meta?.diffIntelligence || null;
  const similarFixes = Array.isArray(meta?.similarFixes) ? meta.similarFixes : [];
  const skills = meta?.skills || null;
  const diff = meta?.diff || null;
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const memoryCustomPaths = cfg.get<string[]>('memoryCustomPaths') || [];
  const mcpCustomPaths = cfg.get<string[]>('mcpCustomPaths') || [];
  const mcpSources = detectMcpSources({ rootDir: getWorkspaceRoot() || process.cwd(), customPaths: mcpCustomPaths });
  const memoryStats = getTeamMemoryStats({ rootDir: getWorkspaceRoot() || process.cwd(), customPaths: memoryCustomPaths });

  let fixConfidence = confidence;
  if (diff && confidence) {
    const blocks = parsePatchBlocks(diff, getFileStats);
    const totalFiles = blocks.length;
    const totalLines = blocks.reduce((sum, b) => sum + b.added + b.removed, 0);
    const highRisk = blocks.filter((b) => b.risk === 'high').length;
    const policyViolations = policy?.violations?.length || 0;

    let adjustment = 0;
    if (totalFiles === 1) adjustment += 0.05;
    else if (totalFiles > 3) adjustment -= 0.1;

    if (totalLines <= 10) adjustment += 0.1;
    else if (totalLines > 100) adjustment -= 0.1;

    if (highRisk > 0) adjustment -= 0.15 * highRisk;
    if (policyViolations > 0) adjustment -= 0.1 * policyViolations;

    const baseScore = confidence.score || 0.5;
    fixConfidence = {
      ...confidence,
      score: Math.max(0, Math.min(1, baseScore + adjustment)),
      level: baseScore + adjustment > 0.8 ? 'high' : baseScore + adjustment > 0.5 ? 'medium' : 'low',
      calibration: {
        ...calibration,
        reason: `${calibration?.reason || ''} [Fix: ${totalFiles} file(s), ${totalLines} lines, ${highRisk} high-risk, ${policyViolations} policy violations]`.trim(),
      },
    };
  }

  if (skills?.selected?.length) {
    void recordSkillUsage({
      timestamp: new Date().toISOString(),
      mode: skills.mode || 'analyze',
      environment: skills.environment || 'auto',
      skills: skills.selected.map((s: any) => ({
        id: s.id || '',
        name: s.name || '',
        score: s.score || 0,
        sourceType: s.sourceType || 'builtin',
      })),
      errorSample: '',
    });
  }

  return {
    confidence: fixConfidence,
    confidenceReason: fixConfidence?.calibration?.reason || '',
    triage,
    rag,
    mcp,
    memory,
    citations,
    policy,
    diffIntelligence,
    similarFixes,
    mcpSources,
    memoryStats,
    skills,
  };
}

function streamDiffIntelToViews(diffIntelligence: any) {
  const hunks = Array.isArray(diffIntelligence?.hunks) ? diffIntelligence.hunks : [];
  if (!hunks.length) return;
  let index = 0;
  const timer = setInterval(() => {
    if (index >= hunks.length) {
      clearInterval(timer);
      return;
    }
    const hunk = hunks[index];
    postToOpenViews({ type: 'status', text: `Diff Intel ${index + 1}/${hunks.length}: ${hunk.commentary}` });
    index += 1;
  }, 120);
}

function extractSignature(text: string): { signature: string; location?: { file?: string; line?: number } } {
  if (!text) return { signature: '' };
  const match = text.match(/Error Detected:\\s*([^\\n]+)/i);
  const signature = match ? match[1].trim() : '';
  const where = text.match(/Where:\\s*([^\\n]+)/i) || text.match(/Location:\\s*([^\\n]+)/i);
  let file: string | undefined;
  let line: number | undefined;
  if (where) {
    const lineMatch = where[1].match(/(\\d+)/);
    if (lineMatch) line = Number(lineMatch[1]);
    const fileMatch = where[1].match(/([A-Za-z0-9_./-]+\\.[A-Za-z0-9]+)/);
    if (fileMatch) file = fileMatch[1];
  }
  const generic = !signature ? text.match(/(TypeError|ReferenceError|SyntaxError|NullPointerException|IndexError|KeyError|ValueError|panic:|Segmentation fault)/i) : null;
  return { signature: signature || (generic ? generic[1] : ''), location: { file, line } };
}

function formatSteps(steps: Array<{ label: string; ms: number }>): string {
  if (!steps.length) return 'Idle';
  return steps.map((step) => `${step.label.padEnd(22)} ${step.ms}ms`).join('\n');
}

function buildEngineOptions() {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  return {
    provider: cfg.get<string>('provider'),
    model: cfg.get<string>('model'),
    apiKey: cfg.get<string>('apiKey'),
    prompt: cfg.get<string>('prompt'),
    promptTopK: cfg.get<number>('promptTopK'),
    promptMaxChars: cfg.get<number>('promptMaxChars'),
    promptEnv: cfg.get<string>('promptEnvironment'),
    promptCustomPaths: cfg.get<string[]>('promptCustomPaths'),
    providerFallbacks: cfg.get<string[]>('providerFallbacks'),
    providerAutoFallback: cfg.get<boolean>('providerAutoFallback'),
    baseUrl: cfg.get<string>('baseUrl'),
    mcpEnabled: cfg.get<boolean>('mcpEnabled'),
    mcpServers: cfg.get<any[]>('mcpServerConfigs'),
    mcpTimeoutMs: cfg.get<number>('mcpTimeoutMs'),
    mcpMaxContextChars: cfg.get<number>('mcpMaxContextChars'),
    mcpMaxCalls: cfg.get<number>('mcpMaxCalls'),
    mcpEnv: cfg.get<string>('mcpEnvironment'),
    mcpCustomPaths: cfg.get<string[]>('mcpCustomPaths'),
    ragEnabled: cfg.get<boolean>('ragEnabled'),
    ragTopK: cfg.get<number>('ragTopK'),
    ragMaxChars: cfg.get<number>('ragMaxChars'),
    ragEnv: cfg.get<string>('ragEnvironment'),
    ragAutoBuild: cfg.get<boolean>('ragAutoBuild'),
    ragCustomPaths: cfg.get<string[]>('ragCustomPaths'),
    triage: cfg.get<boolean>('triageEnabled'),
    multiAgent: cfg.get<boolean>('triageEnabled'),
    triageEnv: cfg.get<string>('triageEnvironment'),
    triageProfile: cfg.get<string>('triageProfile'),
    telemetry: cfg.get<boolean>('telemetry'),
    telemetryEndpoint: cfg.get<string>('telemetryEndpoint'),
    telemetryEnv: cfg.get<string>('telemetryEnvironment'),
    telemetryTimeoutMs: cfg.get<number>('telemetryTimeoutMs'),
    telemetrySampleRate: cfg.get<number>('telemetrySampleRate'),
    telemetryMaxPayloadBytes: cfg.get<number>('telemetryMaxPayloadBytes'),
    calibrateConfidence: cfg.get<boolean>('confidenceCalibrate'),
    skills: cfg.get<boolean>('skillsEnabled'),
    skillsEnv: cfg.get<string>('skillsEnvironment'),
    skillsCustomPaths: cfg.get<string[]>('skillsCustomPaths'),
    policy: cfg.get<boolean>('policyEnabled'),
    policyMaxLine: cfg.get<number>('policyMaxLineLength'),
    streamCommentary: cfg.get<boolean>('streamDiffIntelligence'),
    teamMemoryEnabled: cfg.get<boolean>('teamMemoryEnabled'),
    memory: cfg.get<boolean>('teamMemoryEnabled'),
    memoryTopK: cfg.get<number>('memoryTopK'),
    memoryMaxChars: cfg.get<number>('memoryMaxChars'),
    memoryEnv: cfg.get<string>('memoryEnvironment'),
    memoryCustomPaths: cfg.get<string[]>('memoryCustomPaths'),
    cache: cfg.get<boolean>('cache'),
    cacheTtlHours: cfg.get<number>('cacheTtlHours'),
    redact: cfg.get<boolean>('redact'),
    redactEmails: cfg.get<boolean>('redactEmails'),
    redactSource: 'vscode',
    pluginSource: 'vscode',
    theme: cfg.get<string>('theme'),
    compact: cfg.get<boolean>('compact'),
    highlight: cfg.get<boolean>('highlight'),
    security: cfg.get<boolean>('security'),
    debug: cfg.get<boolean>('debug'),
  };
}

async function runProviderDoctor(): Promise<string> {
  const cfg = resolveProviderConfig(buildEngineOptions());
  logDebug(`provider doctor report: ${cfg.provider} model=${cfg.model || 'n/a'} baseUrl=${cfg.baseUrl || 'n/a'} host=${cfg.host || 'n/a'}`);
  const lines: string[] = [];
  lines.push(`Provider: ${cfg.provider}`);
  lines.push(`Provider fallback: ${cfg.providerAutoFallback !== false ? 'auto+manual' : 'manual only'}`);
  if (Array.isArray(cfg.providerFallbacks) && cfg.providerFallbacks.length > 0) {
    lines.push(`Provider fallbacks: ${cfg.providerFallbacks.join(', ')}`);
  }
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
    const probe = await queryProvider(cfg, prompt);
    const selectedProvider = (probe as any)?.stats?.providerExecution?.selectedProvider || cfg.provider;
    const selectedModel = (probe as any)?.stats?.providerExecution?.selectedModel || cfg.model;
    const usedFallback = Boolean((probe as any)?.stats?.providerExecution?.usedFallback);
    lines.push(`Probe: ok (${selectedProvider}${selectedModel ? `:${selectedModel}` : ''})`);
    if (usedFallback) {
      lines.push('Probe fallback: used');
    }
  } catch (err: any) {
    lines.push(`Probe: failed (${err?.message || 'error'})`);
  }
  return lines.join('\n');
}

function getPromptsDir(): string | null {
  if (process.env.ERRPILOT_PROMPTS_DIR) return process.env.ERRPILOT_PROMPTS_DIR;
  const workspacePrompts = getWorkspaceRoot()
    ? path.join(getWorkspaceRoot() as string, 'prompts')
    : null;
  const extensionPrompts = extensionContext ? path.join(extensionContext.extensionPath, 'prompts') : null;
  if (workspacePrompts && fs.existsSync(workspacePrompts)) return workspacePrompts;
  if (extensionPrompts && fs.existsSync(extensionPrompts)) return extensionPrompts;
  return null;
}

async function openPromptsFolder() {
  const dir = getPromptsDir();
  if (!dir) {
    void vscode.window.showErrorMessage('No prompts folder found. Open a workspace to create /prompts.');
    return;
  }
  const uri = vscode.Uri.file(dir);
  await vscode.commands.executeCommand('revealFileInOS', uri);
}

async function createPromptTemplate() {
  const root = getWorkspaceRoot();
  if (!root) {
    void vscode.window.showErrorMessage('Open a workspace to create a prompt template.');
    return;
  }
  const dir = path.join(root, 'prompts');
  fs.mkdirSync(dir, { recursive: true });
  let base = 'new-template';
  let name = `${base}.md`;
  let counter = 1;
  while (fs.existsSync(path.join(dir, name))) {
    name = `${base}-${counter}.md`;
    counter += 1;
  }
  const template = [
    '---',
    'title: New Prompt Template',
    'tags:',
    '  - tag',
    '---',
    '',
    'Describe the framework-specific guidance here.',
    '',
  ].join('\n');
  const filePath = path.join(dir, name);
  fs.writeFileSync(filePath, template, 'utf8');
  const doc = await vscode.workspace.openTextDocument(filePath);
  await vscode.window.showTextDocument(doc);
  void vscode.window.showInformationMessage(`Created prompt template: ${name}`);
  promptsProvider?.postPrompts();
}

async function createPromptTemplateFromSelection() {
  const root = getWorkspaceRoot();
  if (!root) {
    void vscode.window.showErrorMessage('Open a workspace to create a prompt template.');
    return;
  }
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.selection.isEmpty) {
    void vscode.window.showWarningMessage('Select some text to seed the prompt template.');
    return;
  }
  const selected = editor.document.getText(editor.selection).trim();
  const dir = path.join(root, 'prompts');
  fs.mkdirSync(dir, { recursive: true });
  let base = 'from-selection';
  let name = `${base}.md`;
  let counter = 1;
  while (fs.existsSync(path.join(dir, name))) {
    name = `${base}-${counter}.md`;
    counter += 1;
  }
  const template = [
    '---',
    'title: Prompt From Selection',
    'tags:',
    '  - tag',
    '---',
    '',
    selected,
    '',
  ].join('\n');
  const filePath = path.join(dir, name);
  fs.writeFileSync(filePath, template, 'utf8');
  const doc = await vscode.workspace.openTextDocument(filePath);
  await vscode.window.showTextDocument(doc);
  void vscode.window.showInformationMessage(`Created prompt template: ${name}`);
  promptsProvider?.postPrompts();
}

function loadPromptPreview(name: string): string {
  const dir = getPromptsDir();
  if (!dir) return 'No prompts directory found.';
  const file = path.join(dir, `${name}.md`);
  if (!fs.existsSync(file)) return 'Prompt not found.';
  try {
    const content = fs.readFileSync(file, 'utf8');
    const lines = content.split('\n').slice(0, 40).join('\n');
    return lines.trim() || 'Prompt is empty.';
  } catch {
    return 'Unable to read prompt.';
  }
}

type PromptTemplateEntry = {
  name: string;
  title?: string;
  tags: string[];
  summary?: string;
};

function parseFrontmatter(content: string): { meta: Record<string, string | string[]>; body: string } {
  const trimmed = content.trimStart();
  if (!trimmed.startsWith('---')) return { meta: {}, body: content };
  const endIndex = trimmed.indexOf('\n---', 3);
  if (endIndex === -1) return { meta: {}, body: content };
  const rawFrontmatter = trimmed.slice(3, endIndex).trim();
  const body = trimmed.slice(endIndex + 4).trimStart();
  const meta: Record<string, string | string[]> = {};
  let currentKey = '';
  for (const line of rawFrontmatter.split('\n')) {
    const keyMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (keyMatch) {
      const key = keyMatch[1].toLowerCase();
      const value = keyMatch[2].trim();
      currentKey = key;
      if (key === 'tags') {
        if (value.startsWith('[') && value.endsWith(']')) {
          const inner = value.slice(1, -1);
          meta.tags = inner.split(',').map((t) => t.trim()).filter(Boolean);
        } else if (value) {
          meta.tags = value.split(',').map((t) => t.trim()).filter(Boolean);
        } else {
          meta.tags = [];
        }
      } else if (value) {
        meta[key] = value;
      }
      continue;
    }
    const listMatch = line.match(/^-\s*(.+)$/);
    if (listMatch && currentKey === 'tags') {
      const tags = Array.isArray(meta.tags) ? meta.tags : [];
      tags.push(listMatch[1].trim());
      meta.tags = tags;
    }
  }
  return { meta, body };
}

function summarizePromptBody(body: string): string {
  const lines = body.split('\n').map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return '';
  return lines[0].slice(0, 140);
}

function listPromptTemplateEntries(): PromptTemplateEntry[] {
  const dir = getPromptsDir();
  if (!dir || !fs.existsSync(dir)) return [];
  const entries: PromptTemplateEntry[] = [];
  const files = fs.readdirSync(dir).filter((file) => file.endsWith('.md') && file.toLowerCase() !== 'readme.md');
  for (const file of files) {
    const name = path.basename(file, '.md').toLowerCase();
    if (!name) continue;
    try {
      const content = fs.readFileSync(path.join(dir, file), 'utf8');
      const parsed = parseFrontmatter(content);
      const tags = Array.isArray(parsed.meta.tags) ? (parsed.meta.tags as string[]) : [];
      const title = typeof parsed.meta.title === 'string' ? parsed.meta.title : '';
      const summary = summarizePromptBody(parsed.body);
      entries.push({ name, title: title || undefined, tags, summary: summary || undefined });
    } catch {
      entries.push({ name, tags: [] });
    }
  }
  return entries;
}

function postPromptTemplates(webview: vscode.Webview) {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const active = cfg.get<string>('prompt', '');
  const items = listPromptTemplateEntries();
  void webview.postMessage({ type: 'prompts:data', items, active });
}

async function applyPromptTemplate(name: string) {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  await cfg.update('prompt', name || '', vscode.ConfigurationTarget.Global);
  const active = cfg.get<string>('prompt', '');
  postToOpenViews({ type: 'prompts:active', active });
  promptsProvider?.postPrompts();
  settingsProvider?.postSettings();
  if (active) {
    void vscode.window.showInformationMessage(`ErrPilot prompt template set to ${active}`);
  } else {
    void vscode.window.showInformationMessage('ErrPilot prompt template cleared.');
  }
}

function normalizeCheckerLabel(raw: string): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  const stripped = value.startsWith('ErrPilot/') ? value.slice('ErrPilot/'.length) : value;
  const normalized = stripped.toLowerCase();
  if (normalized === 'php -l') return 'php';
  if (normalized === 'csharp') return 'csc';
  return stripped;
}

function collectSyntaxCheckerStats() {
  const byChecker = new Map<string, { count: number; files: Set<string> }>();
  syntaxDiagnostics.forEach((uri, list) => {
    for (const item of list) {
      const source = normalizeCheckerLabel(String(item.source || ''));
      if (!source) continue;
      const bucket = byChecker.get(source) || { count: 0, files: new Set<string>() };
      bucket.count += 1;
      bucket.files.add(uri.fsPath);
      byChecker.set(source, bucket);
    }
  });
  return Array.from(byChecker.entries())
    .map(([checker, info]) => ({ checker, count: info.count, files: info.files.size }))
    .sort((a, b) => (b.count - a.count) || a.checker.localeCompare(b.checker));
}

function buildSyntaxCheckerStatusLine(): string {
  const stats = collectSyntaxCheckerStats();
  if (!stats.length) return 'Syntax checkers: none yet.';
  const parts = stats.slice(0, 8).map((item) => `${item.checker}${item.count > 1 ? ` (${item.count})` : ''}`);
  const suffix = stats.length > 8 ? ` +${stats.length - 8} more` : '';
  return `Syntax checkers: ${parts.join(' · ')}${suffix}`;
}

function buildConfidenceCalibrationStatusLine(): string {
  try {
    const payload = getConfidenceObservability({ top: 1, recent: 1 });
    const summary = payload?.summary || {};
    const total = Number(summary.total || 0);
    if (!total) return 'Confidence: no history yet.';
    const successRate = Math.round(Number(summary.successRate || 0) * 100);
    const topCommand = Array.isArray(payload?.topCommands) && payload.topCommands.length
      ? String(payload.topCommands[0]?.name || '')
      : '';
    return `Confidence: ${total} runs • success ${successRate}%${topCommand ? ` • top ${topCommand}` : ''}`;
  } catch {
    return 'Confidence: unavailable';
  }
}

function buildTriageStatusLine(): string {
  try {
    const payload = getTriageObservability({ top: 1, recent: 1 });
    const summary = payload?.summary || {};
    const total = Number(summary.total || 0);
    if (!total) return 'Triage: no history yet.';
    const laneFailure = Math.round(Number(summary.laneFailureRate || 0) * 100);
    const topProfile = Array.isArray(payload?.topProfiles) && payload.topProfiles.length
      ? String(payload.topProfiles[0]?.name || '')
      : '';
    return `Triage: ${total} runs • lane failure ${laneFailure}%${topProfile ? ` • top ${topProfile}` : ''}`;
  } catch {
    return 'Triage: unavailable';
  }
}

function buildCacheStatusLine(): string {
  try {
    const payload = getCacheObservability({ top: 1, recent: 1 });
    const summary = payload?.summary || {};
    const events = Number(summary.totalEvents || 0);
    if (!events) return 'Cache: no history yet.';
    const hitRate = Math.round(Number(summary.hitRate || 0) * 100);
    const active = Number(summary.activeEntries || 0);
    return `Cache: ${events} events • hit ${hitRate}% • active ${active}`;
  } catch {
    return 'Cache: unavailable';
  }
}

function buildSummaryStatusLine(): string {
  try {
    const payload = getSummaryObservability({ top: 1, recent: 1 });
    const summary = payload?.summary || {};
    const runs = Number(summary.totalRuns || 0);
    if (!runs) return 'Summary: no history yet.';
    const avgItems = Number(summary.avgItemsPerRun || 0);
    const topCommand = Array.isArray(payload?.topCommands) && payload.topCommands.length
      ? String(payload.topCommands[0]?.name || '')
      : '';
    return `Summary: ${runs} runs • avg items ${avgItems.toFixed(1)}${topCommand ? ` • top ${topCommand}` : ''}`;
  } catch {
    return 'Summary: unavailable';
  }
}

function buildBatchStatusLine(): string {
  try {
    const payload = getBatchObservability({ top: 1, recent: 1 });
    const summary = payload?.summary || {};
    const runs = Number(summary.totalRuns || 0);
    if (!runs) return 'Batch: no history yet.';
    const avgBlocks = Number(summary.avgBlocksPerRun || 0);
    const topCommand = Array.isArray(payload?.topCommands) && payload.topCommands.length
      ? String(payload.topCommands[0]?.name || '')
      : '';
    return `Batch: ${runs} runs • avg blocks ${avgBlocks.toFixed(1)}${topCommand ? ` • top ${topCommand}` : ''}`;
  } catch {
    return 'Batch: unavailable';
  }
}

function buildIncidentStatusLine(): string {
  try {
    const payload = getIncidentObservability({ top: 1, recent: 1 });
    const summary = payload?.summary || {};
    const total = Number(summary.total || 0);
    if (!total) return 'Incident: no history yet.';
    const successRate = Math.round(Number(summary.successRate || 0) * 100);
    const topStage = Array.isArray(payload?.topStages) && payload.topStages.length
      ? String(payload.topStages[0]?.name || '')
      : '';
    return `Incident: ${total} events • success ${successRate}%${topStage ? ` • top ${topStage}` : ''}`;
  } catch {
    return 'Incident: unavailable';
  }
}

function buildTelemetryStatusLine(): string {
  try {
    const payload = getTelemetryObservability({ top: 1, recent: 1 });
    const summary = payload?.summary || {};
    const total = Number(summary.total || 0);
    if (!total) return 'Telemetry: no history yet.';
    const delivery = Math.round(Number(summary.deliveryRate || 0) * 100);
    const success = Math.round(Number(summary.successRate || 0) * 100);
    const topEvent = Array.isArray(payload?.topEvents) && payload.topEvents.length
      ? String(payload.topEvents[0]?.name || '')
      : '';
    return `Telemetry: ${total} events • delivery ${delivery}% • success ${success}%${topEvent ? ` • top ${topEvent}` : ''}`;
  } catch {
    return 'Telemetry: unavailable';
  }
}

function buildRedactStatusLine(): string {
  try {
    const payload = getRedactObservability({ top: 1, recent: 1 });
    const summary = payload?.summary || {};
    const total = Number(summary.total || 0);
    if (!total) return 'Redaction: no history yet.';
    const changed = Math.round(Number(summary.changedRate || 0) * 100);
    const topRule = Array.isArray(payload?.topRules) && payload.topRules.length
      ? String(payload.topRules[0]?.name || '')
      : '';
    return `Redaction: ${total} runs • changed ${changed}%${topRule ? ` • top ${topRule}` : ''}`;
  } catch {
    return 'Redaction: unavailable';
  }
}

function buildPluginsStatusLine(): string {
  try {
    const payload = getPluginObservability({ top: 1, recent: 1 });
    const summary = payload?.summary || {};
    const total = Number(summary.total || 0);
    if (!total) return 'Plugins: no history yet.';
    const matched = Math.round(Number(summary.matchRate || 0) * 100);
    const returned = Math.round(Number(summary.returnRate || 0) * 100);
    const topPlugin = Array.isArray(payload?.topPlugins) && payload.topPlugins.length
      ? String(payload.topPlugins[0]?.name || '')
      : '';
    return `Plugins: ${total} runs • match ${matched}% • return ${returned}%${topPlugin ? ` • top ${topPlugin}` : ''}`;
  } catch {
    return 'Plugins: unavailable';
  }
}

function buildRollbackStatusLine(): string {
  try {
    const payload = getRollbackObservability({ top: 1, recent: 1 });
    const summary = payload?.summary || {};
    const total = Number(summary.total || 0);
    if (!total) return 'Rollback: no history yet.';
    const success = Math.round(Number(summary.successRate || 0) * 100);
    const topOp = Array.isArray(payload?.topOperations) && payload.topOperations.length
      ? String(payload.topOperations[0]?.name || '')
      : '';
    return `Rollback: ${total} events • success ${success}%${topOp ? ` • top ${topOp}` : ''}`;
  } catch {
    return 'Rollback: unavailable';
  }
}

function buildDiagnosticsCheckerStatusLine(): string {
  return `${buildSyntaxCheckerStatusLine()} | ${buildCiRuntimeStatusLine(detectCiRuntime())} | ${buildCacheStatusLine()} | ${buildBatchStatusLine()} | ${buildSummaryStatusLine()} | ${buildIncidentStatusLine()} | ${buildConfidenceCalibrationStatusLine()} | ${buildTriageStatusLine()} | ${buildTelemetryStatusLine()} | ${buildRedactStatusLine()} | ${buildPluginsStatusLine()} | ${buildRollbackStatusLine()}`;
}

function postSyntaxCheckerStatusToViews() {
  postToOpenViews({ type: 'diagnostics:checkerStatus', checkerStatus: buildDiagnosticsCheckerStatusLine() });
}

function formatMetricsSnapshotReport(payload: any, options: { cleared?: boolean } = {}): string {
  const summary = payload?.summary || {};
  const topProviders = Array.isArray(payload?.topProviders) ? payload.topProviders : [];
  const topCommands = Array.isArray(payload?.topCommands) ? payload.topCommands : [];
  const lines: string[] = [];
  lines.push('Metrics Snapshot');
  lines.push(`Generated at: ${payload?.generatedAt || new Date().toISOString()}`);
  if (options.cleared) {
    lines.push('State: metrics store cleared before snapshot');
  }
  lines.push('');
  lines.push('Summary:');
  lines.push(`- Providers: ${summary.providers || 0} • calls=${summary.totalProviderCalls || 0} • success=${summary.overallProviderSuccessRate || 0}% • avg latency=${Math.round(Number(summary.avgProviderLatencyMs || 0))}ms`);
  lines.push(`- Commands: ${summary.commands || 0} • runs=${summary.totalCommandRuns || 0} • cache hit=${summary.overallCacheHitRate || 0}% • avg duration=${Math.round(Number(summary.avgCommandDurationMs || 0))}ms`);
  if (summary.busiestProvider?.name) {
    lines.push(`- Busiest provider: ${summary.busiestProvider.name} (${summary.busiestProvider.total || 0})`);
  }
  if (summary.busiestCommand?.name) {
    lines.push(`- Busiest command: ${summary.busiestCommand.name} (${summary.busiestCommand.total || 0})`);
  }
  lines.push('');
  lines.push('Top Providers:');
  if (!topProviders.length) {
    lines.push('- none');
  } else {
    topProviders.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'provider'} • total ${item?.total || 0} • success ${item?.successRate || 0}% • p95 ${Math.round(Number(item?.latencyP95Ms || 0))}ms`);
    });
  }
  lines.push('');
  lines.push('Top Commands:');
  if (!topCommands.length) {
    lines.push('- none');
  } else {
    topCommands.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'command'} • total ${item?.total || 0} • cache ${item?.cacheHitRate || 0}% • p95 ${Math.round(Number(item?.durationP95Ms || 0))}ms`);
    });
  }
  return lines.join('\n');
}

function runMetricsSnapshot(options: { clear?: boolean } = {}) {
  if (options.clear) {
    clearMetrics();
  }
  const payload = getObservabilityMetrics();
  const report = formatMetricsSnapshotReport(payload, { cleared: Boolean(options.clear) });
  const checkerStatus = buildDiagnosticsCheckerStatusLine();
  if (diagnosticsProvider) {
    diagnosticsProvider.postReport(report, checkerStatus);
  } else {
    postToOpenViews({ type: 'diagnostics:data', report, checkerStatus });
  }
  if (options.clear) {
    void vscode.window.showInformationMessage('ErrPilot metrics cleared.');
  }
  setStatus(options.clear ? 'Metrics cleared' : 'Metrics snapshot ready');
}

function formatCacheSnapshotReport(payload: any, options: { cleared?: boolean } = {}): string {
  const summary = payload?.summary || {};
  const topProviders = Array.isArray(payload?.topProviders) ? payload.topProviders : [];
  const topCommands = Array.isArray(payload?.topCommands) ? payload.topCommands : [];
  const topOperations = Array.isArray(payload?.topOperations) ? payload.topOperations : [];
  const recent = Array.isArray(payload?.recent) ? payload.recent : [];
  const lines: string[] = [];
  lines.push('Cache Observability Snapshot');
  lines.push(`Generated at: ${payload?.generatedAt || new Date().toISOString()}`);
  if (options.cleared) {
    lines.push('State: cache entries and history cleared before snapshot');
  }
  lines.push('');
  lines.push('Summary:');
  lines.push(`- Events: ${summary.totalEvents || 0} • gets=${summary.gets || 0} • sets=${summary.sets || 0} • clears=${summary.clears || 0}`);
  lines.push(`- Hit rate: ${Math.round(Number(summary.hitRate || 0) * 100)}% • misses=${summary.misses || 0} • expired=${summary.expired || 0}`);
  lines.push(`- Active entries: ${summary.activeEntries || 0} • avg payload=${summary.inventoryAvgPayloadBytes || 0} bytes`);
  lines.push(`- Providers: ${summary.providers || 0} • Models: ${summary.models || 0} • Commands: ${summary.commands || 0} • Sources: ${summary.sources || 0}`);
  if (summary.lastSeen) lines.push(`- Last seen: ${summary.lastSeen}`);
  lines.push('');
  lines.push('Top Providers:');
  if (!topProviders.length) {
    lines.push('- none');
  } else {
    topProviders.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'provider'} • total ${item?.total || 0} • hit rate ${Math.round(Number(item?.hitRate || 0) * 100)}%`);
    });
  }
  lines.push('');
  lines.push('Top Commands:');
  if (!topCommands.length) {
    lines.push('- none');
  } else {
    topCommands.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'command'} • total ${item?.total || 0} • hit rate ${Math.round(Number(item?.hitRate || 0) * 100)}%`);
    });
  }
  lines.push('');
  lines.push('Top Operations:');
  if (!topOperations.length) {
    lines.push('- none');
  } else {
    topOperations.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'op'} • total ${item?.total || 0}`);
    });
  }
  lines.push('');
  lines.push('Recent:');
  if (!recent.length) {
    lines.push('- none');
  } else {
    recent.slice(0, 12).forEach((event: any, idx: number) => {
      const ts = String(event?.ts || '').replace('T', ' ').replace('Z', ' UTC');
      const key = String(event?.key || '');
      const keyText = key ? ` key=${key.slice(0, 8)}` : '';
      lines.push(`${idx + 1}. ${event?.op || 'get'}/${event?.result || 'none'} ${event?.command || 'unknown'} ${event?.provider || 'unknown'}:${event?.model || 'unknown'}${keyText} @ ${ts}`);
    });
  }
  return lines.join('\n');
}

function runCacheSnapshot(options: { clear?: boolean } = {}) {
  if (options.clear) {
    clearCache({ command: 'cache', mode: 'maintenance', source: 'vscode' });
    clearCacheHistory();
  }
  const payload = getCacheObservability({ top: 5, recent: 20 });
  const report = formatCacheSnapshotReport(payload, { cleared: Boolean(options.clear) });
  const checkerStatus = buildDiagnosticsCheckerStatusLine();
  if (diagnosticsProvider) {
    diagnosticsProvider.postReport(report, checkerStatus);
  } else {
    postToOpenViews({ type: 'diagnostics:data', report, checkerStatus });
  }
  if (options.clear) {
    void vscode.window.showInformationMessage('ErrPilot cache entries and history cleared.');
  }
  setStatus(options.clear ? 'Cache cleared' : 'Cache snapshot ready');
}

function formatContextSnapshotReport(payload: any, options: { cleared?: boolean } = {}): string {
  const summary = payload?.summary || {};
  const topCommands = Array.isArray(payload?.topCommands) ? payload.topCommands : [];
  const topSources = Array.isArray(payload?.topSources) ? payload.topSources : [];
  const topStrategies = Array.isArray(payload?.topStrategies) ? payload.topStrategies : [];
  const recent = Array.isArray(payload?.recent) ? payload.recent : [];
  const lines: string[] = [];
  lines.push('Context Observability Snapshot');
  lines.push(`Generated at: ${payload?.generatedAt || new Date().toISOString()}`);
  if (options.cleared) {
    lines.push('State: context observability history cleared before snapshot');
  }
  lines.push('');
  lines.push('Summary:');
  lines.push(`- Runs: ${summary.total || 0} • success=${summary.success || 0} • failed=${summary.failed || 0} • success=${Math.round(Number(summary.successRate || 0) * 100)}%`);
  lines.push(`- Files included: ${summary.totalFilesIncluded || 0} • missing=${summary.totalMissing || 0} • bytes=${summary.totalBytes || 0}`);
  lines.push(`- Avg files/run: ${summary.avgFilesPerRun || 0} • avg missing/run: ${summary.avgMissingPerRun || 0} • avg bytes/run: ${summary.avgBytesPerRun || 0}`);
  lines.push(`- Avg duration: ${summary.avgDurationMs || 0}ms • Commands: ${summary.commands || 0} • Modes: ${summary.modes || 0} • Sources: ${summary.sources || 0} • Strategies: ${summary.strategies || 0}`);
  if (summary.lastSeen) lines.push(`- Last seen: ${summary.lastSeen}`);
  lines.push('');
  lines.push('Top Commands:');
  if (!topCommands.length) {
    lines.push('- none');
  } else {
    topCommands.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'command'} • total ${item?.total || 0} • success ${Math.round(Number(item?.successRate || 0) * 100)}% • avg files ${item?.avgFilesIncluded || 0}`);
    });
  }
  lines.push('');
  lines.push('Top Sources:');
  if (!topSources.length) {
    lines.push('- none');
  } else {
    topSources.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'source'} • total ${item?.total || 0} • success ${Math.round(Number(item?.successRate || 0) * 100)}% • avg duration ${item?.avgDurationMs || 0}ms`);
    });
  }
  lines.push('');
  lines.push('Top Strategies:');
  if (!topStrategies.length) {
    lines.push('- none');
  } else {
    topStrategies.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'strategy'} • total ${item?.total || 0} • avg files ${item?.avgFilesIncluded || 0} • avg bytes ${item?.avgBytesPerRun || 0}`);
    });
  }
  lines.push('');
  lines.push('Recent:');
  if (!recent.length) {
    lines.push('- none');
  } else {
    recent.slice(0, 12).forEach((event: any, idx: number) => {
      const ts = String(event?.ts || '').replace('T', ' ').replace('Z', ' UTC');
      lines.push(`${idx + 1}. ${event?.command || 'analyze'}/${event?.mode || 'analyze'} ${event?.source || 'vscode'} • ${event?.strategy || 'none'} • files ${event?.filesIncluded || 0} • missing ${event?.missing || 0} • ${event?.success ? 'ok' : 'fail'} @ ${ts}`);
    });
  }
  return lines.join('\n');
}

function runContextSnapshot(options: { clear?: boolean } = {}) {
  if (options.clear) {
    clearContextHistory();
  }
  const payload = getContextObservability({ top: 5, recent: 20 });
  const report = formatContextSnapshotReport(payload, { cleared: Boolean(options.clear) });
  const checkerStatus = buildDiagnosticsCheckerStatusLine();
  if (diagnosticsProvider) {
    diagnosticsProvider.postReport(report, checkerStatus);
  } else {
    postToOpenViews({ type: 'diagnostics:data', report, checkerStatus });
  }
  if (options.clear) {
    void vscode.window.showInformationMessage('ErrPilot context observability history cleared.');
  }
  setStatus(options.clear ? 'Context observability history cleared' : 'Context snapshot ready');
}

function formatBatchSnapshotReport(payload: any, options: { cleared?: boolean } = {}): string {
  const summary = payload?.summary || {};
  const topCommands = Array.isArray(payload?.topCommands) ? payload.topCommands : [];
  const topSources = Array.isArray(payload?.topSources) ? payload.topSources : [];
  const recent = Array.isArray(payload?.recent) ? payload.recent : [];
  const lines: string[] = [];
  lines.push('Batch Observability Snapshot');
  lines.push(`Generated at: ${payload?.generatedAt || new Date().toISOString()}`);
  if (options.cleared) {
    lines.push('State: batch extraction history cleared before snapshot');
  }
  lines.push('');
  lines.push('Summary:');
  lines.push(`- Runs: ${summary.totalRuns || 0} • inputs=${summary.totalInputs || 0} • blocks=${summary.totalBlocks || 0} • lines=${summary.totalLines || 0}`);
  lines.push(`- Avg blocks/run: ${summary.avgBlocksPerRun || 0} • avg lines/block: ${summary.avgLinesPerBlock || 0} • truncation=${Math.round(Number(summary.truncationRate || 0) * 100)}%`);
  lines.push(`- Commands: ${summary.commands || 0} • Modes: ${summary.modes || 0} • Sources: ${summary.sources || 0}`);
  if (summary.lastSeen) lines.push(`- Last seen: ${summary.lastSeen}`);
  lines.push('');
  lines.push('Top Commands:');
  if (!topCommands.length) {
    lines.push('- none');
  } else {
    topCommands.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'command'} • runs ${item?.totalRuns || 0} • blocks ${item?.totalBlocks || 0} • avg lines/block ${item?.avgLinesPerBlock || 0}`);
    });
  }
  lines.push('');
  lines.push('Top Sources:');
  if (!topSources.length) {
    lines.push('- none');
  } else {
    topSources.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'source'} • runs ${item?.totalRuns || 0} • blocks ${item?.totalBlocks || 0} • truncation ${Math.round(Number(item?.truncationRate || 0) * 100)}%`);
    });
  }
  lines.push('');
  lines.push('Recent:');
  if (!recent.length) {
    lines.push('- none');
  } else {
    recent.slice(0, 12).forEach((event: any, idx: number) => {
      const ts = String(event?.ts || '').replace('T', ' ').replace('Z', ' UTC');
      lines.push(`${idx + 1}. ${event?.command || 'batch'}/${event?.mode || 'analyze'} ${event?.source || 'vscode'} • blocks ${event?.totalBlocks || 0} • lines/block ${Number(event?.avgLinesPerBlock || 0).toFixed(2)} @ ${ts}`);
    });
  }
  return lines.join('\n');
}

function runBatchSnapshot(options: { clear?: boolean } = {}) {
  if (options.clear) {
    clearBatchHistory();
  }
  const payload = getBatchObservability({ top: 5, recent: 20 });
  const report = formatBatchSnapshotReport(payload, { cleared: Boolean(options.clear) });
  const checkerStatus = buildDiagnosticsCheckerStatusLine();
  if (diagnosticsProvider) {
    diagnosticsProvider.postReport(report, checkerStatus);
  } else {
    postToOpenViews({ type: 'diagnostics:data', report, checkerStatus });
  }
  if (options.clear) {
    void vscode.window.showInformationMessage('ErrPilot batch extraction history cleared.');
  }
  setStatus(options.clear ? 'Batch extraction history cleared' : 'Batch snapshot ready');
}

function formatSummarySnapshotReport(payload: any, options: { cleared?: boolean } = {}): string {
  const summary = payload?.summary || {};
  const topCommands = Array.isArray(payload?.topCommands) ? payload.topCommands : [];
  const topProviders = Array.isArray(payload?.topProviders) ? payload.topProviders : [];
  const recent = Array.isArray(payload?.recent) ? payload.recent : [];
  const lines: string[] = [];
  lines.push('Summary Observability Snapshot');
  lines.push(`Generated at: ${payload?.generatedAt || new Date().toISOString()}`);
  if (options.cleared) {
    lines.push('State: summary history cleared before snapshot');
  }
  lines.push('');
  lines.push('Summary:');
  lines.push(`- Runs: ${summary.totalRuns || 0} • total items=${summary.totalItems || 0} • avg/run=${summary.avgItemsPerRun || 0}`);
  lines.push(`- Avg confidence: ${Number(summary.avgConfidenceScore || 0).toFixed(2)} • CI runs=${summary.ciRuns || 0} (${Math.round(Number(summary.ciRate || 0) * 100)}%)`);
  lines.push(`- Commands: ${summary.commands || 0} • Modes: ${summary.modes || 0} • Providers: ${summary.providers || 0} • Models: ${summary.models || 0}`);
  if (summary.lastSeen) lines.push(`- Last seen: ${summary.lastSeen}`);
  lines.push('');
  lines.push('Top Commands:');
  if (!topCommands.length) {
    lines.push('- none');
  } else {
    topCommands.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'command'} • runs ${item?.totalRuns || 0} • items ${item?.totalItems || 0} • avg/run ${item?.avgItemsPerRun || 0}`);
    });
  }
  lines.push('');
  lines.push('Top Providers:');
  if (!topProviders.length) {
    lines.push('- none');
  } else {
    topProviders.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'provider'} • runs ${item?.totalRuns || 0} • avg confidence ${Number(item?.avgConfidenceScore || 0).toFixed(2)}`);
    });
  }
  lines.push('');
  lines.push('Recent:');
  if (!recent.length) {
    lines.push('- none');
  } else {
    recent.slice(0, 12).forEach((event: any, idx: number) => {
      const ts = String(event?.ts || '').replace('T', ' ').replace('Z', ' UTC');
      lines.push(`${idx + 1}. ${event?.command || 'batch'}/${event?.mode || 'analyze'} ${event?.provider || 'mixed'}:${event?.model || 'mixed'} • total ${event?.total || 0} • confidence ${Number(event?.avgConfidenceScore || 0).toFixed(2)} @ ${ts}`);
    });
  }
  return lines.join('\n');
}

function runSummarySnapshot(options: { clear?: boolean } = {}) {
  if (options.clear) {
    clearSummaryHistory();
  }
  const payload = getSummaryObservability({ top: 5, recent: 20 });
  const report = formatSummarySnapshotReport(payload, { cleared: Boolean(options.clear) });
  const checkerStatus = buildDiagnosticsCheckerStatusLine();
  if (diagnosticsProvider) {
    diagnosticsProvider.postReport(report, checkerStatus);
  } else {
    postToOpenViews({ type: 'diagnostics:data', report, checkerStatus });
  }
  if (options.clear) {
    void vscode.window.showInformationMessage('ErrPilot summary history cleared.');
  }
  setStatus(options.clear ? 'Summary history cleared' : 'Summary snapshot ready');
}

function formatIncidentSnapshotReport(payload: any, options: { cleared?: boolean } = {}): string {
  const summary = payload?.summary || {};
  const topStages = Array.isArray(payload?.topStages) ? payload.topStages : [];
  const topSourceTypes = Array.isArray(payload?.topSourceTypes) ? payload.topSourceTypes : [];
  const topProviders = Array.isArray(payload?.topProviders) ? payload.topProviders : [];
  const topCommands = Array.isArray(payload?.topCommands) ? payload.topCommands : [];
  const recent = Array.isArray(payload?.recent) ? payload.recent : [];
  const lines: string[] = [];
  lines.push('Incident Observability Snapshot');
  lines.push(`Generated at: ${payload?.generatedAt || new Date().toISOString()}`);
  if (options.cleared) {
    lines.push('State: incident observability history cleared before snapshot');
  }
  lines.push('');
  lines.push('Summary:');
  lines.push(`- Events: ${summary.total || 0} • success=${summary.success || 0} • failed=${summary.failed || 0} • success=${Math.round(Number(summary.successRate || 0) * 100)}%`);
  lines.push(`- Ingests: ${summary.ingests || 0} • fixes: ${summary.fixes || 0} • timelines: ${summary.timelines || 0} • shares: ${summary.shares || 0}`);
  lines.push(`- Avg raw chars: ${summary.avgRawChars || 0} • avg error chars: ${summary.avgErrorChars || 0} • avg confidence: ${Number(summary.avgConfidenceScore || 0).toFixed(2)}`);
  lines.push(`- Source types: ${summary.sourceTypes || 0} • Providers: ${summary.providers || 0} • Models: ${summary.models || 0} • Commands: ${summary.commands || 0}`);
  if (summary.lastSeen) {
    lines.push(`- Last seen: ${summary.lastSeen}`);
  }
  lines.push('');
  lines.push('Top Stages:');
  if (!topStages.length) {
    lines.push('- none');
  } else {
    topStages.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'stage'} • total ${item?.total || 0} • success ${Math.round(Number(item?.successRate || 0) * 100)}%`);
    });
  }
  lines.push('');
  lines.push('Top Source Types:');
  if (!topSourceTypes.length) {
    lines.push('- none');
  } else {
    topSourceTypes.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'source-type'} • total ${item?.total || 0} • success ${Math.round(Number(item?.successRate || 0) * 100)}%`);
    });
  }
  lines.push('');
  lines.push('Top Providers:');
  if (!topProviders.length) {
    lines.push('- none');
  } else {
    topProviders.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'provider'} • total ${item?.total || 0} • avg confidence ${Number(item?.avgConfidenceScore || 0).toFixed(2)}`);
    });
  }
  lines.push('');
  lines.push('Top Commands:');
  if (!topCommands.length) {
    lines.push('- none');
  } else {
    topCommands.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'command'} • total ${item?.total || 0} • success ${Math.round(Number(item?.successRate || 0) * 100)}%`);
    });
  }
  lines.push('');
  lines.push('Recent:');
  if (!recent.length) {
    lines.push('- none');
  } else {
    recent.slice(0, 12).forEach((event: any, idx: number) => {
      const ts = String(event?.ts || '').replace('T', ' ').replace('Z', ' UTC');
      const confidence = Number.isFinite(Number(event?.confidenceScore)) ? ` • conf ${Number(event.confidenceScore).toFixed(2)}` : '';
      const incidentId = event?.incidentId ? ` • incident ${event.incidentId}` : '';
      lines.push(`${idx + 1}. [${event?.success ? 'ok' : 'fail'}] ${event?.stage || 'ingest'} ${event?.sourceType || 'unknown'} ${event?.provider || 'unknown'}:${event?.model || 'unknown'}${confidence}${incidentId} @ ${ts}`);
    });
  }
  return lines.join('\n');
}

function runIncidentSnapshot(options: { clear?: boolean } = {}) {
  if (options.clear) {
    clearIncidentHistory();
  }
  const payload = getIncidentObservability({ top: 5, recent: 20 });
  const report = formatIncidentSnapshotReport(payload, { cleared: Boolean(options.clear) });
  const checkerStatus = buildDiagnosticsCheckerStatusLine();
  if (diagnosticsProvider) {
    diagnosticsProvider.postReport(report, checkerStatus);
  } else {
    postToOpenViews({ type: 'diagnostics:data', report, checkerStatus });
  }
  if (options.clear) {
    void vscode.window.showInformationMessage('ErrPilot incident observability history cleared.');
  }
  setStatus(options.clear ? 'Incident history cleared' : 'Incident snapshot ready');
}

function formatConfidenceSnapshotReport(payload: any, options: { cleared?: boolean } = {}): string {
  const summary = payload?.summary || {};
  const topProviders = Array.isArray(payload?.topProviders) ? payload.topProviders : [];
  const topModels = Array.isArray(payload?.topModels) ? payload.topModels : [];
  const topCommands = Array.isArray(payload?.topCommands) ? payload.topCommands : [];
  const recent = Array.isArray(payload?.recent) ? payload.recent : [];
  const lines: string[] = [];
  lines.push('Confidence Calibration Snapshot');
  lines.push(`Generated at: ${payload?.generatedAt || new Date().toISOString()}`);
  if (options.cleared) {
    lines.push('State: confidence history cleared before snapshot');
  }
  lines.push('');
  lines.push('Summary:');
  lines.push(`- Runs: ${summary.total || 0} • success=${Math.round(Number(summary.successRate || 0) * 100)}%`);
  lines.push(`- Providers: ${summary.providers || 0} • Models: ${summary.models || 0} • Languages: ${summary.languages || 0} • Commands: ${summary.commands || 0}`);
  lines.push('');
  lines.push('Top Providers:');
  if (!topProviders.length) {
    lines.push('- none');
  } else {
    topProviders.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'provider'} • runs ${item?.total || 0} • success ${Math.round(Number(item?.successRate || 0) * 100)}%`);
    });
  }
  lines.push('');
  lines.push('Top Models:');
  if (!topModels.length) {
    lines.push('- none');
  } else {
    topModels.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'model'} • runs ${item?.total || 0} • success ${Math.round(Number(item?.successRate || 0) * 100)}%`);
    });
  }
  lines.push('');
  lines.push('Top Commands:');
  if (!topCommands.length) {
    lines.push('- none');
  } else {
    topCommands.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'command'} • runs ${item?.total || 0} • success ${Math.round(Number(item?.successRate || 0) * 100)}%`);
    });
  }
  lines.push('');
  lines.push('Recent:');
  if (!recent.length) {
    lines.push('- none');
  } else {
    recent.slice(0, 12).forEach((event: any, idx: number) => {
      const ts = String(event?.ts || '').replace('T', ' ').replace('Z', ' UTC');
      const score = Number.isFinite(Number(event?.score)) ? ` score=${Number(event.score).toFixed(2)}` : '';
      const level = event?.level ? ` ${event.level}` : '';
      lines.push(`${idx + 1}. [${event?.success ? 'ok' : 'fail'}] ${event?.command || 'fix'}/${event?.language || 'unknown'} ${event?.provider || 'unknown'}:${event?.model || 'unknown'}${level}${score} @ ${ts}`);
    });
  }
  return lines.join('\n');
}

function runConfidenceSnapshot(options: { clear?: boolean } = {}) {
  if (options.clear) {
    clearConfidenceHistory();
  }
  const payload = getConfidenceObservability({ top: 5, recent: 20 });
  const report = formatConfidenceSnapshotReport(payload, { cleared: Boolean(options.clear) });
  const checkerStatus = buildDiagnosticsCheckerStatusLine();
  if (diagnosticsProvider) {
    diagnosticsProvider.postReport(report, checkerStatus);
  } else {
    postToOpenViews({ type: 'diagnostics:data', report, checkerStatus });
  }
  if (options.clear) {
    void vscode.window.showInformationMessage('ErrPilot confidence history cleared.');
  }
  setStatus(options.clear ? 'Confidence history cleared' : 'Confidence snapshot ready');
}

function formatTriageSnapshotReport(payload: any, options: { cleared?: boolean } = {}): string {
  const summary = payload?.summary || {};
  const topProviders = Array.isArray(payload?.topProviders) ? payload.topProviders : [];
  const topModes = Array.isArray(payload?.topModes) ? payload.topModes : [];
  const topProfiles = Array.isArray(payload?.topProfiles) ? payload.topProfiles : [];
  const recent = Array.isArray(payload?.recent) ? payload.recent : [];
  const lines: string[] = [];
  lines.push('Triage Observability Snapshot');
  lines.push(`Generated at: ${payload?.generatedAt || new Date().toISOString()}`);
  if (options.cleared) {
    lines.push('State: triage history cleared before snapshot');
  }
  lines.push('');
  lines.push('Summary:');
  lines.push(`- Runs: ${summary.total || 0} • failed lanes=${summary.failedLanes || 0}/${summary.laneCount || 0} • lane failure=${Math.round(Number(summary.laneFailureRate || 0) * 100)}%`);
  lines.push(`- Modes: ${summary.modes || 0} • Profiles: ${summary.profiles || 0} • Environments: ${summary.environments || 0} • Providers: ${summary.providers || 0}`);
  if (summary.lastSeen) {
    lines.push(`- Last seen: ${summary.lastSeen}`);
  }
  lines.push('');
  lines.push('Top Providers:');
  if (!topProviders.length) {
    lines.push('- none');
  } else {
    topProviders.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'provider'} • runs ${item?.total || 0} • lane failure ${Math.round(Number(item?.laneFailureRate || 0) * 100)}%`);
    });
  }
  lines.push('');
  lines.push('Top Modes:');
  if (!topModes.length) {
    lines.push('- none');
  } else {
    topModes.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'mode'} • runs ${item?.total || 0} • lane failure ${Math.round(Number(item?.laneFailureRate || 0) * 100)}%`);
    });
  }
  lines.push('');
  lines.push('Top Profiles:');
  if (!topProfiles.length) {
    lines.push('- none');
  } else {
    topProfiles.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'profile'} • runs ${item?.total || 0} • lane failure ${Math.round(Number(item?.laneFailureRate || 0) * 100)}%`);
    });
  }
  lines.push('');
  lines.push('Recent:');
  if (!recent.length) {
    lines.push('- none');
  } else {
    recent.slice(0, 12).forEach((event: any, idx: number) => {
      const ts = String(event?.ts || '').replace('T', ' ').replace('Z', ' UTC');
      lines.push(`${idx + 1}. ${event?.mode || 'analyze'}/${event?.environment || 'dev'}/${event?.profile || 'standard'} ${event?.provider || 'unknown'}:${event?.model || 'unknown'} • lanes ${event?.failedLanes || 0}/${event?.laneCount || 0} failed @ ${ts}`);
    });
  }
  return lines.join('\n');
}

function runTriageSnapshot(options: { clear?: boolean } = {}) {
  if (options.clear) {
    clearTriageHistory();
  }
  const payload = getTriageObservability({ top: 5, recent: 20 });
  const report = formatTriageSnapshotReport(payload, { cleared: Boolean(options.clear) });
  const checkerStatus = buildDiagnosticsCheckerStatusLine();
  if (diagnosticsProvider) {
    diagnosticsProvider.postReport(report, checkerStatus);
  } else {
    postToOpenViews({ type: 'diagnostics:data', report, checkerStatus });
  }
  if (options.clear) {
    void vscode.window.showInformationMessage('ErrPilot triage history cleared.');
  }
  setStatus(options.clear ? 'Triage history cleared' : 'Triage snapshot ready');
}

function formatTelemetrySnapshotReport(payload: any, options: { cleared?: boolean } = {}): string {
  const summary = payload?.summary || {};
  const topEvents = Array.isArray(payload?.topEvents) ? payload.topEvents : [];
  const recent = Array.isArray(payload?.recent) ? payload.recent : [];
  const lines: string[] = [];
  lines.push('Telemetry Observability Snapshot');
  lines.push(`Generated at: ${payload?.generatedAt || new Date().toISOString()}`);
  if (options.cleared) {
    lines.push('State: telemetry history cleared before snapshot');
  }
  lines.push('');
  lines.push('Summary:');
  lines.push(`- Events: ${summary.total || 0} • sent=${summary.sent || 0} • failed=${summary.failed || 0} • skipped=${summary.skipped || 0} • dropped=${summary.dropped || 0}`);
  lines.push(`- Delivery: ${Math.round(Number(summary.deliveryRate || 0) * 100)}% • success=${Math.round(Number(summary.successRate || 0) * 100)}% • avg duration=${Math.round(Number(summary.avgDurationMs || 0))}ms`);
  lines.push(`- Events tracked: ${summary.events || 0} • Statuses: ${summary.statuses || 0} • Environments: ${summary.environments || 0}`);
  if (summary.lastSeen) {
    lines.push(`- Last seen: ${summary.lastSeen}`);
  }
  lines.push('');
  lines.push('Top Events:');
  if (!topEvents.length) {
    lines.push('- none');
  } else {
    topEvents.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'event'} • total ${item?.total || 0} • sent ${item?.sent || 0} • failed ${item?.failed || 0} • dropped ${item?.dropped || 0}`);
    });
  }
  lines.push('');
  lines.push('Recent:');
  if (!recent.length) {
    lines.push('- none');
  } else {
    recent.slice(0, 12).forEach((event: any, idx: number) => {
      const ts = String(event?.ts || '').replace('T', ' ').replace('Z', ' UTC');
      const duration = Number.isFinite(Number(event?.durationMs)) ? ` ${Math.round(Number(event.durationMs))}ms` : '';
      const endpoint = event?.endpoint ? ` @ ${event.endpoint}` : '';
      lines.push(`${idx + 1}. ${event?.event || 'unknown'} [${event?.status || 'unknown'}] ${event?.environment || 'dev'}${duration}${endpoint} @ ${ts}`);
    });
  }
  return lines.join('\n');
}

function runTelemetrySnapshot(options: { clear?: boolean } = {}) {
  if (options.clear) {
    clearTelemetryHistory();
  }
  const payload = getTelemetryObservability({ top: 5, recent: 20 });
  const report = formatTelemetrySnapshotReport(payload, { cleared: Boolean(options.clear) });
  const checkerStatus = buildDiagnosticsCheckerStatusLine();
  if (diagnosticsProvider) {
    diagnosticsProvider.postReport(report, checkerStatus);
  } else {
    postToOpenViews({ type: 'diagnostics:data', report, checkerStatus });
  }
  if (options.clear) {
    void vscode.window.showInformationMessage('ErrPilot telemetry history cleared.');
  }
  setStatus(options.clear ? 'Telemetry history cleared' : 'Telemetry snapshot ready');
}

function formatRedactSnapshotReport(payload: any, options: { cleared?: boolean } = {}): string {
  const summary = payload?.summary || {};
  const topCommands = Array.isArray(payload?.topCommands) ? payload.topCommands : [];
  const topSources = Array.isArray(payload?.topSources) ? payload.topSources : [];
  const topRules = Array.isArray(payload?.topRules) ? payload.topRules : [];
  const recent = Array.isArray(payload?.recent) ? payload.recent : [];
  const lines: string[] = [];
  lines.push('Redaction Observability Snapshot');
  lines.push(`Generated at: ${payload?.generatedAt || new Date().toISOString()}`);
  if (options.cleared) {
    lines.push('State: redaction observability history cleared before snapshot');
  }
  lines.push('');
  lines.push('Summary:');
  lines.push(`- Runs: ${summary.total || 0} • success=${summary.success || 0} • failed=${summary.failed || 0} • success=${Math.round(Number(summary.successRate || 0) * 100)}%`);
  lines.push(`- Enabled: ${summary.enabled || 0} • disabled=${summary.disabled || 0} • enabled=${Math.round(Number(summary.enabledRate || 0) * 100)}%`);
  lines.push(`- Changed: ${summary.changed || 0} • unchanged=${summary.unchanged || 0} • changed=${Math.round(Number(summary.changedRate || 0) * 100)}%`);
  lines.push(`- Total redactions: ${summary.totalRedactions || 0} • avg/run=${summary.avgRedactionsPerRun || 0} • avg duration=${summary.avgDurationMs || 0}ms`);
  lines.push(`- Commands: ${summary.commands || 0} • Modes: ${summary.modes || 0} • Sources: ${summary.sources || 0} • Rules: ${summary.rules || 0}`);
  if (summary.lastSeen) {
    lines.push(`- Last seen: ${summary.lastSeen}`);
  }
  lines.push('');
  lines.push('Top Commands:');
  if (!topCommands.length) {
    lines.push('- none');
  } else {
    topCommands.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'command'} • total ${item?.total || 0} • changed ${Math.round(Number(item?.changedRate || 0) * 100)}% • avg redactions ${item?.avgRedactions || 0}`);
    });
  }
  lines.push('');
  lines.push('Top Sources:');
  if (!topSources.length) {
    lines.push('- none');
  } else {
    topSources.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'source'} • total ${item?.total || 0} • changed ${Math.round(Number(item?.changedRate || 0) * 100)}% • avg duration ${item?.avgDurationMs || 0}ms`);
    });
  }
  lines.push('');
  lines.push('Top Rules:');
  if (!topRules.length) {
    lines.push('- none');
  } else {
    topRules.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'rule'} • hits ${item?.total || 0} • runs ${item?.runs || 0}`);
    });
  }
  lines.push('');
  lines.push('Recent:');
  if (!recent.length) {
    lines.push('- none');
  } else {
    recent.slice(0, 12).forEach((event: any, idx: number) => {
      const ts = String(event?.ts || '').replace('T', ' ').replace('Z', ' UTC');
      lines.push(`${idx + 1}. ${event?.command || 'analyze'}/${event?.mode || 'analyze'} ${event?.source || 'vscode'} • changed ${event?.changed ? 'yes' : 'no'} • redactions ${event?.redactedCount || 0} • ${event?.success ? 'ok' : 'fail'} @ ${ts}`);
    });
  }
  return lines.join('\n');
}

function runRedactSnapshot(options: { clear?: boolean } = {}) {
  if (options.clear) {
    clearRedactHistory();
  }
  const payload = getRedactObservability({ top: 5, recent: 20 });
  const report = formatRedactSnapshotReport(payload, { cleared: Boolean(options.clear) });
  const checkerStatus = buildDiagnosticsCheckerStatusLine();
  if (diagnosticsProvider) {
    diagnosticsProvider.postReport(report, checkerStatus);
  } else {
    postToOpenViews({ type: 'diagnostics:data', report, checkerStatus });
  }
  if (options.clear) {
    void vscode.window.showInformationMessage('ErrPilot redaction observability history cleared.');
  }
  setStatus(options.clear ? 'Redaction history cleared' : 'Redaction snapshot ready');
}

function formatPluginsSnapshotReport(payload: any, options: { cleared?: boolean } = {}): string {
  const summary = payload?.summary || {};
  const topPlugins = Array.isArray(payload?.topPlugins) ? payload.topPlugins : [];
  const topLanguages = Array.isArray(payload?.topLanguages) ? payload.topLanguages : [];
  const topCommands = Array.isArray(payload?.topCommands) ? payload.topCommands : [];
  const recent = Array.isArray(payload?.recent) ? payload.recent : [];
  const lines: string[] = [];
  lines.push('Plugin Observability Snapshot');
  lines.push(`Generated at: ${payload?.generatedAt || new Date().toISOString()}`);
  if (options.cleared) {
    lines.push('State: plugin observability history cleared before snapshot');
  }
  lines.push('');
  lines.push('Summary:');
  lines.push(`- Runs: ${summary.total || 0} • matched=${summary.matched || 0} • unmatched=${summary.unmatched || 0} • match=${Math.round(Number(summary.matchRate || 0) * 100)}%`);
  lines.push(`- Returned: ${summary.returned || 0} • empty=${summary.empty || 0} • returned=${Math.round(Number(summary.returnRate || 0) * 100)}%`);
  lines.push(`- Success: ${summary.success || 0} • failed=${summary.failed || 0} • success=${Math.round(Number(summary.successRate || 0) * 100)}%`);
  lines.push(`- Avg duration: ${summary.avgDurationMs || 0}ms • avg input=${summary.avgInputChars || 0} • avg output=${summary.avgOutputChars || 0}`);
  lines.push(`- Commands: ${summary.commands || 0} • Modes: ${summary.modes || 0} • Sources: ${summary.sources || 0} • Languages: ${summary.languages || 0} • Plugins: ${summary.plugins || 0}`);
  if (summary.lastSeen) {
    lines.push(`- Last seen: ${summary.lastSeen}`);
  }
  lines.push('');
  lines.push('Top Plugins:');
  if (!topPlugins.length) {
    lines.push('- none');
  } else {
    topPlugins.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'none'} • total ${item?.total || 0} • return ${Math.round(Number(item?.returnRate || 0) * 100)}%`);
    });
  }
  lines.push('');
  lines.push('Top Languages:');
  if (!topLanguages.length) {
    lines.push('- none');
  } else {
    topLanguages.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'unknown'} • total ${item?.total || 0} • match ${Math.round(Number(item?.matchRate || 0) * 100)}%`);
    });
  }
  lines.push('');
  lines.push('Top Commands:');
  if (!topCommands.length) {
    lines.push('- none');
  } else {
    topCommands.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'analyze'} • total ${item?.total || 0} • return ${Math.round(Number(item?.returnRate || 0) * 100)}%`);
    });
  }
  lines.push('');
  lines.push('Recent:');
  if (!recent.length) {
    lines.push('- none');
  } else {
    recent.slice(0, 12).forEach((event: any, idx: number) => {
      const ts = String(event?.ts || '').replace('T', ' ').replace('Z', ' UTC');
      lines.push(`${idx + 1}. ${event?.command || 'analyze'}/${event?.mode || 'analyze'} ${event?.source || 'vscode'} • ${event?.resolvedLanguage || 'unknown'} • ${event?.pluginId || 'none'} • matched ${event?.matched ? 'yes' : 'no'} • returned ${event?.returned ? 'yes' : 'no'} • ${event?.success ? 'ok' : 'fail'} @ ${ts}`);
    });
  }
  return lines.join('\n');
}

function runPluginsSnapshot(options: { clear?: boolean } = {}) {
  if (options.clear) {
    clearPluginHistory();
  }
  const payload = getPluginObservability({ top: 5, recent: 20 });
  const report = formatPluginsSnapshotReport(payload, { cleared: Boolean(options.clear) });
  const checkerStatus = buildDiagnosticsCheckerStatusLine();
  if (diagnosticsProvider) {
    diagnosticsProvider.postReport(report, checkerStatus);
  } else {
    postToOpenViews({ type: 'diagnostics:data', report, checkerStatus });
  }
  if (options.clear) {
    void vscode.window.showInformationMessage('ErrPilot plugin observability history cleared.');
  }
  setStatus(options.clear ? 'Plugin history cleared' : 'Plugin snapshot ready');
}

function formatRollbackSnapshotReport(payload: any, options: { cleared?: boolean } = {}): string {
  const summary = payload?.summary || {};
  const topOperations = Array.isArray(payload?.topOperations) ? payload.topOperations : [];
  const topCommands = Array.isArray(payload?.topCommands) ? payload.topCommands : [];
  const topSources = Array.isArray(payload?.topSources) ? payload.topSources : [];
  const recent = Array.isArray(payload?.recent) ? payload.recent : [];
  const lines: string[] = [];
  lines.push('Rollback Observability Snapshot');
  lines.push(`Generated at: ${payload?.generatedAt || new Date().toISOString()}`);
  if (options.cleared) {
    lines.push('State: rollback observability history cleared before snapshot');
  }
  lines.push('');
  lines.push('Summary:');
  lines.push(`- Events: ${summary.total || 0} • success=${summary.success || 0} • failed=${summary.failed || 0} • success=${Math.round(Number(summary.successRate || 0) * 100)}%`);
  lines.push(`- Touched: ${summary.totalTouched || 0} • restored=${summary.totalRestored || 0} • removed=${summary.totalRemoved || 0}`);
  lines.push(`- Bytes captured: ${summary.totalBytesCaptured || 0} • bytes restored=${summary.totalBytesRestored || 0}`);
  lines.push(`- Avg touched: ${summary.avgTouched || 0} • avg duration=${summary.avgDurationMs || 0}ms`);
  lines.push(`- Ops: ${summary.operations || 0} • Commands: ${summary.commands || 0} • Modes: ${summary.modes || 0} • Sources: ${summary.sources || 0}`);
  if (summary.lastSeen) {
    lines.push(`- Last seen: ${summary.lastSeen}`);
  }
  lines.push('');
  lines.push('Top Operations:');
  if (!topOperations.length) {
    lines.push('- none');
  } else {
    topOperations.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'capture'} • total ${item?.total || 0} • success ${Math.round(Number(item?.successRate || 0) * 100)}% • avg touched ${item?.avgTouched || 0}`);
    });
  }
  lines.push('');
  lines.push('Top Commands:');
  if (!topCommands.length) {
    lines.push('- none');
  } else {
    topCommands.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'fix'} • total ${item?.total || 0} • success ${Math.round(Number(item?.successRate || 0) * 100)}%`);
    });
  }
  lines.push('');
  lines.push('Top Sources:');
  if (!topSources.length) {
    lines.push('- none');
  } else {
    topSources.slice(0, 5).forEach((item: any, idx: number) => {
      lines.push(`${idx + 1}. ${item?.name || 'source'} • total ${item?.total || 0} • success ${Math.round(Number(item?.successRate || 0) * 100)}%`);
    });
  }
  lines.push('');
  lines.push('Recent:');
  if (!recent.length) {
    lines.push('- none');
  } else {
    recent.slice(0, 12).forEach((event: any, idx: number) => {
      const ts = String(event?.ts || '').replace('T', ' ').replace('Z', ' UTC');
      lines.push(`${idx + 1}. ${event?.op || 'capture'} ${event?.command || 'fix'}/${event?.mode || 'fix'} ${event?.source || 'vscode'} • touched ${event?.touched || 0} • restored ${event?.restored || 0} • removed ${event?.removed || 0} • ${event?.success ? 'ok' : 'fail'} @ ${ts}`);
    });
  }
  return lines.join('\n');
}

function runRollbackSnapshot(options: { clear?: boolean } = {}) {
  if (options.clear) {
    clearRollbackHistory();
  }
  const payload = getRollbackObservability({ top: 5, recent: 20 });
  const report = formatRollbackSnapshotReport(payload, { cleared: Boolean(options.clear) });
  const checkerStatus = buildDiagnosticsCheckerStatusLine();
  if (diagnosticsProvider) {
    diagnosticsProvider.postReport(report, checkerStatus);
  } else {
    postToOpenViews({ type: 'diagnostics:data', report, checkerStatus });
  }
  if (options.clear) {
    void vscode.window.showInformationMessage('ErrPilot rollback observability history cleared.');
  }
  setStatus(options.clear ? 'Rollback history cleared' : 'Rollback snapshot ready');
}

async function buildDiagnosticsReport(force = false): Promise<string> {
  const snapshot = await buildDiagnosticsSnapshot(force);
  return formatDiagnosticsReport(snapshot);
}

type DiagnosticsSnapshot = {
  generatedAt: string;
  extensionVersion: string;
  vscodeVersion: string;
  nodeVersion: string;
  workspace: string;
  workspaceTrusted: boolean;
  settings: {
    theme: string;
    cache: boolean;
    redact: boolean;
    highlight: boolean;
    securityMode: boolean;
    debug: boolean;
    promptTemplate: string;
  };
  syntaxCheckerStatus: string;
  provider: {
    active: string;
    model?: string;
    baseUrl?: string;
    host?: string;
    apiKeySet: boolean;
  };
  localProviders: {
    ollama: { host: string; reachable: boolean };
    lmstudio: { host: string; reachable: boolean };
  };
  autoDetect: {
    ran: boolean;
    time?: string;
    items: Array<{ id: string; host: string; ok: boolean }>;
  };
  providerHealth: {
    enabled: boolean;
    report: string;
  };
};

async function buildDiagnosticsSnapshot(force = false): Promise<DiagnosticsSnapshot> {
  const cfg = resolveProviderConfig(buildEngineOptions());
  const settings = vscode.workspace.getConfiguration('errpilot');
  const ollamaHost = getConfig('ollamaHost') || 'http://localhost:11434';
  const lmstudioHost = getConfig('lmstudioHost') || 'http://localhost:1234';
  const [ollama, lmstudio] = await Promise.all([
    isOllamaAvailable(ollamaHost),
    isLmStudioAvailable(lmstudioHost),
  ]);
  const healthEnabled = Boolean(force || cfg.provider);
  const doctor = healthEnabled ? await runProviderDoctor() : 'Skipped (no active provider selected).';
  return {
    generatedAt: new Date().toISOString(),
    extensionVersion: extensionContext?.extension?.packageJSON?.version || 'unknown',
    vscodeVersion: vscode.version,
    nodeVersion: process.version,
    workspace: getWorkspaceRoot() || 'No folder opened',
    workspaceTrusted: vscode.workspace.isTrusted,
    settings: {
      theme: settings.get<string>('theme') || 'neon',
      cache: settings.get<boolean>('cache', true),
      redact: settings.get<boolean>('redact', true),
      highlight: settings.get<boolean>('highlight', true),
      securityMode: settings.get<boolean>('security', false),
      debug: settings.get<boolean>('debug', false),
      promptTemplate: settings.get<string>('prompt', '') || 'none',
    },
    syntaxCheckerStatus: buildDiagnosticsCheckerStatusLine(),
    provider: {
      active: cfg.provider,
      model: cfg.model || undefined,
      baseUrl: cfg.baseUrl || undefined,
      host: cfg.host || undefined,
      apiKeySet: Boolean(cfg.apiKey),
    },
    localProviders: {
      ollama: { host: ollamaHost, reachable: ollama },
      lmstudio: { host: lmstudioHost, reachable: lmstudio },
    },
    autoDetect: {
      ran: Boolean(lastAutoDetectSnapshot),
      time: lastAutoDetectSnapshot ? new Date(lastAutoDetectSnapshot.ts).toLocaleString() : undefined,
      items: lastAutoDetectSnapshot
        ? lastAutoDetectSnapshot.items.map((item) => ({ id: item.id, host: item.host, ok: item.ok }))
        : [],
    },
    providerHealth: {
      enabled: healthEnabled,
      report: doctor,
    },
  };
}

function formatDiagnosticsReport(snapshot: DiagnosticsSnapshot): string {
  const lines: string[] = [];
  lines.push(`Extension: ${snapshot.extensionVersion}`);
  lines.push(`VS Code: ${snapshot.vscodeVersion}`);
  lines.push(`Node: ${snapshot.nodeVersion}`);
  lines.push(`Workspace: ${snapshot.workspace}`);
  lines.push(`Workspace trust: ${snapshot.workspaceTrusted ? 'trusted' : 'untrusted'}`);
  lines.push(`Generated at: ${snapshot.generatedAt}`);
  lines.push('');
  lines.push('Settings:');
  lines.push(`- Theme: ${snapshot.settings.theme}`);
  lines.push(`- Cache: ${snapshot.settings.cache ? 'on' : 'off'}`);
  lines.push(`- Redact: ${snapshot.settings.redact ? 'on' : 'off'}`);
  lines.push(`- Highlight: ${snapshot.settings.highlight ? 'on' : 'off'}`);
  lines.push(`- Security mode: ${snapshot.settings.securityMode ? 'on' : 'off'}`);
  lines.push(`- Debug: ${snapshot.settings.debug ? 'on' : 'off'}`);
  lines.push(`- Prompt template: ${snapshot.settings.promptTemplate}`);
  lines.push(`- ${snapshot.syntaxCheckerStatus}`);
  lines.push('');
  lines.push(`Active provider: ${snapshot.provider.active}`);
  if (snapshot.provider.model) lines.push(`Model: ${snapshot.provider.model}`);
  if (snapshot.provider.baseUrl) lines.push(`Base URL: ${snapshot.provider.baseUrl}`);
  if (snapshot.provider.host) lines.push(`Host: ${snapshot.provider.host}`);
  lines.push(`API key: ${snapshot.provider.apiKeySet ? 'set' : 'missing'}`);
  lines.push('');
  lines.push('Local providers:');
  lines.push(`- Ollama (${snapshot.localProviders.ollama.host}): ${snapshot.localProviders.ollama.reachable ? 'reachable' : 'not reachable'}`);
  lines.push(`- LM Studio (${snapshot.localProviders.lmstudio.host}): ${snapshot.localProviders.lmstudio.reachable ? 'reachable' : 'not reachable'}`);
  lines.push('');
  lines.push('Auto-detect (last run):');
  if (snapshot.autoDetect.ran) {
    lines.push(`- Time: ${snapshot.autoDetect.time}`);
    snapshot.autoDetect.items.forEach((item) => {
      lines.push(`- ${item.id} (${item.host}): ${item.ok ? 'reachable' : 'not reachable'}`);
    });
  } else {
    lines.push('- not run yet');
  }
  lines.push('');
  lines.push('Provider health:');
  lines.push(snapshot.providerHealth.report);
  return lines.join('\n');
}

function diagnosticsSnapshotToJson(snapshot: DiagnosticsSnapshot) {
  return {
    generatedAt: snapshot.generatedAt,
    extension: snapshot.extensionVersion,
    vscode: snapshot.vscodeVersion,
    node: snapshot.nodeVersion,
    workspace: snapshot.workspace,
    workspaceTrust: snapshot.workspaceTrusted ? 'trusted' : 'untrusted',
    settings: snapshot.settings,
    syntaxCheckerStatus: snapshot.syntaxCheckerStatus,
    provider: snapshot.provider,
    localProviders: snapshot.localProviders,
    autoDetect: snapshot.autoDetect,
    providerHealth: snapshot.providerHealth,
    report: formatDiagnosticsReport(snapshot),
  };
}

function flattenForDiagnostics(value: any, prefix = ''): Record<string, string> {
  const out: Record<string, string> = {};
  if (value === null || value === undefined) {
    if (prefix) out[prefix] = '';
    return out;
  }
  if (Array.isArray(value)) {
    if (!value.length) {
      if (prefix) out[prefix] = '[]';
      return out;
    }
    value.forEach((item, idx) => {
      Object.assign(out, flattenForDiagnostics(item, prefix ? `${prefix}.${idx}` : String(idx)));
    });
    return out;
  }
  if (typeof value === 'object') {
    const entries = Object.entries(value);
    if (!entries.length && prefix) {
      out[prefix] = '{}';
      return out;
    }
    for (const [key, item] of entries) {
      const next = prefix ? `${prefix}.${key}` : key;
      Object.assign(out, flattenForDiagnostics(item, next));
    }
    return out;
  }
  if (prefix) out[prefix] = String(value);
  return out;
}

function quoteCsv(value: string): string {
  const escaped = String(value || '').replace(/"/g, '""');
  return `"${escaped}"`;
}

function diagnosticsJsonToCsv(data: Record<string, any>) {
  const flat = flattenForDiagnostics(data);
  const rows = Object.keys(flat)
    .sort((a, b) => a.localeCompare(b))
    .map((key) => `${quoteCsv(key)},${quoteCsv(flat[key])}`);
  return `key,value\n${rows.join('\n')}`;
}

function diagnosticsJsonToJsonl(data: Record<string, any>) {
  const flat = flattenForDiagnostics(data);
  return Object.keys(flat)
    .sort((a, b) => a.localeCompare(b))
    .map((key) => JSON.stringify({ key, value: flat[key] }))
    .join('\n');
}

async function exportDiagnostics(format: string) {
  try {
    const snapshot = await buildDiagnosticsSnapshot(true);
    const now = new Date();
    const defaultUri = vscode.Uri.file(`errpilot-diagnostics-${now.getTime()}.${format === 'csv' ? 'csv' : 'json'}`);
    const uri = await vscode.window.showSaveDialog({
      defaultUri,
      filters: format === 'csv' ? { 'CSV': ['csv'] } : { 'JSON': ['json'] },
    });
    if (!uri) return;
    const json = diagnosticsSnapshotToJson(snapshot);
    const payload = format === 'csv' ? diagnosticsJsonToCsv(json) : JSON.stringify(json, null, 2);
    await vscode.workspace.fs.writeFile(uri, Buffer.from(payload, 'utf8'));
    void vscode.window.showInformationMessage(`Diagnostics exported to ${uri.fsPath}`);
    diagnosticsProvider?.postMessage({ type: 'diagnostics:exported', path: uri.fsPath });
  } catch (err: any) {
    void vscode.window.showErrorMessage(`Diagnostics export failed: ${err?.message || 'unknown error'}`);
    diagnosticsProvider?.postMessage({ type: 'diagnostics:exported', error: err?.message || 'unknown error' });
  }
}

async function copyDiagnosticsJson() {
  try {
    const snapshot = await buildDiagnosticsSnapshot(true);
    const json = JSON.stringify(diagnosticsSnapshotToJson(snapshot), null, 2);
    await vscode.env.clipboard.writeText(json);
    void vscode.window.showInformationMessage('Diagnostics JSON copied to clipboard.');
  } catch (err: any) {
    void vscode.window.showErrorMessage(`Copy JSON failed: ${err?.message || 'unknown error'}`);
  }
}

async function copyDiagnosticsCsv() {
  try {
    const snapshot = await buildDiagnosticsSnapshot(true);
    const csv = diagnosticsJsonToCsv(diagnosticsSnapshotToJson(snapshot));
    await vscode.env.clipboard.writeText(csv);
    void vscode.window.showInformationMessage('Diagnostics CSV copied to clipboard.');
  } catch (err: any) {
    void vscode.window.showErrorMessage(`Copy CSV failed: ${err?.message || 'unknown error'}`);
  }
}

async function copyDiagnosticsJsonl() {
  try {
    const snapshot = await buildDiagnosticsSnapshot(true);
    const jsonl = diagnosticsJsonToJsonl(diagnosticsSnapshotToJson(snapshot));
    await vscode.env.clipboard.writeText(jsonl);
    void vscode.window.showInformationMessage('Diagnostics JSONL copied to clipboard.');
  } catch (err: any) {
    void vscode.window.showErrorMessage(`Copy JSONL failed: ${err?.message || 'unknown error'}`);
  }
}


async function runQuickstartSample(cwd?: string): Promise<string> {
  const sample = `Traceback (most recent call last):\n  File \"app.py\", line 2, in <module>\n    print(\"age: \" + 42)\nTypeError: can only concatenate str (not \"int\") to str`;
  return withAnalysisLock(async () => {
    const prevCwd = process.cwd();
    if (cwd) {
      try { process.chdir(cwd); } catch { /* non-existent or no permission; fall through */ }
    }
    try {
      const result = await analyzeErrorDetailed(sample, { ...buildEngineOptions(), noSpinner: true, highlight: false });
      return result.formatted || result.raw || '';
    } finally {
      if (cwd) process.chdir(prevCwd);
    }
  });
}

let lastAppliedSkills: Array<{ id: string; name: string }> | null = null;

function setLastAppliedSkills(skills: Array<{ id: string; name: string }> | null) {
  lastAppliedSkills = skills;
}

function getLastAppliedSkills(): Array<{ id: string; name: string }> | null {
  return lastAppliedSkills;
}

async function applyPatchAtomically(
  diff: string,
  baseDir: string,
  files?: string[],
  hunkPatch?: string
): Promise<{ applied: number; failed: number; snapshots: Map<string, string> }> {
  const blocks = parsePatchBlocks(diff, getFileStats);
  const { ordered, hasCircular, warnings } = orderPatchesByDependency(blocks, baseDir);

  if (warnings.length > 0) {
    void vscode.window.showWarningMessage(warnings.join('; '));
  }

  const snapshots = new Map<string, string>();
  let applied = 0;
  let failed = 0;

  for (const block of ordered) {
    if (files && files.length && !files.includes(block.filePath)) continue;
    if (hunkPatch && block.patch !== hunkPatch) continue;
    const filePath = path.isAbsolute(block.filePath) ? block.filePath : path.join(baseDir, block.filePath);
    if (!fs.existsSync(filePath)) {
      failed++;
      continue;
    }
    let original: string;
    try {
      original = fs.readFileSync(filePath, 'utf8');
    } catch (err: any) {
      failed++;
      outputChannel?.appendLine(`[ErrPilot] Cannot read ${filePath}: ${err?.message || 'unknown error'}`);
      continue;
    }
    snapshots.set(filePath, original);
  }

  for (const block of ordered) {
    if (files && files.length && !files.includes(block.filePath)) continue;
    if (hunkPatch && block.patch !== hunkPatch) continue;
    const filePath = path.isAbsolute(block.filePath) ? block.filePath : path.join(baseDir, block.filePath);
    if (!snapshots.has(filePath)) continue;

    const original = snapshots.get(filePath)!;
    const patched = applyUnifiedPatch(original, hunkPatch || block.patch);
    if (patched === false) {
      failed++;
    } else {
      try {
        fs.writeFileSync(filePath, patched, 'utf8');
        applied++;
      } catch (err: any) {
        failed++;
        outputChannel?.appendLine(`[ErrPilot] Cannot write ${filePath}: ${err?.message || 'unknown error'}; rolling back.`);
        for (const [rollbackPath, originalContent] of snapshots.entries()) {
          try { fs.writeFileSync(rollbackPath, originalContent, 'utf8'); } catch { /* best effort */ }
        }
        void vscode.window.showErrorMessage(`Patch apply failed at ${filePath}; rolled back ${snapshots.size} file(s).`);
        return { applied, failed, snapshots };
      }
    }
  }

  if (failed > 0 && applied === 0) {
    for (const [filePath, original] of snapshots.entries()) {
      fs.writeFileSync(filePath, original, 'utf8');
    }
  }

  return { applied, failed, snapshots };
}

async function applyPatchToWorkspace(diff: string, files?: string[], hunkPatch?: string) {
  const runCwd = lastDiff?.baseDir || getRunCwd();
  if (!runCwd) {
    void vscode.window.showErrorMessage('Open a file or folder first.');
    return;
  }
  if (!vscode.workspace.isTrusted) {
    const choice = await vscode.window.showWarningMessage(
      'ErrPilot cannot apply patches in an untrusted workspace.',
      'Trust & Apply',
      'Manage Trust'
    );
    if (choice === 'Trust & Apply') {
      pendingApplyDiff = { diff, files, hunkPatch };
      postToOpenViews({ type: 'workspace:trust', trusted: false, pendingApply: true });
      updateTrustStatus(false);
      await vscode.commands.executeCommand('workbench.trust.manage');
      const trusted = await waitForWorkspaceTrust(15000);
      if (!trusted) {
        pendingApplyDiff = null;
        updateTrustStatus(false);
        void vscode.window.showWarningMessage('Workspace is still untrusted. Patch not applied.');
        return;
      }
      const payload = pendingApplyDiff;
      pendingApplyDiff = null;
      updateTrustStatus(true);
      if (payload) {
        await applyPatchToWorkspace(payload.diff, payload.files, payload.hunkPatch);
        void vscode.window.showInformationMessage('ErrPilot applied the pending patch after trust.');
        return;
      }
    } else if (choice === 'Manage Trust') {
      await vscode.commands.executeCommand('workbench.trust.manage');
      return;
    } else {
      return;
    }
  }
  if (!diff || diff.trim().length === 0) {
    void vscode.window.showWarningMessage('No diff to apply.');
    return;
  }

  const validation = await validatePatch(diff, runCwd);
  if (!validation.valid) {
    const showDetails = await vscode.window.showErrorMessage(
      `Patch validation failed: ${validation.issues.length} issue(s) found.`,
      'Show Details',
      'Apply Anyway',
      'Cancel'
    );

    if (showDetails === 'Show Details') {
      const doc = await vscode.workspace.openTextDocument({
        content: `# Patch Validation Issues\n\n${validation.issues.map((i) => `- ${i}`).join('\n')}\n\n## Warnings\n\n${validation.warnings.map((w) => `- ${w}`).join('\n')}`,
        language: 'markdown',
      });
      await vscode.window.showTextDocument(doc, { preview: true });
    }

    if (showDetails !== 'Apply Anyway') {
      return;
    }
  } else if (validation.warnings.length > 0) {
    void vscode.window.showWarningMessage(
      `Patch validation passed with warnings: ${validation.warnings.join('; ')}`
    );
  }

  const blocks = parsePatchBlocks(diff, getFileStats);
  if (!blocks.length) {
    void vscode.window.showWarningMessage('No patch blocks found.');
    return;
  }
  let applied = 0;
  let failed = 0;
  const snapshots = new Map<string, string>();

  if (!hunkPatch && blocks.length > 1) {
    const result = await applyPatchAtomically(diff, runCwd, files, hunkPatch);
    applied = result.applied;
    failed = result.failed;
    result.snapshots.forEach((content, filePath) => snapshots.set(filePath, content));
  } else {
    for (const block of blocks) {
      if (files && files.length && !files.includes(block.filePath)) continue;
      if (hunkPatch && block.patch !== hunkPatch) continue;
      const filePath = path.isAbsolute(block.filePath) ? block.filePath : path.join(runCwd, block.filePath);
      if (!fs.existsSync(filePath)) continue;
      const original = fs.readFileSync(filePath, 'utf8');
      snapshots.set(filePath, original);
      const patched = applyUnifiedPatch(original, hunkPatch || block.patch);
      if (patched === false) continue;
      fs.writeFileSync(filePath, patched, 'utf8');
      applied += 1;
    }
    if (hunkPatch && applied === 0) {
      failed += 1;
    }
  }
  if (applied > 0) {
    const affectedFiles = Array.from(snapshots.keys());
    addRollbackEntry(`Patch applied to ${applied} file(s)`, snapshots, affectedFiles, runCwd);
    logInfo(`Applied patch to ${applied} file(s).`);
    void vscode.window.showInformationMessage(`ErrPilot applied patch to ${applied} file(s). Use "ErrPilot: Rollback Patch" to undo.`);

    const skills = getLastAppliedSkills();
    if (skills?.length) {
      void recordSkillEffectiveness(skills.map((s) => ({
        skillId: s.id,
        skillName: s.name,
        timestamp: new Date().toISOString(),
        outcome: 'accepted',
        mode: 'fix',
      })));
    }
  } else if (failed > 0) {
    const restore = await vscode.window.showWarningMessage('Hunk apply failed. Roll back changes?', 'Rollback', 'Keep');
    if (restore === 'Rollback') {
      for (const [filePath, original] of snapshots.entries()) {
        fs.writeFileSync(filePath, original, 'utf8');
      }
      logInfo('Rollback complete.');
      void vscode.window.showInformationMessage('Rollback complete.');

      const skills = getLastAppliedSkills();
      if (skills?.length) {
        void recordSkillEffectiveness(skills.map((s) => ({
          skillId: s.id,
          skillName: s.name,
          timestamp: new Date().toISOString(),
          outcome: 'rejected',
          mode: 'fix',
        })));
      }
    } else {
      const skills = getLastAppliedSkills();
      if (skills?.length) {
        void recordSkillEffectiveness(skills.map((s) => ({
          skillId: s.id,
          skillName: s.name,
          timestamp: new Date().toISOString(),
          outcome: 'partial',
          mode: 'fix',
        })));
      }
    }
  } else {
    logInfo('Patch apply failed.');
    void vscode.window.showErrorMessage('Failed to apply patch.');

    const skills = getLastAppliedSkills();
    if (skills?.length) {
      void recordSkillEffectiveness(skills.map((s) => ({
        skillId: s.id,
        skillName: s.name,
        timestamp: new Date().toISOString(),
        outcome: 'rejected',
        mode: 'fix',
      })));
    }
  }
}

function loadRollbackHistory() {
  try {
    const stored = extensionContext?.globalState.get<Array<{ id: string; timestamp: number; label: string; snapshots: Array<[string, string]>; files: string[]; baseDir: string }>>(ROLLBACK_HISTORY_KEY);
    if (stored && Array.isArray(stored)) {
      rollbackHistory = stored.map((entry) => ({
        ...entry,
        snapshots: new Map(entry.snapshots),
      }));
    }
  } catch {
    rollbackHistory = [];
  }
}

function saveRollbackHistory() {
  try {
    const serializable = rollbackHistory.map((entry) => ({
      ...entry,
      snapshots: Array.from(entry.snapshots.entries()),
    }));
    void extensionContext?.globalState.update(ROLLBACK_HISTORY_KEY, serializable);
  } catch {
    outputChannel?.appendLine('[ErrPilot] Failed to save rollback history.');
  }
}

function addRollbackEntry(label: string, snapshots: Map<string, string>, files: string[], baseDir: string) {
  const entry: RollbackEntry = {
    id: `rollback-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: Date.now(),
    label,
    snapshots,
    files,
    baseDir,
  };
  rollbackHistory.unshift(entry);
  if (rollbackHistory.length > rollbackHistoryMax) {
    rollbackHistory = rollbackHistory.slice(0, rollbackHistoryMax);
  }
  saveRollbackHistory();
  return entry.id;
}

async function rollbackPatch(entryId: string) {
  const entry = rollbackHistory.find((e) => e.id === entryId);
  if (!entry) {
    void vscode.window.showErrorMessage('Rollback entry not found.');
    return;
  }
  if (!vscode.workspace.isTrusted) {
    void vscode.window.showWarningMessage('Cannot rollback in an untrusted workspace.');
    return;
  }
  const confirm = await vscode.window.showWarningMessage(
    `Rollback "${entry.label}"? This will restore ${entry.files.length} file(s) to their pre-patch state.`,
    'Rollback',
    'Cancel'
  );
  if (confirm !== 'Rollback') return;

  let restored = 0;
  let failed = 0;
  for (const [filePath, original] of entry.snapshots.entries()) {
    try {
      if (fs.existsSync(filePath)) {
        fs.writeFileSync(filePath, original, 'utf8');
        restored += 1;
      } else {
        failed += 1;
      }
    } catch {
      failed += 1;
    }
  }

  rollbackHistory = rollbackHistory.filter((e) => e.id !== entryId);
  saveRollbackHistory();

  if (restored > 0) {
    logInfo(`Rollback complete: restored ${restored} file(s).`);
    void vscode.window.showInformationMessage(`ErrPilot rolled back ${restored} file(s).`);
  } else {
    void vscode.window.showErrorMessage(`Rollback failed: ${failed} file(s) could not be restored.`);
  }
}

async function showRollbackHistory() {
  if (rollbackHistory.length === 0) {
    void vscode.window.showInformationMessage('No rollback history available.');
    return;
  }
  const items = rollbackHistory.map((entry) => ({
    label: `$(history) ${entry.label}`,
    description: `${entry.files.length} file(s) · ${new Date(entry.timestamp).toLocaleString()}`,
    detail: entry.files.slice(0, 3).join(', ') + (entry.files.length > 3 ? ` +${entry.files.length - 3} more` : ''),
    entryId: entry.id,
  }));
  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: 'Select a patch to rollback',
    matchOnDescription: true,
    matchOnDetail: true,
  });
  if (selected) {
    await rollbackPatch(selected.entryId);
  }
}

async function waitForWorkspaceTrust(timeoutMs: number): Promise<boolean> {
  if (vscode.workspace.isTrusted) return true;
  return new Promise((resolve) => {
    const workspaceAny = vscode.workspace as any;
    const timer = setTimeout(() => {
      trustDisposable?.dispose();
      resolve(vscode.workspace.isTrusted);
    }, timeoutMs);
    let trustDisposable: vscode.Disposable | undefined;
    if (typeof workspaceAny.onDidChangeWorkspaceTrust === 'function') {
      trustDisposable = workspaceAny.onDidChangeWorkspaceTrust((trusted: boolean) => {
        if (trusted) {
          clearTimeout(timer);
          trustDisposable?.dispose();
          resolve(true);
        }
      });
      return;
    }
    if (typeof workspaceAny.onDidGrantWorkspaceTrust === 'function') {
      trustDisposable = workspaceAny.onDidGrantWorkspaceTrust(() => {
        clearTimeout(timer);
        trustDisposable?.dispose();
        resolve(true);
      });
      return;
    }
    clearTimeout(timer);
    resolve(false);
  });
}

function getFileStats(filePath: string): { sizeBytes: number; language: string } {
  const root = lastDiff?.baseDir || getRunCwd();
  const abs = root ? (path.isAbsolute(filePath) ? filePath : path.join(root, filePath)) : filePath;
  let sizeBytes = 0;
  try {
    if (abs && fs.existsSync(abs)) {
      sizeBytes = fs.statSync(abs).size;
    }
  } catch {
    sizeBytes = 0;
  }
  const ext = path.extname(filePath).toLowerCase();
  const language = ext.replace('.', '') || 'unknown';
  return { sizeBytes, language };
}

function publishPolicyDiagnostics(policy: any, baseDir?: string) {
  const violations = Array.isArray(policy?.violations) ? policy.violations : [];
  policyDiagnostics.clear();
  if (!violations.length) {
    postSyntaxCheckerStatusToViews();
    return;
  }
  const grouped = new Map<string, vscode.Diagnostic[]>();
  for (const violation of violations) {
    const filePath = String(violation.filePath || '');
    if (!filePath) continue;
    const abs = path.isAbsolute(filePath) ? filePath : path.join(baseDir || getRunCwd() || '', filePath);
    const range = new vscode.Range(0, 0, 0, 1);
    const severity = violation.severity === 'high'
      ? vscode.DiagnosticSeverity.Error
      : violation.severity === 'medium'
        ? vscode.DiagnosticSeverity.Warning
        : vscode.DiagnosticSeverity.Information;
    const message = `Policy: ${violation.id} — ${violation.message} (Autofix: ${violation.suggestion})`;
    const diagnostic = new vscode.Diagnostic(range, message, severity);
    const list = grouped.get(abs) || [];
    list.push(diagnostic);
    grouped.set(abs, list);
  }
  for (const [abs, list] of grouped.entries()) {
    policyDiagnostics.set(vscode.Uri.file(abs), list);
  }
  postSyntaxCheckerStatusToViews();
}

async function showDiffPreview(diff: string, baseDir?: string, preferFile?: string, hunkPatch?: string) {
  const blocks = parsePatchBlocks(diff, getFileStats);
  if (!blocks.length) return;
  const first = preferFile ? blocks.find((b) => b.filePath === preferFile) || blocks[0] : blocks[0];
  const patchToApply = hunkPatch || first.patch;
  const root = baseDir || getRunCwd();
  if (!root) return;
  const originalPath = path.isAbsolute(first.filePath) ? first.filePath : path.join(root, first.filePath);
  if (!fs.existsSync(originalPath)) return;
  let original: string;
  try {
    original = fs.readFileSync(originalPath, 'utf8');
  } catch {
    return;
  }
  const patched = applyUnifiedPatch(original, patchToApply);
  if (patched === false) return;
  const originalDoc = await vscode.workspace.openTextDocument(originalPath);
  const patchedDoc = await vscode.workspace.openTextDocument({ content: patched, language: originalDoc.languageId });
  const title = blocks.length > 1
    ? `ErrPilot: Proposed Fix (${first.filePath}) [1/${blocks.length}]`
    : 'ErrPilot: Proposed Fix';
  await vscode.commands.executeCommand('vscode.diff', originalDoc.uri, patchedDoc.uri, title);
  const line = extractFirstHunkLine(patchToApply);
  if (line) {
    const editor = await vscode.window.showTextDocument(patchedDoc, { preview: true, viewColumn: vscode.ViewColumn.Beside });
    const pos = new vscode.Position(Math.max(0, line - 1), 0);
    editor.selection = new vscode.Selection(pos, pos);
    editor.revealRange(new vscode.Range(pos, pos), vscode.TextEditorRevealType.InCenter);
  }
}

async function showMultiDiffPreview(diff: string, baseDir?: string) {
  const blocks = parsePatchBlocks(diff, getFileStats);
  if (!blocks.length) {
    void vscode.window.showInformationMessage('No diff files to preview.');
    return;
  }
  const root = baseDir || getRunCwd();
  if (!root) return;

  for (const block of blocks) {
    const originalPath = path.isAbsolute(block.filePath) ? block.filePath : path.join(root, block.filePath);
    if (!fs.existsSync(originalPath)) continue;
    const original = fs.readFileSync(originalPath, 'utf8');
    const patched = applyUnifiedPatch(original, block.patch);
    if (patched === false) continue;

    const originalDoc = await vscode.workspace.openTextDocument(vscode.Uri.file(originalPath));
    const patchedDoc = await vscode.workspace.openTextDocument({
      content: patched,
      language: originalDoc.languageId,
    });
    const title = `ErrPilot: ${block.filePath} (${block.added}+ ${block.removed}-)`;
    await vscode.commands.executeCommand('vscode.diff', originalDoc.uri, patchedDoc.uri, title);
  }

  void vscode.window.showInformationMessage(`Opened ${blocks.length} diff preview(s).`);
}

function buildWebviewDeps(): WebviewProviderDeps {
  return {
    getWebviewHtml,
    postMessageToAll: postAll,
    postProviderStateToWebview,
    ensureProviderUiStateFresh,
    postPromptTemplates,
    postPilotSnapshot,
    loadPromptPreview,
    applyPromptTemplate,
    openPromptsFolder,
    createPromptTemplate,
    createPromptTemplateFromSelection,
    applyPatchToWorkspace,
    showDiffPreview,
    summarizeTerminal,
    rerunSignature,
    previewSignature,
    previewAndApplySignature,
    applySignatureFix,
    clearSignatureCache,
    openSignatureFile,
    runFixProject,
    runFixPwd,
    runSelfHealFromEditor,
    runBatchSummary,
    runFromIncidentUrl,
    runRuntimeTimelineFromWorkspace,
    runRuntimeIntelFromWorkspace,
    runPatchPreviewFromIncident,
    runDiffIntelSnapshotFromEditor,
    runMemorySuggestFromWorkspace,
    runShareIncidentReportFromWorkspace,
    runEvalBenchFromWorkspace,
    runEvalReportFromWorkspace,
    recentRuns,
    lastTerminalSummary,
    liveTerminalText,
    lastDiff,
    recentRunDetails,
    enrichSignatureCache,
    pendingApplyDiff,
  };
}

export function activate(context: vscode.ExtensionContext) {
  try {
  extensionContext = context;
  outputChannel = vscode.window.createOutputChannel('ErrPilot');
  context.subscriptions.push(outputChannel);
  context.subscriptions.push(initPerformanceMonitoring(outputChannel));
  context.subscriptions.push(initNotificationCenter(outputChannel));
  context.subscriptions.push(syntaxDiagnostics);
  context.subscriptions.push(policyDiagnostics);
  context.subscriptions.push({
    dispose: () => {
      for (const timer of syntaxScanTimers.values()) clearTimeout(timer);
      syntaxScanTimers.clear();
      syntaxScanVersions.clear();
    },
  });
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
  loadSignatureState();
  loadRollbackHistory();
  recordUpdate(context, context.extension.packageJSON.version);

  const statusBars = createStatusBarItems(context, { openSettings: 'errpilot.openSettings', openPanel: 'errpilot.openPanel', skillsBrowser: 'errpilot.skillsBrowser' });
  statusItem = statusBars.statusItem;
  trustStatusItem = statusBars.trustStatusItem;
  updateTrustStatus(vscode.workspace.isTrusted);

  const skillsStatus = getSkillsStatus();
  updateSkillsStatus(skillsStatus.enabled, skillsStatus.environment, skillsStatus.totalSkills);
  startSkillFileWatcher(context);

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.openPanel', () => {
      ErrPilotPanel.createOrShow(context, buildWebviewDeps());
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.openSettings', async () => {
      await focusSettingsView();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.quickWorkflow', async () => {
      await showWorkflowQuickPick();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.updateIncidentBadge', (count: number) => {
      updateIncidentBadge(count);
    })
  );

  try {
    const webviewDeps = buildWebviewDeps();
    sidebarProvider = new ErrPilotSidebarProvider(context);
    context.subscriptions.push(
      vscode.window.registerWebviewViewProvider('errpilot.sidebar', sidebarProvider, { webviewOptions: { retainContextWhenHidden: true } })
    );
    settingsProvider = new ErrPilotSettingsProvider(context);
    context.subscriptions.push(
      vscode.window.registerWebviewViewProvider('errpilot.settings', settingsProvider, { webviewOptions: { retainContextWhenHidden: true } })
    );
    providersProvider = new ErrPilotProvidersProvider(context);
    context.subscriptions.push(
      vscode.window.registerWebviewViewProvider('errpilot.providers', providersProvider, { webviewOptions: { retainContextWhenHidden: true } })
    );
    diagnosticsProvider = new ErrPilotDiagnosticsProvider(context);
    context.subscriptions.push(
      vscode.window.registerWebviewViewProvider('errpilot.diagnostics', diagnosticsProvider, { webviewOptions: { retainContextWhenHidden: true } })
    );
    runtimeProvider = new ErrPilotRuntimeProvider(context);
    context.subscriptions.push(
      vscode.window.registerWebviewViewProvider('errpilot.runtime', runtimeProvider, { webviewOptions: { retainContextWhenHidden: true } })
    );
    promptsProvider = new ErrPilotPromptsProvider(context);
    context.subscriptions.push(
      vscode.window.registerWebviewViewProvider('errpilot.prompts', promptsProvider, { webviewOptions: { retainContextWhenHidden: true } })
    );

    vscode.workspace.textDocuments.forEach(scanForErrors);
    context.subscriptions.push(
      vscode.workspace.onDidOpenTextDocument(scanForErrors),
      vscode.workspace.onDidChangeTextDocument((event) => scanForErrors(event.document)),
      vscode.workspace.onDidCloseTextDocument((document) => {
        clearSyntaxScanState(document.uri);
        syntaxDiagnostics.delete(document.uri);
        policyDiagnostics.delete(document.uri);
        postSyntaxCheckerStatusToViews();
      })
    );
    registerTerminalCapture(context);
    const handleTrustChange = (trusted: boolean) => {
      postToOpenViews({ type: 'workspace:trust', trusted, pendingApply: Boolean(pendingApplyDiff) });
      promptsProvider?.postPrompts();
      updateTrustStatus(trusted);
      if (trusted && pendingApplyDiff) {
        const payload = pendingApplyDiff;
        pendingApplyDiff = null;
        void applyPatchToWorkspace(payload.diff, payload.files, payload.hunkPatch);
        void vscode.window.showInformationMessage('ErrPilot applied the pending patch after trust.');
      }
    };
    const workspaceAny = vscode.workspace as any;
    if (typeof workspaceAny.onDidChangeWorkspaceTrust === 'function') {
      context.subscriptions.push(
        workspaceAny.onDidChangeWorkspaceTrust((trusted: boolean) => {
          handleTrustChange(Boolean(trusted));
        })
      );
    } else if (typeof workspaceAny.onDidGrantWorkspaceTrust === 'function') {
      context.subscriptions.push(
        workspaceAny.onDidGrantWorkspaceTrust(() => {
          handleTrustChange(true);
        })
      );
    } else {
      logInfo('[ErrPilot] Workspace trust change events are unavailable in this VS Code version.');
    }

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.showMetrics', async () => {
      await showMetricsPanel();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.clearMetrics', () => {
      clearMetrics();
      void vscode.window.showInformationMessage('Performance metrics cleared.');
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.workspaceOverview', async () => {
      await showWorkspaceOverview();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.selectWorkspaceFolder', async () => {
      const folder = await showWorkspaceFolderPicker();
      if (folder) {
        void vscode.window.showInformationMessage(`Selected workspace: ${folder.name}`);
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.settingsRecommendations', async () => {
      await showSettingsRecommendations();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.startOnboarding', async () => {
      await startOnboarding(context);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.resetOnboarding', async () => {
      await resetOnboarding(context);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.onboardingTopics', () => {
      showOnboardingQuickPick(context);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.healthCheck', async () => {
      await showHealthCheck();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.quickHealth', async () => {
      const summary = getHealthSummary();
      void vscode.window.setStatusBarMessage(`ErrPilot: ${summary}`, 5000);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.notifications', async () => {
      await showNotificationCenter();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.clearNotifications', () => {
      clearNotificationHistory();
      void vscode.window.showInformationMessage('Notification history cleared.');
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.insertSnippet', async () => {
      await insertSnippet();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.snippetLibrary', async () => {
      await showSnippetLibrary();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.promptLibrary', async () => {
      await showPromptLibrary();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.createPrompt', async () => {
      await openPromptEditor();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.applyPrompt', async () => {
      const templates = listPromptTemplates();
      if (templates.length === 0) {
        void vscode.window.showInformationMessage('No prompt templates available. Create one first.');
        return;
      }
      const items = templates.map((t) => ({
        label: `$(comment) ${t.name}`,
        description: t.category,
        detail: t.description,
        name: t.name,
      }));
      const selected = await vscode.window.showQuickPick(items, {
        placeHolder: 'Select prompt template to apply',
      });
      if (selected) {
        await applyPromptTemplate(selected.name);
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.checkForUpdates', async () => {
      await checkForUpdates(context);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.updateHistory', async () => {
      await showUpdateHistory(context);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.updateSettings', async () => {
      await configureUpdateSettings();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.shortcuts', async () => {
      await showShortcutReference();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.searchShortcuts', async () => {
      await searchShortcuts();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.workspaceTemplates', async () => {
      await showWorkspaceTemplates();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.createTemplate', async () => {
      await createCustomTemplate();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.telemetryDashboard', async () => {
      await showTelemetryDashboard(context);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.resetMetrics', async () => {
      resetAllMetrics(context);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.createComparison', async () => {
      await createComparisonFromSelection();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.comparisonFromClipboard', async () => {
      await createComparisonFromClipboard();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.comparisonLibrary', async () => {
      await showComparisonLibrary();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.compareWithFile', async () => {
      await compareWithFile();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.errorPatterns', async () => {
      await showErrorPatternLibrary();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.searchErrorPatterns', async () => {
      await searchErrorPatterns();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.createErrorPattern', async () => {
      await createCustomPattern();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.startRecording', async () => {
      await startRecording();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.stopRecording', async () => {
      await stopRecording();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.sessionRecordings', async () => {
      await showSessionRecordings();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.sharedIncidents', async () => {
      await showSharedIncidents();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.importIncident', async () => {
      await importSharedIncident();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.createIncident', async () => {
      await createSharedIncident();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.rootCauseAnalysis', async () => {
      await performRootCauseAnalysis();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.analysisHistory', async () => {
      await showAnalysisHistory();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.analyzeSelectionRCA', async () => {
      await analyzeSelectionRCA();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.skillsBrowser', async () => {
      await showSkillsBrowser();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.createSkill', async () => {
      await createCustomSkill();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.skillsStatus', async () => {
      const status = getSkillsStatus();
      const message = `Skills: ${status.enabled ? 'ON' : 'OFF'} | Environment: ${status.environment} | Sources: ${status.sources} | Total: ${status.totalSkills} skills`;
      void vscode.window.showInformationMessage(message);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.scoreSelection', async () => {
      await scoreSelection();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.recommendSkills', async () => {
      await recommendSkillsForFile();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.toggleSkill', async () => {
      const disabled = getDisabledSkills();
      const quickPick = vscode.window.createQuickPick();
      quickPick.placeholder = 'Select a skill to toggle (enabled/disabled)';

      const workspaceRoot = getWorkspaceRoot() || process.cwd();
      const sources = detectSkillSources(workspaceRoot);
      const allSkills: Array<{ id: string; name: string; disabled: boolean }> = [];

      for (const source of sources) {
        if (!source.exists) continue;
        const records = require('./modules/skills-manager').readSourceRecords ? (require('./modules/skills-manager') as any).readSourceRecords(source) : [];
        for (const record of records) {
          const skillId = `${source.id}:${record.name}`;
          allSkills.push({
            id: skillId,
            name: record.name,
            disabled: disabled.includes(skillId),
          });
        }
      }

      quickPick.items = allSkills.map((s) => ({
        label: `${s.disabled ? '$(circle-slash)' : '$(check)'} ${s.name}`,
        description: s.disabled ? 'disabled' : 'enabled',
        detail: s.id,
        skill: s,
      }));

      quickPick.onDidAccept(async () => {
        const selected = quickPick.selectedItems[0] as any;
        if (selected?.skill) {
          const wasDisabled = await toggleSkillDisabled(selected.skill.id);
          void vscode.window.showInformationMessage(`${selected.skill.name} ${wasDisabled ? 'disabled' : 'enabled'}`);
          quickPick.hide();
        }
      });

      quickPick.show();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.skillHistory', async () => {
      await showSkillHistory();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.clearSkillHistory', async () => {
      await clearSkillHistory();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.editSkill', async () => {
      const workspaceRoot = getWorkspaceRoot() || process.cwd();
      const sources = detectSkillSources(workspaceRoot);
      const allSkills: Array<{ id: string; name: string }> = [];

      for (const source of sources) {
        if (!source.exists) continue;
        const records = (require('./modules/skills-manager') as any).readSourceRecords ? (require('./modules/skills-manager') as any).readSourceRecords(source) : [];
        for (const record of records) {
          allSkills.push({ id: `${source.id}:${record.name}`, name: record.name });
        }
      }

      const selected = await vscode.window.showQuickPick(
        allSkills.map((s) => ({ label: s.name, description: s.id, skill: s })),
        { placeHolder: 'Select a skill to edit' }
      );

      if (selected) {
        await editSkill(selected.skill.id);
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.validateSkill', async () => {
      const workspaceRoot = getWorkspaceRoot() || process.cwd();
      const sources = detectSkillSources(workspaceRoot);
      const allSkills: Array<{ id: string; name: string }> = [];

      for (const source of sources) {
        if (!source.exists) continue;
        const records = (require('./modules/skills-manager') as any).readSourceRecords ? (require('./modules/skills-manager') as any).readSourceRecords(source) : [];
        for (const record of records) {
          allSkills.push({ id: `${source.id}:${record.name}`, name: record.name });
        }
      }

      const selected = await vscode.window.showQuickPick(
        allSkills.map((s) => ({ label: s.name, description: s.id, skill: s })),
        { placeHolder: 'Select a skill to validate' }
      );

      if (selected) {
        await validateSkill(selected.skill.id);
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.exportSkills', async () => {
      await exportSkills();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.importSkills', async () => {
      await importSkills();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.skillEffectiveness', async () => {
      await showSkillEffectiveness();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.clearSkillEffectiveness', async () => {
      await clearSkillEffectiveness();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.fixHistory', async () => {
      await showFixHistory();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.clearFixHistory', async () => {
      await clearFixHistory();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.cancelFix', async () => {
      if (fixCancellationTokenSource) {
        fixCancellationTokenSource.cancel();
        void vscode.window.showInformationMessage('Cancelling fix generation...');
      } else {
        void vscode.window.showInformationMessage('No fix in progress.');
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.fixQualityMetrics', async () => {
      await showFixQualityMetrics();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.inlineFixPreview', async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        void vscode.window.showErrorMessage('No active editor.');
        return;
      }

      if (!lastDiff?.text) {
        void vscode.window.showInformationMessage('No diff available. Run a fix first.');
        return;
      }

      const files = parsePatchBlocks(lastDiff.text, getFileStats);
      showInlineFixPreviewForDiff(editor, files);
      void vscode.window.showInformationMessage('Inline fix preview shown. Click "Accept" or "Reject" in the editor.');
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.clearInlineFixPreview', async () => {
      const editor = vscode.window.activeTextEditor;
      if (editor) {
        clearInlineFixPreview(editor);
      } else {
        void vscode.window.showInformationMessage('No active editor; nothing to clear.');
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.showFixTemplates', async () => {
      await (await import('./fix-templates')).showFixTemplates();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.createFixTemplate', async () => {
      await (await import('./fix-templates')).createFixTemplate();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.clearFixTemplates', async () => {
      await (await import('./fix-templates')).clearFixTemplates();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.runProviderComparison', async () => {
      await (await import('./provider-comparison')).runProviderComparison();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.showProviderComparisons', async () => {
      await (await import('./provider-comparison')).showProviderComparisons();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.clearProviderComparisons', async () => {
      await (await import('./provider-comparison')).clearProviderComparisons();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.showErrorClusters', async () => {
      await (await import('./error-clustering')).showErrorClusters();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.clearErrorClusters', async () => {
      await (await import('./error-clustering')).clearErrorClusters();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.exportFix', async () => {
      await (await import('./fix-sharing')).exportFix();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.importFix', async () => {
      await (await import('./fix-sharing')).importFix();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.exportFixHistory', async () => {
      await (await import('./fix-sharing')).exportFixHistory();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.importFixHistory', async () => {
      await (await import('./fix-sharing')).importFixHistory();
    })
  );

    context.subscriptions.push(
      vscode.workspace.onDidChangeConfiguration((event) => {
        if (!event.affectsConfiguration('errpilot')) return;
        settingsProvider?.postSettings();
        providersProvider?.postProviders();
        if (
          event.affectsConfiguration('errpilot.signatureCacheMax') ||
          event.affectsConfiguration('errpilot.signatureHistoryMax')
        ) {
          pruneSignatureCache();
          pruneSignatureHistory();
          postToOpenViews({ type: 'signatures', items: enrichSignatureCache(recentRunDetails) });
          schedulePersistSignatureState();
        }
        if (event.affectsConfiguration('errpilot.signatureCachePersist')) {
          const { persist } = getSignatureCacheConfig();
          if (!persist && extensionContext) {
            void extensionContext.globalState.update(SIGNATURE_STATE_KEY, undefined);
          }
          if (persist) {
  loadSignatureState();
  loadRollbackHistory();
            postToOpenViews({ type: 'signatures', items: enrichSignatureCache(recentRunDetails) });
          }
        }
        if (
          event.affectsConfiguration('errpilot.provider') ||
          event.affectsConfiguration('errpilot.model') ||
          event.affectsConfiguration('errpilot.apiKey') ||
          event.affectsConfiguration('errpilot.baseUrl') ||
          event.affectsConfiguration('errpilot.providerFallbacks') ||
          event.affectsConfiguration('errpilot.providerAutoFallback')
        ) {
          void refreshProviderUiState(true);
        }
      })
    );
  } catch (error: any) {
    const message = error?.message || String(error);
    outputChannel.appendLine(`[ErrPilot] UI provider initialization error: ${message}`);
    void vscode.window.showErrorMessage(`ErrPilot view initialization failed: ${message}`);
  }

  void refreshProviderUiState(true);
  if (providerUiProbeTimer) clearInterval(providerUiProbeTimer);
  providerUiProbeTimer = setInterval(() => {
    void refreshProviderUiState();
  }, 120000);
  context.subscriptions.push({
    dispose: () => {
      if (providerUiProbeTimer) {
        clearInterval(providerUiProbeTimer);
        providerUiProbeTimer = null;
      }
    },
  });

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.openProviders', async () => {
      await vscode.commands.executeCommand('workbench.view.extension.errpilot');
      try { await vscode.commands.executeCommand('errpilot.providers.focus'); } catch { /* fallback */ }
      providersProvider?.postProviders();
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.openDiagnostics', async () => {
      await vscode.commands.executeCommand('workbench.view.extension.errpilot');
      try { await vscode.commands.executeCommand('errpilot.diagnostics.focus'); } catch { /* fallback */ }
      diagnosticsProvider?.postDiagnostics();
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.metricsSnapshot', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runMetricsSnapshot();
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.metricsClear', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runMetricsSnapshot({ clear: true });
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.cacheSnapshot', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runCacheSnapshot();
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.cacheClear', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runCacheSnapshot({ clear: true });
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.contextSnapshot', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runContextSnapshot();
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.contextClear', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runContextSnapshot({ clear: true });
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.summarySnapshot', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runSummarySnapshot();
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.summaryClear', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runSummarySnapshot({ clear: true });
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.batchSnapshot', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runBatchSnapshot();
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.batchClear', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runBatchSnapshot({ clear: true });
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.incidentSnapshot', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runIncidentSnapshot();
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.incidentClear', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runIncidentSnapshot({ clear: true });
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.confidenceSnapshot', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runConfidenceSnapshot();
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.confidenceClear', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runConfidenceSnapshot({ clear: true });
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.triageSnapshot', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runTriageSnapshot();
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.triageClear', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runTriageSnapshot({ clear: true });
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.telemetrySnapshot', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runTelemetrySnapshot();
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.telemetryClear', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runTelemetrySnapshot({ clear: true });
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.redactSnapshot', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runRedactSnapshot();
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.redactClear', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runRedactSnapshot({ clear: true });
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.pluginsSnapshot', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runPluginsSnapshot();
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.pluginsClear', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runPluginsSnapshot({ clear: true });
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.rollbackSnapshot', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runRollbackSnapshot();
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.rollbackClear', () => {
      void vscode.commands.executeCommand('workbench.view.extension.errpilot');
      runRollbackSnapshot({ clear: true });
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.openRuntime', async () => {
      await vscode.commands.executeCommand('workbench.view.extension.errpilot');
      try { await vscode.commands.executeCommand('errpilot.runtime.focus'); } catch { /* fallback */ }
      postPilotSnapshot();
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.openPrompts', async () => {
      await vscode.commands.executeCommand('workbench.view.extension.errpilot');
      try { await vscode.commands.executeCommand('errpilot.prompts.focus'); } catch { /* fallback */ }
      promptsProvider?.postPrompts();
    })
  );
  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.summarizeTerminal', async () => {
      await summarizeTerminal();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.batchSummary', async () => {
      await runBatchSummary();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.fixProject', async () => {
      await runFixProject();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.fixPwd', async () => {
      await runFixPwd();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.selfHeal', async () => {
      await runSelfHealFromEditor();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.fromIncidentUrl', async () => {
      await runFromIncidentUrl();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.runEvalBench', async () => {
      await runEvalBenchFromWorkspace();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.evalReport', async () => {
      await runEvalReportFromWorkspace();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.pilotStart', async () => {
      await runPilotStartFromLog();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.pilotTail', async () => {
      await runPilotTailFromWorkspace();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.pilotTailLive', async () => {
      const pick = await vscode.window.showOpenDialog({
        canSelectMany: false,
        openLabel: 'Watch runtime log for live grouped feed',
        filters: { 'Log files': ['log', 'txt'], 'All files': ['*'] },
      });
      if (!pick || pick.length === 0) return;
      await startPilotTailLive(pick[0].fsPath);
      void vscode.window.showInformationMessage(`Pilot live feed started for ${path.basename(pick[0].fsPath)}`);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.pilotExplainLastError', async () => {
      await runPilotExplainLastError();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.pilotCiCheck', async () => {
      await runPilotCiCheckFromLogs();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.attachProcess', async () => {
      await runPilotAttachProcessFromWorkspace();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.attachProcessAutopatch', async () => {
      await runPilotAttachProcessFromWorkspace({ autoPatch: true });
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.stopAttachProcess', async () => {
      stopPilotAttachProcess();
      setStatus('Attach stopped');
      void vscode.window.showInformationMessage('Attach process stopped.');
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.timeline', async () => {
      await runRuntimeTimelineFromWorkspace();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.runtimeIntel', async () => {
      await runRuntimeIntelFromWorkspace();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.patchPreview', async () => {
      await runPatchPreviewFromIncident();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.previewAllDiffs', async () => {
      if (!lastDiff || !lastDiff.text) {
        void vscode.window.showInformationMessage('No diff available. Run a fix first.');
        return;
      }
      await showMultiDiffPreview(lastDiff.text, lastDiff.baseDir);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.diffIntel', async () => {
      await runDiffIntelSnapshotFromEditor();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.memorySuggest', async () => {
      await runMemorySuggestFromWorkspace();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.shareIncident', async () => {
      await runShareIncidentReportFromWorkspace();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.liveFix', async () => {
      const pick = await vscode.window.showOpenDialog({
        canSelectMany: false,
        openLabel: 'Watch log file',
        filters: { 'Log files': ['log', 'txt'], 'All files': ['*'] },
      });
      if (!pick || pick.length === 0) return;
      const autoApply = await vscode.window.showQuickPick(
        ['No (Recommended)', 'Yes (tiny fixes only)'],
        { placeHolder: 'Auto-apply tiny fixes when safe?' }
      );
      const autoApplySafe = autoApply === 'Yes (tiny fixes only)';
      await startLiveFix(pick[0].fsPath, autoApplySafe, 6);
      void vscode.window.showInformationMessage(`Live Fix started for ${path.basename(pick[0].fsPath)}`);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.stopLiveFix', async () => {
      stopLiveFix();
      setStatus('Live Fix stopped');
      void vscode.window.showInformationMessage('Live Fix stopped.');
    })
  );

  const codelensProvider: vscode.CodeLensProvider = {
    provideCodeLenses(document) {
      const lenses: vscode.CodeLens[] = [];
      const diags = syntaxDiagnostics.get(document.uri) || [];
      for (const diag of diags) {
        const range = diag.range;
        lenses.push(new vscode.CodeLens(range, {
          title: 'ErrPilot: Fix',
          command: 'errpilot.fixWithErrpilot',
          arguments: [range],
        }));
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
        const diags = syntaxDiagnostics.get(document.uri) || [];
        const atPosition = diags.find((d) => d.range.contains(position));
        if (!atPosition) return null;
        const range = atPosition.range;
        const args = encodeURIComponent(JSON.stringify([range]));
        const md = new vscode.MarkdownString(
          `**${atPosition.message}**  \n` +
          `[Fix with ErrPilot](command:errpilot.fixWithErrpilot?${args})`
        );
        md.isTrusted = true;
        return new vscode.Hover(md, range);
      },
    })
  );

  const codeActionProvider: vscode.CodeActionProvider = {
    provideCodeActions(document, _range, context) {
      const actions: vscode.CodeAction[] = [];
      const diags = syntaxDiagnostics.get(document.uri) || [];
      for (const diag of context.diagnostics) {
        const isOurs = diags.some((d) => d.range.isEqual(diag.range) && d.message === diag.message);
        if (!isOurs) continue;
        const action = new vscode.CodeAction('Fix with ErrPilot', vscode.CodeActionKind.QuickFix);
        action.command = {
          title: 'Fix with ErrPilot',
          command: 'errpilot.fixWithErrpilot',
          arguments: [diag.range],
        };
        action.diagnostics = [diag];
        actions.push(action);
      }
      return actions;
    },
  };
  context.subscriptions.push(
    vscode.languages.registerCodeActionsProvider({ scheme: 'file' }, codeActionProvider, {
      providedCodeActionKinds: [vscode.CodeActionKind.QuickFix],
    })
  );

  registerQuickFixProvider(context);

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.cancelOperation', () => {
      if (activeOperationToken) {
        activeOperationToken.cancel();
        activeOperationToken.dispose();
        activeOperationToken = null;
        outputChannel?.appendLine('[ErrPilot] Operation cancelled by user.');
        vscode.window.setStatusBarMessage('Operation cancelled', 3000);
      } else {
        vscode.window.setStatusBarMessage('No operation in progress', 3000);
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.rollbackPatch', async () => {
      await showRollbackHistory();
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.rollbackLast', async () => {
      if (rollbackHistory.length === 0) {
        void vscode.window.showInformationMessage('No patches to rollback.');
        return;
      }
      const lastEntry = rollbackHistory[0];
      await rollbackPatch(lastEntry.id);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.clearRollbackHistory', () => {
      rollbackHistory = [];
      saveRollbackHistory();
      void vscode.window.showInformationMessage('Rollback history cleared.');
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.exportIncidents', async () => {
      const workspaceRoot = getRunCwd() || getWorkspaceRoot() || process.cwd();
      const events = getRuntimeEvents({ workspaceRoot });
      const reports: IncidentReport[] = events.map((event: any, idx: number) => ({
        id: `INC-${String(idx + 1).padStart(4, '0')}`,
        timestamp: event.ts || new Date().toISOString(),
        severity: event.severity || 'warning',
        message: event.message || 'Unknown error',
        rootCause: event.rootCause,
        suggestion: event.suggestion,
        fingerprint: event.fingerprint,
        source: event.source,
        location: event.location,
        status: 'open',
      }));
      await exportIncidentReports(reports);
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.changeLocale', async () => {
      const locales = getAvailableLocales();
      const current = getLocale();
      const items = locales.map((locale) => ({
        label: locale.code === current ? `$(check) ${locale.label}` : locale.label,
        description: locale.code,
        code: locale.code,
      }));
      const selected = await vscode.window.showQuickPick(items, {
        placeHolder: 'Select display language',
      });
      if (selected) {
        setLocale(selected.code);
        void vscode.window.showInformationMessage(`Language changed to ${selected.label}. Restart VS Code to apply.`);
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.analyzeSelection', async (range?: vscode.Range) => {
      if (activeOperationToken) {
        void vscode.window.showWarningMessage('An operation is already running. Cancel it first or wait.');
        return;
      }
      const panel = ErrPilotPanel.createOrShow(context, buildWebviewDeps());
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        void vscode.window.showErrorMessage('No active editor.');
        return;
      }
      const selection = range ?? editor.selection;
      const text = selection && !selection.isEmpty ? editor.document.getText(selection) : editor.document.lineAt(selection.start.line).text;
      const filePath = editor.document.uri.fsPath;
      activeOperationToken = new vscode.CancellationTokenSource();
      const token = activeOperationToken.token;
      const timeoutMs = DEFAULT_ANALYSIS_TIMEOUT_MS;
      setStatusAll(panel, 'Analyzing selection...');
      const start = Date.now();
      const steps: Array<{ label: string; ms: number }> = [];
      steps.push({ label: 'Collect input', ms: 0 });
      postAll(panel, { type: 'steps', text: formatSteps(steps) });
      try {
        const result = await Promise.race([
          runErrpilot(text, getRunCwd(filePath)),
          new Promise<never>((_, reject) => {
            const timer = setTimeout(() => reject(new Error(`Analysis timed out after ${timeoutMs / 1000}s. Use a smaller selection or try again.`)), timeoutMs);
            token.onCancellationRequested(() => {
              clearTimeout(timer);
              reject(new Error('Analysis cancelled by user.'));
            });
          }),
        ]);
        if (result.signature) recordSignature(result.signature, 'Analyze Selection', { language: result.meta?.language, filePath: result.location?.file || filePath, line: result.location?.line, sample: text });
        const diff = extractDiff(result.raw);
        const baseDir = getRunCwd(filePath);
        lastDiff = diff ? { text: diff, baseDir } : null;
        steps.push({ label: 'Run provider', ms: Date.now() - start });
        steps.push({ label: 'Render output', ms: Date.now() - start });
        postAll(panel, { type: 'steps', text: formatSteps(steps) });
        postAll(panel, {
          ...withFixSafety({ type: 'result', text: result.raw, diff: diff || 'No diff found.', diffFiles: parsePatchBlocks(diff || '', getFileStats) }, result.raw),
          ...buildInsightsPayload(result.meta),
        });
        setStatusAll(panel, 'Done');
        recordRun(panel, 'Analyze Selection', 'Done');
      } catch (err: any) {
        const isCancel = err?.message?.includes('cancelled');
        if (!isCancel) {
          setStatusAll(panel, 'Failed');
          void vscode.window.showErrorMessage(err?.message || 'ErrPilot failed.');
        } else {
          setStatusAll(panel, 'Cancelled');
        }
        recordRun(panel, 'Analyze Selection', isCancel ? 'Cancelled' : 'Failed');
      } finally {
        activeOperationToken?.dispose();
        activeOperationToken = null;
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.analyzeFile', async () => {
      const panel = ErrPilotPanel.createOrShow(context, buildWebviewDeps());
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        void vscode.window.showErrorMessage('No active editor.');
        return;
      }
      const text = editor.document.getText();
      const filePath = editor.document.uri.fsPath;
      setStatusAll(panel, 'Analyzing file...');
      const start = Date.now();
      const steps: Array<{ label: string; ms: number }> = [];
      steps.push({ label: 'Collect input', ms: 0 });
      postAll(panel, { type: 'steps', text: formatSteps(steps) });
      try {
        const result = await runErrpilot(text, getRunCwd(filePath));
        if (result.signature) recordSignature(result.signature, 'Analyze File', { language: result.meta?.language, filePath: result.location?.file || filePath, line: result.location?.line, sample: text });
        const diff = extractDiff(result.raw);
        const baseDir = getRunCwd(filePath);
        lastDiff = diff ? { text: diff, baseDir } : null;
        steps.push({ label: 'Run provider', ms: Date.now() - start });
        steps.push({ label: 'Render output', ms: Date.now() - start });
        postAll(panel, { type: 'steps', text: formatSteps(steps) });
        postAll(panel, {
          ...withFixSafety({ type: 'result', text: result.raw, diff: diff || 'No diff found.', diffFiles: parsePatchBlocks(diff || '', getFileStats) }, result.raw),
          ...buildInsightsPayload(result.meta),
        });
        setStatusAll(panel, 'Done');
        recordRun(panel, 'Analyze File', 'Done');
      } catch (err: any) {
        setStatusAll(panel, 'Failed');
        void vscode.window.showErrorMessage(err?.message || 'ErrPilot failed.');
        recordRun(panel, 'Analyze File', 'Failed');
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.securityAudit', async () => {
      const panel = ErrPilotPanel.createOrShow(context, buildWebviewDeps());
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        void vscode.window.showErrorMessage('No active editor.');
        return;
      }
      const text = editor.document.getText();
      const filePath = editor.document.uri.fsPath;
      setStatusAll(panel, 'Running security audit...');
      const start = Date.now();
      const steps: Array<{ label: string; ms: number }> = [];
      steps.push({ label: 'Collect input', ms: 0 });
      postAll(panel, { type: 'steps', text: formatSteps(steps) });
      try {
        const options = buildEngineOptions();
        const result = await withAnalysisLock(() => analyzeErrorDetailed(text, { ...options, noSpinner: true, highlight: false, security: true, extraContext: `File: ${filePath}\nPerform a defensive security audit. Identify vulnerabilities, map to CWE categories, and suggest secure remediation.` }));
        steps.push({ label: 'Run provider', ms: Date.now() - start });
        steps.push({ label: 'Render output', ms: Date.now() - start });
        postAll(panel, { type: 'steps', text: formatSteps(steps) });
        postAll(panel, {
          type: 'result',
          text: result.raw,
          diff: 'No diff found.',
          diffFiles: [],
          ...buildInsightsPayload(result.meta),
        });
        setStatusAll(panel, 'Done');
        recordRun(panel, 'Security Audit', 'Done');
      } catch (err: any) {
        setStatusAll(panel, 'Failed');
        void vscode.window.showErrorMessage(err?.message || 'ErrPilot security audit failed.');
        recordRun(panel, 'Security Audit', 'Failed');
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.analyzeLog', async () => {
      const panel = ErrPilotPanel.createOrShow(context, buildWebviewDeps());
      const picked = await vscode.window.showOpenDialog({
        canSelectMany: false,
        openLabel: 'Analyze Log',
        filters: { Logs: ['log', 'txt'], All: ['*'] },
      });
      if (!picked || picked.length === 0) {
        return;
      }
      const uri = picked[0];
      let text: string;
      try {
        text = fs.readFileSync(uri.fsPath, 'utf8');
      } catch (err: any) {
        void vscode.window.showErrorMessage(`Cannot read ${uri.fsPath}: ${err?.message || 'unknown error'}`);
        return;
      }
      setStatusAll(panel, `Analyzing ${path.basename(uri.fsPath)}...`);
      const start = Date.now();
      const steps: Array<{ label: string; ms: number }> = [];
      steps.push({ label: 'Collect input', ms: 0 });
      postAll(panel, { type: 'steps', text: formatSteps(steps) });
      try {
        const result = await runErrpilot(text, getRunCwd(uri.fsPath));
        if (result.signature) recordSignature(result.signature, 'Analyze Log', { language: result.meta?.language, filePath: result.location?.file || uri.fsPath, line: result.location?.line, sample: text });
        const diff = extractDiff(result.raw);
        const baseDir = getRunCwd(uri.fsPath);
        lastDiff = diff ? { text: diff, baseDir } : null;
        steps.push({ label: 'Run provider', ms: Date.now() - start });
        steps.push({ label: 'Render output', ms: Date.now() - start });
        postAll(panel, { type: 'steps', text: formatSteps(steps) });
        postAll(panel, {
          ...withFixSafety({ type: 'result', text: result.raw, diff: diff || 'No diff found.', diffFiles: parsePatchBlocks(diff || '', getFileStats) }, result.raw),
          ...buildInsightsPayload(result.meta),
        });
        setStatusAll(panel, 'Done');
        recordRun(panel, `Analyze Log (${path.basename(uri.fsPath)})`, 'Done');
      } catch (err: any) {
        setStatusAll(panel, 'Failed');
        void vscode.window.showErrorMessage(err?.message || 'ErrPilot failed.');
        recordRun(panel, `Analyze Log (${path.basename(uri.fsPath)})`, 'Failed');
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.providersDoctor', async () => {
      const panel = ErrPilotPanel.createOrShow(context, buildWebviewDeps());
      setStatusAll(panel, 'Running providers doctor...');
      const start = Date.now();
      const steps: Array<{ label: string; ms: number }> = [];
      steps.push({ label: 'Collect input', ms: 0 });
      postAll(panel, { type: 'steps', text: formatSteps(steps) });
      try {
        const stdout = await runProviderDoctor();
        steps.push({ label: 'Run provider', ms: Date.now() - start });
        steps.push({ label: 'Render output', ms: Date.now() - start });
        postAll(panel, { type: 'steps', text: formatSteps(steps) });
        postAll(panel, { type: 'result', text: stdout.trim(), diff: 'No diff found.', diffFiles: [], ...buildInsightsPayload({}) });
        setStatusAll(panel, 'Done');
        recordRun(panel, 'Providers Doctor', 'Done');
      } catch (err: any) {
        setStatusAll(panel, 'Failed');
        void vscode.window.showErrorMessage(err?.message || 'ErrPilot failed.');
        recordRun(panel, 'Providers Doctor', 'Failed');
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.quickstart', async () => {
      const panel = ErrPilotPanel.createOrShow(context, buildWebviewDeps());
      setStatusAll(panel, 'Running quickstart...');
      const start = Date.now();
      const steps: Array<{ label: string; ms: number }> = [];
      steps.push({ label: 'Collect input', ms: 0 });
      postAll(panel, { type: 'steps', text: formatSteps(steps) });
      try {
        const stdout = await runQuickstartSample(getRunCwd());
        steps.push({ label: 'Run provider', ms: Date.now() - start });
        steps.push({ label: 'Render output', ms: Date.now() - start });
        postAll(panel, { type: 'steps', text: formatSteps(steps) });
        postAll(panel, { type: 'result', text: stdout.trim(), diff: 'No diff found.', diffFiles: [], ...buildInsightsPayload({}) });
        setStatusAll(panel, 'Done');
        recordRun(panel, 'Quickstart', 'Done');
      } catch (err: any) {
        setStatusAll(panel, 'Failed');
        void vscode.window.showErrorMessage(err?.message || 'ErrPilot failed.');
        recordRun(panel, 'Quickstart', 'Failed');
      }
    })
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('errpilot.fixWithErrpilot', async (range?: vscode.Range) => {
      const panel = ErrPilotPanel.createOrShow(context, buildWebviewDeps());
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        void vscode.window.showErrorMessage('No active editor.');
        return;
      }
      const selection = range ?? editor.selection;
      const text = selection && !selection.isEmpty ? editor.document.getText(selection) : editor.document.lineAt(selection.start.line).text;
      const filePath = editor.document.uri.fsPath;
      setStatusAll(panel, 'Generating fix...');
      const start = Date.now();
      const steps: Array<{ label: string; ms: number }> = [];
      steps.push({ label: 'Collect input', ms: 0 });
      postAll(panel, { type: 'steps', text: formatSteps(steps) });

      if (fixCancellationTokenSource) {
        fixCancellationTokenSource.cancel();
        fixCancellationTokenSource.dispose();
      }
      fixCancellationTokenSource = new vscode.CancellationTokenSource();
      const token = fixCancellationTokenSource.token;

      const cancelStatus = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 99);
      cancelStatus.text = '$(stop) Cancel Fix';
      cancelStatus.tooltip = 'Cancel fix generation';
      cancelStatus.command = 'errpilot.cancelFix';
      cancelStatus.show();

      try {
        const result = await runErrpilotFix(text, getRunCwd(filePath), token);
        if (result.signature) recordSignature(result.signature, 'Fix', { language: result.meta?.language, filePath: result.location?.file || filePath, line: result.location?.line, sample: text });
        const diff = extractDiff(result.raw);
        const baseDir = getRunCwd(filePath);
        lastDiff = diff ? { text: diff, baseDir } : null;
        steps.push({ label: 'Run provider', ms: Date.now() - start });
        steps.push({ label: 'Render output', ms: Date.now() - start });
        postAll(panel, { type: 'steps', text: formatSteps(steps) });
        postAll(panel, {
          ...withFixSafety({ type: 'result', text: result.formatted, diff: diff || 'No diff found.', diffFiles: parsePatchBlocks(diff || '', getFileStats) }, result.raw),
          ...buildInsightsPayload(result.meta),
        });
        setStatusAll(panel, 'Done');
        recordRun(panel, 'Fix with ErrPilot', 'Done');
        if (diff) {
          void showDiffPreview(diff, getRunCwd(filePath));
        }
      } catch (err: any) {
        if (err?.message?.includes('cancelled') || err?.message?.includes('Cancel')) {
          setStatusAll(panel, 'Cancelled');
          void vscode.window.showInformationMessage('Fix generation cancelled.');
          recordRun(panel, 'Fix with ErrPilot', 'Cancelled');
        } else {
          setStatusAll(panel, 'Failed');
          void vscode.window.showErrorMessage(err?.message || 'ErrPilot failed.');
          recordRun(panel, 'Fix with ErrPilot', 'Failed');
        }
      } finally {
        cancelStatus.dispose();
        fixCancellationTokenSource?.dispose();
        fixCancellationTokenSource = null;
      }
    })
  );

  setActivationTime();

  const isOnboardingComplete = context.globalState.get<boolean>('errpilot.onboardingComplete', false);
  if (!isOnboardingComplete) {
    const onboardingTimer = setTimeout(() => {
      void startOnboarding(context);
    }, 2000);
    context.subscriptions.push({ dispose: () => clearTimeout(onboardingTimer) });
  }

  const config = vscode.workspace.getConfiguration('errpilot');
  if (config.get<boolean>('autoCheckUpdates', true)) {
    const updateTimer = setTimeout(() => {
      void checkForUpdates(context);
    }, 5000);
    context.subscriptions.push({ dispose: () => clearTimeout(updateTimer) });
  }
  } catch (err: any) {
    const msg = err?.stack || err?.message || String(err);
    const oc = outputChannel || vscode.window.createOutputChannel('ErrPilot');
    oc.appendLine('[ErrPilot] Activation failed:');
    oc.appendLine(msg);
    oc.show(true);
    void vscode.window.showErrorMessage(`ErrPilot failed to activate: ${err?.message || err}. See Output channel for details.`);
    throw err;
  }
}

export function deactivate() {
  if (fixCancellationTokenSource) {
    fixCancellationTokenSource.cancel();
    fixCancellationTokenSource.dispose();
    fixCancellationTokenSource = null;
  }
  void persistSignatureState();
  stopPilotTailLive();
  stopPilotAttachProcess();
  stopLiveFix();
  disposeStatusBar();
  stopApplyStatusTicker();
  stopWorkStatusTicker();
  syntaxDiagnostics.dispose();
  policyDiagnostics.dispose();
  for (const timer of syntaxScanTimers.values()) {
    clearTimeout(timer);
  }
  syntaxScanTimers.clear();
  syntaxScanVersions.clear();
  if (globalScanDebounce) {
    clearTimeout(globalScanDebounce);
    globalScanDebounce = null;
  }
  if (liveFixWatcher) {
    liveFixWatcher.close();
    liveFixWatcher = null;
  }
  if (liveFixDebounce) {
    clearTimeout(liveFixDebounce);
    liveFixDebounce = null;
  }
  if (livePilotWatcher) {
    livePilotWatcher.close();
    livePilotWatcher = null;
  }
  if (livePilotDebounce) {
    clearTimeout(livePilotDebounce);
    livePilotDebounce = null;
  }
  if (terminalAutoTimer) {
    clearTimeout(terminalAutoTimer);
    terminalAutoTimer = null;
  }
  if (signaturePersistTimer) {
    clearTimeout(signaturePersistTimer);
    signaturePersistTimer = null;
  }
  if (providerUiProbeTimer) {
    clearInterval(providerUiProbeTimer);
    providerUiProbeTimer = null;
  }
  if (applyStatusTimer) {
    clearInterval(applyStatusTimer);
    applyStatusTimer = null;
  }
  if (workStatusTimer) {
    clearInterval(workStatusTimer);
    workStatusTimer = null;
  }
  terminalBuffers.clear();
  signatureDiffCache.clear();
  recentRuns.length = 0;
  recentRunDetails.length = 0;
  lastDiff = null;
  pendingApplyDiff = null;
  sidebarProvider = null;
  settingsProvider = null;
  providersProvider = null;
  diagnosticsProvider = null;
  runtimeProvider = null;
  promptsProvider = null;
  extensionContext = null;
  outputChannel = null;
}
