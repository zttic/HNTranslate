import { TARGET_LANGUAGES } from '../shared/constants';
import type { DisplayMode, ExtensionSettings } from '../shared/types';
import type { TranslatorStatus } from './translator';

export interface ToolbarCallbacks {
  onToggleTranslate: () => void;
  onModeChange: (mode: DisplayMode) => void;
  onLangChange: (langCode: string) => void;
  onAutoTranslateChange: (enabled: boolean) => void;
  onOpenOptions: () => void;
}

const TOOLBAR_STYLES = `
  :host {
    all: initial;
    position: fixed;
    right: 18px;
    bottom: 18px;
    z-index: 2147483640;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif;
    font-size: 12px;
    color: #1f2328;
  }

  .bar {
    display: flex;
    align-items: center;
    gap: 8px;
    background: #f6f6ef;
    border: 1px solid #d9d2c0;
    border-radius: 10px;
    padding: 7px 10px;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.14);
    transition: opacity 0.2s ease, transform 0.2s ease;
  }

  .bar.collapsed {
    padding: 6px;
    border-radius: 999px;
  }

  .brand {
    width: 24px;
    height: 24px;
    border-radius: 6px;
    background: #ff6600;
    color: #fff;
    font-weight: 700;
    font-size: 13px;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    border: none;
    flex-shrink: 0;
    user-select: none;
  }

  .brand:hover {
    background: #e85c00;
  }

  .controls {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .bar.collapsed .controls {
    display: none;
  }

  .primary-btn {
    background: #ff6600;
    color: #fff;
    border: none;
    border-radius: 6px;
    padding: 5px 10px;
    font-size: 12px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }

  .primary-btn:hover {
    background: #e55b00;
  }

  .primary-btn.stop {
    background: #495057;
  }

  .primary-btn.stop:hover {
    background: #343a40;
  }

  .segmented {
    display: inline-flex;
    background: #eae6d9;
    border-radius: 6px;
    padding: 2px;
    gap: 2px;
  }

  .seg-btn {
    border: none;
    background: transparent;
    color: #555;
    padding: 3px 8px;
    border-radius: 4px;
    font-size: 11.5px;
    cursor: pointer;
    white-space: nowrap;
  }

  .seg-btn:hover {
    color: #111;
  }

  .seg-btn.active {
    background: #ffffff;
    color: #ff6600;
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
  }

  .lang-select {
    background: #fff;
    border: 1px solid #d4cdbd;
    border-radius: 6px;
    padding: 4px 6px;
    font-size: 11.5px;
    color: #222;
    cursor: pointer;
    max-width: 96px;
  }

  .auto-toggle {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 6px;
    border-radius: 6px;
    cursor: pointer;
    user-select: none;
    color: #555;
    font-size: 11.5px;
    white-space: nowrap;
    transition: background 0.15s ease, color 0.15s ease;
  }

  .auto-toggle:hover {
    background: #eae6d9;
    color: #111;
  }

  .auto-toggle-input {
    position: absolute;
    opacity: 0;
    width: 0;
    height: 0;
    margin: 0;
  }

  .switch-track {
    position: relative;
    display: inline-block;
    width: 28px;
    height: 16px;
    border-radius: 999px;
    background: #cfc8b8;
    transition: background 0.18s ease;
    flex-shrink: 0;
  }

  .switch-thumb {
    position: absolute;
    top: 2px;
    left: 2px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: #ffffff;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
    transition: transform 0.18s ease;
  }

  .auto-toggle-input:checked + .switch-track {
    background: #ff6600;
  }

  .auto-toggle-input:checked + .switch-track .switch-thumb {
    transform: translateX(12px);
  }

  .auto-toggle-input:focus-visible + .switch-track {
    outline: 2px solid #ff6600;
    outline-offset: 1px;
  }

  .auto-toggle-input:checked ~ .auto-toggle-label {
    color: #ff6600;
    font-weight: 600;
  }

  .icon-btn {
    background: transparent;
    border: 1px solid transparent;
    border-radius: 6px;
    padding: 4px 6px;
    cursor: pointer;
    color: #555;
    font-size: 13px;
    line-height: 1;
  }

  .icon-btn:hover {
    background: #eae6d9;
    color: #111;
  }

  .progress {
    font-size: 11px;
    color: #6c685f;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .toast {
    position: absolute;
    right: 0;
    bottom: calc(100% + 8px);
    background: #fff5f5;
    border: 1px solid #ffa8a8;
    color: #c92a2a;
    padding: 8px 10px;
    border-radius: 8px;
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.16);
    width: max-content;
    max-width: 340px;
    font-size: 12px;
    display: none;
    align-items: center;
    gap: 8px;
    line-height: 1.4;
  }

  .toast.visible {
    display: flex;
  }

  .toast-msg {
    flex: 1;
  }

  .toast-action {
    background: #ff6600;
    color: #fff;
    border: none;
    border-radius: 5px;
    padding: 3px 8px;
    font-size: 11.5px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
  }

  .toast-action:hover {
    background: #e55b00;
  }

  .toast-close {
    background: transparent;
    border: none;
    color: #c92a2a;
    font-size: 14px;
    line-height: 1;
    cursor: pointer;
    padding: 0 2px;
  }
`;

