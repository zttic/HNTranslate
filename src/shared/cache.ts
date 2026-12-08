import { MAX_CACHE_ENTRIES, STORAGE_KEYS } from './constants';
import type { TranslationCacheStore } from './types';

/**
 * Fast, deterministic FNV-1a 64-bit-like hex hash (using two 32-bit FNV-1a passes)
 * for content cache keys.
 */
export function hashText(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function buildCacheKey(text: string, targetLangKey: string, model: string): string {
  return `v1:${targetLangKey}:${model}:${hashText(text)}`;
}

export interface StorageAdapter {
  get(key: string): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
}

const defaultStorageAdapter: StorageAdapter = {
  get: (key) => chrome.storage.local.get(key),
  set: (items) => chrome.storage.local.set(items),
};

export class TranslationCache {
  private readonly storage: StorageAdapter;
  private readonly maxEntries: number;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(storage: StorageAdapter = defaultStorageAdapter, maxEntries = MAX_CACHE_ENTRIES) {
    this.storage = storage;
    this.maxEntries = maxEntries;
  }

  private async readStore(): Promise<TranslationCacheStore> {
    const res = await this.storage.get(STORAGE_KEYS.CACHE);
    const store = res[STORAGE_KEYS.CACHE];
    if (store && typeof store === 'object') {
      return store as TranslationCacheStore;
    }
    return {};
  }

  async get(key: string): Promise<string | undefined> {
    const store = await this.readStore();
    const entry = store[key];
    return entry?.text;
  }

  async getMany(keys: string[]): Promise<Record<string, string>> {
    const store = await this.readStore();
    const hits: Record<string, string> = {};
    for (const k of keys) {
      if (store[k]?.text !== undefined) {
        hits[k] = store[k].text;
      }
    }
    return hits;
  }

  async setMany(entries: Array<{ key: string; text: string }>): Promise<void> {
    if (entries.length === 0) return;

    this.writeQueue = this.writeQueue.then(async () => {
      const store = await this.readStore();
      const now = Date.now();
      for (const { key, text } of entries) {
        store[key] = { text, updatedAt: now };
      }

      const allKeys = Object.keys(store);
      if (allKeys.length > this.maxEntries) {
        allKeys.sort((a, b) => (store[a]?.updatedAt ?? 0) - (store[b]?.updatedAt ?? 0));
        const removeCount = allKeys.length - this.maxEntries;
        for (let i = 0; i < removeCount; i++) {
          delete store[allKeys[i]];
        }
      }

      await this.storage.set({ [STORAGE_KEYS.CACHE]: store });
    });

    await this.writeQueue;
  }

  async set(key: string, text: string): Promise<void> {
    await this.setMany([{ key, text }]);
  }

  async count(): Promise<number> {
    const store = await this.readStore();
    return Object.keys(store).length;
  }

  async clear(): Promise<void> {
    this.writeQueue = this.writeQueue.then(async () => {
      await this.storage.set({ [STORAGE_KEYS.CACHE]: {} });
    });
    await this.writeQueue;
  }
}
