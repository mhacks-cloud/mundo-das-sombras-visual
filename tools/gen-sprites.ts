// Gera todos os sprites PNG do jogo em client/public/assets + manifest.json.
// Uso: node tools/gen-sprites.ts [--scene caminho.png]  (a prévia monta a sala como no primeiro turno)
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { Pix, strip } from './pix.ts'
import { mage, warrior, skeleton, portrait, POSES } from './art-chars.ts'
import * as E from './art-env.ts'
import { TW, TH, N, cellTop, cellCenter, isCanal, isBridge, BRIDGE, SCENE_W, SCENE_H, ORIGIN, WALL_H } from '../shared/layout.ts'

const OUT_DIR = join(import.meta.dirname, '..', 'client', 'public', 'assets')
mkdirSync(OUT_DIR, { recursive: true })

type Entry = { file: string; fw: number; fh: number; frames: number; ax: number; ay: number; names?: string[]; x?: number; y?: number }
const manifest: Record<string, Entry> = {}
const saved: Record<string, Pix> = {}

function save(name: string, frames: Pix[], ax: number, ay: number, names?: string[], extra: Partial<Entry> = {}) {
  const img = frames.length === 1 ? frames[0] : strip(frames)
  writeFileSync(join(OUT_DIR, name + '.png'), img.png())
  manifest[name] = { file: name + '.png', fw: frames[0].w, fh: frames[0].h, frames: frames.length, ax, ay, ...(names ? { names } : {}), ...extra }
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

writeFileSync(join(OUT_DIR, 'manifest.json'), JSON.stringify({ tile: { w: TW, h: TH }, sprites: manifest }, null, 1))
console.log(`${Object.keys(manifest).length} sprites gerados em ${OUT_DIR}`)

// ------------------------------------------------------------ prévia da cena
const sceneArg = process.argv.indexOf('--scene')
if (sceneArg > 0) {
  const scale = 4
  const scene = new Pix(SCENE_W, SCENE_H)
  scene.rect(0, 0, SCENE_W, SCENE_H, '#120c1a')
  const frame = (name: string, i: number) => {
    const m = manifest[name]
    const src = saved[name]
    const f = new Pix(m.fw, m.fh)
    for (let y = 0; y < m.fh; y++) for (let x = 0; x < m.fw; x++) { const c = src.get(i * m.fw + x, y); if (c[3]) f.set(x, y, c) }
    return f
  }
  const put = (name: string, i: number, x: number, y: number, flip = false) => {
    const m = manifest[name]
    scene.blit(frame(name, i), Math.round(x - (flip ? m.fw - m.ax : m.ax)), Math.round(y - m.ay), flip)
  }
  scene.blit(saved.walls, 0, manifest.walls.y!)
  for (let gy = 0; gy < N; gy++) for (let gx = 0; gx < N; gx++) {
    const t = cellTop(gx, gy)
    if (isCanal(gx, gy)) put('water', 0, t.x, t.y)
    else put('floor', (gx * 7 + gy * 13 + gx * gy) % FLOOR_VARIANTS, t.x, t.y)
    if (gy === N - 1) put('slab_l', (gx + gy) % 4, t.x - 16, t.y + 10)
    if (gx === N - 1) put('slab_r', isCanal(gx, gy) ? 4 : (gx * 3 + gy) % 4, t.x, t.y + 10)
  }
  const bt = cellTop(BRIDGE.x, BRIDGE.y)
  put('bridge', 0, bt.x, bt.y)
  const bc = cellCenter(0, 0)
  put('bell_frame', 0, bc.x, bc.y + 4)
  put('bell', 0, bc.x, bc.y + 4 - 46 + 11)
  const torch = (x: number, y: number) => { put('sconce', 0, x, y); put('flame', 1, x, y - 10) }
  torch(ORIGIN.x - 72, ORIGIN.y + 45 - 24)
  torch(ORIGIN.x + 72, ORIGIN.y + 45 - 24)
  for (const [gx, gy] of [[4, 2], [3, 2], [5, 2], [4, 1], [4, 3]]) { const t = cellTop(gx, gy); put('hl', 0, t.x, t.y) }
  const unit = (name: string, base: string, gx: number, gy: number, flip = false) => {
    const c = cellCenter(gx, gy)
    put(base, 0, c.x, c.y)
    put(name, 0, c.x, c.y + 3, flip)
  }
  unit('skeleton', 'base_red', 3, 2)
  unit('skeleton', 'base_red', 5, 2)
  unit('warrior', 'base_blue', 4, 5)
  unit('mage', 'base_blue', 3, 7)
  const big = new Pix(SCENE_W * scale, SCENE_H * scale)
  for (let y = 0; y < SCENE_H; y++) for (let x = 0; x < SCENE_W; x++) { const c = scene.get(x, y); if (c[3]) big.rect(x * scale, y * scale, scale, scale, c) }
  writeFileSync(process.argv[sceneArg + 1], big.png())
  console.log('prévia:', process.argv[sceneArg + 1], 'parede', WALL_H)
}
