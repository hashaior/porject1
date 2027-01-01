# Sharko Matches database (Supabase)

Project: `yxblatveqzmjrjeraqxp`, URL `https://yxblatveqzmjrjeraqxp.supabase.co`.
The app connects with the **publishable** key (safe in the browser; the rules below protect the data).

## Files
| File | What it does |
|---|---|
| `migrations/…01_schema.sql` | All tables: leagues, teams, matches, items, players, coins, friends, lobbies, live questions, chat |
| `migrations/…02_security.sql` | Who can see and change what (Row Level Security) and live updates (Realtime) |
| `migrations/…03_functions.sql` | Every action that moves coins, XP or points: sign-up gifts, shop, wheel, lobby, picks, live answers, scoring, prizes |
| `migrations/…04_hardening.sql` | Fixes from the Supabase security advisor |
| `migrations/…05_app.sql` | What the app needs: sign-up details, friends by code, fixtures for 14 days, the shared demo match, `app_state()` and `lobby_state()` |
| `migrations/…06_my_games.sql` | `my_games()`: the finished lobbies shown under My games on Home |
| `seed.sql` | Starting data from the app: 6 leagues, 33 teams, wardrobe, boosters, achievements, coin packs, wheel, picks, 6 demo matches |
| `tests/` | Local test: `supabase_stub.sql` + migrations + seed + `game_flow.sql` + `app_flow.sql` on a plain PostgreSQL |

## Rules of the game, in the database
- Coins, XP, levels and stats can only change through the functions, never directly from the app. Every coin move is written to `coin_transactions`.
- Sign-up gives 1,750 coins (1,250 + 500 welcome bonus; guests 1,250), 6 starter items and 2 of each booster.
- Live question: 2nd right answer in a row ×1.5, 3rd and on ×2. Double Down doubles (or loses) the points; Shield keeps the combo.
- When a match is set to `finished`, picks are scored and every lobby is paid: 60/30/10, or winner takes all with fewer than 3 players.
- Picks stay secret until kick-off; live answers stay secret until the question closes.

## How the app uses it
`js/server.js` signs players in and calls the functions (plain `fetch`, no library). The screens read two calls:
- `app_state()`: coins, level, wardrobe, boosters, stats, friends, requests, notifications. Every 15 seconds and after every action.
- `lobby_state()`: the lobby you are in, its players, chat and the live match. Every 2 seconds in the waiting room, about every second during a match.

Actions: `buy_item`, `buy_booster`, `topup` (demo, free), `spin_wheel`, `claim_achievement`, `update_profile`,
`add_friend`, `answer_friend`, `find_players`, `create_lobby`, `preview_lobby`, `join_lobby`, `invite_friends`, `leave_lobby`,
`submit_picks`, `start_match`, `answer_question`, `peek_answers`, `close_lobby`, `read_notifications`.
Look, settings, chat and emotes are written directly to their tables.

When the server cannot be reached, the app plays the old local demo on the device instead.

## The demo match
Until real football data is connected, `fixtures()` makes up matches for the next 14 days, and the host starts a scripted
five-minute match with `start_match()`. The script is random, secret, and the same for everyone in the lobby; events are
written when their moment comes, whenever a player asks for `lobby_state()`.

## Sign-in settings (Supabase dashboard, Authentication → Sign In / Providers)
- **Confirm email** off: sign-up goes straight into the app. On: players must open a link in an email first.
- **Allow anonymous sign-ins** on: GUEST plays on the server. Off: GUEST opens the local demo.

The server side (football data) calls `resolve_question` and updates `matches`; players cannot.

## Before real money
`topup` adds coins without payment. Replace it with a receipt check (App Store / Google Play / Stripe) first.
