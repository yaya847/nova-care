// Exécute un script PowerShell et renvoie le JSON produit.
// Le script est passé en -EncodedCommand (UTF-16LE base64) : aucun souci de guillemets.
const { spawn } = require('child_process');

const PRELUDE = `
$ErrorActionPreference = 'SilentlyContinue'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
`;

function runPS(script, { timeout = 90000 } = {}) {
  return new Promise((resolve, reject) => {
    const encoded = Buffer.from(PRELUDE + script, 'utf16le').toString('base64');
    const child = spawn('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { windowsHide: true });
    let out = '', err = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error(require('../i18n').L('Délai dépassé (PowerShell)', 'Timed out (PowerShell)'))); }, timeout);
    child.stdout.on('data', d => (out += d.toString('utf8')));
    child.stderr.on('data', d => (err += d.toString('utf8')));
    child.on('close', () => {
      clearTimeout(timer);
      resolve({ out: out.trim(), err: err.trim() });
    });
    child.on('error', e => { clearTimeout(timer); reject(e); });
  });
}

// Le script doit se terminer par "... | ConvertTo-Json -Depth N -Compress"
async function runPSJson(script, opts) {
  const { out, err } = await runPS(script, opts);
  if (!out) {
    if (err) throw new Error(err.split('\n')[0]);
    return null;
  }
  // On ne garde que la dernière ligne JSON (au cas où un module écrit autre chose avant)
  const start = out.search(/[\[{]/);
  try {
    return JSON.parse(out.slice(start));
  } catch (e) {
    throw new Error(require('../i18n').L('Réponse PowerShell illisible : ', 'Unreadable PowerShell output: ') + out.slice(0, 200));
  }
}

const arr = v => (v == null ? [] : Array.isArray(v) ? v : [v]);

module.exports = { runPS, runPSJson, arr };
