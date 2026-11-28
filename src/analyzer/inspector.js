// Inspecteur : vérification ciblée d'UNE pièce ou d'UN logiciel + conseils d'ajout (après analyse globale).
// Fonctionne pour n'importe quelle config (portable ou tour, 1 à 8 barrettes, plusieurs GPU/disques, disques USB).
const { win11Check, isExternal, isSsd } = require('./rules');
const { L } = require('../i18n');

const GB = 1024 ** 3;
const daysSince = d => (d ? Math.floor((Date.now() - new Date(d).getTime()) / 86400000) : null);
const isIntegrated = n => /intel.*(hd|uhd|iris)|radeon\(tm\) graphics|radeon graphics|vega \d+ graphics|microsoft basic/i.test(n || '');
const isVirtual = n => /virtual|remote|parsec|meta|dummy|idd|basic render/i.test(n || '');
const worst = list => list.reduce((w, s) => (rank(s) < rank(w) ? s : w), 'ok');
function rank(s) { return { critical: 0, warning: 1, info: 2, ok: 3, unknown: 4 }[s] ?? 4; }
const search = q => `https://www.google.com/search?q=${encodeURIComponent(q)}`;
const Go = () => L('Go', 'GB');
const TDR_CODES = ['141', '117', '193', '1a8', '1a1', '1b8'];

function intelGen(cpu) {
  const m = /i[3579]-(\d{4,5})/i.exec(cpu || '');
  if (!m) return null;
  return m[1].length === 5 ? Number(m[1].slice(0, 2)) : Number(m[1][0]);
}
function diskKind(d) {
  if (d.BusType === 'NVMe') return L('SSD NVMe', 'NVMe SSD');
  if (d.MediaType === 'HDD') return L('Disque dur', 'Hard drive');
  if (d.MediaType === 'SSD') return L('SSD SATA', 'SATA SSD');
  return L('Disque', 'Drive');
}

// ---------- Liste des pièces (pour dessiner le schéma) ----------
function partsOverview(state, ctx) {
  const hw = state.hardware;
  if (!hw) return null;
  const fs = state.findings.hardware || [];
  const st = re => worst(fs.filter(f => re.test(f.target || '')).map(f => f.severity));
  const parts = [];
  parts.push({ id: 'cpu', kind: 'cpu', name: ctx.cpuName || L('Processeur', 'Processor'), sub: L(`${hw.cpu?.NumberOfCores} cœurs / ${hw.cpu?.NumberOfLogicalProcessors} threads`, `${hw.cpu?.NumberOfCores} cores / ${hw.cpu?.NumberOfLogicalProcessors} threads`), status: st(/^CPU$/) });
  hw.gpus.forEach((g, i) => {
    if (isVirtual(g.Name)) return;
    const integ = isIntegrated(g.Name);
    parts.push({ id: `gpu:${i}`, kind: 'gpu', integrated: integ, name: g.Name, sub: integ ? L('Graphique intégré', 'Integrated graphics') : L('Carte graphique dédiée', 'Dedicated graphics card'), status: worst(fs.filter(f => f.target === g.Name).map(f => f.severity)) });
  });
  const slots = Math.min(16, Math.max(ctx.ramSlotsTotal || 0, hw.ram.modules.length, 1));
  for (let i = 0; i < slots; i++) {
    const m = hw.ram.modules[i];
    parts.push({ id: `ramslot:${i}`, kind: 'ram', empty: !m, name: m ? `${Math.round(m.Capacity / GB)} ${Go()} ${ctx.ramType || ''}` : L('Emplacement libre', 'Empty slot'), sub: m ? `${m.ConfiguredClockSpeed || m.Speed} MHz · ${m.DeviceLocator || ''}` : L('Aucune barrette', 'No stick'), status: m ? st(/^RAM$/) : 'unknown' });
  }
  const internal = hw.disks.filter(d => !isExternal(d));
  hw.disks.forEach((d, i) => {
    const ext = isExternal(d);
    const isSys = d.Name === hw.systemDisk || (!hw.systemDisk && internal.length === 1 && !ext);
    parts.push({ id: `disk:${i}`, kind: 'disk', media: d.MediaType, bus: d.BusType, external: ext, system: isSys, name: d.Name,
      sub: `${diskKind(d)}${ext ? L(' externe', ' (external)') : ''} · ${Math.round(d.Size / GB)} ${Go()}`,
      status: worst(fs.filter(f => f.target === d.Name || (isSys && /^[A-Z]:$/.test(f.target || ''))).map(f => f.severity)) });
  });
  parts.push({ id: 'board', kind: 'board', name: ctx.board || L('Carte mère', 'Motherboard'), sub: `BIOS ${hw.bios?.SMBIOSBIOSVersion || '?'} (${hw.bios?.Date || '?'})`, status: st(/Carte mère/) });
  const ts = st(/Températures/);
  parts.push({ id: 'cooling', kind: 'cooling', name: L('Refroidissement', 'Cooling'), sub: hw.temps.length ? `${Math.max(...hw.temps.map(t => t.C))} °C max` : L('Ventilateurs & dissipateurs', 'Fans & heatsinks'), status: ts === 'info' ? 'ok' : ts });
  if (ctx.isLaptop) parts.push({ id: 'battery', kind: 'battery', name: L('Batterie', 'Battery'), sub: hw.battery ? L(`${hw.battery.EstimatedChargeRemaining ?? '?'} % de charge`, `${hw.battery.EstimatedChargeRemaining ?? '?'} % charged`) : L('Non détectée', 'Not detected'), status: st(/Batterie/) });
  else parts.push({ id: 'psu', kind: 'psu', name: L('Alimentation', 'Power supply'), sub: L('Puissance à relever sur l’étiquette', 'Read the wattage on its label'), status: 'unknown' });
  const build = Number(state.profile?.os?.build || ctx.osBuild || 0);
  parts.push({ id: 'os', kind: 'os', name: ctx.osName || 'Windows', sub: build ? `Build ${build}` : '', status: build && build < 22000 ? 'critical' : build && build < 26200 ? 'warning' : 'ok' });
  return parts;
}

