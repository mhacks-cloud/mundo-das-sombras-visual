// Testes do motor: heróis por conta, vila (loja/equipamento), caças por região, recompensas únicas,
// mecânicas das regiões, patrulha, saves antigos e sala cooperativa.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hub, type Conn, type RoomState, type HeroCard } from '../shared/hub.ts'
import { openStore } from '../server/db.ts'
import { current, evaluate, unitAt, reachable, destinations, createBattle, heroUnit, enemyUnit, liaUnit, applyTelegraph, applyCast, applyCharge, advance, effMov, encounterFor, previewDamage, damageOf } from '../shared/rules.ts'
import { planHero, planEnemy } from '../shared/ai.ts'
import { ENEMIES, ITEMS, REGIONS, REGION_ORDER, regionDrops, demoCharacter, effectiveStats, type Character } from '../shared/data.ts'
import { MAPS, lineOfSight, standable } from '../shared/maps.ts'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const seeded = (seed = 7) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647) }

type Client = Conn & { room?: RoomState; char?: Character; token?: string; heroes: HeroCard[]; village?: any; trade?: any; report?: any; errors: string[]; msgs: any[] }
function client(hub: Hub): Client {
  const c: Client = {
    errors: [], msgs: [], heroes: [],
    send(m: any) {
      const msg = JSON.parse(JSON.stringify(m))
      c.msgs.push(msg)
      if (msg.t === 'room') { c.room = msg.room; c.village = undefined }
      if (msg.t === 'welcome') { c.token = msg.token; c.heroes = msg.heroes }
      if (msg.t === 'heroes') c.heroes = msg.heroes
      if (msg.t === 'char') c.char = msg.character
      if (msg.t === 'village') { c.village = msg; c.room = undefined }
      if (msg.t === 'trade') c.trade = msg
      if (msg.t === 'report') c.report = msg
      if (msg.t === 'error') c.errors.push(msg.msg)
    },
  }
  hub.connect(c)
  return c
}
function enter(hub: Hub, token?: string, pick = 0, room?: string) {
  const c = client(hub)
  hub.handle(c, { t: 'hello', token })
  // conta vazia: os testes antigos partem de um herói que já existia (o Zarathos de demonstração, tutorial concluído)
  if (!c.heroes.length) {
    ;(hub as any).store.createHero(c.accountId, demoCharacter())
    hub.handle(c, { t: 'hello', token: c.token })
  }
  hub.handle(c, { t: 'select', hero: c.heroes[pick].id, room })
  return c
}

async function until(fn: () => boolean, ms = 4000) {
  const t0 = Date.now()
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timeout'); await sleep(5) }
}

// joga os turnos do herói do jogador com as mesmas regras da patrulha até o fim da batalha
async function playManual(hub: Hub, c: Client) {
  for (let i = 0; i < 120 && c.room && c.room.battle.status === 'active'; i++) {
    await until(() => c.room!.battle.status !== 'active' || current(c.room!.battle)?.owner === c.pid)
    if (c.room!.battle.status !== 'active') break
    const b = c.room!.battle
    const plan = planHero(b, current(b)!)
    for (const s of plan.steps) hub.handle(c, { t: 'act', a: s })
    await sleep(5)
  }
}

