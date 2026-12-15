// Regras de combate por turnos. Funções puras sobre o estado da batalha; usadas pelo servidor,
// pelo modo offline e pelo cliente (para pré-visualizar caminho, alcance, área, dano, cura e provocação).
import { N, inBounds } from './layout.ts'
import { MAPS, standable, passable, lineOfSight, lineCells, forgeSet, leversOf, leverCovers, tileAt, type MapId, type MapDef, type Lever } from './maps.ts'
import {
  SPELLS, ENEMIES, LIA, REGIONS, CLASSES, WEB_PENALTY, GUARD_FACTOR, CHARGE_POWER, RING_POWER, SEAL_FACTOR, SERVANT, effectiveStats, liaStats, spriteOf, servantStats,
  type SpellId, type Character, type Tactics, sanitizeTactics, type EnemyDef, type Behavior, type RegionId, type Classe, type Element,
} from './data.ts'
import { statsAt, MONSTER_BY_ID } from './catalog.ts'

export type XY = [number, number]

export interface Unit {
  id: string
  team: 'ally' | 'enemy'
  kind: 'hero' | 'companion' | 'enemy' | 'summon'
  name: string
  sprite: string
  x: number
  y: number
  hp: number
  hpMax: number
  mp: number
  mpMax: number
  atk: number
  def: number
  mov: number
  spells: SpellId[]
  basic: SpellId
  shield: number
  shieldTurns: number
  frozen: boolean
  owner: string | null
  level: number
  facing: 1 | -1
  // mecânicas das regiões e das classes (opcionais para manter batalhas salvas antes delas)
  cls?: Classe
  talents?: string[]
  pot?: number // Potência: soma em curas e escudos
  enemy?: string // id em ENEMIES
  behavior?: Behavior
  fly?: boolean
  boss?: boolean
  fireproof?: boolean
  webbed?: number // turnos de teia restantes
  slowed?: boolean // preso na teia neste turno
  webResist?: number
  charge?: XY[] | null // linha marcada pelo golem ou casas da Badalada
  chargeCd?: number
  ringMana?: number
  ringUsed?: boolean
  allyGuard?: number
  potions?: Record<string, number>
  taunt?: { by: string; turns: number } | null // provocado: só ataca quem provocou
  armor?: number // chefe da Fundição: fração do dano que passa pela couraça
  exposed?: number // rodadas exposto pela alavanca (dano cheio +50%)
  // estados da fase 5 (contam os turnos do próprio alvo)
  marked?: number // Marca Sombria: punhaladas críticas
  markAmp?: number // Marca Profunda: dano extra recebido enquanto marcado
  cursed?: number // Maldição: +25% de todo dano recebido
  evade?: number // Evasão: esquiva dos próximos golpes
  poison?: { dmg: number; turns: number } | null
  master?: string // servo: id do necromante
  res?: Partial<Record<Element, number>> // multiplicador por elemento (<1 resiste, >1 fraqueza)
  elite?: boolean
  summonCd?: number // criaturas que chamam reforços (Goblin Chefe, Ancião do Breu)
  tactics?: Tactics // herói: como a IA joga por ele (semiautomático e patrulha)
  calls?: number // quantas vezes já chamou (o total é limitado: a luta sempre acaba)
  xp?: number // recompensa já escalada pelo nível da arena (criaturas do catálogo)
  gold?: number
  // editor de mundo: casas de onde a criatura não sai (área de movimentação) e volta depois de cair (respawn em rodadas)
  leash?: string[]
  respawn?: { every: number; at: XY[]; level: number; elite: boolean; hpScale: number; down?: number }
}

export interface Seal { owner: string; x: number; y: number; cells: XY[]; turns: number; burn: number }
export interface Forge { set: 0 | 1; warn: XY[]; safe: XY[]; pulled: number[]; dmg: number; levers: Lever[]; desafio?: boolean; spawned?: number }
export interface Goal { region: RegionId; kind: 'reach' | 'avoid'; text: string; cells?: XY[]; avoid?: 'charge' | 'eclipse'; done: boolean; failed: boolean }

export interface Battle {
  id: string
  encounter: 'intro' | 'patrulha' | 'lobby' | 'caca'
  map?: MapId
  region?: RegionId
  units: Unit[]
  order: string[]
  turn: number
  round: number
  moved: boolean
  acted: boolean
  dashed?: boolean
  status: 'active' | 'victory' | 'defeat' | 'lobby'
  retreated?: boolean
  seals?: Seal[]
  forge?: Forge | null
  spawned?: number // reforços chamados nesta batalha (ids únicos)
  goal?: Goal | null
  stage?: number
  stages?: number
}

export interface Hit { u: string; dmg: number; absorbed: number; hp: number; died: boolean; crit?: boolean; dodged?: boolean; marked?: number; cursed?: number; poison?: number; weak?: boolean; resist?: boolean; frozen?: boolean; shield?: number; webbed?: number; guarded?: boolean; heal?: number; taunt?: number; resisted?: boolean; exposed?: boolean; sealed?: boolean }

export type Ev =
  | { k: 'move'; u: string; path: XY[]; dash?: boolean; guard?: number }
  | { k: 'cast'; u: string; spell: SpellId; x: number; y: number; cells: XY[]; hits: Hit[]; mana?: number; recoil?: Hit[]; drain?: Hit }
  | { k: 'blink'; u: string; from: XY; to: XY; target: string }
  | { k: 'summon'; u: string; unit: Unit }
  | { k: 'poison'; u: string; hit: Hit }
  | { k: 'turn'; u: string; round: number }
  | { k: 'skip'; u: string }
  | { k: 'unshield'; u: string }
  | { k: 'regen'; u: string; mp: number }
  | { k: 'end'; status: 'victory' | 'defeat' }
  | { k: 'say'; who: string; text: string; kind: 'companion' | 'patrol' | 'system' }
  | { k: 'mark'; x: number; y: number; name: string }
  | { k: 'start'; encounter: string }
  | { k: 'telegraph'; u: string; cells: XY[]; ring?: boolean }
  | { k: 'charge'; u: string; path: XY[]; cells: XY[]; hits: Hit[] }
  | { k: 'ring'; u: string; cells: XY[]; hits: Hit[]; drain?: Hit }
  | { k: 'item'; u: string; item: string; hp: number; mp: number }
  | { k: 'seal'; u: string; heal: Hit[]; burn: Hit[] }
  | { k: 'forge'; phase: 'warn' | 'fire'; cells: XY[]; hits: Hit[]; spawn?: string[] }
  | { k: 'lever'; u: string; x: number; y: number; safe: XY[]; exposed: number }
  | { k: 'goal'; text: string }

export const key = (x: number, y: number) => `${x},${y}`
export const dist = (ax: number, ay: number, bx: number, by: number) => Math.abs(ax - bx) + Math.abs(ay - by)
export const alive = (u: Unit) => u.hp > 0
export const unitAt = (b: Battle, x: number, y: number) => b.units.find((u) => alive(u) && u.x === x && u.y === y)
export const current = (b: Battle): Unit | undefined => b.units.find((u) => u.id === b.order[b.turn])
export const foesOf = (b: Battle, u: Unit) => b.units.filter((o) => alive(o) && o.team !== u.team)
export const friendsOf = (b: Battle, u: Unit) => b.units.filter((o) => alive(o) && o.team === u.team)
export const mapOf = (b: Battle): MapDef => MAPS[b.map ?? 'cripta']
export const DIRS: XY[] = [[1, 0], [-1, 0], [0, 1], [0, -1]]
export const has = (u: Unit | undefined, talent: string) => !!u?.talents?.includes(talent)
const inCells = (cells: XY[] | undefined, x: number, y: number) => !!cells?.some(([cx, cy]) => cx === x && cy === y)

export function effMov(u: Unit) {
  if (!u.slowed) return u.mov
  return Math.max(1, u.mov - Math.max(0, WEB_PENALTY - (u.webResist ?? 0)))
}

export interface Node { x: number; y: number; d: number; prev: string | null; stand: boolean }

// casas alcançáveis andando (4 direções), sem atravessar unidades. Voadores passam por cima de água e
// de obstáculos baixos, mas só terminam o movimento em chão.
export function reachable(b: Battle, u: Unit, steps = effMov(u)): Map<string, Node> {
  const m = mapOf(b)
  const out = new Map<string, Node>()
  out.set(key(u.x, u.y), { x: u.x, y: u.y, d: 0, prev: null, stand: true })
  const q: Node[] = [out.get(key(u.x, u.y))!]
  while (q.length) {
    const n = q.shift()!
    if (n.d >= steps) continue
    for (const [dx, dy] of DIRS) {
      const x = n.x + dx, y = n.y + dy
      const k = key(x, y)
      if (out.has(k) || !passable(m, x, y, !!u.fly) || unitAt(b, x, y)) continue
      const nn = { x, y, d: n.d + 1, prev: key(n.x, n.y), stand: standable(m, x, y) && (!u.leash || u.leash.includes(k)) }
      out.set(k, nn)
      q.push(nn)
    }
  }
  return out
}
export const destinations = (reach: Map<string, Node>) => [...reach.values()].filter((n) => n.stand)

export function pathTo(reach: Map<string, Node>, x: number, y: number): XY[] | null {
  let n = reach.get(key(x, y))
  if (!n || !n.stand) return null
  const path: XY[] = []
  while (n && n.prev) {
    path.unshift([n.x, n.y])
    n = reach.get(n.prev)
  }
  return path
}

// distância andando de cada casa até qualquer alvo (ignora unidades, exceto as listadas em `block`)
export function distanceField(b: Battle, targets: XY[], block: (x: number, y: number) => boolean = () => false, fly = false) {
  const m = mapOf(b)
  const d = new Map<string, number>()
  const q: XY[] = []
  for (const [x, y] of targets) if (passable(m, x, y, fly) && !d.has(key(x, y))) { d.set(key(x, y), 0); q.push([x, y]) }
  while (q.length) {
    const [x, y] = q.shift()!
    const base = d.get(key(x, y))!
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy
      if (!passable(m, nx, ny, fly) || d.has(key(nx, ny)) || block(nx, ny)) continue
      d.set(key(nx, ny), base + 1)
      q.push([nx, ny])
    }
  }
  return d
}

