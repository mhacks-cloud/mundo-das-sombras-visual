// Montanhas do Inverno Eterno (fase 5, zona 5): chão de neve pisada com pedra aparecendo, precipício da geleira com
// borda de gelo, fundo de picos nevados com pinheiros e aurora, pinheiros carregados de neve, pilares de gelo, rochas
// nevadas, montes de neve, colunas quebradas do fortim, braseiros acesos e o portão em ruínas do ninho do Wyrm.
// Mesma geometria das outras zonas (losango 32×20, paredes de 48 px). Paleta: neve azulada (nunca branco puro no chão,
// para os personagens se destacarem), pedra fria, gelo ciano, pinheiro verde-escuro, fogo laranja nos braseiros.
import { Pix, hash2, rng, mix } from './pix.ts'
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
const SNOW = { d: '#6a7a92', m: '#8a9ab2', l: '#a8b8cc', h: '#c8d4e2' }
const ICE = { d: '#2a5a8a', m: '#4a8ac0', l: '#8ac8ee', h: '#d8f4ff' }
const STONE = { d: '#2a2c36', m: '#43464f', l: '#5e626c', h: '#7a7e88' }
const PINE = { d: '#0e1c18', m: '#1a3028', l: '#2a4636', h: '#3e5c48' }
const FIRE = { d: '#a83a10', m: '#e86a1a', l: '#ffb04a', h: '#fff0a0' }
const shadow = (p: Pix, cx: number, cy: number, rx: number, ry = 3) => p.ellipse(cx, cy, rx, ry, [20, 30, 54, 110])

// ---------------------------------------------------------------- pisos
// neve pisada, azulada, com pedra aparecendo, pegadas e cristais que brilham (v=0..5)
export function snowTile(v: number): Pix {
  const p = new Pix(TW, TH)
  const r = rng(v * 59 + 13)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const n = hash2(x >> 1, y, v + 80)
    let c = n < 0.18 ? SNOW.d : n > 0.86 ? SNOW.l : (x + 2 * y + v) % 11 ? SNOW.m : '#8294ac'
    if (hash2(x, y, v + 7) > 0.97) c = SNOW.h // cristal de gelo
    p.set(x, y, c)
  }
  // pedra aparecendo
  if (v % 3 === 1) { const cx = 9 + r() * 14, cy = 8 + r() * 4; p.ellipse(cx, cy, 3.5, 1.6, STONE.m); p.hline(cx - 2, cx + 2, cy - 1, STONE.l) }
  // pegadas
  if (v === 2 || v === 5) for (let k = 0; k < 3; k++) { const x = 8 + k * 6, y = 12 - k * 2 + (k % 2); p.ellipse(x, y, 1.4, 0.8, SNOW.d) }
  // tufo de capim seco furando a neve
  if (v === 4) { p.set(14, 9, '#6a6040'); p.set(15, 8, '#8a7a50'); p.set(16, 9, '#6a6040') }
  bevel(p, SNOW.h, '#202838', '#4a5a70')
  return p
}
// precipício da geleira: fundo azul-escuro com borda de gelo clara (v=0,1)
export function chasmTile(v: number): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const d = Math.abs(x + 0.5 - TW / 2) / (TW / 2) + Math.abs(y + 0.5 - TH / 2) / (TH / 2)
    let c = d > 0.9 ? ICE.l : d > 0.78 ? ICE.m : d > 0.62 ? '#1a3a64' : d > 0.4 ? '#0e2240' : '#081428'
    if (d <= 0.62 && hash2(x, y, v + 3) > 0.96) c = '#4a7ac0' // brilho lá no fundo
    if (d > 0.9 && hash2(x, y, v + 9) > 0.8) c = ICE.h
    p.set(x, y, c)
  }
  return p
}

