// Algorithme local (gratuit, instantané) : transforme les données brutes en constats classés.
// Constat = { id, domain, severity: critical|warning|info|ok, title, detail, target, tutorial, actions[] }
// `target` des composants génériques reste une CLÉ stable (CPU, RAM, Températures, Stockage, Carte mère,
// Batterie, Démarrage…) : l'interface la traduit à l'affichage.
const { CATEGORY_META } = require('./categories');
const { L } = require('../i18n');

const GB = 1024 ** 3;
const daysSince = d => (d ? Math.floor((Date.now() - new Date(d).getTime()) / 86400000) : null);
const fmtDate = d => { const x = new Date(d); return isNaN(x) ? String(d || '?') : x.toLocaleString(L('fr-FR', 'en-GB'), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); };
const f = (domain, severity, title, detail, extra = {}) =>
  ({ id: `${domain}:${extra.code || title}:${extra.target || ''}`, domain, severity, title, detail, ...extra });

const RAM_TYPES = { 20: 'DDR', 21: 'DDR2', 24: 'DDR3', 26: 'DDR4', 34: 'DDR5', 35: 'LPDDR5' };
const isExternal = d => /USB|File Backed|Virtual|iSCSI|SD|MMC/i.test(d.BusType || '') || /virtual/i.test(d.Name || '');
const isSsd = d => d.MediaType === 'SSD' || d.BusType === 'NVMe';

// ---------- Contexte partagé (sert aussi aux tutos personnalisés) ----------
function buildContext(hw, profile) {
  const ctx = {};
  if (hw) {
    const gpus = (hw.gpus || []).filter(g => !/basic|virtual|remote|parsec|meta|dummy|idd/i.test(g.Name));
    const gpu = gpus.find(g => !/intel.*(hd|uhd|iris)|radeon\(tm\) graphics|radeon graphics/i.test(g.Name)) || gpus[0] || hw.gpus?.[0];
    ctx.gpuName = gpu?.Name; ctx.gpuDriverDate = gpu?.DriverDate; ctx.gpuDriverVersion = gpu?.DriverVersion;
    const mods = hw.ram?.modules || [];
    const t = mods.map(m => RAM_TYPES[m.SMBIOSMemoryType]).find(Boolean);
    const rated = Math.max(0, ...mods.map(m => m.Speed || 0));
    ctx.ramType = t || (rated >= 4800 ? 'DDR5' : rated >= 2133 ? 'DDR4' : rated ? 'DDR3' : null);
    ctx.ramRated = rated || null;
    ctx.ramConfigured = Math.min(...mods.map(m => m.ConfiguredClockSpeed || m.Speed || 0)) || null;
    ctx.ramSlotsUsed = mods.length;
    ctx.ramSlotsTotal = Math.max(hw.ram?.array?.MemoryDevices || profile?.ramSlots || 0, mods.length) || null;
    const maxKB = hw.ram?.array?.MaxCapacityEx || hw.ram?.array?.MaxCapacity;
    ctx.ramMaxGB = maxKB ? Math.round(maxKB / 1024 / 1024) : null;
    ctx.ramTotalGB = Math.round((hw.ram?.totalKB || 0) / 1024 / 1024);
    ctx.board = [hw.board?.Manufacturer, hw.board?.Product].filter(Boolean).join(' ');
    ctx.cpuName = hw.cpu?.Name?.trim();
    ctx.socket = hw.cpu?.SocketDesignation;
    // Portable : type de châssis 2 (mobile) ou batterie interne détectée
    ctx.isLaptop = [2, 8, 9, 10, 14].includes(hw.system?.PCSystemType) || !!hw.battery;
    ctx.systemDisk = hw.systemDisk || null;
  }
  if (profile) {
    ctx.osName = `${profile.os?.caption || 'Windows'} ${profile.os?.displayVersion || ''}`.trim();
    ctx.osBuild = profile.os?.build;
    ctx.win11Ready = win11Check(profile, ctx).ready;
  }
  return ctx;
}

