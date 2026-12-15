// Fase 5 · Bosque do Breu e sistemas do modo ocioso: catálogo central, arenas por dados, invocações,
// elites, migração de saves, tática da IA, semiautomático, bestiário, manifesto de assets e ordem de desenho.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { Hub, type Conn, type RoomState } from '../shared/hub.ts'
import { openStore } from '../server/db.ts'
import { createBattle, heroUnit, enemyUnit, encounterFor, canCall, applyCall, advance, current, type Battle, type Unit } from '../shared/rules.ts'
import { planHero, planFor } from '../shared/ai.ts'
import { MONSTERS, ZONES, ZONE_BY_ID, statsAt } from '../shared/catalog.ts'
import {
  ENEMIES, ITEMS, SPELLS, REGIONS, REGION_ORDER, BREU_ARENAS, newCharacter, normalizeCharacter, patrolKey, sanitizeTactics,
  bestiaryGroups, regionCreatures, DEFAULT_TACTICS, type Character, type Classe, type Tactics,
} from '../shared/data.ts'
import { MAPS, standable } from '../shared/maps.ts'
import { cellCenter, depthOf } from '../shared/layout.ts'

const ASSETS = join(import.meta.dirname, '..', 'client', 'public', 'assets')
const manifest = JSON.parse(readFileSync(join(ASSETS, 'manifest.json'), 'utf8'))
const seeded = (seed = 7) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647) }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const hero = (classe: Classe, level = 10, extra: Partial<Character> = {}) => ({ ...newCharacter('T', classe, 'violeta', level), tutorial: null, ...extra }) as Character

test('manifesto: todo sprite aponta para um arquivo que existe; criaturas, itens e magias têm arte', () => {
  const missing = Object.entries(manifest.sprites as Record<string, { file: string }>).filter(([, m]) => !existsSync(join(ASSETS, m.file)))
  assert.deepEqual(missing.map(([k]) => k), [], 'imagens quebradas no manifesto')
  for (const e of Object.values(ENEMIES)) assert.ok(manifest.sprites[e.sprite], 'criatura sem sprite: ' + e.id)
  for (const id of Object.keys(ITEMS)) assert.ok(manifest.sprites['item_' + id], 'item sem ícone: ' + id)
  for (const s of Object.values(SPELLS)) assert.ok(manifest.sprites[s.icon], 'magia sem ícone: ' + s.icon)
  // cada sprite tem âncora dentro do quadro (o ajuste fino por sprite vive no manifesto)
  for (const [k, m] of Object.entries(manifest.sprites as Record<string, { fw: number; fh: number; ax?: number; ay?: number }>))
    if (m.ax !== undefined) assert.ok(m.ax >= 0 && m.ax <= m.fw && m.ay! >= 0 && m.ay! <= m.fh, 'âncora fora do quadro: ' + k)
})

test('catálogo central: 10 zonas cobrindo os níveis 1–100, Breu pronto com 4 arenas e 14 criaturas coerentes', () => {
  assert.equal(ZONES.length, 10)
  let next = 1
  for (const z of ZONES) { assert.equal(z.levels[0], next, 'zonas contíguas: ' + z.id); next = z.levels[1] + 1 }
  assert.equal(next, 101)
  const breu = ZONE_BY_ID.breu
  assert.ok(breu.ready)
  assert.deepEqual(breu.arenas, ['trilha', 'charco', 'ninho', 'coracao'])
  for (const z of ZONES.filter((x) => !x.ready)) assert.equal(z.arenas.length, 0, 'zona em preparação não tem arena jogável')
  for (const r of breu.arenas) {
    const d = REGIONS[r as keyof typeof REGIONS]
    assert.equal(d.zone, 'breu')
    assert.ok(d.spawns?.length, 'arena montada por dados: ' + r)
    assert.ok(REGION_ORDER.includes(d.id))
  }
  for (const m of breu.materials) assert.ok(ITEMS[m], 'material ' + m)
  assert.equal(MONSTERS.filter((m) => m.zone === 'breu').length, 14)
  const behaviors = new Set(MONSTERS.map((m) => m.behavior))
  assert.ok(behaviors.size >= 10, 'comportamentos distintos: ' + [...behaviors].join(','))
  for (const m of MONSTERS) {
    assert.equal(ENEMIES[m.id]?.name, m.name, 'o catálogo alimenta ENEMIES: ' + m.id)
    assert.ok(SPELLS[m.attack], m.id + ' ataque')
    for (const s of m.spells ?? []) assert.ok(SPELLS[s], m.id + ' magia ' + s)
    if (m.summon) assert.ok(ENEMIES[m.summon], m.id + ' invoca ' + m.summon)
    for (const d of m.drops) assert.ok(ITEMS[d.item] && d.chance > 0 && d.chance <= 1, m.id + ' drop ' + d.item)
    assert.ok(m.hint.length > 10 && m.abilities.length >= 1, m.id + ' tem dica e habilidades')
  }
  const ready = ZONES.filter((z) => z.ready)
  assert.equal(MONSTERS.filter((m) => m.boss).length, ready.length, 'um chefe por zona pronta')
  for (const z of ready) {
    const boss = MONSTERS.find((m) => m.boss && m.zone === z.id)
    assert.ok(boss && boss.id === z.boss, 'chefe da zona ' + z.id)
    assert.equal(REGIONS[z.arenas[z.arenas.length - 1] as keyof typeof REGIONS].spawns![0].id, boss!.id, 'a última arena é a do chefe: ' + z.id)
  }
})

