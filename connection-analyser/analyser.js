
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n || 0).toLocaleString('en-US');
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const store = (o) => new Promise(r => { try { chrome.storage.local.set(o, r); } catch (e) { r(); } });
const getS = (k) => new Promise(r => { try { chrome.storage.local.get(k, r); } catch (e) { r({}); } });
const toast = m => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 4200); };

/* ================= categories (editable in Settings) ================= */
const DEF_ROLES = `Student / intern: intern, internship, student, trainee, fresher, graduate, undergrad, aspiring
Investor / VC: investor, investors, venture*, vc, angel, angel investor, venture capital, private equity, fund manager, general partner
Founder / executive: founder, co-founder, cofounder, ceo, cto, cfo, coo, cio, chief, president, owner, managing director, partner, vp, vice president
HR / recruiting: recruit*, talent, hr, human resources, people ops, hiring
Data / AI: data, machine learning, ml, ai, artificial intelligence, analytics, scientist, kaggle, deep learning, nlp, computer vision, llm, genai
Engineering: engineer*, developer, sde, software, devops, architect, programmer, full stack, fullstack, backend, frontend, sre, qa, tester
Product / design: product, design*, ux, ui
Sales / marketing: sales, marketing, business development, bd, account manager, account executive, growth, brand, seo
Consulting / finance: consult*, finance, financial, investment, bank*, analyst, audit*, accountant
Research / academia: professor, researcher, research, phd, lecturer, postdoc`;
const DEF_SEN = `Student / intern: intern, internship, student, trainee, fresher, undergrad
Founder / C-level: founder, co-founder, cofounder, ceo, cto, cfo, coo, cio, chief, president, owner
VP / director / head: vp, vice president, director, head
Manager / lead: manager, lead, principal, staff, mgr
Senior: senior, sr, iii, ii`;
const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function parseCats(text) {
  return String(text || '').split('\n').map(l => l.trim()).filter(l => l.includes(':')).map(l => {
    const i = l.indexOf(':'), name = l.slice(0, i).trim();
    const kws = l.slice(i + 1).split(',').map(k => k.trim().toLowerCase()).filter(Boolean)
      .map(k => k.endsWith('*') ? reEsc(k.slice(0, -1)) + '[\\w-]*' : reEsc(k));
    return kws.length ? [name, new RegExp('(?<![\\w])(?:' + kws.join('|') + ')(?![\\w])', 'i')] : null;
  }).filter(Boolean);
}
let ROLES = parseCats(DEF_ROLES), SEN = parseCats(DEF_SEN), catRolesText = DEF_ROLES, catSenText = DEF_SEN;
const classify = (p, list, def) => { if (!p) return 'Not stated'; for (const [n, r] of list) if (r.test(p)) return n; return def; };

/* ================= company merging ================= */
const BUILTIN_MERGE = `amazon web services* = Amazon
aws = Amazon
amazon* = Amazon
alphabet* = Google
google* = Google
microsoft* = Microsoft
meta platforms* = Meta
facebook* = Meta
meta = Meta
tata consultancy services* = TCS
tcs* = TCS
infosys* = Infosys
ibm* = IBM
accenture* = Accenture
deloitte* = Deloitte
pricewaterhousecoopers* = PwC
pwc* = PwC
ernst & young* = EY
ey* = EY
kpmg* = KPMG
wipro* = Wipro
hcl* = HCLTech
cognizant* = Cognizant
capgemini* = Capgemini
flipkart* = Flipkart
nvidia* = NVIDIA
salesforce* = Salesforce
oracle* = Oracle
apple = Apple
apple inc* = Apple
linkedin* = LinkedIn
uber* = Uber`;
function parseMerge(text) {
  return String(text || '').split('\n').map(l => l.trim()).filter(l => l.includes('=')).map(l => {
    const i = l.indexOf('='), from = l.slice(0, i).trim().toLowerCase(), to = l.slice(i + 1).trim();
    if (!from || !to) return null;
    const re = from.endsWith('*') ? new RegExp('^' + reEsc(from.slice(0, -1).trim()) + '(?![a-z0-9])', 'i') : new RegExp('^' + reEsc(from) + '$', 'i');
    return [re, to];
  }).filter(Boolean);
}
let mergeText = '', MERGE_USER = [], MERGE_BUILTIN = parseMerge(BUILTIN_MERGE);
const SUFFIX = /[\s,]+(inc|llc|ltd|limited|pvt|private|corp|corporation|co|gmbh|plc|llp|s\.?a|ag|bv|pte)\.?$/i;
function normCo(n) { let s = String(n || '').replace(/\s+/g, ' ').trim().replace(/[.,;:\s]+$/, ''); let prev; do { prev = s; s = s.replace(SUFFIX, '').trim(); } while (s !== prev); return s; }
function canonCo(raw) {
  const n = normCo(raw); if (!n) return '';
  for (const [re, to] of MERGE_USER) if (re.test(n) || re.test(String(raw).trim())) return to;
  for (const [re, to] of MERGE_BUILTIN) if (re.test(n)) return to;
  return n;
}

