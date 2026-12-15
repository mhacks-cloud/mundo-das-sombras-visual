// depuração: mostra o plano de cada turno de uma batalha simulada (node tools/trace.ts <região> <classe> <nível> [seed] [lia])
import { REGIONS, SPELLS, type RegionId, type Classe } from '../shared/data.ts'
import { MAPS } from '../shared/maps.ts'
import { createBattle, current, heroUnit, liaUnit, encounterFor, applyMove, applyCast, applyItem, applyTelegraph, applyCharge, applyRingMark, applyTombMark, applyPrismMark, applyBileMark, applyFrostMark, applySunMark, applyRing, applyCall, advance, checkEnd, type Battle } from '../shared/rules.ts'
import { planFor } from '../shared/ai.ts'
import { testHero, seeded } from './sim.ts'
const [reg, cls, lvl, seed, lia, first] = process.argv.slice(2)
const h = testHero(cls as Classe, Number(lvl))
const m = MAPS[REGIONS[reg as RegionId].map]
const allies = [heroUnit('p0', h, m.hero[0], m.hero[1]), ...(lia ? [liaUnit(m.ally[0], m.ally[1], h.level)] : [])]
const rand = seeded(Number(seed ?? 1000))
const enc = encounterFor(reg as RegionId, rand, { first: first === 'first', level: h.level, party: allies.length })
const b: Battle = createBattle('t', enc.kind, allies, enc.enemies, reg as RegionId)
console.log(b.units.map((u) => `${u.name} hp${u.hp} atk${u.atk} def${u.def} @${u.x},${u.y}`).join('\n'))
for (let g = 0; g < 400 && b.status === 'active'; g++) {
  const u = current(b)!
  const plan = planFor(b, u)
  console.log(`r${b.round} ${u.name}(${u.hp}) @${u.x},${u.y}: ${plan.reason} ${JSON.stringify(plan.steps)}`)
  for (const s of plan.steps) {
    const before = current(b)?.id
    try {
      if (s.type === 'move') applyMove(b, u, s.x, s.y)
      else if (s.type === 'cast') { applyCast(b, u, s.spell, s.x, s.y); if (!SPELLS[s.spell].free) advance(b) }
      else if (s.type === 'item') { applyItem(b, u, s.item); advance(b) }
      else if (s.type === 'telegraph') { applyTelegraph(b, u, s.dx, s.dy); advance(b) }
      else if (s.type === 'charge') { applyCharge(b, u); advance(b) }
      else if (s.type === 'ringMark') { applyRingMark(b, u); advance(b) }
      else if (s.type === 'tombMark') { applyTombMark(b, u, s.x, s.y); advance(b) }
      else if (s.type === 'prismMark') { applyPrismMark(b, u, s.x, s.y); advance(b) }
      else if (s.type === 'bileMark') { applyBileMark(b, u, s.dx, s.dy); advance(b) }
      else if (s.type === 'frostMark') { applyFrostMark(b, u); advance(b) }
      else if (s.type === 'sunMark') { applySunMark(b, u); advance(b) }
      else if (s.type === 'ring') { applyRing(b, u); advance(b) }
      else if (s.type === 'call') { applyCall(b, u); advance(b) }
      else advance(b)
    } catch (e) { console.log('  ERRO', (e as Error).message); advance(b); break }
    if (b.status !== 'active' || current(b)?.id !== before) break
    if (s.type === 'cast' && SPELLS[s.spell].free) continue
    if (s.type !== 'move') break
  }
  if (b.status === 'active' && current(b)?.id === u.id) advance(b)
  checkEnd(b)
}
console.log(b.status, b.units.map((u) => `${u.name}:${u.hp}`).join(' '))
