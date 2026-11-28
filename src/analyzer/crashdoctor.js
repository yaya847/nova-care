// Diagnostic de crash : regroupe les événements, croise les indices et classe les causes probables.
const { L, locale } = require('../i18n');

const MODULE_RULES = [
  { re: /^(nvwgf2umx|nvoglv|nvd3dum|nvcuda|nvencodeapi|nvapi|nvlddmkm|nvopencl|nvrtum|nvldumdx|nvgpucomp)/i, cause: 'gpu', get label() { return L('Pilote graphique NVIDIA', 'NVIDIA graphics driver'); } },
  { re: /^(atiumd|amdxc|atio6axx|amfrt|amdihk|aticfx|atidxx|amdocl|amdenc)/i, cause: 'gpu', get label() { return L('Pilote graphique AMD', 'AMD graphics driver'); } },
  { re: /^(igd10|igdumd|igxe|ig9icd|igc64|libmfxhw|igdgmm|intel_gfx|mfx_mft)/i, cause: 'gpu', get label() { return L('Pilote graphique / Quick Sync Intel', 'Intel graphics driver / Quick Sync'); } },
  { re: /(ffmpeg|avcodec|avformat|avutil|mc_|mainconcept|x264|x265|libde265|mfplat|mfreadwrite|msmpeg2vdec|msvproc|hevcdecoder|quicktime|qtcore|dvacore|ImporterMPEG|ExporterAVC)/i, cause: 'codec', get label() { return L('Codec / décodage vidéo', 'Codec / video decoding'); } },
  { re: /^(ntdll|kernelbase|ucrtbase|msvcp|vcruntime|msvcr)/i, cause: 'runtime', get label() { return L('Bibliothèque système (cause réelle en amont)', 'System library (real cause upstream)'); } },
  { re: /^(clr|coreclr|mscorwks|system\.)/i, cause: 'dotnet', label: '.NET' },
  { re: /(\.aex|\.ofx|\.vst|\.prm|plug-?in|openfx)/i, cause: 'plugin', get label() { return L('Plugin / effet tiers', 'Third-party plugin / effect'); } },
  { re: /^(d3d11|d3d12|dxgi|dxcore|vulkan-1|opengl32)/i, cause: 'gpu', get label() { return L('API graphique (DirectX/Vulkan/OpenGL)', 'Graphics API (DirectX/Vulkan/OpenGL)'); } },
];

const CODES_FR = {
  '0xc0000005': 'Violation d’accès (mémoire lue/écrite au mauvais endroit)',
  '0xc0000374': 'Corruption du tas mémoire',
  '0xc0000409': 'Dépassement de tampon / arrêt d’urgence du programme',
  '0xc000001d': 'Instruction CPU illégale (souvent overclocking ou CPU instable)',
  '0xc0000006': 'Erreur de pagination (disque ou fichier d’échange)',
  '0xc00000fd': 'Débordement de pile',
  '0xe0434352': 'Exception .NET non gérée',
  '0x80000003': 'Point d’arrêt (le programme s’est arrêté lui-même)',
  '0xc0000142': 'Échec d’initialisation d’une DLL',
  '0xc0000417': 'Paramètre invalide (runtime C)',
};
const CODES_EN = {
  '0xc0000005': 'Access violation (memory read/written at the wrong place)', '0xc0000374': 'Heap corruption',
  '0xc0000409': 'Buffer overrun / emergency stop of the program', '0xc000001d': 'Illegal CPU instruction (often overclocking or unstable CPU)',
  '0xc0000006': 'In-page error (disk or page file)', '0xc00000fd': 'Stack overflow', '0xe0434352': 'Unhandled .NET exception',
  '0x80000003': 'Breakpoint (the program stopped itself)', '0xc0000142': 'DLL initialization failed', '0xc0000417': 'Invalid parameter (C runtime)',
};
const codeText = c => (L(CODES_FR, CODES_EN))[c] || null;

