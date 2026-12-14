// Bosque do Breu (fase 5): pisos modulares, fundo de mata fechada, árvores retorcidas, ruínas, cogumelos
// luminosos, espinheiros, lama e o Coração do Breu. Mesma geometria da Cripta (losango 32×20, paredes de 48 px).
// Paleta escura (verde-musgo, violeta e âmbar), em linha com as referências de dark fantasy.
import { Pix, hash2, rng, mix, type RGBA } from './pix.ts'
import { TW, TH, WALL_H, originOf, sceneW } from '../shared/layout.ts'
import { OUT } from './art-chars.ts'

const inDiamond = (x: number, y: number) => Math.abs(x + 0.5 - TW / 2) / (TW / 2) + Math.abs(y + 0.5 - TH / 2) / (TH / 2) <= 1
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
const MOSS = ['#263a28', '#2b402b', '#233625', '#30472f']
const VIOLET = '#9a6ad8', AMBER = '#e0a83e'

// ---------------------------------------------------------------- pisos
export function mossTile(v: number): Pix {
  const p = new Pix(TW, TH)
  const r = rng(v * 97 + 11)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const n = hash2(x, y, v + 70)
    p.set(x, y, n < 0.08 ? '#18261a' : n > 0.93 ? '#466a44' : MOSS[(v + (x >> 3) + (y >> 2)) % MOSS.length])
  }
  // folhas secas e raízes finas
  for (let k = 0; k < 6; k++) { const x = 3 + r() * 26, y = 3 + r() * 14; if (inDiamond(Math.round(x), Math.round(y))) { p.set(x, y, r() < 0.5 ? '#5a3a22' : '#7a4a26'); p.set(x + 1, y, '#3e2818') } }
  if (v % 2 === 0) { const x0 = 5 + r() * 10, y0 = 6 + r() * 6; for (let i = 0; i < 9; i++) if (inDiamond(Math.round(x0 + i), Math.round(y0 + Math.sin(i) * 1.2))) p.set(x0 + i, y0 + Math.sin(i) * 1.2, '#2e2218') }
  if (v % 3 === 1) for (let k = 0; k < 3; k++) { const x = 6 + r() * 20, y = 4 + r() * 12; if (inDiamond(Math.round(x), Math.round(y))) p.set(x, y, k ? VIOLET : '#c8a8ff') }
  bevel(p, '#4a704a', '#0e150f', '#182619')
  return p
}
export function pathTile(v: number): Pix {
  const p = new Pix(TW, TH)
  const r = rng(v * 53 + 5)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const n = hash2(x, y, v + 40)
    p.set(x, y, n < 0.1 ? '#2a1f18' : n > 0.88 ? '#5a4636' : (x + y + v) % 7 < 3 ? '#3e2f24' : '#46352a')
  }
  for (let k = 0; k < 5; k++) { const x = 4 + r() * 24, y = 3 + r() * 14; if (inDiamond(Math.round(x), Math.round(y))) { p.set(x, y, '#6a5a4a'); p.set(x, y + 1, '#2a1f18') } }
  // raiz atravessando a trilha
  if (v % 2 === 1) { const y0 = 7 + r() * 6; for (let x = 4; x < 28; x++) { const y = y0 + Math.sin(x / 3) * 1.5; if (inDiamond(x, Math.round(y))) { p.set(x, y, '#2e1e12'); p.set(x, y - 1, '#5a3a22') } } }
  bevel(p, '#5e4a38', '#160f0b', '#231a13')
  return p
}
// lama do charco (4 quadros, padrão contínuo entre casas)
export function mudTile(frame: number): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const wave = Math.sin((x + frame * 2) / 4) + Math.sin((y * 1.6 - frame) / 3)
    let c = wave > 1.2 ? '#2f4a3a' : wave < -1.1 ? '#121d18' : '#1a2a22'
    if (hash2(x, y, frame + 9) > 0.985) c = '#6a8a6a'
    p.set(x, y, c)
  }
  for (let k = 0; k < 2; k++) { const bx = 8 + ((frame * 7 + k * 13) % 16), by = 6 + ((frame * 3 + k * 5) % 8); if (inDiamond(bx, by)) { p.set(bx, by, '#4a6a52'); p.set(bx + 1, by, '#3a5a44') } }
  return p
}
export function plankTile(): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const a = (x - 16) / 16 + y / 10 // ao longo da prancha
    const board = Math.floor((x / 16 - y / 10 + 1) * 3)
    if (board % 3 === 2 && Math.abs(x - 16) < 15) continue
    let c = board % 2 ? '#5e4228' : '#6e4e30'
    if (hash2(x, y, 3) < 0.12) c = '#4a3020'
    if (Math.abs(a - 0.6) < 0.06 || Math.abs(a - 1.4) < 0.06) c = '#8a6a48' // pregos
    p.set(x, y, c)
  }
  bevel(p, '#8a6a48', '#1a120c', '#2e1e12')
  return p
}