// ------------------------------------------------------------------ habilidades com talentos (alcance, custo, área)
export function spellRange(u: Unit | undefined, spell: SpellId) {
  const s = SPELLS[spell]
  let r = s.range
  if (spell === 'dardo' && has(u, 'mago_foco')) r += 2
  if (spell === 'luz' && has(u, 'cle_luz_ardente')) r += 1
  if (spell === 'disparo' && has(u, 'arq_olho_falcao')) r += 1
  if (spell === 'passo_agil' && has(u, 'arq_pes_leves')) r += 1
  if (spell === 'passo_sombrio' && has(u, 'ass_sombra_longa')) r += 2
  if (spell === 'erguer_servo' && has(u, 'nec_ossos_eternos')) r += 1
  return r
}
export function spellCost(u: Unit | undefined, spell: SpellId) {
  if (spell === 'passo_agil' && has(u, 'arq_pes_leves')) return 2
  if (spell === 'passo_sombrio' && has(u, 'ass_sombra_longa')) return 4
  if (spell === 'erguer_servo' && has(u, 'nec_ossos_eternos')) return 6
  return SPELLS[spell].cost
}
export function spellShape(u: Unit | undefined, spell: SpellId): { r: number; shape: 'cross' | 'square' | 'line' } {
  const s = SPELLS[spell]
  let r = s.area, shape = s.shape ?? 'cross'
  if (spell === 'tempestade' && has(u, 'mago_tempestade_ampla')) shape = 'square'
  if (spell === 'selo' && has(u, 'cle_selo_amplo')) r = 2
  if (spell === 'provocar' && has(u, 'pal_provocacao_longa')) r = 3
  if (spell === 'maldicao' && has(u, 'nec_praga')) shape = 'square'
  return { r, shape }
}

export function areaCells(spell: SpellId, x: number, y: number, u?: Unit): XY[] {
  const { r, shape } = spellShape(u, spell)
  const out: XY[] = []
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++)
      if ((shape === 'square' ? Math.max(Math.abs(dx), Math.abs(dy)) : Math.abs(dx) + Math.abs(dy)) <= r && inBounds(x + dx, y + dy)) out.push([x + dx, y + dy])
  return out
}

// trajeto de uma flecha em linha reta a partir do herói, na direção da casa escolhida, até o alcance ou um pilar/parede
export function lineFrom(b: Battle, u: Unit, x: number, y: number, range: number): XY[] | null {
  const dx = Math.sign(x - u.x), dy = Math.sign(y - u.y)
  if ((dx && dy) || (!dx && !dy)) return null
  const m = mapOf(b)
  const out: XY[] = []
  for (let k = 1; k <= range; k++) {
    const cx = u.x + dx * k, cy = u.y + dy * k
    if (!inBounds(cx, cy, m.n)) break
    const t = tileAt(m, cx, cy)
    if (t === 'pillar' || t === 'solid') break
    out.push([cx, cy])
  }
  return out
}

export function rangeCells(u: Unit, spell: SpellId, b?: Battle): XY[] {
  const s = SPELLS[spell]
  const r = spellRange(u, spell)
  const m = b ? mapOf(b) : null
  if (s.target === 'self') return areaCells(spell, u.x, u.y, u)
  if (s.shape === 'line' && b) return DIRS.flatMap(([dx, dy]) => lineFrom(b, u, u.x + dx, u.y + dy, r) ?? [])
  if (s.effect === 'summon' && b) {
    const out: XY[] = []
    for (let y = u.y - r; y <= u.y + r; y++) for (let x = u.x - r; x <= u.x + r; x++)
      if (inBounds(x, y) && dist(u.x, u.y, x, y) <= r && (x !== u.x || y !== u.y) && standable(mapOf(b), x, y) && !unitAt(b, x, y)) out.push([x, y])
    return out
  }
  if (s.effect === 'dash' && b) return destinations(reachable(b, { ...u, slowed: false }, r)).filter((n) => n.d > 0).map((n) => [n.x, n.y] as XY)
  const out: XY[] = []
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if (dist(u.x, u.y, x, y) > r) continue
      if (x === u.x && y === u.y && s.target !== 'ally') continue
      if (m && needsSight(spell) && !lineOfSight(m, u.x, u.y, x, y)) continue
      out.push([x, y])
    }
  return out
}

const NO_SIGHT = new Set(['dash', 'lever', 'shadowstep', 'summon'])
export const needsSight = (spell: SpellId) => SPELLS[spell].target !== 'ally' && SPELLS[spell].target !== 'self' && !SPELLS[spell].melee && !NO_SIGHT.has(SPELLS[spell].effect)
export const canUse = (u: Unit, spell: SpellId, b?: Battle) => spell === u.basic || u.spells.includes(spell) || (spell === 'alavanca' && u.kind === 'hero' && !!b?.forge)

// arqueiro colado numa sentinela viva sofre metade do dano
// e qualquer criatura colada numa Raiz Viva (defensiva) também
export const guarded = (b: Battle, t: Unit) =>
  (t.behavior === 'archer' && b.units.some((s) => alive(s) && s.behavior === 'guard' && s.team === t.team && dist(s.x, s.y, t.x, t.y) === 1)) ||
  (t.team === 'enemy' && t.behavior !== 'defensive' && b.units.some((s) => alive(s) && s.behavior === 'defensive' && s.team === t.team && s.id !== t.id && dist(s.x, s.y, t.x, t.y) === 1))
export const sealAt = (b: Battle, x: number, y: number) => (b.seals ?? []).find((s) => inCells(s.cells, x, y))
// aliado colado num paladino com Bastião
const bastion = (b: Battle, t: Unit) => t.team === 'ally' && b.units.some((p) => alive(p) && p.id !== t.id && p.team === 'ally' && has(p, 'pal_bastiao') && dist(p.x, p.y, t.x, t.y) === 1)

export const damageOf = (atk: number, spell: SpellId, def: number) => Math.max(1, Math.round(atk * SPELLS[spell].power + SPELLS[spell].flat) - def)

// redução que o alvo recebe (selo, bastião, couraça/exposição do chefe): vale para qualquer golpe
export function takenFactor(b: Battle, t: Unit) {
  let f = 1
  if (t.team === 'ally' && sealAt(b, t.x, t.y)) f *= SEAL_FACTOR
  if (bastion(b, t)) f *= 0.75
  if (t.armor !== undefined) f *= t.exposed ? 1.5 : t.armor
  if (t.cursed) f *= 1.25
  if (t.marked && t.markAmp) f *= 1 + t.markAmp
  return f
}

// crítico da Punhalada: alvo marcado, ou um aliado do assassino colado no lado oposto (flanco)
export function isCrit(b: Battle, u: Unit, spell: SpellId, t: Unit) {
  if (spell !== 'punhalada') return false
  if (t.marked) return true
  const dx = t.x - u.x, dy = t.y - u.y
  if (Math.abs(dx) + Math.abs(dy) !== 1) return false
  const o = unitAt(b, t.x + dx, t.y + dy)
  return !!o && o.team === u.team && o.id !== u.id
}
export const elementOf = (spell: SpellId): Element => SPELLS[spell].element ?? 'fisico'

// dano de uma habilidade num alvo: a prévia da interface e a batalha usam exatamente esta função
export function previewDamage(b: Battle, u: Unit, spell: SpellId, t: Unit, idx = 0, n = 1) {
  const s = SPELLS[spell]
  let flat = s.flat, mult = 1
  if (spell === 'dardo' && has(u, 'mago_foco')) flat += 2
  if (spell === 'luz') { if (has(u, 'cle_luz_ardente')) flat += 2; const se = sealAt(b, u.x, u.y); if (se && se.owner === u.id) flat += 2 }
  if (spell === 'disparo' && has(u, 'arq_olho_falcao') && dist(u.x, u.y, t.x, t.y) >= 4) flat += 3
  if (spell === 'espadada' && has(u, 'pal_golpe_firme') && t.taunt) mult *= 1.4
  if (spell === 'tiro_perfurante') { if (has(u, 'arq_disparo_preparado')) flat += 2 * (n - 1); else if (idx > 0) mult *= 0.75 }
  if (isCrit(b, u, spell, t)) mult *= 1.5
  if (spell === 'punhalada' && has(u, 'ass_execucao') && t.hp < t.hpMax * 0.35) mult *= 1.5
  mult *= t.res?.[elementOf(spell)] ?? 1
  let raw = Math.max(1, Math.round((u.atk * s.power + flat) * mult) - t.def)
  if (guarded(b, t)) raw = Math.max(1, Math.round(raw * GUARD_FACTOR))
  const f = takenFactor(b, t)
  return f === 1 ? raw : Math.max(1, Math.round(raw * f))
}
export const healOf = (u: Unit, spell: SpellId) => Math.round(SPELLS[spell].flat + u.atk * SPELLS[spell].power + (u.pot ?? 0) * (SPELLS[spell].pot ?? 0)) + (has(u, 'cle_prece') && spell === 'cura' ? 4 : 0)
export const shieldOf = (u: Unit, spell: SpellId) => Math.round(SPELLS[spell].flat + u.atk * SPELLS[spell].power + (u.pot ?? 0) * (SPELLS[spell].pot ?? 0))
export const tauntTurns = (u: Unit) => (has(u, 'pal_provocacao_longa') ? 3 : SPELLS.provocar.turns ?? 2)
const resistsTaunt = (t: Unit) => !!t.boss && !!t.charge?.length

export interface Evaluation { ok: boolean; reason?: string; cells: XY[]; targets: Unit[]; resisted?: Unit[] }