const BUGCHECKS_DEF = () => ({
  '0x00000116': ['gpu', L('VIDEO_TDR_FAILURE — la carte graphique ne répondait plus', 'VIDEO_TDR_FAILURE — the graphics card stopped responding')],
  '0x00000117': ['gpu', L('VIDEO_TDR_TIMEOUT — la carte graphique ne répondait plus', 'VIDEO_TDR_TIMEOUT — the graphics card stopped responding')],
  '0x00000124': ['hardware', L('WHEA_UNCORRECTABLE_ERROR — erreur matérielle (CPU, RAM, alimentation, overclocking)', 'WHEA_UNCORRECTABLE_ERROR — hardware error (CPU, RAM, power supply, overclocking)')],
  '0x0000001a': ['ram', L('MEMORY_MANAGEMENT — problème de mémoire vive', 'MEMORY_MANAGEMENT — RAM problem')],
  '0x00000050': ['ram', L('PAGE_FAULT_IN_NONPAGED_AREA — RAM ou pilote', 'PAGE_FAULT_IN_NONPAGED_AREA — RAM or driver')],
  '0x0000003b': ['driver', L('SYSTEM_SERVICE_EXCEPTION — pilote défaillant', 'SYSTEM_SERVICE_EXCEPTION — faulty driver')],
  '0x000000d1': ['driver', L('DRIVER_IRQL_NOT_LESS_OR_EQUAL — pilote (souvent réseau/audio)', 'DRIVER_IRQL_NOT_LESS_OR_EQUAL — driver (often network/audio)')],
  '0x0000000a': ['driver', L('IRQL_NOT_LESS_OR_EQUAL — pilote ou RAM', 'IRQL_NOT_LESS_OR_EQUAL — driver or RAM')],
  '0x00000133': ['disk', L('DPC_WATCHDOG_VIOLATION — pilote de stockage/SSD', 'DPC_WATCHDOG_VIOLATION — storage/SSD driver')],
  '0x0000007e': ['driver', L('SYSTEM_THREAD_EXCEPTION_NOT_HANDLED — pilote', 'SYSTEM_THREAD_EXCEPTION_NOT_HANDLED — driver')],
  '0x000000ef': ['system', L('CRITICAL_PROCESS_DIED — fichiers système', 'CRITICAL_PROCESS_DIED — system files')],
  '0x00000139': ['driver', L('KERNEL_SECURITY_CHECK_FAILURE — pilote ou RAM', 'KERNEL_SECURITY_CHECK_FAILURE — driver or RAM')],
  '0x0000009f': ['driver', L('DRIVER_POWER_STATE_FAILURE — pilote et mise en veille', 'DRIVER_POWER_STATE_FAILURE — driver and sleep')],
  '0x00000101': ['hardware', L('CLOCK_WATCHDOG_TIMEOUT — processeur instable', 'CLOCK_WATCHDOG_TIMEOUT — unstable CPU')],
  '0x0000004e': ['ram', L('PFN_LIST_CORRUPT — mémoire vive ou pilote', 'PFN_LIST_CORRUPT — RAM or driver')],
  '0x000000c2': ['driver', L('BAD_POOL_CALLER — pilote', 'BAD_POOL_CALLER — driver')],
  '0x00000019': ['driver', L('BAD_POOL_HEADER — pilote ou RAM', 'BAD_POOL_HEADER — driver or RAM')],
  '0x00000144': ['driver', L('BUGCODE_USB3_DRIVER — périphérique USB', 'BUGCODE_USB3_DRIVER — USB device')],
  '0x0000007a': ['disk', L('KERNEL_DATA_INPAGE_ERROR — disque', 'KERNEL_DATA_INPAGE_ERROR — drive')],
  '0x000000f4': ['disk', L('CRITICAL_OBJECT_TERMINATION — disque/stockage', 'CRITICAL_OBJECT_TERMINATION — drive/storage')],
});

