// Decisões automáticas: patrulha de cada classe, Lia como auxiliar e o comportamento de cada criatura.
// Só produzem intenções; quem aplica são as mesmas funções de regra usadas pelo jogador.
import { SPELLS, DEFAULT_TACTICS, type SpellId, type Tactics } from './data.ts'
import { CANAL_ROW, HOLD_CELL, N } from './layout.ts'
import { lineOfSight, lineCells, standable, charAt } from './maps.ts'
import {
  type Battle, type Unit, type XY, reachable, destinations, foesOf, friendsOf, dist, areaCells, unitAt, distanceField, key, DIRS, alive,
  mapOf, needsSight, previewDamage, guarded, evaluate, spellRange, spellCost, healOf, sealAt, lineFrom, ringCells, shadowLanding, rangeCells, canCall, tombTarget, prismTarget, bileTarget, frostCaught, sunCaught,
} from './rules.ts'

export type Intent =
  | { type: 'move'; x: number; y: number }
  | { type: 'cast'; spell: SpellId; x: number; y: number }
  | { type: 'item'; item: string }
  | { type: 'telegraph'; dx: number; dy: number }
  | { type: 'charge' }
  | { type: 'ringMark' }
  | { type: 'tombMark'; x: number; y: number }
  | { type: 'prismMark'; x: number; y: number }
  | { type: 'bileMark'; dx: number; dy: number }
  | { type: 'frostMark' }
  | { type: 'sunMark' }
  | { type: 'ring' }
  | { type: 'call' }
  | { type: 'end' }
export interface Plan { steps: Intent[]; reason: string }

function positions(b: Battle, u: Unit): XY[] {
  if (b.moved) return [[u.x, u.y]]
  return destinations(reachable(b, u)).map((n) => [n.x, n.y] as XY)
}
const nearest = (b: Battle, u: Unit, x: number, y: number) => Math.min(9, ...foesOf(b, u).map((f) => dist(x, y, f.x, f.y)))
const withMove = (u: Unit, [x, y]: XY, act: Intent): Intent[] => (x === u.x && y === u.y ? [act] : [{ type: 'move', x, y }, act])
const canHitFrom = (b: Battle, spell: SpellId, px: number, py: number, tx: number, ty: number, u?: Unit) =>
  dist(px, py, tx, ty) <= spellRange(u, spell) && (!needsSight(spell) || lineOfSight(mapOf(b), px, py, tx, ty))
// avalia a habilidade como se o herói estivesse em p (mesmas regras da interface)
const at = (u: Unit, [x, y]: XY): Unit => ({ ...u, x, y })
const evalFrom = (b: Battle, u: Unit, p: XY, spell: SpellId, x: number, y: number) => {
  if (p[0] === u.x && p[1] === u.y) return evaluate(b, u, spell, x, y)
  const moved = { ...b, units: b.units.map((o) => (o.id === u.id ? at(o, p) : o)) }
  return evaluate(moved, at(u, p), spell, x, y)
}

// casas perigosas no próximo instante: investida marcada, Badalada marcada e pisos acesos da Fundição
export function dangerCells(b: Battle, u: Unit): Set<string> {
  const s = new Set<string>()
  for (const f of foesOf(b, u)) for (const [x, y] of f.charge ?? []) s.add(key(x, y))
  if (u.team === 'ally' && !u.fireproof) for (const [x, y] of b.forge?.warn ?? []) s.add(key(x, y))
  return s
}

// melhor conjuração em área a partir das posições possíveis
function bestArea(b: Battle, u: Unit, spell: SpellId, pos: XY[], score: (p: XY, n: number) => number) {
  let best: { score: number; pos: XY; c: XY; n: number } | null = null
  for (const p of pos)
    for (let cy = 0; cy < N; cy++)
      for (let cx = 0; cx < N; cx++) {
        if (!canHitFrom(b, spell, p[0], p[1], cx, cy, u)) continue
        const n = areaCells(spell, cx, cy, u).filter(([x, y]) => { const t = unitAt(b, x, y); return t && t.team !== u.team }).length
        if (!n) continue
        const s = score(p, n)
        if (!best || s > best.score) best = { score: s, pos: p, c: [cx, cy], n }
      }
  return best
}

// ------------------------------------------------------------------ heróis (patrulha e jogador ausente)
interface Ctx { foes: Unit[]; pos: XY[]; danger: Set<string>; inDanger: boolean; posScore: (p: XY) => number; prio: (f: Unit) => number }
const tac = (u: Unit): Tactics => u.tactics ?? DEFAULT_TACTICS
// preferência de alvo da tática (somada à pontuação de cada alvo)
const DANGEROUS = new Set(['ranged', 'caster', 'support', 'archer', 'web', 'spark', 'summoner'])
function prioOf(u: Unit): (f: Unit) => number {
  const t = tac(u).target
  if (t === 'fraco') return (f) => (1 - f.hp / f.hpMax) * 10
  if (t === 'perigoso') return (f) => (DANGEROUS.has(f.behavior ?? '') ? 12 : 0)
  if (t === 'elite') return (f) => (f.boss ? 14 : f.elite ? 12 : 0)
  return () => 0
}
function context(b: Battle, u: Unit, keep = 4): Ctx {
  const foes = foesOf(b, u)
  const danger = dangerCells(b, u)
  const all = positions(b, u)
  const safe = all.filter(([x, y]) => !danger.has(key(x, y)))
  const pos = safe.length ? safe : all
  const posScore = (p: XY) => Math.min(keep, nearest(b, u, p[0], p[1])) * 3 - (p[0] !== u.x || p[1] !== u.y ? 3 : 0)
  return { foes, pos, danger, inDanger: danger.has(key(u.x, u.y)), posScore, prio: prioOf(u) }
}

