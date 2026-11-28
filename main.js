// Processus principal Electron : fenêtre + pont sécurisé (IPC) vers les collecteurs et l'analyse.
const { app, BrowserWindow, ipcMain, shell, safeStorage, dialog, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { spawn } = require('child_process');

const { collectHardware, readTemps } = require('./src/collectors/hardware');
const { collectProcesses, removeStartupLeftovers } = require('./src/collectors/processes');
const { collectUpdatesBase, searchWindowsUpdate, wingetUpgrades } = require('./src/collectors/updates');
const { collectSecurity, startScan, cancelScan, removePersistence } = require('./src/collectors/security');
const { collectCrashes } = require('./src/collectors/crashes');
const { collectProfile } = require('./src/collectors/profile');
const dumps = require('./src/collectors/dumps');
const bsod = require('./src/analyzer/bsod');
const crashAlert = require('./src/crash-alert');
// Icônes : dans l'application installée, elles sont hors de l'archive (Windows doit pouvoir les lire)
const ICON_DIR = app.isPackaged ? process.resourcesPath : path.join(__dirname, 'build');
const ICON_ICO = path.join(ICON_DIR, 'icon.ico');
const ICON_PNG = path.join(ICON_DIR, 'icon.png');
const rules = require('./src/analyzer/rules');
const { diagnose, crashTargets } = require('./src/analyzer/crashdoctor');
const { getTutorial } = require('./src/analyzer/tutorials');
const { CATEGORY_META } = require('./src/analyzer/categories');
const { ClaudeService } = require('./src/ai/claude');
const inspector = require('./src/analyzer/inspector');
const { L, setLang, getLang } = require('./src/i18n');

let win;
let claude;
// Dernières données collectées (pour le tableau de bord, les tutos et Claude)
const state = { hardware: null, apps: null, updates: null, wu: null, winget: null, security: null, crashes: null, profile: null, findings: {} };

function ctx() { return rules.buildContext(state.hardware, state.profile); }

function createWindow(page) {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1100, minHeight: 700,
    backgroundColor: '#070a12',
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#00000000', symbolColor: '#9fb3d1', height: 38 },
    icon: ICON_ICO,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'), page ? { hash: page } : undefined);
  win.on('closed', () => { win = null; });
  // Barre des tâches : sans ça, Windows affiche l'icône d'Electron en mode développement
  win.setAppDetails({ appId: crashAlert.AUMID, appIconPath: ICON_ICO, appIconIndex: 0, relaunchCommand: `"${process.execPath}" ${appArgs()}`.trim(), relaunchDisplayName: 'Nova Care' });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  if (process.env.NOVA_DEBUG && !app.isPackaged) debugRun(); // captures d'écran automatiques pour le développement
}

// Mode développeur : NOVA_DEBUG=dossier → exécute un scénario et enregistre des captures.
function debugRun() {
  const dir = process.env.NOVA_DEBUG;
  win.webContents.on('console-message', e => console.log('[renderer]', e.level, e.message));
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const shot = async name => fs.writeFileSync(path.join(dir, name + '.png'), (await win.webContents.capturePage()).toPNG());
  const js = code => win.webContents.executeJavaScript(code);
  win.webContents.once('did-finish-load', async () => {
    try {
      const steps = (process.env.NOVA_STEPS || 'dashboard').split(',');
      for (const s of steps) {
        const [kind, arg] = s.split(':');
        if (kind === 'wait') { await wait(Number(arg)); continue; }
        if (kind === 'js') { await js(decodeURIComponent(arg)); continue; }
        if (kind === 'jsfile') { await js(fs.readFileSync(decodeURIComponent(s.slice(7)), 'utf8') + '\n;0'); continue; }
        if (kind === 'shot') { await shot(arg); continue; }
        if (kind === 'scroll') { await js(`document.querySelector('#main').scrollTop=${Number(arg)}`); await wait(300); continue; }
      }
    } catch (e) { console.log('debug error', e); }
    app.quit();
  });
}

// Vieux GPU / pilotes instables : NOVA_NO_GPU=1 désactive l'accélération matérielle de l'interface
if (process.env.NOVA_NO_GPU || process.env.NOVA_DEBUG) app.disableHardwareAcceleration();

// ---------- Alerte après un crash ----------
// « --crash-check » : lancé par la tâche planifiée, sans fenêtre. Une seule instance de Nova Care à la fois :
// si l'application est déjà ouverte, c'est elle qui affiche l'alerte.
const CHECK_MODE = process.argv.includes('--crash-check');
app.setAppUserModelId(crashAlert.AUMID);
const gotLock = (process.env.NOVA_DEBUG && !app.isPackaged) ? true : app.requestSingleInstanceLock();
if (!gotLock) app.quit();
app.on('second-instance', (_e, argv) => {
  if (argv.includes('--crash-check')) runCrashCheck();
  else if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
  else createWindow();
});

let notif = null, quitTimer = null;
const quitIfIdle = () => { if (!win) app.quit(); };
async function runCrashCheck({ silent = false } = {}) {
  let r;
  try { r = await crashAlert.check(app.getPath('userData')); } catch { return quitIfIdle(); }
  if (!r.notify) return quitIfIdle();
  if (win) win.webContents.send('crash-alert', r.found);
  if (!silent) showCrashNotification(r.message);
}
function showCrashNotification(m) {
  if (!Notification.isSupported()) return quitIfIdle();
  notif = new Notification({ title: m.title, body: m.body, icon: ICON_PNG });
  notif.on('click', () => {
    clearTimeout(quitTimer);
    if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); win.webContents.send('goto', 'crash'); }
    else createWindow('crash');
  });
  notif.on('failed', () => quitIfIdle());
  notif.show();
  // Sans clic, le mode discret se ferme au bout de 5 minutes
  if (!win) { clearTimeout(quitTimer); quitTimer = setTimeout(quitIfIdle, 5 * 60e3); }
}
const shortcutPath = () => path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Nova Care.lnk');
const appArgs = () => (app.isPackaged ? '' : `"${app.getAppPath()}"`);

