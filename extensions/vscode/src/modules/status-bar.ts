import * as vscode from 'vscode';

const STATUS_BAR_BRAND = '$(shield) ErrPilot';

let statusItem: vscode.StatusBarItem | undefined;
let trustStatusItem: vscode.StatusBarItem | undefined;
let incidentStatusItem: vscode.StatusBarItem | undefined;
let skillsStatusItem: vscode.StatusBarItem | undefined;

export function createStatusBarItems(context: vscode.ExtensionContext, commands: { openSettings: string; openPanel: string; skillsBrowser?: string }) {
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

  skillsStatusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 97);
  if (commands.skillsBrowser) {
    skillsStatusItem.command = commands.skillsBrowser;
  }
  context.subscriptions.push(skillsStatusItem);

  return { statusItem, trustStatusItem, incidentStatusItem, skillsStatusItem };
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
  if (skillsStatusItem) {
    skillsStatusItem.dispose();
    skillsStatusItem = undefined;
  }
}

export function updateSkillsStatus(enabled: boolean, environment: string, skillCount: number) {
  if (!skillsStatusItem) return;
  if (!enabled) {
    skillsStatusItem.hide();
    return;
  }
  const icon = environment === 'prod' ? '$(warning)' : '$(check)';
  skillsStatusItem.text = `${icon} Skills (${skillCount})`;
  skillsStatusItem.tooltip = `Skills: ${environment} environment • ${skillCount} available`;
  skillsStatusItem.show();
}
