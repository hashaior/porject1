-- Sharko Matches: starting data (generated from js/data.js, js/profile.js, js/stats.js, js/game.js, js/wheel.js).

insert into public.leagues (id, name, country, color) values
  ('epl', 'Premier League', 'England', '#9b7bff'),
  ('laliga', 'La Liga', 'Spain', '#ff7a3d'),
  ('ligat', 'Ligat Ha''Al', 'Israel', '#35d07f'),
  ('seriea', 'Serie A', 'Italy', '#3d9bff'),
  ('bundes', 'Bundesliga', 'Germany', '#ff4d5a'),
  ('ucl', 'Champions League', 'Europe', '#4fd6e8');

insert into public.teams (id, name, color, text_color, stadium) values
  ('LIV', 'Liverpool', '#c8102e', '#fff', 'Anfield, Liverpool'),
  ('MCI', 'Man City', '#7ec3ee', '#fff', 'Etihad Stadium, Manchester'),
  ('ARS', 'Arsenal', '#ef0107', '#fff', 'Emirates Stadium, London'),
  ('CHE', 'Chelsea', '#034694', '#fff', 'Stamford Bridge, London'),
  ('MUN', 'Man United', '#da291c', '#fff', 'Old Trafford, Manchester'),
  ('TOT', 'Tottenham', '#f4f4f4', '#132257', 'Tottenham Hotspur Stadium, London'),
  ('NEW', 'Newcastle', '#2b2b2b', '#fff', 'St James'' Park, Newcastle'),
  ('AVL', 'Aston Villa', '#670e36', '#fff', 'Villa Park, Birmingham'),
  ('WHU', 'West Ham', '#7a263a', '#fff', 'London Stadium, London'),
  ('EVE', 'Everton', '#003399', '#fff', 'Goodison Park, Liverpool'),
  ('BHA', 'Brighton', '#0057b8', '#fff', 'Amex Stadium, Brighton'),
  ('CRY', 'Crystal Palace', '#1b458f', '#fff', 'Selhurst Park, London'),
  ('RMA', 'Real Madrid', '#f4f4f4', '#22336b', 'Santiago Bernabéu, Madrid'),
  ('BAR', 'Barcelona', '#8a2a6e', '#fff', 'Spotify Camp Nou, Barcelona'),
  ('ATM', 'Atlético', '#cb3524', '#fff', 'Metropolitano, Madrid'),
  ('SEV', 'Sevilla', '#f4f4f4', '#d81920', 'Sánchez-Pizjuán, Seville'),
  ('RSO', 'Real Sociedad', '#0067b1', '#fff', 'Anoeta, San Sebastián'),
  ('VIL', 'Villarreal', '#ffe667', '#5a4a00', 'La Cerámica, Villarreal'),
  ('MTA', 'Maccabi TA', '#f5c400', '#1a2a6c', 'Bloomfield, Tel Aviv'),
  ('HBS', 'H. Be''er Sheva', '#d71920', '#fff', 'Turner Stadium, Be''er Sheva'),
  ('MHA', 'Maccabi Haifa', '#00a650', '#fff', 'Sammy Ofer, Haifa'),
  ('HTA', 'Hapoel TA', '#e30613', '#fff', 'Bloomfield, Tel Aviv'),
  ('BEI', 'Beitar', '#f5d000', '#111', 'Teddy Stadium, Jerusalem'),
  ('HHA', 'Hapoel Haifa', '#c4161c', '#fff', 'Sammy Ofer, Haifa'),
  ('INT', 'Inter', '#0068a8', '#fff', 'San Siro, Milan'),
  ('MIL', 'Milan', '#fb090b', '#fff', 'San Siro, Milan'),
  ('JUV', 'Juventus', '#1b1b1b', '#fff', 'Allianz Stadium, Turin'),
  ('NAP', 'Napoli', '#12a0d7', '#fff', 'Diego Maradona, Naples'),
  ('ROM', 'Roma', '#8e1f2f', '#f5b400', 'Stadio Olimpico, Rome'),
  ('FCB', 'Bayern', '#dc052d', '#fff', 'Allianz Arena, Munich'),
  ('BVB', 'Dortmund', '#fde100', '#111', 'Signal Iduna Park, Dortmund'),
  ('B04', 'Leverkusen', '#e32221', '#111', 'BayArena, Leverkusen'),
  ('RBL', 'Leipzig', '#f4f4f4', '#dd0741', 'Red Bull Arena, Leipzig');

