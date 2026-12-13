// AutoCrystal, rebuilt for Mineflayer after Argus Client's AutoCrystal (same behaviour and default settings):
//  - separate Place and Break damage rules (Place: MinDamage 6 / MaxSelfDamage 12 / DamageRatio 1x,
//    Break: MinDamage 3 / MaxSelfDamage 8), AntiSuicide
//  - lethality: a crystal that kills the target (no totem in hand) ignores the min/max rules
//  - FacePlace below Health 4 or when their lowest armor piece is at/below ArmorThreshold 10% (min damage 0.6)
//  - Extrapolation: aims at where the target will be in N ticks (default 4)
//  - Instant break of our own crystals, Await (don't stack places), TicksExisted 2 for crystals we didn't place,
//    attack Factor, Weakness switch to a sword
//  - Range 6 / WallRange (no line of sight), TargetRange 12, AntiFriendKill, IgnoreNakeds, AssumeBestArmor
//  - BasePlace: obsidian next to the target when there's no spot (Delay 500ms)
//  - uses crystals from the off-hand when Offhand holds them (no hotbar switch)
const { Vec3 } = require('vec3')
const { DamageCalc, selfArmor, enemyArmor, isCrystal } = require('../crystal')
const C = require('./common')

const BASE_OK = new Set(['obsidian', 'bedrock'])

class AutoCrystal {
  constructor (bot, cfg, log, inv, predictor) {
    this.bot = bot
    this.cfg = cfg
    this.log = log
    this.inv = inv
    this.predictor = predictor
    this.calc = new DamageCalc(bot)
    this.tick = 0
    this.lastPlace = 0
    this.lastBreak = 0
    this.lastBase = 0
    this.placed = new Map() // crystal block key -> time placed
    this.failed = new Map() // crystal block key -> { n, until } spots where our crystal never showed up
    this.lastSpawnSeen = 0
    this.awaiting = null // { key, time }
    this.born = new Map() // crystal entity id -> tick it spawned
    this.hits = new Map()
    this.target = null
    this.friends = () => []
    bot.on('physicsTick', () => { this.tick++ })
    bot.on('entitySpawn', (e) => {
      if (!isCrystal(e)) return
      this.born.set(e.id, this.tick)
      const k = keyOf(e.position)
      this.failed.delete(k)
      this.lastSpawnSeen = Date.now()
      if (this.awaiting && this.awaiting.key === k) this.awaiting = null
      // Instant: hit our own crystal the moment it appears
      if (this.cfg.acInstant !== false && this.target && this.placed.has(k) && Date.now() - this.placed.get(k) < 1000) {
        const d = this._evalCrystal(e.position)
        if (d && !this._reject('hit', d)) this._hit(e)
      }
    })
    bot.on('entityGone', (e) => { this.born.delete(e.id); this.hits.delete(e.id) })
  }

  get s () {
    const c = this.cfg
    const n = (k, d) => { const v = Number(c[k]); return Number.isFinite(v) ? v : d }
    return {
      placeMin: n('acPlaceMinDamage', 6),
      placeMaxSelf: n('acPlaceMaxSelfDamage', 12),
      ratio: n('acDamageRatio', 1),
      breakMin: n('acBreakMinDamage', 3),
      breakMaxSelf: n('acBreakMaxSelfDamage', 8),
      placeDelay: n('acPlaceDelay', 0),
      breakDelay: n('acBreakDelay', 0),
      factor: Math.max(1, Math.round(n('acAttackFactor', 1))),
      range: n('acRange', 5),
      wallRange: n('acWallRange', 4),
      targetRange: n('acTargetRange', 12),
      faceHealth: n('acFacePlaceHealth', 4),
      faceArmor: n('acFacePlaceArmor', 10),
      facePlace: c.acFacePlace !== false,
      predict: c.acExtrapolation !== false ? n('acPredictTicks', 4) : 0,
      ticksExisted: n('acTicksExisted', 2),
      antiSuicide: c.acAntiSuicide !== false,
      await: c.acAwait !== false,
      basePlace: c.acBasePlace !== false,
      baseDelay: n('acBasePlaceDelay', 500),
      assumeBest: !!c.acAssumeBestArmor,
      friendMax: n('maxFriendDamage', 6)
    }
  }

  get eyes () { return C.eyes(this.bot) }

  /** Placing but nothing ever spawns: crystals aren't working here right now. */
  get stuck () {
    const now = Date.now()
    this.attempts = (this.attempts || []).filter(t => now - t < 8000)
    return this.attempts.length >= 3 && now - this.lastSpawnSeen > 8000
  }

