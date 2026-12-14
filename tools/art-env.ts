// Cenário da Cripta do Sino: piso, laje, canal, ponte, paredes, sino, tochas, bases, destaques, efeitos e ícones.
import { Pix, hash2, rng, mix, type RGBA } from './pix.ts'
import { TW, TH, N, WALL_H, ORIGIN, SLAB, SCENE_W, CANAL_ROW, BRIDGE } from '../shared/layout.ts'
import { OUT } from './art-chars.ts'

const STONE = ['#6c6777', '#716b7d', '#676271', '#76717f', '#6a6574', '#6f6a7b']
const MOSS = { d: '#3f6a2a', m: '#5d8f34', l: '#86bb48' }
const WAT = { deep: '#0e5a68', d: '#137886', m: '#1a9ca3', l: '#2fbdb8', hl: '#6ee6dc', sp: '#c9fff5' }

const inDiamond = (x: number, y: number) => Math.abs(x + 0.5 - TW / 2) / (TW / 2) + Math.abs(y + 0.5 - TH / 2) / (TH / 2) <= 1

// --------------------------------------------------------------- piso
export function floorTile(variant: number): Pix {
  const p = new Pix(TW, TH)
  const r = rng(variant * 977 + 13)
  const base = STONE[variant % STONE.length]
  for (let y = 0; y < TH; y++)
    for (let x = 0; x < TW; x++) {
      if (!inDiamond(x, y)) continue
      const n = hash2(x, y, variant)
      let c = base
      if (n < 0.08) c = mix(base, '#4b4756', 0.6)
      else if (n > 0.93) c = mix(base, '#9a95a6', 0.55)
      p.set(x, y, c)
    }
  // rachaduras
  const cracks = variant % 3 === 0 ? 2 : variant % 2
  for (let k = 0; k < cracks; k++) {
    let cx = 8 + r() * 16, cy = 5 + r() * 10
    for (let s = 0; s < 6 + r() * 6; s++) {
      if (inDiamond(Math.round(cx), Math.round(cy))) p.set(cx, cy, '#4a4655')
      cx += r() < 0.5 ? 1 : -1
      cy += r() < 0.4 ? 1 : r() < 0.5 ? -1 : 0
    }
  }
  // junta que divide a laje em duas pedras (algumas variações)
  if (variant % 2 === 1) {
    for (let t = 0; t <= 16; t++) {
      const x = Math.round(8 + t), y = Math.round(15 - t * 0.625)
      if (inDiamond(x, y)) p.set(x, y, '#4f4b5a')
    }
  }
  // musgo
  if (variant >= 4) {
    const blobs = variant === 6 ? 3 : 2
    for (let b = 0; b < blobs; b++) {
      const bx = 6 + r() * 20, by = 4 + r() * 12
      for (let i = 0; i < 9; i++) {
        const x = Math.round(bx + (r() - 0.5) * 5), y = Math.round(by + (r() - 0.5) * 3)
        if (!inDiamond(x, y)) continue
        p.set(x, y, i < 3 ? MOSS.d : i < 7 ? MOSS.m : MOSS.l)
      }
    }
  }
  bevel(p, '#8f8a9c', '#3a3644', '#55505f')
  return p
}

function bevel(p: Pix, light: string, mortar: string, dark: string) {
  const cells: [number, number, string][] = []
  for (let y = 0; y < p.h; y++)
    for (let x = 0; x < p.w; x++) {
      if (!p.alpha(x, y)) continue
      const below = p.alpha(x, y + 1), above = p.alpha(x, y - 1)
      if (!below) cells.push([x, y, mortar])
      else if (!p.alpha(x, y + 2)) cells.push([x, y, dark])
      else if (!above) cells.push([x, y, light])
    }
  for (const [x, y, c] of cells) p.set(x, y, c)
}

