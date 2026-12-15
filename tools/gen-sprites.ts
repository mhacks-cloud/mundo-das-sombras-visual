// Gera todos os sprites PNG do jogo em client/public/assets + manifest.json.
// Uso: node tools/gen-sprites.ts [--scene caminho.png]  (a prévia monta a sala como no primeiro turno)
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { Pix, strip } from './pix.ts'
import { mage, warrior, skeleton, portrait, POSES } from './art-chars.ts'
import * as E from './art-env.ts'
import * as W from './art-world.ts'
import * as C from './art-creatures.ts'
import * as K from './art-classes.ts'
import * as F from './art-fase5.ts'
import * as BR from './art-breu.ts'
import * as CM from './art-cemiterio.ts'
import * as CR from './art-cristal.ts'
import * as PN from './art-pantano.ts'
import * as IV from './art-inverno.ts'
import * as DS from './art-deserto.ts'
import { TW, TH } from '../shared/layout.ts'
import { ITEMS } from '../shared/data.ts'

const OUT_DIR = join(import.meta.dirname, '..', 'client', 'public', 'assets')
mkdirSync(OUT_DIR, { recursive: true })

type Entry = { file: string; fw: number; fh: number; frames: number; ax: number; ay: number; names?: string[]; x?: number; y?: number; category?: string }
const manifest: Record<string, Entry> = {}
const saved: Record<string, Pix> = {}

// cada recurso vai para a pasta da sua categoria (o manifesto central guarda o caminho)
export const CATEGORIES = ['characters', 'monsters', 'bosses', 'tilesets', 'environment', 'effects', 'animations', 'icons', 'equipment', 'portraits', 'ui', 'audio'] as const
const CHARS = /^(mage|mage_guest|mage_verde|warrior|merchant|scout|smith|paladin|ranger|cleric)(_azul|_verde)?$/
const MONSTERS = new Set(['skeleton', 'wolf', 'spider', 'bat', 'sentinel', 'archer', 'slag', 'spark_imp'])
const BOSSES = new Set(['spider_mother', 'golem', 'warden', 'bell_golem'])
const TILES = /^(floor|slab_|water|grass_vila|trail_vila|forge_plate|forge_warn|forge_safe|seal|rail|walls|path_breu|mud_breu|plank_breu|stone_cem|pit_cem|chasm_cri|lake_cri|swamp_pan|toxic_pan)/
const UI = new Set(['hl', 'base_blue', 'base_red', 'base_gold', 'marker'])
const EFFECTS = new Set(['leaf', 'bolt', 'spark', 'slash', 'dart', 'ice_shard', 'ice_block', 'shield', 'flame', 'flame_blue', 'forge_fire', 'web', 'charge', 'arrow', 'web_shot', 'dust', 'taunt', 'wisp'])
export function categoryOf(name: string): (typeof CATEGORIES)[number] {
  if (name.startsWith('portrait')) return 'portraits'
  if (name.startsWith('icon_')) return 'icons'
  if (name.startsWith('item_')) return 'equipment'
  if (CHARS.test(name)) return 'characters'
  if (MONSTERS.has(name)) return 'monsters'
  if (BOSSES.has(name)) return 'bosses'
  if (UI.has(name)) return 'ui'
  if (EFFECTS.has(name)) return 'effects'
  if (TILES.test(name)) return 'tilesets'
  return 'environment'
}

function save(name: string, frames: Pix[], ax: number, ay: number, names?: string[], extra: Partial<Entry> = {}) {
  const img = frames.length === 1 ? frames[0] : strip(frames)
  const category = categoryOf(name)
  const file = category + '/' + name + '.png'
  mkdirSync(dirname(join(OUT_DIR, file)), { recursive: true })
  writeFileSync(join(OUT_DIR, file), img.png())
  manifest[name] = { file, fw: frames[0].w, fh: frames[0].h, frames: frames.length, ax, ay, ...(names ? { names } : {}), ...extra, category }
  saved[name] = img
}

