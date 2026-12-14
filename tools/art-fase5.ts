// Fase 5: ícones das habilidades e armas do Assassino e do Necromante, das magias novas do Mago e do
// Arqueiro, e dos materiais do Bosque do Breu. Mesma grade dos ícones antigos (habilidade 24×24, item 16×16).
import { Pix, mix } from './pix.ts'
import { OUT } from './art-chars.ts'

const ST = { d: '#585d70', m: '#8f95a8', l: '#c6cbd8', h: '#eef1f7' }
const G = { d: '#9a6a24', m: '#e0a83e', l: '#ffd774' }
const BONE = { d: '#8f8670', m: '#c4bb9f', l: '#e8e1ca', h: '#fbf7ea' }
const SPECTRE = { d: '#1f6a4a', m: '#3fd08a', l: '#9affc8' }
const VIOLET = { d: '#3a1f5a', m: '#6a3aa0', l: '#a87ae0' }
const BLOOD = { d: '#5a0f18', m: '#a8202e', l: '#e0404a' }

function bg(c1: string, c2: string) {
  const p = new Pix(24, 24)
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
    if ((x === 0 || x === 23) && (y === 0 || y === 23)) continue
    p.set(x, y, mix(c1, c2, y / 23))
  }
  return p
}

export function spellIcon(kind: string): Pix {
  switch (kind) {
    case 'punhalada': {
      const p = bg('#5a1a22', '#1e0a0e')
      p.line(6, 18, 17, 7, ST.h); p.line(7, 18, 18, 7, ST.l); p.line(7, 19, 18, 8, ST.m)
      p.line(4, 15, 9, 20, '#3a3048'); p.rect(3, 19, 3, 3, '#2a1d2a')
      for (const [x, y] of [[18, 5], [20, 7], [19, 4]]) p.set(x, y, BLOOD.l)
      return p
    }
    case 'passo_sombrio': {
      const p = bg('#4a2a6a', '#160c22')
      for (let i = 0; i < 3; i++) p.ellipse(6 + i * 4, 14, 3, 6.5, mix('#8a6ab8', '#3a2a50', i / 3), )
      p.ellipse(17, 13, 4, 7.5, '#0c0612'); p.ellipse(17, 8, 3, 3, '#0c0612'); p.set(16, 8, BLOOD.l); p.set(18, 8, BLOOD.l)
      p.line(13, 20, 21, 20, VIOLET.l)
      return p
    }
    case 'marca_sombria': {
      const p = bg('#3a1220', '#12060a')
      p.ellipse(12, 12, 8, 8, BLOOD.d); p.ellipse(12, 12, 6.4, 6.4, '#1a0a10')
      p.line(12, 4, 12, 20, BLOOD.l); p.line(4, 12, 20, 12, BLOOD.l); p.ellipse(12, 12, 2, 2, '#ffd0d4')
      return p
    }
    case 'toque_espectral': {
      const p = bg('#123a2a', '#06140e')
      p.poly([[6, 20], [9, 9], [11, 9], [11, 4], [13, 4], [13, 9], [15, 5], [17, 6], [15, 11], [18, 9], [19, 11], [14, 20]], SPECTRE.m)
      p.poly([[8, 19], [10, 11], [14, 11], [13, 19]], SPECTRE.l)
      for (const [x, y] of [[4, 6], [20, 16], [6, 3]]) p.set(x, y, SPECTRE.l)
      return p
    }
    case 'erguer_servo': {
      const p = bg('#2a2a1a', '#0e0e08')
      p.ellipse(12, 8, 4.6, 4.4, BONE.l); p.rect(9, 11, 6, 3, BONE.m)
      p.rect(9, 7, 2, 2, '#1a1410'); p.rect(13, 7, 2, 2, '#1a1410'); p.set(10, 8, SPECTRE.l); p.set(14, 8, SPECTRE.l)
      for (const y of [15, 17, 19]) p.hline(8, 16, y, BONE.m)
      p.vline(12, 14, 21, BONE.l)
      p.hline(2, 21, 21, SPECTRE.d); p.hline(4, 19, 22, SPECTRE.m)
      return p
    }
    case 'maldicao': {
      const p = bg('#2a1240', '#0c0614')
      p.ellipse(12, 12, 9, 9, VIOLET.d); p.ellipse(12, 12, 7, 7, '#120a1c')
      p.poly([[12, 5], [14, 10], [19, 12], [14, 14], [12, 19], [10, 14], [5, 12], [10, 10]], VIOLET.l)
      p.ellipse(12, 12, 2, 2, SPECTRE.l)
      return p
    }
    case 'meteoro': {
      const p = bg('#5a2a12', '#1e0a04')
      for (let i = 0; i < 6; i++) p.line(3 + i, 3, 12 + i, 12, mix('#ffe08a', '#ff7a2a', i / 6), )
      p.ellipse(15, 15, 5, 5, '#6a3a24'); p.ellipse(14, 14, 3.6, 3.6, '#ff7a2a'); p.ellipse(13.5, 13.5, 2, 2, '#ffe08a')
      return p
    }
    case 'flecha_venenosa': {
      const p = bg('#2a4a1a', '#0e1a08')
      p.line(4, 20, 18, 6, '#94602f'); p.line(5, 20, 19, 6, '#6e4220')
      p.poly([[17, 3], [21, 3], [21, 7]], '#9aff6a')
      for (const [x, y] of [[9, 13], [12, 10], [15, 7]]) { p.set(x - 1, y - 1, '#4fd06a'); p.set(x + 1, y + 1, '#4fd06a') }
      p.line(4, 17, 7, 20, '#4fd06a'); p.line(3, 18, 6, 21, '#4fd06a')
      for (const [x, y] of [[19, 10], [20, 12], [18, 13]]) p.set(x, y, '#9aff6a')
      return p
    }
  }
  throw new Error('ícone desconhecido ' + kind)
}

