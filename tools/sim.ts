// Simulador de balanceamento: joga batalhas completas com as mesmas regras e a mesma IA da patrulha.
// Uso: node tools/sim.ts [n]   (n = batalhas por cenário, padrão 60)
import { newCharacter, effectiveStats, CLASSES, CLASS_ORDER, REGIONS, ENEMIES, TALENTS, SPELLS, type Classe, type Character, type RegionId } from '../shared/data.ts'
import { MAPS } from '../shared/maps.ts'
import { createBattle, current, heroUnit, liaUnit, encounterFor, applyMove, applyCast, applyItem, applyTelegraph, applyCharge, applyRingMark, applyTombMark, applyPrismMark, applyBileMark, applyFrostMark, applySunMark, applyRing, applyCall, advance, checkEnd, animMs, type Battle, type Ev } from '../shared/rules.ts'
import { planFor } from '../shared/ai.ts'

// gerador com semente; descarta os dois primeiros valores: com sementes pequenas o primeiro sai sempre perto de 0,
// e a primeira criatura da arena virava a elite alternativa em toda simulação
export const seeded = (seed: number) => { let s = seed; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647); r(); r(); return r }

// herói de teste no nível L: pontos distribuídos como um jogador faria, talentos e equipamento da faixa
export function testHero(classe: Classe, level: number): Character {
  const c = newCharacter('Teste', classe, 'violeta', level)
  c.tutorial = null
  const pts = Math.max(0, level - 1)
  const split: Record<Classe, [number, number, number]> = { mago: [0.5, 0.3, 0.2], paladino: [0.4, 0.5, 0.1], arqueiro: [0.6, 0.4, 0], clerigo: [0.3, 0.3, 0.4], assassino: [0.6, 0.4, 0], necromante: [0.4, 0.3, 0.3] }
  const [p, v] = split[classe]
  c.attrs = { poder: Math.round(pts * p), vigor: Math.round(pts * v), espirito: 0 }
  c.attrs.espirito = pts - c.attrs.poder - c.attrs.vigor
  c.talents = TALENTS.filter((t) => t.classe === classe && t.tier <= level).filter((t, i, a) => a.findIndex((x) => x.tier === t.tier) === i).map((t) => t.id)
  const weapon: Record<Classe, string[]> = { mago: ['cajado_aprendiz', 'cajado_sino', 'cajado_vigia'], paladino: ['espada_curta', 'espada_sino', 'espada_vigilia'], arqueiro: ['arco_curto', 'arco_sino', 'arco_vigilia'], clerigo: ['maca_bento', 'maca_sino', 'maca_vigilia'], assassino: ['adaga_curta', 'adaga_sino', 'adaga_vigilia'], necromante: ['cetro_aprendiz', 'cetro_sino', 'cetro_vigilia'] }
  c.equipment.arma = weapon[classe][level >= 22 ? 2 : level >= 10 ? 1 : 0]
  if (level >= 15) c.equipment.botas = 'botas_batedor'
  if (classe === 'mago' && level >= 10) { c.learned = ['tempestade', 'barreira', 'lanca_gelo']; c.prepared = ['tempestade', 'lanca_gelo'] }
  c.inventory = { pocao_vida: 2 }
  return c
}

