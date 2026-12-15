// Pântano da Corrupção (fase 5, zona 4): chão de lama e capim morto, água parada e poças tóxicas animadas, fundo de
// mangue morto com névoa verde, árvores mortas com barba-de-velho, totens de crânios, pedras musgosas, juncos,
// cogumelos tóxicos, troncos caídos e a palafita em ruínas do covil.
// Mesma geometria das outras zonas (losango 32×20, paredes de 48 px). Paleta: lama oliva escura, água verde-preta,
// veneno verde-limão, madeira podre, roxo doente nos totens, em linha com as referências de dark fantasy.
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
const WOOD = { d: '#1c150e', m: '#3a2c1c', l: '#54412a', h: '#6e5838' }
const MOSS = { d: '#1e2a14', m: '#34481e', l: '#4e6a2a', h: '#7a9a3a' }
const TOX = { d: '#2a5a12', m: '#5aa81e', l: '#9ae03a', h: '#e0ff8a' }
const BONE = { d: '#8a8268', m: '#b8b090', l: '#e0d8b8' }
const shadow = (p: Pix, cx: number, cy: number, rx: number, ry = 3) => p.ellipse(cx, cy, rx, ry, [6, 10, 4, 120])

// ---------------------------------------------------------------- pisos
// lama oliva com tufos de capim morto, poças rasas e ossinhos (v=0..5)
export function mudTile(v: number): Pix {
  const p = new Pix(TW, TH)
  const r = rng(v * 53 + 11)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const n = hash2(x >> 1, y, v + 70)
    let c = n < 0.2 ? '#262a16' : n > 0.84 ? '#3e4224' : (x + 2 * y + v) % 9 ? '#30341c' : '#2b2f18'
    if (hash2(x, y, v + 5) > 0.95) c = '#4a4a2a'
    p.set(x, y, c)
  }
  // poça rasa refletindo o céu doente
  if (v % 3 === 0) { const cx = 10 + r() * 12, cy = 8 + r() * 4; p.ellipse(cx, cy, 4, 1.6, '#1a2a1c'); p.set(cx - 1, cy - 0.5, '#4a6a3a') }
  // tufos de capim morto
  for (let k = 0; k < 4; k++) { const x = 5 + r() * 22, y = 5 + r() * 10; if (inDiamond(Math.round(x), Math.round(y))) { p.set(x, y, '#6a6a3a'); p.set(x + 1, y - 1, '#8a8448'); p.set(x - 1, y - 1, '#5a5a30') } }
  // ossinho
  if (v === 4) { p.line(12, 11, 17, 9, BONE.m); p.set(12, 11, BONE.l); p.set(17, 9, BONE.l) }
  if (v === 5) for (let k = 0; k < 5; k++) { const x = 8 + r() * 16, y = 6 + r() * 8; if (inDiamond(Math.round(x), Math.round(y))) p.set(x, y, TOX.d) }
  bevel(p, '#4a4a2a', '#0e0f08', '#1a1c10')
  return p
}
// água parada: verde-preta, lentilha-d'água, reflexos que andam (4 quadros)
export function swampTile(frame: number): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    // água parada azul-esverdeada (o chão é oliva): o canal se lê pela cor, não só por ser mais escuro
    const wave = Math.sin((x + frame * 2) / 5) + Math.sin((y * 1.5 - frame) / 3)
    let c = wave > 1.55 ? '#5e8e7a' : wave > 1.1 ? '#2f5a50' : wave < -1.1 ? '#0e2220' : '#1a3a34'
    if (hash2(x >> 1, y, 21) > 0.92) c = '#5a7a2a' // lentilha-d'água
    if (hash2(x, y, frame + 31) > 0.99) c = '#a8c890'
    p.set(x, y, c)
  }
  return p
}
// poça tóxica: verde-limão que borbulha (4 quadros)
export function toxicTile(frame: number): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const d = Math.abs(x + 0.5 - TW / 2) / (TW / 2) + Math.abs(y + 0.5 - TH / 2) / (TH / 2)
    const wave = Math.sin((x - frame * 2) / 4) + Math.sin((y * 1.7 + frame) / 3)
    let c = d > 0.86 ? '#2a3a16' : wave > 1.2 ? TOX.l : wave < -1 ? TOX.d : TOX.m
    p.set(x, y, c)
  }
  // bolhas que crescem e estouram
  for (let k = 0; k < 3; k++) {
    const bx = 7 + ((k * 11 + frame * 3) % 18), by = 6 + ((k * 5 + frame) % 8), s = (frame + k) % 4
    if (!inDiamond(bx, by)) continue
    if (s < 3) { p.set(bx, by, TOX.h); if (s > 0) { p.set(bx + 1, by, TOX.h); p.set(bx, by - 1, TOX.l) } }
    else { p.set(bx - 1, by, TOX.h); p.set(bx + 2, by, TOX.h) }
  }
  return p
}

