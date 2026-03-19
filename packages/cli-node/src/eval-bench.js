import { readFileSync } from 'node:fs';
import { analyzeErrorDetailed, analyzeFixDetailed } from './engine.js';

function loadCorpus(filePath) {
  const raw = readFileSync(filePath, 'utf8');
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error('Eval corpus must be a JSON array.');
  }
  return parsed;
}

function scoreCase(output, expected = []) {
  if (!Array.isArray(expected) || expected.length === 0) return { score: 1, hits: [] };
  const lower = String(output || '').toLowerCase();
  let matched = 0;
  const hits = [];
  for (const token of expected) {
    const t = String(token).toLowerCase();
    if (lower.includes(t)) {
      matched += 1;
      hits.push(token);
    }
  }
  return {
    score: matched / expected.length,
    hits,
  };
}

export async function runEvalBench({ corpusFile, mode = 'analyze', options = {}, variants = [] }) {
  const corpus = loadCorpus(corpusFile);
  const testVariants = variants.length ? variants : [{ name: 'default', options: {} }];
  const variantResults = [];

  for (const variant of testVariants) {
    const runs = [];
    for (const item of corpus) {
      const input = String(item.error || item.input || '');
      const expectations = Array.isArray(item.expectContains) ? item.expectContains : [];
      const mergedOptions = { ...options, ...(variant.options || {}) };
      const result = mode === 'fix'
        ? await analyzeFixDetailed(input, mergedOptions)
        : await analyzeErrorDetailed(input, mergedOptions);
      const scoring = scoreCase(result.raw, expectations);
      runs.push({
        id: item.id || input.slice(0, 40),
        score: Number(scoring.score.toFixed(2)),
        expected: expectations,
        hits: scoring.hits,
      });
    }

    const mean = runs.length
      ? runs.reduce((sum, run) => sum + run.score, 0) / runs.length
      : 0;

    variantResults.push({
      name: variant.name,
      score: Number(mean.toFixed(3)),
      runs,
    });
  }

  variantResults.sort((a, b) => b.score - a.score);
  return {
    mode,
    corpusSize: corpus.length,
    variants: variantResults,
    winner: variantResults[0] || null,
  };
}
