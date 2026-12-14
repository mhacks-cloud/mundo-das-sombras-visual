// Classes novas (paladino, arqueiro, clérigo), o sineiro Ivo, criaturas e peças da Fundição,
// ícones das habilidades e dos itens novos. Mesma grade e contorno dos personagens originais (32×44, pés em y≈42).
import { Pix, mix, hash2 } from './pix.ts'
import { OUT, type Pose } from './art-chars.ts'
import { TW, TH } from '../shared/layout.ts'

const SK = { d: '#c08a62', m: '#efc39a', l: '#ffe2c2' }
const ST = { d: '#585d70', m: '#8f95a8', l: '#c6cbd8', h: '#eef1f7' }
const G = { d: '#9a6a24', m: '#e0a83e', l: '#ffd774' }
const WD = { d: '#4a2a14', m: '#6e4220', l: '#94602f' }
const BZ = { d: '#7a4f1c', m: '#b8812e', l: '#e0b04a', h: '#ffe08a' }

// cores de roupa por aparência (o tom muda, a silhueta da classe não)
export type Cloth = { d: string; m: string; l: string }
export const CLOTH: Record<string, Record<'base' | 'azul' | 'verde', Cloth>> = {
  paladin: { base: { d: '#7a2430', m: '#a8323e', l: '#d0505a' }, azul: { d: '#1f3a6e', m: '#2f56a0', l: '#4f7fd0' }, verde: { d: '#1f5a3a', m: '#2f7f52', l: '#4fa872' } },
  ranger: { base: { d: '#2f4a24', m: '#43692f', l: '#5e8f3e' }, azul: { d: '#23405a', m: '#33607f', l: '#4f86a8' }, verde: { d: '#4a4a1f', m: '#6e6a2a', l: '#94903a' } },
  cleric: { base: { d: '#a89a7a', m: '#e8e1ca', l: '#fbf7ea' }, azul: { d: '#6a86a8', m: '#a8c4e0', l: '#dcecfb' }, verde: { d: '#7a9a6a', m: '#bcd8a8', l: '#eaf7dc' } },
}

function frame(pose: Pose) {
  const bob = pose === 'idle1' || pose === 'walk1' ? 1 : 0
  const lean = pose === 'hurt' ? -1 : pose === 'atk1' ? 1 : 0
  return { y: (v: number) => v + bob, x: (v: number) => v + lean, ll: pose === 'walk0' ? -1 : 0, rl: pose === 'walk1' ? -1 : 0 }
}
function legs(p: Pix, f: ReturnType<typeof frame>, c: string, boot: string) {
  p.rect(f.x(12), 37 + f.ll, 3, 4, c); p.rect(f.x(17), 37 + f.rl, 3, 4, c)
  p.rect(f.x(12), 41 + f.ll, 3, 2, boot); p.rect(f.x(17), 41 + f.rl, 3, 2, boot)
}
function face(p: Pix, f: ReturnType<typeof frame>, cx = 16, cy = 19) {
  p.ellipse(f.x(cx), f.y(cy), 4.4, 4.6, SK.m)
  p.ellipse(f.x(cx - 1.5), f.y(cy + 1), 2.4, 3, SK.d, (px) => px <= f.x(cx - 2))
  p.set(f.x(cx + 1), f.y(cy), '#2a1d3a'); p.set(f.x(cx + 3), f.y(cy), '#2a1d3a')
  p.set(f.x(cx + 2), f.y(cy + 2), SK.d)
}
function downPose(p: Pix, body: string, head: string, extra: string) {
  p.poly([[5, 37], [24, 36], [25, 42], [5, 42]], body)
  p.ellipse(26, 38.5, 3.5, 3.5, head)
  p.poly([[8, 33], [15, 33], [15, 40], [8, 40]], extra)
  p.outline(OUT)
  return p
}
const hurtTint = (p: Pix) => p.map((_x, _y, c) => (c[3] < 200 ? undefined : [Math.min(255, c[0] * 0.6 + 102), c[1] * 0.55 + 40, c[2] * 0.55 + 40, c[3]]))

