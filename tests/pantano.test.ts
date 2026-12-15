// Fase 5 · zona 4, Pântano da Corrupção (31–40): catálogo, arte, mapas, arenas por dados, Golfada Corrosiva,
// bolhas de lodo e desbloqueio pela Câmara do Colosso (inclusive em save antigo que já tinha vencido o Colosso).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Hub, type Conn, type RoomState } from '../shared/hub.ts'
import { openStore } from '../server/db.ts'
import {
  createBattle, heroUnit, enemyUnit, encounterFor, canCall, applyCall, applyBileMark, applyRing, bileCells, bileTarget, maxCalls,
  type Battle,
} from '../shared/rules.ts'
import { planFor } from '../shared/ai.ts'
import { MONSTERS, ZONE_BY_ID } from '../shared/catalog.ts'
import {
  ENEMIES, ITEMS, REGIONS, REGION_ORDER, PANTANO_ARENAS, newCharacter, normalizeCharacter, patrolKey, regionGroup, unlocksOf,
  type Character, type Classe,
} from '../shared/data.ts'
import { MAPS, standable, tileAt } from '../shared/maps.ts'

const ASSETS = join(import.meta.dirname, '..', 'client', 'public', 'assets')
const manifest = JSON.parse(readFileSync(join(ASSETS, 'manifest.json'), 'utf8'))
const seeded = (seed = 7) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647) }
const hero = (classe: Classe, level = 35, extra: Partial<Character> = {}) => ({ ...newCharacter('T', classe, 'violeta', level), tutorial: null, ...extra }) as Character
const pan = MONSTERS.filter((m) => m.zone === 'pantano')

test('Pântano: zona pronta com 4 arenas, 10 criaturas, 2 elites, a Hidra e a bolha; tudo com arte', () => {
  const z = ZONE_BY_ID.pantano
  assert.ok(z.ready)
  assert.deepEqual(z.arenas, PANTANO_ARENAS)
  const regular = pan.filter((m) => !m.elite && !m.boss && m.role !== 'lacaio')
  assert.equal(regular.length, 10, 'dez criaturas: ' + regular.map((m) => m.id).join(','))
  assert.equal(pan.filter((m) => m.elite).length, 2)
  assert.equal(pan.filter((m) => m.boss).length, 1)
  assert.equal(pan.filter((m) => m.role === 'lacaio').length, 1)
  assert.ok(new Set(regular.map((m) => m.behavior)).size >= 8, 'comportamentos variados')
  for (const m of pan) {
    assert.ok(m.level >= 31 && m.level <= 40, m.id + ' dentro da faixa')
    assert.ok(manifest.sprites[m.sprite], m.id + ' tem sprite')
    assert.ok(m.hint && m.abilities.length, m.id + ' tem dica e habilidades para o bestiário')
  }
  // sprites próprios: nada repetido de outras zonas nem dentro do pântano
  const others = new Set(MONSTERS.filter((m) => m.zone !== 'pantano').map((m) => m.sprite))
  for (const m of pan) assert.ok(!others.has(m.sprite), m.id + ' com sprite próprio')
  assert.equal(new Set(pan.map((m) => m.sprite)).size, pan.length)
  const refs = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'tools', 'refs', 'monsters.json'), 'utf8')) as { id: string; sheet: string; index: number }[]
  const crops = refs.map((r) => r.sheet + ':' + r.index)
  assert.equal(new Set(crops).size, crops.length, 'nenhum recorte das referências usado duas vezes')
  for (const id of z.materials) {
    assert.equal(ITEMS[id]?.kind, 'material', 'material ' + id)
    assert.ok(manifest.sprites['icon_' + id] || manifest.sprites[id] || manifest.sprites['item_' + id], 'ícone de ' + id)
  }
  for (const id of ['gibao_escamas', 'manto_brejo', 'botas_palafita', 'anel_peconha', 'amuleto_hidra']) {
    assert.equal(ITEMS[id]?.kind, 'equip', id)
    assert.ok(manifest.sprites['icon_' + id] || manifest.sprites[id] || manifest.sprites['item_' + id], 'ícone de ' + id)
    assert.ok(pan.some((m) => m.drops.some((d) => d.item === id)) || REGIONS.covil.firstClear.items[id], id + ' tem de onde vir')
  }
  // bichos do pântano: veneno quase não pega, fogo queima
  for (const id of ['duende_lodo', 'tartaruga_musgosa', 'flor_cadaver', 'hidra_podre']) {
    const r = ENEMIES[id].res!
    assert.ok((r.veneno ?? 1) < 0.5 && (r.fogo ?? 1) > 1, id)
  }
  for (const k of ['floor_pantano', 'swamp_pan', 'toxic_pan', 'walls_pantano', 'slab_l_pantano', 'slab_r_pantano', 'pan_tree', 'pan_totem', 'pan_rock', 'pan_reeds', 'pan_shrooms', 'pan_log', 'pan_hut', 'pan_moss', 'pan_front'])
    assert.ok(manifest.sprites[k], 'arte do cenário: ' + k)
  assert.equal(manifest.sprites.swamp_pan.frames, 4, 'água animada')
  assert.equal(manifest.sprites.toxic_pan.frames, 4, 'poça tóxica animada')
})

