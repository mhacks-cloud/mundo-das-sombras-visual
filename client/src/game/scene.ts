// Tabuleiro isométrico em PixiJS: cenário de cada região e da vila, peças, destaques e animações.
import { Application, Assets, Container, Sprite, Texture, Rectangle, Graphics, TextureStyle } from 'pixi.js'
import { TW, TH, WALL_H, originOf, sceneW, sceneH, depthOf } from '../../../shared/layout.ts'
import { MAPS, type MapId, type MapDef } from '../../../shared/maps.ts'
import { docOf, ANIMATED_TILES, FLAT_LAYERS, type MapObject, type MapLight, type MapEffect, type MapDoc } from '../../../shared/mapdoc.ts'
import { SPELLS, type Element } from '../../../shared/data.ts'
import type { Battle, Ev, Unit, XY } from '../../../shared/rules.ts'

TextureStyle.defaultOptions.scaleMode = 'nearest'

// entrada do manifesto central (client/public/assets/manifest.json). Os campos opcionais vêm dos sprites recortados
// das referências: grade de quadros, escala no mundo, direção natural, animações por nome, sombra, caixa de toque e
// pontos de efeito (mão, cabeça, peito) — trocar o PNG não mexe em nenhuma regra de combate.
export interface Meta {
  file: string; fw: number; fh: number; frames: number; ax: number; ay: number; names?: string[]; x?: number; y?: number
  cols?: number; scale?: number; facing?: 1 | -1; anims?: Record<string, number[]>; legacy?: Record<string, number>; fps?: Record<string, number>
  shadow?: { w: number; h: number }; hit?: { w: number; h: number }; points?: Record<string, [number, number]>; height?: number
  blend?: 'add'; temporary?: boolean; category?: string; looks?: Record<string, string>
}
type Pose = 'idle0' | 'idle1' | 'walk0' | 'walk1' | 'atk0' | 'atk1' | 'hurt' | 'down'

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
// partícula de ambiente: folha caindo, vaga-lume, esporo ou fagulha do Coração
// cfg: efeito ambiental configurado no editor de mundo (cor, velocidade e opacidade próprias)
interface MoteCfg { color?: number; speed: number; opacity: number }
interface Mote { s: Container; kind: 'leaf' | 'fly' | 'spore' | 'fog' | 'soul' | 'glint' | 'dust' | 'snow' | 'sand' | 'rain' | 'ember'; vx: number; vy: number; life: number; age: number; ph: number; cfg?: MoteCfg }
// efeito do editor → partícula da cena
const EFFECT_MOTE: Record<MapEffect['type'], Mote['kind']> = {
  neblina: 'fog', chuva: 'rain', neve: 'snow', vagalumes: 'fly', folhas: 'leaf', brasas: 'ember', magia: 'glint', areia: 'sand', poeira: 'dust', esporos: 'spore', almas: 'soul',
}
// asset importado no editor (PNG transparente servido pelo servidor)
export interface CustomAsset { name: string; label: string; file: string; fw: number; fh: number; frames: number; ax: number; ay: number; scale?: number; category: string }
// editor de mundo: eventos de ponteiro já em coordenadas da cena
export interface EditorInput {
  down(p: { x: number; y: number }, e: { button: number; shift: boolean; ctrl: boolean; alt: boolean }): void
  move(p: { x: number; y: number }, e: { buttons: number; shift: boolean }): void
  up(p: { x: number; y: number }, e: { button: number; shift: boolean }): void
  wheel(e: WheelEvent): void
}
const easeOut = (t: number) => 1 - (1 - t) * (1 - t)
// cor de cada elemento (efeitos ficam separados do sprite: trocar a arte não muda a regra)
export const ELEMENT_COLOR: Record<Element, number> = {
  fisico: 0xffffff, arcano: 0xb27cff, fogo: 0xff7a2a, gelo: 0x8fe6ff, raio: 0xc8ecff, luz: 0xffe08a, sombra: 0xe0404a, veneno: 0x8fe05a, espectral: 0x5bffb0,
}
// paleta de cada classe para os círculos de conjuração
const CLASS_COLOR: Record<string, number> = { mago: 0xb27cff, paladino: 0xffd774, arqueiro: 0x9ad85a, clerigo: 0xfff2c0, assassino: 0xe0404a, necromante: 0x5bffb0 }
const ALLY_SHEETS = new Set(['mage', 'mage_guest', 'mage_verde', 'warrior', 'merchant', 'scout', 'smith',
  ...['paladin', 'ranger', 'cleric'].flatMap((c) => [c, c + '_azul', c + '_verde'])])

// geometria para um tabuleiro n x n. h: altura visual de cada casa (editor de mundo), em degraus de LIFT px
export const LIFT = 6
const geo = (n: number, h?: number[][]) => {
  const o = originOf(n)
  const raised = !!h?.some((r) => r.some((v) => v > 0))
  const lift = (gx: number, gy: number) => (raised ? (h![Math.round(gy)]?.[Math.round(gx)] ?? 0) * LIFT : 0)
  const flat = (gx: number, gy: number) => ({ x: o.x + ((gx - gy) * TW) / 2, y: o.y + ((gx + gy) * TH) / 2 })
  const top = (gx: number, gy: number) => { const t = flat(gx, gy); t.y -= lift(gx, gy); return t }
  const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < n && y < n
  return {
    n, o, top, lift, raised, inside,
    center: (gx: number, gy: number) => { const t = top(gx, gy); return { x: t.x, y: t.y + TH / 2 } },
    toCell: (x: number, y: number) => {
      if (raised) {
        // casas altas cobrem as de trás: testa da frente para o fundo
        for (let s = 2 * n - 2; s >= 0; s--)
          for (let gx = Math.min(n - 1, s); gx >= 0 && s - gx < n; gx--) {
            const gy = s - gx, t = top(gx, gy)
            if (Math.abs(x - t.x) / (TW / 2) + Math.abs(y - (t.y + TH / 2)) / (TH / 2) <= 1) return { x: gx, y: gy }
          }
      }
      const dx = (x - o.x) / (TW / 2), dy = (y - o.y) / (TH / 2)
      return { x: Math.floor((dx + dy) / 2), y: Math.floor((dy - dx) / 2) }
    },
    // posição livre (fração de casa) sob um ponto da cena, no chão
    toPos: (x: number, y: number) => {
      const dx = (x - o.x) / (TW / 2), dy = (y - o.y - TH / 2) / (TH / 2)
      return { x: (dx + dy) / 2, y: (dy - dx) / 2 }
    },
  }
}
type Geo = ReturnType<typeof geo>

class UnitView {
  c = new Container()
  base: Sprite
  body: Sprite
  bar = new Graphics()
  shield: Sprite
  ice: Sprite
  web: Sprite
  taunt: Sprite
  pips = new Graphics()
  status = new Graphics()
  pose: 'idle' | 'walk' | 'atk0' | 'atk1' | 'hurt' | 'down' = 'idle'
  action: { anim: string; from: number; to: number; start: number } | null = null
  downAt = 0
  shadow = new Graphics()
  k = 1 // escala do sprite no mundo
  phase = Math.random() * 1000
  facing: 1 | -1 = 1
  natural: 1 | -1
  dead = false
  height: number
  u: Unit
  scene: Scene
  constructor(scene: Scene, u: Unit, sheetOverride?: string) {
    this.scene = scene
    this.u = u
    const sheet = sheetOverride ?? (u.sprite === 'mage' && u.owner && u.owner !== scene.hostId ? 'mage_guest' : u.sprite)
    const meta = scene.meta[sheet] ?? scene.meta.skeleton
    this.natural = meta.facing ?? (ALLY_SHEETS.has(sheet) ? 1 : -1)
    this.base = scene.sprite(u.team === 'ally' ? 'base_blue' : 'base_red')
    this.body = scene.sprite(scene.meta[sheet] ? sheet : 'skeleton')
    this.body.label = scene.meta[sheet] ? sheet : 'skeleton'
    this.k = meta.scale ?? 1
    this.height = meta.height ?? meta.ay
    // sombra suave no chão, do tamanho do corpo (o anel de time fica por cima)
    const sw = meta.shadow?.w ?? 16, sh = meta.shadow?.h ?? 5
    this.shadow.ellipse(0, 1, sw / 2, sh / 2).fill({ color: 0x05020a, alpha: 0.38 }).ellipse(0, 1, sw / 3, sh / 3).fill({ color: 0x05020a, alpha: 0.22 })
    // elite: anel dourado no chão (forma além da cor: o anel é duplo)
    if (u.elite) this.shadow.ellipse(0, 1, sw / 2 + 3, sh / 2 + 2).stroke({ color: 0xe0a83e, width: 1, alpha: 0.9 }).ellipse(0, 1, sw / 2 + 5, sh / 2 + 3).stroke({ color: 0xe0a83e, width: 1, alpha: 0.4 })
    this.shield = scene.sprite('shield')
    this.ice = scene.sprite('ice_block')
    this.web = scene.sprite('web')
    this.taunt = scene.sprite('taunt')
    this.taunt.visible = false
    this.shield.visible = false
    this.ice.visible = false
    this.web.visible = false
    this.c.addChild(this.shadow, this.base, this.web, this.body, this.ice, this.shield, this.bar, this.taunt, this.pips, this.status)
    this.body.y = meta.anims ? 1 : 3
    this.ice.y = 4
    this.shield.y = 5
    this.web.y = 1
  }
  // poses antigas (atk0, atk1, hurt, down) continuam valendo; nas folhas novas cada uma toca um trecho da animação
  setPose(p: Pose) {
    const m = this.scene.meta[this.body.label]
    if (!m.anims) { this.body.texture = this.scene.frame(this.body.label, p); return }
    const now = performance.now()
    if (p === 'atk0') this.play('atk', 0, 1, now)
    else if (p === 'atk1') this.play('atk', 1, 99, now)
    else if (p === 'hurt') this.play('hurt', 0, 99, now)
    else if (p === 'down') { this.downAt = now; this.action = null }
    else this.body.texture = this.scene.frame(this.body.label, p)
  }
  // trecho [from, to] de uma animação, tocado uma vez a partir de agora
  play(anim: string, from: number, to: number, now = performance.now()) {
    const m = this.scene.meta[this.body.label]
    if (!m.anims?.[anim]) return
    this.action = { anim, from, to: Math.min(to, m.anims[anim].length - 1), start: now }
  }
  cast() { this.play('cast', 0, 99) }
  place(x: number, y: number) {
    this.c.position.set(x, y)
    this.c.zIndex = depthOf(y, this.u.team === 'ally' ? 'ally' : 'enemy')
  }
  cell(gx: number, gy: number) { const p = this.scene.g.center(gx, gy); this.place(p.x, p.y) }
  face(dir: 1 | -1) { this.facing = dir; this.body.scale.set(dir * this.natural * this.k, this.k) }
  sync(u: Unit) {
    this.u = u
    this.face(u.facing)
    this.shield.visible = u.shield > 0 && u.hp > 0
    this.ice.visible = u.frozen && u.hp > 0
    this.web.visible = ((u.webbed ?? 0) > 0 || !!u.slowed) && u.hp > 0
    this.drawBar()
    this.drawTaunt()
    if (u.hp <= 0 && !this.dead) { this.dead = true; this.pose = 'down'; this.setPose('down'); this.base.alpha = 0.25; this.shadow.alpha = 0.5; this.web.visible = false }
    if (u.hp > 0 && this.dead) { this.dead = false; this.pose = 'idle'; this.base.alpha = 1; this.shadow.alpha = 1; this.c.alpha = 1 }
  }
  drawBar() {
    const u = this.u
    this.bar.clear()
    if (u.hp <= 0 || u.hp >= u.hpMax) return
    const w = u.boss ? 20 : 14, y = -Math.round(this.height) - 2
    this.bar.rect(-w / 2 - 1, y - 1, w + 2, 4).fill(0x140c1c)
    this.bar.rect(-w / 2, y, w, 2).fill(0x3a1a22)
    this.bar.rect(-w / 2, y, Math.max(1, Math.round((w * u.hp) / u.hpMax)), 2).fill(u.team === 'ally' ? 0x5fb0ff : 0xe2404e)
  }
  // provocado: escudo vermelho sobre a cabeça e um ponto por turno restante
  // estados (marca, maldição, veneno, evasão): ícones pequenos ao lado da barra de vida
  drawStatus() {
    const u = this.u
    this.status.clear()
    if (u.hp <= 0) return
    const y = -Math.round(this.height) - 1
    let x = (u.boss ? 10 : 7) + 3
    const icon = (draw: (g: Graphics, x: number) => void) => { draw(this.status, x); x += 6 }
    if (u.marked) icon((g, ix) => g.poly([ix, y - 3, ix + 3, y, ix, y + 3, ix - 3, y]).fill(0x140c1c).poly([ix, y - 2, ix + 2, y, ix, y + 2, ix - 2, y]).fill(0xff4d5e))
    if (u.cursed) icon((g, ix) => g.circle(ix, y, 3).fill(0x140c1c).circle(ix, y, 2).fill(0xa87ae0))
    if (u.poison) icon((g, ix) => g.circle(ix, y + 0.5, 2.6).fill(0x140c1c).circle(ix, y + 0.5, 1.8).fill(0x8fe05a).rect(ix - 0.5, y - 3, 1, 2).fill(0x8fe05a))
    if (u.evade) icon((g, ix) => g.poly([ix - 3, y + 2, ix, y - 3, ix + 3, y + 2]).fill(0x140c1c).poly([ix - 2, y + 1, ix, y - 2, ix + 2, y + 1]).fill(0xc8d8ff))
  }
  drawTaunt() {
    this.drawStatus()
    const t = this.u.hp > 0 ? this.u.taunt : null
    this.taunt.visible = !!t
    this.pips.clear()
    if (!t) return
    const top = -Math.round(this.height) - 7
    this.taunt.position.set(0, top)
    for (let i = 0; i < t.turns; i++) this.pips.rect(-t.turns * 2 + i * 4, top + 2, 3, 3).fill(0x140c1c).rect(-t.turns * 2 + i * 4 + 0.5, top + 2.5, 2, 2).fill(0xff6a5a)
  }
  tick(now: number) {
    const name = this.body.label
    const m = this.scene.meta[name]
    if (m.anims) {
      const fps = m.fps ?? {}
      if (this.dead) {
        // derrota: toca a queda uma vez e fica no último quadro
        const d = m.anims.down
        const i = Math.min(d.length - 1, Math.floor((now - this.downAt) / (1000 / (fps.down ?? 8))))
        this.body.texture = this.scene.tex[name][d[Math.max(0, i)]]
        return
      }
      const a = this.action
      if (a) {
        const list = m.anims[a.anim]
        const i = a.from + Math.floor((now - a.start) / (1000 / (fps[a.anim] ?? 10)))
        if (i <= a.to) { this.body.texture = this.scene.tex[name][list[i]]; return }
        // ataque: segura o último quadro do golpe até a cena mandar voltar ao descanso
        if (a.anim === 'atk' && a.to < list.length - 1 && this.pose !== 'idle') { this.body.texture = this.scene.tex[name][list[a.to]]; return }
        this.action = null
      }
      this.body.texture = this.scene.clip(name, this.pose === 'walk' ? 'walk' : 'idle', now + this.phase)
      return
    }
    if (this.dead) return
    const fly = this.body.label === 'bat' || this.body.label === 'spark_imp'
    if (this.pose === 'idle') this.setPose(Math.floor((now + this.phase) / (fly ? 180 : 520)) % 2 ? 'idle1' : 'idle0')
    else if (this.pose === 'walk') this.setPose(Math.floor(now / 110) % 2 ? 'walk1' : 'walk0')
  }
}