export function evaluate(b: Battle, u: Unit, spell: SpellId, x: number, y: number): Evaluation {
  const s = SPELLS[spell]
  const fail = (reason: string, cells: XY[] = inBounds(x, y) && s.shape !== 'line' ? areaCells(spell, x, y, u) : []): Evaluation => ({ ok: false, reason, cells, targets: [] })
  if (!s || !canUse(u, spell, b)) return fail('Habilidade não preparada')
  if (u.mp < spellCost(u, spell)) return fail(`${CLASSES[u.cls ?? 'mago']?.res ?? 'Mana'} insuficiente`)
  if (!inBounds(x, y)) return fail('Fora do tabuleiro')
  const range = spellRange(u, spell)
  if (s.target === 'self') {
    const cells = areaCells(spell, u.x, u.y, u)
    if (s.effect === 'taunt') {
      const inArea = cells.map(([cx, cy]) => unitAt(b, cx, cy)).filter((t): t is Unit => !!t && t.team !== u.team)
      if (!inArea.length) return { ok: false, reason: 'Nenhum inimigo ao alcance da provocação', cells, targets: [] }
      return { ok: true, cells, targets: inArea.filter((t) => !resistsTaunt(t)), resisted: inArea.filter(resistsTaunt) }
    }
    return { ok: true, cells: [[u.x, u.y]], targets: [u, ...(spell === 'erguer_escudo' && has(u, 'pal_escudo_partilhado') ? friendsOf(b, u).filter((f) => f.id !== u.id && dist(f.x, f.y, u.x, u.y) === 1) : [])] }
  }
  if (s.effect === 'dash') {
    if (b.dashed) return fail('Passo Ágil já usado neste turno', [])
    const reach = reachable(b, { ...u, slowed: false }, range)
    const path = pathTo(reach, x, y)
    if (!path || !path.length) return fail('Casa fora do salto', [])
    return { ok: true, cells: path, targets: [] }
  }
  if (s.effect === 'shadowstep') {
    if (b.dashed) return fail('Passo já usado neste turno', [])
    const t = unitAt(b, x, y)
    if (!t || t.team === u.team) return fail('Escolha um inimigo', [])
    if (dist(u.x, u.y, x, y) > range) return fail('Fora de alcance', [])
    const land = shadowLanding(b, u, t)
    if (!land) return fail('Não há sombra livre ao lado do alvo', [])
    return { ok: true, cells: [land], targets: [t] }
  }
  if (s.effect === 'summon') {
    if (b.units.some((o) => o.master === u.id && alive(o))) return fail('Seu servo ainda está de pé', [])
    if (dist(u.x, u.y, x, y) > range || (x === u.x && y === u.y)) return fail('Fora de alcance', [])
    if (!standable(mapOf(b), x, y) || unitAt(b, x, y)) return fail('Escolha uma casa livre', [])
    return { ok: true, cells: [[x, y]], targets: [] }
  }
  if (s.effect === 'lever') {
    const f = b.forge
    const i = f ? f.levers.findIndex((l) => l.x === x && l.y === y) : -1
    if (!f || i < 0) return fail('Escolha uma alavanca', [])
    if (dist(u.x, u.y, x, y) !== 1) return fail('Fique ao lado da alavanca', [])
    if (!f.warn.length) return fail('Os pisos ainda não acenderam', [])
    if (f.pulled.includes(i)) return fail('Esta alavanca já foi operada neste ciclo', [])
    return { ok: true, cells: f.warn.filter((c) => leverCovers(mapOf(b), f.levers[i], c)), targets: [] }
  }
  if (s.shape === 'line') {
    const line = lineFrom(b, u, x, y, range)
    if (!line) return fail('Mire numa linha reta (mesma fileira ou coluna)', [])
    if (!line.length) return fail('Um obstáculo bloqueia o disparo', [])
    if (!inCells(line, x, y)) return fail('Fora de alcance', line)
    const targets = line.map(([cx, cy]) => unitAt(b, cx, cy)).filter((t): t is Unit => !!t && t.team !== u.team)
    if (!targets.length) return { ok: false, reason: 'Nenhum inimigo nesta linha', cells: line, targets }
    return { ok: true, cells: line, targets }
  }
  if (dist(u.x, u.y, x, y) > range) return fail('Fora de alcance')
  if (needsSight(spell) && !lineOfSight(mapOf(b), u.x, u.y, x, y)) return fail('Um pilar bloqueia a linha de visão')
  const cells = areaCells(spell, x, y, u)
  const at = unitAt(b, x, y)
  if (s.target === 'enemy') {
    if (!at || at.team === u.team) return fail('Escolha um inimigo')
    return { ok: true, cells, targets: [at] }
  }
  if (s.target === 'ally') {
    if (!at || at.team !== u.team) return fail('Escolha um aliado')
    return { ok: true, cells, targets: [at] }
  }
  if (s.effect === 'seal') {
    if (!standable(mapOf(b), x, y)) return fail('Consagre uma casa de chão')
    return { ok: true, cells, targets: cells.map(([cx, cy]) => unitAt(b, cx, cy)).filter((t): t is Unit => !!t && t.team === u.team) }
  }
  const targets = cells.map(([cx, cy]) => unitAt(b, cx, cy)).filter((t): t is Unit => !!t && t.team !== u.team)
  if (!targets.length) return { ok: false, reason: 'Nenhum inimigo na área', cells, targets }
  return { ok: true, cells, targets }
}

// onde o assassino reaparece: atrás do alvo (lado oposto ao assassino), senão a casa livre mais longe dos outros inimigos
export function shadowLanding(b: Battle, u: Unit, t: Unit): XY | null {
  const m = mapOf(b)
  const free = DIRS.map(([dx, dy]) => [t.x + dx, t.y + dy] as XY).filter(([x, y]) => standable(m, x, y) && (!unitAt(b, x, y) || (x === u.x && y === u.y)))
  if (!free.length) return null
  const bx = t.x + Math.sign(t.x - u.x) * (Math.abs(t.x - u.x) >= Math.abs(t.y - u.y) ? 1 : 0)
  const by = t.y + Math.sign(t.y - u.y) * (Math.abs(t.x - u.x) >= Math.abs(t.y - u.y) ? 0 : 1)
  const others = foesOf(b, u).filter((f) => f.id !== t.id)
  // nunca cai, se der para evitar, numa casa marcada por um chefe (faixa da golfada, anel da nevasca, raízes...)
  const marked = new Set(foesOf(b, u).flatMap((f) => (f.charge ?? []).map(([x, y]) => x + ',' + y)))
  const score = ([x, y]: XY) => (marked.has(x + ',' + y) ? -1000 : 0) + (x === bx && y === by ? 100 : 0) + Math.min(6, ...others.map((f) => dist(x, y, f.x, f.y)), 6) - dist(x, y, u.x, u.y) * 0.1
  return free.sort((a, c) => score(c) - score(a))[0]
}

export function servantUnit(b: Battle, master: Unit, x: number, y: number): Unit {
  const st = servantStats(master, has(master, 'nec_servo_robusto'))
  const n = b.units.filter((o) => o.master === master.id).length + 1
  return {
    id: 's:' + master.id + ':' + n, team: master.team, kind: 'summon', name: SERVANT.name, sprite: SERVANT.sprite, x, y,
    hp: st.hp, hpMax: st.hp, mp: 0, mpMax: 0, atk: st.atk, def: st.def, mov: st.mov, spells: [], basic: SERVANT.attack,
    shield: 0, shieldTurns: 0, frozen: false, owner: null, level: master.level, facing: master.facing, master: master.id,
  }
}

function face(u: Unit, tx: number, ty: number) {
  const sx = (tx - ty) - (u.x - u.y)
  if (sx > 0) u.facing = 1
  else if (sx < 0) u.facing = -1
}

// objetivo de "chegar até": conta quando um herói termina o movimento numa das casas
function checkReach(b: Battle, u: Unit): Ev[] {
  const g = b.goal
  if (!g || g.kind !== 'reach' || g.done || u.kind !== 'hero') return []
  if (!inCells(g.cells, u.x, u.y)) return []
  g.done = true
  return [{ k: 'goal', text: `${u.name} chegou ao objetivo. Agora vença a luta.` }]
}

// Broche de Escolta / Insígnia: terminar o movimento ao lado de um aliado vira escudo
function allyGuard(b: Battle, u: Unit): number {
  if (!u.allyGuard || u.team !== 'ally') return 0
  if (!friendsOf(b, u).some((f) => f.id !== u.id && dist(f.x, f.y, u.x, u.y) === 1)) return 0
  if (u.shield >= u.allyGuard) return 0
  u.shield = u.allyGuard
  u.shieldTurns = Math.max(u.shieldTurns, 1)
  return u.allyGuard
}

export function applyMove(b: Battle, u: Unit, x: number, y: number): Ev[] {
  if (b.moved) throw new Error('Você já se moveu neste turno')
  const reach = reachable(b, u)
  const path = pathTo(reach, x, y)
  if (!path || !path.length) throw new Error('Casa fora do alcance de movimento')
  const [lx, ly] = path[path.length - 1]
  face(u, lx, ly)
  u.x = lx
  u.y = ly
  b.moved = true
  const g = allyGuard(b, u)
  return [{ k: 'move', u: u.id, path, ...(g ? { guard: g } : {}) }, ...checkReach(b, u)]
}

function strike(b: Battle, t: Unit, dmg: number): Hit {
  // Evasão: a próxima pancada passa de raspão
  if (t.evade && dmg > 0 && t.hp > 0) { t.evade--; return { u: t.id, dmg: 0, absorbed: 0, hp: t.hp, died: false, dodged: true } }
  const absorbed = Math.min(t.shield, dmg)
  t.shield -= absorbed
  if (t.shield <= 0) { t.shield = 0; t.shieldTurns = 0 }
  dmg -= absorbed
  t.hp = Math.max(0, t.hp - dmg)
  if (t.hp <= 0) { t.frozen = false; t.charge = null; t.webbed = 0; t.slowed = false; t.taunt = null; t.poison = null }
  return { u: t.id, dmg, absorbed, hp: t.hp, died: t.hp <= 0 }
}

