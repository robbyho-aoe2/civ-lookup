/* match-map.js: the map card on match.html.
   Draws the game map from the replay analysis (terrain tiles, trees, resources, every building and wall that was
   ordered) and lets you play the game forward with a time slider. Territory shading is each side's reach from the
   buildings it had ordered by that moment. Nothing here knows where units were or what was destroyed. */
(function () {
'use strict';

// ---------- what a building is ----------
const BASE_KIND = {
  'Town Center': 'tc', 'Castle': 'castle', 'Krepost': 'keep', 'Donjon': 'keep', 'Watch Tower': 'tower', 'Guard Tower': 'tower',
  'Keep': 'tower', 'Bombard Tower': 'tower', 'Outpost': 'outpost', 'Barracks': 'barracks', 'Archery Range': 'archery',
  'Stable': 'stable', 'Siege Workshop': 'siege', 'Monastery': 'monastery', 'University': 'university', 'Blacksmith': 'smith',
  'Market': 'market', 'Dock': 'dock', 'Mill': 'mill', 'Lumber Camp': 'lumber', 'Mining Camp': 'mining', 'House': 'house',
  'Farm': 'farm', 'Fish Trap': 'fishtrap', 'Mule Cart': 'mule', 'Wonder': 'wonder', 'Feitoria': 'market', 'Folwark': 'mill',
  'Harbor': 'dock', 'Caravanserai': 'market', 'Gate': 'gate', 'Palisade Gate': 'gate', 'Stone Wall': 'wall', 'Palisade Wall': 'wall',
  'Fortified Wall': 'wall', 'Pasture': 'pasture', 'Settlement': 'settlement'
};
const UNNAMED = { 1889: 'Pasture', 2556: 'Settlement' };
// fp = footprint in tiles, R = reach in tiles, W = how strongly it holds ground, cat = filter group, lab = name in the tooltip
const SPEC = {
  tc: { fp: 4, R: 16, W: 1, cat: 'core', lab: 'Town Center' }, castle: { fp: 4, R: 13, W: 1, cat: 'def', lab: 'Castle' },
  keep: { fp: 3, R: 9, W: .7, cat: 'def', lab: 'Fortress' }, tower: { fp: 1.5, R: 7, W: .6, cat: 'def', lab: 'Tower' },
  outpost: { fp: 1.2, R: 6, W: .4, cat: 'def', lab: 'Outpost' }, gate: { fp: 1.3, R: 3, W: .2, cat: 'def', lab: 'Gate' },
  wonder: { fp: 5, R: 16, W: 1, cat: 'def', lab: 'Wonder' },
  barracks: { fp: 3, R: 7, W: .5, cat: 'mil', lab: 'Barracks' }, archery: { fp: 3, R: 7, W: .5, cat: 'mil', lab: 'Archery Range' },
  stable: { fp: 3, R: 7, W: .5, cat: 'mil', lab: 'Stable' }, siege: { fp: 3, R: 7, W: .5, cat: 'mil', lab: 'Siege Workshop' },
  monastery: { fp: 3, R: 6, W: .4, cat: 'tech', lab: 'Monastery' }, university: { fp: 3, R: 6, W: .4, cat: 'tech', lab: 'University' },
  smith: { fp: 2.5, R: 5, W: .35, cat: 'tech', lab: 'Blacksmith' },
  market: { fp: 3.4, R: 6, W: .4, cat: 'eco', lab: 'Market' }, dock: { fp: 3, R: 6, W: .4, cat: 'eco', lab: 'Dock' },
  mill: { fp: 2, R: 4, W: .3, cat: 'eco', lab: 'Mill' }, lumber: { fp: 2, R: 4, W: .3, cat: 'eco', lab: 'Lumber Camp' },
  mining: { fp: 2, R: 4, W: .3, cat: 'eco', lab: 'Mining Camp' }, fishtrap: { fp: 2.4, R: 3, W: .2, cat: 'eco', lab: 'Fish Trap' },
  mule: { fp: 1.5, R: 3, W: .2, cat: 'eco', lab: 'Mule Cart' }, house: { fp: 1.6, R: 4, W: .28, cat: 'eco', lab: 'House' },
  pasture: { fp: 4, R: 3.5, W: .28, cat: 'eco', lab: 'Pasture' }, settlement: { fp: 3, R: 5, W: .35, cat: 'eco', lab: 'Settlement' },
  farm: { fp: 3, R: 3.5, W: .28, cat: 'eco', lab: 'Farm' }, other: { fp: 2, R: 4, W: .3, cat: 'eco', lab: 'Building' }
};
const ECO_UNITS = new Set(['Villager', 'Fishing Ship', 'Trade Cart', 'Trade Cog', 'Transport Ship']);
const ECO_QUIET = new Set(['house', 'farm', 'mill', 'lumber', 'mining', 'fishtrap', 'mule', 'other']);
const kindOf = name => { const b = String(name || '').replace(/\s*\(.*\)\s*$/, ''); return BASE_KIND[b] || (name ? 'other' : null); };

// ---------- terrain classes ----------
const CLS_NAMES = ['grass', 'dry', 'sav', 'under', 'dirt', 'sand', 'farm', 'snow', 'wshal', 'wmid', 'wdeep', 'forest', 'forestJ', 'forestA', 'forestD', 'forestS'];
const CLS_RGB = [
  [[104, 148, 68], [120, 162, 78]], [[136, 158, 82], [152, 172, 94]], [[174, 156, 90], [188, 170, 102]], [[116, 130, 68], [128, 140, 76]],
  [[158, 128, 84], [174, 142, 96]], [[214, 192, 138], [224, 204, 152]], [[150, 138, 80], [160, 148, 90]], [[226, 234, 240], [238, 244, 248]],
  [[84, 160, 190], [98, 174, 202]], [[46, 114, 168], [58, 128, 182]], [[28, 82, 140], [36, 94, 154]],
  [[50, 94, 48], [58, 104, 54]], [[38, 102, 56], [46, 112, 62]], [[130, 84, 46], [146, 96, 54]], [[100, 90, 72], [112, 100, 80]], [[170, 190, 196], [184, 202, 208]]
];
const IS_WATER = CLS_NAMES.map(n => n[0] === 'w');
const CI = {}; CLS_NAMES.forEach((n, i) => { CI[n] = i; });
const KNOWN = {};
const put = (cls, ids) => ids.forEach(i => { KNOWN[i] = CI[cls]; });
put('grass', [0, 9, 12, 60, 76, 77]); put('dry', [100]); put('sav', [41]); put('under', [5]); put('dirt', [3, 6, 25, 27, 40, 42, 78]);
put('sand', [2, 14]); put('farm', [7, 8, 29, 31]); put('snow', [32]); put('wshal', [1, 4]); put('wmid', [23]); put('wdeep', [22]);
put('forest', [10, 13, 19, 20, 48, 49, 50, 88, 89]); put('forestJ', [17, 18, 55, 56]); put('forestA', [104, 105]); put('forestD', [106]); put('forestS', [21]);

const TREE_RGB = [
  [/oak.*autumn|autumn/i, [176, 98, 42]], [/snow/i, [208, 222, 226]], [/pine|cypress/i, [34, 84, 60]], [/palm/i, [84, 142, 60]],
  [/jungle|rainforest|mangrove|dragon/i, [34, 112, 62]], [/dead/i, [112, 96, 76]], [/bamboo/i, [112, 170, 72]],
  [/baobab|acacia/i, [128, 142, 62]], [/olive/i, [112, 128, 72]], [/reed/i, [150, 166, 96]], [/oak|tree/i, [44, 98, 44]]
];
const treeRgb = n => { for (const [re, c] of TREE_RGB) if (re.test(n)) return c; return [44, 98, 44]; };
const HUNT = [[/boar/i, [152, 62, 42]], [/deer|ibex|zebra|goose|turkey|gazelle|elk|bison|buffalo|rhino|ostrich/i, [206, 178, 124]], [/sheep|llama|cow|goat|pig|camel/i, [238, 232, 216]]];

// ---------- small helpers ----------
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
function hash2(i, j) { let n = (Math.imul(i, 374761393) + Math.imul(j, 668265263)) | 0; n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
const rgbStr = (c, a) => a == null ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const hexRgb = h => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); return m ? [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4), 16)] : [143, 133, 120]; };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

// ---------- building glyphs (white on a dark badge, drawn in a box about 2s wide) ----------
const GL = {
  tc(c, s, bg) { c.beginPath(); c.moveTo(-s * .85, -s * .05); c.lineTo(0, -s * .88); c.lineTo(s * .85, -s * .05); c.closePath(); c.fill(); c.fillRect(-s * .58, -s * .05, s * 1.16, s * .82); c.fillStyle = bg; c.fillRect(-s * .17, s * .22, s * .34, s * .55); },
  castle(c, s, bg) { c.fillRect(-s * .62, -s * .12, s * 1.24, s * .88); [-.62, -.15, .32].forEach(x => c.fillRect(s * x, -s * .55, s * .3, s * .46)); c.fillStyle = bg; c.beginPath(); c.arc(0, s * .42, s * .2, Math.PI, 0); c.lineTo(s * .2, s * .76); c.lineTo(-s * .2, s * .76); c.fill(); },
  keep(c, s, bg) { c.fillRect(-s * .5, -s * .1, s, s * .85); [-.5, .2].forEach(x => c.fillRect(s * x, -s * .52, s * .3, s * .44)); c.fillStyle = bg; c.fillRect(-s * .13, s * .3, s * .26, s * .45); },
  tower(c, s) { c.fillRect(-s * .34, -s * .3, s * .68, s * 1.05); c.fillRect(-s * .5, -s * .78, s * .3, s * .5); c.fillRect(s * .2, -s * .78, s * .3, s * .5); c.fillRect(-s * .15, -s * .62, s * .3, s * .36); },
  outpost(c, s) { c.lineWidth = s * .2; c.beginPath(); c.moveTo(-s * .1, s * .8); c.lineTo(-s * .1, -s * .8); c.stroke(); c.beginPath(); c.moveTo(-s * .1, -s * .8); c.lineTo(s * .75, -s * .45); c.lineTo(-s * .1, -s * .1); c.closePath(); c.fill(); },
  gate(c, s, bg) { c.fillRect(-s * .7, -s * .55, s * 1.4, s * 1.2); c.fillStyle = bg; c.beginPath(); c.arc(0, s * .1, s * .34, Math.PI, 0); c.lineTo(s * .34, s * .65); c.lineTo(-s * .34, s * .65); c.fill(); },
  barracks(c, s) { c.lineWidth = s * .26; c.lineCap = 'round'; c.beginPath(); c.moveTo(-s * .62, -s * .62); c.lineTo(s * .62, s * .62); c.moveTo(s * .62, -s * .62); c.lineTo(-s * .62, s * .62); c.stroke(); c.lineWidth = s * .2; c.beginPath(); c.moveTo(-s * .85, -s * .1); c.lineTo(-s * .1, -s * .85); c.moveTo(s * .85, -s * .1); c.lineTo(s * .1, -s * .85); c.stroke(); },
  archery(c, s) { c.lineWidth = s * .2; c.lineCap = 'round'; c.beginPath(); c.arc(-s * .2, 0, s * .8, -1.15, 1.15); c.stroke(); c.lineWidth = s * .1; c.beginPath(); c.moveTo(-s * .2 + s * .8 * Math.cos(-1.15), s * .8 * Math.sin(-1.15)); c.lineTo(-s * .2 + s * .8 * Math.cos(1.15), s * .8 * Math.sin(1.15)); c.stroke(); c.lineWidth = s * .18; c.beginPath(); c.moveTo(-s * .55, 0); c.lineTo(s * .7, 0); c.stroke(); c.beginPath(); c.moveTo(s * .95, 0); c.lineTo(s * .55, -s * .3); c.lineTo(s * .55, s * .3); c.closePath(); c.fill(); },
  stable(c, s) { c.lineWidth = s * .34; c.lineCap = 'butt'; c.beginPath(); c.arc(0, -s * .05, s * .56, Math.PI / 2 + .75, Math.PI / 2 - .75 + Math.PI * 2); c.stroke(); },
  siege(c, s) { c.lineWidth = s * .2; c.beginPath(); c.arc(0, 0, s * .62, 0, 7); c.stroke(); c.lineWidth = s * .14; for (let a = 0; a < 3; a++) { c.beginPath(); c.moveTo(-s * .62 * Math.cos(a * 1.0472), -s * .62 * Math.sin(a * 1.0472)); c.lineTo(s * .62 * Math.cos(a * 1.0472), s * .62 * Math.sin(a * 1.0472)); c.stroke(); } c.beginPath(); c.arc(0, 0, s * .17, 0, 7); c.fill(); },
  monastery(c, s) { c.fillRect(-s * .17, -s * .82, s * .34, s * 1.64); c.fillRect(-s * .56, -s * .38, s * 1.12, s * .34); },
  university(c, s) { c.beginPath(); c.moveTo(-s * .84, -s * .5); c.lineTo(-s * .06, -s * .34); c.lineTo(-s * .06, s * .7); c.lineTo(-s * .84, s * .54); c.closePath(); c.fill(); c.beginPath(); c.moveTo(s * .84, -s * .5); c.lineTo(s * .06, -s * .34); c.lineTo(s * .06, s * .7); c.lineTo(s * .84, s * .54); c.closePath(); c.fill(); },
  smith(c, s) { c.fillRect(-s * .8, -s * .48, s * 1.6, s * .34); c.fillRect(-s * .36, -s * .14, s * .72, s * .4); c.fillRect(-s * .62, s * .26, s * 1.24, s * .32); },
  market(c, s, bg) { c.beginPath(); c.arc(0, 0, s * .72, 0, 7); c.fill(); c.fillStyle = bg; c.beginPath(); c.arc(0, 0, s * .46, 0, 7); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, s * .2, 0, 7); c.fill(); },
  dock(c, s) { c.lineWidth = s * .17; c.lineCap = 'round'; c.beginPath(); c.moveTo(0, -s * .55); c.lineTo(0, s * .72); c.moveTo(-s * .36, -s * .25); c.lineTo(s * .36, -s * .25); c.stroke(); c.beginPath(); c.arc(0, -s * .72, s * .17, 0, 7); c.stroke(); c.beginPath(); c.arc(0, s * .12, s * .62, .15, Math.PI - .15); c.stroke(); },
  mill(c, s) { for (let a = 0; a < 4; a++) { c.save(); c.rotate(a * Math.PI / 2 + Math.PI / 4); c.fillRect(-s * .13, -s * .86, s * .26, s * .86); c.restore(); } c.beginPath(); c.arc(0, 0, s * .2, 0, 7); c.fill(); },
  lumber(c, s) { c.lineWidth = s * .2; c.lineCap = 'round'; c.beginPath(); c.moveTo(-s * .6, s * .7); c.lineTo(s * .45, -s * .55); c.stroke(); c.beginPath(); c.moveTo(s * .05, -s * .78); c.lineTo(s * .88, -s * .45); c.lineTo(s * .55, s * .08); c.lineTo(s * .2, -s * .22); c.closePath(); c.fill(); },
  mining(c, s) { c.lineWidth = s * .2; c.lineCap = 'round'; c.beginPath(); c.moveTo(-s * .55, s * .72); c.lineTo(s * .3, -s * .45); c.stroke(); c.lineWidth = s * .24; c.beginPath(); c.moveTo(-s * .7, -s * .3); c.quadraticCurveTo(s * .05, -s * 1.05, s * .85, -s * .05); c.stroke(); },
  house(c, s) { c.beginPath(); c.moveTo(-s * .85, -s * .02); c.lineTo(0, -s * .8); c.lineTo(s * .85, -s * .02); c.closePath(); c.fill(); c.fillRect(-s * .56, -s * .02, s * 1.12, s * .74); },
  farm(c, s) { [-.6, -.14, .32].forEach(y => c.fillRect(-s * .78, s * y, s * 1.56, s * .27)); },
  fishtrap(c, s, bg) { c.beginPath(); c.ellipse(-s * .1, 0, s * .62, s * .38, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(s * .45, 0); c.lineTo(s * .92, -s * .36); c.lineTo(s * .92, s * .36); c.closePath(); c.fill(); c.fillStyle = bg; c.beginPath(); c.arc(-s * .4, -s * .06, s * .08, 0, 7); c.fill(); },
  wonder(c, s) { c.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? s * .38 : s * .88, a = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(r * Math.cos(a), r * Math.sin(a)); } c.closePath(); c.fill(); },
  mule(c, s) { c.beginPath(); c.arc(0, 0, s * .5, 0, 7); c.fill(); },
  settlement(c, s, bg) { c.beginPath(); c.arc(0, s * .1, s * .78, Math.PI, 0); c.closePath(); c.fill(); c.fillRect(-s * .78, s * .1, s * 1.56, s * .6); c.fillStyle = bg; c.beginPath(); c.arc(0, s * .42, s * .24, Math.PI, 0); c.lineTo(s * .24, s * .7); c.lineTo(-s * .24, s * .7); c.fill(); },
  other(c, s) { c.beginPath(); c.arc(0, 0, s * .45, 0, 7); c.fill(); }
};