// ---------------------------------------------------------------- fundo: mata fechada com névoa
export function breuBackdrop(n: number): { pix: Pix; oy: number } {
  const o = originOf(n), W = sceneW(n)
  const top0 = o.y - WALL_H - 22
  const H = o.y + n * (TH / 2) + 2 - top0
  const p = new Pix(W, H)
  const Y = (y: number) => y - top0
  const yb = (x: number) => (x < o.x ? o.y + (o.x - x) * 0.625 : o.y + (x - o.x) * 0.625)
  for (let x = 0; x < W; x++) {
    const isLeft = x < o.x
    const base = yb(x + 0.5)
    const along = isLeft ? o.x - x : x - o.x
    const side = isLeft ? 1 : 2
    for (let y = Math.floor(base - WALL_H - 22); y <= Math.floor(base); y++) {
      const v = base - (y + 0.5)
      const c = forestPixel(along, v, side, x, y)
      if (c) p.set(x, Y(y), typeof c === 'string' ? (isLeft ? c : mix(c, '#000000', 0.18)) : c)
    }
  }
  return { pix: p, oy: top0 }
}
function forestPixel(along: number, v: number, side: number, x: number, y: number): string | RGBA | null {
  const top = WALL_H + 10 + Math.sin(along / 9 + side) * 5 + hash2(along >> 3, side, 14) * 8
  if (v > top) return null
  if (v < 2) return '#0c120d'
  // troncos retorcidos em primeiro plano do fundo
  const tk = (along + side * 7) % 19
  const sway = Math.round(Math.sin(v / 6 + along / 19) * 1.2)
  const trunk = (tk + sway + 19) % 19 < 4 && v < top - 6
  if (trunk) {
    const t = (tk + sway + 19) % 19
    let c = t === 0 ? '#0d0f0c' : t === 3 ? '#1a1d16' : '#14170f'
    if (hash2(x, y, 3) < 0.05) c = VIOLET // fungos luminosos
    return c
  }
  // musgo pendurado
  if ((along * 7 + side) % 23 === 0 && v > top - 22 && v < top - 4) return '#2e4a2a'
  // olhos no escuro
  const eyes = (Math.floor(along / 37) * 37 + 15 + side * 4) === Math.floor(along) || (Math.floor(along / 37) * 37 + 18 + side * 4) === Math.floor(along)
  if (eyes && Math.abs(v - (18 + (Math.floor(along / 37) % 3) * 6)) < 0.6 && hash2(Math.floor(along / 37), side, 8) > 0.45) return AMBER
  // névoa baixa sobre a vegetação
  if (v < 16) {
    const mist = 0.55 - v / 30
    const under = hash2(x, y, 1) < 0.25 ? '#1a281b' : '#111a12'
    return mist > 0 ? mix(under, '#3a4a4a', mist * (0.7 + 0.3 * Math.sin(along / 11))) : under
  }
  // copas: manchas escuras com brilho frio na borda
  const bx = Math.floor(along / 11), by = Math.floor((v - 16) / 9)
  const cx = bx * 11 + 5.5, cy = 16 + by * 9 + 4.5
  const d = Math.hypot((along - cx) / 6.5, (v - cy) / 5)
  let c = d < 0.65 ? '#1e3324' : d < 0.95 ? '#16241a' : '#101a12'
  if (hash2(x, y, side + 2) < 0.08) c = '#0b120c'
  if (top - v < 1.5) c = '#2f4a34'
  return c
}

