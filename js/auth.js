// Loading screen -> Sign in -> (Create account).
// Accounts live on the server (js/server.js). When it cannot be reached, the same screens open the local
// demo instead (js/session.js), and nothing is sent anywhere.
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const I = (p, c = '#9DB5A6', s = 20, w = 2.2) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
  const P = {
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2.5"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17 17 0 0 0 2 12s3.6 7 10 7a9.7 9.7 0 0 0 4.4-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="m3 7 9 6 9-6"/>',
    phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
    anchor: '<circle cx="12" cy="5" r="2.5"/><path d="M12 7.5V21M5 12H3a9 9 0 0 0 18 0h-2M8 10h8"/>',
    cake: '<path d="M4 21V13a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8"/><path d="M4 16c2 1 4 1 6 0s4-1 6 0 4 1 4 0"/><path d="M2 21h20M12 11V7M12 4.5v.01"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    swords: '<path d="M14.5 17.5 3 6V3h3l11.5 11.5"/><path d="m13 19 6-6"/><path d="m16 16 4 4"/><path d="m19 21 2-2"/><path d="M14.5 6.5 18 3h3v3l-3.5 3.5"/><path d="m5 14 4 4"/><path d="m7 17-3 3"/><path d="m3 19 2 2"/>',
    check: '<path d="M5 12.5 10 17 19 7"/>',
    chest: '<rect x="3" y="9" width="18" height="11" rx="2"/><path d="M3 13h18M5 9a7 7 0 0 1 14 0"/><rect x="10" y="11.5" width="4" height="4" rx="1"/>',
  };
  const status = `<div class="auth-status"><span>9:41</span><svg width="68" height="12" viewBox="0 0 68 12"><rect x="0" y="8" width="3" height="4" rx="1" fill="#fff"/><rect x="5" y="6" width="3" height="6" rx="1" fill="#fff"/><rect x="10" y="3" width="3" height="9" rx="1" fill="#fff"/><rect x="15" y="0" width="3" height="12" rx="1" fill="#fff"/><path d="M25 4.5a9 9 0 0 1 12 0M27.5 7a5.5 5.5 0 0 1 7 0" stroke="#fff" stroke-width="1.8" fill="none" stroke-linecap="round"/><circle cx="31" cy="10" r="1.4" fill="#fff"/><rect x="42.5" y=".5" width="22" height="11" rx="3" stroke="#fff" stroke-opacity=".5" fill="none"/><rect x="44.5" y="2.5" width="16" height="7" rx="1.6" fill="#fff"/></svg></div>`;
  const logo = `<div class="logo"><h1>SHARKO</h1><span>MATCH PARTY</span></div>`;
  const BG = 'assets/img/loading-bg.jpg';

  const KEY = 'sharko.auth.v1';
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { /* ignore */ }
  if (!saved || typeof saved !== 'object') saved = {};
  const escA = (v) => VALID.clean(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = (o) => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { /* ignore */ } };

  const phone = () => $('#phone');
  const show = (id, html) => {
    let el = document.getElementById(id);
    if (!el) { el = document.createElement('section'); el.id = id; el.className = 'auth'; phone().appendChild(el); }
    el.classList.remove('leaving');
    el.innerHTML = html;
    return el;
  };
  const hide = (id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('leaving');
    setTimeout(() => el.remove(), 450);
  };
  const toast = (m) => window.APP && APP.toast(m);

  /* ---------- the server ---------- */
  const OFFLINE = 'No connection to the server. Playing the demo on this device.';
  // While the loading screen shows: is there a server, and is somebody still signed in?
  async function connect() {
    if (!(await SRV.probe())) return null;
    if (!SRV.hasSession()) return null;
    try { return await SRV.start(); } catch (e) { return null; }
  }
  // A link from a friend (?friend=CODE) sends them a friend request once you are signed in.
  async function friendLink() {
    const at = new URL(location.href); const code = at.searchParams.get('friend');
    if (!code) return;
    at.searchParams.delete('friend'); try { history.replaceState(null, '', at); } catch (e) { /* not allowed in a frame */ }
    const r = await SRV.act('add_friend', { p_who: VALID.clean(code).slice(0, 12) });
    if (r) toast(r.status === 'accepted' ? `You and ${r.name} are now friends` : `Friend request sent to ${r.name}`);
  }
  // On the server you are in: open Home.
  function board(msg) { enter(SRV.me().name, msg); setTimeout(friendLink, 1500); }

  /* ---------- Loading ---------- */
  const TIPS = ['Waking up Sharko…', 'Polishing the crystals…', 'Loading tonight\'s matches…', 'Filling the treasure chest…', 'Ready!'];
  function loading() {
    let signedIn; let checked = false;
    connect().then((me) => { signedIn = me; checked = true; });
    const el = show('auth-loading', `<img class="auth-bg" src="${BG}" alt="">${status}${logo}
      <div class="load-wrap">
        <div class="load-row"><span class="load-tip" id="load-tip">${TIPS[0]}</span><span class="load-pct" id="load-pct">0%</span></div>
        <div class="load-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" aria-label="Loading"><i id="load-fill"></i></div>
        <div class="load-ver">v1.0.0 · DEMO BUILD</div>
      </div>`);
    const fast = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const total = fast ? 1200 : 5200;
    // Uneven speed so it feels like real loading: quick start, a pause, then a run to 100.
    const ease = (t) => (t < 0.45 ? t * 1.35 : t < 0.6 ? 0.6075 + (t - 0.45) * 0.4 : 0.6675 + (t - 0.6) * 0.83125);
    const start = performance.now();
    const fill = $('#load-fill', el); const pct = $('#load-pct', el); const tip = $('#load-tip', el); const bar = $('.load-bar', el);
    const step = (now) => {
      const t = Math.min(1, (now - start) / total);
      const v = Math.round(Math.min(1, ease(t)) * 100);
      fill.style.width = `${v}%`;
      pct.textContent = `${v}%`;
      bar.setAttribute('aria-valuenow', v);
      tip.textContent = TIPS[Math.min(TIPS.length - 1, Math.floor(v / 25))];
      if (t < 1) requestAnimationFrame(step);
      else {
        const done = () => {
          if (!checked) { setTimeout(done, 100); return; } // a slow network
          if (signedIn) board(`Welcome back, ${signedIn.name}!`); else login();
          hide('auth-loading');
        };
        setTimeout(done, 600);
      }
    };
    requestAnimationFrame(step);
  }

  /* ---------- Sign in ---------- */
  function login(note) {
    const server = SRV.reachable();
    const known = saved.remember && saved.name && (!server || saved.name.includes('@')) ? escA(saved.name) : '';
    const shark = window.PS && PS.animal ? PS.animal(VALID.oneOf(saved.animal, CREW, 'shark')) : '';
    const bubbles = Array.from({ length: 12 }, (_, i) => {
      const size = 6 + ((i * 7) % 14);
      return `<b style="left:${(i * 37) % 100}%;width:${size}px;height:${size}px;animation-duration:${7 + (i % 5) * 1.6}s;animation-delay:-${(i * 1.3) % 9}s"></b>`;
    }).join('');
    const el = show('auth-login', `<div class="rays"><i style="left:40px;width:60px;transform:rotate(18deg)"></i><i style="left:160px;width:40px;transform:rotate(12deg)"></i><i style="left:270px;width:70px;transform:rotate(8deg)"></i></div>
      <div class="bubbles">${bubbles}</div>
      <div class="login-scroll">${status}
        <div class="login-hero">
          <div class="hero-ring"><div class="inner">${shark}</div><span class="gem" style="left:-5px;top:50px"></span><span class="gem" style="right:-5px;top:30px"></span></div>
          ${logo}
          <p class="tagline">Watch together. Win together.</p>
        </div>
        <form class="login-form" id="login-form" novalidate>
          <div class="plate">WELCOME BACK!</div>
          <div class="field"><label for="li-name">${server ? 'Email' : 'Captain name or email'}</label>
            <div class="input">${I(P.user)}<input id="li-name" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="254" placeholder="${server ? 'you@example.com' : 'CaptainOr'}" aria-describedby="li-name-err" value="${known}"></div>
            <div class="err" id="li-name-err" role="alert"></div></div>
          <div class="field"><label for="li-pass">Password</label>
            <div class="input">${I(P.lock)}<input id="li-pass" type="password" autocomplete="current-password" placeholder="••••••••" aria-describedby="li-pass-err li-pass-caps"><button type="button" class="eye" data-eye="li-pass" aria-label="Show password">${I(P.eye)}</button></div>
            <div class="caps" id="li-pass-caps" hidden>⇪ Caps Lock is on</div><div class="err" id="li-pass-err" role="alert"></div></div>
          <div class="row-between">
            <label class="check"><input type="checkbox" id="li-remember" ${saved.remember !== false ? 'checked' : ''}>Remember me</label>
            <button type="button" class="link" id="li-forgot">Forgot password?</button>
          </div>
          <button class="bigbtn" type="submit" id="li-go">${I(P.anchor, '#0B1A12', 22, 2.8)} SET SAIL</button>
          <div class="divider">or</div>
          <div class="alt">
            <button type="button" class="altbtn teal" id="li-phone">${I(P.phone, '#fff', 18, 2.6)} PHONE</button>
            <button type="button" class="altbtn purple" id="li-guest">${I(P.swords, '#C6F24A', 18, 2.6)} GUEST</button>
          </div>
        </form>
        <div class="switch-line">New to the crew? <button type="button" class="link" id="li-signup">Create account ›</button></div>
      </div>`);
    wireEyes(el);
    const form = liveForm(el, {
      'li-name': (v) => (SRV.reachable() ? VALID.email(v) : VALID.login(v)).error,
      'li-pass': (v) => VALID.loginPassword(v).error,
    });
    // The answer is the same whether or not the account exists, so nobody can use it to look up emails.
    const resetLimit = VALID.limiter(3, 60000);
    $('#li-forgot', el).onclick = () => {
      if (SRV.reachable()) { toast('Password reset by email is not ready yet.'); return; }
      const r = VALID.email($('#li-name', el).value);
      if (r.error) { form.fail('li-name', 'Enter your email here first, then tap "Forgot password?".'); return; }
      const wait = resetLimit();
      if (wait) { form.fail('li-name', `Too many tries. Wait ${Math.ceil(wait / 1000)} seconds.`); return; }
      form.fail('li-name', '', false);
      toast('If this email has an account, a reset link is on its way (demo)');
    };
    $('#li-phone', el).onclick = () => toast('Phone sign-in is not part of this demo');
    $('#li-guest', el).onclick = () => { if (!form.sent()) form.busy($('#li-guest', el), 'BOARDING…', async () => {
      if (SRV.guestsAllowed() || (!SRV.reachable() && await SRV.probe() && SRV.guestsAllowed())) {
        try { await SRV.guest(); board('Sailing as a guest'); } catch (e) { form.idle(); toast(e.message); }
        return;
      }
      if (!SESSION.guest()) enter('Guest', 'Sailing as a guest');
    }); };
    $('#li-signup', el).onclick = () => signup();
    $('#login-form', el).onsubmit = (e) => {
      e.preventDefault();
      if (form.sent() || !form.check()) return;
      const name = VALID.login($('#li-name', el).value).value;
      const remember = $('#li-remember', el).checked;
      if (SRV.reachable()) {
        form.busy($('#li-go', el), 'BOARDING…', async () => {
          try {
            const me = await SRV.signIn(name, $('#li-pass', el).value, remember);
            saved = { ...saved, name: remember ? name : '', remember }; store(saved);
            board(`Welcome back, ${me.name}!`);
          } catch (e) { form.idle(); if (e.code === 'invalid_credentials') form.fail('li-pass', e.message); else form.fail('li-name', e.message, false); }
        });
        return;
      }
      const display = SESSION.nameOf(name) || VALID.displayName(name);
      store({ ...saved, name: remember ? name : '', remember });
      form.busy($('#li-go', el), 'BOARDING…', () => { if (!SESSION.signIn(name, display)) enter(display, `Welcome back, ${display}!`); });
    };
    if (note || !server) setTimeout(() => toast(note || OFFLINE), 500);
  }

  /* ---------- Sign up ---------- */
  const TEAMS = [['MTA', 'Maccabi TA', '#FFD84D', '#1B2B5A'], ['HBS', "H. Be'er Sheva", '#E24A4A', '#fff'], ['MHA', 'Maccabi Haifa', '#2FBF6A', '#fff'], ['LIV', 'Liverpool', '#E0414B', '#fff'], ['RMA', 'Real Madrid', '#FFFFFF', '#1B2B5A'], ['BAR', 'Barcelona', '#C23B6A', '#fff'], ['MCI', 'Man City', '#8FD3FF', '#fff']];
  const CREW = ['shark', 'octopus', 'turtle', 'crab', 'puffer'];
  function signup() {
    const su = { animal: 'shark', team: 'MTA' };
    const range = VALID.birthdayRange();
    const avatar = (k) => (window.PS && PS.animal ? PS.animal(k) : '');
    const kind = (k) => { const a = window.PS && PS.animalInfo ? PS.animalInfo(k) : null; return a ? (a.kind === 'Pufferfish' ? 'Puffer' : a.kind) : k; };
    const el = show('auth-signup', `<img class="auth-bg" src="${BG}" alt="">
      <div class="su-scroll">${status}
        <div class="su-top"><button type="button" class="iconbtn" id="su-back" aria-label="Back to sign in">${I(P.back, '#D6F57A', 24, 2.6)}</button></div>
        <div class="woodsign"><b>JOIN THE CREW</b></div>
        <div class="bonus"><div class="chest">${I(P.chest, '#FCE39A', 24, 2.2)}</div><div><b>WELCOME BONUS +500</b><small>Free coins when you create your account</small></div></div>

        <div class="su-sec">PICK YOUR CREW <small>You can change it later</small></div>
        <div class="crew-picks" id="su-crew"></div>

        <form id="su-form" novalidate>
          <div class="su-sec">YOUR DETAILS</div>
          <div class="su-card">
            <div class="field"><label for="su-name">Captain name</label>
              <div class="input">${I(P.user)}<input id="su-name" maxlength="16" autocomplete="nickname" autocapitalize="none" spellcheck="false" placeholder="e.g. CaptainOr" aria-required="true" aria-describedby="su-name-err"></div><div class="err" id="su-name-err" role="alert"></div></div>
            <div class="field"><label for="su-email">Email</label>
              <div class="input">${I(P.mail)}<input id="su-email" type="email" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="254" placeholder="you@example.com" aria-required="true" aria-describedby="su-email-err su-email-hint"></div><div class="err" id="su-email-err" role="alert"></div><button type="button" class="hint" id="su-email-hint" hidden></button></div>
            <div class="field"><label for="su-pass">Password</label>
              <div class="input">${I(P.lock)}<input id="su-pass" type="password" autocomplete="new-password" placeholder="At least 8 characters" aria-required="true" aria-describedby="su-pass-err su-rules su-pass-caps"><button type="button" class="eye" data-eye="su-pass" aria-label="Show password">${I(P.eye)}</button></div>
              <div class="strength" id="su-strength"><i></i><i></i><i></i><i></i><span></span></div><ul class="rules" id="su-rules"></ul><div class="caps" id="su-pass-caps" hidden>⇪ Caps Lock is on</div><div class="err" id="su-pass-err" role="alert"></div></div>
            <div class="field"><label for="su-bday">Birthday</label>
              <div class="input">${I(P.cake)}<input id="su-bday" type="date" autocomplete="bday" min="${range.min}" max="${range.max}" aria-required="true" aria-describedby="su-bday-err"></div><div class="err" id="su-bday-err" role="alert"></div></div>
          </div>

          <div class="su-sec">FAVORITE TEAM</div>
          <div class="su-teams" id="su-teams"></div>

          <label class="check terms"><input type="checkbox" id="su-terms" aria-describedby="su-terms-err"><span>I am 18 or older and agree to the Terms and Privacy Policy</span></label>
          <div class="err" id="su-terms-err" role="alert" style="margin:6px 20px 0"></div>
          <button class="bigbtn su-cta" type="submit" id="su-go">${I(P.check, '#0B1A12', 22, 3.2)} CREATE ACCOUNT</button>
          <div class="switch-line">Already in the crew? <button type="button" class="link" id="su-login">Sign in ›</button></div>
        </form>
      </div>`);
    const renderCrew = () => {
      $('#su-crew', el).innerHTML = CREW.map((k) => `<div class="cp ${k === su.animal ? 'sel' : ''}" data-k="${k}"><div class="pa">${avatar(k)}</div><span>${kind(k)}</span>${k === su.animal ? `<div class="tick">${I(P.check, '#fff', 12, 3.4)}</div>` : ''}</div>`).join('');
    };
    const renderTeams = () => {
      $('#su-teams', el).innerHTML = TEAMS.map(([k, n, c, t]) => `<button type="button" class="su-team ${k === su.team ? 'on' : ''}" data-k="${k}">${crestImg(k) ? `<i class="img">${crestImg(k)}</i>` : `<i style="background:${c};color:${t}">${k}</i>`}${n}</button>`).join('');
    };
    renderCrew(); renderTeams(); wireEyes(el);
    $('#su-crew', el).onclick = (e) => { const c = e.target.closest('.cp'); if (c) { su.animal = c.dataset.k; renderCrew(); } };
    $('#su-teams', el).onclick = (e) => { const c = e.target.closest('.su-team'); if (c) { su.team = c.dataset.k; renderTeams(); } };
    $('#su-back', el).onclick = () => hide('auth-signup');
    $('#su-login', el).onclick = () => hide('auth-signup');
    const val = (id) => $(`#${id}`, el).value;
    const about = () => ({ name: val('su-name'), email: val('su-email') });
    const form = liveForm(el, {
      'su-name': (v) => { const r = VALID.name(v); return r.error || (!SRV.reachable() && SESSION.exists(r.value) ? 'This captain name is taken. Sign in, or pick another one.' : ''); },
      'su-email': (v) => { const r = VALID.email(v); return r.error || (!SRV.reachable() && SESSION.exists(r.value) ? 'This email already has an account. Sign in instead.' : ''); },
      'su-pass': (v) => VALID.password(v, about()).error,
      'su-bday': (v, inp) => (inp.validity.badInput ? 'Enter your full birthday.' : VALID.birthday(v).error),
      'su-terms': (v, inp) => (inp.checked ? '' : 'Accept the terms to continue.'),
    }, (id) => {
      if (id === 'su-email') $('#su-email-hint', el).hidden = true; // comes back after leaving the field
      if (id !== 'su-bday' && id !== 'su-terms') { strength(el, val('su-pass'), about()); if (id !== 'su-pass') form.recheck('su-pass'); }
    });
    strength(el, '', {});
    $('#su-email', el).addEventListener('blur', () => setTimeout(() => { if (el.isConnected) emailHint(el); }, 160));
    $('#su-email-hint', el).onclick = (e) => { $('#su-email', el).value = e.currentTarget.dataset.v; form.changed('su-email'); };
    $('#su-form', el).onsubmit = (e) => {
      e.preventDefault();
      if (form.sent() || !form.check()) return;
      const name = VALID.name(val('su-name')).value;
      if (SRV.reachable()) {
        const email = VALID.email(val('su-email')).value;
        form.busy($('#su-go', el), 'CREATING…', async () => {
          try {
            const inside = await SRV.signUp({ name, email, password: val('su-pass'), animal: su.animal, team: su.team, birthday: VALID.birthday(val('su-bday')).value });
            saved = { name: email, remember: true, animal: su.animal }; store(saved);
            hide('auth-signup');
            if (inside) board(`Welcome aboard, ${name}! +500 coins`);
            else login(`Almost there! Open the link we sent to ${email}, then sign in here.`);
          } catch (e) { form.idle(); if (e.field) form.fail(`su-${e.field}`, e.message); else toast(e.message); }
        });
        return;
      }
      form.busy($('#su-go', el), 'CREATING…', () => {
        store({ name, remember: true, animal: su.animal });
        const start = { name, email: VALID.email(val('su-email')).value, birthday: VALID.birthday(val('su-bday')).value, animal: su.animal, team: su.team };
        if (SESSION.signUp(start, 500)) return;
        PS.setAnimal(su.animal); APP.addCoins(500); hide('auth-signup'); enter(name, `Welcome aboard, ${name}! +500 coins`); // storage is blocked
      });
    };
  }

  /* ---------- helpers ---------- */
  function wireEyes(el) {
    el.querySelectorAll('[data-eye]').forEach((b) => {
      b.onclick = () => {
        const inp = document.getElementById(b.dataset.eye);
        const showIt = inp.type === 'password';
        inp.type = showIt ? 'text' : 'password';
        b.innerHTML = I(showIt ? P.eyeOff : P.eye);
        b.setAttribute('aria-label', showIt ? 'Hide password' : 'Show password');
      };
    });
  }
  // Checks fields while people fill them in. An error shows only after leaving a field (not while still typing in it)
  // and goes away as soon as the text is fixed. rules: { inputId: (value, input) => error text or '' }
  function liveForm(el, rules, onChange) {
    const seen = new Set(); let sending = false; let busyBtn = null;
    const inp = (id) => $(`#${id}`, el);
    const paint = (id, msg) => {
      const i = inp(id); const e = $(`#${id}-err`, el); const box = i.closest('.input');
      if (e.textContent !== msg) e.textContent = msg;
      i.setAttribute('aria-invalid', String(!!msg));
      if (box) { box.classList.toggle('bad', !!msg); box.classList.toggle('ok', !msg && seen.has(id) && !!i.value); }
    };
    const test = (id) => { const msg = rules[id](inp(id).value, inp(id)); paint(id, msg); return msg; };
    const changed = (id) => { if (seen.has(id)) test(id); if (onChange) onChange(id); };
    Object.keys(rules).forEach((id) => {
      const i = inp(id);
      i.addEventListener(i.type === 'checkbox' ? 'change' : 'input', () => changed(id));
      // A short wait, so a new error line does not push a button away while it is being clicked.
      i.addEventListener('blur', () => { if (i.value && i.type !== 'checkbox') setTimeout(() => { if (i.isConnected && !sending && document.activeElement !== i) { seen.add(id); test(id); } }, 160); });
      const caps = $(`#${id}-caps`, el);
      if (caps) {
        const look = (e) => { if (e.getModifierState) caps.hidden = !e.getModifierState('CapsLock'); };
        i.addEventListener('keydown', look); i.addEventListener('keyup', look); i.addEventListener('blur', () => { caps.hidden = true; });
      }
    });
    const focus = (id) => { inp(id).focus(); inp(id).scrollIntoView({ block: 'center', behavior: 'smooth' }); };
    return {
      changed,
      recheck: (id) => { if (seen.has(id)) test(id); },
      // Checks everything and goes to the first problem.
      check() {
        const wrong = Object.keys(rules).filter((id) => { seen.add(id); return test(id); });
        if (wrong.length) focus(wrong[0]);
        return !wrong.length;
      },
      fail(id, msg, go = true) { seen.add(id); paint(id, msg); if (go) focus(id); },
      // True once the form was sent, so a double click or Enter cannot send it twice.
      sent: () => sending,
      busy(btn, label, done) {
        sending = true; busyBtn = { btn, html: btn.innerHTML }; btn.classList.add('busy'); btn.disabled = true; btn.setAttribute('aria-busy', 'true'); btn.textContent = label;
        setTimeout(done, 700);
      },
      // The server said no: the form can be sent again.
      idle() {
        sending = false; if (!busyBtn) return;
        const { btn, html } = busyBtn; busyBtn = null;
        btn.classList.remove('busy'); btn.disabled = false; btn.removeAttribute('aria-busy'); btn.innerHTML = html;
      },
    };
  }
  function emailHint(el) {
    const b = $('#su-email-hint', el); const fix = VALID.emailSuggestion($('#su-email', el).value);
    b.hidden = !fix; b.dataset.v = fix; b.textContent = fix ? `Did you mean ${fix}?` : '';
  }
  function strength(el, v, about) {
    const s = VALID.passwordScore(v, about);
    const colors = ['', '#E5484D', '#FF9A3C', '#F2C14E', '#4ADE80'];
    el.querySelectorAll('#su-strength i').forEach((b, i) => { b.style.background = i < s ? colors[s] : ''; });
    $('#su-strength span', el).textContent = ['', 'Weak', 'Okay', 'Good', 'Strong'][s];
    $('#su-rules', el).innerHTML = VALID.passwordChecks(v, about).map((c) => `<li class="${c.ok ? 'ok' : ''}">${I(c.ok ? P.check : '<circle cx="12" cy="12" r="8"/>', c.ok ? '#8BEB6E' : '#7F95A0', 13, 3)}<span>${c.label}</span></li>`).join('');
  }
  function enter(name, msg) {
    APP.setUser(name);
    APP.go('home');
    hide('auth-login');
    setTimeout(() => toast(msg), 300);
  }

  window.AUTH = {
    logout() {
      if (SRV.on()) {
        const out = () => { try { sessionStorage.setItem(OUT, '1'); } catch (e) { /* blocked: the loading screen shows */ } SRV.signOut(); };
        if (SRV.me().guest) APP.ask('LOG OUT?', 'You are playing as a guest. If you log out, this guest and its coins are gone for good.', 'LOG OUT', out); else out();
        return;
      }
      login();
      setTimeout(() => toast('You signed out'), 400);
    },
  };

  // Signed out a moment ago: show the sign-in screen without the loading screen.
  const OUT = 'sharko.out.v1'; let signedOut = false;
  try { signedOut = !!sessionStorage.getItem(OUT); sessionStorage.removeItem(OUT); } catch (e) { /* blocked */ }

  // The page reloaded to change player: go straight in, without the loading and sign-in screens again.
  const hello = SESSION.arrived();
  const page = document.documentElement.classList;
  if (hello) {
    const slow = new Promise((ok) => setTimeout(ok, 2500)); // never keep the player waiting for a slow picture
    APP.setUser(APP.userName()); APP.go('home');
    const pictures = Promise.all([...document.querySelectorAll('#screen-home img')].map((img) => img.decode().catch(() => {}))); // only what Home shows
    Promise.race([Promise.all([pictures, document.fonts ? document.fonts.ready : null]), slow]).then(() => {
      page.add('ready'); setTimeout(() => page.remove('boarding', 'ready'), 350);
      enter(APP.userName(), hello.msg);
      if (hello.bonus) setTimeout(() => APP.addCoins(hello.bonus), 500);
    });
  } else {
    page.remove('boarding');
    if (signedOut) { page.add('boarding'); SRV.probe().then(() => { login('You signed out'); page.remove('boarding'); }); } else loading();
  }
})();