// ---------- the model: everything we draw, worked out once per match ----------
let CACHE = { A: null, M: null };
// the recording keeps where ONE player's screen was pointed (whoever's recording it is); sample it every half second
const CAM_STEP = .5, HOME_R = 28;
function camSteps(at, xs, ys) {
  if (at.length < 20) return null;
  const n = Math.floor(at[at.length - 1] / CAM_STEP) + 1, x = new Float32Array(n), y = new Float32Array(n);
  for (let k = 0, j = 0; k < n; k++) { while (j + 1 < at.length && at[j + 1] <= k * CAM_STEP) j++; x[k] = xs[j]; y[k] = ys[j]; }
  return { x, y, n };
}
const camTrack = (v, secs) => v ? camSteps(v.map(q => secs(q.timestamp)), v.map(q => q.position.x), v.map(q => q.position.y)) : null;
function buildModel(env) {
  const A = env.A, m = A.map, N = m && m.dimension;
  if (!m || !m.tiles || !m.tiles.length || !N) return null;
  const secs = env.secs, T = N * N;
  const terr = new Uint16Array(T), elev = new Int8Array(T);
  for (const t of m.tiles) { const k = t.position.x + t.position.y * N; if (k >= 0 && k < T) { terr[k] = t.terrain; elev[k] = t.elevation; } }
  // trees (and which terrain ids sit under them, so unknown ids can be told apart)
  const treeAt = new Uint8Array(T), trees = [], res = [];
  (A.gaia || []).forEach(o => {
    const n = o.name || '', x = o.position.x, y = o.position.y;
    if (/^Tree/i.test(n)) { trees.push({ x, y, n }); const k = Math.floor(x) + Math.floor(y) * N; if (k >= 0 && k < T) treeAt[k] = 1; }
    else if (n === 'Gold Mine') res.push({ k: 'gold', x, y });
    else if (n === 'Stone Mine') res.push({ k: 'stone', x, y });
    else if (n === 'Forage Bush') res.push({ k: 'berry', x, y });
    else if (n === 'Relic') res.push({ k: 'relic', x, y });
    else { for (const [re, col] of HUNT) if (re.test(n)) { res.push({ k: 'hunt', x, y, col }); break; } }
  });
  const cnt = {}, withTree = {};
  for (let i = 0; i < T; i++) { const id = terr[i]; cnt[id] = (cnt[id] || 0) + 1; if (treeAt[i]) withTree[id] = (withTree[id] || 0) + 1; }
  const cls = new Uint8Array(T);
  const idClass = {};
  Object.keys(cnt).forEach(id => { idClass[id] = KNOWN[id] != null ? KNOWN[id] : ((withTree[id] || 0) / cnt[id] > .4 ? CI.forest : CI.grass); });
  for (let i = 0; i < T; i++) cls[i] = idClass[terr[i]];
  // players and their colours
  const mp = env.players || [];
  const teamKey = []; const teamOf = a => { const k = a; let i = teamKey.indexOf(k); if (i < 0) { teamKey.push(k); i = teamKey.length - 1; } return i; };
  const P = (A.players || []).map((ap, i) => {
    const q = mp.find(x => x.an && x.an.num === ap.number);
    const col = hexRgb(q ? q.col : env.vivid(ap.colorHex));
    return { i, num: ap.number, pid: (q && q.profileId != null ? q.profileId : ap.profileId), name: q ? q.name : (ap.name || 'Player ' + ap.number), col, team: q && q.teamIdx != null ? q.teamIdx : teamOf(ap.teamId), civ: ap.civilization, start: ap.position, up: q && q.an ? q.an.up : {},
      units: (ap.queuedUnits || []).map(u => ({ t: secs(u.timestamp), name: u.unit, n: u.amount || 1 })).filter(u => u.t != null && u.name).sort((a, b) => a.t - b.t),
      cam: camTrack(ap.viewLocks, env.secs),
      bank: (ap.timeseries || []).map(r => ({ t: secs(r.timestamp), res: r.totalResources })).filter(r => r.t != null),
      eapm: ap.eapmPerMinute || {}, resign: ap.resignation ? secs(ap.resignation.timestamp) : null };
  });
  const nTeams = Math.max(1, ...P.map(p => p.team + 1));
  const teams = []; for (let t = 0; t < nTeams; t++) { const ps = P.filter(p => p.team === t); teams.push({ idx: t, ps, col: ps.length ? ps[0].col : [150, 150, 150], name: ps.map(p => p.name).join(' & ') || 'Team ' + (t + 1) }); }
  // events: every building and wall, deduplicated (the replay re-queues farms again and again)
  // Building positions are already tile centres; wall orders are tile numbers, so they need the half tile added.
  const ev = [], seen = new Set();
  const clean = n => String(n).replace(/\s*\(.*\)\s*$/, '');
  const push = (p, name, x, y, t, extra) => {
    const kind = kindOf(name); if (!kind) return;
    const key = p.i + '|' + kind + '|' + x + '|' + y + '|' + (extra && extra.x2 != null ? extra.x2 + ',' + extra.y2 : ''); if (seen.has(key)) return; seen.add(key);
    ev.push(Object.assign({ t, kind, name: clean(name), x, y, x2: null, y2: null, p: p.i, team: p.team }, extra));
  };
  // which way a gate runs: straight ones sit half a tile off on one axis; anything else is a diagonal
  const gateDir = (x, y) => { const fx = x % 1 !== 0, fy = y % 1 !== 0; return fx && !fy ? [0, 1] : !fx && fy ? [1, 0] : null; };
  const wall = (p, name, x, y, x2, y2, t, link) => { if (x2 === x && y2 === y) x2 = x + .01; push(p, name, x, y, t, { x2, y2, link: !!link }); };
  (A.players || []).forEach((ap, i) => {
    const p = P[i];
    const obs = (ap.objects || []).filter(o => o.name && BASE_KIND[clean(o.name)] && ![618, 619, 620].includes(o.objectId)).map(o => ({ name: o.name, kind: kindOf(o.name), x: o.position.x, y: o.position.y }));
    // starting walls come one tile at a time: draw each tile and join it to its neighbours
    const walls = obs.filter(o => o.kind === 'wall'), has = new Set(walls.map(o => o.x + ',' + o.y));
    walls.forEach(o => {
      wall(p, o.name, o.x, o.y, o.x, o.y, 0);
      const at = (dx, dy) => has.has((o.x + dx) + ',' + (o.y + dy)), join = (dx, dy) => wall(p, o.name, o.x, o.y, o.x + dx, o.y + dy, 0, true);
      if (at(1, 0)) join(1, 0); if (at(0, 1)) join(0, 1);
      if (at(1, 1) && !at(1, 0) && !at(0, 1)) join(1, 1);
      if (at(-1, 1) && !at(-1, 0) && !at(0, 1)) join(-1, 1);
    });
    // a starting gate is recorded as three pieces (post, middle, post): make it one gate, centred on the middle piece
    const pieces = obs.filter(o => o.kind === 'gate'), used = new Set(), made = [];
    pieces.filter(o => /\(/.test(o.name)).forEach(m => {
      const ends = pieces.filter(o => !/\(/.test(o.name) && Math.abs(o.x - m.x) <= 2.2 && Math.abs(o.y - m.y) <= 2.2 && clean(o.name) === clean(m.name));
      ends.forEach(o => used.add(o));
      const d = ends.length ? [Math.sign(ends[0].x - m.x), Math.sign(ends[0].y - m.y)] : gateDir(m.x, m.y);
      made.push(m); push(p, m.name, m.x, m.y, 0, { dir: d });
    });
    pieces.filter(o => !/\(/.test(o.name) && !used.has(o)).forEach(o => { if (!made.some(m => Math.hypot(m.x - o.x, m.y - o.y) < 2.5)) { made.push(o); push(p, o.name, o.x, o.y, 0, { dir: gateDir(o.x, o.y) }); } });
    obs.filter(o => o.kind !== 'wall' && o.kind !== 'gate').forEach(o => push(p, o.name, o.x, o.y, 0));
    (ap.queuedBuildings || []).forEach(b => { const t = secs(b.timestamp), unit = b.unit || UNNAMED[b.unitId]; if (t != null && unit) push(p, unit, b.position.x, b.position.y, t, kindOf(unit) === 'gate' ? { dir: gateDir(b.position.x, b.position.y) } : null); });
    (ap.queuedWalls || []).forEach(b => { const t = secs(b.timestamp); if (t != null && b.unit && b.position) { const e = b.positionEnd || b.position; wall(p, b.unit, b.position.x + .5, b.position.y + .5, e.x + .5, e.y + .5, t); } });
  });
  // diagonal gates: follow whichever diagonal has more wall beside it
  const wallTiles = new Set();
  ev.forEach(e => { if (e.kind !== 'wall') return; const n = Math.max(1, Math.round(Math.max(Math.abs(e.x2 - e.x), Math.abs(e.y2 - e.y)))); for (let i = 0; i <= n; i++) wallTiles.add(Math.floor(e.x + (e.x2 - e.x) * i / n) + ',' + Math.floor(e.y + (e.y2 - e.y) * i / n)); });
  ev.forEach(e => {
    if (e.kind !== 'gate' || e.dir) return;
    const score = sy => [-3, -2, 2, 3].reduce((n, k) => n + (wallTiles.has(Math.floor(e.x + k - .5) + ',' + Math.floor(e.y + k * sy - .5)) ? 1 : 0), 0);
    e.dir = score(1) > score(-1) ? [1, 1] : [1, -1];
  });
  ev.sort((a, b) => a.t - b.t);
  let dur = secs(A.duration) || 0; if (ev.length) dur = Math.max(dur, ev[ev.length - 1].t);
  trees.sort((a, b) => a.y - b.y);
  return { N, terr, elev, cls, trees, res, P, teams, ev, dur: Math.ceil(dur), name: m.name };
}

// ---------- terrain, painted once ----------
function paintTerrain(M) {
  const N = M.N, R = N >= 200 ? 3 : 4, W = N * R, cls = M.cls, elev = M.elev;
  const cv = document.createElement('canvas'); cv.width = cv.height = W;
  const g = cv.getContext('2d'), img = g.createImageData(W, W), d = img.data;
  const eUp = new Float32Array(W * W), wat = new Uint8Array(W * W);
  const cand = [0, 0, 0, 0], cw = [0, 0, 0, 0];
  for (let py = 0; py < W; py++) {
    const v = (py + .5) / R - .5; let j0 = Math.floor(v); const fv = v - j0; let j1 = j0 + 1; j0 = clamp(j0, 0, N - 1); j1 = clamp(j1, 0, N - 1);
    for (let px = 0; px < W; px++) {
      const u = (px + .5) / R - .5; let i0 = Math.floor(u); const fu = u - i0; let i1 = i0 + 1; i0 = clamp(i0, 0, N - 1); i1 = clamp(i1, 0, N - 1);
      const a = j0 * N + i0, b = j0 * N + i1, c2 = j1 * N + i0, d2 = j1 * N + i1;
      const w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv;
      eUp[py * W + px] = elev[a] * w00 + elev[b] * w10 + elev[c2] * w01 + elev[d2] * w11;
      let n = 0;
      const add = (k, w) => { for (let q = 0; q < n; q++) if (cand[q] === k) { cw[q] += w; return; } cand[n] = k; cw[n] = w; n++; };
      add(cls[a], w00); add(cls[b], w10); add(cls[c2], w01); add(cls[d2], w11);
      const tone = vnoise(px * .05 + 11, py * .05 + 7), grain = (vnoise(px * .9, py * .9) - .5) * 12;
      let ca, cb = null, mixT = 1, foam = 0, kA;
      if (n === 1) kA = cand[0];
      else {
        let bi = -1, bv = -9, si = -1, sv = -9;
        for (let q = 0; q < n; q++) {
          const k = cand[q], wv = cw[q] + (vnoise(px * .13 + k * 37.7, py * .13 - k * 19.3) - .5) * .5;
          if (wv > bv) { si = bi; sv = bv; bi = q; bv = wv; } else if (wv > sv) { si = q; sv = wv; }
        }
        kA = cand[bi]; const kB = cand[si], diff = bv - sv;
        mixT = clamp(.5 + diff / .22, .5, 1);
        if (mixT < 1) { cb = kB; if (IS_WATER[kA] !== IS_WATER[kB] && diff < .1) foam = (1 - diff / .1) * .42; }
      }
      const c1 = CLS_RGB[kA]; let r = c1[0][0] + (c1[1][0] - c1[0][0]) * tone, gg = c1[0][1] + (c1[1][1] - c1[0][1]) * tone, bb = c1[0][2] + (c1[1][2] - c1[0][2]) * tone;
      if (cb != null) { const c3 = CLS_RGB[cb]; const r2 = c3[0][0] + (c3[1][0] - c3[0][0]) * tone, g2 = c3[0][1] + (c3[1][1] - c3[0][1]) * tone, b2 = c3[0][2] + (c3[1][2] - c3[0][2]) * tone; r = r2 + (r - r2) * mixT; gg = g2 + (gg - g2) * mixT; bb = b2 + (bb - b2) * mixT; }
      if (foam) { r += (255 - r) * foam; gg += (255 - gg) * foam; bb += (255 - bb) * foam; }
      const o = (py * W + px) * 4; d[o] = clamp(r + grain, 0, 255); d[o + 1] = clamp(gg + grain, 0, 255); d[o + 2] = clamp(bb + grain, 0, 255); d[o + 3] = 255;
      wat[py * W + px] = IS_WATER[kA] ? 1 : 0;
    }
  }
  // light from the north-west: slopes facing it are brighter, high ground a little lighter
  const k = Math.max(1, Math.round(R * .6));
  for (let py = 0; py < W; py++) for (let px = 0; px < W; px++) {
    const idx = py * W + px; if (wat[idx]) continue;
    const e = eUp[idx], eNW = eUp[clamp(py - k, 0, W - 1) * W + clamp(px - k, 0, W - 1)], eSE = eUp[clamp(py + k, 0, W - 1) * W + clamp(px + k, 0, W - 1)];
    const sh = 1 + .045 * e + .13 * (eSE - eNW), o = idx * 4;
    d[o] = clamp(d[o] * sh, 0, 255); d[o + 1] = clamp(d[o + 1] * sh, 0, 255); d[o + 2] = clamp(d[o + 2] * sh, 0, 255);
  }
  g.putImageData(img, 0, 0);
  return cv;
}

// ---------- trees: batched by colour so thousands stay quick ----------
function treeBuckets(M) {
  const map = new Map();
  M.trees.forEach(t => {
    const base = treeRgb(t.n), lvl = Math.floor(hash2(Math.floor(t.x * 4), Math.floor(t.y * 4)) * 3), key = base.join(',') + '|' + lvl;
    let b = map.get(key); if (!b) { const f = [.88, 1, 1.12][lvl]; b = { rgb: base.map(v => clamp(v * f, 0, 255)), pts: [] }; map.set(key, b); }
    b.pts.push(t.x, t.y);
  });
  return [...map.values()].map(b => ({ rgb: b.rgb, pts: Float32Array.from(b.pts) }));
}
function drawTrees(c, buckets, per, x0, y0, x1, y1) {
  // c is already translated to the map origin; per = screen px per tile
  const vis = (x, y) => x >= x0 - 1 && x <= x1 + 1 && y >= y0 - 1 && y <= y1 + 1;
  c.fillStyle = 'rgba(8,22,10,.38)'; c.beginPath();
  buckets.forEach(b => { for (let i = 0; i < b.pts.length; i += 2) { const x = b.pts[i], y = b.pts[i + 1]; if (!vis(x, y)) continue; const sx = (x + .1) * per, sy = (y + .22) * per; c.moveTo(sx + .64 * per, sy); c.ellipse(sx, sy, .64 * per, .44 * per, 0, 0, 6.2832); } });
  c.fill();
  buckets.forEach(b => {
    c.fillStyle = rgbStr(b.rgb); c.beginPath();
    for (let i = 0; i < b.pts.length; i += 2) { const x = b.pts[i], y = b.pts[i + 1]; if (!vis(x, y)) continue; const sx = x * per, sy = y * per; c.moveTo(sx + .72 * per, sy); c.arc(sx, sy, .72 * per, 0, 6.2832); }
    c.fill();
    c.fillStyle = rgbStr(mix(b.rgb, [255, 255, 235], .22), .75); c.beginPath();
    for (let i = 0; i < b.pts.length; i += 2) { const x = b.pts[i], y = b.pts[i + 1]; if (!vis(x, y)) continue; const sx = (x - .2) * per, sy = (y - .26) * per; c.moveTo(sx + .36 * per, sy); c.arc(sx, sy, .36 * per, 0, 6.2832); }
    c.fill();
  });
}

// ---------- the live view ----------
const savedView = () => { try { return localStorage.getItem('mm-view') === 'iso'; } catch (e) { return false; } };
const S = { busy: false, full: false, hudAt: 0, t: 0, playing: false, speed: 60, layers: { terr: true, res: true, bld: true, cam: false, iso: savedView() }, filt: 'all', z: 1, ox: 0, oy: 0, fit: 1, dirty: true, ptr: 0, last: 0, raf: 0, hits: [], inited: null };
let M = null, base = null, ground = null, buckets = null, PX = 8, fields = null, owner = null, terrCv = null, terrCtx = null, terrImg = null, counts = null, shares = null;
let DOM = null, ENV = null;

function kernel(f, N, e, sign) {
  if (e.link) return;
  const s = SPEC[e.kind] || SPEC.other, R = s.R, W = s.W * sign;
  const pts = e.kind === 'wall' ? wallPts(e) : [[e.x, e.y]];
  const Rr = e.kind === 'wall' ? 3 : R, Wt = e.kind === 'wall' ? .2 * sign : W, r2 = Rr * Rr;
  for (const [cx, cy] of pts) {
    const x0 = Math.max(0, Math.floor(cx - Rr)), x1 = Math.min(N - 1, Math.ceil(cx + Rr)), y0 = Math.max(0, Math.floor(cy - Rr)), y1 = Math.min(N - 1, Math.ceil(cy + Rr));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const dx = x + .5 - cx, dy = y + .5 - cy, q = (dx * dx + dy * dy) / r2; if (q < 1) f[y * N + x] += Wt * (1 - q); }
  }
}
function wallPts(e) {
  const dx = e.x2 - e.x, dy = e.y2 - e.y, len = Math.max(Math.abs(dx), Math.abs(dy)), n = Math.max(1, Math.ceil(len / 4)), out = [];
  for (let i = 0; i <= n; i++) out.push([e.x + dx * i / n, e.y + dy * i / n]);
  return out;
}
const THR = .12;
function ownerOf(i, F) {
  let b = -1, bv = THR, s = 0;
  for (let k = 0; k < F.length; k++) { const v = F[k][i]; if (v > bv) { s = bv > THR ? bv : 0; bv = v; b = k; } else if (v > s) s = v; }
  return b;
}
function resetField() { fields = M.teams.map(() => new Float32Array(M.N * M.N)); counts = M.teams.map(() => ({ b: 0, castles: 0, towers: 0 })); S.ptr = 0; }
function seek(t) {
  const ev = M.ev;
  while (S.ptr < ev.length && ev[S.ptr].t <= t) { const e = ev[S.ptr]; kernel(fields[e.team], M.N, e, 1); tally(e, 1); S.ptr++; S.dirty = true; }
  while (S.ptr > 0 && ev[S.ptr - 1].t > t) { S.ptr--; const e = ev[S.ptr]; kernel(fields[e.team], M.N, e, -1); tally(e, -1); S.dirty = true; }
}
function tally(e, s) { const c = counts[e.team]; if (e.kind === 'wall') return; c.b += s; if (e.kind === 'castle') c.castles += s; if (e.kind === 'tower') c.towers += s; }

function computeShares() {
  const N = M.N, K = 160, F = M.teams.map(() => new Float32Array(N * N)), out = [], ev = M.ev; let p = 0;
  for (let s = 0; s < K; s++) {
    const t = M.dur * s / (K - 1);
    while (p < ev.length && ev[p].t <= t) { kernel(F[ev[p].team], N, ev[p], 1); p++; }
    const c = M.teams.map(() => 0);
    for (let i = 0; i < N * N; i++) { const o = ownerOf(i, F); if (o >= 0) c[o]++; }
    out.push(c);
  }
  return out;
}

function paintTerritory() {
  const N = M.N, d = terrImg.data, nT = M.teams.length;
  if (owner.length !== N * N) owner = new Int8Array(N * N);
  const own = new Float32Array(nT); let total = 0;
  for (let i = 0; i < N * N; i++) { const o = ownerOf(i, fields); owner[i] = o; if (o >= 0) { own[o]++; total++; } }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, o = owner[i], q = i * 4;
    if (o < 0) { d[q + 3] = 0; continue; }
    const col = M.teams[o].col, v = Math.min(1, fields[o][i]);
    const nb = [x > 0 ? owner[i - 1] : o, x < N - 1 ? owner[i + 1] : o, y > 0 ? owner[i - N] : o, y < N - 1 ? owner[i + N] : o];
    let edge = false, front = false;
    for (const n of nb) if (n !== o) { edge = true; if (n >= 0) front = true; }
    if (front) { d[q] = 255; d[q + 1] = 255; d[q + 2] = 255; d[q + 3] = 175; }
    else if (edge) { const c = mix(col, [255, 255, 255], .35); d[q] = c[0]; d[q + 1] = c[1]; d[q + 2] = c[2]; d[q + 3] = 150; }
    else { d[q] = col[0]; d[q + 1] = col[1]; d[q + 2] = col[2]; d[q + 3] = 38 + 70 * v; }
  }
  terrCtx.putImageData(terrImg, 0, 0);
  S.share = own.map(v => v / (N * N)); S.dirty = false;
}

// ---------- isometric: the in-game diamond, with tile (0,0) at the left corner ----------
const K = Math.SQRT1_2;
// where a point on the map lands on screen; m is the same thing as a canvas transform, for flat layers
function projector(v) {
  const tp = v.tp, iso = !!v.layers.iso;
  const m = iso ? [K * tp, -K / 2 * tp, K * tp, K / 2 * tp, v.ox, v.oy + M.N * K / 2 * tp] : [tp, 0, 0, tp, v.ox, v.oy];
  return { m, iso, X: (x, y) => m[0] * x + m[2] * y + m[4], Y: (x, y) => m[1] * x + m[3] * y + m[5] };
}
// how big the whole map is on screen at tp pixels per tile
const span = (tp, iso) => iso ? [M.N * tp * Math.SQRT2, M.N * tp * K] : [M.N * tp, M.N * tp];
// lay an image that covers the whole map flat on the ground
function onGround(c, P, img) { c.save(); c.transform(...P.m); c.drawImage(img, 0, 0, M.N, M.N); c.restore(); }
function diamond(c, P, x, y, half) {
  c.beginPath(); c.moveTo(P.X(x - half, y - half), P.Y(x - half, y - half));
  for (const [dx, dy] of [[1, -1], [1, 1], [-1, 1]]) c.lineTo(P.X(x + dx * half, y + dy * half), P.Y(x + dx * half, y + dy * half));
  c.closePath();
}
// one standing tree, drawn once per colour and size and then stamped
const SPRITES = new Map();
function treeSprite(rgb, pine, r) {
  const key = rgb.join(',') + (pine ? 'p' : 'o') + r;
  let sp = SPRITES.get(key); if (sp) return sp;
  const w = Math.ceil(r * 2.6), h = Math.ceil(r * 3), ax = w / 2, ay = h - r * .65, cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d'), dark = mix(rgb, [6, 16, 8], .42), light = mix(rgb, [255, 255, 225], .24);
  const dot = (x, y, rad, col) => { g.fillStyle = col; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); };
  g.fillStyle = 'rgba(6,18,8,.34)'; g.beginPath(); g.ellipse(ax + r * .3, ay + r * .08, r * .95, r * .46, 0, 0, 7); g.fill();
  g.fillStyle = '#4a3320'; g.fillRect(ax - r * .13, ay - r * .7, r * .26, r * .74);
  if (pine) {
    const tier = (top, base, half) => {
      g.fillStyle = rgbStr(dark); g.beginPath(); g.moveTo(ax, top); g.lineTo(ax + half, base); g.lineTo(ax - half, base); g.closePath(); g.fill();
      g.fillStyle = rgbStr(rgb); g.beginPath(); g.moveTo(ax, top); g.lineTo(ax + half * .12, base - r * .08); g.lineTo(ax - half, base); g.closePath(); g.fill();
    };
    tier(ay - r * 1.75, ay - r * .45, r * .9); tier(ay - r * 2.2, ay - r * 1.05, r * .7);
  } else {
    dot(ax, ay - r * 1.12, r * .98, rgbStr(dark)); dot(ax - r * .08, ay - r * 1.26, r * .86, rgbStr(rgb)); dot(ax - r * .3, ay - r * 1.5, r * .42, rgbStr(light));
  }
  sp = { cv, ax, ay }; SPRITES.set(key, sp); return sp;
}
function isoTreeList() {
  return M.trees.map(t => {
    const f = [.88, 1, 1.12][Math.floor(hash2(Math.floor(t.x * 4), Math.floor(t.y * 4)) * 3)];
    return { x: t.x, y: t.y, rgb: treeRgb(t.n).map(v => Math.round(clamp(v * f, 0, 255))), pine: /pine|snow/i.test(String(t.n || '')) };
  }).sort((a, b) => (a.y - a.x) - (b.y - b.x));     // back to front
}
let ISO = null;
function drawIsoTrees(c, P, tp, W, H) {
  const r = Math.max(2, Math.round(tp * .66 * 2) / 2);
  for (const t of ISO.trees) {
    const sx = P.X(t.x, t.y), sy = P.Y(t.x, t.y);
    if (sx < -30 || sy < -30 || sx > W + 30 || sy > H + 60) continue;
    const sp = treeSprite(t.rgb, t.pine, r); c.drawImage(sp.cv, sx - sp.ax, sy - sp.ay);
  }
}
// the ground as a slab seen from the south, with its trees: painted once per game
function isoScene() {
  if (ISO && ISO.of === M) return ISO;
  const pad = Math.ceil(3 * PX), depth = Math.ceil(1.6 * PX), cv = document.createElement('canvas');
  const [w, h] = span(PX, true);
  cv.width = Math.ceil(w); cv.height = Math.ceil(h) + pad + depth;
  ISO = { of: M, cv, pad, trees: isoTreeList() };
  const g = cv.getContext('2d'), P = projector({ ox: 0, oy: pad, tp: PX, layers: { iso: true } }), N = M.N;
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  const side = (a, b, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(P.X(...a), P.Y(...a)); g.lineTo(P.X(...b), P.Y(...b)); g.lineTo(P.X(...b), P.Y(...b) + depth); g.lineTo(P.X(...a), P.Y(...a) + depth); g.closePath(); g.fill(); };
  side([0, 0], [0, N], '#4b3a28'); side([0, N], [N, N], '#33281c');
  onGround(g, P, ground);
  drawIsoTrees(g, P, PX, cv.width, cv.height);
  return ISO;
}

