import * as vscode from 'vscode';
import * as path from 'path';
import * as fs from 'fs';

export interface SessionEvent {
  timestamp: number;
  type: 'command' | 'edit' | 'save' | 'open' | 'close' | 'error' | 'analysis' | 'fix';
  details: string;
  file?: string;
  line?: number;
  metadata?: Record<string, string>;
}

export interface SessionRecording {
  id: string;
  name: string;
  startTime: number;
  endTime: number;
  events: SessionEvent[];
  workspacePath: string;
  duration: number;
  eventCount: number;
}

const RECORDINGS_DIR = '.errpilot/recordings';
let isRecording = false;
let currentRecording: SessionRecording | null = null;
let eventListeners: vscode.Disposable[] = [];

function getRecordingsDir(): string | undefined {
  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (!workspaceFolders || workspaceFolders.length === 0) {
    return undefined;
  }
  return path.join(workspaceFolders[0].uri.fsPath, RECORDINGS_DIR);
}

function ensureRecordingsDir(): string | undefined {
  const dir = getRecordingsDir();
  if (!dir) return undefined;
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substr(2, 5);
}

function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);

  if (hours > 0) return `${hours}h ${minutes % 60}m`;
  if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
  return `${seconds}s`;
}

export async function startRecording(): Promise<void> {
  if (isRecording) {
    void vscode.window.showWarningMessage('Recording is already in progress.');
    return;
  }

  const workspaceFolders = vscode.workspace.workspaceFolders;
  if (!workspaceFolders || workspaceFolders.length === 0) {
    void vscode.window.showErrorMessage('No workspace folder open.');
    return;
  }

  const name = await vscode.window.showInputBox({
    prompt: 'Session recording name',
    placeHolder: 'e.g., Debug session for issue #123',
    validateInput: (value) => (!value || !value.trim() ? 'Name is required' : null),
  });

  if (!name) return;

  currentRecording = {
    id: generateId(),
    name,
    startTime: Date.now(),
    endTime: 0,
    events: [],
    workspacePath: workspaceFolders[0].uri.fsPath,
    duration: 0,
    eventCount: 0,
  };

  isRecording = true;

  // Register event listeners
  eventListeners.push(
    vscode.workspace.onDidOpenTextDocument((doc) => {
      if (currentRecording && isRecording) {
        currentRecording.events.push({
          timestamp: Date.now(),
          type: 'open',
          details: `Opened ${path.basename(doc.fileName)}`,
          file: doc.fileName,
        });
      }
    })
  );

  eventListeners.push(
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (currentRecording && isRecording) {
        currentRecording.events.push({
          timestamp: Date.now(),
          type: 'save',
          details: `Saved ${path.basename(doc.fileName)}`,
          file: doc.fileName,
        });
      }
    })
  );

  eventListeners.push(
    vscode.workspace.onDidCloseTextDocument((doc) => {
      if (currentRecording && isRecording) {
        currentRecording.events.push({
          timestamp: Date.now(),
          type: 'close',
          details: `Closed ${path.basename(doc.fileName || 'untitled')}`,
          file: doc.fileName,
        });
      }
    })
  );

  eventListeners.push(
    vscode.workspace.onDidChangeTextDocument((e) => {
      if (currentRecording && isRecording) {
        currentRecording.events.push({
          timestamp: Date.now(),
          type: 'edit',
          details: `Edited ${path.basename(e.document.fileName)} (${e.contentChanges.length} changes)`,
          file: e.document.fileName,
        });
      }
    })
  );

  void vscode.window.showInformationMessage(
    `Recording "${name}" started. Use "Stop Recording" to finish.`,
    'Stop Recording'
  ).then((action) => {
    if (action === 'Stop Recording') {
      void stopRecording();
    }
  });
}

export async function stopRecording(): Promise<void> {
  if (!isRecording || !currentRecording) {
    void vscode.window.showWarningMessage('No recording in progress.');
    return;
  }

  currentRecording.endTime = Date.now();
  currentRecording.duration = currentRecording.endTime - currentRecording.startTime;
  currentRecording.eventCount = currentRecording.events.length;

  // Dispose event listeners
  for (const listener of eventListeners) {
    listener.dispose();
  }
  eventListeners = [];

  // Save recording
  const dir = ensureRecordingsDir();
  if (dir) {
    const filename = `${currentRecording.id}.json`;
    const filePath = path.join(dir, filename);
    fs.writeFileSync(filePath, JSON.stringify(currentRecording, null, 2), 'utf8');
  }

  const recording = currentRecording;
  isRecording = false;
  currentRecording = null;

  void vscode.window.showInformationMessage(
    `Recording "${recording.name}" saved. ${recording.eventCount} events over ${formatDuration(recording.duration)}.`
  );
}

