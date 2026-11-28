# 🛡️ Nova Care — Take Care of Your PC

**Nova Care** is a Windows application that helps you **understand, repair, and improve your PC** without unnecessary complexity.
It analyzes your hardware, software, updates, security, and crashes, then explains every issue with a **simple guide and diagram**.
Claude (Anthropic's AI) can also check a selected page or component — **no API key is required if you have a Claude subscription**.

The app is available in both French and English. Use the language button in the menu to switch languages.

---

## ✨ Features

| Menu | What it does |
|---|---|
| **Dashboard** | Health score, one-click full analysis, prioritized actions, and *Export report* button |
| **Archives** | Keeps every analysis (Claude reviews, crash reports, and summaries): search, filters, dedicated analysis pages, health-score comparisons, export, and deletion |
| **Components** | Processor, graphics card(s), RAM, disks, motherboard, battery, and temperatures (CPU/motherboard without administrator rights, NVIDIA GPUs through `nvidia-smi`, disks with administrator rights) |
| **Crash Notification** (Settings) | Sends a Windows notification after a blue screen, unexpected restart, or application crash, even when Nova Care is closed, using the last selected language |
| **Running Applications** | Foreground/background/startup/services, category filters, *Problems only* view, and *End task* button |
| **Updates** | Windows version and support end date, live Windows Update status, software via Winget, and outdated drivers |
| **Antivirus Shield** | Quick/full/folder scan with Microsoft Defender, protection status, suspicious programs, recurring threats, and hidden threat sources (scheduled tasks, shortcuts, registry, startup folders) |
| **Crash Diagnostics** | Choose *computer* or *application* to see ranked causes with percentages, evidence, guides, and repairs — suitable for video-export crashes. Software names are shown in readable form |
| **Detailed Blue Screens** (under *The Computer*) | Every blue screen with its code and four parameters translated into plain language, including without a `.dmp` file using the Kernel-Power log |
| **Profile & History** | PC identification, Windows 11 compatibility, compatible components, and official software matched to your hardware |
| **Inspector** (under Profile) | **Animated diagram of your open PC** (laptop or desktop, drawn for your specific configuration): select a component to check it, find the exact replacement to buy, and get upgrade advice |
| **Boost** | Power mode, temporary files, startup programs, and resource-intensive applications |
| **Settings** | Language, Claude access, cache, automatic Claude-analysis archiving, and administrator mode |

**First launch:** A welcome screen explains the three steps (full analysis → priorities and guides → Claude review). It can be reopened from *Settings → Help*.

**Resume the latest analysis:** Results for components, updates, security, and profile are saved automatically. After the next launch, use *Resume latest analysis* to restore them.

**Export an analysis:** The *Export* button (on a Claude review, crash report, or summary) opens a small window with these destinations:
- **Archives page** — kept in Nova Care for viewing later without repaying
- **PDF** — print-ready report
- **HTML** — report that can be opened in a browser
- **Text** — compact plain-text export

---

## 📦 Shared Version (EXE Installer)

- Installer: `dist\Nova-Care-Setup-0.1.0.exe` (Windows 10/11, 64-bit; no administrator rights required). It creates Desktop and Start Menu shortcuts with the Nova Care logo.
- Rebuild after a change: `npm run dist`.
- The installer is not digitally signed. On first launch, Windows SmartScreen may display **“Windows protected your PC”**. Click **More info** → **Run anyway**.
- No personal data is included. Each user's settings, archives, and optional API key are stored on that user's PC in `%APPDATA%\Nova Care`.

## 📥 Installation from Source (5 Minutes)

> ⚠️ **Windows 10 or 11 only.** The application reads Windows-specific system information.

### 1. Install Node.js

Download the **LTS** version from [nodejs.org](https://nodejs.org) and install it with the default options.

### 2. Get Nova Care

- **Without Git:** On GitHub, click **Code → Download ZIP**, then extract the folder.
- **With Git:**

  ```powershell
  git clone <repository-address>
  ```

### 3. Launch

**Double-click `Lancer Nova Care.bat`.**

On the first launch, it automatically installs everything that is required (1–2 minutes), then opens the application.

<details>
<summary>Manual method (terminal)</summary>

```powershell
cd path\to\nova-care
npm install
npm start
```

</details>

**Desktop shortcut:** Right-click `Lancer Nova Care.bat`, then select *Send to* → *Desktop (create shortcut)*.

---

## 🤖 Using Claude (Optional)

All basic analysis is performed by a **free, local algorithm**. Claude is only used after you click **“Check with Claude”**.

### Option 1 — Claude Subscription: **No API Key Needed** ✅

If you have **Claude Pro (~$20/month)** or **Max**, Claude Code is included. Nova Care can use it directly:

```powershell
npm install -g @anthropic-ai/claude-code
claude
```

The `claude` command opens a connection to your account. Sign in once, then close it. Your usage is deducted from your subscription limits; there is no additional invoice.

### Option 2 — API Key (Pay-as-you-go)

Create a key at [console.anthropic.com](https://console.anthropic.com), then paste it into **Settings** (it is encrypted by Windows), or set the `ANTHROPIC_API_KEY` environment variable.

In **Settings → Usage**, choose *Automatic*, *Claude Code (subscription)*, or *API Key*.

### Token Savings

- Claude receives a **compact, already-analyzed summary**, never your raw data.
- Each result is **cached for 24 hours**, so reopening it does not create extra usage.
- The Inspector asks Claude to check **only one component at a time**.

---

## 📌 Good to Know

- **Privacy:** Nothing is sent over the internet except when you click *Check with Claude* (a summary is sent to Anthropic) or open a link in your browser. Your API key and personal settings remain on your PC.
- **Administrator mode:** Some information (TPM, temperatures, and detailed SMART health) is only readable with administrator rights. Use *Switch to administrator* at the bottom of the menu.
- **Temperatures:** Many PCs do not expose temperatures to Windows. The app will recommend HWiNFO (free) when needed.
- **Antivirus:** The analysis uses **Microsoft Defender**. If Defender is disabled or replaced by another antivirus, the app reports it.
- **Software updates:** Require **Winget** (App Installer from the Microsoft Store, already present on most recent PCs).
- **System actions:** These always require confirmation and are limited to a safe allowlist (open Windows Settings, run SFC/DISM/chkdsk in an administrator window, run Winget, end an application, or perform safe cleanup).
- **A handled threat keeps coming back:** Defender may block the virus but not the process that restarts it. Nova Care searches for the hidden source (a disguised scheduled task, shortcut, or registry entry) under *Security*.
- **Startup:** A disabled application remains listed because Windows retains its entry, with status *Disabled*. An uninstalled application appears as *Not found* and can be cleaned up.
- **Google links:** These open a Google search. The AI summary shown at the top is generated from Google results, not by Nova Care.
- **Black screen at startup** (older graphics card): run with `set NOVA_NO_GPU=1`, then use `npm start`.
- **Known limitations:** Primarily tested on an Intel + NVIDIA laptop (Windows 10, French). Desktop PCs, AMD graphics cards, NVMe SSDs, and English-language Windows are supported but less thoroughly tested; reports and issues are welcome.

---

## 🗂️ Project Structure

```
Lancer Nova Care.bat     Windows launcher (double-click)
main.js                  Main window, communication, and allowlisted actions
preload.js               Secure bridge between the interface and Windows
src/collectors/          Windows data collection (PowerShell/WMI, logs, Defender, Winget)
src/analyzer/            Rules, categories, crash diagnostics, guides, and Inspector
src/ai/claude.js         Claude integration (subscription or API key) and cache
src/i18n.js              French/English language support
renderer/                Interface (HTML/CSS/JavaScript, animated SVG diagram)
Nova Care.lnk            Shortcut with logo (created or updated at launch); copy it to the Desktop if needed
build/icon.ico, icon.png Round white-background logo (window, taskbar, shortcuts, notifications) — source: img/logo-final.png
renderer/archive.js      Export (Archives/folder: PDF, HTML, text) and Archives page
renderer/welcome.js      Welcome screen and latest-analysis recovery
renderer/bsod-ui.js      Detailed blue-screen panel
src/collectors/dumps.js  `.dmp` settings, write failures, headers, and WinDbg (cdb)
src/analyzer/bsod.js     Stop codes, parameter explanations, known drivers, and recurring failures
```

---

## 💛 Support Nova Care

If Nova Care helps you and you would like to support its development, you can make a donation on Ko-fi:

**[☕ Make a donation on Ko-fi](https://ko-fi.com/yaybeat)**
