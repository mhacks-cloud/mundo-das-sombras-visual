// Fase 5 · zona 2, Cemitério dos Esquecidos (11–20): catálogo, mapas, arenas por dados, Sentença das Lápides,
// mortos erguidos, desbloqueio pelo Coração do Breu (inclusive em save antigo) e as correções de IA que a zona revelou.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Hub, type Conn, type RoomState } from '../shared/hub.ts'
import { openStore } from '../server/db.ts'
import {
  createBattle, current, heroUnit, enemyUnit, encounterFor, canCall, applyCall, applyTombMark, applyRing, tombCells, tombTarget, TOMB_RANGE, maxCalls,
  type Battle,
} from '../shared/rules.ts'
import { planFor, planHero } from '../shared/ai.ts'
import { MONSTERS, ZONE_BY_ID } from '../shared/catalog.ts'
import {
  ENEMIES, ITEMS, REGIONS, REGION_ORDER, CEMITERIO_ARENAS, newCharacter, normalizeCharacter, patrolKey, regionGroup, unlocksOf,
  type Character, type Classe,
} from '../shared/data.ts'
import { MAPS, standable, type MapId } from '../shared/maps.ts'

const ASSETS = join(import.meta.dirname, '..', 'client', 'public', 'assets')
const manifest = JSON.parse(readFileSync(join(ASSETS, 'manifest.json'), 'utf8'))
const seeded = (seed = 7) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647) }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const hero = (classe: Classe, level = 15, extra: Partial<Character> = {}) => ({ ...newCharacter('T', classe, 'violeta', level), tutorial: null, ...extra }) as Character
const cem = MONSTERS.filter((m) => m.zone === 'cemiterio')

test('Cemitério: zona pronta com 4 arenas, 10 criaturas, 2 elites, o chefe e o morto erguido; tudo com arte', () => {
  const z = ZONE_BY_ID.cemiterio
  assert.ok(z.ready)
  assert.deepEqual(z.arenas, CEMITERIO_ARENAS)
  const regular = cem.filter((m) => !m.elite && !m.boss && m.role !== 'lacaio')
  assert.equal(regular.length, 10, 'dez criaturas: ' + regular.map((m) => m.id).join(','))
  assert.equal(cem.filter((m) => m.elite).length, 2)
  assert.equal(cem.filter((m) => m.boss).length, 1)
  assert.ok(new Set(regular.map((m) => m.behavior)).size >= 8, 'comportamentos variados')
  for (const m of cem) {
    assert.ok(m.level >= 11 && m.level <= 20, m.id + ' dentro da faixa')
    assert.ok(manifest.sprites[m.sprite], m.id + ' tem sprite')
  }
  for (const id of z.materials) assert.equal(ITEMS[id]?.kind, 'material', 'material ' + id)
  for (const id of ['cota_escudeiro', 'manto_veu', 'botas_coveiro', 'anel_ectoplasma', 'amuleto_lapides']) {
    assert.equal(ITEMS[id]?.kind, 'equip', id)
    assert.ok(manifest.sprites['icon_' + id] || manifest.sprites[id] || manifest.sprites['item_' + id], 'ícone de ' + id)
    assert.ok(cem.some((m) => m.drops.some((d) => d.item === id)) || REGIONS.mausoleu.firstClear.items[id], id + ' tem de onde vir')
  }
  // mortos-vivos: fracos a luz, resistentes a sombra
  for (const id of ['esqueleto_errante', 'escudeiro_ossos', 'ossomante', 'guardiao_lapides']) {
    const r = ENEMIES[id].res!
    assert.ok((r.luz ?? 1) > 1 && (r.sombra ?? 1) < 1, id)
  }
  for (const k of ['floor_cemiterio', 'stone_cem', 'pit_cem', 'walls_cemiterio', 'slab_l_cemiterio', 'slab_r_cemiterio', 'cem_tree', 'cem_grave', 'cem_grave_tall', 'cem_open_grave', 'cem_mausoleum', 'cem_altar', 'cem_branches', 'cem_fence'])
    assert.ok(manifest.sprites[k], 'arte do cenário: ' + k)
})

