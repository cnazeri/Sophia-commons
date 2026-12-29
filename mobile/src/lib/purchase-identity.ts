// Before a purchase or restore, the store account must be the signed-in Supabase account, so the
// RevenueCat webhook can give the plan to the right person. If logIn has not finished (or failed),
// the purchase would land on an anonymous id the server never sees. Pure, so node --test can run it.
export async function ensureStoreUser(
  uid: string | null,
  currentId: () => Promise<string>,
  logIn: (uid: string) => Promise<unknown>,
): Promise<boolean> {
  if (!uid) return false;
  try {
    if ((await currentId()) === uid) return true;
    await logIn(uid);
    return (await currentId()) === uid;
  } catch {
    return false;
  }
}
