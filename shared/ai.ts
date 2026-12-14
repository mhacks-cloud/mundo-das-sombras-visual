// Decisões automáticas: patrulha do mago, Lia como companheira e o comportamento de cada criatura.
// Só produzem intenções; quem aplica são as mesmas funções de regra usadas pelo jogador.
import { SPELLS, type SpellId } from './data.ts'
import { CANAL_ROW, HOLD_CELL, N } from './layout.ts'
import { lineOfSight, lineCells, standable, charAt } from './maps.ts'
import {
  type Battle, type Unit, type XY, reachable, destinations, foesOf, friendsOf, dist, areaCells, unitAt, distanceField, key, DIRS, alive,
  mapOf, needsSight, previewDamage, guarded,
} from './rules.ts'

export type Intent =
  | { type: 'move'; x: number; y: number }
  | { type: 'cast'; spell: SpellId; x: number; y: number }
  | { type: 'item'; item: string }
  | { type: 'telegraph'; dx: number; dy: number }
  | { type: 'charge' }
  | { type: 'end' }
export interface Plan { steps: Intent[]; reason: string }

function positions(b: Battle, u: Unit): XY[] {
  if (b.moved) return [[u.x, u.y]]
  return destinations(reachable(b, u)).map((n) => [n.x, n.y] as XY)
}
const nearest = (b: Battle, u: Unit, x: number, y: number) => Math.min(9, ...foesOf(b, u).map((f) => dist(x, y, f.x, f.y)))
const withMove = (u: Unit, [x, y]: XY, act: Intent): Intent[] => (x === u.x && y === u.y ? [act] : [{ type: 'move', x, y }, act])
const canHitFrom = (b: Battle, spell: SpellId, px: number, py: number, tx: number, ty: number) =>
  dist(px, py, tx, ty) <= SPELLS[spell].range && (!needsSight(spell) || lineOfSight(mapOf(b), px, py, tx, ty))

// casas que uma investida já marcada vai atravessar
export function dangerCells(b: Battle, u: Unit): Set<string> {
  const s = new Set<string>()
  for (const f of foesOf(b, u)) for (const [x, y] of f.charge ?? []) s.add(key(x, y))
  return s
}

// melhor conjuração em área a partir das posições possíveis
function bestArea(b: Battle, u: Unit, spell: SpellId, pos: XY[], score: (p: XY, n: number) => number) {
  let best: { score: number; pos: XY; c: XY; n: number } | null = null
  for (const p of pos)
    for (let cy = 0; cy < N; cy++)
      for (let cx = 0; cx < N; cx++) {
        if (!canHitFrom(b, spell, p[0], p[1], cx, cy)) continue
        const n = areaCells(spell, cx, cy).filter(([x, y]) => { const t = unitAt(b, x, y); return t && t.team !== u.team }).length
        if (!n) continue
        const s = score(p, n)
        if (!best || s > best.score) best = { score: s, pos: p, c: [cx, cy], n }
      }
  return best
}

