// Regras de combate por turnos. Funções puras sobre o estado da batalha; usadas pelo servidor,
// pelo modo offline e pelo cliente (para pré-visualizar caminho, alcance, área e dano).
import { N, inBounds } from './layout.ts'
import { MAPS, standable, passable, lineOfSight, lineCells, type MapId, type MapDef } from './maps.ts'
import {
  SPELLS, ENEMIES, LIA, REGIONS, LOOKS, WEB_PENALTY, GUARD_FACTOR, CHARGE_POWER, effectiveStats,
  type SpellId, type Character, type EnemyDef, type Behavior, type RegionId,
} from './data.ts'

export type XY = [number, number]

export interface Unit {
  id: string
  team: 'ally' | 'enemy'
  kind: 'hero' | 'companion' | 'enemy'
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
  // mecânicas das regiões (opcionais para manter batalhas salvas antes delas)
  enemy?: string // id em ENEMIES
  behavior?: Behavior
  fly?: boolean
  boss?: boolean
  webbed?: number // turnos de teia restantes
  slowed?: boolean // preso na teia neste turno
  webResist?: number
  charge?: XY[] | null // linha marcada pelo golem
  chargeCd?: number
  ringMana?: number
  ringUsed?: boolean
  potions?: Record<string, number>
}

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
  status: 'active' | 'victory' | 'defeat' | 'lobby'
  retreated?: boolean
}

export interface Hit { u: string; dmg: number; absorbed: number; hp: number; died: boolean; frozen?: boolean; shield?: number; webbed?: number; guarded?: boolean }

export type Ev =
  | { k: 'move'; u: string; path: XY[] }
  | { k: 'cast'; u: string; spell: SpellId; x: number; y: number; cells: XY[]; hits: Hit[]; mana?: number }
  | { k: 'turn'; u: string; round: number }
  | { k: 'skip'; u: string }
  | { k: 'unshield'; u: string }
  | { k: 'regen'; u: string; mp: number }
  | { k: 'end'; status: 'victory' | 'defeat' }
  | { k: 'say'; who: string; text: string; kind: 'companion' | 'patrol' | 'system' }
  | { k: 'mark'; x: number; y: number; name: string }
  | { k: 'start'; encounter: string }
  | { k: 'telegraph'; u: string; cells: XY[] }
  | { k: 'charge'; u: string; path: XY[]; cells: XY[]; hits: Hit[] }
  | { k: 'item'; u: string; item: string; hp: number; mp: number }

export const key = (x: number, y: number) => `${x},${y}`
export const dist = (ax: number, ay: number, bx: number, by: number) => Math.abs(ax - bx) + Math.abs(ay - by)
export const alive = (u: Unit) => u.hp > 0
export const unitAt = (b: Battle, x: number, y: number) => b.units.find((u) => alive(u) && u.x === x && u.y === y)
export const current = (b: Battle): Unit | undefined => b.units.find((u) => u.id === b.order[b.turn])
export const foesOf = (b: Battle, u: Unit) => b.units.filter((o) => alive(o) && o.team !== u.team)
export const friendsOf = (b: Battle, u: Unit) => b.units.filter((o) => alive(o) && o.team === u.team)
export const mapOf = (b: Battle): MapDef => MAPS[b.map ?? 'cripta']
export const DIRS: XY[] = [[1, 0], [-1, 0], [0, 1], [0, -1]]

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
      const nn = { x, y, d: n.d + 1, prev: key(n.x, n.y), stand: standable(m, x, y) }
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

export function areaCells(spell: SpellId, x: number, y: number): XY[] {
  const r = SPELLS[spell].area
  const out: XY[] = []
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++)
      if (Math.abs(dx) + Math.abs(dy) <= r && inBounds(x + dx, y + dy)) out.push([x + dx, y + dy])
  return out
}

