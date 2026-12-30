-- STAR Labs launch migration. Safe to run more than once.
-- Run in Supabase: SQL Editor → New query → paste → Run.

-- 1. Lock every table. The site reads and writes only from the server with the
--    service_role key, which bypasses RLS. The public anon key gets nothing.
alter table public.profiles      enable row level security;
alter table public.usage         enable row level security;
alter table public.conversations enable row level security;
alter table public.messages      enable row level security;
revoke all on public.profiles, public.usage, public.conversations, public.messages from anon, authenticated;

-- 2. Paid passes.
alter table public.profiles add column if not exists pro_until timestamptz;

create table if not exists public.payments (
  id            uuid primary key default gen_random_uuid(),
  clerk_user_id text not null,
  plan          text not null,
  days          integer not null check (days > 0),
  amount        numeric(10,2) not null,
  currency      text not null,
  status        text not null default 'PENDING',
  tap_charge_id text unique,
  created_at    timestamptz not null default now(),
  paid_at       timestamptz
);
create index if not exists idx_payments_user on public.payments (clerk_user_id, created_at desc);
alter table public.payments enable row level security;
revoke all on public.payments from anon, authenticated;
grant select, insert, update, delete on public.payments to service_role;

-- 3. Count one question against the daily limit. Atomic, so parallel requests
--    cannot slip past it. Returns the new count, or -1 when the limit is reached.
create or replace function public.consume_prompt(p_user text, p_feature text, p_day date, p_limit integer)
returns integer language plpgsql set search_path = '' as $$
declare n integer;
begin
  insert into public.usage (clerk_user_id, feature, usage_date, prompt_count)
  values (p_user, p_feature, p_day, 1)
  on conflict (clerk_user_id, feature, usage_date)
  do update set prompt_count = public.usage.prompt_count + 1
    where public.usage.prompt_count < p_limit
  returning prompt_count into n;
  return coalesce(n, -1);
end $$;

-- 4. Give a question back when the answer failed.
create or replace function public.refund_prompt(p_user text, p_feature text, p_day date)
returns void language sql set search_path = '' as $$
  update public.usage set prompt_count = greatest(0, prompt_count - 1)
  where clerk_user_id = p_user and feature = p_feature and usage_date = p_day;
$$;

-- 5. Turn a captured payment into access, exactly once. The webhook and the
--    return page may both call this for the same payment.
create or replace function public.fulfil_payment(p_payment uuid, p_charge text)
returns timestamptz language plpgsql set search_path = '' as $$
declare pay public.payments; until_ts timestamptz;
begin
  update public.payments set status = 'CAPTURED', paid_at = now(), tap_charge_id = p_charge
  where id = p_payment and status <> 'CAPTURED'
  returning * into pay;
  if pay.id is null then
    select pr.pro_until into until_ts from public.profiles pr
      join public.payments p on p.clerk_user_id = pr.clerk_user_id where p.id = p_payment;
    return until_ts;
  end if;
  insert into public.profiles (clerk_user_id, pro_until)
  values (pay.clerk_user_id, now() + make_interval(days => pay.days))
  on conflict (clerk_user_id) do update
    set pro_until = greatest(coalesce(public.profiles.pro_until, now()), now()) + make_interval(days => pay.days)
  returning pro_until into until_ts;
  return until_ts;
end $$;

revoke execute on function public.consume_prompt(text, text, date, integer) from public, anon, authenticated;
revoke execute on function public.refund_prompt(text, text, date) from public, anon, authenticated;
revoke execute on function public.fulfil_payment(uuid, text) from public, anon, authenticated;
grant execute on function public.consume_prompt(text, text, date, integer) to service_role;
grant execute on function public.refund_prompt(text, text, date) to service_role;
grant execute on function public.fulfil_payment(uuid, text) to service_role;
