// Editor de mundo: documento editável de um mapa. Tudo o que o mapa tem fica em dados (nenhuma posição no código):
// piso por casa em duas camadas, altura, colisão, objetos, luzes, efeitos, NPCs, pontos de criaturas, portais e entradas.
// Este módulo converte os mapas do jogo para o documento (migração), compila o documento para o formato que o motor usa
// (MapDef) e valida tudo com rigor: o servidor só grava ou publica um documento que passou por validateDoc.
import { MAPS, NPCS, SPOTS, GATE_CELLS, VILA_SPAWN, VILA_RETURN, TILE, tileAt, charAt, type MapDef, type Prop, type Light, type Glow, type Npc, type Spot, type Portal, type Entry, type Ambient, type NpcRole } from './maps.ts'
import { REGIONS, ENEMIES, type RegionId, type Spawn } from './data.ts'
import { ZONES } from './catalog.ts'
import type { XY } from './rules.ts'

export const DOC_VERSION = 1
export type Theme = MapDef['theme']
export const THEMES: Theme[] = ['cripta', 'bosque', 'mina', 'ruinas', 'fundicao', 'vila', 'breu', 'cemiterio', 'cristal', 'pantano', 'inverno', 'deserto']
export const THEME_NAMES: Record<Theme, string> = {
  cripta: 'Cripta', bosque: 'Clareira', mina: 'Mina', ruinas: 'Ruínas', fundicao: 'Fundição', vila: 'Vila', breu: 'Bosque do Breu',
  cemiterio: 'Cemitério', cristal: 'Minas de Cristal', pantano: 'Pântano', inverno: 'Inverno Eterno', deserto: 'Deserto',
}
export const AMBIENTS: Ambient[] = ['breu', 'charco', 'ninho', 'coracao', 'lapides', 'capela', 'ossario', 'mausoleu', 'veios', 'fenda', 'geodo', 'colosso', 'brejo', 'mangue', 'fossa', 'covil', 'passo', 'fortim', 'geleira', 'pico', 'dunas', 'oasis', 'galeria', 'camara']

// camadas do editor (cada uma pode ser ocultada ou travada). Terreno e Piso são o chão; Colisões, NPCs e Criaturas são dados
// de jogo; os objetos vivem em Terreno/Piso (planos, sob tudo), Estruturas, Decorações, Interativos ou Primeiro plano.
export const LAYERS = ['terreno', 'piso', 'estruturas', 'decoracoes', 'interativos', 'colisoes', 'npcs', 'criaturas', 'iluminacao', 'efeitos', 'frente'] as const
export type LayerId = typeof LAYERS[number]
export const LAYER_NAMES: Record<LayerId, string> = {
  terreno: 'Terreno', piso: 'Piso', estruturas: 'Estruturas', decoracoes: 'Decorações', interativos: 'Objetos interativos', colisoes: 'Colisões',
  npcs: 'NPCs', criaturas: 'Criaturas', iluminacao: 'Iluminação', efeitos: 'Efeitos ambientais', frente: 'Primeiro plano',
}
export const OBJECT_LAYERS = ['terreno', 'piso', 'estruturas', 'decoracoes', 'interativos', 'frente'] as const
export type ObjectLayer = typeof OBJECT_LAYERS[number]
export const FLAT_LAYERS: ObjectLayer[] = ['terreno', 'piso']

export interface MapObject {
  id: string; kind: string; frame?: number; x: number; y: number; z?: XY; layer: ObjectLayer
  scale?: number; rot?: number; alpha?: number; flip?: boolean; dy?: number; depth?: number; anchor?: 'center' | 'top'; collision?: boolean
}
// luz: 'glow' é um ponto de luz livre; tocha/lampião/luz azul ficam na parede do fundo (wall + at) ou soltos numa casa
export interface MapLight {
  id: string; kind: 'glow' | 'torch' | 'lamp' | 'blue'; x: number; y: number; wall?: 'L' | 'R'; at?: number
  color: number; radius: number; intensity: number; opacity: number; flicker: number; dy?: number
}
export const EFFECT_TYPES = ['neblina', 'chuva', 'neve', 'vagalumes', 'folhas', 'brasas', 'magia', 'areia', 'poeira', 'esporos', 'almas'] as const
export type EffectType = typeof EFFECT_TYPES[number]
export const EFFECT_NAMES: Record<EffectType, string> = {
  neblina: 'Neblina', chuva: 'Chuva', neve: 'Neve', vagalumes: 'Vaga-lumes', folhas: 'Folhas caindo', brasas: 'Brasas', magia: 'Partículas mágicas',
  areia: 'Areia soprada', poeira: 'Poeira', esporos: 'Esporos', almas: 'Almas',
}
export interface MapEffect { id: string; type: EffectType; count: number; speed: number; color?: number; opacity: number }
// ponto de criaturas: quantas surgem, em quais casas, faixa de nível, volta depois de cair (rodadas), área de onde não saem,
// grupo (rótulo) e condição (sempre, só na primeira vitória, só ao repetir; grupo mínimo; chance)
export interface SpawnPoint {
  id: string; creature: string; count: number; at: XY[]; area?: XY[]; levelMin?: number; levelMax?: number; respawn?: number; group?: string
  when?: 'sempre' | 'primeira' | 'repetir'; party?: number; chance?: number; elite?: number; alt?: string; altChance?: number
}
export interface MapDoc {
  v: number
  id: string
  name: string
  kind: 'arena' | 'explore'
  region: string // grupo no editor (zona do mapa-múndi ou "Vila do Sino")
  levels: [number, number]
  n: number
  theme: Theme
  ambient?: Ambient
  atmosphere: boolean // partículas, vinheta e folhagem do tema (como no jogo)
  walls: string
  slab: [string, string]
  rows: string[] // colisão e significado de cada casa (legenda em shared/maps.ts)
  terrain: string[][] // chão base: "sprite" (variação automática) ou "sprite@quadro"
  floor: string[][] // piso por cima (tábuas, trilhos, placas); '' = nada
  height: number[][] // altura visual de 0 a 4
  objects: MapObject[]
  lights: MapLight[]
  effects: MapEffect[]
  hero: XY
  ally: XY
  allies: XY[]
  goal?: XY[]
  enemyZone: XY[]
  spawns: SpawnPoint[]
  npcs: Npc[]
  spots: Spot[]
  portals: Portal[]
  entries: Entry[]
  useFor?: RegionId | null // arena nova: região que passa a usar este mapa
}

