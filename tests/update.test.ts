// Testes da atualização de classes, companhia, pontos/talentos, oficina, capítulo, Fundição e grupo de 4.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Hub, type Conn, type RoomState, type HeroCard } from '../shared/hub.ts'
import { openStore } from '../server/db.ts'
import {
  current, evaluate, createBattle, heroUnit, enemyUnit, liaUnit, applyCast, applyMove, advance, previewDamage, healOf, shieldOf, encounterFor, lineFrom, takenFactor, type Battle,
} from '../shared/rules.ts'
import { planHero, planEnemy } from '../shared/ai.ts'
import {
  CLASSES, CLASS_ORDER, ENEMIES, ITEMS, LIA_PRICE, RECIPES, TALENTS, demoCharacter, newCharacter, effectiveStats, statsWith, attrPointsAt, talentPointsAt,
  type Character, type Classe,
} from '../shared/data.ts'
import { MAPS, forgeSet, leversOf } from '../shared/maps.ts'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const seeded = (seed = 7) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647) }
type Client = Conn & { room?: RoomState; char?: Character; token?: string; heroes: HeroCard[]; village?: any; errors: string[]; msgs: any[] }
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
      if (msg.t === 'error') c.errors.push(msg.msg)
    },
  }
  hub.connect(c)
  return c
}
// conta nova com um herói criado na hora
function fresh(hub: Hub, name: string, classe: Classe, token?: string) {
  const c = client(hub)
  hub.handle(c, { t: 'hello', token })
  hub.handle(c, { t: 'create', name, classe, look: 'violeta' })
  return c
}
function reenter(hub: Hub, token: string) {
  const c = client(hub)
  hub.handle(c, { t: 'hello', token })
  hub.handle(c, { t: 'select', hero: c.heroes[0].id })
  return c
}
async function until(fn: () => boolean, ms = 6000) {
  const t0 = Date.now()
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timeout'); await sleep(4) }
}
async function playManual(hub: Hub, c: Client) {
  for (let i = 0; i < 200 && c.room && c.room.battle.status === 'active'; i++) {
    await until(() => c.room!.battle.status !== 'active' || current(c.room!.battle)?.owner === c.pid)
    if (c.room!.battle.status !== 'active') break
    for (let k = 0; k < 3; k++) {
      const b = c.room!.battle
      const u = current(b)
      if (!u || u.owner !== c.pid || b.status !== 'active') break
      const plan = planHero(b, u)
      for (const s of plan.steps) hub.handle(c, { t: 'act', a: s })
      if (!plan.steps.some((s) => s.type === 'cast' && s.spell === 'passo_agil')) break
    }
    // plano que terminou só com movimento livre: encerra o turno
    const b = c.room!.battle
    if (b.status === 'active' && current(b)?.owner === c.pid && (b.moved || b.dashed)) hub.handle(c, { t: 'act', a: { type: 'end' } })
    await sleep(3)
  }
}
// sobe o herói de teste direto no banco (como se tivesse caçado)
function boost(store: ReturnType<typeof openStore>, pid: string, level: number, extra: (c: Character) => void = () => {}) {
  store.grantOnce(pid, 'teste:' + level + ':' + Math.random(), (c) => {
    const base = newCharacter(c.name, c.classe, c.look, level)
    Object.assign(c, { level, hpMax: base.hpMax, mpMax: base.mpMax, atk: base.atk })
    extra(c)
  })
}

