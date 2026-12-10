import type { ExtensionSettings, ProviderPreset, TargetLanguageOption } from './types';

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    requiresApiKey: true,
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    requiresApiKey: true,
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'google/gemini-2.0-flash-001',
    requiresApiKey: true,
  },
  {
    id: 'siliconflow',
    name: 'SiliconFlow (硅基流动)',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'Qwen/Qwen2.5-7B-Instruct',
    requiresApiKey: true,
  },
  {
    id: 'ollama',
    name: 'Ollama (本地)',
    baseUrl: 'http://localhost:11434/v1',
    defaultModel: 'qwen2.5:7b',
    requiresApiKey: false,
    note: '无需 API Key，需确保本地 Ollama 服务正在运行。',
  },
  {
    id: 'custom',
    name: '自定义 (OpenAI 兼容)',
    baseUrl: '',
    defaultModel: '',
    requiresApiKey: true,
  },
];

export const TARGET_LANGUAGES: TargetLanguageOption[] = [
  { code: 'zh-CN', label: '简体中文', promptName: 'Simplified Chinese (简体中文)' },
  { code: 'zh-TW', label: '繁體中文', promptName: 'Traditional Chinese (繁體中文)' },
  { code: 'ja', label: '日本語', promptName: 'Japanese (日本語)' },
  { code: 'ko', label: '한국어', promptName: 'Korean (한국어)' },
  { code: 'en', label: 'English', promptName: 'English' },
  { code: 'fr', label: 'Français', promptName: 'French (Français)' },
  { code: 'de', label: 'Deutsch', promptName: 'German (Deutsch)' },
  { code: 'es', label: 'Español', promptName: 'Spanish (Español)' },
  { code: 'ru', label: 'Русский', promptName: 'Russian (Русский)' },
  { code: 'custom', label: '自定义语言...', promptName: 'Custom' },
];

export const DEFAULT_SETTINGS: ExtensionSettings = {
  providerId: 'openai',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
  temperature: 0.2,
  maxConcurrency: 3,
  targetLang: 'zh-CN',
  customTargetLang: '',
  displayMode: 'side-by-side',
  autoTranslate: false,
  stream: true,
  customSystemPrompt: '',
};

export const STORAGE_KEYS = {
  SETTINGS: 'hnt_settings_v1',
  CACHE: 'hnt_cache_v1',
} as const;

export const MAX_CACHE_ENTRIES = 500;
export const TITLE_BATCH_SIZE = 12;

export function resolveTargetLanguageName(settings: Pick<ExtensionSettings, 'targetLang' | 'customTargetLang'>): string {
  if (settings.targetLang === 'custom') {
    const custom = settings.customTargetLang.trim();
    return custom || 'Simplified Chinese (简体中文)';
  }
  const found = TARGET_LANGUAGES.find((l) => l.code === settings.targetLang);
  return found ? found.promptName : settings.targetLang;
}

export function resolveTargetLanguageKey(settings: Pick<ExtensionSettings, 'targetLang' | 'customTargetLang'>): string {
  if (settings.targetLang === 'custom') {
    return `custom:${settings.customTargetLang.trim() || 'default'}`;
  }
  return settings.targetLang;
}
