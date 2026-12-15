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
  { id: 'cemiterio', name: 'Cemitério dos Esquecidos', levels: [11, 20], identity: 'Lápides tortas, cercas de ferro, capela profanada e névoa fria sob a lua.', ambient: 'névoa rasteira, almas flutuando, luar azulado', arenas: ['lapides', 'capela', 'ossario', 'mausoleu'], boss: 'guardiao_lapides', materials: ['po_osso', 'vela_funebre', 'ectoplasma', 'garra_carnical', 'lapide_runica'], ready: true },
  { id: 'cristal', name: 'Minas de Cristal', levels: [21, 30], identity: 'Galerias escoradas com madeira, veios de cristal que acendem, trilhos de vagonete e um lago subterrâneo.', ambient: 'cintilar de cristal, poeira caindo, brilho azul', arenas: ['veios', 'fenda', 'geodo', 'colosso'], boss: 'colosso_quartzo', materials: ['cristal_bruto', 'poeira_prismatica', 'carapaca_quartzo', 'nucleo_geodo', 'coracao_quartzo'], ready: true },
  { id: 'pantano', name: 'Pântano da Corrupção', levels: [31, 40], identity: 'Água parada e verde, árvores mortas, passarelas de tábua, palafitas e poças que borbulham veneno.', ambient: 'bolhas, gás verde, vaga-lumes doentes', arenas: ['brejo', 'mangue', 'fossa', 'covil'], boss: 'hidra_podre', materials: ['lodo_corrompido', 'seiva_podre', 'escama_brejo', 'raiz_mandragora', 'glandula_hidra'], ready: true },
  { id: 'inverno', name: 'Montanhas do Inverno Eterno', levels: [41, 50], identity: 'Picos gelados, pinheiros soterrados, um fortim em ruínas, pontes de corda sobre a geleira e o ninho do Wyrm no alto.', ambient: 'neve caindo, vento, brilho frio da aurora', arenas: ['passo', 'fortim', 'geleira', 'pico'], boss: 'wyrm_gelo', materials: ['gelo_eterno', 'pele_nevasca', 'lasca_glacial', 'coracao_nevasca', 'escama_wyrm'], ready: true },
  { id: 'deserto', name: 'Deserto dos Reis Perdidos', levels: [51, 60], identity: 'Dunas sob um sol que queima, um oásis seco entre palmeiras, galerias de tumbas reais e a câmara do Faraó entre obeliscos.', ambient: 'areia levada pelo vento, ondas de calor, poeira dourada nas tumbas', arenas: ['dunas', 'oasis', 'galeria', 'camara'], boss: 'farao_sem_nome', materials: ['areia_real', 'linho_funerario', 'ferrao_escorpiao', 'escaravelho_ouro', 'selo_farao'], ready: true },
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
  // ---------------------------------------------------------------- Cemitério dos Esquecidos (11–20)
  {
    id: 'esqueleto_errante', name: 'Esqueleto Errante', level: 11, zone: 'cemiterio', sprite: 'm_esqueleto_errante', role: 'agil', behavior: 'flank', attack: 'lamina_osso',
    res: { luz: 1.4, fogo: 1.25, veneno: 0.5, sombra: 0.6 }, abilities: ['Cerca o alvo pelos lados, junto com os outros esqueletos'],
    hint: 'Anda depressa entre as lápides e ataca pelas costas. Luz e fogo desmontam os ossos.',
    drops: [{ item: 'po_osso', chance: 0.35 }],
  },
  {
    id: 'morto_inquieto', name: 'Morto Inquieto', level: 11, zone: 'cemiterio', sprite: 'm_morto_inquieto', role: 'bruto', behavior: 'melee', attack: 'mordida_putrida',
    res: { luz: 1.4, fogo: 1.25, veneno: 0.5, sombra: 0.6 }, abilities: ['Mordida Pútrida: envenena por 1 turno'],
    hint: 'Lento e teimoso. A mordida apodrece a ferida (veneno). Sozinho não assusta; em bando, cerca.',
    drops: [{ item: 'po_osso', chance: 0.3 }],
  },
  {
    id: 'morcego_sangue', name: 'Morcego Sanguinário', level: 12, zone: 'cemiterio', sprite: 'm_morcego_sangue', role: 'agil', behavior: 'flyer', attack: 'sangria', fly: true,
    res: { luz: 1.3, raio: 1.3 }, abilities: ['Voa por cima de lápides e cercas', 'Sangria: metade do dano volta como vida'],
    hint: 'Mergulha em quem está ferido e se cura com o sangue. Acabe com ele de uma vez, sem deixá-lo beber.',
    drops: [{ item: 'garra_carnical', chance: 0.15 }],
  },
  {
    id: 'escudeiro_ossos', name: 'Escudeiro de Ossos', level: 13, zone: 'cemiterio', sprite: 'm_escudeiro_ossos', role: 'tanque', behavior: 'defensive', attack: 'escudada',
    res: { luz: 1.4, fogo: 1.25, veneno: 0.5, sombra: 0.6, fisico: 0.85 }, abilities: ['Protege: aliado colado nele sofre metade do dano'],
    hint: 'Gruda em quem conjura ou cura e segura o golpe por ele. Afaste o protegido ou derrube o escudeiro com luz.',
    drops: [{ item: 'po_osso', chance: 0.4 }, { item: 'cota_escudeiro', chance: 0.05 }],
  },
  {
    id: 'alma_penada', name: 'Alma Penada', level: 13, zone: 'cemiterio', sprite: 'm_alma_penada', role: 'agil', behavior: 'flyer', attack: 'toque_frio', fly: true,
    res: { fisico: 0.8, luz: 1.5, fogo: 1.2, gelo: 0.5, espectral: 0.6 }, abilities: ['Atravessa lápides e cercas', 'Toque Frio: quem é tocado perde 2 de movimento por 1 turno'],
    hint: 'Lâminas e flechas passam meio de raspão (resiste a físico). Luz e fogo espantam. O toque gela as pernas.',
    drops: [{ item: 'ectoplasma', chance: 0.4 }, { item: 'anel_ectoplasma', chance: 0.03 }],
  },
  {
    id: 'cultista_veu', name: 'Cultista do Véu', level: 14, zone: 'cemiterio', sprite: 'm_cultista_veu', role: 'suporte', behavior: 'support', attack: 'chama_funebre', spells: ['prece_sombria'],
    res: { luz: 1.3, sombra: 0.5 }, abilities: ['Prece Sombria: cura um aliado ferido', 'Chama Fúnebre de até 3 casas'],
    hint: 'Reza e fecha as feridas das outras criaturas. Derrube a cultista primeiro, ou a luta não acaba.',
    drops: [{ item: 'vela_funebre', chance: 0.45 }, { item: 'manto_veu', chance: 0.04 }],
  },
  {
    id: 'espectro', name: 'Espectro Encapuzado', level: 15, zone: 'cemiterio', sprite: 'm_espectro', role: 'atirador', behavior: 'ranged', attack: 'lamento',
    res: { fisico: 0.75, luz: 1.5, espectral: 0.5, sombra: 0.5 }, abilities: ['Lamento: grito espectral de até 3 casas'],
    hint: 'Grita de longe e precisa enxergar o alvo. Lápides altas e o mausoléu cortam a linha.',
    drops: [{ item: 'ectoplasma', chance: 0.35 }, { item: 'anel_ectoplasma', chance: 0.04 }],
  },
  {
    id: 'carnical', name: 'Carniçal', level: 16, zone: 'cemiterio', sprite: 'm_carnical', role: 'investida', behavior: 'charger', attack: 'dilacerar',
    res: { fogo: 1.3, veneno: 0.5, gelo: 1.2 }, abilities: ['Investida: marca uma linha e corre por ela no turno seguinte'],
    hint: 'Fareja carne de longe, marca uma linha e dispara. Saia da linha, ou congele-o antes da corrida.',
    drops: [{ item: 'garra_carnical', chance: 0.45 }, { item: 'botas_coveiro', chance: 0.04 }],
  },
  {
    id: 'cavaleiro_ossudo', name: 'Cavaleiro Ossudo', level: 16, zone: 'cemiterio', sprite: 'm_cavaleiro_ossudo', role: 'elite', behavior: 'melee', attack: 'estocada', elite: true,
    res: { luz: 1.4, fogo: 1.25, veneno: 0.5, sombra: 0.6, fisico: 0.8 }, abilities: ['Elite', 'Estocada de lança pesada'],
    hint: 'Elite da capela: armadura de ossos e lança longa. Resiste a golpes; luz e fogo atravessam a armadura.',
    drops: [{ item: 'po_osso', chance: 1, qty: 2 }, { item: 'cota_escudeiro', chance: 0.3 }],
  },
  {
    id: 'ossomante', name: 'Ossomante', level: 17, zone: 'cemiterio', sprite: 'm_ossomante', role: 'conjurador', behavior: 'caster', attack: 'lanca_osso',
    res: { luz: 1.4, fogo: 1.25, veneno: 0.5, sombra: 0.6 }, abilities: ['Lança de Osso de até 4 casas', 'Mantém distância'],
    hint: 'Atira lascas de osso de longe e foge de quem chega perto. Avance por trás das lápides.',
    drops: [{ item: 'po_osso', chance: 0.4 }, { item: 'vela_funebre', chance: 0.2 }],
  },
  {
    id: 'gargula', name: 'Gárgula do Mausoléu', level: 17, zone: 'cemiterio', sprite: 'm_gargula', role: 'estatico', behavior: 'rooted', attack: 'garra_pedra',
    res: { fisico: 0.7, raio: 1.4, veneno: 0, gelo: 0.8 }, abilities: ['Estátua: não sai do pedestal', 'Garra de Pedra a até 2 casas'],
    hint: 'Não sai do pedestal: fique a 3 casas e quebre a pedra com raios. De perto ela arranha forte.',
    drops: [{ item: 'lapide_runica', chance: 0.05 }, { item: 'po_osso', chance: 0.3 }],
  },
  {
    id: 'sacerdote_necrofago', name: 'Sacerdote Necrófago', level: 18, zone: 'cemiterio', sprite: 'm_sacerdote_necrofago', role: 'elite', behavior: 'summoner', attack: 'chama_funebre', summon: 'morto_erguido', elite: true,
    res: { luz: 1.3, sombra: 0.4, veneno: 0.5 }, abilities: ['Elite', 'Ergue um morto inquieto a cada 3 turnos (até 2)'],
    hint: 'Ergue mortos das covas a cada 3 turnos. Vá direto nele: sem o sacerdote, os mortos param de vir.',
    drops: [{ item: 'vela_funebre', chance: 1, qty: 2 }, { item: 'manto_veu', chance: 0.25 }],
  },
  {
    id: 'morto_erguido', name: 'Morto Erguido', level: 18, zone: 'cemiterio', sprite: 'm_morto_inquieto', role: 'lacaio', behavior: 'melee', attack: 'mordida_putrida',
    res: { luz: 1.4, fogo: 1.25, veneno: 0.5, sombra: 0.6 }, abilities: ['Erguido das covas pelo Guardião e pelo Sacerdote', 'Mordida Pútrida: envenena por 1 turno'],
    hint: 'Meio apodrecido, cai rápido. Enquanto quem o chamou estiver de pé, outro sai da cova.',
    drops: [{ item: 'po_osso', chance: 0.15 }],
  },
  {
    id: 'guardiao_lapides', name: 'Guardião das Lápides', level: 20, zone: 'cemiterio', sprite: 'm_guardiao_lapides', role: 'chefe', behavior: 'tomb', attack: 'punho_lapide', summon: 'morto_erguido', boss: true,
    res: { fisico: 0.85, luz: 1.35, fogo: 1.2, sombra: 0.5, veneno: 0.3 }, abilities: ['Sentença das Lápides: marca 9 casas em volta de um herói a até 5 casas e esmaga no turno seguinte', 'Ergue mortos das covas a cada 4 turnos (dois quando há mais de um herói)'],
    hint: 'Marca o chão em volta de um herói, mesmo longe dele: saia do quadrado marcado. Ergue mortos — mantenha o grupo junto. Luz racha os ossos.',
    drops: [{ item: 'lapide_runica', chance: 1 }, { item: 'amuleto_lapides', chance: 0.3 }, { item: 'po_osso', chance: 1, qty: 3 }],
  },
  // ---------------------------------------------------------------- Minas de Cristal (21–30)
  {
    id: 'kobold_mineiro', name: 'Kobold Mineiro', level: 21, zone: 'cristal', sprite: 'm_kobold_mineiro', role: 'agil', behavior: 'flank', attack: 'picareta',
    res: { fogo: 1.25 }, abilities: ['Cerca pelos lados junto com os outros kobolds'],
    hint: 'Pequeno e rápido, ataca pelas costas com a picareta. Fogo espanta os kobolds.',
    drops: [{ item: 'cristal_bruto', chance: 0.35 }],
  },
  {
    id: 'morcego_prisma', name: 'Morcego Prismático', level: 21, zone: 'cristal', sprite: 'm_morcego_prisma', role: 'agil', behavior: 'flyer', attack: 'guincho', fly: true,
    res: { raio: 1.3, luz: 1.2 }, abilities: ['Voa por cima de cristais, trilhos e do lago', 'Guincho Ressonante: o eco nos cristais fere'],
    hint: 'Mergulha em quem conjura. Voa por cima de tudo, então não conte com os cristais para segurá-lo.',
    drops: [{ item: 'poeira_prismatica', chance: 0.2 }],
  },
  {
    id: 'escorpiao_galeria', name: 'Escorpião das Galerias', level: 22, zone: 'cristal', sprite: 'm_escorpiao_galeria', role: 'bruto', behavior: 'web', attack: 'ferrao_cristal',
    res: { veneno: 0, fogo: 1.2, fisico: 0.9 }, abilities: ['Ferrão de Cristal a até 2 casas: tira 2 de movimento por 1 turno'],
    hint: 'O ferrão alcança 2 casas e trava as pernas. Não deixe que ele te prenda no meio da galeria.',
    drops: [{ item: 'carapaca_quartzo', chance: 0.3 }, { item: 'botas_galeria', chance: 0.04 }],
  },
  {
    id: 'tatu_quartzo', name: 'Couraçado de Quartzo', level: 23, zone: 'cristal', sprite: 'm_tatu_quartzo', role: 'tanque', behavior: 'defensive', attack: 'rolada',
    res: { fisico: 0.7, raio: 1.35, gelo: 0.6 }, abilities: ['Protege: aliado colado nele sofre metade do dano'],
    hint: 'Casca de quartzo: gruda em quem atira ou conjura e segura o golpe. Raios racham a casca.',
    drops: [{ item: 'carapaca_quartzo', chance: 0.45 }, { item: 'couraca_quartzo', chance: 0.05 }],
  },
  {
    id: 'drusa_viva', name: 'Drusa Viva', level: 24, zone: 'cristal', sprite: 'm_drusa_viva', role: 'estatico', behavior: 'rooted', attack: 'estilhacos',
    res: { fisico: 0.8, raio: 1.35, gelo: 0.6, veneno: 0, fogo: 0.8 }, abilities: ['Cristal: não sai do lugar', 'Estilhaços a até 2 casas'],
    hint: 'Um aglomerado de cristal que dispara lascas em quem chega a 2 casas. Fique a 3 e quebre com raios.',
    drops: [{ item: 'cristal_bruto', chance: 0.6 }, { item: 'poeira_prismatica', chance: 0.2 }],
  },
  {
    id: 'kobold_atirador', name: 'Kobold Fundibulário', level: 24, zone: 'cristal', sprite: 'm_kobold_atirador', role: 'atirador', behavior: 'ranged', attack: 'funda',
    res: { fogo: 1.25 }, abilities: ['Funda de pedra a até 3 casas'],
    hint: 'Atira pedras de longe e precisa enxergar o alvo. Os cristais altos e as escoras cortam a mira.',
    drops: [{ item: 'cristal_bruto', chance: 0.3 }, { item: 'anel_safira', chance: 0.03 }],
  },
  {
    id: 'lagarto_cristal', name: 'Lagarto de Cristal', level: 25, zone: 'cristal', sprite: 'm_lagarto_cristal', role: 'investida', behavior: 'charger', attack: 'mordida_cristal',
    res: { fisico: 0.8, raio: 1.35, gelo: 0.6 }, abilities: ['Investida: marca uma linha e corre por ela no turno seguinte'],
    hint: 'Os espinhos do dorso brilham antes da corrida. Saia da linha marcada; gelo mal arranha o cristal, raios racham.',
    drops: [{ item: 'poeira_prismatica', chance: 0.4 }, { item: 'botas_galeria', chance: 0.04 }],
  },
  {
    id: 'elemental_cristal', name: 'Elemental de Cristal', level: 26, zone: 'cristal', sprite: 'm_elemental_cristal', role: 'conjurador', behavior: 'caster', attack: 'raio_prisma',
    res: { fisico: 0.8, raio: 1.35, gelo: 0.6, arcano: 0.6 }, abilities: ['Raio Prismático de até 4 casas', 'Mantém distância'],
    hint: 'Dispara luz partida de longe e foge de quem chega perto. Avance por trás dos cristais altos.',
    drops: [{ item: 'poeira_prismatica', chance: 0.4 }, { item: 'manto_prismatico', chance: 0.04 }],
  },
  {
    id: 'lapidador', name: 'Lapidador Sombrio', level: 26, zone: 'cristal', sprite: 'm_lapidador', role: 'suporte', behavior: 'support', attack: 'faisca_veu', spells: ['lapidar'],
    res: { luz: 1.3, arcano: 0.7 }, abilities: ['Lapidar: fecha as rachaduras de um aliado ferido', 'Faísca do Véu de até 3 casas'],
    hint: 'Conserta os cristais e as cascas dos aliados. Derrube o lapidador primeiro.',
    drops: [{ item: 'nucleo_geodo', chance: 0.25 }, { item: 'manto_prismatico', chance: 0.05 }],
  },
  {
    id: 'golem_safira', name: 'Golem de Safira', level: 26, zone: 'cristal', sprite: 'm_golem_safira', role: 'elite', behavior: 'melee', attack: 'punho_safira', elite: true,
    res: { fisico: 0.85, raio: 1.35, gelo: 0.6 }, abilities: ['Elite', 'Punho de Safira'],
    hint: 'Elite da fenda: corpo de safira, resiste a golpes. Raios racham a pedra; gelo quase não faz nada.',
    drops: [{ item: 'nucleo_geodo', chance: 1 }, { item: 'couraca_quartzo', chance: 0.3 }],
  },
  {
    id: 'minerador_corrompido', name: 'Minerador Corrompido', level: 27, zone: 'cristal', sprite: 'm_minerador_corrompido', role: 'bruto', behavior: 'melee', attack: 'picareta_pesada',
    res: { fogo: 1.2, sombra: 0.7 }, abilities: ['Picareta pesada', 'Cristais cravados na pele'],
    hint: 'Ficou tempo demais perto dos veios. Bate forte e devagar: não deixe ele te encurralar.',
    drops: [{ item: 'cristal_bruto', chance: 0.4 }, { item: 'couraca_quartzo', chance: 0.04 }],
  },
  {
    id: 'gosma_quartzo', name: 'Gosma de Quartzo', level: 28, zone: 'cristal', sprite: 'm_gosma_quartzo', role: 'lacaio', behavior: 'melee', attack: 'toque_geodo',
    res: { fisico: 0.8, raio: 1.35, gelo: 0.6 }, abilities: ['Sai dos cristais quando o Colosso ou a Matriz chamam'],
    hint: 'Pedaço de cristal mole que gruda. Cai rápido, mas outro brota enquanto quem chamou estiver de pé.',
    drops: [{ item: 'poeira_prismatica', chance: 0.15 }],
  },
  {
    id: 'matriz_cristal', name: 'Matriz de Cristal', level: 28, zone: 'cristal', sprite: 'm_matriz_cristal', role: 'elite', behavior: 'summoner', attack: 'pulso_cristal', summon: 'gosma_quartzo', elite: true,
    res: { fisico: 0.8, raio: 1.35, gelo: 0.6, arcano: 0.6 }, abilities: ['Elite', 'Faz brotar uma gosma de quartzo a cada 3 turnos (até 2)'],
    hint: 'O coração do veio: enquanto estiver inteira, gosmas brotam dos cristais. Vá direto nela.',
    drops: [{ item: 'nucleo_geodo', chance: 1, qty: 2 }, { item: 'anel_safira', chance: 0.25 }],
  },
  {
    id: 'colosso_quartzo', name: 'Colosso de Quartzo', level: 30, zone: 'cristal', sprite: 'm_colosso_quartzo', role: 'chefe', behavior: 'prism', attack: 'punho_quartzo', summon: 'gosma_quartzo', boss: true,
    res: { fisico: 0.85, raio: 1.3, gelo: 0.6, veneno: 0, arcano: 0.8 }, abilities: ['Feixe Prismático: marca a linha e a coluna de um herói a até 6 casas e dispara no turno seguinte; cristais altos e escoras barram o feixe', 'Faz brotar gosmas de quartzo a cada 4 turnos (duas quando há mais de um herói)'],
    hint: 'Marca uma cruz de luz pelo chão: saia da linha e da coluna, ou se esconda atrás de um cristal alto. Raios racham o quartzo.',
    drops: [{ item: 'coracao_quartzo', chance: 1 }, { item: 'amuleto_colosso', chance: 0.3 }, { item: 'cristal_bruto', chance: 1, qty: 3 }],
  },
  // ---------------------------------------------------------------- Pântano da Corrupção (31–40)
  {
    id: 'duende_lodo', name: 'Duende do Lodo', level: 31, zone: 'pantano', sprite: 'm_duende_lodo', role: 'agil', behavior: 'flank', attack: 'adaga_lodo',
    res: { veneno: 0.3, fogo: 1.3 }, abilities: ['Cerca pelos lados junto com os outros duendes', 'Adaga suja: envenena'],
    hint: 'Sai da lama pelos lados e espeta com uma adaga suja. O veneno pouco faz contra ele; fogo seca a lama.',
    drops: [{ item: 'lodo_corrompido', chance: 0.35 }],
  },
  {
    id: 'abutre_carniceiro', name: 'Abutre Carniceiro', level: 31, zone: 'pantano', sprite: 'm_abutre_carniceiro', role: 'agil', behavior: 'flyer', attack: 'bicada', fly: true,
    res: { veneno: 0.5, raio: 1.3 }, abilities: ['Voa por cima da água e das árvores', 'Mergulha em quem conjura'],
    hint: 'Ronda o pântano atrás de quem está mais fraco. Voa por cima da água, então as passarelas não o seguram.',
    drops: [{ item: 'escama_brejo', chance: 0.2 }],
  },
  {
    id: 'larva_brejo', name: 'Larva do Brejo', level: 32, zone: 'pantano', sprite: 'm_larva_brejo', role: 'bruto', behavior: 'web', attack: 'cuspe_acido',
    res: { veneno: 0.3, fogo: 1.3 }, abilities: ['Cuspe Ácido a até 2 casas: tira 2 de movimento por 1 turno'],
    hint: 'Cospe um ácido grudento a 2 casas que prende as pernas. Não fique parado na passarela ao alcance dela.',
    drops: [{ item: 'seiva_podre', chance: 0.3 }, { item: 'botas_palafita', chance: 0.04 }],
  },
  {
    id: 'tartaruga_musgosa', name: 'Tartaruga Musgosa', level: 33, zone: 'pantano', sprite: 'm_tartaruga_musgosa', role: 'tanque', behavior: 'defensive', attack: 'casco',
    res: { veneno: 0.3, fogo: 1.3, fisico: 0.7 }, abilities: ['Protege: aliado colado nela sofre metade do dano'],
    hint: 'Casco coberto de musgo: gruda em quem atira ou conjura e segura o golpe. Fogo queima o musgo seco.',
    drops: [{ item: 'escama_brejo', chance: 0.45 }, { item: 'gibao_escamas', chance: 0.05 }],
  },
  {
    id: 'flor_cadaver', name: 'Flor-Cadáver', level: 34, zone: 'pantano', sprite: 'm_flor_cadaver', role: 'estatico', behavior: 'rooted', attack: 'espinhos_podres',
    res: { veneno: 0, fogo: 1.4, gelo: 1.2 }, abilities: ['Planta: não sai do lugar', 'Espinhos Podres a até 2 casas: envenenam'],
    hint: 'Cheira a morte e dispara espinhos envenenados em quem chega a 2 casas. Fique a 3 e queime.',
    drops: [{ item: 'seiva_podre', chance: 0.6 }, { item: 'raiz_mandragora', chance: 0.08 }],
  },
  {
    id: 'alma_afogada', name: 'Alma Afogada', level: 34, zone: 'pantano', sprite: 'm_alma_afogada', role: 'atirador', behavior: 'ranged', attack: 'lamento_afogado',
    res: { fisico: 0.8, luz: 1.4, veneno: 0, sombra: 0.6 }, abilities: ['Lamento do Afogado a até 3 casas'],
    hint: 'Quem se afogou no pântano e não descansou. Atira de longe e precisa enxergar o alvo; as árvores mortas cortam a mira. Luz a desfaz.',
    drops: [{ item: 'lodo_corrompido', chance: 0.3 }, { item: 'anel_peconha', chance: 0.03 }],
  },
  {
    id: 'lagarto_brejo', name: 'Lagarto do Brejo', level: 35, zone: 'pantano', sprite: 'm_lagarto_brejo', role: 'investida', behavior: 'charger', attack: 'mordida_brejo',
    res: { veneno: 0.3, fogo: 1.3 }, abilities: ['Investida: marca uma linha e corre por ela no turno seguinte'],
    hint: 'Afunda na lama e mostra só os olhos antes da corrida. Saia da linha marcada.',
    drops: [{ item: 'escama_brejo', chance: 0.4 }, { item: 'botas_palafita', chance: 0.04 }],
  },
  {
    id: 'mandragora', name: 'Mandrágora', level: 36, zone: 'pantano', sprite: 'm_mandragora', role: 'suporte', behavior: 'support', attack: 'grito_raiz', spells: ['seiva'],
    res: { veneno: 0, fogo: 1.4 }, abilities: ['Seiva: fecha as feridas de um aliado', 'Grito da Raiz de até 3 casas'],
    hint: 'Uma raiz que grita e cura os outros com seiva. Derrube a mandrágora primeiro; fogo resolve rápido.',
    drops: [{ item: 'raiz_mandragora', chance: 0.25 }, { item: 'manto_brejo', chance: 0.05 }],
  },
  {
    id: 'xama_podridao', name: 'Xamã da Podridão', level: 36, zone: 'pantano', sprite: 'm_xama_podridao', role: 'conjurador', behavior: 'caster', attack: 'praga',
    res: { veneno: 0.3, luz: 1.3, sombra: 0.7 }, abilities: ['Praga de até 4 casas: envenena', 'Mantém distância'],
    hint: 'Carrega um crânio aceso de veneno e lança pragas de longe. Foge de quem chega perto: avance por trás das árvores.',
    drops: [{ item: 'seiva_podre', chance: 0.4 }, { item: 'manto_brejo', chance: 0.04 }],
  },
  {
    id: 'tronco_afogado', name: 'Tronco Afogado', level: 36, zone: 'pantano', sprite: 'm_tronco_afogado', role: 'elite', behavior: 'melee', attack: 'galhada', elite: true,
    res: { veneno: 0, fogo: 1.4, fisico: 0.85 }, abilities: ['Elite', 'Galhada'],
    hint: 'Elite do mangue: uma árvore que apodreceu de pé e saiu andando. Fogo pega fácil na madeira morta.',
    drops: [{ item: 'raiz_mandragora', chance: 1 }, { item: 'gibao_escamas', chance: 0.3 }],
  },
  {
    id: 'bruto_charco', name: 'Bruto do Charco', level: 37, zone: 'pantano', sprite: 'm_bruto_charco', role: 'bruto', behavior: 'melee', attack: 'clava_podre',
    res: { veneno: 0.3, fogo: 1.3, sombra: 0.8 }, abilities: ['Clava podre', 'Couro grosso de lama seca'],
    hint: 'Um orc que bebeu da água errada. Bate forte e devagar: não deixe que ele te encurrale na beira da água.',
    drops: [{ item: 'lodo_corrompido', chance: 0.4 }, { item: 'gibao_escamas', chance: 0.04 }],
  },
  {
    id: 'bolha_lodo', name: 'Bolha de Lodo', level: 38, zone: 'pantano', sprite: 'm_bolha_lodo', role: 'lacaio', behavior: 'melee', attack: 'toque_lodo',
    res: { veneno: 0, fogo: 1.3 }, abilities: ['Sobe da água quando a Hidra ou o Sacerdote chamam'],
    hint: 'Um pedaço do pântano que ganhou vontade. Cai rápido, mas outra bolha sobe enquanto quem chamou estiver de pé.',
    drops: [{ item: 'lodo_corrompido', chance: 0.15 }],
  },
  {
    id: 'sacerdote_corrupcao', name: 'Sacerdote da Corrupção', level: 38, zone: 'pantano', sprite: 'm_sacerdote_corrupcao', role: 'elite', behavior: 'summoner', attack: 'pulso_corrupto', summon: 'bolha_lodo', elite: true,
    res: { veneno: 0.3, luz: 1.3, sombra: 0.6 }, abilities: ['Elite', 'Faz subir uma bolha de lodo a cada 3 turnos (até 2)'],
    hint: 'Reza para o que mora no fundo do pântano: enquanto estiver de pé, bolhas sobem da água. Vá direto nele.',
    drops: [{ item: 'raiz_mandragora', chance: 1, qty: 2 }, { item: 'anel_peconha', chance: 0.25 }],
  },
  {
    id: 'hidra_podre', name: 'Hidra Podre', level: 40, zone: 'pantano', sprite: 'm_hidra_podre', role: 'chefe', behavior: 'bile', attack: 'mordida_hidra', summon: 'bolha_lodo', boss: true,
    res: { veneno: 0, fogo: 1.3, gelo: 0.85, fisico: 0.9 }, abilities: ['Golfada Corrosiva: marca uma faixa de 3 casas de largura e 5 de comprimento saindo dela na direção de um herói e golfa no turno seguinte; quem fica leva dano e veneno; árvores mortas e totens barram a golfada', 'Faz subir bolhas de lodo a cada 4 turnos (duas quando há mais de um herói)'],
    hint: 'Antes de golfar, a Hidra abre a bocarra e uma faixa à frente dela fica marcada de vermelho: saia pelo lado ou se esconda atrás de uma árvore morta. Fogo queima a carne podre.',
    drops: [{ item: 'glandula_hidra', chance: 1 }, { item: 'amuleto_hidra', chance: 0.3 }, { item: 'lodo_corrompido', chance: 1, qty: 3 }],
  },
  // ---------------------------------------------------------------- Montanhas do Inverno Eterno (41–50)
  {
    id: 'lobo_nevasca', name: 'Lobo da Nevasca', level: 41, zone: 'inverno', sprite: 'm_lobo_nevasca', role: 'agil', behavior: 'flank', attack: 'presa_gelida',
    res: { gelo: 0.5, fogo: 1.25 }, abilities: ['Caça em matilha: cerca pelos lados'],
    hint: 'Vem em dupla pela neve e fecha os lados de quem anda sozinho. Fique de costas para uma rocha.',
    drops: [{ item: 'pele_nevasca', chance: 0.35 }],
  },
  {
    id: 'gargula_geleira', name: 'Gárgula da Geleira', level: 41, zone: 'inverno', sprite: 'm_gargula_geleira', role: 'agil', behavior: 'flyer', attack: 'garra_gelo', fly: true,
    res: { fisico: 0.85, gelo: 0.4, raio: 1.3 }, abilities: ['Voa por cima dos precipícios e das rochas', 'Mergulha em quem conjura'],
    hint: 'Pedra que aprendeu a voar com o vento da montanha. As pontes não a seguram; raios rachem a pedra gelada.',
    drops: [{ item: 'lasca_glacial', chance: 0.2 }],
  },
  {
    id: 'sentinela_congelada', name: 'Sentinela Congelada', level: 42, zone: 'inverno', sprite: 'm_sentinela_congelada', role: 'tanque', behavior: 'defensive', attack: 'escudada_gelo',
    res: { gelo: 0.4, luz: 1.3, sombra: 0.6, fisico: 0.75 }, abilities: ['Protege: aliado colado nela sofre metade do dano'],
    hint: 'Um soldado do fortim que nunca saiu do posto, nem depois de morrer congelado. Gruda em quem atira ou conjura. Luz o derrete por dentro.',
    drops: [{ item: 'gelo_eterno', chance: 0.4 }, { item: 'gibao_pele', chance: 0.05 }],
  },
  {
    id: 'alce_montanha', name: 'Alce da Montanha', level: 43, zone: 'inverno', sprite: 'm_alce_montanha', role: 'investida', behavior: 'charger', attack: 'cornada',
    res: { gelo: 0.6, fogo: 1.2 }, abilities: ['Investida: marca uma linha e corre por ela no turno seguinte'],
    hint: 'Abaixa a galhada e bate a pata na neve antes de correr. Saia da linha marcada.',
    drops: [{ item: 'pele_nevasca', chance: 0.4 }, { item: 'botas_crampom', chance: 0.04 }],
  },
  {
    id: 'kobold_geada', name: 'Kobold da Geada', level: 43, zone: 'inverno', sprite: 'm_kobold_geada', role: 'atirador', behavior: 'ranged', attack: 'estilhaco_gelo',
    res: { gelo: 0.5, fogo: 1.3 }, abilities: ['Estilhaço de Gelo a até 3 casas'],
    hint: 'Atira lascas de gelo de trás das rochas e precisa enxergar o alvo: pinheiros e pilares de gelo cortam a mira.',
    drops: [{ item: 'lasca_glacial', chance: 0.35 }, { item: 'anel_geada', chance: 0.03 }],
  },
  {
    id: 'elemental_nevasca', name: 'Elemental da Nevasca', level: 44, zone: 'inverno', sprite: 'm_elemental_nevasca', role: 'bruto', behavior: 'web', attack: 'sopro_gelido',
    res: { gelo: 0, fogo: 1.4, fisico: 0.85 }, abilities: ['Sopro Gélido a até 2 casas: tira 2 de movimento por 1 turno'],
    hint: 'Um redemoinho de neve com vontade própria. O sopro enregela as pernas: não pare a duas casas dele. Fogo o desfaz.',
    drops: [{ item: 'gelo_eterno', chance: 0.4 }, { item: 'coracao_nevasca', chance: 0.06 }],
  },
  {
    id: 'tigre_neves', name: 'Tigre das Neves', level: 45, zone: 'inverno', sprite: 'm_tigre_neves', role: 'agil', behavior: 'melee', attack: 'bote',
    res: { gelo: 0.6, fogo: 1.2 }, abilities: ['Bote: salta no mais perto e morde'],
    hint: 'Branco na neve até o último passo. Rápido e forte, mas sem couro grosso: derrube-o antes que ele escolha o alvo.',
    drops: [{ item: 'pele_nevasca', chance: 0.45 }, { item: 'gibao_pele', chance: 0.04 }],
  },
  {
    id: 'xama_geada', name: 'Xamã da Geada', level: 46, zone: 'inverno', sprite: 'm_xama_geada', role: 'suporte', behavior: 'support', attack: 'granizo', spells: ['brisa_fria'],
    res: { gelo: 0.4, fogo: 1.3, luz: 1.2 }, abilities: ['Brisa Fria: fecha as feridas de um aliado', 'Granizo de até 3 casas'],
    hint: 'Um goblin velho que fala com o vento. Fecha as feridas dos outros com uma brisa gelada: derrube o xamã primeiro.',
    drops: [{ item: 'coracao_nevasca', chance: 0.2 }, { item: 'manto_aurora', chance: 0.05 }],
  },
  {
    id: 'serpe_glacial', name: 'Serpe Glacial', level: 46, zone: 'inverno', sprite: 'm_serpe_glacial', role: 'conjurador', behavior: 'caster', attack: 'rajada_gelo', fly: true,
    res: { gelo: 0, fogo: 1.4, raio: 1.2 }, abilities: ['Rajada de Gelo de até 4 casas', 'Voa por cima dos precipícios', 'Mantém distância'],
    hint: 'Uma cria de wyrm, comprida e leve. Cospe rajadas de longe e foge de quem chega perto, voando por cima do vazio. Fogo derrete as asas.',
    drops: [{ item: 'lasca_glacial', chance: 0.4 }, { item: 'manto_aurora', chance: 0.04 }],
  },
  {
    id: 'golem_gelo', name: 'Golem de Gelo', level: 46, zone: 'inverno', sprite: 'm_golem_gelo', role: 'elite', behavior: 'melee', attack: 'punho_glacial', elite: true,
    res: { gelo: 0, fogo: 1.4, fisico: 0.8, raio: 1.2 }, abilities: ['Elite', 'Punho Glacial'],
    hint: 'Elite do fortim: um bloco de gelo eterno que alguém ensinou a andar. Fogo o derrete rápido; espada pouco faz.',
    drops: [{ item: 'coracao_nevasca', chance: 1 }, { item: 'gibao_pele', chance: 0.3 }],
  },
  {
    id: 'yeti', name: 'Yeti', level: 47, zone: 'inverno', sprite: 'm_yeti', role: 'bruto', behavior: 'melee', attack: 'punho_yeti',
    res: { gelo: 0.3, fogo: 1.3, fisico: 0.9 }, abilities: ['Punho pesado', 'Pelo grosso'],
    hint: 'Desce do pico quando ouve briga. Bate forte e devagar: não deixe que ele te encurrale na beira do precipício.',
    drops: [{ item: 'pele_nevasca', chance: 0.5 }, { item: 'gibao_pele', chance: 0.04 }],
  },
  {
    id: 'gelo_vivo', name: 'Gelo Vivo', level: 48, zone: 'inverno', sprite: 'm_gelo_vivo', role: 'lacaio', behavior: 'melee', attack: 'toque_gelo',
    res: { gelo: 0, fogo: 1.4 }, abilities: ['Brota da neve quando o Wyrm ou o Arauto chamam'],
    hint: 'Neve que ganhou forma. Cai rápido, mas outra brota enquanto quem chamou estiver de pé.',
    drops: [{ item: 'gelo_eterno', chance: 0.15 }],
  },
  {
    id: 'arauto_inverno', name: 'Arauto do Inverno', level: 48, zone: 'inverno', sprite: 'm_arauto_inverno', role: 'elite', behavior: 'summoner', attack: 'lanca_inverno', summon: 'gelo_vivo', elite: true,
    res: { gelo: 0.3, luz: 1.3, sombra: 0.6 }, abilities: ['Elite', 'Faz brotar gelo vivo a cada 3 turnos (até 2)'],
    hint: 'Um cavaleiro que jurou servir ao Wyrm. Enquanto estiver de pé, o gelo vivo brota da neve em volta dele. Vá direto nele.',
    drops: [{ item: 'coracao_nevasca', chance: 1, qty: 2 }, { item: 'anel_geada', chance: 0.25 }],
  },
  {
    id: 'wyrm_gelo', name: 'Wyrm de Gelo', level: 50, zone: 'inverno', sprite: 'm_wyrm_gelo', role: 'chefe', behavior: 'frost', attack: 'mordida_wyrm', summon: 'gelo_vivo', boss: true,
    res: { gelo: 0, fogo: 1.3, raio: 1.1 }, abilities: ['Nevasca: bate as asas e marca um anel de 2 a 3 casas em volta dele; no turno seguinte a nevasca acerta quem ficou no anel com dano e enregela (tira 2 de movimento); pinheiros e pilares de gelo abrigam', 'Faz brotar gelo vivo a cada 4 turnos (duas quando há mais de um herói)'],
    hint: 'Quando o Wyrm abre as asas, um anel em volta dele fica marcado de vermelho: cole nele, fique longe ou se esconda atrás de um pinheiro ou de um pilar de gelo. Fogo derrete as escamas.',
    drops: [{ item: 'escama_wyrm', chance: 1 }, { item: 'amuleto_wyrm', chance: 0.3 }, { item: 'gelo_eterno', chance: 1, qty: 3 }],
  },
  // ---------------------------------------------------------------- Deserto dos Reis Perdidos (51–60)
  {
    id: 'chacal_areia', name: 'Chacal da Areia', level: 51, zone: 'deserto', sprite: 'm_chacal_areia', role: 'agil', behavior: 'flank', attack: 'mordida_chacal',
    res: { fogo: 0.6, gelo: 1.25 }, abilities: ['Caça em matilha: cerca pelos lados'],
    hint: 'Some atrás das dunas e aparece pelos dois lados de quem anda sozinho. Fique de costas para uma rocha ou uma palmeira.',
    drops: [{ item: 'areia_real', chance: 0.35 }],
  },
  {
    id: 'guardiao_alado', name: 'Guardião Alado', level: 51, zone: 'deserto', sprite: 'm_guardiao_alado', role: 'agil', behavior: 'flyer', attack: 'garra_dourada', fly: true,
    res: { fogo: 0.6, raio: 1.3, luz: 0.8 }, abilities: ['Voa por cima das dunas, da água e da areia movediça', 'Mergulha em quem conjura'],
    hint: 'Uma estátua dourada que ganhou asas para vigiar as tumbas. Vem direto em quem conjura; raios derrubam o ouro do céu.',
    drops: [{ item: 'areia_real', chance: 0.3 }, { item: 'escaravelho_ouro', chance: 0.03 }],
  },
  {
    id: 'mumia', name: 'Múmia', level: 52, zone: 'deserto', sprite: 'm_mumia', role: 'bruto', behavior: 'web', attack: 'faixas_mumia',
    res: { fogo: 1.4, luz: 1.3, sombra: 0.5, veneno: 0.3 }, abilities: ['Faixas da Múmia a até 2 casas: tira 2 de movimento por 1 turno'],
    hint: 'Arremessa as próprias faixas para prender as pernas de quem passa. As faixas secas pegam fogo fácil.',
    drops: [{ item: 'linho_funerario', chance: 0.4 }, { item: 'couraca_bronze', chance: 0.04 }],
  },
  {
    id: 'sentinela_anubio', name: 'Sentinela Anúbio', level: 52, zone: 'deserto', sprite: 'm_sentinela_anubio', role: 'tanque', behavior: 'defensive', attack: 'golpe_khopesh',
    res: { fisico: 0.75, fogo: 0.6, sombra: 0.7, gelo: 1.25 }, abilities: ['Protege: aliado colado nele sofre metade do dano'],
    hint: 'Guarda de cabeça de chacal com escudo de bronze. Gruda em quem atira ou conjura e divide os golpes com ele. Gelo racha o bronze aquecido.',
    drops: [{ item: 'areia_real', chance: 0.4 }, { item: 'sandalias_duna', chance: 0.04 }],
  },
  {
    id: 'escorpiao_gigante', name: 'Escorpião Gigante', level: 53, zone: 'deserto', sprite: 'm_escorpiao_gigante', role: 'bruto', behavior: 'melee', attack: 'ferroada',
    res: { fisico: 0.85, veneno: 0, fogo: 0.7, gelo: 1.3 }, abilities: ['Ferroada: dano e veneno por 3 turnos'],
    hint: 'Carapaça dura e ferrão que envenena. Não fique trocando golpes com ele sem cura; o frio deixa a carapaça quebradiça.',
    drops: [{ item: 'ferrao_escorpiao', chance: 0.4 }],
  },
  {
    id: 'lanceiro_duna', name: 'Lanceiro das Dunas', level: 53, zone: 'deserto', sprite: 'm_lanceiro_duna', role: 'atirador', behavior: 'ranged', attack: 'dardo_duna',
    res: { fogo: 0.7, gelo: 1.2 }, abilities: ['Arremessa dardos a até 3 casas', 'Foge de quem chega perto'],
    hint: 'Saqueador de tumbas que atira de longe, de trás das rochas e dos sarcófagos. Corte o caminho e encoste nele.',
    drops: [{ item: 'ferrao_escorpiao', chance: 0.2 }, { item: 'anel_escaravelho', chance: 0.03 }],
  },
  {
    id: 'minotauro_tumba', name: 'Minotauro da Tumba', level: 54, zone: 'deserto', sprite: 'm_minotauro_tumba', role: 'investida', behavior: 'charger', attack: 'chifrada_tumba',
    res: { fisico: 0.9, fogo: 0.8, gelo: 1.2 }, abilities: ['Investida: marca uma linha e corre por ela no turno seguinte'],
    hint: 'Guardião das galerias. Raspa o chão e abaixa os chifres antes de correr. Saia da linha marcada.',
    drops: [{ item: 'areia_real', chance: 0.4 }, { item: 'linho_funerario', chance: 0.2 }],
  },
  {
    id: 'elemental_areia', name: 'Elemental de Areia', level: 55, zone: 'deserto', sprite: 'm_elemental_areia', role: 'bruto', behavior: 'melee', attack: 'punho_areia',
    res: { fisico: 0.9, fogo: 0.3, veneno: 0, gelo: 1.4 }, abilities: ['Punho de Areia', 'Parte dos golpes físicos atravessa a areia solta'],
    hint: 'Um redemoinho de areia dourada com punhos. Parte de cada golpe de espada ou flecha passa pela areia; gelo endurece e quebra.',
    drops: [{ item: 'areia_real', chance: 0.5 }],
  },
  {
    id: 'embalsamador', name: 'Embalsamador', level: 56, zone: 'deserto', sprite: 'm_embalsamador', role: 'suporte', behavior: 'support', attack: 'areia_quente', spells: ['unguento'],
    res: { sombra: 0.6, luz: 1.3, gelo: 1.2 }, abilities: ['Unguento: fecha as feridas de um aliado', 'Areia Quente de até 3 casas'],
    hint: 'Sacerdote que prepara os mortos para o Faraó. Cura quem sangra e foge de quem chega perto. Derrube-o primeiro.',
    drops: [{ item: 'linho_funerario', chance: 0.4 }, { item: 'manto_sol', chance: 0.04 }],
  },
  {
    id: 'alma_real', name: 'Alma Real', level: 56, zone: 'deserto', sprite: 'm_alma_real', role: 'conjurador', behavior: 'caster', attack: 'maldicao_real', fly: true,
    res: { fisico: 0.6, sombra: 0.3, luz: 1.5, fogo: 1.2 }, abilities: ['Maldição Real de até 4 casas', 'Atravessa sarcófagos e areia movediça', 'Mantém distância'],
    hint: 'O espírito de um nobre enterrado vivo. Amaldiçoa de longe e flutua sobre tudo. Luz o desfaz.',
    drops: [{ item: 'linho_funerario', chance: 0.3 }, { item: 'escaravelho_ouro', chance: 0.05 }],
  },
  {
    id: 'golem_arenito', name: 'Golem de Arenito', level: 56, zone: 'deserto', sprite: 'm_golem_arenito', role: 'elite', behavior: 'melee', attack: 'punho_arenito', elite: true,
    res: { fisico: 0.75, fogo: 0.4, veneno: 0, gelo: 1.3, raio: 1.2 }, abilities: ['Elite', 'Punho de Arenito'],
    hint: 'Um monte de pedras do oásis que se levanta quando a sentinela cai no sono. Bate devagar e muito forte.',
    drops: [{ item: 'escaravelho_ouro', chance: 1 }, { item: 'couraca_bronze', chance: 0.2 }],
  },
  {
    id: 'areia_viva', name: 'Areia Viva', level: 58, zone: 'deserto', sprite: 'm_areia_viva', role: 'lacaio', behavior: 'melee', attack: 'toque_areia',
    res: { fogo: 0.3, gelo: 1.4 }, abilities: ['Sobe do chão quando o Faraó ou a Rainha chamam'],
    hint: 'Areia quente que ganhou forma. Cai rápido, mas outra sobe enquanto quem chamou estiver de pé.',
    drops: [{ item: 'areia_real', chance: 0.15 }],
  },
  {
    id: 'rainha_areias', name: 'Rainha das Areias', level: 58, zone: 'deserto', sprite: 'm_rainha_areias', role: 'elite', behavior: 'summoner', attack: 'chicote_areia', summon: 'areia_viva', elite: true,
    res: { sombra: 0.4, luz: 1.3, fogo: 0.6 }, abilities: ['Elite', 'Faz subir areia viva a cada 3 turnos (até 2)'],
    hint: 'A rainha que dividiu o túmulo com o Faraó. Enquanto estiver de pé, a areia em volta dela ganha vida. Vá direto nela.',
    drops: [{ item: 'escaravelho_ouro', chance: 1, qty: 2 }, { item: 'anel_escaravelho', chance: 0.25 }],
  },
  {
    id: 'farao_sem_nome', name: 'Faraó Sem Nome', level: 60, zone: 'deserto', sprite: 'm_farao_sem_nome', role: 'chefe', behavior: 'sun', attack: 'golpe_cetro', summon: 'areia_viva', boss: true,
    res: { sombra: 0.2, fogo: 0.6, luz: 1.3, gelo: 1.2 }, abilities: ['Julgamento Solar: ergue o cetro e marca as quatro diagonais a partir dele, até 4 casas; no turno seguinte o sol negro acerta quem ficou nelas e o Faraó recupera metade do dano como vida; obeliscos e paredes barram o raio', 'Faz subir areia viva a cada 4 turnos (duas quando há mais de um herói)'],
    hint: 'Quando o Faraó ergue o cetro, as diagonais saindo dele ficam marcadas de vermelho: saia delas andando em linha reta ou se esconda atrás de um obelisco. Cada golpe do sol negro o cura, e luz queima o que sobrou dele.',
    drops: [{ item: 'selo_farao', chance: 1 }, { item: 'ankh_farao', chance: 0.3 }, { item: 'areia_real', chance: 1, qty: 3 }],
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
