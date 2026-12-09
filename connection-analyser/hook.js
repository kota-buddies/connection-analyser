// Runs in LinkedIn's own page (MAIN world) on the "Download my data" page only.
// When LinkedIn builds the archive download in the page (a blob) or opens a link to it,
// pass it to the extension so it can read Connections.csv without a manual download.
(() => {
  if (!/\/mypreferences\/d\/download-my-data/.test(location.pathname)) return;
  const send = (d) => { try { window.postMessage(Object.assign({ __ca: 1 }, d), location.origin); } catch (e) { } };
  const isZipUrl = u => /^https?:/.test(u) && /(download|export|archive|dms|media|\.zip)/i.test(u);
  const _create = URL.createObjectURL;
  URL.createObjectURL = function (obj) {
    try { if (obj instanceof Blob && obj.size > 100) send({ kind: 'blob', blob: obj }); } catch (e) { }
    return _create.apply(this, arguments);
  };
  const _click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    try { if (this.href && isZipUrl(this.href)) send({ kind: 'url', url: this.href }); } catch (e) { }
    return _click.apply(this, arguments);
  };
  const _open = window.open;
  window.open = function (u) {
    try { const abs = new URL(u, location.href).href; if (isZipUrl(abs)) send({ kind: 'url', url: abs }); } catch (e) { }
    return _open.apply(this, arguments);
  };
})();
