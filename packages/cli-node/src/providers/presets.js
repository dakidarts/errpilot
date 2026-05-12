/**
 * Provider presets and metadata.
 */

export const PROVIDER_PRESETS = {
  ollama: {
    type: 'ollama',
    label: 'Ollama (local)',
  },
  lmstudio: {
    type: 'lmstudio',
    label: 'LM Studio (local)',
  },
  openai: {
    type: 'openai_compat',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    apiKeyEnv: 'OPENAI_API_KEY',
    apiKeyConfig: 'openaiKey',
    modelConfig: 'openaiModel',
  },
  anthropic: {
    type: 'anthropic',
    label: 'Anthropic',
    baseUrl: 'https://api.anthropic.com',
    apiKeyEnv: 'ANTHROPIC_API_KEY',
    apiKeyConfig: 'anthropicKey',
    modelConfig: 'anthropicModel',
  },
  google: {
    type: 'google',
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
    apiKeyEnv: 'GOOGLE_API_KEY',
    apiKeyConfig: 'googleKey',
    modelConfig: 'googleModel',
  },
  mistral: {
    type: 'openai_compat',
    label: 'Mistral',
    baseUrl: 'https://api.mistral.ai/v1',
    apiKeyEnv: 'MISTRAL_API_KEY',
    apiKeyConfig: 'mistralKey',
    modelConfig: 'mistralModel',
  },
  deepseek: {
    type: 'openai_compat',
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKeyEnv: 'DEEPSEEK_API_KEY',
    apiKeyConfig: 'deepseekKey',
    modelConfig: 'deepseekModel',
  },
  xai: {
    type: 'openai_compat',
    label: 'xAI (Grok)',
    baseUrl: 'https://api.x.ai/v1',
    apiKeyEnv: 'XAI_API_KEY',
    apiKeyConfig: 'xaiKey',
    modelConfig: 'xaiModel',
  },
  alibaba: {
    type: 'openai_compat',
    label: 'Alibaba DashScope (Qwen)',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKeyEnv: 'DASHSCOPE_API_KEY',
    apiKeyConfig: 'alibabaKey',
    modelConfig: 'alibabaModel',
  },
  kimi: {
    type: 'openai_compat',
    label: 'Kimi (Moonshot)',
    baseUrl: 'https://api.moonshot.cn/v1',
    apiKeyEnv: 'MOONSHOT_API_KEY',
    apiKeyConfig: 'kimiKey',
    modelConfig: 'kimiModel',
  },
  minimax: {
    type: 'openai_compat',
    label: 'MiniMax',
    baseUrl: 'https://api.minimax.chat/v1',
    apiKeyEnv: 'MINIMAX_API_KEY',
    apiKeyConfig: 'minimaxKey',
    modelConfig: 'minimaxModel',
  },
  zai: {
    type: 'openai_compat',
    label: 'Z.ai (GLM)',
    baseUrl: 'https://api.z.ai/api/paas/v4',
    apiKeyEnv: 'ZAI_API_KEY',
    apiKeyConfig: 'zaiKey',
    modelConfig: 'zaiModel',
  },
  nvidia: {
    type: 'openai_compat',
    label: 'NVIDIA NIM',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    apiKeyEnv: 'NVIDIA_API_KEY',
    apiKeyConfig: 'nvidiaKey',
    modelConfig: 'nvidiaModel',
  },
  'meta-llama': {
    type: 'openai_compat',
    label: 'Meta Llama API (official)',
    baseUrl: 'https://api.llama.com/v1',
    apiKeyEnv: 'LLAMA_API_KEY',
    apiKeyConfig: 'llamaKey',
    modelConfig: 'llamaModel',
  },
  meta: {
    type: 'openai_compat',
    label: 'Meta (via NIM)',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    apiKeyEnv: 'NVIDIA_API_KEY',
    apiKeyConfig: 'nvidiaKey',
    modelConfig: 'metaModel',
  },
  nemotron: {
    type: 'openai_compat',
    label: 'Nemotron (via NIM)',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    apiKeyEnv: 'NVIDIA_API_KEY',
    apiKeyConfig: 'nvidiaKey',
    modelConfig: 'nemotronModel',
  },
  'openai-compatible': {
    type: 'openai_compat',
    label: 'OpenAI-Compatible',
    baseUrl: '',
    apiKeyEnv: 'ERRPILOT_API_KEY',
    apiKeyConfig: 'openaiCompatibleKey',
    modelConfig: 'openaiCompatibleModel',
  },
  compat: {
    type: 'openai_compat',
    label: 'Compat (deprecated)',
    baseUrl: '',
    apiKeyEnv: 'ERRPILOT_API_KEY',
    apiKeyConfig: 'compatKey',
    modelConfig: 'compatModel',
    deprecated: true,
  },
};

export function getProviderPreset(provider) {
  return PROVIDER_PRESETS[provider] || null;
}

/**
 * Known model metadata presets.
 * Used for pricing, context window awareness, and capability flags.
 */
export const MODEL_PRESETS = {
  'gpt-5.5': {
    contextWindow: 1_000_000,
    maxOutputTokens: 128_000,
    inputPricePerMTok: 5,
    outputPricePerMTok: 30,
    supportsReasoningEffort: true,
    description: 'OpenAI flagship model for coding and professional work',
  },
  'gpt-5.5-pro': {
    contextWindow: 1_000_000,
    maxOutputTokens: 128_000,
    inputPricePerMTok: 30,
    outputPricePerMTok: 180,
    supportsReasoningEffort: true,
    description: 'Higher accuracy variant of GPT-5.5',
  },
  'gpt-5.5-cyber': {
    contextWindow: 1_000_000,
    maxOutputTokens: 128_000,
    inputPricePerMTok: 5,
    outputPricePerMTok: 30,
    supportsReasoningEffort: true,
    tacRequired: true,
    description: 'Trusted Access for Cyber variant (preview)',
  },
  'gpt-5.4': {
    contextWindow: 1_000_000,
    maxOutputTokens: 128_000,
    inputPricePerMTok: 2.5,
    outputPricePerMTok: 15,
    supportsReasoningEffort: true,
    description: 'Affordable model for coding and professional work',
  },
  'gpt-5.4-mini': {
    contextWindow: 400_000,
    maxOutputTokens: 128_000,
    inputPricePerMTok: 0.75,
    outputPricePerMTok: 4.5,
    supportsReasoningEffort: true,
    description: 'Fast, cost-efficient mini model',
  },
  'gpt-4.1-mini': {
    contextWindow: 1_000_000,
    maxOutputTokens: 32_768,
    inputPricePerMTok: 0.4,
    outputPricePerMTok: 1.6,
    supportsReasoningEffort: false,
    description: 'Legacy mini model',
  },
};

export function listProviderPresets() {
  return Object.entries(PROVIDER_PRESETS).map(([id, preset]) => ({ id, ...preset }));
}

export function getModelPreset(modelId) {
  if (!modelId) return null;
  return MODEL_PRESETS[modelId] || null;
}