test('herói existente, vila, Cripta, recompensa única, grimório, patrulha e cooperativo', async () => {
  const store = openStore(':memory:')
  const hub = new Hub(store, { coop: true, delay: () => 1, rand: seeded() })

  // 1) conta nova: lista com o Zarathos; escolher leva à vila (sem batalha em andamento)
  const a = enter(hub)
  assert.equal(a.heroes.length, 1)
  assert.equal(a.heroes[0].name, 'Zarathos')
  assert.equal(a.heroes[0].level, 10)
  assert.equal(a.village.at, 'spawn')
  assert.deepEqual(a.char!.regions, ['cripta'])
  hub.handle(a, { t: 'hunt', region: 'bosque' })
  assert.match(a.errors.at(-1)!, /não descoberta/)

  // 2) Cripta com a Lia (herói antigo já a tinha): turno do Zarathos, esqueletos como na arte
  hub.handle(a, { t: 'hunt', region: 'cripta', party: 'lia' })
  const r = a.room!
  assert.equal(r.kind, 'solo')
  assert.equal(r.battle.map, 'cripta')
  const b = r.battle
  assert.equal(current(b)!.name, 'Zarathos')
  assert.deepEqual([current(b)!.x, current(b)!.y], [3, 7])
  assert.ok(unitAt(b, 3, 2) && unitAt(b, 5, 2), 'dois esqueletos na posição da arte')
  assert.equal(r.chat.at(-1)!.text, 'segura a ponte!')
  const ev = evaluate(b, current(b)!, 'tempestade', 4, 2)
  assert.ok(ev.ok, 'Tempestade alcança os dois esqueletos no primeiro turno')
  assert.equal(ev.targets.length, 2)
  // a prévia de dano usa a mesma conta da batalha
  const dmgPreview = previewDamage(b, current(b)!, 'tempestade', ev.targets[0])
  hub.handle(a, { t: 'act', a: { type: 'cast', spell: 'tempestade', x: 4, y: 2 } })
  const after1 = a.room!.battle
  assert.equal(after1.units.find((u) => u.owner === a.pid)!.mp, 36 - 12)
  assert.ok(after1.units.filter((u) => u.team === 'enemy').every((u) => u.hp === 34 - dmgPreview))
  await playManual(hub, a)
  assert.equal(a.room!.battle.status, 'victory')
  const rw = a.room!.result!.rewards[a.pid!]
  assert.ok(rw.first)
  assert.equal(rw.items.cajado_sino, 1)
  assert.deepEqual(rw.learned, ['lanca_gelo'])
  assert.ok(a.char!.regions.includes('cripta_patrulha'))
  assert.ok(a.char!.regions.includes('trilha'), 'primeira vitória revela a Trilha das Raízes (Bosque do Breu)')
  assert.ok(!a.char!.regions.includes('bosque'), 'a Clareira das Teias fica para depois do Coração do Breu')
  assert.ok(a.room!.result!.story)
  const xpAfter = a.char!.xp + a.char!.level * 1000

  // 3) recarregar: volta ao resultado (escolha do sino pendente), sem recompensa duplicada
  hub.disconnect(a)
  const a2 = enter(hub, a.token)
  assert.equal(a2.pid, a.pid)
  assert.equal(a2.room!.result!.status, 'victory')
  assert.equal(a2.char!.xp + a2.char!.level * 1000, xpAfter)
  assert.equal(store.grantOnce(a.pid!, 'first_win:cripta', () => {}), false)
  hub.handle(a2, { t: 'story', choice: 'silenciar' })
  assert.equal(store.loadCampaign(a.pid!).choices.sino, 'silenciar')
  hub.handle(a2, { t: 'report' })
  assert.equal(a2.report.result.rewards[a.pid!].items.cajado_sino, 1, 'o resultado registrado pode ser reaberto')

  // 4) voltar à vila: aparece dentro do portão
  hub.handle(a2, { t: 'leave' })
  assert.equal(a2.village.at, 'gate')
  // equipar o cajado muda o ataque usado no combate; a peça trocada volta para a mochila
  hub.handle(a2, { t: 'equip', item: 'cajado_sino' })
  assert.equal(a2.char!.equipment.arma, 'cajado_sino')
  assert.equal(a2.char!.inventory.cajado_aprendiz, 1)
  hub.handle(a2, { t: 'prepare', spells: ['tempestade', 'lanca_gelo'] })
  assert.deepEqual(a2.char!.prepared, ['tempestade', 'lanca_gelo'])
  hub.handle(a2, { t: 'hunt', region: 'cripta' })
  const hero = a2.room!.battle.units.find((u) => u.owner === a2.pid)!
  assert.equal(hero.atk, 14 + 6)
  assert.deepEqual(hero.spells, ['tempestade', 'lanca_gelo'])
  {
    const bb = a2.room!.battle
    const me0 = bb.units.find((u) => u.owner === a2.pid)!
    const foes = bb.units.filter((u) => u.team === 'enemy' && u.hp > 0)
    let spot: [number, number] | null = null
    let target = foes[0]
    for (const n of destinations(reachable(bb, me0))) {
      const f = foes.find((e) => Math.abs(e.x - n.x) + Math.abs(e.y - n.y) <= 5)
      if (f) { spot = [n.x, n.y]; target = f; break }
    }
    assert.ok(spot, 'há casa para mirar a lança')
    if (spot![0] !== me0.x || spot![1] !== me0.y) hub.handle(a2, { t: 'act', a: { type: 'move', x: spot![0], y: spot![1] } })
    hub.handle(a2, { t: 'act', a: { type: 'cast', spell: 'lanca_gelo', x: target.x, y: target.y } })
  }
  const castMsg = a2.msgs.filter((m) => m.t === 'room').at(-1)
  assert.ok(castMsg.events.some((e: any) => e.k === 'cast' && e.spell === 'lanca_gelo' && e.hits[0].frozen), 'lança congela')
  // não dá para sair no meio da batalha sem recuar
  hub.handle(a2, { t: 'leave' })
  assert.match(a2.errors.at(-1)!, /Recuar/)

  // 5) patrulha: joga sozinha, assumir um turno, devolver e encerrar → volta à vila com o resumo
  hub.handle(a2, { t: 'patrol', cmd: 'start' })
  await until(() => (a2.room?.patrol.summary?.wins ?? 0) >= 1, 8000)
  hub.handle(a2, { t: 'patrol', cmd: 'takeover' })
  await until(() => a2.room!.patrol.takeover === 'manual' && current(a2.room!.battle)?.owner === a2.pid && a2.room!.battle.status === 'active', 8000)
  const pb = a2.room!.battle
  for (const s of planHero(pb, current(pb)!).steps) hub.handle(a2, { t: 'act', a: s })
  assert.equal(a2.errors.filter((e) => e.includes('patrulha')).length, 0)
  hub.handle(a2, { t: 'patrol', cmd: 'resume' })
  hub.handle(a2, { t: 'patrol', cmd: 'stopAfter' })
  await until(() => !!a2.village, 10000)
  assert.equal(a2.village.at, 'gate')
  assert.ok(a2.village.patrol.wins >= 1)
  const gold1 = a2.char!.gold
  hub.handle(a2, { t: 'report' })
  assert.equal(a2.report.patrol.wins, a2.village.patrol.wins, 'resumo da patrulha fica registrado')
  assert.equal(a2.char!.gold, gold1, 'reabrir o resumo não concede nada de novo')

  // 6) cooperativo: anfitrião cria da vila, convidado entra com a própria ficha, chat, marcação e reconexão
  hub.handle(a2, { t: 'coop', cmd: 'create', region: 'cripta' })
  const code = a2.room!.code!
  assert.match(code, /^[A-Z0-9]{6}$/)
  // convidado de conta nova: cria o herói pelo convite e já cai na sala
  const g = client(hub)
  hub.handle(g, { t: 'hello', room: code })
  assert.equal(g.heroes.length, 0)
  hub.handle(g, { t: 'create', name: 'Brisa', classe: 'mago', look: 'azul' })
  assert.equal(g.room!.id, a2.room!.id)
  assert.ok(g.room!.battle.units.some((u) => u.owner === g.pid), 'convidado ocupa a vaga da Lia')
  assert.ok(!g.room!.battle.units.some((u) => u.id === 'lia'))
  hub.handle(g, { t: 'chat', text: 'oi, segura a ponte!' })
  assert.equal(a2.room!.chat.at(-1)!.text, 'oi, segura a ponte!')
  hub.handle(g, { t: 'mark', x: 4, y: 3 })
  assert.equal(a2.room!.marks.at(-1)!.name, g.char!.name)
  hub.handle(a2, { t: 'coop', cmd: 'start' })
  assert.match(a2.errors.at(-1)!, /Pronto/, 'só começa com todos prontos')
  hub.handle(g, { t: 'coop', cmd: 'ready' })
  hub.handle(a2, { t: 'coop', cmd: 'start' })
  assert.equal(a2.room!.battle.status, 'active')
  assert.equal(current(a2.room!.battle)!.owner, a2.pid)
  const hb = a2.room!.battle
  for (const s of planHero(hb, current(hb)!).steps) hub.handle(a2, { t: 'act', a: s })
  assert.deepEqual(JSON.stringify(g.room!.battle), JSON.stringify(a2.room!.battle))
  if (current(g.room!.battle)?.owner !== g.pid) {
    hub.handle(g, { t: 'act', a: { type: 'end' } })
    assert.match(g.errors.at(-1)!, /turno/)
  }
  hub.disconnect(g)
  const g2 = enter(hub, g.token)
  assert.equal(g2.heroes[0].battle?.region, 'cripta', 'card mostra a batalha em andamento')
  assert.equal(g2.room!.id, a2.room!.id)
  assert.deepEqual(JSON.stringify(g2.room!.battle), JSON.stringify(a2.room!.battle))
  hub.disconnect(a2); hub.disconnect(g2)
})

