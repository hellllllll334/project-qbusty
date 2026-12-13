// Enchantments of an item as [{ name, lvl }], on every game version.
// Old versions give a list; 1.21.5+ (6b6t's 1.21.11) gives { enchantments: [{ id, level }] } with numeric ids.
let registry = null
function setRegistry (r) { if (r) registry = r }

function enchantsOf (item) {
  if (!item) return []
  let raw
  try { raw = item.enchants } catch (e) { return [] }
  if (raw && !Array.isArray(raw)) raw = raw.enchantments || raw.levels || []
  if (!Array.isArray(raw)) return []
  return raw.filter(Boolean).map(e => {
    let name = e.name
    if (name == null && e.id != null) name = typeof e.id === 'string' ? e.id : (registry && registry.enchantments && registry.enchantments[e.id] ? registry.enchantments[e.id].name : String(e.id))
    return { name: String(name || '').replace('minecraft:', ''), lvl: Number(e.lvl ?? e.level ?? 0) }
  })
}

function enchLevel (item, name) {
  const e = enchantsOf(item).find(x => x.name === name)
  return e ? e.lvl : 0
}

module.exports = { setRegistry, enchantsOf, enchLevel }
