# 🛡️ Nova Care — prends soin de ton PC

**Nova Care** est une application Windows pour **comprendre, réparer et améliorer son PC** sans se perdre.
Elle analyse le matériel, les logiciels, les mises à jour, la sécurité et les crashs, puis explique chaque problème avec un **tuto simple + un schéma**.
Claude (l'IA d'Anthropic) peut ensuite vérifier une page ou une pièce précise — **sans clé API si tu as un abonnement Claude**.

🇬🇧 *English version below — the app itself is available in French and English (flag button in the menu).*

---

## ✨ Fonctionnalités

| Menu | Ce que ça fait |
|---|---|
| **Tableau de bord** | Score santé, analyse complète en un clic, priorités à traiter, bouton *Exporter le bilan* |
| **Archives** | Toutes les analyses gardées (avis de Claude, rapports de crash, bilans) : recherche, filtres, page dédiée par analyse, évolution du score entre deux bilans, export, suppression |
| **Composants** | Processeur, carte(s) graphique(s), RAM, disques, carte mère, batterie, **températures** (processeur/carte mère sans droits admin, carte NVIDIA via nvidia-smi, disques en admin), avec *Mesurer maintenant* et *Suivi en direct* (pratique pendant un export vidéo) |
| **Alerte après un crash** (Paramètres) | Notification Windows après un écran bleu, un redémarrage brutal ou un plantage de logiciel, même Nova Care fermé, dans la dernière langue choisie. Un clic ouvre le diagnostic des crashs. Repose sur une tâche planifiée visible « Nova Care › Alerte crash », activée/retirée d'un bouton |
| **Applications actives** | Premier plan / arrière-plan / démarrage / services, filtres par catégorie, « problèmes uniquement », bouton *Terminer* |
| **Mises à jour** | Version de Windows et fin de support, Windows Update en direct, logiciels (winget), pilotes anciens |
| **Bouclier antivirus** | Analyse rapide / complète / dossier avec Microsoft Defender, protection, programmes suspects, **menaces qui reviennent** et leur source cachée (tâches planifiées, raccourcis, registre) avec bouton *Supprimer* |
| **Diagnostic des crashs** | Choisis « l'ordinateur » ou un logiciel → causes classées en %, preuves, tutos, réparations (idéal pour les crashs d'export vidéo). Noms de logiciels lisibles (« Recherche Windows » au lieu de `Microsoft.Windows.Search_…`) |
| **Écrans bleus en détail** (dans « L'ordinateur lui-même ») | Chaque écran bleu avec son code et ses 4 paramètres traduits en clair (même sans fichier .dmp, grâce au journal Kernel-Power), repérage des pannes qui reviennent au même endroit, raisons pour lesquelles Windows n'écrit pas les .dmp, lecture des fichiers .dmp (en administrateur) et **analyse précise avec WinDbg** (nom exact du pilote fautif) si l'outil gratuit de Microsoft est installé (tuto fourni, rien n'est installé automatiquement) |
| **Profil & évolutions** | Carte d'identité du PC, compatibilité Windows 11, **pièces compatibles**, logiciels officiels adaptés à ton matériel |
| **Inspecteur** (dans Profil) | **Schéma animé de ton PC ouvert** (portable ou tour, dessiné selon TA config) : clique une pièce → vérification, pièce précise à acheter, conseils « + à ajouter / ✕ inutile » |
| **Boost** | Mode d'alimentation, fichiers temporaires, démarrage, logiciels gourmands |
| **Paramètres** | Langue, accès à Claude, cache, archivage automatique des analyses de Claude, mode administrateur |

**Premier lancement :** un écran d'accueil explique les 3 étapes (analyse complète → priorités et tutos → avis de Claude). On peut le revoir dans *Paramètres → Aide*.

**Reprendre la dernière analyse :** les résultats (composants, mises à jour, sécurité, profil) sont enregistrés automatiquement. Au lancement suivant, le bouton *Reprendre la dernière analyse* les réaffiche sans rien relancer, avec la date de l'analyse. Les applications actives sont toujours relues en direct.

