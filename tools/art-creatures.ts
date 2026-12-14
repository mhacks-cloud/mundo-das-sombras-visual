// Criaturas das regiões, NPCs da vila, aparências extras do mago e itens novos.
// Todas as criaturas olham para a esquerda (como o esqueleto); o cliente espelha conforme a direção.
import { Pix, mix, type RGBA } from './pix.ts'
import { OUT, mage, type Pose } from './art-chars.ts'

const tintHurt = (p: Pix) => p.map((_x, _y, c) => (c[3] < 120 ? undefined : [Math.min(255, c[0] * 0.6 + 102), c[1] * 0.55 + 40, c[2] * 0.55 + 40, c[3]]))
const motion = (pose: Pose) => ({
  bob: pose === 'idle1' || pose === 'walk1' ? 1 : 0,
  lean: pose === 'hurt' ? 1 : pose === 'atk1' ? -2 : pose === 'atk0' ? 1 : 0,
  step: pose === 'walk0' ? -1 : pose === 'walk1' ? 1 : 0,
})

// ---------------------------------------------------------------- Lobo do Breu (34x26)
export function wolf(pose: Pose): Pix {
  const p = new Pix(34, 26)
  const F = { d: '#2b2f3c', m: '#474d5e', l: '#6a7186', h: '#9aa2b8' }
  if (pose === 'down') {
    p.ellipse(17, 21, 11, 3.6, F.m); p.ellipse(17, 20, 9, 2.2, F.l)
    p.ellipse(6, 21, 4, 2.6, F.m); p.poly([[2, 22], [0, 23], [4, 23]], F.d)
    p.line(26, 21, 32, 19, F.d)
    p.outline(OUT); return p
  }
  const { bob, lean, step } = motion(pose)
  const X = (v: number) => v + lean, Y = (v: number) => v + bob
  // cauda
  p.poly([[X(26), Y(12)], [X(31), Y(8)], [X(33), Y(9)], [X(29), Y(14)]], F.m)
  p.set(X(32), Y(8), F.h)
  // patas de trás (mais escuras)
  p.rect(X(23) + step, 17, 2, 7, F.d); p.rect(X(19) - step, 17, 2, 7, F.d)
  // corpo
  p.ellipse(X(18), Y(13), 9.5, 5, F.m)
  p.ellipse(X(18), Y(11.5), 8, 2.6, F.l)
  p.ellipse(X(11), Y(12), 4.6, 5.2, F.m) // peito
  p.line(X(10), Y(15), X(14), Y(16), F.h)
  // patas da frente
  p.rect(X(9) - step, 17, 2, 7, F.m); p.rect(X(13) + step, 17, 2, 7, F.m)
  p.hline(X(8) - step, X(10) - step, 23, F.d)
  // cabeça
  const jaw = pose === 'atk1' ? 2 : 0
  p.ellipse(X(7), Y(8), 4.2, 3.6, F.m)
  p.poly([[X(4), Y(7)], [X(-1), Y(9)], [X(-1), Y(10)], [X(4), Y(11)]], F.l) // focinho
  if (jaw) p.poly([[X(4), Y(11)], [X(0), Y(12) + jaw], [X(4), Y(12) + jaw]], F.d)
  p.set(X(-1), Y(9), OUT)
  p.poly([[X(7), Y(5)], [X(8), Y(0)], [X(10), Y(5)]], F.m) // orelha
  p.poly([[X(5), Y(5)], [X(5), Y(1)], [X(7), Y(5)]], F.d)
  p.set(X(5), Y(7), '#ffcf4a'); p.set(X(6), Y(7), '#ffcf4a')
  p.outline(OUT)
  if (pose === 'hurt') tintHurt(p)
  return p
}