export const ESSENTIAL_NPCS = ['mercador', 'batedora', 'lia', 'ivo'] as const
export const NPC_ROLES: NpcRole[] = ['mercador', 'batedora', 'lia', 'ivo', 'conversa']
export const NPC_ROLE_NAMES: Record<NpcRole, string> = { mercador: 'Loja (Banca)', batedora: 'Quadro de caçadas', lia: 'Lia (conversa e contratação)', ivo: 'Oficina', conversa: 'Conversa' }
export const ANIMATED_TILES = new Set(['water', 'mud_breu', 'lake_cri', 'swamp_pan', 'toxic_pan', 'qsand_des', 'oasis_des'])
export const COLLISION_BRUSHES: { ch: string; name: string }[] = [
  { ch: '.', name: 'Chão (andável)' }, { ch: '=', name: 'Ponte (andável)' }, { ch: '~', name: 'Água/abismo (voadores passam)' },
  { ch: '%', name: 'Obstáculo baixo (voadores passam)' }, { ch: '#', name: 'Sólido' }, { ch: '^', name: 'Pilar (bloqueia a visão)' },
  { ch: 'f', name: 'Piso de fundição (descarga)' }, { ch: 'K', name: 'Alavanca (Fundição)' },
]

// ------------------------------------------------------------------ catálogo de assets
export const CATEGORIES = ['pisos', 'terrenos', 'construcoes', 'natureza', 'decoracoes', 'obstaculos', 'npcs', 'monstros', 'chefes', 'iluminacao', 'particulas', 'interativos'] as const
export type CategoryId = typeof CATEGORIES[number]
export const CATEGORY_NAMES: Record<CategoryId, string> = {
  pisos: 'Pisos', terrenos: 'Terrenos', construcoes: 'Construções', natureza: 'Natureza', decoracoes: 'Decorações', obstaculos: 'Obstáculos',
  npcs: 'NPCs', monstros: 'Monstros', chefes: 'Chefes', iluminacao: 'Iluminação', particulas: 'Partículas', interativos: 'Objetos interativos',
}
const LIQUID = /^(water|mud_|lake_|swamp_|toxic_|qsand_|oasis_|chasm_|pit_)/
const FRONT = /(canopy|branches|stalactites|icicles|_top$|_front$|_moss$|fern)/
// categoria de um sprite do manifesto (null = não entra no catálogo: retratos, ícones, itens, efeitos de magia)
export function assetCategory(name: string, file: string, declared?: string): CategoryId | null {
  if (declared && (CATEGORIES as readonly string[]).includes(declared)) return declared as CategoryId
  const folder = file.split('/')[0]
  if (folder === 'characters') return 'npcs'
  if (folder === 'monsters') return 'monstros'
  if (folder === 'bosses') return 'chefes'
  if (folder === 'tilesets') {
    if (/^walls/.test(name)) return 'construcoes'
    if (/^slab_[lr]/.test(name) || LIQUID.test(name)) return 'terrenos'
    if (/^(forge_warn|forge_safe|seal)$/.test(name)) return null
    return 'pisos'
  }
  if (folder === 'environment') {
    if (LIQUID.test(name)) return 'terrenos'
    if (FRONT.test(name)) return /canopy|fern|moss|branches/.test(name) ? 'natureza' : 'decoracoes'
    if (/(sconce|lantern|lamp|brazier|candles)/.test(name)) return 'iluminacao'
    if (/(lever|bell|anvil|altar|chest)/.test(name) || name === 'cart' || name === 'cri_cart') return 'interativos'
    if (/(rock|ore|rubble|boulder)/.test(name)) return 'obstaculos'
    if (/(workshop|stall|hut|gate|mausoleum|ruin|pillar|column|fence|throne|bridge|well|forge$|furnace)/.test(name)) return 'construcoes'
    if (/(tree|palm|pine|stump|mush|thorn|reeds|shrooms|log|drift|dune|heart|geode)/.test(name)) return 'natureza'
    return 'decoracoes'
  }
  if (folder === 'effects') {
    if (/^(flame|flame_blue|wisp|forge_fire)$/.test(name)) return 'iluminacao'
    if (/^(leaf|dust|spark)$/.test(name)) return 'particulas'
    return null
  }
  if (folder === 'custom') return 'decoracoes'
  return null
}
// camada padrão de um objeto novo, pela categoria do sprite
export function defaultLayer(name: string, cat: CategoryId | null): ObjectLayer {
  if (FRONT.test(name)) return 'frente'
  if (cat === 'pisos' || cat === 'terrenos') return 'piso'
  if (cat === 'construcoes' || cat === 'obstaculos') return 'estruturas'
  if (cat === 'interativos') return 'interativos'
  return 'decoracoes'
}
// objetos que costumam bloquear a passagem ao serem colocados
export const blocksByDefault = (cat: CategoryId | null) => cat === 'construcoes' || cat === 'obstaculos' || cat === 'natureza'

// ------------------------------------------------------------------ migração dos mapas do jogo
export function regionOfMap(id: string): RegionId | null {
  for (const r of Object.values(REGIONS)) if (r.map === id) return r.id
  return null
}
const ORIGINAL_MAP: Record<string, string> = Object.fromEntries(Object.values(REGIONS).map((r) => [r.id, r.map]))
export const originalRegionOfMap = (id: string): RegionId | null => (Object.entries(ORIGINAL_MAP).find(([, m]) => m === id)?.[0] as RegionId) ?? null
export const BUILTIN_IDS = new Set<string>(Object.keys(MAPS))
export const isBuiltin = (id: string) => BUILTIN_IDS.has(id)

export function defaultWalls(theme: Theme, id: string) {
  return theme === 'cripta' ? 'walls' : theme === 'deserto' && (id === 'galeria' || id === 'camara') ? 'walls_tumba' : 'walls_' + theme
}
export const defaultSlab = (theme: Theme): [string, string] => (theme === 'cripta' ? ['slab_l', 'slab_r'] : ['slab_l_' + theme, 'slab_r_' + theme])
export function defaultFloorKey(theme: Theme): string {
  return theme === 'cripta' ? 'floor' : theme === 'vila' ? 'grass_vila' : 'floor_' + theme
}

