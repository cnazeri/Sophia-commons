// AI chat prices (owner, 2026-12-28; was $7.99 / $69.99 from 2026-12-13, and $5.99 / $49.99 before): 10 free
// questions in total, then $6.99 a month or $59.99 a year (Save 28%), up to 100 questions a month.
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
  { id: 'yearly', price: 59.99, period: 'year' },
  { id: 'monthly', price: 6.99, period: 'month' },
];

export const usd = (n: number): string => `$${n.toFixed(2)}`;
export const perMonth = (yearly: number): string => usd(Math.floor((yearly / 12) * 100) / 100);
export const savingsPercent = (monthly: number, yearly: number): number => Math.floor((1 - yearly / (monthly * 12)) * 100);

// The price lines on the plan screen. Store prices (local currency) once both packages have loaded;
// until then, all US prices, so one screen never mixes currencies. The saving comes from the same prices.
export type StorePrice = { price: number; priceString: string; pricePerMonthString?: string | null };
export type PlanLines = { yearly: string; monthly: string; perMonth: string | null; save: number };

export function planLines(store: { monthly?: StorePrice; yearly?: StorePrice }): PlanLines {
  const { monthly, yearly } = store;
  if (monthly && yearly) {
    return { yearly: yearly.priceString, monthly: monthly.priceString, perMonth: yearly.pricePerMonthString ?? null, save: savingsPercent(monthly.price, yearly.price) };
  }
  const m = CHAT_PLANS.find((p) => p.id === 'monthly')!.price;
  const y = CHAT_PLANS.find((p) => p.id === 'yearly')!.price;
  return { yearly: usd(y), monthly: usd(m), perMonth: perMonth(y), save: savingsPercent(m, y) };
}
