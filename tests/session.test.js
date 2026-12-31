const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const code = fs.readFileSync(path.join(__dirname, '../js/session.js'), 'utf8');
// A tiny browser: storage that lives on, and a page that can be loaded again.
function browser(items = {}) {
  const m = new Map(Object.entries(items)); let reloads = 0;
  const localStorage = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } };
  const b = {
    m, get reloads() { return reloads; },
    load() { const w = { localStorage, location: { reload() { reloads++; } }, addEventListener() {} }; w.window = w; vm.runInNewContext(code, w); b.S = w.SESSION; return b; },
    data: () => JSON.parse(m.get('sharko.demo.v1')),
    earn(n) { const d = b.data(); d.balance += n; m.set('sharko.demo.v1', JSON.stringify(d)); },
  };
  return b.load();
}

test('a guest never gets or changes the data of the captain who played before', () => {
  const b = browser({ 'sharko.demo.v1': JSON.stringify({ name: 'sagi', balance: 2027 }), 'sharko.lobby.v1': '{"x":1}' });
  assert.equal(b.S.guest(), true); b.load();
  assert.deepEqual([b.data().name, b.data().balance, b.m.has('sharko.lobby.v1'), b.S.isGuest()], ['Guest', 1250, false, true]);
  b.earn(9000);
  assert.equal(b.S.signIn('SAGI', 'SAGI'), true); b.load();
  assert.deepEqual([b.data().name, b.data().balance, b.m.get('sharko.lobby.v1')], ['sagi', 2027, '{"x":1}']);
  b.S.guest(); b.load(); assert.equal(b.data().balance, 1250, 'every guest starts fresh');
});

test('captains are separate, and found by name or email', () => {
  const b = browser();
  b.S.signUp({ name: 'Dana', email: 'dana@example.com', animal: 'crab', team: 'LIV', birthday: '1999-05-20' }, 500); b.load();
  assert.equal(b.S.arrived().bonus, 500);
  const p = JSON.parse(b.m.get('sharko.profile.v1')); assert.deepEqual([p.animal, p.details.team, p.details.email], ['crab', 'LIV', 'dana@example.com']);
  b.earn(500); b.S.signIn('or', 'or'); b.load(); assert.deepEqual([b.data().name, b.data().balance], ['or', 1250]);
  assert.ok(b.S.exists('dana') && b.S.taken('Dana@Example.com') && !b.S.taken('OR'));
  b.S.signIn('dana@example.com', 'dana'); b.load(); assert.deepEqual([b.data().name, b.data().balance], ['Dana', 1750]);
  assert.equal(b.S.arrived().msg, 'Welcome back, Dana!');
  b.S.update('Dana2', 'd2@example.com'); assert.ok(b.S.exists('dana2') && !b.S.exists('dana'));
  assert.equal(b.S.signIn('dana2', 'dana2'), false, 'already the current captain');
  b.load(); assert.equal(b.S.arrived(), null); assert.equal(b.data().balance, 1750);
});

test('damaged or blocked storage does not break the page', () => {
  const b = browser({ 'sharko.saves.v1': '{oops', 'sharko.next.v1': '7', 'sharko.player.v1': 'gone', 'sharko.demo.v1': 'x' });
  assert.equal(b.S.arrived(), null); b.S.guest(); b.load(); assert.equal(b.data().name, 'Guest');
  const w = { location: { reload() { throw new Error('should not reload'); } }, addEventListener() {}, get localStorage() { throw new Error('blocked'); } }; w.window = w;
  vm.runInNewContext(code, w); assert.equal(w.SESSION.guest(), false); assert.equal(w.SESSION.signIn('a', 'a'), false);
});
