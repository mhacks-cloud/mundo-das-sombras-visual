// Deserto dos Reis Perdidos (fase 5, zona 6): areia ocre com marcas de vento, lajes de arenito das tumbas, água do
// oásis e areia movediça animadas, laje de pedra sobre elas, fundo de dunas e pirâmides ao entardecer (para fora) e
// paredes de tumba com faixas de hieróglifos (para dentro), obeliscos de ponta dourada, palmeiras, estátuas de chacal,
// rochas de arenito, dunas baixas, sarcófagos, jarros e o trono do Faraó. Mesma geometria das outras zonas (losango
// 32×20, paredes de 48 px). Paleta de entardecer: areia ocre escura (os personagens se destacam), ouro só nos
// detalhes, céu laranja-violeta, verde-escuro nas palmeiras, roxo nas chamas do Faraó.
import { Pix, hash2, rng, mix } from './pix.ts'
import { TW, TH, WALL_H, originOf, sceneW } from '../shared/layout.ts'
import { OUT } from './art-chars.ts'

const inDiamond = (x: number, y: number) => Math.abs(x + 0.5 - TW / 2) / (TW / 2) + Math.abs(y + 0.5 - TH / 2) / (TH / 2) <= 1
const dDiamond = (x: number, y: number) => Math.abs(x + 0.5 - TW / 2) / (TW / 2) + Math.abs(y + 0.5 - TH / 2) / (TH / 2)
function bevel(p: Pix, light: string, mortar: string, dark: string) {
  const cells: [number, number, string][] = []
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      if (!p.alpha(x, y)) continue
      if (!p.alpha(x, y + 1)) cells.push([x, y, mortar])
      else if (!p.alpha(x, y + 2)) cells.push([x, y, dark])
      else if (!p.alpha(x, y - 1)) cells.push([x, y, light])
    }
  for (const [x, y, c] of cells) p.set(x, y, c)
}
const SAND = { d: '#6e5030', m: '#8c6a40', l: '#a8844e', h: '#c4a066' }
const STONE = { d: '#4e3a28', m: '#73593c', l: '#957652', h: '#b8986c' }
const GOLD = { d: '#7a4e10', m: '#b88218', l: '#e8b840', h: '#fff0a0' }
const PALM = { d: '#14281a', m: '#22402a', l: '#3a6236', h: '#58844a', trunk: '#5a3e22', tl: '#7a5630' }
const WATER = { d: '#0c3038', m: '#16525a', l: '#2e7e7c', h: '#7ac4b4' }
const QSAND = { d: '#3a1e0a', m: '#7a4614', l: '#b06a22', h: '#e0a040' }
const TOMB = { d: '#4a4034', m: '#6e6252', l: '#857862', h: '#a49478' } // arenito acinzentado das tumbas (a areia movediça é âmbar)
const shadow = (p: Pix, cx: number, cy: number, rx: number, ry = 3) => p.ellipse(cx, cy, rx, ry, [40, 20, 10, 110])

