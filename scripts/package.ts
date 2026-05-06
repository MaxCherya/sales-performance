import { spawnSync } from "node:child_process";
import { promises as fs, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");
const distPackage = path.join(repoRoot, "dist-package");

interface Target {
  id: string;
  bunTarget: string;
  binaryName: string;
  launcherFile: string;
  launcherContent: string;
  isWindows: boolean;
}

const macLauncher = `#!/bin/bash
# Sales Performance Dashboard launcher
cd "$(dirname "$0")"

PORT="$(grep -E '^PORT=' .env 2>/dev/null | cut -d= -f2 | tr -d '\\r' | head -n1)"
PORT="\${PORT:-8765}"

if lsof -i :$PORT >/dev/null 2>&1; then
  echo "Dashboard already running. Opening browser..."
  open "http://localhost:$PORT"
  exit 0
fi

echo "Starting dashboard on port $PORT..."
(sleep 2 && open "http://localhost:$PORT") &
exec ./dashboard
`;

const linuxLauncher = `#!/bin/bash
# Sales Performance Dashboard launcher
cd "$(dirname "$0")"

PORT="$(grep -E '^PORT=' .env 2>/dev/null | cut -d= -f2 | tr -d '\\r' | head -n1)"
PORT="\${PORT:-8765}"

if (ss -tln 2>/dev/null | grep -q ":$PORT ") || lsof -i :$PORT >/dev/null 2>&1; then
  echo "Dashboard already running. Opening browser..."
  xdg-open "http://localhost:$PORT" 2>/dev/null || true
  exit 0
fi

echo "Starting dashboard on port $PORT..."
(sleep 2 && xdg-open "http://localhost:$PORT" 2>/dev/null) &
exec ./dashboard
`;

const windowsLauncher = `@echo off
REM Sales Performance Dashboard launcher
cd /d "%~dp0"

set "PORT=8765"
if exist .env (
  for /f "usebackq tokens=2 delims==" %%a in (\`findstr /b "PORT=" .env\`) do set "PORT=%%a"
)

netstat -ano | findstr ":%PORT% " | findstr "LISTENING" >nul
if not errorlevel 1 (
  echo Dashboard already running. Opening browser...
  start "" "http://localhost:%PORT%"
  exit /b 0
)

echo Starting dashboard on port %PORT%...
echo Close this window to stop the dashboard.
echo.
start "" "http://localhost:%PORT%"
dashboard.exe
`;

const targets: Record<string, Target> = {
  "macos-arm64": {
    id: "macos-arm64",
    bunTarget: "bun-darwin-arm64",
    binaryName: "dashboard",
    launcherFile: "Start Dashboard.command",
    launcherContent: macLauncher,
    isWindows: false,
  },
  "macos-x64": {
    id: "macos-x64",
    bunTarget: "bun-darwin-x64",
    binaryName: "dashboard",
    launcherFile: "Start Dashboard.command",
    launcherContent: macLauncher,
    isWindows: false,
  },
  windows: {
    id: "windows",
    bunTarget: "bun-windows-x64",
    binaryName: "dashboard.exe",
    launcherFile: "Start Dashboard.bat",
    launcherContent: windowsLauncher,
    isWindows: true,
  },
  linux: {
    id: "linux",
    bunTarget: "bun-linux-x64",
    binaryName: "dashboard",
    launcherFile: "start.sh",
    launcherContent: linuxLauncher,
    isWindows: false,
  },
};

function readmeFor(target: Target): string {
  const launcher = target.launcherFile;
  return `Sales Performance Dashboard
===========================

To start:
  Double-click "${launcher}".

A browser window will open with your team's call activity.
Bookmark http://localhost:8765 — opening the bookmark with the
launcher running gives you the dashboard instantly.

To stop:
  Close the terminal window that opened with the launcher.

If something looks wrong:
  - Check the terminal window for error messages.
  - "Auth failed" → the credentials in .env need updating.
  - "Port already in use" → close any other dashboard window.

Files in this folder:
  ${target.binaryName.padEnd(20)}  the dashboard server (do not delete)
  web/                  the frontend (do not delete)
  .env                  your RingCentral credentials (keep private!)
  groups.json           your saved sales-rep groups (created on first save)
  ${launcher}
`;
}

function bunPath(): string {
  const candidates = [
    process.env.BUN_INSTALL ? path.join(process.env.BUN_INSTALL, "bin/bun") : null,
    path.join(process.env.HOME ?? "", ".bun/bin/bun"),
    "/usr/local/bin/bun",
    "/opt/homebrew/bin/bun",
  ].filter((p): p is string => Boolean(p));
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  return "bun";
}

async function buildOne(target: Target, opts: { includeEnv: boolean }): Promise<void> {
  const out = path.join(distPackage, target.id);
  console.log(`\n[${target.id}] cleaning ${out}`);
  await fs.rm(out, { recursive: true, force: true });
  await fs.mkdir(out, { recursive: true });

  const binPath = path.join(out, target.binaryName);
  console.log(`[${target.id}] compiling binary (${target.bunTarget})...`);
  const result = spawnSync(
    bunPath(),
    [
      "build",
      "./server/index.ts",
      "--compile",
      `--target=${target.bunTarget}`,
      `--outfile=${binPath}`,
      "--minify",
    ],
    { cwd: repoRoot, stdio: "inherit" },
  );
  if (result.status !== 0) throw new Error(`bun build failed for ${target.id}`);

  console.log(`[${target.id}] copying web/dist → web/`);
  await fs.cp(path.join(repoRoot, "web/dist"), path.join(out, "web"), {
    recursive: true,
  });

  const envSource = opts.includeEnv ? ".env" : ".env.example";
  const envSrcPath = path.join(repoRoot, envSource);
  if (!existsSync(envSrcPath)) {
    throw new Error(`Missing ${envSource} at repo root`);
  }
  console.log(`[${target.id}] copying ${envSource} → .env`);
  await fs.copyFile(envSrcPath, path.join(out, ".env"));

  const groupsSrc = path.join(repoRoot, "groups.json");
  if (existsSync(groupsSrc)) {
    console.log(`[${target.id}] copying groups.json (default)`);
    await fs.copyFile(groupsSrc, path.join(out, "groups.json"));
  }

  console.log(`[${target.id}] writing ${target.launcherFile}`);
  const launcherPath = path.join(out, target.launcherFile);
  await fs.writeFile(launcherPath, target.launcherContent);
  if (!target.isWindows) await fs.chmod(launcherPath, 0o755);
  if (!target.isWindows) await fs.chmod(binPath, 0o755);

  await fs.writeFile(path.join(out, "README.txt"), readmeFor(target));

  const stat = await fs.stat(binPath);
  const sizeMb = (stat.size / 1024 / 1024).toFixed(1);
  console.log(`[${target.id}] done. binary ${sizeMb}MB → ${out}`);
}

function parseArgs(argv: string[]): { targets: string[]; includeEnv: boolean } {
  const args = argv.slice(2);
  const includeEnv = !args.includes("--no-env");
  const filtered = args.filter((a) => !a.startsWith("--"));

  if (filtered.length === 0 || filtered.includes("all")) {
    return { targets: Object.keys(targets), includeEnv };
  }
  const aliases: Record<string, string[]> = {
    mac: ["macos-arm64", "macos-x64"],
    macos: ["macos-arm64", "macos-x64"],
    "macos-arm64": ["macos-arm64"],
    "macos-x64": ["macos-x64"],
    windows: ["windows"],
    win: ["windows"],
    linux: ["linux"],
  };
  const out = new Set<string>();
  for (const arg of filtered) {
    const expanded = aliases[arg];
    if (!expanded) {
      console.error(`Unknown target: ${arg}`);
      console.error(`Valid: ${Object.keys(aliases).join(", ")}, all`);
      process.exit(1);
    }
    expanded.forEach((t) => out.add(t));
  }
  return { targets: [...out], includeEnv };
}

function readVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8"));
    return typeof pkg.version === "string" ? pkg.version : "0.0.0";
  } catch {
    return "0.0.0";
  }
}

