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
    type: 'openai',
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
  groq: {
    type: 'openai_compat',
    label: 'Groq (LPU inference)',
    baseUrl: 'https://api.groq.com/openai/v1',
    apiKeyEnv: 'GROQ_API_KEY',
    apiKeyConfig: 'groqKey',
    modelConfig: 'groqModel',
  },
  together: {
    type: 'openai_compat',
    label: 'Together AI',
    baseUrl: 'https://api.together.xyz/v1',
    apiKeyEnv: 'TOGETHER_API_KEY',
    apiKeyConfig: 'togetherKey',
    modelConfig: 'togetherModel',
  },
  fireworks: {
    type: 'openai_compat',
    label: 'Fireworks AI',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    apiKeyEnv: 'FIREWORKS_API_KEY',
    apiKeyConfig: 'fireworksKey',
    modelConfig: 'fireworksModel',
  },
  deepinfra: {
    type: 'openai_compat',
    label: 'DeepInfra',
    baseUrl: 'https://api.deepinfra.com/v1/openai',
    apiKeyEnv: 'DEEPINFRA_API_KEY',
    apiKeyConfig: 'deepinfraKey',
    modelConfig: 'deepinfraModel',
  },
  openrouter: {
    type: 'openai_compat',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    apiKeyEnv: 'OPENROUTER_API_KEY',
    apiKeyConfig: 'openrouterKey',
    modelConfig: 'openrouterModel',
  },
  cerebras: {
    type: 'openai_compat',
    label: 'Cerebras',
    baseUrl: 'https://api.cerebras.ai/v1',
    apiKeyEnv: 'CEREBRAS_API_KEY',
    apiKeyConfig: 'cerebrasKey',
    modelConfig: 'cerebrasModel',
  },
  sambanova: {
    type: 'openai_compat',
    label: 'SambaNova',
    baseUrl: 'https://api.sambanova.ai/v1',
    apiKeyEnv: 'SAMBANOVA_API_KEY',
    apiKeyConfig: 'sambanovaKey',
    modelConfig: 'sambanovaModel',
  },
  azure: {
    type: 'openai_compat',
    label: 'Azure OpenAI',
    baseUrl: '',
    apiKeyEnv: 'AZURE_OPENAI_API_KEY',
    apiKeyConfig: 'azureKey',
    modelConfig: 'azureModel',
  },
  perplexity: {
    type: 'openai_compat',
    label: 'Perplexity (Sonar)',
    baseUrl: 'https://api.perplexity.ai',
    apiKeyEnv: 'PERPLEXITY_API_KEY',
    apiKeyConfig: 'perplexityKey',
    modelConfig: 'perplexityModel',
  },
  ai21: {
    type: 'openai_compat',
    label: 'AI21 Labs (Jamba)',
    baseUrl: 'https://api.ai21.com/studio/v1',
    apiKeyEnv: 'AI21_API_KEY',
    apiKeyConfig: 'ai21Key',
    modelConfig: 'ai21Model',
  },
  cohere: {
    type: 'openai_compat',
    label: 'Cohere',
    baseUrl: 'https://api.cohere.ai/compatibility/v1',
    apiKeyEnv: 'COHERE_API_KEY',
    apiKeyConfig: 'cohereKey',
    modelConfig: 'cohereModel',
  },
  huggingface: {
    type: 'openai_compat',
    label: 'Hugging Face Inference',
    baseUrl: 'https://router.huggingface.co/v1',
    apiKeyEnv: 'HF_TOKEN',
    apiKeyConfig: 'huggingfaceKey',
    modelConfig: 'huggingfaceModel',
  },
  bedrock: {
    type: 'openai_compat',
    label: 'AWS Bedrock (OpenAI-compatible)',
    baseUrl: '',
    apiKeyEnv: 'AWS_BEARER_TOKEN_BEDROCK',
    apiKeyConfig: 'bedrockKey',
    modelConfig: 'bedrockModel',
  },
  chutes: {
    type: 'openai_compat',
    label: 'Chutes.ai',
    baseUrl: 'https://llm.chutes.ai/v1',
    apiKeyEnv: 'CHUTES_API_KEY',
    apiKeyConfig: 'chutesKey',
    modelConfig: 'chutesModel',
  },
};