// ---------------------------------------------------------------- pisos
// areia ocre com ondinhas de vento, pedrinhas e ossos (v=0..5)
export function sandTile(v: number): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    // ondinhas curtas e quebradas (com fase sorteada por trecho), para o chão não parecer tábuas
    const ripple = Math.sin((x * 0.55 + y * 2.3 + v * 5 + hash2(x >> 2, y >> 1, v + 3) * 3) / 2.4)
    const n = hash2(x >> 1, y, v + 60)
    const big = hash2(x >> 3, y >> 2, v + 40)
    let c = ripple > 0.95 && n > 0.25 ? SAND.l : ripple < -0.97 && n > 0.45 ? '#7a5a36' : n > 0.92 ? '#967246' : big > 0.7 ? '#91703f' : SAND.m
    if (hash2(x, y, v + 5) > 0.985) c = SAND.h // grão brilhando
    p.set(x, y, c)
  }
  const r = rng(v * 41 + 7)
  if (v % 3 === 1) for (let k = 0; k < 3; k++) { const x = 8 + r() * 16, y = 6 + r() * 8; p.set(x, y, STONE.d); p.set(x + 1, y, STONE.m) }
  if (v === 4) { p.line(10, 11, 16, 9, '#d8ccb0'); p.set(10, 10, '#d8ccb0'); p.set(10, 12, '#d8ccb0'); p.set(16, 8, '#d8ccb0'); p.set(16, 10, '#d8ccb0') } // osso
  if (v === 5) { p.ellipse(20, 8, 2.5, 1.2, '#5a6a2a'); p.set(19, 7, '#7a8a3a') } // tufo seco
  bevel(p, SAND.h, '#2a1a10', '#5a4024')
  return p
}
// lajes de arenito das tumbas, com juntas e desgaste (v=0..3)
export function tombTile(v: number): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    // duas lajes grandes por casa, separadas por uma junta só
    const w = x / 2 + y
    const joint = Math.abs(w - (TW / 4 + TH / 2) + (v % 2 ? 3 : -3)) < 0.55
    const n = hash2(x >> 2, y >> 1, v + 90)
    let c = joint ? TOMB.d : n > 0.85 ? TOMB.l : n < 0.12 ? '#655a4a' : TOMB.m
    if (hash2(x, y, v + 11) > 0.98) c = SAND.l // areia que entrou nas frestas
    p.set(x, y, c)
  }
  if (v === 2) { p.line(9, 9, 14, 11, TOMB.d); p.line(14, 11, 17, 10, TOMB.d) } // rachadura
  if (v === 3) for (let k = 0; k < 5; k++) p.set(11 + k * 2, 8 + (k % 2), GOLD.d) // restos de pintura dourada
  bevel(p, TOMB.h, '#1a140e', '#3a3228')
  return p
}
// água do oásis, verde-azulada (4 quadros)
export function oasisTile(frame: number): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const d = dDiamond(x, y)
    const wave = Math.sin((x + frame * 2) / 4.5) + Math.sin((y * 1.6 - frame) / 3)
    let c = d > 0.88 ? SAND.d : wave > 1.5 ? WATER.h : wave > 1 ? WATER.l : wave < -1.2 ? WATER.d : WATER.m
    if (d <= 0.88 && hash2(x, y, frame + 17) > 0.992) c = '#e8f8f0'
    p.set(x, y, c)
  }
  return p
}
// areia movediça: espiral lenta de areia escura (4 quadros)
export function quicksandTile(frame: number): Pix {
  const p = new Pix(TW, TH)
  const cx = TW / 2, cy = TH / 2
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const dx = (x + 0.5 - cx) / 2, dy = y + 0.5 - cy
    const a = Math.atan2(dy, dx), r = Math.hypot(dx, dy)
    const sw = Math.sin(a * 2 + r * 0.9 - frame * 1.57)
    const dd = dDiamond(x, y)
    let c = dd > 0.86 ? '#24140a' : sw > 0.6 ? QSAND.l : sw < -0.6 ? QSAND.d : QSAND.m
    if (r < 1.6) c = QSAND.d
    if (hash2(x, y, frame + 3) > 0.985) c = QSAND.h
    p.set(x, y, c)
  }
  return p
}
// laje de pedra sobre a água ou a areia movediça (mesmo uso das tábuas nas outras zonas)
export function stoneSlab(): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    const d = dDiamond(x, y)
    if (d > 0.72) continue
    p.set(x, y, d > 0.6 ? STONE.d : hash2(x >> 1, y, 4) > 0.8 ? STONE.l : STONE.m)
  }
  p.hline(10, 21, 6, STONE.h)
  return p
}

