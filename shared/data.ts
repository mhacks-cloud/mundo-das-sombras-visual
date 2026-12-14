// Dados de demonstração próprios, inspirados em github.com/mhacks-cloud/mundo-das-sombras
// (classe Mago, "Tempestade Arcana", itens por espaço). Nada aqui lê saves reais.
// O quadro de caças, os encontros e as recompensas leem TODOS destas mesmas tabelas.
import type { MapId } from './maps.ts'

export type SpellId =
  | 'dardo' | 'tempestade' | 'barreira' | 'lanca_gelo'
  | 'golpe' | 'corte' | 'mordida' | 'teia' | 'teia_mae' | 'rasante' | 'pancada' | 'flecha' | 'escudada' | 'eclipse'
export type Effect = 'damage' | 'shield' | 'freeze' | 'web'

export interface SpellDef {
  id: SpellId
  name: string
  icon: string
  cost: number
  range: number
  area: number // raio (Manhattan) da área; 0 = alvo único
  target: 'enemy' | 'cell' | 'ally'
  effect: Effect
  power: number // multiplicador do ataque
  flat: number
  melee?: boolean
  basic?: boolean
  web?: number // turnos de teia aplicados
  verb: string
  desc: string
}

export const SPELLS: Record<SpellId, SpellDef> = {
  dardo: { id: 'dardo', name: 'Dardo Arcano', icon: 'icon_dardo', cost: 0, range: 4, area: 0, target: 'enemy', effect: 'damage', power: 0.6, flat: 0, basic: true, verb: 'Atacar', desc: 'Ataque básico à distância. Não gasta mana.' },
  tempestade: { id: 'tempestade', name: 'Tempestade Arcana', icon: 'icon_tempestade', cost: 12, range: 6, area: 1, target: 'cell', effect: 'damage', power: 1, flat: 4, verb: 'Conjurar', desc: 'Raios caem numa cruz de 5 casas. Atinge só inimigos.' },
  barreira: { id: 'barreira', name: 'Barreira Arcana', icon: 'icon_barreira', cost: 8, range: 3, area: 0, target: 'ally', effect: 'shield', power: 0, flat: 12, verb: 'Conjurar', desc: 'Escudo em você ou num aliado: absorve 12 de dano por 2 turnos.' },
  lanca_gelo: { id: 'lanca_gelo', name: 'Lança de Gelo', icon: 'icon_lanca_gelo', cost: 10, range: 5, area: 0, target: 'enemy', effect: 'freeze', power: 0.9, flat: 0, verb: 'Conjurar', desc: 'Fere e congela o alvo: ele perde o próximo turno.' },
  // ataques de aliados e criaturas
  golpe: { id: 'golpe', name: 'Golpe de Espada', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, melee: true, basic: true, verb: 'Atacar', desc: '' },
  corte: { id: 'corte', name: 'Corte Enferrujado', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, melee: true, basic: true, verb: 'Atacar', desc: '' },
  mordida: { id: 'mordida', name: 'Mordida', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, melee: true, basic: true, verb: 'Atacar', desc: '' },
  teia: { id: 'teia', name: 'Fio de Teia', icon: 'icon_dardo', cost: 0, range: 3, area: 0, target: 'enemy', effect: 'web', power: 0.6, flat: 0, web: 2, basic: true, verb: 'Atacar', desc: '' },
  teia_mae: { id: 'teia_mae', name: 'Rede da Aranha-Mãe', icon: 'icon_dardo', cost: 0, range: 3, area: 1, target: 'cell', effect: 'web', power: 0.7, flat: 0, web: 2, verb: 'Atacar', desc: '' },
  rasante: { id: 'rasante', name: 'Rasante', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, melee: true, basic: true, verb: 'Atacar', desc: '' },
  pancada: { id: 'pancada', name: 'Pancada de Escória', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, melee: true, basic: true, verb: 'Atacar', desc: '' },
  flecha: { id: 'flecha', name: 'Flecha Espectral', icon: 'icon_dardo', cost: 0, range: 5, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, basic: true, verb: 'Atacar', desc: '' },
  escudada: { id: 'escudada', name: 'Escudada', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, melee: true, basic: true, verb: 'Atacar', desc: '' },
  eclipse: { id: 'eclipse', name: 'Lâmina do Eclipse', icon: 'icon_dardo', cost: 0, range: 4, area: 1, target: 'cell', effect: 'damage', power: 0.9, flat: 0, basic: true, verb: 'Atacar', desc: '' },
}
export const MAGE_SPELLS: SpellId[] = ['tempestade', 'barreira', 'lanca_gelo']
export const PREPARED_SLOTS = 2
export const CHARGE_POWER = 1.4 // investida do Golem de Escória
export const WEB_PENALTY = 2 // movimento perdido enquanto preso na teia
export const GUARD_FACTOR = 0.5 // arqueiro colado numa sentinela sofre metade do dano

