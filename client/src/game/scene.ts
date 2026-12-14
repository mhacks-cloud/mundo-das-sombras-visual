// Tabuleiro isométrico em PixiJS: cenário de cada região e da vila, peças, destaques e animações.
import { Application, Assets, Container, Sprite, Texture, Rectangle, Graphics, TextureStyle } from 'pixi.js'
import { TW, TH, WALL_H, originOf, sceneW, sceneH } from '../../../shared/layout.ts'
import { MAPS, charAt, tileAt, type MapId, type MapDef } from '../../../shared/maps.ts'
import { SPELLS } from '../../../shared/data.ts'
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
const easeOut = (t: number) => 1 - (1 - t) * (1 - t)
const ALLY_SHEETS = new Set(['mage', 'mage_guest', 'mage_verde', 'warrior', 'merchant', 'scout', 'smith',
  ...['paladin', 'ranger', 'cleric'].flatMap((c) => [c, c + '_azul', c + '_verde'])])

// geometria para um tabuleiro n x n
const geo = (n: number) => {
  const o = originOf(n)
  const top = (gx: number, gy: number) => ({ x: o.x + ((gx - gy) * TW) / 2, y: o.y + ((gx + gy) * TH) / 2 })
  return {
    n, o, top,
    center: (gx: number, gy: number) => { const t = top(gx, gy); return { x: t.x, y: t.y + TH / 2 } },
    toCell: (x: number, y: number) => {
      const dx = (x - o.x) / (TW / 2), dy = (y - o.y) / (TH / 2)
      return { x: Math.floor((dx + dy) / 2), y: Math.floor((dy - dx) / 2) }
    },
    inside: (x: number, y: number) => x >= 0 && y >= 0 && x < n && y < n,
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
    this.shield = scene.sprite('shield')
    this.ice = scene.sprite('ice_block')
    this.web = scene.sprite('web')
    this.taunt = scene.sprite('taunt')
    this.taunt.visible = false
    this.shield.visible = false
    this.ice.visible = false
    this.web.visible = false
    this.c.addChild(this.shadow, this.base, this.web, this.body, this.ice, this.shield, this.bar, this.taunt, this.pips)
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
    this.c.zIndex = y * 10 + (this.u.team === 'ally' ? 1 : 0)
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
  drawTaunt() {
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
  place(px: number, py: number) { this.c.position.set(px, py); this.c.zIndex = py * 10 + 2 }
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
    this.root.addChild(this.floor, this.ground, this.danger, this.beacon, this.hl, this.marks, this.units, this.fx)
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
      for (const g of this.glows) g.alpha = 0.75 + Math.sin(now / 90 + g.x) * 0.12 + Math.sin(now / 37 + g.y) * 0.08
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
      if (acc > 260) { acc = 0; wf = (wf + 1) % 4; for (const w of this.waterTiles) w.texture = this.tex.water[wf] }
    })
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
    // folha fina (recortada das referências): guarda os pixels originais e só reduz pelo CSS, no tamanho do mundo
    const k = m.scale * scale
    const pad = Math.round(m.fw * 0.12)
    c.width = m.fw - 2 * pad
    c.height = m.fh
    ctx.drawImage(this.images[name], sx + pad, sy, m.fw - 2 * pad, m.fh, 0, 0, m.fw - 2 * pad, m.fh)
    c.style.width = Math.round(c.width * k) + 'px'
    c.style.height = Math.round(c.height * k) + 'px'
    return c
  }

  // ------------------------------------------------------------ cenário
  setMap(id: MapId) {
    if (this.mapId === id) return
    this.mapId = id
    this.setBeacon([])
    for (const c of [this.floor, this.ground, this.danger, this.hl, this.marks, this.fx]) c.removeChildren().forEach((x) => x.destroy({ children: true }))
    for (const p of this.props) p.destroy({ children: true })
    this.props = []
    this.clearUnits()
    this.glows = []
    this.waterTiles = []
    this.bell = null
    this.vbell = null
    this.levers.clear()
    this.g = geo(MAPS[id].n)
    const built = this.terrain(MAPS[id], this.g, true)
    this.floor.addChild(built.floor)
    for (const p of built.props) { this.units.addChild(p); this.props.push(p) }
    this.layout()
  }
  clearUnits() {
    for (const v of this.views.values()) v.c.destroy({ children: true })
    this.views.clear()
    for (const a of this.actors) a.c.destroy({ children: true })
    this.actors = []
  }

  // monta o chão, as paredes, a água, as luzes e os objetos de um mapa
  terrain(m: MapDef, g: Geo, live: boolean): { floor: Container; props: Container[] } {
    const floor = new Container()
    const props: Container[] = []
    const theme = m.theme
    const walls = this.sprite(theme === 'cripta' ? 'walls' : 'walls_' + theme)
    walls.anchor.set(0, 0)
    walls.position.set(0, this.meta[theme === 'cripta' ? 'walls' : 'walls_' + theme].y ?? 0)
    floor.addChild(walls)
    const fl = (name: string, gx: number, gy: number, mod = 0) => {
      const t = g.top(gx, gy)
      const s = this.sprite(name, (gx * 7 + gy * 13 + gx * gy + mod) % this.meta[name].frames)
      s.position.set(t.x, t.y)
      floor.addChild(s)
      return s
    }
    for (let gy = 0; gy < m.n; gy++)
      for (let gx = 0; gx < m.n; gx++) {
        const ch = charAt(m, gx, gy)
        const tile = tileAt(m, gx, gy)
        let water = false
        if (theme === 'cripta') {
          if (tile === 'water' || tile === 'bridge') { const w = fl('water', gx, gy); if (live) this.waterTiles.push(w); water = true }
          else fl('floor', gx, gy)
        } else if (theme === 'vila') {
          fl(ch === '.' || ch === 'o' && (gx + gy) % 3 === 0 ? 'floor_vila' : ch === 't' || ch === 'g' ? 'trail_vila' : 'grass_vila', gx, gy)
        } else {
          fl('floor_' + theme, gx, gy)
          if (ch === 'r' || ch === 'C') fl('rail', gx, gy)
          if (theme === 'fundicao' && ch === 'f') fl('forge_plate', gx, gy)
        }
        const lastRow = gy === m.n - 1, lastCol = gx === m.n - 1
        if (theme === 'cripta') {
          if (lastRow) { const s = this.sprite('slab_l', (gx + gy) % 4); const t = g.top(gx, gy); s.position.set(t.x - 16, t.y + 10); floor.addChild(s) }
          if (lastCol) { const s = this.sprite('slab_r', water ? 4 : (gx * 3 + gy) % 4); const t = g.top(gx, gy); s.position.set(t.x, t.y + 10); floor.addChild(s) }
        } else {
          if (lastRow) { const s = this.sprite('slab_l_' + theme, (gx + gy) % 4); const t = g.top(gx, gy); s.position.set(t.x - 16, t.y + 10); floor.addChild(s) }
          if (lastCol) { const s = this.sprite('slab_r_' + theme, (gx * 3 + gy) % 4); const t = g.top(gx, gy); s.position.set(t.x, t.y + 10); floor.addChild(s) }
        }
      }
    if (theme === 'cripta') {
      const bt = g.top(4, 4)
      const bridge = this.sprite('bridge')
      bridge.position.set(bt.x, bt.y)
      floor.addChild(bridge)
      const bc = g.center(0, 0)
      const frame = this.sprite('bell_frame')
      frame.position.set(bc.x, bc.y + 4)
      const bell = this.sprite('bell')
      bell.position.set(bc.x, bc.y + 4 - 46 + 11)
      floor.addChild(frame, bell)
      if (live) this.bell = bell
    }
    // luzes nas paredes
    for (const l of m.lights) {
      const along = l.at * 16
      const x = l.wall === 'L' ? g.o.x - along : g.o.x + along
      const y = g.o.y + along * 0.625 - 24
      const color = l.kind === 'blue' ? 0x5fd6f0 : l.kind === 'lamp' ? 0xffc04a : 0xff9a3c
      const glow = new Graphics()
      for (const [r, a] of [[30, 0.05], [21, 0.06], [13, 0.08]]) glow.circle(0, 0, r).fill({ color, alpha: a })
      glow.position.set(x, y - 14)
      glow.blendMode = 'add'
      if (live) this.glows.push(glow)
      floor.addChild(glow)
      if (l.kind === 'lamp') { const s = this.sprite('lantern'); s.position.set(x, y - 18); floor.addChild(s) }
      else {
        const sc = this.sprite('sconce')
        sc.position.set(x, y)
        floor.addChild(sc)
        floor.addChild(live ? this.anim(l.kind === 'blue' ? 'flame_blue' : 'flame', x, y - 10, 9, Math.floor(Math.random() * 4)) : Object.assign(this.sprite(l.kind === 'blue' ? 'flame_blue' : 'flame', 1), { x, y: y - 10 }))
      }
    }
    for (const gl of m.glows ?? []) {
      const c = g.center(gl.x, gl.y)
      const glow = new Graphics()
      for (const [r, a] of [[gl.r, 0.06], [gl.r * 0.7, 0.07], [gl.r * 0.4, 0.09]]) glow.circle(0, 0, r).fill({ color: gl.color, alpha: a })
      glow.position.set(c.x, c.y + (gl.dy ?? 0))
      glow.blendMode = 'add'
      if (live) this.glows.push(glow)
      props.push(Object.assign(glow, { zIndex: 999999 }))
    }
    // objetos com profundidade (ordenados junto com as peças)
    for (const p of m.props) {
      const kind = p.kind === 'village_bell' && this.bellFixed ? 'village_bell_new' : p.kind
      const s = this.sprite(kind, p.frame ?? 0)
      if (live && p.kind === 'lever') this.levers.set(p.x + ',' + p.y, s)
      if (live && p.kind === 'village_bell') this.vbell = s
      const anchorTop = p.kind === 'workshop' || p.kind === 'stall'
      const pos = anchorTop ? g.top(p.x, p.y) : g.center(p.x, p.y)
      s.position.set(pos.x, pos.y)
      const zc = g.center(...(p.z ?? [p.x, p.y]))
      s.zIndex = zc.y * 10 + 5
      props.push(s)
    }
    return { floor, props }
  }

  // imagem do cenário de uma região (com as criaturas nas posições de entrada) para o quadro de caças
  snapshot(id: MapId, units: { sprite: string; x: number; y: number; ally?: boolean }[] = []): HTMLCanvasElement {
    const m = MAPS[id]
    const g = geo(m.n)
    const box = new Container()
    const built = this.terrain(m, g, false)
    box.addChild(built.floor)
    const top = new Container()
    top.sortableChildren = true
    box.addChild(top)
    for (const p of built.props) top.addChild(p)
    for (const u of units) {
      const c = g.center(u.x, u.y)
      const b = this.sprite(u.ally ? 'base_blue' : 'base_red')
      b.position.set(c.x, c.y)
      b.zIndex = c.y * 10
      const s = this.sprite(u.sprite)
      s.position.set(c.x, c.y + 3)
      s.zIndex = c.y * 10 + 1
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
      // tela de baixa densidade: só múltiplos inteiros de pixel físico, senão as linhas ficam desiguais
      if (int >= 1) s = int
    } else if (int >= 1 && int / dev >= 0.92) s = int
    else if (half >= 1 && half / dev >= 0.94) s = half
    s = Math.max(0.5, s)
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
    st.on('pointerdown', (e) => {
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
      if (!down) return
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
        const fires = e.cells.map(([x, y]) => { const c = this.g.center(x, y); const s = this.anim('forge_fire', c.x, c.y, 12, (x + y) % 3); s.blendMode = 'add'; s.zIndex = c.y * 10 + 3; this.units.addChild(s); return s })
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
      if (v) { v.setPose('atk1'); this.bellSwing = 0.25 }
      for (const [x, y] of e.cells) this.flashCell(x, y, 0xffc04a)
      this.shake(4)
      this.applyHits(e.hits, next)
      await this.wait(520)
      if (v) { v.pose = 'idle'; v.u = { ...v.u, charge: null } }
      return
    }
    if (e.k === 'goal') return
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
      this.floatText(v.c.x, v.c.y - v.height, e.ring ? 'prepara a Badalada!' : 'vai investir!', 'warn')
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
    v.pose = 'atk0'
    v.setPose('atk0')
    if (s.melee) {
      const a = { x: v.c.x, y: v.c.y }
      const dx = Math.sign(target.x - a.x) * 5, dy = Math.sign(target.y - a.y) * 3
      await this.tween(140, (t) => v.place(a.x + dx * t, a.y + dy * t))
      v.setPose('atk1')
      const sl = this.sprite('slash')
      sl.position.set(target.x, target.y - 14)
      sl.scale.x = v.facing
      this.fx.addChild(sl)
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
      if (e.spell === 'tempestade') {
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
        for (const h of e.hits) { const t = this.views.get(h.u); if (t) this.burst(t.c.x, t.c.y - 14) }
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
    if (e.mana) this.floatText(v.c.x, v.c.y - 40, `+${e.mana} mana (Anel)`, 'mana')
    v.pose = 'idle'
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
      if (h.dmg > 0 || h.absorbed > 0) {
        if (h.dmg > 0) this.floatText(t.c.x, t.c.y - 34, '-' + h.dmg, t.u.team === 'enemy' ? 'dmg' : 'hurt')
        if (h.absorbed > 0) this.floatText(t.c.x + 6, t.c.y - 26, 'bloqueou ' + h.absorbed, 'shield')
        if (h.guarded) this.floatText(t.c.x, t.c.y - 20, 'protegido: metade', 'shield')
        void this.hurt(t, h.died)
      }
      t.u = { ...t.u, hp: h.hp, frozen: !!h.frozen, shield: h.shield ?? (nu?.shield ?? t.u.shield), webbed: h.webbed ?? t.u.webbed }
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
