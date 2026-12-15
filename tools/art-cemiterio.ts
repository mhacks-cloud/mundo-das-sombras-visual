// Cemitério dos Esquecidos (fase 5, zona 2): pisos de grama morta e pedra, vala do ossário, muro com grade de ferro,
// árvores mortas, lápides (baixas e altas), covas abertas, velas, estátua de anjo, bancos da capela, mausoléu e altar.
// Mesma geometria do Breu (losango 32×20, paredes de 48 px). Paleta fria (cinza-azulado e lavanda) com acentos de
// vela âmbar e almas verde-água, em linha com as referências de dark fantasy.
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
const GRASS = ['#2b3133', '#30373a', '#283032', '#343b38', '#2e3430']
const STONE = { d: '#2a2833', m: '#4a4756', l: '#615e70', h: '#7c7a8c' }
const MOSS = '#3a4a38', MOSS_L = '#52664a'
const SOUL = '#6ad8b0', SOUL_L = '#c8fff0', CANDLE = '#ffb04a', BLOOD = '#7a1f2c'
const shadow = (p: Pix, cx: number, cy: number, rx: number, ry = 3) => p.ellipse(cx, cy, rx, ry, [6, 8, 12, 120])

// ---------------------------------------------------------------- pisos
// grama morta, terra e algumas folhas secas; v=5 traz uma flor de cemitério roxa
export function graveTile(v: number): Pix {
  const p = new Pix(TW, TH)
  const r = rng(v * 89 + 3)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const n = hash2(x, y, v + 30)
    let c = n < 0.07 ? '#1c2124' : n > 0.94 ? '#4a5450' : GRASS[(v + (x >> 3) + (y >> 2)) % GRASS.length]
    // terra aparecendo entre as touceiras
    if (hash2(x >> 2, y >> 1, v + 9) > 0.86) c = (x + y) % 3 ? '#2e2824' : '#362e28'
    p.set(x, y, c)
  }
  // fios de capim seco (traços verticais curtos)
  for (let k = 0; k < 9; k++) { const x = 3 + r() * 26, y = 4 + r() * 13; if (inDiamond(Math.round(x), Math.round(y))) { p.set(x, y, '#5a6250'); p.set(x, y - 1, '#454c40') } }
  // pedrinhas e ossinhos
  if (v % 2 === 0) for (let k = 0; k < 2; k++) { const x = 6 + r() * 20, y = 5 + r() * 10; if (inDiamond(Math.round(x), Math.round(y))) { p.set(x, y, '#cfc8b4'); p.set(x + 1, y, '#a09884') } }
  if (v === 5) { const x = 14, y = 9; p.set(x, y, '#9a6ad8'); p.set(x + 1, y, '#c8a8ff'); p.set(x, y + 1, '#3a4a38') }
  bevel(p, '#4a5552', '#0e1114', '#1a1f22')
  return p
}
// caminho de pedras (no campo) e piso da capela (lajotas)
export function stoneTile(v: number): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    // lajotas em losango: linhas de junta ao longo dos dois eixos isométricos
    const a = x / 2 + y, b = -x / 2 + y + 16
    const joint = Math.abs((a % 8) - 0) < 0.7 || Math.abs((b % 8) - 0) < 0.7
    const block = Math.floor(a / 8) * 7 + Math.floor(b / 8) * 3
    let c = joint ? '#1f1d26' : (block + v) % 3 === 0 ? '#45424f' : (block + v) % 3 === 1 ? '#3d3a47' : '#4c4957'
    if (!joint && hash2(x, y, v + 12) < 0.06) c = '#2e2c36'
    if (!joint && hash2(x, y, v + 21) > 0.96) c = '#5e5b6a'
    if (!joint && hash2(x >> 1, y, v + 4) > 0.93) c = MOSS
    p.set(x, y, c)
  }
  if (v % 3 === 2) { const r = rng(v + 40); let x = 6 + r() * 6, y = 7 + r() * 4; for (let i = 0; i < 10; i++) { x += 1; y += r() < 0.5 ? 0.5 : -0.4; if (inDiamond(Math.round(x), Math.round(y))) p.set(x, y, '#1a1820') } } // rachadura
  bevel(p, '#6a6778', '#0e0d12', '#1c1b22')
  return p
}
// vala do ossário: buraco escuro com ossos e um brilho frio no fundo (bloqueia; voadores passam)
export function pitTile(v: number): Pix {
  const p = new Pix(TW, TH)
  const r = rng(v * 41 + 8)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const d = Math.abs(x + 0.5 - TW / 2) / (TW / 2) + Math.abs(y + 0.5 - TH / 2) / (TH / 2)
    let c = d > 0.86 ? '#2a2522' : d > 0.72 ? '#16131a' : '#0b0a10'
    if (d < 0.5 && hash2(x, y, v) > 0.9) c = '#123a30'
    p.set(x, y, c)
  }
  // ossos espalhados no fundo
  for (let k = 0; k < 5; k++) {
    const x = 9 + r() * 14, y = 6 + r() * 8
    if (!inDiamond(Math.round(x), Math.round(y))) continue
    if (k % 2) { p.set(x, y, '#b8b0a0'); p.set(x + 1, y, '#d8d0c0'); p.set(x + 2, y, '#b8b0a0'); p.set(x - 1, y - 1, '#d8d0c0'); p.set(x + 3, y + 1, '#d8d0c0') }
    else { p.ellipse(x, y, 1.6, 1.3, '#cfc8b4'); p.set(x - 0.5, y, '#0b0a10'); p.set(x + 0.8, y, '#0b0a10') } // crânio
  }
  p.set(16, 11, SOUL); p.set(17, 11, '#3a8a70')
  return p
}