// ---------------------------------------------------------------- fundo: picos nevados, pinheiros e aurora
export function invernoBackdrop(n: number): { pix: Pix; oy: number } {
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
      const c = mountainPixel(along, v, side, x, y)
      if (c) p.set(x, Y(y), isLeft ? c : mix(c, '#000000', 0.18))
    }
  }
  return { pix: p, oy: top0 }
}
function mountainPixel(along: number, v: number, side: number, x: number, y: number): string | null {
  const top = WALL_H + 18
  if (v > top) return null
  if (v < 2) return '#1a2030'
  // muro de pedra baixo, coberto de neve (a borda do tabuleiro)
  if (v < 10) {
    const brick = ((Math.floor(v / 4) % 2 ? along + 3 : along) % 8) < 1 || Math.floor(v) % 4 === 0
    if (v > 8) return SNOW.l
    return brick ? '#1c202a' : hash2(Math.floor(along / 8), Math.floor(v / 4), side) < 0.5 ? STONE.d : '#33363f'
  }
  // pinheiros escuros na frente das montanhas
  const tk = (along + side * 7) % 19
  const ph = 10 + 18 + hash2(Math.floor((along + side * 7) / 19), side, 5) * 10
  const w = Math.max(0, (ph - v) * 0.32)
  if (v < ph && Math.abs(tk - 9) < w) return (Math.floor(v) % 5 === 0 && Math.abs(tk - 9) < w - 0.8) ? '#3a4a52' : PINE.d
  // montanhas: dois planos de picos, cume nevado
  const peak = 22 + Math.abs(((along + side * 13) % 46) - 23) * -0.9 + 22
  const far = 30 + Math.abs(((along * 0.7 + side * 29) % 60) - 30) * -0.7 + 20
  if (v < peak) return peak - v < 5 ? (hash2(x, y, 3) < 0.3 ? SNOW.m : SNOW.l) : hash2(x, y, 4) < 0.15 ? '#2a3244' : '#222a3a'
  if (v < far) return far - v < 4 ? SNOW.d : '#1a2232'
  // céu com aurora verde e violeta
  const ab = Math.sin(along / 17 + side) * 4 + 52
  const a = Math.max(0, 1 - Math.abs(v - ab) / 6)
  const sky = mix('#0a0e1c', '#141a2e', (v - 10) / top)
  if (a > 0) return mix(sky, (Math.floor(along / 9) % 2 ? '#3ac89a' : '#8a6ad8'), a * 0.45)
  if (hash2(x, y, 11) > 0.985) return '#c8d8ff' // estrela
  return sky
}

// ---------------------------------------------------------------- objetos
// pinheiro carregado de neve (pilar: barra a visão e a Nevasca); v=0..2
export function pine(v: number): Pix {
  const p = new Pix(40, 66)
  shadow(p, 20, 62, 13, 3)
  p.rect(18, 50, 4, 12, '#3a2a1c'); p.vline(18, 50, 61, '#54402a')
  const tiers = 4 + (v % 2)
  for (let k = 0; k < tiers; k++) {
    const yb = 54 - k * 10, w = 16 - k * 3 + (v === 2 ? 1 : 0)
    p.poly([[20 - w, yb], [20, yb - 14], [20 + w, yb]], PINE.m)
    p.poly([[20 - w, yb], [20, yb - 14], [20 - 2, yb]], PINE.l)
    p.poly([[20 + w, yb], [20, yb - 14], [20 + 4, yb]], PINE.d)
    // neve pousada no galho
    for (let x = 20 - w + 1; x < 20 + w; x++) { const yy = yb - 1 - Math.round((1 - Math.abs(x - 20) / w) * 3); if (hash2(x, k, v) < 0.75) { p.set(x, yy, SNOW.h); p.set(x, yy + 1, SNOW.l) } }
  }
  p.ellipse(20, 54 - tiers * 10 + 2, 2, 1.4, SNOW.h) // ponta nevada
  p.outline(OUT)
  return p
}
export const PINE_ANCHOR = { x: 20, y: 62 }

// pilar de gelo (pilar) que brilha por dentro
export function icePillar(v: number): Pix {
  const p = new Pix(26, 58)
  shadow(p, 13, 54, 10, 2.6)
  p.poly([[5, 54], [7, 14], [12, 3], [17, 10], [20, 54]], ICE.m)
  p.poly([[5, 54], [7, 14], [12, 3], [11, 54]], ICE.l)
  p.poly([[17, 10], [20, 54], [16, 54]], ICE.d)
  for (let y = 12; y < 50; y += 7) p.line(8, y, 15, y + 3 + v, ICE.h)
  p.poly([[17, 54], [20, 30], [23, 22], [22, 54]], ICE.m) // lasca do lado
  p.line(20, 30, 23, 22, ICE.h)
  p.ellipse(12, 30, 2, 4, '#e8fbff') // coração claro
  p.outline(OUT)
  return p
}
export const PILLAR_ANCHOR = { x: 13, y: 54 }

// rocha nevada (sólida)
export function rock(v: number): Pix {
  const p = new Pix(30, 26)
  shadow(p, 15, 22, 13, 3)
  p.poly([[3, 22], [5, 11], [12, 5], [21, 6], [27, 13], [27, 22]], STONE.m)
  p.poly([[3, 22], [5, 11], [12, 5], [12, 22]], STONE.l)
  p.poly([[21, 6], [27, 13], [27, 22], [23, 22]], STONE.d)
  p.poly([[5, 12], [12, 5], [21, 6], [25, 11], [15, 11 + v]], SNOW.l) // neve por cima
  for (const [x, y] of [[9, 8], [14, 6], [20, 7]] as const) p.set(x, y, SNOW.h)
  p.outline(OUT)
  return p
}
export const ROCK_ANCHOR = { x: 15, y: 22 }