insert into public.league_teams (league_id, team_id) values
  ('epl', 'ARS'),
  ('epl', 'CHE'),
  ('epl', 'MUN'),
  ('epl', 'TOT'),
  ('epl', 'NEW'),
  ('epl', 'AVL'),
  ('epl', 'WHU'),
  ('epl', 'EVE'),
  ('epl', 'BHA'),
  ('epl', 'CRY'),
  ('epl', 'LIV'),
  ('epl', 'MCI'),
  ('laliga', 'ATM'),
  ('laliga', 'SEV'),
  ('laliga', 'RSO'),
  ('laliga', 'VIL'),
  ('laliga', 'RMA'),
  ('laliga', 'BAR'),
  ('ligat', 'MHA'),
  ('ligat', 'HTA'),
  ('ligat', 'BEI'),
  ('ligat', 'HHA'),
  ('ligat', 'MTA'),
  ('ligat', 'HBS'),
  ('seriea', 'INT'),
  ('seriea', 'MIL'),
  ('seriea', 'JUV'),
  ('seriea', 'NAP'),
  ('seriea', 'ROM'),
  ('bundes', 'FCB'),
  ('bundes', 'BVB'),
  ('bundes', 'B04'),
  ('bundes', 'RBL'),
  ('ucl', 'RMA'),
  ('ucl', 'MCI'),
  ('ucl', 'INT'),
  ('ucl', 'FCB'),
  ('ucl', 'BAR'),
  ('ucl', 'LIV'),
  ('ucl', 'ARS'),
  ('ucl', 'JUV');

-- Wardrobe. The six starter items are free and every new player gets them.
insert into public.items (id, name, slot, rarity, price, is_starter, for_sale) values
  ('pirate',   'Pirate Hat',     'hat',   'epic',      0,    true,  false),
  ('wizard',   'Wizard Hat',     'hat',   'epic',      0,    true,  false),
  ('beanie',   'Red Beanie',     'hat',   'common',    0,    true,  false),
  ('goggles',  'Diving Goggles', 'eyes',  'rare',      0,    true,  false),
  ('shades',   'Star Shades',    'eyes',  'rare',      0,    true,  false),
  ('monocle',  'Golden Monocle', 'eyes',  'legendary', 0,    true,  false),
  ('crown',    'Royal Crown',    'hat',   'legendary', 1500, false, true),
  ('viking',   'Viking Helmet',  'hat',   'epic',      900,  false, true),
  ('eyepatch', 'Pirate Patch',   'eyes',  'rare',      350,  false, true),
  ('hearts',   'Heart Shades',   'eyes',  'rare',      500,  false, true),
  ('scarf',    'Fan Scarf',      'extra', 'common',    400,  false, true),
  ('chain',    'Gold Chain',     'extra', 'epic',      1200, false, true);

insert into public.boosters (id, name, short, description, price) values
  ('dd',     'Double Down', '×2',   'Double points if you are right, lose them if you are wrong', 150),
  ('shield', 'Shield',      'SAFE', 'A wrong answer won''t break your combo',                       100),
  ('peek',   'Peek',        'PEEK', 'See how your crew answered before you choose',                 80);

