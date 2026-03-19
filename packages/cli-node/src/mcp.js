import { spawn } from 'node:child_process';
import { getConfig } from './config.js';

function normalizeServer(server = {}) {
  return {
    id: String(server.id || server.name || ''),
    name: String(server.name || server.id || 'mcp-server'),
    command: String(server.command || ''),
    args: Array.isArray(server.args) ? server.args.map((arg) => String(arg)) : [],
    env: server.env && typeof server.env === 'object' ? server.env : {},
    cwd: server.cwd ? String(server.cwd) : undefined,
    tool: server.tool ? String(server.tool) : '',
    enabled: server.enabled !== false,
  };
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
        // ignore malformed frames
      }
    }
  });
}

function encodeMessage(payload) {
  const body = Buffer.from(JSON.stringify(payload), 'utf8');
  const header = Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, 'utf8');
  return Buffer.concat([header, body]);
}

async function callServer(server, { query, timeoutMs = 3500, cwd } = {}) {
  if (!server.command) {
    return { ok: false, server: server.name, error: 'Missing server command.' };
  }

  return await new Promise((resolve) => {
    const child = spawn(server.command, server.args, {
      cwd: server.cwd || cwd || process.cwd(),
      env: { ...process.env, ...server.env },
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
      resolve(payload);
    };

    const timer = setTimeout(() => {
      finish({ ok: false, server: server.name, error: `Timed out after ${timeoutMs}ms` });
    }, timeoutMs);

    const request = (method, params = {}) => new Promise((resolveRequest, rejectRequest) => {
      const id = reqId;
      reqId += 1;
      pending.set(id, { resolve: resolveRequest, reject: rejectRequest });
      child.stdin.write(encodeMessage({ jsonrpc: '2.0', id, method, params }));
    });

    const notify = (method, params = {}) => {
      child.stdin.write(encodeMessage({ jsonrpc: '2.0', method, params }));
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

export function getMcpServers(options = {}) {
  const fromOptions = Array.isArray(options.mcpServers) ? options.mcpServers : null;
  const fromConfig = Array.isArray(getConfig('mcpServers')) ? getConfig('mcpServers') : [];
  return (fromOptions || fromConfig)
    .map(normalizeServer)
    .filter((server) => server.enabled && server.command);
}

export async function buildMcpContext(query, options = {}) {
  const enabled = options.mcp ?? options.mcpEnabled ?? getConfig('mcpEnabled');
  if (!enabled) return { text: '', calls: [], errors: [] };

  const servers = getMcpServers(options);
  if (servers.length === 0) return { text: '', calls: [], errors: [] };

  const timeoutMs = Number(options.mcpTimeoutMs || getConfig('mcpTimeoutMs') || 3500);
  const maxChars = Number(options.mcpMaxContextChars || getConfig('mcpMaxContextChars') || 5000);
  const results = await Promise.all(servers.map((server) => callServer(server, { query, timeoutMs, cwd: options.cwd })));

  const lines = ['MCP tool context:'];
  const calls = [];
  const errors = [];
  let size = 0;

  for (const result of results) {
    if (!result.ok) {
      errors.push({ server: result.server, error: result.error });
      continue;
    }
    const text = result.text || '(no text output)';
    const block = `- ${result.server}#${result.tool}\n${text}`;
    if (size + block.length > maxChars) break;
    size += block.length;
    lines.push(block);
    calls.push({ server: result.server, tool: result.tool, chars: text.length });
  }

  return {
    text: calls.length ? lines.join('\n\n') : '',
    calls,
    errors,
  };
}

export async function probeMcpServer(serverConfig, options = {}) {
  const server = normalizeServer(serverConfig);
  return await callServer(server, {
    query: options.query || 'MCP health check from ErrPilot.',
    timeoutMs: Number(options.timeoutMs || 3500),
    cwd: options.cwd,
  });
}
