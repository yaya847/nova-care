/* Nova Care — écran d'accueil (premier lancement) et reprise de la dernière analyse. */
S.dataAt = {};      // heure de la dernière collecte fraîche, par page
S.restored = {};    // pages affichées depuis la dernière analyse enregistrée → { clé: date }
S.session = null;   // dernière analyse disponible sur le disque { keys, at }

const SESSION_KEYS = ['hardware', 'updates', 'security', 'profile'];
const fmtWhen = ts => new Date(ts).toLocaleString(loc(), { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });

// ---------------- Sauvegarde automatique après chaque analyse ----------------
let saveTimer = null;
function dataChanged(key) {
  S.dataAt[key] = Date.now();
  delete S.restored[key];
  if (!SESSION_KEYS.includes(key)) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const data = {}, at = {};
    for (const k of SESSION_KEYS) if (S.data[k] && !S.data[k].error && S.dataAt[k]) { data[k] = S.data[k]; at[k] = S.dataAt[k]; }
    nova.sessionSave(data, at).then(() => { S.session = { keys: Object.keys(at), at: { ...(S.session?.at || {}), ...at } }; }).catch(() => {});
  }, 1500);
}

// ---------------- Reprise ----------------
function sessionDate() {
  const t = Object.values(S.session?.at || {});
  return t.length ? Math.max(...t) : null;
}

async function restoreSession() {
  try {
    const r = await nova.sessionRestore();
    let n = 0;
    for (const [k, v] of Object.entries(r.data)) {
      if (S.data[k] && !S.data[k].error) continue; // une analyse fraîche est prioritaire
      S.data[k] = v; S.restored[k] = r.at[k]; n++;
    }
    closeWelcome();
    render();
    toast(n ? L('Dernière analyse reprise. Clique « Analyse complète » pour la mettre à jour.', 'Last analysis restored. Click “Full scan” to refresh it.') : L('Rien à reprendre : les résultats affichés sont déjà plus récents.', 'Nothing to restore: the results shown are already newer.'), 'ok');
  } catch (e) { toast(L('Impossible de reprendre la dernière analyse : ', 'Could not restore the last analysis: ') + e.message, 'err'); }
}

function resumeButton(size = '') {
  const t = sessionDate();
  if (!t || Object.keys(S.restored).length) return '';
  return `<button class="btn ${size}" data-act="restoreSession" title="${L('Affiche les résultats enregistrés, sans relancer l’analyse', 'Show the saved results without scanning again')}">${ic('folder')} ${L('Reprendre la dernière analyse', 'Resume the last analysis')}<small class="dim" style="font-weight:500">· ${esc(new Date(t).toLocaleDateString(loc(), { day: 'numeric', month: 'short' }))}</small></button>`;
}

function restoredTag(key) {
  const t = S.restored[key];
  if (!t) return '';
  return `<span class="restored-tag" title="${L('Ces résultats viennent de la dernière analyse enregistrée. Clique « Analyser » pour les mettre à jour.', 'These results come from the last saved analysis. Click “Analyse” to refresh them.')}">${ic('folder')} ${L('Résultats repris du', 'Results from')} ${esc(fmtWhen(t))}</span>`;
}

function restoredBanner() {
  const t = Object.values(S.restored);
  if (!t.length) return '';
  return `<div class="restored-banner">${ic('folder')}<div style="flex:1"><b>${L('Résultats de ta dernière analyse', 'Results from your last analysis')}</b> · ${esc(fmtWhen(Math.min(...t)))}
    <div class="muted" style="font-size:12.5px;margin-top:2px">${L('Ton PC a pu changer depuis. Les applications actives sont relues en direct.', 'Your PC may have changed since. Running apps are read live.')}</div></div>
    <button class="btn small primary" data-act="fullScan" ${S.fullScan ? 'disabled' : ''}>${ic('scan')} ${L('Mettre à jour', 'Refresh')}</button></div>`;
}

