// The "Match found" screen of the queue overlay (stream-brb.html?queue=1): who is in the game, their ratings and records,
// recent form, favourite civs, whether they have been met before, and the win chance. Shown until the game starts.
(function () {
  const API = 'https://data.aoe2companion.com/api';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // three requests at a time: the data API turns away bursts, and one slow answer should not hold up the rest
  const waiting = [];
  let active = 0;
  function pump() {
    while (active < 3 && waiting.length) { active++; const { run, done } = waiting.shift(); run().then(done).finally(() => { active--; setTimeout(pump, 120); }); }
  }
  function get(path) {
    const run = async () => {
      for (let i = 0; i < 4; i++) {
        try {
          const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
          const r = await fetch(API + path, { cache: 'no-store', signal: ctl.signal }).finally(() => clearTimeout(t));
          if (r.ok) return await r.json();
          if (r.status !== 429 && r.status < 500) return null;
        } catch (e) {}
        await sleep(1200 * (i + 1));
      }
      return null;
    };
    return new Promise(done => { waiting.push({ run, done }); pump(); });
  }

  const playersOf = m => (m.teams ? m.teams.flatMap((t, i) => t.players.map(p => Object.assign({ team: i + 1 }, p))) : m.players || []);
  let game = null, me = 0, box = null;
  let until = 0;             // when the game should begin (ms), for the countdown
  function clock() {
    const el = box && box.querySelector('.mf-count');
    if (!el) return;
    const left = Math.ceil((until - Date.now()) / 1000);
    el.innerHTML = !until ? '' : left > 0 ? `<small>Game starts in</small><b>${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}</b>` : '<b>Starting…</b>';
  }
  function countdown(t) { until = t || 0; clock(); }
  const stats = new Map();   // profile id -> { ladder, form, civs, map }
  let meetings = null;       // profile id -> { vs: [wins, losses], with: [wins, losses] }, from my own recent games

  const record = (list, id) => list.map(m => {
    const p = playersOf(m).find(x => x.profileId === id);
    return p && (p.won === true || p.won === false) ? { won: p.won, civ: p.civName || '', map: m.mapName || '' } : null;
  }).filter(Boolean);

  async function loadPlayer(id, lb, map) {
    if (stats.has(id)) return;
    const s = {}; stats.set(id, s);
    const prof = await get(`/profiles/${Number(id)}?language=en`);
    if (prof) s.ladder = (prof.leaderboards || []).find(l => l.leaderboardId === lb) || { none: true };
    draw();
    const j = await get(`/matches?profile_ids=${Number(id)}&leaderboard_ids=${encodeURIComponent(lb)}&page=1&per_page=40&language=en`);
    if (j) {
      const games = record(j.matches || [], id), civs = new Map();
      games.forEach(g => { if (g.civ) { const c = civs.get(g.civ) || [0, 0]; c[g.won ? 0 : 1]++; civs.set(g.civ, c); } });
      s.form = games.slice(0, 10).map(g => g.won);
      s.civs = [...civs].sort((a, b) => b[1][0] + b[1][1] - a[1][0] - a[1][1]).slice(0, 3);
      const here = games.filter(g => g.map === map);
      s.map = [here.filter(g => g.won).length, here.filter(g => !g.won).length];
    }
    draw();
  }

  async function loadMeetings(ids) {
    const out = new Map();
    for (let page = 1; page <= 2; page++) {
      const j = await get(`/matches?profile_ids=${me}&page=${page}&per_page=100&language=en`);
      if (!j) break;
      (j.matches || []).forEach(m => {
        const all = playersOf(m), mine = all.find(p => p.profileId === me);
        if (!mine || (mine.won !== true && mine.won !== false)) return;
        all.forEach(p => {
          if (p.profileId === me || !ids.includes(p.profileId)) return;
          const r = out.get(p.profileId) || { vs: [0, 0], with: [0, 0] };
          r[p.team === mine.team ? 'with' : 'vs'][mine.won ? 0 : 1]++;
          out.set(p.profileId, r);
        });
      });
      meetings = out; draw();
    }
  }

  function card(p) {
    const s = stats.get(p.profileId) || {}, l = s.ladder || {}, games = (l.wins || 0) + (l.losses || 0);
    const rating = p.rating || l.rating;
    const tags = [];
    if (s.ladder && games < 10) tags.push(`<i class="new">${games ? games + ' games' : 'first game'}</i>`);
    if (l.streak >= 3) tags.push(`<i class="hot">${l.streak} wins in a row</i>`);
    if (l.streak <= -3) tags.push(`<i class="cold">${-l.streak} losses in a row</i>`);
    const line = [];
    if (l.rank) line.push(`Rank #${l.rank.toLocaleString('en-US')}`);
    if (games) line.push(`${l.wins}–${l.losses} (${Math.round(l.wins / games * 100)}%)`);
    if (l.maxRating) line.push(`peak ${l.maxRating}`);
    if (s.map && s.map[0] + s.map[1]) line.push(`${s.map[0]}–${s.map[1]} on ${esc(game.mapName)}`);
    const dots = (s.form || []).map(w => `<b class="${w ? 'w' : 'l'}">${w ? 'W' : 'L'}</b>`).join('');
    const civs = (s.civs || []).map(([c, r]) => `${esc(c)} <em>${r[0]}–${r[1]}</em>`).join(' &nbsp; ');
    const met = meetings && meetings.get(p.profileId), past = [];
    if (met && p.profileId !== me) {
      if (met.vs[0] + met.vs[1]) past.push(`Against you before: you are ${met.vs[0]}–${met.vs[1]}`);
      if (met.with[0] + met.with[1]) past.push(`Teamed with you: ${met.with[0]}–${met.with[1]}`);
    }
    return `<div class="mf-card${p.profileId === me ? ' me' : ''}">
      <div class="mf-top"><span class="mf-name">${esc(p.name || '?')}</span>${p.country ? `<span class="mf-cc">${esc(p.country.toUpperCase())}</span>` : ''}${tags.join('')}<span class="mf-rating">${rating || '–'}</span></div>
      <div class="mf-line">${line.join('  ·  ') || (s.ladder ? 'No ranked record on this ladder yet' : 'Looking up…')}</div>
      <div class="mf-form">${dots}<span class="mf-civs">${p.civName ? `Playing <strong>${esc(p.civName)}</strong> &nbsp; ` : ''}${civs ? 'Picks: ' + civs : ''}</span></div>
      ${past.length ? `<div class="mf-past">${past.join('  ·  ')}</div>` : ''}
    </div>`;
  }

  function draw() {
    if (!game || !box) return;
    const all = game.players, mine = all.find(p => p.profileId === me);
    const us = all.filter(p => p.team === mine.team).sort((a, b) => (b.profileId === me) - (a.profileId === me)), them = all.filter(p => p.team !== mine.team);
    const pc = window.StreamOdds && us.length && them.length && new Set(them.map(p => p.team)).size === 1 ? StreamOdds.chance(game, us, them) : null;
    const n = Math.max(us.length, them.length);
    box.className = 'mf n' + Math.min(n, 4);
    box.innerHTML = `<div class="mf-head"><h2>Match found</h2><span>${esc([game.mapName, us.length + 'v' + them.length].filter(Boolean).join('  ·  '))}</span><div class="mf-count"></div></div>
      ${pc == null ? '' : `<div class="mf-odds"><b>${pc}%</b><span class="mf-bar"><i style="width:${pc}%"></i></span><em>${100 - pc}%</em></div>`}
      <div class="mf-cols">
        <div class="mf-col us"><h3>${us.length > 1 ? 'Your team' : 'You'}</h3>${us.map(card).join('')}</div>
        <div class="mf-col them"><h3>${them.length > 1 ? 'Opponents' : 'Opponent'}</h3>${them.map(card).join('')}</div>
      </div>`;
    clock();
  }

  const css = `
.mf{position:absolute;left:56px;top:40px;width:1808px;color:#F4EFE0;font-family:'Segoe UI',system-ui,sans-serif}
.mf-head{display:flex;align-items:baseline;gap:30px}
.mf-head .mf-count{position:fixed;right:70px;bottom:70px;display:flex;align-items:baseline;gap:18px;font-variant-numeric:tabular-nums}
.mf-count small{font:700 24px 'Segoe UI',sans-serif;letter-spacing:.14em;text-transform:uppercase;color:#B9B09A}
.mf-count b{font:800 66px Georgia,serif;color:#F4EFE0;min-width:3ch;text-align:right;text-shadow:0 0 26px rgba(95,224,160,.45)}
.mf-head h2{margin:0;font:800 62px Georgia,serif;letter-spacing:.14em;text-transform:uppercase;color:#EEC461;text-shadow:0 3px 0 #5b3b10,0 0 30px rgba(238,196,97,.35)}
.mf-head span{font:700 28px 'Segoe UI',sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#B9B09A}
.mf-odds{display:flex;align-items:center;gap:20px;margin-top:30px;font:800 40px Georgia,serif}
.mf-odds b{color:#5FE0A0}.mf-odds em{font-style:normal;color:#FF7A70}
.mf-bar{flex:1;height:18px;border-radius:9px;overflow:hidden;background:#FF7A70}.mf-bar i{display:block;height:100%;background:#5FE0A0}
.mf-cols{display:grid;grid-template-columns:1fr 1fr;gap:36px;margin-top:22px}
.mf-col{display:flex;flex-direction:column;gap:10px;min-width:0}
.mf-col h3{margin:0;font:700 19px 'Segoe UI',sans-serif;letter-spacing:.24em;text-transform:uppercase;color:#F4EFE0}
.mf-card{box-sizing:border-box;padding:10px 20px;border:1px solid rgba(150,102,34,.7);border-left:5px solid #5FE0A0;border-radius:6px;background:rgba(0,0,0,.45);overflow:hidden}
.mf-col.them .mf-card{border-left-color:#FF7A70}
.mf-card.me{background:rgba(64,196,182,.12)}
.mf-top{display:flex;align-items:center;gap:12px;white-space:nowrap}
.mf-name{font-size:30px;font-weight:800;overflow:hidden;text-overflow:ellipsis;min-width:0}
.mf-cc{font-size:13px;font-weight:700;color:#B9B09A;border:1px solid rgba(185,176,154,.5);border-radius:3px;padding:0 5px}
.mf-top i{font-style:normal;font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:.05em;border-radius:3px;padding:2px 8px}
.mf-top i.new{background:#2F4E68;color:#CFE6FA}.mf-top i.hot{background:#5B3A10;color:#FFD27A}.mf-top i.cold{background:#4A1F22;color:#FFB3AD}
.mf-rating{margin-left:auto;font:800 34px Georgia,serif;color:#EEC461}
.mf-line{font-size:18px;color:#D9D2C0;margin-top:3px;white-space:pre;overflow:hidden;text-overflow:ellipsis}
.mf-form{display:flex;align-items:center;gap:4px;margin-top:7px;white-space:nowrap;overflow:hidden;font-size:17px;color:#B9B09A;min-height:22px}
.mf-form b{width:19px;height:19px;border-radius:3px;font-size:12px;display:flex;align-items:center;justify-content:center;flex:none;color:#0d0b09}
.mf-form b.w{background:#5FE0A0}.mf-form b.l{background:#FF7A70}
.mf-civs{margin-left:12px}.mf-civs em{font-style:normal;font-size:14px}.mf-civs strong{color:#EEC461}
.mf-past{margin-top:5px;font-size:16px;font-weight:700;color:#7FD8CE;white-space:pre;overflow:hidden;text-overflow:ellipsis}
.mf.n1 .mf-card{padding:26px 30px}.mf.n1 .mf-name{font-size:46px}.mf.n1 .mf-rating{font-size:56px}.mf.n1 .mf-line{font-size:24px;margin-top:14px;white-space:pre-wrap}
.mf.n1 .mf-form{flex-wrap:wrap;margin-top:20px;font-size:22px}.mf.n1 .mf-form b{width:28px;height:28px;font-size:16px}.mf.n1 .mf-civs{margin:14px 0 0;width:100%;white-space:normal}.mf.n1 .mf-past{font-size:22px;margin-top:18px}
.mf.n2 .mf-card{padding:30px 28px}.mf.n2 .mf-name{font-size:42px}.mf.n2 .mf-rating{font-size:46px}.mf.n2 .mf-line{font-size:22px;margin-top:12px}.mf.n2 .mf-form{margin-top:18px;flex-wrap:wrap;font-size:19px}.mf.n2 .mf-civs{margin:10px 0 0;width:100%}.mf.n2 .mf-past{font-size:20px;margin-top:12px}
.mf.n4 .mf-card{padding:6px 18px}.mf.n4 .mf-name{font-size:25px}.mf.n4 .mf-rating{font-size:28px}.mf.n4 .mf-line{font-size:16px;margin-top:0}.mf.n4 .mf-form{margin-top:3px}.mf.n4 .mf-past{margin-top:1px;font-size:14px}`;

  // g: { id, leaderboardId, mapName, players: [{ profileId, name, team, rating, civName, country }] }
  function show(el, g, myId) {
    if (!(g.players || []).some(p => p.profileId === myId)) return;
    if (!document.getElementById('mf-css')) { const s = document.createElement('style'); s.id = 'mf-css'; s.textContent = css; document.head.appendChild(s); }
    const fresh = !game || game.id !== g.id;
    box = el; game = g; me = myId;
    if (fresh) {
      stats.clear(); meetings = null;
      if (window.StreamOdds) StreamOdds.load(draw);
      // opponents first, so what matters most is in first
      const myTeam = g.players.find(p => p.profileId === me).team;
      g.players.slice().sort((a, b) => (a.team === myTeam) - (b.team === myTeam)).forEach(p => loadPlayer(p.profileId, g.leaderboardId, g.mapName));
      loadMeetings(g.players.map(p => p.profileId).filter(id => id !== me));
    }
    draw();
  }
  function hide() { game = null; until = 0; if (box) box.innerHTML = ''; }

  window.MatchFound = { show, hide, countdown, playersOf };
})();