export function getProviderPreset(provider) {
  return PROVIDER_PRESETS[provider] || null;
}

export function getModelDiscoveryMessage(provider, baseUrl = '') {
  if (provider !== 'bedrock') return '';
  if (!baseUrl) return 'Set a region-specific Bedrock base URL before discovering models.';
  if (/bedrock-runtime\./i.test(baseUrl)) {
    return 'Bedrock Runtime does not expose the OpenAI-compatible /models endpoint. Set a model manually or use a Bedrock Mantle endpoint.';
  }
  return '';
}

/**
 * Known model metadata presets.
 * Used for pricing, context window awareness, and capability flags.
 */
export const MODEL_PRESETS = {
  // OpenAI Models
  'gpt-5': {
    contextWindow: 400_000,
    maxOutputTokens: 128_000,
    inputPricePerMTok: 1.25,
    outputPricePerMTok: 10,
    supportsReasoningEffort: true,
    description: 'OpenAI flagship model (reasoning)',
  },
  'gpt-5-mini': {
    contextWindow: 400_000,
    maxOutputTokens: 128_000,
    inputPricePerMTok: 0.25,
    outputPricePerMTok: 2,
    supportsReasoningEffort: true,
    description: 'Fast, cost-efficient GPT-5 variant (reasoning)',
  },
  'gpt-4.1': {
    contextWindow: 1_000_000,
    maxOutputTokens: 32_768,
    inputPricePerMTok: 2,
    outputPricePerMTok: 8,
    supportsReasoningEffort: false,
    description: 'Flagship GPT-4.1 model',
  },
  'gpt-4.1-mini': {
    contextWindow: 1_000_000,
    maxOutputTokens: 32_768,
    inputPricePerMTok: 0.40,
    outputPricePerMTok: 1.60,
    supportsReasoningEffort: false,
    description: 'Fast, affordable GPT-4.1 variant',
  },
  'gpt-4.1-nano': {
    contextWindow: 1_000_000,
    maxOutputTokens: 32_768,
    inputPricePerMTok: 0.10,
    outputPricePerMTok: 0.40,
    supportsReasoningEffort: false,
    description: 'Smallest, fastest GPT-4.1 model',
  },
  'gpt-4o': {
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    inputPricePerMTok: 2.50,
    outputPricePerMTok: 10,
    supportsReasoningEffort: false,
    description: 'GPT-4o multimodal flagship',
  },
  'gpt-4o-mini': {
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    inputPricePerMTok: 0.15,
    outputPricePerMTok: 0.60,
    supportsReasoningEffort: false,
    description: 'Fast, affordable GPT-4o variant',
  },
  'o3': {
    contextWindow: 200_000,
    maxOutputTokens: 100_000,
    inputPricePerMTok: 10,
    outputPricePerMTok: 40,
    supportsReasoningEffort: true,
    description: 'Reasoning model with extended thinking',
  },
  'o3-mini': {
    contextWindow: 200_000,
    maxOutputTokens: 100_000,
    inputPricePerMTok: 1.10,
    outputPricePerMTok: 4.40,
    supportsReasoningEffort: true,
    description: 'Fast reasoning model',
  },
  'o4-mini': {
    contextWindow: 200_000,
    maxOutputTokens: 100_000,
    inputPricePerMTok: 1.10,
    outputPricePerMTok: 4.40,
    supportsReasoningEffort: true,
    description: 'Latest fast reasoning model',
  },

  // Anthropic Models
  'claude-opus-4': {
    contextWindow: 200_000,
    maxOutputTokens: 32_000,
    inputPricePerMTok: 15,
    outputPricePerMTok: 75,
    supportsReasoningEffort: false,
    description: 'Most capable Claude model for complex tasks',
  },
  'claude-sonnet-4': {
    contextWindow: 200_000,
    maxOutputTokens: 64_000,
    inputPricePerMTok: 3,
    outputPricePerMTok: 15,
    supportsReasoningEffort: false,
    description: 'Balanced performance and cost',
  },
  'claude-3-5-sonnet': {
    contextWindow: 200_000,
    maxOutputTokens: 8_192,
    inputPricePerMTok: 3,
    outputPricePerMTok: 15,
    supportsReasoningEffort: false,
    description: 'Previous generation balanced model',
  },
  'claude-3-5-haiku': {
    contextWindow: 200_000,
    maxOutputTokens: 8_192,
    inputPricePerMTok: 0.80,
    outputPricePerMTok: 4,
    supportsReasoningEffort: false,
    description: 'Fast, cost-efficient Claude model',
  },

  // Google Models
  'gemini-2.5-pro': {
    contextWindow: 1_000_000,
    maxOutputTokens: 65_536,
    inputPricePerMTok: 1.25,
    outputPricePerMTok: 10,
    supportsReasoningEffort: true,
    description: 'Most capable Gemini model with thinking',
  },
  'gemini-2.5-flash': {
    contextWindow: 1_000_000,
    maxOutputTokens: 65_536,
    inputPricePerMTok: 0.15,
    outputPricePerMTok: 0.60,
    supportsReasoningEffort: true,
    description: 'Fast, cost-efficient Gemini model',
  },
  'gemini-2.0-flash': {
    contextWindow: 1_000_000,
    maxOutputTokens: 8_192,
    inputPricePerMTok: 0.10,
    outputPricePerMTok: 0.40,
    supportsReasoningEffort: false,
    description: 'Previous generation fast model',
  },

  // Anthropic Models (Claude)
  'claude-sonnet-4-20250514': {
    contextWindow: 200_000,
    maxOutputTokens: 64_000,
    inputPricePerMTok: 3,
    outputPricePerMTok: 15,
    supportsReasoningEffort: false,
    description: 'Claude Sonnet 4 - balanced performance',
  },
  'claude-opus-4-20250514': {
    contextWindow: 200_000,
    maxOutputTokens: 32_000,
    inputPricePerMTok: 15,
    outputPricePerMTok: 75,
    supportsReasoningEffort: false,
    description: 'Claude Opus 4 - most capable model',
  },
  'claude-3-5-sonnet-20241022': {
    contextWindow: 200_000,
    maxOutputTokens: 8_192,
    inputPricePerMTok: 3,
    outputPricePerMTok: 15,
    supportsReasoningEffort: false,
    description: 'Claude 3.5 Sonnet - previous generation',
  },
  'claude-3-5-haiku-20241022': {
    contextWindow: 200_000,
    maxOutputTokens: 8_192,
    inputPricePerMTok: 0.80,
    outputPricePerMTok: 4,
    supportsReasoningEffort: false,
    description: 'Claude 3.5 Haiku - fast and efficient',
  },

  // DeepSeek Models
  'deepseek-chat': {
    contextWindow: 64_000,
    maxOutputTokens: 8_192,
    inputPricePerMTok: 0.14,
    outputPricePerMTok: 0.28,
    supportsReasoningEffort: false,
    description: 'DeepSeek V3 chat model',
  },
  'deepseek-reasoner': {
    contextWindow: 64_000,
    maxOutputTokens: 8_192,
    inputPricePerMTok: 0.55,
    outputPricePerMTok: 2.19,
    supportsReasoningEffort: false,
    description: 'DeepSeek R1 reasoning model',
  },

  // Groq Models (fast inference)
  'llama-3.3-70b-versatile': {
    contextWindow: 128_000,
    maxOutputTokens: 32_768,
    inputPricePerMTok: 0.59,
    outputPricePerMTok: 0.79,
    supportsReasoningEffort: false,
    description: 'Llama 3.3 70B on Groq LPU - fastest inference',
  },
  'llama-3.1-8b-instant': {
    contextWindow: 128_000,
    maxOutputTokens: 8_192,
    inputPricePerMTok: 0.05,
    outputPricePerMTok: 0.08,
    supportsReasoningEffort: false,
    description: 'Llama 3.1 8B on Groq - ultra fast',
  },
  'mixtral-8x7b-32768': {
    contextWindow: 32_768,
    maxOutputTokens: 32_768,
    inputPricePerMTok: 0.24,
    outputPricePerMTok: 0.24,
    supportsReasoningEffort: false,
    description: 'Mixtral 8x7B on Groq',
  },

  // Mistral Models
  'mistral-large-latest': {
    contextWindow: 128_000,
    maxOutputTokens: 32_768,
    inputPricePerMTok: 2,
    outputPricePerMTok: 6,
    supportsReasoningEffort: false,
    description: 'Mistral flagship model',
  },
  'codestral-latest': {
    contextWindow: 256_000,
    maxOutputTokens: 32_768,
    inputPricePerMTok: 0.30,
    outputPricePerMTok: 0.90,
    supportsReasoningEffort: false,
    description: 'Mistral code-specialized model',
  },

  // xAI Models
  'grok-3': {
    contextWindow: 131_072,
    maxOutputTokens: 131_072,
    inputPricePerMTok: 3,
    outputPricePerMTok: 15,
    supportsReasoningEffort: false,
    description: 'xAI Grok 3 - latest model',
  },
  'grok-3-mini': {
    contextWindow: 131_072,
    maxOutputTokens: 131_072,
    inputPricePerMTok: 0.30,
    outputPricePerMTok: 0.50,
    supportsReasoningEffort: true,
    description: 'xAI Grok 3 Mini - fast reasoning',
  },

  // Meta Llama Models
  'llama-4-maverick': {
    contextWindow: 1_000_000,
    maxOutputTokens: 32_768,
    inputPricePerMTok: 0.30,
    outputPricePerMTok: 0.90,
    supportsReasoningEffort: false,
    description: 'Meta Llama 4 Maverick - 17B active parameters',
  },
  'llama-4-scout': {
    contextWindow: 10_000_000,
    maxOutputTokens: 32_768,
    inputPricePerMTok: 0.18,
    outputPricePerMTok: 0.35,
    supportsReasoningEffort: false,
    description: 'Meta Llama 4 Scout - 10M context window',
  },

  // OpenRouter Models
  'anthropic/claude-sonnet-4': {
    contextWindow: 200_000,
    maxOutputTokens: 64_000,
    inputPricePerMTok: 3,
    outputPricePerMTok: 15,
    supportsReasoningEffort: false,
    description: 'Claude Sonnet 4 via OpenRouter',
  },
  'openai/gpt-4o': {
    contextWindow: 128_000,
    maxOutputTokens: 16_384,
    inputPricePerMTok: 2.50,
    outputPricePerMTok: 10,
    supportsReasoningEffort: false,
    description: 'GPT-4o via OpenRouter',
  },
  'google/gemini-2.5-pro': {
    contextWindow: 1_000_000,
    maxOutputTokens: 65_536,
    inputPricePerMTok: 1.25,
    outputPricePerMTok: 10,
    supportsReasoningEffort: true,
    description: 'Gemini 2.5 Pro via OpenRouter',
  },
};

export function listProviderPresets() {
  return Object.entries(PROVIDER_PRESETS).map(([id, preset]) => ({ id, ...preset }));
}

export function getModelPreset(modelId) {
  if (!modelId) return null;
  return MODEL_PRESETS[modelId] || null;
}
