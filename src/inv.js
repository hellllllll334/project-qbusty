// Inventory for a crystal PvP bot: hotbar layout, quick switching, auto-totem, gapples, XP mending, armor.
const { sleep } = require('./volytra')
const { armorScore } = require('./modules/misc')

// Default PvP kit: how many of each the bot keeps (restocks up to this), and the low mark that sends it home.
const DEFAULT_KIT = [
  { item: 'netherite_helmet', want: 1, low: 0, wear: 'head' },
  { item: 'netherite_chestplate', want: 1, low: 0, wear: 'torso' },
  { item: 'netherite_leggings', want: 1, low: 0, wear: 'legs' },
  { item: 'netherite_boots', want: 1, low: 0, wear: 'feet' },
  { item: 'elytra', want: 2, low: 0 },
  { item: 'totem_of_undying', want: 8, low: 2 },
  { item: 'end_crystal', want: 192, low: 24 },
  { item: 'obsidian', want: 64, low: 8 },
  { item: 'enchanted_golden_apple', want: 24, low: 3 },
  { item: 'experience_bottle', want: 128, low: 16 },
  { item: 'netherite_sword', want: 1, low: 0 },
  { item: 'netherite_pickaxe', want: 1, low: 0 },
  { item: 'respawn_anchor', want: 32, low: 0 },
  { item: 'glowstone', want: 64, low: 0 },
  { item: 'ender_pearl', want: 16, low: 0 }
]

// Where things go on the hotbar so switching is instant (slot number 0-8)
const HOTBAR = { netherite_sword: 0, end_crystal: 1, obsidian: 2, enchanted_golden_apple: 3, experience_bottle: 4, netherite_pickaxe: 5, totem_of_undying: 6, respawn_anchor: 7, glowstone: 8 }
const ARMOR_SLOTS = { head: 5, torso: 6, legs: 7, feet: 8 }
const OFFHAND = 45

class Inventory {
  constructor (bot, cfg, log) {
    this.bot = bot
    this.cfg = cfg
    this.log = log
    this.busy = false // eating / mending
  }

  get kit () { return Array.isArray(this.cfg.kit) && this.cfg.kit.length ? this.cfg.kit : DEFAULT_KIT }

  count (name) {
    const bot = this.bot
    let n = 0
    for (const it of bot.inventory.items()) if (it.name === name) n += it.count
    const off = bot.inventory.slots[OFFHAND]
    if (off && off.name === name) n += off.count
    for (const s of Object.values(ARMOR_SLOTS)) { const a = bot.inventory.slots[s]; if (a && a.name === name) n += a.count }
    return n
  }

  /** Items the kit wants more of (for restocking), as [{item, need}]. */
  missing () {
    return this.kit.map(k => ({ item: k.item, need: Math.max(0, k.want - this.count(k.item)) })).filter(m => m.need > 0)
  }

  /** What's below its low mark (the reason to go home), or null. */
  lowOn () {
    for (const k of this.kit) if (k.low > 0 && this.count(k.item) < k.low) return k.item
    if (this.armorWorst() < (Number(this.cfg.armorHomeBelow) || 0.15) && !this.count('experience_bottle')) return 'armor durability'
    return null
  }

  armorWorst () {
    let worst = 1
    for (const s of Object.values(ARMOR_SLOTS)) {
      const it = this.bot.inventory.slots[s]
      if (!it || it.name === 'elytra') continue
      const max = it.maxDurability || (this.bot.registry.itemsByName[it.name] || {}).maxDurability
      if (!max) continue
      worst = Math.min(worst, 1 - (it.durabilityUsed || 0) / max)
    }
    return worst
  }

  /** Hold an item in the main hand. Instant if it's on the hotbar. */
  async hold (name) {
    const bot = this.bot
    const held = bot.heldItem
    if (held && held.name === name) return true
    for (let i = 0; i < 9; i++) {
      const it = bot.inventory.slots[36 + i]
      if (it && it.name === name) { bot.setQuickBarSlot(i); return true }
    }
    const it = bot.inventory.items().find(x => x.name === name)
    if (!it) return false
    const slot = HOTBAR[name] != null ? HOTBAR[name] : 8
    try {
      await bot.moveSlotItem(it.slot, 36 + slot)
      bot.setQuickBarSlot(slot)
      return true
    } catch (e) {
      try { await bot.equip(it, 'hand'); return true } catch (e2) { return false }
    }
  }

