// Obsidian modules, rebuilt after Argus Client's FeetPlace, SelfTrap, AutoTrap and HoleFill.
// Each call places at most `blocksPerTick` blocks so the server doesn't flag it.
const { Vec3 } = require('vec3')
const C = require('./common')

class BlockModules {
  constructor (bot, cfg, log, inv, predictor) {
    this.bot = bot
    this.cfg = cfg
    this.log = log
    this.inv = inv
    this.predictor = predictor
    this.recent = new Map() // block key -> time we tried it (don't spam the same spot)
  }

  get bpt () { return Math.max(1, Math.round(Number(this.cfg.blocksPerTick) || 2)) }

  async _placeList (list) {
    let n = 0
    for (const bp of list) {
      if (n >= this.bpt) break
      const k = `${bp.x},${bp.y},${bp.z}`
      if (Date.now() - (this.recent.get(k) || 0) < 250) continue
      const b = this.bot.blockAt(bp)
      if (!C.isReplaceable(b)) continue
      if (!C.placeRef(this.bot, bp)) continue
      this.recent.set(k, Date.now())
      if (this.recent.size > 300) this.recent.delete(this.recent.keys().next().value)
      if (await C.placeBlockAt(this.bot, this.inv, bp, 'obsidian')) n++
    }
    return n
  }

  feetBlocks () {
    const feet = this.bot.entity.position.floored()
    return C.DIRS4.map(([dx, dz]) => feet.offset(dx, 0, dz))
  }

  surrounded () {
    return this.feetBlocks().every(p => { const b = this.bot.blockAt(p); return !b || C.isSolid(b) })
  }

  /**
   * FeetPlace: obsidian round our feet.
   * Center: steps to the middle of the block first. Flatten: puts support under a ring spot that has none.
   */
  async feetPlace () {
    const bot = this.bot
    if (this.cfg.fpEnabled === false || !bot.entity.onGround || !this.inv.count('obsidian')) return 0
    if (this.surrounded()) return 0
    const feet = bot.entity.position.floored()
    if (this.cfg.fpCenter !== false) {
      const cx = feet.x + 0.5; const cz = feet.z + 0.5
      const off = Math.hypot(bot.entity.position.x - cx, bot.entity.position.z - cz)
      if (off > 0.15 && off < 0.6) { bot.entity.position.set(cx, bot.entity.position.y, cz); bot.entity.velocity.set(0, bot.entity.velocity.y, 0) }
    }
    const list = []
    for (const p of this.feetBlocks()) {
      if (C.isSolid(bot.blockAt(p))) continue
      if (this.cfg.fpFlatten !== false && !C.placeRef(bot, p)) list.push(p.offset(0, -1, 0))
      list.push(p)
    }
    return this._placeList(list)
  }

  /** SelfTrap: when an enemy is within EnemyRange (3), cover our head and face. OnlyHole: only while surrounded. */
  async selfTrap (enemy) {
    const bot = this.bot
    if (!this.cfg.stEnabled || !enemy || !this.inv.count('obsidian')) return 0
    if (enemy.position.distanceTo(bot.entity.position) > (Number(this.cfg.stEnemyRange) || 3)) return 0
    if (this.cfg.stOnlyHole && !this.surrounded()) return 0
    const head = bot.entity.position.floored().offset(0, 1, 0)
    const list = C.DIRS4.map(([dx, dz]) => head.offset(dx, 0, dz))
    list.push(head.offset(0, 1, 0))
    return this._placeList(list)
  }

  /**
   * AutoTrap: trap the target. Face (ring at head height) and Head (block above) on by default,
   * Legs (ring at feet) and AntiStep (ring above the face ring) optional. Range 5.
   */
  async autoTrap (target) {
    const bot = this.bot
    if (!this.cfg.atEnabled || !target || !this.inv.count('obsidian')) return 0
    if (C.eyes(bot).distanceTo(target.position) > (Number(this.cfg.atRange) || 5) + 1) return 0
    if (this.cfg.atIgnoreNakeds && C.isNaked(target)) return 0
    const feet = target.position.floored()
    const list = []
    const ring = (y) => C.DIRS4.map(([dx, dz]) => feet.offset(dx, y, dz))
    if (this.cfg.atLegs) list.push(...ring(0))
    if (this.cfg.atFace !== false) {
      // Face blocks need something to sit on: add the leg block under any that has no support
      for (const p of ring(1)) {
        if (!C.placeRef(bot, p) && !this.cfg.atLegs) list.push(p.offset(0, -1, 0))
        list.push(p)
      }
    }
    if (this.cfg.atAntiStep) list.push(...ring(2))
    if (this.cfg.atHead !== false) {
      const head = feet.offset(0, 2, 0)
      // Nothing touching the head spot: put a helper block on top of a face block first
      if (!C.placeRef(bot, head) && !this.cfg.atAntiStep) list.push(...ring(2).slice(0, 1))
      list.push(head)
    }
    const reach = (p) => C.eyes(bot).distanceTo(p.offset(0.5, 0.5, 0.5)) <= (Number(this.cfg.atRange) || 5)
    return this._placeList(list.filter(reach))
  }

  /** A safe 1x1 hole (obsidian/bedrock all round and under) with its top at bp. */
  _isHole (bp) {
    const bot = this.bot
    const at = bot.blockAt(bp); const up = bot.blockAt(bp.offset(0, 1, 0)); const up2 = bot.blockAt(bp.offset(0, 2, 0))
    if (!C.isAir(at) || !C.isAir(up) || !C.isAir(up2)) return false
    const below = bot.blockAt(bp.offset(0, -1, 0))
    if (!below || !C.SOLID_SAFE.has(below.name)) return false
    return C.DIRS4.every(([dx, dz]) => { const b = bot.blockAt(bp.offset(dx, 0, dz)); return b && C.SOLID_SAFE.has(b.name) })
  }

  /** HoleFill: fill safe holes near the target so it can't hide in them. Range 4, SmartRange 1.5 around the target. */
  async holeFill (target) {
    const bot = this.bot
    if (!this.cfg.hfEnabled || !target || !this.inv.count('obsidian')) return 0
    const range = Number(this.cfg.hfRange) || 4
    const vr = Number(this.cfg.hfVerticalRange) || 3
    const tp = this.predictor.predict(target, 4)
    const smart = Number(this.cfg.hfSmartRange) || 1.5
    const me = bot.entity.position.floored()
    const list = []
    const r = Math.ceil(range)
    for (let dx = -r; dx <= r; dx++) {
      for (let dy = -vr; dy <= vr; dy++) {
        for (let dz = -r; dz <= r; dz++) {
          const bp = me.offset(dx, dy, dz)
          if (bp.equals(me)) continue // never our own hole
          if (C.eyes(bot).distanceTo(bp.offset(0.5, 0.5, 0.5)) > range + 0.5) continue
          if (new Vec3(bp.x + 0.5, bp.y, bp.z + 0.5).distanceTo(tp) > smart + 1) continue
          if (bp.equals(target.position.floored())) continue // they're already in it
          if (this._isHole(bp)) list.push(bp)
        }
      }
    }
    return this._placeList(list)
  }
}

module.exports = { BlockModules }