const CAUSES = {
  gpu: { get title() { return L('Pilote / carte graphique', 'Graphics driver / card'); }, tutorials: ['gpu-driver', 'encoder-switch'] },
  codec: { get title() { return L('Codec ou fichier vidéo source', 'Codec or source video file'); }, tutorials: ['encoder-switch'] },
  plugin: { get title() { return L('Plugin ou effet tiers', 'Third-party plugin or effect'); }, tutorials: ['encoder-switch'] },
  ram: { get title() { return L('Mémoire vive (RAM) ou fichier d’échange', 'RAM or page file'); }, tutorials: ['ram-test', 'pagefile'] },
  hardware: { get title() { return L('Instabilité matérielle (chaleur, alimentation, overclocking)', 'Hardware instability (heat, power supply, overclocking)'); }, tutorials: ['hardware-instability', 'overheat'] },
  power: { get title() { return L('Coupure / alimentation / surchauffe', 'Power loss / power supply / overheating'); }, tutorials: ['hardware-instability', 'overheat'] },
  disk: { get title() { return L('Disque / stockage', 'Drive / storage'); }, tutorials: ['disk-health', 'disk-space'] },
  driver: { get title() { return L('Pilote de périphérique défaillant', 'Faulty device driver'); }, tutorials: ['windows-update', 'system-repair'] },
  system: { get title() { return L('Fichiers système Windows', 'Windows system files'); }, tutorials: ['system-repair'] },
  dotnet: { get title() { return L('Erreur interne du logiciel (.NET)', 'Internal app error (.NET)'); }, tutorials: ['software-update', 'system-repair'] },
  app: { get title() { return L('Bug du logiciel lui-même', 'Bug in the app itself'); }, tutorials: ['software-update'] },
  pcie: { get title() { return L('Erreurs PCI Express corrigées (souvent bénignes)', 'Corrected PCI Express errors (usually harmless)'); }, tutorials: ['windows-update'] },
  runtime: { get title() { return L('Erreur mémoire dans le logiciel', 'Memory error inside the app'); }, tutorials: ['software-update', 'ram-test'] },
};

function classifyModule(mod, modPath) {
  const s = `${mod || ''} ${modPath || ''}`;
  for (const r of MODULE_RULES) if (r.re.test(mod || '') || (r.cause === 'plugin' && r.re.test(s))) return r;
  if (/\\(plug-?ins?|ofx|vst|mediacore)\\/i.test(modPath || '')) return { cause: 'plugin', label: L('Plugin / effet tiers', 'Third-party plugin / effect') };
  return null;
}

const near = (a, b, minutes) => Math.abs(new Date(a) - new Date(b)) <= minutes * 60000;
const appKey = n => (n || '').toLowerCase().replace(/\.exe$/, '');

// Noms lisibles : « Microsoft.Windows.Search_1.14…_cw5n1h2txyewy » → « Recherche Windows »
const FRIENDLY = () => ({
  'microsoft.windows.search': L('Recherche Windows', 'Windows Search'), searchapp: L('Recherche Windows', 'Windows Search'),
  searchui: L('Recherche Windows (Cortana)', 'Windows Search (Cortana)'), searchhost: L('Recherche Windows', 'Windows Search'),
  explorer: L('Explorateur Windows (bureau, barre des tâches)', 'Windows Explorer (desktop, taskbar)'),
  copilotapphost: 'Microsoft Copilot', 'microsoft.copilot': 'Microsoft Copilot', 'microsoft.windows.copilot': 'Microsoft Copilot',
  startmenuexperiencehost: L('Menu Démarrer', 'Start menu'), 'microsoft.windows.startmenuexperiencehost': L('Menu Démarrer', 'Start menu'),
  shellexperiencehost: L('Interface Windows (notifications, horloge)', 'Windows shell (notifications, clock)'), 'microsoft.windows.shellexperiencehost': L('Interface Windows (notifications, horloge)', 'Windows shell (notifications, clock)'),
  textinputhost: L('Clavier tactile / saisie Windows', 'Touch keyboard / Windows input'), applicationframehost: L('Fenêtres des applis Windows', 'Windows app frames'),
  runtimebroker: L('Autorisations des applis Windows', 'Windows app permissions'), dwm: L('Affichage des fenêtres Windows (DWM)', 'Windows window display (DWM)'),
  svchost: L('Service Windows (svchost)', 'Windows service (svchost)'), systemsettings: L('Paramètres Windows', 'Windows Settings'), 'windows.immersivecontrolpanel': L('Paramètres Windows', 'Windows Settings'), msmpeng: 'Microsoft Defender', werfault: L('Rapport d’erreurs Windows', 'Windows Error Reporting'),
  'microsoft.windowsstore': 'Microsoft Store', winstore: 'Microsoft Store', 'microsoft.windows.photos': L('Photos (Windows)', 'Photos (Windows)'),
  'microsoft.windowscalculator': L('Calculatrice', 'Calculator'), 'microsoft.windowscamera': L('Caméra', 'Camera'), 'microsoft.zunevideo': L('Films et TV', 'Movies & TV'),
  'microsoft.zunemusic': L('Lecteur multimédia', 'Media Player'), 'microsoft.windowsnotepad': L('Bloc-notes', 'Notepad'), notepad: L('Bloc-notes', 'Notepad'),
  'microsoft.xboxgamingoverlay': 'Xbox Game Bar', gamebar: 'Xbox Game Bar', 'microsoft.microsoftedge': 'Microsoft Edge', msedge: 'Microsoft Edge', msedgewebview2: 'Microsoft Edge WebView2',
  'microsoft.yourphone': L('Lien avec Windows (téléphone)', 'Phone Link'), phoneexperiencehost: L('Lien avec Windows (téléphone)', 'Phone Link'),
  'microsoftwindows.client.webexperience': L('Widgets Windows', 'Windows widgets'), widgets: L('Widgets Windows', 'Windows widgets'),
  onedrive: 'Microsoft OneDrive', teams: 'Microsoft Teams', 'ms-teams': 'Microsoft Teams', outlook: 'Microsoft Outlook', winword: 'Microsoft Word', excel: 'Microsoft Excel', powerpnt: 'Microsoft PowerPoint',
  chrome: 'Google Chrome', brave: 'Brave', firefox: 'Mozilla Firefox', opera: 'Opera', discord: 'Discord', spotify: 'Spotify', steam: 'Steam', steamwebhelper: L('Steam (navigateur intégré)', 'Steam (built-in browser)'),
  code: 'Visual Studio Code', vlc: L('VLC (lecteur vidéo)', 'VLC (video player)'), obs64: 'OBS Studio', obs: 'OBS Studio', resolve: 'DaVinci Resolve',
  'adobe premiere pro': 'Adobe Premiere Pro', afterfx: 'Adobe After Effects', 'adobe media encoder': 'Adobe Media Encoder', photoshop: 'Adobe Photoshop',
  capcut: 'CapCut', 'wondershare filmora': 'Wondershare Filmora', filmora: 'Wondershare Filmora', handbrake: 'HandBrake', vegas: 'VEGAS Pro', blender: 'Blender',
  adskflex: L('Licences Autodesk (adskflex)', 'Autodesk licensing (adskflex)'), adskaccessservicehost: 'Autodesk Access', acad: 'AutoCAD',
  nvcontainer: L('Service NVIDIA', 'NVIDIA service'), nvidia_share: 'NVIDIA Share (overlay)', igfxem: L('Utilitaire graphique Intel', 'Intel graphics utility'),
  asusoptimization: 'ASUS Optimization', armourycrate: 'ASUS Armoury Crate', electron: 'Electron', node: 'Node.js', python: 'Python', java: 'Java', javaw: 'Java',
});

