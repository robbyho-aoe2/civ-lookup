// Posts the Clash of Continents standings to Discord after a result changes on clash.html.
// usage: node coc-standings.js <clash.html> [<earlier clash.html>]
// The webhook comes from the WEBHOOK environment variable (the COC_DISCORD_WEBHOOK repository secret) and is never printed.
// With an earlier copy of the page, nothing is posted unless the results differ. PREVIEW=true posts nothing: it prints the
// message and leaves the picture in coc-standings.png.
// The post is a picture of the standings (drawn as a web page and photographed by headless Chrome, CHROME = its path);
// if that fails, the standings go out as text tables instead.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

// The page keeps its data in one block of its script; run that block so there is only one place to edit results.
function read(file) {
  const html = fs.readFileSync(file, 'utf8');
  const start = html.indexOf('const NEW_WORLD'), end = html.indexOf('const CIVS_NW');
  if (start < 0 || end < start) throw new Error('could not find the data block in ' + file);
  return new Function(html.slice(start, end) + '\nreturn { NEW_WORLD, OW_ACTIVE, STAGE1, STAGE2, SEMIS, FINAL };')();
}

const results = d => [
  ...d.STAGE1.map(m => ({ bo: 3, m })),
  ...['gold', 'silver'].flatMap(l => ['A', 'B'].flatMap(g => d.STAGE2[l][g].matches.map(m => ({ bo: 5, m })))),
  ...d.SEMIS.map(m => ({ bo: 5, m })),
  ...(d.FINAL ? [{ bo: 7, m: d.FINAL }] : []),
];
const decided = (m, bo) => Math.max(m[2], m[3]) >= Math.ceil(bo / 2);
const md = s => String(s).replace(/([\\_*~`|>])/g, '\\$1');   // names such as Shot_A_Burger would otherwise turn into italics
const line = ({ bo, m }) => {
  const [a, b, ga, gb] = m, [w, l, hi, lo] = ga >= gb ? [a, b, ga, gb] : [b, a, gb, ga];
  return decided(m, bo) ? `**${md(w)}** beat ${md(l)} ${hi}-${lo}` : `${md(a)} ${ga}-${gb} ${md(b)} (in progress)`;
};

// Same order as the tables on the page. Stage 1 (qualifying): matches played, match wins, games won. Leagues: match wins, matches played.
// Then game difference and name in both.
// Decided by tiebreaker: [winner, sits above this player]. Same list in clash.html.
const PLACED_ABOVE = [['Prince of persia', 'Not a theist']];
function table(players, matches, bo, stage1) {
  const s = new Map(players.map(n => [n, { n, w: 0, l: 0, gw: 0, gl: 0, played: 0 }]));
  matches.forEach(m => {
    // Each side is counted on its own: in Stage 1 the two players sit in different tables.
    [[m[0], m[2], m[3]], [m[1], m[3], m[2]]].forEach(([name, mine, theirs]) => {
      const p = s.get(name);
      if (!p) return;
      p.gw += mine; p.gl += theirs;
      if (decided(m, bo)) { p.played++; if (mine > theirs) p.w++; else p.l++; }
    });
  });
  const rows = [...s.values()].sort((x, y) => (stage1 ? y.played - x.played || y.w - x.w || y.gw - x.gw : y.w - x.w || y.played - x.played) || (y.gw - y.gl) - (x.gw - x.gl) || x.n.localeCompare(y.n));
  if (stage1) PLACED_ABOVE.forEach(([up, under]) => {
    const i = rows.findIndex(r => r.n === up), j = rows.findIndex(r => r.n === under);
    if (j >= 0 && i > j) rows.splice(j, 0, rows.splice(i, 1)[0]);
  });
  return rows;
}

function block(title, rows, { cut, locked = new Set() } = {}) {
  const width = Math.max(...rows.map(r => r.n.length), 6);
  const out = [`${'#'.padEnd(3)}${'Player'.padEnd(width)}  Match  Games`];
  rows.forEach((r, i) => {
    out.push(`${String(i + 1).padEnd(3)}${r.n.padEnd(width)}  ${`${r.w}-${r.l}`.padEnd(5)}  ${`${r.gw}-${r.gl}`.padEnd(5)}${locked.has(r.n) ? ' ✓' : ''}`.trimEnd());
    if (cut && i === cut - 1 && rows.length > cut) out.push('-'.repeat(width + 17));
  });
  return `**${title}**\n\`\`\`\n${out.join('\n')}\n\`\`\``;
}

// A Gold League place is safe once all 8 matches are played and at most 3 teammates can still finish with as many wins, as on the page.
const lockedSet = rows => new Set(rows.filter(r => r.played >= 8 && rows.filter(o => o !== r && o.w + (8 - o.played) >= r.w).length <= 3).map(r => r.n));

// ---------------------------------------------------------------- the picture
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// What the picture shows: Stage 1's two factions until the leagues are drawn, then the four league groups.
function sections(d) {
  const s2 = d.STAGE2;
  if (s2.gold.A.players.length || s2.gold.B.players.length) {
    return [
      ['Gold League · New World', 'nw', s2.gold.A, 2, 'semis'], ['Gold League · Old World', 'ow', s2.gold.B, 2, 'semis'],
      ['Silver League · Group A', 'nw', s2.silver.A], ['Silver League · Group B', 'ow', s2.silver.B],
    ].filter(x => x[2].players.length).map(([title, side, g, cut, goal]) => ({
      title, side, cut, above: goal ? 'Semifinals' : '', below: goal ? 'Out' : '', matches: g.matches, bo: 5,
      players: g.players, opponents: n => g.players.filter(o => o !== n),
    }));
  }
  return [['Team Mesoamerica', 'nw', d.NEW_WORLD, d.OW_ACTIVE], ['Team Europe', 'ow', d.OW_ACTIVE, d.NEW_WORLD]].map(([title, side, players, foes]) => ({
    title, side, cut: 4, above: 'Gold League', below: 'Silver League', matches: d.STAGE1, bo: 3, locks: true, players, opponents: () => foes,
  }));
}

function playerRow(sec, r, i, locked) {
  const other = sec.side === 'nw' ? 'ow' : 'nw';
  const between = foe => sec.matches.find(m => (m[0] === r.n && m[1] === foe) || (m[1] === r.n && m[0] === foe));
  const left = sec.opponents(r.n).filter(o => { const m = between(o); return !m || !decided(m, sec.bo); });
  const total = sec.opponents(r.n).length;
  const pips = 'w'.repeat(r.w) + 'l'.repeat(r.l) + 'o'.repeat(Math.max(0, total - r.w - r.l));
  const chip = o => {
    const m = between(o);
    const score = m ? ` <em>${m[0] === r.n ? m[2] : m[3]}-${m[0] === r.n ? m[3] : m[2]}</em>` : '';   // a series under way
    return `<span class="chip ${sec.locks ? other : sec.side}">${esc(o)}${score}</span>`;
  };
  return `<div class="row${locked ? ' locked' : ''}">
    <div class="top">
      <div class="rank">${i + 1}</div>
      <div class="who"><div class="name">${esc(r.n)}${locked ? '<span class="tag">✓ Gold locked</span>' : ''}</div>
        <div class="pips">${[...pips].map(c => `<i class="${c}"></i>`).join('')}</div></div>
      <div class="num"><b>${r.w}–${r.l}</b></div>
      <div class="num games"><b>${r.gw}–${r.gl}</b></div>
      <div class="num left${left.length ? '' : ' done'}"><b>${left.length || '✓'}</b></div>
    </div>
    <div class="play">${left.length ? '<span class="lead">Still to play</span>' + left.map(chip).join('') : '<span class="lead">All matches played</span>'}</div>
  </div>`;
}

function picture(d) {
  const secs = sections(d), stage1 = !!secs[0].locks;
  const total = stage1 ? d.NEW_WORLD.length * d.OW_ACTIVE.length : secs.reduce((a, s) => a + s.players.length * (s.players.length - 1) / 2, 0);
  const played = secs.slice(0, stage1 ? 1 : secs.length).reduce((a, s) => a + s.matches.filter(m => decided(m, s.bo)).length, 0);
  const body = secs.map(sec => {
    const rows = table(sec.players, sec.matches, sec.bo, sec.locks);
    const locked = sec.locks ? lockedSet(rows) : new Set();
    return `<section class="${sec.side}"><h2>${esc(sec.title)}</h2>
      <div class="cols"><span></span><span>Matches</span><span>Games</span><span>Left</span></div>
      ${rows.map((r, i) => (sec.cut && sec.above && i === sec.cut && (stage1 || sec.matches.some(m => decided(m, sec.bo))) ? `<div class="cut"><span>▲ ${sec.above} &nbsp;·&nbsp; ${sec.below} ▼</span></div>` : '') + playerRow(sec, r, i, locked.has(r.n))).join('')}
    </section>`;
  }).join('');
  const finals = [...d.SEMIS.map(m => ['Semifinal', m, 5]), ...(d.FINAL ? [['Grand Final', d.FINAL, 7]] : [])];
  return `<!DOCTYPE html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@700;900&family=Inter:wght@400;600;700;800&display=block" rel="stylesheet">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { background: #100E0C; color: #EDE8DD; width: 1080px; font-family: Inter, "Segoe UI", "DejaVu Sans", sans-serif; }
  #card { padding: 40px 36px 32px; }
  h1 { font-family: Cinzel, serif; font-weight: 900; font-size: 58px; text-align: center; color: #F2C865; letter-spacing: 1px; }
  .sub { text-align: center; font-size: 27px; color: #B9AF9F; margin: 6px 0 18px; }
  .sub b { color: #EDE8DD; }
  .bar { height: 14px; border-radius: 7px; background: #2A231C; overflow: hidden; }
  .bar i { display: block; height: 100%; background: linear-gradient(90deg, #CA6A3C, #F2C865, #5B8DEF); }
  section { margin-top: 30px; background: #17130F; border: 1px solid #362E24; border-radius: 16px; overflow: hidden; }
  .nw { --side: #CA6A3C; } .ow { --side: #5B8DEF; }
  h2 { font-family: Cinzel, serif; font-size: 32px; padding: 16px 24px; border-bottom: 4px solid var(--side); background: color-mix(in srgb, var(--side) 22%, #17130F); }
  .cols, .top { display: grid; grid-template-columns: 54px 1fr 130px 130px 96px; column-gap: 8px; align-items: center; padding: 0 20px; }
  .cols { grid-template-columns: 1fr 130px 130px 96px; font-size: 17px; font-weight: 700; letter-spacing: 1.5px; text-transform: uppercase; color: #8F8578; padding-top: 12px; }
  .cols span { text-align: center; }
  .row { padding: 14px 0 16px; border-top: 1px solid #2A231C; }
  .cols + .row { border-top: 0; }
  .row.locked { background: rgba(74, 222, 128, .09); box-shadow: inset 5px 0 0 #4ade80; }
  .rank { font-size: 30px; font-weight: 800; color: var(--side); text-align: center; }
  .name { font-size: 33px; font-weight: 800; white-space: nowrap; }
  .tag { font-size: 18px; font-weight: 700; color: #4ade80; margin-left: 12px; vertical-align: 4px; }
  .pips { display: flex; gap: 5px; margin-top: 8px; }
  .pips i { width: 34px; height: 9px; border-radius: 5px; }
  .pips .w { background: #4ade80; } .pips .l { background: #f87171; } .pips .o { background: #3A3128; }
  .num { text-align: center; } .num b { font-size: 36px; font-weight: 800; }
  .games b { color: #B9AF9F; font-weight: 600; }
  .left b { display: inline-block; min-width: 62px; padding: 2px 8px; border-radius: 12px; background: #F2C865; color: #100E0C; }
  .left.done b { background: transparent; color: #4ade80; }
  .play { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 10px 20px 0 82px; }
  .lead { font-size: 19px; color: #8F8578; margin-right: 4px; }
  .chip { font-size: 21px; font-weight: 600; padding: 4px 12px; border-radius: 9px; border: 1px solid color-mix(in srgb, var(--c) 65%, transparent); background: color-mix(in srgb, var(--c) 18%, transparent); }
  .chip.nw { --c: #CA6A3C; } .chip.ow { --c: #5B8DEF; }
  .chip em { font-style: normal; color: #F2C865; }
  .cut { position: relative; text-align: center; border-top: 3px dashed #F2C865; height: 0; z-index: 1; }
  .cut span { position: relative; top: -13px; background: #17130F; padding: 0 16px; font-size: 17px; font-weight: 700; letter-spacing: 1px; text-transform: uppercase; color: #F2C865; }
  .final { font-size: 30px; padding: 16px 24px; border-top: 1px solid #2A231C; }
  .legend { display: flex; justify-content: center; gap: 30px; margin-top: 24px; font-size: 21px; color: #B9AF9F; }
  .legend { flex-wrap: wrap; row-gap: 10px; } .legend .tie { flex-basis: 100%; text-align: center; }
  .legend i { display: inline-block; width: 30px; height: 10px; border-radius: 5px; margin-right: 8px; vertical-align: 2px; }
  .url { text-align: center; margin-top: 14px; font-size: 23px; color: #5FB88C; }
</style></head><body><div id="card">
  <h1>CLASH OF CONTINENTS</h1>
  <div class="sub">${stage1 ? 'Round 1' : 'Leagues'} standings &nbsp;·&nbsp; <b>${played} of ${total}</b> matches played &nbsp;·&nbsp; <b>${total - played}</b> left</div>
  <div class="bar"><i style="width:${total ? Math.round(100 * played / total) : 0}%"></i></div>
  ${body}
  ${finals.length ? `<section class="nw"><h2>Finals</h2>${finals.map(([label, m]) => `<div class="final">${label}: <b>${esc(m[0])}</b> ${m[2]}–${m[3]} <b>${esc(m[1])}</b></div>`).join('')}</section>` : ''}
  <div class="legend">${stage1 ? '<span>Ranked by matches played, then wins, then games won</span>' : ''}<span><i style="background:#4ade80"></i>Won</span><span><i style="background:#f87171"></i>Lost</span><span><i style="background:#3A3128"></i>Still to play</span>${stage1 ? '<span class="tie">Tiebreaker: Prince of persia beat Not a theist 2-0</span>' : ''}</div>
  <div class="url">aoe2autoscout.com/clash.html</div>
</div>
</body></html>`;
}

// Photograph the page: open it in headless Chrome, measure how tall it came out, and capture exactly that.
// Uses Chrome's debugging connection, so it needs Node 22 (for WebSocket) and nothing to install.
async function draw(d, out) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'coc-'));
  const page = path.join(dir, 'standings.html');
  fs.writeFileSync(page, picture(d));
  const profile = path.join(dir, 'profile');
  const browser = spawn(process.env.CHROME || 'google-chrome', ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
    '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
  let failed = null;
  browser.on('error', e => { failed = e; });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const guard = setTimeout(() => browser.kill(), 90000);
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    for (let i = 0; i < 200 && !fs.existsSync(portFile); i++) { if (failed) throw failed; await sleep(100); }
    await sleep(200);
    const port = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim();
    const tab = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page');
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('could not connect to the browser')); });
    let next = 0;
    const waiting = new Map(), events = new Map();
    ws.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.id && waiting.has(m.id)) { const [ok, no] = waiting.get(m.id); waiting.delete(m.id); if (m.error) no(new Error(m.error.message)); else ok(m.result); }
      else if (events.has(m.method)) events.get(m.method)();
    };
    ws.onclose = () => waiting.forEach(([, no]) => no(new Error('the browser closed early')));
    const send = (method, params = {}) => new Promise((ok, no) => { waiting.set(++next, [ok, no]); ws.send(JSON.stringify({ id: next, method, params })); });
    const size = height => send('Emulation.setDeviceMetricsOverride', { width: 1080, height, deviceScaleFactor: 1, mobile: false });
    await send('Page.enable');
    await size(1200);
    const loaded = new Promise(r => events.set('Page.loadEventFired', r));
    await send('Page.navigate', { url: require('url').pathToFileURL(page).href });
    await Promise.race([loaded, sleep(20000)]);
    const measured = await send('Runtime.evaluate', { awaitPromise: true, returnByValue: true,
      expression: "document.fonts.ready.then(() => Math.ceil(document.getElementById('card').getBoundingClientRect().height))" });
    const height = measured.result.value;
    if (!height) throw new Error('could not measure the picture');
    await size(height);
    await sleep(300);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(out, Buffer.from(shot.data, 'base64'));
    send('Browser.close').catch(() => {});
    return height;
  } finally {
    clearTimeout(guard);
    await sleep(500);
    browser.kill();
  }
}

