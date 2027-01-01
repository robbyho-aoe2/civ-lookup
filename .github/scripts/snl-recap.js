// Posts the SNL night recap to Discord. Same numbers as the summary on snl.html.
// Env: WEBHOOK (repo secret), PREVIEW ('true' = only print), NIGHT (a Saturday), PLAYERS (preview only, ids), SCHEDULED.
// For the next challenge change CHALLENGE, TITLE and UNITS here as well as in snl.html and snl-mark.js.
const CHALLENGE = '2027-01-02', TITLE = 'The Forgotten Four';
const WORKER = 'https://aoe2-quiz-scores.robbyho.workers.dev';
const API = 'https://data.aoe2companion.com/api';
const UNITS = [
  { key: 'fc', civ: 'Tatars', name: 'Flaming Camels', goal: 50, icon: '🐪', re: /flaming camel/i },
  { key: 'mt', civ: 'Khitans', name: 'Mounted Trebuchets', goal: 15, icon: '🔥', re: /mounted treb/i },
  { key: 'wc', civ: 'Shu', name: 'War Chariots', goal: 50, icon: '🏹', re: /war chariot/i },
  { key: 'ib', civ: 'Tupi', name: 'Ibirapema Warriors', goal: 50, icon: '⚔️', re: /ibirapema/i },
];

