// Testes do motor: batalha inicial, recompensa única, grimório, patrulha e sala cooperativa.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Hub, type Conn, type RoomState } from '../shared/hub.ts'
import { openStore } from '../server/db.ts'
import { current, evaluate, unitAt, reachable } from '../shared/rules.ts'
import { planHero } from '../shared/ai.ts'
import type { Character } from '../shared/data.ts'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function client(hub: Hub) {
  const c: Conn & { room?: RoomState; char?: Character; token?: string; errors: string[]; msgs: unknown[] } = {
    errors: [], msgs: [],
    send(m: any) {
      const msg = JSON.parse(JSON.stringify(m))
      c.msgs.push(msg)
      if (msg.t === 'room') c.room = msg.room
      if (msg.t === 'welcome') { c.char = msg.character; c.token = msg.token }
      if (msg.t === 'char') c.char = msg.character
      if (msg.t === 'error') c.errors.push(msg.msg)
    },
  }
  hub.connect(c)
  return c
}

async function until(fn: () => boolean, ms = 4000) {
  const t0 = Date.now()
  while (!fn()) { if (Date.now() - t0 > ms) throw new Error('timeout'); await sleep(5) }
}

// joga os turnos do herói do jogador com as mesmas regras da patrulha até o fim da batalha
async function playManual(hub: Hub, c: ReturnType<typeof client>) {
  for (let i = 0; i < 80 && c.room!.battle.status === 'active'; i++) {
    await until(() => c.room!.battle.status !== 'active' || current(c.room!.battle)?.owner === c.pid)
    if (c.room!.battle.status !== 'active') break
    const b = c.room!.battle
    const plan = planHero(b, current(b)!)
    for (const s of plan.steps) hub.handle(c, { t: 'act', a: s })
    await sleep(10)
  }
}