  // ------------------------------------------------------------------ rules (Argus CrystalDamagePolicy)
  _minDamage (policy, ctx) {
    const s = this.s
    if (s.facePlace) {
      if (ctx.tHealth <= s.faceHealth) return 0.6
      if (C.armorPercent(this.target) <= s.faceArmor) return 0.6
    }
    const inPortal = this.bot.blockAt(this.target.position.floored())
    if (inPortal && inPortal.name === 'nether_portal') return 0.6
    return Math.min(policy === 'hit' ? s.breakMin : s.placeMin, ctx.tHealth)
  }

  _reject (policy, d) {
    const s = this.s
    const selfHp = C.healthOf(this.bot, this.bot.entity)
    const offTotem = (this.bot.inventory.slots[45] || {}).name === 'totem_of_undying'
    if (s.antiSuicide && d.sD >= selfHp && !(d.kill && offTotem)) return true
    if (d.hurtsFriend) return true
    if (d.kill) return false
    if (policy === 'place' && d.sD > 0 && d.tD / d.sD < s.ratio) return true
    if (d.tD < d.tHealth) {
      if (d.tD < this._minDamage(policy, d)) return true
      if (d.sD > (policy === 'hit' ? s.breakMaxSelf : s.placeMaxSelf)) return true
    }
    return false
  }

  _evalCrystal (center, ignore) {
    const t = this.target
    if (!t) return null
    const tD = this.calc.damage(center, this.tPos, this.tStats, ignore)
    const sD = this.calc.damage(center, this.bot.entity.position, this.sStats, ignore)
    const tHealth = C.healthOf(this.bot, t)
    return { tD, sD, tHealth, kill: tD >= tHealth && !C.holdsTotem(t), hurtsFriend: this._hurtsFriend(center, ignore) }
  }

  _hurtsFriend (center, ignore) {
    const s = this.s
    for (const f of this.friends()) {
      if (f.position.distanceTo(center) > 12) continue
      const d = this.calc.damage(center, f.position, enemyArmor(f), ignore)
      if (d >= s.friendMax || d >= C.healthOf(this.bot, f)) return true // AntiFriendKill
    }
    return false
  }

  _inReach (point) {
    const s = this.s
    const d = this.eyes.distanceTo(point)
    if (d > s.range) return false
    if (d > s.wallRange && !this.calc.rayClear(this.eyes, point)) return false
    return true
  }

  _hit (e) {
    const now = Date.now()
    if (now - (this.hits.get(e.id) || 0) < 100) return
    this.hits.set(e.id, now)
    const bot = this.bot
    // Weakness: punch with a sword so the crystal actually breaks
    if (C.hasEffect(bot, 'weakness') && !C.hasEffect(bot, 'strength')) {
      const sword = bot.inventory.items().find(i => /_sword$/.test(i.name))
      if (sword) this.inv.hold(sword.name)
    }
    for (let i = 0; i < this.s.factor; i++) { try { bot.attack(e, i === 0) } catch (err) {} }
    this.lastBreak = now
  }

  /** One AutoCrystal tick against target. Returns 'break' | 'place' | 'base' | 'wait' | 'none' | 'no crystals'. */
  async step (target) {
    const bot = this.bot
    const s = this.s
    this.target = target
    this.calc.newTick(this.tick)
    this.tPos = s.predict ? this.predictor.predict(target, s.predict) : target.position
    this.tStats = enemyArmor(target, s.assumeBest)
    this.sStats = selfArmor(bot)
    const now = Date.now()

    // Break
    if (now - this.lastBreak >= s.breakDelay) {
      let best = null
      for (const e of Object.values(bot.entities)) {
        if (!isCrystal(e) || !this._inReach(e.position)) continue
        const own = this.placed.has(keyOf(e.position))
        if (!own && this.tick - (this.born.get(e.id) ?? -99) < s.ticksExisted) continue
        const d = this._evalCrystal(e.position)
        if (!d || this._reject('hit', d)) continue
        if (!best || (d.kill && !best.d.kill) || d.tD > best.d.tD) best = { e, d }
      }
      if (best) { this._hit(best.e); return 'break' }
    }

    // Place
    if (now - this.lastPlace < s.placeDelay) return 'wait'
    if (this.awaiting && now - this.awaiting.time >= 300) {
      // Our last crystal never appeared (place refused / anti-cheat): skip that spot for a bit
      const f = this.failed.get(this.awaiting.key) || { n: 0, until: 0 }
      f.n++
      f.until = now + Math.min(10000, 500 * f.n * f.n)
      this.failed.set(this.awaiting.key, f)
      this.awaiting = null
    }
    if (s.await && this.awaiting && now - this.awaiting.time < 300) return 'wait'
    const off = bot.inventory.slots[45]
    const offhandCrystals = off && off.name === 'end_crystal'
    if (!offhandCrystals && !this.inv.count('end_crystal')) return 'no crystals'
    const spot = this.bestSpot()
    if (spot) {
      await this._place(spot.base, offhandCrystals)
      return 'place'
    }

    // BasePlace
    if (s.basePlace && now - this.lastBase >= s.baseDelay && this.inv.count('obsidian')) {
      const bp = this.baseSpot()
      if (bp) {
        this.lastBase = now
        await C.placeBlockAt(bot, this.inv, bp, 'obsidian')
        return 'base'
      }
    }
    return 'none'
  }