const env = process.env;
const preview = env.PREVIEW === 'true';
const nightAsked = /^\d{4}-\d{2}-\d{2}$/.test(env.NIGHT || '') ? env.NIGHT : CHALLENGE;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const plain = s => String(s).replace(/([\\_*~`|>\[\]])/g, '\\$1');   // a player's name must not format the message

async function getJson(url) {
  for (let n = 1; ; n++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'AoE2AutoScout/1.0' }, signal: AbortSignal.timeout(45000) });
      if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
      return await r.json();
    } catch (e) {
      if (n >= 4) throw e;
      await sleep(n * 15000);
    }
  }
}

// never let an error print the address
async function discord(options) {
  try { return await fetch(env.WEBHOOK, options); }
  catch (e) { throw new Error('The saved webhook is not a working address.'); }
}

async function main() {
  // asking for a webhook's details posts nothing, and shows whether the saved address is right
  if (preview && env.WEBHOOK) console.log(`Webhook check: Discord answered ${(await discord()).status} (200 means it is good).`);
  const night = await getJson(`${WORKER}/snl?night=${nightAsked}`);
  if (night.night !== nightAsked) throw new Error(`${nightAsked} is not a Saturday that can be read yet`);
  const from = Date.parse(night.start), to = Date.parse(night.end), now = Date.now();
  // the weekly timer only posts in the day and a half after the challenge night
  if (env.SCHEDULED === 'true' && (now < to || now > to + 36 * 36e5)) return console.log('Not the morning after the challenge, so nothing to post.');

  const given = preview ? (env.PLAYERS || '').split(',').map(Number).filter(Boolean).slice(0, 40) : [];
  const players = given.length ? given.map(id => ({ id, name: String(id) })) : night.players || [];
  if (!players.length) return console.log('Nobody signed up, so nothing to post.');

  const matches = new Map(), ids = players.map(p => p.id);
  for (let i = 0; i < ids.length; i += 4) {
    const list = [];
    for (let page = 1; page <= 25; page++) {
      const d = await getJson(`${API}/matches?profile_ids=${ids.slice(i, i + 4).join(',')}&page=${page}&per_page=40&language=en`);
      list.push(...(d.matches || []));
      if ((d.matches || []).length < 40 || Date.parse(d.matches[d.matches.length - 1].started) < from) break;
      await sleep(500);
    }
    for (const m of list) {
      const t = Date.parse(m.started);
      if (t < from || t > to || !/^(rm|ew)_team/.test(m.leaderboardId || '')) continue;
      if ((m.teams || []).length !== 2 || !m.teams.every(x => x.players.length === 3 || x.players.length === 4)) continue;
      matches.set(m.matchId, m);
    }
  }

  const tracked = new Set(ids), all = [];
  for (const m of matches.values()) for (const t of m.teams) if (t.players.some(p => tracked.has(p.profileId))) all.push({ m, team: t.players });
  if (!all.length) return console.log('No ranked 3v3 or 4v4 games for the players signed up, so nothing to post.');
  all.sort((a, b) => Date.parse(a.m.started) - Date.parse(b.m.started));
  const games = all.filter(g => g.team.some(p => UNITS.some(u => u.civ === p.civName)));

  const counts = new Map();
  let missing = 0;
  for (const g of games) {
    const id = g.m.matchId;
    if (!counts.has(id)) {
      let out = null;
      if (g.m.finished) {
        try {
          const a = await getJson(`${API}/matches/${id}/analysis?language=en`);
          if ((a.players || []).some(p => (p.queuedUnits || []).length)) {
            out = {};
            for (const p of a.players) {
              const row = out[p.profileId] = {};
              for (const u of p.queuedUnits || []) for (const k of UNITS) if (k.re.test(u.unit)) row[k.key] = (row[k.key] || 0) + (u.amount || 1);
            }
          }
        } catch (e) { console.log(`Match ${id}: ${e.message}`); }
        await sleep(1000);
      }
      counts.set(id, out);
      if (!out) missing++;
    }
    const data = counts.get(id);
    g.done = !!data && UNITS.filter(u => g.team.reduce((s, p) => s + ((data[p.profileId] || {})[u.key] || 0), 0) >= u.goal).length >= (g.team.length === 4 ? 4 : 3);
  }

  const who = new Map();
  for (const g of games) {
    const data = counts.get(g.m.matchId);
    if (!data) continue;
    for (const p of g.team) {
      const r = who.get(p.profileId) || who.set(p.profileId, { name: p.name, u: {}, top: {} }).get(p.profileId);
      for (const u of UNITS) {
        const n = (data[p.profileId] || {})[u.key];
        if (n) { r.u[u.key] = (r.u[u.key] || 0) + n; r.top[u.key] = Math.max(r.top[u.key] || 0, n); }
      }
    }
  }
  const rows = [...who.values()];
  const wins = new Set(all.filter(g => g.team[0].won === true).map(g => g.m.matchId)).size;
  const total = u => rows.reduce((s, r) => s + (r.u[u.key] || 0), 0);
  const best = u => rows.reduce((a, r) => (r.top[u.key] || 0) > (a ? a.top[u.key] || 0 : 0) ? r : a, null);
  const shouts = games.filter(g => g.done && g.team[0].won === true);
  const day = new Date(night.night + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' });
  const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const count = new Set(all.map(g => g.m.matchId)).size;

  const head = [`**SNL: ${TITLE}, ${day}${now < to ? ' (so far)' : ''}**`, `${many(count, 'team game')}, ${many(wins, 'win')}`];
  const shoutLines = shouts.length ? shouts.map(g => `🏆 Challenge complete: ${g.team.map(p => plain(p.name)).join(', ')} (${g.m.mapName || ''})`) : ['No team finished the challenge this time.'];
  const tail = [...UNITS.map(u => { const b = best(u); return `${u.icon} ${total(u).toLocaleString('en-US')} ${u.name}` + (b ? `, best game: ${plain(b.name)} with ${b.top[u.key]}` : ''); }),
    ...(missing ? [`${many(missing, 'game')} had no replay to count from yet.`] : []),
    `<https://aoe2autoscout.com/snl.html?night=${night.night}>`];
  const fit = lines => [...head, ...lines, ...tail].join('\n');
  const kept = [...shoutLines];
  let cut = 0;
  while (fit(cut ? [...kept, `and ${cut} more`] : kept).length > 2000 && kept.length) { kept.pop(); cut++; }
  const content = fit(cut ? [...kept, `and ${cut} more`] : kept);

  console.log('--- message ---\n' + content + '\n---------------');
  if (preview) return console.log('Preview only: nothing posted.');
  if (!env.WEBHOOK) throw new Error('No webhook: add the repo secret SNL_DISCORD_WEBHOOK.');
  const r = await discord({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content, allowed_mentions: { parse: [] } }) });
  if (!r.ok) throw new Error(`Discord answered ${r.status}`);   // never print the address
  console.log('Posted.');
}

main().catch(e => { console.error(e.message); process.exit(1); });
