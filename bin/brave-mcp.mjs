#!/usr/bin/env node

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

const DEFAULT_PORT = 9222;
const DEFAULT_CDP_URL = `http://127.0.0.1:${DEFAULT_PORT}`;

/**
 * Resolve the chrome-devtools-mcp binary from local dependencies,
 * falling back to npx if not installed locally.
 */
function resolveMcpCommand(extraArgs) {
  const require = createRequire(import.meta.url);
  try {
    const pkgPath = require.resolve("chrome-devtools-mcp/package.json");
    const pkgDir = path.dirname(pkgPath);
    const pkg = require(pkgPath);
    const binRel =
      typeof pkg.bin === "string"
        ? pkg.bin
        : pkg.bin?.["chrome-devtools-mcp"] || Object.values(pkg.bin || {})[0];

    if (binRel) {
      const binAbs = path.resolve(pkgDir, binRel);
      if (existsSync(binAbs)) {
        return { cmd: process.execPath, args: [binAbs, ...extraArgs] };
      }
    }
  } catch {
    // Fall back to npx below.
  }

  const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
  return {
    cmd: npxCmd,
    args: ["-y", "chrome-devtools-mcp@latest", ...extraArgs],
  };
}

/**
 * Locate the Brave Browser executable for the current OS.
 */
function findBraveBinary() {
  const candidatesByPlatform = {
    linux: [
      "/usr/bin/brave-browser",
      "/usr/bin/brave",
      "/usr/bin/brave-browser-stable",
      "/snap/bin/brave",
      "/var/lib/flatpak/exports/bin/com.brave.Browser",
    ],
    darwin: [
      "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
    ],
    win32: [
      path.join(
        process.env.PROGRAMFILES || "C:\\Program Files",
        "BraveSoftware\\Brave-Browser\\Application\\brave.exe"
      ),
      path.join(
        process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)",
        "BraveSoftware\\Brave-Browser\\Application\\brave.exe"
      ),
      path.join(
        process.env.LOCALAPPDATA || "",
        "BraveSoftware\\Brave-Browser\\Application\\brave.exe"
      ),
    ],
  };

  const candidates = candidatesByPlatform[process.platform] || [];
  return candidates.find((p) => p && existsSync(p)) || null;
}

/**
 * Return the default Brave user data directory if none is specified.
 */
function defaultUserDataDir() {
  const home = os.homedir();
  if (process.platform === "darwin") {
    return path.join(home, "Library/Application Support/BraveSoftware/Brave-Browser");
  }
  if (process.platform === "win32") {
    return path.join(
      process.env.LOCALAPPDATA || path.join(home, "AppData/Local"),
      "BraveSoftware/Brave-Browser/User Data"
    );
  }
  return path.join(home, ".config/BraveSoftware/Brave-Browser");
}

function getFlagValue(args, name) {
  const prefix = `${name}=`;
  for (let i = 0; i < args.length; i += 1) {
    if (args[i].startsWith(prefix)) return args[i].slice(prefix.length);
    if (args[i] === name && i + 1 < args.length) return args[i + 1];
  }
  return null;
}