// ---------------------------------------------------------------- fundo: mangue morto com névoa verde
export function pantanoBackdrop(n: number): { pix: Pix; oy: number } {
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
      const c = swampPixel(along, v, side, x, y)
      if (c) p.set(x, Y(y), isLeft ? c : mix(c, '#000000', 0.2))
    }
  }
  return { pix: p, oy: top0 }
}
function swampPixel(along: number, v: number, side: number, x: number, y: number): string | null {
  const top = WALL_H + 12 + Math.sin(along / 8 + side) * 4 + hash2(along >> 3, side, 41) * 8
  if (v > top) return null
  if (v < 2) return '#0a0d06'
  // troncos de mangue com raízes em arco
  const tk = (along + side * 11) % 23
  const lean = Math.round(Math.sin(v / 7 + along / 23) * 1.4)
  const t = (tk + lean + 23) % 23
  if (t < 3 && v > 8 && v < top - 4) return t === 0 ? '#0a0c07' : t === 2 ? '#1c1e12' : '#14160d'
  if (v <= 8 && Math.abs(((along + side * 11) % 23) - 1.5 - (8 - v) * 0.6) < 0.8) return '#14160d' // raiz em arco
  if (v <= 8 && Math.abs(((along + side * 11) % 23) - 1.5 + (8 - v) * 0.6) < 0.8) return '#14160d'
  // barba-de-velho pendurada
  if ((along * 5 + side) % 17 === 0 && v > top - 26 && v < top - 4) return hash2(x, y, 9) < 0.5 ? '#4a5a34' : '#3a4a2a'
  // olhos verdes no escuro
  const eb = Math.floor(along / 41)
  if ((eb * 41 + 17 + side * 3 === Math.floor(along) || eb * 41 + 20 + side * 3 === Math.floor(along)) && Math.abs(v - (20 + (eb % 3) * 5)) < 0.6 && hash2(eb, side, 4) > 0.5) return TOX.l
  // névoa verde baixa
  if (v < 18) {
    const mist = 0.6 - v / 30
    const under = hash2(x, y, 2) < 0.25 ? '#1c2412' : '#12180c'
    return mist > 0 ? mix(under, '#4a6a3a', mist * (0.7 + 0.3 * Math.sin(along / 13))) : under
  }
  // copas ralas e doentes
  const bx = Math.floor(along / 13), by = Math.floor((v - 18) / 10)
  const cx = bx * 13 + 6.5, cy = 18 + by * 10 + 5
  const d = Math.hypot((along - cx) / 7, (v - cy) / 5)
  let c = d < 0.6 ? '#28321a' : d < 0.95 ? '#1c2414' : '#12180c'
  if (hash2(x, y, side + 6) < 0.1) c = '#0c1008'
  if (top - v < 1.5) c = '#3a4a26'
  return c
}

