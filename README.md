# HNTranslate

English | [简体中文](README.zh-CN.md)

**A browser extension (Chrome / Edge Manifest V3) that translates Hacker News stories and comments using OpenAI-compatible LLM APIs.**

Supports **Side-by-Side Bilingual**, **In-Place Replacement**, and **Original** reading modes, with built-in **SSE streaming output**, **lossless preservation of code blocks & links**, **viewport lazy loading**, and a **local LRU cache** — styled to blend naturally with Hacker News.

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Manifest](https://img.shields.io/badge/Manifest-V3-orange.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6.svg)

---

## Preview

### 1. HN Front Page — Side-by-Side Bilingual + Floating Toolbar

Batch-translates story titles concurrently while preserving domains and vote counts. The bottom-right floating toolbar lets you switch display modes, target language, and auto-translate in one click:

![HN Front Page Side-by-Side](docs/screenshots/frontpage-side-by-side.png)

### 2. Comments — Side-by-Side Bilingual (Code & Links Preserved)

Each comment can be toggled individually with the inline `[译]` / `[原文]` button:

![HN Comments Side-by-Side](docs/screenshots/comments-side-by-side.png)

### 3. Comments — In-Place Replacement Mode

![HN Comments In-Place Replacement](docs/screenshots/comments-replace.png)

### 4. Extension Popup & Options Page

<table>
  <tr>
    <td width="38%" valign="top">
      <p align="center"><strong>Quick Popup Panel</strong></p>
      <img src="docs/screenshots/popup.png" alt="HNTranslate Popup" />
    </td>
    <td width="62%" valign="top">
      <p align="center"><strong>Options Page (API, Language, Streaming &amp; Cache)</strong></p>
      <img src="docs/screenshots/options.png" alt="HNTranslate Options Page" />
    </td>
  </tr>
</table>

---

## Features

- **Side-by-Side & In-Place Modes**: Switch globally between `Side-by-Side`, `In-Place Replacement`, and `Original` at any time with zero extra token usage (reusing cached translations), plus per-comment toggles.
- **Lossless Technical Formatting**: Uses placeholder-based DOM serialization to preserve `<pre>`, `<code>`, `<a>` links, and quote blocks intact during translation.
- **SSE Streaming Output**: Streams translated comments and post bodies token-by-token to minimize perceived latency and avoid timeouts on long threads (toggleable in Options).
- **Viewport Lazy Loading & Batched Titles**: Powered by `IntersectionObserver` to translate only visible items, batching story titles (12 per request) and supporting configurable comment concurrency (1–8).
- **Multi-Provider OpenAI-Compatible Support**: Built-in presets for OpenAI, DeepSeek, OpenRouter, SiliconFlow, and local Ollama (no API key required), plus any custom OpenAI `/chat/completions`-compatible endpoint.
- **Multi-Language & Custom System Prompt**: Built-in Simplified/Traditional Chinese, Japanese, Korean, English, French, German, Spanish, Russian, custom target languages, and customizable system prompts (with `{{targetLang}}` placeholder support).
- **Floating Page Toolbar & Auto-Translate**: Style-isolated via Shadow DOM with collapse/expand, live progress counter, and a one-click auto-translate switch.
- **Local LRU Cache**: Stores up to 500 translations in `chrome.storage.local` to save tokens across page revisits and mode switches.

---

## Installation

### Option 1: Download from GitHub Releases (Recommended)

1. Go to the [Releases](https://github.com/zttic/HNTranslate/releases) page, download the latest `HNTranslate-v*.zip`, and extract it to a local folder.
2. Open Chrome or Edge and navigate to `chrome://extensions/` (or `edge://extensions/`).
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the extracted folder.

### Option 2: Build from Source

Requires Node.js 22+ (or a recent Node.js version with ESM support):

```bash
git clone https://github.com/zttic/HNTranslate.git
cd HNTranslate
npm ci
npm run build
```

Then open your browser's extensions page, click **Load unpacked**, and select the generated `dist/` directory.

---

## Quick Setup

1. Click the **HNTranslate** icon in the browser toolbar and open **Settings (⚙)**.
2. Choose a **Provider Preset** or enter your custom OpenAI-compatible `Base URL`, `API Key`, and `Model`:

| Provider Preset | Default Base URL | Default Model | API Key Required |
| --- | --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` | Yes |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` | Yes |
| OpenRouter | `https://openrouter.ai/api/v1` | `google/gemini-2.0-flash-001` | Yes |
| SiliconFlow | `https://api.siliconflow.cn/v1` | `Qwen/Qwen2.5-7B-Instruct` | Yes |
| Ollama (Local) | `http://localhost:11434/v1` | `qwen2.5:7b` | No |
| Custom (OpenAI-compatible) | Custom | Custom | Per provider |

3. Click **Test Connection** to verify your configuration, then click **Save Settings**.
4. Visit [Hacker News](https://news.ycombinator.com/) and click **Translate Page** in the bottom-right floating toolbar (or enable **Auto-translate**).

---

## Development & Build

### Project Structure

```text
HNTranslate/
├── manifest.json            # Chrome Extension Manifest V3 definition
├── scripts/                 # Build, icon generator, ZIP packager & release scripts
├── src/
│   ├── background/          # Service worker & OpenAI-compatible LLM client (with SSE)
│   ├── content/             # HN parser, DOM serializer, renderer, toolbar & scheduler
│   ├── popup/               # Browser action popup UI
│   ├── options/             # Extension options page
│   └── shared/              # Types, provider/language presets, storage & LRU cache
├── tests/                   # Vitest unit tests
└── docs/screenshots/        # README preview screenshots
```

### Scripts

```bash
npm run build       # Build extension bundle into dist/ via Vite
npm run package     # Build and package release ZIP + SHA256 checksum into release/
npm run typecheck   # Run TypeScript type checking
npm test            # Run Vitest unit tests
```

---

## Privacy

- All settings (including your API Key) and cached translations are stored strictly locally in `chrome.storage.local`.
- No analytics or user data are collected or sent to any third-party server; translation requests go directly to the LLM API endpoint you configure.

---

## License

Released under the [MIT License](LICENSE).
