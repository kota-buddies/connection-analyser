// Connection Analyzer: reads the people on YOUR Connections page (name, headline, profile link, connected date).
// LinkedIn's data export stopped including Connections.csv in December 2026, so this page is now the source.
// Runs only on /mynetwork/invite-connect/connections/, only after you press the button in the analyzer,
// one slow batch at a time, in a minimized window. "Stop" ends it at any point; Continue carries on.
(() => {
  if (!/\/mynetwork\/invite-connect\/connections/.test(location.pathname)) return;
  const KNOWN_IN_A_ROW = 8;    // newest first: this many already-saved people in a row means we have caught up.
                               // LinkedIn shows about 10 people before any scrolling, so a normal update hardly has to scroll
  const SAVE_EVERY = 5;        // batches between saves of the full list
  const IDLE_LIMIT = 5;        // batches with nobody new before giving up
  const HIDDEN_IDLE = 3;       // ... and before asking for the tab to be shown, if it is in the background
  const START_WINDOW = 15 * 60 * 1000; // a request older than this is not started by a later visit to the page
  const CSV_NAME = 'Connections (read from LinkedIn)';
  const HEADER = ['First Name', 'Last Name', 'URL', 'Email Address', 'Company', 'Position', 'Connected On'];

  // after 5 minutes hidden, Chrome fires a page's timers only once a minute, so the background worker keeps the time then
  const sleep = async ms => {
    const own = new Promise(r => setTimeout(r, ms));
    if (!document.hidden) return own;
    const asked = (async () => { try { return await chrome.runtime.sendMessage({ type: 'ca-wait', ms }); } catch (e) { } })();
    await Promise.race([own, asked.then(ok => ok === true ? 0 : own)]);
  };
  const get = k => new Promise(r => chrome.storage.local.get(k, r));
  const set = o => new Promise((res, rej) => chrome.storage.local.set(o, () => chrome.runtime.lastError ? rej(new Error(chrome.runtime.lastError.message)) : res()));
  const visible = el => !!el && el.getClientRects().length > 0;
  const num = n => n.toLocaleString('en-US');
  const slugOf = u => {
    const m = String(u || '').match(/(?:linkedin\.com|^)\/in\/([^/?#\s",]+)/i); if (!m) return '';
    try { return decodeURIComponent(m[1]).toLowerCase(); } catch (e) { return m[1].toLowerCase(); }
  };
  const slugsIn = text => { const out = new Set(); for (const m of String(text || '').matchAll(/linkedin\.com\/in\/[^/?#\s",]+/gi)) out.add(slugOf(m[0])); return out; };

  // ---------- banner ----------
  let bar, stopBtn;
  const banner = (text, kind) => {
    if (!bar) {
      bar = document.createElement('div');
      bar.style.cssText = 'position:fixed;z-index:2147483647;bottom:20px;right:20px;max-width:380px;padding:14px 16px;border-radius:12px;font:14px/1.45 system-ui,sans-serif;box-shadow:0 8px 28px rgba(0,0,0,.3);color:#fff;display:flex;flex-direction:column;gap:10px';
      const t = document.createElement('div'); t.style.whiteSpace = 'pre-line'; bar.appendChild(t);
      stopBtn = document.createElement('button'); stopBtn.textContent = 'Stop';
      stopBtn.style.cssText = 'align-self:flex-start;border:0;border-radius:8px;padding:7px 14px;font-weight:600;cursor:pointer;background:#fff;color:#0b4f8a';
      stopBtn.onclick = async () => { stopBtn.disabled = true; stopBtn.textContent = 'Stopping…'; const { caRead } = await get({ caRead: {} }); await set({ caRead: Object.assign({}, caRead, { active: false }) }); };
      bar.appendChild(stopBtn); document.body.appendChild(bar);
    }
    bar.style.background = kind === 'ok' ? '#1f6f43' : kind === 'warn' ? '#8a5a00' : '#0b4f8a';
    bar.firstChild.textContent = 'Connection Analyzer\n' + text;
    stopBtn.style.display = kind ? 'none' : '';
  };

  // ---------- reading the page (by meaning, not by LinkedIn's class names, which change often) ----------
  const LINKS = 'a[href*="/in/"]';
  const linesOf = el => (el.innerText || '').split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const noise = l => /^(connected on\b|message$|remove connection|more actions|member[’']s (name|occupation)|status is |[·•]?\s*(1st|2nd|3rd)\b|(view )?.*profile (picture|photo)$|view .*profile$)/i.test(l);
  const peopleIn = el => { const s = new Set(); for (const a of el.querySelectorAll(LINKS)) { const k = slugOf(a.getAttribute('href')); if (k) s.add(k); if (s.size > 1) break; } return s.size; };

  // the person's card: the largest box around the link that is still about that one person
  function cardOf(a) {
    let e = a;
    while (e.parentElement && !/^(MAIN|BODY)$/.test(e.parentElement.tagName) && peopleIn(e.parentElement) === 1) {
      e = e.parentElement;
      if (/connected on/i.test(e.textContent || '')) break;
    }
    return e;
  }
  function readCard(a, slug) {
    const card = cardOf(a);
    let name = '', headline = '';
    for (const l of [a, ...card.querySelectorAll(LINKS)]) { // the link text usually holds "name \n headline"
      const t = linesOf(l).filter(x => !noise(x)); if (!t.length) continue;
      if (!name) name = t[0];
      if (!headline) headline = t.slice(1).find(x => x !== name) || '';
    }
    if (!name) return null;
    const lines = linesOf(card);
    if (!headline) headline = lines.slice(lines.indexOf(name) + 1).find(x => x !== name && !noise(x)) || '';
    const d = lines.join('\n').match(/connected on\s+([^\n]+)/i);
    return { slug, name, headline, date: d ? d[1].trim() : '', url: 'https://www.linkedin.com/in/' + encodeURIComponent(slug) };
  }
  // people on the page that are not in `seen` yet, in page order
  function collect(seen) {
    const main = document.querySelector('main') || document.body, fresh = [];
    for (const a of main.querySelectorAll(LINKS)) {
      const slug = slugOf(a.getAttribute('href')); if (!slug || seen.has(slug)) continue;
      const p = readCard(a, slug); if (!p) continue;
      // a person's card has a connected date or a headline; anything else is some other profile link
      if (!p.date && !p.headline) continue;
      seen.set(slug, p); fresh.push(p);
    }
    return fresh;
  }
  const total = () => {
    for (const e of document.querySelectorAll('main *')) {
      if (e.children.length > 3) continue;
      const m = (e.textContent || '').trim().match(/^([\d,.\s]+)\s+connections?$/i); if (m) return +m[1].replace(/\D/g, '');
    }
    return 0;
  };
  function loadNext() {
    const btn = [...document.querySelectorAll('main button')].filter(visible).find(b => /^(show|load)\s+more(\s+results)?$/i.test((b.textContent || '').trim()));
    if (btn) { btn.click(); return; }
    const links = document.querySelectorAll('main ' + LINKS);
    let box = links[links.length - 1];
    while (box && !(box.scrollHeight > box.clientHeight + 5 && /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
    // a background tab does not animate or announce scrolling, so jump there and tell the page it scrolled
    const how = { behavior: document.hidden ? 'instant' : 'smooth' };
    const inner = box && box !== document.body && box !== document.documentElement ? box : null;
    if (inner) inner.scrollTo({ top: inner.scrollHeight, ...how });
    window.scrollTo({ top: document.documentElement.scrollHeight, ...how });
    if (document.hidden) { if (inner) inner.dispatchEvent(new Event('scroll')); document.dispatchEvent(new Event('scroll', { bubbles: true })); }
  }

  // wait only as long as LinkedIn needs to add people, not a fixed time
  async function moreLoaded(ms) {
    const count = () => document.querySelectorAll('main ' + LINKS).length, n = count(), end = performance.now() + ms;
    while (count() <= n && performance.now() < end) await sleep(300);
  }

  // ---------- saving: add new people on top of the saved list; people already in it keep their company, title and email ----------
  const cell = v => /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  function csvRow(p) {
    const w = p.name.split(' ');
    return [w[0], w.slice(1).join(' '), p.url, '', '', '', p.date].map(cell).join(',');
  }
  async function saveList(seen) {
    const { csv, headlines } = await get({ csv: '', headlines: {} });
    const have = slugsIn(csv), add = [...seen.values()].filter(p => !have.has(p.slug));
    const heads = Object.assign({}, headlines); for (const p of seen.values()) if (p.headline) heads[p.slug] = p.headline;
    const patch = { headlines: heads };
    if (add.length) {
      const old = (csv || HEADER.join(',')).replace(/\s*$/, '\n'); // new rows go at the end: the header (and any notes above it) and its column order stay
      const cols = columnsOf(old);
      patch.csv = old + add.map(p => reorder(p, cols)).join('\n') + '\n';
      patch.csvName = CSV_NAME;
    }
    patch.csvAt = Date.now();
    await set(patch);
  }
  // follow the saved file's own column order (older exports had no Company / Position / Email)
  function columnsOf(csv) {
    const line = csv.split(/\r?\n/).find(l => /first name/i.test(l) && /last name/i.test(l));
    return line ? line.replace(/^\uFEFF/, '').split(',').map(c => c.replace(/"/g, '').trim().toLowerCase()) : HEADER.map(h => h.toLowerCase());
  }
  function reorder(p, cols) {
    const std = HEADER.map(h => h.toLowerCase());
    if (cols.join() === std.join()) return csvRow(p);
    const w = p.name.split(' '), v = { 'first name': w[0], 'last name': w.slice(1).join(' '), url: p.url, 'connected on': p.date };
    return cols.map(c => cell(v[c] || '')).join(',');
  }

  // ---------- the run ----------
  async function begin() {
    const s = await get({ caRead: {}, caKnown: null, csv: '' });
    // Continuing an unfinished run: "already saved" means saved before that run began, otherwise
    // people between where it stopped and the older list would be skipped for good.
    if (Array.isArray(s.caKnown)) return new Set(s.caKnown);
    const known = slugsIn(s.csv);
    const patch = { caKnown: [...known] }; if (known.size) patch.baseline = [...known]; // for "new since last sync"
    await set(patch);
    return known;
  }
  let run = null, running = false; // `run` outlives a stop, so Continue carries on from the same place in this tab
  async function loop() {
    if (!run) run = { known: await begin(), seen: new Map(), t: 0, added: 0, streak: 0, lastDate: Infinity, newestFirst: true, spent: 0, skipped: 0 };
    const R = run, seen = R.seen;
    let idle = 0, round = 0;
    const progress = async patch => {
      const { caRead } = await get({ caRead: {} });
      await set({ caRead: Object.assign({}, caRead, { total: R.t || caRead.total || 0, seen: seen.size, reached: Math.max(caRead.reached || 0, seen.size), added: R.added, pace: seen.size > R.skipped + 30 ? Math.round(R.spent / (seen.size - R.skipped)) : 0, at: Date.now() }, patch) });
    };
    const finish = async (patch, text, kind) => {
      await saveList(seen);
      if (patch.done) { await new Promise(r => chrome.storage.local.remove('caKnown', r)); run = null; }
      await progress(Object.assign({ active: false, needs: '' }, patch));
      banner(text, kind);
      if (patch.done) try { chrome.runtime.sendMessage({ type: 'ca-read-done' }); } catch (e) { }
    };
    const stopped = async () => {
      const { caRead } = await get({ caRead: {} }); if (caRead.active) return false;
      if (!caRead.at) { run = null; banner('Cancelled: another list was opened in the analyzer.', 'warn'); return true; } // nothing from this run may touch the new list
      await finish({ done: false }, 'Stopped. ' + num(R.added) + ' new connections saved. Leave this window open and press Continue in the analyzer to carry on from here.', 'warn');
      return true;
    };
    await sleep(3000);
    while (true) {
      if (await stopped()) return;
      const began = Date.now();
      R.t = R.t || total();
      const fresh = collect(seen), t = R.t; let caughtUp = false;
      for (const p of fresh) {
        const when = Date.parse(p.date);
        if (when) { if (when > R.lastDate) R.newestFirst = false; R.lastDate = when; }
        if (R.known.has(p.slug)) R.streak++; else { R.streak = 0; R.added++; }
        if (R.newestFirst && R.streak >= KNOWN_IN_A_ROW) caughtUp = true;
      }
      idle = fresh.length ? 0 : idle + 1;
      await progress({ needs: '' });
      if (caughtUp) { await finish({ done: true, error: '' }, 'Up to date: ' + num(R.added) + ' new connections saved.', 'ok'); return; }
      if (t && seen.size >= t) { await finish({ done: true, error: '' }, 'Finished: read all ' + num(seen.size) + ' connections.', 'ok'); return; }
      // LinkedIn's total can include a few people it never lists, so allow a small gap
      if (idle >= HIDDEN_IDLE && t && seen.size >= t * 0.98) { await finish({ done: true, error: '' }, 'Finished: read ' + num(seen.size) + ' connections.', 'ok'); return; }
      if (idle >= HIDDEN_IDLE && document.hidden) {
        // nothing more arrives in the background: that is not the end of the list, so save, ask for the tab to be shown, and wait
        await saveList(seen); banner('Paused: LinkedIn stopped loading people while this window is minimized. Leave it open for a moment to continue.');
        while (document.hidden) { if (await stopped()) return; await progress({ needs: 'view' }); await sleep(2000); }
        idle = 0; await progress({ needs: '' });
      }
      if (idle >= IDLE_LIMIT) {
        if (!seen.size) { await finish({ done: false, error: 'No connections could be read. LinkedIn may have changed the page.' }, 'No connections could be read from this page. LinkedIn may have changed it.', 'warn'); return; }
        const how = num(seen.size) + (t ? ' of ' + num(t) : '');
        await finish({ done: false, error: 'LinkedIn stopped loading more people after ' + how + '.' }, 'LinkedIn stopped loading after ' + how + '. What was read is saved.', 'warn'); return;
      }
      if (++round === 1 || round % SAVE_EVERY === 0) await saveList(seen); // the first batch at once, so analytics has something to show
      const { caRead: { reached = 0 } } = await get({ caRead: {} });
      if (seen.size < reached) banner('Scrolling back down to your place: ' + num(seen.size) + ' of ' + num(reached) + '. These people are already saved.');
      else banner('Reading your connections: ' + num(seen.size) + (t ? ' of ' + num(t) : '') + ', ' + num(R.added) + ' new.');
      loadNext();
      await moreLoaded(8000);
      const back = seen.size < ((await get({ caRead: {} })).caRead.reached || 0); // passing people already saved by a run whose window was closed
      await sleep(back ? 400 : 2000 + Math.random() * 1500); // a pause between batches, on purpose
      if (back) R.skipped = seen.size; else R.spent += Date.now() - began;
    }
  }

  async function start() {
    if (running) return; running = true;
    try {
      const { caRead } = await get({ caRead: {} });
      if (!caRead.active || Date.now() - (caRead.at || 0) > START_WINDOW) return;
      if (stopBtn) { stopBtn.disabled = false; stopBtn.textContent = 'Stop'; }
      await loop();
    } catch (e) {
      banner('Problem: ' + e.message, 'warn');
      const s = await get({ caRead: {} }); await set({ caRead: Object.assign({}, s.caRead, { active: false, error: e.message, at: Date.now() }) }).catch(() => { });
    } finally { running = false; }
  }
  chrome.runtime.onMessage.addListener((m, sender, reply) => { if (m && m.type === 'ca-resume' && run && !running) { reply(true); start(); } });
  if (document.readyState === 'complete') start(); else window.addEventListener('load', start);
})();
