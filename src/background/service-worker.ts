import { buildCacheKey, TranslationCache } from '../shared/cache';
import { resolveTargetLanguageKey, resolveTargetLanguageName } from '../shared/constants';
import { getSettings } from '../shared/storage';
import type {
  BackgroundRequest,
  BackgroundResponse,
  ExtensionSettings,
  StreamPortEvent,
  StreamPortRequest,
} from '../shared/types';
import {
  callChatCompletion,
  LLMClientError,
  translateBatchTitles,
  translateSingleText,
  translateSingleTextStream,
} from './llm-client';

const cache = new TranslationCache();

function resolveLangOverrides(settings: ExtensionSettings, overrideLang?: string) {
  const effectiveSettings = overrideLang ? { ...settings, targetLang: overrideLang } : settings;
  return {
    langName: resolveTargetLanguageName(effectiveSettings),
    langKey: resolveTargetLanguageKey(effectiveSettings),
  };
}

async function handleRequest(message: BackgroundRequest): Promise<BackgroundResponse> {
  try {
    switch (message.type) {
      case 'TRANSLATE_SINGLE': {
        const settings = await getSettings();
        const { langName, langKey } = resolveLangOverrides(settings, message.payload.targetLang);
        const key = buildCacheKey(message.payload.text, langKey, settings.model);

        const cached = await cache.get(key);
        if (cached !== undefined) {
          return { ok: true, data: { text: cached, cached: true } };
        }

        const translated = await translateSingleText(
          message.payload.text,
          message.payload.kind,
          langName,
          settings,
        );
        await cache.set(key, translated);
        return { ok: true, data: { text: translated, cached: false } };
      }

      case 'TRANSLATE_BATCH': {
        const settings = await getSettings();
        const { langName, langKey } = resolveLangOverrides(settings, message.payload.targetLang);
        const items = message.payload.items;
        if (items.length === 0) {
          return { ok: true, data: { results: {} } };
        }

        const keys = items.map((item) => buildCacheKey(item.text, langKey, settings.model));
        const cachedMap = await cache.getMany(keys);

        const results: Record<string, string> = {};
        const missedItems: Array<{ id: string; text: string; key: string }> = [];

        items.forEach((item, index) => {
          const k = keys[index];
          if (cachedMap[k] !== undefined) {
            results[item.id] = cachedMap[k];
          } else {
            missedItems.push({ id: item.id, text: item.text, key: k });
          }
        });

        if (missedItems.length > 0) {
          let translatedList: string[];
          try {
            translatedList = await translateBatchTitles(
              missedItems.map((m) => m.text),
              langName,
              settings,
            );
          } catch (err) {
            // If batch JSON parsing failed, gracefully fall back to translating individually
            if (err instanceof LLMClientError && err.code === 'PARSE') {
              translatedList = [];
              for (const missed of missedItems) {
                const single = await translateSingleText(missed.text, 'title', langName, settings);
                translatedList.push(single);
              }
            } else {
              throw err;
            }
          }

          const toStore: Array<{ key: string; text: string }> = [];
          missedItems.forEach((missed, idx) => {
            const tr = translatedList[idx] ?? '';
            if (tr) {
              results[missed.id] = tr;
              toStore.push({ key: missed.key, text: tr });
            }
          });
          await cache.setMany(toStore);
        }

        return { ok: true, data: { results } };
      }

      case 'TEST_CONNECTION': {
        const start = Date.now();
        const reply = await callChatCompletion(
          {
            baseUrl: message.payload.baseUrl,
            apiKey: message.payload.apiKey,
            model: message.payload.model,
            temperature: 0,
            timeoutMs: 15_000,
          },
          [
            { role: 'system', content: 'Reply with only the word OK.' },
            { role: 'user', content: 'Ping' },
          ],
        );
        const latencyMs = Date.now() - start;
        return { ok: true, data: { reply, latencyMs } };
      }

      case 'GET_CACHE_STATS': {
        const count = await cache.count();
        return { ok: true, data: { count } };
      }

      case 'CLEAR_CACHE': {
        await cache.clear();
        return { ok: true, data: { cleared: true } };
      }

      case 'OPEN_OPTIONS': {
        await chrome.runtime.openOptionsPage();
        return { ok: true, data: { opened: true } };
      }

      default:
        return { ok: false, error: '未知消息类型', code: 'UNKNOWN' };
    }
  } catch (err) {
    if (err instanceof LLMClientError) {
      return { ok: false, error: err.message, code: err.code };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
      code: 'UNKNOWN',
    };
  }
}

chrome.runtime.onMessage.addListener((message: BackgroundRequest, _sender, sendResponse) => {
  handleRequest(message).then(sendResponse);
  return true; // keep message channel open for async response
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'hnt-stream') return;

  let disconnected = false;
  const abortController = new AbortController();

  port.onDisconnect.addListener(() => {
    disconnected = true;
    abortController.abort();
  });

  const safePost = (event: StreamPortEvent) => {
    if (disconnected) return;
    try {
      port.postMessage(event);
    } catch {
      disconnected = true;
      abortController.abort();
    }
  };

  port.onMessage.addListener(async (message: StreamPortRequest) => {
    if (message?.type !== 'TRANSLATE_SINGLE_STREAM') return;

    try {
      const settings = await getSettings();
      const { langName, langKey } = resolveLangOverrides(settings, message.payload.targetLang);
      const key = buildCacheKey(message.payload.text, langKey, settings.model);

      const cached = await cache.get(key);
      if (cached !== undefined) {
        safePost({ type: 'DONE', text: cached, cached: true });
        return;
      }

      let lastSentAt = 0;
      const finalText = await translateSingleTextStream(
        message.payload.text,
        message.payload.kind,
        langName,
        settings,
        (_delta, accumulated) => {
          const now = Date.now();
          if (now - lastSentAt >= 50) {
            lastSentAt = now;
            safePost({ type: 'CHUNK', text: accumulated });
          }
        },
        abortController.signal,
      );

      await cache.set(key, finalText);
      safePost({ type: 'DONE', text: finalText, cached: false });
    } catch (err) {
      if (disconnected) return;
      if (err instanceof LLMClientError) {
        safePost({ type: 'ERROR', error: err.message, code: err.code });
      } else {
        safePost({
          type: 'ERROR',
          error: err instanceof Error ? err.message : String(err),
          code: 'UNKNOWN',
        });
      }
    }
  });
});