// ---------------------------------------------------------------- fundos
// lá fora: dunas, pirâmides e um sol baixo entre nuvens violeta
export function desertoBackdrop(n: number): { pix: Pix; oy: number } {
  return backdrop(n, (along, v, side, x, y) => outsidePixel(along, v, side, x, y))
}
// lá dentro: paredes de arenito com faixas de hieróglifos e frisos dourados
export function tumbaBackdrop(n: number): { pix: Pix; oy: number } {
  return backdrop(n, (along, v, side, x, y) => tombWallPixel(along, v, side, x, y))
}
function backdrop(n: number, pixel: (along: number, v: number, side: number, x: number, y: number) => string | null): { pix: Pix; oy: number } {
  const o = originOf(n), W = sceneW(n)
  const top0 = o.y - WALL_H - 22
  const H = o.y + n * (TH / 2) + 2 - top0
  const p = new Pix(W, H)
  const yb = (x: number) => (x < o.x ? o.y + (o.x - x) * 0.625 : o.y + (x - o.x) * 0.625)
  for (let x = 0; x < W; x++) {
    const isLeft = x < o.x
    const base = yb(x + 0.5)
    const along = isLeft ? o.x - x : x - o.x
    for (let y = Math.floor(base - WALL_H - 22); y <= Math.floor(base); y++) {
      const c = pixel(along, base - (y + 0.5), isLeft ? 1 : 2, x, y)
      if (c) p.set(x, y - top0, isLeft ? c : mix(c, '#000000', 0.2))
    }
  }
  return { pix: p, oy: top0 }
}
function outsidePixel(along: number, v: number, side: number, x: number, y: number): string | null {
  const top = WALL_H + 18
  if (v > top) return null
  if (v < 2) return '#24160c'
  // mureta de blocos de arenito meio enterrada
  if (v < 9) {
    const brick = ((Math.floor(v / 4) % 2 ? along + 4 : along) % 9) < 1 || Math.floor(v) % 4 === 0
    if (v > 7) return SAND.l
    return brick ? '#2e2014' : hash2(Math.floor(along / 9), Math.floor(v / 4), side) < 0.5 ? STONE.d : '#5e4630'
  }
  // dunas da frente
  const dune = 14 + Math.sin(along / 11 + side * 2) * 4 + Math.sin(along / 5) * 1.2
  if (v < dune) return dune - v < 1.5 ? SAND.l : mix(SAND.m, '#3a2010', (v - 9) / 18)
  // pirâmides ao longe (com o lado da sombra mais escuro)
  const px = (along + side * 23) % 70, ph = 46 - Math.abs(px - 35) * 1.05
  if (v < ph) return px < 35 ? '#7a5434' : '#5a3a24'
  const p2 = (along * 0.8 + side * 41) % 50, h2 = 34 - Math.abs(p2 - 25) * 1.1
  if (v < h2) return p2 < 25 ? '#6a4a32' : '#4e3424'
  // céu de entardecer: laranja embaixo, violeta em cima; sol baixo e nuvens compridas
  const sky = mix('#d8743a', '#3a1e4a', Math.min(1, (v - 18) / (top - 18)))
  const sun = Math.hypot((along - 60) * 0.7, v - 40)
  if (side === 1 && sun < 7) return sun < 5 ? '#ffd890' : '#f0a050'
  if (Math.abs(v - (52 + Math.sin(along / 13) * 3)) < 1.2 && hash2(Math.floor(along / 6), side, 2) > 0.3) return mix(sky, '#2a1430', 0.45)
  if (v > top - 12 && hash2(x, y, 11) > 0.988) return '#f0d8ff'
  return sky
}
function tombWallPixel(along: number, v: number, side: number, x: number, y: number): string | null {
  if (v > WALL_H + 14) return null
  if (v < 2) return '#1a100a'
  const block = ((Math.floor(v / 8) % 2 ? along + 6 : along) % 14) < 1 || Math.floor(v) % 8 === 0
  // faixas de hieróglifos entre dois frisos dourados
  if (v >= 22 && v < 34) {
    if (v < 23.2 || v > 32.8) return GOLD.d
    const gx = Math.floor(along / 6), gy = Math.floor((v - 23) / 5)
    const glyph = hash2(gx, gy, side + 7) > 0.45 && hash2(Math.floor(along), Math.floor(v), side) > 0.35
    return glyph ? (hash2(gx, gy, 3) > 0.7 ? '#2a5a7a' : '#2a1a10') : '#8a6a44'
  }
  // portas falsas e nichos escuros
  const niche = (along + side * 30) % 52
  if (v > 36 && v < 54 && niche > 22 && niche < 32) return niche > 23 && niche < 31 && v < 53 ? '#140c08' : STONE.d
  if (block) return '#3a2a1c'
  const n = hash2(Math.floor(along / 14), Math.floor(v / 8), side)
  return v > WALL_H + 8 ? '#1e140c' : n < 0.3 ? '#5e4630' : n > 0.8 ? '#7a5e40' : STONE.m
}