function globalDone(state) {
  return ['hardware', 'apps', 'updates', 'security', 'profile'].every(k => state[k]);
}

// ---------- Conseils d'ajout / de non-ajout (seulement après analyse globale) ----------
function suggestions(state, ctx) {
  const hw = state.hardware;
  if (!hw || !globalDone(state)) return [];
  const out = [];
  const form = ctx.isLaptop ? 'SO-DIMM' : 'DIMM';
  const ddr = ctx.ramType === 'DDR3' && ctx.isLaptop ? L('DDR3L (1,35 V, compatible DDR3)', 'DDR3L (1.35 V, DDR3 compatible)') : ctx.ramType || L('même type', 'same type');
  const slots = Math.max(ctx.ramSlotsTotal || 0, hw.ram.modules.length);
  const empty = slots - hw.ram.modules.length;
  const max = ctx.ramMaxGB || null;
  const target = Math.min(max || 32, ctx.isLaptop && ctx.ramType === 'DDR3' ? 16 : 32);
  if (ctx.ramTotalGB < 16) {
    if (empty > 0) {
      const per = hw.ram.modules[0] ? Math.round(hw.ram.modules[0].Capacity / GB) : 8;
      out.push({ id: 'sug:ram-add', anchor: `ramslot:${hw.ram.modules.length}`, verdict: 'add', priority: 1, title: L('Ajouter une barrette de RAM', 'Add a RAM stick'), spec: `${per} ${Go()} ${ddr} ${form} ${ctx.ramRated || ''} MHz`, why: L(`Un emplacement est libre : +${per} Go${hw.ram.modules.length === 1 ? ' et passage en double canal' : ''}.`, `A slot is free: +${per} GB${hw.ram.modules.length === 1 ? ' and dual-channel mode' : ''}.`) });
    } else if (target > ctx.ramTotalGB && slots > 0) {
      const each = Math.max(4, Math.round(target / slots));
      out.push({ id: 'sug:ram-replace', anchor: 'ramslot:0', verdict: 'add', priority: 2, title: L(`Passer à ${target} Go de RAM`, `Go to ${target} GB of RAM`), spec: L(`Kit ${slots} × ${each} Go ${ddr} ${form} ${ctx.ramRated || ''} MHz`, `Kit ${slots} × ${each} GB ${ddr} ${form} ${ctx.ramRated || ''} MHz`), why: L(`Tous les emplacements sont pris : remplacer les ${ctx.ramTotalGB} Go actuels.${max ? ` Maximum supporté : ${max} Go.` : ''}`, `All slots are used: replace the current ${ctx.ramTotalGB} GB.${max ? ` Supported maximum: ${max} GB.` : ''}`) });
    }
  } else {
    out.push({ id: 'sug:ram-skip', anchor: 'ramslot:0', verdict: 'skip', priority: 9, title: L('Pas besoin de plus de RAM', 'No need for more RAM'), why: L(`${ctx.ramTotalGB} Go suffisent pour un usage courant et du montage HD.`, `${ctx.ramTotalGB} GB is enough for everyday use and HD editing.`) });
  }
  if (max && ctx.ramTotalGB >= max) out.push({ id: 'sug:ram-max', anchor: 'ramslot:0', verdict: 'skip', priority: 9, title: L('RAM déjà au maximum', 'RAM already at maximum'), why: L(`La carte mère n’accepte pas plus de ${max} Go.`, `The motherboard does not accept more than ${max} GB.`) });

  hw.disks.forEach((d, i) => {
    if (isExternal(d) || d.MediaType !== 'HDD' || isSsd(d)) return;
    const isSys = d.Name === hw.systemDisk || hw.disks.filter(x => !isExternal(x)).length === 1;
    if (isSys) out.push({ id: `sug:ssd:${i}`, anchor: `disk:${i}`, verdict: 'add', priority: 0, title: L('Remplacer par un SSD', 'Replace with an SSD'), spec: ctx.isLaptop ? L('SSD 2,5" SATA III (= SATA 6 Gb/s), épaisseur 7 mm, 500 Go à 1 To', '2.5" SATA III SSD (= SATA 6 Gb/s), 7 mm thick, 500 GB to 1 TB') : L('SSD NVMe M.2 2280 (si port M.2) ou SSD 2,5" SATA III, 1 To', 'NVMe M.2 2280 SSD (if M.2 slot) or 2.5" SATA III SSD, 1 TB'), why: L('Windows est sur ce disque dur mécanique : démarrage et logiciels 5 à 10× plus rapides avec un SSD.', 'Windows is on this mechanical drive: boot and apps 5-10× faster with an SSD.') });
    else out.push({ id: `sug:hdd-keep:${i}`, anchor: `disk:${i}`, verdict: 'skip', priority: 8, title: L('Disque de stockage : pas urgent', 'Storage drive: not urgent'), why: L('Disque secondaire (fichiers) : un disque dur suffit pour stocker, sauf pour les rushs en cours de montage.', 'Secondary (data) drive: a hard drive is fine for storage, except for footage you are editing.') });
  });
  if (!ctx.isLaptop && !hw.disks.some(d => d.BusType === 'NVMe')) out.push({ id: 'sug:nvme', anchor: 'board', verdict: 'add', priority: 3, title: L('Ajouter un SSD NVMe', 'Add an NVMe SSD'), spec: L('SSD NVMe M.2 2280 PCIe (génération selon la carte mère)', 'NVMe M.2 2280 PCIe SSD (generation per motherboard)'), why: L('Idéal pour Windows, le cache et les rushs de montage, si la carte mère a un port M.2.', 'Ideal for Windows, cache and editing footage, if the motherboard has an M.2 slot.') });

  const gen = intelGen(ctx.cpuName);
  const ageY = daysSince(hw.bios?.Date) ? daysSince(hw.bios.Date) / 365 : null;
  const hot = hw.temps.some(t => t.C >= 78);
  if (hot || (ageY && ageY > 4)) out.push({ id: 'sug:paste', anchor: 'cooling', verdict: 'add', priority: 4, title: L('Nettoyage + pâte thermique', 'Clean-up + thermal paste'), spec: L('Pâte thermique non conductrice (ex. Arctic MX-4 / MX-6) + bombe d’air sec', 'Non-conductive thermal paste (e.g. Arctic MX-4 / MX-6) + compressed air'), why: hot ? L('Températures élevées détectées.', 'High temperatures detected.') : L(`PC d’environ ${Math.round(ageY)} ans : la pâte d’origine est probablement sèche.`, `PC about ${Math.round(ageY)} years old: the original paste is probably dry.`) });

  const dedIdx = hw.gpus.findIndex(g => !isIntegrated(g.Name) && !isVirtual(g.Name));
  if (ctx.isLaptop) {
    out.push({ id: 'sug:gpu-skip', anchor: dedIdx >= 0 ? `gpu:${dedIdx}` : 'gpu:0', verdict: 'skip', priority: 9, title: L('Carte graphique non remplaçable', 'Graphics card not replaceable'), why: L('Sur un portable, la puce graphique est soudée à la carte mère.', 'On a laptop the graphics chip is soldered to the motherboard.') });
    out.push({ id: 'sug:cpu-skip', anchor: 'cpu', verdict: 'skip', priority: 9, title: L('Processeur non remplaçable', 'CPU not replaceable'), why: L('Soudé sur la carte mère d’un portable.', 'Soldered to a laptop motherboard.') });
    const b = hw.battery;
    if (b?.DesignCapacity && b?.FullChargeCapacity && b.FullChargeCapacity / b.DesignCapacity < 0.7) out.push({ id: 'sug:battery', anchor: 'battery', verdict: 'add', priority: 5, title: L('Remplacer la batterie', 'Replace the battery'), spec: L(`Batterie compatible ${hw.system?.Manufacturer || ''} ${hw.system?.Model || ''} (même référence et tension)`, `Battery compatible with ${hw.system?.Manufacturer || ''} ${hw.system?.Model || ''} (same part number and voltage)`), why: L(`Elle ne garde que ${Math.round(b.FullChargeCapacity / b.DesignCapacity * 100)} % de sa capacité.`, `It only holds ${Math.round(b.FullChargeCapacity / b.DesignCapacity * 100)} % of its capacity.`) });
  } else {
    if (dedIdx < 0) out.push({ id: 'sug:gpu-add', anchor: 'board', verdict: 'add', priority: 6, title: L('Ajouter une carte graphique', 'Add a graphics card'), spec: L('Carte PCIe x16 adaptée à ton alimentation (vérifier la puissance et la longueur du boîtier)', 'PCIe x16 card suited to your power supply (check wattage and case length)'), why: L('Seul le graphique intégré est présent : une carte dédiée accélère fortement le montage et les jeux.', 'Only integrated graphics: a dedicated card greatly speeds up editing and gaming.') });
    if (gen && gen < 8) out.push({ id: 'sug:platform', anchor: 'cpu', verdict: 'skip', priority: 8, title: L('Changer seulement le processeur : déconseillé', 'Replacing only the CPU: not advised'), why: L('Plateforme ancienne : un nouveau CPU demande aussi carte mère + RAM. Mieux vaut SSD + RAM d’abord.', 'Old platform: a new CPU also needs a new motherboard + RAM. SSD + RAM first.') });
    out.push({ id: 'sug:psu-check', anchor: 'psu', verdict: 'skip', priority: 9, title: L('Alimentation : ne pas changer sans raison', 'Power supply: do not change without reason'), why: L('À remplacer seulement si tu ajoutes une carte graphique plus gourmande ou en cas de coupures sous charge.', 'Only replace it if you add a more power-hungry graphics card or get shutdowns under load.') });
  }
  if (gen && gen < 8 && ctx.isLaptop) out.push({ id: 'sug:budget', anchor: 'os', verdict: 'skip', priority: 7, title: L('Limiter les dépenses sur ce PC', 'Limit spending on this PC'), why: L('Processeur trop ancien pour Windows 11 : au-delà d’un SSD et de RAM, mieux vaut économiser pour un PC plus récent.', 'CPU too old for Windows 11: beyond an SSD and RAM, better save for a newer PC.') });
  return out.sort((a, b) => a.priority - b.priority);
}