// ---------------------------------------------------------------- Aranha Tecelã (30x22) e Aranha-Mãe (42x32)
function spiderBody(p: Pix, pose: Pose, cx: number, cy: number, s: number, pal: { d: string; m: string; l: string; mark: string; eye: string }, mother = false) {
  const { bob, lean, step } = motion(pose)
  const X = (v: number) => cx + (v + lean) * s, Y = (v: number) => cy + (v + bob * 0.6) * s
  // pernas (4 de cada lado, as de trás mais escuras)
  for (let i = 0; i < 4; i++) {
    const kx = -5 + i * 3.2, lift = (i % 2 ? step : -step) * 0.8
    const knee = [X(kx - 3), Y(-6 + lift)] as [number, number]
    p.line(X(kx), Y(0), knee[0], knee[1], pal.d)
    p.line(knee[0], knee[1], X(kx - 5 + i * 0.6), Y(6), pal.d)
    const knee2 = [X(kx + 1.5), Y(-5 - lift)] as [number, number]
    p.line(X(kx + 1), Y(0.5), knee2[0], knee2[1], pal.m)
    p.line(knee2[0], knee2[1], X(kx + 3 + i * 0.8), Y(6), pal.m)
  }
  // abdômen
  p.ellipse(X(6), Y(-3), 7 * s, 5.5 * s, pal.m)
  p.ellipse(X(5), Y(-5), 4.5 * s, 2.6 * s, pal.l)
  if (mother) {
    // crânio claro desenhado nas costas
    p.ellipse(X(6), Y(-3), 3 * s, 2.6 * s, pal.mark)
    p.set(X(5), Y(-3), pal.d); p.set(X(7), Y(-3), pal.d)
    p.ellipse(X(12), Y(1), 2.6 * s, 2.2 * s, '#e8e1ca') // saco de ovos
  } else {
    p.vline(Math.round(X(6)), Math.round(Y(-6)), Math.round(Y(0)), pal.mark)
  }
  // cefalotórax e cabeça
  p.ellipse(X(-3), Y(0), 4 * s, 3.2 * s, pal.m)
  p.ellipse(X(-3.5), Y(-1.2), 2.6 * s, 1.4 * s, pal.l)
  const fang = pose === 'atk1' ? 2 : 1
  p.line(X(-6), Y(1), X(-7), Y(1 + fang), '#d8d0b6')
  p.line(X(-5), Y(1.5), X(-6), Y(2 + fang), '#d8d0b6')
  for (const [ex, ey] of [[-5.5, -1], [-4.5, -1.6], [-6.2, -0.2]]) p.set(X(ex), Y(ey), pal.eye)
}
export function spider(pose: Pose): Pix {
  const p = new Pix(30, 22)
  const pal = { d: '#1d1420', m: '#3d2c3e', l: '#5a4360', mark: '#c9b45a', eye: '#ff4a4a' }
  if (pose === 'down') {
    p.ellipse(16, 18, 7, 3, pal.m); p.ellipse(16, 17, 4, 1.6, pal.l)
    for (const dx of [-8, -5, 5, 8]) p.line(16 + dx, 18, 16 + dx * 1.4, 15, pal.d)
    p.outline(OUT); return p
  }
  spiderBody(p, pose, 15, 15, 1, pal)
  p.outline(OUT)
  if (pose === 'hurt') tintHurt(p)
  return p
}
export function spiderMother(pose: Pose): Pix {
  const p = new Pix(42, 32)
  const pal = { d: '#170f1a', m: '#3a2440', l: '#5d3a68', mark: '#e8e1ca', eye: '#7dff6a' }
  if (pose === 'down') {
    p.ellipse(22, 27, 11, 4, pal.m); p.ellipse(22, 26, 6, 2, pal.l); p.ellipse(22, 26, 3, 1.4, pal.mark)
    for (const dx of [-12, -7, 7, 12]) p.line(22 + dx, 27, 22 + dx * 1.3, 22, pal.d)
    p.outline(OUT); return p
  }
  spiderBody(p, pose, 20, 22, 1.45, pal, true)
  p.outline(OUT)
  if (pose === 'hurt') tintHurt(p)
  return p
}