// ---------- drawing ----------
// a gate: two posts, a wooden door between them, a stripe in the owner's colour
function drawFarm(c, cx, cy, size) {
  const x = cx - size / 2, y = cy - size / 2;
  c.fillStyle = '#8fae37'; c.fillRect(x, y, size, size);
  if (size >= 7) { c.fillStyle = '#c3d65c'; const n = size >= 18 ? 4 : 3, h = size / (n * 2 + 1); for (let i = 0; i < n; i++) c.fillRect(x + size * .08, y + h * (i * 2 + 1), size * .84, h); }
  c.lineWidth = Math.max(1, size * .07); c.strokeStyle = '#4d5a1e'; c.strokeRect(x + .5, y + .5, size - 1, size - 1);
}
function drawPasture(c, cx, cy, size) {
  const x = cx - size / 2, y = cy - size / 2;
  c.fillStyle = '#a5a892'; c.fillRect(x, y, size, size);
  c.lineWidth = Math.max(1, size * .08); c.strokeStyle = '#4f4b3c'; c.strokeRect(x + .5, y + .5, size - 1, size - 1);
  if (size >= 9) { c.fillStyle = '#6f6a55'; [0, .5, 1].forEach(f => [[x + f * (size - 1), y], [x + f * (size - 1), y + size - 1], [x, y + f * (size - 1)], [x + size - 1, y + f * (size - 1)]].forEach(q => c.fillRect(q[0] - 1.2, q[1] - 1.2, 2.6, 2.6))); c.fillStyle = '#f1ece0'; [[.3, .34], [.68, .48], [.42, .72]].forEach(q => { c.beginPath(); c.ellipse(x + q[0] * size, y + q[1] * size, size * .11, size * .075, 0, 0, 7); c.fill(); }); }
}
let CAM = {};
const camOwner = () => (M.P[S.eye] && M.P[S.eye].cam ? M.P[S.eye] : M.P.find(p => p.cam));
// other players' screens are in their own recordings, fetched from the game's server only when someone picks them
const RECORDING = 'https://api.ageofempires.com/api/GameStats/AgeII/GetMatchReplay/';
let readerScript = null;
function replayReader() {
  if (window.ReplayOrder && window.ReplayOrder.villagers) return Promise.resolve(window.ReplayOrder);
  return readerScript || (readerScript = new Promise((ok, no) => {
    const sc = document.createElement('script'); sc.src = 'replay-order.js?v=17'; sc.onload = () => ok(window.ReplayOrder); sc.onerror = () => { readerScript = null; no(new Error('could not load the reader')); }; document.head.appendChild(sc);
  }));
}
// villager counts: recordings are only fetched once someone uses the replay (see vill-count.js)
function wantCounts() {
  if (!window.VillCount || !ENV || !M) return;
  const sh = ENV.share();
  window.VillCount.want(sh.id, M.P.map(p => ({ num: p.num, pid: p.pid })), replayReader, /console/i.test(sh.ladder));
}
function refresh() { if (!DOM || !M || !document.body.contains(DOM.cv)) return; DOM.rosterHtml = null; S.dirty = true; draw(); updateRoster(); if (S.full) updateHud(true); }
async function loadCam(p, model) {
  const id = ENV.share().id, reader = await replayReader();
  const r = await fetch(`${RECORDING}?gameId=${id}&profileId=${p.pid}&matchId=${id}`);
  if (!r.ok) { const e = new Error('HTTP ' + r.status); e.none = r.status === 404; throw e; }
  const views = await reader.screens(await r.arrayBuffer());
  // the recording says whose screen it is: trust that over which profile we asked for
  if (!views || !views.length || (views[0][3] !== p.num && model.P.some(q => q.num === views[0][3]))) { const e = new Error('not this player'); e.none = true; throw e; }
  p.cam = camSteps(views.map(v => v[0] / 1000), views.map(v => v[1]), views.map(v => v[2]));
  if (!p.cam) { const e = new Error('empty'); e.none = true; throw e; }
}
function fillEyes() {
  if (!DOM || !DOM.eyes) return;
  const cur = camOwner();
  DOM.eyes.innerHTML = M.P.map(p => `<option value="${p.i}"${cur === p ? ' selected' : ''}${p.noCam || (!p.cam && !pageOf(p)) ? ' disabled' : ''}>${DOM.esc(p.name)}${p.noCam ? ' (no recording)' : ''}</option>`).join('');
  const btn = DOM.togs.querySelector('[data-l="cam"]');
  btn.hidden = DOM.eyes.hidden = !cur;
  if (cur) btn.innerHTML = `👁 Camera <i style="background:${rgbStr(cur.col)}"></i>`;
}
async function pickEye(i) {
  const model = M, p = model.P[i];
  DOM.eyeMsg.textContent = '';
  if (!p.cam) {
    DOM.eyes.disabled = true; DOM.eyeMsg.textContent = 'Getting ' + p.name + '’s recording…';
    try { await loadCam(p, model); DOM.eyeMsg.textContent = ''; }
    catch (err) {
      console.warn('camera recording', err); if (err.none) p.noCam = true;
      DOM.eyeMsg.textContent = err.none ? 'The game has no recording from ' + p.name + '.' : 'Could not get ' + p.name + '’s recording. Try again in a moment.';
      DOM.eyes.disabled = false; fillEyes(); return;
    }
    DOM.eyes.disabled = false;
  }
  if (M !== model) return;
  S.eye = i; S.layers.cam = true; DOM.togs.querySelector('[data-l="cam"]').classList.add('on'); fillEyes(); draw();
}
// add up where the screen has been, from the start to sample k
function camUpTo(p, k) {
  const N = M.N;
  if (CAM.M !== M || CAM.who !== p || k < CAM.upto) {
    const homes = M.P.map(q => { const tc = M.ev.find(e => e.p === q.i && e.name === 'Town Center'); const h = tc || q.start; return h ? { x: h.x, y: h.y, p: q } : null; }).filter(Boolean);
    CAM = { M, who: p, upto: 0, grid: new Float32Array(N * N), homes, own: 0, ally: 0, foe: 0, other: 0, away: 0, best: 0, bestAt: 0, drawnAt: 0, painted: -1, cv: null };
  }
  const t = p.cam;
  for (; CAM.upto < k; CAM.upto++) {
    const i = CAM.upto, x = t.x[i], y = t.y[i], gx = x | 0, gy = y | 0;
    if (gx >= 0 && gy >= 0 && gx < N && gy < N) CAM.grid[gy * N + gx] += CAM_STEP;
    let near = null, nd = HOME_R; for (const h of CAM.homes) { const d = Math.hypot(x - h.x, y - h.y); if (d < nd) { nd = d; near = h.p; } }
    const where = !near ? 'other' : near === p ? 'own' : near.team === p.team ? 'ally' : 'foe';
    CAM[where] += CAM_STEP;
    if (where === 'own') CAM.away = 0; else { CAM.away += CAM_STEP; if (CAM.away > CAM.best) { CAM.best = CAM.away; CAM.bestAt = (i + 1) * CAM_STEP - CAM.away; } }
  }
}
const camSamples = (p, time) => { let n = Math.min(p.cam.n, Math.floor(time / CAM_STEP)); if (p.resign != null) n = Math.min(n, Math.floor(p.resign / CAM_STEP)); return Math.max(0, n); };
// the heat picture: one pixel per tile, smoothed, repainted a few times a second at most
function camHeat() {
  const N = M.N, now = performance.now();
  if (CAM.cv && (CAM.painted === CAM.upto || (S.playing && now - CAM.drawnAt < 250))) return CAM.cv;
  let a = Float32Array.from(CAM.grid), b = new Float32Array(N * N);
  const R = 3;
  for (let pass = 0; pass < 2; pass++) for (const [step, line] of [[1, N], [N, 1]]) {
    for (let l = 0; l < N; l++) { let sum = 0; const o = l * line; for (let i = -R; i < N; i++) { if (i + R < N) sum += a[o + (i + R) * step]; if (i - R - 1 >= 0) sum -= a[o + (i - R - 1) * step]; if (i >= 0) b[o + i * step] = sum; } }
    [a, b] = [b, a];
  }
  const seen = a.filter(v => v > .01).sort(), max = seen.length ? seen[Math.floor(seen.length * .97)] : 0;
  const cv = CAM.cv || document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'), img = g.createImageData(N, N);
  if (max > 0) for (let i = 0; i < a.length; i++) { const v = Math.min(1, a[i] / max); if (v < .06) continue; const f = v, o = i * 4; img.data[o] = 255; img.data[o + 1] = 30 + 215 * Math.pow(f, 1.7); img.data[o + 2] = 40 * f + 150 * Math.pow(f, 5); img.data[o + 3] = Math.min(225, 30 + 230 * Math.pow(f, .9)); }
  g.putImageData(img, 0, 0); CAM.cv = cv; CAM.painted = CAM.upto; CAM.drawnAt = now;
  return cv;
}
// where the screen is now, with the last few seconds of movement behind it
function drawCamNow(c, p, time, P, tp) {
  const k = camSamples(p, time), t = p.cam; if (!k || (p.resign != null && time > p.resign) || time > t.n * CAM_STEP + 5) return;
  c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = 2;
  for (let i = Math.max(1, k - 30); i < k; i++) { c.strokeStyle = 'rgba(255,255,255,' + (.55 * (1 - (k - i) / 30)).toFixed(2) + ')'; c.beginPath(); c.moveTo(P.X(t.x[i - 1], t.y[i - 1]), P.Y(t.x[i - 1], t.y[i - 1])); c.lineTo(P.X(t.x[i], t.y[i]), P.Y(t.x[i], t.y[i])); c.stroke(); }
  const sx = P.X(t.x[k - 1], t.y[k - 1]), sy = P.Y(t.x[k - 1], t.y[k - 1]), r = Math.max(14, 11 * tp), ry = P.iso ? r * .55 : r;
  c.beginPath(); c.ellipse(sx, sy, r, ry, 0, 0, 7); c.lineWidth = 4.5; c.strokeStyle = 'rgba(0,0,0,.6)'; c.stroke(); c.lineWidth = 2.2; c.strokeStyle = '#fff'; c.stroke();
  c.beginPath(); c.arc(sx, sy, 3.5, 0, 7); c.fillStyle = rgbStr(p.col); c.fill(); c.lineWidth = 1.5; c.strokeStyle = '#fff'; c.stroke();
}
function updateCam() {
  if (!DOM || !DOM.cam) return;
  const p = camOwner(), on = !!(p && S.layers.cam);
  if (DOM.cam.hidden === on) DOM.cam.hidden = !on;
  if (!on || S.held) return;
  camUpTo(p, camSamples(p, S.t));
  const total = CAM.upto * CAM_STEP, pct = v => total ? Math.round(v / total * 100) + '%' : '—';
  const items = [['Own base', pct(CAM.own)]].concat(M.teams[p.team] && M.teams[p.team].ps.length > 1 ? [['Allies', pct(CAM.ally)]] : [], [['Enemy base', pct(CAM.foe)], ['Elsewhere', pct(CAM.other)],
    ['Longest away from home', CAM.best ? ENV.clk(CAM.best) + ' (from ' + ENV.clk(CAM.bestAt) + ')' : '—']]);
  const html = `<b><i style="background:${rgbStr(p.col)}"></i><span>${who(p, DOM.esc(p.name))}'s camera</span></b>${items.map(q => `<span>${q[0]} <strong>${q[1]}</strong></span>`).join('')}<small>Each recording holds one player’s screen. Pick another name by the Camera button to see theirs.</small>`;
  if (html !== DOM.camHtml) { DOM.cam.innerHTML = html; DOM.camHtml = html; }
}
function drawGate(c, e, P, tp, col, lift) {
  const d = e.dir || [1, 0], x0 = e.x - d[0] * 1.5, y0 = e.y - d[1] * 1.5, x1 = e.x + d[0] * 1.5, y1 = e.y + d[1] * 1.5;
  const ax = P.X(x0, y0), ay = P.Y(x0, y0) - lift, bx = P.X(x1, y1), by = P.Y(x1, y1) - lift;
  const post = Math.max(6, tp * 1.25), door = Math.max(4, tp * .85), stone = !/Palisade/i.test(e.name), line = (w, st) => { c.lineWidth = w; c.strokeStyle = st; c.beginPath(); c.moveTo(ax, ay); c.lineTo(bx, by); c.stroke(); };
  c.lineCap = 'butt'; line(door + 2, '#17130f'); line(door, '#8a5a2e'); line(Math.max(1.4, door * .34), rgbStr(col));
  const ang = Math.atan2(by - ay, bx - ax);
  [[ax, ay], [bx, by]].forEach(([x, y]) => { c.save(); c.translate(x, y); c.rotate(ang); c.fillStyle = stone ? '#d6cfc0' : '#b08a55'; c.fillRect(-post / 2, -post / 2, post, post); c.lineWidth = Math.max(1, post * .12); c.strokeStyle = '#17130f'; c.strokeRect(-post / 2, -post / 2, post, post); c.fillStyle = rgbStr(col); c.fillRect(-post * .18, -post * .18, post * .36, post * .36); c.restore(); });
}
function badge(c, kind, cx, cy, size, col, bgDark) {
  const r = Math.max(2, size * .14), x = cx - size / 2, y = cy - size / 2;
  c.fillStyle = rgbStr(bgDark); rr(c, x, y, size, size, r); c.fill();
  c.lineWidth = Math.max(1.2, size * .07); c.strokeStyle = rgbStr(col); rr(c, x + c.lineWidth / 2, y + c.lineWidth / 2, size - c.lineWidth, size - c.lineWidth, r); c.stroke();
  if (size >= 13) { c.save(); c.translate(cx, cy); const s = size * .34; c.fillStyle = '#f4efe4'; c.strokeStyle = '#f4efe4'; c.lineWidth = s * .2; (GL[kind] || GL.other)(c, s, rgbStr(bgDark)); c.restore(); }
}
function resIcon(c, r, sx, sy, tp) {
  const s = Math.max(tp, 5);
  if (r.k === 'gold') { const q = s * .62; c.fillStyle = '#7a5a0e'; c.beginPath(); c.moveTo(sx - q, sy + q * .55); c.lineTo(sx - q * .62, sy - q * .45); c.lineTo(sx, sy - q * .82); c.lineTo(sx + q * .7, sy - q * .35); c.lineTo(sx + q, sy + q * .55); c.lineTo(sx + q * .2, sy + q * .82); c.closePath(); c.fill(); c.fillStyle = '#f3c32f'; c.beginPath(); c.moveTo(sx - q * .8, sy + q * .35); c.lineTo(sx - q * .5, sy - q * .38); c.lineTo(sx, sy - q * .62); c.lineTo(sx + q * .55, sy - q * .25); c.lineTo(sx + q * .78, sy + q * .35); c.lineTo(sx + q * .1, sy + q * .6); c.closePath(); c.fill(); c.fillStyle = 'rgba(255,248,200,.85)'; c.beginPath(); c.moveTo(sx - q * .35, sy - q * .2); c.lineTo(sx, sy - q * .45); c.lineTo(sx + q * .25, sy - q * .15); c.lineTo(sx - q * .1, sy + q * .05); c.closePath(); c.fill(); }
  else if (r.k === 'stone') { const q = s * .62; c.fillStyle = '#464b52'; c.beginPath(); c.moveTo(sx - q, sy + q * .5); c.lineTo(sx - q * .7, sy - q * .5); c.lineTo(sx + q * .1, sy - q * .85); c.lineTo(sx + q * .9, sy - q * .2); c.lineTo(sx + q * .8, sy + q * .6); c.closePath(); c.fill(); c.fillStyle = '#a9afb6'; c.beginPath(); c.moveTo(sx - q * .78, sy + q * .35); c.lineTo(sx - q * .5, sy - q * .38); c.lineTo(sx + q * .08, sy - q * .62); c.lineTo(sx + q * .6, sy - q * .15); c.lineTo(sx + q * .5, sy + q * .4); c.closePath(); c.fill(); c.fillStyle = 'rgba(255,255,255,.55)'; c.beginPath(); c.moveTo(sx - q * .4, sy - q * .2); c.lineTo(sx + q * .05, sy - q * .45); c.lineTo(sx + q * .2, sy - q * .1); c.closePath(); c.fill(); }
  else if (r.k === 'berry') { c.fillStyle = '#2f6a30'; c.beginPath(); c.arc(sx, sy, s * .46, 0, 7); c.fill(); c.fillStyle = '#e0456b'; [[-.2, -.15], [.18, -.2], [-.05, .18], [.22, .12]].forEach(p => { c.beginPath(); c.arc(sx + p[0] * s, sy + p[1] * s, s * .13, 0, 7); c.fill(); }); }
  else if (r.k === 'relic') { const g = c.createRadialGradient(sx, sy, 0, sx, sy, s * 1.5); g.addColorStop(0, 'rgba(255,240,170,.85)'); g.addColorStop(.35, 'rgba(190,150,255,.4)'); g.addColorStop(1, 'rgba(190,150,255,0)'); c.fillStyle = g; c.beginPath(); c.arc(sx, sy, s * 1.5, 0, 7); c.fill(); c.fillStyle = '#fff6cf'; c.strokeStyle = '#6d45b5'; c.lineWidth = Math.max(1.2, s * .1); c.beginPath(); c.moveTo(sx, sy - s * .62); c.lineTo(sx + s * .42, sy); c.lineTo(sx, sy + s * .62); c.lineTo(sx - s * .42, sy); c.closePath(); c.fill(); c.stroke(); }
  else { c.fillStyle = rgbStr(r.col); c.strokeStyle = 'rgba(0,0,0,.45)'; c.lineWidth = 1; c.beginPath(); c.arc(sx, sy, Math.max(2, s * .26), 0, 7); c.fill(); c.stroke(); }
}