// ---------- Composants ----------
function analyzeHardware(hw, ctx) {
  const out = [];
  const load = hw.cpuLoad ?? hw.cpu?.LoadPercentage;
  const seeApps = [{ label: L('Voir les applications', 'See apps'), action: 'goto', args: 'apps' }];
  if (load >= 90) out.push(f('hardware', 'warning', L('Processeur saturé', 'CPU maxed out'), L(`Charge CPU à ${load} %. Un logiciel monopolise le processeur.`, `CPU load at ${load} %. An app is hogging the processor.`), { target: 'CPU', tutorial: 'kill-hog', actions: seeApps }));

  const temps = (hw.temps || []).filter(t => t.C > 0 && t.C < 130);
  if (!temps.length) out.push(f('hardware', 'info', L('Températures non disponibles', 'Temperatures unavailable'), L('Windows n’expose pas les capteurs de température sur ce PC (ou il faut le mode administrateur).', 'Windows does not expose temperature sensors on this PC (or admin mode is needed).'), { target: 'Températures', tutorial: 'monitoring-tools' }));
  // Seuils selon le capteur : processeur/carte mère, carte graphique portable, disque
  const LIMITS = { zone: [78, 90], gpu: [85, 95], disk: [55, 60] };
  for (const t of temps) {
    const [warn, crit] = LIMITS[t.Kind] || LIMITS.zone;
    const what = t.Kind === 'gpu' ? L(`Carte graphique ${t.Zone}`, `Graphics card ${t.Zone}`) : t.Kind === 'disk' ? L(`Disque ${t.Zone}`, `Drive ${t.Zone}`) : L('Processeur / carte mère', 'CPU / motherboard');
    if (t.C >= crit) out.push(f('hardware', 'critical', L('Surchauffe', 'Overheating'), L(`${what} à ${t.C} °C.`, `${what} at ${t.C} °C.`), { target: 'Températures', tutorial: 'overheat' }));
    else if (t.C >= warn) out.push(f('hardware', 'warning', L('Température élevée', 'High temperature'), L(`${what} à ${t.C} °C.`, `${what} at ${t.C} °C.`), { target: 'Températures', tutorial: 'overheat' }));
  }

  const totalKB = hw.ram?.totalKB || 0, freeKB = hw.ram?.freeKB || 0;
  const used = totalKB ? Math.round((1 - freeKB / totalKB) * 100) : 0;
  if (used >= 90) out.push(f('hardware', 'critical', L('Mémoire vive presque pleine', 'RAM almost full'), L(`${used} % de la RAM utilisée : risque de ralentissements et de plantages.`, `${used} % of RAM in use: risk of slowdowns and crashes.`), { target: 'RAM', tutorial: 'kill-hog', actions: seeApps }));
  else if (used >= 80) out.push(f('hardware', 'warning', L('Mémoire vive chargée', 'RAM heavily used'), L(`${used} % de la RAM utilisée.`, `${used} % of RAM in use.`), { target: 'RAM' }));
  if (ctx.ramTotalGB && ctx.ramTotalGB < 8) out.push(f('hardware', 'warning', L('Peu de RAM', 'Low RAM'), L(`${ctx.ramTotalGB} Go : insuffisant pour du montage vidéo (16 Go conseillés).`, `${ctx.ramTotalGB} GB: not enough for video editing (16 GB recommended).`), { target: 'RAM', tutorial: 'ram-upgrade' }));
  else if (ctx.ramTotalGB && ctx.ramTotalGB < 16) out.push(f('hardware', 'info', L('RAM limite pour la vidéo', 'RAM borderline for video'), L(`${ctx.ramTotalGB} Go : correct pour un usage courant, juste pour le montage 4K.`, `${ctx.ramTotalGB} GB: fine for everyday use, tight for 4K editing.`), { target: 'RAM', tutorial: 'ram-upgrade' }));
  if (ctx.ramSlotsUsed === 1 && (ctx.ramSlotsTotal || 2) >= 2) out.push(f('hardware', 'warning', L('RAM en simple canal', 'Single-channel RAM'), L('Une seule barrette : bande passante mémoire divisée par deux. Une barrette identique en plus = gain notable.', 'Only one stick: memory bandwidth is halved. Adding an identical stick = noticeable gain.'), { target: 'RAM', tutorial: 'ram-upgrade' }));
  if (ctx.ramRated && ctx.ramConfigured && ctx.ramConfigured < ctx.ramRated * 0.9 && !ctx.isLaptop) out.push(f('hardware', 'info', L('RAM sous sa vitesse nominale', 'RAM below rated speed'), L(`Elle tourne à ${ctx.ramConfigured} MHz au lieu de ${ctx.ramRated} MHz (XMP/EXPO non activé ?).`, `It runs at ${ctx.ramConfigured} MHz instead of ${ctx.ramRated} MHz (XMP/EXPO not enabled?).`), { target: 'RAM', tutorial: 'ram-xmp' }));
  const sizes = new Set((hw.ram?.modules || []).map(m => `${m.Capacity}-${m.Speed}`));
  if (sizes.size > 1) out.push(f('hardware', 'info', L('Barrettes de RAM différentes', 'Mismatched RAM sticks'), L('Des barrettes de taille/vitesse différentes peuvent causer de l’instabilité.', 'Sticks of different size/speed can cause instability.'), { target: 'RAM', tutorial: 'ram-test' }));
  const commitPct = hw.ram?.commitTotalKB ? Math.round((1 - hw.ram.commitFreeKB / hw.ram.commitTotalKB) * 100) : 0;
  if (commitPct >= 90) out.push(f('hardware', 'warning', L('Mémoire virtuelle saturée', 'Virtual memory saturated'), L(`${commitPct} % de la mémoire validée est utilisée : les logiciels lourds peuvent planter.`, `${commitPct} % of committed memory in use: heavy apps may crash.`), { target: 'RAM', tutorial: 'pagefile' }));

  for (const d of hw.disks || []) {
    const name = d.Name || L('Disque', 'Drive');
    if (d.Health && d.Health !== 'Healthy') out.push(f('hardware', 'critical', L('Disque en mauvaise santé', 'Unhealthy drive'), L(`${name} : état « ${d.Health} ».`, `${name}: status “${d.Health}”.`), { target: name, tutorial: 'disk-health' }));
    if (d.Wear >= 80) out.push(f('hardware', 'warning', L('SSD usé', 'Worn SSD'), L(`${name} : usure ${d.Wear} %.`, `${name}: ${d.Wear} % wear.`), { target: name, tutorial: 'disk-health' }));
    if (d.Temp >= 65) out.push(f('hardware', 'warning', L('Disque chaud', 'Hot drive'), `${name}: ${d.Temp} °C.`, { target: name, tutorial: 'overheat' }));
    if ((d.ReadErr || 0) + (d.WriteErr || 0) > 0) out.push(f('hardware', 'warning', L('Erreurs de lecture/écriture', 'Read/write errors'), L(`${name} : ${d.ReadErr || 0} erreurs lecture, ${d.WriteErr || 0} écriture.`, `${name}: ${d.ReadErr || 0} read errors, ${d.WriteErr || 0} write errors.`), { target: name, tutorial: 'disk-health' }));
  }
  // Disque système = celui qui porte C: (sinon, s'il n'y a qu'un disque interne)
  const internal = (hw.disks || []).filter(d => !isExternal(d));
  const sys = internal.find(d => d.Name === hw.systemDisk) || (internal.length === 1 ? internal[0] : null);
  if (sys && sys.MediaType === 'HDD' && !isSsd(sys)) out.push(f('hardware', 'warning', L('Windows sur disque dur mécanique', 'Windows on a mechanical hard drive'), L('Le passage à un SSD est l’amélioration la plus visible possible.', 'Switching to an SSD is the most noticeable upgrade possible.'), { target: sys.Name, code: 'sys-hdd', tutorial: 'ssd-upgrade' }));
  for (const v of hw.volumes || []) {
    if (!v.Size) continue;
    const pct = Math.round((v.SizeRemaining / v.Size) * 100);
    const freeGB = Math.round(v.SizeRemaining / GB);
    if (pct < 8 || freeGB < 15) out.push(f('hardware', 'critical', L('Disque presque plein', 'Drive almost full'), L(`${v.DriveLetter}: seulement ${freeGB} Go libres (${pct} %).`, `${v.DriveLetter}: only ${freeGB} GB free (${pct} %).`), { target: `${v.DriveLetter}:`, tutorial: 'disk-space', actions: [{ label: L('Nettoyer', 'Clean up'), action: 'open', args: 'ms-settings:storagesense' }] }));
    else if (pct < 15) out.push(f('hardware', 'warning', L('Espace disque faible', 'Low disk space'), L(`${v.DriveLetter}: ${freeGB} Go libres (${pct} %).`, `${v.DriveLetter}: ${freeGB} GB free (${pct} %).`), { target: `${v.DriveLetter}:`, tutorial: 'disk-space' }));
  }

  for (const g of hw.gpus || []) {
    if (/virtual|remote|parsec|dummy|idd/i.test(g.Name)) continue;
    if (/basic display|de base/i.test(g.Name)) out.push(f('hardware', 'critical', L('Aucun pilote graphique', 'No graphics driver'), L('Windows utilise le pilote graphique de base : performances très faibles.', 'Windows is using the basic display driver: very poor performance.'), { target: g.Name, tutorial: 'gpu-driver' }));
    if (g.Status && g.Status !== 'OK') out.push(f('hardware', 'critical', L('Carte graphique en erreur', 'Graphics card error'), L(`${g.Name} : état ${g.Status}.`, `${g.Name}: status ${g.Status}.`), { target: g.Name, tutorial: 'gpu-driver' }));
    const age = daysSince(g.DriverDate);
    if (age > 365) out.push(f('hardware', 'warning', L('Pilote graphique ancien', 'Old graphics driver'), L(`${g.Name} : pilote de ${g.DriverDate} (${Math.round(age / 30)} mois).`, `${g.Name}: driver from ${g.DriverDate} (${Math.round(age / 30)} months).`), { target: g.Name, tutorial: 'gpu-driver' }));
    else if (age > 180) out.push(f('hardware', 'info', L('Pilote graphique à mettre à jour', 'Graphics driver could be updated'), L(`${g.Name} : pilote de ${g.DriverDate}.`, `${g.Name}: driver from ${g.DriverDate}.`), { target: g.Name, tutorial: 'gpu-driver' }));
  }

  const biosAge = daysSince(hw.bios?.Date);
  if (biosAge > 365 * 4) out.push(f('hardware', 'info', L('BIOS ancien', 'Old BIOS'), L(`BIOS du ${hw.bios.Date}. Une mise à jour peut améliorer la stabilité (avec précaution).`, `BIOS from ${hw.bios.Date}. An update can improve stability (carefully).`), { target: 'Carte mère' }));

  const b = hw.battery;
  if (b?.DesignCapacity && b?.FullChargeCapacity) {
    const health = Math.round((b.FullChargeCapacity / b.DesignCapacity) * 100);
    if (health < 70) out.push(f('hardware', 'warning', L('Batterie usée', 'Worn battery'), L(`Capacité restante : ${health} % de l’origine.`, `Remaining capacity: ${health} % of original.`), { target: 'Batterie' }));
  }
  return out;
}