test('quatro classes: criação com equipamento próprio e primeira caça vencida sozinho', async () => {
  for (const classe of CLASS_ORDER) {
    const store = openStore(':memory:')
    const hub = new Hub(store, { coop: false, delay: () => 1, rand: seeded(21) })
    const a = fresh(hub, 'Teste ' + classe, classe)
    const ch = a.char!
    assert.equal(ch.classe, classe)
    assert.equal(ch.equipment.arma, CLASSES[classe].equipment.arma, 'arma inicial da classe')
    assert.ok(ITEMS[ch.equipment.arma!].classes?.includes(classe))
    assert.deepEqual(ch.hired, [], 'herói novo começa sozinho')
    assert.equal(ch.tutorial, 'portao')
    hub.handle(a, { t: 'hunt', region: 'cripta' })
    const b = a.room!.battle
    assert.equal(b.units.filter((u) => u.team === 'ally').length, 1, 'primeira caça é solo')
    assert.equal(current(b)!.basic, CLASSES[classe].basic)
    await playManual(hub, a)
    assert.equal(a.room!.battle.status, 'victory', `${classe} vence a primeira Cripta sozinho`)
    const rw = a.room!.result!.rewards[a.pid!]
    assert.ok(rw.first)
    const sino = Object.keys(rw.items).find((id) => id.endsWith('_sino'))!
    assert.ok(ITEMS[sino].classes?.includes(classe), 'recompensa da Cripta é da classe')
    assert.ok(a.char!.regions.includes('cripta_patrulha'), 'patrulha registrada na hora')
    assert.equal(a.char!.tutorial, 'odete')
    assert.equal(a.char!.chapter?.step, 'sino', 'o sino da vila começa a tocar na volta')
    // a comparação do cajado/espada do sino com a inicial é real: +4 de ataque
    const now = effectiveStats(a.char!)
    const withSino = statsWith(a.char!, { ...a.char!.equipment, arma: sino })
    assert.equal(withSino.atk - now.atk, (ITEMS[sino].atk ?? 0) - (ITEMS[CLASSES[classe].equipment.arma].atk ?? 0))
    if (classe === 'mago') assert.equal(withSino.atk - now.atk, 4, 'Cajado do Sino (+6) contra Cajado de Aprendiz (+2)')
  }
})

test('companhia: contratar a Lia uma vez, levar numa saída e ir sozinho na seguinte', () => {
  const store = openStore(':memory:')
  const hub = new Hub(store, { coop: false, delay: () => 1, rand: seeded(4) })
  const a = fresh(hub, 'Lume', 'clerigo')
  hub.handle(a, { t: 'tutorial', step: 'skip' })
  hub.handle(a, { t: 'hunt', region: 'cripta', party: 'lia' })
  assert.match(a.errors.at(-1)!, /Contrate/)
  hub.handle(a, { t: 'hire', who: 'lia' })
  assert.match(a.errors.at(-1)!, /Ouro insuficiente/, `preço ${LIA_PRICE} acima dos 60 iniciais`)
  store.grantOnce(a.pid!, 'ouro', (c) => { c.gold = LIA_PRICE + 30 })
  hub.handle(a, { t: 'select', hero: a.pid! })
  hub.handle(a, { t: 'hire', who: 'lia' })
  assert.deepEqual(a.char!.hired, ['lia'])
  assert.equal(a.char!.gold, 30)
  hub.handle(a, { t: 'hire', who: 'lia' })
  assert.equal(a.char!.gold, 30, 'contratação não cobra duas vezes')
  hub.handle(a, { t: 'hunt', region: 'cripta', party: 'lia' })
  const lia = a.room!.battle.units.find((u) => u.id === 'lia')!
  assert.ok(lia, 'Lia entra na saída')
  assert.ok(lia.spells.includes('escudo_lia'))
  assert.equal(a.room!.companion, 'lia')
  hub.handle(a, { t: 'retreat' })
  hub.handle(a, { t: 'leave' })
  hub.handle(a, { t: 'hunt', region: 'cripta', party: 'solo' })
  assert.ok(!a.room!.battle.units.some((u) => u.id === 'lia'), 'na seguinte, sozinho')
})

