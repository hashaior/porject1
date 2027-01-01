// "My games" on Home: a window with every lobby you played in and its plain numbers. The Home screen
// stays visible behind it, darkened. Signed in, the list comes from the server (my_games() in the
// database); in the local demo each finished match is saved in this browser.
(() => {
  'use strict';
  const KEY = 'sharko.games.v1'; const MAX = 50;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Number(n).toLocaleString('en-US');
  const signed = (n) => (n > 0 ? `+${fmt(n)}` : n < 0 ? `−${fmt(-n)}` : '0');

  /* ---------- the local demo's list ---------- */
  const isGame = (g) => g && typeof g === 'object' && LEAGUES[g.league] && TEAMS[g.home] && TEAMS[g.away] && Array.isArray(g.score) && Array.isArray(g.players);
  let saved = [];
  try { saved = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch (e) { /* damaged */ }
  saved = Array.isArray(saved) ? saved.filter(isGame) : [];
  function add(game) {
    if (SRV.on() || saved.some((g) => g.id === game.id)) return;
    saved = [game, ...saved].slice(0, MAX);
    try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* storage is blocked */ }
  }
  const local = () => ({
    total: saved.length, wins: saved.filter((g) => g.rank === 1 && g.players.filter((p) => p.rank).length >= 2).length,
    net: saved.reduce((n, g) => n + g.prize - g.entry, 0), games: saved,
  });

  /* ---------- the window ---------- */
  const crest = (k) => { const img = crestImg(k); const [, c, t] = TEAMS[k]; return `<i class="hg-crest${img ? ' img' : ''}" style="--c:${c};--t:${t}">${img || k}</i>`; };
  const when = (s) => new Date(s * 1000).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  function card(g) {
    const n = g.players.filter((p) => p.rank).length; const net = g.prize - g.entry; const lg = LEAGUES[g.league];
    const cell = (label, value, cls = '') => `<div><small>${label}</small><b class="${cls}">${value}</b></div>`;
    return `<article class="hg-game">
      <div class="hg-top"><span><i style="background:${lg.color}"></i>${esc(lg.name)}</span><time>${when(g.at)}</time></div>
      <div class="hg-row"><span class="hg-team">${crest(g.home)}<b>${esc(TEAMS[g.home][0])}</b></span><span class="hg-score">${g.score[0]} : ${g.score[1]}</span><span class="hg-team away"><b>${esc(TEAMS[g.away][0])}</b>${crest(g.away)}</span></div>
      <div class="hg-data">
        ${cell('PLACE', g.left ? 'LEFT' : `#${g.rank} <span>of ${n}</span>`, g.rank === 1 ? 'up' : '')}
        ${cell('POINTS', fmt(g.points))}
        ${cell('RIGHT ANSWERS', `${g.right}<span>/${g.questions}</span>`)}
        ${cell('ENTRY', fmt(g.entry))}
        ${cell('PRIZE', fmt(g.prize))}
        ${cell('NET COINS', signed(net), net > 0 ? 'up' : net < 0 ? 'down' : '')}
      </div>
      <p class="hg-crew"><b>#${esc(g.code)}</b>${g.players.map((p) => `<span${p.you ? ' class="you"' : ''}>${p.you ? 'You' : esc(p.name)} ${p.left ? 'left' : fmt(p.points)}</span>`).join('')}</p>
    </article>`;
  }
  const body = (d) => (d.games.length
    ? `<div class="hg-sum"><div><small>GAMES</small><b>${fmt(d.total)}</b></div><div><small>WINS</small><b>${fmt(d.wins)}</b></div><div><small>NET COINS</small><b class="${d.net > 0 ? 'up' : d.net < 0 ? 'down' : ''}">${signed(d.net)}</b></div></div>
       <div class="hg-list" tabindex="0">${d.games.map(card).join('')}${d.total > d.games.length ? `<p class="hg-note">Showing your last ${d.games.length} games</p>` : ''}</div>`
    : '<p class="hg-empty"><b>No games yet</b>Create or join a lobby and play a match. Its result will be saved here.</p>');

  let el = null;
  function close() {
    if (!el) return;
    el.remove(); el = null;
    const btn = document.getElementById('games-btn'); if (btn && btn.getClientRects().length) btn.focus({ preventScroll: true });
  }
  async function open() {
    close();
    el = document.createElement('div'); el.className = 'hg-wrap'; const mine = el;
    el.innerHTML = `<div class="hg-scrim"></div><section class="hg-win" role="dialog" aria-modal="true" aria-label="My games">
      <h2>My games</h2><button type="button" class="hg-x" aria-label="Close">✕</button><div class="hg-body"><p class="hg-empty">Loading your games…</p></div></section>`;
    document.getElementById('phone').appendChild(el);
    el.querySelector('.hg-scrim').onclick = close; el.querySelector('.hg-x').onclick = close;
    el.querySelector('.hg-x').focus({ preventScroll: true });
    if (window.FX) FX.sfx('open');
    let html;
    try { html = body(SRV.on() ? await SRV.rpc('my_games') : local()); } catch (e) { html = `<p class="hg-empty"><b>Could not load your games</b>${esc(e.message)}</p>`; }
    if (el === mine) el.querySelector('.hg-body').innerHTML = html; // not closed meanwhile
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  document.getElementById('games-btn').onclick = open;

  window.HISTORY = { open, close, add };
})();
