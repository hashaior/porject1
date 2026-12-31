-- Sharko Matches: everything that changes coins, XP, stats or the game.
-- Functions starting with _ are internal: players cannot call them. The rest are called from the app with
-- supabase.rpc('name', {...}) and always act for the signed-in player (auth.uid()).

-- ================================================================ internal helpers

create or replace function public._me()
returns uuid language plpgsql stable as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  return auth.uid();
end $$;

-- Add (or take, with a negative amount) coins and write it in the ledger. Returns the new balance.
create or replace function public._add_coins(p_user uuid, p_amount integer, p_reason public.coin_reason, p_ref text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare v_balance integer;
begin
  if p_amount = 0 then select coins into v_balance from profiles where id = p_user; return v_balance; end if;
  select coins into v_balance from profiles where id = p_user for update;
  if v_balance is null then raise exception 'No such player'; end if;
  if v_balance + p_amount < 0 then raise exception 'Not enough coins'; end if;
  update profiles set coins = coins + p_amount where id = p_user returning coins into v_balance;
  insert into coin_transactions (user_id, amount, balance, reason, ref) values (p_user, p_amount, v_balance, p_reason, p_ref);
  if p_amount < 0 and p_reason in ('item', 'booster') then
    update user_stats set coins_spent = coins_spent - p_amount where user_id = p_user;
  end if;
  return v_balance;
end $$;

-- XP needed to go from level L to L+1 (same formula as js/levels.js).
create or replace function public._level_for(p_xp integer)
returns integer language plpgsql immutable as $$
declare l integer := 1; need integer; left_xp integer := p_xp;
begin
  loop
    need := 150 + 50 * (l - 1);
    exit when left_xp < need;
    left_xp := left_xp - need; l := l + 1;
  end loop;
  return l;
end $$;

-- Add XP. Each new level pays 50 x level coins, and every 5th level one of each booster.
create or replace function public._add_xp(p_user uuid, p_xp integer)
returns integer language plpgsql security definer set search_path = public as $$
declare v_xp integer; v_level integer; v_paid integer; l integer;
begin
  if p_xp <= 0 then select level into v_level from profiles where id = p_user; return v_level; end if;
  update profiles set xp = xp + p_xp where id = p_user returning xp, levels_paid into v_xp, v_paid;
  v_level := public._level_for(v_xp);
  update profiles set level = v_level, levels_paid = greatest(levels_paid, v_level) where id = p_user;
  for l in (v_paid + 1) .. v_level loop
    perform public._add_coins(p_user, 50 * l, 'level_up', l::text);
    if l % 5 = 0 then
      insert into user_boosters (user_id, booster_id, quantity) select p_user, id, 1 from boosters
        on conflict (user_id, booster_id) do update set quantity = user_boosters.quantity + 1;
    end if;
    insert into notifications (user_id, type, title, body, data)
      values (p_user, 'level_up', 'Level ' || l || '!', '+' || (50 * l) || ' coins', jsonb_build_object('level', l));
  end loop;
  return v_level;
end $$;

-- A new lobby code: 4 letters not used by an open lobby.
create or replace function public._new_code()
returns text language plpgsql volatile security definer set search_path = public as $$
declare c text; tries integer := 0;
begin
  loop
    c := (select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ', 1 + floor(random() * 24)::int, 1), '') from generate_series(1, 4));
    exit when not exists (select 1 from lobbies where code = c and phase in ('waiting', 'live'));
    tries := tries + 1;
    if tries > 50 then raise exception 'Could not make a lobby code'; end if;
  end loop;
  return c;
end $$;

-- ================================================================ sign-up

-- Runs when someone signs up (email, phone, or anonymous guest). Gives them a profile, starter items,
-- two of each booster and the starting coins.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  base text := regexp_replace(coalesce(new.raw_user_meta_data ->> 'username', split_part(coalesce(new.email, ''), '@', 1), ''), '[^A-Za-z0-9_]', '', 'g');
  name text;
begin
  if length(base) < 3 then base := 'Captain'; end if;
  base := left(base, 12);
  name := base;
  while exists (select 1 from profiles where lower(username) = lower(name)) loop
    name := base || floor(random() * 9000 + 1000)::int;
  end loop;

  insert into profiles (id, username, animal, country, favorite_team, hat)
  values (new.id, name,
          coalesce((new.raw_user_meta_data ->> 'animal')::animal, 'shark'),
          new.raw_user_meta_data ->> 'country',
          (select id from teams where id = new.raw_user_meta_data ->> 'team'),
          null);
  insert into profile_private (id, phone) values (new.id, new.phone);
  insert into user_stats (user_id) values (new.id);
  insert into user_items (user_id, item_id) select new.id, id from items where is_starter;
  update profiles set hat = (select id from items where is_starter and slot = 'hat' order by id limit 1) where id = new.id;
  insert into user_boosters (user_id, booster_id, quantity) select new.id, id, 2 from boosters;
  insert into coin_transactions (user_id, amount, balance, reason) select new.id, coins, coins, 'signup' from profiles where id = new.id;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ================================================================ shop, wheel, achievements

create or replace function public.buy_item(p_item text)
returns integer language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); v_price integer; v_balance integer;
begin
  select price into v_price from items where id = p_item and for_sale;
  if v_price is null then raise exception 'This item is not for sale'; end if;
  if exists (select 1 from user_items where user_id = me and item_id = p_item) then raise exception 'You already own this item'; end if;
  v_balance := public._add_coins(me, -v_price, 'item', p_item);
  insert into user_items (user_id, item_id) values (me, p_item);
  return v_balance;
end $$;

create or replace function public.buy_booster(p_booster text, p_quantity integer default 1)
returns integer language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); v_price integer; v_balance integer;
begin
  if p_quantity not between 1 and 10 then raise exception 'Buy 1 to 10 at a time'; end if;
  select price into v_price from boosters where id = p_booster;
  if v_price is null then raise exception 'No such booster'; end if;
  v_balance := public._add_coins(me, -v_price * p_quantity, 'booster', p_booster);
  insert into user_boosters (user_id, booster_id, quantity) values (me, p_booster, p_quantity)
    on conflict (user_id, booster_id) do update set quantity = user_boosters.quantity + p_quantity;
  return v_balance;