/* ================= headlines & enrichment ================= */
const slugOf = u => { const m = String(u || '').match(/linkedin\.com\/in\/([^/?#\s"]+)/i); return m ? decodeURIComponent(m[1]).toLowerCase().replace(/\/$/, '') : ''; };
function parseHeadline(h) {
  const s = String(h || '').split(/\s[|•·]\s|\s\|\s*|\s\|/)[0].trim();
  const m = s.match(/^(.*?)\s+(?:at|@)\s*(.+)$/i) || s.match(/^(.*?)\s*@\s*(.+)$/);
  return m ? { position: m[1].trim(), company: m[2].replace(/[,(].*$/, '').trim() } : { position: s, company: '' };
}
let ENR = {}, HEAD = {};

/* ================= CSV ================= */
function parseCSV(text) {
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}
function parseDate(s) {
  s = (s || '').trim(); let m;
  if ((m = s.match(/^(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ -,]+(\d{4})$/))) return new Date(+m[3], MON[m[2].toLowerCase()] ?? 0, +m[1]);
  if ((m = s.match(/^([A-Za-z]{3})[a-z]* (\d{1,2}),? (\d{4})$/))) return new Date(+m[3], MON[m[1].toLowerCase()] ?? 0, +m[2]);
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/))) return new Date(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[1] - 1, +m[2]);
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return new Date(+m[1], +m[2] - 1, +m[3]);
  return null;
}
function fromCSV(text) {
  const rows = parseCSV(String(text).replace(/^﻿/, ''));
  const h = rows.findIndex(r => r.some(c => /first name/i.test(c)) && r.some(c => /last name/i.test(c)));
  if (h < 0) throw new Error('This does not look like LinkedIn’s Connections.csv (no First Name / Last Name header).');
  const head = rows[h].map(c => c.trim().toLowerCase());
  const ix = k => head.findIndex(c => c === k || c.startsWith(k));
  const I = { fn: ix('first name'), ln: ix('last name'), url: ix('url'), em: ix('email'), co: ix('company'), po: ix('position'), dt: ix('connected on') };
  return rows.slice(h + 1).filter(r => r.length > 1 && (r[I.fn] || r[I.ln])).map(r => ({
    first: (r[I.fn] || '').trim(), name: ((r[I.fn] || '') + ' ' + (r[I.ln] || '')).trim(), url: r[I.url] || '', email: I.em >= 0 ? (r[I.em] || '').trim() : '',
    company: I.co >= 0 ? (r[I.co] || '').trim() : '', position: I.po >= 0 ? (r[I.po] || '').trim() : '', date: parseDate(r[I.dt])
  }));
}

/* ================= people ================= */
let RAW = [], all = [], view = [], BASE = null, isSample = false;
const NOFILT = () => ({ co: [], role: [], sen: [], year: [], q: '', em: false });
let filt = NOFILT(), sortK = 'date', sortDir = -1, page = 0, PER = 100;
function build() {
  const caseMap = new Map();
  const people = RAW.map(p => {
    const slug = slugOf(p.url), e = (slug && ENR[slug]) || {}, hl = slug && HEAD[slug];
    const ph = hl ? parseHeadline(hl) : { position: '', company: '' };
    const position = p.position || e.position || ph.position || '';
    const rawCo = p.company || e.company || ph.company || '';
    const co = canonCo(rawCo);
    if (co) { const k = co.toLowerCase(); const m = caseMap.get(k) || new Map(); m.set(co, (m.get(co) || 0) + 1); caseMap.set(k, m); }
    return { ...p, slug, position, company: co, email: p.email || e.email || '', headline: hl || '', filled: !p.company && !!co,
      role: classify(position, ROLES, 'Other'), sen: classify(position, SEN, 'Individual contributor'), year: p.date ? p.date.getFullYear() : null,
      isNew: !!(BASE && slug && !BASE.has(slug)) };
  });
  const best = new Map(); for (const [k, m] of caseMap) best.set(k, [...m].sort((a, b) => b[1] - a[1])[0][0]);
  people.forEach(p => { if (p.company) p.company = best.get(p.company.toLowerCase()) || p.company; });
  all = people;
  summary(); syncSelects(); render(); drawSettings();
}

function sample() {
  let s = 20261208; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  const pick = a => a[Math.floor(r() * a.length)];
  const F = ['Aarav', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Ananya', 'Ishaan', 'Sara', 'Vikram', 'Priya', 'Arjun', 'Nisha', 'Dev', 'Kavya', 'Neil', 'Tara', 'Sam', 'Lena', 'Omar', 'Mia', 'Jon', 'Aiko', 'Leo', 'Zara'];
  const L = ['Rao', 'Mehta', 'Iyer', 'Kapoor', 'Shah', 'Nair', 'Gupta', 'Das', 'Patel', 'Singh', 'Kumar', 'Bose', 'Chen', 'Silva', 'Okafor', 'Tanaka', 'Muller', 'Garcia', 'Khan', 'Reddy'];
  const C = [['Amazon', 7], ['Amazon Web Services (AWS)', 2], ['Google', 6], ['Google LLC', 1], ['Microsoft', 7], ['Infosys', 6], ['Tata Consultancy Services', 6], ['Accenture', 5], ['Flipkart', 4], ['Deloitte', 4], ['IBM', 3], ['PwC India', 3], ['Zoho', 3], ['Swiggy', 2], ['Freshworks', 2], ['Razorpay', 2], ['Nvidia', 2], ['Stealth startup', 2]];
  const W = C.flatMap(([c, w]) => Array(w).fill(c));
  const P = ['Software Engineer', 'Senior Software Engineer', 'Data Scientist', 'Senior Data Scientist', 'ML Engineer', 'AI Engineer', 'Data Analyst', 'Product Manager', 'Engineering Manager', 'Talent Acquisition Specialist', 'HR Manager', 'Technical Recruiter', 'Founder & CEO', 'Co-founder', 'Director of Engineering', 'Head of Data', 'VP Product', 'Business Analyst', 'Consultant', 'Sales Manager', 'Marketing Lead', 'Data Science Intern', 'UX Designer', 'Staff Engineer', 'Research Scientist', 'Principal Architect', 'Investment Analyst', 'DevOps Engineer', 'Lead Data Engineer'];
  const out = [];
  for (let i = 0; i < 1400; i++) {
    const y = 2016 + Math.floor((r() ** 0.55) * 11); const d = new Date(Math.min(y, 2026), Math.floor(r() * 12), 1 + Math.floor(r() * 27));
    const fn = pick(F); out.push({ first: fn, name: fn + ' ' + pick(L), url: '', email: r() < .04 ? 'name@example.com' : '', company: pick(W), position: pick(P), date: d > new Date() ? new Date(2026, 10, 1) : d });
  }
  return out;
}

function count(list, key) { const m = new Map(); for (const p of list) { const k = p[key] || 'Not stated'; m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); }
function bars(el, entries, total, key, max) {
  const top = entries.slice(0, max); const hi = top.length ? top[0][1] : 1;
  el.innerHTML = top.map(([k, n]) => '<button class="bar' + (filt[key].includes(k) ? ' on' : '') + '" type="button" data-k="' + esc(k) + '"><span class="t">' + esc(k) + '</span><span class="n">' + fmt(n) + ' · ' + Math.round(n / total * 100) + '%</span><span class="track"><i style="width:' + (n / hi * 100).toFixed(1) + '%"></i></span></button>').join('') || '<p>No data yet. Add companies and titles in Settings.</p>';
  el.querySelectorAll('.bar').forEach(b => b.onclick = () => { const k = b.dataset.k, a = filt[key]; filt[key] = a.includes(k) ? a.filter(x => x !== k) : a.concat(k); syncSelects(); page = 0; render(); });
}
function drawGrowth() {
  const s = $('growth'), W = s.clientWidth, H = s.clientHeight, dated = all.filter(p => p.date).sort((a, b) => a.date - b.date);
  if (!dated.length || W < 50) { s.innerHTML = ''; return; }
  const m = { l: 8, r: W < 520 ? 56 : 72, t: 30, b: 26 }, x0 = dated[0].date.getTime(), x1 = Math.max(Date.now(), dated.at(-1).date.getTime()), n = dated.length;
  const X = t => m.l + (t - x0) / (x1 - x0 || 1) * (W - m.l - m.r), Y = v => H - m.b - v / n * (H - m.t - m.b);
  let d = 'M' + X(x0) + ',' + Y(0), prev = 0; const step = Math.max(1, Math.floor(n / 400));
  dated.forEach((p, i) => { if (i % step === 0 || i === n - 1) { const x = X(p.date.getTime()); d += 'L' + x + ',' + Y(prev) + 'L' + x + ',' + Y(i + 1); prev = i + 1; } });
  d += 'L' + X(x1) + ',' + Y(n);
  const area = d + 'L' + X(x1) + ',' + Y(0) + 'Z';
  const ys = []; for (let y = new Date(x0).getFullYear() + 1; y <= new Date(x1).getFullYear(); y++) ys.push(y);
  const every = W < 520 ? Math.ceil(ys.length / 4) : Math.ceil(ys.length / 9);
  const grid = [.5, 1].map(f => '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Y(n * f) + '" y2="' + Y(n * f) + '" stroke="var(--rule)"/><text x="' + (W - m.r + 6) + '" y="' + (Y(n * f) + 4) + '">' + fmt(Math.round(n * f)) + '</text>').join('');
  const ticks = ys.filter((y, i) => i % every === 0).map(y => { const x = X(new Date(y, 0, 1).getTime()); return '<line x1="' + x + '" x2="' + x + '" y1="' + (H - m.b) + '" y2="' + (H - m.b + 5) + '" stroke="var(--mut)"/><text x="' + x + '" y="' + (H - 6) + '" text-anchor="middle">' + y + '</text>'; }).join('');
  s.innerHTML = '<defs><linearGradient id="gm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--car)" stop-opacity=".55"/><stop offset="1" stop-color="var(--car)" stop-opacity=".04"/></linearGradient></defs>' + grid +
    '<path d="' + area + '" fill="url(#gm)"/><path d="' + d + '" fill="none" stroke="var(--car)" stroke-width="2.5"/>' +
    '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + (H - m.b) + '" y2="' + (H - m.b) + '" stroke="#353D4A"/>' + ticks +
    '<circle cx="' + X(x1) + '" cy="' + Y(n) + '" r="4" fill="var(--car)"/><text x="' + (X(x1) - 6) + '" y="' + (Y(n) - 10) + '" text-anchor="end" style="font-weight:600;fill:var(--ink)">' + fmt(n) + ' today</text>';
}
const ro = new ResizeObserver(drawGrowth); ro.observe($('growthFig'));

function summary() {
  const n = all.length, cos = count(all.filter(p => p.company), 'company'), now = new Date(), yr = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());
  const last12 = all.filter(p => p.date && p.date >= yr).length, emails = all.filter(p => p.email).length, nNew = all.filter(p => p.isNew).length;
  const byYear = count(all.filter(p => p.year), 'year').sort((a, b) => a[0] - b[0]), best = [...byYear].sort((a, b) => b[1] - a[1])[0];
  const roles = count(all, 'role').filter(r => r[0] !== 'Other' && r[0] !== 'Not stated');
  const pc = v => n ? Math.round(v / n * 100) + '%' : '';
  $('finding').textContent = fmt(n) + ' connections' + (cos[0] ? ', led by ' + cos[0][0] : '') + (roles[0] ? ', mostly in ' + roles[0][0] : '');
  $('sub').textContent = (cos.length ? fmt(cos.length) + ' companies. ' : '') + (best ? 'Your biggest year was ' + best[0] + ' with ' + fmt(best[1]) + ' new connections. ' : '') + fmt(last12) + ' joined in the last 12 months.' + (nNew ? ' ' + fmt(nNew) + ' new since the last sync.' : '');
  const withCo = all.filter(p => p.company).length;
  const k = [[fmt(n), 'Connections', nNew ? '+' + fmt(nNew) + ' since last sync' : ''], [cos.length ? fmt(cos.length) : '–', 'Companies', cos[0] ? 'Top: ' + cos[0][0] : (n ? 'Add them in Settings' : '')],
    [fmt(last12), 'Added in last 12 months', last12 ? pc(last12) + ' of network' : ''], [fmt(emails), 'Shared an email', pc(emails)]];
  $('kpis').innerHTML = k.map(([v, l, d]) => '<div class="card kpi"><div class="v">' + esc(v) + '</div><div class="l">' + esc(l) + '</div><div class="d g">' + esc(d) + '</div></div>').join('');
  $('cosNote').textContent = withCo < n * 0.5 && n ? 'Only ' + pc(withCo) + ' have a company. Add more in Settings.' : 'Click one to filter the people list.';
  const hi = Math.max(1, ...byYear.map(y => y[1]));
  $('years').innerHTML = byYear.map(([y, c]) => '<span>' + y + '</span><i class="' + (best && y === best[0] ? 'hi' : '') + '" style="width:' + (c / hi * 100).toFixed(1) + '%"></i><span>' + fmt(c) + '</span>').join('');
  $('growthNote').textContent = byYear.length ? byYear[0][0] + ' – today' : 'No dates in this file';
  drawGrowth();
  CK.co.opts = CK.co.base = cos; CK.role.opts = CK.role.base = count(all, 'role'); CK.sen.opts = CK.sen.base = count(all, 'sen'); CK.year.opts = CK.year.base = byYear.map(([y, c]) => [String(y), c]).reverse();
}
// checklist filters
const CK = { co: { el: 'fCo', label: 'Company', all: 'All companies', search: true, opts: [] }, role: { el: 'fRole', label: 'Role', all: 'All roles', opts: [] }, sen: { el: 'fSen', label: 'Seniority', all: 'All seniority', opts: [] }, year: { el: 'fYear', label: 'Year', all: 'All years', opts: [] } };
function ckButton(key) {
  const c = CK[key], sel = filt[key], b = $(c.el).querySelector(':scope>button'); if (!b) return;
  b.textContent = !sel.length ? c.all : sel.length === 1 ? sel[0] : c.label + ' (' + sel.length + ')';
  b.classList.toggle('has', !!sel.length); b.title = sel.join(', ');
}
function ckList(key) {
  const c = CK[key], el = $(c.el), q = ((el.querySelector('input[type=search]') || {}).value || '').toLowerCase();
  const opts = c.opts.filter(([v]) => !q || String(v).toLowerCase().includes(q));
  const lst = el.querySelector('.lst'), top = lst.scrollTop;
  lst.innerHTML = opts.slice(0, 400).map(([v, n]) => '<label><input type="checkbox" value="' + esc(v) + '"' + (filt[key].includes(String(v)) ? ' checked' : '') + '><span>' + esc(v) + '</span><em>' + fmt(n) + '</em></label>').join('') || '<p class="note" style="margin:6px">Nothing matches.</p>'; lst.scrollTop = top;
}
function ckBuild(key) {
  const c = CK[key], el = $(c.el);
  el.innerHTML = '<button type="button" aria-haspopup="true"></button><div class="pan">' + (c.search ? '<input type="search" placeholder="Search companies">' : '') + '<div class="acts"><button type="button" data-a="all">Select all shown</button><button type="button" data-a="none">Clear</button></div><div class="lst"></div></div>';
  el.querySelector(':scope>button').onclick = () => { const open = !el.classList.contains('open'); document.querySelectorAll('.ck.open').forEach(x => x.classList.remove('open')); if (open) { el.classList.add('open'); ckList(key); const s = el.querySelector('input[type=search]'); if (s) { s.value = ''; ckList(key); s.focus(); } } };
  const s = el.querySelector('input[type=search]'); if (s) s.oninput = () => ckList(key);
  el.querySelector('.lst').addEventListener('change', e => { const v = e.target.value; filt[key] = e.target.checked ? filt[key].concat(v) : filt[key].filter(x => x !== v); page = 0; ckButton(key); render(); });
  el.querySelector('.acts').onclick = e => { const a = e.target.dataset.a; if (!a) return; if (a === 'none') filt[key] = []; else { const vals = [...el.querySelectorAll('.lst input')].map(i => i.value); filt[key] = [...new Set(filt[key].concat(vals))]; } page = 0; ckList(key); ckButton(key); render(); };
}
Object.keys(CK).forEach(ckBuild);
document.addEventListener('click', e => { if (!e.target.closest('.ck')) document.querySelectorAll('.ck.open').forEach(x => x.classList.remove('open')); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.ck.open').forEach(x => x.classList.remove('open')); });
function syncSelects() { Object.keys(CK).forEach(k => { ckButton(k); if ($(CK[k].el).classList.contains('open')) ckList(k); }); $('q').value = filt.q; $('fEmail').checked = !!filt.em; }

/* ================= templates ================= */
const DEF_TPLS = [
  { name: 'Catch up', text: 'Hi {first}, hope all is well at {company}! It has been a while since we connected, and I would love to catch up. Are you free for a quick chat this week?' },
  { name: 'Job search', text: 'Hi {first}, I hope you are doing well. I am exploring new opportunities in data science and AI, and I noticed you are at {company}. Would you be open to a short chat about the team, or pointing me to the right person?' },
  { name: 'Congratulations', text: 'Hi {first}, congratulations on your role as {position} at {company}! Wishing you all the best, and let me know if I can ever help.' },
  { name: 'Referral ask', text: 'Hi {first}, I am applying for a role at {company} and would really value your perspective. Would you be comfortable referring me, or sharing any tips about the process? Happy to send my CV.' }
];
let TPLS = DEF_TPLS.slice(), tplSel = 0, ROLE_TPL = {}, MSG_LIMIT = 25;
const fillT = (text, p) => String(text).replace(/\{first\}/gi, p.first || (p.name || '').split(' ')[0] || 'there').replace(/\{name\}/gi, p.name || '').replace(/\{company\}/gi, p.company || 'your company').replace(/\{position\}/gi, p.position || 'your role')
  .replace(/ at your company/g, '').replace(/ well at your company!/g, ' well!');
const tplFor = p => (p && ROLE_TPL[p.role] !== undefined && TPLS[ROLE_TPL[p.role]]) ? ROLE_TPL[p.role] : tplSel;

/* ================= table ================= */
const AVC = ['#7FB8FF', '#5FD69E', '#F5B97A', '#C9A7FF', '#F59FB5', '#8FE3E0'];
const avc = s => { let h = 0; for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return AVC[h % AVC.length]; };
const ini = s => String(s || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const IC = {
  mail: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  msg: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg>'
};
const okEmail = s => /^[^\s@,;<>]+@[^\s@,;<>]+\.[a-z]{2,}$/i.test(String(s || '').trim());
let MAIL_APP = 'gmail';
const mailHref = (p) => {
  const to = okEmail(p.email) ? p.email.trim() : '', e = encodeURIComponent;
  if (MAIL_APP === 'gmail') return 'https://mail.google.com/mail/?view=cm&fs=1&to=' + e(to);
  if (MAIL_APP === 'outlook') return 'https://outlook.live.com/mail/0/deeplink/compose?to=' + e(to);
  return 'mailto:' + to;
};
// skip: leave out one filter, so each chart/checklist shows the breakdown of everything else that is selected
function filtered(skip) {
  const q = filt.q.toLowerCase(), on = k => k !== skip && filt[k].length;
  return all.filter(p => (!on('co') || filt.co.includes(p.company || 'Not stated')) && (!on('role') || filt.role.includes(p.role)) && (!on('sen') || filt.sen.includes(p.sen)) && (!on('year') || filt.year.includes(String(p.year)))
    && (!filt.em || okEmail(p.email)) && (!filt.nw || p.isNew) && (!q || (p.name + ' ' + p.company + ' ' + p.position + ' ' + p.headline).toLowerCase().includes(q)));
}
function render() {
  const base = filtered();
  view = base.slice().sort((a, b) => { const A = a[sortK], B = b[sortK]; if (sortK === 'date') return ((A ? A.getTime() : 0) - (B ? B.getTime() : 0)) * sortDir; return String(A || '').localeCompare(String(B || '')) * sortDir; });
  const sCo = filtered('co'), sRole = filtered('role'), sSen = filtered('sen'), sYear = filtered('year');
  bars($('cos'), count(sCo.filter(p => p.company), 'company'), Math.max(1, sCo.length), 'co', 12);
  bars($('roles'), count(sRole, 'role'), Math.max(1, sRole.length), 'role', 10);
  bars($('sen'), count(sSen, 'sen'), Math.max(1, sSen.length), 'sen', 7);
  // checklist counts follow the other filters too (every option stays listed)
  const recount = (key, list, field, keepOrder) => { const m = new Map(count(list, field).map(([k, n]) => [String(k), n])); const o = (CK[key].base || []).map(([v]) => [v, m.get(String(v)) || 0]); if (!keepOrder) o.sort((a, b) => b[1] - a[1]); CK[key].opts = o; if ($(CK[key].el).classList.contains('open')) ckList(key); };
  recount('co', sCo.filter(p => p.company), 'company'); recount('role', sRole, 'role'); recount('sen', sSen, 'sen'); recount('year', sYear.filter(p => p.year), 'year', true);
  const pages = Math.max(1, Math.ceil(view.length / PER)); page = Math.min(page, pages - 1);
  const slice = view.slice(page * PER, page * PER + PER);
  $('rows').innerHTML = slice.map(p => {
    const i = all.indexOf(p);
    return '<div class="grid tr"><div class="who"><div class="av" style="background:' + avc(p.name) + '">' + esc(ini(p.name)) + '</div><div style="min-width:0"><div class="nm">'
      + (p.url ? '<a href="' + esc(p.url) + '" target="_blank" rel="noopener">' + esc(p.name) + '</a>' : esc(p.name))  + '</div>'
      + '<div class="sub" title="' + esc(p.headline || p.position) + '">' + esc(p.position || p.headline || '') + '</div>'
      + (okEmail(p.email) ? '<a class="eml" target="_blank" rel="noopener" href="' + esc(mailHref(p)) + '">' + esc(p.email) + '</a>' : '') + '</div></div>'
      + '<span>' + esc(p.company) + '</span><span class="mut">' + esc(p.role === 'Not stated' ? '' : p.role) + '</span><span class="mut">' + esc(p.position || p.headline ? p.sen : '') + '</span><span class="dt">' + (p.date ? p.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '') + '</span>'
      + '<span class="actn">' + (okEmail(p.email) ? '<a class="btn sm" target="_blank" rel="noopener" href="' + esc(mailHref(p)) + '" title="Email ' + esc(p.email) + '">' + IC.mail + 'Email</a>' : '')
      + '<button type="button" class="msg" data-i="' + i + '">' + IC.msg + 'Message</button></span></div>';
  }).join('') || '<div class="tr mut">No one matches these filters.</div>';
  $('count').textContent = 'Showing ' + fmt(view.length ? page * PER + 1 : 0) + '–' + fmt(Math.min(view.length, page * PER + PER)) + ' of ' + fmt(view.length) + (filt.co.length === 1 ? ' at ' + filt.co[0] : '') + (view.length !== all.length ? ' (filtered from ' + fmt(all.length) + ')' : '');
  $('page').textContent = 'Page ' + (page + 1) + ' of ' + pages;
  $('prev').disabled = page === 0; $('next').disabled = page >= pages - 1;
  if (cur >= 0) { const b = $('rows').querySelector('[data-i="' + cur + '"]'); if (b) b.closest('.tr').classList.add('cur'); }
}

/* ================= CSV download ================= */
const rowsOut = () => [['Name', 'Company', 'Position', 'Headline', 'Role family', 'Seniority', 'Connected', 'Email', 'Profile URL', 'New since last sync']].concat(view.map(p => [p.name, p.company, p.position, p.headline, p.role, p.sen, p.date ? p.date.toLocaleDateString('en-GB') : '', p.email, p.url, p.isNew ? 'yes' : '']));
$('dlCsv').onclick = () => {
  const csv = '﻿' + rowsOut().map(r => r.map(v => '"' + String(v ?? '').replace(/"/g, '""') + '"').join(',')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = 'connections' + (filt.co.length === 1 ? '-' + filt.co[0].replace(/[^\w]+/g, '-') : '') + '-' + new Date().toLocaleDateString('en-CA') + '.csv'; a.click();
  toast('Downloading ' + fmt(view.length) + ' rows as CSV.');
};

/* ================= filters ================= */
$('q').oninput = e => { filt.q = e.target.value; page = 0; render(); };
$('fEmail').onchange = e => { filt.em = e.target.checked; page = 0; render(); };
$('reset').onclick = () => { filt = NOFILT(); syncSelects(); page = 0; render(); };
$('per').onchange = e => { PER = +e.target.value || 100; page = 0; store({ perPage: PER }); render(); };
$('prev').onclick = () => { page--; render(); };
$('next').onclick = () => { page++; render(); };
document.querySelectorAll('.th span[data-k]').forEach(th => th.onclick = () => { const k = th.dataset.k; sortDir = sortK === k ? -sortDir : (k === 'date' ? -1 : 1); sortK = k; render(); });

/* ================= message panel ================= */
let cur = -1, curTpl = 0, DAY = { day: '', n: 0 };
const vi = () => view.indexOf(all[cur]);
const todayCount = () => DAY.day === new Date().toDateString() ? DAY.n : 0;
const drawTplChips = () => { $('drTpl').innerHTML = TPLS.map((t, i) => '<button type="button" data-t="' + i + '" class="' + (i === curTpl ? 'on' : '') + '">' + esc(t.name) + '</button>').join(''); };
const setSend = () => {
  const p = all[cur], a = $('drSend'); if (!p) return;
  if (!p.url) { a.removeAttribute('href'); a.classList.add('off'); }
  else { a.classList.remove('off'); a.href = p.url.replace(/\/+$/, '') + '/#ca-msg=' + encodeURIComponent($('drMsg').value); }
  $('drMail').href = mailHref(p);
};
function openDr(i) {
  cur = i; const p = all[i]; if (!p) return;
  curTpl = tplFor(p);
  $('drName').textContent = p.name; $('drAv').textContent = ini(p.name); $('drAv').style.background = avc(p.name);
  $('drMeta').textContent = [p.position, p.company].filter(Boolean).join(' at ') || p.headline || 'No title or company yet';
  $('drMail').textContent = okEmail(p.email) ? p.email : ''; $('drMail').style.display = okEmail(p.email) ? '' : 'none';
  $('drMsg').value = fillT(TPLS[curTpl].text, p);
  drawTplChips(); setSend();
  $('drHint').textContent = p.url ? 'Opens their LinkedIn chat with this text filled in. You press Send.' : 'No LinkedIn link for this person in the export.';
  const k = vi(); $('drPos').textContent = k >= 0 ? (k + 1) + ' of ' + fmt(view.length) : '';
  $('drPrev').disabled = k <= 0; $('drNext').disabled = k < 0 || k >= view.length - 1;
  $('dr').classList.add('on'); $('dr').setAttribute('aria-hidden', 'false'); document.body.classList.add('open');
  document.querySelectorAll('.tr.cur').forEach(t => t.classList.remove('cur'));
  const b = $('rows').querySelector('[data-i="' + i + '"]'); if (b) b.closest('.tr').classList.add('cur');
}
function step(d) { const k = vi() + d; if (k < 0 || k >= view.length) return; const np = Math.floor(k / PER); if (np !== page) { page = np; render(); } openDr(all.indexOf(view[k])); }
$('rows').addEventListener('click', e => { const b = e.target.closest('button.msg'); if (b) openDr(+b.dataset.i); });
$('drClose').onclick = () => { $('dr').classList.remove('on'); $('dr').setAttribute('aria-hidden', 'true'); document.body.classList.remove('open'); document.querySelectorAll('.tr.cur').forEach(t => t.classList.remove('cur')); cur = -1; };
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('dr').classList.contains('on')) $('drClose').onclick(); });
$('drPrev').onclick = () => step(-1); $('drNext').onclick = () => step(1);
$('drTpl').addEventListener('click', e => { const b = e.target.closest('button[data-t]'); if (!b || !all[cur]) return; curTpl = +b.dataset.t; drawTplChips(); $('drMsg').value = fillT(TPLS[curTpl].text, all[cur]); setSend(); });
$('drMsg').addEventListener('input', setSend);
$('drSend').addEventListener('click', e => {
  const p = all[cur]; if (!p || !p.url) { e.preventDefault(); return; }
  setSend();
  // LinkedIn removes anything added to the address, so hand the message over through storage as well
  store({ caPending: { slug: slugOf(p.url), msg: $('drMsg').value, t: Date.now() } });
  navigator.clipboard.writeText($('drMsg').value).catch(() => { });
  toast('Opening ' + (p.first || 'their') + '\'s LinkedIn. The message box opens with your text; you press Send.');
});

/* ================= settings ================= */
const drawTplEditor = () => {
  $('tplPick').innerHTML = TPLS.map((t, i) => '<option value="' + i + '">' + esc(t.name) + (i === tplSel ? ' (default)' : '') + '</option>').join('');
  $('tplPick').value = String(tplSel); $('tplName').value = TPLS[tplSel].name; $('tpl').value = TPLS[tplSel].text;
};
const saveTpls = () => store({ tpls: TPLS, tplSel, roleTpl: ROLE_TPL });
$('tplPick').onchange = e => { tplSel = +e.target.value; saveTpls(); drawTplEditor(); drawRoleTpl(); };
$('tplSave').onclick = () => { TPLS[tplSel] = { name: $('tplName').value.trim() || TPLS[tplSel].name, text: $('tpl').value || TPLS[tplSel].text }; saveTpls(); drawTplEditor(); drawRoleTpl(); toast('Template saved.'); };
$('tplNew').onclick = () => { TPLS.push({ name: 'My template ' + (TPLS.length + 1), text: 'Hi {first}, ' }); tplSel = TPLS.length - 1; saveTpls(); drawTplEditor(); drawRoleTpl(); $('tplName').select(); toast('New template created. Name it, write the message, then press Save template.'); };
$('tplDel').onclick = () => {
  if (TPLS.length < 2) { toast('Keep at least one template.'); return; }
  TPLS.splice(tplSel, 1);
  for (const r in ROLE_TPL) { if (ROLE_TPL[r] === tplSel) delete ROLE_TPL[r]; else if (ROLE_TPL[r] > tplSel) ROLE_TPL[r]--; }
  tplSel = 0; saveTpls(); drawTplEditor(); drawRoleTpl(); toast('Template deleted.');
};
function drawRoleTpl() {
  const names = ROLES.map(r => r[0]).concat(['Other']);
  $('roleTpl').innerHTML = names.map(n => '<label for="rt-' + esc(n) + '">' + esc(n) + '</label><select id="rt-' + esc(n) + '" data-role="' + esc(n) + '"><option value="">Default template</option>' + TPLS.map((t, i) => '<option value="' + i + '"' + (ROLE_TPL[n] === i ? ' selected' : '') + '>' + esc(t.name) + '</option>').join('') + '</select>').join('');
  $('roleTpl').querySelectorAll('select').forEach(s => s.onchange = () => { if (s.value === '') delete ROLE_TPL[s.dataset.role]; else ROLE_TPL[s.dataset.role] = +s.value; saveTpls(); });
}
$('mailApp').onchange = e => { MAIL_APP = e.target.value; store({ mailApp: MAIL_APP }); render(); toast('Email buttons now open ' + e.target.selectedOptions[0].text.replace(/ \(.*/, '') + '.'); };
$('autoSync').onchange = e => { store({ autoSync: e.target.checked }); toast(e.target.checked ? 'It will check LinkedIn for a new export every week.' : 'Weekly check turned off.'); };
$('catSave').onclick = () => {
  const r = parseCats($('catRoles').value), s = parseCats($('catSen').value);
  if (!r.length) { toast('Role families need at least one line like "Data / AI: data, ml".'); return; }
  catRolesText = $('catRoles').value; catSenText = $('catSen').value; ROLES = r; SEN = s;
  store({ catRoles: catRolesText, catSen: catSenText }); build(); toast('Categories applied.');
};
$('catReset').onclick = () => { $('catRoles').value = DEF_ROLES; $('catSen').value = DEF_SEN; $('catSave').onclick(); };
$('mergeSave').onclick = () => { mergeText = $('mergeRules').value; MERGE_USER = parseMerge(mergeText); store({ mergeRules: mergeText }); build(); toast('Company merges applied.'); };
function drawSettings() {
  // suggested merges: different names starting with the same word
  const cos = count(all.filter(p => p.company), 'company'), groups = new Map();
  for (const [c, n] of cos) { const w = c.toLowerCase().split(/[\s,.(-]+/)[0]; if (w.length < 3) continue; const g = groups.get(w) || []; g.push([c, n]); groups.set(w, g); }
  const sug = []; for (const g of groups.values()) if (g.length > 1) { const main = g[0][0]; g.slice(1).forEach(([c]) => sug.push([c, main])); }
  $('mergeSug').innerHTML = sug.slice(0, 16).map(([a, b]) => '<button type="button" data-a="' + esc(a) + '" data-b="' + esc(b) + '">' + esc(a) + ' → ' + esc(b) + '</button>').join('') || '<span class="note">No obvious duplicates right now.</span>';
  $('mergeSug').querySelectorAll('button').forEach(b => b.onclick = () => { $('mergeRules').value = ($('mergeRules').value.trim() + '\n' + b.dataset.a + ' = ' + b.dataset.b).trim(); $('mergeSave').onclick(); });
  const nE = Object.keys(ENR).length, nH = Object.keys(HEAD).length, filled = all.filter(p => p.filled).length;
  $('enrText').textContent = (nE || nH) ? 'Added data: ' + fmt(nE) + ' from imported files, ' + fmt(nH) + ' headlines. ' + fmt(filled) + ' of your connections now have a company they did not have in the export.' : '';
  $('enrClear').style.display = (nE || nH) ? '' : 'none';
  $('dataInfo').textContent = RAW.length ? fmt(RAW.length) + ' connections ' + (isSample ? '(sample data)' : 'loaded' + (lastSync ? ', ' + (lastSrc === 'file' ? 'from a file on ' : 'synced on ') + hm(lastSync) : '')) + '. Templates: ' + TPLS.length + '.' : 'No connections loaded.';
}
$('enrFile').onchange = e => {
  const f = e.target.files[0]; if (!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    try {
      const rows = parseCSV(String(rd.result).replace(/^﻿/, '')).filter(r => r.some(c => c.trim()));
      const hi = rows.findIndex(r => r.some(c => /linkedin|profile|url/i.test(c)));
      if (hi < 0) throw new Error('No column with LinkedIn profile links found.');
      const head = rows[hi].map(c => c.trim().toLowerCase()), data = rows.slice(hi + 1);
      const score = j => data.slice(0, 50).filter(r => /linkedin\.com\/in\//i.test(r[j] || '')).length;
      const urlCol = head.map((_, j) => j).sort((a, b) => score(b) - score(a))[0];
      if (score(urlCol) === 0) throw new Error('No LinkedIn profile links (linkedin.com/in/…) found in this file.');
      const find = re => head.findIndex(c => re.test(c) && !/url|linkedin|website|domain|phone/.test(c));
      const coC = find(/^(company|company name|organization|organisation|employer|current company|account name)$/) >= 0 ? find(/^(company|company name|organization|organisation|employer|current company|account name)$/) : find(/company|organi[sz]ation|employer/);
      const tiC = find(/^(title|job title|position|current title|current position)$/) >= 0 ? find(/^(title|job title|position|current title|current position)$/) : find(/title|position/);
      const hlC = find(/headline/), emC = find(/e-?mail/);
      let added = 0;
      data.forEach(r => {
        const s = slugOf(r[urlCol]); if (!s) return;
        const e2 = ENR[s] || {};
        if (coC >= 0 && r[coC]) e2.company = r[coC].trim();
        if (tiC >= 0 && r[tiC]) e2.position = r[tiC].trim();
        if (hlC >= 0 && r[hlC] && !HEAD[s]) HEAD[s] = r[hlC].trim();
        if (emC >= 0 && /@/.test(r[emC] || '')) e2.email = r[emC].trim();
        ENR[s] = e2; added++;
      });
      store({ enr: ENR, headlines: HEAD });
      const mine = new Set(RAW.map(p => slugOf(p.url)).filter(Boolean)), matched = Object.keys(ENR).filter(s => mine.has(s)).length;
      build(); toast('Imported ' + fmt(added) + ' rows; ' + fmt(matched) + ' match your connections.');
    } catch (err) { toast('Could not import: ' + err.message); }
    e.target.value = '';
  };
  rd.readAsText(f);
};
$('enrClear').onclick = () => { if (!confirm('Remove all companies, titles and headlines you added? Your connections stay.')) return; ENR = {}; HEAD = {}; store({ enr: {}, headlines: {} }); build(); toast('Added data removed.'); };
// headline reader (runs on your Connections page, see connections.js)
let RD = {};
function drawReader() {
  const total = RD.total || RAW.length || 0, n = Object.keys(HEAD).length;
  $('rdBar').style.width = total ? Math.min(100, n / total * 100) + '%' : '0';
  $('rdText').textContent = RD.active ? 'Reading… ' + fmt(n) + (total ? ' of ' + fmt(total) : '') + ' headlines saved. Keep the LinkedIn tab open; you can use other tabs meanwhile.' : n ? fmt(n) + (total ? ' of ' + fmt(total) : '') + ' headlines saved' + (RD.done ? ' (finished).' : '. Press Start to continue where it stopped.') : 'Not started.';
  $('rdStart').disabled = !!RD.active; $('rdStop').disabled = !RD.active;
  $('rdStart').textContent = n && !RD.done ? 'Continue reading headlines' : 'Start reading headlines';
}
$('rdStart').onclick = async () => {
  RD = { active: true, at: Date.now(), total: RD.total || 0 }; await store({ caRead: RD });
  try { chrome.runtime.sendMessage({ type: 'ca-read-start' }); } catch (e) { }
  drawReader(); toast('Opened your Connections page. Leave it open; headlines appear here as they are read.');
};
$('rdStop').onclick = async () => { RD = Object.assign({}, RD, { active: false }); await store({ caRead: RD }); drawReader(); toast('Stopped. Press Continue any time to carry on.'); };
$('forgetAll').onclick = async () => {
  if (!confirm('Erase everything this extension saved: connections, added companies and headlines, templates, views and settings?')) return;
  await new Promise(r => chrome.storage.local.clear(r)); location.reload();
};

/* ================= files ================= */
function fileError(msg) { $('src').innerHTML = '<b>Could not read that file.</b> ' + esc(msg); toast('Could not read that file: ' + msg); if (document.body.classList.contains('mode-sync')) $('svFoot').textContent = 'That file did not work: ' + msg; }
async function useText(text, name) {
  const list = fromCSV(text); if (!list.length) throw new Error('No connections found in this file.');
  const fromArchive = X.state === 'downloaded' && /LinkedInDataExport|Connections\.csv \(from/i.test(name);
  await saveConnections(text, fromArchive ? 'Connections.csv (LinkedIn export)' : name);
  if (X.state === 'downloaded' || X.state === 'loading') await store({ caExport: Object.assign({}, X, { state: 'done', doneAt: Date.now(), checking: false, error: '', at: Date.now() }) });
  lastSync = Date.now(); lastSrc = fromArchive ? 'linkedin' : 'file'; hasData = true; isSample = false;
  const s = await getS(['baseline']); BASE = Array.isArray(s.baseline) ? new Set(s.baseline) : null;
  setSync(syncedLabel(), 'ok'); mode('dash');
  load(list, 'Loaded <b>' + esc(name) + '</b>: ' + fmt(list.length) + ' connections. Kept only on this computer.');
}
// Read the archive straight from Downloads (works when "Allow access to file URLs" is on for the extension)
function autoRead(path) {
  const url = 'file://' + (path.startsWith('/') ? '' : '/') + path.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/').replace(/^\/([A-Za-z])%3A/, '/$1:');
  const xhr = new XMLHttpRequest();
  try { xhr.open('GET', url); xhr.responseType = 'arraybuffer'; } catch (e) { return; }
  xhr.onload = () => { if (!xhr.response || !xhr.response.byteLength) return; csvFromZip(xhr.response).then(t => useText(t, 'Connections.csv (from ' + path.split(/[\\/]/).pop() + ')')).then(() => toast('Loaded your archive from Downloads.')).catch(() => { }); };
  xhr.onerror = () => { };
  try { xhr.send(); } catch (e) { }
}
function readFile(f) {
  if (!f) return;
  if (/\.zip$/i.test(f.name) || /zip/.test(f.type)) {
    f.arrayBuffer().then(csvFromZip).then(t => useText(t, 'Connections.csv (from ' + f.name + ')')).catch(e => fileError(e.message)).finally(() => { $('file').value = ''; });
    return;
  }
  const rd = new FileReader();
  rd.onload = () => { useText(rd.result, f.name).catch(e => fileError(e.message)); $('file').value = ''; };
  rd.readAsText(f);
}
$('file').onchange = e => readFile(e.target.files[0]);
['dragenter', 'dragover'].forEach(t => document.body.addEventListener(t, e => { e.preventDefault(); $('drop').classList.add('over'); }));
['dragleave', 'drop'].forEach(t => document.body.addEventListener(t, e => { e.preventDefault(); $('drop').classList.remove('over'); }));
document.body.addEventListener('drop', e => readFile(e.dataTransfer.files[0]));
function load(list, label) { RAW = list; filt = NOFILT(); page = 0; $('src').innerHTML = label; build(); }

/* ================= sync view & tabs ================= */
const IC2 = {
  wait: '<svg viewBox="0 0 24 24" stroke="#7FB8FF"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  ok: '<svg viewBox="0 0 24 24" stroke="#5FD69E"><path d="M5 12l4 4 10-10"/></svg>',
  warn: '<svg viewBox="0 0 24 24" stroke="#F2C96B"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/></svg>'
};
let lastSync = 0, lastSrc = 'linkedin', X = {}, hasData = false;
const hm = t => t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const ago = t => { if (!t) return ''; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : Math.round(m / 60) + ' h ago'; };
const syncedLabel = () => isSample ? 'Sample data · fictional people' : (lastSync ? (lastSrc === 'file' ? 'Loaded from file · ' : 'Synced from LinkedIn · ') + hm(lastSync) : 'Synced');
function setSync(text, kind) { $('pull').textContent = hasData ? 'Sync now' : 'Get from LinkedIn'; const s = $('sync'); s.className = 'pill' + (kind ? ' ' + kind : ''); s.innerHTML = '<i></i>' + esc(text); }
function mode(m) {
  document.body.classList.toggle('mode-sync', m === 'sync'); document.body.classList.toggle('mode-set', m === 'set');
  $('tabDash').classList.toggle('on', m === 'dash'); $('tabSync').classList.toggle('on', m === 'sync'); $('tabSet').classList.toggle('on', m === 'set');
  if (m === 'sync') renderSync(); if (m === 'set') { drawSettings(); drawReader(); }
  if (m !== 'dash' && $('dr').classList.contains('on')) $('drClose').onclick();
}
function sync() { try { chrome.runtime.sendMessage({ type: 'ca-sync' }); } catch (e) { } }
function renderSync() {
  const stale = Date.now() - (X.at || 0) > 180000;
  let st = X.state || (X.checking ? 'checking' : 'start');
  if (stale && (st === 'loading' || st === 'requesting' || st === 'checking')) st = hasData ? 'start' : 'error';
  if (stale && X.checking) X = Object.assign({}, X, { checking: false });
  const steps = ['s1', 's2', 's3', 's4'], set = (arr) => steps.forEach((id, i) => { $(id).className = arr[i] || ''; });
  let title = 'Getting your connections', text = 'Using your LinkedIn login in Chrome. Nothing to do: this page updates by itself.', icon = 'wait', pct = 10, act = 'Check now', foot = '';
  $('s2t').textContent = X.requested ? 'Requested ' + hm(X.requested) : 'Asks LinkedIn for your connections';
  const fileOnly = hasData && (st === 'start' || (st === 'checking' && !X.state));
  if (fileOnly) { set(['done', 'done', 'done', 'done']); pct = 100; icon = 'ok'; title = fmt(all.length) + ' connections loaded'; text = (isSample ? 'This is sample data.' : 'Loaded from a file' + (lastSync ? ' on ' + hm(lastSync) : '') + '.') + ' Click "Sync now" to fetch the latest from LinkedIn.'; act = 'Sync now'; }
  else if (st === 'start' || st === 'checking' || st === 'requesting') { set(st === 'requesting' ? ['done', 'now'] : ['now']); pct = st === 'requesting' ? 30 : 12; }
  if (st === 'pending') { set(['done', 'done', 'now']); pct = 60; title = 'LinkedIn is preparing your archive'; text = (X.note === 'fast-checked' ? 'We opened the archive LinkedIn has ready: it has your profile and invitations but not your connections yet. Those come in the larger archive. ' : X.note === 'fast' ? 'LinkedIn has sent the quick part (profile, invitations). Your connections come in the larger archive. ' : 'This usually takes 10 minutes and can take up to 24 hours. ') + 'It keeps checking every 5 minutes, even with this page closed.'; }
  if (st === 'loading') { set(['done', 'done', 'done', 'now']); pct = 90; title = 'Loading your connections'; }
  if (st === 'done') { set(['done', 'done', 'done', 'done']); pct = 100; icon = 'ok'; title = (all.length ? fmt(all.length) + ' connections' : 'Connections') + ' loaded'; text = 'Synced ' + hm(X.doneAt || X.at) + '.'; act = 'Sync again'; }
  if (st === 'downloaded') { set(['done', 'done', 'done', 'bad']); pct = 90; icon = 'warn'; const fn = (X.file || '').split(/[\\/]/).pop(); title = 'One click left: pick the archive'; text = 'LinkedIn saved your archive to your Downloads folder' + (fn ? ' as ' + fn : '') + '. Click "Choose the downloaded ZIP" and pick it (no need to unzip). To skip this step next time, turn on "Allow access to file URLs" for this extension in chrome://extensions.'; act = 'Choose the downloaded ZIP'; }
  if (st === 'needs-login') { set(['bad']); pct = 12; icon = 'warn'; title = 'LinkedIn needs you for a moment'; text = (X.error || 'LinkedIn wants you to sign in or confirm.') + ' Open LinkedIn, do that, and this page carries on by itself.'; act = 'Open LinkedIn'; }
  if (st === 'error') { set(['bad']); pct = 12; icon = 'warn'; title = 'Could not reach your export'; text = (X.error || (stale ? 'The last sync did not finish.' : 'Something went wrong.')) + ' Make sure you are signed in to LinkedIn in this Chrome, then try again.'; act = 'Try again'; }
  if (X.checking) foot = hasData ? 'Looking for a newer archive in the background…' : 'Checking LinkedIn now…'; else if (X.lastCheck) foot = 'Last checked ' + ago(X.lastCheck) + (st === 'pending' ? ' · next check within 5 min' : '');
  $('svTitle').textContent = title; $('svText').textContent = text; $('svIcon').innerHTML = IC2[icon]; $('svIcon').className = 'svi' + (icon === 'wait' ? '' : ' ' + icon);
  $('svBar').style.width = pct + '%'; $('svFoot').textContent = foot; $('svAct').textContent = act;
  $('svOpen').style.display = hasData ? '' : 'none'; $('svAct').className = hasData ? 'btn' : 'btn pri';
  if (hasData) { setSync(syncedLabel(), isSample ? '' : 'ok'); return; }
  if (st === 'pending') setSync('Waiting for LinkedIn · requested ' + new Date(X.requested || X.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }), 'wait');
  else if (st === 'needs-login' || st === 'error') setSync(st === 'error' ? 'Sync problem' : 'LinkedIn needs you', 'wait');
  else if (X.checking) setSync('Checking LinkedIn…', 'wait');
}
$('svAct').onclick = () => { if (X.state === 'downloaded') { $('file').click(); return; } if (X.state === 'needs-login') { try { chrome.runtime.sendMessage({ type: 'ca-show-linkedin' }); } catch (e) { } } else sync(); };
$('pull').onclick = () => { mode('sync'); sync(); };
$('tabSync').onclick = () => mode('sync');
$('tabSet').onclick = () => mode('set');
$('tabDash').onclick = () => { if (all.length) mode('dash'); else toast('No connections yet. Sync from LinkedIn, open a file, or preview with sample data.'); };
$('svOpen').onclick = () => mode('dash');
$('svSample').onclick = () => { showSample(); mode('dash'); };
setInterval(() => { if (document.body.classList.contains('mode-sync')) renderSync(); }, 30000);
const showSample = () => { isSample = true; hasData = true; BASE = null; setSync(syncedLabel(), ''); load(sample(), '<b>Sample data</b> (fictional people). Your own data replaces it as soon as it is loaded.'); };
$('forget').onclick = async () => {
  if (!confirm('Forget the connections file? Templates, added companies and settings stay.')) return;
  await new Promise(r => chrome.storage.local.remove(['csv', 'csvName', 'csvAt', 'caExport', 'baseline'], r));
  hasData = false; X = {}; RAW = []; all = []; isSample = false; build(); mode('sync');
};

/* ================= storage events ================= */
let rebuildT;
const rebuildSoon = () => { clearTimeout(rebuildT); rebuildT = setTimeout(build, 1500); };
async function loadStored(note) {
  const s = await getS(['csv', 'csvName', 'csvAt', 'baseline']);
  if (!s.csv) return false;
  const list = fromCSV(s.csv);
  BASE = Array.isArray(s.baseline) ? new Set(s.baseline) : null;
  hasData = true; isSample = false; lastSync = s.csvAt || Date.now(); lastSrc = /LinkedIn export/.test(s.csvName || '') ? 'linkedin' : 'file';
  setSync(syncedLabel(), 'ok');
  load(list, 'Loaded <b>' + esc(s.csvName || 'Connections.csv') + '</b> on ' + new Date(lastSync).toLocaleDateString('en-GB') + ': ' + fmt(list.length) + ' connections.' + (note ? ' ' + note : ''));
  return true;
}
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local') return;
  if (ch.headlines) { HEAD = ch.headlines.newValue || {}; drawReader(); rebuildSoon(); }
  if (ch.caRead) { RD = ch.caRead.newValue || {}; drawReader(); }
  if (ch.csv && ch.csv.newValue && /LinkedIn export/.test((ch.csvName && ch.csvName.newValue) || '')) {
    loadStored().then(ok => { if (ok) { mode('dash'); toast('Your LinkedIn connections are loaded.'); } });
  }
  if (ch.caExport && ch.caExport.newValue) {
    X = ch.caExport.newValue;
    if (X.state === 'downloaded' && X.file && X.file !== (ch.caExport.oldValue || {}).file) autoRead(X.file);
    if (X.state === 'done' && !ch.csv) loadStored('Up to date.').then(ok => { if (ok) { mode('dash'); toast('Synced: your connections are up to date.'); } else renderSync(); });
    else renderSync();
  }
});

/* ================= start ================= */
(async () => {
  try { $('ver').textContent = 'Connection Analyser ' + chrome.runtime.getManifest().version + ' · data stays on this computer'; } catch (e) { }
  const s = await getS(['tpls', 'tplSel', 'roleTpl', 'msgLimit', 'autoSync', 'catRoles', 'catSen', 'mergeRules', 'enr', 'headlines', 'perPage', 'mailApp', 'caExport', 'caRead', 'day', 'n']);
  if (Array.isArray(s.tpls) && s.tpls.length) { TPLS = s.tpls; tplSel = Math.min(s.tplSel || 0, TPLS.length - 1); }
  ROLE_TPL = s.roleTpl || {}; MAIL_APP = s.mailApp || 'gmail'; $('mailApp').value = MAIL_APP; $('autoSync').checked = !!s.autoSync;
  if (s.catRoles) { catRolesText = s.catRoles; ROLES = parseCats(s.catRoles); } if (s.catSen) { catSenText = s.catSen; SEN = parseCats(s.catSen); }
  $('catRoles').value = catRolesText; $('catSen').value = catSenText;
  mergeText = s.mergeRules || ''; MERGE_USER = parseMerge(mergeText); $('mergeRules').value = mergeText;
  ENR = s.enr || {}; HEAD = s.headlines || {}; PER = s.perPage || 100; $('per').value = String(PER);
  X = s.caExport || {}; RD = s.caRead || {}; DAY = { day: s.day || '', n: s.n || 0 };
  drawTplEditor(); drawRoleTpl(); drawReader();
  if (X.state === 'downloaded' && X.file) autoRead(X.file);
  if (await loadStored().catch(() => false)) { mode('dash'); if (X.state === 'pending') renderSync(); return; }
  // No data yet: open on the data page and start pulling automatically
  mode('sync'); renderSync();
  if (X.state !== 'needs-login') sync();
})();
}