  _validBase (bp) {
    const bot = this.bot
    const b = bot.blockAt(bp)
    if (!b || !BASE_OK.has(b.name)) return false
    const up = bot.blockAt(bp.offset(0, 1, 0))
    if (!C.isAir(up)) return false
    if (this.cfg.acOldPlace) { const up2 = bot.blockAt(bp.offset(0, 2, 0)); if (!C.isAir(up2)) return false } // "1.12"
    const cx = bp.x + 0.5; const cz = bp.z + 0.5
    return !Object.values(bot.entities).some(e => e !== bot.entity && (e.type === 'player' || isCrystal(e) || e.type === 'mob' || e.name === 'item') &&
      Math.abs(e.position.x - cx) < (isCrystal(e) ? 1 : 0.8) && Math.abs(e.position.z - cz) < (isCrystal(e) ? 1 : 0.8) &&
      e.position.y >= bp.y - 0.9 && e.position.y < bp.y + 3)
  }

  bestSpot () {
    const r = Math.ceil(this.s.range)
    const base = this.eyes.floored()
    let best = null
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dz = -r; dz <= r; dz++) {
          const bp = base.offset(dx, dy, dz)
          const center = bp.offset(0.5, 1, 0.5)
          if (center.distanceTo(this.tPos) > 12) continue
          if (!this._inReach(bp.offset(0.5, 1, 0.5)) || !this._validBase(bp)) continue
          const fl = this.failed.get(keyOf(center))
          if (fl && fl.until > Date.now()) continue
          const d = this._evalCrystal(center)
          if (!d || this._reject('place', d)) continue
          if (!best || (d.kill && !best.d.kill) || (d.kill === best.d.kill && (d.tD > best.d.tD + 0.01 || (Math.abs(d.tD - best.d.tD) <= 0.01 && d.sD < best.d.sD)))) best = { base: bp, d }
        }
      }
    }
    return best
  }

  baseSpot () {
    const feet = this.tPos.floored()
    let best = null
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        if (dx === 0 && dz === 0) continue
        for (let dy = -1; dy <= 0; dy++) {
          const bp = feet.offset(dx, dy, dz)
          const b = this.bot.blockAt(bp)
          if (!C.isReplaceable(b) || !C.isAir(this.bot.blockAt(bp.offset(0, 1, 0)))) continue
          if (!this._inReach(bp.offset(0.5, 0.5, 0.5)) || !C.placeRef(this.bot, bp) || C.playerIn(this.bot, bp)) continue
          const d = this._evalCrystal(bp.offset(0.5, 1, 0.5))
          if (!d || this._reject('place', d)) continue
          if (!best || d.tD > best.d.tD) best = { bp, d }
        }
      }
    }
    return best ? best.bp : null
  }

  async _place (base, offhand) {
    const bot = this.bot
    if (!offhand && !await this.inv.hold('end_crystal')) return
    const b = bot.blockAt(base)
    const k = keyOf(base.offset(0.5, 1, 0.5))
    this.lastPlace = Date.now()
    this.placed.set(k, Date.now())
    if (this.placed.size > 200) this.placed.delete(this.placed.keys().next().value)
    this.awaiting = { key: k, time: Date.now() }
    ;(this.attempts = this.attempts || []).push(Date.now())
    try {
      await bot.lookAt(base.offset(0.5, 1, 0.5), true)
      await C.useOn(bot, b, new Vec3(0, 1, 0), offhand ? 1 : 0)
    } catch (e) {}
  }
}

function keyOf (p) { return `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}` }

module.exports = { AutoCrystal, keyOf }