// --------------------------------------------------------------- laje (faces da frente)
export function slabLeft(variant: number, water = false): Pix {
  const p = new Pix(16, 10 + SLAB)
  for (let x = 0; x < 16; x++) {
    const top = Math.round(x * 0.625)
    for (let v = 0; v < SLAB; v++) {
      const y = top + v
      let c = v === SLAB - 1 ? '#262230' : v < 1 ? '#5f5a6b' : hash2(x, v, variant) < 0.12 ? '#433f4e' : '#4d4858'
      if (v === 4 && x % 8 !== variant % 8) c = '#3b3746'
      if (water && v < 3) c = v === 0 ? WAT.l : WAT.d
      p.set(x, y, c)
    }
  }
  return p
}
export function slabRight(variant: number, water = false): Pix {
  const p = new Pix(16, 10 + SLAB)
  for (let x = 0; x < 16; x++) {
    const top = Math.round(10 - (x + 1) * 0.625)
    for (let v = 0; v < SLAB; v++) {
      const y = top + v
      let c = v === SLAB - 1 ? '#1f1c28' : v < 1 ? '#4e4a5a' : hash2(x, v, variant + 7) < 0.12 ? '#353140' : '#3e3a49'
      if (v === 5 && (x + variant * 3) % 9 !== 0) c = '#302c3a'
      if (water) c = v < 2 ? (v === 0 ? WAT.l : WAT.m) : v < 6 ? WAT.d : '#0a3c46'
      p.set(x, y, c)
    }
  }
  return p
}

// --------------------------------------------------------------- canal (4 quadros)
export function waterTile(frame: number): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++)
    for (let x = 0; x < TW; x++) {
      if (!inDiamond(x, y)) continue
      const u = y - 0.625 * (x - 16) // distância abaixo da margem de trás (aresta sup. direita)
      const v = x + 1.6 * y
      if (x >= 15 && u < 4) {
        // parede interna da margem oposta
        p.set(x, y, u < 1 ? '#3b3746' : u < 2.5 ? '#2c2835' : '#1f1c28')
        continue
      }
      const across = u
      let c = across < 6 ? WAT.d : across < 13 ? WAT.m : WAT.l
      if (across >= 4 && across < 5) c = WAT.deep
      const band = Math.floor(across / 2.2)
      const ph = hash2(band, 3, 11) * 32
      const s = (((v + frame * 8 + ph) % 32) + 32) % 32
      if (hash2(band, 5, 2) > 0.35) {
        if (s < 5) c = WAT.hl
        if (s < 1.6) c = WAT.sp
      }
      p.set(x, y, c)
    }
  return p
}

// --------------------------------------------------------------- ponte
export function bridge(): Pix {
  // coordenadas locais em casas: a (ao longo de x), b (ao longo de y). A ponte atravessa o canal em y.
  const W = 40, H = 34, ox = 20, oy = 4 // origem = vértice superior da casa da ponte
  const p = new Pix(W, H)
  const A0 = 0.14, A1 = 0.86, B0 = -0.38, B1 = 1.38
  const toAB = (x: number, y: number) => {
    const sx = (x + 0.5 - ox) / (TW / 2), sy = (y + 0.5 - oy) / (TH / 2)
    return { a: (sx + sy) / 2, b: (sy - sx) / 2 }
  }
  // lateral (espessura) primeiro
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const { a, b } = toAB(x, y - 3)
      if (a >= A0 && a <= A1 && b >= B0 && b <= B1) p.set(x, y, '#3d2412')
    }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const { a, b } = toAB(x, y)
      if (a < A0 || a > A1 || b < B0 || b > B1) continue
      const PL = 0.29
      const plank = Math.floor((b - B0) / PL)
      const t = ((b - B0) / PL) % 1
      let c = plank % 2 ? '#9a6434' : '#8c5b2e'
      if (hash2(plank, 1, 4) > 0.65) c = '#a36c39'
      if (t < 0.13) c = '#3e2410'
      else if (t > 0.8) c = mix(c, '#c08a50', 0.45)
      else if (hash2(Math.round(a * 30), plank, 9) < 0.18) c = mix(c, '#5e3a1c', 0.5)
      if (a < A0 + 0.07) c = '#5e3a1c'
      if (a > A1 - 0.07) c = '#6b4220'
      p.set(x, y, c)
    }
  // pregos
  for (let k = 0; k < 6; k++) {
    for (const aa of [0.25, 0.75]) {
      const b = B0 + 0.16 + k * 0.29
      const sx = aa - b, sy = aa + b
      p.set(Math.round(ox + sx * 16 - 0.5), Math.round(oy + sy * 10 - 0.5), '#2b2a33')
    }
  }
  p.outline(OUT)
  return p
}
export const BRIDGE_ANCHOR = { x: 20, y: 4 }