async function buildWindowsInstaller(): Promise<void> {
  const sourceDir = path.join(distPackage, "windows");
  const outputFile = path.join(distPackage, "SalesDashboard-Setup.exe");
  const nsiScript = path.join(repoRoot, "scripts", "installer.nsi");
  const version = readVersion();

  if (!existsSync(sourceDir)) {
    console.log(
      "[installer] skipping — Windows package not present (build it first with `npm run package:windows`).",
    );
    return;
  }

  console.log(`\n[installer] building SalesDashboard-Setup.exe (v${version})`);
  const result = spawnSync(
    "makensis",
    [
      "-V2",
      `-DAPP_VERSION=${version}`,
      `-DSOURCE_DIR=${sourceDir}`,
      `-DOUTPUT_FILE=${outputFile}`,
      nsiScript,
    ],
    { stdio: "inherit" },
  );

  if (result.error?.code === "ENOENT") {
    console.log(
      "[installer] skipping — `makensis` not found.\n" +
        "  Install with: brew install makensis (macOS) | sudo apt install nsis (Debian/Ubuntu)",
    );
    return;
  }
  if (result.status !== 0) {
    throw new Error(`makensis exited with code ${result.status}`);
  }

  const stat = await fs.stat(outputFile);
  const sizeMb = (stat.size / 1024 / 1024).toFixed(1);
  console.log(`[installer] done. ${sizeMb}MB → ${outputFile}`);
}

async function main(): Promise<void> {
  const { targets: ids, includeEnv } = parseArgs(process.argv);
  const skipInstaller = process.argv.includes("--no-installer");

  console.log(`Building web frontend...`);
  const webBuild = spawnSync("npm", ["run", "build:web"], {
    cwd: repoRoot,
    stdio: "inherit",
  });
  if (webBuild.status !== 0) throw new Error("web build failed");

  console.log(`\nPackaging targets: ${ids.join(", ")}`);
  if (!includeEnv) console.log("(.env.example will be used instead of .env)");

  for (const id of ids) {
    const target = targets[id];
    if (!target) throw new Error(`Unknown target: ${id}`);
    await buildOne(target, { includeEnv });
  }

  if (!skipInstaller && ids.includes("windows")) {
    await buildWindowsInstaller();
  }

  console.log(`\n✓ All packages written to ${distPackage}/`);
  for (const id of ids) {
    console.log(`  → dist-package/${id}/`);
  }
  if (!skipInstaller && ids.includes("windows") && existsSync(path.join(distPackage, "SalesDashboard-Setup.exe"))) {
    console.log(`  → dist-package/SalesDashboard-Setup.exe  (give this to your boss)`);
  }
}

main().catch((err) => {
  console.error("\n✗ Packaging failed:", err.message ?? err);
  process.exit(1);
});
