// Fase 5 · zona 6, Deserto dos Reis Perdidos (51–60): catálogo, arte, mapas, arenas por dados, Julgamento Solar do
// Faraó (quatro diagonais, obeliscos barram, o Faraó bebe metade do dano), areia viva e desbloqueio pelo Pico do Wyrm
// (inclusive em save antigo que já tinha vencido o Wyrm).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Hub, type Conn, type RoomState } from '../shared/hub.ts'
import { openStore } from '../server/db.ts'
import {
  createBattle, heroUnit, enemyUnit, encounterFor, canCall, applyCall, applySunMark, applyRing, sunCells, sunCaught, maxCalls, SUN_LEN,
  type Battle,
} from '../shared/rules.ts'
import { planFor } from '../shared/ai.ts'
import { MONSTERS, ZONE_BY_ID } from '../shared/catalog.ts'
import {
  ENEMIES, ITEMS, REGIONS, REGION_ORDER, DESERTO_ARENAS, newCharacter, normalizeCharacter, patrolKey, regionGroup, unlocksOf,
  type Character, type Classe,
} from '../shared/data.ts'
import { MAPS, standable, tileAt } from '../shared/maps.ts'

const ASSETS = join(import.meta.dirname, '..', 'client', 'public', 'assets')
const manifest = JSON.parse(readFileSync(join(ASSETS, 'manifest.json'), 'utf8'))
const seeded = (seed = 7) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647) }
const hero = (classe: Classe, level = 55, extra: Partial<Character> = {}) => ({ ...newCharacter('T', classe, 'violeta', level), tutorial: null, ...extra }) as Character
const des = MONSTERS.filter((m) => m.zone === 'deserto')
const icon = (id: string) => manifest.sprites['icon_' + id] || manifest.sprites[id] || manifest.sprites['item_' + id]

test('Deserto: zona pronta com 4 arenas, 10 criaturas, 2 elites, o Faraó e a areia viva; tudo com arte', () => {
  const z = ZONE_BY_ID.deserto
  assert.ok(z.ready)
  assert.deepEqual(z.arenas, DESERTO_ARENAS)
  const regular = des.filter((m) => !m.elite && !m.boss && m.role !== 'lacaio')
  assert.equal(regular.length, 10, 'dez criaturas: ' + regular.map((m) => m.id).join(','))
  assert.equal(des.filter((m) => m.elite).length, 2)
  assert.equal(des.filter((m) => m.boss).length, 1)
  assert.equal(des.filter((m) => m.role === 'lacaio').length, 1)
  assert.ok(new Set(regular.map((m) => m.behavior)).size >= 8, 'comportamentos variados')
  for (const m of des) {
    assert.ok(m.level >= 51 && m.level <= 60, m.id + ' dentro da faixa')
    assert.ok(manifest.sprites[m.sprite], m.id + ' tem sprite')
    assert.ok(m.hint && m.abilities.length, m.id + ' tem dica e habilidades para o bestiário')
  }
  const others = new Set(MONSTERS.filter((m) => m.zone !== 'deserto').map((m) => m.sprite))
  for (const m of des) assert.ok(!others.has(m.sprite), m.id + ' com sprite próprio')
  assert.equal(new Set(des.map((m) => m.sprite)).size, des.length)
  const refs = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'tools', 'refs', 'monsters.json'), 'utf8')) as { id: string; sheet: string; index: number }[]
  const crops = refs.map((r) => r.sheet + ':' + r.index)
  assert.equal(new Set(crops).size, crops.length, 'nenhum recorte das referências usado duas vezes')
  for (const id of z.materials) { assert.equal(ITEMS[id]?.kind, 'material', 'material ' + id); assert.ok(icon(id), 'ícone de ' + id) }
  for (const id of ['couraca_bronze', 'manto_sol', 'sandalias_duna', 'anel_escaravelho', 'ankh_farao']) {
    assert.equal(ITEMS[id]?.kind, 'equip', id)
    assert.ok(icon(id), 'ícone de ' + id)
    assert.ok(des.some((m) => m.drops.some((d) => d.item === id)) || REGIONS.camara.firstClear.items[id], id + ' tem de onde vir')
  }
  // bichos do deserto: fogo pega pouco, gelo pega bem; os mortos-vivos temem a luz
  for (const id of ['elemental_areia', 'golem_arenito', 'areia_viva', 'farao_sem_nome']) {
    const r = ENEMIES[id].res!
    assert.ok((r.fogo ?? 1) < 1 && (r.gelo ?? 1) >= 1, id)
  }
  for (const id of ['mumia', 'alma_real', 'farao_sem_nome']) assert.ok((ENEMIES[id].res!.luz ?? 1) > 1, id + ' teme a luz')
  assert.ok((ENEMIES.elemental_areia.res!.fisico ?? 1) < 1, 'parte dos golpes físicos atravessa a areia')
  for (const k of ['floor_deserto', 'floor_tumba', 'oasis_des', 'qsand_des', 'slab_des', 'walls_deserto', 'walls_tumba', 'slab_l_deserto', 'slab_r_deserto',
    'des_obelisk', 'des_palm', 'des_statue', 'des_rock', 'des_dune', 'des_sarcophagus', 'des_jars', 'des_throne', 'des_top', 'des_front'])
    assert.ok(manifest.sprites[k], 'arte do cenário: ' + k)
  assert.equal(manifest.sprites.floor_deserto.frames, 6, 'seis variações de areia')
  assert.equal(manifest.sprites.oasis_des.frames, 4, 'água do oásis animada')
  assert.equal(manifest.sprites.qsand_des.frames, 4, 'areia movediça animada')
  assert.equal(manifest.sprites.des_palm.frames, 3, 'três palmeiras')
})

