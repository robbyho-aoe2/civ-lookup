// Registers the service worker, adds an "Install the app" link to the footer (browser only) and, inside the
// installed app, a "Start page: ... Change" line.
// Also exposes window.autoScoutStart, the saved "start page" choice used by launch.html and by the
// "Make this my player" button on player pages (localStorage key "autoscout-start-2").
(function () {
  var KEY = 'autoscout-start-2';
  function load() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null') || {}; } catch (e) { return {}; }
  }
  function save(v) {
    try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) {}
  }
  window.autoScoutStart = {
    get: load,
    setMe: function (id, name) { var p = load(); p.me = { id: String(id), name: name || String(id) }; p.page = 'me'; save(p); },
    clearMe: function () { var p = load(); delete p.me; if (p.page === 'me') p.page = 'consolelive'; save(p); },
  };

  // Safety net for visitor counting: every page carries its own GoatCounter snippet, but if a page is ever
  // added without it, this loads the same counter (never twice, since it checks for an existing one first).
  if (!document.querySelector('script[data-goatcounter]') && !window.goatcounter) {
    var vc = document.createElement('script');          // count only real visitors: see visit-count.js
    vc.src = '/visit-count.js';
    vc.onload = function () {
      var gc = document.createElement('script');
      gc.async = true;
      gc.setAttribute('data-goatcounter', 'https://robbyho.goatcounter.com/count');
      gc.src = '//gc.zgo.at/count.js';
      document.head.appendChild(gc);
    };
    document.head.appendChild(vc);
  }

  // In the installed app on a phone, a link that asks for a new tab opens in a browser sheet with an address bar.
  // Keep the site's own pages inside the app; other sites still open outside it.
  document.addEventListener('click', function (e) {
    var installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
    if (!installed || !matchMedia('(pointer: coarse)').matches) return;
    var a = e.target && e.target.closest && e.target.closest('a[target="_blank"]');
    if (a && a.origin === location.origin && !a.hasAttribute('download')) a.target = '_self';
  }, true);

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    });
  }

  // On phones the menu is one scrolling row; start with the current page's tab in view.
  function showActiveTab() {
    var tabs = document.querySelector('.page-tabs'), on = tabs && tabs.querySelector('a.on');
    if (tabs && on && tabs.scrollWidth > tabs.clientWidth) tabs.scrollLeft = on.offsetLeft - (tabs.clientWidth - on.offsetWidth) / 2;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showActiveTab); else showActiveTab();

  var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

  // "← Back" bar. The installed app has no browser back button, so after tapping from one player to another (or from any page to the
  // next) there was no way to return, e.g. from an opponent back to your own profile. Shown when you arrived from another page on this
  // site (or, in the installed app, whenever there is somewhere to go back to). Sticks to the top while you scroll.
  function addBack() {
    if (/launch\.html$/.test(location.pathname) || document.querySelector('.as-back-bar')) return;
    var sameRef = false;
    try { sameRef = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch (e) {}
    var canGo = window.navigation && typeof window.navigation.canGoBack === 'boolean' ? window.navigation.canGoBack : history.length > 1;
    if (!(sameRef || (standalone && canGo))) return;
    var css = document.createElement('style');
    css.textContent = '.as-back-bar{position:sticky;top:0;z-index:40;margin:0 0 6px;padding:calc(6px + env(safe-area-inset-top,0px)) 0 8px;background:var(--bg,#100E0C);}' +
      '.as-back{display:inline-flex;align-items:center;gap:7px;min-height:36px;padding:6px 15px 6px 12px;font:600 14px system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--text,#EDE8DD);' +
      'background:var(--surf2,#1F1A15);border:1px solid var(--border2,#362E24);border-radius:999px;cursor:pointer;-webkit-tap-highlight-color:transparent;}' +
      '.as-back:hover,.as-back:focus-visible{border-color:var(--amberL,#5FB88C);color:var(--amberL,#5FB88C);outline:none;}.as-back span{font-size:17px;line-height:1;}';
    document.head.appendChild(css);
    var bar = document.createElement('div'); bar.className = 'as-back-bar';
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'as-back'; btn.setAttribute('aria-label', 'Back to the previous page');
    btn.innerHTML = '<span aria-hidden="true">\u2190</span> Back';
    btn.addEventListener('click', function () {
      if (canGo) history.back(); else location.href = sameRef ? document.referrer : 'index.html';   // a link opened in a new tab has no history to go back through
    });
    bar.appendChild(btn);
    var host = document.querySelector('.wrap') || document.body;
    host.insertBefore(bar, host.firstChild);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addBack); else addBack();

  function spot() {
    var footer = document.querySelector('.footer');
    if (footer) return footer;
    footer = document.createElement('div');
    footer.style.cssText = 'font-size:11px;text-align:center;margin:30px auto 20px;padding-top:16px;max-width:900px;color:#8F8578;';
    document.body.appendChild(footer);
    return footer;
  }

  // Inside the installed app only: show the current start page with a link to change it.
  if (standalone) {
    var NAMES = { home: 'Home', consolelive: 'Console Live', spotlight: 'Player Spotlight', insights: 'Console Insights', competitive: 'Nations Cup', clash: 'Clash of Continents', quiz: 'Quiz', archive: 'Archive',
      civ: 'Civ Insights', build: 'Build Order', investigations: 'Investigations' };
    var addStart = function () {
      var p = load();
      var name = p.page === 'me' && p.me && p.me.id ? 'My player (' + (p.me.name || p.me.id) + ')' : (p.page === 'home' && !p.explicit ? 'Console Live' : (NAMES[p.page] || 'Console Live'));
      var line = document.createElement('div');
      line.className = 'pwa-start-line';
      line.style.cssText = 'margin-top:8px;font-size:11px;';
      line.appendChild(document.createTextNode('Start page: '));
      var b = document.createElement('b');
      b.textContent = name;
      b.style.cssText = 'color:#EDE8DD;font-weight:600;';
      line.appendChild(b);
      line.appendChild(document.createTextNode(' · '));
      var a = document.createElement('a');
      a.href = 'launch.html?setup=1';
      a.textContent = 'Change';
      a.style.cssText = 'color:#5FB88C;font-weight:700;text-decoration:none;';
      line.appendChild(a);
      spot().appendChild(line);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', addStart); else addStart();
    return;
  }
  function addLine(node) {
    var line = document.createElement('div');
    line.className = 'pwa-install';
    line.style.cssText = 'margin-top:8px;font-size:11px;';
    line.appendChild(node);
    spot().appendChild(line);
    return line;
  }

  var deferred = null;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferred = e;
    var a = document.createElement('a');
    a.href = '#install';
    a.textContent = 'Install the app';
    a.style.cssText = 'color:#5FB88C;font-weight:700;text-decoration:none;';
    a.addEventListener('click', function (ev) {
      ev.preventDefault();
      if (!deferred) return;
      deferred.prompt();
      deferred.userChoice.finally(function () {
        deferred = null;
        var l = document.querySelector('.pwa-install');
        if (l) l.remove();
      });
    });
    addLine(a);
  });
  window.addEventListener('appinstalled', function () {
    var l = document.querySelector('.pwa-install');
    if (l) l.remove();
  });

  var ua = navigator.userAgent;
  var iOS = /iPad|iPhone|iPod/.test(ua) || (ua.indexOf('Mac') > -1 && navigator.maxTouchPoints > 1);
  if (iOS && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua)) {
    var s = document.createElement('span');
    s.textContent = 'Install the app: tap Share, then Add to Home Screen.';
    addLine(s);
  }
})();
