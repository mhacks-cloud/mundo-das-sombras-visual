// Catálogo central de criaturas e zonas (fase 5). Tudo aqui é dado: o motor de combate lê ENEMIES (data.ts),
// que recebe as criaturas deste catálogo já convertidas. Os atributos saem do nível e do papel (role), então
// a mesma criatura pode aparecer mais forte numa arena de nível maior, e a variante elite só multiplica.
// Só tipos vêm de data.ts (sem ciclo em tempo de execução).
import type { EnemyDef, Behavior, Drop, Element, SpellId } from './data.ts'

export type Role = 'agil' | 'bruto' | 'tanque' | 'atirador' | 'conjurador' | 'suporte' | 'estatico' | 'investida' | 'lacaio' | 'elite' | 'chefe'
// multiplicadores sobre a criatura padrão do nível (vida, ataque, defesa extra, movimento, xp)
export const ROLES: Record<Role, { hp: number; atk: number; def: number; mov: number; xp: number; label: string }> = {
  agil: { hp: 0.8, atk: 1, def: 0, mov: 4, xp: 1, label: 'Ágil: cerca e flanqueia' },
  bruto: { hp: 1, atk: 1, def: 0, mov: 3, xp: 1, label: 'Corpo a corpo' },
  tanque: { hp: 1.5, atk: 0.8, def: 2, mov: 2, xp: 1.2, label: 'Defensivo: protege quem está ao lado' },
  atirador: { hp: 0.75, atk: 1, def: 0, mov: 3, xp: 1, label: 'À distância' },
  conjurador: { hp: 0.7, atk: 1.15, def: 0, mov: 3, xp: 1.15, label: 'Conjurador: magia de longe' },
  suporte: { hp: 0.8, atk: 0.7, def: 0, mov: 2, xp: 1.1, label: 'Suporte: cura os aliados' },
  estatico: { hp: 1.2, atk: 0.95, def: 1, mov: 0, xp: 1, label: 'Enraizado: não se move' },
  investida: { hp: 1.3, atk: 1.15, def: 1, mov: 3, xp: 1.3, label: 'Marca uma linha e investe' },
  lacaio: { hp: 0.45, atk: 0.6, def: 0, mov: 3, xp: 0.2, label: 'Invocado' },
  elite: { hp: 2.2, atk: 1.3, def: 2, mov: 3, xp: 3, label: 'Elite' },
  chefe: { hp: 3.8, atk: 1.3, def: 2, mov: 2, xp: 6, label: 'Chefe' },
}
// criatura padrão do nível: cresce junto com os heróis (vida de herói ≈ 16 + 4·nível, ataque ≈ 5 + nível)
export const baseAt = (level: number) => ({
  hp: 8 + 3.5 * level,
  atk: 2 + 0.82 * level,
  def: Math.floor(level / 4),
  xp: 12 + 5 * level,
  gold: 2 + level / 2,
})
// variante elite de uma criatura comum (sorteada pela arena): mais vida, mais golpe, recompensa dobrada
export const ELITE = { hp: 1.7, atk: 1.25, def: 1, xp: 2.2, gold: 2.5 }

export interface Scaled { hp: number; atk: number; def: number; mov: number; xp: number; gold: number }
export function statsAt(role: Role, level: number, elite = false): Scaled {
  const b = baseAt(level), r = ROLES[role]
  const e = elite ? ELITE : { hp: 1, atk: 1, def: 0, xp: 1, gold: 1 }
  return {
    hp: Math.max(6, Math.round(b.hp * r.hp * e.hp)),
    atk: Math.max(2, Math.round(b.atk * r.atk * e.atk)),
    def: b.def + r.def + e.def,
    mov: r.mov,
    xp: Math.round(b.xp * r.xp * e.xp),
    gold: Math.max(1, Math.round(b.gold * (role === 'chefe' ? 5 : role === 'elite' ? 2.5 : 1) * e.gold)),
  }
}