// ---------------------------------------------------------------- Paladino: armadura, tabardo, espada e escudo grande
export function paladin(pose: Pose, look: 'base' | 'azul' | 'verde' = 'base'): Pix {
  const C = CLOTH.paladin[look]
  const p = new Pix(32, 44)
  if (pose === 'down') return downPose(p, ST.m, ST.l, C.m)
  const f = frame(pose)
  const { x, y } = f
  legs(p, f, ST.m, '#3d2b22')
  // tabardo sobre a cota
  p.poly([[x(11), y(24)], [x(21), y(24)], [x(22), y(38)], [x(10), y(38)]], ST.m)
  p.poly([[x(13), y(25)], [x(19), y(25)], [x(19), y(37)], [x(13), y(37)]], C.m)
  p.poly([[x(13), y(25)], [x(15), y(25)], [x(15), y(37)], [x(13), y(37)]], C.d)
  p.rect(x(15), y(27), 2, 6, G.l); p.rect(x(14), y(29), 4, 2, G.l) // cruz dourada
  p.hline(x(10), x(22), y(31), '#4a3020'); p.set(x(16), y(31), G.m)
  // ombreiras largas
  p.ellipse(x(10.5), y(25), 3.2, 2.6, ST.l); p.ellipse(x(21.5), y(25), 3.2, 2.6, ST.l)
  p.set(x(22), y(24), ST.h); p.set(x(10), y(24), ST.h)
  // espada
  let from: [number, number] = [x(24), y(29)], to: [number, number] = [x(27), y(14)]
  if (pose === 'atk0') { from = [x(22), y(24)]; to = [x(18), y(8)] }
  if (pose === 'atk1') { from = [x(24), y(29)]; to = [x(31), y(37)] }
  p.poly([[x(20), y(25)], [x(23), y(26)], [from[0] + 1, from[1]], [from[0] - 1, from[1] + 2], [x(20), y(29)]], ST.m)
  p.line(from[0], from[1], to[0], to[1], ST.h); p.line(from[0] + 1, from[1], to[0] + 1, to[1], ST.l)
  p.rect(from[0] - 2, from[1], 5, 1, G.m); p.rect(from[0] - 1, from[1] + 1, 2, 2, SK.m)
  // elmo fechado com viseira em T
  p.ellipse(x(16), y(18.5), 5.4, 5.6, ST.l)
  p.ellipse(x(14), y(20), 3, 4, ST.m, (px) => px <= x(14))
  p.vline(x(18), y(17), y(22), OUT); p.hline(x(15), x(21), y(18), OUT)
  p.set(x(17), y(14), ST.h); p.set(x(18), y(15), ST.h)
  p.hline(x(11), x(21), y(23), ST.d)
  p.line(x(16), y(12), x(16), y(14), G.m); p.set(x(16), y(11), G.l) // crista
  // escudo grande (cor da aparência, borda dourada)
  const sx = pose === 'hurt' ? 1 : pose === 'atk0' ? -1 : 0
  p.poly([[3 + sx, y(22)], [14 + sx, y(22)], [14 + sx, y(32)], [8.5 + sx, y(39)], [3 + sx, y(32)]], G.m)
  p.poly([[4 + sx, y(23)], [13 + sx, y(23)], [13 + sx, y(31)], [8.5 + sx, y(37)], [4 + sx, y(31)]], C.m)
  p.poly([[4 + sx, y(23)], [8 + sx, y(23)], [8 + sx, y(36)], [4 + sx, y(31)]], C.d)
  p.rect(8 + sx, y(25), 2, 9, G.l); p.rect(5 + sx, y(28), 8, 2, G.l)
  p.set(13 + sx, y(22), G.l)
  p.outline(OUT)
  if (pose === 'hurt') hurtTint(p)
  return p
}

// ---------------------------------------------------------------- Arqueiro: capuz, capa curta, arco longo
export function ranger(pose: Pose, look: 'base' | 'azul' | 'verde' = 'base'): Pix {
  const C = CLOTH.ranger[look]
  const p = new Pix(32, 44)
  if (pose === 'down') return downPose(p, C.m, C.d, '#7a5232')
  const f = frame(pose)
  const { x, y } = f
  legs(p, f, '#5a4030', '#3d2b22')
  // gibão de couro e capa
  p.poly([[x(10), y(23)], [x(13), y(23)], [x(11), y(36)], [x(8), y(35)]], C.d) // capa atrás
  p.poly([[x(11), y(24)], [x(21), y(24)], [x(21), y(37)], [x(11), y(37)]], '#7a5232')
  p.poly([[x(11), y(24)], [x(14), y(24)], [x(14), y(37)], [x(11), y(37)]], '#5a3a20')
  p.hline(x(11), x(21), y(31), '#3d2b22'); p.set(x(16), y(31), G.m)
  p.line(x(12), y(24), x(20), y(31), '#3d2b22') // bandoleira
  // aljava nas costas
  p.rect(x(8), y(20), 3, 9, WD.m); p.set(x(8), y(19), '#e8e1ca'); p.set(x(10), y(18), '#e8e1ca'); p.set(x(9), y(19), '#c0473c')
  // capuz
  p.ellipse(x(16), y(18.5), 5.4, 5.8, C.m)
  p.poly([[x(11), y(18)], [x(14), y(11)], [x(16), y(13)]], C.m)
  face(p, f, 17, 20)
  p.poly([[x(11), y(15)], [x(21), y(15)], [x(21), y(17)], [x(11), y(18)]], C.m)
  p.ellipse(x(13), y(19), 2.2, 4, C.d, (px) => px <= x(13))
  p.ellipse(x(16), y(24), 5, 1.6, C.l) // gola da capa
  // arco e flecha
  const draw = pose === 'atk0' ? 3 : 0
  const bx = x(25) - (pose === 'atk1' ? -1 : 0)
  p.line(bx, y(12), bx + 2, y(20), WD.l); p.line(bx + 2, y(20), bx + 2, y(30), WD.l); p.line(bx + 2, y(30), bx, y(37), WD.l)
  p.line(bx + 1, y(12), bx + 3, y(20), WD.m); p.line(bx + 1, y(37), bx + 3, y(30), WD.m)
  p.line(bx, y(12), bx - draw, y(25), '#e8e1ca'); p.line(bx - draw, y(25), bx, y(37), '#e8e1ca')
  if (pose !== 'atk1') { p.line(bx - draw - 1, y(25), bx + 6, y(25), WD.l); p.set(bx + 7, y(25), ST.h); p.set(bx - draw - 2, y(24), '#c0473c'); p.set(bx - draw - 2, y(26), '#c0473c') }
  p.poly([[x(20), y(25)], [x(23), y(25)], [bx + 1, y(26)], [x(20), y(28)]], '#7a5232') // braço
  p.rect(bx, y(25), 2, 2, SK.m)
  p.outline(OUT)
  if (pose === 'hurt') hurtTint(p)
  return p
}