// ---------------------------------------------------------------- objetos
// árvore morta com barba-de-velho (pilar: barra a visão e a Golfada); v=0..2
export function deadTree(v: number): Pix {
  const p = new Pix(40, 64)
  const r = rng(v * 17 + 3)
  shadow(p, 20, 60, 14, 3)
  // raízes em arco saindo da lama
  for (const [x0, x1] of [[8, 15], [32, 25], [12, 18]] as const) p.line(x0, 60, x1, 50, WOOD.m)
  // tronco torto
  for (let y = 18; y < 60; y++) {
    const cx = 20 + Math.sin(y / 9 + v) * 2.5, w = 3 + (y - 18) / 18
    for (let x = Math.floor(cx - w); x <= Math.ceil(cx + w); x++) { const k = (x - (cx - w)) / (2 * w); p.set(x, y, k < 0.25 ? WOOD.l : k < 0.7 ? WOOD.m : WOOD.d) }
  }
  // galhos secos
  const branches: [number, number, number, number][] = [[20, 20, 6, 4], [20, 22, 34, 8], [19, 30, 4, 22], [21, 34, 36, 26], [20, 18, 22, 2]]
  for (const [x0, y0, x1, y1] of branches) { p.line(x0, y0, x1, y1, WOOD.m); p.line(x0, y0 + 1, x1, y1 + 1, WOOD.d) }
  // barba-de-velho pendurada nos galhos
  for (let k = 0; k < 7; k++) {
    const x = 6 + r() * 28, y0 = 6 + r() * 20, len = 6 + r() * 12
    for (let y = y0; y < y0 + len; y++) p.set(x + Math.sin(y / 3) * 0.6, y, y % 3 ? '#5a6a40' : '#46563a')
  }
  // cogumelo-orelha brilhante no tronco
  if (v !== 1) { p.ellipse(16, 44, 2.4, 1.2, TOX.m); p.set(15, 44, TOX.h) }
  p.outline(OUT)
  return p
}
export const TREE_ANCHOR = { x: 20, y: 60 }

// totem de crânios (pilar) com um olho roxo aceso
export function totem(v: number): Pix {
  const p = new Pix(24, 56)
  shadow(p, 12, 52, 9, 2.6)
  p.rect(10, 10, 4, 42, WOOD.m); p.vline(10, 10, 51, WOOD.l); p.vline(13, 10, 51, WOOD.d)
  for (const y of [12, 26, 40]) {
    p.ellipse(12, y, 5, 4.5, BONE.m); p.ellipse(11, y - 1, 3.5, 3, BONE.l)
    p.set(10, y, '#1a1410'); p.set(14, y, '#1a1410'); p.hline(10, 14, y + 3, BONE.d)
  }
  p.set(10, 12, '#c08aff'); p.set(14, 12, '#c08aff') // olhos acesos no crânio de cima
  p.line(4, 20, 20, 18, WOOD.d); for (const x of [5, 19]) { p.line(x, 20, x, 26 + v, '#6a5a3a'); p.set(x, 27 + v, '#b06aff') }
  p.outline(OUT)
  return p
}
export const TOTEM_ANCHOR = { x: 12, y: 52 }

// pedra musgosa (sólida)
export function rock(v: number): Pix {
  const p = new Pix(30, 26)
  shadow(p, 15, 22, 13, 3)
  p.poly([[3, 22], [5, 11], [12, 5], [21, 6], [27, 13], [27, 22]], '#3a3a32')
  p.poly([[3, 22], [5, 11], [12, 5], [12, 22]], '#4a4a3e')
  p.poly([[21, 6], [27, 13], [27, 22], [23, 22]], '#262620')
  // musgo por cima
  p.poly([[5, 12], [12, 5], [21, 6], [25, 11], [15, 12 + v]], MOSS.m)
  for (const [x, y] of [[9, 8], [14, 7], [19, 8], [22, 10]] as const) p.set(x, y, MOSS.h)
  for (const x of [7, 13, 20]) p.vline(x, 12, 15 + (x % 3), MOSS.d)
  p.outline(OUT)
  return p
}
export const ROCK_ANCHOR = { x: 15, y: 22 }

// juncos e taboas (baixo)
export function reeds(v: number): Pix {
  const p = new Pix(24, 30)
  shadow(p, 12, 27, 9, 2.4)
  const r = rng(v * 7 + 2)
  for (let k = 0; k < 9; k++) {
    const x0 = 4 + r() * 16, h = 14 + r() * 12, bend = (r() - 0.5) * 6
    p.line(x0, 27, x0 + bend, 27 - h, k % 2 ? '#5a6a2a' : '#4a5a22')
    if (k % 3 === 0) { p.rect(x0 + bend - 1, 27 - h, 2, 5, '#4a3020'); p.set(x0 + bend - 1, 27 - h, '#6a4a30') } // taboa
  }
  p.outline(OUT)
  return p
}
export const REEDS_ANCHOR = { x: 12, y: 27 }

