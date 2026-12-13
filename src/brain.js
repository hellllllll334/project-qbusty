// What a PvP bot does all day: restock at home, fly to its post in the guard area, fight anyone who isn't
// whitelisted inside the area, mend, go home when low, come back.
const { Vec3 } = require('vec3')
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder')
const { VolytraFly, sleep } = require('./volytra')
const { AutoCrystal } = require('./modules/autocrystal')
const { Offhand } = require('./modules/offhand')
const { BlockModules } = require('./modules/blocks')
const { AutoMine } = require('./modules/automine')
const { AnchorAura } = require('./modules/anchoraura')
const { isFakePlayer, shouldLog, criticalHit } = require('./modules/misc')
const { Predictor, isNaked, load } = require('./modules/common')
const { setRegistry } = require('./enchants')
const { Inventory } = require('./inv')
const { Restocker } = require('./restock')

class Brain {
  constructor (runner, bot) {
    this.runner = runner
    this.bot = bot
    setRegistry(bot.registry)
    this.log = (m) => runner.log(m)
    this.army = runner.army
    this.cfg = this.army.settings
    this.phase = 'starting'
    this.target = null
    this.stopped = false
    this.lastSword = 0
    this.lastChaseGoal = 0
    this.lastEnemyLog = ''
    this.homeTried = 0

    if (!bot.pathfinder) bot.loadPlugin(pathfinder)
    this.applyMovements()
    bot.pathfinder.thinkTimeout = 15000
    // Path searching shares ~16ms per tick between all the bots in this process, less when the process is busy
    load.bots++
    const budget = () => { bot.pathfinder.tickTimeout = load.lag > 40 ? 1 : Math.max(1, Math.floor(16 / Math.max(1, load.bots))) }
    budget()
    bot.on('physicsTick', () => { if (bot.pathfinder) budget() })
    bot.once('end', () => { load.bots = Math.max(0, load.bots - 1) })

    this.inv = new Inventory(bot, this.cfg, this.log)
    this.fly = new VolytraFly(bot, this.cfg, this.log)
    this.predictor = new Predictor(bot)
    this.aura = new AutoCrystal(bot, this.cfg, this.log, this.inv, this.predictor)
    this.aura.friends = () => this.friendlyEntities()
    this.offhand = new Offhand(bot, this.cfg, this.log, this.inv, this.aura.calc, () => this.fly.active && this.fly.flying)
    this.blocks = new BlockModules(bot, this.cfg, this.log, this.inv, this.predictor)
    this.mine = new AutoMine(bot, this.cfg, this.log, this.inv, () => this.aura)
    this.anchor = new AnchorAura(bot, this.cfg, this.log, this.inv, this.aura.calc, () => this.friendlyEntities())
    // Died: drop whatever we were doing; restock the full kit after respawning
    this.deaths = 0
    this.needRestock = !!runner.pendingDeathRestock // still owed from before a reconnect
    bot.on('death', () => {
      this.deaths++
      this.needRestock = this.cfg.restockAfterDeath !== false
      runner.pendingDeathRestock = this.needRestock
      this.target = null
      this.fly.active = false
      this.fly.pos = null
      this.mine.mining = null
      try { bot.pathfinder.setGoal(null) } catch (e) {}
      bot.clearControlStates()
    })
    bot.on('respawn', () => { this.inv.busy = false })
    bot.on('physicsTick', () => { try { this.movementWatch() } catch (e) {} })
    // Leave-spawn mode: notice when we've been teleported (a big jump in position)
    this.lastTickPos = null
    bot.on('physicsTick', () => { if (bot.entity) this.lastTickPos = bot.entity.position.clone() })
    bot.on('forcedMove', () => {
      if (!this.escape || !this.lastTickPos || this.escape.state !== 'waiting') return
      const jump = bot.entity.position.distanceTo(this.lastTickPos)
      if (jump > 300) {
        this.escape.state = 'teleported'
        this.log(`Teleported ${Math.round(jump)} blocks to ${bot.entity.position.floored()}. Waiting for orders (!guard, !follow...).`)
      }
    })
    bot.on('skyEnemyPop', (e) => { if (this.target === e) this.log(`${e.username} popped a totem!`) })
    this.restocker = new Restocker(bot, this.army.settings, this.log, this.inv)
  }

  /**
   * How bots walk: never dig obsidian (or anything not on the dig list), dig through cobblestone and other
   * filler with the pickaxe, and keep out of water where there's another way.
   */
  applyMovements () {
    const bot = this.bot
    const list = String(this.cfg.digBlocks || '').split(/[\s,]+/).map(x => x.trim().replace('minecraft:', '')).filter(Boolean)
    this.movementsKey = `${this.cfg.digBlocks}|${this.cfg.waterCost}`
    const m = new Movements(bot)
    m.canDig = list.length > 0
    // Everything is unbreakable except the dig list (obsidian, bedrock, ender chests etc. are never on it)
    const NEVER = /obsidian|bedrock|ender_chest|anchor|chest|shulker|barrel|spawner|portal|end_|command|barrier|reinforced/
    const allowed = new Set(list.filter(n => !NEVER.test(n)))
    m.blocksCantBreak = new Set(Object.values(bot.registry.blocksByName).filter(b => !allowed.has(b.name)).map(b => b.id))
    m.liquidCost = Math.max(1, Number(this.cfg.waterCost) || 25) // go round water if at all possible
    m.allow1by1towers = false
    m.allowParkour = true
    m.allowSprinting = true
    m.maxDropDown = 4
    m.scafoldingBlocks = []
    bot.pathfinder.setMovements(m)
  }