// objetivo "vença sem ser atingido por …": falha quando um herói leva o golpe
function markAvoid(b: Battle, hits: Hit[], src: 'charge' | 'eclipse') {
  const g = b.goal
  if (!g || g.kind !== 'avoid' || g.avoid !== src || g.failed) return
  if (hits.some((h) => (h.dmg > 0 || h.absorbed > 0) && b.units.find((x) => x.id === h.u)?.kind === 'hero')) g.failed = true
}

export function applyCast(b: Battle, u: Unit, spell: SpellId, x: number, y: number): Ev[] {
  const s = SPELLS[spell]
  if (s.free ? b.dashed : b.acted) throw new Error(s.free ? SPELLS[spell].name + ' já usado neste turno' : 'Você já agiu neste turno')
  const ev = evaluate(b, u, spell, x, y)
  if (!ev.ok) throw new Error(ev.reason)
  u.mp -= spellCost(u, spell)
  if (s.effect !== 'dash' && s.target !== 'self') face(u, x, y)
  if (s.effect === 'shadowstep') {
    const t = ev.targets[0]
    const [lx, ly] = ev.cells[0]
    const from: XY = [u.x, u.y]
    u.x = lx
    u.y = ly
    face(u, t.x, t.y)
    u.evade = Math.max(u.evade ?? 0, 1)
    b.dashed = true
    return [{ k: 'blink', u: u.id, from, to: [lx, ly], target: t.id }, ...checkReach(b, u)]
  }
  if (s.effect === 'summon') {
    const sv = servantUnit(b, u, x, y)
    b.units.push(sv)
    b.order.splice(b.order.indexOf(u.id) + 1, 0, sv.id)
    b.acted = true
    return [{ k: 'summon', u: u.id, unit: { ...sv } }]
  }
  if (s.effect === 'dash') {
    u.x = x
    u.y = y
    face(u, x, y)
    b.dashed = true
    if (has(u, 'arq_pes_leves')) { u.webbed = 0; u.slowed = false }
    const g = allyGuard(b, u)
    return [{ k: 'move', u: u.id, path: ev.cells, dash: true, ...(g ? { guard: g } : {}) }, ...checkReach(b, u)]
  }
  if (s.effect === 'lever') {
    const f = b.forge!
    const i = f.levers.findIndex((l) => l.x === x && l.y === y)
    f.pulled.push(i)
    const safe = ev.cells
    f.warn = f.warn.filter(([cx, cy]) => !inCells(safe, cx, cy))
    f.safe.push(...safe)
    // o vapor da alavanca expõe o chefe: dano cheio +50% até o fim da próxima rodada
    let exposed = 0
    for (const boss of b.units.filter((e) => alive(e) && e.armor !== undefined)) { boss.exposed = Math.max(boss.exposed ?? 0, 2); exposed = boss.exposed }
    b.acted = true
    return [{ k: 'lever', u: u.id, x, y, safe, exposed }]
  }
  const hits: Hit[] = []
  const recoil: Hit[] = []
  if (s.effect === 'seal') {
    b.seals = (b.seals ?? []).filter((se) => se.owner !== u.id) // um selo por clérigo
    b.seals.push({ owner: u.id, x, y, cells: ev.cells, turns: s.turns ?? 3, burn: has(u, 'cle_selo_ardente') ? 4 + (u.pot ?? 0) : 0 })
    for (const t of ev.targets) hits.push({ u: t.id, dmg: 0, absorbed: 0, hp: t.hp, died: false, sealed: true })
    b.acted = true
    return [{ k: 'cast', u: u.id, spell, x, y, cells: ev.cells, hits }]
  }
  if (s.effect === 'taunt') {
    const turns = tauntTurns(u)
    for (const t of ev.targets) { t.taunt = { by: u.id, turns }; hits.push({ u: t.id, dmg: 0, absorbed: 0, hp: t.hp, died: false, taunt: turns }) }
    for (const t of ev.resisted ?? []) hits.push({ u: t.id, dmg: 0, absorbed: 0, hp: t.hp, died: false, resisted: true })
    if (has(u, 'pal_juramento')) { u.shield = Math.max(u.shield, 8 + (u.pot ?? 0)); u.shieldTurns = 2; hits.push({ u: u.id, dmg: 0, absorbed: 0, hp: u.hp, died: false, shield: u.shield }) }
    b.acted = true
    return [{ k: 'cast', u: u.id, spell, x: u.x, y: u.y, cells: ev.cells, hits }]
  }
  if (s.effect === 'shield') {
    const amount = shieldOf(u, spell)
    const extra: Unit[] = spell === 'barreira' && has(u, 'mago_barreira_dupla')
      ? friendsOf(b, u).filter((f) => !ev.targets.includes(f) && ev.targets.some((t) => dist(f.x, f.y, t.x, t.y) === 1)) : []
    for (const t of ev.targets) { t.shield = Math.max(t.shield, amount); t.shieldTurns = s.turns ?? 2; hits.push({ u: t.id, dmg: 0, absorbed: 0, hp: t.hp, died: false, shield: t.shield }) }
    for (const t of extra) { t.shield = Math.max(t.shield, Math.round(amount / 2)); t.shieldTurns = s.turns ?? 2; hits.push({ u: t.id, dmg: 0, absorbed: 0, hp: t.hp, died: false, shield: t.shield }) }
    b.acted = true
    return [{ k: 'cast', u: u.id, spell, x, y, cells: ev.cells, hits }]
  }
  if (s.effect === 'heal') {
    const amount = healOf(u, spell)
    const heal = (t: Unit, v: number) => {
      const before = t.hp
      t.hp = Math.min(t.hpMax, t.hp + v)
      const h: Hit = { u: t.id, dmg: 0, absorbed: 0, hp: t.hp, died: false, heal: t.hp - before }
      if (has(u, 'cle_graca')) { t.webbed = 0; t.slowed = false; t.shield = Math.max(t.shield, 6); t.shieldTurns = Math.max(t.shieldTurns, 2); h.shield = t.shield }
      hits.push(h)
    }
    for (const t of ev.targets) heal(t, amount)
    if (has(u, 'cle_cura_partilhada')) {
      const t0 = ev.targets[0]
      const near = friendsOf(b, u).filter((f) => f.id !== t0.id && dist(f.x, f.y, t0.x, t0.y) <= 1 && f.hp < f.hpMax).sort((a, c) => a.hp / a.hpMax - c.hp / c.hpMax)[0]
      if (near) heal(near, Math.round(amount / 2))
    }
    b.acted = true
    return [{ k: 'cast', u: u.id, spell, x, y, cells: ev.cells, hits }]
  }
  const targets = ev.targets
  targets.forEach((t, i) => {
    const isGuarded = guarded(b, t)
    const dmg = previewDamage(b, u, spell, t, i, targets.length)
    const exposed = !!t.exposed && t.armor !== undefined
    const crit = isCrit(b, u, spell, t)
    const mult = t.res?.[elementOf(spell)] ?? 1
    const h = strike(b, t, dmg)
    if (crit && !h.dodged) h.crit = true
    if (mult > 1 && !h.dodged) h.weak = true
    if (mult < 1 && !h.dodged) h.resist = true
    if (!h.dodged && t.hp > 0) {
      if (s.effect === 'mark') { t.marked = has(u, 'ass_marca_profunda') ? 3 : s.turns ?? 2; t.markAmp = has(u, 'ass_marca_profunda') ? 0.2 : 0; h.marked = t.marked }
      if (s.effect === 'curse') { t.cursed = has(u, 'nec_praga') ? 3 : s.turns ?? 2; h.cursed = t.cursed }
      const pz = s.poison ?? (spell === 'punhalada' && has(u, 'ass_lamina_envenenada') ? 2 : 0)
      if (pz) { t.poison = { dmg: spell === 'punhalada' ? 3 : Math.max(2, Math.round(u.atk * 0.25)), turns: pz }; h.poison = pz }
    }
    if (isGuarded) h.guarded = true
    if (exposed) h.exposed = true
    if (s.effect === 'freeze' && t.hp > 0) { t.frozen = true; t.charge = null; h.frozen = true } // congelar cancela a investida marcada
    if (s.effect === 'web' && t.hp > 0) { t.webbed = Math.max(t.webbed ?? 0, s.web ?? 2); h.webbed = t.webbed }
    if (spell === 'disparo' && has(u, 'arq_flecha_lacada') && t.hp > 0) { t.webbed = Math.max(t.webbed ?? 0, 1); h.webbed = t.webbed }
    if (spell === 'tempestade' && has(u, 'mago_congelar') && t.hp > 0 && t.x === x && t.y === y) { t.frozen = true; t.charge = null; h.frozen = true }
    // Retaliação: golpear de perto o paladino de escudo erguido custa caro
    if (s.melee && has(t, 'pal_retaliacao') && t.shield + h.absorbed > 0 && h.absorbed > 0 && alive(u)) recoil.push(strike(b, u, 4 + (t.pot ?? 0)))
    hits.push(h)
  })
  // respingos de talentos: Estilhaço (Lança de Gelo) e Tiro Duplo (Disparo)
  if ((spell === 'lanca_gelo' && has(u, 'mago_estilhaco')) || (spell === 'disparo' && has(u, 'arq_tiro_duplo'))) {
    const t0 = targets[0]
    const near = foesOf(b, u).filter((f) => f.id !== t0.id && dist(f.x, f.y, t0.x, t0.y) === 1)
    for (const f of spell === 'disparo' ? near.slice(0, 1) : near) hits.push(strike(b, f, Math.max(1, Math.round(previewDamage(b, u, spell, f) / 2))))
  }
  if (spell === 'eclipse') markAvoid(b, hits, 'eclipse')
  b.acted = true
  const out: Extract<Ev, { k: 'cast' }> = { k: 'cast', u: u.id, spell, x, y, cells: ev.cells, hits }
  if (recoil.length) out.recoil = recoil
  // Toque Espectral: parte do dano volta como vida
  if (s.drain && alive(u)) {
    const dealt = hits.reduce((a, h) => a + h.dmg, 0)
    const amount = Math.round(dealt * (has(u, 'nec_dreno') ? 0.6 : s.drain))
    if (amount > 0 && u.hp < u.hpMax) {
      const before = u.hp
      u.hp = Math.min(u.hpMax, u.hp + amount)
      out.drain = { u: u.id, dmg: 0, absorbed: 0, hp: u.hp, died: false, heal: u.hp - before }
    }
  }
  // Colheita: inimigo amaldiçoado que cai devolve essência
  if (has(u, 'nec_colheita')) {
    const reaped = hits.filter((h) => h.died && b.units.find((o) => o.id === h.u)?.cursed).length
    if (reaped) { const before = u.mp; u.mp = Math.min(u.mpMax, u.mp + 6 * reaped); out.mana = (out.mana ?? 0) + u.mp - before }
  }
  // Anel da Vigília: recurso no primeiro ataque que acerta em cada encontro
  if (u.ringMana && !u.ringUsed && hits.some((h) => h.dmg > 0)) {
    const before = u.mp
    u.mp = Math.min(u.mpMax, u.mp + u.ringMana)
    u.ringUsed = true
    out.mana = u.mp - before
  }
  return [out]
}

