// Settings and orders shared by every bot in the army: guard area, home station, whitelist, owners, mode.
// Also the in-game commands owners can whisper (or say in chat) to any bot.
const { DEFAULT_KIT } = require('./inv')
const F = require('./formation')

const ARMY_DEFAULTS = {
  area: { x: 0, y: 64, z: 0, radius: 32 },
  home: { x: 0, y: 64, z: 0 },
  restockRadius: 12,
  stations: [], // extra restock stations: { name, x, y, z, radius }
  restockChests: [], // chests/barrels/shulkers you added by hand: { x, y, z }
  onlyRestockChests: false,
  lootChest: { x: 0, y: 0, z: 0 },
  homeCommand: '/home pvp',
  restockAfterDeath: true,
  // Walking: blocks the bots may dig through (never obsidian), and how hard they avoid water
  digBlocks: 'cobblestone, mossy_cobblestone, cobblestone_slab, cobblestone_stairs, cobblestone_wall, cobbled_deepslate, stone, netherrack, dirt, grass_block, gravel, sand, oak_leaves, spruce_leaves, birch_leaves',
  waterCost: 25,
  // Server the bots join, and optional SOCKS5 proxies (one per line, shared out between the bots)
  serverHost: '6b6t.org',
  serverPort: 25565,
  serverVersion: '1.21.11',
  verifyReason: 'playing with friends', // play reason the verify script picks on the 6b6t form
  verifyNext: true, // after a verify succeeds, the verify script opens the next bot that needs one
  pvpBrain: true, // off = bots stay logged in but do nothing (no fighting, moving, restocking or totem swaps)
  proxies: '',
  onePerBot: true, // every bot joins from a different proxy (IP); bots with no free proxy don't log in
  // Leave-spawn mode
  escapeRadius: 5000,
  escapeMargin: 150,
  escapeSpeed: 1.6,
  escapeHeight: 120,
  escapeSendTpa: false, // you do the teleports: bots /tpy you instead
  escapeAutoTpy: true,
  escapeTpyEvery: 20,
  escapeTpaTo: '',
  escapeTpaEvery: 60,
  // Running lots of bots
  botsPerProcess: 10,
  joinDelaySeconds: 4,
  viewDistance: 4,
  homeCommandTries: 5,
  commandPrefix: '!',
  whisperCommand: '/msg',
  tpaCommand: '/tpa',
  tpaAcceptCommand: '/tpy',
  autoAcceptTpa: true,
  followDistance: 3,
  followRange: 12,
  kit: DEFAULT_KIT,
  // Picture mode: cells = [[x, y], ...] on a grid; origin 0 0 0 = guard area centre
  formation: { name: 'heart', cells: F.shapeCells('heart', 12), spacing: 1, orientation: 'ground', height: 10, wallAxis: 'x', rotation: 0, facing: 'south', fight: false, origin: { x: 0, y: 0, z: 0 } },
  // AutoCrystal (Argus defaults; Range is 5 because vanilla servers refuse placing further than ~5.5)
  acPlaceMinDamage: 6,
  acPlaceMaxSelfDamage: 12,
  acDamageRatio: 1,
  acBreakMinDamage: 3,
  acBreakMaxSelfDamage: 8,
  acAntiSuicide: true,
  acPlaceDelay: 0,
  acBreakDelay: 0,
  acAttackFactor: 1,
  acRange: 5,
  acWallRange: 4,
  acTargetRange: 12,
  acInstant: true,
  acAwait: true,
  acTicksExisted: 2,
  acFacePlace: true,
  acFacePlaceHealth: 4,
  acFacePlaceArmor: 10,
  acExtrapolation: true,
  acPredictTicks: 4,
  acBasePlace: true,
  acBasePlaceDelay: 500,
  acAssumeBestArmor: false,
  acIgnoreNakeds: false,
  acOldPlace: false,
  maxFriendDamage: 6,
  tickMs: 50,
  blocksPerTick: 2,
  // Offhand
  ohItem: 'totem',
  ohHealth: 16,
  ohLethal: true,
  ohElytra: true,
  ohDelay: 25,
  // FeetPlace / SelfTrap / AutoTrap / HoleFill
  fpEnabled: true,
  fpCenter: true,
  fpFlatten: true,
  stEnabled: false,
  stEnemyRange: 3,
  stOnlyHole: false,
  atEnabled: true,
  atRange: 5,
  atHead: true,
  atFace: true,
  atLegs: false,
  atAntiStep: false,
  atIgnoreNakeds: false,
  hfEnabled: true,
  hfRange: 4,
  hfVerticalRange: 3,
  hfSmartRange: 1.5,
  // AutoMine, AnchorAura
  amEnabled: true,
  amRange: 4.5,
  amSafe: true,
  aaEnabled: true,
  aaDelay: 50,
  aaRange: 5,
  aaTargetRange: 6,
  aaMinDamage: 6,
  aaMaxSelfDamage: 12,
  aaAntiSuicide: true,
  // AutoExp, AutoLog, AntiBot, Criticals
  xpStopAt: 100,
  xpFrequency: 1,
  xpDelay: 2,
  mendBelow: 0.6,
  armorHomeBelow: 0.15,
  gappleBelow: 14,
  alEnabled: false,
  alHealth: 12,
  alTotems: 0,
  alReconnect: 30,
  abEnabled: true,
  crEnabled: false,
  // VolytraFly
  useFlight: true,
  flyAbove: 24,
  flyStartSpeed: 2.999,
  flyMaxSpeed: 8,
  flyAccelStep: 0.3,
  flyAccelPlateau: 14.999,
  flyVerticalSpeed: 2.5,
  flyCruiseHeight: 6,
  flyMaxHeight: 320,
  flyAntiSlamDistance: 10,
  flyAntiSlamMinSpeed: 0.2
}

