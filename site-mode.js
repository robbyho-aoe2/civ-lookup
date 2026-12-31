// The view for everyone, with console as an opt-in. Still a preview: nothing changes for a visitor until they open
// a page with ?new=1 (?new=0 goes back). Include right after the page tabs.
(function () {
  // Every page's foot carries the fan content notice Microsoft asks for, and the privacy link
  document.addEventListener('DOMContentLoaded', () => {
    const foot = document.querySelector('.footer') || document.querySelector('.wrap') || document.body;
    foot.insertAdjacentHTML('beforeend', '<div class="legal" style="margin:12px auto 0;max-width:70ch;font-size:11px;line-height:1.6;text-align:center;opacity:.7">Age of Empires II © Microsoft Corporation. AoE2 Auto Scout was created under Microsoft\'s <a href="https://www.xbox.com/en-US/developers/rules" target="_blank" rel="noopener" style="color:inherit">Game Content Usage Rules</a> using assets from Age of Empires II, and it is not endorsed by or affiliated with Microsoft.<br><a href="privacy.html" style="color:inherit">Privacy</a></div>');
  });
  const qs = new URLSearchParams(location.search);
  const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} };
  if (qs.get('new') === '1') set('as-preview', '1');
  if (qs.get('new') === '0') set('as-preview', null);
  if (get('as-preview') !== '1') { window.SiteMode = { preview: false, console: true }; return; }

  const page = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '') + '.html';
  if (qs.get('console') === '1' || qs.get('console') === '0') set('as-console', qs.get('console'));
  let on = get('as-console');
  // No choice made yet: console mode for people already using Console Live, and for anyone who opens it. That is judged
  // once, on the first visit: following someone later writes to the same list Console Live uses.
  if (on == null) {
    const newcomer = get('as-console-auto') === '0';
    on = page === 'console-live.html' || (!newcomer && ['autoscout-cl-1', 'autoscout-cl-me', 'autoscout-follow-1'].some(k => get(k) != null)) ? '1' : '0';
    set(on === '1' ? 'as-console' : 'as-console-auto', on);
  }
  const consoleOn = on === '1';
  window.SiteMode = { preview: true, console: consoleOn };
  // Console Live is console mode's live page, so Live Games hands over to it
  if (consoleOn && page === 'live-games.html') { location.replace('console-live.html'); return; }

  const nav = document.querySelector('.page-tabs'); if (!nav) return;
  // Live Games is the everyone view's live page
  if (!consoleOn) {
    const home = nav.querySelector('a[href="index.html"]');
    if (home && !nav.querySelector('a[href="live-games.html"]')) home.insertAdjacentHTML('afterend', `<a href="live-games.html"${page === 'live-games.html' ? ' class="on"' : ''}>🔴 Live Games</a>`);
  }
  if (!consoleOn) {
    const consoleOnly = ['console-live.html', 'snl.html', 'clash.html', 'insights.html', 'ccl.html', 'podcast.html', 'investigations.html', 'archive.html'];
    nav.querySelectorAll('a').forEach(a => { const to = a.getAttribute('href'); if (consoleOnly.includes(to) && to !== page) a.remove(); });
    const board = nav.querySelector('a[href="leaderboard.html"]'), quiz = nav.querySelector('a[href="quiz.html"]');
    if (board && quiz) nav.insertBefore(board, quiz);
  }
  const style = document.createElement('style');
  style.textContent = '.sm-bar{display:flex;justify-content:flex-end;align-items:center;gap:14px;margin:8px 0 2px;font:600 12px system-ui,sans-serif;color:#8F8578}'
    + '.sm-bar a{color:#8F8578}.sm-sw{display:flex;align-items:center;gap:8px;background:none;border:0;color:inherit;font:inherit;cursor:pointer;padding:4px 0}'
    + '.sm-sw i{width:34px;height:19px;border-radius:19px;background:#362E24;position:relative}.sm-sw i::after{content:"";position:absolute;width:13px;height:13px;left:3px;top:3px;border-radius:50%;background:#EDE8DD}'
    + '.sm-sw[aria-checked="true"]{color:#5FB88C}.sm-sw[aria-checked="true"] i{background:#3F9B72}.sm-sw[aria-checked="true"] i::after{left:18px}';
  document.head.appendChild(style);
  const bar = document.createElement('div'); bar.className = 'sm-bar';
  bar.innerHTML = `<span>Preview · <a href="?new=0">leave</a></span><button class="sm-sw" type="button" role="switch" aria-checked="${consoleOn}"><i></i>Console mode</button>`;
  nav.parentNode.insertBefore(bar, nav);
  bar.querySelector('button').onclick = () => {
    set('as-console', consoleOn ? '0' : '1');
    // The two live pages swap with the mode; every other page stays where it is
    const u = new URL(consoleOn && page === 'console-live.html' ? 'live-games.html' : location.href, location.href); u.searchParams.delete('console'); u.searchParams.delete('new');
    location.replace(u.href);
  };
})();
