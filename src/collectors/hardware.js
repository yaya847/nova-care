// Composants matériels : CPU, GPU, RAM, disques, carte mère, batterie, températures.
const { runPSJson, arr } = require('./ps');

const SCRIPT = `
$cpu = Get-CimInstance Win32_Processor | Select-Object -First 1 Name,Manufacturer,NumberOfCores,NumberOfLogicalProcessors,MaxClockSpeed,CurrentClockSpeed,LoadPercentage,SocketDesignation,L3CacheSize
$samples = 1..3 | ForEach-Object { (Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime; Start-Sleep -Milliseconds 400 }
$cpuLoad = [math]::Round(($samples | Measure-Object -Average).Average)
$gpus = Get-CimInstance Win32_VideoController | Select-Object Name,DriverVersion,@{n='DriverDate';e={if($_.DriverDate){$_.DriverDate.ToString('yyyy-MM-dd')}}},AdapterRAM,Status,CurrentHorizontalResolution,CurrentVerticalResolution,CurrentRefreshRate,PNPDeviceID
# VRAM réelle (AdapterRAM plafonne à 4 Go) via le registre
$vram = @{}
Get-ItemProperty 'HKLM:\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*' | ForEach-Object {
  if ($_.'HardwareInformation.qwMemorySize') { $vram[$_.DriverDesc] = [int64]$_.'HardwareInformation.qwMemorySize' }
}
$os = Get-CimInstance Win32_OperatingSystem
$mods = Get-CimInstance Win32_PhysicalMemory | Select-Object BankLabel,DeviceLocator,Capacity,Speed,ConfiguredClockSpeed,Manufacturer,PartNumber,SMBIOSMemoryType
$memArr = Get-CimInstance Win32_PhysicalMemoryArray | Select-Object -First 1 MaxCapacity,MaxCapacityEx,MemoryDevices
$pdisks = Get-PhysicalDisk | ForEach-Object {
  $r = $_ | Get-StorageReliabilityCounter
  [pscustomobject]@{
    Name=$_.FriendlyName; MediaType=[string]$_.MediaType; BusType=[string]$_.BusType
    Health=[string]$_.HealthStatus; Status=($_.OperationalStatus -join ','); Size=$_.Size
    Temp=$r.Temperature; TempMax=$r.TemperatureMax; Wear=$r.Wear; ReadErr=$r.ReadErrorsTotal; WriteErr=$r.WriteErrorsTotal; PowerOnHours=$r.PowerOnHours
  }
}
$vols = Get-Volume | Where-Object { $_.DriveLetter -and $_.DriveType -eq 'Fixed' } | Select-Object DriveLetter,FileSystemLabel,FileSystem,Size,SizeRemaining,HealthStatus
$temps = @()
Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature | ForEach-Object {
  $temps += [pscustomobject]@{ Zone=$_.InstanceName; C=[math]::Round(($_.CurrentTemperature/10)-273.15,1); Kind='zone' }
}
# Sans droits admin : compteur de performance « Thermal Zone Information » (même capteur ACPI)
if (-not $temps.Count) {
  Get-CimInstance Win32_PerfFormattedData_Counters_ThermalZoneInformation | ForEach-Object {
    $k = if ($_.HighPrecisionTemperature) { $_.HighPrecisionTemperature / 10 } else { $_.Temperature }
    if ($k -gt 200) { $temps += [pscustomobject]@{ Zone=$_.Name; C=[math]::Round($k - 273.15,1); Kind='zone' } }
  }
}
$bat = Get-CimInstance Win32_Battery | Select-Object Name,EstimatedChargeRemaining,BatteryStatus,DesignCapacity,FullChargeCapacity
$board = Get-CimInstance Win32_BaseBoard | Select-Object Manufacturer,Product,Version
$bios = Get-CimInstance Win32_BIOS | Select-Object Manufacturer,SMBIOSBIOSVersion,@{n='Date';e={if($_.ReleaseDate){$_.ReleaseDate.ToString('yyyy-MM-dd')}}}
$sys = Get-CimInstance Win32_ComputerSystem | Select-Object Manufacturer,Model,PCSystemType
$sysDisk = (Get-Partition -DriveLetter ($env:SystemDrive.Substring(0,1)) | Get-Disk).FriendlyName
$fans = Get-CimInstance Win32_Fan | Select-Object Name,Status,DesiredSpeed
[pscustomobject]@{
  cpu=$cpu; cpuLoad=$cpuLoad; gpus=$gpus; vram=$vram
  ram=[pscustomobject]@{ totalKB=$os.TotalVisibleMemorySize; freeKB=$os.FreePhysicalMemory; modules=$mods; array=$memArr;
       commitTotalKB=$os.TotalVirtualMemorySize; commitFreeKB=$os.FreeVirtualMemory }
  disks=$pdisks; volumes=$vols; temps=$temps; battery=$bat; board=$board; bios=$bios; system=$sys; fans=$fans; systemDisk=$sysDisk
} | ConvertTo-Json -Depth 5 -Compress
`;

