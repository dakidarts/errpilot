import { existsSync, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { getConfig } from './config.js';

const MCP_DIR = '.errpilot';
const MCP_FILE = 'mcp-config.json';
const DEFAULT_TIMEOUT_MS = 3500;
const DEFAULT_MAX_CONTEXT_CHARS = 5000;
const DEFAULT_MAX_CALLS = 3;

const BUILTIN_MCP_TEMPLATES = [
  {
    id: 'builtin-filesystem',
    name: 'Filesystem MCP (Template)',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-filesystem'],
    tool: 'search_files',
    enabled: false,
    environment: 'dev',
    modes: ['analyze', 'fix'],
    tags: ['filesystem', 'code', 'workspace'],
    summary: 'Template server for local workspace file/context retrieval.',
  },
  {
    id: 'builtin-fetch',
    name: 'Fetch MCP (Template)',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-fetch'],
    tool: 'fetch',
    enabled: false,
    environment: 'prod',
    modes: ['analyze', 'fix'],
    tags: ['http', 'api', 'docs'],
    summary: 'Template server for HTTP knowledge/document fetch workflows.',
  },
  {
    id: 'builtin-memory',
    name: 'Memory MCP (Template)',
    command: 'npx',
    args: ['-y', '@modelcontextprotocol/server-memory'],
    tool: 'search_memory',
    enabled: false,
    environment: 'prod',
    modes: ['analyze', 'fix'],
    tags: ['memory', 'incident', 'history'],
    summary: 'Template server for external memory and runbook retrieval.',
  },
];

function normalizeEnvironment(environment) {
  if (environment === 'auto' || environment === 'dev' || environment === 'prod') return environment;
  return 'auto';
}

function normalizeMode(mode) {
  return mode === 'fix' ? 'fix' : 'analyze';
}

function normalizeModes(value) {
  if (Array.isArray(value)) {
    const normalized = value
      .map((item) => normalizeMode(item))
      .filter(Boolean);
    return Array.from(new Set(normalized));
  }
  if (typeof value === 'string' && value.trim()) {
    return [normalizeMode(value.trim())];
  }
  return [];
}

function tokenize(text = '') {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9_\-\s]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function normalizeServer(server = {}, { fallbackId = '', defaultEnabled = true } = {}) {
  const modes = normalizeModes(server.modes || server.mode);
  const rawPriority = Number(server.priority || 0);
  return {
    id: String(server.id || server.name || fallbackId || `mcp-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`),
    name: String(server.name || server.id || fallbackId || 'mcp-server'),
    command: String(server.command || ''),
    args: Array.isArray(server.args) ? server.args.map((arg) => String(arg)) : [],
    env: server.env && typeof server.env === 'object' ? server.env : {},
    cwd: typeof server.cwd === 'string' && server.cwd.trim() ? server.cwd.trim() : undefined,
    tool: typeof server.tool === 'string' ? server.tool.trim() : '',
    enabled: typeof server.enabled === 'boolean' ? server.enabled : defaultEnabled,
    environment: normalizeEnvironment(server.environment || 'auto'),
    modes,
    tags: Array.isArray(server.tags) ? server.tags.map((item) => String(item)) : [],
    summary: typeof server.summary === 'string' ? server.summary : '',
    priority: Number.isFinite(rawPriority) ? rawPriority : 0,
  };
}

export function mcpConfigPath(rootDir = process.cwd()) {
  return path.join(rootDir, MCP_DIR, MCP_FILE);
}

function parseServersPayload(payload) {
  if (Array.isArray(payload)) return payload.filter((item) => item && typeof item === 'object' && !Array.isArray(item));
  if (payload && typeof payload === 'object') {
    if (Array.isArray(payload.servers)) return payload.servers.filter((item) => item && typeof item === 'object' && !Array.isArray(item));
    if (Array.isArray(payload.mcpServers)) return payload.mcpServers.filter((item) => item && typeof item === 'object' && !Array.isArray(item));
  }
  return [];
}

function loadServersFromJson(filePath) {
  if (!existsSync(filePath)) return [];
  try {
    const payload = JSON.parse(readFileSync(filePath, 'utf8'));
    const rawServers = parseServersPayload(payload);
    return rawServers.map((item, index) => normalizeServer(item, { fallbackId: `${path.basename(filePath)}-${index + 1}` }));
  } catch {
    return [];
  }
}

function readConfigArray(key) {
  const value = getConfig(key);
  return Array.isArray(value) ? value.filter((item) => item && typeof item === 'object' && !Array.isArray(item)) : [];
}

function buildSourceDefinitions({ rootDir = process.cwd(), customPaths = [] } = {}) {
  const home = os.homedir();
  const configuredCustom = Array.isArray(getConfig('mcpCustomPaths')) ? getConfig('mcpCustomPaths') : [];
  const argCustom = Array.isArray(customPaths) ? customPaths : [];

  return [
    { id: 'errpilot-builtin-mcp', platform: 'errpilot', kind: 'builtin', path: 'errpilot://builtin/mcp' },
    { id: 'workspace-mcp', platform: 'workspace', kind: 'json', path: mcpConfigPath(rootDir) },
    { id: 'codex-workspace-mcp', platform: 'codex', kind: 'json', path: path.join(rootDir, '.codex', 'mcp.json') },
    { id: 'claude-workspace-mcp', platform: 'claude', kind: 'json', path: path.join(rootDir, '.claude', 'mcp.json') },
    { id: 'vscode-workspace-mcp', platform: 'vscode', kind: 'json', path: path.join(rootDir, '.vscode', 'mcp.json') },
    ...configuredCustom.map((entry, index) => ({ id: `custom-mcp-${index + 1}`, platform: 'custom', kind: 'jsonOrDir', path: String(entry) })),
    ...argCustom.map((entry, index) => ({ id: `arg-custom-mcp-${index + 1}`, platform: 'custom', kind: 'jsonOrDir', path: String(entry) })),
    { id: 'config-mcp-server-configs', platform: 'config', kind: 'config', path: 'config://mcpServerConfigs', configKey: 'mcpServerConfigs' },
    { id: 'config-mcp-servers-legacy', platform: 'config', kind: 'config', path: 'config://mcpServers', configKey: 'mcpServers' },
    { id: 'codex-global-mcp', platform: 'codex', kind: 'json', path: path.join(home, '.codex', 'mcp.json') },
    { id: 'claude-global-mcp', platform: 'claude', kind: 'json', path: path.join(home, '.claude', 'mcp.json') },
  ];
}

function resolveJsonOrDirSource(source, rootDir) {
  if (source.kind !== 'jsonOrDir') return source;
  let target = source.path;
  if (!path.isAbsolute(target)) {
    target = path.join(rootDir, target);
  }
  try {
    const stats = statSync(target);
    if (stats.isDirectory()) {
      return {
        ...source,
        kind: 'json',
        path: path.join(target, MCP_FILE),
      };
    }
  } catch {
    // keep as file
  }
  return {
    ...source,
    kind: 'json',
    path: target,
  };
}

function readSourceServers(source) {
  if (source.kind === 'builtin') {
    return BUILTIN_MCP_TEMPLATES.map((item, index) => normalizeServer(item, { fallbackId: `builtin-${index + 1}`, defaultEnabled: false }));
  }
  if (source.kind === 'config') {
    const key = source.configKey || '';
    return readConfigArray(key).map((item, index) => normalizeServer(item, { fallbackId: `${key}-${index + 1}` }));
  }
  return loadServersFromJson(source.path);
}

function summarizeServers(servers = []) {
  const serverCount = servers.length;
  const enabledCount = servers.filter((server) => server.enabled !== false).length;
  const callableCount = servers.filter((server) => server.enabled !== false && server.command).length;
  return { serverCount, enabledCount, callableCount };
}

export function detectMcpSources({ rootDir = process.cwd(), customPaths = [] } = {}) {
  const base = buildSourceDefinitions({ rootDir, customPaths });
  return base
    .map((source) => resolveJsonOrDirSource(source, rootDir))
    .map((source) => {
      const servers = readSourceServers(source);
      const summary = summarizeServers(servers);
      return {
        ...source,
        exists: source.kind === 'builtin' || source.kind === 'config' ? true : existsSync(source.path),
        serverCount: summary.serverCount,
        enabledCount: summary.enabledCount,
        callableCount: summary.callableCount,
        servers: servers.map((server) => ({
          id: server.id,
          name: server.name,
          command: server.command,
          enabled: server.enabled,
          environment: server.environment,
          modes: server.modes,
          tool: server.tool,
        })),
      };
    });
}

function inferFromRuntimeSignals(query = '') {
  const text = String(query || '').toLowerCase();
  const prodPattern = /(production|incident|outage|pagerduty|on-?call|sev\d|customer impact|5xx|latency|rollback|slo|error budget)/;
  if (prodPattern.test(text)) {
    return { environment: 'prod', reason: 'runtime-signals' };
  }

  const envSignals = [
    process.env.NODE_ENV,
    process.env.ENV,
    process.env.APP_ENV,
    process.env.RAILS_ENV,
    process.env.DJANGO_ENV,
    process.env.FLASK_ENV,
    process.env.VERCEL_ENV,
  ].filter(Boolean).map((item) => String(item).toLowerCase());

  if (envSignals.some((item) => item === 'prod' || item === 'production')) {
    return { environment: 'prod', reason: 'environment-vars' };
  }

  if (process.env.KUBERNETES_SERVICE_HOST || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    return { environment: 'prod', reason: 'runtime-platform' };
  }

  return { environment: 'dev', reason: 'default-dev' };
}

export function inferMcpEnvironment({ requestedEnvironment = 'auto', query = '' } = {}) {
  const requested = normalizeEnvironment(requestedEnvironment);
  if (requested !== 'auto') {
    return { requested, resolved: requested, reason: 'explicit' };
  }
  const inferred = inferFromRuntimeSignals(query);
  return {
    requested: 'auto',
    resolved: inferred.environment,
    reason: inferred.reason,
  };
}

function scoreServer(server, { query = '', mode = 'analyze', environment = 'dev' } = {}) {
  let score = Number(server.priority || 0) * 0.1;

  if (server.environment && server.environment !== 'auto') {
    score += server.environment === environment ? 2.5 : -1.2;
  }

  if (Array.isArray(server.modes) && server.modes.length > 0) {
    score += server.modes.includes(mode) ? 1.5 : -0.8;
  }

  const tokens = new Set(tokenize(query));
  if (tokens.size > 0) {
    const fields = [server.name, server.tool, server.summary, ...(server.tags || [])].join(' ');
    const serverTokens = tokenize(fields);
    let overlap = 0;
    for (const token of serverTokens) {
      if (tokens.has(token)) overlap += 1;
    }
    score += overlap * 0.35;
  }

  if (server.command) score += 0.8;
  return Number(score.toFixed(4));
}

function dedupeServers(servers = []) {
  const seen = new Set();
  const out = [];
  for (const server of servers) {
    const key = `${server.id}:${server.command}:${(server.args || []).join(' ')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(server);
  }
  return out;
}

function gatherServersFromSources(sources) {
  const collected = [];
  for (const source of sources) {
    if (!source.exists && source.kind !== 'builtin' && source.kind !== 'config') continue;
    const servers = readSourceServers(source);
    for (const server of servers) {
      collected.push({
        ...server,
        sourceId: source.id,
        sourcePlatform: source.platform,
        sourceKind: source.kind,
        sourcePath: source.path,
      });
    }
  }
  return collected;
}

export function getMcpServers(options = {}) {
  const rootDir = options.rootDir || options.cwd || process.cwd();
  const mode = normalizeMode(options.mode || 'analyze');
  const requestedEnvironment = options.environment || options.mcpEnv || getConfig('mcpEnvironment');
  const query = String(options.query || options.errorText || '').trim();
  const customPaths = Array.isArray(options.mcpCustomPaths)
    ? options.mcpCustomPaths
    : (Array.isArray(options.customPaths) ? options.customPaths : []);
  const maxCallsRaw = Number(options.mcpMaxCalls ?? getConfig('mcpMaxCalls') ?? DEFAULT_MAX_CALLS);
  const maxCalls = Number.isFinite(maxCallsRaw) && maxCallsRaw > 0 ? Math.min(12, Math.floor(maxCallsRaw)) : DEFAULT_MAX_CALLS;

  const optionServers = Array.isArray(options.mcpServers) ? options.mcpServers : null;
  const env = inferMcpEnvironment({ requestedEnvironment, query });

  let servers = [];
  if (optionServers && optionServers.length > 0) {
    servers = optionServers.map((server, index) => normalizeServer(server, { fallbackId: `option-mcp-${index + 1}` })).map((server) => ({
      ...server,
      sourceId: 'options-mcp',
      sourcePlatform: 'options',
      sourceKind: 'config',
      sourcePath: 'options://mcpServers',
    }));
  } else {
    const sources = detectMcpSources({ rootDir, customPaths });
    servers = gatherServersFromSources(sources);
  }

  const ranked = dedupeServers(servers)
    .filter((server) => server.enabled !== false && Boolean(server.command))
    .map((server) => ({
      ...server,
      score: scoreServer(server, {
        query,
        mode,
        environment: env.resolved,
      }),
    }))
    .sort((a, b) => b.score - a.score || String(a.name).localeCompare(String(b.name)));

  return ranked.slice(0, maxCalls).map((server) => ({
    id: server.id,
    name: server.name,
    command: server.command,
    args: server.args,
    env: server.env,
    cwd: server.cwd,
    tool: server.tool,
    enabled: server.enabled,
    environment: server.environment,
    modes: server.modes,
    tags: server.tags,
    summary: server.summary,
    priority: server.priority,
    sourceId: server.sourceId,
    sourcePlatform: server.sourcePlatform,
    sourceKind: server.sourceKind,
    sourcePath: server.sourcePath,
    score: server.score,
  }));
}

function pickToolName(toolList = [], preferred = '') {
  if (!Array.isArray(toolList) || toolList.length === 0) return '';
  if (preferred && toolList.some((tool) => tool?.name === preferred)) return preferred;
  const ranked = toolList
    .map((tool) => String(tool?.name || ''))
    .filter(Boolean)
    .sort((a, b) => {
      const score = (name) => {
        let value = 0;
        if (/context|search|query|retrieve|knowledge|diagnose/i.test(name)) value += 3;
        if (/repo|code|workspace|docs|runbook/i.test(name)) value += 2;
        if (/read|fetch|find|lookup/i.test(name)) value += 1;
        return value;
      };
      return score(b) - score(a);
    });
  return ranked[0] || String(toolList[0]?.name || '');
}

function readMessages(stream, onMessage) {
  let buffer = Buffer.alloc(0);
  stream.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, Buffer.from(chunk)]);
    while (true) {
      const markerIndex = buffer.indexOf('\r\n\r\n');
      if (markerIndex === -1) break;
      const header = buffer.slice(0, markerIndex).toString('utf8');
      const lenMatch = header.match(/Content-Length:\s*(\d+)/i);
      if (!lenMatch) {
        buffer = buffer.slice(markerIndex + 4);
        continue;
      }
      const contentLength = Number(lenMatch[1]);
      const frameStart = markerIndex + 4;
      if (buffer.length < frameStart + contentLength) break;
      const payload = buffer.slice(frameStart, frameStart + contentLength).toString('utf8');
      buffer = buffer.slice(frameStart + contentLength);
      try {
        onMessage(JSON.parse(payload));
      } catch {
        // Ignore malformed frames.
      }
    }
  });
}

function encodeMessage(payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  const header = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'utf8');
  return Buffer.concat([header, body]);
}

async function callServer(server, { query, timeoutMs = DEFAULT_TIMEOUT_MS, cwd } = {}) {
  if (!server.command) {
    return { ok: false, server: server.name, error: 'Missing server command.' };
  }

  return await new Promise((resolve) => {
    const child = spawn(server.command, server.args || [], {
      cwd: server.cwd || cwd || process.cwd(),
      env: { ...process.env, ...(server.env || {}) },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const pending = new Map();
    let reqId = 1;
    let settled = false;

    const finish = (payload) => {
      if (settled) return;
      settled = true;
      for (const entry of pending.values()) {
        entry.reject(new Error('MCP request aborted'));
      }
      pending.clear();
      try {
        child.kill('SIGTERM');
      } catch {
        // ignore
      }
      const forceKill = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          // ignore
        }
      }, 1000);
      forceKill.unref();
      resolve(payload);
    };

    const timer = setTimeout(() => {
      finish({ ok: false, server: server.name, error: `Timed out after ${timeoutMs}ms` });
    }, timeoutMs);

    const request = (method, params = {}) => new Promise((resolveRequest, rejectRequest) => {
      const id = reqId;
      reqId += 1;
      pending.set(id, { resolve: resolveRequest, reject: rejectRequest });
      try {
        child.stdin.write(encodeMessage({ jsonrpc: '2.0', id, method, params }));
      } catch (error) {
        pending.delete(id);
        rejectRequest(error);
      }
    });

    const notify = (method, params = {}) => {
      try {
        child.stdin.write(encodeMessage({ jsonrpc: '2.0', method, params }));
      } catch {
        // ignore notify write failures
      }
    };

    readMessages(child.stdout, (msg) => {
      if (typeof msg?.id === 'number' && pending.has(msg.id)) {
        const handler = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) handler.reject(new Error(msg.error.message || 'Unknown MCP error'));
        else handler.resolve(msg.result || {});
      }
    });

    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    child.on('error', (error) => {
      clearTimeout(timer);
      finish({ ok: false, server: server.name, error: error.message });
    });

    child.on('exit', (code) => {
      if (!settled && code !== 0) {
        clearTimeout(timer);
        finish({ ok: false, server: server.name, error: stderr.trim() || `Exited with code ${code}` });
      }
    });

    (async () => {
      try {
        await request('initialize', {
          protocolVersion: '2024-11-05',
          clientInfo: { name: 'errpilot', version: '1.0.0' },
          capabilities: {},
        });
        notify('notifications/initialized', {});
        const toolsResponse = await request('tools/list', {});
        const tools = Array.isArray(toolsResponse?.tools) ? toolsResponse.tools : [];
        const toolName = pickToolName(tools, server.tool);
        if (!toolName) {
          clearTimeout(timer);
          finish({ ok: false, server: server.name, error: 'No callable MCP tools found.' });
          return;
        }

        const callResponse = await request('tools/call', {
          name: toolName,
          arguments: {
            query,
            error: query,
            cwd: cwd || process.cwd(),
          },
        });

        const content = Array.isArray(callResponse?.content) ? callResponse.content : [];
        const textParts = [];
        for (const part of content) {
          if (typeof part?.text === 'string') textParts.push(part.text.trim());
        }
        const structured = callResponse?.structuredContent;
        if (textParts.length === 0 && structured && typeof structured === 'object') {
          textParts.push(JSON.stringify(structured));
        }

        clearTimeout(timer);
        finish({
          ok: true,
          server: server.name,
          tool: toolName,
          text: textParts.join('\n').trim(),
        });
      } catch (error) {
        clearTimeout(timer);
        finish({ ok: false, server: server.name, error: error.message || 'MCP call failed' });
      }
    })();
  });
}

function trimContext(text, maxChars) {
  if (!text) return '';
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars - 28).trimEnd()}\n[mcp-context-truncated]`;
}

function buildMcpPromptContext({ mode, environment, calls, sources }) {
  if (!calls.length) return '';
  const lines = [];
  lines.push(`ErrPilot MCP runtime: mode=${mode}, environment=${environment}`);
  const activeSources = sources.filter((source) => Number(source.callableCount || 0) > 0);
  if (activeSources.length) {
    lines.push('Detected MCP sources:');
    for (const source of activeSources.slice(0, 10)) {
      lines.push(`- ${source.platform} (${source.path}) => ${source.callableCount} callable servers`);
    }
  }
  lines.push('MCP call results:');
  for (const call of calls) {
    lines.push(`- ${call.server}#${call.tool} [${call.sourcePlatform || 'unknown'}/${call.sourceId || 'unknown'}]`);
    if (call.text) lines.push(call.text);
  }
  return lines.join('\n\n');
}

export async function buildMcpContext(query, options = {}) {
  const enabled = options.enabled ?? options.mcp ?? options.mcpEnabled ?? getConfig('mcpEnabled');
  const mode = normalizeMode(options.mode || 'analyze');
  const text = String(query || '').trim();
  const rootDir = options.rootDir || options.cwd || process.cwd();
  const customPaths = Array.isArray(options.mcpCustomPaths)
    ? options.mcpCustomPaths
    : (Array.isArray(options.customPaths) ? options.customPaths : []);
  const optionServers = Array.isArray(options.mcpServers) ? options.mcpServers : null;

  if (!enabled) {
    return {
      enabled: false,
      mode,
      reason: 'disabled',
      text: '',
      calls: [],
      errors: [],
      sources: detectMcpSources({ rootDir, customPaths }),
      selectedServers: [],
    };
  }

  if (!text) {
    return {
      enabled: true,
      mode,
      reason: 'empty-query',
      text: '',
      calls: [],
      errors: [],
      sources: detectMcpSources({ rootDir, customPaths }),
      selectedServers: [],
    };
  }

  const requestedEnvironment = options.environment || options.mcpEnv || getConfig('mcpEnvironment');
  const env = inferMcpEnvironment({ requestedEnvironment, query: text });
  const timeoutMsRaw = Number(options.timeoutMs ?? options.mcpTimeoutMs ?? getConfig('mcpTimeoutMs') ?? DEFAULT_TIMEOUT_MS);
  const timeoutMs = Number.isFinite(timeoutMsRaw) && timeoutMsRaw > 0 ? timeoutMsRaw : DEFAULT_TIMEOUT_MS;
  const maxCharsRaw = Number(options.maxChars ?? options.mcpMaxContextChars ?? getConfig('mcpMaxContextChars') ?? DEFAULT_MAX_CONTEXT_CHARS);
  const maxChars = Number.isFinite(maxCharsRaw) && maxCharsRaw > 0 ? maxCharsRaw : DEFAULT_MAX_CONTEXT_CHARS;
  const maxCallsRaw = Number(options.maxCalls ?? options.mcpMaxCalls ?? getConfig('mcpMaxCalls') ?? DEFAULT_MAX_CALLS);
  const maxCalls = Number.isFinite(maxCallsRaw) && maxCallsRaw > 0 ? Math.min(12, Math.floor(maxCallsRaw)) : DEFAULT_MAX_CALLS;

  const sources = detectMcpSources({ rootDir, customPaths });
  const selectedServers = getMcpServers({
    ...options,
    rootDir,
    query: text,
    mode,
    environment: env.resolved,
    mcpMaxCalls: maxCalls,
    mcpCustomPaths: customPaths,
  });

  if (!selectedServers.length) {
    return {
      enabled: true,
      mode,
      environment: env.resolved,
      requestedEnvironment: env.requested,
      environmentReason: env.reason,
      reason: 'no-active-servers',
      text: '',
      calls: [],
      errors: [],
      sources,
      selectedServers: [],
    };
  }

  const results = await Promise.all(
    selectedServers.map((server) => callServer(server, { query: text, timeoutMs, cwd: options.cwd || rootDir }))
  );

  const calls = [];
  const errors = [];
  for (let index = 0; index < results.length; index += 1) {
    const result = results[index];
    const server = selectedServers[index];
    if (!result.ok) {
      errors.push({
        server: server.name,
        sourceId: server.sourceId,
        sourcePlatform: server.sourcePlatform,
        error: result.error,
      });
      continue;
    }
    calls.push({
      server: server.name,
      tool: result.tool || server.tool || '',
      text: result.text || '',
      chars: String(result.text || '').length,
      sourceId: server.sourceId,
      sourcePlatform: server.sourcePlatform,
      sourcePath: server.sourcePath,
      sourceKind: server.sourceKind,
      score: server.score,
    });
  }

  const promptText = buildMcpPromptContext({
    mode,
    environment: env.resolved,
    calls,
    sources,
  });

  return {
    enabled: true,
    mode,
    environment: env.resolved,
    requestedEnvironment: env.requested,
    environmentReason: env.reason,
    reason: calls.length > 0 ? 'ok' : 'no-successful-calls',
    text: trimContext(promptText, maxChars),
    calls,
    errors,
    sources,
    selectedServers,
  };
}

export async function probeMcpServer(serverConfig, options = {}) {
  const server = normalizeServer(serverConfig);
  return await callServer(server, {
    query: options.query || 'MCP health check from ErrPilot.',
    timeoutMs: Number(options.timeoutMs || DEFAULT_TIMEOUT_MS),
    cwd: options.cwd,
  });
}