// Raccourcis avec le logo : dossier du logiciel (toujours à jour), Bureau (sur demande), menu Démarrer (alerte)
function writeShortcut(file) {
  return shell.writeShortcutLink(file, fs.existsSync(file) ? 'replace' : 'create', {
    target: process.execPath, args: appArgs(), cwd: app.getAppPath(), appUserModelId: crashAlert.AUMID,
    description: 'Nova Care — soin & diagnostic du PC (yaybeat)', icon: ICON_ICO, iconIndex: 0,
  });
}
// On ne met à jour que les raccourcis qui lancent DÉJÀ cette copie de Nova Care (jamais ceux d'une autre installation)
function ownsShortcut(file) {
  try { return path.resolve(shell.readShortcutLink(file).target).toLowerCase() === path.resolve(process.execPath).toLowerCase(); } catch { return false; }
}
function refreshShortcuts() {
  try { if (!app.isPackaged) writeShortcut(path.join(__dirname, 'Nova Care.lnk')); } catch { /* dossier en lecture seule */ }
  for (const f of [shortcutPath(), path.join(app.getPath('desktop'), 'Nova Care.lnk')]) {
    try { if (fs.existsSync(f) && ownsShortcut(f)) writeShortcut(f); } catch { /* rien */ }
  }
}

function registerAlertHandlers() {
  handle('shortcut-desktop', () => {
    const file = path.join(app.getPath('desktop'), 'Nova Care.lnk');
    if (!writeShortcut(file)) throw new Error(L('Impossible de créer le raccourci.', 'Could not create the shortcut.'));
    return file;
  });
  handle('about', () => ({ version: app.getVersion(), author: 'yaybeat', desktop: fs.existsSync(path.join(app.getPath('desktop'), 'Nova Care.lnk')) }));
handle('crash-alert-status', async () => ({ ...(await crashAlert.status()), shortcut: fs.existsSync(shortcutPath()) }));
handle('crash-alert-set', async on => {
  const dataDir = app.getPath('userData');
  if (!on) { await crashAlert.uninstall(dataDir); return { installed: false }; }
  // Raccourci du menu Démarrer : obligatoire pour que Windows affiche les notifications de l'application
  shell.writeShortcutLink(shortcutPath(), 'create', { target: process.execPath, args: appArgs(), cwd: app.getAppPath(), appUserModelId: crashAlert.AUMID, description: 'Nova Care', icon: ICON_ICO, iconIndex: 0 });
  await crashAlert.install({ exe: process.execPath, appArgs: appArgs(), dataDir });
  return { installed: true };
});
handle('crash-alert-test', () => {
  showCrashNotification({ title: L('Nova Care · Test de l’alerte', 'Nova Care · Alert test'), body: L('Voici à quoi ressemblera l’alerte après un crash. Clique ici pour ouvrir le diagnostic des crashs.', 'This is what the crash alert will look like. Click here to open the crash diagnosis.') });
  return true;
});
}