test('arenas do Deserto: entradas em casa livre, nível na faixa, sem elite na primeira vez, Faraó só na Câmara', () => {
  for (const r of DESERTO_ARENAS) {
    const d = REGIONS[r]
    assert.equal(d.zone, 'deserto')
    assert.equal(MAPS[d.map].theme, 'deserto')
    assert.ok(REGION_ORDER.includes(r))
    assert.equal(regionGroup(r), 'Deserto dos Reis Perdidos · Níveis 51–60')
    for (const s of d.spawns!) for (const [x, y] of s.at) assert.ok(standable(MAPS[d.map], x, y), `${r} ${s.id} em ${x},${y}`)
    for (const lv of [1, 55, 90]) for (const party of [1, 4]) {
      const enc = encounterFor(r, seeded(lv + party), { first: true, level: lv, partyLevel: lv, party })
      for (const u of enc.enemies) assert.ok(u.level! >= d.levels[0] && u.level! <= d.levels[1], `${r} nv${lv}: ${u.name} ${u.level}`)
      assert.ok(!enc.enemies.some((u) => u.elite && !MONSTERS.find((m) => m.id === u.enemy)?.elite), 'sem elite sorteada na primeira vez')
      assert.ok(!enc.enemies.some((u) => u.enemy === 'golem_arenito' || u.enemy === 'rainha_areias'), 'sem elite alternativa na primeira vez')
      assert.equal(enc.enemies.some((u) => u.enemy === 'farao_sem_nome'), r === 'camara')
    }
  }
  // repetindo, a sentinela às vezes vira o Golem e a alma real vira a Rainha
  const seen = new Set<string>()
  for (let i = 1; i < 160; i++) for (const r of ['oasis', 'galeria'] as const)
    for (const u of encounterFor(r, seeded(i * 104729), { first: false, level: 57, partyLevel: 57, party: 1 }).enemies) seen.add(u.enemy!)
  for (const id of ['golem_arenito', 'rainha_areias', 'sentinela_anubio', 'alma_real', 'minotauro_tumba']) assert.ok(seen.has(id), id)
  // o lago do Oásis e a areia movediça da Galeria só se cruzam pelas lajes
  assert.equal(tileAt(MAPS.oasis, 3, 3), 'water')
  for (let x = 0; x < 8; x++) { const t = tileAt(MAPS.galeria, x, 3); assert.ok(t === 'water' || t === 'bridge', 'areia movediça na linha 3, coluna ' + x) }
  for (const x of [2, 5]) { assert.equal(tileAt(MAPS.galeria, x, 3), 'bridge'); assert.equal(tileAt(MAPS.galeria, x, 4), 'bridge') }
  assert.equal(tileAt(MAPS.camara, 3, 0), 'solid', 'o trono ocupa duas casas')
  assert.equal(tileAt(MAPS.camara, 4, 0), 'solid')
})