test('dois heróis na mesma conta: ouro, mochila e progresso ficam com o herói certo', () => {
  const hub = new Hub(openStore(':memory:'), { coop: false, delay: () => 1, rand: seeded(3) })
  const a = enter(hub)
  const z = a.heroes[0]
  hub.handle(a, { t: 'create', name: 'Ilka', classe: 'mago', look: 'verde' })
  assert.equal(a.heroes.length, 2)
  hub.handle(a, { t: 'create', name: 'Bruno', classe: 'guerreiro' as any, look: 'azul' })
  assert.match(a.errors.at(-1)!, /Classe/, 'só classes com combate implementado')
  const ilka = a.heroes.find((h) => h.name === 'Ilka')!
  assert.equal(ilka.level, 1)

  // Ilka compra duas poções; o ouro e a mochila do Zarathos não mudam
  hub.handle(a, { t: 'select', hero: ilka.id })
  assert.equal(a.char!.name, 'Ilka')
  const g0 = a.char!.gold
  hub.handle(a, { t: 'buy', item: 'pocao_vida', qty: 2 })
  assert.equal(a.char!.gold, g0 - 2 * ITEMS.pocao_vida.price)
  assert.equal(a.trade.have, 4)
  // vender só o que está na mochila: o cajado equipado não está à venda
  hub.handle(a, { t: 'sell', item: 'cajado_aprendiz', qty: 1 })
  assert.match(a.errors.at(-1)!, /mochila/)
  hub.handle(a, { t: 'buy', item: 'cajado_sino', qty: 1 })
  assert.match(a.errors.at(-1)!, /não vende/)

  // primeiro encontro adequado ao nível: esqueletos rachados
  hub.handle(a, { t: 'hunt', region: 'cripta' })
  const foes = a.room!.battle.units.filter((u) => u.team === 'enemy')
  assert.ok(foes.every((f) => f.hpMax < ENEMIES.esqueleto.hp), 'nível 1 enfrenta esqueletos mais fracos')
  hub.handle(a, { t: 'retreat' })
  assert.equal(a.room!.result!.retreat, true)
  hub.handle(a, { t: 'leave' })
  assert.equal(a.village.at, 'gate')

  hub.handle(a, { t: 'switch' })
  assert.equal(a.heroes.find((h) => h.id === ilka.id)!.gold, g0 - 40)
  hub.handle(a, { t: 'select', hero: z.id })
  assert.equal(a.char!.name, 'Zarathos')
  assert.equal(a.char!.gold, 120)
  assert.equal(a.char!.inventory.pocao_vida, 1)
  assert.deepEqual(a.char!.regions, ['cripta'])
})

