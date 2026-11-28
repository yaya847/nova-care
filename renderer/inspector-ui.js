/* Inspecteur de pièces & logiciels (ouvert depuis « Profil & évolutions »). FR / EN.
   Utilise les helpers globaux d'app.js (S, L, esc, enc, ic, head, flow, toast, render…). */
S.insp = { open: false, tab: 'parts', ov: null, loading: false, sel: null, selSug: null, results: {}, verifying: null, claude: {}, claudeLoading: null, soft: null, softLoading: false, softQ: '', softFilter: 'all' };

const VERDICT = () => ({ recommended: L('🛒 Remplacement / ajout conseillé', '🛒 Replacement / addition recommended'), required: L('🚨 À remplacer', '🚨 Must be replaced'), impossible: L('🔒 Non remplaçable', '🔒 Not replaceable'), 'not-worth': L('💡 Pas rentable', '💡 Not worth it'), ok: L('✅ Rien à changer', '✅ Nothing to change'), possible: L('🔧 Remplaçable', '🔧 Replaceable') });
const CHK_IC = { ok: ['y', '✓'], warning: ['w', '!'], critical: ['n', '✗'], info: ['i', 'i'], unknown: ['u', '?'] };

// Bandeau d'accès sur la page Profil
function inspectorCta() {
  return `<div class="insp-cta" data-act="inspOpen">
    <svg class="mini" viewBox="0 0 74 56"><rect x="2" y="2" width="70" height="52" rx="8" fill="#0f1a30" stroke="#22e4ff" stroke-opacity=".5"/><rect x="10" y="10" width="34" height="24" rx="4" fill="#0d2f33"/><rect x="20" y="15" width="12" height="12" rx="2" fill="none" stroke="#22e4ff"/><circle cx="57" cy="20" r="9" fill="none" stroke="#8b5cf6"/><rect x="10" y="38" width="34" height="10" rx="2" fill="#14533f"/><rect x="50" y="36" width="16" height="12" rx="2" fill="#273352"/></svg>
    <div style="flex:1"><h3>🔍 ${L('Inspecter une pièce ou un logiciel au choix', 'Inspect any part or app you choose')}</h3><p>${L('Schéma de ton PC ouvert : survole une pièce, clique dessus et vérifie-la. Tu sauras si elle est à jour, si elle pose problème, et quelle pièce précise acheter.', 'A diagram of your open PC: hover a part, click it and check it. You will know if it is up to date, if it has a problem, and which exact part to buy.')}</p></div>
    <span class="btn primary">${L('Ouvrir l’inspecteur', 'Open the inspector')} ${ic('arrow')}</span></div>`;
}

async function inspOpen() {
  if (S.page !== 'profile') go('profile');
  S.insp.open = true;
  render(); $('#main').scrollTop = 0;
  await inspLoadOverview();
}
async function inspLoadOverview() {
  S.insp.loading = true; render();
  try { S.insp.ov = await nova.inspectOverview(); } catch (e) { toast(e.message, 'err'); }
  S.insp.loading = false; render();
}