export interface SimResult { win: boolean; rounds: number; ms: number; xp: number; heroHp: number }
export function simulate(region: RegionId, chars: Character[], o: { lia?: boolean; seed: number; first?: boolean; stage?: number; desafio?: boolean; easy?: boolean; log?: (line: string) => void }): SimResult {
  const rand = seeded(o.seed)
  const m = MAPS[REGIONS[region].map]
  const allies = chars.length === 1
    ? [heroUnit('p0', chars[0], m.hero[0], m.hero[1]), ...(o.lia ? [liaUnit(m.ally[0], m.ally[1], chars[0].level)] : [])]
    : chars.map((c, i) => heroUnit('p' + i, c, m.allies[i][0], m.allies[i][1]))
  const enc = encounterFor(region, rand, { first: !!o.first, level: chars[0].level, partyLevel: Math.max(...chars.map((c) => c.level)), party: allies.length, stage: o.stage, desafio: o.desafio, easy: o.easy })
  const b: Battle = createBattle('sim', enc.kind, allies, enc.enemies, region)
  if (enc.forge) b.forge = enc.forge
  let ms = 0
  for (let guard = 0; guard < 600 && b.status === 'active'; guard++) {
    const u = current(b)!
    const evs: Ev[] = []
    for (let k = 0; k < 3 && b.status === 'active' && current(b)?.id === u.id; k++) {
    const plan = planFor(b, u)
    o.log?.(`r${b.round} ${u.name}(${u.hp}) @${u.x},${u.y}: ${plan.reason} ${JSON.stringify(plan.steps)}`)
    let free = false
    for (const s of plan.steps) {
      const before = current(b)?.id
      try {
        if (s.type === 'move') evs.push(...applyMove(b, u, s.x, s.y))
        else if (s.type === 'cast') { evs.push(...applyCast(b, u, s.spell, s.x, s.y)); if (!SPELLS[s.spell].free) evs.push(...advance(b)) }
        else if (s.type === 'item') evs.push(...applyItem(b, u, s.item), ...advance(b))
        else if (s.type === 'telegraph') evs.push(...applyTelegraph(b, u, s.dx, s.dy), ...advance(b))
        else if (s.type === 'charge') evs.push(...applyCharge(b, u), ...advance(b))
        else if (s.type === 'ringMark') evs.push(...applyRingMark(b, u), ...advance(b))
        else if (s.type === 'tombMark') evs.push(...applyTombMark(b, u, s.x, s.y), ...advance(b))
        else if (s.type === 'prismMark') evs.push(...applyPrismMark(b, u, s.x, s.y), ...advance(b))
        else if (s.type === 'bileMark') evs.push(...applyBileMark(b, u, s.dx, s.dy), ...advance(b))
        else if (s.type === 'frostMark') evs.push(...applyFrostMark(b, u), ...advance(b))
        else if (s.type === 'sunMark') evs.push(...applySunMark(b, u), ...advance(b))
        else if (s.type === 'ring') evs.push(...applyRing(b, u), ...advance(b))
        else if (s.type === 'call') evs.push(...applyCall(b, u), ...advance(b))
        else evs.push(...advance(b))
      } catch { evs.push(...advance(b)); break }
      if (b.status !== 'active' || current(b)?.id !== before) break
      if (s.type === 'cast' && SPELLS[s.spell].free) { free = true; continue }
      if (s.type !== 'move') break
    }
    if (!free) break
    }
    if (b.status === 'active' && current(b)?.id === u.id) evs.push(...advance(b))
    checkEnd(b)
    ms += animMs(evs) + 320
  }
  let xp = 0
  if (b.status === 'victory') for (const e of b.units.filter((x) => x.team === 'enemy')) { const d = ENEMIES[e.enemy!]; xp += e.xp ?? Math.round(d.xp * Math.min(1, e.hpMax / d.hp)) }
  const hero = b.units.find((x) => x.owner === 'p0')!
  return { win: b.status === 'victory', rounds: b.round, ms, xp, heroHp: hero.hp / hero.hpMax }
}