test('regiões: o quadro de caças e as recompensas usam as mesmas tabelas', () => {
  for (const r of REGION_ORDER) {
    const def = REGIONS[r]
    for (const id of def.creatures) assert.ok(ENEMIES[id], `${id} existe`)
    for (const d of regionDrops(r)) assert.ok(ITEMS[d.item], `${d.item} existe`)
    for (const id of Object.keys(def.firstClear.items)) assert.ok(ITEMS[id])
    const enc = encounterFor(r, seeded(11), { first: false, level: 20 })
    const ids = new Set(enc.enemies.map((u) => u.enemy))
    for (const id of ids) assert.ok(def.creatures.includes(id!), `${id} sai das criaturas listadas em ${r}`)
    for (const u of enc.enemies) assert.ok(standable(MAPS[def.map], u.x, u.y), `${u.name} em casa livre`)
  }
  assert.ok(regionDrops('bosque').some((d) => d.item === 'botas_batedor' && d.from === 'Aranha-Mãe'))
  assert.ok(regionDrops('mina').some((d) => d.item === 'couraca_escoria'))
  assert.ok(regionDrops('ruinas').some((d) => d.item === 'anel_vigilia'))
})

test('Bosque: Aranha-Mãe pode derrubar as Botas do Batedor e elas reduzem a teia', async () => {
  const store = openStore(':memory:')
  // rand sempre 0: todo drop com chance acontece
  const hub = new Hub(store, { coop: false, delay: () => 1, rand: () => 0 })
  const a = enter(hub)
  // libera o Bosque como se a Cripta já tivesse sido vencida
  store.grantOnce(a.pid!, 'teste', (c) => { c.regions.push('cripta_patrulha', 'bosque'); c.level = 13; c.atk = 17; c.hpMax = 64; c.mpMax = 42 })
  hub.handle(a, { t: 'hunt', region: 'bosque', party: 'lia' })
  const b = a.room!.battle
  assert.equal(b.map, 'bosque')
  assert.ok(b.units.some((u) => u.enemy === 'aranha_mae'))
  assert.ok(b.units.filter((u) => u.enemy === 'lobo').length >= 2)
  // vence jogando com a lógica da patrulha
  hub.handle(a, { t: 'patrol', cmd: 'start' })
  assert.match(a.errors.at(-1)!, /Vença/)
  await playManual(hub, a)
  assert.equal(a.room!.battle.status, 'victory')
  const rw = a.room!.result!.rewards[a.pid!]
  assert.equal(rw.items.botas_batedor, 1, 'botas caem da Aranha-Mãe')
  assert.ok(rw.regions.includes('mina'), 'primeira vitória no Bosque revela a Mina')
  assert.ok(a.char!.inventory.botas_batedor >= 1)

  // teia: -2 de movimento sem as botas, -1 com elas
  const ch = demoCharacter()
  const plain = heroUnit('x', ch, 3, 7)
  plain.slowed = true
  assert.equal(effMov(plain), 1)
  const shod = heroUnit('y', { ...ch, equipment: { ...ch.equipment, botas: 'botas_batedor' } }, 3, 7)
  shod.slowed = true
  assert.equal(effMov(shod), 2)
})

