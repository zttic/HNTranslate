import { describe, expect, it, vi } from 'vitest';
import {
  callChatCompletion,
  callChatCompletionStream,
  LLMClientError,
  normalizeChatEndpoint,
  parseBatchJsonResponse,
  parseSseDataLine,
  translateBatchTitles,
} from '../src/background/llm-client';
import { DEFAULT_SETTINGS } from '../src/shared/constants';

describe('llm-client', () => {
  it('normalizes OpenAI-compatible base URLs properly', () => {
    expect(normalizeChatEndpoint('https://api.openai.com/v1')).toBe('https://api.openai.com/v1/chat/completions');
    expect(normalizeChatEndpoint('https://api.openai.com/v1/')).toBe('https://api.openai.com/v1/chat/completions');
    expect(normalizeChatEndpoint('https://custom.ai/v1/chat/completions')).toBe('https://custom.ai/v1/chat/completions');
  });

  it('parses clean JSON arrays, markdown-fenced JSON arrays, and numbered line fallbacks', () => {
    expect(parseBatchJsonResponse('["标题一", "标题二"]', 2)).toEqual(['标题一', '标题二']);
    expect(parseBatchJsonResponse('```json\n["标题一", "标题二"]\n```', 2)).toEqual(['标题一', '标题二']);
    expect(parseBatchJsonResponse('1. 标题一\n2. 标题二', 2)).toEqual(['标题一', '标题二']);
    expect(() => parseBatchJsonResponse('["only one"]', 2)).toThrow(LLMClientError);
  });

  it('rejects remote calls without API key but allows localhost without API key', async () => {
    await expect(
      callChatCompletion(
        { baseUrl: 'https://api.openai.com/v1', apiKey: '', model: 'gpt-4o-mini' },
        [{ role: 'user', content: 'hi' }],
      ),
    ).rejects.toMatchObject({ code: 'NO_API_KEY' });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '你好' } }] }),
    } as unknown as Response);

    const res = await callChatCompletion(
      { baseUrl: 'http://localhost:11434/v1', apiKey: '', model: 'qwen2.5:7b' },
      [{ role: 'user', content: 'hi' }],
      mockFetch as unknown as typeof fetch,
    );
    expect(res).toBe('你好');
  });

  it('maps 401 and 429 HTTP errors to typed LLMClientError codes', async () => {
    const fetch401 = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ error: { message: 'Invalid API key' } }),
    } as unknown as Response);

    await expect(
      callChatCompletion(
        { baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-bad', model: 'gpt-4o-mini' },
        [{ role: 'user', content: 'hi' }],
        fetch401 as unknown as typeof fetch,
      ),
    ).rejects.toMatchObject({ code: 'AUTH', status: 401 });

    const fetch429 = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      json: async () => ({ error: { message: 'Rate limit exceeded' } }),
    } as unknown as Response);

    await expect(
      callChatCompletion(
        { baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-ok', model: 'gpt-4o-mini' },
        [{ role: 'user', content: 'hi' }],
        fetch429 as unknown as typeof fetch,
      ),
    ).rejects.toMatchObject({ code: 'RATE_LIMIT', status: 429 });
  });

  it('translates batch titles via a single chat completion call', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: '["开源数据库发布", "Rust 2026 路线图"]' } }],
      }),
    } as unknown as Response);

    const result = await translateBatchTitles(
      ['Open source DB released', 'Rust 2026 roadmap'],
      'Simplified Chinese (简体中文)',
      { ...DEFAULT_SETTINGS, apiKey: 'sk-test' },
      mockFetch as unknown as typeof fetch,
    );

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(result).toEqual(['开源数据库发布', 'Rust 2026 路线图']);
  });

  it('parses SSE data lines and streams incremental chunks across split boundaries', async () => {
    expect(parseSseDataLine('data: {"choices":[{"delta":{"content":"你好"}}]}')).toEqual({
      done: false,
      delta: '你好',
    });
    expect(parseSseDataLine('data: [DONE]')).toEqual({ done: true, delta: '' });
    expect(parseSseDataLine(': keep-alive')).toBeNull();

    const encoder = new TextEncoder();
    const chunks = [
      'data: {"choices":[{"delta":{"content":"你好"}}]}\n\ndata: {"choi',
      'ces":[{"delta":{"content":"，世界"}}]}\n\ndata: [DONE]\n\n',
    ];
    let idx = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (idx < chunks.length) {
          controller.enqueue(encoder.encode(chunks[idx++]));
        } else {
          controller.close();
        }
      },
    });

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'content-type': 'text/event-stream' }),
      body: stream,
    } as unknown as Response);

    const deltas: string[] = [];
    const final = await callChatCompletionStream(
      { baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-test', model: 'gpt-4o-mini' },
      [{ role: 'user', content: 'Hello, world' }],
      (delta) => deltas.push(delta),
      mockFetch as unknown as typeof fetch,
    );

    expect(deltas).toEqual(['你好', '，世界']);
    expect(final).toBe('你好，世界');
  });
});