export type ZoneId = 'breu' | 'cemiterio' | 'cristal' | 'pantano' | 'inverno' | 'deserto' | 'forja' | 'castelo' | 'santuario' | 'abismo'
export interface ZoneDef {
  id: ZoneId
  name: string
  levels: [number, number]
  identity: string
  ambient: string // partículas e luz da região
  arenas: string[] // ids de região jogáveis (as três arenas e a do chefe)
  boss: string // criatura (ou nome previsto) do chefe
  materials: string[]
  ready: boolean // false: dados previstos, arte e arenas ainda não produzidas
}
export const ZONES: ZoneDef[] = [
  { id: 'breu', name: 'Bosque do Breu', levels: [1, 10], identity: 'Mata fechada, raízes vivas, cogumelos que brilham e um coração apodrecido no centro.', ambient: 'folhas caindo, vaga-lumes, névoa baixa', arenas: ['trilha', 'charco', 'ninho', 'coracao'], boss: 'anciao_breu', materials: ['raiz_breu', 'esporo_luminoso', 'ferrao_vespa', 'presa_javali', 'nucleo_breu'], ready: true },
  { id: 'cemiterio', name: 'Cemitério dos Esquecidos', levels: [11, 20], identity: 'Lápides tortas, mausoléus e névoa fria.', ambient: 'névoa, almas, corvos', arenas: [], boss: 'Guardião das Lápides', materials: ['po_osso', 'vela_funebre'], ready: false },
  { id: 'cristal', name: 'Minas de Cristal', levels: [21, 30], identity: 'Galerias com veios de cristal que acendem.', ambient: 'brilho de cristal, poeira', arenas: [], boss: 'Colosso de Quartzo', materials: ['cristal_bruto'], ready: false },
  { id: 'pantano', name: 'Pântano da Corrupção', levels: [31, 40], identity: 'Água parada, árvores mortas e gases tóxicos.', ambient: 'bolhas, gás verde', arenas: [], boss: 'Hidra Podre', materials: ['lodo_corrompido'], ready: false },
  { id: 'inverno', name: 'Montanhas do Inverno Eterno', levels: [41, 50], identity: 'Picos gelados e ruínas cobertas de neve.', ambient: 'neve, vento', arenas: [], boss: 'Wyrm de Gelo', materials: ['gelo_eterno'], ready: false },
  { id: 'deserto', name: 'Deserto dos Reis Perdidos', levels: [51, 60], identity: 'Dunas, tumbas reais e sol que queima.', ambient: 'areia, ondas de calor', arenas: [], boss: 'Faraó Sem Nome', materials: ['areia_real'], ready: false },
  { id: 'forja', name: 'Forja Infernal', levels: [61, 70], identity: 'Lava, correntes e bigornas de demônios.', ambient: 'brasas, fumaça', arenas: [], boss: 'Senhor da Bigorna', materials: ['brasa_infernal'], ready: false },
  { id: 'castelo', name: 'Castelo das Sombras', levels: [71, 80], identity: 'Salões góticos, vitrais quebrados e cavaleiros mortos.', ambient: 'velas, morcegos', arenas: [], boss: 'Rei Sombrio', materials: ['vitral_negro'], ready: false },
  { id: 'santuario', name: 'Santuário Celestial', levels: [81, 90], identity: 'Templos flutuantes, luz dourada e guardiões alados.', ambient: 'penas, raios de luz', arenas: [], boss: 'Serafim Caído', materials: ['pena_celeste'], ready: false },
  { id: 'abismo', name: 'Abismo da Eternidade', levels: [91, 100], identity: 'O vazio entre mundos: plataformas que flutuam no nada.', ambient: 'estrelas, fendas', arenas: [], boss: 'Aquele que Espera', materials: ['fragmento_vazio'], ready: false },
]
export const ZONE_BY_ID = Object.fromEntries(ZONES.map((z) => [z.id, z])) as Record<ZoneId, ZoneDef>

