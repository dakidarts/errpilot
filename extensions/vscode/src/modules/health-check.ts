import * as vscode from 'vscode';
import { EXTENSION_ID } from './extension-id';

export interface HealthCheck {
  name: string;
  status: 'pass' | 'warn' | 'fail';
  message: string;
  detail?: string;
  fix?: {
    label: string;
    command: string;
  };
}

export async function runHealthCheck(): Promise<HealthCheck[]> {
  const checks: HealthCheck[] = [];
  const cfg = vscode.workspace.getConfiguration('errpilot');

  // Check 1: Provider configuration
  const provider = cfg.get('provider', '');
  if (!provider) {
    checks.push({
      name: 'Provider Configuration',
      status: 'fail',
      message: 'No AI provider configured',
      detail: 'ErrPilot requires an AI provider to function. Configure Ollama, OpenAI, Anthropic, or another provider.',
      fix: { label: 'Open Settings', command: 'workbench.action.openSettings', },
    });
  } else {
    checks.push({
      name: 'Provider Configuration',
      status: 'pass',
      message: `Provider: ${provider}`,
      detail: 'Provider is configured. Run "Providers Doctor" to test connectivity.',
    });
  }

  // Check 2: Workspace trust
  const isTrusted = vscode.workspace.isTrusted;
  if (!isTrusted) {
    checks.push({
      name: 'Workspace Trust',
      status: 'warn',
      message: 'Workspace is untrusted',
      detail: 'ErrPilot cannot apply patches in an untrusted workspace. Analysis and fix generation still work.',
      fix: { label: 'Manage Trust', command: 'workbench.trust.manage' },
    });
  } else {
    checks.push({
      name: 'Workspace Trust',
      status: 'pass',
      message: 'Workspace is trusted',
    });
  }

  // Check 3: Workspace folders
  const folders = vscode.workspace.workspaceFolders || [];
  if (folders.length === 0) {
    checks.push({
      name: 'Workspace Folders',
      status: 'warn',
      message: 'No workspace folders open',
      detail: 'Open a folder to enable full ErrPilot functionality.',
    });
  } else {
    checks.push({
      name: 'Workspace Folders',
      status: 'pass',
      message: `${folders.length} workspace folder(s) open`,
      detail: folders.map((f) => f.name).join(', '),
    });
  }

  // Check 4: Active editor
  const editor = vscode.window.activeTextEditor;
  if (!editor) {
    checks.push({
      name: 'Active Editor',
      status: 'warn',
      message: 'No active editor',
      detail: 'Open a file to use "Analyze Selection" or "Fix with ErrPilot".',
    });
  } else {
    checks.push({
      name: 'Active Editor',
      status: 'pass',
      message: `Editing: ${editor.document.fileName.split('/').pop()}`,
      detail: `Language: ${editor.document.languageId}`,
    });
  }

  // Check 5: Output channel (disposed immediately; health checks are not a
  // persistent log and repeated runs must not leak channels).
  const outputChannel = vscode.window.createOutputChannel('ErrPilot Health');
  outputChannel.appendLine('[ErrPilot] Health check completed.');
  outputChannel.dispose();

  // Check 6: Extension version
  const extension = vscode.extensions.getExtension(EXTENSION_ID);
  if (extension) {
    checks.push({
      name: 'Extension Version',
      status: 'pass',
      message: `v${extension.packageJSON.version}`,
      detail: `Publisher: ${extension.packageJSON.publisher}`,
    });
  }

  // Check 7: VS Code version
  checks.push({
    name: 'VS Code Version',
    status: 'pass',
    message: vscode.version,
  });

  // Check 8: Node.js version
  checks.push({
    name: 'Node.js Version',
    status: 'pass',
    message: process.version,
  });

  // Check 9: Cache status
  const cacheEnabled = cfg.get('cache', true);
  if (!cacheEnabled) {
    checks.push({
      name: 'Response Cache',
      status: 'warn',
      message: 'Cache is disabled',
      detail: 'Enabling cache improves performance and reduces API calls.',
      fix: { label: 'Enable Cache', command: 'workbench.action.openSettings' },
    });
  } else {
    checks.push({
      name: 'Response Cache',
      status: 'pass',
      message: 'Cache is enabled',
    });
  }

  // Check 10: Telemetry status
  const telemetry = cfg.get('telemetry', false);
  checks.push({
    name: 'Telemetry',
    status: telemetry ? 'pass' : 'warn',
    message: telemetry ? 'Telemetry enabled' : 'Telemetry disabled',
    detail: telemetry
      ? 'Helping improve ErrPilot for everyone.'
      : 'Enable telemetry to help improve ErrPilot (optional).',
  });

  // Check 11: MCP status
  const mcpEnabled = cfg.get('mcpEnabled', false);
  if (mcpEnabled) {
    const mcpServerConfigs = cfg.get('mcpServerConfigs', []);
    const serverCount = Array.isArray(mcpServerConfigs) ? mcpServerConfigs.length : 0;
    checks.push({
      name: 'MCP Integration',
      status: serverCount > 0 ? 'pass' : 'warn',
      message: serverCount > 0 ? `${serverCount} MCP server(s) configured` : 'MCP enabled but no servers configured',
      detail: mcpEnabled ? 'MCP server tool calling is active.' : 'Add MCP servers in settings.',
    });
  } else {
    checks.push({
      name: 'MCP Integration',
      status: 'pass',
      message: 'MCP disabled',
      detail: 'Enable MCP in settings to use server tool calling.',
    });
  }

  // Check 12: RAG status
  const ragEnabled = cfg.get('ragEnabled', false);
  checks.push({
    name: 'RAG Integration',
    status: ragEnabled ? 'pass' : 'warn',
    message: ragEnabled ? 'RAG enabled' : 'RAG disabled',
    detail: ragEnabled
      ? 'Local code/docs citations are included in context.'
      : 'Enable RAG for better context awareness (optional).',
  });

  // Check 13: Self-heal status
  const selfHealEnabled = cfg.get('selfHealEnabled', false);
  checks.push({
    name: 'Self-Healing',
    status: selfHealEnabled ? 'pass' : 'warn',
    message: selfHealEnabled ? 'Self-healing enabled' : 'Self-healing disabled',
    detail: selfHealEnabled
      ? 'Auto fix-validate loop is active.'
      : 'Enable self-healing for automated fix validation (optional).',
  });

  // Check 14: Policy checks
  const policyEnabled = cfg.get('policyEnabled', true);
  checks.push({
    name: 'Policy Checks',
    status: policyEnabled ? 'pass' : 'warn',
    message: policyEnabled ? 'Policy checks enabled' : 'Policy checks disabled',
    detail: policyEnabled
      ? 'Security, license, and style checks are active.'
      : 'Enable policy checks for code quality assurance.',
  });

  // Check 15: Terminal capture
  const terminalCapture = cfg.get('terminalCapture', true);
  checks.push({
    name: 'Terminal Capture',
    status: terminalCapture ? 'pass' : 'warn',
    message: terminalCapture ? 'Terminal capture enabled' : 'Terminal capture disabled',
    detail: terminalCapture
      ? 'Terminal output is being captured for analysis.'
      : 'Enable terminal capture to diagnose runtime errors.',
  });

  return checks;
}