function renderScene(c, v) {
  const W = v.W, H = v.H;
  c.fillStyle = '#0c0a08'; c.fillRect(0, 0, W, H);
  const tp = v.tp, N = M.N;                    // screen px per tile
  const P = projector(v), iso = P.iso;
  c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
  // when zoomed in past the painted detail, redraw the trees crisply
  if (iso) {
    const sc = isoScene(), f = tp / PX;
    c.drawImage(sc.cv, v.ox, v.oy - sc.pad * f, sc.cv.width * f, sc.cv.height * f);
    if (tp > PX * 1.4) drawIsoTrees(c, P, tp, W, H);
  } else {
    c.save(); c.translate(v.ox, v.oy);
    c.drawImage(base, 0, 0, N * tp, N * tp);
    if (tp > PX * 1.4) drawTrees(c, buckets, tp, -v.ox / tp, -v.oy / tp, (W - v.ox) / tp, (H - v.oy) / tp);
    c.restore();
  }
  const eye = v.layers.cam ? camOwner() : null;
  if (v.layers.terr) { c.globalAlpha = eye ? .3 : 1; onGround(c, P, terrCv); c.globalAlpha = 1; }
  if (eye) { camUpTo(eye, camSamples(eye, v.time)); onGround(c, P, camHeat()); }
  const inView = (x, y, m) => x > -m && y > -m && x < W + m && y < H + m;
  if (v.layers.res) M.res.forEach(r => { const sx = P.X(r.x, r.y), sy = P.Y(r.x, r.y); if (inView(sx, sy, 30)) resIcon(c, r, sx, sy, tp * 1.3); });
  const hits = v.hits;
  if (v.layers.bld) {
    // walls first
    c.lineCap = 'square'; c.lineJoin = 'round';
    const ws = []; for (let i = 0; i < S.ptr; i++) { const e = M.ev[i]; if (e.kind === 'wall') ws.push(e); }
    const wpx = Math.max(1.5, tp * .8), high = iso ? Math.max(1.5, tp * .65) : 0;
    // [colour for stone and for palisade, width, height above the ground]; isometric walls get a face and a lit top
    const passes = iso ? [[['#17130f', '#17130f'], wpx + 2, 0], [['#77716a', '#634a2c'], wpx, 0], [['#77716a', '#634a2c'], wpx, high / 2], [['#d3cdbf', '#b58b58'], wpx, high]]
      : [[['#17130f', '#17130f'], wpx + 2, 0], [['#c6c0b3', '#a07a4c'], wpx, 0]];
    passes.forEach(([cols, lw, up]) => {
      c.lineWidth = lw;
      ws.forEach(e => { c.strokeStyle = cols[/Palisade/i.test(e.name) ? 1 : 0]; c.beginPath(); c.moveTo(P.X(e.x, e.y), P.Y(e.x, e.y) - up); c.lineTo(P.X(e.x2, e.y2), P.Y(e.x2, e.y2) - up); c.stroke(); });
    });
    // gates sit on top of the walls they belong to
    for (let i = 0; i < S.ptr; i++) {
      const e = M.ev[i]; if (e.kind !== 'gate') continue; const sx = P.X(e.x, e.y), sy = P.Y(e.x, e.y); if (!inView(sx, sy, 60)) continue;
      const lift = iso ? tp * .45 : 0;
      drawGate(c, e, P, tp, M.P[e.p].col, lift); hits.push({ x: sx, y: sy - lift, r: Math.max(8, tp * 2), e });
    }
    // buildings, small and quiet ones underneath
    const order = { eco: 0, tech: 1, mil: 2, def: 3, core: 4 };
    const vis = [];
    for (let i = 0; i < S.ptr; i++) {
      const e = M.ev[i]; if (e.kind === 'wall' || e.kind === 'gate') continue; const sp = SPEC[e.kind] || SPEC.other;
      if (v.filt !== 'all' && sp.cat !== v.filt && sp.cat !== 'core') continue;
      const sx = P.X(e.x, e.y), sy = P.Y(e.x, e.y); if (!inView(sx, sy, 60)) continue;
      vis.push({ e, sp, sx, sy });
    }
    // isometric: fields lie flat underneath, then back to front, with Town Centers on top
    const layer = it => it.e.kind === 'farm' || it.e.kind === 'pasture' ? 0 : it.sp.cat === 'core' ? 2 : 1;
    vis.sort(iso ? (a, b) => layer(a) - layer(b) || a.sy - b.sy : (a, b) => order[a.sp.cat] - order[b.sp.cat] || a.sy - b.sy);
    const field = (draw, x, y, size) => { if (!iso) { draw(c, x, y, size); return; } c.save(); c.translate(x, y); c.transform(K, -K / 2, K, K / 2, 0, 0); draw(c, 0, 0, size); c.restore(); };
    vis.forEach(it => {
      const e = it.e, sp = it.sp, col = M.P[e.p].col, dark = mix(col, [14, 12, 10], .62);
      let size = sp.fp * tp, minS = sp.cat === 'eco' ? 0 : (sp.cat === 'core' ? 20 : 15);
      if (size < minS) size = minS;
      let lift = 0;
      if (e.kind === 'farm') { size = Math.max(5, size * .94); field(drawFarm, it.sx, it.sy, size); }
      else if (e.kind === 'pasture') { size = Math.max(6, size * .94); field(drawPasture, it.sx, it.sy, size); }
      else if (ECO_QUIET.has(e.kind) && size < 14) {
        c.fillStyle = rgbStr(mix(col, [14, 12, 10], .3), .78);
        if (iso) { diamond(c, P, e.x, e.y, Math.max(4, size) / tp / 2); c.fill(); }
        else c.fillRect(it.sx - Math.max(2, size / 2), it.sy - Math.max(2, size / 2), Math.max(4, size), Math.max(4, size));
        size = Math.max(4, size);
      } else {
        if (iso) {   // the building stands on its footprint
          diamond(c, P, e.x, e.y, sp.fp / 2); c.fillStyle = rgbStr(dark, .8); c.fill(); c.lineWidth = 1; c.strokeStyle = rgbStr(col); c.stroke();
          lift = size * .34;
        }
        badge(c, e.kind, it.sx, it.sy - lift, size, col, dark);
      }
      hits.push({ x: it.sx, y: it.sy - lift, r: Math.max(7, size / 2), e });
    });
    // who is who, at the starting Town Centers
    const k = v.label || 1; c.font = '700 ' + 11.5 * k + 'px system-ui,sans-serif'; c.textBaseline = 'middle';
    M.P.forEach(p => {
      if (!p.start) return; const sx = P.X(p.start.x, p.start.y), sy = P.Y(p.start.x, p.start.y) - Math.max(24, (iso ? 2.8 : 2.4) * tp) - 4; if (!inView(sx, sy, 80)) return;
      const label = p.name, tw = c.measureText(label).width + 24 * k;
      c.fillStyle = 'rgba(16,14,12,.86)'; rr(c, sx - tw / 2, sy - 10 * k, tw, 20 * k, 10 * k); c.fill(); c.strokeStyle = rgbStr(p.col); c.lineWidth = 1.5; c.stroke();
      c.fillStyle = rgbStr(p.col); c.beginPath(); c.arc(sx - tw / 2 + 11 * k, sy, 4.5 * k, 0, 7); c.fill();
      c.fillStyle = '#EDE8DD'; c.textAlign = 'left'; c.fillText(label, sx - tw / 2 + 20 * k, sy + .5);
      if (v.names && pageOf(p)) v.names.push({ x: sx - tw / 2, y: sy - 10 * k, w: tw, h: 20 * k, p });
    });
  }
  if (eye) drawCamNow(c, eye, v.time, P, tp);
}
function draw() {
  if (!DOM || !M || S.busy) return;
  const cv = DOM.cv, c = DOM.c, dpr = DOM.dpr;
  seek(S.t);
  if (S.dirty) { paintTerritory(); updateStats(); }
  updateHud();
  updateRoster();
  updateCam();
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  S.hits = []; S.names = [];
  renderScene(c, { names: S.names, time: S.t, W: DOM.w, H: DOM.h, ox: S.ox, oy: S.oy, tp: S.z * PX, layers: S.layers, filt: S.filt, hits: S.hits });
  // scale of the picture itself
  cv.style.touchAction = S.full || S.z > S.fit * 1.02 ? 'none' : 'pan-y';
}

