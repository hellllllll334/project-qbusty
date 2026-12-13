// A bot process: runs a batch of bots (10 by default) so 100+ bots are spread over several processes.
process.noDeprecation = true // hide Node's punycode warning from the console window
// If this process crashes, only its bots drop, and the panel starts a fresh process and brings them back.
// Talks to the panel over IPC: the panel holds the real army state and sends every change here.
const { Vec3 } = require('vec3')
const { BotRunner } = require('./runner')
const { Army } = require('./army')
const { load } = require('./modules/common')

const send = (m) => { try { if (process.connected) process.send(m) } catch (e) {} }
const runners = new Map() // every bot in the army: our real BotRunners + stubs for bots in other processes
const local = new Map() // just ours
const army = new Army({}, runners, () => {})
army.dataDir = process.env.SKY_ARMY_DATA_DIR
let applying = false

// Bots in other processes, as far as the army logic here needs to know them
class Stub {
  constructor (b) { this.id = b.id; this.update(b) }
  update (b) { this.cfg = { username: b.username, name: b.name }; this.wanted = b.wanted; this._info = b.info || {}; this.kills = this._info.kills || 0; this.deaths = this._info.deaths || 0 }
  info () { return { ...this._info, id: this.id, username: this.cfg.username } }
  position () { const p = this._info.pos; if (!p) return null; const [x, y, z] = p.split(',').map(Number); return new Vec3(x, y, z) }
  start () { send({ t: 'ctl', id: this.id, go: true }) }
  stop () { send({ t: 'ctl', id: this.id, go: false }) }
}

// A command run on one of our bots changed the army: tell the panel (it tells every other process)
army.onChange = () => { if (!applying) send({ t: 'army', state: army.syncState() }) }
army.chatAll = (text) => send({ t: 'chatAll', text })
army.onApplyServer = (reconnect) => send({ t: 'applyServer', reconnect })
army.control = (r, go) => send({ t: 'ctl', id: r.id, go })
const slotWaiters = new Map()
army.connectSlot = (id) => new Promise(resolve => { slotWaiters.set(id, resolve); send({ t: 'slot', id }) })

// Batch logs and status so 10 bots don't flood the panel
let logBuf = []
setInterval(() => { if (logBuf.length) { send({ t: 'logs', lines: logBuf }); logBuf = [] } }, 300)
setInterval(() => {
  const list = []
  for (const r of local.values()) { try { list.push({ id: r.id, info: r.info(), wanted: r.wanted }) } catch (e) { if (!r._infoErr) { r._infoErr = true; send({ t: 'error', message: `status of ${r.cfg.username}: ${e.stack}` }) } } }
  send({ t: 'infos', list, mem: Math.round(process.memoryUsage().rss / 1048576), lag: Math.round(load.maxLag) })
}, 1000)

process.on('message', (m) => {
  try {
    switch (m.t) {
      case 'army': {
        applying = true
        army.applyState(m.state)
        army.assignOverride = m.formAssign || null
        // keep the list of other bots up to date
        const ids = new Set(m.bots.map(b => b.id))
        for (const b of m.bots) {
          if (local.has(b.id)) continue
          const s = runners.get(b.id)
          if (s instanceof Stub) s.update(b); else runners.set(b.id, new Stub(b))
        }
        for (const id of [...runners.keys()]) if (!ids.has(id) && !local.has(id)) runners.delete(id)
        applying = false
        break
      }
      case 'add': {
        if (local.has(m.id)) { local.get(m.id).update(m.cfg); break }
        const r = new BotRunner(m.id, m.cfg, army)
        r.restore(null, m.stats)
        r.on('log', (line) => logBuf.push({ id: r.id, line }))
        local.set(m.id, r); runners.set(m.id, r)
        break
      }
      case 'update': if (local.has(m.id)) local.get(m.id).update(m.cfg); break
      case 'start': if (local.has(m.id)) local.get(m.id).start(); break
      case 'stop': if (local.has(m.id)) local.get(m.id).stop(); break
      case 'remove': if (local.has(m.id)) { local.get(m.id).stop(); local.delete(m.id); runners.delete(m.id) } break
      case 'say': if (local.has(m.id)) local.get(m.id).say(m.text); break
      case 'chatAll': for (const r of local.values()) if (r.bot && r.wanted) { try { r.bot.chat(m.text) } catch (e) {} } break
      case 'slotOk': { const w = slotWaiters.get(m.id); if (w) { slotWaiters.delete(m.id); w() } break }
      case 'quit': for (const r of local.values()) r.stop(); setTimeout(() => process.exit(0), 500); break
    }
  } catch (e) { send({ t: 'error', message: e.message }) }
})

// One bad bot must never take the rest of the process down
process.on('unhandledRejection', (e) => send({ t: 'error', message: `Unhandled: ${e && e.message ? e.message : e}` }))
process.on('uncaughtException', (e) => send({ t: 'error', message: `Error: ${e && e.message ? e.message : e}` }))
process.on('disconnect', () => process.exit(0)) // panel closed
// Belt and braces: if the panel is gone (crashed, window closed), don't leave bots running with nothing in charge
const PANEL_PID = process.ppid
setInterval(() => {
  let alive = true
  try { process.kill(PANEL_PID, 0) } catch (e) { alive = false }
  if (!alive || process.ppid !== PANEL_PID || !process.connected) {
    for (const r of local.values()) { try { r.stop() } catch (e) {} }
    setTimeout(() => process.exit(0), 300)
  }
}, 3000)

send({ t: 'ready' })
