// Fase 5 · zona 3, Minas de Cristal (21–30): catálogo, arte, mapas, arenas por dados, Feixe Prismático,
// gosmas de quartzo e desbloqueio pelo Mausoléu (inclusive em save antigo que já tinha vencido o Guardião).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Hub, type Conn, type RoomState } from '../shared/hub.ts'
import { openStore } from '../server/db.ts'
import {
  createBattle, heroUnit, enemyUnit, encounterFor, canCall, applyCall, applyPrismMark, applyRing, prismCells, prismTarget, PRISM_RANGE, maxCalls,
  type Battle,
} from '../shared/rules.ts'
import { planFor } from '../shared/ai.ts'
import { MONSTERS, ZONE_BY_ID } from '../shared/catalog.ts'
import {
  ENEMIES, ITEMS, REGIONS, REGION_ORDER, CRISTAL_ARENAS, newCharacter, normalizeCharacter, patrolKey, regionGroup, unlocksOf,
  type Character, type Classe,
} from '../shared/data.ts'
import { MAPS, standable, tileAt } from '../shared/maps.ts'

const ASSETS = join(import.meta.dirname, '..', 'client', 'public', 'assets')
const manifest = JSON.parse(readFileSync(join(ASSETS, 'manifest.json'), 'utf8'))
const seeded = (seed = 7) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647) }
const hero = (classe: Classe, level = 25, extra: Partial<Character> = {}) => ({ ...newCharacter('T', classe, 'violeta', level), tutorial: null, ...extra }) as Character
const cri = MONSTERS.filter((m) => m.zone === 'cristal')

test('Minas de Cristal: zona pronta com 4 arenas, 10 criaturas, 2 elites, o chefe e a gosma; tudo com arte', () => {
  const z = ZONE_BY_ID.cristal
  assert.ok(z.ready)
  assert.deepEqual(z.arenas, CRISTAL_ARENAS)
  const regular = cri.filter((m) => !m.elite && !m.boss && m.role !== 'lacaio')
  assert.equal(regular.length, 10, 'dez criaturas: ' + regular.map((m) => m.id).join(','))
  assert.equal(cri.filter((m) => m.elite).length, 2)
  assert.equal(cri.filter((m) => m.boss).length, 1)
  assert.equal(cri.filter((m) => m.role === 'lacaio').length, 1)
  assert.ok(new Set(regular.map((m) => m.behavior)).size >= 8, 'comportamentos variados')
  for (const m of cri) {
    assert.ok(m.level >= 21 && m.level <= 30, m.id + ' dentro da faixa')
    assert.ok(manifest.sprites[m.sprite], m.id + ' tem sprite')
    assert.ok(m.hint && m.abilities.length, m.id + ' tem dica e habilidades para o bestiário')
  }
  // sprites não repetem os de outras zonas
  const others = new Set(MONSTERS.filter((m) => m.zone !== 'cristal').map((m) => m.sprite))
  for (const m of cri) assert.ok(!others.has(m.sprite), m.id + ' com sprite próprio')
  for (const id of z.materials) {
    assert.equal(ITEMS[id]?.kind, 'material', 'material ' + id)
    assert.ok(manifest.sprites['icon_' + id] || manifest.sprites[id] || manifest.sprites['item_' + id], 'ícone de ' + id)
  }
  for (const id of ['couraca_quartzo', 'manto_prismatico', 'botas_galeria', 'anel_safira', 'amuleto_colosso']) {
    assert.equal(ITEMS[id]?.kind, 'equip', id)
    assert.ok(manifest.sprites['icon_' + id] || manifest.sprites[id] || manifest.sprites['item_' + id], 'ícone de ' + id)
    assert.ok(cri.some((m) => m.drops.some((d) => d.item === id)) || REGIONS.colosso.firstClear.items[id], id + ' tem de onde vir')
  }
  // cristal: raios racham, gelo mal arranha
  for (const id of ['tatu_quartzo', 'drusa_viva', 'golem_safira', 'colosso_quartzo']) {
    const r = ENEMIES[id].res!
    assert.ok((r.raio ?? 1) > 1 && (r.gelo ?? 1) < 1, id)
  }
  for (const k of ['floor_cristal', 'chasm_cri', 'lake_cri', 'walls_cristal', 'slab_l_cristal', 'slab_r_cristal', 'cri_crystal_tall', 'cri_crystal', 'cri_beam', 'cri_ore', 'cri_cart', 'cri_lamp', 'cri_geode', 'cri_stalactites', 'cri_front'])
    assert.ok(manifest.sprites[k], 'arte do cenário: ' + k)
  assert.equal(manifest.sprites.lake_cri.frames, 4, 'lago animado')
})

