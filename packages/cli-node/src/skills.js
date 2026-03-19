import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getConfig } from './config.js';

function listSkillNamesFromDir(dirPath) {
  if (!existsSync(dirPath)) return [];
  const names = [];
  for (const item of readdirSync(dirPath)) {
    const full = path.join(dirPath, item);
    try {
      const st = statSync(full);
      if (!st.isDirectory()) continue;
      const skillFile = path.join(full, 'SKILL.md');
      if (existsSync(skillFile)) names.push(item);
    } catch {
      // ignore
    }
  }
  return names.sort();
}

function listSkillNamesFromJson(filePath) {
  if (!existsSync(filePath)) return [];
  try {
    const data = JSON.parse(readFileSync(filePath, 'utf8'));
    if (Array.isArray(data.skills)) {
      return data.skills
        .map((item) => (typeof item === 'string' ? item : item?.name))
        .filter(Boolean)
        .map((name) => String(name))
        .sort();
    }
  } catch {
    // ignore
  }
  return [];
}

export function detectSkillSources({ workspaceRoot = process.cwd(), customPaths = [] } = {}) {
  const home = os.homedir();
  const configuredCustom = Array.isArray(getConfig('skillsCustomPaths')) ? getConfig('skillsCustomPaths') : [];
  const sources = [
    { id: 'codex-global', platform: 'codex', kind: 'dir', path: path.join(home, '.codex', 'skills') },
    { id: 'claude-global', platform: 'claude', kind: 'dir', path: path.join(home, '.claude', 'skills') },
    { id: 'codex-workspace', platform: 'codex', kind: 'dir', path: path.join(workspaceRoot, '.codex', 'skills') },
    { id: 'claude-workspace', platform: 'claude', kind: 'dir', path: path.join(workspaceRoot, '.claude', 'skills') },
    { id: 'vscode-workspace', platform: 'vscode', kind: 'json', path: path.join(workspaceRoot, '.vscode', 'skills.json') },
    ...configuredCustom.map((p, index) => ({ id: `custom-${index + 1}`, platform: 'custom', kind: 'dir', path: String(p) })),
    ...customPaths.map((p, index) => ({ id: `arg-custom-${index + 1}`, platform: 'custom', kind: 'dir', path: String(p) })),
  ];

  return sources.map((source) => {
    const skillNames = source.kind === 'json'
      ? listSkillNamesFromJson(source.path)
      : listSkillNamesFromDir(source.path);
    return {
      ...source,
      exists: existsSync(source.path),
      skillCount: skillNames.length,
      skills: skillNames,
    };
  });
}

export function buildSkillsContext({ workspaceRoot = process.cwd(), enabled } = {}) {
  const isEnabled = typeof enabled === 'boolean' ? enabled : getConfig('skillsEnabled');
  if (isEnabled === false) {
    return { enabled: false, text: '', sources: [] };
  }
  const sources = detectSkillSources({ workspaceRoot });
  const active = sources.filter((source) => source.exists && source.skillCount > 0);
  if (!active.length) {
    return { enabled: true, text: '', sources };
  }

  const lines = ['Skills signals discovered in this workspace/environment:'];
  for (const source of active) {
    lines.push(`- ${source.platform} (${source.path}): ${source.skills.slice(0, 12).join(', ')}`);
  }
  lines.push('Use these skills as optional guidance only; preserve minimal-risk fixes.');

  return {
    enabled: true,
    text: lines.join('\n'),
    sources,
  };
}
