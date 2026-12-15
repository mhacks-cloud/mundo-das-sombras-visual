// Fase 5 · zona 5, Montanhas do Inverno Eterno (41–50): catálogo, arte, mapas, arenas por dados, Nevasca do Wyrm
// (anel a 2–3 casas, pilares e pinheiros abrigam, quem é pego fica enregelado), gelo vivo e desbloqueio pelo Covil
// da Hidra (inclusive em save antigo que já tinha vencido a Hidra).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Hub, type Conn, type RoomState } from '../shared/hub.ts'
import { openStore } from '../server/db.ts'
import {
  createBattle, heroUnit, enemyUnit, encounterFor, canCall, applyCall, applyFrostMark, applyRing, frostCells, frostCaught, maxCalls, shadowLanding,
  type Battle,
} from '../shared/rules.ts'
import { planFor } from '../shared/ai.ts'
import { MONSTERS, ZONE_BY_ID } from '../shared/catalog.ts'
import {
  ENEMIES, ITEMS, REGIONS, REGION_ORDER, INVERNO_ARENAS, newCharacter, normalizeCharacter, patrolKey, regionGroup, unlocksOf,
  type Character, type Classe,
} from '../shared/data.ts'
import { MAPS, standable, tileAt } from '../shared/maps.ts'

const ASSETS = join(import.meta.dirname, '..', 'client', 'public', 'assets')
const manifest = JSON.parse(readFileSync(join(ASSETS, 'manifest.json'), 'utf8'))
const seeded = (seed = 7) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647) }
const hero = (classe: Classe, level = 45, extra: Partial<Character> = {}) => ({ ...newCharacter('T', classe, 'violeta', level), tutorial: null, ...extra }) as Character
const inv = MONSTERS.filter((m) => m.zone === 'inverno')
const icon = (id: string) => manifest.sprites['icon_' + id] || manifest.sprites[id] || manifest.sprites['item_' + id]

test('Inverno: zona pronta com 4 arenas, 10 criaturas, 2 elites, o Wyrm e o gelo vivo; tudo com arte', () => {
  const z = ZONE_BY_ID.inverno
  assert.ok(z.ready)
  assert.deepEqual(z.arenas, INVERNO_ARENAS)
  const regular = inv.filter((m) => !m.elite && !m.boss && m.role !== 'lacaio')
  assert.equal(regular.length, 10, 'dez criaturas: ' + regular.map((m) => m.id).join(','))
  assert.equal(inv.filter((m) => m.elite).length, 2)
  assert.equal(inv.filter((m) => m.boss).length, 1)
  assert.equal(inv.filter((m) => m.role === 'lacaio').length, 1)
  assert.ok(new Set(regular.map((m) => m.behavior)).size >= 8, 'comportamentos variados')
  for (const m of inv) {
    assert.ok(m.level >= 41 && m.level <= 50, m.id + ' dentro da faixa')
    assert.ok(manifest.sprites[m.sprite], m.id + ' tem sprite')
    assert.ok(m.hint && m.abilities.length, m.id + ' tem dica e habilidades para o bestiário')
  }
  const others = new Set(MONSTERS.filter((m) => m.zone !== 'inverno').map((m) => m.sprite))
  for (const m of inv) assert.ok(!others.has(m.sprite), m.id + ' com sprite próprio')
  assert.equal(new Set(inv.map((m) => m.sprite)).size, inv.length)
  const refs = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'tools', 'refs', 'monsters.json'), 'utf8')) as { id: string; sheet: string; index: number }[]
  const crops = refs.map((r) => r.sheet + ':' + r.index)
  assert.equal(new Set(crops).size, crops.length, 'nenhum recorte das referências usado duas vezes')
  for (const id of z.materials) { assert.equal(ITEMS[id]?.kind, 'material', 'material ' + id); assert.ok(icon(id), 'ícone de ' + id) }
  for (const id of ['gibao_pele', 'manto_aurora', 'botas_crampom', 'anel_geada', 'amuleto_wyrm']) {
    assert.equal(ITEMS[id]?.kind, 'equip', id)
    assert.ok(icon(id), 'ícone de ' + id)
    assert.ok(inv.some((m) => m.drops.some((d) => d.item === id)) || REGIONS.pico.firstClear.items[id], id + ' tem de onde vir')
  }
  // bichos do gelo: gelo quase não pega, fogo queima
  for (const id of ['elemental_nevasca', 'golem_gelo', 'gelo_vivo', 'wyrm_gelo']) {
    const r = ENEMIES[id].res!
    assert.ok((r.gelo ?? 1) < 0.5 && (r.fogo ?? 1) > 1, id)
  }
  for (const k of ['floor_inverno', 'chasm_inv', 'walls_inverno', 'slab_l_inverno', 'slab_r_inverno', 'inv_pine', 'inv_pillar', 'inv_rock', 'inv_drift', 'inv_column', 'inv_brazier', 'inv_gate', 'inv_icicles', 'inv_front'])
    assert.ok(manifest.sprites[k], 'arte do cenário: ' + k)
  assert.equal(manifest.sprites.floor_inverno.frames, 6, 'seis variações de neve')
  assert.equal(manifest.sprites.inv_brazier.frames, 2, 'fogo do braseiro animado')
})

