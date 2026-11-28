/* Nova Care — interface (FR / EN). Tout passe par window.nova (preload). */
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enc = v => esc(JSON.stringify(v ?? null));
const GB = 1024 ** 3;

const S = {
  lang: localStorage.getItem('lang') || null,
  page: 'dashboard', meta: null, data: {}, loading: {}, claude: {}, claudeLoading: {}, settings: null,
  apps: { tab: 'avant', cat: 'all', q: '', sort: 'cpu', problems: false, open: null },
  hw: { problems: false },
  upd: { oldOnly: true, wuLoading: false },
  crash: { step: 1, days: 30, q: '', targets: null, report: null, loadingTargets: false },
  scan: { running: false, lines: [], result: null, type: null },
};

// ---------------- Langue ----------------
const L = (fr, en) => (S.lang === 'en' ? en : fr);
const loc = () => (S.lang === 'en' ? 'en-GB' : 'fr-FR');
const unitGB = () => L('Go', 'GB');
const fmtGB = b => (b == null ? '—' : b >= GB ? (b / GB).toFixed(1) + ' ' + unitGB() : (b / 1024 ** 2).toFixed(0) + ' ' + L('Mo', 'MB'));
const fmtDate = d => (d ? new Date(d).toLocaleDateString(loc()) : '—');
const fmtDT = d => (d ? new Date(d).toLocaleString(loc(), { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const ageDays = d => (d ? Math.floor((Date.now() - new Date(d)) / 86400000) : null);
const SEV_ORDER = { critical: 0, warning: 1, info: 2, ok: 3 };
const sevLabel = s => ({ critical: L('Critique', 'Critical'), warning: L('Attention', 'Warning'), info: L('Conseil', 'Tip'), ok: 'OK' }[s] || s);
const SEV = new Proxy({}, { get: (_, k) => sevLabel(k) });
const ic = n => ICONS[n] || '';
// Les cibles génériques renvoyées par l'analyse sont des clés stables : on les traduit à l'affichage
const TARGETS_EN = { 'Températures': 'Temperatures', 'Stockage': 'Storage', 'Carte mère': 'Motherboard', 'Batterie': 'Battery', 'Démarrage': 'Startup', 'Sécurité': 'Security', 'Pare-feu': 'Firewall', 'Alimentation': 'Power', 'Fichiers temporaires': 'Temp files', 'Mode Jeu': 'Game Mode' };
const tgt = t => (S.lang === 'en' && TARGETS_EN[t]) || t;

const FLAG_UK = `<svg viewBox="0 0 60 30" width="22" height="14"><clipPath id="fuk"><path d="M0 0v30h60V0z"/></clipPath><g clip-path="url(#fuk)"><path d="M0 0v30h60V0z" fill="#012169"/><path d="M0 0l60 30m0-30L0 30" stroke="#fff" stroke-width="6"/><path d="M0 0l60 30m0-30L0 30" stroke="#C8102E" stroke-width="3"/><path d="M30 0v30M0 15h60" stroke="#fff" stroke-width="10"/><path d="M30 0v30M0 15h60" stroke="#C8102E" stroke-width="6"/></g></svg>`;
const FLAG_FR = `<svg viewBox="0 0 3 2" width="22" height="14"><path fill="#002395" d="M0 0h1v2H0z"/><path fill="#fff" d="M1 0h1v2H1z"/><path fill="#ED2939" d="M2 0h1v2H2z"/></svg>`;

async function toggleLang() {
  const next = S.lang === 'fr' ? 'en' : 'fr';
  S.lang = next; localStorage.setItem('lang', next);
  try {
    const r = await nova.setLang(next);
    S.meta.categories = r.categories;
    for (const [k, fs] of Object.entries(r.findings || {})) { const key = k === 'boost' ? 'profile' : k; if (S.data[key] && !S.data[key].error) S.data[key].findings = fs; }
    if (r.apps && S.data.apps?.data) S.data.apps.data = r.apps;
    if (r.win11 && S.data.profile?.data) S.data.profile.win11 = r.win11;
    if (r.ctx) { if (S.data.hardware?.ctx) S.data.hardware.ctx = r.ctx; if (S.data.profile?.ctx) S.data.profile.ctx = r.ctx; }
  } catch (e) { toast(e.message, 'err'); }
  S.claude = {};
  if (S.insp) { S.insp.results = {}; S.insp.claude = {}; S.insp.soft = null; if (S.insp.ov) inspLoadOverview(); }
  if (S.crash.report && S.crash.target) crashDiagnose(S.crash.target);
  if (S.crash.targets) loadCrashTargets();
  render();
}

// ---------------- Navigation ----------------
const PAGES = () => [
  { id: 'dashboard', section: L('Vue d’ensemble', 'Overview'), label: L('Tableau de bord', 'Dashboard'), sub: L('Santé globale du PC', 'Overall PC health'), icon: 'dashboard' },
  { id: 'archive', section: L('Vue d’ensemble', 'Overview'), label: L('Archives', 'Archive'), sub: L('Analyses enregistrées', 'Saved analyses'), icon: 'folder' },
  { id: 'hardware', section: 'Diagnostic', label: L('Composants', 'Components'), sub: L('Processeur, carte graphique, RAM, disques', 'CPU, graphics, RAM, drives'), icon: 'chip' },
  { id: 'apps', section: 'Diagnostic', label: L('Applications actives', 'Running apps'), sub: L('Premier plan & arrière-plan', 'Foreground & background'), icon: 'apps' },
  { id: 'updates', section: 'Diagnostic', label: L('Mises à jour', 'Updates'), sub: L('Windows, pilotes, logiciels', 'Windows, drivers, software'), icon: 'update' },
  { id: 'security', section: 'Protection', label: L('Bouclier antivirus', 'Antivirus shield'), sub: L('Analyse virus & menaces', 'Virus scan & threats'), icon: 'shield' },
  { id: 'crash', section: 'Protection', label: L('Diagnostic des crashs', 'Crash diagnosis'), sub: L('Trouver pourquoi ça plante', 'Find out why it crashes'), icon: 'crash' },
  { id: 'profile', section: L('Améliorer', 'Improve'), label: L('Profil & évolutions', 'Profile & upgrades'), sub: L('Identité du PC, pièces compatibles', 'PC identity, compatible parts'), icon: 'profile' },
  { id: 'boost', section: L('Améliorer', 'Improve'), label: L('Boost & optimisation', 'Boost & tuning'), sub: L('Gagner en performances', 'Gain performance'), icon: 'boost' },
  { id: 'settings', section: L('Réglages', 'Settings'), label: L('Paramètres', 'Settings'), sub: L('Claude, langue, droits', 'Claude, language, rights'), icon: 'settings' },
];

function findingsOf(page) {
  if (page === 'boost') return [...(S.data.profile?.findings || []), ...((S.data.apps?.findings || []).filter(f => f.target === 'Démarrage'))];
  if (page === 'profile') return [];
  return S.data[page]?.findings || [];
}

function renderNav() {
  let html = `<div class="brand"><div class="brand-logo"><img src="logo.png" alt="Nova Care"></div><div style="flex:1"><div class="brand-name">NOVA CARE</div><div class="brand-sub">${L('Soin & diagnostic PC', 'PC care & diagnostics')}</div></div>
    <button class="lang-btn" data-act="toggleLang" title="${L('Switch to English', 'Passer en français')}">${S.lang === 'fr' ? FLAG_UK : FLAG_FR}<span>${S.lang === 'fr' ? 'EN' : 'FR'}</span></button></div>`;
  let section = '';
  for (const p of PAGES()) {
    if (p.section !== section) { section = p.section; html += `<div class="nav-section">${esc(section)}</div>`; }
    const fs = findingsOf(p.id);
    const crit = fs.filter(f => f.severity === 'critical').length;
    const warn = fs.filter(f => f.severity === 'warning').length;
    const scanned = !!S.data[p.id] || (p.id === 'boost' && !!S.data.profile);
    const busy = S.loading[p.id] || (p.id === 'boost' && S.loading.profile);
    const nArch = p.id === 'archive' ? (S.arch?.list?.length || 0) : 0;
    const badge = nArch ? `<span class="nav-badge">${nArch}</span>` : busy ? '<span class="spin"></span>'
      : crit ? `<span class="nav-badge crit">${crit}</span>` : warn ? `<span class="nav-badge warn">${warn}</span>`
      : scanned && !['dashboard', 'settings', 'profile', 'crash'].includes(p.id) ? '<span class="nav-badge ok">✓</span>' : '';
    html += `<button class="nav-item ${S.page === p.id ? 'active' : ''}" data-act="goto" data-arg='${enc(p.id)}'>${ic(p.icon)}<span class="nav-text">${esc(p.label)}<small>${esc(p.sub)}</small></span>${badge}</button>`;
  }
  const admin = S.data.profile?.data?.isAdmin;
  html += `<div class="sidebar-foot"><div class="admin-chip"><span>${admin ? L('🛡️ Mode administrateur', '🛡️ Admin mode') : admin === false ? L('Mode standard', 'Standard mode') : L('Droits : non vérifiés', 'Rights: not checked')}</span>${admin === false ? `<button data-act="relaunchAdmin">${L('Passer admin', 'Run as admin')}</button>` : ''}</div></div>`;
  $('#sidebar').innerHTML = html;
}

function go(page) {
  if (page !== 'profile' && S.insp) S.insp.open = false;
  S.page = page;
  render();
  $('#main').scrollTop = 0;
  // Premier passage sur une page : analyse locale automatique (gratuite)
  const auto = { hardware: loadHardware, apps: loadApps, updates: loadUpdates, security: loadSecurity, profile: loadProfile, boost: loadProfile };
  const key = page === 'boost' ? 'profile' : page;
  if (auto[page] && !S.data[key] && !S.loading[key]) auto[page]();
  if (page === 'settings' && !S.settings) loadSettings();
  if (page === 'archive') loadArchives();
  if (page === 'crash' && !S.crash.targets && !S.crash.loadingTargets) loadCrashTargets();
}

function render() {
  document.documentElement.lang = S.lang;
  $('#crumb').textContent = PAGES().find(p => p.id === S.page)?.label || '';
  renderNav();
  const fn = { dashboard: pDashboard, hardware: pHardware, apps: pApps, updates: pUpdates, security: pSecurity, crash: pCrash, profile: pProfile, boost: pBoost, settings: pSettings, archive: pArchive }[S.page];
  const keep = $('#main').scrollTop;
  $('#main').innerHTML = `<div class="page">${fn()}</div>`;
  $('#main').scrollTop = keep;
}

// ---------------- Composants d'interface communs ----------------
function head(page, title, desc, { analyze, claude = true, extra = '' } = {}) {
  const p = PAGES().find(x => x.id === page);
  const busy = S.loading[page === 'boost' ? 'profile' : page];
  return `<div class="page-head"><div class="page-icon">${ic(p.icon)}</div>
    <div class="page-title"><h1>${esc(title)}</h1><p>${desc}</p>${restoredTag(page === 'boost' ? 'profile' : page)}</div>
    <div class="page-actions">${extra}
      ${analyze ? `<button class="btn primary" data-act="${analyze}" ${busy ? 'disabled' : ''}>${busy ? `<span class="spin"></span> ${L('Analyse…', 'Analysing…')}` : ic('scan') + ' ' + L('Analyser', 'Analyse')}</button>` : ''}
      ${claude ? `<button class="btn claude" data-act="claude" data-arg='${enc(page)}' ${S.claudeLoading[page] ? 'disabled' : ''} title="${L('Analyse approfondie par Claude (abonnement Claude Code ou clé API, résultat en cache 24 h)', 'Deep analysis by Claude (Claude Code subscription or API key, result cached 24 h)')}">${S.claudeLoading[page] ? `<span class="spin"></span> ${L('Claude réfléchit…', 'Claude is thinking…')}` : ic('sparkle') + ' ' + L('Vérifier avec Claude', 'Check with Claude')}</button>` : ''}
    </div></div>`;
}

function guide(id, steps) {
  if (localStorage.getItem('guide-' + id)) return '';
  return `<div class="guide"><span>💡</span><div class="steps">${steps.map((s, i) => `<span class="step"><i>${i + 1}</i>${s}</span>${i < steps.length - 1 ? '<span class="arrow">→</span>' : ''}`).join('')}</div>
    <button class="close" data-act="hideGuide" data-arg='${enc(id)}' title="${L('Masquer', 'Hide')}">×</button></div>`;
}

function loadingBlock(text) {
  return `<div class="panel loading"><div class="scanner"></div><div>${esc(text)}</div><small class="dim">${L('Lecture directe de Windows (WMI, journaux d’événements) — rien n’est envoyé sur Internet.', 'Read directly from Windows (WMI, event logs) — nothing is sent to the Internet.')}</small></div>`;
}

function errorBlock(err, retry) {
  return `<div class="panel"><div class="empty"><div style="font-size:30px">⚠️</div><p>${esc(err)}</p>${retry ? `<button class="btn" data-act="${retry}">${L('Réessayer', 'Retry')}</button>` : ''}</div></div>`;
}

function findingRow(f) {
  const actions = (f.actions || []).map(a => actionBtn(a)).join('');
  return `<div class="finding ${f.severity}"><div class="bar"></div>
    <div><div class="ft"><span class="sev ${f.severity}">${sevLabel(f.severity)}</span>${esc(f.title)}${f.target ? `<span class="tag">${esc(tgt(f.target))}</span>` : ''}</div><div class="fd">${esc(f.detail)}</div></div>
    <div class="fa">${f.tutorial ? `<button class="btn small" data-act="tuto" data-arg='${enc({ id: f.tutorial, extra: { software: f.target } })}'>${ic('book')} Tuto</button>` : ''}${actions}</div></div>`;
}

function actionBtn(a, cls = 'small') {
  if (a.action === 'goto') return `<button class="btn ${cls}" data-act="goto" data-arg='${enc(a.args)}'>${esc(a.label)}</button>`;
  if (a.action === 'scan') return `<button class="btn ${cls}" data-act="scanStart" data-arg='${enc({ type: a.args, path: a.path })}'>${esc(a.label)}</button>`;
  return `<button class="btn ${cls} ${a.action === 'kill' ? 'danger' : ''}" data-act="run" data-arg='${enc(a)}'>${esc(a.label)}</button>`;
}

function findingsPanel(fs, title = L('Constats de l’analyse', 'Analysis findings'), emptyText = L('Aucun problème détecté ici. 👌', 'No problem found here. 👌')) {
  const sorted = [...fs].sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]);
  const c = sev => fs.filter(f => f.severity === sev).length;
  return `<div class="panel"><h2>${esc(title)} <span class="count">${fs.length}</span><span class="right">
    ${c('critical') ? `<span class="sev critical">${c('critical')} ${L('critique(s)', 'critical')}</span>` : ''}${c('warning') ? `<span class="sev warning">${c('warning')} ${L('attention', 'warning(s)')}</span>` : ''}${c('info') ? `<span class="sev info">${c('info')} ${L('conseil(s)', 'tip(s)')}</span>` : ''}</span></h2>
    ${sorted.length ? sorted.map(findingRow).join('') : `<div class="empty">${ic('check')}<div>${esc(emptyText)}</div></div>`}</div>`;
}

function meter(pct, label, right) {
  const cls = pct >= 90 ? 'crit' : pct >= 75 ? 'warn' : '';
  return `<div><div class="meter-label"><span>${esc(label)}</span><span>${esc(right ?? Math.round(pct) + ' %')}</span></div><div class="meter ${cls}"><i style="width:${Math.max(2, Math.min(100, pct))}%"></i></div></div>`;
}

function flow(steps) {
  if (!steps?.length) return '';
  return `<div class="flow">${steps.map((s, i) => `<div class="node ${i === steps.length - 1 ? 'last' : ''}"><i>${i + 1}</i>${esc(s)}</div>${i < steps.length - 1 ? '<div class="link"></div>' : ''}`).join('')}</div>`;
}

function claudePanel(page) {
  const r = S.claude[page];
  if (!r) return '';
  if (r.error) return `<div class="panel claude-box"><h2>${ic('sparkle')} ${L('Vérification Claude', 'Claude check')}</h2><p class="muted">${esc(r.error)}</p>
    <button class="btn small" data-act="goto" data-arg='"settings"'>${ic('key')} ${L('Configurer Claude', 'Set up Claude')}</button></div>`;
  const etat = { bon: 'ok', moyen: 'warning', critique: 'critical' }[r.etat] || 'info';
  const etatTxt = { bon: L('bon', 'good'), moyen: L('moyen', 'fair'), critique: L('critique', 'critical') }[r.etat] || r.etat;
  const grav = { critique: 'critical', attention: 'warning', info: 'info' };
  const prov = r.provider === 'claude-code' ? L('via Claude Code (abonnement)', 'via Claude Code (subscription)') : L('via clé API', 'via API key');
  return `<div class="panel claude-box"><h2>${ic('sparkle')} ${L('Vérification Claude', 'Claude check')} <span class="sev ${etat}">${L('État', 'Status')} : ${esc(etatTxt)}</span>
    <span class="right"><span class="usage">${r.cached ? L('♻️ résultat en cache (0 token)', '♻️ cached result (0 tokens)') : `${r.usage?.input || 0} + ${r.usage?.output || 0} tokens · ${prov}`}</span>
    <button class="btn small" data-act="claudeForce" data-arg='${enc(page)}'>${L('Relancer', 'Run again')}</button>
    ${r.archivedAt ? `<button class="btn small" data-act="archOpen" data-arg='${enc(r.archivedId)}' title="${L('Voir dans la page Archives', 'See it in the Archive page')}">✔ ${L('Archivée', 'Archived')}</button>` : ''}
    <button class="btn small claude" data-act="exportClaude" data-arg='${enc(page)}'>${ic('download')} ${L('Exporter', 'Export')}</button></span></h2>
    <p style="line-height:1.6">${esc(r.resume)}</p>
    ${(r.points || []).map(p => `<div class="claude-point"><div class="ft row"><span class="sev ${grav[p.gravite] || 'info'}">${sevLabel(grav[p.gravite] || 'info')}</span><b>${esc(p.titre)}</b>${p.cible ? `<span class="tag">${esc(p.cible)}</span>` : ''}</div>
      <p class="muted" style="margin:8px 0 12px;line-height:1.55">${esc(p.explication)}</p>${flow(p.schema)}
      ${p.etapes?.length ? `<ol>${p.etapes.map(e => `<li>${esc(e)}</li>`).join('')}</ol>` : ''}</div>`).join('')}
    ${r.conseil_final ? `<p class="mt" style="line-height:1.6">💬 <b>${L('Conseil', 'Advice')} :</b> ${esc(r.conseil_final)}</p>` : ''}</div>`;
}

// ---------------- Chargements (algorithme local) ----------------
async function load(key, fn, after) {
  S.loading[key] = true; render();
  try { S.data[key] = await fn(); after?.(); dataChanged(key); }
  catch (e) { S.data[key] = { error: e.message }; }
  finally { S.loading[key] = false; render(); }
}
const loadHardware = () => load('hardware', () => nova.hardware());
const loadApps = () => load('apps', () => nova.apps());
const loadUpdates = () => load('updates', () => nova.updates({ withWinget: true }));
const loadSecurity = () => load('security', () => nova.security());
const loadProfile = () => load('profile', () => nova.profile());

async function fullScan() {
  S.fullScan = true; render();
  await loadHardware();
  await Promise.allSettled([loadApps(), loadSecurity(), loadProfile(), loadUpdates()]);
  S.fullScan = false;
  render();
  toast(L('Analyse complète terminée', 'Full scan complete'), 'ok');
}

// ---------------- Page : Tableau de bord ----------------
function pDashboard() {
  const keys = ['hardware', 'apps', 'updates', 'security', 'profile'];
  const seen = new Set();
  const all = keys.flatMap(k => S.data[k]?.findings || []).filter(f => { const id = `${f.title}|${f.target || ''}`; if (seen.has(id)) return false; seen.add(id); return true; });
  const any = keys.some(k => S.data[k] && !S.data[k].error);
  let score = null;
  if (any) { const n = s => all.filter(f => f.severity === s).length; score = Math.max(0, Math.round(100 - Math.min(60, n('critical') * 10) - Math.min(30, n('warning') * 3) - Math.min(10, n('info') * 0.5))); }
  const col = score == null ? '#5d6c88' : score >= 80 ? '#2ee6a6' : score >= 55 ? '#ffb547' : '#ff4d6d';
  const R = 84, C = 2 * Math.PI * R;
  const verdict = score == null ? L('Pas encore analysé', 'Not analysed yet') : score >= 80 ? L('Ton PC est en bonne santé', 'Your PC is healthy') : score >= 55 ? L('Quelques points à corriger', 'A few things to fix') : L('Ton PC a besoin de soins', 'Your PC needs care');
  const domains = [
    { id: 'hardware', label: L('Composants', 'Components'), icon: 'chip' }, { id: 'apps', label: L('Applications', 'Apps'), icon: 'apps' },
    { id: 'updates', label: L('Mises à jour', 'Updates'), icon: 'update' }, { id: 'security', label: L('Sécurité', 'Security'), icon: 'shield' }, { id: 'boost', label: L('Optimisation', 'Tuning'), icon: 'boost' },
  ];
  const prio = [...all].filter(f => f.severity !== 'info').sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]).slice(0, 8);
  const p = S.data.profile?.data, c = S.data.profile?.ctx || S.data.hardware?.ctx;

  return `${head('dashboard', L('Tableau de bord', 'Dashboard'), L('Une vue simple de la santé de ton PC. Lance l’analyse complète : l’algorithme local vérifie tout gratuitement, puis tu peux demander à Claude de creuser une page précise.', 'A simple view of your PC’s health. Run the full scan: the local algorithm checks everything for free, then you can ask Claude to dig into a specific page.'), { claude: false,
    extra: `${any && !S.fullScan ? `<button class="btn big" data-act="exportBilan" title="${L('Enregistrer ce bilan dans les Archives ou dans un dossier', 'Save this report to the Archive or a folder')}">${ic('download')} ${L('Exporter le bilan', 'Export report')}</button>` : ''}<button class="btn primary big" data-act="fullScan" ${S.fullScan ? 'disabled' : ''}>${S.fullScan ? `<span class="spin"></span> ${L('Analyse en cours…', 'Scanning…')}` : ic('scan') + ' ' + L('Analyse complète', 'Full scan')}</button>` })}
  ${restoredBanner()}${guide('dash', [L('Lance l’<b>analyse complète</b>', 'Run the <b>full scan</b>'), L('Regarde les <b>priorités</b>', 'Look at the <b>priorities</b>'), L('Ouvre le <b>tuto</b> de chaque problème', 'Open each problem’s <b>tutorial</b>'), L('Besoin d’un avis expert ? <b>Vérifier avec Claude</b>', 'Need an expert opinion? <b>Check with Claude</b>')])}
  <div class="hero">
    <div class="panel score-wrap">
      <div class="score-ring"><svg width="200" height="200"><circle cx="100" cy="100" r="${R}" stroke="rgba(255,255,255,.06)" stroke-width="14" fill="none"/>
        <circle cx="100" cy="100" r="${R}" stroke="${col}" stroke-width="14" fill="none" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${score == null ? C : C * (1 - score / 100)}" style="transition:stroke-dashoffset 1s ease;filter:drop-shadow(0 0 10px ${col})"/></svg>
        <div class="val"><div><b style="color:${col}">${score ?? '—'}</b><span>${L('Score santé', 'Health score')}</span></div></div></div>
      <h3 style="margin:14px 0 4px">${verdict}</h3>
      <div class="muted" style="font-size:13px">${all.filter(f => f.severity === 'critical').length} ${L('critique(s)', 'critical')} · ${all.filter(f => f.severity === 'warning').length} ${L('à surveiller', 'to watch')}</div>
    </div>
    <div class="grid g3">${domains.map(d => {
      const fs = findingsOf(d.id); const key = d.id === 'boost' ? 'profile' : d.id;
      const cr = fs.filter(f => f.severity === 'critical').length, wa = fs.filter(f => f.severity === 'warning').length, inf = fs.filter(f => f.severity === 'info').length;
      return `<div class="panel domain-card" data-act="goto" data-arg='${enc(d.id)}'><div class="dc-head">${ic(d.icon)}${d.label}<span class="spacer"></span>${S.loading[key] ? '<span class="spin"></span>' : ''}</div>
        <div class="dc-nums">${!S.data[key] ? `<span class="muted" style="font-size:13px">${L('Non analysé', 'Not analysed')}</span>` : S.data[key].error ? `<span class="sev critical">${L('Erreur', 'Error')}</span>` : (cr || wa || inf) ? `${cr ? `<span class="sev critical">${cr}</span>` : ''}${wa ? `<span class="sev warning">${wa}</span>` : ''}${inf ? `<span class="sev info">${inf}</span>` : ''}` : `<span class="sev ok">${L('Tout va bien', 'All good')}</span>`}</div>
        <span class="muted" style="font-size:12.5px">${L('Ouvrir', 'Open')} →</span></div>`;
    }).join('')}
      <div class="panel domain-card" data-act="goto" data-arg='"crash"'><div class="dc-head">${ic('crash')}${L('Crashs', 'Crashes')}<span class="spacer"></span></div><div class="muted" style="font-size:13px">${L('Un logiciel plante ? Trouve la cause et répare.', 'An app crashes? Find the cause and fix it.')}</div><span class="muted" style="font-size:12.5px">${L('Diagnostiquer', 'Diagnose')} →</span></div>
    </div>
  </div>
  ${p || c ? `<div class="panel mt"><div class="identity">
    <div><small>Windows</small>${esc(p?.os?.caption?.replace('Microsoft ', '') || '—')} ${esc(p?.os?.displayVersion || '')}</div>
    <div><small>${L('Machine', 'Machine')}</small>${esc(p?.machine?.manufacturer || '')} ${esc(p?.machine?.model || '')}</div>
    <div><small>${L('Processeur', 'Processor')}</small>${esc(c?.cpuName || '—')}</div>
    <div><small>${L('Carte graphique', 'Graphics')}</small>${esc(c?.gpuName || '—')}</div>
    <div><small>${L('Mémoire', 'Memory')}</small>${c?.ramTotalGB ?? '—'} ${unitGB()} ${esc(c?.ramType || '')}</div></div></div>` : ''}
  <div class="mt">${any ? findingsPanel(prio, L('Priorités à traiter', 'Priorities'), L('Rien d’urgent. Ton PC est en forme !', 'Nothing urgent. Your PC is in good shape!')) : `<div class="panel"><div class="empty"><div style="font-size:40px">🛰️</div><h3>${L('Prêt à scanner', 'Ready to scan')}</h3><p class="muted">${L('L’analyse lit l’état du matériel, des logiciels, des mises à jour et de la sécurité (30 s à 2 min).', 'The scan reads hardware, software, updates and security status (30 s to 2 min).')}</p><div class="row" style="justify-content:center;flex-wrap:wrap"><button class="btn primary big" data-act="fullScan">${ic('scan')} ${L('Lancer l’analyse complète', 'Run the full scan')}</button>${resumeButton('big')}</div></div></div>`}</div>`;
}

