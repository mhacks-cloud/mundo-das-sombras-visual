// Editor de Mundo (só administradores): edita os mapas do jogo dentro do próprio cenário isométrico.
// Piso por casa (pincel, borracha, balde, substituir, copiar/colar área, altura), colisão independente do visual,
// objetos com posição livre ou na grade, NPCs, pontos de criaturas, luzes, efeitos, portais e entradas.
// Tudo vira um documento (shared/mapdoc.ts) que o servidor valida, guarda como rascunho com histórico e publica.
import './editor.css'
import { Container, Graphics, Text } from 'pixi.js'
import { MAPS, TILE, type Npc, type Portal, type Spot, type Entry } from '../../../shared/maps.ts'
import {
  compile, LAYERS, LAYER_NAMES, OBJECT_LAYERS, FLAT_LAYERS, CATEGORIES, CATEGORY_NAMES, assetCategory, defaultLayer, blocksByDefault,
  COLLISION_BRUSHES, EFFECT_TYPES, EFFECT_NAMES, NPC_ROLES, NPC_ROLE_NAMES, ESSENTIAL_NPCS, THEMES, THEME_NAMES, AMBIENTS, resizeDoc, defaultFloorKey, regionOfMap,
  type MapDoc, type MapObject, type MapLight, type SpawnPoint, type LayerId, type CategoryId, type ObjectLayer, type Theme, type EffectType,
} from '../../../shared/mapdoc.ts'
import { REGIONS, ENEMIES, REGION_ORDER, type RegionId } from '../../../shared/data.ts'
import { ZONE_BY_ID } from '../../../shared/catalog.ts'
import type { Scene, CustomAsset, Actor } from '../game/scene.ts'

type XY = [number, number]
export interface EditorHost {
  scene: Scene
  token(): string | null
  toast(text: string, err?: boolean): void
  assets(): CustomAsset[]
  setAssets(list: CustomAsset[]): Promise<void>
  close(): void
  testExplore(doc: MapDoc): void
  testArena(id: string, region: string, first: boolean): void
}
interface MapInfo {
  id: string; name: string; kind: 'arena' | 'explore'; region: string; levels: [number, number]; n: number; theme: Theme; builtin: boolean
  draftRev: number; publishedRev: number; draftEdited: boolean; publishedEdited: boolean; unpublished: boolean; updatedAt: number | null; publishedAt: number | null
  useFor: string | null; entries: { id: string; name: string }[]
}
type SelKind = 'obj' | 'light' | 'npc' | 'spawn' | 'portal' | 'entry' | 'spot'
interface SelItem { k: SelKind; id: string }
type Tool = 'select' | 'brush' | 'eraser' | 'fill' | 'replace' | 'area' | 'height' | 'collision' | 'object' | 'npc' | 'spawn' | 'light' | 'portal' | 'entry' | 'spot'
type CellEdit = { what: 'spawnAt' | 'spawnArea' | 'portal' | 'spot' | 'npcTap' | 'npcPatrol' | 'npcStand' | 'enemyZone' | 'goal' | 'hero' | 'ally' | 'allies'; id?: string; idx?: number }
interface Mark { item: SelItem; x: number; y: number; r: number }

