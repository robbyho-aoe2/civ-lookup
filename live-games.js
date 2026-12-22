// Live games for a chosen set of players: those around your rating, the top of the ladder, or the ones you follow.
(function () {
  const API = 'https://data.aoe2companion.com/api';
  const ACTIVE = 'https://aoe2-quiz-scores.robbyho.workers.dev/active';   // who near a rank has played in the last hours
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const get = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };

  // which ladder and rank "your level" means. With no ladder asked for: 1v1 if ranked there, otherwise team
  async function level(want) {
    const M = window.MyPlayer, p = M.me(), L = M.ladders();
    if (!p) return null;
    const r = await M.profile(p.id).catch(() => null); if (!r) return null;
    for (const k of want ? [want] : ['one', 'team']) if (r[k] && r[k].rank) return { lb: L[k], rank: r[k].rank, rating: r[k].rating, kind: k };
    return null;
  }

  // mode: 'near' | 'top' | 'following'. kind: 'one' | 'team' | null for whichever fits the player
  async function load(mode, kind) {
    const M = window.MyPlayer, followed = M.follows().map(f => f.id), L = M.ladders(), me = M.me();
    let ids = followed.slice(), at = null, shown = kind || 'one';
    if (mode !== 'following') {
      at = mode === 'near' ? await level(kind) : null;
      if (at) shown = at.kind;
      const lb = at ? at.lb : L[shown], rank = at ? at.rank : 1;
      const near = await get(`${ACTIVE}?lb=${lb}&rank=${rank}`);
      ids = [...new Set(ids.concat(near.players.map(p => p[0])))].slice(0, 120);
    }
    const chunks = []; for (let i = 0; i < ids.length; i += 20) chunks.push(ids.slice(i, i + 20));
    const answers = await Promise.all(chunks.map(c => get(`${API}/matches?profile_ids=${c.join(',')}&page=1&per_page=40&language=en`).catch(() => null)));
    if (chunks.length && answers.every(a => a === null)) throw new Error('no answer');
    const mine = new Set(followed.concat(me ? [me.id] : [])), found = new Map();
    answers.forEach(a => (a ? a.matches : []).forEach(m => {
      if (m.finished || m.abandoned || Date.now() - Date.parse(m.started) > 3 * 3600e3) return;
      const followedIn = m.teams.some(t => t.players.some(p => mine.has(p.profileId)));
      // by rating means ranked games of the chosen size; players you follow show whatever they are playing
      const id = String(m.leaderboardId);
      if (mode !== 'following' && !followedIn && !(id.startsWith('rm_') && id.includes(shown === 'team' ? 'team' : '1v1'))) return;
      found.set(m.matchId, Object.assign(m, { followedIn }));
    }));
    const games = [...found.values()].sort((a, b) => b.followedIn - a.followedIn || Date.parse(b.started) - Date.parse(a.started));
    return { games, at, kind: shown };
  }

  function styles() {
    if (document.getElementById('lg-css')) return;
    const s = document.createElement('style'); s.id = 'lg-css';
    s.textContent = `.lg-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,270px),1fr));gap:10px;text-align:left}
.lg-game{border:1px solid #362E24;border-radius:10px;padding:10px 12px;background:#1F1A15;color:#EDE8DD;min-width:0;font:13px system-ui,-apple-system,sans-serif;display:flex;flex-direction:column;gap:2px}.lg-game.mine{border-color:#3F9B72}
.lg-top{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:#8F8578;margin-bottom:5px}.lg-top b{color:#EDE8DD;font-weight:700}
.lg-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:#f87171;margin-right:5px}
.lg-p{display:flex;justify-content:space-between;gap:8px}.lg-p a{color:#EDE8DD;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.lg-p a:hover{color:#5FB88C}.lg-p em{font-style:normal;color:#8F8578;white-space:nowrap}
.lg-vs{font-size:11px;color:#5C544A}.lg-acts{display:flex;gap:14px;margin-top:auto;padding-top:8px;font-size:12px;font-weight:700}.lg-acts a{color:#5FB88C;text-decoration:none}
.lg-note{color:#8F8578;font:13px system-ui,sans-serif;padding:8px 0}`;
    document.head.appendChild(s);
  }
  function draw(box, games, empty) {
    styles();
    if (!games.length) { box.innerHTML = `<div class="lg-note">${esc(empty || 'No games on right now.')}</div>`; return; }
    box.innerHTML = '<div class="lg-grid">' + games.map(m => {
      const mins = Math.max(0, Math.round((Date.now() - Date.parse(m.started)) / 60000));
      return `<div class="lg-game${m.followedIn ? ' mine' : ''}"><div class="lg-top"><span><span class="lg-dot"></span><b>${esc(m.mapName || '')}</b> · ${esc(m.leaderboardName || '')}</span><span>${mins} min</span></div>`
        + m.teams.map(t => t.players.map(p => `<div class="lg-p">${p.profileId > 0 ? `<a href="player.html?id=${p.profileId}">${esc(p.name)}</a>` : `<span>${esc(p.name || 'AI')}</span>`}<em>${esc(p.civName || '')}${p.rating ? ' · ' + p.rating : ''}</em></div>`).join('')).join('<div class="lg-vs">vs</div>')
        + `<div class="lg-acts"><a href="match.html?id=${m.matchId}">Match page</a><a href="aoe2de://1/${m.matchId}" title="Opens Age of Empires II to spectate this game">👁 Spectate</a></div></div>`;
    }).join('') + '</div>';
    if (window.tagImposters) window.tagImposters(box);
  }
  window.LiveGames = { load, draw, level };
})();
