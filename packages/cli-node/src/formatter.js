/**
 * Terminal output formatter.
 * Renders LLM responses with beautiful colors and formatting.
 */

import chalk from 'chalk';

const THEMES = {
  neon: {
    primary: '#00B3FF',
    accent: '#FFB000',
    success: '#2BD67B',
    danger: '#FF4D4F',
    muted: '#6B7280',
  },
  mono: {
    primary: '#E5E7EB',
    accent: '#9CA3AF',
    success: '#D1D5DB',
    danger: '#F3F4F6',
    muted: '#6B7280',
  },
  ocean: {
    primary: '#38BDF8',
    accent: '#A3E635',
    success: '#22C55E',
    danger: '#F97316',
    muted: '#94A3B8',
  },
  'terminal-green': {
    primary: '#22C55E',
    accent: '#16A34A',
    success: '#4ADE80',
    danger: '#F97316',
    muted: '#65A30D',
  },
  sunset: {
    primary: '#F97316',
    accent: '#F43F5E',
    success: '#FDBA74',
    danger: '#EF4444',
    muted: '#A855F7',
  },
};

const DEFAULT_THEME = 'neon';

function mergeThemes(customThemes, customThemesOnly) {
  if (!customThemes || typeof customThemes !== 'object') return THEMES;
  if (customThemesOnly && Object.keys(customThemes).length > 0) return customThemes;
  return { ...THEMES, ...customThemes };
}

export function getAvailableThemes(customThemes = {}, customThemesOnly = false) {
  return Object.keys(mergeThemes(customThemes, customThemesOnly));
}

export function exportThemesJson(customThemes = {}, customThemesOnly = false) {
  return JSON.stringify(mergeThemes(customThemes, customThemesOnly), null, 2);
}

export function getThemePalette(name, customThemes = {}, customThemesOnly = false) {
  return resolveTheme(name, customThemes, customThemesOnly);
}

function resolveTheme(name, customThemes, customThemesOnly) {
  const all = mergeThemes(customThemes, customThemesOnly);
  if (!name) return all[DEFAULT_THEME];
  return all[name] || all[DEFAULT_THEME];
}

function isCodeLine(line) {
  if (line.startsWith('  ') || line.startsWith('\t')) return true;
  const stripped = line.trim();
  const starters = [
    'result =', 'const ', 'let ', 'var ', 'def ', 'class ', 'return ',
    'if ', 'for ', 'while ', 'import ', 'from ', 'fn ', 'struct ',
    'impl ', 'public ', 'private ', 'protected ', '#include', 'using ',
    'package ', 'func ', 'try:', 'except', 'catch', 'throw', 'new ',
  ];
  return starters.some(s => stripped.startsWith(s));
}

const SECTION_KEYS = {
  '❌': 'error_detected',
  '🧠 What it means:': 'what_happened',
  '🧠 What happened:': 'what_happened',
  '📍 Why it happened:': 'why_happened',
  '💡 Fix:': 'how_to_fix',
  '💡 How to fix it:': 'how_to_fix',
  '⚡ Pro Tip:': 'pro_tip',
};

const FIX_SECTION_KEYS = {
  '🛠 Fix Summary:': 'fix_summary',
  '✅ Why this fix is safe:': 'fix_safe',
  '📁 Patched Files:': 'patched_files',
  '🧾 Diff:': 'diff',
  '🧪 Tests:': 'tests',
  '⚠️ Notes:': 'notes',
};

const SECURITY_SECTION_KEYS = {
  '🛡️ Security Assessment:': 'security_assessment',
  '🔍 Vulnerability Analysis:': 'vulnerability_analysis',
  '💡 Defensive Fix:': 'defensive_fix',
  '🧪 Validation Steps:': 'validation_steps',
  '⚡ Security Best Practice:': 'security_best_practice',
};

const SECURITY_FIX_SECTION_KEYS = {
  '🛡️ Security Fix Summary:': 'security_fix_summary',
  '✅ Why this fix is secure:': 'why_secure',
  '📁 Patched Files:': 'patched_files',
  '🧾 Diff:': 'diff',
  '🧪 Security Validation:': 'security_validation',
  '⚠️ Risk Notes:': 'risk_notes',
};

