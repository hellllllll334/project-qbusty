// Restock station: the home you build for the army. The bot walks up to every chest / barrel / placed shulker box
// within "restock radius" of the home point and takes what its kit is missing. Extra loot goes into the loot chest.
const { Vec3 } = require('vec3')
const { goals } = require('mineflayer-pathfinder')
const { sleep } = require('./volytra')

const CONTAINER = /^(chest|trapped_chest|barrel|.*shulker_box|ender_chest)$/

class Restocker {
  constructor (bot, army, log, inv) {
    this.bot = bot
    this.army = army // shared army settings (home, radius, loot chest, kit)
    this.log = log
    this.inv = inv
    this.empty = new Map() // container key -> time it had nothing we needed
  }

  /** Every restock station: the main home plus any extra ones. */
  stations () {
    const s = this.army
    const list = [{ name: 'home', x: s.home.x, y: s.home.y, z: s.home.z, radius: Number(s.restockRadius) || 12 }]
    for (const st of (s.stations || [])) if (st && (st.x || st.y || st.z)) list.push({ name: st.name || 'station', x: st.x, y: st.y, z: st.z, radius: Number(st.radius) || Number(s.restockRadius) || 12 })
    return list
  }

  /** The station nearest the bot (that's where it goes to restock). */
  nearestStation () {
    const me = this.bot.entity.position
    return this.stations().sort((a, b) => me.distanceTo(new Vec3(a.x, a.y, a.z)) - me.distanceTo(new Vec3(b.x, b.y, b.z)))[0]
  }

  /** Containers at a station: everything within its radius, plus your restock chests that are near it. */
  containers (station = this.nearestStation()) {
    const c = new Vec3(station.x, station.y, station.z)
    const ids = Object.keys(this.bot.registry.blocksByName).filter(n => CONTAINER.test(n)).map(n => this.bot.registry.blocksByName[n].id)
    const found = this.bot.findBlocks({ point: c, matching: ids, maxDistance: station.radius, count: 64 })
    // Restock chests you added by hand (used when they're within 64 blocks of this station), nearest first
    const extra = (this.army.restockChests || []).map(p => new Vec3(p.x, p.y, p.z)).filter(p => p.distanceTo(c) <= 64)
      .filter(p => { const b = this.bot.blockAt(p); return b && CONTAINER.test(b.name) })
    // With restock chests set and "only use restock chests" on, skip the radius scan
    const all = this.army.onlyRestockChests && extra.length ? extra : [...extra, ...found]
    const out = []
    const lc = this.army.lootChest
    for (const p of all) {
      if (lc && p.x === lc.x && p.y === lc.y && p.z === lc.z) continue
      if (out.some(q => q.equals(p))) continue
      // Skip the second half of double chests (same contents)
      if (out.some(q => q.distanceTo(p) === 1 && q.y === p.y && this.bot.blockAt(q).name === this.bot.blockAt(p).name && /chest/.test(this.bot.blockAt(p).name))) continue
      out.push(p)
    }
    return out
  }

  async walkTo (p, range = 3) {
    if (this.bot.entity.position.distanceTo(p.offset(0.5, 0.5, 0.5)) <= range + 0.5) return
    await this.bot.pathfinder.goto(new goals.GoalNear(p.x, p.y, p.z, range))
  }

  async restock () {
    const bot = this.bot
    let missing = this.inv.missing()
    if (!missing.length) { this.log('Kit is full.'); return true }
    const station = this.nearestStation()
    const conts = this.containers(station)
    if (!conts.length) throw new Error(`no chests, barrels or shulker boxes at the ${station.name} station (within ${station.radius} blocks, or added restock chests)`)
    this.log(`Restocking from ${conts.length} container(s): need ${missing.map(m => `${m.need} ${m.item}`).join(', ')}`)

    if (this.army.lootChest && (this.army.lootChest.x || this.army.lootChest.y || this.army.lootChest.z)) {
      try { await this.depositLoot() } catch (e) { this.log(`Loot chest: ${e.message}`) }
    }

    for (const p of conts) {
      missing = this.inv.missing()
      if (!missing.length) break
      const k = `${p.x},${p.y},${p.z}`
      if (this.empty.has(k) && Date.now() - this.empty.get(k) < 60000) continue
      const block = bot.blockAt(p)
      if (!block) continue
      try {
        await this.walkTo(p)
        const win = await bot.openContainer(block)
        let took = 0
        try {
          for (const m of missing) {
            let need = m.need
            for (const it of win.containerItems()) {
              if (need <= 0) break
              if (it.name !== m.item) continue
              const n = Math.min(need, it.count)
              try {
                await win.withdraw(it.type, null, n, it.nbt)
                need -= n; took += n
              } catch (e) {
                if (/full|space/i.test(e.message)) { this.log('Inventory full.'); break }
              }
              await sleep(80)
            }
          }
        } finally { win.close() }
        if (!took) this.empty.set(k, Date.now())
        else this.log(`Took ${took} items from the ${block.name} at ${k}.`)
      } catch (e) {
        this.log(`Couldn't use the ${block.name} at ${k}: ${e.message}`)
        this.empty.set(k, Date.now())
      }
    }
    await this.inv.wearArmor()
    await this.inv.sortHotbar()
    const still = this.inv.missing()
    const low = this.inv.lowOn()
    if (still.length) this.log(`Still short of: ${still.map(m => `${m.need} ${m.item}`).join(', ')}`)
    if (low) throw new Error(`the station is out of ${low} - fill it up`)
    return true
  }

  /** Put everything that isn't part of the kit into the loot chest. */
  async depositLoot () {
    const bot = this.bot
    const kitNames = new Set(this.inv.kit.map(k => k.item))
    const extra = bot.inventory.items().filter(i => !kitNames.has(i.name))
    if (!extra.length) return
    const lc = this.army.lootChest
    const p = new Vec3(lc.x, lc.y, lc.z)
    await this.walkTo(p)
    const block = bot.blockAt(p)
    if (!block || !CONTAINER.test(block.name)) throw new Error(`no chest at ${lc.x}, ${lc.y}, ${lc.z}`)
    const win = await bot.openContainer(block)
    let n = 0
    try {
      for (const it of extra) {
        try { await win.deposit(it.type, null, it.count, it.nbt); n += it.count } catch (e) { break }
        await sleep(80)
      }
    } finally { win.close() }
    if (n) this.log(`Put ${n} loot items in the loot chest.`)
  }
}

module.exports = { Restocker }
