// Mapas: salas de caça (8×8) e a Vila do Sino (10×10).
// Cada letra é uma casa; a linha é y (0 = fundo) e a coluna é x.
//   .  chão             ~  água (bloqueia; voadores passam)      =  ponte
//   B  sino (sólido)     T  árvore (sólido)                       L  tronco caído (baixo: voadores passam)
//   C  vagonete (baixo)  r  trilho (chão)                         P  pilar (sólido, bloqueia a visão)
//   R  entulho (baixo)   o  objeto sólido da vila                 g  portão da vila (chão; abre o quadro de caças)
//   t  trilha (chão)     ,  grama (chão)                         f  piso de fundição (chão; acende e descarrega)
//   K  alavanca (sólida)  F  fornalha (sólida)
// Bosque do Breu (fase 5):
//   Y  árvore do Breu (bloqueia a visão)   u  pilar em ruínas (bloqueia a visão)   k  pedra (sólida)
//   S  toco (baixo)   m  cogumelos luminosos (baixo)   h  espinheiro (baixo)   A  Coração do Breu (sólido)
//   ~  lama do charco (bloqueia; voadores passam)   =  pranchas sobre a lama
// Cemitério dos Esquecidos (fase 5, zona 2):
//   D  árvore morta (bloqueia a visão)   G  lápide alta / cruz (bloqueia a visão)   E  estátua de anjo (bloqueia a visão)
//   q  lápide baixa (baixo)   v  cova aberta (baixo; de onde os mortos saem)   n  velas (baixo)   b  banco da capela (baixo)
//   MM mausoléu (sólido, duas casas)   aa altar profanado (sólido, duas casas)   ~  vala do ossário (bloqueia; voadores passam)
// Minas de Cristal (fase 5, zona 3):
//   X  cristal alto (bloqueia a visão e o Feixe Prismático)   W  escora de madeira (idem)   O  rocha de minério (sólido)
//   x  cristal baixo (baixo)   V  vagonete (baixo)   l  lampião (baixo)   r  trilho (chão)   QQ geodo gigante (sólido, duas casas)
//   ~  fenda (na Fenda Prismática) ou lago subterrâneo (no Lago do Geodo): bloqueia; voadores passam   =  tábuas
// Pântano da Corrupção (fase 5, zona 4):
//   J  árvore morta (bloqueia a visão e a Golfada)   I  totem de crânios (idem)   N  pedra musgosa (sólido)
//   c  juncos (baixo)   p  cogumelos tóxicos (baixo)   d  tronco caído (baixo)   HH palafita em ruínas (sólido, duas casas)
//   ~  água parada ou poça tóxica: bloqueia; voadores passam   =  passarela de tábuas
// Montanhas do Inverno Eterno (fase 5, zona 5):
//   Z  pinheiro nevado (bloqueia a visão e a Nevasca)   U  pilar de gelo (idem)   e  rocha nevada (sólido)
//   s  monte de neve (baixo)   w  coluna quebrada (baixo)   y  braseiro (baixo)   ii portão em ruínas (sólido, duas casas)
//   ~  precipício da geleira: bloqueia; voadores passam   =  ponte de corda
// Deserto dos Reis Perdidos (fase 5, zona 6):
//   ^  obelisco (bloqueia a visão e o Julgamento Solar)   *  palmeira (idem)   !  estátua de chacal (idem)
//   #  rocha de arenito (sólido)   %  duna (baixo)   &  sarcófago (baixo)   +  jarros (baixo)   $ trono do Faraó (sólido, duas casas)
//   ~  água do oásis ou areia movediça da galeria: bloqueia; voadores passam   =  laje de pedra
import type { XY } from './rules.ts'
import type { Spawn } from './data.ts'
import type { MapDoc } from './mapdoc.ts'

export type BuiltinMapId = 'dunas' | 'oasis' | 'galeria' | 'camara' | 'cripta' | 'bosque' | 'mina' | 'ruinas' | 'fundicao' | 'vila' | 'trilha' | 'charco' | 'ninho' | 'coracao' | 'lapides' | 'capela' | 'ossario' | 'mausoleu' | 'veios' | 'fenda' | 'geodo' | 'colosso' | 'brejo' | 'mangue' | 'fossa' | 'covil' | 'passo' | 'fortim' | 'geleira' | 'pico'
// mapas criados no editor de mundo têm ids próprios (texto); os do jogo continuam na lista acima
export type MapId = BuiltinMapId | (string & {})
export type Tile = 'floor' | 'water' | 'bridge' | 'solid' | 'low' | 'pillar'