test('arenas do Inverno: entradas em casa livre, nível na faixa, sem elite na primeira vez, Wyrm só no Ninho', () => {
  for (const r of INVERNO_ARENAS) {
    const d = REGIONS[r]
    assert.equal(d.zone, 'inverno')
    assert.equal(MAPS[d.map].theme, 'inverno')
    assert.ok(REGION_ORDER.includes(r))
    assert.equal(regionGroup(r), 'Montanhas do Inverno Eterno · Níveis 41–50')
    for (const s of d.spawns!) for (const [x, y] of s.at) assert.ok(standable(MAPS[d.map], x, y), `${r} ${s.id} em ${x},${y}`)
    for (const lv of [1, 45, 90]) for (const party of [1, 4]) {
      const enc = encounterFor(r, seeded(lv + party), { first: true, level: lv, partyLevel: lv, party })
      for (const u of enc.enemies) assert.ok(u.level! >= d.levels[0] && u.level! <= d.levels[1], `${r} nv${lv}: ${u.name} ${u.level}`)
      assert.ok(!enc.enemies.some((u) => u.elite && !MONSTERS.find((m) => m.id === u.enemy)?.elite), 'sem elite sorteada na primeira vez')
      assert.ok(!enc.enemies.some((u) => u.enemy === 'golem_gelo' || u.enemy === 'arauto_inverno'), 'sem elite alternativa na primeira vez')
      assert.equal(enc.enemies.some((u) => u.enemy === 'wyrm_gelo'), r === 'pico')
    }
  }
  // repetindo, a sentinela às vezes vira o Golem e a serpe vira o Arauto
  const seen = new Set<string>()
  for (let i = 1; i < 160; i++) for (const r of ['fortim', 'geleira'] as const)
    for (const u of encounterFor(r, seeded(i * 104729), { first: false, level: 47, partyLevel: 47, party: 1 }).enemies) seen.add(u.enemy!)
  for (const id of ['golem_gelo', 'arauto_inverno', 'sentinela_congelada', 'serpe_glacial', 'tigre_neves']) assert.ok(seen.has(id), id)
  // a fenda da Geleira só se cruza pelas pontes
  for (let x = 0; x < 8; x++) { const t = tileAt(MAPS.geleira, x, 3); assert.ok(t === 'water' || t === 'bridge', 'fenda na linha 3, coluna ' + x) }
  for (const x of [2, 5]) { assert.equal(tileAt(MAPS.geleira, x, 3), 'bridge'); assert.equal(tileAt(MAPS.geleira, x, 4), 'bridge') }
})

