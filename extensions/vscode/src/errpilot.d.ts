/**
 * Ambient typings for errpilot.
 *
 * The CLI package is plain ESM JavaScript with no shipped types; these
 * declarations describe the surface the extension actually uses, with `any`
 * at the untyped JS boundary. Keep in sync with packages/cli-node/src/*.
 */

declare module 'diff' {
  export function applyPatch(text: string, patch: string, options?: any): string | false;
}

declare module 'errpilot/engine' {
  export function analyzeErrorDetailed(input: string, options?: any): Promise<any>;
  export function analyzeFixDetailed(input: string, options?: any): Promise<any>;
}

declare module 'errpilot/config' {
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
  export function resolveProviderConfig(options?: any): ProviderConfig;
  export function getConfig(key: string): any;
  export function setConfig(key: string, value: any): void;
  export function getAllConfig(): any;
  export function deleteConfig(key: string): void;
  export function getEffectiveModel(provider: string): string;
}

declare module 'errpilot/metrics' {
  export function getProviderMetrics(): any;
  export function getObservabilityMetrics(): any;
  export function clearMetrics(): void;
}

declare module 'errpilot/summary' {
  export function getSummaryObservability(options?: any): any;
  export function clearSummaryHistory(): void;
}

declare module 'errpilot/confidence-calibration' {
  export function getConfidenceObservability(options?: any): any;
  export function clearConfidenceHistory(): void;
}

declare module 'errpilot/triage' {
  export function getTriageObservability(options?: any): any;
  export function clearTriageHistory(): void;
}

declare module 'errpilot/telemetry' {
  export function getTelemetryObservability(options?: any): any;
  export function clearTelemetryHistory(): void;
}

declare module 'errpilot/providers' {
  export function queryProvider(config: any, messages: { system: string; user: string }): Promise<any>;
}

declare module 'errpilot/providers/ollama' {
  export function isOllamaAvailable(host?: string): Promise<boolean>;
}

declare module 'errpilot/providers/lmstudio' {
  export function isLmStudioAvailable(host?: string): Promise<boolean>;
  export function listLmStudioModels(host?: string): Promise<string[]>;
}

declare module 'errpilot/providers/presets' {
  export function getProviderPreset(provider: string): any;
  export function getModelDiscoveryMessage(provider: string, baseUrl?: string): string;
  export function listProviderPresets(): any[];
  export function getModelPreset(modelId: string): any;
}

declare module 'errpilot/fix' {
  export function buildPwdContext(options?: any): Promise<any>;
  export function buildFixContext(options?: any): Promise<any>;
}

declare module 'errpilot/detector' {
  export function detectLanguage(error: string): { language: string; framework?: string; confidence: number };
}

declare module 'errpilot/plugins' {
  export function getPluginObservability(options?: any): any;
  export function clearPluginHistory(): void;
}

declare module 'errpilot/batch' {
  export function extractErrorBlocks(input: string, options?: any): string[];
  export function extractBatchFromInputs(inputs: Array<{ source: string; text: string }>, options?: any): { blocks: any[]; summary: any };
  export function getBatchObservability(options?: any): any;
  export function clearBatchHistory(): void;
}

declare module 'errpilot/cache' {
  export function clearCache(context?: any): void;
  export function getCacheObservability(options?: any): any;
  export function clearCacheHistory(): void;
}

declare module 'errpilot/context' {
  export function getContextObservability(options?: any): any;
  export function clearContextHistory(): void;
}

declare module 'errpilot/redact' {
  export function redactText(text: string, options?: any): string;
  export function getRedactObservability(options?: any): any;
  export function clearRedactHistory(): void;
}

declare module 'errpilot/ci' {
  export function detectCiRuntime(options?: any): any;
  export function resolveCiAdapter(options?: any): { enabled: boolean; runtime: any; provider: string };
  export function buildCiRuntimeStatusLine(runtime?: string): string;
}

declare module 'errpilot/policy' {
  export function runPolicyChecks(diff: string, options?: any): any;
}

declare module 'errpilot/diff-intel' {
  export function buildDiffIntelligence(diff: string): any;
  export function formatDiffIntelligenceReport(data: any, options?: any): string;
}

declare module 'errpilot/incident' {
  export function loadIncidentInput(input: string, options?: any): Promise<any>;
  export function getIncidentObservability(options?: any): any;
  export function clearIncidentHistory(): void;
  export function buildFailingTestFirstPrompt(input: string): string;
  export function recordIncidentEvent(event: any): void;
}

declare module 'errpilot/rollback' {
  export function restoreRollbackSnapshot(snapshot: any, options?: any): any;
  export function getRollbackObservability(options?: any): any;
  export function clearRollbackHistory(): void;
  export function getTouchedDiffPaths(diff: string, options?: any): string[];
  export function captureRollbackSnapshot(diffOrPaths: string | string[], options?: any): any;
}

declare module 'errpilot/pilot' {
  export function startPilotTail(options: any): Promise<void>;
  export function stopPilotTailLive(): void;
  export function startPilotAttachProcess(options: any): Promise<void>;
  export function stopPilotAttachProcess(): void;
  export function startLiveFix(options: any): Promise<void>;
  export function stopLiveFix(): void;
  export function setPilotState(state: any, options?: any): void;
  export function buildAttachCommandForPid(pid: string, timeout?: number): Promise<any>;
  export function getLastRuntimeEvent(options?: any): any;
  export function getRuntimeEvents(options?: any): any[];
  export function getRuntimeClusterStats(options?: any): any[];
  export function getKnownFingerprintSet(options?: any): Set<string>;
  export function buildRuntimeFingerprint(trace: string): string;
  export function buildSemanticClusterKey(rootCause: string): string;
  export function ingestRuntimeText(text: string, options?: any): any;
  export function ingestRuntimeEvents(events: any[], options?: any): any;
  export function analyzeRuntimeText(text: string, options?: any): any[];
  export function enrichRuntimeEventsEmbeddings(events: any[], options?: any): Promise<any[]>;
}

declare module 'errpilot/eval-bench' {
  export function runEvalBench(options: any): Promise<any>;
  export function loadEvalReport(options?: any): any;
  export function listEvalReports(options?: any): any[];
  export function parseVariantSpec(spec: string): any;
}

declare module 'errpilot/team-memory' {
  export function searchSimilarFixes(query: string, options?: any): Promise<any>;
  export function getTeamMemoryStats(options?: any): any;
  export function detectMemorySources(options?: any): any[];
}

declare module 'errpilot/mcp' {
  export function probeMcpServer(serverConfig: any, options?: any): Promise<any>;
  export function detectMcpSources(options?: any): any[];
}

declare module 'errpilot/runtime-intel' {
  export function computeRuntimeSloSignal(events: any[], options?: any): any;
  export function computeIncidentImpactScore(options?: any): any;
  export function buildMemoryRecommendations(options?: any): any[];
  export function computeRuntimeIntelSnapshot(options?: any): any;
}

declare module 'errpilot/formatter' {
  export function parseStructuredResponse(text: string): any;
}

declare module 'errpilot/rag' {
  export function buildRagContext(query: string, options?: any): any;
  export function getRagStats(options?: any): any;
}