const NAME = /^[A-Za-z0-9_]{1,16}$/

class Army {
  constructor (saved, runners, log) {
    this.runners = runners // Map id -> BotRunner
    this.logFn = log
    this.settings = { ...ARMY_DEFAULTS, ...(saved && saved.settings) }
    this.whitelist = (saved && Array.isArray(saved.whitelist)) ? saved.whitelist.filter(n => NAME.test(n)) : []
    this.owners = (saved && Array.isArray(saved.owners)) ? saved.owners.filter(n => NAME.test(n)) : []
    this.mode = (saved && ['guard', 'hold', 'home', 'formation', 'follow', 'escape'].includes(saved.mode)) ? saved.mode : 'guard'
    this.recent = new Map()
    this.formCache = { key: '', map: new Map(), spots: [] }
    this.followName = (saved && saved.followName) || null
    this.focus = null // { name } - a player every bot goes after, anywhere
    this.restockOrder = 0
    this.comeOrder = null // { name, time, pos }
    this.onChange = () => {}
    // Hooks so the same Army works in the panel and in each bot process (see remote.js / worker.js)
    this.chatAll = (text) => { for (const r of this.runners.values()) if (r.bot && r.wanted) r.bot.chat(text) }
    this.control = (r, go) => go ? r.start() : r.stop()
    this.connectSlot = () => Promise.resolve()
    this.assignOverride = null // id -> spot index, worked out by the panel for the whole army
  }

  toJSON () { return { settings: this.settings, whitelist: this.whitelist, owners: this.owners, mode: this.mode, followName: this.followName, focus: this.focus } }

  /** Everything the bot processes need to stay in step. */
  syncState () {
    return { ...this.toJSON(), comeOrder: this.comeOrder, restockOrder: this.restockOrder }
  }

  applyState (st) {
    for (const k of Object.keys(this.settings)) if (!(k in st.settings)) delete this.settings[k]
    Object.assign(this.settings, st.settings) // same object: bots keep their reference
    this.whitelist = st.whitelist; this.owners = st.owners; this.mode = st.mode
    this.followName = st.followName; this.focus = st.focus
    if (st.comeOrder) this.comeOrder = st.comeOrder
    this.restockOrder = Math.max(this.restockOrder, st.restockOrder || 0)
    this.formCache.key = ''
  }

  /** Change settings in place (the bots hold a reference to this object). */
  update (s) {
    for (const k of Object.keys(s)) this.settings[k] = s[k]
    this.onChange()
  }

  /** Everyone the bots must never attack: whitelist, owners and every bot in the army. */
  friendNames () {
    const s = new Set()
    for (const n of this.whitelist) s.add(n.toLowerCase())
    for (const n of this.owners) s.add(n.toLowerCase())
    for (const r of this.runners.values()) if (r.cfg.username) s.add(r.cfg.username.toLowerCase())
    return s
  }