// ---------------------------------------------------------------- Clérigo: túnica clara, estola dourada, maça e símbolo de sino
export function cleric(pose: Pose, look: 'base' | 'azul' | 'verde' = 'base'): Pix {
  const C = CLOTH.cleric[look]
  const p = new Pix(32, 44)
  if (pose === 'down') return downPose(p, C.m, SK.m, G.m)
  const f = frame(pose)
  const { x, y } = f
  const sway = pose === 'walk0' ? -1 : pose === 'walk1' ? 1 : 0
  p.rect(x(11), 41 + f.ll, 3, 2, '#5a4030'); p.rect(x(17), 41 + f.rl, 3, 2, '#5a4030')
  p.poly([[x(11), y(24)], [x(21), y(24)], [x(23) + sway, 41], [x(9) + sway, 41]], C.m)
  p.poly([[x(11), y(24)], [x(14), y(24)], [x(12) + sway, 41], [x(9) + sway, 41]], C.d)
  p.hline(x(9) + sway, x(23) + sway, 40, G.m)
  // estola dourada
  p.line(x(14), y(24), x(14) + sway, 39, G.m); p.line(x(18), y(24), x(18) + sway, 39, G.m)
  p.rect(x(15), y(28), 2, 3, G.l) // sininho no peito
  p.set(x(15), y(31), G.d); p.set(x(16), y(31), G.d)
  p.hline(x(11), x(21), y(31), G.d)
  // cabelo curto e rosto
  p.ellipse(x(16), y(18), 5, 5.2, '#6a4a2a')
  face(p, f, 16.5, 19.5)
  p.poly([[x(11), y(16)], [x(21), y(14)], [x(21), y(17)], [x(12), y(19)]], '#6a4a2a')
  // capuz caído nos ombros
  p.ellipse(x(16), y(24.5), 6, 2, C.l)
  // maça
  let hand: [number, number] = [x(23), y(30)], head: [number, number] = [x(25), y(21)]
  if (pose === 'atk0') { hand = [x(22), y(24)]; head = [x(20), y(13)] }
  if (pose === 'atk1') { hand = [x(24), y(30)]; head = [x(30), y(35)] }
  p.poly([[x(20), y(25)], [x(23), y(26)], [hand[0] + 1, hand[1]], [hand[0] - 1, hand[1] + 2], [x(20), y(29)]], C.m)
  p.line(hand[0], hand[1], head[0], head[1], WD.m)
  p.ellipse(head[0], head[1], 2.6, 2.6, ST.l); p.set(head[0] - 1, head[1] - 1, ST.h); p.set(head[0] + 2, head[1], ST.d)
  p.rect(hand[0] - 1, hand[1], 2, 2, SK.m)
  // brilho de luz na mão livre
  p.ellipse(x(9), y(29), 2, 2, [255, 236, 160, 150])
  p.set(x(9), y(29), '#fff6c8')
  p.outline(OUT)
  if (pose === 'hurt') hurtTint(p)
  return p
}

// ---------------------------------------------------------------- Ivo, o sineiro (NPC da oficina): avental de couro e martelo
export function smith(frameN: number): Pix {
  const p = new Pix(32, 44)
  const bob = frameN ? 1 : 0
  const y = (v: number) => v + bob
  p.rect(12, 37, 3, 4, '#4a3a30'); p.rect(17, 37, 3, 4, '#4a3a30'); p.rect(12, 41, 3, 2, '#2b1e18'); p.rect(17, 41, 3, 2, '#2b1e18')
  p.poly([[10, y(24)], [22, y(24)], [22, 38], [10, 38]], '#5a6a7a')
  p.poly([[12, y(26)], [20, y(26)], [21, 39], [11, 39]], '#7a5232') // avental
  p.poly([[12, y(26)], [14, y(26)], [13, 39], [11, 39]], '#5a3a20')
  p.ellipse(10, y(26), 3, 2.6, '#5a6a7a'); p.ellipse(22, y(26), 3, 2.6, '#5a6a7a')
  p.ellipse(16, y(18), 5.2, 5.4, SK.m)
  p.ellipse(14, y(19), 2.6, 3.6, SK.d, (px) => px <= 13)
  p.set(17, y(18), '#2a1d3a'); p.set(19, y(18), '#2a1d3a')
  p.poly([[11, y(20)], [21, y(20)], [20, y(26)], [12, y(26)]], '#b8b0a0') // barba grisalha
  p.set(16, y(21), SK.d)
  p.poly([[11, y(15)], [21, y(14)], [21, y(16)], [11, y(17)]], '#8a8478') // cabelo ralo
  // martelo apoiado no ombro
  p.line(23, y(32), 26, y(16), WD.m); p.line(24, y(32), 27, y(16), WD.d)
  p.rect(23, y(13), 7, 4, ST.m); p.rect(23, y(13), 7, 1, ST.l)
  p.rect(22, y(30), 3, 3, SK.m)
  p.outline(OUT)
  return p
}

