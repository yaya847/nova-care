// Profil du PC (identité, compatibilité, emplacements libres) + réglages d'optimisation.
const { runPSJson, arr } = require('./ps');

const SCRIPT = `
$os = Get-CimInstance Win32_OperatingSystem
$cv = Get-ItemProperty 'HKLM:\\SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion'
$cs = Get-CimInstance Win32_ComputerSystem
$tpm = Get-CimInstance -Namespace root/cimv2/security/microsofttpm -ClassName Win32_Tpm | Select-Object -First 1 IsEnabled_InitialValue,SpecVersion
$sb = $null; try { $sb = Confirm-SecureBootUEFI } catch { $sb = $null }
$fw = $env:firmware_type
if (-not $fw) { $fw = if (Test-Path 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\SecureBoot\\State') { 'UEFI' } else { 'Legacy' } }
$sbReg = (Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\SecureBoot\\State').UEFISecureBootEnabled
$slots = Get-CimInstance Win32_PhysicalMemoryArray | Measure-Object MemoryDevices -Sum
$pcie = Get-CimInstance Win32_SystemSlot | Select-Object SlotDesignation,CurrentUsage
$plan = (powercfg /getactivescheme) -join ''
$tempBytes = (Get-ChildItem $env:TEMP -Recurse -Force -File | Measure-Object Length -Sum).Sum
$winTempBytes = (Get-ChildItem 'C:\\Windows\\Temp' -Recurse -Force -File | Measure-Object Length -Sum).Sum
$gameMode = (Get-ItemProperty 'HKCU:\\Software\\Microsoft\\GameBar').AutoGameModeEnabled
$hags = (Get-ItemProperty 'HKLM:\\SYSTEM\\CurrentControlSet\\Control\\GraphicsDrivers').HwSchMode
$vfx = (Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\VisualEffects').VisualFXSetting
$admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
$psu = Get-CimInstance Win32_PowerSupply
[pscustomobject]@{
  os=[pscustomobject]@{ caption=$os.Caption; version=$os.Version; build=[int]$cv.CurrentBuild; ubr=$cv.UBR; displayVersion=$cv.DisplayVersion; edition=$cv.EditionID; arch=$os.OSArchitecture; installDate=$os.InstallDate.ToString('yyyy-MM-dd'); lang=$os.MUILanguages -join ',' }
  machine=[pscustomobject]@{ manufacturer=$cs.Manufacturer; model=$cs.Model; type=$cs.PCSystemType; name=$env:COMPUTERNAME }
  tpm=$tpm; secureBoot=$sb; secureBootReg=$sbReg; firmware=$fw; ramSlots=$slots.Sum; pcieSlots=$pcie
  powerPlan=$plan; tempBytes=$tempBytes; winTempBytes=$winTempBytes; gameMode=$gameMode; hags=$hags; visualFx=$vfx; isAdmin=$admin
} | ConvertTo-Json -Depth 4 -Compress
`;

async function collectProfile() {
  const d = await runPSJson(SCRIPT, { timeout: 120000 });
  d.pcieSlots = arr(d.pcieSlots).filter(x => x && Object.keys(x).length);
  if (d.tpm && !Object.keys(d.tpm).length) d.tpm = null; // lecture TPM refusée (pas admin)
  const m = /\(([^)]+)\)\s*$/.exec(d.powerPlan || '');
  const g = /([0-9a-f-]{36})/i.exec(d.powerPlan || '');
  d.powerPlanName = m ? m[1] : d.powerPlan;
  d.powerPlanGuid = g ? g[1] : null;
  return d;
}

module.exports = { collectProfile };