test('Mina: golem marca a linha, investe no turno seguinte; Lança de Gelo cancela', () => {
  const ch = { ...demoCharacter(), prepared: ['tempestade', 'lanca_gelo'] as any, learned: ['tempestade', 'barreira', 'lanca_gelo'] as any }
  const hero = heroUnit('p', ch, 3, 6)
  const golem = enemyUnit('e1', ENEMIES.golem, 3, 1)
  const b = createBattle('t#1', 'caca', [hero, liaUnit(6, 6)], [golem], 'mina')
  // trilho da coluna 3 é um corredor livre até o herói
  const plan = planEnemy(b, golem)
  assert.equal(plan.steps.at(-1)!.type, 'telegraph')
  const st = plan.steps.at(-1) as { dx: number; dy: number }
  applyTelegraph(b, golem, st.dx, st.dy)
  assert.ok(golem.charge!.some(([x, y]) => x === 3 && y === 6), 'linha passa pelo herói')
  // a patrulha do herói congela o golem que marcou a investida
  b.acted = false; b.moved = false
  const hp = planHero(b, hero)
  const cast = hp.steps.find((s) => s.type === 'cast') as any
  assert.equal(cast.spell, 'lanca_gelo')
  applyCast(b, hero, 'lanca_gelo', golem.x, golem.y)
  assert.equal(golem.charge, null, 'congelar cancela a investida')
  // sem congelar: investida acerta quem ficou na linha
  const b2 = createBattle('t#2', 'caca', [heroUnit('p', ch, 3, 6)], [enemyUnit('e1', ENEMIES.golem, 3, 1)], 'mina')
  const g2 = b2.units[1]
  applyTelegraph(b2, g2, 0, 1)
  const evs = applyCharge(b2, g2)
  const hit = (evs[0] as any).hits[0]
  assert.equal(hit.u, 'h:p')
  assert.equal(hit.dmg, damageOf(Math.round(g2.atk * 1.4), 'pancada', b2.units[0].def))
  assert.deepEqual([g2.x, g2.y], [3, 5], 'golem para colado no herói')
  // morcego voa por cima dos vagonetes
  const bat = enemyUnit('e2', ENEMIES.morcego, 2, 0)
  const b3 = createBattle('t#3', 'caca', [heroUnit('p', ch, 0, 7)], [bat], 'mina')
  assert.equal(MAPS.mina.rows[1][2], 'C')
  const reach = reachable(b3, bat)
  assert.ok(reach.has('2,2'), 'morcego atravessa o vagonete em (2,1)')
})