function pInspector() {
  const I = S.insp;
  const top = `<div class="crumbs"><button data-act="inspClose">← ${L('Profil & évolutions', 'Profile & upgrades')}</button><span>›</span><b style="color:var(--text)">${L('Inspecteur', 'Inspector')}</b></div>`
    + head('profile', L('Inspecteur de pièces & logiciels', 'Parts & software inspector'), L('Choisis exactement ce que tu veux vérifier. <b>Survole</b> une pièce du schéma, <b>clique</b> dessus, puis <b>Vérifier</b>. Le schéma est dessiné d’après TON PC (portable ou tour, nombre de barrettes, disques…).', 'Pick exactly what you want to check. <b>Hover</b> a part, <b>click</b> it, then <b>Check</b>. The diagram is drawn from YOUR PC (laptop or tower, number of RAM sticks, drives…).'), { claude: false,
      extra: `<div class="tabs" style="margin:0"><button class="tab ${I.tab === 'parts' ? 'on' : ''}" data-act="inspTab" data-arg='"parts"'>🖥️ ${L('Pièces du PC', 'PC parts')}</button><button class="tab ${I.tab === 'soft' ? 'on' : ''}" data-act="inspTab" data-arg='"soft"'>📦 ${L('Logiciels', 'Software')}</button></div>` });
  if (I.tab === 'soft') return top + softView();
  if (I.loading && !I.ov) return top + loadingBlock(L('Identification des pièces de ton PC…', 'Identifying your PC parts…'));
  if (!I.ov) return top + errorBlock(L('Impossible de lire les pièces.', 'Could not read the parts.'), 'inspReload');
  const ov = I.ov;
  const globalBanner = ov.globalDone
    ? `<div class="guide" style="border-color:rgba(46,230,166,.3)">✅ <span>${L('Analyse globale faite : les <b>conseils d’ajout</b> sont sur le schéma — pastille <b style="color:var(--cyan)">+</b> = à ajouter, <b>✕</b> = inutile d’acheter.', 'Full scan done: <b>upgrade advice</b> is on the diagram — <b style="color:var(--cyan)">+</b> badge = worth adding, <b>✕</b> = not worth buying.')}</span></div>`
    : `<div class="guide">💡 <span>${L('Pour voir sur le schéma <b>quelles pièces ajouter (ou pas)</b>, lance d’abord l’analyse globale : les conseils dépendent de tout le PC.', 'To see on the diagram <b>which parts to add (or not)</b>, run the full scan first: advice depends on the whole PC.')}</span><button class="btn small primary" style="margin-left:auto" data-act="inspFullScan" ${S.fullScan ? 'disabled' : ''}>${S.fullScan ? `<span class="spin"></span> ${L('Analyse…', 'Scanning…')}` : ic('scan') + ' ' + L('Analyse globale', 'Full scan')}</button></div>`;
  const legend = `<div class="legend"><span><i style="border-color:var(--ok)"></i>${L('Bon état', 'Healthy')}</span><span><i style="border-color:var(--warn)"></i>${L('À surveiller', 'To watch')}</span><span><i style="border-color:var(--crit)"></i>${L('Problème', 'Problem')}</span><span><i style="border-color:var(--cyan);border-style:dashed"></i>${L('Emplacement à remplir', 'Slot to fill')}</span>${ov.globalDone ? `<span>➕ ${L('à ajouter', 'worth adding')}</span><span>✕ ${L('inutile', 'not worth it')}</span>` : ''}</div>`;
  const chips = `<div class="part-chips">${ov.parts.map(p => `<span class="chip ${I.sel === p.id ? 'on' : ''}" data-act="inspPick" data-arg='${enc(p.id)}'><span class="dot" style="background:var(--${statusVar(I.results[p.id]?.status || p.status)})"></span>${esc(partLabel(p))}</span>`).join('')}</div>`;
  const sugList = ov.globalDone && ov.suggestions.length ? `<div class="panel mt"><h2>${ic('boost')} ${L('Conseils pièces pour ton PC', 'Parts advice for your PC')} <span class="count">${ov.suggestions.length}</span></h2>
    ${ov.suggestions.map(s => `<button class="sug ${I.selSug === s.id ? 'sel' : ''}" data-act="inspSug" data-arg='${enc(s.id)}'><span class="sb ${s.verdict}">${s.verdict === 'add' ? '+' : '✕'}</span><div><b>${esc(s.title)}</b>${s.spec ? `<div style="color:var(--cyan);font-size:13px;margin:3px 0">${esc(s.spec)}</div>` : ''}<div class="muted" style="font-size:12.5px">${esc(s.why)}</div></div></button>`).join('')}</div>` : '';
  return top + globalBanner + `<div class="insp-grid">
    <div><div class="panel schema-wrap">${drawSchema(ov, I.sel, I.selSug, I.results)}${legend}</div>${chips}${sugList}</div>
    <div class="insp-side">${detailPanel()}</div></div>`;
}

const statusVar = s => ({ ok: 'ok', info: 'info', warning: 'warn', critical: 'crit' }[s] || 'dim');
const partLabel = p => ({ cpu: L('Processeur', 'Processor'), gpu: p.integrated ? L('GPU intégré', 'iGPU') : L('Carte graphique', 'Graphics card'), ram: p.empty ? L('RAM (libre)', 'RAM (empty)') : 'RAM', disk: p.external ? L('Disque externe', 'External drive') : L('Disque', 'Drive'), board: L('Carte mère', 'Motherboard'), cooling: L('Refroidissement', 'Cooling'), battery: L('Batterie', 'Battery'), psu: L('Alimentation', 'Power supply'), os: 'Windows' }[p.kind] || p.name) + (p.kind === 'ram' || p.kind === 'disk' ? ' ' + (Number(p.id.split(':')[1]) + 1) : '');
const kindIcon = k => ({ cpu: 'cpu', gpu: 'gpu', ram: 'ram', disk: 'disk', board: 'board', cooling: 'temp', battery: 'battery', psu: 'boost', os: 'pc', software: 'apps' }[k] || 'chip');

