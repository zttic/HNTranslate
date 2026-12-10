export type DisplayMode = 'replace' | 'side-by-side' | 'original';

export interface ProviderPreset {
  id: string;
  name: string;
  baseUrl: string;
  defaultModel: string;
  requiresApiKey: boolean;
  note?: string;
}

export interface TargetLanguageOption {
  code: string;
  label: string;
  promptName: string;
}

export interface ExtensionSettings {
  providerId: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
  maxConcurrency: number;
  targetLang: string;
  customTargetLang: string;
  displayMode: DisplayMode;
  autoTranslate: boolean;
  stream: boolean;
  customSystemPrompt: string;
}

export interface TranslationCacheEntry {
  text: string;
  updatedAt: number;
}

export type TranslationCacheStore = Record<string, TranslationCacheEntry>;

// Background <-> Content / Popup / Options message protocol
export type BackgroundRequest =
  | {
      type: 'TRANSLATE_SINGLE';
      payload: {
        text: string;
        kind: 'title' | 'comment' | 'toptext';
        targetLang?: string;
      };
    }
  | {
      type: 'TRANSLATE_BATCH';
      payload: {
        items: Array<{ id: string; text: string }>;
        targetLang?: string;
      };
    }
  | {
      type: 'TEST_CONNECTION';
      payload: {
        baseUrl: string;
        apiKey: string;
        model: string;
      };
    }
  | {
      type: 'GET_CACHE_STATS';
    }
  | {
      type: 'CLEAR_CACHE';
    }
  | {
      type: 'OPEN_OPTIONS';
    };

export type BackgroundResponse<T = unknown> =
  | { ok: true; data: T }
  | { ok: false; error: string; code?: 'NO_API_KEY' | 'AUTH' | 'RATE_LIMIT' | 'NETWORK' | 'PARSE' | 'UNKNOWN' };

export type StreamPortRequest = {
  type: 'TRANSLATE_SINGLE_STREAM';
  payload: {
    text: string;
    kind: 'title' | 'comment' | 'toptext';
    targetLang?: string;
  };
};

export type StreamPortEvent =
  | { type: 'CHUNK'; text: string }
  | { type: 'DONE'; text: string; cached: boolean }
  | {
      type: 'ERROR';
      error: string;
      code?: 'NO_API_KEY' | 'AUTH' | 'RATE_LIMIT' | 'NETWORK' | 'PARSE' | 'UNKNOWN';
    };

// Popup -> Content script messages
export type ContentRequest =
  | { type: 'GET_PAGE_STATUS' }
  | { type: 'START_PAGE_TRANSLATION' }
  | { type: 'STOP_PAGE_TRANSLATION' }
  | { type: 'SET_DISPLAY_MODE'; mode: DisplayMode }
  | { type: 'SET_TARGET_LANG'; targetLang: string };

export interface PageStatus {
  isHN: boolean;
  translating: boolean;
  translatedCount: number;
  totalCount: number;
  displayMode: DisplayMode;
  targetLang: string;
}
