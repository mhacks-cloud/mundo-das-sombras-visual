// Minas de Cristal (fase 5, zona 3): chão de rocha com veios, fenda, lago subterrâneo animado, parede da caverna
// com escoras e veios, cristais altos e baixos, escoras, rochas de minério, vagonetes, lampiões e o geodo gigante.
// Mesma geometria do Breu e do Cemitério (losango 32×20, paredes de 48 px). Paleta: rocha fria cinza-arroxeada,
// cristais ciano e lilás, madeira escura e lampiões âmbar, em linha com as referências de dark fantasy.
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
const ROCK = { d: '#1c1922', m: '#3a3442', l: '#4e4758', h: '#686076' }
// cristal: ciano (v par) ou lilás (v ímpar), em quatro tons do escuro ao brilho
const CRY = [
  { d: '#1e4a6a', m: '#3a8ac0', l: '#6ad0ff', h: '#d8f6ff' },
  { d: '#3a2a6a', m: '#6a4ac0', l: '#b08aff', h: '#efe0ff' },
]
const WOOD = { d: '#24180f', m: '#4a3220', l: '#6a4a30', h: '#8a6a48' }
const AMBER = '#ffb04a'
const shadow = (p: Pix, cx: number, cy: number, rx: number, ry = 3) => p.ellipse(cx, cy, rx, ry, [6, 6, 12, 120])

// ---------------------------------------------------------------- pisos
// rocha com cascalho e, às vezes, um veio de cristal aflorando (v=4 ciano, v=5 lilás)
export function rockTile(v: number): Pix {
  const p = new Pix(TW, TH)
  const r = rng(v * 71 + 9)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const n = hash2(x >> 1, y, v + 40)
    let c = n < 0.18 ? '#2a2632' : n > 0.85 ? '#423b4a' : (x + y + v) % 7 ? '#35303d' : '#2f2b37'
    if (hash2(x, y, v + 3) > 0.95) c = '#55505e'
    p.set(x, y, c)
  }
  // pedriscos
  for (let k = 0; k < 6; k++) { const x = 4 + r() * 24, y = 4 + r() * 12; if (inDiamond(Math.round(x), Math.round(y))) { p.set(x, y, '#5a5466'); p.set(x + 1, y, '#211e28') } }
  // rachadura comprida
  if (v % 3 === 1) { let x = 7 + r() * 4, y = 8 + r() * 3; for (let i = 0; i < 14; i++) { x += 1; y += r() < 0.5 ? 0.45 : -0.35; if (inDiamond(Math.round(x), Math.round(y))) p.set(x, y, '#18151d') } }
  if (v >= 4) {
    const C = CRY[v % 2]
    let x = 9, y = 12
    for (let i = 0; i < 12; i++) { x += 1; y -= 0.45; p.set(x, y, i % 3 ? C.m : C.l); if (i % 4 === 1) p.set(x, y - 1, C.h) }
  }
  bevel(p, '#5a5466', '#0c0a10', '#18151d')
  return p
}
// fenda sem fundo: escuro com lascas de cristal brilhando lá embaixo (bloqueia; voadores passam)
export function chasmTile(v: number): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const d = Math.abs(x + 0.5 - TW / 2) / (TW / 2) + Math.abs(y + 0.5 - TH / 2) / (TH / 2)
    const far = y + 0.5 < TH / 2 // metade de cima: a parede de dentro, vista de frente; metade de baixo: a beirada perto
    let c: string
    if (d > 0.84) c = far ? '#4e4758' : '#686076' // beirada de rocha, clara para a fenda saltar do chão
    else if (far && d > 0.5) c = d > 0.7 ? '#2a2632' : '#17141d' // parede de dentro descendo para o escuro
    else c = '#030205'
    if (c === '#030205' && hash2(x, y, v + 2) > 0.95) c = (x + y) % 2 ? '#1e4a6a' : '#3a2a6a'
    p.set(x, y, c)
  }
  // lascas de cristal brilhando lá no fundo
  const C = CRY[v % 2]
  p.set(14, 13, C.l); p.set(15, 12, C.h); p.set(19, 14, C.m); p.set(18, 13, C.l)
  return p
}
// lago subterrâneo: água escura iluminada de baixo, ondinhas animadas (4 quadros)
export function lakeTile(frame: number): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const wave = Math.sin((x + frame * 2) / 4) + Math.sin((y * 1.6 - frame) / 3)
    let c = wave > 1.2 ? '#2a6a8a' : wave < -1.1 ? '#0a1e2c' : '#123448'
    if (hash2(x, y, 7) > 0.97) c = '#1e4a6a'
    if (hash2(x, y, frame + 11) > 0.988) c = '#9ae8ff'
    p.set(x, y, c)
  }
  for (let k = 0; k < 2; k++) { const bx = 8 + ((frame * 7 + k * 13) % 16), by = 6 + ((frame * 3 + k * 5) % 8); if (inDiamond(bx, by)) { p.set(bx, by, '#6ad0ff'); p.set(bx + 1, by, '#3a8ac0') } }
  return p
}

