import type { MentorProvider, MentorProviderRequest, MentorProviderResponse } from './mentorProvider.js';
import { MentorProviderError } from './mentorProvider.js';

export const MOCK_MENTOR_MODEL = 'grow-mock-mentor-v1';

/** Streams the text word by word, so the app's streaming UI can be tried locally. */
function emit(request: MentorProviderRequest, content: string) {
  if (!request.onTextDelta) return;
  for (const part of content.match(/\S+\s*/g) ?? []) request.onTextDelta(part);
}

/**
 * Deterministic placeholder until a real LLM vendor is chosen (ticket M4).
 * It never calls the network and is safe for development and tests.
 */
export function createMockMentorProvider(): MentorProvider {
  return {
    name: 'mock',

    async generateReply(request: MentorProviderRequest): Promise<MentorProviderResponse> {
      if (request.signal.aborted) {
        throw new MentorProviderError('timeout', 'Mentor provider request was aborted.');
      }

      const lastUserMessage = [...request.messages].reverse().find((message) => message.role === 'user');
      if (!lastUserMessage) {
        throw new MentorProviderError('invalid_response', 'Mentor provider needs a user message.');
      }

      // Dev helper: "/aktion <tool_name> <json>" triggers one tool call, so the
      // action flow can be tried locally without a real model.
      const command = /^\/aktion\s+([a-zA-Z0-9_-]+)\s*([\s\S]*)$/.exec(lastUserMessage.content.trim());
      if (command && request.onToolCall && (request.maxToolRounds ?? 0) > 0) {
        let input: unknown = {};
        try {
          input = command[2] ? JSON.parse(command[2]) : {};
        } catch {
          input = {};
        }
        const result = await request.onToolCall({ name: command[1], input });
        const reply = result.isError
          ? `Testmodus: Die Aktion konnte nicht vorbereitet werden (${result.content}).`
          : 'Testmodus: Ich habe dir die Aktion zur Bestätigung vorbereitet.';
        emit(request, reply);
        return {
          content: reply,
          model: MOCK_MENTOR_MODEL,
          inputTokens: null,
          outputTokens: null,
          truncated: false,
        };
      }

      const preview = lastUserMessage.content.trim().slice(0, 120);
      const content = [
        'Ich bin dein Grow Mentor (Testmodus).',
        `Du hast geschrieben: „${preview}“`,
        'Was ist der nächste kleine Schritt, den du heute dafür machen kannst?',
      ].join('\n\n');
      emit(request, content);

      return {
        content,
        model: MOCK_MENTOR_MODEL,
        inputTokens: null,
        outputTokens: null,
        truncated: false,
      };
    },
  };
}
