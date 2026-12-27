/* GitHub limits downloads of its raw files per IP address, and phone carriers and VPNs put many
   people behind one address. When it refuses a file, get the same file from the jsDelivr mirror,
   which can be up to 12 hours older. Load this before any other script on the page. */
(() => {
  const RAW = /^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/;
  const mirrorOf = url => {
    const m = RAW.exec(url);
    return m && `https://cdn.jsdelivr.net/gh/${m[1]}/${m[2]}@${m[3]}/${m[4]}`;
  };
  const refused = r => r.status === 429 || r.status === 403 || r.status >= 500;
  const realFetch = window.fetch.bind(window);
  let mirrorFirstUntil = 0;   // after a refusal, stop asking GitHub for five minutes

  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : '';
    const mirror = mirrorOf(url);
    if (!mirror) return realFetch(input, init);
    const fromMirror = () => realFetch(mirror, { ...init, cache: 'no-cache' }).then(r => (r.ok ? r : null), () => null);

    if (Date.now() < mirrorFirstUntil) {
      const m = await fromMirror();
      if (m) return m;
    }
    let res = null, error = null;
    try { res = await realFetch(input, init); } catch (e) { error = e; }
    if (res && !refused(res)) return res;
    if (init && init.signal && init.signal.aborted) throw error;
    const m = await fromMirror();
    if (m) { mirrorFirstUntil = Date.now() + 5 * 60 * 1000; return m; }
    if (res) return res;
    throw error;
  };

  // pictures from the same host (civ icons)
  document.addEventListener('error', e => {
    const el = e.target;
    const mirror = el && el.tagName === 'IMG' && mirrorOf(el.src);
    if (mirror) el.src = mirror;
  }, true);
})();