test('mapas de batalha: toda casa livre é alcançável a pé e as casas de entrada são válidas', () => {
  for (const id of Object.keys(MAPS) as MapId[]) {
    if (id === 'vila') continue // a praça não é tabuleiro de batalha
    const m = MAPS[id]
    const cells: string[] = []
    for (let y = 0; y < m.n; y++) for (let x = 0; x < m.n; x++) if (standable(m, x, y)) cells.push(x + ',' + y)
    const seen = new Set([cells[0]])
    const queue = [cells[0]]
    while (queue.length) {
      const [x, y] = queue.shift()!.split(',').map(Number)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const k = x + dx + ',' + (y + dy)
        if (cells.includes(k) && !seen.has(k)) { seen.add(k); queue.push(k) }
      }
    }
    assert.deepEqual(cells.filter((c) => !seen.has(c)), [], 'casas isoladas em ' + id)
    for (const a of m.allies) assert.ok(standable(m, a[0], a[1]), id + ' aliado em casa livre')
  }
  for (const r of CEMITERIO_ARENAS) for (const s of REGIONS[r].spawns!) for (const [x, y] of s.at) assert.ok(standable(MAPS[REGIONS[r].map], x, y), `${r} ${s.id} em ${x},${y}`)
})

test('arenas do Cemitério: nível dentro da faixa, sem elite na primeira vez, chefe só no Mausoléu', () => {
  for (const r of CEMITERIO_ARENAS) {
    const d = REGIONS[r]
    assert.equal(d.zone, 'cemiterio')
    assert.ok(REGION_ORDER.includes(r))
    assert.equal(regionGroup(r), 'Cemitério dos Esquecidos · Níveis 11–20')
    for (const lv of [1, 15, 60]) for (const party of [1, 4]) {
      const enc = encounterFor(r, seeded(lv + party), { first: true, level: lv, partyLevel: lv, party })
      for (const u of enc.enemies) assert.ok(u.level! >= d.levels[0] && u.level! <= d.levels[1], `${r} nv${lv}: ${u.name} ${u.level}`)
      assert.ok(!enc.enemies.some((u) => u.elite && !MONSTERS.find((m) => m.id === u.enemy)?.elite), 'sem elite sorteada na primeira vez')
      assert.equal(enc.enemies.some((u) => u.enemy === 'guardiao_lapides'), r === 'mausoleu')
    }
  }
  // repetindo, o escudeiro às vezes vira o Cavaleiro Ossudo
  const seen = new Set<string>()
  for (let i = 1; i < 80; i++) for (const u of encounterFor('capela', seeded(i), { first: false, level: 15, partyLevel: 15, party: 1 }).enemies) seen.add(u.enemy!)
  assert.ok(seen.has('cavaleiro_ossudo') && seen.has('escudeiro_ossos'))
})

const mkTomb = (heroes: [number, number][]) => {
  const hs = heroes.map(([x, y], i) => heroUnit('h' + i, hero('paladino', 20), x, y))
  return createBattle('t', 'caca', hs, [enemyUnit('g', ENEMIES.guardiao_lapides, 3, 1, 1, 1, { level: 20 })], 'mausoleu')
}
const guardian = (b: Battle) => b.units.find((u) => u.enemy === 'guardiao_lapides')!

test('Sentença das Lápides: marca 3×3 em volta do melhor alvo a até 5 casas e esmaga no turno seguinte', () => {
  const b = mkTomb([[3, 5], [4, 5], [6, 7]])
  const g = guardian(b)
  // pega o centro que cobre mais heróis (os dois juntos), não o mais isolado
  const t = tombTarget(b, g)!
  assert.ok(t && ((t[0] === 3 && t[1] === 5) || (t[0] === 4 && t[1] === 5)), 'centro no par de heróis: ' + t)
  assert.ok(tombCells(b, 3, 5).length <= 9 && tombCells(b, 3, 5).every(([x, y]) => standable(MAPS.mausoleu, x, y)))
  assert.throws(() => applyTombMark(b, g, 6, 7), /Longe/, 'fora do alcance de ' + TOMB_RANGE)
  const evs = applyTombMark(b, g, t[0], t[1])
  assert.equal(evs[0].k, 'telegraph')
  assert.ok(g.charge?.length)
  // a IA do chefe esmaga quando tem marca; quem saiu do quadrado escapa
  assert.equal(planFor(b, g).steps[0].type, 'ring')
  const [h0, h1, h2] = b.units.filter((u) => u.kind === 'hero')
  h1.x = 6; h1.y = 6
  const hp = [h0.hp, h1.hp, h2.hp]
  const ring = applyRing(b, g)
  assert.equal(ring[0].k, 'ring')
  assert.ok(h0.hp < hp[0], 'quem ficou na marca leva o golpe')
  assert.equal(h1.hp, hp[1], 'quem saiu escapa')
  assert.equal(h2.hp, hp[2])
  assert.equal(g.chargeCd, 3, 'recarga da sentença')
  assert.equal(g.charge, null)
  // em recarga, não marca de novo: chama os mortos ou avança
  g.summonCd = 0
  assert.equal(planFor(b, g).steps[0].type, 'call')
  // ninguém a até 5 casas: não marca
  const far = mkTomb([[0, 7]])
  const fg = guardian(far)
  fg.x = 7; fg.y = 0
  fg.summonCd = 3
  assert.equal(tombTarget(far, fg), null)
  assert.notEqual(planFor(far, fg).steps[0].type, 'tombMark')
})

