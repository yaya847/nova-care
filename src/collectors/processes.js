// Logiciels actifs : premier plan (fenêtre visible), arrière-plan, démarrage, services tiers.
const { runPSJson, arr } = require('./ps');
const fs = require('fs');
const { categorize } = require('../analyzer/categories');

// Chemin de l'exécutable d'une commande :  "C:\x\a.exe" -arg   ou   C:\x\a.exe -arg
function exeOf(cmd) {
  const m = /^\s*"([^"]+)"/.exec(cmd) || /^\s*(\S+?\.(exe|bat|cmd))\b/i.exec(cmd);
  return m ? m[1].replace(/%(\w+)%/g, (_, v) => process.env[v] || `%${v}%`) : null;
}

const script = selfPid => `
$skip = @{}; $skip[[int]$PID] = 1; $skip[${selfPid}] = 1
$all = Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId
$queue = @(${selfPid})
while ($queue.Count) { $p = $queue[0]; $queue = @($queue | Select-Object -Skip 1); foreach ($c in $all) { if ($c.ParentProcessId -eq $p -and -not $skip[[int]$c.ProcessId]) { $skip[[int]$c.ProcessId] = 1; $queue += [int]$c.ProcessId } } }
$cores = (Get-CimInstance Win32_ComputerSystem).NumberOfLogicalProcessors
$perf = @{}
Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object { $_.IDProcess -gt 0 } | ForEach-Object {
  $perf[[int]$_.IDProcess] = @($_.PercentProcessorTime, $_.WorkingSetPrivate, $_.IODataBytesPersec)
}
$procs = Get-Process | Where-Object { -not $skip[[int]$_.Id] } | ForEach-Object {
  $p = $perf[[int]$_.Id]
  [pscustomobject]@{
    n=$_.ProcessName; id=$_.Id; w=[bool]($_.MainWindowHandle -ne 0); t=$_.MainWindowTitle
    path=$_.Path; co=$_.Company; de=$_.Description; ver=$_.ProductVersion
    cpu= if($p){[math]::Round($p[0]/$cores,1)}else{0}
    mem= if($p){[int64]$p[1]}else{[int64]$_.WorkingSet64}
    io= if($p){[int64]$p[2]}else{0}
    st= if($_.StartTime){$_.StartTime.ToString('s')}else{$null}
    resp=$_.Responding
  }
}
$startup = Get-CimInstance Win32_StartupCommand | Select-Object Name,Command,Location,User
# État activé/désactivé (Gestionnaire des tâches / Paramètres), clé « portée|nom »
$approved = @{}
$base = 'Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\StartupApproved\\'
foreach ($e in @(@('HKCU:\\','Run','cu'), @('HKLM:\\','Run','lm'), @('HKLM:\\','Run32','lm32'), @('HKCU:\\','StartupFolder','cufolder'), @('HKLM:\\','StartupFolder','lmfolder'))) {
  $it = Get-Item ($e[0] + $base + $e[1])
  if ($it) { foreach ($v in $it.Property) { $b = $it.GetValue($v); if ($b) { $approved[$e[2] + '|' + $v] = ($b[0] -band 1) -eq 0 } } }
}
$services = Get-CimInstance Win32_Service | Where-Object { $_.PathName -and $_.PathName -notmatch '\\\\Windows\\\\' } |
  Select-Object Name,DisplayName,State,StartMode,PathName,ProcessId
[pscustomobject]@{ cores=$cores; procs=$procs; startup=$startup; approved=$approved; services=$services } | ConvertTo-Json -Depth 4 -Compress
`;

