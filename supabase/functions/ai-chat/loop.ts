// The question-and-tools loop for ai-chat, kept free of Deno and network code so node --test can run it.
// Rules (final review, 2026-12-09):
// - The conversation is append-only and the tools never change between rounds: on Claude Sonnet 5.5,
//   thinking blocks are checked against everything before them, tools included.
// - On the last round the tools stay; a note in the conversation asks for an answer now.
// - A total deadline keeps the function well inside the platform's time limit, so the caller can still
//   refund the question.
// - An empty answer (stopped at max_tokens) or an error is a failure; a refusal is reported apart.

export type Block = { type: string; id?: string; name?: string; input?: Record<string, unknown>; text?: string };
export type Reply = { content: Block[]; stop_reason: string };
export type Outcome =
  | { kind: 'answer'; text: string }
  | { kind: 'refusal' }
  | { kind: 'fail'; reason: 'error' | 'deadline' | 'empty' };

export interface Deps {
  claude: (messages: unknown[]) => Promise<Reply>;
  tool: (name: string, input: Record<string, unknown>) => Promise<string>;
  now: () => number;
}

export const MAX_ROUNDS = 6; // tool rounds per question
export const DEADLINE_MS = 80_000; // no new round after this: 80 s + one 40 s Claude call + 15 s tools stays under 150 s
export const FINAL_NOTE = 'That is the last search for this question. Answer now with what you found, without calling more tools.';
export const TOO_MANY = 'That question needed more searching than I can do at once. Try asking about one part of it.';

const textOf = (r: Reply) => r.content.filter((b) => b.type === 'text').map((b) => b.text ?? '').join('\n').trim();

export async function runChat(
  history: readonly unknown[],
  deps: Deps,
  { maxRounds = MAX_ROUNDS, deadlineMs = DEADLINE_MS } = {},
): Promise<Outcome> {
  const start = deps.now();
  const messages: unknown[] = [...history];
  try {
    for (let round = 0; round <= maxRounds; round++) {
      if (deps.now() - start > deadlineMs) return { kind: 'fail', reason: 'deadline' };
      const r = await deps.claude(messages);
      if (r.stop_reason === 'refusal') return { kind: 'refusal' };
      const uses = r.content.filter((b) => b.type === 'tool_use');
      if (r.stop_reason !== 'tool_use' || uses.length === 0) {
        const text = textOf(r);
        return text ? { kind: 'answer', text } : { kind: 'fail', reason: 'empty' };
      }
      if (round === maxRounds) return { kind: 'answer', text: textOf(r) || TOO_MANY };
      messages.push({ role: 'assistant', content: r.content });
      const results: unknown[] = await Promise.all(uses.map(async (u) => ({
        type: 'tool_result',
        tool_use_id: u.id,
        content: await deps.tool(u.name ?? '', u.input ?? {}),
      })));
      if (round + 1 === maxRounds) results.push({ type: 'text', text: FINAL_NOTE });
      messages.push({ role: 'user', content: results });
    }
    return { kind: 'answer', text: TOO_MANY };
  } catch {
    return { kind: 'fail', reason: 'error' };
  }
}
