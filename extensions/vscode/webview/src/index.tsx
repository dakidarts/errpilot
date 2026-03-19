import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';

declare function acquireVsCodeApi(): any;

const vscode = acquireVsCodeApi();

type State = {
  status: string;
  steps: string;
  recent: string;
  result: string;
  diff: string;
  terminal: string;
  terminalLive: string;
  diffFiles: Array<{ filePath: string; patch: string; added: number; removed: number; hunks: number; risk: string; sizeBytes: number; language: string; selected: boolean }>;
};

const initialState: State = {
  status: 'Ready',
  steps: 'Idle',
  recent: 'No runs yet.',
  result: 'Run “ErrPilot: Analyze Selection” to get started.',
  diff: 'No diff yet.',
  terminal: 'No terminal summary yet.',
  terminalLive: 'No terminal stream yet.',
  diffFiles: [],
};

function App() {
  const [state, setState] = useState<State>(initialState);
  const [pulse, setPulse] = useState('');
  const viewMode = (window as any).__ERRPILOT_VIEW__ || 'panel';

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      const message = event.data || {};
      setState((prev) => {
        const next = { ...prev };
        if (message.type === 'status') next.status = message.text || 'Ready';
        if (message.type === 'result') {
          next.result = message.text || '';
          next.diff = message.diff || 'No diff found.';
          if (Array.isArray(message.diffFiles)) {
            next.diffFiles = message.diffFiles.map((item: any) => ({
              filePath: item.filePath,
              patch: item.patch,
              added: item.added ?? 0,
              removed: item.removed ?? 0,
              hunks: item.hunks ?? 0,
              risk: item.risk ?? 'low',
              sizeBytes: item.sizeBytes ?? 0,
              language: item.language ?? 'unknown',
              selected: true,
            }));
          }
        }
        if (message.type === 'steps') next.steps = message.text || 'Idle';
        if (message.type === 'recent') next.recent = message.text || 'No runs yet.';
        if (message.type === 'terminal') next.terminal = message.text || 'No terminal summary yet.';
        if (message.type === 'terminalLive') next.terminalLive = message.text || 'No terminal stream yet.';
        return next;
      });
    };
    window.addEventListener('message', handler);
    vscode.postMessage({ type: 'ready' });
    return () => window.removeEventListener('message', handler);
  }, []);

  useEffect(() => {
    if (state.status.toLowerCase().includes('analyzing') || state.status.toLowerCase().includes('running') || state.status.toLowerCase().includes('generating')) {
      let frame = 0;
      const id = setInterval(() => {
        frame = (frame + 1) % 4;
        setPulse('.'.repeat(frame));
      }, 400);
      return () => clearInterval(id);
    }
    setPulse('');
    return undefined;
  }, [state.status]);

  const statusText = useMemo(() => `${state.status}${pulse}`, [state.status, pulse]);

  const hasFiles = state.diffFiles.length > 0;

  return (
    <div className={`app ${viewMode}`}>
      <header className="header">
        <div>
          <div className="title">ErrPilot</div>
          <div className="subtitle">Enterprise debugging, right inside VS Code</div>
        </div>
        <div className="status">{statusText}</div>
      </header>

      <section className="grid">
        <div className="card">
          <div className="card-title">Result</div>
          <pre className="mono">{state.result}</pre>
        </div>
        <div className="card">
          <div className="card-title">Steps</div>
          <pre className="mono">{state.steps}</pre>
        </div>
        <div className="card">
          <div className="card-title">Recent Runs</div>
          <pre className="mono">{state.recent}</pre>
        </div>
        <div className="card">
          <div className="card-title">Terminal Summary</div>
          <pre className="mono">{state.terminal}</pre>
          <div className="actions">
            <button className="secondary" onClick={() => vscode.postMessage({ type: 'summarizeTerminal' })}>Summarize</button>
          </div>
        </div>
        <div className="card">
          <div className="card-title">Terminal Live Feed</div>
          <pre className="mono terminal-live">{state.terminalLive}</pre>
        </div>
        <div className="card">
          <div className="card-title">Diff</div>
          <pre className="mono">{state.diff}</pre>
          <div className="actions">
            <button onClick={() => vscode.postMessage({ type: 'applyDiff', diff: state.diff })}>Apply</button>
            <button className="secondary" onClick={() => vscode.postMessage({ type: 'copyDiff', diff: state.diff })}>Copy</button>
          </div>
        </div>
        <div className="card">
          <div className="card-title">Fix Review</div>
          {hasFiles ? (
            <div className="review-list">
              {state.diffFiles.map((file, idx) => (
                <div className="review-item" key={`${file.filePath}-${idx}`}>
                  <label>
                    <input
                      type="checkbox"
                      checked={file.selected}
                      onChange={(event) => {
                        const next = [...state.diffFiles];
                        next[idx] = { ...next[idx], selected: event.target.checked };
                        setState((prev) => ({ ...prev, diffFiles: next }));
                      }}
                    />
                    <span>{file.filePath}</span>
                  </label>
                  <div className={`risk risk-${file.risk}`}>{file.risk.toUpperCase()}</div>
                  <div className="stats">{`+${file.added} / -${file.removed} · ${file.hunks} hunks · ${(file.sizeBytes / 1024).toFixed(1)}kb · ${file.language}`}</div>
                  <div className="review-actions">
                    <button className="secondary" onClick={() => vscode.postMessage({ type: 'previewDiff', filePath: file.filePath, patch: file.patch })}>Preview</button>
                  </div>
                </div>
              ))}
              <div className="actions">
                <button onClick={() => vscode.postMessage({ type: 'applyDiff', diff: state.diff, files: state.diffFiles.filter(f => f.selected).map(f => f.filePath) })}>Apply Selected</button>
              </div>
            </div>
          ) : (
            <pre className="mono">No fix files detected.</pre>
          )}
        </div>
      </section>
    </div>
  );
}

const root = createRoot(document.getElementById('root')!);
root.render(<App />);
