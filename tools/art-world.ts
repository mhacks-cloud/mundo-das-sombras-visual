// Cenários novos: Bosque do Breu, Mina das Cinzas, Ruínas da Vigília e a Vila do Sino.
// Mesmo ângulo de câmera e geometria da Cripta (losango 32x20, paredes de 48 px ao fundo).
import { Pix, hash2, rng, mix, type RGBA } from './pix.ts'
import { TW, TH, WALL_H, SLAB, originOf, sceneW } from '../shared/layout.ts'
import { OUT } from './art-chars.ts'

const inDiamond = (x: number, y: number) => Math.abs(x + 0.5 - TW / 2) / (TW / 2) + Math.abs(y + 0.5 - TH / 2) / (TH / 2) <= 1
// coordenadas da casa: a ao longo de x (desce para a direita), b ao longo de y (desce para a esquerda)
const toAB = (x: number, y: number) => {
  const sx = (x + 0.5 - 16) / 16, sy = (y + 0.5) / 10
  return { a: (sx + sy) / 2, b: (sy - sx) / 2 }
}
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

export type Theme = 'bosque' | 'mina' | 'ruinas' | 'vila' | 'fundicao'

// ---------------------------------------------------------------- pisos
export function grassTile(v: number, bright = false): Pix {
  const p = new Pix(TW, TH)
  const base = bright ? ['#4c7a32', '#528236', '#47722f', '#568838'] : ['#33502a', '#38572d', '#304a27', '#3c5d30']
  const blade = bright ? '#6fa043' : '#4f7a3a', dark = bright ? '#3a6027' : '#26391f'
  const r = rng(v * 131 + (bright ? 7 : 3))
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const n = hash2(x, y, v + (bright ? 50 : 0))
    p.set(x, y, n < 0.1 ? dark : n > 0.9 ? blade : base[(v + (x >> 3)) % base.length])
  }
  for (let k = 0; k < 7; k++) { const x = 4 + r() * 24, y = 3 + r() * 14; if (inDiamond(Math.round(x), Math.round(y))) { p.set(x, y, blade); p.set(x, y - 1, blade) } }
  if (v % 3 === 0) for (let k = 0; k < 2; k++) { const x = 6 + r() * 20, y = 4 + r() * 12; if (inDiamond(Math.round(x), Math.round(y))) p.set(x, y, bright ? (k ? '#f2d16b' : '#e8e1ff') : '#8a6ad0') }
  if (!bright && v % 4 === 1) for (let i = 0; i < 10; i++) { const x = Math.round(12 + r() * 8), y = Math.round(7 + r() * 5); if (inDiamond(x, y)) p.set(x, y, '#4a3a28') }
  bevel(p, bright ? '#78ab4c' : '#4f7a3a', bright ? '#2b4a1e' : '#1a2915', bright ? '#3a6027' : '#22341c')
  return p
}
export function rockTile(v: number): Pix {
  const p = new Pix(TW, TH)
  const base = ['#4a4048', '#4f454c', '#463c44', '#524850']
  const r = rng(v * 71 + 5)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const n = hash2(x >> 1, y, v)
    p.set(x, y, n < 0.15 ? '#3a3238' : n > 0.88 ? '#5e545c' : base[v % base.length])
  }
  for (let k = 0; k < 2 + (v % 2); k++) {
    let cx = 6 + r() * 20, cy = 4 + r() * 12
    for (let s = 0; s < 7; s++) { if (inDiamond(Math.round(cx), Math.round(cy))) p.set(cx, cy, '#2c252b'); cx += r() < 0.5 ? 1 : -1; cy += r() < 0.5 ? 0 : 1 }
  }
  // cinza e brasas
  for (let k = 0; k < 6; k++) { const x = Math.round(4 + r() * 24), y = Math.round(3 + r() * 14); if (inDiamond(x, y)) p.set(x, y, '#6a6066') }
  if (v % 3 === 1) { const x = Math.round(10 + r() * 12), y = Math.round(6 + r() * 8); if (inDiamond(x, y)) { p.set(x, y, '#ff7a2a'); p.set(x + 1, y, '#a8361a') } }
  bevel(p, '#6a6068', '#211b20', '#352d33')
  return p
}
export function flagTile(v: number): Pix {
  const p = new Pix(TW, TH)
  const base = ['#8a8494', '#858090', '#8e889a', '#817c8c']
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const { a, b } = toAB(x, y)
    const ia = Math.floor(a * 2 + (Math.floor(b * 2) % 2) * 0.5), ib = Math.floor(b * 2)
    let c = mix(base[(v + ia + ib * 2) % base.length], '#6a6578', hash2(ia, ib, v) * 0.35)
    const fa = (a * 2 + (ib % 2) * 0.5) % 1, fb = (b * 2) % 1
    if (fa < 0.07 || fb < 0.08) c = '#5c5768'
    if (hash2(x, y, v + 9) < 0.05) c = mix(c, '#4a4656', 0.6)
    p.set(x, y, c)
  }
  const r = rng(v * 17 + 2)
  if (v % 2 === 0) for (let i = 0; i < 6; i++) { const x = Math.round(5 + r() * 22), y = Math.round(4 + r() * 12); if (inDiamond(x, y)) p.set(x, y, i % 2 ? '#3f6a5a' : '#5d8f7a') }
  if (v % 3 === 2) { let cx = 10 + r() * 12, cy = 5 + r() * 8; for (let s = 0; s < 8; s++) { if (inDiamond(Math.round(cx), Math.round(cy))) p.set(cx, cy, '#4a4656'); cx += r() < 0.6 ? 1 : -1; cy += r() < 0.5 ? 1 : 0 } }
  bevel(p, '#aaa4b6', '#3a3644', '#5c5768')
  return p
}
export function cobbleTile(v: number): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) if (inDiamond(x, y)) p.set(x, y, '#4a3f3a')
  const r = rng(v * 53 + 9)
  const cols = ['#8a7b70', '#7f7166', '#958579', '#857668', '#7a6c62']
  for (let k = 0; k < 26; k++) {
    const x = 2 + r() * 28, y = 1 + r() * 18
    if (!inDiamond(Math.round(x), Math.round(y))) continue
    const c = cols[Math.floor(r() * cols.length)]
    p.ellipse(x, y, 2.6, 1.6, c, (px, py) => inDiamond(px, py))
    p.set(x - 1, y - 1, mix(c, '#c4b4a4', 0.5))
  }
  bevel(p, '#a89888', '#2e2622', '#4a3f3a')
  return p
}
export function trailTile(v: number): Pix {
  const p = grassTile(v, true)
  const r = rng(v * 29 + 4)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const { a, b } = toAB(x, y)
    // trilha de terra que corre ao longo de y, de borda a borda
    const d = Math.abs(a - 0.5 - Math.sin(b * 3 + v) * 0.06)
    if (d < 0.3 + hash2(x, y, v) * 0.06) p.set(x, y, hash2(x, y, v + 3) < 0.12 ? '#6a4e32' : d < 0.18 ? '#8e6c48' : '#7d5c3c')
  }
  for (let k = 0; k < 4; k++) { const x = Math.round(10 + r() * 12), y = Math.round(5 + r() * 10); if (inDiamond(x, y)) p.set(x, y, '#a89480') }
  return p
}
// trilho por cima do piso da mina (corre ao longo de y)
export function railOverlay(): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const { a, b } = toAB(x, y)
    const fb = (b * 4) % 1
    if (a > 0.18 && a < 0.82 && fb > 0.35 && fb < 0.62) p.set(x, y, fb < 0.45 ? '#6e4a2a' : '#4a3020')
  }
  for (const a0 of [0.3, 0.7]) for (let t = 0; t <= 1.0001; t += 0.01) {
    const sx = 16 + 16 * (a0 - t), sy = 10 * (a0 + t)
    p.set(sx, sy - 0.5, '#9aa0ae'); p.set(sx, sy + 0.5, '#4a4e5a')
  }
  return p
}

