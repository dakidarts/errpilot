import fs from 'node:fs';
import path from 'node:path';

function getPromptsDir() {
  if (process.env.ERRPILOT_PROMPTS_DIR) {
    return process.env.ERRPILOT_PROMPTS_DIR;
  }
  return path.join(process.cwd(), 'prompts');
}

export function loadPromptTemplates(errorText = '', extraContext = '') {
  const dir = getPromptsDir();
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.md'));
  if (files.length === 0) return null;

  const haystack = `${errorText}\n${extraContext}`.toLowerCase();
  const matches = [];
  for (const file of files) {
    const name = path.basename(file, '.md').toLowerCase();
    if (!name) continue;
    if (haystack.includes(name)) {
      try {
        matches.push(fs.readFileSync(path.join(dir, file), 'utf8'));
      } catch {
        // ignore
      }
    }
  }
  return matches.length ? matches.join('\n\n') : null;
}
