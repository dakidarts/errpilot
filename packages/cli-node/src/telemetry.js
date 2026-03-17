/**
 * Opt-in anonymous telemetry.
 */

import { getConfig } from './config.js';

function resolveTelemetrySettings() {
  const enabled = getConfig('telemetry') === true || process.env.ERRPILOT_TELEMETRY === '1';
  const endpoint = process.env.ERRPILOT_TELEMETRY_URL || getConfig('telemetryEndpoint') || '';
  return { enabled, endpoint };
}

export async function sendTelemetry(event, payload = {}) {
  const { enabled, endpoint } = resolveTelemetrySettings();
  if (!enabled || !endpoint) return false;

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        event,
        timestamp: new Date().toISOString(),
        payload,
      }),
      signal: AbortSignal.timeout(2000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
