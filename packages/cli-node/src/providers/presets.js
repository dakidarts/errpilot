/**
 * Provider presets and metadata.
 */

export const PROVIDER_PRESETS = {
  ollama: {
    type: 'ollama',
  },
  openai: {
    type: 'openai_compat',
    baseUrl: 'https://api.openai.com/v1',
    apiKeyEnv: 'OPENAI_API_KEY',
    apiKeyConfig: 'openaiKey',
    modelConfig: 'openaiModel',
  },
  anthropic: {
    type: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    apiKeyEnv: 'ANTHROPIC_API_KEY',
    apiKeyConfig: 'anthropicKey',
    modelConfig: 'anthropicModel',
  },
  google: {
    type: 'google',
    baseUrl: 'https://generativelanguage.googleapis.com',
    apiKeyEnv: 'GOOGLE_API_KEY',
    apiKeyConfig: 'googleKey',
    modelConfig: 'googleModel',
  },
  mistral: {
    type: 'openai_compat',
    baseUrl: 'https://api.mistral.ai/v1',
    apiKeyEnv: 'MISTRAL_API_KEY',
    apiKeyConfig: 'mistralKey',
    modelConfig: 'mistralModel',
  },
  deepseek: {
    type: 'openai_compat',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKeyEnv: 'DEEPSEEK_API_KEY',
    apiKeyConfig: 'deepseekKey',
    modelConfig: 'deepseekModel',
  },
  alibaba: {
    type: 'openai_compat',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    apiKeyEnv: 'DASHSCOPE_API_KEY',
    apiKeyConfig: 'alibabaKey',
    modelConfig: 'alibabaModel',
  },
  kimi: {
    type: 'openai_compat',
    baseUrl: 'https://api.moonshot.cn/v1',
    apiKeyEnv: 'MOONSHOT_API_KEY',
    apiKeyConfig: 'kimiKey',
    modelConfig: 'kimiModel',
  },
  minimax: {
    type: 'openai_compat',
    baseUrl: 'https://api.minimax.chat/v1',
    apiKeyEnv: 'MINIMAX_API_KEY',
    apiKeyConfig: 'minimaxKey',
    modelConfig: 'minimaxModel',
  },
  zhipu: {
    type: 'openai_compat',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    apiKeyEnv: 'ZHIPU_API_KEY',
    apiKeyConfig: 'zhipuKey',
    modelConfig: 'zhipuModel',
  },
  nvidia: {
    type: 'openai_compat',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    apiKeyEnv: 'NVIDIA_API_KEY',
    apiKeyConfig: 'nvidiaKey',
    modelConfig: 'nvidiaModel',
  },
  meta: {
    type: 'openai_compat',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    apiKeyEnv: 'NVIDIA_API_KEY',
    apiKeyConfig: 'nvidiaKey',
    modelConfig: 'metaModel',
  },
  nemotron: {
    type: 'openai_compat',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    apiKeyEnv: 'NVIDIA_API_KEY',
    apiKeyConfig: 'nvidiaKey',
    modelConfig: 'nemotronModel',
  },
  compat: {
    type: 'openai_compat',
    baseUrl: '',
    apiKeyEnv: 'ERRPILOT_API_KEY',
    apiKeyConfig: 'compatKey',
    modelConfig: 'compatModel',
  },
};

export function getProviderPreset(provider) {
  return PROVIDER_PRESETS[provider] || null;
}
