import test from 'node:test';
import assert from 'node:assert/strict';
import { detectMcpSources, inferMcpEnvironment, getMcpServers, buildMcpContext } from '../src/mcp.js';

test('detectMcpSources includes builtin adapter', () => {
  const sources = detectMcpSources({ rootDir: process.cwd() });
  const builtin = sources.find((source) => source.id === 'errpilot-builtin-mcp');
  assert.ok(builtin);
  assert.equal(builtin.exists, true);
  assert.ok((builtin.serverCount || 0) > 0);
});

test('inferMcpEnvironment honors explicit environment', () => {
  const env = inferMcpEnvironment({ requestedEnvironment: 'prod', query: 'TypeError' });
  assert.equal(env.resolved, 'prod');
  assert.equal(env.reason, 'explicit');
});

test('getMcpServers ranks environment and mode matches first', () => {
  const servers = getMcpServers({
    query: 'SEV1 production incident rollback 5xx',
    mode: 'fix',
    mcpMaxCalls: 2,
    mcpServers: [
      {
        id: 'dev-server',
        name: 'Dev Server',
        command: 'node',
        args: ['-e', 'process.exit(0)'],
        enabled: true,
        environment: 'dev',
        modes: ['analyze'],
        tags: ['workspace'],
      },
      {
        id: 'prod-server',
        name: 'Prod Server',
        command: 'node',
        args: ['-e', 'process.exit(0)'],
        enabled: true,
        environment: 'prod',
        modes: ['fix'],
        tags: ['incident', 'runbook'],
      },
    ],
  });

  assert.equal(servers.length, 2);
  assert.equal(servers[0].id, 'prod-server');
});

test('buildMcpContext reports no-active-servers with environment inference', async () => {
  const ctx = await buildMcpContext('SEV1 production incident with rollback and 5xx', {
    enabled: true,
    mode: 'fix',
    mcpEnv: 'auto',
    mcpServers: [
      {
        id: 'disabled-template',
        name: 'Disabled Template',
        command: '',
        enabled: true,
      },
    ],
  });

  assert.equal(ctx.enabled, true);
  assert.equal(ctx.mode, 'fix');
  assert.equal(ctx.environment, 'prod');
  assert.equal(ctx.reason, 'no-active-servers');
  assert.deepEqual(ctx.selectedServers, []);
});
