import { readFileSync } from 'node:fs';

function safeJsonParse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function extractErrorText(payload) {
  if (!payload) return '';
  if (typeof payload === 'string') return payload;

  if (payload.exception?.values?.length) {
    const first = payload.exception.values[0];
    const type = first?.type || 'Error';
    const value = first?.value || '';
    const frames = first?.stacktrace?.frames || [];
    const stack = frames
      .slice(-20)
      .map((frame) => `${frame.filename || 'unknown'}:${frame.lineno || '?'} in ${frame.function || 'unknown'}`)
      .join('\n');
    return `${type}: ${value}\n${stack}`.trim();
  }

  if (payload.error && typeof payload.error === 'object') {
    return JSON.stringify(payload.error, null, 2);
  }

  return JSON.stringify(payload, null, 2);
}

export async function loadIncidentInput(input) {
  if (!input) throw new Error('Incident input is required.');

  if (/^https?:\/\//i.test(input)) {
    const response = await fetch(input, { method: 'GET' });
    if (!response.ok) throw new Error(`Failed to fetch incident URL: HTTP ${response.status}`);
    const text = await response.text();
    const json = safeJsonParse(text);
    return {
      source: input,
      raw: text,
      payload: json,
      errorText: extractErrorText(json || text),
    };
  }

  const text = readFileSync(input, 'utf8');
  const json = safeJsonParse(text);
  return {
    source: input,
    raw: text,
    payload: json,
    errorText: extractErrorText(json || text),
  };
}

export function buildFailingTestFirstPrompt(incident) {
  const text = incident?.errorText || incident?.raw || '';
  const snippet = text.slice(0, 6000);
  return [
    'Incident-to-fix mode enabled.',
    'Step 1: produce a reproducible failing test first.',
    'Step 2: propose minimal code patch that makes test pass.',
    'Step 3: include rollback and validation notes.',
    '',
    'Incident payload excerpt:',
    snippet,
  ].join('\n');
}
