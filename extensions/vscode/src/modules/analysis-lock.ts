/**
 * Serialization for analyses that chdir() into a workspace.
 *
 * process.cwd() is global extension-host state: two concurrent analyses
 * targeting different workspaces would race, resolving context/RAG paths
 * against the wrong directory. A strict promise queue keeps cwd scoping
 * correct at the cost of serializing LLM-heavy analyses.
 */
let analysisQueue: Promise<unknown> = Promise.resolve();

export function withAnalysisLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = analysisQueue.then(fn, fn);
  analysisQueue = run.catch(() => { /* never block the queue on failures */ });
  return run;
}

/** Test helper: clear the pending queue between tests. */
export function resetAnalysisLock(): void {
  analysisQueue = Promise.resolve();
}