// objeto do cenário. Os campos opcionais vêm do editor de mundo: posição livre (x, y fracionários), camada, escala,
// rotação (graus), opacidade, espelhado, altura acima do chão (dy, px), ajuste de profundidade e âncora
export interface Prop {
  kind: string; x: number; y: number; frame?: number; z?: XY
  id?: string; layer?: string; scale?: number; rot?: number; alpha?: number; flip?: boolean; dy?: number; depth?: number; anchor?: 'center' | 'top'
}
// luzes presas nas paredes do fundo (L = parede da esquerda, R = da direita; `at` em casas a partir do canto)
export interface Light { wall: 'L' | 'R'; at: number; kind: 'torch' | 'lamp' | 'blue' }
export interface Glow { x: number; y: number; color: number; r: number; dy?: number }
export type Ambient = 'breu' | 'charco' | 'ninho' | 'coracao' | 'lapides' | 'capela' | 'ossario' | 'mausoleu' | 'veios' | 'fenda' | 'geodo' | 'colosso' | 'brejo' | 'mangue' | 'fossa' | 'covil' | 'passo' | 'fortim' | 'geleira' | 'pico' | 'dunas' | 'oasis' | 'galeria' | 'camara'
export interface MapDef {
  id: MapId
  n: number
  rows: string[]
  theme: 'cripta' | 'bosque' | 'mina' | 'ruinas' | 'fundicao' | 'vila' | 'breu' | 'cemiterio' | 'cristal' | 'pantano' | 'inverno' | 'deserto'
  ambient?: Ambient // partículas e luz da região (folhas, vaga-lumes, névoa…)
  hero: XY // onde o herói do anfitrião começa
  ally: XY // vaga da companheira (ou do primeiro convidado)
  allies: XY[] // vagas do grupo, até quatro (anfitrião, Lia ou convidados)
  goal?: XY[] // casas do objetivo do capítulo (chegar até elas)
  enemyZone: XY[] // casas onde inimigos podem surgir
  props: Prop[] // objetos desenhados por cima do chão (árvores, vagonetes, pilares…)
  lights: Light[]
  glows?: Glow[]
  // editor de mundo (opcionais: os mapas do código continuam iguais)
  name?: string
  kind?: 'arena' | 'explore' // sala de caça (tabuleiro 8×8) ou mapa para andar (como a vila)
  npcs?: Npc[]
  spots?: Spot[]
  portals?: Portal[]
  entries?: Entry[]
  spawns?: Spawn[] // encontro montado no editor (substitui os spawns da região)
  doc?: MapDoc // documento editável de onde este mapa foi compilado (cenário, luzes, efeitos)
}

export const TILE: Record<string, Tile> = {
  '.': 'floor', ',': 'floor', t: 'floor', r: 'floor', g: 'floor',
  Y: 'pillar', u: 'pillar', k: 'solid', S: 'low', m: 'low', h: 'low', A: 'solid',
  D: 'pillar', G: 'pillar', E: 'pillar', q: 'low', v: 'low', n: 'low', b: 'low', M: 'solid', a: 'solid',
  X: 'pillar', W: 'pillar', O: 'solid', x: 'low', V: 'low', l: 'low', Q: 'solid',
  J: 'pillar', I: 'pillar', N: 'solid', c: 'low', p: 'low', d: 'low', H: 'solid',
  Z: 'pillar', U: 'pillar', e: 'solid', s: 'low', w: 'low', y: 'low', i: 'solid',
  '^': 'pillar', '*': 'pillar', '!': 'pillar', '#': 'solid', '%': 'low', '&': 'low', '+': 'low', $: 'solid',
  '~': 'water', '=': 'bridge', B: 'solid', T: 'solid', o: 'solid', P: 'pillar', L: 'low', C: 'low', R: 'low', f: 'floor', K: 'solid', F: 'solid',
}

function zone(rows: string[], ys: number[]): XY[] {
  const out: XY[] = []
  for (const y of ys) for (let x = 0; x < rows[y].length; x++) if ((TILE[rows[y][x]] ?? 'floor') === 'floor') out.push([x, y])
  return out
}
function propsOf(rows: string[], map: Record<string, string>): Prop[] {
  const out: Prop[] = []
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (map[ch]) out.push({ kind: map[ch], x, y, frame: (x * 3 + y * 5) % 2 }) }))
  return out
}

// Cemitério dos Esquecidos: Campo das Lápides (11–13), Capela Profanada (13–16), Ossário (16–19), Mausoléu (20)
// lápides altas e estátuas ficam no fundo e nas laterais (não escondem quem está atrás delas no meio do tabuleiro)
const LAPIDES_ROWS = [
  'D.G.t.GD',
  '....t.q.',
  '.G..t...',
  'q...t.G.',
  '..q.tt..',
  '.q...q.q',
  'v...t...',
  'n..t.t.n',
]
const CAPELA_ROWS = [
  'E.naan.E',
  '........',
  '.b.bb.b.',
  '........',
  '.E....E.',
  '..b..b..',
  '........',
  'n......n',
]
const OSSARIO_ROWS = [
  'D.q..G.D',
  '..v.....',
  '......q.',
  '~~=~~~=~',
  '........',
  '.G..q...',
  '.v....v.',
  'n..t.t.n',
]
const MAUSOLEU_ROWS = [
  'D.nMMn.D',
  '........',
  '.v....v.',
  '...q....',
  '.G....G.',
  '........',
  '.v......',
  'n..t.t.n',
]
const CEM_PROPS = { D: 'cem_tree', G: 'cem_grave_tall', E: 'cem_statue', q: 'cem_grave', v: 'cem_open_grave', n: 'cem_candles', b: 'cem_pew' }
function cemProps(rows: string[]): Prop[] {
  const out = propsOf(rows, CEM_PROPS).map((p) => ({ ...p, frame: (p.x * 5 + p.y * 3) % (p.kind === 'cem_grave' ? 4 : p.kind === 'cem_grave_tall' || p.kind === 'cem_tree' ? 3 : 2) }))
  // mausoléu e altar ocupam duas casas: um objeto só, na casa da direita
  rows.forEach((row, y) => {
    const m = row.indexOf('MM'); if (m >= 0) out.push({ kind: 'cem_mausoleum', x: m + 1, y, z: [m + 1, y], frame: 0 })
    const a = row.indexOf('aa'); if (a >= 0) out.push({ kind: 'cem_altar', x: a + 1, y, z: [a + 1, y], frame: 0 })
  })
  return out
}
// chamas das velas (âmbar) e brilho frio das covas e do mausoléu
const cemGlows = (rows: string[]): Glow[] => {
  const out: Glow[] = []
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === 'n') out.push({ x, y, color: 0xffb04a, r: 20, dy: -8 })
    if (ch === 'v') out.push({ x, y, color: 0x6ad8b0, r: 14, dy: -2 })
  }))
  rows.forEach((row, y) => { const m = row.indexOf('MM'); if (m >= 0) out.push({ x: m + 0.5, y, color: 0x6ad8b0, r: 36, dy: -30 }); const a = row.indexOf('aa'); if (a >= 0) out.push({ x: a + 0.5, y, color: 0xc04060, r: 30, dy: -14 }) })
  return out
}
const cemiterio = (id: MapId, rows: string[], ambient: Ambient, enemyRows: number[], hero: XY = [3, 7]): MapDef => ({
  id, n: 8, rows, theme: 'cemiterio', ambient, hero, ally: [4, 6], allies: [hero, [4, 6], [2, 6], [5, 7]],
  enemyZone: zone(rows, enemyRows), props: cemProps(rows), lights: [], glows: cemGlows(rows),
})

