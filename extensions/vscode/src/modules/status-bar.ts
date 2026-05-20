import * as vscode from 'vscode';

const STATUS_BAR_BRAND = '$(shield) ErrPilot';

let statusItem: vscode.StatusBarItem | undefined;
let trustStatusItem: vscode.StatusBarItem | undefined;
let incidentStatusItem: vscode.StatusBarItem | undefined;

export function createStatusBarItems(context: vscode.ExtensionContext, commands: { openSettings: string; openPanel: string }) {
  statusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusItem.text = STATUS_BAR_BRAND;
  statusItem.command = commands.openSettings;
  statusItem.show();
  context.subscriptions.push(statusItem);

  trustStatusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 99);
  context.subscriptions.push(trustStatusItem);

  incidentStatusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 98);
  incidentStatusItem.command = commands.openPanel;
  context.subscriptions.push(incidentStatusItem);

  return { statusItem, trustStatusItem, incidentStatusItem };
}

export function setStatusAll(text: string) {
  if (!statusItem) return;
  statusItem.text = `${STATUS_BAR_BRAND}: ${text}`;
  statusItem.tooltip = text;
}

export function resetStatus() {
  if (statusItem) {
    statusItem.text = STATUS_BAR_BRAND;
    statusItem.tooltip = '';
  }
}

export function updateTrustStatus(trusted: boolean) {
  if (!trustStatusItem) return;
  if (trusted) {
    trustStatusItem.hide();
  } else {
    trustStatusItem.text = '$(lock) Untrusted';
    trustStatusItem.tooltip = 'Workspace is untrusted. ErrPilot cannot apply patches.';
    trustStatusItem.color = new vscode.ThemeColor('statusBarItem.warningBackground');
    trustStatusItem.show();
  }
}

export function updateIncidentBadge(count: number) {
  if (!incidentStatusItem) return;
  if (count > 0) {
    incidentStatusItem.text = `$(error) ${count}`;
    incidentStatusItem.tooltip = `${count} pending incident${count > 1 ? 's' : ''} detected`;
    incidentStatusItem.color = new vscode.ThemeColor('statusBarItem.errorBackground');
    incidentStatusItem.show();
  } else {
    incidentStatusItem.hide();
  }
}

export function disposeStatusBar() {
  if (statusItem) {
    statusItem.dispose();
    statusItem = undefined;
  }
  if (trustStatusItem) {
    trustStatusItem.dispose();
    trustStatusItem = undefined;
  }
  if (incidentStatusItem) {
    incidentStatusItem.dispose();
    incidentStatusItem = undefined;
  }
}