// ---------------------------------------------------------------- fundo: muro de pedra com grade de ferro, árvores mortas e névoa
export function cemBackdrop(n: number): { pix: Pix; oy: number } {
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
      const c = cemPixel(along, v, side, x, y)
      if (c) p.set(x, Y(y), typeof c === 'string' ? (isLeft ? c : mix(c, '#000000', 0.2)) : c)
    }
  }
  return { pix: p, oy: top0 }
}
function cemPixel(along: number, v: number, side: number, x: number, y: number): string | RGBA | null {
  const wallTop = 20 // muro baixo de pedra
  const fenceTop = wallTop + 16 + (Math.floor(along / 6) % 2 ? 0 : 2) // lanças da grade
  const treeTop = WALL_H + 12 + Math.sin(along / 13 + side) * 4
  if (v < 2) return '#0b0c10'
  // muro de pedra: fiadas com juntas desencontradas e musgo
  if (v < wallTop) {
    const course = Math.floor(v / 5)
    const off = course % 2 ? 4 : 0
    if (v % 5 < 0.9) return '#16151b'
    if ((Math.floor(along) + off) % 9 === 0) return '#17161c'
    let c = hash2(Math.floor((along + off) / 9), course, side) > 0.5 ? STONE.m : '#433f4e'
    if (v > wallTop - 2) c = STONE.l
    if (hash2(x, y, 7) > 0.9 && v < 9) c = MOSS
    return c
  }
  // grade de ferro em cima do muro (barras finas e lanças)
  const bar = Math.floor(along) % 6 === 0
  if (bar && v < fenceTop) return v > fenceTop - 2 ? '#5a5866' : '#14131a'
  if ((Math.abs(v - (wallTop + 4)) < 0.6 || Math.abs(v - (wallTop + 12)) < 0.6) && v < fenceTop) return '#14131a'
  // além da grade: árvores mortas, cruzes, névoa iluminada pela lua
  if (v > treeTop) return null
  const tk = (along + side * 11) % 27
  const sway = Math.round(Math.sin(v / 7 + along / 27) * 1.4)
  const t = (tk + sway + 27) % 27
  if (t < 3 && v > wallTop) return t === 0 ? '#0c0d11' : '#15161c'
  // galhos tortos saindo do tronco
  const bt = (tk + 27 - Math.round((v - wallTop) / 2.2)) % 27
  if (v > wallTop + 18 && (bt === 3 || bt === 26) && hash2(Math.floor(along / 27), Math.floor(v / 4), side) > 0.35) return '#121318'
  // cruz distante
  const cx = Math.floor(along / 23) * 23 + 12
  if (hash2(Math.floor(along / 23), side, 4) > 0.55 && v > wallTop && v < wallTop + 12 && (Math.abs(along - cx) < 0.8 || (Math.abs(v - (wallTop + 8)) < 0.8 && Math.abs(along - cx) < 3))) return '#1c1c24'
  // névoa: clara embaixo, sumindo para cima; lua lavando de azul
  const fog = Math.max(0, 1 - (v - wallTop) / 26) * (0.65 + 0.35 * Math.sin(along / 9 + side))
  const sky = hash2(x, y, side + 3) < 0.04 ? '#1a1c26' : '#12131a'
  return fog > 0.05 ? mix(sky, '#5a6878', Math.min(0.85, fog)) : sky
}

