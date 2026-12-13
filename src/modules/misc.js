// Small modules rebuilt after Argus Client: AntiBot, AutoLog, Criticals, AutoArmor.
const C = require('./common')
const { enchantsOf } = require('../enchants')

/** AntiBot: ignore fake players some anti-cheats spawn (not in the tab list, or names that can't be real). */
function isFakePlayer (bot, entity, cfg) {
  if (cfg.abEnabled === false) return false
  const name = entity.username
  if (!name || !bot.players[name]) return true
  if (!/^[A-Za-z0-9_]{1,16}$/.test(name)) return true // IllegalChars
  if (bot.players[name].entity !== entity) return true
  return false
}

/**
 * AutoLog: leave when about to die (Health 12, TotemCount 0 by default), and come back after Reconnect seconds.
 * Off by default (an army normally fights to the end).
 */
function shouldLog (bot, inv, cfg) {
  if (!cfg.alEnabled) return null
  const hp = C.healthOf(bot, bot.entity)
  const totems = inv.count('totem_of_undying')
  if (hp <= (Number(cfg.alHealth) || 12) && totems <= (Number(cfg.alTotems) || 0)) return `health ${Math.round(hp)}, ${totems} totems`
  return null
}

/** Criticals (Packet mode): two tiny "jumps" before the hit make it a critical. OnlyWeapon. */
function criticalHit (bot) {
  if (!bot.entity.onGround) return
  const p = bot.entity.position
  for (const dy of [0.0625, 0]) {
    bot._client.write('position', { x: p.x, y: p.y + dy, z: p.z, onGround: false, flags: { onGround: false, hasHorizontalCollision: false } })
  }
}

/** AutoArmor score: prefer netherite, then the most protection; Blast Protection on the leggings (Argus "Blast: Legs"). */
function armorScore (item, slot) {
  if (!item) return -1
  const tier = /^netherite_/.test(item.name) ? 5 : /^diamond_/.test(item.name) ? 4 : /^iron_/.test(item.name) ? 3 : /^(chainmail|golden|turtle)_/.test(item.name) ? 2 : 1
  let score = tier * 100
  for (const e of enchantsOf(item)) {
    const n = e.name
    if (n === 'protection') score += e.lvl * 5
    if (n === 'blast_protection') score += e.lvl * (slot === 'legs' ? 8 : 3)
    if (n === 'mending') score += 6
    if (n === 'binding_curse') score -= 200
  }
  if (item.maxDurability) score += 10 * (1 - (item.durabilityUsed || 0) / item.maxDurability)
  return score
}

module.exports = { isFakePlayer, shouldLog, criticalHit, armorScore }
