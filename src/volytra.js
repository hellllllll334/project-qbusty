// VolytraFly for Mineflayer.
// A port of the flight core of Volizray's VolytraFly Meteor addon (CC0, https://github.com/Volizray/VolytraFly-Addon):
//  - acceleration curve: start at "start speed", gain `step * (plateau - speed) / plateau` per tick up to "max speed"
//  - a short hold at start speed before accelerating (ACCELERATION_DELAY_TICKS)
//  - no-crash: looks ahead along the path and climbs over / slows for blocks
//  - no-unloaded-chunks: waits instead of flying into chunks the server hasn't sent yet
//  - anti-slam: eases the descent near the ground
//  - rubberband speed cap: if the server pulls the bot back 3 times in 3s, cap speed for 10s
//  - max height
//  - elytra management: swaps in a spare elytra before it breaks, and wears the chestplate again after landing (chest-swap)
// Like the builder's hover, it puts the bot where it should be each physics tick (so it hovers when stopped, no fireworks).
const { Vec3 } = require('vec3')

function sleep (ms) { return new Promise(resolve => setTimeout(resolve, ms)) }

const ACCELERATION_DELAY_TICKS = 4
const RUBBERBAND_TRIGGER_COUNT = 3
const RUBBERBAND_WINDOW_MS = 3000
const RUBBERBAND_CAP_TICKS = 200 // 10s
const CHESTPLATES = ['netherite_chestplate', 'diamond_chestplate', 'iron_chestplate', 'golden_chestplate', 'chainmail_chestplate', 'leather_chestplate']

function nextSpeedFor (speed, step, plateau, cap) {
  if (plateau <= 0) return Math.min(speed, cap)
  const gain = step * (Math.max(0, plateau - speed) / plateau)
  return Math.min(speed + gain, cap)
}

class VolytraFly {
  constructor (bot, cfg, log) {
    this.bot = bot
    this.cfg = cfg
    this.log = log
    this.active = false
    this.pos = null
    this.target = null
    this.speed = 0
    this.delay = 0
    this.vSpeed = 0
    this.rubberbands = []
    this.capTicks = 0
    this.capSpeed = 0
    this.waitingForChunks = false
    bot.on('physicsTick', () => { try { this._tick() } catch (e) {} })
    bot.on('forcedMove', () => this._onRubberband())
  }

  get flying () { return !!(this.bot.entity && this.bot.entity.elytraFlying) }
  get c () {
    const c = this.cfg
    return {
      start: Number(c.flyStartSpeed) || 2.999,
      max: Number(c.flyMaxSpeed) || 8,
      step: Number(c.flyAccelStep) || 0.3,
      plateau: Number(c.flyAccelPlateau) || 14.999,
      vMax: Number(c.flyVerticalSpeed) || 2.5,
      maxHeight: Number(c.flyMaxHeight) || 320,
      antiSlamDist: Number(c.flyAntiSlamDistance) || 10,
      antiSlamMin: Number(c.flyAntiSlamMinSpeed) || 0.2,
      cruise: Number(c.flyCruiseHeight) || 6,
      ...(this.override || {}) // e.g. Leave-spawn mode's speed cap
    }
  }

  _onRubberband () {
    if (!this.active) return
    this.pos = this.bot.entity.position.clone()
    // Same as VolytraFly: drop back to start speed, and cap if it keeps happening at this speed
    const now = Date.now()
    this.rubberbands = this.rubberbands.filter(t => now - t < RUBBERBAND_WINDOW_MS)
    this.rubberbands.push(now)
    if (this.rubberbands.length >= RUBBERBAND_TRIGGER_COUNT && this.capTicks <= 0) {
      this.capSpeed = Math.max(this.c.start, this.speed * 0.7)
      this.capTicks = RUBBERBAND_CAP_TICKS
      this.log(`Flight: server keeps pulling the bot back, capping speed at ${this.capSpeed.toFixed(2)} for 10s.`)
    }
    this.speed = Math.min(this.speed, this.c.start)
    this.delay = 0
  }

  _solid (x, y, z) {
    const b = this.bot.blockAt(new Vec3(x, y, z))
    if (b === null) return null // unloaded
    return b.boundingBox === 'block' || b.name === 'water' || b.name === 'lava' || b.name === 'cobweb'
  }

