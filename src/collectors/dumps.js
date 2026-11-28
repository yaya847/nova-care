// Fichiers d'écran bleu (.dmp) : réglages d'écriture, échecs d'écriture, lecture de l'en-tête
// (code d'arrêt + paramètres) et analyse précise avec le débogueur Microsoft (cdb / WinDbg) s'il est installé.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { runPSJson, arr } = require('./ps');
const { L } = require('../i18n');

// ---------- Réglages Windows + événements « fichier non écrit » ----------
async function collectDumpSetup(days = 90) {
  const d = await runPSJson(`
$cc = Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\CrashControl'
$pf = Get-CimInstance Win32_PageFileUsage | Select-Object Name,AllocatedBaseSize
$auto = (Get-CimInstance Win32_ComputerSystem).AutomaticManagedPagefile
$since = (Get-Date).AddDays(-${Number(days) || 90})
$ev = Get-WinEvent -FilterHashtable @{LogName='System'; Id=161,45,46,49; StartTime=$since} -MaxEvents 60 |
  Where-Object { $_.ProviderName -match 'volmgr|Kernel-Dump|Wininit|Kernel-Power' } |
  Select-Object Id,ProviderName,@{n='t';e={$_.TimeCreated.ToString('s')}}
$bc = Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-WER-SystemErrorReporting'; Id=1001; StartTime=$since} -MaxEvents 30 |
  Select-Object @{n='t';e={$_.TimeCreated.ToString('s')}},@{n='m';e={$_.Message}}
$kp = Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-Kernel-Power'; Id=41; StartTime=$since} -MaxEvents 30 | ForEach-Object {
  $h = @{}; ([xml]$_.ToXml()).Event.EventData.Data | ForEach-Object { $h[$_.Name] = $_.'#text' }
  if ($h.BugcheckCode -and $h.BugcheckCode -ne '0') { [pscustomobject]@{ t=$_.TimeCreated.ToString('s'); code=[long]$h.BugcheckCode; p=@($h.BugcheckParameter1,$h.BugcheckParameter2,$h.BugcheckParameter3,$h.BugcheckParameter4) } } }
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$c = Get-PSDrive C
[pscustomobject]@{ enabled=$cc.CrashDumpEnabled; minidumpDir=$cc.MinidumpDir; dumpFile=$cc.DumpFile; autoReboot=$cc.AutoReboot;
  pagefile=$pf; autoPagefile=$auto; events=$ev; bugchecks=$bc; kernelPower=$kp; admin=$admin; freeC=$c.Free } | ConvertTo-Json -Depth 4 -Compress`);
  const expand = p => String(p || '').replace(/%SystemRoot%/i, process.env.SystemRoot || 'C:\\Windows');
  return {
    enabled: d?.enabled ?? null, minidumpDir: expand(d?.minidumpDir), dumpFile: expand(d?.dumpFile), autoReboot: d?.autoReboot,
    pagefile: arr(d?.pagefile), autoPagefile: !!d?.autoPagefile, admin: !!d?.admin, freeC: d?.freeC || null,
    writeFailures: arr(d?.events).map(e => ({ id: e.Id, source: e.ProviderName, time: e.t })),
    bugchecks: mergeBugchecks(
      arr(d?.bugchecks).filter(b => b?.t).map(b => {
        const m = String(b.m || ''), bc = m.match(/(0x[0-9a-f]{8})\s*\(([^)]*)\)/i);
        return { time: b.t, code: bc ? bc[1].toLowerCase() : null, params: bc ? bc[2].split(',').map(x => x.trim()) : [], saved: (m.match(/[A-Z]:\\[^\s]+\.dmp/i) || [])[0] || null, source: 'wer' };
      }),
      // Kernel-Power 41 : garde le code même quand aucun fichier .dmp n'a pu être écrit
      arr(d?.kernelPower).filter(k => k?.t).map(k => ({ time: k.t, code: '0x' + Number(k.code).toString(16).padStart(8, '0'), params: arr(k.p).map(x => (/^0x/i.test(x) ? x : '0x' + BigInt(x || 0).toString(16))), saved: null, source: 'kernel-power' }))),
  };
}

// Un même écran bleu peut apparaître dans les deux journaux (à quelques minutes près) : on garde le plus complet
function mergeBugchecks(wer, kp) {
  const out = [...wer];
  for (const k of kp) if (!out.some(w => w.code === k.code && Math.abs(new Date(w.time) - new Date(k.time)) < 15 * 60000)) out.push(k);
  return out.sort((a, b) => b.time.localeCompare(a.time));
}

// ---------- Liste des fichiers .dmp ----------
function dumpDirs(setup) {
  const win = process.env.SystemRoot || 'C:\\Windows';
  const dirs = [path.join(win, 'Minidump'), path.join(win, 'Minidumps'), path.join(win, 'LiveKernelReports')];
  if (setup?.minidumpDir) dirs.unshift(setup.minidumpDir);
  return [...new Set(dirs.map(d => d.toLowerCase()))].map(d => dirs.find(x => x.toLowerCase() === d));
}