// ---------------- Page : Composants ----------------
function pHardware() {
  const d = S.data.hardware;
  const h = head('hardware', L('Composants du PC', 'PC components'), L('État de chaque pièce : processeur, carte graphique, mémoire, disques, températures. Chaque problème a son tuto.', 'Status of every part: CPU, graphics, memory, drives, temperatures. Every problem has its tutorial.'), { analyze: 'loadHardware' });
  if (!d || S.loading.hardware && !d.data) return h + loadingBlock(L('Lecture des composants…', 'Reading components…'));
  if (d.error) return h + errorBlock(d.error, 'loadHardware');
  const hw = d.data, fs = d.findings;
  const forT = re => fs.filter(f => re.test(f.target || ''));
  const worst = list => list.reduce((w, f) => (SEV_ORDER[f.severity] < SEV_ORDER[w] ? f.severity : w), 'ok');
  const card = (icon, name, sub, body, related) => {
    const sev = worst(related);
    if (S.hw.problems && sev === 'ok') return '';
    return `<div class="panel comp"><div class="comp-head"><div class="comp-ico">${ic(icon)}</div><div style="flex:1;min-width:0"><div class="comp-name">${esc(name)}</div><div class="comp-sub">${esc(sub)}</div></div><span class="sev ${sev}">${sevLabel(sev)}</span></div>
      ${body}${related.length ? `<div class="stack" style="gap:6px">${related.map(f => `<div class="row" style="font-size:12.5px"><span class="dot" style="background:var(--${f.severity === 'critical' ? 'crit' : f.severity === 'warning' ? 'warn' : 'info'})"></span><span style="flex:1">${esc(f.title)}</span>${f.tutorial ? `<button class="btn small" data-act="tuto" data-arg='${enc({ id: f.tutorial })}'>${ic('book')} Tuto</button>` : ''}</div>`).join('')}</div>` : ''}</div>`;
  };
  const ram = hw.ram, usedPct = ram.totalKB ? (1 - ram.freeKB / ram.totalKB) * 100 : 0;
  const cpu = hw.cpu || {};
  const gpus = hw.gpus.filter(g => !/virtual|remote|parsec|dummy|idd/i.test(g.Name));
  const cards = [
    card('cpu', cpu.Name?.trim() || L('Processeur', 'Processor'), L(`${cpu.NumberOfCores} cœurs / ${cpu.NumberOfLogicalProcessors} threads · ${(cpu.MaxClockSpeed / 1000).toFixed(2)} GHz`, `${cpu.NumberOfCores} cores / ${cpu.NumberOfLogicalProcessors} threads · ${(cpu.MaxClockSpeed / 1000).toFixed(2)} GHz`),
      meter(hw.cpuLoad ?? cpu.LoadPercentage ?? 0, L('Charge actuelle', 'Current load')) + `<dl class="kv"><dt>Socket</dt><dd>${esc(cpu.SocketDesignation || '—')}</dd><dt>${L('Cache L3', 'L3 cache')}</dt><dd>${cpu.L3CacheSize ? (cpu.L3CacheSize / 1024).toFixed(0) + ' ' + L('Mo', 'MB') : '—'}</dd></dl>`, forT(/^CPU$/)),
    ...gpus.map(g => card('gpu', g.Name, `${L('Pilote', 'Driver')} ${g.DriverVersion || '?'} · ${fmtDate(g.DriverDate)}`,
      `<dl class="kv"><dt>${L('Mémoire vidéo', 'Video memory')}</dt><dd>${fmtGB(g.vramBytes)}</dd><dt>${L('Âge du pilote', 'Driver age')}</dt><dd>${ageDays(g.DriverDate) != null ? Math.round(ageDays(g.DriverDate) / 30) + ' ' + L('mois', 'months') : '—'}</dd>${g.CurrentHorizontalResolution ? `<dt>${L('Affichage', 'Display')}</dt><dd>${g.CurrentHorizontalResolution}×${g.CurrentVerticalResolution} @ ${g.CurrentRefreshRate} Hz</dd>` : ''}<dt>${L('État', 'Status')}</dt><dd>${esc(g.Status)}</dd></dl>`,
      fs.filter(f => f.target === g.Name))),
    card('ram', `${L('Mémoire vive', 'RAM')} — ${d.ctx.ramTotalGB} ${unitGB()} ${d.ctx.ramType || ''}`, L(`${ram.modules.length} barrette(s) sur ${d.ctx.ramSlotsTotal ?? '?'} emplacements`, `${ram.modules.length} stick(s) in ${d.ctx.ramSlotsTotal ?? '?'} slots`),
      meter(usedPct, L('Utilisée', 'Used'), `${fmtGB((ram.totalKB - ram.freeKB) * 1024)} / ${fmtGB(ram.totalKB * 1024)}`) +
      `<dl class="kv">${ram.modules.map(m => `<dt>${esc(m.DeviceLocator || m.BankLabel)}</dt><dd>${fmtGB(m.Capacity)} · ${m.ConfiguredClockSpeed || m.Speed} MHz ${m.Manufacturer ? '· ' + esc(m.Manufacturer.trim()) : ''}</dd>`).join('')}</dl>`, forT(/^RAM$/)),
    ...hw.disks.map(k => card('disk', k.Name, `${k.MediaType === 'Unspecified' ? '' : k.MediaType} ${k.BusType} · ${fmtGB(k.Size)}${k.Name === hw.systemDisk ? ' · Windows' : ''}`,
      `<dl class="kv"><dt>${L('Santé', 'Health')}</dt><dd>${esc(k.Health)}</dd>${k.Temp ? `<dt>${L('Température', 'Temperature')}</dt><dd>${k.Temp} °C</dd>` : ''}${k.Wear != null ? `<dt>${L('Usure', 'Wear')}</dt><dd>${k.Wear} %</dd>` : ''}${k.PowerOnHours ? `<dt>${L('Heures d’utilisation', 'Power-on hours')}</dt><dd>${k.PowerOnHours} h</dd>` : ''}</dl>`, fs.filter(f => f.target === k.Name))),
    card('disk', L('Espace des lecteurs', 'Drive space'), L(`${hw.volumes.length} lecteur(s)`, `${hw.volumes.length} volume(s)`), hw.volumes.map(v => meter(v.Size ? (1 - v.SizeRemaining / v.Size) * 100 : 0, `${v.DriveLetter}: ${v.FileSystemLabel || ''}`, `${fmtGB(v.SizeRemaining)} ${L('libres', 'free')} / ${fmtGB(v.Size)}`)).join(''),
      fs.filter(f => /^[A-Z]:$/.test(f.target || ''))),
    card('temp', L('Températures', 'Temperatures'), tempsSubtitle(hw), tempsBody(hw), forT(/Températures/)),
    card('board', `${hw.board?.Manufacturer || ''} ${hw.board?.Product || L('Carte mère', 'Motherboard')}`, `${hw.system?.Manufacturer || ''} ${hw.system?.Model || ''}`,
      `<dl class="kv"><dt>BIOS</dt><dd>${esc(hw.bios?.SMBIOSBIOSVersion || '—')}</dd><dt>${L('Date BIOS', 'BIOS date')}</dt><dd>${fmtDate(hw.bios?.Date)}</dd></dl>`, forT(/Carte mère/)),
    hw.battery ? card('battery', L('Batterie', 'Battery'), L(`${hw.battery.EstimatedChargeRemaining ?? '?'} % de charge`, `${hw.battery.EstimatedChargeRemaining ?? '?'} % charged`),
      hw.battery.DesignCapacity && hw.battery.FullChargeCapacity ? meter(hw.battery.FullChargeCapacity / hw.battery.DesignCapacity * 100, L('Santé (capacité restante)', 'Health (remaining capacity)')) : `<p class="muted" style="font-size:13px;margin:0">${L('Capacité d’origine non communiquée par Windows.', 'Design capacity not reported by Windows.')}</p>`, forT(/Batterie/)) : '',
  ].join('');
  return h + guide('hw', [L('Chaque carte = une pièce', 'Each card = one part'), L('Pastille <b>rouge/orange</b> = problème', '<b>Red/orange</b> badge = problem'), L('Clique <b>Tuto</b> pour la solution', 'Click <b>Tutorial</b> for the fix')])
    + claudePanel('hardware')
    + `<div class="toolbar"><span class="chip ${!S.hw.problems ? 'on' : ''}" data-act="hwFilter" data-arg="false">${L('Toutes les pièces', 'All parts')}</span><span class="chip ${S.hw.problems ? 'on' : ''}" data-act="hwFilter" data-arg="true">${L('Problèmes uniquement', 'Problems only')}</span></div>`
    + `<div class="grid auto">${cards || `<div class="panel empty">${L('Aucune pièce en défaut 🎉', 'No faulty part 🎉')}</div>`}</div><div class="mt2">${findingsPanel(fs)}</div>`;
}

