// Shared ZIP reader: finds Connections.csv in a LinkedIn data export ZIP.
// Handles normal and ZIP64 archives, stored or deflated files, nested ZIPs,
// and lists what IS inside when Connections.csv is missing.
async function csvFromZip(buf, depth) {
  depth = depth || 0;
  const dv = new DataView(buf), u8 = new Uint8Array(buf), dec = new TextDecoder();
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('This is not a ZIP file (or it is damaged / not fully downloaded).');
  let n = dv.getUint16(eocd + 10, true), cd = dv.getUint32(eocd + 16, true);
  if (cd === 0xFFFFFFFF || n === 0xFFFF) { // ZIP64
    const loc = eocd - 20;
    if (loc >= 0 && dv.getUint32(loc, true) === 0x07064b50) {
      const z = Number(dv.getBigUint64(loc + 8, true));
      n = Number(dv.getBigUint64(z + 32, true)); cd = Number(dv.getBigUint64(z + 48, true));
    }
  }
  const entries = [];
  let p = cd;
  for (let k = 0; k < n && p + 46 <= u8.length && dv.getUint32(p, true) === 0x02014b50; k++) {
    const method = dv.getUint16(p + 10, true);
    let csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    let loc = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    // ZIP64 extra field
    let x = p + 46 + nlen; const xe = x + xlen;
    while (x + 4 <= xe) {
      const id = dv.getUint16(x, true), sz = dv.getUint16(x + 2, true);
      if (id === 0x0001) { let q = x + 4; if (usize === 0xFFFFFFFF) { usize = Number(dv.getBigUint64(q, true)); q += 8; } if (csize === 0xFFFFFFFF) { csize = Number(dv.getBigUint64(q, true)); q += 8; } if (loc === 0xFFFFFFFF) { loc = Number(dv.getBigUint64(q, true)); } }
      x += 4 + sz;
    }
    entries.push({ name, method, csize, loc });
    p += 46 + nlen + xlen + clen;
  }
  const read = async (e) => {
    const start = e.loc + 30 + dv.getUint16(e.loc + 26, true) + dv.getUint16(e.loc + 28, true);
    const data = u8.subarray(start, start + e.csize);
    if (e.method === 0) return data;
    if (e.method === 8) return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    throw new Error('Unsupported compression in ' + e.name);
  };
  const base = s => s.split('/').pop();
  const hit = entries.find(e => /^connections\.csv$/i.test(base(e.name)))
    || entries.find(e => /connection/i.test(base(e.name)) && /\.csv$/i.test(e.name) && !/invitation|request/i.test(e.name));
  if (hit) return dec.decode(await read(hit));
  // nested ZIPs (some exports wrap parts in inner archives)
  if (depth < 2) for (const e of entries.filter(e => /\.zip$/i.test(e.name))) {
    try { const inner = await read(e); return await csvFromZip(inner.buffer.slice(inner.byteOffset, inner.byteOffset + inner.byteLength), depth + 1); } catch (err) { }
  }
  const files = entries.filter(e => !e.name.endsWith('/')).map(e => base(e.name));
  const err = new Error('No Connections.csv in this ZIP. It contains: ' + (files.slice(0, 25).join(', ') || 'nothing') + (files.length > 25 ? ' …' : ''));
  err.files = files;
  throw err;
}

// Save a new Connections.csv and remember who was there before (for "New since last sync").
function saveConnections(csv, name) {
  return new Promise(res => {
    chrome.storage.local.get(['csv'], s => {
      const slugs = t => { const out = new Set(); const re = /linkedin\.com\/in\/([^/?#\s",]+)/gi; let m; while ((m = re.exec(t || ''))) out.add(decodeURIComponent(m[1]).toLowerCase()); return out; };
      const patch = { csv, csvName: name, csvAt: Date.now() };
      if (s.csv && s.csv !== csv) patch.baseline = [...slugs(s.csv)];
      chrome.storage.local.set(patch, res);
    });
  });
}