test('pontos e talentos: saves antigos ganham pelo nível, redistribuição não duplica, combate usa o mesmo cálculo', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mds-'))
  const file = join(dir, 'pontos.sqlite')
  let store = openStore(file)
  let hub = new Hub(store, { coop: false, delay: () => 1 })
  const a = client(hub)
  hub.handle(a, { t: 'hello' })
  store.createHero(a.accountId!, { ...demoCharacter(), level: 20, hpMax: 92, mpMax: 56, atk: 24 } as Character)
  hub.handle(a, { t: 'hello', token: a.token })
  hub.handle(a, { t: 'select', hero: a.heroes[0].id })
  assert.equal(attrPointsAt(20), 19)
  assert.equal(talentPointsAt(20), 2)
  assert.deepEqual(a.char!.attrs, { poder: 0, vigor: 0, espirito: 0 }, 'save antigo: pontos livres, nada gasto')
  hub.handle(a, { t: 'attrs', attrs: { poder: 10, vigor: 10, espirito: 0 } })
  assert.match(a.errors.at(-1)!, /19 pontos/)
  const before = effectiveStats(a.char!)
  hub.handle(a, { t: 'attrs', attrs: { poder: 9, vigor: 6, espirito: 4 } })
  const after = effectiveStats(a.char!)
  assert.equal(after.atk - before.atk, 9)
  assert.equal(after.hpMax - before.hpMax, 24)
  assert.equal(after.pot - before.pot, 4)
  hub.handle(a, { t: 'talents', talents: ['mago_tempestade_ampla', 'mago_foco'] })
  assert.deepEqual(a.char!.talents, ['mago_tempestade_ampla', 'mago_foco'])
  hub.handle(a, { t: 'talents', talents: ['mago_tempestade_ampla', 'mago_estilhaco'] })
  assert.match(a.errors.at(-1)!, /faixa/)
  hub.handle(a, { t: 'talents', talents: ['mago_congelar'] })
  assert.match(a.errors.at(-1)!, /nível 30/)
  // recarregar duas vezes: nada muda, nenhum ponto a mais
  for (let i = 0; i < 2; i++) {
    store.db.close()
    store = openStore(file)
    hub = new Hub(store, { coop: false, delay: () => 1 })
    const r = reenter(hub, a.token!)
    assert.deepEqual(r.char!.attrs, { poder: 9, vigor: 6, espirito: 4 })
    assert.deepEqual(r.char!.talents, ['mago_tempestade_ampla', 'mago_foco'])
    assert.equal(r.char!.level, 20, 'nível salvo não muda')
    assert.equal(r.char!.gold, 120)
  }
  // redistribuir livremente na vila
  const r = reenter(hub, a.token!)
  hub.handle(r, { t: 'attrs', attrs: { poder: 0, vigor: 19, espirito: 0 } })
  assert.equal(effectiveStats(r.char!).hpMax, before.hpMax + 76)
  // em combate, o herói usa o cálculo central (prévia = batalha)
  hub.handle(r, { t: 'hunt', region: 'cripta' })
  const u = r.room!.battle.units.find((x) => x.owner === r.pid)!
  const s = effectiveStats(r.char!)
  assert.equal(u.hpMax, s.hpMax)
  assert.equal(u.atk, s.atk)
  assert.deepEqual(u.talents, ['mago_tempestade_ampla', 'mago_foco'])
  hub.handle(r, { t: 'attrs', attrs: { poder: 19, vigor: 0, espirito: 0 } })
  assert.match(r.errors.at(-1)!, /vila/, 'redistribuir só fora da batalha')
})

