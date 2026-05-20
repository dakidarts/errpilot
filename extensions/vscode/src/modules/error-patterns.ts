import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

export interface ErrorPattern {
  id: string;
  name: string;
  pattern: string;
  regex: string;
  description: string;
  solution: string;
  language: string;
  severity: 'info' | 'warning' | 'error' | 'critical';
  category: 'syntax' | 'runtime' | 'type' | 'logic' | 'security' | 'performance';
  examples: string[];
  tags: string[];
  createdAt: string;
  usageCount: number;
}

const PATTERNS_DIR = '.errpilot/error-patterns';

function getPatternsDir(): string | undefined {
  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (!workspaceFolders || workspaceFolders.length === 0) {
    return undefined;
  }
  return path.join(workspaceFolders[0].uri.fsPath, PATTERNS_DIR);
}

function ensurePatternsDir(): string | undefined {
  const dir = getPatternsDir();
  if (!dir) return undefined;
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
}

function getBuiltinPatterns(): ErrorPattern[] {
  return [
    {
      id: 'builtin-null-reference',
      name: 'Null Reference / TypeError',
      pattern: 'Cannot read properties of',
      regex: 'Cannot read properties of (undefined|null)',
      description: 'Attempting to access a property or method on a null or undefined value.',
      solution: '1. Check if the object exists before accessing properties\n2. Use optional chaining (?.) for safe access\n3. Add null checks with early returns\n4. Use default values with nullish coalescing (??)',
      language: 'javascript',
      severity: 'error',
      category: 'runtime',
      examples: [
        'const name = user.profile.name; // TypeError if user.profile is undefined',
        'const fixed = user?.profile?.name ?? "Unknown";',
      ],
      tags: ['null', 'undefined', 'typeerror', 'javascript', 'typescript'],
      createdAt: new Date().toISOString(),
      usageCount: 0,
    },
    {
      id: 'builtin-unresolved-variable',
      name: 'Unresolved Variable / ReferenceError',
      pattern: 'is not defined',
      regex: '([a-zA-Z_$][a-zA-Z0-9_$]*) is not defined',
      description: 'Using a variable that has not been declared or is out of scope.',
      solution: '1. Check for typos in variable names\n2. Ensure the variable is declared before use\n3. Check scope - variable may be in a different block\n4. Import the variable if it is from another module',
      language: 'javascript',
      severity: 'error',
      category: 'syntax',
      examples: [
        'console.log(myVar); // ReferenceError: myVar is not defined',
        'const myVar = "hello"; console.log(myVar); // Fixed',
      ],
      tags: ['reference', 'scope', 'undeclared', 'javascript'],
      createdAt: new Date().toISOString(),
      usageCount: 0,
    },
    {
      id: 'builtin-missing-import',
      name: 'Missing Import / Module Not Found',
      pattern: 'Cannot find module',
      regex: "Cannot find module '([^']+)'",
      description: 'Importing a module that is not installed or does not exist.',
      solution: '1. Install the missing package: npm install <package>\n2. Check the import path for typos\n3. Verify the module exists in node_modules\n4. Check tsconfig.json paths configuration',
      language: 'typescript',
      severity: 'error',
      category: 'syntax',
      examples: [
        "import { something } from 'missing-package';",
        "npm install missing-package",
      ],
      tags: ['import', 'module', 'npm', 'typescript', 'node'],
      createdAt: new Date().toISOString(),
      usageCount: 0,
    },
    {
      id: 'builtin-type-mismatch',
      name: 'Type Mismatch',
      pattern: 'is not assignable to type',
      regex: "Type '([^']+)' is not assignable to type '([^']+)'",
      description: 'Assigning a value of one type to a variable expecting a different type.',
      solution: '1. Check the expected type annotation\n2. Cast the value if appropriate (as Type)\n3. Use type guards to narrow the type\n4. Fix the source value to match the expected type',
      language: 'typescript',
      severity: 'error',
      category: 'type',
      examples: [
        'const count: number = "hello"; // Type error',
        'const count: number = 42; // Fixed',
      ],
      tags: ['type', 'typescript', 'assignment', 'generics'],
      createdAt: new Date().toISOString(),
      usageCount: 0,
    },
    {
      id: 'builtin-unhandled-promise',
      name: 'Unhandled Promise Rejection',
      pattern: 'UnhandledPromiseRejection',
      regex: 'UnhandledPromiseRejectionWarning|unhandled promise rejection',
      description: 'A Promise was rejected without a catch handler.',
      solution: '1. Add .catch() to the promise chain\n2. Use try/catch with async/await\n3. Add global unhandledrejection handler\n4. Ensure all async paths handle errors',
      language: 'javascript',
      severity: 'warning',
      category: 'runtime',
      examples: [
        'fetch(url).then(res => res.json()); // No error handling',
        'fetch(url).then(res => res.json()).catch(err => console.error(err));',
        'try { const res = await fetch(url); } catch (err) { console.error(err); }',
      ],
      tags: ['promise', 'async', 'error-handling', 'javascript'],
      createdAt: new Date().toISOString(),
      usageCount: 0,
    },
    {
      id: 'builtin-memory-leak',
      name: 'Memory Leak / Heap Out of Memory',
      pattern: 'FATAL ERROR: CALL_AND_RETRY_LAST',
      regex: 'FATAL ERROR:.*Allocation failed.*heap out of memory',
      description: 'Node.js process ran out of memory, often due to a memory leak.',
      solution: '1. Increase heap size: node --max-old-space-size=4096\n2. Find and fix memory leaks (unclosed connections, growing arrays)\n3. Use heap snapshots to identify leaks\n4. Implement proper cleanup in finally blocks',
      language: 'javascript',
      severity: 'critical',
      category: 'performance',
      examples: [
        'node --max-old-space-size=4096 app.js',
        'const interval = setInterval(() => {}, 1000); clearInterval(interval);',
      ],
      tags: ['memory', 'heap', 'node', 'performance', 'leak'],
      createdAt: new Date().toISOString(),
      usageCount: 0,
    },
    {
      id: 'builtin-sql-injection',
      name: 'SQL Injection Vulnerability',
      pattern: 'string concatenation in SQL',
      regex: '(query|execute|run).*\\+.*[\'"].*(SELECT|INSERT|UPDATE|DELETE)',
      description: 'SQL query constructed with string concatenation, vulnerable to injection.',
      solution: '1. Use parameterized queries / prepared statements\n2. Use an ORM or query builder\n3. Never concatenate user input into SQL\n4. Validate and sanitize all inputs',
      language: 'javascript',
      severity: 'critical',
      category: 'security',
      examples: [
        "const query = 'SELECT * FROM users WHERE id = ' + userId; // Vulnerable",
        "const query = 'SELECT * FROM users WHERE id = ?'; db.query(query, [userId]);",
      ],
      tags: ['sql', 'injection', 'security', 'vulnerability'],
      createdAt: new Date().toISOString(),
      usageCount: 0,
    },
    {
      id: 'builtin-port-in-use',
      name: 'Port Already in Use',
      pattern: 'address already in use',
      regex: 'EADDRINUSE.*:(\\d+)',
      description: 'Trying to bind to a network port that is already occupied.',
      solution: '1. Kill the process using the port: lsof -i :<port>\n2. Use a different port\n3. Enable port reuse with SO_REUSEADDR\n4. Check for zombie processes holding the port',
      language: 'any',
      severity: 'error',
      category: 'runtime',
      examples: [
        'lsof -ti:3000 | xargs kill',
        'const port = process.env.PORT || 3001; // Use different port',
      ],
      tags: ['port', 'network', 'server', 'eaddrinuse'],
      createdAt: new Date().toISOString(),
      usageCount: 0,
    },
    {
      id: 'builtin-cors-error',
      name: 'CORS Policy Error',
      pattern: 'Access-Control-Allow-Origin',
      regex: 'No \'Access-Control-Allow-Origin\' header',
      description: 'Browser blocked a cross-origin request due to missing CORS headers.',
      solution: '1. Add CORS headers on the server side\n2. Use a CORS middleware (e.g., cors package for Express)\n3. Configure allowed origins, methods, and headers\n4. For development, use a proxy or disable CORS (not for production)',
      language: 'javascript',
      severity: 'error',
      category: 'runtime',
      examples: [
        "app.use(cors({ origin: 'https://example.com' }));",
        'res.header("Access-Control-Allow-Origin", "*");',
      ],
      tags: ['cors', 'browser', 'http', 'cross-origin'],
      createdAt: new Date().toISOString(),
      usageCount: 0,
    },
    {
      id: 'builtin-infinite-loop',
      name: 'Potential Infinite Loop',
      pattern: 'Maximum call stack size exceeded',
      regex: 'Maximum call stack size exceeded|RangeError:.*stack',
      description: 'Recursive function or loop without proper termination condition.',
      solution: '1. Add a base case / termination condition\n2. Check loop increment/decrement logic\n3. Use iterative approach instead of recursion\n4. Add a safety counter to prevent infinite execution',
      language: 'any',
      severity: 'error',
      category: 'logic',
      examples: [
        'function factorial(n) { return n * factorial(n - 1); } // No base case',
        'function factorial(n) { if (n <= 1) return 1; return n * factorial(n - 1); }',
      ],
      tags: ['recursion', 'loop', 'stack', 'infinite'],
      createdAt: new Date().toISOString(),
      usageCount: 0,
    },
  ];
}