const mkFarao = (heroes: [number, number][], at: [number, number] = [4, 2]) => {
  const hs = heroes.map(([x, y], i) => heroUnit('h' + i, hero('paladino', 60), x, y))
  return createBattle('t', 'caca', hs, [enemyUnit('f', ENEMIES.farao_sem_nome, at[0], at[1], 1, 1, { level: 60 })], 'camara')
}
const farao = (b: Battle) => b.units.find((u) => u.enemy === 'farao_sem_nome')!

test('Julgamento Solar: quatro diagonais a partir do Faraó; o obelisco barra o raio; quem fica nelas leva dano e o Faraó se cura', () => {
  // Faraó em (4,2); obelisco em (3,3) barra a diagonal para baixo-esquerda; (6,4) está numa diagonal; (4,4) não
  const b = mkFarao([[6, 4], [2, 4], [4, 4]])
  const f = farao(b)
  const cells = sunCells(b, f)
  const has = (x: number, y: number) => cells.some(([a, c]) => a === x && c === y)
  assert.ok(cells.every(([x, y]) => Math.abs(x - 4) === Math.abs(y - 2) && Math.abs(x - 4) >= 1 && Math.abs(x - 4) <= SUN_LEN), 'só nas diagonais, até 4 casas')
  assert.ok(cells.every(([x, y]) => standable(MAPS.camara, x, y)), 'só casas livres')
  assert.ok(has(5, 3) && has(6, 4) && has(7, 5) && has(5, 1) && has(3, 1) && has(2, 0))
  assert.equal(tileAt(MAPS.camara, 3, 3), 'pillar')
  assert.ok(!has(3, 3) && !has(2, 4) && !has(1, 5), 'atrás do obelisco o raio não chega')
  assert.ok(!has(4, 4), 'fora das diagonais não é pego')
  assert.deepEqual(sunCaught(b, f).map((u) => u.id), ['h:h0'])
  // em recarga não ergue o cetro; fora dela, com alguém numa diagonal, ergue
  f.summonCd = 9
  f.chargeCd = 2
  assert.notEqual(planFor(b, f).steps[0].type, 'sunMark')
  f.chargeCd = 0
  assert.equal(planFor(b, f).steps[0].type, 'sunMark')
  const evs = applySunMark(b, f)
  assert.equal(evs[0].k, 'telegraph')
  assert.ok(f.charge?.length)
  assert.equal(planFor(b, f).steps[0].type, 'ring')
  const [h0, h1, h2] = b.units.filter((u) => u.kind === 'hero')
  const hp = [h0.hp, h1.hp, h2.hp]
  f.hp = f.hpMax - 200
  const out = applyRing(b, f)
  assert.equal(out[0].k, 'ring')
  const dealt = hp[0] - h0.hp
  assert.ok(dealt > 0, 'quem ficou na diagonal leva o golpe')
  assert.equal(h1.hp, hp[1], 'atrás do obelisco escapa')
  assert.equal(h2.hp, hp[2], 'fora das diagonais escapa')
  const ev = out[0] as Extract<(typeof out)[0], { k: 'ring' }>
  assert.equal(ev.drain?.heal, Math.round(dealt * 0.5), 'o Faraó bebe metade do dano')
  assert.equal(f.hp, f.hpMax - 200 + Math.round(dealt * 0.5))
  assert.equal(f.chargeCd, 3)
  assert.equal(f.charge, null)
  // ninguém nas diagonais: não ergue o cetro (e ninguém pego também não cura)
  const off = mkFarao([[4, 4]])
  farao(off).chargeCd = 0
  assert.deepEqual(sunCaught(off, farao(off)), [])
  assert.notEqual(planFor(off, farao(off)).steps[0].type, 'sunMark')
  const empty = mkFarao([[4, 5]])
  const fe = farao(empty)
  fe.hp = fe.hpMax - 100
  applySunMark(empty, fe)
  const quiet = applyRing(empty, fe)[0] as Extract<ReturnType<typeof applyRing>[0], { k: 'ring' }>
  assert.equal(quiet.drain, undefined)
  assert.equal(fe.hp, fe.hpMax - 100, 'sem dano, sem cura')
})