// ---------------------------------------------------------------- Morcego de Fuligem (28x30, voando)
export function bat(pose: Pose): Pix {
  const p = new Pix(28, 30)
  const B = { d: '#1c1820', m: '#3a3240', l: '#5d5266', w: '#4a2f3a' }
  p.ellipse(14, 27, 5, 1.6, [20, 12, 28, 110]) // sombra no chão
  if (pose === 'down') {
    p.ellipse(14, 25, 5, 2.4, B.m); p.poly([[9, 25], [2, 27], [8, 27]], B.w); p.poly([[19, 25], [26, 27], [20, 27]], B.w)
    p.outline(OUT); return p
  }
  const up = pose === 'idle0' || pose === 'walk0' || pose === 'atk0'
  const { bob, lean } = motion(pose)
  const y0 = 10 + bob + (pose === 'atk1' ? 4 : 0), x0 = 14 + lean
  if (up) {
    p.poly([[x0 - 2, y0], [x0 - 11, y0 - 8], [x0 - 13, y0 - 2], [x0 - 9, y0 + 1], [x0 - 6, y0 + 3]], B.w)
    p.poly([[x0 + 2, y0], [x0 + 11, y0 - 8], [x0 + 13, y0 - 2], [x0 + 9, y0 + 1], [x0 + 6, y0 + 3]], B.w)
    p.line(x0 - 2, y0, x0 - 11, y0 - 8, B.l); p.line(x0 + 2, y0, x0 + 11, y0 - 8, B.l)
  } else {
    p.poly([[x0 - 2, y0], [x0 - 12, y0 + 5], [x0 - 9, y0 + 7], [x0 - 6, y0 + 5], [x0 - 4, y0 + 6]], B.w)
    p.poly([[x0 + 2, y0], [x0 + 12, y0 + 5], [x0 + 9, y0 + 7], [x0 + 6, y0 + 5], [x0 + 4, y0 + 6]], B.w)
    p.line(x0 - 2, y0, x0 - 12, y0 + 5, B.l); p.line(x0 + 2, y0, x0 + 12, y0 + 5, B.l)
  }
  p.ellipse(x0, y0 + 1, 3.4, 4, B.m)
  p.ellipse(x0, y0 - 3, 2.6, 2.2, B.m)
  p.poly([[x0 - 2, y0 - 4], [x0 - 3, y0 - 8], [x0 - 1, y0 - 5]], B.m)
  p.poly([[x0 + 2, y0 - 4], [x0 + 3, y0 - 8], [x0 + 1, y0 - 5]], B.m)
  p.set(x0 - 1, y0 - 3, '#ff8a3a'); p.set(x0 + 1, y0 - 3, '#ff8a3a')
  // fuligem caindo
  p.set(x0 - 3, y0 + 6, [120, 100, 110, 140]); p.set(x0 + 2, y0 + 8, [120, 100, 110, 100])
  p.outline(OUT, false, 160)
  if (pose === 'hurt') tintHurt(p)
  return p
}

// ---------------------------------------------------------------- Golem de Escória (38x46)
export function golem(pose: Pose): Pix {
  const p = new Pix(38, 46)
  const S = { d: '#1f1a1e', m: '#3b3438', l: '#5a5056', h: '#7a6e72' }
  const EM = { d: '#a8361a', m: '#ff7a2a', l: '#ffc85a' }
  if (pose === 'down') {
    for (const [x, y, r] of [[10, 40, 5], [19, 41, 6], [28, 40, 5], [16, 36, 4], [24, 36, 3.6]] as const) { p.ellipse(x, y, r, r * 0.7, S.m); p.ellipse(x - 1, y - 1, r * 0.5, r * 0.3, S.l) }
    p.set(18, 40, EM.m); p.set(26, 39, EM.d); p.set(12, 39, EM.m)
    p.outline(OUT); return p
  }
  const { bob, lean, step } = motion(pose)
  const X = (v: number) => v + lean, Y = (v: number) => v + bob
  // pernas
  p.rect(X(13) + step, 36, 5, 8, S.d); p.rect(X(21) - step, 36, 5, 8, S.m)
  p.rect(X(12) + step, 42, 7, 2, S.d); p.rect(X(20) - step, 42, 7, 2, S.d)
  // braço de trás
  p.poly([[X(26), Y(18)], [X(31), Y(20)], [X(32), Y(33)], [X(27), Y(33)]], S.d)
  // tronco
  p.poly([[X(10), Y(16)], [X(28), Y(15)], [X(29), Y(36)], [X(11), Y(37)]], S.m)
  p.poly([[X(10), Y(16)], [X(15), Y(16)], [X(15), Y(37)], [X(11), Y(37)]], S.d)
  p.poly([[X(16), Y(17)], [X(26), Y(16)], [X(25), Y(22)], [X(17), Y(23)]], S.l)
  // rachaduras incandescentes
  p.line(X(18), Y(25), X(22), Y(30), EM.m); p.line(X(22), Y(30), X(20), Y(34), EM.d)
  p.line(X(24), Y(24), X(26), Y(27), EM.m); p.set(X(21), Y(28), EM.l)
  // cabeça
  p.poly([[X(14), Y(8)], [X(23), Y(7)], [X(24), Y(15)], [X(13), Y(16)]], S.m)
  p.poly([[X(14), Y(8)], [X(23), Y(7)], [X(22), Y(10)], [X(15), Y(10)]], S.h)
  const glow = pose === 'atk0' ? EM.l : EM.m
  p.rect(X(14), Y(11), 3, 2, glow); p.rect(X(19), Y(11), 2, 2, glow)
  // braço da frente (punho)
  const fx = pose === 'atk1' ? -3 : pose === 'atk0' ? 2 : 0, fy = pose === 'atk0' ? -8 : 0
  p.poly([[X(9), Y(17)], [X(13), Y(18)], [X(8) + fx, Y(32) + fy], [X(3) + fx, Y(31) + fy]], S.m)
  p.ellipse(X(5) + fx, Y(33) + fy, 4.6, 4, S.l)
  p.ellipse(X(4) + fx, Y(32) + fy, 2.4, 1.6, S.h)
  p.set(X(6) + fx, Y(35) + fy, EM.m)
  p.outline(OUT)
  if (pose === 'hurt') tintHurt(p)
  return p
}

