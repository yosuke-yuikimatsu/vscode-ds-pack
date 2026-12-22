import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
const platformArgIdx = args.indexOf("--platform");
const TARGET_PLATFORM = platformArgIdx !== -1 ? args[platformArgIdx + 1] : "darwin-arm64";

const SKIP_EXTENSIONS = new Set([
  "ms-python.vscode-pylance",
]);

const ROOT_DIR = path.resolve(import.meta.dirname, "..");
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, "package.json"), "utf8"));
const initialExtensions = pkg.extensionPack ?? [];

const OUT_DIR = path.join(ROOT_DIR, `vscode-ds-offline-${TARGET_PLATFORM}`);
const VSIX_DIR = path.join(OUT_DIR, "vsix");

fs.mkdirSync(VSIX_DIR, { recursive: true });

async function queryExtension(extId) {
  const body = {
    filters: [
      {
        criteria: [{ filterType: 7, value: extId }],
        pageNumber: 1,
        pageSize: 1,
      },
    ],
    // 0x1 (IncludeVersions) | 0x2 (IncludeFiles) | 0x10 (IncludeVersionProperties) | 0x100 (IncludeLatestVersionOnly) -> use 0x13 to get all targetPlatform versions
    flags: 0x1 | 0x2 | 0x10 | 0x80,
  };

  const res = await fetch(
    "https://marketplace.visualstudio.com/_apis/public/gallery/extensionquery",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json;api-version=7.1-preview.1",
      },
      body: JSON.stringify(body),
    }
  );

  if (!res.ok) {
    throw new Error(`Marketplace query failed for ${extId}: HTTP ${res.status}`);
  }

  const data = await res.json();
  const ext = data?.results?.[0]?.extensions?.[0];
  if (!ext) {
    throw new Error(`Extension not found on Marketplace: ${extId}`);
  }

  // Filter out pre-release versions unless no stable version exists
  const isPreRelease = (v) =>
    (v.properties ?? []).some(
      (p) => p.key === "Microsoft.VisualStudio.Code.PreRelease" && p.value === "true"
    );

  const versions = ext.versions ?? [];
  const stableVersions = versions.filter((v) => !isPreRelease(v));
  const pool = stableVersions.length > 0 ? stableVersions : versions;

  // Prefer exact targetPlatform, then universal (no targetPlatform)
  let chosen = pool.find((v) => v.targetPlatform === TARGET_PLATFORM);
  if (!chosen) {
    chosen = pool.find((v) => !v.targetPlatform);
  }
  if (!chosen) {
    // Fallback to any version (including pre-release) matching targetPlatform or universal
    chosen =
      versions.find((v) => v.targetPlatform === TARGET_PLATFORM) ??
      versions.find((v) => !v.targetPlatform);
  }
  if (!chosen) {
    throw new Error(`No compatible version found for ${extId} (${TARGET_PLATFORM})`);
  }

  const vsixFile = (chosen.files ?? []).find(
    (f) => f.assetType === "Microsoft.VisualStudio.Services.VSIXPackage"
  );
  if (!vsixFile?.source) {
    throw new Error(`No VSIXPackage URL for ${extId}@${chosen.version}`);
  }

  return {
    id: extId,
    version: chosen.version,
    targetPlatform: chosen.targetPlatform ?? "universal",
    url: vsixFile.source,
  };
}

function readPackageJsonFromVsix(vsixPath) {
  const out =
    process.platform === "win32"
      ? execFileSync("tar", ["-xOf", vsixPath, "extension/package.json"], {
          maxBuffer: 10 * 1024 * 1024,
        })
      : execFileSync("unzip", ["-p", vsixPath, "extension/package.json"], {
          maxBuffer: 10 * 1024 * 1024,
        });
  return JSON.parse(out.toString("utf8"));
}

