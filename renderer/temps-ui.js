/* Nova Care — températures : affichage, mesure à la demande et suivi en direct (pendant un export par ex.). */
S.tempLive = { on: false, timer: null, tick: 0, max: {}, busy: false };

const TEMP_LIMITS = { zone: [78, 90], gpu: [85, 95], disk: [55, 60] };
function tempLabel(t) {
  if (t.Kind === 'gpu') return L(`Carte graphique · ${t.Zone}`, `Graphics card · ${t.Zone}`);
  if (t.Kind === 'disk') return L(`Disque · ${t.Zone}`, `Drive · ${t.Zone}`);
  return L('Processeur / carte mère (capteur ACPI)', 'CPU / motherboard (ACPI sensor)');
}
const tempKey = t => `${t.Kind || 'zone'}|${t.Zone}`;

function tempsSubtitle(hw) {
  const list = (hw.temps || []).filter(t => t.C > 0 && t.C < 130);
  if (!list.length) return L('Capteurs non accessibles', 'Sensors not accessible');
  const at = hw.tempsAt ? new Date(hw.tempsAt).toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '';
  return S.tempLive.on ? L(`🔴 Suivi en direct · ${at}`, `🔴 Live tracking · ${at}`) : L(`Mesuré à ${at}`, `Measured at ${at}`);
}

function tempsBody(hw) {
  const list = (hw.temps || []).filter(t => t.C > 0 && t.C < 130);
  const rows = list.map(t => {
    const [warn, crit] = TEMP_LIMITS[t.Kind] || TEMP_LIMITS.zone;
    const cls = t.C >= crit ? 'crit' : t.C >= warn ? 'warn' : '';
    const max = S.tempLive.max[tempKey(t)];
    return `<div><div class="meter-label"><span>${esc(tempLabel(t))}</span><span><b style="color:${cls === 'crit' ? 'var(--crit)' : cls === 'warn' ? 'var(--warn)' : 'var(--text)'}">${t.C} °C</b>${max != null && S.tempLive.on ? ` <small class="muted">· max ${max} °C</small>` : ''}</span></div>
      <div class="meter ${cls}"><i style="width:${Math.max(2, Math.min(100, t.C))}%"></i></div></div>`;
  }).join('');
  const btns = `<div class="row mt" style="flex-wrap:wrap;gap:8px">
    <button class="btn small" data-act="tempsNow" ${S.tempLive.busy ? 'disabled' : ''}>${S.tempLive.busy ? '<span class="spin"></span>' : ic('temp')} ${L('Mesurer maintenant', 'Measure now')}</button>
    <button class="btn small ${S.tempLive.on ? 'danger' : 'primary'}" data-act="tempsLive">${S.tempLive.on ? ic('stop') + ' ' + L('Arrêter le suivi', 'Stop tracking') : ic('play') + ' ' + L('Suivi en direct', 'Live tracking')}</button></div>`;
  const note = `<p class="muted" style="font-size:12px;line-height:1.45;margin:10px 0 0">${list.length
    ? L('Lance le suivi en direct puis ton export vidéo : tu verras si le PC chauffe juste avant un crash. Repères : processeur &lt; 90 °C, carte graphique &lt; 85 °C. Pour la température de chaque cœur, utilise HWiNFO (tuto).', 'Start live tracking, then your video export: you will see if the PC heats up right before a crash. Guide: CPU &lt; 90 °C, graphics card &lt; 85 °C. For each core’s temperature, use HWiNFO (tutorial).')
    : L('Windows ne donne pas accès aux capteurs sur ce PC. Pour les lire, utilise HWiNFO (voir tuto).', 'Windows gives no access to the sensors on this PC. To read them, use HWiNFO (see tutorial).')}</p>`;
  return (rows ? `<div class="stack" style="gap:10px">${rows}</div>` : '') + btns + note;
}

async function measureTemps({ gpu = true, quiet = false } = {}) {
  if (S.tempLive.busy) return;
  S.tempLive.busy = true; if (!quiet) render();
  try {
    const r = await nova.temps({ gpu });
    const hw = S.data.hardware?.data;
    if (hw && r.temps.length) {
      const keepGpu = gpu ? [] : (hw.temps || []).filter(t => t.Kind === 'gpu');
      hw.temps = [...r.temps, ...keepGpu]; hw.tempsAt = r.at;
      for (const t of hw.temps) { const k = tempKey(t); S.tempLive.max[k] = Math.max(S.tempLive.max[k] ?? -1, t.C); }
    }
  } catch (e) { if (!quiet) toast(e.message, 'err'); }
  S.tempLive.busy = false;
  if (S.page === 'hardware') render();
}

function stopTempLive() { clearInterval(S.tempLive.timer); S.tempLive.on = false; S.tempLive.timer = null; }

Object.assign(ACT, {
  tempsNow: () => measureTemps(),
  tempsLive: () => {
    if (S.tempLive.on) { stopTempLive(); render(); return; }
    S.tempLive.on = true; S.tempLive.max = {}; S.tempLive.tick = 0;
    measureTemps({ quiet: true });
    // Toutes les 3 s ; la carte NVIDIA seulement toutes les 15 s (l'interroger la réveille)
    S.tempLive.timer = setInterval(() => {
      if (S.page !== 'hardware') { stopTempLive(); return; }
      S.tempLive.tick++;
      measureTemps({ gpu: S.tempLive.tick % 5 === 0, quiet: true });
    }, 3000);
    render();
  },
});