// chão de uma casa exatamente como o cenário do jogo desenha (base + piso por cima)
export function defaultLayers(m: MapDef, gx: number, gy: number): { t: string; p: string } {
  const ch = charAt(m, gx, gy)
  const tile = tileAt(m, gx, gy)
  const liquid = tile === 'water' || tile === 'bridge'
  const bridge = tile === 'bridge'
  switch (m.theme) {
    case 'cripta': return { t: liquid ? 'water' : 'floor', p: '' }
    case 'breu': return liquid ? { t: 'mud_breu', p: bridge ? 'plank_breu' : '' } : { t: ch === 't' ? 'path_breu' : 'floor_breu', p: '' }
    case 'cemiterio': return liquid ? { t: 'pit_cem', p: bridge ? 'plank_breu' : '' } : { t: m.id === 'capela' || (m.id === 'mausoleu' && gy <= 1) || ch === 't' ? 'stone_cem' : 'floor_cemiterio', p: '' }
    case 'cristal': return liquid ? { t: m.id === 'geodo' ? 'lake_cri' : 'chasm_cri', p: bridge ? 'plank_breu' : '' } : { t: 'floor_cristal', p: ch === 'r' || ch === 'V' ? 'rail' : '' }
    case 'pantano': return liquid ? { t: m.id === 'fossa' && tile === 'water' ? 'toxic_pan' : 'swamp_pan', p: bridge ? 'plank_breu' : '' } : { t: 'floor_pantano', p: '' }
    case 'inverno': return liquid ? { t: 'chasm_inv', p: bridge ? 'plank_breu' : '' } : { t: 'floor_inverno', p: '' }
    case 'deserto': {
      const inside = m.id === 'galeria' || m.id === 'camara'
      return liquid ? { t: inside ? 'qsand_des' : 'oasis_des', p: bridge ? 'slab_des' : '' } : { t: inside ? 'floor_tumba' : 'floor_deserto', p: '' }
    }
    case 'vila': return { t: ch === '.' || (ch === 'o' && (gx + gy) % 3 === 0) ? 'floor_vila' : ch === 't' || ch === 'g' ? 'trail_vila' : 'grass_vila', p: '' }
    default: return { t: 'floor_' + m.theme, p: ch === 'r' || ch === 'C' ? 'rail' : m.theme === 'fundicao' && ch === 'f' ? 'forge_plate' : '' }
  }
}

const WALL_COLOR = { torch: 0xff9a3c, lamp: 0xffc04a, blue: 0x5fd6f0 } as const
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v))
const anchorOf = (kind: string) => (kind === 'workshop' || kind === 'stall' ? 'top' : undefined)

// documento editável a partir de um mapa do jogo (preserva aparência, posições, colisões, NPCs e criaturas)
export function migrate(m: MapDef): MapDoc {
  if (m.doc) return clone(m.doc)
  const n = m.n
  const terrain: string[][] = [], floor: string[][] = [], height: number[][] = []
  for (let y = 0; y < n; y++) {
    terrain.push([]); floor.push([]); height.push([])
    for (let x = 0; x < n; x++) { const l = defaultLayers(m, x, y); terrain[y].push(l.t); floor[y].push(l.p); height[y].push(0) }
  }
  const objects: MapObject[] = []
  if (m.theme === 'cripta') {
    // ponte de tábuas e o sino da Cripta: desenhados rente ao chão
    objects.push({ id: 'ponte', kind: 'bridge', x: 4, y: 4, layer: 'piso', anchor: 'top' })
    objects.push({ id: 'armacao_sino', kind: 'bell_frame', x: 0, y: 0, layer: 'piso', dy: 4 })
    objects.push({ id: 'sino', kind: 'bell', x: 0, y: 0, layer: 'piso', dy: 4 - 46 + 11 })
  }
  m.props.forEach((p, i) => {
    const o: MapObject = { id: p.id ?? 'o' + (i + 1), kind: p.kind, x: p.x, y: p.y, layer: (p.layer as ObjectLayer) ?? layerOfKind(p.kind) }
    if (p.frame) o.frame = p.frame
    if (p.z) o.z = [p.z[0], p.z[1]]
    const a = p.anchor ?? anchorOf(p.kind)
    if (a) o.anchor = a
    for (const k of ['scale', 'rot', 'alpha', 'flip', 'dy', 'depth'] as const) if (p[k] !== undefined) (o as unknown as Record<string, unknown>)[k] = p[k]
    objects.push(o)
  })
  const lights: MapLight[] = []
  m.lights.forEach((l, i) => lights.push({ id: 'l' + (i + 1), kind: l.kind, x: 0, y: 0, wall: l.wall, at: l.at, color: WALL_COLOR[l.kind], radius: 30, intensity: 1, opacity: 1, flicker: 1 }))
  ;(m.glows ?? []).forEach((g, i) => {
    const l: MapLight = { id: 'g' + (i + 1), kind: 'glow', x: g.x, y: g.y, color: g.color, radius: g.r, intensity: 1, opacity: 1, flicker: 1 }
    if (g.dy) l.dy = g.dy
    lights.push(l)
  })
  const region = regionOfMap(m.id)
  const def = region ? REGIONS[region] : null
  const zoneName = def?.zone ? ZONES.find((z) => z.id === def.zone)?.name : null
  const spawnsSrc: Spawn[] = m.spawns ?? def?.spawns ?? []
  const vila = m.id === 'vila'
  return {
    v: DOC_VERSION,
    id: m.id,
    name: m.name ?? def?.name ?? (vila ? 'Vila do Sino' : m.id),
    kind: m.kind ?? (vila ? 'explore' : 'arena'),
    region: vila ? 'Vila do Sino' : zoneName ?? (def ? 'Regiões clássicas' : 'Mapas novos'),
    levels: def ? [def.levels[0], def.levels[1]] : [1, 60],
    n,
    theme: m.theme,
    ...(m.ambient ? { ambient: m.ambient } : {}),
    atmosphere: true,
    walls: defaultWalls(m.theme, m.id),
    slab: defaultSlab(m.theme),
    rows: m.rows.slice(),
    terrain, floor, height, objects, lights, effects: [],
    hero: [m.hero[0], m.hero[1]],
    ally: [m.ally[0], m.ally[1]],
    allies: clone(m.allies),
    ...(m.goal ? { goal: clone(m.goal) } : {}),
    enemyZone: clone(m.enemyZone),
    spawns: spawnsSrc.map((sp, i) => spawnPointOf(sp, i)),
    npcs: clone(m.npcs ?? (vila ? NPCS : [])),
    spots: clone(m.spots ?? (vila ? SPOTS : [])),
    portals: clone(m.portals ?? (vila ? [{ id: 'portao', name: 'Portão da vila', cells: GATE_CELLS, to: 'cacadas' as const }] : [])),
    entries: clone(m.entries ?? (vila ? [{ id: 'spawn', name: 'Ao lado do sino', x: VILA_SPAWN[0], y: VILA_SPAWN[1] }, { id: 'retorno', name: 'Depois do portão', x: VILA_RETURN[0], y: VILA_RETURN[1] }] : [])),
  }
}
function layerOfKind(kind: string): ObjectLayer {
  return defaultLayer(kind, assetCategory(kind, 'environment/' + kind + '.png'))
}
function spawnPointOf(sp: Spawn, i: number): SpawnPoint {
  const p: SpawnPoint = { id: 's' + (i + 1), creature: sp.id, count: 1, at: clone(sp.at), when: sp.repeat ? 'repetir' : sp.first ? 'primeira' : 'sempre' }
  if (sp.party !== undefined) p.party = sp.party
  if (sp.chance !== undefined) p.chance = sp.chance
  if (sp.elite !== undefined) p.elite = sp.elite
  if (sp.alt !== undefined) p.alt = sp.alt
  if (sp.altChance !== undefined) p.altChance = sp.altChance
  if (sp.lv) { p.levelMin = sp.lv[0]; p.levelMax = sp.lv[1] }
  if (sp.respawn) p.respawn = sp.respawn
  if (sp.area?.length) p.area = clone(sp.area)
  return p
}
export function compileSpawns(list: SpawnPoint[]): Spawn[] {
  const out: Spawn[] = []
  for (const p of list)
    for (let i = 0; i < p.count; i++) {
      const s: Spawn = { id: p.creature, at: p.at.map(([x, y]) => [x, y] as XY) }
      if (p.party !== undefined) s.party = p.party
      if (p.chance !== undefined) s.chance = p.chance
      if (p.when === 'repetir') s.repeat = true
      if (p.when === 'primeira') s.first = true
      if (p.elite !== undefined) s.elite = p.elite
      if (p.alt !== undefined) s.alt = p.alt
      if (p.altChance !== undefined) s.altChance = p.altChance
      if (p.levelMin !== undefined || p.levelMax !== undefined) s.lv = [p.levelMin ?? 1, p.levelMax ?? 99]
      if (p.respawn) s.respawn = p.respawn
      if (p.area?.length) s.area = p.area.map(([x, y]) => [x, y] as XY)
      out.push(s)
    }
  return out
}