// monte de neve (baixo)
export function drift(v: number): Pix {
  const p = new Pix(28, 16)
  shadow(p, 14, 13, 12, 2)
  p.ellipse(14, 11, 12, 4.5, SNOW.m); p.ellipse(12 + v, 9, 8, 3.5, SNOW.l); p.ellipse(10 + v, 8, 4, 1.6, SNOW.h)
  if (v) { p.line(20, 10, 22, 4, '#4a3a2a'); p.set(22, 4, '#6a5a3a') } // galho seco
  p.outline(OUT)
  return p
}
export const DRIFT_ANCHOR = { x: 14, y: 13 }

// coluna quebrada do fortim (baixo)
export function column(v: number): Pix {
  const p = new Pix(22, 32)
  shadow(p, 11, 29, 9, 2.4)
  const h = v ? 16 : 22
  p.rect(5, 29 - h, 12, h, STONE.m); p.vline(5, 29 - h, 28, STONE.l); p.vline(16, 29 - h, 28, STONE.d)
  for (const x of [8, 11, 14]) p.vline(x, 29 - h, 28, '#3a3d46') // caneluras
  p.poly([[4, 29 - h], [9, 26 - h], [13, 30 - h], [18, 27 - h], [18, 30 - h], [4, 31 - h]], STONE.l) // topo partido
  p.ellipse(10, 28 - h, 6, 1.8, SNOW.l)
  p.rect(3, 26, 16, 3, STONE.d)
  p.outline(OUT)
  return p
}
export const COLUMN_ANCHOR = { x: 11, y: 29 }

// braseiro aceso (baixo; 2 quadros de fogo)
export function brazier(frame: number): Pix {
  const p = new Pix(20, 30)
  shadow(p, 10, 27, 8, 2)
  p.line(5, 27, 8, 18, '#2a2a30'); p.line(15, 27, 12, 18, '#2a2a30'); p.line(10, 27, 10, 18, '#3a3a42')
  p.ellipse(10, 17, 6, 2.4, '#3a3a42'); p.hline(4, 16, 18, '#1a1a20')
  const f = frame ? [[10, 5], [6, 13], [14, 13]] : [[9, 6], [5, 14], [15, 12]]
  p.poly([[5, 16], ...(f as [number, number][]), [15, 16]], FIRE.m)
  p.poly([[7, 16], [10, frame ? 9 : 10], [13, 16]], FIRE.l)
  p.set(10, frame ? 12 : 13, FIRE.h)
  p.outline(OUT)
  return p
}
export const BRAZIER_ANCHOR = { x: 10, y: 27 }

// portão em ruínas do ninho (duas casas): dois pilares de pedra com um arco partido, coberto de gelo
export function gate(frame: number): Pix {
  const p = new Pix(84, 86)
  shadow(p, 42, 80, 34, 5)
  for (const x0 of [12, 58]) {
    p.rect(x0, 26, 14, 54, STONE.m); p.vline(x0, 26, 79, STONE.l); p.vline(x0 + 13, 26, 79, STONE.d)
    for (let y = 30; y < 78; y += 8) p.hline(x0, x0 + 13, y, '#30333c')
    p.rect(x0 - 2, 22, 18, 5, STONE.l)
  }
  // arco partido: só o lado esquerdo ficou
  p.poly([[12, 22], [22, 10], [36, 6], [40, 10], [26, 14], [26, 22]], STONE.m)
  p.line(12, 22, 36, 6, STONE.h)
  // gelo escorrendo e neve no topo
  for (const x of [14, 18, 22, 60, 64, 68]) { const len = 6 + (x % 5) * 2; p.line(x, 27, x, 27 + len, ICE.l); p.set(x, 28 + len, ICE.h) }
  p.ellipse(19, 22, 8, 2, SNOW.h); p.ellipse(65, 22, 8, 2, SNOW.h); p.ellipse(28, 9, 6, 1.6, SNOW.l)
  // runa acesa no pilar da direita
  p.rect(63, 46, 4, 8, frame ? '#d8f4ff' : ICE.l)
  p.outline(OUT)
  return p
}
export const GATE_ANCHOR = { x: 42, y: 80 }

