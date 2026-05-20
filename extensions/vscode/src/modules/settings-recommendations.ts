import * as vscode from 'vscode';

export interface SettingRecommendation {
  key: string;
  currentValue: unknown;
  recommendedValue: unknown;
  reason: string;
  impact: 'low' | 'medium' | 'high';
}

export interface UsagePattern {
  totalRuns: number;
  analyzeRuns: number;
  fixRuns: number;
  averageResponseTime: number;
  errorRate: number;
  providerUsage: Record<string, number>;
  mostUsedFeatures: string[];
  workspaceSize: 'small' | 'medium' | 'large';
}

export function analyzeUsagePatterns(): UsagePattern {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const folders = vscode.workspace.workspaceFolders || [];
  const totalFiles = folders.reduce((acc, folder) => acc + (folder.index + 1) * 100, 0);

  return {
    totalRuns: 0, // Would be tracked in real implementation
    analyzeRuns: 0,
    fixRuns: 0,
    averageResponseTime: 0,
    errorRate: 0,
    providerUsage: {},
    mostUsedFeatures: [],
    workspaceSize: totalFiles < 500 ? 'small' : totalFiles < 5000 ? 'medium' : 'large',
  };
}

export function generateRecommendations(usage: UsagePattern): SettingRecommendation[] {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const recommendations: SettingRecommendation[] = [];

  // Provider recommendations
  const provider = cfg.get('provider', '');
  if (!provider) {
    recommendations.push({
      key: 'errpilot.provider',
      currentValue: provider,
      recommendedValue: 'ollama',
      reason: 'No provider configured. Ollama is recommended for local development.',
      impact: 'high',
    });
  }

  // Cache recommendations based on workspace size
  const cacheEnabled = cfg.get('cache', true);
  if (usage.workspaceSize === 'large' && !cacheEnabled) {
    recommendations.push({
      key: 'errpilot.cache',
      currentValue: cacheEnabled,
      recommendedValue: true,
      reason: 'Large workspace detected. Enabling cache will significantly improve performance.',
      impact: 'high',
    });
  }

  // RAG recommendations
  const ragEnabled = cfg.get('ragEnabled', false);
  if (usage.workspaceSize === 'large' && !ragEnabled) {
    recommendations.push({
      key: 'errpilot.ragEnabled',
      currentValue: ragEnabled,
      recommendedValue: true,
      reason: 'Large workspace would benefit from RAG for better context awareness.',
      impact: 'medium',
    });
  }

  // Terminal capture recommendations
  const terminalCapture = cfg.get('terminalCapture', true);
  if (usage.fixRuns > 10 && !terminalCapture) {
    recommendations.push({
      key: 'errpilot.terminalCapture',
      currentValue: terminalCapture,
      recommendedValue: true,
      reason: 'Frequent fix usage detected. Terminal capture helps diagnose runtime errors.',
      impact: 'medium',
    });
  }

  // Self-heal recommendations
  const selfHealEnabled = cfg.get('selfHealEnabled', false);
  if (usage.fixRuns > 20 && !selfHealEnabled) {
    recommendations.push({
      key: 'errpilot.selfHealEnabled',
      currentValue: selfHealEnabled,
      recommendedValue: true,
      reason: 'High fix usage detected. Self-heal can automate the fix-validate loop.',
      impact: 'medium',
    });
  }

  // Telemetry recommendations
  const telemetry = cfg.get('telemetry', false);
  if (usage.totalRuns > 50 && !telemetry) {
    recommendations.push({
      key: 'errpilot.telemetry',
      currentValue: telemetry,
      recommendedValue: true,
      reason: 'High usage detected. Telemetry helps improve ErrPilot for everyone.',
      impact: 'low',
    });
  }

  // Pilot AI grouping recommendations
  const pilotAiGroupEnabled = cfg.get('pilotAiGroupEnabled', true);
  if (usage.workspaceSize === 'large' && !pilotAiGroupEnabled) {
    recommendations.push({
      key: 'errpilot.pilotAiGroupEnabled',
      currentValue: pilotAiGroupEnabled,
      recommendedValue: true,
      reason: 'Large workspace benefits from AI-powered incident grouping.',
      impact: 'medium',
    });
  }

  // Policy recommendations
  const policyEnabled = cfg.get('policyEnabled', true);
  if (usage.fixRuns > 5 && !policyEnabled) {
    recommendations.push({
      key: 'errpilot.policyEnabled',
      currentValue: policyEnabled,
      recommendedValue: true,
      reason: 'Frequent fixes detected. Policy checks ensure code quality and security.',
      impact: 'high',
    });
  }

  return recommendations;
}

export async function showSettingsRecommendations() {
  const usage = analyzeUsagePatterns();
  const recommendations = generateRecommendations(usage);

  if (recommendations.length === 0) {
    void vscode.window.showInformationMessage('Your ErrPilot configuration is already optimized!');
    return;
  }

  const items = recommendations.map((rec) => ({
    label: `$(lightbulb) ${rec.key}`,
    description: rec.reason,
    detail: `Current: ${rec.currentValue} → Recommended: ${rec.recommendedValue} [${rec.impact}]`,
    recommendation: rec,
  }));

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: `Found ${recommendations.length} recommendations`,
    matchOnDescription: true,
  });

  if (selected) {
    const { recommendation } = selected;
    const confirm = await vscode.window.showWarningMessage(
      `Apply recommendation for ${recommendation.key}?`,
      'Apply',
      'Cancel'
    );

    if (confirm === 'Apply') {
      await vscode.workspace.getConfiguration('errpilot').update(
        recommendation.key.split('.').pop()!,
        recommendation.recommendedValue,
        vscode.ConfigurationTarget.Global
      );
      void vscode.window.showInformationMessage(`Applied: ${recommendation.key}`);
    }
  }
}

export function getRecommendationsSummary(): string {
  const usage = analyzeUsagePatterns();
  const recommendations = generateRecommendations(usage);

  const lines = [
    '# ErrPilot Settings Recommendations',
    '',
    `**Workspace Size:** ${usage.workspaceSize}`,
    `**Total Recommendations:** ${recommendations.length}`,
    '',
  ];

  if (recommendations.length === 0) {
    lines.push('Your configuration is already optimized!');
  } else {
    lines.push(
      '| Setting | Impact | Recommendation |',
      '|---------|--------|----------------|'
    );

    for (const rec of recommendations) {
      lines.push(
        `| \`${rec.key}\` | ${rec.impact} | ${rec.reason} |`
      );
    }
  }

  return lines.join('\n');
}
