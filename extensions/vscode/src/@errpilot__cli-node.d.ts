declare module 'diff' {
  export function applyPatch(text: string, patch: string, options?: Record<string, unknown>): string | false;
}

declare module '@errpilot/cli-node/engine' {
  export function analyzeErrorDetailed(input: string, options?: Record<string, unknown>): Promise<{ formatted: string; raw: string; meta: Record<string, unknown> }>;
  export function analyzeFixDetailed(input: string, options?: Record<string, unknown>): Promise<{ formatted: string; raw: string; meta: Record<string, unknown> }>;
}

declare module '@errpilot/cli-node/config' {
  export interface ProviderConfig {
    provider: string;
    type: string;
    baseUrl?: string;
    apiKeyEnv?: string;
    apiKeyConfig?: string;
    modelConfig?: string;
    model?: string;
    apiKey?: string;
    host?: string;
    providerFallbacks: string[];
    providerAutoFallback: boolean;
    fallbacks: ProviderConfig[];
  }
  export function resolveProviderConfig(options?: Record<string, unknown>): ProviderConfig;
  export function getConfig(key: string): unknown;
  export function setConfig(key: string, value: unknown): void;
  export function getAllConfig(): Record<string, unknown>;
  export function deleteConfig(key: string): void;
  export function getEffectiveModel(provider: string): string;
}

declare module '@errpilot/cli-node/metrics' {
  export function getProviderMetrics(): Record<string, unknown>;
  export function getObservabilityMetrics(): Record<string, unknown>;
  export function clearMetrics(): void;
}

declare module '@errpilot/cli-node/summary' {
  export function getSummaryObservability(options?: { top?: number; recent?: number }): Record<string, unknown>;
  export function clearSummaryHistory(): void;
}

declare module '@errpilot/cli-node/confidence-calibration' {
  export function getConfidenceObservability(options?: { top?: number; recent?: number }): Record<string, unknown>;
  export function clearConfidenceHistory(): void;
}

declare module '@errpilot/cli-node/triage' {
  export function getTriageObservability(options?: { top?: number; recent?: number }): Record<string, unknown>;
  export function clearTriageHistory(): void;
}

declare module '@errpilot/cli-node/telemetry' {
  export function getTelemetryObservability(options?: { top?: number; recent?: number }): Record<string, unknown>;
  export function clearTelemetryHistory(): void;
}

declare module '@errpilot/cli-node/providers' {
  export function queryProvider(config: Record<string, unknown> | { provider: string; type?: string; apiKey?: string; host?: string; baseUrl?: string; model?: string }, messages: { system: string; user: string }): Promise<Record<string, unknown>>;
}

declare module '@errpilot/cli-node/providers/ollama' {
  export function isOllamaAvailable(host?: string): Promise<boolean>;
}

declare module '@errpilot/cli-node/providers/lmstudio' {
  export function isLmStudioAvailable(host?: string): Promise<boolean>;
  export function listLmStudioModels(host?: string): Promise<string[]>;
}

declare module '@errpilot/cli-node/providers/presets' {
  export interface ProviderPreset {
    id: string;
    label: string;
    type: string;
    baseUrl?: string;
    apiKeyEnv?: string;
    apiKeyConfig?: string;
    modelConfig?: string;
  }
  export function getProviderPreset(provider: string): ProviderPreset | null;
  export function listProviderPresets(): ProviderPreset[];
  export function getModelPreset(modelId: string): Record<string, unknown> | null;
}

declare module '@errpilot/cli-node/fix' {
  export function buildPwdContext(cwd?: string): Promise<Record<string, unknown>>;
}

declare module '@errpilot/cli-node/detector' {
  export function detectLanguage(error: string): { language: string; framework?: string; confidence: number };
}

declare module '@errpilot/cli-node/plugins' {
  export function getPluginObservability(options?: { top?: number; recent?: number }): Record<string, unknown>;
  export function clearPluginHistory(): void;
}

declare module '@errpilot/cli-node/batch' {
  export function extractErrorBlocks(input: string, options?: Record<string, unknown>): string[];
  export function extractBatchFromInputs(inputs: Array<{ source: string; text: string }>, options?: Record<string, unknown>): Promise<{ blocks: unknown[]; summary: string }>;
  export function getBatchObservability(options?: { top?: number; recent?: number }): Record<string, unknown>;
  export function clearBatchHistory(): void;
}

declare module '@errpilot/cli-node/cache' {
  export function clearCache(): void;
  export function getCacheObservability(options?: { top?: number; recent?: number }): Record<string, unknown>;
  export function clearCacheHistory(): void;
}

declare module '@errpilot/cli-node/context' {
  export function getContextObservability(): Record<string, unknown>;
  export function clearContextHistory(): void;
}

declare module '@errpilot/cli-node/redact' {
  export function getRedactObservability(options?: { top?: number; recent?: number }): Record<string, unknown>;
  export function clearRedactHistory(): void;
}

declare module '@errpilot/cli-node/ci' {
  export function detectCiRuntime(): string;
  export function resolveCiAdapter(options?: { enabled?: boolean; requestedProvider?: string; env?: Record<string, string | undefined> }): string;
  export function buildCiRuntimeStatusLine(runtime?: string): string;
}

