// Personagens em pixel art desenhados com primitivas: Zarathos (mago), Lia (guerreira), Esqueleto.
import { Pix } from './pix.ts'

export const OUT = '#140c1c'
const P = { d: '#3a1f5e', s: '#4f2b82', m: '#6c3eaa', l: '#8c5fd0', h: '#b590f0' }
const G = { d: '#9a6a24', m: '#e0a83e', l: '#ffd774' }
const SK = { d: '#c08a62', m: '#efc39a', l: '#ffe2c2' }
const HAIR = '#2a1d3a'
const WD = { d: '#4a2a14', m: '#6e4220', l: '#94602f' }
const ORB = { d: '#7a3cf0', m: '#a46bff', l: '#d9bcff', w: '#ffffff' }
const ST = { d: '#585d70', m: '#8f95a8', l: '#c6cbd8', h: '#eef1f7' }
const RD = { d: '#5e1c1c', m: '#93302b', l: '#c0473c' }
const BN = { d: '#8f8670', s: '#c4bb9f', m: '#e8e1ca', l: '#fbf7ea' }

export type Pose = 'idle0' | 'idle1' | 'walk0' | 'walk1' | 'atk0' | 'atk1' | 'hurt' | 'down'
export const POSES: Pose[] = ['idle0', 'idle1', 'walk0', 'walk1', 'atk0', 'atk1', 'hurt', 'down']

// ---------------------------------------------------------------- Zarathos
export function mage(pose: Pose, palette: 'zarathos' | 'guest' = 'zarathos'): Pix {
  const p = new Pix(32, 44)
  const pp = palette === 'guest' ? { d: '#1f3a5e', s: '#2b4f82', m: '#3e6caa', l: '#5f8fd0', h: '#90b5f0' } : P
  if (pose === 'down') return mageDown(pp)
  const bob = pose === 'idle1' || pose === 'walk1' ? 1 : 0
  const lean = pose === 'hurt' ? -1 : 0
  const y = (v: number) => v + bob
  const x = (v: number) => v + lean
  // botas
  const lb = pose === 'walk0' ? -1 : 0, rb = pose === 'walk1' ? -1 : 0
  p.rect(x(11), 41 + lb, 3, 2 - (lb ? 0 : 0), '#2b1e36')
  p.rect(x(17), 41 + rb, 3, 2, '#2b1e36')
  // túnica
  const sway = pose === 'walk0' ? -1 : pose === 'walk1' ? 1 : 0
  p.poly([[x(11), y(24)], [x(21), y(24)], [x(23) + sway, 41], [x(8) + sway, 41]], pp.m)
  p.poly([[x(11), y(24)], [x(14), y(24)], [x(12) + sway, 41], [x(8) + sway, 41]], pp.s)
  p.line(x(19), y(27), x(21) + sway, 39, pp.l)
  p.line(x(16), y(31), x(17) + sway, 39, pp.s)
  p.hline(x(9) + sway, x(22) + sway, 40, G.m)
  p.hline(x(9) + sway, x(11) + sway, 40, G.d)
  // cinto
  p.hline(x(11), x(20), y(31), '#2f1c4a')
  p.set(x(16), y(31), G.l)
  // braço de trás
  p.poly([[x(9), y(26)], [x(12), y(25)], [x(12), y(31)], [x(9), y(31)]], pp.s)
  p.set(x(9), y(31), SK.d)
  // cajado
  const staff = (sx0: number, sy0: number, sx1: number, sy1: number) => {
    p.line(sx0, sy0, sx1, sy1, WD.m)
    p.line(sx0 + 1, sy0, sx1 + 1, sy1, WD.d)
    p.set(sx1 - 1, sy1 - 1, WD.l)
    p.set(sx1 + 2, sy1 - 1, WD.l)
  }
  let orbX = x(24), orbY = y(6)
  if (pose === 'atk0') {
    staff(x(23), y(30), x(25), y(3))
    orbX = x(26); orbY = y(1)
  } else if (pose === 'atk1') {
    staff(x(21), y(34), x(28), y(9))
    orbX = x(29); orbY = y(6)
  } else {
    staff(x(24), 42, x(24), y(9))
  }
  // braço da frente segurando o cajado
  const handY = pose === 'atk0' ? 22 : pose === 'atk1' ? 26 : 30
  const handX = pose === 'atk1' ? 24 : 24
  p.poly([[x(18), y(25)], [x(21), y(25)], [x(handX), y(handY - 1)], [x(handX), y(handY + 1)], [x(19), y(31)]], pp.m)
  p.line(x(19), y(26), x(handX - 1), y(handY), pp.l)
  p.rect(x(handX - 1), y(handY), 2, 2, SK.m)
  p.set(x(handX - 1), y(handY + 1), SK.d)
  // cabeça
  p.ellipse(x(15.5), y(21), 4, 3.4, SK.m)
  p.ellipse(x(13), y(21.5), 1.6, 2.6, SK.d, (px) => px <= x(13))
  p.set(x(17), y(19), SK.l)
  // cabelo longo
  p.rect(x(10), y(18), 3, 7, HAIR)
  p.rect(x(19), y(18), 2, 3, HAIR)
  p.set(x(10), y(25), HAIR)
  // olhos
  p.set(x(16), y(21), OUT)
  p.set(x(18), y(21), OUT)
  p.set(x(17), y(23), SK.d)
  // chapéu: aba
  p.ellipse(x(15.5), y(17.5), 9, 2.4, pp.s)
  p.ellipse(x(15.5), y(17), 8.5, 1.6, pp.m)
  p.hline(x(10), x(21), y(16), pp.l)
  // chapéu: cone com ponta dobrada
  p.poly([[x(10), y(17)], [x(21), y(17)], [x(19), y(11)], [x(19), y(7)], [x(22), y(4)], [x(26), y(4)], [x(22), y(2)], [x(17), y(4)], [x(14), y(9)]], pp.m)
  p.poly([[x(10), y(17)], [x(13), y(17)], [x(15), y(9)], [x(17), y(5)], [x(14), y(9)]], pp.s)
  p.line(x(19), y(8), x(23), y(4), pp.l)
  p.set(x(25), y(4), pp.l)
  // faixa dourada
  p.hline(x(11), x(20), y(14), G.m)
  p.hline(x(11), x(20), y(15), G.d)
  p.set(x(19), y(14), G.l)
  // orbe
  p.ellipse(orbX + 0.5, orbY + 0.5, 2.3, 2.3, ORB.m)
  p.set(orbX - 1, orbY - 1, ORB.l)
  p.set(orbX, orbY - 1, ORB.w)
  p.set(orbX + 1, orbY + 1, ORB.d)
  p.outline(OUT)
  // brilho do orbe (sem contorno)
  const glow = pose === 'atk0' || pose === 'atk1' ? 6 : pose === 'idle1' ? 4 : 3.5
  p.ellipse(orbX + 0.5, orbY + 0.5, glow, glow, [195, 139, 255, 80], (px, py) => p.alpha(px, py) === 0)
  return p
}

