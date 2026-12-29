// The result card of the queue overlay (stream-brb.html?queue=1): when a game the streamer played ends, it shows Victory or
// Defeat, the rating change, both sides and the session record for 45 seconds, and leaves sooner if the next game is found.
// &force=result shows the last finished game and keeps it up, for checking the layout.
(function () {
  const API = 'https://data.aoe2companion.com/api';
  const SHOW = 45000, FRESH = 4 * 60000, EVERY = 12000, GAP = 3 * 3600e3;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let box = null, me = 0, keep = false;
  let shown = null, until = 0, game = null, games = [];   // the game on screen (or last shown), and the player's recent games

  const playersOf = m => (m.teams || []).flatMap((t, i) => t.players.map(p => Object.assign({ team: i + 1 }, p)));
  const mineIn = m => playersOf(m).find(p => p.profileId === me);
  const ranked = m => /^(rm|ew|ror)_/.test(m.leaderboardId || '');

  async function get(count) {
    const r = await fetch(`${API}/matches?profile_ids=${me}&page=1&per_page=${count}&language=en`, { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return (await r.json()).matches || [];
  }

  // ranked wins and losses of this sitting: the run of games, ending with this one, with less than 3 hours between them
  function session(list, from) {
    let w = 0, l = 0, newer = Date.parse(from.finished);
    for (const m of list) {                                      // newest first
      const p = mineIn(m), end = m.finished ? Date.parse(m.finished) : null;
      if (!p || !end || !ranked(m) || end > Date.parse(from.finished)) continue;
      if (newer - end > GAP) break;
      if (p.won === true) w++; else if (p.won === false) l++;
      newer = Date.parse(m.started);
    }
    return [w, l];
  }

  const row = p => `<li><span class="mr-n">${esc(p.name || '?')}</span><span class="mr-c">${esc(p.civName || '')}</span><span class="mr-r">${p.rating || ''}</span></li>`;

  function draw() {
    const m = game, all = playersOf(m), mine = mineIn(m);
    const us = all.filter(p => p.team === mine.team).sort((a, b) => (b.profileId === me) - (a.profileId === me));
    const them = all.filter(p => p.team !== mine.team);
    const oneFoeTeam = them.length && new Set(them.map(p => p.team)).size === 1;
    const chance = window.StreamOdds && oneFoeTeam ? StreamOdds.chance(m, us, them) : null;
    const diff = mine.ratingDiff, [w, l] = session(games, m);
    const rating = mine.rating && diff != null
      ? `<div class="mr-rating"><span>${mine.rating}</span><i>→</i><b>${mine.rating + diff}</b><em>${diff > 0 ? '+' : ''}${diff}</em></div>` : '';
    const foot = [];
    if (w + l) foot.push(`This session <b>${w}–${l}</b>`);
    if (chance != null) foot.push(`Win chance going in <b>${chance}%</b>`);
    box.className = 'mr on ' + (mine.won ? 'won' : 'lost');
    box.innerHTML = `<h2>${mine.won ? 'Victory' : 'Defeat'}</h2>
      <div class="mr-sub">${esc([m.mapName, `${us.length}v${them.length}`, m.leaderboardName].filter(Boolean).join('  ·  '))}</div>
      ${rating}
      <div class="mr-cols">
        <div><h3>${us.length > 1 ? 'Your team' : 'You'}</h3><ul>${us.map(row).join('')}</ul></div>
        <div><h3>${them.length > 1 ? 'Opponents' : 'Opponent'}</h3><ul>${them.map(row).join('')}</ul></div>
      </div>
      ${foot.length ? `<div class="mr-foot">${foot.map(f => `<span>${f}</span>`).join('')}</div>` : ''}`;
  }

  function hide() { until = 0; if (box) box.classList.remove('on'); }

  async function poll() {
    try {
      const m = (await get(1))[0];
      if (m && !m.finished) hide();                              // the next game has begun
      else if (m) {
        const p = mineIn(m), decided = p && (p.won === true || p.won === false);
        if (decided && m.matchId !== shown && (keep || Date.now() - Date.parse(m.finished) < FRESH)) {
          games = await get(30).catch(() => [m]);
          shown = m.matchId; game = m; until = Date.now() + SHOW; draw();
        } else if (decided && m.matchId === shown && until && p.ratingDiff !== mineIn(game).ratingDiff) {
          game = m; draw();                                      // the rating change can arrive after the result
        }
      }
    } catch (e) { /* try again next time */ }
    setTimeout(poll, EVERY);
  }

  const css = `
#result{position:absolute;left:510px;top:150px;width:900px;box-sizing:border-box;padding:22px 40px 24px;border:3px solid #5FE0A0;border-radius:16px;
  background:rgba(10,16,20,.94);color:#F4EFE0;font-family:'Segoe UI',system-ui,sans-serif;text-align:center;opacity:0;transform:translateY(14px);
  transition:opacity .6s,transform .6s;pointer-events:none}
#result.on{opacity:1;transform:none}
#result.lost{border-color:#FF7A70}
#result h2{margin:0;font:800 92px/1.1 Georgia,serif;letter-spacing:.16em;text-transform:uppercase;color:#5FE0A0}
#result.lost h2{color:#FF7A70}
#result .mr-sub{font:700 22px 'Segoe UI',sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#B9B09A}
#result .mr-rating{display:flex;justify-content:center;align-items:baseline;gap:18px;margin-top:14px;font:800 52px Georgia,serif}
#result .mr-rating span{color:#B9B09A}#result .mr-rating i{font-style:normal;font-size:34px;color:#B9B09A}#result .mr-rating b{color:#EEC461}
#result .mr-rating em{font-style:normal;font-size:34px;color:#5FE0A0}#result.lost .mr-rating em{color:#FF7A70}
#result .mr-cols{display:grid;grid-template-columns:1fr 1fr;gap:30px;margin-top:16px;text-align:left}
#result h3{margin:0 0 6px;padding-bottom:6px;border-bottom:1px solid rgba(64,196,182,.6);font:700 16px 'Segoe UI',sans-serif;letter-spacing:.24em;text-transform:uppercase;color:#40C4B6}
#result ul{list-style:none;margin:0;padding:0}
#result li{display:flex;align-items:baseline;gap:10px;font-size:22px;line-height:1.55;white-space:nowrap}
#result .mr-n{font-weight:800;overflow:hidden;text-overflow:ellipsis;min-width:0}
#result .mr-c{margin-left:auto;font-size:18px;color:#D9D2C0}
#result .mr-r{min-width:52px;text-align:right;font-weight:800;color:#EEC461}
#result .mr-foot{display:flex;justify-content:center;gap:44px;margin-top:18px;font-size:22px;color:#B9B09A}
#result .mr-foot b{color:#F4EFE0}`;

  function start(el, myId, stay) {
    box = el; me = myId; keep = !!stay;
    const s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
    if (window.StreamOdds) StreamOdds.load(() => { if (until) draw(); });
    setInterval(() => { if (until && !keep && Date.now() > until) hide(); }, 500);
    poll();
  }

  window.MatchResult = { start, hide };
})();
