-- Sharko Matches: what the app needs to run on the server.
-- 1. Names, sign-up details and editing the profile    2. Shop: daily deal, chat stat
-- 3. Friends by code or name                            4. Fixtures for the next two weeks
-- 5. The shared demo match (a random script, hidden until it happens)
-- 6. app_state() and lobby_state(): everything a screen shows, in one call

-- ================================================================ 1. players

-- Same rule as VALID.name in js/validate.js; "Maya" and "maya" are the same captain.
alter table public.profiles drop constraint profiles_username_check;
alter table public.profiles add constraint profiles_username_check check (username ~ '^[A-Za-z0-9][A-Za-z0-9 ._-]{1,14}[A-Za-z0-9]$');
drop index public.profiles_username_lower_idx;
create unique index profiles_username_lower_idx on public.profiles (lower(username));
alter table public.profiles add column is_guest boolean not null default false;

create or replace function public._date_or_null(p_birthday text)
returns date language plpgsql stable set search_path = public as $$
begin
  return p_birthday::date;
exception when others then return null;
end $$;

-- Now also: the welcome bonus (+500) for a real account, birthday from the form, and names with spaces, dots and dashes.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  d jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_guest boolean := coalesce(new.email, '') = '' and coalesce(new.phone, '') = '';
  base text := btrim(regexp_replace(coalesce(d ->> 'username', split_part(coalesce(new.email, ''), '@', 1), ''), '[^A-Za-z0-9 ._-]', '', 'g'), ' ._-');
  name text;
begin
  if length(base) < 3 then base := case when v_guest then 'Guest' else 'Captain' end; end if;
  base := btrim(left(base, 16), ' ._-');
  name := base;
  if v_guest and name = 'Guest' then name := 'Guest ' || floor(random() * 9000 + 1000)::int; end if;
  while exists (select 1 from profiles where lower(username) = lower(name)) loop
    name := btrim(left(base, 11), ' ._-') || floor(random() * 90000 + 10000)::int;
  end loop;

  insert into profiles (id, username, animal, country, favorite_team, is_guest, coins)
  values (new.id, name,
          case when d ->> 'animal' in ('shark', 'octopus', 'turtle', 'crab', 'puffer') then (d ->> 'animal')::animal else 'shark' end,
          coalesce(left(d ->> 'country', 40), 'Israel'),
          coalesce((select id from teams where id = d ->> 'team'), 'MTA'),
          v_guest, case when v_guest then 1250 else 1750 end);
  insert into profile_private (id, phone, birthday) values (new.id, new.phone, _date_or_null(d ->> 'birthday'));
  insert into user_stats (user_id) values (new.id);
  insert into user_items (user_id, item_id) select new.id, id from items where is_starter;
  insert into user_boosters (user_id, booster_id, quantity) select new.id, id, 2 from boosters;
  insert into coin_transactions (user_id, amount, balance, reason) values (new.id, 1250, 1250, 'signup');
  if not v_guest then insert into coin_transactions (user_id, amount, balance, reason, ref) values (new.id, 500, 1750, 'signup', 'welcome_bonus'); end if;
  return new;
end $$;

