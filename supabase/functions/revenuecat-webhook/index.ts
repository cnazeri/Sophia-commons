// RevenueCat -> Supabase: keeps public.sc_chat_members up to date, so the ai-chat function knows
// who has the AI chat plan (entitlement "chat"). RevenueCat sends every subscription event here
// with the Authorization header set in its dashboard; it must match RC_WEBHOOK_AUTH.
//
// Deploy: supabase functions deploy revenuecat-webhook --no-verify-jwt
// Secret: supabase secrets set RC_WEBHOOK_AUTH=<a long random string, also pasted in RevenueCat>
import { createClient } from 'npm:@supabase/supabase-js@2';

import { memberUpdate } from './event.ts';

const reply = (status: number, msg: string) =>
  new Response(JSON.stringify({ ok: status < 300, msg }), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply(405, 'POST only');
  const secret = Deno.env.get('RC_WEBHOOK_AUTH');
  if (!secret || req.headers.get('authorization') !== secret) return reply(401, 'unauthorized');

  let event: unknown;
  try {
    event = (await req.json())?.event;
  } catch {
    return reply(400, 'bad json');
  }
  if ((event as { type?: unknown })?.type === 'TEST') return reply(200, 'test received');

  const update = memberUpdate(event);
  if (!update) return reply(200, 'nothing to change');

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  });
  const updatedAt = new Date().toISOString();
  const rows = update.userIds.map((user_id) => ({ user_id, expires_at: update.expiresAt, last_event: update.lastEvent, updated_at: updatedAt }));
  const { error } = await db.from('sc_chat_members').upsert(rows, { onConflict: 'user_id' });
  // 23503: the id is not an account in this project (for example a sandbox tester). Nothing to retry.
  if (error && error.code !== '23503') return reply(500, 'could not save');
  return reply(200, 'saved');
});
