-- Sharko Matches: tables.
-- Coins, XP, levels and stats belong to the server: the app reads them, but only the functions in
-- 20261231000003_functions.sql change them, so a player cannot give themselves coins from the browser.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- reference data (everyone can read)

create table public.leagues (
  id         text primary key,                 -- 'epl', 'laliga', 'ligat' ...
  name       text not null,
  country    text not null,
  color      text not null
);

create table public.teams (
  id         text primary key,                 -- 'LIV', 'MTA' ... (also the crest file name)
  name       text not null,
  color      text not null,
  text_color text not null,
  stadium    text not null
);

create table public.league_teams (
  league_id  text not null references public.leagues (id) on delete cascade,
  team_id    text not null references public.teams (id) on delete cascade,
  primary key (league_id, team_id)
);

create type public.match_status as enum ('scheduled', 'live', 'finished', 'postponed', 'cancelled');

create table public.matches (
  id          bigint generated always as identity primary key,
  external_id text unique,                       -- id at the football data provider, later
  league_id   text not null references public.leagues (id),
  home_id     text not null references public.teams (id),
  away_id     text not null references public.teams (id),
  kickoff_at  timestamptz not null,
  venue       text,
  status      public.match_status not null default 'scheduled',
  minute      smallint,
  home_score  smallint not null default 0 check (home_score >= 0),
  away_score  smallint not null default 0 check (away_score >= 0),
  half_time   text,                              -- e.g. '1-0'
  stats       jsonb not null default '{}'::jsonb, -- possession, shots ...
  check (home_id <> away_id)
);
create index matches_kickoff_idx on public.matches (kickoff_at);
create index matches_league_idx on public.matches (league_id, kickoff_at);

create type public.match_event_type as enum
  ('goal', 'own_goal', 'penalty_goal', 'penalty_miss', 'penalty_awarded', 'yellow', 'red', 'corner',
   'free_kick', 'var', 'substitution', 'half_time', 'full_time', 'other');

create table public.match_events (
  id          bigint generated always as identity primary key,
  match_id    bigint not null references public.matches (id) on delete cascade,
  minute      smallint not null,
  type        public.match_event_type not null,
  team_id     text references public.teams (id),
  player      text,
  detail      text,
  created_at  timestamptz not null default now()
);
create index match_events_match_idx on public.match_events (match_id, minute);

-- Wardrobe items (hats, eyes, extras). Starter items are free and given to every new player.
create type public.item_slot as enum ('hat', 'eyes', 'extra');
create type public.rarity as enum ('common', 'rare', 'epic', 'legendary');

create table public.items (
  id         text primary key,                  -- 'crown', 'pirate' ... (also the picture file name)
  name       text not null,
  slot       public.item_slot not null,
  rarity     public.rarity not null,
  price      integer not null default 0 check (price >= 0),
  is_starter boolean not null default false,
  for_sale   boolean not null default true
);

create table public.boosters (
  id          text primary key,                 -- 'dd', 'shield', 'peek'
  name        text not null,
  short       text not null,
  description text not null,
  price       integer not null check (price >= 0)
);

create table public.achievements (
  id          text primary key,
  name        text not null,
  description text not null,
  stat        text not null,                    -- column in user_stats, or 'owned_items'
  target      integer not null check (target > 0),
  reward      integer not null check (reward >= 0)
);

create table public.coin_packs (
  id          text primary key,
  name        text not null,
  coins       integer not null check (coins > 0),
  price_cents integer not null check (price_cents >= 0),
  tag         text not null default ''
);

create table public.wheel_slices (
  id     smallint primary key,                  -- position on the wheel, 0 = top
  coins  integer not null check (coins >= 0),
  label  text,
  weight integer not null check (weight > 0)
);

