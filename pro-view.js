// "Pro view" on Live Games (PC, preview only for now): the top of the ladder with what each player is doing right now,
// next to their live games. Ratings and games come from AoE2 Companion, the queue from its live feed, and the verified
// ticks and stream links from pro-players.json.
(function () {
  const API = 'https://data.aoe2companion.com/api';
  const SOCKET = 'wss://socket.aoe2companion.com/listen?handler=queueing&profile_ids=';
  const TOP = 100, SHOW = matchMedia('(max-width:979px)').matches ? 15 : 40;   // fewer on a phone, so the live games are not far down
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const get = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
  const flag = cc => /^[a-z]{2}$/.test(cc || '') ? String.fromCodePoint(...[...cc].map(ch => 0x1F1E6 + ch.charCodeAt(0) - 97)) : '';
  const mmss = ms => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  const ago = t => { const m = Math.round((Date.now() - Date.parse(t)) / 60000); return m < 60 ? `${Math.max(1, m)} min ago` : m < 48 * 60 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };

  let box = null, team = false, only = 'all', more = false, on = false, run = 0;
  let players = [], games = new Map(), socials = null, queue = new Map(), ws = null, asked = '', loaded = false, failed = false;

  function styles() {
    if (document.getElementById('pro-css')) return;
    const s = document.createElement('style'); s.id = 'pro-css';
    s.textContent = `.pro{display:grid;gap:14px;text-align:left;font-size:13px}
@media (min-width:980px){.pro{grid-template-columns:minmax(0,3fr) minmax(0,2fr);align-items:start}}
.pro h3{font-family:var(--font-display);font-size:14px;color:var(--amberL);margin:0 0 8px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.pro-chips{display:flex;gap:6px}.pro-chips button{background:var(--surf);border:1px solid var(--border2);border-radius:14px;color:var(--text2);font:600 12px var(--font-body);padding:4px 10px;cursor:pointer}.pro-chips button.on{background:var(--amberBg);color:var(--amberL);border-color:var(--amber)}
.pro-list{border:1px solid var(--border2);border-radius:10px;overflow:hidden;background:var(--surf)}
.pro-row{display:grid;grid-template-columns:28px minmax(0,1.3fr) 44px minmax(0,1.4fr) 112px;gap:8px;align-items:center;padding:7px 10px;border-bottom:1px solid var(--border)}
.pro-row:last-child{border-bottom:0}.pro-row:hover{background:var(--surf2)}
.pro-rank{color:var(--text3);font:12px var(--font-mono);text-align:right}
.pro-name{display:flex;align-items:center;gap:6px;min-width:0;white-space:nowrap}.pro-name a{color:var(--text);font-weight:700;text-decoration:none;overflow:hidden;text-overflow:ellipsis}.pro-name a:hover{color:var(--amberL)}
.pro-tick{color:#60a5fa;font-size:11px;flex:none}
.pro-elo{font:12px var(--font-mono);text-align:right}
.pro-st{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--text3)}.pro-st a{color:var(--text);text-decoration:none}.pro-st a:hover{color:var(--amberL)}
.pro-st .live{color:#f87171}.pro-st .q{color:#fbbf24;font-weight:700}
.pro-links{display:flex;gap:6px;align-items:center;justify-content:flex-end}
.pro-links a{font:700 10px var(--font-body);text-decoration:none;border:1px solid var(--border2);border-radius:4px;padding:1px 5px;color:var(--text2)}.pro-links a.tw:hover{color:#a970ff;border-color:#a970ff}.pro-links a.yt:hover{color:#f87171;border-color:#f87171}
.pro-links button{background:none;border:0;color:var(--text3);font-size:15px;line-height:1;padding:0 2px;cursor:pointer}.pro-links button.on{color:#fbbf24}
.pro-more{display:block;width:100%;background:var(--surf2);border:0;color:var(--text2);font:600 12px var(--font-body);padding:8px;cursor:pointer}
.pro-games{display:grid;gap:8px}
.pro-game{border:1px solid var(--border2);border-radius:10px;background:var(--surf2);padding:9px 11px}
.pro-top{display:flex;justify-content:space-between;gap:8px;font-size:12px;color:var(--text2);margin-bottom:6px}.pro-top b{color:var(--text)}
.pro-p{display:flex;justify-content:space-between;gap:8px}.pro-p a{color:var(--text);text-decoration:none;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pro-p em{font-style:normal;color:var(--text2);white-space:nowrap;font-size:12px}
.pro-odds{display:flex;align-items:center;gap:7px;font:700 11px var(--font-body);color:var(--text2);margin:6px 0 2px}.pro-odds i{flex:1;height:6px;border-radius:6px;overflow:hidden;background:#3b6ea8}.pro-odds i b{display:block;height:100%;background:#b0524a}
.pro-acts{display:flex;gap:14px;padding-top:6px;font-size:12px;font-weight:700}.pro-acts a{color:var(--amberL);text-decoration:none}
.pro-note{color:var(--text3);font-size:11.5px;margin:6px 0 0;line-height:1.5}.pro-empty{color:var(--text2);padding:14px 10px}
@media (max-width:620px){.pro-row{grid-template-columns:minmax(0,1fr) 40px 112px;row-gap:2px;column-gap:8px}.pro-rank{display:none}.pro-name{grid-column:1;grid-row:1}.pro-elo{grid-column:2;grid-row:1}.pro-links{grid-column:3;grid-row:1/span 2}.pro-st{grid-column:1/span 2;grid-row:2;font-size:12px}}`;
    document.head.appendChild(s);
  }

  // the unfinished game each player is in, if any
  async function loadGames(ids) {
    const chunks = []; for (let i = 0; i < ids.length; i += 20) chunks.push(ids.slice(i, i + 20));
    const answers = await Promise.all(chunks.map(c => get(`${API}/matches?profile_ids=${c.join(',')}&page=1&per_page=40&language=en`).catch(() => null)));
    if (answers.every(a => a === null)) throw new Error('no answer');
    const found = new Map();
    answers.forEach(a => (a ? a.matches : []).forEach(m => {
      if (!m.finished && !m.abandoned && Date.now() - Date.parse(m.started) < 3 * 3600e3) found.set(m.matchId, m);
    }));
    return found;
  }

  async function refresh() {
    const n = ++run, lb = team ? 'rm_team' : 'rm_1v1';
    try {
      if (!socials) socials = await get('pro-players.json?v=' + new Date().toISOString().slice(0, 10)).then(d => d.players).catch(() => null);
      const board = await get(`${API}/leaderboards/${lb}?page=1&perPage=${TOP}`);
      const found = await loadGames(board.players.map(p => p.profileId));
      if (n !== run || !on) return;
      players = board.players; games = found; loaded = true; failed = false;
      listen(); draw();
    } catch (e) { if (n === run && on) { failed = true; draw(); } }
  }

  // who of these players is in the ranked queue
  function listen() {
    const want = players.map(p => p.profileId).join(',');
    if (ws && asked === want) return;
    close(); if (!want) return;
    asked = want; let w;
    try { w = new WebSocket(SOCKET + want); } catch (e) { return; }
    ws = w;
    w.onmessage = m => {
      let list; try { list = JSON.parse(m.data); } catch (e) { return; }
      if (!Array.isArray(list)) return;
      for (const e of list) {
        const d = e.data || {}; if (!d.id) continue;
        if (e.type === 'queueingRemoved') { queue.delete(d.id); continue; }
        const next = Object.assign({}, queue.get(d.id), d);
        if (next.status === 'queueing' || next.status === 'matched') queue.set(d.id, next); else queue.delete(d.id);
      }
      draw();
    };
    w.onclose = () => { if (ws === w) { ws = null; queue.clear(); } };
  }
  function close() { const w = ws; ws = null; asked = ''; queue.clear(); if (w) { try { w.close(); } catch (e) {} } }

  function status(p, inGame, waiting) {
    const m = inGame.get(p.profileId), q = waiting.get(p.profileId);
    if (q && q.status === 'matched') return { kind: 'queue', html: `<span class="q">Game found</span>${q.mapName ? ' · ' + esc(q.mapName) : ''}` };
    if (m) {
      const all = m.teams.flatMap(t => t.players), foe = all.length === 2 ? all.find(x => x.profileId !== p.profileId) : null;
      return { kind: 'game', html: `<span class="live">●</span> <a href="match.html?id=${Number(m.matchId)}">${esc(m.mapName || 'Game')} ${foe ? 'vs ' + esc(foe.name) : esc(m.teams.map(t => t.players.length).join('v'))}</a>` };
    }
    if (q) return { kind: 'queue', html: `<span class="q">In queue</span> <span data-since="${esc(q.queueingSince)}">${mmss(Date.now() - Date.parse(q.queueingSince))}</span>` };
    return { kind: 'idle', html: p.lastMatchTime ? 'Last game ' + ago(p.lastMatchTime) : '' };
  }

  function row(p, s, followed) {
    const [verified, tw, yt] = (socials && socials[p.profileId]) || [];
    return `<div class="pro-row"><span class="pro-rank">${p.rank || ''}</span>` +
      `<span class="pro-name"><span>${flag(p.country)}</span><a href="player.html?id=${Number(p.profileId)}">${esc(p.name)}</a>${verified ? '<span class="pro-tick" title="Verified on AoE2 Companion">✔</span>' : ''}</span>` +
      `<span class="pro-elo">${p.rating || ''}</span><span class="pro-st">${s.html}</span><span class="pro-links">` +
      (tw ? `<a class="tw" href="https://www.twitch.tv/${esc(tw)}" target="_blank" rel="noopener" title="${esc(p.name)} on Twitch">Twitch</a>` : '') +
      (yt ? `<a class="yt" href="${esc(yt)}" target="_blank" rel="noopener" title="${esc(p.name)} on YouTube">YT</a>` : '') +
      `<button type="button" data-id="${Number(p.profileId)}" data-name="${esc(p.name)}" class="${followed.has(p.profileId) ? 'on' : ''}" aria-label="Follow ${esc(p.name)}" title="Follow">★</button></span></div>`;
  }

  function card(m, ranks) {
    const mins = Math.max(0, Math.round((Date.now() - Date.parse(m.started)) / 60000));
    const ranked = m.leaderboardId === (team ? 'rm_team' : 'rm_1v1');   // the rank shown is from the ladder being viewed
    const line = p => `<div class="pro-p">${p.profileId > 0 ? `<a href="player.html?id=${Number(p.profileId)}">${esc(p.name)}</a>` : `<a>${esc(p.name || 'AI')}</a>`}<em>${esc(p.civName || '')}${p.rating ? ' · ' + p.rating : ''}${ranked && ranks.has(p.profileId) ? ' · #' + ranks.get(p.profileId) : ''}</em></div>`;
    // chance of winning from the two sides' average ratings alone (plain Elo)
    const avg = t => t.players.reduce((n, p) => n + (p.rating || 0), 0) / t.players.length;
    let odds = '';
    if (m.teams.length === 2 && m.teams.every(t => t.players.every(p => p.rating > 0))) {
      const a = Math.round(100 / (1 + Math.pow(10, (avg(m.teams[1]) - avg(m.teams[0])) / 400)));
      odds = `<div class="pro-odds" title="From the ratings alone"><span>${a}%</span><i><b style="width:${a}%"></b></i><span>${100 - a}%</span></div>`;
    }
    return `<div class="pro-game"><div class="pro-top"><span><b>${esc(m.mapName || '')}</b> · ${esc(m.teams.map(t => t.players.length).join('v'))}</span><span>${mins} min</span></div>` +
      m.teams.map(t => t.players.map(line).join('')).join(odds || '<div class="pro-odds">vs</div>') +
      `<div class="pro-acts"><a href="match.html?id=${Number(m.matchId)}">Match page</a><a href="aoe2de://1/${Number(m.matchId)}" title="Opens Age of Empires II to spectate this game">👁 Spectate</a></div></div>`;
  }

  function draw() {
    if (!on || !box) return;
    if (!loaded) { box.innerHTML = `<div class="${failed ? 'error' : 'loading'}">${failed ? 'Could not load the top players. It will try again in a minute.' : 'Loading the top players…'}</div>`; return; }
    const inGame = new Map(), waiting = new Map();
    for (const m of games.values()) for (const t of m.teams) for (const p of t.players) inGame.set(p.profileId, m);
    for (const q of queue.values()) for (const p of q.players || []) waiting.set(p.profileId, q);
    const followed = new Set((window.MyPlayer ? MyPlayer.follows() : []).map(f => f.id));
    const all = players.map(p => ({ p, s: status(p, inGame, waiting) }));
    const count = { game: all.filter(x => x.s.kind === 'game').length, queue: all.filter(x => x.s.kind === 'queue').length };
    const list = all.filter(x => only === 'all' || (only === 'active' && x.s.kind !== 'idle') || (only === 'stream' && socials && socials[x.p.profileId] && (socials[x.p.profileId][1] || socials[x.p.profileId][2])));
    const shown = more ? list : list.slice(0, SHOW);
    const ranks = new Map(players.map(p => [p.profileId, p.rank]));
    const live = [...games.values()].sort((a, b) => Math.max(...b.teams.flatMap(t => t.players.map(p => p.rating || 0))) - Math.max(...a.teams.flatMap(t => t.players.map(p => p.rating || 0))));
    const chip = (k, label) => `<button type="button" data-only="${k}" class="${only === k ? 'on' : ''}">${label}</button>`;
    box.innerHTML = `<div class="pro"><section><h3><span>Top ${TOP} ${team ? 'team' : '1v1'} · ${count.game} in game · ${count.queue} queuing</span><span class="pro-chips">${chip('all', 'All')}${chip('active', 'Active now')}${chip('stream', 'Streamers')}</span></h3>` +
      `<div class="pro-list">${shown.map(x => row(x.p, x.s, followed)).join('') || '<div class="pro-empty">Nobody here right now.</div>'}` +
      (list.length > SHOW ? `<button type="button" class="pro-more">${more ? 'Show fewer' : `Show all ${list.length}`}</button>` : '') + '</div>' +
      '<p class="pro-note">✔ verified on AoE2 Companion. Twitch and YouTube are links to the player\'s channel; this does not yet show who is live.</p></section>' +
      `<section><h3><span>Live games (${live.length})</span></h3><div class="pro-games">${live.map(m => card(m, ranks)).join('') || '<div class="pro-empty">No top players are in a game right now.</div>'}</div></section></div>`;
    if (window.tagImposters) window.tagImposters(box);
  }

  function click(e) {
    const c = e.target.closest('[data-only]'); if (c) { only = c.dataset.only; more = false; draw(); return; }
    if (e.target.closest('.pro-more')) { more = !more; draw(); return; }
    const f = e.target.closest('.pro-links button'); if (f && window.MyPlayer) { MyPlayer.toggleFollow(Number(f.dataset.id), f.dataset.name); draw(); }
  }

  let timer = null, tick = null;
  window.ProView = {
    // show in the given element, for the 1v1 or team ladder
    show(el, isTeam) {
      styles();
      if (box !== el) { box = el; box.addEventListener('click', click); }
      if (on && team === !!isTeam) return;
      if (team !== !!isTeam) { loaded = false; players = []; games = new Map(); close(); }
      on = true; team = !!isTeam; more = false; draw(); refresh();
      clearInterval(timer); clearInterval(tick);
      timer = setInterval(() => { if (!document.hidden) refresh(); }, 60000);
      tick = setInterval(() => box.querySelectorAll('[data-since]').forEach(t => { t.textContent = mmss(Date.now() - Date.parse(t.dataset.since)); }), 1000);
    },
    hide() { on = false; run++; close(); clearInterval(timer); clearInterval(tick); },
  };
})();