// regras comuns a todas as classes: poção com vida baixa e alavanca da Fundição
function common(b: Battle, u: Unit, c: Ctx): Plan | null {
  const t = tac(u)
  if (t.potion > 0 && u.hp < u.hpMax * t.potion && (u.potions?.pocao_vida ?? 0) > 0 && !b.acted && !(u.cls === 'clerigo' && u.spells.includes('cura') && u.mp >= spellCost(u, 'cura'))) {
    const p = c.pos.reduce((a, q) => (c.posScore(q) > c.posScore(a) ? q : a), c.pos[0])
    return { steps: withMove(u, p, { type: 'item', item: 'pocao_vida' }), reason: 'Vida baixa → Poção de Vida' }
  }
  // recurso no fim e alguma habilidade preparada que ele pagaria: poção de recurso
  const costs = u.spells.map((sp) => spellCost(u, sp)).filter((v) => v > 0)
  if (t.manaPotion && costs.length && u.mp < Math.min(...costs) && u.mpMax >= Math.min(...costs) && (u.potions?.pocao_mana ?? 0) > 0 && !b.acted && c.foes.length >= 2)
    return { steps: [{ type: 'item', item: 'pocao_mana' }], reason: 'Sem recurso → Poção de Recurso' }
  const f = b.forge
  if (f && f.warn.length && !b.acted) {
    // alavanca: abre a faixa segura de quem está no piso aceso e expõe o chefe
    const boss = c.foes.find((e) => e.armor !== undefined && !e.exposed)
    const allyOnFire = friendsOf(b, u).some((a) => f.warn.some(([x, y]) => a.x === x && a.y === y))
    if (boss || allyOnFire) {
      for (const [i, l] of f.levers.entries()) {
        if (f.pulled.includes(i)) continue
        const p = c.pos.filter((q) => dist(q[0], q[1], l.x, l.y) === 1).sort((a, q) => c.posScore(q) - c.posScore(a))[0]
        if (p) return { steps: withMove(u, p, { type: 'cast', spell: 'alavanca', x: l.x, y: l.y }), reason: boss ? 'Pisos acesos → alavanca: faixa segura e chefe exposto' : 'Pisos acesos → alavanca para abrir a faixa segura' }
      }
    }
  }
  return null
}

// ataque básico no melhor alvo (o que mais sofre), de onde for mais seguro
function basicAttack(b: Battle, u: Unit, c: Ctx, why: string): Plan | null {
  let best: { score: number; pos: XY; t: Unit } | null = null
  for (const p of c.pos)
    for (const f of c.foes) {
      if (!canHitFrom(b, u.basic, p[0], p[1], f.x, f.y, u)) continue
      const dmg = previewDamage(b, at(u, p), u.basic, f)
      const score = (dmg >= f.hp ? 60 : 0) + dmg * 2 - f.hp * 0.5 + c.posScore(p) + (f.boss ? 2 : 0) + (f.exposed ? 8 : 0) + c.prio(f)
      if (!best || score > best.score) best = { score, pos: p, t: f }
    }
  if (!best) return null
  // o alvo ao alcance está protegido e um curandeiro inimigo fica fora de alcance: bater no protegido não acaba nunca
  // (a cura repõe o dano pela metade); contorna até o curandeiro
  if (guarded(b, best.t)) {
    const healer = c.foes.find((f) => f.spells.some((sp) => SPELLS[sp].effect === 'heal') && !c.pos.some((p) => canHitFrom(b, u.basic, p[0], p[1], f.x, f.y, u)))
    if (healer) {
      const plan = approach(b, u, DIRS.map(([dx, dy]) => [healer.x + dx, healer.y + dy] as XY), 'Curandeiro atrás do escudo → contorna até ele')
      if (plan.steps.some((s) => s.type === 'move')) return plan
    }
  }
  return { steps: withMove(u, best.pos, { type: 'cast', spell: u.basic, x: best.t.x, y: best.t.y }), reason: guarded(b, best.t) ? 'Só sobra arqueiro protegido → ataque básico' : c.inDanger ? 'Saindo da área de perigo → ataque básico' : why }
}

// aproximar pelo caminho a pé (contornando troncos, vagonetes e pilares) até uma casa de onde o ataque básico alcança
function advanceTo(b: Battle, u: Unit, c: Ctx, keep = 2): Plan {
  const m = mapOf(b)
  const melee = !!SPELLS[u.basic].melee
  const spots: XY[] = []
  for (let y = 0; y < m.n; y++) for (let x = 0; x < m.n; x++) {
    if (!standable(m, x, y)) continue
    if (c.foes.some((f) => canHitFrom(b, u.basic, x, y, f.x, f.y, u) && (melee || dist(x, y, f.x, f.y) >= Math.min(keep, 2)))) spots.push([x, y])
  }
  const field = distanceField(b, spots, (x, y) => { const t = unitAt(b, x, y); return !!t && t.team !== u.team })
  let bestP: XY = [u.x, u.y], bestV = -Infinity
  for (const p of c.pos) {
    const d = nearest(b, u, p[0], p[1])
    const walk = field.get(key(p[0], p[1]))
    const sight = c.foes.some((f) => lineOfSight(m, p[0], p[1], f.x, f.y)) ? 2 : 0
    const v = walk !== undefined ? -walk * 10 + (d < keep && !melee ? -50 : 0) + sight : (d < keep ? -50 : -d) + sight - 100
    if (v > bestV) { bestV = v; bestP = p }
  }
  const reason = c.inDanger ? 'Saindo da área de perigo' : 'Avançando até ter alcance'
  return { steps: bestP[0] === u.x && bestP[1] === u.y ? [{ type: 'end' }] : [{ type: 'move', x: bestP[0], y: bestP[1] }, { type: 'end' }], reason }
}