// ---------------------------------------------------------------- Sentinela de Pedra (30x42)
export function sentinel(pose: Pose): Pix {
  const p = new Pix(30, 42)
  const S = { d: '#5a5548', m: '#8a8474', l: '#b3ad9a', h: '#d8d2bd' }
  const MS = '#4f7a46'
  if (pose === 'down') {
    p.poly([[4, 34], [26, 33], [27, 40], [3, 40]], S.m); p.ellipse(24, 36, 4, 3.4, S.l)
    p.poly([[2, 30], [11, 30], [11, 40], [2, 40]], S.d)
    p.outline(OUT); return p
  }
  const { bob, lean, step } = motion(pose)
  const X = (v: number) => v + lean, Y = (v: number) => v + bob
  p.rect(X(12) + step, 32, 3, 8, S.d); p.rect(X(17) - step, 32, 3, 8, S.m)
  p.rect(X(11) + step, 39, 5, 2, S.d); p.rect(X(16) - step, 39, 5, 2, S.d)
  // lança (atrás)
  const sp = pose === 'atk1' ? -6 : 0
  p.line(X(23) + sp, Y(6), X(21) + sp, Y(38), '#6e4220')
  p.poly([[X(23) + sp, Y(1)], [X(25) + sp, Y(6)], [X(21) + sp, Y(6)]], S.h)
  // corpo
  p.poly([[X(11), Y(16)], [X(21), Y(16)], [X(21), Y(33)], [X(11), Y(33)]], S.m)
  p.poly([[X(17), Y(17)], [X(21), Y(17)], [X(21), Y(32)], [X(17), Y(32)]], S.l)
  p.hline(X(11), X(21), Y(25), S.d)
  // elmo de pedra
  p.poly([[X(12), Y(6)], [X(20), Y(6)], [X(21), Y(15)], [X(11), Y(15)]], S.m)
  p.poly([[X(12), Y(6)], [X(20), Y(6)], [X(20), Y(8)], [X(12), Y(8)]], S.h)
  p.hline(X(12), X(17), Y(11), '#1d1424')
  p.set(X(13), Y(11), '#7cf0ff'); p.set(X(16), Y(11), '#7cf0ff')
  // musgo
  p.set(X(12), Y(7), MS); p.set(X(13), Y(6), MS); p.set(X(20), Y(30), MS); p.set(X(19), Y(31), MS)
  // escudo de torre na frente
  const sh = pose === 'atk1' ? -3 : 0
  p.poly([[X(2) + sh, Y(14)], [X(11) + sh, Y(14)], [X(11) + sh, Y(34)], [X(6.5) + sh, Y(38)], [X(2) + sh, Y(34)]], S.l)
  p.poly([[X(3) + sh, Y(15)], [X(6) + sh, Y(15)], [X(6) + sh, Y(36)], [X(3) + sh, Y(33)]], S.m)
  p.rect(X(5) + sh, Y(20), 4, 1, S.d); p.rect(X(6) + sh, Y(18), 2, 6, S.d)
  p.set(X(9) + sh, Y(15), S.h)
  p.outline(OUT)
  if (pose === 'hurt') tintHurt(p)
  return p
}