function updateStats() {
  if (!DOM) return;
  const sh = S.share || [], html = M.teams.map((t, i) => {
    const cn = counts[i], pct = sh[i] != null ? Math.round(sh[i] * 100) : 0;
    return `<span class="mm-st"><i style="background:${rgbStr(t.col)}"></i><b>${t.ps.map(q => who(q, DOM.esc(q.name))).join(' &amp; ') || 'Player'}</b> holds ${pct}% of the map · ${cn.b} buildings${cn.castles ? ` · ${cn.castles} castle${cn.castles > 1 ? 's' : ''}` : ''}${cn.towers ? ` · ${cn.towers} tower${cn.towers > 1 ? 's' : ''}` : ''}</span>`;
  }).join('');
  DOM.stats.innerHTML = html;
}

// ---------- the full screen board: what each player has made by this moment ----------
const AGES = ['Dark', 'Feudal', 'Castle', 'Imperial'];
// short names, the way players say them
const UNIT_WORDS = { 'Scout Cavalry': 'scouts', 'Spearman': 'spears', 'Militia': 'militia', 'Skirmisher': 'skirms', 'Battering Ram': 'rams', 'Trebuchet': 'trebs', 'Scorpion': 'scorps', 'Hand Cannoneer': 'hand cannons', 'Elephant Archer': 'ele archers', 'Flemish Militia': 'flemish militia', 'Organ Gun': 'organ guns' };
const unitWord = n => UNIT_WORDS[n] || n.toLowerCase().replace(/man$/, 'men').replace(/([^s])$/, '$1s');
// every name on the map view leads to that player's page, in a new tab so the replay stays where it is
const pageOf = p => p.pid != null && p.pid > 0 ? 'player.html?id=' + p.pid : null;
const who = (p, inner) => pageOf(p) ? `<a class="mm-link" href="${pageOf(p)}" target="_blank" rel="noopener">${inner}</a>` : inner;
const countsLine = (p, t) => { const x = playerNow(p, t); return 'vills ' + x.vtxt + (x.top.length ? ' · ' + unitWord(x.top[0][0]) + ' ' + x.top[0][1] : ''); };
function updateRoster() {
  if (!DOM || !DOM.roster || S.full || S.held) return;
  const html = M.teams.map(tm => `<div>${tm.ps.map(p => `<p><i style="background:${rgbStr(p.col)}"></i><b>${who(p, DOM.esc(p.name))}</b><span>${DOM.esc(countsLine(p, S.t))}</span></p>`).join('')}</div>`).join('');
  if (html !== DOM.rosterHtml) { DOM.roster.innerHTML = html; DOM.rosterHtml = html; }
}
function playerNow(p, t) {
  let vils = 0, army = 0, recent = 0; const types = {};
  for (const u of p.units) {
    if (u.t > t) break;
    if (u.name === 'Villager') vils += u.n;
    else if (!ECO_UNITS.has(u.name)) { army += u.n; types[u.name] = (types[u.name] || 0) + u.n; if (u.t > t - 60) recent += u.n; }
  }
  let bank = null; for (const r of p.bank) { if (r.t > t) break; bank = r.res; }
  const m = Math.floor(t / 60); const eapm = p.eapm[m] != null ? p.eapm[m] : (t < 3600 && p.eapm[m - 1] != null ? p.eapm[m - 1] : null);
  const age = ['feudal_age', 'castle_age', 'imperial_age'].filter(k => p.up && p.up[k] != null && p.up[k] <= t).length;
  let vtxt = String(vils);
  if (window.VillCount && window.VillCount.has(p.num)) { vils = window.VillCount.at(p.num, t); vtxt = window.VillCount.label(p.num, t); }
  return { vils, vtxt, army, recent, bank, eapm, age, top: Object.entries(types).sort((a, b) => b[1] - a[1]).slice(0, 5), prod: 0, out: p.resign != null && t >= p.resign };
}
function splitBar(label, values, show) {
  const tot = values.reduce((a, b) => a + b, 0);
  return `<div class="mm-split"><span class="mm-sl">${label}</span><div class="mm-sbar">${values.map((v, i) => `<i style="flex:${tot ? v / tot : 1} 1 0;background:${rgbStr(M.teams[i].col, tot ? .9 : .25)}"><b>${show(v)}</b></i>`).join('')}</div></div>`;
}
function updateHud(force) {
  if (!DOM || !S.full || (S.held && !force)) return;
  const now = performance.now(); if (!force && S.playing && now - S.hudAt < 150) return; S.hudAt = now;
  const t = S.t, st = M.P.map(p => playerNow(p, t));
  for (let i = 0; i < S.ptr; i++) { const e = M.ev[i], sp = SPEC[e.kind]; if (sp && sp.cat === 'mil') st[e.p].prod++; }
  const teamSum = k => M.teams.map(tm => tm.ps.reduce((a, p) => a + st[p.i][k], 0));
  const rows = M.teams.map(tm => tm.ps.map(p => {
    const x = st[p.i];
    return `<tr${x.out ? ' class="out"' : ''}><td class="mm-who"><i style="background:${rgbStr(p.col)}"></i><b>${who(p, DOM.esc(p.name))}</b> <span>${DOM.esc(p.civ || '')}${x.out ? ' · resigned' : ''}</span></td>
      <td data-l="Age"><em class="mm-age a${x.age}">${AGES[x.age]}</em></td><td class="n" data-l="Villagers">${x.vtxt}</td>
      <td class="n" data-l="Army"><strong>${x.army}</strong><small>${x.recent ? '+' + x.recent : ''}</small></td><td class="n" data-l="Army buildings">${x.prod}</td>
      <td class="n" data-l="Bank">${x.bank == null ? '—' : x.bank.toLocaleString()}</td><td class="n" data-l="eAPM">${x.eapm == null ? '—' : x.eapm}</td>
      <td class="mm-mk"><div>${x.top.map(u => `<span>${DOM.esc(u[0])} <b>${u[1]}</b></span>`).join('') || '<span class="none">No army yet</span>'}</div></td></tr>`;
  }).join('')).join('');
  DOM.hud.innerHTML = splitBar('Army queued', teamSum('army'), v => v) + splitBar('Map held', M.teams.map((tm, i) => S.share ? S.share[i] : 0), v => Math.round(v * 100) + '%') +
    `<table class="mm-tbl${M.P.length > 4 ? ' many' : ''}"><thead><tr><th>Player</th><th>Age</th><th class="n" title="Villagers trained so far, deaths not subtracted. ~ is an estimate; a plain number comes from that player's own recording.">Villagers</th><th class="n" title="Military units queued so far; the small number is the last game minute">Army</th><th class="n" title="Barracks, ranges, stables and siege workshops">Army bldgs</th><th class="n">Bank</th><th class="n">eAPM</th><th>Army made</th></tr></thead><tbody>${rows}</tbody></table>`;
}
function setFull(on) {
  if (!DOM) return;
  if (on) wantCounts();
  S.full = on; DOM.card.classList.toggle('mm-full', on); document.documentElement.style.overflow = on ? 'hidden' : '';
  DOM.fullBtn.textContent = on ? '✕ Exit full screen' : '⛶ Full screen';
  if (on) { updateHud(true); const req = DOM.card.requestFullscreen && DOM.card.requestFullscreen(); if (req && req.catch) req.catch(() => {}); }
  else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  hideTip(); S.z = 0; layout();
}

