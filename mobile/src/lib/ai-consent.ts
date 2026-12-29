// Ask: the person's yes to sending questions to Anthropic (Apple guideline 5.1.2(i), owner 2026-12-23).
// Kept on the phone per account. Asked once, before the first question; Settings > Privacy explains it again.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';

import { useAuth } from '@/lib/auth';

const KEY = (uid: string) => `ask.ai_consent.v1.${uid}`;
const agreed = new Map<string, boolean>();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

async function load(uid: string): Promise<void> {
  if (agreed.has(uid)) return;
  const raw = await AsyncStorage.getItem(KEY(uid)).catch(() => null);
  agreed.set(uid, raw === 'yes');
  emit();
}

export function agreeToAi(uid: string): void {
  agreed.set(uid, true);
  emit();
  AsyncStorage.setItem(KEY(uid), 'yes').catch(() => undefined);
}

/** true or false for the signed-in account, or null while signed out or not loaded yet. */
export function useAiConsent(): boolean | null {
  const uid = useAuth().session?.user.id ?? null;
  useEffect(() => { if (uid) void load(uid); }, [uid]);
  const get = () => (uid && agreed.has(uid) ? agreed.get(uid)! : null);
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, get, get);
}
