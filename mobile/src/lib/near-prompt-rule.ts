// Who has already been asked "Find anthroposophy near you?" after signing in (owner, 2026-12-29: ask once per member).
// Pure rules, no React Native, so they run under node --test. The list of member ids is kept on the phone.

export function parseAsked(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function shouldAskNear(asked: readonly string[], uid: string | null | undefined): boolean {
  return !!uid && !asked.includes(uid);
}

export function markAsked(asked: readonly string[], uid: string): string[] {
  return asked.includes(uid) ? [...asked] : [...asked, uid];
}