-- Is this captain name free? Asked by the sign-up form before the account exists.
create or replace function public.name_free(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select not exists (select 1 from profiles where lower(username) = lower(btrim(p_name)) and id is distinct from auth.uid());
$$;

create or replace function public.update_profile(p_name text, p_phone text, p_birthday date, p_country text, p_team text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._me();
begin
  p_name := btrim(p_name);
  if p_name !~ '^[A-Za-z0-9][A-Za-z0-9 ._-]{1,14}[A-Za-z0-9]$' then raise exception 'Pick a captain name of 3 to 16 letters or numbers'; end if;
  if not public.name_free(p_name) then raise exception 'This captain name is taken'; end if;
  update profiles set username = p_name, country = left(p_country, 40),
    favorite_team = coalesce((select id from teams where id = p_team), favorite_team) where id = me;
  update profile_private set phone = nullif(left(btrim(p_phone), 24), ''), birthday = p_birthday where id = me;
end $$;

-- ================================================================ 2. shop

update public.achievements set reward = 150 where id = 'spender';  -- as shown in the app

-- One item a day at 70% of its price. The day changes at midnight UTC, together with the free spin.
create or replace function public.daily_deal()
returns table (item_id text, price integer) language sql stable security definer set search_path = public as $$
  with pool as (select i.id, i.price, row_number() over (order by i.id) - 1 as n, count(*) over () as total
                from items i where i.for_sale and i.price > 0)
  select id, (round(price * 0.07) * 10)::int from pool
  where n = ((now() at time zone 'utc')::date - date '2026-01-01') % total;
$$;

create or replace function public.buy_item(p_item text)
returns integer language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); v_price integer; v_balance integer;
begin
  select price into v_price from items where id = p_item and for_sale;
  if v_price is null then raise exception 'This item is not for sale'; end if;
  if exists (select 1 from user_items where user_id = me and item_id = p_item) then raise exception 'You already own this item'; end if;
  v_price := coalesce((select d.price from daily_deal() d where d.item_id = p_item), v_price);
  v_balance := public._add_coins(me, -v_price, 'item', p_item);
  insert into user_items (user_id, item_id) values (me, p_item);
  return v_balance;
end $$;

-- Chat: count messages for the Chatterbox achievement, and stop floods.
create or replace function public.on_message()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is null then return new; end if;
  if (select count(*) from lobby_messages where user_id = new.user_id and created_at > now() - interval '10 seconds') >= 15 then
    raise exception 'Easy, captain! Wait a few seconds';
  end if;
  if new.kind = 'text' then update user_stats set chats = chats + 1 where user_id = new.user_id; end if;
  return new;
end $$;
create trigger lobby_messages_count before insert on public.lobby_messages
  for each row execute function public.on_message();
create index lobby_messages_user_idx on public.lobby_messages (user_id, created_at desc);

-- ================================================================ 3. friends

-- Ask by friend code or exact captain name. If they already asked you, you become friends right away.
create or replace function public.add_friend(p_who text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); f record; r record;
begin
  p_who := btrim(ltrim(btrim(p_who), '@#'));
  select id, username into f from profiles where friend_code = upper(p_who) or lower(username) = lower(p_who)
    order by (friend_code = upper(p_who)) desc limit 1;
  if f.id is null then raise exception 'No captain found with this name or code'; end if;
  if f.id = me then raise exception 'That is you, captain'; end if;
  select * into r from friendships where (requester_id = me and addressee_id = f.id) or (requester_id = f.id and addressee_id = me);
  if r.status = 'accepted' then raise exception '% is already your friend', f.username; end if;
  if r.requester_id = f.id then
    perform public.answer_friend(f.id, true);
    return jsonb_build_object('name', f.username, 'status', 'accepted');
  end if;
  if r.requester_id is null then
    if (select count(*) from friendships where requester_id = me and status = 'pending') >= 50 then raise exception 'Too many open requests'; end if;
    insert into friendships (requester_id, addressee_id) values (me, f.id);
    insert into notifications (user_id, type, title, body, data)
      select f.id, 'friend_request', username || ' wants to be your friend', 'Tap to answer', jsonb_build_object('user_id', me) from profiles where id = me;
  end if;
  return jsonb_build_object('name', f.username, 'status', 'pending');
end $$;

create or replace function public.answer_friend(p_user uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._me();
begin
  if p_accept then
    update friendships set status = 'accepted', accepted_at = now() where requester_id = p_user and addressee_id = me and status = 'pending';
    if not found then raise exception 'This request is gone'; end if;
    insert into notifications (user_id, type, title, body, data)
      select p_user, 'friend_accepted', username || ' is now your friend', 'Invite them to your next lobby', jsonb_build_object('user_id', me) from profiles where id = me;
  else
    delete from friendships where requester_id = p_user and addressee_id = me and status = 'pending';
  end if;
  delete from notifications where user_id = me and type = 'friend_request' and data ->> 'user_id' = p_user::text;
end $$;

-- Search while typing: names that start with the text, or an exact friend code.
create or replace function public.find_players(p_query text)
returns table (name text, animal public.animal, level integer, relation text)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._me(); q text := lower(btrim(ltrim(btrim(p_query), '@#')));
begin
  if length(q) < 2 then return; end if;
  return query select p.username, p.animal, p.level, coalesce(f.status::text, 'none')
    from profiles p left join friendships f on (f.requester_id = me and f.addressee_id = p.id) or (f.requester_id = p.id and f.addressee_id = me)
    where p.id <> me and (starts_with(lower(p.username), q) or p.friend_code = upper(q))
    order by lower(p.username) limit 8;
end $$;

-- ================================================================ 4. fixtures

alter table public.matches add column featured boolean not null default false;
alter table public.matches add column demo_of bigint references public.matches (id);  -- the fixture this demo match was played from
create index matches_demo_idx on public.matches (demo_of);

-- Until real football data is connected: made-up fixtures for the next 14 days, the same for everyone.
create or replace function public._ensure_fixtures()
returns void language plpgsql security definer set search_path = public as $$
declare d date; today date := (now() at time zone 'Asia/Jerusalem')::date; l record; t text[]; used text[]; n integer; i integer; k integer; g text[];
  times text[] := array['16:30','17:00','18:30','19:00','19:45','20:00','20:30','21:45','22:00'];
  big text[] := array['epl LIV MCI 21:00','laliga RMA BAR 22:00','ligat MTA HBS 20:30','seriea INT MIL 20:45','epl ARS CHE 21:00','ligat MHA BEI 20:30','bundes FCB BVB 21:30'];
begin
  for k in 0 .. 13 loop
    d := today + k;
    continue when exists (select 1 from matches where external_id = 'gen:' || d || ':big');
    g := string_to_array(big[1 + (d - date '2026-01-01') % 7], ' ');
    used := array[g[2], g[3]];
    insert into matches (external_id, league_id, home_id, away_id, kickoff_at, venue, featured)
      select 'gen:' || d || ':big', g[1], g[2], g[3], (d || ' ' || g[4])::timestamp at time zone 'Asia/Jerusalem', stadium, true from teams where id = g[2]
      on conflict do nothing;
    for l in select * from (values ('ucl', 3), ('epl', 3), ('laliga', 2), ('ligat', 2), ('seriea', 2), ('bundes', 1)) v (id, cnt) loop
      continue when l.id = 'ucl' and extract(isodow from d) not in (2, 3);
      select array_agg(team_id order by md5(team_id || d || l.id)) into t from league_teams where league_id = l.id and team_id <> all (used);
      n := least(l.cnt, coalesce(array_length(t, 1), 0) / 2);
      for i in 1 .. n loop
        insert into matches (external_id, league_id, home_id, away_id, kickoff_at, venue)
          select 'gen:' || d || ':' || l.id || i, l.id, t[2 * i - 1], t[2 * i],
                 (d || ' ' || times[1 + (hashtext(d || l.id || i) & 1023) % 9])::timestamp at time zone 'Asia/Jerusalem', stadium from teams where id = t[2 * i - 1]
          on conflict do nothing;
        used := used || t[2 * i - 1] || t[2 * i];
      end loop;
    end loop;
  end loop;
end $$;

create or replace function public._match_json(m public.matches)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object('id', coalesce(m.demo_of, m.id), 'league', m.league_id, 'home', m.home_id, 'away', m.away_id,
    'kickoff', extract(epoch from m.kickoff_at), 'venue', m.venue, 'featured', m.featured);
$$;

create or replace function public.fixtures()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public._ensure_fixtures();
  return (select coalesce(jsonb_agg(public._match_json(m) order by m.featured desc, m.kickoff_at, m.id), '[]')
    from matches m where m.demo_of is null and m.status = 'scheduled' and m.kickoff_at between now() and now() + interval '14 days');
end $$;

-- ================================================================ 5. the shared demo match

alter table public.match_events add column sec integer;          -- match-second in a demo match
alter table public.match_events add column kind text;            -- the app's icon: goal, card, corner, save ...
alter table public.live_questions add column open_sec integer;
alter table public.live_questions add column close_sec integer;
alter table public.live_questions add column res_sec integer;    -- filled in when the question is resolved
alter table public.lobby_players add column closed_at timestamptz;  -- the player left the final screen

-- The script of a running demo match. No policy: players can never read it, only what already happened.
create table public.demo_games (
  match_id   bigint primary key references public.matches (id) on delete cascade,
  started_at timestamptz not null default now(),
  script     jsonb not null,
  done       integer not null default 0,        -- events written so far
  next_at    timestamptz not null default now(),
  finished   boolean not null default false
);
alter table public.demo_games enable row level security;
revoke all on public.demo_games from anon, authenticated;

create table public.live_peeks (
  lobby_id    uuid not null references public.lobbies (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  question_id bigint not null references public.live_questions (id) on delete cascade,
  primary key (lobby_id, user_id, question_id)
);
alter table public.live_peeks enable row level security;
revoke all on public.live_peeks from anon, authenticated;

create or replace function public._opt(k text, l text, p integer)
returns jsonb language sql immutable set search_path = public as $$ select jsonb_build_object('key', k, 'label', l, 'points', p) $$;

-- A new random match: about 5 minutes, eight live questions. Times are seconds since kick-off, the same
-- timeline as js/game.js (half-time 135-155, full time 320). {H} and {A} are filled in with the team names by the app.
create or replace function public._demo_script()
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare
  hp text[] := array['Okafor','Moretti','Lindqvist','Sato','Delgado','Haddad'];
  ap text[] := array['Kovač','Brennan','Tavares','Nakamura','Ferreira','Osei'];
  ev jsonb := '[]'; qs jsonb := '[]'; kinds text[]; o int[] := array[20, 55, 171, 205]; r int[] := array[37, 72, 188, 222];
  h int := 0; a int := 0; i int; side text; opp text; tn text; p text; k text; hit boolean; first2 text; first2t int; x double precision;
begin
  select array_agg(v order by random()) into kinds from unnest(array['corner','pen','freekick','var']) v;
  ev := ev || jsonb_build_object('t', 2, 'type', 'whistle', 'text', 'Kick-off! {H} get us underway.');
  ev := ev || jsonb_build_object('t', 12, 'type', 'chance', 'team', 'A', 'text', ap[1 + floor(random() * 6)::int] || ' curls one just wide for {A}.');
  ev := ev || jsonb_build_object('t', 45, 'type', 'save', 'team', 'H', 'text', 'Great save! ' || hp[1 + floor(random() * 6)::int] || ' denied from close range.');

  for i in 1 .. 4 loop
    side := case when random() < 0.55 then 'H' else 'A' end; tn := '{' || side || '}'; opp := case side when 'H' then '{A}' else '{H}' end;
    p := (case side when 'H' then hp else ap end)[1 + floor(random() * 6)::int];
    k := kinds[i];
    hit := random() < case k when 'corner' then 0.4 when 'pen' then 0.75 when 'freekick' then 0.22 else 0.5 end;
    if k = 'corner' then
      ev := ev || jsonb_build_object('t', o[i], 'type', 'corner', 'team', side, 'text', 'Corner for ' || tn || '.');
      ev := ev || case when hit then jsonb_build_object('t', r[i], 'type', 'save', 'team', side, 'text', p || ' heads it on target! The keeper pushes it over.')
                       else jsonb_build_object('t', r[i], 'type', 'clear', 'team', side, 'text', opp || ' head the corner clear. No shot.') end;
      qs := qs || jsonb_build_object('text', 'Corner for ' || tn || '. Will it end with a shot on target?', 'open', o[i], 'res', r[i], 'answer', case when hit then 'Y' else 'N' end,
        'opts', jsonb_build_array(_opt('Y', 'YES', 30), _opt('N', 'NO', 20)));
    elsif k = 'pen' then
      ev := ev || jsonb_build_object('t', o[i], 'type', 'pen', 'team', side, 'text', 'PENALTY! ' || tn || ' win a spot kick.');
      ev := ev || case when hit then jsonb_build_object('t', r[i], 'type', 'goal', 'team', side, 'player', p, 'text', p || ' sends the keeper the wrong way from the spot!')
                       else jsonb_build_object('t', r[i], 'type', 'save', 'team', side, 'text', 'SAVED! The keeper guesses right and stops ' || p || '.') end;
      qs := qs || jsonb_build_object('text', 'PENALTY to ' || tn || '! Will ' || p || ' score it?', 'open', o[i], 'res', r[i], 'answer', case when hit then 'Y' else 'N' end,
        'opts', jsonb_build_array(_opt('Y', 'YES', 20), _opt('N', 'NO', 60)));
    elsif k = 'freekick' then
      ev := ev || jsonb_build_object('t', o[i], 'type', 'freekick', 'team', side, 'text', 'Free kick to ' || tn || ' right on the edge of the box.');
      ev := ev || case when hit then jsonb_build_object('t', r[i], 'type', 'goal', 'team', side, 'player', p, 'text', 'What a strike! ' || p || ' bends it into the top corner!')
                       else jsonb_build_object('t', r[i], 'type', 'clear', 'team', side, 'text', p || ' hits the wall.') end;
      qs := qs || jsonb_build_object('text', 'Free kick for ' || tn || ' on the edge of the box. Will it go in?', 'open', o[i], 'res', r[i], 'answer', case when hit then 'Y' else 'N' end,
        'opts', jsonb_build_array(_opt('Y', 'YES', 80), _opt('N', 'NO', 20)));
    else
      ev := ev || jsonb_build_object('t', o[i], 'type', 'var', 'team', side, 'text', 'The ball is in the net for ' || tn || '! VAR is checking…');
      ev := ev || case when hit then jsonb_build_object('t', r[i], 'type', 'goal', 'team', side, 'player', p, 'text', 'The goal stands! ' || p || ' scores for ' || tn || '.')
                       else jsonb_build_object('t', r[i], 'type', 'info', 'team', side, 'text', 'No goal! ' || p || ' was offside.') end;
      qs := qs || jsonb_build_object('text', 'VAR is checking the ' || tn || ' goal. Will it stand?', 'open', o[i], 'res', r[i], 'answer', case when hit then 'Y' else 'N' end,
        'opts', jsonb_build_array(_opt('Y', 'GOAL STANDS', 30), _opt('N', 'NO GOAL', 30)));
    end if;
  end loop;

  -- goals from open play
  if random() < 0.25 then ev := ev || jsonb_build_object('t', 95, 'type', 'goal', 'team', 'A', 'player', ap[3], 'text', ap[3] || ' finishes a lovely team move for {A}!');
  else ev := ev || jsonb_build_object('t', 95, 'type', 'save', 'team', 'A', 'text', 'Big stop from the {H} keeper.'); end if;
  hit := random() < 0.42; side := case when random() < 0.5 then 'H' else 'A' end; p := (case side when 'H' then hp else ap end)[5];
  if hit then ev := ev || jsonb_build_object('t', 262, 'type', 'goal', 'team', side, 'player', p, 'text', p || ' fires in from 20 yards for {' || side || '}!'); end if;
  qs := qs || jsonb_build_object('text', 'Will there be another goal before the 85th minute?', 'open', 240, 'res', case when hit then 262 else 270 end, 'answer', case when hit then 'Y' else 'N' end,
    'opts', jsonb_build_array(_opt('Y', 'YES', 50), _opt('N', 'NO', 25)));
  hit := random() < 0.45; side := case when random() < 0.5 then 'H' else 'A' end; p := (case side when 'H' then hp else ap end)[6];
  if hit then ev := ev || jsonb_build_object('t', 294, 'type', 'goal', 'team', side, 'player', p, 'text', 'Super-sub ' || p || ' heads it in for {' || side || '}!'); end if;
  qs := qs || jsonb_build_object('text', 'Final minutes! Will there be a late goal?', 'open', 276, 'res', case when hit then 294 else 314 end, 'answer', case when hit then 'Y' else 'N' end,
    'opts', jsonb_build_array(_opt('Y', 'YES', 60), _opt('N', 'NO', 30)));

  -- the next yellow card
  x := random(); k := case when x < 0.36 then 'H' when x < 0.72 then 'A' else 'N' end;
  if k <> 'N' then ev := ev || jsonb_build_object('t', 118, 'type', 'card', 'team', k, 'text', 'Yellow card for ' || (case k when 'H' then hp else ap end)[2] || ' ({' || k || '}) after a late tackle.'); end if;
  qs := qs || jsonb_build_object('text', 'Who gets the next yellow card?', 'open', 100, 'res', case when k = 'N' then 134 else 118 end, 'answer', k,
    'opts', jsonb_build_array(_opt('H', '{H}', 30), _opt('A', '{A}', 30), _opt('N', 'NOBODY BEFORE HT', 40)));

  -- first goal of the second half
  select e ->> 'team', (e ->> 't')::int into first2, first2t from jsonb_array_elements(ev) e where e ->> 'type' = 'goal' and (e ->> 't')::int > 155 order by 2 limit 1;
  qs := qs || jsonb_build_object('text', 'Half-time! Who scores first in the second half?', 'open', 137, 'res', coalesce(first2t, 316), 'answer', coalesce(first2, 'N'),
    'opts', jsonb_build_array(_opt('H', '{H}', 40), _opt('A', '{A}', 40), _opt('N', 'NO GOAL', 60)));

  select count(*) filter (where e ->> 'team' = 'H'), count(*) filter (where e ->> 'team' = 'A') into h, a
    from jsonb_array_elements(ev) e where e ->> 'type' = 'goal' and (e ->> 't')::int < 135;
  ev := ev || jsonb_build_object('t', 135, 'type', 'whistle', 'text', 'Half-time. ' || h || '–' || a || '.');
  ev := ev || jsonb_build_object('t', 155, 'type', 'whistle', 'text', 'The second half is underway.');
  ev := ev || jsonb_build_object('t', 162, 'type', 'sub', 'team', 'A', 'text', 'Substitution {A}: ' || ap[6] || ' comes on.');
  ev := ev || jsonb_build_object('t', 232, 'type', 'sub', 'team', 'H', 'text', 'Substitution {H}: ' || hp[6] || ' comes on.');
  ev := ev || jsonb_build_object('t', 270, 'type', 'info', 'text', '85 minutes played.');
  ev := ev || jsonb_build_object('t', 305, 'type', 'info', 'text', '4 minutes of added time.');
  select count(*) filter (where e ->> 'team' = 'H'), count(*) filter (where e ->> 'team' = 'A') into h, a
    from jsonb_array_elements(ev) e where e ->> 'type' = 'goal';
  ev := ev || jsonb_build_object('t', 320, 'type', 'whistle', 'text', 'FULL TIME! ' || case when h > a then '{H} win it.' when a > h then '{A} win it.' else 'It ends level.' end);

  return jsonb_build_object('end', 323,
    'events', (select jsonb_agg(e order by (e ->> 't')::int) from jsonb_array_elements(ev) e),
    'questions', (select jsonb_agg(q || jsonb_build_object('close', (q ->> 'open')::int + 15) order by (q ->> 'open')::int) from jsonb_array_elements(qs) q));
end $$;

-- Host starts the match for everyone in the lobby.
create or replace function public.start_match(p_lobby uuid)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); l record; v_match bigint; s jsonb; q jsonb; v_id bigint; v_q jsonb := '[]'; r record;
begin
  select * into l from lobbies where id = p_lobby for update;
  if l.id is null or l.host_id <> me then raise exception 'Only the host can kick off'; end if;
  if l.phase <> 'waiting' then raise exception 'The match has already started'; end if;
  if (select count(*) from lobby_picks where lobby_id = l.id and user_id = me) < (select count(*) from pick_questions) then
    raise exception 'Make your picks first';
  end if;
  for r in update lobby_players lp set status = 'declined' from profiles p where lp.lobby_id = l.id and lp.status = 'invited' and p.id = lp.user_id returning p.username loop
    insert into lobby_messages (lobby_id, kind, body) values (l.id, 'system', r.username || ' missed the kick-off');
  end loop;

  s := public._demo_script();
  insert into matches (league_id, home_id, away_id, kickoff_at, venue, demo_of)
    select league_id, home_id, away_id, now(), venue, id from matches where id = l.match_id returning id into v_match;
  for q in select * from jsonb_array_elements(s -> 'questions') loop
    insert into live_questions (match_id, text, options, open_sec, close_sec, opens_at, closes_at)
      values (v_match, q ->> 'text', q -> 'opts', (q ->> 'open')::int, (q ->> 'close')::int,
              now() + make_interval(secs => (q ->> 'open')::int), now() + make_interval(secs => (q ->> 'close')::int)) returning id into v_id;
    v_q := v_q || (q || jsonb_build_object('id', v_id));
  end loop;
  insert into demo_games (match_id, script) values (v_match, jsonb_set(s, '{questions}', v_q));
  update lobbies set match_id = v_match where id = l.id;
  insert into lobby_messages (lobby_id, kind, body) values (l.id, 'system', 'Kick-off! Live questions will pop up during the match. Good luck!');
  update matches set status = 'live', minute = 0 where id = v_match;   -- the trigger moves the lobby to live
end $$;

-- Write everything that is due by now: events, goals, question results, and the final whistle.
-- Called whenever someone in the lobby asks for its state, so no separate server process is needed.
create or replace function public._tick(p_match bigint)
returns void language plpgsql security definer set search_path = public as $$
declare g record; t double precision; e jsonb; q jsonb; n integer := 0; v_next double precision;
begin
  if not exists (select 1 from demo_games where match_id = p_match and not finished and next_at <= now()) then return; end if;
  select * into g from demo_games where match_id = p_match and not finished and next_at <= now() for update skip locked;
  if g.match_id is null then return; end if;
  t := extract(epoch from now() - g.started_at);

  for e in select x from jsonb_array_elements(g.script -> 'events') with ordinality y (x, i) where i > g.done and (x ->> 't')::int <= t order by i loop
    insert into match_events (match_id, minute, sec, kind, type, team_id, player, detail)
      select p_match, least(94, round((e ->> 't')::int * 94 / 320.0)), (e ->> 't')::int, e ->> 'type',
             (case e ->> 'type' when 'goal' then 'goal' when 'card' then 'yellow' when 'corner' then 'corner' when 'freekick' then 'free_kick' when 'var' then 'var'
                                when 'sub' then 'substitution' when 'pen' then 'penalty_awarded' else 'other' end)::match_event_type,
             case e ->> 'team' when 'H' then m.home_id when 'A' then m.away_id end, e ->> 'player', e ->> 'text' from matches m where m.id = p_match;
    if e ->> 'type' = 'goal' then
      update matches set home_score = home_score + (e ->> 'team' = 'H')::int, away_score = away_score + (e ->> 'team' = 'A')::int where id = p_match;
    end if;
    n := n + 1;
  end loop;

  for q in select x from jsonb_array_elements(g.script -> 'questions') x where (x ->> 'res')::int <= t order by (x ->> 'res')::int, (x ->> 'open')::int loop
    update live_questions set res_sec = (q ->> 'res')::int where id = (q ->> 'id')::bigint and res_sec is null;
    if found then perform public.resolve_question((q ->> 'id')::bigint, q ->> 'answer'); end if;
  end loop;

  select min(v) into v_next from (
    select (x ->> 't')::int v from jsonb_array_elements(g.script -> 'events') x
    union all select (x ->> 'res')::int from jsonb_array_elements(g.script -> 'questions') x
    union all select (g.script ->> 'end')::int) z where v > t;
  update demo_games set done = done + n, next_at = started_at + make_interval(secs => coalesce(v_next, 1e6)), finished = (v_next is null) where match_id = p_match;
  if v_next is null then update matches set status = 'finished', minute = 94 where id = p_match; end if;  -- the trigger scores the picks and pays the pot
end $$;

-- ---------------------------------------------------------------- changes to the lobby and scoring functions

-- Not tied to the kick-off time any more: a lobby is open until its match starts.
create or replace function public.join_lobby(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); l record; v_count integer;
begin
  select lb.* into l from lobbies lb where lb.code = upper(trim(p_code)) and lb.phase = 'waiting' for update;
  if l.id is null then raise exception 'No open lobby with this code'; end if;
  if exists (select 1 from lobby_players where lobby_id = l.id and user_id = me and status = 'joined') then return l.id; end if;
  if exists (select 1 from lobby_players lp join lobbies x on x.id = lp.lobby_id
             where lp.user_id = me and lp.status = 'joined' and x.phase in ('waiting', 'live')) then
    raise exception 'Leave your current lobby first';
  end if;
  select count(*) into v_count from lobby_players where lobby_id = l.id and status = 'joined';
  if v_count >= l.max_players then raise exception 'This lobby is full'; end if;
  perform public._add_coins(me, -l.stake, 'lobby_entry', l.id::text);
  update lobby_players set closed_at = now() where user_id = me and closed_at is null and lobby_id <> l.id;
  insert into lobby_players (lobby_id, user_id, status, paid, joined_at) values (l.id, me, 'joined', l.stake, now())
    on conflict (lobby_id, user_id) do update set status = 'joined', paid = l.stake, joined_at = now(), closed_at = null;
  insert into lobby_messages (lobby_id, kind, body) select l.id, 'system', username || ' joined the lobby · +' || l.stake || ' to the pot' from profiles where id = me;
  delete from notifications where user_id = me and type = 'lobby_invite' and data ->> 'lobby_id' = l.id::text;
  if l.stake = 1000 then update user_stats set high_roller = high_roller + 1 where user_id = me; end if;
  if v_count + 1 = l.max_players then
    update user_stats set full_house = full_house + 1
      where user_id in (select user_id from lobby_players where lobby_id = l.id and status = 'joined');
  end if;
  return l.id;
end $$;

-- Invite friends to a lobby you are in. A declined or empty seat can be used again.
create or replace function public.invite_friends(p_lobby uuid, p_friends uuid[])
returns integer language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); l record; f uuid; n integer := 0;
begin
  select * into l from lobbies where id = p_lobby and phase = 'waiting' for update;
  if l.id is null or not exists (select 1 from lobby_players where lobby_id = p_lobby and user_id = me and status = 'joined') then
    raise exception 'You are not in this lobby';
  end if;
  foreach f in array coalesce(p_friends, '{}') loop
    continue when f = me or not public.are_friends(me, f);
    continue when exists (select 1 from lobby_players where lobby_id = l.id and user_id = f and status in ('invited', 'joined'));
    if (select count(*) from lobby_players where lobby_id = l.id and status in ('invited', 'joined')) >= l.max_players then raise exception 'The lobby is full'; end if;
    insert into lobby_players (lobby_id, user_id, status, invited_by) values (l.id, f, 'invited', me)
      on conflict (lobby_id, user_id) do update set status = 'invited', invited_by = me;
    delete from notifications where user_id = f and type = 'lobby_invite' and data ->> 'lobby_id' = l.id::text;
    insert into notifications (user_id, type, title, body, data)
      select f, 'lobby_invite', p.username || ' invited you to a lobby', h.name || ' vs ' || a.name || ' · ' || l.stake || ' coins · #' || l.code,
             jsonb_build_object('lobby_id', l.id, 'code', l.code)
      from profiles p, matches m join teams h on h.id = m.home_id join teams a on a.id = m.away_id where p.id = me and m.id = l.match_id;
    n := n + 1;
  end loop;
  update user_stats set invites = invites + n where user_id = me;
  return n;
end $$;

create or replace function public.create_lobby(p_match bigint, p_stake integer, p_friends uuid[] default '{}', p_type public.lobby_type default 'private')
returns table (lobby_id uuid, code text)
language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); v_lobby uuid; v_code text;
begin
  if not exists (select 1 from matches where id = p_match and demo_of is null and status = 'scheduled' and kickoff_at > now()) then
    raise exception 'This match has already started';
  end if;
  perform 1 from profiles where id = me for update;  -- one lobby at a time, also with a double tap
  if exists (select 1 from lobby_players lp join lobbies l on l.id = lp.lobby_id
             where lp.user_id = me and lp.status = 'joined' and l.phase in ('waiting', 'live')) then
    raise exception 'Leave your current lobby first';
  end if;
  if coalesce(array_length(p_friends, 1), 0) > 5 then raise exception 'A lobby has room for 5 friends'; end if;
  v_code := public._new_code();
  insert into lobbies (code, match_id, host_id, stake, type) values (v_code, p_match, me, p_stake, p_type) returning id into v_lobby;
  perform public._add_coins(me, -p_stake, 'lobby_entry', v_lobby::text);
  update lobby_players lp set closed_at = now() where lp.user_id = me and lp.closed_at is null;
  insert into lobby_players (lobby_id, user_id, status, paid, joined_at) values (v_lobby, me, 'joined', p_stake, now());
  insert into lobby_messages (lobby_id, kind, body) values (v_lobby, 'system', 'Lobby created. Share the code with your crew!');
  perform public.invite_friends(v_lobby, p_friends);
  update user_stats set hosted = hosted + 1, high_roller = high_roller + (p_stake = 1000)::int where user_id = me;
  perform public._add_xp(me, 25);
  return query select v_lobby, v_code;