// ---------- the time strip: who held more of the map at every moment ----------
function paintStrip() {
  const cv = DOM.strip, w = DOM.sw, h = 30, dpr = DOM.dpr; cv.width = w * dpr; cv.height = h * dpr; cv.style.height = h + 'px';
  const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = '#1b1612'; c.fillRect(0, 0, w, h);
  const K = shares.length;
  for (let x = 0; x < w; x++) {
    const k = Math.min(K - 1, Math.round(x / Math.max(1, w - 1) * (K - 1))), s = shares[k], tot = s.reduce((a, b) => a + b, 0); if (!tot) continue;
    let y = h; M.teams.forEach((t, i) => { const hh = s[i] / tot * (h - 8); c.fillStyle = rgbStr(t.col, .86); c.fillRect(x, y - hh, 1, hh); y -= hh; });
  }
  // ages: a tick per player and age, with the letter above
  c.font = '700 8.5px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'top';
  [['feudal_age', 'F'], ['castle_age', 'C'], ['imperial_age', 'I']].forEach(([k, l]) => {
    let any = null;
    M.P.forEach(p => { const t = p.up && p.up[k]; if (t == null) return; const x = Math.round(t / M.dur * (w - 1)); c.fillStyle = rgbStr(p.col); c.fillRect(x, 8, 2, h - 8); any = x; });
    if (any != null) { c.fillStyle = '#EDE8DD'; c.fillText(l, any + 1, 0); }
  });
}
function setCursor() {
  const f = M.dur ? S.t / M.dur : 0; DOM.cursor.style.left = (7 + f * (DOM.sw - 0)) + 'px';
}

// ---------- share: a picture or a short video of the replay ----------
const SHARE_LINK = 'https://match.aoe2autoscout.com/m/';
const FRAME = 1080, MAPW = 840, INTRO = 1.2, PLAYS = 18, ENDS = 3.3, TOTAL = INTRO + PLAYS + ENDS;
const canVideo = () => !!(window.MediaRecorder && HTMLCanvasElement.prototype.captureStream);
const videoType = () => ['video/mp4;codecs=avc1.42E01E', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => MediaRecorder.isTypeSupported(t)) || '';
function loadIcons(info) {
  const out = {};
  return Promise.all(info.teams.flatMap(t => t.players).map(p => new Promise(res => { const im = new Image(); im.onload = () => { out[p.icon] = im; res(); }; im.onerror = () => res(); im.src = p.icon; }))).then(() => out);
}
function fitText(c, text, max) { if (c.measureText(text).width <= max) return text; while (text.length > 1 && c.measureText(text + '…').width > max) text = text.slice(0, -1); return text + '…'; }
function shareBar(c, y, label, values, show) {
  const x = 230, w = FRAME - x - 40, h = 26, tot = values.reduce((a, b) => a + b, 0);
  c.fillStyle = '#8F8578'; c.font = '600 22px system-ui,sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(label, 40, y + h / 2 + 1);
  c.save(); rr(c, x, y, w, h, 8); c.clip(); c.fillStyle = '#241F1A'; c.fillRect(x, y, w, h);
  let at = x; values.forEach((v, i) => { const ww = tot ? v / tot * w : 0; c.fillStyle = rgbStr(M.teams[i].col); c.fillRect(at, y, ww, h); if (ww > 46) { c.font = '800 19px system-ui,sans-serif'; c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = 'rgba(0,0,0,.6)'; c.strokeText(show(v), at + ww / 2, y + h / 2 + 1); c.fillStyle = '#fff'; c.fillText(show(v), at + ww / 2, y + h / 2 + 1); } at += ww; });
  c.restore();
}
// one side of the header: the players of a team, from the left or from the right
function shareSide(c, info, icons, ti, right, t, ended) {
  const tm = info.teams[ti], n = tm.players.length, edge = right ? FRAME - 30 : 30, dir = right ? -1 : 1;
  const big = n === 1, rowH = big ? 120 : Math.min(40, 124 / n), icon = big ? 78 : rowH - 6, top = big ? 12 : (140 - rowH * n) / 2;
  tm.players.forEach((pl, i) => {
    const y = top + i * rowH, ix = right ? edge - icon : edge, p = M.teams[ti].ps.find(q => q.name === pl.name) || M.teams[ti].ps[i];
    if (icons[pl.icon]) c.drawImage(icons[pl.icon], ix, y + (big ? 10 : 0), icon, icon);
    const tx = edge + dir * (icon + 12); c.textAlign = right ? 'right' : 'left'; c.textBaseline = 'alphabetic';
    const col = p ? rgbStr(p.col) : '#EDE8DD';
    if (big) {
      c.fillStyle = col; c.font = '800 36px system-ui,sans-serif'; c.fillText(fitText(c, (ended && tm.won ? '🏆 ' : '') + pl.name, 300), tx, y + 40);
      c.fillStyle = '#CFC8BA'; c.font = '500 22px system-ui,sans-serif'; c.fillText((pl.civ || '') + (pl.rating ? ' · ' + pl.rating : ''), tx, y + 70);
      if (p) { c.fillStyle = '#EDE8DD'; c.font = '600 22px system-ui,sans-serif'; c.fillText(fitText(c, countsLine(p, t), 290), tx, y + 100); }
    } else {
      c.fillStyle = col; c.font = '700 ' + Math.round(Math.min(24, rowH * .62)) + 'px system-ui,sans-serif'; c.fillText(fitText(c, (ended && tm.won ? '🏆 ' : '') + pl.name, 290), tx, y + icon * .72);
    }
  });
}
function shareTeams(c, info, icons, t, ended) {
  c.textBaseline = 'alphabetic'; c.textAlign = 'left';
  const title = String(info.map || '').toUpperCase(), time = ENV.clk(t);
  c.font = '800 32px system-ui,sans-serif'; const w1 = c.measureText(title).width; c.font = '800 36px system-ui,sans-serif'; const w2 = c.measureText(time).width, x0 = (FRAME - w1 - w2 - 26) / 2;
  c.fillStyle = '#EDE8DD'; c.fillText(time, x0 + w1 + 26, 40); c.font = '800 32px system-ui,sans-serif'; c.fillStyle = '#5FB88C'; c.fillText(title, x0, 39);
  info.teams.forEach((tm, ti) => {
    const right = ti === 1, dir = right ? -1 : 1, edge = right ? FRAME - 24 : 24, n = tm.players.length, rowH = Math.min(36, 120 / n);
    tm.players.forEach((pl, i) => {
      const mid = 56 + rowH * i + rowH / 2, s = rowH - 4, p = M.teams[ti].ps.find(q => q.name === pl.name) || M.teams[ti].ps[i];
      if (icons[pl.icon]) c.drawImage(icons[pl.icon], right ? edge - s : edge, mid - s / 2, s, s);
      const tx = edge + dir * (s + 9); c.textAlign = right ? 'right' : 'left';
      const counts = p ? countsLine(p, t) : ''; c.font = '600 19px system-ui,sans-serif'; const cw = c.measureText(counts).width;
      c.fillStyle = p ? rgbStr(p.col) : '#EDE8DD'; c.font = '700 22px system-ui,sans-serif';
      const name = fitText(c, (ended && tm.won ? '🏆 ' : '') + pl.name, 510 - s - 9 - 12 - cw); c.fillText(name, tx, mid + 8);
      const nw = c.measureText(name).width;
      c.fillStyle = '#CFC8BA'; c.font = '600 19px system-ui,sans-serif'; c.fillText(counts, tx + dir * (nw + 12), mid + 7);
    });
  });
}
function shareFrame(c, info, icons, t, ended) {
  seek(t); if (S.dirty) paintTerritory();
  c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#100E0C'; c.fillRect(0, 0, FRAME, FRAME);
  // header: who is playing, the map and the clock
  const teamGame = info.teams.length === 2 && info.teams.some(tm => tm.players.length > 1);
  const mw = teamGame ? 800 : MAPW, my = teamGame ? 180 : 140, mx = (FRAME - mw) / 2;
  if (teamGame) shareTeams(c, info, icons, t, ended); else {
  if (info.teams.length === 2) { shareSide(c, info, icons, 0, false, t, ended); shareSide(c, info, icons, 1, true, t, ended); }
  else { c.textAlign = 'left'; c.textBaseline = 'alphabetic'; info.teams.flatMap((tm, ti) => tm.players.map(pl => ({ pl, ti }))).slice(0, 8).forEach((q, i) => { c.fillStyle = rgbStr(M.teams[q.ti].col); c.font = '700 22px system-ui,sans-serif'; const x = 30 + (i % 4) * (i % 4 > 1 ? 200 : 180) + (i % 4 > 1 ? 280 : 0), y = 36 + Math.floor(i / 4) * 52, p = M.teams[q.ti].ps.find(r => r.name === q.pl.name); c.fillText(fitText(c, q.pl.name, 170), x, y); if (p) { c.fillStyle = '#CFC8BA'; c.font = '600 15px system-ui,sans-serif'; c.fillText(fitText(c, countsLine(p, t), 170), x, y + 20); } }); }
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  c.fillStyle = '#5FB88C'; c.font = '800 32px system-ui,sans-serif'; c.fillText(fitText(c, String(info.map || '').toUpperCase(), 270), FRAME / 2, 42);
  c.fillStyle = '#8F8578'; c.font = '600 18px system-ui,sans-serif'; c.fillText(info.ladder || '', FRAME / 2, 68);
  c.fillStyle = '#EDE8DD'; c.font = '800 46px system-ui,sans-serif'; c.fillText(ENV.clk(t), FRAME / 2, 122);
  }
  // the map
  c.save(); c.translate(mx, my); c.beginPath(); c.rect(0, 0, mw, mw); c.clip();
  renderScene(c, { label: 1.35, W: mw, H: mw, ox: 0, oy: 0, tp: mw / M.N, layers: { terr: true, res: true, bld: true }, filt: 'all', hits: [] });
  c.restore();
  c.strokeStyle = '#362E24'; c.lineWidth = 2; c.strokeRect(mx - 1, my - 1, mw + 2, mw + 2);
  // footer
  const now = M.P.map(p => playerNow(p, t));
  shareBar(c, 988, 'Army queued', M.teams.map(tm => tm.ps.reduce((a, p) => a + now[p.i].army, 0)), v => v);
  shareBar(c, 1018, 'Map held', M.teams.map((tm, i) => S.share ? S.share[i] : 0), v => Math.round(v * 100) + '%');
  c.fillStyle = '#8F8578'; c.font = '600 20px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillText('aoe2autoscout.com · match ' + info.id, FRAME / 2, 1069);
}
function shareCanvas() { const cv = document.createElement('canvas'); cv.width = cv.height = FRAME; cv.style.cssText = 'position:fixed;left:-12000px;top:0;'; document.body.appendChild(cv); return cv; }
function withBusy(job) {
  stop(); hideTip(); S.busy = true;
  const done = () => { S.busy = false; S.dirty = true; draw(); };
  return job().then(r => { done(); return r; }, e => { done(); throw e; });
}
function makePicture(info) {
  return loadIcons(info).then(icons => withBusy(() => new Promise((res, rej) => {
    const cv = shareCanvas(); shareFrame(cv.getContext('2d'), info, icons, M.dur, true);
    cv.toBlob(b => { cv.remove(); b ? res(b) : rej(new Error('no picture')); }, 'image/png');
  })));
}
function makeVideo(info, onProgress, cancelled) {
  return loadIcons(info).then(icons => withBusy(() => new Promise((res, rej) => {
    const cv = shareCanvas(), c = cv.getContext('2d'), type = videoType(); let rec, timer;
    const end = () => { clearTimeout(timer); cv.remove(); };
    try {
      shareFrame(c, info, icons, 0, false);
      rec = new MediaRecorder(cv.captureStream(30), Object.assign({ videoBitsPerSecond: 2600000 }, type ? { mimeType: type } : {}));
      const parts = []; rec.ondataavailable = e => { if (e.data && e.data.size) parts.push(e.data); };
      rec.onerror = e => { end(); rej(e.error || new Error('recording failed')); };
      rec.onstop = () => { end(); res(new Blob(parts, { type: (rec.mimeType || type || 'video/webm').split(';')[0] })); };
      rec.start();
      const t0 = performance.now();
      const step = () => {
        const el = (performance.now() - t0) / 1000;
        if (cancelled()) { rec.onstop = () => { end(); res(null); }; rec.stop(); return; }
        shareFrame(c, info, icons, M.dur * clamp((el - INTRO) / PLAYS, 0, 1), el > INTRO + PLAYS);
        onProgress(Math.min(1, el / TOTAL));
        if (el < TOTAL) timer = setTimeout(step, 33); else rec.stop();
      };
      step();
    } catch (e) { end(); rej(e); }
  })));
}
function copyText(text, btn) {
  const ok = () => { const was = btn.textContent; btn.textContent = 'Link copied'; setTimeout(() => { btn.textContent = was; }, 1600); };
  const manual = () => window.prompt('Copy this link:', text);
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, manual); else manual();
}
function openShare() {
  if (!M || !ENV.share || document.getElementById('mm-share')) return;
  const info = ENV.share(), link = SHARE_LINK + info.id;
  const base = (info.teams.map(t => t.players.map(p => p.name).join(' & ')).join(' vs ') + ' - ' + (info.map || 'match') + ' - AoE2 replay').replace(/[\\/:*?"<>|]+/g, '').slice(0, 120);
  const box = document.createElement('div'); box.id = 'mm-share'; box.className = 'mm-modal';
  box.innerHTML = `<div class="mm-dlg" role="dialog" aria-label="Share this replay"><button class="mm-x" aria-label="Close">✕</button><h3>Share this replay</h3>
    <p>A square clip or picture made for Discord. It is made here on your device; nothing is uploaded. The copied link shows this match’s own preview when pasted.</p>
    <div class="mm-acts">${canVideo() ? '<button class="mm-tog on" data-s="video">🎬 Download video (takes 23 s)</button>' : ''}<button class="mm-tog on" data-s="picture">🖼 Download picture</button><button class="mm-tog" data-s="link">🔗 Copy link</button></div>
    <div class="mm-prog" hidden><i></i></div><div class="mm-status"></div><div class="mm-out"></div></div>`;
  DOM.card.appendChild(box);
  const q = x => box.querySelector(x); let gone = false, url = null;
  const close = () => { gone = true; if (url) URL.revokeObjectURL(url); box.remove(); };
  q('.mm-x').onclick = close; box.addEventListener('click', e => { if (e.target === box) close(); });
  const busy = on => box.querySelectorAll('.mm-acts button[data-s]:not([data-s="link"])').forEach(b => { b.disabled = on; });
  const show = (blob, video) => {
    if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(blob);
    const ext = video ? (blob.type.includes('mp4') ? 'mp4' : 'webm') : 'png', file = new File([blob], base + '.' + ext, { type: blob.type });
    const mb = blob.size / 1048576, canSend = !!(navigator.canShare && navigator.canShare({ files: [file] }));
    q('.mm-status').textContent = 'Downloading · ' + mb.toFixed(1) + ' MB, within Discord\'s 20 MB upload limit' + (ext === 'webm' ? ' · this browser makes WebM, which some phones will not play' : '');
    q('.mm-out').innerHTML = (video ? `<video src="${url}" controls autoplay muted loop playsinline></video>` : `<img src="${url}" alt="Replay summary picture">`) +
      `<div class="mm-acts"><a class="mm-tog on" href="${url}" download="${ENV.esc(file.name)}">⬇ Download again</a>${canSend ? '<button class="mm-tog on" data-s="send">📤 Share…</button>' : ''}</div>`;
    q('.mm-out a[download]').click();   // the button asked for a download, so start it
    const send = q('[data-s="send"]'); if (send) send.onclick = () => navigator.share({ files: [file], title: base, text: link }).catch(() => {});
  };
  q('.mm-acts').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.s === 'link') { copyText(link, b); return; }
    const video = b.dataset.s === 'video'; busy(true); q('.mm-out').innerHTML = '';
    q('.mm-status').textContent = video ? 'Recording… keep this tab open and in front.' : 'Drawing…';
    q('.mm-prog').hidden = !video;
    const job = video ? makeVideo(info, f => { q('.mm-prog i').style.width = (f * 100) + '%'; }, () => gone) : makePicture(info);
    job.then(blob => { if (gone || !blob) return; busy(false); q('.mm-prog').hidden = true; show(blob, video); })
      .catch(err => { console.warn('share failed', err); if (gone) return; busy(false); q('.mm-prog').hidden = true; q('.mm-status').textContent = 'That did not work in this browser.' + (video ? ' Try the picture instead.' : ''); });
  };
}

