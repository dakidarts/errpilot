/**
 * Plugin loader.
 * Dynamically loads and matches language-specific error analyzers.
 */

import { analyzePython, meta as pythonMeta } from './python.js';
import { analyzeJavaScript, meta as jsMeta } from './javascript.js';
import { analyzeRust, meta as rustMeta } from './rust.js';
import { analyzeGo, meta as goMeta } from './go.js';
import { analyzePhp, meta as phpMeta } from './php.js';
import { analyzeCSharp, meta as csharpMeta } from './csharp.js';
import { analyzeC, meta as cMeta } from './c.js';
import { analyzeRuby, meta as rubyMeta } from './ruby.js';
import { analyzeCpp, meta as cppMeta } from './cpp.js';
import { analyzeJava, meta as javaMeta } from './java.js';
import { analyzeDart, meta as dartMeta } from './dart.js';
import { analyzeKotlin, meta as kotlinMeta } from './kotlin.js';
import { analyzeSwift, meta as swiftMeta } from './swift.js';

const plugins = [
  { meta: pythonMeta, analyze: analyzePython },
  { meta: jsMeta, analyze: analyzeJavaScript },
  { meta: rustMeta, analyze: analyzeRust },
  { meta: goMeta, analyze: analyzeGo },
  { meta: phpMeta, analyze: analyzePhp },
  { meta: csharpMeta, analyze: analyzeCSharp },
  { meta: cMeta, analyze: analyzeC },
  { meta: cppMeta, analyze: analyzeCpp },
  { meta: rubyMeta, analyze: analyzeRuby },
  { meta: javaMeta, analyze: analyzeJava },
  { meta: dartMeta, analyze: analyzeDart },
  { meta: kotlinMeta, analyze: analyzeKotlin },
  { meta: swiftMeta, analyze: analyzeSwift },
];

/**
 * Get the plugin for a detected language.
 * @param {string} language - The detected language
 * @returns {{ meta: object, analyze: function }|null}
 */
export function getPlugin(language) {
  // Map TypeScript to JavaScript plugin
  const lang = language === 'typescript' ? 'javascript' : language;
  return plugins.find(p => p.meta.language === lang) || null;
}

/**
 * Run a plugin analysis on the error text.
 * @param {string} language - The detected language
 * @param {string} errorText - The raw error text
 * @returns {string|null} Plugin context or null
 */
export function runPlugin(language, errorText) {
  const plugin = getPlugin(language);
  if (!plugin) return null;

  try {
    return plugin.analyze(errorText);
  } catch {
    // Plugin errors should not break the main flow
    return null;
  }
}

/**
 * List all available plugins.
 * @returns {Array<{ language: string, name: string }>}
 */
export function listPlugins() {
  return plugins.map(p => p.meta);
}
