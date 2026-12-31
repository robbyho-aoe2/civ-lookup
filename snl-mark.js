// The Saturday Night Live challenge (snl.html) on other pages: a sign-up strip listing who is being tracked, and a tag
// beside those players in live games and the queue. Both go away once the challenge night is over.
(function () {
  const WORKER = 'https://aoe2-quiz-scores.robbyho.workers.dev';
  const CHALLENGE = '2027-01-02', TITLE = 'The Forgotten Four';   // the night being run: change both for the next challenge
  const SHOWN = 30;   // most names listed in the strip
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let ids = new Set(), key = '', players = null;   // null until the list has been read, and after the night
  const watchers = [], strips = [];

  const style = document.createElement('style');
  style.textContent = `.snlm{display:inline-block;margin-left:5px;padding:0 5px;border-radius:4px;background:#fbbf24;color:#1a1204;font:800 9px/15px system-ui,sans-serif;letter-spacing:.05em;text-decoration:none;text-transform:none;vertical-align:middle;white-space:nowrap;flex:none}
a.snlm:hover{color:#1a1204;filter:brightness(1.1)}
.snls{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;margin:0 0 18px;padding:12px 16px;background:#1F1A15;border:1px solid #fbbf24;border-radius:12px;text-align:left}
.snls-t{flex:1 1 220px;min-width:0;font-size:12.5px;color:#8F8578;line-height:1.7}.snls-t b{display:block;font-size:14px;color:#EDE8DD}
.snls-t a{color:#EDE8DD;text-decoration:none;font-weight:600}.snls-t a:hover{color:#4ade80}
a.snls-b{flex:none;padding:9px 18px;border-radius:24px;background:#fbbf24;color:#1a1204;font-weight:800;font-size:13px;text-decoration:none}a.snls-b:hover{filter:brightness(1.1)}`;
  document.head.appendChild(style);

  function paint(s) {
    let html = '';
    if (players) {
      const day = new Date(CHALLENGE + 'T12:00:00').toLocaleDateString([], { month: 'short', day: 'numeric' });
      const names = players.slice(0, SHOWN).map(p => `<a href="player.html?id=${Number(p.id)}">${esc(p.name)}</a>`).join(', ');
      const more = players.length > SHOWN ? ` and <a href="snl.html">${players.length - SHOWN} more</a>` : '';
      html = `<div class="snls"><div class="snls-t"><b>\u{1F319} SNL, Saturday ${day}: ${TITLE}</b>${players.length ? `Being tracked (${players.length}): ${names}${more}` : 'Nobody is signed up yet.'}</div><a class="snls-b" href="snl.html">Sign up</a></div>`;
    }
    if (html === s.was) return;
    s.was = html; s.el.innerHTML = html; s.el.hidden = !html;
  }

  async function poll() {
    if (document.hidden) return;
    let d; try { d = await fetch(WORKER + '/snl', { cache: 'no-store', signal: AbortSignal.timeout(15000) }).then(r => r.ok ? r.json() : null); } catch (e) { return; }
    if (!d) return;
    players = d.night === CHALLENGE ? d.players || [] : null;   // the worker moves to next Saturday once the night ends
    strips.forEach(s => (window.keepPlace || (g => g()))(() => paint(s)));
    const next = (players || []).map(p => Number(p.id)), k = next.slice().sort().join();
    if (k === key) return;
    key = k; ids = new Set(next); watchers.forEach(f => f());
  }
  poll(); setInterval(poll, 60000);
  document.addEventListener('visibilitychange', poll);

  window.SnlMark = {
    watch(fn) { watchers.push(fn); },   // called when the set of marked players changes
    strip(el) { if (!el) return; const s = { el, was: '' }; strips.push(s); paint(s); },
    html(id) { return ids.has(Number(id)) ? '<a class="snlm" href="snl.html" title="Signed up for Saturday\'s SNL challenge">SNL</a>' : ''; },
  };
})();
