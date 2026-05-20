import * as vscode from 'vscode';

export interface DebugSnippet {
  id: string;
  name: string;
  description: string;
  language: string;
  body: string;
  tags: string[];
  category: 'error-handling' | 'logging' | 'testing' | 'performance' | 'debugging' | 'async';
}

const DEBUG_SNIPPETS: DebugSnippet[] = [
  {
    id: 'try-catch-error',
    name: 'Try-Catch with Error Logging',
    description: 'Standard try-catch block with comprehensive error logging',
    language: 'typescript',
    category: 'error-handling',
    tags: ['error', 'try-catch', 'logging'],
    body: `try {
  // Your code here
  \${0}
} catch (error) {
  console.error('[Error]', error instanceof Error ? error.message : String(error));
  console.error('[Stack]', error instanceof Error ? error.stack : 'N/A');
  throw error;
}`,
  },
  {
    id: 'async-error-handler',
    name: 'Async Error Handler',
    description: 'Async function with proper error handling',
    language: 'typescript',
    category: 'async',
    tags: ['async', 'await', 'error'],
    body: `async function \${1:functionName}(): Promise<\${2:returnType}> {
  try {
    const result = await \${3:asyncOperation}();
    return result;
  } catch (error) {
    console.error('[\${1:functionName}] Failed:', error);
    throw error;
  }
}`,
  },
  {
    id: 'performance-timer',
    name: 'Performance Timer',
    description: 'Measure execution time of a code block',
    language: 'typescript',
    category: 'performance',
    tags: ['performance', 'timing', 'benchmark'],
    body: `const start = performance.now();
try {
  \${0}// Your code here
} finally {
  const duration = performance.now() - start;
  console.log('[Performance] \${1:operation} took \${duration.toFixed(2)}ms');
}`,
  },
  {
    id: 'debug-log',
    name: 'Debug Log Statement',
    description: 'Conditional debug logging',
    language: 'typescript',
    category: 'logging',
    tags: ['debug', 'log', 'conditional'],
    body: `if (process.env.DEBUG === '\${1:module}') {
  console.debug('[\${1:module}]', \${2:value});
}`,
  },
  {
    id: 'error-boundary',
    name: 'Error Boundary Pattern',
    description: 'React-style error boundary for functions',
    language: 'typescript',
    category: 'error-handling',
    tags: ['error', 'boundary', 'fallback'],
    body: `function withErrorBoundary<T>(
  fn: () => T,
  fallback: T,
  onError?: (error: Error) => void
): T {
  try {
    return fn();
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    onError?.(err);
    console.error('[ErrorBoundary]', err.message);
    return fallback;
  }
}`,
  },
  {
    id: 'retry-pattern',
    name: 'Retry with Exponential Backoff',
    description: 'Retry failed operations with exponential backoff',
    language: 'typescript',
    category: 'async',
    tags: ['retry', 'backoff', 'resilience'],
    body: `async function withRetry<T>(
  fn: () => Promise<T>,
  options: { maxAttempts?: number; baseDelayMs?: number } = {}
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 3;
  const baseDelay = options.baseDelayMs ?? 1000;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      if (attempt === maxAttempts) throw error;
      const delay = baseDelay * Math.pow(2, attempt - 1);
      console.warn('[Retry] Attempt \${attempt} failed, retrying in \${delay}ms...');
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw new Error('Retry failed');
}`,
  },
  {
    id: 'test-mock',
    name: 'Test Mock Setup',
    description: 'Setup mocks for unit testing',
    language: 'typescript',
    category: 'testing',
    tags: ['test', 'mock', 'jest'],
    body: `describe('\${1:ModuleName}', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should \${2:expected behavior}', async () => {
    // Arrange
    const mock\${3:Dependency} = {
      \${4:method}: jest.fn().mockResolvedValue(\${5:value}),
    };

    // Act
    const result = await \${6:functionUnderTest}();

    // Assert
    expect(result).toEqual(\${7:expected});
    expect(mock\${3:Dependency}.\${4:method}).toHaveBeenCalledTimes(1);
  });
});`,
  },
  {
    id: 'console-table',
    name: 'Console Table Debug',
    description: 'Print data as a formatted table',
    language: 'typescript',
    category: 'debugging',
    tags: ['debug', 'table', 'format'],
    body: `function debugTable(data: Record<string, unknown>[], title = 'Debug Table') {
  console.log('\\n=== \${title} ===');
  console.table(data);
  console.log('==================\\n');
}

// Usage:
// debugTable([
//   { name: 'Item 1', value: 100, status: 'OK' },
//   { name: 'Item 2', value: 200, status: 'Failed' },
// ], 'Sample Data');`,
  },
  {
    id: 'memory-check',
    name: 'Memory Usage Check',
    description: 'Log current memory usage',
    language: 'typescript',
    category: 'performance',
    tags: ['memory', 'performance', 'monitoring'],
    body: `function logMemoryUsage(label = 'Memory') {
  const mem = process.memoryUsage();
  console.log('[\${label}]', {
    rss: \`\${(mem.rss / 1024 / 1024).toFixed(2)} MB\`,
    heapUsed: \`\${(mem.heapUsed / 1024 / 1024).toFixed(2)} MB\`,
    heapTotal: \`\${(mem.heapTotal / 1024 / 1024).toFixed(2)} MB\`,
    external: \`\${(mem.external / 1024 / 1024).toFixed(2)} MB\`,
  });
}`,
  },
  {
    id: 'stack-trace',
    name: 'Stack Trace Logger',
    description: 'Log full stack trace for debugging',
    language: 'typescript',
    category: 'debugging',
    tags: ['stack', 'trace', 'debug'],
    body: `function logStackTrace(label = 'Stack Trace') {
  const stack = new Error().stack;
  console.log('[\${label}]', stack);
}

// Usage:
// logStackTrace('Called from here');`,
  },
  {
    id: 'debounce-function',
    name: 'Debounce Utility',
    description: 'Debounce a function call',
    language: 'typescript',
    category: 'performance',
    tags: ['debounce', 'throttle', 'performance'],
    body: `function debounce<T extends (...args: any[]) => any>(
  fn: T,
  delay: number
): (...args: Parameters<T>) => void {
  let timeoutId: NodeJS.Timeout;
  return (...args: Parameters<T>) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), delay);
  };
}`,
  },
  {
    id: 'event-emitter',
    name: 'Simple Event Emitter',
    description: 'Lightweight event emitter for debugging',
    language: 'typescript',
    category: 'debugging',
    tags: ['events', 'emitter', 'pubsub'],
    body: `class EventEmitter {
  private listeners = new Map<string, Set<Function>>();

  on(event: string, listener: Function) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(listener);
    return () => this.off(event, listener);
  }

  off(event: string, listener: Function) {
    this.listeners.get(event)?.delete(listener);
  }

  emit(event: string, ...args: any[]) {
    this.listeners.get(event)?.forEach((listener) => listener(...args));
  }
}`,
  },
];