// Nom technique (exe ou paquet du Microsoft Store) → nom compréhensible
function friendlyName(raw, installed = []) {
  if (!raw) return raw;
  const F = FRIENDLY();
  const base = String(raw).replace(/\.exe$/i, '');
  // Paquet Store : Nom_version_architecture_…_éditeur (ou Nom_éditeur!App)
  const pkg = base.match(/^([A-Za-z0-9.\-]+?)_(?:\d+(?:\.\d+)*_(?:neutral|x64|x86|arm64|arm)_|[a-z0-9]{13}(?:!|$))/i);
  const key = (pkg ? pkg[1] : base).toLowerCase();
  if (F[key]) return F[key];
  if (F[key.replace(/^microsoft\./, '')]) return F[key.replace(/^microsoft\./, '')];
  // Logiciel installé dont le nom correspond (ex. « Resolve » → « DaVinci Resolve »)
  const hit = installed.find(i => i.DisplayName && matchApp(base, i.DisplayName) && appKey(i.DisplayName).includes(key.split(/[^a-z0-9]/)[0]));
  if (hit) return hit.DisplayName;
  if (pkg) { // « Microsoft.WindowsAlarms » → « Windows Alarms »
    const last = pkg[1].split('.').filter(w => !/^microsoft(corporationii)?$/i.test(w)).join(' ');
    return last.replace(/([a-z])([A-Z])/g, '$1 $2').trim() || base;
  }
  return base;
}

// Liste des cibles proposées (applis vues dans les crashs + installées)
function crashTargets(crashData, installed = []) {
  const counts = new Map();
  for (const e of crashData.events) {
    if (!e.app) continue;
    const k = appKey(e.app);
    const c = counts.get(k) || { key: k, name: e.app, label: friendlyName(e.app, installed), crashes: 0, hangs: 0, last: e.time };
    if (e.kind === 'app_hang') c.hangs++; else c.crashes++;
    if (e.time > c.last) c.last = e.time;
    counts.set(k, c);
  }
  const fromCrashes = [...counts.values()].sort((a, b) => (b.crashes + b.hangs) - (a.crashes + a.hangs));
  const inst = installed.map(i => ({ key: appKey(i.DisplayName), name: i.DisplayName, publisher: i.Publisher, version: i.DisplayVersion, crashes: 0, hangs: 0 }));
  return { fromCrashes, installed: inst };
}

