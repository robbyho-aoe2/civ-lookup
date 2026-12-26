// Win chances for the stream overlays, from the same model as Console Live (scout.js). scout.js is written as page globals,
// so it is read as text and run in its own scope, where its names cannot collide with an overlay's.
(function () {
  let model = null, loading = null;

  // onReady is called when the model, and later the civ win rates, arrive, so the page can redraw.
  function load(onReady) {
    if (loading) return;
    loading = fetch('scout.js?v=18', { cache: 'no-cache' }).then(r => (r.ok ? r.text() : Promise.reject())).then(src => {
      model = new Function('esc', 'API', 'platIcon', 'queueRender', src + '\n;return { oddsFor, oddsTeam, oddsElo, loadCivStats, pctShow };')(
        s => String(s == null ? '' : s), 'https://data.aoe2companion.com/api', () => '', onReady);
      model.loadCivStats();
      onReady();
    }).catch(() => { loading = null; });
  }

  // Percent chance that side `a` beats side `b`, from ratings and civs (the figure on a Console Live card before Scout is
  // pressed). null while the model is loading or when a rating is missing.
  function chance(m, a, b) {
    if (!model || !a.length || !b.length || !a.concat(b).every(p => p.rating > 0)) return null;
    const o = m.leaderboardId === 'rm_1v1_console' && a.length === 1 && b.length === 1 ? model.oddsFor('1v1', a[0], b[0], null, null, m.mapName || '')
      : m.leaderboardId === 'rm_team_console' ? model.oddsTeam(a, b) : model.oddsElo(a, b);
    return model.pctShow(o.p);
  }

  window.StreamOdds = { load, chance };
})();
