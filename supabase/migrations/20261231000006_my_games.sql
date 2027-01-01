-- The "My games" window on Home: every finished lobby you played in, newest first, with the plain numbers.
-- A lobby you left before kick-off was refunded and does not count; one you left during the match does.
create or replace function public.my_games()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare me uuid := public._me();
begin
  return (
    with g as (
      select l.id, l.code, l.match_id, l.stake, l.settled_at, lp.status, lp.paid, lp.rank, lp.prize, lp.points
      from lobby_players lp join lobbies l on l.id = lp.lobby_id
      where lp.user_id = me and l.phase = 'final' and lp.paid > 0 and lp.status in ('joined', 'left'))
    select jsonb_build_object(
      'total', (select count(*) from g),
      'wins', (select count(*) from g where rank = 1 and (select count(*) from lobby_players x where x.lobby_id = g.id and x.status = 'joined') >= 2),
      'net', (select coalesce(sum(prize - paid), 0) from g),
      'games', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', r.id, 'code', r.code, 'at', extract(epoch from r.settled_at), 'league', m.league_id, 'home', m.home_id, 'away', m.away_id,
          'score', jsonb_build_array(m.home_score, m.away_score), 'left', r.status = 'left', 'rank', r.rank, 'points', r.points, 'entry', r.paid, 'prize', r.prize,
          'right', (select count(*) from live_answers a where a.lobby_id = r.id and a.user_id = me and a.correct),
          'questions', (select count(*) from live_questions q where q.match_id = r.match_id),
          'players', (select jsonb_agg(jsonb_build_object('name', p.username, 'animal', p.animal, 'points', x.points, 'rank', x.rank, 'left', x.status = 'left', 'you', p.id = me) order by x.rank nulls last, p.username)
                      from lobby_players x join profiles p on p.id = x.user_id where x.lobby_id = r.id and x.paid > 0 and x.status in ('joined', 'left'))
        ) order by r.settled_at desc), '[]')
        from (select * from g order by settled_at desc limit 50) r join matches m on m.id = r.match_id)));
end $$;

revoke execute on function public.my_games() from public, anon;
grant execute on function public.my_games() to authenticated;
