import fs from 'node:fs';
import path from 'node:path';

function getPromptsDir() {
  if (process.env.ERRPILOT_PROMPTS_DIR) {
    return process.env.ERRPILOT_PROMPTS_DIR;
  }
  return path.join(process.cwd(), 'prompts');
}

let promptCache = null;

function loadPromptIndex() {
  if (promptCache) return promptCache;
  const dir = getPromptsDir();
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.md'));
  const index = [];
  for (const file of files) {
    const name = path.basename(file, '.md').toLowerCase();
    if (!name) continue;
    try {
      index.push({ name, content: fs.readFileSync(path.join(dir, file), 'utf8') });
    } catch {
      // ignore
    }
  }
  promptCache = index;
  return index;
}

export function listPromptTemplates() {
  return loadPromptIndex().map(entry => entry.name);
}

export function loadPromptTemplates(errorText = '', extraContext = '', options = {}) {
  const index = loadPromptIndex();
  if (!index.length) return null;
  const haystack = `${errorText}\n${extraContext}`.toLowerCase();
  const matches = [];

  const force = options.prompt || options.promptName || null;
  if (force) {
    const forced = index.find(e => e.name === String(force).toLowerCase());
    if (forced) matches.push(forced.content);
  }

  for (const entry of index) {
    if (force && entry.name === String(force).toLowerCase()) continue;
    if (haystack.includes(entry.name)) {
      matches.push(entry.content);
    }
  }
  return matches.length ? matches.join('\n\n') : null;
}
