-- AI chat limits (design 2026-12-09): 10 free questions in total, then 100 a month for paid accounts.
-- Runs in one transaction and rolls back, so nothing is left behind.
-- Run: supabase db query --linked -f tests/ai_chat_limits.sql   (only with the owner's OK)
begin;

do $$
declare
  uid uuid := gen_random_uuid();
  got integer;
  i integer;
  used integer;
begin
  insert into auth.users (id, email, aud, role) values (uid, uid::text || '@test.invalid', 'authenticated', 'authenticated');

  -- Free: 10 in total, counting down 9..0, then refused.
  for i in 1..10 loop
    got := public.sc_chat_take(uid, true);
    if got <> 10 - i then raise exception 'free take %: expected %, got %', i, 10 - i, got; end if;
  end loop;
  got := public.sc_chat_take(uid, true);
  if got <> -1 then raise exception 'free take 11: expected -1, got %', got; end if;

  if public.sc_chat_is_member(uid) then raise exception 'not a member yet'; end if;

  -- Paid: 100 a month (owner, 2026-12-13). This month already has 10 free questions counted, so 89 are left after one more.
  insert into public.sc_chat_members (user_id, expires_at) values (uid, now() + interval '1 day');
  if not public.sc_chat_is_member(uid) then raise exception 'member expected'; end if;
  got := public.sc_chat_take(uid, true);
  if got <> 89 then raise exception 'paid take: expected 89, got %', got; end if;

  -- Lapsed plan: back to the free allowance, which is used up.
  update public.sc_chat_members set expires_at = now() - interval '1 minute' where user_id = uid;
  got := public.sc_chat_take(uid, true);
  if got <> -1 then raise exception 'lapsed take: expected -1, got %', got; end if;

  -- Refund gives one question back.
  select coalesce(sum(asked), 0) into used from public.sc_chat_usage where user_id = uid;
  perform public.sc_chat_refund(uid);
  if (select coalesce(sum(asked), 0) from public.sc_chat_usage where user_id = uid) <> used - 1 then
    raise exception 'refund did not give one question back';
  end if;

  -- Not callable by app users.
  if has_function_privilege('authenticated', 'public.sc_chat_take(uuid, boolean)', 'execute') then
    raise exception 'authenticated must not run sc_chat_take';
  end if;

  -- Webhook writes: an older event (a late retry) never overwrites a newer one, and an id that is not
  -- an account is skipped without losing the real account's update.
  perform public.sc_chat_member_set(array[uid, '00000000-0000-0000-0000-00000000dead'::uuid], now() + interval '60 days', 'RENEWAL', 2000);
  if (select event_ms from public.sc_chat_members where user_id = uid) <> 2000 then raise exception 'newer event not saved'; end if;
  perform public.sc_chat_member_set(array[uid], now() + interval '30 days', 'INITIAL_PURCHASE', 1000);
  if (select last_event from public.sc_chat_members where user_id = uid) <> 'RENEWAL' then raise exception 'older event overwrote a newer one'; end if;
  if has_function_privilege('authenticated', 'public.sc_chat_member_set(uuid[], timestamptz, text, bigint)', 'execute') then
    raise exception 'authenticated must not run sc_chat_member_set';
  end if;

  raise notice 'ai_chat_limits: all checks passed';
end;
$$;

rollback;
