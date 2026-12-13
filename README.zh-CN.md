# HNTranslate

[English](README.md) | 简体中文

**调用 OpenAI 兼容 LLM API 翻译 Hacker News 标题与评论的浏览器扩展（Chrome / Edge Manifest V3）**

支持 **左右对照**、**原地替换** 与 **仅看原文** 三种阅读模式，内置 **SSE 流式输出**、**代码块与链接无损保留**、**视口懒加载** 以及 **本地 LRU 缓存**，视觉风格与 Hacker News 原生界面自然融合。

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Manifest](https://img.shields.io/badge/Manifest-V3-orange.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6.svg)

---

## 效果预览

### 1. HN 首页 — 左右双语对照 + 底部悬浮工具栏

批量并发翻译帖子标题，保留域名与投票信息，右下角悬浮工具栏可一键切换模式、语言与自动翻译开关：

![HN 首页左右双语对照](docs/screenshots/frontpage-side-by-side.png)

### 2. 评论区 — 左右双语对照（保留代码块与链接）

每条评论支持独立点击 `[译]` / `[原文]` 切换：

![HN 评论区左右双语对照](docs/screenshots/comments-side-by-side.png)

### 3. 评论区 — 原地替换模式

![HN 评论区原地替换模式](docs/screenshots/comments-replace.png)

### 4. 快捷弹窗（Popup）与详细设置页（Options）

<table>
  <tr>
    <td width="38%" valign="top">
      <p align="center"><strong>扩展 Popup 快捷面板</strong></p>
      <img src="docs/screenshots/popup.png" alt="HNTranslate Popup 快捷面板" />
    </td>
    <td width="62%" valign="top">
      <p align="center"><strong>设置页（API、语言、流式输出与缓存管理）</strong></p>
      <img src="docs/screenshots/options.png" alt="HNTranslate 设置页" />
    </td>
  </tr>
</table>

---

## 核心特性

- **双语对照与原地替换**：支持 `左右对照`、`原地替换`、`原文` 三种全局模式实时切换，切换模式直接复用已缓存译文，零额外 Token 消耗；支持单条评论局部切换。
- **技术内容无损保留**：通过 DOM 序列化占位符机制完整保留 `<pre>`、`<code>`、`<a>` 及引用段落结构，避免破坏代码与链接。
- **SSE 流式输出**：评论与正文支持流式逐字渲染，大幅降低首字等待时间并减少长评论超时风险（可在设置页开关）。
- **视口懒加载与批量标题翻译**：借助 `IntersectionObserver` 仅翻译进入可视区域的内容，标题自动按批次（12 条/批）合并请求，评论并发数可自定义（1–8）。
- **多 LLM 服务商兼容**：开箱内置 OpenAI、DeepSeek、OpenRouter、SiliconFlow（硅基流动）、Ollama（本地无需 API Key）预设，并支持任意兼容 OpenAI `/chat/completions` 接口的自定义服务。
- **多目标语言与自定义 Prompt**：内置简/繁体中文、日、韩、英、法、德、西、俄语及自定义目标语言，支持填写自定义 System Prompt（可使用 `{{targetLang}}` 占位符）。
- **页面悬浮栏与自动翻译**：使用 Shadow DOM 隔离样式，支持收起/展开、查看翻译进度，并提供「自动翻译」快捷开关。
- **本地 LRU 缓存**：在 `chrome.storage.local` 中缓存最多 500 条译文，重复访问或切换语言/模式更省 Token。

---

## 安装方式

### 方式一：从 GitHub Releases 下载（推荐）

1. 前往本仓库的 [Releases](https://github.com/zttic/HNTranslate/releases) 页面，下载最新版本的 `HNTranslate-v*.zip` 并解压到本地目录。
2. 打开 Chrome 或 Edge 浏览器，访问 `chrome://extensions/`（Edge 为 `edge://extensions/`）。
3. 打开右上角的 **开发者模式（Developer mode）**。
4. 点击 **加载已解压的扩展程序（Load unpacked）**，选择刚才解压得到的目录即可。

### 方式二：从源码构建

需要 Node.js 22+（或支持 ESM 的较新 Node.js 版本）：

```bash
git clone https://github.com/zttic/HNTranslate.git
cd HNTranslate
npm ci
npm run build
```

构建完成后，在浏览器扩展管理页点击 **加载已解压的扩展程序**，选择项目根目录下的 `dist/` 文件夹。

---

## 快速配置

1. 点击浏览器工具栏中的 **HNTranslate** 图标，点击右上角 **⚙ 设置** 打开设置页。
2. 选择 **服务商预设** 或自定义兼容 OpenAI 接口的 `Base URL`、`API Key` 与 `Model`：

| 服务商预设 | 默认 Base URL | 默认模型 | 是否需要 API Key |
| --- | --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` | 是 |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` | 是 |
| OpenRouter | `https://openrouter.ai/api/v1` | `google/gemini-2.0-flash-001` | 是 |
| SiliconFlow (硅基流动) | `https://api.siliconflow.cn/v1` | `Qwen/Qwen2.5-7B-Instruct` | 是 |
| Ollama (本地) | `http://localhost:11434/v1` | `qwen2.5:7b` | 否 |
| 自定义 (OpenAI 兼容) | 自定义 | 自定义 | 按服务商要求 |

3. 点击 **测试连接** 验证配置无误后，点击 **保存设置**。
4. 访问 [Hacker News](https://news.ycombinator.com/)，点击右下角悬浮栏的 **翻译本页**，或开启 **自动翻译** 开关即可体验。

---

## 开发与构建

### 目录结构

```text
HNTranslate/
├── manifest.json            # Chrome Extension Manifest V3 配置
├── scripts/                 # 构建、图标生成、ZIP 打包与自动发布脚本
├── src/
│   ├── background/          # Service Worker 与 OpenAI 兼容 LLM 客户端（含 SSE 流式）
│   ├── content/             # HN 页面解析、DOM 序列化、双模式渲染器、悬浮栏与调度器
│   ├── popup/               # 浏览器工具栏快捷弹窗
│   ├── options/             # 扩展详细设置页
│   └── shared/              # 类型定义、预设常量、配置存储与 LRU 缓存
├── tests/                   # Vitest 单元测试
└── docs/screenshots/        # README 效果预览图
```

### 常用命令

```bash
npm run build       # 使用 Vite 构建扩展产物到 dist/
npm run package     # 构建并打包发布用 ZIP 与 SHA256 校验文件到 release/
npm run typecheck   # TypeScript 类型检查
npm test            # 运行 Vitest 单元测试
```

---

## 隐私说明

- 所有配置项（包括 API Key）与本地译文缓存均仅保存在浏览器本地 `chrome.storage.local` 中。
- 扩展不会收集或上传任何用户数据至作者或第三方服务器，翻译请求仅直接发往你在设置页配置的 LLM API 地址。

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