// --------------------------------------------------------------- paredes
export function walls(): { pix: Pix; ox: number; oy: number } {
  const top0 = ORIGIN.y - WALL_H - 6
  const H = ORIGIN.y + N * (TH / 2) + 2 - top0
  const p = new Pix(SCENE_W, H)
  const Y = (y: number) => y - top0
  const leftB = (x: number) => ORIGIN.y + (ORIGIN.x - x) * 0.625
  const rightB = (x: number) => ORIGIN.y + (x - ORIGIN.x) * 0.625
  for (let x = 0; x < SCENE_W; x++) {
    const isLeft = x < ORIGIN.x
    const yb = isLeft ? leftB(x + 0.5) : rightB(x + 0.5)
    const yt = yb - WALL_H
    for (let y = Math.floor(yt) - 4; y <= Math.floor(yb); y++) {
      const v = yb - (y + 0.5) // altura acima do piso
      if (v > WALL_H + 4) continue
      if (v > WALL_H) {
        // topo da parede (vista de cima)
        const capT = v - WALL_H
        p.set(x, Y(y), capT > 3.2 ? '#4a4656' : capT > 2.2 ? '#9893a5' : '#7f7a8c')
        continue
      }
      const course = Math.floor(v / 6)
      const vin = v - course * 6
      const brickLen = 11
      const off = course % 2 ? 5 : 0
      const along = isLeft ? ORIGIN.x - x : x - ORIGIN.x
      const bi = Math.floor((along + off) / brickLen)
      const joint = (along + off) % brickLen === 0
      const baseC = isLeft ? '#5e5969' : '#524d5d'
      let c = mix(baseC, hash2(bi, course, isLeft ? 1 : 2) > 0.5 ? '#6c6778' : '#4a4656', hash2(bi, course, 7) * 0.7)
      if (vin < 1) c = isLeft ? '#3b3746' : '#34303f'
      else if (joint) c = isLeft ? '#403c4b' : '#383443'
      else if (vin > 5) c = mix(c, '#8a8597', 0.35)
      if (hash2(x, y, 3) < 0.05) c = mix(c, '#2e2a38', 0.5)
      // sombra perto do canto do fundo
      const corner = Math.abs(x - ORIGIN.x)
      if (corner < 10) c = mix(c, '#2a2633', (10 - corner) / 22)
      // base mais escura
      if (v < 3) c = mix(c, '#2a2633', 0.35)
      p.set(x, Y(y), c)
    }
    // musgo escorrendo do topo
    const h = hash2(x >> 1, 1, 77)
    if (h > 0.72) {
      const len = Math.floor(3 + hash2(x, 2, 5) * 14)
      for (let k = 0; k < len; k++) {
        const y = Math.floor(yt) + 1 + k
        p.set(x, Y(y), k < 2 ? MOSS.l : k < len - 3 ? MOSS.m : MOSS.d)
      }
    }
    // musgo na base
    if (hash2(x >> 2, 9, 31) > 0.7) {
      for (let k = 0; k < 3; k++) p.set(x, Y(Math.floor(yb) - k), k ? MOSS.d : MOSS.m)
    }
  }
  // aresta do canto
  for (let y = ORIGIN.y - WALL_H; y <= ORIGIN.y; y++) p.set(ORIGIN.x, Y(y), '#2b2734')
  // bueiro de onde sai o canal (parede esquerda, linha do canal)
  const cTop = { x: ORIGIN.x - CANAL_ROW * 16, y: ORIGIN.y + CANAL_ROW * 10 }
  for (let x = cTop.x - 15; x <= cTop.x - 1; x++) {
    const yb = leftB(x + 0.5)
    const t = (x - (cTop.x - 8)) / 7.5
    const archH = 4 + Math.sqrt(Math.max(0, 1 - t * t)) * 7
    for (let v = 0; v <= archH + 1.5; v++) {
      const y = Math.floor(yb - v)
      const rim = v > archH
      p.set(x, Y(y), rim ? '#8a8597' : v < 2 ? WAT.d : '#120f18')
    }
  }
  // grade
  for (let k = 0; k < 4; k++) {
    const gx = cTop.x - 13 + k * 4
    const yb = leftB(gx + 0.5)
    for (let v = 1; v < 9; v++) p.set(gx, Y(Math.floor(yb - v)), '#3c3846')
  }
  return { pix: p, ox: 0, oy: top0 }
}