// ---------------- Page : Applications ----------------
function pApps() {
  const d = S.data.apps;
  const h = head('apps', L('Applications actives', 'Running apps'), L('Ce qui tourne sur ton PC : les logiciels <b>au premier plan</b> (fenêtres ouvertes), ceux <b>en arrière-plan</b> (invisibles), ceux qui se lancent <b>au démarrage</b> et les <b>services</b> installés par des logiciels.', 'What runs on your PC: <b>foreground</b> apps (open windows), <b>background</b> ones (invisible), those that start <b>with Windows</b> and <b>services</b> installed by software.'), { analyze: 'loadApps' });
  if (!d || S.loading.apps && !d.data) return h + loadingBlock(L('Inventaire des processus…', 'Listing processes…'));
  if (d.error) return h + errorBlock(d.error, 'loadApps');
  const A = S.apps, cats = S.meta?.categories || {};
  const data = d.data;
  const tabs = [
    { id: 'avant', label: L('Premier plan', 'Foreground'), list: data.apps.filter(a => a.plan === 'avant') },
    { id: 'arriere', label: L('Arrière-plan', 'Background'), list: data.apps.filter(a => a.plan === 'arriere') },
    { id: 'demarrage', label: L('Démarrage', 'Startup'), list: data.startup },
    { id: 'services', label: L('Services tiers', 'Third-party services'), list: data.services },
  ];
  const tab = tabs.find(t => t.id === A.tab);
  let list = tab.list;
  const counts = {};
  for (const x of list) counts[x.category] = (counts[x.category] || 0) + 1;
  if (A.cat !== 'all') list = list.filter(x => x.category === A.cat);
  if (A.q) { const q = A.q.toLowerCase(); list = list.filter(x => JSON.stringify([x.name, x.Name, x.description, x.DisplayName, x.company, x.Command]).toLowerCase().includes(q)); }
  if (A.problems && (A.tab === 'avant' || A.tab === 'arriere')) list = list.filter(x => x.status && x.status !== 'ok');
  if (A.tab === 'avant' || A.tab === 'arriere') list = [...list].sort((a, b) => A.sort === 'mem' ? b.mem - a.mem : A.sort === 'name' ? a.name.localeCompare(b.name) : A.sort === 'status' ? SEV_ORDER[a.status] - SEV_ORDER[b.status] : b.cpu - a.cpu);

  const catChips = `<span class="chip ${A.cat === 'all' ? 'on' : ''}" data-act="appsCat" data-arg='"all"'>${L('Toutes', 'All')} <span class="n">${tab.list.length}</span></span>` +
    Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<span class="chip ${A.cat === k ? 'on' : ''}" data-act="appsCat" data-arg='${enc(k)}'><span class="dot" style="background:${cats[k]?.color}"></span>${esc(cats[k]?.label || k)} <span class="n">${n}</span></span>`).join('');
  const catBadge = k => `<span class="tag" style="border-color:${cats[k]?.color}55;color:${cats[k]?.color}">${esc(cats[k]?.label || k)}</span>`;
  const left = s => `style="text-align:left"`;

  let table = '';
  if (A.tab === 'avant' || A.tab === 'arriere') {
    const maxCpu = Math.max(10, ...list.map(a => a.cpu));
    table = `<table class="data"><thead><tr><th data-act="appsSort" data-arg='"name"'>${L('Logiciel', 'App')}</th><th>${L('Catégorie', 'Category')}</th><th data-act="appsSort" data-arg='"cpu"'>${L('Processeur', 'CPU')} ${A.sort === 'cpu' ? '▾' : ''}</th><th data-act="appsSort" data-arg='"mem"'>${L('Mémoire', 'Memory')} ${A.sort === 'mem' ? '▾' : ''}</th><th data-act="appsSort" data-arg='"status"'>${L('État', 'Status')} ${A.sort === 'status' ? '▾' : ''}</th><th></th></tr></thead><tbody>
      ${list.map(a => `<tr class="clickable" data-act="appsOpen" data-arg='${enc(a.name)}'><td><div class="app-name"><span class="dot" style="background:${cats[a.category]?.color}"></span><div><b>${esc(a.description || a.name)}${a.count > 1 ? ` <span class="dim">×${a.count}</span>` : ''}</b><small>${esc(a.titles[0] || a.company || a.name + '.exe')}</small></div></div></td>
        <td>${catBadge(a.category)}</td>
        <td class="num"><span class="mini-meter"><span class="meter ${a.cpu >= 40 ? 'crit' : a.cpu >= 15 ? 'warn' : ''}"><i style="width:${(a.cpu / maxCpu) * 100}%"></i></span></span>${a.cpu.toFixed(1)} %</td>
        <td class="num">${fmtGB(a.mem)}</td><td><span class="sev ${a.status}" title="${esc(a.issues.map(i => i.text).join(' · '))}">${sevLabel(a.status)}</span></td>
        <td><div class="row" style="justify-content:flex-end">${a.status !== 'ok' ? `<button class="btn small" data-act="tuto" data-arg='${enc({ id: 'kill-hog', extra: { software: a.description || a.name } })}'>${ic('book')}</button>` : ''}${a.category !== 'system' ? `<button class="btn small danger" data-act="run" data-arg='${enc({ action: 'kill', args: a.pids, label: L('Terminer', 'End'), confirm: L(`Fermer « ${a.description || a.name} » ? Le travail non sauvegardé sera perdu.`, `Close “${a.description || a.name}”? Unsaved work will be lost.`) })}'>${L('Terminer', 'End')}</button>` : ''}</div></td></tr>
        ${A.open === a.name ? `<tr class="detail"><td colspan="6"><dl class="kv" style="max-width:900px"><dt>${L('Exécutable', 'Executable')}</dt><dd class="mono" ${left()}>${esc(a.path || L('inaccessible (processus protégé)', 'not accessible (protected process)'))}</dd><dt>${L('Éditeur', 'Publisher')}</dt><dd ${left()}>${esc(a.company || L('inconnu', 'unknown'))}</dd><dt>Version</dt><dd ${left()}>${esc(a.version || '—')}</dd><dt>${L('Processus', 'Processes')}</dt><dd ${left()}>${a.count} (PID ${a.pids.slice(0, 8).join(', ')}${a.pids.length > 8 ? '…' : ''})</dd><dt>${L('Démarré', 'Started')}</dt><dd ${left()}>${fmtDT(a.startedAt)}</dd>${a.titles.length ? `<dt>${L('Fenêtres', 'Windows')}</dt><dd ${left()}>${a.titles.slice(0, 4).map(esc).join(' · ')}</dd>` : ''}${a.issues.length ? `<dt>${L('Problèmes', 'Problems')}</dt><dd ${left()}>${a.issues.map(i => `<span class="sev ${i.sev}">${esc(i.text)}</span>`).join(' ')}</dd>` : ''}</dl></td></tr>` : ''}`).join('')}
    </tbody></table>`;
  } else if (A.tab === 'demarrage') {
    const nOn = data.startup.filter(s => s.enabled).length, nOff = data.startup.filter(s => !s.enabled && !s.missing).length, gone = data.startup.filter(s => s.missing);
    table = `<div class="row" style="margin-bottom:10px"><span class="muted" style="font-size:13px">${L(`<b>${nOn}</b> se lance(nt) · ${nOff} désactivé(s)${gone.length ? ` · ${gone.length} introuvable(s)` : ''}. Un logiciel désactivé reste listé (Windows garde sa ligne) mais ne se lance plus. Pour activer/désactiver :`, `<b>${nOn}</b> start · ${nOff} disabled${gone.length ? ` · ${gone.length} not found` : ''}. A disabled app stays listed (Windows keeps its entry) but no longer starts. To enable/disable:`)}</span><button class="btn small" data-act="run" data-arg='${enc({ action: 'open', args: 'ms-settings:startupapps', label: 'Open' })}'>${L('Gérer le démarrage', 'Manage startup')}</button>${gone.length ? actionBtn({ label: L('Nettoyer les introuvables', 'Clean up missing ones'), action: 'remove-startup-leftovers', args: gone.map(s => s.Name), confirm: L(`Retirer ${gone.length} ligne(s) dont le programme n’existe plus ?`, `Remove ${gone.length} entr(ies) whose program no longer exists?`) }) : ''}<button class="btn small" data-act="tuto" data-arg='${enc({ id: 'startup-cleanup' })}'>${ic('book')} ${L('Quoi désactiver ?', 'What to disable?')}</button></div>
      <table class="data"><thead><tr><th>${L('Programme', 'Program')}</th><th>${L('Catégorie', 'Category')}</th><th>${L('Commande', 'Command')}</th><th>${L('État', 'Status')}</th></tr></thead><tbody>${list.map(s => `<tr><td><b>${esc(s.Name)}</b><br><small class="muted">${esc(s.Location || '')}</small></td><td>${catBadge(s.category)}</td><td class="mono" style="max-width:480px;word-break:break-all">${esc((s.Command || '').slice(0, 160))}</td><td><span class="sev ${s.missing ? 'info' : s.enabled ? 'warning' : 'ok'}" title="${s.missing ? L('Le programme a été désinstallé, la ligne est restée', 'The program was uninstalled, the entry remained') : ''}">${s.missing ? L('Introuvable', 'Not found') : s.enabled ? L('Se lance', 'Starts') : L('Désactivé', 'Disabled')}</span></td></tr>`).join('')}</tbody></table>`;
  } else {
    table = `<table class="data"><thead><tr><th>Service</th><th>${L('Catégorie', 'Category')}</th><th>${L('Démarrage', 'Startup')}</th><th>${L('État', 'Status')}</th></tr></thead><tbody>${list.map(s => `<tr><td><b>${esc(s.DisplayName)}</b><br><small class="muted mono">${esc((s.PathName || '').slice(0, 120))}</small></td><td>${catBadge(s.category)}</td><td>${esc({ Auto: L('Automatique', 'Automatic'), Manual: L('Manuel', 'Manual'), Disabled: L('Désactivé', 'Disabled') }[s.StartMode] || s.StartMode)}</td><td><span class="sev ${s.State === 'Running' ? 'info' : 'ok'}">${s.State === 'Running' ? L('En cours', 'Running') : L('Arrêté', 'Stopped')}</span></td></tr>`).join('')}</tbody></table>`;
  }

  return h + guide('apps', [L('Choisis un <b>onglet</b>', 'Pick a <b>tab</b>'), L('Filtre par <b>catégorie</b> ou <b>problèmes</b>', 'Filter by <b>category</b> or <b>problems</b>'), L('Clique une ligne pour les <b>détails</b>', 'Click a row for <b>details</b>'), L('<b>Terminer</b> ou <b>Tuto</b>', '<b>End</b> or <b>Tutorial</b>')])
    + claudePanel('apps')
    + `<div class="tabs">${tabs.map(t => `<button class="tab ${A.tab === t.id ? 'on' : ''}" data-act="appsTab" data-arg='${enc(t.id)}'>${t.label}<span class="n">${t.list.length}</span></button>`).join('')}</div>
    <div class="toolbar"><div class="search">${ic('search')}<input id="appsQ" placeholder="${L('Rechercher un logiciel…', 'Search an app…')}" value="${esc(A.q)}"></div>
      ${A.tab === 'avant' || A.tab === 'arriere' ? `<span class="chip ${A.problems ? 'on' : ''}" data-act="appsProblems">⚠ ${L('Problèmes uniquement', 'Problems only')}</span>` : ''}</div>
    <div class="toolbar">${catChips}</div>
    <div class="panel">${list.length ? table : `<div class="empty">${L('Aucun élément avec ces filtres.', 'Nothing matches these filters.')}</div>`}</div>
    <div class="mt2">${findingsPanel(d.findings, L('Logiciels qui posent problème', 'Problem apps'))}</div>`;
}

// ---------------- Page : Mises à jour ----------------
function pUpdates() {
  const d = S.data.updates;
  const h = head('updates', L('Mises à jour', 'Updates'), L('Vérifie que Windows, les pilotes (logiciels des composants) et tes applications sont à jour. Une mise à jour manquante peut causer des failles ou des plantages.', 'Checks that Windows, drivers (component software) and your apps are up to date. A missing update can cause security holes or crashes.'), { analyze: 'loadUpdates' });
  if (!d || S.loading.updates && !d.data) return h + loadingBlock(L('Vérification des versions installées…', 'Checking installed versions…'));
  if (d.error) return h + errorBlock(d.error, 'loadUpdates');
  const u = d.data, os = u.os, build = Number(os.build);
  const osSev = build < 22000 ? 'critical' : build < 26200 ? 'warning' : 'ok';
  const drivers = S.upd.oldOnly ? u.drivers.filter(x => ageDays(x.Date) > 365) : u.drivers;
  const wg = d.winget;
  return h + claudePanel('updates') + `<div class="grid g3">
    <div class="panel"><h2>${ic('pc')} Windows</h2><div class="row"><span class="sev ${osSev}">${osSev === 'ok' ? L('Supporté', 'Supported') : osSev === 'warning' ? L('Fin de support', 'End of support') : L('Plus supporté', 'Unsupported')}</span></div>
      <dl class="kv mt"><dt>Version</dt><dd>${esc(os.caption.replace('Microsoft ', ''))}</dd><dt>${L('Mise à jour', 'Release')}</dt><dd>${esc(os.displayVersion)} (build ${os.build}.${os.ubr})</dd><dt>${L('Dernier correctif', 'Last patch')}</dt><dd>${fmtDate(u.hotfixes[0]?.Date)}</dd><dt>${L('Redémarrage requis', 'Restart required')}</dt><dd>${u.rebootPending ? L('Oui', 'Yes') : L('Non', 'No')}</dd></dl></div>
    <div class="panel"><h2>${ic('update')} Windows Update</h2><p class="muted" style="font-size:13px;margin-top:0">${L('Recherche en direct des mises à jour Windows et pilotes en attente (1-2 min).', 'Live search for pending Windows and driver updates (1-2 min).')}</p>
      <button class="btn primary" data-act="wuSearch" ${S.upd.wuLoading ? 'disabled' : ''}>${S.upd.wuLoading ? `<span class="spin"></span> ${L('Recherche…', 'Searching…')}` : ic('search') + ' ' + L('Rechercher maintenant', 'Search now')}</button>
      ${d.wu ? `<p class="mt"><span class="sev ${d.wu.count ? 'warning' : 'ok'}">${L(`${d.wu.count} mise(s) à jour en attente`, `${d.wu.count} pending update(s)`)}</span></p>` : ''}</div>
    <div class="panel"><h2>${ic('apps')} ${L('Logiciels', 'Software')}</h2>${wg?.available === false ? `<p class="muted" style="font-size:13px;margin-top:0">${L('winget (gestionnaire de paquets Windows) n’est pas installé : il permet de mettre à jour tes logiciels en un clic.', 'winget (Windows package manager) is not installed: it lets you update your apps in one click.')}</p><button class="btn small" data-act="run" data-arg='${enc({ action: 'open', args: 'https://apps.microsoft.com/detail/9NBLGGH4NNS1', label: 'Install' })}'>${L('Installer « App Installer »', 'Install “App Installer”')}</button>` : `<p><span class="sev ${wg?.items?.length ? 'info' : 'ok'}">${L(`${wg?.items?.length || 0} logiciel(s) à mettre à jour`, `${wg?.items?.length || 0} app(s) to update`)}</span></p>`}</div>
  </div>
  ${d.wu?.updates?.length ? `<div class="panel mt"><h2>${L('Mises à jour Windows en attente', 'Pending Windows updates')} <span class="count">${d.wu.count}</span><span class="right"><button class="btn small" data-act="run" data-arg='${enc({ action: 'open', args: 'ms-settings:windowsupdate', label: 'Open' })}'>${L('Ouvrir Windows Update', 'Open Windows Update')}</button></span></h2>
    <table class="data"><tbody>${d.wu.updates.map(x => `<tr><td><b>${esc(x.title)}</b><br><small class="muted">${esc(x.categories)}</small></td><td>${x.severity ? `<span class="sev ${/critical|important/i.test(x.severity) ? 'critical' : 'warning'}">${esc(x.severity)}</span>` : ''}</td><td class="num">${x.sizeMB} ${L('Mo', 'MB')}</td></tr>`).join('')}</tbody></table></div>` : ''}
  ${wg?.items?.length ? `<div class="panel mt"><h2>${L('Logiciels à mettre à jour', 'Apps to update')} <span class="count">${wg.items.length}</span></h2><table class="data"><thead><tr><th>${L('Logiciel', 'App')}</th><th>${L('Installée', 'Installed')}</th><th>${L('Disponible', 'Available')}</th><th></th></tr></thead><tbody>
    ${wg.items.map(it => `<tr><td><b>${esc(it.name)}</b><br><small class="muted mono">${esc(it.id)}</small></td><td class="num">${esc(it.version)}</td><td class="num" style="color:var(--ok)">${esc(it.available)}</td><td><button class="btn small primary" data-act="run" data-arg='${enc({ action: 'winget', args: it.id, label: L('Mettre à jour', 'Update'), confirm: L(`Mettre à jour ${it.name} ? Ferme le logiciel avant.`, `Update ${it.name}? Close the app first.`) })}'>${L('Mettre à jour', 'Update')}</button></td></tr>`).join('')}</tbody></table></div>` : ''}
  <div class="panel mt"><h2>${L('Pilotes des composants', 'Component drivers')} <span class="count">${drivers.length}</span><span class="right"><span class="chip ${S.upd.oldOnly ? 'on' : ''}" data-act="updOld">${L('Plus d’un an seulement', 'Older than 1 year only')}</span></span></h2>
    <table class="data"><thead><tr><th>${L('Périphérique', 'Device')}</th><th>${L('Fabricant', 'Maker')}</th><th>Version</th><th>Date</th></tr></thead><tbody>${drivers.map(x => { const a = ageDays(x.Date); return `<tr><td><b>${esc(x.DeviceName)}</b><br><small class="muted">${esc(x.DeviceClass)}</small></td><td>${esc(x.DriverProviderName)}</td><td class="mono">${esc(x.DriverVersion)}</td><td><span class="sev ${a > 730 ? 'warning' : a > 365 ? 'info' : 'ok'}">${fmtDate(x.Date)}</span></td></tr>`; }).join('') || `<tr><td colspan="4" class="muted">${L('Aucun pilote ancien.', 'No old driver.')}</td></tr>`}</tbody></table></div>
  <div class="mt2">${findingsPanel(d.findings)}</div>`;
}

// ---------------- Page : Sécurité ----------------
function pSecurity() {
  const d = S.data.security;
  const sc = S.scan;
  const h = head('security', L('Bouclier antivirus', 'Antivirus shield'), L('Analyse les virus avec Microsoft Defender, vérifie que la protection est active et repère les programmes suspects (algorithme local, puis avis de Claude si tu le souhaites).', 'Scans for viruses with Microsoft Defender, checks protection is on and spots suspicious programs (local algorithm, then Claude’s opinion if you want).'), { analyze: 'loadSecurity' });
  const defOff = d?.data && !d.data.defender && !d.data.av.some(a => a.enabled);
  const scanPanel = `<div class="panel" style="display:flex;gap:26px;align-items:center;flex-wrap:wrap">
    <div class="radar ${sc.running ? 'on' : ''}"><div class="core">${ic('shield')}</div></div>
    <div style="flex:1;min-width:300px"><h2 style="margin-bottom:6px">${sc.running ? L('Analyse en cours…', 'Scan in progress…') : sc.result ? (sc.result.threatsFound ? L('⚠️ Menace(s) trouvée(s)', '⚠️ Threat(s) found') : L('✅ Aucune menace trouvée', '✅ No threat found')) : L('Analyser les virus', 'Scan for viruses')}</h2>
      ${defOff ? `<p style="margin:0 0 10px;font-size:13px;color:var(--warn)">⚠ ${L('Microsoft Defender est arrêté : réactive-le d’abord, sinon l’analyse échouera.', 'Microsoft Defender is stopped: turn it back on first, otherwise the scan will fail.')} <button class="btn small" data-act="run" data-arg='${enc({ action: 'open', args: 'windowsdefender://threat', label: 'Open' })}'>${L('Ouvrir Sécurité Windows', 'Open Windows Security')}</button></p>` : ''}
      <p class="muted" style="margin-top:0;font-size:13px">${sc.running ? L('Tu peux continuer à utiliser le PC. Rapide : 2-10 min, complète : jusqu’à 1 h+.', 'You can keep using the PC. Quick: 2-10 min, full: up to 1 h+.') : L('Choisis le type d’analyse. Moteur : Microsoft Defender (gratuit, intégré à Windows).', 'Pick the scan type. Engine: Microsoft Defender (free, built into Windows).')}</p>
      <div class="row">${sc.running ? `<button class="btn danger" data-act="scanCancel">${ic('stop')} ${L('Arrêter', 'Stop')}</button>` : `
        <button class="btn primary big" data-act="scanStart" data-arg='${enc({ type: 'quick' })}'>${ic('play')} ${L('Analyse rapide', 'Quick scan')}</button>
        <button class="btn" data-act="scanStart" data-arg='${enc({ type: 'full' })}'>${L('Analyse complète', 'Full scan')}</button>
        <button class="btn" data-act="scanStart" data-arg='${enc({ type: 'custom' })}'>${ic('folder')} ${L('Dossier / fichier…', 'Folder / file…')}</button>
        <button class="btn ghost" data-act="scanStart" data-arg='${enc({ type: 'signatures' })}'>${L('Mettre à jour les signatures', 'Update signatures')}</button>`}</div></div></div>
    ${sc.lines.length ? `<div class="console mt" id="scanConsole">${esc(sc.lines.join('\n'))}</div>` : ''}`;
  if (!d || S.loading.security && !d.data) return h + scanPanel + '<div class="mt">' + loadingBlock(L('Vérification de la protection…', 'Checking protection…')) + '</div>';
  if (d.error) return h + scanPanel + errorBlock(d.error, 'loadSecurity');
  const s = d.data, def = s.defender;
  const persist = s.persistence || [], groups = groupThreats(s.threats);
  const third = s.av.filter(a => !/defender/i.test(a.displayName));
  const rt = !!(def?.RealTimeProtectionEnabled || third.some(a => a.enabled));
  const tile = (label, ok, txt) => `<div class="panel" style="padding:14px 16px"><div class="muted" style="font-size:12px;margin-bottom:6px">${label}</div><span class="sev ${ok === true ? 'ok' : ok === false ? 'critical' : 'info'}">${esc(txt)}</span></div>`;
  return h + guide('sec', [L('Vérifie les <b>tuiles</b> (tout doit être vert)', 'Check the <b>tiles</b> (all should be green)'), L('Lance une <b>analyse rapide</b>', 'Run a <b>quick scan</b>'), L('Regarde les <b>éléments suspects</b>', 'Look at <b>suspicious items</b>'), L('Doute ? <b>Vérifier avec Claude</b>', 'Unsure? <b>Check with Claude</b>')])
    + claudePanel('security')
    + `<div class="grid g4" style="margin-bottom:16px">
      ${tile('Antivirus', !!(def?.AntivirusEnabled || third.some(a => a.enabled)), third.length ? third.map(a => a.displayName).join(', ') : def ? 'Microsoft Defender' : L('Defender arrêté', 'Defender stopped'))}
      ${tile(L('Protection temps réel', 'Real-time protection'), rt, rt ? L('Active', 'On') : L('Inactive', 'Off'))}
      ${tile(L('Pare-feu', 'Firewall'), s.firewall.length ? s.firewall.every(f => f.Enabled) : null, s.firewall.length ? (s.firewall.every(f => f.Enabled) ? L('Actif (tous profils)', 'On (all profiles)') : L('Désactivé sur un profil', 'Off on a profile')) : L('Inconnu', 'Unknown'))}
      ${tile(L('Signatures', 'Signatures'), def ? def.AntivirusSignatureAge <= 3 : null, def ? L(`il y a ${def.AntivirusSignatureAge} j`, `${def.AntivirusSignatureAge} d ago`) : L('Inconnu', 'Unknown'))}
    </div>` + scanPanel
    + `<div class="grid g2 mt">
      <div class="panel"><h2>${L('Programmes dans des dossiers sensibles', 'Programs in sensitive folders')} <span class="count">${s.suspicious.length}</span></h2>
        ${s.suspicious.length ? s.suspicious.map(x => `<div class="finding ${x.signed === 'Valid' ? 'info' : 'warning'}"><div class="bar"></div><div><div class="ft">${esc(x.name)} <span class="tag">${x.signed === 'Valid' ? L('Signé ✓', 'Signed ✓') : L('Non signé', 'Unsigned')}</span></div><div class="fd mono">${esc(x.path)}</div><div class="fd">${esc(x.company || (x.signer || '').split(',')[0] || L('Éditeur inconnu', 'Unknown publisher'))}</div></div><div class="fa"><button class="btn small" data-act="scanStart" data-arg='${enc({ type: 'custom', path: x.path })}'>${L('Analyser', 'Scan')}</button></div></div>`).join('') : `<div class="empty">${L('Rien de suspect en cours d’exécution.', 'Nothing suspicious running.')}</div>`}</div>
      <div class="panel"><h2>${L('Programmes qui se relancent seuls', 'Programs that relaunch themselves')} <span class="count">${persist.length}</span></h2>
        <p class="muted" style="font-size:12.5px;margin:-4px 0 10px">${L('Tâches planifiées, raccourcis et registre : c’est là que se cachent les virus qui reviennent.', 'Scheduled tasks, shortcuts and registry: where recurring viruses hide.')}</p>
        ${persist.length ? persist.map(p => `<div class="finding ${p.level}"><div class="bar"></div><div style="min-width:0"><div class="ft">${esc(p.name)} <span class="tag">${esc(persistKind(p.kind))}</span></div><div class="fd">${esc(p.why)}</div><div class="fd mono" style="word-break:break-all">${esc(p.decoded || p.cmd)}</div></div>
          <div class="fa">${actionBtn({ label: L('Supprimer', 'Remove'), action: 'remove-persistence', args: { kind: p.kind, id: p.id }, confirm: L(`Supprimer « ${p.name} » ? Une copie est gardée en quarantaine.`, `Remove “${p.name}”? A copy is kept in quarantine.`) })}</div></div>`).join('')
          : `<div class="empty">${ic('check')}<div>${L('Rien de suspect.', 'Nothing suspicious.')}</div></div>`}
        <div class="row mt" style="justify-content:space-between"><span class="muted" style="font-size:12.5px">${L('Liste complète (actifs / désactivés) :', 'Full list (enabled / disabled):')}</span><button class="btn small" data-act="gotoStartup">${L('Applications actives → Démarrage', 'Running apps → Startup')}</button></div></div>
    </div>
    ${groups.length ? `<div class="panel mt"><h2>${L('Historique des menaces', 'Threat history')} <span class="count">${groups.length}</span></h2>${groups.map(g => { const st = !g.handled ? ['critical', L('Active', 'Active')] : g.recurring && persist.length ? ['critical', L('Revient', 'Recurring')] : g.recurring ? ['warning', L('Revient', 'Recurring')] : ['ok', L('Supprimée', 'Removed')]; return `<div class="check"><span class="sev ${st[0]}">${st[1]}</span><b>${esc(g.name)}</b>${g.count > 1 ? `<span class="tag">×${g.count}</span>` : ''}<span class="muted">${L('dernière', 'last')} ${fmtDT(g.last)}</span></div>`; }).join('')}
      <p class="muted" style="font-size:12.5px;margin:10px 0 0">${groups.some(g => g.recurring) ? L('« Revient » = Defender la bloque à chaque fois, mais une source la relance. Supprime la source ci-dessus ou lance une analyse complète.', '“Recurring” = Defender blocks it each time but a source relaunches it. Remove the source above or run a full scan.') : L('Defender a déjà supprimé ces menaces : rien à faire.', 'Defender already removed these threats: nothing to do.')}</p></div>` : ''}
    <div class="mt2">${findingsPanel(d.findings)}</div>`;
}

const persistKind = k => ({ task: L('Tâche planifiée', 'Scheduled task'), lnk: L('Raccourci de démarrage', 'Startup shortcut'), run: L('Registre', 'Registry') }[k] || k);
// Une ligne par menace (et non une par détection) ; « revient » = au moins 3 détections en 7 jours
function groupThreats(threats) {
  const m = new Map(), week = Date.now() - 7 * 86400000;
  for (const t of threats || []) {
    const g = m.get(t.name) || { name: t.name, count: 0, recent: 0, last: null, handled: true };
    g.count++; if (new Date(t.When) >= week) g.recent++;
    if (!g.last || t.When > g.last) g.last = t.When;
    if (!t.ActionSuccess || t.active) g.handled = false;
    m.set(t.name, g);
  }
  return [...m.values()].map(g => ({ ...g, recurring: g.recent >= 3 })).sort((a, b) => String(b.last).localeCompare(String(a.last)));
}

// ---------------- Page : Crashs ----------------
const TUTO_LABELS_ = () => ({ 'gpu-driver': L('Pilote graphique', 'Graphics driver'), 'encoder-switch': L('Contourner le crash d’export', 'Work around export crash'), 'ram-test': L('Tester la RAM', 'Test the RAM'), pagefile: L('Mémoire virtuelle', 'Virtual memory'), 'hardware-instability': L('Instabilité matérielle', 'Hardware instability'), overheat: L('Surchauffe', 'Overheating'), 'disk-health': L('Santé du disque', 'Drive health'), 'disk-space': L('Libérer de l’espace', 'Free up space'), 'windows-update': 'Windows Update', 'system-repair': L('Réparer Windows', 'Repair Windows'), 'software-update': L('Mettre à jour le logiciel', 'Update the app'), 'ssd-upgrade': L('Passer au SSD', 'Switch to SSD'), 'ram-upgrade': L('Ajouter de la RAM', 'Add RAM'), 'startup-cleanup': L('Alléger le démarrage', 'Lighten startup'), 'monitoring-tools': L('Vraies températures', 'Real temperatures'), 'kill-hog': L('Calmer un logiciel', 'Tame an app'), 'win11-upgrade': 'Windows 11' });
const TUTO_LABELS = new Proxy({}, { get: (_, k) => TUTO_LABELS_()[k] });

function pCrash() {
  const C = S.crash;
  const h = head('crash', L('Diagnostic des crashs', 'Crash diagnosis'), L('Un logiciel se ferme tout seul, gèle, ou le PC redémarre (par exemple pendant un <b>export vidéo</b>) ? Choisis ce qui plante : l’algorithme croise les journaux Windows, le module fautif, les erreurs de la carte graphique et du matériel pour trouver la cause et proposer la réparation.', 'An app closes by itself, freezes, or the PC restarts (e.g. during a <b>video export</b>)? Pick what crashes: the algorithm cross-checks Windows logs, the faulting module, graphics and hardware errors to find the cause and suggest a fix.'), { claude: !!C.report && !C.report.error });
  const wzCta = typeof alertCta === 'function' ? alertCta() : '';
  const wz = `<div class="wizard">${[L('Que veux-tu vérifier ?', 'What do you want to check?'), L('Analyse', 'Analysis'), L('Rapport & réparation', 'Report & repair')].map((t, i) => `<div class="wz ${C.step === i + 1 ? 'on' : C.step > i + 1 ? 'done' : ''}"><i>${C.step > i + 1 ? '✓' : i + 1}</i>${t}</div>`).join('')}</div>` + wzCta;
  if (C.step === 1) {
    const T = C.targets;
    const q = C.q.toLowerCase();
    const fromCrashes = (T?.fromCrashes || []).filter(t => !q || `${t.name} ${t.label || ''}`.toLowerCase().includes(q));
    const shown = new Set(fromCrashes.map(t => t.key));
    const installed = (T?.installed || []).filter(t => !shown.has(t.key) && (!q || t.name.toLowerCase().includes(q))).slice(0, q ? 80 : 40);
    return h + wz + `<div class="row" style="margin-bottom:14px"><span class="muted">${L('Période analysée :', 'Period:')}</span>${[7, 30, 90].map(n => `<span class="chip ${C.days === n ? 'on' : ''}" data-act="crashDays" data-arg="${n}">${n} ${L('jours', 'days')}</span>`).join('')}</div>
      <div class="target-big" data-act="crashDiag" data-arg='"__system__"'>${ic('pc')}<div style="flex:1"><b style="font-size:16px">${L('L’ordinateur lui-même', 'The computer itself')}</b><div class="muted">${L('Écrans bleus, redémarrages brutaux, erreurs matérielles, carte graphique qui décroche…', 'Blue screens, sudden restarts, hardware errors, graphics card dropping out…')}</div></div>${ic('arrow')}</div>
      <div class="panel mt"><h2>${L('Ou choisis un logiciel', 'Or pick an app')}</h2>
        <div class="search" style="margin-bottom:12px">${ic('search')}<input id="crashQ" placeholder="${L('Ex : Premiere, DaVinci, OBS, un jeu…', 'E.g. Premiere, DaVinci, OBS, a game…')}" value="${esc(C.q)}"></div>
        ${C.loadingTargets ? `<div class="loading"><div class="scanner"></div>${L('Lecture des journaux de crash…', 'Reading crash logs…')}</div>` : `<div class="target-list">
          ${fromCrashes.length ? `<div class="nav-section" style="margin-left:2px">${L('A planté récemment', 'Crashed recently')}</div>` : ''}
          ${fromCrashes.map(t => `<button class="target" data-act="crashDiag" data-arg='${enc(t.name)}'><span class="dot" style="background:var(--crit)"></span><div class="tname"><b>${esc(t.label || t.name)}</b><small>${L('Dernier incident', 'Last incident')} : ${fmtDT(t.last)}${t.label && t.label !== t.name.replace(/\.exe$/i, '') ? ` · <span class="mono" title="${esc(t.name)}">${esc(t.name.length > 38 ? t.name.slice(0, 38) + '…' : t.name)}</span>` : ''}</small></div>${t.crashes ? `<span class="sev critical">${t.crashes} crash</span>` : ''}${t.hangs ? `<span class="sev warning">${t.hangs} ${L('gel', 'freeze')}</span>` : ''}</button>`).join('')}
          ${installed.length ? `<div class="nav-section" style="margin-left:2px">${L('Logiciels installés', 'Installed apps')}</div>` : ''}
          ${installed.map(t => `<button class="target" data-act="crashDiag" data-arg='${enc(t.name)}'><span class="dot" style="background:var(--dim)"></span><div class="tname"><b>${esc(t.name)}</b><small>${esc(t.publisher || '')} ${esc(t.version || '')}</small></div></button>`).join('')}
          ${!fromCrashes.length && !installed.length ? `<div class="empty">${L('Aucun résultat.', 'No result.')}</div>` : ''}</div>`}
      </div>`;
  }
  if (C.step === 2) return h + wz + loadingBlock(L(`Analyse des crashs de « ${C.target === '__system__' ? 'l’ordinateur' : C.target} »…`, `Analysing crashes of “${C.target === '__system__' ? 'the computer' : C.target}”…`));
  const r = C.report;
  if (r.error) return h + wz + errorBlock(r.error);
  const cnt = (n, l, bad) => `<div class="panel counter"><b style="color:${n && bad ? 'var(--crit)' : 'var(--text)'}">${n}</b><span>${l}</span></div>`;
  const kindTxt = window.CRASH_KINDS = { app_crash: L('Plantage', 'Crash'), app_hang: L('Gel (ne répond plus)', 'Freeze (not responding)'), wer_app: L('Rapport d’erreur', 'Error report'), dotnet_crash: L('Erreur .NET', '.NET error'), bsod: L('Écran bleu', 'Blue screen'), power_loss: L('Redémarrage brutal', 'Sudden restart'), gpu_tdr: L('Carte graphique réinitialisée', 'Graphics card reset'), live_kernel: L('Erreur noyau (matériel)', 'Kernel error (hardware)'), whea: L('Erreur matérielle fatale', 'Fatal hardware error'), whea_cpu: L('Erreur CPU corrigée', 'Corrected CPU error'), whea_ram: L('Erreur RAM corrigée', 'Corrected RAM error'), whea_pcie: L('Erreur PCIe corrigée', 'Corrected PCIe error'), low_memory: L('Mémoire épuisée', 'Out of memory'), disk_error: L('Erreur disque', 'Drive error'), unexpected_shutdown: L('Arrêt inattendu', 'Unexpected shutdown') };
  return h + wz + `<div class="row" style="margin-bottom:14px"><button class="btn small" data-act="crashBack">← ${L('Choisir autre chose', 'Pick something else')}</button><span class="spacer"></span><button class="btn small" data-act="crashCopy">${ic('copy')} ${L('Copier le rapport', 'Copy report')}</button><button class="btn small primary" data-act="exportCrash">${ic('download')} ${L('Exporter le rapport', 'Export report')}</button></div>
    <div class="panel" style="border-color:${r.severity === 'critical' ? 'rgba(255,77,109,.4)' : 'var(--line)'}"><h2>${esc(r.target)} <span class="sev ${r.severity}">${r.severity === 'ok' ? L('Stable', 'Stable') : sevLabel(r.severity)}</span><span class="count">${L(`${r.days} derniers jours`, `last ${r.days} days`)}</span></h2><p style="font-size:15px;line-height:1.6;margin:0">${esc(r.summary)}</p></div>
    <div class="grid" style="grid-template-columns:repeat(6,1fr);margin-top:14px">${cnt(r.counts.crashes, L('Plantages', 'Crashes'), 1)}${cnt(r.counts.hangs, L('Gels', 'Freezes'), 1)}${cnt(r.counts.bsod, L('Écrans bleus', 'Blue screens'), 1)}${cnt(r.counts.powerLoss, L('Redémarrages brutaux', 'Sudden restarts'), 1)}${cnt(r.counts.gpuResets, L('Plantages GPU', 'GPU crashes'), 1)}${cnt(r.counts.dumps, L('Fichiers dump', 'Dump files'), 0)}</div>
    ${claudePanel('crash')}
    <div class="grid g2 mt">
      <div class="panel"><h2>${L('Causes probables (classées)', 'Likely causes (ranked)')}</h2>${r.causes.length ? r.causes.slice(0, 5).map((c, i) => `<div class="cause ${i === 0 ? 'top' : ''}"><div class="row"><b style="flex:1">${i === 0 ? '🎯 ' : ''}${esc(c.title)}</b><span class="num" style="font-weight:700">${c.confidence} %</span></div>
        <div class="meter ${i === 0 ? 'crit' : ''}" style="margin-top:8px"><i style="width:${c.confidence}%"></i></div>
        ${c.evidence.length ? `<ul>${c.evidence.map(e => `<li>${esc(e)}</li>`).join('')}</ul>` : ''}
        <div class="row mt">${c.tutorials.map(t => `<button class="btn small ${i === 0 ? 'primary' : ''}" data-act="tuto" data-arg='${enc({ id: t, extra: { software: r.target } })}'>${ic('book')} ${esc(TUTO_LABELS[t] || 'Tuto')}</button>`).join('')}</div></div>`).join('') : '<div class="empty">' + ic('check') + `<div>${L('Aucune cause identifiée — rien d’anormal sur la période.', 'No cause found — nothing abnormal in this period.')}</div></div>`}</div>
      <div class="stack">
        <div class="panel"><h2>${L('Réparations rapides', 'Quick repairs')}</h2><p class="muted" style="font-size:13px;margin-top:0">${L('Actions sûres, à lancer dans l’ordre si les crashs continuent.', 'Safe actions, to run in order if crashes continue.')}</p>
          <div class="stack" style="gap:8px">
            <button class="btn" data-act="tuto" data-arg='${enc({ id: 'gpu-driver' })}'>1. ${L('Mettre à jour le pilote graphique', 'Update the graphics driver')}</button>
            <button class="btn" data-act="run" data-arg='${enc({ action: 'admin-cmd', args: 'DISM /Online /Cleanup-Image /RestoreHealth; sfc /scannow', label: L('Réparer', 'Repair'), confirm: L('Lancer la réparation des fichiers Windows (fenêtre administrateur, 10-30 min) ?', 'Run the Windows file repair (admin window, 10-30 min)?') })}'>2. ${L('Réparer les fichiers système (SFC + DISM)', 'Repair system files (SFC + DISM)')}</button>
            <button class="btn" data-act="run" data-arg='${enc({ action: 'run-tool', args: 'mdsched.exe', label: L('Tester', 'Test'), confirm: L('L’outil va proposer de redémarrer le PC pour tester la RAM. Sauvegarde ton travail avant.', 'The tool will offer to restart the PC to test the RAM. Save your work first.') })}'>3. ${L('Tester la mémoire vive', 'Test the RAM')}</button>
            <button class="btn" data-act="run" data-arg='${enc({ action: 'run-tool', args: 'perfmon.exe /rel', label: 'Open' })}'>4. ${L('Ouvrir l’historique de fiabilité Windows', 'Open Windows Reliability History')}</button>
          </div></div>
        ${r.groups.length ? `<div class="panel"><h2>${L('Modules fautifs', 'Faulting modules')}</h2><table class="data"><tbody>${r.groups.map(g => `<tr><td><b class="mono">${esc(g.module)}</b><br><small class="muted">${esc(g.moduleClass || '')}${g.codeText ? ' · ' + esc(g.codeText) : ''}</small></td><td class="num">${g.count}×</td></tr>`).join('')}</tbody></table></div>` : ''}
      </div>
    </div>
    ${S.crash.target === '__system__' ? dumpsPanel() : ''}
    <div class="panel mt"><h2>${L('Chronologie des incidents', 'Incident timeline')} <span class="count">${r.timeline.length}</span></h2><div class="timeline">${r.timeline.map(e => `<div class="tl ${/bsod|power|whea$|gpu|crash/.test(e.kind) ? 'bad' : ''}"><time>${fmtDT(e.time)}</time><b>${esc(kindTxt[e.kind] || e.kind)}</b>${e.app ? ` — ${esc(e.app)}` : ''}${e.module ? ` <span class="tag mono">${esc(e.module)}</span>` : ''}${e.code ? ` <span class="tag mono">${esc(e.code)}</span>` : ''}${e.message && !e.app ? `<div class="muted" style="font-size:12px">${esc(e.message.split('\n')[0])}</div>` : ''}</div>`).join('') || `<span class="muted">${L('Aucun événement.', 'No event.')}</span>`}</div></div>`;
}

// ---------------- Page : Profil ----------------
function pProfile() {
  if (S.insp?.open) return pInspector();
  const d = S.data.profile;
  const h = head('profile', L('Profil & évolutions', 'Profile & upgrades'), L('La carte d’identité de ton PC : version de Windows, pièces exactes, emplacements libres. Sert à savoir <b>quels logiciels installer</b> et <b>quelles pièces acheter</b> sans se tromper.', 'Your PC’s ID card: Windows version, exact parts, free slots. Tells you <b>which software to install</b> and <b>which parts to buy</b> without mistakes.'), { analyze: 'loadProfile',
    extra: `<button class="btn" data-act="inspOpen">🔍 ${L('Inspecteur', 'Inspector')}</button>` }) + inspectorCta();
  if (!d || S.loading.profile && !d.data) return h + loadingBlock(L('Identification du PC…', 'Identifying the PC…'));
  if (d.error) return h + errorBlock(d.error, 'loadProfile');
  const p = d.data, c = d.ctx, hw = d.hardware;
  const laptop = c.isLaptop;
  const gpus = (hw.gpus || []).filter(g => !/virtual|remote|parsec|dummy|idd/i.test(g.Name)).map(g => g.Name).join(' + ');
  const internal = (hw.disks || []).filter(k => !/USB|Virtual|File Backed/i.test(k.BusType || ''));
  const hasNvme = internal.some(k => k.BusType === 'NVMe');
  const freeSlots = c.ramSlotsTotal != null ? c.ramSlotsTotal - c.ramSlotsUsed : null;
  const maker = `${p.machine?.manufacturer || ''} ${hw.board?.Manufacturer || ''}`;
  const soft = [
    /nvidia|geforce|quadro|rtx/i.test(gpus) ? ['NVIDIA App', L('Pilotes de la carte graphique NVIDIA (choisir « Studio » pour le montage)', 'NVIDIA graphics drivers (pick “Studio” for editing)'), 'https://www.nvidia.com/software/nvidia-app/'] : null,
    /amd|radeon/i.test(gpus) ? ['AMD Software: Adrenalin', L('Pilotes de la carte graphique AMD', 'AMD graphics drivers'), 'https://www.amd.com/support/download/drivers.html'] : null,
    /intel/i.test(gpus) || /intel/i.test(c.cpuName) ? ['Intel Driver & Support Assistant', L('Pilotes Intel (graphique intégré, chipset, Wi-Fi, Bluetooth)', 'Intel drivers (integrated graphics, chipset, Wi-Fi, Bluetooth)'), 'https://www.intel.com/content/www/us/en/support/detect.html'] : null,
    /amd|ryzen/i.test(c.cpuName) ? ['AMD Chipset Drivers', L('Pilotes de la carte mère pour processeur Ryzen', 'Motherboard drivers for Ryzen CPUs'), 'https://www.amd.com/support/download/drivers.html'] : null,
    /asus/i.test(maker) ? [laptop ? 'MyASUS' : 'ASUS Support', L('Pilotes, BIOS et diagnostics constructeur', 'Maker drivers, BIOS and diagnostics'), 'https://www.asus.com/support/download-center/'] : null,
    /msi|micro-star/i.test(maker) ? ['MSI Center', L('Pilotes et BIOS constructeur', 'Maker drivers and BIOS'), 'https://www.msi.com/support'] : null,
    /gigabyte|aorus/i.test(maker) ? ['GIGABYTE Control Center', L('Pilotes et BIOS constructeur', 'Maker drivers and BIOS'), 'https://www.gigabyte.com/Support'] : null,
    /asrock/i.test(maker) ? ['ASRock Support', L('Pilotes et BIOS constructeur', 'Maker drivers and BIOS'), 'https://www.asrock.com/support/'] : null,
    /hp|hewlett/i.test(maker) ? ['HP Support Assistant', L('Pilotes et BIOS constructeur', 'Maker drivers and BIOS'), 'https://support.hp.com/drivers'] : null,
    /lenovo/i.test(maker) ? ['Lenovo Vantage', L('Pilotes et BIOS constructeur', 'Maker drivers and BIOS'), 'https://pcsupport.lenovo.com/'] : null,
    /dell|alienware/i.test(maker) ? ['Dell SupportAssist', L('Pilotes et BIOS constructeur', 'Maker drivers and BIOS'), 'https://www.dell.com/support/home/'] : null,
    /acer/i.test(maker) ? ['Acer Care Center', L('Pilotes et BIOS constructeur', 'Maker drivers and BIOS'), 'https://www.acer.com/support'] : null,
    ['HWiNFO', L('Températures et capteurs réels (CPU, GPU, disques)', 'Real temperatures and sensors (CPU, GPU, drives)'), 'https://www.hwinfo.com/download/'],
    ['CrystalDiskInfo', L('Santé détaillée des disques (SMART)', 'Detailed drive health (SMART)'), 'https://crystalmark.info/en/software/crystaldiskinfo/'],
  ].filter(Boolean);
  const chk = v => v === true ? '<span class="ic y">✓</span>' : v === false ? '<span class="ic n">✗</span>' : '<span class="ic u">?</span>';
  const boardQ = encodeURIComponent((laptop ? `${p.machine.manufacturer} ${p.machine.model}` : c.board) + ' specifications');
  const gBtn = (q, label) => `<button class="btn small" data-act="run" data-arg='${enc({ action: 'open', args: 'https://www.google.com/search?q=' + q, label: 'Google' })}' title="${L('Ouvre une recherche Google (le résumé IA en haut vient de Google, pas de Nova Care)', 'Opens a Google search (the AI summary on top comes from Google, not Nova Care)')}">${ic('link')} ${label} (Google)</button>`;
  return h + claudePanel('profile') + `<div class="grid g2">
    <div class="panel"><h2>${ic('pc')} ${L('Carte d’identité', 'ID card')}</h2><dl class="kv">
      <dt>Windows</dt><dd>${esc(p.os.caption.replace('Microsoft ', ''))} ${esc(p.os.displayVersion)}</dd><dt>Build</dt><dd>${p.os.build}.${p.os.ubr} · ${esc(p.os.arch)}</dd><dt>${L('Installé le', 'Installed on')}</dt><dd>${fmtDate(p.os.installDate)}</dd>
      <dt>Type</dt><dd>${laptop ? L('Ordinateur portable', 'Laptop') : L('PC fixe (tour)', 'Desktop (tower)')}</dd><dt>${L('Modèle', 'Model')}</dt><dd>${esc(p.machine.manufacturer)} ${esc(p.machine.model)}</dd>
      <dt>${L('Processeur', 'Processor')}</dt><dd>${esc(c.cpuName)}</dd><dt>Socket</dt><dd>${esc(c.socket || '—')}</dd><dt>${L('Carte(s) graphique(s)', 'Graphics card(s)')}</dt><dd>${esc(gpus)}</dd>
      <dt>RAM</dt><dd>${c.ramTotalGB} ${unitGB()} ${esc(c.ramType || '')} · ${c.ramConfigured || '?'} MHz</dd><dt>${L('Emplacements RAM', 'RAM slots')}</dt><dd>${L(`${c.ramSlotsUsed} / ${c.ramSlotsTotal ?? '?'} occupés`, `${c.ramSlotsUsed} / ${c.ramSlotsTotal ?? '?'} used`)} · max ${c.ramMaxGB ? c.ramMaxGB + ' ' + unitGB() : '?'}</dd>
      <dt>${L('Carte mère', 'Motherboard')}</dt><dd>${esc(c.board)}</dd><dt>BIOS</dt><dd>${esc(hw.bios?.SMBIOSBIOSVersion)} (${fmtDate(hw.bios?.Date)}) · ${esc(p.firmware)}</dd>
      <dt>${L('Stockage', 'Storage')}</dt><dd>${(hw.disks || []).map(k => `${esc(k.Name)} (${k.BusType}, ${fmtGB(k.Size)})`).join('<br>')}</dd></dl></div>
    <div class="stack"><div class="panel"><h2>${L('Compatibilité Windows 11', 'Windows 11 compatibility')} <span class="right"><span class="sev ${d.win11.ready ? 'ok' : 'warning'}">${d.win11.ready ? L('Compatible', 'Compatible') : L('À vérifier', 'To check')}</span></span></h2>
      ${d.win11.checks.map(x => `<div class="check">${chk(x.ok)}<span style="flex:1">${esc(x.label)}</span>${x.hint ? `<small class="dim">${esc(x.hint)}</small>` : ''}</div>`).join('')}
      <div class="row mt"><button class="btn small" data-act="tuto" data-arg='${enc({ id: 'win11-upgrade' })}'>${ic('book')} ${L('Tuto mise à niveau', 'Upgrade tutorial')}</button></div></div>
      <div class="panel"><h2>${L('Logiciels recommandés pour TON matériel', 'Recommended software for YOUR hardware')}</h2>${soft.map(s => `<div class="check"><span class="ic y">★</span><div style="flex:1"><b>${esc(s[0])}</b><div class="muted" style="font-size:12.5px">${esc(s[1])}</div></div><button class="btn small" data-act="run" data-arg='${enc({ action: 'open', args: s[2], label: 'Site' })}'>${ic('link')} ${L('Site officiel', 'Official site')}</button></div>`).join('')}</div></div>
  </div>
  <div class="panel mt"><h2>${ic('boost')} ${L('Guide d’évolution — pièces compatibles', 'Upgrade guide — compatible parts')}</h2><div class="grid g2">
    <div class="cause"><b>🧠 ${L('Mémoire vive', 'RAM')}</b><ul>
      <li>${L('Type à acheter', 'Type to buy')} : <b>${esc(c.ramType || L('voir fiche', 'see spec sheet'))}</b> ${laptop ? L('<b>SO-DIMM</b> (format portable)', '<b>SO-DIMM</b> (laptop form factor)') : L('<b>DIMM</b> (format PC fixe)', '<b>DIMM</b> (desktop form factor)')}, ${L('vitesse', 'speed')} <b>${c.ramRated || '?'} MHz</b>.</li>
      <li>${freeSlots > 0 ? L(`<b>${freeSlots} emplacement(s) libre(s)</b> : ajoute une barrette identique (${fmtGB(hw.ram.modules[0]?.Capacity)}).`, `<b>${freeSlots} free slot(s)</b>: add a matching stick (${fmtGB(hw.ram.modules[0]?.Capacity)}).`) : freeSlots === 0 ? L('Tous les emplacements sont pris : il faut <b>remplacer</b> par des barrettes plus grosses.', 'All slots are used: <b>replace</b> with bigger sticks.') : L('Nombre d’emplacements inconnu.', 'Unknown number of slots.')}</li>
      <li>${L('Maximum supporté', 'Supported maximum')} : <b>${c.ramMaxGB ? c.ramMaxGB + ' ' + unitGB() : L('voir fiche constructeur', 'see maker spec sheet')}</b>. ${c.ramTotalGB < 16 ? L('Conseil : <b>16 Go</b> minimum pour le montage vidéo.', 'Tip: <b>16 GB</b> minimum for video editing.') : ''}</li></ul>
      <div class="row mt"><button class="btn small" data-act="tuto" data-arg='${enc({ id: 'ram-upgrade' })}'>${ic('book')} ${L('Tuto installation', 'Install tutorial')}</button></div></div>
    <div class="cause"><b>💾 ${L('Stockage', 'Storage')}</b><ul>
      <li>${hasNvme ? L('Tu as déjà un SSD NVMe ✔.', 'You already have an NVMe SSD ✔.') : internal.some(k => k.MediaType === 'SSD') ? L('Tu as un SSD SATA. Un SSD NVMe M.2 serait 3 à 6× plus rapide si un port M.2 est présent.', 'You have a SATA SSD. An NVMe M.2 SSD would be 3-6× faster if there is an M.2 slot.') : L('<b>Pas de SSD détecté</b> : c’est l’amélioration n°1 à faire.', '<b>No SSD detected</b>: it is the #1 upgrade to do.')}</li>
      <li>${laptop ? L('Portable : <b>SSD 2,5" SATA III</b> (= SATA 6 Gb/s, souvent écrit juste « SATA »), <b>7 mm</b>, ou <b>M.2 2280</b> si port M.2.', 'Laptop: <b>2.5" SATA III SSD</b> (= SATA 6 Gb/s, often written just “SATA”), <b>7 mm</b>, or <b>M.2 2280</b> if there is an M.2 slot.') : L('PC fixe : <b>SSD NVMe M.2</b> (vérifie la génération PCIe de la carte mère) ou SSD 2,5" SATA III.', 'Desktop: <b>NVMe M.2 SSD</b> (check the motherboard PCIe generation) or 2.5" SATA III SSD.')}</li>
      <li>${L('Pour le montage : 1 To minimum, rushs sur un second disque.', 'For editing: 1 TB minimum, footage on a second drive.')}</li></ul>
      <div class="row mt"><button class="btn small" data-act="tuto" data-arg='${enc({ id: 'ssd-upgrade' })}'>${ic('book')} ${L('Tuto SSD', 'SSD tutorial')}</button>${gBtn(boardQ, L('Fiche technique', 'Spec sheet'))}</div></div>
    <div class="cause"><b>🎮 ${L('Carte graphique', 'Graphics card')}</b><ul>
      ${laptop ? `<li>${L('Portable : la carte graphique est <b>soudée</b>, elle ne peut pas être changée. Optimise plutôt les pilotes et le refroidissement.', 'Laptop: the graphics chip is <b>soldered</b> and cannot be changed. Optimise drivers and cooling instead.')}</li>` : `<li>${L('Actuelle', 'Current')} : ${esc(c.gpuName)}.</li><li>${L('Avant d’acheter : relève la <b>puissance de l’alimentation</b> (étiquette, en W) et la <b>longueur max</b> du boîtier.', 'Before buying: note the <b>power supply wattage</b> (label, in W) and the case’s <b>max length</b>.')}</li><li>${L('Pour le montage : NVIDIA (NVENC + pilotes Studio) avec 8 Go de VRAM minimum.', 'For editing: NVIDIA (NVENC + Studio drivers) with 8 GB VRAM minimum.')}</li>`}</ul></div>
    <div class="cause"><b>⚙️ ${L('Processeur', 'Processor')}</b><ul>
      ${laptop ? `<li>${L('Portable : processeur <b>soudé</b>, non remplaçable.', 'Laptop: CPU is <b>soldered</b>, not replaceable.')}</li>` : `<li>Socket : <b>${esc(c.socket || '?')}</b>. ${L(`Seuls les processeurs de la liste de compatibilité de ta carte mère (<b>${esc(c.board)}</b>) fonctionnent — souvent après mise à jour du BIOS.`, `Only CPUs on your motherboard’s support list (<b>${esc(c.board)}</b>) work — often after a BIOS update.`)}</li>`}
      <li>${L('Pas d’achat de processeur sans vérifier la « CPU support list » du constructeur.', 'Do not buy a CPU without checking the maker’s “CPU support list”.')}</li></ul>
      ${!laptop ? `<div class="row mt">${gBtn(encodeURIComponent(c.board + ' CPU support list'), L('Liste des CPU compatibles', 'Compatible CPU list'))}</div>` : ''}</div>
  </div></div>`;
}

