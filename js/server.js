// The connection to the Supabase project (database + sign-in). The rules of the game live in the
// database (supabase/migrations); this file signs players in, calls the database functions and hands
// the answers to the screens.
//
// Without a connection, and before anyone signs in, SRV.on() is false and every screen keeps working
// as the local demo.
(() => {
  'use strict';

  // The publishable key is meant for browsers: what each player may see or do is checked by the database.
  const CFG = window.SHARKO_SERVER || { url: 'https://yxblatveqzmjrjeraqxp.supabase.co', key: 'sb_publishable_lu2-96vpfIM66uGDlkCTkQ_MCBDeZ5-' };
  const KEY = 'sharko.server.v1';

  /* ---------- session ---------- */
  let session = null; // { access, refresh, exp (ms), id, email, guest }
  const stores = () => { const out = []; ['localStorage', 'sessionStorage'].forEach((k) => { try { out.push(window[k]); } catch (e) { /* blocked */ } }); return out; };
  const readSession = () => {
    for (const st of stores()) {
      try { const s = JSON.parse(st.getItem(KEY) || 'null'); if (s && typeof s.access === 'string' && typeof s.refresh === 'string') return s; } catch (e) { /* damaged */ }
    }
    return null;
  };
  let remember = true; // false: stay signed in only until the browser closes
  function writeSession(s) {
    session = s;
    const [local, tab] = stores();
    try {
      if (!s) { local.removeItem(KEY); tab.removeItem(KEY); return; }
      (remember ? local : tab).setItem(KEY, JSON.stringify(s)); (remember ? tab : local).removeItem(KEY);
    } catch (e) { /* storage is blocked: signed in until the page closes */ }
  }
  const toSession = (d) => ({ access: d.access_token, refresh: d.refresh_token, exp: Date.now() + (d.expires_in || 3600) * 1000, id: d.user && d.user.id, email: (d.user && d.user.email) || '', guest: !!(d.user && d.user.is_anonymous) });

  /* ---------- requests ---------- */
  // Errors have .message (safe to show), .status and .network (true when the server was not reached).
  function fail(message, extra) { return Object.assign(new Error(message), extra); }
  async function http(path, { method = 'POST', body, token, headers = {}, timeout = 12000 } = {}) {
    const stop = new AbortController(); const timer = setTimeout(() => stop.abort(), timeout);
    let res; let data = null;
    try {
      res = await fetch(CFG.url + path, {
        method, signal: stop.signal, cache: 'no-store',
        headers: { apikey: CFG.key, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    } catch (e) {
      throw fail('No connection. Check your internet and try again.', { network: true });
    } finally { clearTimeout(timer); }
    if (!res.ok) {
      const d = data || {};
      throw fail(d.msg || d.message || d.error_description || 'Something went wrong. Try again.', { status: res.status, code: d.error_code || d.code || d.error || '' });
    }
    return data;
  }
  let refreshing = null;
  function renew() {
    refreshing = refreshing || (async () => {
      const saved = readSession(); // another tab may have renewed it already
      if (saved && saved.id === session.id && saved.exp > Date.now() + 60000) { session = saved; return; }
      try {
        const d = await http('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: session.refresh } });
        writeSession(toSession(d));
      } catch (e) {
        if (!e.network && e.status >= 400 && e.status < 500 && e.status !== 429) { ended(); }
        throw e;
      }
    })().finally(() => { refreshing = null; });
    return refreshing;
  }
  // The session is no longer valid (signed out elsewhere, or the account was deleted).
  function ended() { const was = live; writeSession(null); stop(); if (was) location.reload(); }
  async function call(path, opts = {}) {
    if (!session) throw fail('Sign in first.');
    if (session.exp < Date.now() + 60000) await renew();
    try { return await http(path, { ...opts, token: session.access }); } catch (e) {
      if (e.status !== 401) throw e;
      session.exp = 0; await renew();
      return http(path, { ...opts, token: session.access });
    }
  }
  const rpc = (fn, args = {}) => call(`/rest/v1/rpc/${fn}`, { body: args });

  /* ---------- keeping the screens up to date ---------- */
  let live = false; // signed in and loaded
  let me = null; // the last app_state()
  let appSeq = 0; let appSeen = 0; let lobbySeq = 0; let lobbySeen = 0;
  let appTimer; let lobbyTimer; let fixturesAt = 0;
  // Answers can arrive out of order: an older one never replaces a newer one.
  async function refresh(opts = {}) {
    const n = ++appSeq; const s = await rpc('app_state');
    if (n < appSeen || !session) return me;
    appSeen = n; me = s; show(s, opts);
    return s;
  }
  function show(s, opts) {
    s.endsAt = s.day_ends * 1000;
    PS.hydrate({ ...s, email: session.email });
    STATS.hydrate(s.stats, s.claimed);
    LEVELS.hydrate(s.xp);
    GAME.hydrate(s.boosters);
    APP.hydrate(s, opts);
    WHEEL.refresh();
    if (window.HOME) HOME.render();
  }
  async function lobby() {
    clearTimeout(lobbyTimer);
    const n = ++lobbySeq;
    try {
      const s = await rpc('lobby_state');
      if (n >= lobbySeen && session) { lobbySeen = n; LOBBY.sync(s); }
    } finally { if (live) planLobby(); }
  }
  function planLobby() {
    clearTimeout(lobbyTimer);
    const L = LOBBY.state(); if (!L || !L.server) return;
    let wait = 2200;
    if (L.phase === 'live') wait = Math.max(250, Math.min(1000, L.next * 1000 + 80));
    else if (L.phase === 'final') return;
    if (document.hidden) wait = Math.max(wait, 5000);
    lobbyTimer = setTimeout(() => lobby().catch(() => {}), wait);
  }
  function planApp() {
    clearTimeout(appTimer);
    appTimer = setTimeout(async () => {
      if (!document.hidden) {
        try { await refresh(); if (Date.now() - fixturesAt > 600000) await fixtures(); if (!LOBBY.isActive()) await lobby(); } catch (e) { /* try again next time */ }
      }
      if (live) planApp();
    }, 15000);
  }
  async function fixtures() { APP.setMatches(await rpc('fixtures')); fixturesAt = Date.now(); if (window.HOME) HOME.render(); }
  function stop() { live = false; clearTimeout(appTimer); clearTimeout(lobbyTimer); }

  // Load everything about the signed-in player and turn the screens over to the server.
  async function start() {
    const [s, fx, lb] = await Promise.all([rpc('app_state'), rpc('fixtures'), rpc('lobby_state')]);
    live = true; me = s; fixturesAt = Date.now();
    APP.setMatches(fx); show(s, { first: true }); LOBBY.sync(lb, true);
    planLobby(); planApp();
    return s;
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && live) { refresh().catch(() => {}); lobby().catch(() => {}); } });

  // Do something, then show the new state. Returns the answer, or null after telling the player what went wrong.
  let acting = 0;
  const busy = (on) => document.getElementById('phone').classList.toggle('srv-busy', on); // buttons fade while waiting
  async function act(fn, args, { from, lobby: withLobby = false } = {}) {
    if (acting) return null; // a double tap
    acting++; busy(true);
    try {
      const r = await rpc(fn, args);
      lobbySeen = lobbySeq + 1; appSeen = appSeq + 1; // whatever is on its way is older than this
      lobbySeq++; appSeq++;
      await Promise.all([refresh({ from }), withLobby ? lobby() : null]).catch(() => {});
      return r === null || r === undefined ? true : r;
    } catch (e) { APP.toast(e.message); return null; } finally { acting--; busy(false); }
  }

  /* ---------- signing in ---------- */
  let settings = null; // what the server allows, or null when it cannot be reached
  const AUTH_ERRORS = {
    invalid_credentials: 'Wrong email or password.', email_not_confirmed: 'Confirm your email first: open the link we sent you.',
    user_already_exists: 'This email already has an account. Sign in instead.', email_exists: 'This email already has an account.',
    over_email_send_rate_limit: 'Too many emails were sent. Try again in an hour.', over_request_rate_limit: 'Too many tries. Wait a few minutes.',
    weak_password: 'Pick a stronger password.', email_address_invalid: 'This email address does not work. Try another one.',
    email_address_not_authorized: 'We cannot send a confirmation email to this address yet.',
  };
  async function auth(path, body, opts = {}) {
    try { return await http(`/auth/v1/${path}`, { body, ...opts }); } catch (e) {
      if (AUTH_ERRORS[e.code]) e.message = AUTH_ERRORS[e.code];
      throw e;
    }
  }

  // Coming back from the link in a confirmation email: the session is in the address.
  const fromLink = new URLSearchParams(location.hash.slice(1));
  if (fromLink.get('access_token') && fromLink.get('refresh_token')) {
    session = { access: fromLink.get('access_token'), refresh: fromLink.get('refresh_token'), exp: Date.now() + 3000000, id: '', email: '', guest: false };
    history.replaceState(null, '', location.pathname + location.search);
  } else { session = readSession(); if (session) { const [local] = stores(); try { remember = !!local.getItem(KEY); } catch (e) { /* blocked */ } } }

  window.SRV = {
    on: () => live,
    me: () => me,
    hasSession: () => !!session,
    // Can the server be reached? Also learns if guests are allowed.
    async probe() {
      try { settings = await http('/auth/v1/settings', { method: 'GET', timeout: 4500 }); } catch (e) { settings = null; }
      return !!settings;
    },
    reachable: () => !!settings,
    guestsAllowed: () => !!(settings && settings.external && settings.external.anonymous_users),
    async start() {
      if (session && !session.id) { const u = await call('/auth/v1/user', { method: 'GET' }); writeSession({ ...session, id: u.id, email: u.email || '' }); }
      return start();
    },
    async signIn(email, password, keep = true) {
      const d = await auth('token?grant_type=password', { email, password });
      remember = keep; writeSession(toSession(d));
      return start();
    },
    async guest() {
      const d = await auth('signup', { data: {} });
      remember = true; writeSession(toSession(d));
      return start();
    },
    // Returns true when signed in, false when the player has to confirm the email first.
    async signUp({ name, email, password, animal, team, birthday }) {
      if (!(await http('/rest/v1/rpc/name_free', { body: { p_name: name } }))) throw fail('This captain name is taken. Pick another one.', { field: 'name' });
      const d = await auth('signup', { email, password, data: { username: name, animal, team, birthday } });
      if (d.access_token) { remember = true; writeSession(toSession(d)); await start(); return true; }
      if (d.identities && !d.identities.length) throw fail('This email already has an account. Sign in instead.', { field: 'email' });
      return false;
    },
    async changeEmail(email) { try { await call('/auth/v1/user', { method: 'PUT', body: { email } }); } catch (e) { if (AUTH_ERRORS[e.code]) e.message = AUTH_ERRORS[e.code]; throw e; } },
    async signOut() {
      stop();
      try { await call('/auth/v1/logout?scope=local', {}); } catch (e) { /* signed out here anyway */ }
      writeSession(null); location.reload();
    },
    rpc, act, refresh, lobby, planLobby,
    // Your look and settings are saved directly; the database checks that you own what you wear.
    async saveMe(fields) {
      try { await call(`/rest/v1/profiles?id=eq.${me.id}`, { method: 'PATCH', body: fields, headers: { Prefer: 'return=minimal' } }); Object.assign(me, fields); appSeen = ++appSeq; return true; } catch (e) { APP.toast(e.message); return false; }
    },
    message: (lobbyId, kind, body) => call('/rest/v1/lobby_messages', { body: { lobby_id: lobbyId, user_id: me.id, kind, body }, headers: { Prefer: 'return=minimal' } }),
  };
})();
