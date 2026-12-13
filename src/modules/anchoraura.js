// AnchorAura, rebuilt after Argus Client's AnchorAura (Delay 50, Range 5, TargetRange 6, MinDamage 6,
// MaxSelfDamage 12, AntiSuicide): respawn anchors blow up (power 5) when used outside the Nether.
// Place an anchor next to the target, charge it with glowstone, then use it with anything else to detonate.
const { Vec3 } = require('vec3')
const { selfArmor, enemyArmor } = require('../crystal')
const C = require('./common')

class AnchorAura {
  constructor (bot, cfg, log, inv, calc, friends) {
    this.bot = bot
    this.cfg = cfg
    this.log = log
    this.inv = inv
    this.calc = calc
    this.friends = friends
    this.last = 0
  }

  usable () {
    const dim = String((this.bot.game && this.bot.game.dimension) || '')
    return this.cfg.aaEnabled !== false && !/nether/.test(dim) && this.inv.count('respawn_anchor') && this.inv.count('glowstone')
  }

  _ok (center, target, ignore) {
    const bot = this.bot
    const tD = this.calc.damage(center, target.position, enemyArmor(target, !!this.cfg.acAssumeBestArmor), ignore, 5)
    const sD = this.calc.damage(center, bot.entity.position, selfArmor(bot), ignore, 5)
    const tHp = C.healthOf(bot, target)
    const selfHp = C.healthOf(bot, bot.entity)
    if (this.cfg.aaAntiSuicide !== false && sD >= selfHp - 1) return null
    const kill = tD >= tHp && !C.holdsTotem(target)
    if (!kill && (tD < Math.min(Number(this.cfg.aaMinDamage) || 6, tHp) || sD > (Number(this.cfg.aaMaxSelfDamage) || 12))) return null
    for (const f of this.friends()) {
      if (f.position.distanceTo(center) < 10 && this.calc.damage(center, f.position, enemyArmor(f), ignore, 5) >= (Number(this.cfg.maxFriendDamage) || 6)) return null
    }
    return { tD, sD, kill }
  }

  async step (target) {
    const bot = this.bot
    if (!this.usable() || !target) return false
    if (Date.now() - this.last < (Number(this.cfg.aaDelay) || 50)) return false
    if (target.position.distanceTo(bot.entity.position) > (Number(this.cfg.aaTargetRange) || 6)) return false
    const range = Number(this.cfg.aaRange) || 5
    const eyes = C.eyes(bot)

    // An anchor already there (ours, half done): charge / detonate it
    const existing = bot.findBlocks({ point: target.position, matching: bot.registry.blocksByName.respawn_anchor.id, maxDistance: 3, count: 4 })
      .map(p => bot.blockAt(p)).filter(b => b && eyes.distanceTo(b.position.offset(0.5, 0.5, 0.5)) <= range)
    for (const b of existing) {
      const ignore = new Set([`${b.position.x},${b.position.y},${b.position.z}`])
      if (!this._ok(b.position.offset(0.5, 0.5, 0.5), target, ignore)) continue
      const charges = b.getProperties ? Number(b.getProperties().charges || 0) : 0
      this.last = Date.now()
      await bot.lookAt(b.position.offset(0.5, 0.5, 0.5), true)
      if (charges === 0) {
        if (!await this.inv.hold('glowstone')) return false
        await C.useOn(bot, b, new Vec3(0, 1, 0), 0, new Vec3(0.5, 1, 0.5))
      } else {
        // anything but glowstone detonates it
        if (!await this.inv.hold('totem_of_undying') && !await this.inv.hold('netherite_sword') && !await this.inv.hold('obsidian')) return false
        await C.useOn(bot, b, new Vec3(0, 1, 0), 0, new Vec3(0.5, 1, 0.5))
      }
      return true
    }

    // Place a new anchor at the best spot round them
    const feet = target.position.floored()
    let best = null
    for (let dx = -2; dx <= 2; dx++) {
      for (let dy = 0; dy <= 2; dy++) {
        for (let dz = -2; dz <= 2; dz++) {
          const bp = feet.offset(dx, dy, dz)
          if (eyes.distanceTo(bp.offset(0.5, 0.5, 0.5)) > range) continue
          if (!C.isReplaceable(bot.blockAt(bp)) || C.playerIn(bot, bp) || !C.placeRef(bot, bp)) continue
          const ignore = new Set([`${bp.x},${bp.y},${bp.z}`])
          const d = this._ok(bp.offset(0.5, 0.5, 0.5), target, ignore)
          if (d && (!best || (d.kill && !best.d.kill) || d.tD > best.d.tD)) best = { bp, d }
        }
      }
    }
    if (!best) return false
    this.last = Date.now()
    return C.placeBlockAt(bot, this.inv, best.bp, 'respawn_anchor')
  }
}

module.exports = { AnchorAura }