function message(d, fresh) {
  const parts = ['⚔️ **Clash of Continents standings**'];
  if (fresh.length) parts.push(fresh.slice(-10).map(line).join('\n'));
  const s2 = d.STAGE2;
  if (s2.gold.A.players.length || s2.gold.B.players.length) {
    [['Gold · New World', s2.gold.A, 2], ['Gold · Old World', s2.gold.B, 2], ['Silver · Group A', s2.silver.A], ['Silver · Group B', s2.silver.B]]
      .forEach(([name, g, cut]) => { if (g.players.length) parts.push(block(name, table(g.players, g.matches, 5), { cut })); });
    if (d.SEMIS.length) parts.push('**Semifinals**\n' + d.SEMIS.map(m => line({ bo: 5, m })).join('\n'));
    if (d.FINAL) parts.push('**Grand Final**\n' + line({ bo: 7, m: d.FINAL }));
  } else {
    [['Team Mesoamerica', d.NEW_WORLD], ['Team Europe', d.OW_ACTIVE]].forEach(([name, list]) => {
      const rows = table(list, d.STAGE1, 3, true);
      parts.push(block(name, rows, { cut: 4, locked: lockedSet(rows) }));
    });
    parts.push('Top four of each side go to the Gold League, ranked by matches played, then wins, then games won. Tiebreaker: Prince of persia beat Not a theist 2-0. ✓ = Gold League place locked.');
  }
  parts.push('<https://aoe2autoscout.com/clash.html>');
  return parts.join('\n\n');
}