async function fetchJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(3000) });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}`);
  }
  return res.json();
}

async function runStatus(cdpUrl, asJson = false) {
  try {
    const version = await fetchJson(`${cdpUrl}/json/version`);
    const targets = await fetchJson(`${cdpUrl}/json/list`);
    const pages = targets.filter((t) => t.type === "page");

    if (asJson) {
      console.log(
        JSON.stringify(
          {
            cdpUrl,
            browser: version.Browser || "unknown",
            openTabs: pages.length,
            tabs: pages.map((p) => ({
              id: p.id,
              title: p.title || "(untitled)",
              url: p.url,
            })),
          },
          null,
          2
        )
      );
      return;
    }

    console.log(`CDP endpoint: ${cdpUrl}`);
    console.log(`Browser:      ${version.Browser || "unknown"}`);
    console.log(`Open tabs:    ${pages.length}`);
    for (const [idx, page] of pages.slice(0, 15).entries()) {
      console.log(`  ${idx + 1}. ${page.title || "(untitled)"} - ${page.url}`);
    }
    if (pages.length > 15) {
      console.log(`  ... and ${pages.length - 15} more`);
    }
  } catch (err) {
    console.error(`Brave CDP is not reachable at ${cdpUrl} (${err.message}).`);
    console.error(`Run "brave-mcp launch" or start Brave with --remote-debugging-port=${DEFAULT_PORT}.`);
    process.exit(1);
  }
}

async function runDoctor(cdpUrl) {
  const nodeMajor = Number(process.versions.node.split(".")[0]);
  const braveBin = findBraveBinary();
  let cdpOk = false;
  let browserName = null;

  try {
    const version = await fetchJson(`${cdpUrl}/json/version`);
    cdpOk = true;
    browserName = version.Browser || "unknown";
  } catch {
    cdpOk = false;
  }

  console.log(`Node.js:      ${process.version} (${nodeMajor >= 20 ? "ok" : "requires >=20"})`);
  console.log(`Brave binary: ${braveBin || "not found in standard paths"}`);
  console.log(`CDP (${cdpUrl}): ${cdpOk ? `reachable (${browserName})` : "not reachable"}`);

  if (nodeMajor < 20 || !cdpOk) {
    process.exit(1);
  }
}

function runLaunch(args) {
  const port = Number(getFlagValue(args, "--port")) || DEFAULT_PORT;
  const userDataDir = getFlagValue(args, "--user-data-dir") || defaultUserDataDir();
  const braveBin = findBraveBinary();

  const braveArgs = [
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${userDataDir}`,
    "--restore-last-session",
  ];

  if (!braveBin) {
    console.error("Could not find Brave Browser automatically.");
    console.error(`Start Brave manually with: --remote-debugging-port=${port} --user-data-dir="${userDataDir}"`);
    process.exit(1);
  }

  const child = spawn(braveBin, braveArgs, {
    detached: true,
    stdio: "ignore",
  });
  child.unref();

  console.log(`Started Brave (${braveBin})`);
  console.log(`CDP port: ${port}`);
  console.log(`Profile:  ${userDataDir}`);
}

function printHelp() {
  console.log(`brave-mcp - Connect MCP clients to an active Brave Browser session

Usage:
  brave-mcp [options]          Start the MCP stdio server (default)
  brave-mcp status [--json]    Check CDP connection and list open tabs
  brave-mcp doctor             Verify Node.js, Brave binary, and CDP health
  brave-mcp launch [options]   Launch Brave with remote debugging enabled

Options:
  --browser-url=<url>          CDP endpoint (default: ${DEFAULT_CDP_URL})
  --port=<port>                CDP port for "launch" (default: ${DEFAULT_PORT})
  --user-data-dir=<path>       Brave profile directory for "launch"
  -h, --help                   Show this help message`);
}

function startServer(args) {
  const hasBrowserUrl = args.some(
    (a) => a === "--browser-url" || a.startsWith("--browser-url=")
  );
  const cdpUrl = process.env.BRAVE_CDP_URL || DEFAULT_CDP_URL;
  const mcpArgs = hasBrowserUrl ? args : [`--browser-url=${cdpUrl}`, ...args];

  const { cmd, args: spawnArgs } = resolveMcpCommand(mcpArgs);
  const child = spawn(cmd, spawnArgs, { stdio: "inherit" });

  child.on("exit", (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
      return;
    }
    process.exit(code ?? 0);
  });

  for (const sig of ["SIGINT", "SIGTERM"]) {
    process.on(sig, () => {
      if (!child.killed) child.kill(sig);
    });
  }
}

const args = process.argv.slice(2);
const command = args[0];

if (command === "-h" || command === "--help") {
  printHelp();
} else if (command === "status") {
  const rest = args.slice(1);
  const cdpUrl =
    getFlagValue(rest, "--browser-url") ||
    process.env.BRAVE_CDP_URL ||
    DEFAULT_CDP_URL;
  await runStatus(cdpUrl, rest.includes("--json"));
} else if (command === "doctor") {
  const cdpUrl =
    getFlagValue(args.slice(1), "--browser-url") ||
    process.env.BRAVE_CDP_URL ||
    DEFAULT_CDP_URL;
  await runDoctor(cdpUrl);
} else if (command === "launch") {
  runLaunch(args.slice(1));
} else {
  startServer(args);
}