// ------------------------------------------------------------------ classes
export type Classe = 'mago'
export type Look = 'violeta' | 'azul' | 'verde'
export const CLASSES: Record<Classe, { name: string; desc: string; spells: SpellId[]; basic: SpellId }> = {
  mago: { name: 'Mago', desc: 'Raios em área, escudos e gelo. Frágil de perto, decisivo à distância.', spells: MAGE_SPELLS, basic: 'dardo' },
}
export const LOOKS: Record<Look, { name: string; sprite: string; portrait: string }> = {
  violeta: { name: 'Violeta', sprite: 'mage', portrait: 'portrait' },
  azul: { name: 'Azul', sprite: 'mage_guest', portrait: 'portrait_azul' },
  verde: { name: 'Verde', sprite: 'mage_verde', portrait: 'portrait_verde' },
}

// ------------------------------------------------------------------ itens
export type Slot = 'arma' | 'armadura' | 'botas' | 'acessorio'
export const SLOTS: Slot[] = ['arma', 'armadura', 'botas', 'acessorio']
export const SLOT_NAMES: Record<Slot, string> = { arma: 'Arma', armadura: 'Armadura', botas: 'Botas', acessorio: 'Acessório' }
export interface ItemDef {
  id: string
  name: string
  slot: Slot | null
  kind: 'equip' | 'potion' | 'material'
  atk?: number
  def?: number
  hp?: number
  mp?: number
  webResist?: number // reduz a penalidade de movimento das teias
  ringMana?: number // mana recuperada no primeiro ataque que acerta em cada encontro
  heal?: number
  mana?: number
  price: number // preço de compra na banca; a venda paga metade
  shop?: boolean
  rarity: 'comum' | 'raro' | 'epico'
  desc: string
}
export const ITEMS: Record<string, ItemDef> = {
  // armas
  cajado_aprendiz: { id: 'cajado_aprendiz', name: 'Cajado de Aprendiz', slot: 'arma', kind: 'equip', atk: 2, price: 40, shop: true, rarity: 'comum', desc: '+2 Ataque' },
  cajado_carvalho: { id: 'cajado_carvalho', name: 'Cajado de Carvalho', slot: 'arma', kind: 'equip', atk: 4, price: 180, shop: true, rarity: 'comum', desc: '+4 Ataque' },
  cajado_sino: { id: 'cajado_sino', name: 'Cajado do Sino', slot: 'arma', kind: 'equip', atk: 6, price: 400, rarity: 'epico', desc: '+6 Ataque. Forjado com o bronze do sino da cripta.' },
  cajado_vigia: { id: 'cajado_vigia', name: 'Cajado da Vigília', slot: 'arma', kind: 'equip', atk: 9, mp: 4, price: 900, rarity: 'epico', desc: '+9 Ataque, +4 Mana. Ainda guarda a luz da última vigília.' },
  // armaduras
  tunica_arcana: { id: 'tunica_arcana', name: 'Túnica Arcana', slot: 'armadura', kind: 'equip', def: 1, price: 30, shop: true, rarity: 'comum', desc: '+1 Defesa' },
  manto_viajante: { id: 'manto_viajante', name: 'Manto de Viajante', slot: 'armadura', kind: 'equip', def: 2, hp: 4, price: 150, shop: true, rarity: 'comum', desc: '+2 Defesa, +4 Vida' },
  manto_ossos: { id: 'manto_ossos', name: 'Manto de Ossos', slot: 'armadura', kind: 'equip', def: 3, price: 260, rarity: 'raro', desc: '+3 Defesa' },
  couraca_escoria: { id: 'couraca_escoria', name: 'Couraça de Escória', slot: 'armadura', kind: 'equip', def: 5, hp: 8, price: 520, rarity: 'epico', desc: '+5 Defesa, +8 Vida. Pesada e ainda morna.' },
  // botas
  botas_couro: { id: 'botas_couro', name: 'Botas de Couro', slot: 'botas', kind: 'equip', def: 1, price: 70, shop: true, rarity: 'comum', desc: '+1 Defesa' },
  botas_batedor: { id: 'botas_batedor', name: 'Botas do Batedor', slot: 'botas', kind: 'equip', def: 1, hp: 4, webResist: 1, price: 300, rarity: 'raro', desc: '+1 Defesa, +4 Vida. Na teia você perde só 1 de movimento (em vez de 2).' },
  // acessórios
  anel_cobre: { id: 'anel_cobre', name: 'Anel de Cobre', slot: 'acessorio', kind: 'equip', mp: 4, price: 90, shop: true, rarity: 'comum', desc: '+4 Mana' },
  talisma_musgo: { id: 'talisma_musgo', name: 'Talismã de Musgo', slot: 'acessorio', kind: 'equip', hp: 8, def: 1, price: 260, rarity: 'raro', desc: '+8 Vida, +1 Defesa. Musgo do Breu que não seca.' },
  amuleto_brasa: { id: 'amuleto_brasa', name: 'Amuleto de Brasa', slot: 'acessorio', kind: 'equip', atk: 3, price: 380, rarity: 'raro', desc: '+3 Ataque. Uma brasa da mina presa em vidro.' },
  anel_vigilia: { id: 'anel_vigilia', name: 'Anel da Vigília', slot: 'acessorio', kind: 'equip', mp: 2, ringMana: 8, price: 700, rarity: 'epico', desc: '+2 Mana. Recupera 8 de mana no primeiro ataque que acerta em cada encontro.' },
  // poções
  pocao_vida: { id: 'pocao_vida', name: 'Poção de Vida', slot: null, kind: 'potion', heal: 24, price: 20, shop: true, rarity: 'comum', desc: 'Recupera 24 de vida em combate (gasta a ação do turno).' },
  pocao_mana: { id: 'pocao_mana', name: 'Poção de Mana', slot: null, kind: 'potion', mana: 16, price: 25, shop: true, rarity: 'comum', desc: 'Recupera 16 de mana em combate (gasta a ação do turno).' },
  // materiais (vendem na banca)
  costela_antiga: { id: 'costela_antiga', name: 'Costela Antiga', slot: null, kind: 'material', price: 8, rarity: 'comum', desc: 'Material. Vende por 4 de ouro.' },
  cranio_runico: { id: 'cranio_runico', name: 'Crânio Rúnico', slot: null, kind: 'material', price: 60, rarity: 'raro', desc: 'Material raro. Vende por 30 de ouro.' },
  pele_lobo: { id: 'pele_lobo', name: 'Pele de Lobo', slot: null, kind: 'material', price: 12, rarity: 'comum', desc: 'Material. Vende por 6 de ouro.' },
  seda_aranha: { id: 'seda_aranha', name: 'Seda de Aranha', slot: null, kind: 'material', price: 16, rarity: 'comum', desc: 'Material. Vende por 8 de ouro.' },
  asa_morcego: { id: 'asa_morcego', name: 'Asa de Morcego', slot: null, kind: 'material', price: 12, rarity: 'comum', desc: 'Material. Vende por 6 de ouro.' },
  fragmento_escoria: { id: 'fragmento_escoria', name: 'Fragmento de Escória', slot: null, kind: 'material', price: 30, rarity: 'comum', desc: 'Material. Vende por 15 de ouro.' },
  cinza_espectral: { id: 'cinza_espectral', name: 'Cinza Espectral', slot: null, kind: 'material', price: 28, rarity: 'comum', desc: 'Material. Vende por 14 de ouro.' },
  lasca_eclipse: { id: 'lasca_eclipse', name: 'Lasca do Eclipse', slot: null, kind: 'material', price: 90, rarity: 'raro', desc: 'Material raro. Vende por 45 de ouro.' },
}
export const SHOP_ITEMS = Object.values(ITEMS).filter((i) => i.shop).map((i) => i.id)
export const sellPrice = (id: string) => Math.floor((ITEMS[id]?.price ?? 0) / 2)