test('talentos de cada classe mudam o tabuleiro', () => {
  const mk = (classe: Classe, talents: string[], level = 30) => ({ ...newCharacter('T', classe, 'violeta', level), talents, tutorial: null })
  // mago: Tempestade Ampla cobre 9 casas
  {
    const h = heroUnit('m', mk('mago', ['mago_tempestade_ampla']), 3, 6)
    const b = createBattle('t#m', 'caca', [h], [enemyUnit('e1', ENEMIES.esqueleto, 3, 3), enemyUnit('e2', ENEMIES.esqueleto, 4, 3)], 'cripta')
    const ev = evaluate(b, h, 'tempestade', 3, 4)
    assert.equal(ev.cells.length, 9)
    assert.equal(ev.targets.length, 2, 'diagonal entra no quadrado')
    const plain = heroUnit('m2', mk('mago', []), 3, 6)
    assert.equal(evaluate(b, plain, 'tempestade', 3, 4).targets.length, 1)
  }
  // paladino: Escudo Partilhado protege o aliado colado
  {
    const p = heroUnit('p', mk('paladino', ['pal_escudo_partilhado']), 3, 6)
    const ally = liaUnit(4, 6, 20)
    const b = createBattle('t#p', 'caca', [p, ally], [enemyUnit('e1', ENEMIES.esqueleto, 3, 1)], 'cripta')
    const evs = applyCast(b, p, 'erguer_escudo', 3, 6)
    assert.ok(ally.shield > 0, 'aliado ao lado recebe o escudo')
    assert.equal(p.shield, shieldOf(p, 'erguer_escudo'))
    assert.ok((evs[0] as any).hits.some((h: any) => h.u === 'lia'))
  }
  // arqueiro: Disparo Preparado não perde dano na fila
  {
    const a = heroUnit('a', mk('arqueiro', ['arq_disparo_preparado']), 3, 7)
    const b = createBattle('t#a', 'caca', [a], [enemyUnit('e1', ENEMIES.esqueleto, 3, 5), enemyUnit('e2', ENEMIES.esqueleto, 3, 3)], 'cripta')
    const ev = evaluate(b, a, 'tiro_perfurante', 3, 2)
    assert.equal(ev.targets.length, 2, 'a flecha atravessa os dois em linha')
    const d0 = previewDamage(b, a, 'tiro_perfurante', ev.targets[0], 0, 2)
    const d1 = previewDamage(b, a, 'tiro_perfurante', ev.targets[1], 1, 2)
    assert.equal(d0, d1)
    const plain = heroUnit('a2', mk('arqueiro', []), 3, 7)
    assert.ok(previewDamage(b, plain, 'tiro_perfurante', ev.targets[1], 1, 2) < previewDamage(b, plain, 'tiro_perfurante', ev.targets[0], 0, 2))
  }
  // clérigo: Cura Partilhada cura o aliado ao lado do alvo
  {
    const c = heroUnit('c', mk('clerigo', ['cle_cura_partilhada']), 3, 7)
    const l = liaUnit(4, 7, 20)
    c.hp = 20; l.hp = 20
    const b = createBattle('t#c', 'caca', [c, l], [enemyUnit('e1', ENEMIES.esqueleto, 3, 1)], 'cripta')
    const evs = applyCast(b, c, 'cura', 3, 7)
    const hits = (evs[0] as any).hits
    assert.equal(hits.length, 2, 'a cura se divide entre dois aliados')
    assert.equal(c.hp, 20 + healOf(c, 'cura'))
    assert.equal(l.hp, 20 + Math.round(healOf(c, 'cura') / 2))
  }
})

test('provocação, flecha em linha, selo e chefe que resiste preparando a Badalada', () => {
  const pal = heroUnit('p', { ...newCharacter('P', 'paladino', 'violeta', 12), tutorial: null }, 3, 5)
  const mage = heroUnit('m', { ...newCharacter('M', 'mago', 'violeta', 12), tutorial: null }, 1, 7)
  const sk = enemyUnit('e1', ENEMIES.esqueleto, 3, 3)
  const b = createBattle('t#1', 'caca', [pal, mage], [sk], 'cripta')
  const ev = evaluate(b, pal, 'provocar', 3, 5)
  assert.ok(ev.ok && ev.targets[0].id === 'e1')
  applyCast(b, pal, 'provocar', 3, 5)
  assert.deepEqual(sk.taunt, { by: 'h:p', turns: 2 }, 'mostra quem provocou e por quanto tempo')
  const plan = planEnemy(b, sk)
  const atk = plan.steps.find((s) => s.type === 'cast') as any
  assert.ok(atk && atk.x === pal.x && atk.y === pal.y, 'provocado ataca o paladino, não o mago')
  // chefe preparando a Badalada resiste
  const bell = enemyUnit('e2', ENEMIES.sino_partido, 3, 4)
  bell.charge = [[3, 5]]
  const b2 = createBattle('t#2', 'caca', [pal], [bell], 'fundicao')
  const ev2 = evaluate(b2, pal, 'provocar', pal.x, pal.y)
  assert.equal(ev2.resisted?.[0].id, 'e2')
  // flecha: trajeto para no pilar das Ruínas
  const arc = heroUnit('a', { ...newCharacter('A', 'arqueiro', 'violeta', 12), tutorial: null }, 3, 6)
  const b3 = createBattle('t#3', 'caca', [arc], [enemyUnit('e1', ENEMIES.arqueiro, 3, 1)], 'ruinas')
  const line = lineFrom(b3, arc, 3, 1, 5)!
  assert.ok(line.length < 5, 'o pilar corta o trajeto da flecha')
  assert.equal(evaluate(b3, arc, 'tiro_perfurante', 3, 1).ok, false)
  // selo: aliado dentro sofre menos e recupera vida no turno
  const cle = heroUnit('c', { ...newCharacter('C', 'clerigo', 'violeta', 12), tutorial: null }, 3, 6)
  const b4 = createBattle('t#4', 'caca', [cle], [enemyUnit('e1', ENEMIES.esqueleto, 3, 1)], 'cripta')
  const raw = previewDamage(b4, b4.units[1], 'corte', cle)
  applyCast(b4, cle, 'selo', 3, 6)
  assert.ok(previewDamage(b4, b4.units[1], 'corte', cle) < raw, 'dentro do selo o golpe dói menos')
  assert.ok(takenFactor(b4, cle) < 1)
  cle.hp -= 10
  advance(b4) // esqueleto
  b4.acted = true
  const evs = advance(b4) // volta ao clérigo
  assert.ok(evs.some((e) => e.k === 'seal'), 'selo cura no início do turno')
})