function rate(fn: (seed: number) => SimResult, n: number) {
  const rs = Array.from({ length: n }, (_, i) => fn(1000 + i * 37))
  const wins = rs.filter((r) => r.win)
  return {
    win: Math.round((100 * wins.length) / n), rounds: +(rs.reduce((a, r) => a + r.rounds, 0) / n).toFixed(1),
    xpHour: Math.round(wins.reduce((a, r) => a + r.xp, 0) / (rs.reduce((a, r) => a + r.ms + 2200 + 900, 0) / 3600000)),
    hp: Math.round((100 * wins.reduce((a, r) => a + r.heroHp, 0)) / Math.max(1, wins.length)),
  }
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('sim.ts')) {
  const n = Number(process.argv[2] ?? 60)
  console.log(`\n== Primeira caça (Cripta, nível 1, sozinho; tentativa normal e a fácil depois de perder) — ${n} batalhas cada`)
  for (const c of CLASS_ORDER) {
    const h = testHero(c, 1)
    const r = rate((s) => simulate('cripta', [h], { seed: s, first: true }), n)
    const e = rate((s) => simulate('cripta', [h], { seed: s, first: true, easy: true }), n)
    console.log(`${CLASSES[c].name.padEnd(9)} vitória ${String(r.win).padStart(3)}%  (nova tentativa ${e.win}%)  rodadas ${r.rounds}  vida final ${r.hp}%  | ${JSON.stringify(effectiveStats(h))}`)
  }
  const only = process.argv[3]
  if (only !== 'breu' && only !== 'cemiterio' && only !== 'cristal' && only !== 'pantano' && only !== 'inverno') {
    console.log('\n== Deserto dos Reis Perdidos (zona 6), sozinho e com a Lia, primeira vez e repetindo')
    for (const [reg, lvl] of [['dunas', 51], ['dunas', 54], ['oasis', 55], ['galeria', 58], ['camara', 60]] as [RegionId, number][])
      for (const c of CLASS_ORDER) {
        const h = testHero(c, lvl)
        const first = rate((s) => simulate(reg, [h], { seed: s, first: true }), n)
        const solo = rate((s) => simulate(reg, [h], { seed: s }), n)
        const lia = rate((s) => simulate(reg, [h], { seed: s, lia: true }), n)
        console.log(`${REGIONS[reg].name.padEnd(24)} nv${String(lvl).padEnd(3)} ${CLASSES[c].name.padEnd(10)} 1ª ${String(first.win).padStart(3)}%  solo ${String(solo.win).padStart(3)}% (${solo.rounds} rod., vida ${solo.hp}%)  com Lia ${String(lia.win).padStart(3)}%  XP/h ${lia.xpHour}`)
      }
    for (const k of [2, 3, 4]) {
      const team = CLASS_ORDER.slice(0, k).map((c) => testHero(c, 60))
      const r = rate((s) => simulate('camara', team, { seed: s }), n)
      console.log(`${k} jogadores  Câmara do Faraó nv60 vitória ${r.win}% (${r.rounds} rod.)`)
    }
    if (only === 'deserto') process.exit(0)
  }
  if (only !== 'breu' && only !== 'cemiterio' && only !== 'cristal' && only !== 'pantano') {
    console.log('\n== Montanhas do Inverno Eterno (zona 5), sozinho e com a Lia, primeira vez e repetindo')
    for (const [reg, lvl] of [['passo', 41], ['passo', 44], ['fortim', 45], ['geleira', 48], ['pico', 50]] as [RegionId, number][])
      for (const c of CLASS_ORDER) {
        const h = testHero(c, lvl)
        const first = rate((s) => simulate(reg, [h], { seed: s, first: true }), n)
        const solo = rate((s) => simulate(reg, [h], { seed: s }), n)
        const lia = rate((s) => simulate(reg, [h], { seed: s, lia: true }), n)
        console.log(`${REGIONS[reg].name.padEnd(24)} nv${String(lvl).padEnd(3)} ${CLASSES[c].name.padEnd(10)} 1ª ${String(first.win).padStart(3)}%  solo ${String(solo.win).padStart(3)}% (${solo.rounds} rod., vida ${solo.hp}%)  com Lia ${String(lia.win).padStart(3)}%  XP/h ${lia.xpHour}`)
      }
    for (const k of [2, 3, 4]) {
      const team = CLASS_ORDER.slice(0, k).map((c) => testHero(c, 50))
      const r = rate((s) => simulate('pico', team, { seed: s }), n)
      console.log(`${k} jogadores  Ninho nv50 vitória ${r.win}% (${r.rounds} rod.)`)
    }
    if (only === 'inverno') process.exit(0)
  }
  if (only !== 'breu' && only !== 'cemiterio' && only !== 'cristal') {
    console.log('\n== Pântano da Corrupção (zona 4), sozinho e com a Lia, primeira vez e repetindo')
    for (const [reg, lvl] of [['brejo', 31], ['brejo', 34], ['mangue', 35], ['fossa', 38], ['covil', 40]] as [RegionId, number][])
      for (const c of CLASS_ORDER) {
        const h = testHero(c, lvl)
        const first = rate((s) => simulate(reg, [h], { seed: s, first: true }), n)
        const solo = rate((s) => simulate(reg, [h], { seed: s }), n)
        const lia = rate((s) => simulate(reg, [h], { seed: s, lia: true }), n)
        console.log(`${REGIONS[reg].name.padEnd(24)} nv${String(lvl).padEnd(3)} ${CLASSES[c].name.padEnd(10)} 1ª ${String(first.win).padStart(3)}%  solo ${String(solo.win).padStart(3)}% (${solo.rounds} rod., vida ${solo.hp}%)  com Lia ${String(lia.win).padStart(3)}%  XP/h ${lia.xpHour}`)
      }
    for (const k of [2, 3, 4]) {
      const team = CLASS_ORDER.slice(0, k).map((c) => testHero(c, 40))
      const r = rate((s) => simulate('covil', team, { seed: s }), n)
      console.log(`${k} jogadores  Covil nv40 vitória ${r.win}% (${r.rounds} rod.)`)
    }
    if (only === 'pantano') process.exit(0)
  }
  if (only !== 'breu' && only !== 'cemiterio') {
    console.log('\n== Minas de Cristal (zona 3), sozinho e com a Lia, primeira vez e repetindo')
    for (const [reg, lvl] of [['veios', 21], ['veios', 24], ['fenda', 25], ['geodo', 28], ['colosso', 30]] as [RegionId, number][])
      for (const c of CLASS_ORDER) {
        const h = testHero(c, lvl)
        const first = rate((s) => simulate(reg, [h], { seed: s, first: true }), n)
        const solo = rate((s) => simulate(reg, [h], { seed: s }), n)
        const lia = rate((s) => simulate(reg, [h], { seed: s, lia: true }), n)
        console.log(`${REGIONS[reg].name.padEnd(24)} nv${String(lvl).padEnd(3)} ${CLASSES[c].name.padEnd(10)} 1ª ${String(first.win).padStart(3)}%  solo ${String(solo.win).padStart(3)}% (${solo.rounds} rod., vida ${solo.hp}%)  com Lia ${String(lia.win).padStart(3)}%  XP/h ${lia.xpHour}`)
      }
    for (const k of [2, 3, 4]) {
      const team = CLASS_ORDER.slice(0, k).map((c) => testHero(c, 30))
      const r = rate((s) => simulate('colosso', team, { seed: s }), n)
      console.log(`${k} jogadores  Câmara nv30 vitória ${r.win}% (${r.rounds} rod.)`)
    }
    if (only === 'cristal') process.exit(0)
  }
  if (only !== 'breu') {
    console.log('\n== Cemitério dos Esquecidos (zona 2), sozinho e com a Lia, primeira vez e repetindo')
    for (const [reg, lvl] of [['lapides', 11], ['lapides', 13], ['capela', 14], ['ossario', 17], ['mausoleu', 20]] as [RegionId, number][])
      for (const c of CLASS_ORDER) {
        const h = testHero(c, lvl)
        const first = rate((s) => simulate(reg, [h], { seed: s, first: true }), n)
        const solo = rate((s) => simulate(reg, [h], { seed: s }), n)
        const lia = rate((s) => simulate(reg, [h], { seed: s, lia: true }), n)
        console.log(`${REGIONS[reg].name.padEnd(24)} nv${String(lvl).padEnd(3)} ${CLASSES[c].name.padEnd(10)} 1ª ${String(first.win).padStart(3)}%  solo ${String(solo.win).padStart(3)}% (${solo.rounds} rod., vida ${solo.hp}%)  com Lia ${String(lia.win).padStart(3)}%  XP/h ${lia.xpHour}`)
      }
    for (const k of [2, 3, 4]) {
      const team = CLASS_ORDER.slice(0, k).map((c) => testHero(c, 20))
      const r = rate((s) => simulate('mausoleu', team, { seed: s }), n)
      console.log(`${k} jogadores  Mausoléu nv20 vitória ${r.win}% (${r.rounds} rod.)`)
    }
    if (only === 'cemiterio') process.exit(0)
  }
  console.log('\n== Bosque do Breu (arenas do catálogo), sozinho e com a Lia, primeira vez e repetindo')
  for (const [reg, lvl] of [['trilha', 2], ['trilha', 4], ['charco', 5], ['ninho', 8], ['coracao', 10]] as [RegionId, number][])
    for (const c of CLASS_ORDER) {
      const h = testHero(c, lvl)
      const first = rate((s) => simulate(reg, [h], { seed: s, first: true }), n)
      const solo = rate((s) => simulate(reg, [h], { seed: s }), n)
      const lia = rate((s) => simulate(reg, [h], { seed: s, lia: true }), n)
      console.log(`${REGIONS[reg].name.padEnd(24)} nv${String(lvl).padEnd(3)} ${CLASSES[c].name.padEnd(10)} 1ª ${String(first.win).padStart(3)}%  solo ${String(solo.win).padStart(3)}% (${solo.rounds} rod., vida ${solo.hp}%)  com Lia ${String(lia.win).padStart(3)}%  XP/h ${lia.xpHour}`)
    }
  if (process.argv[3] === 'breu') process.exit(0)
  const near: [RegionId, number][] = [['cripta', 10], ['bosque', 13], ['mina', 16], ['ruinas', 20], ['fundicao', 25]]
  console.log('\n== Cada região perto do nível, sozinho e com a Lia')
  for (const [reg, lvl] of near)
    for (const c of CLASS_ORDER) {
      const h = testHero(c, lvl)
      const stages = reg === 'fundicao' ? [1, 2, 3] : [undefined]
      for (const st of stages) {
        const solo = rate((s) => simulate(reg, [h], { seed: s, stage: st }), n)
        const lia = rate((s) => simulate(reg, [h], { seed: s, stage: st, lia: true }), n)
        console.log(`${REGIONS[reg].name.padEnd(25)} ${st ? 'enc ' + st : '     '} nv${lvl} ${CLASSES[c].name.padEnd(9)} solo ${String(solo.win).padStart(3)}% (${solo.rounds} rod.)  com Lia ${String(lia.win).padStart(3)}%`)
      }
    }
  console.log('\n== Mago nível 20 patrulhando (XP por hora de patrulha, com a Lia)')
  for (const reg of ['cripta', 'bosque', 'mina', 'ruinas'] as RegionId[]) {
    const r = rate((s) => simulate(reg, [testHero('mago', 20)], { seed: s, lia: true }), n)
    console.log(`${REGIONS[reg].name.padEnd(22)} vitória ${r.win}%  XP/hora ${r.xpHour}  rodadas ${r.rounds}`)
  }
  console.log('\n== Grupo (heróis reais, uma de cada classe) — normal e Desafio da Fundição')
  for (const k of [2, 3, 4]) {
    const team = CLASS_ORDER.slice(0, k).map((c) => testHero(c, 16))
    const r = rate((s) => simulate('mina', team, { seed: s }), n)
    const t25 = CLASS_ORDER.slice(0, k).map((c) => testHero(c, 26))
    const d = rate((s) => simulate('fundicao', t25, { seed: s, desafio: true }), n)
    console.log(`${k} jogadores  Mina nv16 vitória ${r.win}% (${r.rounds} rod.)   Desafio nv26 vitória ${d.win}% (${d.rounds} rod.)`)
  }
}