// Minas de Cristal: Galeria dos Veios (21–24), Fenda Prismática (24–27), Lago do Geodo (27–29), Câmara do Colosso (30)
const VEIOS_ROWS = [
  'W.X.r.XW',
  '..x.r...',
  '.O..r.x.',
  '....rV..',
  '.x..r..X',
  '..W.r...',
  'l...r..x',
  '..x....l',
]
const FENDA_ROWS = [
  'X..x...X',
  '..x..W..',
  '.O....x.',
  '........',
  '~~=~~=~~',
  '.x....X.',
  '.....W..',
  'l......l',
]
const GEODO_ROWS = [
  '~~~.X..W',
  '~~=..x..',
  '~~...O..',
  '~=..x...',
  '....X..x',
  '.x......',
  '.W....X.',
  'l......l',
]
const COLOSSO_ROWS = [
  'W.lQQl.W',
  '........',
  '.X....X.',
  '....x...',
  '..X.....',
  '.....X..',
  '.x....x.',
  'l......l',
]
const CRI_PROPS = { X: 'cri_crystal_tall', W: 'cri_beam', O: 'cri_ore', x: 'cri_crystal', V: 'cri_cart', l: 'cri_lamp' }
function criProps(rows: string[]): Prop[] {
  const out = propsOf(rows, CRI_PROPS).map((p) => ({ ...p, frame: (p.x * 5 + p.y * 3) % (p.kind === 'cri_crystal' || p.kind === 'cri_crystal_tall' ? 3 : 2) }))
  rows.forEach((row, y) => { const q = row.indexOf('QQ'); if (q >= 0) out.push({ kind: 'cri_geode', x: q + 1, y, z: [q + 1, y], frame: 0 }) })
  return out
}
// cristais acendem em azul e lilás; lampiões em âmbar; o geodo do Colosso brilha forte
const criGlows = (rows: string[]): Glow[] => {
  const out: Glow[] = []
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === 'X') out.push({ x, y, color: (x + y) % 2 ? 0x6ad0ff : 0xb08aff, r: 30, dy: -22 })
    if (ch === 'x') out.push({ x, y, color: (x + y) % 2 ? 0x6ad0ff : 0xb08aff, r: 16, dy: -6 })
    if (ch === 'l') out.push({ x, y, color: 0xffb04a, r: 22, dy: -10 })
    if (ch === '~') out.push({ x, y, color: 0x4a7aff, r: 13, dy: 2 }) // a fenda e o lago brilham lá do fundo
  }))
  rows.forEach((row, y) => { const q = row.indexOf('QQ'); if (q >= 0) out.push({ x: q + 0.5, y, color: 0x7ae0ff, r: 44, dy: -26 }) })
  return out
}
const cristal = (id: MapId, rows: string[], ambient: Ambient, enemyRows: number[], hero: XY = [3, 7]): MapDef => ({
  id, n: 8, rows, theme: 'cristal', ambient, hero, ally: [4, 6], allies: [hero, [4, 6], [2, 6], [5, 7]],
  enemyZone: zone(rows, enemyRows), props: criProps(rows), lights: [], glows: criGlows(rows),
})

