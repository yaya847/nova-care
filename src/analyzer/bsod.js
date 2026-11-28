// Écrans bleus : explication des codes d'arrêt et de leurs paramètres, pilotes connus, santé de l'écriture des .dmp.
const { L } = require('../i18n');

const norm = c => (c ? '0x' + String(c).replace(/^0x/i, '').replace(/^0+(?=.)/, '').toLowerCase() : null);
const hexU = c => '0x' + String(c).slice(2).toUpperCase();
const num = p => { try { return BigInt(p); } catch { return null; } };

// code → [catégorie, NOM, explication simple]
const CODES = () => ({
  '0xa': ['driver', 'IRQL_NOT_LESS_OR_EQUAL', L('Un pilote a lu une adresse mémoire interdite.', 'A driver read a forbidden memory address.')],
  '0xd1': ['driver', 'DRIVER_IRQL_NOT_LESS_OR_EQUAL', L('Un pilote (souvent réseau, Wi-Fi ou audio) a accédé à une mauvaise adresse mémoire.', 'A driver (often network, Wi-Fi or audio) accessed a bad memory address.')],
  '0x1a': ['ram', 'MEMORY_MANAGEMENT', L('La gestion de la mémoire est corrompue : RAM ou pilote.', 'Memory management is corrupted: RAM or driver.')],
  '0x19': ['driver', 'BAD_POOL_HEADER', L('Un pilote a abîmé une zone de mémoire partagée.', 'A driver damaged a shared memory area.')],
  '0xc2': ['driver', 'BAD_POOL_CALLER', L('Un pilote a mal utilisé la mémoire partagée.', 'A driver misused shared memory.')],
  '0x1e': ['driver', 'KMODE_EXCEPTION_NOT_HANDLED', L('Un pilote a fait une erreur que Windows n’a pas pu rattraper.', 'A driver made an error Windows could not recover from.')],
  '0x3b': ['driver', 'SYSTEM_SERVICE_EXCEPTION', L('Erreur dans un pilote pendant un appel système (souvent pilote graphique ou antivirus).', 'Error in a driver during a system call (often graphics driver or antivirus).')],
  '0x4e': ['ram', 'PFN_LIST_CORRUPT', L('La liste des pages mémoire est corrompue : pilote défaillant ou RAM.', 'The memory page list is corrupted: faulty driver or RAM.')],
  '0x50': ['ram', 'PAGE_FAULT_IN_NONPAGED_AREA', L('Accès à une mémoire qui n’existe pas : RAM, pilote ou antivirus.', 'Access to memory that does not exist: RAM, driver or antivirus.')],
  '0x7a': ['disk', 'KERNEL_DATA_INPAGE_ERROR', L('Windows n’a pas pu relire des données sur le disque : disque, câble ou pilote de stockage.', 'Windows could not read data back from the drive: drive, cable or storage driver.')],
  '0x7e': ['driver', 'SYSTEM_THREAD_EXCEPTION_NOT_HANDLED', L('Un pilote a planté dans un processus système.', 'A driver crashed in a system thread.')],
  '0x9f': ['power', 'DRIVER_POWER_STATE_FAILURE', L('Un pilote n’a pas répondu à temps lors d’un changement d’état d’alimentation (veille, réveil, économie d’énergie).', 'A driver did not respond in time during a power state change (sleep, wake, power saving).')],
  '0xa0': ['power', 'INTERNAL_POWER_ERROR', L('Erreur dans la gestion de l’alimentation (souvent veille prolongée ou démarrage rapide).', 'Power management error (often hibernation or fast startup).')],
  '0xef': ['system', 'CRITICAL_PROCESS_DIED', L('Un processus vital de Windows s’est arrêté : fichiers système ou disque.', 'A vital Windows process stopped: system files or drive.')],
  '0xf4': ['disk', 'CRITICAL_OBJECT_TERMINATION', L('Un élément vital de Windows s’est arrêté, souvent à cause du disque.', 'A vital Windows component stopped, often because of the drive.')],
  '0x101': ['hardware', 'CLOCK_WATCHDOG_TIMEOUT', L('Un cœur du processeur ne répondait plus : chaleur, overclocking ou BIOS.', 'A CPU core stopped responding: heat, overclocking or BIOS.')],
  '0x116': ['gpu', 'VIDEO_TDR_FAILURE', L('La carte graphique ne répondait plus et n’a pas pu être relancée.', 'The graphics card stopped responding and could not be restarted.')],
  '0x117': ['gpu', 'VIDEO_TDR_TIMEOUT_DETECTED', L('La carte graphique a mis trop de temps à répondre (elle a été relancée).', 'The graphics card took too long to respond (it was restarted).')],
  '0x119': ['gpu', 'VIDEO_SCHEDULER_INTERNAL_ERROR', L('Erreur dans la file d’attente de la carte graphique : pilote graphique.', 'Error in the graphics card queue: graphics driver.')],
  '0x124': ['hardware', 'WHEA_UNCORRECTABLE_ERROR', L('Le matériel a signalé une erreur grave qu’il n’a pas pu corriger.', 'The hardware reported a serious error it could not correct.')],
  '0x133': ['disk', 'DPC_WATCHDOG_VIOLATION', L('Un pilote (souvent stockage ou carte graphique) a bloqué le processeur trop longtemps.', 'A driver (often storage or graphics) blocked the CPU for too long.')],
  '0x139': ['driver', 'KERNEL_SECURITY_CHECK_FAILURE', L('Une structure interne de Windows a été abîmée : pilote ou RAM.', 'An internal Windows structure was damaged: driver or RAM.')],
  '0x141': ['gpu', 'VIDEO_ENGINE_TIMEOUT_DETECTED', L('Une partie de la carte graphique a cessé de répondre (rapport sans écran bleu).', 'Part of the graphics card stopped responding (report without blue screen).')],
  '0x144': ['driver', 'BUGCODE_USB3_DRIVER', L('Erreur du pilote USB 3.', 'USB 3 driver error.')],
  '0x154': ['disk', 'UNEXPECTED_STORE_EXCEPTION', L('Erreur de lecture mémoire/disque, souvent liée au disque ou à l’antivirus.', 'Memory/drive read error, often linked to the drive or antivirus.')],
  '0x193': ['gpu', 'VIDEO_DXGKRNL_LIVEDUMP', L('Rapport automatique de la carte graphique (sans écran bleu).', 'Automatic graphics card report (no blue screen).')],
  '0x1a8': ['power', 'BUGCODE_WIFIADAPTER_DRIVER', L('Le pilote Wi-Fi s’est bloqué.', 'The Wi-Fi driver froze.')],
});