// personagens
save('mage', POSES.map((p) => mage(p)), 16, 42, POSES)
save('mage_guest', POSES.map((p) => mage(p, 'guest')), 16, 42, POSES)
save('warrior', POSES.map((p) => warrior(p)), 16, 42, POSES)
save('skeleton', POSES.map((p) => skeleton(p)), 14, 36, POSES)
save('portrait', [portrait()], 0, 0)

// cenário
const FLOOR_VARIANTS = 8
save('floor', Array.from({ length: FLOOR_VARIANTS }, (_, i) => E.floorTile(i)), 16, 0)
save('slab_l', [0, 1, 2, 3].map((v) => E.slabLeft(v)), 0, 0)
save('slab_r', [0, 1, 2, 3].map((v) => E.slabRight(v)).concat([E.slabRight(0, true)]), 0, 0)
save('water', [0, 1, 2, 3].map((f) => E.waterTile(f)), 16, 0)
save('bridge', [E.bridge()], E.BRIDGE_ANCHOR.x, E.BRIDGE_ANCHOR.y)
const w = E.walls()
save('walls', [w.pix], 0, 0, undefined, { x: w.ox, y: w.oy })
save('bell_frame', [E.bellFrame()], 21, 46)
save('bell', [E.bell()], 9, 0)
save('sconce', [E.sconce()], 6, 13)
save('flame', [0, 1, 2, 3].map((f) => E.flame(f)), 6, 13)
save('base_blue', [E.base('blue')], 14, 6)
save('base_red', [E.base('red')], 14, 6)
save('base_gold', [E.base('gold')], 14, 6)
const HL = ['aoe', 'range', 'dot', 'move', 'ping', 'cursor', 'reach', 'ally'] as const
save('hl', HL.map((k) => E.highlight(k)), 16, 0, [...HL])

// efeitos
save('bolt', [0, 1, 2].map((f) => E.bolt(f)), 10, 80)
save('spark', [0, 1, 2, 3].map((f) => E.spark(f)), 14, 10)
save('slash', [0, 1, 2].map((f) => E.slash(f)), 12, 12)
save('dart', [E.dart()], 5, 5)
save('ice_shard', [E.iceShard()], 8, 3)
save('ice_block', [E.iceBlock()], 13, 32)
save('shield', [0, 1].map((f) => E.shieldBubble(f)), 15, 38)

// ícones e itens
for (const k of ['tempestade', 'barreira', 'lanca_gelo', 'dardo'] as const) save('icon_' + k, [E.icon(k)], 0, 0)
for (const k of ['cajado_aprendiz', 'cajado_sino', 'tunica_arcana', 'manto_ossos', 'costela_antiga', 'cranio_runico', 'ouro', 'xp']) save('item_' + k, [E.item(k)], 0, 0)
for (const k of Object.keys(ITEMS)) {
  if (manifest['item_' + k]) continue
  const pix = C.item2(k) ?? K.item3(k) ?? F.item4(k) ?? BR.item5(k) ?? CM.item6(k) ?? CR.item7(k) ?? PN.item8(k) ?? IV.item9(k) ?? DS.item10(k)
  if (!pix) throw new Error('item sem ícone: ' + k)
  save('item_' + k, [pix], 0, 0)
}

// aparências do mago e retratos
save('mage_verde', POSES.map((p) => C.mageLook(p, 'verde')), 16, 42, POSES)
save('portrait_azul', [C.portraitOf(mage('idle0', 'guest'), ['#1b2a42', '#16233a'])], 0, 0)
save('portrait_verde', [C.portraitOf(C.mageLook('idle0', 'verde'), ['#1b3324', '#162b1e'])], 0, 0)