// ---------------------------------------------------------------- objetos
// árvore morta: tronco cinza retorcido, galhos nus; v=1 tem um corvo, v=2 um farrapo pendurado
export function cemTree(v: number): Pix {
  const p = new Pix(54, 86)
  const r = rng(v * 37 + 5)
  const bark = { d: '#121116', m: '#2a2730', l: '#3e3a46', h: '#58546a' }
  shadow(p, 27, 82, 15, 3)
  for (let y = 34; y < 82; y++) {
    const t = (y - 34) / 48
    const cx = 27 + Math.sin(t * 2.6 + v * 1.7) * 3.5 * (1 - t)
    const w = 3.6 + t * 3 + (y > 75 ? (y - 75) * 1.1 : 0)
    for (let x = Math.floor(cx - w); x <= Math.ceil(cx + w); x++) {
      const k = (x - (cx - w)) / (2 * w)
      let c = k < 0.2 ? bark.h : k < 0.45 ? bark.l : k < 0.82 ? bark.m : bark.d
      if (hash2(x, y >> 1, v + 2) < 0.1) c = bark.d
      p.set(x, y, c)
    }
  }
  // galhos: recursão simples com afinamento
  const branch = (x: number, y: number, ang: number, len: number, w: number, depth: number) => {
    let bx = x, by = y
    for (let i = 0; i < len; i++) {
      bx += Math.cos(ang); by += Math.sin(ang)
      ang += (r() - 0.5) * 0.25
      p.set(bx, by, w > 1.2 ? bark.l : bark.m)
      if (w > 1.6) p.set(bx + 1, by, bark.m)
    }
    if (depth > 0) { branch(bx, by, ang - 0.5 - r() * 0.3, len * 0.6, w * 0.7, depth - 1); branch(bx, by, ang + 0.45 + r() * 0.3, len * 0.55, w * 0.7, depth - 1) }
  }
  branch(27, 40, -Math.PI / 2 - 0.9, 14, 2.2, 2)
  branch(27, 38, -Math.PI / 2 + 0.8, 15, 2.2, 2)
  branch(27, 34, -Math.PI / 2 + 0.05, 12, 2, 2)
  // raízes
  for (const [dx, len] of [[-1, 10], [1, 12], [1, 5]] as const) for (let i = 0; i < len; i++) p.set(27 + dx * (4 + i), 78 + Math.min(4, i * 0.45), i % 2 ? bark.m : bark.l)
  if (v === 1) { p.ellipse(15, 21, 2.6, 2, '#08080b'); p.set(13, 20, '#08080b'); p.set(12, 21, '#08080b'); p.set(16, 20, '#c03040'); p.line(15, 23, 15, 24, '#3a3030') } // corvo de olho vermelho
  if (v === 2) for (let i = 0; i < 9; i++) { p.set(39 + (i % 3 === 1 ? 1 : 0), 26 + i, i % 2 ? '#4a4252' : '#5a5262') }
  p.set(24, 58, MOSS_L); p.set(25, 59, MOSS)
  p.outline(OUT)
  return p
}
export const CEM_TREE_ANCHOR = { x: 27, y: 82 }

