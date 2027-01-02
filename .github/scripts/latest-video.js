// Writes latest-video.json with the channel's newest full video, for the box on Console Live.
// Read from the channel's Videos tab, which leaves out Shorts and streams (YouTube's feed is often down).
const fs = require('fs');
const CHANNEL = 'https://www.youtube.com/@Fastcastleandchill/videos', FILE = 'latest-video.json';

(async () => {
  const res = await fetch(CHANNEL, { headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'en-US,en', Cookie: 'CONSENT=YES+1; SOCS=CAI' } });
  const page = await res.text();
  const data = page.match(/ytInitialData\s*=\s*(\{.*?\});<\/script>/s);
  if (!data) throw new Error(`no video list on the page (HTTP ${res.status})`);

  const found = [];   // in page order, newest first
  (function walk(x) {
    if (!x || typeof x !== 'object') return;
    const a = x.lockupViewModel, b = x.videoRenderer;
    if (a) found.push({ id: a.contentId, title: a.metadata?.lockupMetadataViewModel?.title?.content, all: JSON.stringify(a) });
    else if (b) found.push({ id: b.videoId, title: b.title?.runs?.[0]?.text, all: JSON.stringify(b) });
    else Object.values(x).forEach(walk);
  })(JSON.parse(data[1]));

  // a premiere that hasn't started is listed first, and there's nothing to watch yet
  const v = found.find(f => /^[\w-]{11}$/.test(f.id || '') && f.title && !/Premieres|Scheduled for|UPCOMING/.test(f.all));
  if (!v) throw new Error('no playable video found');
  const next = JSON.stringify({ id: v.id, title: v.title.replace(/\s+/g, ' ').trim() }) + '\n';
  const old = fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8') : '';
  if (old === next) return console.log('no change:', v.id);
  fs.writeFileSync(FILE, next);
  console.log('new video:', next.trim());
})().catch(e => { console.error(e.message); process.exit(1); });