// ------------------------------------------------------------------ criaturas
export type Behavior = 'melee' | 'flank' | 'web' | 'brood' | 'flyer' | 'charger' | 'guard' | 'archer' | 'warden'
export interface Drop { item: string; chance: number; qty?: number }
export interface EnemyDef {
  id: string
  name: string
  sprite: string
  hp: number
  atk: number
  def: number
  mov: number
  xp: number
  gold: number
  attack: SpellId
  behavior: Behavior
  fly?: boolean
  boss?: boolean
  hint: string
  drops: Drop[]
}
export const ENEMIES: Record<string, EnemyDef> = {
  esqueleto: { id: 'esqueleto', name: 'Esqueleto Guerreiro', sprite: 'skeleton', hp: 34, atk: 9, def: 2, mov: 3, xp: 40, gold: 6, attack: 'corte', behavior: 'melee', hint: 'Avança em fila pela ponte. Segure a passagem e use a Tempestade quando estiverem juntos.', drops: [{ item: 'costela_antiga', chance: 0.4 }, { item: 'cranio_runico', chance: 0.05 }, { item: 'manto_ossos', chance: 0.04 }] },
  lobo: { id: 'lobo', name: 'Lobo do Breu', sprite: 'wolf', hp: 30, atk: 10, def: 1, mov: 4, xp: 45, gold: 7, attack: 'mordida', behavior: 'flank', hint: 'Rápido. Os lobos se dividem pelas duas rotas do tronco para cercar você.', drops: [{ item: 'pele_lobo', chance: 0.45 }] },
  aranha: { id: 'aranha', name: 'Aranha Tecelã', sprite: 'spider', hp: 24, atk: 8, def: 1, mov: 3, xp: 40, gold: 6, attack: 'teia', behavior: 'web', hint: 'Atira teia de longe: preso, você perde 2 de movimento por 2 turnos.', drops: [{ item: 'seda_aranha', chance: 0.45 }] },
  aranha_mae: { id: 'aranha_mae', name: 'Aranha-Mãe', sprite: 'spider_mother', hp: 62, atk: 11, def: 2, mov: 3, xp: 120, gold: 26, attack: 'teia_mae', behavior: 'brood', boss: true, hint: 'Lança uma rede em cruz que prende quem estiver junto. Afaste-se do grupo.', drops: [{ item: 'botas_batedor', chance: 0.35 }, { item: 'seda_aranha', chance: 1, qty: 2 }] },
  morcego: { id: 'morcego', name: 'Morcego de Fuligem', sprite: 'bat', hp: 30, atk: 13, def: 1, mov: 5, xp: 35, gold: 5, attack: 'rasante', behavior: 'flyer', fly: true, hint: 'Voa por cima dos vagonetes: os corredores não o seguram.', drops: [{ item: 'asa_morcego', chance: 0.4 }] },
  golem: { id: 'golem', name: 'Golem de Escória', sprite: 'golem', hp: 120, atk: 19, def: 5, mov: 2, xp: 150, gold: 32, attack: 'pancada', behavior: 'charger', boss: true, hint: 'Marca uma linha vermelha e investe no turno seguinte. Saia da linha — ou congele-o.', drops: [{ item: 'couraca_escoria', chance: 0.35 }, { item: 'fragmento_escoria', chance: 0.8 }] },
  sentinela: { id: 'sentinela', name: 'Sentinela de Pedra', sprite: 'sentinel', hp: 56, atk: 12, def: 5, mov: 3, xp: 70, gold: 12, attack: 'escudada', behavior: 'guard', hint: 'Fica colada num arqueiro: arqueiro protegido sofre metade do dano.', drops: [{ item: 'fragmento_escoria', chance: 0.25 }] },
  arqueiro: { id: 'arqueiro', name: 'Arqueiro Espectral', sprite: 'archer', hp: 32, atk: 13, def: 1, mov: 3, xp: 60, gold: 10, attack: 'flecha', behavior: 'archer', hint: 'Atira de longe, mas precisa de linha de visão: os pilares bloqueiam as flechas (e as suas magias).', drops: [{ item: 'cinza_espectral', chance: 0.4 }] },
  vigia: { id: 'vigia', name: 'Vigia do Eclipse', sprite: 'warden', hp: 118, atk: 16, def: 3, mov: 3, xp: 220, gold: 48, attack: 'eclipse', behavior: 'warden', boss: true, hint: 'Corta em cruz a até 4 casas, se enxergar o alvo. Use os pilares para quebrar a mira.', drops: [{ item: 'anel_vigilia', chance: 0.35 }, { item: 'lasca_eclipse', chance: 0.6 }] },
}