export interface MonsterEntry {
  id: string
  name: string
  level: number // nível de referência (arenas de nível maior escalam para cima)
  zone: ZoneId
  sprite: string
  role: Role
  behavior: Behavior
  attack: SpellId // golpe básico
  spells?: SpellId[] // golpes especiais (cura do cogumelo)
  summon?: string // criatura que invoca
  fly?: boolean
  boss?: boolean
  elite?: boolean // criatura elite única (não é variante sorteada)
  res?: Partial<Record<Element, number>> // multiplicador de dano: < 1 resiste, > 1 fraqueza
  abilities: string[]
  hint: string
  drops: Drop[]
}
export const MONSTERS: MonsterEntry[] = [
  {
    id: 'rato_breu', name: 'Rato do Breu', level: 2, zone: 'breu', sprite: 'm_rato_breu', role: 'agil', behavior: 'flank', attack: 'mordida',
    res: { fogo: 1.3 }, abilities: ['Cerca o alvo junto com os outros ratos'],
    hint: 'Rápidos e fracos. Andam em bando e se dividem para cercar quem está sozinho.',
    drops: [{ item: 'raiz_breu', chance: 0.3 }],
  },
  {
    id: 'lodo_musgo', name: 'Lodo de Musgo', level: 3, zone: 'breu', sprite: 'm_lodo_musgo', role: 'bruto', behavior: 'melee', attack: 'gosma',
    res: { fisico: 0.75, fogo: 1.4, veneno: 0.5 }, abilities: ['Gosma: quem é atingido perde 2 de movimento por 1 turno'],
    hint: 'Golpes físicos escorregam no musgo. Fogo seca: queime de longe antes que ele grude em você.',
    drops: [{ item: 'esporo_luminoso', chance: 0.25 }],
  },
  {
    id: 'goblin_batedor', name: 'Goblin Batedor', level: 3, zone: 'breu', sprite: 'm_goblin_batedor', role: 'bruto', behavior: 'melee', attack: 'corte',
    abilities: ['Corte enferrujado'],
    hint: 'Avança direto no herói mais perto. Sozinho é fraco; em grupo, segure a frente.',
    drops: [{ item: 'raiz_breu', chance: 0.2 }, { item: 'gibao_breu', chance: 0.04 }],
  },
  {
    id: 'javali_breu', name: 'Javali do Breu', level: 4, zone: 'breu', sprite: 'm_javali_breu', role: 'investida', behavior: 'charger', attack: 'chifrada',
    res: { gelo: 1.3 }, abilities: ['Investida: marca uma linha e corre por ela no turno seguinte'],
    hint: 'Marca uma linha vermelha e investe no turno seguinte. Saia da linha — ou congele-o.',
    drops: [{ item: 'presa_javali', chance: 0.4 }],
  },
  {
    id: 'vespa_breu', name: 'Vespa do Breu', level: 5, zone: 'breu', sprite: 'm_vespa_breu', role: 'agil', behavior: 'flyer', attack: 'ferrao', fly: true,
    res: { raio: 1.3, veneno: 0.5 }, abilities: ['Voa por cima da lama e dos espinhos', 'Ferrão: envenena por 2 turnos'],
    hint: 'Voa sobre o charco e mergulha em quem conjura. O ferrão envenena: cure ou acabe rápido.',
    drops: [{ item: 'ferrao_vespa', chance: 0.4 }],
  },
  {
    id: 'cobra_musgo', name: 'Cobra de Musgo', level: 5, zone: 'breu', sprite: 'm_cobra_musgo', role: 'atirador', behavior: 'ranged', attack: 'cuspe',
    res: { veneno: 0.5, gelo: 1.3 }, abilities: ['Cuspe venenoso de até 3 casas'],
    hint: 'Cospe veneno de longe e precisa enxergar o alvo. Árvores cortam a linha de tiro.',
    drops: [{ item: 'ferrao_vespa', chance: 0.15 }, { item: 'esporo_luminoso', chance: 0.2 }],
  },
  {
    id: 'cogumelo_esporo', name: 'Cogumelo de Esporos', level: 6, zone: 'breu', sprite: 'm_cogumelo_esporo', role: 'suporte', behavior: 'support', attack: 'esporo_toxico', spells: ['esporos'],
    res: { veneno: 0, fogo: 1.5 }, abilities: ['Esporos: cura um aliado ferido', 'Esporo tóxico: envenena de perto'],
    hint: 'Cura as outras criaturas. Derrube primeiro, ou a luta não acaba. Queima fácil.',
    drops: [{ item: 'esporo_luminoso', chance: 0.5 }],
  },
  {
    id: 'rei_lodo', name: 'Rei Lodo', level: 7, zone: 'breu', sprite: 'm_rei_lodo', role: 'elite', behavior: 'melee', attack: 'gosma_rei', elite: true,
    res: { fisico: 0.7, fogo: 1.4, veneno: 0.3 }, abilities: ['Elite', 'Gosma Real: quem é atingido perde 2 de movimento por 2 turnos'],
    hint: 'Elite do charco. Lento e resistente a golpes. Fogo e magia arcana funcionam melhor.',
    drops: [{ item: 'esporo_luminoso', chance: 1, qty: 2 }, { item: 'manto_musgo', chance: 0.25 }],
  },
  {
    id: 'raiz_viva', name: 'Raiz Viva', level: 8, zone: 'breu', sprite: 'm_raiz_viva', role: 'tanque', behavior: 'defensive', attack: 'garra_raiz',
    res: { fisico: 0.8, fogo: 1.5, sombra: 0.8 }, abilities: ['Protege: aliado colado nela sofre metade do dano'],
    hint: 'Fica colada em quem atira ou cura e divide o dano. Afaste o protegido ou derrube a raiz com fogo.',
    drops: [{ item: 'raiz_breu', chance: 0.5 }, { item: 'botas_raiz', chance: 0.05 }],
  },
  {
    id: 'boca_espinhos', name: 'Boca de Espinhos', level: 8, zone: 'breu', sprite: 'm_boca_espinhos', role: 'estatico', behavior: 'rooted', attack: 'espinhos',
    res: { fogo: 1.5, veneno: 0.5 }, abilities: ['Enraizada: não se move', 'Cospe espinhos a até 2 casas'],
    hint: 'Não sai do lugar: fique a 3 casas ou mais e acerte de longe.',
    drops: [{ item: 'raiz_breu', chance: 0.4 }],
  },
  {
    id: 'xama_breu', name: 'Xamã do Breu', level: 8, zone: 'breu', sprite: 'm_xama_breu', role: 'conjurador', behavior: 'caster', attack: 'raio_breu',
    res: { sombra: 0.5, luz: 1.4 }, abilities: ['Raio Sombrio de até 4 casas', 'Mantém distância'],
    hint: 'Conjura sombras de longe e foge de quem chega perto. Luz e investidas o derrubam.',
    drops: [{ item: 'esporo_luminoso', chance: 0.3 }, { item: 'capuz_xama', chance: 0.05 }],
  },
  {
    id: 'goblin_chefe', name: 'Goblin Chefe', level: 9, zone: 'breu', sprite: 'm_goblin_chefe', role: 'elite', behavior: 'summoner', attack: 'cutelo', summon: 'goblin_batedor', elite: true,
    abilities: ['Elite', 'Chama um batedor a cada 3 turnos (até 2)'],
    hint: 'Chama reforços a cada 3 turnos. Vá direto nele antes que o bando cresça.',
    drops: [{ item: 'presa_javali', chance: 0.5 }, { item: 'gibao_breu', chance: 0.25 }],
  },
  {
    id: 'broto', name: 'Broto do Breu', level: 9, zone: 'breu', sprite: 'm_broto', role: 'lacaio', behavior: 'melee', attack: 'garra_raiz',
    res: { fogo: 1.5 }, abilities: ['Invocado pelo Ancião'],
    hint: 'Brota do chão quando o Ancião chama. Fraco sozinho.',
    drops: [],
  },
  {
    id: 'anciao_breu', name: 'Ancião do Breu', level: 10, zone: 'breu', sprite: 'm_anciao_breu', role: 'chefe', behavior: 'ancient', attack: 'raizada', summon: 'broto', boss: true,
    res: { fisico: 0.85, fogo: 1.35, sombra: 0.6 }, abilities: ['Esmagar Raízes: marca as casas em volta e acerta no turno seguinte', 'Chama brotos a cada 4 turnos (dois quando há mais de um herói)'],
    hint: 'Marca as casas em volta antes de esmagar: saia da área marcada. Chama brotos — não deixe o grupo cercado. Fogo queima a casca.',
    drops: [{ item: 'nucleo_breu', chance: 1 }, { item: 'amuleto_breu', chance: 0.35 }, { item: 'raiz_breu', chance: 1, qty: 2 }],
  },
]
export const MONSTER_BY_ID = Object.fromEntries(MONSTERS.map((m) => [m.id, m])) as Record<string, MonsterEntry>

// converte o catálogo nos registros que o motor usa (atributos no nível de referência)
export function catalogEnemies(): Record<string, EnemyDef> {
  const out: Record<string, EnemyDef> = {}
  for (const m of MONSTERS) {
    const s = statsAt(m.role, m.level)
    out[m.id] = {
      id: m.id, name: m.name, sprite: m.sprite, hp: s.hp, atk: s.atk, def: s.def, mov: s.mov, xp: s.xp, gold: s.gold,
      attack: m.attack, behavior: m.behavior, fly: m.fly, boss: m.boss, hint: m.hint, drops: m.drops,
      level: m.level, role: m.role, res: m.res, zone: m.zone, abilities: m.abilities, spells: m.spells, summon: m.summon, elite: m.elite,
    }
  }
  return out
}