// ---------------------------------------------------------------- criaturas da Fundição
export function slag(pose: Pose): Pix {
  const p = new Pix(32, 36)
  if (pose === 'down') { p.ellipse(16, 31, 11, 3.6, '#3b3438'); p.ellipse(14, 30, 6, 2, '#ff7a2a'); p.outline(OUT); return p }
  const bob = pose === 'idle1' || pose === 'walk1' ? 1 : 0
  const lean = pose === 'atk1' ? -2 : pose === 'hurt' ? 1 : 0
  p.ellipse(16 + lean, 26 + bob, 10, 8, '#3b3438')
  p.ellipse(15 + lean, 18 + bob, 7, 6.5, '#4a4246')
  p.ellipse(12 + lean, 24 + bob, 4, 3, '#2a2428')
  for (const [cx, cy] of [[11, 26], [19, 22], [15, 30], [21, 28]]) { p.set(cx + lean, cy + bob, '#ff7a2a'); p.set(cx + lean + 1, cy + bob, '#ffc85a') }
  p.line(9 + lean, 21 + bob, 13 + lean, 33, '#ff7a2a'); p.line(20 + lean, 17 + bob, 23 + lean, 30, '#c84a1a')
  p.rect(11 + lean, 17 + bob, 2, 2, '#ffe08a'); p.rect(16 + lean, 17 + bob, 2, 2, '#ffe08a') // olhos de brasa
  if (pose === 'atk0' || pose === 'atk1') { p.ellipse(5 + lean, 22 + bob, 3, 2, '#ff7a2a'); p.set(4 + lean, 21 + bob, '#ffe08a') }
  p.ellipse(16, 33, 12, 2.4, '#2a2428')
  p.outline(OUT)
  if (pose === 'hurt') hurtTint(p)
  return p
}
export function sparkImp(pose: Pose): Pix {
  const p = new Pix(28, 34)
  if (pose === 'down') { p.ellipse(14, 30, 6, 2.4, BZ.d); p.set(12, 29, '#ff7a2a'); p.outline(OUT); return p }
  const fl = pose === 'idle1' || pose === 'walk1' ? -2 : 0
  const cy = 15 + fl
  // asas de chapa
  p.poly([[13, cy], [2, cy - 6], [5, cy + 3]], BZ.m); p.poly([[15, cy], [26, cy - 6], [23, cy + 3]], BZ.d)
  p.line(13, cy, 3, cy - 5, BZ.h)
  p.ellipse(14, cy + 2, 5, 5.5, BZ.m)
  p.ellipse(13, cy + 3, 3, 3.5, BZ.d, (px) => px < 13)
  p.set(12, cy + 1, '#ffe08a'); p.set(16, cy + 1, '#ffe08a')
  p.poly([[11, cy - 3], [12, cy - 7], [13, cy - 3]], BZ.l); p.poly([[15, cy - 3], [16, cy - 7], [17, cy - 3]], BZ.l)
  // faísca na cauda
  p.line(14, cy + 7, 16, cy + 11, BZ.d); p.ellipse(16.5, cy + 12, 1.8, 1.8, '#ff9a3c'); p.set(16, cy + 12, '#fff6c8')
  if (pose === 'atk0' || pose === 'atk1') { p.ellipse(4, cy + 2, 2.4, 2.4, '#ffc85a'); p.set(4, cy + 2, '#ffffff') }
  p.ellipse(14, 31, 4, 1.4, [0, 0, 0, 70])
  p.outline(OUT, false, 120)
  if (pose === 'hurt') hurtTint(p)
  return p
}
// O Sino Partido: um sino gigante rachado que anda sobre pernas de corrente
export function bellGolem(pose: Pose): Pix {
  const p = new Pix(44, 52)
  if (pose === 'down') {
    p.poly([[6, 44], [38, 42], [40, 50], [4, 50]], BZ.m); p.poly([[6, 44], [16, 44], [14, 50], [4, 50]], BZ.d)
    p.line(20, 43, 26, 50, '#1d1414'); p.outline(OUT); return p
  }
  const bob = pose === 'idle1' || pose === 'walk1' ? 1 : 0
  const tilt = pose === 'atk0' ? -2 : pose === 'atk1' ? 2 : 0
  const y = (v: number) => v + bob
  // pernas de corrente
  for (const lx of [15, 27]) for (let k = 0; k < 5; k++) p.ellipse(lx + (k % 2), 40 + k * 2, 1.6, 1.2, ST.d)
  // corpo de sino
  p.ellipse(22 + tilt / 2, y(12), 8, 6, BZ.m)
  p.poly([[14 + tilt, y(12)], [30 + tilt, y(12)], [36 + tilt, y(38)], [8 + tilt, y(38)]], BZ.m)
  p.poly([[14 + tilt, y(12)], [19 + tilt, y(12)], [15 + tilt, y(38)], [8 + tilt, y(38)]], BZ.d)
  p.line(27 + tilt, y(13), 33 + tilt, y(36), BZ.h)
  p.rect(7 + tilt, y(36), 31, 3, BZ.l); p.hline(7 + tilt, 37 + tilt, y(39), BZ.d)
  p.hline(12 + tilt, 32 + tilt, y(24), BZ.d); p.hline(12 + tilt, 32 + tilt, y(25), BZ.l)
  // a rachadura brilhando (o "olho" do chefe)
  p.line(24 + tilt, y(8), 21 + tilt, y(18), '#ff7a2a'); p.line(21 + tilt, y(18), 25 + tilt, y(28), '#ff7a2a'); p.line(25 + tilt, y(28), 22 + tilt, y(37), '#ffc85a')
  p.ellipse(22 + tilt, y(19), 2.6, 2.2, '#ffe08a')
  // alça e badalo
  p.rect(20 + tilt / 2, y(3), 4, 4, BZ.d); p.rect(21 + tilt / 2, y(4), 2, 2, '#1d1414')
  p.ellipse(22 + tilt * 2, y(41), 3, 3, ST.m)
  p.outline(OUT)
  if (pose === 'hurt') hurtTint(p)
  return p
}

