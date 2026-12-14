// Fase 5: Assassino e Necromante, novos estados (marca, maldição, veneno, evasão), magias novas e migração das classes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  createBattle, heroUnit, enemyUnit, applyCast, advance, previewDamage, evaluate, takenFactor, current, shadowLanding, rangeCells, type Battle, type Unit,
} from '../shared/rules.ts'
import { planHero, planFor } from '../shared/ai.ts'
import { CLASSES, CLASS_ORDER, ENEMIES, ITEMS, TALENTS, SPELLS, MAX_LEVEL, newCharacter, normalizeCharacter, addXp, spriteOf, portraitOf, type Classe, type Character } from '../shared/data.ts'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const hero = (classe: Classe, level = 10, extra: Partial<Character> = {}) => ({ ...newCharacter('T', classe, 'violeta', level), tutorial: null, ...extra }) as Character
const skel = (id: string, x: number, y: number) => enemyUnit(id, ENEMIES.esqueleto, x, y)
function battle(h: Unit, enemies: Unit[]): Battle {
  const b = createBattle('t', 'caca', [h], enemies, 'cripta')
  return b
}

test('seis classes: nomes novos, ids salvos preservados e sprites/retratos no manifesto', () => {
  assert.deepEqual([...CLASS_ORDER].sort(), ['arqueiro', 'assassino', 'clerigo', 'mago', 'necromante', 'paladino'])
  assert.equal(CLASSES.paladino.name, 'Cavaleiro')
  assert.equal(CLASSES.clerigo.name, 'Healer')
  // save antigo de paladino/clérigo continua carregando com o mesmo id
  const old = { ...newCharacter('Antigo', 'paladino', 'azul', 12), tutorial: null } as Character
  normalizeCharacter(old)
  assert.equal(old.classe, 'paladino')
  const manifest = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'client', 'public', 'assets', 'manifest.json'), 'utf8'))
  for (const c of CLASS_ORDER) {
    assert.equal(ITEMS[CLASSES[c].equipment.arma].classes?.[0], c, 'arma inicial da classe')
    for (const look of ['violeta', 'azul', 'verde'] as const) {
      const sp = spriteOf(c, look), pt = portraitOf(c, look)
      assert.ok(manifest.sprites[sp], 'sprite ' + sp)
      assert.ok(manifest.sprites[pt], 'retrato ' + pt)
      const m = manifest.sprites[sp]
      for (const a of ['idle', 'walk', 'atk', 'cast', 'hurt', 'down']) assert.ok(m.anims[a]?.length >= 2, `${sp}: animação ${a}`)
      assert.ok(existsSync(join(import.meta.dirname, '..', 'client', 'public', 'assets', m.file)), 'arquivo ' + m.file)
    }
    for (const s of [CLASSES[c].basic, ...CLASSES[c].spells]) assert.ok(manifest.sprites[SPELLS[s].icon], 'ícone ' + SPELLS[s].icon)
    assert.equal(TALENTS.filter((t) => t.classe === c).length, 6, 'seis talentos por classe')
  }
})

test('Assassino: marca deixa a punhalada crítica; flanco também; passo sombrio reaparece pelas costas com evasão', () => {
  const a = heroUnit('p', hero('assassino'), 3, 3)
  const e1 = skel('e1', 3, 1), e2 = skel('e2', 6, 1)
  const b = battle(a, [e1, e2])
  const normal = previewDamage(b, a, 'punhalada', { ...e1, x: 3, y: 2 })
  // marca à distância
  const ev = applyCast(b, a, 'marca_sombria', 3, 1)
  const hit = (ev[0] as any).hits[0]
  assert.ok(hit.marked >= 2 && e1.marked === hit.marked)
  // reaparece atrás do alvo (lado oposto ao assassino): (3,0)
  b.acted = false
  assert.deepEqual(shadowLanding(b, a, e1), [3, 0])
  const blink = applyCast(b, a, 'passo_sombrio', 3, 1)
  assert.equal(blink[0].k, 'blink')
  assert.deepEqual([a.x, a.y], [3, 0])
  assert.equal(a.evade, 1, 'evasão depois do passo sombrio')
  assert.equal(b.acted, false, 'passo sombrio não gasta a ação')
  const crit = previewDamage(b, a, 'punhalada', e1)
  assert.ok(crit > normal, `crítico (${crit}) maior que o normal (${normal})`)
  const stab = applyCast(b, a, 'punhalada', 3, 1)
  assert.equal((stab[0] as any).hits[0].crit, true)
  // evasão: o próximo golpe passa de raspão
  const eb = createBattle('t2', 'caca', [a], [skel('x', 4, 0)], 'cripta')
  eb.turn = 1
  const hp0 = a.hp
  const counter = applyCast(eb, eb.units[1], 'corte', a.x, a.y)
  assert.equal((counter[0] as any).hits[0].dodged, true)
  assert.equal(a.hp, hp0)
  assert.equal(a.evade, 0)
  // flanco: aliado colado do outro lado do alvo também é crítico
  const f = heroUnit('p', hero('assassino'), 2, 2)
  const ally = heroUnit('q', hero('paladino'), 4, 2)
  const t = skel('t', 3, 2)
  const fb = createBattle('t3', 'caca', [f, ally], [t], 'cripta')
  const r = applyCast(fb, f, 'punhalada', 3, 2)
  assert.equal((r[0] as any).hits[0].crit, true, 'flanqueado')
})

