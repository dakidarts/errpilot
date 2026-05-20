import * as vscode from 'vscode';

interface TelemetryMetric {
  id: string;
  label: string;
  value: number;
  unit: string;
  trend: 'up' | 'down' | 'stable';
  category: 'usage' | 'performance' | 'errors' | 'ai';
}

interface TelemetryEvent {
  timestamp: string;
  type: string;
  details: string;
}

const METRIC_HISTORY_KEY = 'errpilot.telemetryHistory';
const EVENT_HISTORY_KEY = 'errpilot.eventHistory';
const MAX_HISTORY = 100;

function getMetricHistory(context: vscode.ExtensionContext): Record<string, number[]> {
  return context.globalState.get<Record<string, number[]>>(METRIC_HISTORY_KEY, {});
}

function updateMetricHistory(context: vscode.ExtensionContext, id: string, value: number): void {
  const history = getMetricHistory(context);
  if (!history[id]) {
    history[id] = [];
  }
  history[id].push(value);
  if (history[id].length > MAX_HISTORY) {
    history[id] = history[id].slice(-MAX_HISTORY);
  }
  void context.globalState.update(METRIC_HISTORY_KEY, history);
}

function getEventHistory(context: vscode.ExtensionContext): TelemetryEvent[] {
  return context.globalState.get<TelemetryEvent[]>(EVENT_HISTORY_KEY, []);
}

function addEvent(context: vscode.ExtensionContext, type: string, details: string): void {
  const history = getEventHistory(context);
  history.unshift({
    timestamp: new Date().toISOString(),
    type,
    details,
  });
  if (history.length > MAX_HISTORY) {
    history.pop();
  }
  void context.globalState.update(EVENT_HISTORY_KEY, history);
}

function getTrend(history: number[]): 'up' | 'down' | 'stable' {
  if (history.length < 2) return 'stable';
  const recent = history.slice(-5);
  const avg = recent.reduce((a, b) => a + b, 0) / recent.length;
  const prev = history[history.length - 6] ?? avg;
  const change = ((avg - prev) / (prev || 1)) * 100;
  if (change > 5) return 'up';
  if (change < -5) return 'down';
  return 'stable';
}

export function collectMetrics(context: vscode.ExtensionContext): TelemetryMetric[] {
  const history = getMetricHistory(context);

  const commandsExecuted = context.globalState.get<number>('errpilot.commandsExecuted', 0);
  const analysesRun = context.globalState.get<number>('errpilot.analysesRun', 0);
  const fixesApplied = context.globalState.get<number>('errpilot.fixesApplied', 0);
  const errorsCaught = context.globalState.get<number>('errpilot.errorsCaught', 0);
  const avgResponseTime = context.globalState.get<number>('errpilot.avgResponseTime', 0);
  const totalTokens = context.globalState.get<number>('errpilot.totalTokens', 0);
  const sessionsToday = context.globalState.get<number>('errpilot.sessionsToday', 0);
  const uptime = context.globalState.get<number>('errpilot.uptime', 0);

  const metrics: TelemetryMetric[] = [
    {
      id: 'commandsExecuted',
      label: 'Commands Executed',
      value: commandsExecuted,
      unit: 'total',
      trend: getTrend(history['commandsExecuted'] || []),
      category: 'usage',
    },
    {
      id: 'analysesRun',
      label: 'Analyses Run',
      value: analysesRun,
      unit: 'total',
      trend: getTrend(history['analysesRun'] || []),
      category: 'usage',
    },
    {
      id: 'fixesApplied',
      label: 'Fixes Applied',
      value: fixesApplied,
      unit: 'total',
      trend: getTrend(history['fixesApplied'] || []),
      category: 'usage',
    },
    {
      id: 'errorsCaught',
      label: 'Errors Caught',
      value: errorsCaught,
      unit: 'total',
      trend: getTrend(history['errorsCaught'] || []),
      category: 'errors',
    },
    {
      id: 'avgResponseTime',
      label: 'Avg Response Time',
      value: avgResponseTime,
      unit: 'ms',
      trend: getTrend(history['avgResponseTime'] || []),
      category: 'performance',
    },
    {
      id: 'totalTokens',
      label: 'Total Tokens',
      value: totalTokens,
      unit: 'tokens',
      trend: getTrend(history['totalTokens'] || []),
      category: 'ai',
    },
    {
      id: 'sessionsToday',
      label: 'Sessions Today',
      value: sessionsToday,
      unit: 'sessions',
      trend: getTrend(history['sessionsToday'] || []),
      category: 'usage',
    },
    {
      id: 'uptime',
      label: 'Uptime',
      value: uptime,
      unit: 'minutes',
      trend: 'stable',
      category: 'performance',
    },
  ];

  for (const metric of metrics) {
    updateMetricHistory(context, metric.id, metric.value);
  }

  return metrics;
}