insert into public.achievements (id, name, description, stat, target, reward) values
  ('first_win',   'First Win',    'Win your first party',             'wins',        1,    100),
  ('party_host',  'Party Host',   'Host a lobby',                     'hosted',      1,    100),
  ('streak5',     '5 Win Streak', 'Win 5 parties in a row',           'best_streak', 5,    250),
  ('collector',   'Collector',    'Own 10 wardrobe items',            'owned_items', 10,   250),
  ('lucky',       'Lucky Spin',   'Spin the Lucky Wheel',             'spins',       1,    50),
  ('jackpot',     'Jackpot!',     'Hit 500 on the Lucky Wheel',       'wheel_best',  500,  300),
  ('crew',        'Crew Builder', 'Invite 10 friends to lobbies',     'invites',     10,   150),
  ('chatter',     'Chatterbox',   'Send 20 lobby chat messages',      'chats',       20,   100),
  ('full_house',  'Full House',   'Fill a lobby with 6 players',      'full_house',  1,    200),
  ('high_roller', 'High Roller',  'Play a lobby with a 1,000 entry',  'high_roller', 1,    200),
  ('spender',     'Big Spender',  'Spend 2,000 coins in the Market',  'coins_spent', 2000, 200),
  ('veteran',     'Veteran',      'Play 60 matches this season',      'matches',     60,   300);

insert into public.coin_packs (id, name, coins, price_cents, tag) values
  ('small',     'Small Chest',     500,  499,  ''),
  ('treasure',  'Treasure Chest',  1200, 999,  '+20%'),
  ('mega',      'Mega Chest',      2600, 1999, '+30%'),
  ('legendary', 'Legendary Hoard', 7000, 4999, 'BEST');

insert into public.wheel_slices (id, coins, label, weight) values
  (0, 50, null, 22), (1, 0, 'NO LUCK', 16), (2, 100, null, 14), (3, 0, 'SO CLOSE', 16),
  (4, 25, null, 22), (5, 250, null, 6), (6, 0, 'NO LUCK', 16), (7, 500, 'JACKPOT', 2);

insert into public.pick_questions (id, position, text, points, kind, options) values
  ('winner', 1, 'Who wins the match?',             50,  'choice', '[{"key":"H","label":"{H}"},{"key":"D","label":"DRAW"},{"key":"A","label":"{A}"}]'),
  ('first',  2, 'Who scores first?',               40,  'choice', '[{"key":"H","label":"{H}"},{"key":"N","label":"NO GOALS"},{"key":"A","label":"{A}"}]'),
  ('btts',   3, 'Will both teams score?',          30,  'choice', '[{"key":"Y","label":"YES"},{"key":"N","label":"NO"}]'),
  ('ou',     4, 'Total goals: over or under 2.5?', 30,  'choice', '[{"key":"O","label":"OVER 2.5"},{"key":"U","label":"UNDER 2.5"}]'),
  ('score',  5, 'Exact final score',               100, 'score',  '[]');

-- A few demo matches over the next days, until real football data is connected.
insert into public.matches (league_id, home_id, away_id, kickoff_at, venue) values
  ('epl',    'LIV', 'MCI', date_trunc('day', now()) + interval '1 day 21 hours', 'Anfield, Liverpool'),
  ('epl',    'ARS', 'CHE', date_trunc('day', now()) + interval '1 day 18 hours 30 minutes', 'Emirates Stadium, London'),
  ('laliga', 'RMA', 'BAR', date_trunc('day', now()) + interval '2 days 22 hours', 'Santiago Bernabéu, Madrid'),
  ('ligat',  'MTA', 'HBS', date_trunc('day', now()) + interval '2 days 20 hours 30 minutes', 'Bloomfield, Tel Aviv'),
  ('seriea', 'INT', 'MIL', date_trunc('day', now()) + interval '3 days 20 hours 45 minutes', 'San Siro, Milan'),
  ('bundes', 'FCB', 'BVB', date_trunc('day', now()) + interval '3 days 19 hours 30 minutes', 'Allianz Arena, Munich');
