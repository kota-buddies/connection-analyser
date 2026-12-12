// Connection Analyser background worker
// - toolbar icon opens the analyser
// - "sync": checks / requests / pulls your LinkedIn data export in a background tab that closes itself
// - while an archive is pending, re-checks every 5 minutes (chrome.alarms), even if the analyser is closed
importScripts('zip.js');
const EXPORT_URL = 'https://www.linkedin.com/mypreferences/d/download-my-data#ca-bg';

chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL('analyser.html');
  const tabs = await chrome.tabs.query({}).catch(() => []);
  const t = tabs.find(x => x.url && x.url.startsWith(url));
  if (t) { chrome.tabs.update(t.id, { active: true }); chrome.windows.update(t.windowId, { focused: true }); }
  else chrome.tabs.create({ url });
});

const setState = async (patch) => {
  const { caExport } = await chrome.storage.local.get('caExport');
  await chrome.storage.local.set({ caExport: Object.assign({}, caExport || {}, patch, { at: Date.now() }) });
};

async function runSync() {
  const { caBgTab, caBgAt } = await chrome.storage.session.get(['caBgTab', 'caBgAt']).catch(() => ({}));
  if (caBgTab) {
    let alive = false; try { await chrome.tabs.get(caBgTab); alive = true; } catch (e) { }
    if (alive && Date.now() - (caBgAt || 0) < 120000) return; // one is genuinely running
    if (alive) chrome.tabs.remove(caBgTab).catch(() => { }); // old stuck tab: replace it
  }
  const { caExport } = await chrome.storage.local.get('caExport');
  const st = (caExport || {}).state;
  // a previous attempt that never finished must not block this one
  await setState(Object.assign({ checking: true, lastCheck: Date.now(), error: '', file: '' }, (st === 'loading' || st === 'requesting') ? { state: 'checking' } : {}));
  const tab = await chrome.tabs.create({ url: EXPORT_URL, active: false });
  await chrome.storage.session.set({ caBgTab: tab.id, caBgAt: Date.now() }).catch(() => { });
  chrome.alarms.create('ca-watch', { delayInMinutes: 1.5 });
}

// Watchdog (alarms survive the background worker being put to sleep; timers do not)
async function watchdog() {
  const { caExport } = await chrome.storage.local.get('caExport');
  const x = caExport || {};
  const { caBgTab, caDlId } = await chrome.storage.session.get(['caBgTab', 'caDlId']).catch(() => ({}));
  if (caDlId) { // a download is still coming in: give it more time
    const [it] = await chrome.downloads.search({ id: caDlId }).catch(() => []);
    if (it && it.state === 'in_progress') { chrome.alarms.create('ca-watch', { delayInMinutes: 1 }); return; }
    if (it && it.state === 'complete') { await downloadedFile(it); return; }
  }
  const age = Date.now() - (x.at || 0);
  if (x.state === 'loading' && age > 60000) {
    await setState({ state: 'downloaded', checking: false, error: 'LinkedIn saved the archive as a normal download.' });
  } else if ((x.checking || x.state === 'checking' || x.state === 'requesting') && age > 60000) {
    let url = ''; if (caBgTab) { try { url = (await chrome.tabs.get(caBgTab)).url || ''; } catch (e) { } }
    const signedOut = /linkedin\.com\/(login|checkpoint|uas|authwall)/.test(url);
    await setState({ checking: false, state: signedOut ? 'needs-login' : 'error', error: signedOut ? 'LinkedIn wants you to sign in again.' : 'LinkedIn did not answer in time.' });
    if (caBgTab && !signedOut) chrome.tabs.remove(caBgTab).catch(() => { });
  } else if (x.checking || x.state === 'loading') { chrome.alarms.create('ca-watch', { delayInMinutes: 1 }); return; }
  await chrome.storage.session.remove(['caBgTab', 'caBgAt']).catch(() => { });
}
async function downloadedFile(it) {
  const { caExport } = await chrome.storage.local.get('caExport');
  if (caExport && caExport.state === 'done' && Date.now() - (caExport.doneAt || 0) < 180000) return; // already loaded from the page
  await setState({ state: 'downloaded', file: it.filename || '', dlId: it.id, checking: false, error: '' });
  await chrome.storage.session.remove(['caDlId', 'caBgTab', 'caBgAt']).catch(() => { });
}
chrome.downloads.onChanged.addListener(async d => {
  if (!d.state) return;
  const { caDlId } = await chrome.storage.session.get('caDlId').catch(() => ({}));
  if (d.id !== caDlId) return;
  if (d.state.current === 'complete') { const [it] = await chrome.downloads.search({ id: d.id }).catch(() => []); if (it) await downloadedFile(it); }
  if (d.state.current === 'interrupted') { await setState({ state: 'error', error: 'The download from LinkedIn was interrupted.', checking: false }); await chrome.storage.session.remove(['caDlId', 'caBgTab', 'caBgAt']).catch(() => { }); }
});

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m && m.type === 'ca-expect-download') { chrome.storage.session.set({ caExpect: Date.now() + 90000, caExpectInfo: { key: m.key, requested: m.requested, fast: !!m.fast } }).then(() => reply && reply(true)); return true; }
  if (m && m.type === 'ca-sync') runSync();
  if (m && m.type === 'ca-read-start') chrome.tabs.create({ url: 'https://www.linkedin.com/mynetwork/invite-connect/connections/#ca-read', active: true });
  if (m && m.type === 'ca-got-file') {
    // the page handed us the archive: remove the duplicate normal download
    setTimeout(async () => { const { caDlId } = await chrome.storage.session.get('caDlId').catch(() => ({})); if (caDlId) { chrome.downloads.cancel(caDlId).catch(() => { }); chrome.downloads.removeFile(caDlId).catch(() => { }); chrome.downloads.erase({ id: caDlId }).catch(() => { }); chrome.storage.session.remove(['caDlId', 'caExpect']).catch(() => { }); } }, 1500);
  }
  if (m && m.type === 'ca-done' && sender.tab) {
    chrome.storage.session.remove(['caBgTab', 'caBgAt']).catch(() => { });
    setState({ checking: false });
    if (!m.keep) chrome.tabs.remove(sender.tab.id).catch(() => { });
  }
  if (m && m.type === 'ca-show-linkedin') {
    chrome.storage.session.get('caBgTab').then(({ caBgTab }) => {
      if (caBgTab) chrome.tabs.update(caBgTab, { active: true }).catch(() => chrome.tabs.create({ url: EXPORT_URL }));
      else chrome.tabs.create({ url: EXPORT_URL.replace('#ca-bg', '#ca-export') });
    });
  }
});

