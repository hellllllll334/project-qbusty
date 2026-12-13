// Picture mode: shapes, text and drawings turned into grid cells, and cells turned into spots in the world.
const { Vec3 } = require('vec3')

// 5-row pixel font (most letters 3 wide)
const FONT = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'],
  B: ['##.', '#.#', '##.', '#.#', '##.'],
  C: ['.##', '#..', '#..', '#..', '.##'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'],
  E: ['###', '#..', '##.', '#..', '###'],
  F: ['###', '#..', '##.', '#..', '#..'],
  G: ['.##', '#..', '#.#', '#.#', '.##'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
  I: ['###', '.#.', '.#.', '.#.', '###'],
  J: ['..#', '..#', '..#', '#.#', '.#.'],
  K: ['#.#', '#.#', '##.', '#.#', '#.#'],
  L: ['#..', '#..', '#..', '#..', '###'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#'],
  N: ['#..#', '##.#', '#.##', '#..#', '#..#'],
  O: ['.#.', '#.#', '#.#', '#.#', '.#.'],
  P: ['##.', '#.#', '##.', '#..', '#..'],
  Q: ['.#.', '#.#', '#.#', '##.', '.##'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'],
  S: ['.##', '#..', '.#.', '..#', '##.'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  U: ['#.#', '#.#', '#.#', '#.#', '###'],
  V: ['#.#', '#.#', '#.#', '#.#', '.#.'],
  W: ['#...#', '#...#', '#.#.#', '##.##', '#...#'],
  X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  Y: ['#.#', '#.#', '.#.', '.#.', '.#.'],
  Z: ['###', '..#', '.#.', '#..', '###'],
  0: ['###', '#.#', '#.#', '#.#', '###'],
  1: ['.#.', '##.', '.#.', '.#.', '###'],
  2: ['##.', '..#', '.#.', '#..', '###'],
  3: ['##.', '..#', '.#.', '..#', '##.'],
  4: ['#.#', '#.#', '###', '..#', '..#'],
  5: ['###', '#..', '##.', '..#', '##.'],
  6: ['.##', '#..', '###', '#.#', '###'],
  7: ['###', '..#', '.#.', '.#.', '.#.'],
  8: ['###', '#.#', '###', '#.#', '###'],
  9: ['###', '#.#', '###', '..#', '##.'],
  '!': ['#', '#', '#', '.', '#'],
  '?': ['##.', '..#', '.#.', '...', '.#.'],
  '-': ['...', '...', '###', '...', '...'],
  '+': ['...', '.#.', '###', '.#.', '...'],
  '.': ['.', '.', '.', '.', '#'],
  '<': ['..#', '.#.', '#..', '.#.', '..#'],
  '>': ['#..', '.#.', '..#', '.#.', '#..'],
  '♥': ['.#.#.', '#####', '#####', '.###.', '..#..'],
  ' ': ['..', '..', '..', '..', '..']
}

function textCells (text) {
  const cells = []
  let x = 0
  for (const ch of String(text).toUpperCase().replace(/<3/g, '♥').slice(0, 40)) {
    const g = FONT[ch]
    if (!g) continue
    g.forEach((row, y) => [...row].forEach((c, dx) => { if (c === '#') cells.push([x + dx, y]) }))
    x += g[0].length + 1
  }
  return cells
}

// Outline shapes as polylines in a unit box (y down)
function poly (name) {
  const P = []
  const circ = (k, f) => { for (let i = 0; i <= k; i++) P.push(f(i / k * 2 * Math.PI)) }
  switch (name) {
    case 'circle': circ(200, t => [Math.cos(t), Math.sin(t)]); break
    case 'heart': circ(300, t => [16 * Math.sin(t) ** 3 / 17, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 17]); break
    case 'square': P.push([-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]); break
    case 'triangle': P.push([0, -1], [1, 0.8], [-1, 0.8], [0, -1]); break
    case 'diamond': P.push([0, -1], [1, 0], [0, 1], [-1, 0], [0, -1]); break
    case 'star': for (let i = 0; i <= 10; i++) { const r = i % 2 ? 0.42 : 1; const a = -Math.PI / 2 + i * Math.PI / 5; P.push([r * Math.cos(a), r * Math.sin(a)]) } break
    case 'v': P.push([-1, -1], [0, 1], [1, -1]); break
    case 'arrow': P.push([0, -1], [0, 1], null, [-0.6, -0.4], [0, -1], [0.6, -0.4]); break
    case 'x': P.push([-1, -1], [1, 1], null, [1, -1], [-1, 1]); break
    case 'plus': P.push([0, -1], [0, 1], null, [-1, 0], [1, 0]); break
    case 'line': P.push([-1, 0], [1, 0]); break
    case 'column': P.push([0, -1], [0, 1]); break
    default: return null
  }
  return P
}

// Points spaced evenly along the outline (breaks in the polyline are `null`)
function sampleEven (P, n, closed) {
  const segs = []
  let total = 0
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1]; const b = P[i]
    if (!a || !b) continue
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    segs.push({ a, b, len, start: total })
    total += len
  }
  const pts = []
  const count = closed ? n : Math.max(1, n - 1)
  for (let i = 0; i < n; i++) {
    const d = Math.min(total, i * total / count)
    const sg = segs.find(q => d <= q.start + q.len + 1e-9) || segs[segs.length - 1]
    const t = sg.len ? (d - sg.start) / sg.len : 0
    pts.push([sg.a[0] + (sg.b[0] - sg.a[0]) * t, sg.a[1] + (sg.b[1] - sg.a[1]) * t])
  }
  return { pts, total }
}

const SHAPES = ['circle', 'heart', 'star', 'square', 'triangle', 'diamond', 'v', 'arrow', 'x', 'plus', 'line', 'column', 'grid']

/** A shape with (about) n dots, as grid cells. */
function shapeCells (name, n) {
  n = Math.max(1, Math.min(500, Math.round(n) || 1))
  if (name === 'grid') {
    const w = Math.ceil(Math.sqrt(n)); const cells = []
    for (let i = 0; i < n; i++) cells.push([i % w, Math.floor(i / w)])
    return cells
  }
  if (name === 'line') return Array.from({ length: n }, (_, i) => [i, 0])
  if (name === 'column') return Array.from({ length: n }, (_, i) => [0, i])
  const P = poly(name)
  if (!P) return []
  const first = P[0]; const last = P[P.length - 1]
  const closed = !!(first && last && Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-6)
  const { pts: raw, total } = sampleEven(P, n, closed)
  // Points that land on the same spot (e.g. where an arrow head meets the shaft) count once
  const pts = raw.filter((p, i) => !raw.slice(0, i).some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6))
  const want = pts.length
  // Scale so neighbouring dots are about 2 grid cells apart; a dot landing on a taken cell moves to the nearest free one
  const scale = Math.max(1, (want * 2) / total)
  const seen = new Set(); const cells = []
  for (const [x, y] of pts) {
    const fx = x * scale; const fy = y * scale
    let best = null
    for (let r = 0; r <= 3 && !best; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue
          const c = [Math.round(fx) + dx, Math.round(fy) + dy]
          if (seen.has(c.join(','))) continue
          const d = Math.hypot(c[0] - fx, c[1] - fy)
          if (!best || d < best.d) best = { c, d }
        }
      }
    }
    if (best) { seen.add(best.c.join(',')); cells.push(best.c) }
  }
  return normalize(cells)
}

