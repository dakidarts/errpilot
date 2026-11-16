/**
 * ErrPilot Engine.
 * Main orchestrator that ties detection, plugins, prompts,
 * LLM providers, and formatting together.
 */

import ora from 'ora';
import { detectLanguage } from './detector.js';
import {
  buildPrompt,
  buildFixPrompt,
  buildSecurityPrompt,
  buildSecurityFixPrompt,
  PROMPT_VERSION,
  FIX_PROMPT_VERSION,
} from './prompt.js';
import { buildPromptRuntimeContext } from './prompts.js';
import { runPlugin } from './plugins/index.js';
import { queryProvider } from './providers/index.js';
import { recordProviderMetric, recordCommandMetric } from './metrics.js';
import {
  formatResponse,
  formatFixResponse,
  formatSecurityResponse,
  formatSecurityFixResponse,
  parseStructuredResponse,
} from './formatter.js';
import { resolveProviderConfig, getConfig } from './config.js';
import { buildCacheKey, getCachedResponse, setCachedResponse } from './cache.js';
import { redactText } from './redact.js';
import { estimateConfidence, buildSearchSuggestion } from './confidence.js';
import { calibrateConfidence } from './confidence-calibration.js';
import { sendTelemetry } from './telemetry.js';
import { validateAndNormalizeProviderResponse } from './provider-contract.js';
import { buildMcpContext } from './mcp.js';
import { buildRagContext } from './rag.js';
import { runMultiAgentTriage } from './triage.js';
import { buildSkillsContext } from './skills.js';
import { buildMemoryContext } from './team-memory.js';
import { collectSyntaxDiagnostics, buildSyntaxDiagnosticsContext } from './syntax-checkers.js';

function withCacheStats(stats, cached) {
  if (!cached) return stats;
  const next = { ...stats };
  const usage = next.usage || {};
  const promptTokens = Number.isFinite(usage.promptTokens) ? usage.promptTokens : null;
  const completionTokens = Number.isFinite(usage.completionTokens) ? usage.completionTokens : null;
  const totalTokens = Number.isFinite(usage.totalTokens)
    ? usage.totalTokens
    : (Number.isFinite(promptTokens) && Number.isFinite(completionTokens) ? promptTokens + completionTokens : null);
  const tokensSaved = Number.isFinite(totalTokens) ? totalTokens : null;
  next.cache = {
    ...(next.cache || {}),
    hit: true,
    ...(Number.isFinite(tokensSaved) ? { tokensSaved } : {}),
  };
  return next;
}

/**
 * Context gathered from files, RAG, MCP, memory, or skills is just as likely
 * to contain credentials as the error text. Apply the same redaction rules
 * before any of it reaches a provider.
 */
function redactContext(context, options, mode = 'analyze') {
  if (!context) return '';
  const redactEnabled = options.redact ?? getConfig('redact');
  if (redactEnabled === false) return context;
  const redactEmails = options.redactEmails ?? options.redact_emails ?? getConfig('redactEmails');
  return redactText(context, {
    redactEnabled: true,
    redactEmails: Boolean(redactEmails),
    record: false,
    command: mode,
    mode,
    source: options.redactSource || 'cli-node',
  }).redacted;
}

function getProviderExecutionMeta(payload) {
  const stats = payload && typeof payload === 'object' ? payload.stats : null;
  const execution = stats && typeof stats === 'object' ? stats.providerExecution : null;
  if (!execution || typeof execution !== 'object') return null;
  return execution;
}

function recordProviderAttempts(attempts, fallback = {}) {
  if (!Array.isArray(attempts) || attempts.length === 0) {
    if (fallback.provider) {
      recordProviderMetric({
        provider: fallback.provider,
        model: fallback.model,
        ok: Boolean(fallback.ok),
        latencyMs: Number.isFinite(fallback.latencyMs) ? fallback.latencyMs : 0,
      });
    }
    return;
  }
  for (const attempt of attempts) {
    recordProviderMetric({
      provider: attempt?.provider || fallback.provider,
      model: attempt?.model || fallback.model,
      ok: Boolean(attempt?.ok),
      latencyMs: Number.isFinite(attempt?.latencyMs) ? attempt.latencyMs : 0,
    });
  }
}

/**
 * Analyze an error message and return a human-friendly explanation.
 * @param {string} errorText - The raw error text
 * @param {object} [options] - CLI options (provider, model, etc.)
 * @returns {Promise<string>} Formatted explanation
 */