end $$;

-- All five picks at once: {"winner":"H","first":"H","btts":"Y","ou":"O","score":"2-1"}
create or replace function public.submit_picks(p_lobby uuid, p_picks jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare k text; v text; v_first boolean;
begin
  v_first := not exists (select 1 from lobby_picks where lobby_id = p_lobby and user_id = public._me());
  for k, v in select * from jsonb_each_text(p_picks) loop perform public.submit_pick(p_lobby, k, v); end loop;
  if v_first then
    insert into lobby_messages (lobby_id, kind, body) select p_lobby, 'system', username || ' locked in their picks' from profiles where id = public._me();
  end if;
end $$;

create or replace function public.submit_pick(p_lobby uuid, p_pick text, p_answer text)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); q record;
begin
  if not exists (select 1 from lobby_players lp join lobbies l on l.id = lp.lobby_id
                 where lp.lobby_id = p_lobby and lp.user_id = me and lp.status = 'joined' and l.phase = 'waiting') then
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

-- 2 seconds of grace for a slow connection. Nobody sees other answers before that is over.
create or replace function public.answer_question(p_lobby uuid, p_question bigint, p_answer text, p_booster text default null)
returns void language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); q record;
begin
  select lq.* into q from live_questions lq join lobbies l on l.match_id = lq.match_id
    where lq.id = p_question and l.id = p_lobby and l.phase = 'live';
  if q.id is null or now() < q.opens_at then raise exception 'No such question in this match'; end if;
  if now() > q.closes_at + interval '2 seconds' or q.resolved_at is not null then raise exception 'This question is closed'; end if;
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
alter policy "own answers, others after close" on public.live_answers
  using (user_id = auth.uid() or (public.is_lobby_member(lobby_id)
         and exists (select 1 from live_questions q where q.id = question_id and q.closes_at + interval '2 seconds' <= now())));