// ---------------------------------------------------------------- primeiro plano
// pingentes de gelo pendurados nos cantos de cima
export function icicles(v: number): Pix {
  const p = new Pix(96, 48)
  const r = rng(v * 31 + 9)
  for (let x = 0; x < 96; x++) { const h = 4 + Math.sin(x / 6 + v) * 2 + (x < 44 ? 4 : 0); for (let y = 0; y < h; y++) p.set(x, y, y > h - 2 ? '#2a3a52' : '#0a0e18') }
  for (let k = 0; k < 18; k++) {
    const x = 2 + r() * 80, len = 6 + r() * (x < 40 ? 32 : 16)
    for (let y = 4; y < len; y++) { const w = Math.max(0, 1.6 * (1 - y / len)); for (let dx = -Math.ceil(w); dx <= Math.ceil(w); dx++) if (Math.abs(dx) <= w) p.set(x + dx, y, dx < 0 ? '#3a5a7a' : '#1a2a42') }
  }
  return p
}
// monte de neve escuro nos cantos de baixo
export function invernoFront(v: number): Pix {
  const p = new Pix(52, 34)
  for (let x = 0; x < 52; x++) { const top = 22 + Math.round(Math.sin(x / 7 + v) * 4 + Math.sin(x / 3) * 1.2); for (let y = top; y < 34; y++) p.set(x, y, y === top ? '#3a4a62' : '#0a0e18') }
  const r = rng(v * 17 + 3)
  for (let k = 0; k < 5; k++) { const x0 = 4 + r() * 44, h = 6 + r() * 12; p.line(x0, 26, x0 + (r() - 0.5) * 6, 26 - h, '#0a0e18') }
  return p
}

// ícones 16×16 dos materiais e equipamentos das Montanhas
export function item9(kind: string): Pix | null {
  const p = new Pix(16, 16)
  switch (kind) {
    case 'gelo_eterno':
      p.poly([[8, 1], [13, 6], [11, 14], [5, 14], [3, 6]], ICE.m); p.poly([[8, 1], [3, 6], [5, 14], [8, 9]], ICE.l); p.set(7, 5, ICE.h); break
    case 'pele_nevasca':
      p.poly([[2, 5], [14, 4], [13, 12], [3, 13]], SNOW.l); p.poly([[2, 5], [5, 3], [7, 5]], SNOW.m); p.poly([[14, 4], [11, 2], [10, 4]], SNOW.m)
      for (const [x, y] of [[5, 8], [9, 7], [11, 10]] as const) p.set(x, y, SNOW.d); break
    case 'lasca_glacial':
      p.poly([[3, 13], [11, 2], [13, 4], [6, 14]], ICE.l); p.line(4, 12, 11, 3, ICE.h); p.set(12, 3, '#ffffff'); break
    case 'coracao_nevasca':
      p.ellipse(8, 8, 5.5, 5.5, '#3a6aa8'); p.ellipse(8, 8, 3.5, 3.5, ICE.l)
      for (let a = 0; a < 6.28; a += 0.9) p.set(8 + Math.cos(a) * 2.2, 8 + Math.sin(a) * 2.2, ICE.h); p.set(8, 8, '#ffffff'); break
    case 'escama_wyrm':
      p.poly([[8, 1], [14, 7], [8, 15], [2, 7]], ICE.m); p.poly([[8, 1], [2, 7], [8, 15]], ICE.l); p.line(8, 3, 8, 13, ICE.d); p.set(6, 5, ICE.h); break
    case 'gibao_pele':
      p.poly([[4, 3], [12, 3], [13, 13], [3, 13]], '#6a5a46'); p.poly([[6, 3], [10, 3], [8, 6]], '#2a2018')
      p.rect(3, 3, 10, 2, SNOW.l); p.hline(3, 13, 13, SNOW.m); break
    case 'manto_aurora':
      p.poly([[5, 2], [11, 2], [14, 14], [2, 14]], '#1a2a4a'); p.poly([[6, 2], [10, 2], [8, 6]], '#0a1020')
      for (let x = 3; x < 14; x++) p.set(x, 11 + Math.round(Math.sin(x / 2)), x % 2 ? '#3ac89a' : '#8a6ad8'); break
    case 'botas_crampom':
      p.rect(3, 2, 4, 10, '#5a4a3a'); p.rect(9, 2, 4, 10, '#5a4a3a'); p.rect(2, 11, 6, 3, '#3a3a42'); p.rect(8, 11, 6, 3, '#3a3a42')
      for (const x of [2, 4, 6, 8, 10, 12]) p.set(x, 14, '#c8ccd8'); p.hline(3, 6, 3, SNOW.l); p.hline(9, 12, 3, SNOW.l); break
    case 'anel_geada':
      for (let a = 0; a < 6.28; a += 0.2) p.set(8 + Math.cos(a) * 4, 10 + Math.sin(a) * 3, '#a8b0c0')
      p.poly([[8, 1], [11, 5], [8, 8], [5, 5]], ICE.l); p.set(7, 4, ICE.h); break
    case 'amuleto_wyrm':
      p.line(3, 2, 8, 6, '#6a6a7a'); p.line(13, 2, 8, 6, '#6a6a7a')
      p.poly([[6, 7], [10, 7], [8, 15]], ICE.l); p.line(8, 8, 8, 13, ICE.m); p.set(7, 8, ICE.h); break
    default: return null
  }
  p.outline(OUT)
  return p
}