// ---------------------------------------------------------------- objetos
// obelisco de arenito com ponta dourada e hieróglifos (pilar: barra a visão e o Julgamento Solar)
export function obelisk(v: number): Pix {
  const p = new Pix(24, 72)
  shadow(p, 12, 68, 10, 2.6)
  p.rect(3, 62, 18, 6, STONE.d); p.hline(3, 20, 62, STONE.l)
  p.poly([[6, 62], [8, 12], [16, 12], [18, 62]], STONE.m)
  p.poly([[6, 62], [8, 12], [11, 12], [10, 62]], STONE.l)
  p.poly([[15, 12], [16, 12], [18, 62], [15, 62]], STONE.d)
  p.poly([[8, 12], [12, 3], [16, 12]], GOLD.m); p.poly([[8, 12], [12, 3], [12, 12]], GOLD.l); p.set(12, 4, GOLD.h)
  for (let y = 18; y < 58; y += 6) { const g = hash2(v, y, 2); p.rect(11, y, 2, 3, g > 0.5 ? '#3a2818' : '#2a4a6a'); if (g > 0.3) p.set(13, y + 1, '#3a2818') }
  if (v) p.line(16, 40, 18, 48, STONE.d) // lasca
  p.outline(OUT)
  return p
}
export const OBELISK_ANCHOR = { x: 12, y: 68 }

// palmeira com cachos de tâmaras (pilar); v=0..2
export function palm(v: number): Pix {
  const p = new Pix(48, 66)
  shadow(p, 22, 62, 12, 3)
  const lean = v === 1 ? 4 : v === 2 ? -3 : 1
  for (let y = 18; y < 62; y++) {
    const x = 22 + Math.round(lean * (1 - (y - 18) / 44))
    p.hline(x - 2, x + 2, y, y % 4 === 0 ? PALM.tl : PALM.trunk)
    p.set(x - 2, y, '#3a2614')
  }
  const tx = 22 + lean, ty = 18
  // folhas compridas, arqueadas
  const leaves: [number, number][] = [[-20, 6], [-14, -4], [-6, -10], [6, -10], [14, -4], [20, 6], [-10, 10], [10, 10]]
  for (const [dx, dy] of leaves) {
    for (let k = 0; k <= 12; k++) {
      const t = k / 12, x = tx + dx * t, y = ty + dy * t + Math.sin(t * Math.PI) * -3 + t * t * 6
      p.set(x, y, k > 9 ? PALM.d : PALM.m)
      p.set(x, y + 1, PALM.l)
      if (k % 3 === 1) p.set(x + Math.sign(dx), y + 2, PALM.d)
    }
  }
  p.ellipse(tx - 2, ty + 3, 2, 1.6, '#7a3a1a'); p.ellipse(tx + 2, ty + 4, 2, 1.6, '#8a4a1a') // tâmaras
  p.outline(OUT)
  return p
}
export const PALM_ANCHOR = { x: 22, y: 62 }

