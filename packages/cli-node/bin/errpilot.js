#!/usr/bin/env node

/**
 * ErrPilot CLI — AI-powered Error Message Translator
 * "Understand errors. Fix faster."
 */

import { program } from 'commander';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import chalk from 'chalk';
import ora from 'ora';
import { analyzeErrorDetailed, analyzeFixDetailed } from '../src/engine.js';
import { getConfig, setConfig, getAllConfig, resetConfig, resolveProviderConfig, getConfigSchema } from '../src/config.js';
import { listPlugins, getPluginObservability, clearPluginHistory } from '../src/plugins/index.js';
import { formatError, formatSuccess, formatWarning, formatJsonResponse, formatFixJsonResponse, parseStructuredResponse, formatResponse, exportThemesJson, getAvailableThemes, getThemePalette } from '../src/formatter.js';
import { isOllamaAvailable } from '../src/providers/ollama.js';
import { clearCache, getCacheObservability, clearCacheHistory } from '../src/cache.js';
import { redactText, getRedactObservability, clearRedactHistory } from '../src/redact.js';
import { extractBatchFromInputs, getBatchObservability, clearBatchHistory } from '../src/batch.js';
import {
  summarizeAnalyses,
  getSummaryObservability,
  clearSummaryHistory,
} from '../src/summary.js';
import { extractLocation, buildAnnotation, resolveCiAdapter, buildCiRuntimeStatusLine, detectCiRuntime } from '../src/ci.js';
import { readFile, stat } from 'node:fs/promises';
import { writeFileSync, readFileSync, mkdirSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { buildFixContext, buildPwdContext } from '../src/fix.js';
import { detectLanguage } from '../src/detector.js';
import { getModelDiscoveryMessage, listProviderPresets } from '../src/providers/presets.js';
import { getProviderMetrics, getObservabilityMetrics, clearMetrics } from '../src/metrics.js';
import {
  buildContextFromPaths,
  getContextObservability,
  clearContextHistory,
} from '../src/context.js';
import { listPromptTemplateMeta, getPromptTemplate, getPromptsDir, getPromptCacheInfo, clearPromptCacheFile, rebuildPromptCache, detectPromptSources, getPromptStats } from '../src/prompts.js';
import {
  getTouchedDiffPaths,
  captureRollbackSnapshot,
  restoreRollbackSnapshot,
  getRollbackObservability,
  clearRollbackHistory,
} from '../src/rollback.js';
import { buildRagIndex, queryRagIndex, getRagStats, detectRagSources } from '../src/rag.js';
import { getMcpServers, probeMcpServer, detectMcpSources } from '../src/mcp.js';
import { detectSkillSources } from '../src/skills.js';
import { probeSyntaxCheckerCommands } from '../src/syntax-checkers.js';
import {
  recordFixOutcome,
  getConfidenceHistorySummary,
  getConfidenceObservability,
  clearConfidenceHistory,
} from '../src/confidence-calibration.js';
import { getTriageObservability, clearTriageHistory } from '../src/triage.js';
import { getTelemetryObservability, clearTelemetryHistory } from '../src/telemetry.js';
import { runPolicyChecks } from '../src/policy.js';
import { buildDiffIntelligence, streamDiffCommentary, formatDiffIntelligenceReport } from '../src/diff-intel.js';
import {
  loadIncidentInput,
  buildFailingTestFirstPrompt,
  recordIncidentEvent,
  getIncidentObservability,
  clearIncidentHistory,
} from '../src/incident.js';
import { runEvalBench, parseVariantSpec, listEvalReports, loadEvalReport } from '../src/eval-bench.js';
import { recordTeamMemory, searchSimilarFixes, getTeamMemoryStats, detectMemorySources } from '../src/team-memory.js';
import { computeRuntimeSloSignal, computeIncidentImpactScore, buildMemoryRecommendations, computeRuntimeIntelSnapshot } from '../src/runtime-intel.js';
import {
  getPilotState,
  setPilotState,
  ingestRuntimeText,
  ingestRuntimeEvents,
  enrichRuntimeEventsEmbeddings,
  analyzeRuntimeText,
  getRuntimeEvents,
  getLastRuntimeEvent,
  getRuntimeClusterStats,
  getKnownFingerprintSet,
  buildRuntimeFingerprint,
  buildSemanticClusterKey,
  stopPid,
} from '../src/pilot.js';

const PROVIDER_IDS_HELP = listProviderPresets()
  .filter((preset) => !preset.deprecated)
  .map((preset) => preset.id)
  .join(', ');

const PROVIDER_OPTION_DESC = `LLM provider (${PROVIDER_IDS_HELP})`;

const require = createRequire(import.meta.url);
const { version } = require('../package.json');
if (!AbortSignal.timeout) {
  AbortSignal.timeout = (ms) => {
    const ctrl = new AbortController();
    setTimeout(() => ctrl.abort(new DOMException('TimeoutError')), ms);
    return ctrl.signal;
  };
}

let bannerRendered = false;

function wantsJsonOutput(options = {}) {
  const commandJson = typeof options?.opts === 'function' ? options.opts()?.json : undefined;
  return Boolean(options?.json || commandJson || program.opts()?.json);
}

function isTeamMemoryEnabled() {
  const next = getConfig('memoryEnabled');
  if (typeof next === 'boolean') return next;
  return getConfig('teamMemoryEnabled') !== false;
}

function shouldRenderBanner(options = {}) {
  if (options.json || options.raw || options.compact) return false;
  if (process.argv.includes('--help') || process.argv.includes('-h')) return false;
  if (isCiRuntime()) return false;
  return true;
}

function resolveCiMode(options = {}) {
  return resolveCiAdapter({
    enabled: Boolean(options?.ci),
    requestedProvider: options?.ciProvider || 'auto',
  });
}

function isCiRuntime() {
  return detectCiRuntime().isCi;
}

function renderBanner({ theme, customThemes, customThemesOnly } = {}) {
  if (bannerRendered) return;
  bannerRendered = true;
  const palette = getThemePalette(theme, customThemes, customThemesOnly);                                                                        

  const art = [
    '.%%%%%%..%%%%%...%%%%%...%%%%%...%%%%%%..%%.......%%%%...%%%%%%.',
    '.%%......%%..%%..%%..%%..%%..%%....%%....%%......%%..%%....%%...',
    '.%%%%....%%%%%...%%%%%...%%%%%.....%%....%%......%%..%%....%%...',
    '.%%......%%..%%..%%..%%..%%........%%....%%......%%..%%....%%...',
    '.%%%%%%..%%..%%..%%..%%..%%......%%%%%%..%%%%%%...%%%%.....%%...',
    '.....................https://errpilot.com.......................',
  ];

  const line = chalk.hex(palette.muted)('─'.repeat(64));
  console.log('');
  console.log(line);
  art.forEach((row) => console.log(chalk.hex(palette.primary)(row)));
  console.log(chalk.hex(palette.accent)('  ✧ Detect, explain, and fix runtime errors — automatically.'));
  console.log(chalk.hex(palette.success)('  ⚡︎Just Pilot It: python app.py 2>&1 | errpilot'));
  console.log(chalk.hex(palette.accent)('  ERRPILOT — Your Self-healing runtime incident responder.'));
  console.log(chalk.hex(palette.muted)(`  v${version} • https://github.com/dakidarts/errpilot`));
  console.log(line);
  console.log('');
}

function wrapText(text, width) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > width && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function renderHelpBox(title, rows, { palette, leftWidth = 44 } = {}) {
  const cols = Math.max(80, Number(process.stdout.columns || 100));
  const safeLeft = Math.max(28, Math.min(leftWidth, cols - 28));
  const rightWidth = Math.max(22, cols - safeLeft - 7);
  const top = `╭${'─'.repeat(safeLeft + rightWidth + 5)}╮`;
  const bottom = `╰${'─'.repeat(safeLeft + rightWidth + 5)}╯`;
  console.log(chalk.hex(palette.accent)(` ${title} `));
  console.log(chalk.hex(palette.accent)(top));
  rows.forEach(([left, right]) => {
    const wrapped = wrapText(right, rightWidth);
    wrapped.forEach((line, idx) => {
      const leftText = idx === 0 ? String(left || '') : '';
      const leftPad = leftText.padEnd(safeLeft);
      const rightPad = String(line || '').padEnd(rightWidth);
      const row = [
        chalk.hex(palette.accent)('│ '),
        chalk.hex(palette.primary)(leftPad),
        chalk.hex(palette.accent)(' │ '),
        chalk.hex(palette.muted)(rightPad),
        chalk.hex(palette.accent)(' │'),
      ].join('');
      console.log(row);
    });
  });
  console.log(chalk.hex(palette.accent)(bottom));
}

function buildUsageFromCommand(cmd, pathParts = []) {
  const usageTail = cmd.usage();
  if (cmd === program) return 'Usage: errpilot [options] [command] [error...]';
  const joined = ['errpilot', ...pathParts].join(' ');
  return usageTail ? `Usage: ${joined} ${usageTail}` : `Usage: ${joined}`;
}

const CURATED_HELP_DESCRIPTIONS = {
  fix: 'Generate patched code and diff from an error log or project context',
  'fix/pwd': 'Analyze a codebase and generate a fix patch from selected files',
  heal: 'Self-healing fix loop: propose patch, apply, validate, rollback, retry',
  mcp: 'Manage MCP server integration for context/tool calling',
  'mcp/list': 'List active MCP runtime servers',
  'mcp/add': 'Add an MCP server configuration',
  'mcp/remove': 'Remove an MCP server configuration',
  'mcp/probe': 'Probe an MCP server and validate connectivity',
  'mcp/sources': 'List detected MCP adapters and server coverage',
  rag: 'Build and query local lexical RAG index',
  'rag/build': 'Build or refresh local RAG index',
  'rag/query': 'Query local RAG index for contextual citations',
  'rag/stats': 'Show local RAG index statistics',
  'rag/sources': 'List detected RAG adapters and source coverage',
  skills: 'Discover configured skills across ErrPilot/Codex/Claude/VS Code/custom paths',
  'skills/list': 'List discovered skills from configured sources',
  incident: 'Ingest incident payload/log (file or URL) and generate failing-test-first fix plan',
  'incident-stats': 'Inspect and manage incident observability history',
  'incident-stats/summary': 'Show incident ingest/fix rollup and reliability trends',
  'incident-stats/recent': 'Show recent incident operations',
  'incident-stats/clear': 'Clear incident observability history',
  eval: 'Run regression bench over golden corpus',
  'eval/run': 'Run eval harness against corpus and emit benchmark summary',
  'eval/report': 'List or load persisted eval reports',
  intel: 'Runtime intelligence snapshots (SLO, impact, memory recommendations)',
  'intel/slo': 'Compute runtime SLO burn-rate signal from pilot events',
  'intel/impact': 'Compute impact score for an incident scope',
  'intel/snapshot': 'Build full runtime intelligence snapshot from pilot + memory',
  memory: 'Team fix memory store and retrieval',
  'memory/stats': 'Show team memory acceptance statistics',
  'memory/search': 'Search team memory for similar fixes',
  'memory/suggest': 'Suggest similar fixes for an error query',
  'memory/record': 'Record accepted/rejected fix outcome in team memory',
  'memory/sources': 'List detected memory adapters and entry coverage',
  patch: 'Patch workflows for incident-driven preview and risk planning',
  'patch/preview': 'Preview patch risk and rollback plan for incident',
  run: 'Execute a command and analyze any errors',
  config: 'Manage ErrPilot configuration',
  'config/set': 'Set a configuration value',
  'config/get': 'Get a configuration value',
  'config/list': 'List all configuration values',
  'config/reset': 'Reset configuration to defaults',
  plugins: 'List available language plugins',
  prompts: 'List and inspect prompt templates',
  'prompts/list': 'List available prompt templates with metadata',
  'prompts/show': 'Show a prompt template (metadata + content)',
  'prompts/search': 'Search prompt templates by name, title, tags, or summary',
  'prompts/tags': 'List prompt tags and counts',
  'prompts/sources': 'List detected prompt template sources and template coverage',
  'prompts/stats': 'Show prompt runtime statistics across detected sources',
  'prompts/cache': 'Manage the prompt index cache',
  'prompts/cache/inspect': 'Show prompt cache metadata',
  'prompts/cache/rebuild': 'Rebuild prompt cache index',
  'prompts/cache/clear': 'Delete prompt cache index',
  cache: 'Manage the response cache',
  'cache/clear': 'Clear response cache entries',
  'cache-stats': 'Inspect and manage cache observability history',
  'cache-stats/summary': 'Show cache hit/miss rollup and active entries',
  'cache-stats/recent': 'Show recent cache operations',
  'cache-stats/clear': 'Clear cache observability history',
  'context': 'Inspect and manage context builder observability history',
  'context/summary': 'Show context build usage and sizing trends',
  'context/recent': 'Show recent context build operations',
  'context/clear': 'Clear context observability history',
  'redact': 'Inspect and manage redaction observability history',
  'redact/summary': 'Show redaction usage and hit-rate trends',
  'redact/recent': 'Show recent redaction operations',
  'redact/clear': 'Clear redaction observability history',
  providers: 'List and inspect supported providers',
  'plugins-stats': 'Inspect and manage plugin runtime observability history',
  'plugins-stats/summary': 'Show plugin match/return/success rollup',
  'plugins-stats/recent': 'Show recent plugin runtime operations',
  'plugins-stats/clear': 'Clear plugin runtime observability history',
  'rollback': 'Inspect and manage rollback snapshot/restore observability history',
  'rollback/summary': 'Show rollback extraction/capture/restore rollup',
  'rollback/recent': 'Show recent rollback operations',
  'rollback/clear': 'Clear rollback observability history',
  'providers/doctor': 'Run provider connectivity and model checks',
  diagnose: 'Run a quick environment and provider diagnostic',
  themes: 'Manage color themes',
  'themes/list': 'List available themes',
  'themes/export': 'Export theme palette map to JSON',
  'themes/import': 'Import custom themes from JSON',
  'themes/preview': 'Preview themes in terminal',
  'themes/template': 'Generate a starter custom theme template file',
  'themes/validate': 'Validate custom theme JSON file',
  pilot: 'Runtime pilot mode for production-like error ingestion and triage',
  'pilot/start': 'Start runtime ingestion from logs/stdin (optionally daemonized)',
  'pilot/watch': 'Internal long-running watcher used by daemon mode',
  'pilot/stop': 'Stop pilot daemon/process for this workspace',
  'pilot/status': 'Show runtime pilot state and top grouped failures',
  'pilot/import': 'Ingest runtime logs from adapters: docker | journal | k8s',
  'pilot/stream': 'Live-stream adapter logs into pilot store (docker/journal/k8s follow mode)',
  attach: 'Auto-attach to a running workspace process, ingest runtime logs, and auto-analyze incidents',
  tail: 'Show recent runtime failures from pilot store or ingest a log source',
  timeline: 'Show incident timeline: first seen, spikes, deploy hints, and blast radius',
  share: 'Export redacted incident report + fix plan (optionally as gist)',
  explain: 'Explain the last runtime error (or event id) with fix guidance',
  'ci-check': 'Runtime-aware CI check (severity threshold + recurring pattern detection)',
  check: 'CI guardrails: fail if critical errors remain',
  batch: 'Analyze many errors from log files and summarize',
  'batch-stats': 'Inspect and manage batch extraction observability history',
  'diff-intel': 'Analyze a unified diff for risk hotspots and hunk-level intelligence',
  confidence: 'Inspect and manage confidence calibration history across providers/models/commands',
  triage: 'Inspect and manage multi-agent triage observability history',
  summary: 'Inspect and manage batch summary observability history',
  telemetry: 'Inspect and manage telemetry delivery observability history',
  metrics: 'Show local provider/cache observability metrics',
  'summary/summary': 'Show batch summary rollup and workload trends',
  'summary/recent': 'Show recent batch summary runs',
  'summary/clear': 'Clear batch summary history',
  'batch-stats/summary': 'Show batch extraction rollup and parser trends',
  'batch-stats/recent': 'Show recent batch extraction runs',
  'batch-stats/clear': 'Clear batch extraction history',
  'triage/summary': 'Show triage summary and top breakdowns',
  'triage/recent': 'Show recent triage runs',
  'triage/clear': 'Clear triage history',
  'telemetry/summary': 'Show telemetry delivery summary and top events',
  'telemetry/recent': 'Show recent telemetry delivery events',
  'telemetry/clear': 'Clear telemetry delivery history',
};

function helpDescriptionFor(pathParts = [], fallback = '') {
  const key = pathParts.join('/');
  if (CURATED_HELP_DESCRIPTIONS[key]) return CURATED_HELP_DESCRIPTIONS[key];
  const leaf = pathParts[pathParts.length - 1] || '';
  if (CURATED_HELP_DESCRIPTIONS[leaf]) return CURATED_HELP_DESCRIPTIONS[leaf];
  return fallback || (leaf ? `${leaf} command` : '');
}

function optionsRowsFromCommand(cmd) {
  return (cmd.options || [])
    .filter((opt) => !opt.hidden)
    .map((opt) => [opt.flags, opt.description || `${opt.flags} option`]);
}

function commandRowsFromCommand(cmd, pathParts = []) {
  return (cmd.commands || [])
    .filter((child) => !child._hidden)
    .map((child) => {
      const name = child.name();
      const description = (child.description && child.description()) || '';
      return [name, helpDescriptionFor([...pathParts, name], description)];
    })
    .sort((a, b) => a[0].localeCompare(b[0]));
}

function renderCommandHelpView(cmd, { theme, customThemes, customThemesOnly, pathParts = [] } = {}) {
  const palette = getThemePalette(theme, customThemes, customThemesOnly);
  const optionRows = optionsRowsFromCommand(cmd);
  const subcommandRows = commandRowsFromCommand(cmd, pathParts);
  const description = helpDescriptionFor(pathParts, (cmd.description && cmd.description()) || '');
  const usage = buildUsageFromCommand(cmd, pathParts);

  console.log('');
  console.log(chalk.hex(palette.primary)(` ${usage}`));
  console.log('');
  if (description) {
    console.log(chalk.hex(palette.accent)(` ${description}`));
    console.log('');
  }
  if (optionRows.length) {
    renderHelpBox('Options', optionRows, { palette, leftWidth: 46 });
  }
  if (subcommandRows.length) {
    renderHelpBox('Commands', subcommandRows, { palette, leftWidth: 28 });
  }
  const aliases = cmd.aliases && cmd.aliases().length ? cmd.aliases() : [];
  if (aliases.length) {
    console.log('');
    console.log(chalk.hex(palette.muted)(` Aliases: ${aliases.join(', ')}`));
  }
  console.log('');
}

function renderRootHelp({ theme, customThemes, customThemesOnly } = {}) {
  const palette = getThemePalette(theme, customThemes, customThemesOnly);
  const optionRows = [
    ['-p, --provider <provider>', PROVIDER_OPTION_DESC],
    ['-m, --model <model>', 'LLM model name'],
    ['--api-key <key>', 'Override API key for the selected provider'],
    ['--base-url <url>', 'Override API base URL for the selected provider'],
    ['--provider-fallbacks <provider...>', 'Ordered fallback providers to try if primary fails'],
    ['--provider-auto-fallback', 'Auto-append standard fallback providers'],
    ['--no-provider-auto-fallback', 'Disable automatic provider fallback chain'],
    ['--security', 'Focus on defensive security hardening'],
    ['-v, --version', 'output the version number'],
    ['--quickstart', 'Run self-diagnostic and sample analysis'],
    ['--context <path...>', 'Extra file(s) or project root for context'],
    ['--prompt <name>', 'Force a prompt template name'],
    ['--prompt-top-k <n>', 'Number of runtime prompt templates to include'],
    ['--prompt-max-chars <n>', 'Maximum runtime prompt context characters'],
    ['--prompt-env <env>', 'Prompt environment: auto, dev, or prod'],
    ['--debug', 'Show debug metadata in output'],
    ['--prompt-custom-paths <path...>', 'Additional prompt template directories/files'],
    ['--mcp', 'Enable MCP tool calling for extra context'],
    ['--mcp-timeout-ms <ms>', 'MCP call timeout in milliseconds'],
    ['--mcp-max-context-chars <n>', 'Maximum MCP context characters'],
    ['--mcp-max-calls <n>', 'Maximum MCP server calls per run'],
    ['--mcp-env <env>', 'MCP environment: auto, dev, or prod'],
    ['--mcp-custom-paths <path...>', 'Additional MCP adapter paths'],
    ['--rag', 'Enable local RAG context from indexed docs/code'],
    ['--rag-top-k <n>', 'Number of RAG citations to include'],
    ['--rag-max-chars <n>', 'Maximum RAG context characters'],
    ['--rag-env <env>', 'RAG environment: auto, dev, or prod'],
    ['--multi-agent', 'Enable parallel triage lanes with consensus merge'],
    ['--triage-env <env>', 'Triage environment: auto, dev, or prod'],
    ['--triage-profile <profile>', 'Triage profile: auto, lean, standard, or deep'],
    ['--telemetry/--no-telemetry', 'Enable or disable telemetry dispatch'],
    ['--telemetry-endpoint <url>', 'Telemetry endpoint override'],
    ['--telemetry-env <env>', 'Telemetry environment: auto, dev, or prod'],
    ['--telemetry-timeout-ms <ms>', 'Telemetry timeout in milliseconds'],
    ['--telemetry-sample-rate <n>', 'Telemetry sample rate (0-1)'],
    ['--telemetry-max-payload-bytes <n>', 'Telemetry max payload bytes'],
    ['--no-calibrate-confidence', 'Disable historical confidence calibration'],
    ['--no-skills', 'Disable skills auto-detection context'],
    ['--skills-env <env>', 'Skills environment: auto, dev, or prod'],
    ['--memory', 'Enable memory runtime context from team fix outcomes'],
    ['--memory-top-k <n>', 'Number of memory matches to include'],
    ['--memory-max-chars <n>', 'Maximum memory context characters'],
    ['--memory-env <env>', 'Memory environment: auto, dev, or prod'],
    ['--context-lines <n>', 'Max lines per snippet for context'],
    ['--context-max-files <n>', 'Max files to include for context'],
    ['--context-max-bytes <bytes>', 'Max file size (bytes) for full context'],
    ['--json', 'Output structured JSON'],
    ['--raw', 'Output raw LLM response without formatting'],
    ['--no-cache', 'Disable response cache'],
    ['--cache-ttl <hours>', 'Cache TTL in hours'],
    ['--no-redact', 'Disable secret redaction'],
    ['--redact-emails', 'Redact emails as well'],
    ['--no-color', 'Disable color output'],
    ['--compact', 'Compact output (minimal lines)'],
    ['--no-highlight', 'Disable syntax highlighting'],
    ['--theme <name>', 'Color theme (neon, mono, ocean)'],
    ['--ci', 'Emit CI-native annotations and set exit code'],
    ['--ci-provider <provider>', 'CI emitter override: auto, github, gitlab, azure, teamcity, generic'],
    ['--dry-run', 'No-op (for CI smoke checks)'],
    ['-h, --help', 'display help for command'],
  ];
  const commandRows = program.commands
    .map((cmd) => {
      const name = cmd.name();
      const desc = (cmd.description && cmd.description()) || '';
      return [name, helpDescriptionFor([name], desc)];
    })
    .sort((a, b) => a[0].localeCompare(b[0]));

  console.log('');
  console.log(chalk.hex(palette.primary)(' Usage: errpilot [options] [command] [error...]'));
  console.log('');
  console.log(chalk.hex(palette.accent)('  ✧ Your self-healing runtime incident responder.'));
  console.log(chalk.hex(palette.muted)('  Pipe runtime signals or pass errors for autonomous triage and guarded fixes.'));
  console.log('');
  renderHelpBox('Options', optionRows, { palette, leftWidth: 46 });
  renderHelpBox('Commands', commandRows, { palette, leftWidth: 28 });
  console.log('');
  console.log(chalk.hex(palette.muted)(' Example: errpilot check build.log --severity critical'));
  console.log('');
}

function resolveHelpTarget(argv = []) {
  const hasHelpFlag = argv.includes('-h') || argv.includes('--help');
  if (!hasHelpFlag) return null;
  let current = program;
  const pathParts = [];
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token || token.startsWith('-')) continue;
    const next = (current.commands || []).find((cmd) => cmd.name() === token || (cmd.aliases && cmd.aliases().includes(token)));
    if (!next) continue;
    current = next;
    pathParts.push(next.name());
  }
  return { command: current, pathParts };
}

function warmPromptIndex() {
  try {
    listPromptTemplateMeta();
  } catch {
    // ignore
  }
}

function startWaveAnimation(text, { theme, customThemes, customThemesOnly } = {}) {
  if (!text) return () => {};
  const palette = getThemePalette(theme, customThemes, customThemesOnly);
  let tick = 0;
  const period = Math.max(8, text.length);
  const pad = '  ';
  const clearLine = () => {
    process.stdout.write(`\r${' '.repeat(pad.length + text.length + 4)}\r`);
  };
  const render = () => {
    let output = '';
    for (let i = 0; i < text.length; i++) {
      const phase = (i + tick) % period;
      let color = palette.muted;
      if (phase === 0 || phase === 1) color = palette.accent;
      else if (phase <= 3) color = palette.primary;
      output += chalk.hex(color)(text[i]);
    }
    process.stdout.write(`\r${pad}${output} `);
    tick = (tick + 1) % period;
  };
  render();
  const interval = setInterval(render, 90);
  return () => {
    clearInterval(interval);
    clearLine();
  };
}

async function runDiagnostics({ json = false, ...providerOverrides } = {}) {
  const all = getAllConfig();
  const resolved = resolveProviderConfig(providerOverrides);
  const provider = resolved.provider || 'ollama';
  const model = resolved.model || '';
  const fallbackProviders = Array.isArray(resolved.providerFallbacks) ? resolved.providerFallbacks : [];
  const providerAutoFallback = resolved.providerAutoFallback !== false;
  const promptDir = getPromptsDir();
  let promptCount = 0;
  try {
    promptCount = listPromptTemplateMeta().length;
  } catch {
    promptCount = 0;
  }
  let providerReady = false;
  const syntaxProbe = await probeSyntaxCheckerCommands({ timeoutMs: 1200 });

  if (!json) {
    console.log('');
    console.log(chalk.bold.white('  🩺 ErrPilot Diagnostics'));
    console.log(chalk.dim('  ─'.repeat(28)));
    console.log(`  Node: ${process.version}`);
    console.log(`  Platform: ${process.platform} ${process.arch}`);
    console.log(`  Provider: ${provider} (${resolved.type})`);
    console.log(`  Model: ${model || chalk.dim('(not set)')}`);
    console.log(`  Provider fallback: ${providerAutoFallback ? 'auto+manual' : 'manual only'}${fallbackProviders.length ? ` (${fallbackProviders.join(', ')})` : ''}`);
    console.log(`  Redaction: ${all.redact ? 'enabled' : 'disabled'}`);
    console.log(`  Cache: ${all.cache ? `enabled (${all.cacheTtlHours}h)` : 'disabled'}`);
    console.log(`  Prompts: ${promptCount} templates`);
    console.log(`  Prompts dir: ${promptDir}`);
    console.log(`  ${syntaxProbe.checkerStatus}`);
  }

  if (resolved.type === 'ollama') {
    const ollamaOk = await isOllamaAvailable(all.ollamaHost || 'http://localhost:11434');
    providerReady = ollamaOk;
    if (!json) {
      console.log(`  Ollama reachable: ${ollamaOk ? 'yes' : 'no'}`);
      console.log(`  Ollama host: ${all.ollamaHost || 'http://localhost:11434'}`);
    }
  } else if (resolved.type === 'lmstudio') {
    const lmHost = all.lmstudioHost || 'http://localhost:1234';
    try {
      const response = await fetch(`${lmHost}/api/v1/models`, { method: 'GET', signal: AbortSignal.timeout(3000) });
      providerReady = response.ok;
      if (!json) {
        console.log(`  LM Studio reachable: ${response.ok ? 'yes' : 'no'}`);
      }
    } catch {
      if (!json) {
        console.log('  LM Studio reachable: no');
      }
    }
    if (!json) {
      console.log(`  LM Studio host: ${lmHost}`);
    }
  } else {
    const configured = Boolean(resolved.apiKey);
    providerReady = configured;
    const hint = resolved.apiKeyEnv ? ` (${resolved.apiKeyEnv})` : '';
    if (!json) {
      console.log(`  Base URL: ${resolved.baseUrl || chalk.dim('(not set)')}`);
      console.log(`  API key set: ${configured ? 'yes' : 'no'}${hint}`);
    }
  }

  if (json) {
    console.log(JSON.stringify({
      provider,
      model,
      providerType: resolved.type,
      providerAutoFallback,
      providerFallbacks: fallbackProviders,
      baseUrl: resolved.baseUrl || '',
      host: resolved.host || '',
      providerReady,
      platform: `${process.platform} ${process.arch}`,
      node: process.version,
      cache: Boolean(all.cache),
      redaction: Boolean(all.redact),
      promptCount,
      promptDir,
      syntaxCheckerStatus: syntaxProbe.checkerStatus,
      syntaxCheckers: syntaxProbe.checkers,
    }, null, 2));
  } else {
    console.log('');
  }
  return { provider, model, providerReady };
}

/**
 * Read all data from stdin (non-blocking check).
 * Pipes that never close (editors, docker -i, CI wrappers) resolve after a
 * short idle window instead of hanging the CLI forever.
 * @returns {Promise<string>}
 */
function readStdin() {
  return new Promise((resolve, reject) => {
    // If stdin is a TTY (terminal), no piped input
    if (process.stdin.isTTY) {
      resolve('');
      return;
    }

    const IDLE_TIMEOUT_MS = 1500;
    let data = '';
    let settled = false;
    let idleTimer = null;

    const finish = (value) => {
      if (settled) return;
      settled = true;
      if (idleTimer) clearTimeout(idleTimer);
      resolve(value);
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      if (idleTimer) clearTimeout(idleTimer);
      reject(err);
    };

    const armIdle = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => finish(data), IDLE_TIMEOUT_MS);
    };

    process.stdin.setEncoding('utf8');
    process.stdin.on('data', chunk => {
      data += chunk;
      armIdle();
    });
    process.stdin.on('end', () => finish(data));
    process.stdin.on('close', () => finish(data));
    process.stdin.on('error', fail);
    armIdle();
  });
}

/**
 * Run a shell command with a hard timeout and generous buffer so a hanging
 * test suite or verbose output cannot wedge the CLI (or truncate, ENOBUFS).
 * @param {string|string[]} cmd - Command string (shell) or argv array
 * @param {object} [opts]
 * @returns {import('node:child_process').SpawnSyncReturns<string>}
 */
function runCommand(cmd, { timeoutMs = 600000, maxBuffer = 16 * 1024 * 1024, stdio = 'inherit', cwd, env } = {}) {
  return spawnSync(cmd, {
    encoding: 'utf8',
    shell: typeof cmd === 'string',
    stdio,
    cwd,
    env,
    timeout: timeoutMs,
    maxBuffer,
  });
}

function runCommandTimeoutMs(options) {
  const override = Number(options?.commandTimeout);
  if (Number.isFinite(override) && override > 0) return override * 1000;
  const configured = Number(getConfig('commandTimeout'));
  return Number.isFinite(configured) && configured > 0 ? configured * 1000 : 600000;
}

/**
 * Read a flag/option with fallback to the root program's parsed opts.
 *
 * Commander attaches flags declared on BOTH the root program and a
 * subcommand (--json, --provider, --no-color, --theme, --api-key, ...) to the
 * root opts only, leaving the subcommand's options object empty. Without this
 * fallback, `errpilot fix --json`/`--provider openai` silently no-op.
 */
function opt(options, name) {
  const local = options ? options[name] : undefined;
  if (local !== undefined) return local;
  return program.opts()[name];
}

function optFlag(options, name) {
  const value = opt(options, name);
  return value === true || value === false ? value : Boolean(value);
}

function extractSection(raw, startHeader, nextHeaders) {
  const lines = raw.split('\n');
  const startIndex = lines.findIndex(line => line.startsWith(startHeader));
  if (startIndex === -1) return '';
  const endIndex = nextHeaders
    .map(h => lines.findIndex((line, idx) => idx > startIndex && line.startsWith(h)))
    .filter(i => i !== -1)
    .sort((a, b) => a - b)[0];
  const end = typeof endIndex === 'number' ? endIndex : lines.length;
  return lines.slice(startIndex, end).join('\n');
}

function extractDiff(raw) {
  const section = extractSection(raw, '🧾 Diff:', ['🧪 Tests:', '⚠️ Notes:']);
  if (!section) return '';
  // Models frequently wrap diffs in markdown fences, which break `git apply`.
  if (section.includes('```diff')) {
    return section.split('```diff')[1].split('```')[0].trim();
  }
  if (section.trimStart().startsWith('```') && section.trimEnd().endsWith('```')) {
    const stripped = section.trim().slice(3, -3).trim();
    return stripped.startsWith('diff') || /^---\s/.test(stripped) ? stripped : section;
  }
  return section;
}

/**
 * Normalize an extracted diff section without destroying meaningful
 * whitespace. A context line that is a blank line is encoded as a single
 * space; `trim()` removed it and made the final hunk corrupt.
 */
function diffBodyFromSection(diffSection = '') {
  const lines = String(diffSection || '').split('\n');
  while (lines.length && lines[0] === '') lines.shift();
  if (lines.length && !/^(diff --git|index |--- |\+\+\+ |@@ )/.test(lines[0])) {
    lines.shift();
  }
  while (lines.length && lines[0] === '') lines.shift();
  while (lines.length && lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n');
}

function extractPatchedFiles(raw) {
  return extractSection(raw, '📁 Patched Files:', ['🧾 Diff:', '🧪 Tests:', '⚠️ Notes:']);
}

function classifySeverity(text = '') {
  const critical = /(segmentation fault|core dumped|panic:|fatal|assertion failed|out of memory|stack overflow|heap corruption|use-?after-?free|data race|deadlock|security breach|CVE-\\d{4}-\\d+|SQL injection|remote code execution)/i;
  const error = /(error|exception|failed|traceback|typeerror|referenceerror|syntaxerror|nullpointer|segfault|panic|fatal)/i;
  if (critical.test(text)) return 'critical';
  if (error.test(text)) return 'error';
  return 'warning';
}

function runtimeSeverityIcon(severity = 'warning') {
  if (severity === 'critical') return '✖';
  if (severity === 'error') return '⚠';
  return '•';
}

function summarizeConfidenceDelta(confidence = null) {
  if (!confidence) return 'No confidence signal available.';
  const score = typeof confidence.score === 'number' ? confidence.score : null;
  const level = confidence.level || 'unknown';
  const calibration = confidence.calibration || {};
  const reason = calibration.reason || 'No calibration reason captured.';
  const last = typeof calibration.lastSuccessRate === 'number'
    ? Math.round(calibration.lastSuccessRate * 100)
    : null;
  const current = typeof calibration.currentSuccessRate === 'number'
    ? Math.round(calibration.currentSuccessRate * 100)
    : null;
  const delta = (last !== null && current !== null) ? current - last : null;
  return `Confidence=${score ?? 'n/a'} (${level}). ${reason}${delta === null ? '' : ` Success-rate delta: ${delta >= 0 ? '+' : ''}${delta}% (${last}% -> ${current}%).`}`;
}

function runtimeIncidentConfidence(item = {}) {
  const root = String(item.rootCause || '');
  if (!root || /not yet classified/i.test(root)) return 0.46;
  if (item.severity === 'critical') return 0.74;
  if (item.severity === 'error') return 0.82;
  return 0.7;
}

function countDiffChangedLines(diffBody) {
  return diffBody.split('\n').filter((line) => {
    if (line.startsWith('+++') || line.startsWith('---')) return false;
    if (line.startsWith('@@') || line.startsWith('diff --git') || line.startsWith('index ')) return false;
    return line.startsWith('+') || line.startsWith('-');
  }).length;
}

function tryGuardedAutoPatch(diffSection = '', {
  workspaceRoot = process.cwd(),
  validateCommand = '',
  maxChangedLines = 8,
  applyStage = false,
} = {}) {
  if (!diffSection) {
    return { ok: false, status: 'no-diff', message: 'No diff generated.' };
  }
  const diffBody = diffBodyFromSection(diffSection);
  if (!diffBody) {
    return { ok: false, status: 'no-diff', message: 'No diff body generated.' };
  }
  const changed = countDiffChangedLines(diffSection);
  if (changed > Math.max(1, Number(maxChangedLines) || 8)) {
    return {
      ok: false,
      status: 'guard-skip',
      message: `Guard blocked auto-apply: ${changed} changed lines exceeds cap ${maxChangedLines}.`,
    };
  }

  const touched = getTouchedDiffPaths(diffBody, {
    command: 'attach',
    mode: 'fix',
    source: 'cli-node',
    record: false,
  });
  const rollbackState = captureRollbackSnapshot(touched, {
    baseDir: workspaceRoot,
    command: 'attach',
    mode: 'fix',
    source: 'cli-node',
  });
  const patchPath = path.join(tmpdir(), `errpilot-attach-${Date.now()}.patch`);
  writeFileSync(patchPath, `${diffBody}\n`, 'utf8');
  try {
    const applyRun = spawnSync('git', ['apply', patchPath], { cwd: workspaceRoot, encoding: 'utf8' });
    if (applyRun.status !== 0) {
      if (rollbackState) {
        restoreRollbackSnapshot(rollbackState, {
          baseDir: workspaceRoot,
          unstage: Boolean(applyStage),
          command: 'attach',
          mode: 'fix',
          source: 'cli-node',
        });
      }
      return {
        ok: false,
        status: 'apply-failed',
        message: (applyRun.stderr || applyRun.stdout || 'Patch apply failed.').trim(),
      };
    }

    if (validateCommand) {
      const validateRun = runCommand(validateCommand, {
        cwd: workspaceRoot,
        timeoutMs: runCommandTimeoutMs({}),
      });
      if (validateRun.status !== 0) {
        if (rollbackState) {
          restoreRollbackSnapshot(rollbackState, {
            baseDir: workspaceRoot,
            unstage: Boolean(applyStage),
            command: 'attach',
            mode: 'fix',
            source: 'cli-node',
          });
        }
        return {
          ok: false,
          status: 'validate-failed',
          message: `Validation command failed: ${validateCommand}`,
        };
      }
    }

    return {
      ok: true,
      status: 'applied',
      message: validateCommand ? `Patch applied and validation passed: ${validateCommand}` : 'Patch applied.',
      changedLines: changed,
      touched,
    };
  } finally {
    try { unlinkSync(patchPath); } catch { /* ignore cleanup failures */ }
  }
}

function resolveAutopatchPolicy(profile = 'balanced', overrides = {}) {
  const normalized = String(profile || 'balanced').trim().toLowerCase();
  const presets = {
    strict: { maxLines: 4, maxAttempts: 1, minConfidence: 0.8 },
    balanced: { maxLines: 8, maxAttempts: 2, minConfidence: 0.65 },
    aggressive: { maxLines: 20, maxAttempts: 4, minConfidence: 0.5 },
  };
  const base = presets[normalized] || presets.balanced;
  return {
    profile: presets[normalized] ? normalized : 'balanced',
    maxLines: Number.isFinite(Number(overrides.maxLines)) ? Number(overrides.maxLines) : base.maxLines,
    maxAttempts: Number.isFinite(Number(overrides.maxAttempts)) ? Number(overrides.maxAttempts) : base.maxAttempts,
    minConfidence: Number.isFinite(Number(overrides.minConfidence)) ? Number(overrides.minConfidence) : base.minConfidence,
  };
}

function loadKnownFromBaselineRef(baselineRef) {
  if (!baselineRef) return new Set();
  const result = spawnSync('git', ['show', `${baselineRef}:.errpilot/runtime-store.json`], { encoding: 'utf8', timeout: 5000 });
  if (result.status !== 0 || !result.stdout) return new Set();
  try {
    const parsed = JSON.parse(result.stdout);
    const keys = Object.keys(parsed?.clusters || {});
    return new Set(keys);
  } catch {
    return new Set();
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function applyAiSemanticGrouping(events = [], options = {}) {
  const max = Math.max(1, Number(options.aiGroupMaxEvents || 6));
  const out = [];
  for (let i = 0; i < events.length; i += 1) {
    const event = { ...events[i] };
    if (i < max) {
      try {
        const analysis = await analyzeErrorDetailed(event.block || event.message || '', {
          ...options,
          noSpinner: true,
        });
        const sections = parseStructuredResponse(analysis.raw || '');
        const root = (sections.why_happened || sections.what_happened || '').split('\n')[0].trim();
        const fix = (sections.how_to_fix || '').split('\n')[0].trim();
        if (root) event.rootCause = root;
        if (fix) event.suggestion = fix;
      } catch {
        // Keep heuristic fallback when provider enrichment fails.
      }
    }
    out.push(event);
  }
  return out;
}

function cliFlagProvided(name) {
  return process.argv.includes(`--${name}`) || process.argv.includes(`--no-${name}`);
}

function getSemanticThresholds(options = {}) {
  const threshold = (flag, configKey, fallback) => {
    const raw = cliFlagProvided(flag) ? options[flag.replace(/-([a-z])/g, (_, ch) => ch.toUpperCase())] : getConfig(configKey);
    const num = Number(raw);
    return Number.isFinite(num) ? num : fallback;
  };
  return {
    semanticMergeThreshold: threshold('semantic-merge-threshold', 'pilotSemanticMergeThreshold', 0.74),
    lexicalMergeThreshold: threshold('semantic-lexical-threshold', 'pilotSemanticLexicalThreshold', 0.62),
    embeddingMergeThreshold: threshold('semantic-embedding-threshold', 'pilotSemanticEmbeddingThreshold', 0.84),
    cacheTtlHours: threshold('embedding-cache-ttl-hours', 'pilotEmbeddingCacheTtlHours', 24),
    cacheMax: threshold('embedding-cache-max', 'pilotEmbeddingCacheMax', 400),
    embeddingModel: options.embeddingModel || getConfig('pilotEmbeddingModel') || '',
    providerEmbeddings: cliFlagProvided('provider-embeddings')
      ? options.providerEmbeddings !== false
      : Boolean(getConfig('pilotProviderEmbeddings')),
  };
}

async function enrichSemanticEvents(events = [], options = {}, workspaceRoot = process.cwd()) {
  if (!options.aiGroup || !Array.isArray(events) || events.length === 0) return events;
  const providerConfig = resolveProviderConfig(options);
  const thresholds = getSemanticThresholds(options);
  return enrichRuntimeEventsEmbeddings(events, {
    workspaceRoot,
    providerConfig,
    embeddingModel: thresholds.embeddingModel,
    cacheTtlHours: thresholds.cacheTtlHours,
    cacheMax: thresholds.cacheMax,
    providerEmbeddings: thresholds.providerEmbeddings,
    semanticMergeThreshold: thresholds.semanticMergeThreshold,
    lexicalMergeThreshold: thresholds.lexicalMergeThreshold,
    embeddingMergeThreshold: thresholds.embeddingMergeThreshold,
  });
}

function buildSemanticIngestOptions(options = {}) {
  const thresholds = getSemanticThresholds(options);
  return {
    groupingMode: options.aiGroup ? 'semantic' : 'signature',
    semantic: {
      semanticMergeThreshold: thresholds.semanticMergeThreshold,
      lexicalMergeThreshold: thresholds.lexicalMergeThreshold,
      embeddingMergeThreshold: thresholds.embeddingMergeThreshold,
    },
  };
}

function buildAdapterCommand(adapter, target, tailLines = 500, follow = false) {
  const lines = Math.max(1, Number(tailLines || 500));
  if (adapter === 'docker') {
    if (!target) throw new Error('docker adapter requires target container name/id.');
    if (!commandExists('docker')) throw new Error('docker command not found in PATH.');
    const args = ['logs', '--tail', String(lines)];
    if (follow) args.push('-f');
    args.push(target);
    return { cmd: 'docker', args };
  }
  if (adapter === 'journal') {
    if (!commandExists('journalctl')) throw new Error('journalctl command not found in PATH.');
    const args = ['-n', String(lines), '--no-pager'];
    if (follow) args.push('-f');
    if (target) args.push('-u', target);
    return { cmd: 'journalctl', args };
  }
  if (adapter === 'k8s') {
    if (!target) throw new Error('k8s adapter requires target pod or namespace/pod.');
    if (!commandExists('kubectl')) throw new Error('kubectl command not found in PATH.');
    const [nsMaybe, podMaybe] = String(target).split('/');
    const pod = podMaybe ? podMaybe : nsMaybe;
    const namespace = podMaybe ? nsMaybe : '';
    const args = ['logs', '--tail', String(lines)];
    if (follow) args.push('-f');
    args.push(pod);
    if (namespace) args.push('-n', namespace);
    return { cmd: 'kubectl', args };
  }
  throw new Error(`Unknown adapter: ${adapter}`);
}

function commandExists(cmd) {
  const lookup = process.platform === 'win32' ? 'where' : 'which';
  const run = spawnSync(lookup, [cmd], { encoding: 'utf8' });
  return run.status === 0 && Boolean(String(run.stdout || '').trim());
}

function listWorkspaceProcessCandidates(workspaceRoot = process.cwd(), limit = 30) {
  const root = path.resolve(workspaceRoot || process.cwd());
  if (process.platform === 'win32') {
    const shell = commandExists('pwsh') ? 'pwsh' : (commandExists('powershell') ? 'powershell' : '');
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
    const run = spawnSync(shell, ['-NoProfile', '-Command', script], { encoding: 'utf8' });
    if (run.status !== 0) return [];
    const rootNorm = root.replace(/\//g, '\\').toLowerCase();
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
      .filter(Boolean)
      .filter((item) => item.pid && item.command)
      .filter((item) => String(item.command || '').replace(/\//g, '\\').toLowerCase().includes(rootNorm))
      .filter((item) => !/errpilot(\.js)?\b/i.test(item.command))
      .sort((a, b) => b.pid - a.pid)
      .slice(0, Math.max(1, Number(limit) || 30));
  }
  const run = spawnSync('ps', ['-ax', '-o', 'pid=,command='], { encoding: 'utf8' });
  if (run.status !== 0) return [];
  const rows = String(run.stdout || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.match(/^(\d+)\s+(.+)$/);
      if (!parts) return null;
      return { pid: Number(parts[1]), command: parts[2] };
    })
    .filter(Boolean)
    .filter((item) => item.pid && item.command)
    .filter((item) => item.command.includes(root))
    .filter((item) => !/errpilot(\.js)?\b/.test(item.command))
    .sort((a, b) => b.pid - a.pid)
    .slice(0, Math.max(1, Number(limit) || 30));
  return rows;
}

function buildAttachCommand(pid, { tailLines = 200 } = {}) {
  const platform = process.platform;
  if (platform === 'linux' && commandExists('journalctl')) {
    return {
      cmd: 'journalctl',
      args: ['-n', String(Math.max(1, Number(tailLines) || 200)), '-f', '--no-pager', `_PID=${pid}`],
      label: 'journald',
    };
  }
  if (platform === 'darwin' && commandExists('log')) {
    return {
      cmd: 'log',
      args: ['stream', '--style', 'compact', '--process', String(pid), '--level', 'debug'],
      label: 'macos-log',
    };
  }
  if (platform === 'win32' && (commandExists('powershell') || commandExists('pwsh'))) {
    const shell = commandExists('pwsh') ? 'pwsh' : 'powershell';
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

function parsePilotSourceDescriptor(value = '') {
  const text = String(value || '').trim();
  if (!text) return null;
  if (text.startsWith('docker://')) return { kind: 'adapter', adapter: 'docker', target: text.slice('docker://'.length), source: text };
  if (text.startsWith('k8s://')) return { kind: 'adapter', adapter: 'k8s', target: text.slice('k8s://'.length), source: text };
  if (text.startsWith('journal://')) return { kind: 'adapter', adapter: 'journal', target: text.slice('journal://'.length), source: text };
  return { kind: 'file', path: text, source: text };
}

function listWorkspaceRuntimeEvents(workspaceRoot = process.cwd(), limit = 5000) {
  const events = getRuntimeEvents({ workspaceRoot, limit: Math.max(50, Number(limit) || 5000) });
  return [...events].reverse();
}

function findIncidentEventById(incidentId, workspaceRoot = process.cwd()) {
  const pool = listWorkspaceRuntimeEvents(workspaceRoot, 5000);
  return pool.find((item) => item.id === incidentId) || null;
}

function summarizeSpikeWindows(events = []) {
  const byHour = new Map();
  for (const event of events) {
    const ts = String(event.ts || '');
    const bucket = ts.length >= 13 ? `${ts.slice(0, 13)}:00:00Z` : 'unknown';
    byHour.set(bucket, (byHour.get(bucket) || 0) + 1);
  }
  const windows = [...byHour.entries()].map(([hour, count]) => ({ hour, count })).sort((a, b) => b.count - a.count);
  if (!windows.length) return [];
  const avg = windows.reduce((acc, item) => acc + item.count, 0) / windows.length;
  return windows.filter((item) => item.count >= Math.max(2, Math.ceil(avg * 1.8))).slice(0, 5);
}

function buildIncidentScope(target, allEvents = []) {
  if (!target) {
    return { related: [], firstSeen: '', lastSeen: '' };
  }
  const semanticKey = buildSemanticClusterKey(target.rootCause || target.message || target.block || '');
  const related = (Array.isArray(allEvents) ? allEvents : []).filter((item) => (
    item.id === target.id
    || item.fingerprint === target.fingerprint
    || buildSemanticClusterKey(item.rootCause || item.message || item.block || '') === semanticKey
  ));
  const ordered = [...related].sort((a, b) => String(a.ts || '').localeCompare(String(b.ts || '')));
  const firstSeen = ordered[0]?.ts || target.ts || '';
  const lastSeen = ordered[ordered.length - 1]?.ts || target.ts || '';
  return { related: ordered, firstSeen, lastSeen };
}

function collectDeployHints({ firstSeen, lastSeen }) {
  if (!firstSeen && !lastSeen) return [];
  const args = ['log', '--pretty=format:%h|%ad|%s', '--date=iso'];
  if (firstSeen) args.push(`--since=${firstSeen}`);
  if (lastSeen) args.push(`--until=${lastSeen}`);
  args.push('-n', '6');
  const run = spawnSync('git', args, { encoding: 'utf8', timeout: 5000 });
  if (run.status !== 0 || !run.stdout.trim()) return [];
  return run.stdout
    .split('\n')
    .map((line) => {
      const [sha = '', ts = '', ...rest] = line.split('|');
      const subject = rest.join('|').trim();
      return { sha: sha.trim(), ts: ts.trim(), subject };
    })
    .filter((item) => item.sha && item.subject);
}

function buildIncidentTimeline(incidentId, workspaceRoot = process.cwd(), {
  sloTarget = 99.9,
  sloWindowHours = 24,
} = {}) {
  const target = findIncidentEventById(incidentId, workspaceRoot);
  if (!target) {
    throw new Error(`Incident id not found: ${incidentId}`);
  }
  const allEvents = listWorkspaceRuntimeEvents(workspaceRoot, 5000);
  const scope = buildIncidentScope(target, allEvents);
  const ordered = scope.related;
  const firstSeen = scope.firstSeen;
  const lastSeen = scope.lastSeen;
  const spikes = summarizeSpikeWindows(ordered);
  const locationSet = new Set();
  const sourceSet = new Set();
  const severityRank = { warning: 1, error: 2, critical: 3 };
  let highest = 'warning';
  for (const event of ordered) {
    if (event.location?.file) locationSet.add(String(event.location.file));
    sourceSet.add(String(event.source || 'unknown'));
    if ((severityRank[event.severity] || 0) > (severityRank[highest] || 0)) highest = event.severity;
  }
  const deployHints = collectDeployHints({ firstSeen, lastSeen });
  const impact = computeIncidentImpactScore({
    occurrences: ordered.length,
    highestSeverity: highest,
    spikes,
    blastRadius: { sources: sourceSet.size, files: locationSet.size },
  });
  const slo = computeRuntimeSloSignal(ordered, {
    target: sloTarget,
    windowHours: sloWindowHours,
  });
  return {
    incidentId,
    firstSeen,
    lastSeen,
    occurrences: ordered.length,
    spikes,
    deployHints,
    blastRadius: {
      sources: sourceSet.size,
      files: locationSet.size,
      highestSeverity: highest,
      uniqueSources: [...sourceSet].slice(0, 20),
      touchedFiles: [...locationSet].slice(0, 20),
    },
    rootCause: target.rootCause || '',
    suggestion: target.suggestion || '',
    impact,
    slo,
    target,
  };
}

function buildRollbackPlan(diffBody = '') {
  const files = getTouchedDiffPaths(diffBody || '', {
    command: 'patch',
    mode: 'fix',
    source: 'cli-node',
    record: false,
  });
  return {
    files,
    steps: [
      'Save patch artifact: errpilot patch preview <incident-id> --json > patch-preview.json',
      'Apply patch in a feature branch and validate test/lint gates.',
      'If rollback is needed, reverse the patch with: git apply -R <patch-file>',
      'If branch is dirty, restore only touched files from backup/snapshot.',
    ],
  };
}

function runPatchPreviewVerification({
  diffBody = '',
  verifyCommand = '',
  verifyTimeoutSec = 300,
  workspaceRoot = process.cwd(),
} = {}) {
  const command = String(verifyCommand || '').trim();
  if (!command) {
    return { enabled: false, status: 'skipped', reason: 'No verification command provided.' };
  }
  if (!String(diffBody || '').trim()) {
    return { enabled: true, status: 'skipped', reason: 'No diff body generated for preview.' };
  }

  const timeoutMs = Math.max(1, Math.floor(Number(verifyTimeoutSec) || 300)) * 1000;
  const patchInput = diffBody.endsWith('\n') ? diffBody : `${diffBody}\n`;
  const rollbackState = captureRollbackSnapshot(diffBody, {
    baseDir: workspaceRoot,
    command: 'patch',
    mode: 'fix',
    source: 'cli-node',
  });

  let applyCheck = { ok: false, output: '', status: 'not-run' };
  let validate = { ok: false, output: '', status: 'not-run', exitCode: null };
  try {
    const applyRun = spawnSync('git', ['apply', '--whitespace=nowarn', '-'], {
      cwd: workspaceRoot,
      input: patchInput,
      encoding: 'utf8',
    });
    applyCheck = {
      ok: applyRun.status === 0,
      status: applyRun.status === 0 ? 'ok' : 'failed',
      output: String(applyRun.stderr || applyRun.stdout || '').trim(),
    };
    if (applyRun.status !== 0) {
      return {
        enabled: true,
        status: 'apply-failed',
        verifyCommand: command,
        timeoutSec: Math.floor(timeoutMs / 1000),
        applyCheck,
        validate,
      };
    }

    const validateRun = spawnSync(command, {
      shell: true,
      cwd: workspaceRoot,
      timeout: timeoutMs,
      encoding: 'utf8',
      maxBuffer: 1024 * 1024,
    });
    const timedOut = typeof validateRun.signal === 'string' && validateRun.signal.length > 0;
    const status = timedOut
      ? 'timeout'
      : validateRun.status === 0
        ? 'passed'
        : 'failed';
    validate = {
      ok: validateRun.status === 0 && !timedOut,
      status,
      exitCode: validateRun.status,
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
    restoreRollbackSnapshot(rollbackState, {
      unstage: false,
      command: 'patch',
      mode: 'fix',
      source: 'cli-node',
    });
  }
}

function redactReportText(text = '', { redactEmails = false } = {}) {
  const result = redactText(text, {
    redactEnabled: true,
    redactEmails,
  });
  return result.redacted;
}

function parseUnifiedDiff(diffBody) {
  const lines = diffBody.split('\n');
  const files = [];
  let current = null;
  let currentHunk = null;

  const startFile = (line) => {
    if (current) files.push(current);
    current = { header: [line], hunks: [], path: '' };
    currentHunk = null;
  };

  for (const line of lines) {
    if (line.startsWith('diff --git')) {
      startFile(line);
      continue;
    }
    if (!current && (line.startsWith('--- ') || line.startsWith('+++ '))) {
      startFile('diff --git');
    }
    if (!current) continue;

    if (line.startsWith('@@')) {
      currentHunk = { header: line, lines: [line] };
      current.hunks.push(currentHunk);
      continue;
    }
    if (currentHunk) {
      currentHunk.lines.push(line);
    } else {
      current.header.push(line);
      if (line.startsWith('+++ ')) {
        current.path = line.replace('+++ b/', '').replace('+++ ', '').trim();
      }
    }
  }
  if (current) files.push(current);
  return files;
}

function buildSelectedDiff(files, selected) {
  const output = [];
  files.forEach((file, fileIdx) => {
    const selectedHunks = file.hunks.filter((_, idx) => selected[`${fileIdx}:${idx}`]);
    if (!selectedHunks.length) return;
    output.push(...file.header);
    selectedHunks.forEach(hunk => output.push(...hunk.lines));
  });
  return output.join('\n').trim();
}

async function runFixReviewTui(files) {
  const hunks = [];
  files.forEach((file, fileIdx) => {
    file.hunks.forEach((hunk, hIdx) => {
      const label = `${file.path || 'unknown'} ${hunk.header}`;
      hunks.push({ id: `${fileIdx}:${hIdx}`, label });
    });
  });
  if (!hunks.length) return { apply: false, selected: {} };
  const selected = {};
  hunks.forEach(h => { selected[h.id] = true; });

  const render = (index) => {
    const rows = process.stdout.rows || 24;
    const visible = Math.max(5, rows - 6);
    const start = Math.max(0, Math.min(index - Math.floor(visible / 2), hunks.length - visible));
    const end = Math.min(hunks.length, start + visible);
    const lines = [];
    lines.push('ErrPilot Fix Review (TUI)');
    lines.push('↑/↓ move · space toggle · a toggle all · enter apply · q quit');
    lines.push('—'.repeat(48));
    for (let i = start; i < end; i++) {
      const h = hunks[i];
      const mark = selected[h.id] ? '[x]' : '[ ]';
      const cursor = i === index ? '>' : ' ';
      lines.push(`${cursor} ${mark} ${h.label}`);
    }
    process.stdout.write('\x1b[2J\x1b[0;0H');
    process.stdout.write(lines.join('\n'));
  };

  return new Promise((resolve) => {
    let index = 0;
    const onData = (data) => {
      const key = data.toString('utf8');
      if (key === '\u0003' || key === 'q') {
        cleanup();
        resolve({ apply: false, selected });
        return;
      }
      if (key === '\r') {
        cleanup();
        resolve({ apply: true, selected });
        return;
      }
      if (key === ' ') {
        const id = hunks[index]?.id;
        if (id) selected[id] = !selected[id];
      }
      if (key === 'a') {
        const allSelected = Object.values(selected).every(Boolean);
        hunks.forEach(h => { selected[h.id] = !allSelected; });
      }
      if (key === '\u001b[A') {
        index = Math.max(0, index - 1);
      } else if (key === '\u001b[B') {
        index = Math.min(hunks.length - 1, index + 1);
      }
      render(index);
    };

    const cleanup = () => {
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdin.off('data', onData);
      process.stdout.write('\x1b[2J\x1b[0;0H');
    };

    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', onData);
    render(index);
  });
}

function createStepper(steps) {
  const start = Date.now();
  const spinner = ora({ text: 'Starting...', spinner: 'dots' }).start();
  let index = 0;
  return {
    next(label) {
      index += 1;
      const elapsed = ((Date.now() - start) / 1000).toFixed(1);
      spinner.text = `${index}/${steps} ${label} (${elapsed}s)`;
    },
    stop() {
      spinner.stop();
    },
    fail(message) {
      spinner.fail(message);
    },
  };
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let size = bytes;
  let unit = 0;
  while (size >= 1024 && unit < units.length - 1) {
    size /= 1024;
    unit += 1;
  }
  return `${size.toFixed(size >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function renderFileSummary(files = []) {
  const rows = files.filter(f => !f.missing).map(f => ({
    file: f.file,
    bytes: f.bytes || 0,
  }));
  if (rows.length === 0) return;
  const maxFile = Math.min(60, Math.max(...rows.map(r => r.file.length), 10));
  console.log('');
  console.log(chalk.bold('  📁 Files Included'));
  console.log(chalk.dim('  ─'.repeat(22)));
  rows.slice(0, 20).forEach(r => {
    const name = r.file.length > maxFile ? `${r.file.slice(0, maxFile - 3)}...` : r.file;
    console.log(`  ${name.padEnd(maxFile)}  ${chalk.dim(formatBytes(r.bytes))}`);
  });
  if (rows.length > 20) {
    console.log(chalk.dim(`  … ${rows.length - 20} more`));
  }
}

function summarizeExtensions(files = []) {
  const counts = {};
  for (const file of files) {
    if (!file || !file.file) continue;
    const parts = String(file.file).split('.');
    if (parts.length < 2) continue;
    const ext = parts.pop().toLowerCase();
    counts[ext] = (counts[ext] || 0) + 1;
  }
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (top.length === 0) return 'n/a';
  return top.map(([ext, count]) => `.${ext} (${count})`).join(', ');
}

async function fetchWithTimeout(url, { method = 'GET', headers, body, timeoutMs = 5000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { method, headers, body, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function checkOllama({ host, model, timeoutMs }) {
  const start = Date.now();
  try {
    const response = await fetchWithTimeout(`${host.replace(/\/+$/g, '')}/api/tags`, { timeoutMs });
    if (!response.ok) {
      return { ok: false, message: `HTTP ${response.status}`, latencyMs: Date.now() - start };
    }
    const data = await response.json();
    const models = Array.isArray(data.models) ? data.models.map(m => m.name) : [];
    const hasModel = model ? models.includes(model) : null;
    return { ok: true, hasModel, models, latencyMs: Date.now() - start };
  } catch (err) {
    return { ok: false, message: err.message, latencyMs: Date.now() - start };
  }
}

async function checkOpenAICompat({ baseUrl, apiKey, model, timeoutMs }) {
  if (!baseUrl) return { ok: false, message: 'baseUrl not set' };
  if (!apiKey) return { ok: false, message: 'API key missing' };
  const start = Date.now();
  try {
    const url = `${baseUrl.replace(/\/+$/g, '')}/models`;
    const response = await fetchWithTimeout(url, {
      timeoutMs,
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!response.ok) {
      return { ok: false, message: `HTTP ${response.status}`, latencyMs: Date.now() - start };
    }
    const data = await response.json();
    const list = Array.isArray(data.data) ? data.data.map(m => m.id) : [];
    const hasModel = model ? list.includes(model) : null;
    return { ok: true, hasModel, models: list, latencyMs: Date.now() - start };
  } catch (err) {
    return { ok: false, message: err.message, latencyMs: Date.now() - start };
  }
}

async function checkGoogle({ baseUrl, apiKey, model, timeoutMs }) {
  if (!baseUrl) return { ok: false, message: 'baseUrl not set' };
  if (!apiKey) return { ok: false, message: 'API key missing' };
  const start = Date.now();
  try {
    const url = `${baseUrl.replace(/\/+$/g, '')}/v1beta/models?key=${encodeURIComponent(apiKey)}`;
    const response = await fetchWithTimeout(url, { timeoutMs });
    if (!response.ok) {
      return { ok: false, message: `HTTP ${response.status}`, latencyMs: Date.now() - start };
    }
    const data = await response.json();
    const list = Array.isArray(data.models) ? data.models.map(m => m.name?.split('/').pop()).filter(Boolean) : [];
    const hasModel = model ? list.includes(model) : null;
    return { ok: true, hasModel, models: list, latencyMs: Date.now() - start };
  } catch (err) {
    return { ok: false, message: err.message, latencyMs: Date.now() - start };
  }
}

async function probeOpenAICompat({ baseUrl, apiKey, model, timeoutMs }) {
  if (!baseUrl || !apiKey || !model) return { ok: false, message: 'missing baseUrl/apiKey/model' };
  const start = Date.now();
  try {
    const url = `${baseUrl.replace(/\/+$/g, '')}/chat/completions`;
    const response = await fetchWithTimeout(url, {
      timeoutMs,
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: 'You are a health check.' },
          { role: 'user', content: 'Reply with OK.' },
        ],
        temperature: 0,
        max_tokens: 4,
      }),
    });
    if (!response.ok) {
      return { ok: false, message: `HTTP ${response.status}`, latencyMs: Date.now() - start };
    }
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return { ok: false, message: err.message, latencyMs: Date.now() - start };
  }
}

async function probeAnthropic({ baseUrl, apiKey, model, timeoutMs }) {
  if (!baseUrl || !apiKey || !model) return { ok: false, message: 'missing baseUrl/apiKey/model' };
  const start = Date.now();
  try {
    const url = `${baseUrl.replace(/\/+$/g, '')}/v1/messages`;
    const response = await fetchWithTimeout(url, {
      timeoutMs,
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        max_tokens: 4,
        temperature: 0,
        system: 'You are a health check.',
        messages: [{ role: 'user', content: 'Reply with OK.' }],
      }),
    });
    if (!response.ok) {
      return { ok: false, message: `HTTP ${response.status}`, latencyMs: Date.now() - start };
    }
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return { ok: false, message: err.message, latencyMs: Date.now() - start };
  }
}

async function probeGoogle({ baseUrl, apiKey, model, timeoutMs }) {
  if (!baseUrl || !apiKey || !model) return { ok: false, message: 'missing baseUrl/apiKey/model' };
  const start = Date.now();
  try {
    const url = `${baseUrl.replace(/\/+$/g, '')}/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const response = await fetchWithTimeout(url, {
      timeoutMs,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: 'You are a health check.' }] },
        contents: [{ role: 'user', parts: [{ text: 'Reply with OK.' }] }],
        generationConfig: { temperature: 0, maxOutputTokens: 4 },
      }),
    });
    if (!response.ok) {
      return { ok: false, message: `HTTP ${response.status}`, latencyMs: Date.now() - start };
    }
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return { ok: false, message: err.message, latencyMs: Date.now() - start };
  }
}

async function probeLmStudio({ host, model, timeoutMs }) {
  if (!host || !model) return { ok: false, message: 'missing host/model' };
  const start = Date.now();
  try {
    const url = `${host.replace(/\/+$/g, '')}/api/v1/chat`;
    const response = await fetchWithTimeout(url, {
      timeoutMs,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: 'You are a health check.' },
          { role: 'user', content: 'Reply with OK.' },
        ],
        temperature: 0,
        max_tokens: 4,
        stream: false,
      }),
    });
    if (!response.ok) {
      return { ok: false, message: `HTTP ${response.status}`, latencyMs: Date.now() - start };
    }
    return { ok: true, latencyMs: Date.now() - start };
  } catch (err) {
    return { ok: false, message: err.message, latencyMs: Date.now() - start };
  }
}

// ─── Main Program ────────────────────────────────────────

program
  .name('errpilot')
  .description(`  ✧ Your self-healing runtime incident responder.\n  Pipe runtime signals or pass errors for autonomous triage and guarded fixes.`)
  .addHelpText('afterAll', '\nAliases:\n  ep → errpilot\n')
  .showSuggestionAfterError(true)
  .version(version, '-v, --version')
  .option('-p, --provider <provider>', PROVIDER_OPTION_DESC, undefined)
  .option('-m, --model <model>', 'LLM model name', undefined)
  .option('--api-key <key>', 'Override API key for the selected provider')
  .option('--base-url <url>', 'Override API base URL for the selected provider')
  .option('--provider-fallbacks <provider...>', 'Ordered fallback providers to try if primary fails')
  .option('--provider-auto-fallback', 'Auto-append standard fallback providers')
  .option('--no-provider-auto-fallback', 'Disable automatic provider fallback chain')
  .option('--security', 'Focus on defensive security hardening')
  .option('--quickstart', 'Run self-diagnostic and sample analysis')
  .option('--context <path...>', 'Extra file(s) or project root for context')
  .option('--prompt <name>', 'Force a prompt template name')
  .option('--prompt-top-k <n>', 'Number of runtime prompt templates to include', parseInt)
  .option('--prompt-max-chars <n>', 'Maximum runtime prompt context characters', parseInt)
  .option('--prompt-env <env>', 'Prompt environment: auto, dev, or prod')
  .option('--prompt-custom-paths <path...>', 'Additional prompt template directories/files')
  .option('--mcp', 'Enable MCP tool calling for extra context')
  .option('--no-mcp', 'Disable MCP tool calling for extra context')
  .option('--mcp-timeout-ms <ms>', 'MCP call timeout in milliseconds', parseInt)
  .option('--mcp-max-context-chars <n>', 'Maximum MCP context characters', parseInt)
  .option('--mcp-max-calls <n>', 'Maximum MCP server calls per run', parseInt)
  .option('--mcp-env <env>', 'MCP environment: auto, dev, or prod')
  .option('--mcp-custom-paths <path...>', 'Additional MCP adapter paths')
  .option('--rag', 'Enable local RAG context from indexed docs/code')
  .option('--rag-top-k <n>', 'Number of RAG citations to include', parseInt)
  .option('--rag-max-chars <n>', 'Maximum RAG context characters', parseInt)
  .option('--rag-env <env>', 'RAG environment: auto, dev, or prod')
  .option('--multi-agent', 'Enable parallel triage lanes with consensus merge')
  .option('--triage-env <env>', 'Triage environment: auto, dev, or prod')
  .option('--triage-profile <profile>', 'Triage profile: auto, lean, standard, or deep')
  .option('--telemetry', 'Enable telemetry dispatch for this run')
  .option('--no-telemetry', 'Disable telemetry dispatch for this run')
  .option('--telemetry-endpoint <url>', 'Telemetry endpoint override')
  .option('--telemetry-env <env>', 'Telemetry environment: auto, dev, or prod')
  .option('--telemetry-timeout-ms <ms>', 'Telemetry timeout in milliseconds', parseInt)
  .option('--telemetry-sample-rate <n>', 'Telemetry sample rate (0-1)', parseFloat)
  .option('--telemetry-max-payload-bytes <n>', 'Telemetry max payload bytes', parseInt)
  .option('--no-calibrate-confidence', 'Disable historical confidence calibration')
  .option('--no-skills', 'Disable skills auto-detection context')
  .option('--skills-env <env>', 'Skills environment: auto, dev, or prod')
  .option('--memory', 'Enable memory runtime context from team fix outcomes')
  .option('--no-memory', 'Disable memory runtime context')
  .option('--memory-top-k <n>', 'Number of memory matches to include', parseInt)
  .option('--memory-max-chars <n>', 'Maximum memory context characters', parseInt)
  .option('--memory-env <env>', 'Memory environment: auto, dev, or prod')
  .option('--context-lines <n>', 'Max lines per snippet for context', parseInt)
  .option('--context-max-files <n>', 'Max files to include for context', parseInt)
  .option('--context-max-bytes <bytes>', 'Max file size (bytes) for full context', parseInt)
  .option('--json', 'Output structured JSON')
  .option('--raw', 'Output raw LLM response without formatting')
  .option('--no-cache', 'Disable response cache')
  .option('--cache-ttl <hours>', 'Cache TTL in hours', parseFloat)
  .option('--no-redact', 'Disable secret redaction')
  .option('--redact-emails', 'Redact emails as well')
  .option('--no-color', 'Disable color output')
  .option('--compact', 'Compact output (minimal lines)')
  .option('--no-highlight', 'Disable syntax highlighting')
  .option('--theme <name>', 'Color theme (neon, mono, ocean)')
  .option('--ci', 'Emit CI-native annotations and set exit code')
  .option('--ci-provider <provider>', 'CI emitter override: auto, github, gitlab, azure, teamcity, generic', 'auto')
  .option('--dry-run', 'No-op (for CI smoke checks)')
  .argument('[error...]', 'Error message to analyze')
  .action(async (errorParts, options) => {
    let waveStop = null;
    try {
      if (opt(options, 'dryRun')) return;
      if (options.color === false) {
        chalk.level = 0;
      }
      const customThemes = getConfig('customThemes') || {};
      const customThemesOnly = getConfig('customThemesOnly') || false;
      if (!opt(options, 'theme')) {
        options.theme = getConfig('theme');
      }
      const selfHealEnabled = Boolean(opt(options, 'selfHeal') || getConfig('selfHealEnabled'));
      if (selfHealEnabled) {
        options.apply = false;
        options.applyCheck = false;
        options.autoApplySafe = false;
        options.test = null;
      }

      if (opt(options, 'quickstart')) {
        if (shouldRenderBanner(options)) {
          renderBanner({ theme: opt(options, 'theme'), customThemes, customThemesOnly });
        }
        console.log('🔍 Checking environment...');
        const ollamaOk = await isOllamaAvailable(getConfig('ollamaHost') || 'http://localhost:11434');
        console.log(`  ${ollamaOk ? '✔' : '✖'} Ollama ${ollamaOk ? 'detected' : 'not detected'}`);
        let lmOk = false;
        const lmHost = getConfig('lmstudioHost') || 'http://localhost:1234';
        try {
          const response = await fetch(`${lmHost}/api/v1/models`, { method: 'GET', signal: AbortSignal.timeout(3000) });
          lmOk = response.ok;
        } catch {
          lmOk = false;
        }
        console.log(`  ${lmOk ? '✔' : '✖'} LM Studio ${lmOk ? 'detected' : 'not detected'}`);

        const resolved = resolveProviderConfig({});
        const providerReady = resolved.type === 'ollama'
          ? ollamaOk
          : resolved.type === 'lmstudio'
            ? lmOk
            : Boolean(resolved.apiKey);
        const providerLabel = resolved.provider || resolved.type || 'provider';
        console.log(`  ${providerReady ? '✔' : '✖'} Provider ready: ${providerLabel}`);
        if (!providerReady) {
          formatWarning('Provider is not ready. Configure it before running real analyses.');
          console.log('');
          console.log(chalk.dim('  Try one of:'));
          console.log(chalk.dim('    ollama serve'));
          console.log(chalk.dim('    errpilot config set provider openai'));
          console.log(chalk.dim('    errpilot config set openaiKey sk-...'));
          console.log('');
          exitWithCode(1);
          return;
        }
        const sampleError = [
          'Traceback (most recent call last):',
          '  File \"app.py\", line 4, in <module>',
          '    result = \"Age: \" + 42',
          'TypeError: can only concatenate str (not \"int\") to str',
        ].join('\n');
        console.log('');
        console.log('🧪 Running sample error...');
        console.log(chalk.bold('  🧪 Quickstart Example'));
        console.log(chalk.dim('  ─────────────────────'));
        console.log(chalk.dim(sampleError));
        console.log('');
        if (shouldRenderBanner(options)) {
          waveStop = startWaveAnimation('✧ ErrPilot — Self-Healing Runtime Incident Responder', { theme: opt(options, 'theme'), customThemes, customThemesOnly });
        }
        const result = await analyzeErrorDetailed(sampleError, { ...options, noSpinner: true });
        if (waveStop) waveStop();
        console.log(formatResponse(result.raw, { compact: optFlag(options, 'compact'), highlight: optFlag(options, 'highlight'), language: result.meta.language, theme: opt(options, 'theme'), customThemes, customThemesOnly, stats: result.meta.stats, confidence: result.meta.analysisConfidence, searchSuggestion: result.meta.searchSuggestion }));
        return;
      }

      if (shouldRenderBanner(options)) {
        renderBanner({ theme: opt(options, 'theme'), customThemes, customThemesOnly });
      }
      if (opt(options, 'watch') && opt(options, 'tui')) {
        formatWarning('TUI review is disabled in watch mode.');
        options.tui = false;
      }

      if (options.compact === undefined && isCiRuntime()) {
        options.compact = true;
      }
      if (options.highlight === undefined && isCiRuntime()) {
        options.highlight = false;
      }

      // Priority: piped stdin > argument
      let errorText = await readStdin();

      if (!errorText && errorParts.length > 0) {
        errorText = errorParts.join(' ');
      }

      if (!errorText) {
        console.log('');
        console.log(chalk.bold.white('  ✦ ErrPilot') + chalk.dim(' — Self-Healing Runtime Incident Responder'));
        console.log('');
        console.log(chalk.white('  Usage:'));
        console.log(chalk.cyan('    errpilot "TypeError: unsupported operand type(s)"'));
        console.log(chalk.cyan('    python app.py 2>&1 | errpilot'));
        console.log(chalk.cyan('    errpilot run python app.py'));
        console.log(chalk.cyan('    errpilot check build.log --severity critical'));
        console.log('');
        console.log(chalk.dim('  Run errpilot --help or errpilot -h for more options'));
        console.log('');
        return;
      }

      const ciAdapter = resolveCiMode(options);
      const ciMode = ciAdapter.enabled;
      const contextPaths = Array.isArray(opt(options, 'context')) ? opt(options, 'context') : (opt(options, 'context') ? [opt(options, 'context')] : []);
      const contextInfo = contextPaths.length
        ? await buildContextFromPaths({
          paths: contextPaths,
          baseDir: process.cwd(),
          options: { ...options, contextCommand: 'analyze', contextMode: 'analyze', contextSource: 'cli-node' },
        })
        : null;
      if (shouldRenderBanner(options)) {
        waveStop = startWaveAnimation('✧ ErrPilot — Self-Healing Runtime Incident Responder', { theme: opt(options, 'theme'), customThemes, customThemesOnly });
      }
      const securityNote = opt(options, 'security')
        ? 'Security mode: Focus on defensive security hardening and safe fixes.'
        : '';
      const analysisOptions = {
        ...options,
        ...(waveStop ? { noSpinner: true } : {}),
        ...(contextInfo ? { extraContext: `${contextInfo.contextText}${securityNote ? `\n\n${securityNote}` : ''}` } : (securityNote ? { extraContext: securityNote } : {})),
      };

      if (optFlag(options, 'json') || opt(options, 'raw')) {
        const result = await analyzeErrorDetailed(errorText, analysisOptions);
        if (waveStop) waveStop();
        if (opt(options, 'raw')) {
          console.log(result.raw);
        } else {
          console.log(formatJsonResponse(result.raw, result.meta));
        }
        if (ciMode) {
          const sections = parseStructuredResponse(result.raw);
          const location = extractLocation(errorText);
          const title = sections.error_detected || 'Error detected';
          const detail = (sections.what_happened || '').split('\n')[0].trim();
          const message = detail ? `${title} — ${detail}` : title;
          console.error(buildAnnotation({ level: 'error', message, provider: ciAdapter.provider, ...location }));
          process.exitCode = 1;
        }
      } else {
        const result = await analyzeErrorDetailed(errorText, analysisOptions);
        if (waveStop) waveStop();
        if (ciMode) {
          const sections = parseStructuredResponse(result.raw);
          const location = extractLocation(errorText);
          const title = sections.error_detected || 'Error detected';
            const detail = (sections.what_happened || '').split('\n')[0].trim();
          const message = detail ? `${title} — ${detail}` : title;
          console.log(buildAnnotation({ level: 'error', message, provider: ciAdapter.provider, ...location }));
          process.exitCode = 1;
        } else {
          console.log(formatResponse(result.raw, { compact: optFlag(options, 'compact'), highlight: optFlag(options, 'highlight'), language: result.meta.language, theme: opt(options, 'theme'), customThemes, customThemesOnly, stats: result.meta.stats, confidence: result.meta.analysisConfidence, searchSuggestion: result.meta.searchSuggestion }));
      }
      }

    } catch (error) {
      if (waveStop) waveStop();
      formatError(error.message);
      exitWithCode(1);
    }
  });

// ─── Fix Command ─────────────────────────────────────────

const fixCmd = program
  .command('fix')
  .description('Generate patched code and diff from an error log or project context')
  .argument('[logFile]', 'Error log file')
  .option('--log <file>', 'Error log file (defaults to positional logFile)')
  .option('--incident-id <id>', 'Use runtime incident/event id from pilot store as fix input')
  .option('--stdin', 'Read error log from stdin')
  .option('--block <index>', 'Which error block to use (0-based)', parseInt)
  .option('--max-blocks <n>', 'Max error blocks to detect', parseInt)
  .option('--max-lines-per-block <n>', 'Max lines per error block', parseInt)
  .option('--context-lines <n>', 'Context lines around the error line', parseInt)
  .option('--prompt <name>', 'Force a prompt template name')
  .option('--prompt-top-k <n>', 'Number of runtime prompt templates to include', parseInt)
  .option('--prompt-max-chars <n>', 'Maximum runtime prompt context characters', parseInt)
  .option('--prompt-env <env>', 'Prompt environment: auto, dev, or prod')
  .option('--prompt-custom-paths <path...>', 'Additional prompt template directories/files')
  .option('--mcp', 'Enable MCP tool calling for extra context')
  .option('--no-mcp', 'Disable MCP tool calling for extra context')
  .option('--mcp-timeout-ms <ms>', 'MCP call timeout in milliseconds', parseInt)
  .option('--mcp-max-context-chars <n>', 'Maximum MCP context characters', parseInt)
  .option('--mcp-max-calls <n>', 'Maximum MCP server calls per run', parseInt)
  .option('--mcp-env <env>', 'MCP environment: auto, dev, or prod')
  .option('--mcp-custom-paths <path...>', 'Additional MCP adapter paths')
  .option('--rag', 'Enable local RAG context from indexed docs/code')
  .option('--rag-top-k <n>', 'Number of RAG citations to include', parseInt)
  .option('--rag-max-chars <n>', 'Maximum RAG context characters', parseInt)
  .option('--rag-env <env>', 'RAG environment: auto, dev, or prod')
  .option('--multi-agent', 'Enable parallel triage lanes with consensus merge')
  .option('--triage-env <env>', 'Triage environment: auto, dev, or prod')
  .option('--triage-profile <profile>', 'Triage profile: auto, lean, standard, or deep')
  .option('--telemetry', 'Enable telemetry dispatch for this run')
  .option('--no-telemetry', 'Disable telemetry dispatch for this run')
  .option('--telemetry-endpoint <url>', 'Telemetry endpoint override')
  .option('--telemetry-env <env>', 'Telemetry environment: auto, dev, or prod')
  .option('--telemetry-timeout-ms <ms>', 'Telemetry timeout in milliseconds', parseInt)
  .option('--telemetry-sample-rate <n>', 'Telemetry sample rate (0-1)', parseFloat)
  .option('--telemetry-max-payload-bytes <n>', 'Telemetry max payload bytes', parseInt)
  .option('--no-calibrate-confidence', 'Disable historical confidence calibration')
  .option('--no-skills', 'Disable skills auto-detection context')
  .option('--skills-env <env>', 'Skills environment: auto, dev, or prod')
  .option('--memory', 'Enable memory runtime context from team fix outcomes')
  .option('--no-memory', 'Disable memory runtime context')
  .option('--memory-top-k <n>', 'Number of memory matches to include', parseInt)
  .option('--memory-max-chars <n>', 'Maximum memory context characters', parseInt)
  .option('--memory-env <env>', 'Memory environment: auto, dev, or prod')
  .option('--max-files <n>', 'Max files to include for patching', parseInt)
  .option('--max-file-bytes <bytes>', 'Max file size for full context', parseInt)
  .option('--full-file', 'Always include full file content')
  .option('--snippet', 'Always include snippets only')
  .option('--include <path...>', 'Extra files to include as context')
  .option('--out <file>', 'Write output to a file')
  .option('--diff-only', 'Only output the diff section')
  .option('--code-only', 'Only output patched code section')
  .option('--apply', 'Apply the diff to the working tree')
  .option('--apply-check', 'Validate the diff applies cleanly without changes')
  .option('--apply-stage', 'Auto-stage changes after applying the diff')
  .option('--apply-backup [file]', 'Save diff to a file before applying')
  .option('--apply-rollback', 'Revert applied changes if tests fail')
  .option('--tui', 'Interactive full-screen fix review (select hunks, apply)')
  .option('--test <command...>', 'Run tests after patch generation')
  .option('--watch', 'Watch log file and re-run fix on changes')
  .option('--watch-interval <ms>', 'Polling interval for watch mode', parseInt, 1000)
  .option('--auto-apply-safe', 'Auto-apply tiny diffs safely')
  .option('--auto-apply-max-lines <n>', 'Max changed lines for safe auto-apply', parseInt, 6)
  .option('--self-heal', 'Run iterative apply+validate loop with rollback between attempts')
  .option('--auto-iterate', 'Alias for --self-heal')
  .option('--max-attempts <n>', 'Max self-heal attempts', parseInt)
  .option('--validate <command>', 'Validation command for self-heal (example: npm test)')
  .option('--policy', 'Run governance policy checks on generated diff before apply')
  .option('--policy-max-line <n>', 'Policy style max line length', parseInt)
  .option('--stream-commentary', 'Stream hunk commentary and risk hotspots while rendering diff intelligence')
  .option('--json', 'Output structured JSON')
  .option('--raw', 'Output raw LLM response without formatting')
  .option('--no-cache', 'Disable response cache')
  .option('--cache-ttl <hours>', 'Cache TTL in hours', parseFloat)
  .option('--no-redact', 'Disable secret redaction')
  .option('--redact-emails', 'Redact emails as well')
  .option('--no-color', 'Disable color output')
  .option('--compact', 'Compact output (minimal lines)')
  .option('--no-highlight', 'Disable syntax highlighting')
  .option('--theme <name>', 'Color theme (neon, mono, ocean)')
  .option('--debug', 'Show debug metadata in output')
  .option('--provider <provider>', PROVIDER_OPTION_DESC, undefined)
  .option('--model <model>', 'LLM model name', undefined)
  .option('--api-key <key>', 'Override API key for the selected provider')
  .option('--base-url <url>', 'Override API base URL for the selected provider')
  .option('--provider-fallbacks <provider...>', 'Ordered fallback providers to try if primary fails')
  .option('--provider-auto-fallback', 'Auto-append standard fallback providers')
  .option('--no-provider-auto-fallback', 'Disable automatic provider fallback chain')
  .option('--dry-run', 'No-op (for CI smoke checks)')
  .action(async (logFileArg, options) => {
    try {
      if (opt(options, 'dryRun')) return;
      if (opt(options, 'tui') && (!process.stdin.isTTY || !process.stdout.isTTY)) {
        formatWarning('TUI review requires a TTY. Falling back to standard output.');
        options.tui = false;
      }
      if (options.color === false) {
        chalk.level = 0;
      }
      const customThemes = getConfig('customThemes') || {};
      const customThemesOnly = getConfig('customThemesOnly') || false;
      if (!opt(options, 'theme')) {
        options.theme = getConfig('theme');
      }
      if (shouldRenderBanner(options)) {
        renderBanner({ theme: opt(options, 'theme'), customThemes, customThemesOnly });
      }
      const selfHealEnabled = Boolean(opt(options, 'selfHeal') || opt(options, 'autoIterate') || getConfig('selfHealEnabled'));
      if (selfHealEnabled) {
        options.selfHeal = true;
      }
      if (opt(options, 'tui') && (optFlag(options, 'json') || opt(options, 'raw'))) {
        formatWarning('TUI review is disabled with --json/--raw output.');
        options.tui = false;
      }

      const countChangedLines = (diffBody) => diffBody.split('\n').filter(line => {
        if (line.startsWith('+++') || line.startsWith('---')) return false;
        if (line.startsWith('@@') || line.startsWith('diff --git') || line.startsWith('index ')) return false;
        return line.startsWith('+') || line.startsWith('-');
      }).length;

      const applyDiffBody = (diffBody, applyOptions) => {
        const patchPath = path.join(tmpdir(), `errpilot-fix-${Date.now()}.patch`);
        writeFileSync(patchPath, diffBody.endsWith('\n') ? diffBody : `${diffBody}\n`, 'utf8');
        if (applyOptions.applyBackup !== undefined) {
          const backupPath = applyOptions.applyBackup === true || applyOptions.applyBackup === ''
            ? path.join(process.cwd(), `errpilot-fix-${Date.now()}.patch`)
            : String(applyOptions.applyBackup);
          writeFileSync(backupPath, diffBody.endsWith('\n') ? diffBody : `${diffBody}\n`, 'utf8');
          formatSuccess(`Saved patch backup to ${backupPath}`);
        }
          const rollbackSnapshot = applyOptions.applyCheck
          ? null
          : captureRollbackSnapshot(diffBody, process.cwd(), {
            command: applyOptions.rollbackCommand || 'fix',
            mode: applyOptions.rollbackMode || 'fix',
            source: applyOptions.rollbackSource || 'cli-node',
          });
        const touchedPaths = getTouchedDiffPaths(diffBody, {
          command: applyOptions.rollbackCommand || 'fix',
          mode: applyOptions.rollbackMode || 'fix',
          source: applyOptions.rollbackSource || 'cli-node',
          record: false,
        });
        const applyArgs = applyOptions.applyCheck ? ['apply', '--check', patchPath] : ['apply', patchPath];
        const applyResult = spawnSync('git', applyArgs, { encoding: 'utf8' });
        if (applyResult.status !== 0) {
          const err = applyResult.stderr || applyResult.stdout || 'git apply failed';
          throw new Error(err.trim());
        }
        if (applyOptions.applyCheck) {
          formatSuccess('Diff applies cleanly (check only).');
        } else {
          formatSuccess('Diff applied to working tree.');
          if (applyOptions.applyStage) {
            const stageArgs = touchedPaths.length > 0 ? ['add', '--', ...touchedPaths] : ['add', '-A'];
            const stageResult = spawnSync('git', stageArgs, { encoding: 'utf8' });
            if (stageResult.status !== 0) {
              const err = stageResult.stderr || stageResult.stdout || 'git add failed';
              throw new Error(err.trim());
            }
            formatSuccess('Changes staged.');
          }
          return rollbackSnapshot;
        }
        return null;
      };

      const runFixOnce = async (logText, tag = 'fix') => {
        if (!logText || !logText.trim()) {
          throw new Error('Error log is empty.');
        }

        const { errorBlock, contextText } = await buildFixContext({
          logText,
          baseDir: process.cwd(),
          options,
        });

        const analysisOptions = {
          ...options,
          extraContext: contextText,
          customThemes,
          customThemesOnly,
        };

        const result = await analyzeFixDetailed(errorBlock, analysisOptions);
        let output = '';

        // File contents pulled for context may contain secrets; keep machine
        // and file output redacted when redaction is enabled.
        const applyOutputRedaction = opt(options, 'redact') !== false && getConfig('redact') !== false;
        const redactOutput = (text) => (applyOutputRedaction ? redactText(String(text)).redacted : String(text));

        if (opt(options, 'raw')) {
          output = redactOutput(result.raw);
        } else if (optFlag(options, 'json')) {
          output = redactOutput(formatFixJsonResponse(result.raw, result.meta));
        } else if (opt(options, 'diffOnly') || opt(options, 'codeOnly')) {
          if (opt(options, 'diffOnly')) {
            output = redactOutput(extractDiff(result.raw) || result.formatted);
          } else if (opt(options, 'codeOnly')) {
            output = redactOutput(extractPatchedFiles(result.raw) || result.formatted);
          } else {
            output = redactOutput(result.formatted);
          }
        } else {
          output = redactOutput(result.formatted);
        }

        const diffSection = extractDiff(result.raw);
        const diffBody = diffSection ? diffBodyFromSection(diffSection) : null;
        const policyEnabled = opt(options, 'policy') ?? getConfig('policyEnabled');
        const policyMaxLine = Number(opt(options, 'policyMaxLine') || getConfig('policyMaxLineLength') || 140);
        const policyReport = (policyEnabled && diffBody)
          ? runPolicyChecks(diffBody, { maxLineLength: policyMaxLine })
          : { summary: { total: 0, high: 0, medium: 0, low: 0, approvedAutofixes: [] }, violations: [] };
        const diffIntel = diffBody ? buildDiffIntelligence(diffBody) : { summary: { totalHunks: 0, highRisk: 0, mediumRisk: 0, lowRisk: 0 }, hunks: [], hotspots: [] };
        result.meta.policy = policyReport;
        result.meta.diffIntelligence = diffIntel;

        if (opt(options, 'out')) {
          if (optFlag(options, 'json')) {
            output = formatFixJsonResponse(result.raw, result.meta);
          }
          writeFileSync(opt(options, 'out'), output, 'utf8');
          formatSuccess(`Wrote fix output to ${opt(options, 'out')}`);
        } else {
          if (tag === 'watch') {
            console.log(chalk.hex('#94a3b8')(`\n— Live Fix @ ${new Date().toLocaleTimeString()} —`));
          }
          console.log(output);
          if (policyReport.summary.total > 0) {
            console.log(chalk.bold('\n🛡 Policy Guardrails'));
            console.log(`  Violations: ${policyReport.summary.total} (high ${policyReport.summary.high}, medium ${policyReport.summary.medium}, low ${policyReport.summary.low})`);
            policyReport.violations.slice(0, 8).forEach((violation) => {
              console.log(`  - [${violation.severity}] ${violation.id} @ ${violation.filePath}`);
              console.log(`    ${violation.message} -> ${violation.suggestion}`);
            });
          }
          if (opt(options, 'streamCommentary') || getConfig('streamDiffIntelligence')) {
            await streamDiffCommentary(diffBody || '', {
              onChunk: (chunk) => {
                console.log(chunk);
              },
              delayMs: 20,
            });
          } else if (diffIntel.summary.totalHunks > 0) {
            console.log(chalk.bold('\n🧠 Diff Intelligence'));
            console.log(`  Hunks: ${diffIntel.summary.totalHunks}, high-risk: ${diffIntel.summary.highRisk}, medium-risk: ${diffIntel.summary.mediumRisk}`);
          }
          if (Array.isArray(result?.meta?.similarFixes) && result.meta.similarFixes.length > 0) {
            console.log(chalk.bold('\n📚 Similar Past Fixes'));
            result.meta.similarFixes.slice(0, 5).forEach((item, idx) => {
              console.log(`  ${idx + 1}. ${item.signature || '(no signature)'} [${item.outcome}] score=${item.score}`);
              if (item.summary) console.log(`     ${item.summary.slice(0, 120)}`);
            });
          }
        }

        let handledByTui = false;
        let applied = false;
        let rollbackSnapshot = null;
        if (opt(options, 'tui') && diffBody) {
          const files = parseUnifiedDiff(diffBody);
          const { apply, selected } = await runFixReviewTui(files);
          handledByTui = true;
          if (apply) {
            const selectedDiff = buildSelectedDiff(files, selected);
            if (!selectedDiff) {
              formatWarning('No hunks selected.');
            } else {
              rollbackSnapshot = applyDiffBody(selectedDiff, options);
              applied = true;
            }
          } else {
            formatWarning('Fix review canceled.');
          }
        }

        if (!handledByTui && (opt(options, 'apply') || opt(options, 'applyCheck')) && diffBody) {
          if (!diffBody.trim()) {
            throw new Error('Diff section is empty.');
          }
          if (policyReport.summary.high > 0) {
            throw new Error('Policy guardrails blocked apply: high-severity violations detected.');
          }
          rollbackSnapshot = applyDiffBody(diffBody, options);
          if (!opt(options, 'applyCheck')) applied = true;
        } else if (!handledByTui && opt(options, 'autoApplySafe') && diffBody) {
          const changedLines = countChangedLines(diffBody);
          if (changedLines <= opt(options, 'autoApplyMaxLines')) {
            formatWarning(`Auto-apply safe: applying tiny diff (${changedLines} changed line${changedLines === 1 ? '' : 's'}).`);
            rollbackSnapshot = applyDiffBody(diffBody, { ...options, applyCheck: false });
            applied = true;
          } else {
            formatWarning(`Auto-apply safe skipped: ${changedLines} changed lines exceeds limit (${opt(options, 'autoApplyMaxLines')}).`);
          }
        }

        if (opt(options, 'test')) {
          if (!applied) {
            formatWarning('Skipping tests: --test requires --apply or --auto-apply-safe.');
          } else {
            const testCmd = Array.isArray(opt(options, 'test')) ? opt(options, 'test').join(' ') : String(opt(options, 'test'));
            console.log(chalk.bold(`  🧪 Running tests: ${testCmd}`));
            const testResult = runCommand(testCmd, { timeoutMs: runCommandTimeoutMs(options) });
            const exitCode = typeof testResult.status === 'number' ? testResult.status : 1;
            const success = exitCode === 0;
            recordFixOutcome({
              command: 'fix',
              language: result?.meta?.language || 'unknown',
              provider: result?.meta?.provider || 'unknown',
              model: result?.meta?.model || 'unknown',
              success,
              score: Number(result?.meta?.analysisConfidence?.score),
              level: String(result?.meta?.analysisConfidence?.level || ''),
              source: 'validate',
            });
            if (exitCode !== 0) {
              if (opt(options, 'applyRollback')) {
                restoreRollbackSnapshot(rollbackSnapshot, {
                  unstage: Boolean(opt(options, 'applyStage')),
                  command: 'fix',
                  mode: 'fix',
                  source: 'cli-node',
                });
                formatWarning('Tests failed; changes rolled back.');
              }
              if (opt(options, 'memory') !== false && isTeamMemoryEnabled()) {
                recordTeamMemory({
                  signature: result?.raw?.slice(0, 120) || '',
                  language: result?.meta?.language || 'unknown',
                  provider: result?.meta?.provider || 'unknown',
                  model: result?.meta?.model || 'unknown',
                  outcome: 'rejected',
                  summary: 'Validation/test failure after apply.',
                  diffPreview: diffBody || '',
                  tags: ['fix', 'failed-validation'],
                });
              }
              process.exitCode = exitCode;
            } else {
              formatSuccess('Tests passed.');
              if (opt(options, 'memory') !== false && isTeamMemoryEnabled()) {
                recordTeamMemory({
                  signature: result?.raw?.slice(0, 120) || '',
                  language: result?.meta?.language || 'unknown',
                  provider: result?.meta?.provider || 'unknown',
                  model: result?.meta?.model || 'unknown',
                  outcome: 'accepted',
                  summary: 'Validation/test passed after apply.',
                  diffPreview: diffBody || '',
                  tags: ['fix', 'accepted'],
                });
              }
            }
          }
        }

        return { result, diffBody };
      };

      const runSelfHealLoop = async (logText) => {
        const attempts = Number(opt(options, 'maxAttempts') || getConfig('selfHealMaxAttempts') || 3);
        const validateCommand = opt(options, 'validate') || getConfig('selfHealValidateCommand');
        if (!validateCommand) {
          throw new Error('Self-heal requires a validation command. Use --validate "<cmd>" or set config selfHealValidateCommand.');
        }
        if (attempts < 1) {
          throw new Error('Self-heal max attempts must be >= 1.');
        }

        let iterativeLog = logText;
        for (let attempt = 1; attempt <= attempts; attempt += 1) {
          formatWarning(`Self-heal attempt ${attempt}/${attempts}`);
          const { result, diffBody } = await runFixOnce(iterativeLog, `self-heal-${attempt}`);
          if (!diffBody || !diffBody.trim()) {
            throw new Error('Self-heal failed: no diff produced by model.');
          }

          const rollbackSnapshot = applyDiffBody(diffBody, {
            ...options,
            applyCheck: false,
            applyStage: false,
            rollbackCommand: 'self-heal',
            rollbackMode: 'fix',
            rollbackSource: 'cli-node',
          });
          const testResult = runCommand(validateCommand, { timeoutMs: runCommandTimeoutMs(options) });
          const success = Number(testResult.status) === 0;
          recordFixOutcome({
            command: 'self-heal',
            language: result?.meta?.language || 'unknown',
            provider: result?.meta?.provider || 'unknown',
            model: result?.meta?.model || 'unknown',
            success,
            score: Number(result?.meta?.analysisConfidence?.score),
            level: String(result?.meta?.analysisConfidence?.level || ''),
            source: 'self-heal',
          });

          if (success) {
            formatSuccess(`Self-heal succeeded on attempt ${attempt}.`);
            if (opt(options, 'memory') !== false && isTeamMemoryEnabled()) {
              recordTeamMemory({
                signature: result?.raw?.slice(0, 120) || '',
                language: result?.meta?.language || 'unknown',
                provider: result?.meta?.provider || 'unknown',
                model: result?.meta?.model || 'unknown',
                outcome: 'accepted',
                summary: `Self-heal succeeded on attempt ${attempt}.`,
                diffPreview: diffBody || '',
                tags: ['self-heal', 'accepted'],
              });
            }
            if (opt(options, 'applyStage')) {
              const touchedPaths = getTouchedDiffPaths(diffBody, {
                command: 'self-heal',
                mode: 'fix',
                source: 'cli-node',
                record: false,
              });
              const stageArgs = touchedPaths.length > 0 ? ['add', '--', ...touchedPaths] : ['add', '-A'];
              const stageResult = spawnSync('git', stageArgs, { encoding: 'utf8' });
              if (stageResult.status !== 0) {
                const err = stageResult.stderr || stageResult.stdout || 'git add failed';
                throw new Error(err.trim());
              }
              formatSuccess('Changes staged.');
            }
            return;
          }

          restoreRollbackSnapshot(rollbackSnapshot, {
            unstage: false,
            command: 'self-heal',
            mode: 'fix',
            source: 'cli-node',
          });
          if (opt(options, 'memory') !== false && isTeamMemoryEnabled()) {
            recordTeamMemory({
              signature: result?.raw?.slice(0, 120) || '',
              language: result?.meta?.language || 'unknown',
              provider: result?.meta?.provider || 'unknown',
              model: result?.meta?.model || 'unknown',
              outcome: 'rejected',
              summary: `Self-heal attempt ${attempt} failed validation.`,
              diffPreview: diffBody || '',
              tags: ['self-heal', 'rejected'],
            });
          }
          formatWarning('Validation failed; rolled back and retrying with failure context.');
          iterativeLog = `${logText}\n\nPrevious attempt failed validation command: ${validateCommand}\nRetry with a safer and more targeted patch.`;
        }

        throw new Error(`Self-heal exhausted ${attempts} attempts without passing validation.`);
      };

      if (opt(options, 'watch')) {
        const logFile = opt(options, 'log') || logFileArg;
        if (!logFile) {
          throw new Error('Watch mode requires a log file path.');
        }
        if (opt(options, 'stdin')) {
          throw new Error('Watch mode cannot be used with --stdin.');
        }
        let lastMtime = 0;
        let lastContentHash = '';
        let running = false;
        let lastDiffHash = '';
        formatSuccess(`Live Fix Mode: watching ${logFile}`);
        const runIfChanged = async () => {
          if (running) return;
          running = true;
          try {
            const statResult = await stat(logFile);
            if (statResult.mtimeMs <= lastMtime) {
              running = false;
              return;
            }
            lastMtime = statResult.mtimeMs;
            const logText = await readFile(logFile, 'utf8');
            // Same-millisecond rewrites and logrotate (identical mtime) can be
            // missed by mtime comparison alone; dedupe on content instead.
            const contentHash = createHash('sha1').update(logText).digest('hex');
            if (contentHash === lastContentHash) {
              running = false;
              return;
            }
            lastContentHash = contentHash;
            const { diffBody } = await runFixOnce(logText, 'watch');
            if (diffBody) {
              const hash = createHash('sha1').update(diffBody).digest('hex');
              if (hash === lastDiffHash) {
                formatWarning('Diff unchanged; skipping apply.');
              } else {
                lastDiffHash = hash;
              }
            }
          } catch (err) {
            formatError(err.message);
          } finally {
            running = false;
          }
        };
        await runIfChanged();
        setInterval(runIfChanged, Number(opt(options, 'watchInterval')) || 1000);
        return;
      }

      let logText = '';
      if (opt(options, 'stdin')) {
        logText = await readStdin();
      } else if (opt(options, 'incidentId')) {
        const workspaceRoot = process.cwd();
        const pool = getRuntimeEvents({ workspaceRoot, limit: 1000 });
        const incidentEvent = pool.find((item) => item.id === opt(options, 'incidentId'));
        if (!incidentEvent?.block) {
          throw new Error(`Incident id not found: ${opt(options, 'incidentId')}`);
        }
        logText = incidentEvent.block;
      } else {
        const logFile = opt(options, 'log') || logFileArg;
        if (!logFile) {
          throw new Error('No log file provided. Use errpilot fix <error.log> or --stdin.');
        }
        try {
          logText = await readFile(logFile, 'utf8');
        } catch {
          const workspaceRoot = process.cwd();
          const pool = getRuntimeEvents({ workspaceRoot, limit: 1000 });
          const incidentEvent = pool.find((item) => item.id === logFile);
          if (!incidentEvent?.block) throw new Error(`Unable to read log file: ${logFile}`);
          logText = incidentEvent.block;
        }
      }

      if (selfHealEnabled) {
        await runSelfHealLoop(logText);
      } else {
        await runFixOnce(logText);
      }
    } catch (error) {
      formatError(error.message);
      exitWithCode(1);
    }
  });

fixCmd
  .command('pwd')
  .description('Analyze a codebase and generate a fix patch from selected files')
  .option('--file <path...>', 'Files to include (repeatable)')
  .option('--dir <path...>', 'Directories to include (repeatable)')
  .option('-d, --discover', 'Auto-discover files under the project root')
  .option('--exclude <path...>', 'Exclude directories or files by name')
  .option('--goal <text>', 'Describe the goal or problem to fix')
  .option('--security', 'Focus on defensive security hardening')
  .option('--max-files <n>', 'Max files to include', parseInt)
  .option('--max-file-bytes <bytes>', 'Max file size for full context', parseInt)
  .option('--context-lines <n>', 'Context lines when snippetting', parseInt)
  .option('--prompt <name>', 'Force a prompt template name')
  .option('--prompt-top-k <n>', 'Number of runtime prompt templates to include', parseInt)
  .option('--prompt-max-chars <n>', 'Maximum runtime prompt context characters', parseInt)
  .option('--prompt-env <env>', 'Prompt environment: auto, dev, or prod')
  .option('--prompt-custom-paths <path...>', 'Additional prompt template directories/files')
  .option('--mcp', 'Enable MCP tool calling for extra context')
  .option('--no-mcp', 'Disable MCP tool calling for extra context')
  .option('--mcp-timeout-ms <ms>', 'MCP call timeout in milliseconds', parseInt)
  .option('--mcp-max-context-chars <n>', 'Maximum MCP context characters', parseInt)
  .option('--mcp-max-calls <n>', 'Maximum MCP server calls per run', parseInt)
  .option('--mcp-env <env>', 'MCP environment: auto, dev, or prod')
  .option('--mcp-custom-paths <path...>', 'Additional MCP adapter paths')
  .option('--rag', 'Enable local RAG context from indexed docs/code')
  .option('--rag-top-k <n>', 'Number of RAG citations to include', parseInt)
  .option('--rag-max-chars <n>', 'Maximum RAG context characters', parseInt)
  .option('--rag-env <env>', 'RAG environment: auto, dev, or prod')
  .option('--multi-agent', 'Enable parallel triage lanes with consensus merge')
  .option('--triage-env <env>', 'Triage environment: auto, dev, or prod')
  .option('--triage-profile <profile>', 'Triage profile: auto, lean, standard, or deep')
  .option('--no-calibrate-confidence', 'Disable historical confidence calibration')
  .option('--no-skills', 'Disable skills auto-detection context')
  .option('--skills-env <env>', 'Skills environment: auto, dev, or prod')
  .option('--memory', 'Enable memory runtime context from team fix outcomes')
  .option('--no-memory', 'Disable memory runtime context')
  .option('--memory-top-k <n>', 'Number of memory matches to include', parseInt)
  .option('--memory-max-chars <n>', 'Maximum memory context characters', parseInt)
  .option('--memory-env <env>', 'Memory environment: auto, dev, or prod')
  .option('--full-file', 'Always include full file content')
  .option('--snippet', 'Always include snippets only')
  .option('--out <file>', 'Write output to a file')
  .option('--diff-only', 'Only output the diff section')
  .option('--code-only', 'Only output patched code section')
  .option('--apply', 'Apply the diff to the working tree')
  .option('--apply-check', 'Validate diff applies cleanly without changes')
  .option('--apply-stage', 'Auto-stage changes after applying the diff')
  .option('--apply-backup [file]', 'Save diff to a file before applying')
  .option('--apply-rollback', 'Revert applied changes if tests fail')
  .option('--test <command...>', 'Run tests after patch generation')
  .option('--json', 'Output structured JSON')
  .option('--raw', 'Output raw LLM response without formatting')
  .option('--no-cache', 'Disable response cache')
  .option('--cache-ttl <hours>', 'Cache TTL in hours', parseFloat)
  .option('--no-redact', 'Disable secret redaction')
  .option('--redact-emails', 'Redact emails as well')
  .option('--no-color', 'Disable color output')
  .option('--compact', 'Compact output (minimal lines)')
  .option('--no-highlight', 'Disable syntax highlighting')
  .option('--theme <name>', 'Color theme (neon, mono, ocean)')
  .option('--provider <provider>', PROVIDER_OPTION_DESC, undefined)
  .option('--model <model>', 'LLM model name', undefined)
  .option('--api-key <key>', 'Override API key for the selected provider')
  .option('--base-url <url>', 'Override API base URL for the selected provider')
  .option('--provider-fallbacks <provider...>', 'Ordered fallback providers to try if primary fails')
  .option('--provider-auto-fallback', 'Auto-append standard fallback providers')
  .option('--no-provider-auto-fallback', 'Disable automatic provider fallback chain')
  .option('--dry-run', 'No-op (for CI smoke checks)')
  .action(async (options) => {
    let steps = null;
    try {
      if (opt(options, 'dryRun')) return;
      steps = createStepper(4);
      if (options.color === false) {
        chalk.level = 0;
      }
      const customThemes = getConfig('customThemes') || {};
      const customThemesOnly = getConfig('customThemesOnly') || false;
      if (!opt(options, 'theme')) {
        options.theme = getConfig('theme');
      }

      const files = opt(options, 'file') || [];
      const dirs = opt(options, 'dir') || [];
      const discover = Boolean(opt(options, 'discover'));

      if (files.length === 0 && dirs.length === 0 && !discover) {
        throw new Error('No files provided. Use --file/--dir or --discover.');
      }

      steps.next('Collecting project context');
      const { contextText, detectionText, files: includedFiles, totalBytes } = await buildPwdContext({
        baseDir: process.cwd(),
        files,
        dirs,
        discover,
        options,
      });

      renderFileSummary(includedFiles);
      if (totalBytes) {
        console.log(chalk.dim(`  Total size: ${formatBytes(totalBytes)}`));
      }

      steps.next('Detecting language');
      const detection = detectLanguage(detectionText || '');
      console.log(chalk.dim(`  Detected language: ${detection.language}`));
      if (detection.framework) {
        console.log(chalk.dim(`  Detected framework: ${detection.framework}`));
      }
      console.log(chalk.dim(`  Top extensions: ${summarizeExtensions(includedFiles)}`));

      const goal = opt(options, 'goal') || 'Review the provided code and fix the most likely bugs and defensive security risks.';
      const goalText = opt(options, 'security')
        ? `${goal}\nFocus on defensive security hardening and safe fixes.`
        : goal;

      steps.next('Analyzing codebase');
      const analysisOptions = {
        ...options,
        extraContext: contextText,
        customThemes,
        customThemesOnly,
        languageHint: detection.language !== 'unknown' ? detection : undefined,
      };

      const result = await analyzeFixDetailed(goalText, analysisOptions);

      steps.next('Preparing output');
      let output = '';

      const applyOutputRedaction = opt(options, 'redact') !== false && getConfig('redact') !== false;
      const redactOutput = (text) => (applyOutputRedaction ? redactText(String(text)) : String(text));
      if (opt(options, 'raw')) {
        output = redactOutput(result.raw);
      } else if (optFlag(options, 'json')) {
        output = redactOutput(formatFixJsonResponse(result.raw, result.meta));
      } else if (opt(options, 'diffOnly') || opt(options, 'codeOnly')) {
        if (opt(options, 'diffOnly')) {
          output = redactOutput(extractDiff(result.raw) || result.formatted);
        } else if (opt(options, 'codeOnly')) {
          output = redactOutput(extractPatchedFiles(result.raw) || result.formatted);
        } else {
          output = redactOutput(result.formatted);
        }
      } else {
        output = redactOutput(result.formatted);
      }

      let rollbackSnapshot = null;
      if (opt(options, 'apply') || opt(options, 'applyCheck')) {
        const diffSection = extractDiff(result.raw);
        if (!diffSection) {
          throw new Error('No diff section found in fix response.');
        }
        const diffLines = diffSection.split('\n');
        const diffBody = diffBodyFromSection(diffLines.join('\n'));
        if (!diffBody) {
          throw new Error('Diff section is empty.');
        }
        const patchPath = path.join(tmpdir(), `errpilot-fix-${Date.now()}.patch`);
        writeFileSync(patchPath, diffBody.endsWith('\n') ? diffBody : `${diffBody}\n`, 'utf8');
        if (opt(options, 'applyBackup') !== undefined) {
          const backupPath = options.applyBackup === true || options.applyBackup === ''
            ? path.join(process.cwd(), `errpilot-fix-${Date.now()}.patch`)
            : String(opt(options, 'applyBackup'));
          writeFileSync(backupPath, diffBody.endsWith('\n') ? diffBody : `${diffBody}\n`, 'utf8');
          formatSuccess(`Saved patch backup to ${backupPath}`);
        }
        rollbackSnapshot = opt(options, 'applyCheck')
          ? null
          : captureRollbackSnapshot(diffBody, process.cwd(), {
            command: 'fix pwd',
            mode: 'fix',
            source: 'cli-node',
          });
        const touchedPaths = getTouchedDiffPaths(diffBody, {
          command: 'fix pwd',
          mode: 'fix',
          source: 'cli-node',
          record: false,
        });
        const applyArgs = opt(options, 'applyCheck') ? ['apply', '--check', patchPath] : ['apply', patchPath];
        const applyResult = spawnSync('git', applyArgs, { encoding: 'utf8' });
        if (applyResult.status !== 0) {
          const err = applyResult.stderr || applyResult.stdout || 'git apply failed';
          throw new Error(err.trim());
        }
        if (opt(options, 'applyCheck')) {
          formatSuccess('Diff applies cleanly (check only).');
        } else {
          formatSuccess('Diff applied to working tree.');
          if (opt(options, 'applyStage')) {
            const stageArgs = touchedPaths.length > 0 ? ['add', '--', ...touchedPaths] : ['add', '-A'];
            const stageResult = spawnSync('git', stageArgs, { encoding: 'utf8' });
            if (stageResult.status !== 0) {
              const err = stageResult.stderr || stageResult.stdout || 'git add failed';
              throw new Error(err.trim());
            }
            formatSuccess('Changes staged.');
          }
        }
      }

      if (opt(options, 'test')) {
        if (!opt(options, 'apply')) {
          formatWarning('Skipping tests: --test requires --apply.');
        } else {
          const testCmd = Array.isArray(opt(options, 'test')) ? opt(options, 'test').join(' ') : String(opt(options, 'test'));
          console.log(chalk.bold(`  🧪 Running tests: ${testCmd}`));
          const testResult = runCommand(testCmd, { timeoutMs: runCommandTimeoutMs(options) });
          const exitCode = typeof testResult.status === 'number' ? testResult.status : 1;
          const success = exitCode === 0;
          recordFixOutcome({
            command: 'fix pwd',
            language: result?.meta?.language || 'unknown',
            provider: result?.meta?.provider || 'unknown',
            model: result?.meta?.model || 'unknown',
            success,
            score: Number(result?.meta?.analysisConfidence?.score),
            level: String(result?.meta?.analysisConfidence?.level || ''),
            source: 'validate',
          });
          if (exitCode !== 0) {
            if (opt(options, 'applyRollback')) {
              restoreRollbackSnapshot(rollbackSnapshot, {
                unstage: Boolean(opt(options, 'applyStage')),
                command: 'fix pwd',
                mode: 'fix',
                source: 'cli-node',
              });
              formatWarning('Tests failed; changes rolled back.');
            }
            process.exitCode = exitCode;
          } else {
            formatSuccess('Tests passed.');
          }
        }
      }

      if (opt(options, 'out')) {
        writeFileSync(opt(options, 'out'), output, 'utf8');
        formatSuccess(`Wrote fix output to ${opt(options, 'out')}`);
      } else {
        console.log(output);
      }
      if (steps) steps.stop();
    } catch (error) {
      if (steps) steps.fail('Fix failed');
      formatError(error.message);
      exitWithCode(1);
    }
  });

fixCmd
  .command('project')
  .description('Analyze the current project and generate a patch from discovered context')
  .option('--goal <text>', 'Describe the goal or problem to fix')
  .option('--security', 'Focus on defensive security hardening')
  .option('--max-files <n>', 'Max files to include', parseInt)
  .option('--max-file-bytes <bytes>', 'Max file size for full context', parseInt)
  .option('--context-lines <n>', 'Context lines when snippetting', parseInt)
  .option('--prompt <name>', 'Force a prompt template name')
  .option('--prompt-top-k <n>', 'Number of runtime prompt templates to include', parseInt)
  .option('--prompt-max-chars <n>', 'Maximum runtime prompt context characters', parseInt)
  .option('--prompt-env <env>', 'Prompt environment: auto, dev, or prod')
  .option('--prompt-custom-paths <path...>', 'Additional prompt template directories/files')
  .option('--mcp', 'Enable MCP tool calling for extra context')
  .option('--no-mcp', 'Disable MCP tool calling for extra context')
  .option('--mcp-timeout-ms <ms>', 'MCP call timeout in milliseconds', parseInt)
  .option('--mcp-max-context-chars <n>', 'Maximum MCP context characters', parseInt)
  .option('--mcp-max-calls <n>', 'Maximum MCP server calls per run', parseInt)
  .option('--mcp-env <env>', 'MCP environment: auto, dev, or prod')
  .option('--mcp-custom-paths <path...>', 'Additional MCP adapter paths')
  .option('--rag', 'Enable local RAG context from indexed docs/code')
  .option('--rag-top-k <n>', 'Number of RAG citations to include', parseInt)
  .option('--rag-max-chars <n>', 'Maximum RAG context characters', parseInt)
  .option('--rag-env <env>', 'RAG environment: auto, dev, or prod')
  .option('--multi-agent', 'Enable parallel triage lanes with consensus merge')
  .option('--triage-env <env>', 'Triage environment: auto, dev, or prod')
  .option('--triage-profile <profile>', 'Triage profile: auto, lean, standard, or deep')
  .option('--no-calibrate-confidence', 'Disable historical confidence calibration')
  .option('--no-skills', 'Disable skills auto-detection context')
  .option('--skills-env <env>', 'Skills environment: auto, dev, or prod')
  .option('--memory', 'Enable memory runtime context from team fix outcomes')
  .option('--no-memory', 'Disable memory runtime context')
  .option('--memory-top-k <n>', 'Number of memory matches to include', parseInt)
  .option('--memory-max-chars <n>', 'Maximum memory context characters', parseInt)
  .option('--memory-env <env>', 'Memory environment: auto, dev, or prod')
  .option('--full-file', 'Always include full file content')
  .option('--snippet', 'Always include snippets only')
  .option('--out <file>', 'Write output to a file')
  .option('--diff-only', 'Only output the diff section')
  .option('--code-only', 'Only output patched code section')
  .option('--apply', 'Apply the diff to the working tree')
  .option('--apply-check', 'Validate diff applies cleanly without changes')
  .option('--apply-stage', 'Auto-stage changes after applying the diff')
  .option('--apply-backup [file]', 'Save diff to a file before applying')
  .option('--apply-rollback', 'Revert applied changes if tests fail')
  .option('--test <command...>', 'Run tests after patch generation')
  .option('--json', 'Output structured JSON')
  .option('--raw', 'Output raw LLM response without formatting')
  .option('--no-cache', 'Disable response cache')
  .option('--cache-ttl <hours>', 'Cache TTL in hours', parseFloat)
  .option('--no-redact', 'Disable secret redaction')
  .option('--redact-emails', 'Redact emails as well')
  .option('--no-color', 'Disable color output')
  .option('--compact', 'Compact output (minimal lines)')
  .option('--no-highlight', 'Disable syntax highlighting')
  .option('--theme <name>', 'Color theme (neon, mono, ocean)')
  .option('--provider <provider>', 'LLM provider', undefined)
  .option('--model <model>', 'LLM model name', undefined)
  .option('--api-key <key>', 'Override API key for the selected provider')
  .option('--base-url <url>', 'Override API base URL for the selected provider')
  .option('--provider-fallbacks <provider...>', 'Ordered fallback providers to try if primary fails')
  .option('--provider-auto-fallback', 'Auto-append standard fallback providers')
  .option('--no-provider-auto-fallback', 'Disable automatic provider fallback chain')
  .option('--dry-run', 'No-op (for CI smoke checks)')
  .action(async (options) => {
    let steps = null;
    try {
      if (opt(options, 'dryRun')) return;
      steps = createStepper(4);
      if (options.color === false) {
        chalk.level = 0;
      }
      const customThemes = getConfig('customThemes') || {};
      const customThemesOnly = getConfig('customThemesOnly') || false;
      if (!opt(options, 'theme')) {
        options.theme = getConfig('theme');
      }

      steps.next('Discovering project files');
      const { contextText, detectionText, files: includedFiles, totalBytes } = await buildPwdContext({
        baseDir: process.cwd(),
        files: [],
        dirs: [],
        discover: true,
        options: { ...options, maxFiles: opt(options, 'maxFiles') || 12 },
      });

      renderFileSummary(includedFiles);
      if (totalBytes) {
        console.log(chalk.dim(`  Total size: ${formatBytes(totalBytes)}`));
      }

      steps.next('Detecting language');
      const detection = detectLanguage(detectionText || '');
      console.log(chalk.dim(`  Detected language: ${detection.language}`));
      if (detection.framework) {
        console.log(chalk.dim(`  Detected framework: ${detection.framework}`));
      }
      console.log(chalk.dim(`  Top extensions: ${summarizeExtensions(includedFiles)}`));

      const goal = opt(options, 'goal') || 'Review the project context, identify likely issues, and propose safe minimal fixes with a unified diff.';
      const goalText = opt(options, 'security')
        ? `${goal}\nFocus on defensive security hardening and safe fixes.`
        : goal;

      steps.next('Analyzing project');
      const analysisOptions = {
        ...options,
        extraContext: contextText,
        customThemes,
        customThemesOnly,
        languageHint: detection.language !== 'unknown' ? detection : undefined,
      };

      const result = await analyzeFixDetailed(goalText, analysisOptions);

      steps.next('Preparing output');
      let output = '';

      const applyOutputRedaction = opt(options, 'redact') !== false && getConfig('redact') !== false;
      const redactOutput = (text) => (applyOutputRedaction ? redactText(String(text)) : String(text));
      if (opt(options, 'raw')) {
        output = redactOutput(result.raw);
      } else if (optFlag(options, 'json')) {
        output = redactOutput(formatFixJsonResponse(result.raw, result.meta));
      } else if (opt(options, 'diffOnly') || opt(options, 'codeOnly')) {
        if (opt(options, 'diffOnly')) {
          output = redactOutput(extractDiff(result.raw) || result.formatted);
        } else if (opt(options, 'codeOnly')) {
          output = redactOutput(extractPatchedFiles(result.raw) || result.formatted);
        } else {
          output = redactOutput(result.formatted);
        }
      } else {
        output = redactOutput(result.formatted);
      }

      let rollbackSnapshot = null;
      if (opt(options, 'apply') || opt(options, 'applyCheck')) {
        const diffSection = extractDiff(result.raw);
        if (!diffSection) {
          throw new Error('No diff section found in fix response.');
        }
        const diffLines = diffSection.split('\n');
        const diffBody = diffBodyFromSection(diffLines.join('\n'));
        if (!diffBody) {
          throw new Error('Diff section is empty.');
        }
        const patchPath = path.join(tmpdir(), `errpilot-fix-project-${Date.now()}.patch`);
        writeFileSync(patchPath, diffBody.endsWith('\n') ? diffBody : `${diffBody}\n`, 'utf8');
        if (opt(options, 'applyBackup') !== undefined) {
          const backupPath = options.applyBackup === true || options.applyBackup === ''
            ? path.join(process.cwd(), `errpilot-fix-project-${Date.now()}.patch`)
            : String(opt(options, 'applyBackup'));
          writeFileSync(backupPath, diffBody.endsWith('\n') ? diffBody : `${diffBody}\n`, 'utf8');
          formatSuccess(`Saved patch backup to ${backupPath}`);
        }
        rollbackSnapshot = opt(options, 'applyCheck')
          ? null
          : captureRollbackSnapshot(diffBody, process.cwd(), {
            command: 'fix project',
            mode: 'fix',
            source: 'cli-node',
          });
        const touchedPaths = getTouchedDiffPaths(diffBody, {
          command: 'fix project',
          mode: 'fix',
          source: 'cli-node',
          record: false,
        });
        const applyArgs = opt(options, 'applyCheck') ? ['apply', '--check', patchPath] : ['apply', patchPath];
        const applyResult = spawnSync('git', applyArgs, { encoding: 'utf8' });
        if (applyResult.status !== 0) {
          const err = applyResult.stderr || applyResult.stdout || 'git apply failed';
          throw new Error(err.trim());
        }
        if (opt(options, 'applyCheck')) {
          formatSuccess('Diff applies cleanly (check only).');
        } else {
          formatSuccess('Diff applied to working tree.');
          if (opt(options, 'applyStage')) {
            const stageArgs = touchedPaths.length > 0 ? ['add', '--', ...touchedPaths] : ['add', '-A'];
            const stageResult = spawnSync('git', stageArgs, { encoding: 'utf8' });
            if (stageResult.status !== 0) {
              const err = stageResult.stderr || stageResult.stdout || 'git add failed';
              throw new Error(err.trim());
            }
            formatSuccess('Changes staged.');
          }
        }
      }

      if (opt(options, 'test')) {
        if (!opt(options, 'apply')) {
          formatWarning('Skipping tests: --test requires --apply.');
        } else {
          const testCmd = Array.isArray(opt(options, 'test')) ? opt(options, 'test').join(' ') : String(opt(options, 'test'));
          console.log(chalk.bold(`  🧪 Running tests: ${testCmd}`));
          const testResult = runCommand(testCmd, { timeoutMs: runCommandTimeoutMs(options) });
          const exitCode = typeof testResult.status === 'number' ? testResult.status : 1;
          const success = exitCode === 0;
          recordFixOutcome({
            command: 'fix project',
            language: result?.meta?.language || 'unknown',
            provider: result?.meta?.provider || 'unknown',
            model: result?.meta?.model || 'unknown',
            success,
            score: Number(result?.meta?.analysisConfidence?.score),
            level: String(result?.meta?.analysisConfidence?.level || ''),
            source: 'validate',
          });
          if (exitCode !== 0) {
            if (opt(options, 'applyRollback')) {
              restoreRollbackSnapshot(rollbackSnapshot, {
                unstage: Boolean(opt(options, 'applyStage')),
                command: 'fix project',
                mode: 'fix',
                source: 'cli-node',
              });
              formatWarning('Tests failed; changes rolled back.');
            }
            process.exitCode = exitCode;
          } else {
            formatSuccess('Tests passed.');
          }
        }
      }

      if (opt(options, 'out')) {
        writeFileSync(opt(options, 'out'), output, 'utf8');
        formatSuccess(`Wrote fix output to ${opt(options, 'out')}`);
      } else {
        console.log(output);
      }
      if (steps) steps.stop();
    } catch (error) {
      if (steps) steps.fail('Fix failed');
      formatError(error.message);
      exitWithCode(1);
    }
  });

// ─── Heal Command ────────────────────────────────────────

program
  .command('heal <logFile>')
  .description('Self-healing fix loop: propose patch, apply, validate, rollback, retry')
  .option('--validate <command>', 'Validation command to run after each apply')
  .option('--max-attempts <n>', 'Max self-heal attempts', parseInt)
  .option('--provider <provider>', 'LLM provider')
  .option('--model <model>', 'LLM model')
  .option('--api-key <key>', 'Override API key')
  .option('--base-url <url>', 'Override API base URL')
  .option('--provider-fallbacks <provider...>', 'Ordered fallback providers to try if primary fails')
  .option('--provider-auto-fallback', 'Auto-append standard fallback providers')
  .option('--no-provider-auto-fallback', 'Disable automatic provider fallback chain')
  .option('--prompt <name>', 'Force a prompt template name')
  .option('--prompt-top-k <n>', 'Number of runtime prompt templates to include', parseInt)
  .option('--prompt-max-chars <n>', 'Maximum runtime prompt context characters', parseInt)
  .option('--prompt-env <env>', 'Prompt environment: auto, dev, or prod')
  .option('--prompt-custom-paths <path...>', 'Additional prompt template directories/files')
  .option('--mcp', 'Enable MCP tool context')
  .option('--no-mcp', 'Disable MCP tool context')
  .option('--mcp-timeout-ms <ms>', 'MCP call timeout in milliseconds', parseInt)
  .option('--mcp-max-context-chars <n>', 'Maximum MCP context characters', parseInt)
  .option('--mcp-max-calls <n>', 'Maximum MCP server calls per run', parseInt)
  .option('--mcp-env <env>', 'MCP environment: auto, dev, or prod')
  .option('--mcp-custom-paths <path...>', 'Additional MCP adapter paths')
  .option('--rag', 'Enable local RAG context')
  .option('--rag-top-k <n>', 'Number of RAG citations', parseInt)
  .option('--rag-max-chars <n>', 'Maximum RAG context characters', parseInt)
  .option('--rag-env <env>', 'RAG environment: auto, dev, or prod')
  .option('--multi-agent', 'Enable multi-agent triage merge')
  .option('--triage-env <env>', 'Triage environment: auto, dev, or prod')
  .option('--triage-profile <profile>', 'Triage profile: auto, lean, standard, or deep')
  .option('--telemetry', 'Enable telemetry dispatch for this run')
  .option('--no-telemetry', 'Disable telemetry dispatch for this run')
  .option('--telemetry-endpoint <url>', 'Telemetry endpoint override')
  .option('--telemetry-env <env>', 'Telemetry environment: auto, dev, or prod')
  .option('--telemetry-timeout-ms <ms>', 'Telemetry timeout in milliseconds', parseInt)
  .option('--telemetry-sample-rate <n>', 'Telemetry sample rate (0-1)', parseFloat)
  .option('--telemetry-max-payload-bytes <n>', 'Telemetry max payload bytes', parseInt)
  .option('--no-calibrate-confidence', 'Disable historical confidence calibration')
  .option('--no-skills', 'Disable skills context')
  .option('--skills-env <env>', 'Skills environment: auto, dev, or prod')
  .option('--memory', 'Enable memory runtime context from team fix outcomes')
  .option('--no-memory', 'Disable memory runtime context')
  .option('--memory-top-k <n>', 'Number of memory matches to include', parseInt)
  .option('--memory-max-chars <n>', 'Maximum memory context characters', parseInt)
  .option('--memory-env <env>', 'Memory environment: auto, dev, or prod')
  .option('--apply-stage', 'Stage final successful patch')
  .action((logFile, options) => {
    const args = ['fix', logFile, '--self-heal'];
    // Forward the flags the heal re-execution must preserve, or the heal
    // pipeline silently changes format/behavior versus the original run.
    if (opt(options, 'validate')) args.push('--validate', String(opt(options, 'validate')));
    if (Number.isFinite(opt(options, 'maxAttempts'))) args.push('--max-attempts', String(opt(options, 'maxAttempts')));
    if (opt(options, 'provider')) args.push('--provider', String(opt(options, 'provider')));
    if (opt(options, 'model')) args.push('--model', String(opt(options, 'model')));
    if (opt(options, 'baseUrl')) args.push('--base-url', String(opt(options, 'baseUrl')));
    if (opt(options, 'json')) args.push('--json');
    if (opt(options, 'raw')) args.push('--raw');
    if (opt(options, 'compact')) args.push('--compact');
    if (options.color === false) args.push('--no-color');
    if (options.highlight === false) args.push('--no-highlight');
    if (opt(options, 'theme')) args.push('--theme', String(opt(options, 'theme')));
    if (opt(options, 'ci')) args.push('--ci');
    if (opt(options, 'ciProvider')) args.push('--ci-provider', String(opt(options, 'ciProvider')));
    if (Array.isArray(opt(options, 'context')) && opt(options, 'context').length > 0) args.push('--context', ...opt(options, 'context').map((entry) => String(entry)));
    if (opt(options, 'security')) args.push('--security');
    if (options.cache === false) args.push('--no-cache');
    if (Number.isFinite(opt(options, 'cacheTtl'))) args.push('--cache-ttl', String(opt(options, 'cacheTtl')));
    if (options.redact === false) args.push('--no-redact');
    if (opt(options, 'redactEmails')) args.push('--redact-emails');
    if (Number.isFinite(opt(options, 'timeout'))) args.push('--timeout', String(opt(options, 'timeout')));
    if (Number.isFinite(opt(options, 'retries'))) args.push('--retries', String(opt(options, 'retries')));
    if (Number.isFinite(opt(options, 'retryBackoff'))) args.push('--retry-backoff', String(opt(options, 'retryBackoff')));
    if (opt(options, 'prompt')) args.push('--prompt', String(opt(options, 'prompt')));
    if (Number.isFinite(opt(options, 'promptTopK'))) args.push('--prompt-top-k', String(opt(options, 'promptTopK')));
    if (Number.isFinite(opt(options, 'promptMaxChars'))) args.push('--prompt-max-chars', String(opt(options, 'promptMaxChars')));
    if (opt(options, 'promptEnv')) args.push('--prompt-env', String(opt(options, 'promptEnv')));
    if (Array.isArray(opt(options, 'promptCustomPaths')) && opt(options, 'promptCustomPaths').length > 0) args.push('--prompt-custom-paths', ...opt(options, 'promptCustomPaths').map((entry) => String(entry)));
    if (options.mcp === true) args.push('--mcp');
    if (options.mcp === false) args.push('--no-mcp');
    if (Number.isFinite(opt(options, 'mcpTimeoutMs'))) args.push('--mcp-timeout-ms', String(opt(options, 'mcpTimeoutMs')));
    if (Number.isFinite(opt(options, 'mcpMaxContextChars'))) args.push('--mcp-max-context-chars', String(opt(options, 'mcpMaxContextChars')));
    if (Number.isFinite(opt(options, 'mcpMaxCalls'))) args.push('--mcp-max-calls', String(opt(options, 'mcpMaxCalls')));
    if (opt(options, 'mcpEnv')) args.push('--mcp-env', String(opt(options, 'mcpEnv')));
    if (Array.isArray(opt(options, 'mcpCustomPaths')) && opt(options, 'mcpCustomPaths').length > 0) args.push('--mcp-custom-paths', ...opt(options, 'mcpCustomPaths').map((entry) => String(entry)));
    if (opt(options, 'rag')) args.push('--rag');
    if (Number.isFinite(opt(options, 'ragTopK'))) args.push('--rag-top-k', String(opt(options, 'ragTopK')));
    if (Number.isFinite(opt(options, 'ragMaxChars'))) args.push('--rag-max-chars', String(opt(options, 'ragMaxChars')));
    if (opt(options, 'ragEnv')) args.push('--rag-env', String(opt(options, 'ragEnv')));
    if (opt(options, 'multiAgent')) args.push('--multi-agent');
    if (opt(options, 'triageEnv')) args.push('--triage-env', String(opt(options, 'triageEnv')));
    if (opt(options, 'triageProfile')) args.push('--triage-profile', String(opt(options, 'triageProfile')));
    if (options.telemetry === true) args.push('--telemetry');
    if (options.telemetry === false) args.push('--no-telemetry');
    if (opt(options, 'telemetryEndpoint')) args.push('--telemetry-endpoint', String(opt(options, 'telemetryEndpoint')));
    if (opt(options, 'telemetryEnv')) args.push('--telemetry-env', String(opt(options, 'telemetryEnv')));
    if (Number.isFinite(opt(options, 'telemetryTimeoutMs'))) args.push('--telemetry-timeout-ms', String(opt(options, 'telemetryTimeoutMs')));
    if (Number.isFinite(opt(options, 'telemetrySampleRate'))) args.push('--telemetry-sample-rate', String(opt(options, 'telemetrySampleRate')));
    if (Number.isFinite(opt(options, 'telemetryMaxPayloadBytes'))) args.push('--telemetry-max-payload-bytes', String(opt(options, 'telemetryMaxPayloadBytes')));
    if (options.calibrateConfidence === false) args.push('--no-calibrate-confidence');
    if (options.skills === false) args.push('--no-skills');
    if (opt(options, 'skillsEnv')) args.push('--skills-env', String(opt(options, 'skillsEnv')));
    if (options.memory === true) args.push('--memory');
    if (options.memory === false) args.push('--no-memory');
    if (Number.isFinite(opt(options, 'memoryTopK'))) args.push('--memory-top-k', String(opt(options, 'memoryTopK')));
    if (Number.isFinite(opt(options, 'memoryMaxChars'))) args.push('--memory-max-chars', String(opt(options, 'memoryMaxChars')));
    if (opt(options, 'memoryEnv')) args.push('--memory-env', String(opt(options, 'memoryEnv')));
    if (opt(options, 'applyStage')) args.push('--apply-stage');
    // API keys never travel via argv (visible in `ps`); forward via env.
    const forwardedEnv = { ...process.env };
    if (opt(options, 'apiKey')) forwardedEnv.ERRPILOT_API_KEY = String(opt(options, 'apiKey'));
    const result = spawnSync(process.execPath, [process.argv[1], ...args], { stdio: 'inherit', env: forwardedEnv });
    process.exitCode = typeof result.status === 'number' ? result.status : 1;
  });

// ─── MCP Command ─────────────────────────────────────────

function getMcpConfigEntries() {
  const modern = Array.isArray(getConfig('mcpServerConfigs')) ? getConfig('mcpServerConfigs') : [];
  if (modern.length > 0) return modern;
  return Array.isArray(getConfig('mcpServers')) ? getConfig('mcpServers') : [];
}

function saveMcpConfigEntries(entries) {
  setConfig('mcpServerConfigs', entries);
  setConfig('mcpServers', entries);
}

function normalizeMcpEnvironment(value) {
  return value === 'dev' || value === 'prod' || value === 'auto' ? value : 'auto';
}

const mcpCmd = program
  .command('mcp')
  .description('Manage MCP server integration for context/tool calling');

mcpCmd
  .command('list')
  .description('List active MCP runtime servers')
  .option('--json', 'Output JSON')
  .option('--mode <mode>', 'Runtime mode filter: analyze or fix', 'analyze')
  .option('--env <env>', 'Environment filter: auto, dev, or prod', 'auto')
  .option('--query <text>', 'Query text used for runtime server ranking', '')
  .option('--custom-paths <path...>', 'Additional MCP adapter paths')
  .action((options) => {
    const customPaths = Array.isArray(opt(options, 'customPaths')) ? opt(options, 'customPaths') : [];
    const sources = detectMcpSources({ rootDir: process.cwd(), customPaths });
    const servers = getMcpServers({
      rootDir: process.cwd(),
      mode: opt(options, 'mode'),
      mcpEnv: opt(options, 'env'),
      query: opt(options, 'query'),
      mcpCustomPaths: customPaths,
      mcpMaxCalls: 12,
    });
    if (wantsJsonOutput(options)) {
      console.log(JSON.stringify({ count: servers.length, servers, sources }, null, 2));
      return;
    }
    if (!servers.length) {
      console.log('No callable MCP servers resolved. Add one via `errpilot mcp add ...`.');
      return;
    }
    console.log('Runtime MCP servers (ranked):');
    servers.forEach((server) => {
      const source = `${server.sourcePlatform || 'unknown'}/${server.sourceId || 'unknown'}`;
      const modeText = Array.isArray(server.modes) && server.modes.length ? server.modes.join(',') : 'analyze,fix';
      const envText = server.environment || 'auto';
      console.log(`${server.name} -> ${server.command} ${(server.args || []).join(' ')}`.trim());
      console.log(`  source=${source} env=${envText} modes=${modeText} score=${server.score ?? 0}`);
    });
  });

mcpCmd
  .command('sources')
  .description('List detected MCP adapters and server coverage')
  .option('--json', 'Output JSON')
  .option('--custom-paths <path...>', 'Additional MCP adapter paths')
  .action((options) => {
    const customPaths = Array.isArray(opt(options, 'customPaths')) ? opt(options, 'customPaths') : [];
    const sources = detectMcpSources({ rootDir: process.cwd(), customPaths });
    if (wantsJsonOutput(options)) {
      console.log(JSON.stringify({ sources }, null, 2));
      return;
    }
    for (const source of sources) {
      const state = source.exists
        ? `${source.serverCount || 0} servers (${source.callableCount || 0} callable)`
        : 'missing';
      console.log(`${source.platform}: ${source.path} (${state})`);
    }
  });

mcpCmd
  .command('add <name> <command> [args...]')
  .description('Add MCP server config entry')
  .option('--tool <tool>', 'Preferred tool name')
  .option('--env <env>', 'Environment: auto, dev, or prod', 'auto')
  .option('--mode <mode...>', 'Allowed runtime modes (analyze fix)')
  .option('--tag <tag...>', 'Optional tags for ranking hints')
  .option('--cwd <path>', 'Working directory override for this server')
  .option('--priority <n>', 'Priority boost for runtime ranking', parseInt, 0)
  .option('--disabled', 'Add server in disabled state')
  .action((name, command, args = [], options) => {
    const current = getMcpConfigEntries();
    const next = current.filter((item) => String(item?.name || item?.id) !== name);
    const rawModes = Array.isArray(opt(options, 'mode')) ? opt(options, 'mode') : [];
    const modes = rawModes
      .map((entry) => String(entry || '').trim().toLowerCase())
      .filter((entry) => entry === 'analyze' || entry === 'fix');
    next.push({
      id: name,
      name,
      command,
      args: Array.isArray(args) ? args : [],
      tool: opt(options, 'tool') || '',
      enabled: !opt(options, 'disabled'),
      environment: normalizeMcpEnvironment(opt(options, 'env')),
      modes,
      tags: Array.isArray(opt(options, 'tag')) ? opt(options, 'tag').map((entry) => String(entry)) : [],
      cwd: opt(options, 'cwd') ? String(opt(options, 'cwd')) : undefined,
      priority: Number.isFinite(opt(options, 'priority')) ? Number(opt(options, 'priority')) : 0,
    });
    saveMcpConfigEntries(next);
    setConfig('mcpEnabled', true);
    formatSuccess(`Added MCP server "${name}".`);
  });

mcpCmd
  .command('remove <name>')
  .description('Remove MCP server by name')
  .action((name) => {
    const current = getMcpConfigEntries();
    const next = current.filter((item) => String(item?.name || item?.id) !== name);
    saveMcpConfigEntries(next);
    formatSuccess(`Removed MCP server "${name}".`);
  });

mcpCmd
  .command('probe <name>')
  .description('Probe one MCP server by name')
  .option('--query <text>', 'Probe query text', 'MCP health check from ErrPilot')
  .option('--timeout <ms>', 'Probe timeout in ms', parseInt, 3500)
  .option('--cwd <path>', 'Probe working directory override')
  .option('--json', 'Output JSON')
  .action(async (name, options) => {
    const servers = getMcpConfigEntries();
    const target = servers.find((server) => server?.name === name || server?.id === name);
    if (!target) {
      throw new Error(`MCP server "${name}" not found.`);
    }
    const result = await probeMcpServer(target, { query: opt(options, 'query'), timeoutMs: opt(options, 'timeout'), cwd: opt(options, 'cwd') || process.cwd() });
    if (optFlag(options, 'json')) {
      console.log(JSON.stringify(result, null, 2));
      return;
    }
    if (!result.ok) {
      formatError(`${result.server}: ${result.error}`);
      process.exitCode = 1;
      return;
    }
    formatSuccess(`${result.server} (${result.tool}) reachable`);
    if (result.text) console.log(result.text);
  });

// ─── RAG Command ─────────────────────────────────────────

const ragCmd = program
  .command('rag')
  .description('Build and query local lexical RAG index');

ragCmd
  .command('build')
  .description('Build local RAG index')
  .option('--path <path...>', 'Paths to index (defaults to docs + README + runbooks)')
  .option('--max-files <n>', 'Max files to scan', parseInt, 500)
  .action((options) => {
    const includePaths = Array.isArray(opt(options, 'path')) && opt(options, 'path').length ? opt(options, 'path') : (getConfig('ragPaths') || ['docs', 'README.md', 'runbooks']);
    const { outPath, index } = buildRagIndex({
      rootDir: process.cwd(),
      includePaths,
      maxFiles: Number(opt(options, 'maxFiles')) || 500,
    });
    formatSuccess(`RAG index built at ${outPath} (${index.filesIndexed} files, ${index.chunksIndexed} chunks)`);
  });

ragCmd
  .command('query <text...>')
  .description('Query local RAG index')
  .option('-k, --top-k <n>', 'Top K results', parseInt)
  .option('--json', 'Output JSON')
  .action((textParts, options) => {
    const query = textParts.join(' ').trim();
    const topK = Number(opt(options, 'topK') || getConfig('ragTopK') || 4);
    const result = queryRagIndex(query, { rootDir: process.cwd(), topK });
    if (wantsJsonOutput(options)) {
      console.log(JSON.stringify(result, null, 2));
      return;
    }
    if (!result.hits.length) {
      console.log('No RAG hits found. Build an index first: errpilot rag build');
      return;
    }
    result.hits.forEach((hit, idx) => {
      console.log(`#${idx + 1} ${hit.filePath}:${hit.startLine}-${hit.endLine} score=${hit.score}`);
      console.log(hit.text.split('\n').slice(0, 8).join('\n'));
      console.log('');
    });
  });

ragCmd
  .command('stats')
  .description('Show local RAG index stats')
  .option('--json', 'Output JSON')
  .action((options) => {
    const stats = getRagStats({ rootDir: process.cwd() });
    if (wantsJsonOutput(options)) {
      console.log(JSON.stringify(stats, null, 2));
      return;
    }
    if (!stats.indexed) {
      console.log('RAG index not found. Run errpilot rag build');
      return;
    }
    console.log(`Indexed: ${stats.filesIndexed} files, ${stats.chunksIndexed} chunks`);
    console.log(`Generated: ${stats.generatedAt}`);
  });

ragCmd
  .command('sources')
  .description('List detected RAG adapters/sources')
  .option('--json', 'Output JSON')
  .action((options) => {
    const sources = detectRagSources({ rootDir: process.cwd() });
    if (wantsJsonOutput(options)) {
      console.log(JSON.stringify({ sources }, null, 2));
      return;
    }
    for (const source of sources) {
      const state = source.exists
        ? `${source.filesIndexed || 0} files, ${source.chunksIndexed || 0} chunks`
        : 'missing';
      console.log(`${source.platform}: ${source.path} (${state})`);
    }
  });

// ─── Skills Command ──────────────────────────────────────

const skillsCmd = program
  .command('skills')
  .description('Discover configured skills across ErrPilot/Codex/Claude/VS Code/custom paths');

skillsCmd
  .command('list')
  .description('List discovered skill sources')
  .option('--json', 'Output JSON')
  .action((options) => {
    const sources = detectSkillSources({ workspaceRoot: process.cwd() });
    const summary = getConfidenceHistorySummary();
    if (wantsJsonOutput(options)) {
      console.log(JSON.stringify({ sources, confidenceHistory: summary }, null, 2));
      return;
    }
    sources.forEach((source) => {
      const state = source.exists ? (source.skillCount > 0 ? `${source.skillCount} skills` : 'empty') : 'missing';
      console.log(`${source.platform}: ${source.path} (${state})`);
      if (source.skills.length > 0) {
        console.log(`  ${source.skills.slice(0, 10).join(', ')}`);
      }
    });
    console.log(`Confidence history: ${summary.total} runs, ${Math.round(summary.successRate * 100)}% success`);
  });

// ─── Incident Command ────────────────────────────────────

program
  .command('incident <input> [maybeInput]')
  .description('Ingest incident payload/log (file or URL) and generate failing-test-first fix plan')
  .option('--repro', 'Prioritize reproducible failing test output')
  .option('--test-first', 'Force failing-test-first framing in prompt')
  .option('--provider <provider>', 'LLM provider')
  .option('--model <model>', 'LLM model')
  .option('--api-key <key>', 'Override API key')
  .option('--base-url <url>', 'Override API base URL')
  .option('--provider-fallbacks <provider...>', 'Ordered fallback providers to try if primary fails')
  .option('--provider-auto-fallback', 'Auto-append standard fallback providers')
  .option('--no-provider-auto-fallback', 'Disable automatic provider fallback chain')
  .option('--json', 'Output JSON')
  .option('--mcp', 'Enable MCP context')
  .option('--no-mcp', 'Disable MCP context')
  .option('--mcp-timeout-ms <ms>', 'MCP call timeout in milliseconds', parseInt)
  .option('--mcp-max-context-chars <n>', 'Maximum MCP context characters', parseInt)
  .option('--mcp-max-calls <n>', 'Maximum MCP server calls per run', parseInt)
  .option('--mcp-env <env>', 'MCP environment: auto, dev, or prod')
  .option('--mcp-custom-paths <path...>', 'Additional MCP adapter paths')
  .option('--rag', 'Enable RAG context')
  .option('--rag-env <env>', 'RAG environment: auto, dev, or prod')
  .option('--memory', 'Enable memory runtime context from team fix outcomes')
  .option('--no-memory', 'Disable memory runtime context')
  .option('--memory-top-k <n>', 'Number of memory matches to include', parseInt)
  .option('--memory-max-chars <n>', 'Maximum memory context characters', parseInt)
  .option('--memory-env <env>', 'Memory environment: auto, dev, or prod')
  .option('--multi-agent', 'Enable multi-agent triage')
  .option('--triage-env <env>', 'Triage environment: auto, dev, or prod')
  .option('--triage-profile <profile>', 'Triage profile: auto, lean, standard, or deep')
  .option('--telemetry', 'Enable telemetry dispatch for this run')
  .option('--no-telemetry', 'Disable telemetry dispatch for this run')
  .option('--telemetry-endpoint <url>', 'Telemetry endpoint override')
  .option('--telemetry-env <env>', 'Telemetry environment: auto, dev, or prod')
  .option('--telemetry-timeout-ms <ms>', 'Telemetry timeout in milliseconds', parseInt)
  .option('--telemetry-sample-rate <n>', 'Telemetry sample rate (0-1)', parseFloat)
  .option('--telemetry-max-payload-bytes <n>', 'Telemetry max payload bytes', parseInt)
  .option('--no-calibrate-confidence', 'Disable historical confidence calibration')
  .action(async (input, maybeInput, options) => {
    const startedAt = Date.now();
    const sourceInput = input === 'from' ? maybeInput : input;
    if (!sourceInput) {
      throw new Error('Missing incident source. Use `errpilot incident from <url|json>` or `errpilot incident <url|json>`.');
    }
    try {
      const incident = await loadIncidentInput(sourceInput, {
        command: 'incident',
        mode: 'fix',
        source: 'cli-node',
        stdinText: sourceInput === '-' ? await readStdin() : undefined,
      });
      let prompt = buildFailingTestFirstPrompt(incident);
      if (opt(options, 'repro') || opt(options, 'testFirst')) {
        prompt += '\n\nPriority:\n- Output a minimal reproducible failing test first.\n- Then provide the smallest safe patch.\n';
      }
      const result = await analyzeFixDetailed(incident.errorText || incident.raw, {
        ...options,
        extraContext: prompt,
        noSpinner: true,
      });
      const diff = extractDiff(result.raw || '');
      recordIncidentEvent({
        stage: 'fix',
        command: 'incident',
        mode: 'fix',
        source: 'cli-node',
        sourceType: incident.sourceType || 'unknown',
        payloadFormat: incident.payloadFormat || 'unknown',
        provider: result.meta?.provider || opt(options, 'provider') || 'unknown',
        model: result.meta?.model || opt(options, 'model') || 'unknown',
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
      if (optFlag(options, 'json')) {
        console.log(formatFixJsonResponse(result.raw, {
          ...result.meta,
          incident: {
            source: incident.source,
            sourceType: incident.sourceType,
            severity: incident.severity,
            payloadFormat: incident.payloadFormat,
          },
        }));
        return;
      }
      console.log(chalk.bold('\n🚨 Incident-to-Fix'));
      console.log(`Source: ${incident.source}`);
      console.log(result.formatted);
    } catch (error) {
      recordIncidentEvent({
        stage: 'fix',
        command: 'incident',
        mode: 'fix',
        source: 'cli-node',
        sourceType: /^https?:\/\//i.test(String(sourceInput || '')) ? 'url' : (sourceInput === '-' ? 'stdin' : 'unknown'),
        success: false,
        error: error?.message || String(error),
        latencyMs: Date.now() - startedAt,
      });
      formatError(error.message);
      exitWithCode(1);
    }
  });

program
  .command('incident-stats')
  .alias('incident-observability')
  .description('Inspect and manage incident observability history')
  .option('--section <section>', 'Section: all, summary, stages, source-types, providers, models, commands, sources, recent, top', 'all')
  .option('--top <n>', 'Top rows for list sections', parseInt, 5)
  .option('--recent <n>', 'Recent events to include', parseInt, 20)
  .option('--stage <name>', 'Filter by stage (ingest|fix|timeline|share|preview)')
  .option('--source-type <name>', 'Filter by source type (url|file|raw|stdin)')
  .option('--provider <name>', 'Filter by provider (exact)')
  .option('--model <name>', 'Filter by model (exact)')
  .option('--command <name>', 'Filter by command (exact)')
  .option('--mode <mode>', 'Filter by mode (exact)')
  .option('--source <name>', 'Filter by source (exact)')
  .option('--success <bool>', 'Filter by success (true|false)')
  .option('--json', 'Output as JSON')
  .option('--clear', 'Clear incident observability history before snapshot')
  .action((options) => {
    const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
    const section = String(opt(options, 'section') || 'all').trim().toLowerCase();
    const topN = Math.max(1, Number(opt(options, 'top')) || 5);
    const recentN = Math.max(1, Number(opt(options, 'recent')) || 20);
    if (opt(options, 'clear')) {
      clearIncidentHistory();
    }
    const payload = getIncidentObservability({
      top: topN,
      recent: recentN,
      stage: opt(options, 'stage') || '',
      sourceType: opt(options, 'sourceType') || '',
      provider: opt(options, 'provider') || '',
      model: opt(options, 'model') || '',
      command: opt(options, 'command') || '',
      mode: opt(options, 'mode') || '',
      source: opt(options, 'source') || '',
      success: opt(options, 'success') || '',
    });
    if (jsonOut) {
      if (section === 'summary') console.log(JSON.stringify({ generatedAt: payload.generatedAt, summary: payload.summary, filters: payload.filters }, null, 2));
      else if (section === 'stages') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byStage: payload.byStage, topStages: payload.topStages, filters: payload.filters }, null, 2));
      else if (section === 'source-types') console.log(JSON.stringify({ generatedAt: payload.generatedAt, bySourceType: payload.bySourceType, topSourceTypes: payload.topSourceTypes, filters: payload.filters }, null, 2));
      else if (section === 'providers') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byProvider: payload.byProvider, topProviders: payload.topProviders, filters: payload.filters }, null, 2));
      else if (section === 'models') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byModel: payload.byModel, filters: payload.filters }, null, 2));
      else if (section === 'commands') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byCommand: payload.byCommand, topCommands: payload.topCommands, filters: payload.filters }, null, 2));
      else if (section === 'sources') console.log(JSON.stringify({ generatedAt: payload.generatedAt, bySource: payload.bySource, filters: payload.filters }, null, 2));
      else if (section === 'recent') console.log(JSON.stringify({ generatedAt: payload.generatedAt, recent: payload.recent, filters: payload.filters }, null, 2));
      else if (section === 'top') console.log(JSON.stringify({ generatedAt: payload.generatedAt, topStages: payload.topStages, topSourceTypes: payload.topSourceTypes, topProviders: payload.topProviders, topModels: payload.topModels, topCommands: payload.topCommands, topSources: payload.topSources, filters: payload.filters }, null, 2));
      else console.log(JSON.stringify(payload, null, 2));
      return;
    }
    const summary = payload.summary || {};
    console.log('');
    console.log(chalk.bold.white('  🚨 Incident Observability'));
    console.log(chalk.dim(`  Generated: ${payload.generatedAt || 'n/a'}`));
    if (opt(options, 'clear')) {
      console.log(chalk.dim('  State: incident observability history cleared before snapshot'));
    }
    console.log(chalk.dim('  ─'.repeat(42)));
    if (section === 'all' || section === 'summary') {
      console.log(`  Events: ${summary.total || 0} • success ${summary.success || 0} • failed ${summary.failed || 0} • success rate ${Math.round((Number(summary.successRate) || 0) * 100)}%`);
      console.log(`  Ingests: ${summary.ingests || 0} • fixes: ${summary.fixes || 0} • timelines: ${summary.timelines || 0} • shares: ${summary.shares || 0}`);
      console.log(`  Avg raw chars: ${summary.avgRawChars || 0} • avg error chars: ${summary.avgErrorChars || 0} • avg confidence: ${Number(summary.avgConfidenceScore || 0).toFixed(2)}`);
      console.log(`  Source types: ${summary.sourceTypes || 0} • Providers: ${summary.providers || 0} • Models: ${summary.models || 0} • Commands: ${summary.commands || 0}`);
      if (summary.lastSeen) console.log(`  Last seen: ${summary.lastSeen}`);
    }
    if (section === 'all' || section === 'top') {
      console.log(chalk.bold('\n  Top Stages'));
      if (!(payload.topStages || []).length) console.log('  - none');
      (payload.topStages || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • total ${item.total} • success ${Math.round((Number(item.successRate) || 0) * 100)}%`);
      });
      console.log(chalk.bold('\n  Top Source Types'));
      if (!(payload.topSourceTypes || []).length) console.log('  - none');
      (payload.topSourceTypes || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • total ${item.total} • success ${Math.round((Number(item.successRate) || 0) * 100)}%`);
      });
      console.log(chalk.bold('\n  Top Providers'));
      if (!(payload.topProviders || []).length) console.log('  - none');
      (payload.topProviders || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • total ${item.total} • avg confidence ${Number(item.avgConfidenceScore || 0).toFixed(2)}`);
      });
      console.log(chalk.bold('\n  Top Models'));
      if (!(payload.topModels || []).length) console.log('  - none');
      (payload.topModels || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • total ${item.total} • avg confidence ${Number(item.avgConfidenceScore || 0).toFixed(2)}`);
      });
      console.log(chalk.bold('\n  Top Sources'));
      if (!(payload.topSources || []).length) console.log('  - none');
      (payload.topSources || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • total ${item.total} • success ${Math.round((Number(item.successRate) || 0) * 100)}%`);
      });
    }
    if (section === 'all' || section === 'stages') {
      console.log(chalk.bold('\n  Stage Breakdown'));
      const rows = Object.entries(payload.byStage || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • success ${item.success || 0} • failed ${item.failed || 0} • success ${Math.round((Number(item.successRate) || 0) * 100)}%`);
      });
    }
    if (section === 'all' || section === 'source-types') {
      console.log(chalk.bold('\n  Source Type Breakdown'));
      const rows = Object.entries(payload.bySourceType || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • success ${Math.round((Number(item.successRate) || 0) * 100)}% • avg raw chars ${item.avgRawChars || 0}`);
      });
    }
    if (section === 'all' || section === 'providers') {
      console.log(chalk.bold('\n  Provider Breakdown'));
      const rows = Object.entries(payload.byProvider || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • success ${Math.round((Number(item.successRate) || 0) * 100)}% • avg confidence ${Number(item.avgConfidenceScore || 0).toFixed(2)}`);
      });
    }
    if (section === 'all' || section === 'models') {
      console.log(chalk.bold('\n  Model Breakdown'));
      const rows = Object.entries(payload.byModel || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • success ${Math.round((Number(item.successRate) || 0) * 100)}% • avg confidence ${Number(item.avgConfidenceScore || 0).toFixed(2)}`);
      });
    }
    if (section === 'all' || section === 'commands') {
      console.log(chalk.bold('\n  Command Breakdown'));
      const rows = Object.entries(payload.byCommand || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • success ${Math.round((Number(item.successRate) || 0) * 100)}% • avg raw chars ${item.avgRawChars || 0}`);
      });
    }
    if (section === 'all' || section === 'sources') {
      console.log(chalk.bold('\n  Source Breakdown'));
      const rows = Object.entries(payload.bySource || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • success ${Math.round((Number(item.successRate) || 0) * 100)}% • avg raw chars ${item.avgRawChars || 0}`);
      });
    }
    if (section === 'all' || section === 'recent') {
      console.log(chalk.bold('\n  Recent Events'));
      if (!(payload.recent || []).length) console.log('  - none');
      (payload.recent || []).slice(0, recentN).forEach((event, idx) => {
        const ts = String(event.ts || '').replace('T', ' ').replace('Z', ' UTC');
        const conf = Number.isFinite(Number(event.confidenceScore)) ? ` • conf ${Number(event.confidenceScore).toFixed(2)}` : '';
        const incidentId = event.incidentId ? ` • incident ${event.incidentId}` : '';
        console.log(`  ${idx + 1}. [${event.success ? 'ok' : 'fail'}] ${event.stage || 'ingest'} ${event.sourceType || 'unknown'} ${event.provider || 'unknown'}:${event.model || 'unknown'}${conf}${incidentId} @ ${ts}`);
      });
    }
    console.log('');
  });

// ─── Eval Command ────────────────────────────────────────

const evalCmd = program
  .command('eval')
  .description('Run regression bench over golden corpus');

evalCmd
  .command('run <corpusFile>')
  .description('Execute eval harness on corpus JSON')
  .option('--mode <mode>', 'analyze or fix', 'analyze')
  .option('--provider <provider>', 'LLM provider')
  .option('--model <model>', 'LLM model')
  .option('--profile <profile>', 'Eval profile: quick, standard, or exhaustive', 'standard')
  .option('--env <env>', 'Eval environment: auto, dev, or prod', 'auto')
  .option('--variant <name=provider:model...>', 'Compare variants, repeatable', (value, acc = []) => {
    acc.push(value);
    return acc;
  }, [])
  .option('--out <file>', 'Write eval report JSON to this path')
  .option('--no-persist', 'Do not persist report in .errpilot/eval-reports')
  .option('--json', 'Output JSON')
  .action(async (corpusFile, options) => {
    try {
      const variants = (opt(options, 'variant') || []).map((line) => parseVariantSpec(line));
      const report = await runEvalBench({
        corpusFile,
        mode: options.mode === 'fix' ? 'fix' : 'analyze',
        options,
        variants,
        profile: opt(options, 'profile'),
        environment: opt(options, 'env'),
        rootDir: process.cwd(),
        persist: opt(options, 'persist') !== false,
        reportFile: opt(options, 'out') || '',
      });

      if (optFlag(options, 'json')) {
        console.log(JSON.stringify(report, null, 2));
        return;
      }

      console.log(chalk.bold('\n📊 Eval Bench Results'));
      console.log(`Corpus size: ${report.corpusSize} (executed ${report.executedCases}) • Mode: ${report.mode} • Profile: ${report.profile}`);
      console.log(`Environment: ${report.environment?.resolved || 'dev'} (${report.environment?.reason || 'default-dev'})`);
      report.variants.forEach((variant, idx) => {
        console.log(`${idx + 1}. ${variant.name} -> score ${variant.score} • pass ${Math.round((variant.passRate || 0) * 100)}%`);
      });
      if (report.winner) {
        formatSuccess(`Winner: ${report.winner.name} (${report.winner.score})`);
      }
      if (report.reportPath) {
        console.log(chalk.dim(`Report: ${report.reportPath}`));
      }
    } catch (error) {
      formatError(error.message);
      exitWithCode(1);
    }
  });

evalCmd
  .command('report')
  .description('List or load persisted eval reports')
  .option('--last', 'Load the most recent report')
  .option('--timestamp <id>', 'Load report by timestamp/report id')
  .option('--list', 'List recent reports')
  .option('--limit <n>', 'Max reports for --list', parseInt, 20)
  .option('--json', 'Output JSON')
  .action((options) => {
    try {
      if (opt(options, 'list')) {
        const reports = listEvalReports({ rootDir: process.cwd(), limit: opt(options, 'limit') });
        if (optFlag(options, 'json')) {
          console.log(JSON.stringify({ reports }, null, 2));
          return;
        }
        if (!reports.length) {
          formatWarning('No eval reports found.');
          return;
        }
        console.log(chalk.bold('\n🗂 Eval Reports'));
        reports.forEach((item, idx) => {
          const score = Number(item.score || 0).toFixed(3);
          const passPct = Math.round((Number(item.passRate || 0)) * 100);
          console.log(`${idx + 1}. ${item.id} • ${item.mode}/${item.profile} • score ${score} • pass ${passPct}%`);
          console.log(chalk.dim(`   ${item.path}`));
        });
        return;
      }

      const report = loadEvalReport({
        rootDir: process.cwd(),
        timestamp: opt(options, 'timestamp') || '',
        last: Boolean(opt(options, 'last') || !opt(options, 'timestamp')),
      });
      if (optFlag(options, 'json')) {
        console.log(JSON.stringify(report, null, 2));
        return;
      }
      console.log(chalk.bold('\n📊 Eval Report'));
      console.log(`Report: ${report.reportId || 'latest'}`);
      console.log(`Corpus size: ${report.corpusSize} (executed ${report.executedCases}) • Mode: ${report.mode} • Profile: ${report.profile}`);
      console.log(`Environment: ${report.environment?.resolved || 'dev'} (${report.environment?.reason || 'default-dev'})`);
      (report.variants || []).forEach((variant, idx) => {
        console.log(`${idx + 1}. ${variant.name} -> score ${variant.score} • pass ${Math.round((variant.passRate || 0) * 100)}%`);
      });
      if (report.winner) {
        formatSuccess(`Winner: ${report.winner.name} (${report.winner.score})`);
      }
      if (report.reportPath) {
        console.log(chalk.dim(`Path: ${report.reportPath}`));
      }
    } catch (error) {
      formatError(error.message);
      exitWithCode(1);
    }
  });

// ─── Runtime Intel Command ───────────────────────────────

const intelCmd = program
  .command('intel')
  .description('Runtime intelligence snapshots (SLO, impact, memory recommendations)');

intelCmd
  .command('slo')
  .description('Compute runtime SLO burn-rate signal from pilot events')
  .option('--workspace <path>', 'Workspace root for runtime state', process.cwd())
  .option('--severity <severity>', 'Filter severity (critical|error|warning)', '')
  .option('--target <pct>', 'SLO target percentage', parseFloat, Number(getConfig('runtimeSloTarget') || 99.9))
  .option('--window-hours <n>', 'Lookback window (hours)', parseInt, Number(getConfig('runtimeSloWindowHours') || 24))
  .option('--json', 'Output JSON')
  .action((options) => {
    const workspaceRoot = path.resolve(opt(options, 'workspace') || process.cwd());
    const severity = String(opt(options, 'severity') || '').trim().toLowerCase();
    const allEvents = listWorkspaceRuntimeEvents(workspaceRoot, 5000);
    const events = severity ? allEvents.filter((item) => String(item.severity || '').toLowerCase() === severity) : allEvents;
    const slo = computeRuntimeSloSignal(events, {
      target: Number(opt(options, 'target') || 99.9),
      windowHours: Math.max(1, Number(opt(options, 'windowHours') || 24)),
    });
    if (wantsJsonOutput(options)) {
      console.log(JSON.stringify({ workspaceRoot, eventCount: events.length, severity: severity || 'all', slo }, null, 2));
      return;
    }
    console.log(chalk.bold('\n📈 Runtime SLO Signal'));
    console.log(`Workspace: ${workspaceRoot}`);
    console.log(`Events: ${events.length} (severity=${severity || 'all'})`);
    console.log(`Target: ${slo.targetPct}% • Window: ${slo.windowHours}h • Budget: ${slo.errorBudgetPct}%`);
    console.log(`Burn Rate: ${slo.burnRate} • Status: ${slo.status}`);
    if (slo.lastTs) console.log(`Last Event: ${slo.lastTs}`);
  });

intelCmd
  .command('impact')
  .description('Compute impact score for an incident scope')
  .option('--workspace <path>', 'Workspace root for runtime state', process.cwd())
  .option('--incident-id <id>', 'Incident id (defaults to latest runtime event)', '')
  .option('--target <pct>', 'SLO target percentage', parseFloat, Number(getConfig('runtimeSloTarget') || 99.9))
  .option('--window-hours <n>', 'Lookback window (hours)', parseInt, Number(getConfig('runtimeSloWindowHours') || 24))
  .option('--json', 'Output JSON')
  .action((options) => {
    const workspaceRoot = path.resolve(opt(options, 'workspace') || process.cwd());
    const allEvents = listWorkspaceRuntimeEvents(workspaceRoot, 5000);
    if (!allEvents.length) {
      throw new Error('No runtime events found. Run `errpilot pilot start` or `errpilot tail <logfile>` first.');
    }
    const incidentId = String(opt(options, 'incidentId') || '').trim();
    const target = incidentId
      ? findIncidentEventById(incidentId, workspaceRoot)
      : allEvents[allEvents.length - 1];
    if (!target) {
      throw new Error(`Incident id not found: ${incidentId}`);
    }
    const scope = buildIncidentScope(target, allEvents);
    const snapshot = computeRuntimeIntelSnapshot({
      events: allEvents,
      relatedEvents: scope.related,
      sloTarget: Number(opt(options, 'target') || 99.9),
      sloWindowHours: Math.max(1, Number(opt(options, 'windowHours') || 24)),
      incident: target,
    });
    const payload = {
      incidentId: target.id || '',
      workspaceRoot,
      scopeSize: snapshot.scopeSize,
      blastRadius: snapshot.blastRadius,
      spikes: snapshot.spikes,
      impact: snapshot.impact,
      slo: snapshot.slo,
    };
    if (wantsJsonOutput(options)) {
      console.log(JSON.stringify(payload, null, 2));
      return;
    }
    console.log(chalk.bold('\n🔥 Runtime Impact'));
    console.log(`Incident: ${payload.incidentId || 'latest'}`);
    console.log(`Scope: ${payload.scopeSize} event(s)`);
    console.log(`Impact Score: ${payload.impact.score} (${payload.impact.level})`);
    console.log(`Blast Radius: ${payload.blastRadius.sources} source(s), ${payload.blastRadius.files} file(s), highest=${payload.blastRadius.highestSeverity}`);
    console.log(`SLO Burn: ${payload.slo.burnRate} (${payload.slo.status})`);
    console.log(`Spikes: ${payload.spikes.length ? payload.spikes.map((item) => `${item.hour}=${item.count}`).join(', ') : 'none detected'}`);
  });

intelCmd
  .command('snapshot')
  .description('Build full runtime intelligence snapshot from pilot + memory')
  .option('--workspace <path>', 'Workspace root for runtime state', process.cwd())
  .option('--incident-id <id>', 'Incident id (defaults to latest runtime event)', '')
  .option('--for <text>', 'Error text to match against team memory', '')
  .option('-k, --top-k <n>', 'Top K memory matches', parseInt, 5)
  .option('--env <env>', 'Memory environment: auto, dev, or prod', 'auto')
  .option('--target <pct>', 'SLO target percentage', parseFloat, Number(getConfig('runtimeSloTarget') || 99.9))
  .option('--window-hours <n>', 'Lookback window (hours)', parseInt, Number(getConfig('runtimeSloWindowHours') || 24))
  .option('--json', 'Output JSON')
  .action((options) => {
    const workspaceRoot = path.resolve(opt(options, 'workspace') || process.cwd());
    const allEvents = listWorkspaceRuntimeEvents(workspaceRoot, 5000);
    if (!allEvents.length) {
      throw new Error('No runtime events found. Run `errpilot pilot start` or `errpilot tail <logfile>` first.');
    }
    const incidentId = String(opt(options, 'incidentId') || '').trim();
    const target = incidentId
      ? findIncidentEventById(incidentId, workspaceRoot)
      : allEvents[allEvents.length - 1];
    if (!target) {
      throw new Error(`Incident id not found: ${incidentId}`);
    }
    const scope = buildIncidentScope(target, allEvents);
    const query = String(opt(options, 'for') || target.message || target.rootCause || '').trim();
    const hits = query
      ? searchSimilarFixes(query, {
        rootDir: workspaceRoot,
        topK: Number(opt(options, 'topK')) || 5,
        environment: opt(options, 'env'),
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
      sloTarget: Number(opt(options, 'target') || 99.9),
      sloWindowHours: Math.max(1, Number(opt(options, 'windowHours') || 24)),
      incident: target,
    });
    if (wantsJsonOutput(options)) {
      console.log(JSON.stringify({ workspaceRoot, snapshot }, null, 2));
      return;
    }
    console.log(chalk.bold('\n🧭 Runtime Intel Snapshot'));
    console.log(`Incident: ${snapshot.incidentId || 'latest'} • Scope: ${snapshot.scopeSize}/${snapshot.totalEvents} events`);
    console.log(`SLO: burn=${snapshot.slo.burnRate} status=${snapshot.slo.status} target=${snapshot.slo.targetPct}% window=${snapshot.slo.windowHours}h`);
    console.log(`Impact: ${snapshot.impact.score} (${snapshot.impact.level}) • Blast: ${snapshot.blastRadius.sources} sources / ${snapshot.blastRadius.files} files`);
    if (snapshot.spikes.length) {
      console.log(`Spikes: ${snapshot.spikes.map((item) => `${item.hour}=${item.count}`).join(', ')}`);
    }
    console.log(`Memory: acceptance ${Math.round((Number(stats.acceptanceRate || 0)) * 100)}% (${stats.accepted || 0}/${stats.total || 0})`);
    if (hits.length) {
      console.log(chalk.bold('\nTop Memory Matches'));
      hits.slice(0, 3).forEach((item, idx) => {
        const source = item.sourcePlatform && item.sourceId ? ` ${item.sourcePlatform}/${item.sourceId}` : '';
        console.log(`${idx + 1}. [${item.outcome}] score=${item.score}${source} ${item.signature || '(no signature)'}`);
      });
    }
    if (snapshot.recommendations.length) {
      console.log(chalk.bold('\nRecommendations'));
      snapshot.recommendations.forEach((item) => console.log(`- ${item}`));
    }
  });

// ─── Memory Command ──────────────────────────────────────

const memoryCmd = program
  .command('memory')
  .description('Team fix memory store and retrieval');

memoryCmd
  .command('stats')
  .description('Show team memory stats')
  .option('--recommend', 'Include continuous learning recommendations')
  .option('--json', 'Output JSON')
  .action((options) => {
    const stats = getTeamMemoryStats({ rootDir: process.cwd() });
    const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
    const recommendations = opt(options, 'recommend')
      ? buildMemoryRecommendations({ stats, hits: [], query: '' })
      : [];
    if (jsonOut) {
      console.log(JSON.stringify({ ...stats, recommendations }, null, 2));
      return;
    }
    console.log(`Entries: ${stats.total} • accepted: ${stats.accepted} • rejected: ${stats.rejected} • acceptance: ${Math.round(stats.acceptanceRate * 100)}%`);
    if (recommendations.length) {
      console.log(chalk.bold('\nLearning Recommendations'));
      recommendations.forEach((item) => console.log(`- ${item}`));
    }
  });

memoryCmd
  .command('search <query...>')
  .description('Find similar past fixes')
  .option('-k, --top-k <n>', 'Top K results', parseInt, 5)
  .option('--env <env>', 'Memory environment: auto, dev, or prod', 'auto')
  .option('--json', 'Output JSON')
  .action((queryParts, options) => {
    const query = queryParts.join(' ');
    const hits = searchSimilarFixes(query, {
      rootDir: process.cwd(),
      topK: Number(opt(options, 'topK')) || 5,
      environment: opt(options, 'env'),
      mode: 'fix',
    });
    if (Boolean(optFlag(options, 'json') || program.opts().json)) {
      console.log(JSON.stringify({ hits }, null, 2));
      return;
    }
    if (!hits.length) {
      console.log('No similar fixes found.');
      return;
    }
    hits.forEach((item, idx) => {
      const source = item.sourcePlatform && item.sourceId ? ` ${item.sourcePlatform}/${item.sourceId}` : '';
      console.log(`${idx + 1}. [${item.outcome}] score=${item.score}${source} ${item.signature || '(no signature)'}`);
      if (item.summary) console.log(`   ${item.summary.slice(0, 140)}`);
    });
  });

memoryCmd
  .command('suggest')
  .description('Suggest similar past fixes with acceptance hints')
  .requiredOption('--for <error>', 'Error text to match against team memory')
  .option('-k, --top-k <n>', 'Top K results', parseInt, 5)
  .option('--env <env>', 'Memory environment: auto, dev, or prod', 'auto')
  .option('--recommend', 'Include continuous learning recommendations', true)
  .option('--json', 'Output JSON')
  .action((options) => {
    const query = String(opt(options, 'for') || '').trim();
    if (!query) {
      throw new Error('Missing --for "<error>" query.');
    }
    const topK = Number(opt(options, 'topK')) || 5;
    const hits = searchSimilarFixes(query, {
      rootDir: process.cwd(),
      topK,
      environment: opt(options, 'env'),
      mode: 'fix',
    });
    const stats = getTeamMemoryStats({ rootDir: process.cwd() });
    const recommendations = opt(options, 'recommend')
      ? buildMemoryRecommendations({ query, hits, stats })
      : [];
    if (Boolean(optFlag(options, 'json') || program.opts().json)) {
      console.log(JSON.stringify({ query, stats, hits, recommendations }, null, 2));
      return;
    }
    console.log(chalk.bold('\n🧠 Memory Suggestions'));
    console.log(`Query: ${query}`);
    console.log(`Team acceptance: ${Math.round((stats.acceptanceRate || 0) * 100)}% (${stats.accepted}/${stats.total || 0})`);
    if (!hits.length) {
      console.log('No similar past fixes found.');
    } else {
      hits.forEach((item, idx) => {
        const source = item.sourcePlatform && item.sourceId ? ` ${item.sourcePlatform}/${item.sourceId}` : '';
        console.log(`${idx + 1}. [${item.outcome}] score=${item.score}${source} ${item.signature || '(no signature)'}`);
        if (item.summary) console.log(chalk.dim(`   ${item.summary.slice(0, 180)}`));
      });
    }
    if (recommendations.length) {
      console.log(chalk.bold('\nLearning Recommendations'));
      recommendations.forEach((item) => console.log(`- ${item}`));
    }
  });

memoryCmd
  .command('record')
  .description('Manually record an accepted/rejected fix outcome')
  .requiredOption('--signature <text>', 'Fix signature')
  .requiredOption('--outcome <accepted|rejected>', 'Outcome')
  .option('--summary <text>', 'Summary')
  .option('--language <lang>', 'Language')
  .option('--provider <provider>', 'Provider')
  .option('--model <model>', 'Model')
  .action((options) => {
    const entry = recordTeamMemory({
      signature: opt(options, 'signature'),
      outcome: opt(options, 'outcome'),
      summary: opt(options, 'summary') || '',
      language: opt(options, 'language') || 'unknown',
      provider: opt(options, 'provider') || 'unknown',
      model: opt(options, 'model') || 'unknown',
    }, { rootDir: process.cwd() });
    formatSuccess(`Recorded memory entry ${entry.id}`);
  });

memoryCmd
  .command('sources')
  .description('List detected memory adapters/sources')
  .option('--json', 'Output JSON')
  .action((options) => {
    const sources = detectMemorySources({ rootDir: process.cwd() });
    if (wantsJsonOutput(options)) {
      console.log(JSON.stringify({ sources }, null, 2));
      return;
    }
    for (const source of sources) {
      const state = source.exists
        ? `${source.entryCount || 0} entries`
        : 'missing';
      console.log(`${source.platform}: ${source.path} (${state})`);
    }
  });

function normalizeDiffIntelInput(input = '') {
  const raw = String(input || '').trim();
  if (!raw) return '';
  if (raw.includes('```diff')) {
    return raw.split('```diff')[1].split('```')[0].trim();
  }
  if (raw.startsWith('```') && raw.endsWith('```')) {
    return raw.slice(3, -3).trim();
  }
  return raw;
}

program
  .command('diff-intel [diffFile]')
  .description('Analyze a unified diff for risk hotspots and hunk-level intelligence')
  .option('--stdin', 'Read diff input from stdin')
  .option('--risk <risk>', 'Risk filter: all, high, medium, low', 'all')
  .option('--top <n>', 'Top hotspot rows to print', parseInt, 8)
  .option('--json', 'Output JSON')
  .action(async (diffFile, options) => {
    try {
      let input = '';
      if (opt(options, 'stdin')) {
        input = await readStdin();
      }
      if (!input && diffFile) {
        input = readFileSync(path.resolve(String(diffFile)), 'utf8');
      }
      if (!String(input || '').trim()) {
        throw new Error('Provide diff input via [diffFile] or --stdin.');
      }
      const normalized = normalizeDiffIntelInput(input);
      const intel = buildDiffIntelligence(normalized);
      if (optFlag(options, 'json')) {
        console.log(JSON.stringify({
          generatedAt: new Date().toISOString(),
          input: {
            source: opt(options, 'stdin') ? 'stdin' : path.resolve(String(diffFile || '')),
            lines: normalized.split('\n').length,
          },
          intelligence: intel,
        }, null, 2));
        return;
      }
      console.log('');
      console.log(formatDiffIntelligenceReport(intel, { risk: opt(options, 'risk'), top: opt(options, 'top') }));
      console.log('');
    } catch (error) {
      formatError(error.message || String(error));
      exitWithCode(1);
    }
  });

// ─── Patch Preview Command ──────────────────────────────

const patchCmd = program
  .command('patch')
  .description('Patch workflows for incident-driven preview and risk planning');

patchCmd
  .command('preview <incidentId>')
  .description('Preview generated patch from incident id with risk hotspots and rollback plan')
  .option('--workspace <path>', 'Workspace root for runtime state', process.cwd())
  .option('--risk', 'Include risk hotspot analysis')
  .option('--rollback-plan', 'Include rollback plan')
  .option('--verify <command>', 'Temporarily apply preview diff, run a validation command, then rollback')
  .option('--verify-timeout <sec>', 'Verification command timeout in seconds', parseInt, Number(getConfig('patchPreviewVerifyTimeout') || 300))
  .option('--provider <provider>', 'LLM provider')
  .option('--model <model>', 'LLM model')
  .option('--api-key <key>', 'Override API key')
  .option('--base-url <url>', 'Override API base URL')
  .option('--provider-fallbacks <provider...>', 'Ordered fallback providers to try if primary fails')
  .option('--provider-auto-fallback', 'Auto-append standard fallback providers')
  .option('--no-provider-auto-fallback', 'Disable automatic provider fallback chain')
  .option('--no-calibrate-confidence', 'Disable historical confidence calibration')
  .option('--json', 'Output JSON')
  .action(async (incidentId, options) => {
    const workspaceRoot = path.resolve(opt(options, 'workspace') || process.cwd());
    const event = findIncidentEventById(incidentId, workspaceRoot);
    if (!event?.block) {
      throw new Error(`Incident id not found: ${incidentId}`);
    }
    const result = await analyzeFixDetailed(event.block, {
      ...options,
      noSpinner: true,
    });
    const diff = extractDiff(result.raw) || '';
    const diffBody = diff ? diffBodyFromSection(diff) : '';
    const risk = opt(options, 'risk') ? (diffBody ? buildDiffIntelligence(diffBody) : { summary: { totalHunks: 0, highRisk: 0, mediumRisk: 0, lowRisk: 0 }, hotspots: [], hunks: [] }) : null;
    const rollback = opt(options, 'rollbackPlan') ? buildRollbackPlan(diffBody) : null;
    const verify = runPatchPreviewVerification({
      diffBody,
      verifyCommand: opt(options, 'verify') || String(getConfig('patchPreviewVerifyCommand') || ''),
      verifyTimeoutSec: opt(options, 'verifyTimeout'),
      workspaceRoot,
    });
    const payload = {
      incidentId,
      message: event.message,
      rootCause: event.rootCause || '',
      suggestion: event.suggestion || '',
      diff,
      risk,
      rollbackPlan: rollback,
      verify,
    };
    if (optFlag(options, 'json')) {
      console.log(JSON.stringify(payload, null, 2));
      return;
    }
    console.log(chalk.bold('\n🧩 Patch Preview'));
    console.log(`Incident: ${incidentId}`);
    console.log(`Message: ${event.message}`);
    if (event.rootCause) console.log(`Root Cause: ${event.rootCause}`);
    if (event.suggestion) console.log(`One-line Fix: ${event.suggestion}`);
    console.log('');
    if (diff) {
      console.log(diff);
    } else {
      formatWarning('No diff section produced by provider output.');
    }
    if (risk) {
      console.log(chalk.bold('\n⚠️ Risk Hotspots'));
      console.log(`Hunks: ${risk.summary.totalHunks} • high: ${risk.summary.highRisk} • medium: ${risk.summary.mediumRisk} • low: ${risk.summary.lowRisk}`);
      for (const hotspot of (risk.hotspots || []).slice(0, 8)) {
        console.log(`- [${hotspot.risk}] ${hotspot.filePath || hotspot.file || 'unknown'}:${hotspot.startLine || hotspot.line || '?'} ${hotspot.summary || ''}`);
      }
    }
    if (rollback) {
      console.log(chalk.bold('\n↩ Rollback Plan'));
      rollback.steps.forEach((step, idx) => {
        console.log(`${idx + 1}. ${step}`);
      });
      if (rollback.files.length) {
        console.log(chalk.dim(`Touched files: ${rollback.files.join(', ')}`));
      }
    }
    if (verify.enabled) {
      console.log(chalk.bold('\n🧪 Verification'));
      console.log(`Command: ${verify.verifyCommand}`);
      console.log(`Status: ${verify.status}`);
      if (verify.validate?.exitCode !== null && verify.validate?.exitCode !== undefined) {
        console.log(`Exit Code: ${verify.validate.exitCode}`);
      }
      if (verify.validate?.output) {
        console.log(chalk.dim(String(verify.validate.output).slice(0, 900)));
      } else if (verify.applyCheck?.output) {
        console.log(chalk.dim(String(verify.applyCheck.output).slice(0, 900)));
      }
    }
  });

// ─── Run Command ─────────────────────────────────────────

program
  .command('run <command...>')
  .description('Execute a command and analyze any errors')
  .option('-p, --provider <provider>', PROVIDER_OPTION_DESC)
  .option('-m, --model <model>', 'LLM model name')
  .option('--api-key <key>', 'Override API key for the selected provider')
  .option('--base-url <url>', 'Override API base URL for the selected provider')
  .option('--provider-fallbacks <provider...>', 'Ordered fallback providers to try if primary fails')
  .option('--provider-auto-fallback', 'Auto-append standard fallback providers')
  .option('--no-provider-auto-fallback', 'Disable automatic provider fallback chain')
  .option('--context <path...>', 'Extra file(s) or project root for context')
  .option('--prompt <name>', 'Force a prompt template name')
  .option('--prompt-top-k <n>', 'Number of runtime prompt templates to include', parseInt)
  .option('--prompt-max-chars <n>', 'Maximum runtime prompt context characters', parseInt)
  .option('--prompt-env <env>', 'Prompt environment: auto, dev, or prod')
  .option('--prompt-custom-paths <path...>', 'Additional prompt template directories/files')
  .option('--mcp', 'Enable MCP tool calling for extra context')
  .option('--no-mcp', 'Disable MCP tool calling for extra context')
  .option('--mcp-timeout-ms <ms>', 'MCP call timeout in milliseconds', parseInt)
  .option('--mcp-max-context-chars <n>', 'Maximum MCP context characters', parseInt)
  .option('--mcp-max-calls <n>', 'Maximum MCP server calls per run', parseInt)
  .option('--mcp-env <env>', 'MCP environment: auto, dev, or prod')
  .option('--mcp-custom-paths <path...>', 'Additional MCP adapter paths')
  .option('--rag', 'Enable local RAG context from indexed docs/code')
  .option('--rag-top-k <n>', 'Number of RAG citations to include', parseInt)
  .option('--rag-max-chars <n>', 'Maximum RAG context characters', parseInt)
  .option('--rag-env <env>', 'RAG environment: auto, dev, or prod')
  .option('--multi-agent', 'Enable parallel triage lanes with consensus merge')
  .option('--triage-env <env>', 'Triage environment: auto, dev, or prod')
  .option('--triage-profile <profile>', 'Triage profile: auto, lean, standard, or deep')
  .option('--no-calibrate-confidence', 'Disable historical confidence calibration')
  .option('--no-skills', 'Disable skills auto-detection context')
  .option('--skills-env <env>', 'Skills environment: auto, dev, or prod')
  .option('--memory', 'Enable memory runtime context from team fix outcomes')
  .option('--no-memory', 'Disable memory runtime context')
  .option('--memory-top-k <n>', 'Number of memory matches to include', parseInt)
  .option('--memory-max-chars <n>', 'Maximum memory context characters', parseInt)
  .option('--memory-env <env>', 'Memory environment: auto, dev, or prod')
  .option('--security', 'Focus on defensive security hardening')
  .option('--context-lines <n>', 'Max lines per snippet for context', parseInt)
  .option('--context-max-files <n>', 'Max files to include for context', parseInt)
  .option('--context-max-bytes <bytes>', 'Max file size (bytes) for full context', parseInt)
  .option('--json', 'Output structured JSON')
  .option('--raw', 'Output raw LLM response without formatting')
  .option('--no-cache', 'Disable response cache')
  .option('--cache-ttl <hours>', 'Cache TTL in hours', parseFloat)
  .option('--no-redact', 'Disable secret redaction')
  .option('--redact-emails', 'Redact emails as well')
  .option('--no-color', 'Disable color output')
  .option('--compact', 'Compact output (minimal lines)')
  .option('--no-highlight', 'Disable syntax highlighting')
  .option('--theme <name>', 'Color theme (neon, mono, ocean)')
  .option('--ci', 'Emit CI-native annotations and set exit code')
  .option('--ci-provider <provider>', 'CI emitter override: auto, github, gitlab, azure, teamcity, generic', 'auto')
  .action(async (commandParts, options) => {
    const cmd = commandParts.join(' ');
    let waveStop = null;

    if (options.color === false) {
      chalk.level = 0;
    }
    const customThemes = getConfig('customThemes') || {};
    const customThemesOnly = getConfig('customThemesOnly') || false;
    if (!opt(options, 'theme')) {
      options.theme = getConfig('theme');
    }
    if (shouldRenderBanner(options)) {
      renderBanner({ theme: opt(options, 'theme'), customThemes, customThemesOnly });
    }
    if (options.compact === undefined && isCiRuntime()) {
      options.compact = true;
    }
    if (options.highlight === undefined && isCiRuntime()) {
      options.highlight = false;
    }

    console.log(chalk.bold(`  🚀 Running: ${cmd}`));
    console.log('');

    try {
      const result = runCommand(cmd, {
        stdio: ['inherit', 'pipe', 'pipe'],
        timeoutMs: runCommandTimeoutMs(options),
      });

      const stdout = result.stdout || '';
      const stderr = result.stderr || '';
      const timedOut = typeof result.signal === 'string' && result.signal.length > 0 && result.status === null;
      const exitCode = typeof result.status === 'number' ? result.status : 1;

      if (stdout) process.stdout.write(stdout);
      if (stderr) process.stderr.write(stderr);

      if (timedOut) {
        formatError(`Command timed out after ${Math.round(runCommandTimeoutMs(options) / 1000)}s.`);
      }

      if (exitCode === 0 && !timedOut) {
        formatSuccess('Command completed successfully — no errors detected!');
        return;
      }

      console.log('');
      console.log(chalk.bold.red(timedOut ? '  ⏱ Execution timed out' : '  ❌ Execution failed'));
      console.log('');
      console.log(chalk.dim('  ── Raw Error Output ──'));
      if (stderr) {
        console.log(chalk.dim(stderr));
      } else if (stdout) {
        console.log(chalk.dim(stdout));
      } else {
        console.log(chalk.dim(timedOut ? '(command produced no output before timeout)' : '(no output captured)'));
      }

      const errorOutput = stderr || stdout || (timedOut ? `Command timed out after ${Math.round(runCommandTimeoutMs(options) / 1000)}s.` : `Process exited with code ${exitCode}`);

      const extraContext = [
        `Command: ${cmd}`,
        timedOut ? 'Exit: timed out (killed after timeout)' : `Exit code: ${exitCode}`,
        stdout ? `Stdout (first 2000 chars):\n${stdout.slice(0, 2000)}` : 'Stdout: (empty)',
        stderr ? `Stderr (first 2000 chars):\n${stderr.slice(0, 2000)}` : 'Stderr: (empty)',
      ].join('\n');
      const securityNote = opt(options, 'security')
        ? '\n\nSecurity mode: Focus on defensive security hardening and safe fixes.'
        : '';

      try {
        const ciAdapter = resolveCiMode(options);
        const ciMode = ciAdapter.enabled;
        const contextPaths = Array.isArray(opt(options, 'context')) ? opt(options, 'context') : (opt(options, 'context') ? [opt(options, 'context')] : []);
        const contextInfo = contextPaths.length
          ? await buildContextFromPaths({
            paths: contextPaths,
            baseDir: process.cwd(),
            options: { ...options, contextCommand: 'run', contextMode: 'analyze', contextSource: 'cli-node' },
          })
          : null;
        const mergedContext = contextInfo?.contextText
          ? `${extraContext}\n\n${contextInfo.contextText}${securityNote}`
          : `${extraContext}${securityNote}`;
        if (shouldRenderBanner(options)) {
          waveStop = startWaveAnimation('✧ ErrPilot — Self-Healing Runtime Incident Responder', { theme: opt(options, 'theme'), customThemes, customThemesOnly });
        }
        const analysisOptions = { ...options, extraContext: mergedContext, ...(waveStop ? { noSpinner: true } : {}) };

        if (optFlag(options, 'json') || opt(options, 'raw')) {
          const analysis = await analyzeErrorDetailed(errorOutput, analysisOptions);
          if (waveStop) waveStop();
          if (opt(options, 'raw')) {
            console.log(analysis.raw);
          } else {
            console.log(formatJsonResponse(analysis.raw, analysis.meta));
          }
          if (ciMode) {
            const sections = parseStructuredResponse(analysis.raw);
            const location = extractLocation(errorOutput);
            const title = sections.error_detected || 'Error detected';
            const detail = (sections.what_happened || '').split('\n')[0].trim();
            const message = detail ? `${title} — ${detail}` : title;
            console.error(buildAnnotation({ level: 'error', message, provider: ciAdapter.provider, ...location }));
          }
        } else {
          const analysis = await analyzeErrorDetailed(errorOutput, analysisOptions);
          if (waveStop) waveStop();
          if (ciMode) {
            const sections = parseStructuredResponse(analysis.raw);
            const location = extractLocation(errorOutput);
            const title = sections.error_detected || 'Error detected';
            const detail = (sections.what_happened || '').split('\n')[0].trim();
            const message = detail ? `${title} — ${detail}` : title;
            console.log(buildAnnotation({ level: 'error', message, provider: ciAdapter.provider, ...location }));
          } else {
            console.log('');
            console.log(chalk.bold('  🧠 AI Debug Analysis'));
            console.log(chalk.dim('  ─────────────────────────'));
            console.log(formatResponse(analysis.raw, { compact: optFlag(options, 'compact'), highlight: optFlag(options, 'highlight'), language: analysis.meta.language, theme: opt(options, 'theme'), customThemes, customThemesOnly, stats: analysis.meta.stats, confidence: analysis.meta.analysisConfidence, searchSuggestion: analysis.meta.searchSuggestion }));
        }
        }

        if (ciMode) process.exitCode = 1;
        else process.exitCode = exitCode || 1;
      } catch (analyzeErr) {
        if (waveStop) waveStop();
        formatError(analyzeErr.message);
        exitWithCode(1);
      }
    } catch (execError) {
      if (waveStop) waveStop();
      formatError(execError.message);
      exitWithCode(1);
    }
  });

// ─── Config Command ──────────────────────────────────────

const configCmd = program
  .command('config')
  .description('Manage ErrPilot configuration');

/**
 * Coerce CLI string values to the schema type so `errpilot config set
 * cacheTtlHours 48` stores a number, not "48" (which conf schema rejects).
 */
function coerceConfigValue(key, value) {
  const schema = getConfigSchema ? getConfigSchema()[key] : undefined;
  if (!schema) {
    throw new Error(`Unknown config key "${key}". Run \`errpilot config list\` to see valid keys.`);
  }
  const type = schema?.type;
  const raw = String(value ?? '');
  if (key === 'theme') {
    const names = getAvailableThemes(getConfig('customThemes') || {}, getConfig('customThemesOnly') || false);
    if (!names.includes(raw.trim())) {
      throw new Error(`Unknown theme "${raw}". Run \`errpilot themes list\` to see valid themes.`);
    }
  }
  if (key === 'providerFallbacks') {
    const valid = new Set(listProviderPresets().map((preset) => preset.id));
    const unknown = raw.split(',').map((part) => part.trim()).filter(Boolean).filter((item) => !valid.has(item));
    if (unknown.length) {
      throw new Error(`Unknown fallback provider(s): ${unknown.join(', ')}`);
    }
  }
  if (type === 'number') {
    const num = Number(raw);
    if (!Number.isFinite(num)) throw new Error(`Config key "${key}" expects a number.`);
    return num;
  }
  if (type === 'boolean') {
    const normalized = raw.trim().toLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
    if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
    throw new Error(`Config key "${key}" expects true/false.`);
  }
  if (type === 'array') {
    if (raw.trim().startsWith('[')) {
      try {
        const parsed = JSON.parse(raw);
        if (!Array.isArray(parsed)) throw new Error('not an array');
        return parsed;
      } catch {
        throw new Error(`Config key "${key}" expects a JSON array or comma-separated values.`);
      }
    }
    return raw.split(',').map((part) => part.trim()).filter(Boolean);
  }
  if (type === 'object') {
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
      return parsed;
    } catch {
      throw new Error(`Config key "${key}" expects a JSON object.`);
    }
  }
  return value;
}

configCmd
  .command('set <key> <value>')
  .description('Set a config value (provider, model, ollamaHost, openaiKey, etc.)')
  .action((key, value) => {
    try {
      setConfig(key, coerceConfigValue(key, value));
      formatSuccess(`Set ${key} = ${key.toLowerCase().includes('key') ? '****' : value}`);
    } catch (error) {
      formatError(error.message);
      exitWithCode(1);
    }
  });

configCmd
  .command('get <key>')
  .description('Get a config value')
  .option('--reveal', 'Show secrets in plaintext')
  .action((key, opts) => {
    const schema = getConfigSchema ? getConfigSchema()[key] : undefined;
    if (!schema) {
      formatError(`Unknown config key "${key}". Run \`errpilot config list\` to see valid keys.`);
      exitWithCode(1);
      return;
    }
    const value = getConfig(key);
    if (value !== undefined) {
      let display = value;
      if (key.toLowerCase().includes('key') && value && !opts.reveal) {
        display = '****';
      } else if (value && typeof value === 'object') {
        display = JSON.stringify(value);
      }
      console.log(`  ${key} = ${display}`);
    } else {
      formatWarning(`Config key "${key}" is not set.`);
      exitWithCode(1);
    }
  });

configCmd
  .command('list')
  .description('List all config values')
  .action(() => {
    const all = getAllConfig();
    console.log('');
    console.log(chalk.bold.white('  ⚙️  ErrPilot Configuration'));
    console.log(chalk.dim('  ─'.repeat(25)));
    for (const [key, value] of Object.entries(all)) {
      let display = value;
      if (key.toLowerCase().includes('key') && value) {
        display = '****';
      } else if (value && typeof value === 'object') {
        display = JSON.stringify(value);
      }
      const isEmpty = display === '' || display === undefined || display === null;
      console.log(`  ${chalk.cyan(key)}: ${isEmpty ? chalk.dim('(not set)') : display}`);
    }
    console.log('');
  });

configCmd
  .command('reset')
  .description('Reset all configuration to defaults')
  .action(() => {
    resetConfig();
    formatSuccess('Configuration reset to defaults.');
  });

// ─── Plugins Command ─────────────────────────────────────

program
  .command('plugins')
  .description('List available language plugins')
  .action(() => {
    const plugins = listPlugins();
    console.log('');
    console.log(chalk.bold.white('  🧩 Available Plugins'));
    console.log(chalk.dim('  ─'.repeat(25)));
    for (const plugin of plugins) {
      console.log(`  ${chalk.green('●')} ${chalk.bold(plugin.name)} ${chalk.dim(`(${plugin.language})`)}`);
    }
    console.log('');
    console.log(chalk.dim('  Want to add a plugin? Contribute at https://github.com/dakidarts/errpilot'));
    console.log('');
  });

program
  .command('plugins-stats')
  .alias('plugins-observability')
  .description('Inspect and manage plugin runtime observability history')
  .option('--section <section>', 'Section: all, summary, commands, modes, sources, languages, plugins, recent, top', 'all')
  .option('--top <n>', 'Top rows for list sections', parseInt, 5)
  .option('--recent <n>', 'Recent events to include', parseInt, 20)
  .option('--command <name>', 'Filter by command (exact)')
  .option('--mode <mode>', 'Filter by mode (exact)')
  .option('--source <name>', 'Filter by source (exact)')
  .option('--language <name>', 'Filter by resolved language (exact)')
  .option('--plugin <id>', 'Filter by plugin id (exact)')
  .option('--matched <state>', 'Filter by plugin match (true|false)')
  .option('--returned <state>', 'Filter by plugin returned context (true|false)')
  .option('--success <state>', 'Filter by success (true|false)')
  .option('--json', 'Output as JSON')
  .option('--clear', 'Clear plugin observability history before snapshot')
  .action((options) => {
    const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
    const section = String(opt(options, 'section') || 'all').trim().toLowerCase();
    const topN = Math.max(1, Number(opt(options, 'top')) || 5);
    const recentN = Math.max(1, Number(opt(options, 'recent')) || 20);
    if (opt(options, 'clear')) {
      clearPluginHistory();
    }
    const payload = getPluginObservability({
      top: topN,
      recent: recentN,
      command: opt(options, 'command') || '',
      mode: opt(options, 'mode') || '',
      source: opt(options, 'source') || '',
      language: opt(options, 'language') || '',
      pluginId: opt(options, 'plugin') || '',
      matched: opt(options, 'matched') || '',
      returned: opt(options, 'returned') || '',
      success: opt(options, 'success') || '',
    });

    if (jsonOut) {
      if (section === 'summary') console.log(JSON.stringify({ generatedAt: payload.generatedAt, summary: payload.summary, filters: payload.filters }, null, 2));
      else if (section === 'commands') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byCommand: payload.byCommand, topCommands: payload.topCommands, filters: payload.filters }, null, 2));
      else if (section === 'modes') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byMode: payload.byMode, filters: payload.filters }, null, 2));
      else if (section === 'sources') console.log(JSON.stringify({ generatedAt: payload.generatedAt, bySource: payload.bySource, topSources: payload.topSources, filters: payload.filters }, null, 2));
      else if (section === 'languages') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byLanguage: payload.byLanguage, topLanguages: payload.topLanguages, filters: payload.filters }, null, 2));
      else if (section === 'plugins') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byPlugin: payload.byPlugin, topPlugins: payload.topPlugins, filters: payload.filters }, null, 2));
      else if (section === 'recent') console.log(JSON.stringify({ generatedAt: payload.generatedAt, recent: payload.recent, filters: payload.filters }, null, 2));
      else if (section === 'top') console.log(JSON.stringify({ generatedAt: payload.generatedAt, topCommands: payload.topCommands, topLanguages: payload.topLanguages, topPlugins: payload.topPlugins, topSources: payload.topSources, filters: payload.filters }, null, 2));
      else console.log(JSON.stringify(payload, null, 2));
      return;
    }

    const summary = payload.summary || {};
    console.log('');
    console.log(chalk.bold.white('  🧩 Plugin Observability'));
    console.log(chalk.dim(`  Generated: ${payload.generatedAt || 'n/a'}`));
    if (opt(options, 'clear')) {
      console.log(chalk.dim('  State: plugin observability history cleared before snapshot'));
    }
    console.log(chalk.dim('  ─'.repeat(40)));
    if (section === 'all' || section === 'summary') {
      console.log(`  Runs: ${summary.total || 0} • matched ${summary.matched || 0} • unmatched ${summary.unmatched || 0} • match ${Math.round((Number(summary.matchRate) || 0) * 100)}%`);
      console.log(`  Returned: ${summary.returned || 0} • empty ${summary.empty || 0} • returned ${Math.round((Number(summary.returnRate) || 0) * 100)}%`);
      console.log(`  Success: ${summary.success || 0} • failed ${summary.failed || 0} • success ${Math.round((Number(summary.successRate) || 0) * 100)}%`);
      console.log(`  Avg duration: ${summary.avgDurationMs || 0}ms • avg input: ${summary.avgInputChars || 0} • avg output: ${summary.avgOutputChars || 0}`);
      console.log(`  Commands: ${summary.commands || 0} • Modes: ${summary.modes || 0} • Sources: ${summary.sources || 0} • Languages: ${summary.languages || 0} • Plugins: ${summary.plugins || 0}`);
      if (summary.lastSeen) console.log(`  Last seen: ${summary.lastSeen}`);
    }
    if (section === 'all' || section === 'top') {
      console.log(chalk.bold('\n  Top Plugins'));
      if (!(payload.topPlugins || []).length) console.log('  - none');
      (payload.topPlugins || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name || 'none'} • total ${item.total || 0} • return ${Math.round((Number(item.returnRate) || 0) * 100)}%`);
      });
      console.log(chalk.bold('\n  Top Languages'));
      if (!(payload.topLanguages || []).length) console.log('  - none');
      (payload.topLanguages || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name || 'unknown'} • total ${item.total || 0} • match ${Math.round((Number(item.matchRate) || 0) * 100)}%`);
      });
      console.log(chalk.bold('\n  Top Commands'));
      if (!(payload.topCommands || []).length) console.log('  - none');
      (payload.topCommands || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name || 'analyze'} • total ${item.total || 0} • return ${Math.round((Number(item.returnRate) || 0) * 100)}%`);
      });
    }
    if (section === 'all' || section === 'commands') {
      console.log(chalk.bold('\n  Command Breakdown'));
      const rows = Object.entries(payload.byCommand || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • matched ${item.matched || 0} • returned ${item.returned || 0} • success ${item.success || 0}`);
      });
    }
    if (section === 'all' || section === 'modes') {
      console.log(chalk.bold('\n  Mode Breakdown'));
      const rows = Object.entries(payload.byMode || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • matched ${item.matched || 0} • returned ${item.returned || 0} • success ${item.success || 0}`);
      });
    }
    if (section === 'all' || section === 'sources') {
      console.log(chalk.bold('\n  Source Breakdown'));
      const rows = Object.entries(payload.bySource || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • matched ${item.matched || 0} • returned ${item.returned || 0} • avg duration ${item.avgDurationMs || 0}ms`);
      });
    }
    if (section === 'all' || section === 'languages') {
      console.log(chalk.bold('\n  Language Breakdown'));
      const rows = Object.entries(payload.byLanguage || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • matched ${item.matched || 0} • returned ${item.returned || 0} • success ${item.success || 0}`);
      });
    }
    if (section === 'all' || section === 'plugins') {
      console.log(chalk.bold('\n  Plugin Breakdown'));
      const rows = Object.entries(payload.byPlugin || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name || 'none'}: total ${item.total || 0} • matched ${item.matched || 0} • returned ${item.returned || 0} • success ${item.success || 0}`);
      });
    }
    if (section === 'all' || section === 'recent') {
      console.log(chalk.bold('\n  Recent Runs'));
      if (!(payload.recent || []).length) console.log('  - none');
      (payload.recent || []).slice(0, recentN).forEach((event, idx) => {
        const ts = String(event.ts || '').replace('T', ' ').replace('Z', ' UTC');
        const plugin = event.pluginId || 'none';
        console.log(`  ${idx + 1}. ${event.command || 'analyze'}/${event.mode || 'analyze'} ${event.source || 'cli-node'} • ${event.resolvedLanguage || 'unknown'} • ${plugin} • matched ${event.matched ? 'yes' : 'no'} • returned ${event.returned ? 'yes' : 'no'} • ${event.success ? 'ok' : 'fail'} @ ${ts}`);
      });
    }
    console.log('');
  });

program
  .command('rollback')
  .alias('rollback-stats')
  .alias('rollback-observability')
  .description('Inspect and manage rollback snapshot/restore observability history')
  .option('--section <section>', 'Section: all, summary, operations, commands, modes, sources, recent, top', 'all')
  .option('--top <n>', 'Top rows for list sections', parseInt, 5)
  .option('--recent <n>', 'Recent events to include', parseInt, 20)
  .option('--op <name>', 'Filter by rollback op (extract|capture|restore)')
  .option('--command <name>', 'Filter by command (exact)')
  .option('--mode <mode>', 'Filter by mode (exact)')
  .option('--source <name>', 'Filter by source (exact)')
  .option('--success <state>', 'Filter by success (true|false)')
  .option('--unstage <state>', 'Filter by unstage flag (true|false)')
  .option('--json', 'Output as JSON')
  .option('--clear', 'Clear rollback observability history before snapshot')
  .action((options) => {
    const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
    const section = String(opt(options, 'section') || 'all').trim().toLowerCase();
    const topN = Math.max(1, Number(opt(options, 'top')) || 5);
    const recentN = Math.max(1, Number(opt(options, 'recent')) || 20);
    if (opt(options, 'clear')) {
      clearRollbackHistory();
    }
    const payload = getRollbackObservability({
      top: topN,
      recent: recentN,
      op: opt(options, 'op') || '',
      command: opt(options, 'command') || '',
      mode: opt(options, 'mode') || '',
      source: opt(options, 'source') || '',
      success: opt(options, 'success') || '',
      unstage: opt(options, 'unstage') || '',
    });

    if (jsonOut) {
      if (section === 'summary') console.log(JSON.stringify({ generatedAt: payload.generatedAt, summary: payload.summary, filters: payload.filters }, null, 2));
      else if (section === 'operations') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byOp: payload.byOp, topOperations: payload.topOperations, filters: payload.filters }, null, 2));
      else if (section === 'commands') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byCommand: payload.byCommand, topCommands: payload.topCommands, filters: payload.filters }, null, 2));
      else if (section === 'modes') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byMode: payload.byMode, filters: payload.filters }, null, 2));
      else if (section === 'sources') console.log(JSON.stringify({ generatedAt: payload.generatedAt, bySource: payload.bySource, topSources: payload.topSources, filters: payload.filters }, null, 2));
      else if (section === 'recent') console.log(JSON.stringify({ generatedAt: payload.generatedAt, recent: payload.recent, filters: payload.filters }, null, 2));
      else if (section === 'top') console.log(JSON.stringify({ generatedAt: payload.generatedAt, topOperations: payload.topOperations, topCommands: payload.topCommands, topSources: payload.topSources, filters: payload.filters }, null, 2));
      else console.log(JSON.stringify(payload, null, 2));
      return;
    }

    const summary = payload.summary || {};
    console.log('');
    console.log(chalk.bold.white('  ↩ Rollback Observability'));
    console.log(chalk.dim(`  Generated: ${payload.generatedAt || 'n/a'}`));
    if (opt(options, 'clear')) {
      console.log(chalk.dim('  State: rollback observability history cleared before snapshot'));
    }
    console.log(chalk.dim('  ─'.repeat(40)));
    if (section === 'all' || section === 'summary') {
      console.log(`  Events: ${summary.total || 0} • success ${summary.success || 0} • failed ${summary.failed || 0} • success ${Math.round((Number(summary.successRate) || 0) * 100)}%`);
      console.log(`  Touched: ${summary.totalTouched || 0} • restored ${summary.totalRestored || 0} • removed ${summary.totalRemoved || 0}`);
      console.log(`  Bytes captured: ${summary.totalBytesCaptured || 0} • bytes restored: ${summary.totalBytesRestored || 0}`);
      console.log(`  Avg touched/event: ${summary.avgTouched || 0} • avg duration ${summary.avgDurationMs || 0}ms`);
      console.log(`  Ops: ${summary.operations || 0} • Commands: ${summary.commands || 0} • Modes: ${summary.modes || 0} • Sources: ${summary.sources || 0}`);
      if (summary.lastSeen) console.log(`  Last seen: ${summary.lastSeen}`);
    }
    if (section === 'all' || section === 'top') {
      console.log(chalk.bold('\n  Top Operations'));
      if (!(payload.topOperations || []).length) console.log('  - none');
      (payload.topOperations || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name || 'capture'} • total ${item.total || 0} • success ${Math.round((Number(item.successRate) || 0) * 100)}% • avg touched ${item.avgTouched || 0}`);
      });
      console.log(chalk.bold('\n  Top Commands'));
      if (!(payload.topCommands || []).length) console.log('  - none');
      (payload.topCommands || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name || 'fix'} • total ${item.total || 0} • success ${Math.round((Number(item.successRate) || 0) * 100)}%`);
      });
      console.log(chalk.bold('\n  Top Sources'));
      if (!(payload.topSources || []).length) console.log('  - none');
      (payload.topSources || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name || 'cli-node'} • total ${item.total || 0} • success ${Math.round((Number(item.successRate) || 0) * 100)}%`);
      });
    }
    if (section === 'all' || section === 'operations') {
      console.log(chalk.bold('\n  Operation Breakdown'));
      const rows = Object.entries(payload.byOp || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • success ${item.success || 0} • failed ${item.failed || 0} • touched ${item.totalTouched || 0}`);
      });
    }
    if (section === 'all' || section === 'commands') {
      console.log(chalk.bold('\n  Command Breakdown'));
      const rows = Object.entries(payload.byCommand || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • success ${item.success || 0} • failed ${item.failed || 0} • bytes restored ${item.totalBytesRestored || 0}`);
      });
    }
    if (section === 'all' || section === 'modes') {
      console.log(chalk.bold('\n  Mode Breakdown'));
      const rows = Object.entries(payload.byMode || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • success ${item.success || 0} • failed ${item.failed || 0} • avg duration ${item.avgDurationMs || 0}ms`);
      });
    }
    if (section === 'all' || section === 'sources') {
      console.log(chalk.bold('\n  Source Breakdown'));
      const rows = Object.entries(payload.bySource || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • success ${item.success || 0} • failed ${item.failed || 0} • avg touched ${item.avgTouched || 0}`);
      });
    }
    if (section === 'all' || section === 'recent') {
      console.log(chalk.bold('\n  Recent Events'));
      if (!(payload.recent || []).length) console.log('  - none');
      (payload.recent || []).slice(0, recentN).forEach((event, idx) => {
        const ts = String(event.ts || '').replace('T', ' ').replace('Z', ' UTC');
        console.log(`  ${idx + 1}. ${event.op || 'capture'} ${event.command || 'fix'}/${event.mode || 'fix'} ${event.source || 'cli-node'} • touched ${event.touched || 0} • restored ${event.restored || 0} • removed ${event.removed || 0} • ${event.success ? 'ok' : 'fail'} @ ${ts}`);
      });
    }
    console.log('');
  });

// ─── Prompts Command ────────────────────────────────────

const promptsCmd = program
  .command('prompts')
  .description('List and inspect prompt templates');

promptsCmd
  .command('list')
  .description('List available prompt templates with metadata')
  .option('--tag-only <tag>', 'Filter templates by tag')
  .option('--sort <mode>', 'Sort by "name" or "tag-count"', 'name')
  .option('--format <mode>', 'Output format: table, json, plain, markdown, csv', 'table')
  .option('--no-header', 'Omit header for plain/markdown/csv output')
  .option('--columns <list>', 'Comma-separated columns (name,title,tags,summary)')
  .option('--json', 'Output JSON')
  .action((options) => {
    let items = listPromptTemplateMeta();
    if (opt(options, 'tagOnly')) {
      const needle = String(opt(options, 'tagOnly')).toLowerCase();
      items = items.filter(item => Array.isArray(item.tags) && item.tags.some(tag => String(tag).toLowerCase().includes(needle)));
    }
    const sortMode = String(opt(options, 'sort') || 'name').toLowerCase();
    if (sortMode === 'tag-count') {
      items = items.sort((a, b) => (b.tags?.length || 0) - (a.tags?.length || 0) || a.name.localeCompare(b.name));
    } else {
      items = items.sort((a, b) => a.name.localeCompare(b.name));
    }
    const format = String(opt(options, 'format') || 'table').toLowerCase();
    const columns = String(opt(options, 'columns') || 'name,title,tags,summary')
      .split(',')
      .map(c => c.trim())
      .filter(Boolean);
    const pickColumns = (item) => {
      const out = {};
      for (const col of columns) {
        if (col === 'name') out.name = item.name || '';
        if (col === 'title') out.title = item.title || '';
        if (col === 'tags') out.tags = item.tags || [];
        if (col === 'summary') out.summary = item.summary || '';
      }
      return out;
    };
    if (optFlag(options, 'json') || format === 'json') {
      const payload = items.map(pickColumns);
      console.log(JSON.stringify(payload, null, 2));
      return;
    }
    if (!items.length) {
      formatWarning('No prompt templates found (create ./prompts/*.md).');
      return;
    }
    if (format === 'plain') {
      const resolve = (item, col) => {
        if (col === 'name') return item.name || '';
        if (col === 'title') return item.title || '';
        if (col === 'tags') return item.tags?.length ? item.tags.join(',') : '';
        if (col === 'summary') return item.summary || '';
        return '';
      };
      if (!opt(options, 'noHeader')) {
        console.log(columns.join('\t'));
      }
      items.forEach((item) => {
        console.log(columns.map(col => resolve(item, col)).join('\t'));
      });
      return;
    }
    if (format === 'markdown') {
      const header = columns.map(col => col.charAt(0).toUpperCase() + col.slice(1)).join(' | ');
      if (!opt(options, 'noHeader')) {
        console.log(`| ${header} |`);
        console.log(`| ${columns.map(() => '---').join(' | ')} |`);
      }
      items.forEach((item) => {
        const row = columns.map((col) => {
          if (col === 'name') return item.name || '';
          if (col === 'title') return item.title || '';
          if (col === 'tags') return item.tags?.length ? item.tags.join(', ') : '';
          if (col === 'summary') return item.summary || '';
          return '';
        });
        console.log(`| ${row.join(' | ')} |`);
      });
      return;
    }
    if (format === 'csv') {
      const escape = (value) => {
        const text = String(value ?? '');
        if (text.includes(',') || text.includes('"') || text.includes('\n')) {
          return `"${text.replace(/"/g, '""')}"`;
        }
        return text;
      };
      if (!opt(options, 'noHeader')) {
        console.log(columns.map(col => escape(col)).join(','));
      }
      items.forEach((item) => {
        const row = columns.map((col) => {
          if (col === 'name') return item.name || '';
          if (col === 'title') return item.title || '';
          if (col === 'tags') return item.tags?.length ? item.tags.join(', ') : '';
          if (col === 'summary') return item.summary || '';
          return '';
        });
        console.log(row.map(escape).join(','));
      });
      return;
    }
    console.log('');
    console.log(chalk.bold.white('  🧩 Prompt Templates'));
    console.log(chalk.dim('  ─'.repeat(28)));
    for (const item of items) {
      const tagText = item.tags?.length ? item.tags.join(', ') : '—';
      const title = item.title ? ` • ${item.title}` : '';
      console.log(`  ${chalk.green('●')} ${chalk.bold(item.name)}${chalk.dim(title)}`);
      console.log(`    ${chalk.dim('tags:')} ${tagText}`);
      if (item.summary) {
        console.log(`    ${chalk.dim('summary:')} ${item.summary}`);
      }
    }
    console.log('');
  });

promptsCmd
  .command('show <name>')
  .description('Show a prompt template (metadata + content)')
  .option('--json', 'Output JSON')
  .option('--format <mode>', 'Output format: table, json, markdown, plain', 'table')
  .option('--columns <list>', 'Comma-separated columns (name,title,tags,summary,content)')
  .action((name, options) => {
    const entry = getPromptTemplate(name);
    if (!entry) {
      formatError(`Prompt template "${name}" not found.`);
      exitWithCode(1);
    }
    const columns = String(opt(options, 'columns') || 'name,title,tags,summary,content')
      .split(',')
      .map(c => c.trim())
      .filter(Boolean);
    const pick = () => {
      const out = {};
      for (const col of columns) {
        if (col === 'name') out.name = entry.name || '';
        if (col === 'title') out.title = entry.meta?.title || '';
        if (col === 'tags') out.tags = entry.meta?.tags || [];
        if (col === 'summary') out.summary = entry.summary || '';
        if (col === 'content') out.content = entry.content || '';
      }
      return out;
    };
    const format = String(opt(options, 'format') || 'table').toLowerCase();
    if (optFlag(options, 'json') || format === 'json') {
      console.log(JSON.stringify(pick(), null, 2));
      return;
    }
    if (format === 'markdown') {
      const rows = pick();
      console.log(`## ${rows.name || entry.name}`);
      columns.forEach((col) => {
        const value = rows[col];
        if (value === undefined) return;
        if (col === 'content') {
          console.log(`\n### Content\n\n${value}`.trimEnd());
        } else if (col === 'tags') {
          console.log(`- **Tags:** ${Array.isArray(value) && value.length ? value.join(', ') : '—'}`);
        } else if (col === 'summary') {
          console.log(`- **Summary:** ${value || '—'}`);
        } else if (col === 'title') {
          console.log(`- **Title:** ${value || '—'}`);
        }
      });
      return;
    }
    if (format === 'plain') {
      columns.forEach((col) => {
        if (col === 'name') console.log(`name\t${entry.name || ''}`);
        if (col === 'title') console.log(`title\t${entry.meta?.title || ''}`);
        if (col === 'tags') console.log(`tags\t${(entry.meta?.tags || []).join(',')}`);
        if (col === 'summary') console.log(`summary\t${entry.summary || ''}`);
        if (col === 'content') console.log(`content\t${entry.content || ''}`);
      });
      return;
    }
    console.log('');
    console.log(chalk.bold.white(`  📌 Prompt: ${entry.name}`));
    const tags = entry.meta?.tags?.length ? entry.meta.tags.join(', ') : '—';
    const title = entry.meta?.title ? entry.meta.title : '';
    if (title) console.log(`  Title: ${title}`);
    console.log(`  Tags: ${tags}`);
    if (entry.summary) console.log(`  Summary: ${entry.summary}`);
    console.log('');
    console.log(entry.content.trim());
    console.log('');
  });

promptsCmd
  .command('search <query>')
  .description('Search prompt templates by name, title, tags, or summary')
  .option('--tag <tag>', 'Filter by tag')
  .option('--tag-only', 'Search only tags (ignores name/title/summary)')
  .option('--title-only', 'Search only prompt titles')
  .option('--json', 'Output JSON')
  .action((query, options) => {
    const needle = String(query || '').toLowerCase();
    const tagNeedle = opt(options, 'tag') ? String(opt(options, 'tag')).toLowerCase() : '';
    const items = listPromptTemplateMeta().filter((item) => {
      const name = String(item.name || '').toLowerCase();
      const title = String(item.title || '').toLowerCase();
      const summary = String(item.summary || '').toLowerCase();
      const tags = Array.isArray(item.tags) ? item.tags.map(t => String(t).toLowerCase()) : [];
      const tagMatch = tagNeedle ? tags.some(t => t.includes(tagNeedle)) : true;
      if (!tagMatch) return false;
      if (opt(options, 'tagOnly')) {
        return tags.some(t => t.includes(needle));
      }
      if (opt(options, 'titleOnly')) {
        return title.includes(needle);
      }
      return name.includes(needle) || title.includes(needle) || summary.includes(needle) || tags.some(t => t.includes(needle));
    });
    if (optFlag(options, 'json')) {
      console.log(JSON.stringify(items, null, 2));
      return;
    }
    if (!items.length) {
      formatWarning(`No prompt templates matched "${query}".`);
      return;
    }
    console.log('');
    console.log(chalk.bold.white(`  🔎 Prompt Search (${items.length})`));
    console.log(chalk.dim('  ─'.repeat(26)));
    for (const item of items) {
      const tagText = item.tags?.length ? item.tags.join(', ') : '—';
      const title = item.title ? ` • ${item.title}` : '';
      console.log(`  ${chalk.green('●')} ${chalk.bold(item.name)}${chalk.dim(title)}`);
      console.log(`    ${chalk.dim('tags:')} ${tagText}`);
      if (item.summary) {
        console.log(`    ${chalk.dim('summary:')} ${item.summary}`);
      }
    }
    console.log('');
  });

promptsCmd
  .command('tags')
  .description('List prompt tags and counts')
  .option('--top <n>', 'Limit to the top N tags', parseInt)
  .option('--contains <query>', 'Filter tags by substring')
  .option('--min-count <n>', 'Filter tags with count >= N', parseInt)
  .option('--sort <mode>', 'Sort by "name" or "count"', 'count')
  .option('--reverse', 'Reverse the sort order')
  .option('--format <mode>', 'Output format: table, json, plain, markdown, csv', 'table')
  .option('--no-header', 'Omit header for plain output')
  .option('--jsonl', 'Output JSON Lines for streaming pipelines')
  .option('--group-by <mode>', 'Group tags (first-letter, count-bucket)')
  .option('--json', 'Output JSON')
  .action((options) => {
    const items = listPromptTemplateMeta();
    const counts = {};
    for (const item of items) {
      const tags = Array.isArray(item.tags) ? item.tags : [];
      tags.forEach((tag) => {
        const key = String(tag);
        counts[key] = (counts[key] || 0) + 1;
      });
    }
    let list = Object.entries(counts)
      .map(([tag, count]) => ({ tag, count }));
    if (opt(options, 'minCount') && Number.isFinite(opt(options, 'minCount'))) {
      list = list.filter(entry => entry.count >= opt(options, 'minCount'));
    }
    if (opt(options, 'contains')) {
      const needle = String(opt(options, 'contains')).toLowerCase();
      list = list.filter(entry => String(entry.tag).toLowerCase().includes(needle));
    }
    const sortMode = String(opt(options, 'sort') || 'count').toLowerCase();
    if (sortMode === 'name') {
      list = list.sort((a, b) => a.tag.localeCompare(b.tag));
    } else {
      list = list.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
    }
    if (opt(options, 'reverse')) {
      list = list.reverse();
    }
    if (opt(options, 'top') && Number.isFinite(opt(options, 'top'))) {
      list = list.slice(0, opt(options, 'top'));
    }
    const format = String(opt(options, 'format') || 'table').toLowerCase();
    if (optFlag(options, 'jsonl')) {
      list.forEach((entry) => {
        console.log(JSON.stringify(entry));
      });
      return;
    }
    if (optFlag(options, 'json') || format === 'json') {
      console.log(JSON.stringify(list, null, 2));
      return;
    }
    if (!list.length) {
      formatWarning('No prompt tags found.');
      return;
    }
    console.log('');
    const groupMode = String(opt(options, 'groupBy') || '').toLowerCase();
    const groupByFirstLetter = groupMode === 'first-letter';
    const groupByBucket = groupMode === 'count-bucket';
    const buildBuckets = () => {
      const buckets = {
        '1': [],
        '2-3': [],
        '4-9': [],
        '10+': [],
      };
      list.forEach(({ tag, count }) => {
        if (count <= 1) buckets['1'].push({ tag, count });
        else if (count <= 3) buckets['2-3'].push({ tag, count });
        else if (count <= 9) buckets['4-9'].push({ tag, count });
        else buckets['10+'].push({ tag, count });
      });
      return buckets;
    };
    const buildFirstLetterGroups = () => {
      const groups = {};
      list.forEach(({ tag, count }) => {
        const key = String(tag).charAt(0).toUpperCase() || '#';
        if (!groups[key]) groups[key] = [];
        groups[key].push({ tag, count });
      });
      return groups;
    };
    if (format === 'plain') {
      if (!opt(options, 'noHeader')) {
        console.log('tag\tcount');
      }
      if (groupByBucket) {
        const buckets = buildBuckets();
        Object.keys(buckets).forEach((key) => {
          if (!buckets[key].length) return;
          if (!opt(options, 'noHeader')) console.log(`# ${key}`);
          buckets[key].forEach(({ tag, count }) => console.log(`${tag}\t${count}`));
        });
      } else if (groupByFirstLetter) {
        const groups = buildFirstLetterGroups();
        Object.keys(groups).sort().forEach((key) => {
          if (!groups[key].length) return;
          if (!opt(options, 'noHeader')) console.log(`# ${key}`);
          groups[key].forEach(({ tag, count }) => console.log(`${tag}\t${count}`));
        });
      } else {
        list.forEach(({ tag, count }) => {
          console.log(`${tag}\t${count}`);
        });
      }
      return;
    }
    if (format === 'markdown') {
      const renderMarkdown = (items) => {
        console.log('| Tag | Count |');
        console.log('| --- | ---: |');
        items.forEach(({ tag, count }) => {
          console.log(`| ${tag} | ${count} |`);
        });
      };
      if (groupByBucket) {
        const buckets = buildBuckets();
        Object.keys(buckets).forEach((key) => {
          if (!buckets[key].length) return;
          console.log(`\n### ${key}`);
          renderMarkdown(buckets[key]);
        });
      } else if (groupByFirstLetter) {
        const groups = buildFirstLetterGroups();
        Object.keys(groups).sort().forEach((key) => {
          if (!groups[key].length) return;
          console.log(`\n### ${key}`);
          renderMarkdown(groups[key]);
        });
      } else {
        renderMarkdown(list);
      }
      return;
    }
    if (format === 'csv') {
      if (!opt(options, 'noHeader')) {
        console.log('tag,count');
      }
      list.forEach(({ tag, count }) => {
        const safe = String(tag).includes(',') ? `"${String(tag).replace(/"/g, '""')}"` : tag;
        console.log(`${safe},${count}`);
      });
      return;
    }
    if (groupByFirstLetter || groupByBucket) {
      console.log(chalk.bold.white('  🏷  Prompt Tags'));
      console.log(chalk.dim('  ─'.repeat(22)));
      const groups = groupByBucket ? buildBuckets() : buildFirstLetterGroups();
      const keys = groupByBucket ? ['1', '2-3', '4-9', '10+'] : Object.keys(groups).sort();
      keys.forEach((key) => {
        if (!groups[key] || groups[key].length === 0) return;
        console.log(chalk.dim(`  ${key}`));
        groups[key].forEach(({ tag, count }) => {
          console.log(`    ${chalk.green('●')} ${chalk.bold(tag)} ${chalk.dim(`(${count})`)}`);
        });
      });
    } else {
      console.log(chalk.bold.white('  🏷  Prompt Tags'));
      console.log(chalk.dim('  ─'.repeat(22)));
      list.forEach(({ tag, count }) => {
        console.log(`  ${chalk.green('●')} ${chalk.bold(tag)} ${chalk.dim(`(${count})`)}`);
      });
    }
    console.log('');
  });

promptsCmd
  .command('sources')
  .description('List detected prompt template sources and template coverage')
  .option('--custom-paths <path...>', 'Additional prompt template directories/files')
  .option('--json', 'Output JSON')
  .action((options) => {
    const sources = detectPromptSources({
      rootDir: process.cwd(),
      customPaths: opt(options, 'customPaths'),
    });
    if (optFlag(options, 'json')) {
      console.log(JSON.stringify(sources, null, 2));
      return;
    }
    console.log('');
    console.log(chalk.bold.white('  🧭 Prompt Sources'));
    console.log(chalk.dim('  ─'.repeat(24)));
    for (const source of sources) {
      const exists = source.exists ? chalk.green('yes') : chalk.dim('no');
      const count = Number(source.templateCount || 0);
      console.log(`  ${chalk.bold(source.platform || source.id)} ${chalk.dim(`[${source.id}]`)}`);
      console.log(`    path: ${source.path}`);
      console.log(`    kind: ${source.kind} • exists: ${exists} • templates: ${count}`);
    }
    console.log('');
  });

promptsCmd
  .command('stats')
  .description('Show prompt runtime statistics across detected sources')
  .option('--custom-paths <path...>', 'Additional prompt template directories/files')
  .option('--json', 'Output JSON')
  .action((options) => {
    const stats = getPromptStats({
      rootDir: process.cwd(),
      customPaths: opt(options, 'customPaths'),
    });
    if (optFlag(options, 'json')) {
      console.log(JSON.stringify(stats, null, 2));
      return;
    }
    console.log('');
    console.log(chalk.bold.white('  📊 Prompt Runtime Stats'));
    console.log(chalk.dim('  ─'.repeat(30)));
    console.log(`  Total templates: ${stats.total || 0}`);
    const env = stats.byEnvironment || {};
    console.log(`  Environment: dev ${env.dev || 0} • prod ${env.prod || 0} • auto ${env.auto || 0}`);
    const modes = stats.byMode || {};
    console.log(`  Modes: analyze ${modes.analyze || 0} • fix ${modes.fix || 0} • any ${modes.any || 0}`);
    console.log(chalk.bold('\n  Top Sources'));
    if (!(stats.sourceBreakdown || []).length) console.log('  - none');
    (stats.sourceBreakdown || []).forEach((item, idx) => {
      console.log(`  ${idx + 1}. ${item.source || 'unknown'} • ${item.count || 0}`);
    });
    console.log(chalk.bold('\n  Top Tags'));
    if (!(stats.topTags || []).length) console.log('  - none');
    (stats.topTags || []).forEach((item, idx) => {
      console.log(`  ${idx + 1}. ${item.tag || 'untagged'} • ${item.count || 0}`);
    });
    console.log('');
  });

const promptsCacheCmd = promptsCmd
  .command('cache')
  .description('Manage the prompt index cache');

promptsCacheCmd
  .command('inspect')
  .description('Show prompt cache metadata')
  .option('--json', 'Output JSON')
  .option('--format <mode>', 'Output format: table, plain, json, jsonl', 'table')
  .option('--no-header', 'Omit header for table/plain output')
  .action((options) => {
    const info = getPromptCacheInfo();
    const ageSeconds = info.generatedAt ? Math.max(0, Math.floor((Date.now() - info.generatedAt) / 1000)) : null;
    const payload = { ...info, ageSeconds };
    const format = String(opt(options, 'format') || 'table').toLowerCase();
    if (optFlag(options, 'json') || format === 'json') {
      console.log(JSON.stringify(payload, null, 2));
      return;
    }
    if (format === 'jsonl') {
      console.log(JSON.stringify(payload));
      return;
    }
    const rows = [
      ['dir', payload.dir],
      ['file', payload.path],
      ['exists', payload.exists ? 'yes' : 'no'],
      ['items', String(payload.items)],
      ['age', ageSeconds === null ? 'n/a' : `${ageSeconds}s`],
    ];
    if (format === 'plain') {
      if (!opt(options, 'noHeader')) {
        console.log('key\tvalue');
      }
      rows.forEach(([k, v]) => console.log(`${k}\t${v}`));
      return;
    }
    if (!opt(options, 'noHeader')) {
      console.log('');
      console.log(chalk.bold.white('  🧊 Prompt Cache'));
      console.log(chalk.dim('  ─'.repeat(22)));
    }
    const maxKey = Math.max(...rows.map(r => r[0].length), 6);
    rows.forEach(([k, v]) => {
      const prefix = opt(options, 'noHeader') ? '' : '  ';
      console.log(`${prefix}${k.padEnd(maxKey)}  ${v}`);
    });
    if (!opt(options, 'noHeader')) {
      console.log('');
    }
  });

promptsCacheCmd
  .command('rebuild')
  .description('Rebuild the prompt index cache')
  .action(() => {
    const items = rebuildPromptCache();
    formatSuccess(`Prompt cache rebuilt (${items.length} templates).`);
  });

promptsCacheCmd
  .command('clear')
  .description('Delete the prompt index cache file')
  .action(() => {
    const info = clearPromptCacheFile();
    formatSuccess(`Prompt cache cleared (${info.path}).`);
  });

// ─── Providers Command ───────────────────────────────────

const providersCmd = program
  .command('providers')
  .description('List and inspect supported providers');

providersCmd
  .option('--provider <id>', 'Show details for a provider id')
  .option('--active', 'Show only the active provider')
  .option('--json', 'Output JSON')
  .option('--jsonl', 'Output JSON Lines')
  .option('--perf', 'Include provider performance metrics')
  .option('--hint-only', 'Output only missing-key hints (CI-friendly)')
  .option('--env', 'Print export lines for provider API keys')
  .option('--missing', 'Show only providers missing API keys')
  .option('--details', 'Include all fields')
  .action((options) => {
    const presets = listProviderPresets();
    const allConfig = getAllConfig();
    const activeProvider = allConfig.provider || 'ollama';
    const parseFallbackList = (value) => {
      if (Array.isArray(value)) return value.map((item) => String(item || '').trim()).filter(Boolean);
      if (typeof value === 'string') return value.split(/[,\n]/g).map((item) => item.trim()).filter(Boolean);
      return [];
    };
    const parseBool = (value, fallback = true) => {
      if (typeof value === 'boolean') return value;
      if (typeof value === 'number') return value !== 0;
      if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
        if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
      }
      return fallback;
    };
    const configuredFallbacks = parseFallbackList(allConfig.providerFallbacks)
      .filter((item, index, arr) => arr.indexOf(item) === index)
      .filter((item) => item !== activeProvider);
    const autoFallbackEnabled = parseBool(allConfig.providerAutoFallback, true);

    const perf = opt(options, 'perf') ? getProviderMetrics() : {};
    let list = presets.map(preset => {
      const envKey = preset.apiKeyEnv || '';
      const configKey = preset.apiKeyConfig || '';
      const modelKey = preset.modelConfig || '';
      const envValue = envKey ? process.env[envKey] : '';
      const cfgValue = configKey ? allConfig[configKey] : '';
      const hasKey = (preset.type === 'ollama' || preset.type === 'lmstudio')
        ? true
        : Boolean(envValue || cfgValue);
      const perfEntry = perf[preset.id];
      return {
        id: preset.id,
        label: preset.label || preset.id,
        type: preset.type,
        baseUrl: preset.baseUrl || '',
        apiKeyEnv: envKey,
        apiKeyConfig: configKey,
        modelConfig: modelKey,
        hasKey,
        active: preset.id === activeProvider,
        deprecated: Boolean(preset.deprecated),
        fallbackProviders: preset.id === activeProvider ? configuredFallbacks : [],
        fallbackAuto: preset.id === activeProvider ? autoFallbackEnabled : false,
        perf: perfEntry || null,
      };
    });

    if (!opt(options, 'provider')) {
      list = list.filter(p => !p.deprecated);
    }

    if (opt(options, 'provider')) {
      list = list.filter(p => p.id === opt(options, 'provider'));
      if (list.length === 0) {
        formatError(`Unknown provider "${opt(options, 'provider')}".`);
        exitWithCode(1);
      }
    }

    if (opt(options, 'active')) {
      list = list.filter(p => p.active);
    }

    if (opt(options, 'missing')) {
      list = list.filter(p => !p.hasKey);
    }

    if (optFlag(options, 'hintOnly')) {
      list = list.filter(p => !p.hasKey);
    }

    if (optFlag(options, 'jsonl') && optFlag(options, 'hintOnly')) {
      list
        .filter(p => !p.hasKey)
        .forEach((p) => {
          const lines = [];
          if (p.apiKeyEnv) lines.push(`export ${p.apiKeyEnv}=YOUR_KEY`);
          if (p.apiKeyConfig) lines.push(`errpilot config set ${p.apiKeyConfig} YOUR_KEY`);
          if (lines.length) {
            console.log(JSON.stringify({
              id: p.id,
              hints: lines,
              baseUrl: p.baseUrl || '',
              host: p.baseUrl || '',
            }));
          }
        });
      return;
    }

    if (optFlag(options, 'json') && optFlag(options, 'hintOnly')) {
      const hints = list
        .filter(p => !p.hasKey)
        .map((p) => {
          const lines = [];
          if (p.apiKeyEnv) lines.push(`export ${p.apiKeyEnv}=YOUR_KEY`);
          if (p.apiKeyConfig) lines.push(`errpilot config set ${p.apiKeyConfig} YOUR_KEY`);
          return {
            id: p.id,
            hints: lines,
            baseUrl: p.baseUrl || '',
            host: p.baseUrl || '',
          };
        })
        .filter(entry => entry.hints.length);
      console.log(JSON.stringify({ hints }, null, 2));
      return;
    }

    if (optFlag(options, 'jsonl')) {
      list.forEach((p) => {
        console.log(JSON.stringify(p));
      });
      return;
    }

    if (optFlag(options, 'json')) {
      console.log(JSON.stringify(list, null, 2));
      return;
    }

    if (optFlag(options, 'hintOnly')) {
      list
        .filter(p => !p.hasKey)
        .forEach((p) => {
          const lines = [];
          if (p.apiKeyEnv) lines.push(`export ${p.apiKeyEnv}=YOUR_KEY`);
          if (p.apiKeyConfig) lines.push(`errpilot config set ${p.apiKeyConfig} YOUR_KEY`);
          if (lines.length) {
            console.log(`${p.id}: ${lines.join(' | ')}`);
          }
        });
      return;
    }

    if (opt(options, 'env')) {
      for (const p of list) {
        if (!p.apiKeyEnv) continue;
        console.log(`export ${p.apiKeyEnv}=`);
      }
      return;
    }

    console.log('');
    console.log(chalk.bold.white('  🔌 Providers'));
    console.log(chalk.dim('  ─'.repeat(20)));
    for (const p of list) {
      const status = p.active ? chalk.green('active') : chalk.dim('idle');
      const keyStatus = p.hasKey ? chalk.green('key set') : chalk.yellow('key missing');
      console.log(`  ${chalk.cyan(p.id)} ${chalk.dim(`(${p.label})`)} — ${status}, ${keyStatus}`);
      if (opt(options, 'perf') && p.perf) {
        const avg = Number.isFinite(p.perf.avgLatencyMs) ? `${Math.round(p.perf.avgLatencyMs)}ms` : 'n/a';
        const last = Number.isFinite(p.perf.lastLatencyMs) ? `${Math.round(p.perf.lastLatencyMs)}ms` : 'n/a';
        const rate = Number.isFinite(p.perf.successRate) ? `${p.perf.successRate}% ok` : 'n/a';
        const model = p.perf.lastModel ? ` · model ${p.perf.lastModel}` : '';
        console.log(`    perf: avg ${avg} · last ${last} · ${rate}${model}`);
      }
      if (opt(options, 'details')) {
        if (p.baseUrl) console.log(`    baseUrl: ${p.baseUrl}`);
        if (p.apiKeyEnv) console.log(`    env: ${p.apiKeyEnv}`);
        if (p.apiKeyConfig) console.log(`    config: ${p.apiKeyConfig}`);
        if (p.modelConfig) console.log(`    model: ${p.modelConfig}`);
        console.log(`    type: ${p.type}`);
      }
      if (p.active) {
        const manual = Array.isArray(p.fallbackProviders) && p.fallbackProviders.length
          ? p.fallbackProviders.join(', ')
          : '(none)';
        console.log(`    fallback: ${p.fallbackAuto ? 'auto+manual' : 'manual only'} · manual chain ${manual}`);
      }
    }
    console.log('');
  });

providersCmd
  .command('doctor')
  .description('Check provider connectivity and model availability (best effort)')
  .option('--provider <id>', 'Check a specific provider id')
  .option('--active', 'Check only the active provider')
  .option('--model <name>', 'Override model for checks')
  .option('--base-url <url>', 'Override base URL/host for checks')
  .option('--timeout <ms>', 'Request timeout in ms', parseInt, 5000)
  .option('--auto', 'Auto-detect common local provider hosts')
  .option('--probe', 'Send a tiny completion to validate auth + model')
  .option('--latency', 'Show latency timing in output')
  .option('--hint-only', 'Print only actionable hints (CI-friendly)')
  .option('--jsonl', 'Output JSON Lines (one per provider)')
  .option('--doctor-all', 'Alias for checking all providers')
  .option('--all-models [limit]', 'Print available model list when supported (optional limit)', parseInt)
  .option('--fix', 'Print suggested config commands')
  .option('--json', 'Output JSON')
  .action(async (options) => {
    const presets = listProviderPresets();
    const allConfig = getAllConfig();
    const activeProvider = allConfig.provider || 'ollama';
    const timeoutMs = Number.isFinite(opt(options, 'timeout')) ? opt(options, 'timeout') : 5000;

    let list = presets.map(preset => {
      const envKey = preset.apiKeyEnv || '';
      const configKey = preset.apiKeyConfig || '';
      const modelKey = preset.modelConfig || '';
      const envValue = envKey ? process.env[envKey] : '';
      const cfgValue = configKey ? allConfig[configKey] : '';
      const modelValue = opt(options, 'model') || (modelKey ? allConfig[modelKey] : '');
      const baseUrl = opt(options, 'baseUrl') || preset.baseUrl || '';
      return {
        id: preset.id,
        label: preset.label || preset.id,
        type: preset.type,
        baseUrl,
        apiKeyEnv: envKey,
        apiKey: envValue || cfgValue || '',
        model: modelValue,
        active: preset.id === activeProvider,
        deprecated: Boolean(preset.deprecated),
      };
    });

    if (!opt(options, 'provider')) {
      list = list.filter(p => !p.deprecated);
    }
    if (opt(options, 'provider')) {
      list = list.filter(p => p.id === opt(options, 'provider'));
      if (list.length === 0) {
        formatError(`Unknown provider "${opt(options, 'provider')}".`);
        exitWithCode(1);
      }
    }

    if (opt(options, 'active')) {
      list = list.filter(p => p.active);
    }

    const results = [];
    let autoResults = [];
    if (opt(options, 'auto')) {
      const candidates = [
        { id: 'ollama', url: 'http://localhost:11434/api/tags' },
        { id: 'lmstudio', url: 'http://localhost:1234/api/v1/models' },
        { id: 'vllm', url: 'http://localhost:8000/v1/models' },
        { id: 'localai', url: 'http://localhost:8080/v1/models' },
      ];
      autoResults = await Promise.all(candidates.map(async (c) => {
        try {
          const start = Date.now();
          const res = await fetchWithTimeout(c.url, { timeoutMs });
          return { id: c.id, url: c.url, ok: res.ok, status: res.status, latencyMs: Date.now() - start };
        } catch (err) {
          return { id: c.id, url: c.url, ok: false, status: null, error: err.message };
        }
      }));
    }
    for (const p of list) {
      let result = { id: p.id, ok: false, model: p.model || '', hasModel: null, message: '', latencyMs: null, probeLatencyMs: null };
      if (p.type === 'ollama') {
        const host = allConfig.ollamaHost || 'http://localhost:11434';
        const check = await checkOllama({ host, model: p.model, timeoutMs });
        result = { ...result, ok: check.ok, hasModel: check.hasModel, message: check.message || '', latencyMs: check.latencyMs ?? null };
        if (opt(options, 'allModels') && check.models) result.models = check.models;
        result.baseUrl = host;
        result.host = host;
      } else if (p.type === 'lmstudio') {
        const host = opt(options, 'baseUrl') || allConfig.lmstudioHost || 'http://localhost:1234';
        try {
          const start = Date.now();
          const response = await fetchWithTimeout(`${host}/api/v1/models`, { timeoutMs });
          if (!response.ok) {
            result = { ...result, ok: false, hasModel: null, message: `HTTP ${response.status}`, latencyMs: Date.now() - start };
          } else {
            const data = await response.json();
            const list = Array.isArray(data.data) ? data.data.map(m => m.id).filter(Boolean) : [];
            const hasModel = p.model ? list.includes(p.model) : null;
            result = { ...result, ok: true, hasModel, latencyMs: Date.now() - start };
            if (opt(options, 'allModels')) result.models = list;
          }
        } catch (err) {
          result = { ...result, ok: false, hasModel: null, message: err.message };
        }
        result.baseUrl = host;
        result.host = host;
        if (opt(options, 'probe')) {
          const probe = await probeLmStudio({ host, model: p.model, timeoutMs });
          result.probeOk = probe.ok;
          result.probeLatencyMs = probe.latencyMs ?? null;
          if (!probe.ok) result.probeMessage = probe.message || 'probe failed';
        }
      } else if (p.type === 'google') {
        const check = await checkGoogle({ baseUrl: p.baseUrl, apiKey: p.apiKey, model: p.model, timeoutMs });
        result = { ...result, ok: check.ok, hasModel: check.hasModel, message: check.message || '', latencyMs: check.latencyMs ?? null };
        if (opt(options, 'allModels') && check.models) result.models = check.models;
        result.baseUrl = p.baseUrl;
        result.host = p.baseUrl || '';
        if (opt(options, 'probe')) {
          const probe = await probeGoogle({ baseUrl: p.baseUrl, apiKey: p.apiKey, model: p.model, timeoutMs });
          result.probeOk = probe.ok;
          result.probeLatencyMs = probe.latencyMs ?? null;
          if (!probe.ok) result.probeMessage = probe.message || 'probe failed';
        }
      } else if (p.type === 'openai_compat') {
        const modelDiscoveryMessage = getModelDiscoveryMessage(p.id, p.baseUrl);
        const check = modelDiscoveryMessage
          ? {
            ok: Boolean(p.apiKey && p.baseUrl),
            hasModel: null,
            models: [],
            message: modelDiscoveryMessage,
            latencyMs: null,
          }
          : await checkOpenAICompat({ baseUrl: p.baseUrl, apiKey: p.apiKey, model: p.model, timeoutMs });
        result = { ...result, ok: check.ok, hasModel: check.hasModel, message: check.message || '', latencyMs: check.latencyMs ?? null };
        if (opt(options, 'allModels') && check.models) result.models = check.models;
        result.baseUrl = p.baseUrl;
        result.host = p.baseUrl || '';
        if (opt(options, 'probe')) {
          const probe = await probeOpenAICompat({ baseUrl: p.baseUrl, apiKey: p.apiKey, model: p.model, timeoutMs });
          result.probeOk = probe.ok;
          result.probeLatencyMs = probe.latencyMs ?? null;
          if (!probe.ok) result.probeMessage = probe.message || 'probe failed';
          if (modelDiscoveryMessage) result.ok = probe.ok;
        }
      } else if (p.type === 'anthropic') {
        const ok = Boolean(p.apiKey);
        result = { ...result, ok, hasModel: null, message: ok ? 'auth key set (connectivity check not supported)' : 'API key missing' };
        result.baseUrl = p.baseUrl;
        result.host = p.baseUrl || '';
        if (opt(options, 'probe')) {
          const probe = await probeAnthropic({ baseUrl: p.baseUrl, apiKey: p.apiKey, model: p.model, timeoutMs });
          result.probeOk = probe.ok;
          result.probeLatencyMs = probe.latencyMs ?? null;
          if (!probe.ok) result.probeMessage = probe.message || 'probe failed';
        }
      } else {
        result = { ...result, ok: false, hasModel: null, message: 'Unsupported provider type' };
      }
      results.push(result);
    }

    if (optFlag(options, 'jsonl') && optFlag(options, 'hintOnly')) {
      results.forEach((r) => {
        const list = [];
        if (r.hasModel === false && r.model) {
          list.push(`model "${r.model}" not found`);
          list.push('run: errpilot providers doctor --all-models');
        }
        if (r.probeOk === false) {
          list.push(`probe failed${r.probeMessage ? `: ${r.probeMessage}` : ''}`);
        }
        if (!r.ok && r.message) {
          list.push(r.message);
        }
        if (opt(options, 'fix')) {
          const preset = presets.find(p => p.id === r.id);
          const cfgKey = preset?.apiKeyConfig;
          const envKey = preset?.apiKeyEnv;
          const modelKey = preset?.modelConfig;
          if (preset && preset.type !== 'ollama' && preset.type !== 'lmstudio') {
            if (!r.ok && r.message && !r.message.includes('model')) {
              if (envKey) list.push(`export ${envKey}=YOUR_KEY`);
              if (cfgKey) list.push(`errpilot config set ${cfgKey} YOUR_KEY`);
            }
          }
          if (!r.model && modelKey) {
            list.push(`errpilot config set ${modelKey} <model>`);
          }
          if (preset?.type === 'ollama' && r.ok === false) {
            list.push('ollama serve');
            list.push('errpilot config set ollamaHost http://localhost:11434');
          }
          if (preset?.type === 'lmstudio' && r.ok === false) {
            list.push('Start LM Studio server on http://localhost:1234');
            list.push('errpilot config set lmstudioHost http://localhost:1234');
          }
        }
        if (list.length) {
          const payload = { id: r.id, hints: list };
          if (r.baseUrl) payload.baseUrl = r.baseUrl;
          if (r.host) payload.host = r.host;
          if (opt(options, 'latency')) {
            payload.latencyMs = r.latencyMs ?? null;
            payload.probeLatencyMs = r.probeLatencyMs ?? null;
          }
          console.log(JSON.stringify(payload));
        }
      });
      if (opt(options, 'auto') && autoResults.length) {
        autoResults.forEach((r) => {
          const payload = { id: r.id, url: r.url, ok: r.ok, status: r.status };
          if (opt(options, 'latency')) payload.latencyMs = r.latencyMs ?? null;
          console.log(JSON.stringify({ type: 'auto', ...payload }));
        });
      }
      return;
    }

    if (optFlag(options, 'jsonl')) {
      results.forEach((r) => {
        const out = { ...r };
        if (!opt(options, 'latency')) {
          delete out.latencyMs;
          delete out.probeLatencyMs;
        }
        console.log(JSON.stringify(out));
      });
      if (opt(options, 'auto') && autoResults.length) {
        autoResults.forEach((r) => {
          const payload = { id: r.id, url: r.url, ok: r.ok, status: r.status };
          if (opt(options, 'latency')) payload.latencyMs = r.latencyMs ?? null;
          console.log(JSON.stringify({ type: 'auto', ...payload }));
        });
      }
      return;
    }

    if (optFlag(options, 'json') && optFlag(options, 'hintOnly')) {
      const hints = results.map((r) => {
        const list = [];
        if (r.hasModel === false && r.model) {
          list.push(`model "${r.model}" not found`);
          list.push('run: errpilot providers doctor --all-models');
        }
        if (r.probeOk === false) {
          list.push(`probe failed${r.probeMessage ? `: ${r.probeMessage}` : ''}`);
        }
        if (!r.ok && r.message) {
          list.push(r.message);
        }
        if (opt(options, 'fix')) {
          const preset = presets.find(p => p.id === r.id);
          const cfgKey = preset?.apiKeyConfig;
          const envKey = preset?.apiKeyEnv;
          const modelKey = preset?.modelConfig;
          if (preset && preset.type !== 'ollama' && preset.type !== 'lmstudio') {
            if (!r.ok && r.message && !r.message.includes('model')) {
              if (envKey) list.push(`export ${envKey}=YOUR_KEY`);
              if (cfgKey) list.push(`errpilot config set ${cfgKey} YOUR_KEY`);
            }
          }
          if (!r.model && modelKey) {
            list.push(`errpilot config set ${modelKey} <model>`);
          }
          if (preset?.type === 'ollama' && r.ok === false) {
            list.push('ollama serve');
            list.push('errpilot config set ollamaHost http://localhost:11434');
          }
          if (preset?.type === 'lmstudio' && r.ok === false) {
            list.push('Start LM Studio server on http://localhost:1234');
            list.push('errpilot config set lmstudioHost http://localhost:1234');
          }
        }
        return { id: r.id, hints: list };
      }).filter(entry => entry.hints.length);
      const autoPayload = opt(options, 'latency')
        ? autoResults.map(r => ({
          ...r,
          latencyMs: Number.isFinite(r.latencyMs) ? r.latencyMs : undefined,
        }))
        : autoResults.map(r => ({ id: r.id, url: r.url, ok: r.ok, status: r.status }));
      console.log(JSON.stringify({ hints, auto: autoPayload }, null, 2));
      return;
    }

    if (optFlag(options, 'json')) {
      const jsonResults = results.map((r) => {
        const out = { ...r };
        if (!opt(options, 'latency')) {
          delete out.latencyMs;
          delete out.probeLatencyMs;
        }
        return out;
      });
      const autoPayload = opt(options, 'latency')
        ? autoResults.map(r => ({
          ...r,
          latencyMs: Number.isFinite(r.latencyMs) ? r.latencyMs : undefined,
        }))
        : autoResults.map(r => ({ id: r.id, url: r.url, ok: r.ok, status: r.status }));
      console.log(JSON.stringify({ results: jsonResults, auto: autoPayload }, null, 2));
      return;
    }

    if (optFlag(options, 'hintOnly')) {
      for (const r of results) {
        const hints = [];
        if (r.hasModel === false && r.model) {
          hints.push(`model "${r.model}" not found`);
          hints.push('run: errpilot providers doctor --all-models');
        }
        if (r.probeOk === false) {
          hints.push(`probe failed${r.probeMessage ? `: ${r.probeMessage}` : ''}`);
        }
        if (!r.ok && r.message) {
          hints.push(r.message);
        }
        if (opt(options, 'fix')) {
          const preset = presets.find(p => p.id === r.id);
          const cfgKey = preset?.apiKeyConfig;
          const envKey = preset?.apiKeyEnv;
          const modelKey = preset?.modelConfig;
          if (preset && preset.type !== 'ollama' && preset.type !== 'lmstudio') {
            if (!r.ok && r.message && !r.message.includes('model')) {
              if (envKey) hints.push(`export ${envKey}=YOUR_KEY`);
              if (cfgKey) hints.push(`errpilot config set ${cfgKey} YOUR_KEY`);
            }
          }
          if (!r.model && modelKey) {
            hints.push(`errpilot config set ${modelKey} <model>`);
          }
          if (preset?.type === 'ollama' && r.ok === false) {
            hints.push('ollama serve');
            hints.push('errpilot config set ollamaHost http://localhost:11434');
          }
          if (preset?.type === 'lmstudio' && r.ok === false) {
            hints.push('Start LM Studio server on http://localhost:1234');
            hints.push('errpilot config set lmstudioHost http://localhost:1234');
          }
        }
        if (hints.length) {
          console.log(`${r.id}: ${hints.join(' | ')}`);
        }
      }
      return;
    }

    console.log('');
    console.log(chalk.bold.white('  🩺 Provider Doctor'));
    console.log(chalk.dim('  ─'.repeat(22)));
    if (opt(options, 'auto') && autoResults.length) {
      console.log(chalk.bold.white('  🔎 Auto-detect'));
      autoResults.forEach(r => {
        const status = r.ok ? chalk.green('up') : chalk.red('down');
        console.log(`  ${chalk.cyan(r.id)} — ${status} (${r.url})`);
      });
      console.log('');
    }
    for (const r of results) {
      const status = r.ok ? chalk.green('ok') : chalk.red('fail');
      const modelStatus = r.hasModel === null
        ? chalk.dim('model: unknown')
        : r.hasModel
          ? chalk.green('model: found')
          : chalk.yellow('model: missing');
      const probeStatus = r.probeOk === undefined
        ? null
        : r.probeOk
          ? chalk.green('probe: ok')
          : chalk.red('probe: fail');
      const suffix = probeStatus ? `, ${probeStatus}` : '';
      console.log(`  ${chalk.cyan(r.id)} — ${status}, ${modelStatus}${suffix}`);
      if (r.baseUrl) console.log(`    baseUrl: ${r.baseUrl}`);
      if (r.model) console.log(`    model: ${r.model}`);
      if (opt(options, 'latency')) {
        if (Number.isFinite(r.latencyMs)) console.log(`    latency: ${r.latencyMs}ms`);
        if (Number.isFinite(r.probeLatencyMs)) console.log(`    probe latency: ${r.probeLatencyMs}ms`);
      }
      if (r.message) console.log(`    info: ${r.message}`);
      if (r.probeMessage) console.log(`    probe: ${r.probeMessage}`);
      if (r.hasModel === false && r.model) {
        console.log(`    hint: model "${r.model}" not found`);
        console.log('    hint: run "errpilot providers doctor --all-models" to list available models');
      }
      if (opt(options, 'fix')) {
        const preset = presets.find(p => p.id === r.id);
        const cfgKey = preset?.apiKeyConfig;
        const envKey = preset?.apiKeyEnv;
        const modelKey = preset?.modelConfig;
        const suggestions = [];
        if (preset && preset.type !== 'ollama' && preset.type !== 'lmstudio') {
          if (!envKey && !cfgKey && !r.message) {
            // no-op
          }
          if (!r.ok && !r.message.includes('model')) {
            if (envKey) suggestions.push(`export ${envKey}=YOUR_KEY`);
            if (cfgKey) suggestions.push(`errpilot config set ${cfgKey} YOUR_KEY`);
          }
        }
        if (!r.model && modelKey) {
          suggestions.push(`errpilot config set ${modelKey} <model>`);
        }
        if (preset?.type === 'ollama' && r.ok === false) {
          suggestions.push('ollama serve');
          suggestions.push('errpilot config set ollamaHost http://localhost:11434');
        }
        if (preset?.type === 'lmstudio' && r.ok === false) {
          suggestions.push('Start LM Studio server on http://localhost:1234');
          suggestions.push('errpilot config set lmstudioHost http://localhost:1234');
        }
        if (suggestions.length) {
          console.log('    suggested fixes:');
          suggestions.forEach(s => console.log(`      ${s}`));
        }
      }
      if (opt(options, 'allModels') && Array.isArray(r.models) && r.models.length) {
        const missing = r.model && !r.models.includes(r.model);
        const header = missing ? chalk.yellow('    models (missing selected):') : '    models:';
        console.log(header);
        const limit = Number.isFinite(opt(options, 'allModels')) ? opt(options, 'allModels') : 50;
        const list = r.models.slice(0, limit).join(', ');
        console.log(`      ${list}${r.models.length > limit ? ' …' : ''}`);
      }
    }
    console.log('');
  });

// ─── Cache Command ──────────────────────────────────────

program
  .command('cache')
  .description('Manage the response cache')
  .command('clear')
  .description('Clear the response cache')
  .action(() => {
    const cleared = clearCache({
      command: 'cache',
      mode: 'maintenance',
      source: 'cli-node',
    });
    formatSuccess(`Cache cleared (${Number(cleared?.removedEntries || 0)} entries).`);
  });

program
  .command('cache-stats')
  .alias('cache-observability')
  .description('Inspect and manage cache observability history')
  .option('--section <section>', 'Section: all, summary, providers, models, commands, modes, sources, operations, results, recent, top', 'all')
  .option('--top <n>', 'Top rows for list sections', parseInt, 5)
  .option('--recent <n>', 'Recent events to include', parseInt, 20)
  .option('--op <name>', 'Filter by operation (get|set|clear)')
  .option('--result <name>', 'Filter by result (hit|miss|expired|write|clear|error)')
  .option('--provider <name>', 'Filter by provider (exact)')
  .option('--model <name>', 'Filter by model (exact)')
  .option('--command <name>', 'Filter by command (exact)')
  .option('--mode <mode>', 'Filter by mode (exact)')
  .option('--source <name>', 'Filter by source (exact)')
  .option('--json', 'Output as JSON')
  .option('--clear', 'Clear cache observability history before snapshot')
  .action((options) => {
    const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
    const section = String(opt(options, 'section') || 'all').trim().toLowerCase();
    const topN = Math.max(1, Number(opt(options, 'top')) || 5);
    const recentN = Math.max(1, Number(opt(options, 'recent')) || 20);
    if (opt(options, 'clear')) {
      clearCacheHistory();
    }
    const payload = getCacheObservability({
      top: topN,
      recent: recentN,
      op: opt(options, 'op') || '',
      result: opt(options, 'result') || '',
      provider: opt(options, 'provider') || '',
      model: opt(options, 'model') || '',
      command: opt(options, 'command') || '',
      mode: opt(options, 'mode') || '',
      source: opt(options, 'source') || '',
    });
    if (jsonOut) {
      if (section === 'summary') console.log(JSON.stringify({ generatedAt: payload.generatedAt, summary: payload.summary, filters: payload.filters }, null, 2));
      else if (section === 'providers') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byProvider: payload.byProvider, topProviders: payload.topProviders, filters: payload.filters }, null, 2));
      else if (section === 'models') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byModel: payload.byModel, filters: payload.filters }, null, 2));
      else if (section === 'commands') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byCommand: payload.byCommand, topCommands: payload.topCommands, filters: payload.filters }, null, 2));
      else if (section === 'modes') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byMode: payload.byMode, filters: payload.filters }, null, 2));
      else if (section === 'sources') console.log(JSON.stringify({ generatedAt: payload.generatedAt, bySource: payload.bySource, topSources: payload.topSources, filters: payload.filters }, null, 2));
      else if (section === 'operations') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byOp: payload.byOp, topOperations: payload.topOperations, filters: payload.filters }, null, 2));
      else if (section === 'results') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byResult: payload.byResult, filters: payload.filters }, null, 2));
      else if (section === 'recent') console.log(JSON.stringify({ generatedAt: payload.generatedAt, recent: payload.recent, filters: payload.filters }, null, 2));
      else if (section === 'top') console.log(JSON.stringify({ generatedAt: payload.generatedAt, topProviders: payload.topProviders, topCommands: payload.topCommands, topSources: payload.topSources, topOperations: payload.topOperations, filters: payload.filters }, null, 2));
      else console.log(JSON.stringify(payload, null, 2));
      return;
    }
    const summary = payload.summary || {};
    console.log('');
    console.log(chalk.bold.white('  💾 Cache Observability'));
    console.log(chalk.dim(`  Generated: ${payload.generatedAt || 'n/a'}`));
    if (opt(options, 'clear')) {
      console.log(chalk.dim('  State: cache observability history cleared before snapshot'));
    }
    console.log(chalk.dim('  ─'.repeat(40)));
    if (section === 'all' || section === 'summary') {
      console.log(`  Events: ${summary.totalEvents || 0} • gets ${summary.gets || 0} • sets ${summary.sets || 0} • clears ${summary.clears || 0}`);
      console.log(`  Hit rate: ${Math.round((Number(summary.hitRate) || 0) * 100)}% • misses ${summary.misses || 0} • expired ${summary.expired || 0}`);
      console.log(`  Active entries: ${summary.activeEntries || 0} • avg payload ${summary.inventoryAvgPayloadBytes || 0} bytes`);
      console.log(`  Providers: ${summary.providers || 0} • Models: ${summary.models || 0} • Commands: ${summary.commands || 0} • Sources: ${summary.sources || 0}`);
      if (summary.lastSeen) console.log(`  Last seen: ${summary.lastSeen}`);
    }
    if (section === 'all' || section === 'top') {
      console.log(chalk.bold('\n  Top Providers'));
      if (!(payload.topProviders || []).length) console.log('  - none');
      (payload.topProviders || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • total ${item.total} • hit rate ${Math.round((Number(item.hitRate) || 0) * 100)}%`);
      });
      console.log(chalk.bold('\n  Top Commands'));
      if (!(payload.topCommands || []).length) console.log('  - none');
      (payload.topCommands || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • total ${item.total} • hit rate ${Math.round((Number(item.hitRate) || 0) * 100)}%`);
      });
      console.log(chalk.bold('\n  Top Operations'));
      if (!(payload.topOperations || []).length) console.log('  - none');
      (payload.topOperations || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • total ${item.total}`);
      });
    }
    if (section === 'all' || section === 'providers') {
      console.log(chalk.bold('\n  Provider Breakdown'));
      const rows = Object.entries(payload.byProvider || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • gets ${item.gets || 0} • sets ${item.sets || 0} • hit rate ${Math.round((Number(item.hitRate) || 0) * 100)}%`);
      });
    }
    if (section === 'all' || section === 'models') {
      console.log(chalk.bold('\n  Model Breakdown'));
      const rows = Object.entries(payload.byModel || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • gets ${item.gets || 0} • sets ${item.sets || 0} • hit rate ${Math.round((Number(item.hitRate) || 0) * 100)}%`);
      });
    }
    if (section === 'all' || section === 'commands') {
      console.log(chalk.bold('\n  Command Breakdown'));
      const rows = Object.entries(payload.byCommand || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • gets ${item.gets || 0} • sets ${item.sets || 0} • hit rate ${Math.round((Number(item.hitRate) || 0) * 100)}%`);
      });
    }
    if (section === 'all' || section === 'operations') {
      console.log(chalk.bold('\n  Operation Breakdown'));
      const rows = Object.entries(payload.byOp || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • hits ${item.hits || 0} • misses ${item.misses || 0} • expired ${item.expired || 0}`);
      });
    }
    if (section === 'all' || section === 'results') {
      console.log(chalk.bold('\n  Result Breakdown'));
      const rows = Object.entries(payload.byResult || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0}`);
      });
    }
    if (section === 'all' || section === 'recent') {
      console.log(chalk.bold('\n  Recent Events'));
      if (!(payload.recent || []).length) console.log('  - none');
      (payload.recent || []).slice(0, recentN).forEach((event, idx) => {
        const ts = String(event.ts || '').replace('T', ' ').replace('Z', ' UTC');
        const key = event.key ? ` key=${String(event.key).slice(0, 8)}` : '';
        console.log(`  ${idx + 1}. ${event.op || 'get'}/${event.result || 'none'} ${event.command || 'unknown'} ${event.provider || 'unknown'}:${event.model || 'unknown'}${key} @ ${ts}`);
      });
    }
    console.log('');
  });

program
  .command('context')
  .alias('context-stats')
  .alias('context-observability')
  .description('Inspect and manage context builder observability history')
  .option('--section <section>', 'Section: all, summary, commands, modes, sources, strategies, recent, top', 'all')
  .option('--top <n>', 'Top rows for list sections', parseInt, 5)
  .option('--recent <n>', 'Recent events to include', parseInt, 20)
  .option('--command <name>', 'Filter by command (exact)')
  .option('--mode <mode>', 'Filter by mode (exact)')
  .option('--source <name>', 'Filter by source (exact)')
  .option('--strategy <name>', 'Filter by strategy (none|files|directories|mixed)')
  .option('--success <state>', 'Filter by success (true|false)')
  .option('--json', 'Output as JSON')
  .option('--clear', 'Clear context observability history before snapshot')
  .action((options) => {
    const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
    const section = String(opt(options, 'section') || 'all').trim().toLowerCase();
    const topN = Math.max(1, Number(opt(options, 'top')) || 5);
    const recentN = Math.max(1, Number(opt(options, 'recent')) || 20);
    if (opt(options, 'clear')) {
      clearContextHistory();
    }
    const payload = getContextObservability({
      top: topN,
      recent: recentN,
      command: opt(options, 'command') || '',
      mode: opt(options, 'mode') || '',
      source: opt(options, 'source') || '',
      strategy: opt(options, 'strategy') || '',
      success: opt(options, 'success') || '',
    });

    if (jsonOut) {
      if (section === 'summary') console.log(JSON.stringify({ generatedAt: payload.generatedAt, summary: payload.summary, filters: payload.filters }, null, 2));
      else if (section === 'commands') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byCommand: payload.byCommand, topCommands: payload.topCommands, filters: payload.filters }, null, 2));
      else if (section === 'modes') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byMode: payload.byMode, topModes: payload.topModes, filters: payload.filters }, null, 2));
      else if (section === 'sources') console.log(JSON.stringify({ generatedAt: payload.generatedAt, bySource: payload.bySource, topSources: payload.topSources, filters: payload.filters }, null, 2));
      else if (section === 'strategies') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byStrategy: payload.byStrategy, topStrategies: payload.topStrategies, filters: payload.filters }, null, 2));
      else if (section === 'recent') console.log(JSON.stringify({ generatedAt: payload.generatedAt, recent: payload.recent, filters: payload.filters }, null, 2));
      else if (section === 'top') console.log(JSON.stringify({ generatedAt: payload.generatedAt, topCommands: payload.topCommands, topModes: payload.topModes, topSources: payload.topSources, topStrategies: payload.topStrategies, filters: payload.filters }, null, 2));
      else console.log(JSON.stringify(payload, null, 2));
      return;
    }

    const summary = payload.summary || {};
    console.log('');
    console.log(chalk.bold.white('  🧩 Context Observability'));
    console.log(chalk.dim(`  Generated: ${payload.generatedAt || 'n/a'}`));
    if (opt(options, 'clear')) {
      console.log(chalk.dim('  State: context observability history cleared before snapshot'));
    }
    console.log(chalk.dim('  ─'.repeat(40)));
    if (section === 'all' || section === 'summary') {
      console.log(`  Runs: ${summary.total || 0} • success ${summary.success || 0} • failed ${summary.failed || 0} • success rate ${Math.round((Number(summary.successRate) || 0) * 100)}%`);
      console.log(`  Files included: ${summary.totalFilesIncluded || 0} • missing: ${summary.totalMissing || 0} • bytes: ${summary.totalBytes || 0}`);
      console.log(`  Avg files/run: ${summary.avgFilesPerRun || 0} • avg missing/run: ${summary.avgMissingPerRun || 0} • avg bytes/run: ${summary.avgBytesPerRun || 0}`);
      console.log(`  Avg duration: ${summary.avgDurationMs || 0}ms • commands: ${summary.commands || 0} • modes: ${summary.modes || 0} • sources: ${summary.sources || 0} • strategies: ${summary.strategies || 0}`);
      if (summary.lastSeen) console.log(`  Last seen: ${summary.lastSeen}`);
    }
    if (section === 'all' || section === 'top') {
      console.log(chalk.bold('\n  Top Commands'));
      if (!(payload.topCommands || []).length) console.log('  - none');
      (payload.topCommands || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • total ${item.total} • success ${Math.round((Number(item.successRate) || 0) * 100)}% • avg files ${item.avgFilesIncluded || 0}`);
      });
      console.log(chalk.bold('\n  Top Sources'));
      if (!(payload.topSources || []).length) console.log('  - none');
      (payload.topSources || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • total ${item.total} • success ${Math.round((Number(item.successRate) || 0) * 100)}% • avg duration ${item.avgDurationMs || 0}ms`);
      });
      console.log(chalk.bold('\n  Top Strategies'));
      if (!(payload.topStrategies || []).length) console.log('  - none');
      (payload.topStrategies || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • total ${item.total} • avg files ${item.avgFilesIncluded || 0} • avg bytes ${item.avgBytesPerRun || 0}`);
      });
    }
    if (section === 'all' || section === 'commands') {
      console.log(chalk.bold('\n  Command Breakdown'));
      const rows = Object.entries(payload.byCommand || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • success ${item.success || 0} • failed ${item.failed || 0} • avg files ${item.avgFilesIncluded || 0}`);
      });
    }
    if (section === 'all' || section === 'modes') {
      console.log(chalk.bold('\n  Mode Breakdown'));
      const rows = Object.entries(payload.byMode || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • success ${item.success || 0} • failed ${item.failed || 0} • avg bytes ${item.avgBytesPerRun || 0}`);
      });
    }
    if (section === 'all' || section === 'sources') {
      console.log(chalk.bold('\n  Source Breakdown'));
      const rows = Object.entries(payload.bySource || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • success ${item.success || 0} • failed ${item.failed || 0} • avg duration ${item.avgDurationMs || 0}ms`);
      });
    }
    if (section === 'all' || section === 'strategies') {
      console.log(chalk.bold('\n  Strategy Breakdown'));
      const rows = Object.entries(payload.byStrategy || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • success ${item.success || 0} • failed ${item.failed || 0} • avg files ${item.avgFilesIncluded || 0}`);
      });
    }
    if (section === 'all' || section === 'recent') {
      console.log(chalk.bold('\n  Recent Runs'));
      if (!(payload.recent || []).length) console.log('  - none');
      (payload.recent || []).slice(0, recentN).forEach((event, idx) => {
        const ts = String(event.ts || '').replace('T', ' ').replace('Z', ' UTC');
        console.log(`  ${idx + 1}. ${event.command || 'analyze'}/${event.mode || 'analyze'} ${event.source || 'cli-node'} • ${event.strategy || 'none'} • files ${event.filesIncluded || 0} • missing ${event.missing || 0} • ${event.success ? 'ok' : 'fail'} @ ${ts}`);
      });
    }
    console.log('');
  });

program
  .command('redact')
  .alias('redact-stats')
  .alias('redact-observability')
  .description('Inspect and manage redaction observability history')
  .option('--section <section>', 'Section: all, summary, commands, modes, sources, rules, recent, top', 'all')
  .option('--top <n>', 'Top rows for list sections', parseInt, 5)
  .option('--recent <n>', 'Recent events to include', parseInt, 20)
  .option('--command <name>', 'Filter by command (exact)')
  .option('--mode <mode>', 'Filter by mode (exact)')
  .option('--source <name>', 'Filter by source (exact)')
  .option('--redact-enabled <state>', 'Filter by redaction enabled state (true|false)')
  .option('--redact-emails <state>', 'Filter by redact emails state (true|false)')
  .option('--changed <state>', 'Filter by changed output state (true|false)')
  .option('--success <state>', 'Filter by success (true|false)')
  .option('--rule <name>', 'Filter by redaction rule hit (exact)')
  .option('--json', 'Output as JSON')
  .option('--clear', 'Clear redaction observability history before snapshot')
  .action((options) => {
    const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
    const section = String(opt(options, 'section') || 'all').trim().toLowerCase();
    const topN = Math.max(1, Number(opt(options, 'top')) || 5);
    const recentN = Math.max(1, Number(opt(options, 'recent')) || 20);
    if (opt(options, 'clear')) {
      clearRedactHistory();
    }
    const payload = getRedactObservability({
      top: topN,
      recent: recentN,
      command: opt(options, 'command') || '',
      mode: opt(options, 'mode') || '',
      source: opt(options, 'source') || '',
      redactEnabled: opt(options, 'redactEnabled') || '',
      redactEmails: opt(options, 'redactEmails') || '',
      changed: opt(options, 'changed') || '',
      success: opt(options, 'success') || '',
      rule: opt(options, 'rule') || '',
    });

    if (jsonOut) {
      if (section === 'summary') {
        console.log(JSON.stringify({ generatedAt: payload.generatedAt, summary: payload.summary, filters: payload.filters }, null, 2));
      } else if (section === 'commands') {
        console.log(JSON.stringify({ generatedAt: payload.generatedAt, byCommand: payload.byCommand, topCommands: payload.topCommands, filters: payload.filters }, null, 2));
      } else if (section === 'modes') {
        console.log(JSON.stringify({ generatedAt: payload.generatedAt, byMode: payload.byMode, filters: payload.filters }, null, 2));
      } else if (section === 'sources') {
        console.log(JSON.stringify({ generatedAt: payload.generatedAt, bySource: payload.bySource, topSources: payload.topSources, filters: payload.filters }, null, 2));
      } else if (section === 'rules') {
        console.log(JSON.stringify({ generatedAt: payload.generatedAt, byRule: payload.byRule, topRules: payload.topRules, filters: payload.filters }, null, 2));
      } else if (section === 'recent') {
        console.log(JSON.stringify({ generatedAt: payload.generatedAt, recent: payload.recent, filters: payload.filters }, null, 2));
      } else if (section === 'top') {
        console.log(JSON.stringify({ generatedAt: payload.generatedAt, topCommands: payload.topCommands, topSources: payload.topSources, topRules: payload.topRules, filters: payload.filters }, null, 2));
      } else {
        console.log(JSON.stringify(payload, null, 2));
      }
      return;
    }

    const summary = payload.summary || {};
    console.log('');
    console.log(chalk.bold.white('  🧼 Redaction Observability'));
    console.log(chalk.dim(`  Generated: ${payload.generatedAt || 'n/a'}`));
    if (opt(options, 'clear')) {
      console.log(chalk.dim('  State: redaction observability history cleared before snapshot'));
    }
    console.log(chalk.dim('  ─'.repeat(40)));
    if (section === 'all' || section === 'summary') {
      console.log(`  Runs: ${summary.total || 0} • success ${summary.success || 0} • failed ${summary.failed || 0} • success ${Math.round((Number(summary.successRate) || 0) * 100)}%`);
      console.log(`  Enabled: ${summary.enabled || 0} • disabled ${summary.disabled || 0} • enabled ${Math.round((Number(summary.enabledRate) || 0) * 100)}%`);
      console.log(`  Changed: ${summary.changed || 0} • unchanged ${summary.unchanged || 0} • changed ${Math.round((Number(summary.changedRate) || 0) * 100)}%`);
      console.log(`  Total redactions: ${summary.totalRedactions || 0} • avg/run ${summary.avgRedactionsPerRun || 0} • avg duration ${summary.avgDurationMs || 0}ms`);
      console.log(`  Commands: ${summary.commands || 0} • Modes: ${summary.modes || 0} • Sources: ${summary.sources || 0} • Rules: ${summary.rules || 0}`);
      if (summary.lastSeen) console.log(`  Last seen: ${summary.lastSeen}`);
    }
    if (section === 'all' || section === 'top') {
      console.log(chalk.bold('\n  Top Commands'));
      if (!(payload.topCommands || []).length) console.log('  - none');
      (payload.topCommands || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • total ${item.total} • changed ${Math.round((Number(item.changedRate) || 0) * 100)}% • avg redactions ${item.avgRedactions || 0}`);
      });
      console.log(chalk.bold('\n  Top Sources'));
      if (!(payload.topSources || []).length) console.log('  - none');
      (payload.topSources || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • total ${item.total} • changed ${Math.round((Number(item.changedRate) || 0) * 100)}% • avg duration ${item.avgDurationMs || 0}ms`);
      });
      console.log(chalk.bold('\n  Top Rules'));
      if (!(payload.topRules || []).length) console.log('  - none');
      (payload.topRules || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • hits ${item.total || 0} • runs ${item.runs || 0}`);
      });
    }
    if (section === 'all' || section === 'commands') {
      console.log(chalk.bold('\n  Command Breakdown'));
      const rows = Object.entries(payload.byCommand || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • enabled ${item.enabled || 0} • changed ${item.changed || 0} • avg redactions ${item.avgRedactions || 0}`);
      });
    }
    if (section === 'all' || section === 'modes') {
      console.log(chalk.bold('\n  Mode Breakdown'));
      const rows = Object.entries(payload.byMode || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • enabled ${item.enabled || 0} • changed ${item.changed || 0} • avg redactions ${item.avgRedactions || 0}`);
      });
    }
    if (section === 'all' || section === 'sources') {
      console.log(chalk.bold('\n  Source Breakdown'));
      const rows = Object.entries(payload.bySource || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • enabled ${item.enabled || 0} • changed ${item.changed || 0} • avg duration ${item.avgDurationMs || 0}ms`);
      });
    }
    if (section === 'all' || section === 'rules') {
      console.log(chalk.bold('\n  Rule Breakdown'));
      const rows = Object.entries(payload.byRule || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: hits ${item.total || 0} • runs ${item.runs || 0} • avg/run ${item.avgPerRun || 0}`);
      });
    }
    if (section === 'all' || section === 'recent') {
      console.log(chalk.bold('\n  Recent Runs'));
      if (!(payload.recent || []).length) console.log('  - none');
      (payload.recent || []).slice(0, recentN).forEach((event, idx) => {
        const ts = String(event.ts || '').replace('T', ' ').replace('Z', ' UTC');
        console.log(`  ${idx + 1}. ${event.command || 'analyze'}/${event.mode || 'analyze'} ${event.source || 'cli-node'} • changed ${event.changed ? 'yes' : 'no'} • redactions ${event.redactedCount || 0} • ${event.success ? 'ok' : 'fail'} @ ${ts}`);
      });
    }
    console.log('');
  });

// ─── Diagnose Command ───────────────────────────────────

program
  .command('diagnose')
  .description('Run a quick environment and provider diagnostic')
  .option('--json', 'Output JSON')
  .option('-p, --provider <provider>', 'Provider override for diagnostics')
  .option('-m, --model <model>', 'Model override for diagnostics')
  .option('--api-key <key>', 'API key override for diagnostics')
  .option('--base-url <url>', 'Base URL override for diagnostics')
  .option('--provider-fallbacks <provider...>', 'Ordered fallback providers to try if primary fails')
  .option('--provider-auto-fallback', 'Auto-append standard fallback providers')
  .option('--no-provider-auto-fallback', 'Disable automatic provider fallback chain')
  .action(async (options, command) => {
    const merged = command && typeof command.optsWithGlobals === 'function'
      ? command.optsWithGlobals()
      : options;
    await runDiagnostics({
      json: wantsJsonOutput(merged),
      provider: merged.provider,
      model: merged.model,
      apiKey: merged.apiKey,
      baseUrl: merged.baseUrl,
      providerFallbacks: merged.providerFallbacks,
      providerAutoFallback: merged.providerAutoFallback,
    });
  });

// ─── Themes Command ─────────────────────────────────────

const themesCmd = program
  .command('themes')
  .description('Manage color themes');

themesCmd
  .command('list')
  .description('List available themes')
  .option('--custom-only', 'List only custom themes')
  .action((options) => {
    const customThemes = getConfig('customThemes') || {};
    const customThemesOnly = getConfig('customThemesOnly') || false;
    console.log('');
    console.log(chalk.bold.white('  🎨 Themes'));
    console.log(chalk.dim('  ─'.repeat(12)));
    const names = getAvailableThemes(customThemes, customThemesOnly);
    const list = opt(options, 'customOnly') ? Object.keys(customThemes) : names;
    list.forEach(t => console.log(`  ${t}`));
    console.log('');
  });

themesCmd
  .command('export <file>')
  .description('Export themes to a JSON file')
  .option('--only-custom', 'Export only custom themes')
  .action((file, options) => {
    const customThemes = getConfig('customThemes') || {};
    const customThemesOnly = getConfig('customThemesOnly') || false;
    const payload = opt(options, 'onlyCustom')
      ? JSON.stringify(customThemes || {}, null, 2)
      : exportThemesJson(customThemes, customThemesOnly);
    writeFileSync(file, payload, 'utf8');
    formatSuccess(`Exported themes to ${file}`);
  });

themesCmd
  .command('import <file>')
  .description('Import custom themes from a JSON file')
  .option('--replace', 'Replace all existing custom themes')
  .option('--replace-defaults', 'Use imported themes as the only available themes')
  .option('--set-active <name>', 'Set active theme after import')
  .option('--strict', 'Fail if unknown keys are present')
  .action((file, options) => {
    const hexPattern = /^#[0-9A-Fa-f]{6}$/;
    const keys = ['primary', 'accent', 'success', 'danger', 'muted'];
    try {
      const data = readFileSync(file, 'utf8');
      const parsed = JSON.parse(data);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        formatError('Theme file must be a JSON object keyed by theme name.');
        exitWithCode(1);
      }

      const validThemes = {};
      const errors = [];
      for (const [name, theme] of Object.entries(parsed)) {
        if (!name || typeof name !== 'string') {
          errors.push('Theme name must be a string.');
          continue;
        }
        if (!theme || typeof theme !== 'object' || Array.isArray(theme)) {
          errors.push(`Theme "${name}" must be an object.`);
          continue;
        }
        const missing = keys.filter(k => !(k in theme));
        if (missing.length) {
          errors.push(`Theme "${name}" missing keys: ${missing.join(', ')}.`);
          continue;
        }
        const extras = Object.keys(theme).filter(k => !keys.includes(k));
        if (extras.length && opt(options, 'strict')) {
          errors.push(`Theme "${name}" has unknown keys: ${extras.join(', ')}.`);
          continue;
        }
        const bad = keys.filter(k => typeof theme[k] !== 'string' || !hexPattern.test(theme[k]));
        if (bad.length) {
          errors.push(`Theme "${name}" has invalid hex colors: ${bad.join(', ')}.`);
          continue;
        }
        validThemes[name] = theme;
      }

      if (Object.keys(validThemes).length === 0) {
        errors.forEach(e => formatWarning(e));
        formatError('No valid themes found in file.');
        exitWithCode(1);
      }

      if (errors.length) {
        formatWarning(`Imported with ${errors.length} warning(s).`);
        errors.slice(0, 5).forEach(e => formatWarning(e));
      }

      const existing = opt(options, 'replace') || opt(options, 'replaceDefaults') ? {} : (getConfig('customThemes') || {});
      setConfig('customThemes', { ...existing, ...validThemes });
      if (opt(options, 'replaceDefaults')) setConfig('customThemesOnly', true);
      if (opt(options, 'setActive')) {
        const name = opt(options, 'setActive');
        const allThemes = opt(options, 'replaceDefaults')
          ? { ...validThemes }
          : { ...(getConfig('customThemes') || {}), ...validThemes };
        if (!allThemes[name] && !opt(options, 'replaceDefaults')) {
          formatWarning(`Active theme "${name}" not found in imported file; keeping current theme.`);
        } else if (opt(options, 'replaceDefaults') && !validThemes[name]) {
          formatWarning(`Active theme "${name}" not found in imported file; keeping current theme.`);
        } else {
          setConfig('theme', name);
        }
      }
      formatSuccess(`Imported ${Object.keys(validThemes).length} theme(s).`);
    } catch (err) {
      formatError(err.message);
      exitWithCode(1);
    }
  });

themesCmd
  .command('preview')
  .description('Preview all themes in the terminal')
  .option('--active', 'Preview only the active theme')
  .action((options) => {
    const customThemes = getConfig('customThemes') || {};
    const customThemesOnly = getConfig('customThemesOnly') || false;
    const themes = getAvailableThemes(customThemes, customThemesOnly);
    const sample = [
      '❌ TypeError Detected',
      '',
      '🧠 What happened:',
      'Adding a string to a number.',
      '',
      '📍 Why it happened:',
      'A variable was an unexpected type.',
      '',
      '💡 How to fix it:',
      'str(age) + \" years\"',
      '',
      '⚡ Pro Tip:',
      'Use f-strings: f\"{age} years\"',
    ].join('\\n');

    const active = getConfig('theme');
    const list = opt(options, 'active') ? themes.filter(t => t === active) : themes;
    list.forEach((theme) => {
      console.log('');
      console.log(chalk.bold(`Theme: ${theme}`));
      console.log(formatResponse(sample, { theme, customThemes, customThemesOnly }));
    });
  });

themesCmd
  .command('template [file]')
  .description('Generate a sample theme JSON template')
  .action((file) => {
    const template = {
      'my-theme': {
        primary: '#00B3FF',
        accent: '#FFB000',
        success: '#2BD67B',
        danger: '#FF4D4F',
        muted: '#6B7280',
      },
    };
    const output = JSON.stringify(template, null, 2);
    if (file) {
      writeFileSync(file, output, 'utf8');
      formatSuccess(`Wrote template to ${file}`);
    } else {
      console.log(output);
    }
  });

themesCmd
  .command('validate <file>')
  .description('Validate a theme JSON file (no changes made)')
  .option('--strict', 'Fail if unknown keys are present')
  .action((file, options) => {
    const hexPattern = /^#[0-9A-Fa-f]{6}$/;
    const keys = ['primary', 'accent', 'success', 'danger', 'muted'];
    try {
      const data = readFileSync(file, 'utf8');
      const parsed = JSON.parse(data);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        formatError('Theme file must be a JSON object keyed by theme name.');
        exitWithCode(1);
      }

      const errors = [];
      let validCount = 0;
      for (const [name, theme] of Object.entries(parsed)) {
        if (!name || typeof name !== 'string') {
          errors.push('Theme name must be a string.');
          continue;
        }
        if (!theme || typeof theme !== 'object' || Array.isArray(theme)) {
          errors.push(`Theme "${name}" must be an object.`);
          continue;
        }
        const missing = keys.filter(k => !(k in theme));
        if (missing.length) {
          errors.push(`Theme "${name}" missing keys: ${missing.join(', ')}.`);
          continue;
        }
        const extras = Object.keys(theme).filter(k => !keys.includes(k));
        if (extras.length && opt(options, 'strict')) {
          errors.push(`Theme "${name}" has unknown keys: ${extras.join(', ')}.`);
          continue;
        }
        const bad = keys.filter(k => typeof theme[k] !== 'string' || !hexPattern.test(theme[k]));
        if (bad.length) {
          errors.push(`Theme "${name}" has invalid hex colors: ${bad.join(', ')}.`);
          continue;
        }
        validCount += 1;
      }

      if (errors.length) {
        errors.forEach(e => formatWarning(e));
        formatError(`Validation failed (${errors.length} issue(s)).`);
        exitWithCode(1);
      }

      formatSuccess(`Theme file is valid (${validCount} theme(s)).`);
    } catch (err) {
      formatError(err.message);
      exitWithCode(1);
    }
  });

// ─── Runtime Pilot Commands ─────────────────────────────

const pilotCmd = program
  .command('pilot')
  .description('Runtime pilot mode for production-like error ingestion and triage');

pilotCmd
  .command('start [sources...]')
  .description('Start runtime ingestion from logs/stdin (optionally daemonized)')
  .option('--source <uri>', 'Source descriptor (repeatable): docker://, k8s://, journal://, or file path', (value, acc = []) => {
    acc.push(value);
    return acc;
  }, [])
  .option('--workspace <path>', 'Workspace root for runtime state', process.cwd())
  .option('--daemon', 'Run as detached background watcher')
  .option('--follow', 'Keep following appended log data in foreground mode')
  .option('--tail-lines <n>', 'When using adapter sources, number of log lines to pull', parseInt, 500)
  .option('--from-start', 'Read full files before tailing (default starts from end)')
  .option('--poll-interval <ms>', 'Polling interval for followed files', parseInt, 1500)
  .option('--max-blocks <n>', 'Max error blocks detected per ingest chunk', parseInt, 25)
  .option('--ai-group', 'Use provider-assisted semantic root-cause grouping for ingested events')
  .option('--ai-group-max-events <n>', 'Max ingested events per run to enrich via provider', parseInt, 6)
  .option('--semantic-merge-threshold <n>', 'Semantic merge threshold (0-1)', parseFloat, 0.74)
  .option('--semantic-lexical-threshold <n>', 'Lexical fallback merge threshold (0-1)', parseFloat, 0.62)
  .option('--semantic-embedding-threshold <n>', 'Embedding similarity floor for merges (0-1)', parseFloat, 0.84)
  .option('--no-provider-embeddings', 'Disable provider embeddings (lexical-only semantic grouping)')
  .option('--provider-embeddings', 'Use provider embeddings for semantic grouping', true)
  .option('--embedding-model <id>', 'Embedding model override (defaults to active model)')
  .option('--embedding-cache-ttl-hours <n>', 'Embedding cache TTL (hours)', parseFloat, 24)
  .option('--embedding-cache-max <n>', 'Embedding cache max entries', parseInt, 400)
  .option('--json', 'Output structured JSON')
  .action(async (sources, options) => {
    try {
      const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
      options.aiGroup = optFlag(options, 'aiGroup') || getConfig('pilotAiGroupEnabled') === true;
      const workspaceRoot = path.resolve(opt(options, 'workspace') || process.cwd());
      const positional = Array.isArray(sources) ? sources.filter(Boolean) : [];
      const optionSources = Array.isArray(opt(options, 'source')) ? opt(options, 'source').filter(Boolean) : [];
      const sourceList = [...positional, ...optionSources];
      const parsedSources = sourceList.map((item) => parsePilotSourceDescriptor(item));
      const hasAdapterSources = parsedSources.some((item) => item?.kind === 'adapter');

      if (opt(options, 'daemon')) {
        if (hasAdapterSources) {
          throw new Error('Daemon mode with adapter URIs is not supported via `pilot start`. Use `errpilot pilot stream <adapter> <target>` for live adapter ingestion.');
        }
        const cliPath = process.argv[1];
        const args = [cliPath, 'pilot', 'watch', ...sourceList, '--workspace', workspaceRoot];
        if (opt(options, 'pollInterval')) args.push('--poll-interval', String(opt(options, 'pollInterval')));
        if (opt(options, 'maxBlocks')) args.push('--max-blocks', String(opt(options, 'maxBlocks')));
        if (opt(options, 'fromStart')) args.push('--from-start');
        if (opt(options, 'aiGroup')) args.push('--ai-group');
        if (opt(options, 'aiGroupMaxEvents')) args.push('--ai-group-max-events', String(opt(options, 'aiGroupMaxEvents')));
        if (opt(options, 'semanticMergeThreshold') !== undefined) args.push('--semantic-merge-threshold', String(opt(options, 'semanticMergeThreshold')));
        if (opt(options, 'semanticLexicalThreshold') !== undefined) args.push('--semantic-lexical-threshold', String(opt(options, 'semanticLexicalThreshold')));
        if (opt(options, 'semanticEmbeddingThreshold') !== undefined) args.push('--semantic-embedding-threshold', String(opt(options, 'semanticEmbeddingThreshold')));
        if (options.providerEmbeddings === false) args.push('--no-provider-embeddings');
        if (opt(options, 'embeddingModel')) args.push('--embedding-model', String(opt(options, 'embeddingModel')));
        if (opt(options, 'embeddingCacheTtlHours') !== undefined) args.push('--embedding-cache-ttl-hours', String(opt(options, 'embeddingCacheTtlHours')));
        if (opt(options, 'embeddingCacheMax') !== undefined) args.push('--embedding-cache-max', String(opt(options, 'embeddingCacheMax')));
        const child = spawn(process.execPath, args, {
          cwd: workspaceRoot,
          detached: true,
          stdio: 'ignore',
        });
        child.unref();
        const state = setPilotState({
          running: true,
          pid: child.pid,
          startedAt: new Date().toISOString(),
          sources: sourceList,
          mode: 'daemon',
        }, { workspaceRoot });
        if (jsonOut) {
          console.log(JSON.stringify({ status: 'started', daemon: true, state }, null, 2));
        } else {
          formatSuccess(`Pilot daemon started (pid ${child.pid || 'n/a'})`);
        }
        return;
      }

      const ingestedEvents = [];
      if (sourceList.length > 0) {
        for (const desc of parsedSources) {
          if (!desc) continue;
          let data = '';
          let sourceLabel = desc.source;
          if (desc.kind === 'adapter') {
            const resolved = buildAdapterCommand(desc.adapter, desc.target, opt(options, 'tailLines'), false);
            const run = spawnSync(resolved.cmd, resolved.args, { encoding: 'utf8' });
            if (run.status !== 0) {
              const detail = run.stderr || run.stdout || `${resolved.cmd} exited ${run.status}`;
              throw new Error(detail.trim());
            }
            data = `${run.stdout || ''}\n${run.stderr || ''}`.trim();
            sourceLabel = `${desc.adapter}:${desc.target || 'default'}`;
          } else {
            data = await readFile(desc.path, 'utf8');
            sourceLabel = desc.path;
          }
          if (!data.trim()) continue;
          let events = analyzeRuntimeText(data, {
            source: sourceLabel,
            maxBlocks: opt(options, 'maxBlocks'),
          });
          if (opt(options, 'aiGroup')) {
            events = await applyAiSemanticGrouping(events, options);
            events = await enrichSemanticEvents(events, options, workspaceRoot);
          }
          const result = ingestRuntimeEvents(events, {
            workspaceRoot,
            ...buildSemanticIngestOptions(options),
          });
          ingestedEvents.push(...result.events);
        }
      } else {
        const stdin = await readStdin();
        if (stdin.trim()) {
          let events = analyzeRuntimeText(stdin, {
            source: 'stdin',
            maxBlocks: opt(options, 'maxBlocks'),
          });
          if (opt(options, 'aiGroup')) {
            events = await applyAiSemanticGrouping(events, options);
            events = await enrichSemanticEvents(events, options, workspaceRoot);
          }
          const result = ingestRuntimeEvents(events, {
            workspaceRoot,
            ...buildSemanticIngestOptions(options),
          });
          ingestedEvents.push(...result.events);
        }
      }

      const state = setPilotState({
        running: Boolean(opt(options, 'follow')),
        pid: opt(options, 'follow') ? process.pid : null,
        startedAt: new Date().toISOString(),
        sources: sourceList,
        mode: opt(options, 'follow') ? 'foreground' : 'manual',
      }, { workspaceRoot });

      if (opt(options, 'follow')) {
        if (hasAdapterSources) {
          throw new Error('Follow mode with adapter URIs is not supported via `pilot start`. Use `errpilot pilot stream <adapter> <target>`.');
        }
        const cursors = {};
        for (const source of sourceList) {
          try {
            const data = await readFile(source, 'utf8');
            cursors[source] = opt(options, 'fromStart') ? 0 : data.length;
          } catch {
            cursors[source] = 0;
          }
        }

        let alive = true;
        const stop = () => {
          alive = false;
          setPilotState({ running: false, pid: null }, { workspaceRoot });
        };
        process.on('SIGINT', stop);
        process.on('SIGTERM', stop);

        while (alive) {
          for (const source of sourceList) {
            try {
              const data = await readFile(source, 'utf8');
              const prev = Number.isFinite(cursors[source]) ? cursors[source] : 0;
              const start = data.length < prev ? 0 : prev;
              const chunk = data.slice(start);
              cursors[source] = data.length;
              if (!chunk.trim()) continue;
              let events = analyzeRuntimeText(chunk, {
                source,
                maxBlocks: opt(options, 'maxBlocks'),
              });
              if (opt(options, 'aiGroup')) {
                events = await applyAiSemanticGrouping(events, options);
                events = await enrichSemanticEvents(events, options, workspaceRoot);
              }
              const result = ingestRuntimeEvents(events, {
                workspaceRoot,
                ...buildSemanticIngestOptions(options),
              });
              if (result.ingested > 0 && !jsonOut) {
                for (const event of result.events) {
                  console.log(`${runtimeSeverityIcon(event.severity)} [${event.severity}] ${event.message}`);
                }
              }
            } catch {
              // Ignore transient file errors in follow mode.
            }
          }
          await sleep(Math.max(200, opt(options, 'pollInterval') || 1500));
        }
        return;
      }

      if (jsonOut) {
        console.log(JSON.stringify({
          status: 'ready',
          workspaceRoot,
          ingested: ingestedEvents.length,
          state,
        }, null, 2));
      } else if (ingestedEvents.length > 0) {
        formatSuccess(`Pilot ingested ${ingestedEvents.length} runtime event(s).`);
      } else {
        formatWarning('Pilot started with no detected runtime errors from current input.');
      }
    } catch (error) {
      formatError(error.message);
      exitWithCode(1);
    }
  });

pilotCmd
  .command('watch [sources...]')
  .description('Internal long-running watcher used by daemon mode')
  .option('--workspace <path>', 'Workspace root for runtime state', process.cwd())
  .option('--poll-interval <ms>', 'Polling interval for watched files', parseInt, 1500)
  .option('--max-blocks <n>', 'Max error blocks detected per ingest chunk', parseInt, 25)
  .option('--from-start', 'Read full files before tailing (default starts from end)')
  .option('--ai-group', 'Use provider-assisted semantic root-cause grouping for ingested events')
  .option('--ai-group-max-events <n>', 'Max ingested events per cycle to enrich via provider', parseInt, 3)
  .option('--semantic-merge-threshold <n>', 'Semantic merge threshold (0-1)', parseFloat, 0.74)
  .option('--semantic-lexical-threshold <n>', 'Lexical fallback merge threshold (0-1)', parseFloat, 0.62)
  .option('--semantic-embedding-threshold <n>', 'Embedding similarity floor for merges (0-1)', parseFloat, 0.84)
  .option('--no-provider-embeddings', 'Disable provider embeddings (lexical-only semantic grouping)')
  .option('--provider-embeddings', 'Use provider embeddings for semantic grouping', true)
  .option('--embedding-model <id>', 'Embedding model override (defaults to active model)')
  .option('--embedding-cache-ttl-hours <n>', 'Embedding cache TTL (hours)', parseFloat, 24)
  .option('--embedding-cache-max <n>', 'Embedding cache max entries', parseInt, 400)
  .option('--quiet', 'Suppress console output')
  .action(async (sources, options) => {
    const workspaceRoot = path.resolve(opt(options, 'workspace') || process.cwd());
    options.aiGroup = optFlag(options, 'aiGroup') || getConfig('pilotAiGroupEnabled') === true;
    const sourceList = Array.isArray(sources) ? sources.filter(Boolean) : [];
    const cursors = {};

    for (const source of sourceList) {
      try {
        const data = await readFile(source, 'utf8');
        cursors[source] = opt(options, 'fromStart') ? 0 : data.length;
      } catch {
        cursors[source] = 0;
      }
    }

    setPilotState({
      running: true,
      pid: process.pid,
      startedAt: new Date().toISOString(),
      sources: sourceList,
      mode: 'daemon',
    }, { workspaceRoot });

    let alive = true;
    const stop = () => {
      alive = false;
      setPilotState({ running: false, pid: null }, { workspaceRoot });
    };
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);

    while (alive) {
      for (const source of sourceList) {
        try {
          const data = await readFile(source, 'utf8');
          const prev = Number.isFinite(cursors[source]) ? cursors[source] : 0;
          const start = data.length < prev ? 0 : prev;
          const chunk = data.slice(start);
          cursors[source] = data.length;
          if (!chunk.trim()) continue;
          let events = analyzeRuntimeText(chunk, {
            source,
            maxBlocks: opt(options, 'maxBlocks'),
          });
          if (opt(options, 'aiGroup')) {
            events = await applyAiSemanticGrouping(events, options);
            events = await enrichSemanticEvents(events, options, workspaceRoot);
          }
          const result = ingestRuntimeEvents(events, {
            workspaceRoot,
            ...buildSemanticIngestOptions(options),
          });
          if (!opt(options, 'quiet') && result.ingested > 0) {
            for (const event of result.events) {
              console.log(`${runtimeSeverityIcon(event.severity)} [${event.severity}] ${event.message}`);
            }
          }
        } catch {
          // Keep daemon alive on source read failures.
        }
      }
      await sleep(Math.max(200, opt(options, 'pollInterval') || 1500));
    }
  });

pilotCmd
  .command('stop')
  .description('Stop pilot daemon/process for this workspace')
  .option('--workspace <path>', 'Workspace root for runtime state', process.cwd())
  .option('--json', 'Output structured JSON')
  .action((options) => {
    try {
      const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
      const workspaceRoot = path.resolve(opt(options, 'workspace') || process.cwd());
      const state = getPilotState({ workspaceRoot });
      let stoppedPid = null;
      if (state?.pid) {
        try {
          // stopPid verifies the PID actually runs errpilot before signaling,
          // so a stale/recycled PID can never kill an unrelated process.
          if (stopPid(state.pid)) {
            stoppedPid = state.pid;
          } else {
            stoppedPid = null;
          }
        } catch {
          stoppedPid = null;
        }
      }
      const next = setPilotState({
        running: false,
        pid: null,
        mode: 'manual',
      }, { workspaceRoot });
      if (jsonOut) {
        console.log(JSON.stringify({ status: 'stopped', stoppedPid, state: next }, null, 2));
      } else if (stoppedPid) {
        formatSuccess(`Pilot stopped (pid ${stoppedPid}).`);
      } else {
        formatWarning('Pilot was not running.');
      }
    } catch (error) {
      formatError(error.message);
      exitWithCode(1);
    }
  });

pilotCmd
  .command('status')
  .description('Show runtime pilot state and top grouped failures')
  .option('--workspace <path>', 'Workspace root for runtime state', process.cwd())
  .option('--limit <n>', 'Top cluster count', parseInt, 5)
  .option('--json', 'Output structured JSON')
  .action((options) => {
    try {
      const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
      const workspaceRoot = path.resolve(opt(options, 'workspace') || process.cwd());
      const state = getPilotState({ workspaceRoot });
      const recent = getRuntimeEvents({ workspaceRoot, limit: 1 });
      const clusters = getRuntimeClusterStats({ workspaceRoot, limit: opt(options, 'limit') || 5 });
      if (jsonOut) {
        console.log(JSON.stringify({
          workspaceRoot,
          pilot: state,
          lastEvent: recent[0] || null,
          topClusters: clusters,
        }, null, 2));
        return;
      }
      console.log('');
      console.log(chalk.bold.white('  🚦 Pilot Status'));
      console.log(chalk.dim('  ─'.repeat(22)));
      console.log(`  Workspace: ${workspaceRoot}`);
      console.log(`  Running: ${state.running ? 'yes' : 'no'}`);
      if (state.pid) console.log(`  PID: ${state.pid}`);
      if (state.startedAt) console.log(`  Started: ${state.startedAt}`);
      if (state.sources?.length) console.log(`  Sources: ${state.sources.join(', ')}`);
      if (recent[0]) {
        console.log(`  Last Event: [${recent[0].severity}] ${recent[0].message}`);
      }
      if (clusters.length) {
        console.log('');
        console.log(chalk.bold('  Top Runtime Clusters'));
        clusters.forEach((cluster) => {
          console.log(`  ${runtimeSeverityIcon(cluster.severity)} ${cluster.message} (${cluster.count})`);
        });
      }
      console.log('');
    } catch (error) {
      formatError(error.message);
      exitWithCode(1);
    }
  });

pilotCmd
  .command('import <adapter> [target]')
  .description('Ingest runtime logs from adapters: docker | journal | k8s')
  .option('--workspace <path>', 'Workspace root for runtime state', process.cwd())
  .option('--tail-lines <n>', 'How many adapter log lines to ingest', parseInt, 500)
  .option('--max-blocks <n>', 'Max error blocks detected per ingest run', parseInt, 50)
  .option('--ai-group', 'Use provider-assisted semantic root-cause grouping')
  .option('--ai-group-max-events <n>', 'Max ingested events to enrich', parseInt, 6)
  .option('--semantic-merge-threshold <n>', 'Semantic merge threshold (0-1)', parseFloat, 0.74)
  .option('--semantic-lexical-threshold <n>', 'Lexical fallback merge threshold (0-1)', parseFloat, 0.62)
  .option('--semantic-embedding-threshold <n>', 'Embedding similarity floor for merges (0-1)', parseFloat, 0.84)
  .option('--no-provider-embeddings', 'Disable provider embeddings (lexical-only semantic grouping)')
  .option('--provider-embeddings', 'Use provider embeddings for semantic grouping', true)
  .option('--embedding-model <id>', 'Embedding model override (defaults to active model)')
  .option('--embedding-cache-ttl-hours <n>', 'Embedding cache TTL (hours)', parseFloat, 24)
  .option('--embedding-cache-max <n>', 'Embedding cache max entries', parseInt, 400)
  .option('--json', 'Output structured JSON')
  .action(async (adapter, target, options) => {
    try {
      const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
      options.aiGroup = optFlag(options, 'aiGroup') || getConfig('pilotAiGroupEnabled') === true;
      const workspaceRoot = path.resolve(opt(options, 'workspace') || process.cwd());
      const resolved = buildAdapterCommand(String(adapter || '').toLowerCase(), target, opt(options, 'tailLines'));
      const run = spawnSync(resolved.cmd, resolved.args, { encoding: 'utf8' });
      if (run.status !== 0) {
        const detail = run.stderr || run.stdout || `${resolved.cmd} exited ${run.status}`;
        throw new Error(detail.trim());
      }
      const text = `${run.stdout || ''}${run.stderr || ''}`.trim();
      if (!text) {
        if (jsonOut) {
          console.log(JSON.stringify({ adapter, target: target || '', ingested: 0, message: 'No logs returned.' }, null, 2));
        } else {
          formatWarning('Adapter returned no logs to ingest.');
        }
        return;
      }
      let events = analyzeRuntimeText(text, {
        source: `${adapter}:${target || 'default'}`,
        maxBlocks: opt(options, 'maxBlocks'),
      });
      if (opt(options, 'aiGroup')) {
        events = await applyAiSemanticGrouping(events, options);
        events = await enrichSemanticEvents(events, options, workspaceRoot);
      }
      const result = ingestRuntimeEvents(events, {
        workspaceRoot,
        ...buildSemanticIngestOptions(options),
      });
      if (jsonOut) {
        console.log(JSON.stringify({
          adapter,
          target: target || '',
          workspaceRoot,
          ingested: result.ingested,
          topClusters: getRuntimeClusterStats({ workspaceRoot, limit: 5 }),
        }, null, 2));
      } else {
        formatSuccess(`Pilot imported ${result.ingested} event(s) from ${adapter}${target ? `:${target}` : ''}.`);
      }
    } catch (error) {
      formatError(error.message);
      exitWithCode(1);
    }
  });

pilotCmd
  .command('stream <adapter> [target]')
  .description('Live-stream adapter logs into pilot store (docker/journal/k8s follow mode)')
  .option('--workspace <path>', 'Workspace root for runtime state', process.cwd())
  .option('--tail-lines <n>', 'Initial adapter log lines before follow mode', parseInt, 200)
  .option('--max-blocks <n>', 'Max error blocks detected per ingest chunk', parseInt, 25)
  .option('--ai-group', 'Use provider-assisted semantic root-cause grouping')
  .option('--ai-group-max-events <n>', 'Max events per chunk to enrich via provider', parseInt, 4)
  .option('--semantic-merge-threshold <n>', 'Semantic merge threshold (0-1)', parseFloat, 0.74)
  .option('--semantic-lexical-threshold <n>', 'Lexical fallback merge threshold (0-1)', parseFloat, 0.62)
  .option('--semantic-embedding-threshold <n>', 'Embedding similarity floor for merges (0-1)', parseFloat, 0.84)
  .option('--no-provider-embeddings', 'Disable provider embeddings (lexical-only semantic grouping)')
  .option('--provider-embeddings', 'Use provider embeddings for semantic grouping', true)
  .option('--embedding-model <id>', 'Embedding model override (defaults to active model)')
  .option('--embedding-cache-ttl-hours <n>', 'Embedding cache TTL (hours)', parseFloat, 24)
  .option('--embedding-cache-max <n>', 'Embedding cache max entries', parseInt, 400)
  .option('--json', 'Output structured JSON')
  .action(async (adapter, target, options) => {
    try {
      const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
      options.aiGroup = optFlag(options, 'aiGroup') || getConfig('pilotAiGroupEnabled') === true;
      const workspaceRoot = path.resolve(opt(options, 'workspace') || process.cwd());
      const resolved = buildAdapterCommand(String(adapter || '').toLowerCase(), target, opt(options, 'tailLines'), true);
      setPilotState({
        running: true,
        pid: process.pid,
        startedAt: new Date().toISOString(),
        sources: [`${adapter}:${target || 'default'}`],
        mode: 'adapter-stream',
      }, { workspaceRoot });

      const child = spawn(resolved.cmd, resolved.args, {
        cwd: workspaceRoot,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let buffer = '';
      let alive = true;
      const stop = () => {
        alive = false;
        try { child.kill('SIGTERM'); } catch { /* ignore */ }
        setPilotState({ running: false, pid: null }, { workspaceRoot });
      };
      process.on('SIGINT', stop);
      process.on('SIGTERM', stop);

      const consumeChunk = async (chunk) => {
        if (!alive) return;
        buffer += chunk.toString('utf8');
        const parts = buffer.split('\n');
        buffer = parts.pop() || '';
        const text = parts.join('\n').trim();
        if (!text) return;
        let events = analyzeRuntimeText(text, {
          source: `${adapter}:${target || 'default'}`,
          maxBlocks: opt(options, 'maxBlocks'),
        });
        if (opt(options, 'aiGroup')) {
          events = await applyAiSemanticGrouping(events, options);
          events = await enrichSemanticEvents(events, options, workspaceRoot);
        }
        const result = ingestRuntimeEvents(events, {
          workspaceRoot,
          ...buildSemanticIngestOptions(options),
        });
        if (!jsonOut) {
          for (const event of result.events) {
            console.log(`${runtimeSeverityIcon(event.severity)} [${event.severity}] ${event.message}`);
          }
        }
      };

      child.stdout.on('data', (chunk) => {
        void consumeChunk(chunk);
      });
      child.stderr.on('data', (chunk) => {
        void consumeChunk(chunk);
      });

      await new Promise((resolve, reject) => {
        child.on('error', reject);
        child.on('close', (code) => {
          if (alive && code !== 0) {
            reject(new Error(`${resolved.cmd} exited with code ${code}`));
            return;
          }
          resolve();
        });
      });
    } catch (error) {
      formatError(error.message);
      exitWithCode(1);
    }
  });

program
  .command('attach')
  .description('Auto-attach to a running workspace process, ingest runtime logs, and auto-analyze incidents')
  .option('--workspace <path>', 'Workspace root for runtime state', process.cwd())
  .option('--pid <n>', 'Attach to a specific process id', parseInt)
  .option('--list', 'List attachable workspace processes and exit')
  .option('--tail-lines <n>', 'Initial line window for PID stream (when supported)', parseInt, 200)
  .option('--max-blocks <n>', 'Max error blocks detected per ingest chunk', parseInt, 25)
  .option('--ai', 'Enable provider-backed enrichment + root-cause grouping')
  .option('--auto-analyze', 'Ask provider for per-incident root-cause/fix extraction', true)
  .option('--no-auto-analyze', 'Disable per-incident provider analysis')
  .option('--autopatch', 'Guarded auto-apply patch loop for fresh incidents')
  .option('--validate <command>', 'Validation command required for --autopatch (example: npm test)')
  .option('--autopatch-policy <mode>', 'Autopatch policy profile: strict|balanced|aggressive', 'balanced')
  .option('--autopatch-max-lines <n>', 'Guardrail override for max changed lines per autopatch', parseInt)
  .option('--autopatch-max-attempts <n>', 'Override max autopatch attempts per incident fingerprint', parseInt)
  .option('--autopatch-min-confidence <n>', 'Override minimum confidence threshold (0-1) for autopatch', parseFloat)
  .option('--no-calibrate-confidence', 'Disable historical confidence calibration')
  .option('--group <mode>', 'Display mode: none|root-cause', 'root-cause')
  .option('--json', 'Output JSON')
  .action(async (options) => {
    try {
      const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
      const workspaceRoot = path.resolve(opt(options, 'workspace') || process.cwd());
      const candidates = listWorkspaceProcessCandidates(workspaceRoot, 40);

      if (opt(options, 'list')) {
        if (jsonOut) {
          console.log(JSON.stringify({ workspaceRoot, candidates }, null, 2));
          return;
        }
        if (!candidates.length) {
          formatWarning('No running workspace processes detected for attach.');
          return;
        }
        console.log('');
        console.log(chalk.bold.white('  🔗 Attachable Processes'));
        console.log(chalk.dim('  ─'.repeat(26)));
        candidates.forEach((item) => {
          console.log(`  - pid=${item.pid} ${item.command.slice(0, 160)}`);
        });
        console.log('');
        return;
      }

      const chosenPid = Number(opt(options, 'pid')) || Number(candidates[0]?.pid || 0);
      if (!chosenPid) {
        throw new Error('No process selected. Use `errpilot attach --list` and retry with `--pid <n>`.');
      }
      if (opt(options, 'autopatch') && !opt(options, 'validate')) {
        throw new Error('`--autopatch` requires `--validate <command>` for guarded apply.');
      }
      const autopatchPolicy = resolveAutopatchPolicy(opt(options, 'autopatchPolicy'), {
        maxLines: opt(options, 'autopatchMaxLines'),
        maxAttempts: opt(options, 'autopatchMaxAttempts'),
        minConfidence: opt(options, 'autopatchMinConfidence'),
      });
      const attachSpec = buildAttachCommand(chosenPid, { tailLines: opt(options, 'tailLines') });
      if (!attachSpec) {
        throw new Error('No supported process-log attach backend found on this OS. Supported: Linux(journalctl), macOS(log stream).');
      }

      setPilotState({
        running: true,
        pid: process.pid,
        startedAt: new Date().toISOString(),
        sources: [`attach:pid:${chosenPid}`],
        mode: 'process-attach',
        attachment: {
          targetPid: chosenPid,
          backend: attachSpec.label,
          workspaceRoot,
        },
      }, { workspaceRoot });

      if (!jsonOut) {
        formatSuccess(`Attached to pid ${chosenPid} via ${attachSpec.label}. Listening for runtime incidents...`);
        if (opt(options, 'autopatch')) {
          formatSuccess(`Autopatch policy=${autopatchPolicy.profile} maxLines=${autopatchPolicy.maxLines} maxAttempts=${autopatchPolicy.maxAttempts} minConfidence=${autopatchPolicy.minConfidence}`);
        }
      }

      const child = spawn(attachSpec.cmd, attachSpec.args, {
        cwd: workspaceRoot,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let alive = true;
      let buffer = '';
      const autopatchAttempts = new Map();
      const stop = () => {
        alive = false;
        try { child.kill('SIGTERM'); } catch { /* ignore */ }
        setPilotState({ running: false, pid: null }, { workspaceRoot });
      };
      process.on('SIGINT', stop);
      process.on('SIGTERM', stop);

      const consumeText = async (chunk) => {
        if (!alive) return;
        buffer += chunk.toString('utf8');
        const parts = buffer.split('\n');
        buffer = parts.pop() || '';
        const text = parts.join('\n').trim();
        if (!text) return;

        let events = analyzeRuntimeText(text, {
          source: `attach:pid:${chosenPid}`,
          maxBlocks: opt(options, 'maxBlocks'),
        });
        if (!events.length) return;

        if (opt(options, 'autoAnalyze')) {
          const enriched = [];
          for (const event of events) {
            let next = { ...event };
            if (opt(options, 'ai') && event.block) {
              try {
                const analysis = await analyzeErrorDetailed(event.block, { ...options, noSpinner: true });
                const sections = parseStructuredResponse(analysis.raw || '');
                next.rootCause = (sections.why_happened || sections.what_happened || event.rootCause || '').split('\n')[0] || event.rootCause;
                next.suggestion = (sections.how_to_fix || sections.suggested_fix || event.suggestion || '').split('\n')[0] || event.suggestion;
              } catch {
                // Keep heuristic fallback if provider analysis fails.
              }
            }
            enriched.push(next);
          }
          events = enriched;
        }

        if (opt(options, 'ai')) {
          events = await applyAiSemanticGrouping(events, options);
          events = await enrichSemanticEvents(events, { ...options, aiGroup: true }, workspaceRoot);
        }

        const result = ingestRuntimeEvents(events, {
          workspaceRoot,
          ...buildSemanticIngestOptions({ ...options, aiGroup: Boolean(opt(options, 'ai')) }),
        });

        if (opt(options, 'autopatch')) {
          const maxAttempts = Math.max(1, Number(autopatchPolicy.maxAttempts || 2));
          for (const event of result.events) {
            const key = String(event.fingerprint || event.id || '');
            const used = Number(autopatchAttempts.get(key) || 0);
            if (used >= maxAttempts) continue;
            autopatchAttempts.set(key, used + 1);
            try {
              const fixResult = await analyzeFixDetailed(event.block || event.message || '', {
                ...options,
                noSpinner: true,
              });
              const confidenceScore = Number(fixResult?.meta?.analysisConfidence?.score);
              if (Number.isFinite(confidenceScore) && confidenceScore < Number(autopatchPolicy.minConfidence || 0)) {
                if (!jsonOut) {
                  formatWarning(`Autopatch skipped for ${key}: confidence ${confidenceScore.toFixed(2)} below ${autopatchPolicy.minConfidence}.`);
                }
                continue;
              }
              const diffSection = extractDiff(fixResult.raw || '');
              const guarded = tryGuardedAutoPatch(diffSection, {
                workspaceRoot,
                validateCommand: String(opt(options, 'validate') || ''),
                maxChangedLines: Number(autopatchPolicy.maxLines || 8),
              });
              if (!jsonOut) {
                if (guarded.ok) formatSuccess(`Autopatch applied for ${key}: ${guarded.message}`);
                else formatWarning(`Autopatch skipped for ${key}: ${guarded.message}`);
              }
              if (guarded.ok) {
                try {
                  recordFixOutcome({
                    command: 'attach',
                    language: detectLanguage(event.block || '').language || 'unknown',
                    provider: opt(options, 'provider') || resolveProviderConfig(options).provider || 'unknown',
                    model: opt(options, 'model') || resolveProviderConfig(options).model || 'unknown',
                    success: true,
                    score: Number(fixResult?.meta?.analysisConfidence?.score),
                    level: String(fixResult?.meta?.analysisConfidence?.level || ''),
                    source: 'autopatch',
                  });
                  if (isTeamMemoryEnabled()) {
                    recordTeamMemory({
                      signature: event.message || event.rootCause || key,
                      outcome: 'accepted',
                      summary: event.rootCause || '',
                      language: detectLanguage(event.block || '').language || 'unknown',
                      provider: opt(options, 'provider') || resolveProviderConfig(options).provider || 'unknown',
                      model: opt(options, 'model') || resolveProviderConfig(options).model || 'unknown',
                      diffPreview: String(diffSection || '').slice(0, 2800),
                      tags: ['attach', 'autopatch', 'runtime'],
                    }, { rootDir: workspaceRoot });
                  }
                } catch {
                  // Best effort metrics/memory capture.
                }
              }
            } catch (error) {
              if (!jsonOut) {
                formatWarning(`Autopatch analysis failed for ${key}: ${error.message}`);
              }
            }
          }
        }

        if (jsonOut) {
          console.log(JSON.stringify({ ingested: result.ingested, events: result.events }, null, 2));
          return;
        }

        if (options.group === 'root-cause') {
          const clusters = getRuntimeClusterStats({ workspaceRoot, limit: 8 });
          console.log('');
          console.log(chalk.bold.white('  🔴 Live Root-Cause Feed'));
          console.log(chalk.dim('  ─'.repeat(26)));
          for (const cluster of clusters) {
            const hint = (cluster.suggestion || '').split('\n')[0] || 'No fix hint yet';
            const confidence = runtimeIncidentConfidence(cluster);
            console.log(`  ${runtimeSeverityIcon(cluster.severity)} [${cluster.severity}] ${cluster.rootCause || cluster.message} (${cluster.count}) [conf ${confidence.toFixed(2)}]`);
            console.log(chalk.dim(`    fix: ${hint}`));
          }
        } else {
          for (const event of result.events) {
            const hint = (event.suggestion || '').split('\n')[0] || 'No fix hint yet';
            const confidence = runtimeIncidentConfidence(event);
            console.log(`  ${runtimeSeverityIcon(event.severity)} [${event.severity}] ${event.message} [conf ${confidence.toFixed(2)}]`);
            console.log(chalk.dim(`    fix: ${hint}`));
          }
        }
      };

      child.stdout.on('data', (chunk) => { void consumeText(chunk); });
      child.stderr.on('data', (chunk) => { void consumeText(chunk); });

      await new Promise((resolve, reject) => {
        child.on('error', reject);
        child.on('close', (code) => {
          if (alive && code !== 0) {
            reject(new Error(`${attachSpec.cmd} exited with code ${code}`));
            return;
          }
          resolve();
        });
      });
    } catch (error) {
      formatError(error.message);
      exitWithCode(1);
    }
  });

program
  .command('tail [source]')
  .description('Show recent runtime failures from pilot store or ingest a log source')
  .option('--workspace <path>', 'Workspace root for runtime state', process.cwd())
  .option('--limit <n>', 'Number of events to show', parseInt, 20)
  .option('--severity <level>', 'critical|error|warning')
  .option('--max-blocks <n>', 'Max error blocks to ingest from provided source', parseInt, 25)
  .option('--live', 'Follow a source file continuously and stream incident feed')
  .option('--from-start', 'When --live, start from file beginning')
  .option('--poll-interval <ms>', 'Polling interval for --live mode', parseInt, 1200)
  .option('--ai', 'Enrich streamed events with AI root-cause + one-line fix')
  .option('--group <mode>', 'Grouping mode: none|root-cause', 'none')
  .option('--slo-target <pct>', 'SLO target percentage used for burn-rate signal', parseFloat, Number(getConfig('runtimeSloTarget') || 99.9))
  .option('--slo-window-hours <n>', 'Lookback window (hours) for SLO signal', parseInt, Number(getConfig('runtimeSloWindowHours') || 24))
  .option('--json', 'Output structured JSON')
  .action(async (source, options) => {
    try {
      const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
      const workspaceRoot = path.resolve(opt(options, 'workspace') || process.cwd());
      if (opt(options, 'live') && !source) {
        throw new Error('Live mode requires a source file path.');
      }
      if (opt(options, 'live') && jsonOut) {
        throw new Error('Live mode does not support --json.');
      }
      if (source) {
        if (!opt(options, 'live')) {
          const data = await readFile(source, 'utf8');
          let events = analyzeRuntimeText(data, { source, maxBlocks: opt(options, 'maxBlocks') });
          if (opt(options, 'ai')) {
            events = await applyAiSemanticGrouping(events, options);
            events = await enrichSemanticEvents(events, { ...options, aiGroup: true }, workspaceRoot);
          }
          ingestRuntimeEvents(events, {
            workspaceRoot,
            ...buildSemanticIngestOptions({ ...options, aiGroup: Boolean(opt(options, 'ai')) }),
          });
        } else {
          let cursor = 0;
          try {
            const initial = await readFile(source, 'utf8');
            cursor = opt(options, 'fromStart') ? 0 : initial.length;
          } catch {
            cursor = 0;
          }
          let alive = true;
          const stop = () => { alive = false; };
          process.on('SIGINT', stop);
          process.on('SIGTERM', stop);
          formatSuccess(`Live incident feed started for ${source}`);
          while (alive) {
            try {
              const data = await readFile(source, 'utf8');
              const start = data.length < cursor ? 0 : cursor;
              const chunk = data.slice(start);
              cursor = data.length;
              if (chunk.trim()) {
                let events = analyzeRuntimeText(chunk, { source, maxBlocks: opt(options, 'maxBlocks') });
                if (opt(options, 'ai')) {
                  events = await applyAiSemanticGrouping(events, options);
                  events = await enrichSemanticEvents(events, { ...options, aiGroup: true }, workspaceRoot);
                }
                const result = ingestRuntimeEvents(events, {
                  workspaceRoot,
                  ...buildSemanticIngestOptions({ ...options, aiGroup: Boolean(opt(options, 'ai')) }),
                });
                const windowEvents = getRuntimeEvents({ workspaceRoot, limit: 5000 });
                const sloSignal = computeRuntimeSloSignal(windowEvents, {
                  target: opt(options, 'sloTarget'),
                  windowHours: opt(options, 'sloWindowHours'),
                });
                if (options.group === 'root-cause') {
                  const clusters = getRuntimeClusterStats({ workspaceRoot, limit: Math.max(1, opt(options, 'limit') || 8) });
                  console.log('');
                  console.log(chalk.bold.white('  🔴 Live Root-Cause Feed'));
                  console.log(chalk.dim('  ─'.repeat(26)));
                  console.log(chalk.dim(`  SLO ${sloSignal.targetPct}% • burn ${sloSignal.burnRate.toFixed(2)} • ${sloSignal.status}`));
                  for (const cluster of clusters) {
                    const hint = (cluster.suggestion || '').split('\n')[0] || 'No fix hint yet';
                    const confidence = runtimeIncidentConfidence(cluster);
                    console.log(`  ${runtimeSeverityIcon(cluster.severity)} [${cluster.severity}] ${cluster.rootCause || cluster.message} (${cluster.count}) [conf ${confidence.toFixed(2)}]`);
                    console.log(chalk.dim(`    fix: ${hint}`));
                  }
                } else {
                  for (const event of result.events) {
                    const loc = event.location?.file ? ` (${event.location.file}:${event.location.line || '?'})` : '';
                    const hint = (event.suggestion || '').split('\n')[0] || 'No fix hint yet';
                    const confidence = runtimeIncidentConfidence(event);
                    console.log(`  ${runtimeSeverityIcon(event.severity)} [${event.severity}] ${event.message}${loc} [conf ${confidence.toFixed(2)}]`);
                    console.log(chalk.dim(`    fix: ${hint}`));
                  }
                }
              }
            } catch {
              // Ignore transient source read errors in live mode.
            }
            await sleep(Math.max(200, Number(opt(options, 'pollInterval') || 1200)));
          }
          return;
        }
      }
      const events = getRuntimeEvents({
        workspaceRoot,
        limit: opt(options, 'limit') || 20,
        severity: opt(options, 'severity'),
      });
      const windowEvents = getRuntimeEvents({ workspaceRoot, limit: 5000 });
      const sloSignal = computeRuntimeSloSignal(windowEvents, {
        target: opt(options, 'sloTarget'),
        windowHours: opt(options, 'sloWindowHours'),
      });
      if (jsonOut) {
        console.log(JSON.stringify({ workspaceRoot, count: events.length, events, slo: sloSignal }, null, 2));
        return;
      }
      if (events.length === 0) {
        formatWarning('No runtime events found.');
        return;
      }
      console.log('');
      console.log(chalk.bold.white('  🛰 Runtime Tail'));
      console.log(chalk.dim('  ─'.repeat(22)));
      console.log(chalk.dim(`  SLO ${sloSignal.targetPct}% • burn ${sloSignal.burnRate.toFixed(2)} • ${sloSignal.status} • sample ${sloSignal.sampleSize}`));
      for (const event of events) {
        const loc = event.location?.file ? ` (${event.location.file}:${event.location.line || '?'})` : '';
        console.log(`  ${runtimeSeverityIcon(event.severity)} [${event.severity}] ${event.message}${loc}`);
        console.log(chalk.dim(`    ${event.source} • ${event.ts}`));
      }
      console.log('');
    } catch (error) {
      formatError(error.message);
      exitWithCode(1);
    }
  });

program
  .command('timeline <incidentId>')
  .description('Show incident timeline: first seen, spikes, deploy hints, and blast radius')
  .option('--workspace <path>', 'Workspace root for runtime state', process.cwd())
  .option('--slo-target <pct>', 'SLO target percentage used for incident burn-rate signal', parseFloat, Number(getConfig('runtimeSloTarget') || 99.9))
  .option('--slo-window-hours <n>', 'Lookback window (hours) for incident SLO signal', parseInt, Number(getConfig('runtimeSloWindowHours') || 24))
  .option('--json', 'Output structured JSON')
  .action((incidentId, options) => {
    try {
      const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
      const workspaceRoot = path.resolve(opt(options, 'workspace') || process.cwd());
      const timeline = buildIncidentTimeline(incidentId, workspaceRoot, {
        sloTarget: opt(options, 'sloTarget'),
        sloWindowHours: opt(options, 'sloWindowHours'),
      });
      if (jsonOut) {
        console.log(JSON.stringify(timeline, null, 2));
        return;
      }
      console.log('');
      console.log(chalk.bold.white('  🕒 Incident Timeline'));
      console.log(chalk.dim('  ─'.repeat(26)));
      console.log(`  Incident: ${incidentId}`);
      console.log(`  First Seen: ${timeline.firstSeen || 'n/a'}`);
      console.log(`  Last Seen: ${timeline.lastSeen || 'n/a'}`);
      console.log(`  Occurrences: ${timeline.occurrences}`);
      console.log(`  Highest Severity: ${timeline.blastRadius.highestSeverity}`);
      console.log(`  Blast Radius: ${timeline.blastRadius.sources} source(s), ${timeline.blastRadius.files} file(s)`);
      if (timeline.impact) {
        console.log(`  Impact Score: ${timeline.impact.score} (${timeline.impact.level})`);
      }
      if (timeline.slo) {
        console.log(`  SLO Burn: ${timeline.slo.burnRate} (target ${timeline.slo.targetPct}% • ${timeline.slo.status})`);
      }
      if (timeline.spikes.length) {
        console.log('');
        console.log(chalk.bold('  Frequency Spikes'));
        timeline.spikes.forEach((item) => {
          console.log(`  - ${item.hour}: ${item.count} events`);
        });
      }
      if (timeline.deployHints.length) {
        console.log('');
        console.log(chalk.bold('  Deploy Correlation Hints'));
        timeline.deployHints.forEach((item) => {
          console.log(`  - ${item.sha} ${item.ts} ${item.subject}`);
        });
      }
      console.log('');
    } catch (error) {
      formatError(error.message);
      exitWithCode(1);
    }
  });

program
  .command('share <incidentId>')
  .description('Export redacted incident report + fix plan (optionally as gist)')
  .option('--workspace <path>', 'Workspace root for runtime state', process.cwd())
  .option('--redact', 'Redact sensitive tokens in exported report')
  .option('--redact-emails', 'Redact emails in exported report')
  .option('--gist', 'Publish report via `gh gist create` if GitHub CLI is available')
  .option('--out <file>', 'Output report path')
  .option('--json', 'Output JSON')
  .action((incidentId, options) => {
    try {
      const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
      const workspaceRoot = path.resolve(opt(options, 'workspace') || process.cwd());
      const timeline = buildIncidentTimeline(incidentId, workspaceRoot);
      const event = timeline.target;
      const header = `# ErrPilot Incident Report\n\n- Incident ID: ${incidentId}\n- Severity: ${event.severity || 'warning'}\n- First Seen: ${timeline.firstSeen || 'n/a'}\n- Last Seen: ${timeline.lastSeen || 'n/a'}\n- Occurrences: ${timeline.occurrences}\n`;
      const rootCause = `\n## Root Cause\n\n${timeline.rootCause || 'Unknown'}\n`;
      const fixPlan = `\n## One-Line Fix Plan\n\n${timeline.suggestion || 'No fix suggestion available.'}\n`;
      const blast = `\n## Blast Radius\n\n- Sources: ${timeline.blastRadius.sources}\n- Files: ${timeline.blastRadius.files}\n- Highest Severity: ${timeline.blastRadius.highestSeverity}\n`;
      const deploy = timeline.deployHints.length
        ? `\n## Deploy Correlation Hints\n\n${timeline.deployHints.map((item) => `- ${item.sha} ${item.ts} ${item.subject}`).join('\n')}\n`
        : '\n## Deploy Correlation Hints\n\n- No commit hints found in the incident window.\n';
      const snippet = `\n## Error Snippet\n\n\`\`\`\n${String(event.block || '').slice(0, 2400)}\n\`\`\`\n`;
      let report = `${header}${rootCause}${fixPlan}${blast}${deploy}${snippet}`;
      if (opt(options, 'redact')) {
        report = redactReportText(report, { redactEmails: Boolean(opt(options, 'redactEmails')) });
      }

      const outFile = opt(options, 'out')
        ? path.resolve(opt(options, 'out'))
        : path.join(workspaceRoot, '.errpilot', 'shares', `incident-${incidentId}.md`);
      mkdirSync(path.dirname(outFile), { recursive: true });
      writeFileSync(outFile, report, 'utf8');

      let gistUrl = '';
      let gistError = '';
      if (opt(options, 'gist')) {
        const gist = spawnSync('gh', ['gist', 'create', outFile, '-d', `ErrPilot incident ${incidentId}`], { encoding: 'utf8' });
        if (gist.status === 0) {
          gistUrl = String(gist.stdout || '').trim();
        } else {
          gistError = String(gist.stderr || gist.stdout || 'Unable to publish gist.').trim();
        }
      }

      const payload = {
        incidentId,
        outFile,
        redacted: Boolean(opt(options, 'redact')),
        gist: gistUrl,
        gistError,
      };
      if (jsonOut) {
        console.log(JSON.stringify(payload, null, 2));
        return;
      }
      formatSuccess(`Incident report exported: ${outFile}`);
      if (gistUrl) formatSuccess(`Gist: ${gistUrl}`);
      if (opt(options, 'gist') && !gistUrl) formatWarning(`Gist publish failed: ${gistError || 'gh CLI not available.'}`);
    } catch (error) {
      formatError(error.message);
      exitWithCode(1);
    }
  });

program
  .command('explain [target]')
  .description('Explain the last runtime error (or event id) with fix guidance')
  .option('--workspace <path>', 'Workspace root for runtime state', process.cwd())
  .option('--simple', 'Concise 2AM mode explanation')
  .option('--ai', 'Ask provider for expanded explanation based on stored event block')
  .option('--why-confidence', 'Explain why confidence moved up/down in AI mode')
  .option('--json', 'Output structured JSON')
  .option('--provider <provider>', 'LLM provider override')
  .option('--model <model>', 'LLM model override')
  .option('--api-key <key>', 'API key override')
  .option('--base-url <url>', 'Base URL override')
  .option('--provider-fallbacks <provider...>', 'Ordered fallback providers to try if primary fails')
  .option('--provider-auto-fallback', 'Auto-append standard fallback providers')
  .option('--no-provider-auto-fallback', 'Disable automatic provider fallback chain')
  .action(async (target, options) => {
    try {
      const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
      const workspaceRoot = path.resolve(opt(options, 'workspace') || process.cwd());
      const key = target || 'last-error';
      let event = null;
      if (key === 'last-error') {
        event = getLastRuntimeEvent({ workspaceRoot });
      } else {
        const pool = getRuntimeEvents({ workspaceRoot, limit: 500 });
        event = pool.find((item) => item.id === key) || null;
      }

      if (!event) {
        throw new Error('No runtime event available. Run `errpilot pilot start` or `errpilot tail <logfile>` first.');
      }

      let ai = null;
      if (opt(options, 'ai')) {
        const analysis = await analyzeErrorDetailed(event.block, { ...options, noSpinner: true });
        const sections = parseStructuredResponse(analysis.raw);
        ai = {
          raw: analysis.raw,
          sections,
          meta: analysis.meta,
        };
      }

      if (jsonOut) {
        console.log(JSON.stringify({
          event,
          simple: {
            rootCause: event.rootCause,
            suggestion: event.suggestion,
          },
          ai,
          confidenceReason: ai?.meta?.analysisConfidence ? summarizeConfidenceDelta(ai.meta.analysisConfidence) : '',
        }, null, 2));
        return;
      }

      console.log('');
      console.log(chalk.bold.white(`  ${runtimeSeverityIcon(event.severity)} Runtime Error Detected`));
      console.log(chalk.dim('  ─'.repeat(28)));
      console.log(`  ${event.message}`);
      console.log('');
      if (opt(options, 'simple') || !ai) {
        console.log(chalk.bold('  🧠 Root Cause'));
        console.log(`  ${event.rootCause}`);
        console.log('');
        console.log(chalk.bold('  💡 Suggested Fix'));
        console.log(`  ${event.suggestion}`);
      } else {
        console.log(formatResponse(ai.raw, {
          compact: false,
          highlight: optFlag(options, 'highlight'),
          language: detectLanguage(event.block).language || 'javascript',
          theme: opt(options, 'theme') || getConfig('theme'),
          customThemes: getConfig('customThemes') || {},
          customThemesOnly: getConfig('customThemesOnly') || false,
          stats: ai.meta?.stats || null,
          confidence: ai.meta?.analysisConfidence || null,
          searchSuggestion: ai.meta?.searchSuggestion || null,
        }));
        if (opt(options, 'whyConfidence')) {
          console.log('');
          console.log(chalk.bold('  🎯 Confidence Delta'));
          console.log(`  ${summarizeConfidenceDelta(ai.meta?.analysisConfidence || null)}`);
        }
      }
      if (event.location?.file) {
        console.log('');
        console.log(`  📍 ${event.location.file}:${event.location.line || '?'}${event.location.col ? `:${event.location.col}` : ''}`);
      }
      console.log('');
    } catch (error) {
      formatError(error.message);
      exitWithCode(1);
    }
  });

program
  .command('ci-check <inputs...>')
  .description('Runtime-aware CI check (severity threshold + recurring pattern detection)')
  .option('--severity <level>', 'critical|error|warning', 'critical')
  .option('--max-errors <n>', 'Max errors to scan', parseInt, 100)
  .option('--max-lines-per-block <n>', 'Max lines captured per detected block', parseInt, 120)
  .option('--fail-known', 'Fail when known fingerprints reappear', true)
  .option('--no-fail-known', 'Do not fail on recurring known fingerprints')
  .option('--ai-group', 'Use provider-assisted semantic root-cause grouping for recurring detection')
  .option('--ai-group-max-events <n>', 'Max failing blocks to enrich via provider', parseInt, 8)
  .option('--semantic-merge-threshold <n>', 'Semantic merge threshold (0-1)', parseFloat, 0.74)
  .option('--semantic-lexical-threshold <n>', 'Lexical fallback merge threshold (0-1)', parseFloat, 0.62)
  .option('--semantic-embedding-threshold <n>', 'Embedding similarity floor for merges (0-1)', parseFloat, 0.84)
  .option('--no-provider-embeddings', 'Disable provider embeddings (lexical-only semantic grouping)')
  .option('--provider-embeddings', 'Use provider embeddings for semantic grouping', true)
  .option('--embedding-model <id>', 'Embedding model override (defaults to active model)')
  .option('--embedding-cache-ttl-hours <n>', 'Embedding cache TTL (hours)', parseFloat, 24)
  .option('--embedding-cache-max <n>', 'Embedding cache max entries', parseInt, 400)
  .option('--baseline <ref>', 'Git ref to load known runtime fingerprints from baseline (example: main)')
  .option('--workspace <path>', 'Workspace root for runtime state', process.cwd())
  .option('--json', 'Output JSON summary')
  .option('--ci', 'Emit CI-native annotations')
  .option('--ci-provider <provider>', 'CI emitter override: auto, github, gitlab, azure, teamcity, generic', 'auto')
  .action(async (inputs, options) => {
    try {
      const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
      const workspaceRoot = path.resolve(opt(options, 'workspace') || process.cwd());
      const inputRows = [];
      for (const input of inputs) {
        if (input === '-') inputRows.push({ source: 'stdin', text: await readStdin() });
        else inputRows.push({ source: input, text: await readFile(input, 'utf8') });
      }
      const texts = inputRows.map((row) => row.text);

      const parsedBatch = extractBatchFromInputs(inputRows, {
        maxBlocks: opt(options, 'maxErrors'),
        maxLinesPerBlock: opt(options, 'maxLinesPerBlock'),
        command: 'ci-check',
        mode: 'analyze',
        source: 'cli-node',
      });
      const blocks = parsedBatch.blocks;
      const levelOrder = { warning: 0, error: 1, critical: 2 };
      const threshold = opt(options, 'severity') || 'critical';
      const thresholdRank = levelOrder[threshold] ?? 2;
      const known = getKnownFingerprintSet({ workspaceRoot });
      const baselineKnown = loadKnownFromBaselineRef(opt(options, 'baseline'));
      for (const key of baselineKnown) known.add(key);
      let events = blocks.map((block) => ({
        block,
        severity: classifySeverity(block),
        fingerprint: buildRuntimeFingerprint(block),
        location: extractLocation(block),
      }));
      if (opt(options, 'aiGroup')) {
        let enriched = await applyAiSemanticGrouping(
          events.map((event) => ({
            block: event.block,
            message: event.block.split('\n')[0] || 'Runtime error',
            severity: event.severity,
            fingerprint: event.fingerprint,
            location: event.location,
            rootCause: '',
            suggestion: '',
          })),
          options,
        );
        enriched = await enrichSemanticEvents(enriched, options, workspaceRoot);
        events = events.map((event, idx) => {
          const rootCause = enriched[idx]?.rootCause || '';
          const semanticBasis = rootCause || enriched[idx]?.message || event.block;
          const semanticKey = semanticBasis ? buildSemanticClusterKey(semanticBasis) : event.fingerprint;
          return {
            ...event,
            rootCause,
            semanticKey,
            semanticEmbedding: Array.isArray(enriched[idx]?.semanticEmbedding) ? enriched[idx].semanticEmbedding : undefined,
          };
        });
      }

      const findings = events.map((event) => {
        const key = opt(options, 'aiGroup') ? (event.semanticKey || event.fingerprint) : event.fingerprint;
        const recurring = known.has(key);
        const failBySeverity = (levelOrder[event.severity] ?? 0) >= thresholdRank;
        const failByKnown = Boolean(opt(options, 'failKnown')) && recurring;
        return {
          severity: event.severity,
          block: event.block,
          fingerprint: key,
          recurring,
          location: event.location,
          fail: failBySeverity || failByKnown,
        };
      });

      const failing = findings.filter((item) => item.fail);
      const recurring = findings.filter((item) => item.recurring);

      const summary = {
        total: findings.length,
        threshold,
        failing: failing.length,
        recurring: recurring.length,
        failKnown: Boolean(opt(options, 'failKnown')),
        baseline: opt(options, 'baseline') || '',
        batch: parsedBatch.summary,
      };
      summary.message = `failing=${summary.failing}/${summary.total}, recurring=${summary.recurring}`;
      const ciAdapter = resolveCiMode(options);
      summary.ciRuntime = ciAdapter.runtime;

      if (opt(options, 'aiGroup')) {
        const runtimeEvents = events.map((event) => ({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          ts: new Date().toISOString(),
          source: 'ci-check',
          severity: event.severity,
          message: String(event.block || '').split('\n')[0] || 'Runtime error',
          block: event.block,
          fingerprint: event.fingerprint,
          location: event.location,
          rootCause: event.rootCause || '',
          suggestion: '',
          semanticEmbedding: event.semanticEmbedding,
        }));
        ingestRuntimeEvents(runtimeEvents, {
          workspaceRoot,
          ...buildSemanticIngestOptions(options),
        });
      } else {
        ingestRuntimeText(texts.join('\n\n'), {
          source: 'ci-check',
          workspaceRoot,
          maxBlocks: opt(options, 'maxErrors'),
        });
      }

      if (jsonOut) {
        console.log(JSON.stringify({ summary, failing }, null, 2));
      } else if (ciAdapter.enabled) {
        for (const item of failing) {
          const recurringTag = item.recurring ? ' [KNOWN-PATTERN]' : '';
          const message = `${item.severity.toUpperCase()}: ${item.block.split('\n')[0].slice(0, 180)}${recurringTag}`;
          console.log(buildAnnotation({ level: 'error', message, provider: ciAdapter.provider, ...item.location }));
        }
        const notice = `ErrPilot ci-check: failing=${summary.failing}/${summary.total}, recurring=${summary.recurring}, threshold=${summary.threshold}`;
        console.log(buildAnnotation({ level: summary.failing ? 'error' : 'notice', message: notice, provider: ciAdapter.provider }));
        console.log(buildAnnotation({ level: 'notice', message: buildCiRuntimeStatusLine(ciAdapter.runtime), provider: ciAdapter.provider }));
      } else if (summary.failing > 0) {
        formatWarning(`ci-check failed: ${summary.message}.`);
      } else {
        formatSuccess(`ci-check passed: ${summary.message}.`);
      }

      if (summary.failing > 0) process.exitCode = 1;
    } catch (error) {
      formatError(error.message);
      exitWithCode(1);
    }
  });

// ─── Batch Command ──────────────────────────────────────

program
  .command('check <inputs...>')
  .description('CI guardrails: fail if critical errors remain')
  .option('--severity <level>', 'critical|error|warning', 'critical')
  .option('--max-errors <n>', 'Max errors to scan', parseInt, 50)
  .option('--max-lines-per-block <n>', 'Max lines captured per detected block', parseInt, 120)
  .option('--json', 'Output JSON summary')
  .option('--ci', 'Emit CI-native annotations')
  .option('--ci-provider <provider>', 'CI emitter override: auto, github, gitlab, azure, teamcity, generic', 'auto')
  .action(async (inputs, options) => {
    try {
      const inputRows = [];
      for (const input of inputs) {
        if (input === '-') {
          inputRows.push({ source: 'stdin', text: await readStdin() });
        } else {
          inputRows.push({ source: input, text: await readFile(input, 'utf8') });
        }
      }

      const parsedBatch = extractBatchFromInputs(inputRows, {
        maxBlocks: opt(options, 'maxErrors'),
        maxLinesPerBlock: opt(options, 'maxLinesPerBlock'),
        command: 'check',
        mode: 'analyze',
        source: 'cli-node',
      });
      const blocks = parsedBatch.blocks;
      const levelOrder = { warning: 0, error: 1, critical: 2 };
      const threshold = opt(options, 'severity') || 'critical';
      const thresholdRank = levelOrder[threshold] ?? 2;
      const findings = blocks.map((block) => {
        const severity = classifySeverity(block);
        return {
          severity,
          block,
          location: extractLocation(block),
        };
      });
      const failing = findings.filter(f => (levelOrder[f.severity] ?? 0) >= thresholdRank);

      const summary = {
        total: findings.length,
        bySeverity: findings.reduce((acc, item) => {
          acc[item.severity] = (acc[item.severity] || 0) + 1;
          return acc;
        }, {}),
        threshold,
        failing: failing.length,
        batch: parsedBatch.summary,
      };
      summary.message = `${summary.failing}/${summary.total} at or above ${threshold}`;
      const ciAdapter = resolveCiMode(options);
      summary.ciRuntime = ciAdapter.runtime;

      if (optFlag(options, 'json')) {
        console.log(JSON.stringify({ summary, failing }, null, 2));
      } else if (ciAdapter.enabled) {
        failing.forEach((item) => {
          const message = `${item.severity.toUpperCase()}: ${item.block.split('\n')[0].trim().slice(0, 200)}`;
          console.log(buildAnnotation({ level: 'error', message, provider: ciAdapter.provider, ...item.location }));
        });
        const notice = `ErrPilot check: ${summary.failing}/${summary.total} at or above ${threshold}.`;
        console.log(buildAnnotation({ level: summary.failing ? 'error' : 'notice', message: notice, provider: ciAdapter.provider }));
        console.log(buildAnnotation({ level: 'notice', message: buildCiRuntimeStatusLine(ciAdapter.runtime), provider: ciAdapter.provider }));
      } else {
        if (summary.total === 0) {
          formatSuccess('No error blocks detected.');
        } else if (summary.failing === 0) {
          formatSuccess(`No ${threshold}+ errors detected (${summary.total} scanned). Threshold: ${threshold}.`);
        } else {
          formatWarning(`${summary.failing} ${threshold}+ errors detected (${summary.total} scanned). Threshold: ${threshold}.`);
        }
      }

      if (failing.length > 0) process.exitCode = 1;
    } catch (error) {
      formatError(error.message);
      exitWithCode(1);
    }
  });

program
  .command('batch <inputs...>')
  .description('Analyze many errors from log files and summarize')
  .option('-p, --provider <provider>', PROVIDER_OPTION_DESC)
  .option('-m, --model <model>', 'LLM model name')
  .option('--prompt <name>', 'Force a prompt template name')
  .option('--prompt-top-k <n>', 'Number of runtime prompt templates to include', parseInt)
  .option('--prompt-max-chars <n>', 'Maximum runtime prompt context characters', parseInt)
  .option('--prompt-env <env>', 'Prompt environment: auto, dev, or prod')
  .option('--prompt-custom-paths <path...>', 'Additional prompt template directories/files')
  .option('--api-key <key>', 'Override API key for the selected provider')
  .option('--base-url <url>', 'Override API base URL for the selected provider')
  .option('--provider-fallbacks <provider...>', 'Ordered fallback providers to try if primary fails')
  .option('--provider-auto-fallback', 'Auto-append standard fallback providers')
  .option('--no-provider-auto-fallback', 'Disable automatic provider fallback chain')
  .option('--json', 'Output structured JSON')
  .option('--raw', 'Output raw LLM responses only')
  .option('--summary-only', 'Only output summary')
  .option('--max-errors <n>', 'Max errors to analyze', parseInt, 20)
  .option('--max-lines-per-block <n>', 'Max lines captured per detected block', parseInt, 120)
  .option('--no-cache', 'Disable response cache')
  .option('--cache-ttl <hours>', 'Cache TTL in hours', parseFloat)
  .option('--no-redact', 'Disable secret redaction')
  .option('--redact-emails', 'Redact emails as well')
  .option('--no-color', 'Disable color output')
  .option('--compact', 'Compact output (minimal lines)')
  .option('--no-highlight', 'Disable syntax highlighting')
  .option('--theme <name>', 'Color theme (neon, mono, ocean)')
  .option('--ci', 'Emit CI-native annotations and set exit code')
  .option('--ci-provider <provider>', 'CI emitter override: auto, github, gitlab, azure, teamcity, generic', 'auto')
  .action(async (inputs, options) => {
    try {
      if (options.color === false) {
        chalk.level = 0;
      }
      const customThemes = getConfig('customThemes') || {};
      const customThemesOnly = getConfig('customThemesOnly') || false;
      if (!opt(options, 'theme')) {
        options.theme = getConfig('theme');
      }
      if (options.compact === undefined && isCiRuntime()) {
        options.compact = true;
      }
      if (options.highlight === undefined && isCiRuntime()) {
        options.highlight = false;
      }

      const inputRows = [];
      for (const input of inputs) {
        if (input === '-') {
          inputRows.push({ source: 'stdin', text: await readStdin() });
        } else {
          inputRows.push({ source: input, text: await readFile(input, 'utf8') });
        }
      }

      const parsedBatch = extractBatchFromInputs(inputRows, {
        maxBlocks: opt(options, 'maxErrors'),
        maxLinesPerBlock: opt(options, 'maxLinesPerBlock'),
        command: 'batch',
        mode: 'analyze',
        source: 'cli-node',
      });
      const blocks = parsedBatch.blocks;
      if (blocks.length === 0) {
        formatWarning('No error blocks detected.');
        return;
      }

      const results = [];
      const limit = Math.min(blocks.length, opt(options, 'maxErrors'));
      const securityNote = opt(options, 'security')
        ? 'Security mode: Focus on defensive security hardening and safe fixes.'
        : '';
      for (let i = 0; i < limit; i++) {
        const block = blocks[i];
        const analysis = await analyzeErrorDetailed(block, { ...options, noSpinner: true, extraContext: securityNote });
        const sections = parseStructuredResponse(analysis.raw);
        const location = extractLocation(block);
        results.push({
          meta: analysis.meta,
          sections,
          location,
          error: block,
          raw: analysis.raw,
        });
      }

      const ciAdapter = resolveCiMode(options);
      const ciMode = ciAdapter.enabled;
      const summary = summarizeAnalyses(results, {
        command: 'batch',
        mode: 'analyze',
        provider: opt(options, 'provider') || '',
        model: opt(options, 'model') || '',
        ci: ciMode,
        source: 'cli-node',
      });
      summary.ciRuntime = ciAdapter.runtime;
      summary.batch = parsedBatch.summary;

      if (opt(options, 'raw')) {
        for (const item of results) console.log(item.raw);
      } else if (optFlag(options, 'json')) {
        console.log(JSON.stringify({ summary, results }, null, 2));
      } else if (ciMode) {
        for (const item of results) {
          const title = item.sections.error_detected || 'Error detected';
          const detail = (item.sections.what_happened || '').split('\n')[0].trim();
          const message = detail ? `${title} — ${detail}` : title;
          console.log(buildAnnotation({ level: 'error', message, provider: ciAdapter.provider, ...item.location }));
        }
        const top = summary.topErrorTypes.map(t => `${t.key} (${t.count})`).join(', ');
        const notice = top ? `ErrPilot analyzed ${summary.total} errors. Top: ${top}` : `ErrPilot analyzed ${summary.total} errors.`;
        console.log(buildAnnotation({ level: 'notice', message: notice, provider: ciAdapter.provider }));
        console.log(buildAnnotation({ level: 'notice', message: buildCiRuntimeStatusLine(ciAdapter.runtime), provider: ciAdapter.provider }));
      } else {
        console.log('');
        console.log(chalk.bold.white(`  🧾 Batch Summary (${summary.total} errors)`));
        console.log(`  Parsed ${parsedBatch.summary.totalBlocks} block(s) from ${parsedBatch.summary.totalInputs} input(s) • avg lines/block ${Number(parsedBatch.summary.avgLinesPerBlock || 0).toFixed(2)}`);
        if (summary.topErrorTypes.length) {
          console.log(`  Top errors: ${summary.topErrorTypes.map(t => `${t.key} (${t.count})`).join(', ')}`);
        }
        if (summary.topLanguages.length) {
          console.log(`  Top languages: ${summary.topLanguages.map(t => `${t.key} (${t.count})`).join(', ')}`);
        }
        if (summary.topFiles.length) {
          console.log(`  Top files: ${summary.topFiles.map(t => `${t.key} (${t.count})`).join(', ')}`);
        }
        console.log('');

        if (!opt(options, 'summaryOnly')) {
          results.forEach((item, idx) => {
            console.log(chalk.dim(`  ── Error ${idx + 1}/${summary.total} ──`));
            console.log(formatResponse(item.raw, { compact: optFlag(options, 'compact'), highlight: optFlag(options, 'highlight'), language: item.meta.language, theme: opt(options, 'theme'), customThemes, customThemesOnly, stats: item.meta.stats, confidence: item.meta.analysisConfidence, searchSuggestion: item.meta.searchSuggestion }));
          });
        }
      }

      if (ciMode && (optFlag(options, 'json') || opt(options, 'raw'))) {
        for (const item of results) {
          const title = item.sections.error_detected || 'Error detected';
          const detail = (item.sections.what_happened || '').split('\n')[0].trim();
          const message = detail ? `${title} — ${detail}` : title;
          console.error(buildAnnotation({ level: 'error', message, provider: ciAdapter.provider, ...item.location }));
        }
        const top = summary.topErrorTypes.map(t => `${t.key} (${t.count})`).join(', ');
        const notice = top ? `ErrPilot analyzed ${summary.total} errors. Top: ${top}` : `ErrPilot analyzed ${summary.total} errors.`;
        console.error(buildAnnotation({ level: 'notice', message: notice, provider: ciAdapter.provider }));
        console.error(buildAnnotation({ level: 'notice', message: buildCiRuntimeStatusLine(ciAdapter.runtime), provider: ciAdapter.provider }));
      }

      if (ciMode) process.exitCode = 1;
    } catch (error) {
      formatError(error.message);
      exitWithCode(1);
    }
  });

program
  .command('batch-stats')
  .alias('batch-observability')
  .description('Inspect and manage batch extraction observability history')
  .option('--section <section>', 'Section: all, summary, commands, modes, sources, recent, top', 'all')
  .option('--top <n>', 'Top rows for list sections', parseInt, 5)
  .option('--recent <n>', 'Recent events to include', parseInt, 20)
  .option('--command <name>', 'Filter by command (exact)')
  .option('--mode <mode>', 'Filter by mode (exact)')
  .option('--source <name>', 'Filter by source (exact)')
  .option('--json', 'Output as JSON')
  .option('--clear', 'Clear batch extraction history before snapshot')
  .action((options) => {
    const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
    const section = String(opt(options, 'section') || 'all').trim().toLowerCase();
    const topN = Math.max(1, Number(opt(options, 'top')) || 5);
    const recentN = Math.max(1, Number(opt(options, 'recent')) || 20);
    if (opt(options, 'clear')) {
      clearBatchHistory();
    }
    const payload = getBatchObservability({
      top: topN,
      recent: recentN,
      command: opt(options, 'command') || '',
      mode: opt(options, 'mode') || '',
      source: opt(options, 'source') || '',
    });
    if (jsonOut) {
      if (section === 'summary') console.log(JSON.stringify({ generatedAt: payload.generatedAt, summary: payload.summary, filters: payload.filters }, null, 2));
      else if (section === 'commands') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byCommand: payload.byCommand, topCommands: payload.topCommands, filters: payload.filters }, null, 2));
      else if (section === 'modes') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byMode: payload.byMode, filters: payload.filters }, null, 2));
      else if (section === 'sources') console.log(JSON.stringify({ generatedAt: payload.generatedAt, bySource: payload.bySource, topSources: payload.topSources, filters: payload.filters }, null, 2));
      else if (section === 'recent') console.log(JSON.stringify({ generatedAt: payload.generatedAt, recent: payload.recent, filters: payload.filters }, null, 2));
      else if (section === 'top') console.log(JSON.stringify({ generatedAt: payload.generatedAt, topCommands: payload.topCommands, topSources: payload.topSources, filters: payload.filters }, null, 2));
      else console.log(JSON.stringify(payload, null, 2));
      return;
    }

    const summary = payload.summary || {};
    console.log('');
    console.log(chalk.bold.white('  📦 Batch Observability'));
    console.log(chalk.dim(`  Generated: ${payload.generatedAt || 'n/a'}`));
    if (opt(options, 'clear')) {
      console.log(chalk.dim('  State: batch extraction history cleared before snapshot'));
    }
    console.log(chalk.dim('  ─'.repeat(40)));
    if (section === 'all' || section === 'summary') {
      console.log(`  Runs: ${summary.totalRuns || 0} • inputs ${summary.totalInputs || 0} • blocks ${summary.totalBlocks || 0}`);
      console.log(`  Avg blocks/run: ${summary.avgBlocksPerRun || 0} • avg lines/block: ${summary.avgLinesPerBlock || 0}`);
      console.log(`  Truncation rate: ${Math.round((Number(summary.truncationRate) || 0) * 100)}% • fallback inputs: ${summary.fallbackInputs || 0}`);
      console.log(`  Commands: ${summary.commands || 0} • Modes: ${summary.modes || 0} • Sources: ${summary.sources || 0}`);
      if (summary.lastSeen) console.log(`  Last seen: ${summary.lastSeen}`);
    }
    if (section === 'all' || section === 'top') {
      console.log(chalk.bold('\n  Top Commands'));
      if (!(payload.topCommands || []).length) console.log('  - none');
      (payload.topCommands || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • runs ${item.totalRuns} • blocks ${item.totalBlocks} • avg lines/block ${item.avgLinesPerBlock}`);
      });
      console.log(chalk.bold('\n  Top Sources'));
      if (!(payload.topSources || []).length) console.log('  - none');
      (payload.topSources || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • runs ${item.totalRuns} • blocks ${item.totalBlocks} • truncation ${Math.round((Number(item.truncationRate) || 0) * 100)}%`);
      });
    }
    if (section === 'all' || section === 'commands') {
      console.log(chalk.bold('\n  Command Breakdown'));
      const rows = Object.entries(payload.byCommand || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: runs ${item.totalRuns || 0} • blocks ${item.totalBlocks || 0} • avg lines/block ${item.avgLinesPerBlock || 0}`);
      });
    }
    if (section === 'all' || section === 'modes') {
      console.log(chalk.bold('\n  Mode Breakdown'));
      const rows = Object.entries(payload.byMode || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: runs ${item.totalRuns || 0} • blocks ${item.totalBlocks || 0} • truncation ${Math.round((Number(item.truncationRate) || 0) * 100)}%`);
      });
    }
    if (section === 'all' || section === 'sources') {
      console.log(chalk.bold('\n  Source Breakdown'));
      const rows = Object.entries(payload.bySource || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: runs ${item.totalRuns || 0} • blocks ${item.totalBlocks || 0} • truncation ${Math.round((Number(item.truncationRate) || 0) * 100)}%`);
      });
    }
    if (section === 'all' || section === 'recent') {
      console.log(chalk.bold('\n  Recent Runs'));
      if (!(payload.recent || []).length) console.log('  - none');
      (payload.recent || []).slice(0, recentN).forEach((event, idx) => {
        const ts = String(event.ts || '').replace('T', ' ').replace('Z', ' UTC');
        console.log(`  ${idx + 1}. ${event.command || 'batch'}/${event.mode || 'analyze'} ${event.source || 'cli-node'} • blocks ${event.totalBlocks || 0} • lines/block ${Number(event.avgLinesPerBlock || 0).toFixed(2)} @ ${ts}`);
      });
    }
    console.log('');
  });

program
  .command('summary')
  .description('Inspect and manage batch summary observability history')
  .option('--section <section>', 'Section: all, summary, commands, modes, providers, models, recent, top', 'all')
  .option('--top <n>', 'Top rows for list sections', parseInt, 5)
  .option('--recent <n>', 'Recent events to include', parseInt, 20)
  .option('--command <name>', 'Filter by command (exact)')
  .option('--mode <mode>', 'Filter by mode (analyze|fix)')
  .option('--provider <name>', 'Filter by provider (exact)')
  .option('--model <name>', 'Filter by model (exact)')
  .option('--json', 'Output as JSON')
  .option('--clear', 'Clear summary history before snapshot')
  .action((options) => {
    const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
    const section = String(opt(options, 'section') || 'all').trim().toLowerCase();
    const topN = Math.max(1, Number(opt(options, 'top')) || 5);
    const recentN = Math.max(1, Number(opt(options, 'recent')) || 20);
    if (opt(options, 'clear')) {
      clearSummaryHistory();
    }
    const payload = getSummaryObservability({
      top: topN,
      recent: recentN,
      command: opt(options, 'command') || '',
      mode: opt(options, 'mode') || '',
      provider: opt(options, 'provider') || '',
      model: opt(options, 'model') || '',
    });
    if (jsonOut) {
      if (section === 'summary') console.log(JSON.stringify({ generatedAt: payload.generatedAt, summary: payload.summary, filters: payload.filters }, null, 2));
      else if (section === 'commands') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byCommand: payload.byCommand, topCommands: payload.topCommands, filters: payload.filters }, null, 2));
      else if (section === 'modes') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byMode: payload.byMode, filters: payload.filters }, null, 2));
      else if (section === 'providers') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byProvider: payload.byProvider, topProviders: payload.topProviders, filters: payload.filters }, null, 2));
      else if (section === 'models') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byModel: payload.byModel, filters: payload.filters }, null, 2));
      else if (section === 'recent') console.log(JSON.stringify({ generatedAt: payload.generatedAt, recent: payload.recent, filters: payload.filters }, null, 2));
      else if (section === 'top') console.log(JSON.stringify({ generatedAt: payload.generatedAt, topCommands: payload.topCommands, topProviders: payload.topProviders, filters: payload.filters }, null, 2));
      else console.log(JSON.stringify(payload, null, 2));
      return;
    }
    const summary = payload.summary || {};
    console.log('');
    console.log(chalk.bold.white('  🧾 Summary Observability'));
    console.log(chalk.dim(`  Generated: ${payload.generatedAt || 'n/a'}`));
    if (opt(options, 'clear')) {
      console.log(chalk.dim('  State: summary history cleared before snapshot'));
    }
    console.log(chalk.dim('  ─'.repeat(40)));
    if (section === 'all' || section === 'summary') {
      console.log(`  Runs: ${summary.totalRuns || 0} • items: ${summary.totalItems || 0} • avg/run ${summary.avgItemsPerRun || 0}`);
      console.log(`  Avg confidence: ${(Number(summary.avgConfidenceScore) || 0).toFixed(2)} • CI runs: ${summary.ciRuns || 0} (${Math.round((Number(summary.ciRate) || 0) * 100)}%)`);
      console.log(`  Commands: ${summary.commands || 0} • Modes: ${summary.modes || 0} • Providers: ${summary.providers || 0} • Models: ${summary.models || 0}`);
      if (summary.lastSeen) console.log(`  Last seen: ${summary.lastSeen}`);
    }
    if (section === 'all' || section === 'top') {
      console.log(chalk.bold('\n  Top Commands'));
      if (!(payload.topCommands || []).length) console.log('  - none');
      (payload.topCommands || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • runs ${item.totalRuns} • items ${item.totalItems} • avg/run ${item.avgItemsPerRun}`);
      });
      console.log(chalk.bold('\n  Top Providers'));
      if (!(payload.topProviders || []).length) console.log('  - none');
      (payload.topProviders || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • runs ${item.totalRuns} • avg confidence ${Number(item.avgConfidenceScore || 0).toFixed(2)}`);
      });
    }
    if (section === 'all' || section === 'commands') {
      console.log(chalk.bold('\n  Command Breakdown'));
      const rows = Object.entries(payload.byCommand || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: runs ${item.totalRuns || 0} • items ${item.totalItems || 0} • avg/run ${item.avgItemsPerRun || 0}`);
      });
    }
    if (section === 'all' || section === 'modes') {
      console.log(chalk.bold('\n  Mode Breakdown'));
      const rows = Object.entries(payload.byMode || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: runs ${item.totalRuns || 0} • items ${item.totalItems || 0} • avg confidence ${Number(item.avgConfidenceScore || 0).toFixed(2)}`);
      });
    }
    if (section === 'all' || section === 'providers') {
      console.log(chalk.bold('\n  Provider Breakdown'));
      const rows = Object.entries(payload.byProvider || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: runs ${item.totalRuns || 0} • items ${item.totalItems || 0} • avg confidence ${Number(item.avgConfidenceScore || 0).toFixed(2)}`);
      });
    }
    if (section === 'all' || section === 'models') {
      console.log(chalk.bold('\n  Model Breakdown'));
      const rows = Object.entries(payload.byModel || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: runs ${item.totalRuns || 0} • items ${item.totalItems || 0} • avg confidence ${Number(item.avgConfidenceScore || 0).toFixed(2)}`);
      });
    }
    if (section === 'all' || section === 'recent') {
      console.log(chalk.bold('\n  Recent Runs'));
      if (!(payload.recent || []).length) {
        console.log('  - none');
      } else {
        (payload.recent || []).slice(0, recentN).forEach((event, idx) => {
          const ts = String(event.ts || '').replace('T', ' ').replace('Z', ' UTC');
          console.log(`  ${idx + 1}. ${event.command}/${event.mode} ${event.provider}:${event.model} • total ${event.total} • confidence ${Number(event.avgConfidenceScore || 0).toFixed(2)} @ ${ts}`);
        });
      }
    }
    console.log('');
  });

program
  .command('metrics')
  .description('Show local provider/cache observability metrics')
  .option('--section <section>', 'Section: all, summary, providers, commands, top', 'all')
  .option('--top <n>', 'Top rows for list sections', parseInt, 5)
  .option('--provider <name>', 'Filter provider rows by name')
  .option('--command <name>', 'Filter command rows by name')
  .option('--json', 'Output as JSON')
  .option('--clear', 'Clear recorded metrics after printing')
  .action((options) => {
    const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
    const raw = getObservabilityMetrics();
    let section = String(opt(options, 'section') || 'all').trim().toLowerCase();
    if (!['all', 'summary', 'providers', 'commands', 'top'].includes(section)) {
      section = 'all';
    }
    const topN = Math.max(1, Number(opt(options, 'top')) || 5);
    const providerFilter = String(opt(options, 'provider') || '').trim().toLowerCase();
    const commandFilter = String(opt(options, 'command') || '').trim().toLowerCase();

    const providerEntries = Object.entries(raw.providers || {})
      .filter(([name]) => !providerFilter || name.toLowerCase().includes(providerFilter));
    const commandEntries = Object.entries(raw.commands || {})
      .filter(([name]) => !commandFilter || name.toLowerCase().includes(commandFilter));
    const providerRows = providerEntries.map(([name, entry]) => ({ name, ...(entry || {}) }));
    const commandRows = commandEntries.map(([name, entry]) => ({ name, ...(entry || {}) }));

    const providerCalls = providerRows.reduce((acc, item) => acc + (Number(item.total) || 0), 0);
    const providerSuccess = providerRows.reduce((acc, item) => acc + (Number(item.success) || 0), 0);
    const commandRuns = commandRows.reduce((acc, item) => acc + (Number(item.total) || 0), 0);
    const commandCached = commandRows.reduce((acc, item) => acc + (Number(item.cached) || 0), 0);
    const sortedProviders = providerRows
      .slice()
      .sort((a, b) => (Number(b.total) || 0) - (Number(a.total) || 0));
    const sortedCommands = commandRows
      .slice()
      .sort((a, b) => (Number(b.total) || 0) - (Number(a.total) || 0));
    const busiestProvider = sortedProviders[0] || null;
    const busiestCommand = sortedCommands[0] || null;
    const filteredSummary = {
      providers: providerRows.length,
      commands: commandRows.length,
      totalProviderCalls: providerCalls,
      totalCommandRuns: commandRuns,
      overallProviderSuccessRate: providerCalls ? Math.round((providerSuccess / providerCalls) * 100) : 0,
      overallCacheHitRate: commandRuns ? Math.round((commandCached / commandRuns) * 100) : 0,
      avgProviderLatencyMs: providerCalls
        ? Math.round(providerRows.reduce((acc, item) => acc + ((Number(item.avgLatencyMs) || 0) * (Number(item.total) || 0)), 0) / providerCalls)
        : 0,
      avgCommandDurationMs: commandRuns
        ? Math.round(commandRows.reduce((acc, item) => acc + ((Number(item.avgDurationMs) || 0) * (Number(item.total) || 0)), 0) / commandRuns)
        : 0,
      busiestProvider: busiestProvider ? { name: busiestProvider.name, total: busiestProvider.total } : null,
      busiestCommand: busiestCommand ? { name: busiestCommand.name, total: busiestCommand.total } : null,
    };
    const topProviders = sortedProviders
      .slice(0, topN)
      .map((item) => ({ name: item.name, total: item.total, successRate: item.successRate, latencyP95Ms: item.latencyP95Ms }));
    const topCommands = sortedCommands
      .slice(0, topN)
      .map((item) => ({ name: item.name, total: item.total, cacheHitRate: item.cacheHitRate, durationP95Ms: item.durationP95Ms }));

    const filtered = {
      generatedAt: raw.generatedAt,
      summary: filteredSummary,
      topProviders,
      topCommands,
      providers: Object.fromEntries(providerEntries),
      commands: Object.fromEntries(commandEntries),
    };

    if (jsonOut) {
      if (section === 'summary') console.log(JSON.stringify({ generatedAt: filtered.generatedAt, summary: filtered.summary }, null, 2));
      else if (section === 'providers') console.log(JSON.stringify({ generatedAt: filtered.generatedAt, providers: filtered.providers, topProviders: filtered.topProviders }, null, 2));
      else if (section === 'commands') console.log(JSON.stringify({ generatedAt: filtered.generatedAt, commands: filtered.commands, topCommands: filtered.topCommands }, null, 2));
      else if (section === 'top') console.log(JSON.stringify({ generatedAt: filtered.generatedAt, topProviders: filtered.topProviders, topCommands: filtered.topCommands }, null, 2));
      else console.log(JSON.stringify(filtered, null, 2));
    } else {
      console.log('');
      console.log(chalk.bold.white('  📈 ErrPilot Metrics'));
      console.log(chalk.dim(`  Generated: ${filtered.generatedAt || 'n/a'}`));
      console.log(chalk.dim('  ─'.repeat(36)));
      if (section === 'all' || section === 'summary') {
        console.log(`  Providers: ${filtered.summary.providers} • calls: ${filtered.summary.totalProviderCalls} • success: ${filtered.summary.overallProviderSuccessRate}% • avg latency: ${filtered.summary.avgProviderLatencyMs}ms`);
        console.log(`  Commands: ${filtered.summary.commands} • runs: ${filtered.summary.totalCommandRuns} • cache hit: ${filtered.summary.overallCacheHitRate}% • avg duration: ${filtered.summary.avgCommandDurationMs}ms`);
        if (filtered.summary.busiestProvider) {
          console.log(`  Busiest provider: ${filtered.summary.busiestProvider.name} (${filtered.summary.busiestProvider.total})`);
        }
        if (filtered.summary.busiestCommand) {
          console.log(`  Busiest command: ${filtered.summary.busiestCommand.name} (${filtered.summary.busiestCommand.total})`);
        }
      }
      if (section === 'all' || section === 'top') {
        console.log(chalk.bold('\n  Top Providers'));
        if (!filtered.topProviders.length) console.log('  - none');
        filtered.topProviders.forEach((item, idx) => {
          console.log(`  ${idx + 1}. ${item.name} • total ${item.total} • success ${item.successRate}% • p95 ${Math.round(item.latencyP95Ms || 0)}ms`);
        });
        console.log(chalk.bold('\n  Top Commands'));
        if (!filtered.topCommands.length) console.log('  - none');
        filtered.topCommands.forEach((item, idx) => {
          console.log(`  ${idx + 1}. ${item.name} • total ${item.total} • cache ${item.cacheHitRate}% • p95 ${Math.round(item.durationP95Ms || 0)}ms`);
        });
      }
      if (section === 'all' || section === 'providers') {
        console.log(chalk.bold('\n  Provider Breakdown'));
        if (!providerRows.length) console.log('  - no providers matched');
        providerRows.forEach((item) => {
          console.log(`  ${item.name}: ${item.successRate || 0}% ok • total ${item.total || 0} • avg ${Math.round(item.avgLatencyMs || 0)}ms • p95 ${Math.round(item.latencyP95Ms || 0)}ms • models ${item.modelCount || 0}`);
        });
      }
      if (section === 'all' || section === 'commands') {
        console.log(chalk.bold('\n  Command Breakdown'));
        if (!commandRows.length) console.log('  - no commands matched');
        commandRows.forEach((item) => {
          console.log(`  ${item.name}: total ${item.total || 0} • cache ${item.cacheHitRate || 0}% • avg ${Math.round(item.avgDurationMs || 0)}ms • p95 ${Math.round(item.durationP95Ms || 0)}ms`);
        });
      }
      console.log('');
    }
    if (opt(options, 'clear')) {
      clearMetrics();
      formatSuccess('Metrics cleared.');
    }
  });

program
  .command('telemetry')
  .description('Inspect and manage telemetry delivery observability history')
  .option('--section <section>', 'Section: all, summary, events, status, environments, recent, top', 'all')
  .option('--top <n>', 'Top rows for list sections', parseInt, 5)
  .option('--recent <n>', 'Recent events to include', parseInt, 20)
  .option('--event <name>', 'Filter by telemetry event name (exact)')
  .option('--status <status>', 'Filter by telemetry status (exact)')
  .option('--environment <env>', 'Filter by environment (dev|prod)')
  .option('--json', 'Output as JSON')
  .option('--clear', 'Clear telemetry history before snapshot')
  .action((options) => {
    const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
    const section = String(opt(options, 'section') || 'all').trim().toLowerCase();
    const topN = Math.max(1, Number(opt(options, 'top')) || 5);
    const recentN = Math.max(1, Number(opt(options, 'recent')) || 20);
    if (opt(options, 'clear')) {
      clearTelemetryHistory();
    }
    const payload = getTelemetryObservability({
      top: topN,
      recent: recentN,
      event: opt(options, 'event') || '',
      status: opt(options, 'status') || '',
      environment: opt(options, 'environment') || '',
    });

    if (jsonOut) {
      if (section === 'summary') {
        console.log(JSON.stringify({ generatedAt: payload.generatedAt, summary: payload.summary, filters: payload.filters }, null, 2));
      } else if (section === 'events') {
        console.log(JSON.stringify({ generatedAt: payload.generatedAt, byEvent: payload.byEvent, topEvents: payload.topEvents, filters: payload.filters }, null, 2));
      } else if (section === 'status') {
        console.log(JSON.stringify({ generatedAt: payload.generatedAt, byStatus: payload.byStatus, filters: payload.filters }, null, 2));
      } else if (section === 'environments') {
        console.log(JSON.stringify({ generatedAt: payload.generatedAt, byEnvironment: payload.byEnvironment, filters: payload.filters }, null, 2));
      } else if (section === 'recent') {
        console.log(JSON.stringify({ generatedAt: payload.generatedAt, recent: payload.recent, filters: payload.filters }, null, 2));
      } else if (section === 'top') {
        console.log(JSON.stringify({ generatedAt: payload.generatedAt, topEvents: payload.topEvents, filters: payload.filters }, null, 2));
      } else {
        console.log(JSON.stringify(payload, null, 2));
      }
      return;
    }

    const summary = payload.summary || {};
    console.log('');
    console.log(chalk.bold.white('  📡 Telemetry Observability'));
    console.log(chalk.dim(`  Generated: ${payload.generatedAt || 'n/a'}`));
    if (opt(options, 'clear')) {
      console.log(chalk.dim('  State: telemetry history cleared before snapshot'));
    }
    console.log(chalk.dim('  ─'.repeat(40)));

    if (section === 'all' || section === 'summary') {
      console.log(`  Events: ${summary.total || 0} • sent: ${summary.sent || 0} • failed: ${summary.failed || 0} • skipped: ${summary.skipped || 0} • dropped: ${summary.dropped || 0}`);
      console.log(`  Delivery: ${Math.round((Number(summary.deliveryRate) || 0) * 100)}% • success: ${Math.round((Number(summary.successRate) || 0) * 100)}% • avg duration: ${Math.round(Number(summary.avgDurationMs) || 0)}ms`);
      console.log(`  Events tracked: ${summary.events || 0} • Statuses: ${summary.statuses || 0} • Environments: ${summary.environments || 0}`);
      if (summary.lastSeen) console.log(`  Last seen: ${summary.lastSeen}`);
    }

    if (section === 'all' || section === 'top') {
      console.log(chalk.bold('\n  Top Events'));
      if (!(payload.topEvents || []).length) console.log('  - none');
      (payload.topEvents || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • total ${item.total} • sent ${item.sent} • failed ${item.failed} • dropped ${item.dropped}`);
      });
    }

    if (section === 'all' || section === 'events') {
      console.log(chalk.bold('\n  Event Breakdown'));
      const rows = Object.entries(payload.byEvent || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • sent ${item.sent || 0} • failed ${item.failed || 0} • skipped ${item.skipped || 0} • dropped ${item.dropped || 0}`);
      });
    }

    if (section === 'all' || section === 'status') {
      console.log(chalk.bold('\n  Status Breakdown'));
      const rows = Object.entries(payload.byStatus || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • sent ${item.sent || 0} • failed ${item.failed || 0} • skipped ${item.skipped || 0} • dropped ${item.dropped || 0}`);
      });
    }

    if (section === 'all' || section === 'environments') {
      console.log(chalk.bold('\n  Environment Breakdown'));
      const rows = Object.entries(payload.byEnvironment || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: total ${item.total || 0} • sent ${item.sent || 0} • failed ${item.failed || 0} • skipped ${item.skipped || 0} • dropped ${item.dropped || 0}`);
      });
    }

    if (section === 'all' || section === 'recent') {
      console.log(chalk.bold('\n  Recent Events'));
      if (!(payload.recent || []).length) {
        console.log('  - none');
      } else {
        (payload.recent || []).slice(0, recentN).forEach((event, idx) => {
          const ts = String(event.ts || '').replace('T', ' ').replace('Z', ' UTC');
          const duration = Number.isFinite(event.durationMs) ? ` ${Math.round(Number(event.durationMs))}ms` : '';
          const endpoint = event.endpoint ? ` @ ${event.endpoint}` : '';
          console.log(`  ${idx + 1}. ${event.event} [${event.status}] ${event.environment}${duration}${endpoint} @ ${ts}`);
        });
      }
    }
    console.log('');
  });

program
  .command('confidence')
  .description('Inspect and manage confidence calibration history')
  .option('--section <section>', 'Section: all, summary, providers, models, languages, commands, recent, top', 'all')
  .option('--top <n>', 'Top rows for list sections', parseInt, 5)
  .option('--recent <n>', 'Recent events to include', parseInt, 20)
  .option('--provider <name>', 'Filter by provider name (exact)')
  .option('--model <name>', 'Filter by model name (exact)')
  .option('--language <name>', 'Filter by language (exact)')
  .option('--command <name>', 'Filter by command (exact)')
  .option('--json', 'Output as JSON')
  .option('--clear', 'Clear confidence history before snapshot')
  .action((options) => {
    const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
    const section = String(opt(options, 'section') || 'all').trim().toLowerCase();
    const topN = Math.max(1, Number(opt(options, 'top')) || 5);
    const recentN = Math.max(1, Number(opt(options, 'recent')) || 20);
    if (opt(options, 'clear')) {
      clearConfidenceHistory();
    }
    const payload = getConfidenceObservability({
      top: topN,
      recent: recentN,
      provider: opt(options, 'provider') || '',
      model: opt(options, 'model') || '',
      language: opt(options, 'language') || '',
      command: opt(options, 'command') || '',
    });

    if (jsonOut) {
      if (section === 'summary') console.log(JSON.stringify({ generatedAt: payload.generatedAt, summary: payload.summary, filters: payload.filters }, null, 2));
      else if (section === 'providers') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byProvider: payload.byProvider, topProviders: payload.topProviders, filters: payload.filters }, null, 2));
      else if (section === 'models') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byModel: payload.byModel, topModels: payload.topModels, filters: payload.filters }, null, 2));
      else if (section === 'languages') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byLanguage: payload.byLanguage, filters: payload.filters }, null, 2));
      else if (section === 'commands') console.log(JSON.stringify({ generatedAt: payload.generatedAt, byCommand: payload.byCommand, topCommands: payload.topCommands, filters: payload.filters }, null, 2));
      else if (section === 'recent') console.log(JSON.stringify({ generatedAt: payload.generatedAt, recent: payload.recent, filters: payload.filters }, null, 2));
      else if (section === 'top') console.log(JSON.stringify({ generatedAt: payload.generatedAt, topProviders: payload.topProviders, topModels: payload.topModels, topCommands: payload.topCommands, filters: payload.filters }, null, 2));
      else console.log(JSON.stringify(payload, null, 2));
      return;
    }

    console.log('');
    console.log(chalk.bold.white('  🎯 Confidence Calibration'));
    console.log(chalk.dim(`  Generated: ${payload.generatedAt || 'n/a'}`));
    if (opt(options, 'clear')) {
      console.log(chalk.dim('  State: confidence history cleared before snapshot'));
    }
    console.log(chalk.dim('  ─'.repeat(42)));
    if (section === 'all' || section === 'summary') {
      console.log(`  Runs: ${payload.summary.total || 0} • success: ${Math.round((Number(payload.summary.successRate) || 0) * 100)}%`);
      console.log(`  Providers: ${payload.summary.providers || 0} • Models: ${payload.summary.models || 0} • Languages: ${payload.summary.languages || 0} • Commands: ${payload.summary.commands || 0}`);
    }
    if (section === 'all' || section === 'top') {
      console.log(chalk.bold('\n  Top Providers'));
      if (!(payload.topProviders || []).length) console.log('  - none');
      (payload.topProviders || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • runs ${item.total} • success ${Math.round((Number(item.successRate) || 0) * 100)}%`);
      });
      console.log(chalk.bold('\n  Top Models'));
      if (!(payload.topModels || []).length) console.log('  - none');
      (payload.topModels || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • runs ${item.total} • success ${Math.round((Number(item.successRate) || 0) * 100)}%`);
      });
      console.log(chalk.bold('\n  Top Commands'));
      if (!(payload.topCommands || []).length) console.log('  - none');
      (payload.topCommands || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • runs ${item.total} • success ${Math.round((Number(item.successRate) || 0) * 100)}%`);
      });
    }
    if (section === 'all' || section === 'recent') {
      console.log(chalk.bold('\n  Recent Runs'));
      if (!(payload.recent || []).length) {
        console.log('  - none');
      } else {
        (payload.recent || []).slice(0, recentN).forEach((event, idx) => {
          const ts = String(event.ts || '').replace('T', ' ').replace('Z', ' UTC');
          const score = Number.isFinite(event.score) ? ` score=${Number(event.score).toFixed(2)}` : '';
          const level = event.level ? ` ${event.level}` : '';
          console.log(`  ${idx + 1}. [${event.success ? 'ok' : 'fail'}] ${event.command}/${event.language} ${event.provider}:${event.model}${level}${score} @ ${ts}`);
        });
      }
    }
    console.log('');
  });

program
  .command('triage')
  .description('Inspect and manage multi-agent triage observability history')
  .option('--section <section>', 'Section: all, summary, providers, modes, profiles, recent, top', 'all')
  .option('--top <n>', 'Top rows for list sections', parseInt, 5)
  .option('--recent <n>', 'Recent events to include', parseInt, 20)
  .option('--mode <mode>', 'Filter by mode (analyze|fix)')
  .option('--environment <env>', 'Filter by environment (dev|prod)')
  .option('--profile <profile>', 'Filter by profile (lean|standard|deep)')
  .option('--provider <name>', 'Filter by provider name (exact)')
  .option('--model <name>', 'Filter by model name (exact)')
  .option('--json', 'Output as JSON')
  .option('--clear', 'Clear triage history before snapshot')
  .action((options) => {
    const jsonOut = Boolean(optFlag(options, 'json') || program.opts().json);
    const section = String(opt(options, 'section') || 'all').trim().toLowerCase();
    const topN = Math.max(1, Number(opt(options, 'top')) || 5);
    const recentN = Math.max(1, Number(opt(options, 'recent')) || 20);
    if (opt(options, 'clear')) {
      clearTriageHistory();
    }

    const payload = getTriageObservability({
      top: topN,
      recent: recentN,
      mode: opt(options, 'mode') || '',
      environment: opt(options, 'environment') || '',
      profile: opt(options, 'profile') || '',
      provider: opt(options, 'provider') || '',
      model: opt(options, 'model') || '',
    });

    if (jsonOut) {
      if (section === 'summary') {
        console.log(JSON.stringify({ generatedAt: payload.generatedAt, summary: payload.summary, filters: payload.filters }, null, 2));
      } else if (section === 'providers') {
        console.log(JSON.stringify({ generatedAt: payload.generatedAt, byProvider: payload.byProvider, topProviders: payload.topProviders, filters: payload.filters }, null, 2));
      } else if (section === 'modes') {
        console.log(JSON.stringify({ generatedAt: payload.generatedAt, byMode: payload.byMode, topModes: payload.topModes, filters: payload.filters }, null, 2));
      } else if (section === 'profiles') {
        console.log(JSON.stringify({ generatedAt: payload.generatedAt, byProfile: payload.byProfile, topProfiles: payload.topProfiles, filters: payload.filters }, null, 2));
      } else if (section === 'recent') {
        console.log(JSON.stringify({ generatedAt: payload.generatedAt, recent: payload.recent, filters: payload.filters }, null, 2));
      } else if (section === 'top') {
        console.log(JSON.stringify({
          generatedAt: payload.generatedAt,
          topProviders: payload.topProviders,
          topModes: payload.topModes,
          topProfiles: payload.topProfiles,
          filters: payload.filters,
        }, null, 2));
      } else {
        console.log(JSON.stringify(payload, null, 2));
      }
      return;
    }

    const summary = payload.summary || {};
    console.log('');
    console.log(chalk.bold.white('  🧭 Triage Observability'));
    console.log(chalk.dim(`  Generated: ${payload.generatedAt || 'n/a'}`));
    if (opt(options, 'clear')) {
      console.log(chalk.dim('  State: triage history cleared before snapshot'));
    }
    console.log(chalk.dim('  ─'.repeat(40)));

    if (section === 'all' || section === 'summary') {
      console.log(`  Runs: ${summary.total || 0} • failed lanes: ${summary.failedLanes || 0}/${summary.laneCount || 0} • lane failure rate: ${Math.round((Number(summary.laneFailureRate) || 0) * 100)}%`);
      console.log(`  Modes: ${summary.modes || 0} • Profiles: ${summary.profiles || 0} • Environments: ${summary.environments || 0} • Providers: ${summary.providers || 0}`);
      if (summary.lastSeen) console.log(`  Last seen: ${summary.lastSeen}`);
    }

    if (section === 'all' || section === 'top') {
      console.log(chalk.bold('\n  Top Providers'));
      if (!(payload.topProviders || []).length) console.log('  - none');
      (payload.topProviders || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • runs ${item.total} • lane failure ${Math.round((Number(item.laneFailureRate) || 0) * 100)}%`);
      });

      console.log(chalk.bold('\n  Top Modes'));
      if (!(payload.topModes || []).length) console.log('  - none');
      (payload.topModes || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • runs ${item.total} • lane failure ${Math.round((Number(item.laneFailureRate) || 0) * 100)}%`);
      });

      console.log(chalk.bold('\n  Top Profiles'));
      if (!(payload.topProfiles || []).length) console.log('  - none');
      (payload.topProfiles || []).forEach((item, idx) => {
        console.log(`  ${idx + 1}. ${item.name} • runs ${item.total} • lane failure ${Math.round((Number(item.laneFailureRate) || 0) * 100)}%`);
      });
    }

    if (section === 'all' || section === 'providers') {
      console.log(chalk.bold('\n  Provider Breakdown'));
      const rows = Object.entries(payload.byProvider || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: runs ${item.total || 0} • failed lanes ${item.failedLanes || 0}/${item.laneCount || 0} • lane failure ${Math.round((Number(item.laneFailureRate) || 0) * 100)}%`);
      });
    }

    if (section === 'all' || section === 'modes') {
      console.log(chalk.bold('\n  Mode Breakdown'));
      const rows = Object.entries(payload.byMode || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: runs ${item.total || 0} • failed lanes ${item.failedLanes || 0}/${item.laneCount || 0} • lane failure ${Math.round((Number(item.laneFailureRate) || 0) * 100)}%`);
      });
    }

    if (section === 'all' || section === 'profiles') {
      console.log(chalk.bold('\n  Profile Breakdown'));
      const rows = Object.entries(payload.byProfile || {});
      if (!rows.length) console.log('  - none');
      rows.forEach(([name, item]) => {
        console.log(`  ${name}: runs ${item.total || 0} • failed lanes ${item.failedLanes || 0}/${item.laneCount || 0} • lane failure ${Math.round((Number(item.laneFailureRate) || 0) * 100)}%`);
      });
    }

    if (section === 'all' || section === 'recent') {
      console.log(chalk.bold('\n  Recent Runs'));
      if (!(payload.recent || []).length) {
        console.log('  - none');
      } else {
        (payload.recent || []).slice(0, recentN).forEach((event, idx) => {
          const ts = String(event.ts || '').replace('T', ' ').replace('Z', ' UTC');
          console.log(`  ${idx + 1}. ${event.mode}/${event.environment}/${event.profile} ${event.provider}:${event.model} • lanes ${event.failedLanes || 0}/${event.laneCount || 0} failed @ ${ts}`);
        });
      }
    }

    console.log('');
  });

/**
 * Exit with a code after flushing pending stdout/stderr writes.
 * `process.exit()` drops buffered pipe data (e.g. `--json > out.json` gets
 * truncated mid-write in CI), so flush synchronously-ish before exiting.
 */
function exitWithCode(code) {
  const pending = [process.stdout, process.stderr].filter(
    (stream) => !stream.destroyed && stream.writableLength > 0,
  );
  if (pending.length === 0) {
    process.exit(code);
    return;
  }
  let remaining = pending.length;
  const settle = () => {
    remaining -= 1;
    if (remaining <= 0) process.exit(code);
  };
  for (const stream of pending) {
    stream.write('', settle);
  }
  // Safety net: never hang on a wedged stream.
  setTimeout(() => process.exit(code), 250).unref();
}

program.on('command:*', (operands) => {
  formatError(`Unknown command: ${operands[0]}`);
  console.log(chalk.bold('  Available commands:'));
  const names = program.commands.map(cmd => cmd.name()).sort();
  names.forEach(name => console.log(`  ${name}`));
  console.log('');
  exitWithCode(1);
});

// ─── Parse & Run ─────────────────────────────────────────

warmPromptIndex();
const rootArgs = process.argv.slice(2);
const helpTarget = resolveHelpTarget(rootArgs);
if (helpTarget) {
  if (rootArgs.includes('--no-color')) chalk.level = 0;
  const customThemes = getConfig('customThemes') || {};
  const customThemesOnly = getConfig('customThemesOnly') || false;
  const themeArgIndex = rootArgs.findIndex((arg) => arg === '--theme');
  const themeArg = themeArgIndex >= 0 ? rootArgs[themeArgIndex + 1] : '';
  if (helpTarget.command === program) {
    renderRootHelp({ theme: themeArg || getConfig('theme'), customThemes, customThemesOnly });
  } else {
    renderCommandHelpView(helpTarget.command, {
      theme: themeArg || getConfig('theme'),
      customThemes,
      customThemesOnly,
      pathParts: helpTarget.pathParts,
    });
  }
  exitWithCode(0);
}
// Commander keeps duplicate root/subcommand options on the root command only.
// Merge root values into the action's option object so `errpilot fix ... 
// --provider openai` (and every other command) cannot silently fall back to
// the configured provider.
program.hook('preAction', (thisCommand, actionCommand) => {
  if (!actionCommand || actionCommand === thisCommand) return;
  const rootOpts = thisCommand.opts();
  const actionOpts = actionCommand.opts();
  for (const [key, value] of Object.entries(rootOpts)) {
    if (value !== undefined && actionOpts[key] === undefined) {
      actionOpts[key] = value;
    }
  }
});

program.parseAsync().catch((err) => {
  // Async actions that throw (e.g. patch preview with an unknown incident id)
  // surface as unhandled rejections otherwise — a raw stack trace and no
  // clean error message.
  if (process.env.ERRPILOT_DEBUG) {
    console.error(err?.stack || err);
  }
  formatError(err?.message || String(err || 'Command failed.'));
  exitWithCode(1);
});