// Pântano da Corrupção: Brejo das Febres (31–34), Mangue Afogado (34–37), Fossa Pestilenta (37–39), Covil da Hidra (40)
const BREJO_ROWS = [
  'J..~~.cJ',
  '..c~~...',
  '.N..=..p',
  '....~~..',
  'c..d....',
  '.J....c.',
  '.p....J.',
  '.......d',
]
const MANGUE_ROWS = [
  '..J..c..',
  '...c.J..',
  '.N.....p',
  '~~=~~~=~',
  '.~=~~~=~',
  '...c...J',
  '.J......',
  'p......c',
]
const FOSSA_ROWS = [
  'I..p..~~',
  '..~...~~',
  '.~~.J...',
  '....~..N',
  '.p.....I',
  '..J.c...',
  '.....p..',
  'c......d',
]
const COVIL_ROWS = [
  'J.~HH~.J',
  '..~..~..',
  '........',
  '.J..c..I',
  '....~...',
  '.c....J.',
  '.J......',
  'p......c',
]
const PAN_PROPS = { J: 'pan_tree', I: 'pan_totem', N: 'pan_rock', c: 'pan_reeds', p: 'pan_shrooms', d: 'pan_log' }
function panProps(rows: string[]): Prop[] {
  const out = propsOf(rows, PAN_PROPS).map((p) => ({ ...p, frame: (p.x * 5 + p.y * 3) % (p.kind === 'pan_tree' ? 3 : 2) }))
  rows.forEach((row, y) => { const q = row.indexOf('HH'); if (q >= 0) out.push({ kind: 'pan_hut', x: q + 1, y, z: [q + 1, y], frame: 0 }) })
  return out
}
// poças e cogumelos acendem em verde doente; os totens em roxo; a palafita do covil tem uma lanterna
const panGlows = (rows: string[], toxic: boolean): Glow[] => {
  const out: Glow[] = []
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '~') out.push({ x, y, color: toxic ? 0x8aff3a : 0x5aa83a, r: toxic ? 16 : 11, dy: 2 })
    if (ch === 'p') out.push({ x, y, color: 0xa8ff5a, r: 14, dy: -4 })
    if (ch === 'I') out.push({ x, y, color: 0xb06aff, r: 22, dy: -24 })
  }))
  rows.forEach((row, y) => { const q = row.indexOf('HH'); if (q >= 0) out.push({ x: q + 0.5, y, color: 0xffb04a, r: 30, dy: -30 }) })
  return out
}
const pantano = (id: MapId, rows: string[], ambient: Ambient, enemyRows: number[], toxic = false, hero: XY = [3, 7]): MapDef => ({
  id, n: 8, rows, theme: 'pantano', ambient, hero, ally: [4, 6], allies: [hero, [4, 6], [2, 6], [5, 7]],
  enemyZone: zone(rows, enemyRows), props: panProps(rows), lights: [], glows: panGlows(rows, toxic),
})

// Montanhas do Inverno Eterno: Passo da Nevasca (41–44), Fortim Soterrado (44–47), Geleira Partida (47–49), Ninho do Wyrm (50)
const PASSO_ROWS = [
  'Z......Z',
  '........',
  '..e.....',
  '.s...U..',
  '....s...',
  '.Z....e.',
  '.s....Z.',
  's......s',
]
const FORTIM_ROWS = [
  'w......w',
  '........',
  '..y..y..',
  '..w..w..',
  '.U....U.',
  '...ee...',
  '.w....w.',
  'y......y',
]
const GELEIRA_ROWS = [
  'Z......Z',
  '........',
  '.e......',
  '~~=~~=~~',
  '.~=~~=~.',
  '.s..U...',
  '.Z.....s',
  '........',
]
const PICO_ROWS = [
  'U..ii..U',
  '........',
  '........',
  '.Z....s.',
  '....U...',
  '.s....Z.',
  '.U......',
  'e......s',
]
const INV_PROPS = { Z: 'inv_pine', U: 'inv_pillar', e: 'inv_rock', s: 'inv_drift', w: 'inv_column', y: 'inv_brazier' }
function invProps(rows: string[]): Prop[] {
  const out = propsOf(rows, INV_PROPS).map((p) => ({ ...p, frame: (p.x * 5 + p.y * 3) % (p.kind === 'inv_pine' ? 3 : 2) }))
  rows.forEach((row, y) => { const q = row.indexOf('ii'); if (q >= 0) out.push({ kind: 'inv_gate', x: q + 1, y, z: [q + 1, y], frame: 0 }) })
  return out
}
// pilares de gelo acendem em ciano; braseiros em laranja (o único calor da montanha); o precipício brilha azul lá embaixo
const invGlows = (rows: string[]): Glow[] => {
  const out: Glow[] = []
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === 'U') out.push({ x, y, color: 0x8ae8ff, r: 26, dy: -24 })
    if (ch === 'y') out.push({ x, y, color: 0xff9a3a, r: 24, dy: -8 })
    if (ch === '~') out.push({ x, y, color: 0x4a8aff, r: 12, dy: 2 })
  }))
  rows.forEach((row, y) => { const q = row.indexOf('ii'); if (q >= 0) out.push({ x: q + 0.5, y, color: 0x9ad8ff, r: 40, dy: -30 }) })
  return out
}
const inverno = (id: MapId, rows: string[], ambient: Ambient, enemyRows: number[], hero: XY = [3, 7]): MapDef => ({
  id, n: 8, rows, theme: 'inverno', ambient, hero, ally: [4, 6], allies: [hero, [4, 6], [2, 6], [5, 7]],
  enemyZone: zone(rows, enemyRows), props: invProps(rows), lights: [], glows: invGlows(rows),
})