// ---------- hooking it up ----------
const CSS = `
.mm-bar{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;margin:0 0 10px;}
.mm-bar .seg{margin:0;}
.mm-togs{display:flex;gap:6px;flex-wrap:wrap;}
.mm-tog{background:none;border:1px solid var(--border2);color:var(--text2);border-radius:8px;font:inherit;font-size:12px;font-weight:700;padding:5px 11px;cursor:pointer;}
.mm-tog.on{background:var(--amberBg);border-color:rgba(63,155,114,.5);color:var(--amberL);}
.mm-stage{position:relative;border:1px solid var(--border2);border-radius:10px;overflow:hidden;background:#0c0a08;}
.mm-stage canvas{display:block;width:100%;}
.mm-mapname{position:absolute;left:8px;top:8px;z-index:2;pointer-events:none;background:rgba(16,14,12,.86);border:1px solid var(--border2);border-radius:7px;padding:4px 10px;font-size:13px;font-weight:700;color:var(--amberL);letter-spacing:.02em;}
.mm-zoom{position:absolute;right:8px;top:8px;display:flex;flex-direction:column;gap:4px;}
.mm-zoom button{width:30px;height:30px;border-radius:7px;border:1px solid var(--border2);background:rgba(23,19,15,.9);color:var(--text);font-size:16px;line-height:1;cursor:pointer;}
.mm-tip{position:absolute;pointer-events:none;background:rgba(16,14,12,.96);border:1px solid var(--border2);border-radius:7px;padding:5px 9px;font-size:12px;white-space:nowrap;z-index:3;}
.mm-ctl{display:flex;align-items:center;gap:10px;margin-top:12px;}
.mm-play{flex:none;width:38px;height:38px;border-radius:50%;border:1px solid rgba(63,155,114,.55);background:var(--amberBg);color:var(--amberL);font-size:15px;cursor:pointer;}
.mm-time{flex:none;font-variant-numeric:tabular-nums;font-size:13px;font-weight:700;min-width:96px;}
.mm-time span{color:var(--text3);font-weight:400;}
.mm-track{position:relative;flex:1;min-width:0;}
.mm-track .mm-wrapstrip{margin:0 7px;position:relative;}
.mm-strip{display:block;width:100%;border-radius:6px;}
.mm-cursor{position:absolute;top:0;bottom:0;width:2px;margin-left:-8px;background:#fff;box-shadow:0 0 0 1px rgba(0,0,0,.5);pointer-events:none;}
input.mm-range{-webkit-appearance:none;appearance:none;width:100%;height:20px;background:transparent;margin:2px 0 0;padding:0;}
input.mm-range::-webkit-slider-runnable-track{height:4px;background:var(--border2);border-radius:2px;}
input.mm-range::-moz-range-track{height:4px;background:var(--border2);border-radius:2px;}
input.mm-range::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;border-radius:50%;background:var(--amberL);border:2px solid #100E0C;margin-top:-5px;}
input.mm-range::-moz-range-thumb{width:10px;height:10px;border-radius:50%;background:var(--amberL);border:2px solid #100E0C;}
.mm-sel{flex:none;background:var(--surf2);color:var(--text);border:1px solid var(--border2);border-radius:7px;font:inherit;font-size:12px;padding:5px 6px;}
.mm-stats{display:flex;flex-wrap:wrap;gap:6px 20px;margin-top:12px;font-size:12.5px;color:var(--text2);}
.mm-st i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px;}
.mm-st b{color:var(--text);}
.mm-legend{display:flex;flex-wrap:wrap;gap:8px 14px;margin-top:12px;font-size:11.5px;color:var(--text2);}
.mm-legend span{display:inline-flex;align-items:center;gap:5px;}
.mm-legend canvas{width:22px;height:22px;}

.mm-right{margin-left:auto;display:flex;gap:6px;flex-wrap:wrap;}
.mm-right .mm-tog{color:var(--text);}
.mm-modal{position:fixed;inset:0;z-index:1100;background:rgba(6,5,4,.82);display:flex;align-items:center;justify-content:center;padding:14px;}
.mm-dlg{position:relative;width:min(520px,100%);max-height:100%;overflow:auto;background:var(--surf);border:1px solid var(--border2);border-radius:12px;padding:18px 20px;}
.mm-dlg h3{margin:0 0 4px;font-size:16px;color:var(--amberL);}
.mm-dlg p{margin:0 0 12px;font-size:12px;color:var(--text2);line-height:1.5;}
.mm-x{position:absolute;right:10px;top:10px;background:none;border:0;color:var(--text2);font-size:16px;cursor:pointer;}
.mm-acts{display:flex;gap:8px;flex-wrap:wrap;}
.mm-acts a{text-decoration:none;}
.mm-acts button:disabled{opacity:.45;cursor:default;}
.mm-prog{height:6px;background:var(--border2);border-radius:3px;margin:12px 0 0;overflow:hidden;}
.mm-prog i{display:block;height:100%;width:0;background:var(--amberL);}
.mm-status{font-size:12px;color:var(--text2);margin:10px 0 0;}
.mm-out video,.mm-out img{display:block;width:100%;border-radius:8px;border:1px solid var(--border2);margin:10px 0;}
.mm-roster{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:2px 18px;margin:0 0 8px;}
.mm-roster p{display:flex;align-items:center;gap:7px;margin:0;padding:2px 0;font-size:13px;min-width:0;}
.mm-roster i{width:9px;height:9px;border-radius:50%;flex:none;}
.mm-roster b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;color:var(--text);}
.mm-roster span{margin-left:auto;white-space:nowrap;color:var(--text2);font-variant-numeric:tabular-nums;}
@media (max-width:560px){.mm-roster{grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 10px;}.mm-roster p{flex-wrap:wrap;row-gap:0;font-size:12px;}.mm-roster b{max-width:calc(100% - 18px);}.mm-roster span{margin-left:16px;width:100%;font-size:11.5px;}}
.mm-full>.mm-roster{display:none;}
.mm-togs .mm-tog[hidden],.mm-cam[hidden]{display:none;}
.mm-togs [data-l="cam"] i{display:inline-block;width:9px;height:9px;border-radius:50%;margin:0 5px 0 2px;}
.mm-eye{background:var(--surf2);color:var(--text);border:1px solid var(--border2);border-radius:7px;font:inherit;font-size:12px;padding:5px 6px;max-width:200px;}
.mm-eye[hidden]{display:none;}
.mm-eyemsg{align-self:center;font-size:12px;color:var(--text2);}
.mm-eyemsg:empty{display:none;}
.mm-cam{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 16px;margin-top:8px;font-size:12.5px;color:var(--text2);}
.mm-cam b{display:inline-flex;align-items:center;gap:7px;color:var(--text);}
.mm-cam i{width:9px;height:9px;border-radius:50%;}
.mm-cam strong{color:var(--text);font-variant-numeric:tabular-nums;}
.mm-cam small{width:100%;font-size:11px;opacity:.75;}
.mm-full>.mm-cam{flex:none;margin:0;}
.mm-link{color:inherit;text-decoration:none;}
.mm-link:hover{text-decoration:underline;}
.mm-hud{display:none;}
.card.mm-full{position:fixed;inset:0;z-index:1000;margin:0;border:0;border-radius:0;background:var(--bg);display:flex;flex-direction:column;gap:8px;overflow:hidden;padding:10px max(14px,env(safe-area-inset-right,0px)) 10px max(14px,env(safe-area-inset-left,0px));}
.mm-full>h2,.mm-full>.desc,.mm-full>.mm-legend,.mm-full>.note,.mm-full>.mm-stats{display:none;}
.mm-full>.mm-bar{margin:0;flex:none;}
.mm-full>.mm-hud{display:block;flex:none;max-height:44vh;overflow:auto;}
.mm-full>.mm-stage{flex:1;min-height:0;}
.mm-full>.mm-stage>canvas{position:absolute;left:0;top:0;}
.mm-full>.mm-ctl{flex:none;margin:0;}
.mm-split{display:flex;align-items:center;gap:10px;margin:0 0 4px;font-size:11.5px;color:var(--text2);}
.mm-sl{flex:none;width:86px;}
.mm-sbar{flex:1;display:flex;height:16px;border-radius:5px;overflow:hidden;gap:2px;}
.mm-sbar i{display:flex;align-items:center;justify-content:center;min-width:34px;font-style:normal;}
.mm-sbar b{color:#fff;font-size:11px;text-shadow:0 0 3px #000,0 0 3px #000;}
.mm-tbl{width:100%;border-collapse:collapse;font-size:12.5px;margin-top:4px;}
.mm-tbl th{font-size:10px;text-transform:uppercase;letter-spacing:.06em;color:var(--text3);text-align:left;font-weight:700;padding:2px 8px;border:0;background:none;}
.mm-tbl td{padding:3px 8px;border:0;border-top:1px solid var(--border);white-space:nowrap;height:27px;}
.mm-tbl .n{text-align:right;font-variant-numeric:tabular-nums;}
.mm-tbl th{white-space:nowrap;}
@media (min-width:761px){.mm-tbl.many td{height:21px;padding:1px 8px;font-size:11.5px;}.mm-tbl.many td[data-l="Army"] strong{font-size:12.5px;}.mm-tbl.many .mm-mk span{font-size:10.5px;padding:0 6px;}.mm-tbl.many .mm-age{font-size:9.5px;padding:0 5px;}}
.mm-tbl tr.out{opacity:.5;}
.mm-who i{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px;}
.mm-who span{color:var(--text2);font-size:11px;}
.mm-age{font-style:normal;font-size:10.5px;font-weight:700;border-radius:4px;padding:1px 6px;border:1px solid var(--border2);color:var(--text2);}
.mm-age.a1{border-color:#8a6a2f;color:#e0b766;}.mm-age.a2{border-color:#4f7fb0;color:#9cc7f0;}.mm-age.a3{border-color:#b08a2f;color:#ffe08a;background:rgba(251,191,36,.14);}
.mm-tbl td[data-l="Army"] strong{font-size:14px;}
.mm-tbl small{display:inline-block;width:30px;text-align:left;margin-left:4px;color:var(--green);font-size:10.5px;}
.mm-mk{width:100%;max-width:0;}
.mm-mk div{display:flex;gap:4px;overflow:hidden;}
.mm-mk span{flex:none;font-size:11.5px;border:1px solid rgba(76,141,255,.3);background:rgba(76,141,255,.12);color:#a8c8ff;border-radius:5px;padding:1px 7px;}
.mm-mk span.none{border-color:transparent;background:none;color:var(--text3);}
@media (max-width:760px){
.mm-tbl thead{display:none;}
.mm-tbl,.mm-tbl tbody{display:block;}
.mm-tbl tr{display:flex;flex-wrap:wrap;align-items:center;gap:0 10px;border-top:1px solid var(--border);padding:3px 0;}
.mm-tbl td{border:0;padding:0;height:19px;font-size:11.5px;}
.mm-tbl td[data-l]::before{content:attr(data-l) " ";color:var(--text3);font-size:10px;}
.mm-tbl td[data-l="Age"]::before,.mm-tbl td[data-l="eAPM"]::before{content:"";}
.mm-tbl td[data-l="eAPM"],.mm-tbl td[data-l="Army buildings"]{display:none;}
.mm-tbl small{width:24px;}
.mm-tbl td.mm-who{flex:1 0 60%;}
.mm-tbl td.mm-mk{flex:1 0 100%;max-width:100%;}
.mm-sl{width:64px;}
}
@media (max-width:560px){.mm-time{min-width:78px;font-size:12px}.mm-ctl{gap:7px}.mm-sel{display:none}}
`;
const LEGEND = [['tc', 'Town Center'], ['castle', 'Castle'], ['tower', 'Tower'], ['outpost', 'Outpost'], ['barracks', 'Barracks'], ['archery', 'Archery Range'], ['stable', 'Stable'], ['siege', 'Siege Workshop'], ['monastery', 'Monastery'], ['university', 'University'], ['smith', 'Blacksmith'], ['market', 'Market'], ['mill', 'Mill'], ['lumber', 'Lumber Camp'], ['mining', 'Mining Camp'], ['house', 'House'], ['farm', 'Farm'], ['pasture', 'Pasture'], ['settlement', 'Settlement']];
const SPEEDS = [[30, '0.5 min/s'], [60, '1 min/s'], [120, '2 min/s'], [300, '5 min/s'], [600, '10 min/s']];

