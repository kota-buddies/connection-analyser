// Connection Analyzer background worker
// - toolbar icon opens the analyzer
// - opens your Connections page in a minimized window when you press the button (connections.js reads it)
const PAGE = 'https://www.linkedin.com/mynetwork/invite-connect/connections/';

chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL('analyser.html');
  const tabs = await chrome.tabs.query({}).catch(() => []);
  const t = tabs.find(x => x.url && x.url.startsWith(url));
  if (t) { chrome.tabs.update(t.id, { active: true }); chrome.windows.update(t.windowId, { focused: true }); }
  else chrome.tabs.create({ url });
});

const readTab = async () => (await chrome.storage.session.get('caTab')).caTab || 0;
const patchRead = async patch => {
  const { caRead } = await chrome.storage.local.get('caRead');
  if (caRead && caRead.active) await chrome.storage.local.set({ caRead: Object.assign({}, caRead, patch, { at: Date.now() }) });
};

// The page is read in a small window of its own that goes straight to the Dock or taskbar, so nothing is in the way.
async function openMinimized() {
  const w = await chrome.windows.create({ url: PAGE, type: 'popup', focused: false, width: 500, height: 800 });
  await chrome.windows.update(w.id, { state: 'minimized' }).catch(() => { });
  return w.tabs[0];
}
async function closeRead() {
  const id = await readTab(); if (!id) return;
  await chrome.storage.session.remove('caTab');
  await chrome.tabs.remove(id).catch(() => { });
}
async function startRead(resume) {
  const old = await readTab();
  if (old && resume) { // still open where it stopped: carry on from that exact place
    const ok = await chrome.tabs.sendMessage(old, { type: 'ca-resume' }).catch(() => false);
    if (ok) return;
  }
  await closeRead();
  const t = await openMinimized();
  await chrome.storage.session.set({ caTab: t.id });
  chrome.tabs.update(t.id, { autoDiscardable: false }).catch(() => { }); // Memory Saver must not unload it half way
}
async function showRead() {
  const id = await readTab(), t = id && await chrome.tabs.get(id).catch(() => null); if (!t) return;
  await chrome.tabs.update(id, { active: true }).catch(() => { });
  await chrome.windows.update(t.windowId, { state: 'normal', focused: true }).catch(() => { });
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (!m) return;
  if (m.type === 'ca-wait') { setTimeout(() => reply(true), Math.min(m.ms, 20000)); return true; } // Chrome lets a hidden page's own timers fire only once a minute
  if (m.type === 'ca-read-start') startRead(!!m.resume);
  if (m.type === 'ca-read-show') showRead();
  if (m.type === 'ca-read-cancel') closeRead();
  if (m.type === 'ca-read-done') readTab().then(async id => { // finished: tidy up, but only the tab opened here
    if (id && sender.tab && sender.tab.id === id) closeRead();
  });
});

chrome.tabs.onUpdated.addListener(async (id, info) => {
  if (!info.url || id !== await readTab()) return;
  if (/linkedin\.com\/(login|checkpoint|uas|authwall)/.test(info.url)) patchRead({ needs: 'login' });
});
chrome.tabs.onRemoved.addListener(async id => {
  if (id !== await readTab()) return;
  await chrome.storage.session.remove('caTab');
  patchRead({ active: false, needs: '', error: 'The LinkedIn window was closed.' });
});
chrome.runtime.onStartup.addListener(() => patchRead({ active: false, needs: '', error: 'Chrome was closed.' }));

// Versions up to 3.4 polled LinkedIn's data export, which no longer contains connections: drop its saved state.
chrome.runtime.onInstalled.addListener(() => chrome.storage.local.remove(['caExport', 'autoSync']));
