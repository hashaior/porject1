// The party game: pre-match picks, a live match with live questions, and the full-time podium.
// Real matches need a live-data API. Until then this plays a scripted (invented) match of about
// five minutes, using the lobby's two teams.
//
// Signed in, the match runs on the server: everyone in the lobby gets the same script at the same moment
// (GAME.sync), and the server keeps the answers, the points and the prizes.
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const H = () => LOBBY.h;
  const L = () => LOBBY.state();
  const now = () => Date.now();
  const rand = (a, b) => a + Math.random() * (b - a);
  const pickOne = (arr) => arr[Math.floor(Math.random() * arr.length)];

  /* =====================================================================
     THE SCRIPT (times are match-seconds since kick-off at 1× speed)
     ===================================================================== */
  const END = 320;             // full-time whistle
  const HT = [135, 155];       // half-time break
  const QUESTION_SECONDS = 15; // how long a live question stays open (at 1×)

  // Invented squads (the app does not use real player data yet).
  const HOME_P = ['Okafor', 'Moretti', 'Lindqvist', 'Sato', 'Delgado', 'Haddad'];
  const AWAY_P = ['Kovač', 'Brennan', 'Tavares', 'Nakamura', 'Ferreira', 'Osei'];

  // [match-second, minute] keyframes for the clock. The clock slows down while a question is open.
  const CLOCK = [[0, 0], [20, 8], [37, 9], [55, 22], [72, 23], [85, 30], [100, 34], [118, 39], [135, 45], [155, 45], [170, 51], [188, 52], [205, 62], [222, 63], [240, 75], [255, 79], [270, 85], [285, 87], [290, 88], [305, 90], [END, 94]];

  // Feed events. team: H / A / null. goal events change the score.
  const EVENTS = [
    { t: 2, type: 'whistle', text: 'Kick-off! {H} get us underway.' },
    { t: 12, type: 'chance', team: 'A', text: '{ap1} curls one just wide for {A}.' },
    { t: 20, type: 'corner', team: 'H', text: 'Corner for {H}.' },
    { t: 37, type: 'clear', team: 'A', text: '{ap4} heads the corner clear. No shot.' },
    { t: 45, type: 'save', team: 'H', text: 'Great save! {hp2} denied from close range.' },
    { t: 55, type: 'pen', team: 'H', text: 'PENALTY! {hp3} is brought down in the box.' },
    { t: 72, type: 'goal', team: 'H', text: '{hp1} sends the keeper the wrong way from the spot!', scorer: 'hp1' },
    { t: 92, type: 'save', team: 'A', text: 'Big stop from the {H} keeper to keep it 1–0.' },
    { t: 118, type: 'card', team: 'A', text: 'Yellow card for {ap2} ({A}) after a late tackle.' },
    { t: 128, type: 'chance', team: 'A', text: 'Off the post! {ap3} so close for {A}.' },
    { t: 135, type: 'whistle', text: 'Half-time. {H} lead 1–0.' },
    { t: 155, type: 'whistle', text: 'The second half is underway.' },
    { t: 162, type: 'sub', team: 'A', text: 'Substitution {A}: {ap5} comes on.' },
    { t: 170, type: 'var', team: 'A', text: 'The ball is in the net for {A}! VAR is checking…' },
    { t: 188, type: 'goal', team: 'A', text: 'The goal stands! {ap3} levels it for {A}.', scorer: 'ap3' },
    { t: 196, type: 'card', team: 'H', text: 'Yellow card for {hp4} ({H}).' },
    { t: 205, type: 'freekick', team: 'H', text: 'Free kick to {H} right on the edge of the box.' },
    { t: 222, type: 'clear', team: 'A', text: '{hp5} hits the wall. Still 1–1.' },
    { t: 232, type: 'sub', team: 'H', text: 'Substitution {H}: {hp6} comes on.' },
    { t: 262, type: 'chance', team: 'A', text: '{ap6} fires over the bar from 20 yards.' },
    { t: 270, type: 'info', text: '85 minutes played. Still level.' },
    { t: 290, type: 'goal', team: 'H', text: 'Super-sub {hp6} heads it in! {H} lead again!', scorer: 'hp6' },
    { t: 305, type: 'info', text: '4 minutes of added time.' },
    { t: 312, type: 'corner', team: 'A', text: 'Last corner for {A}… cleared!' },
    { t: END, type: 'whistle', text: 'FULL TIME! {H} win it late.' },
  ];

  // Live questions. answer = the option that wins. res = when the answer is revealed.
  const QUESTIONS = [
    { id: 'q1', open: 20, res: 37, text: 'Corner for {H}. Will it end with a shot on target?', opts: [['Y', 'YES', 30], ['N', 'NO', 20]], answer: 'N' },
    { id: 'q2', open: 55, res: 72, text: 'PENALTY to {H}! Will {hp1} score it?', opts: [['Y', 'YES', 20], ['N', 'NO', 60]], answer: 'Y' },
    { id: 'q3', open: 85, res: 118, text: 'Who gets the next yellow card?', opts: [['H', '{H}', 30], ['A', '{A}', 30], ['N', 'NOBODY BEFORE HT', 40]], answer: 'A' },
    { id: 'q4', open: 137, res: 188, text: 'Half-time! Who scores first in the second half?', opts: [['H', '{H}', 40], ['A', '{A}', 40], ['N', 'NO GOAL', 60]], answer: 'A' },
    { id: 'q5', open: 171, res: 188, text: 'VAR is checking the {A} goal. Will it stand?', opts: [['Y', 'GOAL STANDS', 30], ['N', 'NO GOAL', 30]], answer: 'Y' },
    { id: 'q6', open: 205, res: 222, text: 'Free kick for {H} on the edge of the box. Will it go in?', opts: [['Y', 'YES', 80], ['N', 'NO', 20]], answer: 'N' },
    { id: 'q7', open: 240, res: 270, text: 'Will there be another goal before the 85th minute?', opts: [['Y', 'YES', 50], ['N', 'NO', 25]], answer: 'N' },
    { id: 'q8', open: 270, res: 290, text: 'Final minutes! Will {H} score again?', opts: [['Y', 'YES', 60], ['N', 'NO', 30]], answer: 'Y' },
  ].map((q) => ({ ...q, close: q.open + QUESTION_SECONDS }));

  // Pre-match picks (answered in the waiting room).
  const PICKS = [ // on the server, res and answer are filled in as the match decides them
    { id: 'winner', text: 'Who wins the match?', pts: 50, res: END, answer: 'H', opts: [['H', '{H}'], ['D', 'DRAW'], ['A', '{A}']] },
    { id: 'first', text: 'Who scores first?', pts: 40, res: 72, answer: 'H', opts: [['H', '{H}'], ['N', 'NO GOALS'], ['A', '{A}']] },
    { id: 'btts', text: 'Will both teams score?', pts: 30, res: 188, answer: 'Y', opts: [['Y', 'YES'], ['N', 'NO']] },
    { id: 'ou', text: 'Total goals: over or under 2.5?', pts: 30, res: 290, answer: 'O', opts: [['O', 'OVER 2.5'], ['U', 'UNDER 2.5']] },
    { id: 'score', text: 'Exact final score', pts: 100, res: END, answer: '2-1', score: true },
  ];
  let TOTAL = QUESTIONS.length; // questions in this match, also the ones not asked yet
  const MAX_PICKS = PICKS.reduce((n, p) => n + p.pts, 0);

  const GOAL_LINES = ['GOOOAL ⚽⚽', "Let's goooo!", 'What a finish 🔥', 'Called it 😎', 'Nooo 😩', 'Unbelievable!', 'VAR better not ruin this'];
  const Q_LINES = ['Easy one 😎', 'Going with my gut', "I'm sure about this one", 'Risky but YES', 'No way that goes in', '50/50 honestly'];
  const RES_LINES = ['Told you!!', 'Ugh, wrong again 😅', '+points baby 💰', 'This app is rigged 😂', 'Leaderboard here I come'];

  /* =====================================================================
     helpers
     ===================================================================== */
  const match = () => APP.match(L().matchId);
  const teamName = (side) => TEAMS[side === 'H' ? match().home : match().away][0];
  const fill = (s) => s.replace(/\{H\}/g, teamName('H')).replace(/\{A\}/g, teamName('A'))
    .replace(/\{hp(\d)\}/g, (_, n) => HOME_P[n - 1]).replace(/\{ap(\d)\}/g, (_, n) => AWAY_P[n - 1]);
  const players = () => L().players.filter((p) => p.status === 'joined');
  const me = () => L().players.find((p) => p.you);
  const online = () => !!(L() && L().server);

  // Match time in match-seconds (the clock can run at 1× or 2×).
  function mt() {
    const g = L() && L().game; if (!g) return 0;
    return Math.min(END + 30, g.base.t + ((now() - g.base.real) / 1000) * g.speed);
  }
  function minuteAt(t) {
    for (let i = 1; i < CLOCK.length; i++) {
      const [t0, m0] = CLOCK[i - 1]; const [t1, m1] = CLOCK[i];
      if (t <= t1) return Math.floor(m0 + ((m1 - m0) * (t - t0)) / (t1 - t0));
    }
    return 94;
  }
  const clockLabel = (t) => {
    if (t >= END) return 'FT';
    if (t >= HT[0] && t < HT[1]) return 'HT';
    const m = minuteAt(t);
    return m > 90 ? `90+${m - 90}'` : `${Math.max(1, m)}'`;
  };
  const scoreAt = (t) => {
    const s = [0, 0];
    EVENTS.forEach((e) => { if (e.type === 'goal' && e.t <= t) s[e.team === 'H' ? 0 : 1]++; });
    return s;
  };
  const pickCorrect = (pk, v) => (pk.score ? v === pk.answer : v === pk.answer);
  const fx = (name, ...a) => { if (window.FX) FX[name](...a); };
  // While you watch the live screen, a revealed answer is held back for a drum roll before it counts.
  const SUSPENSE_MS = 2100;
  const hold = {}; // question id -> real time (ms) when the answer is shown
  const held = (q) => hold[q.id] && now() < hold[q.id];
  // Friends answer at different moments during the 15 seconds (2-11 s after the question opens).
  const hashOf = (str) => { let x = 7; for (let i = 0; i < str.length; i++) x = (x * 31 + str.charCodeAt(i)) % 100003; return x; };
  const answerDelay = (p, q) => 2 + (hashOf(p.name + q.id) % 10);

  /* ---------- combo + boosters ----------
     Combo: right answers in a row multiply the next right answer (2nd in a row ×1.5, 3rd and on ×2).
     Boosters (one per question, chosen before you answer):
       Double Down: ×2 if right, but you lose the question's points if wrong.
       Shield: a wrong answer does not break your combo.
       Peek: see how your crew answered before you choose.                      */
  const comboMult = (streak) => (streak >= 2 ? 2 : streak === 1 ? 1.5 : 1);
  const byRes = () => [...QUESTIONS].sort((a, b) => a.res - b.res || a.open - b.open);
  let BY_RES = byRes();
  function liveRun(p, t) {
    let live = 0; let right = 0; let streak = 0; const per = {};
    BY_RES.forEach((q) => {
      if (t < q.res || held(q)) return;
      const a = p.answers && p.answers[q.id]; const b = p.boost && p.boost[q.id];
      const base = a ? q.opts.find((o) => o[0] === a)[2] : 0;
      if (a && a === q.answer) {
        const combo = comboMult(streak); const pts = Math.round(base * combo * (b === 'dd' ? 2 : 1));
        live += pts; right++; streak++;
        per[q.id] = { pts, combo, dd: b === 'dd', streak };
      } else {
        const pts = a && b === 'dd' ? -base : 0;
        const saved = !!(a && b === 'shield' && streak > 0);
        live += pts; if (!saved) streak = 0;
        per[q.id] = { pts, dd: b === 'dd', saved, streak };
      }
    });
    return { live, right, streak, per };
  }

  // Points for a player at match time t. Picks score when they are decided; questions when revealed.
  function points(p, t) {
    let picks = 0;
    PICKS.forEach((pk) => { if (t >= pk.res && p.picks && pickCorrect(pk, p.picks[pk.id])) picks += pk.pts; });
    const r = liveRun(p, t);
    return { picks, live: r.live, total: picks + r.live, right: r.right, streak: r.streak };
  }

  // Your boosters, kept between matches. You start with 2 of each; more in the Market.
  const BOOSTERS = {
    dd: { ic: '⚡', name: 'Double Down', short: '×2', desc: 'Double points if you are right, lose them if you are wrong', price: 150 },
    shield: { ic: '🛡️', name: 'Shield', short: 'SAFE', desc: 'A wrong answer won\'t break your combo', price: 100 },
    peek: { ic: '👁️', name: 'Peek', short: 'PEEK', desc: 'See how your crew answered before you choose', price: 80 },
  };
  const BKEY = 'sharko.boosters.v1';
  let inv = { dd: 2, shield: 2, peek: 2 };
  try { Object.assign(inv, JSON.parse(localStorage.getItem(BKEY) || '{}')); } catch (e) { /* defaults */ }
  Object.keys(inv).forEach((k) => { inv[k] = VALID.int(inv[k], 0, 9999, 0); }); // ignore damaged saved numbers
  const saveInv = () => { if (SRV.on()) return; try { localStorage.setItem(BKEY, JSON.stringify(inv)); } catch (e) { /* ignore */ } };
  let armed = null; // { q: question id, k: 'dd' | 'shield' } until you answer
  const peeked = {}; // question id -> true
  function standings(t) {
    const all = players().map((p, i) => ({ p, i, ...points(p, t) }));
    if (online() && L().phase === 'final') return all.map((x) => ({ ...x, total: x.p.points })).sort((a, b) => a.p.rank - b.p.rank); // the official result
    return all
      .sort((a, b) => b.total - a.total || b.right - a.right || a.i - b.i);
  }
  const split = (n) => (n >= 3 ? [60, 30, 10] : [100]);
  // What place i of the table wins (in a finished match: what the server paid).
  const prizeOf = (st, i) => {
    if (!st[i]) return 0;
    if (online() && L().phase === 'final') return st[i].p.prize || 0;
    const sp = split(st.length); return i < sp.length ? Math.floor((H().pot() * sp[i]) / 100) : 0;
  };

  /* =====================================================================
     friends (simulated)
     ===================================================================== */
  function randomPicks() {
    const r = () => Math.random();
    const h = Math.floor(r() * 4); const a = Math.floor(r() * 3);
    return {
      winner: h > a ? 'H' : h < a ? 'A' : 'D', first: h + a === 0 ? 'N' : r() < h / (h + a + 0.001) ? 'H' : 'A',
      btts: h > 0 && a > 0 ? 'Y' : 'N', ou: h + a > 2 ? 'O' : 'U', score: `${h}-${a}`,
    };
  }
  function randomAnswers() {
    const out = {};
    QUESTIONS.forEach((q) => {
      if (Math.random() < 0.1) return; // missed it
      out[q.id] = Math.random() < 0.55 ? q.answer : pickOne(q.opts.filter((o) => o[0] !== q.answer))[0];
    });
    return out;
  }

  /* =====================================================================
     kick-off
     ===================================================================== */
  async function kickoff() {
    const S = L();
    if (!me().picks) { APP.toast('Make your picks first. They are worth up to 250 points!'); openPicks(); return; }
    if (S.server) { await SRV.act('start_match', { p_lobby: S.id }, { lobby: true }); return; } // sync() opens the match for everyone
    S.players.forEach((p) => { if (p.status === 'invited') { p.status = 'declined'; S.chat.push({ sys: true, text: `${p.name} missed the kick-off` }); } });
    players().forEach((p) => {
      if (!p.you) {
        if (!p.picks) p.picks = randomPicks();
        p.answers = randomAnswers();
        p.boost = {};
        if (Math.random() < 0.6) p.boost[pickOne(QUESTIONS).id] = Math.random() < 0.6 ? 'dd' : 'shield';
      }
    });
    me().answers = me().answers || {};
    me().boost = me().boost || {};
    S.phase = 'live';
    S.game = { base: { real: now(), t: 0 }, speed: 1 };
    S.chat.push({ sys: true, text: 'Kick-off! Live questions will pop up during the match. Good luck!' });
    LOBBY.persist();
    lastT = 0; seenRank = null;
    tab = 'feed';
    APP.go('matches');
    APP.toast('Kick-off! Watch for live questions ⚡');
    fx('sfx', 'whistle', false);
  }

  /* =====================================================================
     engine tick (runs everywhere in the app)
     ===================================================================== */
  let lastT = null;
  let pushTimer = null;
  // "Match reminders" (Settings): one banner in the last 10 minutes before your lobby's match.
  let reminded = '';
  function remind(S) {
    const left = APP.kickoff(match()) - now();
    if (reminded === S.code || left <= 0 || left > 600000 || onLiveOrLobby() || !PS.setting('reminders')) return;
    reminded = S.code;
    push({ icon: '⏰', title: 'MATCH REMINDER', text: `${teamName('H')} vs ${teamName('A')} starts in ${Math.ceil(left / 60000)} min. ${me().picks ? 'Your crew is waiting!' : 'Make your picks!'}`, ms: 8000 });
  }
  const onLiveScreen = () => document.getElementById('screen-lobby').classList.contains('is-active') && L() && L().phase === 'live';
  function tick() {
    const S = L();
    updateHome(S);
    if (!S || !S.game) {
      if (S && S.phase === 'waiting') remind(S); else hidePush();
      return;
    }
    const t = mt();
    const old = lastT === null; if (old) lastT = t; // after a reload, don't replay old events
    // Is this moment new? News from the server can arrive a little after its moment, so there it is remembered by name.
    const isNew = (key, at) => {
      if (!S.server) return at > lastT && at <= t;
      if (at > t || fired.has(key)) return false;
      fired.add(key); return !old && t - at < 8;
    };
    if (S.phase === 'live') {
      EVENTS.forEach((e) => { if (isNew(`e${e.t}${e.type}`, e.t)) onEvent(e); });
      QUESTIONS.forEach((q) => {
        if (isNew(`o${q.id}`, q.open)) { if (t < q.close) onQuestion(q); }
        if (isNew(`c${q.id}`, q.close)) { const p = $('#gm-push'); if (p && p.dataset.q === q.id) hidePush(); }
        if (isNew(`r${q.id}`, q.res)) onReveal(q);
      });
      if (!S.server && t >= END + 3) { S.phase = 'final'; LOBBY.persist(); remember(END); fullTime(); }
    }
    lastT = t;
    const tabBtn = document.querySelector('#tabbar [data-go="matches"]');
    if (tabBtn) tabBtn.classList.toggle('is-live', S.phase === 'live');
    if (onLiveScreen()) update(t);
  }
  // Local demo: keep the result for "My games" on Home. On the server the database has it.
  function remember(t, left) {
    const S = L(); const m = match(); const st = standings(t); const myI = st.findIndex((x) => x.p.you); const mine = st[myI];
    if (!window.HISTORY || S.server) return;
    const rankOf = (i) => (left ? null : i + 1);
    HISTORY.add({
      id: `${S.created}-${S.code}`, code: S.code, at: now() / 1000, league: m.league, home: m.home, away: m.away, score: scoreAt(t), left: !!left,
      rank: rankOf(myI), points: mine.total, entry: S.stake, prize: left ? 0 : prizeOf(st, myI), right: mine.right, questions: TOTAL,
      players: st.map((x, i) => ({ name: x.p.name, points: x.total, rank: rankOf(i), left: !!left && !!x.p.you, you: !!x.p.you })),
    });
  }
  function fullTime() {
    const st = standings(END); const rank = st.findIndex((x) => x.p.you) + 1;
    if (!onLiveOrLobby()) { push({ icon: '🏁', title: 'FULL TIME', text: `${teamName('H')} ${scoreAt(END).join('–')} ${teamName('A')} · You finished #${rank}. Tap to see the podium!`, ms: 8000, sound: 'whistle' }); return; }
    render();
    fx('sfx', 'whistle');
    const won = prizeOf(st, rank - 1);
    setTimeout(() => { fx('sfx', won ? 'fanfare' : 'wrong'); if (won) { fx('burst', '.pd.me .pd-av'); fx('buzz', [60, 80, 60, 80, 120]); if (SRV.on()) fx('coinsFrom', '.pd.me .pd-av', won); } }, 1300);
  }

  /* ---------- the match on the server ---------- */
  // The screen runs a second behind the server, so news is here before its moment on the clock.
  const BEHIND = 1;
  const fired = new Set(); // moments already announced
  const pending = {}; // question id -> { k, b }: your answer, until the server confirms it
  let lastEmoteId = null;
  function sync(s, old) {
    const S = L(); const g = s.game;
    if (g) {
      EVENTS.splice(0, EVENTS.length, ...g.events);
      QUESTIONS.splice(0, QUESTIONS.length, ...g.questions.map((q) => ({ ...q, res: q.answer === null || q.res === null ? Infinity : q.res })));
      BY_RES = byRes(); TOTAL = g.total;
      const t = Math.max(0, g.t - BEHIND);
      // Small differences come from the network; following them would make the clock stutter.
      if (!S.game || Math.abs(mt() - t) > 0.6) S.game = { base: { real: now(), t }, speed: 1 };
      PICKS.forEach((pk) => {
        const known = g.picks[pk.id]; pk.answer = known;
        if (known === undefined) pk.res = Infinity; else if (pk.res === Infinity || !old || !old.game) pk.res = old && old.game ? t : 0;
      });
      g.peeked.forEach((id) => { peeked[id] = true; });
      const mine = me();
      Object.keys(pending).forEach((id) => {
        if (mine.answers[id]) { delete pending[id]; return; }
        mine.answers[id] = pending[id].k; if (pending[id].b) mine.boost[id] = pending[id].b;
      });
    }
    // Emotes from your crew float up once.
    const emotes = s.chat.filter((m) => m.kind === 'emote' && EMOTES.some((e) => e.id === m.text));
    if (lastEmoteId !== null && onLiveScreen()) emotes.filter((m) => !m.you && m.id > lastEmoteId).forEach((m, i) => setTimeout(() => { showEmote(m.text, { name: m.from, animal: m.animal }); fx('sfx', 'pop'); }, i * 300));
    lastEmoteId = emotes.reduce((n, m) => Math.max(n, m.id), lastEmoteId || 0);

    const was = old && old.phase;
    if (was === 'waiting' && S.phase === 'live') {
      view = null; lastT = 0; seenRank = null; tab = 'feed';
      H().closeSheet();
      if (onLiveOrLobby()) { render(); APP.toast('Kick-off! Watch for live questions ⚡'); fx('sfx', 'whistle', false); }
      else push({ icon: '⚽', title: 'KICK-OFF!', text: `${teamName('H')} vs ${teamName('A')} is on. Live questions are coming.`, ms: 6000, sound: 'whistle' });
    } else if (S.phase === 'final' && was && was !== 'final') {
      H().closeSheet(); armed = null;
      SRV.refresh().catch(() => {}).then(() => { if (L() && L().id === S.id) fullTime(); }); // with the new XP and coins
    }
  }
  const onLiveOrLobby = () => document.getElementById('screen-lobby').classList.contains('is-active');

  const simulated = () => (online() ? [] : players().filter((p) => !p.you)); // friends the demo speaks for
  function onEvent(e) {
    lastAttack = e.team || null;
    if (e.type === 'goal') {
      const s = scoreAt(e.t);
      if (!onLiveScreen()) push({ icon: '⚽', title: `GOAL! ${minuteLabel(e.t)}`, text: `${teamName('H')} ${s[0]}–${s[1]} ${teamName('A')} · ${fill(e.text)}`, ms: 5000, sound: 'goal' });
      else celebrate();
      const crew = simulated();
      crew.slice(0, 2).forEach((p, i) => setTimeout(() => H().say(p, pickOne(GOAL_LINES)), 900 + i * 1500));
      if (onLiveScreen()) crew.slice(0, 3).forEach((p, i) => setTimeout(() => { showEmote(pickOne(['shock', 'laugh', 'gg', 'cry', 'angry']), p); fx('sfx', 'pop'); }, 700 + i * 500));
    }
    if (e.t === END && !onLiveScreen()) { /* the final push is sent when the phase changes */ }
  }
  const minuteLabel = (t) => clockLabel(t).replace('HT', "45'");
  function onQuestion(q) {
    const on = (k) => !window.PS || !PS.setting || PS.setting(k);
    fx('buzz', [60, 40, 60]);
    fx('sfx', 'question');
    if (!onLiveScreen() && on('alerts')) {
      push({ icon: '⚡', title: `LIVE QUESTION · ${minuteLabel(q.open)}`, text: fill(q.text), cta: 'ANSWER', q: q.id, until: q.close, sound: null });
    }
    const crew = simulated();
    if (crew.length && Math.random() < 0.6) setTimeout(() => H().say(pickOne(crew), pickOne(Q_LINES)), 2500);
  }
  function onReveal(q) {
    const a = me().answers && me().answers[q.id];
    const ok = a === q.answer;
    const result = () => liveRun(me(), mt()).per[q.id] || { pts: 0 };
    if (!onLiveScreen()) {
      const r = result();
      push({ icon: ok ? '✅' : a ? '❌' : '⏱', title: ok ? `CORRECT! +${r.pts} PTS` : r.pts < 0 ? `WRONG · ${r.pts} PTS` : a ? 'NOT THIS TIME' : 'YOU MISSED A QUESTION', text: fill(q.text), ms: 4500, sound: ok ? 'correct' : 'notify' });
    } else {
      hold[q.id] = now() + SUSPENSE_MS;
      fx('sfx', 'drum');
      setTimeout(() => {
        if (!onLiveScreen()) return;
        update(mt());
        const r = result();
        if (ok) {
          fx('sfx', r.combo > 1 || r.dd ? 'fanfare' : 'correct'); fx('buzz', [30, 50, 30]);
          fx('burst', '#gm-q .qcard');
          fx('flyText', `+${r.pts}`, '#gm-q .qcard', '#gm-lb .lr.me .lr-pts');
        } else {
          fx('sfx', 'wrong'); if (a) fx('buzz', 120);
          if (r.pts < 0) fx('flyText', `${r.pts}`, '#gm-q .qcard', '#gm-lb .lr.me .lr-pts', 'neg');
        }
        friendsReact(q);
      }, SUSPENSE_MS);
    }
    const crew = simulated();
    if (crew.length && Math.random() < 0.5) setTimeout(() => H().say(pickOne(crew), pickOne(RES_LINES)), 1800);
  }

  /* =====================================================================
     EMOTES: quick reactions that float up on everyone's screen
     ===================================================================== */
  // Illustrated Sharko emotes (assets/img/emotes/<id>.webp).
  const EMOTES = [
    { id: 'laugh', label: 'Ha ha!' }, { id: 'gg', label: 'GG' }, { id: 'easy', label: 'Easy' }, { id: 'shock', label: 'What?!' },
    { id: 'angry', label: 'Grrr!' }, { id: 'cry', label: 'Nooo!' }, { id: 'sob', label: 'Why?!' },
  ];
  const HAPPY = ['laugh', 'gg', 'easy'];
  const SAD = ['cry', 'sob', 'angry', 'shock'];
  const emoteImg = (id) => {
    const e = EMOTES.find((x) => x.id === id) || EMOTES[0];
    return `<img src="assets/img/emotes/${e.id}.webp" alt="${e.label}" draggable="false">`;
  };
  let lastEmote = 0;
  function showEmote(id, p) {
    const you = !p || p.you;
    fx('floatEmote', emoteImg(id), PS.animal(you ? PS.look().animal : p.animal), you ? 'You' : p.name, you);
  }
  function sendEmote(e) {
    if (now() - lastEmote < 900) return; // a short cooldown so it stays fun
    lastEmote = now();
    showEmote(e, null);
    fx('sfx', 'pop');
    if (online()) { SRV.message(L().id, 'emote', e).catch((err) => APP.toast(err.message)); return; }
    // Sometimes a friend answers your emote.
    const crew = simulated();
    if (crew.length && Math.random() < 0.55) setTimeout(() => { if (onLiveScreen()) { showEmote(pickOne([...HAPPY, 'shock', e]), pickOne(crew)); fx('sfx', 'pop'); } }, 900 + Math.random() * 1200);
  }
  // Friends react after a result: happy if they were right, sad if not.
  function friendsReact(q) {
    if (!onLiveScreen()) return;
    const crew = simulated().filter((p) => p.answers && p.answers[q.id]);
    crew.filter(() => Math.random() < 0.45).slice(0, 2).forEach((p, i) => setTimeout(() => {
      if (!onLiveScreen()) return;
      showEmote(p.answers[q.id] === q.answer ? pickOne(HAPPY) : pickOne(SAD), p);
      fx('sfx', 'pop');
    }, 600 + i * 900));
  }

  // Sharko, the host, reacts to the match inside the question card.
  const HOST_LINES = [
    'Stay sharp, captain. The next big moment is coming!',
    'I smell a goal… or is that the sea?',
    'Answer fast and keep your combo burning 🔥',
    'Save your Double Down for a question you are sure about.',
    'Your crew is watching. Don\'t let them pass you!',
    'Big moments = big points. Keep your phone close.',
  ];
  const hostHTML = (mood) => `<span class="host ${mood}" aria-hidden="true">${PS.animal('shark')}</span>`;

  /* =====================================================================
     HOME: a card for your lobby or live match (replaces Sharko's tips)
     ===================================================================== */
  let homeSig = '';
  function updateHome(S) {
    const home = document.getElementById('screen-home'); if (!home) return;
    let el = document.getElementById('home-live');
    let html = ''; let cls = '';
    if (S && window.PS) {
      const h = H(); const m = match();
      const crests = (mid) => `${h.crest(m.home, 36)}${mid}${h.crest(m.away, 36)}`;
      if (S.phase === 'live') {
        const t = mt(); const s = scoreAt(t); const st = standings(t); const r = st.findIndex((x) => x.p.you) + 1;
        const q = QUESTIONS.find((x) => t >= x.open && t < x.close);
        const ask = q && !(me().answers && me().answers[q.id]);
        cls = ask ? 'question' : '';
        html = `<span class="hl-tag"><i></i>LIVE</span>
          <span class="hl-mid"><span class="hl-score">${crests(`<span>${s[0]} : ${s[1]}</span>`)}<em>${clockLabel(t)}</em></span>
          <small>${ask ? '⚡ Live question! Tap to answer' : `Lobby #${h.esc(S.code)} · ${QUESTIONS.filter((x) => t >= x.open).length}/${TOTAL} questions asked`}</small></span>
          <span class="hl-rank"><b>#${r}</b><small>OF ${st.length}</small></span>`;
      } else if (S.phase === 'final' && (S.server || !S.collected)) {
        const st = standings(END); const r = st.findIndex((x) => x.p.you) + 1;
        cls = 'final';
        html = `<span class="hl-tag" style="background:#DB952F">🏁 FT</span>
          <span class="hl-mid"><span class="hl-score">${crests(`<span>${scoreAt(END).join(' : ')}</span>`)}</span><small>Full time! Tap to see the podium</small></span>
          <span class="hl-rank"><b>#${r}</b><small>OF ${st.length}</small></span>`;
      } else if (!S.phase || S.phase === 'waiting') {
        const joined = players().length;
        let sec = Math.max(0, Math.floor((APP.kickoff(m) - now()) / 1000));
        const hh = Math.floor(sec / 3600); sec %= 3600;
        const cd = `${hh ? `${hh}:` : ''}${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
        html = `<span class="hl-tag" style="background:#2A7F96;border-color:#BDEBF5">LOBBY</span>
          <span class="hl-mid"><span class="hl-score">${crests('<em>VS</em>')}</span>
          <small>${me() && me().picks ? `#${h.esc(S.code)} · kick-off in ${cd}` : '🎯 Make your picks before kick-off!'}</small></span>
          <span class="hl-rank"><b>${joined}/6</b><small>CREW</small></span>`;
      }
    }
    document.getElementById('phone').classList.toggle('has-live', !!html);
    const play = home.querySelector('.play-btn');
    if (play) {
      const label = [...play.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
      const want = html ? 'My match' : (play.dataset.idle || 'Play now');
      if (label && label.textContent.trim() !== want) label.textContent = want;
    }
    if (!html) { if (el) el.remove(); homeSig = ''; return; }
    if (!el) {
      el = document.createElement('button');
      el.id = 'home-live'; el.dataset.go = 'matches'; el.type = 'button';
      home.appendChild(el);
    }
    el.className = `home-live ${cls}`;
    if (homeSig !== html) { homeSig = html; el.innerHTML = html; }
  }

  /* =====================================================================
     in-app "push" banner (shown when you're on another screen)
     ===================================================================== */
  function push({ icon, title, text, cta, q, until, ms, sound = 'notify' }) {
    hidePush();
    if (sound) fx('sfx', sound);
    document.getElementById('phone').insertAdjacentHTML('beforeend', `<div class="gm-push" id="gm-push" role="alert" ${q ? `data-q="${q}"` : ''}>
      <span class="gp-ic">${icon}</span><div class="gp-txt"><small>SHARKO · ${title}</small><b>${H().esc(text)}</b>${until ? '<i class="gp-timer"><i id="gp-bar"></i></i>' : ''}</div>
      ${cta ? `<span class="gp-cta">${cta} ›</span>` : ''}</div>`);
    const el = $('#gm-push');
    el.onclick = () => { hidePush(); APP.go('matches'); setTimeout(() => { const qEl = $('#gm-q'); if (qEl) { qEl.scrollIntoView({ block: 'center', behavior: 'smooth' }); qEl.classList.add('flash'); } }, 120); };
    if (until) {
      const step = () => {
        const bar = $('#gp-bar'); if (!bar || !L() || !L().game) return;
        const left = Math.max(0, (until - mt()) / QUESTION_SECONDS);
        bar.style.width = `${left * 100}%`;
        if (left > 0) requestAnimationFrame(step); else hidePush();
      };
      requestAnimationFrame(step);
    } else pushTimer = setTimeout(hidePush, ms || 4000);
  }
  function hidePush() { clearTimeout(pushTimer); const el = $('#gm-push'); if (el) el.remove(); }

  /* =====================================================================
     PICKS screen (before kick-off)
     ===================================================================== */
  let view = null; // 'picks' while the picks screen is open
  let draft = null;
  function openPicks() {
    const p = me();
    draft = p.picks ? { ...p.picks } : { score: '1-1' };
    pkStep = p.picks ? PICKS.length : 0; pkDir = 1;
    view = 'picks';
    renderPicks();
  }
  // One question at a time, like a deck of cards; the last card is a summary with LOCK IN.
  let pkStep = 0; let pkDir = 1;
  function renderPicks() {
    const h = H(); const m = match();
    const total = PICKS.length;
    const done = PICKS.filter((pk) => draft[pk.id] !== undefined).length;
    const [hs, as] = draft.score.split('-').map(Number);
    const label = (pk) => (pk.score ? draft.score.replace('-', ' – ') : draft[pk.id] === undefined ? '—' : fill(pk.opts.find((o) => o[0] === draft[pk.id])[1]));
    const dots = PICKS.map((pk, i) => `<button class="pkd-dot ${i === pkStep ? 'cur' : ''} ${draft[pk.id] !== undefined ? 'set' : ''}" onclick="GAME.pkGo(${i})" aria-label="Question ${i + 1}"></button>`).join('')
      + `<button class="pkd-dot sum ${pkStep === total ? 'cur' : ''}" onclick="GAME.pkGo(${total})" aria-label="Summary">✓</button>`;
    let card;
    if (pkStep < total) {
      const pk = PICKS[pkStep];
      card = `<div class="pkd-card in ${pkDir < 0 ? 'back' : ''}" id="pk-card">
        <div class="pkd-top"><span class="pkd-n">QUESTION ${pkStep + 1} OF ${total}</span><span class="pk-pts">+${pk.pts} PTS</span></div>
        <h3 class="pkd-q">${h.esc(pk.text)}</h3>
        ${pk.score ? `<div class="pk-score">
            <div class="pk-side">${h.crest(m.home, 46)}<div class="stepper"><button onclick="GAME.step(0,-1)" aria-label="Fewer goals">–</button><b>${hs}</b><button onclick="GAME.step(0,1)" aria-label="More goals">+</button></div></div>
            <span class="pk-colon">:</span>
            <div class="pk-side">${h.crest(m.away, 46)}<div class="stepper"><button onclick="GAME.step(1,-1)" aria-label="Fewer goals">–</button><b>${as}</b><button onclick="GAME.step(1,1)" aria-label="More goals">+</button></div></div>
          </div><button class="gm-big pkd-next" onclick="GAME.pkGo(${total})">THAT'S MY SCORE ›</button>`
        : `<div class="pkd-opts">${pk.opts.map(([k, lbl]) => `<button class="pkd-opt ${draft[pk.id] === k ? 'on' : ''}" onclick="GAME.pick('${pk.id}','${k}')">${k === 'H' ? h.crest(m.home, 38) : k === 'A' ? h.crest(m.away, 38) : ''}<span>${h.esc(fill(lbl))}</span></button>`).join('')}</div>`}
        <div class="pkd-nav">${pkStep > 0 ? `<button onclick="GAME.pkGo(${pkStep - 1})">‹ BACK</button>` : '<span></span>'}${draft[pk.id] !== undefined && !pk.score ? `<button onclick="GAME.pkGo(${pkStep + 1})">NEXT ›</button>` : '<span></span>'}</div>
      </div>`;
    } else {
      card = `<div class="pkd-card sum in ${pkDir < 0 ? 'back' : ''}" id="pk-card">
        <div class="pkd-top"><span class="pkd-n">YOUR PICKS</span><span class="pk-pts">UP TO ${MAX_PICKS} PTS</span></div>
        ${PICKS.map((pk, i) => `<button class="pkd-row ${draft[pk.id] === undefined ? 'todo' : ''}" onclick="GAME.pkGo(${i})"><small>${h.esc(pk.text)}</small><b>${h.esc(label(pk))}</b><em>+${pk.pts}</em></button>`).join('')}
        <button class="gm-big ${done === total ? 'pulse' : ''}" onclick="GAME.lockPicks()">${me().picks ? 'SAVE MY PICKS' : 'LOCK IN MY PICKS'}</button>
      </div>`;
    }
    screen().innerHTML = `${h.rays}<div class="scroll gm" id="gm-scroll">${h.status}
      <div class="topbar">${h.balance()}<div class="iconbtn" onclick="GAME.closePicks()" aria-label="Back to the lobby">${h.I('<path d="m15 18-6-6 6-6"/>', '#F6D58A', 24, 2.6)}</div></div>
      <div class="lb-head"><div class="woodsign"><b>MATCH PICKS</b></div></div>
      <div class="pkd-head">${h.crest(m.home, 30)}<b>${h.esc(TEAMS[m.home][0])}</b><span class="pkd-vs">VS</span><b>${h.esc(TEAMS[m.away][0])}</b>${h.crest(m.away, 30)}</div>
      <div class="pkd-dots">${dots}</div>
      <div class="pkd-deck"><i class="pkd-ghost g2"></i><i class="pkd-ghost g1"></i>${card}</div>
      <p class="gm-note">You can change your picks until kick-off.</p>
    </div>`;
  }
  // After you choose an answer the card flies away and the next one comes in.
  function pickAnswer(id, k) {
    draft[id] = k;
    const card = $('#pk-card'); const pk = PICKS[pkStep];
    fx('sfx', 'lock');
    if (!card || !pk || pk.id !== id) { renderPicks(); return; }
    card.querySelectorAll('.pkd-opt').forEach((b) => b.classList.toggle('on', b.getAttribute('onclick').includes(`'${k}'`)));
    card.classList.add('picked');
    setTimeout(() => {
      card.classList.add('out');
      setTimeout(() => { pkDir = 1; pkStep = Math.min(PICKS.length, pkStep + 1); renderPicks(); }, 230);
    }, 220);
  }
  async function lockPicks() {
    const missing = PICKS.filter((pk) => !pk.score && draft[pk.id] === undefined);
    if (missing.length) { APP.toast(`Answer all questions first (${missing.length} left)`); pkDir = -1; pkStep = PICKS.indexOf(missing[0]); renderPicks(); return; }
    const p = me(); const first = !p.picks;
    const picks = { winner: draft.winner, first: draft.first, btts: draft.btts, ou: draft.ou, score: draft.score };
    if (online()) { if (await SRV.act('submit_picks', { p_lobby: L().id, p_picks: picks }, { lobby: true }) === null || !L() || L().phase !== 'waiting') return; } else p.picks = picks;
    if (first && !online()) L().chat.push({ sys: true, text: 'You locked in your picks' });
    LOBBY.persist();
    fx('sfx', first ? 'correct' : 'lock'); fx('buzz', 30);
    view = null; LOBBY.rerender();
    APP.toast(!first ? 'Picks saved' : online() && !me().host ? 'Picks locked in! The host kicks off when everyone is ready.' : 'Picks locked in! Now kick off when your crew is ready.');
  }

  /* waiting-room card */
  function picksCard() {
    const p = me(); const h = H(); const m = match();
    const ready = players().filter((x) => x.picks || x.ready).length; const n = players().length;
    if (!p.picks) {
      return `<div class="pk-card todo" onclick="GAME.openPicks()">
        <div class="pk-ic">${h.I('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>', '#2B1A04', 26, 2.4)}</div>
        <div class="pk-txt"><b>MAKE YOUR PICKS</b><small>5 quick questions · up to ${MAX_PICKS} pts</small></div><span class="pk-go">›</span></div>
        <p class="pk-crew">${ready}/${n} of your crew locked in their picks</p>`;
    }
    const lbl = (pk) => { const v = p.picks[pk.id]; if (pk.score) return v.replace('-', '–'); const o = pk.opts.find((x) => x[0] === v); return fill(o[1]); };
    return `<div class="pk-card done">
      <div class="pk-head"><b>✓ YOUR PICKS</b><button onclick="GAME.openPicks()">EDIT</button></div>
      <div class="pk-chips">
        <span><small>WINNER</small>${h.esc(lbl(PICKS[0]))}</span><span><small>SCORE</small>${h.esc(lbl(PICKS[4]))}</span>
        <span><small>FIRST GOAL</small>${h.esc(lbl(PICKS[1]))}</span><span><small>BOTH SCORE</small>${lbl(PICKS[2])}</span><span><small>GOALS</small>${lbl(PICKS[3])}</span>
      </div></div>
      <p class="pk-crew">${ready}/${n} of your crew locked in their picks</p>
      ${online() && !p.host ? `<p class="pk-crew">⚽ ${h.esc((players().find((x) => x.host) || { name: 'The host' }).name)} kicks off when the crew is ready</p>` : `<button class="ko-btn" onclick="GAME.kickoff()"><span class="ko-ball">⚽</span><span><b>KICK OFF NOW</b><small>Demo · plays a 5-minute scripted ${h.esc(TEAMS[m.home][0])} – ${h.esc(TEAMS[m.away][0])} match</small></span></button>`}`;
  }

  /* =====================================================================
     LIVE screen
     ===================================================================== */
  let tab = 'feed';
  let lastAttack = null;
  let seenRank = null;
  const flashes = {}; // player name -> {pts, until}
  const screen = () => document.getElementById('screen-lobby');
  // The live match keeps its original teal-and-gold look; the rest of the lobby is green.
  const markLive = () => { const el = screen(); if (el) el.classList.toggle('classic', !!el.querySelector('.stadium-lights')); };
  if (screen()) new MutationObserver(markLive).observe(screen(), { childList: true });
  const sig = {};
  // Re-rendering replaces the page, so keep the scroll position (otherwise every tap jumps to the top).
  let keepScroll = 0;
  const saveScroll = () => { const sc = $('#gm-scroll') || $('#lb-scroll'); keepScroll = sc ? sc.scrollTop : 0; };
  const restoreScroll = () => { const sc = $('#gm-scroll'); if (sc) sc.scrollTop = keepScroll; };
  const exitBtn = () => `<div class="iconbtn exit" onclick="GAME.exit()" aria-label="Leave the match">${H().I(H().P.door, '#FF8A8E', 22, 2.4)}</div>`;

  function render() {
    const S = L(); if (!S) return;
    saveScroll();
    Object.keys(sig).forEach((k) => delete sig[k]);
    if (S.phase === 'final') { renderFinal(); return; }
    const h = H(); const m = match(); const lg = LEAGUES[m.league];
    screen().innerHTML = `${h.rays}<div class="stadium-lights"><i></i><i></i></div><div class="scroll gm" id="gm-scroll">${h.status}
      <div class="gm-bar"><span class="gm-bar-t">LIVE MATCH</span>${exitBtn()}</div>
      <div class="bc card">
        <div class="bc-top"><span class="lg" style="--dot:${lg.color}">${h.esc(lg.name)}</span><span class="bc-live"><i></i>LIVE</span>${S.server ? '' : `<button class="speed" onclick="GAME.speed()" id="gm-speed">${S.game.speed}× SPEED</button>`}</div>
        <div class="bc-mid">
          <div class="bc-team">${h.crest(m.home, 52)}<b>${h.esc(TEAMS[m.home][0])}</b></div>
          <div class="bc-score"><div class="digits" id="gm-score">0 : 0</div><span class="clock" id="gm-clock">0'</span></div>
          <div class="bc-team">${h.crest(m.away, 52)}<b>${h.esc(TEAMS[m.away][0])}</b></div>
        </div>
        <div class="tl" id="gm-tl"><span class="tl-ht"></span><span class="tl-fill" id="gm-tlfill"></span><span class="tl-head" id="gm-tlhead"></span><div id="gm-tlgoals"></div></div>
        <div class="tl-lbl"><span>0'</span><span>HT</span><span>90'</span></div>
      </div>
      <div class="pitch" id="gm-pitch">
        <svg viewBox="0 0 340 120" preserveAspectRatio="none"><defs><pattern id="gstripe" width="40" height="120" patternUnits="userSpaceOnUse"><rect width="20" height="120" fill="#1E6B4F"/><rect x="20" width="20" height="120" fill="#22765A"/></pattern></defs>
          <rect width="340" height="120" fill="url(#gstripe)"/><g fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2"><rect x="4" y="4" width="332" height="112" rx="4"/><path d="M170 4v112"/><circle cx="170" cy="60" r="18"/><rect x="4" y="30" width="40" height="60"/><rect x="296" y="30" width="40" height="60"/><rect x="4" y="46" width="14" height="28"/><rect x="322" y="46" width="14" height="28"/></g></svg>
        <span class="ball" id="gm-ball"></span>
        <div class="pitch-cap" id="gm-cap"></div>
        <div class="goal-burst" id="gm-burst"><b>GOAL!</b></div>
      </div>
      <div id="gm-q"></div>
      <div class="sec"><h2>LIVE LEADERBOARD</h2><span class="sec-note" id="gm-pot"></span></div>
      <div class="lbd card" id="gm-lb"></div>
      <div class="gm-tabs">${[['feed', 'MATCH FEED'], ['chat', 'CHAT'], ['mine', 'MY POINTS']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" onclick="GAME.tab('${k}')">${l}</button>`).join('')}</div>
      <div id="gm-tab"></div>
    </div>
    <div class="emote-pan" id="gm-emotes">${EMOTES.map((e) => `<button onclick="GAME.emote('${e.id}')" aria-label="Send ${e.label}">${emoteImg(e.id)}</button>`).join('')}</div>
    <button class="emote-fab" onclick="GAME.emotes()" aria-label="Emotes">${emoteImg('laugh')}</button>`;
    update(mt(), true);
    restoreScroll();
  }

  function update(t, force) {
    const S = L(); if (!S || S.phase !== 'live') return;
    const h = H(); const s = scoreAt(t);
    const set = (id, key, html) => { const el = $(`#${id}`); if (el && (force || sig[key] !== html)) { sig[key] = html; el.innerHTML = html; } };
    const sc = $('#gm-score'); if (sc) { const v = `${s[0]} : ${s[1]}`; if (sc.textContent !== v) sc.textContent = v; }
    const ck = $('#gm-clock'); if (ck) ck.textContent = clockLabel(t);
    const pct = Math.min(100, (t / END) * 100);
    const tf = $('#gm-tlfill'); if (tf) tf.style.width = `${pct}%`;
    const th = $('#gm-tlhead'); if (th) th.style.left = `${pct}%`;
    set('gm-tlgoals', 'tlg', EVENTS.filter((e) => e.type === 'goal' && e.t <= t).map((e) => `<span class="tl-goal ${e.team}" style="left:${(e.t / END) * 100}%">⚽</span>`).join(''));
    // pitch: ball drifts toward the attacking side of the last event
    const ball = $('#gm-ball');
    if (ball && (force || !ball.dataset.at || now() - ball.dataset.at > 1800)) {
      ball.dataset.at = now();
      const x = lastAttack === 'H' ? rand(62, 88) : lastAttack === 'A' ? rand(12, 38) : rand(30, 70);
      ball.style.left = `${x}%`; ball.style.top = `${rand(18, 82)}%`;
    }
    const last = EVENTS.filter((e) => e.t <= t).slice(-1)[0];
    set('gm-cap', 'cap', last ? `<span class="ev-min">${minuteLabel(last.t)}</span>${h.esc(fill(last.text))}` : 'Kick-off coming up…');
    const qh = questionHTML(t);
    const qEl = $('#gm-q');
    if (qEl && (force || sig.q !== qh)) { sig.q = qh; qEl.innerHTML = qh; delete sig.qwho; delete sig.qboost; }
    const bar = $('#gm-qbar'); const q = QUESTIONS.find((x) => t >= x.open && t < x.close);
    if (bar && q) bar.style.width = `${Math.max(0, (q.close - t) / QUESTION_SECONDS) * 100}%`;
    const secs = q ? Math.ceil((q.close - t) / S.game.speed) : 0;
    const qs = $('#gm-qsec'); if (qs && q) qs.textContent = secs;
    if (q) {
      const mine = me().answers && me().answers[q.id];
      set('gm-qwho', 'qwho', whoHTML(q, t, mine));
      set('gm-qboost', 'qboost', mine ? '' : boostHTML(q));
      const card = $('#gm-q .qcard'); if (card) card.classList.toggle('hurry', !mine && secs <= 3);
      // The clock ticks in the last 5 seconds, louder in the last 3.
      if (!mine && secs !== lastSec && secs > 0 && secs <= 5) { fx('sfx', secs <= 3 ? 'hurry' : 'tick'); if (secs <= 3) fx('buzz', 15); }
      lastSec = secs;
    }
    set('gm-pot', 'pot', `${h.coinIc(13)} ${h.fmt(LOBBY.h.pot())} pot`);
    setLeaderboard(t, force);
    if (tab === 'feed') set('gm-tab', 'tab-feed', feedHTML(t));
    else if (tab === 'mine') set('gm-tab', 'tab-mine', mineHTML(t));
    else if (tab === 'chat' && (force || !$('#lb-chat'))) {
      sig['tab-feed'] = sig['tab-mine'] = null;
      $('#gm-tab').innerHTML = `<div class="chat card"><div class="chat-list" id="lb-chat">${h.chatHTML()}</div>
        <div class="quick">${h.QUICK.map((x) => `<button onclick="LOBBY.quick(this)">${x}</button>`).join('')}</div>
        <form class="chat-in" id="lb-form"><input id="lb-input" maxlength="140" placeholder="Message your crew…" autocomplete="off"><button type="submit" aria-label="Send">${h.I(h.P.send, '#2B1A04', 20, 2.6)}</button></form></div>`;
      $('#lb-form').onsubmit = (e) => { e.preventDefault(); const inp = $('#lb-input'); if (h.send(inp.value)) inp.value = ''; };
      h.scrollChat();
    }
  }

  let lastSec = null;
  // Rows slide to their new place when the order changes (FLIP).
  function setLeaderboard(t, force) {
    const el = $('#gm-lb'); if (!el) return;
    const html = leaderboardHTML(t);
    if (!force && sig.lb === html) return;
    const before = {};
    el.querySelectorAll('.lr').forEach((r) => { before[r.dataset.n] = r.getBoundingClientRect().top; });
    sig.lb = html; el.innerHTML = html;
    if (force) return;
    const k = window.FX ? FX.scale() : 1;
    el.querySelectorAll('.lr').forEach((r) => {
      const b = before[r.dataset.n]; if (b === undefined) return;
      const d = (b - r.getBoundingClientRect().top) / k;
      if (Math.abs(d) > 2) r.animate([{ transform: `translateY(${d}px)`, zIndex: 2 }, { transform: 'none', zIndex: 2 }], { duration: 650, easing: 'cubic-bezier(.2,.8,.2,1)' });
    });
  }

  function boostHTML(q) {
    const btn = (k) => {
      const on = armed && armed.q === q.id && armed.k === k; const used = k === 'peek' && peeked[q.id];
      return `<button class="bst ${k} ${on || used ? 'on' : ''}" ${!inv[k] && !on && !used ? 'disabled' : ''} onclick="GAME.boost('${q.id}','${k}')" title="${H().esc(BOOSTERS[k].desc)}">
        <span class="bst-ic">${BOOSTERS[k].ic}</span><span class="bst-nm">${BOOSTERS[k].short}</span><i>${inv[k]}</i></button>`;
    };
    const tip = armed && armed.q === q.id ? BOOSTERS[armed.k].desc : 'Boosters: pick one before you answer';
    return `<div class="bst-row">${['dd', 'shield', 'peek'].map(btn).join('')}</div><p class="bst-tip">${H().esc(tip)}</p>`;
  }

  // Friends who answered the open question. Before you answer you only see that they did;
  // after you lock in you see how the lobby split.
  const seenWho = {};
  function whoHTML(q, t, mine) {
    const crew = players().filter((p) => !p.you);
    const done = crew.filter((p) => (online() ? p.answered.includes(q.id) : p.answers && p.answers[q.id] && t >= q.open + answerDelay(p, q)));
    const seen = seenWho[q.id] || (seenWho[q.id] = new Set());
    const av = (p, hidden) => {
      const isNew = !seen.has(p.name); seen.add(p.name);
      return `<span class="qw-av ${isNew ? 'new' : ''}" title="${H().esc(p.name)}">${PS.animal(p.animal)}${hidden ? '<i class="qw-q">?</i>' : ''}</span>`;
    };
    if (!mine && peeked[q.id]) return `<div class="qw-peek">👁️ PEEK</div>${splitHTML(q, done, null, av)}`;
    if (!mine) {
      if (!done.length) return '';
      const names = done.map((p) => p.name);
      const who = names.length === 1 ? names[0] : names.length === 2 ? `${names[0]} and ${names[1]}` : `${names[0]} and ${names.length - 1} more`;
      return `<div class="qw-row"><span class="qw-avs">${done.map((p) => av(p, true)).join('')}</span><span>${H().esc(who)} answered. Your turn!</span></div>`;
    }
    return splitHTML(q, done, mine, av);
  }
  function splitHTML(q, crew, mine, av) {
    const done = crew.filter((p) => p.answers && p.answers[q.id]); // the server sends their choices a moment later
    const total = done.length + (mine ? 1 : 0);
    const meAv = `<span class="qw-av">${PS.animal(PS.look().animal)}</span>`;
    return `<div class="q-split n${q.opts.length}">${q.opts.map(([k]) => {
      const here = done.filter((p) => p.answers[q.id] === k);
      const n = here.length + (mine === k ? 1 : 0);
      const pct = total ? Math.round((n / total) * 100) : 0;
      return `<div class="qs-cell ${mine === k ? 'own' : ''}"><div class="qs-bar"><i style="width:${pct}%"></i><b>${pct}%</b></div>
        <span class="qw-avs">${mine === k ? meAv : ''}${here.map((p) => av(p, false)).join('')}</span></div>`;
    }).join('')}</div>`;
  }

  function questionHTML(t) {
    const h = H(); const S = L();
    const open = QUESTIONS.find((q) => t >= q.open && t < q.close);
    const pending = QUESTIONS.find((q) => t >= q.close && t < q.res);
    // A result stays up for 9 match-seconds, and at least 3.5 s after the drum roll.
    const revealed = QUESTIONS.filter((q) => t >= q.res && (t < q.res + 9 || (hold[q.id] && now() < hold[q.id] + 3500))).slice(-1)[0];
    const my = me().answers || {};
    const asked = QUESTIONS.filter((q) => t >= q.open).length;
    const plate = (txt, cls = '') => `<div class="q-plate ${cls}">${txt}</div>`;
    if (open) {
      const a = my[open.id];
      const streak = liveRun(me(), t).streak; const nextMult = comboMult(streak);
      const used = me().boost && me().boost[open.id];
      return `<div class="qcard open ${a ? 'answered' : ''}">${plate(`⚡ LIVE QUESTION · ${minuteLabel(open.open)}`)}
        ${nextMult > 1 ? `<span class="q-combo">🔥 COMBO ×${nextMult}</span>` : ''}
        ${used ? `<span class="q-used ${used}">${BOOSTERS[used].ic} ${BOOSTERS[used].name.toUpperCase()}</span>` : ''}
        <p class="q-text">${h.esc(fill(open.text))}</p>
        <div class="q-opts n${open.opts.length}">${open.opts.map(([k, label, pts]) => `<button class="q-opt ${a === k ? 'on' : ''} ${a && a !== k ? 'dim' : ''}" ${a ? 'disabled' : ''} onclick="GAME.answer('${open.id}','${k}')"><span>${h.esc(fill(label))}</span><em>+${pts}</em></button>`).join('')}</div>
        <div class="q-who" id="gm-qwho"></div>
        <div class="q-boost" id="gm-qboost"></div>
        <div class="q-timer"><i id="gm-qbar"></i></div>
        <p class="q-foot">${a ? '🔒 Locked in. Waiting for the result…' : `<b id="gm-qsec">${QUESTION_SECONDS}</b>s left to answer`}</p></div>`;
    }
    if (revealed && held(revealed)) {
      const a = my[revealed.id];
      return `<div class="qcard suspense">${plate('🥁 VAR · CHECKING THE ANSWER')}
        <p class="q-text">${h.esc(fill(revealed.text))}</p>
        <p class="q-res">${a ? `Your answer: <b>${h.esc(fill(revealed.opts.find((o) => o[0] === a)[1]))}</b>` : 'You did not answer this one.'}</p>
        <p class="q-drum">AND THE ANSWER IS<span>...</span></p>${hostHTML('nervous')}</div>`;
    }
    if (revealed) {
      const a = my[revealed.id]; const ok = a === revealed.answer;
      const r = liveRun(me(), t).per[revealed.id] || { pts: 0 }; const pts = r.pts;
      const extra = [r.combo > 1 ? `🔥 Combo ×${r.combo}` : '', r.dd ? (ok ? '⚡ Double Down ×2' : `⚡ Double Down ${pts}`) : '', r.saved ? '🛡️ Shield saved your combo' : '', ok && r.streak >= 2 ? `${r.streak} in a row!` : ''].filter(Boolean);
      const right = fill(revealed.opts.find((o) => o[0] === revealed.answer)[1]);
      const crew = players().filter((p) => !p.you && p.answers && p.answers[revealed.id]);
      const split = splitHTML(revealed, crew, a, (p) => `<span class="qw-av" title="${h.esc(p.name)}">${PS.animal(p.animal)}</span>`);
      return `<div class="qcard ${ok ? 'win' : 'lose'} fresh">${plate(ok ? `CORRECT! +${pts}` : pts < 0 ? `WRONG · ${pts}` : a ? 'NOT THIS TIME' : 'MISSED IT', ok ? 'green' : 'red')}
        <p class="q-text">${h.esc(fill(revealed.text))}</p>
        <p class="q-res">Answer: <b>${h.esc(right)}</b>${a && !ok ? ` · you said ${h.esc(fill(revealed.opts.find((o) => o[0] === a)[1]))}` : ''}</p>
        ${extra.length ? `<p class="q-extra">${extra.map((x) => `<span>${h.esc(x)}</span>`).join('')}</p>` : ''}
        <div class="q-who">${split}</div>${hostHTML(ok ? 'happy' : 'sad')}
        ${ok ? '<div class="q-coins"><i></i><i></i><i></i><i></i><i></i></div>' : ''}</div>`;
    }
    if (pending) {
      const a = my[pending.id];
      return `<div class="qcard wait">${plate('⏳ WAITING FOR THE RESULT')}<p class="q-text">${h.esc(fill(pending.text))}</p>
        <p class="q-res">${a ? `Your answer: <b>${h.esc(fill(pending.opts.find((o) => o[0] === a)[1]))}</b>` : 'You did not answer this one.'}</p></div>`;
    }
    const st = points(me(), t);
    const line = HOST_LINES[Math.floor(t / 45) % HOST_LINES.length];
    return `<div class="qcard idle">${hostHTML('idle')}<div><b>${h.esc(line)}</b>
      <small>${asked}/${TOTAL} asked · ${st.right} right · ${st.live} live pts${st.streak >= 2 ? ` · 🔥 ${st.streak} in a row` : ''}</small></div></div>`;
  }

  function leaderboardHTML(t) {
    const h = H(); const st = standings(t); const n = st.length;
    const ranks = {}; st.forEach((x, i) => { ranks[x.p.name] = i; });
    // remember point changes for the "+N" flash and rank arrows
    st.forEach((x) => {
      const prev = flashes[x.p.name];
      if (prev && x.total > prev.total) flashes[x.p.name] = { total: x.total, gain: x.total - prev.total, until: now() + 3500 };
      else if (!prev) flashes[x.p.name] = { total: x.total, gain: 0, until: 0 };
      else flashes[x.p.name].total = x.total;
    });
    const prevRanks = seenRank || ranks; seenRank = ranks;
    // Did you pass someone, or did someone pass you?
    const myI = st.findIndex((x) => x.p.you);
    if (myI >= 0 && onLiveScreen()) {
      const was = prevRanks[st[myI].p.name];
      if (was !== undefined && was !== myI) {
        const other = myI < was ? st[myI + 1] : st[myI - 1];
        const up = myI < was;
        setTimeout(() => {
          fx('sfx', up ? 'rankup' : 'rankdown');
          fx('callout', up ? `⬆ You passed ${other ? other.p.name : 'a friend'}!` : `😤 ${other ? other.p.name : 'Someone'} passed you`, '#gm-lb .lr.me', up ? '' : 'down');
        }, 450);
      }
    }
    return `<div class="lr-head"><span>PLAYER</span><span>${n >= 1 ? 'PRIZE IF IT ENDED NOW' : ''}</span><span>PTS</span></div>` + st.map((x, i) => {
      const f = flashes[x.p.name]; const moved = prevRanks[x.p.name] - i;
      const prize = prizeOf(st, i);
      return `<div class="lr ${x.p.you ? 'me' : ''} ${moved > 0 ? 'up' : ''}" data-n="${h.esc(x.p.name)}">
        <span class="rk r${i + 1}">${i + 1}</span>
        <span class="mini">${PS.animal(x.p.you ? PS.look().animal : x.p.animal)}</span>
        <span class="lr-name"><b>${h.esc(x.p.you ? 'You' : x.p.name)}${x.streak >= 2 ? `<em class="lr-fire">🔥${x.streak}</em>` : ''}</b></span>
        ${prize ? `<span class="lr-prize">${h.coinIc(12)}${h.fmt(prize)}</span>` : '<span></span>'}
        <span class="lr-pts">${x.total}${f && f.until > now() ? `<i class="gain">+${f.gain}</i>` : ''}</span>
      </div>`;
    }).join('');
  }

  const EV_IC = { goal: '⚽', card: '<i class="yc"></i>', corner: '🚩', sub: '🔁', var: '📺', save: '🧤', chance: '🎯', pen: '❗', freekick: '🎯', clear: '🛡️', whistle: '⏱️', info: '⏱️' };
  function feedHTML(t) {
    const h = H();
    const items = [];
    EVENTS.filter((e) => e.t <= t).forEach((e) => items.push({ t: e.t, html: `<div class="ev ${e.type} ${e.team || ''}"><span class="ev-min">${minuteLabel(e.t)}</span><span class="ev-ic">${EV_IC[e.type]}</span><p>${h.esc(fill(e.text))}${e.type === 'goal' ? `<b class="ev-score">${scoreAt(e.t).join(' – ')}</b>` : ''}</p></div>` }));
    QUESTIONS.filter((q) => q.open <= t).forEach((q) => items.push({ t: q.open + 0.1, html: `<div class="ev q"><span class="ev-min">${minuteLabel(q.open)}</span><span class="ev-ic">⚡</span><p>Live question: ${h.esc(fill(q.text))}</p></div>` }));
    return `<div class="feed card">${items.sort((a, b) => b.t - a.t).map((x) => x.html).join('') || '<p class="gm-note">The match is about to start…</p>'}</div>`;
  }

  function mineHTML(t) {
    const h = H(); const p = me(); const st = points(p, t);
    const row = (label, mine, state, pts) => `<div class="mr ${state}"><span class="mr-q">${h.esc(label)}</span><span class="mr-a">${h.esc(mine)}</span><span class="mr-s">${state === 'ok' ? `+${pts}` : state === 'bad' ? (pts < 0 ? `${pts}` : '✗') : state === 'miss' ? '–' : '⏳'}</span></div>`;
    const picks = PICKS.map((pk) => {
      const v = p.picks && p.picks[pk.id]; if (!v) return row(pk.text, 'No pick', 'miss', 0); // the match started before you picked
      const lbl = pk.score ? v.replace('-', '–') : fill(pk.opts.find((o) => o[0] === v)[1]);
      return row(pk.text, lbl, t >= pk.res ? (pickCorrect(pk, v) ? 'ok' : 'bad') : 'wait', pk.pts);
    }).join('');
    const run = liveRun(p, t).per;
    const live = QUESTIONS.filter((q) => q.open <= t).map((q) => {
      const a = p.answers && p.answers[q.id]; const b = p.boost && p.boost[q.id];
      const lbl = (a ? fill(q.opts.find((o) => o[0] === a)[1]) : 'No answer') + (b ? ` ${BOOSTERS[b].ic}` : '');
      const pts = run[q.id] ? run[q.id].pts : 0;
      return row(fill(q.text), lbl, t < q.res ? (a ? 'wait' : t < q.close ? 'wait' : 'miss') : a === q.answer ? 'ok' : a ? 'bad' : 'miss', pts);
    }).join('');
    const left = TOTAL - QUESTIONS.filter((q) => q.open <= t).length;
    return `<div class="mine card">
      <div class="mine-sum"><div><small>PICKS</small><b>${st.picks}</b></div><div><small>LIVE</small><b>${st.live}</b></div><div><small>TOTAL</small><b class="gold">${st.total}</b></div></div>
      <h4>PRE-MATCH PICKS</h4>${picks}
      <h4>LIVE QUESTIONS</h4>${live || '<p class="gm-note">No live questions yet.</p>'}
      ${left ? `<p class="gm-note">${left} more ${left === 1 ? 'question' : 'questions'} to come</p>` : ''}</div>`;
  }

  function celebrate() {
    fx('sfx', 'goal'); fx('buzz', [80, 50, 140]);
    fx('shake', '#screen-lobby .bc', 7); fx('shake', '#gm-pitch', 5);
    const b = $('#gm-burst'); if (!b) return;
    b.classList.remove('go'); void b.offsetWidth; b.classList.add('go');
  }

  /* =====================================================================
     FINAL (full time)
     ===================================================================== */
  function renderFinal() {
    saveScroll();
    const S = L(); const h = H(); const m = match();
    const st = standings(END); const n = st.length; const pot = h.pot();
    const myI = st.findIndex((x) => x.p.you); const mine = st[myI];
    const prize = prizeOf(st, myI);
    const s = scoreAt(END);
    let xpFresh = false;
    if (window.LEVELS && !S.xp) {
      const x = LEVELS.matchXP(mine.right, myI, n); const from = LEVELS.info().total - (S.server ? x.total : 0); // the server already added it
      S.xp = { from, to: from + x.total, parts: x.parts, total: x.total }; LOBBY.persist(); xpFresh = true;
    }
    const xpCard = S.xp ? `<div class="ft-xp card"><div class="ft-xp-head"><b>+${S.xp.total} XP</b><span>${S.xp.parts.map((p) => `${h.esc(p[0])} <i>+${p[1]}</i>`).join(' · ')}</span></div>${LEVELS.bar(LEVELS.info(xpFresh ? S.xp.from : S.xp.to))}</div>` : '';
    const podium = [1, 0, 2].filter((i) => st[i]).map((i) => {
      const x = st[i]; const pz = prizeOf(st, i);
      return `<div class="pd pd${i + 1} ${x.p.you ? 'me' : ''}">
        <div class="pd-av">${PS.animal(x.p.you ? PS.look().animal : x.p.animal)}${i === 0 ? '<span class="pd-crown"><svg viewBox="0 0 24 24" width="30" height="30"><path d="M3 18 2 7l5 4 5-7 5 7 5-4-1 11z" fill="#F2B84B" stroke="#1B1230" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="14" r="1.8" fill="#E5484D"/></svg></span>' : ''}</div>
        <b class="pd-name">${h.esc(x.p.you ? 'You' : x.p.name)}</b><span class="pd-pts">${x.total} pts</span>
        <div class="pd-step"><span class="pd-rank">${i + 1}</span>${pz ? `<span class="pd-prize">${h.coinIc(13)}${h.fmt(pz)}</span>` : ''}</div></div>`;
    }).join('');
    const confetti = prize ? `<div class="confetti">${Array.from({ length: 26 }, (_, i) => `<i style="left:${(i * 37) % 100}%;animation-delay:${(i % 9) * 0.25}s;background:${['#F2B84B', '#8BEB6E', '#FF7A7F', '#7FD8FF', '#C9A2FF'][i % 5]}"></i>`).join('')}</div>` : '';
    screen().innerHTML = `${h.rays}${confetti}<div class="scroll gm" id="gm-scroll">${h.status}
      <div class="gm-bar"><span class="gm-bar-t">FULL TIME</span>${exitBtn()}</div>
      <div class="lb-head"><div class="woodsign"><b>FULL TIME</b></div></div>
      <div class="ft-score card">${h.crest(m.home, 40)}<b>${h.esc(TEAMS[m.home][0])}</b><span class="digits">${s[0]} : ${s[1]}</span><b>${h.esc(TEAMS[m.away][0])}</b>${h.crest(m.away, 40)}</div>
      <div class="podium">${podium}</div>
      <div class="ft-me ${prize ? 'won' : ''}">
        <small>YOU FINISHED</small><b>#${myI + 1} <span>of ${n}</span></b>
        <p>${prize ? `You won <strong>${h.fmt(prize)} coins</strong> from the ${h.fmt(pot)} pot!` : 'No prize this time. Better luck next match!'}</p>
      </div>
      ${xpCard}
      <div class="mine card"><div class="mine-sum"><div><small>PICKS</small><b>${mine.picks}</b></div><div><small>LIVE</small><b>${mine.live}</b></div><div><small>RIGHT ANSWERS</small><b>${mine.right}/${TOTAL}</b></div><div><small>TOTAL</small><b class="gold">${mine.total}</b></div></div></div>
      <div class="sec"><h2>FINAL TABLE</h2><span class="sec-note">${h.coinIc(13)} ${h.fmt(pot)} pot</span></div>
      <div class="lbd card">${st.map((x, i) => `<div class="lr ${x.p.you ? 'me' : ''}"><span class="rk r${i + 1}">${i + 1}</span><span class="mini">${PS.animal(x.p.you ? PS.look().animal : x.p.animal)}</span><span class="lr-name"><b>${h.esc(x.p.you ? 'You' : x.p.name)}</b><small>picks ${x.picks} · live ${x.live}</small></span>${prizeOf(st, i) ? `<span class="lr-prize">${h.coinIc(12)}${h.fmt(prizeOf(st, i))}</span>` : '<span></span>'}<span class="lr-pts">${x.total}</span></div>`).join('')}</div>
      ${prize && !S.collected ? `<button class="gm-big pulse" onclick="GAME.collect()">COLLECT ${h.coinIc(22)} ${h.fmt(prize)}</button>` : ''}
      ${!prize || S.collected ? `<button class="gm-big" onclick="GAME.finish()">BACK TO MATCHES</button>` : ''}
      <div class="ft-btns"><button class="ft-btn rematch" onclick="GAME.rematch()">🔁 REMATCH<small>Same crew · next match</small></button><button class="ft-btn share" onclick="GAME.share()">📤 SHARE<small>Brag to your friends</small></button></div>
      <p class="gm-note">This was a scripted demo match. Real matches will use live data.</p>
    </div>`;
    restoreScroll();
    if (xpFresh) setTimeout(() => {
      LEVELS.animateBar('#screen-lobby .ft-xp', S.xp.from, S.xp.to);
      LEVELS.add(S.xp.total, '#screen-lobby .ft-xp-head b');
    }, 900);
  }
  function collect() {
    const S = L(); if (S.collected) return;
    const st = standings(END); const myI = st.findIndex((x) => x.p.you);
    const prize = prizeOf(st, myI);
    S.collected = true; LOBBY.persist();
    if (prize) APP.addCoins(prize, '#screen-lobby .gm-big.pulse');
    if (myI === 0 && window.STATS) STATS.add('wins');
    APP.toast(`+${H().fmt(prize)} coins collected!`);
    renderFinal();
  }
  // Same crew, same entry, the next match on the list.
  async function rematch() {
    const S = L();
    const crew = players().filter((p) => !p.you && !p.stranger).map((p) => p.name);
    const stake = S.stake; const next = APP.nextMatch(S.matchId);
    if (S.server && APP.balance() < stake) { APP.toast('Not enough coins for a rematch. Top up first.'); APP.topUp(); return; }
    if (!S.collected) {
      const st = standings(END); const myI = st.findIndex((x) => x.p.you);
      if (myI < split(st.length).length) collect();
    }
    if (await finish() === null) return;
    const code = await APP.createLobby(next, stake, crew);
    if (!code) { if (!SRV.on()) APP.topUp(); return; }
    const m = APP.match(next);
    fx('sfx', 'whistle', false);
    APP.toast(`🔁 Rematch! ${TEAMS[m.home][0]} vs ${TEAMS[m.away][0]} · lobby #${code}`);
  }

  // A result card image to share (or save) — drawn on a canvas.
  async function shareCard() {
    const S = L(); const m = match(); const st = standings(END); const myI = st.findIndex((x) => x.p.you);
    const mine = st[myI];
    const prize = prizeOf(st, myI);
    const s = scoreAt(END);
    const W = 1080; const Hh = 1350;
    const c = document.createElement('canvas'); c.width = W; c.height = Hh;
    const g = c.getContext('2d');
    try { await Promise.all(['Lilita One', 'Manrope'].map((f) => document.fonts.load(`60px "${f}"`))); } catch (e) { /* system fonts */ }
    const bg = g.createLinearGradient(0, 0, 0, Hh); bg.addColorStop(0, '#15414F'); bg.addColorStop(1, '#071820');
    g.fillStyle = bg; g.fillRect(0, 0, W, Hh);
    g.save(); g.globalAlpha = 0.08; g.fillStyle = '#F6D58A';
    for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(540, -60); g.lineTo(i * 180 - 40, Hh); g.lineTo(i * 180 + 50, Hh); g.closePath(); g.fill(); }
    g.restore();
    const text = (t, x, y, size, color, font = 'Lilita One', align = 'center') => { g.font = `${size}px "${font}", sans-serif`; g.textAlign = align; g.fillStyle = color; g.fillText(t, x, y); };
    const outlined = (t, x, y, size, color) => { g.font = `${size}px "Lilita One", sans-serif`; g.textAlign = 'center'; g.lineJoin = 'round'; g.lineWidth = size / 7; g.strokeStyle = '#1B1230'; g.strokeText(t, x, y); g.fillStyle = color; g.fillText(t, x, y); };
    outlined('SHARKO MATCHES', 540, 130, 70, '#F6D58A');
    text(`${LEAGUES[m.league].name.toUpperCase()} · FULL TIME`, 540, 200, 34, '#9FC3CD', 'Manrope');
    // score plate
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.roundRect(90, 240, 900, 170, 40); g.fill();
    text(TEAMS[m.home][0], 300, 345, 50, '#fff'); text(TEAMS[m.away][0], 780, 345, 50, '#fff');
    outlined(`${s[0]} : ${s[1]}`, 540, 355, 96, '#FCE39A');
    // avatar
    const avSrc = (PS.animal(PS.look().animal).match(/<img src="([^"]+)"/) || [])[1];
    g.save(); g.beginPath(); g.arc(540, 640, 170, 0, Math.PI * 2); const ag = g.createLinearGradient(0, 470, 0, 810); ag.addColorStop(0, '#7FD8FF'); ag.addColorStop(1, '#2A7F96'); g.fillStyle = ag; g.fill();
    g.lineWidth = 16; g.strokeStyle = '#F2B84B'; g.stroke(); g.clip();
    try {
      const img = new Image(); img.src = avSrc;
      await img.decode(); g.drawImage(img, 540 - 160, 640 - 150, 320, 320);
    } catch (e) { /* avatar optional */ }
    g.restore();
    if (myI === 0) outlined('👑', 540, 470, 90, '#F2B84B');
    outlined(`#${myI + 1}`, 540, 950, 170, myI === 0 ? '#FCE39A' : '#fff');
    text(`OF ${st.length} IN MY CREW`, 540, 1010, 40, '#9FC3CD', 'Lilita One');
    text(`${mine.total} PTS  ·  ${mine.right}/${TOTAL} LIVE QUESTIONS RIGHT`, 540, 1090, 38, '#fff', 'Lilita One');
    if (prize) { g.fillStyle = '#F2B84B'; g.beginPath(); g.roundRect(290, 1130, 500, 90, 45); g.fill(); text(`+${prize.toLocaleString('en-US')} COINS`, 540, 1192, 50, '#2B1A04'); }
    text(`Join my crew on Sharko Matches · lobby #${S.code}`, 540, 1300, 30, '#9FC3CD', 'Manrope');
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const file = new File([blob], 'sharko-result.png', { type: 'image/png' });
    const url = URL.createObjectURL(blob);
    const msg = `I finished #${myI + 1} of ${st.length} in ${TEAMS[m.home][0]} ${s[0]}–${s[1]} ${TEAMS[m.away][0]} on Sharko Matches 🦈`;
    H().sheet('SHARE YOUR RESULT', `<img class="share-img" src="${url}" alt="Your result card">
      <div class="sh-btns"><a class="btn stay" href="${url}" download="sharko-result.png">SAVE</a><button class="btn share-go" id="share-go">SHARE</button></div>`);
    const go = document.getElementById('share-go');
    if (go) go.onclick = async () => {
      try {
        if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], text: msg });
        else if (navigator.share) await navigator.share({ text: msg });
        else { await navigator.clipboard.writeText(msg); APP.toast('Result copied. Paste it to your crew!'); }
      } catch (e) { /* the person closed the share sheet */ }
    };
    fx('sfx', 'open');
  }

  async function finish() {
    const S = L();
    if (S.server) return SRV.act('close_lobby', { p_lobby: S.id }, { lobby: true });
    if (!S.collected) {
      // no prize: still count the result
      S.collected = true;
      const st = standings(END); if (st[0] && st[0].p.you && window.STATS) STATS.add('wins');
    }
    hidePush();
    view = null;
    LOBBY.end();
    return true;
  }

  /* =====================================================================
     public API
     ===================================================================== */
  window.GAME = {
    MAX_PICKS,
    wants: () => !!L() && (L().phase === 'live' || L().phase === 'final' || view === 'picks'),
    show() { if (view === 'picks' && (!L().phase || L().phase === 'waiting')) renderPicks(); else render(); },
    picksCard,
    picksReady: (p) => !!p.picks,
    randomPicks,
    openPicks,
    closePicks() { view = null; LOBBY.rerender(); },
    pick: pickAnswer,
    pkGo(i) { const n = Math.max(0, Math.min(PICKS.length, i)); if (n === pkStep) return; pkDir = n < pkStep ? -1 : 1; pkStep = n; renderPicks(); },
    step(side, d) {
      const v = draft.score.split('-').map(Number);
      v[side] = Math.max(0, Math.min(9, v[side] + d));
      draft.score = v.join('-'); renderPicks();
    },
    lockPicks,
    kickoff,
    sync,
    // Your boosters, from the server.
    hydrate(b) { inv = { dd: 0, shield: 0, peek: 0, ...b }; },
    async answer(id, k) {
      const q = QUESTIONS.find((x) => x.id === id); const t = mt();
      if (!q || t < q.open || t >= q.close) return;
      const p = me(); p.answers = p.answers || {}; p.boost = p.boost || {};
      if (p.answers[id]) return;
      p.answers[id] = k;
      const b = armed && armed.q === id ? armed.k : null;
      if (online()) pending[id] = { k, b };
      if (armed && armed.q === id) { p.boost = p.boost || {}; p.boost[id] = armed.k; inv[armed.k] = Math.max(0, inv[armed.k] - 1); saveInv(); armed = null; }
      LOBBY.persist();
      fx('sfx', 'lock'); fx('buzz', 30);
      update(t, true);
      if (!online()) return;
      try {
        await SRV.rpc('answer_question', { p_lobby: L().id, p_question: +id, p_answer: k, p_booster: b });
        SRV.lobby().catch(() => {}); if (b) SRV.refresh().catch(() => {});
      } catch (e) {
        delete pending[id]; if (!L()) return;
        delete me().answers[id]; delete me().boost[id];
        APP.toast(e.message); update(mt(), true); SRV.refresh().catch(() => {});
      }
    },
    tab(k) { tab = k; render(); },
    // Boosters: arm Double Down or Shield for this question, or use Peek right away.
    async boost(qid, k) {
      const q = QUESTIONS.find((x) => x.id === qid); const t = mt();
      if (!q || t < q.open || t >= q.close || (me().answers && me().answers[qid])) return;
      if (k === 'peek') {
        if (peeked[qid] || !inv.peek) return;
        if (online()) {
          if (await SRV.act('peek_answers', { p_lobby: L().id, p_question: +qid }, { lobby: true }) === null || !L()) return;
          fx('sfx', 'open'); update(mt(), true); return;
        }
        peeked[qid] = true; inv.peek--; saveInv(); fx('sfx', 'open');
      } else if (armed && armed.q === qid && armed.k === k) { armed = null; fx('sfx', 'tap'); }
      else { if (!inv[k]) { APP.toast(`No ${BOOSTERS[k].name} left. Get more in the Market.`); return; } armed = { q: qid, k }; fx('sfx', k === 'dd' ? 'rankup' : 'lock'); }
      update(t, true);
    },
    boosters: () => ({ ...inv }),
    boosterInfo: () => BOOSTERS,
    addBooster(k, n = 1) { inv[k] = (inv[k] || 0) + n; saveInv(); },
    emotes() { const pan = $('#gm-emotes'); if (pan) pan.classList.toggle('on'); },
    emote(e) { sendEmote(e); const pan = $('#gm-emotes'); if (pan) pan.classList.remove('on'); },
    speed() {
      const S = L(); const t = mt();
      S.game.base = { real: now(), t }; S.game.speed = S.game.speed === 1 ? 2 : 1; LOBBY.persist();
      const b = $('#gm-speed'); if (b) b.textContent = `${S.game.speed}× SPEED`;
    },
    collect,
    giveBoosters(n = 1) { Object.keys(inv).forEach((k) => { inv[k] = (inv[k] || 0) + n; }); saveInv(); },
    finish,
    rematch,
    share: () => { shareCard(); },
    exit() {
      const S = L();
      if (S.phase === 'final') { finish(); return; }
      H().sheet('LEAVE THE MATCH?', `<p class="sh-text">The match has started, so your <b>${H().fmt(S.stake)} coins</b> entry stays in the pot and you can't win a prize. Your crew keeps playing without you.</p>
        <div class="sh-btns"><button class="btn stay" onclick="LOBBY.closeSheet()">STAY</button><button class="btn go" onclick="GAME.confirmExit()">LEAVE</button></div>`);
    },
    async confirmExit() {
      H().closeSheet();
      if (online()) { await SRV.act('leave_lobby', { p_lobby: L().id }, { lobby: true }); return; }
      if (L().phase === 'live') remember(mt(), true);
      hidePush(); view = null; LOBBY.end();
    },
    reset() {
      view = null; lastT = null; seenRank = null; armed = null; lastEmoteId = null; fired.clear(); hidePush();
      [pending, peeked, flashes, seenWho].forEach((o) => Object.keys(o).forEach((k) => delete o[k]));
      Object.keys(hold).forEach((k) => delete hold[k]); updateHome(null);
    },
  };

  setInterval(tick, 400);
})();