function normalize (cells) {
  if (!cells.length) return cells
  const minX = Math.min(...cells.map(c => c[0])); const minY = Math.min(...cells.map(c => c[1]))
  return cells.map(([x, y]) => [x - minX, y - minY])
}

/** Reading order (top row first) so a picture with too few bots fills in from the top. */
function readingOrder (cells) { return cells.slice().sort((a, b) => a[1] - b[1] || a[0] - b[0]) }

const YAW = { north: Math.PI, south: 0, west: Math.PI / 2, east: -Math.PI / 2 } // mineflayer yaw

/**
 * World spot for each cell. f = formation settings, area = guard area (for the default origin).
 * ground: flat on the ground (y found by the bot), sky: flat at origin.y + height, wall: upright picture hovering.
 */
function cellSpots (f, area) {
  const cells = readingOrder(f.cells || [])
  if (!cells.length) return []
  const o = (f.origin && (f.origin.x || f.origin.y || f.origin.z)) ? f.origin : { x: area.x, y: area.y, z: area.z }
  const s = Math.max(1, Number(f.spacing) || 2)
  const xs = cells.map(c => c[0]); const ys = cells.map(c => c[1])
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2; const my = (Math.min(...ys) + Math.max(...ys)) / 2
  const maxY = Math.max(...ys)
  const rot = ((Math.round((Number(f.rotation) || 0) / 90) % 4) + 4) % 4
  const orient = f.orientation || 'ground'
  const height = Number(f.height) || 10
  return cells.map(([cx, cy]) => {
    let u = (cx - mx) * s; let v = (cy - my) * s
    for (let i = 0; i < rot; i++) [u, v] = [-v, u]
    if (orient === 'wall') {
      const up = (maxY - cy) * s
      const pos = f.wallAxis === 'z' ? new Vec3(o.x + 0.5, o.y + height + up, o.z + 0.5 + (cx - mx) * s) : new Vec3(o.x + 0.5 + (cx - mx) * s, o.y + height + up, o.z + 0.5)
      return { pos, air: true, cell: [cx, cy] }
    }
    const pos = new Vec3(Math.floor(o.x + u) + 0.5, o.y + (orient === 'sky' ? height : 0), Math.floor(o.z + v) + 0.5)
    return { pos, air: orient === 'sky', cell: [cx, cy] }
  })
}

function yawFor (f, pos, origin) {
  if (f.facing === 'center' || f.facing === 'out') {
    const dx = origin.x - pos.x; const dz = origin.z - pos.z
    if (Math.abs(dx) + Math.abs(dz) < 0.01) return 0
    const y = Math.atan2(-dx, -dz)
    return f.facing === 'out' ? y + Math.PI : y
  }
  return YAW[f.facing] ?? 0
}

/** Give each bot the spot nearest to it (greedy), so nobody crosses the whole picture. */
function assign (spots, bots) {
  const out = new Map()
  const free = spots.map((s, i) => i)
  const ready = bots.filter(b => b.pos)
  const pairs = []
  for (const b of ready) for (const i of free) pairs.push([b.pos.distanceTo(spots[i].pos), b.id, i])
  pairs.sort((a, b) => a[0] - b[0])
  const used = new Set()
  for (const [, id, i] of pairs) {
    if (out.has(id) || used.has(i)) continue
    out.set(id, i); used.add(i)
  }
  // bots we don't know the position of yet take what's left, in order
  for (const b of bots) {
    if (out.has(b.id)) continue
    const i = free.find(j => !used.has(j))
    if (i == null) break
    out.set(b.id, i); used.add(i)
  }
  return out
}

module.exports = { FONT, SHAPES, textCells, shapeCells, cellSpots, yawFor, assign, readingOrder }