  /** Every tick: swim up out of water, and notice when a walk has stopped getting anywhere. */
  movementWatch () {
    const bot = this.bot
    if (!bot.entity) return
    if (this.movementsKey !== `${this.cfg.digBlocks}|${this.cfg.waterCost}`) this.applyMovements()
    // Water: always hold jump (swim up) unless we're flying
    const wet = bot.entity.isInWater || bot.entity.isInLava
    if (wet && !this.fly.active) { bot.setControlState('jump', true); this.swimming = true } else if (this.swimming) { bot.setControlState('jump', false); this.swimming = false }
    // Stuck: walking (pathfinder has a goal) but hardly moved for 4s -> jump, step sideways and re-plan
    const now = Date.now()
    const moving = bot.pathfinder.isMoving() // actually following a path (not just standing at a fight goal)
    if (!moving || this.fly.active) { this.stuckRef = null; return }
    if (!this.stuckRef) { this.stuckRef = { pos: bot.entity.position.clone(), t: now }; return }
    if (bot.entity.position.distanceTo(this.stuckRef.pos) > 1) { this.stuckRef = { pos: bot.entity.position.clone(), t: now }; return }
    if (now - this.stuckRef.t > 4000) {
      this.stuckRef = { pos: bot.entity.position.clone(), t: now }
      this.unstuckCount = (this.unstuckCount || 0) + 1
      if (this.unstuckCount % 5 === 1) this.log(`Stuck${wet ? ' in water' : ''} at ${bot.entity.position.floored()}, getting out.`)
      const goal = bot.pathfinder.goal
      bot.pathfinder.setGoal(null)
      bot.setControlState('jump', true)
      bot.setControlState(Math.random() < 0.5 ? 'left' : 'right', true)
      bot.setControlState('forward', true)
      setTimeout(() => {
        bot.clearControlStates()
        if (goal && !bot.pathfinder.goal) bot.pathfinder.setGoal(goal, true)
      }, 700)
    }
  }

  stop () { this.stopped = true; try { this.bot.pathfinder.setGoal(null) } catch (e) {} ; this.bot.clearControlStates() }

  // ---------------------------------------------------------------- who to fight
  isFriend (name) {
    if (!name) return true
    const n = name.toLowerCase()
    if (n === this.bot.username.toLowerCase()) return true
    return this.army.friendNames().has(n)
  }

  friendlyEntities () {
    return Object.values(this.bot.entities).filter(e => e.type === 'player' && e !== this.bot.entity && this.isFriend(e.username))
  }

  inArea (p, margin = 0) {
    const a = this.cfg.area
    const r = (Number(a.radius) || 32) + margin
    return Math.abs(p.x - a.x) <= r && Math.abs(p.z - a.z) <= r
  }

  enemies () {
    const bot = this.bot
    const out = []
    for (const [name, pl] of Object.entries(bot.players)) {
      const e = pl.entity
      if (!e || this.isFriend(name)) continue
      if (isFakePlayer(bot, e, this.cfg)) continue // AntiBot
      if (this.cfg.acIgnoreNakeds && isNaked(e)) continue
      if (pl.gamemode === 3 || pl.gamemode === 1) continue // spectator / creative
      if (!this.inArea(e.position)) continue
      out.push(e)
    }
    const me = bot.entity.position
    out.sort((a, b) => a.position.distanceTo(me) - b.position.distanceTo(me))
    const f = this.focusEntity()
    if (f) return [f, ...out.filter(e => e !== f)]
    return out
  }

  /** The player everyone was told to go after (!target), if this bot can see them - anywhere, not just in the area. */
  focusEntity () {
    const f = this.army.focus
    if (!f) return null
    const pl = Object.values(this.bot.players).find(p => p.username.toLowerCase() === f.name.toLowerCase())
    if (!pl || !pl.entity || this.isFriend(pl.username)) return null
    return pl.entity
  }

  // ---------------------------------------------------------------- places
  post () {
    const a = this.cfg.area
    const { index, total } = this.army.postFor(this.runner.id)
    if (this.runner.cfg.post && (this.runner.cfg.post.x || this.runner.cfg.post.z)) return new Vec3(this.runner.cfg.post.x, this.runner.cfg.post.y || a.y, this.runner.cfg.post.z)
    if (total <= 1) return new Vec3(a.x + 0.5, a.y, a.z + 0.5)
    const ang = 2 * Math.PI * index / total
    const r = (Number(a.radius) || 32) * 0.5
    return new Vec3(Math.round(a.x + Math.cos(ang) * r) + 0.5, a.y, Math.round(a.z + Math.sin(ang) * r) + 0.5)
  }

  home () { const h = this.cfg.home; return new Vec3(h.x + 0.5, h.y, h.z + 0.5) }