test('atributos escalam com o nível; elite e chefe ficam acima da criatura comum', () => {
  let prev = statsAt('bruto', 1, false)
  for (let l = 2; l <= 100; l++) {
    const s = statsAt('bruto', l, false)
    assert.ok(s.hp > prev.hp && s.atk >= prev.atk && s.xp > prev.xp, 'nível ' + l)
    prev = s
  }
  const n = statsAt('bruto', 30, false), e = statsAt('bruto', 30, true), c = statsAt('chefe', 30, false)
  assert.ok(e.hp > n.hp && e.atk > n.atk && e.xp > n.xp && e.gold > n.gold)
  assert.ok(c.hp > e.hp)
})

test('arenas do Breu: nível limitado à faixa da arena, tamanho do grupo, elites só ao repetir e o Ancião no Coração', () => {
  for (const r of BREU_ARENAS) {
    const [lo, hi] = REGIONS[r].levels
    for (const partyLevel of [1, 50]) {
      const enc = encounterFor(r, seeded(3), { first: false, level: partyLevel, partyLevel, party: 1 })
      for (const u of enc.enemies) {
        assert.ok(u.level! >= lo && u.level! <= hi, `${r}: nível ${u.level} fora de ${lo}–${hi}`)
        assert.ok(standable(MAPS[REGIONS[r].map], u.x, u.y), `${r}: ${u.name} em casa válida`)
      }
    }
    const solo = encounterFor(r, seeded(5), { first: true, level: 5, partyLevel: 5, party: 1 }).enemies.length
    const four = encounterFor(r, seeded(5), { first: true, level: 5, partyLevel: 5, party: 4 }).enemies.length
    assert.ok(four >= solo, `${r}: grupo de 4 enfrenta ao menos o mesmo que o solo`)
    // primeira vitória sem sorteio de elite/variante
    for (let s = 1; s < 30; s++) for (const u of encounterFor(r, seeded(s), { first: true, level: 5, partyLevel: 5, party: 2 }).enemies) assert.ok(!u.elite || ENEMIES[u.enemy!].elite, `${r}: elite sorteada na primeira vez`)
  }
  const cor = encounterFor('coracao', seeded(1), { first: true, level: 10, partyLevel: 10, party: 1 })
  assert.ok(cor.enemies.some((u) => u.enemy === 'anciao_breu' && u.boss))
  // repetindo o Charco com sorte 0: a variante elite Rei Lodo toma o lugar do lodo
  const charco = encounterFor('charco', () => 0, { first: false, level: 6, partyLevel: 6, party: 2 })
  assert.ok(charco.enemies.some((u) => u.enemy === 'rei_lodo'), charco.enemies.map((u) => u.enemy).join(','))
})