test('mortos erguidos: lacaio fraco, um sozinho e dois com grupo, no máximo 3 chamados do Guardião', () => {
  const solo = mkTomb([[3, 6]])
  const g = guardian(solo)
  assert.ok(!canCall(solo, g), 'recarga inicial')
  g.summonCd = 0
  applyCall(solo, g)
  const risen = solo.units.filter((u) => u.enemy === 'morto_erguido')
  assert.equal(risen.length, 1)
  const normal = enemyUnit('n', ENEMIES.morto_inquieto, 0, 0, 1, 1, { level: 20 })
  assert.ok(risen[0].hpMax < normal.hpMax && risen[0].atk < normal.atk, 'o erguido é mais fraco que o morto inquieto')
  const duo = mkTomb([[3, 6], [4, 6]])
  guardian(duo).summonCd = 0
  applyCall(duo, guardian(duo))
  assert.equal(duo.units.filter((u) => u.enemy === 'morto_erguido').length, 2)
  assert.equal(maxCalls(g), 3)
  for (let i = 0; i < 10; i++) {
    for (const u of solo.units) if (u.enemy === 'morto_erguido') u.hp = 0
    g.summonCd = 0
    if (!canCall(solo, g)) break
    applyCall(solo, g)
  }
  assert.equal(g.calls, 3)
})

test('desbloqueio: o Coração revela o Cemitério além da Clareira; save antigo que já venceu o Coração ganha a arena', () => {
  assert.deepEqual(unlocksOf('coracao').sort(), ['bosque', 'lapides'])
  assert.deepEqual(unlocksOf('lapides'), ['capela'])
  assert.deepEqual(unlocksOf('mausoleu'), ['veios'], 'o Mausoléu revela as Minas de Cristal')
  const vet = hero('mago', 18)
  vet.regions = ['cripta', patrolKey('cripta'), 'trilha', 'charco', 'ninho', 'coracao', patrolKey('coracao'), 'bosque']
  normalizeCharacter(vet)
  assert.ok(vet.regions.includes('lapides'))
  assert.ok(!vet.regions.includes('capela'), 'o resto do Cemitério continua por vencer')
  const again = structuredClone(vet)
  normalizeCharacter(again)
  assert.deepEqual(again.regions, vet.regions, 'migração não repete')
  const fresh = hero('mago', 9)
  fresh.regions = ['cripta', patrolKey('cripta'), 'trilha', 'charco', 'ninho', 'coracao']
  normalizeCharacter(fresh)
  assert.ok(!fresh.regions.includes('lapides'), 'sem vencer o Coração, nada abre')
})

type Client = Conn & { room?: RoomState; char?: Character; errors: string[]; rewards: { regions: string[] }[] }
function client(hub: Hub): Client {
  const c: Client = {
    errors: [], rewards: [],
    send(m: any) {
      const msg = JSON.parse(JSON.stringify(m))
      if (msg.t === 'room') { c.room = msg.room; if (msg.room?.reward) c.rewards.push(msg.room.reward) }
      if (msg.t === 'char') c.char = msg.character
      if (msg.t === 'error') c.errors.push(msg.msg)
    },
  }
  hub.connect(c)
  return c
}
async function until(fn: () => boolean, ms = 10000) {
  const t0 = Date.now()
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timeout'); await sleep(4) }
}

