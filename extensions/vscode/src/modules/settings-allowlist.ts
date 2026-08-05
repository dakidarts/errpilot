/**
 * Settings the webview is allowed to read/update, and the allowlist guard
 * used by the settings and runtime webview message handlers.
 *
 * Allowlist, not denylist: a compromised webview must never be able to
 * rewrite secrets (apiKey, telemetryEndpoint, ...) or undeclared keys.
 */

export const SETTINGS_KEYS = [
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
  'mcpEnabled',
  'mcpServerConfigs',
  'mcpTimeoutMs',
  'mcpMaxContextChars',
  'mcpMaxCalls',
  'mcpCustomPaths',
  'ragEnabled',
  'ragTopK',
  'ragMaxChars',
  'ragAutoBuild',
  'ragCustomPaths',
  'selfHealEnabled',
  'selfHealMaxAttempts',
  'selfHealValidateCommand',
  'confidenceCalibrate',
  'skillsEnabled',
  'skillsCustomPaths',
  'policyEnabled',
  'policyMaxLineLength',
  'streamDiffIntelligence',
  'teamMemoryEnabled',
  'memoryTopK',
  'memoryMaxChars',
  'memoryCustomPaths',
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
  'fixSafetyHighThreshold',
  'fixSafetyMediumThreshold',
  'mcpEnvironment',
  'ragEnvironment',
  'skillsEnvironment',
  'memoryEnvironment',
  'runtimeSloTarget',
  'runtimeSloWindowHours',
  'patchPreviewVerifyCommand',
  'patchPreviewVerifyTimeout',
];

// Secrets and exfiltration-sensitive knobs are intentionally excluded even
// if present in SETTINGS_KEYS.
export const WEBVIEW_FORBIDDEN_SETTINGS = new Set<string>([
  'apiKey',
  'telemetryEndpoint',
  'telemetrySampleRate',
  'updateCheckIntervalHours',
  'autoCheckUpdates',
]);

export const WEBVIEW_ALLOWED_SETTINGS = new Set<string>(
  SETTINGS_KEYS.filter((key) => !WEBVIEW_FORBIDDEN_SETTINGS.has(key)),
);

/**
 * Dotted sub-keys (e.g. updateDotColors.error) are permitted when their root
 * key is itself on the allowlist. Value types are restricted to primitives so
 * a compromised webview cannot inject objects/arrays through non-CSV keys.
 */
export function isWebviewSettingsUpdate(key: string, value: unknown): boolean {
  if (typeof key !== 'string') return false;
  if (WEBVIEW_ALLOWED_SETTINGS.has(key)) {
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
  }
  const dot = key.indexOf('.');
  if (dot > 0 && WEBVIEW_ALLOWED_SETTINGS.has(key.slice(0, dot))) {
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
  }
  return false;
}
