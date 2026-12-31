-- Security fixes from the Supabase security advisor.
-- 1. Fixed search_path on the two helpers that lacked it.
alter function public._me() set search_path = public;
alter function public._level_for(integer) set search_path = public;

-- 2. are_friends can be called from the API, so it only answers about the signed-in player.
--    (Policies and functions always ask about auth.uid(), so nothing else changes.)
create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() in (a, b) and exists (select 1 from friendships where status = 'accepted'
                 and ((requester_id = a and addressee_id = b) or (requester_id = b and addressee_id = a)));
$$;