test('Fundição: pisos acendem uma rodada antes e a alavanca abre a faixa segura', () => {
  const m = MAPS.fundicao
  const enc = encounterFor('fundicao', seeded(3), { first: true, level: 25, party: 1, stage: 3 })
  assert.ok(enc.enemies.some((e) => e.enemy === 'sino_partido'), 'encontro 3 é o chefe')
  assert.equal(enc.forge!.levers.length, 2)
  const h = heroUnit('p', { ...newCharacter('P', 'arqueiro', 'violeta', 25), tutorial: null }, 0, 3)
  const b: Battle = createBattle('t#f', 'caca', [h], enc.enemies, 'fundicao')
  b.forge = enc.forge
  // rodada 2: acende; rodada 3: descarrega
  const roundEvents = () => { const out = []; for (let i = 0; i < b.order.length; i++) { b.acted = true; out.push(...advance(b)) } return out }
  const r2 = roundEvents()
  const warn = r2.find((e) => e.k === 'forge') as any
  assert.equal(warn.phase, 'warn')
  assert.deepEqual(warn.cells, forgeSet(m, 0), 'aviso aparece antes da descarga')
  // herói ao lado da alavanca da esquerda (0,2): opera e tira metade da área do aviso
  b.turn = 0; b.acted = false; b.moved = false
  const lever = leversOf(m)[0]
  const ev = evaluate(b, h, 'alavanca', lever.x, lever.y)
  assert.ok(ev.ok, ev.reason)
  const n0 = b.forge!.warn.length
  applyCast(b, h, 'alavanca', lever.x, lever.y)
  assert.ok(b.forge!.warn.length < n0, 'faixa segura aberta')
  assert.ok(b.forge!.warn.every(([x]) => x >= 4), 'lado esquerdo seguro')
  const boss = b.units.find((u) => u.enemy === 'sino_partido')!
  assert.ok(boss.exposed! > 0, 'chefe exposto')
  // quem ficou num piso aceso leva a descarga; o chefe resiste ao fogo
  const stand = b.forge!.warn.find(([x, y]) => !b.units.some((u) => u.x === x && u.y === y))!
  h.x = stand[0]; h.y = stand[1]
  const hp0 = h.hp
  const r3: any[] = []
  for (let i = 0; i < b.order.length + 1 && !r3.some((e) => e.k === 'forge'); i++) { b.acted = true; r3.push(...advance(b)) }
  const fire = r3.find((e) => e.k === 'forge')
  assert.equal(fire.phase, 'fire')
  assert.ok(h.hp < hp0, 'descarga acerta quem ficou no piso aceso')
})