// cogumelos tóxicos que brilham (baixo)
export function shrooms(v: number): Pix {
  const p = new Pix(22, 20)
  shadow(p, 11, 17, 8, 2)
  const caps: [number, number, number][] = v ? [[7, 9, 4], [14, 11, 3], [11, 14, 2]] : [[10, 8, 4.5], [5, 12, 2.6], [16, 13, 2.4]]
  for (const [cx, cy, w] of caps) {
    p.rect(cx - 0.5, cy, 1.6, 17 - cy, '#c8c0a0')
    p.ellipse(cx, cy, w, w * 0.6, TOX.m); p.ellipse(cx - w * 0.3, cy - w * 0.2, w * 0.5, w * 0.3, TOX.l)
    p.set(cx + w * 0.4, cy, TOX.h)
  }
  p.outline(OUT)
  return p
}
export const SHROOMS_ANCHOR = { x: 11, y: 17 }

// tronco caído e podre (baixo)
export function log(v: number): Pix {
  const p = new Pix(34, 20)
  shadow(p, 17, 16, 14, 2.6)
  p.poly([[3, 12], [26, 4], [30, 9], [7, 17]], WOOD.m)
  p.line(3, 12, 26, 4, WOOD.l); p.line(7, 17, 30, 9, WOOD.d)
  p.ellipse(28, 6.5, 3, 3, WOOD.l); p.ellipse(28, 6.5, 1.6, 1.6, WOOD.d) // ponta cortada
  for (const [x, y] of [[10, 11], [16, 9], [21, 7]] as const) { p.set(x, y, MOSS.l); p.set(x + 1, y, MOSS.m) }
  if (v) { p.ellipse(13, 12, 2, 1, TOX.m); p.set(12, 12, TOX.h) }
  p.outline(OUT)
  return p
}
export const LOG_ANCHOR = { x: 17, y: 16 }

// palafita em ruínas (duas casas): cabana torta sobre estacas, telhado de palha caído, lanterna acesa
export function hut(frame: number): Pix {
  const p = new Pix(84, 82)
  shadow(p, 42, 77, 34, 5)
  for (const x of [16, 32, 52, 68]) { p.rect(x, 52, 3, 25, WOOD.d); p.vline(x, 52, 76, WOOD.m) } // estacas
  p.poly([[10, 54], [74, 48], [76, 54], [12, 60]], WOOD.m) // plataforma
  p.line(10, 54, 74, 48, WOOD.h)
  p.poly([[16, 52], [16, 28], [66, 24], [68, 48]], '#3a2e20') // paredes
  for (let y = 30; y < 52; y += 5) p.line(16, y, 67, y - 4, '#2a2016')
  p.rect(34, 36, 10, 14, '#0e0b08') // porta escura
  p.poly([[10, 30], [40, 8], [74, 26], [70, 30], [40, 14], [14, 34]], '#6a5a2a') // telhado de palha
  p.poly([[40, 8], [74, 26], [64, 24], [40, 12]], '#4a4020')
  for (let k = 0; k < 10; k++) p.line(14 + k * 6, 32 - k * 0.4, 16 + k * 6, 36 - k * 0.4, '#5a4a22') // palha caindo
  // crânio pendurado e lanterna
  p.ellipse(56, 40, 3, 2.6, BONE.m); p.set(55, 40, '#1a1410'); p.set(57, 40, '#1a1410')
  p.line(24, 30, 24, 36, '#4a4a52'); p.rect(22, 37, 5, 6, '#2e2a24'); p.rect(23, 38, 3, 4, frame ? '#ffd890' : '#ffb04a')
  p.outline(OUT)
  return p
}
export const HUT_ANCHOR = { x: 42, y: 76 }

// ---------------------------------------------------------------- primeiro plano
// barba-de-velho e galhos pendurados nos cantos de cima
export function hangingMoss(v: number): Pix {
  const p = new Pix(96, 52)
  const r = rng(v * 29 + 5)
  for (let x = 0; x < 96; x++) { const h = 4 + Math.sin(x / 7 + v) * 2 + (x < 44 ? 5 : 0); for (let y = 0; y < h; y++) p.set(x, y, '#070905') }
  p.line(0, 8, 60, 3, '#070905'); p.line(0, 9, 60, 4, '#070905')
  for (let k = 0; k < 16; k++) {
    const x = 2 + r() * 70, len = 10 + r() * (x < 40 ? 36 : 18)
    for (let y = 4; y < len; y++) p.set(x + Math.sin(y / 4 + k) * 1.2, y, '#070905')
  }
  return p
}
// juncos escuros nos cantos de baixo
export function pantanoFront(v: number): Pix {
  const p = new Pix(52, 36)
  for (let x = 0; x < 52; x++) for (let y = 30 + Math.round(Math.sin(x / 5 + v) * 2); y < 36; y++) p.set(x, y, '#070905')
  const r = rng(v * 13 + 1)
  for (let k = 0; k < 14; k++) { const x0 = 2 + r() * 48, h = 10 + r() * 22; p.line(x0, 36, x0 + (r() - 0.5) * 8, 36 - h, '#070905') }
  return p
}

