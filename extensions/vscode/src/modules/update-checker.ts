import * as vscode from 'vscode';
import * as https from 'https';
import { EXTENSION_ID } from './extension-id';
const MARKETPLACE_API = 'https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery';
const DEFAULT_CHECK_INTERVAL = 24 * 60 * 60 * 1000; // 24 hours
export const MARKETPLACE_QUERY_FLAGS = 0x81; // IncludeVersions | IncludeStatistics

interface MarketplaceExtension {
  name: string;
  version: string;
  publisher: { displayName: string; publisherName: string };
  shortDescription: string;
  releaseDate: string;
  lastUpdated: string;
}

interface ExtensionQueryResponse {
  results: Array<{
    extensions: Array<{
      versions: Array<{ version: string; properties?: Array<{ key: string; value: string }> }>;
      displayName: string;
      description: string;
      publisher: { displayName: string; publisherName: string };
      releaseDate: string;
      lastUpdated: string;
    }>;
  }>;
}

export function compareVersions(a: string, b: string): number {
  const aParts = a.split('.').map(Number);
  const bParts = b.split('.').map(Number);

  for (let i = 0; i < Math.max(aParts.length, bParts.length); i++) {
    const aVal = aParts[i] || 0;
    const bVal = bParts[i] || 0;
    if (aVal > bVal) return 1;
    if (aVal < bVal) return -1;
  }
  return 0;
}

async function fetchMarketplaceVersion(extensionId: string): Promise<string | null> {
  const [publisher, name] = extensionId.split('.');

  return new Promise((resolve) => {
    const postData = JSON.stringify({
      filters: [{ criteria: [{ filterType: 7, value: `${publisher}.${name}` }] }],
      // IncludeVersions (0x1) is required for `versions[]`; statistics alone
      // (0x80) returns an extension object with no versions and made every
      // update check silently no-op.
      flags: MARKETPLACE_QUERY_FLAGS,
    });

    const url = new URL(MARKETPLACE_API);
    url.searchParams.append('api-version', '7.1-preview.1');

    const options = {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json;api-version=7.1-preview.1',
      },
    };

    const req = https.request(url.toString(), options, (res: import('http').IncomingMessage) => {
      let data = '';
      res.on('data', (chunk: Buffer) => (data += chunk));
      res.on('end', () => {
        try {
          const response: ExtensionQueryResponse = JSON.parse(data);
          const extension = response.results?.[0]?.extensions?.[0];
          if (extension?.versions?.[0]?.version) {
            resolve(extension.versions[0].version);
          } else {
            resolve(null);
          }
        } catch {
          resolve(null);
        }
      });
    });

    req.on('error', () => resolve(null));
    req.setTimeout(5000, () => {
      req.destroy();
      resolve(null);
    });

    req.write(postData);
    req.end();
  });
}

export async function checkForUpdates(context: vscode.ExtensionContext): Promise<void> {
  const extension = vscode.extensions.getExtension(EXTENSION_ID);
  if (!extension) return;

  const currentVersion = extension.packageJSON.version;
  const config = vscode.workspace.getConfiguration('errpilot');
  const intervalHours = Number(config.get<number>('updateCheckIntervalHours', 24) || 24);
  const checkInterval = Math.max(1, intervalHours) * 60 * 60 * 1000;
  const lastCheck = context.globalState.get<number>('errpilot.lastUpdateCheck', 0);
  const now = Date.now();

  if (now - lastCheck < checkInterval) {
    return;
  }

  await context.globalState.update('errpilot.lastUpdateCheck', now);

  const marketplaceVersion = await fetchMarketplaceVersion(EXTENSION_ID);
  if (!marketplaceVersion) return;

  if (compareVersions(marketplaceVersion, currentVersion) > 0) {
    const action = await vscode.window.showInformationMessage(
      `ErrPilot v${marketplaceVersion} is available (you have v${currentVersion}). Update now?`,
      'Update',
      'Release Notes',
      'Later'
    );

    if (action === 'Update') {
      await vscode.commands.executeCommand('workbench.extensions.action.installExtension', EXTENSION_ID);
    } else if (action === 'Release Notes') {
      await vscode.commands.executeCommand(
        'vscode.open',
        vscode.Uri.parse(`https://marketplace.visualstudio.com/items/${EXTENSION_ID}/changelog`)
      );
    }
  }
}

export async function showUpdateHistory(context: vscode.ExtensionContext): Promise<void> {
  const extension = vscode.extensions.getExtension(EXTENSION_ID);
  if (!extension) return;

  const currentVersion = extension.packageJSON.version;
  const updateHistory = context.globalState.get<Array<{ version: string; date: string }>>(
    'errpilot.updateHistory',
    []
  );

  const items = [
    {
      label: `$(check) Current: v${currentVersion}`,
      description: 'Installed version',
    },
    ...updateHistory.map((update) => ({
      label: `$(history) v${update.version}`,
      description: new Date(update.date).toLocaleDateString(),
    })),
  ];

  await vscode.window.showQuickPick(items, {
    placeHolder: 'Update history',
  });
}

export function recordUpdate(context: vscode.ExtensionContext, version: string): void {
  const updateHistory = context.globalState.get<Array<{ version: string; date: string }>>(
    'errpilot.updateHistory',
    []
  );

  const existingIndex = updateHistory.findIndex((u) => u.version === version);
  if (existingIndex !== -1) {
    updateHistory.splice(existingIndex, 1);
  }

  updateHistory.unshift({ version, date: new Date().toISOString() });

  if (updateHistory.length > 10) {
    updateHistory.pop();
  }

  void context.globalState.update('errpilot.updateHistory', updateHistory);
}

export async function configureUpdateSettings(): Promise<void> {
  const config = vscode.workspace.getConfiguration('errpilot');
  const currentAutoUpdate = config.get<boolean>('autoCheckUpdates', true);
  const currentCheckInterval = config.get<number>('updateCheckIntervalHours', 24);

  const items = [
    {
      label: currentAutoUpdate ? '$(check)' : '$(circle-large-outline)',
      description: 'Auto-check for updates',
      detail: currentAutoUpdate ? 'Enabled' : 'Disabled',
      action: 'toggleAutoUpdate',
    },
    {
      label: '$(clock)',
      description: 'Check interval',
      detail: `${currentCheckInterval} hours`,
      action: 'changeInterval',
    },
  ];

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: 'Configure update settings',
  });

  if (!selected) return;

  if (selected.action === 'toggleAutoUpdate') {
    await config.update('autoCheckUpdates', !currentAutoUpdate, vscode.ConfigurationTarget.Global);
    void vscode.window.showInformationMessage(
      `Auto-check for updates ${!currentAutoUpdate ? 'enabled' : 'disabled'}`
    );
  } else if (selected.action === 'changeInterval') {
    const intervals = [
      { label: '1 hour', value: 1 },
      { label: '6 hours', value: 6 },
      { label: '12 hours', value: 12 },
      { label: '24 hours', value: 24 },
      { label: '48 hours', value: 48 },
    ];

    const interval = await vscode.window.showQuickPick(
      intervals.map((i) => ({
        label: i.label,
        value: i.value,
      })),
      { placeHolder: 'Select check interval' }
    );

    if (interval) {
      await config.update('updateCheckIntervalHours', interval.value, vscode.ConfigurationTarget.Global);
      void vscode.window.showInformationMessage(`Update check interval set to ${interval.label}`);
    }
  }
}