function listDumps(setup) {
  const files = [], denied = [];
  const walk = (dir, depth) => {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
    catch (e) { if (e.code === 'EPERM' || e.code === 'EACCES') denied.push(dir); return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory() && depth < 2) walk(p, depth + 1);
      else if (/\.dmp$/i.test(e.name)) { try { const st = fs.statSync(p); files.push({ path: p, size: st.size, time: st.mtime.toISOString(), live: /LiveKernelReports/i.test(p) }); } catch { /* fichier verrouillé */ } }
    }
  };
  for (const d of dumpDirs(setup)) walk(d, 0);
  const memory = setup?.dumpFile || path.join(process.env.SystemRoot || 'C:\\Windows', 'MEMORY.DMP');
  try { const st = fs.statSync(memory); files.push({ path: memory, size: st.size, time: st.mtime.toISOString(), live: false, full: true }); } catch { /* absent */ }
  files.sort((a, b) => b.time.localeCompare(a.time));
  return { files: files.slice(0, 40), denied };
}

// ---------- En-tête d'un dump noyau (format documenté DUMP_HEADER32/64) ----------
function readHeader(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const b = Buffer.alloc(0x1000);
    fs.readSync(fd, b, 0, b.length, 0);
    const sig = b.toString('latin1', 0, 8);
    const hex = n => '0x' + n.toString(16).padStart(8, '0');
    if (sig === 'PAGEDU64') {
      const p = i => '0x' + b.readBigUInt64LE(0x40 + i * 8).toString(16).padStart(16, '0');
      return { arch: 'x64', code: hex(b.readUInt32LE(0x38)), params: [p(0), p(1), p(2), p(3)], dumpType: b.readUInt32LE(0xF98) };
    }
    if (sig === 'PAGEDUMP') {
      const p = i => hex(b.readUInt32LE(0x2C + i * 4));
      return { arch: 'x86', code: hex(b.readUInt32LE(0x28)), params: [p(0), p(1), p(2), p(3)], dumpType: b.readUInt32LE(0xF88) };
    }
    if (sig.startsWith('MDMP')) return { arch: 'user', code: null, params: [], dumpType: null, userMode: true };
    return { error: L('Format de fichier inconnu', 'Unknown file format') };
  } finally { fs.closeSync(fd); }
}

// ---------- Débogueur Microsoft (cdb.exe, livré avec WinDbg / « Debugging Tools for Windows ») ----------
function findCdb() {
  const pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const pf = process.env.ProgramFiles || 'C:\\Program Files';
  const cands = [path.join(pf86, 'Windows Kits', '10', 'Debuggers', 'x64', 'cdb.exe'), path.join(pf, 'Windows Kits', '10', 'Debuggers', 'x64', 'cdb.exe'),
    path.join(pf86, 'Windows Kits', '8.1', 'Debuggers', 'x64', 'cdb.exe')];
  for (const dir of (process.env.PATH || '').split(';')) if (dir) cands.push(path.join(dir, 'cdb.exe'));
  return cands.find(p => { try { return fs.existsSync(p); } catch { return false; } }) || null;
}

// « !analyze -v » : nom du pilote fautif, processus, signature de l'erreur. Symboles publics Microsoft mis en cache.
function analyzeWithCdb(cdb, file, { timeout = 240000 } = {}) {
  const cache = path.join(os.homedir(), 'AppData', 'Local', 'NovaCare', 'symbols');
  try { fs.mkdirSync(cache, { recursive: true }); } catch { /* le débogueur créera le dossier */ }
  return new Promise((resolve, reject) => {
    const child = spawn(cdb, ['-z', file, '-y', `srv*${cache}*https://msdl.microsoft.com/download/symbols`, '-c', '.symfix+ ' + cache + ';.reload;!analyze -v;q'], { windowsHide: true });
    let out = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error(L('Analyse trop longue (4 min). Réessaie : les symboles téléchargés sont gardés en cache.', 'Analysis took too long (4 min). Try again: downloaded symbols are cached.'))); }, timeout);
    child.stdout.on('data', d => (out += d.toString('utf8')));
    child.stderr.on('data', d => (out += d.toString('utf8')));
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', () => { clearTimeout(timer); resolve(parseAnalyze(out)); });
  });
}

function parseAnalyze(out) {
  const get = key => (out.match(new RegExp(`^${key}:\\s*(.+)$`, 'm')) || [])[1]?.trim() || null;
  const stack = (out.match(/STACK_TEXT:\s*\n([\s\S]*?)\n\s*\n/) || [])[1];
  return {
    bugcheck: (out.match(/^BUGCHECK_CODE:\s*(\w+)/m) || [])[1] || null,
    image: get('IMAGE_NAME'), module: get('MODULE_NAME'), process: get('PROCESS_NAME'), symbol: get('SYMBOL_NAME'),
    bucket: get('FAILURE_BUCKET_ID'), driverPdo: get('DRVPOWERSTATE_SUBCODE'),
    stack: stack ? stack.split('\n').slice(0, 12).map(l => l.replace(/^.*?:\s*/, '').trim()).filter(Boolean) : [],
    symbolsOk: !/Symbols can not be loaded|symbols could not be loaded|\*\*\* ERROR: Symbol file could not be found/i.test(out),
  };
}

module.exports = { collectDumpSetup, listDumps, readHeader, findCdb, analyzeWithCdb };