-- The five pre-match picks. options = [{"key":"H","label":"{H}"}, ...]; an exact score pick has kind 'score'.
create table public.pick_questions (
  id         text primary key,                  -- 'winner', 'first', 'btts', 'ou', 'score'
  position   smallint not null,
  text       text not null,
  points     integer not null check (points > 0),
  kind       text not null default 'choice' check (kind in ('choice', 'score')),
  options    jsonb not null default '[]'::jsonb
);

-- ---------------------------------------------------------------- players

create type public.animal as enum ('shark', 'octopus', 'turtle', 'crab', 'puffer');

-- Public part of a player: friends and lobby mates can see it.
create table public.profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  username       text not null unique check (username ~ '^[A-Za-z0-9_]{3,16}$'),
  animal         public.animal not null default 'shark',
  country        text,
  favorite_team  text references public.teams (id),
  hat            text references public.items (id),
  eyes           text references public.items (id),
  extra          text references public.items (id),
  coins          integer not null default 1250 check (coins >= 0),
  xp             integer not null default 0 check (xp >= 0),
  level          integer not null default 1 check (level >= 1),
  levels_paid    integer not null default 1,     -- highest level whose reward was paid
  friend_code    text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  settings       jsonb not null default
    '{"sound":true,"alerts":true,"reminders":true,"vibration":true,"online":true,"lang":"en"}'::jsonb,
  last_seen_at   timestamptz not null default now(),
  created_at     timestamptz not null default now()
);
create index profiles_username_lower_idx on public.profiles (lower(username));

-- Private part: only the player can see it.
create table public.profile_private (
  id        uuid primary key references public.profiles (id) on delete cascade,
  phone     text,
  birthday  date
);