// ---------------------------------------------------------------- fundo: parede da caverna com escoras e veios
export function cristalBackdrop(n: number): { pix: Pix; oy: number } {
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
      const c = wallPixel(along, v, side, x, y)
      if (c) p.set(x, Y(y), isLeft ? c : mix(c, '#000000', 0.22))
    }
  }
  return { pix: p, oy: top0 }
}
function wallPixel(along: number, v: number, side: number, x: number, y: number): string | null {
  const top = WALL_H + 14 + Math.round(Math.sin(along / 7 + side) * 3 + Math.sin(along / 3.1) * 1.5) // teto irregular
  if (v < 2) return '#0a090d'
  if (v > top) return null
  // escora de madeira a cada 30 px: dois esteios e uma travessa
  const bk = (along + side * 9) % 30
  if (bk < 4 && v < top - 4) return bk === 0 ? WOOD.d : bk === 1 ? WOOD.h : bk === 3 ? WOOD.d : WOOD.l
  if (Math.abs(v - (top - 7)) < 2 && (bk < 4 || bk > 26 || (along + side * 9) % 60 < 30)) return v > top - 7 ? WOOD.l : WOOD.m
  // rocha em blocos irregulares
  const bx = Math.floor((along + Math.floor(v / 9) * 5) / 11), by = Math.floor(v / 9)
  let c = hash2(bx, by, side) > 0.5 ? ROCK.m : '#332e3b'
  if ((along + Math.floor(v / 9) * 5) % 11 < 0.9 || v % 9 < 0.8) c = ROCK.d
  if (hash2(x, y, 4) > 0.93) c = ROCK.l
  // veio de cristal descendo em diagonal
  const vein = (along * 0.7 + v + side * 13) % 41
  if (vein < 1.6 && v > 6) { const C = CRY[Math.floor((along + v) / 41) % 2]; return vein < 0.8 ? C.l : C.m }
  if (vein < 2.4 && v > 6) return '#1e4a6a'
  // escurece para cima (teto some na sombra)
  return mix(c, '#0a090d', Math.max(0, (v - WALL_H + 6) / 22))
}

// ---------------------------------------------------------------- objetos
// cristal alto (pilar: barra visão e o Feixe Prismático): v=0 ciano, v=1 lilás, v=2 misto
export function crystalTall(v: number): Pix {
  const p = new Pix(32, 58)
  shadow(p, 16, 54, 12, 3)
  p.ellipse(16, 53, 10, 3, ROCK.m); p.ellipse(15, 52, 7, 2, ROCK.l) // base de rocha
  const spikes: [number, number, number, number][] = [[16, 6, 4, 0], [10, 20, 3, 1], [22, 16, 3, 1], [6, 34, 2.4, 0], [26, 30, 2.4, 0]]
  for (const [cx, tipY, w, alt] of spikes) {
    const C = CRY[(v === 2 ? alt : v) % 2]
    const lean = (cx - 16) * 0.18
    for (let y = tipY; y < 52; y++) {
      const t = (y - tipY) / (52 - tipY)
      const half = Math.min(w, (y - tipY) * 0.7) * (0.6 + t * 0.4)
      const mid = cx + lean * (1 - t) * 6
      for (let x = Math.floor(mid - half); x <= Math.ceil(mid + half); x++) {
        const k = (x - (mid - half)) / (2 * half + 0.01)
        p.set(x, y, k < 0.25 ? C.h : k < 0.5 ? C.l : k < 0.8 ? C.m : C.d)
      }
    }
    p.set(cx + lean * 6, tipY, C.h)
  }
  for (let k = 0; k < 4; k++) p.set(12 + k * 3, 20 + k * 7, '#ffffff') // cintilar
  p.outline(OUT)
  return p
}
export const CRYSTAL_TALL_ANCHOR = { x: 16, y: 54 }