// keep checking while LinkedIn prepares the archive
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local' || !ch.caExport) return;
  const s = (ch.caExport.newValue || {}).state;
  if (s === 'pending') chrome.alarms.create('ca-sync', { periodInMinutes: 5 });
  if (s === 'done' || s === 'downloaded') chrome.alarms.clear('ca-sync');
});
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'ca-sync') runSync(); if (a.name === 'ca-watch') watchdog(); });

// When the background tab presses "Download archive", catch the file, read it here and load it.
chrome.downloads.onCreated.addListener(async (item) => {
  const { caExpect, caExpectInfo } = await chrome.storage.session.get(['caExpect', 'caExpectInfo']).catch(() => ({}));
  const info = caExpectInfo || {};
  if (!caExpect || Date.now() > caExpect) return;
  // Only a download that comes from LinkedIn (its own page or its servers) can be the archive; never touch any other download.
  const fromLinkedIn = [item.url, item.finalUrl, item.referrer].some(u => /^(blob:)?https:\/\/([a-z0-9-]+\.)*(linkedin|licdn)\.com([\/:]|$)/i.test(u || ''));
  if (!fromLinkedIn) return;
  const url = item.finalUrl || item.url || '';
  await chrome.storage.session.set({ caDlId: item.id }).catch(() => { });
  if (/^blob:|^data:/.test(url)) return; // finished in downloads.onChanged / watchdog
  await chrome.storage.session.remove('caExpect').catch(() => { });
  try {
    const ac = new AbortController(); const to = setTimeout(() => ac.abort(), 90000);
    const r = await fetch(url, { credentials: 'include', signal: ac.signal }).finally(() => clearTimeout(to));
    if (!r.ok) throw new Error('Download failed (' + r.status + ')');
    const buf = await r.arrayBuffer();
    const head = new Uint8Array(buf.slice(0, 2));
    const csv = (head[0] === 0x50 && head[1] === 0x4b) ? await csvFromZip(buf) : new TextDecoder().decode(buf);
    if (!/first name/i.test(csv)) throw new Error('This archive has no Connections.csv yet');
    await saveConnections(csv, 'Connections.csv (LinkedIn export)');
    await setState({ state: 'done', doneAt: Date.now(), error: '', checking: false });
    // we have the data; don't leave a copy in Downloads
    await chrome.storage.session.remove('caDlId').catch(() => { });
    chrome.downloads.cancel(item.id).catch(() => { }).finally(() => chrome.downloads.erase({ id: item.id }).catch(() => { }));
  } catch (e) {
    if (info.fast && /Connections\.csv/i.test(e.message)) {
      // the quick archive really has no connections: discard it and keep waiting for the larger one
      chrome.downloads.cancel(item.id).catch(() => { }).finally(() => chrome.downloads.erase({ id: item.id }).catch(() => { }));
      chrome.downloads.removeFile(item.id).catch(() => { });
      await chrome.storage.session.remove('caDlId').catch(() => { });
      await setState({ state: 'pending', note: 'fast-checked', triedFor: info.key, requested: info.requested || Date.now(), checking: false, error: '' });
    } else {
      // keep the normal download so nothing is lost; the analyser asks to drop the ZIP in
      // keep the normal download; when it finishes, downloads.onChanged records where it is
      await setState({ state: 'loading', error: '', checking: false });
    }
  }
});

// loading started: make sure the watchdog will look at it
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === 'local' && ch.caExport && (ch.caExport.newValue || {}).state === 'loading') chrome.alarms.create('ca-watch', { delayInMinutes: 1.5 });
});
// on wake-up, clean anything left over from before
chrome.runtime.onStartup.addListener(() => watchdog());

// weekly check for a new export (Settings > Sync)
const weekly = on => on ? chrome.alarms.create('ca-weekly', { periodInMinutes: 7 * 24 * 60 }) : chrome.alarms.clear('ca-weekly');
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.autoSync) weekly(!!ch.autoSync.newValue); });
chrome.runtime.onStartup.addListener(() => chrome.storage.local.get({ autoSync: false }, s => weekly(s.autoSync)));
chrome.runtime.onInstalled.addListener(() => chrome.storage.local.get({ autoSync: false }, s => weekly(s.autoSync)));
chrome.alarms.onAlarm.addListener(a => { if (a.name === 'ca-weekly') runSync(); });