const mkWyrm = (heroes: [number, number][], at: [number, number] = [4, 2]) => {
  const hs = heroes.map(([x, y], i) => heroUnit('h' + i, hero('paladino', 50), x, y))
  return createBattle('t', 'caca', hs, [enemyUnit('w', ENEMIES.wyrm_gelo, at[0], at[1], 1, 1, { level: 50 })], 'pico')
}
const wyrm = (b: Battle) => b.units.find((u) => u.enemy === 'wyrm_gelo')!

test('Nevasca: anel a 2–3 casas do Wyrm; colado nele ou atrás do pilar de gelo escapa; quem é pego leva dano e fica enregelado', () => {
  // Wyrm em (4,2): pilar de gelo em (4,4); (4,5) fica atrás dele, (2,4) no anel, (4,3) colado
  const b = mkWyrm([[2, 4], [4, 5], [4, 3]])
  const w = wyrm(b)
  const ring = frostCells(b, w)
  const has = (x: number, y: number) => ring.some(([a, c]) => a === x && c === y)
  assert.ok(ring.every(([x, y]) => { const d = Math.max(Math.abs(x - 4), Math.abs(y - 2)); return d >= 2 && d <= 3 }), 'só de 2 a 3 casas')
  assert.ok(ring.every(([x, y]) => standable(MAPS.pico, x, y)), 'só casas livres')
  assert.ok(has(2, 4) && has(6, 4) && has(1, 1))
  assert.ok(!has(4, 3), 'colado no Wyrm não é pego')
  assert.ok(!has(4, 5), 'o pilar de gelo abriga quem está atrás')
  assert.deepEqual(frostCaught(b, w).map((u) => u.id), ['h:h0'])
  // em recarga não marca; fora dela, com alguém no anel, abre as asas
  w.summonCd = 9
  w.chargeCd = 2
  assert.notEqual(planFor(b, w).steps[0].type, 'frostMark')
  w.chargeCd = 0
  assert.equal(planFor(b, w).steps[0].type, 'frostMark')
  const evs = applyFrostMark(b, w)
  assert.equal(evs[0].k, 'telegraph')
  assert.ok(w.charge?.length)
  assert.equal(planFor(b, w).steps[0].type, 'ring')
  const [h0, h1, h2] = b.units.filter((u) => u.kind === 'hero')
  const hp = [h0.hp, h1.hp, h2.hp]
  const out = applyRing(b, w)
  assert.equal(out[0].k, 'ring')
  assert.ok(h0.hp < hp[0], 'quem ficou no anel leva o golpe')
  assert.ok((h0.webbed ?? 0) >= 1, 'e fica enregelado')
  assert.equal(h1.hp, hp[1], 'atrás do pilar escapa')
  assert.equal(h2.hp, hp[2], 'colado no Wyrm escapa')
  assert.ok(!h1.webbed && !h2.webbed)
  assert.equal(w.chargeCd, 3)
  assert.equal(w.charge, null)
  // ninguém no anel: não abre as asas
  const near = mkWyrm([[4, 3]])
  wyrm(near).chargeCd = 0
  assert.deepEqual(frostCaught(near, wyrm(near)), [])
  assert.notEqual(planFor(near, wyrm(near)).steps[0].type, 'frostMark')
})

test('Passo Sombrio não pousa dentro da área marcada por um chefe quando há outra casa livre', () => {
  const b = mkWyrm([[4, 6]], [4, 3])
  const w = wyrm(b)
  const [h] = b.units.filter((u) => u.kind === 'hero')
  const free = shadowLanding(b, h, w)!
  applyFrostMark(b, w)
  // o anel começa a 2 casas, então as casas coladas no Wyrm ficam livres; marca uma delas à mão para forçar a escolha
  w.charge = [...w.charge!, free]
  const land = shadowLanding(b, h, w)!
  assert.ok(land, 'ainda há onde pousar')
  assert.ok(!w.charge!.some(([x, y]) => x === land[0] && y === land[1]), 'pousa fora das casas marcadas')
})