export async function analyzeError(errorText, options = {}) {
  const result = await analyzeErrorDetailed(errorText, options);
  return result.formatted;
}

/**
 * Analyze an error message and return structured details.
 * @param {string} errorText - The raw error text
 * @param {object} [options] - CLI options (provider, model, etc.)
 * @returns {Promise<{ formatted: string, raw: string, meta: object }>}
 */
export async function analyzeErrorDetailed(errorText, options = {}) {
  const startedAt = Date.now();
  const trimmed = errorText.trim();

  if (!trimmed) {
    throw new Error('No error message provided. Pipe an error or pass it as an argument.');
  }

  const useSpinner = options.noSpinner !== true;
  const spinner = useSpinner
    ? ora({
      text: 'Analyzing your error...',
      spinner: 'dots',
    }).start()
    : null;

  try {
    const redactEnabled = options.redact ?? getConfig('redact');
    const redactEmails = options.redactEmails ?? getConfig('redactEmails');
    const redaction = redactText(trimmed, {
      redactEnabled: Boolean(redactEnabled),
      redactEmails: Boolean(redactEmails),
      record: true,
      command: 'analyze',
      mode: 'analyze',
      source: options.redactSource || 'cli-node',
    });
    const {
      redacted,
      redactedCount,
      changed: redactionChanged = false,
      ruleHits: redactionRuleHits = {},
    } = redaction;

    // Step 1: Detect language/framework
    if (spinner) spinner.text = 'Detecting language...';
    const detection = detectLanguage(redacted);
    const syntaxDiagnostics = await collectSyntaxDiagnostics(redacted, {
      cwd: process.cwd(),
      languageHint: detection.language,
    });
    if (detection.language === 'unknown' && syntaxDiagnostics.language && syntaxDiagnostics.language !== 'unknown') {
      detection.language = syntaxDiagnostics.language;
      detection.confidence = Math.max(Number(detection.confidence || 0), 0.72);
    }
    const syntaxContext = buildSyntaxDiagnosticsContext(syntaxDiagnostics);

    if (options.languageHint) {
      if (typeof options.languageHint === 'string') {
        detection.language = options.languageHint;
      } else if (typeof options.languageHint === 'object') {
        if (options.languageHint.language) detection.language = options.languageHint.language;
        if (options.languageHint.framework) detection.framework = options.languageHint.framework;
        if (Number.isFinite(options.languageHint.confidence)) detection.confidence = options.languageHint.confidence;
      }
    }

    if (detection.language !== 'unknown') {
      if (spinner) {
        spinner.text = `Detected ${detection.language}${detection.framework ? ` (${detection.framework})` : ''}. Analyzing...`;
      }
    }

    // Step 2: Run language plugin for enhanced context
    const pluginContext = runPlugin(detection.language, redacted, {
      command: 'analyze',
      mode: 'analyze',
      source: options.pluginSource || 'cli-node',
      record: true,
    });
    const promptContext = buildPromptRuntimeContext(redacted, {
      rootDir: process.cwd(),
      extraText: options.extraContext || '',
      mode: 'analyze',
      promptName: options.promptName || options.prompt,
      topK: Number(options.promptTopK ?? getConfig('promptTopK') ?? 4),
      maxChars: Number(options.promptMaxChars ?? getConfig('promptMaxChars') ?? 2800),
      environment: options.promptEnv ?? getConfig('promptEnvironment'),
      customPaths: options.promptCustomPaths,
    });
    const skillsContext = buildSkillsContext({
      workspaceRoot: process.cwd(),
      enabled: typeof options.skills === 'boolean' ? options.skills : undefined,
      customPaths: options.skillsCustomPaths,
      mode: 'analyze',
      environment: options.skillsEnv,
      errorText: redacted,
    });
    const ragEnabled = options.rag ?? options.ragEnabled ?? getConfig('ragEnabled');
    const ragContext = ragEnabled
      ? buildRagContext(redacted, {
        rootDir: process.cwd(),
        topK: Number(options.ragTopK ?? getConfig('ragTopK') ?? 4),
        maxChars: Number(options.ragMaxChars ?? getConfig('ragMaxChars') ?? 3500),
        mode: 'analyze',
        environment: options.ragEnv ?? getConfig('ragEnvironment'),
        customPaths: options.ragCustomPaths,
        autoBuild: typeof options.ragAutoBuild === 'boolean' ? options.ragAutoBuild : undefined,
      })
      : { text: '', citations: [], sources: [], reason: 'disabled' };
    const memoryEnabled = options.memory ?? options.memoryEnabled ?? options.teamMemoryEnabled ?? getConfig('memoryEnabled') ?? (getConfig('teamMemoryEnabled') !== false);
    const memoryContext = buildMemoryContext(redacted, {
      rootDir: process.cwd(),
      enabled: typeof memoryEnabled === 'boolean' ? memoryEnabled : undefined,
      topK: Number(options.memoryTopK ?? getConfig('memoryTopK') ?? 5),
      maxChars: Number(options.memoryMaxChars ?? getConfig('memoryMaxChars') ?? 2400),
      mode: 'analyze',
      environment: options.memoryEnv ?? getConfig('memoryEnvironment'),
      customPaths: options.memoryCustomPaths,
    });
    const mcpContext = await buildMcpContext(redacted, {
      ...options,
      mode: 'analyze',
      rootDir: process.cwd(),
      mcpEnv: options.mcpEnv ?? getConfig('mcpEnvironment'),
      mcpTimeoutMs: Number(options.mcpTimeoutMs ?? getConfig('mcpTimeoutMs') ?? 3500),
      mcpMaxContextChars: Number(options.mcpMaxContextChars ?? getConfig('mcpMaxContextChars') ?? 5000),
      mcpMaxCalls: Number(options.mcpMaxCalls ?? getConfig('mcpMaxCalls') ?? 3),
      mcpCustomPaths: options.mcpCustomPaths,
    });
    const combinedContext = redactContext([
      pluginContext,
      promptContext.text,
      options.extraContext,
      syntaxContext,
      skillsContext.text,
      ragContext.text,
      memoryContext.text,
      mcpContext.text,
    ].filter(Boolean).join('\n\n'), options, 'analyze');

    // Step 3: Build the prompt
    const securityMode = options.security ?? getConfig('security');
    const prompt = securityMode
      ? buildSecurityPrompt(redacted, detection, pluginContext, combinedContext || null)
      : buildPrompt(redacted, detection, pluginContext, combinedContext || null);

    // Step 4: Resolve provider config
    const providerConfig = resolveProviderConfig(options);
    if (spinner) spinner.text = `Asking ${providerConfig.provider} (${providerConfig.model})...`;

    // Step 5: Cache lookup
    const cacheEnabled = options.cache ?? getConfig('cache');
    const ttlHours = Number(options.cacheTtl ?? options.cacheTtlHours ?? getConfig('cacheTtlHours') ?? 0);
    const ttlMs = Number.isFinite(ttlHours) && ttlHours > 0 ? ttlHours * 60 * 60 * 1000 : 0;

    const cacheKey = cacheEnabled
      ? buildCacheKey({
        provider: providerConfig.provider,
        model: providerConfig.model,
        system: prompt.system,
        user: prompt.user,
        promptVersion: PROMPT_VERSION,
      })
      : null;

    const triageEnabled = options.multiAgent ?? options.triage ?? getConfig('triageEnabled');
    const triageEnvironment = options.triageEnv ?? options.triageEnvironment ?? getConfig('triageEnvironment');
    const triageProfile = options.triageProfile ?? getConfig('triageProfile');
    let response = null;
    let cached = false;

    if (!triageEnabled && cacheKey) {
      response = getCachedResponse(cacheKey, {
        provider: providerConfig.provider,
        model: providerConfig.model,
        command: 'analyze',
        mode: 'analyze',
        source: 'cli-node',
      });
      if (response) {
        cached = true;
        if (spinner) spinner.text = 'Loaded from cache.';
      }
    }

    // Step 6: Query the LLM if needed
    if (!response) {
      if (triageEnabled) {
        const triage = await runMultiAgentTriage({
          errorText: redacted,
          detection,
          context: combinedContext || null,
          mode: 'analyze',
          queryProvider,
          providerConfig,
          triageEnvironment,
          triageProfile,
        });
        response = {
          text: triage.consensus,
          stats: {
            triage: triage.stats,
            lanes: triage.lanes,
          },
        };
      } else {
        const start = Date.now();
        try {
          response = await queryProvider(providerConfig, prompt);
          const execution = getProviderExecutionMeta(response);
          recordProviderAttempts(execution?.attempts, {
            provider: providerConfig.provider,
            model: providerConfig.model,
            ok: true,
            latencyMs: Date.now() - start,
          });
        } catch (err) {
          recordProviderAttempts(err?.attempts, {
            provider: providerConfig.provider,
            model: providerConfig.model,
            ok: false,
            latencyMs: Date.now() - start,
          });
          throw err;
        }
        if (cacheKey) {
          setCachedResponse(cacheKey, response, ttlMs, {
            provider: providerConfig.provider,
            model: providerConfig.model,
            command: 'analyze',
            mode: 'analyze',
            source: 'cli-node',
          });
        }
      }
    }

    if (spinner) {
      spinner.clear();
      spinner.stop();
    }

    // Step 7: Format and return
    const normalized = validateAndNormalizeProviderResponse(response);
    const execution = getProviderExecutionMeta(normalized);
    const runtimeProvider = execution?.selectedProvider || providerConfig.provider;
    const runtimeModel = execution?.selectedModel || providerConfig.model;
    const stats = withCacheStats({
      ...normalized.stats,
      provider: runtimeProvider,
      model: runtimeModel,
    }, cached);
    stats.syntaxCheckerStatus = syntaxDiagnostics.checkerStatus;
    stats.syntaxIssueCount = Array.isArray(syntaxDiagnostics.issues) ? syntaxDiagnostics.issues.length : 0;
    if (syntaxDiagnostics.filePath) stats.syntaxTargetFile = syntaxDiagnostics.filePath;
    const confidence = estimateConfidence(normalized.text);
    const calibrateEnabled = options.calibrateConfidence ?? getConfig('confidenceCalibrate');
    const calibratedConfidence = calibrateEnabled === false || calibrateEnabled === 0
      ? confidence
      : calibrateConfidence(confidence, {
        language: detection.language,
        provider: runtimeProvider,
        model: runtimeModel,
        command: 'analyze',
      });
    const searchSuggestion = calibratedConfidence.level === 'low'
      ? buildSearchSuggestion(trimmed, detection)
      : null;

    const formatted = (securityMode ? formatSecurityResponse : formatResponse)(normalized.text, {
      compact: options.compact,
      highlight: options.highlight,
      language: detection.language,
      theme: options.theme,
      customThemes: options.customThemes,
      customThemesOnly: options.customThemesOnly,
      stats,
      confidence: calibratedConfidence,
      searchSuggestion,
    });
    const meta = {
      provider: runtimeProvider,
      model: runtimeModel,
      requestedProvider: providerConfig.provider,
      requestedModel: providerConfig.model,
      language: detection.language,
      framework: detection.framework,
      confidence: detection.confidence,
      cached,
      redacted: redactEnabled,
      redactedCount,
      redactionChanged,
      redactionRuleHits,
      promptVersion: PROMPT_VERSION,
      timestamp: new Date().toISOString(),
      stats,
      analysisConfidence: calibratedConfidence,
      searchSuggestion,
      security: Boolean(securityMode),
      ragCitations: ragContext.citations || [],
      rag: {
        enabled: ragEnabled,
        mode: ragContext.mode || 'analyze',
        environment: ragContext.environment || null,
        requestedEnvironment: ragContext.requestedEnvironment || null,
        environmentReason: ragContext.environmentReason || null,
        reason: ragContext.reason || null,
        sources: ragContext.sources || [],
      },
      mcp: {
        enabled: mcpContext.enabled,
        mode: mcpContext.mode || 'analyze',
        environment: mcpContext.environment || null,
        requestedEnvironment: mcpContext.requestedEnvironment || null,
        environmentReason: mcpContext.environmentReason || null,
        reason: mcpContext.reason || null,
        selectedServers: mcpContext.selectedServers || [],
        sources: mcpContext.sources || [],
        calls: mcpContext.calls || [],
        errors: mcpContext.errors || [],
      },
      syntaxDiagnostics: {
        handled: syntaxDiagnostics.handled,
        reason: syntaxDiagnostics.reason,
        language: syntaxDiagnostics.language,
        filePath: syntaxDiagnostics.filePath,
        checkerStatus: syntaxDiagnostics.checkerStatus,
        issues: syntaxDiagnostics.issues || [],
        runs: syntaxDiagnostics.runs || [],
      },
      skills: {
        enabled: skillsContext.enabled,
        mode: skillsContext.mode,
        environment: skillsContext.environment,
        requestedEnvironment: skillsContext.requestedEnvironment,
        environmentReason: skillsContext.environmentReason,
        selected: skillsContext.selectedSkills || [],
        sources: skillsContext.sources || [],
      },
      prompts: {
        enabled: promptContext.enabled,
        mode: promptContext.mode || 'analyze',
        environment: promptContext.environment || null,
        requestedEnvironment: promptContext.requestedEnvironment || null,
        environmentReason: promptContext.environmentReason || null,
        reason: promptContext.reason || null,
        selected: promptContext.matches || [],
        sources: promptContext.sources || [],
      },
      triage: normalized.stats?.triage ? {
        ...normalized.stats.triage,
        lanes: normalized.stats?.lanes || {},
      } : null,
      similarFixes: memoryContext.matches || [],
      memory: {
        enabled: memoryContext.enabled,
        mode: memoryContext.mode || 'analyze',
        environment: memoryContext.environment || null,
        requestedEnvironment: memoryContext.requestedEnvironment || null,
        environmentReason: memoryContext.environmentReason || null,
        reason: memoryContext.reason || null,
        stats: memoryContext.stats || { total: 0, accepted: 0, rejected: 0, acceptanceRate: 0 },
        sources: memoryContext.sources || [],
      },
      debug: {
        provider: runtimeProvider,
        model: runtimeModel,
        requestedProvider: providerConfig.provider,
        requestedModel: providerConfig.model,
        baseUrl: providerConfig.baseUrl || null,
        cacheHit: cached,
        request: normalized.stats?.request || {},
      },
    };

    const sections = parseStructuredResponse(normalized.text);
    sendTelemetry('analyze', {
      command: 'analyze',
      mode: 'analyze',
      errorType: sections.error_detected || null,
      language: detection.language,
      provider: runtimeProvider,
      model: runtimeModel,
      confidence: calibratedConfidence.level,
      cached,
      ci: Boolean(options.ci),
    }, {
      enabled: typeof options.telemetry === 'boolean' ? options.telemetry : undefined,
      endpoint: options.telemetryEndpoint,
      environment: options.telemetryEnv ?? options.telemetryEnvironment,
      timeoutMs: options.telemetryTimeoutMs,
      sampleRate: options.telemetrySampleRate,
      maxPayloadBytes: options.telemetryMaxPayloadBytes,
      source: options.telemetrySource || 'errpilot-node',
    }).catch((error) => {
      if (getConfig('debug')) console.error(`[telemetry] ${error?.message || error}`);
    });
    recordCommandMetric({
      command: 'analyze',
      provider: runtimeProvider,
      model: runtimeModel,
      cached,
      durationMs: Date.now() - startedAt,
    });

    return { formatted, raw: normalized.text, meta };

  } catch (error) {
    if (spinner) {
      spinner.clear();
      spinner.stop();
    }
    throw error;
  }
}

