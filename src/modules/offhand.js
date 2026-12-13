// Offhand, rebuilt after Argus Client's Offhand ("Manages your offhand automatically"):
//  - Item: Totem (default) / Crystal / Gapple. With Crystal or Gapple it only holds that while it's safe.
//  - Health 16: below this (health + absorption) it always holds a totem
//  - Lethal: the moment a crystal spawns that would kill us, swap to a totem straight away
//  - Elytra: always a totem while flying
//  - Delay 25ms between swaps
const { isCrystal, selfArmor } = require('../crystal')
const C = require('./common')

const ITEMS = { totem: 'totem_of_undying', crystal: 'end_crystal', gapple: 'enchanted_golden_apple' }

class Offhand {
  constructor (bot, cfg, log, inv, calc, isFlying) {
    this.bot = bot
    this.cfg = cfg
    this.log = log
    this.inv = inv
    this.calc = calc
    this.isFlying = isFlying
    this.lastSwap = 0
    this.lethalUntil = 0
    this.swapping = false
    this.pops = 0
    bot.on('physicsTick', () => this.update())
    bot.on('entitySpawn', (e) => {
      if (!isCrystal(e) || this.cfg.ohLethal === false) return
      if (e.position.distanceTo(bot.entity.position) > 12) return
      const d = this.calc.damage(e.position, bot.entity.position, selfArmor(bot))
      if (d >= C.healthOf(bot, bot.entity) - 1) {
        this.lethalUntil = Date.now() + 1500
        this.update(true)
      }
    })
    // Totem popped (entity status 35 on ourselves)
    bot._client.on('entity_status', (p) => {
      if (p.entityStatus !== 35 || !bot.entity) return
      if (p.entityId === bot.entity.id) {
        this.pops++
        this.lethalUntil = Date.now() + 1000
        this.log(`Popped a totem (${this.inv.count('totem_of_undying')} left).`)
      } else {
        const e = bot.entities[p.entityId]
        if (e && e.type === 'player') bot.emit('skyEnemyPop', e)
      }
    })
  }

  choose () {
    const want = ITEMS[this.cfg.ohItem] || ITEMS.totem
    if (want === ITEMS.totem) return want
    if (!this.inv.count('totem_of_undying')) return this.inv.count(want) ? want : null
    if (Date.now() < this.lethalUntil) return ITEMS.totem
    if (C.healthOf(this.bot, this.bot.entity) <= (Number(this.cfg.ohHealth) || 16)) return ITEMS.totem
    if (this.cfg.ohElytra !== false && this.isFlying()) return ITEMS.totem
    return this.inv.count(want) ? want : ITEMS.totem
  }

  update (urgent = false) {
    const bot = this.bot
    if (!bot.entity || this.swapping || bot.health <= 0 || this.cfg.pvpBrain === false) return
    if (this.inv.busy && !urgent) return // eating / mending holds things itself
    const want = this.choose()
    if (!want) return
    const off = bot.inventory.slots[45]
    if (off && off.name === want) return
    if (!urgent && Date.now() - this.lastSwap < (Number(this.cfg.ohDelay) || 25)) return
    const item = bot.inventory.items().filter(i => i.name === want).sort((a, b) => b.count - a.count)[0]
    if (!item) return
    this.lastSwap = Date.now()
    this.swapping = true
    bot.equip(item, 'off-hand').catch(() => {}).finally(() => { this.swapping = false })
  }
}

module.exports = { Offhand }