// ---------------------------------------------------------------- Fundição: piso, placas que descarregam, alavanca, fornalha, avisos
const inDiamond = (x: number, y: number) => Math.abs(x + 0.5 - TW / 2) / (TW / 2) + Math.abs(y + 0.5 - TH / 2) / (TH / 2) <= 1
export function foundryTile(v: number): Pix {
  const p = new Pix(TW, TH)
  const base = ['#3a3230', '#3f3634', '#362e2c', '#433a37']
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const n = hash2(x >> 1, y, v + 31)
    p.set(x, y, n < 0.14 ? '#2a2422' : n > 0.9 ? '#504644' : base[v % base.length])
  }
  if (v % 3 === 2) { const x = 10 + (v * 5) % 12, y = 6 + (v * 3) % 5; p.set(x, y, '#ff7a2a'); p.set(x + 1, y, '#7a2a12') }
  for (let x = 0; x < TW; x++) for (let y = 0; y < TH; y++) if (inDiamond(x, y) && !inDiamond(x, y - 1)) p.set(x, y, '#5a504c')
  return p
}
// placa de fundição (casas 'f'): grade de bronze com sulcos — sempre visível, para o jogador saber o que pode acender
export function forgePlate(): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const inner = Math.abs(x + 0.5 - TW / 2) / (TW / 2 - 3) + Math.abs(y + 0.5 - TH / 2) / (TH / 2 - 2) <= 1
    if (!inner) { p.set(x, y, '#6e5230'); continue }
    p.set(x, y, (x + y * 2) % 6 < 1 ? '#2a1a12' : '#5a4430')
  }
  return p
}
// aviso: listras diagonais laranja e preto + borda grossa (forma legível sem depender só da cor)
export function forgeWarn(f: number): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const edge = !(Math.abs(x + 0.5 - TW / 2) / (TW / 2 - 3) + Math.abs(y + 0.5 - TH / 2) / (TH / 2 - 2) <= 1)
    const stripe = ((x + y * 2 + f * 2) >> 2) % 2 === 0
    p.set(x, y, edge ? [255, 200, 60, 255] : stripe ? [255, 110, 30, 190] : [40, 10, 0, 150])
  }
  // ponto de exclamação no centro
  p.rect(15, 3, 2, 8, '#fff6c8'); p.rect(15, 12, 2, 2, '#fff6c8')
  return p
}
// faixa segura: losango azul-claro com borda tracejada e um "✓"
export function forgeSafe(): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const edge = !(Math.abs(x + 0.5 - TW / 2) / (TW / 2 - 2) + Math.abs(y + 0.5 - TH / 2) / (TH / 2 - 1.5) <= 1)
    if (edge) { if ((x + y) % 4 < 2) p.set(x, y, [150, 235, 255, 255]) } else p.set(x, y, [60, 170, 220, 80])
  }
  p.line(11, 8, 14, 11, '#e8fbff'); p.line(14, 11, 20, 5, '#e8fbff'); p.line(11, 9, 14, 12, '#e8fbff'); p.line(14, 12, 20, 6, '#e8fbff')
  return p
}
export function forgeFire(f: number): Pix {
  const p = new Pix(TW, 34)
  const r = (k: number) => hash2(k, f, 77)
  for (let k = 0; k < 9; k++) {
    const cx = 6 + k * 2.5, h = 10 + r(k) * 14, base = 26 - Math.abs(cx - 16) * 0.35
    p.poly([[cx - 3, base], [cx + 3, base], [cx + (r(k + 9) - 0.5) * 3, base - h]], k % 3 ? '#ff7a2a' : '#ffc85a')
    p.poly([[cx - 1.4, base], [cx + 1.4, base], [cx, base - h * 0.5]], '#fff6c8')
  }
  return p
}
export function lever(fr: number): Pix {
  const p = new Pix(24, 34)
  p.poly([[3, 24], [12, 19], [21, 24], [12, 29]], '#4a4246'); p.poly([[3, 24], [12, 29], [12, 33], [3, 28]], '#2a2428'); p.poly([[12, 29], [21, 24], [21, 28], [12, 33]], '#3b3438')
  p.rect(10, 18, 4, 5, ST.d)
  if (fr === 0) { p.line(12, 20, 17, 5, ST.l); p.line(13, 20, 18, 5, ST.m); p.ellipse(18, 4, 2.6, 2.6, '#c0473c') }
  else { p.line(12, 20, 5, 9, ST.l); p.line(13, 20, 6, 9, ST.m); p.ellipse(5, 8, 2.6, 2.6, '#4fd06a') }
  p.outline(OUT)
  return p
}
export function furnace(): Pix {
  const p = new Pix(34, 50)
  p.poly([[2, 30], [17, 22], [32, 30], [17, 38]], '#4a3a36')
  p.poly([[2, 30], [17, 38], [17, 48], [2, 40]], '#3a2e2a'); p.poly([[17, 38], [32, 30], [32, 40], [17, 48]], '#2e2422')
  p.rect(6, 8, 22, 24, '#4a3a36'); p.rect(6, 8, 10, 24, '#3a2e2a')
  for (let yy = 10; yy < 32; yy += 5) p.hline(6, 27, yy, '#2a201e')
  p.ellipse(17, 24, 6, 5, '#1d1414'); p.ellipse(17, 25, 4.6, 3.4, '#ff7a2a'); p.ellipse(17, 26, 2.6, 1.8, '#ffe08a')
  p.rect(13, 2, 8, 7, '#5a4a46'); p.rect(13, 2, 3, 7, '#3a2e2a')
  p.outline(OUT)
  return p
}
// Selo de Vigília no chão (círculo dourado inscrito no losango)
export function sealTile(): Pix {
  const p = new Pix(TW, TH)
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
    if (!inDiamond(x, y)) continue
    const dx = (x + 0.5 - TW / 2) / (TW / 2 - 4), dy = (y + 0.5 - TH / 2) / (TH / 2 - 2)
    const d = Math.hypot(dx, dy)
    if (d > 0.82 && d < 1.0) p.set(x, y, [255, 224, 130, 230])
    else if (d <= 0.82) p.set(x, y, [255, 214, 120, 50])
  }
  p.set(16, 8, '#fff6c8'); p.set(15, 8, '#fff6c8'); p.set(16, 7, '#fff6c8'); p.set(16, 9, '#fff6c8')
  return p
}
// marca de provocação sobre a cabeça do inimigo (escudo vermelho com "!")
export function tauntMark(): Pix {
  const p = new Pix(12, 14)
  p.poly([[1, 1], [11, 1], [11, 7], [6, 13], [1, 7]], G.m)
  p.poly([[2, 2], [10, 2], [10, 7], [6, 11.5], [2, 7]], '#c0473c')
  p.rect(5, 3, 2, 4, '#fff6c8'); p.rect(5, 8, 2, 2, '#fff6c8')
  return p
}
// sino da vila refundido (fim do capítulo): bronze novo e fita azul
export function villageBellNew(base: Pix): Pix {
  const p = new Pix(base.w, base.h)
  p.blit(base, 0, 0)
  p.map((_x, _y, c) => (c[0] > 150 && c[1] > 100 && c[2] < 90 ? [Math.min(255, c[0] + 30), Math.min(255, c[1] + 40), Math.min(255, c[2] + 30), c[3]] : undefined))
  p.line(12, 20, 24, 20, '#4f86d0'); p.line(12, 21, 24, 21, '#2f56a0'); p.set(11, 22, '#4f86d0'); p.set(25, 22, '#4f86d0')
  for (const [x, y] of [[10, 24], [26, 27], [9, 31], [27, 33]]) p.set(x, y, '#fff6c8')
  return p
}

