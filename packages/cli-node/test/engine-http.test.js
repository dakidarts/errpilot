import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Keep the engine's user stores out of the developer profile.
const tempRoot = mkdtempSync(path.join(os.tmpdir(), 'errpilot-engine-http-'));
process.env.XDG_CONFIG_HOME = tempRoot;
process.env.XDG_CACHE_HOME = tempRoot;

test('analyzeErrorDetailed talks to an OpenAI-compatible HTTP server', async (t) => {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      requests.push({ url: req.url, headers: req.headers, body: JSON.parse(body) });
      res.writeHead(200, { 'Content-Type': 'application/json', 'x-request-id': 'req-http' });
      res.end(JSON.stringify({
        choices: [{ message: { content: 'TypeError Detected\n\nWhat happened:\nBad type.' } }],
        usage: { prompt_tokens: 5, completion_tokens: 6, total_tokens: 11 },
      }));
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  t.after(() => rmSync(tempRoot, { recursive: true, force: true }));

  const { analyzeErrorDetailed } = await import('../src/engine.js');
  const baseUrl = `http://127.0.0.1:${server.address().port}/v1`;
  const result = await analyzeErrorDetailed('TypeError: boom', {
    provider: 'openai',
    model: 'gpt-4.1-mini',
    apiKey: 'sk-test',
    baseUrl,
    cache: false,
    providerAutoFallback: false,
    providerFallbacks: [],
  });

  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, '/v1/chat/completions');
  assert.equal(requests[0].headers.authorization, 'Bearer sk-test');
  assert.equal(requests[0].body.max_tokens, 8192);
  assert.equal(requests[0].body.model, 'gpt-4.1-mini');
  assert.match(result.raw, /TypeError Detected/);
  assert.equal(result.meta.stats.usage.totalTokens, 11);
  assert.equal(result.meta.stats.requestId, 'req-http');
});
