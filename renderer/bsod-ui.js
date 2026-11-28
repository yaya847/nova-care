/* Nova Care — écrans bleus en détail : codes et paramètres expliqués, fichiers .dmp, analyse WinDbg. */
S.dumps = null; S.dumpsLoading = false; S.dumpBusy = null;

async function loadDumps() {
  S.dumpsLoading = true; render();
  try { S.dumps = await nova.dumpsScan(); }
  catch (e) { S.dumps = { error: e.message }; }
  S.dumpsLoading = false; render();
}

const hexUp = c => (c ? '0x' + String(c).replace(/^0x/i, '').toUpperCase() : '');
const shortDate = t => new Date(t).toLocaleString(loc(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const sevOf = s => (s === 'critical' ? 'critical' : s === 'warning' ? 'warning' : 'info');

function dumpsPanel() {
  const D = S.dumps;
  const title = `<h2>${ic('crash')} ${L('Écrans bleus en détail', 'Blue screens in detail')}<span class="right">
    ${D && !D.error && !D.setup.admin ? `<button class="btn small" data-act="relaunchAdmin" title="${L('Les fichiers .dmp sont protégés par Windows', '.dmp files are protected by Windows')}">${ic('key')} ${L('Lire les fichiers .dmp (admin)', 'Read .dmp files (admin)')}</button>` : ''}
    <button class="btn small" data-act="loadDumps" ${S.dumpsLoading ? 'disabled' : ''}>${S.dumpsLoading ? '<span class="spin"></span>' : ic('scan')} ${L('Relire', 'Reload')}</button></span></h2>`;
  if (S.dumpsLoading && !D) return `<div class="panel mt">${title}<div class="loading" style="padding:20px"><div class="scanner"></div>${L('Lecture des écrans bleus…', 'Reading blue screens…')}</div></div>`;
  if (!D) return '';
  if (D.error) return `<div class="panel mt">${title}<p class="muted">${esc(D.error)}</p></div>`;

  const insights = (D.insights || []).map(x => `<div class="finding ${x.sev}"><div class="bar"></div><div><div class="ft"><span class="sev ${x.sev}">${sevLabel(x.sev)}</span>${esc(x.title)}</div><div class="fd">${esc(x.text)}</div></div>
    <div class="fa">${x.tutorial ? `<button class="btn small" data-act="tuto" data-arg='${enc({ id: x.tutorial })}'>${ic('book')} Tuto</button>` : ''}</div></div>`).join('');
  const problems = (D.problems || []).map(p => `<div class="finding ${sevOf(p.sev)}"><div class="bar"></div><div><div class="ft"><span class="sev ${sevOf(p.sev)}">${sevLabel(sevOf(p.sev))}</span>${L('Fichier de crash', 'Crash file')}</div><div class="fd">${esc(p.text)}</div></div>
    <div class="fa"><button class="btn small" data-act="tuto" data-arg='${enc({ id: 'dump-setup' })}'>${ic('book')} Tuto</button></div></div>`).join('');

  const events = (D.events || []).map(e => `<tr><td class="nowrap">${esc(shortDate(e.time))}</td>
    <td><b class="mono">${esc(hexUp(e.explain?.code || e.code))}</b><br><small class="muted mono">${esc(e.explain?.name || '')}</small></td>
    <td>${esc(e.explain?.text || '')}${e.explain?.param ? `<div class="bsod-param">↳ ${esc(e.explain.param)}</div>` : ''}<div class="dim mono" style="font-size:11px;margin-top:4px">${esc((e.params || []).join(', '))}</div></td>
    <td><span class="tag">${e.source === 'wer' ? L('rapport Windows', 'Windows report') : L('journal Kernel-Power', 'Kernel-Power log')}</span></td></tr>`).join('');

  const kind = f => f.full ? L('Image complète', 'Full dump') : f.live ? L('Rapport carte graphique / matériel', 'Graphics / hardware report') : L('Écran bleu (minidump)', 'Blue screen (minidump)');
  const files = (D.files || []).map(f => {
    const a = f.analysis, busy = S.dumpBusy === f.path;
    const btn = !D.cdb ? `<button class="btn small" data-act="tuto" data-arg='${enc({ id: 'windbg-install' })}'>${ic('book')} ${L('Activer l’analyse précise', 'Enable precise analysis')}</button>`
      : `<button class="btn small primary" data-act="dumpAnalyze" data-arg='${enc(f.path)}' ${busy || S.dumpBusy ? 'disabled' : ''}>${busy ? `<span class="spin"></span> ${L('Analyse… (1 à 3 min)', 'Analysing… (1 to 3 min)')}` : ic('scan') + ' ' + (a ? L('Ré-analyser', 'Analyse again') : L('Analyse précise', 'Precise analysis'))}</button>`;
    return `<div class="dump-file"><div class="row" style="align-items:flex-start;gap:12px"><div style="flex:1;min-width:0">
      <b>${esc(shortDate(f.time))}</b> · <span class="muted">${esc(kind(f))}</span> · <span class="mono dim" style="font-size:12px">${esc(f.name)}</span>
      ${f.explain ? `<div style="margin-top:6px"><b class="mono">${esc(hexUp(f.explain.code))}</b> ${esc(f.explain.name || '')} — ${esc(f.explain.text)}${f.explain.param ? `<div class="bsod-param">↳ ${esc(f.explain.param)}</div>` : ''}</div>` : f.header?.error ? `<div class="muted" style="margin-top:6px">${esc(f.header.error)}</div>` : ''}
      </div>${btn}</div>
      ${a ? `<div class="dump-result">${a.image || a.module ? `<div class="row" style="flex-wrap:wrap"><span class="sev critical">${L('Pilote en cause', 'Driver at fault')}</span><b class="mono">${esc(a.image || a.module)}</b>${a.driver ? `<span>${esc(a.driver.who)}</span>` : ''}${a.driver?.tutorial ? `<button class="btn small" data-act="tuto" data-arg='${enc({ id: a.driver.tutorial })}'>${ic('book')} Tuto</button>` : ''}</div>` : `<span class="muted">${L('Pilote non identifié.', 'Driver not identified.')}</span>`}
        <div class="muted" style="font-size:12.5px;margin-top:6px">${a.process ? `${L('Processus', 'Process')} : <span class="mono">${esc(a.process)}</span> · ` : ''}${a.bucket ? `${L('Signature', 'Signature')} : <span class="mono">${esc(a.bucket)}</span>` : ''}</div>
        ${a.symbolsOk === false ? `<div class="muted" style="font-size:12.5px;margin-top:4px">⚠ ${L('Symboles Microsoft incomplets (connexion Internet ?) : résultat moins précis.', 'Incomplete Microsoft symbols (Internet connection?): less precise result.')}</div>` : ''}
        ${a.stack?.length ? `<details style="margin-top:8px"><summary class="muted" style="cursor:pointer;font-size:12.5px">${L('Pile d’appels (pour les experts)', 'Call stack (for experts)')}</summary><pre class="mono dump-stack">${esc(a.stack.join('\n'))}</pre></details>` : ''}</div>` : ''}</div>`;
  }).join('');

  const noFiles = !D.files?.length ? `<p class="muted" style="margin:8px 0 0;line-height:1.55">${D.denied?.length && !D.setup.admin
    ? L('Les dossiers des fichiers .dmp sont protégés par Windows : relance Nova Care en administrateur pour les lire.', 'The .dmp folders are protected by Windows: restart Nova Care as administrator to read them.')
    : D.writeFailures ? L('Aucun fichier .dmp : Windows n’a pas réussi à les écrire (voir ci-dessus). Les codes ci-dessus viennent des journaux de Windows, ils restent fiables.', 'No .dmp file: Windows failed to write them (see above). The codes above come from the Windows logs and remain reliable.')
    : L('Aucun fichier .dmp trouvé sur les 90 derniers jours.', 'No .dmp file found in the last 90 days.')}</p>` : '';

  return `<div class="panel mt">${title}
    <p class="muted" style="margin-top:-4px;font-size:13px;line-height:1.5">${L('Le code et les paramètres de chaque écran bleu, traduits en clair. Avec l’outil gratuit de Microsoft (WinDbg), Nova Care lit aussi le fichier .dmp pour donner le nom exact du pilote fautif.', 'The code and parameters of each blue screen, in plain words. With Microsoft’s free tool (WinDbg), Nova Care also reads the .dmp file to give the exact name of the faulty driver.')}</p>
    ${insights}${problems}
    ${events ? `<h3 class="mt" style="font-size:14px">${L('Écrans bleus enregistrés', 'Recorded blue screens')} <span class="count muted">${D.events.length}</span></h3><table class="data bsod-table"><tbody>${events}</tbody></table>` : `<p class="muted">${L('Aucun écran bleu dans les journaux sur 90 jours.', 'No blue screen in the logs over 90 days.')}</p>`}
    <h3 class="mt" style="font-size:14px">${L('Fichiers .dmp', '.dmp files')} <span class="count muted">${D.files?.length || 0}</span></h3>${files}${noFiles}
    ${D.cdb ? '' : `<p class="muted" style="font-size:12.5px;margin:10px 0 0">💡 ${L('Analyse précise des .dmp : installe l’outil gratuit de Microsoft (tuto « Activer l’analyse précise »). Rien n’est installé automatiquement.', 'Precise .dmp analysis: install Microsoft’s free tool (“Enable precise analysis” tutorial). Nothing is installed automatically.')}</p>`}</div>`;
}

// Résumé compact pour Claude et pour l'export
function dumpsSummary() {
  const D = S.dumps;
  if (!D || D.error) return undefined;
  return {
    constats: [...(D.insights || []).map(x => x.text), ...(D.problems || []).map(p => p.text)],
    ecrans_bleus: (D.events || []).slice(0, 12).map(e => `${e.time.slice(0, 16)} ${e.code} ${e.explain?.name || ''} (${(e.params || []).join(', ')})${e.explain?.param ? ' — ' + e.explain.param : ''}`),
    fichiers_dmp: (D.files || []).slice(0, 8).map(f => `${f.time.slice(0, 16)} ${f.name} ${f.header?.code || ''}${f.analysis ? ` → pilote ${f.analysis.image || f.analysis.module || '?'} · ${f.analysis.bucket || ''}` : ''}`),
    echecs_ecriture_dmp: D.writeFailures,
  };
}

Object.assign(ACT, {
  loadDumps,
  dumpAnalyze: async file => {
    S.dumpBusy = file; render();
    try { const a = await nova.dumpAnalyze(file); const f = S.dumps.files.find(x => x.path === file); if (f) f.analysis = a; toast(a.image || a.module ? L(`Pilote en cause : ${a.image || a.module}`, `Driver at fault: ${a.image || a.module}`) : L('Analyse terminée', 'Analysis complete'), 'ok'); }
    catch (e) { toast(e.message, 'err'); }
    S.dumpBusy = null; render();
  },
});
