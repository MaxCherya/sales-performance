# Sales Performance Dashboard

Localhost dashboard showing live RingCentral call activity for your sales team.

There are **two ways** to run this:

- **As an end user** (e.g. your boss) — receive a packaged folder, double-click a launcher. No installs.
- **As a developer** — clone the repo, install Node + dependencies, run from source.

---

## For end users (no installs needed)

### Windows — recommended: the installer

You receive a single `SalesDashboard-Setup.exe` (~27 MB).

1. Double-click `SalesDashboard-Setup.exe`.
2. Click through the wizard (Next → Next → Install). Default install location: `%LOCALAPPDATA%\SalesDashboard` — no admin rights needed.
3. On the final screen, leave **"Launch Sales Dashboard now"** checked → Finish.
4. Your browser opens to the dashboard automatically.

**After install you have:**
- A **"Sales Dashboard"** shortcut on your Desktop.
- A **"Sales Dashboard"** entry in the Start Menu.
- Bookmark `http://localhost:8765` in your browser for one-click access while it's running.

**To start it later:** double-click the Desktop shortcut.
**To stop:** close the small console window the launcher opened.

**Re-running the installer is safe** — it preserves your `.env` (credentials) and `groups.json` (saved groups). Use that to apply updates: just run the new `SalesDashboard-Setup.exe`.

