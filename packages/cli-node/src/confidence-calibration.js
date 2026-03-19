import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HISTORY_DIR = path.join(os.homedir(), '.errpilot');
const HISTORY_FILE = path.join(HISTORY_DIR, 'confidence-history.json');
const MAX_ENTRIES = 800;

function emptyHistory() {
  return { events: [] };
}

function readHistory() {
  try {
    const raw = readFileSync(HISTORY_FILE, 'utf8');
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.events)) return emptyHistory();
    return data;
  } catch {
    return emptyHistory();
  }
}

function writeHistory(history) {
  try {
    mkdirSync(HISTORY_DIR, { recursive: true });
    writeFileSync(HISTORY_FILE, JSON.stringify(history, null, 2), 'utf8');
  } catch {
    // ignore disk write issues
  }
}

function normalizeEvent(event = {}) {
  return {
    ts: new Date().toISOString(),
    language: String(event.language || 'unknown'),
    provider: String(event.provider || 'unknown'),
    model: String(event.model || 'unknown'),
    command: String(event.command || 'fix'),
    success: Boolean(event.success),
  };
}

export function recordFixOutcome(event = {}) {
  const history = readHistory();
  const next = normalizeEvent(event);
  history.events.push(next);
  if (history.events.length > MAX_ENTRIES) {
    history.events = history.events.slice(history.events.length - MAX_ENTRIES);
  }
  writeHistory(history);
  return next;
}

export function getCalibration({ language, provider, model } = {}) {
  const history = readHistory();
  const filtered = history.events.filter((event) => {
    if (language && event.language !== language) return false;
    if (provider && event.provider !== provider) return false;
    if (model && event.model !== model) return false;
    return true;
  });
  const sampleSize = filtered.length;
  const successCount = filtered.filter((event) => event.success).length;
  const successRate = sampleSize > 0 ? successCount / sampleSize : 0;

  let adjustment = 0;
  if (sampleSize >= 3) {
    adjustment = (successRate - 0.5) * 0.28;
  }

  return {
    sampleSize,
    successRate: Number(successRate.toFixed(2)),
    adjustment: Number(adjustment.toFixed(3)),
  };
}

export function calibrateConfidence(baseConfidence, meta = {}) {
  const baseScore = Number.isFinite(baseConfidence?.score) ? Number(baseConfidence.score) : 0.5;
  const calibration = getCalibration(meta);
  const adjusted = Math.max(0.05, Math.min(0.95, baseScore + calibration.adjustment));
  const level = adjusted >= 0.7 ? 'high' : adjusted >= 0.45 ? 'medium' : 'low';
  const reason = calibration.sampleSize >= 3
    ? `Historical fix success ${Math.round(calibration.successRate * 100)}% over ${calibration.sampleSize} runs.`
    : 'Insufficient history; using model-only confidence.';

  return {
    ...baseConfidence,
    score: Number(adjusted.toFixed(2)),
    level,
    calibration: {
      ...calibration,
      reason,
    },
  };
}

export function getConfidenceHistorySummary() {
  const history = readHistory();
  const total = history.events.length;
  const success = history.events.filter((event) => event.success).length;
  return {
    total,
    success,
    successRate: total > 0 ? Number((success / total).toFixed(2)) : 0,
  };
}
