import type { ExtensionSettings } from '../shared/types';

export class LLMClientError extends Error {
  readonly code: 'NO_API_KEY' | 'AUTH' | 'RATE_LIMIT' | 'NETWORK' | 'PARSE' | 'UNKNOWN';
  readonly status?: number;

  constructor(
    message: string,
    code: 'NO_API_KEY' | 'AUTH' | 'RATE_LIMIT' | 'NETWORK' | 'PARSE' | 'UNKNOWN',
    status?: number,
  ) {
    super(message);
    this.name = 'LLMClientError';
    this.code = code;
    this.status = status;
  }
}

export interface ChatCompletionConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export function isLocalhostUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '::1';
  } catch {
    return false;
  }
}

export function normalizeChatEndpoint(baseUrl: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new LLMClientError('请先在设置页配置 LLM API Base URL。', 'NETWORK');
  }
  if (trimmed.endsWith('/chat/completions')) {
    return trimmed;
  }
  return `${trimmed}/chat/completions`;
}

export function buildSingleSystemPrompt(targetLangName: string, kind: 'title' | 'comment' | 'toptext', customPrompt?: string): string {
  if (customPrompt && customPrompt.trim()) {
    return customPrompt.trim().replace(/\{\{targetLang\}\}/g, targetLangName);
  }
  const contextHint =
    kind === 'title'
      ? 'This is a Hacker News submission title. Keep it concise and idiomatic.'
      : 'This is a Hacker News technical discussion post/comment. Keep the tone natural and accurate for software engineers.';

  return [
    `You are an expert technical translator translating Hacker News content into ${targetLangName}.`,
    contextHint,
    'Rules:',
    '1. Preserve technical terms, library/product names, and acronyms naturally when appropriate.',
    '2. STRICTLY preserve all placeholders like [[CODE_0]], [[ICODE_0]], [[URL_0]], [[LINK_0]] verbatim without translating or modifying them.',
    '3. Preserve paragraph breaks (blank lines) and quote markers (>).',
    '4. Output ONLY the translated text without any preamble, explanation, or surrounding quotes.',
  ].join('\n');
}

export function buildBatchTitlesSystemPrompt(targetLangName: string): string {
  return [
    `You are an expert technical translator translating Hacker News story titles into ${targetLangName}.`,
    'You will receive a JSON array of English/source titles.',
    'Return ONLY a valid JSON array of translated strings with the EXACT SAME length and order.',
    'Preserve product names, technical terms, and prefixes like "Show HN:", "Ask HN:", "Launch HN:" naturally.',
    'Do not include markdown fences, commentary, or extra keys.',
  ].join('\n');
}

export function parseBatchJsonResponse(rawContent: string, expectedLength: number): string[] {
  let cleaned = rawContent.trim();

  // Strip optional markdown code fences ```json ... ```
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  // Try direct JSON parse first
  try {
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed) && parsed.length === expectedLength) {
      return parsed.map((item) => String(item ?? '').trim());
    }
    if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { translations?: unknown[] }).translations)) {
      const arr = (parsed as { translations: unknown[] }).translations;
      if (arr.length === expectedLength) {
        return arr.map((item) => String(item ?? '').trim());
      }
    }
  } catch {
    // Try extracting the first JSON array substring
    const start = cleaned.indexOf('[');
    const end = cleaned.lastIndexOf(']');
    if (start !== -1 && end > start) {
      try {
        const sliced = JSON.parse(cleaned.slice(start, end + 1));
        if (Array.isArray(sliced) && sliced.length === expectedLength) {
          return sliced.map((item) => String(item ?? '').trim());
        }
      } catch {
        // fall through to line-based fallback
      }
    }
  }

  // Line-based fallback if the model returned numbered/plain lines matching exact length
  const lines = cleaned
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.replace(/^\d+[\.\)]\s*/, '').replace(/^["']|["']$/g, '').trim());

  if (lines.length === expectedLength) {
    return lines;
  }

  throw new LLMClientError(
    `批量翻译返回格式不匹配（期望 ${expectedLength} 条）。`,
    'PARSE',
  );
}

export async function callChatCompletion(
  config: ChatCompletionConfig,
  messages: Array<{ role: 'system' | 'user'; content: string }>,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const endpoint = normalizeChatEndpoint(config.baseUrl);
  const apiKey = config.apiKey.trim();

  if (!apiKey && !isLocalhostUrl(endpoint)) {
    throw new LLMClientError('请先在设置页填写 API Key。', 'NO_API_KEY');
  }

  if (!config.model.trim()) {
    throw new LLMClientError('请先在设置页填写模型名称（Model）。', 'UNKNOWN');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }

  const controller = new AbortController();
  const timeoutMs = config.timeoutMs ?? 90_000;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: config.model.trim(),
        temperature: config.temperature ?? 0.2,
        messages,
      }),
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new LLMClientError('LLM API 请求超时，请检查网络或模型响应速度。', 'NETWORK');
    }
    const hint = isLocalhostUrl(endpoint)
      ? '无法连接本地服务，请确认 Ollama 等本地服务已启动并允许跨域访问。'
      : `网络请求失败：${err instanceof Error ? err.message : String(err)}`;
    throw new LLMClientError(hint, 'NETWORK');
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    let detail = '';
    try {
      const errJson = (await response.json()) as { error?: { message?: string }; message?: string };
      detail = errJson?.error?.message || errJson?.message || '';
    } catch {
      detail = await response.text().catch(() => '');
    }

    if (response.status === 401 || response.status === 403) {
      throw new LLMClientError(`API Key 无效或无权限 (${response.status})${detail ? `: ${detail}` : ''}`, 'AUTH', response.status);
    }
    if (response.status === 429) {
      throw new LLMClientError(`请求过于频繁或额度不足 (429)${detail ? `: ${detail}` : ''}`, 'RATE_LIMIT', 429);
    }
    throw new LLMClientError(
      `API 请求失败 (${response.status})${detail ? `: ${detail.slice(0, 160)}` : ''}`,
      'UNKNOWN',
      response.status,
    );
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };

  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new LLMClientError('LLM 返回内容为空。', 'PARSE');
  }

  return content.trim();
}