// ---------------------------------------------------------------- objetos
export function breuTree(v: number): Pix {
  const p = new Pix(52, 88)
  const r = rng(v * 71 + 9)
  const bark = { d: '#0f0c0a', m: '#211a14', l: '#34291f', h: '#4a3a2c' }
  // tronco retorcido (curva por linha)
  for (let y = 30; y < 84; y++) {
    const t = (y - 30) / 54
    const cx = 26 + Math.sin(t * 3.2 + v) * 4 * (1 - t)
    const w = 4.5 + t * 3.5 + (y > 76 ? (y - 76) * 1.2 : 0)
    for (let x = Math.floor(cx - w); x <= Math.ceil(cx + w); x++) {
      const k = (x - (cx - w)) / (2 * w)
      let c = k < 0.18 ? bark.h : k < 0.45 ? bark.l : k < 0.82 ? bark.m : bark.d
      if (hash2(x, y >> 1, v) < 0.12) c = bark.d
      p.set(x, y, c)
    }
  }
  // raízes
  for (const [dx, len] of [[-1, 12], [1, 14], [-1, 7], [1, 6]] as const) for (let i = 0; i < len; i++) p.set(26 + dx * (5 + i), 80 + Math.min(5, i * 0.5) + (i % 3 === 0 ? 1 : 0), i % 2 ? bark.m : bark.l)
  // galhos secos
  for (const [x0, y0, x1, y1] of [[24, 40, 10, 26], [28, 46, 44, 30], [26, 34, 34, 18]] as const) { p.line(x0, y0, x1, y1, bark.m); p.line(x0 + 1, y0, x1 + 1, y1, bark.l) }
  // copa rala e escura, com folhas violeta e verde frio
  const blobs: [number, number, number, number][] = [[26, 18, 15, 11], [13, 24, 9, 7], [40, 22, 9, 8], [22, 8, 9, 7], [34, 10, 8, 6]]
  for (const [cx, cy, rx, ry] of blobs) p.ellipse(cx + (r() - 0.5) * 3, cy, rx, ry, '#142219')
  for (const [cx, cy, rx, ry] of blobs) p.ellipse(cx - 2, cy - 2, rx * 0.6, ry * 0.55, '#1d3324')
  for (let k = 0; k < 40; k++) { const x = 6 + r() * 40, y = 2 + r() * 32; if (p.alpha(Math.round(x), Math.round(y))) p.set(x, y, r() < 0.25 ? '#5a3a8a' : r() < 0.5 ? '#2f4a34' : '#0d160f') }
  // musgo pendurado
  for (let k = 0; k < 6; k++) { const x = Math.round(12 + r() * 28), y0 = Math.round(20 + r() * 10); const len = 6 + Math.round(r() * 10); for (let i = 0; i < len; i++) if (p.alpha(x, y0 - 1) || i > 0) p.set(x + (i > len / 2 ? 1 : 0), y0 + i, i % 3 ? '#2e4a2a' : '#3a5a34') }
  // fungos luminosos no tronco
  for (const [x, y] of [[21, 62], [30, 55], [23, 70]] as const) if (r() < 0.8) { p.set(x, y, '#c8a8ff'); p.set(x + 1, y, VIOLET); p.set(x, y + 1, '#5a3a8a') }
  p.ellipse(26, 84, 16, 3.2, [6, 10, 6, 120])
  p.outline(OUT)
  return p
}
export const BREU_TREE_ANCHOR = { x: 26, y: 84 }

