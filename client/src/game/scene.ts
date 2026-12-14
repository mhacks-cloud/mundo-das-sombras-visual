// Tabuleiro isométrico em PixiJS: cenário, peças, destaques e animações de eventos.
import { Application, Assets, Container, Sprite, Texture, Rectangle, Graphics, TextureStyle } from 'pixi.js'
import { N, SCENE_W, SCENE_H, ORIGIN, cellTop, cellCenter, screenToCell, inBounds, isCanal, BRIDGE } from '../../../shared/layout.ts'
import { SPELLS } from '../../../shared/data.ts'
import type { Battle, Ev, Unit, XY } from '../../../shared/rules.ts'

TextureStyle.defaultOptions.scaleMode = 'nearest'

interface Meta { file: string; fw: number; fh: number; frames: number; ax: number; ay: number; names?: string[]; x?: number; y?: number }
type Pose = 'idle0' | 'idle1' | 'walk0' | 'walk1' | 'atk0' | 'atk1' | 'hurt' | 'down'

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const easeOut = (t: number) => 1 - (1 - t) * (1 - t)

class UnitView {
  c = new Container()
  base: Sprite
  body: Sprite
  bar = new Graphics()
  shield: Sprite
  ice: Sprite
  pose: 'idle' | 'walk' | 'atk0' | 'atk1' | 'hurt' | 'down' = 'idle'
  phase = Math.random() * 1000
  facing: 1 | -1 = 1
  natural: 1 | -1
  dead = false
  u: Unit
  scene: Scene
  constructor(scene: Scene, u: Unit) {
    this.scene = scene
    this.u = u
    this.natural = u.sprite === 'skeleton' ? -1 : 1
    this.base = scene.sprite(u.team === 'ally' ? 'base_blue' : 'base_red')
    const sheet = u.sprite === 'mage' && u.owner && u.owner !== scene.hostId ? 'mage_guest' : u.sprite
    this.body = scene.sprite(sheet)
    this.body.label = sheet
    this.shield = scene.sprite('shield')
    this.ice = scene.sprite('ice_block')
    this.shield.visible = false
    this.ice.visible = false
    this.c.addChild(this.base, this.body, this.ice, this.shield, this.bar)
    this.body.y = 3
    this.ice.y = 4
    this.shield.y = 5
  }
  setPose(p: Pose) { this.body.texture = this.scene.frame(this.body.label, p) }
  place(x: number, y: number) {
    this.c.position.set(x, y)
    this.c.zIndex = y * 10 + (this.u.team === 'ally' ? 1 : 0)
  }
  cell(gx: number, gy: number) { const p = cellCenter(gx, gy); this.place(p.x, p.y) }
  face(dir: 1 | -1) { this.facing = dir; this.body.scale.x = dir * this.natural }
  sync(u: Unit) {
    this.u = u
    this.face(u.facing)
    this.shield.visible = u.shield > 0 && u.hp > 0
    this.ice.visible = u.frozen && u.hp > 0
    this.drawBar()
    if (u.hp <= 0 && !this.dead) { this.dead = true; this.pose = 'down'; this.setPose('down'); this.base.alpha = 0.25 }
    if (u.hp > 0 && this.dead) { this.dead = false; this.pose = 'idle'; this.base.alpha = 1; this.c.alpha = 1 }
  }
  drawBar() {
    const u = this.u
    this.bar.clear()
    if (u.hp <= 0 || u.hp >= u.hpMax) return
    const w = 14, y = -38 + (u.sprite === 'skeleton' ? 4 : 0)
    this.bar.rect(-w / 2 - 1, y - 1, w + 2, 4).fill(0x140c1c)
    this.bar.rect(-w / 2, y, w, 2).fill(0x3a1a22)
    this.bar.rect(-w / 2, y, Math.max(1, Math.round((w * u.hp) / u.hpMax)), 2).fill(u.team === 'ally' ? 0x5fb0ff : 0xe2404e)
  }
  tick(now: number) {
    if (this.dead) return
    if (this.pose === 'idle') this.setPose(Math.floor((now + this.phase) / 520) % 2 ? 'idle1' : 'idle0')
    else if (this.pose === 'walk') this.setPose(Math.floor(now / 110) % 2 ? 'walk1' : 'walk0')
  }
}

export interface Highlights { range?: XY[]; aoe?: XY[]; path?: XY[]; move?: XY | null; reach?: XY[]; cursor?: XY | null; ally?: XY[] }

