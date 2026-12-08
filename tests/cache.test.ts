import { describe, expect, it } from 'vitest';
import { buildCacheKey, type StorageAdapter, TranslationCache } from '../src/shared/cache';

function createMemoryStorage(): StorageAdapter {
  const map = new Map<string, unknown>();
  return {
    async get(key: string) {
      return { [key]: map.get(key) };
    },
    async set(items: Record<string, unknown>) {
      for (const [k, v] of Object.entries(items)) {
        map.set(k, v);
      }
    },
  };
}

describe('TranslationCache', () => {
  it('isolates cache keys by language and model', () => {
    const k1 = buildCacheKey('Hello world', 'zh-CN', 'gpt-4o-mini');
    const k2 = buildCacheKey('Hello world', 'ja', 'gpt-4o-mini');
    const k3 = buildCacheKey('Hello world', 'zh-CN', 'deepseek-chat');

    expect(k1).not.toBe(k2);
    expect(k1).not.toBe(k3);
  });

  it('stores, retrieves, evicts oldest entries beyond maxEntries, and clears', async () => {
    const cache = new TranslationCache(createMemoryStorage(), 2);

    await cache.set('k1', 'v1');
    await new Promise((r) => setTimeout(r, 5));
    await cache.set('k2', 'v2');
    await new Promise((r) => setTimeout(r, 5));
    await cache.set('k3', 'v3');

    expect(await cache.count()).toBe(2);
    expect(await cache.get('k1')).toBeUndefined();
    expect(await cache.get('k2')).toBe('v2');
    expect(await cache.get('k3')).toBe('v3');

    await cache.clear();
    expect(await cache.count()).toBe(0);
  });
});
