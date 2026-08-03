import * as vscode from 'vscode';

function extractSignature(text: string): { signature: string; location?: { file?: string; line?: number } } {
  if (!text) return { signature: '' };
  const match = text.match(/Error Detected:\s*([^\n]+)/i);
  const signature = match ? match[1].trim() : '';
  const where = text.match(/Where:\s*([^\n]+)/i) || text.match(/Location:\s*([^\n]+)/i);
  let file: string | undefined;
  let line: number | undefined;
  if (where) {
    const lineMatch = where[1].match(/(\d+)/);
    if (lineMatch) line = Number(lineMatch[1]);
    const fileMatch = where[1].match(/([A-Za-z0-9_./-]+\.[A-Za-z0-9]+)/);
    if (fileMatch) file = fileMatch[1];
  }
  const generic = !signature ? text.match(/(TypeError|ReferenceError|SyntaxError|NullPointerException|IndexError|KeyError|ValueError|panic:|Segmentation fault)/i) : null;
  return { signature: signature || (generic ? generic[1] : ''), location: { file, line } };
}

export interface ErrorCluster {
  id: string;
  signature: string;
  count: number;
  firstSeen: string;
  lastSeen: string;
  languages: string[];
  files: string[];
  samples: string[];
  fixApplied: boolean;
  fixSuccessful: boolean | null;
}

export interface ErrorClusterReport {
  timestamp: string;
  totalErrors: number;
  totalClusters: number;
  clusters: ErrorCluster[];
  topLanguages: Array<{ language: string; count: number }>;
  topFiles: Array<{ file: string; count: number }>;
}

const CLUSTERS_KEY = 'errpilot.errorClusters';

export function getErrorClusters(): ErrorCluster[] {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  return cfg.get<ErrorCluster[]>('errorClusters') || [];
}

export async function recordErrorCluster(
  errorText: string,
  language: string,
  filePath: string,
  fixApplied: boolean = false,
  fixSuccessful: boolean | null = null
): Promise<void> {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  const clusters = cfg.get<ErrorCluster[]>('errorClusters') || [];
  const sig = extractSignature(errorText);

  const existing = clusters.find((c) => c.signature === sig.signature);
  if (existing) {
    existing.count++;
    existing.lastSeen = new Date().toISOString();
    if (!existing.languages.includes(language)) existing.languages.push(language);
    if (!existing.files.includes(filePath)) existing.files.push(filePath);
    if (existing.samples.length < 5) {
      existing.samples.push(errorText.substring(0, 200));
    }
    if (fixApplied) existing.fixApplied = true;
    if (fixSuccessful !== null) existing.fixSuccessful = fixSuccessful;
  } else {
    clusters.push({
      id: `cluster-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      signature: sig.signature,
      count: 1,
      firstSeen: new Date().toISOString(),
      lastSeen: new Date().toISOString(),
      languages: language ? [language] : [],
      files: filePath ? [filePath] : [],
      samples: [errorText.substring(0, 200)],
      fixApplied,
      fixSuccessful,
    });
  }

  const maxClusters = 200;
  if (clusters.length > maxClusters) {
    clusters.sort((a, b) => b.count - a.count);
    clusters.length = maxClusters;
  }

  await cfg.update('errorClusters', clusters, vscode.ConfigurationTarget.Global);
}

export function getErrorClusterReport(): ErrorClusterReport {
  const clusters = getErrorClusters();

  const languageCounts: Record<string, number> = {};
  const fileCounts: Record<string, number> = {};

  for (const cluster of clusters) {
    for (const lang of cluster.languages) {
      languageCounts[lang] = (languageCounts[lang] || 0) + cluster.count;
    }
    for (const file of cluster.files) {
      fileCounts[file] = (fileCounts[file] || 0) + cluster.count;
    }
  }

  const topLanguages = Object.entries(languageCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([language, count]) => ({ language, count }));

  const topFiles = Object.entries(fileCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([file, count]) => ({ file, count }));

  const totalErrors = clusters.reduce((sum, c) => sum + c.count, 0);

  return {
    timestamp: new Date().toISOString(),
    totalErrors,
    totalClusters: clusters.length,
    clusters: clusters.sort((a, b) => b.count - a.count),
    topLanguages,
    topFiles,
  };
}

export async function showErrorClusters(): Promise<void> {
  const report = getErrorClusterReport();

  if (report.totalClusters === 0) {
    void vscode.window.showInformationMessage('No error clusters recorded yet.');
    return;
  }

  const content = [
    `# Error Cluster Analysis`,
    '',
    `**Total Errors:** ${report.totalErrors}`,
    `**Unique Clusters:** ${report.totalClusters}`,
    `**Date:** ${new Date(report.timestamp).toLocaleString()}`,
    '',
    '## Top Languages',
    '',
    ...report.topLanguages.map((l) => `- **${l.language}**: ${l.count} errors`),
    '',
    '## Top Files',
    '',
    ...report.topFiles.map((f) => `- **${f.file}**: ${f.count} errors`),
    '',
    '## Error Clusters (by frequency)',
    '',
    ...report.clusters.slice(0, 20).map((c, i) => {
      const fixStatus = c.fixApplied
        ? c.fixSuccessful
          ? '✅ Fixed'
          : '❌ Fix failed'
        : '⚠️ No fix applied';
      return [
        `### ${i + 1}. ${c.signature}`,
        `- **Count:** ${c.count}`,
        `- **Languages:** ${c.languages.join(', ') || 'unknown'}`,
        `- **Files:** ${c.files.join(', ') || 'unknown'}`,
        `- **First Seen:** ${new Date(c.firstSeen).toLocaleString()}`,
        `- **Last Seen:** ${new Date(c.lastSeen).toLocaleString()}`,
        `- **Status:** ${fixStatus}`,
        `- **Sample:** ${c.samples[0]?.substring(0, 100) || 'N/A'}`,
        '',
      ];
    }).flat(),
  ].join('\n');

  const doc = await vscode.workspace.openTextDocument({
    content,
    language: 'markdown',
  });

  await vscode.window.showTextDocument(doc, { preview: true });
}

export async function clearErrorClusters(): Promise<void> {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  await cfg.update('errorClusters', [], vscode.ConfigurationTarget.Global);
  void vscode.window.showInformationMessage('Error clusters cleared.');
}
