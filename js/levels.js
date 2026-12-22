// Levels and XP. Every match, hosted lobby, wheel spin and achievement gives XP; each new level
// pays coins, every 5th level also gives boosters, and new ranks have their own title.
// Saved in this browser.
(() => {
  'use strict';

  const KEY = 'sharko.levels.v1';
  // XP needed to go from level L to L+1.
  const need = (L) => 150 + 50 * (L - 1);
  const startOf = (L) => { let t = 0; for (let k = 1; k < L; k++) t += need(k); return t; };
  // A new player in the demo starts at level 8, part way to 9.
  let S = { xp: startOf(8) + 140, paid: 8 };
  try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* defaults */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* ignore */ } };

  const RANKS = [
    { from: 1, title: 'Deckhand', c: ['#B9C7CC', '#5E737B'] },
    { from: 5, title: 'Sailor', c: ['#8FE3D6', '#2E8C80'] },
    { from: 10, title: 'Bosun', c: ['#7FC4FF', '#2A5FC9'] },
    { from: 15, title: 'First Mate', c: ['#C9A2FF', '#6A3FB5'] },
    { from: 20, title: 'Captain', c: ['#FFD27A', '#C98522'] },
    { from: 30, title: 'Admiral', c: ['#FF9C8A', '#B8323C'] },
  ];
  const rankOf = (L) => RANKS.filter((r) => L >= r.from).pop();

  const levelOf = (xp) => { let L = 1; while (xp >= startOf(L + 1)) L++; return L; };
  function info(xp = S.xp) {
    const level = levelOf(xp); const into = xp - startOf(level); const n = need(level);
    return { level, into, need: n, pct: Math.min(100, (into / n) * 100), total: xp, rank: rankOf(level) };
  }
  // What a level pays when you reach it.
  const reward = (L) => ({ coins: 50 * L, boosters: L % 5 === 0 ? 1 : 0, rank: RANKS.find((r) => r.from === L) || null });

  /* ---------- art ---------- */
  function badge(L, size = 40) {
    const r = rankOf(L); const id = 'lv' + Math.random().toString(36).slice(2, 7);
    const fs = L >= 100 ? 26 : L >= 10 ? 32 : 36;
    return `<svg class="lv-badge" viewBox="0 0 64 70" width="${size}" height="${Math.round(size * 70 / 64)}" aria-label="Level ${L}">
      <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${r.c[0]}"/><stop offset="1" stop-color="${r.c[1]}"/></linearGradient></defs>
      <path d="M32 3 59 15v22c0 15-11 25-27 30C16 62 5 52 5 37V15z" fill="url(#${id})" stroke="#1B1230" stroke-width="4" stroke-linejoin="round"/>
      <path d="M32 9 53 18v18c0 6-2 11-6 15" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="3" stroke-linecap="round"/>
      <text x="32" y="${44 - (36 - fs) / 3}" text-anchor="middle" font-family="Lilita One, sans-serif" font-size="${fs}" fill="#fff" stroke="#1B1230" stroke-width="5" paint-order="stroke" stroke-linejoin="round">${L}</text>
    </svg>`;
  }
  // The chip next to the balance on every screen.
  function chip() {
    const i = info();
    return `<button class="lvl-chip" data-action="levels" aria-label="Level ${i.level}, ${i.into} of ${i.need} XP" style="--p:${i.pct.toFixed(1)}">
      <span class="lvl-ring"></span>${badge(i.level, 34)}</button>`;
  }
  // The bar used on the Profile and the final whistle screen.
  function bar(i = info(), cls = '') {
    return `<div class="xp-row ${cls}">${badge(i.level, 38)}<div class="xp-main"><div class="xp-top"><b>LEVEL ${i.level}</b><span>${i.rank.title}</span><em><i data-xp-into>${i.into}</i> / ${i.need} XP</em></div>
      <div class="xp-bar"><i data-xp-fill style="width:${i.pct}%"></i></div></div></div>`;
  }

  /* ---------- earning XP ---------- */
  const listeners = [];
  const phone = () => document.getElementById('phone');
  const sfx = (n) => window.FX && FX.sfx(n);
  const queue = []; let showing = false;

  // Add XP. `from` is an element (or selector) to float "+XP" from.
  function add(n, from) {
    if (!n) return info();
    const before = info(); S.xp += n; const after = info(); save();
    if (window.FX && from) FX.flyText(`+${n} XP`, from, '.lvl-chip', 'xp');
    refresh(); listeners.forEach((fn) => fn(after, before));
    for (let L = S.paid + 1; L <= after.level; L++) queue.push(L);
    S.paid = Math.max(S.paid, after.level); save();
    if (queue.length && !showing) setTimeout(next, from ? 1100 : 300);
    return after;
  }

  /* ---------- level up! ---------- */
  function next() {
    const L = queue.shift(); if (!L) { showing = false; return; }
    showing = true; levelUp(L);
  }
  function levelUp(L) {
    const rw = reward(L); const r = rankOf(L);
    const el = document.createElement('div');
    el.className = 'lvlup';
    el.innerHTML = `<div class="lvlup-rays"></div><div class="lvlup-card">
      <div class="lvlup-title">LEVEL UP!</div>
      <div class="lvlup-badge">${badge(L, 150)}</div>
      ${rw.rank ? `<div class="lvlup-rank">New rank: <b style="color:${r.c[0]}">${r.title}</b></div>` : `<div class="lvlup-rank">${r.title} · level ${L}</div>`}
      <div class="lvlup-rw"><span class="rw coin">${coinIc()} ${rw.coins.toLocaleString('en-US')}</span>${rw.boosters ? '<span class="rw">⚡🛡️👁️ +1 each booster</span>' : ''}</div>
      <button class="btn-gold lvlup-go">COLLECT</button></div>`;
    phone().appendChild(el);
    sfx('fanfare'); if (window.FX) FX.buzz([20, 60, 20, 60, 40]);
    requestAnimationFrame(() => el.classList.add('in'));
    setTimeout(() => window.FX && FX.burst(el.querySelector('.lvlup-badge')), 450);
    el.querySelector('.lvlup-go').onclick = (e) => {
      const btn = e.currentTarget; btn.disabled = true;
      APP.addCoins(rw.coins, btn);
      if (rw.boosters && window.GAME && GAME.giveBoosters) GAME.giveBoosters(rw.boosters);
      el.classList.remove('in'); el.classList.add('out');
      setTimeout(() => { el.remove(); next(); }, 380);
      refresh();
    };
  }
  const coinIc = () => '<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="10" fill="#F2B84B" stroke="#1B1230" stroke-width="2"/><circle cx="12" cy="12" r="6" fill="none" stroke="#FCE39A" stroke-width="2"/></svg>';

  /* ---------- the level road (tap the chip) ---------- */
  function road() {
    const i = info();
    const rows = [];
    for (let L = Math.max(2, i.level - 1); L <= i.level + 8; L++) {
      const rw = reward(L); const done = L <= i.level; const cur = L === i.level + 1;
      rows.push(`<div class="road-row ${done ? 'done' : ''} ${cur ? 'cur' : ''}">${badge(L, 30)}<div class="grow">
        <b>Level ${L}${rw.rank ? ` · <span style="color:${rw.rank.c[0]}">${rw.rank.title}</span>` : ''}</b>
        ${cur ? `<div class="xp-bar sm"><i style="width:${i.pct}%"></i></div><small>${i.need - i.into} XP to go</small>` : `<small>${done ? 'Reached' : `${(startOf(L) - i.total).toLocaleString('en-US')} XP away`}</small>`}</div>
        <span class="road-rw">${coinIc()} ${rw.coins}${rw.boosters ? ' + ⚡🛡️👁️' : ''}</span>${done ? '<span class="road-ok">✓</span>' : ''}</div>`);
    }
    const el = document.createElement('div');
    el.className = 'lvl-sheet';
    el.innerHTML = `<div class="lvl-scrim"></div><div class="lvl-panel">
      <button class="lvl-x" aria-label="Close">✕</button>
      <div class="lvl-head"><div class="woodsign"><b>LEVEL ROAD</b></div></div>
      ${bar(i)}
      <div class="road">${rows.join('')}</div>
      <div class="xp-how"><h3>HOW TO EARN XP</h3>
        <div><span>⚽</span>Play a match<b>+40</b></div>
        <div><span>✅</span>Each right live answer<b>+15</b></div>
        <div><span>🏆</span>Finish 1st / 2nd / 3rd<b>+100 / 60 / 30</b></div>
        <div><span>🏴‍☠️</span>Host a lobby<b>+25</b></div>
        <div><span>🎡</span>Spin the Lucky Wheel<b>+15</b></div>
        <div><span>🎖️</span>Claim an achievement<b>+50</b></div></div></div>`;
    phone().appendChild(el);
    requestAnimationFrame(() => el.classList.add('in'));
    sfx('open');
    const close = () => { el.classList.remove('in'); setTimeout(() => el.remove(), 300); };
    el.querySelector('.lvl-scrim').onclick = close; el.querySelector('.lvl-x').onclick = close;
  }

  // Redraw every chip (and any bar) after XP changes.
  function refresh() {
    document.querySelectorAll('.lvl-chip').forEach((c) => { c.outerHTML = chip(); });
  }
  // Animate a bar drawn by bar() from one XP total to another (final whistle screen).
  function animateBar(root, from, to) {
    const el = typeof root === 'string' ? document.querySelector(root) : root;
    if (!el) return;
    const a = info(from); const b = info(to);
    const fill = el.querySelector('[data-xp-fill]'); const num = el.querySelector('[data-xp-into]');
    const t0 = performance.now(); const dur = 1400;
    const step = (now) => {
      const k = Math.min(1, (now - t0) / dur); const e = 1 - (1 - k) ** 3;
      const x = info(Math.round(from + (to - from) * e));
      if (fill) fill.style.width = `${x.pct}%`;
      if (num) num.textContent = x.into;
      const lv = el.querySelector('.xp-top b'); if (lv) lv.textContent = `LEVEL ${x.level}`;
      if (k < 1) requestAnimationFrame(step);
    };
    if (a.level !== b.level || from !== to) requestAnimationFrame(step);
  }

  document.addEventListener('click', (e) => { if (e.target.closest('[data-action="levels"]')) road(); });

  window.LEVELS = {
    info, badge, chip, bar, add, road, refresh, animateBar, reward,
    level: () => info().level,
    onChange: (fn) => listeners.push(fn),
    // XP for a finished match: place is 0-based, of n players.
    matchXP(right, place, n) {
      const parts = [['Played the match', 40]];
      if (right) parts.push([`${right} right ${right === 1 ? 'answer' : 'answers'}`, right * 15]);
      const bonus = n >= 3 ? [100, 60, 30][place] : place === 0 ? 100 : 0;
      if (bonus) parts.push([`Finished #${place + 1}`, bonus]);
      return { parts, total: parts.reduce((s, p) => s + p[1], 0) };
    },
  };
})();