  // Ground under x,z if the chunk is loaded (top solid block at or below `fromY`)
  groundAt (x, z, fromY) {
    for (let y = Math.min(fromY + 20, 318); y > -60; y--) {
      const b = this.bot.blockAt(new Vec3(x, y, z))
      if (b === null) return null
      if (b.boundingBox === 'block') {
        const up = this.bot.blockAt(new Vec3(x, y + 1, z)); const up2 = this.bot.blockAt(new Vec3(x, y + 2, z))
        if (up && up.boundingBox === 'empty' && up2 && up2.boundingBox === 'empty') return y + 1
      }
    }
    return null
  }

  /** Travel: fly (VolytraFly) when far and we have an elytra, otherwise walk. */
  async travel (dest, why, abort = () => false, exact = false) {
    const bot = this.bot
    const epoch = this.deaths
    const userAbort = abort
    abort = () => userAbort() || this.deaths !== epoch || this.cfg.pvpBrain === false || this.stopped // died, brain switched off or stopped: stop
    const dist = bot.entity.position.distanceTo(dest)
    if (dist < (exact ? 0.8 : 2.5)) return true
    const flyAbove = Number(this.cfg.flyAbove) || 24
    if (dist > flyAbove && this.cfg.useFlight !== false && this.fly.hasElytra()) {
      this.phase = `flying to ${why}`
      try {
        // Come in above the spot, then settle onto the ground there
        const ok = await this.fly.flyTo(dest.offset(0, 3, 0), 1.5, abort)
        if (!ok) { await this.fly.land(); return false }
        const g = this.groundAt(Math.floor(dest.x), Math.floor(dest.z), Math.floor(dest.y))
        if (g != null) await this.fly.flyTo(new Vec3(dest.x, g + 0.4, dest.z), 0.6, abort)
      } catch (e) {
        this.log(`Flight: ${e.message}`)
      }
      await this.fly.land()
      if (bot.entity.position.distanceTo(dest) < 4) return true
    }
    this.phase = `walking to ${why}`
    try {
      await this.inv.wearArmor()
      const goal = exact ? new goals.GoalBlock(Math.floor(dest.x), Math.floor(dest.y), Math.floor(dest.z)) : new goals.GoalNear(Math.floor(dest.x), Math.floor(dest.y), Math.floor(dest.z), 1)
      const done = bot.pathfinder.goto(goal)
      // stop walking if something more important comes up
      let aborted = false
      const watch = setInterval(() => { if (abort()) { aborted = true; bot.pathfinder.setGoal(null) } }, 200)
      try { await done } catch (e) { if (!aborted) throw e } finally { clearInterval(watch) }
      return !aborted
    } catch (e) {
      if (!/goal was changed|stopped before|path was stopped/i.test(e.message)) this.log(`Walking to ${why}: ${e.message}`) // interrupted on purpose: not an error
      return false
    }
  }