export function stump(): Pix {
  const p = new Pix(30, 24)
  p.ellipse(15, 20, 12, 3.4, [6, 10, 6, 110])
  p.poly([[6, 8], [24, 8], [25, 19], [5, 19]], '#2a2018')
  p.poly([[6, 8], [11, 8], [10, 19], [5, 19]], '#3a2c20')
  p.ellipse(15, 8, 9.5, 4, '#5e4a38'); p.ellipse(15, 8, 6.5, 2.6, '#7a6248'); p.ellipse(15, 8, 3, 1.2, '#5e4a38')
  for (const [x, y] of [[8, 13], [20, 15], [14, 17]] as const) p.set(x, y, '#3a5a34')
  p.set(21, 10, VIOLET); p.set(22, 11, '#c8a8ff')
  p.outline(OUT)
  return p
}
export function boulder(v: number): Pix {
  const p = new Pix(34, 30)
  const r = rng(v * 13 + 1)
  p.ellipse(17, 26, 14, 3.6, [6, 10, 6, 110])
  p.ellipse(17, 17, 14, 10, '#2c2e30'); p.ellipse(14, 14, 10, 7, '#3e4044'); p.ellipse(12, 12, 5, 3.4, '#55585c')
  for (let k = 0; k < 30; k++) { const x = 4 + r() * 26, y = 7 + r() * 8; if (p.alpha(Math.round(x), Math.round(y))) p.set(x, y, r() < 0.6 ? '#2f4a2a' : '#4a6a3a') }
  p.line(20, 12, 24, 20, '#1a1c1e')
  p.outline(OUT)
  return p
}
export function mushrooms(v: number): Pix {
  const p = new Pix(26, 24)
  const cols = v === 2 ? ['#3fd08a', '#9affc8'] : [VIOLET, '#e0c8ff']
  p.ellipse(13, 21, 9, 2.4, [6, 10, 6, 100])
  const caps: [number, number, number][] = v === 1 ? [[9, 12, 4], [16, 9, 5], [20, 15, 3]] : [[8, 14, 3.5], [14, 10, 4.5], [19, 13, 3]]
  for (const [x, y, s] of caps) {
    p.rect(x - 0.5, y, 1.6, 21 - y, '#d8d0c0')
    p.ellipse(x, y, s, s * 0.6, cols[0])
    p.ellipse(x - s * 0.3, y - s * 0.2, s * 0.45, s * 0.25, cols[1])
  }
  p.outline(OUT)
  return p
}
export function thorns(v: number): Pix {
  const p = new Pix(34, 28)
  const r = rng(v * 29 + 7)
  p.ellipse(17, 24, 13, 3, [6, 10, 6, 110])
  for (let k = 0; k < 14; k++) {
    const x0 = 6 + r() * 22, y0 = 23
    const ang = -Math.PI / 2 + (r() - 0.5) * 2
    const len = 9 + r() * 10
    let x = x0, y = y0
    for (let i = 0; i < len; i++) {
      x += Math.cos(ang + Math.sin(i / 3) * 0.4)
      y += Math.sin(ang + Math.sin(i / 3) * 0.4)
      p.set(x, y, i % 4 === 0 ? '#3a2a1e' : '#2a1f16')
      if (i % 4 === 2) p.set(x + (r() < 0.5 ? 1 : -1), y - 1, '#6a5a4a') // espinho
    }
  }
  for (let k = 0; k < 5; k++) { const x = 8 + r() * 18, y = 8 + r() * 12; p.set(x, y, '#c0303a'); p.set(x + 1, y, '#801820') }
  p.outline(OUT)
  return p
}
export function ruinPillar(v: number): Pix {
  const p = new Pix(28, 60)
  p.ellipse(14, 56, 12, 3, [6, 10, 6, 110])
  const h = v ? 40 : 50
  const top = 56 - h
  for (let y = top; y < 56; y++) for (let x = 7; x < 21; x++) {
    const course = Math.floor((y - top) / 7)
    let c = x < 10 ? '#6a6578' : x > 17 ? '#3a3648' : '#55506a'
    if ((y - top) % 7 === 0) c = '#2a2633'
    if (hash2(x, course, v) > 0.9) c = '#2f4a3a'
    p.set(x, y, c)
  }
  // topo quebrado
  for (let x = 7; x < 21; x++) { const cut = Math.round(hash2(x, 1, v + 3) * 5); for (let y = top; y < top + cut; y++) p.set(x, y, null) }
  // hera
  for (let i = 0; i < h; i += 2) { const x = 9 + Math.round(Math.sin(i / 4) * 3); p.set(x, top + 4 + i, '#3a5a34'); if (i % 6 === 0) p.set(x + 1, top + 4 + i, '#5a8a4a') }
  p.set(18, top + 20, VIOLET); p.set(18, top + 21, '#c8a8ff')
  p.outline(OUT)
  return p
}
export const RUIN_ANCHOR = { x: 14, y: 56 }

