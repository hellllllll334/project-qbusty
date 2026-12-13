// Builds the Project Qbusty app (no installer): dist/Project Qbusty/Project Qbusty.exe
// Run from the project folder:  node app/build.js   (or double-click build.bat on Windows)
// Needs Node.js 20+ and an internet connection the first time (downloads Electron).
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')

const ROOT = path.resolve(__dirname, '..')
const WORK = path.join(ROOT, 'app', '_work')
const OUT = path.join(ROOT, 'dist', 'Project Qbusty')
const win = process.platform === 'win32'
const run = (cmd, cwd) => { console.log('> ' + cmd); execSync(cmd, { cwd, stdio: 'inherit', shell: true }) }
const step = (t) => console.log('\n=== ' + t)

step('Copying the code')
fs.mkdirSync(WORK, { recursive: true })
fs.rmSync(path.join(WORK, 'src'), { recursive: true, force: true })
fs.cpSync(path.join(ROOT, 'src'), path.join(WORK, 'src'), { recursive: true })
fs.cpSync(path.join(ROOT, 'app', 'build'), path.join(WORK, 'build'), { recursive: true })
for (const f of ['main.js', 'package.json']) fs.copyFileSync(path.join(ROOT, 'app', f), path.join(WORK, f))

step('Installing packages (first time takes a few minutes)')
run('npm install --no-audit --no-fund', WORK)

step('Building the app')
fs.rmSync(path.join(WORK, 'dist'), { recursive: true, force: true })
// On Windows electron-builder can put the icon on the exe itself; elsewhere it can't (that needs wine)
run(`npx electron-builder --win dir --x64${win ? ' -c.win.signAndEditExecutable=true' : ''}`, WORK)
const built = path.join(WORK, 'dist', 'win-unpacked')

step('Trimming game data to Minecraft 1.20 / 1.21 / 26.x (saves ~400 MB)')
const APP = path.join(built, 'resources', 'app')
const MD = path.join(APP, 'node_modules', 'minecraft-data', 'minecraft-data', 'data')
const dp = JSON.parse(fs.readFileSync(path.join(MD, 'dataPaths.json'), 'utf8')).pc
const keep = new Set(['common'])
for (const [v, m] of Object.entries(dp)) if (/^(1\.2[01]|2\d)(\.|$)/.test(v)) for (const p of Object.values(m)) keep.add(p.replace(/^pc\//, '').split('/')[0])
for (const d of fs.readdirSync(path.join(MD, 'pc'))) if (!keep.has(d)) fs.rmSync(path.join(MD, 'pc', d), { recursive: true, force: true })
for (const d of fs.readdirSync(path.join(MD, 'bedrock'))) if (d !== 'common') fs.rmSync(path.join(MD, 'bedrock', d), { recursive: true, force: true })
for (const x of ['doc', 'tools']) fs.rmSync(path.join(APP, 'node_modules', 'minecraft-data', 'minecraft-data', x), { recursive: true, force: true })

step('Checking it still loads (a warning here does not stop the build)')
let warn = ''
try {
  run(`node -e "for (const v of ['1.21.11','1.21.4','1.20.4']) { if (!require('prismarine-registry')(v).itemsByName.end_crystal) throw new Error(v) } require('./src/runner'); require('./src/brain'); require('./src/army'); require('./src/remote')"`, APP)
} catch (e) { warn = 'WARNING: the load check failed (see the error above). The exe was still built, but it may not start until that is fixed.' }

step('Copying to dist')
fs.rmSync(OUT, { recursive: true, force: true })
fs.cpSync(built, OUT, { recursive: true })
if (warn) console.log('\n' + warn)
console.log(`\nDone! Open: ${path.join(OUT, 'Project Qbusty.exe')}\nYou can move or zip the whole "Project Qbusty" folder; the exe needs the files next to it.`)