// ---------- Logiciels actifs ----------
function analyzeProcesses(data) {
  const out = [];
  const memGB = x => Math.round((x / GB) * 10) / 10;
  for (const a of data.apps) {
    a.issues = [];
    if (a.notResponding) a.issues.push({ sev: 'critical', text: L('Ne répond plus (bloqué)', 'Not responding (frozen)') });
    if (a.cpu >= 40) a.issues.push({ sev: 'critical', text: L(`Utilise ${a.cpu} % du processeur`, `Uses ${a.cpu} % of the CPU`) });
    else if (a.cpu >= 15) a.issues.push({ sev: 'warning', text: L(`Utilise ${a.cpu} % du processeur`, `Uses ${a.cpu} % of the CPU`) });
    if (a.mem >= 4 * GB) a.issues.push({ sev: 'warning', text: L(`Occupe ${memGB(a.mem)} Go de RAM`, `Uses ${memGB(a.mem)} GB of RAM`) });
    else if (a.mem >= 2 * GB && a.category !== 'video') a.issues.push({ sev: 'info', text: L(`Occupe ${memGB(a.mem)} Go de RAM`, `Uses ${memGB(a.mem)} GB of RAM`) });
    if (a.plan === 'arriere' && a.category !== 'system' && a.category !== 'security' && a.cpu >= 8) a.issues.push({ sev: 'warning', text: L('Tourne en arrière-plan et fait travailler le PC', 'Runs in the background and keeps the PC busy') });
    if (a.path && /\\(temp|appdata\\local\\temp)\\/i.test(a.path) && !a.company) a.issues.push({ sev: 'warning', text: L('S’exécute depuis un dossier temporaire sans éditeur connu', 'Runs from a temp folder with no known publisher') });
    a.status = a.issues.some(i => i.sev === 'critical') ? 'critical' : a.issues.some(i => i.sev === 'warning') ? 'warning' : a.issues.length ? 'info' : 'ok';
    for (const i of a.issues.filter(i => i.sev !== 'info')) {
      out.push(f('apps', i.sev, i.text, `${a.description || a.name} (${catLabel(a.category)})`, {
        target: a.name, tutorial: 'kill-hog', actions: [{ label: L('Terminer', 'End'), action: 'kill', args: a.pids, confirm: L(`Fermer ${a.name} ? (le travail non sauvegardé sera perdu)`, `Close ${a.name}? (unsaved work will be lost)`) }] }));
    }
  }
  const enabled = data.startup.filter(s => s.enabled);
  const manage = [{ label: L('Gérer', 'Manage'), action: 'open', args: 'ms-settings:startupapps' }];
  if (enabled.length > 12) out.push(f('apps', 'warning', L('Trop de logiciels au démarrage', 'Too many startup apps'), L(`${enabled.length} programmes se lancent avec Windows.`, `${enabled.length} programs start with Windows.`), { target: 'Démarrage', code: 'startup', tutorial: 'startup-cleanup', actions: manage }));
  else if (enabled.length > 7) out.push(f('apps', 'info', L('Démarrage chargé', 'Busy startup'), L(`${enabled.length} programmes se lancent avec Windows.`, `${enabled.length} programs start with Windows.`), { target: 'Démarrage', code: 'startup', tutorial: 'startup-cleanup' }));
  const gone = data.startup.filter(s => s.missing);
  if (gone.length) out.push(f('apps', 'info', L('Restes de logiciels désinstallés', 'Leftovers of uninstalled apps'), L(`${gone.length} ligne(s) de démarrage pointent vers un programme qui n’existe plus : ${gone.map(s => s.Name).join(', ')}. Sans danger, mais inutiles.`, `${gone.length} startup entr(ies) point to a program that no longer exists: ${gone.map(s => s.Name).join(', ')}. Harmless but useless.`), { target: 'Démarrage', code: 'startup-gone', actions: [{ label: L('Nettoyer', 'Clean up'), action: 'remove-startup-leftovers', args: gone.map(s => s.Name), confirm: L(`Retirer ${gone.length} ligne(s) inutile(s) du démarrage ?`, `Remove ${gone.length} useless startup entr(ies)?`) }] }));
  const avs = data.apps.filter(a => a.category === 'security' && !/msmpeng|nissrv|securityhealth|mpdefender|smartscreen/i.test(a.name));
  const vendors = new Set(avs.map(a => (a.company || a.name).split(' ')[0].toLowerCase()));
  if (vendors.size > 1) out.push(f('apps', 'warning', L('Plusieurs antivirus actifs', 'Several antivirus programs running'), L(`${avs.map(a => a.name).join(', ')} : ils se gênent et ralentissent le PC.`, `${avs.map(a => a.name).join(', ')}: they conflict and slow the PC down.`), { target: 'Sécurité' }));
  return out;
}
function catLabel(id) { const m = CATEGORY_META()[id]; return m ? m.label : id; }

