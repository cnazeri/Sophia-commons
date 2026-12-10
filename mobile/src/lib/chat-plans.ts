// AI chat prices (owner, 2026-12-09): 10 free questions in total, then $5.99 a month or $49.99 a year.
// No free trial: the free questions are the trial. Store prices are set in App Store Connect and
// Google Play; these US prices show until the store's own (local) price loads.

export const FREE_QUESTIONS = 10;

export type ChatPlanId = 'yearly' | 'monthly';
export interface ChatPlan {
  id: ChatPlanId;
  price: number; // US dollars
  period: 'year' | 'month';
}

export const CHAT_PLANS: readonly ChatPlan[] = [
  { id: 'yearly', price: 49.99, period: 'year' },
  { id: 'monthly', price: 5.99, period: 'month' },
];

export const usd = (n: number): string => `$${n.toFixed(2)}`;
export const perMonth = (yearly: number): string => usd(Math.floor((yearly / 12) * 100) / 100);
export const savingsPercent = (monthly: number, yearly: number): number => Math.floor((1 - yearly / (monthly * 12)) * 100);
