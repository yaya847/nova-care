/* Nova Care — Archives & export des analyses (Claude, rapports de crash, bilans complets).
   « Exporter » ouvre une petite fenêtre : ranger l'analyse dans la page Archives, l'enregistrer
   dans un dossier (PDF, page web ou texte), ou les deux. */
S.arch = { list: null, loading: false, q: '', kind: 'all', open: null };

const KIND = () => ({
  claude: { label: L('Analyse Claude', 'Claude analysis'), icon: 'sparkle', cls: 'k-claude' },
  crash: { label: L('Rapport de crash', 'Crash report'), icon: 'crash', cls: 'k-crash' },
  bilan: { label: L('Bilan complet', 'Full report'), icon: 'dashboard', cls: 'k-bilan' },
});
const ETAT = () => ({ bon: ['ok', L('bon', 'good')], moyen: ['warning', L('moyen', 'fair')], critique: ['critical', L('critique', 'critical')] });
const GRAV = { critique: 'critical', attention: 'warning', info: 'info' };

// ---------------- Construction des analyses à archiver ----------------
function pcInfo() {
  const p = S.data.profile?.data, c = S.data.profile?.ctx || S.data.hardware?.ctx;
  const o = {
    os: p?.os?.caption ? `${p.os.caption.replace('Microsoft ', '')} ${p.os.displayVersion || ''}`.trim() : null,
    machine: p?.machine ? `${p.machine.manufacturer || ''} ${p.machine.model || ''}`.trim() : null,
    cpu: c?.cpuName || null, gpu: c?.gpuName || null,
    ram: c?.ramTotalGB ? `${c.ramTotalGB} ${unitGB()} ${c.ramType || ''}`.trim() : null,
  };
  return Object.values(o).some(Boolean) ? o : null;
}

function pageLabel(page) {
  if (page === '__insp') return L('Inspecteur', 'Inspector');
  return PAGES().find(p => p.id === page)?.label || page;
}

function claudeEntry(page) {
  const r = S.claude[page];
  if (!r || r.error) return null;
  const cible = page === '__insp' ? r.points?.[0]?.cible : null;
  return {
    kind: 'claude', page: page === '__insp' ? 'profile' : page, lang: S.lang,
    title: `${pageLabel(page)}${cible ? ' · ' + cible : ''}`, pc: pcInfo(),
    claude: { resume: r.resume, etat: r.etat, points: r.points, conseil_final: r.conseil_final, model: r.model, provider: r.provider, usage: r.usage },
    ref: r,
  };
}

function crashEntry() {
  const r = S.crash.report;
  if (!r || r.error) return null;
  const K = window.CRASH_KINDS || {};
  const c = S.claude.crash && !S.claude.crash.error ? S.claude.crash : null;
  return {
    kind: 'crash', page: 'crash', lang: S.lang, title: String(r.target), pc: pcInfo(),
    bsod: S.crash.target === '__system__' && S.dumps && !S.dumps.error ? { insights: S.dumps.insights || [], problems: S.dumps.problems || [], events: (S.dumps.events || []).map(e => ({ time: e.time, code: e.code, params: e.params, explain: e.explain })), files: (S.dumps.files || []).map(f => ({ time: f.time, name: f.name, code: f.header?.code, analysis: f.analysis ? { image: f.analysis.image || f.analysis.module, who: f.analysis.driver?.who, bucket: f.analysis.bucket } : null })) } : null,
    crash: {
      target: r.target, days: r.days, summary: r.summary, severity: r.severity, counts: r.counts,
      causes: (r.causes || []).slice(0, 6).map(x => ({ title: x.title, confidence: x.confidence, evidence: x.evidence })),
      groups: (r.groups || []).map(g => ({ module: g.module, code: g.code, codeText: g.codeText, count: g.count })),
      timeline: (r.timeline || []).slice(0, 40).map(e => ({ time: e.time, kind: K[e.kind] || e.kind, app: e.app, module: e.module, code: e.code })),
    },
    claude: c ? { resume: c.resume, etat: c.etat, points: c.points, conseil_final: c.conseil_final, model: c.model, provider: c.provider, usage: c.usage } : null,
    ref: r,
  };
}

function bilanEntry() {
  const keys = ['hardware', 'apps', 'updates', 'security', 'profile'];
  if (!keys.some(k => S.data[k] && !S.data[k].error)) return null;
  const seen = new Set();
  const all = keys.flatMap(k => S.data[k]?.findings || []).filter(f => { const id = `${f.title}|${f.target || ''}`; if (seen.has(id)) return false; seen.add(id); return true; });
  const n = s => all.filter(f => f.severity === s).length;
  const score = Math.max(0, Math.round(100 - Math.min(60, n('critical') * 10) - Math.min(30, n('warning') * 3) - Math.min(10, n('info') * 0.5)));
  return {
    kind: 'bilan', page: 'dashboard', lang: S.lang, title: L('Bilan de santé du PC', 'PC health report'), pc: pcInfo(),
    bilan: { score, findings: [...all].sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]).map(f => ({ severity: f.severity, title: f.title, detail: f.detail, target: f.target })) },
  };
}

