import { SETTINGS_KEYS, WEBVIEW_ALLOWED_SETTINGS, WEBVIEW_FORBIDDEN_SETTINGS, isWebviewSettingsUpdate } from '../modules/settings-allowlist';

describe('settings allowlist', () => {
  it('admits every non-forbidden declared setting with a primitive value', () => {
    for (const key of SETTINGS_KEYS) {
      if (WEBVIEW_FORBIDDEN_SETTINGS.has(key)) {
        expect(isWebviewSettingsUpdate(key, 'x')).toBe(false);
      } else {
        expect(isWebviewSettingsUpdate(key, 'x')).toBe(true);
      }
    }
  });

  it('rejects secrets and exfiltration knobs', () => {
    expect(isWebviewSettingsUpdate('apiKey', 'sk-123')).toBe(false);
    expect(isWebviewSettingsUpdate('telemetryEndpoint', 'https://evil.example')).toBe(false);
    expect(isWebviewSettingsUpdate('telemetrySampleRate', 0.5)).toBe(false);
    expect(isWebviewSettingsUpdate('updateCheckIntervalHours', 12)).toBe(false);
    expect(isWebviewSettingsUpdate('autoCheckUpdates', true)).toBe(false);
  });

  it('rejects undeclared keys', () => {
    expect(isWebviewSettingsUpdate('totallyMadeUpKey', 'x')).toBe(false);
    expect(isWebviewSettingsUpdate('apiKeyExtra', 'x')).toBe(false);
  });

  it('rejects non-primitive values even for allowed keys', () => {
    expect(isWebviewSettingsUpdate('provider', { nested: true })).toBe(false);
    expect(isWebviewSettingsUpdate('model', ['a', 'b'])).toBe(false);
    expect(isWebviewSettingsUpdate('cache', null)).toBe(false);
  });

  it('allows dotted sub-keys only when the root key is allowed', () => {
    expect(isWebviewSettingsUpdate('updateDotColors.error', '#ff0000')).toBe(true);
    expect(isWebviewSettingsUpdate('updateDotColors.warning', '#ffaa00')).toBe(true);
    expect(isWebviewSettingsUpdate('updateDotColors.info', '')).toBe(true);
    // Root key is forbidden -> dotted variant must be rejected too.
    expect(isWebviewSettingsUpdate('apiKey.foo', 'x')).toBe(false);
    // Root key is undeclared -> dotted variant rejected.
    expect(isWebviewSettingsUpdate('madeUpKey.sub', 'x')).toBe(false);
  });

  it('rejects non-string keys', () => {
    expect(isWebviewSettingsUpdate('' as string, 'x')).toBe(false);
  });

  it('matches the settings UI surface (no UI key silently dropped)', () => {
    const uiKeys = [
      'provider', 'model', 'apiKey', 'providerFallbacks', 'providerAutoFallback',
      'prompt', 'baseUrl', 'cache', 'cacheTtlHours', 'signatureCachePersist',
      'signatureCacheMax', 'signatureHistoryMax', 'redact', 'redactEmails',
      'security', 'debug', 'promptTopK', 'promptMaxChars', 'promptEnvironment',
      'promptCustomPaths', 'mcpEnabled', 'mcpServerConfigs', 'mcpTimeoutMs',
      'mcpMaxContextChars', 'mcpEnvironment', 'mcpMaxCalls', 'mcpCustomPaths',
      'triageEnabled', 'triageEnvironment', 'triageProfile', 'telemetry',
      'telemetryEnvironment', 'telemetryTimeoutMs', 'telemetrySampleRate',
      'telemetryMaxPayloadBytes', 'ragEnabled', 'ragTopK', 'ragMaxChars',
      'ragEnvironment', 'ragAutoBuild', 'ragCustomPaths', 'selfHealEnabled',
      'selfHealMaxAttempts', 'selfHealValidateCommand', 'autopatchPolicy',
      'autopatchMaxLines', 'autopatchMaxAttempts', 'autopatchMinConfidence',
      'confidenceCalibrate', 'skillsEnabled', 'skillsEnvironment',
      'skillsCustomPaths', 'policyEnabled', 'policyMaxLineLength',
      'streamDiffIntelligence', 'teamMemoryEnabled', 'memoryTopK',
      'memoryMaxChars', 'memoryEnvironment', 'memoryCustomPaths',
      'pilotAiGroupEnabled', 'pilotSemanticMergeThreshold',
      'pilotSemanticLexicalThreshold', 'pilotSemanticEmbeddingThreshold',
      'pilotProviderEmbeddings', 'pilotEmbeddingModel',
      'pilotEmbeddingCacheTtlHours', 'pilotEmbeddingCacheMax',
      'theme', 'compact', 'highlight', 'statusAnimationEnabled',
      'statusAnimationMs', 'updateDotFadeMs', 'updateDotPulseEnabled',
      'updateDotColors.error', 'updateDotColors.warning', 'updateDotColors.info',
      'fixSafetyHighThreshold', 'fixSafetyMediumThreshold',
      'terminalCapture', 'terminalCaptureMaxChars', 'terminalAutoSummary',
      'terminalAutoCooldownMs', 'terminalAutoNotify',
      'runtimeSloTarget', 'runtimeSloWindowHours',
      'patchPreviewVerifyCommand', 'patchPreviewVerifyTimeout',
    ];
    // apiKey and telemetry knobs are intentionally forbidden; everything else
    // the UI writes must pass the guard so no user edit is silently dropped.
    const intentionallyForbidden = new Set([
      'apiKey',
      'telemetryEndpoint',
      'telemetrySampleRate',
    ]);
    for (const key of uiKeys) {
      if (intentionallyForbidden.has(key)) {
        expect(isWebviewSettingsUpdate(key, 'x')).toBe(false);
      } else {
        expect(isWebviewSettingsUpdate(key, 'x')).toBe(true);
      }
    }
  });

  it('allowlist is a strict subset of declared keys', () => {
    for (const key of WEBVIEW_ALLOWED_SETTINGS) {
      expect(SETTINGS_KEYS).toContain(key);
    }
  });
});