// figurantes da vila (herói passeando e NPCs)
export class Actor {
  c = new Container()
  body: Sprite
  base: Sprite | null = null
  marker: Sprite | null = null
  sheet: string
  x = 0
  y = 0
  walking = false
  phase = Math.random() * 1000
  scene: Scene
  natural: 1 | -1 = 1
  k = 1
  top = 44
  constructor(scene: Scene, sheet: string, withBase: boolean, marker: boolean) {
    this.scene = scene
    this.sheet = sheet
    const m = scene.meta[sheet]
    this.natural = m.facing ?? 1
    this.k = m.scale ?? 1
    this.top = Math.round(m.height ?? 44)
    if (m.anims) { const sh = new Graphics().ellipse(0, 1, (m.shadow?.w ?? 16) / 2, (m.shadow?.h ?? 5) / 2).fill({ color: 0x05020a, alpha: 0.35 }); this.c.addChild(sh) }
    if (withBase) { this.base = scene.sprite('base_blue'); this.c.addChild(this.base) }
    this.body = scene.sprite(sheet)
    this.body.y = m.anims ? 1 : 3
    this.c.addChild(this.body)
    if (marker) { this.marker = scene.sprite('marker'); this.marker.y = -this.top; this.c.addChild(this.marker) }
  }
  at(x: number, y: number) { this.x = x; this.y = y; const p = this.scene.g.center(x, y); this.place(p.x, p.y) }
  place(px: number, py: number) { this.c.position.set(px, py); this.c.zIndex = depthOf(py, 'actor') }
  face(d: 1 | -1) { this.body.scale.set(d * this.natural * this.k, this.k) }
  tick(now: number) {
    const m = this.scene.meta[this.sheet]
    if (m.anims) {
      this.body.texture = this.scene.clip(this.sheet, this.walking ? 'walk' : 'idle', now + this.phase)
      if (this.marker) this.marker.y = -this.top - 2 + Math.round(Math.sin(now / 260) * 1.5)
      return
    }
    const names = m.names ?? []
    const walk = this.walking && names.includes('walk0')
    this.body.texture = this.scene.frame(this.sheet, walk ? (Math.floor(now / 110) % 2 ? 'walk1' : 'walk0') : Math.floor((now + this.phase) / 520) % 2 ? 'idle1' : 'idle0')
    if (this.marker) this.marker.y = -this.top - 2 + Math.round(Math.sin(now / 260) * 1.5)
  }
}

export interface Highlights { range?: XY[]; aoe?: XY[]; path?: XY[]; move?: XY | null; reach?: XY[]; cursor?: XY | null; ally?: XY[] }

export class Scene {
  app = new Application()
  root = new Container()
  floor = new Container()
  hl = new Container()
  danger = new Container()
  ground = new Container() // selos, pisos acesos, faixa segura e objetivo da região
  marks = new Container()
  beacon = new Container()
  beaconMarker: Sprite | null = null
  beaconY = 0
  units = new Container()
  fx = new Container()
  ambient = new Container() // partículas da região (folhas, vaga-lumes, esporos), acima das peças
  front = new Container() // primeiro plano: folhagem e luz da região, na frente de tudo
  // editor de mundo: grade/colisão sob as peças e marcadores por cima de tudo; câmera própria (zoom e arraste)
  edUnder = new Container()
  edOver = new Container()
  editor: EditorInput | null = null
  view = { zoom: 1, x: 0, y: 0 }
  hidden = new Set<string>() // camadas ocultas no editor
  objViews = new Map<string, Container>() // objeto/luz do mapa → o que foi desenhado (seleção no editor)
  custom = new Set<string>()
  motes: Mote[] = []
  mudTiles: Sprite[] = []
  lakeTiles: Sprite[] = []
  swampTiles: [Sprite, string][] = []
  meta: Record<string, Meta> = {}
  tex: Record<string, Texture[]> = {}
  images: Record<string, HTMLImageElement> = {}
  views = new Map<string, UnitView>()
  actors: Actor[] = []
  props: Container[] = []
  hostId = ''
  scale = 1
  el!: HTMLElement
  bell: Sprite | null = null
  glows: Graphics[] = []
  waterTiles: Sprite[] = []
  mapId: MapId | null = null
  g: Geo = geo(8)
  onTap: (c: XY) => void = () => {}
  onLongPress: (c: XY) => void = () => {}
  onEvent: (e: Ev) => void = () => {}
  speed = 1

  async init(el: HTMLElement) {
    this.el = el
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    await this.app.init({ background: '#0f0a16', backgroundAlpha: 0, resizeTo: el, antialias: false, resolution: dpr, autoDensity: true, roundPixels: true })
    el.prepend(this.app.canvas)
    const base = import.meta.env.BASE_URL + 'assets/'
    const manifest = await (await fetch(base + 'manifest.json')).json()
    this.meta = manifest.sprites
    // ajustes feitos na ferramenta de sprites (client/sprites.html) valem na hora enquanto se desenvolve
    if (import.meta.env.DEV) {
      const tune = JSON.parse(localStorage.getItem('mds-sprite-tuning') ?? '{}') as Record<string, Partial<Meta>>
      for (const [k, v] of Object.entries(tune)) if (this.meta[k]) this.meta[k] = { ...this.meta[k], ...v }
    }
    await Promise.all(Object.entries(this.meta).map(async ([name, m]) => {
      const t = (await Assets.load(base + m.file)) as Texture
      t.source.scaleMode = 'nearest'
      const cols = m.cols ?? m.frames
      this.tex[name] = Array.from({ length: m.frames }, (_, i) => new Texture({ source: t.source, frame: new Rectangle((i % cols) * m.fw, Math.floor(i / cols) * m.fh, m.fw, m.fh) }))
      this.images[name] = t.source.resource as HTMLImageElement
    }))
    this.app.stage.addChild(this.root)
    this.root.addChild(this.floor, this.edUnder, this.ground, this.danger, this.beacon, this.hl, this.marks, this.units, this.fx, this.ambient, this.front, this.edOver)
    this.lowFx = (() => { try { return localStorage.getItem('mds-lowfx') === '1' } catch { return false } })()
    this.units.sortableChildren = true
    this.setMap('cripta')
    this.app.renderer.on('resize', () => this.layout())
    // zoom do navegador ou troca de monitor mudam a densidade: refaz a resolução para manter o pixel nítido
    window.addEventListener('resize', () => {
      const d = Math.min(window.devicePixelRatio || 1, 3)
      if (Math.abs(d - this.app.renderer.resolution) > 0.01) { this.app.renderer.resolution = d; this.app.resize() }
    })
    this.input()
    let wf = 0, acc = 0
    this.app.ticker.add((t) => {
      const now = performance.now()
      for (const v of this.views.values()) v.tick(now)
      for (const a of this.actors) a.tick(now)
      this.fadeOccluders()
      for (const g of this.glows) { const lf = (g as Graphics & { lf?: [number, number] }).lf ?? [1, 1]; g.alpha = lf[0] * (0.75 + lf[1] * (Math.sin(now / 90 + g.x) * 0.12 + Math.sin(now / 37 + g.y) * 0.08)) }
      this.beacon.alpha = 0.75 + Math.sin(now / 220) * 0.25
      if (this.beaconMarker) this.beaconMarker.y = this.beaconY + Math.round(Math.sin(now / 240) * 3)
      if (this.bell) this.bell.rotation = Math.sin(now / 900) * 0.025 + this.bellSwing * Math.sin(now / 160)
      this.bellSwing *= 0.985
      if (this.vbell) { this.vbell.rotation = this.vbellSwing * Math.sin(now / 170); this.vbellSwing *= 0.992 }
      // pisos acesos piscam (forma listrada + borda: legível sem depender da cor)
      const warnF = Math.floor(now / 300) % 2
      for (const c of this.ground.children) if (c.label === 'warn') (c as Sprite).texture = this.tex.forge_warn[warnF]
      acc += t.deltaMS
      // água: todos os trechos trocam de quadro juntos (o padrão é contínuo entre casas)
      if (acc > 260) { acc = 0; wf = (wf + 1) % 4; for (const w of this.waterTiles) w.texture = this.tex.water[wf]; for (const w of this.mudTiles) w.texture = this.tex.mud_breu[wf]; for (const w of this.lakeTiles) w.texture = this.tex.lake_cri[wf]; for (const [w, k] of this.swampTiles) w.texture = this.tex[k][wf] }
      this.tickMotes(t.deltaMS, now)
    })
  }
  // peça grande (chefe, elite alta) na frente de um herói fica translúcida enquanto o cobre: o jogador nunca perde o próprio herói de vista
  fadeOccluders() {
    const live = [...this.views.values()].filter((v) => !v.dead)
    const heroes = live.filter((v) => v.u.kind === 'hero' || v.u.kind === 'companion')
    for (const v of live) {
      if (v.u.team !== 'enemy' || v.height < 34) continue
      const half = (this.meta[v.body.label]?.fw ?? 32) * v.k / 2 - 4
      const covers = heroes.some((h) => h.c.zIndex < v.c.zIndex && Math.abs(h.c.x - v.c.x) < half && h.c.y < v.c.y && h.c.y > v.c.y - v.height * v.k + 8)
      const target = covers ? 0.45 : 1
      v.body.alpha += (target - v.body.alpha) * 0.2
    }
  }
  bellSwing = 0
  bellFixed = false // fim do capítulo: o sino da praça é refundido
  vbell: Sprite | null = null
  vbellSwing = 0
  levers = new Map<string, Sprite>()
  fireFrame = 0
  // sino da praça: balança sozinho (capítulo) ou é trocado pelo refundido
  ringVillageBell(strength = 0.22) { this.vbellSwing = strength }
  setBellFixed(v: boolean) {
    if (this.bellFixed === v) return
    this.bellFixed = v
    if (this.mapId === 'vila') { this.mapId = null; this.setMap('vila') }
  }

  sprite(name: string, frame = 0) {
    const m = this.meta[name]
    // asset ainda carregando (importado no editor) ou removido: nada aparece, mas a cena não quebra
    if (!m || !this.tex[name]) return new Sprite(Texture.EMPTY)
    const s = new Sprite(this.tex[name][frame])
    s.anchor.set(m.ax / m.fw, m.ay / m.fh)
    if (m.scale) s.scale.set(m.scale)
    if (m.blend === 'add') s.blendMode = 'add'
    return s
  }
  frame(name: string, pose: string) {
    const m = this.meta[name]
    if (m.legacy && pose in m.legacy) return this.tex[name][m.legacy[pose]]
    return this.tex[name][Math.max(0, m.names?.indexOf(pose) ?? 0)]
  }
  // quadro de uma animação em laço (descanso, andar) no instante t
  clip(name: string, anim: string, t: number) {
    const m = this.meta[name]
    const list = m.anims?.[anim] ?? m.anims?.idle ?? [0]
    const fps = m.fps?.[anim] ?? 6
    return this.tex[name][list[Math.floor(t / (1000 / fps)) % list.length]]
  }
  anim(name: string, x: number, y: number, fps: number, start = 0) {
    const s = this.sprite(name, start % this.meta[name].frames)
    s.position.set(x, y)
    let f = start, acc = 0
    const step = (t: { deltaMS: number }) => {
      if (s.destroyed) { this.app.ticker.remove(step); return }
      acc += t.deltaMS
      if (acc > 1000 / fps) { acc = 0; f = (f + 1) % this.meta[name].frames; s.texture = this.tex[name][f] }
    }
    this.app.ticker.add(step)
    return s
  }