// ---------------- Fenêtre « Exporter » ----------------
function exportDialog(title, { archived = false, folderOnly = false } = {}) {
  return new Promise(res => {
    const st = { archive: !archived && !folderOnly, folder: archived || folderOnly, format: localStorage.getItem('exportFormat') || 'pdf' };
    const bg = document.createElement('div'); bg.className = 'modal-bg';
    const draw = () => {
      const card = (key, icon, name, text, disabled) => `<button class="exp-card ${st[key] ? 'on' : ''}" data-k="${key}" ${disabled ? 'disabled' : ''}>
        <span class="exp-check">${st[key] ? '✓' : ''}</span>${ic(icon)}<b>${name}</b><small>${text}</small></button>`;
      const fmt = (id, name, hint) => `<button class="chip ${st.format === id ? 'on' : ''}" data-f="${id}" title="${esc(hint)}">${name}</button>`;
      bg.innerHTML = `<div class="modal export-modal"><h3>${ic('download')} ${L('Exporter l’analyse', 'Export the analysis')}</h3>
        <p class="exp-title">${esc(title)}</p>
        ${folderOnly ? '' : `<p style="margin:4px 0 12px">${L('Où veux-tu la garder ? Tu peux cocher les deux.', 'Where do you want to keep it? You can tick both.')}</p>
        <div class="exp-choices">
          ${card('archive', 'folder', L('Page Archives', 'Archive page'), archived ? L('Déjà rangée dans les Archives.', 'Already in the Archive.') : L('Rangée dans Nova Care : tu la relis quand tu veux, sans repayer de tokens.', 'Kept inside Nova Care: read it again anytime, no tokens spent.'), archived)}
          ${card('folder', 'download', L('Dans un dossier', 'To a folder'), L('Un fichier sur ton PC, à garder, imprimer ou envoyer à quelqu’un.', 'A file on your PC to keep, print or send to someone.'))}
        </div>`}
        <div class="exp-formats ${st.folder ? '' : 'hide'}"><span class="muted">${L('Format du fichier', 'File format')} :</span>
          ${fmt('pdf', L('PDF (recommandé)', 'PDF (recommended)'), L('S’ouvre partout, facile à imprimer ou envoyer', 'Opens anywhere, easy to print or send'))}
          ${fmt('html', L('Page web', 'Web page'), L('S’ouvre dans le navigateur', 'Opens in the browser'))}
          ${fmt('txt', L('Texte', 'Text'), L('Texte simple, à coller dans un forum ou un e-mail', 'Plain text to paste in a forum or e-mail'))}</div>
        <div class="row"><button class="btn" data-r="0">${L('Annuler', 'Cancel')}</button>
          <button class="btn primary" data-r="1" ${st.archive || st.folder ? '' : 'disabled'}>${ic('download')} ${L('Exporter', 'Export')}</button></div></div>`;
    };
    draw();
    bg.onclick = e => {
      const k = e.target.closest('[data-k]'), f = e.target.closest('[data-f]'), r = e.target.closest('[data-r]');
      if (k && !k.disabled) { st[k.dataset.k] = !st[k.dataset.k]; return draw(); }
      if (f) { st.format = f.dataset.f; localStorage.setItem('exportFormat', st.format); return draw(); }
      if ((r && !r.disabled) || e.target === bg) {
        bg.remove(); document.removeEventListener('keydown', esc_);
        res(r?.dataset.r === '1' ? { archive: st.archive && !archived, folder: st.folder, format: st.format } : null);
      }
    };
    const esc_ = e => { if (e.key === 'Escape') { bg.remove(); document.removeEventListener('keydown', esc_); res(null); } };
    document.addEventListener('keydown', esc_);
    document.body.appendChild(bg);
  });
}

async function saveToArchive(entry, { silent = false } = {}) {
  const { ref, ...data } = entry;
  const it = await nova.archiveSave(data);
  if (ref) { ref.archivedId = it.id; ref.archivedAt = it.at; }
  if (S.arch.list) S.arch.list.unshift(it);
  else S.arch.count = (S.arch.count || 0) + 1;
  if (!silent) toastLinks(L('Analyse rangée dans les Archives', 'Analysis saved to the Archive'), [[L('Voir', 'View'), () => openArchived(it.id)]]);
  render();
  return it;
}

