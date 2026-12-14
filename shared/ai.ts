// Decisões automáticas: patrulha do mago, Lia como companheira e esqueletos.
// Só produzem intenções; quem aplica são as mesmas funções de regra usadas pelo jogador.
import { SPELLS, type SpellId } from './data.ts'
import { CANAL_ROW, HOLD_CELL, isBridge } from './layout.ts'
import { type Battle, type Unit, type XY, reachable, foesOf, dist, areaCells, unitAt, distanceField, key, DIRS, alive } from './rules.ts'
import { N } from './layout.ts'

export type Intent = { type: 'move'; x: number; y: number } | { type: 'cast'; spell: SpellId; x: number; y: number } | { type: 'end' }
export interface Plan { steps: Intent[]; reason: string }

function positions(b: Battle, u: Unit): XY[] {
  if (b.moved) return [[u.x, u.y]]
  return [...reachable(b, u).values()].map((n) => [n.x, n.y] as XY)
}
const safety = (b: Battle, u: Unit, x: number, y: number) => Math.min(4, ...foesOf(b, u).map((f) => dist(x, y, f.x, f.y)))
const withMove = (u: Unit, [x, y]: XY, act: Intent): Intent[] => (x === u.x && y === u.y ? [act] : [{ type: 'move', x, y }, act])

// Regra da patrulha (fácil de perceber):
// 1) se dois inimigos cabem na Tempestade Arcana e há mana, conjura a Tempestade;
// 2) senão, ataque básico no alvo mais fraco ao alcance;
// 3) senão, avança até ficar ao alcance.
export function planHero(b: Battle, u: Unit): Plan {
  const foes = foesOf(b, u)
  const pos = positions(b, u)
  if (!foes.length) return { steps: [{ type: 'end' }], reason: 'Sem inimigos' }
  const storm = SPELLS.tempestade
  let pairExists = false
  if (u.spells.includes('tempestade')) {
    let best: { score: number; pos: XY; c: XY; n: number } | null = null
    for (const p of pos) {
      for (let cy = 0; cy < N; cy++)
        for (let cx = 0; cx < N; cx++) {
          if (dist(p[0], p[1], cx, cy) > storm.range) continue
          const n = areaCells('tempestade', cx, cy).filter(([x, y]) => { const t = unitAt(b, x, y); return t && t.team !== u.team }).length
          if (n < 2) continue
          pairExists = true
          const moved = p[0] !== u.x || p[1] !== u.y
          const score = n * 100 + safety(b, u, p[0], p[1]) * 3 - (moved ? 4 : 0)
          if (!best || score > best.score) best = { score, pos: p, c: [cx, cy], n }
        }
    }
    if (best && u.mp >= storm.cost)
      return { steps: withMove(u, best.pos, { type: 'cast', spell: 'tempestade', x: best.c[0], y: best.c[1] }), reason: `${best.n} alvos na Tempestade → conjurar` }
  }
  const basic = SPELLS[u.basic]
  let bestB: { score: number; pos: XY; t: Unit } | null = null
  for (const p of pos)
    for (const f of foes) {
      if (dist(p[0], p[1], f.x, f.y) > basic.range) continue
      const moved = p[0] !== u.x || p[1] !== u.y
      const score = -f.hp + safety(b, u, p[0], p[1]) * 4 - (moved ? 2 : 0)
      if (!bestB || score > bestB.score) bestB = { score, pos: p, t: f }
    }
  if (bestB) {
    const reason = pairExists && u.mp < storm.cost ? 'Sem mana para a Tempestade → ataque básico' : 'Alvo isolado → ataque básico'
    return { steps: withMove(u, bestB.pos, { type: 'cast', spell: u.basic, x: bestB.t.x, y: bestB.t.y }), reason }
  }
  // aproximar mantendo distância
  let bestP: XY = [u.x, u.y], bestD = Infinity
  for (const p of pos) {
    const d = Math.min(...foes.map((f) => dist(p[0], p[1], f.x, f.y)))
    const val = d < 2 ? 50 : d
    if (val < bestD) { bestD = val; bestP = p }
  }
  return { steps: bestP[0] === u.x && bestP[1] === u.y ? [{ type: 'end' }] : [{ type: 'move', x: bestP[0], y: bestP[1] }, { type: 'end' }], reason: 'Avançando até ter alcance' }
}