// lápide alta: v=0 estela arredondada com runa, v=1 cruz celta, v=2 obelisco rachado
export function graveTall(v: number): Pix {
  const p = new Pix(24, 44)
  shadow(p, 12, 41, 10, 2.6)
  p.poly([[4, 40], [20, 40], [21, 43], [3, 43]], STONE.d) // base
  p.hline(4, 20, 40, STONE.l)
  if (v === 0) {
    for (let y = 8; y < 40; y++) for (let x = 6; x < 18; x++) {
      const top = 8 + (Math.abs(x - 11.5) > 3 ? (Math.abs(x - 11.5) - 3) ** 2 / 3 : 0)
      if (y < top) continue
      p.set(x, y, x < 8 ? STONE.h : x > 15 ? STONE.d : STONE.m)
    }
    p.line(11, 14, 13, 14, '#22202a'); p.line(12, 13, 12, 20, '#22202a'); p.line(10, 22, 14, 22, '#22202a') // runa
    p.set(12, 16, SOUL)
  } else if (v === 1) {
    p.rect(10, 6, 5, 34, STONE.m); p.rect(10, 6, 1, 34, STONE.h); p.rect(14, 6, 1, 34, STONE.d)
    p.rect(4, 13, 17, 5, STONE.m); p.rect(4, 13, 17, 1, STONE.h); p.rect(4, 17, 17, 1, STONE.d)
    for (let a = 0; a < 6.28; a += 0.05) p.set(12.5 + Math.cos(a) * 4.6, 15.5 + Math.sin(a) * 4.6, STONE.l)
  } else {
    p.poly([[8, 40], [16, 40], [14, 6], [10, 6]], STONE.m)
    p.poly([[8, 40], [10, 40], [11, 6], [10, 6]], STONE.h)
    p.poly([[14, 40], [16, 40], [14, 6], [13.5, 6]], STONE.d)
    p.poly([[10, 6], [14, 6], [12, 1]], STONE.l)
    p.line(11, 18, 14, 27, '#1c1a22'); p.line(14, 27, 12, 33, '#1c1a22') // rachadura
  }
  for (let k = 0; k < 6; k++) { const x = 5 + ((k * 7 + v * 3) % 14), y = 30 + ((k * 5) % 10); if (p.alpha(x, y)) p.set(x, y, k % 2 ? MOSS : MOSS_L) }
  p.outline(OUT)
  return p
}
export const GRAVE_TALL_ANCHOR = { x: 12, y: 41 }

// lápide baixa (voadores passam por cima): v=0 arredondada, v=1 cruz de madeira, v=2 quebrada, v=3 laje com flores secas
export function grave(v: number): Pix {
  const p = new Pix(24, 24)
  shadow(p, 12, 21, 9, 2.4)
  // montinho de terra
  p.ellipse(12, 20, 9, 2.6, '#2a2420'); p.ellipse(12, 19.5, 7, 1.6, '#3a3028')
  if (v === 0) {
    for (let y = 6; y < 20; y++) for (let x = 6; x < 18; x++) {
      if (y < 6 + (Math.abs(x - 11.5) > 2.5 ? (Math.abs(x - 11.5) - 2.5) ** 2 / 2 : 0)) continue
      p.set(x, y, x < 8 ? STONE.h : x > 15 ? STONE.d : STONE.m)
    }
    p.hline(9, 14, 11, '#24222c'); p.hline(9, 13, 14, '#24222c')
  } else if (v === 1) {
    p.rect(11, 5, 3, 15, '#4a3a2a'); p.rect(11, 5, 1, 15, '#6a5440'); p.rect(7, 9, 11, 3, '#4a3a2a'); p.rect(7, 9, 11, 1, '#6a5440')
    p.set(16, 13, '#2a2018')
  } else if (v === 2) {
    p.poly([[6, 19], [17, 19], [17, 11], [13, 9], [10, 12], [6, 10]], STONE.m)
    p.poly([[6, 19], [8, 19], [8, 10], [6, 10]], STONE.h)
    p.poly([[18, 20], [22, 20], [21, 17], [18, 18]], STONE.l) // pedaço caído
  } else {
    p.poly([[4, 18], [20, 18], [18, 13], [6, 13]], STONE.m); p.hline(6, 18, 13, STONE.h); p.hline(4, 20, 18, STONE.d)
    for (const [x, y] of [[9, 12], [11, 11], [13, 12]] as const) { p.set(x, y, '#5a3a5a'); p.set(x, y + 1, '#3a4a38') }
  }
  p.outline(OUT)
  return p
}
export const GRAVE_ANCHOR = { x: 12, y: 21 }

