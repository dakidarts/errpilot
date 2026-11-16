import * as vscode from 'vscode';
import { ConfigurationTarget } from 'vscode';
import * as apiKey from '../modules/api-key';

function fakeSecrets(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    get: jest.fn(async (key: string) => values.get(key)),
    store: jest.fn(async (key: string, value: string) => {
      values.set(key, value);
    }),
    delete: jest.fn(async (key: string) => {
      values.delete(key);
    }),
    onDidChange: jest.fn(),
    values,
  };
}

function configWithLegacy(legacy: string, provider = '') {
  const update = jest.fn(async () => undefined);
  (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
    get: (key: string, fallback?: unknown) => {
      if (key === 'apiKey') return legacy;
      if (key === 'provider') return provider;
      return fallback;
    },
    update,
  });
  return update;
}

function setProvider(provider: string) {
  (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
    get: (key: string, fallback?: unknown) => (key === 'provider' ? provider : key === 'apiKey' ? '' : fallback),
    update: jest.fn(async () => undefined),
  });
}

describe('api-key SecretStorage', () => {
  let resetSecrets: ReturnType<typeof fakeSecrets>;

  beforeEach(async () => {
    jest.clearAllMocks();
    setProvider('');
    resetSecrets = fakeSecrets();
    for (const provider of ['', 'openai', 'anthropic', 'google']) {
      await apiKey.clearApiKey({ secrets: resetSecrets } as any, provider);
    }
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('migrates a legacy settings key into provider-scoped SecretStorage', async () => {
    const update = configWithLegacy('sk-legacy-key', 'openai');
    const secrets = fakeSecrets();
    await apiKey.initApiKey({ secrets } as any);

    expect(secrets.store).toHaveBeenCalledWith('errpilot.apiKey.openai', 'sk-legacy-key');
    expect(apiKey.getApiKey('openai')).toBe('sk-legacy-key');
    expect(apiKey.getApiKey('anthropic')).toBe('');
    expect(update).toHaveBeenCalledWith('apiKey', undefined, ConfigurationTarget.Global);
    expect(update).toHaveBeenCalledWith('apiKey', undefined, ConfigurationTarget.Workspace);
  });

  it('prefers an existing provider secret over a stale setting', async () => {
    const update = configWithLegacy('sk-old', 'openai');
    const secrets = fakeSecrets({ 'errpilot.apiKey.openai': 'sk-secret' });
    await apiKey.initApiKey({ secrets } as any);

    expect(apiKey.getApiKey('openai')).toBe('sk-secret');
    expect(secrets.store).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalled();
  });

  it('saves and clears keys without touching settings values', async () => {
    configWithLegacy('', '');
    const secrets = fakeSecrets();

    await apiKey.saveApiKey('  sk-new  ', { secrets } as any, 'anthropic');
    expect(apiKey.getApiKey('anthropic')).toBe('sk-new');
    expect(apiKey.getApiKey('openai')).toBe('');
    expect(secrets.store).toHaveBeenCalledWith('errpilot.apiKey.anthropic', 'sk-new');

    await apiKey.clearApiKey({ secrets } as any, 'anthropic');
    expect(apiKey.getApiKey('anthropic')).toBe('');
    expect(secrets.delete).toHaveBeenCalledWith('errpilot.apiKey.anthropic');
  });

  it('exposes provider keys for fallback configuration', async () => {
    configWithLegacy('', '');
    const secrets = fakeSecrets();
    await apiKey.saveApiKey('sk-openai', { secrets } as any, 'openai');
    await apiKey.saveApiKey('sk-anthropic', { secrets } as any, 'anthropic');
    expect(apiKey.getApiKeyMap()).toMatchObject({
      openai: 'sk-openai',
      anthropic: 'sk-anthropic',
    });
  });

  it('does not reuse one provider key after the provider changes', async () => {
    const secrets = fakeSecrets();
    configWithLegacy('sk-openai', 'openai');
    await apiKey.initApiKey({ secrets } as any);
    expect(apiKey.getApiKey()).toBe('sk-openai');

    setProvider('anthropic');
    expect(apiKey.getApiKey()).toBe('');
  });
});