// --------------------------------------------------------------- sino
export function bellFrame(): Pix {
  const p = new Pix(42, 48)
  const post = (x: number) => {
    p.rect(x, 10, 4, 34, '#6e4220')
    p.vline(x, 10, 43, '#4a2a14')
    p.vline(x + 3, 10, 43, '#94602f')
    for (const yy of [18, 27, 36]) p.set(x + 1, yy, '#4a2a14')
  }
  post(5)
  post(33)
  // pedras de apoio
  p.rect(3, 43, 8, 4, '#5e5969'); p.hline(3, 10, 43, '#7f7a8c')
  p.rect(31, 43, 8, 4, '#5e5969'); p.hline(31, 38, 43, '#7f7a8c')
  // viga
  p.rect(1, 6, 40, 5, '#7a4a24')
  p.hline(1, 40, 6, '#a3693a')
  p.hline(1, 40, 10, '#4a2a14')
  p.rect(4, 2, 34, 4, '#5a3519')
  p.hline(4, 37, 2, '#7a4a24')
  // mãos-francesas
  p.line(9, 11, 13, 15, '#6e4220'); p.line(9, 12, 12, 15, '#4a2a14')
  p.line(32, 11, 28, 15, '#6e4220'); p.line(32, 12, 29, 15, '#4a2a14')
  // ferragens
  p.rect(19, 10, 4, 2, '#3a3440')
  p.set(6, 8, '#3a3440'); p.set(35, 8, '#3a3440')
  p.outline(OUT)
  return p
}
export function bell(): Pix {
  const p = new Pix(18, 18)
  p.rect(8, 0, 2, 2, '#3a3440')
  p.ellipse(9, 5, 4.5, 3.4, '#b98a2e')
  p.poly([[4.5, 5], [13.5, 5], [15.5, 13], [2.5, 13]], '#b98a2e')
  p.poly([[4.5, 5], [7, 5], [5.5, 13], [2.5, 13]], '#83591c')
  p.line(11, 4, 13, 12, '#f2c95c')
  p.set(10, 3, '#ffe9a0')
  p.rect(2, 12, 14, 2, '#d9a441')
  p.hline(2, 15, 13, '#83591c')
  p.rect(8, 14, 2, 2, '#3a3440')
  p.outline(OUT)
  return p
}

// --------------------------------------------------------------- tocha
export function sconce(): Pix {
  const p = new Pix(12, 14)
  p.rect(5, 5, 2, 9, '#3a3440')
  p.set(6, 6, '#5a5464')
  p.poly([[2, 3], [10, 3], [8, 7], [4, 7]], '#4a4554')
  p.hline(2, 9, 3, '#6a6474')
  p.rect(4, 11, 4, 2, '#2b2733')
  p.outline(OUT)
  return p
}
export function flame(frame: number): Pix {
  const p = new Pix(12, 16)
  const sway = [0, 1, 0, -1][frame]
  const tall = [0, 1, -1, 0][frame]
  const pts = (s: number, h: number): [number, number][] => [[6 + sway * 1.5, 1 - tall + h], [9 + s, 9], [8.5, 13], [3.5, 13], [3 - s, 9]]
  p.poly(pts(0.5, 0), '#e2482a')
  p.poly([[6 + sway, 4 - tall], [8, 9], [7.5, 12.5], [4.5, 12.5], [4, 9]], '#ff9a2e')
  p.poly([[6 + sway * 0.5, 7 - tall], [7, 10], [6.8, 12.5], [5.2, 12.5], [5, 10]], '#ffd35a')
  p.set(6, 11, '#fff6c4')
  return p
}

// --------------------------------------------------------------- bases
export function base(kind: 'blue' | 'red' | 'gold'): Pix {
  const C = {
    blue: ['#0d2a63', '#1f5fd1', '#5fb0ff', '#0a1d45'],
    red: ['#4a0c16', '#c9283a', '#ff6b78', '#2e0710'],
    gold: ['#5a3d0c', '#d9a441', '#ffe08a', '#3a2808'],
  }[kind]
  const p = new Pix(28, 12)
  p.ellipse(14, 6, 13, 5.4, C[3])
  p.ellipse(14, 6, 12, 4.6, C[1])
  p.ellipse(14, 5.6, 9.4, 3.2, C[0])
  // reflexo na frente
  for (let x = 6; x < 22; x++) {
    const yy = Math.round(6 + Math.sqrt(Math.max(0, 1 - ((x + 0.5 - 14) / 12) ** 2)) * 4.6) - 1
    if (x > 7 && x < 20) p.set(x, yy, C[2])
  }
  return p
}

