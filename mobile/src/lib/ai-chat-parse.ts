// Turns the ai-chat function's reply into one result for the Ask screen. Pure, so node --test can run it.

export interface ChatMsg { role: 'user' | 'assistant'; content: string }

export type ChatResult =
  | { kind: 'answer'; answer: string; left: number }
  | { kind: 'limit'; member: boolean }
  | { kind: 'signin' }
  | { kind: 'error'; message: string };

export const NOT_SENT = 'No connection. Your question was not sent.';
const NOT_COUNTED = 'Ask could not answer just now. Your question was not counted. Try again in a moment.';

export function parseChatResponse(status: number, body: unknown): ChatResult {
  const b = (body && typeof body === 'object' ? body : {}) as { answer?: unknown; left?: unknown; member?: unknown };
  if (status === 401) return { kind: 'signin' };
  if (status === 429) return { kind: 'limit', member: b.member === true };
  if (status === 200 && typeof b.answer === 'string') {
    return { kind: 'answer', answer: b.answer, left: typeof b.left === 'number' ? b.left : 0 };
  }
  return { kind: 'error', message: NOT_COUNTED };
}