app.whenReady().then(() => {
  if (!gotLock) return;
  registerAlertHandlers();
  claude = new ClaudeService(app.getPath('userData'));
  setLang(claude.settings.lang || (app.getLocale().startsWith('fr') ? 'fr' : 'en'));
  if (CHECK_MODE) { runCrashCheck(); return; }
  createWindow();
  setTimeout(refreshShortcuts, 3000);
  // À l'ouverture : crashs survenus depuis la dernière vérification → message dans l'application
  if (crashAlert.readState(app.getPath('userData')).enabled) win.webContents.once('did-finish-load', () => setTimeout(() => runCrashCheck({ silent: true }), 4000));
});
app.on('window-all-closed', () => app.quit());

// Enveloppe : toute erreur est renvoyée proprement à l'interface
const handle = (ch, fn) => ipcMain.handle(ch, async (_e, ...args) => {
  try { return { ok: true, data: await fn(...args) }; }
  catch (err) { return { ok: false, error: err?.message || String(err) }; }
});

// ---------- Collecte + analyse locale ----------
handle('meta', () => ({ lang: getLang(), categories: CATEGORY_META(), platform: process.platform, version: app.getVersion() }));

handle('hardware', async () => {
  state.hardware = await collectHardware();
  state.findings.hardware = rules.analyzeHardware(state.hardware, ctx());
  return { data: state.hardware, findings: state.findings.hardware, ctx: ctx() };
});

handle('apps', async () => {
  state.apps = await collectProcesses();
  state.findings.apps = rules.analyzeProcesses(state.apps);
  return { data: state.apps, findings: state.findings.apps };
});

handle('updates', async ({ withWinget = true } = {}) => {
  const [base, wg] = await Promise.all([collectUpdatesBase(), withWinget ? wingetUpgrades() : Promise.resolve(state.winget)]);
  state.updates = base; state.winget = wg;
  state.findings.updates = rules.analyzeUpdates(base, state.wu, wg);
  return { data: base, winget: wg, wu: state.wu, findings: state.findings.updates };
});

handle('wu-search', async () => {
  state.wu = await searchWindowsUpdate();
  if (state.updates) state.findings.updates = rules.analyzeUpdates(state.updates, state.wu, state.winget);
  return { wu: state.wu, findings: state.findings.updates };
});

handle('security', async () => {
  state.security = await collectSecurity();
  state.findings.security = rules.analyzeSecurity(state.security);
  return { data: state.security, findings: state.findings.security };
});

handle('scan-start', async (type, target) => {
  if (type === 'custom' && !target) {
    const r = await dialog.showOpenDialog(win, { title: L('Choisir un dossier ou fichier à analyser', 'Choose a folder or file to scan'), properties: ['openDirectory', 'openFile'] });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    target = r.filePaths[0];
  }
  return startScan(type, target, line => win?.webContents.send('scan-line', line));
});
handle('scan-cancel', () => cancelScan());

handle('crashes', async (days = 30) => {
  state.crashes = await collectCrashes(days);
  if (!state.updates) { try { state.updates = await collectUpdatesBase(); } catch { /* facultatif */ } }
  return { targets: crashTargets(state.crashes, state.updates?.installed || []), total: state.crashes.events.length, dumps: state.crashes.dumps };
});

handle('crash-diagnose', async target => {
  if (!state.crashes) state.crashes = await collectCrashes(30);
  if (!state.hardware) { try { state.hardware = await collectHardware(); } catch { /* facultatif */ } }
  return diagnose(state.crashes, target, ctx());
});

handle('temps', async opts => {
  const r = await readTemps(opts);
  if (state.hardware && r.temps.length) {
    // On garde la dernière valeur connue de la carte graphique quand on ne l'a pas réveillée
    const keepGpu = opts?.gpu === false ? (state.hardware.temps || []).filter(t => t.Kind === 'gpu') : [];
    state.hardware.temps = [...r.temps, ...keepGpu];
  }
  return r;
});

