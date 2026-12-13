#!/bin/bash
# Builds Project-Qbusty-Setup.exe (Windows installer) on Linux: Electron app + trimmed game data + icon + NSIS.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; ROOT="$(dirname "$HERE")"; WORK="${WORK:-/home/claude/qbusty-app}"
mkdir -p "$WORK" && cd "$WORK"
rm -rf src && cp -r "$ROOT/src" . && cp "$HERE/main.js" . && mkdir -p build installer && cp "$HERE"/build/icon.* build/ && cp "$HERE/installer.nsi" installer/ && cp "$HERE/package.json" .
npm install --no-audit --no-fund >/dev/null
rm -rf dist && npx electron-builder --win dir --x64 >/dev/null
APP=dist/win-unpacked/resources/app; MD=$APP/node_modules/minecraft-data/minecraft-data/data
# keep only Java 1.20/1.21/26.x game data (+ the small shared files)
node -e "
const fs = require('fs'), path = require('path'), dp = require('./$MD/dataPaths.json').pc, keep = new Set(['common'])
for (const [v, m] of Object.entries(dp)) if (/^(1\.2[01]|2\d)(\.|$)/.test(v)) for (const p of Object.values(m)) keep.add(p.replace(/^pc\//, '').split('/')[0])
for (const d of fs.readdirSync('$MD/pc')) if (!keep.has(d)) fs.rmSync(path.join('$MD/pc', d), { recursive: true, force: true })
for (const d of fs.readdirSync('$MD/bedrock')) if (d !== 'common') fs.rmSync(path.join('$MD/bedrock', d), { recursive: true, force: true })
for (const x of ['doc', 'tools']) fs.rmSync('$APP/node_modules/minecraft-data/minecraft-data/' + x, { recursive: true, force: true })"
(cd "$APP" && node -e "for (const v of ['1.21.11','1.21.4','1.20.4','26.1']) { const r = require('prismarine-registry')(v); if (!r.itemsByName.end_crystal) throw new Error(v) } require('./src/runner'); require('./src/brain'); require('./src/army'); require('./src/remote')" && node src/panel.js --selftest)
# icon + version info on the exe (no wine needed)
mkdir -p /tmp/tools && (cd /tmp/tools && [ -d node_modules/resedit ] || (npm init -y >/dev/null && npm i resedit pe-library >/dev/null))
cp "$HERE/seticon.mjs" /tmp/tools/ && node /tmp/tools/seticon.mjs "$WORK/dist/win-unpacked/Project Qbusty.exe"
NB=$(ls -d ~/.cache/electron-builder/nsis-3.0.4.1/nsis-*/ | head -1); chmod +x "$NB/linux/makensis"
(cd installer && NSISDIR="$NB" "$NB/linux/makensis" -V2 installer.nsi)
ls -la dist/Project-Qbusty-Setup.exe
