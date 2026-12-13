# HNTranslate

English | [简体中文](README.zh-CN.md)

**A browser extension (Chrome / Edge Manifest V3) that translates Hacker News stories and comments using OpenAI-compatible LLM APIs.**

Read Hacker News in **Side-by-Side Bilingual**, **In-Place Replacement**, or **Original** mode. HNTranslate supports **SSE streaming**, uses placeholders to preserve **code and links**, translates **post bodies and comments** as you scroll, and caches translations locally.

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Manifest](https://img.shields.io/badge/Manifest-V3-orange.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6.svg)

---

## Preview

### 1. HN Front Page — Side-by-Side Bilingual + Floating Toolbar

HNTranslate translates story titles one batch at a time while keeping domains and vote counts visible. Use the floating toolbar at the bottom right to change the display mode or target language and toggle auto-translate.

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
- **Code and links** are replaced with placeholders before translation. If the model returns the placeholders unchanged, HNTranslate restores the original `<pre>`, `<code>`, and `<a>` elements. Quoted text is translated as regular text without the `<blockquote>` wrapper.
- **SSE Streaming Output**: Streams translated comments and post bodies token-by-token to minimize perceived latency and avoid timeouts on long threads (toggleable in Options).
- **Story titles** are translated across the entire page in sequential batches of up to 12, including titles outside the viewport.
- **Post bodies and comments** are queued for translation when they enter the viewport or come within 240 pixels above or below it. You can set the number of concurrent requests from 1 to 8.
- **Provider presets** include OpenAI, DeepSeek, OpenRouter, SiliconFlow, and local Ollama. You can also configure a custom OpenAI-compatible `/chat/completions` endpoint.
- **Multi-Language & Custom System Prompt**: Built-in Simplified/Traditional Chinese, Japanese, Korean, English, French, German, Spanish, Russian, custom target languages, and customizable system prompts (with `{{targetLang}}` placeholder support).
- **Floating Page Toolbar & Auto-Translate**: Style-isolated via Shadow DOM with collapse/expand, live progress counter, and a one-click auto-translate switch.
- The **local cache** stores up to 500 translations in `chrome.storage.local`. When the cache exceeds that limit, it removes the entries with the oldest write timestamps first. Reading a translation leaves its timestamp unchanged.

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
2. Choose a **Provider Preset** or enter a custom `Base URL` and `Model`. HNTranslate requires an `API Key` for remote endpoints even if the provider allows anonymous access.

| Provider Preset | Default Base URL | Default Model | API Key Required |
| --- | --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` | Yes |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` | Yes |
| OpenRouter | `https://openrouter.ai/api/v1` | `google/gemini-2.0-flash-001` | Yes |
| SiliconFlow | `https://api.siliconflow.cn/v1` | `Qwen/Qwen2.5-7B-Instruct` | Yes |
| Ollama (Local) | `http://localhost:11434/v1` | `qwen2.5:7b` | No |
| Custom (OpenAI-compatible) | Custom | Custom | Yes, except for `localhost` and `127.0.0.1` |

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
│   └── shared/              # Types, provider/language presets, storage & translation cache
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

- HNTranslate stores settings, including your API key, and cached translations in your browser's `chrome.storage.local`. It collects no analytics.
- For uncached translations, HNTranslate sends the story titles, post bodies, or comments being translated directly to your configured LLM endpoint, along with the system prompt. This includes your custom prompt when used. Auto-translate can send these requests as soon as you open a Hacker News page.
- If you enter an API key, HNTranslate sends it to that endpoint in the `Authorization` header for both connection tests and translation requests. Check the endpoint and its data retention policy before use.

---

## License

Released under the [MIT License](LICENSE).