export const LIA = { name: 'Lia', sprite: 'warrior', hp: 60, atk: 12, def: 4, mov: 3, attack: 'golpe' as SpellId }

// ------------------------------------------------------------------ regiões
export type RegionId = Exclude<MapId, 'vila'>
export interface RegionDef {
  id: RegionId
  name: string
  levels: [number, number]
  discover: string
  blurb: string
  map: MapId
  next: RegionId | null
  creatures: string[] // ids de ENEMIES que aparecem
  firstClear: { items: Record<string, number>; learn: SpellId[]; gold: number }
}
export const REGIONS: Record<RegionId, RegionDef> = {
  cripta: {
    id: 'cripta', name: 'Cripta do Sino', levels: [9, 11], map: 'cripta', next: 'bosque',
    discover: 'Aberta desde o início.',
    blurb: 'A sala do sino, com o canal e a ponte de tábuas. A Lia segura a passagem enquanto você conjura.',
    creatures: ['esqueleto'],
    firstClear: { items: { cajado_sino: 1 }, learn: ['lanca_gelo'], gold: 30 }, // 30 de ouro: dá para a primeira poção da Odete
  },
  bosque: {
    id: 'bosque', name: 'Bosque do Breu', levels: [12, 14], map: 'bosque', next: 'mina',
    discover: 'Revelado pela primeira vitória manual na Cripta do Sino.',
    blurb: 'Clareira entre árvores com um tronco caído no meio. Duas rotas contornam o tronco.',
    creatures: ['lobo', 'aranha', 'aranha_mae'],
    firstClear: { items: { talisma_musgo: 1 }, learn: [], gold: 40 },
  },
  mina: {
    id: 'mina', name: 'Mina das Cinzas', levels: [15, 18], map: 'mina', next: 'ruinas',
    discover: 'Revelada pela primeira vitória manual no Bosque do Breu.',
    blurb: 'Trilhos e vagonetes formam corredores estreitos. Bom para investidas — as do golem também.',
    creatures: ['morcego', 'golem'],
    firstClear: { items: { amuleto_brasa: 1 }, learn: [], gold: 60 },
  },
  ruinas: {
    id: 'ruinas', name: 'Ruínas da Vigília', levels: [19, 22], map: 'ruinas', next: null,
    discover: 'Reveladas pela primeira vitória manual na Mina das Cinzas.',
    blurb: 'Pátio de pilares partidos. Cada pilar corta a linha de visão: escolha o lado por onde contornar.',
    creatures: ['sentinela', 'arqueiro', 'vigia'],
    firstClear: { items: { cajado_vigia: 1 }, learn: [], gold: 90 },
  },
}
export const REGION_ORDER: RegionId[] = ['cripta', 'bosque', 'mina', 'ruinas']
export const patrolKey = (r: RegionId) => `${r}_patrulha`
export const regionName = (id: string) => (id.endsWith('_patrulha') ? 'Patrulha: ' + (REGIONS[id.replace('_patrulha', '') as RegionId]?.name ?? id) : REGIONS[id as RegionId]?.name ?? id)