// Deserto dos Reis Perdidos: Dunas Escaldantes (51–54), Oásis Seco (54–57), Galeria das Tumbas (57–59), Câmara do Faraó (60)
const DUNAS_ROWS = [
  '*......*',
  '........',
  '..%..#..',
  '........',
  '.#..%...',
  '....*.%.',
  '.%......',
  '+......%',
]
const OASIS_ROWS = [
  '*..##..*',
  '........',
  '..*~~...',
  '..~~~~%.',
  '..~~~~..',
  '...~~*..',
  '.+......',
  '*......+',
]
const GALERIA_ROWS = [
  '!..&&..!',
  '........',
  '.+....+.',
  '~~=~~=~~',
  '.~=~~=~~',
  '.&..!..&',
  '.!......',
  '........',
]
const CAMARA_ROWS = [
  '^..$$..^',
  '........',
  '.&....&.',
  '...^....',
  '........',
  '.^....^.',
  '........',
  '+......+',
]
const DES_PROPS = { '^': 'des_obelisk', '*': 'des_palm', '!': 'des_statue', '#': 'des_rock', '%': 'des_dune', '&': 'des_sarcophagus', '+': 'des_jars' }
function desProps(rows: string[]): Prop[] {
  const out = propsOf(rows, DES_PROPS).map((p) => ({ ...p, frame: (p.x * 5 + p.y * 3) % (p.kind === 'des_palm' ? 3 : 2) }))
  rows.forEach((row, y) => { const q = row.indexOf('$'); if (q >= 0) out.push({ kind: 'des_throne', x: q + 1, y, z: [q + 1, y], frame: 0 }) })
  return out
}
// obeliscos com a ponta dourada ao sol; jarros e sarcófagos sem brilho; o oásis reflete o céu e a areia movediça brilha âmbar
const desGlows = (rows: string[], quicksand: boolean): Glow[] => {
  const out: Glow[] = []
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '^') out.push({ x, y, color: 0xffd27a, r: 22, dy: -40 })
    if (ch === '~') out.push({ x, y, color: quicksand ? 0xd89a3a : 0x3ac8c0, r: 12, dy: 2 })
  }))
  rows.forEach((row, y) => { const q = row.indexOf('$'); if (q >= 0) out.push({ x: q + 0.5, y, color: 0xb07aff, r: 40, dy: -30 }) })
  return out
}
const deserto = (id: MapId, rows: string[], ambient: Ambient, enemyRows: number[], hero: XY = [3, 7]): MapDef => ({
  id, n: 8, rows, theme: 'deserto', ambient, hero, ally: [4, 6], allies: [hero, [4, 6], [2, 6], [5, 7]],
  enemyZone: zone(rows, enemyRows), props: desProps(rows), lights: [], glows: desGlows(rows, ambient === 'galeria'),
})

const CRIPTA_ROWS = [
  'B.......',
  '........',
  '........',
  '........',
  '~~~~=~~~',
  '........',
  '........',
  '........',
]
const BOSQUE_ROWS = [
  'T.....,T',
  '..T.....',
  ',.....T.',
  '.LLLLLL.',
  '........',
  '.T....T,',
  ',.......',
  'T......,',
]
// Bosque do Breu: Trilha das Raízes (2–4), Charco dos Vaga-lumes (4–7), Ninho de Espinhos (7–9), Coração do Breu (10)
const TRILHA_ROWS = [
  'Y..t..kY',
  '.m.t....',
  '..Stt.u.',
  'Y...t...',
  '.h..tt.S',
  '...u.t..',
  '.k...t.m',
  'm....t.S',
]
const CHARCO_ROWS = [
  'Y..m...Y',
  '..,..k..',
  '~~~=~~~.',
  '........',
  '.S..~~=~',
  '..m.~~..',
  '.......S',
  'm.......',
]
const NINHO_ROWS = [
  'Yh..u..Y',
  '......hh',
  'k.......',
  '.u..hh..',
  '......u.',
  'hh.u....',
  '.....h..',
  'm......S',
]
const CORACAO_ROWS = [
  'Y.mAAm.Y',
  '.......k',
  '.u....u.',
  '........',
  '.S....S.',
  '........',
  '.m....m.',
  'S......m',
]
const BREU_PROPS = { Y: 'breu_tree', u: 'breu_ruin', k: 'breu_rock', S: 'breu_stump', m: 'breu_mush', h: 'breu_thorn' }
function breuProps(rows: string[]): Prop[] {
  const out = propsOf(rows, BREU_PROPS).map((p) => ({ ...p, frame: (p.x * 5 + p.y * 3) % (p.kind === 'breu_tree' ? 4 : p.kind === 'breu_mush' ? 3 : 2) }))
  // o Coração ocupa duas casas: um só objeto, desenhado na da direita (fica à frente da da esquerda)
  rows.forEach((row, y) => { const x = row.indexOf('AA'); if (x >= 0) out.push({ kind: 'breu_heart', x: x + 1, y, z: [x + 1, y], frame: 0 }) })
  return out
}
// brilho dos cogumelos e do Coração
const breuGlows = (rows: string[]): Glow[] => {
  const out: Glow[] = []
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === 'm') out.push({ x, y, color: (x + y) % 3 === 2 ? 0x3fd08a : 0x9a6ad8, r: 18, dy: -6 }) }))
  rows.forEach((row, y) => { const x = row.indexOf('AA'); if (x >= 0) out.push({ x: x + 0.5, y, color: 0xa87ae0, r: 40, dy: -34 }) })
  return out
}
const breu = (id: MapId, rows: string[], ambient: Ambient, enemyRows: number[], hero: XY = [3, 7]): MapDef => ({
  id, n: 8, rows, theme: 'breu', ambient, hero, ally: [4, 6], allies: [hero, [4, 6], [2, 6], [5, 7]],
  enemyZone: zone(rows, enemyRows), props: breuProps(rows), lights: [], glows: breuGlows(rows),
})