test('gelo vivo: lacaio fraco, no máximo 3 chamados do Wyrm; o Arauto do Inverno chama gelo vivo também', () => {
  const solo = mkWyrm([[4, 6]])
  const w = wyrm(solo)
  assert.ok(!canCall(solo, w), 'recarga inicial')
  w.summonCd = 0
  applyCall(solo, w)
  const ice = solo.units.filter((u) => u.enemy === 'gelo_vivo')
  assert.equal(ice.length, 1)
  const normal = enemyUnit('n', ENEMIES.yeti, 0, 0, 1, 1, { level: 48 })
  assert.ok(ice[0].hpMax < normal.hpMax && ice[0].atk < normal.atk, 'o gelo vivo é mais fraco que o yeti')
  const duo = mkWyrm([[4, 6], [3, 6]])
  wyrm(duo).summonCd = 0
  applyCall(duo, wyrm(duo))
  assert.equal(duo.units.filter((u) => u.enemy === 'gelo_vivo').length, 2)
  assert.equal(maxCalls(w), 3)
  for (let i = 0; i < 10; i++) {
    for (const u of solo.units) if (u.enemy === 'gelo_vivo') u.hp = 0
    w.summonCd = 0
    if (!canCall(solo, w)) break
    applyCall(solo, w)
  }
  assert.equal(w.calls, 3)
  assert.equal(ENEMIES.arauto_inverno.summon, 'gelo_vivo')
})

test('desbloqueio: a Hidra revela as Montanhas; save antigo que já venceu a Hidra ganha o Passo da Nevasca', () => {
  assert.deepEqual(unlocksOf('covil'), ['passo'])
  assert.deepEqual(unlocksOf('passo'), ['fortim'])
  assert.deepEqual(unlocksOf('geleira'), ['pico'])
  assert.deepEqual(unlocksOf('pico'), ['dunas'], 'o Wyrm abre o Deserto (zona 6)')
  const vet = hero('mago', 41)
  vet.regions = ['cripta', 'trilha', 'coracao', 'bosque', 'lapides', 'mausoleu', 'veios', 'fenda', 'geodo', 'colosso', 'brejo', 'mangue', 'fossa', 'covil', patrolKey('covil')]
  normalizeCharacter(vet)
  assert.ok(vet.regions.includes('passo'))
  assert.ok(!vet.regions.includes('fortim'), 'o resto das Montanhas continua por vencer')
  const again = structuredClone(vet)
  normalizeCharacter(again)
  assert.deepEqual(again.regions, vet.regions, 'migração não repete')
  const fresh = hero('mago', 39)
  fresh.regions = ['cripta', 'trilha', 'coracao', 'bosque', 'lapides', 'mausoleu', 'veios', 'fenda', 'geodo', 'colosso', 'brejo', 'mangue', 'fossa', 'covil']
  normalizeCharacter(fresh)
  assert.ok(!fresh.regions.includes('passo'), 'chegar ao Covil sem vencer a Hidra não abre nada')
})

type Client = Conn & { room?: RoomState; errors: string[] }
test('hub: humano não pode mandar a Nevasca', () => {
  const store = openStore(':memory:')
  const hub = new Hub(store, { coop: false, delay: () => 1, rand: seeded(5) })
  const a: Client = { errors: [], send(m: any) { const msg = JSON.parse(JSON.stringify(m)); if (msg.t === 'room') a.room = msg.room; if (msg.t === 'error') a.errors.push(msg.msg) } }
  hub.connect(a)
  hub.handle(a, { t: 'hello' })
  hub.handle(a, { t: 'create', name: 'Gelada', classe: 'mago', look: 'violeta' })
  hub.handle(a, { t: 'tutorial', step: 'skip' })
  hub.handle(a, { t: 'hunt', region: 'cripta', party: 'solo' })
  hub.handle(a, { t: 'act', a: { type: 'frostMark' } })
  assert.ok(a.errors.length, 'intenção de chefe recusada para humanos')
})
