// Explosion damage maths (end crystals: power 6, respawn anchors: power 5), vanilla formula.
const { Vec3 } = require('vec3')

const ARMOR = {
  netherite: { head: 3, chest: 8, legs: 6, feet: 3, tough: 3 },
  diamond: { head: 3, chest: 8, legs: 6, feet: 3, tough: 2 },
  iron: { head: 2, chest: 6, legs: 5, feet: 2, tough: 0 },
  chainmail: { head: 2, chest: 5, legs: 4, feet: 1, tough: 0 },
  golden: { head: 2, chest: 5, legs: 3, feet: 1, tough: 0 },
  leather: { head: 1, chest: 3, legs: 2, feet: 1, tough: 0 },
  turtle: { head: 2, chest: 0, legs: 0, feet: 0, tough: 0 }
}
const PART = { helmet: 'head', chestplate: 'chest', leggings: 'legs', boots: 'feet' }
// Argus "AssumeBestArmor": full netherite, Protection IV with Blast Protection IV leggings
const BEST = { armor: 20, tough: 12, epf: 18 }

const { enchLevel } = require('./enchants')

function armorStats (items, assumeEnemy) {
  let armor = 0; let tough = 0; let epf = 0; let pieces = 0
  for (const it of items) {
    if (!it) continue
    const m = /^(\w+?)_(helmet|chestplate|leggings|boots)$/.exec(it.name)
    if (!m || !ARMOR[m[1]]) continue
    pieces++
    armor += ARMOR[m[1]][PART[m[2]]]
    tough += ARMOR[m[1]].tough
    epf += enchLevel(it, 'blast_protection') * 2 + enchLevel(it, 'protection')
  }
  // Other players' enchantments often aren't sent: assume a normal PvP kit
  if (assumeEnemy && epf === 0 && pieces) epf = Math.min(20, pieces * 4 + 2)
  return { armor, tough, epf: Math.min(20, epf) }
}

class DamageCalc {
  constructor (bot) {
    this.bot = bot
    this.cache = new Map()
    this.cacheTick = -1
  }

  newTick (tick) { if (tick !== this.cacheTick) { this.cache.clear(); this.cacheTick = tick } }

  _blocks (x, y, z, ignore) {
    const k = `${x},${y},${z}`
    if (ignore && ignore.has(k)) return false
    let v = this.cache.get(k)
    if (v === undefined) {
      const b = this.bot.blockAt(new Vec3(x, y, z))
      v = !!b && b.boundingBox === 'block'
      this.cache.set(k, v)
    }
    return v
  }

  rayClear (from, to, ignore) {
    const d = to.minus(from)
    const n = Math.max(1, Math.ceil(d.norm() / 0.3))
    for (let i = 0; i < n; i++) {
      const p = from.plus(d.scaled(i / n))
      if (this._blocks(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z), ignore)) return false
    }
    return true
  }

  exposure (center, pos, width, height, ignore) {
    let seen = 0; let total = 0
    for (let ix = 0; ix <= 2; ix++) {
      for (let iy = 0; iy <= 2; iy++) {
        for (let iz = 0; iz <= 2; iz++) {
          const p = new Vec3(pos.x - width / 2 + width * ix / 2, pos.y + height * iy / 2, pos.z - width / 2 + width * iz / 2)
          total++
          if (this.rayClear(p, center, ignore)) seen++
        }
      }
    }
    return seen / total
  }

  /** Damage an explosion of `power` at `center` does to a player standing at `pos` (hard difficulty, after armor). */
  damage (center, pos, stats, ignore, power = 6) {
    const dist = pos.distanceTo(center) / (power * 2)
    if (dist > 1) return 0
    const impact = (1 - dist) * this.exposure(center, pos, 0.6, 1.8, ignore)
    let dmg = Math.floor((impact * impact + impact) / 2 * 7 * (power * 2) + 1)
    dmg *= 1.5
    const f = Math.min(20, Math.max(stats.armor / 5, stats.armor - dmg / (2 + stats.tough / 4)))
    dmg *= 1 - f / 25
    dmg *= 1 - stats.epf / 25
    return Math.max(0, dmg)
  }
}

function selfArmor (bot) {
  const s = bot.inventory.slots
  return armorStats([s[5], s[6], s[7], s[8]], false)
}
function enemyArmor (entity, assumeBest) {
  if (assumeBest) return BEST
  const eq = entity.equipment || []
  return armorStats([eq[2], eq[3], eq[4], eq[5]], true)
}
function isCrystal (e) { return !!e && (e.name === 'end_crystal' || e.name === 'ender_crystal') }

module.exports = { DamageCalc, armorStats, selfArmor, enemyArmor, isCrystal, BEST }