(async () => {
  const [, , file, earlier] = process.argv;
  const now = read(file);
  let fresh = [];
  if (earlier && fs.existsSync(earlier)) {
    const then = read(earlier);
    const data = d => JSON.stringify([d.STAGE1, d.STAGE2, d.SEMIS, d.FINAL]);
    if (data(then) === data(now)) return console.log('No result changed, so nothing to post.');
    const seen = new Set(results(then).map(r => JSON.stringify(r)));
    fresh = results(now).filter(r => !seen.has(JSON.stringify(r)));
  }
  let png = 'coc-standings.png';
  try { console.log(`Picture drawn, 1080x${await draw(now, png)}.`); }
  catch (e) { console.log('::warning::Could not draw the picture, sending text instead: ' + String(e.message).split('\n')[0]); png = null; }
  const content = png
    ? ['⚔️ **Clash of Continents standings**', fresh.slice(-10).map(line).join('\n'), '<https://aoe2autoscout.com/clash.html>'].filter(Boolean).join('\n')
    : message(now, fresh);
  if (content.length > 2000) throw new Error(`message is ${content.length} characters, over Discord's 2000`);
  if (process.env.PREVIEW === 'true') return console.log(content);
  if (!process.env.WEBHOOK) return console.log('::warning::COC_DISCORD_WEBHOOK is not set yet, so nothing was posted.');
  const payload = { content, allowed_mentions: { parse: [] } };
  let request = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) };
  if (png) {
    const form = new FormData();
    form.append('payload_json', JSON.stringify(payload));
    form.append('files[0]', new Blob([fs.readFileSync(png)], { type: 'image/png' }), 'coc-standings.png');
    request = { method: 'POST', body: form };
  }
  let res;
  try {
    res = await fetch(process.env.WEBHOOK.trim() + '?wait=true', request);
  } catch (e) { throw new Error('could not reach Discord'); }   // the original error can carry the webhook address
  if (!res.ok) throw new Error('Discord refused the post: HTTP ' + res.status);
  console.log('Posted.');
})().catch(e => { console.error(e.message); process.exit(1); });
