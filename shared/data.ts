// Dados de demonstração próprios, inspirados em github.com/mhacks-cloud/mundo-das-sombras
// (classe Mago, "Tempestade Arcana", itens por slot e Esqueleto Guerreiro). Nada aqui lê saves reais.

export type SpellId = 'dardo' | 'tempestade' | 'barreira' | 'lanca_gelo' | 'golpe' | 'corte'
export type Effect = 'damage' | 'shield' | 'freeze'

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
  verb: string
  desc: string
}

export const SPELLS: Record<SpellId, SpellDef> = {
  dardo: { id: 'dardo', name: 'Dardo Arcano', icon: 'icon_dardo', cost: 0, range: 4, area: 0, target: 'enemy', effect: 'damage', power: 0.6, flat: 0, basic: true, verb: 'Atacar', desc: 'Ataque básico à distância. Não gasta mana.' },
  tempestade: { id: 'tempestade', name: 'Tempestade Arcana', icon: 'icon_tempestade', cost: 12, range: 6, area: 1, target: 'cell', effect: 'damage', power: 1, flat: 4, verb: 'Conjurar', desc: 'Raios caem numa cruz de 5 casas. Atinge só inimigos.' },
  barreira: { id: 'barreira', name: 'Barreira Arcana', icon: 'icon_barreira', cost: 8, range: 3, area: 0, target: 'ally', effect: 'shield', power: 0, flat: 12, verb: 'Conjurar', desc: 'Escudo em você ou num aliado: absorve 12 de dano por 2 turnos.' },
  lanca_gelo: { id: 'lanca_gelo', name: 'Lança de Gelo', icon: 'icon_lanca_gelo', cost: 10, range: 5, area: 0, target: 'enemy', effect: 'freeze', power: 0.9, flat: 0, verb: 'Conjurar', desc: 'Fere e congela o alvo: ele perde o próximo turno.' },
  golpe: { id: 'golpe', name: 'Golpe de Espada', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, melee: true, basic: true, verb: 'Atacar', desc: '' },
  corte: { id: 'corte', name: 'Corte Enferrujado', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, melee: true, basic: true, verb: 'Atacar', desc: '' },
}
export const MAGE_SPELLS: SpellId[] = ['tempestade', 'barreira', 'lanca_gelo']
export const PREPARED_SLOTS = 2

export type Slot = 'arma' | 'armadura'
export interface ItemDef {
  id: string
  name: string
  slot: Slot | null
  atk?: number
  def?: number
  rarity: 'comum' | 'raro' | 'epico'
  desc: string
}
export const ITEMS: Record<string, ItemDef> = {
  cajado_aprendiz: { id: 'cajado_aprendiz', name: 'Cajado de Aprendiz', slot: 'arma', atk: 2, rarity: 'comum', desc: '+2 Ataque' },
  cajado_sino: { id: 'cajado_sino', name: 'Cajado do Sino', slot: 'arma', atk: 6, rarity: 'epico', desc: '+6 Ataque. Forjado com o bronze do sino da cripta.' },
  tunica_arcana: { id: 'tunica_arcana', name: 'Túnica Arcana', slot: 'armadura', def: 1, rarity: 'comum', desc: '+1 Defesa' },
  manto_ossos: { id: 'manto_ossos', name: 'Manto de Ossos', slot: 'armadura', def: 3, rarity: 'raro', desc: '+3 Defesa' },
  costela_antiga: { id: 'costela_antiga', name: 'Costela Antiga', slot: null, rarity: 'comum', desc: 'Material' },
  cranio_runico: { id: 'cranio_runico', name: 'Crânio Rúnico', slot: null, rarity: 'raro', desc: 'Material raro' },
}

export interface EnemyDef { id: string; name: string; sprite: string; hp: number; atk: number; def: number; mov: number; xp: number; gold: number; attack: SpellId }
export const ENEMIES: Record<string, EnemyDef> = {
  esqueleto: { id: 'esqueleto', name: 'Esqueleto Guerreiro', sprite: 'skeleton', hp: 34, atk: 9, def: 2, mov: 3, xp: 40, gold: 6, attack: 'corte' },
}

export const LIA = { name: 'Lia', sprite: 'warrior', hp: 60, atk: 12, def: 4, mov: 3, attack: 'golpe' as SpellId }

export const REGIONS: Record<string, string> = {
  cripta: 'Cripta do Sino',
  cripta_patrulha: 'Patrulha da Cripta',
}

export interface Character {
  name: string
  classe: 'mago'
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
}

export function demoCharacter(name = 'Zarathos'): Character {
  return {
    name,
    classe: 'mago',
    level: 10,
    xp: 860,
    gold: 120,
    hpMax: 52,
    mpMax: 36,
    atk: 14,
    def: 2,
    mov: 3,
    equipment: { arma: 'cajado_aprendiz', armadura: 'tunica_arcana' },
    inventory: {},
    learned: ['tempestade', 'barreira'],
    prepared: ['tempestade', 'barreira'],
    regions: ['cripta'],
  }
}

export const xpToNext = (level: number) => level * 100

// atributos efetivos (base + equipamento) — é isso que entra no combate
export function effectiveStats(c: Character) {
  let atk = c.atk, def = c.def
  for (const id of Object.values(c.equipment)) {
    if (!id) continue
    const it = ITEMS[id]
    atk += it?.atk ?? 0
    def += it?.def ?? 0
  }
  return { hpMax: c.hpMax, mpMax: c.mpMax, atk, def, mov: c.mov }
}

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