  /** Which post this bot takes (bots that are switched on are spread evenly around the area). */
  postFor (id) {
    const on = [...this.runners.values()].filter(r => r.wanted).map(r => r.id).sort()
    const i = on.indexOf(id)
    return { index: i < 0 ? 0 : i, total: Math.max(1, on.length) }
  }

  /** The bots taking part in the picture (switched on), by id. */
  _formBots () {
    return [...this.runners.values()].filter(r => r.wanted).sort((a, b) => a.id.localeCompare(b.id))
  }

  /** Where this bot stands in the picture: { pos, air, yaw, index } or null (more bots than dots). */
  formationSpot (id) {
    const f = this.settings.formation || {}
    const bots = this._formBots()
    const key = JSON.stringify([f, this.settings.area, bots.map(b => b.id)])
    if (key !== this.formCache.key || this.assignOverride !== this.formCache.override) {
      // Too few bots for the picture: fill it in from the top
      const spots = F.cellSpots(f, this.settings.area).slice(0, bots.length)
      const map = this.assignOverride ? new Map(Object.entries(this.assignOverride)) : F.assign(spots, bots.map(b => ({ id: b.id, pos: b.position ? b.position() : null })))
      this.formCache = { key, map, spots, override: this.assignOverride }
    }
    const i = this.formCache.map.get(id)
    if (i == null) return null
    const sp = this.formCache.spots[i]
    const o = (f.origin && (f.origin.x || f.origin.y || f.origin.z)) ? f.origin : this.settings.area
    return { pos: sp.pos, air: sp.air, index: i, cell: sp.cell, yaw: F.yawFor(f, sp.pos, o) }
  }

  /** Where a player is, from any bot that can see them. */
  seePlayer (name) {
    for (const r of this.runners.values()) {
      const pl = r.bot && r.bot.players && Object.values(r.bot.players).find(p => p.username.toLowerCase() === String(name).toLowerCase())
      if (pl && pl.entity) return pl.entity.position.clone()
    }
    // other bot processes report players they can see
    for (const r of this.runners.values()) {
      const seen = r.info().seen
      if (seen && seen[String(name).toLowerCase()]) { const p = seen[String(name).toLowerCase()]; return new (require('vec3').Vec3)(p[0], p[1], p[2]) }
    }
    return null
  }

  findBot (name) {
    const n = String(name || '').toLowerCase()
    return [...this.runners.values()].find(r => (r.cfg.username || '').toLowerCase() === n || (r.cfg.name || '').toLowerCase() === n || r.id === n)
  }

  /** id -> spot index for every bot (the panel sends this to the bot processes so they agree). */
  formationAssignment () {
    const f = this.settings.formation || {}
    const bots = this._formBots()
    const spots = F.cellSpots(f, this.settings.area).slice(0, bots.length)
    const map = F.assign(spots, bots.map(b => ({ id: b.id, pos: b.position ? b.position() : null })))
    return Object.fromEntries(map)
  }

  /** Bot that answers public chat commands (so 100 bots don't all answer). */
  leaderId () {
    const on = [...this.runners.values()].filter(r => r.wanted && /guard|hold|home|follow|form|fight|restock|going|flying|walking|mending|in formation|dot|brain off|PvP mode/.test(r.info().status || '')).map(r => r.id).sort()
    return on[0] || null
  }

  /** Point every bot at the army's server address. Hook: the panel does this (it owns the bot settings). */
  applyServer (reconnect) { if (this.onApplyServer) this.onApplyServer(reconnect) }

  /** Set the picture from a shape name, text or cells. */
  setFormation (patch) {
    this.settings.formation = { ...this.settings.formation, ...patch }
    this.formCache.key = ''
    this.onChange()
  }

  setMode (mode) {
    this.mode = mode
    this.logFn(`Army mode: ${mode}`)
    this.onChange()
  }

  addList (list, name) {
    if (!NAME.test(name)) return `"${name}" isn't a valid name`
    const arr = this[list]
    if (arr.some(n => n.toLowerCase() === name.toLowerCase())) return `${name} is already on the ${list}`
    arr.push(name)
    this.onChange()
    return `Added ${name} to the ${list}`
  }

  removeList (list, name) {
    const arr = this[list]
    const i = arr.findIndex(n => n.toLowerCase() === String(name).toLowerCase())
    if (i < 0) return `${name} isn't on the ${list}`
    arr.splice(i, 1)
    this.onChange()
    return `Removed ${name} from the ${list}`
  }