// Mago (regra da patrulha, fácil de perceber):
// 0) fora da área de perigo; vida baixa → poção; golem marcando investida → Lança de Gelo;
// 1) se dois inimigos cabem na Tempestade Arcana e há mana, conjura a Tempestade;
// 2) senão, ataque básico no alvo que mais sofre (arqueiro protegido sofre metade);
// 3) senão, avança até ficar ao alcance, com linha de visão.
function planMage(b: Battle, u: Unit, c: Ctx): Plan {
  const golem = c.foes.find((f) => f.charge?.length && f.behavior === 'charger')
  if (golem && u.spells.includes('lanca_gelo') && u.mp >= SPELLS.lanca_gelo.cost) {
    const p = c.pos.filter((q) => canHitFrom(b, 'lanca_gelo', q[0], q[1], golem.x, golem.y, u)).sort((a, q) => c.posScore(q) - c.posScore(a))[0]
    if (p) return { steps: withMove(u, p, { type: 'cast', spell: 'lanca_gelo', x: golem.x, y: golem.y }), reason: `${golem.name} marcou a investida → congelar` }
  }
  let pairExists = false
  // Meteoro: três ou mais no quadrado (ou dois, com mana sobrando)
  if (u.spells.includes('meteoro') && u.mp >= spellCost(u, 'meteoro')) {
    const best = bestArea(b, u, 'meteoro', c.pos, (p, n) => n * 100 + c.posScore(p))
    if (best && (best.n >= 3 || (best.n >= 2 && u.mp >= spellCost(u, 'meteoro') + 8)))
      return { steps: withMove(u, best.pos, { type: 'cast', spell: 'meteoro', x: best.c[0], y: best.c[1] }), reason: `${best.n} alvos no quadrado → Meteoro` }
  }
  if (u.spells.includes('tempestade')) {
    const best = bestArea(b, u, 'tempestade', c.pos, (p, n) => (n >= 2 ? n * 100 + c.posScore(p) : -1))
    if (best && best.n >= 2) {
      pairExists = true
      if (u.mp >= spellCost(u, 'tempestade'))
        return { steps: withMove(u, best.pos, { type: 'cast', spell: 'tempestade', x: best.c[0], y: best.c[1] }), reason: `${best.n} alvos na Tempestade → conjurar` }
    }
  }
  if (pairExists && (u.potions?.pocao_mana ?? 0) > 0 && nearest(b, u, u.x, u.y) > 1)
    return { steps: [{ type: 'item', item: 'pocao_mana' }], reason: 'Sem mana para a Tempestade → Poção de Mana' }
  return basicAttack(b, u, c, pairExists && u.mp < SPELLS.tempestade.cost ? 'Sem mana para a Tempestade → ataque básico' : 'Alvo isolado → ataque básico') ?? advanceTo(b, u, c)
}

// Paladino: avança até o inimigo; ergue o escudo cercado ou ferido; provoca para tirar inimigos de cima de um aliado
function planPaladin(b: Battle, u: Unit, c: Ctx): Plan {
  const adj = c.foes.filter((f) => dist(u.x, u.y, f.x, f.y) === 1)
  const canShield = u.spells.includes('erguer_escudo') && u.mp >= spellCost(u, 'erguer_escudo') && u.shield === 0
  // o escudo dura duas rodadas: ergue quando o golpe que vem por aí é grande (cercado e já ferido, ou muito ferido)
  if (canShield && ((adj.length >= 2 && u.hp < u.hpMax * 0.8) || (adj.length && u.hp < u.hpMax * 0.5)))
    return { steps: [{ type: 'cast', spell: 'erguer_escudo', x: u.x, y: u.y }], reason: adj.length >= 2 ? 'Cercado → erguer o escudo' : 'Ferido e em combate → erguer o escudo' }
  // provocar: inimigos ameaçando um aliado e ao alcance do brado (de onde der para chegar)
  const allies = friendsOf(b, u).filter((a) => a.id !== u.id)
  if (u.spells.includes('provocar') && u.mp >= spellCost(u, 'provocar') && allies.length) {
    let best: { n: number; p: XY } | null = null
    for (const p of c.pos) {
      const ev = evalFrom(b, u, p, 'provocar', p[0], p[1])
      // só conta quem ameaça o aliado mais do que o próprio cavaleiro: quem já está batendo nele não precisa de brado
      const n = ev.targets.filter((t) => !t.taunt && allies.some((a) => dist(a.x, a.y, t.x, t.y) <= 2 && dist(a.x, a.y, t.x, t.y) < dist(u.x, u.y, t.x, t.y))).length
      if (n >= 1 && (!best || n > best.n)) best = { n, p }
    }
    if (best && best.n >= (allies.some((a) => a.hp < a.hpMax * 0.5) ? 1 : 2))
      return { steps: withMove(u, best.p, { type: 'cast', spell: 'provocar', x: best.p[0], y: best.p[1] }), reason: `${best.n} inimigo(s) em cima de um aliado → provocar` }
  }
  const atk = basicAttack(b, u, c, 'Inimigo ao lado → golpe de espada')
  if (atk) return atk
  // aproxima-se do inimigo mais próximo (o paladino quer ficar colado)
  return advanceTo(b, u, { ...c, posScore: () => 0 }, 1)
}

