-- End-to-end check of the database on a plain PostgreSQL (run after tests/supabase_stub.sql, the migrations and seed.sql):
--   psql -v ON_ERROR_STOP=1 -d <db> -f tests/game_flow.sql
-- Each block raises an error if something is wrong; the script ends with "ALL CHECKS PASSED".
\set ON_ERROR_STOP 1
\set A '''aaaaaaaa-0000-0000-0000-000000000001'''
\set B '''bbbbbbbb-0000-0000-0000-000000000002'''
\set C '''cccccccc-0000-0000-0000-000000000003'''

-- Helper for the checks (owned by the admin, callable by anyone in this test only).
create or replace function public.t_expect_error(p_sql text, p_like text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm not ilike '%' || p_like || '%' then raise exception 'expected error "%", got "%"', p_like, sqlerrm; end if;
    return;
  end;
  raise exception 'expected error "%" but it worked: %', p_like, p_sql;
end $$;
grant execute on function public.t_expect_error(text, text) to authenticated, anon;

-- 1. Sign up three players.
insert into auth.users (id, email, raw_user_meta_data) values
  (:A, 'or@example.com', '{"username":"CaptainOr","animal":"shark","team":"MTA"}'),
  (:B, 'maya@example.com', '{"username":"Maya","animal":"octopus"}'),
  (:C, 'tomer@example.com', '{}');
do $$ begin
  assert (select count(*) from profiles) = 3, 'three profiles';
  assert (select coins from profiles where username = 'CaptainOr') = 1750, 'starting coins';
  assert (select count(*) from user_items where user_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 6, 'six starter items';
  assert (select sum(quantity) from user_boosters where user_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 6, 'two of each booster';
  assert (select username from profiles where id = 'cccccccc-0000-0000-0000-000000000003') = 'tomer', 'name from email';
  assert (select favorite_team from profiles where username = 'CaptainOr') = 'MTA', 'team from sign-up';
end $$;

-- 2. Shop and coins, as player A.
update profiles set coins = 100 where username = 'CaptainOr';
set role authenticated;
select set_config('request.jwt.claim.sub', :A, false);
select t_expect_error($$select buy_item('crown')$$, 'Not enough coins');
select t_expect_error($$update profiles set coins = 99999 where id = auth.uid()$$, 'permission denied');
select t_expect_error($$insert into user_items values (auth.uid(), 'chain')$$, 'permission denied');
select t_expect_error($$select _add_coins(auth.uid(), 5000, 'admin')$$, 'permission denied');
select topup('mega');
select buy_item('crown');
select t_expect_error($$select buy_item('crown')$$, 'already own');
update profiles set hat = 'crown' where id = auth.uid();
select t_expect_error($$update profiles set extra = 'chain' where id = auth.uid()$$, 'do not own');
select buy_booster('peek', 2);
do $$ begin
  assert (select coins from profiles where id = auth.uid()) = 100 + 2600 - coalesce((select price from daily_deal() where item_id = 'crown'), 1500) - 160, 'balance after shop';
  assert (select count(*) from coin_transactions where user_id = auth.uid()) = 5, 'ledger rows';
  assert (select quantity from user_boosters where user_id = auth.uid() and booster_id = 'peek') = 4, 'peek bought';
end $$;
select topup('mega');  -- enough coins for the rest of the test

-- 3. Friends: A asks B and C, they accept.
insert into friendships (requester_id, addressee_id) values (auth.uid(), 'bbbbbbbb-0000-0000-0000-000000000002'),
                                                            (auth.uid(), 'cccccccc-0000-0000-0000-000000000003');
update friendships set status = 'accepted' where requester_id = auth.uid();  -- you cannot accept your own request
do $$ begin assert (select count(*) from friendships where status = 'accepted') = 0, 'A cannot accept own request'; end $$;
select set_config('request.jwt.claim.sub', :B, false);
update friendships set status = 'accepted', accepted_at = now() where addressee_id = auth.uid();
select set_config('request.jwt.claim.sub', :C, false);
update friendships set status = 'accepted', accepted_at = now() where addressee_id = auth.uid();
do $$ begin assert (select count(*) from friendships where status = 'accepted') = 1, 'C sees only their own friendship'; end $$;

-- 4. A creates a lobby on Liverpool - Man City and invites B; B and C join with the code.
select set_config('request.jwt.claim.sub', :A, false);
create temp table t_lobby as select * from create_lobby((select id from matches where home_id = 'LIV'), 100, array['bbbbbbbb-0000-0000-0000-000000000002'::uuid]);
grant select on t_lobby to authenticated;
select t_expect_error($$select create_lobby((select id from matches where home_id = 'ARS'), 100)$$, 'Leave your current lobby');
select submit_pick((select lobby_id from t_lobby), 'winner', 'H');
select submit_pick((select lobby_id from t_lobby), 'score', '2-1');
select t_expect_error($$select submit_pick((select lobby_id from t_lobby), 'score', 'two')$$, 'like 2-1');

select set_config('request.jwt.claim.sub', :B, false);
do $$ begin assert (select count(*) from notifications where type = 'lobby_invite') = 1, 'B got the invite'; end $$;
select join_lobby((select code from t_lobby));
select submit_pick((select lobby_id from t_lobby), 'winner', 'A');
do $$ begin assert (select count(*) from lobby_picks) = 1, 'B cannot see A''s picks before kick-off'; end $$;
insert into lobby_messages (lobby_id, user_id, kind, body) select lobby_id, auth.uid(), 'text', 'Ahoy!' from t_lobby;
select t_expect_error($$insert into lobby_messages (lobby_id, kind, body) select lobby_id, 'system', 'fake' from t_lobby$$, 'row-level security');

select set_config('request.jwt.claim.sub', :C, false);
select join_lobby(lower((select code from t_lobby)));
do $$ begin
  assert (select count(*) from lobby_players where status = 'joined') = 3, 'C sees three players';
  assert (select count(*) from coin_transactions) = 3, 'C sees only their own coins';
end $$;
select leave_lobby((select lobby_id from t_lobby));       -- leaves before kick-off: refunded
do $$ begin assert (select coins from profiles where id = auth.uid()) = 1750, 'C refunded'; end $$;
select join_lobby((select code from t_lobby));

-- 5. Kick-off. The data provider (admin) sets the match live and opens a question.
reset role;
update matches set status = 'live', minute = 22 where home_id = 'LIV';
do $$ begin assert (select phase from lobbies) = 'live', 'lobby went live'; end $$;
insert into live_questions (match_id, text, options, opens_at, closes_at)
  select id, 'PENALTY to Liverpool! Will Okafor score?', '[{"key":"Y","label":"YES","points":20},{"key":"N","label":"NO","points":60}]',
         now() - interval '1 second', now() + interval '15 seconds' from matches where home_id = 'LIV';

set role authenticated;
select set_config('request.jwt.claim.sub', :A, false);
select t_expect_error($$select submit_pick((select lobby_id from t_lobby), 'winner', 'D')$$, 'Picks are closed');
select answer_question((select lobby_id from t_lobby), (select max(id) from live_questions), 'Y', 'dd');
select t_expect_error($$select answer_question((select lobby_id from t_lobby), (select max(id) from live_questions), 'N')$$, 'already answered');
select set_config('request.jwt.claim.sub', :B, false);
do $$ begin assert (select count(*) from live_answers) = 0, 'B cannot see A''s answer while the question is open'; end $$;
select * from peek_answers((select lobby_id from t_lobby), (select max(id) from live_questions));
select answer_question((select lobby_id from t_lobby), (select max(id) from live_questions), 'N');
do $$ begin assert (select count(*) from lobby_picks) = 3, 'after kick-off picks are visible'; end $$;

-- 6. The penalty goes in; full time 2-1 with Liverpool scoring first.
reset role;
select resolve_question((select max(id) from live_questions), 'Y');
do $$ begin
  assert (select points from lobby_players where user_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 40, 'A: 20 x Double Down';
  assert (select points from lobby_players where user_id = 'bbbbbbbb-0000-0000-0000-000000000002') = 0, 'B wrong';
end $$;
insert into match_events (match_id, minute, type, team_id, player) select id, 23, 'penalty_goal', 'LIV', 'Okafor' from matches where home_id = 'LIV';
update matches set home_score = 2, away_score = 1, status = 'finished' where home_id = 'LIV';
do $$
declare a int; b int; c int;
begin
  assert (select phase from lobbies) = 'final', 'lobby settled';
  select prize into a from lobby_players where user_id = 'aaaaaaaa-0000-0000-0000-000000000001';
  select prize into b from lobby_players where user_id = 'bbbbbbbb-0000-0000-0000-000000000002';
  select prize into c from lobby_players where user_id = 'cccccccc-0000-0000-0000-000000000003';
  assert a = 180 and a + b + c = 300, format('pot 300 split 60/30/10, got %s/%s/%s', a, b, c);
  assert (select points from lobby_players where user_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 40 + 50 + 100, 'A picks scored';
  assert (select wins from user_stats where user_id = 'aaaaaaaa-0000-0000-0000-000000000001') = 1, 'A has a win';
  assert (select level from profiles where id = 'aaaaaaaa-0000-0000-0000-000000000001') = 2, 'A levelled up from XP';
end $$;
select settle_lobby((select lobby_id from t_lobby));  -- running it again changes nothing
do $$ begin assert (select count(*) from coin_transactions where reason = 'lobby_prize') = 3, 'paid once'; end $$;

-- 7. Wheel and achievements.
set role authenticated;
select set_config('request.jwt.claim.sub', :A, false);
select * from spin_wheel();
select t_expect_error($$select * from spin_wheel()$$, 'already spun today');
select claim_achievement('party_host');
select claim_achievement('first_win');
select t_expect_error($$select claim_achievement('first_win')$$, 'Already claimed');
select t_expect_error($$select claim_achievement('veteran')$$, 'Not unlocked');
select set_config('request.jwt.claim.sub', :B, false);
select t_expect_error($$select claim_achievement('first_win')$$, 'Not unlocked');
do $$ begin assert (select count(*) from user_stats) = 2, 'B sees own stats and friend A''s, not C''s'; end $$;

-- 8. Signed-out visitors see the fixtures but no players.
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin assert (select count(*) from matches) = 6, 'fixtures are public'; end $$;
select t_expect_error($$select * from profiles$$, 'permission denied');
select t_expect_error($$select topup('mega')$$, 'permission denied');

reset role;
drop function public.t_expect_error(text, text);
\echo ALL CHECKS PASSED
