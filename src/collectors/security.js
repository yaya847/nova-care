// Sécurité : état de Microsoft Defender, antivirus tiers, menaces détectées, éléments suspects, scans.
const { spawn } = require('child_process');
const fs = require('fs');
const { runPSJson, arr } = require('./ps');

// Partie « programmes qui se relancent seuls » : réutilisée pour re-vérifier avant suppression
const PERSIST_PART = `
$runKeys = @()
foreach ($k in 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run','HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run') {
  $it = Get-ItemProperty $k
  if ($it) { $it.PSObject.Properties | Where-Object { $_.Name -notlike 'PS*' } | ForEach-Object { $runKeys += [pscustomobject]@{ key=$k; name=$_.Name; cmd=[string]$_.Value } } }
}
# Tâches planifiées qui lancent un interpréteur de scripts (filtrées finement côté Node)
$tasks = foreach ($t in Get-ScheduledTask) { foreach ($a in $t.Actions) { $c = [string]$a.Execute + ' ' + [string]$a.Arguments
  if ($c -match 'powershell|pwsh|mshta|wscript|cscript|conhost|rundll32|regsvr32|cmd\\.exe|\\\\Temp\\\\|AppData') {
    [pscustomobject]@{ path=$t.TaskPath; name=$t.TaskName; state=[string]$t.State; author=$t.Author; exec=[string]$a.Execute; args=[string]$a.Arguments } } } }
# Raccourcis des dossiers Démarrage
$sh = New-Object -ComObject WScript.Shell
$lnks = foreach ($dir in @([Environment]::GetFolderPath('Startup'), [Environment]::GetFolderPath('CommonStartup'))) {
  Get-ChildItem $dir -Filter *.lnk | ForEach-Object { $s = $sh.CreateShortcut($_.FullName)
    [pscustomobject]@{ file=$_.FullName; name=$_.BaseName; target=$s.TargetPath; args=$s.Arguments; exists=[bool]($s.TargetPath -and (Test-Path $s.TargetPath)) } } }
`;

const STATUS_SCRIPT = `
$mp = Get-MpComputerStatus | Select-Object AMServiceEnabled,AntivirusEnabled,RealTimeProtectionEnabled,BehaviorMonitorEnabled,IsTamperProtected,
  @{n='SigUpdated';e={if($_.AntivirusSignatureLastUpdated){$_.AntivirusSignatureLastUpdated.ToString('s')}}},AntivirusSignatureAge,QuickScanAge,FullScanAge,
  @{n='QuickScanEnd';e={if($_.QuickScanEndTime){$_.QuickScanEndTime.ToString('s')}}}
$av = Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct | Select-Object displayName,productState,pathToSignedProductExe
$fw = Get-NetFirewallProfile | Select-Object Name,Enabled
$threats = Get-MpThreatDetection | Sort-Object InitialDetectionTime -Descending | Select-Object -First 60 ThreatID,@{n='When';e={$_.InitialDetectionTime.ToString('s')}},ActionSuccess,ProcessName,Resources
$names = @{}; Get-MpThreat | ForEach-Object { $names[[string]$_.ThreatID] = @($_.ThreatName, $_.SeverityID, $_.IsActive) }
# Éléments qui tournent depuis des dossiers temporaires / AppData sans éditeur (heuristique locale)
$sus = Get-Process | Where-Object { $_.Path -and ($_.Path -match '\\\\(Temp|AppData\\\\Local\\\\Temp|Downloads|ProgramData)\\\\') } |
  ForEach-Object {
    $sig = Get-AuthenticodeSignature -FilePath $_.Path
    [pscustomobject]@{ name=$_.ProcessName; path=$_.Path; company=$_.Company; signed=[string]$sig.Status; signer=$sig.SignerCertificate.Subject }
  } | Sort-Object path -Unique
${PERSIST_PART}$svc = Get-Service WinDefend | Select-Object @{n='Status';e={[string]$_.Status}},@{n='StartType';e={[string]$_.StartType}}
$uac = (Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Policies\\System').EnableLUA
[pscustomobject]@{ defender=$mp; av=$av; firewall=$fw; threats=$threats; threatNames=$names; suspicious=$sus; runKeys=$runKeys; tasks=$tasks; lnks=$lnks; uac=$uac; defenderService=$svc } | ConvertTo-Json -Depth 5 -Compress
`;