// cristal baixo (voadores passam por cima)
export function crystal(v: number): Pix {
  const p = new Pix(24, 22)
  shadow(p, 12, 19, 9, 2.4)
  p.ellipse(12, 18, 8, 2.4, ROCK.m)
  const C = CRY[v % 2], C2 = CRY[(v + 1) % 2]
  const spikes: [number, number, number, typeof C][] = v === 2 ? [[8, 8, 2.4, C], [13, 4, 2.6, C2], [17, 10, 2, C]] : [[9, 6, 2.6, C], [15, 9, 2.2, C], [5, 12, 1.6, C2]]
  for (const [cx, tipY, w, K] of spikes) for (let y = tipY; y < 18; y++) {
    const half = Math.min(w, (y - tipY) * 0.7)
    for (let x = Math.floor(cx - half); x <= Math.ceil(cx + half); x++) { const k = (x - (cx - half)) / (2 * half + 0.01); p.set(x, y, k < 0.3 ? K.h : k < 0.55 ? K.l : k < 0.85 ? K.m : K.d) }
  }
  p.outline(OUT)
  return p
}
export const CRYSTAL_ANCHOR = { x: 12, y: 19 }

// escora de madeira (pilar): dois esteios e uma travessa; v=1 com uma lanterna pendurada
export function beam(v: number): Pix {
  const p = new Pix(30, 60)
  shadow(p, 15, 56, 12, 3)
  for (const x0 of [4, 22]) { p.rect(x0, 10, 4, 46, WOOD.m); p.rect(x0, 10, 1, 46, WOOD.h); p.rect(x0 + 3, 10, 1, 46, WOOD.d); for (let y = 16; y < 56; y += 9) p.hline(x0, x0 + 3, y, WOOD.d) }
  p.rect(1, 6, 28, 5, WOOD.l); p.hline(1, 28, 6, WOOD.h); p.hline(1, 28, 10, WOOD.d)
  p.line(8, 11, 13, 18, WOOD.m); p.line(21, 11, 16, 18, WOOD.m) // mão-francesa
  for (const x of [5, 23]) { p.set(x + 1, 8, '#8a8a92'); p.set(x + 1, 30, '#8a8a92') } // pregos
  if (v) { p.line(15, 11, 15, 16, '#4a4a52'); p.rect(13, 17, 5, 6, '#3a3440'); p.rect(14, 18, 3, 4, AMBER); p.set(15, 19, '#fff0c0') }
  p.outline(OUT)
  return p
}
export const BEAM_ANCHOR = { x: 15, y: 56 }

// rocha de minério (sólida) com pintas de cristal e ferro
export function ore(v: number): Pix {
  const p = new Pix(30, 28)
  shadow(p, 15, 24, 13, 3)
  p.poly([[3, 23], [6, 10], [13, 4], [22, 6], [27, 14], [27, 23]], ROCK.m)
  p.poly([[3, 23], [6, 10], [13, 4], [12, 23]], ROCK.l)
  p.poly([[22, 6], [27, 14], [27, 23], [23, 23]], ROCK.d)
  p.line(13, 4, 12, 23, '#2a2632'); p.line(6, 14, 20, 12, '#2a2632')
  const C = CRY[v % 2]
  for (const [x, y] of [[9, 12], [17, 9], [20, 17], [11, 18]] as const) { p.set(x, y, C.l); p.set(x + 1, y, C.m); p.set(x, y - 1, C.h) }
  for (const [x, y] of [[15, 15], [7, 19]] as const) p.set(x, y, '#c08a5a')
  p.outline(OUT)
  return p
}
export const ORE_ANCHOR = { x: 15, y: 24 }

// vagonete sobre o trilho (v=0 com cristal, v=1 tombado e vazio)
export function cart(v: number): Pix {
  const p = new Pix(32, 26)
  shadow(p, 16, 22, 13, 2.6)
  if (!v) {
    p.poly([[5, 9], [27, 9], [25, 20], [7, 20]], '#4a4250'); p.hline(5, 27, 9, '#6a6278'); p.hline(7, 25, 20, '#24202a')
    for (const x of [9, 16, 23]) p.vline(x, 10, 19, '#2e2a34')
    const C = CRY[0]
    p.poly([[8, 9], [12, 2], [15, 9]], C.l); p.poly([[14, 9], [18, 3], [22, 9]], CRY[1].l); p.set(12, 3, C.h)
    for (const x of [9, 23]) { p.ellipse(x, 21, 2.6, 2.6, '#1a1820'); p.set(x, 21, '#6a6278') }
  } else {
    p.poly([[4, 13], [22, 8], [28, 18], [10, 23]], '#4a4250'); p.line(4, 13, 22, 8, '#6a6278')
    p.poly([[8, 14], [21, 11], [25, 17], [11, 21]], '#1a1820')
    p.ellipse(25, 8, 2.6, 2.6, '#1a1820'); p.ellipse(28, 13, 2.6, 2.6, '#1a1820')
    p.set(14, 23, CRY[0].l); p.set(18, 22, CRY[1].l)
  }
  p.outline(OUT)
  return p
}
export const CART_ANCHOR = { x: 16, y: 22 }

