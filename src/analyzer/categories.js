const { L } = require('../i18n');
// Catégorisation des logiciels (processus, démarrage, services) par nom et chemin.
const CATEGORIES = [
  { id: 'video', get label() { return L('Montage & création', 'Editing & creative'); }, color: '#ff5c8a',
    re: /premiere|afterfx|adobe media encoder|ame|resolve|fusion|vegas|obs(64|32)?$|obs-|handbrake|capcut|filmora|shotcut|kdenlive|blender|photoshop|lightroom|illustrator|audition|davinci|camtasia|ffmpeg|clipchamp|hitfilm|powerdirector|streamlabs/i },
  { id: 'games', get label() { return L('Jeux & launchers', 'Games & launchers'); }, color: '#ffb547',
    re: /steam|epicgames|battle\.net|riot|valorant|leagueclient|origin|eadesktop|ubisoft|upc|gog|xbox|gamebar|minecraft|fortnite|javaw|rockstar|bethesda|playnite/i },
  { id: 'browser', get label() { return L('Navigateurs', 'Browsers'); }, color: '#4dabff',
    re: /^(chrome|msedge|firefox|opera|opera_gx|brave|vivaldi|iexplore|arc)$|msedgewebview2/i },
  { id: 'comm', get label() { return L('Communication', 'Communication'); }, color: '#7c6cff',
    re: /discord|teams|ms-teams|slack|zoom|skype|whatsapp|telegram|signal|messenger|outlook|thunderbird/i },
  { id: 'dev', get label() { return L('Développement', 'Development'); }, color: '#2ee6a6',
    re: /^code$|devenv|node|python|pythonw|java$|idea64|pycharm|webstorm|rider|git|docker|wsl|vmmem|android studio|studio64|postman|unity|unrealeditor/i },
  { id: 'drivers', get label() { return L('Pilotes & matériel', 'Drivers & hardware'); }, color: '#00d4ff',
    re: /nvcontainer|nvidia|nvdisplay|nvsphelper|amd|radeon|atiesrxx|atieclxx|igfx|intel|realtek|rtk|logi|lghub|razer|synapse|icue|corsair|armoury|asus|msi|gigabyte|aorus|steelseries|nahimic|waves|dolby|ccleaner|hpprint|epson|canon|wacom|elan|synaptics/i },
  { id: 'security', get label() { return L('Sécurité', 'Security'); }, color: '#ff7a45',
    re: /msmpeng|nissrv|securityhealth|mpdefender|avast|avg|avira|kaspersky|avp|bitdefender|bdagent|norton|mcafee|eset|ekrn|malwarebytes|mbam|sophos|webroot|windefend/i },
  { id: 'cloud', get label() { return L('Cloud & synchro', 'Cloud & sync'); }, color: '#64d2ff',
    re: /onedrive|dropbox|googledrive|google drive|icloud|megasync|box|pcloud|nextcloud|syncthing/i },
  { id: 'media', get label() { return L('Musique & vidéo', 'Music & video'); }, color: '#c86bff',
    re: /spotify|vlc|itunes|deezer|mpc-hc|potplayer|foobar|wmplayer|netflix|plex/i },
  { id: 'office', get label() { return L('Bureautique', 'Office'); }, color: '#a3e635',
    re: /winword|excel|powerpnt|onenote|acrobat|acrord32|foxit|libreoffice|soffice|notion|obsidian|notepad/i },
  { id: 'system', get label() { return L('Système Windows', 'Windows system'); }, color: '#8a93a6',
    re: /^(svchost|csrss|wininit|winlogon|services|lsass|smss|dwm|explorer|runtimebroker|searchhost|searchindexer|searchapp|startmenuexperiencehost|shellexperiencehost|sihost|taskhostw|ctfmon|fontdrvhost|conhost|dllhost|spoolsv|audiodg|wudfhost|registry|memory compression|system|secure system|lsaiso|textinputhost|applicationframehost|systemsettings|backgroundtaskhost|smartscreen|wmiprvse|msiexec|trustedinstaller|tiworker|usocoreworker|mousocoreworker|wuauclt|compattelrunner|sgrmbroker|dashost|lockapp|widgets|phoneexperiencehost|gamebarpresencewriter|crossdeviceresume|useroobebroker|cmd|powershell|wermgr|werfault|taskmgr|mpcmdrun)$/i },
];

const OTHER = { id: 'other', get label() { return L('Autres logiciels', 'Other software'); }, color: '#b0b8c8' };

function categorize(item) {
  const name = (item.name || '').replace(/\.exe$/i, '');
  const path = (item.path || '').toLowerCase();
  for (const c of CATEGORIES) {
    if (c.re.test(name)) return c.id;
  }
  if (path.includes('\\windows\\')) return 'system';
  for (const c of CATEGORIES) {
    if (c.id !== 'system' && c.re.test(path.split('\\').pop() || '')) return c.id;
  }
  return OTHER.id;
}

const CATEGORY_META = () => Object.fromEntries([...CATEGORIES, OTHER].map(c => [c.id, { label: c.label, color: c.color }]));

module.exports = { categorize, CATEGORY_META };
