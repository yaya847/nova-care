// Vérification par Claude : appelée UNIQUEMENT à la demande (bouton), sur des données déjà
// résumées par l'algorithme local, avec cache 24 h pour ne jamais payer deux fois la même analyse.
//
// Deux façons d'accéder à Claude :
//  1. « Claude Code » (abonnement Claude Pro/Max) : AUCUNE clé API. On lance la commande `claude -p`
//     déjà connectée au compte de l'utilisateur. Usage décompté de son abonnement.
//  2. « Clé API » (console.anthropic.com) : facturation à l'usage via le SDK officiel.
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const Anthropic = require('@anthropic-ai/sdk').default;
const { getLang } = require('../i18n');

const SYSTEM = {
  fr: `Tu es l'expert maintenance PC intégré à l'application « Nova Care ».
Tu reçois un résumé JSON déjà pré-analysé par un algorithme local (constats + données brutes réduites) d'un PC Windows.
Ta mission : confirmer, corriger ou compléter le diagnostic, trouver ce que l'algorithme a pu rater (corrélations, combinaisons de symptômes), et donner des solutions concrètes.
Règles :
- Réponds en français simple, pour un utilisateur non expert. Phrases courtes.
- Actions sûres et réversibles en priorité ; signale clairement les risques.
- Pour les logiciels/pilotes/pièces, cite la référence exacte adaptée AU MATÉRIEL fourni (marque GPU, type de RAM, carte mère, portable ou tour).
- "schema" = 2 à 6 étapes très courtes (3-6 mots) qui seront dessinées en diagramme.
- Ne répète pas les données brutes. 6 points maximum, triés par importance.
- Les valeurs "etat" et "gravite" restent celles de l'énumération (bon/moyen/critique, critique/attention/info).`,
  en: `You are the PC-maintenance expert built into the “Nova Care” app.
You receive a JSON summary of a Windows PC already pre-analysed by a local algorithm (findings + trimmed raw data).
Your job: confirm, correct or complete the diagnosis, find what the algorithm may have missed (correlations, combined symptoms), and give concrete fixes.
Rules:
- Answer in plain English for a non-expert. Short sentences.
- Safe, reversible actions first; clearly flag risks.
- For software/drivers/parts, name the exact reference suited TO THE GIVEN HARDWARE (GPU brand, RAM type, motherboard, laptop or desktop).
- "schema" = 2 to 6 very short steps (3-6 words) that will be drawn as a diagram.
- Do not repeat raw data. 6 points max, sorted by importance.
- Keep the enum values for "etat" and "gravite" exactly as listed (bon/moyen/critique, critique/attention/info).`,
};

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['resume', 'etat', 'points', 'conseil_final'],
  properties: {
    resume: { type: 'string' },
    etat: { type: 'string', enum: ['bon', 'moyen', 'critique'] },
    points: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['titre', 'gravite', 'cible', 'explication', 'etapes', 'schema'],
        properties: {
          titre: { type: 'string' },
          gravite: { type: 'string', enum: ['critique', 'attention', 'info'] },
          cible: { type: 'string' },
          explication: { type: 'string' },
          etapes: { type: 'array', items: { type: 'string' } },
          schema: { type: 'array', items: { type: 'string' } },
        },
      },
    },
    conseil_final: { type: 'string' },
  },
};

const PAGE_PROMPTS = {
  hardware: ['Analyse l’état des composants matériels (CPU, GPU, RAM, disques, températures, batterie) et les améliorations possibles.', 'Analyse the hardware components (CPU, GPU, RAM, drives, temperatures, battery) and possible upgrades.'],
  apps: ['Analyse les logiciels actifs (premier plan / arrière-plan / démarrage / services) : lesquels ralentissent, bloquent, font ventiler le PC, sont inutiles ou suspects.', 'Analyse the running software (foreground / background / startup / services): which ones slow down, freeze, make the fans spin, are useless or suspicious.'],
  updates: ['Analyse l’état des mises à jour (Windows, pilotes, logiciels) et priorise ce qu’il faut installer.', 'Analyse the update status (Windows, drivers, software) and prioritise what to install.'],
  security: ['Analyse la sécurité (antivirus, pare-feu, menaces, éléments suspects au démarrage ou en cours). Dis si un élément suspect est probablement légitime ou dangereux.', 'Analyse security (antivirus, firewall, threats, suspicious startup or running items). Say whether each suspicious item is probably legitimate or dangerous.'],
  crash: ['Analyse ce rapport de crash : cause racine la plus probable en croisant modules fautifs, codes d’exception, événements système proches dans le temps et matériel. Donne une procédure de réparation ordonnée.', 'Analyse this crash report: most likely root cause by cross-checking faulting modules, exception codes, nearby system events and hardware. Give an ordered repair procedure.'],
  profile: ['À partir du profil du PC, conseille les améliorations matérielles et logicielles pertinentes (pièces compatibles précises) et la compatibilité Windows 11.', 'From the PC profile, recommend relevant hardware and software upgrades (precise compatible parts) and Windows 11 compatibility.'],
  boost: ['Propose les optimisations de performance sûres pour ce PC.', 'Suggest safe performance optimisations for this PC.'],
  part: ['Vérifie UNIQUEMENT l’élément indiqué dans "element" (le reste n’est que du contexte). Dis s’il est à jour / en bon état, ses problèmes, et si un remplacement est utile : référence PRÉCISE et compatible (type, format, vitesse, capacité, connectique) ou logiciel/version exacte. Mets en gravité "info" ce qu’il vaut mieux NE PAS acheter.', 'Check ONLY the item given in "element" (the rest is context). Say whether it is up to date / healthy, its problems, and whether replacing it is useful: a PRECISE compatible reference (type, form factor, speed, capacity, connector) or exact software/version. Use severity "info" for what NOT to buy.'],
};