  onEngage (runner, name) {
    this.logFn(`${runner.cfg.username} is fighting ${name}`)
  }

  /** A chat line that might be a command. Returns true if it was one. */
  handleChat (runner, sender, text, whisper) {
    const prefix = this.settings.commandPrefix || '!'
    if (!text.startsWith(prefix)) return false
    if (!this.owners.some(n => n.toLowerCase() === sender.toLowerCase())) {
      if (whisper) runner.log(`Ignored a command from ${sender} (not an owner).`)
      return false
    }
    // Every bot sees a public chat command: only the leader bot acts on it
    if (!whisper && this.leaderId() && this.leaderId() !== runner.id) return true
    if (!whisper) {
      const key = `${sender}|${text}`
      const t = this.recent.get(key)
      if (t && Date.now() - t < 4000) return true
      this.recent.set(key, Date.now())
      if (this.recent.size > 50) this.recent.delete(this.recent.keys().next().value)
    }
    const args = text.slice(prefix.length).trim().split(/\s+/)
    const [cmd, sub, arg] = args
    const num = (v) => Number.isFinite(Number(v)) && v !== '' && v != null
    const reply = (m) => runner.reply(sender, m, whisper)
    runner.log(`Command from ${sender}: ${text}`)
    switch ((cmd || '').toLowerCase()) {
      case 'wl':
      case 'whitelist':
        if (sub === 'add' && arg) { reply(this.addList('whitelist', arg)); return true }
        if ((sub === 'remove' || sub === 'del' || sub === 'rm') && arg) { reply(this.removeList('whitelist', arg)); return true }
        if (sub === 'list') { reply(this.whitelist.length ? `Whitelist: ${this.whitelist.join(', ')}` : 'Whitelist is empty'); return true }
        reply(`Use ${prefix}wl add <name>, ${prefix}wl remove <name>, ${prefix}wl list`)
        return true
      case 'owner':
        if (sub === 'add' && arg) { reply(this.addList('owners', arg)); return true }
        if ((sub === 'remove' || sub === 'rm') && arg) {
          if (this.owners.length <= 1) { reply('Can\'t remove the last owner (do it in the panel)'); return true }
          reply(this.removeList('owners', arg)); return true
        }
        if (sub === 'list') { reply(`Owners: ${this.owners.join(', ')}`); return true }
        reply(`Use ${prefix}owner add <name>, ${prefix}owner remove <name>, ${prefix}owner list`)
        return true
      case 'form':
      case 'formation': {
        const n = Math.max(1, this._formBots().length)
        const rest = text.slice(prefix.length).trim().split(/\s+/).slice(1)
        const what = (rest[0] || '').toLowerCase()
        if (what === 'off' || what === 'stop') { this.setMode('guard'); reply('Formation off, guarding'); return true }
        if (what === 'text' && rest.length > 1) {
          const t = rest.slice(1).join(' ')
          const cells = F.textCells(t)
          if (!cells.length) { reply('No letters I can draw in that'); return true }
          this.setFormation({ name: `text: ${t}`, cells })
          this.setMode('formation')
          reply(`Spelling "${t}" (${cells.length} dots, ${n} bots on)`)
          return true
        }
        if (F.SHAPES.includes(what)) {
          const cells = F.shapeCells(what, Number(rest[1]) || n)
          this.setFormation({ name: what, cells })
          this.setMode('formation')
          reply(`Forming a ${what} with ${cells.length} bots`)
          return true
        }
        if (['ground', 'sky', 'wall'].includes(what)) { this.setFormation({ orientation: what }); reply(`Formation is now ${what}`); return true }
        if (!what) { this.setMode('formation'); reply(`Forming up: ${this.settings.formation.name || 'picture'}`); return true }
        reply(`Use ${prefix}form <${F.SHAPES.join('|')}> [count], ${prefix}form text <words>, ${prefix}form ground|sky|wall, ${prefix}form off`)
        return true
      }
      case 'come': {
        const pos = this.seePlayer(sender)
        this.comeOrder = { name: sender, time: Date.now(), pos }
        this.setMode('hold')
        reply(pos ? `Coming to you at ${pos.floored()}` : `Can't see you, sending ${this.settings.tpaCommand} - accept them`)
        return true
      }
      case 'follow': {
        if (['off', 'stop'].includes((sub || '').toLowerCase())) { this.followName = null; this.setMode('guard'); reply('Stopped following, guarding'); return true }
        this.followName = sub && !['me'].includes(sub.toLowerCase()) ? sub : sender
        this.setMode('follow')
        reply(`Following ${this.followName} and fighting anyone within ${this.settings.followRange} blocks of them`)
        return true
      }
      case 'target':
      case 'attack':
      case 'kill':
      case 'focus': {
        if (!sub || ['off', 'stop', 'none'].includes(sub.toLowerCase())) { this.focus = null; this.onChange(); reply('Target cleared'); return true }
        if (this.friendNames().has(sub.toLowerCase())) { reply(`${sub} is whitelisted - ${prefix}wl remove ${sub} first`); return true }
        this.focus = { name: sub, time: Date.now() }
        if (this.mode === 'hold' || this.mode === 'home' || this.mode === 'formation') this.setMode('guard')
        this.onChange()
        const pos = this.seePlayer(sub)
        reply(`Going after ${sub}${pos ? ` at ${pos.floored()}` : ' (nobody can see them yet)'}`)
        return true
      }
      case 'restock':
        this.restockOrder = Date.now()
        reply('Everyone restocking now')
        return true
      case 'area': {
        const a = this.settings.area
        if ((sub || '').toLowerCase() === 'here') {
          const pos = this.seePlayer(sender)
          if (!pos) { reply(`Can't see you. Use ${prefix}area <x> <z> [radius]`); return true }
          this.update({ area: { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z), radius: num(arg) ? Math.max(4, Math.min(512, Number(arg))) : a.radius } })
        } else if (num(sub) && num(arg)) {
          this.update({ area: { x: Math.round(Number(sub)), y: a.y, z: Math.round(Number(arg)), radius: num(args[3]) ? Math.max(4, Math.min(512, Number(args[3]))) : a.radius } })
        } else if (num(sub)) {
          this.update({ area: { ...a, radius: Math.max(4, Math.min(512, Number(sub))) } })
        }
        const n = this.settings.area
        reply(`Guard area: ${n.x}, ${n.y}, ${n.z} radius ${n.radius}`)
        return true
      }
      case 'sethome': {
        let h = null
        if (!sub || sub.toLowerCase() === 'here') { const pos = this.seePlayer(sender); if (pos) h = { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) } } else if (num(sub) && num(arg) && num(args[3])) h = { x: Math.round(+sub), y: Math.round(+arg), z: Math.round(+args[3]) }
        if (!h) { reply(`Can't see you. Use ${prefix}sethome <x> <y> <z>`); return true }
        this.update({ home: h })
        reply(`Restock station set to ${h.x}, ${h.y}, ${h.z}`)
        return true
      }
      case 'addchest':
      case 'delchest':
      case 'chests': {
        const S = this.settings
        const list = (S.restockChests || []).slice()
        if (cmd.toLowerCase() === 'chests') { reply(list.length ? `Restock chests (${list.length}): ${list.slice(0, 12).map(c => `${c.x} ${c.y} ${c.z}`).join(', ')}` : `No restock chests. Stand next to one and ${prefix}addchest`); return true }
        if (cmd.toLowerCase() === 'delchest') {
          if ((sub || '').toLowerCase() === 'all') { this.update({ restockChests: [] }); reply('Removed all restock chests'); return true }
          if (!(num(sub) && num(arg) && num(args[3]))) { reply(`Use ${prefix}delchest <x> <y> <z> or ${prefix}delchest all`); return true }
          const keep = list.filter(c => !(c.x === Math.round(+sub) && c.y === Math.round(+arg) && c.z === Math.round(+args[3])))
          this.update({ restockChests: keep })
          reply(keep.length < list.length ? `Removed the chest at ${sub} ${arg} ${args[3]}` : 'No restock chest there')
          return true
        }
        let p = null
        if (num(sub) && num(arg) && num(args[3])) p = { x: Math.round(+sub), y: Math.round(+arg), z: Math.round(+args[3]) }
        else {
          // the container nearest to where you're standing (if this bot has it loaded)
          const at = this.seePlayer(sender)
          if (at && runner.bot && runner.bot.findBlocks) {
            const ids = Object.keys(runner.bot.registry.blocksByName).filter(n => /^(chest|trapped_chest|barrel|.*shulker_box|ender_chest)$/.test(n)).map(n => runner.bot.registry.blocksByName[n].id)
            const f = runner.bot.findBlocks({ point: at, matching: ids, maxDistance: 5, count: 1 })[0]
            if (f) p = { x: f.x, y: f.y, z: f.z }
          }
        }
        if (!p) { reply(`Couldn't find a chest next to you. Use ${prefix}addchest <x> <y> <z>`); return true }
        if (list.some(c => c.x === p.x && c.y === p.y && c.z === p.z)) { reply(`Already a restock chest: ${p.x} ${p.y} ${p.z}`); return true }
        list.push(p)
        this.update({ restockChests: list })
        reply(`Added restock chest at ${p.x} ${p.y} ${p.z} (${list.length} total)`)
        return true
      }
      case 'addstation':
      case 'delstation':
      case 'stations': {
        const S = this.settings
        const list = (S.stations || []).slice()
        if (cmd.toLowerCase() === 'stations') { reply(`Stations: home ${S.home.x} ${S.home.y} ${S.home.z}` + list.map(s => `, ${s.name} ${s.x} ${s.y} ${s.z} (r${s.radius})`).join('')); return true }
        if (cmd.toLowerCase() === 'delstation') {
          const keep = list.filter(s => s.name.toLowerCase() !== String(sub || '').toLowerCase())
          this.update({ stations: keep })
          reply(keep.length < list.length ? `Removed station ${sub}` : `No station called ${sub}`)
          return true
        }
        const name = sub && !num(sub) && sub.toLowerCase() !== 'here' ? sub.slice(0, 20) : `station${list.length + 1}`
        const at = this.seePlayer(sender)
        if (!at) { reply('Can\'t see you. Stand at the station and try again'); return true }
        const radius = [arg, args[3], sub].find(num) ? Math.max(3, Math.min(64, Math.round(+[arg, args[3], sub].find(num)))) : (Number(S.restockRadius) || 12)
        const st = { name, x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z), radius }
        this.update({ stations: [...list.filter(s => s.name.toLowerCase() !== name.toLowerCase()), st] })
        reply(`Restock station "${name}" at ${st.x} ${st.y} ${st.z}, radius ${radius}. Bots restock at whichever station is nearest`)
        return true
      }
      case 'server': {
        const S = this.settings
        if (!sub) { reply(`Server: ${S.serverHost}:${S.serverPort} (${S.serverVersion})`); return true }
        const [h, pt] = sub.split(':')
        if (!/^[A-Za-z0-9.-]+$/.test(h)) { reply(`Use ${prefix}server <ip[:port]> [version]`); return true }
        this.update({ serverHost: h, serverPort: pt && num(pt) ? Number(pt) : 25565, ...(arg ? { serverVersion: arg } : {}) })
        this.applyServer(true)
        reply(`All bots now join ${h}:${pt || 25565}${arg ? ` (${arg})` : ''}. Reconnecting the ones that are on`)
        return true
      }
      case 'inv':
      case 'kit': {
        const parts = [...this.runners.values()].filter(r => r.wanted).map(r => { const i = r.info(); return `${i.username}: ${i.totems ?? '?'}T ${i.crystals ?? '?'}C ${i.gapples ?? '?'}G ${i.armor ?? '?'}%` })
        reply(parts.join(' | ') || 'No bots on')
        return true
      }
      case 'where':
      case 'pos': {
        const parts = [...this.runners.values()].filter(r => r.wanted).map(r => { const i = r.info(); return `${i.username}: ${i.pos || 'offline'}` })
        reply(parts.join(' | ') || 'No bots on')
        return true
      }
      case 'stats': {
        const rs = [...this.runners.values()]
        const inf = rs.map(r => r.info())
        const k = inf.reduce((t, i) => t + (i.kills || 0), 0); const d = inf.reduce((t, i) => t + (i.deaths || 0), 0)
        const pops = inf.reduce((t, i) => t + (i.pops || 0), 0)
        reply(`Army: ${k} kills, ${d} deaths, ${pops} totems popped this session. ` + inf.filter(i => i.kills || i.deaths).map(i => `${i.username} ${i.kills}/${i.deaths}`).join(', '))
        return true
      }
      case 'say': {
        const t = args.slice(1).join(' ')
        if (!t || t.startsWith('/')) { reply(`Use ${prefix}say <text> (no commands)`); return true }
        this.chatAll(t.slice(0, 250))
        return true
      }
      case 'start':
      case 'stop': {
        const go = cmd.toLowerCase() === 'start'
        if (!sub || sub.toLowerCase() === 'all') {
          reply(go ? 'Starting every bot' : 'Stopping every bot')
          setTimeout(() => { for (const r of this.runners.values()) this.control(r, go) }, 1500)
          return true
        }
        const r = this.findBot(sub)
        if (!r) { reply(`No bot called ${sub}`); return true }
        reply(`${go ? 'Starting' : 'Stopping'} ${r.cfg.username}`)
        setTimeout(() => this.control(r, go), 1500)
        return true
      }
      case 'tpa': {
        const who = sub || sender
        this.chatAll(`${this.settings.tpaCommand} ${who}`)
        reply(`Every bot sent ${this.settings.tpaCommand} ${who}`)
        return true
      }
      case 'tpaccept':
      case 'tpy': {
        const who = sub || sender
        this.chatAll(`${this.settings.tpaAcceptCommand} ${who}`)
        reply(`Every bot accepted ${who}`)
        return true
      }
      case 'brain':
      case 'pvp': {
        const v = (sub || '').toLowerCase()
        const on = ['on', 'start', 'yes'].includes(v) ? true : ['off', 'stop', 'no'].includes(v) ? false : this.settings.pvpBrain === false
        this.update({ pvpBrain: on })
        reply(on ? 'PvP brain on' : 'PvP brain off: bots stay online but do nothing')
        return true
      }
      case 'mode':
        reply(`Mode: ${this.mode}${this.mode === 'follow' ? ` (${this.followName})` : ''}${this.focus ? `, target ${this.focus.name}` : ''}, ${[...this.runners.values()].filter(r => r.wanted).length} bots on`)
        return true
      case 'escape':
      case 'leave':
      case 'leavespawn': {
        if (['off', 'stop'].includes((sub || '').toLowerCase())) { this.setMode('hold'); reply('Leave-spawn off, holding'); return true }
        this.setMode('escape')
        const S = this.settings
        reply(`Leave spawn: drop each bot an elytra (+ armor). They fly out past ${S.escapeRadius} at ${S.escapeSpeed} b/t, then ${S.escapeSendTpa ? `/tpa ${S.escapeTpaTo || this.owners[0] || 'you'} and ` : ''}/tpy owners' teleport requests`)
        return true
      }
      case 'guard': this.setMode('guard'); reply('Guarding the area'); return true
      case 'hold': this.setMode('hold'); reply('Holding position, not fighting'); return true
      case 'home': this.setMode('home'); reply('Going home'); return true
      case 'status': {
        const on = [...this.runners.values()].filter(r => r.wanted)
        const parts = on.map(r => { const i = r.info(); return `${i.username}: ${i.status}${i.health != null ? ` ${i.health}hp` : ''}` })
        reply(`Mode ${this.mode}. ${parts.join(' | ') || 'no bots on'}`)
        return true
      }
      case 'help': {
        const p = prefix
        const pages = {
          1: `[1/4 lists] ${p}wl add/remove/list <name>, ${p}owner add/remove/list <name>`,
          2: `[2/4 modes] ${p}guard, ${p}hold, ${p}home, ${p}follow [name|off], ${p}target <name|off>, ${p}restock, ${p}escape (leave spawn), ${p}brain on|off`,
          3: `[3/4 places] ${p}come, ${p}tpa/tpaccept [name], ${p}area here [radius], ${p}sethome here, ${p}addstation [name] [radius], ${p}delstation <name>, ${p}stations, ${p}addchest [x y z], ${p}delchest <x y z|all>, ${p}chests, ${p}form <shape|text|off>`,
          4: `[4/4 info] ${p}status, ${p}mode, ${p}inv, ${p}where, ${p}stats, ${p}say <text>, ${p}start/stop <bot|all>, ${p}server <ip[:port]> [version]`
        }
        if (pages[sub]) reply(pages[sub])
        else { reply(pages[1]); reply(pages[2]); reply(pages[3]); reply(pages[4]) }
        return true
      }
      default:
        return false
    }
  }
}

module.exports = { Army, ARMY_DEFAULTS }