test('primeiro turno, vitória, recompensa única, grimório, patrulha e cooperativo', async () => {
  const store = openStore(':memory:')
  const hub = new Hub(store, { coop: true, delay: () => 1, rand: (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647) })() })

  // 1) primeira abertura: Cripta, turno do Zarathos, esqueletos como na arte
  const a = client(hub)
  hub.handle(a, { t: 'hello' })
  const r = a.room!
  assert.equal(r.kind, 'solo')
  const b = r.battle
  assert.equal(current(b)!.name, 'Zarathos')
  assert.deepEqual([current(b)!.x, current(b)!.y], [3, 7])
  assert.ok(unitAt(b, 3, 2) && unitAt(b, 5, 2), 'dois esqueletos na posição da arte')
  assert.equal(r.chat.at(-1)!.text, 'segura a ponte!')
  const ev = evaluate(b, current(b)!, 'tempestade', 4, 2)
  assert.ok(ev.ok, 'Tempestade alcança os dois esqueletos no primeiro turno')
  assert.equal(ev.targets.length, 2)

  // conjura: mana desconta e os dois perdem vida
  hub.handle(a, { t: 'act', a: { type: 'cast', spell: 'tempestade', x: 4, y: 2 } })
  const after1 = a.room!.battle
  assert.equal(after1.units.find((u) => u.owner === a.pid)!.mp, 36 - 12)
  assert.ok(after1.units.filter((u) => u.team === 'enemy').every((u) => u.hp === 34 - 18))
  await playManual(hub, a)
  assert.equal(a.room!.battle.status, 'victory')
  const rw = a.room!.result!.rewards[a.pid!]
  assert.ok(rw.first)
  assert.equal(rw.items.cajado_sino, 1)
  assert.deepEqual(rw.learned, ['lanca_gelo'])
  assert.ok(a.char!.regions.includes('cripta_patrulha'))
  assert.ok(a.room!.result!.story)
  const xpAfter = a.char!.xp + a.char!.level * 1000

  // 2) recarregar: mesma sessão volta ao mesmo resultado, sem recompensa duplicada
  hub.disconnect(a)
  const a2 = client(hub)
  hub.handle(a2, { t: 'hello', token: a.token })
  assert.equal(a2.pid, a.pid)
  assert.equal(a2.room!.result!.status, 'victory')
  assert.equal(a2.char!.xp + a2.char!.level * 1000, xpAfter)
  assert.equal(store.grantOnce(a.pid!, 'first_win:cripta', () => {}), false)

  // escolha da história fica na campanha do anfitrião
  hub.handle(a2, { t: 'story', choice: 'silenciar' })
  assert.equal(store.loadCampaign(a.pid!).choices.sino, 'silenciar')

  // 3) equipar o cajado muda o ataque usado no combate; preparar a Lança de Gelo
  hub.handle(a2, { t: 'equip', item: 'cajado_sino' })
  assert.equal(a2.char!.equipment.arma, 'cajado_sino')
  assert.equal(a2.char!.inventory.cajado_aprendiz, 1)
  hub.handle(a2, { t: 'prepare', spells: ['tempestade', 'lanca_gelo'] })
  assert.deepEqual(a2.char!.prepared, ['tempestade', 'lanca_gelo'])
  hub.handle(a2, { t: 'next' })
  const hero = a2.room!.battle.units.find((u) => u.owner === a2.pid)!
  assert.equal(hero.atk, 14 + 6)
  assert.deepEqual(hero.spells, ['tempestade', 'lanca_gelo'])
  // usa a Lança de Gelo: anda até uma casa de onde algum esqueleto fica ao alcance (5)
  {
    const bb = a2.room!.battle
    const me0 = bb.units.find((u) => u.owner === a2.pid)!
    const foes = bb.units.filter((u) => u.team === 'enemy' && u.hp > 0)
    let spot: [number, number] | null = null
    let target = foes[0]
    for (const n of reachable(bb, me0).values()) {
      const f = foes.find((e) => Math.abs(e.x - n.x) + Math.abs(e.y - n.y) <= 5)
      if (f) { spot = [n.x, n.y]; target = f; break }
    }
    assert.ok(spot, 'há casa para mirar a lança')
    if (spot![0] !== me0.x || spot![1] !== me0.y) hub.handle(a2, { t: 'act', a: { type: 'move', x: spot![0], y: spot![1] } })
    hub.handle(a2, { t: 'act', a: { type: 'cast', spell: 'lanca_gelo', x: target.x, y: target.y } })
  }
  const castMsg = a2.msgs.filter((m: any) => m.t === 'room').at(-1) as any
  if (a2.errors.length) console.log('erros', a2.errors)
  assert.ok(castMsg.events.some((e: any) => e.k === 'cast' && e.spell === 'lanca_gelo' && e.hits[0].frozen), 'lança congela')

  // 4) patrulha: joga sozinha, assumir um turno e devolver
  hub.handle(a2, { t: 'patrol', cmd: 'start' })
  await until(() => (a2.room!.patrol.summary?.wins ?? 0) >= 1, 8000)
  hub.handle(a2, { t: 'patrol', cmd: 'takeover' })
  await until(() => a2.room!.patrol.takeover === 'manual' && current(a2.room!.battle)?.owner === a2.pid && a2.room!.battle.status === 'active', 8000)
  const pb = a2.room!.battle
  const plan = planHero(pb, current(pb)!)
  for (const s of plan.steps) hub.handle(a2, { t: 'act', a: s })
  assert.equal(a2.errors.filter((e) => e.includes('patrulha')).length, 0)
  hub.handle(a2, { t: 'patrol', cmd: 'resume' })
  hub.handle(a2, { t: 'patrol', cmd: 'stopAfter' })
  await until(() => !!a2.room!.patrolDone, 10000)
  assert.ok(a2.room!.patrolDone!.wins >= 1)

  // 5) cooperativo: anfitrião cria, convidado entra com a própria ficha, chat, marcação e reconexão
  hub.handle(a2, { t: 'coop', cmd: 'create' })
  const code = a2.room!.code!
  assert.match(code, /^[A-Z0-9]{6}$/)
  const g = client(hub)
  hub.handle(g, { t: 'hello', room: code })
  assert.equal(g.room!.id, a2.room!.id)
  assert.ok(g.room!.battle.units.some((u) => u.owner === g.pid), 'convidado ocupa a vaga da Lia')
  assert.ok(!g.room!.battle.units.some((u) => u.id === 'lia'))
  hub.handle(g, { t: 'chat', text: 'oi, segura a ponte!' })
  assert.equal(a2.room!.chat.at(-1)!.text, 'oi, segura a ponte!')
  hub.handle(g, { t: 'mark', x: 4, y: 3 })
  assert.equal(a2.room!.marks.at(-1)!.name, g.char!.name)
  hub.handle(a2, { t: 'coop', cmd: 'start' })
  assert.equal(a2.room!.battle.status, 'active')
  assert.equal(current(a2.room!.battle)!.owner, a2.pid)
  // jogada do anfitrião aparece igual para os dois
  const hb = a2.room!.battle
  for (const s of planHero(hb, current(hb)!).steps) hub.handle(a2, { t: 'act', a: s })
  assert.deepEqual(JSON.stringify(g.room!.battle), JSON.stringify(a2.room!.battle))
  // convidado não pode jogar fora da vez dele
  if (current(g.room!.battle)?.owner !== g.pid) {
    hub.handle(g, { t: 'act', a: { type: 'end' } })
    assert.match(g.errors.at(-1)!, /turno/)
  }
  // reconexão do convidado
  hub.disconnect(g)
  const g2 = client(hub)
  hub.handle(g2, { t: 'hello', token: g.token })
  assert.equal(g2.room!.id, a2.room!.id)
  assert.deepEqual(JSON.stringify(g2.room!.battle), JSON.stringify(a2.room!.battle))
  hub.disconnect(a2); hub.disconnect(g2)
})

test('cooperativo: quem recarrega a página não perde a vez; ausente de verdade é coberto pela IA', async () => {
  const store = openStore(':memory:')
  // a espera de 5 s por um jogador ausente vira 80 ms; o resto é imediato
  const hub = new Hub(store, { coop: true, delay: (ms) => (ms >= 5000 ? 80 : 1) })
  const a = client(hub)
  hub.handle(a, { t: 'hello' })
  hub.handle(a, { t: 'coop', cmd: 'create' })
  const g = client(hub)
  hub.handle(g, { t: 'hello', room: a.room!.code! })
  hub.handle(a, { t: 'coop', cmd: 'start' })
  assert.equal(current(a.room!.battle)!.owner, a.pid)
  const before = JSON.stringify(a.room!.battle)

  // recarga rápida do anfitrião: volta antes da espera acabar
  hub.disconnect(a)
  const a2 = client(hub)
  hub.handle(a2, { t: 'hello', token: a.token })
  await sleep(200)
  assert.equal(current(g.room!.battle)!.owner, a.pid, 'a vez continua com o anfitrião')
  assert.equal(JSON.stringify(g.room!.battle), before)

  // ausência real: a IA joga por ele e avisa na sala
  hub.disconnect(a2)
  await until(() => current(g.room!.battle)?.owner !== a.pid, 2000)
  assert.ok(g.room!.chat.some((m) => m.who === 'Sala' && m.text.includes('ausente')))
  hub.disconnect(g)
})
