// Alerte après un crash : une tâche planifiée Windows (visible, nommée « Nova Care\Alerte crash ») lance
// Nova Care en mode discret « --crash-check » à l'ouverture de session (écrans bleus, redémarrages brutaux)
// et à chaque plantage d'application. Si un nouveau crash est trouvé, une notification Windows propose le diagnostic.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { runPSJson, arr } = require('./collectors/ps');
const { L } = require('./i18n');

const TASK = '\\Nova Care\\Alerte crash';
const AUMID = 'NovaCare.App';

function stateFile(dataDir) { return path.join(dataDir, 'crash-alert.json'); }
function readState(dataDir) { try { return JSON.parse(fs.readFileSync(stateFile(dataDir), 'utf8')); } catch { return {}; } }
function writeState(dataDir, patch) { const s = { ...readState(dataDir), ...patch }; fs.writeFileSync(stateFile(dataDir), JSON.stringify(s)); return s; }

// Crashs depuis une date : écrans bleus / redémarrages brutaux (System) et plantages / gels d'applications
async function crashesSince(sinceIso) {
  const since = new Date(sinceIso || Date.now() - 24 * 3600e3).toISOString();
  const d = await runPSJson(`
$since = [datetime]::Parse('${since}').ToLocalTime()
$sys = Get-WinEvent -FilterHashtable @{LogName='System'; Id=41,1001,6008; StartTime=$since} -MaxEvents 20 |
  Where-Object { $_.ProviderName -match 'Kernel-Power|WER-SystemErrorReporting|EventLog' } |
  Select-Object @{n='t';e={$_.TimeCreated.ToString('o')}},Id,@{n='p';e={$_.ProviderName}}
$app = Get-WinEvent -FilterHashtable @{LogName='Application'; ProviderName='Application Error','Application Hang'; Id=1000,1002; StartTime=$since} -MaxEvents 30 |
  Select-Object @{n='t';e={$_.TimeCreated.ToString('o')}},Id,@{n='a';e={$_.Properties[0].Value}}
[pscustomobject]@{ sys=$sys; app=$app } | ConvertTo-Json -Depth 3 -Compress`, { timeout: 30000 });
  // PowerShell 5.1 renvoie un objet vide quand il n'y a aucun événement : on ne garde que les vrais
  const sys = arr(d?.sys).filter(e => e?.t).map(e => ({ time: e.t, kind: e.Id === 1001 ? 'bsod' : 'restart' }));
  const app = arr(d?.app).filter(e => e?.t && e.a && !/^(electron|nova)/i.test(e.a)).map(e => ({ time: e.t, kind: e.Id === 1002 ? 'hang' : 'crash', app: e.a }));
  return { system: sys, apps: app };
}

// Texte de la notification, dans la langue choisie en dernier dans l'application
function message(found) {
  const { friendlyName } = require('./analyzer/crashdoctor');
  const nSys = found.system.length, apps = [...new Set(found.apps.map(a => friendlyName(a.app)))];
  if (nSys) return {
    title: L('Nova Care · Ton PC a planté', 'Nova Care · Your PC crashed'),
    body: L('Un écran bleu ou un redémarrage brutal a eu lieu. Clique ici pour lancer le diagnostic des crashs.', 'A blue screen or sudden restart happened. Click here to run the crash diagnosis.'),
  };
  return {
    title: L(`Nova Care · ${apps[0] || 'Un logiciel'} a planté`, `Nova Care · ${apps[0] || 'An app'} crashed`),
    body: L(`${found.apps.length} plantage(s) détecté(s)${apps.length > 1 ? ` (${apps.slice(0, 3).join(', ')})` : ''}. Clique ici pour lancer le diagnostic des crashs.`, `${found.apps.length} crash(es) detected${apps.length > 1 ? ` (${apps.slice(0, 3).join(', ')})` : ''}. Click here to run the crash diagnosis.`),
  };
}

// Vérifie et décide s'il faut prévenir (les plantages d'applis : au plus une alerte toutes les 30 min)
async function check(dataDir) {
  const st = readState(dataDir);
  const since = st.lastCheck || new Date(Date.now() - 3600e3).toISOString();
  const found = await crashesSince(since);
  const now = new Date().toISOString();
  const recentApp = st.lastNotified && Date.now() - new Date(st.lastNotified) < 30 * 60e3;
  const notify = found.system.length > 0 || (found.apps.length > 0 && !recentApp);
  writeState(dataDir, { lastCheck: now, ...(notify ? { lastNotified: now } : {}) });
  return { found, notify, message: notify ? message(found) : null };
}

// ---------- Tâche planifiée ----------
const xmlEsc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function taskXml(command, args) {
  const user = `${process.env.USERDOMAIN || os.hostname()}\\${process.env.USERNAME || os.userInfo().username}`;
  const query = '<QueryList><Query Id="0" Path="Application"><Select Path="Application">*[System[Provider[@Name=\'Application Error\' or @Name=\'Application Hang\'] and (EventID=1000 or EventID=1002)]]</Select></Query></QueryList>';
  return `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Author>Nova Care</Author><Description>Nova Care : prévient après un écran bleu ou un plantage de logiciel. Se désactive dans Nova Care → Paramètres.</Description></RegistrationInfo>
  <Triggers>
    <LogonTrigger><Enabled>true</Enabled><UserId>${xmlEsc(user)}</UserId><Delay>PT1M</Delay></LogonTrigger>
    <EventTrigger><Enabled>true</Enabled><Subscription>${xmlEsc(query)}</Subscription><Delay>PT20S</Delay></EventTrigger>
  </Triggers>
  <Principals><Principal id="Author"><UserId>${xmlEsc(user)}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries><StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable><ExecutionTimeLimit>PT10M</ExecutionTimeLimit><Enabled>true</Enabled><Priority>7</Priority>
  </Settings>
  <Actions Context="Author"><Exec><Command>${xmlEsc(command)}</Command><Arguments>${xmlEsc(args)}</Arguments></Exec></Actions>
</Task>`;
}

const schtasks = args => new Promise(resolve => execFile('schtasks.exe', args, { windowsHide: true }, (err, out, errOut) => resolve({ ok: !err, out: String(out || ''), err: String(errOut || err?.message || '') })));

async function install({ exe, appArgs, dataDir }) {
  const file = path.join(os.tmpdir(), `nova-task-${process.pid}.xml`);
  fs.writeFileSync(file, '﻿' + taskXml(exe, `${appArgs ? appArgs + ' ' : ''}--crash-check`), 'utf16le');
  const r = await schtasks(['/Create', '/TN', TASK, '/XML', file, '/F']);
  try { fs.unlinkSync(file); } catch { /* rien */ }
  if (!r.ok) throw new Error(L('Impossible de créer la tâche planifiée : ', 'Could not create the scheduled task: ') + r.err.trim().slice(0, 200));
  // On ne prévient que pour les crashs à venir
  writeState(dataDir, { lastCheck: new Date().toISOString(), enabled: true });
  return true;
}

async function uninstall(dataDir) {
  await schtasks(['/Delete', '/TN', TASK, '/F']);
  writeState(dataDir, { enabled: false });
  return true;
}

async function status() {
  const r = await schtasks(['/Query', '/TN', TASK]);
  return { installed: r.ok };
}

module.exports = { check, install, uninstall, status, crashesSince, message, AUMID, readState, writeState };