  // Gliding hitbox is 0.6 wide, 0.6 tall. Returns false if blocked, null if not loaded.
  _free (x, y, z) {
    for (const dx of [-0.3, 0.3]) {
      for (const dz of [-0.3, 0.3]) {
        for (const dy of [0, 0.6]) {
          const s = this._solid(x + dx, y + dy, z + dz)
          if (s === null) return null
          if (s) return false
        }
      }
    }
    return true
  }

  // No-crash: is the straight line from a to b clear (checked every 0.5 blocks)?
  _clearLine (a, b) {
    const d = b.minus(a)
    const len = d.norm()
    const n = Math.max(1, Math.ceil(len / 0.5))
    for (let i = 1; i <= n; i++) {
      const p = a.plus(d.scaled(i / n))
      const f = this._free(p.x, p.y, p.z)
      if (f !== true) return f
    }
    return true
  }

  _groundDistance (from, max) {
    for (let d = 0; d <= max; d += 0.5) {
      const s = this._solid(from.x, from.y - d - 0.01, from.z)
      if (s) return d
    }
    return max
  }

  _tick () {
    if (!this.active) return
    const bot = this.bot
    if (!this.flying) { this.pos = null; this.speed = 0; return }
    const c = this.c
    if (this.capTicks > 0) this.capTicks--
    const cur = this.pos || bot.entity.position.clone()
    const tgt = this.target || cur
    const dx = tgt.x - cur.x; const dz = tgt.z - cur.z
    const horiz = Math.hypot(dx, dz)

    // Horizontal speed: VolytraFly's curve, never overshooting the target
    if (horiz < 0.05) {
      this.speed = 0; this.delay = 0
    } else {
      const cap = Math.min(c.max, this.capTicks > 0 ? this.capSpeed : Infinity)
      if (this.speed < c.start) { this.speed = Math.min(c.start, cap); this.delay = 0 } else if (this.delay < ACCELERATION_DELAY_TICKS) this.delay++
      else this.speed = nextSpeedFor(this.speed, c.step, c.plateau, cap)
    }
    const hs = Math.min(horiz, this.speed)

    // Cruise a few blocks above the target while far away, then come straight down onto it
    let wantY = tgt.y + (horiz > 8 ? c.cruise : 0)
    wantY = Math.min(wantY, c.maxHeight)
    let vy = wantY - cur.y
    // Anti-slam: ease off the descent near the ground
    if (vy < 0) {
      const g = this._groundDistance(cur, c.antiSlamDist)
      if (g < c.antiSlamDist) {
        const allowed = c.antiSlamMin + (g / c.antiSlamDist) * (c.vMax - c.antiSlamMin)
        vy = Math.max(vy, -allowed)
      }
    }
    vy = Math.max(-c.vMax, Math.min(c.vMax, vy))

    let sx = horiz > 1e-6 ? dx / horiz * hs : 0
    let sz = horiz > 1e-6 ? dz / horiz * hs : 0
    // Speed cap on the whole move (climbing included), e.g. Leave-spawn mode's 1.6 b/t
    if (c.total) {
      const n = Math.hypot(sx, vy, sz)
      if (n > c.max) { const k = c.max / n; sx *= k; sz *= k; vy *= k }
    }
    let next = new Vec3(cur.x + sx, cur.y + vy, cur.z + sz)

    const clear = this._clearLine(cur, next)
    if (clear === null) {
      // No-unloaded-chunks: wait for the server to send them
      if (!this.waitingForChunks) this.log('Flight: waiting for chunks to load...')
      this.waitingForChunks = true
      next = cur.clone()
      this.speed = Math.min(this.speed, c.start)
    } else if (clear === false) {
      this.waitingForChunks = false
      // No-crash: try going up and over at a slower speed, then straight up, then stop
      const slow = Math.min(hs, 1)
      const over = new Vec3(cur.x + (horiz > 1e-6 ? dx / horiz * slow : 0), cur.y + Math.min(c.vMax, 1.5), cur.z + (horiz > 1e-6 ? dz / horiz * slow : 0))
      const up = new Vec3(cur.x, cur.y + Math.min(c.vMax, 1.5), cur.z)
      if (this._clearLine(cur, over) === true) next = over
      else if (this._clearLine(cur, up) === true) next = up
      else next = cur.clone()
      this.speed = Math.min(this.speed, c.start)
      this.delay = 0
    } else {
      this.waitingForChunks = false
    }
    bot.entity.position.set(next.x, next.y, next.z)
    bot.entity.velocity.set(0, 0, 0)
    this.pos = next.clone()
  }