// classes novas: três aparências e retratos
const PORTRAIT_BG: Record<string, [string, string]> = { base: ['#3a1a1e', '#2a1216'], azul: ['#1b2a42', '#16233a'], verde: ['#1b3324', '#162b1e'] }
for (const [name, fn] of [['paladin', K.paladin], ['ranger', K.ranger], ['cleric', K.cleric]] as const)
  for (const look of ['base', 'azul', 'verde'] as const) {
    const id = look === 'base' ? name : name + '_' + look
    save(id, POSES.map((p) => fn(p, look)), 16, 42, POSES)
    save('portrait_' + id, [C.portraitOf(fn('idle0', look), PORTRAIT_BG[look])], 0, 0)
  }
for (const k of ['espadada', 'erguer_escudo', 'provocar', 'disparo', 'tiro_perfurante', 'passo_agil', 'luz', 'cura', 'selo', 'alavanca']) save('icon_' + k, [K.classIcon(k)], 0, 0)
for (const k of ['punhalada', 'passo_sombrio', 'marca_sombria', 'toque_espectral', 'erguer_servo', 'maldicao', 'meteoro', 'flecha_venenosa']) save('icon_' + k, [F.spellIcon(k)], 0, 0)

// criaturas
save('wolf', POSES.map((p) => C.wolf(p)), 17, 24, POSES)
save('spider', POSES.map((p) => C.spider(p)), 15, 20, POSES)
save('spider_mother', POSES.map((p) => C.spiderMother(p)), 21, 29, POSES)
save('bat', POSES.map((p) => C.bat(p)), 14, 27, POSES)
save('golem', POSES.map((p) => C.golem(p)), 19, 44, POSES)
save('sentinel', POSES.map((p) => C.sentinel(p)), 15, 40, POSES)
save('archer', POSES.map((p) => C.archer(p)), 15, 38, POSES)
save('warden', POSES.map((p) => C.warden(p)), 17, 46, POSES)
// NPCs da vila
save('merchant', [0, 1].map((f) => C.merchant(f)), 16, 42, ['idle0', 'idle1'])
save('scout', [0, 1].map((f) => C.scout(f)), 16, 42, ['idle0', 'idle1'])
save('smith', [0, 1].map((f) => K.smith(f)), 16, 42, ['idle0', 'idle1'])
// Fundição
save('slag', POSES.map((p) => K.slag(p)), 16, 34, POSES)
save('spark_imp', POSES.map((p) => K.sparkImp(p)), 14, 31, POSES)
save('bell_golem', POSES.map((p) => K.bellGolem(p)), 22, 50, POSES)
save('floor_fundicao', [0, 1, 2, 3, 4, 5].map((v) => K.foundryTile(v)), 16, 0)
save('forge_plate', [K.forgePlate()], 16, 0)
save('forge_warn', [0, 1].map((f) => K.forgeWarn(f)), 16, 0)
save('forge_safe', [K.forgeSafe()], 16, 0)
save('forge_fire', [0, 1, 2].map((f) => K.forgeFire(f)), 16, 26)
save('lever', [0, 1].map((f) => K.lever(f)), 12, 26)
save('furnace', [K.furnace()], 17, 40)
save('seal', [K.sealTile()], 16, 0)
save('taunt', [K.tauntMark()], 6, 14)

