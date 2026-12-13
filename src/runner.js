// One PvP bot: connects, logs in, walks the 6b6t portals, then hands over to the brain. Reconnects on its own.
const { EventEmitter } = require('events')
const { exec } = require('child_process')
const mineflayer = require('mineflayer')
const { parseProxy, connectThrough } = require('./proxy')
const { sleep } = require('./volytra')
const { Brain } = require('./brain')

const VERIFY_URL = /https:\/\/verify\.(?:6b6t\.org|enderdash\.com)\/[A-Za-z0-9_-]+\/?/

// Whisper formats seen on servers (vanilla, Essentials, 6b6t-style). Group 1 = sender, 2 = message.
const WHISPER = [
  /^(\w{1,16}) whispers(?: to you)?: (.+)$/i,
  /^From (\w{1,16}): (.+)$/i,
  /^\[(\w{1,16}) -> (?:me|you)\] (.+)$/i,
  /^(\w{1,16}) -> (?:me|you): (.+)$/i,
  /^\[?(\w{1,16})\]? (?:»|>>|->) (?:me|you)\]? (.+)$/i
]
const PUBLIC = /^<(\w{1,16})> (.+)$/

const DEFAULTS = {
  name: '',
  host: '6b6t.org',
  port: 25565,
  version: '1.21.11',
  auth: 'offline', // offline = cracked (/login), microsoft = premium
  username: '',
  password: '',
  portalWalks: 2,
  portalWalkSeconds: 12,
  post: { x: 0, y: 0, z: 0 }, // 0,0,0 = spread out around the guard area automatically
  reconnectSeconds: 20,
  proxy: '', // blank = next one from the army's proxy list, 'none' = connect directly, or host:port / user:pass@host:port
  openVerifyLinkInBrowser: true
}