  /** Put kit items in their hotbar slots (done at the restock station). */
  async sortHotbar () {
    const bot = this.bot
    for (const [name, slot] of Object.entries(HOTBAR)) {
      const at = bot.inventory.slots[36 + slot]
      if (at && at.name === name) continue
      // biggest stack of it that isn't already in its spot
      const it = bot.inventory.items().filter(x => x.name === name && x.slot !== 36 + slot).sort((a, b) => b.count - a.count)[0]
      if (!it) continue
      try { await bot.moveSlotItem(it.slot, 36 + slot) } catch (e) {}
      await sleep(60)
    }
  }

  /** AutoArmor: wear the best piece for each slot (netherite, protection, Blast Protection on the leggings). */
  async wearArmor (skipTorso = false) {
    const bot = this.bot
    const RE = { head: /_helmet$/, torso: /_chestplate$/, legs: /_leggings$/, feet: /_boots$/ }
    const PART = { head: 'head', torso: 'chest', legs: 'legs', feet: 'feet' }
    for (const slot of Object.keys(RE)) {
      if (skipTorso && slot === 'torso') continue
      const cur = bot.inventory.slots[ARMOR_SLOTS[slot]]
      if (slot === 'torso' && cur && cur.name === 'elytra') continue // flying: VolytraFly swaps it back
      const best = bot.inventory.items().filter(i => RE[slot].test(i.name)).sort((a, b) => armorScore(b, PART[slot]) - armorScore(a, PART[slot]))[0]
      if (best && armorScore(best, PART[slot]) > armorScore(cur, PART[slot]) + 1) {
        try { await bot.equip(best, slot) } catch (e) {
          if (Date.now() - (this.lastArmorErr || 0) > 60000) { this.lastArmorErr = Date.now(); this.log(`AutoArmor: couldn't put on ${best.name}: ${e.message}`) }
        }
      }
    }
  }

  /** Eat a gapple if health is low (or we have no absorption). */
  async maybeEat (force = false) {
    const bot = this.bot
    if (this.busy) return false
    const low = (bot.health || 20) <= (Number(this.cfg.gappleBelow) || 14)
    const hungry = (bot.food || 20) <= 14
    if (!force && !low && !hungry) return false
    const food = ['enchanted_golden_apple', 'golden_apple', 'golden_carrot', 'cooked_beef', 'bread', 'apple'].find(n => this.count(n))
    if (!food) return false
    this.busy = true
    try {
      await this.hold(food)
      await bot.consume()
      return true
    } catch (e) { return false } finally { this.busy = false }
  }

  /**
   * AutoExp (after Argus): throw XP bottles at our feet until armor is at StopAt % (100),
   * Frequency bottles per tick (1), Delay ticks between throws (2).
   */
  async mend (until = null, maxBottles = 64) {
    const bot = this.bot
    if (this.busy || !this.count('experience_bottle')) return false
    const stopAt = until != null ? until : (Number(this.cfg.xpStopAt) || 100) / 100
    if (this.armorWorst() >= stopAt) return false
    const freq = Math.max(1, Math.min(8, Math.round(Number(this.cfg.xpFrequency) || 1)))
    const xd = Number(this.cfg.xpDelay)
    const delay = Math.max(0, Number.isFinite(xd) ? xd : 2) * 50
    this.busy = true
    try {
      let thrown = 0
      while (this.armorWorst() < stopAt && thrown < maxBottles && this.count('experience_bottle')) {
        if (!await this.hold('experience_bottle')) break
        await bot.look(bot.entity.yaw, -Math.PI / 2, true)
        for (let i = 0; i < freq && this.count('experience_bottle'); i++) { bot.activateItem(); bot.deactivateItem(); thrown++ }
        await sleep(Math.max(50, delay))
      }
      return thrown > 0
    } finally { this.busy = false }
  }
}

module.exports = { Inventory, DEFAULT_KIT, HOTBAR, ARMOR_SLOTS }