// cova aberta: monte de terra atrás, buraco escuro com brilho frio (de onde os mortos saem)
export function openGrave(v: number): Pix {
  const p = new Pix(32, 24)
  shadow(p, 16, 20, 13, 2.6)
  p.ellipse(16, 10, 11, 4.5, '#3a3028'); p.ellipse(15, 9, 8, 3, '#4a3e32') // terra amontoada
  for (let k = 0; k < 6; k++) p.set(8 + k * 3, 8 + (k % 2), '#5a4c3e')
  p.poly([[6, 15], [16, 11], [27, 15], [16, 20]], '#0a090e')
  p.poly([[9, 15], [16, 12.5], [24, 15], [16, 18]], v ? '#0f2a24' : '#0c1f1c')
  p.set(16, 15, SOUL); p.set(15, 15, '#3a8a70'); p.set(17, 16, '#3a8a70')
  if (v) { p.line(23, 6, 27, 14, '#6a5440'); p.rect(25, 5, 4, 2, '#8a8a92') } // pá cravada
  p.outline(OUT)
  return p
}
export const OPEN_GRAVE_ANCHOR = { x: 16, y: 20 }

// velas no chão (chamas âmbar)
export function candles(v: number): Pix {
  const p = new Pix(20, 20)
  shadow(p, 10, 17, 7, 2)
  const set: [number, number][] = v ? [[5, 7], [10, 10], [14, 6]] : [[6, 9], [11, 6], [15, 10]]
  for (const [x, h] of set) {
    p.rect(x, 17 - h, 2, h, '#d8d0c0'); p.set(x, 17 - h, '#f0e8d8'); p.set(x + 1, 16, '#a89888')
    p.set(x, 18 - h - 2, CANDLE); p.set(x + 1, 18 - h - 2, '#ffd890'); p.set(x, 18 - h - 3, '#fff0c0')
  }
  p.ellipse(10, 17, 6, 1.2, '#b8a898')
  p.outline(OUT)
  return p
}
export const CANDLES_ANCHOR = { x: 10, y: 17 }

// estátua de anjo chorando (v=1 com a asa quebrada)
export function statue(v: number): Pix {
  const p = new Pix(30, 62)
  shadow(p, 15, 58, 12, 3)
  p.poly([[5, 50], [25, 50], [26, 58], [4, 58]], STONE.d); p.hline(5, 25, 50, STONE.l) // pedestal
  // asas
  const wing = (s: number) => { for (let i = 0; i < 16; i++) { const y = 16 + i, w = 9 - i * 0.45; p.hline(15 + s * 3, 15 + s * (3 + w), y, i % 4 === 0 ? STONE.l : STONE.m) } }
  wing(-1); if (!v) wing(1); else { for (let i = 0; i < 6; i++) p.hline(18, 18 + 5 - i, 16 + i, STONE.m); p.poly([[20, 56], [26, 56], [25, 53]], STONE.l) }
  // corpo (túnica) e cabeça baixa com as mãos no rosto
  p.poly([[11, 22], [19, 22], [21, 50], [9, 50]], STONE.m)
  p.poly([[11, 22], [13, 22], [12, 50], [9, 50]], STONE.h)
  p.poly([[18, 22], [19, 22], [21, 50], [19, 50]], STONE.d)
  for (let y = 28; y < 50; y += 5) p.line(13, y, 15, y + 6, '#3a3746')
  p.ellipse(15, 16, 3.6, 4, STONE.m); p.ellipse(14, 15, 1.8, 2, STONE.h)
  p.rect(12, 18, 6, 3, STONE.l) // mãos
  // lágrima escura e musgo
  p.set(15, 21, '#1a1820'); p.set(15, 22, '#1a1820'); p.set(15, 24, '#1a1820')
  for (let k = 0; k < 8; k++) { const x = 9 + ((k * 5) % 12), y = 40 + ((k * 3) % 10); if (p.alpha(x, y)) p.set(x, y, k % 2 ? MOSS : MOSS_L) }
  p.outline(OUT)
  return p
}
export const STATUE_ANCHOR = { x: 15, y: 58 }