// Correspondance souple entre une appli installée et le nom d'exécutable des événements
const ALIASES = {
  'adobe premiere pro': ['adobe premiere pro', 'premiere'], 'davinci resolve': ['resolve'], 'after effects': ['afterfx'],
  'media encoder': ['adobe media encoder'], 'obs studio': ['obs64', 'obs'], 'capcut': ['capcut'], 'vegas': ['vegas'],
  'handbrake': ['handbrake'], 'filmora': ['wondershare filmora', 'filmora'], 'blender': ['blender'], 'steam': ['steam'],
};
function matchApp(eventApp, target) {
  const e = appKey(eventApp);
  const t = appKey(target);
  if (!e || !t) return false;
  if (e === t || e.includes(t) || t.includes(e)) return true;
  for (const [k, list] of Object.entries(ALIASES)) if (t.includes(k) && list.some(x => e.includes(x))) return true;
  const words = t.split(/[^a-z0-9]+/).filter(w => w.length > 3 && !/adobe|microsoft|studio|edition|version|x64/.test(w));
  return words.some(w => e.includes(w));
}

function diagnose(crashData, target, ctx = {}) {
  const BUGCHECKS = BUGCHECKS_DEF();
  const all = crashData.events;
  const isSystem = !target || target === '__system__';
  const appEvents = isSystem ? all.filter(e => e.log === 'sys' || e.kind === 'live_kernel')
    : all.filter(e => e.app && matchApp(e.app, target));
  const sysEvents = all.filter(e => e.log === 'sys' || e.kind === 'live_kernel');

  const scores = {}; // cause -> { score, evidence[] }
  const add = (cause, pts, ev) => {
    scores[cause] = scores[cause] || { score: 0, evidence: [] };
    scores[cause].score += pts;
    if (ev && scores[cause].evidence.length < 6 && !scores[cause].evidence.includes(ev)) scores[cause].evidence.push(ev);
  };

  // 1) Crashs applicatifs : module fautif + code d'exception
  const groups = new Map();
  for (const e of appEvents.filter(e => e.kind === 'app_crash')) {
    const k = `${e.module}|${e.code}`;
    const g = groups.get(k) || { module: e.module, modulePath: e.modulePath, code: e.code, count: 0, last: e.time, app: e.app, appVersion: e.appVersion };
    g.count++; if (e.time > g.last) g.last = e.time;
    groups.set(k, g);
  }
  for (const g of groups.values()) {
    const m = classifyModule(g.module, g.modulePath);
    const codeTxt = codeText(g.code) || g.code;
    const ev = L(`${g.count}× plantage dans « ${g.module} » (${codeTxt})`, `${g.count}× crash in “${g.module}” (${codeTxt})`);
    if (m) add(m.cause, 3 * g.count, `${ev} → ${m.label}`);
    else if (appKey(g.module) === appKey(g.app)) add('app', 2 * g.count, L(`${ev} → dans le logiciel lui-même`, `${ev} → inside the app itself`));
    else add('plugin', 1.5 * g.count, L(`${ev} → module externe au logiciel`, `${ev} → module external to the app`));
    if (g.code === '0xc000001d') add('hardware', 3 * g.count, L(`Instruction illégale : souvent un CPU overclocké/instable`, 'Illegal instruction: often an overclocked/unstable CPU'));
    if (g.code === '0xc0000006') add('disk', 2 * g.count, L('Erreur de pagination : disque ou fichier d’échange', 'In-page error: drive or page file'));
    if (g.code === '0xc0000374') add('ram', 1 * g.count, L('Corruption mémoire', 'Memory corruption'));
    if (g.code === '0xe0434352') add('dotnet', 2 * g.count, L('Exception .NET non gérée', 'Unhandled .NET exception'));
  }
  const hangs = appEvents.filter(e => e.kind === 'app_hang');
  if (hangs.length) add('app', hangs.length, L(`${hangs.length}× le logiciel a cessé de répondre (gel)`, `${hangs.length}× the app stopped responding (freeze)`));
  for (const e of appEvents.filter(e => e.kind === 'wer_app' || e.kind === 'dotnet_crash')) add(e.kind === 'dotnet_crash' ? 'dotnet' : 'app', 0.5, null);

  // 2) Événements système (corrélés dans le temps avec les crashs de l'appli si cible précise)
  const anchors = isSystem ? null : appEvents.map(e => e.time);
  const related = e => isSystem || anchors.some(t => near(t, e.time, 10));
  for (const e of sysEvents.filter(related)) {
    switch (e.kind) {
      case 'gpu_tdr': add('gpu', isSystem ? 2 : 5, L(`${fmt(e.time)} : la carte graphique a cessé de répondre (TDR) et a été réinitialisée`, `${fmt(e.time)}: the graphics card stopped responding (TDR) and was reset`)); break;
      case 'live_kernel': add(['141', '117', '193', '1a8', '1a1', '1b8'].includes(String(e.code).toLowerCase()) ? 'gpu' : 'driver', isSystem ? 2 : 4, L(`${fmt(e.time)} : erreur noyau ${e.code} (blocage matériel/pilote)`, `${fmt(e.time)}: kernel error ${e.code} (hardware/driver hang)`)); break;
      case 'bsod': { const b = BUGCHECKS[e.code]; add(b ? b[0] : 'driver', 6, L(`${fmt(e.time)} : écran bleu ${b ? b[1] : e.code || ''}`, `${fmt(e.time)}: blue screen ${b ? b[1] : e.code || ''}`)); break; }
      case 'power_loss': add(e.bugcheck ? (BUGCHECKS[e.bugcheck]?.[0] || 'driver') : 'power', 4, L(`${fmt(e.time)} : redémarrage brutal sans arrêt propre${e.bugcheck ? ' (code ' + e.bugcheck + ')' : ' — coupure d’alimentation, surchauffe ou bouton maintenu'}`, `${fmt(e.time)}: sudden restart without clean shutdown${e.bugcheck ? ' (code ' + e.bugcheck + ')' : ' — power loss, overheating or power button held'}`)); break;
      case 'whea': add('hardware', 6, L(`${fmt(e.time)} : erreur matérielle FATALE (WHEA) signalée par le processeur/la carte mère`, `${fmt(e.time)}: FATAL hardware error (WHEA) reported by the CPU/motherboard`)); break;
      case 'whea_cpu': add('hardware', 1.5, L(`${fmt(e.time)} : erreur processeur corrigée (WHEA 19) — instabilité CPU/overclocking/tension`, `${fmt(e.time)}: corrected CPU error (WHEA 19) — CPU/overclock/voltage instability`)); break;
      case 'whea_ram': add('ram', 2, L(`${fmt(e.time)} : erreur mémoire corrigée (WHEA 47) — barrette de RAM fragile`, `${fmt(e.time)}: corrected memory error (WHEA 47) — weak RAM stick`)); break;
      case 'whea_pcie': add('pcie', 0.15, L(`${fmt(e.time)} : erreurs PCI Express corrigées (WHEA 17) — souvent la gestion d’énergie PCIe (ASPM), généralement bénin`, `${fmt(e.time)}: corrected PCI Express errors (WHEA 17) — usually PCIe power management (ASPM), generally harmless`)); break;
      case 'low_memory': add('ram', 5, L(`${fmt(e.time)} : Windows a manqué de mémoire (RAM + fichier d’échange pleins)`, `${fmt(e.time)}: Windows ran out of memory (RAM + page file full)`)); break;
      case 'disk_error': add('disk', 3, L(`${fmt(e.time)} : erreur de disque/stockage (${e.provider})`, `${fmt(e.time)}: drive/storage error (${e.provider})`)); break;
      case 'unexpected_shutdown': add('power', 1, null); break;
    }
  }

  // 3) Contexte du PC
  if (ctx.ramTotalGB && ctx.ramTotalGB < 16 && (scores.ram || scores.runtime || isVideoTarget(target))) add('ram', 2, L(`Seulement ${ctx.ramTotalGB} Go de RAM pour ce type de logiciel`, `Only ${ctx.ramTotalGB} GB of RAM for this kind of app`));
  if (crashData.autoPagefile === false && (crashData.pagefile || []).length === 0) add('ram', 4, L('Le fichier d’échange est désactivé', 'The page file is disabled'));
  if (ctx.gpuDriverDate && scores.gpu) {
    const age = Math.floor((Date.now() - new Date(ctx.gpuDriverDate)) / 86400000);
    if (age > 180) add('gpu', 3, L(`Pilote graphique daté du ${ctx.gpuDriverDate} (${Math.round(age / 30)} mois)`, `Graphics driver dated ${ctx.gpuDriverDate} (${Math.round(age / 30)} months)`));
  }
  if (isVideoTarget(target) && !scores.gpu && !scores.codec && appEvents.length) add('codec', 1, L('Les crashs d’export vidéo viennent souvent de l’encodeur matériel ou d’un fichier source (vidéo de téléphone)', 'Video-export crashes often come from the hardware encoder or a source file (phone video)'));

  if (scores.pcie) scores.pcie.score = Math.min(scores.pcie.score, 1); // bruit fréquent sur portables
  const total = Object.values(scores).reduce((s, x) => s + x.score, 0) || 1;
  const causes = Object.entries(scores)
    .filter(([, v]) => v.score > 0)
    .map(([k, v]) => ({ id: k, title: CAUSES[k]?.title || k, confidence: Math.round((v.score / total) * 100), evidence: v.evidence, tutorials: CAUSES[k]?.tutorials || [] }))
    .sort((a, b) => b.confidence - a.confidence)
    .filter((c, i) => i === 0 || c.confidence >= 3); // on masque les pistes négligeables

  const severity = (sysEvents.some(e => e.kind === 'bsod' || e.kind === 'whea') || appEvents.length >= 5) ? 'critical' : appEvents.length ? 'warning' : 'ok';
  return {
    target: isSystem ? L('L’ordinateur (système)', 'The computer (system)') : friendlyName(target),
    rawTarget: isSystem ? null : target,
    days: crashData.days,
    counts: {
      crashes: appEvents.filter(e => ['app_crash', 'wer_app', 'dotnet_crash'].includes(e.kind)).length,
      hangs: hangs.length,
      bsod: sysEvents.filter(related).filter(e => e.kind === 'bsod').length,
      powerLoss: sysEvents.filter(related).filter(e => e.kind === 'power_loss').length,
      gpuResets: sysEvents.filter(related).filter(e => e.kind === 'gpu_tdr' || e.kind === 'live_kernel').length,
      dumps: (crashData.dumps || []).length,
    },
    severity,
    causes,
    groups: [...groups.values()].sort((a, b) => b.count - a.count).slice(0, 10).map(g => ({ ...g, codeText: codeText(g.code), moduleClass: classifyModule(g.module, g.modulePath)?.label || null })),
    timeline: [...appEvents, ...sysEvents.filter(related)].filter((e, i, a) => a.indexOf(e) === i)
      .sort((a, b) => (a.time < b.time ? 1 : -1)).slice(0, 60)
      .map(e => ({ time: e.time, kind: e.kind, app: e.app, module: e.module, code: e.code, provider: e.provider, message: (e.message || '').slice(0, 160) })),
    summary: summarize(causes, appEvents, isSystem),
  };
}