test('capítulo: sino → Lia → oficina → pistas → Fundição → receita e sino refundido; save antigo ganha as pistas', async () => {
  const store = openStore(':memory:')
  const hub = new Hub(store, { coop: false, delay: () => 1, rand: seeded(9) })
  const a = client(hub)
  hub.handle(a, { t: 'hello' })
  // save antigo que já venceu as quatro regiões
  const old = { ...demoCharacter(), level: 24, regions: ['cripta', 'cripta_patrulha', 'bosque', 'bosque_patrulha', 'mina', 'mina_patrulha', 'ruinas', 'ruinas_patrulha'] } as Character
  delete (old as any).chapter
  delete (old as any).hired
  store.createHero(a.accountId!, old)
  hub.handle(a, { t: 'hello', token: a.token })
  hub.handle(a, { t: 'select', hero: a.heroes[0].id })
  boost(store, a.pid!, 26, (c) => { c.inventory.lasca_eclipse = 1; c.inventory.brasa_viva = 2 })
  hub.handle(a, { t: 'select', hero: a.pid! })
  assert.deepEqual(a.char!.chapter, { step: 'sino', pistas: ['cripta', 'bosque', 'mina', 'ruinas'] }, 'pistas das regiões já vencidas')
  assert.deepEqual(a.char!.hired, ['lia'], 'quem já caçava com a Lia continua com ela')
  hub.handle(a, { t: 'chapter', step: 'ivo' })
  assert.equal(a.char!.chapter!.step, 'sino', 'a ordem das conversas é respeitada')
  hub.handle(a, { t: 'chapter', step: 'lia' })
  assert.equal(a.char!.chapter!.step, 'oficina')
  hub.handle(a, { t: 'chapter', step: 'ivo' })
  assert.equal(a.char!.chapter!.step, 'fundicao', 'com as quatro pistas, a Fundição abre')
  assert.ok(a.char!.regions.includes('fundicao'))
  // Fundição: três encontros seguidos; a receita sai no chefe
  hub.handle(a, { t: 'hunt', region: 'fundicao', party: 'lia' })
  for (let st = 1; st <= 3; st++) {
    assert.equal(a.room!.battle.stage, st)
    if (st === 3) assert.ok(a.room!.battle.units.some((u) => u.enemy === 'sino_partido'))
    await playManual(hub, a)
    assert.equal(a.room!.battle.status, 'victory', `encontro ${st} vencido`)
    if (st < 3) { assert.equal(a.room!.result!.rewards[a.pid!].first, false); hub.handle(a, { t: 'next' }) }
  }
  const rw = a.room!.result!.rewards[a.pid!]
  assert.ok(rw.first)
  assert.deepEqual(rw.recipes, ['badalo_partido'])
  assert.equal(rw.chapter, 'fim')
  assert.equal(a.char!.chapter!.step, 'fim', 'o sino da vila é refundido')
  assert.ok(a.char!.recipes!.includes('badalo_partido'))
  assert.ok(a.char!.regions.includes('fundicao_patrulha'))
})

test('oficina: criar com drops de duas regiões, equipar, recarregar e conferir', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mds-'))
  const file = join(dir, 'oficina.sqlite')
  let store = openStore(file)
  let hub = new Hub(store, { coop: false, delay: () => 1 })
  const a = fresh(hub, 'Ferro', 'paladino')
  hub.handle(a, { t: 'tutorial', step: 'skip' })
  hub.handle(a, { t: 'craft', recipe: 'broche_escolta' })
  assert.match(a.errors.at(-1)!, /Falta/)
  hub.handle(a, { t: 'craft', recipe: 'badalo_partido' })
  assert.match(a.errors.at(-1)!, /não descoberta/)
  // drops da Cripta (crânio) + Bosque (pele) + Mina (escória)
  store.grantOnce(a.pid!, 'drops', (c) => { c.inventory.cranio_runico = 1; c.inventory.pele_lobo = 1; c.inventory.fragmento_escoria = 1; c.gold = 100 })
  hub.handle(a, { t: 'select', hero: a.pid! })
  const r = RECIPES.find((x) => x.id === 'broche_escolta')!
  hub.handle(a, { t: 'craft', recipe: 'broche_escolta' })
  assert.ok(a.msgs.some((m) => m.t === 'crafted' && m.item === 'broche_escolta'))
  assert.equal(a.char!.inventory.broche_escolta, 1)
  assert.equal(a.char!.inventory.cranio_runico ?? 0, 0, 'materiais consumidos')
  assert.equal(a.char!.gold, 100 - r.gold)
  hub.handle(a, { t: 'equip', item: 'broche_escolta' })
  assert.equal(a.char!.equipment.acessorio, 'broche_escolta')
  store.db.close()
  store = openStore(file)
  hub = new Hub(store, { coop: false, delay: () => 1 })
  const b = reenter(hub, a.token!)
  assert.equal(b.char!.equipment.acessorio, 'broche_escolta', 'equipado depois de recarregar')
  assert.equal(effectiveStats(b.char!).allyGuard, 6)
  // efeito: terminar o movimento ao lado de um aliado vira escudo
  const hero = heroUnit('x', b.char!, 3, 7)
  const bb = createBattle('t#g', 'caca', [hero, liaUnit(5, 6, 5)], [enemyUnit('e1', ENEMIES.esqueleto, 3, 1)], 'cripta')
  const evs = applyMove(bb, hero, 4, 6)
  assert.equal((evs[0] as any).guard, 6)
  assert.equal(hero.shield, 6)
  // peças de outra classe não equipam
  store.grantOnce(b.pid!, 'arco', (c) => { c.inventory.arco_longo = 1 })
  hub.handle(b, { t: 'select', hero: b.pid! })
  hub.handle(b, { t: 'equip', item: 'arco_longo' })
  assert.match(b.errors.at(-1)!, /não serve/)
})