function openInBrowser (url) {
  const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`
  exec(cmd, () => {})
}

class BotRunner extends EventEmitter {
  constructor (id, cfg, army) {
    super()
    this.id = id
    this.army = army
    this.cfg = { ...DEFAULTS, ...cfg }
    this.lines = []
    this.lineNo = 0
    this.bot = null
    this.brain = null
    this.wanted = false
    this.status = 'stopped'
    this.verifyUrl = null
    this.msaCode = null
    this.kills = 0
    this.deaths = 0
  }

  log (msg) {
    const t = new Date().toTimeString().slice(0, 8)
    const line = `[${t}] ${msg}`
    this.lineNo++
    this.lines.push({ n: this.lineNo, line })
    if (this.lines.length > 300) this.lines.shift()
    this.emit('log', line)
  }

  restore (lines, stats) {
    if (Array.isArray(lines)) {
      this.lines = lines.slice(-200)
      this.lineNo = this.lines.length ? this.lines[this.lines.length - 1].n : 0
    }
    if (stats) { this.kills = stats.kills || 0; this.deaths = stats.deaths || 0 }
  }

  update (cfg) { this.cfg = { ...DEFAULTS, ...this.cfg, ...cfg } }

  info () {
    const bot = this.bot
    const pos = bot && bot.entity ? bot.entity.position.floored() : null
    const inv = this.brain && this.brain.inv
    return {
      id: this.id,
      name: this.cfg.name || this.cfg.username,
      username: this.cfg.username,
      running: this.wanted,
      status: this.verifyUrl ? 'verify needed' : this.msaCode ? 'microsoft login' : (this.brain && this.status === 'online' ? this.brain.phase : this.status),
      target: this.brain && this.brain.target ? this.brain.target.username : null,
      pos: pos ? `${pos.x}, ${pos.y}, ${pos.z}` : '',
      health: bot && bot.health != null ? Math.round(bot.health) : null,
      food: bot && bot.food != null ? bot.food : null,
      totems: inv ? inv.count('totem_of_undying') : null,
      crystals: inv ? inv.count('end_crystal') : null,
      gapples: inv ? inv.count('enchanted_golden_apple') : null,
      elytras: inv ? inv.count('elytra') : null,
      armor: inv ? Math.round(inv.armorWorst() * 100) : null,
      offhand: bot && bot.inventory && bot.inventory.slots[45] ? bot.inventory.slots[45].name : null,
      worn: bot && bot.inventory ? [5, 6, 7, 8].map(i => bot.inventory.slots[i] ? bot.inventory.slots[i].name : null) : null,
      dot: (() => { if (!this.wanted || this.army.mode !== 'formation') return null; const sp = this.army.formationSpot(this.id); return sp ? sp.cell : null })(),
      seen: (() => {
        if (!bot || !bot.players) return null
        const o = {}
        for (const n of this.army.owners) { const pl = bot.players[n]; if (pl && pl.entity) { const p = pl.entity.position; o[n.toLowerCase()] = [p.x, p.y, p.z] } }
        return o
      })(),
      pops: this.brain && this.brain.offhand ? this.brain.offhand.pops : 0,
      kills: this.kills,
      deaths: this.deaths,
      verifyUrl: this.verifyUrl,
      msaCode: this.msaCode,
      lastLine: this.lineNo
    }
  }

  start () {
    if (this.wanted) return
    if (!this.cfg.username) { this.log('Set a username first.'); return }
    const s = this.army.settings
    if (!s.home.x && !s.home.y && !s.home.z) { this.log('Set the home (restock station) in Army settings first.'); return }
    this.wanted = true
    this.connect().catch(e => this.log(`Connect error: ${e.message}`))
  }

  stop () {
    this.wanted = false
    if (this.brain) this.brain.stop()
    if (this.bot) { try { this.bot.quit() } catch (e) {} }
    this.status = 'stopped'
    this.log('Stopped.')
  }

  /** AutoLog: leave now, come back after `seconds`. */
  autoLog (seconds) {
    this.autoLogWait = seconds
    if (this.bot) { try { this.bot.quit() } catch (e) {} }
  }

  say (text) {
    if (!text) return
    if (!this.bot) { this.log(`Can't send "${text}": not connected.`); return }
    this.log(`> ${text}`)
    this.bot.chat(text)
  }

  /** Whisper back; long answers are split into several messages, one a second (chat is 256 chars max). */
  reply (to, text, whisper) {
    this.log(`-> ${to}: ${text}`)
    if (!this.bot) return
    const cmd = this.army.settings.whisperCommand || '/msg'
    const room = 240 - cmd.length - to.length
    const chunks = []
    let rest = String(text)
    while (rest.length > room) {
      let cut = rest.lastIndexOf(' ', room)
      if (cut < room / 2) cut = room
      chunks.push(rest.slice(0, cut)); rest = rest.slice(cut).trim()
    }
    if (rest) chunks.push(rest)
    this.replyQueue = (this.replyQueue || Promise.resolve()).then(async () => {
      for (const c of chunks) {
        if (!this.bot) return
        this.bot.chat(`${cmd} ${to} ${c}`)
        await sleep(1100)
      }
    }).catch(() => {})
  }

  handleVerifyText (text) {
    const m = String(text).match(VERIFY_URL)
    if (!m || this.verifyUrl) return false
    this.verifyUrl = m[0]
    this.log(`6b6t wants this account verified: ${m[0]} - open it (Verify next in the panel; the verify script fills it in), do the captcha, and the bot reconnects.`)
    // The #sky-user part lets the verify userscript fill the username in for you
    if (this.cfg.openVerifyLinkInBrowser) openInBrowser(`${m[0]}#sky-user=${this.cfg.username}`)
    return true
  }

  onChatLine (msg) {
    const text = String(msg).trim()
    if (!text) return
    // 6b6t combat tag: "PvP blocks /home and /tpa. Stop taking or dealing damage for 60 seconds."
    const tag = /PvP blocks|Stop taking or dealing damage for (\d+)/i.exec(text)
    if (tag) {
      const secs = Number((/damage for (\d+)/i.exec(text) || [])[1]) || 60
      this.combatUntil = Date.now() + (secs + 2) * 1000
      this.log(`PvP mode: /home and /tpa blocked for ${secs}s, waiting it out.`)
      return
    }
    for (const re of WHISPER) {
      const m = re.exec(text)
      if (m) {
        this.log(`[whisper] ${m[1]}: ${m[2]}`)
        this.army.handleChat(this, m[1], m[2].trim(), true)
        return
      }
    }
    // Teleport requests from owners: /tpy them straight away. Matched loosely (any server line naming an
    // owner and mentioning a teleport request), since every server words it differently.
    if (!PUBLIC.test(text) && /teleport|tpa|tp request|tpy|tpaccept/i.test(text)) {
      const owner = this.army.owners.find(n => new RegExp(`(^|[^A-Za-z0-9_])${n}([^A-Za-z0-9_]|$)`, 'i').test(text))
      if (owner && this.army.settings.autoAcceptTpa !== false && !/accepted|denied|expired|cooldown|no pending|not found|request sent|you sent|sent (a |your )?(teleport |tpa )?request to|teleported|teleporting|you have/i.test(text)) {
        if (Date.now() - (this.lastTpy || 0) > 2000) {
          this.lastTpy = Date.now()
          this.log(`Teleport request from ${owner}: accepting`)
          this.bot.chat(`${this.army.settings.tpaAcceptCommand || '/tpy'} ${owner}`)
        }
        return
      }
      this.log(`[tpa] ${text}`)
      return
    }
    const p = PUBLIC.exec(text)
    if (p) { this.army.handleChat(this, p[1], p[2].trim(), false); return }
    // Kill / death messages that name the bot
    const me = this.cfg.username
    if (me && text.includes(me)) {
      if (new RegExp(`^${me}\\b.*(?:was|died|blew|slain|killed|exploded)`, 'i').test(text)) this.log(`[death] ${text}`)
      else if (this.brain && this.brain.target && text.includes(this.brain.target.username) && /(slain|killed|blown up|exploded|blew)/i.test(text)) {
        this.kills++
        this.log(`[kill] ${text}`)
      }
    }
  }

  /** Logs in and walks the portals. Returns true once the bot is in the main server. */
  async loginAndPortals (first = true) {
    const bot = this.bot
    await sleep(2500)
    if (first && this.cfg.password) {
      bot.chat(`/login ${this.cfg.password}`)
      this.log('Sent /login')
      await sleep(2500)
    }
    const where = () => {
      const p = bot.entity.position.floored()
      return `${p.x}, ${p.y}, ${p.z} (${bot.game && bot.game.dimension ? bot.game.dimension : '?'})`
    }
    // Same rule as the Sky Builder bot: in the main world once it's within 5000 blocks of where it works
    // (home, guard area or any restock station); otherwise keep walking the portals
    const S = this.army.settings
    const places = [S.home, S.area, ...(S.stations || [])].filter(p => p && (p.x || p.z))
    const nearBuild = () => bot.entity && places.some(p => Math.hypot(bot.entity.position.x - p.x, bot.entity.position.z - p.z) < 5000)
    let teleported = false
    let hops = 0
    let loginSent = Date.now()
    let lastDim = bot.game && bot.game.dimension
    const onWorldChange = () => { teleported = true }
    const onMove = () => { if (bot.game && bot.game.dimension !== lastDim) { teleported = true; lastDim = bot.game.dimension } }
    // Show what the server says while logging in (wrong password, queue, instructions...)
    let cooldownUntil = 0
    const onChat = (msg) => {
      if (!msg || !msg.trim()) return
      this.log(`[server] ${msg.trim().slice(0, 200)}`)
      // The auth lobby asks again (e.g. after being sent back to it): log in again
      if (this.cfg.password && /\/login/i.test(msg) && Date.now() - loginSent > 10000) { loginSent = Date.now(); bot.chat(`/login ${this.cfg.password}`); this.log('Sent /login') }
      // "There is 1 second join cooldown protection left." -> back out and try again after it
      const m = /(\d+)\s*seconds?\s*(?:of\s*)?(?:join\s*)?cooldown/i.exec(msg) || (/cooldown/i.test(msg) ? [null, '3'] : null)
      if (m) cooldownUntil = Date.now() + (Number(m[1]) + 1.5) * 1000
    }
    const onTitle = (t) => { const x = typeof t === 'string' ? t : JSON.stringify(t); if (x && x !== '""') this.log(`[title] ${x.slice(0, 200)}`) }
    bot.on('respawn', onWorldChange)
    bot.on('game', onMove)
    bot.on('messagestr', onChat)
    bot.on('title', onTitle)
    bot.on('login', onWorldChange) // a server hop logs the bot in again on the next server
    try {
      for (let i = 0; i < this.cfg.portalWalks && !nearBuild(); i++) {
        if (!this.wanted || bot !== this.bot) return
        teleported = false
        // A hop is a teleport (a big jump between two checks), not just a long walk
        let last = bot.entity.position.clone()
        const hopped = () => {
          if (teleported) return true
          if (!bot.entity) return false
          const jump = bot.entity.position.distanceTo(last) > 20
          last = bot.entity.position.clone()
          if (jump) teleported = true
          return teleported
        }
        // Walk straight ahead and keep walking (into the portal) until the server hop happens.
        // If the server says the join cooldown isn't over, step back out, wait it out and walk in again.
        const limit = Math.max(this.cfg.portalWalkSeconds, 45) * 1000
        this.log(`Portal ${i + 1}/${this.cfg.portalWalks}: walking straight from ${where()}...`)
        const t0 = Date.now()
        let tries = 0
        while (!hopped() && Date.now() - t0 < limit && this.wanted && bot === this.bot) {
          if (cooldownUntil > Date.now()) {
            tries++
            bot.clearControlStates()
            const wait = cooldownUntil - Date.now()
            this.log(`Join cooldown, backing out and waiting ${Math.ceil(wait / 1000)}s before walking in again (try ${tries})...`)
            bot.setControlState('back', true)
            await sleep(1200)
            bot.setControlState('back', false)
            while (Date.now() < cooldownUntil && !hopped()) await sleep(250)
            cooldownUntil = 0
            continue
          }
          bot.setControlState('forward', true)
          await sleep(250)
        }
        bot.clearControlStates()
        if (!hopped()) { this.log(`No server hop after ${Math.round(limit / 1000)}s (at ${where()}).`); break }
        hops++
        await sleep(5000) // let the next server load
        this.log(`Server hop ${i + 1} done, now at ${where()}.`)
      }
    } finally {
      bot.removeListener('respawn', onWorldChange)
      bot.removeListener('game', onMove)
      bot.removeListener('messagestr', onChat)
      bot.removeListener('title', onTitle)
      bot.removeListener('login', onWorldChange)
    }
    if (!bot.entity) return false
    // Main server = it went through every portal, or it's already near home / the area / a station
    const main = this.cfg.portalWalks <= 0 || nearBuild() || hops >= this.cfg.portalWalks
    if (!main) { this.log(`Still in the lobby (${hops}/${this.cfg.portalWalks} server hops, at ${where()}).`); return false }
    if (!nearBuild()) this.log(`Not near home after the portals (bot is at ${where()}), it will use the home command.`)
    this.log(`In the main server at ${where()}.`)
    return true
  }

  /** Gets the bot into the main server, then starts the PvP brain. The brain never runs in the lobby. */
  async enterMain (bot, first) {
    if (this.entering === bot) return
    this.entering = bot
    try {
      while (this.wanted && bot === this.bot) {
        let main = false
        try { main = await this.loginAndPortals(first) } catch (e) { this.log(`Error: ${e.message}`) }
        first = false
        if (!this.wanted || bot !== this.bot) return
        if (main) break
        this.status = 'waiting for main server'
        this.log('Not in the main server yet, so the PvP brain stays off. Walking the portals again in 30s...')
        await sleep(30000)
      }
      if (!this.wanted || bot !== this.bot) return
      this.inMainAt = Date.now()
      this.status = 'online'
      if (this.brain && !this.brain.stopped && this.brain.bot === bot) return // already running
      this.brain = new Brain(this, bot)
    } finally { if (this.entering === bot) this.entering = null }
    try { await this.brain.run() } catch (e) { this.log(`Error: ${e.message}`) }
  }

  /** This bot's proxy: its own setting, or its turn in the army's proxy list. null = connect directly. */
  pickProxy () {
    // The panel hands out proxies so no two bots share one (see Pool.proxyFor)
    if (this.cfg._assignedProxy === 'NOFREE') throw new Error('no free proxy for this bot (every proxy in the list is taken; add more, or turn off "one IP per bot")')
    const own = this.cfg._assignedProxy != null ? String(this.cfg._assignedProxy) : String(this.cfg.proxy || '').trim()
    if (!own || own.toLowerCase() === 'none') { if (this.cfg._assignedProxy != null) return null }
    if (own.toLowerCase() === 'none') return null
    let line = own
    if (!line) {
      const list = String(this.army.settings.proxies || '').split(/[\r\n,]+/).map(x => x.trim()).filter(Boolean)
      if (!list.length) return null
      const ids = [...this.army.runners.keys()].sort()
      line = list[Math.max(0, ids.indexOf(this.id)) % list.length]
    }
    const p = parseProxy(line)
    if (!p) { this.log(`Proxy "${line.replace(/:[^:@]*@|:[^:]*$/, ':***')}" isn't host:port, host:port:user:pass or user:pass@host:port, connecting directly.`); return null }
    return p
  }

  position () { return this.bot && this.bot.entity ? this.bot.entity.position.clone() : null }

  async connect () {
    if (!this.wanted) return
    // Wait our turn: logins are spaced out so the server doesn't block a burst of joins
    this.status = 'waiting to log in'
    await this.army.connectSlot(this.id)
    if (!this.wanted || this.online) return // stopped meanwhile, or already back on
    this.verifyUrl = null
    this.status = 'connecting'
    this.log(`Connecting to ${this.cfg.host} as ${this.cfg.username} (${this.cfg.auth === 'microsoft' ? 'premium' : 'cracked'})...`)
    const opts = {
      host: this.cfg.host,
      port: this.cfg.port,
      username: this.cfg.username,
      auth: this.cfg.auth === 'microsoft' ? 'microsoft' : 'offline',
      version: this.cfg.version,
      checkTimeoutInterval: 60000,
      viewDistance: Math.max(2, Math.min(12, Number(this.army.settings.viewDistance) || 4)) // fewer chunks = far less memory per bot
    }
    if (opts.auth === 'microsoft') {
      opts.profilesFolder = this.army.dataDir
      opts.onMsaCode = (d) => {
        this.msaCode = { url: d.verification_uri, code: d.user_code }
        this.log(`Microsoft login: open ${d.verification_uri} and enter the code ${d.user_code}`)
        if (this.cfg.openVerifyLinkInBrowser) openInBrowser(d.verification_uri)
      }
    }
    // Join through a SOCKS5 proxy (each bot can have its own IP)
    let proxy = null
    try { proxy = this.pickProxy() } catch (e) {
      this.log(e.message)
      this.status = 'no free proxy'
      this.wanted = false
      return
    }
    if (proxy) {
      this.log(`Using proxy ${proxy.host}:${proxy.port}`)
      opts.connect = (client) => {
        connectThrough(proxy, this.cfg.host, Number(this.cfg.port) || 25565)
          .then(sock => { client.setSocket(sock); client.emit('connect') })
          .catch(err => { this.log(`Proxy ${proxy.host}:${proxy.port} failed: ${err.message}`); client.emit('error', err); client.emit('end', 'proxy failed') })
      }
    }
    const bot = mineflayer.createBot(opts)
    this.bot = bot

    bot.once('spawn', async () => {
      this.online = true
      this.msaCode = null
      this.status = 'logging in'
      this.log('Spawned.')
      await this.enterMain(bot, true)
    })
    // A new login while the brain runs = a server hop (6b6t sent it back to the lobby/queue): brain off until it's back
    bot.on('login', () => {
      if (bot !== this.bot || !this.brain || this.entering === bot || Date.now() - (this.inMainAt || 0) < 15000) return
      this.log('Server sent the bot to another server (lobby?), PvP brain off until it is back in the main server.')
      this.brain.stop()
      this.brain = null
      this.status = 'logging in'
      this.enterMain(bot, false)
    })
    bot.on('messagestr', (msg) => {
      if (this.handleVerifyText(msg)) return
      try { this.onChatLine(msg) } catch (e) {}
    })
    bot.on('kicked', (reason) => {
      const text = typeof reason === 'string' ? reason : JSON.stringify(reason)
      if (!this.handleVerifyText(text)) this.log(`Kicked: ${text.slice(0, 300)}`)
    })
    bot.on('error', (err) => this.log(`Connection error: ${err.message}`))
    bot.on('death', () => { this.deaths++; this.log('Died! Respawning...') })
    bot.on('end', () => {
      if (bot !== this.bot) return
      this.online = false
      if (this.brain) { this.brain.stop(); this.brain = null }
      if (!this.wanted) { this.status = 'stopped'; return }
      // a little random extra so 100 bots kicked at once don't all come back at the same second
      const wait = this.verifyUrl ? 60 : (this.autoLogWait || (this.cfg.reconnectSeconds + Math.random() * this.cfg.reconnectSeconds))
      this.autoLogWait = 0
      this.status = this.verifyUrl ? 'verify needed' : 'reconnecting'
      this.log(`Disconnected. Reconnecting in ${Math.round(wait)}s...`)
      setTimeout(() => { if (this.wanted && bot === this.bot) this.connect().catch(e => this.log(`Connect error: ${e.message}`)) }, wait * 1000)
    })
  }
}

module.exports = { BotRunner, DEFAULTS }