export function applyItem(b: Battle, u: Unit, item: string): Ev[] {
  if (b.acted) throw new Error('Você já agiu neste turno')
  if (!(u.potions?.[item] ?? 0)) throw new Error('Você não tem essa poção')
  const hp0 = u.hp, mp0 = u.mp
  if (item === 'pocao_vida') u.hp = Math.min(u.hpMax, u.hp + 24)
  else if (item === 'pocao_mana') u.mp = Math.min(u.mpMax, u.mp + 16)
  else throw new Error('Item não usável em combate')
  u.potions![item]--
  b.acted = true
  return [{ k: 'item', u: u.id, item, hp: u.hp - hp0, mp: u.mp - mp0 }]
}

// Golem: marca a linha (o jogador tem um turno para sair) e investe no turno seguinte
export function applyTelegraph(b: Battle, u: Unit, dx: number, dy: number): Ev[] {
  const cells = lineCells(mapOf(b), u.x, u.y, dx, dy, 6)
  if (!cells.length) throw new Error('Sem linha para investir')
  u.charge = cells
  face(u, cells[0][0], cells[0][1])
  b.acted = true
  return [{ k: 'telegraph', u: u.id, cells }]
}
// chefes da fase 5 que marcam uma área e golpeiam no turno seguinte (recarga 3, até 3 chamados de reforço)
const MARK_BOSSES = new Set(['tomb', 'prism', 'bile', 'frost', 'sun'])
const markBoss = (u: Unit) => MARK_BOSSES.has(u.behavior ?? '')
export function applyCharge(b: Battle, u: Unit): Ev[] {
  // avança pela linha marcada e para antes da primeira unidade; se for inimiga, ela leva a pancada
  const cells = u.charge ?? []
  u.charge = null
  u.chargeCd = markBoss(u) ? 3 : 2
  const hits: Hit[] = []
  const path: XY[] = []
  for (const [x, y] of cells) {
    const t = unitAt(b, x, y)
    if (t) {
      if (t.team !== u.team) hits.push(strike(b, t, Math.max(1, Math.round(damageOf(Math.round(u.atk * CHARGE_POWER), 'pancada', t.def) * takenFactor(b, t)))))
      break
    }
    if (!standable(mapOf(b), x, y)) break
    path.push([x, y])
  }
  if (path.length) { const [lx, ly] = path[path.length - 1]; u.x = lx; u.y = ly }
  markAvoid(b, hits, 'charge')
  b.moved = true
  b.acted = true
  return [{ k: 'charge', u: u.id, path, cells, hits }]
}
// Sino Partido: marca as casas em volta (Badalada) e, no turno seguinte, acerta quem continuar nelas
export function ringCells(b: Battle, u: Unit): XY[] {
  const m = mapOf(b)
  const out: XY[] = []
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const x = u.x + dx, y = u.y + dy
    if ((dx || dy) && Math.abs(dx) + Math.abs(dy) <= 2 && standable(m, x, y)) out.push([x, y])
  }
  return out
}
export function applyRingMark(b: Battle, u: Unit): Ev[] {
  u.charge = ringCells(b, u)
  u.taunt = null // preparando a Badalada: a provocação não segura o chefe
  b.acted = true
  return [{ k: 'telegraph', u: u.id, cells: u.charge, ring: true }]
}
export function applyRing(b: Battle, u: Unit): Ev[] {
  const cells = u.charge ?? []
  u.charge = null
  u.chargeCd = markBoss(u) ? 3 : 2
  const hits: Hit[] = []
  for (const [x, y] of cells) {
    const t = unitAt(b, x, y)
    if (t && t.team !== u.team) {
      const h = strike(b, t, Math.max(1, Math.round(damageOf(Math.round(u.atk * RING_POWER), 'badalo', t.def) * takenFactor(b, t))))
      if (u.behavior === 'bile' && t.hp > 0) { t.poison = { dmg: Math.max(3, Math.round(u.atk * 0.2)), turns: 3 }; h.poison = 3 }
      if (u.behavior === 'frost' && t.hp > 0) { t.webbed = Math.max(t.webbed ?? 0, 1); h.webbed = 1 } // enregelado: -2 de movimento
      hits.push(h)
    }
  }
  b.acted = true
  b.moved = true
  // Julgamento Solar: o Faraó bebe metade do que o sol negro tirou
  const dealt = hits.reduce((a, h) => a + h.dmg, 0)
  if (u.behavior === 'sun' && dealt > 0 && u.hp > 0) {
    const before = u.hp
    u.hp = Math.min(u.hpMax, u.hp + Math.round(dealt * SUN_DRAIN))
    if (u.hp > before) return [{ k: 'ring', u: u.id, cells, hits, drain: { u: u.id, dmg: 0, absorbed: 0, hp: u.hp, died: false, heal: u.hp - before } }]
  }
  return [{ k: 'ring', u: u.id, cells, hits }]
}

// Guardião das Lápides: Sentença das Lápides marca um quadrado 3×3 em volta de um herói a até 5 casas (mesmo longe do
// chefe) e esmaga no turno seguinte pelo mesmo caminho da Badalada (u.charge → applyRing)
export const TOMB_RANGE = 5
export function tombCells(b: Battle, cx: number, cy: number): XY[] {
  const m = mapOf(b)
  const out: XY[] = []
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (standable(m, cx + dx, cy + dy)) out.push([cx + dx, cy + dy])
  return out
}
// Colosso de Quartzo: Feixe Prismático marca a linha e a coluna inteiras de um herói a até PRISM_RANGE casas;
// cristais altos, escoras e rochas (pilar ou sólido) barram o feixe; fenda e lago não barram
export const PRISM_RANGE = 6
export function prismCells(b: Battle, cx: number, cy: number): XY[] {
  const m = mapOf(b)
  const out: XY[] = standable(m, cx, cy) ? [[cx, cy]] : []
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (let x = cx + dx, y = cy + dy; x >= 0 && y >= 0 && x < m.n && y < m.n; x += dx, y += dy) {
      const t = tileAt(m, x, y)
      if (t === 'pillar' || t === 'solid') break
      if (standable(m, x, y)) out.push([x, y])
    }
  }
  return out
}
// melhor centro: o que pega mais heróis; no empate, o herói mais ferido; só heróis ao alcance do chefe
function markTarget(b: Battle, u: Unit, range: number, cellsOf: (b: Battle, x: number, y: number) => XY[]): XY | null {
  let best: { v: number; p: XY } | null = null
  for (const t of b.units) {
    if (!alive(t) || t.team === u.team || dist(u.x, u.y, t.x, t.y) > range) continue
    const caught = cellsOf(b, t.x, t.y).filter(([x, y]) => { const o = unitAt(b, x, y); return o && o.team !== u.team }).length
    const v = caught * 10 + (1 - t.hp / t.hpMax)
    if (!best || v > best.v) best = { v, p: [t.x, t.y] }
  }
  return best?.p ?? null
}
// Hidra Podre: Golfada Corrosiva marca uma faixa de 3 casas de largura e BILE_LEN de comprimento saindo da Hidra numa
// das 4 direções; cada uma das 3 pistas para na primeira árvore, totem ou pedra (pilar ou sólido); água não barra.
// Quem fica na faixa leva o golpe e veneno por 3 turnos
export const BILE_LEN = 5
const CARDINAL: XY[] = [[1, 0], [-1, 0], [0, 1], [0, -1]]
export function bileCells(b: Battle, u: Unit, dx: number, dy: number): XY[] {
  const m = mapOf(b)
  const out: XY[] = []
  for (const off of [-1, 0, 1]) {
    for (let k = 1; k <= BILE_LEN; k++) {
      const x = u.x + dx * k - dy * off, y = u.y + dy * k + dx * off
      if (x < 0 || y < 0 || x >= m.n || y >= m.n) break
      const t = tileAt(m, x, y)
      if (t === 'pillar' || t === 'solid') break
      if (standable(m, x, y)) out.push([x, y])
    }
  }
  return out
}
// melhor direção: a que pega mais heróis; no empate, os mais feridos; nenhuma pega ninguém → null
export function bileTarget(b: Battle, u: Unit): XY | null {
  let best: { v: number; d: XY } | null = null
  for (const d of CARDINAL) {
    const caught = bileCells(b, u, d[0], d[1]).map(([x, y]) => unitAt(b, x, y)).filter((o): o is Unit => !!o && o.team !== u.team)
    if (!caught.length) continue
    const v = caught.length * 10 + caught.reduce((a, o) => a + (1 - o.hp / o.hpMax), 0)
    if (!best || v > best.v) best = { v, d }
  }
  return best?.d ?? null
}
export function applyBileMark(b: Battle, u: Unit, dx: number, dy: number): Ev[] {
  if (!CARDINAL.some(([x, y]) => x === dx && y === dy)) throw new Error('Direção inválida')
  u.charge = bileCells(b, u, dx, dy)
  u.taunt = null
  b.acted = true
  return [{ k: 'telegraph', u: u.id, cells: u.charge, ring: true }]
}
// Wyrm de Gelo: a Nevasca marca um anel de 2 a 3 casas (contando a diagonal) em volta do Wyrm; casa sem linha de visão
// para ele (atrás de um pinheiro ou pilar de gelo) fica de fora. Quem fica no anel leva o golpe e fica enregelado
export const FROST_IN = 2, FROST_OUT = 3
export function frostCells(b: Battle, u: Unit): XY[] {
  const m = mapOf(b)
  const out: XY[] = []
  for (let dy = -FROST_OUT; dy <= FROST_OUT; dy++) for (let dx = -FROST_OUT; dx <= FROST_OUT; dx++) {
    const x = u.x + dx, y = u.y + dy, d = Math.max(Math.abs(dx), Math.abs(dy))
    if (d < FROST_IN || !standable(m, x, y) || !lineOfSight(m, u.x, u.y, x, y)) continue
    out.push([x, y])
  }
  return out
}
// marca quando pelo menos um herói está no anel
// Faraó Sem Nome: Julgamento Solar marca as quatro diagonais a partir dele, até SUN_LEN casas. Obeliscos, palmeiras,
// estátuas e rochas barram o raio. No turno seguinte o sol negro acerta quem ficou nelas (u.charge → applyRing) e o
// Faraó recupera SUN_DRAIN do dano como vida.
export const SUN_LEN = 4, SUN_DRAIN = 0.5
export function sunCells(b: Battle, u: Unit): XY[] {
  const m = mapOf(b)
  const out: XY[] = []
  for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    for (let k = 1; k <= SUN_LEN; k++) {
      const x = u.x + dx * k, y = u.y + dy * k
      if (x < 0 || y < 0 || x >= m.n || y >= m.n) break
      const t = tileAt(m, x, y)
      if (t === 'pillar' || t === 'solid') break
      if (standable(m, x, y)) out.push([x, y])
    }
  }
  return out
}
// marca quando pelo menos um herói está numa diagonal
export function sunCaught(b: Battle, u: Unit): Unit[] {
  return sunCells(b, u).map(([x, y]) => unitAt(b, x, y)).filter((o): o is Unit => !!o && o.team !== u.team)
}
export function applySunMark(b: Battle, u: Unit): Ev[] {
  u.charge = sunCells(b, u)
  u.taunt = null
  b.acted = true
  return [{ k: 'telegraph', u: u.id, cells: u.charge, ring: true }]
}
export function frostCaught(b: Battle, u: Unit): Unit[] {
  return frostCells(b, u).map(([x, y]) => unitAt(b, x, y)).filter((o): o is Unit => !!o && o.team !== u.team)
}
export function applyFrostMark(b: Battle, u: Unit): Ev[] {
  u.charge = frostCells(b, u)
  u.taunt = null
  b.acted = true
  return [{ k: 'telegraph', u: u.id, cells: u.charge, ring: true }]
}
export const tombTarget = (b: Battle, u: Unit) => markTarget(b, u, TOMB_RANGE, tombCells)
export const prismTarget = (b: Battle, u: Unit) => markTarget(b, u, PRISM_RANGE, prismCells)
export function applyPrismMark(b: Battle, u: Unit, x: number, y: number): Ev[] {
  if (dist(u.x, u.y, x, y) > PRISM_RANGE) throw new Error('Longe demais')
  u.charge = prismCells(b, x, y)
  u.taunt = null
  b.acted = true
  return [{ k: 'telegraph', u: u.id, cells: u.charge, ring: true }]
}
export function applyTombMark(b: Battle, u: Unit, x: number, y: number): Ev[] {
  if (dist(u.x, u.y, x, y) > TOMB_RANGE) throw new Error('Longe demais')
  u.charge = tombCells(b, x, y)
  u.taunt = null
  b.acted = true
  return [{ k: 'telegraph', u: u.id, cells: u.charge, ring: true }]
}