function html(env) {
  const A = env.A; if (!A || !A.map || !A.map.tiles || !A.map.tiles.length) return '';
  const mapName = env.share ? env.share().map : '';
  return `<div class="card" id="mm-card"><h2>Map${mapName ? ': ' + env.esc(mapName) : ''}</h2>
  <p class="desc">Press play to watch the game unfold, or drag the slider. The coloured wash is the ground each side had claimed with the buildings it had ordered by that moment; the bright line is where the two meet.</p>
  <div class="mm-bar"><div class="seg" id="mm-filt"><button data-f="all" class="on">All</button><button data-f="mil">Military</button><button data-f="def">Defence</button><button data-f="eco">Economy</button><button data-f="tech">Tech</button></div>
  <div class="mm-togs"><button class="mm-tog on" data-l="terr">Territory</button><button class="mm-tog on" data-l="res">Resources</button><button class="mm-tog on" data-l="bld">Buildings</button><button class="mm-tog" data-l="iso" title="Tilt the map the way it looks in game">◆ Isometric</button><button class="mm-tog" data-l="cam" hidden title="Where one player was looking">👁 Camera</button><select class="mm-eye" id="mm-eye" hidden aria-label="Whose camera to follow"></select><span class="mm-eyemsg" id="mm-eyemsg" role="status"></span></div><div class="mm-right"><button class="mm-tog" id="mm-sharebtn">📤 Share this replay</button><button class="mm-tog" id="mm-full">⛶ Full screen</button></div></div>
  <div class="mm-hud" id="mm-hud"></div>
  <div class="mm-roster" id="mm-roster"></div>
  <div class="mm-stage" id="mm-stage"><canvas id="mm-cv"></canvas>${mapName ? `<div class="mm-mapname">${env.esc(mapName)}</div>` : ''}<div class="mm-zoom"><button data-z="in" aria-label="Zoom in">+</button><button data-z="out" aria-label="Zoom out">−</button><button data-z="fit" aria-label="Reset view" style="font-size:12px">⤢</button></div><div class="mm-tip" id="mm-tip" hidden></div></div>
  <div class="mm-cam" id="mm-cam" hidden></div>
  <div class="mm-ctl"><button class="mm-play" id="mm-play" aria-label="Play">▶</button><div class="mm-time" id="mm-time">0:00 <span>/ 0:00</span></div>
    <div class="mm-track"><div class="mm-wrapstrip"><canvas class="mm-strip" id="mm-strip"></canvas><div class="mm-cursor" id="mm-cursor"></div></div><input type="range" class="mm-range" id="mm-range" min="0" max="1" step="1" value="0" aria-label="Game time"></div>
    <select class="mm-sel" id="mm-speed" aria-label="Playback speed">${SPEEDS.map(s => `<option value="${s[0]}">${s[1]}</option>`).join('')}</select></div>
  <div class="mm-stats" id="mm-stats"></div>
  <div class="mm-legend" id="mm-legend"></div>
  <p class="note" style="margin:12px 0 0">The strip above the slider shows who held more of the map at each moment, with the letters marking Feudal, Castle and Imperial. Buildings appear when they were ordered, not when they finished, and a recording never says what was destroyed, so a building that was later lost stays on the map. Units and fights are not in the recording at all. Zoom with the mouse wheel or the buttons and drag to move around. Hover or tap a building to see what it is.</p></div>`;
}

function injectCss() { if (document.getElementById('mm-css')) return; const s = document.createElement('style'); s.id = 'mm-css'; s.textContent = CSS; document.head.appendChild(s); }

function layout() {
  if (!DOM) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1), W = S.full ? DOM.stage.clientWidth : Math.max(280, DOM.stage.clientWidth), H = S.full ? Math.max(120, DOM.stage.clientHeight) : S.layers.iso ? Math.round(clamp(Math.min(W * .56, window.innerHeight * .78), 240, 720)) : Math.round(clamp(Math.min(W, window.innerHeight * .78), 300, 720));
  DOM.dpr = dpr; DOM.w = W; DOM.h = H; DOM.cv.width = W * dpr; DOM.cv.height = H * dpr; DOM.cv.style.height = H + 'px';
  const [mw, mh] = span(PX, S.layers.iso), fit = Math.min(W / mw, H / mh) * (S.layers.iso ? .97 : 1); const atFit = S.z <= S.fit * 1.001;
  S.fit = fit; if (atFit || S.z < fit) S.z = fit;
  clampView(); DOM.sw = Math.max(100, DOM.track.clientWidth - 14); paintStrip(); setCursor(); draw();
}
function clampView() {
  const [mw, mh] = span(PX * S.z, S.layers.iso), W = DOM.w, H = DOM.h;
  S.ox = mw <= W ? (W - mw) / 2 : clamp(S.ox, W - mw, 0); S.oy = mh <= H ? (H - mh) / 2 : clamp(S.oy, H - mh, 0);
}
function zoomAt(sx, sy, f) {
  hideTip();
  const nz = clamp(S.z * f, S.fit, Math.max(S.fit * 1.01, 44 / PX)), r = nz / S.z; S.ox = sx - (sx - S.ox) * r; S.oy = sy - (sy - S.oy) * r; S.z = nz; clampView(); draw();
}
const fmt = t => { const e = ENV; return e ? e.clk(t) : String(t); };
function setTime(t, fromSlider) {
  S.t = clamp(t, 0, M.dur); if (!fromSlider) DOM.range.value = Math.round(S.t);
  DOM.time.innerHTML = `${fmt(S.t)} <span>/ ${fmt(M.dur)}</span>`; setCursor(); draw();
}
function tick(now) {
  if (!S.playing) return;
  const dt = Math.min(.1, (now - S.last) / 1000); S.last = now; S.t += dt * S.speed;
  if (S.t >= M.dur) { S.t = M.dur; stop(); }
  setTime(S.t); if (S.playing) S.raf = requestAnimationFrame(tick);
}
function play() { wantCounts(); hideTip(); if (S.t >= M.dur) S.t = 0; S.playing = true; S.last = performance.now(); DOM.play.textContent = '❚❚'; DOM.play.setAttribute('aria-label', 'Pause'); S.raf = requestAnimationFrame(tick); }
function stop() { S.playing = false; cancelAnimationFrame(S.raf); if (DOM) { DOM.play.textContent = '▶'; DOM.play.setAttribute('aria-label', 'Play'); } }

function wire() {
  const cv = DOM.cv, ptrs = new Map(); let pinch = 0, press = null;
  DOM.fullBtn.onclick = () => setFull(!S.full);
  DOM.eyes.onchange = () => pickEye(+DOM.eyes.value);
  const release = () => setTimeout(() => { if (S.held) { S.held = false; draw(); } }, 0);
  DOM.card.addEventListener('pointerdown', e => { if (e.target.closest('.mm-link')) { S.held = true; window.addEventListener('pointerup', release, { once: true }); window.addEventListener('pointercancel', release, { once: true }); } });
  DOM.shareBtn.onclick = openShare;
  DOM.play.onclick = () => S.playing ? stop() : play();
  DOM.range.oninput = () => { wantCounts(); setTime(+DOM.range.value, true); };
  DOM.speed.onchange = () => { S.speed = +DOM.speed.value; };
  DOM.filt.onclick = e => { const b = e.target.closest('button'); if (!b) return; S.filt = b.dataset.f; DOM.filt.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); draw(); };
  DOM.togs.onclick = e => { const b = e.target.closest('button'); if (!b) return; const l = b.dataset.l; S.layers[l] = !S.layers[l]; b.classList.toggle('on', S.layers[l]);
    if (l !== 'iso') { draw(); return; }
    try { localStorage.setItem('mm-view', S.layers.iso ? 'iso' : 'top'); } catch (err) {}
    hideTip(); S.z = 0; S.fit = 1; layout(); };   // the other shape needs its own fit
  DOM.zoom.onclick = e => { const b = e.target.closest('button'); if (!b) return; const f = b.dataset.z; if (f === 'fit') { S.z = S.fit; clampView(); draw(); } else zoomAt(DOM.w / 2, DOM.h / 2, f === 'in' ? 1.6 : 1 / 1.6); };
  cv.addEventListener('wheel', e => {
    if (!S.full && !(e.ctrlKey || e.metaKey)) {
      if (performance.now() - (window.__mmScrolled || 0) < 350) return;      // the page is scrolling: let it carry on
      if (e.deltaY > 0 && S.z <= S.fit * 1.001) return;                        // already zoomed all the way out
    }
    e.preventDefault(); const r = cv.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * .0022)); }, { passive: false });
  cv.addEventListener('dblclick', e => { const r = cv.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, 1.8); });
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); const r = cv.getBoundingClientRect(), at = { x: e.clientX - r.left, y: e.clientY - r.top }; ptrs.set(e.pointerId, at); press = ptrs.size === 1 ? { x: at.x, y: at.y, t: performance.now() } : null; if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); } });
  cv.addEventListener('pointermove', e => {
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (ptrs.has(e.pointerId)) {
      const p = ptrs.get(e.pointerId), dx = x - p.x, dy = y - p.y;
      if (ptrs.size === 1) { S.ox += dx; S.oy += dy; clampView(); draw(); hideTip(); }
      else if (ptrs.size === 2) { p.x = x; p.y = y; const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch); pinch = d; }
      p.x = x; p.y = y;
      if (press && Math.hypot(x - press.x, y - press.y) > 8) press = null;
    } else if (e.pointerType === 'mouse') { const tag = nameAt(x, y); cv.style.cursor = tag ? 'pointer' : ''; if (tag) hideTip(); else tip(x, y); }
  });
  const up = e => {
    if (e.type === 'pointerup' && press && ptrs.size === 1 && performance.now() - press.t < 600) {
      const touch = e.pointerType !== 'mouse', tag = nameAt(press.x, press.y, touch);
      if (tag) window.open(pageOf(tag.p), '_blank', 'noopener'); else tip(press.x, press.y, touch);
    }
    press = null; ptrs.delete(e.pointerId); pinch = 0;
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  // a finger "leaves" as soon as it lifts, so only the mouse closes the tooltip this way
  cv.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hideTip(); });
}
const nameAt = (x, y, touch) => { const m = touch ? 8 : 0; return (S.names || []).find(n => x >= n.x - m && x <= n.x + n.w + m && y >= n.y - m && y <= n.y + n.h + m); };
function hideTip() { DOM.tip.hidden = true; }
function tip(x, y, touch) {
  let best = null, bd = 1e9;
  for (const h of S.hits) { const d = Math.hypot(h.x - x, h.y - y); if (d <= Math.max(h.r + 3, touch ? 20 : 0) && d < bd) { bd = d; best = h; } }
  if (!best) { hideTip(); return; }
  const e = best.e, p = M.P[e.p], sp = SPEC[e.kind] || SPEC.other;
  DOM.tip.innerHTML = `<b style="color:${rgbStr(p.col)}">${DOM.esc(p.name)}</b> · ${DOM.esc(e.name || sp.lab)} · ${e.t ? 'ordered at ' + fmt(e.t) : 'at the start'}`;
  DOM.tip.hidden = false; const tw = DOM.tip.offsetWidth; DOM.tip.style.left = Math.min(DOM.w - tw - 6, x + 12) + 'px'; DOM.tip.style.left = Math.max(6, Math.min(DOM.w - tw - 6, x + 12)) + 'px'; DOM.tip.style.top = Math.max(4, y - (touch ? 46 : 34)) + 'px';
}

function mount(env) {
  ENV = env; const card = document.getElementById('mm-card'); if (!card) return;
  injectCss();
  const A = env.A;
  const go = () => {
    if (CACHE.A !== A) {
      let model = null; try { model = buildModel(env); } catch (err) { console.warn('map model failed', err); }
      if (!model) { card.remove(); return; }
      M = model; PX = Math.max(6, Math.min(12, Math.round(1900 / M.N)));
      const t = paintTerrain(M); ground = t; ISO = null; base = document.createElement('canvas'); base.width = base.height = M.N * PX;
      const g = base.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(t, 0, 0, M.N * PX, M.N * PX);
      buckets = treeBuckets(M); drawTrees(g, buckets, PX, -9, -9, M.N + 9, M.N + 9);
      terrCv = document.createElement('canvas'); terrCv.width = terrCv.height = M.N; terrCtx = terrCv.getContext('2d'); terrImg = terrCtx.createImageData(M.N, M.N); owner = new Int8Array(M.N * M.N);
      resetField(); shares = computeShares(); CACHE = { A, M, ground };
      S.t = M.dur; S.eye = null; S.playing = false; S.inited = null; S.fit = 1; S.z = 0; S.dirty = true;
      S.speed = SPEEDS.reduce((a, s) => Math.abs(s[0] - M.dur / 50) < Math.abs(a - M.dur / 50) ? s[0] : a, 60);
    } else { M = CACHE.M; ground = CACHE.ground; S.dirty = true; }
    const q = s => card.querySelector(s);
    card.querySelectorAll('#mm-stage .loading').forEach(n => n.remove());
    DOM = { card, cv: q('#mm-cv'), stage: q('#mm-stage'), play: q('#mm-play'), time: q('#mm-time'), range: q('#mm-range'), strip: q('#mm-strip'), cursor: q('#mm-cursor'), track: q('.mm-track'), speed: q('#mm-speed'), stats: q('#mm-stats'), tip: q('#mm-tip'), filt: q('#mm-filt'), togs: q('.mm-togs'), zoom: q('.mm-zoom'), hud: q('#mm-hud'), fullBtn: q('#mm-full'), roster: q('#mm-roster'), cam: q('#mm-cam'), eyes: q('#mm-eye'), eyeMsg: q('#mm-eyemsg'), shareBtn: q('#mm-sharebtn'), esc: env.esc };
    DOM.c = DOM.cv.getContext('2d'); DOM.range.max = M.dur; DOM.range.value = Math.round(S.t); DOM.speed.value = S.speed;
    DOM.filt.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.f === S.filt));
    DOM.togs.querySelectorAll('button').forEach(b => b.classList.toggle('on', !!S.layers[b.dataset.l]));
    fillEyes();
    const lg = q('#mm-legend'); lg.innerHTML = LEGEND.map(([k, n]) => `<span><canvas data-k="${k}" width="44" height="44"></canvas>${n}</span>`).join('') + '<span>◆ Relic</span><span style="color:#f3c32f">◆ Gold</span><span style="color:#aeb4bb">◆ Stone</span><span style="color:#e0456b">● Berries</span>';
    lg.querySelectorAll('canvas').forEach(cvs => { const c = cvs.getContext('2d'); if (cvs.dataset.k === 'farm') { drawFarm(c, 22, 22, 36); return; } if (cvs.dataset.k === 'pasture') { drawPasture(c, 22, 22, 36); return; } badge(c, cvs.dataset.k, 22, 22, 40, [150, 144, 132], [58, 52, 44]); });
    wire(); setTime(S.t); S.inited = true;
    if (S.full) { card.classList.add('mm-full'); DOM.fullBtn.textContent = '✕ Exit full screen'; updateHud(true); }
    layout();
    if (window.ResizeObserver) new ResizeObserver(() => { if (S.full && DOM && DOM.stage.isConnected && (DOM.stage.clientWidth !== DOM.w || Math.max(120, DOM.stage.clientHeight) !== DOM.h)) layout(); }).observe(DOM.stage);
    if (!window.__mmKeys) {
      window.__mmKeys = true;
      window.addEventListener('scroll', () => { window.__mmScrolled = performance.now(); }, { passive: true });
      document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && S.full) setFull(false); });
      document.addEventListener('keydown', e => {
        if (!S.full || !DOM || document.getElementById('mm-share')) return; const tag = e.target && e.target.tagName;
        if (e.key === 'Escape') setFull(false);
        else if (e.key === ' ' && tag !== 'BUTTON' && tag !== 'SELECT') { e.preventDefault(); S.playing ? stop() : play(); }
        else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && tag !== 'INPUT' && tag !== 'SELECT') { e.preventDefault(); setTime(S.t + (e.key === 'ArrowLeft' ? -30 : 30)); }
      });
    }
    if (!window.__mmResize) { window.__mmResize = true; let rz = 0; window.addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { if (DOM && document.body.contains(DOM.cv)) layout(); }, 120); }); }
  };
  if (CACHE.A === A) go(); else { const stage = card.querySelector('#mm-stage'); stage.style.minHeight = '220px'; stage.insertAdjacentHTML('beforeend', '<div class="loading" style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center">Drawing the map…</div>'); setTimeout(go, 30); }
}

window.MatchMap = { html, mount, wantCounts, refresh };
})();