// ---------- Mises à jour ----------
function analyzeUpdates(u, wu, winget) {
  const out = [];
  const build = Number(u.os?.build);
  if (build && build < 22000) out.push(f('updates', 'critical', L('Windows 10 n’est plus supporté', 'Windows 10 is no longer supported'), L('Fin du support le 14/10/2025 (ESU grand public terminé le 13/10/2026). Plus aucun correctif de sécurité.', 'Support ended on 14 Oct 2025 (consumer ESU ended 13 Oct 2026). No more security fixes.'), { target: 'Windows', tutorial: 'win11-upgrade' }));
  else if (build && build < 26200) out.push(f('updates', 'warning', L('Version de Windows 11 en fin de support', 'Windows 11 version out of support'), L(`Version ${u.os.displayVersion} (build ${build}) : passe à la 25H2 ou plus récente.`, `Version ${u.os.displayVersion} (build ${build}): move to 25H2 or newer.`), { target: 'Windows', tutorial: 'windows-update' }));
  const last = u.hotfixes?.[0]?.Date;
  const age = daysSince(last);
  if (age > 60) out.push(f('updates', 'warning', L('Pas de mise à jour récente', 'No recent update'), L(`Dernière mise à jour Windows installée il y a ${age} jours (${last}).`, `Last Windows update installed ${age} days ago (${last}).`), { target: 'Windows Update', tutorial: 'windows-update' }));
  if (u.rebootPending) out.push(f('updates', 'warning', L('Redémarrage requis', 'Restart required'), L('Des mises à jour attendent un redémarrage.', 'Updates are waiting for a restart.'), { target: 'Windows Update' }));
  if (wu) {
    for (const x of wu.updates) {
      const crit = /critical|important/i.test(x.severity || '');
      out.push(f('updates', crit ? 'critical' : x.driver ? 'info' : 'warning', x.driver ? L('Pilote disponible', 'Driver available') : L('Mise à jour Windows disponible', 'Windows update available'), x.title, { target: x.title, tutorial: 'windows-update', actions: [{ label: L('Installer', 'Install'), action: 'open', args: 'ms-settings:windowsupdate' }] }));
    }
  }
  for (const it of winget?.items || []) {
    out.push(f('updates', 'info', L('Logiciel à mettre à jour', 'App update available'), `${it.name}: ${it.version} → ${it.available}`, { target: it.name, tutorial: 'software-update', actions: [{ label: L('Mettre à jour', 'Update'), action: 'winget', args: it.id }] }));
  }
  for (const d of u.drivers || []) {
    if (d.DeviceClass === 'DISPLAY' && daysSince(d.Date) > 365) out.push(f('updates', 'warning', L('Pilote graphique ancien', 'Old graphics driver'), `${d.DeviceName}: ${d.Date}`, { target: d.DeviceName, tutorial: 'gpu-driver' }));
  }
  return out;
}

