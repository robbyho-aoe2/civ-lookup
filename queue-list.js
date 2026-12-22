// "In queue now": who is searching for a ranked match, from AoE2 Companion's live queue feed.
// Console Live lists console players; Live Games lists you and the players you follow.
(function () {
  const SOCKET = 'wss://socket.aoe2companion.com/listen?handler=queueing';
  const MAX_WAIT = 30 * 60000;                       // older entries are dropped, in case the message saying they left was missed
  const API = 'https://data.aoe2companion.com/api';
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
  // opt.player(player, party, lookUp): { text, icon, mine, near }. party: in a group, so it is a team search. lookUp() is the rating
  // line from the player's profile. opt.note(): line under the heading. opt.empty(): text when nobody is searching.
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
      if (e.type === 'queueingRemoved') { entries.delete(d.id); return; }
      const next = Object.assign({}, entries.get(d.id), d);
      if (next.status === 'queueing') entries.set(d.id, next); else entries.delete(d.id);
    }

    // team rating for a group, 1v1 for someone alone; console ladders for a console player, PC ladders otherwise
    function fromProfile(id, party) {
      const l = ladders(id, draw);
      if (!l) return '';
      const con = 'rm_1v1_console' in l || 'rm_team_console' in l;
      return ratingText(l[(party ? 'rm_team' : 'rm_1v1') + (con ? '_console' : '')], party);
    }
    function draw() {
      box.hidden = !enabled || !asked;
      if (box.hidden) { box.innerHTML = ''; return; }
      const rows = [...entries.values()]
        .filter(x => Date.now() - Date.parse(x.queueingSince) < MAX_WAIT && (x.players || []).some(p => opt.keep(p)))
        .map(x => { const party = x.players.length > 1, players = x.players.map(p => Object.assign({ id: p.profileId, name: p.name }, opt.player(p, party, () => fromProfile(p.profileId, party)))); return { since: x.queueingSince, party, players, mine: players.some(p => p.mine), near: players.some(p => p.near) }; })
        .sort((a, b) => b.mine - a.mine || b.near - a.near || Date.parse(a.since) - Date.parse(b.since));
      box.innerHTML = `<div class="q-title">In queue now${live ? ` (${rows.length})` : ''}</div><div class="q-note">${esc(opt.note())}</div>` + (
        !live ? '<div class="q-empty">Connecting to the queue…</div>'
        : !rows.length ? `<div class="q-empty">${esc(opt.empty())}</div>`
        : '<div class="q-list">' + rows.map(r => `<div class="q-row${r.mine ? ' mine' : r.near ? ' near' : ''}"><div class="q-who">` +
            r.players.map(p => `<div class="q-p">${p.icon || ''}<a href="player.html?id=${Number(p.id)}">${esc(p.name)}</a><em>${esc(p.text || '')}</em></div>`).join('') +
            `</div><div class="q-side"><span class="q-time" data-since="${esc(r.since)}" title="Time in the queue">${waited(r.since)}</span>${r.party ? '<span class="q-tag">Team search</span>' : ''}</div></div>`).join('') + '</div>');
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