export class FloatingToolbar {
  private readonly host: HTMLDivElement;
  private readonly shadow: ShadowRoot;
  private readonly barEl: HTMLDivElement;
  private readonly toggleBtn: HTMLButtonElement;
  private readonly progressEl: HTMLSpanElement;
  private readonly langSelect: HTMLSelectElement;
  private readonly autoToggleInput: HTMLInputElement;
  private readonly toastEl: HTMLDivElement;
  private readonly toastMsgEl: HTMLSpanElement;
  private readonly toastActionBtn: HTMLButtonElement;
  private readonly modeButtons = new Map<DisplayMode, HTMLButtonElement>();
  private toastTimer: number | null = null;

  constructor(initialSettings: ExtensionSettings, callbacks: ToolbarCallbacks) {
    this.host = document.createElement('div');
    this.host.id = 'hn-translate-toolbar-host';
    this.shadow = this.host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = TOOLBAR_STYLES;
    this.shadow.appendChild(style);

    this.toastEl = document.createElement('div');
    this.toastEl.className = 'toast';

    this.toastMsgEl = document.createElement('span');
    this.toastMsgEl.className = 'toast-msg';
    this.toastEl.appendChild(this.toastMsgEl);

    this.toastActionBtn = document.createElement('button');
    this.toastActionBtn.type = 'button';
    this.toastActionBtn.className = 'toast-action';
    this.toastActionBtn.textContent = '前往设置';
    this.toastActionBtn.style.display = 'none';
    this.toastActionBtn.addEventListener('click', () => {
      this.toastEl.classList.remove('visible');
      callbacks.onOpenOptions();
    });
    this.toastEl.appendChild(this.toastActionBtn);

    const toastCloseBtn = document.createElement('button');
    toastCloseBtn.type = 'button';
    toastCloseBtn.className = 'toast-close';
    toastCloseBtn.textContent = '×';
    toastCloseBtn.title = '关闭提示';
    toastCloseBtn.addEventListener('click', () => {
      this.toastEl.classList.remove('visible');
    });
    this.toastEl.appendChild(toastCloseBtn);

    this.shadow.appendChild(this.toastEl);

    this.barEl = document.createElement('div');
    this.barEl.className = 'bar';

    const brandBtn = document.createElement('button');
    brandBtn.type = 'button';
    brandBtn.className = 'brand';
    brandBtn.textContent = '译';
    brandBtn.title = '展开 / 收起 HNTranslate 控制栏';
    brandBtn.addEventListener('click', () => {
      this.barEl.classList.toggle('collapsed');
    });
    this.barEl.appendChild(brandBtn);

    const controls = document.createElement('div');
    controls.className = 'controls';

    this.toggleBtn = document.createElement('button');
    this.toggleBtn.type = 'button';
    this.toggleBtn.className = 'primary-btn';
    this.toggleBtn.textContent = '翻译本页';
    this.toggleBtn.addEventListener('click', callbacks.onToggleTranslate);
    controls.appendChild(this.toggleBtn);

    const segmented = document.createElement('div');
    segmented.className = 'segmented';
    const modes: Array<{ mode: DisplayMode; label: string }> = [
      { mode: 'replace', label: '原地替换' },
      { mode: 'side-by-side', label: '左右对照' },
      { mode: 'original', label: '原文' },
    ];
    for (const { mode, label } of modes) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'seg-btn';
      btn.textContent = label;
      btn.addEventListener('click', () => callbacks.onModeChange(mode));
      this.modeButtons.set(mode, btn);
      segmented.appendChild(btn);
    }
    controls.appendChild(segmented);