const KEY = '~editor'
const OVERLAY = /^(plank_|rail$|forge_plate$|slab_des$)/
const TOOLS: { id: Tool; name: string; key?: string; icon: string; tip: string }[] = [
  { id: 'select', name: 'Selecionar', key: 'V', icon: '➤', tip: 'Seleciona, move (arraste) e agrupa (Shift ou arraste no vazio)' },
  { id: 'brush', name: 'Pincel', key: 'B', icon: '✎', tip: 'Pinta o piso escolhido no catálogo (clique e arraste)' },
  { id: 'eraser', name: 'Borracha', key: 'E', icon: '⌫', tip: 'Apaga o piso de cima (ou volta o terreno ao padrão do tema)' },
  { id: 'fill', name: 'Balde', icon: '◧', tip: 'Preenche a região contínua com o mesmo piso' },
  { id: 'replace', name: 'Substituir', icon: '⇄', tip: 'Troca todo piso igual ao clicado pelo escolhido' },
  { id: 'area', name: 'Área', icon: '⬚', tip: 'Seleciona uma área de casas para copiar (Ctrl+C) e colar (Ctrl+V)' },
  { id: 'height', name: 'Altura', icon: '▲', tip: 'Clique sobe a casa; botão direito ou Shift desce' },
  { id: 'collision', name: 'Colisão', icon: '▦', tip: 'Pinta o que é andável ou bloqueado, sem mexer no visual' },
  { id: 'portal', name: 'Portal', icon: '◈', tip: 'Cria um portal (caçadas ou outro mapa) na casa clicada' },
  { id: 'entry', name: 'Entrada', icon: '⚑', tip: 'Cria um ponto de entrada/saída do mapa' },
  { id: 'spot', name: 'Interação', icon: 'ⓘ', tip: 'Cria uma área de interação (texto, loja, oficina ou caçadas)' },
]
const LIGHT_PRESETS: { id: string; name: string; light: Partial<MapLight> }[] = [
  { id: 'quente', name: 'Luz quente', light: { kind: 'glow', color: 0xffb04a, radius: 26, intensity: 1, opacity: 1, flicker: 1 } },
  { id: 'tocha', name: 'Tocha', light: { kind: 'torch', color: 0xff9a3c, radius: 30, intensity: 1, opacity: 1, flicker: 1 } },
  { id: 'lampiao', name: 'Lampião', light: { kind: 'lamp', color: 0xffc04a, radius: 30, intensity: 1, opacity: 1, flicker: 0.6 } },
  { id: 'azul', name: 'Chama azul', light: { kind: 'blue', color: 0x5fd6f0, radius: 30, intensity: 1, opacity: 1, flicker: 1 } },
  { id: 'magia', name: 'Brilho mágico', light: { kind: 'glow', color: 0xb27cff, radius: 22, intensity: 1.3, opacity: 1, flicker: 2 } },
  { id: 'lua', name: 'Luar frio', light: { kind: 'glow', color: 0x9ab8ff, radius: 40, intensity: 0.8, opacity: 0.8, flicker: 0.3 } },
]
const EFFECT_DEFAULT: Record<EffectType, { count: number; color?: number }> = {
  neblina: { count: 6 }, chuva: { count: 60 }, neve: { count: 40 }, vagalumes: { count: 14 }, folhas: { count: 10 }, brasas: { count: 18 },
  magia: { count: 16, color: 0xb27cff }, areia: { count: 30 }, poeira: { count: 20 }, esporos: { count: 14 }, almas: { count: 8 },
}
const KIND_NAMES: Record<string, string> = { rascunho: 'Rascunho salvo', autosave: 'Salvamento automático', publicacao: 'Publicação', backup: 'Cópia da versão publicada', migracao: 'Convertido do jogo', criacao: 'Criação', importacao: 'Importação', restauracao: 'Restauração', exclusao: 'Exclusão' }

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v))
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0')
const same = (a: XY, b: XY) => a[0] === b[0] && a[1] === b[1]
const has = (list: XY[] | undefined, c: XY) => !!list?.some((x) => same(x, c))
const toggle = (list: XY[], c: XY) => { const i = list.findIndex((x) => same(x, c)); if (i >= 0) list.splice(i, 1); else list.push([c[0], c[1]]) }
const when = (t: number | null) => (t ? new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—')

export class WorldEditor {
  host: EditorHost
  scene: Scene
  el: HTMLElement
  maps: MapInfo[] = []
  info: MapInfo | null = null
  id = ''
  doc!: MapDoc
  rev = 0
  dirty = false
  saving = false
  undoStack: string[] = []
  redoStack: string[] = []
  tool: Tool = 'select'
  brush = { tile: 'floor_breu', layer: 'terreno' as 'terreno' | 'piso', size: 1, coll: '.' }
  placing: { kind: 'object' | 'npc' | 'spawn' | 'light'; name: string } | null = null
  sel: SelItem[] = []
  cellEdit: CellEdit | null = null
  area: { x0: number; y0: number; x1: number; y1: number } | null = null
  clip: { kind: 'tiles'; w: number; h: number; t: string[][]; f: string[][]; hh: number[][]; r: string[][] } | { kind: 'items'; objs: MapObject[]; lights: MapLight[] } | null = null
  grid = true
  snap = true
  showColl = false
  hidden = new Set<LayerId>()
  locked = new Set<LayerId>()
  cat: CategoryId = 'pisos'
  search = ''
  hover: XY | null = null
  hoverPos = { x: 0, y: 0 }
  marks: Mark[] = []
  npcViews = new Map<string, Actor>()
  drag: { mode: 'move' | 'marquee' | 'paint' | 'pan' | 'area'; sx: number; sy: number; gx: number; gy: number; start: { x: number; y: number }; orig: string; moved: boolean; vx: number; vy: number } | null = null
  marquee: { x0: number; y0: number; x1: number; y1: number } | null = null
  frame = 0
  hoverG = new Graphics()
  autosave: ReturnType<typeof setInterval> | null = null
  open = false

  constructor(host: EditorHost) {
    this.host = host
    this.scene = host.scene
    this.el = document.createElement('div')
    this.el.id = 'editor'
    this.el.hidden = true
    document.body.appendChild(this.el)
    this.el.addEventListener('click', (e) => this.onClick(e))
    this.el.addEventListener('change', (e) => this.onChange(e))
    this.el.addEventListener('input', (e) => { const t = e.target as HTMLInputElement; if (t.dataset.search !== undefined) { this.search = t.value; this.renderCatalog() } })
    document.addEventListener('keydown', (e) => this.onKey(e), true)
    window.addEventListener('beforeunload', (e) => { if (this.open && this.dirty) e.preventDefault() })
  }

  // ------------------------------------------------------------ abrir e fechar
  async show(mapId?: string) {
    this.open = true
    this.el.hidden = false
    document.body.classList.add('mode-editor')
    this.scene.editor = {
      down: (p, e) => this.down(p, e), move: (p, e) => this.move(p, e), up: (p, e) => this.up(p, e), wheel: (e) => this.wheel(e),
    }
    this.scene.view = { zoom: 1, x: 0, y: 0 }
    this.scene.app.resize(); this.scene.layout()
    this.renderShell()
    try {
      await this.loadList()
      const want = mapId && this.maps.some((m) => m.id === mapId) ? mapId : this.id || 'vila'
      if (this.id === want && this.doc) this.renderAll()
      else await this.loadMap(want)
    } catch (e) { this.fail(e) }
    this.autosave ??= setInterval(() => { if (this.open && this.dirty && !this.saving) void this.save(true) }, 30_000)
  }
  private async exit() {
    if (this.dirty && !(await this.askSave())) return
    this.hide()
    this.host.close()
  }
  hide() {
    this.open = false
    this.el.hidden = true
    document.body.classList.remove('mode-editor')
    this.scene.editor = null
    this.scene.hidden.clear()
    for (const c of [this.scene.edUnder, this.scene.edOver]) c.removeChildren().forEach((x) => x.destroy({ children: true }))
    this.scene.view = { zoom: 1, x: 0, y: 0 }
    this.scene.app.resize(); this.scene.layout()
  }

  // ------------------------------------------------------------ servidor
  private async api(method: string, path: string, body?: unknown, raw?: Blob): Promise<any> {
    const r = await fetch('/api/editor/' + path, {
      method,
      headers: { authorization: 'Bearer ' + (this.host.token() ?? ''), ...(raw ? { 'content-type': 'image/png' } : body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
    })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) throw Object.assign(new Error(j.error ?? 'Erro ' + r.status), { details: j.details, status: r.status })
    return j
  }
  private fail(e: unknown) {
    const err = e as Error & { details?: unknown }
    const list = Array.isArray(err.details) ? (err.details as string[]) : []
    if (list.length > 1) this.modal(`<h2>Não foi possível concluir</h2><p>${esc(err.message.split(':')[0])}:</p><ul class="ed-errors">${list.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><div class="ed-btns"><button data-act="closeModal" class="ed-btn">Entendi</button></div>`)
    else this.host.toast(err.message ?? String(e), true)
  }
  private async loadList() {
    const r = await this.api('GET', 'maps')
    this.maps = r.maps
    await this.host.setAssets(r.assets)
    this.renderTop()
  }
  private async loadMap(id: string) {
    const r = await this.api('GET', 'maps/' + encodeURIComponent(id))
    this.id = id
    this.info = r.info
    this.doc = r.draft
    this.rev = r.info.draftRev
    this.dirty = false
    this.undoStack = []
    this.redoStack = []
    this.sel = []
    this.cellEdit = null
    this.area = null
    this.scene.view = { zoom: 1, x: 0, y: 0 }
    this.renderAll()
  }

  // ------------------------------------------------------------ alterações, desfazer e refazer
  private before() {
    this.undoStack.push(JSON.stringify(this.doc))
    if (this.undoStack.length > 120) this.undoStack.shift()
    this.redoStack = []
  }
  private changed(panel = false) {
    this.dirty = true
    this.render()
    if (panel) this.renderProps()
    this.renderStatus()
  }
  private undo() {
    const s = this.undoStack.pop()
    if (!s) return this.host.toast('Nada para desfazer')
    this.redoStack.push(JSON.stringify(this.doc))
    this.doc = JSON.parse(s)
    this.pruneSel()
    this.changed(true)
  }
  private redo() {
    const s = this.redoStack.pop()
    if (!s) return this.host.toast('Nada para refazer')
    this.undoStack.push(JSON.stringify(this.doc))
    this.doc = JSON.parse(s)
    this.pruneSel()
    this.changed(true)
  }
  private pruneSel() { this.sel = this.sel.filter((s) => !!this.itemOf(s)) }

  // ------------------------------------------------------------ salvar, publicar, testar
  async save(auto = false) {
    if (this.saving || !this.doc) return false
    this.saving = true
    this.renderStatus()
    try {
      const r = await this.api('PUT', `maps/${encodeURIComponent(this.id)}/draft`, { doc: this.doc, autosave: auto, baseRev: this.rev })
      this.rev = r.rev
      this.info = r.info
      this.dirty = false
      if (!auto) this.host.toast('Rascunho salvo')
      this.updateInfo(r.info)
      return true
    } catch (e) {
      if (!auto) this.fail(e)
      else this.host.toast('Salvamento automático falhou: ' + (e as Error).message, true)
      return false
    } finally { this.saving = false; this.renderStatus() }
  }
  private async publish() {
    if (this.dirty && !(await this.save())) return
    if (!(await this.confirm(`Publicar <b>${esc(this.doc.name)}</b>?`, 'Os jogadores passam a ver este mapa na hora. A versão publicada atual fica guardada no histórico e pode ser restaurada.', 'Publicar'))) return
    try {
      const r = await this.api('POST', `maps/${encodeURIComponent(this.id)}/publish`)
      this.updateInfo(r.info)
      this.host.toast(`Publicado (versão ${r.publishedRev})`)
    } catch (e) { this.fail(e) }
  }
  private updateInfo(info: MapInfo) {
    this.info = info
    const i = this.maps.findIndex((m) => m.id === info.id)
    if (i >= 0) this.maps[i] = info
    else this.maps.push(info)
    this.renderTop()
    this.renderStatus()
  }
  private async test() {
    if (this.dirty && !(await this.save())) return
    if (this.doc.kind === 'explore') { this.hide(); this.host.testExplore(clone(this.doc)); return }
    const def = this.doc.useFor ?? regionOfMap(this.id) ?? 'trilha'
    const html = `<h2>Testar ${esc(this.doc.name)}</h2>
      <p>O teste usa o rascunho salvo. Você luta normalmente, com colisões, criaturas e combate de verdade, mas <b>nenhuma recompensa é concedida</b> (XP, ouro, itens) e poções não são gastas.</p>
      <label class="ed-f"><span>Regras da região</span><select data-m="region">${REGION_ORDER.map((r) => `<option value="${r}" ${r === def ? 'selected' : ''}>${esc(REGIONS[r].name)} (nv. ${REGIONS[r].levels.join('–')})</option>`).join('')}</select></label>
      <label class="ed-c"><input type="checkbox" data-m="first"> Simular a primeira vitória (pontos “só na primeira vez”)</label>
      <div class="ed-btns"><button class="ed-btn alt" data-act="closeModal">Cancelar</button><button class="ed-btn" data-act="runTest">Testar agora</button></div>`
    this.modal(html)
  }

  // ------------------------------------------------------------ desenho
  render() {
    if (!this.doc || this.frame) return
    this.frame = requestAnimationFrame(() => { this.frame = 0; this.draw() })
  }
  private draw() {
    const sc = this.scene
    const m = compile(this.doc)
    m.id = KEY
    MAPS[KEY] = m
    sc.hidden = new Set(this.hidden)
    sc.setMap(KEY, true)
    sc.clearUnits()
    this.npcViews.clear()
    if (!this.hidden.has('npcs')) for (const n of this.doc.npcs) this.npcViews.set(n.id, sc.actor(n.sprite, n.x, n.y, { facing: n.facing }))
    this.drawOverlay()
  }
  private cellPoly(g: Graphics, x: number, y: number, inset = 0) {
    const t = this.scene.g.top(x, y)
    const w = 16 - inset * 1.6, h = 10 - inset
    g.poly([t.x, t.y + inset, t.x + w, t.y + 10, t.x, t.y + 20 - inset, t.x - w, t.y + 10])
    return g
  }
  private drawOverlay() {
    const sc = this.scene
    for (const c of [sc.edUnder, sc.edOver]) c.removeChildren().forEach((x) => x.destroy({ children: true }))
    this.hoverG = new Graphics()
    this.marks = []
    const d = this.doc, n = d.n
    const under = new Graphics()
    if (this.grid) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) this.cellPoly(under, x, y).stroke({ color: 0xffffff, alpha: 0.13, width: 0.5 })
    // visão de colisão: verde andável, vermelho bloqueado, azul interação, amarelo criaturas, roxo portal
    const coll = (this.showColl || this.tool === 'collision' || !!this.cellEdit) && !this.hidden.has('colisoes')
    // por cima de tudo (casas bloqueadas costumam estar sob uma construção ou árvore)
    const top = new Graphics()
    if (coll) {
      const under = top
      const rows = compile(d).rows
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const t = TILE[rows[y][x]] ?? 'floor'
        const walk = t === 'floor' || t === 'bridge'
        this.cellPoly(under, x, y, 1).fill({ color: walk ? 0x37d46a : 0xe03a3a, alpha: walk ? 0.22 : t === 'low' || t === 'water' ? 0.3 : 0.42 })
        if (rows[y][x] === 'f' || rows[y][x] === 'K') this.cellPoly(under, x, y, 3).stroke({ color: 0xff9a3c, width: 1 })
      }
      const yellow: XY[] = [...d.enemyZone, ...d.spawns.flatMap((s) => s.at)]
      if (d.kind === 'arena') yellow.push(d.hero, d.ally, ...d.allies)
      for (const c of yellow) this.cellPoly(under, c[0], c[1], 2).fill({ color: 0xffd23a, alpha: 0.28 })
      for (const c of [...d.spots.flatMap((s) => s.cells), ...d.npcs.flatMap((p) => [p.stand, ...(p.tap ?? [])])]) this.cellPoly(under, c[0], c[1], 2).fill({ color: 0x3a8cff, alpha: 0.32 })
      for (const c of d.portals.flatMap((p) => p.cells)) this.cellPoly(under, c[0], c[1], 1).fill({ color: 0xb04aff, alpha: 0.42 })
      for (const c of d.goal ?? []) this.cellPoly(under, c[0], c[1], 4).stroke({ color: 0xffffff, width: 1, alpha: 0.8 })
    }
    if (this.cellEdit) for (const c of this.editCells()) this.cellPoly(top, c[0], c[1], 1).fill({ color: 0x4af0ff, alpha: 0.45 }).stroke({ color: 0x4af0ff, width: 1 })
    // casas sendo editadas (área de criatura, casas do portal…)
    if (this.area) {
      const { x0, y0, x1, y1 } = this.area
      for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) this.cellPoly(under, x, y, 1).fill({ color: 0xffffff, alpha: 0.18 })
    }
    sc.edUnder.addChild(under)
    const over = new Container()
    over.addChild(top)
    // marcadores: entradas, portais, pontos de interação, luzes, criaturas
    const label = (txt: string, x: number, y: number, color = 0xffffff) => {
      const t = new Text({ text: txt, style: { fontFamily: 'monospace', fontSize: 16, fill: color, stroke: { color: 0x000000, width: 4 } } })
      t.scale.set(0.32)
      t.anchor.set(0.5, 1)
      t.position.set(x, y)
      over.addChild(t)
    }
    const dot = (item: SelItem, x: number, y: number, color: number, r = 4) => {
      const g = new Graphics().circle(x, y, r).fill({ color, alpha: 0.9 }).circle(x, y, r).stroke({ color: 0x000000, width: 1 })
      if (this.isSel(item)) g.circle(x, y, r + 3).stroke({ color: 0xffd36a, width: 1.2 })
      over.addChild(g)
      this.marks.push({ item, x, y, r: r + 3 })
    }
    if (!this.hidden.has('colisoes')) {
      for (const e of d.entries) { const c = sc.g.center(e.x, e.y); dot({ k: 'entry', id: e.id }, c.x, c.y - 2, 0x37d46a); label('⚑ ' + e.name, c.x, c.y - 7, 0xb8ffc8) }
      for (const p of d.portals) { if (!p.cells.length) continue; const c = sc.g.center(p.cells[0][0], p.cells[0][1]); dot({ k: 'portal', id: p.id }, c.x, c.y - 2, 0xb04aff); label('◈ ' + p.name, c.x, c.y - 7, 0xe0b8ff) }
      for (const s of d.spots) { if (!s.cells.length) continue; const c = sc.g.center(s.cells[0][0], s.cells[0][1]); dot({ k: 'spot', id: s.id }, c.x + 6, c.y, 0x3a8cff, 3) }
      if (d.kind === 'arena' && coll) {
        const h = sc.g.center(d.hero[0], d.hero[1]); label('H', h.x, h.y + 4, 0x9ad0ff)
        d.allies.forEach((a, i) => { const c = sc.g.center(a[0], a[1]); label(String(i + 1), c.x + 6, c.y + 6, 0x9ad0ff) })
      }
    }
    if (!this.hidden.has('iluminacao')) for (const l of d.lights) {
      let x: number, y: number
      if (l.wall) { const along = (l.at ?? 0) * 16; x = l.wall === 'L' ? sc.g.o.x - along : sc.g.o.x + along; y = sc.g.o.y + along * 0.625 - 38 + (l.dy ?? 0) }
      else { const c = sc.g.center(l.x, l.y); x = c.x; y = c.y - 18 + (l.dy ?? 0) }
      dot({ k: 'light', id: l.id }, x, y, l.color, 3)
    }
    if (!this.hidden.has('criaturas')) for (const s of d.spawns) {
      const e = ENEMIES[s.creature]
      if (!e || !s.at.length) continue
      const c = sc.g.center(s.at[0][0], s.at[0][1])
      const sp = sc.sprite(e.sprite)
      sp.position.set(c.x, c.y + 3)
      sp.alpha = 0.78
      const base = sc.sprite('base_red')
      base.position.set(c.x, c.y)
      over.addChild(base, sp)
      if (this.isSel({ k: 'spawn', id: s.id })) over.addChild(new Graphics().ellipse(c.x, c.y, 15, 7).stroke({ color: 0xffd36a, width: 1.2 }))
      label(`${s.count}× ${e.name}${s.respawn ? ' ↻' : ''}`, c.x, c.y + 11, 0xffe08a)
      this.marks.push({ item: { k: 'spawn', id: s.id }, x: c.x, y: c.y - 10, r: 11 })
    }
    for (const n of d.npcs) {
      if (this.hidden.has('npcs')) break
      const c = sc.g.center(n.x, n.y)
      this.marks.push({ item: { k: 'npc', id: n.id }, x: c.x, y: c.y - 14, r: 12 })
      if (this.isSel({ k: 'npc', id: n.id })) over.addChild(new Graphics().ellipse(c.x, c.y, 12, 6).stroke({ color: 0xffd36a, width: 1.2 }))
      label(n.name, c.x, c.y - 34, 0xffffff)
      for (const p of n.patrol ?? []) { const pc = sc.g.center(p[0], p[1]); over.addChild(new Graphics().circle(pc.x, pc.y, 2).fill({ color: 0x9ad0ff })) }
    }
    // seleção de objetos: retângulo amarelo em volta do desenho
    for (const s of this.sel) {
      if (s.k !== 'obj') continue
      const v = sc.objViews.get(s.id)
      const o = d.objects.find((x) => x.id === s.id)
      if (!o) continue
      const b = v?.getBounds()
      if (b && b.width > 0) {
        const a = sc.root.toLocal({ x: b.x, y: b.y }), z = sc.root.toLocal({ x: b.x + b.width, y: b.y + b.height })
        over.addChild(new Graphics().rect(a.x, a.y, z.x - a.x, z.y - a.y).stroke({ color: 0xffd36a, width: 1 }))
      }
      const c = sc.g.center(o.x, o.y)
      over.addChild(new Graphics().circle(c.x, c.y, 2).fill({ color: 0xffd36a }))
    }
    if (this.marquee) {
      const { x0, y0, x1, y1 } = this.marquee
      over.addChild(new Graphics().rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)).fill({ color: 0xffd36a, alpha: 0.08 }).stroke({ color: 0xffd36a, width: 0.8 }))
    }
    over.addChild(this.hoverG)
    sc.edOver.addChild(over)
    this.drawHover()
  }
  private drawHover() {
    const g = this.hoverG
    if (g.destroyed) return
    g.clear()
    if (!this.hover || !this.scene.g.inside(this.hover[0], this.hover[1])) return
    const paint = ['brush', 'eraser', 'height', 'collision'].includes(this.tool)
    for (const [x, y] of paint ? this.footprint(this.hover) : [this.hover]) this.cellPoly(g, x, y).stroke({ color: 0xffffff, width: 1, alpha: 0.85 })
    if (this.clip?.kind === 'tiles' && this.tool === 'area') {
      for (let y = 0; y < this.clip.h; y++) for (let x = 0; x < this.clip.w; x++) if (this.scene.g.inside(this.hover[0] + x, this.hover[1] + y)) this.cellPoly(g, this.hover[0] + x, this.hover[1] + y, 2).stroke({ color: 0x4af0ff, width: 0.6 })
    }
  }
  private footprint([cx, cy]: XY): XY[] {
    const out: XY[] = []
    const s = this.brush.size, o = Math.floor((s - 1) / 2)
    for (let y = cy - o; y < cy - o + s; y++) for (let x = cx - o; x < cx - o + s; x++) if (this.scene.g.inside(x, y)) out.push([x, y])
    return out
  }

  // ------------------------------------------------------------ seleção
  private isSel(s: SelItem) { return this.sel.some((x) => x.k === s.k && x.id === s.id) }
  private itemOf(s: SelItem): any {
    const d = this.doc
    const list = { obj: d.objects, light: d.lights, npc: d.npcs, spawn: d.spawns, portal: d.portals, entry: d.entries, spot: d.spots }[s.k] as { id: string }[]
    return list.find((x) => x.id === s.id) ?? null
  }
  private layerOfSel(s: SelItem): LayerId {
    if (s.k === 'obj') return this.itemOf(s)?.layer ?? 'decoracoes'
    return s.k === 'light' ? 'iluminacao' : s.k === 'npc' ? 'npcs' : s.k === 'spawn' ? 'criaturas' : 'colisoes'
  }
  private pick(p: { x: number; y: number }): SelItem | null {
    const ok = (s: SelItem) => { const l = this.layerOfSel(s); return !this.hidden.has(l) && !this.locked.has(l) }
    for (const m of [...this.marks].reverse()) if (Math.hypot(p.x - m.x, p.y - m.y) <= m.r && ok(m.item)) return m.item
    const g = this.scene.root.toGlobal(p)
    let best: { s: SelItem; z: number } | null = null
    for (const o of this.doc.objects) {
      const s: SelItem = { k: 'obj', id: o.id }
      if (!ok(s)) continue
      const v = this.scene.objViews.get(o.id)
      const b = v?.getBounds()
      if (!b || !b.width || !b.containsPoint(g.x, g.y)) continue
      const z = FLAT_LAYERS.includes(o.layer) ? -1e7 : o.layer === 'frente' ? 1e8 + v!.zIndex : v!.zIndex
      if (!best || z >= best.z) best = { s, z }
    }
    return best?.s ?? null
  }
  private select(list: SelItem[]) {
    this.sel = list
    this.cellEdit = null
    this.renderProps()
    this.drawOverlay()
  }

  // ------------------------------------------------------------ ponteiro
  private cellAt(p: { x: number; y: number }): XY | null {
    const c = this.scene.g.toCell(p.x, p.y)
    return this.scene.g.inside(c.x, c.y) ? [c.x, c.y] : null
  }
  private posAt(p: { x: number; y: number }, free = false) {
    const q = this.scene.g.toPos(p.x, p.y)
    const n = this.doc.n
    const r = (v: number) => (this.snap && !free ? Math.round(v) : Math.round(v * 20) / 20)
    return { x: Math.max(-0.5, Math.min(n - 0.5, r(q.x))), y: Math.max(-0.5, Math.min(n - 0.5, r(q.y))) }
  }
  private down(p: { x: number; y: number }, e: { button: number; shift: boolean; ctrl: boolean; alt: boolean }) {
    if (!this.doc) return
    const g = this.scene.root.toGlobal(p)
    const base = { sx: p.x, sy: p.y, gx: g.x, gy: g.y, start: this.scene.g.toPos(p.x, p.y), orig: '', moved: false, vx: this.scene.view.x, vy: this.scene.view.y }
    if (e.button === 1 || e.button === 2 && this.tool !== 'height') { this.drag = { mode: 'pan', ...base }; return }
    const cell = this.cellAt(p)
    if (this.cellEdit) { if (cell) this.editCell(cell); return }
    switch (this.tool) {
      case 'select': {
        const hit = this.pick(p)
        if (!hit) {
          if (!e.shift) this.select([])
          this.drag = { mode: 'marquee', ...base }
          return
        }
        if (e.shift) { this.select(this.isSel(hit) ? this.sel.filter((s) => !(s.k === hit.k && s.id === hit.id)) : [...this.sel, hit]); return }
        if (!this.isSel(hit)) this.select([hit])
        this.drag = { mode: 'move', ...base, orig: JSON.stringify(this.doc) }
        return
      }
      case 'area':
        if (!cell) return
        this.area = { x0: cell[0], y0: cell[1], x1: cell[0], y1: cell[1] }
        this.drag = { mode: 'area', ...base }
        this.drawOverlay()
        return
      case 'brush': case 'eraser': case 'height': case 'collision':
        if (!cell) return
        if (!this.layerFree(this.tool === 'collision' ? 'colisoes' : this.tool === 'height' ? 'terreno' : this.brush.layer)) return
        this.before()
        this.drag = { mode: 'paint', ...base }
        this.paint(cell, e.button === 2 || e.shift)
        return
      case 'fill': case 'replace':
        if (!cell || !this.layerFree(this.brush.layer)) return
        this.before()
        if (this.tool === 'fill') this.fill(cell)
        else this.replaceAll(cell)
        this.changed()
        return
      case 'object': case 'npc': case 'spawn': case 'light':
        return this.place(p, cell, e.alt)
      case 'portal': case 'entry': case 'spot':
        if (cell) this.createMarker(cell)
        return
    }
  }
  private move(p: { x: number; y: number }, e: { buttons: number; shift: boolean }) {
    if (!this.doc) return
    const cell = this.cellAt(p)
    this.hoverPos = this.scene.g.toPos(p.x, p.y)
    if (!this.hover || !cell || !same(this.hover, cell)) { this.hover = cell; this.drawHover(); this.renderStatus() }
    const d = this.drag
    if (!d) return
    if (d.mode === 'pan') {
      const g = this.scene.root.toGlobal(p)
      this.scene.view.x = d.vx + (g.x - d.gx)
      this.scene.view.y = d.vy + (g.y - d.gy)
      d.vx = this.scene.view.x; d.vy = this.scene.view.y; d.gx = g.x; d.gy = g.y
      this.scene.layout()
      return
    }
    if (d.mode === 'paint') { if (cell && e.buttons) this.paint(cell, (e.buttons & 2) !== 0 || e.shift); return }
    if (d.mode === 'area') { if (cell && this.area) { this.area.x1 = cell[0]; this.area.y1 = cell[1]; this.drawOverlay() } return }
    if (d.mode === 'marquee') { this.marquee = { x0: d.sx, y0: d.sy, x1: p.x, y1: p.y }; this.drawOverlay(); return }
    if (d.mode === 'move') {
      if (!d.moved && Math.hypot(p.x - d.sx, p.y - d.sy) < 3) return
      if (!d.moved) { d.moved = true; this.undoStack.push(d.orig); this.redoStack = [] }
      const q = this.scene.g.toPos(p.x, p.y)
      this.moveSel(JSON.parse(d.orig) as MapDoc, q.x - d.start.x, q.y - d.start.y)
      this.dirty = true
      this.render()
    }
  }
  private up(p: { x: number; y: number }, _e: { button: number; shift: boolean }) {
    const d = this.drag
    this.drag = null
    if (!d) return
    if (d.mode === 'marquee' && this.marquee) {
      const { x0, y0, x1, y1 } = this.marquee
      this.marquee = null
      const inside = (x: number, y: number) => x >= Math.min(x0, x1) && x <= Math.max(x0, x1) && y >= Math.min(y0, y1) && y <= Math.max(y0, y1)
      const add: SelItem[] = []
      const ok = (l: LayerId) => !this.hidden.has(l) && !this.locked.has(l)
      for (const o of this.doc.objects) { const c = this.scene.g.center(o.x, o.y); if (inside(c.x, c.y) && ok(o.layer)) add.push({ k: 'obj', id: o.id }) }
      for (const m of this.marks) if (inside(m.x, m.y) && ok(this.layerOfSel(m.item)) && !add.some((a) => a.k === m.item.k && a.id === m.item.id)) add.push(m.item)
      this.select([...this.sel.filter((s) => !add.some((a) => a.k === s.k && a.id === s.id)), ...add])
      return
    }
    if (d.mode === 'move' && d.moved) { this.changed(true); return }
    if (d.mode === 'paint') { this.changed(); return }
    if (d.mode === 'area') { this.renderProps(); return }
    void p
  }
  private wheel(e: WheelEvent) {
    const sc = this.scene
    const rect = sc.app.canvas.getBoundingClientRect()
    const gp = { x: e.clientX - rect.left, y: e.clientY - rect.top }
    const before = sc.root.toLocal(gp)
    sc.view.zoom = Math.max(0.35, Math.min(6, sc.view.zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12)))
    sc.layout()
    const after = sc.root.toGlobal(before)
    sc.view.x += gp.x - after.x
    sc.view.y += gp.y - after.y
    sc.layout()
    this.renderStatus()
  }
  private layerFree(l: LayerId) {
    if (this.locked.has(l)) { this.host.toast(`A camada ${LAYER_NAMES[l]} está travada`, true); return false }
    if (this.hidden.has(l)) { this.host.toast(`A camada ${LAYER_NAMES[l]} está oculta`, true); return false }
    return true
  }

  // ------------------------------------------------------------ ferramentas de piso
  private grid2(l: 'terreno' | 'piso') { return l === 'terreno' ? this.doc.terrain : this.doc.floor }
  private paint(cell: XY, lower: boolean) {
    const d = this.doc
    let touched = false
    for (const [x, y] of this.footprint(cell)) {
      if (this.tool === 'brush') { const g = this.grid2(this.brush.layer); if (g[y][x] !== this.brush.tile) { g[y][x] = this.brush.tile; touched = true } }
      else if (this.tool === 'eraser') {
        const v = this.brush.layer === 'piso' ? '' : defaultFloorKey(d.theme)
        const g = this.grid2(this.brush.layer)
        if (g[y][x] !== v) { g[y][x] = v; touched = true }
      } else if (this.tool === 'height') {
        const v = Math.max(0, Math.min(4, d.height[y][x] + (lower ? -1 : 1)))
        if (v !== d.height[y][x] && !(this.drag?.moved && d.height[y][x] === v)) { d.height[y][x] = v; touched = true }
      } else if (this.tool === 'collision') {
        const r = d.rows[y]
        if (r[x] !== this.brush.coll) { d.rows[y] = r.slice(0, x) + this.brush.coll + r.slice(x + 1); touched = true }
      }
    }
    // altura: um clique sobe um degrau (arrastar não continua subindo a mesma casa)
    if (this.tool === 'height' && this.drag) this.drag.mode = 'paint', this.drag.moved = true, this.drag = { ...this.drag, mode: 'paint' }
    if (touched) { this.dirty = true; this.render() }
  }
  private fill(cell: XY) {
    const g = this.grid2(this.brush.layer), from = g[cell[1]][cell[0]], to = this.brush.tile
    if (from === to) return
    const q: XY[] = [cell], seen = new Set<string>()
    while (q.length) {
      const [x, y] = q.pop()!
      const k = x + ',' + y
      if (seen.has(k) || !this.scene.g.inside(x, y) || g[y][x] !== from) continue
      seen.add(k)
      g[y][x] = to
      q.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1])
    }
    this.host.toast(`${seen.size} casas preenchidas`)
  }
  private replaceAll(cell: XY) {
    const g = this.grid2(this.brush.layer), from = g[cell[1]][cell[0]], to = this.brush.tile
    let n = 0
    for (const row of g) for (let x = 0; x < row.length; x++) if (row[x] === from) { row[x] = to; n++ }
    this.host.toast(`${n} casas com ${from || '(vazio)'} trocadas por ${to}`)
  }
  private copy() {
    const objs = this.sel.filter((s) => s.k === 'obj').map((s) => clone(this.itemOf(s) as MapObject))
    const lights = this.sel.filter((s) => s.k === 'light').map((s) => clone(this.itemOf(s) as MapLight))
    if (objs.length || lights.length) { this.clip = { kind: 'items', objs, lights }; this.host.toast(`${objs.length + lights.length} item(ns) copiado(s)`); return }
    if (this.area) {
      const { x0, y0, x1, y1 } = this.area
      const ax = Math.min(x0, x1), ay = Math.min(y0, y1), w = Math.abs(x1 - x0) + 1, h = Math.abs(y1 - y0) + 1
      const cut = <T>(g: T[][]) => Array.from({ length: h }, (_, y) => g[ay + y].slice(ax, ax + w))
      this.clip = { kind: 'tiles', w, h, t: cut(this.doc.terrain), f: cut(this.doc.floor), hh: cut(this.doc.height), r: cut(this.doc.rows.map((r) => r.split(''))) }
      this.host.toast(`Área ${w}×${h} copiada · Ctrl+V cola onde o ponteiro estiver`)
      return
    }
    this.host.toast('Selecione objetos ou uma área (ferramenta Área) para copiar')
  }
  private paste() {
    const c = this.clip
    if (!c) return this.host.toast('Nada copiado ainda')
    this.before()
    if (c.kind === 'tiles') {
      const at = this.hover ?? [0, 0]
      for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) {
        const tx = at[0] + x, ty = at[1] + y
        if (!this.scene.g.inside(tx, ty)) continue
        this.doc.terrain[ty][tx] = c.t[y][x]; this.doc.floor[ty][tx] = c.f[y][x]; this.doc.height[ty][tx] = c.hh[y][x]
        const r = this.doc.rows[ty]; this.doc.rows[ty] = r.slice(0, tx) + c.r[y][x] + r.slice(tx + 1)
      }
      this.changed()
      return
    }
    const all = [...c.objs, ...c.lights]
    const cx = all.reduce((a, o) => a + o.x, 0) / all.length, cy = all.reduce((a, o) => a + o.y, 0) / all.length
    const to = this.hoverPos, dx = (this.snap ? Math.round(to.x - cx) : to.x - cx), dy = (this.snap ? Math.round(to.y - cy) : to.y - cy)
    const sel: SelItem[] = []
    for (const o of c.objs) { const n = { ...clone(o), id: this.uid('o'), x: this.clampPos(o.x + dx), y: this.clampPos(o.y + dy) }; delete n.z; this.doc.objects.push(n); sel.push({ k: 'obj', id: n.id }) }
    for (const l of c.lights) { const n = { ...clone(l), id: this.uid('l'), x: this.clampPos(l.x + dx), y: this.clampPos(l.y + dy) }; this.doc.lights.push(n); sel.push({ k: 'light', id: n.id }) }
    this.sel = sel
    this.changed(true)
  }
  private clampPos(v: number) { return Math.max(-0.5, Math.min(this.doc.n - 0.5, Math.round(v * 20) / 20)) }
  private uid(prefix: string) {
    const used = new Set([...this.doc.objects, ...this.doc.lights, ...this.doc.effects, ...this.doc.spawns, ...this.doc.npcs, ...this.doc.spots, ...this.doc.portals, ...this.doc.entries].map((x) => x.id))
    for (let i = 1; ; i++) if (!used.has(prefix + i)) return prefix + i
  }

  // ------------------------------------------------------------ mover a seleção (objetos livres; o resto anda por casas)
  private moveSel(orig: MapDoc, dx: number, dy: number) {
    const n = this.doc.n
    const r = (v: number) => (this.snap ? Math.round(v) : Math.round(v * 20) / 20)
    const ix = Math.round(dx), iy = Math.round(dy)
    const cl = (v: number) => Math.max(0, Math.min(n - 1, v))
    const shift = (c: XY): XY => [cl(c[0] + ix), cl(c[1] + iy)]
    for (const s of this.sel) {
      const o = (({ obj: orig.objects, light: orig.lights, npc: orig.npcs, spawn: orig.spawns, portal: orig.portals, entry: orig.entries, spot: orig.spots } as Record<SelKind, { id: string }[]>)[s.k]).find((x) => x.id === s.id) as any
      const cur = this.itemOf(s)
      if (!o || !cur) continue
      if (s.k === 'obj' || (s.k === 'light' && !o.wall)) {
        cur.x = this.clampPos(this.snap ? r(o.x + dx) : o.x + dx)
        cur.y = this.clampPos(this.snap ? r(o.y + dy) : o.y + dy)
        if (s.k === 'obj' && o.z) cur.z = shift(o.z)
      } else if (s.k === 'light') cur.at = Math.max(0, Math.min(n, Math.round(((o.at ?? 0) + (o.wall === 'L' ? dy : dx)) * 2) / 2))
      else if (s.k === 'npc' || s.k === 'entry') {
        cur.x = cl(o.x + ix); cur.y = cl(o.y + iy)
        if (s.k === 'npc') { cur.stand = shift(o.stand); if (o.tap) cur.tap = o.tap.map(shift); if (o.patrol) cur.patrol = o.patrol.map(shift) }
      } else if (s.k === 'spawn') { cur.at = o.at.map(shift); if (o.area) cur.area = o.area.map(shift) }
      else if (s.k === 'portal' || s.k === 'spot') cur.cells = o.cells.map(shift)
    }
  }
  private nudge(dx: number, dy: number) {
    if (!this.sel.length) return
    this.before()
    const orig = JSON.parse(JSON.stringify(this.doc)) as MapDoc
    const snap = this.snap
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1) this.snap = false
    this.moveSel(orig, dx, dy)
    this.snap = snap
    this.changed(true)
  }

  // ------------------------------------------------------------ colocar coisas
  private place(p: { x: number; y: number }, cell: XY | null, free: boolean) {
    const pl = this.placing
    if (!pl) { this.host.toast('Escolha algo no catálogo à esquerda'); return }
    const pos = this.posAt(p, free)
    const d = this.doc
    if (pl.kind === 'object') {
      const cat = this.catOf(pl.name)
      const layer = defaultLayer(pl.name, cat)
      if (!this.layerFree(layer)) return
      this.before()
      const o: MapObject = { id: this.uid('o'), kind: pl.name, x: pos.x, y: pos.y, layer }
      if (blocksByDefault(cat) && layer !== 'frente') o.collision = true
      d.objects.push(o)
      this.sel = [{ k: 'obj', id: o.id }]
    } else if (pl.kind === 'light') {
      if (!this.layerFree('iluminacao')) return
      const preset = LIGHT_PRESETS.find((x) => x.id === pl.name)!
      this.before()
      const l: MapLight = { id: this.uid('l'), kind: 'glow', x: pos.x, y: pos.y, color: 0xffffff, radius: 26, intensity: 1, opacity: 1, flicker: 1, ...clone(preset.light) }
      d.lights.push(l)
      this.sel = [{ k: 'light', id: l.id }]
    } else if (pl.kind === 'npc') {
      if (!cell) return
      if (d.kind === 'arena') return this.host.toast('NPCs ficam em mapas de andar (como a vila). Arenas têm criaturas.', true)
      if (!this.layerFree('npcs')) return
      this.before()
      const id = this.uid('npc')
      const stand: XY = [Math.min(d.n - 1, cell[0] + 1), cell[1]]
      d.npcs.push({ id, name: 'Morador', sprite: pl.name, x: cell[0], y: cell[1], facing: -1, stand, role: 'conversa', dialog: 'Bom dia, viajante.' })
      this.sel = [{ k: 'npc', id }]
    } else if (pl.kind === 'spawn') {
      if (!cell) return
      if (d.kind !== 'arena') return this.host.toast('Criaturas surgem nas arenas de caça. Mapas de andar têm NPCs.', true)
      if (!this.layerFree('criaturas')) return
      this.before()
      const sp: SpawnPoint = { id: this.uid('s'), creature: pl.name, count: 1, at: [cell], when: 'sempre' }
      d.spawns.push(sp)
      if (!has(d.enemyZone, cell)) d.enemyZone.push([cell[0], cell[1]])
      this.sel = [{ k: 'spawn', id: sp.id }]
    }
    this.changed(true)
  }
  private createMarker(cell: XY) {
    const d = this.doc
    if (d.kind === 'arena') return this.host.toast('Portais, entradas e áreas de interação são de mapas de andar', true)
    if (!this.layerFree('colisoes')) return
    this.before()
    if (this.tool === 'portal') { const id = this.uid('portal'); d.portals.push({ id, name: 'Portal', cells: [cell], to: 'cacadas' }); this.sel = [{ k: 'portal', id }] }
    if (this.tool === 'entry') { const id = this.uid('entrada'); d.entries.push({ id, name: 'Entrada', x: cell[0], y: cell[1] }); this.sel = [{ k: 'entry', id }] }
    if (this.tool === 'spot') { const id = this.uid('ponto'); d.spots.push({ id, name: 'Ponto de interesse', cells: [cell], text: 'Algo chama a atenção aqui.', action: 'texto' }); this.sel = [{ k: 'spot', id }] }
    this.tool = 'select'
    this.renderTools()
    this.changed(true)
  }
  private editCells(): XY[] {
    const ce = this.cellEdit, d = this.doc
    if (!ce) return []
    const it = ce.id ? (d.spawns.find((s) => s.id === ce.id) ?? d.portals.find((p) => p.id === ce.id) ?? d.spots.find((s) => s.id === ce.id) ?? d.npcs.find((p) => p.id === ce.id)) as any : null
    switch (ce.what) {
      case 'spawnAt': return it?.at ?? []
      case 'spawnArea': return it?.area ?? []
      case 'portal': case 'spot': return it?.cells ?? []
      case 'npcTap': return it?.tap ?? []
      case 'npcPatrol': return it?.patrol ?? []
      case 'npcStand': return it ? [it.stand] : []
      case 'enemyZone': return d.enemyZone
      case 'goal': return d.goal ?? []
      case 'hero': return [d.hero]
      case 'ally': return [d.ally]
      case 'allies': return d.allies
    }
  }
  private editCell(c: XY) {
    const ce = this.cellEdit!, d = this.doc
    const it = ce.id ? (d.spawns.find((s) => s.id === ce.id) ?? d.portals.find((p) => p.id === ce.id) ?? d.spots.find((s) => s.id === ce.id) ?? d.npcs.find((p) => p.id === ce.id)) as any : null
    this.before()
    switch (ce.what) {
      case 'spawnAt': toggle(it.at, c); if (!has(d.enemyZone, c) && has(it.at, c)) d.enemyZone.push([c[0], c[1]]); break
      case 'spawnArea': it.area ??= []; toggle(it.area, c); break
      case 'portal': case 'spot': toggle(it.cells, c); break
      case 'npcTap': it.tap ??= []; toggle(it.tap, c); break
      case 'npcPatrol': it.patrol ??= []; toggle(it.patrol, c); break
      case 'npcStand': it.stand = c; this.cellEdit = null; break
      case 'enemyZone': toggle(d.enemyZone, c); break
      case 'goal': d.goal ??= []; toggle(d.goal, c); break
      case 'hero': d.hero = c; this.cellEdit = null; break
      case 'ally': d.ally = c; this.cellEdit = null; break
      case 'allies': d.allies[ce.idx ?? 0] = c; if ((ce.idx ?? 0) < 3) ce.idx = (ce.idx ?? 0) + 1; else this.cellEdit = null; break
    }
    this.changed(true)
  }

  // ------------------------------------------------------------ excluir, duplicar, profundidade
  private removeSel() {
    if (!this.sel.length) return
    const d = this.doc
    const blocked: string[] = []
    for (const s of this.sel) {
      if (s.k === 'npc' && this.id === 'vila' && (ESSENTIAL_NPCS as readonly string[]).includes(s.id)) blocked.push(this.itemOf(s).name)
      if (s.k === 'portal' && this.id === 'vila' && this.itemOf(s)?.to === 'cacadas' && d.portals.filter((p) => p.to === 'cacadas').length <= 1) blocked.push('o portão das caçadas')
      if (s.k === 'entry' && this.id === 'vila' && (s.id === 'spawn' || s.id === 'retorno')) blocked.push('a entrada ' + s.id)
    }
    if (blocked.length) return this.host.toast(`Não dá para excluir ${blocked.join(', ')}: tem função no jogo (missões, lojas ou capítulo). Mova ou renomeie.`, true)
    this.before()
    for (const s of this.sel) {
      const key = ({ obj: 'objects', light: 'lights', npc: 'npcs', spawn: 'spawns', portal: 'portals', entry: 'entries', spot: 'spots' } as const)[s.k]
      const list = d[key] as { id: string }[]
      const i = list.findIndex((x) => x.id === s.id)
      if (i < 0) continue
      // objeto que bloqueava a casa: a casa volta a ser chão (senão fica uma parede invisível)
      if (s.k === 'obj') this.freeCell(list[i] as MapObject)
      list.splice(i, 1)
    }
    this.sel = []
    this.changed(true)
  }
  private freeCell(o: MapObject) {
    const x = Math.round(o.x), y = Math.round(o.y), d = this.doc
    if (!this.scene.g.inside(x, y)) return
    if (d.objects.some((p) => p !== o && Math.round(p.x) === x && Math.round(p.y) === y && (p.collision || p.layer !== 'piso'))) return
    const t = TILE[d.rows[y][x]] ?? 'floor'
    if (t === 'solid' || t === 'pillar' || t === 'low') d.rows[y] = d.rows[y].slice(0, x) + '.' + d.rows[y].slice(x + 1)
  }
  private duplicate() {
    const objs = this.sel.filter((s) => s.k === 'obj' || s.k === 'light')
    if (!objs.length) {
      const sp = this.sel.find((s) => s.k === 'spawn')
      if (sp) { this.before(); const c = { ...clone(this.itemOf(sp)), id: this.uid('s') }; this.doc.spawns.push(c); this.sel = [{ k: 'spawn', id: c.id }]; this.changed(true); return }
      return this.host.toast('Selecione objetos, luzes ou criaturas para duplicar')
    }
    this.before()
    const sel: SelItem[] = []
    for (const s of objs) {
      const o = clone(this.itemOf(s))
      o.id = this.uid(s.k === 'obj' ? 'o' : 'l')
      o.x = this.clampPos(o.x + (this.snap ? 1 : 0.5)); o.y = this.clampPos(o.y + (this.snap ? 1 : 0.5))
      delete o.z
      if (s.k === 'obj') this.doc.objects.push(o)
      else this.doc.lights.push(o)
      sel.push({ k: s.k, id: o.id })
    }
    this.sel = sel
    this.changed(true)
  }
  private depth(delta: number) {
    const objs = this.sel.filter((s) => s.k === 'obj')
    if (!objs.length) return
    this.before()
    for (const s of objs) { const o = this.itemOf(s) as MapObject; const v = Math.max(-99, Math.min(99, (o.depth ?? 0) + delta)); if (v) o.depth = v; else delete o.depth }
    this.changed(true)
  }

  // ------------------------------------------------------------ catálogo
  private catOf(name: string): CategoryId | null {
    const m = this.scene.meta[name]
    if (!m) return null
    return assetCategory(name, name.startsWith('custom_') ? 'custom/' + name : m.file, m.category)
  }
  private catalogItems(cat: CategoryId): { id: string; name: string; sprite: string; kind: 'tile' | 'object' | 'npc' | 'spawn' | 'light' | 'effect' | 'walls' | 'slab'; custom?: boolean }[] {
    const q = this.search.trim().toLowerCase()
    const out: ReturnType<WorldEditor['catalogItems']> = []
    if (cat === 'monstros' || cat === 'chefes') {
      for (const e of Object.values(ENEMIES)) if (!!e.boss === (cat === 'chefes')) out.push({ id: e.id, name: `${e.name}${e.zone ? ' · ' + ZONE_BY_ID[e.zone]?.name : ''}${e.level ? ' · nv ' + e.level : ''}`, sprite: e.sprite, kind: 'spawn' })
    } else if (cat === 'particulas') {
      for (const t of EFFECT_TYPES) out.push({ id: t, name: EFFECT_NAMES[t], sprite: '', kind: 'effect' })
    } else {
      if (cat === 'iluminacao') for (const p of LIGHT_PRESETS) out.push({ id: p.id, name: p.name, sprite: p.light.kind === 'lamp' ? 'lantern' : p.light.kind === 'glow' ? '' : p.light.kind === 'blue' ? 'flame_blue' : 'flame', kind: 'light' })
      const custom = new Set(this.host.assets().map((a) => a.name))
      for (const [name, m] of Object.entries(this.scene.meta)) {
        if (name === KEY) continue
        const c = custom.has(name) ? (this.host.assets().find((a) => a.name === name)!.category as CategoryId) : assetCategory(name, m.file, m.category)
        if (c !== cat) continue
        const tile = m.fw === 32 && m.fh === 20 && (cat === 'pisos' || cat === 'terrenos')
        const kind = cat === 'npcs' ? 'npc' : /^walls/.test(name) ? 'walls' : /^slab_[lr]/.test(name) ? 'slab' : tile ? 'tile' : 'object'
        const label = custom.has(name) ? this.host.assets().find((a) => a.name === name)!.label : name
        out.push({ id: name, name: label, sprite: name, kind, custom: custom.has(name) })
      }
    }
    return q ? out.filter((x) => x.name.toLowerCase().includes(q) || x.id.toLowerCase().includes(q)) : out
  }
  private choose(id: string, kind: string) {
    const d = this.doc
    if (kind === 'tile') {
      this.brush.tile = id
      this.brush.layer = OVERLAY.test(id) ? 'piso' : 'terreno'
      if (!['brush', 'fill', 'replace'].includes(this.tool)) this.tool = 'brush'
      this.placing = null
    } else if (kind === 'walls') {
      this.before(); d.walls = id; this.changed(true); this.host.toast('Paredes do fundo trocadas'); return
    } else if (kind === 'slab') {
      const suf = id.replace(/^slab_[lr]/, '')
      if (this.scene.meta['slab_l' + suf] && this.scene.meta['slab_r' + suf]) { this.before(); d.slab = ['slab_l' + suf, 'slab_r' + suf]; this.changed(true); this.host.toast('Lajes da borda trocadas') }
      return
    } else if (kind === 'effect') {
      if (!this.layerFree('efeitos')) return
      this.before()
      const t = id as EffectType
      d.effects.push({ id: this.uid('fx'), type: t, count: EFFECT_DEFAULT[t].count, speed: 1, opacity: 1, ...(EFFECT_DEFAULT[t].color !== undefined ? { color: EFFECT_DEFAULT[t].color } : {}) })
      this.sel = []
      this.changed(true)
      this.host.toast(`${EFFECT_NAMES[t]} adicionado ao mapa (ajuste nas propriedades do mapa)`)
      return
    } else {
      this.placing = { kind: kind as 'object' | 'npc' | 'spawn' | 'light', name: id }
      this.tool = kind === 'object' ? 'object' : (kind as Tool)
    }
    this.cellEdit = null
    this.renderTools()
    this.renderCatalog()
    this.drawOverlay()
  }

  // ------------------------------------------------------------ interface
  private renderShell() {
    this.el.innerHTML = `
      <header class="ed-top" id="edTop"></header>
      <aside class="ed-left"><div id="edTools"></div><div id="edLayers"></div><div class="ed-cat"><div id="edCats" class="ed-cats"></div>
        <div class="ed-search"><input data-search placeholder="Buscar asset…" value="${esc(this.search)}"><button class="ed-btn small" data-act="importAsset" title="Importar PNG transparente">+ PNG</button></div>
        <div id="edCatalog" class="ed-grid"></div></div></aside>
      <aside class="ed-right" id="edProps"></aside>
      <footer class="ed-status" id="edStatus"></footer>
      <div class="ed-modal" id="edModal" hidden><div class="ed-dialog" id="edDialog"></div></div>`
  }
  private renderAll() {
    this.renderTop()
    this.renderTools()
    this.renderLayers()
    this.renderCatalog()
    this.renderProps()
    this.renderStatus()
    this.render()
  }
  private renderTop() {
    const top = this.el.querySelector('#edTop')
    if (!top) return
    const groups = new Map<string, MapInfo[]>()
    for (const m of [...this.maps].sort((a, b) => a.region.localeCompare(b.region) || a.name.localeCompare(b.name))) { const g = groups.get(m.region) ?? []; g.push(m); groups.set(m.region, g) }
    const opts = [...groups].map(([g, list]) => `<optgroup label="${esc(g)}">${list.map((m) => `<option value="${esc(m.id)}" ${m.id === this.id ? 'selected' : ''}>${esc(m.name)}${m.unpublished ? ' •' : ''}</option>`).join('')}</optgroup>`).join('')
    top.innerHTML = `<b class="ed-title">Editor de Mundo</b>
      <select data-act-change="openMap" title="Mapa">${opts}</select>
      <button class="ed-btn small" data-act="browse" title="Todos os mapas com miniatura">Mapas</button>
      <button class="ed-btn small" data-act="newMap">Novo</button><button class="ed-btn small" data-act="dupMap">Duplicar</button>
      <button class="ed-btn small" data-act="renameMap">Renomear</button><button class="ed-btn small danger" data-act="deleteMap">Excluir</button>
      <i class="ed-sep"></i>
      <button class="ed-btn small" data-act="undo" title="Desfazer (Ctrl+Z)">↶</button><button class="ed-btn small" data-act="redo" title="Refazer (Ctrl+Y)">↷</button>
      <button class="ed-btn small ${this.grid ? 'on' : ''}" data-act="grid" title="Grade (G)">Grade</button>
      <button class="ed-btn small ${this.snap ? 'on' : ''}" data-act="snap" title="Encaixar objetos nas casas (Alt solta)">Encaixe</button>
      <button class="ed-btn small ${this.showColl ? 'on' : ''}" data-act="coll" title="Visão de colisão">Colisões</button>
      <i class="ed-sep"></i>
      <button class="ed-btn small" data-act="history">Histórico</button><button class="ed-btn small" data-act="export">Exportar</button><button class="ed-btn small" data-act="import">Importar</button>
      <i class="ed-grow"></i>
      <button class="ed-btn small" data-act="save" title="Salvar rascunho (Ctrl+S)">Salvar</button>
      <button class="ed-btn small gold" data-act="publish">Publicar</button>
      <button class="ed-btn small blue" data-act="test">Testar mapa</button>
      <button class="ed-btn small alt" data-act="exit" title="Sair (F8)">Sair</button>`
  }
  private renderTools() {
    const el = this.el.querySelector('#edTools')
    if (!el) return
    const t = this.tool
    const placing = this.placing && ['object', 'npc', 'spawn', 'light'].includes(t) ? `<div class="ed-placing">Colocando: <b>${esc(this.placing.kind === 'spawn' ? ENEMIES[this.placing.name]?.name : this.placing.kind === 'light' ? LIGHT_PRESETS.find((p) => p.id === this.placing!.name)?.name : this.placing.name)}</b> · clique no mapa${this.placing.kind === 'object' ? ' (Alt: posição livre)' : ''} · Esc para</div>` : ''
    let opts = ''
    if (['brush', 'eraser', 'height', 'collision', 'fill', 'replace'].includes(t)) {
      opts += `<div class="ed-row"><span>Tamanho</span>${[1, 2, 3, 5].map((s) => `<button class="ed-chip ${this.brush.size === s ? 'on' : ''}" data-act="size" data-v="${s}">${s}</button>`).join('')}</div>`
    }
    if (['brush', 'eraser', 'fill', 'replace'].includes(t)) {
      opts += `<div class="ed-row"><span>Camada</span><button class="ed-chip ${this.brush.layer === 'terreno' ? 'on' : ''}" data-act="blayer" data-v="terreno">Terreno</button><button class="ed-chip ${this.brush.layer === 'piso' ? 'on' : ''}" data-act="blayer" data-v="piso">Piso</button></div>`
      if (t !== 'eraser') opts += `<div class="ed-row"><span>Piso</span><span class="ed-swatch" data-sprite="${esc(this.brush.tile)}"></span><small>${esc(this.brush.tile)}</small></div>`
    }
    if (t === 'collision') opts += `<div class="ed-colls">${COLLISION_BRUSHES.map((b) => `<button class="ed-chip ${this.brush.coll === b.ch ? 'on' : ''} c${TILE[b.ch]}" data-act="coll-brush" data-v="${esc(b.ch)}">${esc(b.name)}</button>`).join('')}</div>`
    if (t === 'area') opts += `<p class="ed-hint">Arraste para marcar a área · Ctrl+C copia piso, altura e colisão · Ctrl+V cola no ponteiro</p>`
    if (t === 'height') opts += `<p class="ed-hint">Altura visual de 0 a 4 (as peças sobem junto)</p>`
    el.innerHTML = `<h3>Ferramentas</h3><div class="ed-tools">${TOOLS.map((x) => `<button class="ed-tool ${t === x.id ? 'on' : ''}" data-act="tool" data-v="${x.id}" title="${esc(x.tip)}${x.key ? ' (' + x.key + ')' : ''}"><i>${x.icon}</i>${esc(x.name)}${x.key ? `<kbd>${x.key}</kbd>` : ''}</button>`).join('')}</div>${placing}${opts}`
    this.fillSprites(el)
  }
  private renderLayers() {
    const el = this.el.querySelector('#edLayers')
    if (!el) return
    el.innerHTML = `<h3>Camadas</h3><div class="ed-layers">${LAYERS.map((l) => `<div class="ed-layer"><button class="ed-ico ${this.hidden.has(l) ? '' : 'on'}" data-act="lhide" data-v="${l}" title="Mostrar/ocultar">${this.hidden.has(l) ? '◌' : '◉'}</button><button class="ed-ico ${this.locked.has(l) ? 'on' : ''}" data-act="llock" data-v="${l}" title="Travar">${this.locked.has(l) ? '🔒' : '🔓'}</button><span>${LAYER_NAMES[l]}</span></div>`).join('')}</div>`
  }
  private renderCatalog() {
    const cats = this.el.querySelector('#edCats'), grid = this.el.querySelector('#edCatalog')
    if (!cats || !grid) return
    cats.innerHTML = CATEGORIES.map((c) => `<button class="ed-chip ${this.cat === c ? 'on' : ''}" data-act="cat" data-v="${c}">${CATEGORY_NAMES[c]}</button>`).join('')
    const items = this.catalogItems(this.cat)
    const active = (id: string) => (this.placing?.name === id) || ((this.tool === 'brush' || this.tool === 'fill' || this.tool === 'replace') && this.brush.tile === id)
    grid.innerHTML = items.slice(0, 300).map((it) => `<button class="ed-item ${active(it.id) ? 'on' : ''}" data-act="pick" data-v="${esc(it.id)}" data-kind="${it.kind}" title="${esc(it.name)}">
      <span class="ed-thumb" ${it.sprite ? `data-sprite="${esc(it.sprite)}"` : ''}>${it.kind === 'effect' ? '✦' : it.kind === 'light' && !it.sprite ? '☀' : ''}</span><small>${esc(it.name)}</small>
      ${it.custom ? `<em class="ed-x" data-act="assetCfg" data-v="${esc(it.id)}" title="Configurar">⚙</em><em class="ed-x del" data-act="assetDel" data-v="${esc(it.id)}" title="Excluir asset">✕</em>` : ''}</button>`).join('') || '<p class="ed-hint">Nada nesta categoria.</p>'
    this.fillSprites(grid)
  }
  private fillSprites(root: Element) {
    for (const s of root.querySelectorAll<HTMLElement>('[data-sprite]')) {
      if (s.firstChild && (s.firstChild as Element).tagName === 'CANVAS') continue
      const name = s.dataset.sprite!
      if (!this.scene.meta[name] || !this.scene.images[name]) continue
      try { s.replaceChildren(this.scene.still(name, 'idle0', 1)) } catch { /* sprite sem quadro */ }
    }
  }
  private renderStatus() {
    const el = this.el.querySelector('#edStatus')
    if (!el || !this.doc) return
    const h = this.hover
    let cell = ''
    if (h) {
      const t = TILE[this.doc.rows[h[1]][h[0]]] ?? 'floor'
      cell = `Casa ${h[0]},${h[1]} · ${t === 'floor' || t === 'bridge' ? 'andável' : 'bloqueada'} · terreno ${esc(this.doc.terrain[h[1]][h[0]])}${this.doc.floor[h[1]][h[0]] ? ' · piso ' + esc(this.doc.floor[h[1]][h[0]]) : ''}${this.doc.height[h[1]][h[0]] ? ' · altura ' + this.doc.height[h[1]][h[0]] : ''}`
    }
    const i = this.info
    el.innerHTML = `<span>${cell || 'Roda do mouse: zoom · botão do meio ou direito: arrastar a câmera'}</span><i class="ed-grow"></i>
      <span>${Math.round(this.scene.view.zoom * 100)}%</span>
      <span class="${this.dirty ? 'warn' : ''}">${this.saving ? 'Salvando…' : this.dirty ? 'Alterações não salvas' : 'Rascunho salvo'}</span>
      <span>${i ? `rascunho v${i.draftRev} · publicado ${i.publishedRev ? 'v' + i.publishedRev + ' em ' + when(i.publishedAt) : 'nunca'}${i.unpublished ? ' · <b class="warn">rascunho diferente do publicado</b>' : ''}` : ''}</span>`
  }

  // ------------------------------------------------------------ propriedades
  private renderProps(): void {
    const el = this.el.querySelector('#edProps')
    if (!el || !this.doc) return
    const f = Fields
    const d = this.doc
    let html = ''
    if (this.cellEdit) html += `<div class="ed-editing">Marcando casas: <b>${esc(EDIT_NAMES[this.cellEdit.what])}${this.cellEdit.what === 'allies' ? ' ' + ((this.cellEdit.idx ?? 0) + 1) : ''}</b><br><small>Clique nas casas do mapa. Esc ou o botão para terminar.</small><button class="ed-btn small" data-act="endCells">Concluir</button></div>`
    if (this.sel.length > 1) {
      html += `<h3>${this.sel.length} itens selecionados</h3><p class="ed-hint">Arraste para mover o grupo · setas ajustam (Shift: uma casa)</p>
        <div class="ed-btns"><button class="ed-btn small" data-act="dup">Duplicar</button><button class="ed-btn small danger" data-act="del">Excluir</button></div>
        <div class="ed-btns"><button class="ed-btn small" data-act="front">Trazer para frente</button><button class="ed-btn small" data-act="back">Enviar para trás</button></div>
        ${f.sel('groupLayer', 'Mover objetos para a camada', '', [['', '—'], ...OBJECT_LAYERS.map((l) => [l, LAYER_NAMES[l]] as [string, string])])}`
    } else if (this.sel.length === 1) {
      const s = this.sel[0], it = this.itemOf(s)
      if (!it) { this.sel = []; return this.renderProps() }
      html += this.itemProps(s, it)
    } else html += this.mapProps()
    el.innerHTML = html
    this.fillSprites(el)
  }
  private itemProps(s: SelItem, it: any): string {
    const f = Fields, d = this.doc
    const del = `<div class="ed-btns"><button class="ed-btn small" data-act="dup">Duplicar</button><button class="ed-btn small danger" data-act="del">Excluir</button></div>`
    if (s.k === 'obj') {
      const o = it as MapObject, meta = this.scene.meta[o.kind]
      const frames = meta?.frames ?? 1
      return `<h3>Objeto</h3><div class="ed-prev" data-sprite="${esc(o.kind)}"></div>
        <p class="ed-id">${esc(o.id)} · ${esc(o.kind)}${o.frame !== undefined && o.frame >= frames ? ' · <b class="warn">quadro inexistente (invisível)</b>' : ''}</p>
        <div class="ed-2">${f.num('x', 'X', o.x, 0.05)}${f.num('y', 'Y', o.y, 0.05)}</div>
        <div class="ed-2">${f.num('dy', 'Altura (px)', o.dy ?? 0, 1)}${f.num('scale', 'Escala', o.scale ?? 1, 0.05, 0.1, 4)}</div>
        <div class="ed-2">${f.num('rot', 'Rotação (°)', o.rot ?? 0, 1, -360, 360)}${f.num('alpha', 'Opacidade', o.alpha ?? 1, 0.05, 0, 1)}</div>
        <div class="ed-2">${f.num('depth', 'Profundidade', o.depth ?? 0, 1, -99, 99)}${frames > 1 ? f.sel('frame', 'Quadro', String(o.frame ?? 0), Array.from({ length: Math.max(frames, (o.frame ?? 0) + 1) }, (_, i) => [String(i), String(i + 1)] as [string, string])) : ''}</div>
        ${f.sel('layer', 'Camada', o.layer, OBJECT_LAYERS.map((l) => [l, LAYER_NAMES[l]] as [string, string]))}
        ${f.chk('collision', 'Colisão (bloqueia a casa)', !!o.collision)}${f.chk('flip', 'Espelhado', !!o.flip)}
        ${f.sel('anchor', 'Âncora', o.anchor ?? 'center', [['center', 'Centro da casa'], ['top', 'Topo da casa']])}
        <p class="ed-id">Casa de profundidade: ${o.z ? o.z.join(',') : 'a própria'} <button class="ed-btn tiny" data-act="clearZ">usar a própria</button></p>
        <div class="ed-btns"><button class="ed-btn small" data-act="front">Trazer para frente</button><button class="ed-btn small" data-act="back">Enviar para trás</button></div>${del}`
    }
    if (s.k === 'light') {
      const l = it as MapLight
      return `<h3>Luz</h3><p class="ed-id">${esc(l.id)}</p>
        ${f.sel('kind', 'Tipo', l.kind, [['glow', 'Brilho (só luz)'], ['torch', 'Tocha'], ['lamp', 'Lampião'], ['blue', 'Chama azul']])}
        ${l.kind !== 'glow' ? f.sel('wall', 'Presa na parede', l.wall ?? '', [['', 'Não (solta numa casa)'], ['L', 'Parede da esquerda'], ['R', 'Parede da direita']]) : ''}
        ${l.wall ? f.num('at', 'Posição na parede', l.at ?? 0, 0.5, 0, d.n) : `<div class="ed-2">${f.num('x', 'X', l.x, 0.05)}${f.num('y', 'Y', l.y, 0.05)}</div>`}
        <div class="ed-2">${f.col('color', 'Cor', l.color)}${f.num('radius', 'Raio', l.radius, 1, 2, 160)}</div>
        <div class="ed-2">${f.num('intensity', 'Intensidade', l.intensity, 0.1, 0, 3)}${f.num('opacity', 'Opacidade', l.opacity, 0.05, 0, 1)}</div>
        <div class="ed-2">${f.num('flicker', 'Animação (tremor)', l.flicker, 0.1, 0, 4)}${f.num('dy', 'Altura (px)', l.dy ?? 0, 1)}</div>${del}`
    }
    if (s.k === 'npc') {
      const n = it as Npc
      const essential = this.id === 'vila' && (ESSENTIAL_NPCS as readonly string[]).includes(n.id)
      const chars = Object.entries(this.scene.meta).filter(([k, m]) => assetCategory(k, m.file, m.category) === 'npcs').map(([k]) => [k, k] as [string, string])
      return `<h3>NPC</h3><div class="ed-prev" data-sprite="${esc(n.sprite)}"></div><p class="ed-id">${esc(n.id)}${essential ? ' · <b>vínculo com o jogo</b> (não pode ser excluído nem perder a função)' : ''}</p>
        ${f.txt('name', 'Nome', n.name, 40)}
        ${f.sel('sprite', 'Sprite', n.sprite, chars)}
        <div class="ed-2">${f.num('x', 'X', n.x, 1, 0, d.n - 1)}${f.num('y', 'Y', n.y, 1, 0, d.n - 1)}</div>
        ${f.sel('facing', 'Olhando para', String(n.facing), [['-1', 'Esquerda'], ['1', 'Direita']])}
        ${f.sel('role', 'Função', n.role ?? 'conversa', NPC_ROLES.filter((r) => !essential ? r !== 'lia' && r !== 'ivo' || r === n.role : r === n.role).map((r) => [r, NPC_ROLE_NAMES[r]] as [string, string]), essential)}
        ${(n.role ?? 'conversa') === 'conversa' ? f.area('dialog', 'Fala', n.dialog ?? '', 400) : '<p class="ed-hint">A função abre a loja, o quadro de caçadas, a oficina ou a conversa da Lia, com as missões e o capítulo do jogo.</p>'}
        <p class="ed-id">Casa de conversa: ${n.stand.join(',')} <button class="ed-btn tiny" data-act="cells" data-v="npcStand">marcar</button></p>
        <p class="ed-id">Área de interação: ${(n.tap ?? []).length} casa(s) <button class="ed-btn tiny" data-act="cells" data-v="npcTap">editar</button></p>
        ${(n.role ?? 'conversa') === 'conversa' ? `<p class="ed-id">Patrulha: ${(n.patrol ?? []).length} ponto(s) <button class="ed-btn tiny" data-act="cells" data-v="npcPatrol">editar</button></p>` : ''}
        ${essential ? '' : del}`
    }
    if (s.k === 'spawn') {
      const sp = it as SpawnPoint
      const cr = Object.values(ENEMIES).map((e) => [e.id, `${e.boss ? '★ ' : ''}${e.name}${e.zone ? ' · ' + (ZONE_BY_ID[e.zone]?.name ?? '') : ''}`] as [string, string])
      return `<h3>Ponto de criaturas</h3><div class="ed-prev" data-sprite="${esc(ENEMIES[sp.creature]?.sprite ?? '')}"></div><p class="ed-id">${esc(sp.id)}</p>
        ${f.sel('creature', 'Criatura', sp.creature, cr)}
        <div class="ed-2">${f.num('count', 'Quantidade', sp.count, 1, 1, 4)}${f.num('respawn', 'Respawn (rodadas, 0 = não)', sp.respawn ?? 0, 1, 0, 20)}</div>
        <div class="ed-2">${f.num('levelMin', 'Nível mínimo', sp.levelMin ?? '', 1, 1, 99)}${f.num('levelMax', 'Nível máximo', sp.levelMax ?? '', 1, 1, 99)}</div>
        <p class="ed-hint">Sem faixa própria, a criatura segue a faixa da região (${esc(this.levelsHint())}).</p>
        ${f.sel('when', 'Aparece', sp.when ?? 'sempre', [['sempre', 'Sempre'], ['primeira', 'Só na primeira vitória'], ['repetir', 'Só ao repetir a arena']])}
        <div class="ed-2">${f.num('party', 'Grupo mínimo', sp.party ?? 1, 1, 1, 4)}${f.num('chance', 'Chance (0–1)', sp.chance ?? 1, 0.05, 0, 1)}</div>
        <div class="ed-2">${f.num('elite', 'Chance de elite', sp.elite ?? 0, 0.05, 0, 1)}${f.txt('group', 'Grupo (rótulo)', sp.group ?? '', 24)}</div>
        ${f.sel('alt', 'Variante ao repetir', sp.alt ?? '', [['', '—'], ...cr])}${sp.alt ? f.num('altChance', 'Chance da variante', sp.altChance ?? 0, 0.05, 0, 1) : ''}
        <p class="ed-id">Casas de surgimento: ${sp.at.length} <button class="ed-btn tiny" data-act="cells" data-v="spawnAt">editar</button></p>
        <p class="ed-id">Área de movimentação: ${sp.area?.length ? sp.area.length + ' casa(s)' : 'livre'} <button class="ed-btn tiny" data-act="cells" data-v="spawnArea">editar</button>${sp.area?.length ? ' <button class="ed-btn tiny" data-act="clearArea">livre</button>' : ''}</p>${del}`
    }
    if (s.k === 'portal') {
      const p = it as Portal
      const targets = this.maps.filter((m) => m.kind === 'explore' && m.id !== this.id)
      const tgt = targets.find((m) => m.id === p.map)
      return `<h3>Portal</h3><p class="ed-id">${esc(p.id)}</p>${f.txt('name', 'Nome', p.name, 40)}
        ${f.sel('to', 'Leva para', p.to, [['cacadas', 'Quadro de caçadas'], ['mapa', 'Outro mapa de andar']])}
        ${p.to === 'mapa' ? f.sel('map', 'Mapa', p.map ?? '', [['', '—'], ...targets.map((m) => [m.id, m.name] as [string, string])]) + (tgt ? f.sel('entry', 'Entrada no destino', p.entry ?? '', [['', '—'], ...tgt.entries.map((e) => [e.id, e.name] as [string, string])]) : '') : ''}
        <p class="ed-hint">O destino precisa estar publicado para o portal funcionar no jogo.</p>
        <p class="ed-id">Casas: ${p.cells.length} <button class="ed-btn tiny" data-act="cells" data-v="portal">editar</button></p>${del}`
    }
    if (s.k === 'entry') {
      const e = it as Entry
      return `<h3>Entrada</h3><p class="ed-id">${esc(e.id)}${this.id === 'vila' && (e.id === 'spawn' || e.id === 'retorno') ? ' · usada pelo jogo (início e volta das caçadas)' : ''}</p>${f.txt('name', 'Nome', e.name, 40)}
        <div class="ed-2">${f.num('x', 'X', e.x, 1, 0, d.n - 1)}${f.num('y', 'Y', e.y, 1, 0, d.n - 1)}</div>${del}`
    }
    const sp = it as Spot
    return `<h3>Área de interação</h3><p class="ed-id">${esc(sp.id)}</p>${f.txt('name', 'Nome', sp.name, 40)}
      ${f.sel('action', 'Ao tocar', sp.action ?? 'texto', [['texto', 'Mostra o texto'], ['loja', 'Abre a Banca'], ['oficina', 'Abre a Oficina'], ['cacadas', 'Abre as caçadas']])}
      ${f.area('text', 'Texto', sp.text, 400)}
      <p class="ed-id">Casas: ${sp.cells.length} <button class="ed-btn tiny" data-act="cells" data-v="spot">editar</button></p>${del}`
  }
  private levelsHint() { const r = this.doc.useFor ?? regionOfMap(this.id); return r ? `${REGIONS[r].levels.join('–')} em ${REGIONS[r].name}` : 'da região escolhida no teste' }
  private mapProps(): string {
    const f = Fields, d = this.doc, i = this.info
    const walls = Object.keys(this.scene.meta).filter((k) => /^walls/.test(k)).map((k) => [k, k] as [string, string])
    const slabs = Object.keys(this.scene.meta).filter((k) => /^slab_l/.test(k)).map((k) => [k.replace(/^slab_l/, '') || '(cripta)', k.replace(/^slab_l_?/, '') || 'cripta'] as [string, string])
    const slabNow = d.slab[0].replace(/^slab_l/, '') || '(cripta)'
    const builtin = !!i?.builtin
    const scripted = d.kind === 'arena' && !d.spawns.length
    return `<h3>Mapa</h3><p class="ed-id">${esc(d.id)} · ${d.kind === 'arena' ? 'Arena de caça (8×8)' : `Mapa de andar (${d.n}×${d.n})`}${builtin ? ' · mapa do jogo' : ' · mapa novo'}</p>
      ${f.txt('m.name', 'Nome', d.name, 40)}${f.txt('m.region', 'Região (grupo)', d.region, 40)}
      <div class="ed-2">${f.num('m.levels0', 'Nível mínimo', d.levels[0], 1, 1, 99)}${f.num('m.levels1', 'Nível máximo', d.levels[1], 1, 1, 99)}</div>
      ${f.sel('m.theme', 'Tema', d.theme, THEMES.map((t) => [t, THEME_NAMES[t]] as [string, string]))}
      ${f.chk('m.atmosphere', 'Atmosfera do tema (partículas, vinheta, folhagem)', d.atmosphere)}
      ${f.sel('m.ambient', 'Variante da atmosfera', d.ambient ?? '', [['', 'Padrão do tema'], ...AMBIENTS.map((a) => [a, a] as [string, string])])}
      ${f.sel('m.walls', 'Paredes do fundo', d.walls, walls)}${f.sel('m.slab', 'Lajes da borda', slabNow, slabs)}
      ${d.kind === 'explore' ? `<div class="ed-2">${f.num('m.n', 'Tamanho (6–16)', d.n, 1, 6, 16)}<button class="ed-btn small" data-act="resize">Redimensionar</button></div>` : ''}
      ${d.kind === 'arena' && !builtin ? f.sel('m.useFor', 'Usar no lugar da arena de', d.useFor ?? '', [['', '— (só teste)'], ...REGION_ORDER.map((r) => [r, REGIONS[r].name] as [string, string])]) : ''}
      <h3>Efeitos ambientais</h3>
      ${d.effects.map((e, k) => `<div class="ed-fx"><b>${EFFECT_NAMES[e.type]}</b><button class="ed-btn tiny danger" data-act="fxDel" data-v="${k}">✕</button>
        <div class="ed-2">${f.num(`fx.${k}.count`, 'Partículas', e.count, 1, 1, 80)}${f.num(`fx.${k}.speed`, 'Velocidade', e.speed, 0.1, 0.1, 4)}</div>
        <div class="ed-2">${f.num(`fx.${k}.opacity`, 'Opacidade', e.opacity, 0.05, 0.05, 1)}${f.col(`fx.${k}.color`, 'Cor', e.color ?? 0xffffff)}</div></div>`).join('') || '<p class="ed-hint">Escolha um efeito em Partículas, no catálogo.</p>'}
      ${d.kind === 'arena' ? `<h3>Arena</h3>
        <p class="ed-id">Início do herói: ${d.hero.join(',')} <button class="ed-btn tiny" data-act="cells" data-v="hero">marcar</button></p>
        <p class="ed-id">Vaga da companheira: ${d.ally.join(',')} <button class="ed-btn tiny" data-act="cells" data-v="ally">marcar</button></p>
        <p class="ed-id">Vagas do grupo: ${d.allies.map((a) => a.join(',')).join(' · ')} <button class="ed-btn tiny" data-act="cells" data-v="allies">marcar</button></p>
        <p class="ed-id">Área de surgimento: ${d.enemyZone.length} casa(s) <button class="ed-btn tiny" data-act="cells" data-v="enemyZone">editar</button></p>
        <p class="ed-id">Objetivo do capítulo: ${(d.goal ?? []).length} casa(s) <button class="ed-btn tiny" data-act="cells" data-v="goal">editar</button></p>
        <p class="ed-hint">${scripted ? 'Encontro roteirizado do jogo (Cripta, Clareira, Mina, Ruínas, Fundição). Adicionar criaturas pelo catálogo troca para o encontro montado aqui.' : `${d.spawns.length} ponto(s) de criaturas · escolha em Monstros ou Chefes e clique numa casa.`}</p>` : ''}
      ${builtin ? `<div class="ed-btns"><button class="ed-btn small" data-act="revert">Restaurar o original do jogo</button></div>` : ''}
      <p class="ed-hint">Atalhos: V selecionar · B pincel · E borracha · G grade · Delete excluir · Ctrl+D duplicar · Ctrl+Z/Y desfazer/refazer · Ctrl+C/V copiar/colar · Ctrl+S salvar · Esc cancelar · F8 sair</p>`
  }

  // ------------------------------------------------------------ eventos da interface
  private onClick(e: MouseEvent) {
    const t = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')
    if (!t || t.tagName === 'SELECT') return
    const v = t.dataset.v ?? ''
    const act = t.dataset.act!
    e.stopPropagation()
    switch (act) {
      case 'tool': this.tool = v as Tool; this.cellEdit = null; if (!['object', 'npc', 'spawn', 'light'].includes(v)) this.placing = null; this.renderTools(); this.renderCatalog(); this.drawOverlay(); return
      case 'size': this.brush.size = Number(v); return this.renderTools()
      case 'blayer': this.brush.layer = v as 'terreno' | 'piso'; return this.renderTools()
      case 'coll-brush': this.brush.coll = v; return this.renderTools()
      case 'lhide': this.hidden.has(v as LayerId) ? this.hidden.delete(v as LayerId) : this.hidden.add(v as LayerId); this.sel = this.sel.filter((s) => !this.hidden.has(this.layerOfSel(s))); this.renderLayers(); this.renderProps(); return this.render()
      case 'llock': this.locked.has(v as LayerId) ? this.locked.delete(v as LayerId) : this.locked.add(v as LayerId); this.sel = this.sel.filter((s) => !this.locked.has(this.layerOfSel(s))); this.renderLayers(); this.renderProps(); return this.drawOverlay()
      case 'cat': this.cat = v as CategoryId; return this.renderCatalog()
      case 'pick': if ((e.target as HTMLElement).closest('.ed-x')) return; return this.choose(v, t.dataset.kind!)
      case 'grid': this.grid = !this.grid; this.renderTop(); return this.drawOverlay()
      case 'snap': this.snap = !this.snap; return this.renderTop()
      case 'coll': this.showColl = !this.showColl; this.renderTop(); return this.drawOverlay()
      case 'undo': return this.undo()
      case 'redo': return this.redo()
      case 'save': void this.save(); return
      case 'publish': void this.publish(); return
      case 'test': void this.test(); return
      case 'exit': void this.exit(); return
      case 'dup': return this.duplicate()
      case 'del': return this.removeSel()
      case 'front': return this.depth(1)
      case 'back': return this.depth(-1)
      case 'clearZ': { const o = this.itemOf(this.sel[0]); if (o) { this.before(); delete o.z; this.changed(true) } return }
      case 'clearArea': { const o = this.itemOf(this.sel[0]); if (o) { this.before(); delete o.area; this.changed(true) } return }
      case 'cells': { const s = this.sel[0]; this.cellEdit = { what: v as CellEdit['what'], id: s ? s.id : undefined, idx: 0 }; this.renderProps(); return this.drawOverlay() }
      case 'endCells': this.cellEdit = null; this.renderProps(); return this.drawOverlay()
      case 'fxDel': this.before(); this.doc.effects.splice(Number(v), 1); return this.changed(true)
      case 'resize': {
        const n = Number((this.el.querySelector('[data-f="m.n"]') as HTMLInputElement).value)
        if (!(n >= 6 && n <= 16) || n === this.doc.n) return
        this.before(); this.doc = resizeDoc(this.doc, n); this.sel = []; this.changed(true); this.host.toast(`Mapa agora tem ${n}×${n} casas`); return
      }
      case 'revert': void this.revert(); return
      case 'browse': return this.browse()
      case 'openMapCard': this.closeModal(); void this.switchMap(v); return
      case 'newMap': return this.newMapDialog()
      case 'dupMap': return this.dupDialog()
      case 'renameMap': return this.renameDialog()
      case 'deleteMap': return this.deleteDialog()
      case 'history': void this.history(); return
      case 'restoreVer': void this.restoreVersion(Number(v)); return
      case 'export': return this.exportDoc()
      case 'import': return this.importDoc()
      case 'importAsset': return this.importAssetDialog()
      case 'assetCfg': return this.assetCfgDialog(v)
      case 'assetDel': void this.assetDel(v); return
      case 'closeModal': return this.closeModal()
      case 'runTest': {
        const region = (this.el.querySelector('[data-m="region"]') as HTMLSelectElement).value
        const first = (this.el.querySelector('[data-m="first"]') as HTMLInputElement).checked
        this.closeModal(); this.hide(); this.host.testArena(this.id, region, first); return
      }
      case 'modalOk': this.modalResolve?.(true); return
      case 'modalNo': this.modalResolve?.(false); return
      case 'modalAlt': this.modalResolve?.('alt'); return
      case 'createMap': void this.createMap(); return
      case 'doDup': void this.doDup(); return
      case 'doRename': void this.doRename(); return
      case 'doDelete': void this.doDelete(); return
      case 'doImport': void this.doImport(); return
      case 'doAsset': void this.doAsset(); return
      case 'doAssetCfg': void this.doAssetCfg(v); return
    }
  }
  private onChange(e: Event) {
    const t = e.target as HTMLInputElement
    if (t.dataset.actChange === 'openMap') { void this.switchMap(t.value); return }
    const fpath = t.dataset.f
    if (!fpath) return
    const raw = t.type === 'checkbox' ? t.checked : t.type === 'number' ? (t.value === '' ? undefined : Number(t.value)) : t.type === 'color' ? parseInt(t.value.slice(1), 16) : t.value
    if (t.type === 'number' && raw !== undefined && !Number.isFinite(raw as number)) return
    this.before()
    const d = this.doc
    let panel = false
    if (fpath.startsWith('m.')) {
      const k = fpath.slice(2)
      if (k === 'levels0') d.levels[0] = Number(raw)
      else if (k === 'levels1') d.levels[1] = Number(raw)
      else if (k === 'ambient') { if (raw) d.ambient = raw as MapDoc['ambient']; else delete d.ambient }
      else if (k === 'useFor') d.useFor = (raw || null) as RegionId | null
      else if (k === 'slab') { const suf = raw === 'cripta' ? '' : '_' + raw; d.slab = ['slab_l' + suf, 'slab_r' + suf] }
      else if (k === 'n') { this.undoStack.pop(); return }
      else (d as any)[k] = raw
      panel = k === 'theme'
    } else if (fpath.startsWith('fx.')) {
      const [, i, k] = fpath.split('.')
      ;(d.effects[Number(i)] as any)[k] = raw
    } else if (fpath === 'groupLayer') {
      if (!raw) { this.undoStack.pop(); return }
      for (const s of this.sel) if (s.k === 'obj') (this.itemOf(s) as MapObject).layer = raw as ObjectLayer
      panel = true
    } else {
      const s = this.sel[0]
      const it = s && this.itemOf(s)
      if (!it) { this.undoStack.pop(); return }
      const optional = ['dy', 'scale', 'rot', 'alpha', 'depth', 'frame', 'respawn', 'levelMin', 'levelMax', 'party', 'chance', 'elite', 'altChance', 'group', 'alt', 'dialog']
      let val: unknown = raw
      if (fpath === 'facing') val = Number(raw)
      if (fpath === 'frame') val = Number(raw)
      if (fpath === 'wall') { if (raw) { it.wall = raw; it.at ??= 2 } else { delete it.wall; delete it.at } panel = true }
      else if (optional.includes(fpath) && (val === undefined || val === '' || (fpath === 'scale' && val === 1) || (fpath === 'alpha' && val === 1) || ((fpath === 'dy' || fpath === 'rot' || fpath === 'depth' || fpath === 'frame' || fpath === 'respawn') && val === 0))) delete it[fpath]
      else if (fpath === 'collision' || fpath === 'flip') { if (val) it[fpath] = true; else { delete it[fpath]; if (fpath === 'collision' && s.k === 'obj') this.freeCell(it) } }
      else if (fpath === 'anchor') { if (val === 'top') it.anchor = 'top'; else delete it.anchor }
      else it[fpath] = val
      if (['kind', 'role', 'to', 'map', 'creature', 'alt', 'sprite', 'layer'].includes(fpath)) panel = true
      if (fpath === 'to' && val === 'cacadas') { delete it.map; delete it.entry }
      if (fpath === 'role' && val !== 'conversa') delete it.patrol
    }
    this.changed(panel)
  }
  private onKey(e: KeyboardEvent) {
    if (!this.open) return
    if (e.key === 'F8') { e.preventDefault(); e.stopPropagation(); void this.exit(); return }
    const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)
    const modal = !(this.el.querySelector('#edModal') as HTMLElement).hidden
    e.stopPropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      if (modal) return this.closeModal()
      if (typing) return (e.target as HTMLElement).blur()
      if (this.cellEdit) { this.cellEdit = null; this.renderProps(); return this.drawOverlay() }
      if (this.placing) { this.placing = null; this.tool = 'select'; this.renderTools(); this.renderCatalog(); return this.drawOverlay() }
      if (this.area) { this.area = null; return this.drawOverlay() }
      if (this.sel.length) return this.select([])
      return
    }
    if (typing || modal) return
    const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey
    if (ctrl && k === 's') { e.preventDefault(); void this.save(); return }
    if (ctrl && k === 'z' && !e.shiftKey) { e.preventDefault(); return this.undo() }
    if (ctrl && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); return this.redo() }
    if (ctrl && k === 'd') { e.preventDefault(); return this.duplicate() }
    if (ctrl && k === 'c') { e.preventDefault(); return this.copy() }
    if (ctrl && k === 'v') { e.preventDefault(); return this.paste() }
    if (ctrl) return
    if (k === 'delete' || k === 'backspace') { e.preventDefault(); return this.removeSel() }
    if (k === 'v') { this.tool = 'select'; this.placing = null }
    else if (k === 'b') this.tool = 'brush'
    else if (k === 'e') this.tool = 'eraser'
    else if (k === 'g') { this.grid = !this.grid; this.renderTop(); return this.drawOverlay() }
    else if (k.startsWith('arrow')) {
      e.preventDefault()
      const step = e.shiftKey ? 1 : 0.1
      return this.nudge(k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0, k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0)
    } else return
    this.cellEdit = null
    this.renderTools()
    this.renderCatalog()
    this.drawOverlay()
  }

  // ------------------------------------------------------------ janelas
  private modalResolve: ((v: boolean | 'alt') => void) | null = null
  private modal(html: string) {
    const m = this.el.querySelector('#edModal') as HTMLElement
    ;(this.el.querySelector('#edDialog') as HTMLElement).innerHTML = html
    m.hidden = false
    this.fillSprites(m)
    m.querySelector<HTMLInputElement>('input:not([type=checkbox]),textarea')?.focus()
  }
  private closeModal() {
    (this.el.querySelector('#edModal') as HTMLElement).hidden = true
    if (this.modalResolve) { const r = this.modalResolve; this.modalResolve = null; r(false) }
  }
  private confirm(title: string, text: string, ok = 'Confirmar', alt?: string): Promise<boolean | 'alt'> {
    return new Promise((resolve) => {
      this.modal(`<h2>${title}</h2><p>${text}</p><div class="ed-btns"><button class="ed-btn alt" data-act="modalNo">Cancelar</button>${alt ? `<button class="ed-btn alt" data-act="modalAlt">${esc(alt)}</button>` : ''}<button class="ed-btn" data-act="modalOk">${esc(ok)}</button></div>`)
      this.modalResolve = (v) => { this.modalResolve = null; (this.el.querySelector('#edModal') as HTMLElement).hidden = true; resolve(v) }
    })
  }
  // alterações não salvas: salvar, descartar ou cancelar
  private async askSave(): Promise<boolean> {
    const r = await this.confirm('Alterações não salvas', `O mapa <b>${esc(this.doc.name)}</b> tem alterações que ainda não foram salvas no rascunho.`, 'Salvar', 'Descartar')
    if (r === 'alt') { this.dirty = false; return true }
    if (r === true) return this.save()
    return false
  }
  private async switchMap(id: string) {
    if (id === this.id) return
    if (this.dirty && !(await this.askSave())) { this.renderTop(); return }
    try { await this.loadMap(id) } catch (e) { this.fail(e) }
  }
  private browse() {
    const groups = new Map<string, MapInfo[]>()
    for (const m of this.maps) { const g = groups.get(m.region) ?? []; g.push(m); groups.set(m.region, g) }
    const thumbs: [string, string][] = []
    const html = `<h2>Mapas</h2><div class="ed-maps">${[...groups].sort((a, b) => a[0].localeCompare(b[0])).map(([g, list]) => `<h3>${esc(g)}</h3><div class="ed-mapgrid">${list.map((m) => {
      thumbs.push([m.id, 'thumb-' + m.id])
      return `<button class="ed-mapcard ${m.id === this.id ? 'on' : ''}" data-act="openMapCard" data-v="${esc(m.id)}"><span id="thumb-${esc(m.id)}" class="ed-mthumb"></span><b>${esc(m.name)}</b><small>${m.kind === 'arena' ? 'Arena' : 'Mapa de andar'} · nv ${m.levels.join('–')}${m.unpublished ? ' · rascunho' : ''}${!m.publishedRev ? ' · não publicado' : ''}</small></button>`
    }).join('')}</div>`).join('')}</div><div class="ed-btns"><button class="ed-btn alt" data-act="closeModal">Fechar</button></div>`
    this.modal(html)
    // miniaturas: o mapa como está no jogo (publicado)
    for (const [id, el] of thumbs) {
      const box = this.el.querySelector('#' + CSS.escape(el))
      if (!box || !MAPS[id]) continue
      try { const c = this.scene.snapshot(id); c.style.width = '100%'; box.appendChild(c) } catch { /* sem miniatura */ }
    }
  }
  private newMapDialog() {
    this.modal(`<h2>Novo mapa</h2>
      ${Fields.txt('', 'Id (letras minúsculas, números, - e _)', '', 32, 'nid')}${Fields.txt('', 'Nome', '', 40, 'nname')}
      <label class="ed-f"><span>Tipo</span><select data-m="nkind"><option value="explore">Mapa de andar (como a vila: NPCs, portais)</option><option value="arena">Arena de caça (8×8, criaturas e combate)</option></select></label>
      <label class="ed-f"><span>Tema</span><select data-m="ntheme">${THEMES.map((t) => `<option value="${t}">${THEME_NAMES[t]}</option>`).join('')}</select></label>
      <label class="ed-f"><span>Tamanho (mapas de andar, 6–16)</span><input type="number" data-m="nn" value="10" min="6" max="16"></label>
      <div class="ed-btns"><button class="ed-btn alt" data-act="closeModal">Cancelar</button><button class="ed-btn" data-act="createMap">Criar</button></div>`)
  }
  private val(k: string) { return (this.el.querySelector(`[data-m="${k}"]`) as HTMLInputElement | null)?.value ?? '' }
  private async createMap(from?: string) {
    try {
      const body = from ? { id: this.val('nid').trim(), name: this.val('nname').trim(), from } : { id: this.val('nid').trim(), name: this.val('nname').trim(), kind: this.val('nkind'), theme: this.val('ntheme'), n: Number(this.val('nn')) }
      if (this.dirty && !(await this.save())) return
      const r = await this.api('POST', 'maps', body)
      this.closeModal()
      this.updateInfo(r.info)
      await this.loadMap(r.info.id)
      this.host.toast(from ? 'Mapa duplicado (rascunho)' : 'Mapa criado (rascunho). Publique quando estiver pronto.')
    } catch (e) { this.fail(e) }
  }
  private dupDialog() {
    this.modal(`<h2>Duplicar ${esc(this.doc.name)}</h2>${Fields.txt('', 'Id do novo mapa', this.id + '-copia', 32, 'nid')}${Fields.txt('', 'Nome', this.doc.name + ' (cópia)', 40, 'nname')}
      <p class="ed-hint">A cópia é um mapa novo, em rascunho. NPCs com função (loja, capítulo) ficam só no original.</p>
      <div class="ed-btns"><button class="ed-btn alt" data-act="closeModal">Cancelar</button><button class="ed-btn" data-act="doDup">Duplicar</button></div>`)
  }
  private async doDup() { await this.createMap(this.id) }
  private renameDialog() {
    this.modal(`<h2>Renomear</h2>${Fields.txt('', 'Nome', this.doc.name, 40, 'rname')}<div class="ed-btns"><button class="ed-btn alt" data-act="closeModal">Cancelar</button><button class="ed-btn" data-act="doRename">Renomear</button></div>`)
  }
  private async doRename() {
    const name = this.val('rname').trim()
    if (!name) return
    this.before()
    this.doc.name = name
    this.closeModal()
    this.changed(true)
    await this.save()
  }
  private deleteDialog() {
    this.modal(`<h2>Excluir ${esc(this.doc.name)}?</h2>
      <p>O mapa sai da lista e do jogo. Uma cópia de segurança fica no histórico do servidor. Mapas do jogo e mapas usados por portais ou regiões não podem ser excluídos.</p>
      ${Fields.txt('', `Digite <b>${esc(this.id)}</b> para confirmar`, '', 32, 'did')}
      <div class="ed-btns"><button class="ed-btn alt" data-act="closeModal">Cancelar</button><button class="ed-btn danger" data-act="doDelete">Excluir</button></div>`)
  }
  private async doDelete() {
    try {
      await this.api('POST', `maps/${encodeURIComponent(this.id)}/delete`, { confirm: this.val('did').trim() })
      this.closeModal()
      this.host.toast('Mapa excluído')
      this.dirty = false
      this.maps = this.maps.filter((m) => m.id !== this.id)
      await this.loadMap('vila')
    } catch (e) { this.fail(e) }
  }
  private async revert() {
    if (!(await this.confirm('Restaurar o original?', 'O rascunho volta a ser o mapa como ele é no código do jogo. O rascunho atual fica no histórico.', 'Restaurar'))) return
    try { await this.api('POST', `maps/${encodeURIComponent(this.id)}/revert`); await this.loadMap(this.id); this.host.toast('Original restaurado no rascunho') } catch (e) { this.fail(e) }
  }
  private async history() {
    try {
      const r = await this.api('GET', `maps/${encodeURIComponent(this.id)}/versions`)
      const rows = (r.versions as { id: number; kind: string; rev: number; note: string; author: string; created_at: number }[]).map((v) => `<tr><td>${when(v.created_at)}</td><td>${esc(KIND_NAMES[v.kind] ?? v.kind)}${v.rev ? ' v' + v.rev : ''}</td><td>${esc(v.note ?? '')}</td><td>${esc(v.author ?? 'jogo')}</td><td><button class="ed-btn tiny" data-act="restoreVer" data-v="${v.id}">Restaurar</button></td></tr>`).join('')
      this.modal(`<h2>Histórico de ${esc(this.doc.name)}</h2><p class="ed-hint">Restaurar copia a versão para o rascunho (nada é publicado sem você).</p><div class="ed-table"><table><thead><tr><th>Quando</th><th>Tipo</th><th>Nota</th><th>Quem</th><th></th></tr></thead><tbody>${rows}</tbody></table></div><div class="ed-btns"><button class="ed-btn alt" data-act="closeModal">Fechar</button></div>`)
    } catch (e) { this.fail(e) }
  }
  private async restoreVersion(v: number) {
    if (this.dirty && !(await this.askSave())) return
    try { await this.api('POST', `maps/${encodeURIComponent(this.id)}/restore`, { version: v }); this.closeModal(); await this.loadMap(this.id); this.host.toast('Versão restaurada no rascunho') } catch (e) { this.fail(e) }
  }
  private exportDoc() {
    const blob = new Blob([JSON.stringify(this.doc, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `mapa-${this.id}.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    this.host.toast('JSON do rascunho exportado')
  }
  private importDoc() {
    this.modal(`<h2>Importar JSON</h2><p>O arquivo vira o rascunho de <b>${esc(this.doc.name)}</b> depois de validado pelo servidor. O rascunho atual fica no histórico.</p>
      <input type="file" accept="application/json,.json" data-m="ifile"><div class="ed-btns"><button class="ed-btn alt" data-act="closeModal">Cancelar</button><button class="ed-btn" data-act="doImport">Importar</button></div>`)
  }
  private async doImport() {
    const f = (this.el.querySelector('[data-m="ifile"]') as HTMLInputElement).files?.[0]
    if (!f) return this.host.toast('Escolha um arquivo', true)
    try {
      const doc = JSON.parse(await f.text())
      await this.api('POST', `maps/${encodeURIComponent(this.id)}/import`, { doc })
      this.closeModal()
      await this.loadMap(this.id)
      this.host.toast('JSON importado no rascunho')
    } catch (e) { this.fail(e instanceof SyntaxError ? new Error('O arquivo não é um JSON válido') : e) }
  }
  private importAssetDialog() {
    this.modal(`<h2>Importar asset (PNG transparente)</h2>
      <p class="ed-hint">Use só arte própria ou com licença que permita uso e redistribuição no jogo. Quadros de animação lado a lado, da esquerda para a direita.</p>
      <input type="file" accept="image/png" data-m="afile">
      ${Fields.txt('', 'Nome', '', 40, 'aname')}
      <label class="ed-f"><span>Categoria</span><select data-m="acat">${CATEGORIES.filter((c) => c !== 'monstros' && c !== 'chefes' && c !== 'particulas').map((c) => `<option value="${c}" ${c === this.cat ? 'selected' : ''}>${CATEGORY_NAMES[c]}</option>`).join('')}</select></label>
      <div class="ed-2"><label class="ed-f"><span>Quadros</span><input type="number" data-m="aframes" value="1" min="1" max="16"></label><label class="ed-f"><span>Escala</span><input type="number" data-m="ascale" value="1" step="0.05" min="0.1" max="4"></label></div>
      <div class="ed-2"><label class="ed-f"><span>Âncora X (px, vazio = meio)</span><input type="number" data-m="aax"></label><label class="ed-f"><span>Âncora Y (px, vazio = pé)</span><input type="number" data-m="aay"></label></div>
      <div class="ed-btns"><button class="ed-btn alt" data-act="closeModal">Cancelar</button><button class="ed-btn" data-act="doAsset">Importar</button></div>`)
  }
  private async doAsset() {
    const f = (this.el.querySelector('[data-m="afile"]') as HTMLInputElement).files?.[0]
    if (!f) return this.host.toast('Escolha um PNG', true)
    const q = new URLSearchParams({ name: this.val('aname') || f.name.replace(/\.png$/i, ''), category: this.val('acat'), frames: this.val('aframes') || '1', scale: this.val('ascale') || '1' })
    if (this.val('aax')) q.set('ax', this.val('aax'))
    if (this.val('aay')) q.set('ay', this.val('aay'))
    try {
      const r = await this.api('POST', 'assets?' + q.toString(), undefined, f)
      const list = await this.api('GET', 'assets')
      await this.host.setAssets(list.assets)
      this.closeModal()
      this.cat = r.asset.category
      this.choose(r.asset.name, (r.asset.category === 'pisos' || r.asset.category === 'terrenos') && r.asset.fw === 32 && r.asset.fh === 20 ? 'tile' : r.asset.category === 'npcs' ? 'npc' : 'object')
      this.renderCatalog()
      this.host.toast(`Asset “${r.asset.label}” importado e pronto para usar`)
    } catch (e) { this.fail(e) }
  }
  private assetCfgDialog(name: string) {
    const a = this.host.assets().find((x) => x.name === name)
    if (!a) return
    this.modal(`<h2>Configurar ${esc(a.label)}</h2><div class="ed-prev" data-sprite="${esc(a.name)}"></div>
      ${Fields.txt('', 'Nome', a.label, 40, 'cname')}
      <label class="ed-f"><span>Categoria</span><select data-m="ccat">${CATEGORIES.filter((c) => c !== 'monstros' && c !== 'chefes' && c !== 'particulas').map((c) => `<option value="${c}" ${c === a.category ? 'selected' : ''}>${CATEGORY_NAMES[c]}</option>`).join('')}</select></label>
      <div class="ed-2"><label class="ed-f"><span>Âncora X</span><input type="number" data-m="cax" value="${a.ax}"></label><label class="ed-f"><span>Âncora Y</span><input type="number" data-m="cay" value="${a.ay}"></label></div>
      <label class="ed-f"><span>Escala</span><input type="number" data-m="cscale" value="${a.scale ?? 1}" step="0.05" min="0.1" max="4"></label>
      <div class="ed-btns"><button class="ed-btn alt" data-act="closeModal">Cancelar</button><button class="ed-btn" data-act="doAssetCfg" data-v="${esc(a.name)}">Salvar</button></div>`)
  }
  private async doAssetCfg(name: string) {
    try {
      await this.api('POST', 'assets/' + name.replace(/^custom_/, ''), { name: this.val('cname'), category: this.val('ccat'), ax: Number(this.val('cax')), ay: Number(this.val('cay')), scale: Number(this.val('cscale')) })
      const list = await this.api('GET', 'assets')
      await this.host.setAssets(list.assets)
      this.closeModal()
      this.renderCatalog()
      this.render()
    } catch (e) { this.fail(e) }
  }
  private async assetDel(name: string) {
    const a = this.host.assets().find((x) => x.name === name)
    if (!a) return
    if ((await this.confirm(`Excluir o asset “${esc(a.label)}”?`, 'O arquivo é apagado do servidor. Só dá para excluir assets que nenhum mapa (rascunho ou publicado) usa.', 'Excluir')) !== true) return
    try {
      const id = name.replace(/^custom_/, '')
      await this.api('POST', `assets/${id}/delete`, { confirm: id })
      const list = await this.api('GET', 'assets')
      await this.host.setAssets(list.assets)
      delete this.scene.meta[name]
      this.renderCatalog()
      this.host.toast('Asset excluído')
    } catch (e) { this.fail(e) }
  }
}

const EDIT_NAMES: Record<CellEdit['what'], string> = {
  spawnAt: 'casas de surgimento', spawnArea: 'área de movimentação', portal: 'casas do portal', spot: 'casas da interação', npcTap: 'área de interação do NPC',
  npcPatrol: 'pontos de patrulha', npcStand: 'casa de conversa', enemyZone: 'área de surgimento', goal: 'objetivo do capítulo', hero: 'início do herói', ally: 'vaga da companheira', allies: 'vaga do grupo',
}
// campos do painel de propriedades (data-f liga o campo à propriedade do item selecionado)
const Fields = {
  num: (f: string, label: string, v: number | string, step = 1, min?: number, max?: number) => `<label class="ed-f"><span>${label}</span><input type="number" data-f="${f}" value="${esc(v)}" step="${step}"${min !== undefined ? ` min="${min}"` : ''}${max !== undefined ? ` max="${max}"` : ''}></label>`,
  txt: (f: string, label: string, v: string, max = 40, m?: string) => `<label class="ed-f"><span>${label}</span><input type="text" ${m ? `data-m="${m}"` : `data-f="${f}"`} value="${esc(v)}" maxlength="${max}"></label>`,
  area: (f: string, label: string, v: string, max = 400) => `<label class="ed-f"><span>${label}</span><textarea data-f="${f}" maxlength="${max}" rows="3">${esc(v)}</textarea></label>`,
  sel: (f: string, label: string, v: string, opts: [string, string][], disabled = false) => `<label class="ed-f"><span>${label}</span><select data-f="${f}" ${disabled ? 'disabled' : ''}>${opts.map(([k, n]) => `<option value="${esc(k)}" ${k === v ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>`,
  chk: (f: string, label: string, v: boolean) => `<label class="ed-c"><input type="checkbox" data-f="${f}" ${v ? 'checked' : ''}> ${label}</label>`,
  col: (f: string, label: string, v: number) => `<label class="ed-f"><span>${label}</span><input type="color" data-f="${f}" value="${hex(v)}"></label>`,
}