// estátua de chacal sentado sobre pedestal (pilar)
export function statue(v: number): Pix {
  const p = new Pix(28, 64)
  shadow(p, 14, 60, 11, 2.6)
  p.rect(4, 48, 20, 12, STONE.m); p.hline(4, 23, 48, STONE.h); p.vline(23, 48, 59, STONE.d)
  for (let x = 7; x < 22; x += 5) p.rect(x, 52, 2, 3, '#3a2818')
  const c = v ? '#2a2420' : '#3a3028' // basalto
  p.poly([[8, 48], [9, 30], [13, 26], [19, 30], [20, 48]], c) // corpo sentado
  p.poly([[11, 28], [12, 16], [16, 16], [17, 28]], c) // pescoço
  p.poly([[11, 18], [13, 8], [15, 18]], c); p.poly([[13, 18], [17, 8], [17, 18]], c) // orelhas
  p.poly([[12, 18], [20, 21], [20, 23], [13, 23]], c) // focinho
  p.set(15, 19, GOLD.l) // olho
  p.hline(10, 18, 26, GOLD.m); p.hline(10, 18, 27, GOLD.d) // colar dourado
  p.vline(9, 31, 47, '#4a4038')
  p.outline(OUT)
  return p
}
export const STATUE_ANCHOR = { x: 14, y: 60 }

// rocha de arenito, com camadas (sólida)
export function rock(v: number): Pix {
  const p = new Pix(32, 28)
  shadow(p, 16, 24, 14, 3)
  p.poly([[3, 24], [4, 12], [10, 6], [22, 5], [28, 11], [29, 24]], STONE.m)
  p.poly([[3, 24], [4, 12], [10, 6], [13, 24]], STONE.l)
  p.poly([[22, 5], [28, 11], [29, 24], [24, 24]], STONE.d)
  for (const y of [11, 16, 20]) p.line(5, y + (v ? 1 : 0), 27, y - 1, '#5e4630') // camadas
  p.ellipse(12, 23, 7, 1.6, SAND.l) // areia acumulada na base
  p.outline(OUT)
  return p
}
export const ROCK_ANCHOR = { x: 16, y: 24 }

// duna baixa com marcas de vento (baixa)
export function dune(v: number): Pix {
  const p = new Pix(30, 16)
  p.ellipse(15, 11, 13, 4.5, SAND.m); p.ellipse(13 + v * 2, 9, 9, 3.4, SAND.l)
  for (let k = 0; k < 3; k++) p.line(7 + k * 5, 11 - (k % 2), 12 + k * 5, 10 - (k % 2), SAND.d)
  if (v) { p.line(22, 9, 23, 4, '#6a5a2a'); p.line(23, 6, 25, 4, '#6a5a2a') } // galho seco
  p.outline(OUT)
  return p
}
export const DUNE_ANCHOR = { x: 15, y: 13 }

// sarcófago de pedra com tampa pintada (baixo); v=0 fechado, v=1 com a tampa deslocada
export function sarcophagus(v: number): Pix {
  const p = new Pix(32, 26)
  shadow(p, 16, 22, 14, 2.6)
  p.poly([[3, 15], [17, 8], [29, 14], [15, 21]], STONE.m) // tampo
  p.poly([[3, 15], [15, 21], [15, 24], [3, 18]], STONE.l) // lado esquerdo
  p.poly([[15, 21], [29, 14], [29, 17], [15, 24]], STONE.d) // lado direito
  if (v) { p.poly([[7, 12], [20, 6], [31, 11], [18, 17]], '#8a6a46'); p.poly([[4, 15], [16, 21], [16, 19], [6, 14]], '#140c08') }
  else {
    p.poly([[7, 14], [17, 9], [25, 13], [15, 18]], GOLD.d) // figura pintada
    p.poly([[10, 13], [17, 10], [22, 13], [15, 16]], '#2a5a7a'); p.set(16, 11, GOLD.l); p.set(17, 12, GOLD.l)
  }
  p.outline(OUT)
  return p
}
export const SARCOPHAGUS_ANCHOR = { x: 16, y: 22 }