// documento de um mapa (o do editor, se o mapa veio de um; senão a migração, guardada)
const migrated = new WeakMap<MapDef, MapDoc>()
export function docOf(m: MapDef): MapDoc {
  if (m.doc) return m.doc
  let d = migrated.get(m)
  if (!d) { d = migrate(m); migrated.set(m, d) }
  return d
}

// documento → formato do motor (o que regras, IA, servidor e cliente leem)
export function compile(doc: MapDoc): MapDef {
  const rows = doc.rows.map((r) => r.split(''))
  // objeto com colisão ocupa a casa dele
  for (const o of doc.objects) {
    if (!o.collision) continue
    const cx = Math.round(o.x), cy = Math.round(o.y)
    if (cy < 0 || cx < 0 || cy >= doc.n || cx >= doc.n) continue
    const t = TILE[rows[cy][cx]] ?? 'floor'
    if (t === 'floor' || t === 'bridge') rows[cy][cx] = '#'
  }
  const props: Prop[] = doc.objects.map((o) => ({ ...clone(o) }))
  const lights: Light[] = doc.lights.filter((l) => l.kind !== 'glow' && l.wall).map((l) => ({ wall: l.wall!, at: l.at ?? 0, kind: l.kind as Light['kind'] }))
  const glows: Glow[] = doc.lights.filter((l) => l.kind === 'glow').map((l) => ({ x: l.x, y: l.y, color: l.color, r: l.radius, ...(l.dy ? { dy: l.dy } : {}) }))
  const m: MapDef = {
    id: doc.id, n: doc.n, rows: rows.map((r) => r.join('')), theme: doc.theme,
    hero: [doc.hero[0], doc.hero[1]], ally: [doc.ally[0], doc.ally[1]], allies: clone(doc.allies),
    enemyZone: clone(doc.enemyZone), props, lights, glows,
    name: doc.name, kind: doc.kind, npcs: clone(doc.npcs), spots: clone(doc.spots), portals: clone(doc.portals), entries: clone(doc.entries),
    doc: clone(doc),
  }
  if (doc.ambient) m.ambient = doc.ambient
  if (doc.goal) m.goal = clone(doc.goal)
  if (doc.spawns.length) m.spawns = compileSpawns(doc.spawns)
  return m
}

// ------------------------------------------------------------------ aplicar documentos publicados no jogo em execução
// cópia dos mapas do código antes de qualquer publicação (restaurar o original, excluir um documento)
const SNAPSHOT: Record<string, MapDef> = JSON.parse(JSON.stringify(MAPS))
export const builtinDoc = (id: string): MapDoc => migrate(clone(SNAPSHOT[id]))
const links = new Map<string, string>() // região → mapa novo que a substitui
export function applyDoc(doc: MapDoc) {
  const m = compile(doc)
  MAPS[doc.id] = m
  for (const [r, id] of [...links]) if (id === doc.id) links.delete(r)
  if (doc.useFor && REGIONS[doc.useFor]) links.set(doc.useFor, doc.id)
  relink()
  if (doc.id === 'vila') syncVillage(m)
  return m
}
// documento removido (mapa novo excluído) ou volta ao original do código
export function dropDoc(id: string) {
  if (SNAPSHOT[id]) MAPS[id] = clone(SNAPSHOT[id])
  else delete MAPS[id]
  for (const [r, mid] of [...links]) if (mid === id) links.delete(r)
  relink()
  if (id === 'vila') syncVillage(MAPS.vila)
}
function relink() {
  for (const r of Object.values(REGIONS)) {
    const l = links.get(r.id)
    r.map = l && MAPS[l] ? l : ORIGINAL_MAP[r.id]
  }
}
// a vila também é lida pelas listas antigas (NPCS, SPOTS, portão e entradas): atualiza no lugar
function syncVillage(m: MapDef) {
  if (m.npcs) NPCS.splice(0, NPCS.length, ...clone(m.npcs))
  if (m.spots) SPOTS.splice(0, SPOTS.length, ...clone(m.spots))
  const gate = m.portals?.find((p) => p.to === 'cacadas')
  if (gate) GATE_CELLS.splice(0, GATE_CELLS.length, ...clone(gate.cells))
  const sp = m.entries?.find((e) => e.id === 'spawn'), rt = m.entries?.find((e) => e.id === 'retorno')
  if (sp) { VILA_SPAWN[0] = sp.x; VILA_SPAWN[1] = sp.y }
  if (rt) { VILA_RETURN[0] = rt.x; VILA_RETURN[1] = rt.y }
}