async function collectSecurity() {
  const d = await runPSJson(STATUS_SCRIPT, { timeout: 90000 });
  const notEmpty = o => o && typeof o === 'object' && Object.keys(o).length > 0;
  d.defender = notEmpty(d.defender) ? d.defender : null; // null = service Defender indisponible/arrêté
  d.av = arr(d.av).filter(a => a && a.displayName).map(a => ({
    ...a,
    // productState : octet 2 = actif (0x10), octet 3 = signatures à jour (0x00) / périmées (0x10)
    enabled: ((a.productState >> 8) & 0xff & 0x10) !== 0,
    upToDate: ((a.productState) & 0xff) === 0,
  }));
  d.firewall = arr(d.firewall);
  d.threats = arr(d.threats).filter(t => t && t.ThreatID != null).map(t => {
    const n = (d.threatNames || {})[String(t.ThreatID)] || [];
    return { ...t, name: n[0] || 'Menace inconnue', severity: n[1], active: n[2], Resources: arr(t.Resources) };
  });
  delete d.threatNames;
  d.suspicious = arr(d.suspicious).filter(notEmpty);
  d.persistence = findPersistence(d);
  // On ne garde que les entrées de registre douteuses : la liste complète est dans Applications → Démarrage
  d.runKeys = arr(d.runKeys).filter(r => r && suspicionOf(r.cmd));
  delete d.tasks; delete d.lnks;
  return d;
}

// ---------- Programmes qui se relancent tout seuls (persistance) ----------
// Décode une commande PowerShell -EncodedCommand (UTF-16LE base64) pour l'expliquer
function decodePS(cmd) {
  const m = /-e(nc(odedcommand)?)?\s+([A-Za-z0-9+/=]{16,})/i.exec(cmd || '');
  if (!m) return '';
  try { return Buffer.from(m[3], 'base64').toString('utf16le'); } catch { return ''; }
}