const MINA_ROWS = [
  '...r....',
  '..Cr.C..',
  '...r....',
  '..Cr.C..',
  '..Cr.C..',
  '...r....',
  '..Cr.C..',
  '...r....',
]
const RUINAS_ROWS = [
  '........',
  '.P....P.',
  '........',
  '...PP...',
  '........',
  '.P....R.',
  '........',
  '........',
]
const FUNDICAO_ROWS = [
  'F.ffff.F',
  '.ffffff.',
  'K.ffff.K',
  '..f..f..',
  'ffffffff',
  '.f.ff.f.',
  '........',
  '........',
]
const VILA_ROWS = [
  'ooo,,,gg,,',
  'ooo,,,t.oo',
  ',o,..,t..o',
  'o,..o.t.,,',
  ',,......,,',
  ',,......,,',
  ',,o....,,,',
  ',,,....o,,',
  'o,,,,,,,,o',
  ',,,,,,,,,,',
]

export const MAPS: Record<MapId, MapDef> = {
  cripta: {
    id: 'cripta', n: 8, rows: CRIPTA_ROWS, theme: 'cripta', hero: [3, 7], ally: [4, 5], allies: [[3, 7], [4, 5], [2, 6], [5, 6]], goal: [[1, 0], [0, 1]],
    enemyZone: zone(CRIPTA_ROWS, [0, 1, 2, 3]),
    props: [],
    lights: [{ wall: 'L', at: 4.5, kind: 'torch' }, { wall: 'R', at: 4.5, kind: 'torch' }],
  },
  bosque: {
    id: 'bosque', n: 8, rows: BOSQUE_ROWS, theme: 'bosque', hero: [3, 7], ally: [4, 6], allies: [[3, 7], [4, 6], [2, 6], [5, 7]], goal: [[5, 0]],
    enemyZone: zone(BOSQUE_ROWS, [0, 1, 2]),
    props: propsOf(BOSQUE_ROWS, { T: 'tree', L: 'log' }).map((p) => (p.kind === 'log' ? { ...p, frame: p.x === 1 ? 1 : p.x === 6 ? 2 : p.x === 3 ? 3 : 0 } : p)),
    lights: [],
  },
  mina: {
    id: 'mina', n: 8, rows: MINA_ROWS, theme: 'mina', hero: [3, 7], ally: [4, 6], allies: [[3, 7], [4, 6], [4, 7], [2, 7]],
    enemyZone: zone(MINA_ROWS, [0, 1, 2]),
    props: propsOf(MINA_ROWS, { C: 'cart' }),
    lights: [{ wall: 'R', at: 1.5, kind: 'lamp' }, { wall: 'R', at: 5.5, kind: 'lamp' }, { wall: 'L', at: 3.5, kind: 'lamp' }],
  },
  ruinas: {
    id: 'ruinas', n: 8, rows: RUINAS_ROWS, theme: 'ruinas', hero: [3, 7], ally: [4, 6], allies: [[3, 7], [4, 6], [2, 6], [5, 7]],
    enemyZone: zone(RUINAS_ROWS, [0, 1, 2]),
    props: propsOf(RUINAS_ROWS, { P: 'pillar', R: 'rubble' }),
    lights: [{ wall: 'L', at: 2.5, kind: 'blue' }, { wall: 'R', at: 4.5, kind: 'blue' }],
  },
  fundicao: {
    id: 'fundicao', n: 8, rows: FUNDICAO_ROWS, theme: 'fundicao', hero: [3, 7], ally: [4, 6], allies: [[3, 7], [4, 6], [2, 6], [5, 7]],
    enemyZone: zone(FUNDICAO_ROWS, [0, 1, 2]),
    props: propsOf(FUNDICAO_ROWS, { K: 'lever', F: 'furnace' }),
    lights: [{ wall: 'L', at: 2.5, kind: 'torch' }, { wall: 'R', at: 2.5, kind: 'torch' }],
    glows: [{ x: 0, y: 0, color: 0xff7a2a, r: 26, dy: -10 }, { x: 7, y: 0, color: 0xff7a2a, r: 26, dy: -10 }],
  },
  trilha: breu('trilha', TRILHA_ROWS, 'breu', [0, 1, 2], [5, 7]),
  charco: breu('charco', CHARCO_ROWS, 'charco', [0, 1], [3, 7]),
  ninho: breu('ninho', NINHO_ROWS, 'ninho', [0, 1, 2], [3, 7]),
  coracao: breu('coracao', CORACAO_ROWS, 'coracao', [1, 2], [3, 7]),
  lapides: cemiterio('lapides', LAPIDES_ROWS, 'lapides', [0, 1, 2]),
  capela: cemiterio('capela', CAPELA_ROWS, 'capela', [0, 1, 2]),
  ossario: cemiterio('ossario', OSSARIO_ROWS, 'ossario', [0, 1, 2]),
  mausoleu: cemiterio('mausoleu', MAUSOLEU_ROWS, 'mausoleu', [1, 2]),
  veios: cristal('veios', VEIOS_ROWS, 'veios', [0, 1, 2]),
  fenda: cristal('fenda', FENDA_ROWS, 'fenda', [0, 1, 2]),
  geodo: cristal('geodo', GEODO_ROWS, 'geodo', [0, 1, 2]),
  colosso: cristal('colosso', COLOSSO_ROWS, 'colosso', [1, 2]),
  brejo: pantano('brejo', BREJO_ROWS, 'brejo', [0, 1, 2]),
  mangue: pantano('mangue', MANGUE_ROWS, 'mangue', [0, 1, 2]),
  fossa: pantano('fossa', FOSSA_ROWS, 'fossa', [0, 1, 2], true),
  covil: pantano('covil', COVIL_ROWS, 'covil', [1, 2]),
  passo: inverno('passo', PASSO_ROWS, 'passo', [0, 1, 2]),
  fortim: inverno('fortim', FORTIM_ROWS, 'fortim', [0, 1, 2]),
  geleira: inverno('geleira', GELEIRA_ROWS, 'geleira', [0, 1, 2]),
  pico: inverno('pico', PICO_ROWS, 'pico', [1, 2]),
  dunas: deserto('dunas', DUNAS_ROWS, 'dunas', [0, 1, 2]),
  oasis: deserto('oasis', OASIS_ROWS, 'oasis', [0, 1, 2]),
  galeria: deserto('galeria', GALERIA_ROWS, 'galeria', [0, 1, 2]),
  camara: deserto('camara', CAMARA_ROWS, 'camara', [1, 2]),
  vila: {
    id: 'vila', n: 10, rows: VILA_ROWS, theme: 'vila', hero: [4, 4], ally: [4, 4], allies: [[4, 4]],
    enemyZone: [],
    props: [
      { kind: 'workshop', x: 0, y: 0, z: [2, 1] },
      { kind: 'forge', x: 1, y: 2 },
      { kind: 'anvil', x: 0, y: 3 },
      { kind: 'village_bell', x: 4, y: 3 },
      { kind: 'stall', x: 8, y: 1, z: [8, 1] }, // z na casa do balcão: a Odete (8,2) fica à frente do toldo
      { kind: 'crates', x: 9, y: 2 },
      { kind: 'well', x: 2, y: 6 },
      { kind: 'barrels', x: 7, y: 7 },
      { kind: 'tree', x: 0, y: 8, frame: 2 },
      { kind: 'tree', x: 9, y: 8, frame: 3 },
    ],
    lights: [],
    glows: [
      { x: 8.5, y: 1.6, color: 0xffc04a, r: 26, dy: -26 },
      { x: 1, y: 2, color: 0xff7a2a, r: 24, dy: -6 },
      { x: 1.5, y: 1.9, color: 0xff9a3c, r: 22, dy: -10 },
    ],
  },
}

