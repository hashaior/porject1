// All input rules live here, so sign up, sign in, profile, chat and lobby codes agree with each other.
// Every rule returns { value, error }: `value` is the cleaned-up text to save, `error` is '' when it is fine.
// No DOM in this file, so it also runs in Node (tests/validate.test.js).
// These checks help honest users. Anyone can skip them in the browser, so the database must enforce the same rules.
(function (root) {
  'use strict';

  const LIMITS = { nameMin: 3, nameMax: 16, emailMax: 254, passMin: 8, passMaxBytes: 72, ageMin: 18, ageMax: 120, chatMax: 140, searchMax: 50, codeLen: 4 };
  const ok = (value) => ({ value, error: '' });
  const bad = (value, error) => ({ value, error });

  /* ---------- text cleaning ---------- */
  // Control characters, zero-width characters and direction overrides: invisible, and used to fake names or flip text.
  // U+200D stays because it joins emoji such as 👨‍👩‍👧; names drop it through their own character rule.
  const INVISIBLE = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F\u00AD\u200B\u200C\u200E\u200F\u2028-\u202E\u2060-\u206F\uFEFF]/g;
  const clean = (v) => String(v === null || v === undefined ? '' : v).normalize('NFC')
    .replace(/[\t\n\r\u2028\u2029]+/g, ' ').replace(INVISIBLE, '')
    .replace(/(\p{M}{3})\p{M}+/gu, '$1') // stacked accents ("zalgo" text)
    .replace(/ {2,}/g, ' ').trim();
  const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', $: 's', '!': 'i' };
  const unleet = (s) => s.toLowerCase().replace(/[013457@$!8]/g, (c) => LEET[c]);

  /* ---------- captain name ---------- */
  const RESERVED = new Set(['admin', 'administrator', 'moderator', 'mod', 'support', 'staff', 'official', 'system', 'root', 'owner', 'security', 'help', 'helpdesk', 'null', 'undefined', 'anonymous', 'guest', 'you', 'everyone']);
  const RUDE_WORDS = new Set(['shit', 'cunt', 'dick', 'cock', 'pussy', 'whore', 'slut', 'nazi', 'rape', 'rapist', 'fag', 'zona', 'sharmuta', 'manyak']);
  const RUDE_ANYWHERE = /fuck|nigg(er|a)|faggot|bitch|hitler/;
  function name(input) {
    const v = clean(input);
    if (!v) return bad(v, 'Pick a captain name.');
    if (/[^A-Za-z0-9 ._-]/.test(v)) return bad(v, 'Use English letters, numbers, spaces, dots or dashes.');
    if (v.length < LIMITS.nameMin) return bad(v, `Use at least ${LIMITS.nameMin} characters.`);
    if (v.length > LIMITS.nameMax) return bad(v, `Use up to ${LIMITS.nameMax} characters.`);
    if (!/[A-Za-z]/.test(v)) return bad(v, 'Use at least one letter.');
    if (/^[ ._-]|[ ._-]$/.test(v)) return bad(v, 'Start and end with a letter or a number.');
    if (/[._-]{2}/.test(v)) return bad(v, 'Use one dot or dash at a time.');
    // Check each word, with and without trailing numbers, and the whole name glued together ("a.d.m.i.n").
    const words = v.split(/[ ._-]+/); words.push(words.join(''));
    const forms = words.flatMap((w) => [w.toLowerCase(), unleet(w), unleet(w.replace(/\d+$/, ''))]);
    if (forms.some((w) => RESERVED.has(w) || w.startsWith('sharko'))) return bad(v, 'This name is reserved. Try another one.');
    if (forms.some((w) => RUDE_WORDS.has(w) || RUDE_ANYWHERE.test(w))) return bad(v, 'Please pick a different name.');
    return ok(v);
  }

  /* ---------- email ---------- */
  const COMMON_MAIL = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'icloud.com', 'live.com', 'walla.co.il', 'walla.com', 'yahoo.co.il', 'hotmail.co.il', 'outlook.co.il', 'yahoo.co.uk', 'hotmail.co.uk', 'live.co.uk', 'googlemail.com', 'protonmail.com', 'proton.me', 'aol.com', 'msn.com', 'me.com', 'mac.com', 'gmx.com', 'gmx.net', 'mail.com', 'email.com', 'ymail.com', 'zoho.com'];
  const SUGGEST = COMMON_MAIL.slice(0, 11).concat('protonmail.com');
  const DISPOSABLE = ['mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', '10minutemail.com', '10minutemail.net', 'tempmail.com', 'temp-mail.org', 'temp-mail.io', 'throwawaymail.com', 'yopmail.com', 'yopmail.fr', 'getnada.com', 'trashmail.com', 'maildrop.cc', 'dispostable.com', 'fakeinbox.com', 'mintemail.com', 'mohmal.com', 'emailondeck.com', 'moakt.com', 'tempail.com', 'discard.email', 'mailnesia.com', 'spamgourmet.com'];
  const WRONG_ENDING = { con: 'com', cmo: 'com', ocm: 'com', comm: 'com', coom: 'com', vom: 'com', xom: 'com', cpm: 'com', ney: 'net', nte: 'net' };
  // Number of single-letter slips (add, drop, change, swap) between two words.
  function slips(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  }
  // "or@gmial.com" -> "or@gmail.com", or '' when nothing looks wrong.
  function emailSuggestion(input) {
    const v = clean(input).toLowerCase(); const at = v.lastIndexOf('@');
    if (at < 1) return '';
    const domain = v.slice(at + 1);
    if (!domain.includes('.') || domain.length > 40 || COMMON_MAIL.includes(domain)) return '';
    const close = SUGGEST.find((d) => slips(domain, d) === 1) || SUGGEST.find((d) => d.length >= 9 && domain[0] === d[0] && slips(domain, d) === 2);
    if (close) return `${v.slice(0, at)}@${close}`;
    const end = domain.split('.').pop();
    return Object.hasOwn(WRONG_ENDING, end) ? v.slice(0, -end.length) + WRONG_ENDING[end] : '';
  }
  function email(input) {
    const v = clean(input).toLowerCase();
    const wrong = 'Enter a valid email, like you@example.com.';
    if (!v) return bad(v, 'Enter your email.');
    if (/\s/.test(v)) return bad(v, 'An email cannot have spaces.');
    if (!v.includes('@')) return bad(v, 'Add the @ and the part after it, like you@example.com.');
    if (v.length > LIMITS.emailMax) return bad(v, 'This email is too long.');
    if (/[^\x21-\x7E]/.test(v)) return bad(v, 'Use English letters in your email.');
    const parts = v.split('@');
    if (parts.length !== 2) return bad(v, 'An email has only one @.');
    const [local, domain] = parts; const labels = domain.split('.');
    if (!local || local.length > 64 || !/^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+$/.test(local) || /^\.|\.$|\.\./.test(local)) return bad(v, wrong);
    if (labels.length < 2) return bad(v, 'Add the ending of the address, like .com.');
    if (!labels.every((l) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(l))) return bad(v, wrong);
    const end = labels[labels.length - 1];
    if (!/^([a-z]{2,24}|xn--[a-z0-9-]+)$/.test(end) || Object.hasOwn(WRONG_ENDING, end)) return bad(v, `Check the ending of the address (.${end}).`);
    if (DISPOSABLE.some((d) => domain === d || domain.endsWith(`.${d}`))) return bad(v, 'Use a permanent email, not a temporary one.');
    return ok(v);
  }

  /* ---------- password ---------- */
  const EASY = new Set(('password passwort passcode pass qwerty qwertyuiop qwertyui asdfghjkl asdfgh zxcvbnm letmein welcome login admin administrator master monkey dragon '
    + 'football baseball basketball soccer iloveyou sunshine princess superman batman spiderman pokemon starwars whatever trustno freedom shadow michael jordan jennifer hunter killer '
    + 'secret changeme default computer internet samsung google facebook instagram liverpool arsenal chelsea barcelona realmadrid manchester juventus maccabi hapoel beitar ronaldo messi '
    + 'sharko captain israel telaviv jerusalem test tester testing abc').split(' '));
  const EASY_WHOLE = new Set(['1q2w3e4r', '1q2w3e4r5t', '1qaz2wsx', 'q1w2e3r4', 'qazwsxedc', 'zaq12wsx', 'a1b2c3d4', 'aa123456', 'abc12345', '1234qwer', 'qwer1234']);
  const ROWS = ['abcdefghijklmnopqrstuvwxyz', '01234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
  const isRun = (s) => ROWS.some((r) => r.includes(s) || r.includes([...s].reverse().join('')));
  // Take out runs of 4 or more (1234, dcba, qwer) and see what is left.
  function withoutRuns(s) {
    let out = '';
    for (let i = 0; i < s.length;) {
      let n = 4;
      if (i + n <= s.length && isRun(s.slice(i, i + n))) { while (i + n < s.length && isRun(s.slice(i, i + n + 1))) n++; i += n; } else out += s[i++];
    }
    return out;
  }
  const bytes = (s) => new TextEncoder().encode(s).length;
  function isEasy(p) {
    const low = p.toLowerCase();
    if (EASY_WHOLE.has(low) || new Set(low).size < 4 || /^(.{1,4})\1+$/.test(low)) return true;
    if (withoutRuns(low).length < 4) return true;
    // "P@ssw0rd123!" is still "password": strip the decoration at both ends, undo the look-alike characters.
    const cores = [low, low.replace(/[^a-z@$]+$/, '')].flatMap((c) => [c, unleet(c)]).map((c) => c.replace(/^[^a-z]+|[^a-z]+$/g, ''));
    return cores.some((c) => EASY.has(c) && [...p].length - c.length < 6);
  }
  // `about`: { name, email } of the same person. The four checks shown while typing.
  function passwordChecks(p, about = {}) {
    p = String(p || ''); const low = p.toLowerCase();
    const personal = [...String(about.name || '').split(/[ ._-]+/), String(about.name || '').replace(/[ ._-]/g, ''), String(about.email || '').split('@')[0]]
      .map((x) => x.toLowerCase()).filter((x) => x.length >= 4);
    return [
      { id: 'length', label: `At least ${LIMITS.passMin} characters`, ok: [...p].length >= LIMITS.passMin },
      { id: 'mix', label: 'A letter and a number', ok: /\p{L}/u.test(p) && /\d/.test(p) },
      { id: 'easy', label: 'Not easy to guess', ok: !!p && !isEasy(p) },
      { id: 'personal', label: 'Without your name or email', ok: !!p && !personal.some((x) => low.includes(x)) },
    ];
  }
  function password(p, about) {
    p = String(p === null || p === undefined ? '' : p); // never trimmed or changed: it must match exactly what was typed
    if (!p) return bad(p, 'Choose a password.');
    // bcrypt (used by Supabase) ignores everything after 72 bytes.
    if (bytes(p) > LIMITS.passMaxBytes) return bad(p, 'This password is too long. Use up to 72 characters.');
    const miss = passwordChecks(p, about).find((c) => !c.ok);
    if (!miss) return ok(p);
    return bad(p, {
      length: `Use at least ${LIMITS.passMin} characters.`, mix: 'Use at least one letter and one number.',
      easy: 'This password is easy to guess. Try a few random words with a number.', personal: 'Do not use your name or email in the password.',
    }[miss.id]);
  }
  // 0 = empty, 1 weak, 2 okay, 3 good, 4 strong
  function passwordScore(p, about) {
    p = String(p || ''); if (!p) return 0;
    if (password(p, about).error) return 1;
    const kinds = [/\p{Ll}/u, /\p{Lu}/u, /\d/, /[^\p{L}\d]/u].filter((r) => r.test(p)).length; const n = [...p].length;
    return Math.min(4, 2 + (n >= 12 ? 1 : 0) + (kinds >= 3 && n >= 10 ? 1 : 0) + (n >= 16 ? 1 : 0));
  }

  /* ---------- sign in ---------- */
  // Only checks the shape. The password rules are for new passwords: an old one must still be able to sign in.
  function login(input) {
    const v = clean(input);
    if (!v) return bad(v, 'Enter your captain name or email.');
    if (v.includes('@')) { const e = email(v); return e.error && !e.error.startsWith('Use a permanent') ? e : ok(e.value); }
    if (v.length < LIMITS.nameMin || v.length > LIMITS.nameMax || /[^A-Za-z0-9 ._-]/.test(v)) return bad(v, 'This does not look like a captain name or an email.');
    return ok(v);
  }
  function loginPassword(p) {
    p = String(p || '');
    if (!p) return bad(p, 'Enter your password.');
    return p.length > 256 ? bad(p, 'This password is too long.') : ok(p);
  }
  // A name that is always safe to show, made from whatever was typed or saved.
  function displayName(input, fallback = 'Captain') {
    const v = clean(input).split('@')[0].replace(/[^A-Za-z0-9 ._-]/g, '').slice(0, LIMITS.nameMax).replace(/^[ ._-]+|[ ._-]+$/g, '');
    return v.length >= LIMITS.nameMin ? v : fallback;
  }

  /* ---------- birthday ---------- */
  const iso = (d) => `${String(d.getFullYear()).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  function birthday(input, today = new Date()) {
    const v = clean(input); const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (!v) return bad(v, 'Enter your full birthday.');
    const [y, mo, d] = m ? m.slice(1).map(Number) : [0, 0, 0]; const date = new Date(y, mo - 1, d);
    if (!m || y < 1000 || date.getMonth() !== mo - 1 || date.getDate() !== d) return bad(v, 'This date does not exist.');
    if (v > iso(today)) return bad(v, 'Your birthday cannot be in the future.');
    const hadBirthday = iso(today).slice(5) >= v.slice(5); const age = today.getFullYear() - y - (hadBirthday ? 0 : 1);
    if (age > LIMITS.ageMax) return bad(v, 'Check the year.');
    if (age < LIMITS.ageMin) return bad(v, `You need to be ${LIMITS.ageMin} or older to join.`);
    return ok(v);
  }
  const birthdayRange = (today = new Date()) => ({ min: `${today.getFullYear() - LIMITS.ageMax}-01-01`, max: iso(today) });

  /* ---------- phone (optional) ---------- */
  function phone(input) {
    const v = clean(input);
    if (!v) return ok('');
    if (/[^\d\s().+-]/.test(v) || /.\+/.test(v)) return bad(v, 'Use digits only, like +972 50-123-4567.');
    let n = v.replace(/[^\d+]/g, '').replace(/^00/, '+');
    if (/^0\d/.test(n)) n = `+972${n.slice(1)}`; // local Israeli number
    if (!n.startsWith('+')) return bad(v, 'Start with 0, or with a country code like +44.');
    n = n.replace(/^\+9720/, '+972');
    if (n.startsWith('+972')) {
      const m = /^\+972([57]\d)(\d{3})(\d{4})$/.exec(n) || /^\+972([23489])(\d{3})(\d{4})$/.exec(n);
      return m ? ok(`+972 ${m[1]}-${m[2]}-${m[3]}`) : bad(v, 'This is not a full Israeli number, like 050-123-4567.');
    }
    return /^\+[1-9]\d{7,14}$/.test(n) && !/^\+(\d)\1+$/.test(n) ? ok(n) : bad(v, 'Check the number and the country code.');
  }

  /* ---------- chat, codes, search, lists ---------- */
  function chat(input) {
    const v = clean(input);
    if (!v || !/[^\s\u200D\uFE0F]/.test(v)) return bad('', 'Write a message first.');
    if ([...v].length > LIMITS.chatMax) return bad(v, `Messages can have up to ${LIMITS.chatMax} characters.`);
    return ok(v);
  }
  const codeText = (input) => clean(input).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, LIMITS.codeLen);
  function code(input) {
    const v = codeText(input);
    if (!v) return bad(v, 'Enter the lobby code.');
    return v.length === LIMITS.codeLen ? ok(v) : bad(v, `Lobby codes have ${LIMITS.codeLen} characters.`);
  }
  const search = (input) => clean(String(input || '').slice(0, 200)).slice(0, LIMITS.searchMax).toLowerCase();
  const oneOf = (v, list, fallback) => (list.includes(v) ? v : fallback);
  const int = (v, min, max, fallback) => (Number.isSafeInteger(v) && v >= min && v <= max ? v : fallback);

  // At most `max` calls in `ms`. Returns 0 when allowed, or how many milliseconds to wait.
  function limiter(max, ms, now = Date.now) {
    let hits = [];
    const f = () => {
      const t = now(); hits = hits.filter((h) => t - h < ms);
      if (hits.length >= max) return ms - (t - hits[0]);
      hits.push(t); return 0;
    };
    f.wait = () => { const t = now(); hits = hits.filter((h) => t - h < ms); return hits.length >= max ? ms - (t - hits[0]) : 0; };
    f.reset = () => { hits = []; };
    return f;
  }

  const VALID = { LIMITS, clean, name, email, emailSuggestion, password, passwordChecks, passwordScore, login, loginPassword, displayName, birthday, birthdayRange, phone, chat, code, codeText, search, oneOf, int, limiter };
  if (typeof module !== 'undefined' && module.exports) module.exports = VALID; else root.VALID = VALID;
})(typeof window !== 'undefined' ? window : globalThis);