function mageDown(pp: typeof P): Pix {
  const p = new Pix(32, 44)
  // caído de lado
  p.poly([[6, 36], [22, 34], [24, 41], [6, 42]], pp.s)
  p.poly([[8, 36], [21, 35], [22, 39], [8, 40]], pp.m)
  p.ellipse(25, 38, 3.2, 3, SK.m)
  p.ellipse(27, 35.5, 5, 1.6, pp.s)
  p.poly([[25, 35], [30, 35], [31, 30], [28, 33]], pp.m)
  p.line(3, 41, 20, 43, WD.m)
  p.outline(OUT)
  return p
}

// ---------------------------------------------------------------- Lia
export function warrior(pose: Pose): Pix {
  const p = new Pix(32, 44)
  if (pose === 'down') {
    p.poly([[5, 37], [24, 36], [25, 42], [5, 42]], ST.m)
    p.ellipse(26, 38.5, 3.5, 3.5, ST.l)
    p.poly([[8, 33], [15, 33], [15, 40], [8, 40]], RD.m)
    p.outline(OUT)
    return p
  }
  const bob = pose === 'idle1' || pose === 'walk1' ? 1 : 0
  const lean = pose === 'hurt' ? -1 : pose === 'atk1' ? 1 : 0
  const y = (v: number) => v + bob
  const x = (v: number) => v + lean
  // pernas
  const ll = pose === 'walk0' ? -1 : 0, rl = pose === 'walk1' ? -1 : 0
  p.rect(x(12), 37 + ll, 3, 4, ST.m)
  p.rect(x(17), 37 + rl, 3, 4, ST.m)
  p.vline(x(12), 37 + ll, 40 + ll, ST.d)
  p.rect(x(12), 41 + ll, 3, 2, '#3d2b22')
  p.rect(x(17), 41 + rl, 3, 2, '#3d2b22')
  // saiote
  p.poly([[x(11), y(31)], [x(21), y(31)], [x(22), y(37)], [x(10), y(37)]], RD.m)
  p.poly([[x(11), y(31)], [x(13), y(31)], [x(12), y(37)], [x(10), y(37)]], RD.d)
  p.vline(x(16), y(33), y(36), RD.d)
  p.hline(x(10), x(22), y(36), RD.l)
  // torso
  p.poly([[x(11), y(24)], [x(21), y(24)], [x(21), y(31)], [x(11), y(31)]], ST.l)
  p.poly([[x(11), y(24)], [x(13), y(24)], [x(13), y(31)], [x(11), y(31)]], ST.m)
  p.vline(x(19), y(25), y(29), ST.h)
  p.hline(x(12), x(20), y(28), ST.m)
  p.hline(x(11), x(21), y(31), '#5a3a28')
  p.set(x(16), y(31), G.m)
  // ombreiras
  p.ellipse(x(11), y(25), 2.6, 2.2, ST.l)
  p.ellipse(x(21), y(25), 2.6, 2.2, ST.l)
  p.set(x(21), y(24), ST.h)
  // braço da espada
  let swordFrom: [number, number] = [x(24), y(28)], swordTo: [number, number] = [x(28), y(15)]
  if (pose === 'atk0') { swordFrom = [x(22), y(24)]; swordTo = [x(19), y(9)] }
  if (pose === 'atk1') { swordFrom = [x(24), y(29)]; swordTo = [x(31), y(36)] }
  p.poly([[x(20), y(25)], [x(23), y(26)], [swordFrom[0] + 1, swordFrom[1]], [swordFrom[0] - 1, swordFrom[1] + 2], [x(20), y(29)]], ST.m)
  // espada
  p.line(swordFrom[0], swordFrom[1], swordTo[0], swordTo[1], ST.h)
  p.line(swordFrom[0] + 1, swordFrom[1], swordTo[0] + 1, swordTo[1], ST.m)
  p.rect(swordFrom[0] - 1, swordFrom[1], 3, 1, G.m)
  p.set(swordFrom[0], swordFrom[1] + 1, WD.m)
  p.rect(swordFrom[0] - 1, swordFrom[1] + 1, 2, 2, SK.m)
  // elmo
  p.ellipse(x(16), y(19), 5.2, 5.4, ST.l)
  p.ellipse(x(14), y(20.5), 3, 3.8, ST.m, (px) => px <= x(14))
  p.set(x(18), y(15), ST.h)
  p.set(x(19), y(16), ST.h)
  p.hline(x(15), x(20), y(19), OUT)
  p.hline(x(15), x(20), y(18), ST.m)
  p.set(x(18), y(21), ST.d)
  p.set(x(20), y(21), ST.d)
  p.vline(x(16), y(13), y(17), ST.h)
  // pluma
  p.line(x(15), y(13), x(12), y(12), RD.l)
  p.line(x(12), y(12), x(10), y(14), RD.m)
  // escudo
  const sx = pose === 'hurt' ? 1 : 0
  p.poly([[5 + sx, y(23)], [14 + sx, y(23)], [14 + sx, y(31)], [9.5 + sx, y(37)], [5 + sx, y(31)]], ST.l)
  p.poly([[6 + sx, y(24)], [13 + sx, y(24)], [13 + sx, y(30)], [9.5 + sx, y(35)], [6 + sx, y(30)]], RD.m)
  p.poly([[6 + sx, y(24)], [9 + sx, y(24)], [9 + sx, y(34)], [6 + sx, y(30)]], RD.d)
  p.rect(9 + sx, y(25), 2, 8, '#f3ead6')
  p.rect(7 + sx, y(27), 6, 2, '#f3ead6')
  p.set(13 + sx, y(23), ST.h)
  p.outline(OUT)
  return p
}

