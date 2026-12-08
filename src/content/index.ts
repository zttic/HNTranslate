import { getSettings, onSettingsChanged, saveSettings } from '../shared/storage';
import type { ContentRequest, DisplayMode, PageStatus } from '../shared/types';
import { HNRenderer } from './renderer';
import { FloatingToolbar } from './toolbar';
import { HNTranslator } from './translator';

async function bootstrap(): Promise<void> {
  const settings = await getSettings();
  const renderer = new HNRenderer();
  const translator = new HNTranslator(renderer, settings);
  translator.init();

  const toolbar = new FloatingToolbar(settings, {
    onToggleTranslate: () => {
      const status = translator.getStatus();
      if (status.active) {
        translator.stopPageTranslation();
      } else {
        translator.startPageTranslation();
      }
    },
    onModeChange: (mode: DisplayMode) => {
      translator.setDisplayMode(mode);
      toolbar.setMode(mode);
      void saveSettings({ displayMode: mode });
    },
    onLangChange: (targetLang: string) => {
      if (targetLang === 'custom') {
        void chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' });
        return;
      }
      void saveSettings({ targetLang });
    },
    onAutoTranslateChange: (autoTranslate: boolean) => {
      toolbar.setAutoTranslate(autoTranslate);
      void saveSettings({ autoTranslate });
      if (autoTranslate && !translator.getStatus().active) {
        translator.startPageTranslation();
      }
    },
    onOpenOptions: () => {
      void chrome.runtime.sendMessage({ type: 'OPEN_OPTIONS' });
    },
  });

  toolbar.mount();

  translator.onStatusChange((status) => {
    toolbar.updateStatus(status);
  });

  onSettingsChanged((nextSettings) => {
    toolbar.setMode(nextSettings.displayMode);
    toolbar.setTargetLang(nextSettings.targetLang);
    toolbar.setAutoTranslate(nextSettings.autoTranslate);
    translator.updateSettings(nextSettings);
  });

  chrome.runtime.onMessage.addListener((message: ContentRequest, _sender, sendResponse) => {
    switch (message.type) {
      case 'GET_PAGE_STATUS': {
        const st = translator.getStatus();
        const resp: PageStatus = {
          isHN: true,
          translating: st.active,
          translatedCount: st.translatedCount,
          totalCount: st.totalCount,
          displayMode: renderer.getGlobalMode(),
          targetLang: settings.targetLang,
        };
        sendResponse(resp);
        return false;
      }
      case 'START_PAGE_TRANSLATION': {
        translator.startPageTranslation();
        sendResponse({ ok: true });
        return false;
      }
      case 'STOP_PAGE_TRANSLATION': {
        translator.stopPageTranslation();
        sendResponse({ ok: true });
        return false;
      }
      case 'SET_DISPLAY_MODE': {
        translator.setDisplayMode(message.mode);
        toolbar.setMode(message.mode);
        void saveSettings({ displayMode: message.mode });
        sendResponse({ ok: true });
        return false;
      }
      case 'SET_TARGET_LANG': {
        void saveSettings({ targetLang: message.targetLang });
        sendResponse({ ok: true });
        return false;
      }
      default:
        return false;
    }
  });

  if (settings.autoTranslate) {
    translator.startPageTranslation();
  }
}

void bootstrap();
