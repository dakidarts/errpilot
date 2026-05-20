import * as vscode from 'vscode';

export interface PerformanceMetric {
  name: string;
  duration: number;
  timestamp: number;
  metadata?: Record<string, unknown>;
}

export interface ExtensionMetrics {
  activationTime: number | null;
  commandExecutions: Map<string, number[]>;
  memoryUsage: number[];
  errors: Array<{ message: string; timestamp: number; stack?: string }>;
  totalCommands: number;
  averageCommandTime: number;
  slowestCommands: Array<{ name: string; avgTime: number }>;
}

const metrics: ExtensionMetrics = {
  activationTime: null,
  commandExecutions: new Map(),
  memoryUsage: [],
  errors: [],
  totalCommands: 0,
  averageCommandTime: 0,
  slowestCommands: [],
};

let activationStartTime = Date.now();
let outputChannel: vscode.OutputChannel | null = null;

export function initPerformanceMonitoring(channel: vscode.OutputChannel) {
  outputChannel = channel;
  activationStartTime = Date.now();
  recordMemoryUsage();

  // Record memory usage every 30 seconds
  const interval = setInterval(() => {
    recordMemoryUsage();
  }, 30000);

  return {
    dispose: () => {
      clearInterval(interval);
    },
  };
}

export function setActivationTime() {
  metrics.activationTime = Date.now() - activationStartTime;
  outputChannel?.appendLine(`[ErrPilot] Activation time: ${metrics.activationTime}ms`);
}

function recordMemoryUsage() {
  if (typeof process !== 'undefined' && process.memoryUsage) {
    const mem = process.memoryUsage();
    metrics.memoryUsage.push({
      timestamp: Date.now(),
      rss: mem.rss,
      heapUsed: mem.heapUsed,
      heapTotal: mem.heapTotal,
    } as any);

    // Keep only last 100 samples
    if (metrics.memoryUsage.length > 100) {
      metrics.memoryUsage.shift();
    }
  }
}

export async function measureCommand<T>(commandName: string, fn: () => Promise<T>): Promise<T> {
  const start = Date.now();
  try {
    const result = await fn();
    const duration = Date.now() - start;

    if (!metrics.commandExecutions.has(commandName)) {
      metrics.commandExecutions.set(commandName, []);
    }
    metrics.commandExecutions.get(commandName)!.push(duration);
    metrics.totalCommands++;

    updateAverages();

    if (duration > 5000) {
      outputChannel?.appendLine(`[ErrPilot] Slow command: ${commandName} took ${duration}ms`);
    }

    return result;
  } catch (error) {
    const duration = Date.now() - start;
    metrics.errors.push({
      message: error instanceof Error ? error.message : String(error),
      timestamp: Date.now(),
      stack: error instanceof Error ? error.stack : undefined,
    });
    outputChannel?.appendLine(`[ErrPilot] Command error: ${commandName} - ${error instanceof Error ? error.message : String(error)}`);
    throw error;
  }
}

function updateAverages() {
  let totalTime = 0;
  let totalExecutions = 0;
  const commandAverages: Array<{ name: string; avgTime: number }> = [];

  for (const [name, durations] of metrics.commandExecutions.entries()) {
    const avg = durations.reduce((a, b) => a + b, 0) / durations.length;
    commandAverages.push({ name, avgTime: Math.round(avg) });
    totalTime += durations.reduce((a, b) => a + b, 0);
    totalExecutions += durations.length;
  }

  metrics.averageCommandTime = totalExecutions > 0 ? Math.round(totalTime / totalExecutions) : 0;
  metrics.slowestCommands = commandAverages
    .sort((a, b) => b.avgTime - a.avgTime)
    .slice(0, 5);
}

export function getMetricsSnapshot(): ExtensionMetrics {
  return {
    ...metrics,
    commandExecutions: new Map(metrics.commandExecutions),
  };
}

export function getMetricsSummary(): string {
  const lines = [
    '## ErrPilot Performance Metrics',
    '',
    `**Activation Time:** ${metrics.activationTime ? `${metrics.activationTime}ms` : 'Not measured'}`,
    `**Total Commands Executed:** ${metrics.totalCommands}`,
    `**Average Command Time:** ${metrics.averageCommandTime}ms`,
    '',
    '### Slowest Commands',
    '',
    '| Command | Avg Time (ms) |',
    '|---------|---------------|',
  ];

  for (const cmd of metrics.slowestCommands) {
    lines.push(`| ${cmd.name} | ${cmd.avgTime} |`);
  }

  lines.push('', '### Memory Usage', '');

  if (metrics.memoryUsage.length > 0) {
    const latest = metrics.memoryUsage[metrics.memoryUsage.length - 1] as any;
    lines.push(
      `- **RSS:** ${(latest.rss / 1024 / 1024).toFixed(2)} MB`,
      `- **Heap Used:** ${(latest.heapUsed / 1024 / 1024).toFixed(2)} MB`,
      `- **Heap Total:** ${(latest.heapTotal / 1024 / 1024).toFixed(2)} MB`,
      `- **Samples:** ${metrics.memoryUsage.length}`
    );
  } else {
    lines.push('- No memory samples collected');
  }

  if (metrics.errors.length > 0) {
    lines.push('', '### Recent Errors', '');
    for (const err of metrics.errors.slice(-5)) {
      lines.push(`- ${new Date(err.timestamp).toISOString()}: ${err.message}`);
    }
  }

  return lines.join('\n');
}

export async function showMetricsPanel() {
  const summary = getMetricsSummary();
  const doc = await vscode.workspace.openTextDocument({
    content: summary,
    language: 'markdown',
  });
  await vscode.window.showTextDocument(doc, { preview: true });
}

export function clearMetrics() {
  metrics.commandExecutions.clear();
  metrics.memoryUsage.length = 0;
  metrics.errors.length = 0;
  metrics.totalCommands = 0;
  metrics.averageCommandTime = 0;
  metrics.slowestCommands = [];
  outputChannel?.appendLine('[ErrPilot] Metrics cleared.');
}