end $$;

-- DEMO: adds the pack's coins without payment. Before real money, replace this with a server function that
-- checks the App Store / Google Play / Stripe receipt, and stop granting it to players.
create or replace function public.topup(p_pack text)
returns integer language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); v_coins integer;
begin
  select coins into v_coins from coin_packs where id = p_pack;
  if v_coins is null then raise exception 'No such pack'; end if;
  return public._add_coins(me, v_coins, 'topup', p_pack);
end $$;

-- One free spin a day (UTC). The server picks the slice, so the result cannot be faked.
create or replace function public.spin_wheel()
returns table (slice_id smallint, coins integer, balance integer)
language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); r double precision; s record; v_balance integer;
begin
  if exists (select 1 from wheel_spins w where w.user_id = me and w.spun_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc') then
    raise exception 'You already spun today';
  end if;
  r := random() * (select sum(weight) from wheel_slices);
  for s in select * from wheel_slices order by id loop
    r := r - s.weight;
    exit when r < 0;
  end loop;
  insert into wheel_spins (user_id, slice_id, coins) values (me, s.id, s.coins);
  update user_stats set spins = spins + 1, wheel_best = greatest(wheel_best, s.coins) where user_id = me;
  v_balance := public._add_coins(me, s.coins, 'wheel', s.id::text);
  perform public._add_xp(me, 15);
  return query select s.id, s.coins, v_balance;
end $$;

create or replace function public.claim_achievement(p_achievement text)
returns integer language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); a record; v_value integer; v_balance integer;
begin
  select * into a from achievements where id = p_achievement;
  if a.id is null then raise exception 'No such achievement'; end if;
  if exists (select 1 from user_achievements where user_id = me and achievement_id = a.id) then raise exception 'Already claimed'; end if;
  if a.stat = 'owned_items' then
    select count(*) into v_value from user_items where user_id = me;
  else
    execute format('select %I from user_stats where user_id = $1', a.stat) into v_value using me;
  end if;
  if coalesce(v_value, 0) < a.target then raise exception 'Not unlocked yet (% of %)', coalesce(v_value, 0), a.target; end if;
  insert into user_achievements (user_id, achievement_id) values (me, a.id);
  v_balance := public._add_coins(me, a.reward, 'achievement', a.id);
  perform public._add_xp(me, 50);
  return v_balance;
end $$;

-- ================================================================ lobbies