-- Peek: one booster per question; after that lobby_state() shows the crew's answers to this question.
create or replace function public.peek_answers(p_lobby uuid, p_question bigint)
returns table (user_id uuid, answer text)
language plpgsql security definer set search_path = public as $$
declare me uuid := public._me();
begin
  if not exists (select 1 from lobby_players lp join lobbies l on l.id = lp.lobby_id join live_questions q on q.match_id = l.match_id
                 where lp.lobby_id = p_lobby and lp.user_id = me and lp.status = 'joined' and q.id = p_question and now() between q.opens_at and q.closes_at) then
    raise exception 'This question is closed';
  end if;
  insert into live_peeks values (p_lobby, me, p_question) on conflict do nothing;
  if found then
    update user_boosters ub set quantity = ub.quantity - 1 where ub.user_id = me and ub.booster_id = 'peek' and ub.quantity > 0;
    if not found then raise exception 'You have no Peek left'; end if;
  end if;
  return query select a.user_id, a.answer from live_answers a
    where a.lobby_id = p_lobby and a.question_id = p_question and a.user_id <> me;
end $$;

-- Same arithmetic as the app: multiply first, round once, and Double Down can take you below zero.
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
      v_pts := round(v_pts * case when v_combo >= 3 then 2 when v_combo = 2 then 1.5 else 1 end * case when a.booster_id = 'dd' then 2 else 1 end);
      update user_stats set correct = correct + 1 where user_id = lp.user_id;
    else
      v_combo := case when a.booster_id = 'shield' then lp.combo else 0 end;
      v_pts := case when a.booster_id = 'dd' then -v_pts else 0 end;
    end if;
    update live_answers set correct = v_ok, points = v_pts where lobby_id = a.lobby_id and user_id = a.user_id and question_id = q.id;
    update lobby_players set combo = v_combo, points = points + v_pts where lobby_id = lp.lobby_id and user_id = lp.user_id;
  end loop;
