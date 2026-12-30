// Run: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const V = require('../js/validate.js');

const good = (rule, list) => list.forEach((x) => { const [i, out = i] = [].concat(x); const r = rule(i); assert.equal(r.error, '', `should pass: ${JSON.stringify(i)} -> ${r.error}`); assert.equal(r.value, out); });
const bad = (rule, list) => list.forEach((i) => assert.notEqual(rule(i).error, '', `should fail: ${JSON.stringify(i)}`));

test('name', () => {
  good(V.name, ['sagi', 'CaptainOr', 'Or 10', 'a.b-c_d', 'Dickson', 'Badminton', 'Scunthorpe', 'Modi', 'Helper', ['  Or   Cohen ', 'Or Cohen'], ['Or\u200BCap', 'OrCap']]);
  bad(V.name, ['', '  ', 'ab', 'a'.repeat(17), '12345', '.abc', 'abc-', 'a..b', 'a_-b', '<b>x</b>', "o'neil", 'שגיא', 'Аdmin', 'admin', 'ADMIN1', '4dm1n', 'a.d.m.i.n', 'Sharko', 'sharko team', 'Mod', 'fuckyou', 'F.u.c.k', 'sh1t', null, undefined]);
});

test('email', () => {
  good(V.email, ['a@b.co', 'or.captain+x@gmail.com', "o'neil@sub.example.co.il", [' Or@Gmail.COM ', 'or@gmail.com'], 'a@xn--4dbrk0ce.com']);
  bad(V.email, ['', 'a', 'a@', '@b.com', 'a@b', 'a b@c.com', 'a@@b.com', 'a@b@c.com', '.a@b.com', 'a.@b.com', 'a..b@c.com', 'a@-b.com', 'a@b-.com', 'a@b..com', 'a@b.c', 'a@1.2.3.4', 'a@gmail.con', 'שגיא@gmail.com', '<a@b.com>', `${'a'.repeat(65)}@b.com`, `a@${'b'.repeat(64)}.com`, 'x@mailinator.com', 'x@eu.yopmail.com']);
});

test('email suggestion', () => {
  const s = V.emailSuggestion;
  assert.equal(s('or@gmial.com'), 'or@gmail.com');
  assert.equal(s('or@gmail.con'), 'or@gmail.com');
  assert.equal(s('or@gmail.co'), 'or@gmail.com');
  assert.equal(s('or@hotmial.com'), 'or@hotmail.com');
  assert.equal(s('or@yaho.com'), 'or@yahoo.com');
  assert.equal(s('or@company.con'), 'or@company.com');
  ['or@gmail.com', 'or@mail.com', 'or@ymail.com', 'or@walla.co.il', 'or@company.com', 'or@', 'or', 'a@b.constructor'].forEach((x) => assert.equal(s(x), '', x));
});

test('password', () => {
  const me = { name: 'Or Cohen', email: 'orcaptain@gmail.com' };
  good((p) => V.password(p, me), ['blue-tree-42-fox', 'Xk9mPq2z', 'סוס כחול 42 עץ', ' keeps 9 spaces ']);
  bad((p) => V.password(p, me), ['', 'short1', 'onlyletters', '8273645182', 'password1', 'P@ssw0rd123!', '12345678a', 'abcd1234', 'qwerty123', 'aaaaaaa1', 'ab1ab1ab1', '1q2w3e4r', 'Liverpool1', 'cohen-Zz83k', 'xxOrCaptain99', 'a1'.repeat(40), 'א1'.repeat(30)]);
  assert.equal(V.passwordScore(''), 0); assert.equal(V.passwordScore('password1'), 1);
  assert.equal(V.passwordScore('Xk9mPq2z'), 2); assert.equal(V.passwordScore('blue-tree-42-fox'), 4);
});

test('sign in', () => {
  good(V.login, ['sagi', ['Or@Gmail.com', 'or@gmail.com'], 'x@mailinator.com', 'admin']);
  bad(V.login, ['', 'a', '<img src=x>', 'a@b', 'x'.repeat(17)]);
  good(V.loginPassword, ['1234']); bad(V.loginPassword, ['', 'x'.repeat(300)]);
  assert.equal(V.displayName('<img src=x onerror=1>'), 'img srcx onerror');
  assert.equal(V.displayName('a.very.long.address.here@x.com'), 'a.very.long.addr');
  assert.equal(V.displayName('שגיא'), 'Captain'); assert.equal(V.displayName({}), 'object Object'); assert.equal(V.displayName(null), 'Captain');
});

test('birthday', () => {
  const at = (day) => (x) => V.birthday(x, new Date(`${day}T12:00:00`));
  good(at('2026-12-30'), ['2008-12-30', '1998-03-14', '2000-02-29']);
  bad(at('2026-12-30'), ['', '2008-12-31', '2027-01-01', '1850-01-01', '2001-02-29', '2000-13-01', '0001-01-01', 'x', '14/03/1998']);
  bad(at('2026-02-28'), ['2008-02-29']); good(at('2026-03-01'), ['2008-02-29']);
});

test('phone', () => {
  good(V.phone, ['', ['050-123-4567', '+972 50-123-4567'], ['+972 50-123-4567', '+972 50-123-4567'], ['+9720501234567', '+972 50-123-4567'], ['00972501234567', '+972 50-123-4567'], ['03-1234567', '+972 3-123-4567'], ['+44 20 7946 0958', '+442079460958']]);
  bad(V.phone, ['abc', '050', '050-123-45678', '1234567', '+1', '+0123456789', '+11111111111', '05012+34567', '+1234567890123456', '050 1234567 ext']);
});

test('chat, code, search, helpers', () => {
  good(V.chat, ['GG', '👨‍👩‍👧 family', ['a\u202Eb\n\nc', 'ab c'], 'שלום', '🔥'.repeat(140), '<b>hi</b>']);
  bad(V.chat, ['', '  \n ', '\u200B\u200D', 'x'.repeat(141)]);
  assert.ok(V.chat(`a${'\u0301'.repeat(50)}`).value.length <= 4);
  good(V.code, [['noa7', 'NOA7'], [' n-o a7 ', 'NOA7']]); bad(V.code, ['', 'NO', '----']);
  assert.equal(V.search(`  LIV\u0000 ${'x'.repeat(500)}`).length, 50);
  assert.equal(V.int(5, 0, 9, 1), 5); [NaN, 1e300, -1, '5', 1.5, null].forEach((x) => assert.equal(V.int(x, 0, 9, 1), 1));
  let t = 0; const lim = V.limiter(2, 100, () => t);
  assert.equal(lim(), 0); assert.equal(lim(), 0); assert.equal(lim(), 100); t = 60; assert.equal(lim.wait(), 40); t = 100; assert.equal(lim(), 0);
});
