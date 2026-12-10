// Turns the ai-chat function's reply into one result for the Ask screen. Pure, so node --test can run it.

export interface ChatMsg { role: 'user' | 'assistant'; content: string }

export type ChatResult =
  | { kind: 'answer'; answer: string; left: number }
  | { kind: 'limit'; member: boolean }
  | { kind: 'signin' }
  | { kind: 'error'; code: ChatErrorCode };

// unavailable: the server answered but could not (the question was given back).
// offline: the request did not reach the server. timeout: no reply in time.
export type ChatErrorCode = 'unavailable' | 'offline' | 'timeout';


export function parseChatResponse(status: number, body: unknown): ChatResult {
  const b = (body && typeof body === 'object' ? body : {}) as { answer?: unknown; left?: unknown; member?: unknown };
  if (status === 401) return { kind: 'signin' };
  if (status === 429) return { kind: 'limit', member: b.member === true };
  if (status === 200 && typeof b.answer === 'string') {
    return { kind: 'answer', answer: b.answer, left: typeof b.left === 'number' ? b.left : 0 };
  }
  return { kind: 'error', code: 'unavailable' };
}
