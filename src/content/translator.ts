import { isLocalhostUrl } from '../background/llm-client';
import { resolveTargetLanguageKey, TITLE_BATCH_SIZE } from '../shared/constants';
import type {
  BackgroundRequest,
  BackgroundResponse,
  DisplayMode,
  ExtensionSettings,
  StreamPortEvent,
  StreamPortRequest,
} from '../shared/types';
import { serializeRichElement } from './dom-serializer';
import { collectTranslatableItems, type HNTranslatableItem, isItemCollapsed } from './hn-parser';
import { HNRenderer } from './renderer';

export interface TranslatorStatus {
  active: boolean;
  translatedCount: number;
  totalCount: number;
  lastError?: string;
  lastErrorCode?: string;
}

type StatusListener = (status: TranslatorStatus) => void;

async function sendBackground<T>(message: BackgroundRequest): Promise<BackgroundResponse<T>> {
  return chrome.runtime.sendMessage(message) as Promise<BackgroundResponse<T>>;
}

export class HNTranslator {
  private readonly renderer: HNRenderer;
  private settings: ExtensionSettings;
  private items: HNTranslatableItem[] = [];
  private observer: IntersectionObserver | null = null;
  private active = false;
  private runId = 0;

  private readonly pendingQueue: HNTranslatableItem[] = [];
  private readonly queuedIds = new Set<string>();
  private readonly activePorts = new Set<chrome.runtime.Port>();
  private inFlightCount = 0;
  private lastError: string | undefined;
  private lastErrorCode: string | undefined;
  private readonly listeners = new Set<StatusListener>();

  constructor(renderer: HNRenderer, initialSettings: ExtensionSettings) {
    this.renderer = renderer;
    this.settings = initialSettings;
  }

  init(): void {
    this.items = collectTranslatableItems(document);
    this.renderer.setGlobalMode(this.settings.displayMode);

    // Mount inline [译] button on every comment header
    for (const item of this.items) {
      if (item.kind === 'comment') {
        this.renderer.mountCommentButton(item, (clickedItem) => {
          void this.handleCommentButtonClick(clickedItem);
        });
      }
    }

    this.notify();
  }

  onStatusChange(listener: StatusListener): () => void {
    this.listeners.add(listener);
    listener(this.getStatus());
    return () => this.listeners.delete(listener);
  }

  getStatus(): TranslatorStatus {
    const langKey = resolveTargetLanguageKey(this.settings);
    let translatedCount = 0;
    for (const item of this.items) {
      const meta = this.renderer.getMeta(item.id);
      if (meta.state === 'translated' && meta.langKey === langKey) {
        translatedCount++;
      }
    }
    return {
      active: this.active,
      translatedCount,
      totalCount: this.items.length,
      lastError: this.lastError,
      lastErrorCode: this.lastErrorCode,
    };
  }

  updateSettings(next: ExtensionSettings): void {
    const prevLangKey = resolveTargetLanguageKey(this.settings);
    const nextLangKey = resolveTargetLanguageKey(next);
    const modeChanged = this.settings.displayMode !== next.displayMode;
    this.settings = next;

    if (modeChanged) {
      this.renderer.setGlobalMode(next.displayMode);
    }

    // If language changed while active, restart translation for the new target language
    if (prevLangKey !== nextLangKey) {
      const wasActive = this.active;
      this.stopPageTranslation();
      this.renderer.clearAllTranslations();
      if (wasActive) {
        this.startPageTranslation();
      } else {
        this.notify();
      }
    }
  }

  setDisplayMode(mode: DisplayMode): void {
    this.settings = { ...this.settings, displayMode: mode };
    this.renderer.setGlobalMode(mode);
    this.notify();
  }

  private checkApiConfigured(): boolean {
    const baseUrl = this.settings.baseUrl.trim();
    const apiKey = this.settings.apiKey.trim();
    const model = this.settings.model.trim();

    if (!baseUrl) {
      this.lastError = '尚未配置 LLM API Base URL，请先前往设置页配置。';
      this.lastErrorCode = 'NO_API_KEY';
      this.notify();
      return false;
    }
    if (!apiKey && !isLocalhostUrl(baseUrl)) {
      this.lastError = '尚未配置 API Key，请先前往设置页填写后再翻译。';
      this.lastErrorCode = 'NO_API_KEY';
      this.notify();
      return false;
    }
    if (!model) {
      this.lastError = '尚未配置模型名称（Model），请先前往设置页填写。';
      this.lastErrorCode = 'NO_API_KEY';
      this.notify();
      return false;
    }
    return true;
  }