test('invocação: o Ancião chama 1 broto sozinho e 2 com grupo, respeita a recarga e o limite total', () => {
  const boss = (b: Battle) => b.units.find((u) => u.enemy === 'anciao_breu')!
  const mk = (heroes: number) => {
    const hs = Array.from({ length: heroes }, (_, i) => heroUnit('h' + i, hero('paladino'), 1 + i, 7))
    return createBattle('t', 'caca', hs, [enemyUnit('a', ENEMIES.anciao_breu, 4, 2, 1, 1, { level: 10 })], 'coracao')
  }
  const solo = mk(1)
  assert.ok(!canCall(solo, boss(solo)), 'não chama antes de agir uma vez (recarga inicial)')
  boss(solo).summonCd = 0
  assert.ok(canCall(solo, boss(solo)))
  applyCall(solo, boss(solo))
  assert.equal(solo.units.filter((u) => u.enemy === 'broto').length, 1)
  assert.ok(!canCall(solo, boss(solo)), 'recarga depois de chamar')
  const duo = mk(2)
  boss(duo).summonCd = 0
  applyCall(duo, boss(duo))
  const brotos = duo.units.filter((u) => u.enemy === 'broto')
  assert.equal(brotos.length, 2)
  assert.ok(brotos.every((u) => u.master === boss(duo).id && u.level === 10), 'brotos são do Ancião e do nível dele')
  // limite total de chamadas: mata os brotos e zera a recarga até não poder mais
  const a = boss(solo)
  for (let i = 0; i < 10; i++) {
    for (const u of solo.units) if (u.enemy === 'broto') u.hp = 0
    a.summonCd = 0
    if (!canCall(solo, a)) break
    applyCall(solo, a)
  }
  assert.ok((a.calls ?? 0) <= 4, 'o Ancião chama no máximo 4 vezes')
  assert.ok(!canCall(solo, a))
})

test('save antigo: arenas do Breu liberadas, bestiário preenchido com o que já venceu, tática padrão', () => {
  const old = { ...newCharacter('Velho', 'clerigo', 'violeta', 25), tutorial: null } as Character
  old.regions = ['cripta', patrolKey('cripta'), 'bosque', patrolKey('bosque'), 'mina']
  delete (old as Partial<Character>).bestiary
  normalizeCharacter(old)
  for (const r of BREU_ARENAS) assert.ok(old.regions.includes(r), 'arena liberada: ' + r)
  assert.equal(old.bestiary!.esqueleto, 1, 'criatura da Cripta vencida')
  for (const id of REGIONS.bosque.creatures) assert.equal(old.bestiary![id], 1)
  assert.equal(old.bestiary!.anciao_breu, undefined, 'o que nunca enfrentou continua oculto')
  const again = structuredClone(old)
  normalizeCharacter(again)
  assert.deepEqual(again.bestiary, old.bestiary, 'migração não repete')
  // bestiário cobre todas as criaturas, uma vez cada
  const all = bestiaryGroups().flatMap((g) => g.ids)
  assert.equal(new Set(all).size, all.length)
  assert.deepEqual([...all].sort(), Object.keys(ENEMIES).sort())
  assert.ok(regionCreatures('coracao').includes('broto'), 'invocados aparecem na região de quem invoca')
})

test('tática: só aceita valores conhecidos e limita as frações', () => {
  const t = sanitizeTactics({ mode: 'turbo' as never, potion: 7, heal: -1, reserve: 0.37, target: 'x' as never, retreat: 0.99, repeat: 'sim' as never, skills: { meteoro: 'prioridade', nada: 'nunca', luz: 'talvez' } as never })
  assert.equal(t.mode, DEFAULT_TACTICS.mode)
  assert.equal(t.potion, 0.9)
  assert.equal(t.heal, 0.2)
  assert.equal(t.reserve, 0.35)
  assert.equal(t.target, DEFAULT_TACTICS.target)
  assert.equal(t.retreat, 0.5)
  assert.equal(t.repeat, true)
  assert.deepEqual(t.skills, { meteoro: 'prioridade' })
  assert.deepEqual(sanitizeTactics(undefined), DEFAULT_TACTICS)
})