// o que o quadro de caças mostra como possível drop: a união das tabelas das criaturas da região
export function regionDrops(r: RegionId) {
  const out: { item: string; chance: number; from: string; qty: number }[] = []
  for (const eid of REGIONS[r].creatures) for (const d of ENEMIES[eid].drops) out.push({ item: d.item, chance: d.chance, from: ENEMIES[eid].name, qty: d.qty ?? 1 })
  return out
}

// ------------------------------------------------------------------ personagem
// tutorial de quem começa agora: portão → primeira caça na Cripta → banca da Odete. null = concluído
export type Tutorial = 'portao' | 'caca' | 'odete' | null
export const TUTORIAL_ORDER: Exclude<Tutorial, null>[] = ['portao', 'caca', 'odete']

export interface Character {
  name: string
  classe: Classe
  look: Look
  level: number
  xp: number
  gold: number
  hpMax: number
  mpMax: number
  atk: number
  def: number
  mov: number
  equipment: Record<Slot, string | null>
  inventory: Record<string, number>
  learned: SpellId[]
  prepared: SpellId[]
  regions: string[]
  tutorial?: Tutorial
}

// atributos base por nível (o nível 10 reproduz o Zarathos aprovado: 52 vida, 36 mana, 14 ataque)
export function baseStats(level: number) {
  return { hpMax: 16 + 4 * (level - 1), mpMax: 18 + 2 * (level - 1), atk: 5 + (level - 1), def: 2, mov: 3 }
}

