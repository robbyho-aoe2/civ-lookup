/* 2026 Wrapped for a player on AoE2 Auto Scout.
   window.AutoScoutWrapped.attach(entry, player): adds a "2026 Wrapped" button under the share button on a tracked player's page.
   It works out the year's numbers from the player's stored games (every ladder together), then plays a story-style slideshow on a
   canvas with a generated soundtrack, and can record it as a video (MediaRecorder: canvas + the same audio) or save a frame as an image.
   Nothing is sent anywhere: all of it is computed in the browser. */
(function () {
  'use strict';
  var YEAR = 2026, W = 1080, H = 1920, SITE = 'https://aoe2autoscout.com/';
  var HEAD = 'Impact, "Arial Black", "Segoe UI Black", system-ui, sans-serif';
  var BODY = '"Segoe UI", system-ui, -apple-system, Roboto, Helvetica, Arial, sans-serif';
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  // ------------------------------------------------------------------------------------------------ the numbers
  function fmtOf(m, ladder) {
    if (/^1v1/i.test(ladder)) return '1v1';
    var opp = (m.opponents || []).length, mates = (m.teammates || []).length;
    if (opp >= 1 && mates + 1 === opp) return (mates + 1) + 'v' + opp;
    return 'Team games';
  }
  function dayOf(m) { return (m.startedAt || m.date || '').slice(0, 10); }
  function top(map, n, minG) {
    return Object.keys(map).map(function (k) { return map[k]; }).filter(function (r) { return r.g >= (minG || 1); })
      .sort(function (a, b) { return b.g - a.g || b.w - a.w; }).slice(0, n);
  }
  function tally(list, keyFn, nameFn) {
    var by = {};
    list.forEach(function (m) {
      var k = keyFn(m); if (k == null || k === '') return;
      var r = by[k] || (by[k] = { key: k, name: nameFn ? nameFn(m) : k, g: 0, w: 0 });
      r.g++; if (m.won) r.w++;
    });
    return by;
  }
  function computeStats(player, entry) {
    var all = [];
    Object.keys(player.ladders || {}).forEach(function (ladder) {
      ((player.ladders[ladder] || {}).matches || []).forEach(function (m) {
        if (m.won == null || String(m.date || '').slice(0, 4) !== String(YEAR)) return;
        all.push(Object.assign({}, m, { ladder: ladder, fmt: fmtOf(m, ladder) }));
      });
    });
    all.sort(function (a, b) { return String(a.startedAt || a.date).localeCompare(String(b.startedAt || b.date)) || a.matchId - b.matchId; });
    var S = { name: entry.name, games: all.length, all: all };
    S.wins = all.filter(function (m) { return m.won; }).length;
    S.losses = S.games - S.wins;
    S.winRate = S.games ? S.wins / S.games : 0;
    S.seconds = all.reduce(function (a, m) { return a + (m.dur || 0); }, 0);
    S.hours = S.seconds / 3600;
    var fm = top(tally(all, function (m) { return m.fmt; }), 6);
    S.formats = fm; S.favFormat = fm[0];
    var lad = top(tally(all, function (m) { return m.ladder; }), 4);
    S.ladders = lad;
    var civs = tally(all, function (m) { return m.civ; });
    S.civs = top(civs, 3);
    S.civCount = Object.keys(civs).length;
    var bc = top(civs, 50, 15); if (!bc.length) bc = top(civs, 50, 5);
    S.bestCiv = bc.sort(function (a, b) { return b.w / b.g - a.w / a.g || b.g - a.g; })[0] || null;
    var maps = tally(all, function (m) { return m.map; });
    S.maps = top(maps, 3);
    var bm = top(maps, 50, 15); if (!bm.length) bm = top(maps, 50, 5);
    S.bestMap = bm.sort(function (a, b) { return b.w / b.g - a.w / a.g || b.g - a.g; })[0] || null;
    // streaks
    var run = 0, lrun = 0, best = { n: 0, end: '' }, worst = { n: 0, end: '' };
    all.forEach(function (m) {
      if (m.won) { run++; lrun = 0; if (run > best.n) best = { n: run, end: dayOf(m) }; }
      else { lrun++; run = 0; if (lrun > worst.n) worst = { n: lrun, end: dayOf(m) }; }
    });
    S.bestStreak = best; S.worstStreak = worst;
    // months and days
    S.months = MONTHS.map(function () { return 0; });
    var perDay = {}, dow = [0, 0, 0, 0, 0, 0, 0];
    all.forEach(function (m) {
      var d = dayOf(m); if (!d) return;
      S.months[Number(d.slice(5, 7)) - 1]++;
      perDay[d] = (perDay[d] || 0) + 1;
      dow[new Date(d + 'T12:00:00Z').getUTCDay()]++;
    });
    var bmI = 0; S.months.forEach(function (n, i) { if (n > S.months[bmI]) bmI = i; });
    S.busyMonth = { i: bmI, n: S.months[bmI] };
    var bd = Object.keys(perDay).sort(function (a, b) { return perDay[b] - perDay[a]; })[0];
    S.busyDay = bd ? { date: bd, n: perDay[bd] } : null;
    var di = 0; dow.forEach(function (n, i) { if (n > dow[di]) di = i; });
    S.favDay = { i: di, n: dow[di] };
    S.activeDays = Object.keys(perDay).length;
    // people
    var duel = all.filter(function (m) { return (m.opponents || []).length === 1; });
    var riv = top(tally(duel, function (m) { return m.opponents[0].profileId; }, function (m) { return m.opponents[0].name; }), 1)[0];
    S.rival = riv && riv.g >= 3 ? riv : null;
    S.opponents = Object.keys(tally(duel, function (m) { return m.opponents[0].profileId; })).length;
    var mates = [];
    all.forEach(function (m) { (m.teammates || []).forEach(function (t) { mates.push({ won: m.won, id: t.profileId, name: t.name }); }); });
    var pt = top(tally(mates, function (m) { return m.id; }, function (m) { return m.name; }), 1)[0];
    S.partner = pt && pt.g >= 5 ? pt : null;
    // extremes
    var withDur = all.filter(function (m) { return m.dur > 0; });
    S.longest = withDur.slice().sort(function (a, b) { return b.dur - a.dur; })[0] || null;
    S.quickWin = withDur.filter(function (m) { return m.won && m.dur >= 240; }).sort(function (a, b) { return a.dur - b.dur; })[0] || null;
    // what they play on: console ladders are the controller, PC ladders are the keyboard and mouse
    var con = all.filter(function (m) { return /console/i.test(m.ladder); }).length, pcn = S.games - con;
    S.device = con && pcn ? (Math.min(con, pcn) / S.games > 0.2 ? 'both' : con > pcn ? 'controller' : 'keyboard') : con ? 'controller' : 'keyboard';
    // the highest rating the player holds right now, on any ladder
    S.topRating = null;
    Object.keys(player.ladders || {}).forEach(function (l) {
      var mt = (player.ladders[l] || {}).meta || {};
      if (mt.latestRating && (!S.topRating || mt.latestRating > S.topRating.now)) S.topRating = { ladder: l, now: mt.latestRating, peak: mt.peakRating };
    });
    S.pct = {};
    return S;
  }

  // ------------------------------------------------------------------------------------------------ drawing helpers
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function ease(x) { x = clamp(x, 0, 1); return 1 - Math.pow(1 - x, 3); }
  function easeIO(x) { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }
  function pop(t, delay, dur) { return ease((t - delay) / (dur || 0.55)); }
  function hms(sec) { var h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = Math.floor(sec % 60); return h ? h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0') : m + ':' + String(s).padStart(2, '0'); }
  function nice(n) { return Math.round(n).toLocaleString('en-US'); }
  function devicePhrase(S) { return S.device === 'controller' ? 'on the controller' : S.device === 'both' ? 'on controller and keyboard' : 'on keyboard and mouse'; }
  // "top X%" from 101 cut-offs (the value at each percentile of tracked players), or null when it is not worth bragging about
  function topFrom(cuts, v) {
    if (!cuts || cuts.length < 101 || v == null) return null;
    var below = 0; for (var i = 0; i <= 100; i++) if (cuts[i] <= v) below = i;
    var top = Math.max(1, 100 - below); return top <= 50 ? top : null;
  }
  function topLine(top, what) { return top ? 'Top ' + top + '% of tracked players' + (what ? ' ' + what : '') : ''; }
  function niceDate(d) { if (!d) return ''; var p = d.split('-'); return MONTHS[Number(p[1]) - 1] + ' ' + Number(p[2]); }
  function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
  function fit(c, text, maxW, font, size, minSize) {
    var s = size; do { c.font = font.replace('{s}', s); if (c.measureText(text).width <= maxW) break; s -= 4; } while (s > (minSize || 24)); return s;
  }
  // text with a rise-in, centred by default
  function txt(c, s, x, y, o) {
    o = o || {};
    var a = o.a == null ? 1 : o.a; if (a <= 0.001) return;
    c.save(); c.globalAlpha *= a; c.translate(x, y + (1 - a) * (o.rise == null ? 28 : o.rise));
    c.textAlign = o.align || 'center'; c.textBaseline = o.base || 'alphabetic'; c.fillStyle = o.color || '#f5efe3';
    var size = o.size || 48, font = (o.font || BODY);
    var weight = o.weight || (font === HEAD ? '' : '700');
    if (o.maxW) size = fit(c, s, o.maxW, (weight ? weight + ' ' : '') + '{s}px ' + font, size, o.min);
    c.font = (weight ? weight + ' ' : '') + size + 'px ' + font;
    if (o.shadow) { c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 24; c.shadowOffsetY = 6; }
    if (o.spacing) { try { c.letterSpacing = o.spacing + 'px'; } catch (e) {} }
    c.fillText(s, 0, 0); c.restore();
  }
  var THEMES = {
    green: ['#0c2218', '#1d5a42', '#7de2b0'], amber: ['#2a1805', '#8a5413', '#ffcb6b'], purple: ['#190f30', '#523086', '#cdb0ff'],
    blue: ['#091c30', '#1f5f91', '#8fd0ff'], red: ['#2a0e12', '#8a2535', '#ff9aa6'], teal: ['#081f22', '#177a7d', '#7ef0e8'], gold: ['#241a05', '#9a7314', '#ffe28a']
  };
  function bg(c, theme, t) {
    var th = THEMES[theme] || THEMES.green;
    var g = c.createLinearGradient(0, 0, W * 0.4, H); g.addColorStop(0, th[0]); g.addColorStop(1, th[1]);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    c.save(); c.globalAlpha = 0.14; c.fillStyle = th[2];
    for (var i = 0; i < 5; i++) {
      var r = 220 + i * 70, x = W * (0.2 + 0.6 * ((i * 0.37) % 1)) + Math.sin(t * 0.5 + i) * 60, y = H * (0.12 + 0.2 * i) + Math.cos(t * 0.4 + i * 2) * 70;
      c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    }
    c.restore();
    c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(0, 0, W, H);
    return th[2];
  }
  function footer(c, a) { txt(c, 'aoe2autoscout.com', W / 2, H - 70, { size: 30, a: 0.55 * a, color: '#fff', weight: '600' }); }
  var IMGS = {};
  function img(src) {
    if (IMGS[src]) return IMGS[src];
    var im = new Image(); im.decoding = 'async'; im.src = src; IMGS[src] = im; return im;
  }
  function civSrc(n) { return 'img/civs/' + String(n).toLowerCase().replace(/[^a-z]/g, '') + '.png'; }
  function mapSrc(n) { return 'img/maps/' + String(n).toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.jpg'; }
  function drawImg(c, im, x, y, w, h, r, cover) {
    if (!im || !im.complete || !im.naturalWidth) return false;
    c.save(); rr(c, x, y, w, h, r); c.clip();
    if (cover) { var s = Math.max(w / im.naturalWidth, h / im.naturalHeight), iw = im.naturalWidth * s, ih = im.naturalHeight * s; c.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih); }
    else c.drawImage(im, x, y, w, h);
    c.restore(); return true;
  }
  function bar(c, x, y, w, h, frac, color, a) {
    c.save(); c.globalAlpha *= a == null ? 1 : a; c.fillStyle = 'rgba(255,255,255,.14)'; rr(c, x, y, w, h, h / 2); c.fill();
    if (frac > 0.001) { c.fillStyle = color; rr(c, x, y, Math.max(h, w * frac), h, h / 2); c.fill(); } c.restore();
  }

  // ------------------------------------------------------------------------------------------------ the slides
  // each slide: { dur, theme, draw(c, t, S, accent) }, t = seconds into the slide
  function buildSlides(S, who, whose) {
    var sl = [];
    sl.push({ dur: 4.2, theme: 'green', draw: function (c, t, S, ac) {
      txt(c, 'AOE2 AUTO SCOUT', W / 2, 330, { size: 40, a: pop(t, 0.1), color: ac, spacing: 8 });
      var sc = 0.85 + 0.15 * ease(t / 0.9);
      c.save(); c.translate(W / 2, 760); c.scale(sc, sc);
      txt(c, String(YEAR), 0, 0, { size: 420, font: HEAD, a: pop(t, 0.25, 0.8), color: '#fff', shadow: true, rise: 60 }); c.restore();
      txt(c, whose === 'Your' ? 'Your' : S.name + "'s", W / 2, 1010, { size: 92, a: pop(t, 0.9), maxW: W - 140 });
      txt(c, 'WRAPPED', W / 2, 1180, { size: 190, font: HEAD, a: pop(t, 1.15, 0.7), color: ac, spacing: 6, maxW: W - 140 });
      txt(c, 'Every game, every ladder', W / 2, 1400, { size: 44, a: pop(t, 2.0) * 0.8, weight: '600' });
      footer(c, pop(t, 2.2));
    } });
    sl.push({ dur: 5.6, theme: 'blue', draw: function (c, t, S, ac) {
      txt(c, who + ' played', W / 2, 560, { size: 78, a: pop(t, 0.1), maxW: W - 120 });
      var n = Math.round(S.games * ease((t - 0.5) / 1.5));
      txt(c, nice(n), W / 2, 960, { size: 360, font: HEAD, a: pop(t, 0.45, 0.4), color: '#fff', shadow: true, maxW: W - 100 });
      txt(c, 'games in ' + YEAR, W / 2, 1100, { size: 84, a: pop(t, 2.0), color: ac });
      var days = S.hours / 24;
      txt(c, nice(S.hours) + ' hours ' + devicePhrase(S), W / 2, 1330, { size: 50, a: pop(t, 2.9), maxW: W - 120 });
      txt(c, days >= 1 ? 'That is ' + days.toFixed(1) + ' full days of Age of Empires' : 'Every minute counted', W / 2, 1410, { size: 44, a: pop(t, 3.3) * 0.85, weight: '600', maxW: W - 120 });
      if (S.pct.games) txt(c, topLine(S.pct.games, 'for games played'), W / 2, 1530, { size: 46, a: pop(t, 3.8), color: ac, maxW: W - 120 });
      footer(c, 1);
    } });
    if (S.favFormat) sl.push({ dur: 6, theme: 'amber', draw: function (c, t, S, ac) {
      var f = S.favFormat;
      txt(c, whose + ' favorite way to play', W / 2, 430, { size: 62, a: pop(t, 0.1), maxW: W - 120 });
      txt(c, f.name, W / 2, 800, { size: f.name.length > 6 ? 230 : 330, font: HEAD, a: pop(t, 0.5, 0.6), color: '#fff', shadow: true, maxW: W - 120 });
      txt(c, nice(f.g) + ' games, ' + Math.round(100 * f.g / S.games) + '% of everything', W / 2, 930, { size: 56, a: pop(t, 1.3), color: ac, maxW: W - 120 });
      S.formats.slice(0, 5).forEach(function (r, i) {
        var y = 1110 + i * 118, a = pop(t, 1.9 + i * 0.25);
        txt(c, r.name, 120, y + 40, { size: 46, align: 'left', a: a, weight: '700' });
        txt(c, nice(r.g), W - 120, y + 40, { size: 46, align: 'right', a: a });
        bar(c, 120, y + 58, W - 240, 20, (r.g / S.formats[0].g) * ease((t - 2.0 - i * 0.25) / 0.9), i ? 'rgba(255,255,255,.6)' : ac, a);
      });
      footer(c, 1);
    } });
    sl.push({ dur: 6, theme: 'green', draw: function (c, t, S, ac) {
      txt(c, 'The record', W / 2, 330, { size: 60, a: pop(t, 0.1), color: ac, weight: '700', spacing: 4 });
      var p = S.winRate * ease((t - 0.5) / 1.6), cx = W / 2, cy = 820, R = 330;
      c.save(); c.lineWidth = 56; c.lineCap = 'round';
      c.strokeStyle = 'rgba(255,255,255,.16)'; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.stroke();
      c.strokeStyle = ac; c.beginPath(); c.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p); c.stroke(); c.restore();
      txt(c, Math.round(p * 100) + '%', cx, cy + 90, { size: 270, font: HEAD, a: pop(t, 0.4, 0.4), color: '#fff' });
      txt(c, 'win rate', cx, cy + 190, { size: 50, a: pop(t, 0.8) * 0.9 });
      txt(c, nice(S.wins) + ' wins', W / 2 - 230, 1330, { size: 76, a: pop(t, 2.1), color: ac, maxW: 440 });
      txt(c, nice(S.losses) + ' losses', W / 2 + 230, 1330, { size: 76, a: pop(t, 2.4), color: '#ffb0b0', maxW: 440 });
      var lad = S.ladders.filter(function (l) { return l.g >= 20; }).sort(function (a, b) { return b.w / b.g - a.w / a.g; })[0];
      if (S.pct.winRate) txt(c, topLine(S.pct.winRate, 'for win rate') + ' (100+ games)', W / 2, 1560, { size: 44, a: pop(t, 3.5), color: ac, maxW: W - 120 });
      if (lad && S.ladders.length > 1) txt(c, 'Strongest ladder: ' + lad.name + ' (' + Math.round(100 * lad.w / lad.g) + '%)', W / 2, 1480, { size: 46, a: pop(t, 3.1), maxW: W - 120, weight: '600' });
      footer(c, 1);
    } });
    if (S.civs.length) sl.push({ dur: 7, theme: 'purple', draw: function (c, t, S, ac) {
      txt(c, whose + ' go-to civs', W / 2, 270, { size: 76, a: pop(t, 0.1), maxW: W - 120 });
      txt(c, S.civCount + ' different civs played', W / 2, 345, { size: 38, a: pop(t, 0.3) * 0.75, weight: '600' });
      S.civs.forEach(function (r, i) {
        var y = 470 + i * 330, a = pop(t, 0.6 + i * 0.55), big = i === 0;
        c.save(); c.globalAlpha *= a; c.fillStyle = 'rgba(255,255,255,' + (big ? 0.16 : 0.1) + ')'; rr(c, 70, y, W - 140, 290, 36); c.fill(); c.restore();
        c.save(); c.globalAlpha *= a; drawImg(c, img(civSrc(r.name)), 110, y + 45, 200, 200, 20, false); c.restore();
        txt(c, (i + 1) + '. ' + r.name, 350, y + 120, { size: big ? 78 : 66, align: 'left', a: a, maxW: W - 440, color: big ? '#fff' : '#f0e8ff' });
        txt(c, nice(r.g) + ' games, ' + Math.round(100 * r.w / r.g) + '% wins', 350, y + 195, { size: 44, align: 'left', a: a, color: ac, weight: '600', maxW: W - 440 });
        bar(c, 350, y + 225, W - 490, 16, (r.w / r.g) * ease((t - 0.9 - i * 0.55) / 0.9), ac, a);
      });
      if (S.bestCiv) txt(c, 'Most winning civ: ' + S.bestCiv.name + ' (' + Math.round(100 * S.bestCiv.w / S.bestCiv.g) + '% over ' + S.bestCiv.g + ' games)', W / 2, 1620, { size: 42, a: pop(t, 3.6), maxW: W - 120, weight: '600' });
      footer(c, 1);
    } });
    if (S.maps.length) sl.push({ dur: 6.5, theme: 'teal', draw: function (c, t, S, ac) {
      txt(c, whose + ' battlegrounds', W / 2, 270, { size: 76, a: pop(t, 0.1), maxW: W - 120 });
      S.maps.forEach(function (r, i) {
        var y = 400 + i * 330, a = pop(t, 0.5 + i * 0.5), big = i === 0;
        c.save(); c.globalAlpha *= a;
        if (!drawImg(c, img(mapSrc(r.name)), 70, y, W - 140, 290, 36, true)) { c.fillStyle = 'rgba(255,255,255,.12)'; rr(c, 70, y, W - 140, 290, 36); c.fill(); }
        var g = c.createLinearGradient(0, y, 0, y + 290); g.addColorStop(0, 'rgba(0,0,0,.05)'); g.addColorStop(1, 'rgba(0,0,0,.78)'); c.fillStyle = g; rr(c, 70, y, W - 140, 290, 36); c.fill(); c.restore();
        txt(c, (i + 1) + '. ' + r.name, 110, y + 205, { size: big ? 84 : 70, align: 'left', a: a, maxW: W - 260, shadow: true });
        txt(c, nice(r.g) + ' games, ' + Math.round(100 * r.w / r.g) + '% wins', 110, y + 262, { size: 40, align: 'left', a: a, color: ac, weight: '600' });
      });
      if (S.bestMap) txt(c, 'Best map: ' + S.bestMap.name + ' (' + Math.round(100 * S.bestMap.w / S.bestMap.g) + '% over ' + S.bestMap.g + ' games)', W / 2, 1480, { size: 44, a: pop(t, 2.4), maxW: W - 120, weight: '600' });
      footer(c, 1);
    } });
    sl.push({ dur: 5.6, theme: 'red', draw: function (c, t, S, ac) {
      txt(c, 'Longest win streak', W / 2, 470, { size: 68, a: pop(t, 0.1), maxW: W - 120 });
      txt(c, nice(Math.round(S.bestStreak.n * ease((t - 0.4) / 1.4))), W / 2, 880, { size: 440, font: HEAD, a: pop(t, 0.35, 0.4), color: '#fff', shadow: true });
      txt(c, 'wins in a row' + (S.bestStreak.end ? ', ending ' + niceDate(S.bestStreak.end) : ''), W / 2, 1010, { size: 54, a: pop(t, 1.9), color: ac, maxW: W - 120 });
      if (S.pct.bestStreak) txt(c, topLine(S.pct.bestStreak, 'for win streaks'), W / 2, 1140, { size: 46, a: pop(t, 2.4), color: ac, maxW: W - 120 });
      txt(c, 'Longest losing streak: ' + S.worstStreak.n, W / 2, 1300, { size: 52, a: pop(t, 3), maxW: W - 120 });
      txt(c, S.worstStreak.n >= 6 ? 'We do not talk about it.' : 'It happens to everyone.', W / 2, 1375, { size: 42, a: pop(t, 3.5) * 0.8, weight: '600' });
      footer(c, 1);
    } });
    sl.push({ dur: 7, theme: 'amber', draw: function (c, t, S, ac) {
      txt(c, 'Month by month', W / 2, 270, { size: 76, a: pop(t, 0.1) });
      var mx = Math.max.apply(null, S.months) || 1, bw = 64, gap = 18, x0 = (W - (12 * bw + 11 * gap)) / 2, base = 1030, hmax = 560;
      S.months.forEach(function (n, i) {
        var h = hmax * (n / mx) * ease((t - 0.5 - i * 0.08) / 0.9), hot = i === S.busyMonth.i;
        c.fillStyle = hot ? ac : 'rgba(255,255,255,.55)'; rr(c, x0 + i * (bw + gap), base - Math.max(h, 6), bw, Math.max(h, 6), 14); c.fill();
        txt(c, MONTHS[i].slice(0, 3), x0 + i * (bw + gap) + bw / 2, base + 52, { size: 28, a: pop(t, 0.5 + i * 0.05), color: hot ? ac : '#fff', weight: '600' });
      });
      txt(c, 'Busiest month: ' + MONTHS[S.busyMonth.i], W / 2, 1290, { size: 62, a: pop(t, 2.2), color: ac, maxW: W - 120 });
      txt(c, nice(S.busyMonth.n) + ' games', W / 2, 1370, { size: 54, a: pop(t, 2.6) });
      if (S.busyDay) txt(c, 'Busiest day: ' + niceDate(S.busyDay.date) + ', ' + S.busyDay.n + ' games', W / 2, 1480, { size: 46, a: pop(t, 3.4), maxW: W - 120, weight: '600' });
      txt(c, 'Favorite day to play: ' + DAYS[S.favDay.i] + ' | ' + S.activeDays + ' days with a game', W / 2, 1560, { size: 38, a: pop(t, 3.9) * 0.8, maxW: W - 120, weight: '600' });
      footer(c, 1);
    } });
    if (S.rival) sl.push({ dur: 5.4, theme: 'purple', draw: function (c, t, S, ac) {
      var r = S.rival;
      txt(c, 'Most faced opponent', W / 2, 520, { size: 64, a: pop(t, 0.1), maxW: W - 120 });
      txt(c, r.name, W / 2, 820, { size: 150, font: HEAD, a: pop(t, 0.5, 0.6), color: '#fff', maxW: W - 100, min: 60, shadow: true });
      txt(c, nice(r.g) + ' 1v1 games', W / 2, 980, { size: 70, a: pop(t, 1.4), color: ac });
      txt(c, 'Record: ' + r.w + ' - ' + (r.g - r.w), W / 2, 1110, { size: 100, font: HEAD, a: pop(t, 2.1) });
      txt(c, r.w > r.g - r.w ? 'Winning that rivalry.' : r.w < r.g - r.w ? 'Revenge is coming.' : 'Dead even.', W / 2, 1230, { size: 48, a: pop(t, 2.8) * 0.9, weight: '600' });
      txt(c, nice(S.opponents) + ' different 1v1 opponents this year', W / 2, 1420, { size: 40, a: pop(t, 3.4) * 0.75, weight: '600', maxW: W - 120 });
      footer(c, 1);
    } });
    if (S.partner) sl.push({ dur: 5.2, theme: 'teal', draw: function (c, t, S, ac) {
      var r = S.partner;
      txt(c, 'Favorite teammate', W / 2, 520, { size: 64, a: pop(t, 0.1), maxW: W - 120 });
      txt(c, r.name, W / 2, 820, { size: 150, font: HEAD, a: pop(t, 0.5, 0.6), color: '#fff', maxW: W - 100, min: 60, shadow: true });
      txt(c, nice(r.g) + ' games together', W / 2, 980, { size: 70, a: pop(t, 1.4), color: ac });
      txt(c, Math.round(100 * r.w / r.g) + '% wins as a team', W / 2, 1110, { size: 80, font: HEAD, a: pop(t, 2.1) });
      footer(c, 1);
    } });
    if (S.longest) sl.push({ dur: 6, theme: 'gold', draw: function (c, t, S, ac) {
      var L = S.longest, Q = S.quickWin;
      txt(c, 'The longest game', W / 2, 420, { size: 66, a: pop(t, 0.1) });
      txt(c, hms(L.dur), W / 2, 760, { size: 250, font: HEAD, a: pop(t, 0.4, 0.6), color: '#fff', shadow: true, maxW: W - 100 });
      txt(c, L.civ + ' on ' + L.map + ' | ' + (L.won ? 'a win' : 'a loss') + ' | ' + niceDate(dayOf(L)), W / 2, 870, { size: 44, a: pop(t, 1.4), color: ac, maxW: W - 120, weight: '600' });
      if (Q) {
        txt(c, 'The quickest win', W / 2, 1170, { size: 62, a: pop(t, 2.6) });
        txt(c, hms(Q.dur), W / 2, 1380, { size: 190, font: HEAD, a: pop(t, 2.9, 0.6), color: '#fff', shadow: true });
        txt(c, Q.civ + ' on ' + Q.map, W / 2, 1470, { size: 44, a: pop(t, 3.6), color: ac, weight: '600', maxW: W - 120 });
      }
      footer(c, 1);
    } });
    sl.push({ dur: 8, theme: 'green', last: true, draw: function (c, t, S, ac) { drawRecap(c, t, S, ac); } });
    return sl;
  }

  // the recap: the year on one screen (the last slide, and what "Save recap image" saves)
  function drawRecap(c, t, S, ac) {
    txt(c, 'AOE2 AUTO SCOUT', W / 2, 110, { size: 30, a: pop(t, 0, 0.3), color: ac, spacing: 7 });
    txt(c, S.name + "'s " + YEAR + ' Wrapped', W / 2, 205, { size: 74, a: pop(t, 0.1), maxW: W - 120, font: HEAD, color: '#fff' });
    var tr = S.topRating;
    var items = [
      [nice(S.games), 'games', S.pct.games ? topLine(S.pct.games) : ''],
      [nice(S.hours) + 'h', 'played ' + devicePhrase(S), S.pct.hours ? topLine(S.pct.hours) : ''],
      [Math.round(S.winRate * 100) + '%', 'win rate', S.pct.winRate ? topLine(S.pct.winRate) : ''],
      [S.favFormat ? S.favFormat.name : '', 'favorite format', S.favFormat ? Math.round(100 * S.favFormat.g / S.games) + '% of games' : ''],
      [S.civs[0] ? S.civs[0].name : '', 'top civ', S.civs[0] ? S.civs[0].g + ' games, ' + Math.round(100 * S.civs[0].w / S.civs[0].g) + '% wins' : ''],
      [S.maps[0] ? S.maps[0].name : '', 'top map', S.maps[0] ? S.maps[0].g + ' games, ' + Math.round(100 * S.maps[0].w / S.maps[0].g) + '% wins' : ''],
      [S.bestStreak.n + '', 'best win streak', S.pct.bestStreak ? topLine(S.pct.bestStreak) : ''],
      [tr ? nice(tr.now) : '', tr ? 'highest rating (' + tr.ladder + ')' : '', S.pct.rating ? topLine(S.pct.rating, 'on ' + tr.ladder) : (tr && tr.peak && tr.peak > tr.now ? 'peak ' + nice(tr.peak) : '')]
    ].filter(function (r) { return r[0]; });
    items.forEach(function (r, i) {
      var col = i % 2, row = Math.floor(i / 2), x = 60 + col * 490, y = 290 + row * 345, a = pop(t, 0.3 + i * 0.16);
      c.save(); c.globalAlpha *= a; c.fillStyle = 'rgba(255,255,255,.13)'; rr(c, x, y, 470, 320, 34); c.fill(); c.restore();
      txt(c, r[0], x + 235, y + 150, { size: 118, font: HEAD, a: a, maxW: 420, min: 40, color: '#fff' });
      txt(c, r[1], x + 235, y + 212, { size: 34, a: a, color: ac, weight: '700', maxW: 430 });
      if (r[2]) txt(c, r[2], x + 235, y + 272, { size: 31, a: a, color: r[2].indexOf('Top') === 0 ? '#ffd76a' : 'rgba(255,255,255,.75)', weight: '700', maxW: 430 });
    });
    txt(c, 'Get yours at aoe2autoscout.com', W / 2, 1760, { size: 48, a: pop(t, 2.2), weight: '700', maxW: W - 120 });
    txt(c, 'Player Spotlight > ' + YEAR + ' Wrapped', W / 2, 1830, { size: 34, a: pop(t, 2.5) * 0.75, weight: '600' });
  }

  // ------------------------------------------------------------------------------------------------ music: generated here, so there is nothing to license
  function Music() { this.ctx = null; this.timer = null; }
  Music.prototype.init = function () {
    if (this.ctx) return;
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    var ctx = this.ctx = new AC();
    this.master = ctx.createGain(); this.master.gain.value = 0.0;
    this.out = ctx.createGain();               // what you hear (the mute button)
    this.rec = ctx.createMediaStreamDestination ? ctx.createMediaStreamDestination() : null;   // what the video gets (always on)
    this.master.connect(this.out); this.out.connect(ctx.destination); if (this.rec) this.master.connect(this.rec);
    // a small room
    var len = ctx.sampleRate * 2.4, ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (var ch = 0; ch < 2; ch++) { var d = ir.getChannelData(ch); for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    this.verb = ctx.createConvolver(); this.verb.buffer = ir;
    this.wet = ctx.createGain(); this.wet.gain.value = 0.32; this.verb.connect(this.wet); this.wet.connect(this.master);
    this.dry = ctx.createGain(); this.dry.gain.value = 1; this.dry.connect(this.master); this.dry.connect(this.verb);
    var nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), nd = nb.getChannelData(0); for (var j = 0; j < nd.length; j++) nd[j] = Math.random() * 2 - 1; this.noise = nb;
  };
  Music.prototype.start = function (offset) {
    this.init(); if (!this.ctx) return;
    var ctx = this.ctx; if (ctx.state === 'suspended') ctx.resume();
    this.stop(true);
    this.bpm = 98; this.beat = 60 / this.bpm;
    this.t0 = ctx.currentTime + 0.12 - (offset || 0);          // presentation time 0 on the audio clock
    this.nextStep = Math.max(0, Math.floor((offset || 0) / (this.beat / 2)));
    this.master.gain.cancelScheduledValues(ctx.currentTime); this.master.gain.setValueAtTime(0.0001, ctx.currentTime);
    this.master.gain.linearRampToValueAtTime(0.34, ctx.currentTime + 1.5);
    var self = this; this.timer = setInterval(function () { self.pump(); }, 60); this.pump();
  };
  Music.prototype.pump = function () {
    var ctx = this.ctx, until = ctx.currentTime + 0.4;
    while (this.t0 + this.nextStep * (this.beat / 2) < until) { this.step(this.nextStep, this.t0 + this.nextStep * (this.beat / 2)); this.nextStep++; }
  };
  var CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];          // Am F C G
  function hz(n) { return 440 * Math.pow(2, (n - 69) / 12); }
  Music.prototype.tone = function (type, f, t, dur, vol, attack, lp, dest) {
    var ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain(), fl = ctx.createBiquadFilter();
    o.type = type; o.frequency.value = f; fl.type = 'lowpass'; fl.frequency.value = lp || 2200;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + (attack || 0.02)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(fl); fl.connect(g); g.connect(dest || this.dry); o.start(t); o.stop(t + dur + 0.05);
  };
  Music.prototype.step = function (n, t) {                // n = eighth notes since the start
    var ctx = this.ctx, bar = Math.floor(n / 8) % 4, pos = n % 8, ch = CHORDS[bar], self = this;
    if (pos === 0) {
      ch.forEach(function (m, i) { self.tone('sawtooth', hz(m + 12), t, self.beat * 4.2, 0.05, 0.5, 1100); self.tone('triangle', hz(m), t, self.beat * 4.2, 0.07, 0.6, 900); });
      this.tone('sine', hz(ch[0] - 24), t, self.beat * 3.8, 0.22, 0.04, 400);
    }
    var arp = [0, 1, 2, 1, 2, 1, 0, 1][pos];
    this.tone('triangle', hz(ch[arp] + 24), t, self.beat * 0.9, 0.06, 0.01, 3200);
    if (n >= 16) { // drums come in after the first two bars
      if (pos % 2 === 0) { var o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.16); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.22); }
      if (pos % 2 === 1) { var s = ctx.createBufferSource(), g2 = ctx.createGain(), f = ctx.createBiquadFilter(); s.buffer = this.noise; f.type = 'highpass'; f.frequency.value = 7000; g2.gain.setValueAtTime(0.08, t); g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.06); s.connect(f); f.connect(g2); g2.connect(this.master); s.start(t); s.stop(t + 0.08); }
      if (pos === 4) { var s2 = ctx.createBufferSource(), g3 = ctx.createGain(), f2 = ctx.createBiquadFilter(); s2.buffer = this.noise; f2.type = 'bandpass'; f2.frequency.value = 1800; g3.gain.setValueAtTime(0.16, t); g3.gain.exponentialRampToValueAtTime(0.0001, t + 0.14); s2.connect(f2); f2.connect(g3); g3.connect(this.master); s2.start(t); s2.stop(t + 0.16); }
    }
  };
  Music.prototype.fadeOut = function (sec) {
    if (!this.ctx) return; var now = this.ctx.currentTime; this.master.gain.cancelScheduledValues(now); this.master.gain.setValueAtTime(this.master.gain.value, now); this.master.gain.linearRampToValueAtTime(0.0001, now + sec);
  };
  Music.prototype.stop = function (quick) { if (this.timer) clearInterval(this.timer); this.timer = null; if (this.ctx && !quick) { this.master.gain.cancelScheduledValues(this.ctx.currentTime); this.master.gain.setValueAtTime(0.0001, this.ctx.currentTime); } };
  Music.prototype.mute = function (m) { if (this.out) this.out.gain.value = m ? 0 : 1; };

  // ------------------------------------------------------------------------------------------------ the player (overlay)
  var css = '.wr-btn{font-family:inherit;font-size:13px;font-weight:700;padding:9px 20px;border-radius:22px;border:1px solid #ffcb6b;background:linear-gradient(135deg,#ffcb6b,#ff9a5c);color:#2a1805;cursor:pointer}' +
    '.wr-btn:hover{filter:brightness(1.08)}' +
    '.wr-modal{position:fixed;inset:0;z-index:2000;background:#050403;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:8px}' +
    '.wr-modal[hidden]{display:none}' +
    '.wr-stage{position:relative;height:min(86vh,calc((100vw - 16px) * 16 / 9));aspect-ratio:9/16;max-width:100%;border-radius:14px;overflow:hidden;background:#000;box-shadow:0 0 60px rgba(0,0,0,.6)}' +
    '.wr-stage canvas{width:100%;height:100%;display:block}' +
    '.wr-bars{position:absolute;left:12px;right:12px;top:10px;display:flex;gap:4px;z-index:2;pointer-events:none}' +
    '.wr-bars i{flex:1;height:4px;border-radius:2px;background:rgba(255,255,255,.28);overflow:hidden}' +
    '.wr-bars i b{display:block;height:100%;width:0;background:#fff}' +
    '.wr-tap{position:absolute;top:0;bottom:0;width:34%;z-index:1;cursor:pointer;background:none;border:0}' +
    '.wr-start{position:absolute;inset:0;z-index:3;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:rgba(0,0,0,.6);color:#fff;text-align:center;padding:24px}' +
    '.wr-start button{font:inherit;font-size:18px;font-weight:800;padding:14px 30px;border-radius:30px;border:0;background:linear-gradient(135deg,#ffcb6b,#ff9a5c);color:#2a1805;cursor:pointer}' +
    '.wr-start p{margin:0;font-size:13px;opacity:.8;max-width:260px}' +
    '.wr-ctl{display:flex;gap:8px;flex-wrap:wrap;justify-content:center}' +
    '.wr-ctl button{font:inherit;font-size:13px;font-weight:700;padding:8px 14px;border-radius:18px;border:1px solid #3a3228;background:#1a1612;color:#eee;cursor:pointer}' +
    '.wr-ctl button:hover{border-color:#ffcb6b}.wr-ctl button.primary{background:#ffcb6b;color:#2a1805;border-color:#ffcb6b}' +
    '.wr-note{font-size:12px;color:#9a8f80;min-height:16px;text-align:center}';

  // where the player stands among everyone tracked: the rating from the roster the page already loaded, the rest from data/wrapped-YEAR.json (built weekly)
  function loadPct(S, ctx) {
    ctx = ctx || {};
    if (ctx.tracked && S.topRating) {
      var rs = []; ctx.tracked.forEach(function (p) { var r = p.ratings && p.ratings[S.topRating.ladder]; if (r > 0) rs.push(r); });
      if (rs.length >= 50) { var above = rs.filter(function (r) { return r > S.topRating.now; }).length, top = Math.max(1, Math.ceil(100 * (above + 1) / rs.length)); if (top <= 50) S.pct.rating = top; }
    }
    if (ctx.base) {
      fetch(ctx.base + '/wrapped-' + YEAR + '.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
        if (!d || !d.metrics) return; var m = d.metrics;
        S.pct.games = topFrom(m.games, S.games); S.pct.hours = topFrom(m.hours, S.hours);
        if (S.games >= 100) S.pct.winRate = topFrom(m.winRate, S.winRate);
        S.pct.bestStreak = topFrom(m.bestStreak, S.bestStreak.n);
      }).catch(function () {});
    }
  }

  function open(entry, player, isMe, ctx) {
    var S = computeStats(player, entry); loadPct(S, ctx);
    var who = isMe ? 'You' : entry.name, whose = isMe ? 'Your' : entry.name + "'s";
    var modal = document.createElement('div'); modal.className = 'wr-modal';
    var st = document.createElement('style'); st.textContent = css; modal.appendChild(st);
    if (S.games < 10) {
      modal.insertAdjacentHTML('beforeend', '<div style="color:#eee;text-align:center;max-width:380px;font-size:15px;line-height:1.5"><h2 style="color:#ffcb6b">' + YEAR + ' Wrapped</h2>' + (S.games ? entry.name + ' has only ' + S.games + ' game' + (S.games > 1 ? 's' : '') + ' recorded in ' + YEAR + ' so far.' : 'No ' + YEAR + ' games recorded for ' + entry.name + ' yet.') + ' Wrapped needs at least 10 games.<br><br><button class="wr-btn" id="wr-x">Close</button></div>');
      document.body.appendChild(modal); modal.querySelector('#wr-x').onclick = function () { modal.remove(); }; return;
    }
    var slides = buildSlides(S, who, whose), starts = [], total = 0;
    slides.forEach(function (s) { starts.push(total); total += s.dur; });
    var TRANS = 0.5;
    // preload the pictures the slides use
    S.civs.forEach(function (r) { img(civSrc(r.name)); }); S.maps.forEach(function (r) { img(mapSrc(r.name)); });

    var stage = document.createElement('div'); stage.className = 'wr-stage';
    var canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; stage.appendChild(canvas);
    var bars = document.createElement('div'); bars.className = 'wr-bars'; slides.forEach(function () { bars.insertAdjacentHTML('beforeend', '<i><b></b></i>'); }); stage.appendChild(bars);
    var prevB = document.createElement('button'); prevB.className = 'wr-tap'; prevB.style.left = 0; prevB.setAttribute('aria-label', 'Previous'); stage.appendChild(prevB);
    var nextB = document.createElement('button'); nextB.className = 'wr-tap'; nextB.style.right = 0; nextB.setAttribute('aria-label', 'Next'); stage.appendChild(nextB);
    var startOv = document.createElement('div'); startOv.className = 'wr-start';
    startOv.innerHTML = '<div style="font-size:15px;letter-spacing:3px;opacity:.8">AOE2 AUTO SCOUT</div><div style="font:800 54px/1 ' + HEAD + '">' + YEAR + ' WRAPPED</div><div style="font-size:18px;font-weight:700">' + escapeHtmlSafe(entry.name) + '</div><button type="button">&#9654; Play with sound</button><p>About ' + Math.round(total) + ' seconds. Tap the sides to skip.</p>';
    stage.appendChild(startOv);
    var ctl = document.createElement('div'); ctl.className = 'wr-ctl';
    var note = document.createElement('div'); note.className = 'wr-note';
    modal.appendChild(stage); modal.appendChild(ctl); modal.appendChild(note);
    document.body.appendChild(modal);
    document.body.style.overflow = 'hidden';

    var c = canvas.getContext('2d'), music = new Music();
    var T = 0, playing = false, last = 0, raf = 0, muted = false, recording = null;
    function frame(T0) {
      var i = 0; for (var k = 0; k < slides.length; k++) if (T0 >= starts[k]) i = k;
      var s = slides[i], t = T0 - starts[i];
      c.save(); c.globalAlpha = 1;
      if (i > 0 && t < TRANS) {                                                  // the old slide stays under the new one while it fades in
        var p = slides[i - 1]; var ac0 = bg(c, p.theme, T0); p.draw(c, p.dur, S, ac0);
        c.globalAlpha = easeIO(t / TRANS); c.translate(0, (1 - easeIO(t / TRANS)) * 60);
      }
      var ac = bg(c, s.theme, T0); s.draw(c, t, S, ac);
      c.restore();
      // progress bars
      var bs = bars.children; for (var b = 0; b < bs.length; b++) bs[b].firstChild.style.width = (b < i ? 100 : b === i ? 100 * clamp(t / s.dur, 0, 1) : 0) + '%';
    }
    function tick(now) {
      raf = requestAnimationFrame(tick);
      if (playing) { var dt = (now - last) / 1000; last = now; T += Math.min(dt, 0.25); if (T >= total + 0.8) finish(); }
      else last = now;
      frame(Math.min(T, total - 0.001));
    }
    function finish() {
      playing = false; T = total - 0.001; music.fadeOut(1.2);
      if (recording) stopRecording();
      playBtn.textContent = '↺ Replay';
    }
    function seek(to) { T = clamp(to, 0, total - 0.001); if (playing) music.start(T); frame(T); }
    function jump(dir) { var i = 0; for (var k = 0; k < slides.length; k++) if (T >= starts[k]) i = k; var to = dir > 0 ? starts[Math.min(i + 1, slides.length - 1)] : (T - starts[i] > 1.2 ? starts[i] : starts[Math.max(i - 1, 0)]); seek(to + 0.001); }
    function play() { if (T >= total - 0.01) T = 0; playing = true; last = performance.now(); music.start(T); playBtn.textContent = '⏸ Pause'; }
    function pause() { playing = false; music.stop(); playBtn.textContent = '▶ Play'; }
    function count(what) { try { window.goatcounter && window.goatcounter.count({ path: 'wrapped-' + what, title: 'Wrapped: ' + what, event: true }); } catch (e) {} }

    function add(label, fn, cls) { var b = document.createElement('button'); b.type = 'button'; b.innerHTML = label; if (cls) b.className = cls; b.addEventListener('click', fn); ctl.appendChild(b); return b; }
    var playBtn = add('⏸ Pause', function () { playing ? pause() : play(); }, 'primary');
    add('↺ Restart', function () { seek(0); play(); });
    var muteBtn = add('🔊 Sound', function () { muted = !muted; music.mute(muted); muteBtn.innerHTML = muted ? '🔇 Muted' : '🔊 Sound'; });
    var vidBtn = add('⬇ Save as video', function () { recording ? stopRecording() : startRecording(); });
    add('🖼 Save recap image', function () {
      var cv = document.createElement('canvas'); cv.width = W; cv.height = H; var cc = cv.getContext('2d'); var acc = bg(cc, 'green', 2); drawRecap(cc, 10, S, acc);
      cv.toBlob(function (b) { if (!b) return; var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = fileBase() + '-recap.png'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 4000); say('Recap image saved: the whole year on one screen.'); count('image'); });
    });
    add('🔗 Copy link', function () {
      var url = SITE + 'player.html?id=' + entry.profileId + '&wrapped=1';
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { say('Link copied. Anyone who opens it can play this Wrapped.'); count('link'); }, function () { say(url); });
    });
    add('Close', close);
    function say(m) { note.textContent = m; }
    function fileBase() { return String(entry.name).replace(/[^\w-]+/g, '_') + '-' + YEAR + '-wrapped'; }

    function startRecording() {
      if (!canvas.captureStream || !window.MediaRecorder) { say('This browser cannot record video. Try Chrome, Edge or Firefox on a computer, or screen-record this window.'); return; }
      music.init(); if (!music.ctx) { say('This browser has no audio support for recording.'); return; }
      var types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'], mime = types.filter(function (t) { return MediaRecorder.isTypeSupported(t); })[0];
      if (!mime) { say('This browser cannot record video.'); return; }
      var stream = canvas.captureStream(30); if (music.rec) music.rec.stream.getAudioTracks().forEach(function (tr) { stream.addTrack(tr); });
      var chunks = [], rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6000000 });
      rec.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = function () {
        var blob = new Blob(chunks, { type: mime.split(';')[0] }), ext = /mp4/.test(mime) ? 'mp4' : 'webm';
        var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fileBase() + '.' + ext; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 8000);
        recording = null; vidBtn.innerHTML = '⬇ Save as video'; say('Saved ' + a.download + (ext === 'webm' ? ' (a WebM file: it plays in Chrome, Discord and most editors; use a converter for Instagram or TikTok).' : '.')); count('video');
      };
      recording = rec; vidBtn.innerHTML = '⏹ Stop and save'; say('Recording the whole Wrapped in real time (' + Math.round(total) + ' seconds). Keep this tab open.');
      seek(0); play(); rec.start(250);
    }
    function stopRecording() { var r = recording; if (!r) return; setTimeout(function () { try { r.stop(); } catch (e) {} }, 600); }

    function close() {
      cancelAnimationFrame(raf); music.stop(); if (music.ctx) try { music.ctx.close(); } catch (e) {} if (recording) try { recording.stop(); } catch (e) {}
      modal.remove(); document.body.style.overflow = ''; document.removeEventListener('keydown', onKey);
    }
    function onKey(e) { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') jump(1); else if (e.key === 'ArrowLeft') jump(-1); else if (e.key === ' ') { e.preventDefault(); playing ? pause() : play(); } }
    document.addEventListener('keydown', onKey);
    prevB.addEventListener('click', function () { jump(-1); }); nextB.addEventListener('click', function () { jump(1); });
    startOv.querySelector('button').addEventListener('click', function () { startOv.remove(); play(); count('play'); });
    frame(0); raf = requestAnimationFrame(tick); playBtn.textContent = '▶ Play'; count('open');
  }
  function escapeHtmlSafe(s) { return String(s).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; }); }

  function attach(entry, player, ctx) {
    var badges = document.getElementById('player-badges'); if (!badges || document.getElementById('wr-wrap')) return;
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    var isMe = false; try { var me = (JSON.parse(localStorage.getItem('autoscout-start-2') || 'null') || {}).me; isMe = !!(me && String(me.id) === String(entry.profileId)); } catch (e) {}
    var wrap = document.createElement('div'); wrap.id = 'wr-wrap'; wrap.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:5px;margin-top:12px';
    wrap.innerHTML = '<button type="button" class="wr-btn">✨ ' + YEAR + ' Wrapped</button><span class="share-hint">A story-style slideshow of the year, with music. Save it as a video, or a one-screen recap image.</span>';
    var share = document.querySelector('.share-wrap'), anchor = share || badges;
    anchor.insertAdjacentElement('afterend', wrap);
    wrap.querySelector('button').addEventListener('click', function () { open(entry, player, isMe, ctx); });
    try { if (new URLSearchParams(location.search).get('wrapped') === '1') open(entry, player, false, ctx); } catch (e) {}
  }
  // one slide drawn at one moment (for checking the look, and for thumbnails): returns a canvas
  function preview(entry, player, i, t, pct) {
    var S = computeStats(player, entry); if (pct) Object.keys(pct).forEach(function (k) { S.pct[k] = pct[k]; });
    var slides = buildSlides(S, entry.name, entry.name + "'s"), s = slides[i];
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H; var c = cv.getContext('2d');
    var ac = bg(c, s.theme, 3); s.draw(c, t == null ? s.dur - 0.1 : t, S, ac); return { canvas: cv, count: slides.length };
  }
  window.AutoScoutWrapped = { attach: attach, stats: computeStats, preview: preview, Music: Music, year: YEAR };
})();