// Renvoie null (normal) ou { level: 'critical'|'warning', why } pour une commande lancée automatiquement
function suspicionOf(cmd) {
  const full = `${cmd || ''} ${decodePS(cmd)}`;
  const L = require('../i18n').L;
  if (/invoke-restmethod|invoke-webrequest|downloadstring|downloadfile|\b(irm|iwr)\b|net\.webclient|start-bitstransfer/i.test(full) && /invoke-expression|\biex\b|\|\s*iex|frombase64string|-enc/i.test(full))
    return { level: 'critical', why: L('télécharge du code sur Internet et l’exécute en cachette', 'downloads code from the Internet and runs it secretly') };
  if (/conhost(\.exe)?\s+--headless/i.test(full)) return { level: 'critical', why: L('lance une console invisible (technique de malware)', 'starts an invisible console (malware technique)') };
  if (/mshta(\.exe)?\s+["']?(https?:|javascript:|vbscript:)/i.test(full)) return { level: 'critical', why: L('exécute un script web via mshta', 'runs a web script via mshta') };
  if (/(powershell|pwsh)/i.test(full) && /-e(nc(odedcommand)?)?\s+[A-Za-z0-9+/=]{16,}/i.test(full) && /-w(indowstyle)?\s+hid/i.test(full))
    return { level: 'warning', why: L('commande PowerShell cachée et encodée', 'hidden, encoded PowerShell command') };
  if (/(wscript|cscript)(\.exe)?\s.*\\(temp|appdata)\\.*\.(js|jse|vbs|vbe)\b/i.test(full)) return { level: 'warning', why: L('script lancé depuis un dossier temporaire', 'script started from a temp folder') };
  if (/(rundll32|regsvr32)(\.exe)?\s.*\\(temp|appdata\\local\\temp)\\/i.test(full)) return { level: 'warning', why: L('bibliothèque chargée depuis un dossier temporaire', 'library loaded from a temp folder') };
  if (/\\appdata\\local\\temp\\[^"]*\.exe/i.test(full)) return { level: 'warning', why: L('programme lancé depuis un dossier temporaire', 'program started from a temp folder') };
  return null;
}

function findPersistence(d) {
  const L = require('../i18n').L;
  const out = [];
  for (const t of arr(d.tasks)) {
    if (!t || t.state === 'Disabled') continue;
    const cmd = `${t.exec} ${t.args}`.trim();
    const s = suspicionOf(cmd);
    if (s) out.push({ kind: 'task', id: `${t.path}${t.name}`, taskPath: t.path, taskName: t.name, name: t.name, cmd: cmd.slice(0, 220), decoded: decodePS(cmd).slice(0, 220), ...s });
  }
  for (const k of arr(d.lnks)) {
    if (!k || !k.file) continue;
    const cmd = `"${k.target || ''}" ${k.args || ''}`;
    const s = suspicionOf(cmd) || (!k.exists && /\\temp\\/i.test(k.target || '') ? { level: 'warning', why: L('pointait vers un programme dans Temp, aujourd’hui disparu (reste d’infection probable)', 'pointed to a program in Temp that is now gone (likely infection leftover)') } : null);
    if (s) out.push({ kind: 'lnk', id: k.file, file: k.file, name: k.name, cmd: cmd.slice(0, 220), ...s });
  }
  for (const r of arr(d.runKeys)) {
    const s = r && suspicionOf(r.cmd);
    if (s) out.push({ kind: 'run', id: `${r.key}|${r.name}`, key: r.key, valueName: r.name, name: r.name, cmd: String(r.cmd).slice(0, 220), decoded: decodePS(r.cmd).slice(0, 220), ...s });
  }
  return out;
}

// Supprime un élément de persistance APRÈS l'avoir re-vérifié (jamais un élément normal).
// Une copie est gardée dans le dossier « quarantaine » des données de l'app.
async function removePersistence(item, quarantineDir) {
  const L = require('../i18n').L;
  const q = s => String(s).replace(/'/g, "''");
  const current = (await collectPersistenceOnly()).find(p => p.kind === item?.kind && p.id === item?.id);
  if (!current) throw new Error(L('Élément introuvable ou non suspect : rien supprimé.', 'Item not found or not suspicious: nothing removed.'));
  fs.mkdirSync(quarantineDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  let script;
  if (current.kind === 'task') {
    // Copie encodée en base64 : un XML en clair contenant la commande malveillante serait re-détecté par Defender
    script = `$x = Export-ScheduledTask -TaskName '${q(current.taskName)}' -TaskPath '${q(current.taskPath)}'
[IO.File]::WriteAllText('${q(quarantineDir)}\\task-${stamp}.xml.b64', [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($x)))
Unregister-ScheduledTask -TaskName '${q(current.taskName)}' -TaskPath '${q(current.taskPath)}' -Confirm:$false -ErrorAction Stop
'{"ok":true}'`;
  } else if (current.kind === 'lnk') {
    script = `Move-Item -LiteralPath '${q(current.file)}' -Destination '${q(quarantineDir)}\\lnk-${stamp}.lnk' -ErrorAction Stop
'{"ok":true}'`;
  } else {
    if (!/^HK(CU|LM):\\Software\\(WOW6432Node\\)?Microsoft\\Windows\\CurrentVersion\\Run$/i.test(current.key)) throw new Error('Clé non autorisée');
    fs.writeFileSync(`${quarantineDir}\\run-${stamp}.json.b64`, Buffer.from(JSON.stringify(current, null, 2)).toString('base64'));
    script = `Remove-ItemProperty -LiteralPath '${q(current.key)}' -Name '${q(current.valueName)}' -ErrorAction Stop
'{"ok":true}'`;
  }
  try { await runPSJson(`$ErrorActionPreference='Stop'\n${script}`, { timeout: 30000 }); }
  catch (e) { throw new Error(L('Suppression refusée : relance Nova Care en mode administrateur (bouton « Passer admin »). ', 'Removal denied: restart Nova Care as administrator (“Run as admin” button). ') + e.message); }
  return L(`« ${current.name} » supprimé (copie gardée en quarantaine)`, `“${current.name}” removed (copy kept in quarantine)`);
}

async function collectPersistenceOnly() {
  const d = await runPSJson(PERSIST_PART + "[pscustomobject]@{ runKeys=$runKeys; tasks=$tasks; lnks=$lnks } | ConvertTo-Json -Depth 4 -Compress", { timeout: 60000 });
  return findPersistence(d || {});
}

// Scan Microsoft Defender via MpCmdRun (fonctionne sans droits admin pour un scan rapide)
function findMpCmdRun() {
  const candidates = ['C:\\Program Files\\Windows Defender\\MpCmdRun.exe'];
  const platform = 'C:\\ProgramData\\Microsoft\\Windows Defender\\Platform';
  try {
    const vers = fs.readdirSync(platform).sort().reverse();
    for (const v of vers) candidates.unshift(`${platform}\\${v}\\MpCmdRun.exe`);
  } catch { /* ignore */ }
  return candidates.find(p => fs.existsSync(p));
}

let currentScan = null;

function startScan(type, target, onLine) {
  if (currentScan) throw new Error(require('../i18n').L('Un scan est déjà en cours', 'A scan is already running'));
  const exe = findMpCmdRun();
  if (!exe) throw new Error(require('../i18n').L('Microsoft Defender (MpCmdRun.exe) introuvable', 'Microsoft Defender (MpCmdRun.exe) not found'));
  const args = type === 'full' ? ['-Scan', '-ScanType', '2']
    : type === 'custom' ? ['-Scan', '-ScanType', '3', '-File', target]
    : type === 'signatures' ? ['-SignatureUpdate']
    : ['-Scan', '-ScanType', '1'];
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { windowsHide: true });
    currentScan = child;
    let out = '';
    const push = d => { const s = d.toString('utf8'); out += s; s.split(/\r?\n/).filter(Boolean).forEach(l => onLine(l)); };
    child.stdout.on('data', push);
    child.stderr.on('data', push);
    child.on('close', code => {
      currentScan = null;
      // Code 0 = rien trouvé, 2 = menaces trouvées (et traitées si possible)
      resolve({ code, threatsFound: code === 2 || /found\s+\d+\s+threats?|menace/i.test(out), output: out.slice(-4000) });
    });
    child.on('error', e => { currentScan = null; reject(e); });
  });
}

function cancelScan() {
  if (currentScan) { currentScan.kill(); currentScan = null; return true; }
  return false;
}

module.exports = { collectSecurity, startScan, cancelScan, removePersistence, suspicionOf };