// ---------- Sécurité ----------
function analyzeSecurity(s) {
  const out = [];
  const d = s.defender || {};
  const thirdParty = (s.av || []).filter(a => !/defender/i.test(a.displayName));
  const anyActive = d.RealTimeProtectionEnabled || thirdParty.some(a => a.enabled);
  const svc = s.defenderService;
  const why = !s.defender && svc ? L(` Le service Microsoft Defender est « ${svc.Status === 'Stopped' ? 'arrêté' : svc.Status} » (démarrage : ${svc.StartType}).`, ` The Microsoft Defender service is “${svc.Status}” (startup: ${svc.StartType}).`) : '';
  if (!anyActive) out.push(f('security', 'critical', L('Aucune protection en temps réel', 'No real-time protection'), L('Ni Microsoft Defender ni un autre antivirus ne protège le PC en continu.', 'Neither Microsoft Defender nor another antivirus is protecting the PC continuously.') + why, { target: 'Antivirus', tutorial: 'defender', actions: [{ label: L('Ouvrir Sécurité Windows', 'Open Windows Security'), action: 'open', args: 'windowsdefender://threat' }] }));
  for (const a of thirdParty) if (!a.upToDate) out.push(f('security', 'warning', L('Antivirus pas à jour', 'Antivirus out of date'), L(`${a.displayName} : signatures périmées.`, `${a.displayName}: outdated signatures.`), { target: a.displayName }));
  if (!thirdParty.length && d.AntivirusSignatureAge > 3) out.push(f('security', 'warning', L('Signatures antivirus anciennes', 'Old antivirus signatures'), L(`Dernière mise à jour il y a ${d.AntivirusSignatureAge} jours.`, `Last update ${d.AntivirusSignatureAge} days ago.`), { target: 'Defender', actions: [{ label: L('Mettre à jour', 'Update'), action: 'scan', args: 'signatures' }] }));
  if (!thirdParty.length && d.QuickScanAge > 14) out.push(f('security', 'info', L('Pas d’analyse récente', 'No recent scan'), d.QuickScanAge > 3000 ? L('Aucune analyse rapide n’a encore été faite.', 'No quick scan has ever been run.') : L(`Dernière analyse rapide il y a ${d.QuickScanAge} jours.`, `Last quick scan ${d.QuickScanAge} days ago.`), { target: 'Defender', actions: [{ label: L('Analyse rapide', 'Quick scan'), action: 'scan', args: 'quick' }] }));
  // Programmes qui se relancent seuls (tâches planifiées, raccourcis, registre) : la vraie source d'une menace qui revient
  const persist = s.persistence || [];
  for (const p of persist) {
    const kind = { task: L('Tâche planifiée', 'Scheduled task'), lnk: L('Raccourci de démarrage', 'Startup shortcut'), run: L('Lancement auto (registre)', 'Auto-start (registry)') }[p.kind];
    out.push(f('security', p.level, L('Programme malveillant qui se relance', 'Malicious program that relaunches itself'), L(`${kind} « ${p.name} » : ${p.why}.`, `${kind} “${p.name}”: ${p.why}.`), { target: p.name, actions: [{ label: L('Supprimer', 'Remove'), action: 'remove-persistence', args: { kind: p.kind, id: p.id }, confirm: L(`Supprimer « ${p.name} » ? Une copie est gardée en quarantaine.`, `Remove “${p.name}”? A copy is kept in quarantine.`) }] }));
  }
  // Menaces regroupées par nom : une ligne par menace, pas une par détection
  for (const g of groupThreats(s.threats)) {
    const last = fmtDate(g.last);
    if (!g.handled) out.push(f('security', 'critical', L('Menace NON traitée', 'Threat NOT handled'), L(`${g.name} — détectée ${g.count} fois, dernière le ${last}. Defender n’a pas pu la supprimer.`, `${g.name} — detected ${g.count} times, last on ${last}. Defender could not remove it.`), { target: g.name, tutorial: 'defender', actions: [{ label: L('Analyse complète', 'Full scan'), action: 'scan', args: 'full' }, { label: L('Sécurité Windows', 'Windows Security'), action: 'open', args: 'windowsdefender://history' }] }));
    else if (g.recurring && !persist.length) out.push(f('security', 'warning', L('Menace qui revient', 'Recurring threat'), L(`${g.name} — bloquée ${g.count} fois (dernière le ${last}). Defender la bloque à chaque fois, mais quelque chose la relance : lance une analyse complète.`, `${g.name} — blocked ${g.count} times (last on ${last}). Defender blocks it each time but something relaunches it: run a full scan.`), { target: g.name, actions: [{ label: L('Analyse complète', 'Full scan'), action: 'scan', args: 'full' }] }));
    else if (g.recurring) { /* déjà expliqué par la persistance trouvée ci-dessus */ }
    else if (daysSince(g.last) <= 7) out.push(f('security', 'info', L('Menace bloquée', 'Threat blocked'), L(`${g.name} — supprimée par Defender le ${last}. Rien à faire.`, `${g.name} — removed by Defender on ${last}. Nothing to do.`), { target: g.name }));
  }
  for (const p of s.firewall || []) if (!p.Enabled) out.push(f('security', 'critical', L('Pare-feu désactivé', 'Firewall disabled'), L(`Profil ${p.Name}.`, `${p.Name} profile.`), { target: 'Pare-feu', actions: [{ label: L('Ouvrir le pare-feu', 'Open firewall'), action: 'open', args: 'windowsdefender://network' }] }));
  if (s.uac === 0) out.push(f('security', 'warning', L('Contrôle de compte (UAC) désactivé', 'User Account Control (UAC) disabled'), L('N’importe quel programme peut modifier le système sans demander.', 'Any program can change the system without asking.'), { target: 'UAC' }));
  for (const x of s.suspicious || []) {
    if (x.signed !== 'Valid') out.push(f('security', 'warning', L('Programme non signé dans un dossier sensible', 'Unsigned program in a sensitive folder'), `${x.name} — ${x.path}`, { target: x.name, actions: [{ label: L('Analyser ce fichier', 'Scan this file'), action: 'scan', args: 'custom', path: x.path }] }));
  }
  return out;
}

