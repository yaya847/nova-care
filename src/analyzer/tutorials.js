// Bibliothèque de tutos (FR/EN) : texte simple + schéma (étapes dessinées en diagramme).
// Chaque tuto est une fonction du contexte (matériel/profil) pour donner les BONS liens et pièces.
const { L } = require('../i18n');

function gpuVendor(ctx) {
  const n = (ctx?.gpuName || '').toLowerCase();
  if (n.includes('nvidia') || n.includes('geforce') || n.includes('rtx') || n.includes('gtx')) return 'nvidia';
  if (n.includes('amd') || n.includes('radeon')) return 'amd';
  if (n.includes('intel')) return 'intel';
  return 'unknown';
}

const GPU_DRIVER = {
  nvidia: { app: 'NVIDIA App', url: 'https://www.nvidia.com/software/nvidia-app/' },
  amd: { app: 'AMD Software: Adrenalin Edition', url: 'https://www.amd.com/support/download/drivers.html' },
  intel: { app: 'Intel Driver & Support Assistant', url: 'https://www.intel.com/content/www/us/en/support/detect.html' },
  unknown: { app: null, url: 'ms-settings:windowsupdate' },
};

const T = {
  'gpu-driver': ctx => {
    const v = GPU_DRIVER[gpuVendor(ctx)];
    const app = v.app || L('l’outil du fabricant de la carte graphique', 'the graphics card maker’s tool');
    return {
      title: L('Mettre à jour le pilote graphique (proprement)', 'Update the graphics driver (cleanly)'),
      intro: L(`Ta carte graphique (${ctx?.gpuName || 'inconnue'}) utilise un pilote ${ctx?.gpuDriverDate ? 'daté du ' + ctx.gpuDriverDate : 'ancien'}. Un pilote récent corrige beaucoup de crashs d’export vidéo et de jeux.`,
        `Your graphics card (${ctx?.gpuName || 'unknown'}) uses a driver ${ctx?.gpuDriverDate ? 'dated ' + ctx.gpuDriverDate : 'that is old'}. A recent driver fixes many video-export and game crashes.`),
      schema: L(['Télécharger', 'Nettoyer l’ancien (option)', 'Installer', 'Redémarrer', 'Tester un export'], ['Download', 'Clean the old one (optional)', 'Install', 'Restart', 'Test an export']),
      steps: [
        { title: L('Télécharger le bon pilote', 'Download the right driver'), text: L(`Installe « ${app} » : il détecte automatiquement ton modèle et propose le dernier pilote stable.`, `Install “${app}”: it detects your model and offers the latest stable driver.`), link: v.url },
        { title: L('Nettoyage complet (si crashs répétés)', 'Full clean-up (if crashes keep happening)'), text: L('Display Driver Uninstaller (DDU) en mode sans échec supprime toute trace de l’ancien pilote. Seulement si une simple mise à jour ne suffit pas.', 'Display Driver Uninstaller (DDU) in Safe Mode removes every trace of the old driver. Only if a normal update is not enough.'), link: 'https://www.guru3d.com/download/display-driver-uninstaller-download/' },
        { title: L('Installer', 'Install'), text: L('Choisis « Installation propre » si l’option existe. Pour le montage, NVIDIA propose le pilote « Studio », plus stable que « Game Ready ».', 'Pick “Clean install” if offered. For video editing NVIDIA offers the “Studio” driver, more stable than “Game Ready”.') },
        { title: L('Redémarrer puis tester', 'Restart and test'), text: L('Redémarre le PC, relance ton logiciel et refais l’action qui plantait.', 'Restart the PC, open your software again and redo what crashed.') },
      ],
      risk: L('Faible', 'Low'),
    };
  },
  'encoder-switch': () => ({
    title: L('Contourner un crash à l’export vidéo', 'Work around a video-export crash'),
    intro: L('Quand l’export plante, c’est très souvent l’encodeur matériel (NVENC, AMF, Quick Sync) ou un effet GPU. On isole le problème étape par étape.', 'When exports crash it is very often the hardware encoder (NVENC, AMF, Quick Sync) or a GPU effect. We isolate the problem step by step.'),
    schema: L(['Encodage logiciel', 'Désactiver accélération GPU', 'Vider le cache média', 'Exporter par morceaux'], ['Software encoding', 'Disable GPU acceleration', 'Clear media cache', 'Export in parts']),
    steps: [
      { title: L('Passer en encodage logiciel', 'Switch to software encoding'), text: L('Réglages d’export : encodage « Logiciel » au lieu de « Matériel » (Premiere, DaVinci, OBS/HandBrake : x264 au lieu de NVENC). Si ça ne plante plus, le coupable est le pilote GPU.', 'In export settings choose “Software” instead of “Hardware” encoding (Premiere, DaVinci, OBS/HandBrake: x264 instead of NVENC). If it stops crashing, the GPU driver is the culprit.') },
      { title: L('Désactiver le rendu GPU', 'Disable GPU rendering'), text: L('Premiere : Paramètres du projet → Moteur « Logiciel uniquement ». DaVinci : Préférences → Mémoire et GPU.', 'Premiere: Project settings → Renderer “Software only”. DaVinci: Preferences → Memory and GPU.') },
      { title: L('Vider le cache média', 'Clear the media cache'), text: L('Des caches corrompus provoquent des plantages : vide-les depuis les préférences du logiciel.', 'Corrupted caches cause crashes: clear them from the software preferences.') },
      { title: L('Exporter par morceaux', 'Export in parts'), text: L('Exporte en 2-3 parties : si une seule plante, c’est un clip précis (souvent une vidéo de téléphone à fréquence variable : convertis-la avec HandBrake).', 'Export in 2-3 parts: if only one crashes, it is a specific clip (often a variable-frame-rate phone video: convert it with HandBrake).') },
    ],
    risk: L('Aucun', 'None'),
  }),
  'ram-xmp': ctx => ({
    title: L('Activer le profil XMP / EXPO de la RAM', 'Enable the RAM XMP / EXPO profile'),
    intro: L(`Ta RAM tourne à ${ctx?.ramConfigured || '?'} MHz au lieu de ${ctx?.ramRated || '?'} MHz. Le profil XMP (Intel) ou EXPO (AMD) du BIOS active la vitesse prévue.`, `Your RAM runs at ${ctx?.ramConfigured || '?'} MHz instead of ${ctx?.ramRated || '?'} MHz. The XMP (Intel) or EXPO (AMD) BIOS profile enables the rated speed.`),
    schema: L(['Redémarrer', 'Entrer dans le BIOS', 'Activer XMP/EXPO', 'Sauvegarder (F10)', 'Tester'], ['Restart', 'Enter BIOS', 'Enable XMP/EXPO', 'Save (F10)', 'Test']),
    steps: [
      { title: L('Entrer dans le BIOS', 'Enter the BIOS'), text: L('Redémarre et appuie plusieurs fois sur Suppr ou F2.', 'Restart and press Del or F2 repeatedly.') },
      { title: L('Activer le profil', 'Enable the profile'), text: L('Cherche « XMP », « EXPO », « DOCP » (ASUS) ou « A-XMP » (MSI) → Profil 1.', 'Look for “XMP”, “EXPO”, “DOCP” (ASUS) or “A-XMP” (MSI) → Profile 1.') },
      { title: L('Sauvegarder', 'Save'), text: L('F10 → Oui. Le premier démarrage peut être plus long : normal.', 'F10 → Yes. The first boot can be slower: normal.') },
      { title: L('Vérifier la stabilité', 'Check stability'), text: L('Si des crashs apparaissent, désactive XMP : signe d’instabilité mémoire.', 'If crashes appear, disable XMP: a sign of memory instability.') },
    ],
    risk: L('Faible (réversible)', 'Low (reversible)'),
  }),
  'ram-upgrade': ctx => ({
    title: L('Ajouter / remplacer de la RAM (sans se tromper)', 'Add / replace RAM (without mistakes)'),
    intro: L(`Ton PC utilise de la ${ctx?.ramType || 'RAM'} ; ${ctx?.ramSlotsUsed ?? '?'} emplacement(s) occupé(s) sur ${ctx?.ramSlotsTotal ?? '?'}. Maximum annoncé : ${ctx?.ramMaxGB ? ctx.ramMaxGB + ' Go' : 'inconnu'}.`, `Your PC uses ${ctx?.ramType || 'RAM'}; ${ctx?.ramSlotsUsed ?? '?'} of ${ctx?.ramSlotsTotal ?? '?'} slot(s) used. Stated maximum: ${ctx?.ramMaxGB ? ctx.ramMaxGB + ' GB' : 'unknown'}.`),
    schema: L(['Vérifier type + vitesse', 'Acheter un kit identique', 'PC éteint et débranché', 'Installer en double canal', 'Vérifier dans Windows'], ['Check type + speed', 'Buy a matching kit', 'PC off and unplugged', 'Install in dual channel', 'Check in Windows']),
    steps: [
      { title: L('Ce qu’il faut acheter', 'What to buy'), text: L(`Type : ${ctx?.ramType || 'voir fiche'} — vitesse : ${ctx?.ramRated || '?'} MHz — format : ${ctx?.isLaptop ? 'SO-DIMM (portable)' : 'DIMM (PC fixe)'}. Idéal : 2 barrettes identiques (ex. 2×16 Go pour le montage).`, `Type: ${ctx?.ramType || 'see spec sheet'} — speed: ${ctx?.ramRated || '?'} MHz — form factor: ${ctx?.isLaptop ? 'SO-DIMM (laptop)' : 'DIMM (desktop)'}. Ideal: 2 identical sticks (e.g. 2×16 GB for editing).`) },
      { title: L('Liste de compatibilité', 'Compatibility list'), text: L(`Cherche la « QVL » de ta carte mère : ${ctx?.board || 'modèle'}.`, `Look up your motherboard “QVL”: ${ctx?.board || 'model'}.`), link: ctx?.board ? `https://www.google.com/search?q=${encodeURIComponent(ctx.board + ' memory QVL')}` : undefined },
      { title: L('Installation', 'Installation'), text: L('PC débranché, touche le boîtier métallique. Sur 4 emplacements, utilise d’abord A2 et B2 (double canal). Enfonce jusqu’au clic.', 'PC unplugged, touch the metal case. With 4 slots use A2 and B2 first (dual channel). Push until it clicks.') },
      { title: L('Contrôle', 'Check'), text: L('Relance l’app → Composants : la nouvelle quantité doit apparaître.', 'Reopen the app → Components: the new amount should appear.') },
    ],
    risk: L('Moyen (manipulation matérielle)', 'Medium (hardware handling)'),
  }),
  'disk-space': () => ({
    title: L('Libérer de l’espace disque', 'Free up disk space'),
    intro: L('Sous 10-15 % d’espace libre, Windows ralentit et les exports vidéo peuvent échouer.', 'Below 10-15 % free space Windows slows down and video exports can fail.'),
    schema: L(['Nettoyage Windows', 'Vider les caches vidéo', 'Désinstaller l’inutile', 'Déplacer les rushs'], ['Windows clean-up', 'Clear video caches', 'Uninstall unused apps', 'Move footage']),
    steps: [
      { title: L('Assistant de stockage', 'Storage Sense'), text: L('Paramètres → Système → Stockage → Recommandations de nettoyage.', 'Settings → System → Storage → Cleanup recommendations.'), link: 'ms-settings:storagesense' },
      { title: L('Caches des logiciels de montage', 'Editing software caches'), text: L('Les caches Premiere/DaVinci peuvent peser des dizaines de Go.', 'Premiere/DaVinci caches can weigh tens of GB.') },
      { title: L('Désinstaller', 'Uninstall'), text: L('Paramètres → Applications : trie par taille.', 'Settings → Apps: sort by size.'), link: 'ms-settings:appsfeatures' },
      { title: L('Déplacer les fichiers lourds', 'Move heavy files'), text: L('Garde les rushs sur un second disque, C: pour Windows et les logiciels.', 'Keep footage on a second drive, C: for Windows and apps.') },
    ],
    risk: L('Aucun', 'None'),
  }),
  'ssd-upgrade': ctx => ({
    title: L('Passer sur un SSD (le plus gros boost possible)', 'Switch to an SSD (the biggest possible boost)'),
    intro: L('Windows est sur un disque dur mécanique : un SSD rend le PC 5 à 10× plus réactif. « SATA III » = « SATA 6 Gb/s », souvent écrit juste « SATA » : c’est la même chose.', 'Windows is on a mechanical hard drive: an SSD makes the PC 5-10× snappier. “SATA III” = “SATA 6 Gb/s”, often written just “SATA”: same thing.'),
    schema: L(['Choisir le SSD', 'Cloner le disque', 'Installer', 'Démarrer sur le SSD'], ['Pick the SSD', 'Clone the drive', 'Install', 'Boot from the SSD']),
    steps: [
      { title: L('Quel SSD ?', 'Which SSD?'), text: L(`${ctx?.isLaptop ? 'Portable : SSD 2,5" SATA III épaisseur 7 mm (rentre partout), ou NVMe M.2 si un port M.2 existe.' : 'PC fixe : SSD NVMe M.2 si la carte mère a un port M.2, sinon SSD 2,5" SATA III.'} 1 To conseillé pour le montage.`, `${ctx?.isLaptop ? 'Laptop: 2.5" SATA III SSD, 7 mm thick (fits everywhere), or NVMe M.2 if there is an M.2 slot.' : 'Desktop: NVMe M.2 SSD if the motherboard has an M.2 slot, otherwise a 2.5" SATA III SSD.'} 1 TB recommended for editing.`), link: ctx?.board ? `https://www.google.com/search?q=${encodeURIComponent(ctx.board + ' M.2 slot')}` : undefined },
      { title: L('Cloner', 'Clone'), text: L('Macrium Reflect ou l’outil du fabricant du SSD (Samsung Data Migration, Acronis pour Crucial…).', 'Macrium Reflect or the SSD maker’s tool (Samsung Data Migration, Acronis for Crucial…).') },
      { title: L('Installer et démarrer', 'Install and boot'), text: L('Dans le BIOS, mets le SSD en premier périphérique de démarrage.', 'In the BIOS set the SSD as the first boot device.') },
    ],
    risk: L('Moyen', 'Medium'),
  }),
  'disk-health': () => ({
    title: L('Disque en mauvaise santé : sauvegarder d’urgence', 'Unhealthy drive: back up now'),
    intro: L('Le disque signale des erreurs. Il peut lâcher sans prévenir.', 'The drive reports errors. It can fail without warning.'),
    schema: L(['SAUVEGARDER', 'Vérifier (CrystalDiskInfo)', 'Réparer le système de fichiers', 'Remplacer le disque'], ['BACK UP', 'Check (CrystalDiskInfo)', 'Repair the file system', 'Replace the drive']),
    steps: [
      { title: L('Sauvegarde immédiate', 'Back up now'), text: L('Copie tes fichiers importants sur un autre disque ou le cloud AVANT tout.', 'Copy your important files to another drive or the cloud FIRST.') },
      { title: L('Diagnostic détaillé', 'Detailed check'), text: L('CrystalDiskInfo affiche l’état SMART.', 'CrystalDiskInfo shows the SMART status.'), link: 'https://crystalmark.info/en/software/crystaldiskinfo/' },
      { title: L('Vérification Windows', 'Windows check'), text: L('Bouton ci-dessous (droits administrateur demandés).', 'Button below (asks for admin rights).'), action: { action: 'admin-cmd', args: 'chkdsk C: /scan' } },
    ],
    risk: L('Élevé si on attend', 'High if you wait'),
  }),
  'overheat': () => ({
    title: L('Le PC chauffe / ventile trop', 'The PC runs hot / fans too loud'),
    intro: L('Une température élevée baisse les performances et peut provoquer des extinctions.', 'High temperatures reduce performance and can cause shutdowns.'),
    schema: L(['Trouver le logiciel gourmand', 'Nettoyer la poussière', 'Vérifier les ventilateurs', 'Pâte thermique (si > 3 ans)'], ['Find the heavy app', 'Clean the dust', 'Check the fans', 'Thermal paste (if > 3 years)']),
    steps: [
      { title: L('Logiciel gourmand', 'Heavy app'), text: L('Page « Applications actives » → « Problèmes uniquement ».', '“Running apps” page → “Problems only”.') },
      { title: L('Poussière', 'Dust'), text: L('PC éteint : air sec sur ventilateurs et radiateurs (bloque les pales).', 'PC off: compressed air on fans and heatsinks (hold the blades).') },
      { title: L('Surveiller', 'Monitor'), text: L('HWiNFO donne les vraies températures CPU/GPU.', 'HWiNFO shows real CPU/GPU temperatures.'), link: 'https://www.hwinfo.com/download/' },
      { title: L('Pâte thermique', 'Thermal paste'), text: L('PC de plus de 3-4 ans qui chauffe toujours : remplacer la pâte du processeur.', 'PC older than 3-4 years still running hot: replace the CPU paste.') },
    ],
    risk: L('Faible', 'Low'),
  }),
  'startup-cleanup': () => ({
    title: L('Alléger le démarrage de Windows', 'Lighten Windows startup'),
    intro: L('Chaque logiciel lancé au démarrage ralentit l’allumage et consomme en arrière-plan.', 'Each startup app slows boot and uses resources in the background.'),
    schema: L(['Ouvrir les applis de démarrage', 'Désactiver l’inutile', 'Redémarrer'], ['Open startup apps', 'Disable the useless ones', 'Restart']),
    steps: [
      { title: L('Ouvrir', 'Open'), text: L('Paramètres → Applications → Démarrage.', 'Settings → Apps → Startup.'), link: 'ms-settings:startupapps' },
      { title: L('Quoi désactiver ?', 'What to disable?'), text: L('Launchers de jeux, Discord, Spotify, outils d’imprimante… Garde l’antivirus et les pilotes audio/tactile.', 'Game launchers, Discord, Spotify, printer tools… Keep the antivirus and audio/touchpad drivers.') },
    ],
    risk: L('Aucun (réactivable)', 'None (can be re-enabled)'),
  }),
  'windows-update': () => ({
    title: L('Mettre Windows à jour', 'Update Windows'),
    intro: L('Les mises à jour corrigent des failles et des bugs de stabilité.', 'Updates fix security holes and stability bugs.'),
    schema: L(['Ouvrir Windows Update', 'Rechercher', 'Installer', 'Redémarrer'], ['Open Windows Update', 'Check', 'Install', 'Restart']),
    steps: [
      { title: 'Windows Update', text: L('Paramètres → Windows Update → Rechercher. Installe aussi les mises à jour facultatives de pilotes si un composant pose problème.', 'Settings → Windows Update → Check. Also install optional driver updates if a component misbehaves.'), link: 'ms-settings:windowsupdate' },
      { title: L('Si ça bloque', 'If it is stuck'), text: L('Lance la réparation système (SFC + DISM).', 'Run the system repair (SFC + DISM).'), action: { action: 'admin-cmd', args: 'DISM /Online /Cleanup-Image /RestoreHealth; sfc /scannow' } },
    ],
    risk: L('Aucun', 'None'),
  }),
  'win11-upgrade': ctx => ({
    title: L('Passer à une version de Windows supportée', 'Move to a supported Windows version'),
    intro: L(`${ctx?.osName || 'Ta version de Windows'} ne reçoit plus de correctifs de sécurité. ${ctx?.win11Ready ? 'Ton PC semble compatible Windows 11 ✔' : 'Ton PC ne coche pas toutes les cases Windows 11 (voir Profil).'}`, `${ctx?.osName || 'Your Windows version'} no longer gets security fixes. ${ctx?.win11Ready ? 'Your PC looks Windows 11 compatible ✔' : 'Your PC does not meet every Windows 11 requirement (see Profile).'}`),
    schema: L(['Sauvegarder', 'Vérifier compatibilité', 'Assistant d’installation', 'Mettre à jour les pilotes'], ['Back up', 'Check compatibility', 'Installation Assistant', 'Update drivers']),
    steps: [
      { title: L('Sauvegarde', 'Backup'), text: L('Sauvegarde tes fichiers importants.', 'Back up your important files.') },
      { title: L('Compatibilité', 'Compatibility'), text: L('« Contrôle d’intégrité du PC » confirme. TPM 2.0 et Secure Boot s’activent souvent dans le BIOS (fTPM / PTT).', '“PC Health Check” confirms it. TPM 2.0 and Secure Boot are often enabled in the BIOS (fTPM / PTT).'), link: 'https://aka.ms/GetPCHealthCheckApp' },
      { title: L('Installer', 'Install'), text: L('Via Windows Update ou l’Assistant d’installation de Windows 11.', 'Through Windows Update or the Windows 11 Installation Assistant.'), link: 'https://www.microsoft.com/software-download/windows11' },
    ],
    risk: L('Moyen (sauvegarder avant)', 'Medium (back up first)'),
  }),
  'pagefile': () => ({
    title: L('Mémoire virtuelle (fichier d’échange)', 'Virtual memory (page file)'),
    intro: L('Quand la RAM est pleine, Windows utilise le fichier d’échange. Trop petit ou désactivé, les logiciels gourmands plantent.', 'When RAM is full Windows uses the page file. Too small or disabled, heavy apps crash.'),
    schema: L(['Ouvrir Performances', 'Avancé → Modifier', 'Gestion automatique', 'Redémarrer'], ['Open Performance', 'Advanced → Change', 'Automatic management', 'Restart']),
    steps: [
      { title: L('Ouvrir', 'Open'), text: L('Bouton ci-dessous → « Avancé » → Mémoire virtuelle → Modifier.', 'Button below → “Advanced” → Virtual memory → Change.'), action: { action: 'run-tool', args: 'SystemPropertiesPerformance.exe' } },
      { title: L('Régler', 'Set'), text: L('Coche « Gestion automatique » (ou 1,5× la RAM sur le SSD).', 'Tick “Automatically manage” (or 1.5× RAM on the SSD).') },
    ],
    risk: L('Faible', 'Low'),
  }),
  'ram-test': () => ({
    title: L('Tester la mémoire vive', 'Test the RAM'),
    intro: L('Des erreurs mémoire provoquent crashs aléatoires, écrans bleus et exports corrompus.', 'Memory errors cause random crashes, blue screens and corrupted exports.'),
    schema: L(['Lancer le diagnostic', 'Redémarrage auto', 'Lire le résultat', 'Retirer la barrette fautive'], ['Start the test', 'Automatic restart', 'Read the result', 'Remove the faulty stick']),
    steps: [
      { title: L('Diagnostic Windows', 'Windows Memory Diagnostic'), text: L('Bouton ci-dessous → « Redémarrer maintenant ». 10-20 min.', 'Button below → “Restart now”. 10-20 min.'), action: { action: 'run-tool', args: 'mdsched.exe' } },
      { title: L('Test approfondi', 'Deep test'), text: L('MemTest86 (clé USB) détecte les erreurs rares.', 'MemTest86 (USB stick) finds rare errors.'), link: 'https://www.memtest86.com/' },
      { title: L('Si erreurs', 'If errors'), text: L('Désactive XMP/overclocking, puis teste les barrettes une par une.', 'Disable XMP/overclocking, then test sticks one by one.') },
    ],
    risk: L('Aucun', 'None'),
  }),
  'hardware-instability': () => ({
    title: L('Instabilité matérielle (WHEA / extinctions brutales)', 'Hardware instability (WHEA / sudden shutdowns)'),
    intro: L('Erreurs matérielles ou coupures sans arrêt propre : overclocking, alimentation, chaleur.', 'Hardware errors or power cuts: overclocking, power supply, heat.'),
    schema: L(['Retirer l’overclocking', 'Vérifier températures', 'Tester la RAM', 'Vérifier l’alimentation'], ['Remove overclocking', 'Check temperatures', 'Test the RAM', 'Check the power supply']),
    steps: [
      { title: 'Overclocking', text: L('BIOS par défaut (« Load optimized defaults »), désactive les OC GPU et XMP pour tester.', 'BIOS defaults (“Load optimized defaults”), disable GPU OC and XMP to test.') },
      { title: L('Températures', 'Temperatures'), text: L('HWiNFO pendant un export : CPU > 95 °C ou GPU > 85 °C = problème.', 'HWiNFO during an export: CPU > 95 °C or GPU > 85 °C = problem.'), link: 'https://www.hwinfo.com/download/' },
      { title: L('Alimentation', 'Power supply'), text: L('Une alimentation trop faible ou vieille coupe le PC sous charge. Compare sa puissance (étiquette) à la recommandation de ta carte graphique.', 'A weak or old PSU shuts the PC down under load. Compare its wattage (label) with your graphics card’s recommendation.') },
    ],
    risk: L('Faible', 'Low'),
  }),
  'system-repair': () => ({
    title: L('Réparer les fichiers système de Windows', 'Repair Windows system files'),
    intro: L('SFC et DISM vérifient et réparent les fichiers Windows corrompus.', 'SFC and DISM check and repair corrupted Windows files.'),
    schema: L(['DISM (image)', 'SFC (fichiers)', 'Redémarrer'], ['DISM (image)', 'SFC (files)', 'Restart']),
    steps: [
      { title: L('Lancer la réparation', 'Run the repair'), text: L('Une fenêtre administrateur s’ouvre, 10-30 min. Ne la ferme pas.', 'An admin window opens, 10-30 min. Do not close it.'), action: { action: 'admin-cmd', args: 'DISM /Online /Cleanup-Image /RestoreHealth; sfc /scannow' } },
      { title: L('Redémarrer', 'Restart'), text: L('Redémarre une fois terminé.', 'Restart when done.') },
    ],
    risk: L('Aucun', 'None'),
  }),
  'defender': () => ({
    title: L('Réactiver la protection antivirus', 'Turn antivirus protection back on'),
    intro: L('Sans protection en temps réel, un logiciel malveillant peut s’installer sans être détecté.', 'Without real-time protection, malware can install undetected.'),
    schema: L(['Ouvrir Sécurité Windows', 'Activer temps réel', 'Mettre à jour', 'Analyse rapide'], ['Open Windows Security', 'Enable real-time', 'Update', 'Quick scan']),
    steps: [
      { title: L('Sécurité Windows', 'Windows Security'), text: L('Protection contre les virus → Gérer les paramètres → Protection en temps réel : Activé.', 'Virus protection → Manage settings → Real-time protection: On.'), link: 'windowsdefender://threat' },
      { title: L('Signatures + scan', 'Signatures + scan'), text: L('Page « Bouclier antivirus » → « Mettre à jour les signatures » puis « Analyse rapide ».', '“Antivirus shield” page → “Update signatures” then “Quick scan”.') },
    ],
    risk: L('Aucun', 'None'),
  }),
  'software-update': ctx => ({
    title: L(`Mettre à jour ${ctx?.software || 'le logiciel'}`, `Update ${ctx?.software || 'the software'}`),
    intro: L('Une version récente corrige souvent des crashs et des failles.', 'A newer version often fixes crashes and security holes.'),
    schema: L(['Fermer le logiciel', 'Mettre à jour', 'Relancer'], ['Close the app', 'Update', 'Reopen']),
    steps: [
      { title: L('Automatique (winget)', 'Automatic (winget)'), text: L('Bouton « Mettre à jour » sur la ligne du logiciel (page Mises à jour).', '“Update” button on the app’s row (Updates page).') },
      { title: L('Manuel', 'Manual'), text: L('Menu Aide → Rechercher des mises à jour, ou site officiel.', 'Help menu → Check for updates, or the official website.') },
    ],
    risk: L('Faible', 'Low'),
  }),
  'kill-hog': ctx => ({
    title: L(`Calmer « ${ctx?.software || 'le processus'} »`, `Tame “${ctx?.software || 'the process'}”`),
    intro: L('Ce logiciel consomme beaucoup : le PC chauffe et ventile.', 'This app uses a lot of resources: the PC heats up and the fans spin.'),
    schema: L(['Est-il utile ?', 'Fermer / Terminer', 'Retirer du démarrage', 'Mettre à jour ou remplacer'], ['Is it needed?', 'Close / End', 'Remove from startup', 'Update or replace']),
    steps: [
      { title: L('Utile en ce moment ?', 'Needed right now?'), text: L('Sinon, ferme-le (bouton « Terminer »).', 'If not, close it (“End” button).') },
      { title: L('Démarrage', 'Startup'), text: L('S’il se lance tout seul, désactive-le au démarrage.', 'If it starts by itself, disable it at startup.'), link: 'ms-settings:startupapps' },
      { title: L('Toujours gourmand ?', 'Still heavy?'), text: L('Mets-le à jour ou cherche une alternative plus légère.', 'Update it or look for a lighter alternative.') },
    ],
    risk: L('Faible (sauvegarde ton travail avant)', 'Low (save your work first)'),
  }),
  'monitoring-tools': () => ({
    title: L('Avoir les vraies températures', 'Get the real temperatures'),
    intro: L('Windows n’expose pas toujours les capteurs CPU/GPU. Un outil gratuit les lit directement.', 'Windows does not always expose CPU/GPU sensors. A free tool reads them directly.'),
    schema: L(['Installer HWiNFO', 'Mode « Sensors only »', 'Surveiller sous charge'], ['Install HWiNFO', '“Sensors only” mode', 'Watch under load']),
    steps: [
      { title: L('HWiNFO (gratuit)', 'HWiNFO (free)'), text: L('Repères : CPU < 85 °C, GPU < 80 °C en charge.', 'Targets: CPU < 85 °C, GPU < 80 °C under load.'), link: 'https://www.hwinfo.com/download/' },
    ],
    risk: L('Aucun', 'None'),
  }),
  'power-plan': () => ({
    title: L('Mode d’alimentation performances', 'High-performance power mode'),
    intro: L('Le mode « Économie d’énergie » bride le processeur.', '“Power saver” mode throttles the CPU.'),
    schema: L(['Paramètres → Alimentation', 'Mode « Meilleures performances »'], ['Settings → Power', '“Best performance” mode']),
    steps: [{ title: L('Changer le mode', 'Change the mode'), text: L('Paramètres → Système → Alimentation → Mode.', 'Settings → System → Power → Mode.'), link: 'ms-settings:powersleep' }],
    risk: L('Aucun (consomme un peu plus)', 'None (uses a bit more power)'),
  }),
  'dump-setup': () => ({
    title: L('Permettre à Windows d’enregistrer les écrans bleus', 'Let Windows save blue screens'),
    intro: L('Sans fichier .dmp, impossible de savoir quel pilote a causé l’écran bleu. Quand l’écriture échoue (événement « volmgr 161 »), c’est presque toujours le disque ou son pilote de stockage qui ne répond plus au moment du crash.', 'Without a .dmp file there is no way to know which driver caused the blue screen. When writing fails (“volmgr 161” event), it is almost always the drive or its storage driver not responding at crash time.'),
    schema: L(['Image mémoire « partielle »', 'Fichier d’échange sur C:', 'Pilote de stockage à jour', 'Vérifier le disque'], ['“Small memory dump”', 'Page file on C:', 'Storage driver up to date', 'Check the drive']),
    steps: [
      { title: L('Type de fichier de crash', 'Crash file type'), text: L('Bouton ci-dessous → onglet « Paramètres système avancés » → « Démarrage et récupération » → Paramètres. Dans « Écriture des informations de débogage », choisis « Image mémoire partielle (256 Ko) » : c’est le plus petit fichier, donc celui qui a le plus de chances d’être écrit. Laisse le dossier %SystemRoot%\\Minidump.', 'Button below → “Advanced system settings” tab → “Startup and Recovery” → Settings. Under “Write debugging information”, choose “Small memory dump (256 KB)”: the smallest file, so the most likely to be written. Keep the %SystemRoot%\\Minidump folder.'), action: { action: 'run-tool', args: 'SystemPropertiesAdvanced.exe' } },
      { title: L('Fichier d’échange', 'Page file'), text: L('Même fenêtre → Performances → Paramètres → Avancé → Mémoire virtuelle : laisse « Gestion automatique » cochée, avec un fichier d’échange sur C:.', 'Same window → Performance → Settings → Advanced → Virtual memory: keep “Automatically manage” ticked, with a page file on C:.') },
      { title: L('Pilote de stockage', 'Storage driver'), text: L('Installe le pilote Intel Rapid Storage (RST) du site du fabricant de ton PC (page support de ton modèle). Le crash est écrit par une copie de ce pilote : s’il est en faute, rien n’est écrit.', 'Install the Intel Rapid Storage (RST) driver from your PC maker’s website (your model’s support page). The crash is written by a copy of this driver: if it is at fault, nothing gets written.') },
      { title: L('Vérifier le disque', 'Check the drive'), text: L('Lance une vérification du disque (bouton ci-dessous) et regarde son état SMART avec CrystalDiskInfo.', 'Run a drive check (button below) and look at its SMART status with CrystalDiskInfo.'), action: { action: 'admin-cmd', args: 'chkdsk C: /scan' } },
    ],
    risk: L('Aucun', 'None'),
  }),
  'windbg-install': () => ({
    title: L('Installer l’outil d’analyse de Microsoft (WinDbg)', 'Install Microsoft’s analysis tool (WinDbg)'),
    intro: L('C’est l’outil des techniciens Microsoft. Nova Care s’en sert pour lire un fichier .dmp en détail et donner le NOM EXACT du pilote fautif. Gratuit, environ 500 Mo. Nova Care ne l’installe pas à ta place : tu gardes le contrôle.', 'It is the tool Microsoft technicians use. Nova Care uses it to read a .dmp file in detail and give the EXACT NAME of the faulty driver. Free, about 500 MB. Nova Care does not install it for you: you stay in control.'),
    schema: L(['Télécharger le SDK Windows', 'Cocher seulement « Debugging Tools »', 'Relancer Nova Care en admin', 'Analyse précise'], ['Download the Windows SDK', 'Tick only “Debugging Tools”', 'Restart Nova Care as admin', 'Precise analysis']),
    steps: [
      { title: L('Télécharger', 'Download'), text: L('Ouvre la page du SDK Windows et télécharge l’installateur.', 'Open the Windows SDK page and download the installer.'), link: 'https://developer.microsoft.com/windows/downloads/windows-sdk/' },
      { title: L('Choisir le bon composant', 'Pick the right component'), text: L('Pendant l’installation, décoche tout SAUF « Debugging Tools for Windows ».', 'During setup, untick everything EXCEPT “Debugging Tools for Windows”.') },
      { title: L('Analyser', 'Analyse'), text: L('Relance Nova Care en administrateur (les fichiers .dmp sont protégés), puis clique « Analyse précise » sur un fichier. La première fois, l’outil télécharge les symboles publics de Microsoft (1 à 3 min).', 'Restart Nova Care as administrator (.dmp files are protected), then click “Precise analysis” on a file. The first time, the tool downloads Microsoft’s public symbols (1 to 3 min).') },
    ],
    risk: L('Aucun', 'None'),
  }),
  'pcie-power': () => ({
    title: L('Désactiver l’économie d’énergie PCI Express', 'Turn off PCI Express power saving'),
    intro: L('Windows met en veille le lien entre le processeur et la carte graphique (ou le stockage). Si l’appareil se réveille mal, c’est l’écran bleu 0x9F. Le désactiver supprime ces réveils ratés ; seule la batterie dure un peu moins.', 'Windows puts the link between the CPU and the graphics card (or storage) to sleep. If the device wakes up badly, you get a 0x9F blue screen. Turning it off removes these failed wake-ups; only battery life is a bit shorter.'),
    schema: L(['Options d’alimentation', 'PCI Express', 'État de liaison : Désactivé', 'Redémarrer'], ['Power options', 'PCI Express', 'Link state: Off', 'Restart']),
    steps: [
      { title: L('Ouvrir les réglages avancés', 'Open advanced settings'), text: L('Windows + R → tape  control powercfg.cpl,,3  → Entrée.', 'Windows + R → type  control powercfg.cpl,,3  → Enter.') },
      { title: L('PCI Express', 'PCI Express'), text: L('PCI Express → Gestion de l’alimentation de l’état de liaison → « Désactivé » sur batterie ET sur secteur → OK.', 'PCI Express → Link State Power Management → “Off” on battery AND plugged in → OK.') },
      { title: L('Redémarrer', 'Restart'), text: L('Utilise « Redémarrer » (pas « Arrêter ») pour repartir d’un état propre.', 'Use “Restart” (not “Shut down”) to start from a clean state.') },
    ],
    risk: L('Aucun (batterie un peu moins longue)', 'None (slightly shorter battery life)'),
  }),
};

function getTutorial(id, ctx) {
  const f = T[id];
  return f ? { id, ...f(ctx || {}) } : null;
}

module.exports = { getTutorial, gpuVendor, GPU_DRIVER, TUTORIAL_IDS: Object.keys(T) };
