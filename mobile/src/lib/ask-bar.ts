// The Home bar for paid members (owner, 2026-12-12): one bar for both searching and asking. A short search
// (1 to 3 words, no question mark) goes to the directory and costs no question; a real question opens Ask,
// which slides up over Home. The conversation is kept here, outside the screen, so closing Ask and tapping
// the bar again brings it back. It lives only in memory on the phone, as before.
import { useSyncExternalStore } from 'react';

import type { ChatMsg } from './ai-chat';

export type BarRoute = 'ask' | 'search';

const ASK_MIN_WORDS = 4;

export function barRoute(text: string): BarRoute {
  const q = text.trim();
  if (!q) return 'ask'; // the arrow on an empty bar opens Ask with its starter questions
  if (q.includes('?')) return 'ask';
  return q.split(/\s+/).length >= ASK_MIN_WORDS ? 'ask' : 'search';
}

let convo: ChatMsg[] = [];
const subs = new Set<() => void>();

export function setConversation(next: ChatMsg[] | ((cur: ChatMsg[]) => ChatMsg[])): void {
  convo = typeof next === 'function' ? next(convo) : next;
  subs.forEach((f) => f());
}

export function useConversation(): ChatMsg[] {
  return useSyncExternalStore((cb) => { subs.add(cb); return () => subs.delete(cb); }, () => convo);
}