// ---------------------------------------------------------------- lajes (frente do tabuleiro)
type SlabPal = { top: string; a: string; b: string; line: string; bottom: string; dark: number }
const SLAB_PAL: Record<Theme, SlabPal> = {
  bosque: { top: '#4f7a3a', a: '#4a3424', b: '#3f2c1f', line: '#2e2016', bottom: '#1a120c', dark: 0 },
  mina: { top: '#5e545c', a: '#3e353b', b: '#352d33', line: '#ff7a2a', bottom: '#1a1418', dark: 0 },
  ruinas: { top: '#a29cae', a: '#77718a', b: '#6a6578', line: '#57526a', bottom: '#2a2633', dark: 0 },
  vila: { top: '#6fa043', a: '#6a4e36', b: '#5a412c', line: '#4a3424', bottom: '#22160f', dark: 0 },
  fundicao: { top: '#5a504c', a: '#3a302c', b: '#2e2622', line: '#ff7a2a', bottom: '#160f0c', dark: 0 },
}
export function slab(theme: Theme, side: 'l' | 'r', v: number): Pix {
  const P = SLAB_PAL[theme]
  const p = new Pix(16, 10 + SLAB)
  for (let x = 0; x < 16; x++) {
    const top = side === 'l' ? Math.round(x * 0.625) : Math.round(10 - (x + 1) * 0.625)
    for (let k = 0; k < SLAB; k++) {
      let c = k === SLAB - 1 ? P.bottom : k < 1 ? P.top : hash2(x, k, v + (side === 'r' ? 7 : 0)) < 0.15 ? P.b : P.a
      if (k === 1 && (theme === 'bosque' || theme === 'vila') && hash2(x, 1, v) < 0.5) c = P.top
      if (k === 5 && (x + v * 3) % (theme === 'mina' || theme === 'fundicao' ? 7 : 9) === 0) c = P.line
      if (side === 'r' && k > 0 && k < SLAB - 1) c = mix(c, '#000000', 0.18)
      p.set(x, top + k, c)
    }
  }
  return p
}

// ---------------------------------------------------------------- paredes / fundos
export function backdrop(n: number, theme: Theme): { pix: Pix; oy: number } {
  const o = originOf(n), W = sceneW(n)
  const top0 = o.y - WALL_H - 14
  const H = o.y + n * (TH / 2) + 2 - top0
  const p = new Pix(W, H)
  const Y = (y: number) => y - top0
  const yb = (x: number) => (x < o.x ? o.y + (o.x - x) * 0.625 : o.y + (x - o.x) * 0.625)
  for (let x = 0; x < W; x++) {
    const isLeft = x < o.x
    const base = yb(x + 0.5)
    const along = isLeft ? o.x - x : x - o.x
    const shade = (c: string) => (isLeft ? c : mix(c, '#000000', 0.16))
    for (let y = Math.floor(base - WALL_H - 14); y <= Math.floor(base); y++) {
      const v = base - (y + 0.5)
      const c = wallPixel(theme, along, v, isLeft, x, y, n)
      if (c) p.set(x, Y(y), typeof c === 'string' ? shade(c) : c)
    }
  }
  return { pix: p, oy: top0 }
}