test('Ruínas: pilares bloqueiam a linha de visão; sentinela protege o arqueiro', () => {
  const m = MAPS.ruinas
  assert.equal(lineOfSight(m, 3, 6, 3, 0), false, 'pilar (3,3) bloqueia a coluna 3')
  assert.equal(lineOfSight(m, 5, 6, 5, 0), true)
  const ch = demoCharacter()
  const hero = heroUnit('p', ch, 3, 5)
  const archer = enemyUnit('e1', ENEMIES.arqueiro, 3, 1)
  const b = createBattle('t#1', 'caca', [hero], [archer], 'ruinas')
  const ev = evaluate(b, hero, 'dardo', 3, 1)
  assert.equal(ev.ok, false)
  assert.match(ev.reason!, /pilar/)
  // contornando pelo lado: linha livre
  hero.x = 6; hero.y = 2
  assert.equal(evaluate(b, hero, 'dardo', 3, 1).ok, true)
  // arqueiro colado na sentinela: metade do dano, e a prévia mostra isso
  const full = previewDamage(b, hero, 'dardo', archer)
  const sent = enemyUnit('e2', ENEMIES.sentinela, 4, 1)
  b.units.push(sent); b.order.push(sent.id)
  const half = previewDamage(b, hero, 'dardo', archer)
  assert.equal(half, Math.max(1, Math.round(full * 0.5)))
  // anel da vigília: mana no primeiro acerto do encontro, só uma vez
  const ringed = heroUnit('r', { ...ch, equipment: { ...ch.equipment, acessorio: 'anel_vigilia' } }, 5, 5)
  assert.equal(effectiveStats({ ...ch, equipment: { ...ch.equipment, acessorio: 'anel_vigilia' } }).ringMana, 8)
  const b4 = createBattle('t#4', 'caca', [ringed], [enemyUnit('e1', ENEMIES.arqueiro, 5, 2), enemyUnit('e2', ENEMIES.arqueiro, 6, 2)], 'ruinas')
  ringed.mp = 10
  const e1 = applyCast(b4, ringed, 'dardo', 5, 2)[0] as any
  assert.equal(e1.mana, 8)
  assert.equal(ringed.mp, 18)
  advance(b4); b4.turn = 0; b4.acted = false
  const e2 = applyCast(b4, ringed, 'dardo', 6, 2)[0] as any
  assert.equal(e2.mana, undefined)
})

test('save antigo: o Zarathos de antes aparece na lista com nível, itens e o Bosque revelado', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mds-'))
  const file = join(dir, 'antigo.sqlite')
  // esquema da versão anterior (sem contas, sem aparência, só arma e armadura)
  const db = new DatabaseSync(file)
  db.exec(`
    CREATE TABLE players (id TEXT PRIMARY KEY, token TEXT NOT NULL UNIQUE, room_id TEXT, created_at INTEGER NOT NULL);
    CREATE TABLE characters (player_id TEXT PRIMARY KEY REFERENCES players(id), name TEXT NOT NULL, classe TEXT NOT NULL,
      level INTEGER NOT NULL, xp INTEGER NOT NULL, gold INTEGER NOT NULL, hp_max INTEGER NOT NULL, mp_max INTEGER NOT NULL,
      atk INTEGER NOT NULL, def INTEGER NOT NULL, mov INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE equipment (player_id TEXT NOT NULL, slot TEXT NOT NULL, item_id TEXT NOT NULL, PRIMARY KEY (player_id, slot));
    CREATE TABLE inventory (player_id TEXT NOT NULL, item_id TEXT NOT NULL, qty INTEGER NOT NULL, PRIMARY KEY (player_id, item_id));
    CREATE TABLE spells (player_id TEXT NOT NULL, spell_id TEXT NOT NULL, prepared_slot INTEGER, learned_order INTEGER NOT NULL, PRIMARY KEY (player_id, spell_id));
    CREATE TABLE regions (player_id TEXT NOT NULL, region_id TEXT NOT NULL, unlocked_at INTEGER NOT NULL, PRIMARY KEY (player_id, region_id));
    CREATE TABLE reward_claims (player_id TEXT NOT NULL, reward_key TEXT NOT NULL, claimed_at INTEGER NOT NULL, PRIMARY KEY (player_id, reward_key));
    INSERT INTO players VALUES ('old-1', 'token-antigo-0123456789', NULL, 1);
    INSERT INTO characters VALUES ('old-1', 'Zarathos', 'mago', 11, 40, 186, 56, 38, 15, 2, 3, 1);
    INSERT INTO equipment VALUES ('old-1', 'arma', 'cajado_sino'), ('old-1', 'armadura', 'tunica_arcana');
    INSERT INTO inventory VALUES ('old-1', 'cajado_aprendiz', 1), ('old-1', 'costela_antiga', 3);
    INSERT INTO spells VALUES ('old-1', 'tempestade', 0, 0), ('old-1', 'barreira', NULL, 1), ('old-1', 'lanca_gelo', 1, 2);
    INSERT INTO regions VALUES ('old-1', 'cripta', 1), ('old-1', 'cripta_patrulha', 2);
    INSERT INTO reward_claims VALUES ('old-1', 'first_win:cripta', 2);
  `)
  db.close()
  const hub = new Hub(openStore(file), { coop: false, delay: () => 1 })
  const a = enter(hub, 'token-antigo-0123456789')
  assert.equal(a.heroes.length, 1, 'não cria outro Zarathos de demonstração')
  assert.equal(a.pid, 'old-1')
  assert.equal(a.char!.level, 11)
  assert.equal(a.char!.gold, 186)
  assert.equal(a.char!.equipment.arma, 'cajado_sino')
  assert.equal(a.char!.equipment.botas, null)
  assert.equal(a.char!.inventory.costela_antiga, 3)
  assert.deepEqual(a.char!.prepared, ['tempestade', 'lanca_gelo'])
  assert.ok(a.char!.regions.includes('bosque'), 'vitória da versão anterior revela o Bosque')
  for (const r of ['trilha', 'charco', 'ninho', 'coracao']) assert.ok(a.char!.regions.includes(r), 'save antigo ganha as arenas novas do Breu: ' + r)
  assert.equal(a.char!.tutorial ?? null, null, 'save antigo não passa pelo tutorial')
  assert.equal(a.village.at, 'spawn', 'entra direto na vila')
  assert.ok(a.char!.regions.includes('cripta_patrulha'), 'mantém a patrulha da Cripta')
  hub.handle(a, { t: 'hunt', region: 'bosque' })
  assert.equal(a.room!.battle.map, 'bosque')
  hub.handle(a, { t: 'patrol', cmd: 'start' })
  assert.equal(a.room!.patrol.on, false, 'Bosque ainda não vencido: sem patrulha')
  a.errors.length = 0
  hub.handle(a, { t: 'retreat' })
  hub.handle(a, { t: 'leave' })
  hub.handle(a, { t: 'hunt', region: 'cripta' })
  hub.handle(a, { t: 'patrol', cmd: 'start' })
  assert.equal(a.room!.patrol.on, true, 'patrulha da Cripta continua liberada')
  hub.handle(a, { t: 'patrol', cmd: 'stopAfter' })
  await until(() => !!a.village, 8000)
  assert.deepEqual(a.errors, [])
})