export function parseSseDataLine(line: string): { done: boolean; delta: string } | null {
  const trimmed = line.trim();
  if (!trimmed || !trimmed.startsWith('data:')) return null;
  const payload = trimmed.slice(5).trim();
  if (!payload) return null;
  if (payload === '[DONE]') {
    return { done: true, delta: '' };
  }
  try {
    const json = JSON.parse(payload) as {
      choices?: Array<{
        delta?: { content?: string | null };
        message?: { content?: string | null };
      }>;
    };
    const delta = json?.choices?.[0]?.delta?.content ?? json?.choices?.[0]?.message?.content ?? '';
    return { done: false, delta: typeof delta === 'string' ? delta : '' };
  } catch {
    return null;
  }
}

export async function callChatCompletionStream(
  config: ChatCompletionConfig,
  messages: Array<{ role: 'system' | 'user'; content: string }>,
  onChunk: (delta: string, accumulated: string) => void,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const endpoint = normalizeChatEndpoint(config.baseUrl);
  const apiKey = config.apiKey.trim();

  if (!apiKey && !isLocalhostUrl(endpoint)) {
    throw new LLMClientError('请先在设置页填写 API Key。', 'NO_API_KEY');
  }

  if (!config.model.trim()) {
    throw new LLMClientError('请先在设置页填写模型名称（Model）。', 'UNKNOWN');
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  };
  if (apiKey) {
    headers['Authorization'] = `Bearer ${apiKey}`;
  }

  const controller = new AbortController();
  const idleTimeoutMs = config.timeoutMs ?? 60_000;
  let abortedByTimeout = false;
  let timer = setTimeout(() => {
    abortedByTimeout = true;
    controller.abort();
  }, idleTimeoutMs);

  const resetIdleTimer = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      abortedByTimeout = true;
      controller.abort();
    }, idleTimeoutMs);
  };

  const onExternalAbort = () => controller.abort();
  if (config.signal) {
    if (config.signal.aborted) {
      clearTimeout(timer);
      throw new LLMClientError('请求已取消。', 'NETWORK');
    }
    config.signal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const cleanup = () => {
    clearTimeout(timer);
    config.signal?.removeEventListener('abort', onExternalAbort);
  };

  let response: Response;
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: config.model.trim(),
        temperature: config.temperature ?? 0.2,
        stream: true,
        messages,
      }),
      signal: controller.signal,
    });
  } catch (err) {
    cleanup();
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new LLMClientError(
        abortedByTimeout ? 'LLM 流式请求超时，请检查网络或模型响应速度。' : '请求已取消。',
        'NETWORK',
      );
    }
    const hint = isLocalhostUrl(endpoint)
      ? '无法连接本地服务，请确认 Ollama 等本地服务已启动并允许跨域访问。'
      : `网络请求失败：${err instanceof Error ? err.message : String(err)}`;
    throw new LLMClientError(hint, 'NETWORK');
  }

  if (!response.ok) {
    let detail = '';
    try {
      const errJson = (await response.json()) as { error?: { message?: string }; message?: string };
      detail = errJson?.error?.message || errJson?.message || '';
    } catch {
      detail = await response.text().catch(() => '');
    }
    cleanup();

    if (response.status === 401 || response.status === 403) {
      throw new LLMClientError(`API Key 无效或无权限 (${response.status})${detail ? `: ${detail}` : ''}`, 'AUTH', response.status);
    }
    if (response.status === 429) {
      throw new LLMClientError(`请求过于频繁或额度不足 (429)${detail ? `: ${detail}` : ''}`, 'RATE_LIMIT', 429);
    }
    throw new LLMClientError(
      `API 请求失败 (${response.status})${detail ? `: ${detail.slice(0, 160)}` : ''}`,
      'UNKNOWN',
      response.status,
    );
  }

  // Fallback if upstream ignored stream: true and returned plain JSON
  const contentType = response.headers?.get?.('content-type') ?? '';
  if (contentType.includes('application/json') || !response.body) {
    try {
      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string | null } }>;
      };
      const content = data?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) {
        throw new LLMClientError('LLM 返回内容为空。', 'PARSE');
      }
      const finalText = content.trim();
      onChunk(finalText, finalText);
      return finalText;
    } finally {
      cleanup();
    }
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let accumulated = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      resetIdleTimer();

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const parsed = parseSseDataLine(line);
        if (!parsed) continue;
        if (parsed.done) {
          break;
        }
        if (parsed.delta) {
          accumulated += parsed.delta;
          onChunk(parsed.delta, accumulated);
        }
      }
    }

    // Flush any trailing line in buffer
    if (buffer.trim()) {
      const parsed = parseSseDataLine(buffer);
      if (parsed && !parsed.done && parsed.delta) {
        accumulated += parsed.delta;
        onChunk(parsed.delta, accumulated);
      }
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new LLMClientError(
        abortedByTimeout ? 'LLM 流式响应空闲超时。' : '请求已取消。',
        'NETWORK',
      );
    }
    throw err;
  } finally {
    cleanup();
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }

  const finalText = accumulated.trim();
  if (!finalText) {
    throw new LLMClientError('LLM 流式返回内容为空。', 'PARSE');
  }
  return finalText;
}