// jarros de barro e uma urna (baixo)
export function jars(v: number): Pix {
  const p = new Pix(26, 24)
  shadow(p, 13, 20, 11, 2.4)
  const jar = (cx: number, h: number, col: string) => {
    p.ellipse(cx, 20 - h / 2, 4, h / 2, col); p.rect(cx - 2, 19 - h - 1, 4, 2, col); p.hline(cx - 2, cx + 1, 19 - h - 2, '#3a2010')
    p.vline(cx - 3, 20 - h + 1, 19, mix(col, '#ffffff', 0.18)); p.hline(cx - 3, cx + 3, 20 - h / 2, mix(col, '#000000', 0.3))
  }
  jar(8, 12, '#8a4a26'); jar(17, v ? 9 : 14, '#a0602e')
  if (v) { p.line(19, 20, 23, 18, '#8a4a26'); p.set(22, 19, '#6a3a1e') } else p.ellipse(22, 18, 2.4, 2.6, GOLD.d) // caco ou urna dourada
  p.outline(OUT)
  return p
}
export const JARS_ANCHOR = { x: 13, y: 20 }

// trono do Faraó (duas casas): encosto alto com disco solar e chamas roxas (2 quadros)
export function throne(frame: number): Pix {
  const p = new Pix(84, 92)
  shadow(p, 42, 86, 34, 5)
  p.rect(10, 70, 64, 16, STONE.m); p.hline(10, 73, 70, STONE.h); p.rect(10, 82, 64, 4, STONE.d) // degraus
  p.rect(18, 62, 48, 8, STONE.l)
  p.poly([[22, 62], [24, 22], [60, 22], [62, 62]], '#2a2420') // encosto de basalto
  p.poly([[24, 22], [42, 8], [60, 22]], '#2a2420')
  for (const x of [26, 56]) { p.vline(x, 24, 61, GOLD.m); p.vline(x + 1, 24, 61, GOLD.d) }
  p.ellipse(42, 26, 9, 9, GOLD.m); p.ellipse(42, 26, 6, 6, GOLD.l); p.ellipse(42, 26, 2.4, 2.4, '#b07aff') // disco solar
  p.rect(28, 50, 28, 6, '#6a2a8a'); p.hline(28, 55, 50, '#9a5ac8') // almofada
  // braseiros roxos dos lados
  for (const cx of [8, 76]) {
    p.rect(cx - 3, 58, 6, 12, STONE.d); p.ellipse(cx, 57, 5, 2, STONE.l)
    const f = frame ? [[cx, 44], [cx - 4, 54], [cx + 4, 54]] : [[cx - 1, 46], [cx - 4, 55], [cx + 4, 53]]
    p.poly([[cx - 4, 56], ...(f as [number, number][]), [cx + 4, 56]], '#8a4ad8'); p.set(cx, frame ? 50 : 51, '#e0c8ff')
  }
  p.outline(OUT)
  return p
}
export const THRONE_ANCHOR = { x: 42, y: 86 }

// ---------------------------------------------------------------- primeiro plano
// tecido rasgado e vigas quebradas pendurados nos cantos de cima (dentro das tumbas) ou véus de areia (fora)
export function desTop(v: number): Pix {
  const p = new Pix(96, 46)
  const r = rng(v * 23 + 5)
  for (let x = 0; x < 96; x++) { const h = 3 + Math.sin(x / 7 + v) * 2 + (x < 40 ? 4 : 0); for (let y = 0; y < h; y++) p.set(x, y, y > h - 2 ? '#4a3220' : '#140c08') }
  for (let k = 0; k < 6; k++) {
    const x0 = 4 + r() * 70, len = 10 + r() * (x0 < 40 ? 28 : 14)
    for (let y = 3; y < len; y++) { const x = x0 + Math.sin(y / 4 + k) * 1.5; p.hline(x - 1, x + 1, y, y % 6 === 0 ? '#5a3a24' : '#2a1a10') }
  }
  return p
}
// duna escura nos cantos de baixo
export function desFront(v: number): Pix {
  const p = new Pix(52, 32)
  for (let x = 0; x < 52; x++) { const top = 20 + Math.round(Math.sin(x / 9 + v) * 4 + Math.sin(x / 3.5) * 0.8); for (let y = top; y < 32; y++) p.set(x, y, y === top ? '#5a3a20' : '#140c08') }
  const r = rng(v * 13 + 9)
  for (let k = 0; k < 3; k++) { const x0 = 6 + r() * 40; p.line(x0, 24, x0 + 3, 14 + r() * 4, '#140c08'); p.line(x0 + 3, 16, x0 + 6, 14, '#140c08') }
  return p
}