export function rangeCells(u: Unit, spell: SpellId, b?: Battle): XY[] {
  const r = SPELLS[spell].range
  const m = b ? mapOf(b) : null
  const out: XY[] = []
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if (dist(u.x, u.y, x, y) > r) continue
      if (x === u.x && y === u.y && SPELLS[spell].target !== 'ally') continue
      if (m && needsSight(spell) && !lineOfSight(m, u.x, u.y, x, y)) continue
      out.push([x, y])
    }
  return out
}

export const needsSight = (spell: SpellId) => SPELLS[spell].target !== 'ally' && !SPELLS[spell].melee
export const canUse = (u: Unit, spell: SpellId) => spell === u.basic || u.spells.includes(spell)

// arqueiro colado numa sentinela viva sofre metade do dano
export const guarded = (b: Battle, t: Unit) =>
  t.behavior === 'archer' && b.units.some((s) => alive(s) && s.behavior === 'guard' && s.team === t.team && dist(s.x, s.y, t.x, t.y) === 1)

export const damageOf = (atk: number, spell: SpellId, def: number) => Math.max(1, Math.round(atk * SPELLS[spell].power + SPELLS[spell].flat) - def)
// a prévia da interface e a batalha usam exatamente esta função
export function previewDamage(b: Battle, u: Unit, spell: SpellId, t: Unit) {
  const raw = damageOf(u.atk, spell, t.def)
  return guarded(b, t) ? Math.max(1, Math.round(raw * GUARD_FACTOR)) : raw
}

export interface Evaluation { ok: boolean; reason?: string; cells: XY[]; targets: Unit[] }

export function evaluate(b: Battle, u: Unit, spell: SpellId, x: number, y: number): Evaluation {
  const s = SPELLS[spell]
  const fail = (reason: string): Evaluation => ({ ok: false, reason, cells: inBounds(x, y) ? areaCells(spell, x, y) : [], targets: [] })
  if (!s || !canUse(u, spell)) return fail('Magia não preparada')
  if (u.mp < s.cost) return fail('Mana insuficiente')
  if (!inBounds(x, y)) return fail('Fora do tabuleiro')
  if (dist(u.x, u.y, x, y) > s.range) return fail('Fora de alcance')
  if (needsSight(spell) && !lineOfSight(mapOf(b), u.x, u.y, x, y)) return fail('Um pilar bloqueia a linha de visão')
  const cells = areaCells(spell, x, y)
  const at = unitAt(b, x, y)
  if (s.target === 'enemy') {
    if (!at || at.team === u.team) return fail('Escolha um inimigo')
    return { ok: true, cells, targets: [at] }
  }
  if (s.target === 'ally') {
    if (!at || at.team !== u.team) return fail('Escolha um aliado')
    return { ok: true, cells, targets: [at] }
  }
  const targets = cells.map(([cx, cy]) => unitAt(b, cx, cy)).filter((t): t is Unit => !!t && t.team !== u.team)
  if (!targets.length) return { ok: false, reason: 'Nenhum inimigo na área', cells, targets }
  return { ok: true, cells, targets }
}

function face(u: Unit, tx: number, ty: number) {
  const sx = (tx - ty) - (u.x - u.y)
  if (sx > 0) u.facing = 1
  else if (sx < 0) u.facing = -1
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
  return [{ k: 'move', u: u.id, path }]
}

function strike(b: Battle, t: Unit, dmg: number): Hit {
  const absorbed = Math.min(t.shield, dmg)
  t.shield -= absorbed
  if (t.shield <= 0) { t.shield = 0; t.shieldTurns = 0 }
  dmg -= absorbed
  t.hp = Math.max(0, t.hp - dmg)
  if (t.hp <= 0) { t.frozen = false; t.charge = null; t.webbed = 0; t.slowed = false }
  return { u: t.id, dmg, absorbed, hp: t.hp, died: t.hp <= 0 }
}