// ------------------------------------------------------------------ mapas novos e redimensionar
export function newDoc(id: string, name: string, kind: 'arena' | 'explore', theme: Theme, n: number): MapDoc {
  const t = defaultFloorKey(theme)
  const grid = <T>(v: T) => Array.from({ length: n }, () => Array.from({ length: n }, () => v))
  const mid = Math.floor(n / 2)
  const doc: MapDoc = {
    v: DOC_VERSION, id, name, kind, region: 'Mapas novos', levels: [1, 60], n, theme, atmosphere: true,
    walls: defaultWalls(theme, id), slab: defaultSlab(theme),
    rows: Array.from({ length: n }, () => '.'.repeat(n)), terrain: grid(t), floor: grid(''), height: grid(0),
    objects: [], lights: [], effects: [],
    hero: [mid, n - 1], ally: [mid + 1, n - 2], allies: [[mid, n - 1], [mid + 1, n - 2], [mid - 1, n - 2], [mid + 1, n - 1]],
    enemyZone: [], spawns: [], npcs: [], spots: [], portals: [], entries: [],
  }
  if (kind === 'arena') {
    for (let y = 0; y < 3; y++) for (let x = 0; x < n; x++) doc.enemyZone.push([x, y])
    doc.spawns.push({ id: 's1', creature: 'rato_breu', count: 2, at: [[2, 1], [5, 1]], when: 'sempre' })
  } else doc.entries.push({ id: 'spawn', name: 'Chegada', x: mid, y: n - 2 })
  return doc
}

export function resizeDoc(doc: MapDoc, n: number): MapDoc {
  const d = clone(doc)
  const t = defaultFloorKey(d.theme)
  const fit = <T>(g: T[][], v: T) => Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => (g[y]?.[x] !== undefined ? g[y][x] : v)))
  d.terrain = fit(d.terrain, t)
  d.floor = fit(d.floor, '')
  d.height = fit(d.height, 0)
  d.rows = Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => d.rows[y]?.[x] ?? '.').join(''))
  const inC = ([x, y]: XY) => x >= 0 && y >= 0 && x < n && y < n
  const clampXY = ([x, y]: XY): XY => [Math.min(n - 1, Math.max(0, x)), Math.min(n - 1, Math.max(0, y))]
  d.n = n
  d.objects = d.objects.filter((o) => o.x < n && o.y < n)
  d.lights = d.lights.filter((l) => l.wall || (l.x < n && l.y < n))
  d.enemyZone = d.enemyZone.filter(inC)
  d.goal = d.goal?.filter(inC)
  d.hero = clampXY(d.hero); d.ally = clampXY(d.ally); d.allies = d.allies.map(clampXY)
  for (const s of d.spawns) { s.at = s.at.filter(inC); if (s.area) s.area = s.area.filter(inC) }
  d.spawns = d.spawns.filter((s) => s.at.length)
  d.npcs = d.npcs.filter((p) => p.x < n && p.y < n).map((p) => ({ ...p, stand: clampXY(p.stand), tap: p.tap?.filter(inC), patrol: p.patrol?.filter(inC) }))
  for (const s of d.spots) s.cells = s.cells.filter(inC)
  for (const p of d.portals) p.cells = p.cells.filter(inC)
  d.entries = d.entries.map((e) => { const [x, y] = clampXY([e.x, e.y]); return { ...e, x, y } })
  return d
}

// ------------------------------------------------------------------ validação (servidor: nada é gravado sem passar aqui)
export interface ValidateCtx {
  sprites: Map<string, number> // nome → quadros (manifesto + assets importados)
  maps: Map<string, { kind: 'arena' | 'explore'; entries: string[] }> // outros mapas (destinos de portais)
}
const ID_RE = /^[a-z0-9][a-z0-9_-]{1,31}$/
const TILE_RE = /^([a-z0-9_]{1,48})(?:@(\d{1,2}))?$/
const MAX = { objects: 800, lights: 64, effects: 12, spawns: 24, npcs: 24, spots: 32, portals: 16, entries: 16, cells: 256 }