test('Necromante: ergue um servo que entra na ordem logo depois dele e luta sozinho; toque espectral drena; maldição +25%', () => {
  const n = heroUnit('p', hero('necromante'), 3, 6)
  n.hp = n.hpMax - 10
  const e1 = skel('e1', 3, 2), e2 = skel('e2', 4, 2)
  const b = battle(n, [e1, e2])
  assert.ok(rangeCells(n, 'erguer_servo', b).length > 0)
  const ev = applyCast(b, n, 'erguer_servo', 3, 5)
  assert.equal(ev[0].k, 'summon')
  const sv = b.units.find((u) => u.master === n.id)!
  assert.equal(sv.kind, 'summon')
  assert.equal(b.order[b.order.indexOf(n.id) + 1], sv.id, 'servo age logo depois do necromante')
  assert.equal(evaluate(b, n, 'erguer_servo', 2, 5).ok, false, 'um servo por vez')
  advance(b)
  assert.equal(current(b)!.id, sv.id)
  const plan = planFor(b, sv)
  assert.ok(plan.steps.some((s) => s.type === 'move'), 'servo avança sozinho')
  // drena
  b.turn = 0; b.acted = false
  const hp0 = n.hp
  e1.y = 3 // a 3 casas do necromante
  const t2 = applyCast(b, n, 'toque_espectral', 3, 3)
  assert.ok((t2[0] as any).drain?.heal > 0, 'vida volta')
  assert.equal(n.hp, hp0 + (t2[0] as any).drain.heal)
  // maldição
  b.acted = false
  const before = takenFactor(b, e2)
  applyCast(b, n, 'maldicao', 4, 3) // cruz centrada em (4,3) cobre o esqueleto em (4,2)
  assert.ok(e2.cursed && e2.cursed >= 2)
  assert.equal(Math.round((takenFactor(b, e2) / before) * 100), 125)
})

test('veneno da Flecha de Espinhos tira vida no começo do turno do alvo; Meteoro acerta o quadrado', () => {
  const a = heroUnit('p', hero('arqueiro', 12, { learned: ['tiro_perfurante', 'passo_agil', 'flecha_venenosa'], prepared: ['flecha_venenosa', 'passo_agil'] }), 3, 6)
  const e = skel('e1', 3, 2)
  const b = battle(a, [e])
  applyCast(b, a, 'flecha_venenosa', 3, 2)
  assert.ok(e.poison && e.poison.turns === 3)
  const hp = e.hp
  const evs = advance(b)
  const pz = evs.find((x) => x.k === 'poison') as any
  assert.ok(pz && pz.hit.dmg > 0)
  assert.equal(e.hp, hp - pz.hit.dmg)
  const m = heroUnit('m', hero('mago', 20, { learned: ['tempestade', 'barreira', 'lanca_gelo', 'meteoro'], prepared: ['meteoro', 'tempestade'] }), 3, 6)
  const mb = battle(m, [skel('a', 2, 2), skel('b', 4, 3), skel('c', 3, 2), skel('d', 6, 0)])
  const r = applyCast(mb, m, 'meteoro', 3, 2)
  assert.equal((r[0] as any).hits.length, 3, 'quadrado 3×3 pega os três de perto e não o distante')
})

test('patrulha: assassino e necromante decidem com as próprias habilidades', () => {
  const a = heroUnit('p', hero('assassino'), 3, 6)
  const b = battle(a, [skel('e1', 3, 1), skel('e2', 6, 0)])
  const p1 = planHero(b, a)
  assert.ok(p1.steps.some((s) => s.type === 'cast' && (s.spell === 'marca_sombria' || s.spell === 'passo_sombrio')), p1.reason)
  const n = heroUnit('n', hero('necromante'), 3, 6)
  const nb = battle(n, [skel('e1', 3, 1)])
  const p2 = planHero(nb, n)
  assert.ok(p2.steps.some((s) => s.type === 'cast' && s.spell === 'erguer_servo'), p2.reason)
})

test('progressão até o nível 100', () => {
  const c = hero('mago', 1)
  for (let i = 0; i < 400; i++) addXp(c, 50_000)
  assert.equal(c.level, MAX_LEVEL)
})