// banco da capela (v=1 tombado)
export function pew(v: number): Pix {
  const p = new Pix(32, 22)
  shadow(p, 16, 18, 13, 2.4)
  const W = '#3a2a20', L = '#5a4230', D = '#24180f'
  if (!v) {
    p.poly([[4, 12], [26, 7], [28, 9], [6, 14]], L) // assento
    p.poly([[4, 4], [26, -1], [26, 7], [4, 12]], W) // encosto
    p.line(4, 4, 26, -1, L)
    p.rect(5, 13, 2, 5, D); p.rect(25, 8, 2, 6, D); p.rect(14, 11, 2, 5, D)
  } else {
    p.poly([[3, 15], [27, 12], [28, 17], [4, 19]], W); p.line(3, 15, 27, 12, L) // tombado
    p.poly([[6, 11], [26, 8], [27, 12], [5, 14]], L)
    p.set(12, 18, '#cfc8b4'); p.set(13, 18, '#cfc8b4')
  }
  p.outline(OUT)
  return p
}
export const PEW_ANCHOR = { x: 16, y: 18 }

// mausoléu (duas casas): frontão, colunas, porta escura com brilho verde-água e caveira no tímpano
export function mausoleum(frame: number): Pix {
  const p = new Pix(80, 96)
  shadow(p, 40, 90, 34, 5)
  // degraus
  p.poly([[6, 84], [74, 84], [78, 92], [2, 92]], STONE.d); p.hline(6, 74, 84, STONE.l)
  p.poly([[10, 78], [70, 78], [74, 84], [6, 84]], STONE.m); p.hline(10, 70, 78, STONE.h)
  // corpo
  for (let y = 30; y < 78; y++) for (let x = 12; x < 68; x++) {
    const course = Math.floor((y - 30) / 6)
    let c = x < 16 ? STONE.h : x > 63 ? STONE.d : (Math.floor((x + (course % 2) * 5) / 10) + course) % 2 ? STONE.m : '#45424f'
    if ((y - 30) % 6 === 0) c = '#2a2833'
    if (hash2(x, y, 4) > 0.95) c = MOSS
    p.set(x, y, c)
  }
  // colunas
  for (const cx of [17, 63]) { p.rect(cx - 4, 30, 8, 48, STONE.l); p.rect(cx - 4, 30, 2, 48, STONE.h); p.rect(cx + 2, 30, 2, 48, STONE.d); p.rect(cx - 5, 28, 10, 3, STONE.h); p.rect(cx - 5, 76, 10, 3, STONE.d) }
  // frontão
  p.poly([[6, 30], [74, 30], [40, 6]], STONE.m); p.poly([[6, 30], [40, 6], [40, 10], [12, 28]], STONE.h); p.hline(6, 74, 30, STONE.d)
  p.poly([[16, 27], [64, 27], [40, 12]], '#3a3746')
  // caveira no tímpano
  p.ellipse(40, 20, 4.5, 4, '#cfc8b4'); p.set(38, 20, '#14121a'); p.set(42, 20, '#14121a'); p.rect(38, 23, 5, 2, '#b8b0a0'); p.set(40, 24, '#14121a')
  // porta
  p.poly([[30, 78], [50, 78], [50, 46], [40, 38], [30, 46]], '#08070c')
  const g = frame ? 1 : 0.8
  p.ellipse(40, 66, 7 * g, 10 * g, '#0f2a24'); p.ellipse(40, 66, 4 * g, 6 * g, '#1f5a4a'); p.ellipse(40, 66, 1.6 * g, 2.6 * g, SOUL)
  p.line(30, 46, 40, 38, STONE.l); p.line(40, 38, 50, 46, STONE.d)
  // correntes rompidas
  for (let i = 0; i < 6; i++) { p.set(29 - (i % 2), 52 + i * 2, '#6a6876'); p.set(51 + (i % 2), 54 + i * 2, '#6a6876') }
  // trepadeira seca
  for (let i = 0; i < 40; i += 2) { const x = 14 + Math.round(Math.sin(i / 5) * 2); p.set(x, 34 + i, MOSS); if (i % 6 === 0) p.set(x + 1, 34 + i, MOSS_L) }
  p.outline(OUT)
  return p
}
export const MAUSOLEUM_ANCHOR = { x: 40, y: 88 }

