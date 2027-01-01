-- The app's calls: friends, invites, the shared demo match and the two state functions. Run after game_flow.sql.
\set ON_ERROR_STOP 1
create or replace function public.t_expect_error(p_sql text, p_like text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm not ilike '%' || p_like || '%' then raise exception 'expected error "%", got "%"', p_like, sqlerrm; end if;
    return;
  end;
  raise exception 'expected error "%" but it worked: %', p_like, p_sql;
end $$;
create or replace function public.t_as(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub', p::text, false) $$;
grant execute on function public.t_expect_error(text, text), public.t_as(uuid) to authenticated, anon;
\set H '''11111111-0000-0000-0000-000000000001'''
\set F '''22222222-0000-0000-0000-000000000002'''
\set G '''33333333-0000-0000-0000-000000000003'''

-- Sign-up: details, bonus, odd names and guests.
insert into auth.users (id, email, raw_user_meta_data) values
  (:H, 'host@example.com', '{"username":"Cap. Dana-1","animal":"crab","team":"LIV","birthday":"1999-05-20"}'),
  (:F, 'friend@example.com', '{"username":"cap. dana-1","animal":"dragon","team":"XXX","birthday":"nonsense"}'),
  (:G, null, '{}');
do $$ begin
  assert (select username || coins || favorite_team from profiles where id = '11111111-0000-0000-0000-000000000001') = 'Cap. Dana-11750LIV', 'account';
  assert (select birthday from profile_private where id = '11111111-0000-0000-0000-000000000001') = '1999-05-20', 'birthday';
  assert (select username like 'cap. dana-1_____' or username like 'cap. dana-%' from profiles where id = '22222222-0000-0000-0000-000000000002'), 'taken name gets digits';
  assert (select lower(username) <> 'cap. dana-1' from profiles where id = '22222222-0000-0000-0000-000000000002'), 'unique without case';
  assert (select username like 'Guest%' and is_guest and coins = 1250 from profiles where id = '33333333-0000-0000-0000-000000000003'), 'guest';
end $$;

set role anon;
do $$ begin assert not name_free('CAP. DANA-1') and name_free('Nobody Here'), 'name_free'; end $$;
select t_expect_error('select app_state()', 'permission denied');
select t_expect_error('select * from demo_games', 'permission denied');

set role authenticated;
select t_as(:F);
select update_profile('Maya B', '+972 50-000-0000', '2000-01-01', 'Israel', 'BAR');
select t_expect_error($$select update_profile('cap. dana-1', '', null, 'Israel', 'BAR')$$, 'taken');
select t_expect_error($$select update_profile('x', '', null, 'Israel', 'BAR')$$, '3 to 16');

-- Friends: by name and by code.
select t_as(:H);
select t_expect_error($$select add_friend('nobody')$$, 'No captain found');
select t_expect_error($$select add_friend('cap. dana-1')$$, 'That is you');
do $$ begin
  assert add_friend('maya b') ->> 'status' = 'pending', 'asked';
  assert add_friend('maya b') ->> 'status' = 'pending', 'asking twice is fine';
  assert (select relation from find_players('may') where name = 'Maya B') = 'pending', 'found';
end $$;
select t_as(:F);
do $$ declare s jsonb := app_state(); begin
  assert jsonb_array_length(s -> 'requests') = 1 and s -> 'notifications' -> 0 ->> 'type' = 'friend_request', 'request shows';
end $$;
select answer_friend(:H, true);
select t_as(:G);
do $$ declare c text; begin
  c := (select friend_code from profiles where id = '11111111-0000-0000-0000-000000000001');
  perform add_friend(c);
end $$;
select t_as(:H);
do $$ declare s jsonb; begin
  assert add_friend((select username from profiles where id = '33333333-0000-0000-0000-000000000003')) ->> 'status' = 'accepted', 'asking back accepts';
  s := app_state();
  assert jsonb_array_length(s -> 'friends') = 2, 'two friends';
  assert s ->> 'coins' = '1750' and jsonb_array_length(s -> 'items') = 6 and s -> 'deal' ->> 'item' is not null, 'state';
end $$;

-- Fixtures: the same list for everyone, no team twice on a day.
create temp table t_fx as select * from jsonb_array_elements(fixtures());
do $$ declare n int := (select count(*) from t_fx); begin
  assert n between 90 and 190, format('%s fixtures', n);
  assert n = jsonb_array_length(fixtures()), 'stable';
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from (select home_id t, split_part(external_id, ':', 2) d from matches where external_id like 'gen:%'
    union all select away_id, split_part(external_id, ':', 2) from matches where external_id like 'gen:%') x group by t, d having count(*) > 1), 'one match a day per team';
end $$;

-- A lobby with an invite.
set role authenticated;
select t_as(:H);
create temp table t_l as select * from create_lobby((select (value ->> 'id')::bigint from t_fx limit 1), 250, array[:F::uuid]);
grant select on t_l to authenticated;
select t_expect_error('select start_match((select lobby_id from t_l))', 'Make your picks');
select submit_picks((select lobby_id from t_l), '{"winner":"H","first":"H","btts":"Y","ou":"O","score":"2-1"}');
select t_expect_error($$select submit_picks((select lobby_id from t_l), '{"winner":"Z"}')$$, 'Not one of');
select t_as(:F);
do $$ declare c text := (select code from t_l); begin
  assert preview_lobby(c) ->> 'host' = 'Cap. Dana-1', 'preview';
  assert preview_lobby('ZZZZ') is null, 'no such lobby';
  perform join_lobby(c);
  assert lobby_state() ->> 'phase' = 'waiting' and jsonb_array_length(lobby_state() -> 'players') = 2, 'in the lobby';
  assert lobby_state() -> 'players' -> 0 ->> 'picks' is null and (lobby_state() -> 'players' -> 0 ->> 'ready')::boolean, 'picks are secret, ready is not';
end $$;
select t_expect_error('select start_match((select lobby_id from t_l))', 'Only the host');
select t_as(:G);
do $$ begin assert lobby_state() is null, 'G is not in a lobby'; end $$;
select t_as(:H);
select invite_friends((select lobby_id from t_l), array[:G::uuid]);
select start_match((select lobby_id from t_l));
do $$ declare s jsonb := lobby_state(); begin
  assert s ->> 'phase' = 'live' and (s -> 'game' ->> 't')::float < 2, 'live';
  assert jsonb_array_length(s -> 'game' -> 'questions') = 0 and (s -> 'game' ->> 'total')::int = 8, 'no question is out yet';
  assert (select count(*) from live_questions where open_sec is not null) = 0, 'future questions are hidden in the table too';
end $$;
select t_expect_error('select start_match((select lobby_id from t_l))', 'already started');

-- Jump to second 25 (first question open), then play on.
reset role;
create function public.t_jump(p int) returns void language plpgsql security definer as $$
declare g record; d interval; begin
  select dg.* into g from demo_games dg join lobbies l on l.match_id = dg.match_id where l.id = (select lobby_id from t_l);
  d := (now() - make_interval(secs => p)) - g.started_at;
  update demo_games set started_at = started_at + d, next_at = next_at + d where match_id = g.match_id;
  update live_questions set opens_at = opens_at + d, closes_at = closes_at + d where match_id = g.match_id;
end $$;
grant execute on function public.t_jump(int) to authenticated;
grant all on t_l to postgres;
set role authenticated;
select t_as(:H); select t_jump(25);
do $$ declare s jsonb := lobby_state(); q jsonb; begin
  q := s -> 'game' -> 'questions' -> 0;
  assert jsonb_array_length(s -> 'game' -> 'questions') = 1 and q ->> 'answer' is null and q ->> 'res' is null, 'one open question, no answer in it';
  perform answer_question((s ->> 'id')::uuid, (q ->> 'id')::bigint, 'Y', 'dd');
  assert lobby_state() -> 'players' -> 0 -> 'answers' ->> (q ->> 'id') = 'Y', 'my answer';
end $$;
select t_as(:F);
do $$ declare s jsonb := lobby_state(); q jsonb := s -> 'game' -> 'questions' -> 0; begin
  assert s -> 'players' -> 0 -> 'answered' = jsonb_build_array(q ->> 'id') and s -> 'players' -> 0 -> 'answers' = '{}', 'F sees that H answered, not what';
  perform * from peek_answers((s ->> 'id')::uuid, (q ->> 'id')::bigint);
  perform * from peek_answers((s ->> 'id')::uuid, (q ->> 'id')::bigint);
  assert lobby_state() -> 'players' -> 0 -> 'answers' ->> (q ->> 'id') = 'Y', 'after Peek F sees it';
  assert (app_state() -> 'boosters' ->> 'peek')::int = 1, 'one Peek used, not two';
  perform answer_question((s ->> 'id')::uuid, (q ->> 'id')::bigint, 'N');
end $$;
select t_jump(45);
select t_expect_error(format($$select answer_question('%s', %s, 'N')$$, (lobby_state() ->> 'id'), (lobby_state() -> 'game' -> 'questions' -> 0 ->> 'id')), 'closed');
do $$ declare s jsonb := lobby_state(); q jsonb := s -> 'game' -> 'questions' -> 0; h int; f int; begin
  assert q ->> 'answer' in ('Y', 'N') and (q ->> 'res')::int = 37, 'resolved';
  select (x ->> 'points')::int into h from jsonb_array_elements(s -> 'players') x where (x ->> 'host')::boolean;
  select (x ->> 'points')::int into f from jsonb_array_elements(s -> 'players') x where not (x ->> 'host')::boolean;
  assert (q ->> 'answer' = 'Y' and h > 0 and f = 0) or (q ->> 'answer' = 'N' and h < 0 and f > 0), format('points %s %s', h, f);
end $$;
select t_jump(400);
do $$ declare s jsonb := lobby_state(); n int; begin
  assert s ->> 'phase' = 'final', 'finished';
  assert jsonb_array_length(s -> 'game' -> 'questions') = 8 and not exists (select 1 from jsonb_array_elements(s -> 'game' -> 'questions') q where q ->> 'answer' is null), 'all resolved';
  assert (select count(*) from jsonb_object_keys(s -> 'game' -> 'picks')) = 5, 'all picks decided';
  select sum((x ->> 'prize')::int) into n from jsonb_array_elements(s -> 'players') x;
  assert n = 500 and (s ->> 'pot')::int = 500, 'winner takes the pot of two';
end $$;
select close_lobby((select lobby_id from t_l));
do $$ begin assert lobby_state() is null, 'closed for F'; end $$;
do $$ declare m jsonb := my_games(); g jsonb := my_games() -> 'games' -> 0; begin  -- "My games": one finished match, also after closing it
  assert (m ->> 'total')::int = jsonb_array_length(m -> 'games') and (m ->> 'total')::int >= 1, 'my games listed';
  assert (g ->> 'entry')::int = 250 and (g ->> 'questions')::int = 8 and jsonb_array_length(g -> 'players') = 2 and not (g ->> 'left')::boolean, format('my game %s', g);
  assert (g ->> 'rank')::int in (1, 2) and (g ->> 'prize')::int = case when (g ->> 'rank')::int = 1 then 500 else 0 end, 'place and prize';
end $$;
select t_as(:H);
do $$ declare s jsonb := app_state(); begin
  assert lobby_state() ->> 'phase' = 'final', 'still open for H';
  assert s -> 'friends' -> 0 -> 'h2h' <> '[0, 0]' or s -> 'friends' -> 1 -> 'h2h' <> '[0, 0]', 'head to head';
end $$;
select create_lobby((select (value ->> 'id')::bigint from t_fx offset 3 limit 1), 100);
do $$ begin assert lobby_state() ->> 'phase' = 'waiting', 'the new lobby replaces the old final screen'; end $$;
insert into lobby_messages (lobby_id, user_id, kind, body) select (lobby_state() ->> 'id')::uuid, auth.uid(), 'text', 'hi';
do $$ begin assert (app_state() -> 'stats' ->> 'chats')::int = 1, 'chat counted'; end $$;

-- 300 random scripts: valid times, answers among the options, results that fit the goals.
reset role;
do $$ declare s jsonb; q jsonb; i int; goals int; begin
  for i in 1 .. 300 loop
    s := _demo_script();
    assert jsonb_array_length(s -> 'questions') = 8, 'eight questions';
    for q in select * from jsonb_array_elements(s -> 'questions') loop
      assert (q ->> 'res')::int >= (q ->> 'close')::int + 2 and (q ->> 'res')::int < 320, format('times %s', q);
      assert exists (select 1 from jsonb_array_elements(q -> 'opts') o where o ->> 'key' = q ->> 'answer'), 'answer is an option';
    end loop;
    assert not exists (select 1 from jsonb_array_elements(s -> 'events') e where e ->> 'text' is null or e ->> 't' is null), 'events are complete';
  end loop;
end $$;
drop function public.t_expect_error(text, text), public.t_as(uuid), public.t_jump(int);
\echo ALL APP CHECKS PASSED