// Arqueiro: Tiro Perfurante com dois na linha; senão, Disparo; salta para longe de quem chegar perto
function planArcher(b: Battle, u: Unit, c: Ctx): Plan {
  const adj = c.foes.filter((f) => dist(u.x, u.y, f.x, f.y) === 1)
  // há casa a pé, longe de quem está colado, de onde dá para atirar? então nem precisa saltar
  const walkAway = c.pos.some((p) => nearest(b, u, p[0], p[1]) >= 2 && c.foes.some((f) => canHitFrom(b, u.basic, p[0], p[1], f.x, f.y, u)))
  if (adj.length && !walkAway && !b.dashed && !b.moved && u.spells.includes('passo_agil') && u.mp >= spellCost(u, 'passo_agil')) {
    const r = spellRange(u, 'passo_agil')
    const cells = destinations(reachable(b, { ...u, slowed: false }, r)).filter((n) => n.d > 0 && !c.danger.has(key(n.x, n.y)))
    const best = cells.sort((a, q) => nearest(b, u, q.x, q.y) - nearest(b, u, a.x, a.y))[0]
    if (best && nearest(b, u, best.x, best.y) >= 2) return { steps: [{ type: 'cast', spell: 'passo_agil', x: best.x, y: best.y }], reason: 'Inimigo colado → Passo Ágil para longe' }
  }
  if (u.spells.includes('tiro_perfurante') && u.mp >= spellCost(u, 'tiro_perfurante')) {
    let best: { n: number; p: XY; c: XY; s: number } | null = null
    for (const p of c.pos)
      for (const [dx, dy] of DIRS) {
        const line = lineFrom(b, at(u, p), p[0] + dx, p[1] + dy, spellRange(u, 'tiro_perfurante')) ?? []
        const n = line.filter(([x, y]) => { const t = unitAt(b, x, y); return t && t.team !== u.team }).length
        if (n >= 2 && line.length) { const s = n * 100 + c.posScore(p); if (!best || s > best.s) best = { n, p, c: line[line.length - 1], s } }
      }
    if (best) return { steps: withMove(u, best.p, { type: 'cast', spell: 'tiro_perfurante', x: best.c[0], y: best.c[1] }), reason: `${best.n} inimigos em linha → Tiro Perfurante` }
  }
  if (u.spells.includes('flecha_venenosa') && u.mp >= spellCost(u, 'flecha_venenosa') + 4) {
    let best: { v: number; p: XY; t: Unit } | null = null
    for (const p of c.pos) for (const f of c.foes) {
      if (f.poison || f.hp < f.hpMax * 0.3 || !canHitFrom(b, 'flecha_venenosa', p[0], p[1], f.x, f.y, u)) continue
      const v = f.hp + (f.boss ? 20 : 0) + c.posScore(p)
      if (!best || v > best.v) best = { v, p, t: f }
    }
    if (best) return { steps: withMove(u, best.p, { type: 'cast', spell: 'flecha_venenosa', x: best.t.x, y: best.t.y }), reason: `${best.t.name} resistente → Flecha de Espinhos (veneno)` }
  }
  return basicAttack(b, u, c, 'Alvo à vista → disparo') ?? advanceTo(b, u, c, 3)
}

// Assassino: marca o alvo mais fraco, some nas sombras até as costas dele e apunhala (crítico); ferido, se afasta
function planAssassin(b: Battle, u: Unit, c: Ctx): Plan {
  const adj = c.foes.filter((f) => dist(u.x, u.y, f.x, f.y) === 1)
  // vida baixa e cercado: recua (o passo sombrio deixa colado em alguém, então anda)
  if (u.hp < u.hpMax * 0.3 && adj.length >= 2 && !b.moved) {
    const away = c.pos.filter((p) => nearest(b, u, p[0], p[1]) >= 2).sort((a, q) => nearest(b, u, q[0], q[1]) - nearest(b, u, a[0], a[1]))[0]
    if (away) return { steps: [{ type: 'move', x: away[0], y: away[1] }, { type: 'end' }], reason: 'Ferido e cercado → recua' }
  }
  // alvo: o que mais sofre com a punhalada (marcado ou flanqueado vale crítico)
  const prey = [...c.foes].sort((a, q) => (a.hp - (a.marked ? 8 : 0) - (a.boss ? -6 : 0)) - (q.hp - (q.marked ? 8 : 0) - (q.boss ? -6 : 0)))
  // 1) dá para apunhalar já (andando)?
  const stab = basicAttack(b, u, { ...c, posScore: (p) => c.posScore(p) * 0.2 }, 'Alvo ao alcance → Punhalada')
  const stabT = stab && stab.steps.find((s) => s.type === 'cast') as Extract<Intent, { type: 'cast' }> | undefined
  const stabUnit = stabT ? unitAt(b, stabT.x, stabT.y) : undefined
  if (stab && stabUnit && (stabUnit.marked || previewDamage(b, u, 'punhalada', stabUnit) >= stabUnit.hp)) return stab
  // 2) já marcou alguém e o passo sombrio alcança: vai nele antes de marcar outro (senão marca um alvo novo a cada turno)
  if (u.spells.includes('passo_sombrio') && !b.dashed && u.mp >= spellCost(u, 'passo_sombrio') && !b.acted) {
    const t = prey.find((f) => f.marked && dist(u.x, u.y, f.x, f.y) <= spellRange(u, 'passo_sombrio') && dist(u.x, u.y, f.x, f.y) > 1 && shadowLanding(b, u, f))
    if (t) return { steps: [{ type: 'cast', spell: 'passo_sombrio', x: t.x, y: t.y }, { type: 'cast', spell: 'punhalada', x: t.x, y: t.y }], reason: `Passo Sombrio até ${t.name} (marcado) → Punhalada` }
  }
  // 3) marca à distância o alvo que vai apunhalar (se ainda não agiu e ninguém está marcado)
  if (u.spells.includes('marca_sombria') && !c.foes.some((f) => f.marked) && u.mp >= spellCost(u, 'marca_sombria') + (u.spells.includes('passo_sombrio') ? spellCost(u, 'passo_sombrio') : 0) && !b.acted) {
    const t = prey.find((f) => !f.marked && c.pos.some((p) => canHitFrom(b, 'marca_sombria', p[0], p[1], f.x, f.y, u)))
    if (t && !adj.length) {
      const p = c.pos.filter((q) => canHitFrom(b, 'marca_sombria', q[0], q[1], t.x, t.y, u)).sort((a, q) => dist(q[0], q[1], t.x, t.y) - dist(a[0], a[1], t.x, t.y))[0]
      return { steps: withMove(u, p, { type: 'cast', spell: 'marca_sombria', x: t.x, y: t.y }), reason: `Marca em ${t.name} → a próxima punhalada é crítica` }
    }
  }
  // 4) passo sombrio até um alvo (ação livre) e punhalada
  if (u.spells.includes('passo_sombrio') && !b.dashed && u.mp >= spellCost(u, 'passo_sombrio') && !b.acted) {
    const t = prey.find((f) => (f.marked || !adj.length) && dist(u.x, u.y, f.x, f.y) <= spellRange(u, 'passo_sombrio') && dist(u.x, u.y, f.x, f.y) > 1 && shadowLanding(b, u, f))
    if (t) return { steps: [{ type: 'cast', spell: 'passo_sombrio', x: t.x, y: t.y }, { type: 'cast', spell: 'punhalada', x: t.x, y: t.y }], reason: `Passo Sombrio até ${t.name} → Punhalada` }
  }
  return stab ?? advanceTo(b, u, { ...c, posScore: () => 0 }, 1)
}

