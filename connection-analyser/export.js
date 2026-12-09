// Connection Analyser: pulls your own LinkedIn data export (Settings > Data privacy > Download my data)
// using your existing LinkedIn login, extracts Connections.csv and hands it to the analyser.
// Runs only on the "Download my data" page, and only after you pressed "Get from LinkedIn".
(() => {
  if (!/\/mypreferences\/d\/download-my-data/.test(location.pathname)) return;
  const API = '/mysettings-api/settingsApiDataExport/';
  const CHECK_EVERY = 5 * 60 * 1000;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const visible = el => !!el && el.getClientRects().length > 0;

  // ---------- banner ----------
  let bar;
  const banner = (text, kind) => {
    if (!bar) {
      bar = document.createElement('div');
      bar.style.cssText = 'position:fixed;z-index:2147483647;top:70px;right:16px;max-width:380px;padding:12px 14px;border-radius:10px;font:14px/1.45 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25);color:#fff;white-space:pre-line';
      document.body.appendChild(bar);
    }
    bar.style.background = kind === 'warn' ? '#8a5a00' : kind === 'ok' ? '#1f6f43' : '#0b4f8a';
    bar.textContent = 'Connection Analyser\n' + text;
  };

  // ---------- LinkedIn status (uses your login; csrf token = JSESSIONID, as LinkedIn's own page does) ----------
  const csrf = () => { const m = document.cookie.match(/JSESSIONID="?([^";]+)"?/); return m ? m[1] : ''; };
  const fromPage = () => {
    for (const c of document.querySelectorAll('code')) {
      const t = c.textContent || '';
      if (t.includes('dataExportStatus')) { try { const j = JSON.parse(t); return j.data || j; } catch (e) { } }
    }
    return null;
  };
  const getStatus = async (fresh) => {
    if (!fresh) { for (let i = 0; i < 20; i++) { const p = fromPage(); if (p) return p; await sleep(500); } }
    const r = await fetch(API, { credentials: 'include', headers: { 'csrf-token': csrf(), 'accept': 'application/vnd.linkedin.normalized+json+2.1', 'x-restli-protocol-version': '2.0.0' } });
    if (!r.ok) { const p = fromPage(); if (p) return p; throw new Error('LinkedIn status check failed (' + r.status + ')'); }
    const j = await r.json();
    return j.data || j;
  };
  // which items the ready archive contains, as LinkedIn lists them on the page
  const readyText = () => { const m = (document.querySelector('main') || document.body).innerText || ''; const i = m.search(/available for download/i); return i < 0 ? '' : m.slice(i, i + 600); };
  const connectionsReady = () => /\bconnections\b/i.test(readyText().split(/download archive/i)[0]);
  // find any download link inside the status data
  const findUrl = (o) => {
    let hit = '';
    const walk = v => {
      if (hit || v == null) return;
      if (typeof v === 'string') { if (/^(https?:\/\/|\/)[^\s]*(download|export|archive|member-data|dms)/i.test(v)) hit = v; return; }
      if (typeof v === 'object') for (const k in v) walk(v[k]);
    };
    walk(o); return hit;
  };
  const isPending = s => /PENDING|IN_PROGRESS|PROCESSING|REQUESTED/i.test(String(s.dataExportStatus || '')) || fastOnly(s);
  const isReady = s => (/COMPLETE|READY|AVAILABLE|FINISH|SUCCESS/i.test(String(s.dataExportStatus || '')) || !!findUrl(s)) && connectionsReady();
  const fastOnly = s => /READY|AVAILABLE/i.test(String(s.dataExportStatus || '')) && !connectionsReady();

  // ---------- page buttons ----------
  const button = re => [...document.querySelectorAll('button,a')].filter(visible).find(b => re.test((b.textContent || '').replace(/\s+/g, ' ').trim()));

  const setState = patch => new Promise(res => chrome.storage.local.get({ caExport: {} }, ({ caExport }) => chrome.storage.local.set({ caExport: Object.assign({}, caExport, patch, { at: Date.now() }) }, res)));
  const save = csv => saveConnections(csv, 'Connections.csv (LinkedIn export)');
  const BG = location.hash === '#ca-bg';
  let caught = null, caughtWait = null;
  window.addEventListener('message', ev => {
    const d = ev.data; if (ev.source !== window || !d || !d.__ca) return;
    caught = d; if (caughtWait) caughtWait();
  });
  const waitCaught = ms => new Promise(res => { if (caught) return res(caught); const t = setTimeout(() => res(null), ms); caughtWait = () => { clearTimeout(t); res(caught); }; });
  async function useBuffer(buf) {
    const head = new Uint8Array(buf.slice(0, 2));
    const csv = (head[0] === 0x50 && head[1] === 0x4b) ? await csvFromZip(buf) : new TextDecoder().decode(buf);
    if (!/first name/i.test(csv)) throw new Error('This archive has no Connections.csv yet');
    await save(csv);
    await setState({ state: 'done', doneAt: Date.now(), error: '', checking: false });
    try { chrome.runtime.sendMessage({ type: 'ca-got-file' }); } catch (e) { }
    banner('Done! Your connections are loaded into the Connection Analyser.', 'ok');
  }
  const finish = keep => { try { chrome.runtime.sendMessage({ type: 'ca-done', keep: !!keep }); } catch (e) { } };

  async function pull(url) {
    banner('Your archive is ready. Downloading it with your LinkedIn login…');
    await setState({ state: 'loading' });
    const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 90000);
    const r = await fetch(url, { credentials: 'include', signal: ac.signal }).catch(e => { throw new Error(e.name === 'AbortError' ? 'LinkedIn took too long to send the archive' : 'Could not download the archive'); }).finally(() => clearTimeout(to));
    if (!r.ok) throw new Error('Download failed (' + r.status + ')');
    const buf = await r.arrayBuffer();
    const head = new Uint8Array(buf.slice(0, 2));
    const csv = (head[0] === 0x50 && head[1] === 0x4b) ? await csvFromZip(buf) : new TextDecoder().decode(buf);
    if (!/first name/i.test(csv)) throw new Error('The download did not contain Connections.csv');
    await save(csv);
    await setState({ state: 'done', doneAt: Date.now(), error: '' });
    banner('Done! Your connections are loaded into the Connection Analyser.', 'ok');
  }

  let busy = false, timer = 0;
  async function run() {
    if (busy) return; busy = true;
    let keep = false;
    try {
      banner('Checking your LinkedIn data export…');
      await setState({ lastCheck: Date.now() });
      let s = await getStatus();
      const key = String(s.lastRequested || '') + ':' + String(s.dataExportStatus || '');
      const st0 = await new Promise(res => chrome.storage.local.get({ caExport: {} }, r => res(r.caExport || {})));
      const tryIt = isReady(s) || (fastOnly(s) && st0.triedFor !== key);
      if (tryIt) {
        const url = findUrl(s);
        const dl = button(/download archive|^download$/i);
        if (url) { try { await pull(url); } catch (e) { if (!fastOnly(s)) throw e; await setState({ triedFor: key }); } if (!fastOnly(s)) return; }
        if (dl && dl.href) { try { await pull(dl.href); return; } catch (e) { if (!fastOnly(s)) throw e; await setState({ triedFor: key }); } }
        if (dl) {
          await new Promise(res => chrome.runtime.sendMessage({ type: 'ca-expect-download', key, requested: s.lastRequested || 0, fast: fastOnly(s) }, () => res()));
          await setState({ state: 'loading' });
          banner('Downloading your archive…');
          caught = null;
          dl.click();
          const got = await waitCaught(30000);
          if (got && got.kind === 'blob') {
            try { await useBuffer(await got.blob.arrayBuffer()); }
            catch (e) { if (fastOnly(s) && /Connections\.csv/.test(e.message)) { try { chrome.runtime.sendMessage({ type: 'ca-got-file' }); } catch (x) { } await setState({ state: 'pending', note: 'fast-checked', triedFor: key, requested: s.lastRequested || Date.now(), error: '' }); } else throw e; }
            return;
          }
          if (got && got.kind === 'url') { try { await pull(got.url); } catch (e) { if (fastOnly(s) && /Connections\.csv/.test(e.message)) await setState({ state: 'pending', note: 'fast-checked', triedFor: key, requested: s.lastRequested || Date.now(), error: '' }); else throw e; } return; }
          // nothing handed over by the page: the background catcher (Chrome downloads) handles it, with a time limit
          await sleep(8000);
          return;
        }
      }
      if (!isPending(s) && !isReady(s)) {
        const req = button(/^request archive$/i) || button(/request archive/i);
        if (!req) { await setState({ state: 'error', error: 'Could not find LinkedIn\'s "Request archive" button.' }); keep = !BG; return; }
        await setState({ state: 'requesting' });
        req.click();
        await sleep(4000);
        if (document.querySelector('input[type="password"]')) {
          await setState({ state: 'needs-login', error: 'LinkedIn wants your password to confirm the request.' });
          banner('LinkedIn wants your password to confirm. Type it in; the analyser takes it from there.', 'warn');
          keep = true; return;
        }
        s = await getStatus().catch(() => s);
      }
      await setState({ state: 'pending', requested: s.lastRequested || Date.now(), error: '', note: fastOnly(s) ? (st0.triedFor === key ? 'fast-checked' : 'fast') : '', lxStatus: String(s.dataExportStatus || '') });
      banner('Archive requested. LinkedIn is preparing it; the analyser checks every 5 minutes.');
      if (!BG) { clearTimeout(timer); timer = setTimeout(() => { busy = false; run(); }, CHECK_EVERY); }
    } catch (e) {
      await setState({ state: 'error', error: e.message });
      banner('Problem: ' + e.message, 'warn');
    } finally {
      busy = false;
      if (BG) finish(keep);
    }
  }

  chrome.storage.local.get({ caExport: null }, ({ caExport }) => {
    if (BG || location.hash === '#ca-export' || (caExport && caExport.state === 'needs-login')) run();
  });
})();