// Lia segura a ponte: ataca quem estiver colado ou quem cruzar para o lado dos heróis.
export function planCompanion(b: Battle, u: Unit): Plan {
  const foes = foesOf(b, u)
  const adj = foes.filter((f) => dist(u.x, u.y, f.x, f.y) === 1).sort((a, c) => a.hp - c.hp)
  if (adj.length) return { steps: [{ type: 'cast', spell: u.basic, x: adj[0].x, y: adj[0].y }], reason: 'ataca' }
  const crossing = foes.filter((f) => f.y > CANAL_ROW || isBridge(f.x, f.y))
  if (crossing.length && !b.moved) {
    const reach = reachable(b, u)
    let best: { d: number; x: number; y: number; t: Unit } | null = null
    for (const n of reach.values())
      for (const f of crossing)
        if (dist(n.x, n.y, f.x, f.y) === 1 && (!best || n.d < best.d)) best = { d: n.d, x: n.x, y: n.y, t: f }
    if (best) return { steps: [...(best.d ? [{ type: 'move', x: best.x, y: best.y } as Intent] : []), { type: 'cast', spell: u.basic, x: best.t.x, y: best.t.y }], reason: 'intercepta' }
  }
  if ((u.x !== HOLD_CELL.x || u.y !== HOLD_CELL.y) && !b.moved) {
    const reach = reachable(b, u)
    if (reach.has(key(HOLD_CELL.x, HOLD_CELL.y))) return { steps: [{ type: 'move', x: HOLD_CELL.x, y: HOLD_CELL.y }, { type: 'end' }], reason: 'volta para a ponte' }
  }
  return { steps: [{ type: 'end' }], reason: 'segura a ponte' }
}

export function planEnemy(b: Battle, u: Unit): Plan {
  const foes = foesOf(b, u)
  const adjacent = (x: number, y: number) => foes.filter((f) => dist(x, y, f.x, f.y) === 1).sort((a, c) => a.hp - c.hp)
  const now = adjacent(u.x, u.y)
  if (now.length) return { steps: [{ type: 'cast', spell: u.basic, x: now[0].x, y: now[0].y }], reason: 'ataca' }
  const goals: XY[] = []
  for (const f of foes) for (const [dx, dy] of DIRS) goals.push([f.x + dx, f.y + dy])
  const blockAllies = (x: number, y: number) => { const t = unitAt(b, x, y); return !!t && t.team !== u.team }
  const field = distanceField(goals.filter(([x, y]) => { const t = unitAt(b, x, y); return !t || t.id === u.id }), blockAllies)
  const reach = reachable(b, u)
  const pick = (f: Map<string, number>) => {
    let best = { x: u.x, y: u.y, v: f.get(key(u.x, u.y)) ?? Infinity, d: 0 }
    for (const n of reach.values()) {
      const v = f.get(key(n.x, n.y)) ?? Infinity
      if (v < best.v || (v === best.v && n.d < best.d)) best = { x: n.x, y: n.y, v, d: n.d }
    }
    return best
  }
  let best = pick(field)
  // caminho fechado (ponte ocupada): chega o mais perto possível, fazendo fila
  if (best.v === Infinity) best = pick(distanceField(goals))
  const steps: Intent[] = []
  if (best.x !== u.x || best.y !== u.y) steps.push({ type: 'move', x: best.x, y: best.y })
  const after = adjacent(best.x, best.y)
  if (after.length) steps.push({ type: 'cast', spell: u.basic, x: after[0].x, y: after[0].y })
  else steps.push({ type: 'end' })
  return { steps, reason: 'avança' }
}

export function planFor(b: Battle, u: Unit): Plan {
  if (u.team === 'enemy') return planEnemy(b, u)
  if (u.kind === 'companion') return planCompanion(b, u)
  return planHero(b, u)
}
export { alive }
