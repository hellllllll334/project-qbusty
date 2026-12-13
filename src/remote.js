// Panel side of the bot processes: hands bots out to processes (10 per process by default), spaces out logins,
// keeps every process in step with the army, and restarts a process that crashes (its bots come back on their own).
const { fork } = require('child_process')
const path = require('path')
const { EventEmitter } = require('events')
const { Vec3 } = require('vec3')
const { DEFAULTS } = require('./runner')
const { proxyKey } = require('./proxy')

/** What the panel holds for one bot: settings, latest status and log. The real bot lives in a bot process. */
class RemoteRunner extends EventEmitter {
  constructor (id, cfg, pool) {
    super()
    this.id = id
    this.cfg = { ...DEFAULTS, ...cfg }
    this.pool = pool
    this.lines = []
    this.lineNo = 0
    this.wanted = false
    this.kills = 0
    this.deaths = 0
    this._info = null
    this.worker = null
  }

  log (msg) {
    const line = msg.startsWith('[') ? msg : `[${new Date().toTimeString().slice(0, 8)}] ${msg}`
    this.lineNo++
    this.lines.push({ n: this.lineNo, line })
    if (this.lines.length > 300) this.lines.shift()
  }

  restore (lines, stats) {
    if (Array.isArray(lines)) { this.lines = lines.slice(-100); this.lineNo = this.lines.length ? this.lines[this.lines.length - 1].n : 0 }
    if (stats) { this.kills = stats.kills || 0; this.deaths = stats.deaths || 0 }
  }

  update (cfg) { this.cfg = { ...DEFAULTS, ...this.cfg, ...cfg }; if (this.worker) this.worker.send({ t: 'update', id: this.id, cfg: this.cfg }) }

  info () {
    const i = this._info && this.worker ? this._info : {}
    return {
      ...i,
      id: this.id,
      name: this.cfg.name || this.cfg.username,
      username: this.cfg.username,
      running: this.wanted,
      status: this.wanted ? (i.status || 'starting') : 'stopped',
      kills: i.kills != null ? i.kills : this.kills,
      deaths: i.deaths != null ? i.deaths : this.deaths,
      process: this.worker ? this.worker.n : null,
      lastLine: this.lineNo
    }
  }

  position () { const p = this._info && this._info.pos; if (!p || !this.wanted) return null; const [x, y, z] = p.split(',').map(Number); return new Vec3(x, y, z) }

  start () {
    if (this.wanted) return
    if (!this.cfg.username) { this.log('Set a username first.'); return }
    const s = this.pool.army.settings
    if (!s.home.x && !s.home.y && !s.home.z) { this.log('Set the home (restock station) in Army settings first.'); return }
    this.wanted = true
    this.pool.place(this)
    // Its proxy: its own one, or a free one from the list (never one another bot is using)
    this.cfg._assignedProxy = this.pool.proxyFor(this.id)
    this.worker.send({ t: 'update', id: this.id, cfg: this.cfg })
    this.worker.send({ t: 'start', id: this.id })
    this.pool.broadcastSoon()
  }

  stop () {
    if (!this.wanted && !this.worker) return
    this.wanted = false
    if (this.worker) this.worker.send({ t: 'stop', id: this.id })
    this.log('Stopped.')
    this.pool.broadcastSoon()
  }

  say (text) { if (this.worker) this.worker.send({ t: 'say', id: this.id, text }) }
  remove () { if (this.worker) { this.worker.send({ t: 'remove', id: this.id }); this.worker.bots.delete(this.id) } this.worker = null }
}

class Pool {
  constructor (army, runners, log) {
    this.army = army
    this.runners = runners
    this.logFn = log
    this.workers = []
    this.n = 0
    this.slotQueue = []
    this.lastSlot = 0
    this.pendingBroadcast = null
    setInterval(() => this._grantSlots(), 250)
    // Statuses and positions change: keep every process up to date (and the formation assignment fresh)
    setInterval(() => this.broadcast(), 3000)
  }

  /**
   * Proxy for one bot. One IP per bot (default): every bot gets a different proxy; a bot's own proxy is
   * reserved for it, the list is shared out among the rest in order, and a bot with none left gets 'NOFREE'.
   * Off: the list is shared out round-robin. '' = connect directly (no list, or the bot's proxy is 'none').
   */
  proxyFor (id) {
    const S = this.army.settings
    const norm = (l) => String(l).trim()
    // one entry per host:port (a duplicate line is the same IP)
    const seen = new Set()
    const list = String(S.proxies || '').split(/[\r\n]+/).map(norm).filter(l => l && !seen.has(proxyKey(l)) && seen.add(proxyKey(l)))
    const bots = [...this.runners.values()].sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
    const own = (r) => norm(String(r.cfg.proxy || ''))
    const me = this.runners.get(id)
    if (me && own(me)) return own(me).toLowerCase() === 'none' ? '' : own(me)
    if (!list.length) return ''
    if (S.onePerBot === false) return list[bots.findIndex(r => r.id === id) % list.length]
    const hostOf = proxyKey
    const reserved = new Set(bots.map(own).filter(x => x && x.toLowerCase() !== 'none').map(hostOf))
    const free = list.filter(l => !reserved.has(hostOf(l)))
    const sharing = bots.filter(r => !own(r))
    const i = sharing.findIndex(r => r.id === id)
    return i >= 0 && i < free.length ? free[i] : 'NOFREE'
  }