function wallPixel(theme: Theme, along: number, v: number, isLeft: boolean, x: number, y: number, n: number): string | RGBA | null {
  const side = isLeft ? 1 : 2
  if (theme === 'bosque') {
    // linha de árvores: troncos embaixo, copas irregulares em cima
    const top = WALL_H + 2 + Math.sin(along / 7 + side) * 4 + hash2(along >> 3, side, 4) * 6
    if (v > top) return null
    if (v < 3) return '#1a2915'
    const trunk = (along + side * 5) % 13 < 3
    if (v < 18) {
      if (trunk) return (along + side * 5) % 13 === 0 ? '#2a1c12' : '#3d2a1a'
      return hash2(x, y, 1) < 0.2 ? '#223a1c' : '#14200f'
    }
    const bx = Math.floor(along / 9), by = Math.floor((v - 18) / 8)
    const cx = bx * 9 + 4.5, cy = 18 + by * 8 + 4
    const d = Math.hypot((along - cx) / 5, (v - cy) / 4.5)
    const lit = v - cy > 1 && along - cx < 0
    let c = d < 0.7 ? (lit ? '#4d7535' : '#3b5c2b') : '#2f4a24'
    if (hash2(x, y, side) < 0.12) c = '#25391d'
    if (top - v < 1.5) c = '#5a8a3e'
    return c
  }
  if (theme === 'mina') {
    const top = WALL_H + 4 + hash2(along >> 2, side, 7) * 5
    if (v > top) return null
    const beam = along % 44
    if (beam < 4 && v < WALL_H) return beam === 0 ? '#3a2414' : beam === 3 ? '#4a3020' : '#6e4a2a'
    if (v > WALL_H - 5 && v < WALL_H - 1 && beam < 30) return v > WALL_H - 2 ? '#3a2414' : '#6e4a2a'
    const bx = Math.floor((along + Math.floor(v / 9) * 4) / 8), by = Math.floor(v / 9)
    let c = mix('#3b3238', hash2(bx, by, side) > 0.5 ? '#4a4048' : '#2e272c', hash2(bx, by, 3) * 0.8)
    if ((along + Math.floor(v / 9) * 4) % 8 === 0 || Math.floor(v) % 9 === 0) c = '#241e22'
    if (hash2(x, y, 11) < 0.012) c = '#ff7a2a'
    if (v < 3) c = mix(c, '#1a1418', 0.5)
    return c
  }
  if (theme === 'ruinas') {
    // muro claro e partido em trechos
    const seg = Math.floor(along / 22)
    const broken = hash2(seg, side, 21)
    const top = broken < 0.35 ? WALL_H - 14 - broken * 30 : WALL_H - hash2(along >> 1, side, 2) * 3
    if (v > top + 2) return null
    if (v > top) return '#b3adc0'
    const course = Math.floor(v / 7), off = course % 2 ? 6 : 0
    const bi = Math.floor((along + off) / 12)
    let c = mix('#7d7788', hash2(bi, course, side) > 0.5 ? '#8a8494' : '#6a6578', hash2(bi, course, 7) * 0.7)
    if (v % 7 < 1 || (along + off) % 12 === 0) c = '#55506a'
    if (hash2(x >> 1, Math.floor(v / 3), 5) > 0.93) c = '#4f7a6a' // hera
    if (v < 3) c = mix(c, '#2a2633', 0.4)
    return c
  }
  if (theme === 'fundicao') {
    // tijolo refratário escuro, canos de bronze e bocas de fornalha acesas
    const top = WALL_H + 2
    if (v > top + 3) return null
    if (v > top) return '#5a4a46'
    const pipe = along % 52
    if (pipe >= 30 && pipe < 34) return pipe === 30 ? '#7a4f1c' : pipe === 33 ? '#4a2f12' : '#b8812e'
    const mouth = along % 52 > 8 && along % 52 < 22 && v > 6 && v < 20
    if (mouth) { const cy = Math.abs(v - 13) / 7, cx = Math.abs((along % 52) - 15) / 7; const d = Math.hypot(cx, cy); if (d < 1) return d < 0.55 ? (hash2(x, y, 3) < 0.3 ? '#ffe08a' : '#ffb04a') : '#ff7a2a' }
    const course = Math.floor(v / 5), off = course % 2 ? 5 : 0
    const bi = Math.floor((along + off) / 10)
    let c = mix('#3a2a26', hash2(bi, course, side) > 0.5 ? '#4a3632' : '#2e2220', hash2(bi, course, 9) * 0.7)
    if (v % 5 < 1 || (along + off) % 10 === 0) c = '#1d1412'
    if (v < 14 && along % 52 > 6 && along % 52 < 24) c = mix(c, '#ff7a2a', Math.max(0, 0.35 - Math.abs(v - 4) * 0.03))
    if (v < 3) c = mix(c, '#160f0c', 0.5)
    return c
  }
  // vila: paliçada de toras com o portão no muro da direita
  const gate = !isLeft && along >= 16 * 6 && along < 16 * 8
  if (gate) {
    const ga = along - 96
    const post = ga < 4 || ga >= 28
    if (post) {
      if (v > WALL_H + 6) return null
      return ga === 0 || ga === 31 ? '#3a2414' : '#6e4a2a'
    }
    if (v > WALL_H - 2 && v < WALL_H + 4) return v > WALL_H + 2 ? '#94602f' : '#5a3a20' // viga
    if (v > WALL_H + 4) return null
    // lá fora: trilha subindo entre a grama
    const mid = 16 + Math.sin(v / 9) * 2
    if (Math.abs(ga - mid) < 4 + v * 0.05) return hash2(x, y, 4) < 0.15 ? '#6a4e32' : '#8e6c48'
    return hash2(x, y, 2) < 0.15 ? '#3a6027' : v > 30 ? '#2f4a24' : '#4c7a32'
  }
  const log = Math.floor(along / 5), li = along % 5
  const top = 34 + hash2(log, side, 8) * 4 + (li === 2 ? 3 : li === 1 || li === 3 ? 2 : 0)
  if (v > top) {
    // telhados ao longe acima da paliçada
    const roof = 44 + Math.sin(along / 11 + side * 2) * 5
    if (hash2(Math.floor(along / 26), side, 3) > 0.4 && v < roof) return v > roof - 2 ? '#5a3a40' : '#3e2a32'
    return null
  }
  let c = li === 0 ? '#3a2414' : li === 4 ? '#5a3a20' : mix('#7a5232', '#8a5e36', hash2(log, 2, side))
  if (Math.floor(v) === 10 || Math.floor(v) === 26) c = '#3a2a20' // amarras
  if (v < 3) c = '#2a1c12'
  return c
}

