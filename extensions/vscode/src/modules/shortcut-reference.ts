import * as vscode from 'vscode';

interface ShortcutEntry {
  command: string;
  key: string;
  mac: string;
  category: string;
  description: string;
}

const SHORTCUTS: ShortcutEntry[] = [
  {
    command: 'errpilot.openPanel',
    key: 'ctrl+shift+e',
    mac: 'cmd+shift+e',
    category: 'Navigation',
    description: 'Open ErrPilot panel',
  },
  {
    command: 'errpilot.openSettings',
    key: 'ctrl+shift+s',
    mac: 'cmd+shift+s',
    category: 'Navigation',
    description: 'Open ErrPilot settings',
  },
  {
    command: 'errpilot.quickWorkflow',
    key: 'ctrl+shift+w',
    mac: 'cmd+shift+w',
    category: 'Navigation',
    description: 'Quick workflow picker',
  },
  {
    command: 'errpilot.analyzeSelection',
    key: 'ctrl+shift+a',
    mac: 'cmd+shift+a',
    category: 'Analysis',
    description: 'Analyze selected code',
  },
  {
    command: 'errpilot.fixSelection',
    key: 'ctrl+shift+f',
    mac: 'cmd+shift+f',
    category: 'Analysis',
    description: 'Fix selected code',
  },
  {
    command: 'errpilot.explainSelection',
    key: 'ctrl+shift+x',
    mac: 'cmd+shift+x',
    category: 'Analysis',
    description: 'Explain selected code',
  },
  {
    command: 'errpilot.liveFix',
    key: 'ctrl+shift+l',
    mac: 'cmd+shift+l',
    category: 'Fix',
    description: 'Live fix for current error',
  },
  {
    command: 'errpilot.pilotTail',
    key: 'ctrl+shift+t',
    mac: 'cmd+shift+t',
    category: 'Terminal',
    description: 'Tail logs and fix errors',
  },
  {
    command: 'errpilot.attachProcess',
    key: 'ctrl+shift+p',
    mac: 'cmd+shift+p',
    category: 'Terminal',
    description: 'Attach to running process',
  },
  {
    command: 'errpilot.exportReport',
    key: 'ctrl+shift+r',
    mac: 'cmd+shift+r',
    category: 'Reports',
    description: 'Export incident report',
  },
  {
    command: 'errpilot.notifications',
    key: 'ctrl+shift+n',
    mac: 'cmd+shift+n',
    category: 'Navigation',
    description: 'Open notification center',
  },
  {
    command: 'errpilot.healthCheck',
    key: 'ctrl+shift+h',
    mac: 'cmd+shift+h',
    category: 'Diagnostics',
    description: 'Run health check',
  },
  {
    command: 'errpilot.snippetLibrary',
    key: 'ctrl+shift+d',
    mac: 'cmd+shift+d',
    category: 'Snippets',
    description: 'Open snippet library',
  },
  {
    command: 'errpilot.promptLibrary',
    key: 'ctrl+shift+o',
    mac: 'cmd+shift+o',
    category: 'Prompts',
    description: 'Open prompt library',
  },
  {
    command: 'errpilot.checkForUpdates',
    key: 'ctrl+shift+u',
    mac: 'cmd+shift+u',
    category: 'Settings',
    description: 'Check for updates',
  },
  {
    command: 'errpilot.startOnboarding',
    key: 'ctrl+shift+i',
    mac: 'cmd+shift+i',
    category: 'Help',
    description: 'Start onboarding tutorial',
  },
];

function getCategories(): string[] {
  const categories = new Set(SHORTCUTS.map((s) => s.category));
  return Array.from(categories).sort();
}

function getShortcutsByCategory(category: string): ShortcutEntry[] {
  return SHORTCUTS.filter((s) => s.category === category);
}

function getPlatformKey(shortcut: ShortcutEntry): string {
  return process.platform === 'darwin' ? shortcut.mac : shortcut.key;
}

export async function showShortcutReference(): Promise<void> {
  const categories = getCategories();

  const categoryItems = categories.map((cat) => ({
    label: `$(folder) ${cat}`,
    description: `${getShortcutsByCategory(cat).length} shortcuts`,
    category: cat,
  }));

  categoryItems.push({
    label: '$(list-flat) Show All Shortcuts',
    description: `${SHORTCUTS.length} shortcuts total`,
    category: 'all',
  });

  const selectedCategory = await vscode.window.showQuickPick(categoryItems, {
    placeHolder: 'Browse shortcuts by category',
  });

  if (!selectedCategory) return;

  const shortcuts =
    selectedCategory.category === 'all'
      ? SHORTCUTS
      : getShortcutsByCategory(selectedCategory.category);

  const shortcutItems = shortcuts.map((s) => ({
    label: `$(keyboard) ${s.description}`,
    description: getPlatformKey(s),
    detail: s.command,
    shortcut: s,
  }));

  const selectedShortcut = await vscode.window.showQuickPick(shortcutItems, {
    placeHolder: `${selectedCategory.category === 'all' ? 'All' : selectedCategory.category} shortcuts`,
    matchOnDescription: true,
  });

  if (selectedShortcut) {
    const actions = ['Copy Command', 'Copy Keybinding'];
    const action = await vscode.window.showQuickPick(actions, {
      placeHolder: `Actions for "${selectedShortcut.shortcut.description}"`,
    });

    if (action === 'Copy Command') {
      await vscode.env.clipboard.writeText(selectedShortcut.shortcut.command);
      void vscode.window.showInformationMessage('Command copied to clipboard.');
    } else if (action === 'Copy Keybinding') {
      await vscode.env.clipboard.writeText(getPlatformKey(selectedShortcut.shortcut));
      void vscode.window.showInformationMessage('Keybinding copied to clipboard.');
    }
  }
}

export async function searchShortcuts(query?: string): Promise<void> {
  const filtered = query
    ? SHORTCUTS.filter(
        (s) =>
          s.description.toLowerCase().includes(query.toLowerCase()) ||
          s.command.toLowerCase().includes(query.toLowerCase()) ||
          s.category.toLowerCase().includes(query.toLowerCase())
      )
    : SHORTCUTS;

  if (filtered.length === 0) {
    void vscode.window.showInformationMessage('No shortcuts found.');
    return;
  }

  const items = filtered.map((s) => ({
    label: `$(keyboard) ${s.description}`,
    description: getPlatformKey(s),
    detail: `${s.category} • ${s.command}`,
    shortcut: s,
  }));

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: `Search ${SHORTCUTS.length} shortcuts`,
    matchOnDescription: true,
    matchOnDetail: true,
  });

  if (selected) {
    await vscode.env.clipboard.writeText(getPlatformKey(selected.shortcut));
    void vscode.window.showInformationMessage('Keybinding copied to clipboard.');
  }
}

export function getShortcutCount(): number {
  return SHORTCUTS.length;
}

export function getShortcutCategories(): string[] {
  return getCategories();
}