// Regra da patrulha (fácil de perceber):
// 0) fora da linha de investida do golem; vida baixa → poção; golem marcando investida → Lança de Gelo;
// 1) se dois inimigos cabem na Tempestade Arcana e há mana, conjura a Tempestade;
// 2) senão, ataque básico no alvo que mais sofre (arqueiro protegido sofre metade);
// 3) senão, avança até ficar ao alcance, com linha de visão.
export function planHero(b: Battle, u: Unit): Plan {
  const foes = foesOf(b, u)
  if (!foes.length) return { steps: [{ type: 'end' }], reason: 'Sem inimigos' }
  const danger = dangerCells(b, u)
  const all = positions(b, u)
  const safe = all.filter(([x, y]) => !danger.has(key(x, y)))
  const pos = safe.length ? safe : all
  const inDanger = danger.has(key(u.x, u.y))
  const posScore = (p: XY) => Math.min(4, nearest(b, u, p[0], p[1])) * 3 - (p[0] !== u.x || p[1] !== u.y ? 3 : 0)

  if (u.hp < u.hpMax * 0.35 && (u.potions?.pocao_vida ?? 0) > 0 && !b.acted) {
    const p = pos.reduce((a, c) => (posScore(c) > posScore(a) ? c : a), pos[0])
    return { steps: withMove(u, p, { type: 'item', item: 'pocao_vida' }), reason: 'Vida baixa → Poção de Vida' }
  }

  const golem = foes.find((f) => f.charge?.length)
  if (golem && u.spells.includes('lanca_gelo') && u.mp >= SPELLS.lanca_gelo.cost) {
    const p = pos.filter((q) => canHitFrom(b, 'lanca_gelo', q[0], q[1], golem.x, golem.y)).sort((a, c) => posScore(c) - posScore(a))[0]
    if (p) return { steps: withMove(u, p, { type: 'cast', spell: 'lanca_gelo', x: golem.x, y: golem.y }), reason: `${golem.name} marcou a investida → congelar` }
  }

  const storm = SPELLS.tempestade
  let pairExists = false
  if (u.spells.includes('tempestade')) {
    const best = bestArea(b, u, 'tempestade', pos, (p, n) => (n >= 2 ? n * 100 + posScore(p) : -1))
    if (best && best.n >= 2) {
      pairExists = true
      if (u.mp >= storm.cost)
        return { steps: withMove(u, best.pos, { type: 'cast', spell: 'tempestade', x: best.c[0], y: best.c[1] }), reason: `${best.n} alvos na Tempestade → conjurar` }
    }
  }
  if (pairExists && (u.potions?.pocao_mana ?? 0) > 0 && nearest(b, u, u.x, u.y) > 1) {
    return { steps: [{ type: 'item', item: 'pocao_mana' }], reason: 'Sem mana para a Tempestade → Poção de Mana' }
  }

  let bestB: { score: number; pos: XY; t: Unit } | null = null
  for (const p of pos)
    for (const f of foes) {
      if (!canHitFrom(b, u.basic, p[0], p[1], f.x, f.y)) continue
      const dmg = previewDamage(b, u, u.basic, f)
      const score = (dmg >= f.hp ? 60 : 0) + dmg * 2 - f.hp * 0.5 + posScore(p) + (f.boss ? 2 : 0)
      if (!bestB || score > bestB.score) bestB = { score, pos: p, t: f }
    }
  if (bestB) {
    const why = pairExists && u.mp < storm.cost ? 'Sem mana para a Tempestade → ataque básico'
      : guarded(b, bestB.t) ? 'Só sobra arqueiro protegido → ataque básico'
      : inDanger ? 'Saindo da linha da investida → ataque básico' : 'Alvo isolado → ataque básico'
    return { steps: withMove(u, bestB.pos, { type: 'cast', spell: u.basic, x: bestB.t.x, y: bestB.t.y }), reason: why }
  }
  // aproximar mantendo distância e buscando linha de visão
  let bestP: XY = [u.x, u.y], bestV = -Infinity
  for (const p of pos) {
    const d = nearest(b, u, p[0], p[1])
    const sight = foes.some((f) => lineOfSight(mapOf(b), p[0], p[1], f.x, f.y)) ? 2 : 0
    const v = (d < 2 ? -50 : -d) + sight
    if (v > bestV) { bestV = v; bestP = p }
  }
  const reason = inDanger ? 'Saindo da linha da investida' : 'Avançando até ter alcance'
  return { steps: bestP[0] === u.x && bestP[1] === u.y ? [{ type: 'end' }] : [{ type: 'move', x: bestP[0], y: bestP[1] }, { type: 'end' }], reason }
}