test('arenas do Pântano: entradas em casa livre, nível na faixa, sem elite na primeira vez, Hidra só no Covil', () => {
  for (const r of PANTANO_ARENAS) {
    const d = REGIONS[r]
    assert.equal(d.zone, 'pantano')
    assert.equal(MAPS[d.map].theme, 'pantano')
    assert.ok(REGION_ORDER.includes(r))
    assert.equal(regionGroup(r), 'Pântano da Corrupção · Níveis 31–40')
    for (const s of d.spawns!) for (const [x, y] of s.at) assert.ok(standable(MAPS[d.map], x, y), `${r} ${s.id} em ${x},${y}`)
    for (const lv of [1, 35, 90]) for (const party of [1, 4]) {
      const enc = encounterFor(r, seeded(lv + party), { first: true, level: lv, partyLevel: lv, party })
      for (const u of enc.enemies) assert.ok(u.level! >= d.levels[0] && u.level! <= d.levels[1], `${r} nv${lv}: ${u.name} ${u.level}`)
      assert.ok(!enc.enemies.some((u) => u.elite && !MONSTERS.find((m) => m.id === u.enemy)?.elite), 'sem elite sorteada na primeira vez')
      assert.ok(!enc.enemies.some((u) => u.enemy === 'tronco_afogado' || u.enemy === 'sacerdote_corrupcao'), 'sem elite alternativa na primeira vez')
      assert.equal(enc.enemies.some((u) => u.enemy === 'hidra_podre'), r === 'covil')
    }
  }
  // repetindo, a tartaruga às vezes vira o Tronco Afogado e o xamã vira o Sacerdote
  const seen = new Set<string>()
  for (let i = 1; i < 160; i++) for (const r of ['mangue', 'fossa'] as const)
    for (const u of encounterFor(r, seeded(i), { first: false, level: 37, partyLevel: 37, party: 1 }).enemies) seen.add(u.enemy!)
  for (const id of ['tronco_afogado', 'sacerdote_corrupcao', 'tartaruga_musgosa', 'xama_podridao']) assert.ok(seen.has(id), id)
  // o canal do Mangue só se cruza pelas passarelas, e a saída delas fica livre
  for (let x = 0; x < 8; x++) {
    const t = tileAt(MAPS.mangue, x, 3)
    assert.ok(t === 'water' || t === 'bridge', 'canal na linha 3, coluna ' + x)
  }
  for (const x of [2, 6]) { assert.equal(tileAt(MAPS.mangue, x, 3), 'bridge'); assert.ok(standable(MAPS.mangue, x, 2) && standable(MAPS.mangue, x, 5), 'saídas da passarela ' + x) }
})

const mkBile = (heroes: [number, number][], at: [number, number] = [3, 2]) => {
  const hs = heroes.map(([x, y], i) => heroUnit('h' + i, hero('paladino', 40), x, y))
  return createBattle('t', 'caca', hs, [enemyUnit('c', ENEMIES.hidra_podre, at[0], at[1], 1, 1, { level: 40 })], 'covil')
}
const hydra = (b: Battle) => b.units.find((u) => u.enemy === 'hidra_podre')!

test('Golfada Corrosiva: faixa de 3 de largura e 5 de comprimento saindo da Hidra; árvores barram; dano e veneno', () => {
  const b = mkBile([[3, 5], [2, 6], [6, 6]])
  const h = hydra(b)
  // dois heróis à frente (para baixo): a Hidra golfa para baixo, não para o herói isolado
  assert.deepEqual(bileTarget(b, h), [0, 1])
  const down = bileCells(b, h, 0, 1)
  assert.ok(down.some(([x, y]) => x === 3 && y === 5) && down.some(([x, y]) => x === 2 && y === 6))
  assert.ok(down.every(([x]) => x >= 2 && x <= 4), 'três pistas de largura')
  assert.ok(down.every(([, y]) => y > 2 && y <= 7), 'até 5 casas à frente')
  assert.ok(!down.some(([x, y]) => x === 6 && y === 6))
  assert.ok(down.every(([x, y]) => standable(MAPS.covil, x, y)), 'só casas livres')
  // para a esquerda, a árvore em (1,3) corta a pista de baixo
  const left = bileCells(b, h, -1, 0)
  assert.ok(left.some(([x, y]) => x === 2 && y === 3))
  assert.ok(!left.some(([x, y]) => x === 0 && y === 3), 'a árvore morta barra a golfada')
  assert.throws(() => applyBileMark(b, h, 1, 1), /Direção/)
  const evs = applyBileMark(b, h, 0, 1)
  assert.equal(evs[0].k, 'telegraph')
  assert.ok(h.charge?.length)
  assert.equal(planFor(b, h).steps[0].type, 'ring')
  // quem sai da faixa escapa; quem fica leva o golpe e fica envenenado
  const [h0, h1, h2] = b.units.filter((u) => u.kind === 'hero')
  h1.x = 5; h1.y = 6
  const hp = [h0.hp, h1.hp, h2.hp]
  const ring = applyRing(b, h)
  assert.equal(ring[0].k, 'ring')
  assert.ok(h0.hp < hp[0], 'quem ficou na faixa leva o golpe')
  assert.equal(h0.poison?.turns, 3, 'e fica envenenado')
  assert.equal(h1.hp, hp[1], 'quem saiu escapa')
  assert.equal(h1.poison ?? null, null)
  assert.equal(h2.hp, hp[2])
  assert.equal(h.chargeCd, 3)
  assert.equal(h.charge, null)
  h.summonCd = 0
  assert.equal(planFor(b, h).steps[0].type, 'call')
  // escondido atrás da árvore morta: nenhuma direção alcança
  const hide = mkBile([[0, 3]])
  assert.equal(bileTarget(hide, hydra(hide)), null)
  assert.notEqual(planFor(hide, hydra(hide)).steps[0].type, 'bileMark')
})