/**
 * Fix mode: analyze an error log and return a patch response.
 * @param {string} errorText - The raw error text
 * @param {object} [options] - CLI options (provider, model, etc.)
 * @returns {Promise<{ formatted: string, raw: string, meta: object }>}
 */
export async function analyzeFixDetailed(errorText, options = {}) {
  const startedAt = Date.now();
  const trimmed = errorText.trim();

  if (!trimmed) {
    throw new Error('No error log provided. Pipe a log or pass a file.');
  }

  const useSpinner = options.noSpinner !== true;
  const spinner = useSpinner
    ? ora({
      text: 'Analyzing error log...',
      spinner: 'dots',
    }).start()
    : null;

  try {
    const redactEnabled = options.redact ?? getConfig('redact');
    const redactEmails = options.redactEmails ?? getConfig('redactEmails');
    const redaction = redactText(trimmed, {
      redactEnabled: Boolean(redactEnabled),
      redactEmails: Boolean(redactEmails),
      record: true,
      command: 'fix',
      mode: 'fix',
      source: options.redactSource || 'cli-node',
    });
    const {
      redacted,
      redactedCount,
      changed: redactionChanged = false,
      ruleHits: redactionRuleHits = {},
    } = redaction;

    if (spinner) spinner.text = 'Detecting language...';
    const detection = detectLanguage(redacted);
    const syntaxDiagnostics = await collectSyntaxDiagnostics(redacted, {
      cwd: process.cwd(),
      languageHint: detection.language,
    });
    if (detection.language === 'unknown' && syntaxDiagnostics.language && syntaxDiagnostics.language !== 'unknown') {
      detection.language = syntaxDiagnostics.language;
      detection.confidence = Math.max(Number(detection.confidence || 0), 0.72);
    }
    const syntaxContext = buildSyntaxDiagnosticsContext(syntaxDiagnostics);
    if (options.languageHint) {
      if (typeof options.languageHint === 'string') {
        detection.language = options.languageHint;
      } else if (typeof options.languageHint === 'object') {
        if (options.languageHint.language) detection.language = options.languageHint.language;
        if (options.languageHint.framework) detection.framework = options.languageHint.framework;
        if (Number.isFinite(options.languageHint.confidence)) detection.confidence = options.languageHint.confidence;
      }
    }

    if (detection.language !== 'unknown') {
      if (spinner) {
        spinner.text = `Detected ${detection.language}${detection.framework ? ` (${detection.framework})` : ''}. Preparing fix...`;
      }
    }

    const pluginContext = runPlugin(detection.language, redacted, {
      command: 'fix',
      mode: 'fix',
      source: options.pluginSource || 'cli-node',
      record: true,
    });
    const promptContext = buildPromptRuntimeContext(redacted, {
      rootDir: process.cwd(),
      extraText: options.extraContext || '',
      mode: 'fix',
      promptName: options.promptName || options.prompt,
      topK: Number(options.promptTopK ?? getConfig('promptTopK') ?? 4),
      maxChars: Number(options.promptMaxChars ?? getConfig('promptMaxChars') ?? 2800),
      environment: options.promptEnv ?? getConfig('promptEnvironment'),
      customPaths: options.promptCustomPaths,
    });
    const skillsContext = buildSkillsContext({
      workspaceRoot: process.cwd(),
      enabled: typeof options.skills === 'boolean' ? options.skills : undefined,
      customPaths: options.skillsCustomPaths,
      mode: 'fix',
      environment: options.skillsEnv,
      errorText: redacted,
    });
    const ragEnabled = options.rag ?? options.ragEnabled ?? getConfig('ragEnabled');
    const ragContext = ragEnabled
      ? buildRagContext(redacted, {
        rootDir: process.cwd(),
        topK: Number(options.ragTopK ?? getConfig('ragTopK') ?? 4),
        maxChars: Number(options.ragMaxChars ?? getConfig('ragMaxChars') ?? 3500),
        mode: 'fix',
        environment: options.ragEnv ?? getConfig('ragEnvironment'),
        customPaths: options.ragCustomPaths,
        autoBuild: typeof options.ragAutoBuild === 'boolean' ? options.ragAutoBuild : undefined,
      })
      : { text: '', citations: [], sources: [], reason: 'disabled' };
    const memoryEnabled = options.memory ?? options.memoryEnabled ?? options.teamMemoryEnabled ?? getConfig('memoryEnabled') ?? (getConfig('teamMemoryEnabled') !== false);
    const memoryContext = buildMemoryContext(redacted, {
      rootDir: process.cwd(),
      enabled: typeof memoryEnabled === 'boolean' ? memoryEnabled : undefined,
      topK: Number(options.memoryTopK ?? getConfig('memoryTopK') ?? 5),
      maxChars: Number(options.memoryMaxChars ?? getConfig('memoryMaxChars') ?? 2400),
      mode: 'fix',
      environment: options.memoryEnv ?? getConfig('memoryEnvironment'),
      customPaths: options.memoryCustomPaths,
    });
    const mcpContext = await buildMcpContext(redacted, {
      ...options,
      mode: 'fix',
      rootDir: process.cwd(),
      mcpEnv: options.mcpEnv ?? getConfig('mcpEnvironment'),
      mcpTimeoutMs: Number(options.mcpTimeoutMs ?? getConfig('mcpTimeoutMs') ?? 3500),
      mcpMaxContextChars: Number(options.mcpMaxContextChars ?? getConfig('mcpMaxContextChars') ?? 5000),
      mcpMaxCalls: Number(options.mcpMaxCalls ?? getConfig('mcpMaxCalls') ?? 3),
      mcpCustomPaths: options.mcpCustomPaths,
    });
    const combinedContext = redactContext([
      pluginContext,
      promptContext.text,
      options.extraContext,
      syntaxContext,
      skillsContext.text,
      ragContext.text,
      memoryContext.text,
      mcpContext.text,
    ].filter(Boolean).join('\n\n'), options, 'fix');
    const securityMode = options.security ?? getConfig('security');
    const prompt = securityMode
      ? buildSecurityFixPrompt(redacted, detection, pluginContext, combinedContext || null)
      : buildFixPrompt(redacted, detection, pluginContext, combinedContext || null);

    const providerConfig = resolveProviderConfig(options);
    if (spinner) spinner.text = `Asking ${providerConfig.provider} (${providerConfig.model})...`;

    const cacheEnabled = options.cache ?? getConfig('cache');
    const ttlHours = Number(options.cacheTtl ?? options.cacheTtlHours ?? getConfig('cacheTtlHours') ?? 0);
    const ttlMs = Number.isFinite(ttlHours) && ttlHours > 0 ? ttlHours * 60 * 60 * 1000 : 0;

    const cacheKey = cacheEnabled
      ? buildCacheKey({
        provider: providerConfig.provider,
        model: providerConfig.model,
        system: prompt.system,
        user: prompt.user,
        promptVersion: FIX_PROMPT_VERSION,
      })
      : null;

    const triageEnabled = options.multiAgent ?? options.triage ?? getConfig('triageEnabled');
    const triageEnvironment = options.triageEnv ?? options.triageEnvironment ?? getConfig('triageEnvironment');
    const triageProfile = options.triageProfile ?? getConfig('triageProfile');
    let response = null;
    let cached = false;

    if (!triageEnabled && cacheKey) {
      response = getCachedResponse(cacheKey, {
        provider: providerConfig.provider,
        model: providerConfig.model,
        command: 'fix',
        mode: 'fix',
        source: 'cli-node',
      });
      if (response) {
        cached = true;
        if (spinner) spinner.text = 'Loaded from cache.';
      }
    }

    if (!response) {
      if (triageEnabled) {
        const triage = await runMultiAgentTriage({
          errorText: redacted,
          detection,
          context: combinedContext || null,
          mode: 'fix',
          queryProvider,
          providerConfig,
          triageEnvironment,
          triageProfile,
        });
        response = {
          text: triage.consensus,
          stats: {
            triage: triage.stats,
            lanes: triage.lanes,
          },
        };
      } else {
        const start = Date.now();
        try {
          response = await queryProvider(providerConfig, prompt);
          const execution = getProviderExecutionMeta(response);
          recordProviderAttempts(execution?.attempts, {
            provider: providerConfig.provider,
            model: providerConfig.model,
            ok: true,
            latencyMs: Date.now() - start,
          });
        } catch (err) {
          recordProviderAttempts(err?.attempts, {
            provider: providerConfig.provider,
            model: providerConfig.model,
            ok: false,
            latencyMs: Date.now() - start,
          });
          throw err;
        }
        if (cacheKey) {
          setCachedResponse(cacheKey, response, ttlMs, {
            provider: providerConfig.provider,
            model: providerConfig.model,
            command: 'fix',
            mode: 'fix',
            source: 'cli-node',
          });
        }
      }
    }

    if (spinner) {
      spinner.clear();
      spinner.stop();
    }

    const normalized = validateAndNormalizeProviderResponse(response);
    const execution = getProviderExecutionMeta(normalized);
    const runtimeProvider = execution?.selectedProvider || providerConfig.provider;
    const runtimeModel = execution?.selectedModel || providerConfig.model;
    const stats = withCacheStats({
      ...normalized.stats,
      provider: runtimeProvider,
      model: runtimeModel,
    }, cached);
    stats.syntaxCheckerStatus = syntaxDiagnostics.checkerStatus;
    stats.syntaxIssueCount = Array.isArray(syntaxDiagnostics.issues) ? syntaxDiagnostics.issues.length : 0;
    if (syntaxDiagnostics.filePath) stats.syntaxTargetFile = syntaxDiagnostics.filePath;
    const confidence = estimateConfidence(normalized.text);
    const calibrateEnabled = options.calibrateConfidence ?? getConfig('confidenceCalibrate');
    const calibratedConfidence = calibrateEnabled === false || calibrateEnabled === 0
      ? confidence
      : calibrateConfidence(confidence, {
        language: detection.language,
        provider: runtimeProvider,
        model: runtimeModel,
        command: 'fix',
      });
    const searchSuggestion = calibratedConfidence.level === 'low'
      ? buildSearchSuggestion(trimmed, detection)
      : null;
    const formatted = (securityMode ? formatSecurityFixResponse : formatFixResponse)(normalized.text, {
      compact: options.compact,
      highlight: options.highlight,
      language: detection.language,
      theme: options.theme,
      customThemes: options.customThemes,
      customThemesOnly: options.customThemesOnly,
      stats,
    });

    const meta = {
      provider: runtimeProvider,
      model: runtimeModel,
      requestedProvider: providerConfig.provider,
      requestedModel: providerConfig.model,
      language: detection.language,
      framework: detection.framework,
      confidence: detection.confidence,
      cached,
      redacted: redactEnabled,
      redactedCount,
      redactionChanged,
      redactionRuleHits,
      promptVersion: FIX_PROMPT_VERSION,
      timestamp: new Date().toISOString(),
      stats,
      analysisConfidence: calibratedConfidence,
      searchSuggestion,
      ragCitations: ragContext.citations || [],
      rag: {
        enabled: ragEnabled,
        mode: ragContext.mode || 'fix',
        environment: ragContext.environment || null,
        requestedEnvironment: ragContext.requestedEnvironment || null,
        environmentReason: ragContext.environmentReason || null,
        reason: ragContext.reason || null,
        sources: ragContext.sources || [],
      },
      mcp: {
        enabled: mcpContext.enabled,
        mode: mcpContext.mode || 'fix',
        environment: mcpContext.environment || null,
        requestedEnvironment: mcpContext.requestedEnvironment || null,
        environmentReason: mcpContext.environmentReason || null,
        reason: mcpContext.reason || null,
        selectedServers: mcpContext.selectedServers || [],
        sources: mcpContext.sources || [],
        calls: mcpContext.calls || [],
        errors: mcpContext.errors || [],
      },
      syntaxDiagnostics: {
        handled: syntaxDiagnostics.handled,
        reason: syntaxDiagnostics.reason,
        language: syntaxDiagnostics.language,
        filePath: syntaxDiagnostics.filePath,
        checkerStatus: syntaxDiagnostics.checkerStatus,
        issues: syntaxDiagnostics.issues || [],
        runs: syntaxDiagnostics.runs || [],
      },
      skills: {
        enabled: skillsContext.enabled,
        mode: skillsContext.mode,
        environment: skillsContext.environment,
        requestedEnvironment: skillsContext.requestedEnvironment,
        environmentReason: skillsContext.environmentReason,
        selected: skillsContext.selectedSkills || [],
        sources: skillsContext.sources || [],
      },
      prompts: {
        enabled: promptContext.enabled,
        mode: promptContext.mode || 'fix',
        environment: promptContext.environment || null,
        requestedEnvironment: promptContext.requestedEnvironment || null,
        environmentReason: promptContext.environmentReason || null,
        reason: promptContext.reason || null,
        selected: promptContext.matches || [],
        sources: promptContext.sources || [],
      },
      triage: normalized.stats?.triage ? {
        ...normalized.stats.triage,
        lanes: normalized.stats?.lanes || {},
      } : null,
      similarFixes: memoryContext.matches || [],
      memory: {
        enabled: memoryContext.enabled,
        mode: memoryContext.mode || 'fix',
        environment: memoryContext.environment || null,
        requestedEnvironment: memoryContext.requestedEnvironment || null,
        environmentReason: memoryContext.environmentReason || null,
        reason: memoryContext.reason || null,
        stats: memoryContext.stats || { total: 0, accepted: 0, rejected: 0, acceptanceRate: 0 },
        sources: memoryContext.sources || [],
      },
      debug: {
        provider: runtimeProvider,
        model: runtimeModel,
        requestedProvider: providerConfig.provider,
        requestedModel: providerConfig.model,
        baseUrl: providerConfig.baseUrl || null,
        cacheHit: cached,
        request: normalized.stats?.request || {},
      },
    };

    sendTelemetry('fix', {
      command: 'fix',
      mode: 'fix',
      language: detection.language,
      provider: runtimeProvider,
      model: runtimeModel,
      confidence: calibratedConfidence.level,
      cached,
      ci: Boolean(options.ci),
    }, {
      enabled: typeof options.telemetry === 'boolean' ? options.telemetry : undefined,
      endpoint: options.telemetryEndpoint,
      environment: options.telemetryEnv ?? options.telemetryEnvironment,
      timeoutMs: options.telemetryTimeoutMs,
      sampleRate: options.telemetrySampleRate,
      maxPayloadBytes: options.telemetryMaxPayloadBytes,
      source: options.telemetrySource || 'errpilot-node',
    }).catch((error) => {
      if (getConfig('debug')) console.error(`[telemetry] ${error?.message || error}`);
    });
    recordCommandMetric({
      command: 'fix',
      provider: runtimeProvider,
      model: runtimeModel,
      cached,
      durationMs: Date.now() - startedAt,
    });

    return { formatted, raw: normalized.text, meta };

  } catch (error) {
    if (spinner) {
      spinner.clear();
      spinner.stop();
    }
    throw error;
  }
}