// ---------------------------------------------------------------- Arqueiro Espectral (30x40)
export function archer(pose: Pose): Pix {
  const p = new Pix(30, 40)
  const G: Record<string, RGBA> = { d: [40, 120, 130, 210], m: [90, 200, 205, 200], l: [160, 245, 240, 210], h: [230, 255, 252, 230] }
  if (pose === 'down') {
    p.ellipse(15, 36, 9, 2.6, G.d); p.ellipse(15, 35, 5, 1.4, G.m)
    for (let i = 0; i < 5; i++) p.set(8 + i * 3, 30 - (i % 2) * 3, G.l)
    return p
  }
  const { bob, lean } = motion(pose)
  const X = (v: number) => v + lean, Y = (v: number) => v + bob
  // manto que se desfaz em fumaça
  p.poly([[X(11), Y(14)], [X(20), Y(14)], [X(22), Y(33)], [X(9), Y(33)]], G.m)
  p.poly([[X(11), Y(14)], [X(14), Y(14)], [X(13), Y(33)], [X(9), Y(33)]], G.d)
  for (let i = 0; i < 6; i++) p.set(X(10 + i * 2), Y(34 + (i % 3)), G.d)
  p.set(X(12), Y(37), G.d); p.set(X(18), Y(36), G.d)
  // capuz
  p.ellipse(X(15.5), Y(10), 4.6, 5, G.m)
  p.ellipse(X(14.5), Y(11), 2.6, 3, [10, 30, 40, 230])
  p.set(X(13), Y(11), G.h); p.set(X(15), Y(11), G.h)
  // arco (à esquerda) com flecha
  const draw = pose === 'atk0' ? 3 : pose === 'atk1' ? 0 : 1
  for (let t = -1; t <= 1.001; t += 0.05) p.set(X(5) - Math.cos(t * 1.2) * 3, Y(20) + t * 10, G.l)
  p.line(X(5) + 3 - 3, Y(10), X(5) + draw + 3, Y(20), G.h)
  p.line(X(5) + draw + 3, Y(20), X(5), Y(30), G.h)
  if (pose !== 'atk1') { p.line(X(1), Y(20), X(9) + draw, Y(20), G.h); p.set(X(0), Y(20), [255, 255, 255, 255]) }
  // braços
  p.line(X(12), Y(17), X(6), Y(20), G.l)
  p.line(X(18), Y(17), X(9) + draw, Y(20), G.l)
  p.outline([20, 60, 70, 200] as RGBA, false, 150)
  if (pose === 'hurt') tintHurt(p)
  return p
}

// ---------------------------------------------------------------- Vigia do Eclipse (34x48)
export function warden(pose: Pose): Pix {
  const p = new Pix(34, 48)
  const A = { d: '#15111e', m: '#2a2438', l: '#443a5a', h: '#6b5e8a' }
  const GD = { d: '#9a6a24', m: '#e0a83e', l: '#ffd774' }
  if (pose === 'down') {
    p.poly([[4, 40], [28, 39], [29, 46], [3, 46]], A.m); p.ellipse(27, 42, 4, 3.4, A.l)
    p.line(2, 45, 30, 37, '#c6cbd8'); p.ellipse(10, 40, 4, 2, GD.d)
    p.outline(OUT); return p
  }
  const { bob, lean, step } = motion(pose)
  const X = (v: number) => v + lean, Y = (v: number) => v + bob
  // halo do eclipse atrás da cabeça
  p.ellipse(X(18), Y(9), 7.5, 7.5, GD.m)
  p.ellipse(X(18), Y(9), 6, 6, GD.l)
  p.ellipse(X(17), Y(9), 5.2, 5.2, '#0b0810')
  p.rect(X(13) + step, 36, 3, 9, A.d); p.rect(X(19) - step, 36, 3, 9, A.m)
  p.rect(X(12) + step, 44, 5, 2, A.d); p.rect(X(18) - step, 44, 5, 2, A.d)
  // manto e armadura
  p.poly([[X(10), Y(18)], [X(24), Y(18)], [X(26), Y(38)], [X(8), Y(38)]], A.m)
  p.poly([[X(10), Y(18)], [X(14), Y(18)], [X(12), Y(38)], [X(8), Y(38)]], A.d)
  p.poly([[X(15), Y(19)], [X(23), Y(19)], [X(23), Y(28)], [X(15), Y(28)]], A.l)
  p.ellipse(X(19), Y(23), 2.2, 2.2, GD.m); p.ellipse(X(18.6), Y(23), 1.4, 1.4, '#0b0810')
  p.hline(X(8), X(26), Y(37), GD.d)
  // elmo
  p.poly([[X(13), Y(9)], [X(21), Y(9)], [X(22), Y(18)], [X(12), Y(18)]], A.l)
  p.poly([[X(13), Y(9)], [X(21), Y(9)], [X(21), Y(11)], [X(13), Y(11)]], A.h)
  p.hline(X(13), X(18), Y(14), GD.l)
  // espadão
  let hand: [number, number] = [X(8), Y(27)], tip: [number, number] = [X(4), Y(6)]
  if (pose === 'atk0') { hand = [X(11), Y(20)]; tip = [X(16), Y(1)] }
  if (pose === 'atk1') { hand = [X(6), Y(29)]; tip = [X(-1), Y(44)] }
  p.line(X(11), Y(20), hand[0], hand[1], A.l)
  p.line(hand[0], hand[1], tip[0], tip[1], '#c6cbd8')
  p.line(hand[0] + 1, hand[1], tip[0] + 1, tip[1], '#8f95a8')
  p.rect(hand[0] - 2, hand[1], 5, 1, GD.m)
  p.outline(OUT)
  if (pose === 'hurt') tintHurt(p)
  return p
}

