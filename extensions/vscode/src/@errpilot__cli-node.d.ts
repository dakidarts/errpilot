declare module '@errpilot/cli-node/engine' {
  export function analyzeErrorDetailed(input: string, options?: Record<string, unknown>): Promise<{ raw: string; meta?: Record<string, unknown> }>;
  export function analyzeFixDetailed(input: string, options?: Record<string, unknown>): Promise<{ raw: string; meta?: Record<string, unknown> }>;
}

declare module '@errpilot/cli-node/config' {
  export function resolveProviderConfig(options?: Record<string, unknown>): { provider: string; type?: string; apiKey?: string; host?: string };
  export function getConfig(key: string): unknown;
}

declare module '@errpilot/cli-node/metrics' {
  export function getProviderMetrics(): Record<string, unknown>;
  export function getObservabilityMetrics(): Record<string, unknown>;
  export function clearMetrics(): void;
}

declare module '@errpilot/cli-node/summary' {
  export function getSummaryObservability(): Record<string, unknown>;
  export function clearSummaryHistory(): void;
}

declare module '@errpilot/cli-node/confidence-calibration' {
  export function getConfidenceObservability(): Record<string, unknown>;
  export function clearConfidenceHistory(): void;
}

declare module '@errpilot/cli-node/triage' {
  export function getTriageObservability(): Record<string, unknown>;
  export function clearTriageHistory(): void;
}

declare module '@errpilot/cli-node/telemetry' {
  export function getTelemetryObservability(): Record<string, unknown>;
  export function clearTelemetryHistory(): void;
}

declare module '@errpilot/cli-node/providers' {
  export function queryProvider(config: Record<string, unknown>, messages: { system: string; user: string }): Promise<Record<string, unknown>>;
}

declare module '@errpilot/cli-node/providers/ollama' {
  export function isOllamaAvailable(host?: string): Promise<boolean>;
}

declare module '@errpilot/cli-node/providers/lmstudio' {
  export function isLmStudioAvailable(host?: string): Promise<boolean>;
  export function listLmStudioModels(): Promise<string[]>;
}

declare module '@errpilot/cli-node/providers/presets' {
  export function listProviderPresets(): Array<{ id: string; label: string }>;
}

declare module '@errpilot/cli-node/fix' {
  export function buildPwdContext(cwd?: string): Promise<Record<string, unknown>>;
}

declare module '@errpilot/cli-node/detector' {
  export function detectLanguage(error: string): { language: string; confidence: number };
}

declare module '@errpilot/cli-node/plugins' {
  export function getPluginObservability(): Record<string, unknown>;
  export function clearPluginHistory(): void;
}

declare module '@errpilot/cli-node/batch' {
  export function extractErrorBlocks(input: string, options?: Record<string, unknown>): string[];
  export function extractBatchFromInputs(inputs: string[], options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  export function getBatchObservability(): Record<string, unknown>;
  export function clearBatchHistory(): void;
}

declare module '@errpilot/cli-node/cache' {
  export function clearCache(): void;
  export function getCacheObservability(): Record<string, unknown>;
  export function clearCacheHistory(): void;
}

declare module '@errpilot/cli-node/context' {
  export function getContextObservability(): Record<string, unknown>;
  export function clearContextHistory(): void;
}

declare module '@errpilot/cli-node/redact' {
  export function getRedactObservability(): Record<string, unknown>;
  export function clearRedactHistory(): void;
}

declare module '@errpilot/cli-node/ci' {
  export function detectCiRuntime(): string;
  export function resolveCiAdapter(): string;
  export function buildCiRuntimeStatusLine(): string;
}

declare module '@errpilot/cli-node/policy' {
  export function runPolicyChecks(diff: string, options?: Record<string, unknown>): Record<string, unknown>;
}

declare module '@errpilot/cli-node/diff-intel' {
  export function buildDiffIntelligence(diff: string): Record<string, unknown>;
  export function formatDiffIntelligenceReport(data: Record<string, unknown>): string;
}

declare module 'diff' {
  export function applyPatch(text: string, patch: string, options?: Record<string, unknown>): string | false;
}

declare module '@errpilot/cli-node/incident' {
  export function loadIncidentInput(input: string): Record<string, unknown>;
  export function getIncidentObservability(): Record<string, unknown>;
  export function clearIncidentHistory(): void;
  export function buildFailingTestFirstPrompt(input: string): string;
  export function recordIncidentEvent(event: Record<string, unknown>): void;
}

declare module '@errpilot/cli-node/rollback' {
  export function captureRollbackSnapshot(files: string[]): Record<string, unknown>;
  export function restoreRollbackSnapshot(snapshot: Record<string, unknown>): void;
  export function getRollbackObservability(): Record<string, unknown>;
  export function clearRollbackHistory(): void;
  export function getTouchedDiffPaths(diff: string): string[];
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
  export function getLastRuntimeEvent(): Record<string, unknown> | null;
  export function getRuntimeClusterStats(): Record<string, unknown>;
  export function getKnownFingerprintSet(): Set<string>;
  export function buildRuntimeFingerprint(trace: string): string;
  export function buildSemanticClusterKey(rootCause: string): string;
  export function ingestRuntimeText(text: string, options?: Record<string, unknown>): void;
  export function ingestRuntimeEvents(events: unknown[], options?: Record<string, unknown>): void;
  export function analyzeRuntimeText(text: string): Record<string, unknown>;
  export function enrichRuntimeEventsEmbeddings(events: unknown[]): unknown[];
  export function getRuntimeEvents(): unknown[];
}

declare module '@errpilot/cli-node/eval-bench' {
  export function runEvalBench(options: Record<string, unknown>): Promise<Record<string, unknown>>;
  export function loadEvalReport(id: string): Record<string, unknown>;
  export function listEvalReports(): string[];
  export function parseVariantSpec(spec: string): Record<string, unknown>;
}

declare module '@errpilot/cli-node/team-memory' {
  export function searchSimilarFixes(query: string): Promise<Record<string, unknown>>;
  export function getTeamMemoryStats(): Record<string, unknown>;
  export function detectMemorySources(): string[];
}

declare module '@errpilot/cli-node/mcp' {
  export function probeMcpServer(config: Record<string, unknown>): Promise<Record<string, unknown>>;
  export function detectMcpSources(): string[];
}

declare module '@errpilot/cli-node/runtime-intel' {
  export function computeRuntimeSloSignal(events: unknown[]): Record<string, unknown>;
  export function computeIncidentImpactScore(incident: Record<string, unknown>): number;
  export function buildMemoryRecommendations(history: unknown[]): Record<string, unknown>;
  export function computeRuntimeIntelSnapshot(): Record<string, unknown>;
}

declare module '@errpilot/cli-node/formatter' {
  export function parseStructuredResponse(text: string): Record<string, unknown>;
}

declare module '@errpilot/cli-node/rollback' {
  export function captureRollbackSnapshot(files: string[]): Record<string, unknown>;
  export function restoreRollbackSnapshot(snapshot: Record<string, unknown>): void;
  export function getRollbackObservability(): Record<string, unknown>;
  export function clearRollbackHistory(): void;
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
  export function getLastRuntimeEvent(): Record<string, unknown> | null;
  export function getRuntimeClusterStats(): Record<string, unknown>;
  export function getKnownFingerprintSet(): Set<string>;
  export function buildRuntimeFingerprint(trace: string): string;
  export function buildSemanticClusterKey(rootCause: string): string;
}