export async function showSessionRecordings(): Promise<void> {
  const dir = getRecordingsDir();
  if (!dir || !fs.existsSync(dir)) {
    void vscode.window.showInformationMessage('No session recordings found.');
    return;
  }

  const recordings: SessionRecording[] = [];

  try {
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));
    for (const file of files) {
      const filePath = path.join(dir, file);
      try {
        const content = fs.readFileSync(filePath, 'utf8');
        recordings.push(JSON.parse(content) as SessionRecording);
      } catch {
        // Skip invalid files
      }
    }
  } catch {
    // Directory read failed
  }

  if (recordings.length === 0) {
    void vscode.window.showInformationMessage('No session recordings found.');
    return;
  }

  const sorted = recordings.sort((a, b) => b.startTime - a.startTime);

  const items: Array<{ label: string; description: string; detail: string; recording: SessionRecording | null; action?: string }> = sorted.map((r) => ({
    label: `$(record) ${r.name}`,
    description: formatDuration(r.duration),
    detail: `${r.eventCount} events • ${new Date(r.startTime).toLocaleDateString()}`,
    recording: r,
  }));

  if (isRecording) {
    items.unshift({
      label: '$(stop) Stop Current Recording',
      description: formatDuration(Date.now() - (currentRecording?.startTime || Date.now())),
      detail: `${currentRecording?.events.length || 0} events so far`,
      recording: null,
      action: 'stop',
    });
  }

  items.push({
    label: '$(record) Start New Recording',
    description: 'Record a new session',
    detail: '',
    recording: null,
    action: 'start',
  });

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: `Browse ${sorted.length} session recordings`,
  });

  if (!selected) return;

  if (selected.action === 'start') {
    await startRecording();
    return;
  }

  if (selected.action === 'stop') {
    await stopRecording();
    return;
  }

  const recording = selected.recording;
  if (!recording) return;

  const actions = ['Playback', 'Delete', 'Export'];

  const action = await vscode.window.showQuickPick(actions, {
    placeHolder: `Actions for "${recording.name}"`,
  });

  if (action === 'Playback') {
    await playbackSession(recording);
  } else if (action === 'Delete') {
    const confirm = await vscode.window.showWarningMessage(
      `Delete recording "${recording.name}"?`,
      'Delete',
      'Cancel'
    );

    if (confirm === 'Delete') {
      const filePath = path.join(dir!, `${recording.id}.json`);
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        void vscode.window.showInformationMessage(`Recording "${recording.name}" deleted.`);
      }
    }
  } else if (action === 'Export') {
    const content = JSON.stringify(recording, null, 2);
    await vscode.env.clipboard.writeText(content);
    void vscode.window.showInformationMessage('Recording exported to clipboard.');
  }
}

async function playbackSession(recording: SessionRecording): Promise<void> {
  const events = recording.events;

  if (events.length === 0) {
    void vscode.window.showInformationMessage('No events in this recording.');
    return;
  }

  const eventTypes = Array.from(new Set(events.map((e) => e.type)));
  const summary = [
    `# Session: ${recording.name}`,
    '',
    `**Duration:** ${formatDuration(recording.duration)}`,
    `**Events:** ${recording.eventCount}`,
    `**Start:** ${new Date(recording.startTime).toLocaleString()}`,
    '',
    '## Event Summary',
    ...eventTypes.map((type) => {
      const count = events.filter((e) => e.type === type).length;
      return `- ${type}: ${count}`;
    }),
    '',
    '## Timeline',
    ...events.slice(0, 50).map((e) => {
      const time = new Date(e.timestamp).toLocaleTimeString();
      return `- [${time}] ${e.type}: ${e.details}`;
    }),
    ...(events.length > 50 ? ['', `... and ${events.length - 50} more events`] : []),
  ].join('\n');

  const doc = await vscode.workspace.openTextDocument({
    content: summary,
    language: 'markdown',
  });

  await vscode.window.showTextDocument(doc, { preview: true });
}

export function isCurrentlyRecording(): boolean {
  return isRecording;
}

export function getRecordingStatus(): { isRecording: boolean; name?: string; eventCount: number; duration: number } {
  if (!isRecording || !currentRecording) {
    return { isRecording: false, eventCount: 0, duration: 0 };
  }
  return {
    isRecording: true,
    name: currentRecording.name,
    eventCount: currentRecording.events.length,
    duration: Date.now() - currentRecording.startTime,
  };
}