export function newCharacter(name: string, classe: Classe = 'mago', look: Look = 'violeta', level = 1): Character {
  const b = baseStats(level)
  return {
    name, classe, look, level, xp: 0, gold: 60, ...b,
    equipment: { arma: 'cajado_aprendiz', armadura: 'tunica_arcana', botas: null, acessorio: null },
    inventory: { pocao_vida: 2 },
    learned: ['tempestade', 'barreira'],
    prepared: ['tempestade', 'barreira'],
    regions: ['cripta'],
    tutorial: 'portao',
  }
}

export function demoCharacter(name = 'Zarathos'): Character {
  return { ...newCharacter(name, 'mago', 'violeta', 10), xp: 860, gold: 120, inventory: { pocao_vida: 1 }, tutorial: null }
}

// saves antigos: espaços novos de equipamento, aparência e a vitória da versão anterior revelando o Bosque
export function normalizeCharacter(c: Character): boolean {
  let changed = false
  const eq = c.equipment as Partial<Record<Slot, string | null>>
  for (const s of SLOTS) if (!(s in eq)) { eq[s] = null; changed = true }
  if (!c.look) { c.look = 'violeta'; changed = true }
  if (!c.classe) { c.classe = 'mago'; changed = true }
  if (!c.regions.includes('cripta')) { c.regions.unshift('cripta'); changed = true }
  for (const r of REGION_ORDER) {
    const next = REGIONS[r].next
    if (next && c.regions.includes(patrolKey(r)) && !c.regions.includes(next)) { c.regions.push(next); changed = true }
  }
  return changed
}

export const xpToNext = (level: number) => level * 100

export interface Stats { hpMax: number; mpMax: number; atk: number; def: number; mov: number; webResist: number; ringMana: number }
export function statsWith(c: Character, equipment: Record<Slot, string | null>): Stats {
  const s: Stats = { hpMax: c.hpMax, mpMax: c.mpMax, atk: c.atk, def: c.def, mov: c.mov, webResist: 0, ringMana: 0 }
  for (const id of Object.values(equipment)) {
    const it = id ? ITEMS[id] : null
    if (!it) continue
    s.atk += it.atk ?? 0
    s.def += it.def ?? 0
    s.hpMax += it.hp ?? 0
    s.mpMax += it.mp ?? 0
    s.webResist += it.webResist ?? 0
    s.ringMana += it.ringMana ?? 0
  }
  return s
}
// atributos efetivos (base + equipamento): é isso que entra no combate e nas prévias de dano
export const effectiveStats = (c: Character) => statsWith(c, c.equipment)

export function addXp(c: Character, xp: number): number {
  let ups = 0
  c.xp += xp
  while (c.xp >= xpToNext(c.level)) {
    c.xp -= xpToNext(c.level)
    c.level++
    c.hpMax += 4
    c.mpMax += 2
    c.atk += 1
    ups++
  }
  return ups
}
