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
};

const initialState: State = {
  status: 'Ready',
  steps: 'Idle',
  recent: 'No runs yet.',
  result: 'Run “ErrPilot: Analyze Selection” to get started.',
  diff: 'No diff yet.',
};

function usePulse(text: string) {
  const [pulse, setPulse] = useState('');
  useEffect(() => {
    let frame = 0;
    const id = setInterval(() => {
      frame = (frame + 1) % 4;
      setPulse('.'.repeat(frame));
    }, 400);
    return () => clearInterval(id);
  }, [text]);
  return `${text}${pulse}`;
}

function App() {
  const [state, setState] = useState<State>(initialState);

  useEffect(() => {
    const handler = (event: MessageEvent) => {
      const message = event.data || {};
      setState((prev) => {
        const next = { ...prev };
        if (message.type === 'status') next.status = message.text || 'Ready';
        if (message.type === 'result') {
          next.result = message.text || '';
          next.diff = message.diff || 'No diff found.';
        }
        if (message.type === 'steps') next.steps = message.text || 'Idle';
        if (message.type === 'recent') next.recent = message.text || 'No runs yet.';
        return next;
      });
    };
    window.addEventListener('message', handler);
    vscode.postMessage({ type: 'ready' });
    return () => window.removeEventListener('message', handler);
  }, []);

  const statusText = useMemo(() => {
    if (state.status.toLowerCase().includes('analyzing') || state.status.toLowerCase().includes('running') || state.status.toLowerCase().includes('generating')) {
      return usePulse(state.status);
    }
    return state.status;
  }, [state.status]);

  return (
    <div className="app">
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
          <div className="card-title">Diff</div>
          <pre className="mono">{state.diff}</pre>
          <div className="actions">
            <button onClick={() => vscode.postMessage({ type: 'applyDiff', diff: state.diff })}>Apply</button>
            <button className="secondary" onClick={() => vscode.postMessage({ type: 'copyDiff', diff: state.diff })}>Copy</button>
          </div>
        </div>
      </section>
    </div>
  );
}

const root = createRoot(document.getElementById('root')!);
root.render(<App />);
