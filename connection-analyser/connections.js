// Connection Analyser: reads name + headline from YOUR Connections page, slowly, while you allow it.
// Runs only on /mynetwork/invite-connect/connections/ and only when started from Settings.
(() => {
  if (!/\/mynetwork\/invite-connect\/connections/.test(location.pathname)) return;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const get = k => new Promise(r => chrome.storage.local.get(k, r));
  const set = o => new Promise(r => chrome.storage.local.set(o, r));
  const visible = el => !!el && el.getClientRects().length > 0;
  const slugOf = u => { const m = String(u || '').match(/linkedin\.com\/in\/([^/?#\s"]+)/i) || String(u || '').match(/^\/in\/([^/?#\s"]+)/i); return m ? decodeURIComponent(m[1]).toLowerCase() : ''; };

  let bar, stopBtn;
  const banner = (text, kind) => {
    if (!bar) {
      bar = document.createElement('div');
      bar.style.cssText = 'position:fixed;z-index:2147483647;bottom:20px;right:20px;max-width:380px;padding:14px 16px;border-radius:12px;font:14px/1.45 system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.3);color:#fff;display:flex;flex-direction:column;gap:10px';
      const t = document.createElement('div'); bar.appendChild(t);
      stopBtn = document.createElement('button'); stopBtn.textContent = 'Stop';
      stopBtn.style.cssText = 'align-self:flex-start;border:0;border-radius:8px;padding:7px 14px;font-weight:600;cursor:pointer;background:#fff;color:#0b4f8a';
      stopBtn.onclick = async () => { const { caRead } = await get({ caRead: {} }); await set({ caRead: Object.assign({}, caRead, { active: false }) }); };
      bar.appendChild(stopBtn); document.body.appendChild(bar);
    }
    bar.style.background = kind === 'ok' ? '#1f6f43' : kind === 'warn' ? '#8a5a00' : '#0b4f8a';
    bar.firstChild.textContent = 'Connection Analyser\n' + text; bar.firstChild.style.whiteSpace = 'pre-line';
    stopBtn.style.display = kind ? 'none' : '';
  };

  const total = () => { const h = [...document.querySelectorAll('main h1, main h2, main h3, main header *')].map(e => e.textContent || '').find(t => /[\d,]+\s+connections/i.test(t)); return h ? +h.match(/([\d,]+)\s+connections/i)[1].replace(/,/g, '') : 0; };
  // each person on the page = a profile link whose text has their name and headline on separate lines
  function collect(map) {
    let added = 0;
    for (const a of document.querySelectorAll('main a[href*="/in/"]')) {
      const s = slugOf(a.getAttribute('href')); if (!s) continue;
      const lines = (a.innerText || '').split('\n').map(l => l.trim()).filter(Boolean);
      if (lines.length < 2) continue;
      const headline = lines.slice(1).find(l => !/^connected on/i.test(l) && !/profile picture/i.test(l) && l !== lines[0]);
      if (!headline) continue;
      if (map[s] !== headline) { if (!map[s]) added++; map[s] = headline; }
    }
    return added;
  }
  const loadMore = () => [...document.querySelectorAll('main button')].filter(visible).find(b => /^(show|load)\s+more(\s+results)?$/i.test((b.textContent || '').trim()));

  let running = false;
  async function run() {
    if (running) return; running = true;
    try { await loop(); } finally { running = false; }
  }
  async function loop() {
    let { caRead, headlines } = await get({ caRead: {}, headlines: {} });
    if (!caRead.active) return;
    const map = headlines || {};
    let idle = 0, t = 0;
    await sleep(3000);
    while (true) {
      ({ caRead } = await get({ caRead: {} }));
      if (!caRead.active) { banner('Stopped. ' + Object.keys(map).length.toLocaleString() + ' headlines saved. Continue any time from Settings.', 'warn'); break; }
      t = t || total();
      const added = collect(map);
      await set({ headlines: map, caRead: Object.assign({}, caRead, { total: t || caRead.total || 0, count: Object.keys(map).length, at: Date.now() }) });
      banner('Reading headlines slowly: ' + Object.keys(map).length.toLocaleString() + (t ? ' of ' + t.toLocaleString() : '') + '.\nKeep this tab open (you can use other tabs).');
      idle = added ? 0 : idle + 1;
      if ((t && Object.keys(map).length >= t) || idle >= 6) {
        await set({ caRead: Object.assign({}, caRead, { active: false, done: true, count: Object.keys(map).length, at: Date.now() }) });
        banner('Finished: ' + Object.keys(map).length.toLocaleString() + ' headlines saved to the Connection Analyser.', 'ok');
        break;
      }
      const more = loadMore();
      if (more) more.click(); else window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
      await sleep(4000 + Math.random() * 5000); // slow on purpose
    }
  }
  if (location.hash === '#ca-read') history.replaceState(history.state, '', location.pathname + location.search);
  const go = () => run().catch(e => banner('Problem: ' + e.message, 'warn'));
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go);
  chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.caRead && ch.caRead.newValue && ch.caRead.newValue.active && !(ch.caRead.oldValue || {}).active) go(); });
})();