// ---------- Fichiers d'écran bleu (.dmp) ----------
const dumpAnalyses = {};
handle('dumps-scan', async () => {
  const setup = await dumps.collectDumpSetup(90);
  const { files, denied } = dumps.listDumps(setup);
  const out = files.map(f => {
    let header = null;
    try { header = dumps.readHeader(f.path); } catch (e) { header = { error: e.code === 'EPERM' || e.code === 'EBUSY' ? L('Fichier verrouillé', 'File locked') : e.message }; }
    return { ...f, name: path.basename(f.path), header, explain: header?.code ? bsod.explainCode(header.code, header.params) : null, analysis: dumpAnalyses[f.path] || null };
  });
  state.dumps = {
    setup: { enabled: setup.enabled, admin: setup.admin, freeC: setup.freeC, autoReboot: setup.autoReboot, minidumpDir: setup.minidumpDir },
    files: out, denied, cdb: !!dumps.findCdb(), writeFailures: setup.writeFailures.length, problems: bsod.writeHealth(setup, files),
    events: setup.bugchecks.map(b => ({ ...b, explain: b.code ? bsod.explainCode(b.code, b.params) : null })),
  };
  state.dumps.insights = bsod.insights([...state.dumps.events, ...out.filter(f => f.header?.code).map(f => ({ time: f.time, code: f.header.code, params: f.header.params }))]
    .filter((e, i, a) => a.findIndex(x => x.code === e.code && Math.abs(new Date(x.time) - new Date(e.time)) < 15 * 60000) === i));
  return state.dumps;
});
handle('dump-analyze', async file => {
  if (!state.dumps?.files.some(f => f.path === file)) throw new Error(L('Fichier non autorisé', 'File not allowed'));
  const cdb = dumps.findCdb();
  if (!cdb) throw new Error(L('Le débogueur Microsoft (WinDbg) n’est pas installé.', 'The Microsoft debugger (WinDbg) is not installed.'));
  const a = await dumps.analyzeWithCdb(cdb, file);
  a.driver = bsod.driverInfo(a.image || a.module);
  if (a.bugcheck) a.explain = bsod.explainCode(a.bugcheck);
  dumpAnalyses[file] = a;
  const f = state.dumps.files.find(x => x.path === file); if (f) f.analysis = a;
  return a;
});

handle('profile', async () => {
  const [p, hw] = await Promise.all([collectProfile(), state.hardware ? Promise.resolve(state.hardware) : collectHardware()]);
  state.profile = p; state.hardware = hw;
  const c = ctx();
  state.findings.boost = rules.analyzeProfile(p, c);
  return { data: p, hardware: hw, ctx: c, win11: rules.win11Check(p, c), findings: state.findings.boost };
});

// ---------- Inspecteur (pièce ou logiciel au choix) ----------
async function ensure(keys) {
  const jobs = [];
  if (keys.includes('hardware') && !state.hardware) jobs.push(collectHardware().then(d => { state.hardware = d; state.findings.hardware = rules.analyzeHardware(d, ctx()); }));
  if (keys.includes('profile') && !state.profile) jobs.push(collectProfile().then(d => { state.profile = d; }));
  if (keys.includes('updates') && !state.updates) jobs.push(collectUpdatesBase().then(d => { state.updates = d; }));
  if (keys.includes('crashes') && !state.crashes) jobs.push(collectCrashes(30).then(d => { state.crashes = d; }).catch(() => {}));
  await Promise.all(jobs);
}

handle('inspect-overview', async () => {
  await ensure(['hardware', 'profile', 'crashes']);
  const c = ctx();
  return { parts: inspector.partsOverview(state, c), suggestions: inspector.suggestions(state, c), globalDone: inspector.globalDone(state), laptop: c.isLaptop, ctx: c };
});
handle('inspect-part', async id => {
  await ensure(['hardware', 'profile', 'crashes']);
  return inspector.inspectPart(id, state, ctx());
});
handle('software-list', async () => {
  await ensure(['updates', 'crashes']);
  return { list: inspector.softwareList(state), hasWinget: !!state.winget?.available, hasApps: !!state.apps };
});
handle('inspect-software', async name => {
  await ensure(['updates', 'crashes']);
  return inspector.inspectSoftware(name, state);
});