// altar profanado (duas casas): pedra rachada, pano manchado, velas e um crânio
export function altar(frame: number): Pix {
  const p = new Pix(64, 44)
  shadow(p, 32, 39, 28, 4)
  p.poly([[6, 22], [58, 22], [60, 38], [4, 38]], STONE.m)
  p.poly([[6, 22], [12, 22], [10, 38], [4, 38]], STONE.h)
  p.poly([[54, 22], [58, 22], [60, 38], [56, 38]], STONE.d)
  p.poly([[3, 18], [61, 18], [62, 23], [2, 23]], STONE.l); p.hline(3, 61, 18, STONE.h)
  // pano escuro com mancha
  p.poly([[18, 18], [46, 18], [44, 34], [20, 34]], '#3a1424'); p.poly([[26, 22], [36, 21], [38, 30], [28, 31]], BLOOD)
  p.line(30, 22, 34, 34, '#1a0a12')
  p.line(48, 24, 52, 36, '#1c1a22') // rachadura
  // velas e crânio
  for (const [x, h] of [[8, 6], [13, 9], [51, 8], [56, 5]] as const) { p.rect(x, 18 - h, 2, h, '#d8d0c0'); p.set(x, 16 - h, frame ? '#ffd890' : CANDLE); p.set(x, 15 - h, '#fff0c0') }
  p.ellipse(32, 14, 4, 3.6, '#cfc8b4'); p.set(30, 14, '#14121a'); p.set(34, 14, '#14121a'); p.rect(30, 16, 5, 2, '#b8b0a0')
  p.outline(OUT)
  return p
}
export const ALTAR_ANCHOR = { x: 32, y: 38 }

// ---------------------------------------------------------------- primeiro plano (na frente de tudo, sem cobrir o tabuleiro)
// galhos secos pendurados nos cantos de cima
export function cemBranches(v: number): Pix {
  const p = new Pix(96, 46)
  const r = rng(v * 19 + 6)
  const draw = (x: number, y: number, ang: number, len: number, depth: number) => {
    let bx = x, by = y
    for (let i = 0; i < len; i++) { bx += Math.cos(ang); by += Math.sin(ang); ang += (r() - 0.5) * 0.3; p.set(bx, by, '#07070a'); if (depth > 1) p.set(bx, by + 1, '#07070a') }
    if (depth > 0) { draw(bx, by, ang + 0.6, len * 0.6, depth - 1); draw(bx, by, ang - 0.5, len * 0.55, depth - 1) }
  }
  draw(-2, 2, 0.35, 34, 3)
  draw(-2, 14, 0.15, 22, 2)
  draw(10, -2, 1.1, 18, 2)
  return p
}
// grade de ferro torta nos cantos de baixo
export function cemFence(v: number): Pix {
  const p = new Pix(52, 32)
  const tilt = v ? -0.12 : 0.1
  for (let i = 0; i < 7; i++) {
    const x0 = 3 + i * 7, h = 22 + ((i * 5 + v) % 4) * 2
    for (let k = 0; k < h; k++) p.set(x0 + k * tilt, 31 - k, '#06060a')
    p.set(x0 + h * tilt, 31 - h, '#06060a'); p.set(x0 + h * tilt - 1, 32 - h, '#06060a'); p.set(x0 + h * tilt + 1, 32 - h, '#06060a') // lança
  }
  for (const yy of [12, 24]) for (let x = 2; x < 50; x++) p.set(x, 31 - yy + Math.round((x - 25) * tilt * -0.4), '#06060a')
  return p
}
// alma: partícula (o brilho é feito na cena); aqui só a forma para o bestiário/efeitos
export function wisp(v: number): Pix {
  const p = new Pix(6, 8)
  p.ellipse(3, 2.5, 2.2, 2.2, v ? SOUL : SOUL_L)
  for (let i = 0; i < 4; i++) p.set(3 + (i % 2 ? 1 : -1) * (i > 1 ? 1 : 0), 4 + i, i < 2 ? SOUL : '#3a8a70')
  return p
}