// ---------------------------------------------------------------- ícones das habilidades (24×24)
function bg(c1: string, c2: string) {
  const p = new Pix(24, 24)
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
    if ((x === 0 || x === 23) && (y === 0 || y === 23)) continue
    p.set(x, y, mix(c1, c2, y / 23))
  }
  return p
}
export function classIcon(kind: string): Pix {
  switch (kind) {
    case 'espadada': {
      const p = bg('#7a3a2a', '#3a1a12')
      p.line(5, 19, 18, 6, ST.h); p.line(6, 19, 19, 6, ST.l); p.line(6, 20, 19, 7, ST.m)
      p.line(4, 15, 9, 20, G.m); p.rect(3, 19, 3, 3, WD.m)
      return p
    }
    case 'erguer_escudo': {
      const p = bg('#2d4f7d', '#16273f')
      p.poly([[5, 4], [19, 4], [19, 13], [12, 21], [5, 13]], G.m)
      p.poly([[6.5, 5.5], [17.5, 5.5], [17.5, 12.5], [12, 19], [6.5, 12.5]], '#a8323e')
      p.rect(11, 7, 2, 10, G.l); p.rect(8, 10, 8, 2, G.l)
      return p
    }
    case 'provocar': {
      const p = bg('#8a2a2a', '#3a0f12')
      p.poly([[4, 8], [10, 8], [16, 3], [16, 21], [10, 16], [4, 16]], '#e8e1ca')
      p.poly([[4, 8], [10, 8], [10, 16], [4, 16]], '#c4bb9f')
      for (const r of [3, 6]) for (let a = -0.8; a <= 0.8; a += 0.2) p.set(16 + r * 0.9 + Math.cos(a) * r, 12 + Math.sin(a) * r * 1.4, '#ffd774')
      return p
    }
    case 'disparo': {
      const p = bg('#2f4a24', '#152210')
      p.line(4, 20, 19, 5, WD.l); p.line(5, 20, 20, 5, WD.m)
      p.poly([[17, 3], [21, 3], [21, 7]], ST.h)
      p.line(4, 17, 7, 20, '#c0473c'); p.line(3, 18, 6, 21, '#c0473c')
      return p
    }
    case 'tiro_perfurante': {
      const p = bg('#2a4a5a', '#0f1f28')
      p.hline(2, 21, 12, ST.l); p.hline(2, 21, 11, WD.l); p.poly([[19, 9], [23, 12], [19, 15]], ST.h)
      for (const cx of [8, 14]) { p.ellipse(cx, 12, 2.6, 4, '#5a7a80'); p.set(cx, 12, '#e8fbff') }
      p.line(2, 10, 4, 12, '#c0473c'); p.line(2, 14, 4, 12, '#c0473c')
      return p
    }
    case 'passo_agil': {
      const p = bg('#3a5a2a', '#182812')
      p.poly([[6, 16], [13, 16], [17, 12], [19, 14], [14, 19], [6, 19]], '#7a5232')
      for (const [y, l] of [[8, 8], [11, 11], [14, 6]]) p.hline(2, 2 + l, y, [220, 240, 200, 200])
      p.line(12, 6, 20, 6, '#e8ffd8'); p.poly([[19, 3], [23, 6], [19, 9]], '#e8ffd8')
      return p
    }
    case 'luz': {
      const p = bg('#8a7a3a', '#3a3012')
      p.ellipse(12, 12, 5, 5, '#ffe08a'); p.ellipse(12, 12, 3, 3, '#fff6c8')
      for (let a = 0; a < 8; a++) p.line(12 + Math.cos(a * Math.PI / 4) * 6, 12 + Math.sin(a * Math.PI / 4) * 6, 12 + Math.cos(a * Math.PI / 4) * 10, 12 + Math.sin(a * Math.PI / 4) * 10, '#ffd774')
      return p
    }
    case 'cura': {
      const p = bg('#2a6a4a', '#0f2a1e')
      p.rect(9, 4, 6, 16, '#e8fbf0'); p.rect(4, 9, 16, 6, '#e8fbf0')
      p.rect(10, 5, 4, 14, '#7fe0a8'); p.rect(5, 10, 14, 4, '#7fe0a8')
      return p
    }
    case 'selo': {
      const p = bg('#6a5a2a', '#2a2210')
      p.ellipse(12, 14, 9, 5, '#ffd774'); p.ellipse(12, 14, 7, 3.6, '#4a3a18')
      p.poly([[12, 3], [16, 8], [12, 13], [8, 8]], '#fff6c8'); p.poly([[12, 5], [14.5, 8], [12, 11], [9.5, 8]], '#ffd774')
      return p
    }
    case 'alavanca': {
      const p = bg('#5a3a2a', '#241410')
      p.rect(5, 16, 14, 5, '#4a4246'); p.line(12, 17, 18, 5, ST.l); p.line(13, 17, 19, 5, ST.m); p.ellipse(19, 4.5, 2.6, 2.6, '#4fd06a')
      p.line(3, 6, 8, 11, '#ff7a2a'); p.line(3, 11, 8, 6, '#ff7a2a')
      return p
    }
  }
  throw new Error('ícone desconhecido ' + kind)
}