// ---------------------------------------------------------------- Esqueleto (olhando para a esquerda)
export function skeleton(pose: Pose): Pix {
  const p = new Pix(30, 38)
  if (pose === 'down') {
    // pilha de ossos
    p.ellipse(14, 34, 8, 2.6, BN.s)
    p.line(7, 33, 20, 35, BN.m)
    p.line(9, 36, 22, 32, BN.m)
    p.ellipse(20, 31.5, 3.6, 3.2, BN.m)
    p.set(19, 31, OUT); p.set(21, 31, OUT)
    p.line(3, 35, 9, 30, ST.m)
    p.outline(OUT)
    return p
  }
  const bob = pose === 'idle1' || pose === 'walk1' ? 1 : 0
  const lean = pose === 'hurt' ? 1 : pose === 'atk1' ? -1 : 0
  const y = (v: number) => v + bob
  const x = (v: number) => v + lean
  // pernas
  const ll = pose === 'walk0' ? -1 : 0, rl = pose === 'walk1' ? -1 : 0
  p.vline(x(12), y(29), 34 + ll, BN.m)
  p.vline(x(16), y(29), 34 + rl, BN.m)
  p.set(x(12), y(31), BN.l)
  p.set(x(16), y(31), BN.l)
  p.rect(x(10), 35 + ll, 3, 1, BN.s)
  p.rect(x(15), 35 + rl, 3, 1, BN.s)
  // pelve e coluna
  p.rect(x(11), y(27), 7, 2, BN.s)
  p.set(x(14), y(27), BN.d)
  p.vline(x(14), y(19), y(27), BN.s)
  // costelas
  p.ellipse(x(14.5), y(21.5), 4.3, 3.6, BN.m)
  for (const ry of [20, 22, 24]) {
    p.hline(x(11), x(18), y(ry), '#2a2230')
    p.set(x(14), y(ry), BN.s)
  }
  p.hline(x(11), x(18), y(23), BN.l)
  // ombros
  p.hline(x(9), x(19), y(18), BN.m)
  // braço de trás
  p.line(x(19), y(18), x(20), y(23), BN.s)
  p.line(x(20), y(23), x(19), y(26), BN.s)
  // braço da frente + espada
  let hand: [number, number] = [x(6), y(24)], tip: [number, number] = [x(2), y(12)]
  if (pose === 'atk0') { hand = [x(8), y(19)]; tip = [x(11), y(5)] }
  if (pose === 'atk1') { hand = [x(5), y(25)]; tip = [x(0), y(32)] }
  p.line(x(9), y(18), Math.round((x(9) + hand[0]) / 2), y(22), BN.m)
  p.line(Math.round((x(9) + hand[0]) / 2), y(22), hand[0], hand[1], BN.m)
  p.line(hand[0], hand[1], tip[0], tip[1], ST.l)
  p.line(hand[0] + 1, hand[1], tip[0] + 1, tip[1], ST.m)
  p.rect(hand[0] - 1, hand[1], 3, 1, '#7a5030')
  p.set(hand[0], hand[1] + 1, '#5a3a20')
  // crânio
  p.ellipse(x(14), y(10.5), 5.8, 5.2, BN.m)
  p.ellipse(x(15.5), y(9), 3, 2.6, BN.l)
  p.ellipse(x(14), y(13), 5, 2, BN.s, (_px, py) => py >= y(13))
  p.rect(x(10), y(9), 2, 3, '#1d1424')
  p.rect(x(14), y(9), 2, 3, '#1d1424')
  p.set(x(10), y(9), '#3a1830')
  p.set(x(12), y(13), '#1d1424')
  p.rect(x(10), y(15), 7, 2, BN.m)
  for (const tx of [11, 13, 15]) p.set(x(tx), y(15), '#2a2230')
  p.outline(OUT)
  return p
}

function tintHurt(p: Pix) {
  p.map((_x, _y, c) => {
    if (c[3] < 200) return undefined
    const r = Math.min(255, c[0] * 0.6 + 255 * 0.4)
    const g = Math.min(255, c[1] * 0.55 + 90 * 0.45)
    const b = Math.min(255, c[2] * 0.55 + 90 * 0.45)
    return [r, g, b, c[3]]
  })
}

// Retrato do cartão (o mesmo mago, recortado e ampliado 1:1 a partir do quadro parado)
export function portrait(): Pix {
  const src = mage('idle0')
  const out = new Pix(30, 30)
  out.rect(0, 0, 30, 30, '#2a1a3e')
  for (let yy = 0; yy < 30; yy++) out.hline(0, 29, yy, yy < 15 ? '#2c1b42' : '#24163a')
  out.blit(cropPix(src, 2, 0, 30, 30), 0, 1)
  return out
}
function cropPix(src: Pix, x0: number, y0: number, w: number, h: number) {
  const o = new Pix(w, h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = src.get(x0 + x, y0 + y)
    if (c[3]) o.set(x, y, c)
  }
  return o
}
