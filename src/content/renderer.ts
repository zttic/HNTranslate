import type { DisplayMode } from '../shared/types';
import { deserializeToFragment } from './dom-serializer';
import type { HNTranslatableItem } from './hn-parser';

export type ItemRenderState = 'idle' | 'loading' | 'translated' | 'error';

export interface RenderedItemMeta {
  state: ItemRenderState;
  originalText?: string;
  translatedText?: string;
  langKey?: string;
  placeholders?: Map<string, HTMLElement>;
  errorMessage?: string;
  inlineBtn?: HTMLButtonElement;
  localModeOverride?: DisplayMode;
}

export class HNRenderer {
  private globalMode: DisplayMode = 'side-by-side';
  private readonly metaMap = new Map<string, RenderedItemMeta>();

  setGlobalMode(mode: DisplayMode): void {
    this.globalMode = mode;
    document.documentElement.setAttribute('data-hnt-mode', mode);
    // Clear per-item overrides when user explicitly switches global mode
    for (const meta of this.metaMap.values()) {
      meta.localModeOverride = undefined;
    }
    document.querySelectorAll<HTMLElement>('[data-hnt-local-mode]').forEach((el) => {
      el.removeAttribute('data-hnt-local-mode');
    });
  }

  getGlobalMode(): DisplayMode {
    return this.globalMode;
  }

  getMeta(id: string): RenderedItemMeta {
    let meta = this.metaMap.get(id);
    if (!meta) {
      meta = { state: 'idle' };
      this.metaMap.set(id, meta);
    }
    return meta;
  }

  clearAllTranslations(): void {
    // Restore titles
    document.querySelectorAll<HTMLAnchorElement>('a[data-hnt-orig-title]').forEach((anchor) => {
      const orig = anchor.getAttribute('data-hnt-orig-title');
      if (orig !== null) {
        anchor.textContent = orig;
      }
      anchor.removeAttribute('data-hnt-translated');
      anchor.removeAttribute('title');
      const titleline = anchor.closest('.titleline');
      titleline?.classList.remove('hnt-titleline-bilingual');
      titleline?.querySelector('.hnt-title-trans')?.remove();
      titleline?.querySelector('.hnt-inline-badge')?.remove();
    });

    // Restore rich blocks (comments & toptext)
    document.querySelectorAll<HTMLElement>('.hnt-bilingual-container').forEach((wrapper) => {
      const origEl = wrapper.querySelector<HTMLElement>('.hnt-orig');
      const parent = wrapper.parentElement;
      if (parent && origEl) {
        while (origEl.firstChild) {
          parent.insertBefore(origEl.firstChild, wrapper);
        }
      }
      wrapper.remove();
    });

    // Reset inline comment buttons
    for (const meta of this.metaMap.values()) {
      meta.state = 'idle';
      meta.translatedText = undefined;
      meta.langKey = undefined;
      meta.errorMessage = undefined;
      meta.localModeOverride = undefined;
      if (meta.inlineBtn) {
        meta.inlineBtn.textContent = '[译]';
        meta.inlineBtn.classList.remove('hnt-btn-loading', 'hnt-btn-error', 'hnt-btn-active');
        meta.inlineBtn.title = '翻译此条评论';
      }
    }
  }