export function getSnippets(filter?: { category?: string; language?: string; tag?: string }): DebugSnippet[] {
  let filtered = [...DEBUG_SNIPPETS];

  if (filter?.category) {
    filtered = filtered.filter((s) => s.category === filter.category);
  }

  if (filter?.language) {
    filtered = filtered.filter((s) => s.language === filter.language);
  }

  if (filter?.tag) {
    filtered = filtered.filter((s) => s.tags.includes(filter.tag!));
  }

  return filtered;
}

export function getSnippetCategories(): string[] {
  return [...new Set(DEBUG_SNIPPETS.map((s) => s.category))];
}

export async function insertSnippet() {
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    void vscode.window.showWarningMessage('No active editor.');
    return;
  }

  const categories = getSnippetCategories();
  const categoryItems = categories.map((cat) => ({
    label: `$(${getCategoryIcon(cat)}) ${cat}`,
    description: `${getSnippets({ category: cat }).length} snippets`,
    category: cat,
  }));

  const selectedCategory = await vscode.window.showQuickPick(categoryItems, {
    placeHolder: 'Select snippet category',
  });

  if (!selectedCategory) return;

  const snippets = getSnippets({ category: selectedCategory.category });
  const snippetItems = snippets.map((s) => ({
    label: `$(code) ${s.name}`,
    description: s.tags.join(', '),
    detail: s.description,
    snippet: s,
  }));

  const selected = await vscode.window.showQuickPick(snippetItems, {
    placeHolder: `Select snippet from ${selectedCategory.category}`,
    matchOnDescription: true,
  });

  if (selected) {
    await editor.edit((editBuilder) => {
      editBuilder.replace(editor.selection, selected.snippet.body);
    });
  }
}

function getCategoryIcon(category: string): string {
  const icons: Record<string, string> = {
    'error-handling': 'error',
    'logging': 'output',
    'testing': 'beaker',
    'performance': 'dashboard',
    'debugging': 'debug',
    'async': 'sync',
  };
  return icons[category] || 'code';
}

export async function showSnippetLibrary() {
  const snippets = getSnippets();
  const items = snippets.map((s) => ({
    label: `$(code) ${s.name}`,
    description: s.category,
    detail: s.description,
    snippet: s,
  }));

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: `Browse ${snippets.length} debugging snippets`,
    matchOnDescription: true,
    matchOnDetail: true,
  });

  if (selected) {
    const editor = vscode.window.activeTextEditor;
    if (editor) {
      await editor.edit((editBuilder) => {
        editBuilder.replace(editor.selection, selected.snippet.body);
      });
    } else {
      void vscode.window.showInformationMessage(selected.snippet.body);
    }
  }
}
