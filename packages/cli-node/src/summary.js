/**
 * Summarize batch analysis results.
 */

/**
 * Increment a count map.
 * @param {object} map
 * @param {string} key
 */
function bump(map, key) {
  if (!key) return;
  map[key] = (map[key] || 0) + 1;
}

/**
 * Summarize analyses.
 * @param {Array<{ meta: object, sections: object, location?: object }>} items
 * @returns {object}
 */
export function summarizeAnalyses(items) {
  const byLanguage = {};
  const byErrorType = {};
  const byFile = {};

  for (const item of items) {
    if (item.meta?.language) bump(byLanguage, item.meta.language);

    const errorDetected = item.sections?.error_detected || '';
    const errorType = errorDetected.split('\n')[0].trim();
    if (errorType) bump(byErrorType, errorType);

    const file = item.location?.file;
    if (file) bump(byFile, file);
  }

  const top = (map, limit = 5) => Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([key, count]) => ({ key, count }));

  return {
    total: items.length,
    byLanguage,
    byErrorType,
    byFile,
    topLanguages: top(byLanguage),
    topErrorTypes: top(byErrorType),
    topFiles: top(byFile),
  };
}