test('areia viva: lacaio fraco, no máximo 3 chamados do Faraó; a Rainha das Areias chama areia viva também', () => {
  const solo = mkFarao([[4, 6]])
  const f = farao(solo)
  assert.ok(!canCall(solo, f), 'recarga inicial')
  f.summonCd = 0
  applyCall(solo, f)
  const sand = solo.units.filter((u) => u.enemy === 'areia_viva')
  assert.equal(sand.length, 1)
  const normal = enemyUnit('n', ENEMIES.escorpiao_gigante, 0, 0, 1, 1, { level: 58 })
  assert.ok(sand[0].hpMax < normal.hpMax && sand[0].atk < normal.atk, 'a areia viva é mais fraca que o escorpião')
  const duo = mkFarao([[4, 6], [3, 6]])
  farao(duo).summonCd = 0
  applyCall(duo, farao(duo))
  assert.equal(duo.units.filter((u) => u.enemy === 'areia_viva').length, 2)
  assert.equal(maxCalls(f), 3)
  for (let i = 0; i < 10; i++) {
    for (const u of solo.units) if (u.enemy === 'areia_viva') u.hp = 0
    f.summonCd = 0
    if (!canCall(solo, f)) break
    applyCall(solo, f)
  }
  assert.equal(f.calls, 3)
  assert.equal(ENEMIES.rainha_areias.summon, 'areia_viva')
})

test('desbloqueio: o Wyrm revela o Deserto; save antigo que já venceu o Wyrm ganha as Dunas Escaldantes', () => {
  assert.deepEqual(unlocksOf('pico'), ['dunas'])
  assert.deepEqual(unlocksOf('dunas'), ['oasis'])
  assert.deepEqual(unlocksOf('galeria'), ['camara'])
  assert.deepEqual(unlocksOf('camara'), [])
  const vet = hero('mago', 51)
  vet.regions = ['cripta', 'trilha', 'coracao', 'bosque', 'lapides', 'mausoleu', 'veios', 'fenda', 'geodo', 'colosso', 'brejo', 'mangue', 'fossa', 'covil',
    'passo', 'fortim', 'geleira', 'pico', patrolKey('pico')]
  normalizeCharacter(vet)
  assert.ok(vet.regions.includes('dunas'))
  assert.ok(!vet.regions.includes('oasis'), 'o resto do Deserto continua por vencer')
  const again = structuredClone(vet)
  normalizeCharacter(again)
  assert.deepEqual(again.regions, vet.regions, 'migração não repete')
  const fresh = hero('mago', 49)
  fresh.regions = ['cripta', 'trilha', 'coracao', 'bosque', 'lapides', 'mausoleu', 'veios', 'fenda', 'geodo', 'colosso', 'brejo', 'mangue', 'fossa', 'covil',
    'passo', 'fortim', 'geleira', 'pico']
  normalizeCharacter(fresh)
  assert.ok(!fresh.regions.includes('dunas'), 'chegar ao Pico sem vencer o Wyrm não abre nada')
})

type Client = Conn & { room?: RoomState; errors: string[] }
test('hub: humano não pode erguer o cetro do Faraó', () => {
  const store = openStore(':memory:')
  const hub = new Hub(store, { coop: false, delay: () => 1, rand: seeded(5) })
  const a: Client = { errors: [], send(m: any) { const msg = JSON.parse(JSON.stringify(m)); if (msg.t === 'room') a.room = msg.room; if (msg.t === 'error') a.errors.push(msg.msg) } }
  hub.connect(a)
  hub.handle(a, { t: 'hello' })
  hub.handle(a, { t: 'create', name: 'Solar', classe: 'mago', look: 'violeta' })
  hub.handle(a, { t: 'tutorial', step: 'skip' })
  hub.handle(a, { t: 'hunt', region: 'cripta', party: 'solo' })
  hub.handle(a, { t: 'act', a: { type: 'sunMark' } })
  assert.ok(a.errors.length, 'intenção de chefe recusada para humanos')
})
