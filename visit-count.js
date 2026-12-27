// Count a visit (GoatCounter) only once the visitor moves, taps, types or turns the wheel. Scrapers flooded the site's
// figures and never do. Plain "scroll" is left out: some pages scroll themselves. Load this BEFORE count.js.
(function () {
  window.goatcounter = window.goatcounter || {};
  window.goatcounter.no_onload = true;
  const kinds = ['mousemove', 'pointerdown', 'touchstart', 'keydown', 'wheel'];
  function seen(e) {
    if (!e.isTrusted) return;                              // movement faked by a script does not count
    kinds.forEach(k => removeEventListener(k, seen, true));
    let tries = 0;
    (function send() {                                     // count.js loads on its own time
      if (window.goatcounter.count) window.goatcounter.count();
      else if (++tries < 60) setTimeout(send, 500);
    })();
  }
  kinds.forEach(k => addEventListener(k, seen, { capture: true, passive: true }));
})();
