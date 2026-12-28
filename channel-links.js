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
.chl.big a{width:auto;height:auto;padding:4px 10px;font:700 12px var(--font-body,system-ui),sans-serif;border-radius:6px}.chl.big{margin:2px 0 8px;gap:6px;display:inline-flex;flex-wrap:wrap;justify-content:center;align-items:center}
.chl.big a.dc{background:#4752c4}
.chl.big button{border:0;border-radius:6px;padding:4px 10px;background:#4752c4;color:#fff;font:700 12px var(--font-body,system-ui),sans-serif;cursor:pointer;user-select:text}
.chl.big a.vf{background:transparent;border:1px solid var(--border2,#362E24);color:var(--text2,#8F8578)}`;
  document.head.appendChild(style);

  const ICON = {
    tw: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.3 2 3 5.4v13.9h4.7V22h2.6l2.6-2.7h3.8L22 14V2H4.3zm15.9 11.1-3 3h-4.7l-2.6 2.6v-2.6H6V3.9h14.2v9.2zM17.3 7.3v5.2h-1.8V7.3h1.8zm-4.8 0v5.2h-1.8V7.3h1.8z"/></svg>',
    yt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>',
  };
  const link = (p, kind, big, name) => {
    const url = kind === 'tw' ? (twOk(p.tw) ? 'https://www.twitch.tv/' + p.tw : '') : (ytOk(p.yt) ? p.yt : '');
    if (!url) return '';
    const label = kind === 'tw' ? 'Twitch' : 'YouTube';
    return `<a class="${kind}" href="${esc(url)}" target="_blank" rel="noopener" title="${name ? esc(name) + ' on ' : ''}${label}" aria-label="${label}">${ICON[kind]}${big ? label : ''}</a>`;
  };

  const ready = Promise.all([json('channel-links.json?v=' + new Date().toISOString().slice(0, 13)), json(WORKER + '/links')]).then(([listed, verified]) => {
    Object.assign(players, (listed && listed.players) || {});
    if (!verified) return;
    canVerify = verified.on && (verified.public || /[?&]verify=1/.test(location.search));
    for (const [pid, v] of Object.entries(verified.links || {})) players[pid] = { tw: v.tw || (players[pid] || {}).tw, yt: v.yt || (players[pid] || {}).yt, dc: v.dc, dcid: v.dcid, verified: true };
  });

  window.ChannelLinks = {
    ready,
    // small icons for a name in a list
    html(pid, name) {
      const p = players[pid]; if (!p) return '';
      const inner = link(p, 'tw', false, name) + link(p, 'yt', false, name);
      return inner ? `<span class="chl">${inner}</span>` : '';
    },
    // labelled buttons under a player's name, with the verify link
    hero(el, pid) {
      if (!el) return;
      const p = players[pid] || {};
      // their name opens their Discord profile (where Add Friend is); the small button copies the name
      const named = /^[a-z0-9._]{2,32}$/i.test(p.dc || ''), id = /^\d{15,22}$/.test(p.dcid || '') ? p.dcid : '';
      const dc = !named ? '' : (id ? `<a class="dc" href="https://discord.com/users/${id}" target="_blank" rel="noopener" title="Open their Discord profile">Discord: ${esc(p.dc)}</a>` : '') +
        `<button type="button" data-dc="${esc(p.dc)}" data-label="${id ? 'Copy' : 'Discord: ' + esc(p.dc)}" title="Copy this Discord name">${id ? 'Copy' : 'Discord: ' + esc(p.dc)}</button>`;
      const inner = link(p, 'tw', true) + link(p, 'yt', true) + dc + (canVerify ? `<a class="vf" href="${VERIFY}${Number(pid)}">${p.verified ? 'Is this you? Edit links' : 'Is this you? Add your Twitch or YouTube'}</a>` : '');
      el.innerHTML = inner ? `<div class="chl big">${inner}</div>` : '';
      const copy = el.querySelector('button[data-dc]');
      if (copy) copy.onclick = () => navigator.clipboard.writeText(copy.dataset.dc).then(() => { copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = copy.dataset.label; }, 1500); }).catch(() => {});
    },
  };
})();