// ---------------------------------------------------------------- objetos (sprites com âncora na base)
export function tree(v: number): Pix {
  const bright = v >= 2
  const p = new Pix(36, 58)
  const L = bright ? { d: '#2f5a24', m: '#3f7a30', l: '#5a9a3e', h: '#86c45a' } : { d: '#1f3518', m: '#2b4a22', l: '#3b6230', h: '#557f40' }
  // tronco e raízes
  p.poly([[15, 36], [21, 36], [22, 53], [14, 53]], '#4a3020')
  p.poly([[15, 36], [17, 36], [17, 53], [14, 53]], '#3a2414')
  p.line(13, 53, 10, 55, '#3a2414'); p.line(22, 53, 26, 55, '#3a2414')
  p.ellipse(18, 54, 9, 2.4, [10, 20, 8, 90])
  // copa em camadas
  const r = rng(v * 41 + 3)
  for (const [cx, cy, rx, ry] of [[18, 26, 14, 11], [11, 22, 8, 7], [25, 21, 8, 7], [18, 13, 10, 9]] as const) p.ellipse(cx + (r() - 0.5) * 2, cy, rx, ry, L.m)
  for (const [cx, cy, rx, ry] of [[14, 22, 6, 4], [20, 10, 5, 3.6], [24, 18, 4, 3]] as const) p.ellipse(cx, cy, rx, ry, L.l)
  for (let k = 0; k < 18; k++) { const x = 6 + r() * 24, y = 6 + r() * 28; if (p.alpha(Math.round(x), Math.round(y))) p.set(x, y, r() < 0.5 ? L.h : L.d) }
  p.ellipse(18, 33, 12, 4, L.d, (x, y) => p.alpha(x, y) > 0)
  if (!bright) { p.set(12, 28, '#8a6ad0'); p.set(25, 25, '#8a6ad0') }
  p.outline(OUT)
  return p
}
export const TREE_ANCHOR = { x: 18, y: 54 }

// tronco caído: um pedaço por casa (0 meio, 1 ponta oeste, 2 ponta leste, 3 meio com galho)
export function logPiece(kind: number): Pix {
  const p = new Pix(36, 28)
  const ox = 2, oy = 6 // vértice superior da casa dentro do sprite = (ox+16, oy)
  const R = 6.2
  const a0 = kind === 1 ? 0.12 : -0.02, a1 = kind === 2 ? 0.88 : 1.02
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) {
    // ponto no eixo (b = 0.5), elevado R px; distância perpendicular em tela
    const px = x + 0.5 - ox, py = y + 0.5 - oy
    // eixo: (16 + 16a - 8, 10a + 5 - R) = (8 + 16a, 5 - R + 10a)
    const a = ((px - 8) * 16 + (py - (5 - R)) * 10) / (16 * 16 + 10 * 10)
    const ex = 8 + 16 * a, ey = 5 - R + 10 * a
    const dx = px - ex, dy = py - ey
    const perp = (dx * -10 + dy * 16) / Math.hypot(10, 16)
    if (a < a0 || a > a1 || Math.abs(perp) > R) continue
    const t = perp / R
    let c = t < -0.55 ? '#7a5a3a' : t < 0 ? '#5e4228' : t < 0.6 ? '#4a3020' : '#2e1e12'
    if (hash2(Math.round(a * 30), Math.round(t * 4), kind) < 0.18) c = mix(c, '#22160c', 0.5)
    if (t < -0.4 && hash2(Math.round(a * 20), 3, kind) > 0.7) c = '#4f7a3a' // musgo
    p.set(x, y, c)
  }
  const cap = (a: number) => {
    const ex = ox + 8 + 16 * a, ey = oy + 5 - R + 10 * a
    p.ellipse(ex, ey, 4.2, 6.2, '#a07a50')
    p.ellipse(ex, ey, 2.6, 4, '#c49a68')
    p.ellipse(ex, ey, 1, 1.6, '#7a5a3a')
  }
  if (kind === 2) cap(a1) // a ponta leste fica virada para quem olha
  if (kind === 3) { p.line(ox + 18, oy + 2, ox + 22, oy - 4, '#4a3020'); p.line(ox + 22, oy - 4, ox + 25, oy - 5, '#5e4228'); p.set(ox + 25, oy - 6, '#5a9a3e') }
  p.outline(OUT)
  return p
}
export const LOG_ANCHOR = { x: 18, y: 16 } // centro da casa