// Lia: na Cripta segura a ponte; nas outras regiões fica de guarda ao lado do herói.
export function planCompanion(b: Battle, u: Unit): Plan {
  const foes = foesOf(b, u)
  const danger = dangerCells(b, u)
  const adj = foes.filter((f) => dist(u.x, u.y, f.x, f.y) === 1).sort((a, c) => a.hp - c.hp)
  if (adj.length && !danger.has(key(u.x, u.y))) return { steps: [{ type: 'cast', spell: u.basic, x: adj[0].x, y: adj[0].y }], reason: 'ataca' }
  if ((b.map ?? 'cripta') === 'cripta') {
    const crossing = foes.filter((f) => f.y > CANAL_ROW || charAt(mapOf(b), f.x, f.y) === '=')
    if (crossing.length && !b.moved) {
      const reach = reachable(b, u)
      let best: { d: number; x: number; y: number; t: Unit } | null = null
      for (const n of destinations(reach))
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
  // guarda-costas: ataca quem chegar perto do herói; senão, fica colada nele
  const hero = friendsOf(b, u).find((f) => f.kind === 'hero')
  if (b.moved) return { steps: adj.length ? [{ type: 'cast', spell: u.basic, x: adj[0].x, y: adj[0].y }] : [{ type: 'end' }], reason: 'guarda' }
  const spots = destinations(reachable(b, u)).filter((n) => !danger.has(key(n.x, n.y)))
  let best: { v: number; n: (typeof spots)[number]; t: Unit | null } | null = null
  for (const n of spots) {
    for (const f of foes) {
      if (dist(n.x, n.y, f.x, f.y) !== 1) continue
      const threat = hero ? 6 - Math.min(6, dist(f.x, f.y, hero.x, hero.y)) : 0
      const v = 50 + threat * 4 - f.hp * 0.3 - n.d
      if (!best || v > best.v) best = { v, n, t: f }
    }
    if (hero) {
      const v = 10 - Math.abs(dist(n.x, n.y, hero.x, hero.y) - 1) * 4 - n.d * 0.5 - Math.min(...foes.map((f) => dist(n.x, n.y, f.x, f.y))) * 0.5
      if (!best || v > best.v) best = { v, n, t: null }
    }
  }
  if (!best) return { steps: [{ type: 'end' }], reason: 'guarda' }
  const steps: Intent[] = best.n.d ? [{ type: 'move', x: best.n.x, y: best.n.y }] : []
  steps.push(best.t ? { type: 'cast', spell: u.basic, x: best.t.x, y: best.t.y } : { type: 'end' })
  return { steps, reason: best.t ? 'protege o herói' : 'fica ao lado do herói' }
}

// ------------------------------------------------------------------ criaturas
function approach(b: Battle, u: Unit, goalsIn: XY[] | null, reason: string, attack = u.basic): Plan {
  const foes = foesOf(b, u)
  const adjacent = (x: number, y: number) => foes.filter((f) => dist(x, y, f.x, f.y) === 1).sort((a, c) => a.hp - c.hp)
  const now = adjacent(u.x, u.y)
  if (now.length && SPELLS[attack].melee) return { steps: [{ type: 'cast', spell: attack, x: now[0].x, y: now[0].y }], reason: 'ataca' }
  const all: XY[] = []
  for (const f of foes) for (const [dx, dy] of DIRS) all.push([f.x + dx, f.y + dy])
  const free = (g: XY[]) => g.filter(([x, y]) => { const t = unitAt(b, x, y); return (!t || t.id === u.id) && standable(mapOf(b), x, y) })
  const blockFoes = (x: number, y: number) => { const t = unitAt(b, x, y); return !!t && t.team !== u.team }
  const reach = reachable(b, u)
  const dests = destinations(reach)
  const pick = (f: Map<string, number>) => {
    let best = { x: u.x, y: u.y, v: f.get(key(u.x, u.y)) ?? Infinity, d: 0 }
    for (const n of dests) {
      const v = f.get(key(n.x, n.y)) ?? Infinity
      if (v < best.v || (v === best.v && n.d < best.d)) best = { x: n.x, y: n.y, v, d: n.d }
    }
    return best
  }
  let best = goalsIn && free(goalsIn).length ? pick(distanceField(b, free(goalsIn), blockFoes, !!u.fly)) : { v: Infinity, x: u.x, y: u.y, d: 0 }
  if (best.v === Infinity) best = pick(distanceField(b, free(all), blockFoes, !!u.fly))
  // caminho fechado (ponte ou corredor ocupado): chega o mais perto possível, fazendo fila
  if (best.v === Infinity) best = pick(distanceField(b, all, () => false, !!u.fly))
  const steps: Intent[] = []
  if (best.x !== u.x || best.y !== u.y) steps.push({ type: 'move', x: best.x, y: best.y })
  const after = adjacent(best.x, best.y)
  if (after.length && SPELLS[attack].melee) steps.push({ type: 'cast', spell: attack, x: after[0].x, y: after[0].y })
  else steps.push({ type: 'end' })
  return { steps, reason }
}

// atirador: fica a uma distância segura, com linha de visão; opcionalmente colado numa sentinela
function planRanged(b: Battle, u: Unit, keep: number, bonus: (p: XY) => number = () => 0): Plan {
  const foes = foesOf(b, u)
  const pos = positions(b, u)
  let best: { v: number; p: XY; t: Unit } | null = null
  for (const p of pos)
    for (const f of foes) {
      if (!canHitFrom(b, u.basic, p[0], p[1], f.x, f.y)) continue
      const near = nearest(b, u, p[0], p[1])
      const v = (f.kind === 'hero' ? 4 : 0) - f.hp * 0.2 + Math.min(near, keep) * 3 + bonus(p) - (f.webbed ? 3 : 0) - (p[0] !== u.x || p[1] !== u.y ? 1 : 0)
      if (!best || v > best.v) best = { v, p, t: f }
    }
  if (best) return { steps: withMove(u, best.p, { type: 'cast', spell: u.basic, x: best.t.x, y: best.t.y }), reason: 'atira' }
  // sem alvo: aproxima procurando linha de visão
  let bp: XY = [u.x, u.y], bv = -Infinity
  for (const p of pos) {
    const d = nearest(b, u, p[0], p[1])
    const v = -Math.abs(d - SPELLS[u.basic].range + 1) + bonus(p)
    if (v > bv) { bv = v; bp = p }
  }
  return { steps: bp[0] === u.x && bp[1] === u.y ? [{ type: 'end' }] : [{ type: 'move', x: bp[0], y: bp[1] }, { type: 'end' }], reason: 'procura linha de visão' }
}

export function planEnemy(b: Battle, u: Unit): Plan {
  const foes = foesOf(b, u)
  if (!foes.length) return { steps: [{ type: 'end' }], reason: 'parado' }
  const heroes = foes.filter((f) => f.kind === 'hero')
  const prey = heroes.length ? heroes : foes
  switch (u.behavior) {
    case 'flank': {
      // lobos: cada um busca o lado do herói mais longe dos outros lobos — juntos, cercam
      const target = prey.reduce((a, c) => (dist(u.x, u.y, c.x, c.y) < dist(u.x, u.y, a.x, a.y) ? c : a), prey[0])
      const pack = friendsOf(b, u).filter((o) => o.id !== u.id)
      const cells = DIRS.map(([dx, dy]) => [target.x + dx, target.y + dy] as XY).filter(([x, y]) => standable(mapOf(b), x, y))
      const score = ([x, y]: XY) => (pack.length ? Math.min(...pack.map((o) => dist(x, y, o.x, o.y))) : 0)
      const top = Math.max(...cells.map(score))
      return approach(b, u, cells.filter((c) => score(c) >= top - 1), 'cerca')
    }
    case 'flyer': {
      // morcego: passa por cima da linha de frente e dos vagonetes para morder quem conjura
      const target = prey.reduce((a, c) => (c.hp < a.hp ? c : a), prey[0])
      return approach(b, u, DIRS.map(([dx, dy]) => [target.x + dx, target.y + dy] as XY), 'mergulha no conjurador')
    }
    case 'web':
      return planRanged(b, u, 2)
    case 'brood': {
      // Aranha-Mãe: rede em cruz quando pega dois; senão, morde de perto
      const pos = positions(b, u)
      const net = bestArea(b, u, 'teia_mae', pos, (p, n) => n * 10 - (p[0] !== u.x || p[1] !== u.y ? 1 : 0))
      if (net && (net.n >= 2 || b.round % 2 === 1)) return { steps: withMove(u, net.pos, { type: 'cast', spell: 'teia_mae', x: net.c[0], y: net.c[1] }), reason: 'lança a rede' }
      return approach(b, u, null, 'avança', 'mordida')
    }
    case 'charger': {
      if (u.charge?.length) return { steps: [{ type: 'charge' }], reason: 'investe' }
      const adj = foes.filter((f) => dist(u.x, u.y, f.x, f.y) === 1)
      if (adj.length) return { steps: [{ type: 'cast', spell: u.basic, x: adj[0].x, y: adj[0].y }], reason: 'esmaga' }
      if (!u.chargeCd) {
        // de onde dá para marcar uma linha que acerte alguém?
        let best: { v: number; p: XY; d: XY } | null = null
        for (const p of positions(b, u))
          for (const [dx, dy] of DIRS) {
            const line = lineCells(mapOf(b), p[0], p[1], dx, dy, 6)
            const hitAt = line.findIndex(([x, y]) => { const t = unitAt(b, x, y); return t && t.id !== u.id })
            if (hitAt < 0) continue
            const t = unitAt(b, line[hitAt][0], line[hitAt][1])!
            if (t.team === u.team) continue
            const v = (t.kind === 'hero' ? 10 : 4) - hitAt - (p[0] !== u.x || p[1] !== u.y ? 1 : 0)
            if (!best || v > best.v) best = { v, p, d: [dx, dy] }
          }
        if (best) return { steps: withMove(u, best.p, { type: 'telegraph', dx: best.d[0], dy: best.d[1] }), reason: 'marca a investida' }
      }
      return approach(b, u, null, 'avança')
    }
    case 'guard': {
      // sentinela: fica colada num arqueiro, do lado de onde vêm os heróis
      const archers = friendsOf(b, u).filter((o) => o.behavior === 'archer')
      if (!archers.length) return approach(b, u, null, 'avança')
      const adj = foes.filter((f) => dist(u.x, u.y, f.x, f.y) === 1)
      const ward = archers.reduce((a, c) => (dist(u.x, u.y, c.x, c.y) < dist(u.x, u.y, a.x, a.y) ? c : a), archers[0])
      if (dist(u.x, u.y, ward.x, ward.y) === 1 && adj.length) return { steps: [{ type: 'cast', spell: u.basic, x: adj[0].x, y: adj[0].y }], reason: 'protege o arqueiro' }
      let best: { v: number; p: XY } | null = null
      for (const p of positions(b, u)) {
        if (dist(p[0], p[1], ward.x, ward.y) !== 1) continue
        const v = -nearest(b, u, p[0], p[1]) - (p[0] !== u.x || p[1] !== u.y ? 0.5 : 0)
        if (!best || v > best.v) best = { v, p }
      }
      if (!best) return approach(b, u, DIRS.map(([dx, dy]) => [ward.x + dx, ward.y + dy] as XY), 'volta para o arqueiro')
      const after = foes.filter((f) => dist(best!.p[0], best!.p[1], f.x, f.y) === 1)
      return { steps: withMove(u, best.p, after.length ? { type: 'cast', spell: u.basic, x: after[0].x, y: after[0].y } : { type: 'end' }), reason: 'protege o arqueiro' }
    }
    case 'archer': {
      const guards = friendsOf(b, u).filter((o) => o.behavior === 'guard')
      return planRanged(b, u, 3, (p) => (guards.some((g) => dist(g.x, g.y, p[0], p[1]) === 1) ? 4 : 0))
    }
    case 'warden': {
      const pos = positions(b, u)
      const cut = bestArea(b, u, 'eclipse', pos, (p, n) => n * 10 + Math.min(3, nearest(b, u, p[0], p[1])) - (p[0] !== u.x || p[1] !== u.y ? 1 : 0))
      if (cut) return { steps: withMove(u, cut.pos, { type: 'cast', spell: 'eclipse', x: cut.c[0], y: cut.c[1] }), reason: 'corta em cruz' }
      return approach(b, u, null, 'procura o alvo', 'escudada')
    }
    default:
      return approach(b, u, null, 'avança')
  }
}

export function planFor(b: Battle, u: Unit): Plan {
  if (u.team === 'enemy') return planEnemy(b, u)
  if (u.kind === 'companion') return planCompanion(b, u)
  return planHero(b, u)
}
export { alive }