// Paramètres : ce qu'ils disent en clair pour les codes les plus utiles
function decodeParams(code, params = []) {
  const c = norm(code), p1 = num(params[0]);
  if (p1 == null) return null;
  if (c === '0x9f') return ({
    1n: L('Un objet de périphérique a été libéré alors qu’une demande d’alimentation était en cours.', 'A device object was freed while a power request was pending.'),
    2n: L('Un pilote a mal transmis une demande d’alimentation.', 'A driver mishandled a power request.'),
    3n: L('Un périphérique a bloqué une demande d’alimentation trop longtemps (cas typique : carte graphique ou stockage qui se réveille mal).', 'A device held a power request too long (typical case: graphics card or storage waking up badly).'),
    4n: L('Délai dépassé pendant la mise en veille ou le réveil, dans le gestionnaire de périphériques.', 'Timed out during sleep or wake in the Plug and Play manager.'),
  })[p1] || null;
  if (c === '0x124') return ({
    0n: L('Erreur du processeur (Machine Check).', 'CPU error (Machine Check).'),
    1n: L('Erreur du processeur corrigée puis devenue fatale.', 'Corrected CPU error that became fatal.'),
    3n: L('Interruption matérielle critique (NMI).', 'Critical hardware interrupt (NMI).'),
    4n: L('Erreur sur le bus PCI Express (lien vers la carte graphique, le stockage ou le Wi-Fi).', 'PCI Express bus error (link to the graphics card, storage or Wi-Fi).'),
  })[p1] || null;
  if (c === '0x4e') return ({
    0x7n: L('Une page mémoire a été libérée alors qu’elle était encore utilisée (souvent un pilote).', 'A memory page was freed while still in use (often a driver).'),
    0x8fn: L('Liste des pages libres corrompue.', 'Free page list corrupted.'),
    0x99n: L('Entrée de table de pages invalide : pilote ou RAM.', 'Invalid page table entry: driver or RAM.'),
    0x9an: L('Page verrouillée corrompue (souvent un pilote).', 'Corrupted locked page (often a driver).'),
  })[p1] || null;
  if (c === '0x1a') return ({
    0x41790n: L('Table de pages corrompue : très souvent la RAM.', 'Page table corrupted: very often the RAM.'),
    0x41792n: L('Entrée de page corrompue : souvent la RAM.', 'Corrupted page entry: often the RAM.'),
    0x61941n: L('Accès mémoire invalide : souvent un pilote.', 'Invalid memory access: often a driver.'),
  })[p1] || null;
  return null;
}

