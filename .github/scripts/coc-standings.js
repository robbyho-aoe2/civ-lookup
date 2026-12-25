// Posts the Clash of Continents standings to Discord after a result changes on clash.html.
// usage: node coc-standings.js <clash.html> [<earlier clash.html>]
// The webhook comes from the WEBHOOK environment variable (the COC_DISCORD_WEBHOOK repository secret) and is never printed.
// With an earlier copy of the page, nothing is posted unless the results differ. PREVIEW=true prints the message instead.
const fs = require('fs');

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

// Same order as the tables on the page: match wins, matches played, game difference, name.
function table(players, matches, bo) {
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
  return [...s.values()].sort((x, y) => y.w - x.w || y.played - x.played || (y.gw - y.gl) - (x.gw - x.gl) || x.n.localeCompare(y.n));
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

// A Gold League place is safe once at most 3 teammates can still finish level or ahead (8 matches each), as on the page.
const lockedSet = rows => new Set(rows.filter(r => rows.filter(o => o !== r && o.w + (8 - o.played) >= r.w).length <= 3).map(r => r.n));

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
      const rows = table(list, d.STAGE1, 3);
      parts.push(block(name, rows, { cut: 4, locked: lockedSet(rows) }));
    });
    parts.push('Top four of each side go to the Gold League. ✓ = Gold League place locked.');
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
  const content = message(now, fresh);
  if (content.length > 2000) throw new Error(`message is ${content.length} characters, over Discord's 2000`);
  if (process.env.PREVIEW === 'true') return console.log(content);
  if (!process.env.WEBHOOK) return console.log('::warning::COC_DISCORD_WEBHOOK is not set yet, so nothing was posted.');
  let res;
  try {
    res = await fetch(process.env.WEBHOOK.trim() + '?wait=true', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
    });
  } catch (e) { throw new Error('could not reach Discord'); }   // the original error can carry the webhook address
  if (!res.ok) throw new Error('Discord refused the post: HTTP ' + res.status);
  console.log('Posted.');
})().catch(e => { console.error(e.message); process.exit(1); });
