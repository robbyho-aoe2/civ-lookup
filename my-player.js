// "Set my player": one saved player and follow list for the whole site (the same ones the player pages, the app's start
// page and Console Live already use), plus follow suggestions from recent games.
(function () {
  const API = 'https://data.aoe2companion.com/api';
  const START = 'autoscout-start-2', CL_ME = 'autoscout-cl-me', FOLLOW = 'autoscout-follow-1', SKIP = 'autoscout-mp-skip', MAX = 20;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const write = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const consoleOn = () => !!(window.SiteMode && window.SiteMode.console);
  const ladders = () => consoleOn() ? { one: 'rm_1v1_console', team: 'rm_team_console' } : { one: 'rm_1v1', team: 'rm_team' };
  const get = async u => { const r = await fetch(API + u, { signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };

  function me() {
    const m = (read(START, {}) || {}).me || read(CL_ME, null);
    return m && Number(m.id) ? { id: Number(m.id), name: m.name || String(m.id) } : null;
  }
  function setMe(p) {
    const s = read(START, {}) || {};
    if (p) s.me = { id: String(p.id), name: p.name };
    else { delete s.me; if (s.page === 'me') s.page = 'consolelive'; }
    write(START, s); write(CL_ME, null);     // Console Live then picks the same player up
  }
  const follows = () => { const v = read(FOLLOW, []); return Array.isArray(v) ? v.filter(f => f && Number(f.id)).map(f => ({ id: Number(f.id), name: f.name || String(f.id) })) : []; };
  function toggleFollow(id, name) {
    const list = follows(), had = list.some(f => f.id === id);
    if (!had && list.length >= MAX) return false;
    write(FOLLOW, had ? list.filter(f => f.id !== id) : list.concat({ id, name }));
    return true;
  }

  const profiles = new Map();
  function profile(id) {
    const key = id + (consoleOn() ? 'c' : '');
    if (!profiles.has(key)) profiles.set(key, get(`/profiles/${id}?language=en`).then(p => {
      const L = ladders(), of = lb => (p.leaderboards || []).find(l => l.leaderboardId === lb) || null;
      return { name: p.name, one: of(L.one), team: of(L.team) };
    }).catch(e => { profiles.delete(key); throw e; }));
    return profiles.get(key);
  }
  // who you play with and against, from your last 200 games
  async function suggestions(id) {
    const pages = await Promise.all([1, 2].map(n => get(`/matches?profile_ids=${id}&page=${n}&per_page=100&language=en`)));
    const mates = new Map(), foes = new Map(); let games = 0;
    pages.flatMap(p => p.matches || []).forEach(m => {
      const mine = m.teams.find(t => t.players.some(p => p.profileId === id)); if (!mine) return;
      const self = mine.players.find(p => p.profileId === id); games++;
      m.teams.forEach(t => t.players.forEach(p => {
        if (p.profileId === id || !(p.profileId > 0)) return;
        const map = t === mine ? mates : foes, x = map.get(p.profileId) || { id: p.profileId, name: p.name, n: 0, w: 0, l: 0 };
        x.n++; if (self.won === true) x.w++; if (self.won === false) x.l++; map.set(p.profileId, x);
      }));
    });
    const top = m => [...m.values()].filter(x => x.n > 1).sort((a, b) => b.n - a.n).slice(0, 8);
    return { games, mates: top(mates), foes: top(foes) };
  }

  function styles() {
    if (document.getElementById('mp-css')) return;
    const s = document.createElement('style'); s.id = 'mp-css';
    s.textContent = `.mp-card{background:#17130F;border:1px solid #241F1A;border-radius:12px;padding:16px;margin:0 0 14px;color:#EDE8DD;font-family:system-ui,-apple-system,sans-serif;text-align:left}
.mp-card h2{font:700 17px system-ui,-apple-system,sans-serif;margin:0 0 4px;color:#EDE8DD;letter-spacing:0}.mp-card h3{font:700 11px system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:#8F8578;margin:0 0 6px}
.mp-sub{font-size:13px;color:#8F8578;margin:0 0 12px}.mp-input{width:100%;height:44px;background:#100E0C;border:1px solid #362E24;border-radius:9px;padding:0 14px;color:#EDE8DD;font:inherit;font-size:16px;outline:none;box-sizing:border-box}.mp-input:focus{border-color:#3F9B72}
.mp-btn{background:rgba(63,155,114,.12);border:1px solid #3F9B72;color:#5FB88C;border-radius:8px;padding:6px 12px;font:700 12px system-ui,sans-serif;cursor:pointer;white-space:nowrap;text-decoration:none;display:inline-block}.mp-btn.on{background:#3F9B72;color:#08130d}
.mp-link{background:none;border:0;color:#8F8578;text-decoration:underline;font:13px system-ui,sans-serif;cursor:pointer;padding:0;margin-top:10px}
.mp-row{display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid #241F1A;font-size:14px}.mp-row .mp-nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.mp-row small{color:#8F8578;font-size:12px;white-space:nowrap}.mp-row a{color:#EDE8DD;text-decoration:none}.mp-row a:hover{color:#5FB88C}
.mp-me{display:flex;flex-wrap:wrap;gap:10px 24px;align-items:center}.mp-name{font-size:20px;font-weight:800;overflow-wrap:anywhere}.mp-stat b{display:block;font-size:17px}.mp-stat span{font-size:10px;color:#8F8578;text-transform:uppercase;letter-spacing:.06em}
.mp-acts{display:flex;gap:8px;flex-wrap:wrap;margin-left:auto;align-items:center}.mp-cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px;margin-top:14px}
@media(max-width:720px){.mp-cols{grid-template-columns:minmax(0,1fr)}.mp-acts{margin-left:0}.mp-row{flex-wrap:wrap}.mp-row .mp-nm{flex-basis:100%}.mp-row small{flex:1}}`;
    document.head.appendChild(s);
  }

  // box: where to draw. onChange() runs after the player or the follow list changes.
  function mount(box, { onChange } = {}) {
    styles();
    let open = false, sugg = null, ticket = 0;
    const changed = () => onChange && onChange();
    function render() {
      const p = me(), n = ++ticket;
      if (!p && read(SKIP, false)) {
        box.innerHTML = '<div style="margin:0 0 12px;text-align:right"><button class="mp-btn" data-a="unskip">👤 Set my player</button></div>';
        box.querySelector('[data-a="unskip"]').onclick = () => { write(SKIP, null); render(); };
        return;
      }
      if (!p) return search(n);
      card(p, n);
    }
    function search(n) {
      box.innerHTML = `<div class="mp-card"><h2>Set my player</h2><p class="mp-sub">Search your in-game name to see games at your level and the people you play with.</p>
        <input class="mp-input" type="search" placeholder="Your in-game name" autocomplete="off"><div class="mp-hits"></div><button class="mp-link">Continue without it</button></div>`;
      const input = box.querySelector('input'), hits = box.querySelector('.mp-hits');
      box.querySelector('.mp-link').onclick = () => { write(SKIP, true); render(); };
      let timer, seq = 0;
      input.oninput = () => {
        clearTimeout(timer); const q = input.value.trim(), k = ++seq;
        if (q.length < 2) { hits.innerHTML = ''; return; }
        timer = setTimeout(async () => {
          try {
            const list = ((await get('/profiles?search=' + encodeURIComponent(q) + '&page=1')).profiles || []).slice(0, 7);
            if (k !== seq || n !== ticket) return;
            hits.innerHTML = list.map((x, i) => `<div class="mp-row"><span class="mp-nm"><b>${esc(x.name)}</b></span><small>${esc(x.countryName || '')}${x.countryName ? ' · ' : ''}${esc(x.platformName || '')} · ${(+x.games || 0).toLocaleString()} games</small><button class="mp-btn" data-i="${i}">This is me</button></div>`).join('') || '<div class="mp-row">No player by that name.</div>';
            hits.querySelectorAll('button').forEach(b => b.onclick = () => { const x = list[b.dataset.i]; setMe({ id: x.profileId, name: x.name }); write(SKIP, null); open = true; sugg = null; render(); changed(); });
          } catch (e) { if (k === seq) hits.innerHTML = '<div class="mp-row">Search failed. Try again.</div>'; }
        }, 300);
      };
    }
    function card(p, n) {
      box.innerHTML = `<div class="mp-card"><div class="mp-me"><div class="mp-name">${esc(p.name)}</div><div class="mp-stats" style="display:contents"></div>
        <div class="mp-acts"><button class="mp-btn" data-a="find">${open ? 'Hide suggestions' : 'Find players to follow'}</button><a class="mp-btn" href="player.html?id=${p.id}">My player page</a><button class="mp-link" style="margin:0" data-a="change">Change</button></div></div>
        <div class="mp-sugg"></div></div>`;
      box.querySelector('[data-a="change"]').onclick = () => { setMe(null); open = false; sugg = null; render(); changed(); };
      box.querySelector('[data-a="find"]').onclick = () => { open = !open; render(); };
      profile(p.id).then(r => {
        if (n !== ticket) return;
        const stat = (v, l) => `<div class="mp-stat"><b>${v}</b><span>${l}</span></div>`;
        box.querySelector('.mp-stats').innerHTML = stat(r.one?.rating ?? '—', '1v1 rating') + stat(r.one?.rank ? '#' + r.one.rank.toLocaleString() : '—', '1v1 rank') + stat(r.team?.rating ?? '—', 'Team rating');
      }).catch(() => {});
      if (open) suggest(p, n);
    }
    async function suggest(p, n) {
      const el = box.querySelector('.mp-sugg');
      if (!sugg || sugg.id !== p.id) {
        el.innerHTML = '<p class="mp-sub" style="margin:12px 0 0">Reading your recent games…</p>';
        try { sugg = Object.assign(await suggestions(p.id), { id: p.id }); } catch (e) { if (n === ticket) el.innerHTML = '<p class="mp-sub" style="margin:12px 0 0">Could not read your games. Try again.</p>'; return; }
        if (n !== ticket) return;
      }
      draw(el);
    }
    function draw(el, note) {
      const on = new Set(follows().map(f => f.id));
      const list = (rows, together) => rows.map(x => `<div class="mp-row"><span class="mp-nm"><a href="player.html?id=${x.id}">${esc(x.name)}</a></span><small>${x.n} games · ${x.w}–${x.l} ${together ? 'together' : 'for you'}</small><button class="mp-btn ${on.has(x.id) ? 'on' : ''}" data-id="${x.id}" data-name="${esc(x.name)}">${on.has(x.id) ? '✓ Following' : 'Follow'}</button></div>`).join('') || '<div class="mp-row">Nobody more than once yet.</div>';
      el.innerHTML = `<p class="mp-sub" style="margin:14px 0 0">From your last ${sugg.games} games. Following ${on.size} of ${MAX}.${note ? ' <b>' + note + '</b>' : ''}</p>
        <div class="mp-cols"><div><h3>Most played teammates</h3>${list(sugg.mates, true)}</div><div><h3>Most played opponents</h3>${list(sugg.foes, false)}</div></div>`;
      el.querySelectorAll('button[data-id]').forEach(b => b.onclick = () => {
        const ok = toggleFollow(Number(b.dataset.id), b.dataset.name);
        draw(el, ok ? '' : 'Your list is full. Unfollow someone first.'); if (ok) changed();
      });
    }
    render();
    return { render };
  }
  window.MyPlayer = { me, setMe, follows, toggleFollow, profile, ladders, mount };
})();
