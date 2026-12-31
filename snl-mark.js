// Marks players signed up for the Saturday Night Live challenge (snl.html) on pages that list live games and the queue.
// The mark shows from 3 hours before the night starts until it ends; ?snl=1 on the page shows it any time, to check it.
(function () {
  const WORKER = 'https://aoe2-quiz-scores.robbyho.workers.dev';
  const EARLY = 3 * 36e5;
  const preview = /[?&]snl=1/.test(location.search);
  let ids = new Set(), key = '';
  const watchers = [];

  const style = document.createElement('style');
  style.textContent = `.snlm{display:inline-block;margin-left:5px;padding:0 5px;border-radius:4px;background:#fbbf24;color:#1a1204;font:800 9px/15px system-ui,sans-serif;letter-spacing:.05em;text-decoration:none;text-transform:none;vertical-align:middle;white-space:nowrap;flex:none}
a.snlm:hover{color:#1a1204;filter:brightness(1.1)}`;
  document.head.appendChild(style);

  async function poll() {
    if (document.hidden) return;
    let d; try { d = await fetch(WORKER + '/snl', { cache: 'no-store', signal: AbortSignal.timeout(15000) }).then(r => r.ok ? r.json() : null); } catch (e) { return; }
    if (!d) return;
    const on = preview || (Date.now() >= Date.parse(d.start) - EARLY && Date.now() < Date.parse(d.end));
    const next = on ? (d.players || []).map(p => Number(p.id)) : [];
    const k = next.slice().sort().join();
    if (k === key) return;
    key = k; ids = new Set(next); watchers.forEach(f => f());
  }
  poll(); setInterval(poll, 60000);
  document.addEventListener('visibilitychange', poll);

  window.SnlMark = {
    watch(fn) { watchers.push(fn); },   // called when the set of marked players changes
    html(id) { return ids.has(Number(id)) ? '<a class="snlm" href="snl.html" title="Taking part in tonight\'s SNL challenge">SNL</a>' : ''; },
  };
})();
