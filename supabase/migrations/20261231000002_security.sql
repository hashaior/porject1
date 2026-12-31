-- Sharko Matches: who can read and change what (Row Level Security).
-- Rule of thumb: players read through these policies and change things only through the functions in
-- 20261231000003_functions.sql. Direct writes are allowed only where nothing of value is at stake
-- (profile look, settings, chat, friend requests, marking notifications read).

-- Helpers. security definer so a policy on lobby_players can ask about lobby_players without looping.
create or replace function public.is_lobby_member(p_lobby uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from lobby_players
                 where lobby_id = p_lobby and user_id = auth.uid() and status in ('invited', 'joined'));
$$;

create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from friendships where status = 'accepted'
                 and ((requester_id = a and addressee_id = b) or (requester_id = b and addressee_id = a)));
$$;

-- Turn RLS on everywhere.
do $$
declare t text;
begin
  foreach t in array array['leagues','teams','league_teams','matches','match_events','items','boosters',
    'achievements','coin_packs','wheel_slices','pick_questions','profiles','profile_private','user_items',
    'user_boosters','user_stats','user_achievements','coin_transactions','wheel_spins','friendships',
    'notifications','lobbies','lobby_players','lobby_picks','live_questions','live_answers','lobby_messages']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- reference data: read-only for everyone
do $$
declare t text;
begin
  foreach t in array array['leagues','teams','league_teams','matches','match_events','items','boosters',
                           'achievements','coin_packs','wheel_slices','pick_questions']
  loop
    execute format('grant select on public.%I to anon, authenticated', t);
    execute format('create policy "everyone reads" on public.%I for select using (true)', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- profiles
grant select on public.profiles to authenticated;
-- Only the look and settings can be changed directly. Coins, XP, level and username cannot.
grant update (animal, country, favorite_team, hat, eyes, extra, settings, last_seen_at) on public.profiles to authenticated;

create policy "signed-in players read profiles" on public.profiles for select to authenticated using (true);
create policy "players edit their own profile" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- You can only wear what you own.
create or replace function public.check_equipped()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.hat is not null and new.hat is distinct from old.hat and not exists
       (select 1 from user_items ui join items i on i.id = ui.item_id
        where ui.user_id = new.id and ui.item_id = new.hat and i.slot = 'hat') then
    raise exception 'You do not own this hat';
  end if;
  if new.eyes is not null and new.eyes is distinct from old.eyes and not exists
       (select 1 from user_items ui join items i on i.id = ui.item_id
        where ui.user_id = new.id and ui.item_id = new.eyes and i.slot = 'eyes') then
    raise exception 'You do not own these eyes';
  end if;
  if new.extra is not null and new.extra is distinct from old.extra and not exists
       (select 1 from user_items ui join items i on i.id = ui.item_id
        where ui.user_id = new.id and ui.item_id = new.extra and i.slot = 'extra') then
    raise exception 'You do not own this extra';
  end if;
  return new;
end $$;
create trigger profiles_check_equipped before update of hat, eyes, extra on public.profiles
  for each row execute function public.check_equipped();

grant select, update (phone, birthday) on public.profile_private to authenticated;
create policy "own private details" on public.profile_private for select to authenticated using (id = auth.uid());
create policy "edit own private details" on public.profile_private for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- ---------------------------------------------------------------- things a player owns: read your own only
grant select on public.user_items, public.user_boosters, public.user_achievements,
  public.coin_transactions, public.wheel_spins to authenticated;
create policy "own items"        on public.user_items        for select to authenticated using (user_id = auth.uid());
create policy "own boosters"     on public.user_boosters     for select to authenticated using (user_id = auth.uid());
create policy "own achievements" on public.user_achievements for select to authenticated using (user_id = auth.uid());
create policy "own coins"        on public.coin_transactions for select to authenticated using (user_id = auth.uid());
create policy "own spins"        on public.wheel_spins       for select to authenticated using (user_id = auth.uid());

-- Stats show on your profile and on your friends' profiles.
grant select on public.user_stats to authenticated;
create policy "own and friends' stats" on public.user_stats for select to authenticated
  using (user_id = auth.uid() or public.are_friends(user_id, auth.uid()));

-- ---------------------------------------------------------------- friends
grant select, insert, update (status, accepted_at), delete on public.friendships to authenticated;
create policy "see your friendships" on public.friendships for select to authenticated
  using (auth.uid() in (requester_id, addressee_id));
create policy "send a friend request" on public.friendships for insert to authenticated
  with check (requester_id = auth.uid() and status = 'pending');
create policy "accept a request sent to you" on public.friendships for update to authenticated
  using (addressee_id = auth.uid()) with check (addressee_id = auth.uid());
create policy "remove a friend" on public.friendships for delete to authenticated
  using (auth.uid() in (requester_id, addressee_id));

-- ---------------------------------------------------------------- notifications
grant select, update (read_at), delete on public.notifications to authenticated;
create policy "own notifications" on public.notifications for select to authenticated using (user_id = auth.uid());
create policy "mark own read" on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "delete own" on public.notifications for delete to authenticated using (user_id = auth.uid());

-- ---------------------------------------------------------------- lobbies
grant select on public.lobbies, public.lobby_players to authenticated;
create policy "members and open public lobbies" on public.lobbies for select to authenticated
  using (public.is_lobby_member(id) or (type = 'public' and phase = 'waiting'));
create policy "see your lobby mates" on public.lobby_players for select to authenticated
  using (public.is_lobby_member(lobby_id));

-- Picks stay secret until kick-off; after that the crew sees them.
grant select on public.lobby_picks to authenticated;
create policy "own picks, others after kick-off" on public.lobby_picks for select to authenticated
  using (user_id = auth.uid() or (public.is_lobby_member(lobby_id)
         and exists (select 1 from lobbies l where l.id = lobby_id and l.phase <> 'waiting')));

-- A question becomes visible when it opens. Its answer is only filled in when it is resolved.
grant select on public.live_questions to authenticated;
create policy "opened questions" on public.live_questions for select to authenticated
  using (opens_at <= now());

-- Your answer right away; the crew's once the question closes (or earlier through the Peek booster function).
grant select on public.live_answers to authenticated;
create policy "own answers, others after close" on public.live_answers for select to authenticated
  using (user_id = auth.uid() or (public.is_lobby_member(lobby_id)
         and exists (select 1 from live_questions q where q.id = question_id and q.closes_at <= now())));

-- Chat: members read and write; you can only write as yourself, and not system messages.
grant select, insert (lobby_id, user_id, kind, body) on public.lobby_messages to authenticated;
grant usage on sequence public.lobby_messages_id_seq to authenticated;
create policy "members read chat" on public.lobby_messages for select to authenticated
  using (public.is_lobby_member(lobby_id));
create policy "members write chat" on public.lobby_messages for insert to authenticated
  with check (user_id = auth.uid() and kind in ('text', 'emote') and public.is_lobby_member(lobby_id));

-- ---------------------------------------------------------------- live updates (Supabase Realtime)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.matches, public.match_events, public.lobbies,
      public.lobby_players, public.lobby_messages, public.live_questions, public.live_answers,
      public.notifications, public.profiles;
  end if;
end $$;