export function validateDoc(input: unknown, ctx: ValidateCtx, expectId?: string): { doc: MapDoc | null; errors: string[] } {
  const errors: string[] = []
  const fail = (msg: string) => { if (errors.length < 40) errors.push(msg); return undefined as never }
  const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
  if (!isObj(input)) return { doc: null, errors: ['Documento inválido'] }
  const d = input
  const num = (v: unknown, what: string, min: number, max: number, int = false): number => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return fail(`${what}: número inválido`)
    if (int && !Number.isInteger(v)) return fail(`${what}: precisa ser inteiro`)
    if (v < min || v > max) return fail(`${what}: fora do intervalo ${min}–${max}`)
    return v
  }
  const opt = (v: unknown, what: string, min: number, max: number, int = false) => (v === undefined || v === null ? undefined : num(v, what, min, max, int))
  const text = (v: unknown, what: string, max: number, required = true): string => {
    if (v === undefined || v === null || v === '') { if (required) fail(`${what}: obrigatório`); return '' }
    if (typeof v !== 'string') return fail(`${what}: texto inválido`)
    const s = v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()
    if (s.length > max) fail(`${what}: no máximo ${max} caracteres`)
    return s.slice(0, max)
  }
  const ident = (v: unknown, what: string): string => (typeof v === 'string' && ID_RE.test(v) ? v : fail(`${what}: identificador inválido (letras minúsculas, números, _ e -)`))
  const sprite = (v: unknown, what: string): string => (typeof v === 'string' && ctx.sprites.has(v) ? v : fail(`${what}: sprite desconhecido (${String(v).slice(0, 40)})`))
  const list = <T>(v: unknown, what: string, max: number, fn: (x: unknown, i: number) => T): T[] => {
    if (v === undefined || v === null) return []
    if (!Array.isArray(v)) return fail(`${what}: lista inválida`)
    if (v.length > max) fail(`${what}: no máximo ${max}`)
    return v.slice(0, max).map(fn)
  }
  const color = (v: unknown, what: string) => num(v, what, 0, 0xffffff, true)

  const id = ident(d.id, 'id')
  if (expectId && id !== expectId) fail('O id do documento não confere com o mapa')
  const kind = d.kind === 'arena' || d.kind === 'explore' ? d.kind : fail('Tipo de mapa inválido')
  const n = num(d.n, 'Tamanho', kind === 'arena' ? 8 : 6, kind === 'arena' ? 8 : 16, true)
  if (errors.length) return { doc: null, errors }
  const cell = (v: unknown, what: string): XY => {
    if (!Array.isArray(v) || v.length !== 2) return fail(`${what}: casa inválida`)
    return [num(v[0], what + ' x', 0, n - 1, true), num(v[1], what + ' y', 0, n - 1, true)]
  }
  const cells = (v: unknown, what: string, max = MAX.cells) => list(v, what, max, (c, i) => cell(c, `${what} ${i + 1}`))
  const theme = THEMES.includes(d.theme as Theme) ? (d.theme as Theme) : fail('Tema inválido')
  const ambient = d.ambient === undefined || d.ambient === null ? undefined : AMBIENTS.includes(d.ambient as Ambient) ? (d.ambient as Ambient) : fail('Atmosfera inválida')
  const levelsIn = Array.isArray(d.levels) ? d.levels : []
  const levels: [number, number] = [num(levelsIn[0], 'Nível mínimo', 1, 99, true), num(levelsIn[1], 'Nível máximo', 1, 99, true)]
  if (levels[0] > levels[1]) fail('Faixa de nível: o mínimo passa do máximo')

  // grade de colisão e camadas de chão
  const rows = list(d.rows, 'Colisão', n, (r, y) => {
    if (typeof r !== 'string' || r.length !== n) return fail(`Colisão: linha ${y + 1} precisa ter ${n} casas`)
    for (const ch of r) if (!(ch in TILE)) fail(`Colisão: símbolo desconhecido "${ch}" na linha ${y + 1}`)
    return r
  })
  if (rows.length !== n) fail(`Colisão: precisa de ${n} linhas`)
  const tileGrid = (g: unknown, what: string, allowEmpty: boolean) => list(g, what, n, (row, y) => {
    if (!Array.isArray(row) || row.length !== n) return fail(`${what}: linha ${y + 1} precisa ter ${n} casas`)
    return row.map((v, x) => {
      if (v === '' && allowEmpty) return ''
      const mm = typeof v === 'string' ? TILE_RE.exec(v) : null
      if (!mm || !ctx.sprites.has(mm[1])) return fail(`${what}: piso desconhecido em ${x},${y}`)
      if (mm[2] !== undefined && Number(mm[2]) >= ctx.sprites.get(mm[1])!) fail(`${what}: quadro ${mm[2]} não existe em ${mm[1]}`)
      return v as string
    })
  })
  const terrain = tileGrid(d.terrain, 'Terreno', false)
  const floor = tileGrid(d.floor, 'Piso', true)
  const height = list(d.height, 'Altura', n, (row, y) => {
    if (!Array.isArray(row) || row.length !== n) return fail(`Altura: linha ${y + 1} precisa ter ${n} casas`)
    return row.map((v, x) => num(v, `Altura ${x},${y}`, 0, 4, true))
  })
  if (terrain.length !== n || floor.length !== n || height.length !== n) fail('Camadas do chão incompletas')

  const objects = list(d.objects, 'Objetos', MAX.objects, (o, i) => {
    if (!isObj(o)) return fail(`Objeto ${i + 1}: inválido`)
    const w = `Objeto ${i + 1}`
    const out: MapObject = { id: ident(o.id, w + ' id'), kind: sprite(o.kind, w), x: num(o.x, w + ' x', -0.5, n - 0.5), y: num(o.y, w + ' y', -0.5, n - 0.5), layer: OBJECT_LAYERS.includes(o.layer as ObjectLayer) ? (o.layer as ObjectLayer) : fail(w + ': camada inválida') }
    // quadro além dos que o sprite tem não aparece (alguns objetos antigos são assim; o editor avisa)
    const fr = opt(o.frame, w + ' quadro', 0, 63, true); if (fr) out.frame = fr
    if (o.z !== undefined && o.z !== null) out.z = cell(o.z, w + ' profundidade')
    const sc = opt(o.scale, w + ' escala', 0.1, 4); if (sc !== undefined && sc !== 1) out.scale = sc
    const rot = opt(o.rot, w + ' rotação', -360, 360); if (rot) out.rot = rot
    const al = opt(o.alpha, w + ' opacidade', 0, 1); if (al !== undefined && al !== 1) out.alpha = al
    if (o.flip === true) out.flip = true
    const dy = opt(o.dy, w + ' altura', -200, 200); if (dy) out.dy = dy
    const dp = opt(o.depth, w + ' profundidade', -999, 999, true); if (dp) out.depth = dp
    if (o.anchor === 'top') out.anchor = 'top'
    else if (o.anchor !== undefined && o.anchor !== 'center' && o.anchor !== null) fail(w + ': âncora inválida')
    if (o.collision === true) out.collision = true
    return out
  })
  const lights = list(d.lights, 'Luzes', MAX.lights, (l, i) => {
    if (!isObj(l)) return fail(`Luz ${i + 1}: inválida`)
    const w = `Luz ${i + 1}`
    const k = ['glow', 'torch', 'lamp', 'blue'].includes(l.kind as string) ? (l.kind as MapLight['kind']) : fail(w + ': tipo inválido')
    const out: MapLight = { id: ident(l.id, w + ' id'), kind: k, x: num(l.x ?? 0, w + ' x', -1, n), y: num(l.y ?? 0, w + ' y', -1, n), color: color(l.color, w + ' cor'), radius: num(l.radius, w + ' raio', 2, 160), intensity: num(l.intensity, w + ' intensidade', 0, 3), opacity: num(l.opacity, w + ' opacidade', 0, 1), flicker: num(l.flicker, w + ' animação', 0, 4) }
    if (l.wall === 'L' || l.wall === 'R') { if (k === 'glow') fail(w + ': brilho não vai na parede'); out.wall = l.wall; out.at = num(l.at, w + ' posição na parede', 0, n) }
    else if (l.wall !== undefined && l.wall !== null) fail(w + ': parede inválida')
    const dy = opt(l.dy, w + ' altura', -200, 200); if (dy) out.dy = dy
    return out
  })
  const effects = list(d.effects, 'Efeitos', MAX.effects, (e, i) => {
    if (!isObj(e)) return fail(`Efeito ${i + 1}: inválido`)
    const w = `Efeito ${i + 1}`
    const out: MapEffect = { id: ident(e.id, w + ' id'), type: EFFECT_TYPES.includes(e.type as EffectType) ? (e.type as EffectType) : fail(w + ': tipo inválido'), count: num(e.count, w + ' quantidade', 1, 80, true), speed: num(e.speed, w + ' velocidade', 0.1, 4), opacity: num(e.opacity, w + ' opacidade', 0.05, 1) }
    if (e.color !== undefined && e.color !== null) out.color = color(e.color, w + ' cor')
    return out
  })
  const hero = cell(d.hero, 'Início do herói'), ally = cell(d.ally, 'Vaga da companheira')
  const allies = cells(d.allies, 'Vagas do grupo', 4)
  if (kind === 'arena' ? allies.length !== 4 : !allies.length) fail(kind === 'arena' ? 'Vagas do grupo: precisa de 4 casas' : 'Vagas do grupo: ao menos uma casa')
  const goal = d.goal === undefined || d.goal === null ? undefined : cells(d.goal, 'Objetivo', 16)
  const enemyZone = cells(d.enemyZone, 'Área de surgimento')
  const spawns = list(d.spawns, 'Criaturas', MAX.spawns, (s, i) => {
    if (!isObj(s)) return fail(`Criatura ${i + 1}: inválida`)
    const w = `Criatura ${i + 1}`
    const cr = typeof s.creature === 'string' && ENEMIES[s.creature] ? s.creature : fail(w + ': criatura desconhecida')
    const out: SpawnPoint = { id: ident(s.id, w + ' id'), creature: cr, count: num(s.count, w + ' quantidade', 1, 4, true), at: cells(s.at, w + ' casas', 16) }
    if (!out.at.length) fail(w + ': marque ao menos uma casa')
    if (s.area !== undefined && s.area !== null) { const a = cells(s.area, w + ' área', MAX.cells); if (a.length) out.area = a }
    const lo = opt(s.levelMin, w + ' nível mínimo', 1, 99, true), hi = opt(s.levelMax, w + ' nível máximo', 1, 99, true)
    if (lo !== undefined) out.levelMin = lo
    if (hi !== undefined) out.levelMax = hi
    if (lo !== undefined && hi !== undefined && lo > hi) fail(w + ': nível mínimo passa do máximo')
    const rs = opt(s.respawn, w + ' respawn', 0, 20, true); if (rs) out.respawn = rs
    const g = text(s.group, w + ' grupo', 24, false); if (g) out.group = g
    if (s.when !== undefined && s.when !== null) out.when = s.when === 'sempre' || s.when === 'primeira' || s.when === 'repetir' ? s.when : fail(w + ': condição inválida')
    const pt = opt(s.party, w + ' grupo mínimo', 1, 4, true); if (pt !== undefined) out.party = pt
    const ch = opt(s.chance, w + ' chance', 0, 1); if (ch !== undefined) out.chance = ch
    const el = opt(s.elite, w + ' chance de elite', 0, 1); if (el !== undefined) out.elite = el
    if (s.alt !== undefined && s.alt !== null) { out.alt = typeof s.alt === 'string' && ENEMIES[s.alt] ? s.alt : fail(w + ': variante desconhecida'); const ac = opt(s.altChance, w + ' chance da variante', 0, 1); if (ac !== undefined) out.altChance = ac }
    return out
  })
  const npcs = list(d.npcs, 'NPCs', MAX.npcs, (p, i) => {
    if (!isObj(p)) return fail(`NPC ${i + 1}: inválido`)
    const w = `NPC ${i + 1}`
    const role = NPC_ROLES.includes(p.role as NpcRole) ? (p.role as NpcRole) : 'conversa'
    const out: Npc = { id: ident(p.id, w + ' id'), name: text(p.name, w + ' nome', 40), sprite: sprite(p.sprite, w + ' sprite'), x: num(p.x, w + ' x', 0, n - 1, true), y: num(p.y, w + ' y', 0, n - 1, true), facing: p.facing === -1 ? -1 : 1, stand: cell(p.stand, w + ' casa de conversa'), role }
    if ((role === 'lia' || role === 'ivo') && out.id !== role) fail(`${w}: a função "${NPC_ROLE_NAMES[role]}" é exclusiva de ${role === 'lia' ? 'Lia' : 'Ivo'}`)
    const tap = p.tap === undefined || p.tap === null ? [] : cells(p.tap, w + ' área de interação', 16); if (tap.length) out.tap = tap
    const dlg = text(p.dialog, w + ' fala', 400, false); if (dlg) out.dialog = dlg
    const pat = p.patrol === undefined || p.patrol === null ? [] : cells(p.patrol, w + ' patrulha', 12); if (pat.length) out.patrol = pat
    if (pat.length && role !== 'conversa') fail(`${w}: só NPCs de conversa patrulham (lojas e funções ficam no lugar)`)
    return out
  })
  const spots = list(d.spots, 'Pontos de interesse', MAX.spots, (s, i) => {
    if (!isObj(s)) return fail(`Ponto ${i + 1}: inválido`)
    const w = `Ponto ${i + 1}`
    const out: Spot = { id: ident(s.id, w + ' id'), name: text(s.name, w + ' nome', 40), cells: cells(s.cells, w + ' casas', 32), text: text(s.text, w + ' texto', 400, false) }
    if (!out.cells.length) fail(w + ': marque ao menos uma casa')
    if (s.action !== undefined && s.action !== null) out.action = ['texto', 'loja', 'oficina', 'cacadas'].includes(s.action as string) ? (s.action as Spot['action']) : fail(w + ': ação inválida')
    return out
  })
  const portals = list(d.portals, 'Portais', MAX.portals, (p, i) => {
    if (!isObj(p)) return fail(`Portal ${i + 1}: inválido`)
    const w = `Portal ${i + 1}`
    const out: Portal = { id: ident(p.id, w + ' id'), name: text(p.name, w + ' nome', 40), cells: cells(p.cells, w + ' casas', 16), to: p.to === 'mapa' ? 'mapa' : p.to === 'cacadas' ? 'cacadas' : fail(w + ': destino inválido') }
    if (!out.cells.length) fail(w + ': marque ao menos uma casa')
    if (out.to === 'mapa') {
      const target = typeof p.map === 'string' ? ctx.maps.get(p.map) : undefined
      if (!target) fail(`${w}: mapa de destino não existe`)
      else if (target.kind !== 'explore') fail(`${w}: o destino precisa ser um mapa de andar (não uma arena)`)
      else {
        out.map = p.map as string
        if (typeof p.entry === 'string' && target.entries.includes(p.entry)) out.entry = p.entry
        else fail(`${w}: escolha uma entrada do mapa de destino`)
      }
    }
    return out
  })
  const entries = list(d.entries, 'Entradas', MAX.entries, (e, i) => {
    if (!isObj(e)) return fail(`Entrada ${i + 1}: inválida`)
    const w = `Entrada ${i + 1}`
    return { id: ident(e.id, w + ' id'), name: text(e.name, w + ' nome', 40), x: num(e.x, w + ' x', 0, n - 1, true), y: num(e.y, w + ' y', 0, n - 1, true) } as Entry
  })
  const walls = sprite(d.walls, 'Paredes')
  const slabIn = Array.isArray(d.slab) ? d.slab : []
  const slab: [string, string] = [sprite(slabIn[0], 'Laje esquerda'), sprite(slabIn[1], 'Laje direita')]
  const useFor = d.useFor === undefined || d.useFor === null || d.useFor === '' ? null : REGIONS[d.useFor as RegionId] ? (d.useFor as RegionId) : fail('Região vinculada desconhecida')
  if (errors.length) return { doc: null, errors }

  const doc: MapDoc = {
    v: DOC_VERSION, id, name: text(d.name, 'Nome', 40), kind, region: text(d.region, 'Região', 40, false) || 'Mapas novos', levels, n, theme,
    ...(ambient ? { ambient } : {}), atmosphere: d.atmosphere !== false, walls, slab, rows, terrain, floor, height, objects, lights, effects,
    hero, ally, allies, ...(goal ? { goal } : {}), enemyZone, spawns, npcs, spots, portals, entries, ...(useFor ? { useFor } : {}),
  }
  // ids únicos dentro de cada lista
  for (const [what, arr] of [['objetos', objects], ['luzes', lights], ['efeitos', effects], ['criaturas', spawns], ['NPCs', npcs], ['pontos', spots], ['portais', portals], ['entradas', entries]] as const) {
    const seen = new Set<string>()
    for (const x of arr as { id: string }[]) { if (seen.has(x.id)) fail(`Id repetido em ${what}: ${x.id}`); seen.add(x.id) }
  }
  // regras de jogo (o mapa precisa continuar jogável)
  const m = compile(doc)
  const walk = (x: number, y: number) => { const t = tileAt(m, x, y); return t === 'floor' || t === 'bridge' }
  if (kind === 'arena') {
    for (const [what, c] of [['Início do herói', hero], ['Vaga da companheira', ally], ...allies.map((a, i) => [`Vaga ${i + 1} do grupo`, a] as const)] as const)
      if (!walk(c[0], c[1])) fail(`${what} (${c[0]},${c[1]}) precisa estar em chão andável`)
    if (!enemyZone.length) fail('Área de surgimento vazia: marque casas onde as criaturas podem aparecer')
    for (const [x, y] of enemyZone) if (!walk(x, y)) { fail(`Área de surgimento: a casa ${x},${y} não é andável`); break }
    if (!isBuiltin(id) && !spawns.length) fail('Arena nova sem criaturas: adicione ao menos um ponto de criaturas')
    if (npcs.length || portals.length) fail('Arenas de caça não têm NPCs nem portais (use um mapa de andar)')
  } else {
    if (!entries.length) fail('Mapa de andar sem entrada: marque onde o herói aparece')
    for (const e of entries) if (!walk(e.x, e.y)) fail(`Entrada "${e.name}" precisa estar em chão andável`)
    for (const p of npcs) {
      if (!walk(p.stand[0], p.stand[1])) fail(`NPC ${p.name}: a casa de conversa precisa ser andável`)
      if (!walk(p.x, p.y)) fail(`NPC ${p.name}: precisa estar em chão andável`)
    }
    if (useFor) fail('Só arenas podem substituir o mapa de uma região')
  }
  if (id === 'vila') {
    // vínculos com missões, lojas e capítulo: os quatro NPCs continuam existindo, com a mesma função
    for (const e of ESSENTIAL_NPCS) {
      const p = npcs.find((x) => x.id === e)
      if (!p) fail(`A vila precisa do NPC "${e}" (ele tem função no jogo: loja, caçadas, capítulo ou oficina)`)
      else if (p.role !== e) fail(`O NPC "${p.name}" precisa manter a função ${NPC_ROLE_NAMES[e]}`)
    }
    if (!portals.some((p) => p.to === 'cacadas')) fail('A vila precisa de um portal para o quadro de caçadas')
    for (const e of ['spawn', 'retorno']) if (!entries.some((x) => x.id === e)) fail(`A vila precisa da entrada "${e}"`)
  }
  return errors.length ? { doc: null, errors } : { doc, errors: [] }
}

// dependências de um mapa (o que quebraria se ele fosse excluído)
export function dependenciesOf(id: string, docs: MapDoc[]): string[] {
  const out: string[] = []
  if (isBuiltin(id)) {
    const r = originalRegionOfMap(id)
    out.push(id === 'vila' ? 'É a Vila do Sino: o jogo começa e volta para ela' : `Usado pela região ${r ? REGIONS[r].name : id}`)
  }
  for (const d of docs) {
    if (d.id === id) { if (d.useFor) out.push(`Substitui o mapa da região ${REGIONS[d.useFor].name}`); continue }
    for (const p of d.portals) if (p.to === 'mapa' && p.map === id) out.push(`Portal "${p.name}" no mapa ${d.name}`)
  }
  return out
}
