/* Villagers per player over a game, for the match page and the replay view.

   The match data lists villager ORDERS, which can be far more than the villagers made (repeated presses, cancels). So:
     estimate  orders wait in line behind the Town Center(s): one villager per 25 s, none while an age is researching. Shown as "~25".
     exact     some recordings (console players') hold a "Villager Created" message for every villager of the player who saved it. Shown as "25".
   Recordings are fetched only when someone uses the replay or asks, and also give every player's cancelled villagers.
   Counts are villagers trained so far, including the starting ones. Deaths are not subtracted. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VillCount = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const RECORDING = 'https://api.ageofempires.com/api/GameStats/AgeII/GetMatchReplay/';
  const ROSTER = 'https://raw.githubusercontent.com/robbyho-aoe2/player-data/main/data/console-roster.json';
  const START = { Chinese: 6, Maya: 4 };
  const AGES = [['feudal_age', 'Feudal Age', 130], ['castle_age', 'Castle Age', 160], ['imperial_age', 'Imperial Age', 190]];
  const OTHER = { 'Loom': 25, 'Wheelbarrow': 75, 'Hand Cart': 55, 'Town Watch': 25, 'Town Patrol': 40 };
  const PERSIAN = [1.05, 1.1, 1.15, 1.2];      // Persian Town Centers work faster in each age
  const secs = v => typeof v === 'number' ? v : v == null ? null : String(v).split(':').reduce((a, x) => a * 60 + Number(x), 0);

  // ap: one player of the analysis. Returns the time each villager came out.
  function estimate(ap, end, cancels, cap) {
    const orders = (ap.queuedUnits || []).filter(u => u.unit === 'Villager').map(u => [secs(u.timestamp), u.amount || 1]).filter(u => u[0] != null).sort((a, b) => a[0] - b[0]);
    if (!orders.length) return [];
    const techs = (ap.queuedTechs || []).map(u => ({ name: u.unit, t: secs(u.timestamp) })).filter(u => u.t != null);
    const up = {}; (ap.uptimes || []).forEach(u => { up[u.age] = secs(u.timestamp); });
    const blocks = [];                                   // stretches where one Town Center is researching
    AGES.forEach(([k, name, dur]) => { if (up[k] == null) return; const click = techs.filter(x => x.name === name && x.t <= up[k]).pop(); blocks.push([Math.max(click ? click.t : 0, up[k] - dur), up[k]]); });
    techs.forEach(x => { if (OTHER[x.name]) blocks.push([x.t, x.t + OTHER[x.name]]); });
    const first = orders[0][0];
    const extra = (ap.queuedBuildings || []).filter(b => b.unit === 'Town Center').map(b => secs(b.timestamp)).filter(t => t > first).map(t => t + 90).sort((a, b) => a - b);
    const tc = [{ done: null }], made = [], cx = (cancels || []).slice().sort((a, b) => a - b), limit = cap || 5;
    const stop = Math.min(end, ap.resignation ? secs(ap.resignation.timestamp) : end);
    let waiting = 0, oi = 0, ci = 0, xi = 0;
    for (let t = 0; t <= stop; t += .5) {
      while (oi < orders.length && orders[oi][0] <= t) { waiting = Math.min(limit * tc.length, waiting + orders[oi][1]); oi++; }
      while (xi < extra.length && extra[xi] <= t) { tc.push({ done: null }); xi++; }
      while (ci < cx.length && cx[ci] <= t) {
        if (waiting > 0) waiting--;
        else { let k = -1; tc.forEach((b, i) => { if (b.done != null && (k < 0 || b.done > tc[k].done)) k = i; }); if (k >= 0) tc[k].done = null; }
        ci++;
      }
      const age = AGES.filter(a => up[a[0]] != null && up[a[0]] <= t).length;
      const time = 25 / (ap.civilization === 'Persians' ? PERSIAN[age] : 1);
      let busy = blocks.filter(b => b[0] <= t && t < b[1]).length ? 1 : 0;
      for (const b of tc) {
        if (b.done != null && t >= b.done) { made.push(b.done); b.done = null; }
        if (b.done == null) { if (busy) { busy--; continue; } if (waiting > 0) { waiting--; b.done = t + time; } }
      }
    }
    return made;
  }

  const countAt = (times, t) => { let lo = 0, hi = times.length; while (lo < hi) { const m = (lo + hi) >> 1; if (times[m] <= t + 1) lo = m + 1; else hi = m; } return lo; };

  // one match on the page
  let S = null;
  function init(A, opts) {
    if (S && S.A === A) return S;
    S = { A, opts: opts || {}, by: {}, listeners: [], wanted: null, state: 'idle', end: secs(A.duration) || 36000 };
    (A.players || []).forEach(ap => { S.by[ap.number] = { ap, base: START[ap.civilization] || 3, times: estimate(ap, S.end), exact: false }; });
    return S;
  }
  const has = num => !!(S && S.by[num]);
  const at = (num, t) => { const p = S.by[num]; return p.base + countAt(p.times, t == null ? Infinity : t); };
  const label = (num, t) => (S.by[num].exact ? '' : '~') + at(num, t);
  const exact = num => has(num) && S.by[num].exact;
  const onChange = fn => S.listeners.push(fn);
  const tell = () => S.listeners.forEach(fn => { try { fn(); } catch (e) { console.warn(e); } });

  // fetch recordings: console players' give exact counts; any one of them gives everyone's cancels
  function want(matchId, players, reader, allConsole) {
    const me = S; if (!me) return Promise.resolve();
    if (me.wanted) return me.wanted;
    me.state = 'loading'; tell();
    me.wanted = (async () => {
      let console_ = new Set();
      if (!allConsole) { try { const r = await (await fetch(ROSTER)).json(); console_ = new Set(r.players.map(p => p[0])); } catch (e) { console.warn('console roster', e); } }
      const list = players.filter(p => p.pid > 0 && me.by[p.num]);
      const likely = list.filter(p => allConsole || console_.has(p.pid)), rest = list.filter(p => !likely.includes(p));
      const read = await reader();
      let cancels = null;
      for (const p of likely.concat(rest)) {
        if (cancels && !likely.includes(p)) break;          // only console recordings are worth more than the first one
        if (S !== me) return;
        try {
          const r = await fetch(`${RECORDING}?gameId=${matchId}&profileId=${p.pid}&matchId=${matchId}`);
          if (!r.ok) continue;
          const v = await read.villagers(await r.arrayBuffer());
          if (!cancels) { cancels = v.cancels; Object.entries(me.by).forEach(([num, q]) => { if (!q.exact) q.times = estimate(q.ap, me.end, cancels[num]); }); }
          const q = me.by[v.recorder];                      // the file says whose it is
          if (q && v.created.length >= 5) { q.times = v.created; q.exact = true; }
          tell();
        } catch (e) { console.warn('recording for villager count', e); }
      }
      me.state = 'done'; tell();
    })();
    return me.wanted;
  }

  return { init, estimate, at, label, has, exact, onChange, want, countAt, state: () => S && S.state };
});
