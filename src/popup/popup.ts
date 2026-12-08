import { isLocalhostUrl } from '../background/llm-client';
import { TARGET_LANGUAGES } from '../shared/constants';
import { getSettings, saveSettings } from '../shared/storage';
import type { ContentRequest, DisplayMode, PageStatus } from '../shared/types';

async function getActiveTab(): Promise<chrome.tabs.Tab | undefined> {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0];
}

async function sendToTab<T>(tabId: number, msg: ContentRequest): Promise<T | null> {
  try {
    return (await chrome.tabs.sendMessage(tabId, msg)) as T;
  } catch {
    return null;
  }
}

async function initPopup(): Promise<void> {
  const settings = await getSettings();

  const openOptionsBtn = document.getElementById('open-options') as HTMLButtonElement;
  const warningEl = document.getElementById('api-warning') as HTMLDivElement;
  const warningOptionsBtn = document.getElementById('warning-options-btn') as HTMLButtonElement;
  const modeGroup = document.getElementById('mode-group') as HTMLDivElement;
  const langSelect = document.getElementById('target-lang') as HTMLSelectElement;
  const translateBtn = document.getElementById('translate-btn') as HTMLButtonElement;
  const pageHint = document.getElementById('page-hint') as HTMLParagraphElement;
  const modelBadge = document.getElementById('model-badge') as HTMLSpanElement;

  const openOptions = () => {
    void chrome.runtime.openOptionsPage();
  };
  openOptionsBtn.addEventListener('click', openOptions);
  warningOptionsBtn.addEventListener('click', openOptions);

  // Show API key warning if remote endpoint has no key
  if (!settings.apiKey.trim() && !isLocalhostUrl(settings.baseUrl)) {
    warningEl.classList.remove('hidden');
  }

  modelBadge.textContent = settings.model ? `模型：${settings.model}` : '未配置模型';

  // Populate languages
  for (const lang of TARGET_LANGUAGES) {
    const opt = document.createElement('option');
    opt.value = lang.code;
    opt.textContent = lang.label;
    langSelect.appendChild(opt);
  }
  langSelect.value = settings.targetLang;

  const setActiveModeUI = (mode: DisplayMode) => {
    modeGroup.querySelectorAll<HTMLButtonElement>('.seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    });
  };
  setActiveModeUI(settings.displayMode);

  const tab = await getActiveTab();
  const isHNTab = Boolean(tab?.id && tab.url?.startsWith('https://news.ycombinator.com'));
  let isTranslating = false;

  const refreshPageStatus = async () => {
    if (!isHNTab || !tab?.id) {
      translateBtn.disabled = true;
      pageHint.textContent = '请先打开 Hacker News 页面使用本插件';
      return;
    }

    const status = await sendToTab<PageStatus>(tab.id, { type: 'GET_PAGE_STATUS' });
    if (!status) {
      translateBtn.disabled = true;
      pageHint.textContent = '请刷新当前 Hacker News 页面以激活插件';
      return;
    }

    isTranslating = status.translating;
    translateBtn.disabled = false;
    translateBtn.textContent = isTranslating ? '停止翻译' : '翻译当前 HN 页面';
    translateBtn.classList.toggle('stop', isTranslating);
    setActiveModeUI(status.displayMode);

    if (status.totalCount > 0) {
      pageHint.textContent = `当前页已译 ${status.translatedCount} / ${status.totalCount} 项`;
    } else {
      pageHint.textContent = '已就绪';
    }
  };

  await refreshPageStatus();

  modeGroup.addEventListener('click', async (e) => {
    const target = (e.target as HTMLElement).closest<HTMLButtonElement>('.seg-btn');
    if (!target || !target.dataset.mode) return;
    const mode = target.dataset.mode as DisplayMode;
    setActiveModeUI(mode);
    await saveSettings({ displayMode: mode });
    if (isHNTab && tab?.id) {
      await sendToTab(tab.id, { type: 'SET_DISPLAY_MODE', mode });
    }
  });

  langSelect.addEventListener('change', async () => {
    const targetLang = langSelect.value;
    if (targetLang === 'custom') {
      openOptions();
      return;
    }
    await saveSettings({ targetLang });
    if (isHNTab && tab?.id) {
      await sendToTab(tab.id, { type: 'SET_TARGET_LANG', targetLang });
    }
  });

  translateBtn.addEventListener('click', async () => {
    if (!isHNTab || !tab?.id) return;
    if (!isTranslating) {
      const latest = await getSettings();
      if (!latest.baseUrl.trim() || (!latest.apiKey.trim() && !isLocalhostUrl(latest.baseUrl)) || !latest.model.trim()) {
        warningEl.classList.remove('hidden');
        pageHint.style.color = '#c92a2a';
        pageHint.textContent = '尚未配置 API Key 或模型，请先点击上方「去配置」';
        return;
      }
      pageHint.style.color = '';
      await sendToTab(tab.id, { type: 'START_PAGE_TRANSLATION' });
    } else {
      await sendToTab(tab.id, { type: 'STOP_PAGE_TRANSLATION' });
    }
    await refreshPageStatus();
  });
}

void initPopup();