// ícones 16×16 dos materiais e equipamentos do Deserto
export function item10(kind: string): Pix | null {
  const p = new Pix(16, 16)
  switch (kind) {
    case 'areia_real':
      p.ellipse(8, 11, 6, 3.5, GOLD.m); p.ellipse(7, 10, 3.5, 2, GOLD.l); for (const [x, y] of [[5, 9], [9, 8], [11, 11]] as const) p.set(x, y, GOLD.h); break
    case 'linho_funerario':
      for (let k = 0; k < 4; k++) p.rect(3, 3 + k * 3, 10, 2, k % 2 ? '#c8bc98' : '#e0d6b4'); p.line(12, 13, 14, 15, '#c8bc98'); break
    case 'ferrao_escorpiao':
      p.line(4, 13, 10, 5, '#8a2a2a'); p.line(5, 13, 11, 5, '#b04040'); p.poly([[10, 3], [14, 4], [11, 7]], '#2a1a1a'); p.set(12, 4, '#9aff4a'); break
    case 'escaravelho_ouro':
      p.ellipse(8, 9, 4.5, 5, GOLD.m); p.vline(8, 5, 13, GOLD.d); p.ellipse(8, 4, 2.5, 1.6, GOLD.d); p.set(6, 7, GOLD.h)
      for (const y of [7, 10, 12]) { p.set(3, y, GOLD.d); p.set(13, y, GOLD.d) } break
    case 'selo_farao':
      p.ellipse(8, 8, 6, 6, '#6a2a8a'); p.ellipse(8, 8, 4.5, 4.5, GOLD.m); p.vline(8, 5, 11, GOLD.d); p.hline(6, 10, 7, GOLD.d); p.set(7, 6, GOLD.h); break
    case 'couraca_bronze':
      p.poly([[3, 3], [13, 3], [12, 13], [4, 13]], '#a8702a'); p.poly([[6, 3], [10, 3], [8, 6]], '#2a1a10'); p.hline(4, 12, 8, '#7a4a1a'); p.vline(8, 7, 12, '#7a4a1a'); p.set(5, 5, '#e0a860'); break
    case 'manto_sol':
      p.poly([[5, 2], [11, 2], [14, 14], [2, 14]], '#d8ccb0'); p.poly([[6, 2], [10, 2], [8, 6]], '#5a4a30'); p.hline(2, 14, 13, GOLD.m); p.ellipse(8, 9, 2, 2, GOLD.l); break
    case 'sandalias_duna':
      p.ellipse(5, 11, 2.5, 4, '#8a5a2a'); p.ellipse(11, 10, 2.5, 4, '#8a5a2a'); p.line(3, 8, 7, 8, GOLD.m); p.line(9, 7, 13, 7, GOLD.m); p.line(5, 7, 5, 9, GOLD.d); p.line(11, 6, 11, 8, GOLD.d); break
    case 'anel_escaravelho':
      for (let a = 0; a < 6.28; a += 0.2) p.set(8 + Math.cos(a) * 4, 10 + Math.sin(a) * 3, GOLD.m)
      p.ellipse(8, 5, 3, 3.4, '#2a5a7a'); p.vline(8, 2, 8, '#1a3a52'); p.set(7, 4, '#8ad0f0'); break
    case 'ankh_farao':
      p.ellipse(8, 4, 3, 3.2, GOLD.m); p.ellipse(8, 4, 1.4, 1.8, [0, 0, 0, 0]); p.rect(3, 7, 10, 2, GOLD.m); p.rect(7, 7, 2, 8, GOLD.m)
      p.set(4, 7, GOLD.h); p.vline(7, 8, 14, GOLD.l); break
    default: return null
  }
  p.outline(OUT)
  return p
}