export function applyCast(b: Battle, u: Unit, spell: SpellId, x: number, y: number): Ev[] {
  if (b.acted) throw new Error('Você já agiu neste turno')
  const ev = evaluate(b, u, spell, x, y)
  if (!ev.ok) throw new Error(ev.reason)
  const s = SPELLS[spell]
  u.mp -= s.cost
  face(u, x, y)
  const hits: Hit[] = []
  for (const t of ev.targets) {
    if (s.effect === 'shield') {
      t.shield = s.flat
      t.shieldTurns = 2
      hits.push({ u: t.id, dmg: 0, absorbed: 0, hp: t.hp, died: false, shield: t.shield })
      continue
    }
    const isGuarded = guarded(b, t)
    const h = strike(b, t, previewDamage(b, u, spell, t))
    if (isGuarded) h.guarded = true
    if (s.effect === 'freeze' && t.hp > 0) { t.frozen = true; t.charge = null; h.frozen = true } // congelar cancela a investida marcada
    if (s.effect === 'web' && t.hp > 0) { t.webbed = Math.max(t.webbed ?? 0, s.web ?? 2); h.webbed = t.webbed }
    hits.push(h)
  }
  b.acted = true
  const out: Extract<Ev, { k: 'cast' }> = { k: 'cast', u: u.id, spell, x, y, cells: ev.cells, hits }
  // Anel da Vigília: mana no primeiro ataque que acerta em cada encontro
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
export function applyCharge(b: Battle, u: Unit): Ev[] {
  // avança pela linha marcada e para antes da primeira unidade; se for inimiga, ela leva a pancada
  const cells = u.charge ?? []
  u.charge = null
  u.chargeCd = 2
  const hits: Hit[] = []
  const path: XY[] = []
  for (const [x, y] of cells) {
    const t = unitAt(b, x, y)
    if (t) {
      if (t.team !== u.team) hits.push(strike(b, t, damageOf(Math.round(u.atk * CHARGE_POWER), 'pancada', t.def)))
      break
    }
    if (!standable(mapOf(b), x, y)) break
    path.push([x, y])
  }
  if (path.length) { const [lx, ly] = path[path.length - 1]; u.x = lx; u.y = ly }
  b.moved = true
  b.acted = true
  return [{ k: 'charge', u: u.id, path, cells, hits }]
}

export function checkEnd(b: Battle): Ev | null {
  if (b.status !== 'active') return null
  if (!b.units.some((u) => u.team === 'enemy' && alive(u))) { b.status = 'victory'; return { k: 'end', status: 'victory' } }
  if (!b.units.some((u) => u.kind === 'hero' && alive(u))) { b.status = 'defeat'; return { k: 'end', status: 'defeat' } }
  return null
}

// passa a vez e aplica os efeitos de início de turno (congelado perde a vez, teia, escudo expira, mana regenera)
export function advance(b: Battle): Ev[] {
  const evs: Ev[] = []
  const end = checkEnd(b)
  if (end) return [end]
  const prev = current(b)
  if (prev) prev.slowed = false
  for (let guard = 0; guard < 64; guard++) {
    b.turn++
    if (b.turn >= b.order.length) { b.turn = 0; b.round++ }
    const u = current(b)
    if (!u || !alive(u)) continue
    b.moved = false
    b.acted = false
    if (u.shieldTurns > 0) {
      u.shieldTurns--
      if (u.shieldTurns === 0 && u.shield > 0) { u.shield = 0; evs.push({ k: 'unshield', u: u.id }) }
    }
    if (u.frozen) {
      u.frozen = false
      evs.push({ k: 'skip', u: u.id })
      continue
    }
    if (u.chargeCd) u.chargeCd--
    u.slowed = (u.webbed ?? 0) > 0
    if (u.webbed) u.webbed--
    if (u.team === 'ally' && u.mpMax > 0 && u.mp < u.mpMax) {
      const before = u.mp
      u.mp = Math.min(u.mpMax, u.mp + 3)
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
  return {
    id: 'h:' + owner, team: 'ally', kind: 'hero', name: c.name, sprite: LOOKS[c.look ?? 'violeta']?.sprite ?? 'mage', x, y,
    hp: s.hpMax, hpMax: s.hpMax, mp: s.mpMax, mpMax: s.mpMax, atk: s.atk, def: s.def, mov: s.mov,
    spells: [...c.prepared], basic: 'dardo', shield: 0, shieldTurns: 0, frozen: false, owner, level: c.level, facing: 1,
    webResist: s.webResist, ringMana: s.ringMana, ringUsed: false,
    potions: { pocao_vida: c.inventory.pocao_vida ?? 0, pocao_mana: c.inventory.pocao_mana ?? 0 },
  }
}
export function liaUnit(x: number, y: number): Unit {
  return {
    id: 'lia', team: 'ally', kind: 'companion', name: LIA.name, sprite: LIA.sprite, x, y,
    hp: LIA.hp, hpMax: LIA.hp, mp: 0, mpMax: 0, atk: LIA.atk, def: LIA.def, mov: LIA.mov,
    spells: [], basic: LIA.attack, shield: 0, shieldTurns: 0, frozen: false, owner: null, level: 9, facing: 1,
  }
}
export function enemyUnit(id: string, d: EnemyDef, x: number, y: number, scale = 1): Unit {
  const hp = Math.max(8, Math.round(d.hp * scale))
  return {
    id, team: 'enemy', kind: 'enemy', name: scale < 1 ? d.name.replace('Guerreiro', 'Rachado') : d.name, sprite: d.sprite, x, y,
    hp, hpMax: hp, mp: 0, mpMax: 0, atk: Math.max(3, Math.round(d.atk * scale)), def: Math.round(d.def * Math.min(1, scale + 0.2)), mov: d.mov,
    // chefes têm um golpe especial (spells) e um ataque corpo a corpo de reserva (basic)
    spells: d.behavior === 'brood' ? ['teia_mae'] : d.behavior === 'warden' ? ['eclipse'] : [],
    basic: d.behavior === 'brood' ? 'mordida' : d.behavior === 'warden' ? 'escudada' : d.attack,
    shield: 0, shieldTurns: 0, frozen: false, owner: null, level: 3, facing: -1,
    enemy: d.id, behavior: d.behavior, fly: d.fly, boss: d.boss, charge: null, chargeCd: 0,
  }
}

export function createBattle(id: string, encounter: Battle['encounter'], allies: Unit[], enemies: Unit[], region: RegionId = 'cripta'): Battle {
  const units = [...allies, ...enemies]
  const order = units.map((u) => u.id) // herói do anfitrião, depois a vaga da companheira, depois os inimigos
  return { id, encounter, map: REGIONS[region].map, region, units, order, turn: 0, round: 1, moved: false, acted: false, status: encounter === 'lobby' ? 'lobby' : 'active' }
}

// posições dos esqueletos da Cripta. "intro" reproduz a arte: dois lado a lado, ao alcance da Tempestade.
export function formation(kind: 'intro' | 'patrulha', rand: () => number, count = 2): XY[] {
  if (kind === 'intro') return [[3, 2], [5, 2]]
  const m = MAPS.cripta
  const free = (x: number, y: number, used: XY[]) => standable(m, x, y) && y < 4 && !used.some(([ux, uy]) => ux === x && uy === y)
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
    // par próximo (bom para a Tempestade) + avulsos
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

export interface EncounterOpts { first: boolean; level: number; sino?: string; easy?: boolean }

// monta os inimigos de uma caça. Usa as mesmas criaturas que o quadro de caças lista para a região.
export function encounterFor(region: RegionId, rand: () => number, o: EncounterOpts): { kind: Battle['encounter']; enemies: Unit[] } {
  const m = MAPS[REGIONS[region].map]
  const used: XY[] = []
  const pick = (cands: XY[]): XY => {
    const ok = cands.filter(([x, y]) => standable(m, x, y) && !used.some(([ux, uy]) => ux === x && uy === y))
    const pool = ok.length ? ok : m.enemyZone.filter(([x, y]) => !used.some(([ux, uy]) => ux === x && uy === y))
    const c = pool[Math.floor(rand() * pool.length)]
    used.push(c)
    return c
  }
  const list: [string, XY][] = []
  if (region === 'cripta') {
    const kind = o.first ? 'intro' : 'patrulha'
    const count = o.first ? 2 : o.sino === 'tocar' ? 3 : 2 + (rand() < 0.35 ? 1 : 0)
    // heróis recém-criados (abaixo do nível 10) enfrentam esqueletos rachados, mais fracos
    const base = o.level < 10 ? Math.min(1, Math.max(0.4, (o.level + 4) / 14)) : 1
    // nova tentativa depois de perder a primeira caça do tutorial: esqueletos ainda mais rachados
    const scale = o.easy ? base * 0.7 : base
    return { kind, enemies: formation(kind, rand, count).map(([x, y], i) => enemyUnit('e' + (i + 1), ENEMIES.esqueleto, x, y, scale)) }
  }
  if (region === 'bosque') {
    list.push(['aranha_mae', pick([[4, 1], [3, 1], [4, 0]])])
    list.push(['lobo', pick([[0, 1], [1, 2], [1, 0]])])
    list.push(['lobo', pick([[7, 1], [7, 2], [6, 0]])])
    if (!o.first && rand() < 0.5) list.push(['aranha', pick([[3, 2], [5, 2], [2, 2]])])
  } else if (region === 'mina') {
    list.push(['golem', pick([[3, 1], [4, 1], [4, 0]])])
    list.push(['morcego', pick([[0, 0], [1, 1], [0, 2]])])
    list.push(['morcego', pick([[7, 0], [6, 1], [7, 2]])])
    list.push(['morcego', pick([[4, 2], [1, 0], [6, 2]])])
  } else {
    list.push(['vigia', pick([[3, 0], [4, 0]])])
    const left = pick([[1, 0], [0, 1]])
    const right = pick([[6, 0], [7, 1]])
    list.push(['arqueiro', left], ['arqueiro', right])
    // a sentinela fica do lado do herói (mais perto da frente) de um dos arqueiros
    const ward = rand() < 0.5 ? left : right
    list.push(['sentinela', pick([[ward[0], ward[1] + 1], [ward[0] + 1, ward[1]], [ward[0] - 1, ward[1]]])])
    if (!o.first && rand() < 0.5) { const w2 = ward === left ? right : left; list.push(['sentinela', pick([[w2[0], w2[1] + 1], [w2[0] - 1, w2[1]], [w2[0] + 1, w2[1]]])]) }
  }
  return { kind: 'caca', enemies: list.map(([id, [x, y]], i) => enemyUnit('e' + (i + 1), ENEMIES[id], x, y)) }
}

// tempo de animação de um lote de eventos (o servidor espera isso antes da próxima jogada automática)
export function animMs(evs: Ev[]): number {
  let t = 0
  for (const e of evs) {
    if (e.k === 'move') t += 190 * e.path.length + 80
    else if (e.k === 'cast') t += e.spell === 'tempestade' ? 1000 : e.spell === 'barreira' ? 650 : SPELLS[e.spell].melee ? 560 : SPELLS[e.spell].area ? 900 : 760
    else if (e.k === 'turn') t += 220
    else if (e.k === 'skip') t += 650
    else if (e.k === 'end') t += 600
    else if (e.k === 'start') t += 300
    else if (e.k === 'telegraph') t += 700
    else if (e.k === 'charge') t += 140 * Math.max(1, e.path.length) + 500
    else if (e.k === 'item') t += 600
  }
  return t
}