end $$;

-- Ties go to the player with more right live answers, then to who joined first. XP as in LEVELS.matchXP:
-- 40 for playing, 15 per right live answer and 100/60/30 for the podium. A match alone is not a win.
create or replace function public.settle_lobby(p_lobby uuid)
returns void language plpgsql security definer set search_path = public as $$
declare l record; p record; v_pot integer; v_n integer; v_rank integer := 0; v_prize integer; v_split numeric[]; v_win boolean;
begin
  select * into l from lobbies where id = p_lobby for update;
  if l.id is null or l.phase <> 'live' then return; end if;
  select coalesce(sum(paid), 0) into v_pot from lobby_players where lobby_id = l.id and status in ('joined', 'left');
  select count(*) into v_n from lobby_players where lobby_id = l.id and status = 'joined';
  v_split := case when v_n >= 3 then array[0.6, 0.3, 0.1] else array[1.0] end;
  for p in select lp.*, (select count(*) from live_answers la where la.lobby_id = l.id and la.user_id = lp.user_id and la.correct) as right_answers
           from lobby_players lp where lp.lobby_id = l.id and lp.status = 'joined' order by lp.points desc, right_answers desc, lp.joined_at loop
    v_rank := v_rank + 1; v_win := v_rank = 1 and v_n >= 2;
    v_prize := case when v_rank <= array_length(v_split, 1) then floor(v_pot * v_split[v_rank]) else 0 end;
    update lobby_players set rank = v_rank, prize = v_prize where lobby_id = l.id and user_id = p.user_id;
    if v_prize > 0 then
      perform public._add_coins(p.user_id, v_prize, 'lobby_prize', l.id::text);
      insert into notifications (user_id, type, title, body, data)
        values (p.user_id, 'prize', 'You finished #' || v_rank, '+' || v_prize || ' coins from lobby #' || l.code, jsonb_build_object('lobby_id', l.id));
    end if;
    perform public._add_xp(p.user_id, 40 + 15 * p.right_answers::int
      + case when v_n >= 3 then coalesce((array[100, 60, 30])[v_rank], 0) when v_win then 100 else 0 end);
    update user_stats set matches = matches + 1, wins = wins + v_win::int,
      current_streak = case when v_win then current_streak + 1 when v_n >= 2 then 0 else current_streak end,
      best_streak = greatest(best_streak, case when v_win then current_streak + 1 else 0 end)
      where user_id = p.user_id;
  end loop;
  update lobbies set phase = 'final', settled_at = now() where id = l.id;
