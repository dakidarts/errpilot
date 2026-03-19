import { validateAndNormalizeProviderResponse } from './provider-contract.js';

function buildLanePrompt({ lane, errorText, detection, context, mode }) {
  const laneSpec = {
    root_cause: 'Identify likely root cause(s), evidence, and deterministic repro checks.',
    fix_plan: 'Propose a minimal-risk fix plan with ordered implementation steps.',
    risk_review: 'Assess regression/security risk and required validation gates.',
  };

  const modeHint = mode === 'fix'
    ? 'Output should prioritize patch-ready decisions and validation strategy.'
    : 'Output should prioritize diagnostic clarity and next debugging actions.';

  return {
    system: 'You are an expert software incident triage agent. Be concise and evidence-based.',
    user: [
      `Lane: ${lane}`,
      laneSpec[lane] || laneSpec.root_cause,
      modeHint,
      detection?.language && detection.language !== 'unknown' ? `Language: ${detection.language}` : 'Language: unknown',
      detection?.framework ? `Framework: ${detection.framework}` : '',
      '',
      'Error log:',
      errorText,
      context ? `\nAdditional context:\n${context}` : '',
      '\nReturn sections: Findings, Evidence, Actions.',
    ].filter(Boolean).join('\n'),
  };
}

function buildConsensusPrompt({ errorText, laneOutputs, mode }) {
  const modeInstruction = mode === 'fix'
    ? 'Return a final consensus fix response in executable/fix-ready format with tests and rollback notes.'
    : 'Return a final consensus analysis with clear root cause and next action list.';

  return {
    system: 'You merge multiple expert lanes into a single consensus report.',
    user: [
      modeInstruction,
      '',
      'Error log:',
      errorText,
      '',
      'Lane outputs:',
      `Root Cause Lane:\n${laneOutputs.root_cause || '(missing)'}`,
      `Fix Plan Lane:\n${laneOutputs.fix_plan || '(missing)'}`,
      `Risk Review Lane:\n${laneOutputs.risk_review || '(missing)'}`,
      '',
      'Include: consensus, rationale, and confidence notes.',
    ].join('\n'),
  };
}

export async function runMultiAgentTriage({
  errorText,
  detection,
  context,
  mode = 'analyze',
  queryProvider,
  providerConfig,
}) {
  const lanes = ['root_cause', 'fix_plan', 'risk_review'];

  const laneResults = await Promise.all(lanes.map(async (lane) => {
    try {
      const response = await queryProvider(providerConfig, buildLanePrompt({ lane, errorText, detection, context, mode }));
      const normalized = validateAndNormalizeProviderResponse(response);
      return { lane, ok: true, text: normalized.text || '' };
    } catch (error) {
      return { lane, ok: false, text: '', error: error?.message || String(error) };
    }
  }));

  const laneOutputs = {};
  for (const laneResult of laneResults) {
    laneOutputs[laneResult.lane] = laneResult.ok
      ? laneResult.text
      : `Lane failed: ${laneResult.error}`;
  }

  let consensus = '';
  try {
    const consensusResponse = await queryProvider(providerConfig, buildConsensusPrompt({
      errorText,
      laneOutputs,
      mode,
    }));
    const normalized = validateAndNormalizeProviderResponse(consensusResponse);
    consensus = normalized.text || '';
  } catch (error) {
    consensus = [
      'Consensus fallback (model merge unavailable):',
      `- Root Cause: ${laneOutputs.root_cause || 'n/a'}`,
      `- Fix Plan: ${laneOutputs.fix_plan || 'n/a'}`,
      `- Risk Review: ${laneOutputs.risk_review || 'n/a'}`,
      `- Merge failure: ${error?.message || String(error)}`,
    ].join('\n');
  }

  const failed = laneResults.filter((laneResult) => !laneResult.ok).length;
  return {
    lanes: laneOutputs,
    consensus,
    stats: {
      laneCount: lanes.length,
      failedLanes: failed,
      mode,
    },
  };
}
