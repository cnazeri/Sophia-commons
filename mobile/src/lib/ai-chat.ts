// Sends the conversation to the ai-chat edge function with the person's session.
// The server keeps only a count of questions, never the questions.
import { getLang } from '@/lib/i18n';
import { SUPABASE_URL, supabase } from '@/lib/supabase';

import { type ChatMsg, type ChatResult, NOT_SENT, parseChatResponse } from './ai-chat-parse';

export type { ChatMsg, ChatResult };

export async function askChat(messages: readonly ChatMsg[]): Promise<ChatResult> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { kind: 'signin' };
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/ai-chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ messages, lang: getLang() }),
    });
    return parseChatResponse(res.status, await res.json().catch(() => null));
  } catch {
    return { kind: 'error', message: NOT_SENT };
  }
}