test('cooperativo: quem recarrega a página não perde a vez; ausente de verdade é coberto pela IA', async () => {
  const store = openStore(':memory:')
  // a espera de 5 s por um jogador ausente vira 80 ms; o resto é imediato
  const hub = new Hub(store, { coop: true, delay: (ms) => (ms >= 5000 ? 80 : 1) })
  const a = enter(hub)
  hub.handle(a, { t: 'coop', cmd: 'create', region: 'cripta' })
  const g = enter(hub, undefined, 0, a.room!.code!)
  hub.handle(g, { t: 'coop', cmd: 'ready' })
  hub.handle(a, { t: 'coop', cmd: 'start' })
  assert.equal(current(a.room!.battle)!.owner, a.pid)
  const before = JSON.stringify(a.room!.battle)

  // recarga rápida do anfitrião: volta antes da espera acabar
  hub.disconnect(a)
  const a2 = enter(hub, a.token)
  await sleep(200)
  assert.equal(current(g.room!.battle)!.owner, a.pid, 'a vez continua com o anfitrião')
  assert.equal(JSON.stringify(g.room!.battle), before)
  assert.equal(a2.room!.id, g.room!.id)

  // ausência real: a IA joga por ele e avisa na sala
  hub.disconnect(a2)
  await until(() => current(g.room!.battle)?.owner !== a.pid, 2000)
  assert.ok(g.room!.chat.some((m) => m.who === 'Sala' && m.text.includes('ausente')))
  hub.disconnect(g)
})

