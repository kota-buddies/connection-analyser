
{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = n => Number(n || 0).toLocaleString('en-US');
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
const store = (o) => new Promise(r => { try { chrome.storage.local.set(o, r); } catch (e) { r(); } });
const getS = (k) => new Promise(r => { try { chrome.storage.local.get(k, r); } catch (e) { r({}); } });
const toast = m => { const t = $('toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 4200); };

/* ================= categories (editable in Settings) ================= */
// Checked top to bottom, first match wins; a group may appear twice (clear cases first, vaguer words later)
const DEF_ROLES = `Intern: intern, interns, internship, student, trainee, fresher, undergrad, undergraduate, aspiring, apprentice
Investor: investor, investors, venture*, vc, angel, venture capital, private equity, fund manager, general partner
Founder: founder, co-founder, cofounder, owner, entrepreneur, proprietor
Executive: ceo, cto, cfo, coo, cio, cpo, chief, president, managing director, managing partner, chairman, chairperson, board member, board of directors
HR: recruit*, talent, hr, hrbp, human resource, human resources, people ops, people operations, people partner, hiring, staffing, sourcer, learning and development
Product: product manage*, product owner, product lead, product leader, head of product, director of product, product strategy, product analyst, pm
Design: product design*, designer, ux, ui
Education: professor, researcher, lecturer, postdoc*, post-doc*, phd, doctoral, teacher, faculty, scholar, tutor, instructor, educator, education, academic, academics, chancellor, research assistant, research associate, research fellow, teaching
Legal: lawyer, attorney, advocate, legal
Sales: sales, marketing, marketer, business development, bd, account manager, account executive, account director, strategic account*, partnerships, pre-sales, presales, seo, copywriter, brand*, growth, gtm, advertising
Data & AI: data, machine learning, ml, ai, a.i., artificial intelligence, analytics, scientist, kaggle, deep learning, nlp, computer vision, llm, genai, agentic, business intelligence, bi, power bi, powerbi, tableau, statistician
Engineering: engineer*, developer, sde, sdet, swe, technical staff, senior member technical, software, devops, architect, programmer, full stack, fullstack, backend, frontend, sre, qa, tester, testing, quality analyst, quality assurance, technical, tech lead, technology, technologist, cloud, cyber*, security analyst, network*, salesforce, sap, servicenow, system administrator, systems administrator, it support, robotics, technician
Operations: project*, program manager, programme manager, program management, operations, operational, scrum*, delivery, supply chain, logistics, procurement, process associate, process executive, process specialist, pmo, transformation, change management, customer success, customer support, customer service, customer experience, support, administrator, coordinator, office
Finance: finance, financial, investment, bank*, audit*, account*, tax, risk, equity, equities, credit, treasury, actuar*, insurance, wealth, trader, trading, dealer
Consulting: consult*, analyst, strategy, strategist, advisory, advisor
Product: product
Design: design, creative
Education: research, training, trainer, counselor, counsellor, coach, mentor
Content: writer, editor, editorial, journalist, content, communications, media, blogger, author, translator
Legal: counsel, compliance
Healthcare: doctor, physician, medical, clinical, pharma*, nurse, health*, physiotherapist
Management: manager, director, head, vp, vice president, lead, leader, principal, partner, team lead, associate, executive, officer, specialist, assistant, management`;
const DEF_SEN = `Intern: intern, interns, internship, student, undergrad, undergraduate, aspiring
Founder: founder, co-founder, cofounder, owner, entrepreneur, proprietor
Executive: ceo, cto, cfo, coo, cio, cpo, chief, president, managing director, managing partner, chairman, chairperson
Director: vp, vice president, director, head, partner, general manager
Junior: associate software engineer, associate engineer, associate developer, associate data scientist, associate data analyst, associate data engineer, associate analyst, junior, trainee, fresher, graduate, apprentice, entry level
Manager: manager, lead, leader, supervisor
Senior: senior, sr, ii, iii, iv, v, staff, principal, architect, expert, professor
Junior: i, assistant`;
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
hcl = HCLTech
hcl tech* = HCLTech
hcltech* = HCLTech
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
const SUFFIX = /(?:\s*&)?[\s,]+(inc|llc|ltd|limited|pvt|private|corp|corporation|co|gmbh|plc|llp|s\.?a|ag|bv|pte)\.?$/i;
function normCo(n) { let s = String(n || '').replace(/\s+/g, ' ').trim().replace(/[.,;:\s]+$/, ''); let prev; do { prev = s; s = s.replace(SUFFIX, '').trim(); } while (s !== prev); return s; }
function canonCo(raw) {
  const n = normCo(raw); if (!n) return '';
  for (const [re, to] of MERGE_USER) if (re.test(n) || re.test(String(raw).trim())) return to;
  for (const [re, to] of MERGE_BUILTIN) if (re.test(n)) return to;
  return n;
}

/* ================= job title clean-up ================= */
// One spelling per title ("SDE-2", "Software Dev Engineer 2" → "Software Engineer II"; the level is then shown as seniority, see noLevel). Only what is shown and grouped changes: the saved file keeps the original.
const WORDS = {}; // the usual way to write a word, whatever its case in the file
('AI ML HR IT UI UX QA BI CEO CTO CFO COO CIO CMO CPO CHRO CISO CRM ERP SEO SAP AWS GCP SQL NLP LLM API SRE ETL VLSI ASIC RTL RPA GIS PMO SDET USA UK MBA CA R&D DevOps MLOps LLMOps DevSecOps FinTech EdTech GenAI SaaS IoT iOS macOS '
  + 'JavaScript TypeScript PhD PowerBI .NET').split(' ').forEach(w => { WORDS[w.toLowerCase()] = w; });
const SMALL = /^(of|and|the|for|in|at|to|with|on|a|an|by|de|del|la|en|et|y|da|do|e)$/i;
const ROMAN = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V' };
const TITLE_RULES = [
  [/[’']\s?\d\d\b/g, ''], [/\s*\(IC\s?-?\d\)/gi, ''], [/\bpostdoc\b/gi, 'Postdoc'],
  [/^SSE\b/g, 'Senior Software Engineer'], [/^ASE\b/g, 'Associate Software Engineer'], [/^SE\b/g, 'Software Engineer'], [/\ba-?sde\b/gi, 'Associate Software Engineer'],
  [/\bsoftware dev(?:elopment|eloper)?\.?\s+engineer\b(?!\s+in\s+test)/gi, 'Software Engineer'], [/\bs[dw]e(?=[\s-]*[1-5]?\b)/gi, 'Software Engineer '], [/\bsoftware developer\b/gi, 'Software Engineer'],
  [/\bDGM\b/g, 'Deputy General Manager'], [/\bAGM\b/g, 'Assistant General Manager'], [/\bTPM\b/g, 'Technical Program Manager'], [/\bBDE\b/g, 'Business Development Executive'], [/^PM\b/g, 'Product Manager'], [/\bdev$/i, 'Developer'],
  [/\bsr\b\.?\s*/gi, 'Senior '], [/\bjr\b\.?\s*/gi, 'Junior '], [/\bmgr\b\.?/gi, 'Manager'], [/\basst\b\.?\s*/gi, 'Assistant '], [/\bengg?r\b\.?/gi, 'Engineer'],
  [/\bsvp\b/gi, 'Senior Vice President'], [/\bavp\b/gi, 'Assistant Vice President'], [/\bevp\b/gi, 'Executive Vice President'], [/\bvp\b/gi, 'Vice President'], [/\bvice[\s-]+president\b/gi, 'Vice President'],
  [/\bchief executive officer\b(\s*\(ceo\))?/gi, 'CEO'], [/\bchief technology officer\b(\s*\(cto\))?/gi, 'CTO'], [/\bchief financial officer\b(\s*\(cfo\))?/gi, 'CFO'], [/\bchief operating officer\b(\s*\(coo\))?/gi, 'COO'],
  [/^GET\b/g, 'Graduate Engineer Trainee'], [/\bMTS\b/g, 'Member of Technical Staff'], [/\bHRBP\b/g, 'HR Business Partner'], [/\bBIE\b/g, 'Business Intelligence Engineer'], [/\bFDE\b/g, 'Forward Deployed Engineer'],
  [/\bgen(erative)?[\s-]*(ai|artificial intelligence)\b/gi, 'GenAI'], [/\bartificial intelligence\b/gi, 'AI'],
  [/\bco[\s-]*founder\b/gi, 'Co-Founder'], [/\bfull[\s-]*stack\b/gi, 'Full Stack'], [/\bfront[\s-]+end\b/gi, 'Frontend'], [/\bback[\s-]+end\b/gi, 'Backend'], [/\bdev[\s-]+ops\b/gi, 'DevOps'],
  [/\b((?:Co-)?Founder)\s*(?:[,|/&+-]|\band\b)?\s*(CEO|CTO|COO|CFO)\b/gi, '$1 & $2'],
  [/\b(CEO|CTO|COO|CFO)\s*(?:[,|/&+-]|\band\b)?\s*((?:Co-)?Founder)\b/gi, '$2 & $1'],
  // "Engineer 2", "Engineer-2", "Engineer - II" → "Engineer II"
  [/\b(engineer|developer|scientist|analyst|consultant|designer|manager|architect|programmer|tester|specialist|associate|recruiter|staff)[\s,–-]*\(?\s*([1-5]|i{1,3}|iv|v|ll|lll)\)?(?![\w.+%-])/gi, (m, w, n) => w + ' ' + (ROMAN[n] || n.replace(/l/gi, 'I').toUpperCase())]
];
const titleCache = new Map();
function cleanTitle(raw, company) {
  let s = String(raw || ''); if (!s.trim()) return '';
  const key = s + '\n' + (company || ''); if (titleCache.has(key)) return titleCache.get(key);
  s = s.normalize('NFKC').replace(/[\p{Extended_Pictographic}\u200b-\u200f\ufe0f]/gu, ' ').replace(/\s+/g, ' ').trim();
  const at = company && s.match(/^(.+?)\s*(?:\bat\b|@)\s*(.+)$/i); // "Data Scientist at Google" when the company is Google
  if (at && canonCo(at[2]).toLowerCase() === company.toLowerCase()) s = at[1];
  for (const [re, to] of TITLE_RULES) s = s.replace(re, to);
  s = s.replace(/^[\s|,;:/&–—•·*-]+|[\s|,;:/&–—•·*-]+$/g, '').replace(/\s+/g, ' ');
  const letters = s.replace(/[^A-Za-z]/g, ''), shout = letters.length > 5 && letters === letters.toUpperCase(); // ALL CAPS
  s = s.split(/([\s/(),|&-]+)/).map((w, i) => {
    if (!/[A-Za-z]/.test(w)) return w;
    const k = w.toLowerCase(); if (WORDS[k]) return WORDS[k];
    if (i > 0 && SMALL.test(w)) return k;
    if (/^(ii|iii|iv)$/i.test(w)) return w.toUpperCase();
    return w === k ? w[0].toUpperCase() + w.slice(1) : shout && w.length > 3 ? w[0] + k.slice(1) : w;
  }).join('');
  titleCache.set(key, s); return s;
}
// The level moves out of the title and into seniority: "Software Engineer II" → "Software Engineer", Senior
const noLevel = t => t.replace(/([A-Za-z)])\s+(?:I{1,3}|IV|V)(?=$|[\s,/(|&–-])/g, '$1').trim();
// Words that mislead the keyword rules below: a Vice President is not a President, a Product Owner does not own the company
const MISLEADING = [
  [/\b(?:assistant vice president|avp)\b/gi, 'Manager'], // a mid-level grade in banks and IT, not an executive
  [/\bvice[\s-]+president\b/gi, 'VP'], [/\bfounder[’'`]?s?[’'`]?\s+office\b/gi, 'Strategy'], [/\b(?:office of (?:the )?|(?:assistant|advisor|adviser) to (?:the )?)(ceo|cto|cfo|coo|president|founder|chairman)\b/gi, 'Assistant'], [/\bchief of staff\b/gi, 'Head'],
  [/\b(product|process|service|system|data|platform|application|project)\s+owner\b/gi, '$1'], [/\b(business|people|talent|hr|client|technology|channel|delivery|recruitment|recruiting|acquisition|finance)\s+partner\b/gi, '$1'],
  [/\bmember of (?:the )?technical staff\b/gi, 'Engineer'], [/\bmember technical staff\b/gi, 'Engineer']
];
const forRules = t => MISLEADING.reduce((s, [re, to]) => s.replace(re, to), t);

/* ================= headlines & enrichment ================= */
const slugOf = u => { const m = String(u || '').match(/linkedin\.com\/in\/([^/?#\s"]+)/i); return m ? decodeURIComponent(m[1]).toLowerCase().replace(/\/$/, '') : ''; };
// A headline is free text: "3x Top Voice | Data Scientist @ Zoho | Ex-Google | IIT". Find the part that is the current job.
const SPLIT = /\s*(?:\|+|[•·●▪◆｜¦]|\s(?:l{1,2}|\/)\s(?=\s*[A-Z])|\/\/|\s[–—]\s)\s*/;
const JOB = /\b(?:engineer|developer|programmer|scientist|analyst|architect|manager|lead|leader|director|head|(?:co-?)?founder|founding|ceo|cto|cfo|coo|cio|cpo|chro|ciso|president|vp|avp|svp|consultant|associate\d?|specialist|officer|principal|partner|intern|trainee|apprentice|student|undergrad(?:uate)?|professor|lecturer|teacher|faculty|researcher|scholar|postdoc|recruiter|designer|executive|administrator|admin|coordinator|advis[eo]r|counsell?or|counsel|trainer|instructor|sde[\s-]?\d?|sdet|swe|mts|fde|bie|hrbp|member of (?:the )?technical staff|writer|copywriter|editor|marketer|strategist|tester|owner|accountant|auditor|investor|attorney|lawyer|advocate|doctor|physician|nurse|representative|evangelist|negotiator|dealer|trader|assistant|fellow|technician|supervisor|generalist|buyer|statistician|pm|dgm|agm|gm|tpm|bde|dev|sourcer|graduate engineer trainee|chairman|expert|practitioner|professional)s?\b/i;
const WEAK = /\b(?:mentor|speaker|creator|author|ambassador|influencer|enthusiast|coach|blogger|youtuber|volunteer|entrepreneur|technologist|freelancer?|builder)\b/i;
const PAST = /^\W*(?:ex|former(?:ly)?|prev(?:ious(?:ly)?)?|past|worked|alum(?:ni|nus|na)?|attended)\b/i;
const NOTJOB = /\b(?:certified|certifications?|certificate|winner|finalist|semi-finalist|hackathon|award(?:ed|ee)?|top voice|rank(?:ed)?|seeking|looking for|open to|open for|hiring for|helping|i help|i build|i talk|world[’']?s top|top \d+%?|passionate about|patents?|followers|scholarship|gold medalist|joiner|yoe|(?:\d\+?\s*)years?)\b/i;
const SCHOOL = /\b(?:university|college|institute of|school|iit|iiit|nit|iim|bits|vit|srm|kiit|mit|stanford|nyu|cmu|b\.?\s?tech|m\.?\s?tech|btech|mtech|b\.?e\.?|b\.?sc|m\.?sc|msc|mscs|bca|mca|mba|pgdm|b\.?com|bcom|cse|undergrad(?:uate)?|master[’']?s?|bachelor[’']?s?|ph\.?\s?d)\b/i;
const TOOLS = /^(?:aws|amazon web services|sap|salesforce|oracle|azure|microsoft azure|google cloud|gcp|snowflake|databricks|tableau|linkedin|github|docker|python|java|sql|react|servicenow|power bi)$/i;
const LEGAL = /\b(?:inc|llc|ltd|limited|pvt|corp|corporation|gmbh|plc|llp)\b\.?\s*$/i;
const PICTO = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u200b-\u200f\ufe0f\u20e3]/gu;
const isKnownCo = (t, known) => !TOOLS.test(t) && !JOB.test(t) && t.length < 45 && (LEGAL.test(t) || known.has(canonCo(t).toLowerCase()));
// "Data Analyst graduating from …", "AI Engineer working on …": only the job itself
const cut = t => t.replace(/(\w{3,})[\s,]+(?:working|exploring|building|speciali[sz]\w*|focus(?:ed|ing)|graduating|transforming|driving|helping|leading|leveraging|who|with|passionate)\b.*$/i, '$1').trim();
function splitAt(seg) { // "Data Scientist at Google, India" → title and company
  seg = seg.replace(/^GET\b/, 'Graduate Engineer Trainee');
  const m = seg.match(/^(.*?)(?:\s+at\s+|\s*@\s*)+(.+)$/i); if (!m) return { position: cut(seg), company: '' };
  const co = m[2].split(/\s*(?:[,(\[;|]|\s[-–]\s|\s&\s(?=[A-Z][\w]*(?:ing|er)\b)|\bex-|\bformerly\b)/i)[0].replace(/^[@\s]+/, '');
  return { position: cut(m[1]), company: co.replace(/[’']\d\d\b.*$/, '').replace(/[\s&+|-]+$/, '').trim() };
}
const NO_CO = new Set(Object.values(MERGE_BUILTIN).map(([, to]) => to.toLowerCase()));
const headCache = new Map();
// position: the current job title ('' if the headline has none), company, about: the rest that is not about former jobs
function parseHeadline(h, known) {
  known = known || NO_CO;
  const key = String(h || '') + '\n' + known.size; if (headCache.has(key)) return headCache.get(key);
  const segs = String(h || '').normalize('NFKC').replace(PICTO, ' | ').replace(/([|,(]\s*|\s)(ex|former|formerly|previously|prev)\b(?=[\s:.-]*[@A-Z])/g, ' | $2').split(SPLIT)
    .map(x => x.replace(/^[\s"'“”,;:.#&+*)\]–—-]+|[\s"“”,;:&+*(\[–—-]+$/g, '').replace(/\s+/g, ' ')).filter(x => /[\p{L}]{2}/u.test(x));
  const now = segs.filter(x => !PAST.test(x));
  const score = x => { const { position, company } = splitAt(x);
    if (/^i\s/i.test(x) || (NOTJOB.test(x) && !(company && JOB.test(position)))) return 0;
    if (JOB.test(position) && position.length < 90) return 4;
    if (company && !SCHOOL.test(x) && position && position.length < 60 && !/[’']\d\d\b|^building$/i.test(position)) return 3;
    return WEAK.test(position) ? 1 : 0; };
  let best = -1, top = 0; now.forEach((x, i) => { const n = score(x); if (n > top) { top = n; best = i; } });
  let position = '', company = '';
  if (best >= 0) {
    ({ position, company } = splitAt(now[best]));
    const m = !company && position.match(/^(.+?)(?:\s+[-–]\s+|,\s+)([^,–-]+)$/); // "SDE 2 - Goldman Sachs"
    if (m && JOB.test(m[1]) && (isKnownCo(m[2], known) || (/\b(?:university|college|institute)\b/i.test(m[2]) && !JOB.test(m[2])))) { position = m[1]; company = m[2]; }
    if (!company) { const c = now.slice(best + 1, best + 3).find(x => isKnownCo(x, known)); if (c) company = c; } // "Manager, Risk | Barclays"
  }
  const about = now.filter((x, i) => i !== best).join(' | ');
  const student = !position && (/\b(?:pursuing|student|undergrad\w*|candidate)\b/i.test(about) || (SCHOOL.test(about) && /(?:@|[’'`]\s?(?:2[7-9]|3\d)\b|\b20(?:2[7-9]|3\d)\b)/.test(about)));
  const yrs = Math.max(0, ...[...String(h || '').matchAll(/\b(\d{1,2})\s*\+?\s*(?:years?|yrs?|yoe)\b/gi)].map(m => +m[1]));
  const out = { position, company, about, student, years: yrs }; headCache.set(key, out); return out;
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
// Role: the title decides; a title that only gives a rank ("Associate", "Manager") or none at all is settled by the rest of the headline.
// Seniority: only the title counts, plus "12+ years" in a headline whose title gives no level.
const RANK_ONLY = 'Management', MID = 'Mid-level';
function groupOf(position, rawTitle, ph) {
  if (!position && !ph.about) return { role: 'Not stated', sen: 'Not stated' };
  const rule = forRules(position) + ' | ' + forRules(rawTitle); // your own keywords can match either spelling
  let role = position ? classify(rule, ROLES, 'Other') : ph.student ? ROLES[0][0] : 'Other';
  if (role === 'Other' || role === RANK_ONLY) { // a plain rank: what is it a manager or associate of?
    const r = ph.about ? classify(forRules(ph.about), ROLES.filter(x => x[0] !== RANK_ONLY && !/^(intern|founder|executive|investor)/i.test(x[0])), '') : ''; if (r) role = r; }
  let sen = position ? classify(rule, SEN, MID) : ph.student ? SEN[0][0] : 'Not stated';
  if (sen === MID && ph.years >= 8) sen = (SEN.find(x => /^senior/i.test(x[0])) || [MID])[0];
  return { role, sen };
}
let RAW = [], all = [], view = [], BASE = null, isSample = false;
const NOFILT = () => ({ co: [], role: [], sen: [], year: [], q: '', em: false });
let filt = NOFILT(), sortK = 'date', sortDir = -1, page = 0, PER = 100;
function build() {
  const caseMap = new Map(), seenCo = new Map();
  for (const p of RAW) { // companies named by two or more people are recognized in other people's headlines too
    const hl = HEAD[slugOf(p.url)], k = canonCo(p.company || (hl && parseHeadline(hl).company) || '').toLowerCase(); if (k.length > 1) seenCo.set(k, (seenCo.get(k) || 0) + 1);
  }
  const known = new Set(NO_CO); for (const [k, n] of seenCo) if (n > 1) known.add(k);
  const people = RAW.map(p => {
    const slug = slugOf(p.url), e = (slug && ENR[slug]) || {}, hl = slug && HEAD[slug];
    const ph = parseHeadline(hl || '', known);
    const rawCo = p.company || e.company || ph.company || '';
    const co = canonCo(rawCo), rawTitle = p.position || e.position || ph.position || '', full = cleanTitle(rawTitle, co), position = noLevel(full);
    const { role, sen } = groupOf(full, rawTitle, ph);
    if (co) { const k = co.toLowerCase(); const m = caseMap.get(k) || new Map(); m.set(co, (m.get(co) || 0) + 1); caseMap.set(k, m); }
    return { ...p, slug, position, rawTitle, company: co, email: p.email || e.email || '', headline: hl || '', filled: !p.company && !!co,
      role, sen, year: p.date ? p.date.getFullYear() : null,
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
    && (!filt.em || okEmail(p.email)) && (!filt.nw || p.isNew) && (!q || (p.name + ' ' + p.company + ' ' + p.position + ' ' + p.rawTitle + ' ' + p.headline).toLowerCase().includes(q)));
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
      + '<div class="sub" title="' + esc(p.headline || p.rawTitle) + '">' + esc(p.position || p.headline || '') + '</div>'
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
  const names = [...new Set(ROLES.map(r => r[0]))].concat(['Other']);
  $('roleTpl').innerHTML = names.map(n => '<label for="rt-' + esc(n) + '">' + esc(n) + '</label><select id="rt-' + esc(n) + '" data-role="' + esc(n) + '"><option value="">Default template</option>' + TPLS.map((t, i) => '<option value="' + i + '"' + (ROLE_TPL[n] === i ? ' selected' : '') + '>' + esc(t.name) + '</option>').join('') + '</select>').join('');
  $('roleTpl').querySelectorAll('select').forEach(s => s.onchange = () => { if (s.value === '') delete ROLE_TPL[s.dataset.role]; else ROLE_TPL[s.dataset.role] = +s.value; saveTpls(); });
}
$('mailApp').onchange = e => { MAIL_APP = e.target.value; store({ mailApp: MAIL_APP }); render(); toast('Email buttons now open ' + e.target.selectedOptions[0].text.replace(/ \(.*/, '') + '.'); };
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
// reading your Connections page (see connections.js)
let RD = {};
const STALE = 200000; // no sign of life for this long: the LinkedIn window is gone (hidden pages may only wake once a minute)
const reading = () => !!RD.active && (RD.needs === 'login' || Date.now() - (RD.at || 0) < STALE);
const unfinished = () => !!RD.at && !RD.done && !!(RD.seen || RD.reached);
async function startReading() {
  const resume = unfinished();
  if (!resume && (!hasData || isSample) && !confirm('No connections are loaded yet, so this will read everyone: roughly 10 minutes per 1,000 connections, in a minimized LinkedIn window. LinkedIn does not allow automated reading and can limit or close accounts for it, and a long read is riskier.\n\nIf you have a Connections.csv, press Cancel and open it first. Then only new people are read.\n\nRead everyone?')) return;
  RD = { active: true, at: Date.now(), total: resume ? RD.total || 0 : 0, seen: 0, added: 0, reached: resume ? RD.reached || RD.seen : 0 }; await store({ caRead: RD });
  tell('ca-read-start', { resume });
  mode('sync');
}
const hasOlder = () => !!(BASE && BASE.size); // an update stops early, so time left for everyone would mislead
const tell = (type, more) => { try { chrome.runtime.sendMessage(Object.assign({ type }, more)); } catch (e) { } };
async function stopReading() { RD = Object.assign({}, RD, { active: false }); await store({ caRead: RD }); renderSync(); toast('Stopped. What was read is saved.'); }

$('forgetAll').onclick = async () => {
  if (!confirm('Erase everything this extension saved: connections, added companies and headlines, templates, views and settings?')) return;
  await new Promise(r => chrome.storage.local.clear(r)); location.reload();
};

/* ================= files ================= */
function fileError(msg) { $('src').innerHTML = '<b>Could not read that file.</b> ' + esc(msg); toast('Could not read that file: ' + msg); if (document.body.classList.contains('mode-sync')) $('svFoot').textContent = 'That file did not work: ' + msg; }
async function useText(text, name) {
  const list = fromCSV(text); if (!list.length) throw new Error('No connections found in this file.');
  await saveConnections(text, name);
  tell('ca-read-cancel'); await new Promise(r => chrome.storage.local.remove(['caRead', 'caKnown'], r)); RD = {}; // a new list: an unfinished read of the old one no longer applies
  lastSync = Date.now(); lastSrc = 'file'; hasData = true; isSample = false;
  const s = await getS(['baseline']); BASE = Array.isArray(s.baseline) ? new Set(s.baseline) : null;
  setSync(syncedLabel(), 'ok'); mode('dash');
  load(list, 'Loaded <b>' + esc(name) + '</b>: ' + fmt(list.length) + ' connections. Kept only on this computer.');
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
let lastSync = 0, lastSrc = 'linkedin', hasData = false;
const hm = t => t ? new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const syncedLabel = () => isSample ? 'Sample data · fictional people' : (lastSync ? (lastSrc === 'file' ? 'Loaded from file · ' : 'Read from LinkedIn · ') + hm(lastSync) : 'Synced');
function setSync(text, kind) { const s = $('sync'); s.className = 'pill' + (kind ? ' ' + kind : ''); s.innerHTML = '<i></i>' + esc(text); }
function mode(m) {
  document.body.classList.toggle('mode-sync', m === 'sync'); document.body.classList.toggle('mode-set', m === 'set');
  $('tabDash').classList.toggle('on', m === 'dash'); $('tabSync').classList.toggle('on', m === 'sync'); $('tabSet').classList.toggle('on', m === 'set');
  if (m === 'sync') renderSync(); if (m === 'set') { drawSettings(); }
  if (m !== 'dash' && $('dr').classList.contains('on')) $('drClose').onclick();
}
function renderSync() {
  const steps = ['s1', 's2', 's3'], set = arr => steps.forEach((id, i) => { $(id).className = arr[i] || ''; });
  const real = hasData && !isSample, on = reading(), lost = !!RD.active && !on, n = Math.max(RD.seen || 0, RD.reached || 0); // everyone saved so far, also right after Continue
  const count = fmt(n) + (RD.total ? ' of ' + fmt(RD.total) : '');
  let title = 'Read your connections', icon = 'wait', pct = 0, act = 'Read from LinkedIn', foot = '';
  let text = 'Open a Connections.csv first if you have one: then only people added since are read, which takes a few seconds. Without one, everyone has to be read from your LinkedIn Connections page, at roughly 10 minutes per 1,000 people.';
  if (real) { set(['done', 'done', 'done']); pct = 100; icon = 'ok'; title = fmt(RAW.length) + ' connections loaded'; act = 'Update from LinkedIn'; text = (RD.done ? fmt(RD.added) + ' new in the last read. ' : '') + 'Updating reads your newest connections and stops when it reaches people you already have.'; }
  const back = (RD.seen || 0) < (RD.reached || 0); // the window was closed, so the page has to be scrolled down again first
  if (on) {
    set(n ? ['done', 'now'] : ['now']); pct = RD.total ? Math.max(5, Math.min(95, n / RD.total * 100)) : 8; icon = RD.needs ? 'warn' : 'wait'; act = RD.needs ? 'Show the LinkedIn window' : 'Stop';
    const mins = RD.pace && RD.total > n && !hasOlder() ? Math.ceil((RD.total - n) * RD.pace / 60000) : 0;
    const left = mins ? ' About ' + (mins < 90 ? mins + ' min' : (mins / 60).toFixed(1) + ' hours') + ' left.' : '';
    if (RD.needs === 'login') { title = 'LinkedIn needs you to sign in'; text = 'Sign in on the LinkedIn window and this carries on by itself.'; }
    else if (RD.needs === 'view') { title = 'Paused: LinkedIn stopped loading'; text = 'Read ' + count + ' so far, all saved. Show the LinkedIn window for a moment and this carries on from the same place. You can minimize it again afterwards.'; }
    else if (!n) { title = 'Opening your Connections page'; text = 'It opens in a window that minimizes itself. There is nothing to do over there.'; }
    else if (back) { title = 'Picking up where you left off'; text = 'Your ' + fmt(RD.reached) + ' people are already saved. LinkedIn opens at the top of the list, so this is scrolling back down to your place: ' + fmt(RD.seen || 0) + ' of ' + fmt(RD.reached) + '.'; }
    else { title = 'Reading your connections'; text = 'Read ' + count + ', ' + fmt(RD.added) + ' new.' + left + ' You can go anywhere and use other tabs; just do not close the minimized LinkedIn window.'; }
  } else if (lost || RD.error || unfinished()) {
    const got = Math.max(n, RD.reached || 0);
    set(got ? ['done', 'bad'] : ['bad']); icon = 'warn'; pct = RD.total ? Math.min(95, got / RD.total * 100) : 10; act = got ? 'Continue' : 'Try again';
    title = RD.error ? 'Reading did not finish' : lost ? 'The LinkedIn window stopped answering' : 'Reading stopped';
    text = (RD.error ? RD.error + ' ' : '') + (got ? 'Read ' + fmt(got) + (RD.total ? ' of ' + fmt(RD.total) : '') + ', all saved. If the LinkedIn window is still open, Continue carries on from the same place. If it was closed, it first scrolls back down to your place.' : '');
  }
  if (!on && lastSync && real) foot = 'Last saved ' + hm(lastSync);
  $('svTitle').textContent = title; $('svText').textContent = text; $('svIcon').innerHTML = IC2[icon]; $('svIcon').className = 'svi' + (icon === 'wait' ? '' : ' ' + icon);
  $('svBar').style.width = pct + '%'; $('svFoot').textContent = foot; $('svAct').textContent = act;
  $('svOpen').style.display = hasData ? '' : 'none'; $('svSample').style.display = real || on ? 'none' : ''; $('svAct').className = 'btn'; $('svFile').className = hasData || on ? 'btn' : 'btn pri';
  $('svStop').style.display = on && RD.needs ? '' : 'none';
  if (on) setSync(RD.needs ? 'LinkedIn needs you' : 'Reading · ' + count, 'wait');
  else if (hasData) setSync(syncedLabel(), isSample ? '' : 'ok');
  else setSync('No connections yet', '');
}
$('svAct').onclick = () => !reading() ? startReading() : RD.needs ? tell('ca-read-show') : stopReading();
$('svStop').onclick = stopReading;
$('sync').onclick = () => mode('sync');
$('tabSync').onclick = () => mode('sync');
$('tabSet').onclick = () => mode('set');
// real connections always win over the sample, also while they are still being read
async function openDash() {
  if (isSample || !hasData) { await loadStored().catch(() => false); renderSync(); }
  if (all.length) mode('dash'); else toast('No connections yet. Read them from LinkedIn, open a file, or preview with sample data.'); };
$('svOpen').onclick = $('tabDash').onclick = openDash;
$('svSample').onclick = () => { showSample(); mode('dash'); };
setInterval(() => { if (document.body.classList.contains('mode-sync')) renderSync(); }, 30000);
const showSample = () => { isSample = true; hasData = true; BASE = null; setSync(syncedLabel(), ''); load(sample(), '<b>Sample data</b> (fictional people). Your own data replaces it as soon as it is loaded.'); };
$('forget').onclick = async () => {
  if (!confirm('Forget the connections file? Templates, added companies and settings stay.')) return;
  await new Promise(r => chrome.storage.local.remove(['csv', 'csvName', 'csvAt', 'caRead', 'caKnown', 'baseline'], r));
  hasData = false; RD = {}; RAW = []; all = []; isSample = false; build(); mode('sync');
};

/* ================= storage events ================= */
let rebuildT;
const rebuildSoon = () => { clearTimeout(rebuildT); rebuildT = setTimeout(build, 1500); };
async function loadStored(note) {
  const s = await getS(['csv', 'csvName', 'csvAt', 'baseline']);
  if (!s.csv) return false;
  const list = fromCSV(s.csv);
  BASE = Array.isArray(s.baseline) ? new Set(s.baseline) : null;
  hasData = true; isSample = false; lastSync = s.csvAt || Date.now(); lastSrc = /LinkedIn export|read from LinkedIn/.test(s.csvName || '') ? 'linkedin' : 'file';
  setSync(syncedLabel(), 'ok');
  load(list, 'Loaded <b>' + esc(s.csvName || 'Connections.csv') + '</b> on ' + new Date(lastSync).toLocaleDateString('en-GB') + ': ' + fmt(list.length) + ' connections.' + (note ? ' ' + note : ''));
  return true;
}
chrome.storage.onChanged.addListener((ch, area) => {
  if (area !== 'local') return;
  if (ch.headlines) { HEAD = ch.headlines.newValue || {}; rebuildSoon(); }
  if (ch.csv && ch.csv.newValue && RD.at) { // saved by connections.js while reading: keep the current filters and page
    getS(['baseline']).then(s => {
      const list = fromCSV(ch.csv.newValue); if (!list.length) return;
      BASE = Array.isArray(s.baseline) ? new Set(s.baseline) : null;
      RAW = list; hasData = true; isSample = false; lastSync = Date.now(); lastSrc = 'linkedin';
      $('src').innerHTML = '<b>Read from your LinkedIn Connections page</b>: ' + fmt(list.length) + ' connections. Kept only on this computer.';
      build(); renderSync();
    });
  }
  if (ch.caRead) {
    const was = RD; RD = ch.caRead.newValue || {}; renderSync();
    if (was.active && !RD.active && RD.done) { mode('dash'); toast('Up to date: ' + fmt(RD.added) + ' new connections.'); }
  }
});

/* ================= start ================= */
(async () => {
  try { $('ver').textContent = 'Connection Analyzer ' + chrome.runtime.getManifest().version + ' · data stays on this computer'; } catch (e) { }
  const s = await getS(['tpls', 'tplSel', 'roleTpl', 'msgLimit', 'catRoles', 'catSen', 'mergeRules', 'enr', 'headlines', 'perPage', 'mailApp', 'caRead', 'day', 'n']);
  if (Array.isArray(s.tpls) && s.tpls.length) { TPLS = s.tpls; tplSel = Math.min(s.tplSel || 0, TPLS.length - 1); }
  ROLE_TPL = s.roleTpl || {};
  for (const [was, now] of Object.entries({ 'Student / intern': 'Intern', 'Investor / VC': 'Investor', 'Founder / executive': 'Founder', 'HR / recruiting': 'HR', 'Data / AI': 'Data & AI', 'Product / design': 'Product', 'Sales / marketing': 'Sales', 'Consulting / finance': 'Consulting', 'Research / academia': 'Education' })) // group names before 3.11
    if (was in ROLE_TPL && !ROLES.some(r => r[0] === was)) { if (!(now in ROLE_TPL)) ROLE_TPL[now] = ROLE_TPL[was]; delete ROLE_TPL[was]; }
 MAIL_APP = s.mailApp || 'gmail'; $('mailApp').value = MAIL_APP; 
  if (s.catRoles) { catRolesText = s.catRoles; ROLES = parseCats(s.catRoles); } if (s.catSen) { catSenText = s.catSen; SEN = parseCats(s.catSen); }
  $('catRoles').value = catRolesText; $('catSen').value = catSenText;
  mergeText = s.mergeRules || ''; MERGE_USER = parseMerge(mergeText); $('mergeRules').value = mergeText;
  ENR = s.enr || {}; HEAD = s.headlines || {}; PER = s.perPage || 100; $('per').value = String(PER);
  RD = s.caRead || {}; DAY = { day: s.day || '', n: s.n || 0 };
  drawTplEditor(); drawRoleTpl();
  if (await loadStored().catch(() => false)) { mode(reading() ? 'sync' : 'dash'); return; }
  // no data yet: explain; reading starts only when the button is pressed
  mode('sync');
})();
}