// ---------- Langue : on recalcule les constats existants dans la nouvelle langue (sans re-scanner) ----------
handle('set-lang', lang => {
  setLang(lang);
  claude.saveSettings({ lang: getLang() }, safeStorage);
  const c = ctx();
  if (state.hardware) state.findings.hardware = rules.analyzeHardware(state.hardware, c);
  if (state.apps) state.findings.apps = rules.analyzeProcesses(state.apps);
  if (state.updates) state.findings.updates = rules.analyzeUpdates(state.updates, state.wu, state.winget);
  if (state.security) state.findings.security = rules.analyzeSecurity(state.security);
  if (state.profile) state.findings.boost = rules.analyzeProfile(state.profile, c);
  return { lang: getLang(), categories: CATEGORY_META(), findings: state.findings, ctx: c, apps: state.apps,
    win11: state.profile ? rules.win11Check(state.profile, c) : null };
});

handle('dashboard', () => {
  const all = Object.values(state.findings).flat();
  return { score: all.length ? rules.healthScore(all) : null, findings: all, scanned: Object.keys(state.findings), ctx: ctx(), profile: state.profile, hardware: state.hardware };
});

handle('tutorial', (id, extra) => getTutorial(id, { ...ctx(), ...(extra || {}) }));

// ---------- Claude ----------
handle('claude-settings', () => claude.getSettings(safeStorage));
handle('claude-save', patch => claude.saveSettings(patch, safeStorage));
handle('claude-clear-cache', () => claude.clearCache());
handle('claude-analyze', (page, payload, opts) => claude.analyze(page, { pc: ctx(), ...payload }, safeStorage, opts));

// ---------- Dernière analyse : reprise au lancement suivant ----------
// On garde le matériel, les mises à jour, la sécurité et le profil. Les applications actives ne sont
// PAS gardées : elles changent à chaque démarrage (et des numéros de processus périmés seraient dangereux).
const sessionFile = () => path.join(app.getPath('userData'), 'derniere-analyse.json');
const SESSION_KEYS = ['hardware', 'updates', 'security', 'profile'];

handle('session-info', () => {
  try {
    const s = JSON.parse(fs.readFileSync(sessionFile(), 'utf8'));
    const keys = SESSION_KEYS.filter(k => s.data?.[k]);
    return keys.length ? { keys, at: s.at } : null;
  } catch { return null; }
});
handle('session-save', (data, at) => {
  const keep = {}, times = {};
  for (const k of SESSION_KEYS) if (data?.[k] && !data[k].error && at?.[k]) { keep[k] = data[k]; times[k] = at[k]; }
  if (!Object.keys(keep).length) return false;
  let old = {}; try { old = JSON.parse(fs.readFileSync(sessionFile(), 'utf8')); } catch { /* première fois */ }
  fs.writeFileSync(sessionFile(), JSON.stringify({ data: { ...(old.data || {}), ...keep }, at: { ...(old.at || {}), ...times } }));
  return true;
});
handle('session-restore', () => {
  const s = JSON.parse(fs.readFileSync(sessionFile(), 'utf8'));
  const d = s.data || {};
  if (d.hardware) state.hardware = d.hardware.data;
  if (d.profile) { state.profile = d.profile.data; if (!state.hardware) state.hardware = d.profile.hardware; }
  if (d.updates) { state.updates = d.updates.data; state.wu = d.updates.wu || null; state.winget = d.updates.winget || null; }
  if (d.security) state.security = d.security.data;
  // Les constats sont recalculés (langue actuelle, règles à jour)
  const c = ctx(), out = {};
  if (d.hardware) { state.findings.hardware = rules.analyzeHardware(state.hardware, c); out.hardware = { data: state.hardware, findings: state.findings.hardware, ctx: c }; }
  if (d.updates) { state.findings.updates = rules.analyzeUpdates(state.updates, state.wu, state.winget); out.updates = { data: state.updates, winget: state.winget, wu: state.wu, findings: state.findings.updates }; }
  if (d.security) { state.findings.security = rules.analyzeSecurity(state.security); out.security = { data: state.security, findings: state.findings.security }; }
  if (d.profile) { state.findings.boost = rules.analyzeProfile(state.profile, c); out.profile = { data: state.profile, hardware: state.hardware, ctx: c, win11: rules.win11Check(state.profile, c), findings: state.findings.boost }; }
  return { data: out, at: s.at || {} };
});