function isVideoTarget(t) { return /premiere|resolve|davinci|vegas|capcut|filmora|obs|handbrake|media encoder|after ?effects|afterfx|shotcut|kdenlive|blender|clipchamp|powerdirector/i.test(t || ''); }
function fmt(t) { return new Date(t).toLocaleString(locale(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }

function summarize(causes, events, isSystem) {
  if (!events.length && !causes.length) return isSystem ? L('Aucun incident système grave sur la période. Ton PC semble stable.', 'No serious system incident in this period. Your PC looks stable.') : L('Aucun crash enregistré pour ce logiciel sur la période. Si le crash est récent, reproduis-le puis relance l’analyse.', 'No crash recorded for this app in this period. If it is recent, reproduce it and run the analysis again.');
  if (!causes.length) return L('Des incidents ont été trouvés mais sans indice clair : utilise « Vérifier avec Claude » pour une analyse plus poussée.', 'Incidents were found but without a clear lead: use “Check with Claude” for a deeper analysis.');
  const top = causes[0];
  return L(`Cause la plus probable : ${top.title} (${top.confidence} %).${causes[1] ? ` Piste secondaire : ${causes[1].title} (${causes[1].confidence} %).` : ''}`, `Most likely cause: ${top.title} (${top.confidence} %).${causes[1] ? ` Secondary lead: ${causes[1].title} (${causes[1].confidence} %).` : ''}`);
}

module.exports = { diagnose, crashTargets, matchApp, friendlyName };
