// Pont minimal et sûr entre l'interface et le processus principal.
const { contextBridge, ipcRenderer } = require('electron');

const call = (ch, ...args) => ipcRenderer.invoke(ch, ...args).then(r => {
  if (!r.ok) throw new Error(r.error);
  return r.data;
});

contextBridge.exposeInMainWorld('nova', {
  meta: () => call('meta'),
  hardware: () => call('hardware'),
  temps: opts => call('temps', opts),
  crashAlertStatus: () => call('crash-alert-status'),
  about: () => call('about'),
  shortcutDesktop: () => call('shortcut-desktop'),
  crashAlertSet: on => call('crash-alert-set', on),
  crashAlertTest: () => call('crash-alert-test'),
  onCrashAlert: cb => ipcRenderer.on('crash-alert', (_e, f) => cb(f)),
  onGoto: cb => ipcRenderer.on('goto', (_e, p) => cb(p)),
  apps: () => call('apps'),
  updates: opts => call('updates', opts),
  wuSearch: () => call('wu-search'),
  security: () => call('security'),
  scanStart: (type, target) => call('scan-start', type, target),
  scanCancel: () => call('scan-cancel'),
  onScanLine: cb => ipcRenderer.on('scan-line', (_e, l) => cb(l)),
  crashes: days => call('crashes', days),
  crashDiagnose: target => call('crash-diagnose', target),
  dumpsScan: () => call('dumps-scan'),
  dumpAnalyze: file => call('dump-analyze', file),
  profile: () => call('profile'),
  dashboard: () => call('dashboard'),
  setLang: lang => call('set-lang', lang),
  inspectOverview: () => call('inspect-overview'),
  inspectPart: id => call('inspect-part', id),
  softwareList: () => call('software-list'),
  inspectSoftware: name => call('inspect-software', name),
  tutorial: (id, extra) => call('tutorial', id, extra),
  claudeSettings: () => call('claude-settings'),
  claudeSave: patch => call('claude-save', patch),
  claudeClearCache: () => call('claude-clear-cache'),
  claudeAnalyze: (page, payload, opts) => call('claude-analyze', page, payload, opts),
  action: (action, args) => call('action', action, args),
  sessionInfo: () => call('session-info'),
  sessionSave: (data, at) => call('session-save', data, at),
  sessionRestore: () => call('session-restore'),
  archiveList: () => call('archive-list'),
  archiveSave: entry => call('archive-save', entry),
  archiveUpdate: (id, patch) => call('archive-update', id, patch),
  archiveDelete: id => call('archive-delete', id),
  exportFile: opts => call('export-file', opts),
  openExported: (file, reveal) => call('open-exported', { file, reveal }),
});