// Pilotes connus : nom du fichier → qui c'est, catégorie, tuto
const DRIVERS = () => [
  [/^nvlddmkm|^nvhda|^nvvad/i, L('Pilote graphique NVIDIA', 'NVIDIA graphics driver'), 'gpu', 'gpu-driver'],
  [/^igdkmd|^igfx|^igdkmdn|^igdkmdx/i, L('Pilote graphique Intel', 'Intel graphics driver'), 'gpu', 'gpu-driver'],
  [/^atikmdag|^amdkmdag|^atikmpag|^amdkmpfd/i, L('Pilote graphique AMD', 'AMD graphics driver'), 'gpu', 'gpu-driver'],
  [/^dxgkrnl|^dxgmms/i, L('Noyau graphique de Windows (cause réelle : pilote graphique)', 'Windows graphics kernel (real cause: graphics driver)'), 'gpu', 'gpu-driver'],
  [/^iastor|^iastora|^iastorac|^iastorav/i, L('Pilote de stockage Intel Rapid Storage (RST)', 'Intel Rapid Storage (RST) storage driver'), 'disk', 'disk-health'],
  [/^storport|^stornvme|^storahci|^disk\.sys|^classpnp|^ataport/i, L('Pilote de stockage Windows (disque)', 'Windows storage driver (drive)'), 'disk', 'disk-health'],
  [/^ntfs/i, L('Système de fichiers NTFS (disque)', 'NTFS file system (drive)'), 'disk', 'disk-health'],
  [/^netwtw|^netwbw|^rtwlane|^athw|^bcmwl|^rtl8|^rt640|^e1[dr]/i, L('Pilote réseau / Wi-Fi', 'Network / Wi-Fi driver'), 'driver', 'software-update'],
  [/^usbxhci|^ucx01000|^usbhub/i, L('Pilote USB', 'USB driver'), 'driver', 'software-update'],
  [/^wdfilter|^wdboot|^mpfilter/i, L('Microsoft Defender', 'Microsoft Defender'), 'driver', 'defender'],
  [/^acpi|^intelppm|^pci\.sys/i, L('Gestion d’énergie / carte mère (BIOS, chipset)', 'Power management / motherboard (BIOS, chipset)'), 'power', 'hardware-instability'],
  [/^ntoskrnl|^ntkrnl|^hal\.dll|^memory_corruption/i, L('Noyau Windows : la vraie cause est en amont (souvent RAM ou un autre pilote)', 'Windows kernel: the real cause is upstream (often RAM or another driver)'), 'ram', 'ram-test'],
];

function driverInfo(image) {
  if (!image) return null;
  const hit = DRIVERS().find(([re]) => re.test(image));
  return hit ? { who: hit[1], cat: hit[2], tutorial: hit[3] } : { who: L('Pilote tiers', 'Third-party driver'), cat: 'driver', tutorial: 'software-update' };
}

function explainCode(code, params) {
  const c = norm(code), info = CODES()[c];
  return { code: c, name: info?.[1] || null, cat: info?.[0] || 'driver', text: info?.[2] || L('Code peu courant : l’analyse précise (WinDbg) ou Claude donneront plus de détails.', 'Uncommon code: the precise analysis (WinDbg) or Claude will give more details.'), param: decodeParams(c, params) };
}

// Pourquoi Windows n'enregistre pas (ou mal) les fichiers d'écran bleu
function writeHealth(setup, files) {
  const problems = [];
  const fails = setup.writeFailures || [];
  const n161 = fails.filter(f => f.id === 161).length, n49 = fails.filter(f => f.id === 49).length, n46 = fails.filter(f => f.id === 46).length;
  if (setup.enabled === 0) problems.push({ sev: 'critical', text: L('L’enregistrement des écrans bleus est désactivé dans Windows.', 'Blue screen recording is turned off in Windows.') });
  if (n161) {
    const dates = [...new Set(fails.filter(f => f.id === 161).map(f => f.time.slice(0, 10)))];
    problems.push({ sev: 'critical', text: L(`Windows a essayé d’écrire le fichier de crash mais a échoué ${dates.length} fois (${dates.slice(0, 5).map(d => d.split('-').reverse().slice(0, 2).join('/')).join(', ')}). Cause habituelle : le disque ou son pilote (Intel RST) ne répond plus au moment du crash.`, `Windows tried to write the crash file but failed ${dates.length} time(s) (${dates.slice(0, 5).join(', ')}). Usual cause: the drive or its driver (Intel RST) stops responding at crash time.`) });
  }
  if (n49) problems.push({ sev: 'warning', text: L('Le fichier d’échange est trop petit pour contenir le fichier de crash.', 'The page file is too small to hold the crash file.') });
  if (n46) problems.push({ sev: 'warning', text: L('L’initialisation de l’enregistrement des crashs a échoué au démarrage.', 'Crash recording failed to initialise at startup.') });
  const onC = (setup.pagefile || []).some(p => /^c:/i.test(p.Name));
  if (!onC && !setup.autoPagefile) problems.push({ sev: 'warning', text: L('Pas de fichier d’échange sur C: : Windows ne peut pas enregistrer les écrans bleus.', 'No page file on C:: Windows cannot record blue screens.') });
  if (setup.freeC != null && setup.freeC < 2 * 1024 ** 3) problems.push({ sev: 'warning', text: L('Moins de 2 Go libres sur C: : le fichier de crash risque de ne pas être copié au redémarrage.', 'Less than 2 GB free on C:: the crash file may not be copied at restart.') });
  const realBsod = (setup.bugchecks || []).length;
  if (realBsod && !files.some(f => !f.live) && !n161) problems.push({ sev: 'info', text: L(`${realBsod} écran(s) bleu(s) enregistré(s) dans le journal, mais aucun fichier .dmp trouvé (il a peut-être été supprimé par un nettoyage).`, `${realBsod} blue screen(s) in the log, but no .dmp file found (it may have been removed by a cleanup).`) });
  return problems;
}