// lampião no chão (chama âmbar)
export function lamp(v: number): Pix {
  const p = new Pix(16, 22)
  shadow(p, 8, 19, 5, 1.8)
  p.rect(5, 17, 7, 2, '#3a3440')
  p.rect(5, 8, 7, 9, '#2e2a34'); p.rect(6, 9, 5, 7, v ? '#ffd890' : AMBER); p.rect(7, 11, 3, 3, '#fff0c0')
  p.hline(4, 12, 7, '#4a4250'); p.line(6, 7, 8, 3, '#4a4250'); p.line(10, 7, 8, 3, '#4a4250')
  p.outline(OUT)
  return p
}
export const LAMP_ANCHOR = { x: 8, y: 19 }

// geodo gigante (duas casas): casca de rocha aberta com cristais enormes dentro
export function geode(frame: number): Pix {
  const p = new Pix(84, 80)
  shadow(p, 42, 74, 36, 5)
  p.ellipse(42, 50, 38, 26, ROCK.d); p.ellipse(42, 48, 36, 24, ROCK.m); p.ellipse(36, 42, 22, 14, ROCK.l)
  p.ellipse(42, 50, 28, 18, '#0e0c14') // boca do geodo
  const g = frame ? 1 : 0.85
  const spikes: [number, number, number, number][] = [[42, 6, 6, 0], [30, 18, 4.5, 1], [54, 14, 5, 1], [22, 32, 3.4, 0], [62, 30, 3.6, 0], [36, 26, 3, 0], [48, 24, 3.4, 1]]
  for (const [cx, tipY, w, alt] of spikes) {
    const C = CRY[alt]
    for (let y = tipY; y < 62; y++) {
      const half = Math.min(w, (y - tipY) * 0.55)
      for (let x = Math.floor(cx - half); x <= Math.ceil(cx + half); x++) { const k = (x - (cx - half)) / (2 * half + 0.01); p.set(x, y, k < 0.25 ? C.h : k < 0.5 ? C.l : k < 0.8 ? C.m : C.d) }
    }
  }
  p.ellipse(42, 56, 14 * g, 5 * g, [122, 224, 255, 90])
  for (let k = 0; k < 6; k++) p.set(30 + k * 5, 20 + ((k * 7) % 24), '#ffffff')
  p.outline(OUT)
  return p
}
export const GEODE_ANCHOR = { x: 42, y: 72 }

// ---------------------------------------------------------------- primeiro plano
// estalactites penduradas nos cantos de cima, com pontas de cristal
export function stalactites(v: number): Pix {
  const p = new Pix(96, 48)
  const r = rng(v * 23 + 4)
  for (let x = 0; x < 96; x++) { const h = 3 + Math.sin(x / 6 + v) * 2 + (x < 40 ? 4 : 0); for (let y = 0; y < h; y++) p.set(x, y, '#060509') }
  for (let k = 0; k < 9; k++) {
    const cx = 4 + k * 10 + r() * 4, len = 10 + r() * (k < 4 ? 30 : 16), w = 2 + r() * 2.5
    for (let y = 0; y < len; y++) { const half = w * (1 - y / len); for (let x = Math.floor(cx - half); x <= Math.ceil(cx + half); x++) p.set(x, y, '#060509') }
    if (k % 3 === 1) { const C = CRY[k % 2]; p.set(cx, len - 1, C.l); p.set(cx, len - 2, C.m) }
  }
  return p
}
// lascas de cristal e trilho nos cantos de baixo
export function cristalFront(v: number): Pix {
  const p = new Pix(52, 32)
  for (let x = 0; x < 52; x++) for (let y = 26 + Math.round(Math.sin(x / 5 + v) * 2); y < 32; y++) p.set(x, y, '#060509')
  for (const [cx, h, w] of [[10, 22, 4], [18, 14, 3], [36, 18, 3.4], [44, 10, 2.4]] as const) for (let y = 32 - h; y < 32; y++) {
    const half = Math.min(w, (y - (32 - h)) * 0.6)
    for (let x = Math.floor(cx - half); x <= Math.ceil(cx + half); x++) p.set(x, y, '#060509')
  }
  return p
}

