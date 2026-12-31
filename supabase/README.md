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
| `seed.sql` | Starting data from the app: 6 leagues, 33 teams, wardrobe, boosters, achievements, coin packs, wheel, picks, 6 demo matches |
| `tests/` | Local test: `supabase_stub.sql` + migrations + seed + `game_flow.sql` on a plain PostgreSQL |

## Rules of the game, in the database
- Coins, XP, levels and stats can only change through the functions, never directly from the app. Every coin move is written to `coin_transactions`.
- Sign-up gives 1,250 coins, 6 starter items and 2 of each booster.
- Live question: 2nd right answer in a row ×1.5, 3rd and on ×2. Double Down doubles (or loses) the points; Shield keeps the combo.
- When a match is set to `finished`, picks are scored and every lobby is paid: 60/30/10, or winner takes all with fewer than 3 players.
- Picks stay secret until kick-off; live answers stay secret until the question closes.

## Calling it from the app
```js
const { data, error } = await supabase.rpc('create_lobby', { p_match: 1, p_stake: 250, p_friends: [] });
await supabase.rpc('join_lobby', { p_code: 'KRAB' });
await supabase.rpc('answer_question', { p_lobby, p_question, p_answer: 'Y', p_booster: 'dd' });
```
Other actions: `buy_item`, `buy_booster`, `topup` (demo, free), `spin_wheel`, `claim_achievement`,
`decline_invite`, `leave_lobby`, `submit_pick`, `peek_answers`.

The server side (football data) calls `resolve_question` and updates `matches`; players cannot.

## Before real money
`topup` adds coins without payment. Replace it with a receipt check (App Store / Google Play / Stripe) first.