test('bolhas de lodo: lacaio fraco, no máximo 3 chamados da Hidra; o Sacerdote chama bolhas também', () => {
  const solo = mkBile([[3, 6]])
  const h = hydra(solo)
  assert.ok(!canCall(solo, h), 'recarga inicial')
  h.summonCd = 0
  applyCall(solo, h)
  const bubbles = solo.units.filter((u) => u.enemy === 'bolha_lodo')
  assert.equal(bubbles.length, 1)
  const normal = enemyUnit('n', ENEMIES.bruto_charco, 0, 0, 1, 1, { level: 38 })
  assert.ok(bubbles[0].hpMax < normal.hpMax && bubbles[0].atk < normal.atk, 'a bolha é mais fraca que o bruto')
  const duo = mkBile([[3, 6], [4, 6]])
  hydra(duo).summonCd = 0
  applyCall(duo, hydra(duo))
  assert.equal(duo.units.filter((u) => u.enemy === 'bolha_lodo').length, 2)
  assert.equal(maxCalls(h), 3)
  for (let i = 0; i < 10; i++) {
    for (const u of solo.units) if (u.enemy === 'bolha_lodo') u.hp = 0
    h.summonCd = 0
    if (!canCall(solo, h)) break
    applyCall(solo, h)
  }
  assert.equal(h.calls, 3)
  assert.equal(ENEMIES.sacerdote_corrupcao.summon, 'bolha_lodo')
})

test('desbloqueio: o Colosso revela o Pântano; save antigo que já venceu o Colosso ganha o Brejo das Febres', () => {
  assert.deepEqual(unlocksOf('colosso'), ['brejo'])
  assert.deepEqual(unlocksOf('brejo'), ['mangue'])
  assert.deepEqual(unlocksOf('fossa'), ['covil'])
  assert.deepEqual(unlocksOf('covil'), ['passo'])
  const vet = hero('mago', 32)
  vet.regions = ['cripta', patrolKey('cripta'), 'trilha', 'coracao', 'bosque', 'lapides', 'mausoleu', 'veios', 'fenda', 'geodo', 'colosso', patrolKey('colosso')]
  normalizeCharacter(vet)
  assert.ok(vet.regions.includes('brejo'))
  assert.ok(!vet.regions.includes('mangue'), 'o resto do Pântano continua por vencer')
  const again = structuredClone(vet)
  normalizeCharacter(again)
  assert.deepEqual(again.regions, vet.regions, 'migração não repete')
  const fresh = hero('mago', 29)
  fresh.regions = ['cripta', 'trilha', 'coracao', 'bosque', 'lapides', 'mausoleu', 'veios', 'fenda', 'geodo', 'colosso']
  normalizeCharacter(fresh)
  assert.ok(!fresh.regions.includes('brejo'), 'chegar à Câmara sem vencer o Colosso não abre nada')
})

type Client = Conn & { room?: RoomState; errors: string[] }
test('hub: humano não pode mandar a Golfada Corrosiva', () => {
  const store = openStore(':memory:')
  const hub = new Hub(store, { coop: false, delay: () => 1, rand: seeded(5) })
  const a: Client = { errors: [], send(m: any) { const msg = JSON.parse(JSON.stringify(m)); if (msg.t === 'room') a.room = msg.room; if (msg.t === 'error') a.errors.push(msg.msg) } }
  hub.connect(a)
  hub.handle(a, { t: 'hello' })
  hub.handle(a, { t: 'create', name: 'Brejeira', classe: 'mago', look: 'violeta' })
  hub.handle(a, { t: 'tutorial', step: 'skip' })
  hub.handle(a, { t: 'hunt', region: 'cripta', party: 'solo' })
  hub.handle(a, { t: 'act', a: { type: 'bileMark', dx: 0, dy: 1 } })
  assert.ok(a.errors.length, 'intenção de chefe recusada para humanos')
})
