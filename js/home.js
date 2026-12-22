// Home screen: your level and XP, balance, the daily spin, tonight's big match and a big
// "Pick your winner" button. Captain Sharko stands on the right.
(() => {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---------- Captain Sharko (cut from the Home design) ---------- */
  const SHARK = '<img class="hm-shark" src="assets/img/home-shark.webp" alt="" draggable="false">';

  /* ---------- helpers ---------- */
  const crest = (abbr) => {
    const img = typeof crestImg === 'function' ? crestImg(abbr) : '';
    const [, color, text] = TEAMS[abbr];
    return `<span class="hm-crest${img ? ' img' : ''}" style="--c:${color};--t:${text}">${img || abbr}</span>`;
  };
  const pad = (n) => String(n).padStart(2, '0');
  const countdown = (d) => {
    let s = Math.max(0, Math.floor((d - Date.now()) / 1000));
    const h = Math.floor(s / 3600); s %= 3600;
    return `${pad(h)}:${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
  };
  const bigMatch = () => APP.matches()[0];

  /* ---------- render ---------- */
  function renderTop() {
    const look = window.PS ? PS.look() : { animal: 'shark' };
    const lv = window.LEVELS ? LEVELS.info() : { level: 1, into: 0, need: 100, pct: 0 };
    const sig = `${look.animal}|${lv.level}`;
    if (renderTop.sig !== sig) { renderTop.sig = sig; $('#hm-av').innerHTML = `${window.PS ? PS.animal(look.animal) : ''}<span class="hm-lv">${lv.level}</span>`; }
    $('#hm-name').textContent = APP.userName();
    $('#hm-xp-fill').style.width = `${lv.pct}%`;
    $('#hm-xp-txt').textContent = `${lv.into} / ${lv.need} XP`;
    const num = $('#screen-home [data-bal-num]'); if (num && !num.textContent) num.textContent = APP.fmtBalance();
  }
  function renderMatch() {
    const m = bigMatch();
    const tonight = APP.matches().filter((x) => x.offset === 0).length;
    $('#hm-live-txt').textContent = tonight ? `LIVE TONIGHT · ${tonight} FIXTURES` : 'THIS WEEK · BIG MATCHES';
    $('#hm-match').innerHTML = `<span class="hm-m-top"><span>BIG MATCH</span><span class="hm-venue">${esc(m.venue.split(',')[0])}</span></span>
      <span class="hm-m-row">
        <span class="hm-team">${crest(m.home)}<b>${esc(TEAMS[m.home][0])}</b></span>
        <span class="hm-mid"><b id="hm-cd">${countdown(APP.kickoff(m))}</b><small>${esc(APP.whenLabel(m))}</small></span>
        <span class="hm-team">${crest(m.away)}<b>${esc(TEAMS[m.away][0])}</b></span>
      </span>`;
  }
  function renderSpin() {
    const btn = $('#wheel-btn'); if (!btn) return;
    const ready = btn.classList.contains('ready');
    $('#hm-spin-sub').textContent = ready ? '1 FREE' : 'USED TODAY';
  }
  function render() { renderTop(); renderMatch(); renderSpin(); }

  /* ---------- wire up ---------- */
  function init() {
    $('#screen-home .hm-shark-slot') || $('#screen-home').insertAdjacentHTML('afterbegin', `<div class="hm-shark-slot">${SHARK}</div>`);
    $('#hm-match').onclick = () => (window.LOBBY && LOBBY.isActive() ? APP.go('matches') : APP.openLobby(bigMatch().id));
    $('#hm-cta').onclick = () => {
      if (window.LOBBY && LOBBY.isActive()) { APP.go('matches'); return; }
      APP.openLobby(bigMatch().id);
    };
    $('#wheel-btn').onclick = () => window.WHEEL && WHEEL.open();
    // The wheel marks the button .ready when a free spin is waiting.
    new MutationObserver(renderSpin).observe($('#wheel-btn'), { attributes: true, attributeFilter: ['class'] });
    if (window.LEVELS) LEVELS.onChange(renderTop);
    render();
    setInterval(() => {
      if (!$('#screen-home').classList.contains('is-active')) return;
      const cd = $('#hm-cd'); if (cd) cd.textContent = countdown(APP.kickoff(bigMatch()));
      renderTop();
    }, 1000);
  }
  init();
  window.HOME = { render };
})();