// ---------------- Page : Boost ----------------
function pBoost() {
  const d = S.data.profile;
  const h = head('boost', L('Boost & optimisation', 'Boost & tuning'), L('Des réglages sûrs et réversibles pour rendre le PC plus rapide et plus silencieux. Chaque action demande confirmation.', 'Safe, reversible tweaks to make the PC faster and quieter. Every action asks for confirmation.'), { analyze: 'loadProfile' });
  if (!d || S.loading.profile && !d.data) return h + loadingBlock(L('Analyse des réglages…', 'Analysing settings…'));
  if (d.error) return h + errorBlock(d.error, 'loadProfile');
  const p = d.data;
  const hogs = (S.data.apps?.data?.apps || []).filter(a => a.plan === 'arriere' && a.category !== 'system' && a.category !== 'security' && (a.cpu >= 5 || a.mem >= 800 * 1024 ** 2)).slice(0, 8);
  const fs = [...(d.findings || []), ...((S.data.apps?.findings || []).filter(f => f.target === 'Démarrage'))];
  return h + claudePanel('boost') + `<div class="grid g3">
    <div class="panel"><h2>⚡ ${L('Mode d’alimentation', 'Power mode')}</h2><p class="muted" style="font-size:13px">${L('Actuel', 'Current')} : <b style="color:var(--text)">${esc(p.powerPlanName)}</b></p><div class="row"><button class="btn small primary" data-act="run" data-arg='${enc({ action: 'powerplan', args: 'high', label: L('Performances', 'Performance'), confirm: L('Activer le mode « Performances élevées » ? (consommation un peu plus élevée)', 'Enable “High performance” mode? (slightly higher power use)') })}'>${L('Performances élevées', 'High performance')}</button><button class="btn small" data-act="run" data-arg='${enc({ action: 'open', args: 'ms-settings:powersleep', label: 'Open' })}'>${L('Paramètres', 'Settings')}</button></div></div>
    <div class="panel"><h2>🧹 ${L('Fichiers temporaires', 'Temporary files')}</h2><p class="muted" style="font-size:13px">${fmtGB((p.tempBytes || 0) + (p.winTempBytes || 0))} ${L('récupérables', 'recoverable')}</p><div class="row"><button class="btn small primary" data-act="run" data-arg='${enc({ action: 'clean-temp', label: L('Nettoyer', 'Clean up'), confirm: L('Supprimer les fichiers temporaires de plus de 24 h ? (sans risque, les fichiers utilisés sont ignorés)', 'Delete temporary files older than 24 h? (safe, files in use are skipped)') })}'>${L('Nettoyer', 'Clean up')}</button><button class="btn small" data-act="run" data-arg='${enc({ action: 'open', args: 'ms-settings:storagesense', label: 'Open' })}'>${L('Assistant stockage', 'Storage Sense')}</button></div></div>
    <div class="panel"><h2>🚀 ${L('Démarrage', 'Startup')}</h2><p class="muted" style="font-size:13px">${S.data.apps?.data ? L(`${S.data.apps.data.startup.filter(s => s.enabled).length} programme(s) au démarrage`, `${S.data.apps.data.startup.filter(s => s.enabled).length} startup program(s)`) : L('Analyse les applications pour voir le détail', 'Analyse running apps to see details')}</p><div class="row"><button class="btn small" data-act="run" data-arg='${enc({ action: 'open', args: 'ms-settings:startupapps', label: 'Open' })}'>${L('Gérer', 'Manage')}</button><button class="btn small" data-act="tuto" data-arg='${enc({ id: 'startup-cleanup' })}'>${ic('book')} Tuto</button></div></div>
  </div>
  ${hogs.length ? `<div class="panel mt"><h2>${L('Gourmands en arrière-plan', 'Heavy background apps')}</h2>${hogs.map(a => `<div class="check"><span class="dot" style="background:var(--warn)"></span><b style="flex:1">${esc(a.description || a.name)}</b><span class="num muted">${a.cpu} % CPU · ${fmtGB(a.mem)}</span><button class="btn small danger" data-act="run" data-arg='${enc({ action: 'kill', args: a.pids, label: L('Terminer', 'End'), confirm: L(`Fermer « ${a.description || a.name} » ?`, `Close “${a.description || a.name}”?`) })}'>${L('Terminer', 'End')}</button></div>`).join('')}</div>` : ''}
  <div class="mt2">${findingsPanel(fs, L('Optimisations proposées', 'Suggested optimisations'), L('Les réglages sont déjà optimaux.', 'Settings are already optimal.'))}</div>`;
}

