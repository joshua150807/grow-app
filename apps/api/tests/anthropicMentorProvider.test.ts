import Anthropic from '@anthropic-ai/sdk';
import { describe, expect, it, vi } from 'vitest';
import { createMentorReplyEngine } from '../src/modules/mentor/mentorReplyEngine.js';
import {
  createAnthropicMentorProvider,
  MENTOR_REFUSAL_REPLY,
  type AnthropicMessagesClient,
} from '../src/modules/mentor/provider/anthropicMentorProvider.js';
import { createMentorProvider } from '../src/modules/mentor/provider/createMentorProvider.js';
import { MentorProviderError } from '../src/modules/mentor/provider/mentorProvider.js';

const config = {
  ANTHROPIC_API_KEY: 'test-key',
  MENTOR_ANTHROPIC_MODEL: 'claude-sonnet-5-5',
  MENTOR_ANTHROPIC_EFFORT: 'low' as const,
};

type FakeMessage = {
  model?: string;
  stop_reason?: string;
  content?: Array<{ type: string; text?: string }>;
  usage?: Record<string, number | null>;
};

function fakeClient(result: FakeMessage | Error) {
  const create = vi.fn(async () => {
    if (result instanceof Error) throw result;
    return {
      model: result.model ?? 'claude-sonnet-5-5',
      stop_reason: result.stop_reason ?? 'end_turn',
      content: result.content ?? [{ type: 'text', text: 'Hallo!' }],
      usage: result.usage ?? { input_tokens: 100, cache_read_input_tokens: 900, cache_creation_input_tokens: 0, output_tokens: 50 },
    };
  });
  const client = { beta: { messages: { create } } } as unknown as AnthropicMessagesClient;
  return { client, create };
}

function request(signal = new AbortController().signal) {
  return {
    system: 'SYSTEM',
    messages: [
      { role: 'user' as const, content: 'Frage 1' },
      { role: 'assistant' as const, content: 'Antwort 1' },
      { role: 'user' as const, content: 'Frage 2' },
    ],
    maxOutputTokens: 4096,
    signal,
  };
}