export function cart(): Pix {
  const p = new Pix(34, 34)
  // caixa isométrica alongada ao longo de y
  const o = { x: 17, y: 10 }
  const S = (a: number, b: number, h: number): [number, number] => [o.x + 16 * (a - b), o.y + 10 * (a + b) - h]
  const A0 = 0.2, A1 = 0.8, B0 = 0.05, B1 = 0.95, H = 12
  // rodas
  for (const [a, b] of [[A0, 0.25], [A0, 0.75]] as const) { const [x, y] = S(a, b, 2); p.ellipse(x, y, 2.6, 3.4, '#1d1a20'); p.set(x, y, '#5a5662') }
  p.poly([S(A0, B1, 0), S(A1, B1, 0), S(A1, B1, H), S(A0, B1, H)], '#7a4a2a') // frente
  p.poly([S(A1, B0, 0), S(A1, B1, 0), S(A1, B1, H), S(A1, B0, H)], '#5a3420') // lateral
  for (const h of [3, 8]) { p.line(...S(A0, B1, h), ...S(A1, B1, h), '#4a2a18'); p.line(...S(A1, B0, h), ...S(A1, B1, h), '#3a2012') }
  p.poly([S(A0, B0, H), S(A1, B0, H), S(A1, B1, H), S(A0, B1, H)], '#2a1c14') // boca
  // minério / escória com brasas
  const r = rng(5)
  for (let k = 0; k < 16; k++) {
    const a = A0 + 0.08 + r() * 0.5, b = B0 + 0.1 + r() * 0.75
    const [x, y] = S(a, b, H + 2 + r() * 2)
    p.ellipse(x, y, 2, 1.4, r() < 0.2 ? '#ff7a2a' : r() < 0.5 ? '#4a4048' : '#3b3238')
  }
  for (const [a, b] of [[A0, B1], [A1, B1], [A1, B0]] as const) { const [x, y] = S(a, b, H); p.vline(x, y, y + H, '#9aa0ae') }
  const [wx, wy] = S(A1, 0.75, 2); p.ellipse(wx, wy, 2.6, 3.4, '#1d1a20'); p.set(wx, wy, '#8a8494')
  const [wx2, wy2] = S(A1, 0.25, 2); p.ellipse(wx2, wy2, 2.6, 3.4, '#1d1a20'); p.set(wx2, wy2, '#8a8494')
  p.outline(OUT)
  return p
}
export const CART_ANCHOR = { x: 17, y: 20 }

export function pillar(v: number): Pix {
  const p = new Pix(26, 62)
  const top = v === 1 ? 22 : 6
  p.ellipse(13, 57, 11, 4, '#5c5768'); p.ellipse(13, 56, 10, 3.4, '#8a8494')
  p.rect(5, 50, 16, 6, '#77718a'); p.rect(5, 50, 16, 1, '#a29cae')
  p.rect(7, top, 12, 50 - top, '#8e889a')
  p.rect(7, top, 4, 50 - top, '#6a6578')
  p.rect(16, top, 3, 50 - top, '#a29cae')
  for (let y = top + 6; y < 50; y += 7) p.hline(7, 18, y, '#5c5768')
  // runa que brilha fraco
  p.vline(13, 30, 36, '#7cf0e0'); p.set(12, 32, '#7cf0e0'); p.set(14, 34, '#7cf0e0')
  if (v === 1) {
    p.poly([[7, top], [10, top - 4], [13, top - 1], [16, top - 6], [19, top]], '#8e889a')
    p.set(10, top - 4, '#b3adc0'); p.set(16, top - 6, '#b3adc0')
  } else {
    p.rect(5, 2, 16, 5, '#a29cae'); p.rect(5, 6, 16, 1, '#6a6578'); p.rect(6, 1, 14, 1, '#c4bed0')
  }
  p.set(18, 40, '#4f7a6a'); p.set(17, 41, '#4f7a6a'); p.set(8, 46, '#4f7a6a')
  p.outline(OUT)
  return p
}
export const PILLAR_ANCHOR = { x: 13, y: 56 }
export function rubble(): Pix {
  const p = new Pix(32, 22)
  for (const [x, y, rx, ry, c] of [[10, 15, 6, 4, '#77718a'], [20, 14, 7, 5, '#8a8494'], [15, 10, 5, 3.6, '#9a94a6'], [24, 17, 4, 3, '#6a6578']] as const) {
    p.ellipse(x, y, rx, ry, c); p.ellipse(x - 1, y - 1, rx * 0.5, ry * 0.4, '#b3adc0')
  }
  p.set(14, 16, '#4f7a6a'); p.set(22, 11, '#4f7a6a')
  p.outline(OUT)
  return p
}
export const RUBBLE_ANCHOR = { x: 16, y: 13 }