  mountCommentButton(item: HNTranslatableItem, onClick: (item: HNTranslatableItem) => void): void {
    if (item.kind !== 'comment' || !item.comheadEl) return;
    if (item.comheadEl.querySelector('.hnt-comment-btn')) return;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hnt-comment-btn';
    btn.textContent = '[译]';
    btn.title = '翻译此条评论';
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick(item);
    });

    item.comheadEl.appendChild(document.createTextNode(' '));
    item.comheadEl.appendChild(btn);

    const meta = this.getMeta(item.id);
    meta.inlineBtn = btn;
  }

  setLoading(item: HNTranslatableItem): void {
    const meta = this.getMeta(item.id);
    meta.state = 'loading';
    meta.errorMessage = undefined;

    if (item.kind === 'title') {
      const titleline = item.titlelineEl;
      if (titleline && !titleline.querySelector('.hnt-inline-badge')) {
        const badge = document.createElement('span');
        badge.className = 'hnt-inline-badge hnt-loading-text';
        badge.textContent = '翻译中...';
        titleline.appendChild(badge);
      }
      return;
    }

    const wrapper = this.ensureRichWrapper(item.element);
    const transBox = wrapper.querySelector<HTMLElement>('.hnt-trans')!;
    transBox.textContent = '';
    const statusEl = document.createElement('span');
    statusEl.className = 'hnt-loading-text';
    statusEl.textContent = '正在调用 LLM 翻译...';
    transBox.appendChild(statusEl);
    wrapper.setAttribute('data-hnt-state', 'loading');

    if (meta.inlineBtn) {
      meta.inlineBtn.textContent = '[译中...]';
      meta.inlineBtn.classList.add('hnt-btn-loading');
      meta.inlineBtn.classList.remove('hnt-btn-error');
    }
  }

  setError(item: HNTranslatableItem, errorMessage: string, onRetry?: () => void): void {
    const meta = this.getMeta(item.id);
    meta.state = 'error';
    meta.errorMessage = errorMessage;

    if (item.kind === 'title') {
      const titleline = item.titlelineEl;
      if (titleline) {
        titleline.querySelector('.hnt-inline-badge')?.remove();
        const badge = document.createElement('span');
        badge.className = 'hnt-inline-badge hnt-error-text';
        badge.textContent = '[翻译失败]';
        badge.title = errorMessage;
        if (onRetry) {
          badge.style.cursor = 'pointer';
          badge.addEventListener('click', (e) => {
            e.preventDefault();
            onRetry();
          });
        }
        titleline.appendChild(badge);
      }
      return;
    }

    const wrapper = this.ensureRichWrapper(item.element);
    const transBox = wrapper.querySelector<HTMLElement>('.hnt-trans')!;
    transBox.textContent = '';
    const errSpan = document.createElement('span');
    errSpan.className = 'hnt-error-text';
    errSpan.textContent = `翻译失败：${errorMessage}`;
    transBox.appendChild(errSpan);

    if (onRetry) {
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'hnt-retry-btn';
      retryBtn.textContent = '重试';
      retryBtn.addEventListener('click', (e) => {
        e.preventDefault();
        onRetry();
      });
      transBox.appendChild(document.createTextNode(' '));
      transBox.appendChild(retryBtn);
    }

    wrapper.setAttribute('data-hnt-state', 'error');

    if (meta.inlineBtn) {
      meta.inlineBtn.textContent = '[重试]';
      meta.inlineBtn.classList.remove('hnt-btn-loading');
      meta.inlineBtn.classList.add('hnt-btn-error');
      meta.inlineBtn.title = errorMessage;
    }
  }

  renderTitleTranslation(item: HNTranslatableItem, translatedTitle: string, langKey: string): void {
    const anchor = item.element as HTMLAnchorElement;
    const meta = this.getMeta(item.id);

    if (!anchor.hasAttribute('data-hnt-orig-title')) {
      anchor.setAttribute('data-hnt-orig-title', (anchor.textContent ?? '').trim());
    }
    const origTitle = anchor.getAttribute('data-hnt-orig-title') ?? '';

    meta.state = 'translated';
    meta.originalText = origTitle;
    meta.translatedText = translatedTitle;
    meta.langKey = langKey;

    const titleline = item.titlelineEl;
    if (!titleline) return;

    titleline.querySelector('.hnt-inline-badge')?.remove();
    titleline.classList.add('hnt-titleline-bilingual');

    // Create or update sibling translated link (used in side-by-side AND replace via CSS)
    let transAnchor = titleline.querySelector<HTMLAnchorElement>('.hnt-title-trans');
    if (!transAnchor) {
      transAnchor = document.createElement('a');
      transAnchor.className = 'hnt-title-trans';
      const href = anchor.getAttribute('href');
      if (href) transAnchor.setAttribute('href', href);
      const rel = anchor.getAttribute('rel');
      if (rel) transAnchor.setAttribute('rel', rel);
      // Insert right after the original anchor (before .sitebit)
      anchor.insertAdjacentElement('afterend', transAnchor);
    }

    transAnchor.textContent = translatedTitle;
    transAnchor.title = origTitle;
    anchor.classList.add('hnt-title-orig');
    anchor.setAttribute('data-hnt-translated', 'true');
  }

  renderRichStreamChunk(
    item: HNTranslatableItem,
    partialText: string,
    placeholders: Map<string, HTMLElement>,
  ): void {
    const wrapper = this.ensureRichWrapper(item.element);
    const transBox = wrapper.querySelector<HTMLElement>('.hnt-trans')!;
    transBox.textContent = '';
    const fragment = deserializeToFragment(partialText, placeholders, document);
    transBox.appendChild(fragment);
    wrapper.setAttribute('data-hnt-state', 'streaming');
  }

  renderRichTranslation(
    item: HNTranslatableItem,
    translatedText: string,
    placeholders: Map<string, HTMLElement>,
    langKey: string,
  ): void {
    const meta = this.getMeta(item.id);
    meta.state = 'translated';
    meta.translatedText = translatedText;
    meta.placeholders = placeholders;
    meta.langKey = langKey;

    const wrapper = this.ensureRichWrapper(item.element);
    const transBox = wrapper.querySelector<HTMLElement>('.hnt-trans')!;
    transBox.textContent = '';
    const fragment = deserializeToFragment(translatedText, placeholders, document);
    transBox.appendChild(fragment);
    wrapper.setAttribute('data-hnt-state', 'translated');

    if (meta.inlineBtn) {
      meta.inlineBtn.textContent = '[原文]';
      meta.inlineBtn.classList.remove('hnt-btn-loading', 'hnt-btn-error');
      meta.inlineBtn.classList.add('hnt-btn-active');
      meta.inlineBtn.title = '切换显示原文 / 译文';
    }
  }

  toggleSingleCommentVisibility(item: HNTranslatableItem): void {
    const meta = this.getMeta(item.id);
    const wrapper = item.element.querySelector<HTMLElement>(':scope > .hnt-bilingual-container');
    if (!wrapper) return;

    const effectiveCurrent = meta.localModeOverride ?? this.globalMode;
    if (effectiveCurrent === 'original') {
      const targetMode = this.globalMode === 'original' ? 'side-by-side' : this.globalMode;
      meta.localModeOverride = targetMode;
      wrapper.setAttribute('data-hnt-local-mode', targetMode);
      if (meta.inlineBtn) {
        meta.inlineBtn.textContent = '[原文]';
        meta.inlineBtn.classList.add('hnt-btn-active');
      }
    } else {
      meta.localModeOverride = 'original';
      wrapper.setAttribute('data-hnt-local-mode', 'original');
      if (meta.inlineBtn) {
        meta.inlineBtn.textContent = '[译]';
        meta.inlineBtn.classList.remove('hnt-btn-active');
      }
    }
  }

  private ensureRichWrapper(container: HTMLElement): HTMLElement {
    const existing = container.querySelector<HTMLElement>(':scope > .hnt-bilingual-container');
    if (existing) return existing;

    const wrapper = document.createElement('div');
    wrapper.className = 'hnt-bilingual-container';

    const origBox = document.createElement('div');
    origBox.className = 'hnt-orig';

    const transBox = document.createElement('div');
    transBox.className = 'hnt-trans';

    // Move existing child nodes (except .reply if any) into origBox
    const children = Array.from(container.childNodes);
    for (const child of children) {
      if (child instanceof HTMLElement && child.classList.contains('reply')) {
        continue;
      }
      origBox.appendChild(child);
    }

    wrapper.appendChild(origBox);
    wrapper.appendChild(transBox);

    const replyEl = container.querySelector<HTMLElement>(':scope > .reply');
    if (replyEl) {
      container.insertBefore(wrapper, replyEl);
    } else {
      container.appendChild(wrapper);
    }

    return wrapper;
  }
}