create table public.user_items (
  user_id     uuid not null references public.profiles (id) on delete cascade,
  item_id     text not null references public.items (id),
  acquired_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

create table public.user_boosters (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  booster_id text not null references public.boosters (id),
  quantity   integer not null default 0 check (quantity >= 0),
  primary key (user_id, booster_id)
);

create table public.user_stats (
  user_id        uuid primary key references public.profiles (id) on delete cascade,
  matches        integer not null default 0,
  wins           integer not null default 0,
  hosted         integer not null default 0,
  current_streak integer not null default 0,
  best_streak    integer not null default 0,
  spins          integer not null default 0,
  wheel_best     integer not null default 0,
  invites        integer not null default 0,
  chats          integer not null default 0,
  full_house     integer not null default 0,
  high_roller    integer not null default 0,
  coins_spent    integer not null default 0,
  correct        integer not null default 0,
  answered       integer not null default 0
);

create table public.user_achievements (
  user_id        uuid not null references public.profiles (id) on delete cascade,
  achievement_id text not null references public.achievements (id),
  claimed_at     timestamptz not null default now(),
  primary key (user_id, achievement_id)
);

create type public.coin_reason as enum
  ('signup', 'topup', 'wheel', 'lobby_entry', 'lobby_refund', 'lobby_prize', 'item', 'booster',
   'achievement', 'level_up', 'admin');

-- Every change to a player's coins, so the balance can always be explained.
create table public.coin_transactions (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  amount     integer not null check (amount <> 0),
  balance    integer not null,                  -- balance after this change
  reason     public.coin_reason not null,
  ref        text,                              -- item id, lobby id, pack id ...
  created_at timestamptz not null default now()
);
create index coin_transactions_user_idx on public.coin_transactions (user_id, created_at desc);

create table public.wheel_spins (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  slice_id   smallint not null references public.wheel_slices (id),
  coins      integer not null,
  spun_at    timestamptz not null default now()
);
create index wheel_spins_user_idx on public.wheel_spins (user_id, spun_at desc);

create type public.friend_status as enum ('pending', 'accepted');

-- One row per pair: requester asks, addressee accepts.
create table public.friendships (
  requester_id uuid not null references public.profiles (id) on delete cascade,
  addressee_id uuid not null references public.profiles (id) on delete cascade,
  status       public.friend_status not null default 'pending',
  created_at   timestamptz not null default now(),
  accepted_at  timestamptz,
  primary key (requester_id, addressee_id),
  check (requester_id <> addressee_id)
);
create unique index friendships_pair_idx
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index friendships_addressee_idx on public.friendships (addressee_id);

create table public.notifications (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  type       text not null,                     -- 'lobby_invite', 'friend_request', 'live_question', 'prize' ...
  title      text not null,
  body       text not null default '',
  data       jsonb not null default '{}'::jsonb,
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- ---------------------------------------------------------------- lobbies and the live game

create type public.lobby_phase as enum ('waiting', 'live', 'final', 'cancelled');
create type public.lobby_type as enum ('private', 'public');

create table public.lobbies (
  id          uuid primary key default gen_random_uuid(),
  code        text not null,                    -- 4 letters, shared with friends (unique among open lobbies)
  match_id    bigint not null references public.matches (id),
  host_id     uuid not null references public.profiles (id),
  stake       integer not null check (stake in (100, 250, 500, 1000)),
  type        public.lobby_type not null default 'private',
  phase       public.lobby_phase not null default 'waiting',
  max_players smallint not null default 6 check (max_players between 2 and 6),
  created_at  timestamptz not null default now(),
  settled_at  timestamptz
);
create index lobbies_match_idx on public.lobbies (match_id);
create unique index lobbies_open_code_idx on public.lobbies (code) where phase in ('waiting', 'live');

create type public.seat_status as enum ('invited', 'joined', 'declined', 'left');

create table public.lobby_players (
  lobby_id   uuid not null references public.lobbies (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  status     public.seat_status not null default 'invited',
  paid       integer not null default 0,         -- entry actually taken, refunded if they leave before kick-off
  points     integer not null default 0,
  combo      integer not null default 0,         -- right answers in a row
  rank       smallint,
  prize      integer not null default 0,
  invited_by uuid references public.profiles (id),
  joined_at  timestamptz,
  primary key (lobby_id, user_id)
);
create index lobby_players_user_idx on public.lobby_players (user_id);

create table public.lobby_picks (
  lobby_id   uuid not null references public.lobbies (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  pick_id    text not null references public.pick_questions (id),
  answer     text not null check (length(answer) between 1 and 8),
  points     integer,                            -- set when the pick is resolved
  locked_at  timestamptz not null default now(),
  primary key (lobby_id, user_id, pick_id)
);

-- Live questions belong to the match, so every lobby on that match gets the same question at the same moment.
-- options = [{"key":"Y","label":"YES","points":20}, ...]. answer stays empty until the question is resolved.
create table public.live_questions (
  id          bigint generated always as identity primary key,
  match_id    bigint not null references public.matches (id) on delete cascade,
  event_id    bigint references public.match_events (id),
  text        text not null,
  options     jsonb not null,
  opens_at    timestamptz not null,
  closes_at   timestamptz not null,
  answer      text,
  resolved_at timestamptz,
  check (closes_at > opens_at)
);
create index live_questions_match_idx on public.live_questions (match_id, opens_at);

create table public.live_answers (
  lobby_id    uuid not null references public.lobbies (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  question_id bigint not null references public.live_questions (id) on delete cascade,
  answer      text not null,
  booster_id  text references public.boosters (id),
  answered_at timestamptz not null default now(),
  correct     boolean,
  points      integer,
  primary key (lobby_id, user_id, question_id)
);

create type public.message_kind as enum ('text', 'emote', 'system');

create table public.lobby_messages (
  id         bigint generated always as identity primary key,
  lobby_id   uuid not null references public.lobbies (id) on delete cascade,
  user_id    uuid references public.profiles (id) on delete set null,  -- empty for system messages
  kind       public.message_kind not null default 'text',
  body       text not null check (length(body) between 1 and 140),
  created_at timestamptz not null default now(),
  check (kind <> 'system' or user_id is null)  -- system messages have no author; a deleted player's messages stay
);
create index lobby_messages_lobby_idx on public.lobby_messages (lobby_id, created_at);