// chefes que chamam reforços em dobro (dois quando há mais de um herói, até 4 chamados, a cada 4 turnos)
const bigCaller = (u: Unit) => u.behavior === 'ancient' || markBoss(u)
// Goblin Chefe e Ancião do Breu: chamam reforços nas casas livres em volta (no máximo 2 vivos por invocador)
export function callCells(b: Battle, u: Unit): XY[] {
  const m = mapOf(b)
  const out: XY[] = []
  for (let r = 1; r <= 2 && out.length < 2; r++)
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = u.x + dx, y = u.y + dy
      if (Math.abs(dx) + Math.abs(dy) !== r || !standable(m, x, y) || unitAt(b, x, y) || out.some(([a, c]) => a === x && c === y)) continue
      out.push([x, y])
    }
  return out
}
export const maxCalls = (u: Unit) => (markBoss(u) ? 3 : bigCaller(u) ? 4 : 2)
export const callers = (b: Battle, u: Unit) => b.units.filter((o) => alive(o) && o.master === u.id).length
export function canCall(b: Battle, u: Unit) {
  const d = u.enemy ? ENEMIES[u.enemy] : null
  return !!d?.summon && !u.summonCd && (u.calls ?? 0) < maxCalls(u) && callers(b, u) < 2 && callCells(b, u).length > 0
}
export function applyCall(b: Battle, u: Unit): Ev[] {
  const d = ENEMIES[ENEMIES[u.enemy!].summon!]
  const evs: Ev[] = []
  // o Ancião chama dois brotos quando há mais de um herói; sozinho, um
  const want = bigCaller(u) && b.units.filter((o) => o.kind === 'hero' && alive(o)).length > 1 ? 2 : 1
  for (const [x, y] of callCells(b, u).slice(0, Math.min(want, 2 - callers(b, u)))) {
    b.spawned = (b.spawned ?? 0) + 1
    const e = enemyUnit('c' + b.spawned, d, x, y, 1, 1, { level: u.level })
    e.master = u.id
    e.xp = Math.round((e.xp ?? d.xp) * 0.5) // reforço chamado vale metade
    e.gold = 0
    b.units.push(e)
    b.order.push(e.id)
    evs.push({ k: 'summon', u: u.id, unit: { ...e } })
  }
  u.summonCd = bigCaller(u) ? 4 : 3
  u.calls = (u.calls ?? 0) + 1
  b.acted = true
  b.moved = true
  return evs
}

// criaturas com respawn (editor de mundo): caídas há `every` rodadas voltam numa casa livre do ponto delas.
// Quem volta não dá XP nem ouro de novo; a luta termina quando todas estão caídas ao mesmo tempo.
function respawns(b: Battle): Ev[] {
  const evs: Ev[] = []
  for (const u of [...b.units]) {
    const r = u.respawn
    if (!r || alive(u) || u.team !== 'enemy') continue
    if (r.down === undefined) { r.down = b.round; continue }
    if (b.round - r.down < r.every) continue
    const m = mapOf(b)
    const cell = r.at.find(([x, y]) => standable(m, x, y) && !unitAt(b, x, y))
    if (!cell || !u.enemy || !ENEMIES[u.enemy]) continue
    b.spawned = (b.spawned ?? 0) + 1
    const e = enemyUnit('r' + b.spawned, ENEMIES[u.enemy], cell[0], cell[1], 1, r.hpScale, { level: r.level, elite: r.elite })
    e.xp = 0
    e.gold = 0
    e.leash = u.leash
    e.respawn = { ...r, down: undefined }
    u.respawn = undefined
    b.units.push(e)
    b.order.push(e.id)
    evs.push({ k: 'summon', u: e.id, unit: { ...e } })
  }
  return evs
}

export function checkEnd(b: Battle): Ev | null {
  if (b.status !== 'active') return null
  if (!b.units.some((u) => u.team === 'enemy' && alive(u))) { b.status = 'victory'; return { k: 'end', status: 'victory' } }
  if (!b.units.some((u) => u.kind === 'hero' && alive(u))) { b.status = 'defeat'; return { k: 'end', status: 'defeat' } }
  return null
}

// início de rodada: selos perdem uma rodada, pisos da Fundição acendem ou descarregam, chefe deixa de ficar exposto
function roundStart(b: Battle): Ev[] {
  const evs: Ev[] = []
  if (b.seals?.length) {
    for (const s of b.seals) s.turns--
    b.seals = b.seals.filter((s) => s.turns > 0)
  }
  for (const u of b.units) if (u.exposed) u.exposed--
  evs.push(...respawns(b))
  const f = b.forge
  if (!f) return evs
  if (f.warn.length || f.safe.length) {
    // descarga: quem ficou nas casas acesas leva o dano (a couraça das criaturas de escória aguenta)
    const hits: Hit[] = []
    for (const [x, y] of f.warn) {
      const t = unitAt(b, x, y)
      if (t && !t.fireproof) hits.push(strike(b, t, Math.max(1, Math.round(f.dmg * (t.team === 'ally' && sealAt(b, t.x, t.y) ? SEAL_FACTOR : 1)))))
    }
    const spawn: string[] = []
    if (f.desafio) {
      // no Desafio, a cada descarga uma Escória Viva sai da fornalha (no máximo uma por jogador viva ao mesmo tempo)
      const heroes = b.units.filter((u) => u.kind === 'hero').length
      const adds = b.units.filter((u) => alive(u) && u.enemy === 'escoria_viva').length
      const spot = ([[1, 0], [6, 0], [1, 1], [6, 1]] as XY[]).find(([x, y]) => !unitAt(b, x, y))
      if (adds < heroes - 1 && spot) {
        f.spawned = (f.spawned ?? 0) + 1
        const e = enemyUnit('a' + f.spawned, ENEMIES.escoria_viva, spot[0], spot[1], 1)
        b.units.push(e)
        b.order.push(e.id)
        spawn.push(e.id)
      }
    }
    evs.push({ k: 'forge', phase: 'fire', cells: f.warn, hits, ...(spawn.length ? { spawn } : {}) })
    f.warn = []
    f.safe = []
    f.pulled = []
  } else if (b.round % 2 === 0) {
    f.set = (f.set ? 0 : 1) as 0 | 1
    f.warn = forgeSet(mapOf(b), f.set)
    evs.push({ k: 'forge', phase: 'warn', cells: f.warn, hits: [] })
  }
  return evs
}

