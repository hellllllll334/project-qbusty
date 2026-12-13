// Project Qbusty: run your crystal PvP bots from one page in your browser.
process.noDeprecation = true // hide Node's punycode warning from the console window
const fs = require('fs')
const path = require('path')
const http = require('http')
const os = require('os')
const { exec } = require('child_process')

if (process.argv.includes('--selftest')) {
  const registry = require('prismarine-registry')('1.21.11')
  if (!registry.itemsByName.end_crystal) throw new Error('minecraft-data missing')
  require('./runner'); require('./brain'); require('./crystal'); require('./volytra'); require('./restock'); require('./army'); require('./ui'); require('./remote'); require('./formation')
  console.log('selftest ok')
  process.exit(0)
}

const { DEFAULTS } = require('./runner')
const { RemoteRunner, Pool } = require('./remote')
const { Army, ARMY_DEFAULTS } = require('./army')
const { PAGE } = require('./ui')
const F = require('./formation')
const verifyScript = require('./verify-userscript')

const PORT = Number(process.env.SKY_ARMY_PORT || 4041)
const DATA_DIR = process.env.SKY_ARMY_DATA ||
  (process.platform === 'win32' ? path.join(process.env.APPDATA || os.homedir(), 'ProjectQbusty') : path.join(os.homedir(), '.projectqbusty'))
fs.mkdirSync(DATA_DIR, { recursive: true })
const DATA = path.join(DATA_DIR, 'army.json')
// Renamed from Sky PvP Army: bring the old bots and settings over the first time
try {
  const old = process.platform === 'win32' ? path.join(process.env.APPDATA || os.homedir(), 'SkyPvPArmy') : path.join(os.homedir(), '.skypvparmy')
  if (!process.env.SKY_ARMY_DATA && !fs.existsSync(DATA) && fs.existsSync(path.join(old, 'army.json'))) {
    for (const f of fs.readdirSync(old)) { try { fs.copyFileSync(path.join(old, f), path.join(DATA_DIR, f)) } catch (e) {} }
  }
} catch (e) {}

function log (msg) { console.log(`[${new Date().toTimeString().slice(0, 8)}] ${msg}`) }

let saved = { bots: [], army: {} }
try { saved = JSON.parse(fs.readFileSync(DATA, 'utf8')) } catch (e) {
  try { saved = JSON.parse(fs.readFileSync(DATA + '.bak', 'utf8')) } catch (e2) {}
}
if (!Array.isArray(saved.bots)) saved.bots = []

const runners = new Map()
const army = new Army(saved.army, runners, log)
army.dataDir = DATA_DIR
process.env.SKY_ARMY_DATA_DIR = DATA_DIR
const pool = new Pool(army, runners, log)
// One server address for the whole army (Army settings / !server): copy it onto every bot, reconnect if asked
function applyServer (reconnect) {
  const S = army.settings
  for (const r of runners.values()) {
    r.update({ host: S.serverHost, port: Number(S.serverPort) || 25565, version: S.serverVersion })
    if (reconnect && r.wanted) { r.stop(); setTimeout(() => r.start(), 1500) }
  }
  log(`All bots set to join ${S.serverHost}:${S.serverPort} (${S.serverVersion})${reconnect ? ', reconnecting' : ''}`)
  try { save() } catch (e) {}
}
army.onApplyServer = applyServer
pool.onApplyServer = applyServer
for (const b of saved.bots) {
  const { _log, _stats, ...cfg } = b
  const r = new RemoteRunner(b.id, cfg, pool)
  r.restore(_log, _stats)
  runners.set(b.id, r)
}