  // quadro parado de um sprite como <canvas> (retratos, prévias e ícones das criaturas na interface)
  still(name: string, pose = 'idle0', scale = 2): HTMLCanvasElement {
    const m = this.meta[name] ?? this.meta.skeleton
    if (!this.meta[name]) name = 'skeleton'
    const i = m.legacy?.[pose] ?? Math.max(0, m.names?.indexOf(pose) ?? 0)
    const cols = m.cols ?? m.frames
    const sx = (i % cols) * m.fw, sy = Math.floor(i / cols) * m.fh
    const c = document.createElement('canvas')
    c.className = 'px'
    const ctx = c.getContext('2d')!
    ctx.imageSmoothingEnabled = false
    if (!m.scale) {
      c.width = m.fw * scale
      c.height = m.fh * scale
      ctx.drawImage(this.images[name], sx, sy, m.fw, m.fh, 0, 0, m.fw * scale, m.fh * scale)
      return c
    }
    // folha fina (recortada das referências): recorta o quadro justo no personagem, guarda os pixels originais
    // e só reduz pelo CSS (object-fit nas caixas da interface)
    const k = m.scale * scale
    const tmp = document.createElement('canvas')
    tmp.width = m.fw
    tmp.height = m.fh
    const tc = tmp.getContext('2d', { willReadFrequently: true })!
    tc.drawImage(this.images[name], sx, sy, m.fw, m.fh, 0, 0, m.fw, m.fh)
    const d = tc.getImageData(0, 0, m.fw, m.fh).data
    let x0 = m.fw, y0 = m.fh, x1 = 0, y1 = 0
    for (let y = 0; y < m.fh; y++) for (let x = 0; x < m.fw; x++) if (d[(y * m.fw + x) * 4 + 3] > 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
    if (x1 < x0) { x0 = 0; y0 = 0; x1 = m.fw - 1; y1 = m.fh - 1 }
    c.width = x1 - x0 + 1
    c.height = y1 - y0 + 1
    ctx.drawImage(tmp, x0, y0, c.width, c.height, 0, 0, c.width, c.height)
    c.style.width = Math.round(c.width * k) + 'px'
    c.style.height = Math.round(c.height * k) + 'px'
    c.classList.add('fit')
    return c
  }

  // ------------------------------------------------------------ cenário
  setMap(id: MapId, force = false) {
    if (this.mapId === id && !force) return
    this.mapId = id
    this.setBeacon([])
    for (const c of [this.floor, this.ground, this.danger, this.hl, this.marks, this.fx, this.ambient, this.front]) c.removeChildren().forEach((x) => x.destroy({ children: true }))
    for (const p of this.props) p.destroy({ children: true })
    this.props = []
    this.clearUnits()
    this.glows = []
    this.waterTiles = []
    this.mudTiles = []
    this.lakeTiles = []
    this.swampTiles = []
    this.motes = []
    this.bell = null
    this.vbell = null
    this.levers.clear()
    this.objViews.clear()
    const m = MAPS[id]
    const d = docOf(m)
    this.g = geo(m.n, d.height)
    const built = this.terrain(m, this.g, true, this.hidden)
    this.floor.addChild(built.floor)
    for (const p of built.props) { this.units.addChild(p); this.props.push(p) }
    for (const f of built.front) this.front.addChild(f)
    if (!this.hidden.has('efeitos')) {
      if (d.atmosphere) this.atmosphere(m)
      this.effects(m, d.effects)
    }
    this.layout()
  }
  // efeitos ambientais configurados no editor (somam-se à atmosfera do tema)
  effects(m: MapDef, list: MapEffect[]) {
    const W = sceneW(m.n), H = sceneH(m.n)
    for (const e of list) {
      const count = this.lowFx ? Math.ceil(e.count / 4) : e.count
      for (let i = 0; i < count; i++) this.spawnMote(EFFECT_MOTE[e.type], W, H, true, { color: e.color, speed: e.speed, opacity: e.opacity })
    }
  }
  // assets importados no editor: carrega as imagens e passa a desenhar com elas
  async addAssets(list: CustomAsset[]) {
    const base = import.meta.env.BASE_URL + 'assets/'
    const fresh = list.filter((a) => !this.custom.has(a.name + '|' + a.file + '|' + a.ax + '|' + a.ay + '|' + (a.scale ?? 1)))
    await Promise.all(fresh.map(async (a) => {
      try {
        const t = (await Assets.load(base + a.file)) as Texture
        t.source.scaleMode = 'nearest'
        this.meta[a.name] = { file: a.file, fw: a.fw, fh: a.fh, frames: a.frames, ax: a.ax, ay: a.ay, ...(a.scale ? { scale: a.scale } : {}), category: a.category }
        this.tex[a.name] = Array.from({ length: a.frames }, (_, i) => new Texture({ source: t.source, frame: new Rectangle(i * a.fw, 0, a.fw, a.fh) }))
        this.images[a.name] = t.source.resource as HTMLImageElement
        this.custom.add(a.name + '|' + a.file + '|' + a.ax + '|' + a.ay + '|' + (a.scale ?? 1))
      } catch { /* arquivo indisponível: o objeto fica invisível */ }
    }))
    return fresh.length > 0
  }
  clearUnits() {
    for (const v of this.views.values()) v.c.destroy({ children: true })
    this.views.clear()
    for (const a of this.actors) a.c.destroy({ children: true })
    this.actors = []
  }

  // monta o chão, as paredes, a água, as luzes e os objetos de um mapa, a partir do documento editável dele
  // (os mapas do código são convertidos sem mudar nada na aparência; ver shared/mapdoc.ts)
  terrain(m: MapDef, g: Geo, live: boolean, hidden: Set<string> = new Set()): { floor: Container; props: Container[]; front: Container[] } {
    const floor = new Container()
    const props: Container[] = []
    const front: Container[] = []
    const d = docOf(m)
    const show = (layer: string) => !hidden.has(layer)
    if (this.meta[d.walls]) {
      const walls = this.sprite(d.walls)
      walls.anchor.set(0, 0)
      walls.position.set(0, this.meta[d.walls].y ?? 0)
      floor.addChild(walls)
    }
    const tile = (spec: string, gx: number, gy: number) => {
      const at = spec.indexOf('@')
      const name = at < 0 ? spec : spec.slice(0, at)
      const mm = this.meta[name]
      if (!mm) return null
      const t = g.top(gx, gy)
      const s = this.sprite(name, at < 0 ? (gx * 7 + gy * 13 + gx * gy) % mm.frames : Number(spec.slice(at + 1)) % mm.frames)
      s.position.set(t.x, t.y)
      floor.addChild(s)
      if (live && ANIMATED_TILES.has(name) && at < 0 && mm.frames >= 4) this.swampTiles.push([s, name])
      return s
    }
    const [slabL, slabR] = d.slab
    for (let gy = 0; gy < m.n; gy++)
      for (let gx = 0; gx < m.n; gx++) {
        const tkey = d.terrain[gy]?.[gx] ?? ''
        const lift = g.lift(gx, gy)
        if (show('terreno')) {
          // casa elevada: as duas faces de pedra descem até o chão
          if (lift > 0) {
            const t = g.top(gx, gy)
            const side = new Graphics()
            side.poly([t.x - TW / 2, t.y + TH / 2, t.x, t.y + TH, t.x, t.y + TH + lift, t.x - TW / 2, t.y + TH / 2 + lift]).fill({ color: 0x2e2434 })
            side.poly([t.x, t.y + TH, t.x + TW / 2, t.y + TH / 2, t.x + TW / 2, t.y + TH / 2 + lift, t.x, t.y + TH + lift]).fill({ color: 0x1e1726 })
            floor.addChild(side)
          }
          if (tkey) tile(tkey, gx, gy)
        }
        const pkey = d.floor[gy]?.[gx] ?? ''
        if (pkey && show('piso')) tile(pkey, gx, gy)
        if (!show('terreno')) continue
        const water = ANIMATED_TILES.has(tkey.split('@')[0])
        if (gy === m.n - 1 && this.meta[slabL]) { const s = this.sprite(slabL, (gx + gy) % 4); const t = g.top(gx, gy); s.position.set(t.x - 16, t.y + 10 + lift); floor.addChild(s) }
        if (gx === m.n - 1 && this.meta[slabR]) { const s = this.sprite(slabR, water && this.meta[slabR].frames >= 5 ? 4 : (gx * 3 + gy) % 4); const t = g.top(gx, gy); s.position.set(t.x, t.y + 10 + lift); floor.addChild(s) }
      }
    // objetos planos (ponte, armação do sino) ficam no chão, na ordem do documento
    for (const o of d.objects) {
      if (!FLAT_LAYERS.includes(o.layer) || !show(o.layer)) continue
      const s = this.objectSprite(o, g, live)
      floor.addChild(s)
      if (live) this.objViews.set(o.id, s)
    }
    if (show('iluminacao')) for (const l of d.lights) this.light(l, g, live, floor, props)
    // objetos com profundidade (ordenados junto com as peças) e o primeiro plano (na frente de tudo)
    for (const o of d.objects) {
      if (FLAT_LAYERS.includes(o.layer) || !show(o.layer)) continue
      const s = this.objectSprite(o, g, live)
      const zc = g.center(...(o.z ?? [o.x, o.y]))
      s.zIndex = depthOf(zc.y, 'prop') + (o.depth ?? 0)
      if (o.layer === 'frente') front.push(s)
      else props.push(s)
      if (live) this.objViews.set(o.id, s)
    }
    return { floor, props, front }
  }
  private objectSprite(o: MapObject, g: Geo, live: boolean) {
    const kind = o.kind === 'village_bell' && this.bellFixed ? 'village_bell_new' : o.kind
    const s = this.sprite(kind, o.frame ?? 0)
    if (live && o.kind === 'lever') this.levers.set(Math.round(o.x) + ',' + Math.round(o.y), s)
    if (live && o.kind === 'village_bell') this.vbell = s
    if (live && o.kind === 'bell' && FLAT_LAYERS.includes(o.layer)) this.bell = s
    const anchorTop = (o.anchor ?? (o.kind === 'workshop' || o.kind === 'stall' ? 'top' : 'center')) === 'top'
    const pos = anchorTop ? g.top(o.x, o.y) : g.center(o.x, o.y)
    s.position.set(pos.x, pos.y + (o.dy ?? 0))
    if (o.scale) s.scale.set(s.scale.x * o.scale, s.scale.y * o.scale)
    if (o.flip) s.scale.x *= -1
    if (o.rot) s.angle = o.rot
    if (o.alpha !== undefined) s.alpha = o.alpha
    s.label = 'obj:' + o.id
    return s
  }
  // luz: na parede do fundo (como as tochas da Cripta), solta numa casa (tocha, lampião) ou só o brilho
  private light(l: MapLight, g: Geo, live: boolean, floor: Container, props: Container[]) {
    const k = l.radius / 30
    const ring = (x: number, y: number, rings: [number, number][]) => {
      const glow = new Graphics() as Graphics & { lf?: [number, number] }
      for (const [r, a] of rings) glow.circle(0, 0, r).fill({ color: l.color, alpha: Math.min(1, a * l.intensity) })
      glow.position.set(x, y)
      glow.blendMode = 'add'
      glow.lf = [l.opacity, l.flicker]
      glow.alpha = l.opacity
      if (live) this.glows.push(glow)
      return glow
    }
    if (l.kind === 'glow') {
      const c = g.center(l.x, l.y)
      const glow = ring(c.x, c.y + (l.dy ?? 0), [[l.radius, 0.06], [l.radius * 0.7, 0.07], [l.radius * 0.4, 0.09]])
      glow.label = 'obj:' + l.id
      props.push(Object.assign(glow, { zIndex: 999999 }))
      if (live) this.objViews.set(l.id, glow)
      return
    }
    const flame = (x: number, y: number) => (live ? this.anim(l.kind === 'blue' ? 'flame_blue' : 'flame', x, y, 9, Math.floor(Math.random() * 4)) : Object.assign(this.sprite(l.kind === 'blue' ? 'flame_blue' : 'flame', 1), { x, y }))
    if (l.wall) {
      const along = (l.at ?? 0) * 16
      const x = l.wall === 'L' ? g.o.x - along : g.o.x + along
      const y = g.o.y + along * 0.625 - 24 + (l.dy ?? 0)
      const box = new Container()
      box.addChild(ring(x, y - 14, [[30 * k, 0.05], [21 * k, 0.06], [13 * k, 0.08]]))
      if (l.kind === 'lamp') { const s = this.sprite('lantern'); s.position.set(x, y - 18); box.addChild(s) }
      else { const sc = this.sprite('sconce'); sc.position.set(x, y); box.addChild(sc, flame(x, y - 10)) }
      box.label = 'obj:' + l.id
      floor.addChild(box)
      if (live) this.objViews.set(l.id, box)
      return
    }
    // solta numa casa: o fogo fica no meio da casa, um pouco acima do chão
    const c = g.center(l.x, l.y)
    const y = c.y + (l.dy ?? 0)
    const box = new Container()
    box.addChild(ring(c.x, y - 16, [[30 * k, 0.05], [21 * k, 0.06], [13 * k, 0.08]]))
    if (l.kind === 'lamp') { const s = this.sprite('lantern'); s.position.set(c.x, y - 4); box.addChild(s) }
    else box.addChild(flame(c.x, y - 4))
    box.zIndex = depthOf(c.y, 'prop')
    box.label = 'obj:' + l.id
    props.push(box)
    if (live) this.objViews.set(l.id, box)
  }

  // imagem do cenário de uma região (com as criaturas nas posições de entrada) para o quadro de caças
  snapshot(id: MapId, units: { sprite: string; x: number; y: number; ally?: boolean }[] = []): HTMLCanvasElement {
    const m = MAPS[id]
    const g = geo(m.n, docOf(m).height)
    const box = new Container()
    const built = this.terrain(m, g, false)
    box.addChild(built.floor)
    const top = new Container()
    top.sortableChildren = true
    box.addChild(top)
    for (const p of built.props) top.addChild(p)
    for (const f of built.front) box.addChild(f)
    for (const u of units) {
      const c = g.center(u.x, u.y)
      const b = this.sprite(u.ally ? 'base_blue' : 'base_red')
      b.position.set(c.x, c.y)
      b.zIndex = depthOf(c.y, 'base')
      const s = this.sprite(u.sprite)
      s.position.set(c.x, c.y + 3)
      s.zIndex = depthOf(c.y, 'unit')
      top.addChild(b, s)
    }
    const frame = new Graphics().rect(0, 0, sceneW(m.n), sceneH(m.n)).fill({ color: 0x150d21, alpha: 1 })
    const holder = new Container()
    holder.addChild(frame, box)
    const canvas = this.app.renderer.extract.canvas({ target: holder, resolution: 1, frame: new Rectangle(0, 0, sceneW(m.n), sceneH(m.n)) }) as HTMLCanvasElement
    holder.destroy({ children: true })
    canvas.className = 'px'
    return canvas
  }

  layout() {
    const dpr = this.app.renderer.resolution
    const w = this.el.clientWidth, h = this.el.clientHeight
    const SW = sceneW(this.g.n), SH = sceneH(this.g.n)
    const dev = Math.min((w * dpr) / SW, (h * dpr) / SH)
    // escala inteira (ou meia) quando quase não perde tamanho; em telas densas aceita fração para ocupar a largura
    const int = Math.floor(dev), half = Math.floor(dev * 2) / 2
    let s = dev
    if (dpr < 2) {
      // tela de baixa densidade: prefere múltiplos inteiros de pixel físico (linhas iguais), mas não a ponto de
      // encolher a cena: perdendo mais de 20% da área útil, aceita meio pixel e, por fim, a escala livre
      if (int >= 1 && int / dev >= 0.8) s = int
      else if (half >= 1 && half / dev >= 0.8) s = half
    } else if (int >= 1 && int / dev >= 0.92) s = int
    else if (half >= 1 && half / dev >= 0.94) s = half
    s = Math.max(0.5, s)
    if (this.editor) {
      // editor: escala livre com zoom e arraste da câmera
      const k = (dev / dpr) * 0.92 * this.view.zoom
      this.scale = k
      this.root.scale.set(k)
      this.root.position.set(Math.round(w / 2 - (SW * k) / 2 + this.view.x), Math.round(h / 2 - (SH * k) / 2 + this.view.y))
      return
    }
    this.scale = s / dpr
    this.root.scale.set(this.scale)
    this.root.position.set(Math.round((w * dpr - SW * s) / 2) / dpr, Math.round((h * dpr - SH * s) / 2) / dpr)
  }

  // posição (px CSS dentro do #board) de um ponto da cena
  toCss(x: number, y: number) { return { x: this.root.x + x * this.scale, y: this.root.y + y * this.scale } }
  cellCss(x: number, y: number) { const c = this.g.center(x, y); return this.toCss(c.x, c.y) }

  input() {
    const st = this.app.stage
    st.eventMode = 'static'
    st.hitArea = this.app.screen
    let down: { x: number; y: number; t: number; timer: ReturnType<typeof setTimeout> | null; long: boolean } | null = null
    const cellOf = (gx: number, gy: number): XY | null => {
      const p = this.root.toLocal({ x: gx, y: gy })
      // toque em cima de uma peça conta para a casa dela
      for (const v of [...this.views.values()].sort((a, b) => b.c.zIndex - a.c.zIndex)) {
        if (v.dead) continue
        const b = v.c
        const mm = this.meta[v.body.label]
        const w = mm.hit ? Math.max(9, mm.hit.w / 2) : Math.max(9, mm.fw / 2 - 4)
        if (Math.abs(p.x - b.x) <= w && p.y <= b.y + 4 && p.y >= b.y - v.height + 6) return [v.u.x, v.u.y]
      }
      for (const a of [...this.actors].sort((x, y) => y.c.zIndex - x.c.zIndex)) {
        if (Math.abs(p.x - a.c.x) <= 9 && p.y <= a.c.y + 4 && p.y >= a.c.y - 38) return [a.x, a.y]
      }
      const c = this.g.toCell(p.x, p.y)
      return this.g.inside(c.x, c.y) ? [c.x, c.y] : null
    }
    // editor de mundo: o ponteiro vai inteiro para as ferramentas (sem toque longo, sem andar)
    const ed = (e: { global: { x: number; y: number } }) => this.root.toLocal({ x: e.global.x, y: e.global.y })
    st.on('pointerdown', (e) => { if (this.editor) this.editor.down(ed(e), { button: e.button, shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey }) })
    st.on('pointermove', (e) => { if (this.editor) this.editor.move(ed(e), { buttons: e.buttons, shift: e.shiftKey }) })
    st.on('pointerup', (e) => { if (this.editor) this.editor.up(ed(e), { button: e.button, shift: e.shiftKey }) })
    st.on('pointerupoutside', (e) => { if (this.editor) this.editor.up(ed(e), { button: e.button, shift: e.shiftKey }) })
    this.app.canvas.addEventListener('wheel', (e) => { if (this.editor) { e.preventDefault(); this.editor.wheel(e) } }, { passive: false })
    this.app.canvas.addEventListener('contextmenu', (e) => { if (this.editor) e.preventDefault() })
    st.on('pointerdown', (e) => {
      if (this.editor) return
      const g = { x: e.global.x, y: e.global.y }
      down = { ...g, t: performance.now(), long: false, timer: setTimeout(() => {
        if (!down) return
        down.long = true
        const c = cellOf(g.x, g.y)
        if (c) this.onLongPress(c)
      }, 550) }
    })
    st.on('pointermove', (e) => { if (down && Math.hypot(e.global.x - down.x, e.global.y - down.y) > 10 && down.timer) { clearTimeout(down.timer); down.timer = null } })
    st.on('pointerup', (e) => {
      if (this.editor || !down) return
      if (down.timer) clearTimeout(down.timer)
      const wasLong = down.long
      down = null
      if (wasLong) return
      const c = cellOf(e.global.x, e.global.y)
      if (c) this.onTap(c)
    })
    st.on('pointerupoutside', () => { if (down?.timer) clearTimeout(down.timer); down = null })
  }

  // ------------------------------------------------------------ vila
  // destaque do tutorial: casas pulsando no chão e, opcionalmente, uma seta flutuando sobre um ponto
  setBeacon(cells: XY[], marker?: XY) {
    this.beacon.removeChildren().forEach((c) => c.destroy())
    if (this.beaconMarker) { this.beaconMarker.destroy(); this.beaconMarker = null }
    for (const [x, y] of cells) {
      const t = this.g.top(x, y)
      const sp = this.sprite('hl', this.meta.hl.names!.indexOf('ping'))
      sp.position.set(t.x, t.y)
      sp.tint = 0xffd36a
      this.beacon.addChild(sp)
    }
    if (marker) {
      const c = this.g.center(marker[0], marker[1])
      const m = this.sprite('marker')
      this.beaconY = c.y - 30
      m.scale.set(2)
      m.tint = 0xffd36a
      m.position.set(c.x, this.beaconY)
      m.zIndex = 9999999
      this.units.addChild(m)
      this.beaconMarker = m
    }
  }
  actor(sheet: string, x: number, y: number, opts: { base?: boolean; marker?: boolean; facing?: 1 | -1 } = {}) {
    const a = new Actor(this, sheet, !!opts.base, !!opts.marker)
    a.at(x, y)
    a.face(opts.facing ?? 1)
    this.units.addChild(a.c)
    this.actors.push(a)
    return a
  }
  async walkActor(a: Actor, path: XY[], ms = 170, cancelled: () => boolean = () => false) {
    a.walking = true
    for (const [x, y] of path) {
      if (cancelled()) break
      const from = { x: a.c.x, y: a.c.y }, to = this.g.center(x, y)
      if (to.x !== from.x) a.face(to.x > from.x ? 1 : -1)
      await this.tween(ms, (t) => a.place(lerp(from.x, to.x, t), lerp(from.y, to.y, t) - Math.sin(t * Math.PI) * 1.2), true)
      a.x = x
      a.y = y
    }
    a.walking = false
  }

  // ------------------------------------------------------------ estado
  sync(b: Battle) {
    this.setMap(b.map ?? 'cripta')
    for (const a of this.actors) a.c.destroy({ children: true })
    this.actors = []
    const ids = new Set(b.units.map((u) => u.id))
    for (const [id, v] of this.views) if (!ids.has(id)) { v.c.destroy({ children: true }); this.views.delete(id) }
    for (const u of b.units) {
      let v = this.views.get(u.id)
      if (v && v.u.sprite !== u.sprite) { v.c.destroy({ children: true }); this.views.delete(u.id); v = undefined }
      if (!v) {
        v = new UnitView(this, u)
        this.views.set(u.id, v)
        this.units.addChild(v.c)
      }
      v.cell(u.x, u.y)
      if (u.hp > 0 && v.pose !== 'idle') { v.pose = 'idle' }
      v.c.alpha = u.hp > 0 ? 1 : u.team === 'enemy' ? 0.55 : 0.8
      v.sync(u)
    }
    this.syncDanger(b)
  }
  // linhas de investida marcadas ficam pintadas até o golem agir
  syncDanger(b: Battle, ground = true) {
    if (ground) this.syncGround(b) // um aviso no meio do lote não apaga os pisos listrados antes da descarga
    this.danger.removeChildren().forEach((c) => c.destroy())
    for (const u of b.units) for (const [x, y] of (u.hp > 0 && u.charge) || []) {
      const t = this.g.top(x, y)
      const s = this.sprite('charge')
      s.position.set(t.x, t.y)
      this.danger.addChild(s)
    }
  }

  // casas marcadas no chão: Selo de Vigília, pisos que vão descarregar, faixa segura, objetivo
  syncGround(b: Battle) {
    this.ground.removeChildren().forEach((c) => c.destroy())
    const put = (cells: XY[], name: string, label = '', tint?: number) => {
      for (const [x, y] of cells) {
        const t = this.g.top(x, y)
        const s = this.sprite(name)
        s.position.set(t.x, t.y)
        s.label = label
        if (tint !== undefined) s.tint = tint
        this.ground.addChild(s)
      }
    }
    for (const se of b.seals ?? []) put(se.cells, 'seal')
    if (b.forge) { put(b.forge.warn, 'forge_warn', 'warn'); put(b.forge.safe, 'forge_safe') }
    const goal = b.goal
    if (goal && goal.kind === 'reach' && goal.cells && !goal.done && !goal.failed) put(goal.cells, 'hl', '', 0xffd36a)
    for (const [k, s] of this.levers) {
      const [lx, ly] = k.split(',').map(Number)
      const i = b.forge?.levers.findIndex((l) => l.x === lx && l.y === ly) ?? -1
      s.texture = this.tex.lever[i >= 0 && b.forge?.pulled.includes(i) ? 1 : 0]
    }
  }

  unitScreen(id: string) {
    const v = this.views.get(id)
    if (!v) return null
    return this.toCss(v.c.x, v.c.y)
  }

  setHighlights(h: Highlights) {
    this.hl.removeChildren().forEach((c) => c.destroy())
    const put = (cells: XY[] | undefined, kind: string, alpha = 1) => {
      for (const [x, y] of cells ?? []) {
        const t = this.g.top(x, y)
        const s = this.sprite('hl', this.meta.hl.names!.indexOf(kind))
        s.position.set(t.x, t.y)
        s.alpha = alpha
        this.hl.addChild(s)
      }
    }
    put(h.reach, 'reach')
    put(h.range, 'range')
    put(h.ally, 'ally')
    put(h.aoe, 'aoe')
    put(h.path, 'dot')
    if (h.move) put([h.move], 'move')
    if (h.cursor) put([h.cursor], 'cursor')
  }

  ping(x: number, y: number) {
    const t = this.g.top(x, y)
    const s = this.sprite('hl', this.meta.hl.names!.indexOf('ping'))
    s.position.set(t.x, t.y)
    this.marks.addChild(s)
    const t0 = performance.now()
    const step = () => {
      const k = (performance.now() - t0) / 1000
      if (k > 7 || s.destroyed) { this.app.ticker.remove(step); if (!s.destroyed) s.destroy(); return }
      s.alpha = (0.55 + Math.sin(k * 8) * 0.45) * Math.min(1, (7 - k) / 1.5)
    }
    this.app.ticker.add(step)
  }

  // ------------------------------------------------------------ animações
  tween(ms: number, fn: (t: number) => void, raw = false) {
    if (!raw) ms = ms / this.speed
    return new Promise<void>((res) => {
      const t0 = performance.now()
      let done = false
      const step = () => {
        if (done) return
        const t = Math.min(1, (performance.now() - t0) / ms)
        fn(t)
        if (t >= 1) { done = true; this.app.ticker.remove(step); res() }
      }
      this.app.ticker.add(step)
      // se a aba for para o segundo plano no meio da animação, o ticker para; o timer garante o fim
      setTimeout(step, ms + 250)
    })
  }
  wait(ms: number) { return sleep(ms / this.speed) }

  floatText(x: number, y: number, text: string, cls: string) {
    const p = this.toCss(x, y)
    const d = document.createElement('div')
    d.className = 'float ' + cls
    d.textContent = text
    d.style.left = p.x + 'px'
    d.style.top = p.y + 'px'
    this.el.appendChild(d)
    setTimeout(() => d.remove(), 1200)
  }

  async play(events: Ev[], next: Battle) {
    for (const e of events) {
      this.onEvent(e)
      try {
        await this.playOne(e, next)
      } catch (err) {
        console.warn('animação', err)
      }
    }
  }

  private async playOne(e: Ev, next: Battle) {
    if (e.k === 'start') {
      await this.tween(220, (t) => { this.units.alpha = 1 - t })
      this.sync(next)
      await this.tween(260, (t) => { this.units.alpha = t })
      return
    }
    if (e.k === 'move') {
      const v = this.views.get(e.u)
      if (!v) return
      v.pose = 'walk'
      for (const [x, y] of e.path) {
        const a = { x: v.c.x, y: v.c.y }, b = this.g.center(x, y)
        if (b.x !== a.x) v.face(b.x > a.x ? 1 : -1)
        const fly = e.dash ? 7 : v.u.fly ? 4 : 1.5
        await this.tween(e.dash ? 130 : 190, (t) => v.place(lerp(a.x, b.x, t), lerp(a.y, b.y, t) - Math.sin(t * Math.PI) * fly))
      }
      v.pose = 'idle'
      v.u = { ...v.u, x: e.path.at(-1)![0], y: e.path.at(-1)![1] }
      if (e.dash) this.dust(v.c.x, v.c.y)
      if (e.guard) { v.shield.visible = true; this.floatText(v.c.x, v.c.y - 30, '+' + e.guard + ' escudo (escolta)', 'shield') }
      return
    }
    if (e.k === 'turn') {
      const v = this.views.get(e.u)
      if (v) {
        const ring = this.sprite('base_gold')
        ring.position.set(v.c.x, v.c.y)
        this.fx.addChild(ring)
        const nu = next.units.find((u) => u.id === e.u)
        if (nu?.slowed) { v.web.visible = true; this.floatText(v.c.x, v.c.y - 30, 'preso na teia', 'web') }
        else if (!(nu?.webbed)) v.web.visible = false
        await this.tween(220, (t) => { ring.alpha = 1 - t; ring.scale.set(1 + t * 0.35) })
        ring.destroy()
      }
      return
    }
    if (e.k === 'skip') {
      const v = this.views.get(e.u)
      if (!v) return
      this.floatText(v.c.x, v.c.y - 30, 'congelado', 'ice')
      await this.wait(350)
      v.ice.visible = false
      this.shatter(v.c.x, v.c.y - 12)
      await this.wait(300)
      return
    }
    if (e.k === 'unshield') { const v = this.views.get(e.u); if (v) v.shield.visible = false; return }
    if (e.k === 'regen' || e.k === 'say' || e.k === 'mark') { if (e.k === 'mark') this.ping(e.x, e.y); return }
    if (e.k === 'end') { if (e.status === 'victory') this.bellSwing = 0.18; this.danger.removeChildren(); await this.wait(600); return }
    if (e.k === 'cast') return this.playCast(e, next)
    if (e.k === 'seal') {
      for (const h of e.heal) { const t = this.views.get(h.u); if (t && h.heal) this.floatText(t.c.x, t.c.y - 30, '+' + h.heal + ' selo', 'heal') }
      if (e.burn.length) this.applyHits(e.burn, next)
      await this.wait(e.burn.length || e.heal.some((h) => h.heal) ? 380 : 0)
      return
    }
    if (e.k === 'forge') {
      if (e.phase === 'warn') {
        for (const [x, y] of e.cells) this.flashCell(x, y, 0xff9a3c)
        this.syncGround(next)
        const c = this.g.center(3.5, 2)
        this.floatText(c.x, c.y - 10, 'o piso vai descarregar!', 'warn')
        await this.wait(520)
      } else {
        const fires = e.cells.map(([x, y]) => { const c = this.g.center(x, y); const s = this.anim('forge_fire', c.x, c.y, 12, (x + y) % 3); s.blendMode = 'add'; s.zIndex = depthOf(c.y, 'fire'); this.units.addChild(s); return s })
        this.shake(3)
        this.applyHits(e.hits, next)
        await this.wait(560)
        fires.forEach((s) => s.destroy())
        this.syncGround(next)
        if (e.spawn?.length) { const c = this.g.center(3.5, 0); this.floatText(c.x, c.y, 'escória sai da fornalha', 'warn') }
      }
      return
    }
    if (e.k === 'lever') {
      const v = this.views.get(e.u)
      if (v) { v.setPose('atk0'); const c = this.g.center(e.x, e.y); if (c.x !== v.c.x) v.face(c.x > v.c.x ? 1 : -1) }
      const lv = this.levers.get(e.x + ',' + e.y)
      if (lv) lv.texture = this.tex.lever[1]
      this.shake(1)
      for (const [x, y] of e.safe) this.flashCell(x, y, 0x7fe6ff)
      this.syncGround(next)
      if (v) this.floatText(v.c.x, v.c.y - 40, 'faixa segura aberta', 'shield')
      const boss = next.units.find((u) => u.armor !== undefined && u.hp > 0)
      const bv = boss && this.views.get(boss.id)
      if (bv && e.exposed) this.floatText(bv.c.x, bv.c.y - bv.height, 'exposto!', 'warn')
      await this.wait(520)
      if (v) v.pose = 'idle'
      return
    }
    if (e.k === 'ring') {
      const v = this.views.get(e.u)
      this.danger.removeChildren().forEach((c) => c.destroy())
      const roots = v?.u.enemy === 'anciao_breu', tomb = v?.u.enemy === 'guardiao_lapides', prism = v?.u.enemy === 'colosso_quartzo', bile = v?.u.enemy === 'hidra_podre', frost = v?.u.enemy === 'wyrm_gelo', sun = v?.u.enemy === 'farao_sem_nome'
      if (v) { v.setPose('atk1'); if (!roots && !tomb && !prism && !bile && !frost && !sun) this.bellSwing = 0.25 }
      for (const [x, y] of e.cells) this.flashCell(x, y, roots ? 0x9a6ad8 : tomb ? 0x9affd8 : prism ? 0x8ae8ff : bile ? 0x9aff4a : frost ? 0xbfefff : sun ? 0xffe08a : 0xffc04a)
      if (sun) for (const [i, [x, y]] of e.cells.entries()) { const c = this.g.center(x, y); this.ember(c.x, c.y, i % 2 ? 0xfff0a0 : 0xffa040, 8) }
      if (frost) for (const [i, [x, y]] of e.cells.entries()) { const c = this.g.center(x, y); this.ember(c.x, c.y, i % 2 ? 0xe8f8ff : 0x8ad8ff, 8) }
      if (bile) for (const [i, [x, y]] of e.cells.entries()) { const c = this.g.center(x, y); this.ember(c.x, c.y, i % 2 ? 0x6ad82a : 0xc8ff6a, 8) }
      if (prism) for (const [i, [x, y]] of e.cells.entries()) { const c = this.g.center(x, y); this.ember(c.x, c.y, i % 2 ? 0xb08aff : 0x7ae0ff, 8) }
      if (roots) for (const [x, y] of e.cells) { const c = this.g.center(x, y); this.ember(c.x, c.y, 0x5a3a22, 12) }
      if (tomb) for (const [x, y] of e.cells) { const c = this.g.center(x, y); this.ember(c.x, c.y, 0xcfc8b4, 10); this.ember(c.x, c.y, 0x6ad8b0, 6) }
      this.shake(4)
      this.applyHits(e.hits, next)
      if (v && e.drain?.heal) {
        for (const h of e.hits.filter((h) => h.dmg > 0).slice(0, 3)) { const tv = this.views.get(h.u); if (tv) void this.stream(tv.c.x, tv.c.y - 16, v.c.x, v.c.y - 20, 0xffd27a) }
        this.floatText(v.c.x, v.c.y - v.height - 10, '+' + e.drain.heal + ' vida', 'heal')
      }
      await this.wait(520)
      if (v) { v.pose = 'idle'; v.u = { ...v.u, charge: null } }
      return
    }
    if (e.k === 'goal') return
    if (e.k === 'blink') {
      const v = this.views.get(e.u)
      if (!v) return
      const a = this.g.center(e.from[0], e.from[1]), b = this.g.center(e.to[0], e.to[1])
      this.smoke(a.x, a.y, 0x2a1a3a)
      v.cast()
      await this.tween(160, (t) => { v.c.alpha = 1 - t })
      // rastro: três silhuetas escuras entre a origem e o destino
      for (let i = 1; i <= 3; i++) {
        const g = this.sprite(v.body.label, 0)
        g.scale.set(v.body.scale.x, v.body.scale.y)
        g.tint = 0x3a1a4a
        g.alpha = 0.35
        g.position.set(lerp(a.x, b.x, i / 4), lerp(a.y, b.y, i / 4) + 1)
        this.fx.addChild(g)
        void this.tween(360, (t) => { g.alpha = 0.35 * (1 - t) }).then(() => g.destroy())
      }
      v.place(b.x, b.y)
      const tv = this.views.get(e.target)
      if (tv && tv.c.x !== b.x) v.face(tv.c.x > b.x ? 1 : -1)
      this.smoke(b.x, b.y, 0x2a1a3a)
      await this.tween(180, (t) => { v.c.alpha = t })
      v.u = { ...v.u, x: e.to[0], y: e.to[1], evade: Math.max(1, v.u.evade ?? 0) }
      this.floatText(b.x, b.y - v.height - 4, 'evasão', 'shield')
      v.drawStatus()
      return
    }
    if (e.k === 'summon') {
      const caster = this.views.get(e.u)
      caster?.cast()
      const c = this.g.center(e.unit.x, e.unit.y)
      const foe = e.unit.team === 'enemy'
      const col = foe ? (e.unit.enemy === 'broto' ? 0x9a6ad8 : 0xe0a83e) : 0x5bffb0
      const circle = this.castCircle(c.x, c.y, col, 1.2)
      await this.wait(240)
      const nv = new UnitView(this, e.unit)
      this.views.set(e.unit.id, nv)
      this.units.addChild(nv.c)
      nv.cell(e.unit.x, e.unit.y)
      nv.c.alpha = 0
      for (let i = 0; i < 6; i++) this.ember(c.x + (i - 2.5) * 4, c.y, col, 26)
      await this.tween(420, (t) => { nv.c.alpha = t; nv.body.y = 1 + (1 - easeOut(t)) * 10 })
      nv.body.y = 1
      circle.destroy()
      this.floatText(c.x, c.y - nv.height - 4, foe ? e.unit.name : 'Servo de Ossos', foe ? 'warn' : 'heal')
      await this.wait(160)
      return
    }
    if (e.k === 'poison') {
      const v = this.views.get(e.u)
      if (!v) return
      for (let i = 0; i < 4; i++) this.ember(v.c.x + (i - 1.5) * 4, v.c.y - 10, 0x8fe05a, 14)
      this.floatText(v.c.x, v.c.y - 34, '-' + e.hit.dmg + ' veneno', 'poison')
      v.u = { ...v.u, hp: e.hit.hp, poison: e.hit.poison ? v.u.poison : null }
      v.drawBar()
      v.drawStatus()
      if (e.hit.dmg > 0) await this.hurt(v, e.hit.died)
      return
    }
    if (e.k === 'item') {
      const v = this.views.get(e.u)
      if (!v) return
      v.setPose('atk0')
      await this.wait(200)
      this.burst(v.c.x, v.c.y - 16)
      this.floatText(v.c.x, v.c.y - 34, e.hp ? `+${e.hp} vida` : `+${e.mp} mana`, e.hp ? 'heal' : 'mana')
      await this.wait(380)
      v.pose = 'idle'
      return
    }
    if (e.k === 'telegraph') {
      const v = this.views.get(e.u)
      if (!v) return
      v.setPose('atk0')
      const cells = e.cells
      for (let k = 0; k < 2; k++) {
        const ss = cells.map(([x, y]) => { const t = this.g.top(x, y); const s = this.sprite('charge'); s.position.set(t.x, t.y); s.blendMode = 'add'; this.fx.addChild(s); return s })
        await this.tween(260, (t) => ss.forEach((s) => (s.alpha = 1 - t)))
        ss.forEach((s) => s.destroy())
      }
      const nu = next.units.find((u) => u.id === e.u)
      if (nu) this.syncDanger({ ...next, units: next.units.map((u) => (u.id === e.u ? { ...u, charge: cells } : u)) }, false)
      this.floatText(v.c.x, v.c.y - v.height, !e.ring ? 'vai investir!' : v.u.enemy === 'anciao_breu' ? 'marca as raízes!' : v.u.enemy === 'guardiao_lapides' ? 'Sentença das Lápides!' : v.u.enemy === 'colosso_quartzo' ? 'Feixe Prismático!' : v.u.enemy === 'hidra_podre' ? 'Golfada Corrosiva!' : v.u.enemy === 'wyrm_gelo' ? 'Nevasca!' : v.u.enemy === 'farao_sem_nome' ? 'Julgamento Solar!' : 'prepara a Badalada!', 'warn')
      v.pose = 'idle'
      return
    }
    if (e.k === 'charge') {
      const v = this.views.get(e.u)
      if (!v) return
      this.danger.removeChildren().forEach((c) => c.destroy())
      v.setPose('atk0')
      this.dust(v.c.x, v.c.y)
      for (const [x, y] of e.path) {
        const a = { x: v.c.x, y: v.c.y }, b = this.g.center(x, y)
        if (b.x !== a.x) v.face(b.x > a.x ? 1 : -1)
        await this.tween(90, (t) => v.place(lerp(a.x, b.x, t), lerp(a.y, b.y, t)))
      }
      v.setPose('atk1')
      if (e.hits.length) { this.shake(3); this.applyHits(e.hits, next) }
      await this.wait(360)
      v.pose = 'idle'
      v.u = { ...v.u, charge: null }
      return
    }
  }

  private async playCast(e: Extract<Ev, { k: 'cast' }>, next: Battle) {
    const v = this.views.get(e.u)
    if (!v) return
    const s = SPELLS[e.spell]
    const target = this.g.center(e.x, e.y)
    if (target.x !== v.c.x) v.face(target.x > v.c.x ? 1 : -1)
    const color = ELEMENT_COLOR[s.element ?? 'fisico']
    const spellLike = !s.basic || s.effect !== 'damage'
    let circle: Container | null = null
    if (spellLike && v.u.team === 'ally') { circle = this.castCircle(v.c.x, v.c.y, CLASS_COLOR[v.u.cls ?? ''] ?? color); v.cast() }
    v.pose = 'atk0'
    if (!spellLike || v.u.team !== 'ally') v.setPose('atk0')
    try {
      await this.castBody(e, next, v, s, target, color)
    } finally { circle?.destroy() }
    if (e.drain?.heal) {
      const tv = this.views.get(e.hits[0]?.u)
      if (tv) await this.stream(tv.c.x, tv.c.y - 16, v.c.x, v.c.y - 20, 0x5bffb0)
      this.floatText(v.c.x, v.c.y - 40, '+' + e.drain.heal + ' vida', 'heal')
    }
    if (e.mana) this.floatText(v.c.x, v.c.y - 40, `+${e.mana} ${v.u.cls === 'necromante' ? 'essência' : 'mana (Anel)'}`, 'mana')
    v.pose = 'idle'
  }

  private async castBody(e: Extract<Ev, { k: 'cast' }>, next: Battle, v: UnitView, s: (typeof SPELLS)[keyof typeof SPELLS], target: { x: number; y: number }, color: number) {
    if (s.melee) {
      const a = { x: v.c.x, y: v.c.y }
      const dx = Math.sign(target.x - a.x) * 5, dy = Math.sign(target.y - a.y) * 3
      await this.tween(140, (t) => v.place(a.x + dx * t, a.y + dy * t))
      v.setPose('atk1')
      const sl = this.sprite('slash')
      sl.position.set(target.x, target.y - 14)
      sl.scale.x = v.facing
      if (e.spell === 'punhalada') sl.tint = 0xff5a6a
      if (e.spell === 'garra_ossea') sl.tint = 0xd8ffe8
      this.fx.addChild(sl)
      // golpe crítico: corte de sangue por cima e tremor
      if (e.hits.some((h) => h.crit)) { this.fxSprite('fx_corte_sangue', target.x, target.y - 16, 0.55, 260, v.facing); this.shake(2) }
      if (e.spell === 'espadada') this.fxSprite('fx_brilho_espada', target.x, target.y - 18, 0.6, 220, v.facing)
      this.hits(e, next)
      for (let f = 0; f < 3; f++) { sl.texture = this.tex.slash[f]; await this.wait(70) }
      sl.destroy()
      await this.tween(160, (t) => v.place(a.x + dx * (1 - t), a.y + dy * (1 - t)))
      await this.wait(120)
    } else {
      await this.wait(170)
      v.setPose('atk1')
      const ally = v.u.team === 'ally'
      const orb = ally ? { x: v.c.x + v.facing * 12, y: v.c.y - 32 } : { x: v.c.x + v.facing * 6, y: v.c.y - Math.min(30, v.height - 8) }
      if (e.spell === 'meteoro') {
        for (const [x, y] of e.cells) this.flashCell(x, y, 0xff9a3c)
        const rock = new Graphics().circle(0, 0, 5).fill(0x6a3a24).circle(-1, -1, 3.6).fill(0xff7a2a).circle(-1.5, -1.5, 2).fill(0xffe08a)
        rock.blendMode = 'add'
        this.fx.addChild(rock)
        const sx = target.x + 70, sy = target.y - 150
        await this.tween(420, (t) => {
          const k = t * t
          rock.position.set(lerp(sx, target.x, k), lerp(sy, target.y - 6, k))
          if (Math.random() < 0.7) this.ember(rock.x, rock.y, 0xff9a3c, 8)
        })
        rock.destroy()
        this.explode(target.x, target.y - 4, 0xff7a2a, 30)
        this.shake(4)
        this.hits(e, next)
        await this.wait(460)
      } else if (s.effect === 'curse') {
        for (const [x, y] of e.cells) this.flashCell(x, y, 0xa87ae0)
        for (const h of e.hits) { const t = this.views.get(h.u); if (t) { this.fxSprite('fx_chama_espectral', t.c.x, t.c.y - 16, 0.6, 520, 1, 0xd0a0ff); this.ember(t.c.x, t.c.y - 4, 0xa87ae0, 20) } }
        this.hits(e, next)
        await this.wait(480)
      } else if (e.spell === 'toque_espectral' || e.spell === 'marca_sombria' || e.spell === 'flecha_venenosa' || (e.spell === 'disparo' && v.u.sprite.startsWith('arqueiro')) || e.spell === 'dardo' && v.u.sprite.startsWith('mago')) {
        // projéteis desenhados a partir das referências (efeitos separados do sprite)
        const tv = this.views.get(e.hits[0]?.u)
        const dest = tv ? { x: tv.c.x, y: tv.c.y - 16 } : { x: target.x, y: target.y - 14 }
        const ang = Math.atan2(dest.y - orb.y, dest.x - orb.x)
        const name = e.spell === 'toque_espectral' ? 'fx_mao_espectral' : e.spell === 'dardo' ? 'fx_orbe_arcano' : e.spell === 'marca_sombria' ? 'fx_corte_sangue' : 'fx_flecha_verde'
        const sc = name === 'fx_flecha_verde' ? 0.45 : name === 'fx_mao_espectral' ? 0.42 : 0.38
        const pr = this.sprite(name)
        pr.scale.set(sc)
        pr.position.set(orb.x, orb.y)
        if (name === 'fx_flecha_verde' || name === 'fx_corte_sangue') pr.rotation = ang
        if (e.spell === 'flecha_venenosa') pr.tint = 0xc8ff9a
        this.fx.addChild(pr)
        await this.tween(e.spell === 'toque_espectral' ? 300 : 240, (t) => {
          pr.position.set(lerp(orb.x, dest.x, t), lerp(orb.y, dest.y, t) - Math.sin(t * Math.PI) * 4)
          if (name !== 'fx_flecha_verde' && Math.random() < 0.5) this.ember(pr.x, pr.y, color, 6)
        })
        pr.destroy()
        this.explode(dest.x, dest.y + 4, color, 10)
        this.hits(e, next)
        await this.wait(360)
      } else if (e.spell === 'tempestade') {
        for (const [x, y] of e.cells) this.flashCell(x, y)
        const bolts: Sprite[] = []
        const targets = e.hits.map((h) => this.views.get(h.u)).filter(Boolean) as UnitView[]
        const spots = targets.length ? targets.map((t) => ({ x: t.c.x, y: t.c.y })) : [target]
        for (const p of spots) {
          const b = this.sprite('bolt')
          b.position.set(p.x, p.y + 2)
          b.blendMode = 'add'
          this.fx.addChild(b)
          bolts.push(b)
        }
        for (let f = 0; f < 3; f++) { bolts.forEach((b) => (b.texture = this.tex.bolt[f])); await this.wait(f === 0 ? 120 : 90) }
        bolts.forEach((b) => b.destroy())
        for (const p of spots) this.burst(p.x, p.y - 4)
        this.shake(2)
        this.hits(e, next)
        await this.wait(420)
      } else if (s.effect === 'shield') {
        const ts = e.hits.map((h) => [this.views.get(h.u), h] as const).filter(([t]) => t)
        for (const [t] of ts) t!.shield.visible = true
        await this.tween(380, (k) => { for (const [t] of ts) { t!.shield.alpha = k; t!.shield.scale.set(0.6 + 0.4 * easeOut(k)) } })
        for (const [t, h] of ts) this.floatText(t!.c.x, t!.c.y - 30, '+' + (h.shield ?? 0) + ' escudo', 'shield')
        await this.wait(200)
      } else if (s.effect === 'taunt') {
        const ring = this.sprite('base_gold')
        ring.position.set(v.c.x, v.c.y)
        ring.tint = 0xff6a5a
        this.fx.addChild(ring)
        for (const [x, y] of e.cells) this.flashCell(x, y, 0xff6a5a)
        await this.tween(420, (t) => { ring.alpha = 1 - t; ring.scale.set(1 + t * 2.4) })
        ring.destroy()
        this.hits(e, next)
        await this.wait(300)
      } else if (s.effect === 'heal') {
        for (const h of e.hits) { const t = this.views.get(h.u); if (t) { this.burst(t.c.x, t.c.y - 14); this.fxSprite('fx_cruz_sagrada', t.c.x, t.c.y - 22, 0.5, 520); for (let i = 0; i < 5; i++) this.ember(t.c.x + (i - 2) * 4, t.c.y - 2, 0xfff2c0, 22) } }
        this.hits(e, next)
        await this.wait(380)
      } else if (s.effect === 'seal') {
        for (const [x, y] of e.cells) this.flashCell(x, y, 0xffd774)
        this.syncGround(next)
        this.floatText(target.x, target.y - 20, 'Selo de Vigília', 'heal')
        await this.wait(420)
      } else if (s.shape === 'line') {
        const last = e.cells.at(-1) ?? [e.x, e.y]
        const dest = this.g.center(last[0], last[1])
        const proj = this.sprite('arrow')
        proj.position.set(orb.x, orb.y)
        proj.rotation = Math.atan2(dest.y - 14 - orb.y, dest.x - orb.x)
        this.fx.addChild(proj)
        await this.tween(320, (t) => proj.position.set(lerp(orb.x, dest.x, t), lerp(orb.y, dest.y - 14, t)))
        proj.destroy()
        for (const [x, y] of e.cells) this.flashCell(x, y, 0xe8fbff)
        for (const h of e.hits) { const t = this.views.get(h.u); if (t) this.burst(t.c.x, t.c.y - 6) }
        this.hits(e, next)
        await this.wait(380)
      } else if (e.spell === 'eclipse') {
        for (const [x, y] of e.cells) this.flashCell(x, y, 0xffc04a)
        await this.wait(220)
        for (const h of e.hits) {
          const t = this.views.get(h.u)
          if (!t) continue
          const sl = this.sprite('slash')
          sl.position.set(t.c.x, t.c.y - 14)
          sl.tint = 0xffd774
          this.fx.addChild(sl)
          void (async () => { for (let f = 0; f < 3; f++) { sl.texture = this.tex.slash[f]; await this.wait(70) } sl.destroy() })()
        }
        this.shake(2)
        this.hits(e, next)
        await this.wait(420)
      } else {
        const projName = e.spell === 'lanca_gelo' ? 'ice_shard' : e.spell === 'flecha' || e.spell === 'disparo' ? 'arrow' : e.spell === 'teia' || e.spell === 'teia_mae' ? 'web_shot' : 'dart'
        const proj = this.sprite(projName)
        const tv = this.views.get(e.hits[0]?.u)
        const dest = s.area ? { x: target.x, y: target.y - 8 } : tv ? { x: tv.c.x, y: tv.c.y - 14 } : { x: target.x, y: target.y - 14 }
        proj.position.set(orb.x, orb.y)
        proj.rotation = projName === 'web_shot' ? 0 : Math.atan2(dest.y - orb.y, dest.x - orb.x)
        if (projName === 'dart') proj.blendMode = 'add'
        if (e.spell === 'luz') proj.tint = 0xffe08a
        if (e.spell === 'fagulha') proj.tint = 0xff9a3c
        this.fx.addChild(proj)
        await this.tween(e.spell === 'lanca_gelo' ? 300 : 240, (t) => proj.position.set(lerp(orb.x, dest.x, t), lerp(orb.y, dest.y, t) - Math.sin(t * Math.PI) * (projName === 'web_shot' ? 12 : 6)))
        proj.destroy()
        if (s.area) for (const [x, y] of e.cells) this.flashCell(x, y, 0xe8e8f0)
        if (e.spell === 'lanca_gelo') this.shatter(dest.x, dest.y)
        else if (projName !== 'web_shot') this.burst(dest.x, dest.y + 10)
        this.hits(e, next)
        await this.wait(380)
      }
    }
  }

  private hits(e: Extract<Ev, { k: 'cast' }>, next: Battle) { this.applyHits(e.hits, next); if (e.recoil) this.applyHits(e.recoil, next, 'retaliação') }
  private applyHits(hs: Extract<Ev, { k: 'cast' }>['hits'], next: Battle, label = '') {
    for (const h of hs) {
      const t = this.views.get(h.u)
      if (!t) continue
      const nu = next.units.find((u) => u.id === h.u)
      if (label && h.dmg > 0) this.floatText(t.c.x, t.c.y - 44, label, 'warn')
      if (h.heal) this.floatText(t.c.x, t.c.y - 34, '+' + h.heal + ' vida', 'heal')
      if (h.taunt) this.floatText(t.c.x, t.c.y - t.height, 'provocado · ' + h.taunt + ' turnos', 'warn')
      if (h.resisted) this.floatText(t.c.x, t.c.y - t.height, 'resiste: preparando golpe', 'ice')
      if (h.exposed && h.dmg > 0) this.floatText(t.c.x + 8, t.c.y - 20, 'exposto +50%', 'warn')
      if (h.dodged) { this.floatText(t.c.x, t.c.y - 34, 'esquivou!', 'dodge'); void this.sway(t) }
      if (h.marked) this.floatText(t.c.x, t.c.y - t.height - 6, 'marcado · ' + h.marked, 'crit')
      if (h.cursed) this.floatText(t.c.x, t.c.y - t.height - 6, 'amaldiçoado · ' + h.cursed, 'curse')
      if (h.poison) this.floatText(t.c.x + 6, t.c.y - 22, 'envenenado', 'poison')
      if (h.weak && h.dmg > 0) this.floatText(t.c.x - 8, t.c.y - 22, 'fraqueza', 'warn')
      if (h.resist && h.dmg > 0) this.floatText(t.c.x - 8, t.c.y - 22, 'resiste', 'ice')
      if (h.dmg > 0 || h.absorbed > 0) {
        if (h.dmg > 0) this.floatText(t.c.x, t.c.y - 34, (h.crit ? 'CRÍTICO −' : '-') + h.dmg, h.crit ? 'crit big' : t.u.team === 'enemy' ? 'dmg' : 'hurt')
        if (h.absorbed > 0) this.floatText(t.c.x + 6, t.c.y - 26, 'bloqueou ' + h.absorbed, 'shield')
        if (h.guarded) this.floatText(t.c.x, t.c.y - 20, 'protegido: metade', 'shield')
        void this.hurt(t, h.died)
      }
      t.u = { ...t.u, hp: h.hp, frozen: !!h.frozen, shield: h.shield ?? (nu?.shield ?? t.u.shield), webbed: h.webbed ?? t.u.webbed, marked: nu?.marked, cursed: nu?.cursed, poison: nu?.poison, evade: nu?.evade }
      if (h.frozen) { t.ice.visible = true; this.floatText(t.c.x, t.c.y - 24, 'congelado', 'ice') }
      if (h.webbed && h.hp > 0) { t.web.visible = true; this.floatText(t.c.x, t.c.y - 22, 'teia: −mov.', 'web') }
      t.shield.visible = (nu?.shield ?? 0) > 0 && h.hp > 0
      if (h.taunt || h.resisted) t.u = { ...t.u, taunt: nu?.taunt ?? null }
      t.drawBar()
      t.drawTaunt()
    }
  }

  private async hurt(v: UnitView, died: boolean) {
    const x0 = v.c.x
    v.pose = 'hurt'
    v.setPose('hurt')
    v.body.tint = 0xffb0b0
    await this.tween(200, (t) => { v.c.x = x0 + Math.sin(t * Math.PI * 4) * 1.5 * (1 - t) })
    v.c.x = x0
    v.body.tint = 0xffffff
    if (died) {
      v.dead = true
      v.pose = 'down'
      v.setPose('down')
      v.web.visible = false
      await this.tween(500, (t) => { v.c.alpha = 1 - t * 0.45; v.base.alpha = 1 - t * 0.75 })
      v.bar.clear()
    } else v.pose = 'idle'
  }

  // círculo mágico no chão (anel duplo com runas girando), na cor da classe
  castCircle(x: number, y: number, color: number, size = 1) {
    const c = new Container()
    const g = new Graphics()
    g.ellipse(0, 0, 15 * size, 9 * size).stroke({ color, width: 1, alpha: 0.9 })
    g.ellipse(0, 0, 11 * size, 6.6 * size).stroke({ color, width: 1, alpha: 0.6 })
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; g.rect(Math.cos(a) * 13 * size - 0.5, Math.sin(a) * 7.8 * size - 0.5, 1.5, 1.5).fill({ color, alpha: 0.95 }) }
    c.addChild(g)
    c.position.set(x, y + 1)
    c.blendMode = 'add'
    // logo acima das marcas do chão, abaixo das unidades
    const par = this.ground.parent
    if (par) par.addChildAt(c, par.getChildIndex(this.ground) + 1)
    const t0 = performance.now()
    const step = () => {
      if (c.destroyed) { this.app.ticker.remove(step); return }
      const k = (performance.now() - t0) / 1000
      g.rotation = 0
      g.skew.set(0, 0)
      c.alpha = Math.min(1, k * 5) * (0.75 + Math.sin(k * 12) * 0.25)
      g.scale.set(1 + Math.sin(k * 6) * 0.04)
    }
    this.app.ticker.add(step)
    return c
  }
  // efeito tirado das referências (aditivo), some sozinho
  fxSprite(name: string, x: number, y: number, scale: number, ms: number, flip = 1, tint?: number) {
    if (!this.meta[name] || this.lowFx && ms < 300) return
    const s = this.sprite(name)
    s.scale.set(scale * flip, scale)
    s.position.set(x, y)
    if (tint !== undefined) s.tint = tint
    this.fx.addChild(s)
    void this.tween(ms, (t) => { s.alpha = t < 0.3 ? t / 0.3 : 1 - (t - 0.3) / 0.7; s.y = y - t * 4 }).then(() => s.destroy())
  }
  // partícula simples que sobe e some
  ember(x: number, y: number, color: number, rise = 16) {
    if (this.lowFx && Math.random() < 0.6) return
    const g = new Graphics().rect(0, 0, 1.5, 1.5).fill(color)
    g.position.set(x, y)
    g.blendMode = 'add'
    this.fx.addChild(g)
    const dx = (Math.random() - 0.5) * 8
    void this.tween(420 + Math.random() * 300, (t) => { g.position.set(x + dx * t, y - rise * t); g.alpha = 1 - t }).then(() => g.destroy())
  }
  // explosão: anel que abre + clarão + faíscas
  explode(x: number, y: number, color: number, r: number) {
    const ring = new Graphics().ellipse(0, 0, r, r * 0.6).stroke({ color, width: 2 })
    ring.position.set(x, y)
    ring.blendMode = 'add'
    this.fx.addChild(ring)
    void this.tween(380, (t) => { ring.scale.set(0.3 + easeOut(t) * 0.9); ring.alpha = 1 - t }).then(() => ring.destroy())
    const flash = new Graphics().circle(0, 0, r * 0.5).fill({ color, alpha: 0.6 })
    flash.position.set(x, y - 4)
    flash.blendMode = 'add'
    this.fx.addChild(flash)
    void this.tween(220, (t) => { flash.alpha = 0.6 * (1 - t); flash.scale.set(1 + t) }).then(() => flash.destroy())
    for (let i = 0; i < (this.lowFx ? 4 : 10); i++) {
      const a = (i / 10) * Math.PI * 2
      const g = new Graphics().rect(0, 0, 2, 2).fill(color)
      g.position.set(x, y)
      g.blendMode = 'add'
      this.fx.addChild(g)
      void this.tween(420, (t) => { g.position.set(x + Math.cos(a) * r * 0.8 * t, y + Math.sin(a) * r * 0.45 * t - Math.sin(t * Math.PI) * 6); g.alpha = 1 - t }).then(() => g.destroy())
    }
  }
  // fumaça escura (Passo Sombrio)
  smoke(x: number, y: number, color: number) {
    for (let i = 0; i < 7; i++) {
      const g = new Graphics().circle(0, 0, 3 + Math.random() * 3).fill({ color, alpha: 0.75 })
      g.position.set(x + (Math.random() - 0.5) * 14, y - Math.random() * 20)
      this.fx.addChild(g)
      const y0 = g.y
      void this.tween(460, (t) => { g.alpha = 0.75 * (1 - t); g.scale.set(1 + t); g.y = y0 - t * 8 }).then(() => g.destroy())
    }
  }
  // corrente de partículas de a até b (dreno de vida)
  async stream(ax: number, ay: number, bx: number, by: number, color: number) {
    const n = this.lowFx ? 4 : 9
    const ps = Array.from({ length: n }, () => { const g = new Graphics().rect(0, 0, 2, 2).fill(color); g.blendMode = 'add'; this.fx.addChild(g); return g })
    await this.tween(360, (t) => ps.forEach((g, i) => { const k = Math.max(0, Math.min(1, t * 1.6 - i / n * 0.6)); g.position.set(lerp(ax, bx, k), lerp(ay, by, k) - Math.sin(k * Math.PI) * 10); g.alpha = k > 0 && k < 1 ? 1 : 0 }))
    ps.forEach((g) => g.destroy())
  }
  private async sway(v: UnitView) {
    const x0 = v.c.x
    await this.tween(220, (t) => { v.c.x = x0 - Math.sin(t * Math.PI) * 5 * v.facing })
    v.c.x = x0
  }
  lowFx = false
  setLowFx(v: boolean) {
    this.lowFx = v
    try { localStorage.setItem('mds-lowfx', v ? '1' : '0') } catch { /* sem armazenamento */ }
    const id = this.mapId
    if (id) { this.mapId = null; this.setMap(id) }
  }

