// Mises à jour : Windows Update, logiciels (winget), pilotes, logiciels installés.
const { execFile } = require('child_process');
const { runPSJson, arr } = require('./ps');

const BASE_SCRIPT = `
$os = Get-CimInstance Win32_OperatingSystem
$cv = Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion'
$hot = Get-HotFix | Where-Object InstalledOn | Sort-Object InstalledOn -Descending | Select-Object -First 8 HotFixID,Description,@{n='Date';e={$_.InstalledOn.ToString('yyyy-MM-dd')}}
$drivers = Get-CimInstance Win32_PnPSignedDriver | Where-Object { $_.DeviceClass -in 'DISPLAY','NET','MEDIA','SYSTEM','HDC','SCSIADAPTER','BLUETOOTH' -and $_.DriverProviderName -and $_.DriverProviderName -ne 'Microsoft' } |
  Select-Object DeviceName,DeviceClass,DriverVersion,DriverProviderName,@{n='Date';e={if($_.DriverDate){$_.DriverDate.ToString('yyyy-MM-dd')}}} | Sort-Object DeviceName -Unique
$pending = Test-Path 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\WindowsUpdate\\Auto Update\\RebootRequired'
$uninst = @()
foreach ($k in 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*') {
  $uninst += Get-ItemProperty $k | Where-Object { $_.DisplayName -and -not $_.SystemComponent -and -not $_.ParentKeyName } |
    Select-Object DisplayName,DisplayVersion,Publisher,InstallDate,InstallLocation,DisplayIcon
}
$uninst = $uninst | Sort-Object DisplayName -Unique
[pscustomobject]@{
  os=[pscustomobject]@{ caption=$os.Caption; version=$os.Version; build=$cv.CurrentBuild; ubr=$cv.UBR; displayVersion=$cv.DisplayVersion; arch=$os.OSArchitecture; installDate=$os.InstallDate.ToString('yyyy-MM-dd'); lastBoot=$os.LastBootUpTime.ToString('s') }
  hotfixes=$hot; drivers=$drivers; rebootPending=$pending; installed=$uninst
} | ConvertTo-Json -Depth 4 -Compress
`;

// Recherche Windows Update (lente : 10 s à 2 min)
const WU_SCRIPT = `
$s = New-Object -ComObject Microsoft.Update.Session
$r = $s.CreateUpdateSearcher().Search("IsInstalled=0 and IsHidden=0")
$list = foreach ($u in $r.Updates) {
  [pscustomobject]@{ title=$u.Title; kb=($u.KBArticleIDs -join ','); severity=$u.MsrcSeverity; sizeMB=[math]::Round($u.MaxDownloadSize/1MB,1);
    categories=(($u.Categories | ForEach-Object Name) -join ', '); driver=($u.Type -eq 2); mandatory=$u.IsMandatory }
}
[pscustomobject]@{ count=$r.Updates.Count; updates=@($list) } | ConvertTo-Json -Depth 4 -Compress
`;

async function collectUpdatesBase() {
  const d = await runPSJson(BASE_SCRIPT, { timeout: 90000 });
  d.hotfixes = arr(d.hotfixes);
  d.drivers = arr(d.drivers);
  d.installed = arr(d.installed);
  return d;
}

async function searchWindowsUpdate() {
  const d = await runPSJson(WU_SCRIPT, { timeout: 240000 });
  return { count: d?.count || 0, updates: arr(d?.updates) };
}

// winget upgrade : tableau texte à colonnes, on découpe selon la ligne d'en-tête.
function wingetUpgrades() {
  return new Promise(resolve => {
    execFile('winget', ['upgrade', '--include-unknown', '--accept-source-agreements', '--disable-interactivity'],
      { windowsHide: true, timeout: 120000, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8' },
      (err, stdout) => {
        if (!stdout) return resolve({ available: false, items: [], error: err ? 'winget indisponible' : null });
        const lines = stdout.split(/\r?\n/).map(l => l.replace(/^.*\r/, ''));
        const sep = lines.findIndex(l => /^-{10,}/.test(l.trim()));
        if (sep < 1) return resolve({ available: true, items: [] });
        const header = lines[sep - 1];
        const starts = [];
        header.replace(/\S+/g, (m, i) => { starts.push(i); return m; });
        if (starts.length < 4) return resolve({ available: true, items: [] });
        const items = [];
        for (const line of lines.slice(sep + 1)) {
          if (!line.trim() || /^\d+ (mises?|upgrades?|packages?)/i.test(line.trim()) || line.length < starts[3]) continue;
          const col = i => line.slice(starts[i], starts[i + 1] ?? undefined).trim();
          const it = { name: col(0), id: col(1), version: col(2), available: col(3), source: col(4) || '' };
          if (it.id && it.available) items.push(it);
        }
        resolve({ available: true, items });
      });
  });
}

module.exports = { collectUpdatesBase, searchWindowsUpdate, wingetUpgrades };