// ---------------------------------------------------------------- vila
// prédio isométrico: base W x D casas, paredes de H px, telhado de duas águas ao longo de x
function building(W: number, D: number, H: number, R: number, opts: { wallL: string; wallR: string; roof: string; roofD: string; trim: string }) {
  const top = H + R + 18
  const p = new Pix(16 * (W + D) + 4, 10 * (W + D) + top + 2)
  const o = { x: 16 * D + 2, y: top }
  const S = (a: number, b: number, h: number): [number, number] => [o.x + 16 * (a - b), o.y + 10 * (a + b) - h]
  // fachada da frente (ao longo de x, b = D) e lateral (ao longo de y, a = W)
  p.poly([S(0, D, 0), S(W, D, 0), S(W, D, H), S(0, D, H)], opts.wallL)
  p.poly([S(W, 0, 0), S(W, D, 0), S(W, D, H), S(W, 0, H)], opts.wallR)
  // empena triangular na lateral
  p.poly([S(W, 0, H), S(W, D, H), S(W, D / 2, H + R)], opts.wallR)
  // telhado: água da frente e água de trás
  p.poly([S(0, D / 2, H + R), S(W, D / 2, H + R), S(W + 0.08, D + 0.12, H - 2), S(-0.08, D + 0.12, H - 2)], opts.roof)
  p.poly([S(0, D / 2, H + R), S(W, D / 2, H + R), S(W + 0.08, -0.1, H - 2), S(-0.08, -0.1, H - 2)], opts.roofD)
  // fiadas de telha
  for (let k = 1; k < 5; k++) { const t = k / 5; p.line(...S(-0.08, D / 2 + (D / 2 + 0.12) * t, H + R - (R + 2) * t), ...S(W + 0.08, D / 2 + (D / 2 + 0.12) * t, H + R - (R + 2) * t), opts.roofD) }
  p.line(...S(0, D / 2, H + R), ...S(W, D / 2, H + R), opts.trim)
  // vigas de madeira nas quinas
  for (const [a, b] of [[0, D], [W, D], [W, 0]] as const) { const [x, y] = S(a, b, 0); p.vline(x, y - H, y, '#3a2414') }
  p.line(...S(0, D, H), ...S(W, D, H), '#3a2414'); p.line(...S(W, D, H), ...S(W, 0, H), '#3a2414')
  return { p, S, o }
}
export function workshop(): { pix: Pix; ax: number; ay: number } {
  const { p, S, o } = building(3, 2, 30, 20, { wallL: '#9a8a78', wallR: '#7a6c5e', roof: '#7a3a2a', roofD: '#5a2a20', trim: '#c9692a' })
  // portão da oficina com brilho da forja
  p.poly([S(0.9, 2, 0), S(2.1, 2, 0), S(2.1, 2, 20), S(0.9, 2, 20)], '#2a1810')
  p.poly([S(1.05, 2, 0), S(1.95, 2, 0), S(1.95, 2, 16), S(1.05, 2, 16)], '#ff9a3c')
  p.poly([S(1.15, 2, 0), S(1.85, 2, 0), S(1.85, 2, 10), S(1.15, 2, 10)], '#ffd35a')
  // janela redonda na lateral
  const [wx, wy] = S(3, 1, 18); p.ellipse(wx, wy, 3.4, 4, '#2a1810'); p.ellipse(wx, wy, 2.2, 2.8, '#ffb85a')
  // tábuas da lateral
  for (let k = 1; k < 4; k++) p.line(...S(3, k / 2, 2), ...S(3, k / 2, 26), '#6a5a4e')
  // chaminé com fumaça
  const [cx, cy] = S(0.6, 0.6, 46)
  p.rect(cx - 3, cy, 6, 14, '#6a5a50'); p.rect(cx - 4, cy - 1, 8, 2, '#4a3f3a')
  for (let k = 0; k < 5; k++) p.ellipse(cx + k * 2, cy - 4 - k * 3, 2.4 + k * 0.4, 1.8 + k * 0.3, [140, 130, 140, 120 - k * 18])
  // placa com sino
  const [sx, sy] = S(0.4, 2, 26)
  p.line(sx, sy, sx - 6, sy + 3, '#3a2414')
  p.ellipse(sx - 6, sy + 7, 2.6, 2.4, '#d9a441'); p.poly([[sx - 9, sy + 7], [sx - 3, sy + 7], [sx - 2, sy + 11], [sx - 10, sy + 11]], '#d9a441'); p.set(sx - 5, sy + 6, '#ffe9a0')
  p.outline(OUT)
  return { pix: p, ax: o.x, ay: o.y }
}
export function stall(): { pix: Pix; ax: number; ay: number } {
  const top = 46
  const p = new Pix(16 * 3 + 6, 10 * 3 + top + 4)
  const o = { x: 16 + 3, y: top }
  const S = (a: number, b: number, h: number): [number, number] => [o.x + 16 * (a - b), o.y + 10 * (a + b) - h]
  // postes de trás
  for (const [a, b] of [[0.05, 0.1], [1.95, 0.1]] as const) { const [x, y] = S(a, b, 0); p.rect(x - 1, y - 34, 2, 34, '#4a3020') }
  // balcão
  const H = 12
  p.poly([S(0, 1, 0), S(2, 1, 0), S(2, 1, H), S(0, 1, H)], '#8a5e36')
  p.poly([S(2, 0.3, 0), S(2, 1, 0), S(2, 1, H), S(2, 0.3, H)], '#6e4a2a')
  p.poly([S(0, 0.3, H), S(2, 0.3, H), S(2, 1, H), S(0, 1, H)], '#a8743e')
  for (let k = 1; k < 6; k++) p.line(...S(k / 3, 1, 1), ...S(k / 3, 1, H - 1), '#6e4a2a')
  // mercadorias: poções e um cajado
  const goods: [number, string][] = [[0.3, '#d8283a'], [0.55, '#3a6cf0'], [0.8, '#d8283a'], [1.25, '#7fd66a']]
  for (const [a, c] of goods) { const [x, y] = S(a, 0.65, H); p.rect(x - 1, y - 4, 3, 4, c); p.set(x, y - 5, '#c4bb9f'); p.set(x - 1, y - 3, '#ffffff') }
  { const [x, y] = S(1.6, 0.6, H); p.line(x - 4, y - 1, x + 4, y - 3, '#94602f'); p.set(x + 4, y - 4, '#a46bff') }
  // postes da frente e toldo listrado
  for (const [a, b] of [[0.05, 1], [1.95, 1]] as const) { const [x, y] = S(a, b, 0); p.rect(x - 1, y - 32, 2, 32, '#6e4a2a') }
  const awn = (a0: number, a1: number, c: string) => p.poly([S(a0, 0.05, 38), S(a1, 0.05, 38), S(a1, 1.3, 27), S(a0, 1.3, 27)], c)
  for (let k = 0; k < 6; k++) awn(-0.08 + k * 0.36, -0.08 + (k + 1) * 0.36, k % 2 ? '#e8dcc0' : '#b8322a')
  p.poly([S(-0.08, 1.3, 27), S(2.08, 1.3, 27), S(2.08, 1.3, 24), S(-0.08, 1.3, 24)], '#8a2420')
  for (let k = 0; k < 9; k++) { const [x, y] = S(k * 0.25, 1.3, 24); p.set(x, y + 1, k % 2 ? '#e8dcc0' : '#8a2420') }
  // lanternas penduradas
  for (const a of [0.25, 1.75]) {
    const [x, y] = S(a, 1.3, 24)
    p.vline(x, y, y + 3, '#3a3440'); p.rect(x - 2, y + 4, 5, 5, '#3a3440'); p.rect(x - 1, y + 5, 3, 3, '#ffd35a'); p.set(x, y + 6, '#fff6c4')
  }
  p.outline(OUT)
  return { pix: p, ax: o.x, ay: o.y }
}
export function forge(): Pix {
  const p = new Pix(34, 44)
  const o = { x: 17, y: 20 }
  const S = (a: number, b: number, h: number): [number, number] => [o.x + 16 * (a - b), o.y + 10 * (a + b) - h]
  const H = 16
  p.poly([S(0.1, 0.9, 0), S(0.9, 0.9, 0), S(0.9, 0.9, H), S(0.1, 0.9, H)], '#7a4a3a')
  p.poly([S(0.9, 0.1, 0), S(0.9, 0.9, 0), S(0.9, 0.9, H), S(0.9, 0.1, H)], '#5a3428')
  p.poly([S(0.1, 0.1, H), S(0.9, 0.1, H), S(0.9, 0.9, H), S(0.1, 0.9, H)], '#4a2a20')
  for (let h = 4; h < H; h += 4) { p.line(...S(0.1, 0.9, h), ...S(0.9, 0.9, h), '#5a3428'); p.line(...S(0.9, 0.1, h), ...S(0.9, 0.9, h), '#4a2a20') }
  // boca da forja e brasas
  p.poly([S(0.3, 0.9, 2), S(0.7, 0.9, 2), S(0.7, 0.9, 10), S(0.3, 0.9, 10)], '#ff7a2a')
  p.poly([S(0.38, 0.9, 2), S(0.62, 0.9, 2), S(0.62, 0.9, 7), S(0.38, 0.9, 7)], '#ffd35a')
  const [cx, cy] = S(0.5, 0.5, H)
  p.ellipse(cx, cy, 5, 3, '#ff7a2a'); p.ellipse(cx, cy, 2.6, 1.6, '#ffe08a')
  // fole
  const [bx, by] = S(1.0, 0.5, 4); p.poly([[bx, by], [bx + 6, by - 3], [bx + 7, by + 2], [bx + 1, by + 4]], '#6e4220')
  p.outline(OUT)
  return p
}
export const BOX_ANCHOR = { x: 17, y: 30 } // centro da casa para objetos de 1 casa desenhados com S()
export function anvil(): Pix {
  const p = new Pix(24, 22)
  p.ellipse(12, 17, 7, 3, '#6e4a2a'); p.rect(6, 12, 12, 5, '#6e4a2a'); p.ellipse(12, 12, 6, 2.4, '#a8743e')
  p.poly([[5, 6], [19, 6], [17, 9], [14, 9], [14, 11], [10, 11], [10, 9], [7, 9], [2, 7]], '#4a4e5a')
  p.hline(5, 18, 6, '#9aa0ae'); p.set(3, 7, '#9aa0ae')
  p.line(18, 9, 22, 4, '#6e4220'); p.rect(20, 2, 3, 3, '#4a4e5a')
  p.outline(OUT)
  return p
}
export function villageBell(): Pix {
  const p = new Pix(36, 62)
  // base de pedra
  p.ellipse(18, 56, 12, 4.4, '#5e5969'); p.rect(7, 50, 22, 6, '#77718a'); p.ellipse(18, 50, 11, 3.6, '#8a8494')
  // postes e telhadinho
  p.rect(8, 16, 3, 35, '#6e4220'); p.vline(8, 16, 50, '#4a2a14')
  p.rect(25, 16, 3, 35, '#6e4220'); p.vline(27, 16, 50, '#94602f')
  p.poly([[3, 17], [18, 5], [33, 17], [30, 19], [18, 9], [6, 19]], '#7a3a2a')
  p.poly([[18, 5], [33, 17], [30, 19], [18, 9]], '#5a2a20')
  p.hline(8, 27, 19, '#4a2a14')
  // sino de bronze
  p.rect(17, 20, 2, 2, '#3a3440')
  p.ellipse(18, 25, 4.2, 3.2, '#c9962e')
  p.poly([[13.8, 25], [22.2, 25], [24, 33], [12, 33]], '#c9962e')
  p.poly([[13.8, 25], [16, 25], [15, 33], [12, 33]], '#8a6020')
  p.line(20, 24, 22, 32, '#ffd774'); p.rect(12, 32, 12, 2, '#e0b04a'); p.rect(17, 34, 2, 2, '#3a3440')
  // corda
  p.vline(18, 36, 44, '#c4bb9f'); p.set(18, 45, '#a89480')
  p.outline(OUT)
  return p
}
export const VBELL_ANCHOR = { x: 18, y: 54 }
export function crates(): Pix {
  const p = new Pix(30, 34)
  const box = (x: number, y: number, s: number) => {
    p.poly([[x, y + s * 0.5], [x + s, y], [x + s * 2, y + s * 0.5], [x + s, y + s]], '#b0844e')
    p.poly([[x, y + s * 0.5], [x + s, y + s], [x + s, y + s * 2], [x, y + s * 1.5]], '#8a5e36')
    p.poly([[x + s, y + s], [x + s * 2, y + s * 0.5], [x + s * 2, y + s * 1.5], [x + s, y + s * 2]], '#6e4a2a')
    p.line(x, y + s * 0.5, x + s, y + s * 2 - s * 0.5, '#5a3a20')
  }
  box(3, 14, 9)
  box(12, 18, 7)
  box(7, 4, 7)
  p.outline(OUT)
  return p
}
export function well(): Pix {
  const p = new Pix(32, 48)
  p.rect(6, 6, 2, 30, '#6e4220'); p.rect(24, 6, 2, 30, '#6e4220')
  p.poly([[2, 8], [16, 0], [30, 8], [28, 10], [16, 3], [4, 10]], '#7a3a2a')
  p.hline(7, 25, 11, '#4a2a14'); p.vline(16, 11, 22, '#c4bb9f'); p.rect(14, 22, 5, 4, '#6e4a2a')
  p.ellipse(16, 34, 12, 5, '#5e5969'); p.rect(4, 34, 24, 8, '#77718a'); p.ellipse(16, 42, 12, 4.6, '#6a6578')
  p.ellipse(16, 34, 9, 3.4, '#1a3a48'); p.ellipse(15, 33.5, 4, 1.2, '#2f6a7a')
  for (let x = 6; x < 27; x += 5) p.vline(x, 36, 43, '#5c5768')
  p.outline(OUT)
  return p
}
export const WELL_ANCHOR = { x: 16, y: 42 }
export function barrels(): Pix {
  const p = new Pix(30, 30)
  const barrel = (x: number, y: number) => {
    p.rect(x - 5, y - 12, 10, 12, '#8a5e36'); p.rect(x - 5, y - 12, 3, 12, '#6e4a2a')
    p.ellipse(x, y - 12, 5, 2, '#a8743e'); p.ellipse(x, y, 5, 2, '#6e4a2a')
    p.hline(x - 5, x + 4, y - 9, '#4a4e5a'); p.hline(x - 5, x + 4, y - 3, '#4a4e5a')
  }
  barrel(11, 20); barrel(20, 25); barrel(8, 27)
  p.outline(OUT)
  return p
}