// ícones 16×16 dos materiais e equipamentos das Minas
export function item7(kind: string): Pix | null {
  const p = new Pix(16, 16)
  const spike = (cx: number, tip: number, base: number, w: number, C: (typeof CRY)[number]) => {
    for (let y = tip; y < base; y++) { const half = Math.min(w, (y - tip) * 0.7); for (let x = Math.floor(cx - half); x <= Math.ceil(cx + half); x++) { const k = (x - (cx - half)) / (2 * half + 0.01); p.set(x, y, k < 0.3 ? C.h : k < 0.6 ? C.l : C.m) } }
  }
  switch (kind) {
    case 'cristal_bruto':
      p.ellipse(8, 13, 6, 2.4, ROCK.m); spike(7, 2, 13, 2.6, CRY[0]); spike(11, 6, 13, 1.8, CRY[0]); spike(4, 8, 13, 1.4, CRY[1]); break
    case 'poeira_prismatica':
      p.ellipse(8, 12, 5.5, 3, '#3a3442'); for (const [x, y, i] of [[5, 11, 0], [8, 10, 1], [10, 12, 0], [7, 13, 1], [11, 9, 1], [4, 8, 0], [9, 6, 0]] as const) p.set(x, y, CRY[i].h); break
    case 'carapaca_quartzo':
      p.ellipse(8, 9, 6.5, 5, ROCK.l); for (let y = 5; y < 14; y += 3) p.hline(3, 13, y, ROCK.d); for (const x of [5, 9, 12]) p.set(x, 7, CRY[0].l); break
    case 'nucleo_geodo':
      p.ellipse(8, 8, 6, 6, ROCK.m); p.ellipse(8, 8, 4, 4, '#0e0c14'); spike(8, 5, 11, 1.6, CRY[1]); p.set(6, 9, CRY[0].l); p.set(10, 9, CRY[0].l); break
    case 'coracao_quartzo':
      p.poly([[8, 14], [2, 7], [4, 3], [8, 5], [12, 3], [14, 7]], CRY[0].m); p.poly([[8, 12], [4, 7], [5, 5], [8, 7]], CRY[0].l); p.set(6, 5, CRY[0].h); p.set(10, 7, CRY[1].l); break
    case 'couraca_quartzo':
      p.poly([[4, 3], [12, 3], [13, 13], [3, 13]], '#4a4250'); p.poly([[6, 3], [10, 3], [8, 6]], '#1a1820'); for (const [x, y] of [[5, 8], [8, 10], [11, 8]] as const) { p.set(x, y, CRY[0].l); p.set(x, y - 1, CRY[0].h) } break
    case 'manto_prismatico':
      p.poly([[5, 2], [11, 2], [14, 14], [2, 14]], '#2a2a5a'); p.poly([[6, 2], [10, 2], [8, 6]], '#12102a'); for (const [x, y, i] of [[4, 12, 0], [8, 10, 1], [12, 13, 0], [7, 13, 1]] as const) p.set(x, y, CRY[i].l); break
    case 'botas_galeria':
      p.rect(3, 4, 4, 8, '#4a3220'); p.rect(9, 4, 4, 8, '#4a3220'); p.rect(2, 11, 6, 3, '#6a6278'); p.rect(8, 11, 6, 3, '#6a6278'); p.hline(3, 6, 6, '#24180f'); p.hline(9, 12, 6, '#24180f'); break
    case 'anel_safira':
      for (let a = 0; a < 6.28; a += 0.2) p.set(8 + Math.cos(a) * 4, 10 + Math.sin(a) * 3, '#c0a050')
      p.poly([[8, 1], [11, 4], [8, 8], [5, 4]], CRY[0].m); p.set(7, 3, CRY[0].h); break
    case 'amuleto_colosso':
      p.line(3, 2, 8, 6, '#8a7a5a'); p.line(13, 2, 8, 6, '#8a7a5a'); p.ellipse(8, 10, 4.5, 4.5, ROCK.m); spike(8, 6, 13, 2, CRY[0]); p.set(7, 8, CRY[0].h); break
    default: return null
  }
  p.outline(OUT)
  return p
}