// passa a vez e aplica os efeitos de início de turno (congelado perde a vez, teia, escudo expira, selo, recurso regenera)
export function advance(b: Battle): Ev[] {
  const evs: Ev[] = []
  const end = checkEnd(b)
  if (end) return [end]
  const prev = current(b)
  if (prev) {
    prev.slowed = false
    // a provocação conta os turnos do inimigo provocado
    if (prev.taunt) { prev.taunt.turns--; if (prev.taunt.turns <= 0) prev.taunt = null }
    if (prev.marked) { prev.marked--; if (!prev.marked) prev.markAmp = 0 }
    if (prev.cursed) prev.cursed--
  }
  b.dashed = false
  for (let guard = 0; guard < 64; guard++) {
    b.turn++
    if (b.turn >= b.order.length) {
      b.turn = 0
      b.round++
      evs.push(...roundStart(b))
      const e2 = checkEnd(b)
      if (e2) { evs.push(e2); return evs }
    }
    const u = current(b)
    if (!u || !alive(u)) continue
    b.moved = false
    b.acted = false
    if (u.taunt && !b.units.some((t) => t.id === u.taunt!.by && alive(t))) u.taunt = null
    if (u.shieldTurns > 0) {
      u.shieldTurns--
      if (u.shieldTurns === 0 && u.shield > 0) { u.shield = 0; evs.push({ k: 'unshield', u: u.id }) }
    }
    // Selo de Vigília: aliado dentro recupera vida; com Selo Ardente, inimigo dentro queima
    const se = sealAt(b, u.x, u.y)
    if (se) {
      const owner = b.units.find((o) => o.id === se.owner)
      if (u.team === 'ally' && u.hp < u.hpMax) {
        const before = u.hp
        u.hp = Math.min(u.hpMax, u.hp + SPELLS.selo.flat + Math.floor((owner?.pot ?? 0) / 2))
        evs.push({ k: 'seal', u: u.id, heal: [{ u: u.id, dmg: 0, absorbed: 0, hp: u.hp, died: false, heal: u.hp - before }], burn: [] })
      } else if (u.team === 'enemy' && se.burn) {
        const h = strike(b, u, se.burn)
        evs.push({ k: 'seal', u: u.id, heal: [], burn: [h] })
        const e3 = checkEnd(b)
        if (e3) { evs.push(e3); return evs }
        if (!alive(u)) continue
      }
    }
    // veneno: dano no começo do turno (não passa pelo escudo nem pela evasão)
    if (u.poison && u.poison.turns > 0) {
      const dmg = Math.min(u.hp, u.poison.dmg)
      u.hp -= dmg
      u.poison.turns--
      const died = u.hp <= 0
      if (died) { u.frozen = false; u.charge = null; u.taunt = null }
      evs.push({ k: 'poison', u: u.id, hit: { u: u.id, dmg, absorbed: 0, hp: u.hp, died, poison: u.poison.turns } })
      if (!u.poison.turns || died) u.poison = null
      const e4 = checkEnd(b)
      if (e4) { evs.push(e4); return evs }
      if (died) continue
    }
    if (u.frozen) {
      u.frozen = false
      evs.push({ k: 'skip', u: u.id })
      continue
    }
    if (u.chargeCd) u.chargeCd--
    if (u.summonCd) u.summonCd--
    u.slowed = (u.webbed ?? 0) > 0
    if (u.webbed) u.webbed--
    if (u.team === 'ally' && u.mpMax > 0 && u.mp < u.mpMax) {
      const before = u.mp
      const regen = 3 + (['mago_fluxo', 'arq_folego', 'cle_prece', 'ass_folego', 'nec_pacto'].some((t) => has(u, t)) ? 3 : 0)
      u.mp = Math.min(u.mpMax, u.mp + regen)
      evs.push({ k: 'regen', u: u.id, mp: u.mp - before })
    }
    evs.push({ k: 'turn', u: u.id, round: b.round })
    return evs
  }
  return evs
}

// ------------------------------------------------------------------ criação de unidades e encontros
export function heroUnit(owner: string, c: Character, x: number, y: number): Unit {
  const s = effectiveStats(c)
  const cls = c.classe ?? 'mago'
  return {
    id: 'h:' + owner, team: 'ally', kind: 'hero', name: c.name, sprite: spriteOf(cls, c.look), x, y,
    hp: s.hpMax, hpMax: s.hpMax, mp: s.mpMax, mpMax: s.mpMax, atk: s.atk, def: s.def, mov: s.mov,
    spells: [...c.prepared], basic: CLASSES[cls].basic, shield: 0, shieldTurns: 0, frozen: false, owner, level: c.level, facing: 1,
    cls, talents: [...(c.talents ?? [])], pot: s.pot,
    webResist: s.webResist, ringMana: s.ringMana, ringUsed: false, allyGuard: s.allyGuard,
    potions: { pocao_vida: c.inventory.pocao_vida ?? 0, pocao_mana: c.inventory.pocao_mana ?? 0 },
    tactics: sanitizeTactics(c.tactics),
    ...((c.talents ?? []).includes('ass_evasao') ? { evade: 1 } : {}),
  }
}
export function liaUnit(x: number, y: number, level = 9): Unit {
  const s = liaStats(level)
  return {
    id: 'lia', team: 'ally', kind: 'companion', name: LIA.name, sprite: LIA.sprite, x, y,
    hp: s.hp, hpMax: s.hp, mp: s.mp, mpMax: s.mp, atk: s.atk, def: s.def, mov: s.mov,
    spells: ['escudo_lia'], basic: LIA.attack, shield: 0, shieldTurns: 0, frozen: false, owner: null, level, facing: 1,
  }
}
export interface EnemyOpts { level?: number; elite?: boolean }
export function enemyUnit(id: string, d: EnemyDef, x: number, y: number, scale = 1, hpScale = 1, o: EnemyOpts = {}): Unit {
  // criaturas do catálogo: atributos saem do papel e do nível da arena; a variante elite multiplica
  const cat = d.role ? MONSTER_BY_ID[d.id] : undefined
  if (cat) {
    const lv = Math.max(1, o.level ?? cat.level)
    const st = statsAt(cat.role, lv, !!o.elite && !cat.elite)
    const hp = Math.max(6, Math.round(st.hp * hpScale))
    return {
      id, team: 'enemy', kind: 'enemy', name: o.elite && !cat.elite ? cat.name + ' Elite' : cat.name, sprite: d.sprite, x, y,
      hp, hpMax: hp, mp: 0, mpMax: 0, atk: st.atk, def: st.def, mov: st.mov,
      spells: [...(cat.spells ?? [])], basic: cat.attack, shield: 0, shieldTurns: 0, frozen: false, owner: null, level: lv, facing: -1,
      enemy: d.id, behavior: cat.behavior, fly: cat.fly, boss: cat.boss, charge: null, chargeCd: 0, summonCd: cat.behavior === 'ancient' || MARK_BOSSES.has(cat.behavior) ? 1 : 2,
      res: cat.res ? { ...cat.res } : undefined, elite: !!o.elite || !!cat.elite, xp: st.xp, gold: st.gold,
    }
  }
  const hp = Math.max(8, Math.round(d.hp * scale * hpScale))
  return {
    id, team: 'enemy', kind: 'enemy', name: scale < 1 ? d.name.replace('Guerreiro', 'Rachado') : d.name, sprite: d.sprite, x, y,
    hp, hpMax: hp, mp: 0, mpMax: 0, atk: Math.max(3, Math.round(d.atk * scale)), def: Math.round(d.def * Math.min(1, scale + 0.2)), mov: d.mov,
    // chefes têm um golpe especial (spells) e um ataque corpo a corpo de reserva (basic)
    spells: d.behavior === 'brood' ? ['teia_mae'] : d.behavior === 'warden' ? ['eclipse'] : [],
    basic: d.behavior === 'brood' ? 'mordida' : d.behavior === 'warden' ? 'escudada' : d.attack,
    shield: 0, shieldTurns: 0, frozen: false, owner: null, level: 3, facing: -1,
    enemy: d.id, behavior: d.behavior, fly: d.fly, boss: d.boss, fireproof: d.fireproof, charge: null, chargeCd: 0,
  }
}

export function createBattle(id: string, encounter: Battle['encounter'], allies: Unit[], enemies: Unit[], region: RegionId = 'cripta'): Battle {
  const units = [...allies, ...enemies]
  const order = units.map((u) => u.id) // heróis (anfitrião primeiro), a Lia, depois os inimigos
  return { id, encounter, map: REGIONS[region].map, region, units, order, turn: 0, round: 1, moved: false, acted: false, status: encounter === 'lobby' ? 'lobby' : 'active' }
}

// posições dos esqueletos da Cripta. "intro" reproduz a arte: dois lado a lado, ao alcance da Tempestade.
export function formation(kind: 'intro' | 'patrulha', rand: () => number, count = 2): XY[] {
  if (kind === 'intro') return ([[3, 2], [5, 2], [4, 1], [2, 1]] as XY[]).slice(0, Math.max(2, count))
  const m = MAPS.cripta
  const free = (x: number, y: number, used: XY[]) => standable(m, x, y) && y < 4 && !(x === 0 && y === 0) && !used.some(([ux, uy]) => ux === x && uy === y)
  const used: XY[] = []
  const pick = (cands: XY[]) => {
    const ok = cands.filter(([x, y]) => free(x, y, used))
    if (!ok.length) return null
    const c = ok[Math.floor(rand() * ok.length)]
    used.push(c)
    return c
  }
  const all: XY[] = []
  for (let y = 0; y < 4; y++) for (let x = 0; x < N; x++) all.push([x, y])
  if (rand() < 0.55) {
    // par próximo (bom para a Tempestade e para o Tiro Perfurante) + avulsos
    const a = pick(all.filter(([, y]) => y >= 1))!
    const near = all.filter(([x, y]) => dist(x, y, a[0], a[1]) === 1 || (Math.abs(x - a[0]) === 1 && Math.abs(y - a[1]) === 1))
    pick(near) ?? pick(all)
    for (let i = 2; i < count; i++) pick(all.filter(([x, y]) => dist(x, y, a[0], a[1]) >= 4)) ?? pick(all)
  } else {
    // espalhados: alvos isolados
    for (let i = 0; i < count; i++) pick(all.filter(([x, y]) => used.every(([ux, uy]) => dist(x, y, ux, uy) >= 3))) ?? pick(all)
  }
  return used
}