// ---------------------------------------------------------------- efeitos e marcas
export function webOverlay(): Pix {
  const p = new Pix(28, 14)
  const c: RGBA = [235, 235, 245, 200]
  for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; p.line(14, 7, 14 + Math.cos(a) * 12, 7 + Math.sin(a) * 6, c) }
  for (const r of [4, 8, 11]) for (let t = 0; t < Math.PI * 2; t += 0.08) p.set(14 + Math.cos(t) * r, 7 + Math.sin(t) * r * 0.5, [235, 235, 245, 150])
  return p
}
export function chargeTile(): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const d = Math.abs(x + 0.5 - 16) / 16 + Math.abs(y + 0.5 - 10) / 10
    const stripe = (x + y * 2) % 8 < 3
    p.set(x, y, d > 0.88 ? '#ff5a3a' : stripe ? [255, 70, 40, 120] : [255, 70, 40, 55])
  }
  return p
}
export function arrow(): Pix {
  const p = new Pix(14, 5)
  p.line(0, 2, 10, 2, [180, 255, 250, 255]); p.poly([[10, 0], [14, 2.5], [10, 5]], [230, 255, 252, 255]); p.line(0, 1, 2, 2, [120, 220, 215, 200]); p.line(0, 3, 2, 2, [120, 220, 215, 200])
  return p
}
export function webShot(): Pix {
  const p = new Pix(10, 10)
  p.ellipse(5, 5, 4, 4, [235, 235, 245, 230]); p.line(1, 5, 9, 5, [200, 200, 215, 255]); p.line(5, 1, 5, 9, [200, 200, 215, 255])
  return p
}
export function dust(frame: number): Pix {
  const p = new Pix(24, 14)
  const r = 3 + frame * 3
  for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; p.ellipse(12 + Math.cos(a) * r, 8 + Math.sin(a) * r * 0.4, 2.6 - frame * 0.5, 1.8 - frame * 0.3, [150, 130, 120, 170 - frame * 50]) }
  return p
}
export function flameBlue(frame: number): Pix {
  const p = new Pix(12, 16)
  const sway = [0, 1, 0, -1][frame], tall = [0, 1, -1, 0][frame]
  p.poly([[6 + sway * 1.5, 1 - tall], [9.5, 9], [8.5, 13], [3.5, 13], [2.5, 9]], '#2a8ac9')
  p.poly([[6 + sway, 4 - tall], [8, 9], [7.5, 12.5], [4.5, 12.5], [4, 9]], '#5fd6f0')
  p.poly([[6 + sway * 0.5, 7 - tall], [7, 10], [6.8, 12.5], [5.2, 12.5], [5, 10]], '#c9fff5')
  return p
}
export function lantern(): Pix {
  const p = new Pix(12, 16)
  p.rect(5, 0, 2, 3, '#3a3440'); p.rect(2, 3, 8, 2, '#4a4554'); p.rect(3, 5, 6, 7, '#3a3440'); p.rect(4, 6, 4, 5, '#ffcf5a'); p.set(5, 8, '#fff6c4'); p.rect(2, 12, 8, 2, '#4a4554')
  p.outline(OUT)
  return p
}
export function marker(): Pix {
  // seta flutuante acima de NPCs (indica interação)
  const p = new Pix(9, 9)
  p.poly([[0, 1], [8, 1], [4, 7]], '#ffd774'); p.poly([[2, 2], [6, 2], [4, 5]], '#fff6c4')
  p.outline(OUT)
  return p
}