async function exportToFolder(entry, format) {
  const d = new Date(entry.at || Date.now()), p2 = n => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}h${p2(d.getMinutes())}`;
  const name = `Nova Care - ${entry.title} - ${stamp}`;
  const r = await nova.exportFile({ name, format, html: format === 'txt' ? '' : reportHTML(entry), text: format === 'txt' ? reportText(entry) : '' });
  if (r.canceled) return;
  toastLinks(L('Fichier enregistré', 'File saved'), [[L('Ouvrir', 'Open'), () => nova.openExported(r.path).catch(e => toast(e.message, 'err'))], [L('Voir le dossier', 'Show folder'), () => nova.openExported(r.path, true)]]);
}

async function exportFlow(entry) {
  if (!entry) return toast(L('Rien à exporter pour l’instant.', 'Nothing to export yet.'), 'err');
  const already = entry.ref?.archivedId;
  const ch = await exportDialog(entry.title, { archived: !!already });
  if (!ch) return;
  try {
    if (ch.archive) await saveToArchive(entry);
    if (ch.folder) await exportToFolder(entry, ch.format);
  } catch (e) { toast(e.message, 'err'); }
}

// Option « archiver automatiquement » (Paramètres) : appelée après chaque nouvelle réponse de Claude
function autoArchiveClaude(page) {
  const r = S.claude[page];
  if (localStorage.getItem('autoArchive') !== '1' || !r || r.error || r.cached || r.archivedId) return;
  const e = claudeEntry(page);
  if (e) saveToArchive(e, { silent: true }).then(() => toast(L('Analyse archivée automatiquement', 'Analysis archived automatically'), 'ok')).catch(() => {});
}

function toastLinks(msg, links) {
  const t = document.createElement('div'); t.className = 'toast ok';
  t.innerHTML = `<span>✅</span><span>${esc(msg)}</span>`;
  for (const [label, fn] of links) {
    const b = document.createElement('button'); b.className = 'toast-link'; b.textContent = label;
    b.onclick = () => { fn(); t.remove(); }; t.appendChild(b);
  }
  $('#toasts').appendChild(t); setTimeout(() => t.remove(), 9000);
}

// ---------------- Page Archives ----------------
async function loadArchives() {
  if (S.arch.loading) return;
  S.arch.loading = true; if (S.page === 'archive') render();
  try { S.arch.list = await nova.archiveList(); }
  catch (e) { toast(e.message, 'err'); S.arch.list = S.arch.list || []; }
  S.arch.loading = false; render();
}

function openArchived(id) { S.arch.open = id; go('archive'); }

function dayLabel(iso) {
  const d = new Date(iso), t = new Date(); t.setHours(0, 0, 0, 0);
  const diff = Math.floor((t - new Date(d).setHours(0, 0, 0, 0)) / 864e5);
  if (diff <= 0) return L('Aujourd’hui', 'Today');
  if (diff === 1) return L('Hier', 'Yesterday');
  return d.toLocaleDateString(loc(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function entryExcerpt(e) {
  const t = e.claude?.resume || e.crash?.summary || (e.bilan ? L(`Score santé ${e.bilan.score}/100 · ${e.bilan.findings.length} constat(s)`, `Health score ${e.bilan.score}/100 · ${e.bilan.findings.length} finding(s)`) : '');
  return t.length > 190 ? t.slice(0, 190) + '…' : t;
}

function entryBadge(e) {
  if (e.claude?.etat) { const [cls, txt] = ETAT()[e.claude.etat] || ['info', e.claude.etat]; return `<span class="sev ${cls}">${esc(txt)}</span>`; }
  if (e.bilan) { const s = e.bilan.score; return `<span class="sev ${s >= 80 ? 'ok' : s >= 55 ? 'warning' : 'critical'}">${s}/100</span>`; }
  if (e.crash) return `<span class="sev ${e.crash.severity === 'ok' ? 'ok' : e.crash.severity || 'info'}">${e.crash.severity === 'ok' ? L('Stable', 'Stable') : sevLabel(e.crash.severity)}</span>`;
  return '';
}

function pArchive() {
  const h = head('archive', L('Archives', 'Archive'), L('Toutes les analyses que tu as gardées : avis de Claude, rapports de crash et bilans complets. Clique sur une analyse pour la relire, l’exporter ou la supprimer.', 'Every analysis you kept: Claude reviews, crash reports and full reports. Click one to read it again, export or delete it.'), { claude: false });
  const list = S.arch.list;
  if (!list) return h + loadingBlock(L('Lecture des archives…', 'Reading the archive…'));
  if (S.arch.open) {
    const e = list.find(x => x.id === S.arch.open);
    if (e) return h + archiveDetail(e, list);
    S.arch.open = null;
  }
  const K = KIND();
  if (!list.length) return h + `<div class="panel"><div class="empty"><div style="font-size:40px">🗂️</div><h3>${L('Aucune analyse archivée', 'No archived analysis yet')}</h3>
    <p class="muted" style="max-width:560px;margin:0 auto 16px;line-height:1.6">${L('Après une analyse de Claude, un rapport de crash ou l’analyse complète, clique sur <b>Exporter</b> puis choisis <b>Page Archives</b>. Elle apparaîtra ici, même après avoir fermé Nova Care.', 'After a Claude analysis, a crash report or the full scan, click <b>Export</b> and choose <b>Archive page</b>. It will show up here, even after closing Nova Care.')}</p>
    <button class="btn primary" data-act="goto" data-arg='"dashboard"'>${ic('scan')} ${L('Aller au tableau de bord', 'Go to the dashboard')}</button></div></div>`;

  const q = S.arch.q.trim().toLowerCase();
  const shown = list.filter(e => (S.arch.kind === 'all' || e.kind === S.arch.kind)
    && (!q || [e.title, entryExcerpt(e), pageLabel(e.page), e.note].join(' ').toLowerCase().includes(q)));
  const chip = (k, label) => { const n = k === 'all' ? list.length : list.filter(e => e.kind === k).length; return n || k === 'all' ? `<button class="chip ${S.arch.kind === k ? 'on' : ''}" data-act="archKind" data-arg='${enc(k)}'>${label} <span class="dim">${n}</span></button>` : ''; };
  let day = '', html = '';
  for (const e of shown) {
    const d = dayLabel(e.at);
    if (d !== day) { day = d; html += `<div class="arch-day">${esc(d)}</div>`; }
    const k = K[e.kind] || K.claude;
    html += `<button class="arch-card" data-act="archOpen" data-arg='${enc(e.id)}'>
      <span class="arch-icon ${k.cls}">${ic(k.icon)}</span>
      <span class="arch-main"><span class="arch-top"><b>${esc(e.title)}</b>${entryBadge(e)}</span>
        <span class="arch-meta">${esc(k.label)} · ${esc(pageLabel(e.page))} · ${new Date(e.at).toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' })}${e.claude?.points?.length ? ` · ${e.claude.points.length} ${L('point(s)', 'point(s)')}` : ''}</span>
        <span class="arch-ex">${esc(entryExcerpt(e))}</span></span>
      <span class="arch-go">${ic('arrow')}</span></button>`;
  }
  return h + `<div class="row" style="margin-bottom:12px;gap:10px;flex-wrap:wrap">
      <div class="search" style="flex:1;min-width:240px">${ic('search')}<input id="archQ" placeholder="${L('Rechercher dans les archives…', 'Search the archive…')}" value="${esc(S.arch.q)}"></div>
      ${chip('all', L('Tout', 'All'))}${chip('claude', '✨ Claude')}${chip('crash', L('⚡ Crashs', '⚡ Crashes'))}${chip('bilan', L('📊 Bilans', '📊 Reports'))}</div>
    <div class="panel">${html || `<div class="empty">${L('Aucun résultat pour cette recherche.', 'No result for this search.')}</div>`}</div>`;
}

function archiveDetail(e, list) {
  const K = KIND(), k = K[e.kind] || K.claude;
  let delta = '';
  if (e.bilan) {
    const prev = list.slice(list.indexOf(e) + 1).find(x => x.kind === 'bilan');
    if (prev) { const d = e.bilan.score - prev.bilan.score; delta = `<span class="sev ${d > 0 ? 'ok' : d < 0 ? 'critical' : 'info'}">${d > 0 ? '▲ +' : d < 0 ? '▼ ' : '= '}${d} ${L('depuis le', 'since')} ${new Date(prev.at).toLocaleDateString(loc())}</span>`; }
  }
  const back = PAGES().some(p => p.id === e.page) && e.page !== 'dashboard' ? `<button class="btn small" data-act="goto" data-arg='${enc(e.page)}'>${L('Page d’origine', 'Original page')} : ${esc(pageLabel(e.page))}</button>` : '';
  return `<div class="row" style="margin-bottom:14px;flex-wrap:wrap"><button class="btn small" data-act="archBack">← ${L('Toutes les archives', 'All archives')}</button><span class="spacer"></span>${back}
      <button class="btn small primary" data-act="archExport" data-arg='${enc(e.id)}'>${ic('download')} ${L('Exporter dans un dossier', 'Export to a folder')}</button>
      <button class="btn small danger" data-act="archDelete" data-arg='${enc(e.id)}'>${ic('trash')} ${L('Supprimer', 'Delete')}</button></div>
    <div class="panel arch-head"><span class="arch-icon big ${k.cls}">${ic(k.icon)}</span><div style="flex:1;min-width:0">
      <div class="muted" style="font-size:12px;letter-spacing:1px;text-transform:uppercase">${esc(k.label)} · ${esc(pageLabel(e.page))}</div>
      <h2 style="margin:4px 0 6px;font-size:20px">${esc(e.title)} ${entryBadge(e)} ${delta}</h2>
      <div class="muted" style="font-size:13px">${L('Enregistrée le', 'Saved on')} ${new Date(e.at).toLocaleString(loc(), { dateStyle: 'full', timeStyle: 'short' })}</div></div></div>
    ${e.pc ? `<div class="panel mt"><div class="identity">${[['Windows', e.pc.os], [L('Machine', 'Machine'), e.pc.machine], [L('Processeur', 'Processor'), e.pc.cpu], [L('Carte graphique', 'Graphics'), e.pc.gpu], [L('Mémoire', 'Memory'), e.pc.ram]].filter(x => x[1]).map(([a, b]) => `<div><small>${a}</small>${esc(b)}</div>`).join('')}</div></div>` : ''}
    ${e.bilan ? `<div class="mt">${findingsPanel(e.bilan.findings, L('Constats au moment du bilan', 'Findings at the time of the report'))}</div>` : ''}
    ${e.crash ? crashView(e.crash) : ''}${e.bsod ? bsodView(e.bsod) : ''}
    ${e.claude ? `<div class="panel claude-box mt"><h2>${ic('sparkle')} ${L('Avis de Claude', 'Claude’s review')}<span class="right"><span class="usage">${esc(e.claude.model || '')}${e.claude.usage ? ` · ${(e.claude.usage.input || 0) + (e.claude.usage.output || 0)} tokens` : ''}</span></span></h2>${claudeBody(e.claude)}</div>` : ''}`;
}

function claudeBody(r) {
  return `<p style="line-height:1.6">${esc(r.resume)}</p>
    ${(r.points || []).map(p => `<div class="claude-point"><div class="ft row"><span class="sev ${GRAV[p.gravite] || 'info'}">${sevLabel(GRAV[p.gravite] || 'info')}</span><b>${esc(p.titre)}</b>${p.cible ? `<span class="tag">${esc(p.cible)}</span>` : ''}</div>
      <p class="muted" style="margin:8px 0 12px;line-height:1.55">${esc(p.explication)}</p>${flow(p.schema)}
      ${p.etapes?.length ? `<ol>${p.etapes.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}</div>`).join('')}
    ${r.conseil_final ? `<p class="mt" style="line-height:1.6">💬 <b>${L('Conseil', 'Advice')} :</b> ${esc(r.conseil_final)}</p>` : ''}`;
}

const crashCounts = c => [[c.crashes, L('Plantages', 'Crashes')], [c.hangs, L('Gels', 'Freezes')], [c.bsod, L('Écrans bleus', 'Blue screens')], [c.powerLoss, L('Redémarrages brutaux', 'Sudden restarts')], [c.gpuResets, L('Plantages GPU', 'GPU crashes')]];

function crashView(c) {
  return `<div class="panel mt"><h2>${ic('crash')} ${L('Rapport de crash', 'Crash report')} <span class="count">${L(`${c.days} derniers jours`, `last ${c.days} days`)}</span></h2>
    <p style="line-height:1.6">${esc(c.summary)}</p>
    <div class="row" style="flex-wrap:wrap">${crashCounts(c.counts || {}).map(([n, l]) => `<span class="tag" style="font-size:13px">${l} : <b style="color:${n ? 'var(--crit)' : 'var(--text)'}">${n ?? 0}</b></span>`).join('')}</div></div>
    <div class="grid g2 mt"><div class="panel"><h2>${L('Causes probables', 'Likely causes')}</h2>${(c.causes || []).map((x, i) => `<div class="cause ${i === 0 ? 'top' : ''}"><div class="row"><b style="flex:1">${i === 0 ? '🎯 ' : ''}${esc(x.title)}</b><span class="num" style="font-weight:700">${x.confidence} %</span></div>
      <div class="meter ${i === 0 ? 'crit' : ''}" style="margin-top:8px"><i style="width:${x.confidence}%"></i></div>${x.evidence?.length ? `<ul>${x.evidence.map(v => `<li>${esc(v)}</li>`).join('')}</ul>` : ''}</div>`).join('') || `<span class="muted">${L('Aucune cause identifiée.', 'No cause found.')}</span>`}</div>
    <div class="panel"><h2>${L('Modules fautifs', 'Faulting modules')}</h2>${c.groups?.length ? `<table class="data"><tbody>${c.groups.map(g => `<tr><td><b class="mono">${esc(g.module)}</b>${g.codeText ? `<br><small class="muted">${esc(g.codeText)}</small>` : ''}</td><td class="num">${g.count}×</td></tr>`).join('')}</tbody></table>` : `<p class="muted" style="margin:0">${L('Aucun module fautif identifié.', 'No faulting module found.')}</p>`}
      ${c.timeline?.length ? `<h2 class="mt">${L('Derniers incidents', 'Latest incidents')}</h2><div class="timeline">${c.timeline.slice(0, 15).map(t => `<div class="tl"><time>${fmtDT(t.time)}</time><b>${esc(t.kind)}</b>${t.app ? ` — ${esc(t.app)}` : ''}${t.module ? ` <span class="tag mono">${esc(t.module)}</span>` : ''}</div>`).join('')}</div>` : ''}</div></div>`;
}

// ---------------- Écrans bleus dans les archives et les exports ----------------
function bsodView(b) {
  const rows = (b.events || []).map(e => `<tr><td class="nowrap">${esc(shortDate(e.time))}</td><td><b class="mono">${esc(hexUp(e.explain?.code || e.code || ''))}</b><br><small class="muted mono">${esc(e.explain?.name || '')}</small></td><td>${esc(e.explain?.text || '')}${e.explain?.param ? `<div class="bsod-param">↳ ${esc(e.explain.param)}</div>` : ''}</td></tr>`).join('');
  return `<div class="panel mt"><h2>${ic('crash')} ${L('Écrans bleus en détail', 'Blue screens in detail')}</h2>
    ${[...(b.insights || []), ...(b.problems || []).map(p => ({ ...p, title: L('Fichier de crash', 'Crash file') }))].map(x => `<div class="finding ${sevOf(x.sev)}"><div class="bar"></div><div><div class="ft"><span class="sev ${sevOf(x.sev)}">${sevLabel(sevOf(x.sev))}</span>${esc(x.title)}</div><div class="fd">${esc(x.text)}</div></div><div></div></div>`).join('')}
    ${rows ? `<table class="data bsod-table mt"><tbody>${rows}</tbody></table>` : ''}
    ${(b.files || []).filter(f => f.analysis).map(f => `<p>${esc(f.name)} → <b class="mono">${esc(f.analysis.image || '?')}</b> ${esc(f.analysis.who || '')}</p>`).join('')}</div>`;
}
function bsodHTML(b, pill) {
  const sevC = { critical: 'critical', warning: 'warning', info: 'info' };
  return `<h2>${L('Écrans bleus en détail', 'Blue screens in detail')}</h2>
    ${[...(b.insights || []), ...(b.problems || []).map(p => ({ ...p, title: L('Fichier de crash', 'Crash file') }))].map(x => `<div class="card">${pill(sevC[x.sev] || 'info', sevLabel(sevOf(x.sev)))} <b>${esc(x.title)}</b><p>${esc(x.text)}</p></div>`).join('')}
    ${(b.events || []).length ? `<ul class="tl">${b.events.map(e => `<li>${esc(shortDate(e.time))} — <b>${esc(hexUp(e.explain?.code || e.code || ''))} ${esc(e.explain?.name || '')}</b> : ${esc(e.explain?.text || '')}${e.explain?.param ? ' ' + esc(e.explain.param) : ''} <code>${esc((e.params || []).join(', '))}</code></li>`).join('')}</ul>` : ''}
    ${(b.files || []).filter(f => f.analysis).map(f => `<p>${esc(f.name)} → <code>${esc(f.analysis.image || '?')}</code> ${esc(f.analysis.who || '')} ${esc(f.analysis.bucket || '')}</p>`).join('')}`;
}
function bsodText(b) {
  const NL = String.fromCharCode(13, 10) + "    ";
  return [L('ÉCRANS BLEUS EN DÉTAIL', 'BLUE SCREENS IN DETAIL'), ...(b.insights || []).map(x => `! ${x.title}${NL}${x.text}`), ...(b.problems || []).map(p => `! ${p.text}`), '',
    ...(b.events || []).map(e => `- ${shortDate(e.time)} ${hexUp(e.explain?.code || e.code || '')} ${e.explain?.name || ''} (${(e.params || []).join(', ')})${e.explain?.param ? NL + e.explain.param : ''}`),
    ...(b.files || []).filter(f => f.analysis).map(f => `- ${f.name} → ${f.analysis.image || '?'} ${f.analysis.who || ''} ${f.analysis.bucket || ''}`)];
}

// ---------------- Fichier exporté : page autonome (PDF / HTML) et texte ----------------
function reportHTML(e) {
  const K = KIND(), k = K[e.kind] || K.claude;
  const sevC = { critical: '#d92d4b', warning: '#b86e00', info: '#2563c9', ok: '#0f8f6a' };
  const pill = (sev, txt) => `<span class="pill" style="color:${sevC[sev] || sevC.info};border-color:${sevC[sev] || sevC.info}">${esc(txt)}</span>`;
  const flowH = s => s?.length ? `<div class="flow">${s.map((x, i) => `<span class="node"><i>${i + 1}</i>${esc(x)}</span>${i < s.length - 1 ? '<span class="arr">→</span>' : ''}`).join('')}</div>` : '';
  let body = '';
  if (e.pc) body += `<table class="id">${[['Windows', e.pc.os], [L('Machine', 'Machine'), e.pc.machine], [L('Processeur', 'Processor'), e.pc.cpu], [L('Carte graphique', 'Graphics'), e.pc.gpu], [L('Mémoire', 'Memory'), e.pc.ram]].filter(x => x[1]).map(([a, b]) => `<tr><th>${a}</th><td>${esc(b)}</td></tr>`).join('')}</table>`;
  if (e.bilan) {
    const s = e.bilan.score;
    body += `<h2>${L('Score santé', 'Health score')} : <span style="color:${s >= 80 ? sevC.ok : s >= 55 ? sevC.warning : sevC.critical}">${s}/100</span></h2>
      ${e.bilan.findings.map(f => `<div class="card" style="border-left-color:${sevC[f.severity]}">${pill(f.severity, sevLabel(f.severity))} <b>${esc(f.title)}</b>${f.target ? ` <span class="tag">${esc(tgt(f.target))}</span>` : ''}<p>${esc(f.detail)}</p></div>`).join('') || `<p>${L('Aucun problème détecté.', 'No problem found.')}</p>`}`;
  }
  if (e.crash) {
    const c = e.crash;
    body += `<h2>${L('Rapport de crash', 'Crash report')} — ${esc(c.target)} <small>(${c.days} ${L('jours', 'days')})</small></h2><p>${esc(c.summary)}</p>
      <p>${crashCounts(c.counts || {}).map(([n, l]) => `${l} : <b>${n ?? 0}</b>`).join(' · ')}</p>
      <h3>${L('Causes probables', 'Likely causes')}</h3>${(c.causes || []).map(x => `<div class="card"><b>${esc(x.title)}</b> — ${x.confidence} %${x.evidence?.length ? `<ul>${x.evidence.map(v => `<li>${esc(v)}</li>`).join('')}</ul>` : ''}</div>`).join('') || `<p>${L('Aucune cause identifiée.', 'No cause found.')}</p>`}
      ${c.groups?.length ? `<h3>${L('Modules fautifs', 'Faulting modules')}</h3><ul>${c.groups.map(g => `<li><code>${esc(g.module)}</code> ${esc(g.code || '')} ×${g.count}</li>`).join('')}</ul>` : ''}
      ${c.timeline?.length ? `<h3>${L('Derniers incidents', 'Latest incidents')}</h3><ul class="tl">${c.timeline.map(t => `<li>${fmtDT(t.time)} — <b>${esc(t.kind)}</b>${t.app ? ' — ' + esc(t.app) : ''}${t.module ? ` <code>${esc(t.module)}</code>` : ''}</li>`).join('')}</ul>` : ''}`;
  }
  if (e.bsod) body += bsodHTML(e.bsod, pill);
  if (e.claude) {
    const r = e.claude, [ec, et] = ETAT()[r.etat] || ['info', r.etat || ''];
    body += `<h2>✦ ${L('Avis de Claude', 'Claude’s review')} ${et ? pill(ec, L('État', 'Status') + ' : ' + et) : ''}</h2><p class="lead">${esc(r.resume)}</p>
      ${(r.points || []).map((p, i) => `<div class="card" style="border-left-color:${sevC[GRAV[p.gravite]] || sevC.info}">${pill(GRAV[p.gravite] || 'info', sevLabel(GRAV[p.gravite] || 'info'))} <b>${i + 1}. ${esc(p.titre)}</b>${p.cible ? ` <span class="tag">${esc(p.cible)}</span>` : ''}
        <p>${esc(p.explication)}</p>${flowH(p.schema)}${p.etapes?.length ? `<ol>${p.etapes.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}</div>`).join('')}
      ${r.conseil_final ? `<div class="advice">💬 <b>${L('Conseil', 'Advice')} :</b> ${esc(r.conseil_final)}</div>` : ''}`;
  }
  const date = new Date(e.at || Date.now()).toLocaleString(loc(), { dateStyle: 'full', timeStyle: 'short' });
  return `<!doctype html><html lang="${S.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Nova Care — ${esc(e.title)}</title><style>
  body{font:14px/1.55 "Segoe UI",system-ui,sans-serif;color:#1b2433;max-width:820px;margin:32px auto;padding:0 24px;background:#fff}
  header{border-bottom:3px solid #22b8d6;padding-bottom:14px;margin-bottom:18px}
  .brand{font-weight:800;letter-spacing:2px;color:#0e8fb0;font-size:12px}h1{margin:6px 0 4px;font-size:24px}.meta{color:#5b6779;font-size:13px}
  h2{font-size:18px;margin:26px 0 10px}h3{font-size:15px;margin:18px 0 8px}
  table.id{border-collapse:collapse;width:100%;font-size:13px;margin-bottom:6px}table.id th{text-align:left;color:#5b6779;font-weight:600;width:150px;padding:4px 0}table.id td{padding:4px 0}
  .card{border:1px solid #dfe5ee;border-left:4px solid #2563c9;border-radius:8px;padding:12px 14px;margin:10px 0;break-inside:avoid}.card p{margin:6px 0;color:#3b4658}
  .pill{display:inline-block;border:1px solid;border-radius:20px;padding:1px 9px;font-size:11.5px;font-weight:700;vertical-align:middle}
  .tag{display:inline-block;background:#eef2f7;border-radius:5px;padding:1px 7px;font-size:11.5px;color:#4a5568}
  .flow{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:10px 0}.node{border:1px solid #9fd8e6;background:#effafd;border-radius:8px;padding:5px 9px;font-size:12.5px}
  .node i{font-style:normal;font-weight:800;color:#0e8fb0;margin-right:6px}.arr{color:#0e8fb0;font-weight:700}
  .lead{font-size:15px}.advice{background:#fff6ec;border:1px solid #f3c99d;border-radius:8px;padding:12px 14px;margin-top:16px}
  code{background:#eef2f7;padding:1px 5px;border-radius:4px;font-size:12px}ul.tl{font-size:12.5px;color:#3b4658}
  footer{margin-top:34px;padding-top:12px;border-top:1px solid #dfe5ee;color:#8a94a6;font-size:11.5px}
  @media print{body{margin:0 auto}}</style></head><body>
  <header><div class="brand">NOVA CARE</div><h1>${esc(e.title)}</h1><div class="meta">${esc(k.label)} · ${esc(pageLabel(e.page))} · ${esc(date)}</div></header>
  ${body}
  <footer>${L('Rapport généré par Nova Care (par yaybeat)', 'Report generated by Nova Care (by yaybeat)')}${e.claude?.model ? ` · ${L('analyse par', 'analysis by')} ${esc(e.claude.model)}` : ''}. ${L('Les actions proposées sont à faire à tes risques ; commence toujours par les plus sûres.', 'Proposed actions are at your own risk; always start with the safest ones.')}</footer>
  </body></html>`;
}

function reportText(e) {
  const K = KIND(), out = [];
  const line = '─'.repeat(60);
  out.push(`NOVA CARE — ${e.title}`, `${(K[e.kind] || K.claude).label} · ${pageLabel(e.page)} · ${new Date(e.at || Date.now()).toLocaleString(loc())}`, line);
  if (e.pc) out.push(...Object.values(e.pc).filter(Boolean).map(v => '• ' + v), line);
  if (e.bilan) {
    out.push(`${L('SCORE SANTÉ', 'HEALTH SCORE')} : ${e.bilan.score}/100`, '');
    for (const f of e.bilan.findings) out.push(`[${sevLabel(f.severity)}] ${f.title}${f.target ? ` (${tgt(f.target)})` : ''}`, `    ${f.detail}`);
    out.push(line);
  }
  if (e.crash) {
    const c = e.crash;
    out.push(`${L('RAPPORT DE CRASH', 'CRASH REPORT')} — ${c.target} (${c.days} ${L('jours', 'days')})`, c.summary, '',
      crashCounts(c.counts || {}).map(([n, l]) => `${l}: ${n ?? 0}`).join(' | '), '', L('CAUSES PROBABLES', 'LIKELY CAUSES'),
      ...(c.causes || []).map(x => `- ${x.title} (${x.confidence} %)${(x.evidence || []).map(v => '\n    • ' + v).join('')}`));
    if (c.groups?.length) out.push('', L('MODULES FAUTIFS', 'FAULTING MODULES'), ...c.groups.map(g => `- ${g.module} ${g.code || ''} ×${g.count}`));
    out.push(line);
  }
  if (e.bsod) out.push(...bsodText(e.bsod), line);
  if (e.claude) {
    const r = e.claude;
    out.push(`${L('AVIS DE CLAUDE', 'CLAUDE’S REVIEW')}${r.etat ? ` — ${L('état', 'status')} : ${(ETAT()[r.etat] || [, r.etat])[1]}` : ''}`, r.resume, '');
    (r.points || []).forEach((p, i) => {
      out.push(`${i + 1}. [${sevLabel(GRAV[p.gravite] || 'info')}] ${p.titre}${p.cible ? ` (${p.cible})` : ''}`, `   ${p.explication}`);
      if (p.schema?.length) out.push(`   ${L('Schéma', 'Diagram')} : ${p.schema.join(' → ')}`);
      (p.etapes || []).forEach((x, j) => out.push(`   ${j + 1}) ${x}`));
      out.push('');
    });
    if (r.conseil_final) out.push(`${L('Conseil', 'Advice')} : ${r.conseil_final}`);
  }
  return out.join('\r\n');
}

// ---------------- Actions ----------------
Object.assign(ACT, {
  exportClaude: page => exportFlow(claudeEntry(page)),
  exportCrash: () => exportFlow(crashEntry()),
  exportBilan: () => exportFlow(bilanEntry()),
  archOpen: id => openArchived(id),
  archBack: () => { S.arch.open = null; render(); $('#main').scrollTop = 0; },
  archKind: k => { S.arch.kind = k; render(); },
  archExport: async id => {
    const e = S.arch.list?.find(x => x.id === id); if (!e) return;
    const ch = await exportDialog(e.title, { folderOnly: true });
    if (ch) exportToFolder(e, ch.format).catch(err => toast(err.message, 'err'));
  },
  archDelete: async id => {
    const e = S.arch.list?.find(x => x.id === id); if (!e) return;
    if (!(await confirmBox(L('Supprimer cette analyse ?', 'Delete this analysis?'), L(`« ${e.title} » sera retirée des Archives. Les fichiers déjà exportés dans un dossier ne sont pas touchés.`, `“${e.title}” will be removed from the Archive. Files already exported to a folder are not affected.`)))) return;
    try {
      await nova.archiveDelete(id);
      S.arch.list = S.arch.list.filter(x => x.id !== id); S.arch.open = null;
      for (const r of [...Object.values(S.claude), ...Object.values(S.insp?.claude || {}), S.crash.report]) if (r?.archivedId === id) { delete r.archivedId; delete r.archivedAt; }
      toast(L('Analyse supprimée', 'Analysis deleted'), 'ok'); render();
    } catch (err) { toast(err.message, 'err'); }
  },
});

document.addEventListener('input', e => {
  if (e.target.id !== 'archQ') return;
  const pos = e.target.selectionStart;
  S.arch.q = e.target.value; render();
  const n = document.getElementById('archQ'); n.focus(); n.setSelectionRange(pos, pos);
});
document.addEventListener('change', e => {
  if (e.target.id === 'autoArchive') {
    localStorage.setItem('autoArchive', e.target.checked ? '1' : '0');
    toast(e.target.checked ? L('Les nouvelles analyses de Claude seront archivées automatiquement', 'New Claude analyses will be archived automatically') : L('Archivage automatique désactivé', 'Automatic archiving turned off'), 'ok');
  }
});

// Compteur du menu dès le démarrage (sans attendre l'ouverture de la page)
nova.archiveList().then(l => { if (!S.arch.list) { S.arch.list = l; if (S.meta) render(); } }).catch(() => {});