// --------------------------------------------------------------- destaques (32x20)
export function highlight(kind: 'aoe' | 'range' | 'dot' | 'move' | 'ping' | 'cursor' | 'reach' | 'ally'): Pix {
  const p = new Pix(TW, TH)
  const edge = (x: number, y: number, inset: number) => {
    const d = Math.abs(x + 0.5 - 16) / 16 + Math.abs(y + 0.5 - 10) / 10
    return d <= 1 && d > 1 - inset
  }
  for (let y = 0; y < TH; y++)
    for (let x = 0; x < TW; x++) {
      if (!inDiamond(x, y)) continue
      switch (kind) {
        case 'aoe':
          if (edge(x, y, 0.1)) p.set(x, y, '#e6c8ff')
          else if (edge(x, y, 0.2)) p.set(x, y, '#a463ff')
          else p.set(x, y, [164, 99, 255, 46])
          break
        case 'range':
          p.set(x, y, edge(x, y, 0.1) ? [196, 150, 255, 70] : [164, 99, 255, 34])
          break
        case 'reach':
          p.set(x, y, edge(x, y, 0.1) ? [150, 205, 255, 150] : [95, 170, 255, 60])
          break
        case 'move':
          if (edge(x, y, 0.1)) p.set(x, y, '#d6ecff')
          else if (edge(x, y, 0.2)) p.set(x, y, '#5fb0ff')
          else p.set(x, y, [95, 176, 255, 105])
          break
        case 'ping':
          if (edge(x, y, 0.12)) p.set(x, y, '#ffe08a')
          else if (edge(x, y, 0.22)) p.set(x, y, '#d9a441')
          break
        case 'cursor':
          if (edge(x, y, 0.1)) p.set(x, y, [255, 255, 255, 170])
          break
        case 'ally':
          if (edge(x, y, 0.1)) p.set(x, y, '#bfe3ff')
          else if (edge(x, y, 0.2)) p.set(x, y, '#5fb0ff')
          break
        case 'dot': {
          const d = Math.abs(x + 0.5 - 16) / 5 + Math.abs(y + 0.5 - 10) / 3.2
          if (d <= 1) p.set(x, y, d < 0.45 ? '#ffffff' : d < 0.8 ? '#ffe9a8' : '#b98a2e')
          break
        }
      }
    }
  return p
}