-- Create a lobby for a match that has not started, pay the entry and invite friends.
create or replace function public.create_lobby(p_match bigint, p_stake integer, p_friends uuid[] default '{}', p_type public.lobby_type default 'private')
returns table (lobby_id uuid, code text)
language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); v_lobby uuid; v_code text; f uuid; n integer := 0;
begin
  if not exists (select 1 from matches where id = p_match and status = 'scheduled' and kickoff_at > now()) then
    raise exception 'This match has already started';
  end if;
  if exists (select 1 from lobby_players lp join lobbies l on l.id = lp.lobby_id
             where lp.user_id = me and lp.status = 'joined' and l.phase in ('waiting', 'live')) then
    raise exception 'Leave your current lobby first';
  end if;
  if coalesce(array_length(p_friends, 1), 0) > 5 then raise exception 'A lobby has room for 5 friends'; end if;
  v_code := public._new_code();
  insert into lobbies (code, match_id, host_id, stake, type) values (v_code, p_match, me, p_stake, p_type) returning id into v_lobby;
  perform public._add_coins(me, -p_stake, 'lobby_entry', v_lobby::text);
  insert into lobby_players (lobby_id, user_id, status, paid, joined_at) values (v_lobby, me, 'joined', p_stake, now());
  foreach f in array p_friends loop
    if f <> me and public.are_friends(me, f) then
      insert into lobby_players (lobby_id, user_id, status, invited_by) values (v_lobby, f, 'invited', me) on conflict do nothing;
      insert into notifications (user_id, type, title, body, data)
        select f, 'lobby_invite', username || ' invited you to a lobby', p_stake || ' coins entry',
               jsonb_build_object('lobby_id', v_lobby, 'code', v_code) from profiles where id = me;
      n := n + 1;
    end if;
  end loop;
  insert into lobby_messages (lobby_id, kind, body) values (v_lobby, 'system', 'Lobby created. Share the code with your crew!');
  update user_stats set hosted = hosted + 1, invites = invites + n, high_roller = high_roller + (p_stake = 1000)::int where user_id = me;
  perform public._add_xp(me, 25);
  return query select v_lobby, v_code;
end $$;

-- Join with a code (or accept an invite: the code is in the invite).
create or replace function public.join_lobby(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); l record; v_count integer;
begin
  select lb.* into l from lobbies lb where lb.code = upper(trim(p_code)) and lb.phase = 'waiting' for update;
  if l.id is null then raise exception 'No open lobby with this code'; end if;
  if not exists (select 1 from matches where id = l.match_id and kickoff_at > now()) then raise exception 'This match has already started'; end if;
  if exists (select 1 from lobby_players where lobby_id = l.id and user_id = me and status = 'joined') then return l.id; end if;
  if exists (select 1 from lobby_players lp join lobbies x on x.id = lp.lobby_id
             where lp.user_id = me and lp.status = 'joined' and x.phase in ('waiting', 'live')) then
    raise exception 'Leave your current lobby first';
  end if;
  select count(*) into v_count from lobby_players where lobby_id = l.id and status = 'joined';
  if v_count >= l.max_players then raise exception 'This lobby is full'; end if;
  perform public._add_coins(me, -l.stake, 'lobby_entry', l.id::text);
  insert into lobby_players (lobby_id, user_id, status, paid, joined_at) values (l.id, me, 'joined', l.stake, now())
    on conflict (lobby_id, user_id) do update set status = 'joined', paid = l.stake, joined_at = now();
  insert into lobby_messages (lobby_id, kind, body) select l.id, 'system', username || ' joined the lobby' from profiles where id = me;
  if l.stake = 1000 then update user_stats set high_roller = high_roller + 1 where user_id = me; end if;
  if v_count + 1 = l.max_players then
    update user_stats set full_house = full_house + 1
      where user_id in (select user_id from lobby_players where lobby_id = l.id and status = 'joined');
  end if;
  return l.id;
end $$;