test('grupo de 4: Pronto, quinto jogador recusado, recompensas individuais, reconexão na mesma vaga e Desafio da Fundição', async () => {
  const store = openStore(':memory:')
  const hub = new Hub(store, { coop: true, delay: () => 1, rand: seeded(13) })
  const host = fresh(hub, 'Anfi', 'paladino')
  hub.handle(host, { t: 'tutorial', step: 'skip' })
  boost(store, host.pid!, 16)
  hub.handle(host, { t: 'select', hero: host.pid! })
  hub.handle(host, { t: 'coop', cmd: 'create', region: 'cripta' })
  const code = host.room!.code!
  const guests = (['mago', 'arqueiro', 'clerigo'] as Classe[]).map((cl, i) => {
    const g = fresh(hub, 'Conv' + i, cl)
    hub.handle(g, { t: 'tutorial', step: 'skip' })
    boost(store, g.pid!, 16)
    hub.handle(g, { t: 'select', hero: g.pid!, room: code })
    return g
  })
  assert.equal(host.room!.guests.length, 3)
  assert.deepEqual(host.room!.battle.units.map((u) => u.cls), ['paladino', 'mago', 'arqueiro', 'clerigo'], 'quem entrou e a classe de cada um')
  const fifth = fresh(hub, 'Quinto', 'mago')
  hub.handle(fifth, { t: 'coop', cmd: 'join', code })
  assert.match(fifth.errors.at(-1)!, /cheia/, 'quinto jogador não entra')
  hub.handle(host, { t: 'coop', cmd: 'start' })
  assert.match(host.errors.at(-1)!, /Pronto/)
  for (const g of guests) hub.handle(g, { t: 'coop', cmd: 'ready' })
  assert.ok(guests.every((g) => host.room!.ready[g.pid!]))
  hub.handle(host, { t: 'coop', cmd: 'start' })
  const b = host.room!.battle
  assert.equal(b.status, 'active')
  assert.equal(b.units.filter((u) => u.kind === 'hero').length, 4)
  assert.ok(!b.units.some((u) => u.id === 'lia'), 'grupo de jogadores reais, sem auxiliar')
  assert.ok(b.units.filter((u) => u.team === 'enemy').length >= 4, 'grupo de 4 enfrenta mais criaturas')
  hub.handle(guests[0], { t: 'chat', text: 'eu fico atrás da ponte' })
  assert.equal(host.room!.chat.at(-1)!.text, 'eu fico atrás da ponte')
  // o mago cai e volta: mesma vaga, mesma batalha
  hub.disconnect(guests[0])
  const back = reenter(hub, guests[0].token!)
  assert.equal(back.room!.id, host.room!.id)
  assert.ok(back.room!.battle.units.some((u) => u.owner === back.pid))
  // todos jogam o próprio herói até o fim
  const all = [host, back, guests[1], guests[2]]
  await Promise.all(all.map((c) => playManual(hub, c)))
  await until(() => host.room!.battle.status !== 'active')
  assert.equal(host.room!.battle.status, 'victory')
  const rw = host.room!.result!.rewards
  assert.equal(Object.keys(rw).length, 4, 'cada jogador recebe a própria recompensa')
  assert.ok(all.every((c) => rw[c.pid!].xp > 0))

  // Desafio: precisa de 2 a 4 jogadores e da Fundição descoberta
  for (const c of [host, back]) store.grantOnce(c.pid!, 'fund', (x) => { x.regions.push('fundicao') })
  hub.handle(host, { t: 'coop', cmd: 'leave' })
  hub.handle(host, { t: 'select', hero: host.pid! })
  hub.handle(host, { t: 'coop', cmd: 'create', variant: 'desafio' })
  const d = host.room!
  assert.equal(d.variant, 'desafio')
  assert.equal(d.region, 'fundicao')
  hub.handle(host, { t: 'coop', cmd: 'start' })
  assert.match(host.errors.at(-1)!, /2 a 4/)
  hub.handle(back, { t: 'select', hero: back.pid!, room: d.code! })
  hub.handle(back, { t: 'coop', cmd: 'ready' })
  hub.handle(host, { t: 'coop', cmd: 'start' })
  const db = host.room!.battle
  assert.equal(db.status, 'active')
  assert.ok(db.units.some((u) => u.enemy === 'sino_partido'))
  assert.ok(db.forge?.desafio)
  assert.equal(db.units.find((u) => u.enemy === 'sino_partido')!.armor, 0.5, 'no Desafio a couraça pede a alavanca')
  hub.disconnect(host); hub.disconnect(back)
})