// --------------------------------------------------------------- efeitos
export function bolt(frame: number): Pix {
  const W = 20, H = 84
  const p = new Pix(W, H)
  const r = rng(frame * 31 + 5)
  const pts: [number, number][] = []
  let x = 10
  for (let y = 0; y <= H - 6; y += 6) {
    pts.push([x, y])
    x = Math.max(4, Math.min(16, x + (r() - 0.5) * 8))
  }
  pts.push([10, H - 4])
  const glowC: RGBA = [150, 90, 255, 90]
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1]
    for (const [dx, c] of [[-2, glowC], [2, glowC], [-1, '#b98cff'], [1, '#b98cff']] as [number, RGBA | string][]) p.line(x0 + dx, y0, x1 + dx, y1, c)
    p.line(x0, y0, x1, y1, '#ffffff')
    if (frame !== 2 && r() > 0.7) {
      const bx = x0 + (r() > 0.5 ? 5 : -5)
      p.line(x0, y0, bx, y0 + 5, '#d8bfff')
    }
  }
  if (frame === 2) p.map((_x, _y, c) => [c[0], c[1], c[2], Math.round(c[3] * 0.55)])
  return p
}
export function spark(frame: number): Pix {
  const p = new Pix(28, 20)
  const len = [3, 6, 9, 10][frame]
  const a0 = [255, 255, 255]
  for (let k = 0; k < 8; k++) {
    const ang = (k / 8) * Math.PI * 2 + (frame % 2) * 0.3
    const x0 = 14 + Math.cos(ang) * (len - 4 > 0 ? len - 4 : 0), y0 = 10 + Math.sin(ang) * 0.6 * (len - 4 > 0 ? len - 4 : 0)
    const x1 = 14 + Math.cos(ang) * len, y1 = 10 + Math.sin(ang) * len * 0.6
    p.line(x0, y0, x1, y1, frame < 2 ? '#ffffff' : '#c38bff')
  }
  if (frame < 2) p.ellipse(14, 10, 3 - frame, 2 - frame * 0.5, [a0[0], a0[1], a0[2], 220])
  if (frame === 3) p.map((_x, _y, c) => [c[0], c[1], c[2], Math.round(c[3] * 0.5)])
  return p
}
export function slash(frame: number): Pix {
  const p = new Pix(24, 24)
  const a0 = -2.2 + frame * 0.5
  for (let t = 0; t < 1.6; t += 0.04) {
    const a = a0 + t
    for (const [rr, c] of [[9, '#ffffff'], [8, '#ffe3a0'], [10, [255, 255, 255, 120] as RGBA]] as [number, string | RGBA][])
      p.set(12 + Math.cos(a) * rr, 12 + Math.sin(a) * rr, c)
  }
  if (frame === 2) p.map((_x, _y, c) => [c[0], c[1], c[2], Math.round(c[3] * 0.5)])
  return p
}
export function dart(): Pix {
  const p = new Pix(10, 10)
  p.ellipse(5, 5, 4.6, 4.6, [164, 99, 255, 90])
  p.ellipse(5, 5, 2.8, 2.8, '#b98cff')
  p.ellipse(5, 5, 1.6, 1.6, '#ffffff')
  return p
}
export function iceShard(): Pix {
  const p = new Pix(16, 7)
  p.poly([[0, 3.5], [4, 1], [15, 3.5], [4, 6]], '#8fe6ff')
  p.poly([[2, 3.5], [5, 2], [14, 3.5], [5, 3.5]], '#e8fbff')
  p.hline(4, 12, 4, '#3fa9d6')
  p.outline('#0f3a52')
  return p
}
export function iceBlock(): Pix {
  const p = new Pix(26, 34)
  p.poly([[3, 30], [2, 12], [8, 3], [15, 1], [22, 8], [24, 28], [18, 33], [8, 33]], [140, 220, 255, 120])
  p.poly([[5, 28], [5, 13], [9, 6], [12, 6], [9, 14], [8, 29]], [230, 250, 255, 150])
  p.line(16, 4, 21, 10, [255, 255, 255, 200])
  p.line(21, 10, 22, 26, [200, 240, 255, 160])
  p.outline([120, 200, 240, 200] as RGBA, false, 100)
  return p
}
export function shieldBubble(frame: number): Pix {
  const p = new Pix(30, 40)
  const a = frame ? 150 : 110
  p.ellipse(15, 22, 13.5, 17, [110, 190, 255, a])
  p.ellipse(15, 22, 12.2, 15.8, null)
  // limpa o miolo e deixa só um véu
  p.ellipse(15, 22, 12.2, 15.8, [110, 190, 255, 28])
  for (let t = 0; t < 1.2; t += 0.05) p.set(15 + Math.cos(-2.4 + t) * 10.5, 22 + Math.sin(-2.4 + t) * 14, [230, 248, 255, 200])
  return p
}

// --------------------------------------------------------------- ícones 24x24
function iconBg(c1: string, c2: string) {
  const p = new Pix(24, 24)
  for (let y = 0; y < 24; y++)
    for (let x = 0; x < 24; x++) {
      const corner = (x < 2 || x > 21) && (y < 2 || y > 21)
      if (corner && (x === 0 || x === 23) && (y === 0 || y === 23)) continue
      p.set(x, y, mix(c1, c2, y / 23))
    }
  return p
}
export function icon(kind: 'tempestade' | 'barreira' | 'lanca_gelo' | 'dardo'): Pix {
  if (kind === 'tempestade') {
    const p = iconBg('#5b2d99', '#2a1450')
    for (let k = 0; k < 14; k++) p.set(3 + ((k * 7) % 18), 3 + ((k * 11) % 18), [210, 170, 255, 120])
    p.poly([[15, 2], [6, 13], [11, 13], [8, 22], [18, 9], [13, 9], [17, 2]], '#c79bff')
    p.poly([[14.5, 3.5], [7.5, 12.2], [12, 12.2], [9.5, 19.5], [16.5, 10], [12, 10], [15.5, 3.5]], '#ffffff')
    return p
  }
  if (kind === 'barreira') {
    const p = iconBg('#2d4f7d', '#16273f')
    p.poly([[5, 5], [12, 3], [19, 5], [19, 12], [12, 21], [5, 12]], '#1d3557')
    p.poly([[6, 6], [12, 4.5], [18, 6], [18, 12], [12, 19.5], [6, 12]], '#8cc8ff')
    p.poly([[12, 4.5], [18, 6], [18, 12], [12, 19.5]], '#5d9ee6')
    p.line(8, 7, 8, 12, '#e3f2ff')
    return p
  }
  if (kind === 'lanca_gelo') {
    const p = iconBg('#1c5a73', '#0d2938')
    p.line(4, 20, 18, 6, '#3fa9d6')
    p.line(5, 20, 19, 6, '#8fe6ff')
    p.line(5, 19, 18, 6, '#e8fbff')
    p.poly([[15, 4], [21, 3], [20, 9]], '#e8fbff')
    p.set(4, 20, '#ffffff')
    for (const [x, y] of [[7, 8], [17, 16], [10, 4], [20, 13]]) p.set(x, y, '#c9f4ff')
    return p
  }
  const p = iconBg('#3a2a5e', '#1d1430')
  p.line(5, 21, 15, 8, '#94602f')
  p.line(6, 21, 16, 8, '#6e4220')
  p.ellipse(17.5, 6.5, 3.4, 3.4, [164, 99, 255, 120])
  p.ellipse(17.5, 6.5, 2.2, 2.2, '#c79bff')
  p.set(17, 6, '#ffffff')
  return p
}

