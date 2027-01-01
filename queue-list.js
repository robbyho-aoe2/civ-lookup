// "In queue now": who is searching for a ranked match, from AoE2 Companion's live queue feed.
// Console Live lists console players; Live Games lists you and the players you follow.
// When a search finds a match the player stays listed as "Game found" until the feed says the game started.
(function () {
  const SOCKET = 'wss://socket.aoe2companion.com/listen?handler=queueing';
  const MAX_WAIT = 30 * 60000;                       // older entries are dropped, in case the message saying they left was missed
  const API = 'https://data.aoe2companion.com/api';
  const MAX_FOUND = 4 * 60000;                       // a found game normally starts within two minutes
  const MAX_AGAIN = 3 * 60000;                       // how long the players of a cancelled game stay listed
  const RETRY = [1000, 2000, 5000, 10000, 30000];
  const ratingText = (value, party) => (value > 0 ? (party ? 'Team ' : '1v1 ') + value : party ? 'no team rating' : 'no 1v1 rating');

  // a player's ratings by ladder, for anyone the page has no ratings for; null while loading (a failed look-up is retried later)
  const profiles = new Map();
  function ladders(id, ready) {
    const c = profiles.get(id);
    if (c && (c.ladders || Date.now() - c.at < 300000)) return c.ladders;
    profiles.set(id, { at: Date.now(), ladders: null });
    fetch(`${API}/profiles/${Number(id)}?language=en`).then(r => (r.ok ? r.json() : Promise.reject())).then(p => {
      profiles.set(id, { at: Date.now(), ladders: Object.fromEntries((p.leaderboards || []).map(l => [l.leaderboardId, l.rating])) });
      ready();
    }).catch(() => {});
    return null;
  }
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // which ladder a found game is on, in words (the feed sometimes sends a game with no details at all)
  const LADDERS = { rm_1v1: 'PC ranked', rm_team: 'PC ranked', ew_1v1: 'PC Empire Wars', ew_team: 'PC Empire Wars', rm_1v1_console: 'Console ranked', rm_team_console: 'Console ranked' };
  const ladderName = lb => (!lb ? 'details not sent' : LADDERS[lb] || (/^qp_vs_ai/.test(lb) ? 'against AI' : /^qp_/.test(lb) ? 'Quick play' : ''));
  const waited = since => { const s = Math.max(0, Math.floor((Date.now() - Date.parse(since)) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  function styles() {
    if (document.getElementById('q-css')) return;
    const s = document.createElement('style'); s.id = 'q-css';
    s.textContent = `.q-box{margin:0 0 18px;text-align:left}
.q-title{font-size:12px;font-weight:700;color:#8F8578;text-transform:uppercase;letter-spacing:.07em;margin:6px 0 4px}
.q-note{font-size:11px;color:#8F8578;margin:0 0 8px;line-height:1.5}
.q-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,260px),1fr));gap:6px}
.q-row{display:flex;align-items:center;gap:10px;min-width:0;background:#1F1A15;border:1px solid #362E24;border-left:3px solid #362E24;border-radius:8px;padding:7px 10px;color:#EDE8DD;font-size:13px}
.q-row.near{border-left-color:#fbbf24}.q-row.mine{border-left-color:#4ade80}
.q-row.found{border-color:#7A5F1E;background:#2A2213;border-left:3px solid #fbbf24}
.q-row.found.mine{border-left-color:#4ade80}
.q-p.split{border-top:1px solid #4A3F2C;padding-top:4px;margin-top:2px}
.q-found{font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#fbbf24;white-space:nowrap}
.q-who{flex:1;min-width:0;display:flex;flex-direction:column;gap:2px}
.q-p{display:flex;align-items:center;gap:6px;min-width:0;white-space:nowrap}
.q-p a{color:#EDE8DD;text-decoration:none;font-weight:600;overflow:hidden;text-overflow:ellipsis}.q-p a:hover{color:#4ade80}
.q-p .plat{width:13px;height:13px;flex:none}
.q-p em{font-style:normal;font-size:11.5px;color:#8F8578;margin-left:auto}
.q-side{display:flex;flex-direction:column;align-items:flex-end;gap:3px}
.q-tag{font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#8F8578;white-space:nowrap}
.q-time{font-variant-numeric:tabular-nums;font-weight:700;color:#4ade80;font-size:12.5px}
.q-empty{font-size:12.5px;color:#8F8578;padding:2px 0 4px}`;
    document.head.appendChild(s);
  }

  // box: where to draw. opt.ids(): ids to ask for, or null for the whole queue. opt.keep(player): list this player's party?
  // opt.player(player, party, lookUp): { text, icon, mine, near, tag }. tag: ready-made HTML after the text (a rank). party: in a group, so it is a team search. lookUp() is the rating
  // line from the player's profile. opt.note(): line under the heading. opt.empty(): text when nobody is searching.
  // opt.max: most cards to draw (found games first). opt.perCard: most names on a card, the rest counted as "+2".
  // opt.plain: team ratings as a bare number, for narrow cards that already say it is a team game.
  // opt.ladderTag: say which ladder a found game is on. opt.started(ids): these players' game has just started.
  // opt.games(): the matches the page already knows about. The feed does not always say that a player left the queue, so a
  // search (or found game) is dropped once one of those shows the player in a game that began after it.
  function create(box, opt) {
    const entries = new Map();
    let ws = null, timer = null, tries = 0, asked = '', live = false, enabled = false;
    const want = () => { const ids = opt.ids(); return ids === null ? '*' : ids.join(','); };

    function close() { clearTimeout(timer); const w = ws; ws = null; live = false; if (w) { try { w.close(); } catch (e) {} } }
    function retry() { clearTimeout(timer); timer = setTimeout(connect, RETRY[Math.min(tries++, RETRY.length - 1)]); }
    function connect() {
      close(); entries.clear(); asked = want();
      if (!enabled || !asked || document.hidden) { draw(); return; }
      let w;
      try { w = new WebSocket(SOCKET + (asked === '*' ? '' : '&profile_ids=' + asked)); } catch (e) { retry(); return; }
      ws = w;
      w.onopen = () => { tries = 0; live = true; draw(); };
      w.onmessage = m => { let list; try { list = JSON.parse(m.data); } catch (e) { return; } if (Array.isArray(list)) { list.forEach(take); draw(); } };
      w.onclose = () => { if (ws !== w) return; ws = null; live = false; entries.clear(); draw(); retry(); };
      w.onerror = () => {};
      draw();
    }
    function take(e) {
      const d = e.data || {};
      if (!d.id) return;
      if (e.type === 'queueingRemoved') {
        // a cancelled game (someone dodged): the others go back into the queue, but the feed rarely says so, so keep them listed a while
        const was = entries.get(d.id);
        if (was && d.reason === 'started' && opt.started) opt.started((was.players || []).map(p => p.profileId));
        if (was && was.status === 'matched' && d.reason === 'cancelled') entries.set(d.id, Object.assign(was, { status: 'cancelled', seen: Date.now() }));
        else entries.delete(d.id);
        return;
      }
      const next = Object.assign({ seen: Date.now() }, entries.get(d.id), d);
      // 'queueing' is a search; 'matched' is the game it found, sent under its own id and removed when that game starts or is cancelled
      if (next.status === 'queueing' || next.status === 'matched') entries.set(d.id, next); else entries.delete(d.id);
    }

    // team rating for a group, 1v1 for someone alone; console ladders for a console player, PC ladders otherwise
    function fromProfile(id, party, game) {   // game: the ladder of a found game, when known
      const l = ladders(id, draw);
      if (!l) return '';
      const con = /_console$/.test(game || '') || (!/^(rm|ew)_(1v1|team)$/.test(game || '') && ('rm_1v1_console' in l || 'rm_team_console' in l));
      return ratingText(l[(party ? 'rm_team' : 'rm_1v1') + (con ? '_console' : '')], party);
    }
    const playerLine = (p, split) => `<div class="q-p${split ? ' split' : ''}">${p.icon || ''}<a href="player.html?id=${Number(p.id)}">${esc(p.name)}</a><em>${esc(p.text || '')}${p.tag || ''}</em></div>`;
    const flags = players => ({ mine: players.some(p => p.mine), near: players.some(p => p.near) });
    function cardLines(players, sides) {
      const shown = players.slice(0, opt.perCard || players.length), more = players.length - shown.length;
      return shown.map((p, i) => playerLine(more && i === shown.length - 1 ? Object.assign({}, p, { text: `${p.text || ''} +${more}`.trim() }) : p, sides && i > 0 && p.side !== shown[i - 1].side)).join('');
    }
    const order = (a, b) => b.mine - a.mine || b.near - a.near;

    // what the page's own games say: when each player last started one, and which matches have begun
    function begun() {
      const at = new Map(), ids = new Set();
      for (const m of opt.games ? opt.games() : []) {
        const t = Date.parse(m.started);
        if (!t) continue;
        ids.add(Number(m.matchId));
        for (const team of m.teams || []) for (const p of team.players || []) if (t > (at.get(p.profileId) || 0)) at.set(p.profileId, t);
        for (const p of m.players || []) if (t > (at.get(p.profileId) || 0)) at.set(p.profileId, t);
      }
      return { at, ids, since: (players, when) => (players || []).some(p => (at.get(p.profileId) || 0) > when - 30000) };
    }
    // games that were just found: everyone in the game, grouped by side (narrow cards with a name limit keep to the listed players)
    function foundRows(games) {
      return [...entries.values()]
        .filter(x => x.status === 'matched' && Date.now() - x.seen < MAX_FOUND && (x.players || []).some(p => opt.keep(p))
          && !games.ids.has(Number(x.matchId || String(x.id).slice(2))))
        .map(gameRow)
        .sort((a, b) => order(a, b) || b.at - a.at);
    }
    // cancelled games: whoever has not turned up again since, in a search, another game or one that has started
    function cancelledRows(games) {
      const back = new Set([...entries.values()].filter(x => x.status !== 'cancelled').flatMap(x => (x.players || []).map(p => p.profileId)));
      return [...entries.values()]
        .filter(x => x.status === 'cancelled' && Date.now() - x.seen < MAX_AGAIN)
        .map(x => Object.assign({}, x, { players: (x.players || []).filter(p => !back.has(p.profileId) && !games.since([p], x.seen)) }))
        .filter(x => x.players.some(p => opt.keep(p)))
        .map(gameRow)
        .sort((a, b) => order(a, b) || b.at - a.at);
    }
    function gameRow(x) {
          const team = x.players.length > 2 || /team/.test(x.leaderboard || '');
          const players = x.players.filter(p => !opt.perCard || x.players.length === 2 || opt.keep(p)).sort((a, b) => a.team - b.team).map(p => {
            const base = opt.player(p, team, () => (p.rating > 0 ? '' : fromProfile(p.profileId, team, x.leaderboard)));   // look up only what the game did not send
            const text = p.rating > 0 ? (base.mine && /^you/.test(base.text || '') ? 'you · ' : '') + (team && opt.plain ? p.rating : ratingText(p.rating, team)) : base.text;
            return Object.assign({ id: p.profileId, name: p.name, side: p.team }, base, { text });
          });
          return Object.assign({ map: x.mapName, ladder: opt.ladderTag ? ladderName(x.leaderboard) : '', team, players, ids: x.players.map(p => p.profileId), at: x.seen }, flags(players));
    }
    function searchRows(taken, games) {
      return [...entries.values()]
        .filter(x => x.status === 'queueing' && Date.now() - Date.parse(x.queueingSince) < MAX_WAIT
          && (x.players || []).some(p => opt.keep(p)) && !(x.players || []).some(p => taken.has(p.profileId))
          && !games.since(x.players, Date.parse(x.queueingSince)))
        .map(x => { const party = x.players.length > 1, players = x.players.map(p => Object.assign({ id: p.profileId, name: p.name }, opt.player(p, party, () => fromProfile(p.profileId, party)))); return Object.assign({ since: x.queueingSince, party, players }, flags(players)); })
        .sort((a, b) => order(a, b) || Date.parse(a.since) - Date.parse(b.since));
    }
    // a page with keepPlace() holds the reader's place while this list above it grows or shrinks
    function draw() { if (window.keepPlace) window.keepPlace(paint); else paint(); }
    function paint() {
      box.hidden = !enabled || !asked;
      if (box.hidden) { box.innerHTML = ''; return; }
      const games = begun(), found = foundRows(games), rows = searchRows(new Set(found.flatMap(r => r.ids)), games), again = cancelledRows(games);
      const max = opt.max || Infinity;
      const foundHtml = found.slice(0, max).map(r => `<div class="q-row found${r.mine ? ' mine' : ''}"><div class="q-who">` +
        cardLines(r.players, true) +
        `</div><div class="q-side"><span class="q-found">Game found</span><span class="q-tag">${esc([r.map, r.team ? 'Team game' : '1v1', r.ladder].filter(Boolean).join(' · '))}</span></div></div>`).join('');
      const againHtml = again.slice(0, Math.max(0, max - found.length)).map(r => `<div class="q-row cancelled${r.mine ? ' mine' : ''}"><div class="q-who">` +
        cardLines(r.players, true) +
        `</div><div class="q-side"><span class="q-tag">Game cancelled</span><span class="q-time" data-since="${new Date(r.at).toISOString()}" title="Time since the game was cancelled">${waited(new Date(r.at).toISOString())}</span><span class="q-tag">May be searching</span></div></div>`).join('');
      const searchHtml = rows.slice(0, Math.max(0, max - found.length - again.length)).map(r => `<div class="q-row${r.party ? ' party' : ''}${r.mine ? ' mine' : r.near ? ' near' : ''}"><div class="q-who">` +
        cardLines(r.players) +
        `</div><div class="q-side"><span class="q-time" data-since="${esc(r.since)}" title="Time in the queue">${waited(r.since)}</span>${r.party ? '<span class="q-tag">Team search</span>' : ''}</div></div>`).join('');
      box.innerHTML = `<div class="q-title">In queue now${live ? ` (${rows.length})` : ''}</div><div class="q-note">${esc(opt.note())}</div>` + (
        !live ? '<div class="q-empty">Connecting to the queue…</div>'
        : !rows.length && !found.length && !again.length ? `<div class="q-empty">${esc(opt.empty())}</div>`
        : `<div class="q-list">${foundHtml}${againHtml}${searchHtml}</div>`);
      if (window.tagImposters) window.tagImposters(box);
    }

    styles();
    box.classList.add('q-box'); box.hidden = true;
    setInterval(() => box.querySelectorAll('[data-since]').forEach(t => { t.textContent = waited(t.dataset.since); }), 1000);
    document.addEventListener('visibilitychange', () => { if (document.hidden) { close(); entries.clear(); } else if (enabled) connect(); });
    return {
      set(on) { if (on !== enabled) { enabled = on; if (on) connect(); else { close(); entries.clear(); draw(); } } else this.refresh(); },
      // call after the list of players or the filters change
      refresh() { if (enabled && want() !== asked) connect(); else draw(); },
    };
  }
  window.QueueList = { create, ratingText };
})();