test('arenas das Minas: entradas em casa livre, nível na faixa, sem elite na primeira vez, chefe só na Câmara', () => {
  for (const r of CRISTAL_ARENAS) {
    const d = REGIONS[r]
    assert.equal(d.zone, 'cristal')
    assert.equal(MAPS[d.map].theme, 'cristal')
    assert.ok(REGION_ORDER.includes(r))
    assert.equal(regionGroup(r), 'Minas de Cristal · Níveis 21–30')
    for (const s of d.spawns!) for (const [x, y] of s.at) assert.ok(standable(MAPS[d.map], x, y), `${r} ${s.id} em ${x},${y}`)
    for (const lv of [1, 25, 80]) for (const party of [1, 4]) {
      const enc = encounterFor(r, seeded(lv + party), { first: true, level: lv, partyLevel: lv, party })
      for (const u of enc.enemies) assert.ok(u.level! >= d.levels[0] && u.level! <= d.levels[1], `${r} nv${lv}: ${u.name} ${u.level}`)
      assert.ok(!enc.enemies.some((u) => u.elite && !MONSTERS.find((m) => m.id === u.enemy)?.elite), 'sem elite sorteada na primeira vez')
      assert.ok(!enc.enemies.some((u) => u.enemy === 'golem_safira' || u.enemy === 'matriz_cristal'), 'sem elite alternativa na primeira vez')
      assert.equal(enc.enemies.some((u) => u.enemy === 'colosso_quartzo'), r === 'colosso')
    }
  }
  // repetindo, o couraçado às vezes vira o Golem de Safira e o elemental vira a Matriz
  const seen = new Set<string>()
  for (let i = 1; i < 120; i++) for (const r of ['fenda', 'geodo'] as const)
    for (const u of encounterFor(r, seeded(i), { first: false, level: 27, partyLevel: 27, party: 1 }).enemies) seen.add(u.enemy!)
  for (const id of ['golem_safira', 'matriz_cristal', 'tatu_quartzo', 'elemental_cristal']) assert.ok(seen.has(id), id)
  // a fenda e o lago só se cruzam pelas tábuas
  assert.equal(tileAt(MAPS.fenda, 0, 4), 'water')
  assert.equal(tileAt(MAPS.fenda, 2, 4), 'bridge')
  assert.equal(tileAt(MAPS.geodo, 0, 0), 'water')
})

const mkPrism = (heroes: [number, number][], at: [number, number] = [3, 1]) => {
  const hs = heroes.map(([x, y], i) => heroUnit('h' + i, hero('paladino', 30), x, y))
  return createBattle('t', 'caca', hs, [enemyUnit('c', ENEMIES.colosso_quartzo, at[0], at[1], 1, 1, { level: 30 })], 'colosso')
}
const colossus = (b: Battle) => b.units.find((u) => u.enemy === 'colosso_quartzo')!

test('Feixe Prismático: marca linha e coluna do melhor alvo a até 6 casas; cristais altos barram o feixe', () => {
  // dois heróis na mesma linha: o feixe pega os dois
  const b = mkPrism([[0, 3], [5, 3], [1, 6]])
  const c = colossus(b)
  const t = prismTarget(b, c)!
  assert.ok(t && t[1] === 3, 'mira a linha com dois heróis: ' + t)
  // na Câmara, o cristal alto em (2,4) corta a coluna x=2 de cima para baixo
  const col = prismCells(b, 2, 3)
  assert.ok(col.some(([x, y]) => x === 2 && y === 2))
  assert.ok(!col.some(([x, y]) => x === 2 && y >= 4), 'o cristal alto em (2,4) barra o feixe')
  assert.ok(col.every(([x, y]) => standable(MAPS.colosso, x, y)))
  assert.throws(() => applyPrismMark(b, c, 7, 7), /Longe/, 'fora do alcance de ' + PRISM_RANGE)
  const evs = applyPrismMark(b, c, t[0], t[1])
  assert.equal(evs[0].k, 'telegraph')
  assert.ok(c.charge?.length)
  assert.equal(planFor(b, c).steps[0].type, 'ring')
  // quem sai da linha escapa; quem fica leva o golpe
  const [h0, h1, h2] = b.units.filter((u) => u.kind === 'hero')
  h1.x = 6; h1.y = 6
  const hp = [h0.hp, h1.hp, h2.hp]
  assert.equal(applyRing(b, c)[0].k, 'ring')
  assert.ok(h0.hp < hp[0], 'quem ficou na linha leva o golpe')
  assert.equal(h1.hp, hp[1], 'quem saiu escapa')
  assert.equal(h2.hp, hp[2], 'quem estava fora da cruz não sofre nada')
  assert.equal(c.chargeCd, 3)
  assert.equal(c.charge, null)
  // em recarga, faz brotar gosmas
  c.summonCd = 0
  assert.equal(planFor(b, c).steps[0].type, 'call')
  // herói escondido atrás de um cristal alto, na mesma coluna: o feixe não chega
  const hide = mkPrism([[6, 3]], [6, 1])
  assert.ok(!prismCells(hide, 6, 3).some(([x, y]) => x === 6 && y === 1), 'o cristal alto em (6,2) separa o Colosso da coluna')
})

