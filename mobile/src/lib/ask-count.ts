// How many free Ask questions the signed-in account has left, as the server last said (ai-chat replies
// with "left" after each answer). Kept on the phone per account so the Ask screen and Settings can show
// "7 of 10 free questions left" before the next question. The server's count is the real one.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';

import { useAuth } from '@/lib/auth';
import { FREE_QUESTIONS } from '@/lib/chat-plans';

const KEY = (uid: string) => `ask.left.v1.${uid}`;
const counts = new Map<string, number>();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

async function load(uid: string): Promise<void> {
  if (counts.has(uid)) return;
  const raw = await AsyncStorage.getItem(KEY(uid)).catch(() => null);
  const n = raw === null ? NaN : Number(raw);
  counts.set(uid, Number.isFinite(n) ? n : FREE_QUESTIONS);
  emit();
}

export function setQuestionsLeft(uid: string, left: number): void {
  counts.set(uid, left);
  emit();
  AsyncStorage.setItem(KEY(uid), String(left)).catch(() => undefined);
}

/** Free questions left for the signed-in account, or null when signed out or not loaded yet. */
export function useQuestionsLeft(): number | null {
  const uid = useAuth().session?.user.id ?? null;
  useEffect(() => { if (uid) void load(uid); }, [uid]);
  const get = () => (uid && counts.has(uid) ? counts.get(uid)! : null);
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, get, get);
}