export async function showHealthCheck() {
  const checks = await runHealthCheck();
  const passCount = checks.filter((c) => c.status === 'pass').length;
  const warnCount = checks.filter((c) => c.status === 'warn').length;
  const failCount = checks.filter((c) => c.status === 'fail').length;

  const lines = [
    '# ErrPilot Health Check',
    '',
    `**Status:** ${passCount} passed, ${warnCount} warnings, ${failCount} failures`,
    '',
  ];

  if (failCount > 0) {
    lines.push('## ❌ Failures', '');
    for (const check of checks.filter((c) => c.status === 'fail')) {
      lines.push(`### ${check.name}`, '', `**${check.message}**`, '', check.detail || '', '');
      if (check.fix) {
        lines.push(`[Fix: ${check.fix.label}](command:${check.fix.command})`, '');
      }
    }
  }

  if (warnCount > 0) {
    lines.push('## ⚠️ Warnings', '');
    for (const check of checks.filter((c) => c.status === 'warn')) {
      lines.push(`### ${check.name}`, '', `**${check.message}**`, '', check.detail || '', '');
      if (check.fix) {
        lines.push(`[Fix: ${check.fix.label}](command:${check.fix.command})`, '');
      }
    }
  }

  lines.push('## ✅ Passed', '');
  for (const check of checks.filter((c) => c.status === 'pass')) {
    lines.push(`- **${check.name}:** ${check.message}${check.detail ? ` — ${check.detail}` : ''}`);
  }

  const doc = await vscode.workspace.openTextDocument({
    content: lines.join('\n'),
    language: 'markdown',
  });
  await vscode.window.showTextDocument(doc, { preview: true });
}

export function getHealthSummary(): string {
  const checks = [
    { name: 'Provider', status: vscode.workspace.getConfiguration('errpilot').get('provider', '') ? 'pass' : 'fail' },
    { name: 'Trust', status: vscode.workspace.isTrusted ? 'pass' : 'warn' },
    { name: 'Workspace', status: (vscode.workspace.workspaceFolders || []).length > 0 ? 'pass' : 'warn' },
  ];

  const failCount = checks.filter((c) => c.status === 'fail').length;
  const warnCount = checks.filter((c) => c.status === 'warn').length;

  if (failCount > 0) return `$(error) ${failCount} issue(s)`;
  if (warnCount > 0) return `$(warning) ${warnCount} warning(s)`;
  return '$(check) Healthy';
}