export class Scene {
  app = new Application()
  root = new Container()
  floor = new Container()
  hl = new Container()
  marks = new Container()
  units = new Container()
  fx = new Container()
  meta: Record<string, Meta> = {}
  tex: Record<string, Texture[]> = {}
  views = new Map<string, UnitView>()
  hostId = ''
  scale = 1
  el!: HTMLElement
  bell!: Sprite
  glows: Graphics[] = []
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
    await Promise.all(Object.entries(this.meta).map(async ([name, m]) => {
      const t = (await Assets.load(base + m.file)) as Texture
      t.source.scaleMode = 'nearest'
      this.tex[name] = Array.from({ length: m.frames }, (_, i) => new Texture({ source: t.source, frame: new Rectangle(i * m.fw, 0, m.fw, m.fh) }))
    }))
    this.app.stage.addChild(this.root)
    this.root.addChild(this.floor, this.hl, this.marks, this.units, this.fx)
    this.units.sortableChildren = true
    this.build()
    this.layout()
    this.app.renderer.on('resize', () => this.layout())
    // zoom do navegador ou troca de monitor mudam a densidade: refaz a resolução para manter o pixel nítido
    window.addEventListener('resize', () => {
      const d = Math.min(window.devicePixelRatio || 1, 3)
      if (Math.abs(d - this.app.renderer.resolution) > 0.01) { this.app.renderer.resolution = d; this.app.resize() }
    })
    this.input()
    this.app.ticker.add(() => {
      const now = performance.now()
      for (const v of this.views.values()) v.tick(now)
      for (const g of this.glows) g.alpha = 0.75 + Math.sin(now / 90 + g.x) * 0.12 + Math.sin(now / 37 + g.y) * 0.08
      if (this.bell) this.bell.rotation = Math.sin(now / 900) * 0.025 + this.bellSwing * Math.sin(now / 160)
      this.bellSwing *= 0.985
    })
  }
  bellSwing = 0

  sprite(name: string, frame = 0) {
    const m = this.meta[name]
    const s = new Sprite(this.tex[name][frame])
    s.anchor.set(m.ax / m.fw, m.ay / m.fh)
    return s
  }
  frame(name: string, pose: string) {
    const m = this.meta[name]
    return this.tex[name][Math.max(0, m.names?.indexOf(pose) ?? 0)]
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

  // ------------------------------------------------------------ cenário fixo
  build() {
    const walls = this.sprite('walls')
    walls.anchor.set(0, 0)
    walls.position.set(0, this.meta.walls.y ?? 0)
    this.floor.addChild(walls)
    const waterTiles: Sprite[] = []
    for (let gy = 0; gy < N; gy++)
      for (let gx = 0; gx < N; gx++) {
        const t = cellTop(gx, gy)
        if (isCanal(gx, gy)) {
          const w = this.sprite('water')
          w.position.set(t.x, t.y)
          waterTiles.push(w)
          this.floor.addChild(w)
        } else {
          const f = this.sprite('floor', (gx * 7 + gy * 13 + gx * gy) % this.meta.floor.frames)
          f.position.set(t.x, t.y)
          this.floor.addChild(f)
        }
        if (gy === N - 1) { const s = this.sprite('slab_l', (gx + gy) % 4); s.position.set(t.x - 16, t.y + 10); this.floor.addChild(s) }
        if (gx === N - 1) { const s = this.sprite('slab_r', isCanal(gx, gy) ? 4 : (gx * 3 + gy) % 4); s.position.set(t.x, t.y + 10); this.floor.addChild(s) }
      }
    // água: todos os trechos trocam de quadro juntos (o padrão é contínuo entre casas)
    let wf = 0
    setInterval(() => { wf = (wf + 1) % 4; for (const w of waterTiles) w.texture = this.tex.water[wf] }, 260)
    const bt = cellTop(BRIDGE.x, BRIDGE.y)
    const bridge = this.sprite('bridge')
    bridge.position.set(bt.x, bt.y)
    this.floor.addChild(bridge)
    // sino ao fundo
    const bc = cellCenter(0, 0)
    const frame = this.sprite('bell_frame')
    frame.position.set(bc.x, bc.y + 4)
    this.bell = this.sprite('bell')
    this.bell.position.set(bc.x, bc.y + 4 - 46 + 11)
    this.floor.addChild(frame, this.bell)
    // tochas com brilho trêmulo
    for (const [x, y] of [[ORIGIN.x - 72, ORIGIN.y + 21], [ORIGIN.x + 72, ORIGIN.y + 21]]) {
      const g = new Graphics()
      for (const [r, a] of [[30, 0.05], [21, 0.06], [13, 0.08]]) g.circle(0, 0, r).fill({ color: 0xff9a3c, alpha: a })
      g.position.set(x, y - 14)
      g.blendMode = 'add'
      this.glows.push(g)
      this.floor.addChild(g)
      const sc = this.sprite('sconce')
      sc.position.set(x, y)
      this.floor.addChild(sc)
      this.floor.addChild(this.anim('flame', x, y - 10, 9, Math.floor(Math.random() * 4)))
    }
  }

  layout() {
    const dpr = this.app.renderer.resolution
    const w = this.el.clientWidth, h = this.el.clientHeight
    const dev = Math.min((w * dpr) / SCENE_W, (h * dpr) / SCENE_H)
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
    this.root.position.set(Math.round((w * dpr - SCENE_W * s) / 2) / dpr, Math.round((h * dpr - SCENE_H * s) / 2) / dpr)
  }

  // posição (px CSS dentro do #board) de um ponto da cena
  toCss(x: number, y: number) { return { x: this.root.x + x * this.scale, y: this.root.y + y * this.scale } }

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
        if (Math.abs(p.x - b.x) <= 9 && p.y <= b.y + 4 && p.y >= b.y - 34) return [v.u.x, v.u.y]
      }
      const c = screenToCell(p.x, p.y)
      return inBounds(c.x, c.y) ? [c.x, c.y] : null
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

  // ------------------------------------------------------------ estado
  sync(b: Battle) {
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
        const t = cellTop(x, y)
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
    const t = cellTop(x, y)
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
  tween(ms: number, fn: (t: number) => void) {
    ms = ms / this.speed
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
        const a = { x: v.c.x, y: v.c.y }, b = cellCenter(x, y)
        if (b.x !== a.x) v.face(b.x > a.x ? 1 : -1)
        await this.tween(190, (t) => v.place(lerp(a.x, b.x, t), lerp(a.y, b.y, t) - Math.sin(t * Math.PI) * 1.5))
      }
      v.pose = 'idle'
      v.u = { ...v.u, x: e.path.at(-1)![0], y: e.path.at(-1)![1] }
      return
    }
    if (e.k === 'turn') {
      const v = this.views.get(e.u)
      if (v) {
        const ring = this.sprite('base_gold')
        ring.position.set(v.c.x, v.c.y)
        this.fx.addChild(ring)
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
    if (e.k === 'end') { if (e.status === 'victory') this.bellSwing = 0.18; await this.wait(600); return }
    if (e.k === 'cast') return this.playCast(e, next)
  }

  private async playCast(e: Extract<Ev, { k: 'cast' }>, next: Battle) {
    const v = this.views.get(e.u)
    if (!v) return
    const s = SPELLS[e.spell]
    const target = cellCenter(e.x, e.y)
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
      const orb = { x: v.c.x + v.facing * 12, y: v.c.y - 32 }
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
      } else if (e.spell === 'barreira') {
        const t = this.views.get(e.hits[0]?.u)
        if (t) {
          t.shield.visible = true
          await this.tween(380, (k) => { t.shield.alpha = k; t.shield.scale.set(0.6 + 0.4 * easeOut(k)) })
          this.floatText(t.c.x, t.c.y - 30, '+' + (e.hits[0].shield ?? 0) + ' escudo', 'shield')
        }
        await this.wait(200)
      } else {
        const proj = this.sprite(e.spell === 'lanca_gelo' ? 'ice_shard' : 'dart')
        const tv = this.views.get(e.hits[0]?.u)
        const dest = tv ? { x: tv.c.x, y: tv.c.y - 14 } : { x: target.x, y: target.y - 14 }
        proj.position.set(orb.x, orb.y)
        proj.rotation = Math.atan2(dest.y - orb.y, dest.x - orb.x)
        if (e.spell !== 'lanca_gelo') proj.blendMode = 'add'
        this.fx.addChild(proj)
        await this.tween(e.spell === 'lanca_gelo' ? 300 : 240, (t) => proj.position.set(lerp(orb.x, dest.x, t), lerp(orb.y, dest.y, t) - Math.sin(t * Math.PI) * 6))
        proj.destroy()
        if (e.spell === 'lanca_gelo') this.shatter(dest.x, dest.y)
        else this.burst(dest.x, dest.y + 10)
        this.hits(e, next)
        await this.wait(380)
      }
    }
    v.pose = 'idle'
  }

  private hits(e: Extract<Ev, { k: 'cast' }>, next: Battle) {
    for (const h of e.hits) {
      const t = this.views.get(h.u)
      if (!t) continue
      const nu = next.units.find((u) => u.id === h.u)
      if (h.dmg > 0 || h.absorbed > 0) {
        if (h.dmg > 0) this.floatText(t.c.x, t.c.y - 34, '-' + h.dmg, t.u.team === 'enemy' ? 'dmg' : 'hurt')
        if (h.absorbed > 0) this.floatText(t.c.x + 6, t.c.y - 26, 'bloqueou ' + h.absorbed, 'shield')
        void this.hurt(t, h.died)
      }
      t.u = { ...t.u, hp: h.hp, frozen: !!h.frozen, shield: h.shield ?? (nu?.shield ?? t.u.shield) }
      if (h.frozen) { t.ice.visible = true; this.floatText(t.c.x, t.c.y - 24, 'congelado', 'ice') }
      t.shield.visible = (nu?.shield ?? 0) > 0 && h.hp > 0
      t.drawBar()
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
      await this.tween(500, (t) => { v.c.alpha = 1 - t * 0.45; v.base.alpha = 1 - t * 0.75 })
      v.bar.clear()
    } else v.pose = 'idle'
  }

  private flashCell(x: number, y: number) {
    const t = cellTop(x, y)
    const s = this.sprite('hl', this.meta.hl.names!.indexOf('aoe'))
    s.position.set(t.x, t.y)
    s.blendMode = 'add'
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