export function recordEvent(context: vscode.ExtensionContext, type: string, details: string): void {
  addEvent(context, type, details);
}

export function incrementMetric(context: vscode.ExtensionContext, key: string, value = 1): void {
  const current = context.globalState.get<number>(`errpilot.${key}`, 0);
  void context.globalState.update(`errpilot.${key}`, current + value);
}

export async function showTelemetryDashboard(context: vscode.ExtensionContext): Promise<void> {
  const metrics = collectMetrics(context);
  const events = getEventHistory(context);

  const categories = ['usage', 'performance', 'errors', 'ai'] as const;

  const categoryItems: Array<{ label: string; description: string; category: string }> = categories.map((cat) => {
    const catMetrics = metrics.filter((m) => m.category === cat);
    return {
      label: `$(graph) ${cat.charAt(0).toUpperCase() + cat.slice(1)}`,
      description: `${catMetrics.length} metrics`,
      category: cat,
    };
  });

  categoryItems.push({
    label: '$(list-flat) Show All Metrics',
    description: `${metrics.length} metrics total`,
    category: 'all',
  });

  categoryItems.push({
    label: '$(history) Event History',
    description: `${events.length} events`,
    category: 'events',
  });

  const selectedCategory = await vscode.window.showQuickPick(categoryItems, {
    placeHolder: 'Browse telemetry metrics',
  });

  if (!selectedCategory) return;

  if (selectedCategory.category === 'events') {
    await showEventHistory(events);
    return;
  }

  const filtered =
    selectedCategory.category === 'all'
      ? metrics
      : metrics.filter((m) => m.category === selectedCategory.category);

  const metricItems = filtered.map((m) => {
    const trendIcon = m.trend === 'up' ? '$(arrow-up)' : m.trend === 'down' ? '$(arrow-down)' : '$(dash)';
    return {
      label: `${trendIcon} ${m.label}`,
      description: `${m.value} ${m.unit}`,
      detail: `Category: ${m.category}`,
      metric: m,
    };
  });

  const selectedMetric = await vscode.window.showQuickPick(metricItems, {
    placeHolder: `${selectedCategory.category === 'all' ? 'All' : selectedCategory.category} metrics`,
  });

  if (selectedMetric) {
    await showMetricDetails(selectedMetric.metric, context);
  }
}

async function showEventHistory(events: TelemetryEvent[]): Promise<void> {
  if (events.length === 0) {
    void vscode.window.showInformationMessage('No events recorded.');
    return;
  }

  const eventItems = events.slice(0, 50).map((e) => ({
    label: `$(history) ${e.type}`,
    description: new Date(e.timestamp).toLocaleString(),
    detail: e.details,
  }));

  await vscode.window.showQuickPick(eventItems, {
    placeHolder: `Recent events (${events.length} total)`,
  });
}

async function showMetricDetails(metric: TelemetryMetric, context: vscode.ExtensionContext): Promise<void> {
  const history = getMetricHistory(context);
  const metricHistory = history[metric.id] || [];

  const stats = metricHistory.length > 0
    ? {
        min: Math.min(...metricHistory),
        max: Math.max(...metricHistory),
        avg: metricHistory.reduce((a, b) => a + b, 0) / metricHistory.length,
        samples: metricHistory.length,
      }
    : null;

  const message = stats
    ? `${metric.label}: ${metric.value} ${metric.unit}\n\nMin: ${stats.min.toFixed(2)}\nMax: ${stats.max.toFixed(2)}\nAvg: ${stats.avg.toFixed(2)}\nSamples: ${stats.samples}`
    : `${metric.label}: ${metric.value} ${metric.unit}\n\nNo history available.`;

  const actions = ['Reset Metric', 'Copy Value'];
  const action = await vscode.window.showInformationMessage(message, ...actions);

  if (action === 'Reset Metric') {
    void context.globalState.update(`errpilot.${metric.id}`, 0);
    void vscode.window.showInformationMessage(`Metric "${metric.label}" reset.`);
  } else if (action === 'Copy Value') {
    await vscode.env.clipboard.writeText(`${metric.value}`);
    void vscode.window.showInformationMessage('Value copied to clipboard.');
  }
}

export function resetAllMetrics(context: vscode.ExtensionContext): void {
  const keys = [
    'commandsExecuted',
    'analysesRun',
    'fixesApplied',
    'errorsCaught',
    'avgResponseTime',
    'totalTokens',
    'sessionsToday',
    'uptime',
  ];

  for (const key of keys) {
    void context.globalState.update(`errpilot.${key}`, 0);
  }

  void context.globalState.update(METRIC_HISTORY_KEY, {});
  void context.globalState.update(EVENT_HISTORY_KEY, []);

  void vscode.window.showInformationMessage('All metrics reset.');
}