test('tática na IA: limite da poção, habilidade proibida, prioridade, reserva de recurso e alvo preferido', () => {
  const withT = (u: Unit, t: Partial<Tactics>) => { u.tactics = sanitizeTactics({ ...DEFAULT_TACTICS, ...t }); return u }
  const skel = (id: string, x: number, y: number) => enemyUnit(id, ENEMIES.esqueleto, x, y)
  // poção: abaixo de 50% com limite 0.5 bebe; com "nunca" não bebe
  const k = heroUnit('k', hero('paladino', 10, { inventory: { pocao_vida: 2 } }), 3, 6)
  const b = createBattle('t', 'caca', [k], [skel('e', 3, 5)], 'cripta')
  k.hp = Math.floor(k.hpMax * 0.45)
  withT(k, { potion: 0.5 })
  assert.ok(planHero(b, k).steps.some((s) => s.type === 'item'), 'bebe a poção abaixo do limite')
  withT(k, { potion: 0 })
  assert.ok(!planHero(b, k).steps.some((s) => s.type === 'item'), 'poção desligada')
  // mago com todas as magias em "nunca": só o ataque básico
  const m = heroUnit('m', hero('mago', 20), 3, 7)
  const mb = createBattle('t', 'caca', [m], [skel('e1', 3, 3), skel('e2', 4, 3), skel('e3', 2, 3)], 'cripta')
  withT(m, { skills: Object.fromEntries(m.spells.map((s) => [s, 'nunca'])) })
  for (const s of planHero(mb, m).steps) if (s.type === 'cast') assert.equal(s.spell, m.basic, 'só o básico quando tudo está proibido')
  assert.equal(m.spells.length > 0, true, 'as magias do herói voltam depois do plano')
  // prioridade: a habilidade marcada vem antes do plano da classe
  const pr = m.spells.find((s) => SPELLS[s].effect === 'damage' && s !== m.basic)
  if (pr) {
    withT(m, { skills: { [pr]: 'prioridade' } })
    const p = planHero(mb, m)
    assert.ok(p.steps.some((s) => s.type === 'cast' && s.spell === pr), p.reason)
  }
  // reserva de 80%: nenhuma habilidade paga com recurso
  withT(m, { reserve: 0.8 })
  m.mp = Math.floor(m.mpMax * 0.85)
  for (const s of planHero(mb, m).steps) if (s.type === 'cast') assert.ok(SPELLS[s.spell].cost === 0 || m.mp - SPELLS[s.spell].cost >= m.mpMax * 0.8, 'respeita a reserva: ' + s.spell)
  // alvo preferido: "elite" puxa o arqueiro para a elite mesmo mais longe
  const a = heroUnit('a', hero('arqueiro', 20), 3, 7)
  const elite = enemyUnit('el', ENEMIES.rato_breu, 6, 3, 1, 1, { level: 5, elite: true })
  const ab = createBattle('t', 'caca', [a], [skel('perto', 3, 4), elite], 'cripta')
  withT(a, { target: 'elite', skills: Object.fromEntries(a.spells.map((s) => [s, 'nunca'])) })
  const pa = planHero(ab, a)
  const hit = pa.steps.find((s) => s.type === 'cast')
  assert.ok(hit && hit.type === 'cast' && hit.x === elite.x && hit.y === elite.y, 'mira a elite: ' + pa.reason)
})

// ------------------------------------------------------------------ hub: semiautomático, tática salva e bestiário
type Client = Conn & { room?: RoomState; char?: Character; heroes: { id: string }[]; errors: string[] }
function client(hub: Hub): Client {
  const c: Client = {
    errors: [], heroes: [],
    send(m: any) {
      const msg = JSON.parse(JSON.stringify(m))
      if (msg.t === 'room') c.room = msg.room
      if (msg.t === 'welcome') c.heroes = msg.heroes
      if (msg.t === 'char') c.char = msg.character
      if (msg.t === 'village') c.room = undefined
      if (msg.t === 'error') c.errors.push(msg.msg)
    },
  }
  hub.connect(c)
  return c
}
async function until(fn: () => boolean, ms = 8000) {
  const t0 = Date.now()
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timeout'); await sleep(4) }
}