// Necromante: ergue o servo; Maldição quando dois cabem na cruz; senão, Toque Espectral (rouba vida)
function planNecro(b: Battle, u: Unit, c: Ctx): Plan {
  const servant = b.units.find((o) => o.master === u.id && alive(o))
  if (!servant && u.spells.includes('erguer_servo') && u.mp >= spellCost(u, 'erguer_servo')) {
    const cells = rangeCells(u, 'erguer_servo', b).sort((a, q) => nearest(b, u, a[0], a[1]) - nearest(b, u, q[0], q[1]))
    if (cells.length) return { steps: [{ type: 'cast', spell: 'erguer_servo', x: cells[0][0], y: cells[0][1] }], reason: 'Sem servo → Erguer Servo' }
  }
  if (u.spells.includes('maldicao') && u.mp >= spellCost(u, 'maldicao')) {
    const best = bestArea(b, u, 'maldicao', c.pos, (p, n) => n * 100 + c.posScore(p))
    if (best && (best.n >= 2 || (best.n >= 1 && c.foes.some((f) => f.boss && !f.cursed) && u.mp >= spellCost(u, 'maldicao') + 10)))
      return { steps: withMove(u, best.pos, { type: 'cast', spell: 'maldicao', x: best.c[0], y: best.c[1] }), reason: `${best.n} alvo(s) na cruz → Maldição` }
  }
  return basicAttack(b, u, c, u.hp < u.hpMax * 0.6 ? 'Ferido → Toque Espectral (rouba vida)' : 'Alvo ao alcance → Toque Espectral') ?? advanceTo(b, u, c, 3)
}

// Servo de Ossos: avança no inimigo mais perto do necromante e golpeia
export function planSummon(b: Battle, u: Unit): Plan {
  const master = b.units.find((o) => o.id === u.master && alive(o))
  if (!master) return approach(b, u, null, 'avança')
  const foes = foesOf(b, u)
  const threat = [...foes].sort((a, q) => dist(a.x, a.y, master.x, master.y) - dist(q.x, q.y, master.x, master.y))[0]
  return approach(b, u, threat ? DIRS.map(([dx, dy]) => [threat.x + dx, threat.y + dy] as XY) : null, 'protege o necromante')
}

// Clérigo: cura quem estiver abaixo da metade; consagra o selo onde está; senão, Raio de Luz de dentro do selo
function planCleric(b: Battle, u: Unit, c: Ctx): Plan {
  const friends = friendsOf(b, u)
  if (u.spells.includes('cura') && u.mp >= spellCost(u, 'cura')) {
    const hurt = friends.filter((f) => f.hp < f.hpMax * tac(u).heal).sort((a, q) => a.hp / a.hpMax - q.hp / q.hpMax)[0]
    // ferido mas não por um fio, e um Raio de Luz derruba alguém agora: derruba (curar sem parar enquanto
    // três batem não acaba nunca; um inimigo a menos corta o dano que entra)
    if (hurt?.id === u.id && u.hp >= u.hpMax * 0.3) {
      const kill = c.pos.flatMap((p) => c.foes.filter((f) => canHitFrom(b, u.basic, p[0], p[1], f.x, f.y, u) && previewDamage(b, at(u, p), u.basic, f) >= f.hp).map((f) => ({ p, f })))
        .sort((a, q) => c.posScore(q.p) - c.posScore(a.p))[0]
      if (kill) return { steps: withMove(u, kill.p, { type: 'cast', spell: u.basic, x: kill.f.x, y: kill.f.y }), reason: 'Ferido, mas um Raio de Luz derruba ' + kill.f.name }
    }
    if (hurt) {
      const p = c.pos.filter((q) => hurt.id === u.id || dist(q[0], q[1], hurt.x, hurt.y) <= spellRange(u, 'cura')).sort((a, q) => c.posScore(q) - c.posScore(a))[0]
      if (p) { const tx = hurt.id === u.id ? p : ([hurt.x, hurt.y] as XY); return { steps: withMove(u, p, { type: 'cast', spell: 'cura', x: tx[0], y: tx[1] }), reason: `${hurt.id === u.id ? 'Vida baixa' : hurt.name + ' ferido'} → Cura` } }
    }
  }
  const mine = (b.seals ?? []).find((s) => s.owner === u.id)
  const reserve = u.spells.includes('cura') ? spellCost(u, 'cura') : 0
  if (!mine && u.spells.includes('selo') && u.mp >= spellCost(u, 'selo') + Math.min(reserve, 4) && nearest(b, u, u.x, u.y) <= 5) {
    // fica onde der para acertar alguém de dentro do selo
    const sorted = [...c.pos].sort((a, q) => c.posScore(q) - c.posScore(a))
    const p = sorted.find((q) => c.foes.some((f) => canHitFrom(b, u.basic, q[0], q[1], f.x, f.y, u))) ?? sorted[0]
    if (p) return { steps: withMove(u, p, { type: 'cast', spell: 'selo', x: p[0], y: p[1] }), reason: 'Inimigos chegando → Selo de Vigília' }
  }
  // dentro do próprio selo o Raio de Luz fica mais forte: prefere ficar lá
  const inSeal = (p: XY) => { const s = sealAt(b, p[0], p[1]); return s && s.owner === u.id ? 4 : 0 }
  return basicAttack(b, u, { ...c, posScore: (p) => c.posScore(p) + inSeal(p) }, 'Alvo ao alcance → Raio de Luz') ?? advanceTo(b, u, c)
}

