// Crashs : journaux d'événements Windows (applications + système), minidumps, rapports WER.
const { runPSJson, arr } = require('./ps');

function script(days) {
  return `
$since = (Get-Date).AddDays(-${days})
$app = Get-WinEvent -FilterHashtable @{LogName='Application'; Id=1000,1002,1001,1026; StartTime=$since} -MaxEvents 800 |
  Where-Object { $_.ProviderName -in 'Application Error','Application Hang','Windows Error Reporting','.NET Runtime' } | Select-Object -First 500 | ForEach-Object {
  [pscustomobject]@{ t=$_.TimeCreated.ToString('s'); log='app'; id=$_.Id; prov=$_.ProviderName
    p=@($_.Properties | Select-Object -First 15 | ForEach-Object { $v=[string]$_.Value; if($v.Length -gt 200){$v.Substring(0,200)}else{$v} })
    m= if($_.Id -eq 1026){ $s=[string]$_.Message; $s.Substring(0,[math]::Min(600,$s.Length)) } else { $null } }
}
$sys = Get-WinEvent -FilterHashtable @{LogName='System'; Id=41,6008,1001,4101,2004,7,11,51,153,13,14,55,161,129,1,18,19,47,10016; StartTime=$since} -MaxEvents 600 |
  Where-Object { $_.Id -ne 10016 -and ($_.Id -ne 1 -or $_.ProviderName -match 'WHEA') -and ($_.Id -notin 13,14 -or $_.ProviderName -match 'nvlddmkm|amdkmdag|atikmdag|igfx') } | ForEach-Object {
  $s = [string]$_.Message
  [pscustomobject]@{ t=$_.TimeCreated.ToString('s'); log='sys'; id=$_.Id; prov=$_.ProviderName; lvl=$_.Level
    p=@($_.Properties | Select-Object -First 6 | ForEach-Object { [string]$_.Value })
    m=$s.Substring(0,[math]::Min(300,$s.Length)) }
}
$whea = Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-WHEA-Logger'; StartTime=$since} -MaxEvents 50 | ForEach-Object {
  $s=[string]$_.Message
  [pscustomobject]@{ t=$_.TimeCreated.ToString('s'); log='sys'; id=$_.Id; prov=$_.ProviderName; lvl=$_.Level; p=@(); m=$s.Substring(0,[math]::Min(300,$s.Length)) }
}
$dumps = @()
foreach ($d in 'C:\\Windows\\Minidump','C:\\Windows\\LiveKernelReports','C:\\Windows\\LiveKernelReports\\WATCHDOG') {
  $dumps += Get-ChildItem $d -Filter *.dmp | Where-Object { $_.LastWriteTime -gt $since } | Select-Object Name,@{n='Dir';e={$d}},Length,@{n='t';e={$_.LastWriteTime.ToString('s')}}
}
$os = Get-CimInstance Win32_OperatingSystem
$pf = Get-CimInstance Win32_PageFileUsage | Select-Object Name,AllocatedBaseSize,CurrentUsage,PeakUsage
$autoPf = (Get-CimInstance Win32_ComputerSystem).AutomaticManagedPagefile
[pscustomobject]@{ events=@($app)+@($sys)+@($whea); dumps=$dumps; uptimeBoot=$os.LastBootUpTime.ToString('s'); pagefile=$pf; autoPagefile=$autoPf } | ConvertTo-Json -Depth 4 -Compress
`;
}

// Normalise un événement brut en objet lisible
function normalize(e) {
  const p = arr(e.p);
  const base = { time: e.t, log: e.log, id: e.id, provider: e.prov, raw: p, message: e.m || '' };
  if (e.log === 'app' && e.id === 1000 && e.prov === 'Application Error') {
    return { ...base, kind: 'app_crash', app: p[0], appVersion: p[1], module: p[3], moduleVersion: p[4],
      code: normCode(p[6]), offset: p[7], appPath: p[10], modulePath: p[11] };
  }
  if (e.log === 'app' && e.id === 1002 && e.prov === 'Application Hang') return { ...base, kind: 'app_hang', app: p[0], appVersion: p[1] };
  if (e.log === 'app' && e.prov === '.NET Runtime' && e.id === 1026) {
    const m = /Application\s*:\s*(\S+)|Application:\s*(\S+)/i.exec(e.m || '');
    return { ...base, kind: 'dotnet_crash', app: m ? (m[1] || m[2]) : null };
  }
  if (e.log === 'app' && e.id === 1001 && e.prov === 'Windows Error Reporting') {
    // WER : p[2] = nom d'événement (APPCRASH, BEX64, LiveKernelEvent...), p[5] = P1
    const ev = p[2] || '';
    if (/LiveKernelEvent/i.test(ev)) return { ...base, kind: 'live_kernel', code: p[5] };
    if (/APPCRASH|BEX|MoAppCrash|CLR20r3|AppHang/i.test(ev)) return { ...base, kind: 'wer_app', app: p[5], werEvent: ev };
    return { ...base, kind: 'wer_other', werEvent: ev };
  }
  if (e.log === 'sys') {
    if (e.id === 41) return { ...base, kind: 'power_loss', bugcheck: p[0] && p[0] !== '0' ? hex(p[0]) : null };
    if (e.id === 6008) return { ...base, kind: 'unexpected_shutdown' };
    if (e.id === 1001 && /BugCheck|WER-SystemErrorReporting/i.test(e.prov)) return { ...base, kind: 'bsod', code: bugcheckFromMsg(e.m) };
    if (e.id === 4101 || /nvlddmkm|amdkmdag|atikmdag|igfx/i.test(e.prov)) return { ...base, kind: 'gpu_tdr' };
    if (/WHEA/i.test(e.prov)) {
      // 17 = PCIe corrigée (souvent bénin), 19 = CPU corrigée, 47 = RAM corrigée, 18/1 = erreur fatale
      if (e.id === 17) return { ...base, kind: 'whea_pcie' };
      if (e.id === 19) return { ...base, kind: 'whea_cpu' };
      if (e.id === 47) return { ...base, kind: 'whea_ram' };
      return { ...base, kind: 'whea' };
    }
    if (e.id === 2004) return { ...base, kind: 'low_memory' };
    if (/^disk$|^Ntfs$|storahci|stornvme|nvme|iaStor/i.test(e.prov)) return { ...base, kind: 'disk_error' };
  }
  return { ...base, kind: 'other' };
}

function normCode(c) {
  if (!c) return null;
  if (/^0x/i.test(c)) return c.toLowerCase();
  if (/^[0-9a-f]{8}$/i.test(c)) return '0x' + c.toLowerCase();
  const n = Number(c);
  return Number.isFinite(n) ? '0x' + (n >>> 0).toString(16).padStart(8, '0') : String(c).toLowerCase();
}
function hex(v) { const n = Number(v); return Number.isFinite(n) ? '0x' + n.toString(16).padStart(8, '0') : v; }
function bugcheckFromMsg(m) { const r = /0x[0-9a-f]{8}/i.exec(m || ''); return r ? r[0].toLowerCase() : null; }

async function collectCrashes(days = 30) {
  const d = await runPSJson(script(days), { timeout: 120000 });
  const events = arr(d.events).map(normalize).filter(e => e.kind !== 'other' && e.kind !== 'wer_other')
    .sort((a, b) => (a.time < b.time ? 1 : -1));
  return { days, events, dumps: arr(d.dumps), pagefile: arr(d.pagefile), autoPagefile: d.autoPagefile, lastBoot: d.uptimeBoot };
}

module.exports = { collectCrashes };
