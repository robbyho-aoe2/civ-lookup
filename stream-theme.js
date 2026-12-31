// Stream page colours: ?theme=diamond swaps this channel's gold and teal for diamond blue. Without it nothing changes.
// The stream pages (and the scripts that draw into them) write their colours out in place, so this rewrites them where
// they appear: in <style> blocks and style="" attributes, including ones added later.
(() => {
  if (new URLSearchParams(location.search).get('theme') !== 'diamond') return;
  const HEX = {
    // gold, and the darker gold of the borders
    eec461: 'a8ecff', 966622: '3a87bd', ffd27a: 'd6f6ff', '5b3b10': '0f3d63', '5b3a10': '0f3d63', e8d9a8: 'cbeeff',
    // text
    f4efe0: 'eef8ff', b9b09a: '9db7cc', d9d2c0: 'd0e3f0', '9fb6bd': '9db7cc',
    // the other team: lavender, so it still reads apart from the blue
    '86aacb': 'b9a9ee', cfe6fa: 'e2dcff', '2f4e68': '453a73',
    // teal
    '40c4b6': '6fd3ff', '7fd8ce': 'b5eaff',
    // backgrounds
    '14110d': '0b1524', '0b0908': '050a12', '0d0b09': '070d17',
    // queue list
    '8f8578': '7f97ad', ede8dd: 'e8f4ff', '362e24': '1d3348', '7a5f1e': '2e6f9c', '4a3f2c': '2a4a66',
    '2a2213': '10273a', '1f1a15': '0e1a29', fbbf24: 'a8ecff',
    // the colour bar under the name
    ba4e5f: '2b6cb0', be8441: '3a87bd', c2b545: '55aede', '5db97c': '7fd0f0', '4fa5bc': 'a8ecff', '8b5cae': 'e2f8ff',
  };
  const triple = h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)).join(',');
  const RGB = {};
  for (const [from, to] of Object.entries(HEX)) RGB[triple(from)] = triple(to);
  Object.assign(RGB, { '236,128,52': '64,160,255', '96,142,178': '150,130,230', '64,196,182': '111,211,255', '10,8,6': '6,12,22' });
  const swap = s => s
    .replace(/#([0-9a-f]{6})\b/gi, (all, h) => HEX[h.toLowerCase()] ? '#' + HEX[h.toLowerCase()] : all)
    .replace(/(rgba?\(\s*)(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/gi, (all, open, r, g, b) => RGB[`${r},${g},${b}`] ? open + RGB[`${r},${g},${b}`] : all);
  const style = el => { const s = swap(el.textContent); if (s !== el.textContent) el.textContent = s; };
  const attr = el => { const a = el.getAttribute('style'); if (a) { const s = swap(a); if (s !== a) el.setAttribute('style', s); } };
  const visit = el => {
    if (el.nodeType !== 1) { if (el.parentNode && el.parentNode.nodeName === 'STYLE') style(el.parentNode); return; }
    if (el.nodeName === 'STYLE') style(el);
    attr(el);
    el.querySelectorAll('style').forEach(style);
    el.querySelectorAll('[style]').forEach(attr);
  };
  visit(document.documentElement);
  new MutationObserver(list => list.forEach(m => m.type === 'attributes' ? attr(m.target) : m.addedNodes.forEach(visit)))
    .observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] });
})();