async function downloadFile(url, destPath) {
  if (fs.existsSync(destPath) && fs.statSync(destPath).size > 10000) {
    return fs.statSync(destPath).size;
  }
  const curlBin = process.platform === "win32" ? "curl.exe" : "curl";
  const tmpPath = `${destPath}.part`;
  execFileSync(
    curlBin,
    ["-fSL", "--retry", "3", "--connect-timeout", "20", "--max-time", "300", "-o", tmpPath, url],
    { stdio: "inherit" }
  );
  fs.renameSync(tmpPath, destPath);
  return fs.statSync(destPath).size;
}

const visited = new Set();
const queue = [...initialExtensions];
const manifest = [];

while (queue.length > 0) {
  const extId = queue.shift().toLowerCase();
  if (visited.has(extId) || SKIP_EXTENSIONS.has(extId)) {
    continue;
  }
  visited.add(extId);

  console.log(`Querying ${extId}...`);
  const info = await queryExtension(extId);
  const safeName = `${info.id}-${info.version}-${info.targetPlatform}.vsix`;
  const destPath = path.join(VSIX_DIR, safeName);

  console.log(`  Downloading ${info.id}@${info.version} (${info.targetPlatform})...`);
  const bytes = await downloadFile(info.url, destPath);
  const mb = (bytes / (1024 * 1024)).toFixed(2);
  console.log(`  Saved ${safeName} (${mb} MB)`);

  manifest.push({
    id: info.id,
    version: info.version,
    targetPlatform: info.targetPlatform,
    file: safeName,
    sizeMB: Number(mb),
  });

  // Inspect package.json inside VSIX for dependencies
  try {
    const extPkg = readPackageJsonFromVsix(destPath);
    const deps = [
      ...(extPkg.extensionDependencies ?? []),
      ...(extPkg.extensionPack ?? []),
    ];
    for (const dep of deps) {
      const depId = dep.toLowerCase();
      if (!visited.has(depId) && !SKIP_EXTENSIONS.has(depId)) {
        console.log(`  Found dependency: ${depId}`);
        queue.push(depId);
      }
    }
  } catch (err) {
    console.warn(`  Warning: could not inspect package.json in ${safeName}: ${err.message}`);
  }
}

// Write install.sh for macOS / Linux
const installSh = `#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"

if ! command -v code >/dev/null 2>&1; then
  if [ -x "/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code" ]; then
    CODE_BIN="/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code"
  else
    echo "Error: 'code' CLI not found. Open VS Code -> Cmd+Shift+P -> 'Shell Command: Install code command in PATH'"
    exit 1
  fi
else
  CODE_BIN="code"
fi

echo "Installing offline DS extensions for ${TARGET_PLATFORM}..."
for vsix in "$SCRIPT_DIR"/vsix/*.vsix; do
  echo "-> Installing $(basename "$vsix")"
  "$CODE_BIN" --install-extension "$vsix" --force
done

echo ""
echo "Done! All extensions installed offline."
echo "Recommended settings are in: $SCRIPT_DIR/settings.json"
`;

fs.writeFileSync(path.join(OUT_DIR, "install.sh"), installSh.replace(/\r\n/g, "\n"), {
  mode: 0o755,
});

fs.copyFileSync(path.join(ROOT_DIR, "settings.json"), path.join(OUT_DIR, "settings.json"));
fs.writeFileSync(
  path.join(OUT_DIR, "manifest.json"),
  JSON.stringify(
    {
      targetPlatform: TARGET_PLATFORM,
      generatedAt: new Date().toISOString(),
      skipped: [...SKIP_EXTENSIONS],
      extensions: manifest,
    },
    null,
    2
  ) + "\n"
);

console.log(`\nTotal extensions downloaded: ${manifest.length}`);
const totalMB = manifest.reduce((s, e) => s + e.sizeMB, 0).toFixed(2);
console.log(`Total uncompressed VSIX size: ${totalMB} MB`);
console.log(`Output directory: ${OUT_DIR}`);
