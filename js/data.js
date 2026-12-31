// Demo data only. None of these numbers are real.

const LEAGUES = {
  epl: { name: 'Premier League', country: 'England', color: '#9b7bff' },
  laliga: { name: 'La Liga', country: 'Spain', color: '#ff7a3d' },
  ligat: { name: "Ligat Ha'Al", country: 'Israel', color: '#35d07f' },
  seriea: { name: 'Serie A', country: 'Italy', color: '#3d9bff' },
  bundes: { name: 'Bundesliga', country: 'Germany', color: '#ff4d5a' },
  ucl: { name: 'Champions League', country: 'Europe', color: '#4fd6e8' },
};

// abbr, name, color, text color, stadium
const TEAMS = {
  LIV: ['Liverpool', '#c8102e', '#fff', 'Anfield, Liverpool'],
  MCI: ['Man City', '#7ec3ee', '#fff', 'Etihad Stadium, Manchester'],
  ARS: ['Arsenal', '#ef0107', '#fff', 'Emirates Stadium, London'],
  CHE: ['Chelsea', '#034694', '#fff', 'Stamford Bridge, London'],
  MUN: ['Man United', '#da291c', '#fff', 'Old Trafford, Manchester'],
  TOT: ['Tottenham', '#f4f4f4', '#132257', 'Tottenham Hotspur Stadium, London'],
  NEW: ['Newcastle', '#2b2b2b', '#fff', "St James' Park, Newcastle"],
  AVL: ['Aston Villa', '#670e36', '#fff', 'Villa Park, Birmingham'],
  WHU: ['West Ham', '#7a263a', '#fff', 'London Stadium, London'],
  EVE: ['Everton', '#003399', '#fff', 'Goodison Park, Liverpool'],
  BHA: ['Brighton', '#0057b8', '#fff', 'Amex Stadium, Brighton'],
  CRY: ['Crystal Palace', '#1b458f', '#fff', 'Selhurst Park, London'],
  RMA: ['Real Madrid', '#f4f4f4', '#22336b', 'Santiago Bernabéu, Madrid'],
  BAR: ['Barcelona', '#8a2a6e', '#fff', 'Spotify Camp Nou, Barcelona'],
  ATM: ['Atlético', '#cb3524', '#fff', 'Metropolitano, Madrid'],
  SEV: ['Sevilla', '#f4f4f4', '#d81920', 'Sánchez-Pizjuán, Seville'],
  RSO: ['Real Sociedad', '#0067b1', '#fff', 'Anoeta, San Sebastián'],
  VIL: ['Villarreal', '#ffe667', '#5a4a00', 'La Cerámica, Villarreal'],
  MTA: ['Maccabi TA', '#f5c400', '#1a2a6c', 'Bloomfield, Tel Aviv'],
  HBS: ["H. Be'er Sheva", '#d71920', '#fff', "Turner Stadium, Be'er Sheva"],
  MHA: ['Maccabi Haifa', '#00a650', '#fff', 'Sammy Ofer, Haifa'],
  HTA: ['Hapoel TA', '#e30613', '#fff', 'Bloomfield, Tel Aviv'],
  BEI: ['Beitar', '#f5d000', '#111', 'Teddy Stadium, Jerusalem'],
  HHA: ['Hapoel Haifa', '#c4161c', '#fff', 'Sammy Ofer, Haifa'],
  INT: ['Inter', '#0068a8', '#fff', 'San Siro, Milan'],
  MIL: ['Milan', '#fb090b', '#fff', 'San Siro, Milan'],
  JUV: ['Juventus', '#1b1b1b', '#fff', 'Allianz Stadium, Turin'],
  NAP: ['Napoli', '#12a0d7', '#fff', 'Diego Maradona, Naples'],
  ROM: ['Roma', '#8e1f2f', '#f5b400', 'Stadio Olimpico, Rome'],
  FCB: ['Bayern', '#dc052d', '#fff', 'Allianz Arena, Munich'],
  BVB: ['Dortmund', '#fde100', '#111', 'Signal Iduna Park, Dortmund'],
  B04: ['Leverkusen', '#e32221', '#111', 'BayArena, Leverkusen'],
  RBL: ['Leipzig', '#f4f4f4', '#dd0741', 'Red Bull Arena, Leipzig'],
};

// Club crests (assets/img/crests/<abbr>.webp, from Wikipedia). A team without one keeps its coloured circle.
const CRESTS = new Set(['ARS', 'ATM', 'AVL', 'B04', 'BAR', 'BEI', 'BHA', 'BVB', 'CHE', 'CRY', 'EVE', 'FCB', 'HBS', 'HHA', 'HTA', 'INT', 'JUV', 'LIV', 'MCI', 'MHA', 'MIL', 'MTA', 'MUN', 'NAP', 'NEW', 'RBL', 'RMA', 'ROM', 'RSO', 'SEV', 'TOT', 'VIL', 'WHU']);
const crestImg = (abbr) => (CRESTS.has(abbr) ? `<img src="assets/img/crests/${abbr}.webp" alt="" draggable="false">` : '');

// The Sharko coin, used everywhere coins are shown (assets/img/coin.webp, made with tools/cosmetics/build.py).
const coinImg = (size = 16) => `<img class="coin-img" src="assets/img/coin.webp" width="${size}" height="${size}" alt="" draggable="false">`;