// ícones 16×16 dos materiais e equipamentos do Cemitério
export function item6(kind: string): Pix | null {
  const p = new Pix(16, 16)
  switch (kind) {
    case 'po_osso':
      p.ellipse(8, 11, 5.5, 3, '#cfc8b4'); p.ellipse(7, 10, 3, 1.6, '#e8e0d0'); for (const [x, y] of [[3, 13], [12, 13], [9, 8]] as const) p.set(x, y, '#a09884')
      p.line(4, 4, 9, 7, '#e8e0d0'); p.set(3, 3, '#e8e0d0'); p.set(3, 5, '#e8e0d0'); break
    case 'vela_funebre':
      p.rect(6, 5, 4, 10, '#d8d0c0'); p.rect(6, 5, 1, 10, '#f0e8d8'); p.rect(9, 5, 1, 10, '#a89888'); p.set(7, 3, CANDLE); p.set(8, 3, '#ffd890'); p.set(7, 2, '#fff0c0')
      p.set(9, 7, '#c8c0b0'); p.set(9, 8, '#c8c0b0'); break
    case 'ectoplasma':
      p.ellipse(8, 9, 5, 4.5, '#1f5a4a'); p.ellipse(7, 8, 3.4, 3, SOUL); p.set(6, 7, SOUL_L); p.set(4, 13, SOUL); p.set(11, 14, '#3a8a70'); break
    case 'garra_carnical':
      for (let k = 0; k < 3; k++) for (let i = 0; i < 9; i++) { const x = 4 + k * 3 + Math.round(i * 0.35), y = 3 + i; p.set(x, y, i < 2 ? '#e8e0d0' : '#8a8070') }
      p.rect(3, 12, 10, 3, '#5a4a40'); break
    case 'lapide_runica':
      for (let y = 3; y < 15; y++) for (let x = 4; x < 12; x++) if (y > 3 + Math.abs(x - 7.5) / 2) p.set(x, y, x < 6 ? STONE.h : STONE.m)
      p.line(7, 6, 8, 6, SOUL); p.line(8, 6, 8, 11, SOUL); p.line(6, 9, 10, 9, SOUL); p.set(9, 12, SOUL_L); break
    case 'cota_escudeiro':
      p.poly([[4, 3], [12, 3], [13, 13], [3, 13]], '#5a4a40'); for (let y = 4; y < 13; y += 3) p.hline(4, 12, y, '#cfc8b4'); p.poly([[6, 3], [10, 3], [8, 6]], '#24180f'); break
    case 'manto_veu':
      p.poly([[5, 2], [11, 2], [14, 14], [2, 14]], '#3a2a48'); p.poly([[6, 2], [10, 2], [8, 6]], '#14101a'); for (const [x, y] of [[4, 12], [8, 10], [12, 13]] as const) p.set(x, y, '#9a6ad8'); break
    case 'botas_coveiro':
      p.rect(3, 4, 4, 8, '#3a3440'); p.rect(9, 4, 4, 8, '#3a3440'); p.rect(2, 11, 6, 3, '#6a6876'); p.rect(8, 11, 6, 3, '#6a6876'); p.hline(3, 6, 6, '#24202a'); p.hline(9, 12, 6, '#24202a'); break
    case 'anel_ectoplasma':
      for (let a = 0; a < 6.28; a += 0.2) p.set(8 + Math.cos(a) * 4, 10 + Math.sin(a) * 3, '#8a8a92')
      p.ellipse(8, 5, 2.6, 2.4, SOUL); p.set(7, 4, SOUL_L); break
    case 'amuleto_lapides':
      p.line(3, 2, 8, 6, '#8a7a5a'); p.line(13, 2, 8, 6, '#8a7a5a')
      for (let y = 6; y < 15; y++) for (let x = 5; x < 11; x++) if (y > 6 + Math.abs(x - 7.5) / 1.5) p.set(x, y, x < 7 ? STONE.h : STONE.m)
      p.set(8, 10, SOUL); p.set(8, 11, SOUL); p.set(7, 11, SOUL); p.set(9, 11, SOUL); break
    default: return null
  }
  p.outline(OUT)
  return p
}