test('cooperativo: jogador presente que demora tem a vez jogada automaticamente', async () => {
  const hub = new Hub(openStore(':memory:'), { coop: true, delay: () => 1, rand: seeded(2), turnLimit: 60 })
  const a = fresh(hub, 'Lento', 'mago')
  hub.handle(a, { t: 'tutorial', step: 'skip' })
  hub.handle(a, { t: 'coop', cmd: 'create', region: 'cripta' })
  const g = fresh(hub, 'Rápido', 'arqueiro', undefined)
  hub.handle(g, { t: 'tutorial', step: 'skip' })
  hub.handle(g, { t: 'coop', cmd: 'join', code: a.room!.code! })
  hub.handle(g, { t: 'coop', cmd: 'ready' })
  hub.handle(a, { t: 'coop', cmd: 'start' })
  assert.equal(current(a.room!.battle)!.owner, a.pid)
  await until(() => current(a.room!.battle)?.owner !== a.pid, 3000)
  assert.ok(a.room!.chat.some((m) => m.text.includes('demorou')))
  hub.disconnect(a); hub.disconnect(g)
})

test('Fundição: cair no encontro 2 deixa "Tentar de novo" repetir o mesmo encontro; voltar à vila recomeça do 1', async () => {
  const store = openStore(':memory:')
  const hub = new Hub(store, { coop: false, delay: () => 1, rand: seeded(11) })
  const a = fresh(hub, 'Teste', 'paladino')
  hub.handle(a, { t: 'tutorial', step: 'skip' })
  boost(store, a.pid!, 26, (c) => { c.regions.push('bosque', 'mina', 'ruinas', 'fundicao') })
  hub.handle(a, { t: 'select', hero: a.pid! })
  hub.handle(a, { t: 'hunt', region: 'fundicao', party: 'solo' })
  await playManual(hub, a)
  assert.equal(a.room!.battle.status, 'victory')
  hub.handle(a, { t: 'next' })
  assert.equal(a.room!.battle.stage, 2)
  // o herói cai no encontro 2
  const room = (hub as any).rooms.get(a.room!.id) as RoomState
  for (const u of room.battle.units) if (u.owner === a.pid) { u.hp = 1; u.def = 0; u.shield = 0 }
  for (let i = 0; i < 40 && (a.room!.battle.status as string) === 'active'; i++) {
    await until(() => a.room!.battle.status !== 'active' || current(a.room!.battle)?.owner === a.pid)
    if ((a.room!.battle.status as string) === 'active') hub.handle(a, { t: 'act', a: { type: 'end' } })
  }
  assert.equal(a.room!.battle.status, 'defeat')
  assert.equal(a.room!.result!.stage, 2)
  hub.handle(a, { t: 'next' })
  assert.equal(a.room!.battle.stage, 2, 'tenta de novo o encontro 2')
  const me = a.room!.battle.units.find((u) => u.owner === a.pid)!
  assert.equal(me.hp, me.hpMax, 'com a vida cheia')
  hub.handle(a, { t: 'retreat' })
  hub.handle(a, { t: 'leave' })
  hub.handle(a, { t: 'hunt', region: 'fundicao', party: 'solo' })
  assert.equal(a.room!.battle.stage, 1, 'depois da vila, recomeça do primeiro')
})