  // luz e primeiro plano da região: vinheta escura, folhagem nos cantos e as partículas que o ambiente pede
  atmosphere(m: MapDef) {
    if (m.theme === 'cemiterio') return this.cemAtmosphere(m)
    if (m.theme === 'cristal') return this.criAtmosphere(m)
    if (m.theme === 'pantano') return this.panAtmosphere(m)
    if (m.theme === 'inverno') return this.invAtmosphere(m)
    if (m.theme === 'deserto') return this.desAtmosphere(m)
    if (m.theme !== 'breu') return
    const W = sceneW(m.n), H = sceneH(m.n)
    const amb = m.ambient ?? 'breu'
    // vinheta: anéis de sombra (mais escuro nas bordas); o Coração tem um tom violeta, o charco um verde frio
    const tone = amb === 'coracao' ? 0x12061e : amb === 'charco' ? 0x04100c : 0x050a07
    const vig = new Graphics()
    for (let i = 0; i < 7; i++) {
      const k = 1 - i * 0.075
      vig.rect(-4, -4, W + 8, H + 8).fill({ color: tone, alpha: 0.05 })
      vig.ellipse(W / 2, H * 0.56, W * 0.62 * k, H * 0.6 * k).cut()
    }
    vig.rect(-4, -4, W + 8, H + 8).fill({ color: tone, alpha: amb === 'coracao' ? 0.08 : 0.04 })
    this.front.addChild(vig)
    // feixes de luz atravessando a copa (só no efeito completo)
    if (!this.lowFx) {
      const rays = new Graphics()
      for (const [x, w] of [[W * 0.3, 18], [W * 0.62, 12], [W * 0.78, 9]] as const) rays.poly([x, 0, x + w, 0, x + w + 50, H * 0.75, x + 40, H * 0.75]).fill({ color: amb === 'coracao' ? 0xb08aff : 0xd8f0c0, alpha: 0.035 })
      rays.blendMode = 'add'
      this.front.addChild(rays)
    }
    // folhagem pendurada nos cantos de cima e samambaias nos cantos de baixo
    const c1 = this.sprite('breu_canopy', 0); c1.anchor.set(0, 0); c1.position.set(-6, -4)
    const c2 = this.sprite('breu_canopy', 1); c2.anchor.set(0, 0); c2.scale.x = -1; c2.position.set(W + 6, -4)
    const f1 = this.sprite('breu_fern', 0); f1.position.set(18, H + 4)
    const f2 = this.sprite('breu_fern', 1); f2.scale.x = -1; f2.position.set(W - 18, H + 4)
    this.front.addChild(c1, c2, f1, f2)
    // partículas: folhas caem no bosque inteiro; vaga-lumes no charco (e poucos no resto); esporos no ninho e no Coração
    const n = (full: number) => (this.lowFx ? Math.ceil(full / 4) : full)
    const plan: [Mote['kind'], number][] = amb === 'charco' ? [['fly', n(16)], ['leaf', n(4)]]
      : amb === 'ninho' ? [['spore', n(10)], ['leaf', n(6)], ['fly', n(3)]]
      : amb === 'coracao' ? [['spore', n(16)], ['leaf', n(3)]]
      : [['leaf', n(9)], ['fly', n(6)]]
    for (const [kind, count] of plan) for (let i = 0; i < count; i++) this.spawnMote(kind, W, H, true)
  }
  // Cemitério: vinheta fria, luar azulado, galhos secos e grade de ferro nos cantos, névoa rasteira e almas subindo
  cemAtmosphere(m: MapDef) {
    const W = sceneW(m.n), H = sceneH(m.n)
    const amb = m.ambient
    const tone = amb === 'mausoleu' ? 0x041210 : amb === 'capela' ? 0x120610 : 0x05070f
    const vig = new Graphics()
    for (let i = 0; i < 7; i++) {
      const k = 1 - i * 0.075
      vig.rect(-4, -4, W + 8, H + 8).fill({ color: tone, alpha: 0.055 })
      vig.ellipse(W / 2, H * 0.56, W * 0.62 * k, H * 0.6 * k).cut()
    }
    vig.rect(-4, -4, W + 8, H + 8).fill({ color: 0x0a1020, alpha: 0.06 }) // banho frio de luar
    this.front.addChild(vig)
    if (!this.lowFx) {
      // luar entrando de cima, da esquerda
      const rays = new Graphics()
      for (const [x, w] of [[W * 0.12, 26], [W * 0.34, 14], [W * 0.5, 9]] as const) rays.poly([x, 0, x + w, 0, x + w + 70, H * 0.8, x + 56, H * 0.8]).fill({ color: 0xa8c0ff, alpha: 0.03 })
      rays.blendMode = 'add'
      this.front.addChild(rays)
    }
    const b1 = this.sprite('cem_branches', 0); b1.anchor.set(0, 0); b1.position.set(-4, -4)
    const b2 = this.sprite('cem_branches', 1); b2.anchor.set(0, 0); b2.scale.x = -1; b2.position.set(W + 4, -4)
    const f1 = this.sprite('cem_fence', 0); f1.position.set(30, H + 2)
    const f2 = this.sprite('cem_fence', 1); f2.scale.x = -1; f2.position.set(W - 30, H + 2)
    this.front.addChild(b1, b2, f1, f2)
    const n = (full: number) => (this.lowFx ? Math.ceil(full / 4) : full)
    const plan: [Mote['kind'], number][] = amb === 'capela' ? [['soul', n(5)], ['fog', n(3)]]
      : amb === 'mausoleu' ? [['soul', n(14)], ['fog', n(7)]]
      : amb === 'ossario' ? [['soul', n(9)], ['fog', n(8)]]
      : [['fog', n(9)], ['soul', n(6)]]
    for (const [kind, count] of plan) for (let i = 0; i < count; i++) this.spawnMote(kind, W, H, true)
  }
  // Pântano da Corrupção: vinheta verde-escura, banho doente, barba-de-velho em cima e juncos embaixo,
  // gás verde rasteiro, bolhas subindo e vaga-lumes doentes
  panAtmosphere(m: MapDef) {
    const W = sceneW(m.n), H = sceneH(m.n)
    const amb = m.ambient
    const tone = amb === 'covil' ? 0x081004 : amb === 'fossa' ? 0x0a1404 : 0x060c06
    const vig = new Graphics()
    for (let i = 0; i < 7; i++) {
      const k = 1 - i * 0.075
      vig.rect(-4, -4, W + 8, H + 8).fill({ color: tone, alpha: 0.06 })
      vig.ellipse(W / 2, H * 0.56, W * 0.62 * k, H * 0.6 * k).cut()
    }
    vig.rect(-4, -4, W + 8, H + 8).fill({ color: 0x1a2a08, alpha: 0.05 }) // ar doente
    this.front.addChild(vig)
    if (!this.lowFx) {
      const glow = new Graphics()
      glow.ellipse(W / 2, H * 0.7, W * 0.4, H * 0.2).fill({ color: amb === 'fossa' ? 0x8aff3a : 0x5aa83a, alpha: amb === 'fossa' ? 0.04 : 0.025 })
      glow.blendMode = 'add'
      this.front.addChild(glow)
    }
    const s1 = this.sprite('pan_moss', 0); s1.anchor.set(0, 0); s1.position.set(-4, -4)
    const s2 = this.sprite('pan_moss', 1); s2.anchor.set(0, 0); s2.scale.x = -1; s2.position.set(W + 4, -4)
    const f1 = this.sprite('pan_front', 0); f1.position.set(30, H + 2)
    const f2 = this.sprite('pan_front', 1); f2.scale.x = -1; f2.position.set(W - 30, H + 2)
    this.front.addChild(s1, s2, f1, f2)
    const n = (full: number) => (this.lowFx ? Math.ceil(full / 4) : full)
    const plan: [Mote['kind'], number][] = amb === 'fossa' ? [['fog', n(9)], ['spore', n(14)], ['fly', n(3)]]
      : amb === 'covil' ? [['fog', n(10)], ['spore', n(8)], ['fly', n(4)]]
      : [['fog', n(8)], ['fly', n(8)], ['spore', n(5)]]
    for (const [kind, count] of plan) for (let i = 0; i < count; i++) this.spawnMote(kind, W, H, true)
  }
  // Montanhas do Inverno Eterno: vinheta azul-noite, luz fria de cima, pingentes de gelo em cima e neve embaixo,
  // neve caindo com vento, névoa branca rasteira e (no fortim) brasas dos braseiros
  invAtmosphere(m: MapDef) {
    const W = sceneW(m.n), H = sceneH(m.n)
    const amb = m.ambient
    const tone = amb === 'pico' ? 0x060a1a : 0x070a14
    const vig = new Graphics()
    for (let i = 0; i < 7; i++) {
      const k = 1 - i * 0.075
      vig.rect(-4, -4, W + 8, H + 8).fill({ color: tone, alpha: 0.055 })
      vig.ellipse(W / 2, H * 0.56, W * 0.62 * k, H * 0.6 * k).cut()
    }
    vig.rect(-4, -4, W + 8, H + 8).fill({ color: 0x1a2a4a, alpha: 0.05 }) // frio
    this.front.addChild(vig)
    if (!this.lowFx) {
      const glow = new Graphics()
      glow.ellipse(W / 2, H * 0.2, W * 0.5, H * 0.18).fill({ color: amb === 'pico' ? 0x6ac8b0 : 0x9ab8ff, alpha: 0.03 }) // aurora / luz da lua
      glow.blendMode = 'add'
      this.front.addChild(glow)
    }
    const s1 = this.sprite('inv_icicles', 0); s1.anchor.set(0, 0); s1.position.set(-4, -4)
    const s2 = this.sprite('inv_icicles', 1); s2.anchor.set(0, 0); s2.scale.x = -1; s2.position.set(W + 4, -4)
    const f1 = this.sprite('inv_front', 0); f1.position.set(30, H + 2)
    const f2 = this.sprite('inv_front', 1); f2.scale.x = -1; f2.position.set(W - 30, H + 2)
    this.front.addChild(s1, s2, f1, f2)
    const n = (full: number) => (this.lowFx ? Math.ceil(full / 4) : full)
    const plan: [Mote['kind'], number][] = amb === 'pico' ? [['snow', n(34)], ['fog', n(6)]]
      : amb === 'fortim' ? [['snow', n(18)], ['fog', n(5)], ['spore', n(4)]]
      : amb === 'geleira' ? [['snow', n(24)], ['fog', n(8)], ['glint', n(6)]]
      : [['snow', n(26)], ['fog', n(6)]]
    for (const [kind, count] of plan) for (let i = 0; i < count; i++) this.spawnMote(kind, W, H, true)
  }
  // Deserto dos Reis Perdidos: lá fora, vinheta de entardecer e sol baixo, areia soprada pelo vento e ar tremendo;
  // dentro das tumbas, escuro quente com poeira dourada caindo e o brilho roxo do trono
  desAtmosphere(m: MapDef) {
    const W = sceneW(m.n), H = sceneH(m.n)
    const amb = m.ambient
    const inside = amb === 'galeria' || amb === 'camara'
    const tone = inside ? 0x0c0604 : 0x140804
    const vig = new Graphics()
    for (let i = 0; i < 7; i++) {
      const k = 1 - i * 0.075
      vig.rect(-4, -4, W + 8, H + 8).fill({ color: tone, alpha: inside ? 0.07 : 0.05 })
      vig.ellipse(W / 2, H * 0.56, W * 0.62 * k, H * 0.6 * k).cut()
    }
    vig.rect(-4, -4, W + 8, H + 8).fill({ color: inside ? 0x2a1608 : 0x4a2008, alpha: 0.05 }) // calor
    this.front.addChild(vig)
    if (!this.lowFx) {
      const glow = new Graphics()
      if (amb === 'camara') glow.ellipse(W / 2, H * 0.3, W * 0.3, H * 0.16).fill({ color: 0xb07aff, alpha: 0.04 })
      else glow.ellipse(W * 0.3, H * 0.18, W * 0.5, H * 0.2).fill({ color: inside ? 0xffb050 : 0xff9a40, alpha: inside ? 0.025 : 0.045 }) // sol baixo
      glow.blendMode = 'add'
      this.front.addChild(glow)
    }
    const s1 = this.sprite('des_top', 0); s1.anchor.set(0, 0); s1.position.set(-4, -4)
    const s2 = this.sprite('des_top', 1); s2.anchor.set(0, 0); s2.scale.x = -1; s2.position.set(W + 4, -4)
    const f1 = this.sprite('des_front', 0); f1.position.set(30, H + 2)
    const f2 = this.sprite('des_front', 1); f2.scale.x = -1; f2.position.set(W - 30, H + 2)
    this.front.addChild(s1, s2, f1, f2)
    const n = (full: number) => (this.lowFx ? Math.ceil(full / 4) : full)
    const plan: [Mote['kind'], number][] = amb === 'dunas' ? [['sand', n(30)], ['fog', n(4)]]
      : amb === 'oasis' ? [['sand', n(16)], ['fly', n(4)]]
      : amb === 'galeria' ? [['dust', n(10)], ['glint', n(6)]]
      : [['dust', n(8)], ['spore', n(8)]]
    for (const [kind, count] of plan) for (let i = 0; i < count; i++) this.spawnMote(kind, W, H, true)
  }
  // Minas de Cristal: vinheta escura, brilho azul e lilás vindo de baixo, estalactites e lascas nos cantos,
  // cristais cintilando e poeira caindo do teto
  criAtmosphere(m: MapDef) {
    const W = sceneW(m.n), H = sceneH(m.n)
    const amb = m.ambient
    const tone = amb === 'colosso' ? 0x040c16 : amb === 'geodo' ? 0x03101a : 0x07060c
    const vig = new Graphics()
    for (let i = 0; i < 7; i++) {
      const k = 1 - i * 0.075
      vig.rect(-4, -4, W + 8, H + 8).fill({ color: tone, alpha: 0.06 })
      vig.ellipse(W / 2, H * 0.56, W * 0.62 * k, H * 0.6 * k).cut()
    }
    this.front.addChild(vig)
    if (!this.lowFx) {
      // luz dos cristais subindo do chão (aditiva, bem fraca)
      const glow = new Graphics()
      glow.ellipse(W / 2, H * 0.72, W * 0.42, H * 0.22).fill({ color: amb === 'geodo' ? 0x3a9ac8 : 0x6a7aff, alpha: 0.035 })
      glow.ellipse(W * 0.5, H * 0.62, W * 0.25, H * 0.14).fill({ color: 0x9ae8ff, alpha: 0.03 })
      glow.blendMode = 'add'
      this.front.addChild(glow)
    }
    const s1 = this.sprite('cri_stalactites', 0); s1.anchor.set(0, 0); s1.position.set(-4, -4)
    const s2 = this.sprite('cri_stalactites', 1); s2.anchor.set(0, 0); s2.scale.x = -1; s2.position.set(W + 4, -4)
    const f1 = this.sprite('cri_front', 0); f1.position.set(30, H + 2)
    const f2 = this.sprite('cri_front', 1); f2.scale.x = -1; f2.position.set(W - 30, H + 2)
    this.front.addChild(s1, s2, f1, f2)
    const n = (full: number) => (this.lowFx ? Math.ceil(full / 4) : full)
    const plan: [Mote['kind'], number][] = amb === 'colosso' ? [['glint', n(16)], ['dust', n(8)]]
      : amb === 'geodo' ? [['glint', n(12)], ['dust', n(4)]]
      : [['glint', n(9)], ['dust', n(9)]]
    for (const [kind, count] of plan) for (let i = 0; i < count; i++) this.spawnMote(kind, W, H, true)
  }
  spawnMote(kind: Mote['kind'], W: number, H: number, anywhere: boolean, cfg?: MoteCfg) {
    let s: Container
    if (kind === 'rain') {
      // gota de chuva: risco fino caindo em diagonal
      const g = new Graphics()
      g.rect(-0.5, -3, 1, 6).fill({ color: cfg?.color ?? 0x9ab8e0, alpha: 0.55 })
      g.rotation = 0.18
      s = g
    } else if (kind === 'ember') {
      const g = new Graphics()
      const color = cfg?.color ?? 0xff8a3a
      g.circle(0, 0, 2.2).fill({ color, alpha: 0.18 }).rect(-0.5, -0.5, 1, 1).fill({ color: 0xffe0a0, alpha: 0.95 })
      g.blendMode = 'add'
      s = g
    } else if (cfg?.color !== undefined && kind !== 'leaf') {
      // efeito do editor com cor própria (neve, areia, poeira, névoa, vaga-lumes, esporos, almas, brilhos)
      const g = new Graphics()
      const color = cfg.color
      if (kind === 'fog') { const rx = 34 + Math.random() * 30; for (const [k, a] of [[1, 0.035], [0.7, 0.04], [0.4, 0.045]] as const) g.ellipse(0, 0, rx * k, 7 * k + 2).fill({ color, alpha: a }) }
      else if (kind === 'snow' || kind === 'sand' || kind === 'dust') g.rect(-0.5, -0.5, Math.random() < 0.3 ? 2 : 1, 1).fill({ color, alpha: 0.85 })
      else { g.circle(0, 0, 3).fill({ color, alpha: 0.12 }).circle(0, 0, 1.6).fill({ color, alpha: 0.35 }).rect(-0.5, -0.5, 1, 1).fill({ color: 0xffffff, alpha: 0.9 }); g.blendMode = 'add' }
      s = g
    } else if (kind === 'sand') {
      // grão de areia soprado de lado, às vezes um risco comprido
      const g = new Graphics()
      const streak = Math.random() < 0.25
      g.rect(-0.5, -0.5, streak ? 5 : 1, 1).fill({ color: Math.random() < 0.5 ? 0xe8c080 : 0xc89858, alpha: streak ? 0.35 : 0.75 })
      s = g
    } else if (kind === 'snow') {
      const g = new Graphics()
      const big = Math.random() < 0.3
      g.rect(-0.5, -0.5, big ? 2 : 1, big ? 2 : 1).fill({ color: 0xeef4ff, alpha: big ? 0.9 : 0.7 })
      s = g
    } else if (kind === 'dust') {
      const g = new Graphics()
      g.rect(-0.5, -0.5, 1, 1).fill({ color: MAPS[this.mapId as MapId]?.theme === 'deserto' ? 0xe8c070 : 0xb8b0c8, alpha: 0.5 })
      s = g
    } else if (kind === 'fog') {
      const g = new Graphics()
      const rx = 34 + Math.random() * 30
      const gas = MAPS[this.mapId as MapId]?.theme === 'pantano' // no pântano a névoa é gás verde
      const haze = MAPS[this.mapId as MapId]?.theme === 'deserto' // nas dunas, poeira quente
      for (const [k, a] of [[1, 0.035], [0.7, 0.04], [0.4, 0.045]] as const) g.ellipse(0, 0, rx * k, 7 * k + 2).fill({ color: gas ? 0x8ac85a : haze ? 0xd8a060 : 0x9aa8c0, alpha: gas ? a * 1.2 : a })
      s = g
    } else if (kind === 'leaf') {
      s = this.sprite('leaf', Math.floor(Math.random() * 3))
    } else {
      const g = new Graphics()
      const color = kind === 'fly' ? 0xd8ff7a : kind === 'spore' && MAPS[this.mapId as MapId]?.theme === 'inverno' ? 0xffa04a : kind === 'spore' && this.mapId === 'camara' ? 0xc08aff : kind === 'glint' && this.mapId === 'galeria' ? 0xffd27a : kind === 'soul' ? 0x8affe0 : kind === 'glint' ? (Math.random() < 0.5 ? 0x9ae8ff : 0xd0b0ff) : this.mapId === 'coracao' ? 0xc8a8ff : MAPS[this.mapId as MapId]?.theme === 'pantano' ? 0xb8ff5a : 0x9affc8
      g.circle(0, 0, 3).fill({ color, alpha: 0.12 }).circle(0, 0, 1.6).fill({ color, alpha: 0.35 }).rect(-0.5, -0.5, 1, 1).fill({ color: 0xffffff, alpha: 0.9 })
      g.blendMode = 'add'
      s = g
    }
    const m: Mote = {
      s, kind, age: 0, ph: Math.random() * 6.28, cfg,
      vx: kind === 'sand' ? 30 + Math.random() * 30 : kind === 'snow' ? 8 + Math.random() * 10 : kind === 'leaf' ? 6 + Math.random() * 8 : kind === 'fog' ? 3 + Math.random() * 4 : kind === 'glint' ? (Math.random() - 0.5) * 1.5 : kind === 'dust' ? (Math.random() - 0.5) * 2 : (Math.random() - 0.5) * 6,
      vy: kind === 'sand' ? 1 + Math.random() * 3 : kind === 'snow' ? 9 + Math.random() * 9 : kind === 'leaf' ? 10 + Math.random() * 8 : kind === 'dust' ? 6 + Math.random() * 6 : kind === 'glint' ? (Math.random() - 0.5) * 1.5 : kind === 'spore' ? -4 - Math.random() * 5 : kind === 'soul' ? -6 - Math.random() * 6 : kind === 'fog' ? 0 : (Math.random() - 0.5) * 4,
      life: kind === 'leaf' ? 9000 + Math.random() * 6000 : kind === 'fog' ? 14000 + Math.random() * 8000 : 6000 + Math.random() * 7000,
    }
    if (kind === 'rain') { m.vx = -22 - Math.random() * 6; m.vy = 150 + Math.random() * 40; m.life = 2500 }
    if (kind === 'ember') { m.vx = (Math.random() - 0.5) * 6; m.vy = -10 - Math.random() * 10; m.life = 4000 + Math.random() * 4000 }
    if (cfg) { m.vx *= cfg.speed; m.vy *= cfg.speed }
    // névoa nasce à esquerda e se arrasta rente ao chão (metade de baixo da cena)
    if (kind === 'fog') s.position.set(anywhere ? Math.random() * W : -50, H * 0.4 + Math.random() * H * 0.55)
    else if (kind === 'rain') s.position.set(Math.random() * (W + 40), anywhere ? Math.random() * H : -8)
    else if (kind === 'ember') s.position.set(Math.random() * W, anywhere ? 30 + Math.random() * (H - 30) : H - Math.random() * 20)
    else s.position.set(anywhere || kind !== 'sand' ? Math.random() * W - (kind === 'snow' && !anywhere ? 40 : 0) : -8, kind === 'sand' ? H * 0.25 + Math.random() * H * 0.75 : kind === 'leaf' || kind === 'dust' || kind === 'snow' ? (anywhere ? Math.random() * H : -6) : (anywhere ? 40 + Math.random() * (H - 50) : H - 10 - Math.random() * 30))
    if (anywhere) m.age = Math.random() * m.life * 0.6
    this.ambient.addChild(s)
    this.motes.push(m)
  }
  tickMotes(dt: number, now: number) {
    if (!this.motes.length) return
    const W = sceneW(this.g.n), H = sceneH(this.g.n)
    const step = Math.min(dt, 50) / 1000
    for (let i = this.motes.length - 1; i >= 0; i--) {
      const m = this.motes[i]
      m.age += dt
      const s = m.s
      if (m.kind === 'leaf') {
        s.x += (m.vx + Math.sin(now / 600 + m.ph) * 10) * step
        s.y += m.vy * step
        s.rotation = Math.sin(now / 400 + m.ph) * 0.8
      } else {
        s.x += (m.vx + Math.sin(now / 900 + m.ph) * 5) * step
        s.y += (m.vy + Math.cos(now / 1100 + m.ph) * 3) * step
        // vaga-lume pisca; névoa entra e sai devagar; esporo e alma somem devagar
        s.alpha = m.kind === 'rain' ? 0.8 : m.kind === 'ember' ? Math.min(1, (m.life - m.age) / 1200) * (0.6 + 0.4 * Math.sin(now / 120 + m.ph)) : m.kind === 'fog' ? Math.min(1, m.age / 3000, (m.life - m.age) / 3000) : m.kind === 'glint' ? Math.max(0, Math.sin(now / 260 + m.ph)) ** 6 : m.kind === 'dust' ? 0.6 : m.kind === 'snow' ? 0.85 : m.kind === 'sand' ? 0.8 : m.kind === 'fly' ? 0.35 + 0.65 * Math.max(0, Math.sin(now / 380 + m.ph)) : Math.min(1, (m.life - m.age) / 1500, m.age / 800)
      }
      if (m.cfg) s.alpha *= m.cfg.opacity
      if (m.age > m.life || s.y > H + 8 || s.y < -10 || s.x > W + 60 || s.x < (m.kind === 'fog' ? -80 : -10)) {
        s.destroy()
        this.motes.splice(i, 1)
        this.spawnMote(m.kind, W, H, false, m.cfg)
      }
    }
  }