// ---------------------------------------------------------------- NPCs da vila (32x44, olhando para a direita)
export function merchant(frame: number): Pix {
  const p = new Pix(32, 44)
  const bob = frame % 2
  const Y = (v: number) => v + bob
  const SK = { d: '#b07a52', m: '#e0b088', l: '#f4cfaa' }
  p.rect(12, 41, 3, 2, '#3d2b22'); p.rect(17, 41, 3, 2, '#3d2b22')
  // saia e avental
  p.poly([[10, Y(26)], [22, Y(26)], [24, 41], [8, 41]], '#7a3a2a')
  p.poly([[10, Y(26)], [13, Y(26)], [11, 41], [8, 41]], '#5a2a20')
  p.poly([[13, Y(27)], [20, Y(27)], [21, 40], [12, 40]], '#e8dcc0')
  p.hline(12, 21, 40, '#c4b896')
  p.set(16, Y(32), '#b98a2e'); p.set(17, Y(32), '#b98a2e') // bolsinha de moedas
  // blusa
  p.poly([[11, Y(19)], [21, Y(19)], [22, Y(27)], [10, Y(27)]], '#3e6a7a')
  p.poly([[11, Y(19)], [14, Y(19)], [13, Y(27)], [10, Y(27)]], '#2c4f5c')
  // braços cruzados segurando a lanterninha
  p.hline(12, 21, Y(24), '#2c4f5c'); p.rect(19, Y(23), 2, 2, SK.m)
  p.rect(22, Y(22), 3, 4, '#6e4220'); p.rect(22, Y(23), 3, 2, '#ffd35a'); p.set(23, Y(21), '#3a3440')
  // cabeça e lenço
  p.ellipse(16.5, Y(14), 4, 3.6, SK.m)
  p.ellipse(14.5, Y(14.5), 1.6, 2.4, SK.d)
  p.set(18, Y(14), OUT); p.set(16, Y(14), OUT); p.hline(16, 18, Y(16), SK.d)
  p.ellipse(16.5, Y(11), 5, 3, '#c9692a'); p.rect(11.5, Y(11), 3, 6, '#c9692a'); p.set(12, Y(17), '#a8521f')
  p.set(18, Y(9), '#f08a3a'); p.set(19, Y(10), '#f08a3a')
  p.set(13, Y(19), '#d8d0b6') // cabelo grisalho
  p.outline(OUT)
  return p
}
export function scout(frame: number): Pix {
  const p = new Pix(32, 44)
  const bob = frame % 2
  const Y = (v: number) => v + bob
  const C = { d: '#22381f', m: '#35552c', l: '#4f7a3e' }
  const SK = { d: '#a8784e', m: '#d8a87e' }
  p.rect(12, 40, 3, 3, '#4a3424'); p.rect(17, 40, 3, 3, '#4a3424')
  p.rect(12, 34, 3, 6, '#5a4632'); p.rect(17, 34, 3, 6, '#4a3a2a')
  // arco nas costas
  for (let t = -1; t <= 1.001; t += 0.05) p.set(9 - Math.cos(t * 1.3) * 3, Y(24) + t * 13, '#8a5a30')
  p.line(9, Y(11), 9, Y(37), '#d8d0b6')
  // capa
  p.poly([[10, Y(16)], [22, Y(16)], [24, 37], [8, 37]], C.m)
  p.poly([[10, Y(16)], [14, Y(16)], [12, 37], [8, 37]], C.d)
  p.line(20, Y(19), 22, 35, C.l)
  p.hline(11, 21, Y(27), '#5a3a20'); p.set(16, Y(27), '#c9b45a')
  // capuz e rosto
  p.ellipse(16.5, Y(12), 5, 5.2, C.m)
  p.ellipse(17.5, Y(13), 3, 3.2, SK.m)
  p.ellipse(16, Y(13.5), 1.4, 2, SK.d)
  p.set(18, Y(13), OUT); p.set(20, Y(13), OUT)
  p.set(14, Y(8), C.l); p.set(15, Y(7), C.l)
  // pena no capuz
  p.line(12, Y(9), 9, Y(5), '#e0a83e'); p.set(9, Y(4), '#ffd774')
  p.outline(OUT)
  return p
}