// ---------------- Page : Paramètres ----------------
function pSettings() {
  const s = S.settings;
  const h = head('settings', L('Paramètres', 'Settings'), L('Langue, accès à Claude et droits. Sans Claude, toutes les analyses locales (algorithme) fonctionnent quand même.', 'Language, Claude access and rights. Without Claude, every local analysis (algorithm) still works.'), { claude: false });
  if (!s) return h + loadingBlock(L('Chargement…', 'Loading…'));
  const act = { 'claude-code': L('✅ Actif : Claude Code (ton abonnement)', '✅ Active: Claude Code (your subscription)'), api: L('✅ Actif : clé API', '✅ Active: API key'), none: L('❌ Claude non configuré', '❌ Claude not set up') }[s.active];
  return h + `<div class="grid g2"><div class="stack"><div class="panel"><h2>${ic('sparkle')} ${L('Accès à Claude', 'Claude access')}</h2>
      <p style="margin-top:0"><b>${act}</b></p>
      <div class="cause" style="margin-bottom:12px"><b>${L('Option 1 — Abonnement Claude (pas de clé API)', 'Option 1 — Claude subscription (no API key)')}</b>
        <p class="muted" style="font-size:13px;line-height:1.55;margin:6px 0">${L('Avec un abonnement <b>Claude Pro (~20 €/mois)</b> ou Max, Claude Code est inclus. Installe-le une fois puis connecte-toi : Nova Care l’utilise directement, <b>sans clé API</b>. L’usage compte dans les limites de ton abonnement.', 'With a <b>Claude Pro (~$20/month)</b> or Max subscription, Claude Code is included. Install it once and sign in: Nova Care uses it directly, <b>no API key</b>. Usage counts toward your plan limits.')}</p>
        <div class="mono" style="background:#050810;padding:10px;border-radius:8px;font-size:12px">npm install -g @anthropic-ai/claude-code<br>claude   ${L('← une fois, pour se connecter', '← once, to sign in')}</div>
        <p style="margin:8px 0 0;font-size:13px">${s.cli ? L('✔ Claude Code détecté sur ce PC.', '✔ Claude Code found on this PC.') : L('✖ Claude Code non détecté.', '✖ Claude Code not found.')}</p></div>
      <div class="cause"><b>${L('Option 2 — Clé API (paiement à l’usage)', 'Option 2 — API key (pay as you go)')}</b>
        <p class="muted" style="font-size:13px;margin:6px 0">${s.hasKey ? (s.envKey ? L('✔ Clé trouvée (variable ANTHROPIC_API_KEY).', '✔ Key found (ANTHROPIC_API_KEY variable).') : L('✔ Clé enregistrée (chiffrée par Windows).', '✔ Key saved (encrypted by Windows).')) : L('Crée une clé sur console.anthropic.com.', 'Create a key at console.anthropic.com.')}</p>
        <div class="row"><input id="apiKey" class="input" type="password" placeholder="sk-ant-…" style="flex:1"><button class="btn primary" data-act="saveKey">${L('Enregistrer', 'Save')}</button>${s.hasKey && !s.envKey ? `<button class="btn danger" data-act="deleteKey">${L('Supprimer', 'Delete')}</button>` : ''}</div></div>
      <label class="muted" style="font-size:12px;display:block;margin-top:14px">${L('Utiliser', 'Use')}</label>
      <div class="row" style="margin:6px 0 12px"><select class="input" id="provider" style="flex:1">${[['auto', L('Automatique (clé API si présente, sinon Claude Code)', 'Automatic (API key if present, otherwise Claude Code)')], ['claude-code', L('Claude Code (abonnement)', 'Claude Code (subscription)')], ['api', L('Clé API', 'API key')]].map(([v, l]) => `<option value="${v}" ${s.provider === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <label class="muted" style="font-size:12px">${L('Modèle', 'Model')}</label>
      <div class="row" style="margin:6px 0 12px"><select class="input" id="model" style="flex:1">
        ${[['claude-opus-5-5', L('Claude Opus 5.5 — le plus fiable (recommandé)', 'Claude Opus 5.5 — most reliable (recommended)')], ['claude-sonnet-5-5', L('Claude Sonnet 5.5 — rapide, plus économique', 'Claude Sonnet 5.5 — fast, cheaper')], ['claude-haiku-5-5', L('Claude Haiku 5.5 — très économique', 'Claude Haiku 5.5 — very cheap')]].map(([v, l]) => `<option value="${v}" ${s.model === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <label class="muted" style="font-size:12px">${L('Profondeur de réflexion (clé API)', 'Thinking depth (API key)')}</label>
      <div class="row" style="margin:6px 0 14px"><select class="input" id="effort" style="flex:1">
        ${[['low', L('Rapide — économise les tokens (recommandé)', 'Fast — saves tokens (recommended)')], ['medium', L('Équilibrée', 'Balanced')], ['high', L('Approfondie — plus de tokens', 'Deep — more tokens')]].map(([v, l]) => `<option value="${v}" ${s.effort === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <button class="btn" data-act="saveModel">${L('Enregistrer', 'Save')}</button></div></div>
    <div class="stack">
    <div class="panel"><h2>🌐 ${L('Langue', 'Language')}</h2><p class="muted" style="font-size:13px;margin-top:0">${L('Aussi accessible via le drapeau en haut du menu.', 'Also available from the flag at the top of the menu.')}</p><button class="btn" data-act="toggleLang">${S.lang === 'fr' ? FLAG_UK + ' English' : FLAG_FR + ' Français'}</button></div>
    <div class="panel"><h2>${L('Économie de tokens', 'Token saving')}</h2><ul class="muted" style="line-height:1.7;font-size:13px;padding-left:18px;margin:0">
      <li>${L('L’<b>algorithme local</b> fait toujours le travail de base, gratuitement.', 'The <b>local algorithm</b> always does the base work, for free.')}</li>
      <li>${L('Claude n’est appelé que quand tu cliques <b>Vérifier avec Claude</b>.', 'Claude is only called when you click <b>Check with Claude</b>.')}</li>
      <li>${L('On lui envoie un <b>résumé compact</b> (pas les données brutes).', 'It receives a <b>compact summary</b> (not raw data).')}</li>
      <li>${L('Chaque résultat est <b>mis en cache 24 h</b>.', 'Each result is <b>cached for 24 h</b>.')}</li></ul>
      <div class="row mt"><button class="btn small" data-act="clearCache">${L('Vider le cache Claude', 'Clear Claude cache')}</button></div></div>
    <div class="panel"><h2>${L('Droits administrateur', 'Admin rights')}</h2><p class="muted" style="font-size:13px;margin-top:0">${L('Certaines infos (TPM, températures, santé SMART détaillée) ne sont lisibles qu’en mode administrateur.', 'Some info (TPM, temperatures, detailed SMART health) is only readable in admin mode.')}</p><button class="btn small" data-act="relaunchAdmin">${L('Relancer en administrateur', 'Restart as administrator')}</button></div>
    ${typeof aboutPanel === 'function' ? aboutPanel() : ''}
    ${typeof alertPanel === 'function' ? alertPanel() : ''}
    <div class="panel"><h2>${ic('folder')} ${L('Archives', 'Archive')}</h2><p class="muted" style="font-size:13px;line-height:1.5;margin-top:0">${L('Chaque analyse de Claude consomme des tokens : garde-la pour la relire plus tard sans repayer.', 'Each Claude analysis uses tokens: keep it to read it again later without paying twice.')}</p>
      <label class="toggle"><input type="checkbox" id="autoArchive" ${localStorage.getItem('autoArchive') === '1' ? 'checked' : ''}> ${L('Archiver automatiquement chaque nouvelle analyse de Claude', 'Automatically archive every new Claude analysis')}</label>
      <div class="row mt"><button class="btn small" data-act="goto" data-arg='"archive"'>${ic('folder')} ${L('Ouvrir les Archives', 'Open the Archive')}</button></div></div>
    <div class="panel"><h2>${L('Aide', 'Help')}</h2><div class="row" style="flex-wrap:wrap"><button class="btn small" data-act="showWelcome">${L('Revoir l’écran d’accueil', 'Show the welcome screen again')}</button><button class="btn small" data-act="resetGuides">${L('Réafficher les bulles d’aide', 'Show help tips again')}</button></div></div></div></div>`;
}

// ---------------- Tutos & Claude ----------------
async function openTuto(id, extra) {
  openDrawer(`<h3>${L('Chargement…', 'Loading…')}</h3>`, '<div class="loading"><div class="scanner"></div></div>');
  try {
    const t = await nova.tutorial(id, extra);
    if (!t) throw new Error(L('Tuto introuvable', 'Tutorial not found'));
    openDrawer(`<div class="muted" style="font-size:12px;letter-spacing:1px;text-transform:uppercase">Tuto · ${L('risque', 'risk')} : ${esc(t.risk)}</div><h3>${esc(t.title)}</h3>`,
      `<p style="line-height:1.6;color:#c6d4ea">${esc(t.intro)}</p><h4 style="margin:18px 0 10px">${L('Le schéma', 'The diagram')}</h4>${flow(t.schema)}
       <h4 style="margin:22px 0 0">${L('Étape par étape', 'Step by step')}</h4><div class="step-list">${t.steps.map(s => `<div class="step-item"><div><h4>${esc(s.title)}</h4><p>${esc(s.text)}</p>
       ${s.link || s.action ? `<div class="row">${s.link ? `<button class="btn small" data-act="run" data-arg='${enc({ action: 'open', args: s.link, label: 'Open' })}'>${ic('link')} ${L('Ouvrir', 'Open')}</button>` : ''}${s.action ? `<button class="btn small primary" data-act="run" data-arg='${enc({ ...s.action, label: L('Lancer', 'Run'), confirm: L('Lancer cette action ? (une fenêtre Windows va s’ouvrir)', 'Run this action? (a Windows window will open)') })}'>${ic('play')} ${L('Lancer', 'Run')}</button>` : ''}</div>` : ''}</div></div>`).join('')}</div>`);
  } catch (e) { openDrawer(`<h3>${L('Erreur', 'Error')}</h3>`, `<p>${esc(e.message)}</p>`); }
}

function claudePayload(page) {
  const d = S.data;
  const strip = fs => (fs || []).map(f => ({ s: f.severity, t: f.title, d: f.detail, c: f.target }));
  switch (page) {
    case 'hardware': { const h = d.hardware?.data; if (!h) return null; return { constats: strip(d.hardware.findings), cpu: { nom: h.cpu?.Name, charge: h.cpuLoad }, gpus: h.gpus.map(g => ({ nom: g.Name, pilote: g.DriverVersion, date: g.DriverDate, vramGo: g.vramBytes ? +(g.vramBytes / GB).toFixed(1) : null })), ram: { totalGo: d.hardware.ctx.ramTotalGB, libreGo: +(h.ram.freeKB / 1024 ** 2).toFixed(1), type: d.hardware.ctx.ramType, barrettes: h.ram.modules.map(m => `${(m.Capacity / GB).toFixed(0)}GB@${m.ConfiguredClockSpeed || m.Speed}/${m.Speed}MHz`) }, disques: h.disks.map(k => ({ n: k.Name, t: k.MediaType, bus: k.BusType, sante: k.Health, temp: k.Temp, usure: k.Wear, systeme: k.Name === h.systemDisk })), volumes: h.volumes.map(v => `${v.DriveLetter}: ${(v.SizeRemaining / GB).toFixed(0)}/${(v.Size / GB).toFixed(0)} GB free`), temperatures: h.temps, batterie: h.battery, bios: h.bios, portable: d.hardware.ctx.isLaptop }; }
    case 'apps': { const a = d.apps?.data; if (!a) return null; const top = [...a.apps].sort((x, y) => (y.cpu * 50 + y.mem / 1e8) - (x.cpu * 50 + x.mem / 1e8)).slice(0, 25); return { constats: strip(d.apps.findings.filter(f => f.severity !== 'info')), top_logiciels: top.map(x => ({ n: x.name, desc: x.description, cat: x.category, plan: x.plan, cpu: x.cpu, ramMo: Math.round(x.mem / 1048576), editeur: x.company, nb: x.count })), demarrage: a.startup.filter(s => s.enabled).map(s => `${s.Name}: ${(s.Command || '').slice(0, 90)}`), services_tiers_actifs: a.services.filter(s => s.State === 'Running').map(s => s.DisplayName).slice(0, 30) }; }
    case 'updates': { const u = d.updates; if (!u?.data) return null; return { os: u.data.os, derniers_correctifs: u.data.hotfixes.slice(0, 3), windows_update: u.wu?.updates?.map(x => x.title), logiciels: u.winget?.items?.map(i => `${i.name} ${i.version}→${i.available}`), pilotes_anciens: u.data.drivers.filter(x => ageDays(x.Date) > 365).map(x => `${x.DeviceName} (${x.DriverProviderName}) ${x.Date}`).slice(0, 20), constats: strip(u.findings) }; }
    case 'security': { const s = d.security?.data; if (!s) return null; return { defender: s.defender, service_defender: s.defenderService, antivirus: s.av, parefeu: s.firewall, menaces: groupThreats(s.threats).map(g => `${g.name} ×${g.count} (${g.handled ? 'traitée' : 'ACTIVE'}${g.recurring ? ', revient' : ''}, dernière ${g.last})`), suspects: s.suspicious, persistance_suspecte: (s.persistence || []).map(p => `${p.kind} ${p.name}: ${p.why} — ${(p.decoded || p.cmd).slice(0, 160)}`), uac: s.uac, dernier_scan: S.scan.result ? { menaces: S.scan.result.threatsFound, fin: S.scan.result.output?.slice(-500) } : null, constats: strip(d.security.findings) }; }
    case 'crash': { const r = S.crash.report; if (!r) return null; return { ecrans_bleus_detail: S.crash.target === '__system__' ? dumpsSummary() : undefined, cible: r.target, jours: r.days, compteurs: r.counts, causes_algo: r.causes.map(c => ({ cause: c.title, confiance: c.confidence, indices: c.evidence })), modules: r.groups.map(g => ({ module: g.module, code: g.code, nb: g.count, version_app: g.appVersion })), chronologie: r.timeline.slice(0, 30).map(e => `${e.time} ${e.kind} ${e.app || ''} ${e.module || ''} ${e.code || ''} ${e.app ? '' : (e.message || '').slice(0, 90)}`) }; }
    case 'profile': { const p = d.profile; if (!p?.data) return null; return { os: p.data.os, machine: p.data.machine, materiel: p.ctx, disques: p.hardware.disks.map(k => `${k.Name} ${k.MediaType} ${k.BusType} ${(k.Size / GB).toFixed(0)}GB`), win11: p.win11.checks.map(c => `${c.label}: ${c.ok}`) }; }
    case 'boost': { const p = d.profile; if (!p?.data) return null; return { plan_alimentation: p.data.powerPlanName, temp_go: +(((p.data.tempBytes || 0) + (p.data.winTempBytes || 0)) / GB).toFixed(1), mode_jeu: p.data.gameMode, hags: p.data.hags, constats: strip(p.findings), arriere_plan: (d.apps?.data?.apps || []).filter(a => a.plan === 'arriere' && a.category !== 'system').sort((a, b) => b.cpu - a.cpu).slice(0, 12).map(a => `${a.name} ${a.cpu}% ${Math.round(a.mem / 1048576)}MB`) }; }
  }
  return null;
}

async function askClaude(page, force = false) {
  const payload = claudePayload(page);
  if (!payload) return toast(L('Lance d’abord l’analyse de cette page (bouton « Analyser »).', 'Run this page’s analysis first (“Analyse” button).'), 'err');
  S.claudeLoading[page] = true; render();
  try { S.claude[page] = await nova.claudeAnalyze(page, payload, { force }); autoArchiveClaude(page); }
  catch (e) { S.claude[page] = { error: e.message }; }
  finally { S.claudeLoading[page] = false; render(); }
}

// ---------------- Actions ----------------
async function runAction(a) {
  if (a.confirm && !(await confirmBox(a.label || L('Confirmer', 'Confirm'), a.confirm))) return;
  try {
    const r = await nova.action(a.action, a.args);
    toast(typeof r === 'string' ? r.charAt(0).toUpperCase() + r.slice(1) : L('Fait', 'Done'), 'ok');
    if (a.action === 'kill' || a.action === 'remove-startup-leftovers') setTimeout(loadApps, 900);
    if (a.action === 'remove-persistence') setTimeout(loadSecurity, 500);
    if (a.action === 'clean-temp' || a.action === 'powerplan') setTimeout(loadProfile, 500);
  } catch (e) { toast(e.message, 'err'); }
}

async function startScan({ type, path }) {
  if (S.scan.running) return toast(L('Une analyse est déjà en cours', 'A scan is already running'), 'err');
  if (S.page !== 'security') go('security');
  const names = { quick: L('Analyse rapide', 'Quick scan'), full: L('Analyse complète', 'Full scan'), custom: L('Analyse ciblée', 'Custom scan'), signatures: L('Mise à jour des signatures', 'Signature update') };
  Object.assign(S.scan, { running: true, lines: [`▶ ${names[type]} ${L('démarrée', 'started')} — ${new Date().toLocaleTimeString(loc())}`], result: null, type });
  render();
  try {
    const r = await nova.scanStart(type, path);
    if (r?.canceled) { S.scan.running = false; S.scan.lines = []; render(); return; }
    S.scan.result = r;
    S.scan.lines.push(r.code === 0 ? L('✔ Terminé : aucune menace.', '✔ Done: no threat.') : r.threatsFound ? L('⚠ Menace(s) détectée(s) : voir Sécurité Windows → Historique de protection.', '⚠ Threat(s) detected: see Windows Security → Protection history.') : L(`■ Terminé (code ${r.code}). Si Defender est désactivé, réactive-le d’abord.`, `■ Finished (code ${r.code}). If Defender is off, turn it back on first.`));
    toast(r.threatsFound ? L('Menace(s) détectée(s) !', 'Threat(s) detected!') : L('Analyse terminée', 'Scan finished'), r.threatsFound ? 'err' : 'ok');
    loadSecurity();
  } catch (e) { S.scan.lines.push('✖ ' + e.message); toast(e.message, 'err'); }
  S.scan.running = false; render();
}
nova.onScanLine(l => {
  S.scan.lines.push(l); if (S.scan.lines.length > 400) S.scan.lines.shift();
  const c = $('#scanConsole');
  if (c && S.page === 'security') { c.textContent = S.scan.lines.join('\n'); c.scrollTop = c.scrollHeight; }
});

async function loadCrashTargets() {
  S.crash.loadingTargets = true; render();
  try { S.crash.targets = (await nova.crashes(S.crash.days)).targets; }
  catch (e) { toast(e.message, 'err'); S.crash.targets = { fromCrashes: [], installed: [] }; }
  S.crash.loadingTargets = false; render();
}

async function crashDiagnose(target) {
  Object.assign(S.crash, { step: 2, target, report: null }); S.claude.crash = null; render();
  try { S.crash.report = await nova.crashDiagnose(target); }
  catch (e) { S.crash.report = { error: e.message }; }
  S.crash.step = 3; render();
  if (target === '__system__' && !S.dumpsLoading) loadDumps();
}

function crashReportText() {
  const r = S.crash.report; if (!r) return '';
  return [`${L('RAPPORT DE CRASH', 'CRASH REPORT')} — ${r.target} (${r.days} ${L('jours', 'days')})`, r.summary, '',
    `${L('Plantages', 'Crashes')}: ${r.counts.crashes} | ${L('Gels', 'Freezes')}: ${r.counts.hangs} | ${L('Écrans bleus', 'Blue screens')}: ${r.counts.bsod} | ${L('Redémarrages brutaux', 'Sudden restarts')}: ${r.counts.powerLoss} | ${L('Plantages GPU', 'GPU crashes')}: ${r.counts.gpuResets}`, '',
    L('CAUSES PROBABLES', 'LIKELY CAUSES'), ...r.causes.map(c => `- ${c.title} (${c.confidence} %)\n${c.evidence.map(e => '    • ' + e).join('\n')}`), '',
    L('MODULES FAUTIFS', 'FAULTING MODULES'), ...r.groups.map(g => `- ${g.module} ${g.code || ''} ×${g.count}`)].join('\n');
}

// ---------------- Tiroir, toasts, modale ----------------
function openDrawer(title, body) { $('#drawerTitle').innerHTML = title; $('#drawerBody').innerHTML = body; $('#drawer').classList.add('open'); $('#drawerBg').classList.add('open'); }
function closeDrawer() { $('#drawer').classList.remove('open'); $('#drawerBg').classList.remove('open'); }
$('#drawerClose').onclick = closeDrawer; $('#drawerBg').onclick = closeDrawer;
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeDrawer(); });

function toast(msg, kind = '') {
  const t = document.createElement('div'); t.className = 'toast ' + kind;
  t.innerHTML = `<span>${kind === 'err' ? '⚠️' : kind === 'ok' ? '✅' : 'ℹ️'}</span><span>${esc(msg)}</span>`;
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), 4500);
}

function confirmBox(title, text) {
  return new Promise(res => {
    const bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal"><h3>${esc(title)}</h3><p>${esc(text)}</p><div class="row"><button class="btn" data-r="0">${L('Annuler', 'Cancel')}</button><button class="btn primary" data-r="1">${L('Confirmer', 'Confirm')}</button></div></div>`;
    bg.onclick = e => { const r = e.target.closest('[data-r]'); if (r || e.target === bg) { bg.remove(); res(r?.dataset.r === '1'); } };
    document.body.appendChild(bg);
  });
}

// ---------------- Délégation des clics ----------------
const ACT = {
  goto: p => go(p), fullScan, loadHardware, loadApps, loadUpdates, loadSecurity, loadProfile, toggleLang,
  claude: p => askClaude(p), claudeForce: p => askClaude(p, true),
  tuto: a => openTuto(a.id, a.extra), run: a => runAction(a),
  hideGuide: id => { localStorage.setItem('guide-' + id, '1'); render(); },
  resetGuides: () => { Object.keys(localStorage).filter(k => k.startsWith('guide-')).forEach(k => localStorage.removeItem(k)); toast(L('Bulles d’aide réactivées', 'Help tips enabled again'), 'ok'); },
  hwFilter: v => { S.hw.problems = v; render(); },
  appsTab: t => { S.apps.tab = t; S.apps.cat = 'all'; S.apps.open = null; render(); },
  gotoStartup: () => { S.apps.tab = 'demarrage'; S.apps.cat = 'all'; S.apps.open = null; go('apps'); },
  appsCat: c => { S.apps.cat = c; render(); },
  appsSort: s => { S.apps.sort = s; render(); },
  appsProblems: () => { S.apps.problems = !S.apps.problems; render(); },
  appsOpen: n => { S.apps.open = S.apps.open === n ? null : n; render(); },
  updOld: () => { S.upd.oldOnly = !S.upd.oldOnly; render(); },
  wuSearch: async () => {
    S.upd.wuLoading = true; render();
    try { const r = await nova.wuSearch(); Object.assign(S.data.updates, { wu: r.wu, findings: r.findings }); toast(L(`${r.wu.count} mise(s) à jour Windows trouvée(s)`, `${r.wu.count} Windows update(s) found`), 'ok'); }
    catch (e) { toast(e.message, 'err'); }
    S.upd.wuLoading = false; dataChanged('updates'); render();
  },
  scanStart: a => startScan(a), scanCancel: async () => { await nova.scanCancel(); S.scan.lines.push(L('■ Analyse arrêtée.', '■ Scan stopped.')); },
  crashDays: n => { S.crash.days = n; S.crash.targets = null; loadCrashTargets(); },
  crashDiag: t => crashDiagnose(t),
  crashBack: () => { S.crash.step = 1; render(); },
  crashCopy: async () => { await navigator.clipboard.writeText(crashReportText()); toast(L('Rapport copié dans le presse-papiers', 'Report copied to clipboard'), 'ok'); },
  saveKey: async () => { const k = $('#apiKey').value.trim(); if (!k) return; try { S.settings = await nova.claudeSave({ apiKey: k }); toast(L('Clé enregistrée (chiffrée)', 'Key saved (encrypted)'), 'ok'); render(); } catch (e) { toast(e.message, 'err'); } },
  deleteKey: async () => { S.settings = await nova.claudeSave({ apiKey: '' }); toast(L('Clé supprimée', 'Key deleted'), 'ok'); render(); },
  saveModel: async () => { S.settings = await nova.claudeSave({ model: $('#model').value, effort: $('#effort').value, provider: $('#provider').value }); toast(L('Réglages enregistrés', 'Settings saved'), 'ok'); render(); },
  clearCache: async () => { await nova.claudeClearCache(); toast(L('Cache vidé', 'Cache cleared'), 'ok'); },
  relaunchAdmin: async () => { if (await confirmBox(L('Mode administrateur', 'Admin mode'), L('L’application va se relancer avec les droits administrateur (Windows va demander la confirmation).', 'The app will restart with admin rights (Windows will ask for confirmation).'))) nova.action('relaunch-admin'); },
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  if (el.tagName === 'TR' && e.target.closest('button')) return; // bouton dans une ligne cliquable
  const fn = ACT[el.dataset.act];
  if (!fn) return;
  let arg; try { arg = el.dataset.arg !== undefined ? JSON.parse(el.dataset.arg) : undefined; } catch { arg = el.dataset.arg; }
  fn(arg);
});
// Recherche (sans perdre le focus)
document.addEventListener('input', e => {
  if (e.target.id === 'appsQ' || e.target.id === 'crashQ') {
    const id = e.target.id, pos = e.target.selectionStart;
    if (id === 'appsQ') S.apps.q = e.target.value; else S.crash.q = e.target.value;
    render();
    const n = document.getElementById(id); n.focus(); n.setSelectionRange(pos, pos);
  }
});

async function loadSettings() { try { S.settings = await nova.claudeSettings(); } catch (e) { toast(e.message, 'err'); } render(); }

(async function init() {
  // Attendre que tous les scripts (archive.js, welcome.js…) soient chargés avant le premier affichage
  if (document.readyState === 'loading') await new Promise(r => document.addEventListener('DOMContentLoaded', r, { once: true }));
  S.meta = await nova.meta();
  // La langue choisie dans l'interface est la référence ; on aligne le processus principal
  if (!S.lang) S.lang = S.meta.lang || 'fr';
  else if (S.meta.lang !== S.lang) { const r = await nova.setLang(S.lang); S.meta.categories = r.categories; }
  const start = location.hash.slice(1);
  go(PAGES().some(p => p.id === start) ? start : 'dashboard');
  window.afterInit?.();
})();