// ---------- Archives : analyses enregistrées (Claude, rapports de crash, bilans) ----------
// Stockées dans un seul fichier JSON du dossier de l'application, les plus récentes d'abord.
const archiveFile = () => path.join(app.getPath('userData'), 'archives.json');
const readArchives = () => { try { const a = JSON.parse(fs.readFileSync(archiveFile(), 'utf8')); return Array.isArray(a) ? a : []; } catch { return []; } };
const writeArchives = list => fs.writeFileSync(archiveFile(), JSON.stringify(list.slice(0, 300)));
const exported = new Set(); // seuls les fichiers que l'on vient d'écrire peuvent être ouverts ensuite

handle('archive-list', () => readArchives());
handle('archive-save', entry => {
  if (!entry || typeof entry !== 'object') throw new Error(L('Analyse invalide', 'Invalid analysis'));
  const list = readArchives();
  const item = { ...entry, id: crypto.randomUUID(), at: new Date().toISOString() };
  list.unshift(item);
  writeArchives(list);
  return item;
});
handle('archive-update', (id, patch) => {
  const list = readArchives();
  const it = list.find(x => x.id === id);
  if (!it) throw new Error(L('Analyse introuvable', 'Analysis not found'));
  if (typeof patch?.title === 'string') it.title = patch.title.slice(0, 120);
  if (typeof patch?.note === 'string') it.note = patch.note.slice(0, 2000);
  writeArchives(list);
  return it;
});
handle('archive-delete', id => { writeArchives(readArchives().filter(x => x.id !== id)); return true; });

// Export vers un dossier choisi : PDF (rendu par Chromium), page web autonome ou texte brut.
handle('export-file', async ({ name, format, html, text }) => {
  const ext = { pdf: 'pdf', html: 'html', txt: 'txt' }[format];
  if (!ext) throw new Error(L('Format inconnu', 'Unknown format'));
  const dir = path.join(app.getPath('documents'), 'Nova Care');
  try { fs.mkdirSync(dir, { recursive: true }); } catch { /* on laisse Windows proposer un autre dossier */ }
  const safe = String(name || 'analyse').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').slice(0, 100);
  // Mode développeur : NOVA_EXPORT_TO=dossier évite la fenêtre « Enregistrer sous » pendant les tests
  const r = process.env.NOVA_DEBUG && !app.isPackaged && process.env.NOVA_EXPORT_TO ? { filePath: path.join(process.env.NOVA_EXPORT_TO, `${safe}.${ext}`) } : await dialog.showSaveDialog(win, {
    title: L('Exporter l’analyse', 'Export the analysis'), defaultPath: path.join(dir, `${safe}.${ext}`),
    filters: [{ name: { pdf: 'PDF', html: L('Page web', 'Web page'), txt: L('Texte', 'Text') }[format], extensions: [ext] }],
  });
  if (r.canceled || !r.filePath) return { canceled: true };
  if (format === 'txt') fs.writeFileSync(r.filePath, '﻿' + text, 'utf8');
  else if (format === 'html') fs.writeFileSync(r.filePath, html, 'utf8');
  else {
    const tmp = path.join(os.tmpdir(), `nova-export-${process.pid}-${Date.now()}.html`);
    fs.writeFileSync(tmp, html, 'utf8');
    const pdfWin = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
    try {
      await pdfWin.loadFile(tmp);
      fs.writeFileSync(r.filePath, await pdfWin.webContents.printToPDF({ printBackground: true, pageSize: 'A4', margins: { marginType: 'default' } }));
    } finally { pdfWin.destroy(); try { fs.unlinkSync(tmp); } catch { /* rien */ } }
  }
  exported.add(r.filePath);
  return { path: r.filePath };
});
handle('open-exported', ({ file, reveal }) => {
  if (!exported.has(file)) throw new Error(L('Fichier non autorisé', 'File not allowed'));
  if (reveal) { shell.showItemInFolder(file); return true; }
  return shell.openPath(file).then(err => { if (err) throw new Error(err); return true; });
});

