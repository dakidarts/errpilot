import * as vscode from 'vscode';

export interface ProviderComparison {
  id: string;
  timestamp: number;
  errorText: string;
  providerA: string;
  modelA: string;
  providerB: string;
  modelB: string;
  resultA: ProviderResult;
  resultB: ProviderResult;
  winner: 'A' | 'B' | 'tie' | null;
}

export interface ProviderResult {
  provider: string;
  model: string;
  diffSize: number;
  filesChanged: number;
  safetyScore: number;
  confidenceScore: number;
  policyViolations: number;
  generationTimeMs: number;
  success: boolean;
  diff: string | null;
}

const COMPARISONS_KEY = 'errpilot.providerComparisons';

export function getProviderComparisons(): ProviderComparison[] {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  return cfg.get<ProviderComparison[]>('providerComparisons') || [];
}

export async function recordProviderComparison(comparison: ProviderComparison): Promise<void> {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const history = cfg.get<ProviderComparison[]>('providerComparisons') || [];
  history.unshift(comparison);
  const maxEntries = 50;
  if (history.length > maxEntries) {
    history.length = maxEntries;
  }
  await cfg.update('providerComparisons', history, vscode.ConfigurationTarget.Global);
}

export async function runProviderComparison(): Promise<void> {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const currentProvider = cfg.get<string>('provider') || 'openai';
  const currentModel = cfg.get<string>('model') || 'gpt-4';

  const providerList = await vscode.window.showInputBox({
    prompt: 'Compare providers (comma-separated)',
    placeHolder: `e.g., openai,anthropic (current: ${currentProvider})`,
  });
  if (!providerList) return;

  const providers = providerList.split(',').map((p) => p.trim()).filter(Boolean);
  if (providers.length < 2) {
    void vscode.window.showWarningMessage('Please specify at least 2 providers to compare.');
    return;
  }

  const errorText = await vscode.window.showInputBox({
    prompt: 'Error text to test',
    placeHolder: 'e.g., TypeError: cannot read property of null',
  });
  if (!errorText) return;

  void vscode.window.showInformationMessage(`Comparing ${providers.length} providers...`);

  const results: ProviderResult[] = [];

  for (const provider of providers) {
    const start = Date.now();
    try {
      const result = await (globalThis as any).analyzeErrorDetailed?.(errorText, {
        provider,
        model: currentModel,
        noSpinner: true,
        highlight: false,
      });

      results.push({
        provider,
        model: currentModel,
        diffSize: result?.diff?.split('\n').length || 0,
        filesChanged: result?.diffFiles?.length || 0,
        safetyScore: result?.safetyScore || 0,
        confidenceScore: result?.confidence || 0,
        policyViolations: result?.policyViolations || 0,
        generationTimeMs: Date.now() - start,
        success: true,
        diff: result?.diff || null,
      });
    } catch {
      results.push({
        provider,
        model: currentModel,
        diffSize: 0,
        filesChanged: 0,
        safetyScore: 0,
        confidenceScore: 0,
        policyViolations: 0,
        generationTimeMs: Date.now() - start,
        success: false,
        diff: null,
      });
    }
  }

  const comparison: ProviderComparison = {
    id: `comparison-${Date.now()}`,
    timestamp: Date.now(),
    errorText,
    providerA: results[0]?.provider || '',
    modelA: results[0]?.model || '',
    providerB: results[1]?.provider || '',
    modelB: results[1]?.model || '',
    resultA: results[0] || ({} as ProviderResult),
    resultB: results[1] || ({} as ProviderResult),
    winner: null,
  };

  await recordProviderComparison(comparison);
  await showComparisonResults(comparison, results);
}

