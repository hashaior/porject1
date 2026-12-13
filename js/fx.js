// Game feel: sound effects, vibration, button press bounce, coins that fly to the balance
// and a counting balance. Sounds are synthesized with the Web Audio API (no audio files).
// Sound and vibration follow the toggles in Profile > Settings.
(() => {
  'use strict';

  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const setting = (k) => !window.PS || !PS.setting || PS.setting(k);
  const phone = () => document.getElementById('phone');

  /* =====================================================================
     SOUND
     ===================================================================== */
  let ctx = null;
  let master = null;
  let noiseBuf = null;
  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0.55;
      const comp = ctx.createDynamicsCompressor();
      master.connect(comp); comp.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  // Browsers only allow sound after a user gesture.
  ['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, () => { if (setting('sound')) audio(); }, { capture: true, passive: true }));

  // One oscillator note with a quick attack and exponential decay.
  function tone(freq, { at = 0, dur = 0.15, type = 'sine', vol = 0.2, to = null, attack = 0.005, lp = null } = {}) {
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator(); const g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let out = g;
    if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; g.connect(f); out = f; }
    o.connect(g); out.connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  // Filtered noise burst (whoosh, crowd, drum).
  function noise({ at = 0, dur = 0.2, vol = 0.2, type = 'bandpass', freq = 1000, to = null, q = 1, attack = 0.01 } = {}) {
    const t = ctx.currentTime + at;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t);
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }

  const NOTE = (n) => 440 * 2 ** ((n - 69) / 12); // MIDI note -> Hz
  const SOUNDS = {
    tap() { tone(620, { dur: 0.06, to: 420, vol: 0.09 }); },
    tab() { tone(520, { dur: 0.05, type: 'triangle', vol: 0.1 }); tone(780, { at: 0.035, dur: 0.06, type: 'triangle', vol: 0.08 }); },
    open() { noise({ dur: 0.22, vol: 0.07, freq: 400, to: 2400, q: 0.8 }); },
    coin() { tone(NOTE(83), { dur: 0.07, type: 'square', vol: 0.045, lp: 4000 }); tone(NOTE(88), { at: 0.06, dur: 0.22, type: 'square', vol: 0.045, lp: 4000 }); },
    buy() { tone(NOTE(88), { dur: 0.07, type: 'square', vol: 0.04, lp: 3500 }); tone(NOTE(81), { at: 0.07, dur: 0.16, type: 'square', vol: 0.04, lp: 3500 }); noise({ at: 0.02, dur: 0.12, vol: 0.05, type: 'highpass', freq: 5000 }); },
    // Ship's bell, struck twice.
    question() {
      [0, 0.32].forEach((at) => {
        tone(880, { at, dur: 1.3, vol: 0.16 }); tone(880 * 2.76, { at, dur: 0.6, vol: 0.05 }); tone(880 * 5.4, { at, dur: 0.25, vol: 0.02 });
      });
    },
    tick() { tone(1250, { dur: 0.03, type: 'square', vol: 0.05, lp: 5000 }); },
    hurry() { tone(1650, { dur: 0.04, type: 'square', vol: 0.08, lp: 6000 }); tone(1650, { at: 0.09, dur: 0.04, type: 'square', vol: 0.06, lp: 6000 }); },
    lock() { tone(170, { dur: 0.12, type: 'triangle', vol: 0.25, to: 90 }); noise({ dur: 0.05, vol: 0.12, type: 'highpass', freq: 3000 }); tone(1180, { at: 0.05, dur: 0.08, vol: 0.06 }); },
    // Snare roll that builds up, then a hit.
    drum() {
      for (let i = 0; i < 22; i++) noise({ at: i * 0.085, dur: 0.07, vol: 0.03 + i * 0.006, freq: 1800, q: 0.7 });
      noise({ at: 1.9, dur: 0.25, vol: 0.22, freq: 1500, q: 0.6 }); tone(110, { at: 1.9, dur: 0.25, type: 'triangle', vol: 0.3, to: 60 });
    },
    correct() { [72, 76, 79, 84].forEach((n, i) => tone(NOTE(n), { at: i * 0.075, dur: 0.28, type: 'triangle', vol: 0.16 })); tone(NOTE(91), { at: 0.3, dur: 0.4, vol: 0.05 }); },
    wrong() { tone(NOTE(62), { dur: 0.28, type: 'sawtooth', vol: 0.06, to: NOTE(60), lp: 1400 }); tone(NOTE(57), { at: 0.26, dur: 0.5, type: 'sawtooth', vol: 0.06, to: NOTE(54), lp: 1200 }); },
    // Crowd roar + horn.
    goal() {
      noise({ dur: 2.2, vol: 0.16, type: 'lowpass', freq: 900, to: 1600, attack: 0.25 });
      noise({ dur: 1.8, vol: 0.06, freq: 2500, q: 0.5, attack: 0.3 });
      [0, 0.5].forEach((at) => { tone(NOTE(62), { at, dur: 0.42, type: 'sawtooth', vol: 0.07, lp: 2200, attack: 0.03 }); tone(NOTE(66), { at, dur: 0.42, type: 'sawtooth', vol: 0.06, lp: 2200, attack: 0.03 }); });
    },
    // Referee whistle: short, short, long.
    whistle(long = true) {
      const blow = (at, dur) => {
        const t = ctx.currentTime + at;
        const o = ctx.createOscillator(); const lfo = ctx.createOscillator(); const lg = ctx.createGain(); const g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = 2650; lfo.frequency.value = 38; lg.gain.value = 70;
        lfo.connect(lg); lg.connect(o.frequency);
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.1, t + 0.02); g.gain.setValueAtTime(0.1, t + dur - 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(master); o.start(t); lfo.start(t); o.stop(t + dur + 0.02); lfo.stop(t + dur + 0.02);
      };
      blow(0, 0.18); if (long) { blow(0.26, 0.18); blow(0.52, 0.75); }
    },
    rankup() { tone(500, { dur: 0.16, to: 1300, vol: 0.12, type: 'triangle' }); tone(NOTE(88), { at: 0.14, dur: 0.25, vol: 0.06 }); },
    rankdown() { tone(520, { dur: 0.25, to: 240, vol: 0.09, type: 'triangle' }); },
    notify() { tone(NOTE(83), { dur: 0.12, vol: 0.12 }); tone(NOTE(88), { at: 0.1, dur: 0.22, vol: 0.12 }); },
    fanfare() {
      const seq = [[67, 0, 0.14], [67, 0.15, 0.14], [67, 0.3, 0.14], [72, 0.46, 0.6]];
      seq.forEach(([n, at, dur]) => { tone(NOTE(n), { at, dur, type: 'sawtooth', vol: 0.07, lp: 2600, attack: 0.02 }); tone(NOTE(n + 4), { at, dur, type: 'sawtooth', vol: 0.05, lp: 2600, attack: 0.02 }); });
      tone(NOTE(84), { at: 0.46, dur: 0.8, vol: 0.06 });
    },
    pop() { tone(380, { dur: 0.09, to: 900, vol: 0.12 }); tone(1200, { at: 0.06, dur: 0.06, vol: 0.04 }); },
    spinTick() { noise({ dur: 0.03, vol: 0.12, type: 'highpass', freq: 3500 }); tone(900, { dur: 0.025, type: 'square', vol: 0.025, lp: 3000 }); },
    jackpot() { SOUNDS.fanfare(); [84, 88, 91, 96].forEach((n, i) => tone(NOTE(n), { at: 0.9 + i * 0.07, dur: 0.3, type: 'triangle', vol: 0.08 })); },
  };
  let lastCoin = 0;
  function sfx(name, ...args) {
    if (!setting('sound') || !SOUNDS[name]) return;
    if (!audio() || ctx.state !== 'running') return;
    if (name === 'coin') { const n = performance.now(); if (n - lastCoin < 55) return; lastCoin = n; }
    try { SOUNDS[name](...args); } catch (e) { /* audio not available */ }
  }

  /* =====================================================================
     VIBRATION
     ===================================================================== */
  function buzz(pattern) {
    if (!setting('vibration')) return;
    try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) { /* not supported */ }
  }

  /* =====================================================================
     PHONE COORDINATES (the 390 x 844 canvas is scaled to fit the window)
     ===================================================================== */
  function scale() { const p = phone(); return p.getBoundingClientRect().width / 390 || 1; }
  function local(x, y) { const r = phone().getBoundingClientRect(); const s = scale(); return { x: (x - r.left) / s, y: (y - r.top) / s }; }
  function centerOf(el) {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    if (!r.width && !r.height) return null;
    return local(r.left + r.width / 2, r.top + r.height / 2);
  }
  const resolve = (el) => (typeof el === 'string' ? document.querySelector(el) : el);

  /* =====================================================================
     BUTTON PRESS: squash on press, springy bounce on release, a tap sound
     ===================================================================== */
  const PRESSABLE = 'button, [onclick], [data-go], [data-action], .btn-gold, .chip, .notif, .pk-card, .ds-pack, .ds-stake, .ds-mate, .bigbtn, .iconbtn, .q-opt, .home-live';
  let pressed = null;
  let lastPoint = null;
  document.addEventListener('pointerdown', (e) => {
    lastPoint = { ...local(e.clientX, e.clientY), at: performance.now() };
    const el = e.target.closest(PRESSABLE);
    if (!el || el.disabled || el.closest('[disabled]') || !phone().contains(el)) return;
    pressed = el;
    const big = el.offsetWidth > 300;
    sfx(el.closest('#tabbar') ? 'tab' : 'tap');
    buzz(8);
    if (reduceMotion()) return;
    el.animate([{ scale: 1 }, { scale: big ? 0.985 : 0.93 }], { duration: 90, easing: 'ease-out', fill: 'forwards' });
  }, { capture: true, passive: true });
  const release = () => {
    const el = pressed; pressed = null;
    if (!el) return;
    el.getAnimations().forEach((a) => { if (a.effect && a.effect.getKeyframes().some((k) => k.scale !== undefined)) a.cancel(); });
    if (reduceMotion() || !el.isConnected) return;
    const big = el.offsetWidth > 300;
    el.animate([{ scale: big ? 0.985 : 0.93 }, { scale: big ? 1.008 : 1.06 }, { scale: 0.99 }, { scale: 1 }], { duration: 340, easing: 'ease-out' });
  };
  document.addEventListener('pointerup', release, true);
  document.addEventListener('pointercancel', release, true);

  // A soft whoosh when a bottom sheet opens.
  const sheet = document.getElementById('sheet');
  if (sheet) new MutationObserver(() => { if (!sheet.hidden) sfx('open'); }).observe(sheet, { attributes: true, attributeFilter: ['hidden'] });

  /* =====================================================================
     COINS THAT FLY TO THE BALANCE + COUNTING BALANCE
     ===================================================================== */
  const COIN_SVG = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#F2B84B" stroke="#1B1230" stroke-width="2"/><circle cx="12" cy="12" r="6.5" fill="none" stroke="#B8741F" stroke-width="1.6"/><path d="m12 8 1.2 2.5 2.7.4-2 1.9.5 2.7-2.4-1.3-2.4 1.3.5-2.7-2-1.9 2.7-.4z" fill="#FFF4C9"/></svg>';
  // The balance number that is on screen right now (screens draw their own top bars).
  function balanceTarget() {
    const els = [...document.querySelectorAll('[data-bal-num]')].filter((el) => {
      const scr = el.closest('.screen');
      return (!scr || scr.classList.contains('is-active')) && el.getClientRects().length;
    });
    const el = els[0];
    return el ? (el.closest('.balance, .bal') || el) : null;
  }
  let flight = null; // { lands: ms timestamp when the first coin arrives }
  function coinsFrom(from, amount) {
    const start = centerOf(resolve(from)) || (lastPoint && performance.now() - lastPoint.at < 2000 ? lastPoint : { x: 195, y: 520 });
    const targetEl = balanceTarget();
    const end = centerOf(targetEl && targetEl.querySelector('.coin')) || centerOf(targetEl) || { x: 40, y: 92 };
    const n = Math.max(5, Math.min(14, Math.round(4 + Math.log10(Math.max(1, amount)) * 3)));
    if (reduceMotion()) { sfx('coin'); return; }
    const first = 520;
    flight = { lands: performance.now() + first };
    for (let i = 0; i < n; i++) {
      const c = document.createElement('div');
      c.className = 'fx-coin'; c.innerHTML = COIN_SVG;
      c.style.left = `${start.x}px`; c.style.top = `${start.y}px`;
      phone().appendChild(c);
      const a = Math.random() * Math.PI * 2; const r = 26 + Math.random() * 40;
      const sx = Math.cos(a) * r; const sy = Math.sin(a) * r - 20;
      const dx = end.x - start.x; const dy = end.y - start.y;
      const delay = i * 45;
      const anim = c.animate([
        { transform: 'translate(-50%,-50%) translate(0,0) scale(.4)', opacity: 0 },
        { transform: `translate(-50%,-50%) translate(${sx}px,${sy}px) scale(1.15)`, opacity: 1, offset: 0.28 },
        { transform: `translate(-50%,-50%) translate(${sx + (dx - sx) * 0.55}px,${sy + (dy - sy) * 0.45 - 40}px) scale(1)`, opacity: 1, offset: 0.65 },
        { transform: `translate(-50%,-50%) translate(${dx}px,${dy}px) scale(.55)`, opacity: 0.9 },
      ], { duration: 760, delay, easing: 'cubic-bezier(.45,.05,.55,.95)' });
      anim.onfinish = () => {
        c.remove(); sfx('coin');
        const t = balanceTarget();
        if (t) t.animate([{ scale: 1 }, { scale: 1.12 }, { scale: 1 }], { duration: 180, easing: 'ease-out' });
      };
    }
    buzz([10, 40, 10, 40, 10]);
  }

  let counting = null;
  // Animate every balance number on screen from `from` to `to`.
  function balanceFrom(from, to) {
    const fmt = (n) => Math.round(n).toLocaleString('en-US');
    const els = () => document.querySelectorAll('[data-bal-num]');
    if (counting) cancelAnimationFrame(counting.raf);
    if (reduceMotion()) { els().forEach((el) => { el.textContent = fmt(to); }); return; }
    els().forEach((el) => { el.textContent = fmt(from); });
    const up = to > from;
    const wait = up && flight ? Math.max(0, flight.lands - performance.now()) : 0;
    const dur = up ? Math.min(1100, 450 + Math.abs(to - from) * 0.4) : 420;
    const t0 = performance.now() + wait;
    const step = (now) => {
      const k = Math.min(1, Math.max(0, (now - t0) / dur));
      const e = 1 - (1 - k) ** 3;
      els().forEach((el) => { el.textContent = fmt(from + (to - from) * e); el.classList.toggle('fx-down', !up && k < 1); el.classList.toggle('fx-up', up && k > 0 && k < 1); });
      if (k < 1) counting = { raf: requestAnimationFrame(step) };
      else { counting = null; flight = null; }
    };
    counting = { raf: requestAnimationFrame(step) };
  }

  /* =====================================================================
     SMALL HELPERS FOR THE GAME
     ===================================================================== */
  // Text that floats from one element to another (e.g. "+30" from the question to your row).
  function flyText(text, from, to, cls = '') {
    const a = centerOf(resolve(from)); const b = centerOf(resolve(to));
    if (!a || reduceMotion()) return;
    const el = document.createElement('div');
    el.className = `fx-fly ${cls}`; el.textContent = text;
    el.style.left = `${a.x}px`; el.style.top = `${a.y}px`;
    phone().appendChild(el);
    const dx = b ? b.x - a.x : 0; const dy = b ? b.y - a.y : -60;
    el.animate([
      { transform: 'translate(-50%,-50%) scale(.5)', opacity: 0 },
      { transform: 'translate(-50%,-50%) translate(0,-24px) scale(1.35)', opacity: 1, offset: 0.25 },
      { transform: `translate(-50%,-50%) translate(${dx}px,${dy}px) scale(.8)`, opacity: 0.9 },
    ], { duration: 1100, easing: 'cubic-bezier(.5,0,.4,1)' }).onfinish = () => el.remove();
  }
  // A short label that pops next to an element ("You passed Maya!").
  function callout(text, near, cls = '') {
    const p = centerOf(resolve(near));
    if (!p) return;
    const el = document.createElement('div');
    el.className = `fx-callout ${cls}`; el.textContent = text;
    el.style.left = '50%'; el.style.top = `${Math.max(70, p.y - 34)}px`;
    phone().appendChild(el);
    setTimeout(() => el.remove(), 2400);
  }
  // Small confetti burst on an element.
  function burst(near, colors = ['#F2B84B', '#8BEB6E', '#7FD8FF', '#FF7A7F', '#C9A2FF']) {
    const p = centerOf(resolve(near));
    if (!p || reduceMotion()) return;
    for (let i = 0; i < 18; i++) {
      const s = document.createElement('i');
      s.className = 'fx-spark'; s.style.left = `${p.x}px`; s.style.top = `${p.y}px`; s.style.background = colors[i % colors.length];
      phone().appendChild(s);
      const a = (i / 18) * Math.PI * 2 + Math.random() * 0.4; const r = 50 + Math.random() * 70;
      s.animate([
        { transform: 'translate(-50%,-50%) rotate(0deg)', opacity: 1 },
        { transform: `translate(-50%,-50%) translate(${Math.cos(a) * r}px,${Math.sin(a) * r + 30}px) rotate(${200 + Math.random() * 300}deg)`, opacity: 0 },
      ], { duration: 800 + Math.random() * 400, easing: 'cubic-bezier(.1,.7,.3,1)' }).onfinish = () => s.remove();
    }
  }
  // An emote that floats up the screen with the sender's avatar (Clash Royale style).
  // emoteHTML: an emote picture (<img>) or a plain emoji.
  function floatEmote(emoteHTML, avatarHTML, name, mine) {
    const el = document.createElement('div');
    el.className = `fx-emote ${mine ? 'mine' : ''}`;
    el.innerHTML = `<span class="fe-emoji">${emoteHTML}</span><span class="fe-who"><span class="fe-av">${avatarHTML}</span>${name.replace(/[<>&]/g, '')}</span>`;
    const x = mine ? 60 + Math.random() * 40 : 190 + Math.random() * 140; // yours rise from the emote button (left)
    el.style.left = `${x}px`; el.style.top = '640px';
    phone().appendChild(el);
    if (reduceMotion()) { setTimeout(() => el.remove(), 1800); return; }
    const drift = (Math.random() - 0.5) * 60;
    el.animate([
      { transform: 'translate(-50%,0) scale(.3)', opacity: 0 },
      { transform: 'translate(-50%,-40px) scale(1.2)', opacity: 1, offset: 0.12 },
      { transform: `translate(calc(-50% + ${drift / 2}px),-150px) scale(1) rotate(${drift / 6}deg)`, opacity: 1, offset: 0.55 },
      { transform: `translate(calc(-50% + ${drift}px),-300px) scale(.9) rotate(${-drift / 6}deg)`, opacity: 0 },
    ], { duration: 2400, easing: 'cubic-bezier(.3,.7,.4,1)' }).onfinish = () => el.remove();
  }

  function shake(el, strength = 6) {
    el = resolve(el);
    if (!el || reduceMotion()) return;
    const s = strength;
    el.animate([{ translate: '0 0' }, { translate: `${-s}px ${s / 2}px` }, { translate: `${s}px ${-s / 2}px` }, { translate: `${-s / 2}px ${s / 3}px` }, { translate: `${s / 2}px 0` }, { translate: '0 0' }], { duration: 420, easing: 'ease-out' });
  }

  window.FX = { sfx, buzz, coinsFrom, balanceFrom, flyText, callout, burst, shake, scale, floatEmote };
})();