export async function translateSingleText(
  text: string,
  kind: 'title' | 'comment' | 'toptext',
  targetLangName: string,
  settings: ExtensionSettings,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const systemPrompt = buildSingleSystemPrompt(targetLangName, kind, settings.customSystemPrompt);
  return callChatCompletion(
    {
      baseUrl: settings.baseUrl,
      apiKey: settings.apiKey,
      model: settings.model,
      temperature: settings.temperature,
    },
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: text },
    ],
    fetchImpl,
  );
}

export async function translateSingleTextStream(
  text: string,
  kind: 'title' | 'comment' | 'toptext',
  targetLangName: string,
  settings: ExtensionSettings,
  onChunk: (delta: string, accumulated: string) => void,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const systemPrompt = buildSingleSystemPrompt(targetLangName, kind, settings.customSystemPrompt);
  return callChatCompletionStream(
    {
      baseUrl: settings.baseUrl,
      apiKey: settings.apiKey,
      model: settings.model,
      temperature: settings.temperature,
      signal,
    },
    [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: text },
    ],
    onChunk,
    fetchImpl,
  );
}

export async function translateBatchTitles(
  titles: string[],
  targetLangName: string,
  settings: ExtensionSettings,
  fetchImpl: typeof fetch = fetch,
): Promise<string[]> {
  if (titles.length === 0) return [];
  if (titles.length === 1) {
    const single = await translateSingleText(titles[0], 'title', targetLangName, settings, fetchImpl);
    return [single];
  }

  const raw = await callChatCompletion(
    {
      baseUrl: settings.baseUrl,
      apiKey: settings.apiKey,
      model: settings.model,
      temperature: settings.temperature,
    },
    [
      { role: 'system', content: buildBatchTitlesSystemPrompt(targetLangName) },
      { role: 'user', content: JSON.stringify(titles) },
    ],
    fetchImpl,
  );

  return parseBatchJsonResponse(raw, titles.length);
}