// Regroupe l'historique Defender par nom de menace
function groupThreats(threats) {
  const m = new Map();
  for (const t of threats || []) {
    const g = m.get(t.name) || { name: t.name, count: 0, last: null, handled: true, dates: [] };
    g.count++; g.dates.push(t.When);
    if (!g.last || t.When > g.last) g.last = t.When;
    if (!t.ActionSuccess || t.active) g.handled = false;
    m.set(t.name, g);
  }
  // « Revient » = au moins 3 détections sur les 7 derniers jours
  return [...m.values()].map(g => ({ ...g, recurring: g.dates.filter(d => daysSince(d) <= 7).length >= 3 }))
    .sort((a, b) => String(b.last).localeCompare(String(a.last)));
}

// ---------- Profil / Windows 11 ----------
function win11Check(p, ctx) {
  const cpu = (ctx.cpuName || '').toLowerCase();
  let cpuOk = null;
  const intel = /i[3579]-(\d{4,5})/.exec(cpu);
  if (intel) cpuOk = Number(intel[1].length === 5 ? intel[1].slice(0, 2) : intel[1][0]) >= 8;
  const ryzen = /ryzen \d (pro )?(\d)\d{3}/.exec(cpu);
  if (ryzen) cpuOk = Number(ryzen[2]) >= 2 && !/2[0-9]{2}0g|2200u|2500u/.test(cpu);
  if (/core ultra|core\(tm\) [3579] |i[3579]-1[0-4]\d{3}|ryzen.*[5-9]\d{3}|ryzen ai/.test(cpu)) cpuOk = true;
  const tpmOk = p.tpm ? String(p.tpm.SpecVersion || '').startsWith('2.0') : null;
  const checks = [
    { label: L('Processeur compatible (Intel 8e gén. / Ryzen 2000+)', 'Compatible CPU (Intel 8th gen / Ryzen 2000+)'), ok: cpuOk },
    { label: 'TPM 2.0', ok: tpmOk, hint: tpmOk === null ? L('Lecture possible uniquement en mode administrateur', 'Readable only in admin mode') : null },
    { label: L('Démarrage UEFI', 'UEFI boot'), ok: p.firmware ? /uefi/i.test(p.firmware) : null },
    { label: 'Secure Boot', ok: p.secureBoot ?? (p.secureBootReg != null ? p.secureBootReg === 1 : null) },
    { label: L('RAM ≥ 4 Go', 'RAM ≥ 4 GB'), ok: ctx.ramTotalGB ? ctx.ramTotalGB >= 4 : null },
  ];
  return { checks, ready: checks.every(c => c.ok !== false) };
}