// ---------------- Écran d'accueil ----------------
function welcomeHTML() {
  const t = sessionDate();
  const step = (n, icon, title, text) => `<div class="wl-step"><span class="wl-num">${n}</span><span class="wl-ic">${ic(icon)}</span><div><b>${title}</b><p>${text}</p></div></div>`;
  return `<div class="welcome-card">
    <button class="lang-btn wl-lang" data-wl="lang" title="${L('Switch to English', 'Passer en français')}">${S.lang === 'fr' ? FLAG_UK : FLAG_FR}<span>${S.lang === 'fr' ? 'English' : 'Français'}</span></button>
    <div class="wl-logo"><img src="logo.png" alt="Nova Care"></div>
    <h1>${L('Bienvenue dans Nova Care', 'Welcome to Nova Care')}</h1>
    <div class="wl-author">${L('Créé par', 'Created by')} <b>yaybeat</b></div>
    <p class="wl-sub">${L('Ton assistant pour comprendre, réparer et accélérer ton PC. Voici comment l’utiliser, en 3 étapes :', 'Your assistant to understand, fix and speed up your PC. Here is how to use it, in 3 steps:')}</p>
    <div class="wl-steps">
      ${step(1, 'scan', L('Lance l’analyse complète', 'Run the full scan'), L('Nova Care vérifie le matériel, les logiciels, les mises à jour et la sécurité. Gratuit, 30 s à 2 min, <b>rien n’est envoyé sur Internet</b>.', 'Nova Care checks hardware, software, updates and security. Free, 30 s to 2 min, <b>nothing is sent to the Internet</b>.'))}
      ${step(2, 'book', L('Corrige les priorités', 'Fix the priorities'), L('Le tableau de bord classe les problèmes. Chaque problème a un <b>tuto</b> en étapes simples, avec un schéma.', 'The dashboard ranks the problems. Each one has a <b>tutorial</b> in simple steps, with a diagram.'))}
      ${step(3, 'sparkle', L('Demande l’avis de Claude (optionnel)', 'Ask Claude for a review (optional)'), L('Le bouton <b>Vérifier avec Claude</b> creuse une page précise. Garde ses réponses avec <b>Exporter</b> → <b>Archives</b> ou en PDF.', 'The <b>Check with Claude</b> button digs into one page. Keep its answers with <b>Export</b> → <b>Archive</b> or as a PDF.'))}
    </div>
    <p class="wl-tip">💡 ${L('Un logiciel plante (par exemple pendant un export vidéo) ? Va directement dans <b>Diagnostic des crashs</b>.', 'An app crashes (for example during a video export)? Go straight to <b>Crash diagnosis</b>.')}</p>
    <div class="wl-actions">
      <button class="btn primary big" data-wl="scan">${ic('scan')} ${L('Lancer l’analyse complète', 'Run the full scan')}</button>
      ${t ? `<button class="btn big" data-wl="resume">${ic('folder')} ${L('Reprendre la dernière analyse', 'Resume the last analysis')}<small class="dim" style="font-weight:500">· ${esc(new Date(t).toLocaleDateString(loc(), { day: 'numeric', month: 'short' }))}</small></button>` : ''}
      <button class="btn ghost" data-wl="close">${L('Explorer d’abord', 'Explore first')}</button>
    </div></div>`;
}

function showWelcome() {
  closeWelcome();
  const bg = document.createElement('div'); bg.className = 'welcome-bg'; bg.id = 'welcome';
  bg.innerHTML = welcomeHTML();
  bg.onclick = async e => {
    const b = e.target.closest('[data-wl]');
    if (!b) return;
    const a = b.dataset.wl;
    if (a === 'lang') { await toggleLang(); bg.innerHTML = welcomeHTML(); return; }
    localStorage.setItem('welcomed', '1');
    if (a === 'scan') { closeWelcome(); if (S.page !== 'dashboard') go('dashboard'); fullScan(); }
    else if (a === 'resume') restoreSession();
    else closeWelcome();
  };
  document.body.appendChild(bg);
}
function closeWelcome() { document.getElementById('welcome')?.remove(); }
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.getElementById('welcome')) { localStorage.setItem('welcomed', '1'); closeWelcome(); } });

Object.assign(ACT, { restoreSession, showWelcome });

// Appelé par app.js une fois la langue et le tableau de bord prêts
window.afterInit = async () => {
  try { S.session = await nova.sessionInfo(); } catch { S.session = null; }
  render();
  if (!localStorage.getItem('welcomed')) showWelcome();
};

// ---------------- À propos (Paramètres) ----------------
S.about = null;
function aboutPanel() {
  if (!S.about) { nova.about().then(a => { S.about = a; if (S.page === 'settings') render(); }).catch(() => {}); return ''; }
  return `<div class="panel"><div class="row" style="gap:16px;align-items:center">
      <div class="wl-logo" style="width:72px;height:72px;margin:0;flex:none"><img src="logo.png" alt="Nova Care"></div>
      <div style="flex:1"><div class="muted" style="font-size:12px;letter-spacing:1px;text-transform:uppercase">${L('À propos', 'About')} · Nova Care v${esc(S.about.version)}</div>
        <div style="margin-top:2px">${L('Créé par', 'Created by')} <span class="about-author">yaybeat</span></div>
        <div class="muted" style="font-size:12.5px;margin-top:2px">${L('Soin & diagnostic du PC', 'PC care & diagnostics')}</div></div></div>
    <div class="row mt" style="flex-wrap:wrap"><button class="btn small" data-act="shortcutDesktop">${ic('pc')} ${S.about.desktop ? L('Recréer le raccourci sur le Bureau', 'Recreate the desktop shortcut') : L('Créer un raccourci sur le Bureau', 'Create a desktop shortcut')}</button></div></div>`;
}
ACT.shortcutDesktop = async () => {
  try { await nova.shortcutDesktop(); S.about = { ...S.about, desktop: true }; toast(L('Raccourci « Nova Care » ajouté sur le Bureau', '“Nova Care” shortcut added to the desktop'), 'ok'); render(); }
  catch (e) { toast(e.message, 'err'); }
};
