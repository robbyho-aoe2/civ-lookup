// The gold "#N" on the console ladders: a player's place among active players, counted the way leaderboard.html counts it with
// "Active players only" ticked. That means a ranked game on that ladder in the last 30 days, a player's alts counted once (as
// their highest-rated account) and imposter accounts left out. Load after imposters.js. PC ladders keep the game's own ranks, from
// AoE2 Companion, and are only asked for (SiteRanks.pc) once a PC rating is actually on screen.
window.SiteRanks = (function () {
  const RATINGS = 'https://aoe2-quiz-scores.robbyho.workers.dev/ratings';
  const ROSTER = 'https://raw.githubusercontent.com/robbyho-aoe2/player-data/main/data/console-roster.json';   // the tracked console players
  const LADDERS = ['1v1 Console', 'Team Console'];   // the ladder numbers 0 and 1 in the ratings list
  const ACTIVE_DAYS = 30, TOP = 200, KEY = 'autoscout-site-ranks-2', TTL = 20 * 60000;

  // players: [profile id, ladder, rating, peak, day last played]; roster: [id, name, platform, 1v1 rating, team rating, ...]
  function work(players, roster) {
    const bad = window.IMPOSTER_IDS || new Set();
    const today = Math.floor(Date.now() / 86400e3);
    const listed = new Map(roster.map(a => [a[0], [a[3] || 0, a[4] || 0]]));   // the leaderboard's players and their console ratings
    players.forEach(([id, l, r]) => { if (l < 2 && listed.has(id)) listed.get(id)[l] = r; });
    const best = id => Math.max(...listed.get(id));
    const alt = new Set();   // accounts that are not the one their owner is listed as
    (window.ALT_GROUPS || []).forEach(g => g.filter(id => listed.has(id) && !bad.has(id)).sort((a, b) => best(b) - best(a)).slice(1).forEach(id => alt.add(id)));
    return LADDERS.map((name, l) => {
      const list = players.filter(p => p[1] === l && listed.has(p[0]) && !bad.has(p[0]) && !alt.has(p[0]) && p[4] >= today - ACTIVE_DAYS).sort((a, b) => b[2] - a[2]);
      const out = [];
      let place = 0, last = null;
      for (let i = 0; i < list.length; i++) {
        if (list[i][2] !== last) { place = i + 1; last = list[i][2]; }   // equal ratings share a place
        if (place > TOP) break;
        out.push([list[i][0], place]);
      }
      return [name, out];
    });
  }

  let pending = null;
  // -> { '1v1 Console': Map(profile id -> place), 'Team Console': Map }, or {} if the ratings cannot be had
  function load() {
    return pending || (pending = (async () => {
      let data = null;
      try { const c = JSON.parse(localStorage.getItem(KEY) || 'null'); if (c && c.d && Date.now() - c.t < TTL) data = c.d; } catch (e) {}
      if (!data) {
        const [j, r] = await Promise.all([RATINGS, `${ROSTER}?t=${Math.floor(Date.now() / 600000)}`].map(async u => (await fetch(u, { signal: AbortSignal.timeout(15000) })).json()));
        if (!j.players.length || !j.players.every(p => p.length > 4)) throw new Error('ratings without play dates');
        data = work(j.players, r.players);
        try { localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), d: data })); } catch (e) {}
      }
      return Object.fromEntries(data.map(([name, rows]) => [name, new Map(rows)]));
    })().catch(() => { pending = null; return {}; }));
  }

  // PC ladder ('rm_1v1' or 'rm_team') -> Map(profile id -> rank) for the top 200; asked for once a page, cached 20 minutes
  const API = 'https://data.aoe2companion.com/api';
  const pcPending = {};
  function pc(lb) {
    return pcPending[lb] || (pcPending[lb] = (async () => {
      const key = 'autoscout-pc-ranks-' + lb;
      let rows = null;
      try { const c = JSON.parse(localStorage.getItem(key) || 'null'); if (c && c.d && Date.now() - c.t < TTL) rows = c.d; } catch (e) {}
      if (!rows) {
        rows = [];
        let whole = true;
        for (const page of [1, 2]) {   // the API serves 100 a page
          try {
            const res = await fetch(`${API}/leaderboards/${lb}?page=${page}&perPage=100`);
            if (!res.ok) { whole = false; break; }
            ((await res.json()).players || []).forEach(p => rows.push([p.profileId, p.rank]));
          } catch (e) { whole = false; break; }
        }
        if (whole && rows.length) { try { localStorage.setItem(key, JSON.stringify({ t: Date.now(), d: rows })); } catch (e) {} }
      }
      return new Map(rows.filter(r => r[1] <= TOP).map(r => [Number(r[0]), r[1]]));
    })());
  }

  return { load, pc };
})();