  // ---------------------------------------------------------------- elytra handling
  _torso () { return this.bot.inventory.slots[this.bot.getEquipmentDestSlot('torso')] }
  _durabilityLeft (item) {
    if (!item) return 0
    const max = item.maxDurability || (this.bot.registry.itemsByName[item.name] || {}).maxDurability || 432
    return max - (item.durabilityUsed || 0)
  }

  async wearElytra () {
    const bot = this.bot
    const worn = this._torso()
    if (worn && worn.name === 'elytra' && this._durabilityLeft(worn) > 10) return true
    const elytras = bot.inventory.items().filter(i => i.name === 'elytra' && this._durabilityLeft(i) > 10)
      .sort((a, b) => this._durabilityLeft(b) - this._durabilityLeft(a))
    if (!elytras.length) return false
    await bot.equip(elytras[0], 'torso')
    return true
  }

  /** Chest-swap: put the best chestplate back on (for fighting). */
  async wearChestplate () {
    const bot = this.bot
    const worn = this._torso()
    if (worn && CHESTPLATES.includes(worn.name)) return true
    for (const name of CHESTPLATES) {
      const it = bot.inventory.items().find(i => i.name === name)
      if (it) { await bot.equip(it, 'torso'); return true }
    }
    return false
  }

  hasElytra () {
    const worn = this._torso()
    return (worn && worn.name === 'elytra') || this.bot.inventory.items().some(i => i.name === 'elytra' && this._durabilityLeft(i) > 10)
  }

  async takeoff () {
    const bot = this.bot
    if (!await this.wearElytra()) throw new Error('no usable elytra')
    for (let attempt = 0; attempt < 6 && !this.flying; attempt++) {
      if (bot.entity.onGround) {
        bot.setControlState('jump', true)
        await bot.waitForTicks(2)
        bot.setControlState('jump', false)
      }
      for (let t = 0; t < 20 && bot.entity.velocity.y >= 0; t++) await bot.waitForTicks(1)
      try { await bot.elytraFly() } catch (e) {}
      for (let t = 0; t < 10 && !this.flying; t++) await bot.waitForTicks(1)
    }
    if (!this.flying) throw new Error('could not open the elytra (roof above?)')
    this.pos = bot.entity.position.clone()
    this.target = this.pos.clone()
    this.speed = 0
    this.delay = 0
    this.active = true
  }

  /** Fly to p and hover there. `abort()` returning true stops early. */
  async flyTo (p, closeEnough = 1, abort = () => false) {
    if (!this.active || !this.flying) await this.takeoff()
    this.target = p.clone()
    const start = Date.now()
    const timeoutMs = 20000 + this.bot.entity.position.distanceTo(p) / Math.max(0.5, this.c.start) * 50 * 3
    while (this.bot.entity.position.distanceTo(p) > closeEnough) {
      if (abort()) { this.hold(); return false }
      if (!this.flying) { await this.takeoff(); this.target = p.clone() }
      // Swap to a spare elytra before this one breaks
      const worn = this._torso()
      if (worn && worn.name === 'elytra' && this._durabilityLeft(worn) <= 10) {
        this.log('Elytra almost broken, swapping to a spare...')
        if (!await this.wearElytra()) { this.log('No spare elytra, landing.'); await this.land(); return false }
      }
      if (Date.now() - start > timeoutMs) throw new Error(`couldn't fly to ${p.floored()}`)
      await sleep(50)
    }
    return true
  }

  hold () { if (this.active) this.target = (this.pos || this.bot.entity.position).clone() }

  /** Come down onto the ground, close the elytra and wear the chestplate again. */
  async land () {
    const bot = this.bot
    if (this.active && this.flying) {
      let ground = null
      for (let y = Math.floor(bot.entity.position.y); y > bot.entity.position.y - 80; y--) {
        const s = this._solid(bot.entity.position.x, y, bot.entity.position.z)
        if (s) { ground = y + 1; break }
      }
      if (ground != null) {
        try { await this.flyTo(new Vec3(bot.entity.position.x, ground + 0.4, bot.entity.position.z), 0.5) } catch (e) {}
      }
    }
    this.active = false
    this.pos = null
    this.target = null
    for (let t = 0; t < 40 && !bot.entity.onGround; t++) await bot.waitForTicks(1)
    try { await this.wearChestplate() } catch (e) {}
  }
}

module.exports = { VolytraFly, sleep, CHESTPLATES }