// ---------------------------------------------------------------- itens novos (16×16)
export function item3(kind: string): Pix | null {
  const p = new Pix(16, 16)
  const sword = (blade: string, edge: string, guard: string, gem?: string) => {
    p.line(4, 13, 12, 3, blade); p.line(5, 13, 13, 3, edge); p.line(2, 10, 7, 15, guard); p.rect(2, 13, 2, 2, WD.m)
    if (gem) p.set(5, 12, gem)
  }
  const bow = (wood: string, dark: string, str: string, tip?: string) => {
    p.line(4, 2, 11, 4, wood); p.line(11, 4, 13, 9, wood); p.line(13, 9, 11, 13, wood); p.line(11, 13, 4, 14, wood)
    p.line(5, 3, 11, 5, dark); p.line(4, 2, 4, 14, str)
    if (tip) { p.set(4, 2, tip); p.set(4, 14, tip) }
  }
  const mace = (head: string, hl: string, shaft: string, spike?: string) => {
    p.line(3, 14, 10, 6, shaft); p.line(4, 14, 11, 6, WD.d)
    p.ellipse(11.5, 4.5, 3.4, 3.4, head); p.set(10.5, 3.5, hl)
    if (spike) for (const [x, y] of [[11, 0], [15, 4], [8, 2], [14, 7]]) p.set(x, y, spike)
  }
  switch (kind) {
    case 'espada_curta': sword(ST.l, ST.m, '#8a6a3a'); break
    case 'espada_longa': p.line(3, 14, 14, 1, ST.l); p.line(4, 14, 15, 1, ST.m); p.line(1, 11, 6, 16, G.d); break
    case 'espada_runica': sword('#9ad8ff', '#5a9ad0', '#e8e1ca', '#7cf0ff'); break
    case 'espada_sino': sword(BZ.l, BZ.m, G.m, '#ffe9a0'); break
    case 'espada_vigilia': sword('#3a3048', '#1d1726', G.m, '#e0a83e'); p.set(10, 5, '#ffd774'); break
    case 'arco_curto': bow(WD.l, WD.m, '#e8e1ca'); break
    case 'arco_longo': bow('#a8743e', WD.d, '#e8e1ca', '#4f7a3e'); break
    case 'arco_seda': bow('#c4bb9f', '#8f8670', '#ffffff', '#e8e8f0'); break
    case 'arco_sino': bow(BZ.l, BZ.d, '#e8e1ca', '#ffe9a0'); break
    case 'arco_vigilia': bow('#3a3048', '#1d1726', '#e0a83e', '#ffd774'); break
    case 'maca_bento': mace(ST.l, ST.h, WD.m); break
    case 'maca_ferro': mace(ST.m, ST.l, WD.m, ST.d); break
    case 'relicario_osso': mace('#e8e1ca', '#fbf7ea', '#8f8670'); p.set(11, 4, '#1d1424'); break
    case 'maca_sino': mace(BZ.l, BZ.h, WD.m); p.rect(10, 7, 3, 1, BZ.d); break
    case 'maca_vigilia': mace('#3a3048', '#e0a83e', '#1d1726', G.m); break
    case 'cajado_costela':
      p.line(3, 14, 11, 5, '#e8e1ca'); p.line(4, 14, 12, 5, '#c4bb9f')
      for (const yy of [7, 9, 11]) p.line(6 + (13 - yy) * 0.6, yy, 9 + (13 - yy) * 0.6, yy + 1, '#fbf7ea')
      p.ellipse(12.5, 3.5, 2.4, 2.4, '#7cf0ff'); p.set(12, 3, '#ffffff'); break
    case 'cota_malha':
      p.poly([[4, 3], [12, 3], [13, 14], [3, 14]], ST.m); for (let yy = 4; yy < 14; yy += 2) for (let xx = 4; xx < 13; xx += 2) p.set(xx + (yy % 4 ? 1 : 0), yy, ST.d)
      p.hline(4, 12, 3, ST.l); break
    case 'gibao_couro':
      p.poly([[4, 3], [12, 3], [13, 14], [3, 14]], '#7a5232'); p.poly([[4, 3], [6, 3], [5, 14], [3, 14]], '#5a3a20'); p.line(5, 4, 11, 10, '#3d2b22'); break
    case 'veste_clerigo':
      p.poly([[5, 2], [11, 2], [14, 14], [2, 14]], '#e8e1ca'); p.poly([[5, 2], [7, 2], [5, 14], [2, 14]], '#c4bb9f')
      p.line(7, 3, 6, 14, G.m); p.line(9, 3, 10, 14, G.m); p.set(8, 6, G.l); break
    case 'amuleto_tecelao':
      p.line(4, 1, 8, 6, '#c4bb9f'); p.line(12, 1, 8, 6, '#c4bb9f')
      p.ellipse(8, 10, 4.4, 4.4, '#e8e8f0'); for (const a of [0, 1, 2, 3]) p.line(8, 10, 8 + Math.cos(a * 0.8 + 0.3) * 4, 10 - Math.sin(a * 0.8 + 0.3) * 4, '#8f8ab8'); p.set(8, 10, '#5a3a8a'); break
    case 'broche_escolta':
      p.poly([[8, 2], [14, 8], [8, 14], [2, 8]], G.m); p.poly([[8, 4], [12, 8], [8, 12], [4, 8]], '#2f56a0')
      p.rect(7, 6, 2, 5, G.l); p.rect(5, 8, 6, 1, G.l); break
    case 'badalo_partido':
      p.line(4, 1, 8, 4, ST.d); p.line(12, 1, 8, 4, ST.d)
      p.poly([[5, 5], [11, 5], [13, 13], [3, 13]], BZ.m); p.poly([[5, 5], [7, 5], [5, 13], [3, 13]], BZ.d)
      p.line(9, 5, 7, 9, '#ff7a2a'); p.line(7, 9, 9, 13, '#ff7a2a'); p.ellipse(8, 14, 1.6, 1.4, ST.m); break
    case 'insignia_fundicao':
      p.ellipse(8, 8, 6, 6, BZ.m); p.ellipse(8, 8, 4.4, 4.4, '#2a2428')
      p.poly([[8, 4], [11, 8], [8, 12], [5, 8]], '#ff7a2a'); p.set(8, 8, '#ffe08a'); p.set(4, 4, BZ.h); break
    case 'bronze_partido':
      p.poly([[2, 9], [8, 3], [14, 6], [12, 13], [5, 14]], BZ.m); p.poly([[2, 9], [8, 3], [8, 6], [4, 11]], BZ.l); p.line(7, 8, 11, 12, BZ.d); break
    case 'brasa_viva':
      p.ellipse(8, 10, 5, 4, '#3b3438'); p.ellipse(8, 9.5, 3.4, 2.6, '#ff7a2a'); p.ellipse(8, 9, 1.8, 1.4, '#ffe08a')
      p.set(6, 4, '#ff9a3c'); p.set(10, 3, '#ffc85a'); p.set(8, 5, '#ff7a2a'); break
    default: return null
  }
  p.outline(OUT)
  return p
}
