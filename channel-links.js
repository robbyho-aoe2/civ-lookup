// Players' Twitch and YouTube links: the ones added by hand or listed publicly (channel-links.json), plus the ones players
// verified themselves with Discord (the worker's /links). Also offers the "Verify this is you" link on player pages.
(function () {
  const WORKER = 'https://aoe2-quiz-scores.robbyho.workers.dev';
  const VERIFY = 'https://match.aoe2autoscout.com/verify?pid=';
  const players = {};
  let canVerify = false;
  const json = u => fetch(u, { signal: AbortSignal.timeout(15000) }).then(r => r.ok ? r.json() : null).catch(() => null);
  const twOk = s => /^[A-Za-z0-9_]{2,30}$/.test(s || '');
  const ytOk = s => /^https:\/\/(www\.)?youtube\.com\/[A-Za-z0-9_@.\/-]+$/.test(s || '');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const style = document.createElement('style');
  style.textContent = `.chl{display:inline-flex;gap:4px;margin-left:5px;vertical-align:middle;flex:none}
.chl a{display:inline-flex;align-items:center;justify-content:center;gap:5px;color:#fff;border-radius:4px;width:17px;height:15px;text-decoration:none}
.chl a.tw{background:#772ce8}.chl a.yt{background:#c4302b}.chl svg{width:10px;height:10px;fill:#fff}
.chl a.live{width:auto;padding:0 4px;gap:3px;background:#d92d20}.chl a b{font:800 9px/1 var(--font-body,system-ui),sans-serif;letter-spacing:.05em}
.cstream{margin:0 0 12px}.cstream .cs-h{font:800 11px var(--font-body,system-ui),sans-serif;letter-spacing:.08em;text-transform:uppercase;color:#f87171;margin-bottom:6px}
.cstream .cs-row{display:flex;flex-wrap:wrap;gap:6px}.cstream a{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--border2,#362E24);border-radius:8px;background:var(--surf2,#1F1A15);padding:6px 10px;color:var(--text,#EDE8DD);font:700 12px var(--font-body,system-ui),sans-serif;text-decoration:none}
.cstream .cs-i{display:inline-flex;align-items:center;justify-content:center;width:17px;height:15px;border-radius:4px;background:#772ce8}.cstream .cs-i.yt{background:#c4302b}.cstream .cs-i svg{width:10px;height:10px;fill:#fff}.cstream small{color:var(--text2,#8F8578);font-weight:600}
.chl.big a{width:auto;height:auto;padding:4px 10px;font:700 12px var(--font-body,system-ui),sans-serif;border-radius:6px}.chl.big{margin:2px 0 8px;gap:6px;display:inline-flex;flex-wrap:wrap;justify-content:center;align-items:center}
.chl.big a.dc{background:#4752c4}
.chl.big a.vf{background:none;padding:2px 4px;font-size:11px;font-weight:600;color:var(--text3,#5C544A)}.chl.big a.vf:hover{color:var(--text2,#8F8578)}`;
  document.head.appendChild(style);

  const ICON = {
    tw: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.3 2 3 5.4v13.9h4.7V22h2.6l2.6-2.7h3.8L22 14V2H4.3zm15.9 11.1-3 3h-4.7l-2.6 2.6v-2.6H6V3.9h14.2v9.2zM17.3 7.3v5.2h-1.8V7.3h1.8zm-4.8 0v5.2h-1.8V7.3h1.8z"/></svg>',
    yt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
  };
  let live = {}, liveKey = '';   // who is streaming right now (the worker's /live)
  const watchers = [], strips = [];   // strips redraw on every look, so their viewer counts stay current
  const link = (p, kind, big, name, now) => {
    let url = kind === 'tw' ? (twOk(p.tw) ? 'https://www.twitch.tv/' + p.tw : '') : (ytOk(p.yt) ? p.yt : '');
    if (!url) return '';
    if (now && kind === 'yt' && /^[A-Za-z0-9_-]{11}$/.test(now.id || '')) url = 'https://www.youtube.com/watch?v=' + now.id;   // straight to the stream
    const label = kind === 'tw' ? 'Twitch' : 'YouTube';
    const title = (name ? name + (now ? ' is live on ' : ' on ') : now ? 'Live on ' : '') + label + (now && now.viewers ? ` (${Number(now.viewers)} watching)` : '');
    return `<a class="${kind}${now ? ' live' : ''}" href="${esc(url)}" target="_blank" rel="noopener" title="${esc(title)}" aria-label="${esc(title)}">${ICON[kind]}${big ? label : ''}${now ? '<b>LIVE</b>' : ''}</a>`;
  };
  const links = (pid, p, big, name) => { const n = live[pid] || {}; return link(p, 'tw', big, name, n.tw) + link(p, 'yt', big, name, n.yt); };

  // looked up once a minute or so while the page is on screen; pages redraw only when someone starts or stops
  async function poll() {
    if (document.hidden) return;
    const d = await json(WORKER + '/live'); if (!d) return;
    live = d.live || {};
    const key = Object.entries(live).map(([pid, v]) => pid + (v.tw ? 't' : '') + (v.yt ? v.yt.id : '')).sort().join();
    if (key !== liveKey) { liveKey = key; watchers.forEach(f => f()); }
    strips.forEach(f => (window.keepPlace || (g => g()))(f));
  }

  const ready = Promise.all([json('channel-links.json?v=' + new Date().toISOString().slice(0, 13)), json(WORKER + '/links')]).then(([listed, verified]) => {
    Object.assign(players, (listed && listed.players) || {});
    if (!verified) return;
    canVerify = verified.on && (verified.public || /[?&]verify=1/.test(location.search));
    for (const [pid, v] of Object.entries(verified.links || {})) players[pid] = { tw: v.tw || (players[pid] || {}).tw, yt: v.yt || (players[pid] || {}).yt, dc: v.dc, dcid: v.dcid, verified: true };
  });

  ready.then(() => { poll(); setInterval(poll, 75000); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ready.then(poll); });

  window.ChannelLinks = {
    ready,
    watch(fn) { watchers.push(fn); },   // called when someone starts or stops streaming
    // the "Streaming now" row: one button per live stream, most watched first. Returns a function that redraws it.
    strip(el, nameOf) {
      let was = '';
      const paint = () => {
        const list = [];
        for (const [pid, n] of Object.entries(live)) for (const kind of ['tw', 'yt']) {
          const p = players[pid] || {}, now = n[kind]; if (!now) continue;
          const url = kind === 'tw' ? (twOk(p.tw) ? 'https://www.twitch.tv/' + p.tw : '') : (/^[A-Za-z0-9_-]{11}$/.test(now.id || '') ? 'https://www.youtube.com/watch?v=' + now.id : '');
          if (url) list.push({ kind, url, viewers: Number(now.viewers) || 0, name: (nameOf && nameOf(pid)) || now.name || p.tw || 'A player' });
        }
        list.sort((a, b) => b.viewers - a.viewers);
        const html = list.length ? '<div class="cstream"><div class="cs-h">\u25cf Streaming now</div><div class="cs-row">' + list.map(s =>
          `<a href="${esc(s.url)}" target="_blank" rel="noopener"><span class="cs-i ${s.kind}">${ICON[s.kind]}</span>${esc(s.name)}${s.viewers ? `<small>${s.viewers} watching</small>` : ''}</a>`).join('') + '</div></div>' : '';
        if (html !== was) { was = html; el.innerHTML = html; el.hidden = !html; }
      };
      strips.push(paint); paint();
      return paint;
    },
    // small icons for a name in a list
    html(pid, name) {
      const p = players[pid]; if (!p) return '';
      const inner = links(pid, p, false, name);
      return inner ? `<span class="chl">${inner}</span>` : '';
    },
    // labelled buttons under a player's name, with the verify link
    hero(el, pid, again) {
      if (!el) return;
      if (!again) watchers.push(() => this.hero(el, pid, true));
      const p = players[pid] || {};
      // their Discord name opens their profile, where Add Friend is
      const dc = /^[a-z0-9._]{2,32}$/i.test(p.dc || '') && /^\d{15,22}$/.test(p.dcid || '') ? `<a class="dc" href="https://discord.com/users/${p.dcid}" target="_blank" rel="noopener" title="Open their Discord profile">Discord: ${esc(p.dc)}</a>` : '';
      const inner = links(pid, p, true) + dc + '';
      // a small pencil beside the links, or a few words when there are none yet
      const edit = canVerify ? `<a class="vf" href="${VERIFY}${Number(pid)}" title="Is this you? Add or edit your links" aria-label="Is this you? Add or edit your links">${inner ? '✎' : '✎ Add links'}</a>` : '';
      el.innerHTML = inner || edit ? `<div class="chl big">${inner}${edit}</div>` : '';
    },
  };
})();