create or replace function public.decline_invite(p_lobby uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update lobby_players set status = 'declined' where lobby_id = p_lobby and user_id = public._me() and status = 'invited';
end $$;

-- Before kick-off you get your entry back. After kick-off you can leave, but the entry stays in the pot.
create or replace function public.leave_lobby(p_lobby uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); l record; p record; v_next uuid;
begin
  select * into l from lobbies where id = p_lobby for update;
  select * into p from lobby_players where lobby_id = p_lobby and user_id = me;
  if l.id is null or p.user_id is null or p.status <> 'joined' then raise exception 'You are not in this lobby'; end if;
  if l.phase = 'waiting' then
    if p.paid > 0 then perform public._add_coins(me, p.paid, 'lobby_refund', l.id::text); end if;
    update lobby_players set status = 'left', paid = 0 where lobby_id = l.id and user_id = me;
  else
    update lobby_players set status = 'left' where lobby_id = l.id and user_id = me;
  end if;
  insert into lobby_messages (lobby_id, kind, body) select l.id, 'system', username || ' left the lobby' from profiles where id = me;
  if l.host_id = me then
    select user_id into v_next from lobby_players where lobby_id = l.id and status = 'joined' order by joined_at limit 1;
    if v_next is not null then
      update lobbies set host_id = v_next where id = l.id;
    elsif l.phase = 'waiting' then
      update lobbies set phase = 'cancelled' where id = l.id;
    end if;
  end if;
end $$;

-- Pre-match picks: change them as often as you like until kick-off.
create or replace function public.submit_pick(p_lobby uuid, p_pick text, p_answer text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); q record;
begin
  if not exists (select 1 from lobby_players lp join lobbies l on l.id = lp.lobby_id join matches m on m.id = l.match_id
                 where lp.lobby_id = p_lobby and lp.user_id = me and lp.status = 'joined' and l.phase = 'waiting' and m.kickoff_at > now()) then
    raise exception 'Picks are closed';
  end if;
  select * into q from pick_questions where id = p_pick;
  if q.id is null then raise exception 'No such pick'; end if;
  if q.kind = 'score' then
    if p_answer !~ '^\d{1,2}-\d{1,2}$' then raise exception 'Write the score like 2-1'; end if;
  elsif not exists (select 1 from jsonb_array_elements(q.options) o where o ->> 'key' = p_answer) then
    raise exception 'Not one of the options';
  end if;
  insert into lobby_picks (lobby_id, user_id, pick_id, answer) values (p_lobby, me, p_pick, p_answer)
    on conflict (lobby_id, user_id, pick_id) do update set answer = excluded.answer, locked_at = now();
end $$;

-- Answer a live question while it is open. Optional booster: 'dd' (double or lose) or 'shield' (keep your combo).
create or replace function public.answer_question(p_lobby uuid, p_question bigint, p_answer text, p_booster text default null)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); q record;
begin
  select lq.* into q from live_questions lq join lobbies l on l.match_id = lq.match_id
    where lq.id = p_question and l.id = p_lobby and l.phase = 'live';
  if q.id is null then raise exception 'No such question in this match'; end if;
  if now() < q.opens_at or now() > q.closes_at then raise exception 'This question is closed'; end if;
  if not exists (select 1 from lobby_players where lobby_id = p_lobby and user_id = me and status = 'joined') then
    raise exception 'You are not in this lobby';
  end if;
  if not exists (select 1 from jsonb_array_elements(q.options) o where o ->> 'key' = p_answer) then raise exception 'Not one of the options'; end if;
  if exists (select 1 from live_answers where lobby_id = p_lobby and user_id = me and question_id = p_question) then
    raise exception 'You already answered';
  end if;
  if p_booster is not null then
    if p_booster not in ('dd', 'shield') then raise exception 'This booster is used before answering'; end if;
    update user_boosters set quantity = quantity - 1 where user_id = me and booster_id = p_booster and quantity > 0;
    if not found then raise exception 'You have no % left', p_booster; end if;
  end if;
  insert into live_answers (lobby_id, user_id, question_id, answer, booster_id) values (p_lobby, me, p_question, p_answer, p_booster);
  update user_stats set answered = answered + 1 where user_id = me;
end $$;

-- Peek booster: see how your crew answered an open question. Uses one Peek.
create or replace function public.peek_answers(p_lobby uuid, p_question bigint)
returns table (user_id uuid, answer text)
language plpgsql security definer set search_path = public as $$
declare me uuid := public._me();
begin
  if not exists (select 1 from lobby_players lp where lp.lobby_id = p_lobby and lp.user_id = me and lp.status = 'joined') then
    raise exception 'You are not in this lobby';
  end if;
  update user_boosters ub set quantity = ub.quantity - 1 where ub.user_id = me and ub.booster_id = 'peek' and ub.quantity > 0;
  if not found then raise exception 'You have no Peek left'; end if;
  return query select a.user_id, a.answer from live_answers a
    where a.lobby_id = p_lobby and a.question_id = p_question and a.user_id <> me;