async function collectHardware() {
  const d = await runPSJson(SCRIPT, { timeout: 60000 });
  if (!d) throw new Error(require('../i18n').L('Aucune donnée matérielle', 'No hardware data'));
  d.gpus = arr(d.gpus);
  d.disks = arr(d.disks);
  d.volumes = arr(d.volumes);
  d.temps = arr(d.temps);
  d.ram.modules = arr(d.ram.modules);
  d.fans = arr(d.fans);
  d.battery = d.battery ? arr(d.battery)[0] : null;
  // VRAM fiable
  for (const g of d.gpus) {
    const v = d.vram && d.vram[g.Name];
    g.vramBytes = v || g.AdapterRAM || null;
  }
  delete d.vram;
  d.temps.push(...await gpuTemps());
  d.tempsAt = Date.now();
  return d;
}

// ---------- Températures ----------
// Carte NVIDIA : nvidia-smi (installé avec le pilote). Attention, l'interroger réveille brièvement la carte.
function findNvidiaSmi() {
  const fs = require('fs'), path = require('path');
  const c = [path.join(process.env.ProgramFiles || 'C:\\Program Files', 'NVIDIA Corporation', 'NVSMI', 'nvidia-smi.exe'), path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'nvidia-smi.exe')];
  return c.find(p => { try { return fs.existsSync(p); } catch { return false; } }) || null;
}

function gpuTemps() {
  const exe = findNvidiaSmi();
  if (!exe) return Promise.resolve([]);
  return new Promise(resolve => {
    const { execFile } = require('child_process');
    execFile(exe, ['--query-gpu=name,temperature.gpu', '--format=csv,noheader,nounits'], { windowsHide: true, timeout: 8000 }, (err, out) => {
      if (err || !out) return resolve([]);
      resolve(out.trim().split(/\r?\n/).map(l => l.split(',').map(x => x.trim())).filter(([, t]) => /^\d+$/.test(t))
        .map(([name, t]) => ({ Zone: name, C: Number(t), Kind: 'gpu' })));
    });
  });
}

// Lecture rapide (suivi en direct pendant un export) : zone ACPI + disque (admin) + GPU si demandé
const TEMPS_SCRIPT = `
$t = @()
Get-CimInstance -Namespace root/wmi -ClassName MSAcpi_ThermalZoneTemperature | ForEach-Object { $t += [pscustomobject]@{ Zone=$_.InstanceName; C=[math]::Round(($_.CurrentTemperature/10)-273.15,1); Kind='zone' } }
if (-not $t.Count) { Get-CimInstance Win32_PerfFormattedData_Counters_ThermalZoneInformation | ForEach-Object {
  $k = if ($_.HighPrecisionTemperature) { $_.HighPrecisionTemperature / 10 } else { $_.Temperature }
  if ($k -gt 200) { $t += [pscustomobject]@{ Zone=$_.Name; C=[math]::Round($k - 273.15,1); Kind='zone' } } } }
Get-PhysicalDisk | ForEach-Object { $n = $_.FriendlyName; $r = $_ | Get-StorageReliabilityCounter; if ($r.Temperature) { $t += [pscustomobject]@{ Zone=$n; C=$r.Temperature; Kind='disk' } } }
@($t) | ConvertTo-Json -Compress
`;
async function readTemps({ gpu = true } = {}) {
  const [z, g] = await Promise.all([runPSJson(TEMPS_SCRIPT, { timeout: 20000 }).catch(() => []), gpu ? gpuTemps() : Promise.resolve([])]);
  return { temps: [...arr(z), ...g], at: Date.now() };
}

module.exports = { collectHardware, readTemps };