  get perProcess () { return Math.max(1, Math.min(50, Math.round(Number(this.army.settings.botsPerProcess) || 10))) }

  _spawn () {
    const w = fork(path.join(__dirname, 'worker.js'), [], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'], env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, execArgv: process.env.SKY_WORKER_ARGS ? process.env.SKY_WORKER_ARGS.split(' ') : undefined })
    w.n = ++this.n
    w.bots = new Set()
    w.mem = 0
    w.alive = true
    w.on('message', (m) => this._onMessage(w, m))
    w.on('exit', (code) => this._onExit(w, code))
    w.on('error', (e) => this.logFn(`Bot process ${w.n}: ${e.message}`))
    this.workers.push(w)
    this.logFn(`Started bot process ${w.n}`)
    return w
  }

  /** Put a bot in a process with room (or a new one) and send it its settings. */
  place (r) {
    if (r.worker && r.worker.alive) return
    let w = this.workers.filter(x => x.alive && x.bots.size < this.perProcess).sort((a, b) => b.bots.size - a.bots.size)[0]
    if (!w) w = this._spawn()
    w.bots.add(r.id)
    r.worker = w
    w.send({ t: 'add', id: r.id, cfg: r.cfg, stats: { kills: r.kills, deaths: r.deaths } })
    this.broadcastTo(w)
  }

  _onMessage (w, m) {
    switch (m.t) {
      case 'logs':
        for (const { id, line } of m.lines) { const r = this.runners.get(id); if (r) r.log(line) }
        break
      case 'infos':
        w.mem = m.mem
        w.lag = m.lag
        for (const { id, info } of m.list) { const r = this.runners.get(id); if (r && r.worker === w) { r._info = info; r.kills = info.kills; r.deaths = info.deaths } }
        break
      case 'army': // a command changed something: apply it here and tell every process
        this.army.applyState(m.state)
        this.army.onChange()
        this.broadcast()
        break
      case 'applyServer': if (this.onApplyServer) this.onApplyServer(m.reconnect); break
      case 'chatAll':
        for (const x of this.workers) if (x.alive) x.send({ t: 'chatAll', text: m.text })
        break
      case 'ctl': { const r = this.runners.get(m.id); if (r) m.go ? r.start() : r.stop(); break }
      case 'slot': this.slotQueue.push({ w, id: m.id }); break
      case 'error': this.logFn(`Bot process ${w.n}: ${m.message}`); break
    }
  }

  // Logins one at a time, joinDelaySeconds apart
  _grantSlots () {
    const gap = Math.max(0, Number(this.army.settings.joinDelaySeconds) || 0) * 1000
    while (this.slotQueue.length && Date.now() - this.lastSlot >= gap) {
      const { w, id } = this.slotQueue.shift()
      if (!w.alive) continue
      const r = this.runners.get(id)
      if (!r || !r.wanted) { w.send({ t: 'slotOk', id }); continue }
      this.lastSlot = Date.now()
      w.send({ t: 'slotOk', id })
      if (gap) break
    }
  }

  _onExit (w, code) {
    w.alive = false
    this.workers = this.workers.filter(x => x !== w)
    const ids = [...w.bots]
    if (!ids.length) return
    this.logFn(`Bot process ${w.n} stopped (code ${code}). Bringing its ${ids.length} bots back in a new one...`)
    setTimeout(() => {
      for (const id of ids) {
        const r = this.runners.get(id)
        if (!r || r.worker !== w) continue
        r.worker = null
        r._info = null
        r.log('Its bot process crashed, restarting it.')
        if (r.wanted) { r.wanted = false; r.start() }
      }
    }, 3000)
  }

  _state () {
    return {
      t: 'army',
      state: this.army.syncState(),
      formAssign: this.army.mode === 'formation' ? this.army.formationAssignment() : null,
      bots: [...this.runners.values()].map(r => ({ id: r.id, username: r.cfg.username, name: r.cfg.name, wanted: r.wanted, info: r._info }))
    }
  }

  broadcastTo (w) { if (w.alive) w.send(this._state()) }
  broadcast () { const st = this._state(); for (const w of this.workers) if (w.alive) w.send(st) }
  broadcastSoon () { clearTimeout(this.pendingBroadcast); this.pendingBroadcast = setTimeout(() => this.broadcast(), 200) }

  stats () { return { processes: this.workers.length, memMB: this.workers.reduce((t, w) => t + (w.mem || 0), 0), maxLagMs: Math.max(0, ...this.workers.map(w => w.lag || 0)) } }

  shutdown () { for (const w of this.workers) { try { w.send({ t: 'quit' }) } catch (e) {} } }
}

module.exports = { RemoteRunner, Pool }