async function collectProcesses() {
  // On remonte à la racine de l'app (processus principal Electron) pour exclure toute la famille
  const root = process.env.NOVA_ROOT_PID || process.pid;
  const d = await runPSJson(script(Number(root)), { timeout: 60000 });
  const procs = arr(d.procs);

  // Regroupement par nom (ex: 20 processus chrome = 1 ligne)
  const groups = new Map();
  for (const p of procs) {
    if (p.n === 'Idle') continue;
    const key = p.n.toLowerCase();
    let g = groups.get(key);
    if (!g) {
      g = { name: p.n, count: 0, cpu: 0, mem: 0, io: 0, windowed: false, titles: [], path: null,
            company: null, description: null, version: null, pids: [], notResponding: false, startedAt: null };
      groups.set(key, g);
    }
    g.count++; g.cpu += p.cpu || 0; g.mem += p.mem || 0; g.io += p.io || 0; g.pids.push(p.id);
    if (p.w) { g.windowed = true; if (p.t) g.titles.push(p.t); }
    if (p.resp === false && p.w) g.notResponding = true;
    g.path = g.path || p.path; g.company = g.company || p.co; g.description = g.description || p.de;
    g.version = g.version || p.ver;
    if (p.st && (!g.startedAt || p.st < g.startedAt)) g.startedAt = p.st;
  }
  const apps = [...groups.values()].map(g => {
    g.cpu = Math.round(g.cpu * 10) / 10;
    g.category = categorize(g);
    g.plan = g.windowed ? 'avant' : 'arriere';
    return g;
  });

  const approved = d.approved || {};
  // Portée d'une entrée selon son emplacement, pour lire le bon état activé/désactivé
  const scopeOf = loc => /^Common Startup/i.test(loc) ? 'lmfolder' : /^Startup/i.test(loc) ? 'cufolder'
    : /^HKLM.*WOW6432/i.test(loc) ? 'lm32' : /^HKLM/i.test(loc) ? 'lm' : 'cu';
  const startup = arr(d.startup).map(s => {
    const scope = scopeOf(s.Location || '');
    const st = [`${scope}|${s.Name}`, `${scope}|${s.Command}`, `${scope}|${s.Name}.lnk`].map(k => approved[k]).find(v => v !== undefined);
    const exe = exeOf(s.Command || '');
    // Programme désinstallé mais ligne restée dans le registre
    const missing = !scope.endsWith('folder') && !!exe && /^[a-z]:\\/i.test(exe) && !fs.existsSync(exe);
    return { ...s, scope, missing, enabled: !missing && st !== false, category: categorize({ name: s.Name, path: s.Command || '' }) };
  }).sort((a, b) => (b.enabled - a.enabled) || (a.missing - b.missing) || String(a.Name).localeCompare(String(b.Name)));
  const services = arr(d.services).map(s => ({ ...s, category: categorize({ name: s.Name, path: s.PathName || '' }) }));
  return { cores: d.cores, apps, startup, services, collectedAt: new Date().toISOString() };
}

// Retire du registre les lignes de démarrage dont le programme n'existe plus (re-vérifié ici, jamais un programme présent)
async function removeStartupLeftovers(names, quarantineDir) {
  const { runPS } = require('./ps');
  const wanted = new Set((Array.isArray(names) ? names : [names]).map(String));
  const { startup } = await collectProcesses();
  const keys = { cu: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', lm: 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', lm32: 'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run' };
  const todo = startup.filter(s => s.missing && wanted.has(s.Name) && keys[s.scope]);
  if (!todo.length) return require('../i18n').L('Rien à nettoyer', 'Nothing to clean');
  fs.mkdirSync(quarantineDir, { recursive: true });
  fs.writeFileSync(`${quarantineDir}\\startup-leftovers-${Date.now()}.json`, JSON.stringify(todo, null, 2));
  const q = s => String(s).replace(/'/g, "''");
  const script = todo.map(s => `try { Remove-ItemProperty -LiteralPath '${keys[s.scope]}' -Name '${q(s.Name)}' -ErrorAction Stop; 'OK' } catch { 'KO' }`).join('\n');
  const { out } = await runPS(script, { timeout: 30000 });
  const ok = (out.match(/OK/g) || []).length, ko = todo.length - ok;
  const L = require('../i18n').L;
  return L(`${ok} ligne(s) retirée(s)`, `${ok} entr(ies) removed`) + (ko ? L(` · ${ko} nécessite(nt) le mode administrateur`, ` · ${ko} need admin mode`) : '');
}

module.exports = { collectProcesses, exeOf, removeStartupLeftovers };