// --------------------------------------------------------------- itens 16x16
export function item(kind: string): Pix {
  const p = new Pix(16, 16)
  switch (kind) {
    case 'cajado_aprendiz':
      p.line(3, 14, 11, 5, '#94602f'); p.line(4, 14, 12, 5, '#6e4220')
      p.ellipse(12.5, 3.5, 2.2, 2.2, '#a46bff'); p.set(12, 3, '#ffffff')
      break
    case 'cajado_sino':
      p.line(3, 14, 10, 6, '#d9a441'); p.line(4, 14, 11, 6, '#9a6a24')
      p.ellipse(11.5, 4, 3, 2.4, '#b98a2e'); p.rect(9, 5, 6, 2, '#d9a441')
      p.set(12, 3, '#ffe9a0'); p.set(11.5, 7, '#3a3440')
      p.ellipse(12, 4, 4.5, 4, [255, 214, 120, 60], (x, y) => p.alpha(x, y) === 0)
      break
    case 'tunica_arcana':
      p.poly([[5, 3], [11, 3], [13, 14], [3, 14]], '#6c3eaa'); p.poly([[5, 3], [7, 3], [6, 14], [3, 14]], '#4f2b82')
      p.hline(3, 13, 13, '#e0a83e'); p.hline(5, 10, 7, '#2f1c4a')
      break
    case 'manto_ossos':
      p.poly([[5, 2], [11, 2], [14, 14], [2, 14]], '#8f8a7a'); p.poly([[5, 2], [7, 2], [5, 14], [2, 14]], '#6a6558')
      p.ellipse(8, 4, 2.4, 2, '#e8e1ca'); p.set(7, 4, OUT); p.set(9, 4, OUT)
      break
    case 'costela_antiga':
      for (const y of [4, 7, 10]) { p.line(3, y, 12, y + 1, '#e8e1ca'); p.set(12, y + 2, '#c4bb9f') }
      p.vline(8, 3, 12, '#c4bb9f')
      break
    case 'cranio_runico':
      p.ellipse(8, 7, 5, 4.6, '#e8e1ca'); p.rect(5, 10, 6, 3, '#d8d0b6')
      p.rect(5, 6, 2, 2, '#1d1424'); p.rect(9, 6, 2, 2, '#1d1424')
      p.set(8, 3, '#7cf0ff'); p.set(7, 4, '#7cf0ff'); p.set(9, 4, '#7cf0ff')
      break
    case 'ouro':
      p.ellipse(8, 8, 5.5, 5.5, '#d9a441'); p.ellipse(8, 8, 3.8, 3.8, '#ffd774'); p.rect(7, 5, 2, 6, '#b07a20')
      break
    case 'xp':
      p.poly([[8, 1], [10, 6], [15, 6], [11, 9], [13, 15], [8, 11], [3, 15], [5, 9], [1, 6], [6, 6]], '#c79bff')
      p.set(8, 6, '#ffffff')
      break
  }
  p.outline(OUT)
  return p
}