// ---------- Vérification d'une pièce ----------
function inspectPart(id, state, ctx) {
  const hw = state.hardware;
  if (!hw) throw new Error(L('Analyse les composants d’abord', 'Analyse the components first'));
  const [kind, idxS] = id.split(':');
  const idx = Number(idxS);
  const checks = [];
  const C = (label, s, detail) => checks.push({ label, state: s, detail });
  const res = { id, kind, checks, advice: [], tutorials: [], specs: [], replacement: null };
  const laptop = ctx.isLaptop;
  const ev = state.crashes?.events || [];
  const needCrash = L('Lance le diagnostic des crashs pour le savoir', 'Run the crash diagnosis to find out');

  switch (kind) {
    case 'cpu': {
      const cpu = hw.cpu || {};
      const gen = intelGen(ctx.cpuName);
      res.name = ctx.cpuName;
      res.specs = [[L('Cœurs / threads', 'Cores / threads'), `${cpu.NumberOfCores} / ${cpu.NumberOfLogicalProcessors}`], [L('Fréquence', 'Frequency'), `${(cpu.MaxClockSpeed / 1000).toFixed(2)} GHz`], ['Socket', ctx.socket || '—'], [L('Cache L3', 'L3 cache'), cpu.L3CacheSize ? `${cpu.L3CacheSize / 1024} ${L('Mo', 'MB')}` : '—']];
      const load = hw.cpuLoad ?? cpu.LoadPercentage ?? 0;
      C(L('Charge actuelle', 'Current load'), load >= 90 ? 'critical' : load >= 70 ? 'warning' : 'ok', `${load} %`);
      const t = hw.temps.length ? Math.max(...hw.temps.map(x => x.C)) : null;
      C(L('Température', 'Temperature'), t == null ? 'unknown' : t >= 90 ? 'critical' : t >= 78 ? 'warning' : 'ok', t == null ? L('Capteur non lisible (HWiNFO conseillé)', 'Sensor not readable (HWiNFO recommended)') : `${t} °C`);
      if (gen) C(L('Génération', 'Generation'), gen < 8 ? 'warning' : 'ok', L(`Intel ${gen}e génération${gen < 8 ? ' — non compatible Windows 11' : ''}`, `Intel ${gen}th gen${gen < 8 ? ' — not Windows 11 compatible' : ''}`));
      if (cpu.NumberOfCores <= 2) C(L('Puissance pour le montage vidéo', 'Power for video editing'), 'warning', L('2 cœurs : export lent, utilise des proxys et l’encodage matériel', '2 cores: slow exports, use proxies and hardware encoding'));
      res.replacement = laptop ? { verdict: 'impossible', title: L('Non remplaçable', 'Not replaceable'), why: L('Le processeur d’un portable est soudé à la carte mère.', 'A laptop CPU is soldered to the motherboard.') }
        : { verdict: gen && gen < 8 ? 'not-worth' : 'possible', title: `Socket ${ctx.socket || '?'}`, spec: L(`Uniquement un processeur ${ctx.socket || ''} listé dans la « CPU support list » de ${ctx.board}`, `Only a ${ctx.socket || ''} CPU listed in the “CPU support list” of ${ctx.board}`), link: search(`${ctx.board} CPU support list`) };
      res.advice.push(L('Ferme les logiciels gourmands en arrière-plan avant un export.', 'Close heavy background apps before an export.'));
      res.tutorials = ['overheat', 'kill-hog'];
      break;
    }
    case 'gpu': {
      const g = hw.gpus[idx];
      if (!g) throw new Error(L('Carte graphique introuvable', 'Graphics card not found'));
      const age = daysSince(g.DriverDate);
      const integ = isIntegrated(g.Name);
      res.name = g.Name;
      res.specs = [['Type', integ ? L('Intégré au processeur', 'Built into the CPU') : L('Dédiée', 'Dedicated')], [L('Mémoire vidéo', 'Video memory'), g.vramBytes ? `${(g.vramBytes / GB).toFixed(1)} ${Go()}` : '—'], [L('Pilote', 'Driver'), g.DriverVersion], [L('Date du pilote', 'Driver date'), g.DriverDate || '—']];
      C(L('État Windows', 'Windows status'), g.Status === 'OK' ? 'ok' : 'critical', g.Status);
      C(L('Pilote à jour ?', 'Driver up to date?'), age == null ? 'unknown' : age > 365 ? 'warning' : age > 180 ? 'info' : 'ok', age == null ? L('Date inconnue', 'Unknown date') : L(`${Math.round(age / 30)} mois — ${age > 365 ? 'très probablement pas à jour' : age > 180 ? 'une version plus récente existe sûrement' : 'récent'}`, `${Math.round(age / 30)} months — ${age > 365 ? 'very likely outdated' : age > 180 ? 'a newer version probably exists' : 'recent'}`));
      const tdr = ev.filter(e => e.kind === 'gpu_tdr' || (e.kind === 'live_kernel' && TDR_CODES.includes(String(e.code).toLowerCase()))).length;
      C(L('Plantages graphiques (30 j)', 'Graphics crashes (30 d)'), state.crashes ? (tdr ? 'warning' : 'ok') : 'unknown', state.crashes ? L(`${tdr} réinitialisation(s) du pilote`, `${tdr} driver reset(s)`) : needCrash);
      if (!integ && g.vramBytes && g.vramBytes < 4 * GB) C(L('Mémoire vidéo pour le montage', 'Video memory for editing'), 'warning', L(`${(g.vramBytes / GB).toFixed(0)} Go : limite pour la 4K`, `${(g.vramBytes / GB).toFixed(0)} GB: tight for 4K`));
      res.replacement = integ ? { verdict: 'impossible', title: L('Non remplaçable', 'Not replaceable'), why: L('Intégrée au processeur.', 'Built into the CPU.') }
        : laptop ? { verdict: 'impossible', title: L('Non remplaçable', 'Not replaceable'), why: L('Soudée sur la carte mère du portable.', 'Soldered to the laptop motherboard.') }
        : { verdict: 'possible', title: L('Remplaçable', 'Replaceable'), spec: L('Vérifie la puissance de l’alimentation (étiquette) et la longueur max du boîtier. Montage : NVIDIA ≥ 8 Go de VRAM.', 'Check the power supply wattage (label) and max case length. Editing: NVIDIA ≥ 8 GB VRAM.') };
      res.advice.push(age > 180 ? L('Mets à jour le pilote : c’est la cause n°1 des crashs d’export vidéo.', 'Update the driver: it is the #1 cause of video-export crashes.') : L('Pilote récent, rien à faire.', 'Recent driver, nothing to do.'));
      res.tutorials = ['gpu-driver', 'encoder-switch'];
      break;
    }
    case 'ramslot':
    case 'ram': {
      const mods = hw.ram.modules;
      const m = kind === 'ramslot' ? mods[idx] : null;
      const usedPct = Math.round((1 - hw.ram.freeKB / hw.ram.totalKB) * 100);
      res.name = m ? L(`Barrette ${Math.round(m.Capacity / GB)} Go ${ctx.ramType || ''}`, `${Math.round(m.Capacity / GB)} GB ${ctx.ramType || ''} stick`) : L(`Emplacement RAM n°${idx + 1} (libre)`, `RAM slot #${idx + 1} (empty)`);
      res.specs = m ? [[L('Capacité', 'Capacity'), `${Math.round(m.Capacity / GB)} ${Go()}`], ['Type', ctx.ramType || '—'], [L('Vitesse', 'Speed'), L(`${m.ConfiguredClockSpeed || m.Speed} MHz (nominale ${m.Speed})`, `${m.ConfiguredClockSpeed || m.Speed} MHz (rated ${m.Speed})`)], [L('Fabricant', 'Maker'), (m.Manufacturer || '—').trim()], [L('Référence', 'Part number'), (m.PartNumber || '—').trim()], [L('Emplacement', 'Slot'), m.DeviceLocator || '—']]
        : [[L('Total installé', 'Total installed'), `${ctx.ramTotalGB} ${Go()}`], [L('Emplacements', 'Slots'), L(`${mods.length} / ${ctx.ramSlotsTotal ?? '?'} occupés`, `${mods.length} / ${ctx.ramSlotsTotal ?? '?'} used`)], ['Maximum', ctx.ramMaxGB ? `${ctx.ramMaxGB} ${Go()}` : '—']];
      C(L('Utilisation actuelle', 'Current usage'), usedPct >= 90 ? 'critical' : usedPct >= 80 ? 'warning' : 'ok', L(`${usedPct} % de ${ctx.ramTotalGB} Go`, `${usedPct} % of ${ctx.ramTotalGB} GB`));
      C(L('Quantité pour le montage vidéo', 'Amount for video editing'), ctx.ramTotalGB < 8 ? 'critical' : ctx.ramTotalGB < 16 ? 'warning' : 'ok', L(`${ctx.ramTotalGB} Go (16 Go conseillés)`, `${ctx.ramTotalGB} GB (16 GB recommended)`));
      C(L('Double canal', 'Dual channel'), mods.length >= 2 ? 'ok' : 'warning', mods.length >= 2 ? L('Oui (2 barrettes ou plus)', 'Yes (2 or more sticks)') : L('Non : une seule barrette', 'No: only one stick'));
      if (m && m.ConfiguredClockSpeed && m.Speed && m.ConfiguredClockSpeed < m.Speed * 0.9) C(L('Vitesse', 'Speed'), 'info', L(`Tourne à ${m.ConfiguredClockSpeed} MHz au lieu de ${m.Speed}`, `Runs at ${m.ConfiguredClockSpeed} MHz instead of ${m.Speed}`));
      const same = new Set(mods.map(x => `${x.Capacity}-${x.Speed}`)).size <= 1;
      C(L('Barrettes identiques', 'Matching sticks'), same ? 'ok' : 'warning', same ? L('Oui', 'Yes') : L('Non : risque d’instabilité', 'No: risk of instability'));
      const memCrash = ev.filter(e => e.kind === 'low_memory' || e.kind === 'whea_ram' || (e.kind === 'power_loss' && ['0x0000004e', '0x0000001a', '0x00000050'].includes(e.bugcheck))).length;
      C(L('Incidents mémoire (30 j)', 'Memory incidents (30 d)'), state.crashes ? (memCrash ? 'warning' : 'ok') : 'unknown', state.crashes ? L(`${memCrash} incident(s) liés à la mémoire`, `${memCrash} memory-related incident(s)`) : needCrash);
      const form = laptop ? 'SO-DIMM' : 'DIMM';
      const ddr = ctx.ramType === 'DDR3' && laptop ? L('DDR3L (1,35 V)', 'DDR3L (1.35 V)') : ctx.ramType;
      const free = (ctx.ramSlotsTotal || 0) - mods.length;
      res.replacement = { verdict: ctx.ramTotalGB < 16 ? 'recommended' : 'ok', title: ctx.ramTotalGB < 16 ? L('Pièce à acheter', 'Part to buy') : L('Rien à changer', 'Nothing to change'),
        spec: `${ddr || 'RAM'} ${form} ${ctx.ramRated || ''} MHz — ${free > 0 ? L(`1 barrette de ${Math.round((mods[0]?.Capacity || 8 * GB) / GB)} Go identique à l’actuelle`, `1 × ${Math.round((mods[0]?.Capacity || 8 * GB) / GB)} GB stick matching the current one`) : L(`kit de ${ctx.ramSlotsTotal || 2} barrettes identiques`, `kit of ${ctx.ramSlotsTotal || 2} identical sticks`)}${ctx.ramMaxGB ? L(`, maximum ${ctx.ramMaxGB} Go au total`, `, ${ctx.ramMaxGB} GB max in total`) : ''}`,
        link: search(`${hw.system?.Model || ctx.board} RAM ${ctx.ramType || ''}`) };
      if (memCrash) res.advice.push(L('Des incidents mémoire ont eu lieu : teste la RAM avant d’en racheter.', 'Memory incidents happened: test the RAM before buying more.'));
      res.tutorials = ['ram-upgrade', 'ram-test', 'pagefile'];
      break;
    }
    case 'disk': {
      const d = hw.disks[idx];
      if (!d) throw new Error(L('Disque introuvable', 'Drive not found'));
      const ext = isExternal(d);
      const internal = hw.disks.filter(x => !isExternal(x));
      const isSys = d.Name === hw.systemDisk || (!hw.systemDisk && internal.length === 1 && !ext);
      res.name = d.Name;
      res.specs = [['Type', `${diskKind(d)}${ext ? L(' (externe)', ' (external)') : ''}`], ['Interface', d.BusType], [L('Capacité', 'Capacity'), `${Math.round(d.Size / GB)} ${Go()}`], [L('Rôle', 'Role'), isSys ? L('Disque de Windows (C:)', 'Windows drive (C:)') : L('Stockage', 'Storage')], [L('Heures d’utilisation', 'Power-on hours'), d.PowerOnHours ? `${d.PowerOnHours} h` : '—']];
      C(L('Santé SMART', 'SMART health'), d.Health === 'Healthy' ? 'ok' : 'critical', d.Health === 'Healthy' ? L('Bonne', 'Good') : d.Health);
      C(L('Type de disque', 'Drive type'), d.MediaType === 'HDD' && isSys ? 'warning' : 'ok', d.MediaType === 'HDD' ? L('Disque dur lent (mécanique)', 'Slow mechanical hard drive') : L('SSD rapide', 'Fast SSD'));
      if (d.Temp) C(L('Température', 'Temperature'), d.Temp >= 60 ? 'warning' : 'ok', `${d.Temp} °C`);
      if (d.Wear != null) C(L('Usure', 'Wear'), d.Wear >= 80 ? 'warning' : 'ok', `${d.Wear} %`);
      if (isSys) for (const v of hw.volumes) { const p = Math.round(v.SizeRemaining / v.Size * 100); if (internal.length > 1 && v.DriveLetter !== 'C') continue; C(L(`Espace libre ${v.DriveLetter}:`, `Free space ${v.DriveLetter}:`), p < 8 ? 'critical' : p < 15 ? 'warning' : 'ok', `${Math.round(v.SizeRemaining / GB)} ${Go()} (${p} %)`); }
      const errs = ev.filter(e => e.kind === 'disk_error').length;
      C(L('Erreurs de stockage (30 j)', 'Storage errors (30 d)'), state.crashes ? (errs >= 3 ? 'warning' : errs ? 'info' : 'ok') : 'unknown', state.crashes ? L(`${errs} erreur(s) dans les journaux`, `${errs} error(s) in the logs`) : needCrash);
      const ssdSpec = laptop ? L('SSD 2,5" SATA III (= SATA 6 Gb/s), épaisseur 7 mm', '2.5" SATA III SSD (= SATA 6 Gb/s), 7 mm thick') : L('SSD NVMe M.2 2280 (si port M.2) sinon SSD 2,5" SATA III', 'NVMe M.2 2280 SSD (if M.2 slot) otherwise 2.5" SATA III SSD');
      res.replacement = d.Health !== 'Healthy' ? { verdict: 'required', title: L('À remplacer rapidement', 'Replace soon'), spec: ssdSpec, why: L('Disque en mauvaise santé : sauvegarde d’abord.', 'Unhealthy drive: back up first.') }
        : d.MediaType === 'HDD' && isSys ? { verdict: 'recommended', title: L('Remplacement conseillé', 'Replacement recommended'), spec: `${ssdSpec}, ${Math.round(d.Size / GB) >= 900 ? L('1 To', '1 TB') : L('500 Go', '500 GB')}`, why: L('Gain de vitesse énorme. Clone le disque pour garder Windows et tes fichiers.', 'Huge speed gain. Clone the drive to keep Windows and your files.') }
        : { verdict: 'ok', title: L('Rien à changer', 'Nothing to change') };
      res.tutorials = d.MediaType === 'HDD' && isSys ? ['ssd-upgrade', 'disk-space', 'disk-health'] : ['disk-space', 'disk-health'];
      break;
    }
    case 'board': {
      const age = daysSince(hw.bios?.Date);
      res.name = ctx.board || L('Carte mère', 'Motherboard');
      res.specs = [[L('Modèle PC', 'PC model'), `${hw.system?.Manufacturer || ''} ${hw.system?.Model || ''}`], ['BIOS', hw.bios?.SMBIOSBIOSVersion || '—'], [L('Date BIOS', 'BIOS date'), hw.bios?.Date || '—'], [L('Démarrage', 'Boot'), state.profile?.firmware || '—'], [L('Emplacements RAM', 'RAM slots'), String(ctx.ramSlotsTotal ?? '—')]];
      C('BIOS', age == null ? 'unknown' : age > 365 * 4 ? 'info' : 'ok', age == null ? L('Date inconnue', 'Unknown date') : L(`${Math.round(age / 365)} an(s) — ${age > 365 * 4 ? 'une mise à jour existe peut-être' : 'récent'}`, `${Math.round(age / 365)} year(s) — ${age > 365 * 4 ? 'an update may exist' : 'recent'}`));
      const sb = state.profile?.secureBoot ?? (state.profile?.secureBootReg != null ? state.profile.secureBootReg === 1 : null);
      C('Secure Boot', sb == null ? 'unknown' : sb ? 'ok' : 'info', sb == null ? L('Inconnu', 'Unknown') : sb ? L('Activé', 'Enabled') : L('Désactivé (activable dans le BIOS)', 'Disabled (can be enabled in BIOS)'));
      if (state.crashes) { const pcie = ev.filter(e => e.kind === 'whea_pcie').length; C(L('Erreurs PCIe corrigées', 'Corrected PCIe errors'), pcie > 20 ? 'info' : 'ok', L(`${pcie} (souvent bénin)`, `${pcie} (usually harmless)`)); }
      res.replacement = { verdict: 'not-worth', title: L('Remplacement déconseillé', 'Replacement not advised'), why: laptop ? L('Sur un portable, changer la carte mère revient presque au prix d’un PC.', 'On a laptop a new motherboard costs almost as much as a PC.') : L('Changer la carte mère implique souvent CPU + RAM.', 'A new motherboard usually means a new CPU + RAM.') };
      res.advice.push(L('Mets à jour le BIOS uniquement depuis le site du constructeur, PC branché sur secteur.', 'Only update the BIOS from the maker’s website, with the PC plugged in.'));
      res.tutorials = ['windows-update'];
      res.link = search(`${hw.system?.Manufacturer || ''} ${hw.system?.Model || ctx.board} BIOS download`);
      break;
    }
    case 'cooling': {
      const t = hw.temps.length ? Math.max(...hw.temps.map(x => x.C)) : null;
      const ageY = daysSince(hw.bios?.Date) ? Math.round(daysSince(hw.bios.Date) / 365) : null;
      res.name = L('Refroidissement', 'Cooling');
      res.specs = [[L('Capteurs', 'Sensors'), hw.temps.length ? hw.temps.map(x => `${x.C} °C`).join(', ') : L('Non accessibles', 'Not accessible')], [L('Âge estimé du PC', 'Estimated PC age'), ageY ? L(`${ageY} ans`, `${ageY} years`) : '—']];
      C(L('Température', 'Temperature'), t == null ? 'unknown' : t >= 90 ? 'critical' : t >= 78 ? 'warning' : 'ok', t == null ? L('Non lisible (installe HWiNFO)', 'Not readable (install HWiNFO)') : `${t} °C`);
      C(L('Pâte thermique', 'Thermal paste'), ageY == null ? 'unknown' : ageY > 4 ? 'warning' : 'ok', ageY == null ? '—' : ageY > 4 ? L(`~${ageY} ans : probablement sèche`, `~${ageY} years: probably dry`) : L('Récente', 'Recent'));
      if (state.crashes) { const pl = ev.filter(e => e.kind === 'power_loss' && !e.bugcheck).length; C(L('Extinctions brutales sans code', 'Sudden shutdowns without code'), pl ? 'warning' : 'ok', L(`${pl} (peut indiquer une surchauffe)`, `${pl} (may indicate overheating)`)); }
      res.replacement = ageY > 4 || t >= 78 ? { verdict: 'recommended', title: L('Entretien conseillé', 'Maintenance recommended'), spec: L('Pâte thermique non conductrice (Arctic MX-4/MX-6) + air sec', 'Non-conductive thermal paste (Arctic MX-4/MX-6) + compressed air') + (laptop ? L(' + support ventilé', ' + cooling pad') : '') } : { verdict: 'ok', title: L('Rien à changer', 'Nothing to change') };
      res.tutorials = ['overheat', 'monitoring-tools'];
      break;
    }
    case 'battery': {
      const b = hw.battery;
      res.name = L('Batterie', 'Battery');
      if (!b) { C(L('Détection', 'Detection'), 'unknown', L('Aucune batterie détectée', 'No battery detected')); res.replacement = { verdict: 'ok', title: '—' }; break; }
      const h = b.DesignCapacity && b.FullChargeCapacity ? Math.round(b.FullChargeCapacity / b.DesignCapacity * 100) : null;
      res.specs = [[L('Charge', 'Charge'), `${b.EstimatedChargeRemaining ?? '?'} %`], [L('Capacité d’origine', 'Design capacity'), b.DesignCapacity ? `${b.DesignCapacity} mWh` : '—'], [L('Capacité actuelle', 'Full charge capacity'), b.FullChargeCapacity ? `${b.FullChargeCapacity} mWh` : '—']];
      C(L('Santé', 'Health'), h == null ? 'unknown' : h < 50 ? 'critical' : h < 70 ? 'warning' : 'ok', h == null ? L('Non communiquée (rapport : powercfg /batteryreport)', 'Not reported (report: powercfg /batteryreport)') : L(`${h} % de la capacité d’origine`, `${h} % of original capacity`));
      res.replacement = h != null && h < 70 ? { verdict: 'recommended', title: L('À remplacer', 'Replace it'), spec: L(`Batterie compatible ${hw.system?.Manufacturer || ''} ${hw.system?.Model || ''} (même référence, même tension)`, `Battery compatible with ${hw.system?.Manufacturer || ''} ${hw.system?.Model || ''} (same part number and voltage)`), link: search(`battery ${hw.system?.Model || ''}`) } : { verdict: h == null ? 'ok' : 'ok', title: h == null ? L('Santé inconnue', 'Health unknown') : L('Rien à changer', 'Nothing to change') };
      break;
    }
    case 'psu': {
      res.name = L('Alimentation', 'Power supply');
      C(L('Puissance', 'Wattage'), 'unknown', L('Windows ne peut pas la lire : regarde l’étiquette sur le bloc (en W)', 'Windows cannot read it: check the label on the unit (in W)'));
      const pl = ev.filter(e => e.kind === 'power_loss' && !e.bugcheck).length;
      if (state.crashes) C(L('Coupures sous charge', 'Shutdowns under load'), pl ? 'warning' : 'ok', L(`${pl} extinction(s) brutale(s) sans code`, `${pl} sudden shutdown(s) without code`));
      res.replacement = { verdict: pl ? 'recommended' : 'ok', title: pl ? L('À vérifier', 'To check') : L('Rien à signaler', 'Nothing to report'), spec: L('Si tu changes de carte graphique : alimentation 80+ Bronze ou mieux, puissance ≥ recommandation du fabricant de la carte', 'If you change graphics card: 80+ Bronze or better PSU, wattage ≥ the card maker’s recommendation') };
      res.tutorials = ['hardware-instability'];
      break;
    }
    case 'os': {
      const p = state.profile || {};
      const build = Number(p.os?.build || ctx.osBuild || 0);
      const w11 = p.os ? win11Check(p, ctx) : null;
      res.name = ctx.osName || 'Windows';
      res.specs = [['Version', `${p.os?.displayVersion || '—'} (build ${build}.${p.os?.ubr ?? ''})`], [L('Édition', 'Edition'), p.os?.edition || '—'], [L('Installé le', 'Installed on'), p.os?.installDate || '—']];
      C(L('Support Microsoft', 'Microsoft support'), build < 22000 ? 'critical' : build < 26200 ? 'warning' : 'ok', build < 22000 ? L('Windows 10 : plus de correctifs de sécurité', 'Windows 10: no more security fixes') : build < 26200 ? L('Version de Windows 11 en fin de support', 'Windows 11 version out of support') : L('Supporté', 'Supported'));
      if (w11) C(L('Compatible Windows 11', 'Windows 11 compatible'), w11.ready ? 'ok' : 'warning', w11.ready ? L('Oui', 'Yes') : w11.checks.filter(c => c.ok === false).map(c => c.label).join(', ') || L('À vérifier', 'To check'));
      const last = state.updates?.hotfixes?.[0]?.Date;
      if (last) C(L('Dernier correctif', 'Last patch'), daysSince(last) > 60 ? 'warning' : 'ok', last);
      res.replacement = build >= 22000 ? { verdict: 'ok', title: L('Rester à jour via Windows Update', 'Stay up to date with Windows Update') }
        : w11?.ready ? { verdict: 'recommended', title: L('Passer à Windows 11', 'Upgrade to Windows 11'), spec: L('Mise à niveau gratuite via Windows Update ou l’assistant d’installation', 'Free upgrade via Windows Update or the Installation Assistant') }
        : { verdict: 'not-worth', title: L('Windows 11 non supporté sur ce PC', 'Windows 11 not supported on this PC'), why: L('Options : garder Windows 10 avec un antivirus actif et prudence, ou prévoir un PC plus récent.', 'Options: keep Windows 10 with an active antivirus and caution, or plan a newer PC.') };
      res.tutorials = build < 22000 ? ['win11-upgrade', 'windows-update'] : ['windows-update'];
      break;
    }
    default: throw new Error(L('Pièce inconnue', 'Unknown part'));
  }
  res.status = worst(checks.map(c => c.state).filter(s => s !== 'unknown'));
  return res;
}