// ícones 16×16 dos materiais e equipamentos do Pântano
export function item8(kind: string): Pix | null {
  const p = new Pix(16, 16)
  switch (kind) {
    case 'lodo_corrompido':
      p.ellipse(8, 11, 6, 3.5, '#2a3a16'); p.ellipse(8, 9, 4.5, 3, MOSS.m); p.ellipse(7, 8, 2, 1.2, MOSS.h); p.set(11, 10, TOX.l); break
    case 'seiva_podre':
      p.rect(5, 4, 6, 10, '#3a2a1a'); p.rect(6, 2, 4, 2, '#5a4a30'); p.rect(6, 6, 4, 7, '#8a6a1a'); p.set(7, 7, '#e0c04a'); p.set(8, 14, '#8a6a1a'); break
    case 'escama_brejo':
      for (const [x, y] of [[5, 5], [9, 5], [7, 8], [11, 8], [5, 11], [9, 11]] as const) { p.ellipse(x, y, 2.4, 2, '#4a6a3a'); p.set(x - 1, y - 1, '#8aaa6a') } break
    case 'raiz_mandragora':
      p.ellipse(8, 7, 3.5, 3, '#8a6a4a'); p.line(6, 9, 3, 14, '#6a4a2a'); p.line(10, 9, 13, 14, '#6a4a2a'); p.line(8, 10, 8, 14, '#6a4a2a')
      p.line(8, 4, 5, 1, MOSS.l); p.line(8, 4, 11, 1, MOSS.l); p.set(7, 7, '#1a1008'); p.set(9, 7, '#1a1008'); break
    case 'glandula_hidra':
      p.ellipse(8, 9, 5.5, 5, '#5a3a4a'); p.ellipse(8, 9, 3.5, 3.2, TOX.m); p.ellipse(7, 8, 1.4, 1, TOX.h); p.line(8, 4, 8, 1, '#5a3a4a'); break
    case 'gibao_escamas':
      p.poly([[4, 3], [12, 3], [13, 13], [3, 13]], '#3a4a2a'); p.poly([[6, 3], [10, 3], [8, 6]], '#1a2010')
      for (const [x, y] of [[5, 8], [8, 9], [11, 8], [6, 11], [10, 11]] as const) p.set(x, y, '#8aaa6a'); break
    case 'manto_brejo':
      p.poly([[5, 2], [11, 2], [14, 14], [2, 14]], '#2a3a22'); p.poly([[6, 2], [10, 2], [8, 6]], '#12180c')
      for (let x = 3; x < 14; x += 2) p.set(x, 13, MOSS.h); break
    case 'botas_palafita':
      p.rect(3, 2, 4, 10, '#4a3a22'); p.rect(9, 2, 4, 10, '#4a3a22'); p.rect(2, 11, 6, 3, '#8a7a5a'); p.rect(8, 11, 6, 3, '#8a7a5a')
      p.hline(3, 6, 4, '#2a2014'); p.hline(9, 12, 4, '#2a2014'); break
    case 'anel_peconha':
      for (let a = 0; a < 6.28; a += 0.2) p.set(8 + Math.cos(a) * 4, 10 + Math.sin(a) * 3, '#8a8a7a')
      p.ellipse(8, 5, 2.6, 2.6, TOX.m); p.set(7, 4, TOX.h); break
    case 'amuleto_hidra':
      p.line(3, 2, 8, 6, '#6a5a3a'); p.line(13, 2, 8, 6, '#6a5a3a')
      p.poly([[6, 7], [10, 7], [8, 15]], BONE.l); p.line(8, 8, 8, 13, BONE.d); p.set(8, 14, TOX.m); break
    default: return null
  }
  p.outline(OUT)
  return p
}