  // ---------------------------------------------------------------- main loop
  async run () {
    const bot = this.bot
    this.log('PvP brain on.')
    await this.inv.wearArmor()
    let lastHomeCheck = 0
    while (!this.stopped && bot === this.runner.bot) {
      try {
        const mode = this.army.mode // guard | hold | home
        if (!bot.entity) { await sleep(500); continue }
        if (bot.health <= 0) {
          // Still dead: ask the server to respawn us again, and reconnect if that doesn't work
          if (!this.deadSince) this.deadSince = Date.now()
          const dead = Date.now() - this.deadSince
          if (dead > 30000) { this.log('Stuck dead for 30s, reconnecting.'); this.deadSince = 0; this.runner.autoLog(5); return }
          if (dead > 3000 && Date.now() - (this.lastRespawnTry || 0) > 3000) {
            this.lastRespawnTry = Date.now()
            bot.isAlive = false
            try { bot.respawn() } catch (e) {}
          }
          this.phase = 'dead, respawning'
          await sleep(500)
          continue
        }
        this.deadSince = 0
        // PvP brain switched off (panel button or !brain off): stay online, do nothing
        if (this.cfg.pvpBrain === false) {
          if (this.phase !== 'brain off') {
            try { bot.pathfinder.setGoal(null) } catch (e) {}
            bot.clearControlStates()
            if (this.fly.active) { try { await this.fly.land() } catch (e) {} }
            this.log('PvP brain off: standing still until it is switched back on.')
          }
          this.phase = 'brain off'
          await sleep(500)
          continue
        }
        if (this.phase === 'brain off') this.log('PvP brain back on.')
        // AutoArmor, whatever we're doing (not mid-flight: that's the elytra's slot)
        if (!this.fly.active && Date.now() - (this.lastArmorCheck || 0) > 2000) { this.lastArmorCheck = Date.now(); await this.inv.wearArmor() }

        // Just respawned: get home and restock the whole kit before anything else
        // Leave-spawn mode comes first: these bots are at spawn on purpose (no home command, no restock)
        if (this.army.mode === 'escape') { await this.escapeStep(); continue }
        if (this.escape) this.escapeReset()

        if (this.needRestock) { await this.afterDeath(); continue }

        // Far away from everything (after a death / login at spawn): use the home command
        if (Date.now() - lastHomeCheck > 5000) {
          lastHomeCheck = Date.now()
          if (await this.recoverIfLost()) continue
        }

        // Leaving a sky / wall picture: come down first
        if (mode !== 'formation' && this.fly.active && this.fly.flying && !this.travelling) { await this.fly.land(); continue }

        // !come: walk/fly to the owner, or /tpa them if we can't see them
        const come = this.army.comeOrder
        if (come && come.time > (this.comeDone || 0)) {
          this.comeDone = come.time
          const pl = Object.values(bot.players).find(p => p.username.toLowerCase() === come.name.toLowerCase())
          const pos = pl && pl.entity ? pl.entity.position.clone() : null
          if (pos) await this.travel(pos, come.name)
          else bot.chat(`${this.cfg.tpaCommand || '/tpa'} ${come.name}`)
          continue
        }

        if (mode === 'follow') { await this.followStep(); continue }

        if (mode === 'formation') {
          const f = this.cfg.formation || {}
          const enemies = f.fight ? this.enemies() : []
          if (enemies.length && this.inv.count('totem_of_undying')) { await this.fight(enemies[0]); continue }
          this.target = null
          await this.formationStep()
          continue
        }

        if (mode === 'home') {
          this.target = null
          if (bot.entity.position.distanceTo(this.home()) > 6) await this.travel(this.home(), 'home')
          else { this.phase = 'home (sent home)'; await this.inv.mend(null, 16); await sleep(1000) }
          continue
        }

        const enemies = mode === 'guard' ? this.enemies() : []
        const low = this.inv.lowOn() || (this.army.restockOrder > (this.restockDone || 0) ? 'restock order' : null)

        if (enemies.length && !(low && low !== 'armor durability' && this.inv.count('totem_of_undying') === 0)) {
          await this.fight(enemies[0])
          continue
        }
        this.target = null
        this.mine.cancel()

        if (low && mode !== 'hold') { // hold = stay put, even when low
          this.phase = `going home (low on ${low})`
          if (low !== this.lastLowLog || Date.now() - (this.lastLowLogAt || 0) > 120000) { this.lastLowLog = low; this.lastLowLogAt = Date.now(); this.log(`Low on ${low}, going home to restock.`) }
          const st = this.restocker.nearestStation()
          const stPos = new Vec3(st.x + 0.5, st.y, st.z + 0.5)
          await this.travel(stPos, st.name === 'home' ? 'home' : `the ${st.name} station`, () => mode === 'guard' && this.enemies().some(e => e.position.distanceTo(bot.entity.position) < 10))
          if (bot.entity.position.distanceTo(stPos) <= 8) {
            this.restockDone = Date.now()
            this.phase = 'restocking'
            try { await this.restocker.restock() } catch (e) {
              if (e.message !== this.lastRestockErr || Date.now() - (this.lastRestockErrAt || 0) > 120000) { this.lastRestockErr = e.message; this.lastRestockErrAt = Date.now(); this.log(`Restock: ${e.message}`) }
              this.phase = 'station empty'
              // Try again in 15s, but react straight away to enemies, a new order or new items
              await this.waitUntil(15000, () => this.army.mode !== mode || (mode === 'guard' && this.enemies().length > 0) || !this.inv.lowOn())
            }
            await this.inv.mend(null)
          }
          continue
        }

        if (mode === 'hold') { this.phase = 'holding'; bot.pathfinder.setGoal(null); await this.idleChores(); await sleep(250); continue }

        const post = this.post()
        if (bot.entity.position.distanceTo(post) > 4 && Math.hypot(bot.entity.position.x - post.x, bot.entity.position.z - post.z) > 3) {
          const g = this.groundAt(Math.floor(post.x), Math.floor(post.z), Math.floor(post.y))
          const dest = g != null ? new Vec3(post.x, g, post.z) : post
          await this.travel(dest, 'post', () => this.enemies().length > 0)
          continue
        }
        this.phase = 'guarding'
        await this.idleChores()
        await sleep(150)
      } catch (e) {
        // Say where it broke (file:line) so it can be fixed, and don't repeat the same error more than every 30s
        const at = ((e.stack || '').split('\n').find(l => /[\\/]src[\\/]/.test(l)) || '').replace(/^.*[\\/]src[\\/]/, '').replace(/\)$/, '')
        const key = e.message + at
        if (key !== this._lastErr || Date.now() - (this._lastErrAt || 0) > 30000) {
          this.log(`Error: ${e.message}${at ? ` (at ${at})` : ''}${this._errRepeats ? ` [+${this._errRepeats} more]` : ''}`)
          this._lastErr = key; this._lastErrAt = Date.now(); this._errRepeats = 0
        } else this._errRepeats = (this._errRepeats || 0) + 1
        await sleep(1000)
      }
    }
  }

  /** Wait up to ms, checking `stop()` four times a second. */
  async waitUntil (ms, stop) {
    const end = Date.now() + ms
    while (Date.now() < end && !this.stopped) {
      if (stop()) return true
      await sleep(250)
    }
    return false
  }

  /** Eat, mend and tidy up while nothing is happening. */
  async idleChores () {
    if (Date.now() - (this.lastArmorCheck || 0) > 2000) { this.lastArmorCheck = Date.now(); await this.inv.wearArmor() } // AutoArmor
    await this.inv.maybeEat()
    if (this.inv.armorWorst() < (Number(this.cfg.mendBelow) || 0.6)) {
      this.phase = 'mending'
      await this.inv.mend(null, 32)
    }
    const torso = this.bot.inventory.slots[6]
    if (torso && torso.name === 'elytra' && !this.fly.active) await this.fly.wearChestplate()
  }

  /** After a death the bot respawns at spawn: send the home command and wait. */
  /** True while 6b6t's PvP mode (combat tag) blocks /home and /tpa. */
  tagged () { return (this.runner.combatUntil || 0) > Date.now() }

  /** If PvP mode is on, wait a second (showing how long is left) and return true so the caller tries again later. */
  async waitCombatTag () {
    if (!this.tagged()) return false
    this.phase = `PvP mode, /home blocked (${Math.ceil((this.runner.combatUntil - Date.now()) / 1000)}s)`
    await sleep(1000)
    return true
  }

  /** After a death: home command if we're far away, walk/fly to the station, restock everything, wear it. */
  async afterDeath () {
    const bot = this.bot
    const epoch = this.deaths
    this.phase = 'respawned, going home'
    await sleep(2000) // let the world load round the respawn point
    if (this.deaths !== epoch) return
    const home = this.home()
    const farAway = () => bot.entity.position.distanceTo(home) > Math.max(300, (Number(this.cfg.flyAbove) || 24) * 10)
    if (farAway()) {
      const cmd = (this.cfg.homeCommand || '').trim()
      if (!cmd) {
        this.phase = 'lost after death (no home command)'
        if (Date.now() - this.homeTried > 60000) { this.homeTried = Date.now(); this.log(`Respawned at ${bot.entity.position.floored()}, far from home, and no "Home command" is set in Army settings.`) }
        await sleep(5000)
        return
      }
      if (await this.waitCombatTag()) return
      const tries = Math.max(1, Number(this.cfg.homeCommandTries) || 5)
      for (let i = 1; i <= tries && farAway() && this.deaths === epoch && !this.tagged(); i++) {
        this.phase = `teleporting home (try ${i}/${tries})`
        this.log(`Respawned at ${bot.entity.position.floored()}, sending ${cmd} (try ${i}/${tries})`)
        bot.chat(cmd.startsWith('/') ? cmd : `/${cmd}`)
        this.homeTried = Date.now()
        // Wait for the teleport (6b6t's /home has a cooldown, so give it time before trying again)
        for (let t = 0; t < 40 && farAway() && this.deaths === epoch; t++) await sleep(500)
      }
      if (farAway() && this.tagged()) return // PvP mode came on: wait it out next loop
      if (farAway()) {
        this.log(`${cmd} didn't get the bot home, trying again in 30s. Check the home is set (/sethome on this bot at the station).`)
        this.phase = 'home command not working'
        await sleep(30000)
        return
      }
      await sleep(1500) // chunks round home
    }
    if (this.deaths !== epoch) return
    this.phase = 'going to the station'
    const st = this.restocker.nearestStation()
    const stPos = new Vec3(st.x + 0.5, st.y, st.z + 0.5)
    await this.travel(stPos, st.name === 'home' ? 'home' : `the ${st.name} station`)
    if (this.deaths !== epoch) return
    if (bot.entity.position.distanceTo(stPos) > 8) { await sleep(1000); return } // try again next loop
    this.phase = 'restocking after death'
    this.log('Back at the station after dying, restocking the full kit.')
    try {
      await this.restocker.restock()
      this.needRestock = false
      this.runner.pendingDeathRestock = false
      this.restockDone = Date.now()
      await this.inv.wearArmor()
      await this.inv.mend(null, 32)
      this.log(`Restocked, back to ${this.army.mode}.`)
    } catch (e) {
      this.log(`Restock after death: ${e.message}`)
      this.phase = 'station empty - fill it up'
      // Good enough to go back out? (has totems, crystals and armor)
      if (!this.inv.lowOn() && this.inv.count('totem_of_undying')) { this.needRestock = false; this.runner.pendingDeathRestock = false; return }
      await sleep(15000)
    }
  }

  async recoverIfLost () {
    if (this.needRestock) return false
    const bot = this.bot
    const me = bot.entity.position
    const nearAnything = this.restocker.stations().some(st => me.distanceTo(new Vec3(st.x, st.y, st.z)) < 2000) || this.inArea(me, 2000)
    if (nearAnything) return false
    const cmd = (this.cfg.homeCommand || '').trim()
    if (!cmd) {
      if (Date.now() - this.homeTried > 60000) { this.homeTried = Date.now(); this.log(`Far from home (${me.floored()}) and no home command set. Set "Home command" in Army settings.`) }
      this.phase = 'lost (no home command)'
      await sleep(2000)
      return true
    }
    if (await this.waitCombatTag()) return true
    if (Date.now() - this.homeTried < 20000) { await sleep(1000); return true }
    this.homeTried = Date.now()
    this.phase = 'teleporting home'
    this.log(`Far from home, sending ${cmd}`)
    bot.chat(cmd.startsWith('/') ? cmd : `/${cmd}`)
    await sleep(8000)
    return true
  }

  escapeReset () {
    this.escape = null
    this.fly.override = null
  }

  /** Items worth picking up at spawn: armor, elytra, totems, food, crystals... (not random junk) */
  _wantedDrop (e) {
    if (!e || e.name !== 'item') return false
    let it = null
    try { it = e.getDroppedItem && e.getDroppedItem() } catch (err) {}
    if (!it) return true // can't tell: pick it up anyway
    return /_(helmet|chestplate|leggings|boots)$|^elytra$|^totem_of_undying$|^firework_rocket$|golden_apple|^end_crystal$|^obsidian$|^experience_bottle$|_sword$|_pickaxe$|^cooked_|^bread$|^golden_carrot$/.test(it.name) ||
      this.inv.kit.some(k => k.item === it.name)
  }

  /** Walk over dropped gear within 16 blocks to pick it up. Returns how many we went for. */
  async collectDrops () {
    const bot = this.bot
    const drops = Object.values(bot.entities).filter(e => this._wantedDrop(e) && e.position.distanceTo(bot.entity.position) < 16)
      .sort((a, b) => a.position.distanceTo(bot.entity.position) - b.position.distanceTo(bot.entity.position))
    let n = 0
    for (const e of drops.slice(0, 6)) {
      if (!bot.entities[e.id]) continue
      this.phase = 'picking up gear'
      try {
        await Promise.race([bot.pathfinder.goto(new goals.GoalNear(e.position.x, e.position.y, e.position.z, 0.5)), sleep(8000)])
      } catch (err) {}
      bot.pathfinder.setGoal(null)
      n++
      await sleep(300)
    }
    return n
  }

  /**
   * Leave-spawn mode: pick up the gear the owner drops, put on armor, elytra-fly (capped at escapeSpeed b/t)
   * out of the spawn area (|x| or |z| > escapeRadius), land, then /tpa the owner and accept the owner's
   * teleport requests. After being teleported it waits for new orders.
   */
  async escapeStep () {
    const bot = this.bot
    const c = this.cfg
    if (!this.escape) this.escape = { state: 'start', lastTpa: 0, toldWaiting: 0 }
    const E = this.escape
    const R = Number(c.escapeRadius) || 5000
    const margin = Number(c.escapeMargin) || 150
    const speed = Math.max(0.2, Number(c.escapeSpeed) || 1.6)
    const me = bot.entity.position
    const outside = Math.max(Math.abs(me.x), Math.abs(me.z)) > R + 10
    this.target = null

    if (E.state === 'teleported') {
      this.phase = 'teleported - waiting for orders'
      await this.idleChores()
      await sleep(1000)
      return
    }

    if (outside) {
      if (this.fly.active) { await this.fly.land(); this.fly.override = null }
      if (E.state !== 'waiting') {
        E.state = 'waiting'
        this.log(`Out of the spawn area at ${me.floored()}. Ready to be teleported.`)
      }
      this.phase = 'out of spawn, waiting for tp'
      // Ask the owner for a teleport now and then (they accept it in game)
      const to = (c.escapeTpaTo || '').trim() || this.army.owners[0]
      const every = Math.max(15, Number(c.escapeTpaEvery) || 60) * 1000
      // Backup for the chat-detected accept: /tpy the owners every so often anyway
      if (c.escapeAutoTpy !== false && Date.now() - (E.lastTpy || 0) > Math.max(5, Number(c.escapeTpyEvery) || 20) * 1000) {
        E.lastTpy = Date.now()
        for (const o of this.army.owners) bot.chat(`${c.tpaAcceptCommand || '/tpy'} ${o}`)
      }
      if (c.escapeSendTpa && to && Date.now() - E.lastTpa > every && !this.tagged()) {
        E.lastTpa = Date.now()
        bot.chat(`${c.tpaCommand || '/tpa'} ${to}`)
        this.log(`Sent ${c.tpaCommand || '/tpa'} ${to}`)
      }
      await this.inv.maybeEat()
      await sleep(1000)
      return
    }

    // Still inside: get the gear first
    if (!this.fly.hasElytra()) {
      this.phase = 'at spawn, waiting for an elytra (drop one near me)'
      if (Date.now() - E.toldWaiting > 120000) { E.toldWaiting = Date.now(); this.log('Waiting at spawn for gear: drop an elytra (and armor) near me.') }
      if (!await this.collectDrops()) await sleep(1000)
      return
    }
    if (await this.collectDrops()) return // more gear lying around: grab it first
    await this.inv.wearArmor(true) // armor on (chest slot stays for the elytra)

    // Straight out along whichever axis is closer to the edge, high up and at the capped speed
    const ax = Math.abs(me.x) >= Math.abs(me.z)
    const out = R + margin
    const y = Math.max(me.y + 5, Number(c.escapeHeight) || 120)
    const dest = ax ? new Vec3(Math.sign(me.x || 1) * out, y, me.z) : new Vec3(me.x, y, Math.sign(me.z || 1) * out)
    this.fly.override = { start: speed, max: speed, vMax: Math.min(speed, Number(c.flyVerticalSpeed) || 2.5), cruise: 0, total: true }
    E.state = 'flying'
    this.phase = `flying out of spawn to ${dest.floored()} at ${speed} b/t`
    this.log(`Flying out of the spawn area to ${dest.floored()} at ${speed} blocks/tick.`)
    this.travelling = true
    try {
      await this.fly.flyTo(dest, 3, () => this.army.mode !== 'escape' || this.escape !== E)
    } catch (e) {
      this.log(`Leave spawn: ${e.message}`)
      await sleep(2000)
    } finally { this.travelling = false }
  }

  /** !follow: stay near the player and fight anyone who comes within followRange of them. */
  async followStep () {
    const bot = this.bot
    const name = this.army.followName
    if (!name) { this.phase = 'following nobody'; await sleep(500); return }
    const pl = Object.values(bot.players).find(p => p.username.toLowerCase() === name.toLowerCase())
    const owner = pl && pl.entity
    if (!owner) {
      this.phase = `looking for ${name}`
      if (Date.now() - (this.lastFollowTpa || 0) > 60000) {
        this.lastFollowTpa = Date.now()
        bot.chat(`${this.cfg.tpaCommand || '/tpa'} ${name}`)
        this.log(`Can't see ${name}, sent ${this.cfg.tpaCommand || '/tpa'}.`)
      }
      await sleep(1000)
      return
    }
    const range = Number(this.cfg.followRange) || 12
    const threats = Object.values(bot.players).map(p => p.entity).filter(e => e && e !== bot.entity && !this.isFriend(e.username) &&
      !isFakePlayer(bot, e, this.cfg) && e.position.distanceTo(owner.position) <= range)
    const focus = this.focusEntity()
    const enemy = focus || threats.sort((a, b) => a.position.distanceTo(owner.position) - b.position.distanceTo(owner.position))[0]
    if (enemy && this.inv.count('totem_of_undying')) { await this.fight(enemy); return }
    this.target = null
    this.mine.cancel()
    const d = bot.entity.position.distanceTo(owner.position)
    const keep = Number(this.cfg.followDistance) || 3
    if (d > (Number(this.cfg.flyAbove) || 24)) { await this.travel(owner.position.clone(), name); return }
    this.phase = `following ${name}`
    if (d > keep + 1) bot.pathfinder.setGoal(new goals.GoalFollow(owner, keep), true)
    else if (bot.pathfinder.goal) bot.pathfinder.setGoal(null)
    await this.inv.maybeEat()
    await sleep(200)
  }

  /** Picture mode: get to our dot and stay on it, facing the way the picture says. */
  async formationStep () {
    const bot = this.bot
    const spot = this.army.formationSpot(this.runner.id)
    if (!spot) { this.phase = 'spare (picture is full)'; await this.idleChores(); await sleep(500); return }
    const stillForm = () => this.army.mode !== 'formation'
    const me = bot.entity.position
    if (spot.air) {
      // Hover with VolytraFly
      if (!this.fly.flying && !this.fly.hasElytra()) { this.phase = 'needs an elytra for sky pictures'; await sleep(2000); return }
      if (!this.fly.active || !this.fly.flying || me.distanceTo(spot.pos) > 0.5) {
        this.phase = `flying to dot ${spot.index + 1}`
        this.travelling = true
        try { await this.fly.flyTo(spot.pos, 0.3, stillForm) } catch (e) { this.log(`Formation: ${e.message}`) } finally { this.travelling = false }
        return
      }
      this.fly.target = spot.pos.clone()
      // Keep the elytra going: swap to a spare before it breaks
      const torso = bot.inventory.slots[6]
      if (torso && torso.name === 'elytra' && torso.maxDurability && torso.maxDurability - (torso.durabilityUsed || 0) <= 12) {
        if (!await this.fly.wearElytra()) { this.log('Elytra nearly broken and no spare, coming down.'); await this.fly.land() }
      }
    } else {
      const g = this.groundAt(Math.floor(spot.pos.x), Math.floor(spot.pos.z), Math.floor(spot.pos.y))
      const dest = new Vec3(spot.pos.x, g != null ? g : spot.pos.y, spot.pos.z)
      const off = Math.hypot(me.x - dest.x, me.z - dest.z)
      if (off > 0.6 || Math.abs(me.y - dest.y) > 1.5 || this.fly.active) {
        this.phase = `going to dot ${spot.index + 1}`
        this.travelling = true
        try { await this.travel(dest, 'formation', stillForm, true) } finally { this.travelling = false }
        return
      }
      // Stand in the middle of the block
      if (off > 0.15 && bot.entity.onGround) bot.entity.position.set(dest.x, me.y, dest.z)
    }
    this.phase = `in formation (dot ${spot.index + 1})`
    if (Math.abs(bot.entity.yaw - spot.yaw) > 0.05 || Math.abs(bot.entity.pitch) > 0.05) { try { await bot.look(spot.yaw, 0, true) } catch (e) {} }
    if (!spot.air) await this.inv.maybeEat()
    await sleep(250)
  }

  dbg (msg) { if (process.env.SKY_DEBUG) this.log(`[debug] ${msg}`) }

  async fight (target) {
    const bot = this.bot
    if (this.target !== target) {
      this.target = target
      const msg = `Engaging ${target.username} at ${target.position.floored()}`
      if (msg !== this.lastEnemyLog) { this.log(msg); this.lastEnemyLog = msg }
      this.runner.army.onEngage(this.runner, target.username)
    }
    this.phase = `fighting ${target.username}`
    if (Date.now() - (this.lastArmorCheck || 0) > 2000) { this.lastArmorCheck = Date.now(); await this.inv.wearArmor() } // AutoArmor
    if (this.fly.active) await this.fly.land()
    if (bot.inventory.slots[6] && bot.inventory.slots[6].name === 'elytra') await this.fly.wearChestplate()

    // Heal first if we're low
    if ((bot.health || 20) <= (Number(this.cfg.gappleBelow) || 14)) {
      if (await this.inv.maybeEat()) return
    }
    // Armor about to break mid-fight: a quick XP burst
    if (this.inv.armorWorst() < 0.2 && this.inv.count('experience_bottle')) { await this.inv.mend(0.35, 8); return }

    const dist = target.position.distanceTo(bot.entity.position)
    const range = Number(this.cfg.acRange) || 5
    // AutoLog
    const why = shouldLog(bot, this.inv, this.cfg)
    if (why) {
      this.log(`AutoLog: leaving (${why}), back in ${Number(this.cfg.alReconnect) || 30}s.`)
      this.runner.autoLog(Number(this.cfg.alReconnect) || 30)
      return
    }
    // With no working crystals it's a sword fight: get close
    const melee = this.aura.stuck || !this.inv.count('end_crystal')
    const engage = melee ? 3 : range + 1
    // Chase, but never out of the area
    if (dist > engage) {
      this.mine.cancel()
      if (Date.now() - this.lastChaseGoal > 500) {
        this.lastChaseGoal = Date.now()
        bot.pathfinder.setGoal(new goals.GoalFollow(target, melee ? 1.5 : Math.max(2, range - 1.5)), true)
      }
      const free = this.army.mode === 'follow' || (this.army.focus && target.username && target.username.toLowerCase() === this.army.focus.name.toLowerCase())
      if (!free && !this.inArea(bot.entity.position, 4)) { bot.pathfinder.setGoal(null); this.target = null; return }
    } else {
      // In range: stand still and dig in (unless we're closing in because nothing worked from here)
      if (!this.closingIn && (bot.pathfinder.isMoving() || bot.pathfinder.goal)) bot.pathfinder.setGoal(null)
      // (a sword fight needs to move about, so only dig in when crystals are working)
      this.dbg(`in range d=${dist.toFixed(1)} melee=${melee} stuck=${this.aura.stuck} failed=${this.aura.failed.size}`)
      if (!melee && await this.blocks.feetPlace()) { await sleep(50); return }
      if (!melee && await this.blocks.selfTrap(target)) { await sleep(50); return }
    }

    // AutoCrystal (paused while eating/mending, like Argus "Pause")
    let did = 'none'
    if (!this.inv.busy) did = await this.aura.step(target)
    this.dbg(`aura -> ${did}`)
    const crystalsWork = !this.aura.stuck
    if (crystalsWork && (did === 'break' || did === 'place' || did === 'base')) { this.closingIn = false; await sleep(Number(this.cfg.tickMs) || 50); return }
    if (!crystalsWork && !this.warnedStuck) { this.warnedStuck = true; this.log('Crystals are not appearing (refused by the server?), using the sword as well.') }
    if (crystalsWork) this.warnedStuck = false

    // Sword (with Criticals): when crystals aren't doing anything this tick, and they're in reach
    if (dist <= 3.2 && Date.now() - this.lastSword > 640) {
      this.lastSword = Date.now()
      if (await this.inv.hold('netherite_sword') || await this.inv.hold('diamond_sword') || await this.inv.hold('iron_sword')) {
        try {
          await bot.lookAt(target.position.offset(0, 1.4, 0), true)
          if (this.cfg.crEnabled) criticalHit(bot)
          bot.attack(target)
        } catch (e) {}
        await sleep(Number(this.cfg.tickMs) || 50)
        return
      }
    }

    // Nothing to crystal right now: trap them, fill their holes, open up their surround, try an anchor
    if (dist <= range + 1) {
      if (await this.blocks.autoTrap(target)) { await sleep(50); return }
      if (await this.blocks.holeFill(target)) { await sleep(50); return }
      if (await this.anchor.step(target)) { await sleep(Number(this.cfg.aaDelay) || 50); return }
      if (did !== 'no crystals' && await this.mine.step(target)) { await sleep(50); return }
    }

    // Couldn't do anything from here (no crystal spot, out of sword reach): step closer
    if (dist > 2.5) {
      if (!this.closingIn || Date.now() - this.lastChaseGoal > 500) {
        this.lastChaseGoal = Date.now()
        bot.pathfinder.setGoal(new goals.GoalFollow(target, 2), true)
      }
      this.closingIn = true
    } else this.closingIn = false
    await sleep((Number(this.cfg.tickMs) || 50) + (load.lag > 25 ? Math.min(250, load.lag * 2) : 0)) // back off when the process is busy
  }
}

module.exports = { Brain }