end $$;

-- ================================================================ scoring (run by the server, not by players)

-- Resolve a live question: 2nd right answer in a row x1.5, 3rd and on x2. Double Down doubles the points,
-- or takes them away when wrong. Shield keeps the combo after a wrong answer. No answer breaks the combo.
create or replace function public.resolve_question(p_question bigint, p_answer text)
returns void language plpgsql security definer set search_path = public as $$
declare q record; a record; lp record; v_pts integer; v_combo integer; v_ok boolean;
begin
  update live_questions set answer = p_answer, resolved_at = now() where id = p_question and resolved_at is null returning * into q;
  if q.id is null then return; end if;  -- unknown or already resolved
  for lp in select p.* from lobby_players p join lobbies l on l.id = p.lobby_id
            where l.match_id = q.match_id and l.phase = 'live' and p.status = 'joined' loop
    select * into a from live_answers where lobby_id = lp.lobby_id and user_id = lp.user_id and question_id = q.id;
    if a.user_id is null then
      update lobby_players set combo = 0 where lobby_id = lp.lobby_id and user_id = lp.user_id;
      continue;
    end if;
    v_ok := a.answer = p_answer;
    v_pts := coalesce((select (o ->> 'points')::int from jsonb_array_elements(q.options) o where o ->> 'key' = a.answer), 0);
    if v_ok then
      v_combo := lp.combo + 1;
      v_pts := round(v_pts * case when v_combo >= 3 then 2 when v_combo = 2 then 1.5 else 1 end);
      if a.booster_id = 'dd' then v_pts := v_pts * 2; end if;
      update user_stats set correct = correct + 1 where user_id = lp.user_id;
    else
      v_combo := case when a.booster_id = 'shield' then lp.combo else 0 end;
      v_pts := case when a.booster_id = 'dd' then -v_pts else 0 end;
    end if;
    update live_answers set correct = v_ok, points = v_pts where lobby_id = a.lobby_id and user_id = a.user_id and question_id = q.id;
    update lobby_players set combo = v_combo, points = greatest(points + v_pts, 0) where lobby_id = lp.lobby_id and user_id = lp.user_id;
  end loop;
end $$;

-- Score the pre-match picks of every lobby on a finished match.
create or replace function public.resolve_picks(p_match bigint)
returns void language plpgsql security definer set search_path = public as $$
declare m record; v_first text; v_res jsonb;
begin
  select * into m from matches where id = p_match and status = 'finished';
  if m.id is null then raise exception 'The match is not finished'; end if;
  select case when team_id = m.home_id then 'H' when team_id = m.away_id then 'A' end into v_first
    from match_events where match_id = p_match and type in ('goal', 'own_goal', 'penalty_goal') order by minute, id limit 1;
  v_res := jsonb_build_object(
    'winner', case when m.home_score > m.away_score then 'H' when m.home_score < m.away_score then 'A' else 'D' end,
    'first',  coalesce(v_first, 'N'),
    'btts',   case when m.home_score > 0 and m.away_score > 0 then 'Y' else 'N' end,
    'ou',     case when m.home_score + m.away_score > 2 then 'O' else 'U' end,
    'score',  m.home_score || '-' || m.away_score);
  update lobby_picks pk set points = case when pk.answer = v_res ->> pk.pick_id then q.points else 0 end
    from pick_questions q, lobbies l
    where q.id = pk.pick_id and l.id = pk.lobby_id and l.match_id = p_match and pk.points is null;
  update lobby_players lp set points = lp.points + coalesce(s.pts, 0)
    from (select pk.lobby_id, pk.user_id, sum(pk.points) pts from lobby_picks pk join lobbies l on l.id = pk.lobby_id
          where l.match_id = p_match and l.phase = 'live' group by 1, 2) s
    where lp.lobby_id = s.lobby_id and lp.user_id = s.user_id and lp.status = 'joined';
end $$;

