/* Nova Care — alerte après un crash : réglage, rappel sur la page des crashs, message dans l'application. */
S.alert = { status: null, busy: false };

async function loadAlertStatus() {
  try { S.alert.status = await nova.crashAlertStatus(); } catch { S.alert.status = { installed: false }; }
  if (['settings', 'crash'].includes(S.page)) render();
}

async function setAlert(on) {
  S.alert.busy = true; render();
  try {
    S.alert.status = { ...(S.alert.status || {}), ...(await nova.crashAlertSet(on)) };
    toast(on ? L('Alerte activée : Nova Care te préviendra après un crash, même fermé.', 'Alert on: Nova Care will warn you after a crash, even when closed.') : L('Alerte désactivée.', 'Alert turned off.'), 'ok');
  } catch (e) { toast(e.message, 'err'); }
  S.alert.busy = false; render();
}

function alertPanel() {
  if (!S.alert.status) { loadAlertStatus(); return ''; }
  const on = S.alert.status.installed;
  return `<div class="panel"><h2>🔔 ${L('Alerte après un crash', 'Crash alert')} <span class="right"><span class="sev ${on ? 'ok' : 'info'}">${on ? L('Activée', 'On') : L('Désactivée', 'Off')}</span></span></h2>
    <p class="muted" style="font-size:13px;line-height:1.5;margin-top:0">${L('Après un écran bleu, un redémarrage brutal ou un logiciel qui plante, une notification Windows te propose le diagnostic des crashs, même si Nova Care est fermé. Elle s’affiche dans la langue choisie ici.', 'After a blue screen, a sudden restart or an app crash, a Windows notification offers the crash diagnosis, even when Nova Care is closed. It uses the language chosen here.')}</p>
    <p class="dim" style="font-size:12px;line-height:1.45">${L('Fonctionnement : une tâche planifiée visible, « Nova Care › Alerte crash », vérifie les journaux à l’ouverture de session et après chaque plantage. Elle n’envoie rien sur Internet et se retire avec le bouton ci-dessous.', 'How it works: a visible scheduled task, “Nova Care › Alerte crash”, checks the logs at sign-in and after each crash. It sends nothing to the Internet and is removed with the button below.')}</p>
    <div class="row mt" style="flex-wrap:wrap">
      <button class="btn small ${on ? 'danger' : 'primary'}" data-act="alertSet" data-arg='${on ? 'false' : 'true'}' ${S.alert.busy ? 'disabled' : ''}>${S.alert.busy ? '<span class="spin"></span>' : ''} ${on ? L('Désactiver l’alerte', 'Turn off the alert') : L('Activer l’alerte', 'Turn on the alert')}</button>
      ${on ? `<button class="btn small" data-act="alertTest">${L('Tester la notification', 'Test the notification')}</button>` : ''}</div></div>`;
}

function alertCta() {
  if (!S.alert.status) { loadAlertStatus(); return ''; }
  if (S.alert.status.installed || localStorage.getItem('alertCtaHidden')) return '';
  return `<div class="guide" style="margin-bottom:14px"><span>🔔</span><div style="flex:1">${L('Veux-tu être prévenu après un crash ? Une notification te proposera le diagnostic, même si Nova Care est fermé.', 'Want to be warned after a crash? A notification will offer the diagnosis, even when Nova Care is closed.')}</div>
    <button class="btn small primary" data-act="alertSet" data-arg='true'>${L('Activer', 'Turn on')}</button>
    <button class="close" data-act="alertCtaHide" title="${L('Masquer', 'Hide')}">×</button></div>`;
}

Object.assign(ACT, {
  alertSet: on => setAlert(on),
  alertTest: async () => { try { await nova.crashAlertTest(); toast(L('Notification envoyée : regarde en bas à droite de l’écran.', 'Notification sent: look at the bottom right of the screen.'), 'ok'); } catch (e) { toast(e.message, 'err'); } },
  alertCtaHide: () => { localStorage.setItem('alertCtaHidden', '1'); render(); },
});

// Crash détecté pendant que Nova Care est ouvert (ou depuis la dernière ouverture)
nova.onCrashAlert(found => {
  const n = (found.system?.length || 0) + (found.apps?.length || 0);
  toastLinks(found.system?.length ? L('Un écran bleu ou un redémarrage brutal a eu lieu.', 'A blue screen or sudden restart happened.') : L(`${n} plantage(s) de logiciel détecté(s).`, `${n} app crash(es) detected.`),
    [[L('Diagnostiquer', 'Diagnose'), () => go('crash')]]);
  S.crash.targets = null;
});
nova.onGoto(page => { if (PAGES().some(p => p.id === page)) go(page); });