describe('anthropic mentor provider', () => {
  it('sends model, effort, caching, fallbacks, system prompt and history', async () => {
    const { client, create } = fakeClient({});
    const signal = new AbortController().signal;
    await createAnthropicMentorProvider(config, client).generateReply(request(signal));

    expect(create).toHaveBeenCalledTimes(1);
    const [params, options] = create.mock.calls[0] as unknown as [Record<string, unknown>, { signal: AbortSignal }];
    expect(params).toMatchObject({
      model: 'claude-sonnet-5-5',
      max_tokens: 4096,
      system: 'SYSTEM',
      output_config: { effort: 'low' },
      cache_control: { type: 'ephemeral' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      messages: [
        { role: 'user', content: 'Frage 1' },
        { role: 'assistant', content: 'Antwort 1' },
        { role: 'user', content: 'Frage 2' },
      ],
    });
    expect(params).not.toHaveProperty('thinking');
    expect(params).not.toHaveProperty('temperature');
    expect(options.signal).toBe(signal);
  });

  it('returns only text blocks and counts cached input tokens', async () => {
    const { client } = fakeClient({
      content: [
        { type: 'thinking', text: '' },
        { type: 'text', text: 'Teil 1' },
        { type: 'fallback' },
        { type: 'text', text: 'Teil 2' },
      ],
    });
    const reply = await createAnthropicMentorProvider(config, client).generateReply(request());
    expect(reply).toEqual({
      content: 'Teil 1\nTeil 2',
      model: 'claude-sonnet-5-5',
      inputTokens: 1000,
      outputTokens: 50,
      truncated: false,
    });
  });

  it('flags truncated replies', async () => {
    const { client } = fakeClient({ stop_reason: 'max_tokens' });
    expect((await createAnthropicMentorProvider(config, client).generateReply(request())).truncated).toBe(true);
  });

  it('answers politely when the whole chain refuses', async () => {
    const { client } = fakeClient({ stop_reason: 'refusal', content: [] });
    const reply = await createAnthropicMentorProvider(config, client).generateReply(request());
    expect(reply.content).toBe(MENTOR_REFUSAL_REPLY);
  });

  it('rejects empty replies', async () => {
    const { client } = fakeClient({ content: [{ type: 'text', text: '  ' }] });
    await expect(createAnthropicMentorProvider(config, client).generateReply(request()))
      .rejects.toMatchObject({ kind: 'invalid_response' });
  });

  it('maps SDK errors to provider error kinds', async () => {
    const cases: Array<[Error, string]> = [
      [new Anthropic.RateLimitError(429, undefined, 'rate limited', new Headers()), 'rate_limited'],
      [new Anthropic.APIConnectionTimeoutError(), 'timeout'],
      [new Anthropic.APIUserAbortError(), 'timeout'],
      [new Anthropic.AuthenticationError(401, undefined, 'invalid key', new Headers()), 'unavailable'],
      [new Anthropic.BadRequestError(400, undefined, 'credit balance too low', new Headers()), 'unavailable'],
      [new Anthropic.InternalServerError(529, undefined, 'overloaded', new Headers()), 'unavailable'],
      [new Error('socket hang up'), 'unavailable'],
    ];
    for (const [error, kind] of cases) {
      const { client } = fakeClient(error);
      const result = createAnthropicMentorProvider(config, client).generateReply(request());
      await expect(result).rejects.toBeInstanceOf(MentorProviderError);
      await expect(result).rejects.toMatchObject({ kind });
    }
  });

  it('reaches the app as a safe 502 without leaking vendor details', async () => {
    const { client } = fakeClient(new Anthropic.BadRequestError(400, undefined, 'Your credit balance is too low', new Headers()));
    const engine = createMentorReplyEngine(createAnthropicMentorProvider(config, client), {
      MENTOR_PROVIDER_TIMEOUT_MS: 1000,
      MENTOR_MAX_OUTPUT_TOKENS: 4096,
      MENTOR_HISTORY_MESSAGES: 20,
    });
    const result = engine.generateReply({ history: [], userMessage: 'Hallo' });
    await expect(result).rejects.toMatchObject({ statusCode: 502, code: 'MENTOR_PROVIDER_UNAVAILABLE' });
    await result.catch((error: Error) => expect(error.message).not.toContain('credit'));
  });

  it('requires an API key unless a client is injected', () => {
    expect(() => createAnthropicMentorProvider({ ...config, ANTHROPIC_API_KEY: '' })).toThrow(/ANTHROPIC_API_KEY/);
    expect(createMentorProvider({ MENTOR_PROVIDER: 'anthropic', ...config }).name).toBe('anthropic');
  });
});

describe('anthropic mentor provider tool loop', () => {
  it('passes tools, returns assistant content unchanged and sends tool results', async () => {
    const first = {
      model: 'claude-sonnet-5-5',
      stop_reason: 'tool_use',
      content: [
        { type: 'thinking', thinking: '', signature: 'sig' },
        { type: 'text', text: 'Ich bereite das vor.' },
        { type: 'tool_use', id: 'tool-1', name: 'habit__create', input: { name: 'Lesen' } },
      ],
      usage: { input_tokens: 100, output_tokens: 20 },
    };
    const second = {
      model: 'claude-sonnet-5-5',
      stop_reason: 'end_turn',
      content: [{ type: 'text', text: 'Bestätige die Karte.' }],
      usage: { input_tokens: 150, output_tokens: 10 },
    };
    const create = vi.fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second);
    const client = { beta: { messages: { create } } } as unknown as AnthropicMessagesClient;
    const onToolCall = vi.fn(async () => ({ content: 'Proposal created.' }));

    const reply = await createAnthropicMentorProvider(config, client).generateReply({
      ...request(),
      tools: [{ name: 'habit__create', description: 'Create habit', inputSchema: { type: 'object' } }],
      onToolCall,
      maxToolRounds: 3,
    });

    expect(onToolCall).toHaveBeenCalledWith({ name: 'habit__create', input: { name: 'Lesen' } });
    const firstParams = create.mock.calls[0][0] as Record<string, any>;
    expect(firstParams.tools).toEqual([{ name: 'habit__create', description: 'Create habit', input_schema: { type: 'object' } }]);
    const secondParams = create.mock.calls[1][0] as Record<string, any>;
    expect(secondParams.messages.at(-2)).toEqual({ role: 'assistant', content: first.content });
    expect(secondParams.messages.at(-1)).toEqual({
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 'tool-1', content: 'Proposal created.' }],
    });
    expect(reply).toMatchObject({
      content: 'Ich bereite das vor.\n\nBestätige die Karte.',
      inputTokens: 250,
      outputTokens: 30,
    });
  });

  it('stops after the maximum number of tool rounds', async () => {
    const toolTurn = {
      model: 'claude-sonnet-5-5',
      stop_reason: 'tool_use',
      content: [{ type: 'text', text: 'Moment.' }, { type: 'tool_use', id: 't', name: 'x__y', input: {} }],
      usage: { input_tokens: 1, output_tokens: 1 },
    };
    const create = vi.fn().mockResolvedValue(toolTurn);
    const client = { beta: { messages: { create } } } as unknown as AnthropicMessagesClient;
    await createAnthropicMentorProvider(config, client).generateReply({
      ...request(),
      tools: [{ name: 'x__y', description: 'x', inputSchema: { type: 'object' } }],
      onToolCall: async () => ({ content: 'ok' }),
      maxToolRounds: 2,
    });
    expect(create).toHaveBeenCalledTimes(3);
  });

  it('sends no tools when none are given', async () => {
    const create = vi.fn().mockResolvedValue({
      model: 'claude-sonnet-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Hi' }], usage: { input_tokens: 1, output_tokens: 1 },
    });
    const client = { beta: { messages: { create } } } as unknown as AnthropicMessagesClient;
    await createAnthropicMentorProvider(config, client).generateReply(request());
    expect(create.mock.calls[0][0]).not.toHaveProperty('tools');
  });

  describe('streaming (P4)', () => {
    function streamingClient(rounds: Array<{ deltas: string[]; message: Record<string, unknown> }>) {
      const create = vi.fn();
      let index = 0;
      const stream = vi.fn((_params: unknown, _options: unknown) => {
        const round = rounds[index++];
        const listeners: Array<(delta: string) => void> = [];
        return {
          on(_event: 'text', listener: (delta: string) => void) { listeners.push(listener); return this; },
          async finalMessage() {
            for (const delta of round.deltas) listeners.forEach((listener) => listener(delta));
            return {
              model: 'claude-sonnet-5-5', stop_reason: 'end_turn',
              usage: { input_tokens: 10, output_tokens: 5 }, ...round.message,
            };
          },
        };
      });
      return { client: { beta: { messages: { create, stream } } } as unknown as AnthropicMessagesClient, create, stream };
    }

    it('streams text deltas and keeps the final message authoritative', async () => {
      const { client, create, stream } = streamingClient([
        { deltas: ['Hal', 'lo!'], message: { content: [{ type: 'text', text: 'Hallo!' }] } },
      ]);
      const deltas: string[] = [];
      const signal = new AbortController().signal;
      const reply = await createAnthropicMentorProvider(config, client).generateReply({
        ...request(signal), onTextDelta: (text) => deltas.push(text),
      });
      expect(deltas).toEqual(['Hal', 'lo!']);
      expect(reply.content).toBe('Hallo!');
      expect(create).not.toHaveBeenCalled();
      expect((stream.mock.calls[0] as unknown as [unknown, { signal: AbortSignal }])[1].signal).toBe(signal);
    });

    it('separates text of tool rounds like the final reply', async () => {
      const { client } = streamingClient([
        {
          deltas: ['Ich schaue nach.'],
          message: {
            stop_reason: 'tool_use',
            content: [{ type: 'text', text: 'Ich schaue nach.' }, { type: 'tool_use', id: 't1', name: 'habit__list', input: {} }],
          },
        },
        { deltas: ['Du hast 3 Gewohnheiten.'], message: { content: [{ type: 'text', text: 'Du hast 3 Gewohnheiten.' }] } },
      ]);
      const deltas: string[] = [];
      const reply = await createAnthropicMentorProvider(config, client).generateReply({
        ...request(),
        tools: [{ name: 'habit__list', description: 'list', inputSchema: { type: 'object' } }],
        onToolCall: async () => ({ content: '[]' }),
        maxToolRounds: 3,
        onTextDelta: (text) => deltas.push(text),
      });
      expect(deltas.join('')).toBe('Ich schaue nach.\n\nDu hast 3 Gewohnheiten.');
      expect(reply.content).toBe(deltas.join(''));
    });

    it('falls back to a normal request without a delta callback', async () => {
      const { client, create, stream } = streamingClient([]);
      create.mockResolvedValue({ model: 'm', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Ok' }], usage: { input_tokens: 1, output_tokens: 1 } });
      expect((await createAnthropicMentorProvider(config, client).generateReply(request())).content).toBe('Ok');
      expect(stream).not.toHaveBeenCalled();
    });
  });
});