// Coração do Breu: tronco oco com um núcleo violeta pulsando (2 quadros)
export function heartTree(frame: number): Pix {
  const p = new Pix(72, 96)
  p.ellipse(36, 90, 30, 5, [6, 10, 6, 130])
  const bark = ['#0f0c0a', '#211a14', '#34291f', '#4a3a2c']
  for (let y = 14; y < 90; y++) {
    const t = (y - 14) / 76
    const w = 14 + t * 10 + (y > 80 ? (y - 80) * 2 : 0)
    for (let x = Math.floor(36 - w); x <= Math.ceil(36 + w); x++) {
      const k = (x - (36 - w)) / (2 * w)
      let c = bark[k < 0.15 ? 3 : k < 0.4 ? 2 : k < 0.8 ? 1 : 0]
      if (hash2(x, y >> 1, 5) < 0.1) c = bark[0]
      if (Math.abs(Math.sin(y / 5 + x / 9)) < 0.08) c = bark[0]
      p.set(x, y, c)
    }
  }
  // galhos mortos no topo
  for (const [x1, y1] of [[8, 0], [22, 2], [50, 0], [64, 6], [36, 0]] as const) { p.line(36, 20, x1, y1, bark[1]); p.line(37, 20, x1 + 1, y1, bark[2]) }
  // fenda com o núcleo
  const pulse = frame ? 1 : 0.8
  p.ellipse(36, 52, 9, 15, '#0a0612')
  p.ellipse(36, 52, 6.5 * pulse, 11 * pulse, '#5a2a9a')
  p.ellipse(36, 52, 4 * pulse, 7 * pulse, '#a87ae0')
  p.ellipse(36, 51, 2 * pulse, 3.4 * pulse, '#f0e0ff')
  // veias violeta saindo do núcleo
  for (const [dx, dy] of [[-14, 18], [14, 20], [-10, -18], [12, -16], [-18, 4], [18, 2]] as const) { p.line(36, 52, 36 + dx, 52 + dy, frame ? '#7a4ab8' : '#5a2a9a') }
  // raízes grossas
  for (const s of [-1, 1]) for (let i = 0; i < 18; i++) { p.set(36 + s * (20 + i), 86 + Math.min(4, i / 3), bark[2]); p.set(36 + s * (20 + i), 85 + Math.min(4, i / 3), bark[3]) }
  p.outline(OUT)
  return p
}
export const HEART_ANCHOR = { x: 36, y: 88 }

// folha caindo (partícula do ambiente) e vaga-lume
export function leaf(v: number): Pix {
  const p = new Pix(4, 3)
  const c = ['#5a3a22', '#7a4a26', '#3a5a34'][v % 3]
  p.set(0, 1, c); p.set(1, 0, c); p.set(2, 1, c); p.set(1, 1, c); p.set(3, 2, mix(c, '#000000', 0.4))
  return p
}

// primeiro plano: folhagem escura pendurada nos cantos de cima e samambaias nos cantos de baixo
// (fica na frente de tudo; não cobre o tabuleiro)
export function canopy(v: number): Pix {
  const p = new Pix(96, 44)
  const r = rng(v * 17 + 2)
  for (let k = 0; k < 26; k++) {
    const x = r() * 96, y = r() * 18
    const rx = 6 + r() * 10, ry = 4 + r() * 6
    p.ellipse(x, y, rx, ry, r() < 0.5 ? '#070c08' : '#0b130d')
  }
  // cipós e folhas soltas
  for (let k = 0; k < 9; k++) { const x = Math.round(4 + r() * 88); const len = 8 + Math.round(r() * 22); for (let i = 0; i < len; i++) { p.set(x + Math.round(Math.sin(i / 4) * 1.2), 10 + i, '#0b130d'); if (i % 5 === 3) { p.set(x + 1, 10 + i, '#13221a'); p.set(x - 1, 11 + i, '#0b130d') } } }
  for (let k = 0; k < 30; k++) { const x = Math.round(r() * 96), y = Math.round(r() * 24); if (p.alpha(x, y)) p.set(x, y, r() < 0.3 ? '#1c3324' : '#101c14') }
  return p
}
export function fern(v: number): Pix {
  const p = new Pix(48, 30)
  const r = rng(v * 23 + 5)
  for (let k = 0; k < 7; k++) {
    const bx = 8 + r() * 32, ang = -Math.PI / 2 + (r() - 0.5) * 2.2, len = 14 + r() * 12
    for (let i = 0; i < len; i++) {
      const x = bx + Math.cos(ang) * i, y = 29 + Math.sin(ang) * i + (i * i) / 60
      p.set(x, y, '#08100a')
      if (i % 2 === 0 && i > 2) { p.set(x - 1, y - 1, '#0c160e'); p.set(x + 1, y - 1, '#0c160e') }
    }
  }
  return p
}