    this.langSelect = document.createElement('select');
    this.langSelect.className = 'lang-select';
    this.langSelect.title = '目标语言';
    for (const lang of TARGET_LANGUAGES) {
      const opt = document.createElement('option');
      opt.value = lang.code;
      opt.textContent = lang.label;
      this.langSelect.appendChild(opt);
    }
    this.langSelect.value = initialSettings.targetLang;
    this.langSelect.addEventListener('change', () => {
      callbacks.onLangChange(this.langSelect.value);
    });
    controls.appendChild(this.langSelect);

    const autoToggle = document.createElement('label');
    autoToggle.className = 'auto-toggle';
    autoToggle.title = '打开 Hacker News 页面时自动启动翻译';

    this.autoToggleInput = document.createElement('input');
    this.autoToggleInput.type = 'checkbox';
    this.autoToggleInput.className = 'auto-toggle-input';
    this.autoToggleInput.setAttribute('aria-label', '自动翻译');
    this.autoToggleInput.addEventListener('change', () => {
      callbacks.onAutoTranslateChange(this.autoToggleInput.checked);
    });
    autoToggle.appendChild(this.autoToggleInput);

    const switchTrack = document.createElement('span');
    switchTrack.className = 'switch-track';
    const switchThumb = document.createElement('span');
    switchThumb.className = 'switch-thumb';
    switchTrack.appendChild(switchThumb);
    autoToggle.appendChild(switchTrack);

    const autoLabelText = document.createElement('span');
    autoLabelText.className = 'auto-toggle-label';
    autoLabelText.textContent = '自动翻译';
    autoToggle.appendChild(autoLabelText);

    controls.appendChild(autoToggle);

    this.progressEl = document.createElement('span');
    this.progressEl.className = 'progress';
    controls.appendChild(this.progressEl);

    const settingsBtn = document.createElement('button');
    settingsBtn.type = 'button';
    settingsBtn.className = 'icon-btn';
    settingsBtn.textContent = '⚙';
    settingsBtn.title = '打开 LLM API 与翻译设置';
    settingsBtn.addEventListener('click', callbacks.onOpenOptions);
    controls.appendChild(settingsBtn);

    this.barEl.appendChild(controls);
    this.shadow.appendChild(this.barEl);

    this.setMode(initialSettings.displayMode);
    this.setAutoTranslate(initialSettings.autoTranslate);
  }

  mount(): void {
    if (!document.getElementById(this.host.id)) {
      document.body.appendChild(this.host);
    }
  }

  setMode(mode: DisplayMode): void {
    for (const [m, btn] of this.modeButtons.entries()) {
      btn.classList.toggle('active', m === mode);
    }
  }

  setTargetLang(langCode: string): void {
    if (this.langSelect.value !== langCode) {
      this.langSelect.value = langCode;
    }
  }

  setAutoTranslate(enabled: boolean): void {
    if (this.autoToggleInput.checked !== enabled) {
      this.autoToggleInput.checked = enabled;
    }
  }

  updateStatus(status: TranslatorStatus): void {
    if (status.active) {
      this.toggleBtn.textContent = '停止';
      this.toggleBtn.classList.add('stop');
    } else {
      this.toggleBtn.textContent = status.translatedCount > 0 ? '继续翻译' : '翻译本页';
      this.toggleBtn.classList.remove('stop');
    }

    if (status.totalCount > 0 && (status.active || status.translatedCount > 0)) {
      this.progressEl.textContent = `${status.translatedCount}/${status.totalCount}`;
    } else {
      this.progressEl.textContent = '';
    }

    if (status.lastError) {
      const showSettingsBtn = status.lastErrorCode === 'NO_API_KEY' || status.lastErrorCode === 'AUTH';
      this.showToast(status.lastError, showSettingsBtn);
    }
  }

  showToast(message: string, showSettingsBtn = false): void {
    this.toastMsgEl.textContent = message;
    this.toastActionBtn.style.display = showSettingsBtn ? 'inline-block' : 'none';
    this.toastEl.classList.add('visible');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('visible');
    }, showSettingsBtn ? 8000 : 5500);
  }
}
