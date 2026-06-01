import * as vscode from 'vscode';

interface WorkflowCommand {
  label: string;
  description: string;
  detail: string;
  icon: string;
  command: string;
  category: 'analyze' | 'fix' | 'runtime' | 'tools';
}

const WORKFLOW_COMMANDS: WorkflowCommand[] = [
  { label: 'Analyze Selection', description: 'Analyze selected code', detail: 'Send selected code to AI provider for analysis', icon: 'search', command: 'errpilot.analyzeSelection', category: 'analyze' },
  { label: 'Analyze File', description: 'Analyze entire file', detail: 'Send current file to AI provider for analysis', icon: 'file-code', command: 'errpilot.analyzeFile', category: 'analyze' },
  { label: 'Security Audit', description: 'Security audit of file', detail: 'Perform a defensive security audit on the current file', icon: 'shield', command: 'errpilot.securityAudit', category: 'analyze' },
  { label: 'Analyze Log File', description: 'Analyze log file', detail: 'Select and analyze a log file for errors', icon: 'output', command: 'errpilot.analyzeLog', category: 'analyze' },
  { label: 'Fix with ErrPilot', description: 'Fix current file', detail: 'Generate and apply fixes for the current file', icon: 'wand', command: 'errpilot.fixWithErrpilot', category: 'fix' },
  { label: 'Fix Project', description: 'Fix entire project', detail: 'Analyze and propose fixes for the entire project', icon: 'folder-active', command: 'errpilot.fixProject', category: 'fix' },
  { label: 'Fix PWD', description: 'Fix current directory', detail: 'Analyze and propose fixes for files in current directory', icon: 'folder-opened', command: 'errpilot.fixPwd', category: 'fix' },
  { label: 'Self Heal', description: 'Self-healing workflow', detail: 'Run analyze-fix-validate loop automatically', icon: 'heart', command: 'errpilot.selfHeal', category: 'fix' },
  { label: 'Self Heal', description: 'Self-heal (analyze + fix + validate)', detail: 'Same as Self Heal above (apply + validate are part of the loop)', icon: 'check', command: 'errpilot.selfHeal', category: 'fix' },
  { label: 'Pilot Start', description: 'Start runtime pilot', detail: 'Start runtime error monitoring and ingestion', icon: 'play', command: 'errpilot.pilotStart', category: 'runtime' },
  { label: 'Pilot Tail Live', description: 'Live feed', detail: 'Stream runtime events in real-time', icon: 'broadcast', command: 'errpilot.pilotTailLive', category: 'runtime' },
  { label: 'Pilot Explain', description: 'Explain last error', detail: 'Get AI explanation for the last runtime error', icon: 'lightbulb', command: 'errpilot.pilotExplainLastError', category: 'runtime' },
  { label: 'Runtime Intel', description: 'Runtime intelligence', detail: 'Get runtime intelligence snapshot', icon: 'graph', command: 'errpilot.runtimeIntel', category: 'runtime' },
  { label: 'Attach Process', description: 'Attach to process', detail: 'Attach to a running process for live debugging', icon: 'debug', command: 'errpilot.attachProcess', category: 'runtime' },
  { label: 'Patch Preview', description: 'Preview patches', detail: 'Preview proposed patches from incidents', icon: 'diff', command: 'errpilot.patchPreview', category: 'tools' },
  { label: 'Diff Intel', description: 'Diff intelligence', detail: 'Get intelligence on code diffs', icon: 'git-compare', command: 'errpilot.diffIntel', category: 'tools' },
  { label: 'Timeline', description: 'Incident timeline', detail: 'View runtime incident timeline', icon: 'history', command: 'errpilot.timeline', category: 'tools' },
  { label: 'Memory Suggest', description: 'Team memory suggestions', detail: 'Get suggestions from team memory', icon: 'brain', command: 'errpilot.memorySuggest', category: 'tools' },
  { label: 'Providers Doctor', description: 'Check providers', detail: 'Run health check on all configured providers', icon: 'heart', command: 'errpilot.providersDoctor', category: 'tools' },
  { label: 'Summarize Terminal', description: 'Terminal summary', detail: 'Summarize terminal output with AI', icon: 'terminal', command: 'errpilot.summarizeTerminal', category: 'tools' },
  { label: 'Rollback Patch', description: 'Undo applied patch', detail: 'Browse and rollback previously applied patches', icon: 'history', command: 'errpilot.rollbackPatch', category: 'tools' },
  { label: 'Cancel Operation', description: 'Cancel running operation', detail: 'Stop the current long-running analysis or fix', icon: 'debug-stop', command: 'errpilot.cancelOperation', category: 'tools' },
];

const CATEGORY_ICONS: Record<string, string> = {
  analyze: '$(search)',
  fix: '$(wand)',
  runtime: '$(play)',
  tools: '$(tools)',
};

export async function showWorkflowQuickPick() {
  const items = WORKFLOW_COMMANDS.map((cmd) => ({
    label: `${CATEGORY_ICONS[cmd.category]} ${cmd.label}`,
    description: cmd.description,
    detail: cmd.detail,
    command: cmd.command,
    category: cmd.category,
  }));

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: 'Select an ErrPilot workflow...',
    matchOnDescription: true,
    matchOnDetail: true,
  });

  if (selected) {
    void vscode.commands.executeCommand(selected.command);
  }
}