// The first three cards are exactly the ones in the design.
// 'sat' / 'sun' mean the coming Saturday / Sunday.
const FEATURED = [
  ['epl', 'LIV', 'MCI', 0, '21:00'],
  ['laliga', 'RMA', 'BAR', 'sat', '22:00'],
  ['ligat', 'MTA', 'HBS', 'sun', '20:30'],
];

// The rest is generated so the totals match the design:
// 128 matches in total, and 24 Premier League matches this week.
const POOLS = {
  epl: ['ARS', 'CHE', 'MUN', 'TOT', 'NEW', 'AVL', 'WHU', 'EVE', 'BHA', 'CRY', 'LIV', 'MCI'],
  laliga: ['ATM', 'SEV', 'RSO', 'VIL', 'RMA', 'BAR'],
  ligat: ['MHA', 'HTA', 'BEI', 'HHA', 'MTA', 'HBS'],
  seriea: ['INT', 'MIL', 'JUV', 'NAP', 'ROM'],
  bundes: ['FCB', 'BVB', 'B04', 'RBL'],
  ucl: ['RMA', 'MCI', 'INT', 'FCB', 'BAR', 'LIV', 'ARS', 'JUV'],
};
// [league, list of day offsets (one entry per match)]
const SCHEDULE = [
  ['epl', [0, 0, 1, 1, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 7, 7, 7, 9, 9, 9, 11, 11, 11, 13, 13, 13]],
  ['laliga', [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6, 7, 8, 8, 9, 10, 10, 11, 12, 13]],
  ['ligat', [0, 1, 1, 2, 3, 3, 4, 5, 6, 6, 7, 8, 8, 9, 10, 11, 12, 12, 13]],
  ['seriea', [0, 1, 2, 2, 3, 4, 4, 5, 6, 7, 7, 8, 9, 9, 10, 11, 11, 12, 13, 13]],
  ['bundes', [1, 1, 2, 3, 4, 5, 5, 6, 7, 8, 8, 9, 10, 11, 12, 12, 13, 13]],
  ['ucl', [1, 1, 2, 2, 8, 8, 9, 9, 13, 13, 13, 13]],
];
const KICKOFFS = ['16:30', '17:00', '18:30', '19:00', '19:45', '20:00', '20:30', '21:00', '21:45', '22:00'];

const FIXTURES = (() => {
  const out = FEATURED.slice();
  SCHEDULE.forEach(([league, days], li) => {
    const pool = POOLS[league];
    days.forEach((day, i) => {
      const home = pool[i % pool.length];
      let away = pool[(i + 1 + Math.floor(i / pool.length)) % pool.length];
      if (away === home) away = pool[(i + 2) % pool.length];
      out.push([league, home, away, day, KICKOFFS[(i * 3 + li) % KICKOFFS.length]]);
    });
  });
  return out;
})();

// One list of coin packs, used by Top up and by the Market's Treasure Chests. Demo: nothing is charged.
const COIN_PACKS = [
  { name: 'Small Chest', coins: 500, price: '$4.99', tag: '' },
  { name: 'Treasure Chest', coins: 1200, price: '$9.99', tag: '+20%' },
  { name: 'Mega Chest', coins: 2600, price: '$19.99', tag: '+30%' },
  { name: 'Legendary Hoard', coins: 7000, price: '$49.99', tag: 'BEST' },
];

const GUIDE_LINES = [
  ['Ahoy, CaptainOr!', 'Big matches tonight. Grab your crew and start a party!'],
  ['Liverpool vs City', 'Kick-off at 21:00. Six lobbies are filling up!'],
  ['Daily Deals are in!', 'Fresh gear in the Market. Go take a look!'],
  ['Your crew is here!', 'Noa and Dan just joined a lobby. Jump in!'],
  ['Win streak bonus!', 'Win 2 more parties this week for +300 coins.'],
];

// Lobbies your friends host. You can only join these with their code (no random lobbies).
// match: index in the match list (1 = Real Madrid vs Barcelona, 0 = Liverpool vs Man City)
const FRIEND_LOBBIES = {
  NOA7: { host: 'Noa', match: 1, stake: 250, players: ['Noa', 'Maya', 'Tomer'], joining: ['Eden'] },
  MAYA: { host: 'Maya', match: 0, stake: 100, players: ['Maya', 'Daniel'], joining: ['Lior', 'Yael'] },
};

// [title, details, time ago, action]. Actions: 'lobby:CODE' opens that invite, or a screen name.
const NOTIFICATIONS = [
  ['Noa invited you to a lobby', 'Real Madrid vs Barcelona · 250 coins · #NOA7', '2m', 'lobby:NOA7'],
  ['Maya invited you to a lobby', 'Liverpool vs Man City · 100 coins · #MAYA', '40m', 'lobby:MAYA'],
  ['You won +450 coins', 'Maccabi Haifa 2–1 Maccabi TA', '1h', 'results'],
  ['New Daily Deals', 'Fresh gear in the Market', '5h', 'market'],
];

const CREW = ['Noa', 'Dan', 'Yoni', 'Maya', 'Avi', 'Tal'];