// a tática filtra as habilidades que a IA pode usar: as marcadas "nunca" e as que furariam a reserva de recurso
// (curas não respeitam a reserva); as marcadas "prioridade" são tentadas antes do plano da classe
export function planHero(b: Battle, u: Unit): Plan {
  if (!u.tactics || !u.owner) return planHeroRaw(b, u)
  const t = u.tactics
  const all = u.spells
  const heal = (sp: SpellId) => SPELLS[sp].effect === 'heal' || SPELLS[sp].effect === 'shield'
  u.spells = all.filter((sp) => t.skills[sp] !== 'nunca' && (heal(sp) || u.mp - spellCost(u, sp) >= u.mpMax * t.reserve))
  try {
    const pr = u.spells.filter((sp) => t.skills[sp] === 'prioridade')
    if (pr.length && foesOf(b, u).length) {
      const c = context(b, u)
      const first = common(b, u, c)
      if (first) return first
      for (const sp of pr) { const p = tryPriority(b, u, c, sp); if (p) return p }
    }
    return planHeroRaw(b, u)
  } finally { u.spells = all }
}
// habilidade prioritária: o melhor uso dela a partir de alguma casa alcançável (mais inimigos atingidos, sem acertar aliados)
function tryPriority(b: Battle, u: Unit, c: Ctx, sp: SpellId): Plan | null {
  const s = SPELLS[sp]
  if (u.mp < spellCost(u, sp) || s.free || ['dash', 'shadowstep', 'lever', 'summon'].includes(s.effect)) return null
  if (s.effect === 'summon') return null
  let best: { v: number; p: XY; x: number; y: number } | null = null
  const ally = s.target === 'ally' || s.effect === 'heal' || s.effect === 'shield'
  for (const p of c.pos) {
    const me = at(u, p)
    const cells: XY[] = s.target === 'self' ? [p] : ally ? friendsOf(b, u).map((f) => (f.id === u.id ? p : [f.x, f.y] as XY)) : c.foes.flatMap((f) => [[f.x, f.y] as XY, ...DIRS.map(([dx, dy]) => [f.x + dx, f.y + dy] as XY)])
    for (const [x, y] of cells) {
      const ev = evaluate(b, me, sp, x, y)
      if (!ev.ok) continue
      const hitFoes = ev.targets.filter((t) => t.team !== u.team)
      const hitFriends = ev.targets.filter((t) => t.team === u.team)
      const v = ally ? hitFriends.reduce((a, f) => a + (f.hpMax - f.hp), 0) - (hitFriends.every((f) => f.hp >= f.hpMax) ? 99 : 0)
        : hitFoes.length * 10 + hitFoes.reduce((a, f) => a + c.prio(f), 0) - hitFriends.length * 30 + c.posScore(p) * 0.3
      if (v > 0 && (!best || v > best.v)) best = { v, p, x, y }
    }
  }
  if (!best) return null
  return { steps: withMove(u, best.p, { type: 'cast', spell: sp, x: best.x, y: best.y }), reason: `Tática: ${s.name} primeiro` }
}

function planHeroRaw(b: Battle, u: Unit): Plan {
  if (!foesOf(b, u).length) return { steps: [{ type: 'end' }], reason: 'Sem inimigos' }
  const c = context(b, u, u.cls === 'paladino' || u.cls === 'assassino' ? 1 : 4)
  const common0 = common(b, u, c)
  if (common0) return common0
  if (u.cls === 'paladino') return planPaladin(b, u, c)
  if (u.cls === 'arqueiro') return planArcher(b, u, c)
  if (u.cls === 'clerigo') return planCleric(b, u, c)
  if (u.cls === 'assassino') return planAssassin(b, u, c)
  if (u.cls === 'necromante') return planNecro(b, u, c)
  return planMage(b, u, c)
}