// cenários das regiões e da vila
save('floor_bosque', [0, 1, 2, 3, 4, 5].map((v) => W.grassTile(v)), 16, 0)
save('floor_mina', [0, 1, 2, 3, 4, 5].map((v) => W.rockTile(v)), 16, 0)
save('floor_ruinas', [0, 1, 2, 3, 4, 5].map((v) => W.flagTile(v)), 16, 0)
save('floor_vila', [0, 1, 2, 3, 4, 5].map((v) => W.cobbleTile(v)), 16, 0)
save('grass_vila', [0, 1, 2, 3, 4, 5].map((v) => W.grassTile(v, true)), 16, 0)
save('trail_vila', [0, 1, 2, 3].map((v) => W.trailTile(v)), 16, 0)
save('rail', [W.railOverlay()], 16, 0)
for (const t of ['bosque', 'mina', 'ruinas', 'vila', 'fundicao'] as const) {
  save('slab_l_' + t, [0, 1, 2, 3].map((v) => W.slab(t, 'l', v)), 0, 0)
  save('slab_r_' + t, [0, 1, 2, 3].map((v) => W.slab(t, 'r', v)), 0, 0)
  const bd = W.backdrop(t === 'vila' ? 10 : 8, t)
  save('walls_' + t, [bd.pix], 0, 0, undefined, { x: 0, y: bd.oy })
}
save('tree', [0, 1, 2, 3].map((v) => W.tree(v)), W.TREE_ANCHOR.x, W.TREE_ANCHOR.y)
// Bosque do Breu (fase 5): pisos modulares, lama animada, fundo de mata, objetos com profundidade
save('floor_breu', [0, 1, 2, 3, 4, 5].map((v) => BR.mossTile(v)), 16, 0)
save('path_breu', [0, 1, 2, 3].map((v) => BR.pathTile(v)), 16, 0)
save('mud_breu', [0, 1, 2, 3].map((f) => BR.mudTile(f)), 16, 0)
save('plank_breu', [BR.plankTile()], 16, 0)
{
  const dark = (px: Pix) => { px.map((_x, _y, c) => (c[3] ? [Math.round(c[0] * 0.62), Math.round(c[1] * 0.7), Math.round(c[2] * 0.66), c[3]] : undefined)); return px }
  save('slab_l_breu', [0, 1, 2, 3].map((v) => dark(W.slab('bosque', 'l', v))), 0, 0)
  save('slab_r_breu', [0, 1, 2, 3].map((v) => dark(W.slab('bosque', 'r', v))), 0, 0)
  const bd = BR.breuBackdrop(8)
  save('walls_breu', [bd.pix], 0, 0, undefined, { x: 0, y: bd.oy })
}
save('breu_tree', [0, 1, 2, 3].map((v) => BR.breuTree(v)), BR.BREU_TREE_ANCHOR.x, BR.BREU_TREE_ANCHOR.y)
save('breu_stump', [BR.stump()], 15, 20)
save('breu_rock', [0, 1].map((v) => BR.boulder(v)), 17, 26)
save('breu_mush', [0, 1, 2].map((v) => BR.mushrooms(v)), 13, 21)
save('breu_thorn', [0, 1].map((v) => BR.thorns(v)), 17, 24)
save('breu_ruin', [0, 1].map((v) => BR.ruinPillar(v)), BR.RUIN_ANCHOR.x, BR.RUIN_ANCHOR.y)
save('breu_heart', [0, 1].map((f) => BR.heartTree(f)), BR.HEART_ANCHOR.x, BR.HEART_ANCHOR.y)
save('leaf', [0, 1, 2].map((v) => BR.leaf(v)), 2, 1)
// Cemitério dos Esquecidos (fase 5, zona 2)
save('floor_cemiterio', [0, 1, 2, 3, 4, 5].map((v) => CM.graveTile(v)), 16, 0)
save('stone_cem', [0, 1, 2, 3].map((v) => CM.stoneTile(v)), 16, 0)
save('pit_cem', [0, 1, 2].map((v) => CM.pitTile(v)), 16, 0)
{
  const cold = (px: Pix) => { px.map((_x, _y, c) => (c[3] ? [Math.round(c[0] * 0.58), Math.round(c[1] * 0.62), Math.round(c[2] * 0.74), c[3]] : undefined)); return px }
  save('slab_l_cemiterio', [0, 1, 2, 3].map((v) => cold(W.slab('ruinas', 'l', v))), 0, 0)
  save('slab_r_cemiterio', [0, 1, 2, 3].map((v) => cold(W.slab('ruinas', 'r', v))), 0, 0)
  const bd = CM.cemBackdrop(8)
  save('walls_cemiterio', [bd.pix], 0, 0, undefined, { x: 0, y: bd.oy })
}
save('cem_tree', [0, 1, 2].map((v) => CM.cemTree(v)), CM.CEM_TREE_ANCHOR.x, CM.CEM_TREE_ANCHOR.y)
save('cem_grave_tall', [0, 1, 2].map((v) => CM.graveTall(v)), CM.GRAVE_TALL_ANCHOR.x, CM.GRAVE_TALL_ANCHOR.y)
save('cem_grave', [0, 1, 2, 3].map((v) => CM.grave(v)), CM.GRAVE_ANCHOR.x, CM.GRAVE_ANCHOR.y)
save('cem_open_grave', [0, 1].map((v) => CM.openGrave(v)), CM.OPEN_GRAVE_ANCHOR.x, CM.OPEN_GRAVE_ANCHOR.y)
save('cem_candles', [0, 1].map((v) => CM.candles(v)), CM.CANDLES_ANCHOR.x, CM.CANDLES_ANCHOR.y)
save('cem_statue', [0, 1].map((v) => CM.statue(v)), CM.STATUE_ANCHOR.x, CM.STATUE_ANCHOR.y)
save('cem_pew', [0, 1].map((v) => CM.pew(v)), CM.PEW_ANCHOR.x, CM.PEW_ANCHOR.y)
save('cem_mausoleum', [0, 1].map((f) => CM.mausoleum(f)), CM.MAUSOLEUM_ANCHOR.x, CM.MAUSOLEUM_ANCHOR.y)
save('cem_altar', [0, 1].map((f) => CM.altar(f)), CM.ALTAR_ANCHOR.x, CM.ALTAR_ANCHOR.y)
save('cem_branches', [0, 1].map((v) => CM.cemBranches(v)), 0, 0)
save('cem_fence', [0, 1].map((v) => CM.cemFence(v)), 26, 32)
save('wisp', [0, 1].map((v) => CM.wisp(v)), 3, 3)
// Minas de Cristal (fase 5, zona 3)
save('floor_cristal', [0, 1, 2, 3, 4, 5].map((v) => CR.rockTile(v)), 16, 0)
save('chasm_cri', [0, 1].map((v) => CR.chasmTile(v)), 16, 0)
save('lake_cri', [0, 1, 2, 3].map((f) => CR.lakeTile(f)), 16, 0)
{
  const cave = (px: Pix) => { px.map((_x, _y, c) => (c[3] ? [Math.round(c[0] * 0.62), Math.round(c[1] * 0.6), Math.round(c[2] * 0.72), c[3]] : undefined)); return px }
  save('slab_l_cristal', [0, 1, 2, 3].map((v) => cave(W.slab('ruinas', 'l', v))), 0, 0)
  save('slab_r_cristal', [0, 1, 2, 3].map((v) => cave(W.slab('ruinas', 'r', v))), 0, 0)
  const bd = CR.cristalBackdrop(8)
  save('walls_cristal', [bd.pix], 0, 0, undefined, { x: 0, y: bd.oy })
}
save('cri_crystal_tall', [0, 1, 2].map((v) => CR.crystalTall(v)), CR.CRYSTAL_TALL_ANCHOR.x, CR.CRYSTAL_TALL_ANCHOR.y)
save('cri_crystal', [0, 1, 2].map((v) => CR.crystal(v)), CR.CRYSTAL_ANCHOR.x, CR.CRYSTAL_ANCHOR.y)
save('cri_beam', [0, 1].map((v) => CR.beam(v)), CR.BEAM_ANCHOR.x, CR.BEAM_ANCHOR.y)
save('cri_ore', [0, 1].map((v) => CR.ore(v)), CR.ORE_ANCHOR.x, CR.ORE_ANCHOR.y)
save('cri_cart', [0, 1].map((v) => CR.cart(v)), CR.CART_ANCHOR.x, CR.CART_ANCHOR.y)
save('cri_lamp', [0, 1].map((v) => CR.lamp(v)), CR.LAMP_ANCHOR.x, CR.LAMP_ANCHOR.y)
save('cri_geode', [0, 1].map((f) => CR.geode(f)), CR.GEODE_ANCHOR.x, CR.GEODE_ANCHOR.y)
save('cri_stalactites', [0, 1].map((v) => CR.stalactites(v)), 0, 0)
save('cri_front', [0, 1].map((v) => CR.cristalFront(v)), 26, 32)
// Pântano da Corrupção (fase 5, zona 4)
save('floor_pantano', [0, 1, 2, 3, 4, 5].map((v) => PN.mudTile(v)), 16, 0)
save('swamp_pan', [0, 1, 2, 3].map((f) => PN.swampTile(f)), 16, 0)
save('toxic_pan', [0, 1, 2, 3].map((f) => PN.toxicTile(f)), 16, 0)
{
  const rot = (px: Pix) => { px.map((_x, _y, c) => (c[3] ? [Math.round(c[0] * 0.55), Math.round(c[1] * 0.62), Math.round(c[2] * 0.45), c[3]] : undefined)); return px }
  save('slab_l_pantano', [0, 1, 2, 3].map((v) => rot(W.slab('bosque', 'l', v))), 0, 0)
  save('slab_r_pantano', [0, 1, 2, 3].map((v) => rot(W.slab('bosque', 'r', v))), 0, 0)
  const bd = PN.pantanoBackdrop(8)
  save('walls_pantano', [bd.pix], 0, 0, undefined, { x: 0, y: bd.oy })
}
save('pan_tree', [0, 1, 2].map((v) => PN.deadTree(v)), PN.TREE_ANCHOR.x, PN.TREE_ANCHOR.y)
save('pan_totem', [0, 1].map((v) => PN.totem(v)), PN.TOTEM_ANCHOR.x, PN.TOTEM_ANCHOR.y)
save('pan_rock', [0, 1].map((v) => PN.rock(v)), PN.ROCK_ANCHOR.x, PN.ROCK_ANCHOR.y)
save('pan_reeds', [0, 1].map((v) => PN.reeds(v)), PN.REEDS_ANCHOR.x, PN.REEDS_ANCHOR.y)
save('pan_shrooms', [0, 1].map((v) => PN.shrooms(v)), PN.SHROOMS_ANCHOR.x, PN.SHROOMS_ANCHOR.y)
save('pan_log', [0, 1].map((v) => PN.log(v)), PN.LOG_ANCHOR.x, PN.LOG_ANCHOR.y)
save('pan_hut', [0, 1].map((f) => PN.hut(f)), PN.HUT_ANCHOR.x, PN.HUT_ANCHOR.y)
save('pan_moss', [0, 1].map((v) => PN.hangingMoss(v)), 0, 0)
save('pan_front', [0, 1].map((v) => PN.pantanoFront(v)), 26, 36)
// Montanhas do Inverno Eterno (fase 5, zona 5)
save('floor_inverno', [0, 1, 2, 3, 4, 5].map((v) => IV.snowTile(v)), 16, 0)
save('chasm_inv', [0, 1].map((v) => IV.chasmTile(v)), 16, 0)
{
  const frost = (px: Pix) => { px.map((_x, _y, c) => (c[3] ? [Math.round(c[0] * 0.7), Math.round(c[1] * 0.76), Math.round(c[2] * 0.95), c[3]] : undefined)); return px }
  save('slab_l_inverno', [0, 1, 2, 3].map((v) => frost(W.slab('ruinas', 'l', v))), 0, 0)
  save('slab_r_inverno', [0, 1, 2, 3].map((v) => frost(W.slab('ruinas', 'r', v))), 0, 0)
  const bd = IV.invernoBackdrop(8)
  save('walls_inverno', [bd.pix], 0, 0, undefined, { x: 0, y: bd.oy })
}
save('inv_pine', [0, 1, 2].map((v) => IV.pine(v)), IV.PINE_ANCHOR.x, IV.PINE_ANCHOR.y)
save('inv_pillar', [0, 1].map((v) => IV.icePillar(v)), IV.PILLAR_ANCHOR.x, IV.PILLAR_ANCHOR.y)
save('inv_rock', [0, 1].map((v) => IV.rock(v)), IV.ROCK_ANCHOR.x, IV.ROCK_ANCHOR.y)
save('inv_drift', [0, 1].map((v) => IV.drift(v)), IV.DRIFT_ANCHOR.x, IV.DRIFT_ANCHOR.y)
save('inv_column', [0, 1].map((v) => IV.column(v)), IV.COLUMN_ANCHOR.x, IV.COLUMN_ANCHOR.y)
save('inv_brazier', [0, 1].map((f) => IV.brazier(f)), IV.BRAZIER_ANCHOR.x, IV.BRAZIER_ANCHOR.y)
save('inv_gate', [0, 1].map((f) => IV.gate(f)), IV.GATE_ANCHOR.x, IV.GATE_ANCHOR.y)
save('inv_icicles', [0, 1].map((v) => IV.icicles(v)), 0, 0)
save('inv_front', [0, 1].map((v) => IV.invernoFront(v)), 26, 34)
// Deserto dos Reis Perdidos (fase 5, zona 6)
save('floor_deserto', [0, 1, 2, 3, 4, 5].map((v) => DS.sandTile(v)), 16, 0)
save('floor_tumba', [0, 1, 2, 3].map((v) => DS.tombTile(v)), 16, 0)
save('oasis_des', [0, 1, 2, 3].map((f) => DS.oasisTile(f)), 16, 0)
save('qsand_des', [0, 1, 2, 3].map((f) => DS.quicksandTile(f)), 16, 0)
save('slab_des', [DS.stoneSlab()], 16, 0)
{
  const sun = (px: Pix) => { px.map((_x, _y, c) => (c[3] ? [Math.round(c[0] * 0.9), Math.round(c[1] * 0.72), Math.round(c[2] * 0.5), c[3]] : undefined)); return px }
  save('slab_l_deserto', [0, 1, 2, 3].map((v) => sun(W.slab('ruinas', 'l', v))), 0, 0)
  save('slab_r_deserto', [0, 1, 2, 3].map((v) => sun(W.slab('ruinas', 'r', v))), 0, 0)
  const bd = DS.desertoBackdrop(8)
  save('walls_deserto', [bd.pix], 0, 0, undefined, { x: 0, y: bd.oy })
  const bt = DS.tumbaBackdrop(8)
  save('walls_tumba', [bt.pix], 0, 0, undefined, { x: 0, y: bt.oy })
}
save('des_obelisk', [0, 1].map((v) => DS.obelisk(v)), DS.OBELISK_ANCHOR.x, DS.OBELISK_ANCHOR.y)
save('des_palm', [0, 1, 2].map((v) => DS.palm(v)), DS.PALM_ANCHOR.x, DS.PALM_ANCHOR.y)
save('des_statue', [0, 1].map((v) => DS.statue(v)), DS.STATUE_ANCHOR.x, DS.STATUE_ANCHOR.y)
save('des_rock', [0, 1].map((v) => DS.rock(v)), DS.ROCK_ANCHOR.x, DS.ROCK_ANCHOR.y)
save('des_dune', [0, 1].map((v) => DS.dune(v)), DS.DUNE_ANCHOR.x, DS.DUNE_ANCHOR.y)
save('des_sarcophagus', [0, 1].map((v) => DS.sarcophagus(v)), DS.SARCOPHAGUS_ANCHOR.x, DS.SARCOPHAGUS_ANCHOR.y)
save('des_jars', [0, 1].map((v) => DS.jars(v)), DS.JARS_ANCHOR.x, DS.JARS_ANCHOR.y)
save('des_throne', [0, 1].map((f) => DS.throne(f)), DS.THRONE_ANCHOR.x, DS.THRONE_ANCHOR.y)
save('des_top', [0, 1].map((v) => DS.desTop(v)), 0, 0)
save('des_front', [0, 1].map((v) => DS.desFront(v)), 26, 32)
save('breu_canopy', [0, 1].map((v) => BR.canopy(v)), 0, 0)
save('breu_fern', [0, 1].map((v) => BR.fern(v)), 24, 30)
save('log', [0, 1, 2, 3].map((k) => W.logPiece(k)), W.LOG_ANCHOR.x, W.LOG_ANCHOR.y)
save('cart', [W.cart()], W.CART_ANCHOR.x, W.CART_ANCHOR.y)
save('pillar', [0, 1].map((v) => W.pillar(v)), W.PILLAR_ANCHOR.x, W.PILLAR_ANCHOR.y)
save('rubble', [W.rubble()], W.RUBBLE_ANCHOR.x, W.RUBBLE_ANCHOR.y)
{ const b = W.workshop(); save('workshop', [b.pix], b.ax, b.ay) }
{ const b = W.stall(); save('stall', [b.pix], b.ax, b.ay) }
save('forge', [W.forge()], W.BOX_ANCHOR.x, W.BOX_ANCHOR.y)
save('anvil', [W.anvil()], 12, 18)
save('village_bell', [W.villageBell()], W.VBELL_ANCHOR.x, W.VBELL_ANCHOR.y)
save('village_bell_new', [K.villageBellNew(W.villageBell())], W.VBELL_ANCHOR.x, W.VBELL_ANCHOR.y)
save('crates', [W.crates()], 15, 26)
save('well', [W.well()], W.WELL_ANCHOR.x, W.WELL_ANCHOR.y)
save('barrels', [W.barrels()], 15, 26)
save('lantern', [W.lantern()], 6, 2)
save('flame_blue', [0, 1, 2, 3].map((f) => W.flameBlue(f)), 6, 13)
save('marker', [W.marker()], 4, 8)
// efeitos das regiões
save('web', [W.webOverlay()], 14, 7)
save('charge', [W.chargeTile()], 16, 0)
save('arrow', [W.arrow()], 7, 2)
save('web_shot', [W.webShot()], 5, 5)
save('dust', [0, 1, 2].map((f) => W.dust(f)), 12, 8)

// sprites recortados das referências (tools/refs/bake_anims.py): personagens, monstros, retratos e efeitos
const BAKED = join(import.meta.dirname, '..', 'art', 'baked.json')
if (existsSync(BAKED)) {
  const baked = JSON.parse(readFileSync(BAKED, 'utf8')) as Record<string, Entry>
  for (const [k, v] of Object.entries(baked)) manifest[k] = v
}
// ajustes finos feitos na ferramenta de sprites (client/sprites.html → "Copiar JSON")
const TUNING = join(import.meta.dirname, '..', 'art', 'sprite-tuning.json')
if (existsSync(TUNING)) {
  const tune = JSON.parse(readFileSync(TUNING, 'utf8')) as Record<string, Partial<Entry>>
  for (const [k, v] of Object.entries(tune)) if (manifest[k]) manifest[k] = { ...manifest[k], ...v }
}
for (const c of CATEGORIES) mkdirSync(join(OUT_DIR, c), { recursive: true })
writeFileSync(join(OUT_DIR, 'manifest.json'), JSON.stringify({ version: 2, tile: { w: TW, h: TH }, categories: CATEGORIES, sprites: manifest }, null, 1))
console.log(`${Object.keys(manifest).length} sprites gerados em ${OUT_DIR}`)