test('hub: humano não pode mandar a Sentença; vencer o Coração pela primeira vez abre a Clareira e o Campo das Lápides', async () => {
  const store = openStore(':memory:')
  const hub = new Hub(store, { coop: false, delay: () => 1, rand: seeded(5) })
  const a = client(hub)
  hub.handle(a, { t: 'hello' })
  hub.handle(a, { t: 'create', name: 'Coveira', classe: 'mago', look: 'violeta' })
  hub.handle(a, { t: 'tutorial', step: 'skip' })
  store.grantOnce(a.pid!, 'teste:nivel', (c) => {
    const base = newCharacter(c.name, c.classe, c.look, 14)
    Object.assign(c, { level: 14, hpMax: base.hpMax, mpMax: base.mpMax, atk: base.atk, learned: ['tempestade', 'barreira', 'lanca_gelo'], prepared: ['tempestade', 'lanca_gelo'] })
    c.regions.push('trilha', 'charco', 'ninho', 'coracao')
  })
  hub.handle(a, { t: 'hunt', region: 'coracao', party: 'solo' })
  hub.handle(a, { t: 'act', a: { type: 'tombMark', x: 3, y: 3 } })
  assert.ok(a.errors.length, 'intenção de chefe recusada para humanos')
  // a primeira vitória só conta jogada à mão: o teste joga pelo herói com o plano da própria IA, mandando cada passo
  const room = [...hub.rooms.values()].find((r) => r.hostId === a.pid)!
  for (let guard = 0; room.battle.status === 'active' && guard < 4000; guard++) {
    const b = room.battle
    const u = current(b)
    if (u && u.owner === a.pid) {
      for (const st of planHero(b, u).steps) { hub.handle(a, { t: 'act', a: st }); if (b.status !== 'active' || current(b)?.id !== u.id) break }
      if (b.status === 'active' && current(b)?.id === u.id) hub.handle(a, { t: 'act', a: { type: 'end' } })
    }
    await sleep(2)
  }
  assert.equal(room.battle.status, 'victory')
  await until(() => !!a.char?.regions.includes('lapides'))
  assert.ok(a.char!.regions.includes('bosque') && a.char!.regions.includes('lapides'))
  assert.ok(store.loadCharacter(a.pid!)!.regions.includes('lapides'), 'salvo no banco')
})

test('IA: o curandeiro inimigo não mira a casa que acabou de deixar; o assassino não troca de marca a cada turno', () => {
  // cultista ferida e sozinha: cura a si mesma sem andar (antes andava e mirava a casa vazia)
  const h = heroUnit('h', hero('paladino', 14), 3, 7)
  const cult = enemyUnit('c', ENEMIES.cultista_veu, 3, 2, 1, 1, { level: 14 })
  cult.hp = Math.round(cult.hpMax * 0.3)
  const b = createBattle('t', 'caca', [h], [cult], 'capela')
  const plan = planFor(b, cult)
  const heal = plan.steps.find((s) => s.type === 'cast')
  assert.ok(heal && heal.type === 'cast' && heal.spell === 'prece_sombria', 'cura: ' + plan.reason)
  assert.ok(!plan.steps.some((s) => s.type === 'move'), 'cura a si mesma parada: ' + JSON.stringify(plan.steps))
  assert.ok(heal.type === 'cast' && heal.x === cult.x && heal.y === cult.y)
  // assassino com um alvo já marcado ao alcance do passo: vai nele, não marca outro
  const as = heroUnit('a', hero('assassino', 17), 3, 7)
  const e1 = enemyUnit('e1', ENEMIES.ossomante, 3, 4, 1, 1, { level: 17 })
  const e2 = enemyUnit('e2', ENEMIES.ossomante, 6, 1, 1, 1, { level: 17 })
  const ab = createBattle('t', 'caca', [as], [e1, e2], 'capela')
  e1.marked = 2
  const pa = planHero(ab, ab.units.find((u) => u.kind === 'hero')!)
  assert.ok(!pa.steps.some((s) => s.type === 'cast' && s.spell === 'marca_sombria'), 'não marca de novo: ' + pa.reason)
})
