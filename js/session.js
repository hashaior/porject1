// Who is playing in this browser. Every captain has their own coins, avatar, stats, level and lobby,
// and a guest always starts fresh and never sees or changes a captain's data.
//
// The other scripts read their saved data once, when the page loads. So changing player means: remember who comes
// next, reload the page, and swap the saved data here, before any other script runs (this file loads first).
// With a real backend this file goes away: the data will come from the signed-in account.
(function (root) {
  'use strict';

  const DATA = ['sharko.demo.v1', 'sharko.profile.v1', 'sharko.stats.v1', 'sharko.levels.v1', 'sharko.boosters.v1', 'sharko.lobby.v1', 'sharko.wheel.v1', 'sharko.games.v1'];
  const SAVES = 'sharko.saves.v1'; // { id: { name, email, data: { key: text } } }
  const NOW = 'sharko.player.v1'; // id of the player whose data is in the DATA keys
  const NEXT = 'sharko.next.v1'; // the player to switch to on the next load
  const GUEST = 'guest';

  // Some browsers block storage. Then nothing is saved, and there is only the player in memory.
  let store; try { store = root.localStorage; } catch (e) { /* blocked */ }
  store = store || { getItem: () => null, setItem() { throw new Error('storage is blocked'); }, removeItem() {} };
  const read = (k, fallback) => { try { const v = JSON.parse(store.getItem(k)); return v && typeof v === 'object' ? v : fallback; } catch (e) { return fallback; } };
  const write = (k, v) => store.setItem(k, JSON.stringify(v));
  const low = (v) => String(v || '').trim().toLowerCase();
  const newId = () => `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const current = () => { try { return store.getItem(NOW) || ''; } catch (e) { return ''; } };

  // Find a captain on this device by name or email.
  function find(login) {
    const k = low(login); const saves = read(SAVES, {});
    return (k && Object.keys(saves).find((id) => low(saves[id].name) === k || low(saves[id].email) === k)) || '';
  }

  // What a player starts with. `history` keeps the demo's example numbers (a captain who has played before);
  // guests and new accounts start from zero.
  function starter({ name, email = '', animal = 'shark', team = 'MTA', birthday = '', history }) {
    const data = {
      'sharko.demo.v1': { balance: 1250, name, notifSeen: false },
      'sharko.profile.v1': { animal, hat: history ? 'pirate' : null, details: { email, phone: '', country: 'Israel', team, birthday } },
    };
    if (!history) {
      data['sharko.stats.v1'] = { matches: 0, wins: 0, hosted: 0, bestStreak: 0, claimed: [], seen: [], fresh: true };
      data['sharko.levels.v1'] = { xp: 0, paid: 1 };
    }
    return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, JSON.stringify(v)]));
  }

  /* ---------- on load ---------- */
  // Data saved before players were separate belongs to the captain whose name is in it.
  function adoptOldData() {
    if (current() || !store.getItem('sharko.demo.v1')) return;
    const id = newId(); const saves = read(SAVES, {});
    saves[id] = { name: String(read('sharko.demo.v1', {}).name || 'CaptainOr'), email: String((read('sharko.profile.v1', {}).details || {}).email || ''), data: {} };
    write(SAVES, saves); store.setItem(NOW, id);
  }
  // Put the current player's data away and bring in the next one's. Returns the welcome to show, or null.
  function swap() {
    const next = read(NEXT, null); if (!next) return null;
    store.removeItem(NEXT);
    const saves = read(SAVES, {}); const old = current();
    if (saves[old]) saves[old].data = Object.fromEntries(DATA.map((k) => [k, store.getItem(k)]).filter(([, v]) => v !== null));
    const to = saves[next.id]; const data = to && to.data && Object.keys(to.data).length ? to.data : starter(next.start);
    if (to) to.data = {}; // while playing, the data lives in the DATA keys
    write(SAVES, saves);
    DATA.forEach((k) => { if (typeof data[k] === 'string') store.setItem(k, data[k]); else store.removeItem(k); });
    store.setItem(NOW, next.id);
    return { msg: String(next.msg || ''), bonus: next.bonus || 0 };
  }
  let arrived = null;
  try { adoptOldData(); arrived = swap(); } catch (e) { /* storage unavailable */ }

  /* ---------- used by sign in, sign up and the profile ---------- */
  // Returns true when the page is reloading with the new player, false when that player is already the current one.
  function go(id, start, msg, bonus) {
    if (id !== GUEST && id === current()) return false;
    try { write(NEXT, { id, start, msg, bonus }); } catch (e) { return false; }
    root.location.reload();
    return true;
  }
  function add(name, email) {
    const saves = read(SAVES, {}); const id = newId(); saves[id] = { name, email: email || '', data: {} };
    try { write(SAVES, saves); } catch (e) { /* go() then returns false */ }
    return id;
  }
  // Another tab changed player: follow it, so this tab does not save one player's data over another's.
  root.addEventListener('storage', (e) => { if (e.key === NOW && e.newValue && !store.getItem(NEXT)) root.location.reload(); });

  root.SESSION = {
    arrived: () => arrived,
    isGuest: () => current() === GUEST,
    // Is this name or email used by another captain on this device?
    taken(value) { const id = find(value); return !!id && id !== current(); },
    exists: (value) => !!find(value),
    nameOf(login) { const id = find(login); return id ? read(SAVES, {})[id].name : ''; },
    guest: () => go(GUEST, { name: 'Guest' }, 'Sailing as a guest', 0),
    signIn(login, name) {
      const email = login.includes('@') ? login : '';
      return go(find(login) || add(name, email), { name, email, history: true }, `Welcome back, ${SESSION.nameOf(login) || name}!`, 0);
    },
    signUp: (start, bonus) => go(add(start.name, start.email), start, `Welcome aboard, ${start.name}! +${bonus} coins`, bonus),
    // Keep the captain findable after the name or email is changed in Edit profile.
    update(name, email) { const saves = read(SAVES, {}); const me = saves[current()]; if (me) { Object.assign(me, { name, email }); try { write(SAVES, saves); } catch (e) { /* ignore */ } } },
  };
})(window);