// ---------------------------------------------------------------- aparências do mago e retratos
export const MAGE_VERDE = { d: '#1f4a2e', s: '#2b6a3e', m: '#3e8f52', l: '#62b472', h: '#9ad8a2' }
export const MAGE_AZUL = { d: '#1f3a5e', s: '#2b4f82', m: '#3e6caa', l: '#5f8fd0', h: '#90b5f0' }
export function recolor(src: Pix, from: Record<string, string>, to: Record<string, string>): Pix {
  const out = new Pix(src.w, src.h)
  const map = new Map<string, string>()
  for (const k of Object.keys(from)) map.set(from[k].toLowerCase(), to[k])
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
    const c = src.get(x, y)
    if (!c[3]) continue
    const hex = '#' + [c[0], c[1], c[2]].map((v) => v.toString(16).padStart(2, '0')).join('')
    const r = map.get(hex)
    out.set(x, y, r ?? c)
  }
  return out
}
export const MAGE_VIOLETA = { d: '#3a1f5e', s: '#4f2b82', m: '#6c3eaa', l: '#8c5fd0', h: '#b590f0' }
export function mageLook(pose: Pose, look: 'verde'): Pix { return recolor(mage(pose), MAGE_VIOLETA, MAGE_VERDE) }
export function portraitOf(body: Pix, bg: [string, string]): Pix {
  const out = new Pix(30, 30)
  for (let yy = 0; yy < 30; yy++) out.hline(0, 29, yy, yy < 15 ? bg[0] : bg[1])
  for (let y = 0; y < 30; y++) for (let x = 0; x < 30; x++) { const c = body.get(x + 2, y); if (c[3]) out.set(x, y + 1, c) }
  return out
}

