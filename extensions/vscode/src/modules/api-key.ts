/**
 * API key storage backed by VS Code SecretStorage.
 *
 * Keys are scoped per provider so switching providers can never send one
 * vendor's credential to another. The old global setting/secret is migrated
 * once to the provider that was active at activation.
 */

import * as vscode from 'vscode';

export const API_KEY_SECRET = 'errpilot.apiKey';
const SECRET_PREFIX = 'errpilot.apiKey.';
const LEGACY_SETTING = 'apiKey';

const cached = new Map<string, string>();

type SecretStore = Pick<vscode.ExtensionContext, 'secrets'>;

function providerKey(provider?: string): string {
  const normalized = String(provider || '').trim();
  return normalized || 'default';
}

function secretName(provider?: string): string {
  return `${SECRET_PREFIX}${providerKey(provider)}`;
}

function currentProvider(): string {
  try {
    return vscode.workspace.getConfiguration('errpilot').get<string>('provider', '') || '';
  } catch {
    return '';
  }
}

export async function initApiKey(context: SecretStore): Promise<void> {
  const provider = currentProvider();
  try {
    const stored = await context.secrets.get(secretName(provider));
    if (stored) {
      cached.set(providerKey(provider), stored);
      await clearLegacyState(context);
      return;
    }

    const legacySecret = await context.secrets.get(API_KEY_SECRET);
    const legacySetting = readLegacySetting();
    const legacy = legacySecret || legacySetting;
    if (legacy) {
      cached.set(providerKey(provider), legacy);
      await context.secrets.store(secretName(provider), legacy);
    }
    await clearLegacyState(context);
  } catch {
    // SecretStorage unavailable: keep working with the legacy setting rather
    // than failing activation.
    const legacy = readLegacySetting();
    if (legacy) cached.set(providerKey(provider), legacy);
  }
}

export function getApiKey(provider?: string): string {
  const requested = provider ?? currentProvider();
  return cached.get(providerKey(requested)) || '';
}

export function getApiKeyMap(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [provider, value] of cached.entries()) {
    if (provider !== 'default' && value) out[provider] = value;
  }
  return out;
}

export async function hasApiKey(context: SecretStore, provider: string): Promise<boolean> {
  const key = providerKey(provider);
  if (cached.has(key)) return Boolean(cached.get(key));
  try {
    const stored = await context.secrets.get(secretName(provider));
    if (!stored) return false;
    cached.set(key, stored);
    return true;
  } catch {
    return false;
  }
}

export async function saveApiKey(value: string, context: SecretStore, provider?: string): Promise<void> {
  const target = provider ?? currentProvider();
  const normalized = String(value || '').trim();
  if (!normalized) {
    await clearApiKey(context, target);
    return;
  }
  cached.set(providerKey(target), normalized);
  await context.secrets.store(secretName(target), normalized);
  await clearLegacyState(context);
}

export async function clearApiKey(context: SecretStore, provider?: string): Promise<void> {
  const target = provider ?? currentProvider();
  cached.delete(providerKey(target));
  await context.secrets.delete(secretName(target));
  await clearLegacyState(context);
}

export async function promptForApiKey(context: SecretStore): Promise<void> {
  const provider = currentProvider() || 'default';
  const value = await vscode.window.showInputBox({
    title: `ErrPilot: Set API Key (${provider})`,
    prompt: 'Stored in VS Code SecretStorage (OS keychain), not in settings.json. Leave empty to clear.',
    password: true,
    ignoreFocusOut: true,
  });
  if (value === undefined) return;
  if (!value.trim()) {
    await clearApiKey(context);
    void vscode.window.showInformationMessage(`ErrPilot API key cleared for ${provider}.`);
    return;
  }
  await saveApiKey(value, context);
  void vscode.window.showInformationMessage(`ErrPilot API key saved securely for ${provider}.`);
}

export async function clearStoredApiKey(context: SecretStore): Promise<void> {
  const provider = currentProvider() || 'default';
  const confirmed = await vscode.window.showWarningMessage(
    `Remove the stored ErrPilot API key for ${provider}?`,
    { modal: true },
    'Remove'
  );
  if (confirmed !== 'Remove') return;
  await clearApiKey(context);
  void vscode.window.showInformationMessage(`ErrPilot API key removed for ${provider}.`);
}

async function clearLegacyState(context: SecretStore): Promise<void> {
  try {
    await context.secrets.delete(API_KEY_SECRET);
  } catch {
    // no legacy secret
  }
  await clearLegacySetting();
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