  startPageTranslation(): void {
    if (!this.checkApiConfigured()) {
      return;
    }

    if (this.items.length === 0) {
      this.items = collectTranslatableItems(document);
    }

    // If user is currently in 'original' mode, switch to 'side-by-side' so translations are visible
    if (this.renderer.getGlobalMode() === 'original') {
      this.setDisplayMode('side-by-side');
    }

    this.active = true;
    this.lastError = undefined;
    this.lastErrorCode = undefined;
    this.runId++;
    const currentRunId = this.runId;
    this.notify();

    // 1. Batch-translate all story titles (fast & token-efficient)
    const langKey = resolveTargetLanguageKey(this.settings);
    const titleItems = this.items.filter((item) => {
      if (item.kind !== 'title') return false;
      const meta = this.renderer.getMeta(item.id);
      return !(meta.state === 'translated' && meta.langKey === langKey);
    });

    if (titleItems.length > 0) {
      void this.translateTitlesInBatches(titleItems, currentRunId);
    }

    // 2. Observe toptext & comments for viewport-driven lazy translation
    const richItems = this.items.filter((item) => item.kind !== 'title');
    if (richItems.length > 0) {
      this.setupObserver(richItems, currentRunId);
    } else if (titleItems.length === 0) {
      this.active = false;
      this.notify();
    }
  }

  stopPageTranslation(): void {
    this.active = false;
    this.runId++;
    this.pendingQueue.length = 0;
    this.queuedIds.clear();
    for (const port of this.activePorts) {
      try {
        port.disconnect();
      } catch {
        // ignore
      }
    }
    this.activePorts.clear();
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
    this.notify();
  }

  private setupObserver(richItems: HNTranslatableItem[], expectedRunId: number): void {
    if (this.observer) {
      this.observer.disconnect();
    }

    const itemByElement = new Map<Element, HNTranslatableItem>();
    for (const item of richItems) {
      itemByElement.set(item.element, item);
    }

    this.observer = new IntersectionObserver(
      (entries) => {
        if (!this.active || this.runId !== expectedRunId) return;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const item = itemByElement.get(entry.target);
          if (!item) continue;
          if (isItemCollapsed(item)) continue;
          this.enqueueRichItem(item, expectedRunId);
          this.observer?.unobserve(entry.target);
        }
      },
      { rootMargin: '240px 0px' },
    );