// Répétitions : le même code avec les mêmes paramètres = la même panne qui revient, au même endroit
function insights(events) {
  const out = [], groups = new Map();
  for (const e of events) {
    if (!e.code) continue;
    const k = `${norm(e.code)}|${(e.params || []).slice(0, norm(e.code) === '0x9f' ? 1 : 2).map(p => { const v = num(p); return v == null ? p : v.toString(16); }).join('|')}`;
    groups.set(k, [...(groups.get(k) || []), e]);
  }
  const dates = list => [...new Set(list.map(e => e.time.slice(0, 10)))].map(d => d.split('-').reverse().slice(0, 2).join('/')).join(', ');
  for (const [k, list] of groups) {
    const [c, p1, p2] = k.split('|');
    if (list.length < 2) continue;
    if (['0x4e', '0x1a', '0x50'].includes(c) && p2 && p2 !== '0') {
      out.push({ sev: 'critical', cat: 'ram', tutorial: 'ram-test', title: L('La même adresse mémoire est touchée à chaque fois', 'The same memory address is hit every time'),
        text: L(`${list.length} écrans bleus ${hexU(c)} (${dates(list)}) ont exactement les mêmes paramètres : c’est la même page de mémoire physique (n° 0x${p2}) qui est corrompue à chaque fois. Une erreur qui revient toujours au même endroit désigne surtout la RAM elle-même (une cellule défaillante), plus rarement un pilote. Le test Windows peut la rater : MemTest86 avec au moins 4 passes est plus fiable.`,
          `${list.length} ${hexU(c)} blue screens (${dates(list)}) have exactly the same parameters: the same physical memory page (no. 0x${p2}) is corrupted every time. An error that always comes back at the same place mostly points to the RAM itself (a faulty cell), more rarely to a driver. The Windows test can miss it: MemTest86 with at least 4 passes is more reliable.`) });
    } else if (c === '0x9f' && p1 === '3') {
      out.push({ sev: 'critical', cat: 'power', tutorial: 'pcie-power', title: L('Un périphérique se réveille mal, encore et encore', 'A device keeps waking up badly'),
        text: L(`${list.length} écrans bleus 0x9F (${dates(list)}) : à chaque fois, un périphérique a bloqué une demande d’alimentation. Sur un portable avec deux puces graphiques, c’est le plus souvent la carte NVIDIA ou le stockage, aggravé par l’économie d’énergie PCI Express. L’analyse WinDbg d’un futur fichier .dmp donnera le nom exact du pilote.`,
          `${list.length} 0x9F blue screens (${dates(list)}): each time a device held a power request. On a laptop with two graphics chips it is most often the NVIDIA card or storage, made worse by PCI Express power saving. A WinDbg analysis of a future .dmp file will give the exact driver name.`) });
    } else {
      out.push({ sev: 'warning', cat: CODES()[c]?.[0] || 'driver', tutorial: null, title: L(`Le même écran bleu revient (${list.length} fois)`, `The same blue screen comes back (${list.length} times)`),
        text: L(`${hexU(c)} ${CODES()[c]?.[1] || ''} avec les mêmes paramètres le ${dates(list)} : c’est la même panne, pas des pannes au hasard.`, `${hexU(c)} ${CODES()[c]?.[1] || ''} with the same parameters on ${dates(list)}: it is the same fault, not random ones.`) });
    }
  }
  return out;
}

module.exports = { explainCode, decodeParams, driverInfo, writeHealth, insights, norm };