export const tileAt = (m: MapDef, x: number, y: number): Tile | null =>
  x < 0 || y < 0 || x >= m.n || y >= m.n ? null : TILE[m.rows[y][x]] ?? 'floor'
export const charAt = (m: MapDef, x: number, y: number) => m.rows[y]?.[x] ?? ' '

// pode terminar o movimento aqui
export const standable = (m: MapDef, x: number, y: number) => { const t = tileAt(m, x, y); return t === 'floor' || t === 'bridge' }
// pode atravessar (voadores passam por cima de água e de obstáculos baixos)
export const passable = (m: MapDef, x: number, y: number, fly = false) => {
  const t = tileAt(m, x, y)
  if (t === 'floor' || t === 'bridge') return true
  return fly && (t === 'water' || t === 'low')
}
export const blocksSight = (m: MapDef, x: number, y: number) => tileAt(m, x, y) === 'pillar'
export const isWater = (m: MapDef, x: number, y: number) => tileAt(m, x, y) === 'water'

// linha de visão entre centros de casas: nenhuma casa intermediária pode ter um pilar.
// Quando a linha passa exatamente por um canto, as duas casas vizinhas contam (conservador).
export function lineOfSight(m: MapDef, ax: number, ay: number, bx: number, by: number): boolean {
  if (ax === bx && ay === by) return true
  const dx = bx - ax, dy = by - ay
  const nx = Math.abs(dx), ny = Math.abs(dy)
  const sx = Math.sign(dx), sy = Math.sign(dy)
  let x = ax, y = ay
  for (let ix = 0, iy = 0; ix < nx || iy < ny;) {
    const t = (0.5 + ix) / nx - (0.5 + iy) / ny
    if (nx && (!ny || t < -1e-9)) { x += sx; ix++ }
    else if (ny && (!nx || t > 1e-9)) { y += sy; iy++ }
    else {
      // canto exato: confere as duas casas laterais
      if (blocksSight(m, x + sx, y) || blocksSight(m, x, y + sy)) return false
      x += sx; y += sy; ix++; iy++
    }
    if ((x !== bx || y !== by) && blocksSight(m, x, y)) return false
  }
  return true
}

// casas por onde uma investida em linha reta passaria (para antes de obstáculos e da borda)
export function lineCells(m: MapDef, x: number, y: number, dx: number, dy: number, max: number): XY[] {
  const out: XY[] = []
  for (let k = 1; k <= max; k++) {
    const cx = x + dx * k, cy = y + dy * k
    if (!standable(m, cx, cy)) break
    out.push([cx, cy])
  }
  return out
}