// ---------- Logiciels ----------
// Rapprochement STRICT processus/crash ↔ logiciel installé (évite les faux positifs par mots communs)
const flat = s => String(s || '').toLowerCase().replace(/\.exe$/, '').replace(/[^a-z0-9]/g, '');
function installDir(soft) {
  let loc = String(soft.InstallLocation || '').toLowerCase().replace(/["]/g, '').replace(/\\+$/, '');
  // Dossiers trop génériques (C:\Windows, C:\Program Files…) : inutilisables pour rapprocher
  if (loc.split('\\').length < 3 || /^[a-z]:\\windows/.test(loc)) loc = '';
  return loc;
}
function belongs(exeName, exePath, soft) {
  const loc = installDir(soft);
  if (exePath && loc) return String(exePath).toLowerCase().startsWith(loc + '\\');
  const exe = flat(exeName), name = flat(soft.DisplayName);
  if (exe.length < 5) return false;
  if (name.includes(exe)) return true;
  const first = String(soft.DisplayName || '').toLowerCase().split(/[^a-z0-9]+/).find(w => w.length >= 5 && !/^(microsoft|adobe|intel|google|nvidia|driver|update|runtime|module)$/.test(w));
  return !!first && exe.startsWith(first);
}
const findUpdate = (state, name) => (state.winget?.items || []).find(w => w.name && (w.name.toLowerCase() === name.toLowerCase() || name.toLowerCase().startsWith(w.name.toLowerCase())));

function softwareList(state) {
  const apps = (state.apps?.apps || []).filter(a => a.category !== 'system');
  const crashes = state.crashes?.events || [];
  return (state.updates?.installed || []).map(s => {
    const upd = findUpdate(state, s.DisplayName);
    return { name: s.DisplayName, version: s.DisplayVersion, publisher: s.Publisher, update: upd ? upd.available : null,
      running: apps.some(a => belongs(a.name, a.path, s)), crashes: crashes.filter(e => e.app && belongs(e.app, e.appPath, s)).length };
  });
}

function inspectSoftware(name, state) {
  const s = (state.updates?.installed || []).find(x => x.DisplayName === name);
  if (!s) throw new Error(L('Logiciel introuvable', 'Software not found'));
  const checks = [];
  const C = (label, st, detail) => checks.push({ label, state: st, detail });
  const upd = findUpdate(state, name);
  const loc = installDir(s);
  const procs = (state.apps?.apps || []).filter(a => a.category !== 'system' && belongs(a.name, a.path, s));
  const ev = (state.crashes?.events || []).filter(e => e.app && belongs(e.app, e.appPath, s));
  const startup = (state.apps?.startup || []).filter(x => (loc && (x.Command || '').toLowerCase().includes(loc)) || belongs(x.Name, null, s));
  C('Version', upd ? 'warning' : state.winget?.available ? 'ok' : 'unknown', upd ? L(`${s.DisplayVersion || '?'} → ${upd.available} disponible`, `${s.DisplayVersion || '?'} → ${upd.available} available`) : state.winget?.available ? L(`${s.DisplayVersion || '?'} (aucune mise à jour connue)`, `${s.DisplayVersion || '?'} (no known update)`) : L(`${s.DisplayVersion || '?'} (winget absent : vérifie dans le logiciel)`, `${s.DisplayVersion || '?'} (winget missing: check inside the app)`));
  C(L('Plantages (30 j)', 'Crashes (30 d)'), state.crashes ? (ev.length >= 3 ? 'critical' : ev.length ? 'warning' : 'ok') : 'unknown', state.crashes ? L(`${ev.filter(e => e.kind !== 'app_hang').length} crash, ${ev.filter(e => e.kind === 'app_hang').length} gel(s)`, `${ev.filter(e => e.kind !== 'app_hang').length} crash(es), ${ev.filter(e => e.kind === 'app_hang').length} freeze(s)`) : L('Lance le diagnostic des crashs pour le savoir', 'Run the crash diagnosis to find out'));
  if (procs.length) {
    const cpu = procs.reduce((a, p) => a + p.cpu, 0), mem = procs.reduce((a, p) => a + p.mem, 0);
    C(L('En cours d’exécution', 'Running'), cpu >= 25 ? 'warning' : 'ok', L(`${cpu.toFixed(1)} % CPU · ${(mem / GB).toFixed(1)} Go RAM${procs.some(p => p.plan === 'arriere') ? ' (dont arrière-plan)' : ''}`, `${cpu.toFixed(1)} % CPU · ${(mem / GB).toFixed(1)} GB RAM${procs.some(p => p.plan === 'arriere') ? ' (incl. background)' : ''}`));
  } else C(L('En cours d’exécution', 'Running'), 'ok', state.apps ? L('Non', 'No') : L('Inconnu (analyse les applications)', 'Unknown (analyse running apps)'));
  C(L('Lancement au démarrage', 'Starts with Windows'), startup.some(x => x.enabled) ? 'info' : 'ok', startup.some(x => x.enabled) ? L('Oui (ralentit l’allumage)', 'Yes (slows boot)') : L('Non', 'No'));
  C(L('Éditeur', 'Publisher'), s.Publisher ? 'ok' : 'info', s.Publisher || L('Inconnu', 'Unknown'));
  const d = s.InstallDate && /^\d{8}$/.test(s.InstallDate) ? `${s.InstallDate.slice(6, 8)}/${s.InstallDate.slice(4, 6)}/${s.InstallDate.slice(0, 4)}` : '—';
  const res = { id: 'soft:' + name, kind: 'software', name, checks, specs: [['Version', s.DisplayVersion || '—'], [L('Éditeur', 'Publisher'), s.Publisher || '—'], [L('Installé le', 'Installed on'), d], [L('Dossier', 'Folder'), s.InstallLocation || '—']], advice: [], tutorials: ['software-update'] };
  if (upd) res.wingetId = upd.id;
  if (ev.length) { res.advice.push(L('Ce logiciel a planté récemment : ouvre le Diagnostic des crashs pour la cause exacte.', 'This app crashed recently: open Crash diagnosis for the exact cause.')); res.crashTarget = ev[0].app; }
  if (startup.some(x => x.enabled)) { res.advice.push(L('Désactive son lancement au démarrage si tu ne t’en sers pas tous les jours.', 'Disable it at startup if you do not use it every day.')); res.tutorials.push('startup-cleanup'); }
  res.status = worst(checks.map(c => c.state).filter(x => x !== 'unknown'));
  return res;
}

module.exports = { partsOverview, suggestions, inspectPart, softwareList, inspectSoftware, globalDone };
