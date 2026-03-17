/**
 * Simple confidence scoring for LLM responses.
 */

const LOW_CONFIDENCE_PATTERNS = [
  /\bnot sure\b/i,
  /\bunsure\b/i,
  /\bmaybe\b/i,
  /\bpossibly\b/i,
  /\bcould be\b/i,
  /\bmight be\b/i,
  /\bunclear\b/i,
  /\bcan't tell\b/i,
  /\bcannot tell\b/i,
  /\binsufficient\b/i,
  /\bno context\b/i,
  /\blimited context\b/i,
  /\bambiguous\b/i,
];

export function estimateConfidence(responseText) {
  if (!responseText) {
    return { score: 0.1, level: 'low' };
  }

  let score = 0.8;
  const lowered = responseText.toLowerCase();

  for (const pattern of LOW_CONFIDENCE_PATTERNS) {
    if (pattern.test(lowered)) {
      score -= 0.12;
    }
  }

  if (responseText.length < 200) {
    score -= 0.08;
  }

  score = Math.max(0.05, Math.min(0.95, score));
  const level = score >= 0.7 ? 'high' : score >= 0.45 ? 'medium' : 'low';
  return { score: Number(score.toFixed(2)), level };
}

export function buildSearchSuggestion(errorText, detection) {
  const base = errorText
    .replace(/[\r\n]+/g, ' ')
    .replace(/[^\w\s:-]/g, ' ')
    .replace(/\b\d+\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = base.split(' ').filter(w => w.length > 2).slice(0, 8).join(' ');
  const lang = detection?.language && detection.language !== 'unknown' ? detection.language : null;
  return lang ? `${tokens} ${lang} error` : tokens;
}