function save () {
  const out = {
    army: army.toJSON(),
    bots: [...runners.values()].map(r => ({ id: r.id, ...r.cfg, _stats: { kills: r.kills, deaths: r.deaths }, _log: r.lines.slice(-60) }))
  }
  const tmp = DATA + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(out, null, 2))
  if (fs.existsSync(DATA)) { try { fs.copyFileSync(DATA, DATA + '.bak') } catch (e) {} }
  fs.renameSync(tmp, DATA)
}
let saveTimer = null
army.onChange = () => { pool.broadcastSoon(); clearTimeout(saveTimer); saveTimer = setTimeout(() => { try { save() } catch (e) {} }, 500) }
setInterval(() => { try { save() } catch (e) { log(`Couldn't save: ${e.message}`) } }, 30000)
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) {
  try { process.on(sig, () => { try { save() } catch (e) {} pool.shutdown(); setTimeout(() => process.exit(0), 300) }) } catch (e) {}
}

function newId () { let n = 1; while (runners.has(`b${n}`)) n++; return `b${n}` }

function send (res, code, body, type = 'application/json') {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' })
  res.end(type === 'application/json' ? JSON.stringify(body) : body)
}
function readJson (req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0
    req.on('data', c => { size += c.length; if (size > 1024 * 1024) { reject(new Error('too big')); req.destroy() } else chunks.push(c) })
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}')) } catch (e) { reject(new Error('bad json')) } })
    req.on('error', reject)
  })
}

const pos = (v, keepR) => {
  const p = { x: Math.round(Number(v && v.x) || 0), y: Math.round(Number(v && v.y) || 0), z: Math.round(Number(v && v.z) || 0) }
  if (keepR) p.radius = Math.max(4, Math.min(512, Math.round(Number(v.radius) || 32)))
  return p
}

function cleanBot (body) {
  const out = {}
  for (const k of Object.keys(DEFAULTS)) {
    if (!(k in body)) continue
    const v = body[k]; const d = DEFAULTS[k]
    if (k === 'post') out[k] = pos(v)
    else if (typeof d === 'number') { const n = Number(v); if (Number.isFinite(n)) out[k] = n } else if (typeof d === 'boolean') out[k] = !!v
    else out[k] = String(v)
  }
  if (out.auth && !['offline', 'microsoft'].includes(out.auth)) out.auth = 'offline'
  if (out.username && !/^[A-Za-z0-9_]{3,16}$/.test(out.username) && out.auth !== 'microsoft') throw new Error('username must be 3-16 letters, digits or _')
  return out
}