// ---------- Actions (toutes sur liste blanche) ----------
const TOOLS = new Set(['SystemPropertiesAdvanced.exe', 'mdsched.exe', 'SystemPropertiesPerformance.exe', 'cleanmgr.exe', 'taskmgr.exe', 'msinfo32.exe', 'perfmon.exe /rel', 'dfrgui.exe']);
const ADMIN_CMDS = new Set(['DISM /Online /Cleanup-Image /RestoreHealth; sfc /scannow', 'chkdsk C: /scan', 'sfc /scannow']);

handle('action', async (action, args) => {
  switch (action) {
    case 'open': {
      if (!/^(ms-settings:|windowsdefender:|https:\/\/)/.test(args)) throw new Error(L('Lien non autorisé', 'Link not allowed'));
      await shell.openExternal(args); return L('ouvert', 'opened');
    }
    case 'run-tool': {
      if (!TOOLS.has(args)) throw new Error(L('Outil non autorisé', 'Tool not allowed'));
      const [exe, ...rest] = args.split(' ');
      spawn(exe, rest, { detached: true, stdio: 'ignore' }).unref(); return L('lancé', 'started');
    }
    case 'admin-cmd': {
      if (!ADMIN_CMDS.has(args)) throw new Error(L('Commande non autorisée', 'Command not allowed'));
      const inner = args.replace(/'/g, "''");
      spawn('powershell.exe', ['-NoProfile', '-Command', `Start-Process powershell -Verb RunAs -ArgumentList '-NoExit','-Command','${inner}'`], { detached: true, stdio: 'ignore' }).unref();
      return L('fenêtre administrateur ouverte', 'admin window opened');
    }
    case 'winget': {
      if (!/^[\w.+-]+$/.test(args)) throw new Error(L('Identifiant invalide', 'Invalid ID'));
      spawn('cmd.exe', ['/c', 'start', 'Update', 'winget', 'upgrade', '--id', args, '-e', '--accept-source-agreements', '--accept-package-agreements'], { detached: true, stdio: 'ignore' }).unref();
      return L('mise à jour lancée', 'update started');
    }
    case 'kill': {
      const pids = (Array.isArray(args) ? args : [args]).map(Number).filter(p => p > 4 && p !== process.pid);
      let n = 0; for (const p of pids) { try { process.kill(p); n++; } catch { /* déjà fermé ou protégé */ } }
      return `${n} processus terminé(s)`;
    }
    case 'powerplan': {
      await new Promise(r => spawn('powercfg', ['/setactive', 'SCHEME_MIN'], { windowsHide: true }).on('close', r));
      return L('mode performances élevées activé', 'high performance mode enabled');
    }
    case 'clean-temp': return cleanTemp();
    // Suppression d'un programme qui se relance seul : re-vérifié comme suspect avant, copie en quarantaine
    case 'remove-persistence': return removePersistence(args, path.join(app.getPath('userData'), 'quarantaine'));
    case 'remove-startup-leftovers': return removeStartupLeftovers(args, path.join(app.getPath('userData'), 'quarantaine'));
    case 'relaunch-admin': {
      const exe = process.execPath.replace(/'/g, "''");
      const argList = app.isPackaged ? '' : `-ArgumentList '"${app.getAppPath().replace(/'/g, "''")}"'`;
      spawn('powershell.exe', ['-NoProfile', '-Command', `Start-Process '${exe}' ${argList} -Verb RunAs`], { detached: true, stdio: 'ignore' }).unref();
      setTimeout(() => app.quit(), 800); return 'relance';
    }
    default: throw new Error(L('Action inconnue', 'Unknown action'));
  }
});

function cleanTemp() {
  const limit = Date.now() - 24 * 3600 * 1000;
  let freed = 0, files = 0;
  const walk = dir => {
    let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      try {
        if (e.isDirectory()) { walk(p); try { fs.rmdirSync(p); } catch { /* non vide */ } }
        else { const st = fs.statSync(p); if (st.mtimeMs < limit) { fs.unlinkSync(p); freed += st.size; files++; } }
      } catch { /* fichier utilisé : on passe */ }
    }
  };
  walk(os.tmpdir());
  return L(`${files} fichiers supprimés, ${(freed / 1024 ** 2).toFixed(0)} Mo libérés`, `${files} files deleted, ${(freed / 1024 ** 2).toFixed(0)} MB freed`);
}