async function showComparisonResults(
  comparison: ProviderComparison,
  results: ProviderResult[]
): Promise<void> {
  if (results.length < 2) {
    void vscode.window.showErrorMessage('Not enough results to compare.');
    return;
  }

  const [a, b] = results;

  const scoreA = (a.safetyScore + a.confidenceScore) / 2;
  const scoreB = (b.safetyScore + b.confidenceScore) / 2;
  const winner = scoreA > scoreB ? 'A' : scoreB > scoreA ? 'B' : 'tie';

  const content = [
    `# Provider Comparison`,
    '',
    `**Error:** ${comparison.errorText.substring(0, 100)}${comparison.errorText.length > 100 ? '...' : ''}`,
    `**Date:** ${new Date(comparison.timestamp).toLocaleString()}`,
    '',
    `## Winner: ${winner === 'tie' ? 'Tie' : winner === 'A' ? a.provider : b.provider}`,
    '',
    '| Metric | ${a.provider} | ${b.provider} |',
    '|--------|---------|---------|',
    '| **Success** | ' + (a.success ? 'Yes' : 'No') + ' | ' + (b.success ? 'Yes' : 'No') + ' |',
    '| **Generation Time** | ${a.generationTimeMs}ms | ${b.generationTimeMs}ms |',
    '| **Diff Size** | ${a.diffSize} lines | ${b.diffSize} lines |',
    '| **Files Changed** | ${a.filesChanged} | ${b.filesChanged} |',
    '| **Safety Score** | ${Math.round(a.safetyScore * 100)}% | ${Math.round(b.safetyScore * 100)}% |',
    '| **Confidence** | ${Math.round(a.confidenceScore * 100)}% | ${Math.round(b.confidenceScore * 100)}% |',
    '| **Policy Violations** | ${a.policyViolations} | ${b.policyViolations} |',
    '| **Combined Score** | ${Math.round(scoreA * 100)}% | ${Math.round(scoreB * 100)}% |',
    '',
    '## Analysis',
    '',
    `- ${a.provider} was ${a.generationTimeMs < b.generationTimeMs ? 'faster' : 'slower'} (${a.generationTimeMs}ms vs ${b.generationTimeMs}ms)`,
    `- ${a.provider} produced ${a.diffSize < b.diffSize ? 'smaller' : 'larger'} diff (${a.diffSize} vs ${b.diffSize} lines)`,
    `- ${a.policyViolations === b.policyViolations ? 'Both had same policy violations' : a.policyViolations < b.policyViolations ? `${a.provider} had fewer policy violations` : `${b.provider} had fewer policy violations`}`,
  ].join('\n');

  const doc = await vscode.workspace.openTextDocument({
    content,
    language: 'markdown',
  });

  await vscode.window.showTextDocument(doc, { preview: true });
}

export async function showProviderComparisons(): Promise<void> {
  const comparisons = getProviderComparisons();

  if (comparisons.length === 0) {
    void vscode.window.showInformationMessage('No provider comparisons yet. Run a comparison first.');
    return;
  }

  const items = comparisons.map((c) => ({
    label: `$(graph) ${c.providerA} vs ${c.providerB}`,
    description: new Date(c.timestamp).toLocaleString(),
    detail: c.errorText.substring(0, 80),
    comparison: c,
  }));

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: `Select a comparison (${comparisons.length} total)`,
  });

  if (selected) {
    const content = [
      `# ${selected.comparison.providerA} vs ${selected.comparison.providerB}`,
      '',
      `**Error:** ${selected.comparison.errorText}`,
      `**Date:** ${new Date(selected.comparison.timestamp).toLocaleString()}`,
      '',
      `## ${selected.comparison.providerA}`,
      `- Safety: ${Math.round(selected.comparison.resultA.safetyScore * 100)}%`,
      `- Confidence: ${Math.round(selected.comparison.resultA.confidenceScore * 100)}%`,
      `- Time: ${selected.comparison.resultA.generationTimeMs}ms`,
      `- Success: ${selected.comparison.resultA.success ? 'Yes' : 'No'}`,
      '',
      `## ${selected.comparison.providerB}`,
      `- Safety: ${Math.round(selected.comparison.resultB.safetyScore * 100)}%`,
      `- Confidence: ${Math.round(selected.comparison.resultB.confidenceScore * 100)}%`,
      `- Time: ${selected.comparison.resultB.generationTimeMs}ms`,
      `- Success: ${selected.comparison.resultB.success ? 'Yes' : 'No'}`,
    ].join('\n');

    const doc = await vscode.workspace.openTextDocument({
      content,
      language: 'markdown',
    });

    await vscode.window.showTextDocument(doc, { preview: true });
  }
}

export async function clearProviderComparisons(): Promise<void> {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  await cfg.update('providerComparisons', [], vscode.ConfigurationTarget.Global);
  void vscode.window.showInformationMessage('Provider comparisons cleared.');
}