// Lia: na Cripta segura a ponte; nas outras regiões fica de guarda ao lado do herói. Ergue o escudo em quem está ferido ao lado.
export function planCompanion(b: Battle, u: Unit): Plan {
  const foes = foesOf(b, u)
  const danger = dangerCells(b, u)
  const hero = friendsOf(b, u).filter((f) => f.kind === 'hero').sort((a, q) => a.hp / a.hpMax - q.hp / q.hpMax)[0]
  if (hero && u.spells.includes('escudo_lia') && u.mp >= SPELLS.escudo_lia.cost && !hero.shield && hero.hp < hero.hpMax * 0.6 && dist(u.x, u.y, hero.x, hero.y) === 1 && !b.acted)
    return { steps: [{ type: 'cast', spell: 'escudo_lia', x: hero.x, y: hero.y }], reason: 'ergue o escudo no herói' }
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
// provocado: só enxerga quem provocou (enquanto ele estiver de pé)
function preyOf(b: Battle, u: Unit): Unit[] {
  const foes = foesOf(b, u)
  if (u.taunt) { const t = foes.find((f) => f.id === u.taunt!.by); if (t) return [t] }
  return foes
}

function approach(b: Battle, u: Unit, goalsIn: XY[] | null, reason: string, attack = u.basic): Plan {
  const foes = preyOf(b, u)
  const adjacent = (x: number, y: number) => foes.filter((f) => dist(x, y, f.x, f.y) === 1).sort((a, c) => a.hp - c.hp)
  const now = adjacent(u.x, u.y)
  if (now.length && SPELLS[attack].melee) return { steps: [{ type: 'cast', spell: attack, x: now[0].x, y: now[0].y }], reason: u.taunt ? 'provocado: ataca o cavaleiro' : 'ataca' }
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
  const goals = u.taunt ? null : goalsIn
  let best = goals && free(goals).length ? pick(distanceField(b, free(goals), blockFoes, !!u.fly)) : { v: Infinity, x: u.x, y: u.y, d: 0 }
  if (best.v === Infinity) best = pick(distanceField(b, free(all), blockFoes, !!u.fly))
  // caminho fechado (ponte ou corredor ocupado): chega o mais perto possível, fazendo fila
  if (best.v === Infinity) best = pick(distanceField(b, all, () => false, !!u.fly))
  const steps: Intent[] = []
  if (best.x !== u.x || best.y !== u.y) steps.push({ type: 'move', x: best.x, y: best.y })
  const after = adjacent(best.x, best.y)
  if (after.length && SPELLS[attack].melee) steps.push({ type: 'cast', spell: attack, x: after[0].x, y: after[0].y })
  else steps.push({ type: 'end' })
  return { steps, reason: u.taunt ? 'provocado: vai atrás do cavaleiro' : reason }
}

// atirador: fica a uma distância segura, com linha de visão; opcionalmente colado numa sentinela
function planRanged(b: Battle, u: Unit, keep: number, bonus: (p: XY) => number = () => 0): Plan {
  const foes = preyOf(b, u)
  const pos = positions(b, u)
  let best: { v: number; p: XY; t: Unit } | null = null
  for (const p of pos)
    for (const f of foes) {
      if (!canHitFrom(b, u.basic, p[0], p[1], f.x, f.y)) continue
      const near = nearest(b, u, p[0], p[1])
      const v = (f.kind === 'hero' ? 4 : 0) - f.hp * 0.2 + Math.min(near, keep) * 3 + bonus(p) - (f.webbed ? 3 : 0) - (p[0] !== u.x || p[1] !== u.y ? 1 : 0)
      if (!best || v > best.v) best = { v, p, t: f }
    }
  if (best) return { steps: withMove(u, best.p, { type: 'cast', spell: u.basic, x: best.t.x, y: best.t.y }), reason: u.taunt ? 'provocado: atira no cavaleiro' : 'atira' }
  // sem alvo: aproxima procurando linha de visão
  let bp: XY = [u.x, u.y], bv = -Infinity
  for (const p of pos) {
    const d = Math.min(9, ...foes.map((f) => dist(p[0], p[1], f.x, f.y)))
    const v = -Math.abs(d - SPELLS[u.basic].range + 1) + bonus(p)
    if (v > bv) { bv = v; bp = p }
  }
  return { steps: bp[0] === u.x && bp[1] === u.y ? [{ type: 'end' }] : [{ type: 'move', x: bp[0], y: bp[1] }, { type: 'end' }], reason: 'procura linha de visão' }
}

export function planEnemy(b: Battle, u: Unit): Plan {
  const foes = foesOf(b, u)
  if (!foes.length) return { steps: [{ type: 'end' }], reason: 'parado' }
  const heroes = foes.filter((f) => f.kind === 'hero')
  const prey = u.taunt ? preyOf(b, u) : heroes.length ? heroes : foes
  // provocado: deixa a tática de lado e vai no cavaleiro (chefes preparando um golpe já resistiram)
  if (u.taunt && !u.charge?.length) return SPELLS[u.basic].melee ? approach(b, u, null, 'provocado') : planRanged(b, u, 2)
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
    case 'spark':
      return planRanged(b, u, 3)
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
    case 'bell': {
      // Sino Partido: Badalada marcada → toca; com heróis a até 2 casas, marca a Badalada; senão, avança e bate
      if (u.charge?.length) return { steps: [{ type: 'ring' }], reason: 'Badalada!' }
      const near = ringCells(b, u).filter(([x, y]) => { const t = unitAt(b, x, y); return t && t.team !== u.team }).length
      if (!u.chargeCd && near >= 1) return { steps: [{ type: 'ringMark' }], reason: 'prepara a Badalada' }
      return approach(b, u, null, 'avança', 'badalo')
    }
    case 'ranged':
      return planRanged(b, u, 2)
    case 'caster':
      return planRanged(b, u, 3)
    case 'rooted':
      // Boca de Espinhos: não anda; cospe em quem estiver ao alcance
      return planRanged(b, u, 0)
    case 'support': {
      // Cogumelo: cura o aliado mais ferido ao alcance; senão, solta esporos tóxicos de longe
      const heal = u.spells.find((sp) => SPELLS[sp].effect === 'heal')
      if (heal) {
        const hurt = friendsOf(b, u).filter((f) => f.hp < f.hpMax * 0.7)
        let best: { v: number; p: XY; t: Unit } | null = null
        for (const p of positions(b, u))
          for (const f of hurt) {
            if (dist(p[0], p[1], f.x, f.y) > SPELLS[heal].range) continue
            // curando a si mesma: só sem sair do lugar (a cura mira a casa, e ela não está mais lá depois de andar)
            if (f.id === u.id && (p[0] !== u.x || p[1] !== u.y)) continue
            const v = (f.hpMax - f.hp) + (f.boss ? 6 : 0) + Math.min(3, nearest(b, u, p[0], p[1])) - (p[0] !== u.x || p[1] !== u.y ? 0.5 : 0)
            if (!best || v > best.v) best = { v, p, t: f }
          }
        if (best) return { steps: withMove(u, best.p, { type: 'cast', spell: heal, x: best.t.x, y: best.t.y }), reason: 'cura ' + best.t.name }
      }
      return planRanged(b, u, 2)
    }
    case 'summoner': {
      // Goblin Chefe: chama um batedor quando pode; senão, cerca como um lobo
      if (canCall(b, u)) return { steps: [{ type: 'call' }], reason: 'chama reforços' }
      return approach(b, u, null, 'avança')
    }
    case 'ancient': {
      // Ancião do Breu: Esmagar Raízes marcada → esmaga; chama brotos; com heróis em volta, marca o chão
      if (u.charge?.length) return { steps: [{ type: 'ring' }], reason: 'Esmagar Raízes!' }
      const near = ringCells(b, u).filter(([x, y]) => { const t = unitAt(b, x, y); return t && t.team !== u.team }).length
      if (!u.chargeCd && near >= 1) return { steps: [{ type: 'ringMark' }], reason: 'marca as raízes' }
      if (canCall(b, u)) return { steps: [{ type: 'call' }], reason: 'chama brotos' }
      return approach(b, u, null, 'avança')
    }
    case 'tomb': {
      // Guardião das Lápides: sentença marcada → esmaga; sem recarga, marca o quadrado em volta do melhor alvo; chama mortos
      if (u.charge?.length) return { steps: [{ type: 'ring' }], reason: 'Sentença das Lápides!' }
      const t = !u.chargeCd ? tombTarget(b, u) : null
      if (t) return { steps: [{ type: 'tombMark', x: t[0], y: t[1] }], reason: 'marca as lápides' }
      if (canCall(b, u)) return { steps: [{ type: 'call' }], reason: 'ergue os mortos' }
      return approach(b, u, null, 'avança')
    }
    case 'prism': {
      // Colosso de Quartzo: feixe marcado → dispara; sem recarga, marca a cruz no melhor alvo; faz brotar gosmas
      if (u.charge?.length) return { steps: [{ type: 'ring' }], reason: 'Feixe Prismático!' }
      const t = !u.chargeCd ? prismTarget(b, u) : null
      if (t) return { steps: [{ type: 'prismMark', x: t[0], y: t[1] }], reason: 'acende o feixe' }
      if (canCall(b, u)) return { steps: [{ type: 'call' }], reason: 'faz brotar gosmas' }
      return approach(b, u, null, 'avança')
    }
    case 'bile': {
      // Hidra Podre: golfada marcada → golfa; sem recarga e com herói numa das 4 faixas, marca; faz subir bolhas
      if (u.charge?.length) return { steps: [{ type: 'ring' }], reason: 'Golfada Corrosiva!' }
      const d = !u.chargeCd ? bileTarget(b, u) : null
      if (d) return { steps: [{ type: 'bileMark', dx: d[0], dy: d[1] }], reason: 'abre a bocarra' }
      if (canCall(b, u)) return { steps: [{ type: 'call' }], reason: 'faz subir bolhas' }
      return approach(b, u, null, 'avança')
    }
    case 'sun': {
      // Faraó Sem Nome: julgamento marcado → o sol negro cai; sem recarga e com herói numa diagonal, ergue o cetro;
      // faz subir areia viva; senão anda até alguém
      if (u.charge?.length) return { steps: [{ type: 'ring' }], reason: 'Julgamento Solar!' }
      if (!u.chargeCd && sunCaught(b, u).length) return { steps: [{ type: 'sunMark' }], reason: 'ergue o cetro' }
      if (canCall(b, u)) return { steps: [{ type: 'call' }], reason: 'faz subir areia viva' }
      return approach(b, u, null, 'avança')
    }
    case 'frost': {
      // Wyrm de Gelo: nevasca marcada → sopra; sem recarga e com herói no anel, marca; faz brotar gelo vivo
      if (u.charge?.length) return { steps: [{ type: 'ring' }], reason: 'Nevasca!' }
      if (!u.chargeCd && frostCaught(b, u).length) return { steps: [{ type: 'frostMark' }], reason: 'abre as asas' }
      if (canCall(b, u)) return { steps: [{ type: 'call' }], reason: 'faz brotar gelo vivo' }
      return approach(b, u, null, 'avança')
    }
    case 'guard':
    case 'defensive': {
      // sentinela: fica colada num arqueiro, do lado de onde vêm os heróis
      // Raiz Viva: fica colada em quem atira, conjura ou cura (ou no aliado mais frágil)
      const keep = new Set(['ranged', 'caster', 'support', 'archer', 'spark', 'web'])
      const archers = u.behavior === 'guard'
        ? friendsOf(b, u).filter((o) => o.behavior === 'archer')
        : (() => { const f = friendsOf(b, u).filter((o) => o.id !== u.id && o.behavior !== 'defensive'); const k = f.filter((o) => keep.has(o.behavior ?? '')); return k.length ? k : f.filter((o) => o.boss) })()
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
  if (u.kind === 'summon') return planSummon(b, u)
  return planHero(b, u)
}
export { alive }
