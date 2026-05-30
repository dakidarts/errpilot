function coerceFiniteNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value);
    if (!isNaN(parsed) && Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function normalizeUsage(usage) {
  if (!usage || typeof usage !== 'object') return undefined;
  const promptTokens = coerceFiniteNumber(usage.promptTokens);
  const completionTokens = coerceFiniteNumber(usage.completionTokens);
  const totalTokens = coerceFiniteNumber(usage.totalTokens);
  if (promptTokens === undefined && completionTokens === undefined && totalTokens === undefined) {
    return undefined;
  }
  return {
    ...(promptTokens !== undefined ? { promptTokens } : {}),
    ...(completionTokens !== undefined ? { completionTokens } : {}),
    ...(totalTokens !== undefined ? { totalTokens } : {}),
  };
}

function normalizePerformance(performance) {
  if (!performance || typeof performance !== 'object') return undefined;
  const tokensPerSecond = coerceFiniteNumber(performance.tokensPerSecond);
  if (tokensPerSecond === undefined) return undefined;
  return { tokensPerSecond };
}

export function validateAndNormalizeProviderResponse(response) {
  if (typeof response === 'string') {
    if (!response.trim()) {
      throw new Error('Provider contract violation: response text is empty.');
    }
    return { text: response, stats: {} };
  }
  if (!response || typeof response !== 'object') {
    throw new Error('Provider contract violation: response must be a string or object.');
  }

  const textCandidate = response.text || response.content || response.message?.content || '';
  const text = typeof textCandidate === 'string' ? textCandidate : String(textCandidate);
  if (!text.trim()) {
    throw new Error('Provider contract violation: response text is empty.');
  }

  const statsIn = response.stats && typeof response.stats === 'object' ? response.stats : {};
  const usage = normalizeUsage(statsIn.usage);
  const performance = normalizePerformance(statsIn.performance);
  return {
    text,
    stats: {
      ...(usage ? { usage } : {}),
      ...(performance ? { performance } : {}),
    },
  };
}