// ---------------------------------------------------------------- itens novos (16x16)
export function item2(kind: string): Pix | null {
  const p = new Pix(16, 16)
  const staff = (wood: string, dark: string, gem: string, gem2: string) => {
    p.line(3, 14, 11, 5, wood); p.line(4, 14, 12, 5, dark)
    p.ellipse(12.5, 3.5, 2.4, 2.4, gem); p.set(12, 3, gem2)
  }
  const potion = (liq: string, hl: string) => {
    p.rect(7, 2, 2, 3, '#c4bb9f'); p.rect(6, 1, 4, 1, '#6e4220')
    p.ellipse(8, 10, 4.6, 4.4, [200, 220, 235, 230])
    p.ellipse(8, 11, 3.8, 3.2, liq); p.set(6, 9, hl); p.set(6, 10, hl); p.set(10, 8, '#ffffff')
  }
  switch (kind) {
    case 'cajado_carvalho': staff('#a8743e', '#6e4220', '#7fd66a', '#e8ffd8'); p.set(9, 7, '#4f7a3e'); p.set(10, 6, '#62b472'); break
    case 'cajado_vigia':
      p.line(3, 14, 11, 5, '#3a3048'); p.line(4, 14, 12, 5, '#1d1726')
      p.ellipse(12, 4, 3.6, 3.6, '#e0a83e'); p.ellipse(12, 4, 2.4, 2.4, '#0b0810'); p.set(11, 3, '#ffd774'); break
    case 'manto_viajante':
      p.poly([[5, 2], [11, 2], [14, 14], [2, 14]], '#7a5a3a'); p.poly([[5, 2], [7, 2], [5, 14], [2, 14]], '#5a4028')
      p.hline(4, 12, 5, '#c9692a'); p.set(8, 3, '#d9a441'); break
    case 'couraca_escoria':
      p.poly([[3, 3], [13, 3], [13, 13], [8, 15], [3, 13]], '#3b3438'); p.poly([[3, 3], [6, 3], [6, 14], [3, 13]], '#1f1a1e')
      p.line(8, 6, 10, 10, '#ff7a2a'); p.set(9, 8, '#ffc85a'); p.hline(4, 12, 3, '#5a5056'); break
    case 'botas_couro':
      p.poly([[4, 3], [8, 3], [8, 11], [12, 11], [12, 14], [4, 14]], '#7a5232'); p.hline(4, 8, 5, '#5a3a20'); p.hline(4, 12, 13, '#3d2b22'); break
    case 'botas_batedor':
      p.poly([[4, 3], [8, 3], [8, 11], [12, 11], [12, 14], [4, 14]], '#35552c'); p.hline(4, 8, 5, '#c9b45a')
      p.hline(4, 12, 13, '#22381f'); p.line(9, 4, 13, 2, '#e8e1ca'); p.line(10, 6, 13, 5, '#e8e1ca'); break
    case 'anel_cobre': p.ellipse(8, 9, 4.6, 4.6, '#c07840'); p.ellipse(8, 9, 2.6, 2.6, null); p.ellipse(8, 4.5, 2, 1.6, '#5fb0ff'); break
    case 'talisma_musgo':
      p.line(4, 1, 8, 6, '#c4bb9f'); p.line(12, 1, 8, 6, '#c4bb9f')
      p.ellipse(8, 10, 4, 4.4, '#6e4220'); p.ellipse(8, 10, 2.8, 3.2, '#4f7a3e'); p.set(7, 9, '#86bb48'); p.set(9, 11, '#3f6a2a'); break
    case 'amuleto_brasa':
      p.line(4, 1, 8, 6, '#9a6a24'); p.line(12, 1, 8, 6, '#9a6a24')
      p.poly([[8, 5], [12, 10], [8, 15], [4, 10]], '#c6cbd8'); p.poly([[8, 7], [10.5, 10], [8, 13], [5.5, 10]], '#ff7a2a'); p.set(8, 10, '#ffe08a'); break
    case 'anel_vigilia':
      p.ellipse(8, 9, 4.8, 4.8, '#e0a83e'); p.ellipse(8, 9, 2.6, 2.6, null)
      p.ellipse(8, 4, 2.6, 2.6, '#ffd774'); p.ellipse(8, 4, 1.6, 1.6, '#0b0810'); break
    case 'pocao_vida': potion('#d8283a', '#ff8a96'); break
    case 'pocao_mana': potion('#3a6cf0', '#9ac0ff'); break
    case 'pele_lobo': p.poly([[2, 5], [7, 3], [13, 4], [14, 11], [9, 13], [3, 12]], '#474d5e'); p.poly([[4, 6], [10, 5], [12, 9], [6, 10]], '#6a7186'); break
    case 'seda_aranha':
      p.ellipse(8, 9, 5, 4.6, '#e8e8f0'); for (const a of [0, 1, 2, 3]) p.line(8, 9, 8 + Math.cos(a * 0.8) * 5, 9 - Math.sin(a * 0.8) * 4.6, '#b8b8c8'); break
    case 'asa_morcego': p.poly([[2, 4], [14, 6], [11, 9], [8, 8], [6, 12], [4, 9]], '#4a2f3a'); p.line(2, 4, 14, 6, '#5d5266'); break
    case 'fragmento_escoria': p.poly([[3, 6], [9, 2], [14, 7], [11, 14], [4, 12]], '#3b3438'); p.line(6, 7, 10, 11, '#ff7a2a'); p.set(8, 9, '#ffc85a'); break
    case 'cinza_espectral': p.ellipse(8, 11, 5, 3, '#5a7a80'); p.ellipse(8, 9, 3.4, 2.4, '#8fd6d2'); p.set(7, 6, '#c9fff5'); p.set(10, 4, '#8fd6d2'); break
    case 'lasca_eclipse': p.poly([[8, 1], [12, 8], [8, 15], [4, 8]], '#2a2438'); p.poly([[8, 3], [10, 8], [8, 12], [6, 8]], '#e0a83e'); p.set(8, 7, '#0b0810'); break
    default: return null
  }
  p.outline(OUT)
  return p
}
export { mix }