function detailPanel() {
  const I = S.insp;
  if (I.tab === 'parts' && !I.sel) {
    return `<div class="panel"><h2>${L('Comment ça marche ?', 'How does it work?')}</h2><div class="step-list" style="margin-top:0">
      <div class="step-item"><div><h4>${L('Survole une pièce', 'Hover a part')}</h4><p>${L('Elle rebondit : c’est cliquable.', 'It bounces: it is clickable.')}</p></div></div>
      <div class="step-item"><div><h4>${L('Clique dessus', 'Click it')}</h4><p>${L('Tu vois ses caractéristiques exactes.', 'You see its exact specs.')}</p></div></div>
      <div class="step-item"><div><h4>${L('Vérifier', 'Check')}</h4><p>${L('L’algorithme contrôle son état (gratuit). Ensuite, si tu veux, Claude vérifie <b>uniquement cette pièce</b> (peu de tokens).', 'The algorithm checks its status (free). Then, if you want, Claude checks <b>only this part</b> (few tokens).')}</p></div></div></div></div>`;
  }
  const id = I.sel;
  if (!id) return `<div class="panel"><div class="empty">${L('Choisis un logiciel dans la liste.', 'Pick an app in the list.')}</div></div>`;
  const p = I.ov?.parts.find(x => x.id === id);
  const r = I.results[id];
  const name = r?.name || p?.name || id.replace(/^soft:/, '');
  const st = r?.status || p?.status || 'unknown';
  const sugs = (I.ov?.globalDone ? I.ov.suggestions : []).filter(s => s.anchor === id || (id.startsWith('ramslot') && s.anchor.startsWith('ramslot')));
  const verifying = I.verifying === id;
  let html = `<div class="panel"><div class="comp-head" style="margin-bottom:12px"><div class="comp-ico">${ic(kindIcon(p?.kind || 'software'))}</div><div style="flex:1;min-width:0"><div class="comp-name">${esc(name)}</div><div class="comp-sub">${esc(p?.sub || '')}</div></div><span class="sev ${st === 'unknown' ? 'info' : st}">${st === 'unknown' ? L('Non vérifié', 'Not checked') : sevLabel(st)}</span></div>
    <button class="btn ${r ? '' : 'primary'} big" style="width:100%;justify-content:center" data-act="inspVerify" ${verifying ? 'disabled' : ''}>${verifying ? `<span class="spin"></span> ${L('Vérification…', 'Checking…')}` : r ? '↻ ' + L('Revérifier', 'Check again') : ic('scan') + ' ' + (id.startsWith('soft:') ? L('Vérifier ce logiciel', 'Check this app') : L('Vérifier cette pièce', 'Check this part'))}</button>`;
  if (r) {
    if (r.specs?.length) html += `<dl class="kv mt">${r.specs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
    html += `<h4 style="margin:18px 0 6px">${L('Résultat de la vérification', 'Check result')}</h4>${r.checks.map(c => { const [cl, t] = CHK_IC[c.state] || CHK_IC.unknown; return `<div class="check"><span class="ic ${cl}">${t}</span><div style="flex:1"><b style="font-weight:600">${esc(c.label)}</b><div class="muted" style="font-size:12.5px">${esc(c.detail)}</div></div></div>`; }).join('')}`;
    if (r.replacement) html += `<div class="verdict ${r.replacement.verdict}"><div class="muted" style="font-size:12px;text-transform:uppercase;letter-spacing:1px">${VERDICT()[r.replacement.verdict] || ''}</div><div style="font-weight:650;margin-top:4px">${esc(r.replacement.title)}</div>${r.replacement.spec ? `<div class="spec" style="color:var(--cyan)">${esc(r.replacement.spec)}</div>` : ''}${r.replacement.why ? `<div class="muted" style="font-size:13px">${esc(r.replacement.why)}</div>` : ''}${r.replacement.link ? `<button class="btn small mt" data-act="run" data-arg='${enc({ action: 'open', args: r.replacement.link, label: 'Google' })}' title="${L('Le résumé IA en haut de Google vient de Google, pas de Nova Care', 'The AI summary at the top of Google comes from Google, not Nova Care')}">${ic('link')} ${L('Rechercher sur Google', 'Search on Google')}</button>` : ''}</div>`;
    if (r.advice?.length) html += `<div class="mt">${r.advice.map(a => `<p style="margin:6px 0;font-size:13.5px;line-height:1.5">💬 ${esc(a)}</p>`).join('')}</div>`;
    const actions = [];
    if (r.wingetId) actions.push(`<button class="btn small primary" data-act="run" data-arg='${enc({ action: 'winget', args: r.wingetId, label: L('Mettre à jour', 'Update'), confirm: L(`Mettre à jour ${name} ? Ferme le logiciel avant.`, `Update ${name}? Close the app first.`) })}'>${L('Mettre à jour', 'Update')}</button>`);
    if (r.crashTarget) actions.push(`<button class="btn small" data-act="inspCrash" data-arg='${enc(r.crashTarget)}'>${ic('crash')} ${L('Diagnostiquer ses crashs', 'Diagnose its crashes')}</button>`);
    if (r.link) actions.push(`<button class="btn small" data-act="run" data-arg='${enc({ action: 'open', args: r.link, label: 'Google' })}'>${ic('link')} ${L('Mise à jour BIOS (Google)', 'BIOS update (Google)')}</button>`);
    for (const t of r.tutorials || []) actions.push(`<button class="btn small" data-act="tuto" data-arg='${enc({ id: t, extra: { software: name } })}'>${ic('book')} ${esc(TUTO_LABELS[t] || 'Tuto')}</button>`);
    if (actions.length) html += `<div class="row mt">${actions.join('')}</div>`;
  }
  if (sugs.length) html += `<h4 style="margin:18px 0 8px">${L('Conseils (analyse globale)', 'Advice (full scan)')}</h4>${sugs.map(s => `<div class="sug ${I.selSug === s.id ? 'sel' : ''}"><span class="sb ${s.verdict}">${s.verdict === 'add' ? '+' : '✕'}</span><div><b>${esc(s.title)}</b>${s.spec ? `<div style="color:var(--cyan);font-size:13px;margin:3px 0">${esc(s.spec)}</div>` : ''}<div class="muted" style="font-size:12.5px">${esc(s.why)}</div></div></div>`).join('')}`;
  if (r) html += `<button class="btn claude mt" style="width:100%;justify-content:center" data-act="inspClaude" ${I.claudeLoading === id ? 'disabled' : ''}>${I.claudeLoading === id ? `<span class="spin"></span> ${L('Claude réfléchit…', 'Claude is thinking…')}` : ic('sparkle') + ' ' + L('Vérifier avec Claude (cet élément seulement)', 'Check with Claude (this item only)')}</button>`;
  html += '</div>';
  const c = I.claude[id];
  if (c) { S.claude.__insp = c; html += `<div class="mt">${claudePanel('__insp').replace(/data-act="claudeForce" data-arg='[^']*'/, 'data-act="inspClaudeForce"')}</div>`; }
  return html;
}

// ---------- Onglet Logiciels ----------
function softView() {
  const I = S.insp;
  if (!I.soft && !I.softLoading) setTimeout(inspLoadSoft, 0);
  if (!I.soft) return loadingBlock(L('Liste des logiciels installés…', 'Listing installed software…'));
  let list = I.soft.list;
  const q = I.softQ.toLowerCase();
  if (q) list = list.filter(s => (s.name + ' ' + (s.publisher || '')).toLowerCase().includes(q));
  if (I.softFilter === 'issues') list = list.filter(s => s.update || s.crashes);
  if (I.softFilter === 'running') list = list.filter(s => s.running);
  list = [...list].sort((a, b) => (b.crashes * 10 + (b.update ? 5 : 0) + (b.running ? 1 : 0)) - (a.crashes * 10 + (a.update ? 5 : 0) + (a.running ? 1 : 0)) || a.name.localeCompare(b.name));
  const note = !I.soft.hasWinget ? `<p class="muted" style="font-size:12.5px;margin:0 0 10px">ℹ️ ${L('winget n’est pas installé : les versions disponibles ne peuvent pas être comparées automatiquement (voir page Mises à jour).', 'winget is not installed: available versions cannot be compared automatically (see Updates page).')}</p>` : '';
  return `<div class="insp-grid"><div class="panel"><h2>${ic('apps')} ${L('Logiciels installés', 'Installed software')} <span class="count">${I.soft.list.length}</span></h2>${note}
    <div class="toolbar"><div class="search">${ic('search')}<input id="softQ" placeholder="${L('Rechercher (ex : Premiere, Discord…)', 'Search (e.g. Premiere, Discord…)')}" value="${esc(I.softQ)}"></div></div>
    <div class="toolbar">${[['all', L('Tous', 'All')], ['issues', L('⚠ Mise à jour / crashs', '⚠ Update / crashes')], ['running', L('▶ En cours', '▶ Running')]].map(([k, l]) => `<span class="chip ${I.softFilter === k ? 'on' : ''}" data-act="softFilter" data-arg='${enc(k)}'>${l}</span>`).join('')}</div>
    <div class="soft-list">${list.slice(0, 200).map(s => `<button class="target" style="${I.sel === 'soft:' + s.name ? 'border-color:rgba(34,228,255,.6);background:rgba(34,228,255,.07)' : ''}" data-act="inspPickSoft" data-arg='${enc(s.name)}'><span class="dot" style="background:var(--${s.crashes ? 'crit' : s.update ? 'warn' : 'ok'})"></span><div class="tname"><b>${esc(s.name)}</b><small>${esc(s.publisher || '')} ${esc(s.version || '')}</small></div>${s.running ? `<span class="tag">${L('actif', 'running')}</span>` : ''}${s.update ? `<span class="sev warning">→ ${esc(s.update)}</span>` : ''}${s.crashes ? `<span class="sev critical">${s.crashes} crash</span>` : ''}</button>`).join('') || `<div class="empty">${L('Aucun résultat', 'No result')}</div>`}</div></div>
    <div class="insp-side">${detailPanel()}</div></div>`;
}
async function inspLoadSoft() {
  S.insp.softLoading = true;
  try { S.insp.soft = await nova.softwareList(); } catch (e) { toast(e.message, 'err'); S.insp.soft = { list: [], hasWinget: false }; }
  S.insp.softLoading = false; render();
}

// ---------- Actions ----------
async function inspVerify() {
  const I = S.insp, id = I.sel;
  if (!id) return;
  I.verifying = id; render();
  try { I.results[id] = id.startsWith('soft:') ? await nova.inspectSoftware(id.slice(5)) : await nova.inspectPart(id); }
  catch (e) { toast(e.message, 'err'); }
  I.verifying = null; render();
}

async function inspClaude(force = false) {
  const I = S.insp, id = I.sel, r = I.results[id];
  if (!r) return;
  I.claudeLoading = id; render();
  const c = I.ov?.ctx || {};
  const payload = { element: { id, nom: r.name, caracteristiques: r.specs, verifications: r.checks, remplacement_algo: r.replacement, conseils_algo: [...(r.advice || []), ...((I.ov?.globalDone ? I.ov.suggestions : []).filter(s => s.anchor === id).map(s => `${s.verdict}: ${s.title} ${s.spec || ''}`))] },
    contexte: { portable: c.isLaptop, cpu: c.cpuName, gpu: c.gpuName, ram: `${c.ramTotalGB} GB ${c.ramType} ${c.ramRated} MHz, ${c.ramSlotsUsed}/${c.ramSlotsTotal} slots, max ${c.ramMaxGB} GB`, carte_mere: c.board, windows: c.osName } };
  try { I.claude[id] = await nova.claudeAnalyze('part', payload, { force }); S.claude.__insp = I.claude[id]; autoArchiveClaude('__insp'); }
  catch (e) { I.claude[id] = { error: e.message }; }
  I.claudeLoading = null; render();
}

Object.assign(ACT, {
  inspOpen, inspReload: inspLoadOverview,
  inspClose: () => { S.insp.open = false; render(); },
  inspTab: t => { S.insp.tab = t; S.insp.sel = null; S.insp.selSug = null; render(); },
  inspPick: id => { S.insp.sel = id; S.insp.selSug = null; render(); },
  inspPickSoft: n => { S.insp.sel = 'soft:' + n; render(); },
  inspSug: sid => { const s = S.insp.ov?.suggestions.find(x => x.id === sid); if (!s) return; S.insp.selSug = sid; S.insp.sel = S.insp.ov.parts.find(p => p.id === s.anchor)?.id || S.insp.ov.parts.find(p => p.id.startsWith(s.anchor.split(':')[0]))?.id; render(); },
  inspVerify, inspClaude: () => inspClaude(false), inspClaudeForce: () => inspClaude(true),
  inspCrash: t => { S.insp.open = false; go('crash'); crashDiagnose(t); },
  inspFullScan: async () => { await fullScan(); await inspLoadOverview(); },
  softFilter: k => { S.insp.softFilter = k; render(); },
});

// Recherche logiciels sans perdre le focus
document.addEventListener('input', e => {
  if (e.target.id !== 'softQ') return;
  const pos = e.target.selectionStart;
  S.insp.softQ = e.target.value; render();
  const n = document.getElementById('softQ'); n.focus(); n.setSelectionRange(pos, pos);
});