-- Close a lobby: rank the crew, split the pot 60/30/10 (with fewer than 3 players the winner takes it all),
-- pay prizes and XP and update stats. Safe to run twice.
create or replace function public.settle_lobby(p_lobby uuid)
returns void language plpgsql security definer set search_path = public as $$
declare l record; p record; v_pot integer; v_n integer; v_rank integer := 0; v_prize integer; v_right integer; v_split numeric[];
begin
  select * into l from lobbies where id = p_lobby for update;
  if l.id is null or l.phase <> 'live' then return; end if;
  select coalesce(sum(paid), 0) into v_pot from lobby_players where lobby_id = l.id and status in ('joined', 'left');
  select count(*) into v_n from lobby_players where lobby_id = l.id and status = 'joined';
  v_split := case when v_n >= 3 then array[0.6, 0.3, 0.1] else array[1.0] end;
  for p in select * from lobby_players where lobby_id = l.id and status = 'joined' order by points desc, joined_at loop
    v_rank := v_rank + 1;
    v_prize := case when v_rank <= array_length(v_split, 1) then floor(v_pot * v_split[v_rank]) else 0 end;
    update lobby_players set rank = v_rank, prize = v_prize where lobby_id = l.id and user_id = p.user_id;
    if v_prize > 0 then
      perform public._add_coins(p.user_id, v_prize, 'lobby_prize', l.id::text);
      insert into notifications (user_id, type, title, body, data)
        values (p.user_id, 'prize', 'You finished #' || v_rank, '+' || v_prize || ' coins', jsonb_build_object('lobby_id', l.id));
    end if;
    select (select count(*) from live_answers where lobby_id = l.id and user_id = p.user_id and correct)
         + (select count(*) from lobby_picks where lobby_id = l.id and user_id = p.user_id and points > 0) into v_right;
    perform public._add_xp(p.user_id, 40 + 15 * v_right + coalesce((array[100, 60, 30])[v_rank], 0));
    update user_stats set
      matches = matches + 1,
      wins = wins + (v_rank = 1)::int,
      current_streak = case when v_rank = 1 then current_streak + 1 else 0 end,
      best_streak = greatest(best_streak, case when v_rank = 1 then current_streak + 1 else 0 end)
      where user_id = p.user_id;
  end loop;
  update lobbies set phase = 'final', settled_at = now() where id = l.id;
end $$;

-- Give everyone their entry back (match postponed or cancelled).
create or replace function public.cancel_lobby(p_lobby uuid)
returns void language plpgsql security definer set search_path = public as $$
declare p record;
begin
  for p in select * from lobby_players where lobby_id = p_lobby and paid > 0 loop
    perform public._add_coins(p.user_id, p.paid, 'lobby_refund', p_lobby::text);
  end loop;
  update lobby_players set paid = 0 where lobby_id = p_lobby;
  update lobbies set phase = 'cancelled' where id = p_lobby and phase in ('waiting', 'live');
end $$;

-- When the football data changes a match's status, the lobbies follow:
-- live -> lobbies start, finished -> picks are scored and lobbies settle, postponed/cancelled -> refunds.
create or replace function public.on_match_status()
returns trigger language plpgsql security definer set search_path = public as $$
declare l record;
begin
  if new.status = old.status then return new; end if;
  if new.status = 'live' then
    update lobbies set phase = 'live' where match_id = new.id and phase = 'waiting';
  elsif new.status = 'finished' then
    update lobbies set phase = 'live' where match_id = new.id and phase = 'waiting';
    perform public.resolve_picks(new.id);
    for l in select id from lobbies where match_id = new.id and phase = 'live' loop
      perform public.settle_lobby(l.id);
    end loop;
  elsif new.status in ('postponed', 'cancelled') then
    for l in select id from lobbies where match_id = new.id and phase in ('waiting', 'live') loop
      perform public.cancel_lobby(l.id);
    end loop;
  end if;
  return new;
end $$;

create trigger matches_status_change after update of status on public.matches
  for each row execute function public.on_match_status();

-- ================================================================ who may call what

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.is_lobby_member(uuid), public.are_friends(uuid, uuid),
  public.buy_item(text), public.buy_booster(text, integer), public.topup(text), public.spin_wheel(),
  public.claim_achievement(text), public.create_lobby(bigint, integer, uuid[], public.lobby_type),
  public.join_lobby(text), public.decline_invite(uuid), public.leave_lobby(uuid),
  public.submit_pick(uuid, text, text), public.answer_question(uuid, bigint, text, text),
  public.peek_answers(uuid, bigint)
to authenticated;
-- RLS policies and triggers call these; they must stay callable inside those.
grant execute on function public._me() to authenticated;