end $$;

-- Done with the final screen.
create or replace function public.close_lobby(p_lobby uuid)
returns void language sql security definer set search_path = public as $$
  update lobby_players lp set closed_at = now() from lobbies l
    where l.id = p_lobby and l.phase = 'final' and lp.lobby_id = l.id and lp.user_id = public._me();
$$;

-- ================================================================ 6. what the screens show

-- A lobby before you join it (you have the code).
create or replace function public.preview_lobby(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare l record;
begin
  perform public._me();
  select * into l from lobbies where code = upper(btrim(p_code)) and phase = 'waiting';
  if l.id is null then return null; end if;
  return jsonb_build_object('id', l.id, 'code', l.code, 'stake', l.stake,
    'host', (select username from profiles where id = l.host_id),
    'match', (select public._match_json(m) from matches m where m.id = l.match_id),
    'players', (select jsonb_agg(jsonb_build_object('name', p.username, 'animal', p.animal) order by p.id <> l.host_id, lp.joined_at)
                from lobby_players lp join profiles p on p.id = lp.user_id where lp.lobby_id = l.id and lp.status = 'joined'),
    'joining', (select coalesce(jsonb_agg(jsonb_build_object('name', p.username, 'animal', p.animal)), '[]')
                from lobby_players lp join profiles p on p.id = lp.user_id where lp.lobby_id = l.id and lp.status = 'invited' and p.id <> auth.uid()));
end $$;

-- The lobby you are in now (or null), with everything you are allowed to see at this moment.
create or replace function public.lobby_state()
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); v_id uuid; l record; m matches; g record; v_t double precision; v_open boolean; v_known jsonb := '{}'; v_first text;
begin
  select lb.id into v_id from lobby_players lp join lobbies lb on lb.id = lp.lobby_id
    where lp.user_id = me and lp.status = 'joined' and lp.closed_at is null and lb.phase in ('waiting', 'live', 'final')
    order by lb.phase = 'final', lb.created_at desc limit 1;
  if v_id is null then return null; end if;
  perform public._tick((select match_id from lobbies where id = v_id));
  select * into l from lobbies where id = v_id;
  select * into m from matches where id = l.match_id;
  select * into g from demo_games where match_id = m.id;
  v_open := l.phase = 'waiting';
  v_t := case when g.match_id is null then 0 else least(extract(epoch from now() - g.started_at), 10000) end;

  if not v_open then  -- pre-match picks that are already decided
    select case when team_id = m.home_id then 'H' else 'A' end into v_first from match_events where match_id = m.id and type = 'goal' order by minute, id limit 1;
    if v_first is not null then v_known := v_known || jsonb_build_object('first', v_first); end if;
    if m.home_score > 0 and m.away_score > 0 then v_known := v_known || '{"btts":"Y"}'; end if;
    if m.home_score + m.away_score > 2 then v_known := v_known || '{"ou":"O"}'; end if;
    if m.status = 'finished' then
      v_known := '{"first":"N","btts":"N","ou":"U"}'::jsonb || v_known || jsonb_build_object('score', m.home_score || '-' || m.away_score,
        'winner', case when m.home_score > m.away_score then 'H' when m.home_score < m.away_score then 'A' else 'D' end);
    end if;
  end if;

  return jsonb_build_object('id', l.id, 'code', l.code, 'phase', l.phase, 'stake', l.stake, 'type', initcap(l.type::text), 'match', public._match_json(m),
    'pot', (select coalesce(sum(paid), 0) from lobby_players where lobby_id = l.id),
    'players', (select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.username, 'animal', p.animal, 'level', p.level, 'status', lp.status,
        'you', p.id = me, 'host', p.id = l.host_id, 'rank', lp.rank, 'prize', lp.prize, 'points', lp.points,
        'ready', exists (select 1 from lobby_picks k where k.lobby_id = l.id and k.user_id = p.id),
        'picks', case when p.id = me or not v_open then (select jsonb_object_agg(k.pick_id, k.answer) from lobby_picks k where k.lobby_id = l.id and k.user_id = p.id) end,
        'answered', (select coalesce(jsonb_agg(a.question_id::text), '[]') from live_answers a where a.lobby_id = l.id and a.user_id = p.id),
        'answers', (select coalesce(jsonb_object_agg(a.question_id, a.answer), '{}') from live_answers a join live_questions q on q.id = a.question_id
           where a.lobby_id = l.id and a.user_id = p.id and (p.id = me or q.closes_at + interval '2 seconds' <= now()
             or exists (select 1 from live_answers x where x.lobby_id = l.id and x.user_id = me and x.question_id = q.id)
             or exists (select 1 from live_peeks x where x.lobby_id = l.id and x.user_id = me and x.question_id = q.id))),
        'boost', (select coalesce(jsonb_object_agg(a.question_id, a.booster_id), '{}') from live_answers a join live_questions q on q.id = a.question_id
           where a.lobby_id = l.id and a.user_id = p.id and a.booster_id is not null and (p.id = me or q.resolved_at is not null))
      ) order by lp.status <> 'joined', lp.status <> 'invited', lp.joined_at, p.username)
      from lobby_players lp join profiles p on p.id = lp.user_id where lp.lobby_id = l.id and lp.status <> 'left'),
    'chat', (select coalesce(jsonb_agg(c order by (c ->> 'id')::bigint), '[]') from (
        select jsonb_build_object('id', x.id, 'kind', x.kind, 'text', x.body, 'from', p.username, 'animal', p.animal, 'you', coalesce(x.user_id = me, false)) c
        from lobby_messages x left join profiles p on p.id = x.user_id where x.lobby_id = l.id and (x.kind <> 'emote' or x.created_at > now() - interval '10 seconds') order by x.id desc limit 80) z),
    'game', case when g.match_id is not null then jsonb_build_object('t', v_t,
        'next', least(2, greatest(0, extract(epoch from g.next_at - now()))),
        'events', (select coalesce(jsonb_agg(jsonb_build_object('t', e.sec, 'type', e.kind, 'text', e.detail,
                    'team', case e.team_id when m.home_id then 'H' when m.away_id then 'A' end) order by e.sec, e.id), '[]') from match_events e where e.match_id = m.id),
        'questions', (select coalesce(jsonb_agg(jsonb_build_object('id', q.id::text, 'open', q.open_sec, 'close', q.close_sec, 'res', q.res_sec, 'text', q.text,
                    'opts', (select jsonb_agg(jsonb_build_array(o ->> 'key', o ->> 'label', (o ->> 'points')::int)) from jsonb_array_elements(q.options) o), 'answer', q.answer)
                    order by q.open_sec), '[]') from live_questions q where q.match_id = m.id and q.opens_at <= now()),
        'total', (select count(*) from live_questions q where q.match_id = m.id),
        'peeked', (select coalesce(jsonb_agg(question_id::text), '[]') from live_peeks where lobby_id = l.id and user_id = me),
        'picks', v_known) end);