export function item4(kind: string): Pix | null {
  const p = new Pix(16, 16)
  const dagger = (blade: string, edge: string, grip: string, gem?: string, twin = false) => {
    p.line(4, 12, 11, 5, blade); p.line(5, 12, 12, 5, edge); p.line(3, 10, 6, 13, grip); p.rect(2, 12, 2, 2, '#3a2a20')
    if (gem) p.set(4, 11, gem)
    if (twin) { p.line(11, 12, 4, 5, blade); p.line(12, 12, 5, 5, ST.d); p.rect(12, 12, 2, 2, '#3a2a20') }
  }
  const scepter = (shaft: string, head: string, eye: string, ring?: string) => {
    p.line(4, 15, 10, 5, shaft); p.line(5, 15, 11, 5, mix(shaft, '#000000', 0.35))
    p.ellipse(11.5, 4, 3.2, 3, head); p.set(10.5, 3.5, '#140c1c'); p.set(12.5, 3.5, '#140c1c'); p.set(10.5, 3.5, eye)
    if (ring) p.hline(8, 10, 8, ring)
  }
  switch (kind) {
    case 'adaga_curta': dagger(ST.l, ST.m, '#6e4220'); break
    case 'adagas_gemeas': dagger(ST.l, ST.m, '#3a3048', undefined, true); break
    case 'adaga_seda': dagger('#e8e8f0', '#b8b8c8', '#c4bb9f', '#7cf0ff'); break
    case 'adaga_sino': dagger('#e0b04a', '#b8812e', '#7a4f1c', '#ffe9a0'); break
    case 'adaga_vigilia': dagger('#3a3048', '#1d1726', BLOOD.m, '#ffd774'); p.set(9, 8, '#ffd774'); break
    case 'cetro_aprendiz': scepter('#6e4220', BONE.l, SPECTRE.m); break
    case 'cetro_ebano': scepter('#2a2030', BONE.m, SPECTRE.l, VIOLET.m); break
    case 'cetro_costela': scepter(BONE.m, BONE.h, SPECTRE.l, BONE.l); break
    case 'cetro_sino': scepter('#7a4f1c', '#e0b04a', '#ffe08a', '#b8812e'); break
    case 'cetro_vigilia': scepter('#1d1726', '#3a3048', '#ffd774', G.m); break
    default: return null
  }
  p.outline(OUT)
  return p
}