  private flashCell(x: number, y: number, tint = 0xffffff) {
    const t = this.g.top(x, y)
    const s = this.sprite('hl', this.meta.hl.names!.indexOf('aoe'))
    s.position.set(t.x, t.y)
    s.blendMode = 'add'
    s.tint = tint
    this.fx.addChild(s)
    void this.tween(520, (k) => { s.alpha = 1 - k }).then(() => s.destroy())
  }
  private burst(x: number, y: number) {
    const s = this.sprite('spark')
    s.position.set(x, y)
    s.blendMode = 'add'
    this.fx.addChild(s)
    void (async () => { for (let f = 0; f < 4; f++) { s.texture = this.tex.spark[f]; await this.wait(60) } s.destroy() })()
  }
  private dust(x: number, y: number) {
    const s = this.sprite('dust')
    s.position.set(x, y)
    this.fx.addChild(s)
    void (async () => { for (let f = 0; f < 3; f++) { s.texture = this.tex.dust[f]; await this.wait(80) } s.destroy() })()
  }
  private shatter(x: number, y: number) {
    for (let i = 0; i < 6; i++) {
      const g = new Graphics().rect(0, 0, 2, 2).fill(i % 2 ? 0xe8fbff : 0x8fe6ff)
      g.position.set(x, y)
      this.fx.addChild(g)
      const a = (i / 6) * Math.PI * 2
      void this.tween(380, (t) => { g.position.set(x + Math.cos(a) * 10 * t, y + Math.sin(a) * 6 * t + t * t * 8); g.alpha = 1 - t }).then(() => g.destroy())
    }
  }
  private shake(px: number) {
    const x0 = this.root.x, y0 = this.root.y
    void this.tween(220, (t) => {
      const k = (1 - t) * px * this.scale * 0.5
      this.root.position.set(x0 + Math.round(Math.sin(t * 40) * k), y0 + Math.round(Math.cos(t * 33) * k))
    }).then(() => this.root.position.set(x0, y0))
  }
}
export { WALL_H }
