// Helpers shared by the combat modules.
const { Vec3 } = require('vec3')

// How busy this process is: event-loop lag in ms (smoothed) and how many bots it runs.
// The bots use this to share the CPU so nobody misses the server's keep-alive and gets kicked.
const load = { lag: 0, maxLag: 0, bots: 0 }
let last = Date.now()
const mon = setInterval(() => {
  const now = Date.now()
  const lag = Math.max(0, now - last - 100)
  last = now
  load.lag = load.lag * 0.8 + lag * 0.2
  load.maxLag = Math.max(load.maxLag * 0.95, lag)
}, 100)
if (mon.unref) mon.unref()

const FACES = [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]]
const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const SOLID_SAFE = new Set(['obsidian', 'bedrock', 'crying_obsidian', 'respawn_anchor', 'ender_chest', 'netherite_block', 'ancient_debris', 'reinforced_deepslate', 'anvil', 'chipped_anvil', 'damaged_anvil', 'enchanting_table'])

function isAir (b) { return !!b && (b.name === 'air' || b.name === 'cave_air' || b.name === 'void_air') }
function isReplaceable (b) { return !!b && (isAir(b) || /^(water|lava|short_grass|grass|tall_grass|fern|large_fern|snow|fire|soul_fire|vine|dead_bush|seagrass|tall_seagrass)$/.test(b.name)) }
function isSolid (b) { return !!b && b.boundingBox === 'block' }

/** Health + absorption of a player entity (from metadata), or the bot itself. */
function healthOf (bot, entity) {
  if (entity === bot.entity) {
    const m = bot.entity.metadata || []
    return (bot.health || 0) + (typeof m[15] === 'number' ? m[15] : 0)
  }
  try {
    const m = entity.metadata || []
    const h = typeof m[9] === 'number' ? m[9] : 20
    const a = typeof m[15] === 'number' ? m[15] : 0
    return h + a
  } catch (e) { return 20 }
}

function holdsTotem (entity) {
  const eq = entity.equipment || []
  return [eq[0], eq[1]].some(i => i && i.name === 'totem_of_undying')
}

/** Lowest armor durability of a player in % (100 if unknown or no armor). */
function armorPercent (entity) {
  let low = 100
  for (const it of (entity.equipment || []).slice(2, 6)) {
    if (!it || !it.maxDurability) continue
    low = Math.min(low, 100 * (1 - (it.durabilityUsed || 0) / it.maxDurability))
  }
  return low
}

function isNaked (entity) {
  return !(entity.equipment || []).slice(2, 6).some(i => i && /_(helmet|chestplate|leggings|boots)$/.test(i.name))
}

function hasEffect (bot, name) {
  const reg = bot.registry.effectsByName || {}
  const e = reg[name] || reg[name.charAt(0).toUpperCase() + name.slice(1)]
  return !!(e && bot.entity.effects && bot.entity.effects[e.id])
}

function eyes (bot) { return bot.entity.position.offset(0, bot.entity.height || 1.62, 0) }

/** Something solid next to bp to place against. */
function placeRef (bot, bp) {
  for (const [x, y, z] of FACES) {
    const ref = bot.blockAt(bp.offset(x, y, z))
    if (isSolid(ref) && !/chest|shulker|barrel|anchor|crafting|furnace|door|trapdoor|button|lever|bed$/.test(ref.name)) return { ref, face: new Vec3(-x, -y, -z) }
  }
  return null
}

/** Is any player standing in block position bp? */
function playerIn (bot, bp, ignoreSelf = false) {
  return Object.values(bot.entities).some(e => e.type === 'player' && !(ignoreSelf && e === bot.entity) &&
    Math.abs(e.position.x - (bp.x + 0.5)) < 0.8 && Math.abs(e.position.z - (bp.z + 0.5)) < 0.8 &&
    e.position.y > bp.y - 1.8 && e.position.y < bp.y + 1)
}

/** Use the held item on a block face with a chosen hand (0 = main, 1 = off-hand), without waiting. */
function useOn (bot, block, face = new Vec3(0, 1, 0), hand = 0, cursor = new Vec3(0.5, 1, 0.5)) {
  const dir = face.y < 0 ? 0 : face.y > 0 ? 1 : face.z < 0 ? 2 : face.z > 0 ? 3 : face.x < 0 ? 4 : 5
  if (hand === 0 || !bot.supportFeature('blockPlaceHasInsideBlock')) return bot.activateBlock(block, face, cursor)
  bot._client.write('block_place', {
    location: block.position,
    direction: dir,
    hand,
    cursorX: cursor.x,
    cursorY: cursor.y,
    cursorZ: cursor.z,
    insideBlock: false,
    sequence: 0,
    worldBorderHit: false
  })
  bot.swingArm('left')
  return Promise.resolve()
}

/** Place `item` at bp (a block of it). Returns true if it sent the place. */
async function placeBlockAt (bot, inv, bp, item = 'obsidian') {
  const b = bot.blockAt(bp)
  if (!b || !isReplaceable(b)) return false
  if (playerIn(bot, bp)) return false
  const r = placeRef(bot, bp)
  if (!r) return false
  if (eyes(bot).distanceTo(bp.offset(0.5, 0.5, 0.5)) > 5.2) return false
  if (!await inv.hold(item)) return false
  try {
    await bot.lookAt(bp.offset(0.5, 0.5, 0.5), true)
    await bot._placeBlockWithOptions(r.ref, r.face, { forceLook: 'ignore', swingArm: 'right' })
  } catch (e) {}
  return true
}

/** Keeps a short movement history of players so targets can be extrapolated (Argus "Extrapolation"). */
class Predictor {
  constructor (bot) {
    this.bot = bot
    this.hist = new Map()
    bot.on('physicsTick', () => {
      for (const e of Object.values(bot.entities)) {
        if (e.type !== 'player' || e === bot.entity) continue
        let h = this.hist.get(e.id)
        if (!h) { h = []; this.hist.set(e.id, h) }
        h.push(e.position.clone())
        if (h.length > 6) h.shift()
      }
    })
    bot.on('entityGone', (e) => this.hist.delete(e.id))
  }

  /** Where `e` will probably be in `ticks` ticks (stops at walls, keeps them on the ground). */
  predict (e, ticks) {
    const h = this.hist.get(e.id)
    if (!h || h.length < 3 || !ticks) return e.position
    const v = h[h.length - 1].minus(h[0]).scaled(1 / (h.length - 1))
    if (v.norm() < 0.02) return e.position
    let p = e.position.clone()
    for (let i = 0; i < ticks; i++) {
      const n = new Vec3(p.x + v.x, p.y, p.z + v.z)
      if (isSolid(this.bot.blockAt(n)) || isSolid(this.bot.blockAt(n.offset(0, 1, 0)))) break
      p = n
    }
    return p
  }
}

module.exports = { load, FACES, DIRS4, SOLID_SAFE, isAir, isReplaceable, isSolid, healthOf, holdsTotem, armorPercent, isNaked, hasEffect, eyes, placeRef, playerIn, useOn, placeBlockAt, Predictor }
