# HNTranslate

[English](README.md) | 简体中文

**调用 OpenAI 兼容 LLM API 翻译 Hacker News 标题与评论的浏览器扩展（Chrome / Edge Manifest V3）**

支持 **左右对照**、**原地替换** 与 **仅看原文** 三种阅读模式。HNTranslate 支持 **SSE 流式输出**，通过占位符保留**代码与链接**，随页面滚动按需翻译**帖子正文和评论**，并在本地缓存译文。

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Manifest](https://img.shields.io/badge/Manifest-V3-orange.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6.svg)

---

## 效果预览

### 1. HN 首页 — 左右双语对照 + 底部悬浮工具栏

HNTranslate 依次分批翻译帖子标题，保留域名与投票信息。通过右下角的悬浮工具栏可以切换显示模式和目标语言，也可以开启或关闭自动翻译。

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
- **代码与链接**在翻译前会被替换为占位符。只要模型原样返回占位符，扩展就能还原对应的 `<pre>`、`<code>` 和 `<a>` 元素。引用内容按普通文本翻译，不保留 `<blockquote>` 标签。
- **SSE 流式输出**：评论与正文支持流式逐字渲染，大幅降低首字等待时间并减少长评论超时风险（可在设置页开关）。
- 整页的**帖子标题**都会按顺序分批翻译，每批最多 12 条，包括可视区域外的标题。
- **帖子正文和评论**进入可视区域或其上下各 240 像素的范围时，就会加入翻译队列。并发请求数可设为 1 至 8。
- **服务商预设**包括 OpenAI、DeepSeek、OpenRouter、SiliconFlow（硅基流动）和本地 Ollama。也可以自定义兼容 OpenAI `/chat/completions` 接口的服务。
- **多目标语言与自定义 Prompt**：内置简/繁体中文、日、韩、英、法、德、西、俄语及自定义目标语言，支持填写自定义 System Prompt（可使用 `{{targetLang}}` 占位符）。
- **页面悬浮栏与自动翻译**：使用 Shadow DOM 隔离样式，支持收起/展开、查看翻译进度，并提供「自动翻译」快捷开关。
- **本地缓存**在 `chrome.storage.local` 中最多保存 500 条译文。超过上限时，优先删除上次写入时间最早的记录。读取译文不会更新写入时间。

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
2. 选择 **服务商预设** 或自定义 `Base URL` 和 `Model`。使用远程服务时，即使服务商允许匿名访问，HNTranslate 也要求填写 `API Key`。

| 服务商预设 | 默认 Base URL | 默认模型 | 是否需要 API Key |
| --- | --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | `gpt-4o-mini` | 是 |
| DeepSeek | `https://api.deepseek.com/v1` | `deepseek-chat` | 是 |
| OpenRouter | `https://openrouter.ai/api/v1` | `google/gemini-2.0-flash-001` | 是 |
| SiliconFlow (硅基流动) | `https://api.siliconflow.cn/v1` | `Qwen/Qwen2.5-7B-Instruct` | 是 |
| Ollama (本地) | `http://localhost:11434/v1` | `qwen2.5:7b` | 否 |
| 自定义 (OpenAI 兼容) | 自定义 | 自定义 | 是，`localhost` 和 `127.0.0.1` 除外 |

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
│   └── shared/              # 类型定义、预设常量、配置存储与译文缓存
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

- HNTranslate 将设置（包括 API Key）和译文缓存保存在浏览器的 `chrome.storage.local` 中，不收集使用统计数据。
- 对于未命中缓存的内容，HNTranslate 会将待翻译的帖子标题、正文或评论连同系统提示词直接发送到你配置的 LLM API 地址。使用自定义提示词时，请求中也会包含该提示词。开启自动翻译后，打开 Hacker News 页面就可能触发这些请求。
- 如果填写了 API Key，HNTranslate 会在测试连接和请求翻译时通过 `Authorization` 请求头将其发送到该地址。使用前请核对 API 地址并了解服务商的数据保留政策。

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