end $$;

-- Everything about you. The app asks for it when you sign in, after every action, and every few seconds.
create or replace function public.app_state()
returns jsonb language plpgsql security definer set search_path = public as $$
declare me uuid := public._me(); p profiles;
begin
  update profiles set last_seen_at = now() where id = me and settings ->> 'online' is distinct from 'false' and last_seen_at < now() - interval '20 seconds';
  select * into p from profiles where id = me;
  if p.id is null then raise exception 'No such player'; end if;
  return jsonb_build_object(
    'id', me, 'name', p.username, 'guest', p.is_guest, 'coins', p.coins, 'xp', p.xp, 'code', p.friend_code, 'settings', p.settings,
    'animal', p.animal, 'hat', p.hat, 'eyes', p.eyes, 'extra', p.extra, 'country', p.country, 'team', p.favorite_team,
    'private', (select jsonb_build_object('phone', coalesce(phone, ''), 'birthday', coalesce(birthday::text, '')) from profile_private where id = me),
    'items', (select jsonb_agg(item_id order by acquired_at, item_id) from user_items where user_id = me),
    'boosters', (select jsonb_object_agg(booster_id, quantity) from user_boosters where user_id = me),
    'stats', (select to_jsonb(s) - 'user_id' from user_stats s where user_id = me),
    'claimed', (select coalesce(jsonb_agg(achievement_id), '[]') from user_achievements where user_id = me),
    'spun', exists (select 1 from wheel_spins where user_id = me and spun_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'),
    'day_ends', extract(epoch from (date_trunc('day', now() at time zone 'utc') + interval '1 day') at time zone 'utc'),
    'deal', (select jsonb_build_object('item', item_id, 'price', price) from daily_deal()),
    'friends', (select coalesce(jsonb_agg(x order by (x ->> 'online')::boolean desc, lower(x ->> 'name')), '[]') from (
        select jsonb_build_object('id', f.id, 'name', f.username, 'animal', f.animal, 'level', f.level, 'team', coalesce(t.name, ''),
          'online', f.last_seen_at > now() - interval '90 seconds' and f.settings ->> 'online' is distinct from 'false',
          'seen', case when f.settings ->> 'online' is distinct from 'false' then extract(epoch from now() - f.last_seen_at)::int end,
          'matches', s.matches, 'wins', s.wins, 'lobbies', s.hosted,
          'coins', (select coalesce(sum(prize), 0) from lobby_players where user_id = f.id),
          'form', (select coalesce(jsonb_agg(r), '[]') from (select case when lp.rank = 1 then 'W' when lp.prize > 0 then 'D' else 'L' end r
             from lobby_players lp join lobbies l on l.id = lp.lobby_id where lp.user_id = f.id and l.phase = 'final' and lp.rank is not null order by l.settled_at desc limit 5) z),
          'h2h', (select jsonb_build_array(count(*) filter (where a.rank < b.rank), count(*) filter (where a.rank > b.rank))
             from lobby_players a join lobby_players b on b.lobby_id = a.lobby_id where a.user_id = me and b.user_id = f.id and a.rank is not null and b.rank is not null)) x
        from friendships fr join profiles f on f.id = case when fr.requester_id = me then fr.addressee_id else fr.requester_id end
        join user_stats s on s.user_id = f.id left join teams t on t.id = f.favorite_team
        where me in (fr.requester_id, fr.addressee_id) and fr.status = 'accepted') y),
    'requests', (select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'name', f.username, 'animal', f.animal, 'level', f.level) order by fr.created_at desc), '[]')
        from friendships fr join profiles f on f.id = fr.requester_id where fr.addressee_id = me and fr.status = 'pending'),
    'sent', (select coalesce(jsonb_agg(f.username), '[]') from friendships fr join profiles f on f.id = fr.addressee_id where fr.requester_id = me and fr.status = 'pending'),
    -- People you shared a lobby with, then friends of friends.
    'suggested', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'animal', animal, 'why', why)), '[]') from (
        select f.username as name, f.animal, case when bool_or(c.played) then 'You played together' else count(*) || ' mutual friend' || case when count(*) > 1 then 's' else '' end end as why
        from (select b.user_id as id, true as played from lobby_players a join lobby_players b on b.lobby_id = a.lobby_id where a.user_id = me and a.status = 'joined' and b.status = 'joined'
              union all
              select case when y.requester_id = z.id then y.addressee_id else y.requester_id end, false
              from (select case when requester_id = me then addressee_id else requester_id end as id from friendships where me in (requester_id, addressee_id) and status = 'accepted') z
              join friendships y on z.id in (y.requester_id, y.addressee_id) and y.status = 'accepted') c
        join profiles f on f.id = c.id
        where f.id <> me and not exists (select 1 from friendships x where (x.requester_id = me and x.addressee_id = f.id and x.status = 'accepted') or (x.requester_id = f.id and x.addressee_id = me))
        group by f.id, f.username, f.animal order by bool_or(c.played) desc, count(*) desc limit 12) q),
    'notifications', (select coalesce(jsonb_agg(n order by (n ->> 'id')::bigint desc), '[]') from (
        select jsonb_build_object('id', id, 'type', type, 'title', title, 'body', body, 'data', data, 'read', read_at is not null, 'ago', extract(epoch from now() - created_at)::int) n
        from notifications where user_id = me order by id desc limit 15) w));