**Exporter une analyse :** le bouton *Exporter* (sur l'avis de Claude, le rapport de crash ou le bilan) ouvre une petite fenêtre : **Page Archives** (gardée dans Nova Care, relue sans repayer de tokens), **Dans un dossier** (PDF, page web ou texte, par défaut dans `Documents\Nova Care`), ou les deux.

---

## 📦 Version à partager (installateur .exe)

- Installateur : `dist\Nova-Care-Setup-0.1.0.exe` (Windows 10/11 64 bits, aucun droit administrateur nécessaire). Il crée les raccourcis Bureau et menu Démarrer avec le logo.
- Pour le recréer après une modification : `npm run dist`.
- L'installateur n'est pas signé numériquement : au premier lancement, Windows SmartScreen affiche « Windows a protégé votre ordinateur » → *Informations complémentaires* → *Exécuter quand même*.
- Aucune donnée personnelle n'est incluse : les réglages, archives et la clé API éventuelle de chaque utilisateur sont créés sur SON PC, dans `%APPDATA%\Nova Care`.

## 📥 Installation depuis le code source (5 minutes)

> ⚠️ **Windows 10 ou 11 uniquement.** L'application lit les informations propres à Windows.

### 1. Installer Node.js (une seule fois)
Télécharge la version **LTS** sur [nodejs.org](https://nodejs.org) et installe-la (options par défaut).

### 2. Récupérer Nova Care
- **Sans Git** : sur GitHub, bouton vert **Code → Download ZIP**, puis extrais le dossier.
- **Avec Git** :
  ```powershell
  git clone <adresse-du-dépôt>
  ```

### 3. Lancer
**Double-clique sur `Lancer Nova Care.bat`.**
Au premier lancement, il installe automatiquement ce qu'il faut (1-2 min), puis l'application s'ouvre.

<details>
<summary>Méthode manuelle (terminal)</summary>

```powershell
cd chemin\vers\nova-care
npm install
npm start
```
</details>

**Raccourci sur le Bureau** : clic droit sur `Lancer Nova Care.bat` → *Envoyer vers* → *Bureau (créer un raccourci)*.

---

## 🤖 Utiliser Claude (optionnel)

Toutes les analyses de base sont faites par un **algorithme local, gratuit**. Claude n'intervient que si tu cliques **« Vérifier avec Claude »**.

### Option 1 — Abonnement Claude : **pas besoin de clé API** ✅
Si tu as **Claude Pro (~20 €/mois)** ou **Max**, Claude Code est inclus. Nova Care l'utilise directement :

```powershell
npm install -g @anthropic-ai/claude-code
claude
```
La commande `claude` ouvre une connexion à ton compte : connecte-toi **une fois**, puis ferme-la. C'est tout.
L'usage est décompté des limites de ton abonnement (pas de facture en plus).

### Option 2 — Clé API (paiement à l'usage)
Crée une clé sur [console.anthropic.com](https://console.anthropic.com), puis colle-la dans **Paramètres** (elle est chiffrée par Windows), ou définis la variable d'environnement `ANTHROPIC_API_KEY`.

Dans **Paramètres → Utiliser**, choisis *Automatique*, *Claude Code (abonnement)* ou *Clé API*.

### Économie de tokens
- Claude reçoit un **résumé compact** déjà analysé, jamais tes données brutes.
- Chaque résultat est **mis en cache 24 h** : recliquer ne coûte rien.
- Dans l'inspecteur, Claude vérifie **une seule pièce** à la fois.

---

## 📌 Bon à savoir

- **Confidentialité** : rien n'est envoyé sur Internet, sauf quand tu cliques « Vérifier avec Claude » (résumé envoyé à Anthropic) ou un lien (ouvert dans ton navigateur). Ta clé API, tes réglages et le cache sont stockés dans `%APPDATA%\Nova Care`, **jamais dans le dossier du projet**.
- **Mode administrateur** : certaines infos (TPM, températures, santé SMART détaillée) ne sont lisibles qu'en admin. Bouton *Passer admin* en bas du menu.
- **Températures** : beaucoup de PC ne les donnent pas à Windows. L'app conseille alors HWiNFO (gratuit).
- **Antivirus** : l'analyse utilise **Microsoft Defender**. S'il est désactivé (ou remplacé par un autre antivirus), l'app te le signale.
- **Mises à jour de logiciels** : nécessitent **winget** (« App Installer » du Microsoft Store, déjà présent sur la plupart des PC récents).
- **Actions sur le système** : toujours avec confirmation, limitées à une liste sûre (ouvrir les Paramètres Windows, SFC/DISM/chkdsk en fenêtre admin, winget, fermer un logiciel, nettoyer les fichiers temporaires de plus de 24 h, supprimer un élément de démarrage **re-vérifié comme malveillant** ou une ligne de démarrage dont le programme n'existe plus). Ce qui est supprimé est d'abord copié dans `%APPDATA%\Nova Care\quarantaine`.
- **« Menace traitée » qui revient ?** Defender bloque le virus mais pas forcément ce qui le relance. Nova Care cherche cette source (tâche planifiée déguisée, raccourci, registre) dans *Bouclier antivirus → Programmes qui se relancent seuls*.
- **Démarrage** : un logiciel désactivé reste listé (Windows garde sa ligne) avec l'état *Désactivé* ; un logiciel désinstallé apparaît *Introuvable* et peut être nettoyé.
- **Liens « Google »** : ils ouvrent une recherche Google. Le résumé IA affiché en haut vient de Google, pas de Nova Care.
- **Écran noir au lancement** (vieille carte graphique) : lance avec `set NOVA_NO_GPU=1` puis `npm start`.
- **Limites connues** : testé principalement sur un portable Intel + NVIDIA (Windows 10, français). Les tours, cartes AMD, SSD NVMe et Windows en anglais sont gérés mais moins testés : n'hésite pas à ouvrir une *issue* avec une capture.

---

## 🗂️ Structure du projet

```
Lancer Nova Care.bat     lanceur (double-clic)
main.js                  fenêtre + communication + actions (liste blanche)
preload.js               pont sécurisé entre l'interface et Windows
src/collectors/          lecture de Windows (PowerShell/WMI, journaux, Defender, winget)
src/analyzer/            règles, catégories, diagnostic de crash, tutos, inspecteur
src/ai/claude.js         Claude (abonnement Claude Code ou clé API) + cache
src/i18n.js              langue FR / EN
renderer/                interface (HTML/CSS/JS, schéma SVG animé)
Nova Care.lnk            raccourci avec le logo (créé/mis à jour au lancement) : double-clic pour ouvrir, à copier sur le Bureau si tu veux
build/icon.ico, icon.png logo rond fond blanc (fenêtre, barre des tâches, raccourcis, notifications) — source : img/logo-final.png
renderer/archive.js      export (Archives / dossier : PDF, HTML, texte) + page Archives
renderer/welcome.js      écran d'accueil + reprise de la dernière analyse
renderer/bsod-ui.js      panneau « Écrans bleus en détail »
src/collectors/dumps.js  réglages des .dmp, échecs d'écriture, en-têtes .dmp, WinDbg (cdb)
src/analyzer/bsod.js     codes d'arrêt + paramètres expliqués, pilotes connus, pannes répétées
```

---

## 🇬🇧 English

**Nova Care** is a Windows app to **understand, fix and upgrade your PC**. It checks hardware, running software, updates, security and crashes, and explains each issue with a **simple tutorial + diagram**. Switch language with the 🇬🇧/🇫🇷 flag at the top of the menu.

**Install**: Windows 10/11 only → install [Node.js LTS](https://nodejs.org) → download this repo (Code → Download ZIP) → double-click **`Lancer Nova Care.bat`** (first launch installs dependencies automatically). Manual: `npm install` then `npm start`.

**Claude (optional)**: the local algorithm does all base checks for free. For “Check with Claude”:
- **Claude subscription (Pro ~$20/month or Max) — no API key needed**: `npm install -g @anthropic-ai/claude-code`, run `claude` once to sign in. Usage counts toward your plan limits.
- **Or an API key** from console.anthropic.com, pasted in Settings (encrypted by Windows) or set as `ANTHROPIC_API_KEY`.

**Good to know**: nothing leaves your PC except when you click “Check with Claude” (compact summary sent to Anthropic). Settings/cache live in `%APPDATA%\Nova Care`, never in the project folder. Some data (TPM, temperatures, SMART) needs admin mode. Virus scans use Microsoft Defender. App updates need winget. All system actions ask for confirmation and are allow-listed; anything removed is first copied to `%APPDATA%\Nova Care\quarantaine`. A “handled” threat that keeps coming back means something relaunches it: the Antivirus page lists **programs that relaunch themselves** (disguised scheduled tasks, shortcuts, registry) with a *Remove* button. In *Running apps → Startup*, disabled apps stay listed as *Disabled*, uninstalled ones show as *Not found* and can be cleaned up.