function savePattern(pattern: ErrorPattern): boolean {
  const dir = ensurePatternsDir();
  if (!dir) return false;

  const filename = `${pattern.id}.json`;
  const filePath = path.join(dir, filename);

  try {
    fs.writeFileSync(filePath, JSON.stringify(pattern, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

function loadPattern(id: string): ErrorPattern | undefined {
  const dir = getPatternsDir();
  if (!dir) return undefined;

  const filePath = path.join(dir, `${id}.json`);
  if (!fs.existsSync(filePath)) return undefined;

  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(content) as ErrorPattern;
  } catch {
    return undefined;
  }
}

function listPatterns(): ErrorPattern[] {
  const dir = getPatternsDir();
  const builtin = getBuiltinPatterns();

  if (!dir || !fs.existsSync(dir)) return builtin;

  const custom: ErrorPattern[] = [];

  try {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
    for (const file of files) {
      const filePath = path.join(dir, file);
      try {
        const content = fs.readFileSync(filePath, 'utf8');
        custom.push(JSON.parse(content) as ErrorPattern);
      } catch {
        // Skip invalid files
      }
    }
  } catch {
    // Directory read failed
  }

  return [...builtin, ...custom].sort((a, b) => a.name.localeCompare(b.name));
}

function deletePattern(id: string): boolean {
  if (id.startsWith('builtin-')) return false;

  const dir = getPatternsDir();
  if (!dir) return false;

  const filePath = path.join(dir, `${id}.json`);
  try {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function incrementUsageCount(id: string): void {
  const pattern = loadPattern(id);
  if (pattern) {
    pattern.usageCount++;
    savePattern(pattern);
  }
}

export async function searchErrorPatterns(query?: string): Promise<void> {
  const patterns = listPatterns();

  const filtered = query
    ? patterns.filter(
        (p) =>
          p.name.toLowerCase().includes(query.toLowerCase()) ||
          p.pattern.toLowerCase().includes(query.toLowerCase()) ||
          p.description.toLowerCase().includes(query.toLowerCase()) ||
          p.tags.some((t) => t.toLowerCase().includes(query.toLowerCase()))
      )
    : patterns;

  if (filtered.length === 0) {
    void vscode.window.showInformationMessage('No error patterns found matching your query.');
    return;
  }

  const items = filtered.map((p) => {
    const severityIcon =
      p.severity === 'critical' ? '$(error)' :
      p.severity === 'error' ? '$(warning)' :
      p.severity === 'warning' ? '$(info)' : '$(circle-outline)';
    return {
      label: `${severityIcon} ${p.name}`,
      description: p.category,
      detail: `${p.language} • ${p.severity} • Used ${p.usageCount} times`,
      pattern: p,
    };
  });

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: `Search ${patterns.length} error patterns`,
    matchOnDescription: true,
    matchOnDetail: true,
  });

  if (selected) {
    await showPatternDetails(selected.pattern);
  }
}

async function showPatternDetails(pattern: ErrorPattern): Promise<void> {
  incrementUsageCount(pattern.id);

  const message = [
    `#${pattern.name}`,
    '',
    `**Severity:** ${pattern.severity}`,
    `**Category:** ${pattern.category}`,
    `**Language:** ${pattern.language}`,
    '',
    '## Description',
    pattern.description,
    '',
    '## Solution',
    pattern.solution,
    '',
    '## Examples',
    ...pattern.examples.map((e) => `\`\`\`\n${e}\n\`\`\``),
    '',
    `**Tags:** ${pattern.tags.join(', ')}`,
  ].join('\n');

  const doc = await vscode.workspace.openTextDocument({
    content: message,
    language: 'markdown',
  });

  await vscode.window.showTextDocument(doc, { preview: true });
}

export async function showErrorPatternLibrary(): Promise<void> {
  const patterns = listPatterns();
  const categories = Array.from(new Set(patterns.map((p) => p.category))).sort();

  const categoryItems: Array<{ label: string; description: string; category: string }> = categories.map((cat) => ({
    label: `$(folder) ${cat}`,
    description: `${patterns.filter((p) => p.category === cat).length} patterns`,
    category: cat,
  }));

  categoryItems.push({
    label: '$(list-flat) Show All Patterns',
    description: `${patterns.length} patterns total`,
    category: 'all',
  });

  categoryItems.push({
    label: '$(add) Create Custom Pattern',
    description: 'Add a new error pattern',
    category: 'create',
  });

  const selectedCategory = await vscode.window.showQuickPick(categoryItems, {
    placeHolder: 'Browse error patterns by category',
  });

  if (!selectedCategory) return;

  if (selectedCategory.category === 'create') {
    await createCustomPattern();
    return;
  }

  const filtered =
    selectedCategory.category === 'all'
      ? patterns
      : patterns.filter((p) => p.category === selectedCategory.category);

  const items = filtered.map((p) => {
    const severityIcon =
      p.severity === 'critical' ? '$(error)' :
      p.severity === 'error' ? '$(warning)' :
      p.severity === 'warning' ? '$(info)' : '$(circle-outline)';
    return {
      label: `${severityIcon} ${p.name}`,
      description: p.language,
      detail: `${p.severity} • ${p.pattern}`,
      pattern: p,
    };
  });

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: `${selectedCategory.category === 'all' ? '' : selectedCategory.category + ' '}error patterns`,
    matchOnDescription: true,
  });

  if (selected) {
    await showPatternDetails(selected.pattern);
  }
}

export async function createCustomPattern(): Promise<void> {
  const name = await vscode.window.showInputBox({
    prompt: 'Pattern name',
    placeHolder: 'e.g., Missing Semicolon',
    validateInput: (value) => (!value || !value.trim() ? 'Name is required' : null),
  });

  if (!name) return;

  const pattern = await vscode.window.showInputBox({
    prompt: 'Error pattern (text to match)',
    placeHolder: 'e.g., missing semicolon',
  });

  if (pattern === undefined) return;

  const description = await vscode.window.showInputBox({
    prompt: 'Description',
    placeHolder: 'What causes this error?',
  });

  if (description === undefined) return;

  const solution = await vscode.window.showInputBox({
    prompt: 'Solution',
    placeHolder: 'How to fix this error?',
  });

  if (solution === undefined) return;

  const category = await vscode.window.showQuickPick(
    ['syntax', 'runtime', 'type', 'logic', 'security', 'performance'].map((cat) => ({
      label: cat,
      description: `${cat} error`,
    })),
    { placeHolder: 'Select category' }
  );

  if (!category) return;

  const severity = await vscode.window.showQuickPick(
    ['info', 'warning', 'error', 'critical'].map((s) => ({
      label: s,
      description: `${s} severity`,
    })),
    { placeHolder: 'Select severity' }
  );

  if (!severity) return;

  const customPattern: ErrorPattern = {
    id: generateId(),
    name,
    pattern: pattern || name,
    regex: '',
    description: description || '',
    solution: solution || '',
    language: 'any',
    category: category.label as ErrorPattern['category'],
    severity: severity.label as ErrorPattern['severity'],
    examples: [],
    tags: ['custom'],
    createdAt: new Date().toISOString(),
    usageCount: 0,
  };

  const saved = savePattern(customPattern);
  if (saved) {
    void vscode.window.showInformationMessage(`Custom pattern "${name}" saved.`);
  } else {
    void vscode.window.showErrorMessage('Failed to save pattern.');
  }
}

export function getPatternCount(): number {
  return listPatterns().length;
}