test('semiautomático: a IA luta só a caçada atual com a tática do herói; as derrotas entram no bestiário', async () => {
  const store = openStore(':memory:')
  const hub = new Hub(store, { coop: false, delay: () => 1, rand: seeded(9) })
  const a = client(hub)
  hub.handle(a, { t: 'hello' })
  hub.handle(a, { t: 'create', name: 'Semi', classe: 'paladino', look: 'violeta' })
  hub.handle(a, { t: 'tutorial', step: 'skip' })
  store.grantOnce(a.pid!, 'teste:nivel', (c) => { const base = newCharacter(c.name, c.classe, c.look, 6); Object.assign(c, { level: 6, hpMax: base.hpMax, mpMax: base.mpMax, atk: base.atk }); c.regions.push('trilha') })
  // tática chega do cliente: valores estranhos são limpos antes de salvar
  hub.handle(a, { t: 'tactics', tactics: { mode: 'semi', potion: 0.5, target: 'fraco', reserve: 5 } as never })
  assert.equal(a.char!.tactics!.mode, 'semi')
  assert.equal(a.char!.tactics!.reserve, 0.8)
  assert.equal(store.loadCharacter(a.pid!)!.tactics!.target, 'fraco', 'tática salva no banco')
  // semiautomático fora de batalha não liga
  hub.handle(a, { t: 'patrol', cmd: 'semi' })
  assert.ok(a.errors.length, 'precisa de uma caçada em andamento')
  hub.handle(a, { t: 'hunt', region: 'trilha', party: 'solo' })
  const me = a.room!.battle.units.find((u) => u.owner === a.pid)!
  assert.equal(me.tactics?.target, 'fraco', 'a unidade do herói leva a tática')
  hub.handle(a, { t: 'patrol', cmd: 'semi' })
  assert.equal(a.room!.autoFight, true)
  await until(() => a.room!.battle.status !== 'active')
  assert.equal(a.room!.battle.status, 'victory')
  assert.equal(a.room!.autoFight, false, 'o semiautomático vale só para esta caçada')
  assert.equal(a.room!.patrol.on, false)
  const battleId = a.room!.battle.id
  await sleep(60)
  assert.equal(a.room!.battle.id, battleId, 'não começa outra caçada sozinho')
  const killed = a.room!.battle.units.filter((u) => u.team === 'enemy')
  for (const u of killed) assert.ok((a.char!.bestiary?.[u.enemy!] ?? 0) >= 1, 'bestiário registrou ' + u.enemy)
})

test('tática: o herói recua sozinho com vida baixa e sem poções', async () => {
  const store = openStore(':memory:')
  const hub = new Hub(store, { coop: false, delay: () => 1, rand: seeded(2) })
  const a = client(hub)
  hub.handle(a, { t: 'hello' })
  hub.handle(a, { t: 'create', name: 'Recuo', classe: 'mago', look: 'violeta' })
  hub.handle(a, { t: 'tutorial', step: 'skip' })
  store.grantOnce(a.pid!, 'teste:trilha', (c) => { c.regions.push('trilha'); c.inventory.pocao_vida = 0 })
  hub.handle(a, { t: 'tactics', tactics: { mode: 'semi', retreat: 0.35 } })
  hub.handle(a, { t: 'hunt', region: 'trilha', party: 'solo' })
  const room = hub.rooms.get(a.room!.id)!
  const u = room.battle.units.find((x) => x.owner === a.pid)!
  u.hp = Math.floor(u.hpMax * 0.2)
  u.potions = { pocao_vida: 0, pocao_mana: 0 }
  hub.handle(a, { t: 'patrol', cmd: 'semi' })
  await until(() => a.room!.battle.status !== 'active')
  assert.equal(a.room!.battle.status, 'defeat')
  assert.equal(a.room!.result?.retreat, true, 'recuo, não derrota')
  assert.ok(a.room!.chat.some((m) => m.text.includes('recuou com vida baixa')))
})

test('ordem de desenho: linha de baixo sempre na frente; na mesma linha o objeto cobre a criatura', () => {
  for (let y = 0; y < 7; y++) for (let x = 0; x < 8; x++) {
    const here = cellCenter(x, y).y, below = cellCenter(x, y + 1).y, right = cellCenter(x + 1, y).y
    assert.ok(depthOf(below, 'enemy') > depthOf(here, 'prop'), 'a linha de baixo passa na frente do objeto de cima')
    assert.ok(depthOf(right, 'base') > depthOf(here, 'prop'), 'a casa à direita também está mais perto da câmera')
  }
  const c = cellCenter(3, 3).y
  assert.ok(depthOf(c, 'prop') > depthOf(c, 'ally') && depthOf(c, 'ally') > depthOf(c, 'enemy') && depthOf(c, 'unit') > depthOf(c, 'base'))
})