// party: quantos aliados entram (heróis + Lia). Solo é o padrão; grupos maiores trazem mais criaturas e mais vida
// map: mapa usado no lugar do da região (teste de rascunho no editor de mundo)
export interface EncounterOpts { first: boolean; level: number; partyLevel?: number; sino?: string; easy?: boolean; party?: number; stage?: number; desafio?: boolean; map?: MapDef }
export const PARTY_HP = [0.85, 1, 1.12, 1.24] // criaturas comuns
export const BOSS_HP = [0.8, 1, 1.35, 1.65]
export const DESAFIO_HP = [1, 1.25, 1.65, 2.05] // chefe do Desafio, por número de jogadores (1–4)

// monta os inimigos de uma caça. Usa as mesmas criaturas que o quadro de caças lista para a região.
export function encounterFor(region: RegionId, rand: () => number, o: EncounterOpts): { kind: Battle['encounter']; enemies: Unit[]; forge?: Forge } {
  const m = o.map ?? MAPS[REGIONS[region].map]
  const n = Math.max(1, Math.min(4, o.party ?? 2))
  const used: XY[] = []
  const pick = (cands: XY[]): XY => {
    const ok = cands.filter(([x, y]) => standable(m, x, y) && !used.some(([ux, uy]) => ux === x && uy === y))
    const pool = ok.length ? ok : m.enemyZone.filter(([x, y]) => !used.some(([ux, uy]) => ux === x && uy === y))
    const c = pool[Math.floor(rand() * pool.length)]
    used.push(c)
    return c
  }
  const list: [string, XY][] = []
  // criaturas comuns extras para grupos de 3 e 4 (entram pelos cantos do fundo, longe da passagem)
  const extras = (id: string) => { for (let i = 2; i < n; i++) list.push([id, pick(i === 2 ? [[1, 0], [0, 1], [1, 1]] : [[6, 0], [7, 1], [6, 1]])]) }
  if (region === 'cripta' && !m.spawns) {
    const kind = o.first ? 'intro' : 'patrulha'
    const count = (o.first ? 2 : o.sino === 'tocar' ? 3 : 2 + (rand() < 0.35 ? 1 : 0)) + Math.max(0, n - 2)
    // heróis recém-criados (abaixo do nível 10) enfrentam esqueletos rachados, mais fracos
    const base = o.level < 10 ? Math.min(1, Math.max(0.4, (o.level + 4) / 14)) : 1
    // nova tentativa depois de perder a primeira caça do tutorial: esqueletos ainda mais rachados
    const scale = o.easy ? base * 0.7 : base
    return { kind, enemies: formation(kind, rand, count).map(([x, y], i) => enemyUnit('e' + (i + 1), ENEMIES.esqueleto, x, y, scale, PARTY_HP[n - 1])) }
  }
  // arenas do catálogo: o encontro vem dos dados da região (spawns) e as criaturas sobem até o nível do grupo.
  // Um mapa montado no editor de mundo traz os próprios pontos de criaturas (com faixa de nível, área e respawn).
  const spec = m.spawns ?? REGIONS[region].spawns
  if (spec) {
    const [lo, hi] = REGIONS[region].levels
    const want = o.partyLevel ?? o.level
    const lv = Math.max(lo, Math.min(hi, want))
    const enemies: Unit[] = []
    for (const sp of spec) {
      if ((sp.party ?? 1) > n) continue
      if (sp.repeat && o.first) continue
      if (sp.first && !o.first) continue
      if (sp.chance !== undefined && rand() >= sp.chance) continue
      const swap = !o.first && !!sp.alt && rand() < (sp.altChance ?? 0)
      const d = ENEMIES[swap ? sp.alt! : sp.id]
      const elite = !swap && !o.first && !!sp.elite && rand() < sp.elite
      const [x, y] = pick(sp.at)
      const level = sp.lv ? Math.max(sp.lv[0], Math.min(sp.lv[1], want)) : lv
      const hpScale = d.boss ? BOSS_HP[n - 1] : PARTY_HP[n - 1]
      const e = enemyUnit('e' + (enemies.length + 1), d, x, y, 1, hpScale, { level, elite })
      if (sp.area?.length) e.leash = sp.area.map(([ax, ay]) => key(ax, ay))
      if (sp.respawn) e.respawn = { every: sp.respawn, at: sp.at.map(([ax, ay]) => [ax, ay] as XY), level, elite, hpScale }
      enemies.push(e)
    }
    return { kind: 'caca', enemies }
  }
  let forge: Forge | undefined
  if (region === 'bosque') {
    list.push(['aranha_mae', pick([[4, 1], [3, 1], [4, 0]])])
    list.push(['lobo', pick([[0, 1], [1, 2], [1, 0]])])
    if (n >= 2) list.push(['lobo', pick([[7, 1], [7, 2], [6, 0]])])
    if (!o.first && rand() < 0.5) list.push(['aranha', pick([[3, 2], [5, 2], [2, 2]])])
    extras('aranha')
  } else if (region === 'mina') {
    list.push(['golem', pick([[3, 1], [4, 1], [4, 0]])])
    list.push(['morcego', pick([[0, 0], [1, 1], [0, 2]])])
    list.push(['morcego', pick([[7, 0], [6, 1], [7, 2]])])
    if (n >= 2) list.push(['morcego', pick([[4, 2], [1, 0], [6, 2]])])
    extras('morcego')
  } else if (region === 'ruinas') {
    list.push(['vigia', pick([[3, 0], [4, 0]])])
    const left = pick([[1, 0], [0, 1]])
    const right = pick([[6, 0], [7, 1]])
    list.push(['arqueiro', left], ['arqueiro', right])
    // a sentinela fica do lado do herói (mais perto da frente) de um dos arqueiros
    const ward = rand() < 0.5 ? left : right
    if (n >= 2) list.push(['sentinela', pick([[ward[0], ward[1] + 1], [ward[0] + 1, ward[1]], [ward[0] - 1, ward[1]]])])
    if (!o.first && n >= 2 && rand() < 0.5) { const w2 = ward === left ? right : left; list.push(['sentinela', pick([[w2[0], w2[1] + 1], [w2[0] - 1, w2[1]], [w2[0] + 1, w2[1]]])]) }
    extras('arqueiro')
  } else {
    // Fundição: dois encontros curtos e o chefe; o Desafio é só o chefe (mais forte) com escórias
    const stage = o.desafio ? 3 : Math.max(1, Math.min(3, o.stage ?? 1))
    if (stage === 1) { list.push(['escoria_viva', pick([[3, 1], [4, 1]])], ['fagulha', pick([[1, 1], [6, 1]])]); if (n >= 2) list.push(['escoria_viva', pick([[2, 2], [5, 2]])]) }
    else if (stage === 2) { list.push(['fagulha', pick([[1, 1], [2, 0]])], ['fagulha', pick([[6, 1], [5, 0]])], ['escoria_viva', pick([[3, 2], [4, 2]])]); if (n >= 2) list.push(['escoria_viva', pick([[3, 0], [4, 0]])]) }
    else { list.push(['sino_partido', pick([[3, 1], [4, 1]])]); if (n >= 2 || !o.desafio) list.push(['fagulha', pick([[1, 1], [6, 1]])]) }
    if (!o.desafio) extras('escoria_viva')
    forge = { set: 1, warn: [], safe: [], pulled: [], dmg: o.desafio ? 22 : 18, levers: leversOf(m), desafio: o.desafio, spawned: 0 }
  }
  const enemies = list.map(([id, [x, y]], i) => {
    const d = ENEMIES[id]
    const hpScale = o.desafio && d.boss ? DESAFIO_HP[n - 1] : d.boss ? BOSS_HP[n - 1] : PARTY_HP[n - 1]
    const e = enemyUnit('e' + (i + 1), d, x, y, 1, hpScale)
    if (id === 'sino_partido') e.armor = o.desafio ? 0.5 : 0.7
    return e
  })
  return { kind: 'caca', enemies, forge }
}

// tempo de animação de um lote de eventos (o servidor espera isso antes da próxima jogada automática)
export function animMs(evs: Ev[]): number {
  let t = 0
  for (const e of evs) {
    if (e.k === 'move') t += (e.dash ? 120 : 190) * e.path.length + 80
    else if (e.k === 'cast') t += e.spell === 'tempestade' || e.spell === 'meteoro' ? 1000 : SPELLS[e.spell].effect === 'shield' || SPELLS[e.spell].effect === 'heal' ? 650 : SPELLS[e.spell].melee ? 560 : SPELLS[e.spell].area || SPELLS[e.spell].shape ? 900 : 760
    else if (e.k === 'turn') t += 220
    else if (e.k === 'skip') t += 650
    else if (e.k === 'end') t += 600
    else if (e.k === 'start') t += 300
    else if (e.k === 'telegraph') t += 700
    else if (e.k === 'charge') t += 140 * Math.max(1, e.path.length) + 500
    else if (e.k === 'ring') t += 800
    else if (e.k === 'item') t += 600
    else if (e.k === 'forge') t += e.phase === 'fire' ? 900 : 600
    else if (e.k === 'lever') t += 700
    else if (e.k === 'seal') t += 400
    else if (e.k === 'blink') t += 520
    else if (e.k === 'summon') t += 800
    else if (e.k === 'poison') t += 450
  }
  return t
}
