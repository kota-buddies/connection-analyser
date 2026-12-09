// LinkedIn Message Helper (runs on linkedin.com from document_start)
// The analyser saves {slug, msg} before opening a profile (LinkedIn strips anything added to the address).
// On that profile this opens the person's message box with your text filled in. It NEVER clicks Send.
(() => {
  const KEY = '#ca-msg=';
  const PENDING = 'ca-pending-msg';
  const DAILY_WARN = 25;
  // 1) catch the message as early as possible (before LinkedIn rewrites the address)
  try {
    if (location.hash.startsWith(KEY)) sessionStorage.setItem(PENDING, JSON.stringify({ msg: decodeURIComponent(location.hash.slice(KEY.length)), t: Date.now(), slug: slugOf(location.pathname) }));
  } catch (e) { }
  function slugOf(path) { const m = String(path || '').match(/\/in\/([^/?#]+)/i); return m ? decodeURIComponent(m[1]).toLowerCase() : ''; }

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const visible = el => !!el && el.getClientRects().length > 0;
  const waitFor = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < ms) { const v = fn(); if (v) return v; await sleep(250); } return null; };
  const copy = async t => { try { await navigator.clipboard.writeText(t); return true; } catch (e) { return false; } };

  let bar;
  const banner = (text, kind) => {
    if (!document.body) return;
    if (!bar) {
      bar = document.createElement('div');
      bar.style.cssText = 'position:fixed;z-index:2147483647;top:70px;right:16px;max-width:360px;padding:12px 38px 12px 14px;border-radius:10px;font:14px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25);color:#fff';
      const x = document.createElement('button'); x.textContent = '×'; x.setAttribute('aria-label', 'Close');
      x.style.cssText = 'position:absolute;top:6px;right:8px;border:0;background:none;color:#fff;font-size:20px;cursor:pointer';
      x.onclick = () => { bar.remove(); bar = null; };
      bar.appendChild(x); bar.appendChild(document.createElement('span')); document.body.appendChild(bar);
    }
    bar.style.background = kind === 'warn' ? '#b3261e' : kind === 'ok' ? '#1f6f43' : '#0b4f8a';
    bar.lastChild.textContent = text;
  };
  const bump = () => new Promise(res => {
    const today = new Date().toDateString();
    chrome.storage.local.get({ day: '', n: 0, msgLimit: DAILY_WARN }, s => {
      const n = (s.day === today ? s.n : 0) + 1;
      chrome.storage.local.set({ day: today, n }, () => res({ n, limit: s.msgLimit || DAILY_WARN }));
    });
  });

  // the person's own Message link (not "Message with Premium"), as LinkedIn builds it
  const findMessageLink = () => {
    const els = [...document.querySelectorAll('main a[href*="/messaging/compose/"], main button')].filter(visible);
    return els.find(e => e.tagName === 'A' && /^message$/i.test((e.textContent || '').trim()))
      || els.find(e => e.tagName === 'A' && !/premium/i.test(e.textContent || ''))
      || els.find(e => /^(send a )?message\b/i.test((e.getAttribute('aria-label') || '').trim()) || /^message$/i.test((e.textContent || '').trim()));
  };
  const findBox = () => [...document.querySelectorAll('.msg-form__contenteditable[contenteditable="true"], div[role="textbox"][contenteditable="true"]')].filter(visible).pop();
  const typeInto = (box, msg) => {
    box.focus();
    const sel = window.getSelection(), r = document.createRange();
    r.selectNodeContents(box); sel.removeAllRanges(); sel.addRange(r);
    let ok = false; try { ok = document.execCommand('insertText', false, msg); } catch (e) { }
    if (!ok || !(box.textContent || '').trim()) {
      box.innerHTML = '';
      msg.split('\n').forEach(line => { const p = document.createElement('p'); if (line) p.textContent = line; else p.appendChild(document.createElement('br')); box.appendChild(p); });
      box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: msg }));
    }
    return (box.textContent || '').trim().length > 0;
  };

  let busy = false;
  async function run(msg) {
    if (busy) return; busy = true;
    try {
      banner('Opening the message box…');
      const link = await waitFor(findMessageLink, 15000);
      if (!link) { await copy(msg); banner('No Message button here (you may not be connected). Your message is copied: open the chat and paste with Ctrl+V.', 'warn'); return; }
      // Let LinkedIn pre-fill it natively: its compose link accepts body=
      if (link.tagName === 'A' && link.href) { try { const u = new URL(link.href); u.searchParams.set('body', msg); link.href = u.toString(); } catch (e) { } }
      link.click();
      const box = await waitFor(findBox, 12000);
      if (!box) {
        if (/\/messaging\//.test(location.pathname)) return; // moved to the messaging page; picked up there
        await copy(msg); banner('The message box did not open in time. Your message is copied: click Message and paste with Ctrl+V.', 'warn'); return;
      }
      await waitFor(() => (box.textContent || '').trim().length > 0, 2500);
      if (!(box.textContent || '').trim()) { if (!typeInto(box, msg)) { await copy(msg); banner('Could not type it in. Your message is copied: paste it with Ctrl+V.', 'warn'); return; } }
      const { n, limit } = await bump();
      banner('Message is ready. Read it, then click Send yourself.' + (n > limit ? '  You have prepared ' + n + ' today, over your limit of ' + limit + '. LinkedIn may restrict accounts that send many similar messages.' : '  (' + n + ' of ' + limit + ' today)'), n > limit ? 'warn' : 'ok');
    } finally { busy = false; }
  }

  async function check() {
    const slug = slugOf(location.pathname);
    let msg = null;
    try { const p = JSON.parse(sessionStorage.getItem(PENDING) || 'null'); if (p && Date.now() - p.t < 180000 && (!p.slug || !slug || p.slug === slug || /\/messaging\//.test(location.pathname))) msg = p.msg; } catch (e) { }
    if (!msg) {
      const { caPending } = await new Promise(r => chrome.storage.local.get({ caPending: null }, r));
      if (caPending && Date.now() - caPending.t < 180000 && slug && caPending.slug === slug) msg = caPending.msg;
    }
    if (!msg) return;
    sessionStorage.removeItem(PENDING); chrome.storage.local.remove('caPending');
    if (/\/messaging\//.test(location.pathname)) { // landed on the full messaging page
      const box = await waitFor(findBox, 12000);
      if (box && !(box.textContent || '').trim()) typeInto(box, msg);
      if (box) { const { n, limit } = await bump(); banner('Message is ready. Read it, then click Send yourself. (' + n + ' of ' + limit + ' today)', 'ok'); }
      return;
    }
    run(msg);
  }
  const start = () => { check(); let last = location.href; setInterval(() => { if (location.href !== last) { last = location.href; check(); } }, 700); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
