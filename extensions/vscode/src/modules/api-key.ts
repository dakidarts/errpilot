/**
 * API key storage backed by VS Code SecretStorage.
 *
 * Keys used to live in `settings.json` (`errpilot.apiKey`), which is synced
 * and readable by other extensions. SecretStorage keeps them in the OS
 * keychain instead. Existing settings are migrated once at activation.
 */

import * as vscode from 'vscode';

export const API_KEY_SECRET = 'errpilot.apiKey';
const LEGACY_SETTING = 'apiKey';

let cachedApiKey = '';

type SecretStore = Pick<vscode.ExtensionContext, 'secrets'>;

export async function initApiKey(context: SecretStore): Promise<void> {
  try {
    const stored = await context.secrets.get(API_KEY_SECRET);
    if (stored) {
      cachedApiKey = stored;
      await clearLegacySetting();
      return;
    }

    const legacy = readLegacySetting();
    if (legacy) {
      cachedApiKey = legacy;
      await context.secrets.store(API_KEY_SECRET, legacy);
      await clearLegacySetting();
    }
  } catch {
    // SecretStorage unavailable: keep working with the legacy setting rather
    // than failing activation.
    cachedApiKey = readLegacySetting();
  }
}

export function getApiKey(): string {
  if (cachedApiKey) return cachedApiKey;
  // Fallback for code paths that run before activation finishes.
  return readLegacySetting();
}

export async function saveApiKey(value: string, context: SecretStore): Promise<void> {
  const normalized = String(value || '').trim();
  if (!normalized) {
    await clearApiKey(context);
    return;
  }
  cachedApiKey = normalized;
  await context.secrets.store(API_KEY_SECRET, normalized);
  await clearLegacySetting();
}

export async function clearApiKey(context: SecretStore): Promise<void> {
  cachedApiKey = '';
  await context.secrets.delete(API_KEY_SECRET);
  await clearLegacySetting();
}

export async function promptForApiKey(context: SecretStore): Promise<void> {
  const value = await vscode.window.showInputBox({
    title: 'ErrPilot: Set API Key',
    prompt: 'Stored in VS Code SecretStorage (OS keychain), not in settings.json. Leave empty to clear.',
    password: true,
    ignoreFocusOut: true,
  });
  if (value === undefined) return;
  if (!value.trim()) {
    await clearApiKey(context);
    void vscode.window.showInformationMessage('ErrPilot API key cleared.');
    return;
  }
  await saveApiKey(value, context);
  void vscode.window.showInformationMessage('ErrPilot API key saved securely.');
}

export async function clearStoredApiKey(context: SecretStore): Promise<void> {
  const confirmed = await vscode.window.showWarningMessage(
    'Remove the stored ErrPilot API key?',
    { modal: true },
    'Remove'
  );
  if (confirmed !== 'Remove') return;
  await clearApiKey(context);
  void vscode.window.showInformationMessage('ErrPilot API key removed.');
}

function readLegacySetting(): string {
  try {
    return vscode.workspace.getConfiguration('errpilot').get<string>(LEGACY_SETTING, '') || '';
  } catch {
    return '';
  }
}

async function clearLegacySetting(): Promise<void> {
  const cfg = vscode.workspace.getConfiguration('errpilot');
  for (const target of [vscode.ConfigurationTarget.Global, vscode.ConfigurationTarget.Workspace]) {
    try {
      await cfg.update(LEGACY_SETTING, undefined, target);
    } catch {
      // No workspace open, or the value was never set — nothing to clear.
    }
  }
}