declare module '@errpilot/cli-node/policy' {
  export function runPolicyChecks(diff: string, options?: Record<string, unknown>): Record<string, unknown>;
}

declare module '@errpilot/cli-node/diff-intel' {
  export function buildDiffIntelligence(diff: string): Record<string, unknown>;
  export function formatDiffIntelligenceReport(data: Record<string, unknown>, options?: { risk?: string; top?: number }): string;
}

declare module '@errpilot/cli-node/incident' {
  export function loadIncidentInput(input: string, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  export function getIncidentObservability(options?: { top?: number; recent?: number }): Record<string, unknown>;
  export function clearIncidentHistory(): void;
  export function buildFailingTestFirstPrompt(input: string): string;
  export function recordIncidentEvent(event: Record<string, unknown>): void;
}

declare module '@errpilot/cli-node/rollback' {
  export function restoreRollbackSnapshot(snapshot: Record<string, unknown>, options?: { unstage?: boolean; command?: string; mode?: string; source?: string; record?: boolean }): void;
  export function getRollbackObservability(options?: { top?: number; recent?: number }): Record<string, unknown>;
  export function clearRollbackHistory(): void;
  export function getTouchedDiffPaths(diff: string, options?: { command?: string; mode?: string; source?: string }): string[];
  export function captureRollbackSnapshot(diffOrPaths: string | string[], options?: { baseDir?: string; command?: string; mode?: string; source?: string }): Record<string, unknown>;
}

declare module '@errpilot/cli-node/pilot' {
  export function startPilotTail(options: Record<string, unknown>): Promise<void>;
  export function stopPilotTailLive(): void;
  export function startPilotAttachProcess(options: Record<string, unknown>): Promise<void>;
  export function stopPilotAttachProcess(): void;
  export function startLiveFix(options: Record<string, unknown>): Promise<void>;
  export function stopLiveFix(): void;
  export function setPilotState(state: Record<string, unknown>, options?: Record<string, unknown>): void;
  export function buildAttachCommandForPid(pid: string, timeout?: number): Promise<Record<string, unknown> | null>;
  export function getLastRuntimeEvent(options?: { workspaceRoot?: string }): Record<string, unknown> | null;
  export function getRuntimeEvents(options?: { workspaceRoot?: string; limit?: number; severity?: string }): unknown[];
  export function getRuntimeClusterStats(options?: { workspaceRoot?: string; limit?: number }): Record<string, unknown>;
  export function getKnownFingerprintSet(options?: { workspaceRoot?: string }): Set<string>;
  export function buildRuntimeFingerprint(trace: string): string;
  export function buildSemanticClusterKey(rootCause: string): string;
  export function ingestRuntimeText(text: string, options?: { source?: string; workspaceRoot?: string; maxBlocks?: number; maxEvents?: number }): void;
  export function ingestRuntimeEvents(events: unknown[], options?: { workspaceRoot?: string; maxEvents?: number }): void;
  export function analyzeRuntimeText(text: string, options?: { source?: string; maxBlocks?: number }): Record<string, unknown>;
  export function enrichRuntimeEventsEmbeddings(events: unknown[], options?: { workspaceRoot?: string }): Promise<unknown[]>;
}

declare module '@errpilot/cli-node/eval-bench' {
  export function runEvalBench(options: Record<string, unknown>): Promise<Record<string, unknown>>;
  export function loadEvalReport(id: string): Record<string, unknown>;
  export function listEvalReports(options?: { rootDir?: string; limit?: number }): Array<{ id: string; label?: string }>;
  export function parseVariantSpec(spec: string): Record<string, unknown>;
}

declare module '@errpilot/cli-node/team-memory' {
  export function searchSimilarFixes(query: string, options?: { rootDir?: string; topK?: number; environment?: string; mode?: string }): Promise<Record<string, unknown>>;
  export function getTeamMemoryStats(options?: { rootDir?: string; customPaths?: string[] }): Record<string, unknown>;
  export function detectMemorySources(options?: { rootDir?: string; customPaths?: string[] }): string[];
}

declare module '@errpilot/cli-node/mcp' {
  export function probeMcpServer(serverConfig: Record<string, unknown>, options?: { timeoutMs?: number }): Promise<Record<string, unknown>>;
  export function detectMcpSources(options?: { rootDir?: string; customPaths?: string[] }): string[];
}

declare module '@errpilot/cli-node/runtime-intel' {
  export function computeRuntimeSloSignal(events: unknown[], options?: { target?: number; windowHours?: number }): Record<string, unknown>;
  export function computeIncidentImpactScore(incident: Record<string, unknown>): number;
  export function buildMemoryRecommendations(options?: { query?: string; hits?: unknown[]; stats?: Record<string, unknown> }): Record<string, unknown>;
  export function computeRuntimeIntelSnapshot(options?: { events?: unknown[]; relatedEvents?: unknown[]; query?: string; hits?: unknown[]; stats?: Record<string, unknown> }): Record<string, unknown>;
}

declare module '@errpilot/cli-node/formatter' {
  export function parseStructuredResponse(text: string): Record<string, unknown>;
}