function analyzeProfile(p, ctx) {
  const out = [];
  const plan = (p.powerPlanName || '').toLowerCase();
  if (/économie|economie|saver|énergie/.test(plan)) out.push(f('boost', 'warning', L('Mode économie d’énergie actif', 'Power saver mode on'), L('Le processeur est bridé.', 'The CPU is throttled.'), { target: 'Alimentation', tutorial: 'power-plan', actions: [{ label: L('Passer en performances élevées', 'Switch to high performance'), action: 'powerplan', args: 'high' }] }));
  const tempGB = ((p.tempBytes || 0) + (p.winTempBytes || 0)) / GB;
  if (tempGB > 1) out.push(f('boost', tempGB > 5 ? 'warning' : 'info', L('Fichiers temporaires', 'Temporary files'), L(`${tempGB.toFixed(1)} Go de fichiers temporaires peuvent être supprimés.`, `${tempGB.toFixed(1)} GB of temporary files can be deleted.`), { target: 'Fichiers temporaires', actions: [{ label: L('Nettoyer', 'Clean up'), action: 'clean-temp', confirm: L('Supprimer les fichiers temporaires de plus de 24 h ?', 'Delete temporary files older than 24 h?') }] }));
  if (p.gameMode === 0) out.push(f('boost', 'info', L('Mode Jeu désactivé', 'Game Mode off'), L('Le mode Jeu donne la priorité au logiciel au premier plan.', 'Game Mode prioritises the foreground app.'), { target: 'Mode Jeu', actions: [{ label: L('Ouvrir', 'Open'), action: 'open', args: 'ms-settings:gaming-gamemode' }] }));
  if (p.hags !== 2 && /nvidia|geforce|radeon rx|rtx|gtx|arc a/i.test(ctx.gpuName || '')) out.push(f('boost', 'info', L('Planification GPU matérielle désactivée', 'Hardware GPU scheduling off'), L('Peut réduire la latence (cartes récentes).', 'Can reduce latency (recent cards).'), { target: 'GPU', actions: [{ label: L('Ouvrir', 'Open'), action: 'open', args: 'ms-settings:display-advancedgraphics' }] }));
  return out;
}

// ---------- Score global ----------
function healthScore(findings) {
  const n = s => findings.filter(x => x.severity === s).length;
  return Math.max(0, Math.round(100 - Math.min(60, n('critical') * 10) - Math.min(30, n('warning') * 3) - Math.min(10, n('info') * 0.5)));
}

module.exports = { buildContext, analyzeHardware, analyzeProcesses, analyzeUpdates, analyzeSecurity, analyzeProfile, win11Check, healthScore, RAM_TYPES, isExternal, isSsd };
