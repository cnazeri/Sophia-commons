// "Find anthroposophy near you?" is asked once per phone, the first time the app opens (owner, 2026-12-29;
// it was asked after sign-in before). Pure rules, no React Native, so they run under node --test.

export const ASKED = '1';

/** raw: what is stored on the phone. Anything stored, including the old after-sign-in list, means already asked. */
export function shouldAskNear(raw: string | null): boolean {
  return !raw;
}