// ------------------------------------------------------------ vila: NPCs e pontos de interesse
export type NpcId = 'mercador' | 'batedora' | 'lia' | 'ivo'
// função do NPC: loja (Banca), caçadas (quadro), lia (conversa e contratação), oficina (receitas) ou conversa (fala própria)
export type NpcRole = 'mercador' | 'batedora' | 'lia' | 'ivo' | 'conversa'
// stand: casa onde o herói para para falar (de frente, sem esconder o NPC); tap: casas extras que contam como tocar nele
// patrol: casas por onde o NPC caminha devagar (só os que não têm função de loja, oficina ou capítulo)
export interface Npc { id: NpcId | (string & {}); name: string; sprite: string; x: number; y: number; facing: 1 | -1; stand: XY; tap?: XY[]; role?: NpcRole; dialog?: string; patrol?: XY[] }
export const NPCS: Npc[] = [
  // a Odete fica na frente do balcão (casa 8,2) e é desenhada à frente do toldo (ver o z da banca no mapa)
  { id: 'mercador', name: 'Odete, a mercadora', sprite: 'merchant', x: 8, y: 2, facing: -1, stand: [7, 2], tap: [[8, 1], [9, 1], [9, 2]], role: 'mercador' },
  { id: 'batedora', name: 'Vesna, a batedora', sprite: 'scout', x: 5, y: 1, facing: -1, stand: [4, 1], role: 'batedora' },
  // Lia espera na praça, ao lado de onde o herói chega
  { id: 'lia', name: 'Lia', sprite: 'warrior', x: 3, y: 4, facing: 1, stand: [4, 4], role: 'lia' },
  // Ivo, o sineiro, cuida da forja da oficina
  { id: 'ivo', name: 'Ivo, o sineiro', sprite: 'smith', x: 2, y: 2, facing: -1, stand: [3, 2], tap: [[1, 2], [0, 3]], role: 'ivo' },
]
export const VILA_SPAWN: XY = [4, 4] // ao lado do sino da vila
export const VILA_RETURN: XY = [6, 1] // logo depois do portão, a dois passos da banca
export const GATE_CELLS: XY[] = [[6, 0], [7, 0]]
// ponto de interesse (área de interação, azul no editor): mostra um texto ou abre a banca, a oficina ou as caçadas
export interface Spot { id: string; name: string; cells: XY[]; text: string; action?: 'texto' | 'loja' | 'oficina' | 'cacadas' }
// portal (roxo no editor): leva ao quadro de caçadas ou a outro mapa de andar, numa entrada dele
export interface Portal { id: string; name: string; cells: XY[]; to: 'cacadas' | 'mapa'; map?: string; entry?: string }
// ponto de entrada/saída (onde o herói aparece ao chegar): 'spawn' (início) e 'retorno' (volta da caçada) na vila
export interface Entry { id: string; name: string; x: number; y: number }
export const SPOTS: Spot[] = [
  { id: 'oficina', action: 'oficina', name: 'Oficina de sinos', cells: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]], text: 'A forja ainda está quente. Os sinos que protegem a vila saem daqui, fundidos com o bronze resgatado da cripta.' },
  { id: 'sino', name: 'Sino da vila', cells: [[4, 3]], text: 'O sino da praça só toca quando alguém volta da caça. Hoje ele está em silêncio.' },
  { id: 'poco', name: 'Poço', cells: [[2, 6]], text: 'A água é fria e limpa. Alguém deixou um balde pela metade.' },
  { id: 'banca', action: 'loja', name: 'Banca da Odete', cells: [[8, 1], [9, 1], [9, 2]], text: '' },
]
MAPS.vila.name = 'Vila do Sino'
MAPS.vila.kind = 'explore'
MAPS.vila.npcs = NPCS
MAPS.vila.spots = SPOTS
MAPS.vila.portals = [{ id: 'portao', name: 'Portão da vila', cells: GATE_CELLS, to: 'cacadas' }]
MAPS.vila.entries = [{ id: 'spawn', name: 'Ao lado do sino', x: VILA_SPAWN[0], y: VILA_SPAWN[1] }, { id: 'retorno', name: 'Depois do portão', x: VILA_RETURN[0], y: VILA_RETURN[1] }]

// ------------------------------------------------------------ Fundição: pisos que descarregam e alavancas
// Os pisos 'f' acendem uma rodada antes da descarga, alternando o fundo (onde fica o chefe) e a faixa do meio.
// Cada alavanca abre uma faixa segura: a metade do lado dela fica fora da descarga daquele ciclo.
export interface Lever { x: number; y: number; side: 'L' | 'R' }
export function forgeCells(m: MapDef): XY[] {
  const out: XY[] = []
  m.rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === 'f') out.push([x, y]) }))
  return out
}
export const forgeSet = (m: MapDef, set: 0 | 1): XY[] => forgeCells(m).filter(([, y]) => (set === 0 ? y <= 2 : y >= 3))
export function leversOf(m: MapDef): Lever[] {
  const out: Lever[] = []
  m.rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === 'K') out.push({ x, y, side: x < m.n / 2 ? 'L' : 'R' }) }))
  return out
}
// metade que a alavanca protege
export const leverCovers = (m: MapDef, l: Lever, [x]: XY) => (l.side === 'L' ? x < m.n / 2 : x >= m.n / 2)