function cleanArmy (body) {
  const out = {}
  for (const k of Object.keys(ARMY_DEFAULTS)) {
    if (!(k in body) || k === 'pvpBrain') continue // the PvP brain button has its own route, so saving settings can't flip it back
    const v = body[k]; const d = ARMY_DEFAULTS[k]
    if (k === 'formation') {
      if (!v || typeof v !== 'object') continue
      const cells = Array.isArray(v.cells) ? v.cells.filter(c => Array.isArray(c) && Number.isFinite(+c[0]) && Number.isFinite(+c[1])).slice(0, 1000).map(c => [Math.round(+c[0]), Math.round(+c[1])]) : []
      out.formation = {
        name: String(v.name || '').slice(0, 40),
        cells,
        spacing: Math.max(1, Math.min(16, Number(v.spacing) || 1)),
        orientation: ['ground', 'sky', 'wall'].includes(v.orientation) ? v.orientation : 'ground',
        height: Math.max(1, Math.min(300, Number(v.height) || 10)),
        wallAxis: v.wallAxis === 'z' ? 'z' : 'x',
        rotation: [0, 90, 180, 270].includes(Number(v.rotation)) ? Number(v.rotation) : 0,
        facing: ['north', 'south', 'east', 'west', 'center', 'out'].includes(v.facing) ? v.facing : 'south',
        fight: !!v.fight,
        origin: pos(v.origin)
      }
    } else if (k === 'stations') {
      if (!Array.isArray(v)) continue
      out.stations = v.slice(0, 20).map((st, i) => ({ name: String(st.name || `station${i + 1}`).replace(/[^A-Za-z0-9_ -]/g, '').slice(0, 20) || `station${i + 1}`, ...pos(st), radius: Math.max(3, Math.min(64, Math.round(Number(st.radius) || 12))) })).filter(st => st.x || st.y || st.z)
    } else if (k === 'restockChests') {
      if (!Array.isArray(v)) continue
      out.restockChests = v.slice(0, 200).map(c => pos(c)).filter(c => c.x || c.y || c.z)
    } else if (k === 'area') out[k] = pos(v, true)
    else if (k === 'home' || k === 'lootChest') out[k] = pos(v)
    else if (k === 'kit') {
      if (!Array.isArray(v)) continue
      out.kit = v.filter(e => e && /^[a-z0-9_]+$/.test(e.item)).slice(0, 40).map(e => ({
        item: e.item,
        want: Math.max(0, Math.round(Number(e.want) || 0)),
        low: Math.max(0, Math.round(Number(e.low) || 0)),
        ...(['head', 'torso', 'legs', 'feet'].includes(e.wear) ? { wear: e.wear } : {})
      }))
    } else if (typeof d === 'number') { const n = Number(v); if (Number.isFinite(n)) out[k] = n } else if (typeof d === 'boolean') out[k] = !!v
    else out[k] = String(v).slice(0, k === 'proxies' ? 20000 : k === 'digBlocks' ? 2000 : 60)
  }
  if (out.serverHost && !/^[A-Za-z0-9.-]+$/.test(out.serverHost)) delete out.serverHost
  if (out.ohItem && !['totem', 'crystal', 'gapple'].includes(out.ohItem)) out.ohItem = 'totem'
  return out
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost')
    const parts = url.pathname.split('/').filter(Boolean)
    const host = String(req.headers.host || '')
    if (host !== `localhost:${PORT}` && host !== `127.0.0.1:${PORT}`) return send(res, 403, { error: 'forbidden' })
    if (req.method === 'GET' && url.pathname === '/') return send(res, 200, PAGE, 'text/html; charset=utf-8')
    if (req.method === 'GET' && url.pathname === '/sky-verify.user.js') return send(res, 200, verifyScript(PORT), 'text/javascript; charset=utf-8')
    if (req.method !== 'GET' && req.headers['x-sky-panel'] !== '1') return send(res, 403, { error: 'forbidden' })
    if (parts[0] !== 'api') return send(res, 404, { error: 'not found' })

    // The verify userscript asks which bot a verify link belongs to (matched on the link's code)
    if (req.method === 'GET' && parts[1] === 'verifyname') {
      const u = String(url.searchParams.get('u') || '')
      const code = (/\/([A-Za-z0-9_-]{6,})\/?(?:[?#]|$)/.exec(u.replace(/#.*$/, '')) || [])[1]
      const r = [...runners.values()].find(x => { const v = x.info().verifyUrl; return v && code && v.includes(code) })
      const waiting = [...runners.values()].filter(x => x.info().verifyUrl)
      const pick = r || (waiting.length === 1 ? waiting[0] : null)
      return send(res, 200, { username: pick ? pick.cfg.username : null, reason: army.settings.verifyReason || 'playing with friends' })
    }
    // The verify script says this link's account is verified: reconnect that bot now and hand back the next one waiting
    if (req.method === 'POST' && parts[1] === 'verifydone') {
      const { u } = await readJson(req)
      const code = (/\/([A-Za-z0-9_-]{6,})\/?(?:[?#]|$)/.exec(String(u || '').replace(/#.*$/, '')) || [])[1]
      const r = code ? [...runners.values()].find(x => { const v = x.info().verifyUrl; return v && v.includes(code) }) : null
      if (r) {
        r.log('Verify page says verified, reconnecting now.')
        r.stop()
        setTimeout(() => r.start(), 2000)
      }
      const next = army.settings.verifyNext === false ? null : [...runners.values()].find(x => x !== r && x.info().verifyUrl && !String(x.info().verifyUrl).includes(code))
      return send(res, 200, { ok: !!r, username: r ? r.cfg.username : null, next: next ? { url: next.info().verifyUrl, username: next.cfg.username } : null })
    }

    if (req.method === 'GET' && parts[1] === 'state') {
      return send(res, 200, {
        bots: [...runners.values()].map(r => ({ ...r.info(), cfg: { ...r.cfg, password: r.cfg.password ? '••••••' : '' } })),
        army: army.toJSON(),
        shapes: F.SHAPES,
        pool: pool.stats(),
        defaults: DEFAULTS,
        armyDefaults: ARMY_DEFAULTS
      })
    }

    if (req.method === 'GET' && parts[1] === 'formation') {
      if (parts[2] === 'shape') return send(res, 200, { cells: F.shapeCells(url.searchParams.get('name'), Number(url.searchParams.get('n')) || 10), shapes: F.SHAPES })
      if (parts[2] === 'text') return send(res, 200, { cells: F.textCells(url.searchParams.get('t') || '') })
    }

    if (parts[1] === 'army') {
      if (req.method === 'PUT' && !parts[2]) { army.update(cleanArmy(await readJson(req))); save(); return send(res, 200, { ok: true }) }
      if (req.method === 'POST' && parts[2] === 'mode') {
        const { mode } = await readJson(req)
        if (!['guard', 'hold', 'home', 'formation', 'follow', 'escape'].includes(mode)) return send(res, 400, { error: 'bad mode' })
        army.setMode(mode); save(); return send(res, 200, { ok: true })
      }
      if (req.method === 'POST' && parts[2] === 'brain') {
        const { on } = await readJson(req)
        army.update({ pvpBrain: !!on }); save(); return send(res, 200, { ok: true, on: !!on })
      }
      if (req.method === 'POST' && parts[2] === 'list') {
        const { list, action, name } = await readJson(req)
        if (!['whitelist', 'owners'].includes(list)) return send(res, 400, { error: 'bad list' })
        const msg = action === 'remove' ? army.removeList(list, String(name)) : army.addList(list, String(name).trim())
        save()
        return send(res, 200, { ok: true, msg })
      }
      if (req.method === 'POST' && parts[2] === 'order') {
        const { order, name } = await readJson(req)
        const n = String(name || '').trim()
        if (n && !/^[A-Za-z0-9_]{1,16}$/.test(n)) return send(res, 400, { error: 'bad name' })
        if (order === 'follow') { army.followName = n || null; army.setMode(n ? 'follow' : 'guard') } else if (order === 'target') { army.focus = n ? { name: n, time: Date.now() } : null; if (n && army.mode !== 'follow') army.setMode('guard'); army.onChange() } else if (order === 'restock') army.restockOrder = Date.now()
        else return send(res, 400, { error: 'bad order' })
        save()
        return send(res, 200, { ok: true })
      }
      if (req.method === 'POST' && parts[2] === 'server') {
        const { reconnect } = await readJson(req)
        applyServer(!!reconnect)
        return send(res, 200, { ok: true })
      }
      if (req.method === 'POST' && parts[2] === 'startall') { for (const r of runners.values()) r.start(); save(); return send(res, 200, { ok: true }) }
      if (req.method === 'POST' && parts[2] === 'stopall') { for (const r of runners.values()) r.stop(); save(); return send(res, 200, { ok: true }) }
    }

    if (parts[1] === 'bots') {
      const id = parts[2]
      const r = id ? runners.get(id) : null
      if (req.method === 'POST' && !id) {
        const cfg = { host: army.settings.serverHost, port: army.settings.serverPort, version: army.settings.serverVersion, ...cleanBot(await readJson(req)) }
        const nid = newId()
        runners.set(nid, new RemoteRunner(nid, cfg, pool))
        save()
        return send(res, 200, { id: nid })
      }
      // Lots at once: "name" or "name:password" per line, or { prefix, count, password, start }
      if (req.method === 'POST' && id === 'bulk') {
        const body = await readJson(req)
        let list = []
        if (Array.isArray(body.lines)) {
          list = body.lines.map(l => String(l).trim()).filter(Boolean).map(l => { const [u, ...pw] = l.split(':'); return { username: u.trim(), password: pw.join(':').trim() } })
        } else if (body.prefix) {
          const count = Math.max(1, Math.min(500, Number(body.count) || 1)); const from = Math.max(0, Number(body.start) || 1)
          const width = String(from + count - 1).length
          list = Array.from({ length: count }, (_, i) => ({ username: `${body.prefix}${String(from + i).padStart(width, '0')}`, password: String(body.password || '') }))
        }
        const existing = new Set([...runners.values()].map(r => (r.cfg.username || '').toLowerCase()))
        let added = 0; const bad = []
        for (const a of list.slice(0, 500)) {
          if (!/^[A-Za-z0-9_]{3,16}$/.test(a.username)) { bad.push(a.username); continue }
          if (existing.has(a.username.toLowerCase())) continue
          existing.add(a.username.toLowerCase())
          const nid = newId()
          const extra = { host: army.settings.serverHost, port: army.settings.serverPort, version: army.settings.serverVersion }
          for (const k of ['host', 'port', 'version', 'auth', 'portalWalks']) if (body[k] != null && body[k] !== '') extra[k] = body[k]
          runners.set(nid, new RemoteRunner(nid, cleanBot({ ...extra, name: a.username, username: a.username, password: a.password }), pool))
          added++
        }
        save()
        return send(res, 200, { added, bad })
      }
      if (req.method === 'POST' && id === 'removeall') {
        for (const r of runners.values()) { r.stop(); r.remove() }
        runners.clear(); save()
        return send(res, 200, { ok: true })
      }
      if (!r) return send(res, 404, { error: 'no such bot' })
      const action = parts[3]
      if (req.method === 'PUT' && !action) {
        const body = await readJson(req)
        if (body.password === '••••••') delete body.password
        r.update(cleanBot(body)); save()
        return send(res, 200, { ok: true })
      }
      if (req.method === 'DELETE' && !action) { r.stop(); r.remove(); runners.delete(id); save(); pool.broadcastSoon(); return send(res, 200, { ok: true }) }
      if (req.method === 'POST' && action === 'start') { r.start(); save(); return send(res, 200, { ok: true }) }
      if (req.method === 'POST' && action === 'stop') { r.stop(); save(); return send(res, 200, { ok: true }) }
      if (req.method === 'POST' && action === 'say') {
        const { text } = await readJson(req)
        r.say(String(text || '').slice(0, 250))
        return send(res, 200, { ok: true })
      }
      if (req.method === 'GET' && action === 'logs') {
        const since = Number(url.searchParams.get('since') || 0)
        return send(res, 200, { lines: r.lines.filter(l => l.n > since) })
      }
    }
    send(res, 404, { error: 'not found' })
  } catch (e) {
    send(res, 400, { error: e.message })
  }
})

process.on('unhandledRejection', (e) => log(`Unhandled: ${e && e.message ? e.message : e}`))
process.on('uncaughtException', (e) => log(`Error: ${e && e.message ? e.message : e}`))

// The desktop app (app/main.js) runs the panel inside itself and needs to stop the bots when it quits
module.exports = {
  url: `http://localhost:${PORT}`,
  ready: new Promise(resolve => server.once('listening', resolve)),
  failed: new Promise(resolve => server.once('error', (e) => { log(`Couldn't start the panel on port ${PORT}: ${e.message} (is Project Qbusty already open?)`); resolve(e) })),
  shutdown () { try { save() } catch (e) {} pool.shutdown() }
}

server.listen(PORT, '127.0.0.1', () => {
  const url = `http://localhost:${PORT}`
  log(`Project Qbusty is running: ${url}  (keep this window open)`)
  log(`Your bots and army settings are saved in ${DATA_DIR}`)
  const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`
  if (!process.env.SKY_NO_BROWSER) exec(cmd, () => {})
})