test('primeiro acesso: criar herói → vila com a Lia → portão → primeira caça → Odete, salvo por herói', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'mds-'))
  const file = join(dir, 'novo.sqlite')
  let hub = new Hub(openStore(file), { coop: false, delay: () => 1, rand: seeded(11) })
  const a = client(hub)
  hub.handle(a, { t: 'hello' })
  assert.equal(a.heroes.length, 0, 'conta vazia não ganha herói de demonstração')
  hub.handle(a, { t: 'create', name: 'Nara', classe: 'mago', look: 'verde' })
  assert.equal(a.heroes.length, 1)
  assert.ok(a.pid, '“Começar aventura” já seleciona o herói')
  assert.equal(a.village.at, 'spawn', 'herói novo nasce na praça')
  assert.equal(a.char!.tutorial, 'portao')
  assert.equal(a.heroes[0].tutorial, 'portao')

  // passos só andam para a frente
  hub.handle(a, { t: 'tutorial', step: 'fim' })
  assert.equal(a.char!.tutorial, 'portao', 'não pula a caça pela mensagem de fim')
  hub.handle(a, { t: 'tutorial', step: 'caca' })
  assert.equal(a.char!.tutorial, 'caca')

  // primeira caça: Cripta, manual, sozinho (a Lia fica na praça); recarregar no meio retoma a luta
  hub.handle(a, { t: 'hunt', region: 'cripta', party: 'lia' })
  assert.equal(a.room!.patrol.on, false)
  assert.ok(!a.room!.battle.units.some((u) => u.id === 'lia'), 'o tutorial é sempre solo')
  assert.equal(a.room!.battle.units.filter((u) => u.team === 'ally').length, 1)
  const token = a.token!
  const b1 = client(hub)
  hub.handle(b1, { t: 'hello', token })
  assert.ok(b1.heroes[0].battle, 'lista mostra a batalha em andamento para retomar')
  hub.handle(b1, { t: 'select', hero: b1.heroes[0].id })
  assert.equal(b1.room!.battle.status, 'active', 'retoma a luta do tutorial')

  // derrota: “Tentar novamente” vem com esqueletos mais fracos
  const hp0 = b1.room!.battle.units.filter((u) => u.team === 'enemy').reduce((n, u) => n + u.hpMax, 0)
  hub.handle(b1, { t: 'retreat' })
  await until(() => !!b1.room!.result)
  hub.handle(b1, { t: 'next' })
  const hp1 = b1.room!.battle.units.filter((u) => u.team === 'enemy').reduce((n, u) => n + u.hpMax, 0)
  assert.ok(hp1 < hp0, `nova tentativa mais fácil (${hp1} < ${hp0})`)
  assert.equal(b1.char!.tutorial, 'caca')

  await playManual(hub, b1)
  assert.equal(b1.room!.battle.status, 'victory', 'herói nível 1 vence a primeira caça')
  const res = b1.room!.result!
  assert.equal(res.story, false, 'sem escolha do sino no meio do tutorial')
  const rw = res.rewards[b1.pid!]
  assert.ok(rw.first && rw.gold > 0 && rw.xp > 0, 'mostra ouro e XP ganhos')
  assert.equal(b1.char!.tutorial, 'odete')
  const gold = b1.char!.gold
  assert.ok(rw.gold >= 20, `o ouro da primeira caça compra uma poção (${rw.gold})`)

  // fecha o jogo antes de visitar a Odete: ao voltar, entra na vila com a Odete como próximo passo
  hub = new Hub(openStore(file), { coop: false, delay: () => 1, rand: seeded(11) })
  const c2 = enter(hub, token)
  assert.equal(c2.village.at, 'spawn')
  assert.equal(c2.char!.tutorial, 'odete')
  assert.equal(c2.char!.gold, gold, 'nada concedido de novo')
  assert.ok(c2.char!.regions.includes('cripta_patrulha'), 'patrulha liberada para depois')

  // repetir a Cripta não paga a primeira vitória outra vez
  hub.handle(c2, { t: 'hunt', region: 'cripta' })
  await playManual(hub, c2)
  assert.equal(c2.room!.result!.rewards[c2.pid!].first, false, 'recompensa da primeira vitória só uma vez')
  hub.handle(c2, { t: 'leave' })

  hub.handle(c2, { t: 'buy', item: 'pocao_vida', qty: 1 })
  hub.handle(c2, { t: 'tutorial', step: 'fim' })
  assert.equal(c2.char!.tutorial ?? null, null, 'visita à banca conclui o tutorial')
  assert.deepEqual(c2.errors, [])
})

test('pular tutorial e herói antigo da mesma conta continua igual', () => {
  const hub = new Hub(openStore(':memory:'), { coop: false, delay: () => 1, rand: seeded(5) })
  const a = enter(hub) // Zarathos de demonstração: tutorial concluído
  assert.equal(a.char!.tutorial ?? null, null)
  hub.handle(a, { t: 'create', name: 'Ivo', classe: 'mago', look: 'azul' })
  assert.equal(a.char!.name, 'Ivo')
  assert.equal(a.char!.tutorial, 'portao')
  hub.handle(a, { t: 'tutorial', step: 'skip' })
  assert.equal(a.char!.tutorial ?? null, null)
  hub.handle(a, { t: 'select', hero: a.heroes.find((h) => h.name === 'Zarathos')!.id })
  assert.equal(a.char!.name, 'Zarathos')
  assert.equal(a.char!.tutorial ?? null, null)
})
