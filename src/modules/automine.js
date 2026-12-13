// AutoMine, rebuilt after Argus Client's AutoMine (Feet on, Safe on, Range): breaks the obsidian round the
// target's feet so a crystal can go in its place. Mines like a speedmine: starts the break with the pickaxe,
// keeps fighting while it breaks, and finishes it with the pickaxe in hand when the time is up.
const { Vec3 } = require('vec3')
const C = require('./common')

class AutoMine {
  constructor (bot, cfg, log, inv, calcOf) {
    this.bot = bot
    this.cfg = cfg
    this.log = log
    this.inv = inv
    this.calcOf = calcOf // () => AutoCrystal (for damage checks)
    this.mining = null // { pos, doneAt }
    this.sequence = 1
  }

  _pickaxe () {
    for (const n of ['netherite_pickaxe', 'diamond_pickaxe', 'iron_pickaxe']) if (this.inv.count(n)) return n
    return null
  }

  _dig (status, pos) {
    const bot = this.bot
    bot._client.write('block_dig', { status, location: pos, face: 1, sequence: this.sequence++ })
    if (status === 0) bot.swingArm()
  }

  /** Pick a surround block of the target to break. Safe: only if a crystal there would hurt them and not us. */
  pickBlock (target) {
    const bot = this.bot
    const ac = this.calcOf()
    const feet = target.position.floored()
    const range = Number(this.cfg.amRange) || 4.5
    let best = null
    for (const [dx, dz] of C.DIRS4) {
      const p = feet.offset(dx, 0, dz)
      const b = bot.blockAt(p)
      if (!b || !/^(obsidian|crying_obsidian|ender_chest|anvil|chipped_anvil|damaged_anvil|netherite_block|respawn_anchor)$/.test(b.name)) continue
      if (C.eyes(bot).distanceTo(p.offset(0.5, 0.5, 0.5)) > range) continue
      // a crystal goes where the block was, standing on the block under it
      const under = bot.blockAt(p.offset(0, -1, 0))
      if (!under || !(under.name === 'obsidian' || under.name === 'bedrock')) continue
      if (!C.isAir(bot.blockAt(p.offset(0, 1, 0)))) continue
      let score = 1
      if (this.cfg.amSafe !== false && ac && ac.tStats) {
        const ignore = new Set([`${p.x},${p.y},${p.z}`])
        ac.target = target
        ac.tPos = target.position
        const center = p.offset(0.5, 0, 0.5)
        const d = ac._evalCrystal(center, ignore)
        if (!d || d.sD >= C.healthOf(bot, bot.entity) - 2 || d.tD < 4) continue
        score = d.tD - d.sD
      }
      if (!best || score > best.score) best = { p, score }
    }
    return best ? best.p : null
  }

  /** Called every fight tick. Returns true while it's doing something. */
  async step (target) {
    const bot = this.bot
    if (!this.cfg.amEnabled || !target) { this.cancel(); return false }
    const pick = this._pickaxe()
    if (!pick) return false
    if (this.mining) {
      const b = bot.blockAt(this.mining.pos)
      if (!b || C.isAir(b)) { this.mining = null; return false } // broken
      if (b.position.distanceTo(bot.entity.position) > 6) { this.cancel(); return false }
      if (Date.now() >= this.mining.doneAt) {
        await this.inv.hold(pick)
        this._dig(2, this.mining.pos)
        this.mining.doneAt = Date.now() + 1500 // retry if the server didn't take it
      }
      return true
    }
    const p = this.pickBlock(target)
    if (!p) return false
    const b = bot.blockAt(p)
    await this.inv.hold(pick)
    let ms = 3000
    try { ms = bot.digTime(b) } catch (e) {}
    await bot.lookAt(p.offset(0.5, 0.5, 0.5), true)
    this._dig(0, p)
    this.mining = { pos: p, doneAt: Date.now() + ms + 50 }
    this.log(`AutoMine: breaking ${target.username}'s ${b.name} at ${p} (${(ms / 1000).toFixed(1)}s)`)
    return true
  }

  cancel () {
    if (!this.mining) return
    try { this._dig(1, this.mining.pos) } catch (e) {}
    this.mining = null
  }
}

module.exports = { AutoMine, Vec3 }