class ClaudeService {
  constructor(dataDir) {
    this.cacheFile = path.join(dataDir, 'claude-cache.json');
    this.settingsFile = path.join(dataDir, 'settings.json');
    this.cache = readJson(this.cacheFile, {});
    this.settings = readJson(this.settingsFile, { model: 'claude-opus-5-5', effort: 'low', provider: 'auto' });
    this.cliPath = undefined;
  }

  // ---------- Détection de Claude Code ----------
  findClaudeCli() {
    if (this.cliPath !== undefined) return this.cliPath;
    const cands = [];
    const where = name => { try { return execFileSync('where.exe', [name], { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).split(/\r?\n/).filter(Boolean); } catch { return []; } };
    cands.push(...where('claude.exe'));
    for (const cmd of where('claude.cmd')) cands.push(path.join(path.dirname(cmd), 'node_modules', '@anthropic-ai', 'claude-code', 'bin', 'claude.exe'));
    cands.push(path.join(os.homedir(), '.local', 'bin', 'claude.exe'));
    cands.push(path.join(process.env.LOCALAPPDATA || '', 'Programs', 'claude', 'claude.exe'));
    this.cliPath = cands.find(p => p && fs.existsSync(p)) || null;
    return this.cliPath;
  }

  provider(safeStorage) {
    const p = this.settings.provider || 'auto';
    if (p !== 'auto') return p;
    if (this.apiKey(safeStorage) || process.env.ANTHROPIC_API_KEY) return 'api';
    if (this.findClaudeCli()) return 'claude-code';
    return 'none';
  }

  getSettings(safeStorage) {
    return { model: this.settings.model, effort: this.settings.effort, provider: this.settings.provider || 'auto', active: this.provider(safeStorage),
      hasKey: !!this.apiKey(safeStorage) || !!process.env.ANTHROPIC_API_KEY, envKey: !!process.env.ANTHROPIC_API_KEY, cli: !!this.findClaudeCli() };
  }

  saveSettings(patch, safeStorage) {
    if (patch.apiKey !== undefined) {
      if (patch.apiKey) {
        if (!safeStorage.isEncryptionAvailable()) throw new Error('Encryption unavailable: use the ANTHROPIC_API_KEY environment variable.');
        this.settings.encKey = safeStorage.encryptString(patch.apiKey).toString('base64');
      } else delete this.settings.encKey;
    }
    for (const k of ['model', 'effort', 'provider', 'lang']) if (patch[k]) this.settings[k] = patch[k];
    if (patch.provider) this.cliPath = undefined;
    fs.writeFileSync(this.settingsFile, JSON.stringify(this.settings));
    return this.getSettings(safeStorage);
  }

  apiKey(safeStorage) {
    if (!this.settings.encKey) return null;
    try { return safeStorage.decryptString(Buffer.from(this.settings.encKey, 'base64')); } catch { return null; }
  }

  clearCache() { this.cache = {}; fs.writeFileSync(this.cacheFile, '{}'); }

  async analyze(page, payload, safeStorage, { force = false } = {}) {
    const lang = getLang();
    const body = JSON.stringify(compact(payload));
    const prov = this.provider(safeStorage);
    if (prov === 'none') throw new Error(lang === 'en'
      ? 'Claude is not set up: install Claude Code (Claude Pro subscription, no API key needed) or add an API key in Settings.'
      : 'Claude n’est pas configuré : installe Claude Code (abonnement Claude Pro, pas besoin de clé API) ou ajoute une clé API dans Paramètres.');
    const key = crypto.createHash('sha256').update([page, lang, this.settings.model, body].join('|')).digest('hex');
    const hit = this.cache[key];
    if (!force && hit && Date.now() - hit.at < 24 * 3600 * 1000) return { ...hit.result, cached: true };

    const prompt = `${PAGE_PROMPTS[page]?.[lang === 'en' ? 1 : 0] || ''}\n\n${lang === 'en' ? 'Data' : 'Données'} :\n${body}\n\n${lang === 'en' ? 'IMPORTANT: write every text field in English.' : 'IMPORTANT : écris tous les textes en français.'}`;
    const result = prov === 'claude-code' ? await this.viaClaudeCode(prompt, lang) : await this.viaApi(prompt, lang, safeStorage);
    result.provider = prov;
    this.cache[key] = { at: Date.now(), result };
    const keys = Object.keys(this.cache);
    if (keys.length > 50) for (const k of keys.sort((a, b) => this.cache[a].at - this.cache[b].at).slice(0, keys.length - 50)) delete this.cache[k];
    fs.writeFileSync(this.cacheFile, JSON.stringify(this.cache));
    return { ...result, cached: false };
  }

  // 1) Abonnement : Claude Code en mode non interactif, sans outils, sortie JSON validée par schéma
  viaClaudeCode(prompt, lang) {
    const exe = this.findClaudeCli();
    if (!exe) throw new Error(lang === 'en' ? 'Claude Code not found. Install it: npm install -g @anthropic-ai/claude-code, then run “claude” once to sign in.' : 'Claude Code introuvable. Installe-le : npm install -g @anthropic-ai/claude-code, puis lance « claude » une fois pour te connecter.');
    const args = ['-p', '--output-format', 'json', '--no-session-persistence', '--tools', '', '--model', this.settings.model,
      '--system-prompt', SYSTEM[lang], '--json-schema', JSON.stringify(SCHEMA)];
    return new Promise((resolve, reject) => {
      const child = spawn(exe, args, { windowsHide: true, cwd: os.tmpdir(), env: { ...process.env } });
      let out = '', err = '';
      const timer = setTimeout(() => { child.kill(); reject(new Error(lang === 'en' ? 'Claude Code took too long (3 min).' : 'Claude Code a mis trop de temps (3 min).')); }, 180000);
      child.stdout.on('data', d => (out += d));
      child.stderr.on('data', d => (err += d));
      child.on('error', e => { clearTimeout(timer); reject(e); });
      child.on('close', () => {
        clearTimeout(timer);
        let j;
        try { j = JSON.parse(out); } catch { return reject(new Error((err || out || 'Claude Code: empty answer').slice(0, 300))); }
        if (j.is_error) return reject(new Error(/login|auth|sign in|credential/i.test(j.result || '') ? (lang === 'en' ? 'Claude Code is not signed in: open a terminal and run “claude” once.' : 'Claude Code n’est pas connecté : ouvre un terminal et lance « claude » une fois.') : String(j.result || j.subtype).slice(0, 300)));
        let r = j.structured_output;
        if (!r) { try { r = JSON.parse(String(j.result).replace(/^```json|```$/g, '').trim()); } catch { return reject(new Error(lang === 'en' ? 'Unreadable answer from Claude.' : 'Réponse de Claude illisible.')); } }
        const u = j.usage || {};
        r.usage = { input: (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0), output: u.output_tokens || 0, cacheRead: u.cache_read_input_tokens || 0 };
        r.model = Object.keys(j.modelUsage || {})[0] || this.settings.model;
        resolve(r);
      });
      child.stdin.end(prompt);
    });
  }

  // 2) Clé API : SDK officiel, sortie structurée
  async viaApi(prompt, lang, safeStorage) {
    const apiKey = this.apiKey(safeStorage);
    const client = apiKey ? new Anthropic({ apiKey }) : new Anthropic();
    const request = {
      model: this.settings.model,
      max_tokens: 8000,
      system: [{ type: 'text', text: SYSTEM[lang], cache_control: { type: 'ephemeral' } }],
      output_config: { effort: this.settings.effort || 'low', format: { type: 'json_schema', schema: SCHEMA } },
      messages: [{ role: 'user', content: prompt }],
    };
    // Repli automatique côté serveur si le modèle refuse (modèles qui le supportent)
    const withFallback = /^claude-(opus-5|sonnet-5-5|fable)/.test(request.model);
    const response = withFallback
      ? await client.beta.messages.create({ ...request, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' })
      : await client.messages.create(request);
    if (response.stop_reason === 'refusal') throw new Error(lang === 'en' ? 'Claude declined this analysis.' : 'Claude a refusé cette analyse.');
    if (response.stop_reason === 'max_tokens') throw new Error(lang === 'en' ? 'Answer too long, try again.' : 'Réponse trop longue, réessaie.');
    const text = response.content.filter(b => b.type === 'text').map(b => b.text).join('');
    let result;
    try { result = JSON.parse(text); } catch { throw new Error(lang === 'en' ? 'Unreadable answer from Claude.' : 'Réponse de Claude illisible.'); }
    result.usage = { input: response.usage.input_tokens, output: response.usage.output_tokens, cacheRead: response.usage.cache_read_input_tokens || 0 };
    result.model = response.model;
    return result;
  }
}

// Réduction du volume envoyé : tronque les longues chaînes et les longues listes.
function compact(v, depth = 0) {
  if (Array.isArray(v)) return v.slice(0, depth === 0 ? 80 : 40).map(x => compact(x, depth + 1));
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) {
      if (x === null || x === undefined || x === '' || (Array.isArray(x) && !x.length)) continue;
      if (['pids', 'raw', 'PNPDeviceID', 'DisplayIcon', 'InstallLocation', 'titles', 'actions', 'id'].includes(k)) continue;
      o[k] = compact(x, depth + 1);
    }
    return o;
  }
  if (typeof v === 'string' && v.length > 220) return v.slice(0, 220) + '…';
  return v;
}

function readJson(file, def) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return def; } }

module.exports = { ClaudeService };