    for (const item of richItems) {
      const langKey = resolveTargetLanguageKey(this.settings);
      const meta = this.renderer.getMeta(item.id);
      if (meta.state === 'translated' && meta.langKey === langKey) continue;
      this.observer.observe(item.element);
    }
  }

  private async translateTitlesInBatches(titleItems: HNTranslatableItem[], expectedRunId: number): Promise<void> {
    const langKey = resolveTargetLanguageKey(this.settings);

    for (let i = 0; i < titleItems.length; i += TITLE_BATCH_SIZE) {
      if (!this.active || this.runId !== expectedRunId) return;

      const batch = titleItems.slice(i, i + TITLE_BATCH_SIZE);
      for (const item of batch) {
        this.renderer.setLoading(item);
      }

      const payloadItems = batch.map((item) => {
        const anchor = item.element as HTMLAnchorElement;
        const orig = anchor.getAttribute('data-hnt-orig-title') ?? (anchor.textContent ?? '').trim();
        return { id: item.id, text: orig };
      });

      const res = await sendBackground<{ results: Record<string, string> }>({
        type: 'TRANSLATE_BATCH',
        payload: {
          items: payloadItems,
          targetLang: this.settings.targetLang,
        },
      });

      if (this.runId !== expectedRunId) return;

      if (!res.ok) {
        this.lastError = res.error;
        this.lastErrorCode = res.code;
        for (const item of batch) {
          this.renderer.setError(item, res.error, () => {
            void this.translateSingleTitle(item);
          });
        }
        // Stop further batches on fatal auth/missing key errors
        if (res.code === 'NO_API_KEY' || res.code === 'AUTH') {
          this.stopPageTranslation();
        }
        this.notify();
        return;
      }

      for (const item of batch) {
        const translated = res.data.results[item.id];
        if (translated) {
          this.renderer.renderTitleTranslation(item, translated, langKey);
        } else {
          this.renderer.setError(item, '未返回译文', () => {
            void this.translateSingleTitle(item);
          });
        }
      }

      this.notify();
    }

    // If there are no rich items (story list page), mark active complete
    if (this.items.every((item) => item.kind === 'title')) {
      this.active = false;
      this.notify();
    }
  }

  private async translateSingleTitle(item: HNTranslatableItem): Promise<void> {
    const langKey = resolveTargetLanguageKey(this.settings);
    const anchor = item.element as HTMLAnchorElement;
    const orig = anchor.getAttribute('data-hnt-orig-title') ?? (anchor.textContent ?? '').trim();
    this.renderer.setLoading(item);

    const res = await sendBackground<{ text: string }>({
      type: 'TRANSLATE_SINGLE',
      payload: {
        text: orig,
        kind: 'title',
        targetLang: this.settings.targetLang,
      },
    });

    if (!res.ok) {
      this.lastError = res.error;
      this.lastErrorCode = res.code;
      this.renderer.setError(item, res.error, () => {
        void this.translateSingleTitle(item);
      });
    } else {
      this.renderer.renderTitleTranslation(item, res.data.text, langKey);
    }
    this.notify();
  }

  private enqueueRichItem(item: HNTranslatableItem, expectedRunId: number): void {
    const langKey = resolveTargetLanguageKey(this.settings);
    const meta = this.renderer.getMeta(item.id);
    if (meta.state === 'translated' && meta.langKey === langKey) return;
    if (meta.state === 'loading' || this.queuedIds.has(item.id)) return;

    this.queuedIds.add(item.id);
    this.pendingQueue.push(item);
    void this.drainQueue(expectedRunId);
  }

  private async drainQueue(expectedRunId: number): Promise<void> {
    const maxConcurrency = Math.max(1, Math.min(8, this.settings.maxConcurrency || 3));

    while (
      this.active &&
      this.runId === expectedRunId &&
      this.inFlightCount < maxConcurrency &&
      this.pendingQueue.length > 0
    ) {
      const nextItem = this.pendingQueue.shift()!;
      this.queuedIds.delete(nextItem.id);
      this.inFlightCount++;

      void this.translateRichItem(nextItem, expectedRunId).finally(() => {
        this.inFlightCount--;
        void this.drainQueue(expectedRunId);
      });
    }
  }

  private translateRichItemStream(
    item: HNTranslatableItem,
    text: string,
    placeholders: Map<string, HTMLElement>,
    langKey: string,
    expectedRunId?: number,
  ): Promise<void> {
    return new Promise((resolve) => {
      const port = chrome.runtime.connect({ name: 'hnt-stream' });
      this.activePorts.add(port);
      let settled = false;

      const finish = () => {
        if (settled) return;
        settled = true;
        this.activePorts.delete(port);
        try {
          port.disconnect();
        } catch {
          // ignore
        }
        resolve();
      };

      port.onMessage.addListener((event: StreamPortEvent) => {
        if (expectedRunId !== undefined && this.runId !== expectedRunId) {
          finish();
          return;
        }

        if (event.type === 'CHUNK') {
          this.renderer.renderRichStreamChunk(item, event.text, placeholders);
          return;
        }

        if (event.type === 'DONE') {
          this.renderer.renderRichTranslation(item, event.text, placeholders, langKey);
          this.notify();
          finish();
          return;
        }

        if (event.type === 'ERROR') {
          this.lastError = event.error;
          this.lastErrorCode = event.code;
          this.renderer.setError(item, event.error, () => {
            void this.translateRichItem(item);
          });
          if (event.code === 'NO_API_KEY' || event.code === 'AUTH') {
            this.stopPageTranslation();
          }
          this.notify();
          finish();
        }
      });

      port.onDisconnect.addListener(() => {
        if (!settled) {
          finish();
        }
      });

      const req: StreamPortRequest = {
        type: 'TRANSLATE_SINGLE_STREAM',
        payload: {
          text,
          kind: item.kind === 'toptext' ? 'toptext' : 'comment',
          targetLang: this.settings.targetLang,
        },
      };
      port.postMessage(req);
    });
  }

  private async translateRichItem(item: HNTranslatableItem, expectedRunId?: number): Promise<void> {
    const langKey = resolveTargetLanguageKey(this.settings);
    // Serialize from `.hnt-orig` if wrapper already exists, otherwise from element itself
    const sourceContainer =
      item.element.querySelector<HTMLElement>(':scope > .hnt-bilingual-container > .hnt-orig') ?? item.element;
    const { text, placeholders } = serializeRichElement(sourceContainer);

    if (!text) return;

    this.renderer.setLoading(item);

    if (this.settings.stream) {
      await this.translateRichItemStream(item, text, placeholders, langKey, expectedRunId);
      return;
    }

    const res = await sendBackground<{ text: string }>({
      type: 'TRANSLATE_SINGLE',
      payload: {
        text,
        kind: item.kind === 'toptext' ? 'toptext' : 'comment',
        targetLang: this.settings.targetLang,
      },
    });

    if (expectedRunId !== undefined && this.runId !== expectedRunId) return;

    if (!res.ok) {
      this.lastError = res.error;
      this.lastErrorCode = res.code;
      this.renderer.setError(item, res.error, () => {
        void this.translateRichItem(item);
      });
      if (res.code === 'NO_API_KEY' || res.code === 'AUTH') {
        this.stopPageTranslation();
      }
    } else {
      this.renderer.renderRichTranslation(item, res.data.text, placeholders, langKey);
    }

    this.notify();
  }

  private async handleCommentButtonClick(item: HNTranslatableItem): Promise<void> {
    const langKey = resolveTargetLanguageKey(this.settings);
    const meta = this.renderer.getMeta(item.id);

    if (meta.state === 'loading') return;

    if (meta.state === 'translated' && meta.langKey === langKey) {
      this.renderer.toggleSingleCommentVisibility(item);
      return;
    }

    if (!this.checkApiConfigured()) {
      return;
    }

    if (this.renderer.getGlobalMode() === 'original') {
      this.setDisplayMode('side-by-side');
    }

    await this.translateRichItem(item);
  }

  private notify(): void {
    const status = this.getStatus();
    for (const listener of this.listeners) {
      listener(status);
    }
  }
}