test('gosmas de quartzo: lacaio fraco, no máximo 3 chamados do Colosso; a Matriz chama gosmas também', () => {
  const solo = mkPrism([[3, 6]])
  const c = colossus(solo)
  assert.ok(!canCall(solo, c), 'recarga inicial')
  c.summonCd = 0
  applyCall(solo, c)
  const slimes = solo.units.filter((u) => u.enemy === 'gosma_quartzo')
  assert.equal(slimes.length, 1)
  const normal = enemyUnit('n', ENEMIES.minerador_corrompido, 0, 0, 1, 1, { level: 28 })
  assert.ok(slimes[0].hpMax < normal.hpMax && slimes[0].atk < normal.atk, 'a gosma é mais fraca que o minerador')
  const duo = mkPrism([[3, 6], [4, 6]])
  colossus(duo).summonCd = 0
  applyCall(duo, colossus(duo))
  assert.equal(duo.units.filter((u) => u.enemy === 'gosma_quartzo').length, 2)
  assert.equal(maxCalls(c), 3)
  for (let i = 0; i < 10; i++) {
    for (const u of solo.units) if (u.enemy === 'gosma_quartzo') u.hp = 0
    c.summonCd = 0
    if (!canCall(solo, c)) break
    applyCall(solo, c)
  }
  assert.equal(c.calls, 3)
  assert.equal(ENEMIES.matriz_cristal.summon, 'gosma_quartzo')
})

test('desbloqueio: o Mausoléu revela as Minas; save antigo que já venceu o Guardião ganha a Galeria dos Veios', () => {
  assert.deepEqual(unlocksOf('mausoleu'), ['veios'])
  assert.deepEqual(unlocksOf('veios'), ['fenda'])
  assert.deepEqual(unlocksOf('geodo'), ['colosso'])
  assert.deepEqual(unlocksOf('colosso'), ['brejo'], 'o Colosso revela o Pântano')
  const vet = hero('mago', 24)
  vet.regions = ['cripta', patrolKey('cripta'), 'trilha', 'charco', 'ninho', 'coracao', 'bosque', 'lapides', 'capela', 'ossario', 'mausoleu', patrolKey('mausoleu')]
  normalizeCharacter(vet)
  assert.ok(vet.regions.includes('veios'))
  assert.ok(!vet.regions.includes('fenda'), 'o resto das Minas continua por vencer')
  const again = structuredClone(vet)
  normalizeCharacter(again)
  assert.deepEqual(again.regions, vet.regions, 'migração não repete')
  const fresh = hero('mago', 19)
  fresh.regions = ['cripta', 'trilha', 'charco', 'ninho', 'coracao', 'bosque', 'lapides', 'capela', 'ossario', 'mausoleu']
  normalizeCharacter(fresh)
  assert.ok(!fresh.regions.includes('veios'), 'chegar ao Mausoléu sem vencer o Guardião não abre nada')
})

type Client = Conn & { room?: RoomState; errors: string[] }
test('hub: humano não pode mandar o Feixe Prismático', () => {
  const store = openStore(':memory:')
  const hub = new Hub(store, { coop: false, delay: () => 1, rand: seeded(5) })
  const a: Client = { errors: [], send(m: any) { const msg = JSON.parse(JSON.stringify(m)); if (msg.t === 'room') a.room = msg.room; if (msg.t === 'error') a.errors.push(msg.msg) } }
  hub.connect(a)
  hub.handle(a, { t: 'hello' })
  hub.handle(a, { t: 'create', name: 'Mineira', classe: 'mago', look: 'violeta' })
  hub.handle(a, { t: 'tutorial', step: 'skip' })
  hub.handle(a, { t: 'hunt', region: 'cripta', party: 'solo' })
  hub.handle(a, { t: 'act', a: { type: 'prismMark', x: 3, y: 3 } })
  assert.ok(a.errors.length, 'intenção de chefe recusada para humanos')
})

test('IA: Healer ferido (mas não por um fio) derruba quem um Raio de Luz mata em vez de só curar', () => {
  // no navegador, o Healer curava a si mesmo toda rodada com um minerador a 16 de vida colado nele, e perdia
  const h = heroUnit('h', hero('clerigo', 27), 7, 5)
  const m = enemyUnit('m', ENEMIES.minerador_corrompido, 6, 5, 1, 1, { level: 27 })
  const e = enemyUnit('e', ENEMIES.elemental_cristal, 6, 2, 1, 1, { level: 27 })
  const b = createBattle('t', 'caca', [h], [m, e], 'geodo')
  const me = b.units.find((u) => u.kind === 'hero')!
  me.hp = Math.round(me.hpMax * 0.45)
  m.hp = 10
  const plan = planFor(b, me)
  const cast = plan.steps.find((s) => s.type === 'cast')
  assert.ok(cast && cast.type === 'cast' && cast.spell === me.basic && cast.x === 6 && cast.y === 5, 'derruba o minerador: ' + plan.reason)
  // por um fio, cura primeiro
  me.hp = Math.round(me.hpMax * 0.2)
  const low = planFor(b, me).steps.find((s) => s.type === 'cast' || s.type === 'item')
  assert.ok(low && ((low.type === 'cast' && low.spell === 'cura') || low.type === 'item'), 'com 20% de vida, cura')
})
