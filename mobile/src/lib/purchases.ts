// AI chat plan through RevenueCat (App Store and Google Play). One entitlement, "chat", sold as two
// packages in the current offering: monthly ($5.99) and annual ($49.99), no free trial (the 10 free
// questions are the trial). Off until the public SDK keys are set as EAS environment variables:
// EXPO_PUBLIC_RC_IOS_KEY (appl_...) and EXPO_PUBLIC_RC_ANDROID_KEY (goog_...). Public keys only.
// The server decides how many questions are left (ai-chat); this only shows and sells the plan.
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import Purchases, { type CustomerInfo, type PurchasesPackage } from 'react-native-purchases';

import { track } from '@/lib/analytics';
import type { ChatPlanId } from '@/lib/chat-plans';
import { supabase } from '@/lib/supabase';
import { ensureStoreUser } from './purchase-identity';

export const CHAT_ENTITLEMENT = 'chat';

const KEY = Platform.select({ ios: process.env.EXPO_PUBLIC_RC_IOS_KEY, android: process.env.EXPO_PUBLIC_RC_ANDROID_KEY });
export const PURCHASES_ENABLED = Boolean(KEY);

// Test switch (owner, 2026-12-12): EXPO_PUBLIC_TEST_PAID=1 shows the paid view in a development build only,
// to try the Home bar before the store products exist. __DEV__ is false in every store build, so it can never turn on there.
const TEST_PAID = __DEV__ && process.env.EXPO_PUBLIC_TEST_PAID === '1';

export type ChatPlanState = { active: boolean; loading: boolean; manageUrl: string | null; willRenew: boolean };
let state: ChatPlanState = { active: TEST_PAID, loading: PURCHASES_ENABLED, manageUrl: null, willRenew: false };
const listeners = new Set<() => void>();
let started = false;

function apply(info: CustomerInfo): void {
  const e = info.entitlements.active[CHAT_ENTITLEMENT];
  state = { active: TEST_PAID || Boolean(e), loading: false, manageUrl: info.managementURL, willRenew: e?.willRenew ?? false };
  listeners.forEach((l) => l());
}

export function useChatPlan(): ChatPlanState {
  return useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, () => state);
}

export const manageUrl = (): string | null => state.manageUrl;

// Once, at app start. Ties the purchase to the signed-in account, so the plan follows the person
// to a new phone and the server (via the webhook) knows the account has paid.
export function startPurchases(): void {
  if (started || !KEY) return;
  started = true;
  Purchases.configure({ apiKey: KEY });
  Purchases.addCustomerInfoUpdateListener(apply);
  Purchases.getCustomerInfo().then(apply).catch(() => undefined);
  supabase.auth.getSession().then(({ data }) => {
    if (data.session) void Purchases.logIn(data.session.user.id).then((r) => apply(r.customerInfo)).catch(() => undefined);
  }).catch(() => undefined);
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_IN' && session) void Purchases.logIn(session.user.id).then((r) => apply(r.customerInfo)).catch(() => undefined);
    if (event === 'SIGNED_OUT') void Purchases.logOut().then(apply).catch(() => undefined);
  });
}

export type StorePackages = Partial<Record<ChatPlanId, PurchasesPackage>>;

export async function loadPackages(): Promise<StorePackages> {
  if (!KEY) return {};
  const cur = (await Purchases.getOfferings()).current;
  return { monthly: cur?.monthly ?? undefined, yearly: cur?.annual ?? undefined };
}

// Errors are codes; the plan screen shows them in the person's language.
export type BuyResult = 'bought' | 'cancelled' | 'unavailable' | 'signin' | 'not_confirmed' | 'failed';
export type RestoreResult = 'restored' | 'none' | 'unavailable' | 'signin' | 'failed';

async function storeUserReady(): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  return ensureStoreUser(data.session?.user.id ?? null, () => Purchases.getAppUserID(), (uid) => Purchases.logIn(uid));
}

export async function buy(pkg: PurchasesPackage | undefined): Promise<BuyResult> {
  if (!KEY || !pkg) return 'unavailable';
  if (!(await storeUserReady())) return 'signin';
  try {
    const { customerInfo } = await Purchases.purchasePackage(pkg);
    apply(customerInfo);
    const ok = Boolean(customerInfo.entitlements.active[CHAT_ENTITLEMENT]);
    if (ok) track('chat_subscribed', { product: pkg.product.identifier });
    return ok ? 'bought' : 'not_confirmed';
  } catch (e: unknown) {
    if (typeof e === 'object' && e && 'userCancelled' in e && (e as { userCancelled?: boolean }).userCancelled) return 'cancelled';
    return 'failed';
  }
}

export async function restore(): Promise<RestoreResult> {
  if (!KEY) return 'unavailable';
  if (!(await storeUserReady())) return 'signin';
  try {
    const info = await Purchases.restorePurchases();
    apply(info);
    return info.entitlements.active[CHAT_ENTITLEMENT] ? 'restored' : 'none';
  } catch {
    return 'failed';
  }
}
