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

function configWithLegacy(legacy: string) {
  const update = jest.fn(async () => undefined);
  (vscode.workspace.getConfiguration as jest.Mock).mockReturnValue({
    get: (key: string, fallback?: unknown) => (key === 'apiKey' ? legacy : fallback),
    update,
  });
  return update;
}

describe('api-key SecretStorage', () => {
  let resetSecrets: ReturnType<typeof fakeSecrets>;

  beforeEach(async () => {
    jest.clearAllMocks();
    resetSecrets = fakeSecrets();
    await apiKey.clearApiKey({ secrets: resetSecrets } as any);
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('migrates a legacy settings key into SecretStorage and clears it', async () => {
    const update = configWithLegacy('sk-legacy-key');
    const secrets = fakeSecrets();
    await apiKey.initApiKey({ secrets } as any);

    expect(secrets.store).toHaveBeenCalledWith(apiKey.API_KEY_SECRET, 'sk-legacy-key');
    expect(apiKey.getApiKey()).toBe('sk-legacy-key');
    expect(update).toHaveBeenCalledWith('apiKey', undefined, ConfigurationTarget.Global);
    expect(update).toHaveBeenCalledWith('apiKey', undefined, ConfigurationTarget.Workspace);
  });

  it('prefers an existing secret over a stale setting', async () => {
    const update = configWithLegacy('sk-old');
    const secrets = fakeSecrets({ 'errpilot.apiKey': 'sk-secret' });
    await apiKey.initApiKey({ secrets } as any);

    expect(apiKey.getApiKey()).toBe('sk-secret');
    expect(secrets.store).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalled();
  });

  it('saves and clears keys without touching settings values', async () => {
    configWithLegacy('');
    const secrets = fakeSecrets();

    await apiKey.saveApiKey('  sk-new  ', { secrets } as any);
    expect(apiKey.getApiKey()).toBe('sk-new');
    expect(secrets.store).toHaveBeenCalledWith(apiKey.API_KEY_SECRET, 'sk-new');

    await apiKey.clearApiKey({ secrets } as any);
    expect(apiKey.getApiKey()).toBe('');
    expect(secrets.delete).toHaveBeenCalledWith(apiKey.API_KEY_SECRET);
  });
});
