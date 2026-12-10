import { PROVIDER_PRESETS, TARGET_LANGUAGES } from '../shared/constants';
import { getSettings, saveSettings } from '../shared/storage';
import type { BackgroundRequest, BackgroundResponse, DisplayMode } from '../shared/types';

async function sendBackground<T>(message: BackgroundRequest): Promise<BackgroundResponse<T>> {
  return chrome.runtime.sendMessage(message) as Promise<BackgroundResponse<T>>;
}

async function initOptions(): Promise<void> {
  const form = document.getElementById('settings-form') as HTMLFormElement;
  const presetSelect = document.getElementById('provider-preset') as HTMLSelectElement;
  const providerNote = document.getElementById('provider-note') as HTMLParagraphElement;
  const baseUrlInput = document.getElementById('base-url') as HTMLInputElement;
  const apiKeyInput = document.getElementById('api-key') as HTMLInputElement;
  const toggleKeyBtn = document.getElementById('toggle-key') as HTMLButtonElement;
  const modelInput = document.getElementById('model') as HTMLInputElement;
  const temperatureInput = document.getElementById('temperature') as HTMLInputElement;
  const targetLangSelect = document.getElementById('target-lang') as HTMLSelectElement;
  const customLangField = document.getElementById('custom-lang-field') as HTMLDivElement;
  const customLangInput = document.getElementById('custom-target-lang') as HTMLInputElement;
  const displayModeSelect = document.getElementById('display-mode') as HTMLSelectElement;
  const maxConcurrencyInput = document.getElementById('max-concurrency') as HTMLInputElement;
  const streamCheckbox = document.getElementById('stream-output') as HTMLInputElement;
  const autoTranslateCheckbox = document.getElementById('auto-translate') as HTMLInputElement;
  const customPromptTextarea = document.getElementById('custom-prompt') as HTMLTextAreaElement;
  const testBtn = document.getElementById('test-btn') as HTMLButtonElement;
  const testStatus = document.getElementById('test-status') as HTMLSpanElement;
  const saveStatus = document.getElementById('save-status') as HTMLSpanElement;
  const cacheCountEl = document.getElementById('cache-count') as HTMLElement;
  const clearCacheBtn = document.getElementById('clear-cache-btn') as HTMLButtonElement;

  // Populate provider presets
  for (const preset of PROVIDER_PRESETS) {
    const opt = document.createElement('option');
    opt.value = preset.id;
    opt.textContent = preset.name;
    presetSelect.appendChild(opt);
  }

  // Populate target languages
  for (const lang of TARGET_LANGUAGES) {
    const opt = document.createElement('option');
    opt.value = lang.code;
    opt.textContent = lang.label;
    targetLangSelect.appendChild(opt);
  }

  const updateCustomLangVisibility = () => {
    customLangField.classList.toggle('hidden', targetLangSelect.value !== 'custom');
  };

  const updateProviderNote = (providerId: string) => {
    const found = PROVIDER_PRESETS.find((p) => p.id === providerId);
    providerNote.textContent = found?.note ?? '';
  };

  const settings = await getSettings();
  presetSelect.value = settings.providerId;
  baseUrlInput.value = settings.baseUrl;
  apiKeyInput.value = settings.apiKey;
  modelInput.value = settings.model;
  temperatureInput.value = String(settings.temperature);
  targetLangSelect.value = settings.targetLang;
  customLangInput.value = settings.customTargetLang;
  displayModeSelect.value = settings.displayMode;
  maxConcurrencyInput.value = String(settings.maxConcurrency);
  streamCheckbox.checked = settings.stream;
  autoTranslateCheckbox.checked = settings.autoTranslate;
  customPromptTextarea.value = settings.customSystemPrompt;

  updateProviderNote(settings.providerId);
  updateCustomLangVisibility();

  // Refresh cache stats
  const refreshCacheStats = async () => {
    const res = await sendBackground<{ count: number }>({ type: 'GET_CACHE_STATS' });
    if (res.ok) {
      cacheCountEl.textContent = String(res.data.count);
    }
  };
  await refreshCacheStats();

  presetSelect.addEventListener('change', () => {
    const preset = PROVIDER_PRESETS.find((p) => p.id === presetSelect.value);
    updateProviderNote(presetSelect.value);
    if (preset && preset.id !== 'custom') {
      baseUrlInput.value = preset.baseUrl;
      modelInput.value = preset.defaultModel;
    }
  });

  targetLangSelect.addEventListener('change', updateCustomLangVisibility);

  toggleKeyBtn.addEventListener('click', () => {
    const isHidden = apiKeyInput.type === 'password';
    apiKeyInput.type = isHidden ? 'text' : 'password';
    toggleKeyBtn.textContent = isHidden ? '隐藏' : '显示';
  });

  testBtn.addEventListener('click', async () => {
    testBtn.disabled = true;
    testStatus.className = 'status-text';
    testStatus.textContent = '正在测试连接...';

    const res = await sendBackground<{ reply: string; latencyMs: number }>({
      type: 'TEST_CONNECTION',
      payload: {
        baseUrl: baseUrlInput.value.trim(),
        apiKey: apiKeyInput.value.trim(),
        model: modelInput.value.trim(),
      },
    });

    testBtn.disabled = false;
    if (res.ok) {
      testStatus.className = 'status-text ok';
      testStatus.textContent = `连接成功 (${res.data.latencyMs}ms) — 返回: ${res.data.reply}`;
    } else {
      testStatus.className = 'status-text err';
      testStatus.textContent = `连接失败：${res.error}`;
    }
  });

  clearCacheBtn.addEventListener('click', async () => {
    await sendBackground({ type: 'CLEAR_CACHE' });
    await refreshCacheStats();
    saveStatus.className = 'status-text ok';
    saveStatus.textContent = '本地翻译缓存已清空';
    window.setTimeout(() => {
      saveStatus.textContent = '';
    }, 2500);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const temperature = Math.max(0, Math.min(1, Number(temperatureInput.value) || 0.2));
    const maxConcurrency = Math.max(1, Math.min(8, Math.round(Number(maxConcurrencyInput.value) || 3)));

    await saveSettings({
      providerId: presetSelect.value,
      baseUrl: baseUrlInput.value.trim(),
      apiKey: apiKeyInput.value.trim(),
      model: modelInput.value.trim(),
      temperature,
      maxConcurrency,
      targetLang: targetLangSelect.value,
      customTargetLang: customLangInput.value.trim(),
      displayMode: displayModeSelect.value as DisplayMode,
      stream: streamCheckbox.checked,
      autoTranslate: autoTranslateCheckbox.checked,
      customSystemPrompt: customPromptTextarea.value.trim(),
    });

    saveStatus.className = 'status-text ok';
    saveStatus.textContent = '设置已保存！';
    window.setTimeout(() => {
      saveStatus.textContent = '';
    }, 2500);
  });
}

void initOptions();