**To uninstall:** Settings → Apps & Features → Sales Dashboard → Uninstall. (You'll be asked whether to also delete your saved credentials/groups.)

**First-launch warning:** Windows SmartScreen may show "Windows protected your PC" because the installer isn't code-signed. Click **More info → Run anyway** — once.

### macOS / Linux — folder bundle

You receive a folder named `SalesDashboard-macos-arm64/`, `SalesDashboard-macos-x64/`, or `SalesDashboard-linux/`. Inside it:

| File | What it is |
|---|---|
| `Start Dashboard.command` (macOS) / `start.sh` (Linux) | The launcher — **double-click this**. |
| `dashboard` | The dashboard server. Don't delete or move. |
| `web/` | The web UI files. Don't delete. |
| `.env` | Your RingCentral credentials. **Keep private.** |
| `groups.json` | Saved rep groups (auto-created on first save). |
| `README.txt` | Short reminder of how to start/stop. |

**To start:** double-click the launcher. Browser opens to `http://localhost:8765`.
**To stop:** close the terminal window the launcher opened.

**First time on macOS** — Apple Gatekeeper may say "cannot be opened because it's from an unidentified developer." Right-click the launcher → **Open** → confirm. Only needed once per file.

**Updates:** drop the new folder on top of the old one. Your `.env` and `groups.json` are preserved (the launcher will not overwrite them on macOS/Linux folder builds — but to be safe, copy them aside first if you customized them).

---

## For developers

### Requirements

- [Node.js 20 or newer](https://nodejs.org) — check: `node --version`
- A RingCentral developer app with **JWT credentials** (Client ID, Client Secret, JWT)
- For packaging end-user binaries: [Bun](https://bun.sh) — install with `curl -fsSL https://bun.sh/install | bash`

### First-time setup

1. Clone:
   ```
   git clone https://github.com/MaxCherya/sales-performance.git
   cd sales-performance
   ```

2. Create `.env` from the template:
   ```
   cp .env.example .env
   ```

3. Edit `.env` and fill in your RingCentral credentials:
   ```
   RC_CLIENT_ID=your_client_id_here
   RC_CLIENT_SECRET=your_client_secret_here
   RC_JWT=your_long_jwt_token_here
   RC_SERVER=https://platform.ringcentral.com
   PORT=8765
   POLL_INTERVAL_MS=60000
   ```

4. Install + build:
   ```
   ./setup.command       # macOS
   npm install && npm run build   # any platform
   ```

### Running from source

**macOS:** double-click `start.command`.

**Any platform:**
```
npm run start            # production build
npm run dev              # hot reload (Vite + tsx)
```

The dashboard opens at `http://localhost:8765`.

### Using groups (filtering reps)

In the UI: click leaderboard rows → green `[+ Save selection as group]` button appears in the Groups bar → enter a name. Group saves to `groups.json` instantly. Click the chip later to re-apply the selection.

To version the file across machines/branches:
```
git add groups.json
git commit -m "Update Sales group"
git push
```

### Updating to a newer version

```
git pull
./setup.command          # only if package.json or code changed
```

Restart with `start.command` or `npm run start`.

---

## Building distributables

The build outputs go to `dist-package/`. **For the boss on Windows, the deliverable is `SalesDashboard-Setup.exe` — a single-file installer.**

### Prerequisites for packaging

- **Bun**: `curl -fsSL https://bun.sh/install | bash` (compiles the standalone binaries — cross-compiles to all platforms from any host)
- **NSIS** (Windows installer only): `brew install makensis` on macOS, `sudo apt install nsis` on Debian/Ubuntu

### Commands

```
npm run installer         # builds Windows binary + SalesDashboard-Setup.exe — give this to your boss
npm run package:windows   # same as installer (alias)
npm run package:mac       # macOS arm64 + Intel folders
npm run package:linux     # Linux x64 folder
npm run package:all       # everything (all four binaries + Windows installer)
```

### Output structure

```
dist-package/
├── SalesDashboard-Setup.exe    27 MB  ← single-file installer for Windows (give this to boss)
├── windows/                   114 MB  ← raw Windows folder (alternative to installer)
├── macos-arm64/                62 MB
├── macos-x64/                  67 MB
└── linux/                      99 MB
```

The Windows installer is **dramatically smaller** than the raw folder (27 MB vs 114 MB) because NSIS uses LZMA compression on the bundled files.

### Sending it to the boss

```
# Build the installer
npm run installer

# It's at dist-package/SalesDashboard-Setup.exe — send via Dropbox, WeTransfer, email, etc.
```

He runs it once, gets a Desktop shortcut, and uses it daily. **Nothing else to install on his machine** — no Node, no Bun, no anything.

### --no-env flag (sanitized package)

By default your `.env` (with credentials) ships inside the package — fine for an internal trusted user. For a generic package the recipient fills in themselves:
```
npm run installer -- --no-env
```
The bundled `.env` becomes `.env.example` instead.

### What the installer does

`scripts/installer.nsi` (NSIS template):
- Installs to `%LOCALAPPDATA%\SalesDashboard` (no admin needed).
- Creates Desktop + Start Menu shortcuts pointing to `Start Dashboard.bat`.
- Registers in **Programs & Features** so the boss can uninstall cleanly.
- **Preserves user data on re-install** — `.env` and `groups.json` are not overwritten if they already exist. You can safely re-run the installer to apply updates.
- On uninstall, asks whether to also delete `.env` and `groups.json`.

### What the package script does

`scripts/package.ts`:
1. Builds the React app to `web/dist/`.
2. For each target, runs Bun's `--compile` to bake `server/index.ts` + all dependencies into a single executable.
3. Copies `web/dist/` next to the binary as `web/`.
4. Copies your `.env` (or `.env.example` with `--no-env`).
5. Copies `groups.json` as a default (preserves user data on Windows installs via NSIS).
6. Generates the platform-specific launcher (`Start Dashboard.bat` / `.command` / `start.sh`).
7. Writes a short user-facing `README.txt`.
8. **For Windows only:** invokes `makensis` to package everything into `SalesDashboard-Setup.exe`.

### Cross-platform notes

- Bun cross-compiles all four targets from any host machine — you can build the Windows `.exe` from your Mac.
- The launchers handle "already running" cases — double-clicking again just opens the browser instead of erroring.
- macOS folder builds: `xattr -dr com.apple.quarantine dist-package/macos-arm64/` before sending skips the Gatekeeper warning.

---

## Troubleshooting (developer)

| Symptom | Fix |
|---|---|
| `start.command` opens then closes immediately | `.env` is missing or empty. |
| Connection dot is **red**, "Auth failed" | JWT in `.env` has expired or been rotated. Generate a new one in the RC developer console. |
| Connection dot is **red**, errors counting up | RingCentral unreachable or rate-limited. Look at terminal `[poll]` lines for details. |
| `Error: listen EADDRINUSE :::8765` | Old server still running: `kill $(lsof -ti :8765)` then start again. |
| Dashboard shows old data after refresh | Browser cached the bundle. Hard reload (Shift+R) or open private window. |
| `bun: command not found` when packaging | Install Bun: `curl -fsSL https://bun.sh/install | bash`, then `exec $SHELL` to refresh PATH. |
| Want to see raw API output | Visit `/api/health` and `/api/stats?range=today` while the server is running. |

---

## Repo layout

```
.
├── server/                Express + RingCentral client
├── web/                   React + Tailwind v4 + TanStack Query frontend
├── scripts/package.ts     Cross-platform binary builder
├── groups.json            Saved rep groups (committed, branch-tracked)
├── start.command          Dev launcher (macOS)
├── setup.command          One-time install + build (macOS)
├── .env                   Secrets — gitignored
└── dist-package/          Output of npm run package — gitignored
```

## Security notes

- `.env` and `rc-credentials.json` are gitignored. Verify with `git status` before committing — they should never appear in tracked files.
- The JWT in `.env` is long-lived; treat it like a password. If it leaks, revoke it in the RingCentral developer console.
- The server only binds to `localhost`. It is not reachable from other machines on your network.
- Packaged builds embed your `.env` by default. If sharing publicly or with untrusted recipients, build with `--no-env` and have them fill it in.