end $$;

create or replace function public.read_notifications()
returns void language sql security definer set search_path = public as $$
  update notifications set read_at = now() where user_id = public._me() and read_at is null;
$$;

-- ================================================================ who may call what
revoke execute on function
  public._date_or_null(text), public.handle_new_user(), public.name_free(text), public.update_profile(text, text, date, text, text), public.daily_deal(), public.on_message(),
  public.add_friend(text), public.answer_friend(uuid, boolean), public.find_players(text), public._ensure_fixtures(), public._match_json(public.matches), public.fixtures(),
  public._opt(text, text, integer), public._demo_script(), public.start_match(uuid), public._tick(bigint), public.invite_friends(uuid, uuid[]), public.submit_picks(uuid, jsonb),
  public.close_lobby(uuid), public.preview_lobby(text), public.lobby_state(), public.app_state(), public.read_notifications()
from public, anon, authenticated;
grant execute on function public.name_free(text), public.daily_deal() to anon, authenticated;
grant execute on function
  public.update_profile(text, text, date, text, text), public.add_friend(text), public.answer_friend(uuid, boolean), public.find_players(text), public.fixtures(),
  public.start_match(uuid), public.invite_friends(uuid, uuid[]), public.submit_picks(uuid, jsonb), public.close_lobby(uuid), public.preview_lobby(text),
  public.lobby_state(), public.app_state(), public.read_notifications()
to authenticated;