const NUMBER_PATTERN = /\b\d+(\.\d+)?\b/g;
const STRING_PATTERN = /(["'`])(?:\\.|(?!\1).)*\1/g;

const STRING_PATTERNS = {
  python: /("""[\s\S]*?"""|'''[\s\S]*?'''|(["'`])(?:\\.|(?!\2).)*\2)/g,
  rust: /(r#*"(?:[^"]|"(?!"#))*"#*|(["'`])(?:\\.|(?!\2).)*\2)/g,
  php: /("""[\s\S]*?"""|'''[\s\S]*?'''|(["'`])(?:\\.|(?!\2).)*\2)/g,
  csharp: /(@"(?:[^"]|"")*"|(["'`])(?:\\.|(?!\2).)*\2)/g,
  ruby: /(%q\{[\s\S]*?\}|%Q\{[\s\S]*?\}|(["'`])(?:\\.|(?!\2).)*\2)/g,
  c_cpp: /(["'`])(?:\\.|(?!\1).)*\1/g,
  java: /(["'`])(?:\\.|(?!\1).)*\1/g,
  kotlin: /("""[\s\S]*?"""|(["'`])(?:\\.|(?!\2).)*\2)/g,
  dart: /("""[\s\S]*?"""|(["'`])(?:\\.|(?!\2).)*\2)/g,
  swift: /(["'`])(?:\\.|(?!\1).)*\1/g,
};

const COMMENT_PATTERNS = {
  javascript: /(\/\/.*$)/g,
  typescript: /(\/\/.*$)/g,
  rust: /(\/\/.*$)/g,
  go: /(\/\/.*$)/g,
  python: /(#.*$)/g,
  php: /(\/\/.*$|#.*$)/g,
  csharp: /(\/\/.*$)/g,
  c: /(\/\/.*$|\/\*[\s\S]*?\*\/)/g,
  ruby: /(#.*$)/g,
  c_cpp: /(\/\/.*$|\/\*[\s\S]*?\*\/)/g,
  java: /(\/\/.*$|\/\*[\s\S]*?\*\/)/g,
  kotlin: /(\/\/.*$|\/\*[\s\S]*?\*\/)/g,
  dart: /(\/\/.*$|\/\*[\s\S]*?\*\/)/g,
  swift: /(\/\/.*$|\/\*[\s\S]*?\*\/)/g,
};

const KEYWORDS = {
  javascript: /\b(const|let|var|function|return|class|if|else|for|while|try|catch|throw|import|from|export|async|await|switch|case|break|continue|true|false|null|undefined|new)\b/g,
  typescript: /\b(const|let|var|function|return|class|interface|type|enum|implements|extends|if|else|for|while|try|catch|throw|import|from|export|async|await|switch|case|break|continue|true|false|null|undefined|new)\b/g,
  python: /\b(def|class|return|if|elif|else|for|while|try|except|raise|import|from|as|async|await|True|False|None|with|lambda|yield)\b/g,
  rust: /\b(let|mut|fn|pub|impl|struct|enum|trait|match|if|else|for|while|loop|use|mod|crate|super|self|Self|return|break|continue|async|await|move|ref|const|static)\b/g,
  go: /\b(func|package|import|return|if|else|for|range|switch|case|break|continue|go|defer|struct|interface|map|chan|select|const|var|type)\b/g,
  php: /\b(function|class|public|private|protected|static|namespace|use|return|if|else|elseif|for|foreach|while|switch|case|break|continue|try|catch|throw|new|true|false|null|echo|require|include)\b/g,
  csharp: /\b(class|struct|interface|enum|namespace|using|public|private|protected|internal|static|void|return|if|else|switch|case|break|continue|try|catch|finally|throw|new|true|false|null|async|await)\b/g,
  c: /\b(int|float|double|char|void|struct|enum|typedef|const|static|extern|return|if|else|for|while|switch|case|break|continue|sizeof|volatile)\b/g,
  ruby: /\b(def|class|module|return|if|elsif|else|unless|while|for|do|end|begin|rescue|ensure|yield|true|false|nil|require)\b/g,
  c_cpp: /\b(int|float|double|char|void|struct|enum|class|template|typedef|using|namespace|const|static|extern|return|if|else|for|while|switch|case|break|continue|sizeof|public|private|protected|virtual|override|new|delete|try|catch|throw|true|false|nullptr)\b/g,
  java: /\b(class|interface|enum|package|import|public|private|protected|static|void|return|if|else|for|while|switch|case|break|continue|try|catch|finally|throw|new|true|false|null)\b/g,
  kotlin: /\b(fun|class|object|interface|enum|package|import|public|private|protected|internal|override|val|var|return|if|else|when|for|while|try|catch|throw|new|true|false|null|suspend)\b/g,
  dart: /\b(class|enum|import|library|part|extends|implements|mixin|static|final|const|var|return|if|else|switch|case|break|continue|try|catch|throw|new|true|false|null|async|await)\b/g,
  swift: /\b(class|struct|enum|protocol|extension|import|public|private|internal|static|let|var|return|if|else|switch|case|break|continue|try|catch|throw|new|true|false|nil|guard|defer)\b/g,
};

/**
 * Basic syntax highlighting for code-like lines.
 * @param {string} line
 * @param {string} language
 * @param {boolean} highlight
 * @returns {string}
 */
function guessLanguageFromCode(lines) {
  const scores = { javascript: 0, python: 0, rust: 0, go: 0, typescript: 0 };
  const text = lines.join('\n');

  if (/\bdef\b|\bNone\b|\belif\b/.test(text)) scores.python += 2;
  if (/"""|'''/.test(text)) scores.python += 2;
  if (/\bfn\b|\blet mut\b|::/.test(text)) scores.rust += 2;
  if (/r#*".*"#*/.test(text)) scores.rust += 2;
  if (/\bfunc\b|\bpackage\b|:=/.test(text)) scores.go += 2;
  if (/\binterface\b|\btype\b|\benum\b/.test(text)) scores.typescript += 2;
  if (/\bconst\b|\blet\b|\bfunction\b|=>/.test(text)) scores.javascript += 1;

  const winner = Object.entries(scores).sort((a, b) => b[1] - a[1])[0];
  return winner && winner[1] > 0 ? winner[0] : 'javascript';
}

function highlightCode(line, language, highlight, theme, customThemes, customThemesOnly) {
  if (!highlight || !line) return line;
  const palette = resolveTheme(theme, customThemes, customThemesOnly);
  const commentPattern = COMMENT_PATTERNS[language] || COMMENT_PATTERNS.javascript;
  const stringPattern = STRING_PATTERNS[language] || STRING_PATTERN;
  const keywordPattern = KEYWORDS[language] || KEYWORDS.javascript;

  const combined = new RegExp(
    `(${commentPattern.source})|(${stringPattern.source})|(${keywordPattern.source})|(${NUMBER_PATTERN.source})`,
    'gm'
  );

  const commentTest = new RegExp(`^(?:${commentPattern.source})$`);
  const stringTest = new RegExp(`^(?:${stringPattern.source})$`);
  const keywordTest = new RegExp(`^(?:${keywordPattern.source})$`);
  const numberTest = new RegExp(`^(?:${NUMBER_PATTERN.source})$`);

  return line.replace(combined, (match) => {
    if (commentTest.test(match)) return chalk.hex(palette.muted)(match);
    if (stringTest.test(match)) return chalk.hex(palette.success)(match);
    if (keywordTest.test(match)) return chalk.hex(palette.primary)(match);
    if (numberTest.test(match)) return chalk.hex(palette.accent)(match);
    return match;
  });
}

/**
 * Parse the structured LLM response into sections.
 * @param {string} response
 * @returns {object}
 */
export function parseStructuredResponse(response) {
  if (!response) return {};
  const lines = response.split('\n');
  const result = {};
  let currentKey = null;

  for (const line of lines) {
    const trimmed = line.trimEnd();
    let matched = false;
    for (const [prefix, key] of Object.entries(SECTION_KEYS)) {
      if (trimmed.startsWith(prefix)) {
        currentKey = key;
        const value = trimmed.slice(prefix.length).trim();
        result[currentKey] = value;
        matched = true;
        break;
      }
    }

    if (!matched && currentKey) {
      if (!result[currentKey]) {
        result[currentKey] = trimmed;
      } else if (trimmed !== '') {
        result[currentKey] += `\n${trimmed}`;
      }
    }
  }

  return result;
}

/**
 * Parse a fix-mode response into sections.
 * @param {string} response
 * @returns {object}
 */
export function parseFixResponse(response) {
  if (!response) return {};
  const lines = response.split('\n');
  const result = {};
  let currentKey = null;

  for (const line of lines) {
    const trimmed = line.trimEnd();
    let matched = false;
    for (const [prefix, key] of Object.entries(FIX_SECTION_KEYS)) {
      if (trimmed.startsWith(prefix)) {
        currentKey = key;
        const value = trimmed.slice(prefix.length).trim();
        result[currentKey] = value;
        matched = true;
        break;
      }
    }

    if (!matched && currentKey) {
      if (!result[currentKey]) {
        result[currentKey] = trimmed;
      } else if (trimmed !== '') {
        result[currentKey] += `\n${trimmed}`;
      }
    }
  }

  return result;
}

/**
 * Format the LLM response for terminal output.
 * @param {string} response - Raw LLM response text
 * @param {object} [options]
 * @param {boolean} [options.compact]
 * @param {boolean} [options.highlight]
 * @param {string} [options.language]
 * @returns {string} Formatted, colorized string
 */
export function formatResponse(response, { compact = false, highlight = true, language = 'javascript', theme = DEFAULT_THEME, customThemes = {}, customThemesOnly = false, stats = null, confidence = null, searchSuggestion = null } = {}) {
  if (!response) return '';
  const lines = response.split('\n');
  const output = [];
  const palette = resolveTheme(theme, customThemes, customThemesOnly);
  const effectiveLanguage = language && language !== 'unknown'
    ? language
    : guessLanguageFromCode(lines);

  const header = lines.find(l => l.startsWith('❌')) || '❌ Error Detected';
  const topLine = '━'.repeat(Math.max(27, header.length + 2));
  const divider = chalk.hex(palette.muted)('─'.repeat(60));
  const SECTION_STYLES = {
    '❌': chalk.bold.hex(palette.danger),
    '🧠 What it means:': chalk.bold.hex(palette.primary),
    '🧠 What happened:': chalk.bold.hex(palette.primary),
    '📍 Why it happened:': chalk.bold.hex(palette.accent),
    '💡 Fix:': chalk.bold.hex(palette.success),
    '💡 How to fix it:': chalk.bold.hex(palette.success),
    '⚡ Pro Tip:': chalk.bold.hex(palette.accent),
  };

  if (!compact) {
    output.push('');
    output.push(chalk.hex(palette.muted)(topLine));
    output.push(chalk.bold.hex(palette.primary)(header));
    output.push(chalk.hex(palette.muted)(topLine));
    output.push('');
  } else {
    output.push(chalk.bold.hex(palette.primary)(header));
  }

  let currentSection = null;

  for (const line of lines) {
    if (line === header) continue;
    let styled = false;
    for (const [prefix, styleFn] of Object.entries(SECTION_STYLES)) {
      if (line.startsWith(prefix)) {
        output.push(styleFn(line));
        const key = SECTION_KEYS[prefix] || null;
        currentSection = key;
        styled = true;
        break;
      }
    }

    if (!styled) {
      const isFixSection = currentSection === 'how_to_fix' || currentSection === 'pro_tip';
      if (isCodeLine(line) || isFixSection) {
        const indented = line.trim() ? `   ${line.trimStart()}` : line;
        output.push(highlightCode(indented, effectiveLanguage, highlight, theme, customThemes, customThemesOnly));
      } else if (line.trim() === '') {
        if (!compact) output.push('');
      } else {
        output.push(chalk.hex(palette.muted)(line));
      }
    }
  }

  if (confidence?.level === 'low' && searchSuggestion) {
    output.push('');
    output.push(chalk.hex(palette.accent)(`🔎 Next step: Try searching Stack Overflow with: "${searchSuggestion}"`));
  }

  const statsLines = formatStatsLines(stats, palette);
  if (statsLines.length) {
    output.push('');
    output.push(...statsLines);
  }

  if (!compact) {
    output.push('');
    output.push(divider);
    output.push(chalk.hex(palette.muted)('  Powered by ErrPilot — https://github.com/dakidarts/errpilot'));
    output.push(divider);
    output.push('');
  }

  return output.join('\n');
}

function highlightDiff(line, palette) {
  if (line.startsWith('+++') || line.startsWith('---') || line.startsWith('@@')) {
    return chalk.hex(palette.accent)(line);
  }
  if (line.startsWith('+') && !line.startsWith('+++')) {
    return chalk.hex(palette.success)(line);
  }
  if (line.startsWith('-') && !line.startsWith('---')) {
    return chalk.hex(palette.danger)(line);
  }
  return line;
}

const _numberFormatter = new Intl.NumberFormat('en-US');

function formatCount(value) {
  if (!Number.isFinite(value)) return null;
  return _numberFormatter.format(value);
}

function formatStatsLines(stats, palette) {
  if (!stats || typeof stats !== 'object') return [];
  const lines = [];
  const provider = stats.provider;
  const model = stats.model;
  if (provider || model) {
    const label = [provider, model].filter(Boolean).join(' · ');
    lines.push(chalk.hex(palette.muted)(`  🧩 Provider: ${label}`));
  }
  const providerExecution = stats.providerExecution || {};
  if (providerExecution && typeof providerExecution === 'object') {
    const attempts = Array.isArray(providerExecution.attempts) ? providerExecution.attempts : [];
    if (providerExecution.usedFallback) {
      const chain = attempts.map((attempt) => {
        const name = [attempt?.provider, attempt?.model].filter(Boolean).join(':');
        return name || 'unknown';
      }).filter(Boolean).join(' → ');
      const detail = chain ? ` • ${chain}` : '';
      lines.push(chalk.hex(palette.muted)(`  🔁 Fallback: yes${detail}`));
    } else if (attempts.length > 1) {
      lines.push(chalk.hex(palette.muted)(`  🔁 Fallback: no • attempted ${attempts.length} providers`));
    }
  }

  const usage = stats.usage || {};
  const promptTokens = Number.isFinite(usage.promptTokens) ? usage.promptTokens : null;
  const completionTokens = Number.isFinite(usage.completionTokens) ? usage.completionTokens : null;
  const totalTokens = Number.isFinite(usage.totalTokens)
    ? usage.totalTokens
    : (Number.isFinite(promptTokens) && Number.isFinite(completionTokens) ? promptTokens + completionTokens : null);
  if (Number.isFinite(promptTokens) || Number.isFinite(completionTokens) || Number.isFinite(totalTokens)) {
    const req = formatCount(promptTokens);
    const res = formatCount(completionTokens);
    const total = formatCount(totalTokens);
    const usageParts = [
      req ? `req ${req}` : null,
      res ? `res ${res}` : null,
      total ? `total ${total}` : null,
    ].filter(Boolean);
    if (usageParts.length) {
      lines.push(chalk.hex(palette.muted)(`  🧾 Tokens: ${usageParts.join(' • ')}`));
    }
  }

  const cache = stats.cache || {};
  if (cache.hit) {
    const saved = Number.isFinite(cache.tokensSaved) ? formatCount(cache.tokensSaved) : null;
    const cacheLine = saved ? `  💾 Cache: hit • saved ${saved} tokens` : '  💾 Cache: hit';
    lines.push(chalk.hex(palette.muted)(cacheLine));
  }

  const performance = stats.performance || {};
  if (Number.isFinite(performance.tokensPerSecond)) {
    const speed = performance.tokensPerSecond;
    const display = speed >= 10 ? speed.toFixed(1) : speed.toFixed(2);
    lines.push(chalk.hex(palette.muted)(`  ⚡ Speed: ${display} tok/s`));
  }

  if (typeof stats.syntaxCheckerStatus === 'string' && stats.syntaxCheckerStatus.trim()) {
    lines.push(chalk.hex(palette.muted)(`  🔎 ${stats.syntaxCheckerStatus.trim()}`));
    if (typeof stats.syntaxTargetFile === 'string' && stats.syntaxTargetFile.trim()) {
      lines.push(chalk.hex(palette.muted)(`  📄 Syntax target: ${stats.syntaxTargetFile.trim()}`));
    }
  }

  return lines;
}

/**
 * Format debug metadata for display.
 * @param {object} meta
 * @param {object} [palette]
 * @returns {string}
 */
export function formatDebug(meta, palette) {
  if (!meta || typeof meta !== 'object') return '';
  const debug = meta.debug || {};
  if (!debug || typeof debug !== 'object') return '';
  const p = palette || resolveTheme(DEFAULT_THEME, {}, false);

  const parts = [];
  const provider = debug.provider;
  const model = debug.model;
  if (provider || model) {
    const label = [provider, model].filter(Boolean).join(' ');
    parts.push(chalk.hex(p.muted)(`  🧪 Provider: ${label}`));
  }
  if (debug.baseUrl) {
    parts.push(chalk.hex(p.muted)(`  🌐 Base URL: ${debug.baseUrl}`));
  }
  if ('cacheHit' in debug) {
    parts.push(chalk.hex(p.muted)(`  💾 Cache hit: ${debug.cacheHit ? 'yes' : 'no'}`));
  }
  const req = debug.request || {};
  if (req.attempts != null) parts.push(chalk.hex(p.muted)(`  🔁 Attempts: ${req.attempts}`));
  if (req.retries != null) parts.push(chalk.hex(p.muted)(`  🔃 Retries: ${req.retries}`));
  if (req.timeout != null) parts.push(chalk.hex(p.muted)(`  ⏱ Timeout: ${req.timeout}s`));
  if (req.durationMs != null) parts.push(chalk.hex(p.muted)(`  ⏳ Duration: ${req.durationMs}ms`));

  return parts.length ? parts.join('\n') : '';
}

/**
 * Format a fix-mode response for terminal output.
 * @param {string} response - Raw LLM response text
 * @param {object} [options]
 * @param {boolean} [options.compact]
 * @param {boolean} [options.highlight]
 * @param {string} [options.language]
 * @returns {string} Formatted, colorized string
 */
export function formatFixResponse(response, { compact = false, highlight = true, language = 'javascript', theme = DEFAULT_THEME, customThemes = {}, customThemesOnly = false, stats = null } = {}) {
  if (!response) return '';
  const lines = response.split('\n');
  const output = [];
  const palette = resolveTheme(theme, customThemes, customThemesOnly);
  const effectiveLanguage = language && language !== 'unknown'
    ? language
    : guessLanguageFromCode(lines);

  const divider = chalk.hex(palette.muted)('─'.repeat(60));
  const SECTION_STYLES = {
    '🛠 Fix Summary:': chalk.bold.hex(palette.primary),
    '✅ Why this fix is safe:': chalk.bold.hex(palette.success),
    '📁 Patched Files:': chalk.bold.hex(palette.success),
    '🧾 Diff:': chalk.bold.hex(palette.accent),
    '🧪 Tests:': chalk.bold.hex(palette.primary),
    '⚠️ Notes:': chalk.bold.hex(palette.danger),
  };

  if (!compact) {
    output.push('');
    output.push(chalk.hex(palette.muted)('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
    output.push(chalk.bold.hex(palette.primary)('🧰 ErrPilot Fix Mode'));
    output.push(chalk.hex(palette.muted)('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
    output.push('');
  }

  let currentSection = null;

  for (const line of lines) {
    let styled = false;
    for (const [prefix, styleFn] of Object.entries(SECTION_STYLES)) {
      if (line.startsWith(prefix)) {
        output.push(styleFn(line));
        currentSection = FIX_SECTION_KEYS[prefix] || null;
        styled = true;
        break;
      }
    }

    if (!styled) {
      const isDiff = currentSection === 'diff';
      const isPatched = currentSection === 'patched_files';
      if (isDiff) {
        output.push(highlight ? highlightDiff(line, palette) : line);
      } else if (isPatched) {
        const indented = line.trim() ? `   ${line.trimStart()}` : line;
        output.push(highlightCode(indented, effectiveLanguage, highlight, theme, customThemes, customThemesOnly));
      } else if (line.trim() === '') {
        if (!compact) output.push('');
      } else {
        output.push(chalk.hex(palette.muted)(line));
      }
    }
  }

  const statsLines = formatStatsLines(stats, palette);
  if (statsLines.length) {
    output.push('');
    output.push(...statsLines);
  }

  if (!compact) {
    output.push('');
    output.push(divider);
    output.push(chalk.hex(palette.muted)('  Powered by ErrPilot — https://github.com/dakidarts/errpilot'));
    output.push(divider);
    output.push('');
  }

  return output.join('\n');
}

/**
 * Format the LLM response as JSON.
 * @param {string} response
 * @param {object} meta
 * @returns {string}
 */
export function formatJsonResponse(response, meta = {}) {
  if (!response) return JSON.stringify({ meta, sections: {}, raw: '' }, null, 2);
  const sections = parseStructuredResponse(response);
  const payload = {
    meta,
    sections,
    raw: response,
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Parse a security-mode response into sections.
 * @param {string} response
 * @returns {object}
 */
export function parseSecurityResponse(response) {
  if (!response) return {};
  const lines = response.split('\n');
  const result = {};
  let currentKey = null;

  for (const line of lines) {
    const trimmed = line.trimEnd();
    let matched = false;
    for (const [prefix, key] of Object.entries(SECURITY_SECTION_KEYS)) {
      if (trimmed.startsWith(prefix)) {
        currentKey = key;
        const value = trimmed.slice(prefix.length).trim();
        result[currentKey] = value;
        matched = true;
        break;
      }
    }

    if (!matched && currentKey) {
      if (!result[currentKey]) {
        result[currentKey] = trimmed;
      } else if (trimmed !== '') {
        result[currentKey] += `\n${trimmed}`;
      }
    }
  }

  return result;
}

/**
 * Parse a security fix-mode response into sections.
 * @param {string} response
 * @returns {object}
 */
export function parseSecurityFixResponse(response) {
  if (!response) return {};
  const lines = response.split('\n');
  const result = {};
  let currentKey = null;

  for (const line of lines) {
    const trimmed = line.trimEnd();
    let matched = false;
    for (const [prefix, key] of Object.entries(SECURITY_FIX_SECTION_KEYS)) {
      if (trimmed.startsWith(prefix)) {
        currentKey = key;
        const value = trimmed.slice(prefix.length).trim();
        result[currentKey] = value;
        matched = true;
        break;
      }
    }

    if (!matched && currentKey) {
      if (!result[currentKey]) {
        result[currentKey] = trimmed;
      } else if (trimmed !== '') {
        result[currentKey] += `\n${trimmed}`;
      }
    }
  }

  return result;
}

/**
 * Format a security assessment badge with severity, CWE, and confidence.
 * @param {string} response - Raw security response text
 * @param {string} [theme]
 * @param {object} [customThemes]
 * @param {boolean} [customThemesOnly]
 * @returns {string}
 */
export function formatSecurityBadge(response, theme = DEFAULT_THEME, customThemes = {}, customThemesOnly = false) {
  if (!response) return '';
  const palette = resolveTheme(theme, customThemes, customThemesOnly);
  const sections = parseSecurityResponse(response);
  const assessment = sections.security_assessment || '';

  let severity = 'Unknown';
  let cwe = 'None identified';
  let confidence = 'Unknown';

  for (const line of assessment.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('Severity:')) {
      severity = trimmed.slice('Severity:'.length).trim();
    } else if (trimmed.startsWith('CWE:')) {
      cwe = trimmed.slice('CWE:'.length).trim();
    } else if (trimmed.startsWith('Confidence:')) {
      confidence = trimmed.slice('Confidence:'.length).trim();
    }
  }

  const sevColor = severity === 'Critical' || severity === 'High'
    ? palette.danger
    : severity === 'Medium'
      ? palette.accent
      : palette.success;

  const badgeLines = [
    chalk.bold.hex(palette.danger)('🛡️ Security Assessment'),
    chalk.bold.hex(sevColor)(`  Severity: ${severity}`),
    chalk.hex(palette.primary)(`  CWE: ${cwe}`),
    chalk.hex(palette.muted)(`  Confidence: ${confidence}`),
  ];

  return badgeLines.join('\n');
}

/**
 * Format a security-mode response for terminal output.
 * @param {string} response - Raw LLM response text
 * @param {object} [options]
 * @param {boolean} [options.compact]
 * @param {boolean} [options.highlight]
 * @param {string} [options.language]
 * @returns {string} Formatted, colorized string
 */
export function formatSecurityResponse(response, { compact = false, highlight = true, language = 'javascript', theme = DEFAULT_THEME, customThemes = {}, customThemesOnly = false, stats = null, confidence = null, searchSuggestion = null } = {}) {
  if (!response) return '';
  const lines = response.split('\n');
  const output = [];
  const palette = resolveTheme(theme, customThemes, customThemesOnly);
  const effectiveLanguage = language && language !== 'unknown'
    ? language
    : guessLanguageFromCode(lines);

  const header = lines.find(l => l.startsWith('🛡️')) || '🛡️ Security Assessment';
  const topLine = '━'.repeat(Math.max(27, header.length + 2));
  const divider = chalk.hex(palette.muted)('─'.repeat(60));
  const SECTION_STYLES = {
    '🛡️ Security Assessment:': chalk.bold.hex(palette.danger),
    '🔍 Vulnerability Analysis:': chalk.bold.hex(palette.accent),
    '💡 Defensive Fix:': chalk.bold.hex(palette.success),
    '🧪 Validation Steps:': chalk.bold.hex(palette.primary),
    '⚡ Security Best Practice:': chalk.bold.hex(palette.accent),
  };

  if (!compact) {
    const badge = formatSecurityBadge(response, theme, customThemes, customThemesOnly);
    if (badge) {
      output.push('');
      output.push(badge);
      output.push('');
    }
    output.push('');
    output.push(chalk.hex(palette.muted)(topLine));
    output.push(chalk.bold.hex(palette.danger)(header));
    output.push(chalk.hex(palette.muted)(topLine));
    output.push('');
  } else {
    output.push(chalk.bold.hex(palette.danger)(header));
  }

  let currentSection = null;

  for (const line of lines) {
    if (line === header) continue;
    let styled = false;
    for (const [prefix, styleFn] of Object.entries(SECTION_STYLES)) {
      if (line.startsWith(prefix)) {
        output.push(styleFn(line));
        currentSection = SECURITY_SECTION_KEYS[prefix] || null;
        styled = true;
        break;
      }
    }

    if (!styled) {
      const isFixSection = currentSection === 'defensive_fix' || currentSection === 'validation_steps';
      if (isCodeLine(line) || isFixSection) {
        const indented = line.trim() ? `   ${line.trimStart()}` : line;
        output.push(highlightCode(indented, effectiveLanguage, highlight, theme, customThemes, customThemesOnly));
      } else if (line.trim() === '') {
        if (!compact) output.push('');
      } else {
        output.push(chalk.hex(palette.muted)(line));
      }
    }
  }

  if (confidence?.level === 'low' && searchSuggestion) {
    output.push('');
    output.push(chalk.hex(palette.accent)(`🔎 Next step: Try searching Stack Overflow with: "${searchSuggestion}"`));
  }

  const statsLines = formatStatsLines(stats, palette);
  if (statsLines.length) {
    output.push('');
    output.push(...statsLines);
  }

  if (!compact) {
    output.push('');
    output.push(divider);
    output.push(chalk.hex(palette.muted)('  Powered by ErrPilot Security Mode — https://github.com/dakidarts/errpilot'));
    output.push(divider);
    output.push('');
  }

  return output.join('\n');
}

/**
 * Format a security fix-mode response for terminal output.
 * @param {string} response - Raw LLM response text
 * @param {object} [options]
 * @param {boolean} [options.compact]
 * @param {boolean} [options.highlight]
 * @param {string} [options.language]
 * @returns {string} Formatted, colorized string
 */
export function formatSecurityFixResponse(response, { compact = false, highlight = true, language = 'javascript', theme = DEFAULT_THEME, customThemes = {}, customThemesOnly = false, stats = null } = {}) {
  if (!response) return '';
  const lines = response.split('\n');
  const output = [];
  const palette = resolveTheme(theme, customThemes, customThemesOnly);
  const effectiveLanguage = language && language !== 'unknown'
    ? language
    : guessLanguageFromCode(lines);

  const divider = chalk.hex(palette.muted)('─'.repeat(60));
  const SECTION_STYLES = {
    '🛡️ Security Fix Summary:': chalk.bold.hex(palette.danger),
    '✅ Why this fix is secure:': chalk.bold.hex(palette.success),
    '📁 Patched Files:': chalk.bold.hex(palette.success),
    '🧾 Diff:': chalk.bold.hex(palette.accent),
    '🧪 Security Validation:': chalk.bold.hex(palette.primary),
    '⚠️ Risk Notes:': chalk.bold.hex(palette.danger),
  };

  if (!compact) {
    output.push('');
    output.push(chalk.hex(palette.muted)('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
    output.push(chalk.bold.hex(palette.danger)('🛡️ ErrPilot Security Fix Mode'));
    output.push(chalk.hex(palette.muted)('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━'));
    output.push('');
  }

  let currentSection = null;

  for (const line of lines) {
    let styled = false;
    for (const [prefix, styleFn] of Object.entries(SECTION_STYLES)) {
      if (line.startsWith(prefix)) {
        output.push(styleFn(line));
        currentSection = SECURITY_FIX_SECTION_KEYS[prefix] || null;
        styled = true;
        break;
      }
    }

    if (!styled) {
      const isDiff = currentSection === 'diff';
      const isPatched = currentSection === 'patched_files';
      if (isDiff) {
        output.push(highlight ? highlightDiff(line, palette) : line);
      } else if (isPatched) {
        const indented = line.trim() ? `   ${line.trimStart()}` : line;
        output.push(highlightCode(indented, effectiveLanguage, highlight, theme, customThemes, customThemesOnly));
      } else if (line.trim() === '') {
        if (!compact) output.push('');
      } else {
        output.push(chalk.hex(palette.muted)(line));
      }
    }
  }

  const statsLines = formatStatsLines(stats, palette);
  if (statsLines.length) {
    output.push('');
    output.push(...statsLines);
  }

  if (!compact) {
    output.push('');
    output.push(divider);
    output.push(chalk.hex(palette.muted)('  Powered by ErrPilot Security Mode — https://github.com/dakidarts/errpilot'));
    output.push(divider);
    output.push('');
  }

  return output.join('\n');
}

/**
 * Format fix-mode response as JSON.
 * @param {string} response
 * @param {object} meta
 * @returns {string}
 */
export function formatFixJsonResponse(response, meta = {}) {
  if (!response) return JSON.stringify({ meta, sections: {}, raw: '' }, null, 2);
  const sections = parseFixResponse(response);
  const payload = {
    meta,
    sections,
    raw: response,
  };

  return JSON.stringify(payload, null, 2);
}

/**
 * Display an error message to the user.
 * @param {string} message - Error message
 */
export function formatError(message) {
  console.error('');
  console.error(chalk.red.bold('  ✖ Error: ') + chalk.red(message));
  console.error('');
}

/**
 * Display a warning message.
 * @param {string} message - Warning message
 */
export function formatWarning(message) {
  console.error(chalk.yellow.bold('  ⚠ ') + chalk.yellow(message));
}

/**
 * Display a success message.
 * @param {string} message - Success message
 */
export function formatSuccess(message) {
  console.log(chalk.green.bold('  ✔ ') + chalk.green(message));
}