// ícones 16×16 dos materiais e equipamentos do Bosque do Breu
export function item5(kind: string): Pix | null {
  const p = new Pix(16, 16)
  switch (kind) {
    case 'raiz_breu':
      for (let i = 0; i < 12; i++) { p.set(3 + i, 4 + Math.round(Math.sin(i / 2) * 1.5) + i * 0.5, i % 3 ? '#4a3020' : '#6e4a2a') }
      p.line(8, 7, 6, 13, '#3a2414'); p.line(11, 9, 13, 14, '#3a2414'); p.set(5, 5, '#3a5a34'); break
    case 'esporo_luminoso':
      p.ellipse(8, 8, 4.5, 4.5, '#5a2a9a'); p.ellipse(7, 7, 2.6, 2.6, '#a87ae0'); p.set(6, 6, '#f0e0ff')
      p.set(2, 3, '#a87ae0'); p.set(13, 4, '#a87ae0'); p.set(12, 13, '#c8a8ff'); break
    case 'ferrao_vespa':
      p.poly([[3, 12], [12, 3], [13, 4], [5, 13]], '#2a2016'); p.line(4, 12, 12, 4, '#e0c040'); p.set(12, 3, '#fff0b0'); p.rect(2, 12, 3, 2, '#c08a20'); break
    case 'presa_javali':
      for (let i = 0; i < 10; i++) { const x = 4 + i, y = 12 - Math.round(Math.sin(i / 3) * 6); p.set(x, y, '#e8dcc0'); p.set(x, y + 1, '#b8a888') }
      p.rect(2, 12, 3, 3, '#6e4a2a'); break
    case 'nucleo_breu':
      p.ellipse(8, 8, 5.5, 6, '#2a1a12'); p.ellipse(8, 8, 3.6, 4.2, '#5a2a9a'); p.ellipse(8, 8, 2, 2.4, '#a87ae0'); p.set(8, 7, '#f0e0ff')
      p.line(8, 2, 8, 0, '#4a3020'); p.line(3, 4, 1, 2, '#4a3020'); break
    case 'gibao_breu':
      p.poly([[4, 3], [12, 3], [13, 13], [3, 13]], '#5e4228'); p.poly([[6, 3], [10, 3], [8, 6]], '#2e1e12'); p.hline(4, 12, 9, '#3a2414'); p.set(8, 9, '#a08a5a'); break
    case 'manto_musgo':
      p.poly([[5, 2], [11, 2], [14, 14], [2, 14]], '#2f4a2a'); p.poly([[6, 2], [10, 2], [8, 6]], '#14200f'); for (const [x, y] of [[4, 11], [9, 9], [12, 12], [7, 13]]) p.set(x, y, '#5a8a4a'); break
    case 'capuz_xama':
      p.poly([[8, 1], [13, 9], [12, 14], [4, 14], [3, 9]], '#3a2a48'); p.ellipse(8, 10, 3, 3, '#0d0a12'); p.set(7, 10, '#c8a8ff'); p.set(9, 10, '#c8a8ff'); p.set(8, 1, '#a87ae0'); break
    case 'botas_raiz':
      p.rect(3, 4, 4, 8, '#4a3020'); p.rect(9, 4, 4, 8, '#4a3020'); p.rect(2, 11, 6, 3, '#3a2414'); p.rect(8, 11, 6, 3, '#3a2414'); p.line(3, 6, 6, 9, '#3a5a34'); p.line(9, 6, 12, 9, '#3a5a34'); break
    case 'amuleto_breu':
      p.line(3, 2, 8, 7, '#8a7a5a'); p.line(13, 2, 8, 7, '#8a7a5a'); p.ellipse(8, 10, 3.5, 4, '#2a1a12'); p.ellipse(8, 10, 2.2, 2.6, '#7a4ab8'); p.set(7, 9, '#f0e0ff'); break
    default: return null
  }
  p.outline(OUT)
  return p
}
