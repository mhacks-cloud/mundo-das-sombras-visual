// Dados de demonstração próprios, inspirados em github.com/mhacks-cloud/mundo-das-sombras
// (classes, "Tempestade Arcana", itens por espaço). Nada aqui lê saves reais.
// O quadro de caças, os encontros, a oficina e as recompensas leem TODOS destas mesmas tabelas.
import type { MapId, BuiltinMapId } from './maps.ts'
import { catalogEnemies, ZONE_BY_ID, type Role, type ZoneId } from './catalog.ts'

export type SpellId =
  | 'dardo' | 'tempestade' | 'barreira' | 'lanca_gelo'
  | 'espadada' | 'erguer_escudo' | 'provocar'
  | 'disparo' | 'tiro_perfurante' | 'passo_agil'
  | 'luz' | 'cura' | 'selo'
  | 'punhalada' | 'passo_sombrio' | 'marca_sombria'
  | 'toque_espectral' | 'erguer_servo' | 'maldicao' | 'garra_ossea'
  | 'meteoro' | 'flecha_venenosa'
  | 'alavanca' | 'escudo_lia'
  | 'golpe' | 'corte' | 'mordida' | 'teia' | 'teia_mae' | 'rasante' | 'pancada' | 'flecha' | 'escudada' | 'eclipse'
  | 'jato_escoria' | 'badalo' | 'fagulha'
  | 'gosma' | 'gosma_rei' | 'ferrao' | 'cuspe' | 'esporo_toxico' | 'esporos' | 'garra_raiz' | 'espinhos' | 'raio_breu' | 'chifrada' | 'cutelo' | 'raizada'
  | 'mordida_putrida' | 'lamina_osso' | 'dilacerar' | 'sangria' | 'toque_frio' | 'lanca_osso' | 'chama_funebre' | 'prece_sombria' | 'lamento' | 'garra_pedra' | 'estocada' | 'punho_lapide'
  | 'picareta' | 'guincho' | 'ferrao_cristal' | 'rolada' | 'estilhacos' | 'funda' | 'mordida_cristal' | 'raio_prisma' | 'faisca_veu' | 'lapidar'
  | 'punho_safira' | 'picareta_pesada' | 'toque_geodo' | 'pulso_cristal' | 'punho_quartzo'
  | 'adaga_lodo' | 'bicada' | 'cuspe_acido' | 'casco' | 'espinhos_podres' | 'lamento_afogado' | 'mordida_brejo' | 'grito_raiz' | 'seiva'
  | 'praga' | 'galhada' | 'clava_podre' | 'toque_lodo' | 'pulso_corrupto' | 'mordida_hidra'
  | 'presa_gelida' | 'garra_gelo' | 'escudada_gelo' | 'cornada' | 'estilhaco_gelo' | 'sopro_gelido' | 'bote' | 'granizo' | 'rajada_gelo'
  | 'punho_glacial' | 'punho_yeti' | 'toque_gelo' | 'lanca_inverno' | 'mordida_wyrm' | 'brisa_fria'
  | 'mordida_chacal' | 'garra_dourada' | 'faixas_mumia' | 'golpe_khopesh' | 'ferroada' | 'dardo_duna' | 'chifrada_tumba' | 'punho_areia'
  | 'areia_quente' | 'unguento' | 'maldicao_real' | 'punho_arenito' | 'toque_areia' | 'chicote_areia' | 'golpe_cetro'
export type Effect = 'damage' | 'shield' | 'freeze' | 'web' | 'heal' | 'taunt' | 'dash' | 'seal' | 'lever' | 'shadowstep' | 'mark' | 'summon' | 'curse'
// elemento de cada golpe: decide a cor do efeito, as resistências e as fraquezas das criaturas
export type Element = 'fisico' | 'arcano' | 'fogo' | 'gelo' | 'raio' | 'luz' | 'sombra' | 'veneno' | 'espectral'
export const ELEMENT_NAMES: Record<Element, string> = { fisico: 'Físico', arcano: 'Arcano', fogo: 'Fogo', gelo: 'Gelo', raio: 'Raio', luz: 'Luz', sombra: 'Sombra', veneno: 'Veneno', espectral: 'Espectral' }

export interface SpellDef {
  id: SpellId
  name: string
  icon: string
  cost: number
  range: number
  area: number // raio da área; 0 = alvo único
  shape?: 'cross' | 'square' | 'line' // cruz (Manhattan, padrão), quadrado, ou linha reta a partir do herói
  target: 'enemy' | 'cell' | 'ally' | 'self'
  effect: Effect
  power: number // multiplicador do ataque
  flat: number
  pot?: number // quanto da Potência (Espírito) entra em cura e escudo
  turns?: number // duração de escudo, provocação ou selo
  melee?: boolean
  basic?: boolean
  free?: boolean // não gasta a ação do turno (Passo Ágil): uma vez por turno
  web?: number // turnos de teia aplicados
  element?: Element // padrão: físico
  drain?: number // fração do dano causado que volta como vida (Toque Espectral)
  poison?: number // turnos de veneno aplicados
  verb: string
  desc: string
}

export const SPELLS: Record<SpellId, SpellDef> = {
  // Mago
  dardo: { id: 'dardo', name: 'Dardo Arcano', icon: 'icon_dardo', cost: 0, range: 4, area: 0, target: 'enemy', effect: 'damage', power: 0.6, flat: 0, basic: true, element: 'arcano', verb: 'Atacar', desc: 'Ataque básico à distância. Não gasta mana.' },
  tempestade: { id: 'tempestade', name: 'Tempestade Arcana', icon: 'icon_tempestade', cost: 12, range: 6, area: 1, target: 'cell', effect: 'damage', power: 1, flat: 4, element: 'raio', verb: 'Conjurar', desc: 'Raios caem numa cruz de 5 casas. Atinge só inimigos.' },
  barreira: { id: 'barreira', name: 'Barreira Arcana', icon: 'icon_barreira', cost: 8, range: 3, area: 0, target: 'ally', effect: 'shield', power: 0, flat: 12, pot: 1, turns: 2, element: 'arcano', verb: 'Conjurar', desc: 'Escudo em você ou num aliado: absorve 12 de dano por 2 turnos.' },
  lanca_gelo: { id: 'lanca_gelo', name: 'Lança de Gelo', icon: 'icon_lanca_gelo', cost: 10, range: 5, area: 0, target: 'enemy', effect: 'freeze', power: 0.9, flat: 0, element: 'gelo', verb: 'Conjurar', desc: 'Fere e congela o alvo: ele perde o próximo turno.' },
  // Paladino
  espadada: { id: 'espadada', name: 'Golpe de Espada', icon: 'icon_espadada', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 1, melee: true, basic: true, verb: 'Atacar', desc: 'Ataque básico corpo a corpo. Não gasta fé.' },
  erguer_escudo: { id: 'erguer_escudo', name: 'Erguer Escudo', icon: 'icon_erguer_escudo', cost: 6, range: 0, area: 0, target: 'self', effect: 'shield', power: 0.8, flat: 8, pot: 2, turns: 2, verb: 'Proteger', desc: 'O cavaleiro ergue o escudo: absorve 8 + 80% do Ataque + 2×Potência de dano por 2 turnos.' },
  provocar: { id: 'provocar', name: 'Provocar', icon: 'icon_provocar', cost: 5, range: 0, area: 2, target: 'self', effect: 'taunt', power: 0, flat: 0, turns: 2, verb: 'Provocar', desc: 'Inimigos a até 2 casas atacam só o cavaleiro por 2 turnos. Chefe preparando um golpe resiste.' },
  // Arqueiro
  disparo: { id: 'disparo', name: 'Disparo', icon: 'icon_disparo', cost: 0, range: 5, area: 0, target: 'enemy', effect: 'damage', power: 0.9, flat: 0, basic: true, verb: 'Disparar', desc: 'Flecha à distância; precisa de linha de visão. Não gasta fôlego.' },
  tiro_perfurante: { id: 'tiro_perfurante', name: 'Tiro Perfurante', icon: 'icon_tiro_perfurante', cost: 8, range: 5, area: 0, shape: 'line', target: 'cell', effect: 'damage', power: 1, flat: 2, verb: 'Disparar', desc: 'Atravessa uma fila reta de inimigos até um pilar. Cada inimigo depois do primeiro sofre 25% menos.' },
  passo_agil: { id: 'passo_agil', name: 'Passo Ágil', icon: 'icon_passo_agil', cost: 4, range: 2, area: 0, target: 'cell', effect: 'dash', power: 0, flat: 0, free: true, verb: 'Saltar', desc: 'Salta até 2 casas, mesmo depois de atacar, sem perder a ação. Uma vez por turno.' },
  // Clérigo
  luz: { id: 'luz', name: 'Raio de Luz', icon: 'icon_luz', cost: 0, range: 3, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, basic: true, element: 'luz', verb: 'Atacar', desc: 'Ataque básico de luz a até 3 casas. Mais forte de dentro do Selo.' },
  cura: { id: 'cura', name: 'Cura', icon: 'icon_cura', cost: 8, range: 3, area: 0, target: 'ally', effect: 'heal', power: 0.6, flat: 8, pot: 2, element: 'luz', verb: 'Curar', desc: 'Recupera vida de você ou de um aliado a até 3 casas.' },
  selo: { id: 'selo', name: 'Selo de Vigília', icon: 'icon_selo', cost: 8, range: 3, area: 1, target: 'cell', effect: 'seal', power: 0, flat: 3, turns: 3, element: 'luz', verb: 'Consagrar', desc: 'Consagra uma cruz de casas por 3 rodadas: aliados nela sofrem 30% menos dano e recuperam vida no turno; seu Raio de Luz ganha +2 lá dentro.' },
  // Assassino
  punhalada: { id: 'punhalada', name: 'Punhalada', icon: 'icon_punhalada', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 1, melee: true, basic: true, element: 'fisico', verb: 'Apunhalar', desc: 'Golpe corpo a corpo. Crítico (+50%) em alvo marcado ou com um aliado seu do outro lado. Não gasta energia.' },
  passo_sombrio: { id: 'passo_sombrio', name: 'Passo Sombrio', icon: 'icon_passo_sombrio', cost: 6, range: 4, area: 0, target: 'enemy', effect: 'shadowstep', power: 0, flat: 0, free: true, element: 'sombra', verb: 'Sumir', desc: 'Some nas sombras e reaparece colado num inimigo a até 4 casas, de preferência pelas costas. Ganha Evasão: esquiva do próximo golpe. Não gasta a ação; uma vez por turno.' },
  marca_sombria: { id: 'marca_sombria', name: 'Marca Sombria', icon: 'icon_marca_sombria', cost: 5, range: 4, area: 0, target: 'enemy', effect: 'mark', power: 0.5, flat: 0, turns: 2, element: 'sombra', verb: 'Marcar', desc: 'Lâmina arremessada: dano leve e marca o alvo por 2 turnos. Punhaladas em alvo marcado são sempre críticas.' },
  // Necromante
  toque_espectral: { id: 'toque_espectral', name: 'Toque Espectral', icon: 'icon_toque_espectral', cost: 0, range: 3, area: 0, target: 'enemy', effect: 'damage', power: 0.8, flat: 0, basic: true, drain: 0.3, element: 'espectral', verb: 'Drenar', desc: 'Mão espectral a até 3 casas: 30% do dano volta como vida. Não gasta essência.' },
  erguer_servo: { id: 'erguer_servo', name: 'Erguer Servo', icon: 'icon_erguer_servo', cost: 10, range: 2, area: 0, target: 'cell', effect: 'summon', power: 0, flat: 0, element: 'espectral', verb: 'Erguer', desc: 'Ergue um Servo de Ossos numa casa livre a até 2 casas. Ele luta sozinho logo depois do necromante. Um servo por vez.' },
  maldicao: { id: 'maldicao', name: 'Maldição', icon: 'icon_maldicao', cost: 9, range: 4, area: 1, target: 'cell', effect: 'curse', power: 0.4, flat: 0, turns: 2, element: 'sombra', verb: 'Amaldiçoar', desc: 'Cruz de 5 casas: dano leve e os inimigos amaldiçoados sofrem 25% a mais de todo dano por 2 turnos.' },
  garra_ossea: { id: 'garra_ossea', name: 'Garra Óssea', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, melee: true, basic: true, verb: 'Atacar', desc: '' },
  // magias aprendidas no Coração do Breu
  meteoro: { id: 'meteoro', name: 'Meteoro', icon: 'icon_meteoro', cost: 14, range: 5, area: 1, shape: 'square', target: 'cell', effect: 'damage', power: 1.1, flat: 5, element: 'fogo', verb: 'Conjurar', desc: 'Uma rocha em chamas cai num quadrado de 9 casas. Atinge só inimigos.' },
  flecha_venenosa: { id: 'flecha_venenosa', name: 'Flecha de Espinhos', icon: 'icon_flecha_venenosa', cost: 6, range: 5, area: 0, target: 'enemy', effect: 'damage', power: 0.8, flat: 0, poison: 3, element: 'veneno', verb: 'Disparar', desc: 'Flecha com espinhos do Breu: fere e envenena por 3 turnos (dano no início de cada turno do alvo).' },
  // ações de todos
  alavanca: { id: 'alavanca', name: 'Operar alavanca', icon: 'icon_alavanca', cost: 0, range: 1, area: 0, target: 'cell', effect: 'lever', power: 0, flat: 0, verb: 'Operar', desc: 'Abre uma faixa segura antes da descarga e expõe o chefe da Fundição. Gasta a ação.' },
  escudo_lia: { id: 'escudo_lia', name: 'Escudo da Lia', icon: 'icon_erguer_escudo', cost: 9, range: 1, area: 0, target: 'ally', effect: 'shield', power: 0, flat: 8, turns: 2, verb: 'Proteger', desc: '' },
  // ataques de aliados e criaturas
  golpe: { id: 'golpe', name: 'Golpe de Espada', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, melee: true, basic: true, verb: 'Atacar', desc: '' },
  corte: { id: 'corte', name: 'Corte Enferrujado', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, melee: true, basic: true, verb: 'Atacar', desc: '' },
  mordida: { id: 'mordida', name: 'Mordida', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, melee: true, basic: true, verb: 'Atacar', desc: '' },
  teia: { id: 'teia', name: 'Fio de Teia', icon: 'icon_dardo', cost: 0, range: 3, area: 0, target: 'enemy', effect: 'web', power: 0.6, flat: 0, web: 2, basic: true, element: 'fisico', verb: 'Atacar', desc: '' },
  teia_mae: { id: 'teia_mae', name: 'Rede da Aranha-Mãe', icon: 'icon_dardo', cost: 0, range: 3, area: 1, target: 'cell', effect: 'web', power: 0.7, flat: 0, web: 2, verb: 'Atacar', desc: '' },
  rasante: { id: 'rasante', name: 'Rasante', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, melee: true, basic: true, verb: 'Atacar', desc: '' },
  pancada: { id: 'pancada', name: 'Pancada de Escória', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, melee: true, basic: true, verb: 'Atacar', desc: '' },
  flecha: { id: 'flecha', name: 'Flecha Espectral', icon: 'icon_dardo', cost: 0, range: 5, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, basic: true, element: 'espectral', verb: 'Atacar', desc: '' },
  escudada: { id: 'escudada', name: 'Escudada', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, melee: true, basic: true, verb: 'Atacar', desc: '' },
  eclipse: { id: 'eclipse', name: 'Lâmina do Eclipse', icon: 'icon_dardo', cost: 0, range: 4, area: 1, target: 'cell', effect: 'damage', power: 0.9, flat: 0, basic: true, element: 'sombra', verb: 'Atacar', desc: '' },
  jato_escoria: { id: 'jato_escoria', name: 'Jato de Escória', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, melee: true, basic: true, element: 'fogo', verb: 'Atacar', desc: '' },
  fagulha: { id: 'fagulha', name: 'Fagulha', icon: 'icon_dardo', cost: 0, range: 4, area: 0, target: 'enemy', effect: 'damage', power: 0.9, flat: 0, basic: true, element: 'fogo', verb: 'Atacar', desc: '' },
  // criaturas do Bosque do Breu (catálogo da fase 5)
  gosma: { id: 'gosma', name: 'Gosma', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', power: 1, flat: 0, basic: true, verb: 'Atacar', desc: '', melee: true, effect: 'web', web: 1, element: 'veneno' },
  gosma_rei: { id: 'gosma_rei', name: 'Gosma Real', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', flat: 0, basic: true, verb: 'Atacar', desc: '', melee: true, effect: 'web', web: 2, power: 1.1, element: 'veneno' },
  ferrao: { id: 'ferrao', name: 'Ferrão', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', melee: true, poison: 2, power: 0.85, element: 'veneno' },
  cuspe: { id: 'cuspe', name: 'Cuspe Venenoso', icon: 'icon_dardo', cost: 0, range: 3, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', poison: 2, power: 0.75, element: 'veneno' },
  esporo_toxico: { id: 'esporo_toxico', name: 'Esporo Tóxico', icon: 'icon_dardo', cost: 0, range: 2, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', poison: 1, power: 0.6, element: 'veneno' },
  garra_raiz: { id: 'garra_raiz', name: 'Garra de Raiz', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, basic: true, verb: 'Atacar', desc: '', melee: true, element: 'fisico' },
  espinhos: { id: 'espinhos', name: 'Espinhos', icon: 'icon_dardo', cost: 0, range: 2, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', power: 0.95, element: 'fisico' },
  raio_breu: { id: 'raio_breu', name: 'Raio Sombrio', icon: 'icon_dardo', cost: 0, range: 4, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', power: 1.05, element: 'sombra' },
  chifrada: { id: 'chifrada', name: 'Chifrada', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', melee: true, power: 1.05, element: 'fisico' },
  cutelo: { id: 'cutelo', name: 'Cutelo', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', melee: true, power: 1.1, element: 'fisico' },
  raizada: { id: 'raizada', name: 'Raizada', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, basic: true, verb: 'Atacar', desc: '', melee: true, element: 'fisico' },
  // Cemitério dos Esquecidos
  mordida_putrida: { id: 'mordida_putrida', name: 'Mordida Pútrida', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 0.9, flat: 0, basic: true, verb: 'Atacar', desc: '', melee: true, poison: 1, element: 'veneno' },
  lamina_osso: { id: 'lamina_osso', name: 'Lâmina de Osso', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 0.85, flat: 0, basic: true, verb: 'Atacar', desc: '', melee: true, element: 'fisico' },
  dilacerar: { id: 'dilacerar', name: 'Dilacerar', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1.0, flat: 0, basic: true, verb: 'Atacar', desc: '', melee: true, element: 'fisico' },
  sangria: { id: 'sangria', name: 'Sangria', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 0.8, flat: 0, basic: true, verb: 'Atacar', desc: '', melee: true, drain: 0.5, element: 'fisico' },
  toque_frio: { id: 'toque_frio', name: 'Toque Frio', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'web', web: 1, power: 0.85, flat: 0, basic: true, verb: 'Atacar', desc: '', melee: true, element: 'gelo' },
  lanca_osso: { id: 'lanca_osso', name: 'Lança de Osso', icon: 'icon_dardo', cost: 0, range: 4, area: 0, target: 'enemy', effect: 'damage', power: 0.95, flat: 0, basic: true, verb: 'Atacar', desc: '', element: 'sombra' },
  chama_funebre: { id: 'chama_funebre', name: 'Chama Fúnebre', icon: 'icon_dardo', cost: 0, range: 3, area: 0, target: 'enemy', effect: 'damage', power: 0.8, flat: 0, basic: true, verb: 'Atacar', desc: '', element: 'sombra' },
  lamento: { id: 'lamento', name: 'Lamento', icon: 'icon_dardo', cost: 0, range: 3, area: 0, target: 'enemy', effect: 'damage', power: 0.85, flat: 0, basic: true, verb: 'Atacar', desc: '', element: 'espectral' },
  garra_pedra: { id: 'garra_pedra', name: 'Garra de Pedra', icon: 'icon_dardo', cost: 0, range: 2, area: 0, target: 'enemy', effect: 'damage', power: 1.05, flat: 0, basic: true, verb: 'Atacar', desc: '', element: 'fisico' },
  estocada: { id: 'estocada', name: 'Estocada', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1.15, flat: 0, basic: true, verb: 'Atacar', desc: '', melee: true, element: 'fisico' },
  punho_lapide: { id: 'punho_lapide', name: 'Punho de Lápide', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 0.95, flat: 0, basic: true, verb: 'Atacar', desc: '', melee: true, element: 'fisico' },
  // Minas de Cristal
  picareta: { id: 'picareta', name: 'Picareta', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.9, melee: true, element: 'fisico' },
  guincho: { id: 'guincho', name: 'Guincho Ressonante', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.85, melee: true, element: 'raio' },
  ferrao_cristal: { id: 'ferrao_cristal', name: 'Ferrão de Cristal', icon: 'icon_dardo', cost: 0, range: 2, area: 0, target: 'enemy', effect: 'web', web: 1, power: 0.7, flat: 0, basic: true, verb: 'Atacar', desc: '', element: 'veneno' },
  rolada: { id: 'rolada', name: 'Rolada', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.85, melee: true, element: 'fisico' },
  estilhacos: { id: 'estilhacos', name: 'Estilhaços', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 2, power: 0.9, element: 'fisico' },
  funda: { id: 'funda', name: 'Funda', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 3, power: 0.85, element: 'fisico' },
  mordida_cristal: { id: 'mordida_cristal', name: 'Mordida de Cristal', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.9, melee: true, element: 'fisico' },
  raio_prisma: { id: 'raio_prisma', name: 'Raio Prismático', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 4, power: 0.95, element: 'arcano' },
  faisca_veu: { id: 'faisca_veu', name: 'Faísca do Véu', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 3, power: 0.8, element: 'arcano' },
  punho_safira: { id: 'punho_safira', name: 'Punho de Safira', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 1.0, melee: true, element: 'fisico' },
  picareta_pesada: { id: 'picareta_pesada', name: 'Picareta Pesada', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 1.05, melee: true, element: 'fisico' },
  toque_geodo: { id: 'toque_geodo', name: 'Toque de Geodo', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.8, melee: true, element: 'fisico' },
  pulso_cristal: { id: 'pulso_cristal', name: 'Pulso de Cristal', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 3, power: 0.85, element: 'arcano' },
  punho_quartzo: { id: 'punho_quartzo', name: 'Punho de Quartzo', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.95, melee: true, element: 'fisico' },
  // Pântano da Corrupção
  adaga_lodo: { id: 'adaga_lodo', name: 'Adaga de Lodo', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.75, melee: true, poison: 2, element: 'veneno' },
  bicada: { id: 'bicada', name: 'Bicada', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.85, melee: true, element: 'fisico' },
  cuspe_acido: { id: 'cuspe_acido', name: 'Cuspe Ácido', icon: 'icon_dardo', cost: 0, range: 2, area: 0, target: 'enemy', effect: 'web', web: 1, power: 0.6, flat: 0, basic: true, verb: 'Atacar', desc: '', element: 'veneno' },
  casco: { id: 'casco', name: 'Cascada', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.85, melee: true, element: 'fisico' },
  espinhos_podres: { id: 'espinhos_podres', name: 'Espinhos Podres', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 2, power: 0.8, poison: 1, element: 'veneno' },
  lamento_afogado: { id: 'lamento_afogado', name: 'Lamento do Afogado', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 3, power: 0.85, element: 'espectral' },
  mordida_brejo: { id: 'mordida_brejo', name: 'Mordida do Brejo', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.8, melee: true, element: 'fisico' },
  grito_raiz: { id: 'grito_raiz', name: 'Grito da Raiz', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 3, power: 0.75, element: 'arcano' },
  praga: { id: 'praga', name: 'Praga', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 4, power: 0.75, poison: 1, element: 'veneno' },
  galhada: { id: 'galhada', name: 'Galhada', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 1.0, melee: true, element: 'fisico' },
  clava_podre: { id: 'clava_podre', name: 'Clava Podre', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.95, melee: true, element: 'fisico' },
  toque_lodo: { id: 'toque_lodo', name: 'Toque de Lodo', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.8, melee: true, element: 'veneno' },
  pulso_corrupto: { id: 'pulso_corrupto', name: 'Pulso Corrupto', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 3, power: 0.85, element: 'sombra' },
  mordida_hidra: { id: 'mordida_hidra', name: 'Mordida da Hidra', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.95, melee: true, element: 'fisico' },
  // Deserto dos Reis Perdidos
  mordida_chacal: { id: 'mordida_chacal', name: 'Mordida do Chacal', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.7, melee: true, element: 'fisico' },
  garra_dourada: { id: 'garra_dourada', name: 'Garra Dourada', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.8, melee: true, element: 'fisico' },
  faixas_mumia: { id: 'faixas_mumia', name: 'Faixas da Múmia', icon: 'icon_dardo', cost: 0, range: 2, area: 0, target: 'enemy', effect: 'web', web: 1, power: 0.55, flat: 0, basic: true, verb: 'Atacar', desc: '', element: 'sombra' },
  golpe_khopesh: { id: 'golpe_khopesh', name: 'Golpe de Khopesh', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.7, melee: true, element: 'fisico' },
  ferroada: { id: 'ferroada', name: 'Ferroada', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.7, poison: 1, melee: true, element: 'veneno' },
  dardo_duna: { id: 'dardo_duna', name: 'Dardo das Dunas', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 3, power: 0.75, element: 'fisico' },
  chifrada_tumba: { id: 'chifrada_tumba', name: 'Chifrada', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.75, melee: true, element: 'fisico' },
  punho_areia: { id: 'punho_areia', name: 'Punho de Areia', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.75, melee: true, element: 'fisico' },
  areia_quente: { id: 'areia_quente', name: 'Areia Quente', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 3, power: 0.7, element: 'fogo' },
  unguento: { id: 'unguento', name: 'Unguento', icon: 'icon_cura', cost: 0, range: 3, area: 0, target: 'ally', effect: 'heal', power: 0.3, flat: 2, element: 'luz', verb: 'Curar', desc: '' },
  maldicao_real: { id: 'maldicao_real', name: 'Maldição Real', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 4, power: 0.62, element: 'sombra' },
  punho_arenito: { id: 'punho_arenito', name: 'Punho de Arenito', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.85, melee: true, element: 'fisico' },
  toque_areia: { id: 'toque_areia', name: 'Toque de Areia', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.55, melee: true, element: 'fogo' },
  chicote_areia: { id: 'chicote_areia', name: 'Chicote de Areia', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 2, power: 0.85, element: 'fogo' },
  golpe_cetro: { id: 'golpe_cetro', name: 'Golpe do Cetro', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.5, melee: true, element: 'sombra' },
  // Montanhas do Inverno Eterno
  presa_gelida: { id: 'presa_gelida', name: 'Presa Gélida', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.7, melee: true, element: 'gelo' },
  garra_gelo: { id: 'garra_gelo', name: 'Garra de Gelo', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.85, melee: true, element: 'gelo' },
  escudada_gelo: { id: 'escudada_gelo', name: 'Escudada Gélida', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.7, melee: true, element: 'fisico' },
  cornada: { id: 'cornada', name: 'Cornada', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.8, melee: true, element: 'fisico' },
  estilhaco_gelo: { id: 'estilhaco_gelo', name: 'Estilhaço de Gelo', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 3, power: 0.75, element: 'gelo' },
  sopro_gelido: { id: 'sopro_gelido', name: 'Sopro Gélido', icon: 'icon_dardo', cost: 0, range: 2, area: 0, target: 'enemy', effect: 'web', web: 1, power: 0.55, flat: 0, basic: true, verb: 'Atacar', desc: '', element: 'gelo' },
  bote: { id: 'bote', name: 'Bote', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.85, melee: true, element: 'fisico' },
  granizo: { id: 'granizo', name: 'Granizo', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 3, power: 0.75, element: 'gelo' },
  rajada_gelo: { id: 'rajada_gelo', name: 'Rajada de Gelo', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 4, power: 0.75, element: 'gelo' },
  punho_glacial: { id: 'punho_glacial', name: 'Punho Glacial', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 1.0, melee: true, element: 'gelo' },
  punho_yeti: { id: 'punho_yeti', name: 'Punho do Yeti', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.95, melee: true, element: 'fisico' },
  toque_gelo: { id: 'toque_gelo', name: 'Toque de Gelo', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.7, melee: true, element: 'gelo' },
  lanca_inverno: { id: 'lanca_inverno', name: 'Lança do Inverno', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 2, power: 0.85, element: 'gelo' },
  mordida_wyrm: { id: 'mordida_wyrm', name: 'Mordida do Wyrm', icon: 'icon_dardo', cost: 0, area: 0, target: 'enemy', effect: 'damage', flat: 0, basic: true, verb: 'Atacar', desc: '', range: 1, power: 0.7, melee: true, element: 'gelo' },
  brisa_fria: { id: 'brisa_fria', name: 'Brisa Fria', icon: 'icon_cura', cost: 0, range: 3, area: 0, target: 'ally', effect: 'heal', power: 0.3, flat: 2, element: 'gelo', verb: 'Curar', desc: '' },
  seiva: { id: 'seiva', name: 'Seiva', icon: 'icon_cura', cost: 0, range: 3, area: 0, target: 'ally', effect: 'heal', power: 0.3, flat: 2, element: 'veneno', verb: 'Curar', desc: '' },
  lapidar: { id: 'lapidar', name: 'Lapidar', icon: 'icon_cura', cost: 0, range: 3, area: 0, target: 'ally', effect: 'heal', power: 0.45, flat: 3, element: 'arcano', verb: 'Curar', desc: '' },
  prece_sombria: { id: 'prece_sombria', name: 'Prece Sombria', icon: 'icon_cura', cost: 0, range: 3, area: 0, target: 'ally', effect: 'heal', power: 0.45, flat: 3, element: 'sombra', verb: 'Curar', desc: '' },
  esporos: { id: 'esporos', name: 'Esporos', icon: 'icon_cura', cost: 0, range: 3, area: 0, target: 'ally', effect: 'heal', power: 0.6, flat: 4, element: 'veneno', verb: 'Curar', desc: '' },
  badalo: { id: 'badalo', name: 'Badalo', icon: 'icon_dardo', cost: 0, range: 1, area: 0, target: 'enemy', effect: 'damage', power: 1, flat: 0, melee: true, basic: true, element: 'fisico', verb: 'Atacar', desc: '' },
}
export const MAGE_SPELLS: SpellId[] = ['tempestade', 'barreira', 'lanca_gelo', 'meteoro']
export const PREPARED_SLOTS = 2
export const CHARGE_POWER = 1.4 // investida do Golem de Escória
export const RING_POWER = 1.2 // Badalada do Sino Partido
export const WEB_PENALTY = 2 // movimento perdido enquanto preso na teia
export const GUARD_FACTOR = 0.5 // arqueiro colado numa sentinela sofre metade do dano
export const SEAL_FACTOR = 0.7 // aliado dentro do Selo de Vigília
export const LIA_PRICE = 120 // contratação da Lia (uma vez por herói)

// ------------------------------------------------------------------ classes
// ids salvos continuam os mesmos: 'paladino' é o Cavaleiro e 'clerigo' é o Healer (fase 5)
export type Classe = 'mago' | 'paladino' | 'arqueiro' | 'clerigo' | 'assassino' | 'necromante'
export const CLASS_ORDER: Classe[] = ['paladino', 'mago', 'arqueiro', 'clerigo', 'assassino', 'necromante']
export type Look = 'violeta' | 'azul' | 'verde'
export interface ClassDef {
  name: string
  role: string
  desc: string
  pitch: string // frase da criação: ajuda a escolher
  basic: SpellId
  spells: SpellId[] // em ordem de desbloqueio
  start: SpellId[] // aprendidas ao criar
  res: string // nome do recurso (mana, fé, fôlego, graça)
  sprite: string // folha base (as aparências trocam a cor da roupa)
  base: { hp: number; mp: number; atk: number; def: number; mov: number }
  grow: { hp: number; mp: number; atk: number }
  equipment: { arma: string; armadura: string }
  patrol: string // regra da patrulha, em uma frase
}
export const CLASSES: Record<Classe, ClassDef> = {
  mago: {
    name: 'Mago', role: 'Controle à distância', desc: 'Raios em área, escudos e gelo. Frágil de perto, decisivo à distância.',
    pitch: 'Fica atrás da linha e decide a luta com raios em área quando os inimigos se juntam.',
    basic: 'dardo', spells: MAGE_SPELLS, start: ['tempestade', 'barreira'], res: 'Mana', sprite: 'mago',
    base: { hp: 16, mp: 18, atk: 5, def: 2, mov: 3 }, grow: { hp: 4, mp: 2, atk: 1 },
    equipment: { arma: 'cajado_aprendiz', armadura: 'tunica_arcana' },
    patrol: 'Tempestade quando dois inimigos cabem na cruz; senão, Dardo no alvo mais fraco, de longe.',
  },
  paladino: {
    name: 'Cavaleiro', role: 'Linha de frente', desc: 'Armadura dourada, espada, escudo e provocação. Segura os inimigos longe dos aliados.',
    pitch: 'Vai na frente, aguenta a pancada e obriga os inimigos próximos a atacá-lo.',
    basic: 'espadada', spells: ['erguer_escudo', 'provocar'], start: ['erguer_escudo', 'provocar'], res: 'Fé', sprite: 'cavaleiro',
    base: { hp: 24, mp: 12, atk: 5, def: 3, mov: 3 }, grow: { hp: 6, mp: 1, atk: 1 },
    equipment: { arma: 'espada_curta', armadura: 'cota_malha' },
    patrol: 'Avança até o inimigo mais próximo; ergue o escudo cercado ou ferido; provoca quando há aliado em perigo.',
  },
  arqueiro: {
    name: 'Arqueiro', role: 'Atirador', desc: 'Flechas de longe, tiros que atravessam filas, flechas de espinhos e saltos curtos.',
    pitch: 'Mantém distância, procura a linha de visão e atravessa filas de inimigos com uma flecha.',
    basic: 'disparo', spells: ['tiro_perfurante', 'passo_agil', 'flecha_venenosa'], start: ['tiro_perfurante', 'passo_agil'], res: 'Fôlego', sprite: 'arqueiro',
    base: { hp: 18, mp: 14, atk: 6, def: 2, mov: 3 }, grow: { hp: 4, mp: 1, atk: 1 },
    equipment: { arma: 'arco_curto', armadura: 'gibao_couro' },
    patrol: 'Tiro Perfurante quando dois inimigos ficam em linha; senão, Disparo; salta para longe de quem chegar perto.',
  },
  clerigo: {
    name: 'Healer', role: 'Suporte', desc: 'Luz que fere, cura e um selo sagrado que protege uma posição.',
    pitch: 'Cura a si e aos aliados, consagra uma posição e ataca com luz de dentro dela.',
    basic: 'luz', spells: ['cura', 'selo'], start: ['cura', 'selo'], res: 'Graça', sprite: 'healer',
    base: { hp: 20, mp: 20, atk: 4, def: 2, mov: 3 }, grow: { hp: 5, mp: 2, atk: 1 },
    equipment: { arma: 'maca_bento', armadura: 'veste_clerigo' },
    patrol: 'Cura quem estiver abaixo da metade; consagra o Selo onde está; senão, Raio de Luz no alvo mais fraco.',
  },
  assassino: {
    name: 'Assassino', role: 'Dano rápido', desc: 'Velocidade, evasão e críticos. Some nas sombras e reaparece nas costas do alvo.',
    pitch: 'Anda mais que todos, marca um alvo e aparece colado nele para uma punhalada crítica.',
    basic: 'punhalada', spells: ['passo_sombrio', 'marca_sombria'], start: ['passo_sombrio', 'marca_sombria'], res: 'Energia', sprite: 'assassino',
    base: { hp: 17, mp: 14, atk: 6, def: 2, mov: 4 }, grow: { hp: 4, mp: 1, atk: 1 },
    equipment: { arma: 'adaga_curta', armadura: 'gibao_couro' },
    patrol: 'Marca o alvo mais fraco; usa o Passo Sombrio para aparecer nas costas dele e apunhala; com vida baixa, se afasta.',
  },
  necromante: {
    name: 'Necromante', role: 'Invocador', desc: 'Servos de ossos, maldições e toques espectrais que roubam vida.',
    pitch: 'Fica atrás de um servo de ossos, amaldiçoa grupos e se cura drenando os inimigos.',
    basic: 'toque_espectral', spells: ['erguer_servo', 'maldicao'], start: ['erguer_servo', 'maldicao'], res: 'Essência', sprite: 'necromante',
    base: { hp: 17, mp: 20, atk: 5, def: 2, mov: 3 }, grow: { hp: 4, mp: 2, atk: 1 },
    equipment: { arma: 'cetro_aprendiz', armadura: 'tunica_arcana' },
    patrol: 'Ergue o servo se ele não estiver de pé; Maldição quando dois inimigos cabem na cruz; senão, Toque Espectral no alvo mais fraco.',
  },
}
// servo do necromante: cresce com o mestre (o talento Servo Robusto dá +50%)
export const SERVANT = { name: 'Servo de Ossos', sprite: 'm_servo_ossos', attack: 'garra_ossea' as SpellId }
export const servantStats = (master: { hpMax: number; atk: number; def: number }, strong = false) => {
  const k = strong ? 1.5 : 1
  return { hp: Math.max(10, Math.round(master.hpMax * 0.55 * k)), atk: Math.max(3, Math.round(master.atk * 0.8 * k)), def: master.def, mov: 3 }
}
export const LOOKS: Record<Look, { name: string }> = {
  violeta: { name: 'Violeta' },
  azul: { name: 'Azul' },
  verde: { name: 'Verde' },
}
// folha de sprite e retrato de cada classe e aparência (assets/characters e assets/portraits).
// As chaves salvas continuam violeta/azul/verde; o rótulo mostrado depende da classe (LOOK_LABELS).
export function spriteOf(classe: Classe | undefined, look: Look | undefined): string {
  const base = CLASSES[classe ?? 'mago']?.sprite ?? 'mago'
  const l = look ?? 'violeta'
  return l === 'violeta' ? base : base + '_' + l
}
export function portraitOf(classe: Classe | undefined, look: Look | undefined): string {
  return 'portrait_' + spriteOf(classe, look)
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
  classes?: Classe[] // armas: só a classe certa equipa
  atk?: number
  def?: number
  hp?: number
  mp?: number
  webResist?: number // reduz a penalidade de movimento das teias
  ringMana?: number // recurso recuperado no primeiro ataque que acerta em cada encontro
  allyGuard?: number // escudo ao terminar o movimento ao lado de um aliado
  heal?: number
  mana?: number
  price: number // preço de compra na banca; a venda paga metade
  shop?: boolean
  rarity: 'comum' | 'raro' | 'epico'
  desc: string
}
const W = (id: string, name: string, cls: Classe, atk: number, price: number, rarity: ItemDef['rarity'], desc: string, extra: Partial<ItemDef> = {}): ItemDef =>
  ({ id, name, slot: 'arma', kind: 'equip', classes: [cls], atk, price, rarity, desc, ...extra })
export const ITEMS: Record<string, ItemDef> = {
  // armas do mago
  cajado_aprendiz: W('cajado_aprendiz', 'Cajado de Aprendiz', 'mago', 2, 40, 'comum', '+2 Ataque', { shop: true }),
  cajado_carvalho: W('cajado_carvalho', 'Cajado de Carvalho', 'mago', 4, 180, 'comum', '+4 Ataque', { shop: true }),
  cajado_costela: W('cajado_costela', 'Cajado de Costelas', 'mago', 5, 240, 'raro', '+5 Ataque, +4 Mana. Ossos da Cripta amarrados com seda do Breu.', { mp: 4 }),
  cajado_sino: W('cajado_sino', 'Cajado do Sino', 'mago', 6, 400, 'epico', '+6 Ataque. Forjado com o bronze do sino da cripta.'),
  cajado_vigia: W('cajado_vigia', 'Cajado da Vigília', 'mago', 9, 900, 'epico', '+9 Ataque, +4 Mana. Ainda guarda a luz da última vigília.', { mp: 4 }),
  // armas do paladino
  espada_curta: W('espada_curta', 'Espada Curta', 'paladino', 2, 40, 'comum', '+2 Ataque', { shop: true }),
  espada_longa: W('espada_longa', 'Espada Longa', 'paladino', 4, 180, 'comum', '+4 Ataque', { shop: true }),
  espada_runica: W('espada_runica', 'Espada Rúnica', 'paladino', 5, 240, 'raro', '+5 Ataque, +1 Defesa. Gravada com as runas de um crânio da Cripta.', { def: 1 }),
  espada_sino: W('espada_sino', 'Espada do Sino', 'paladino', 6, 400, 'epico', '+6 Ataque. O bronze do sino virou gume.'),
  espada_vigilia: W('espada_vigilia', 'Espada da Vigília', 'paladino', 9, 900, 'epico', '+9 Ataque, +6 Vida.', { hp: 6 }),
  // armas do arqueiro
  arco_curto: W('arco_curto', 'Arco Curto', 'arqueiro', 2, 40, 'comum', '+2 Ataque', { shop: true }),
  arco_longo: W('arco_longo', 'Arco Longo', 'arqueiro', 4, 180, 'comum', '+4 Ataque', { shop: true }),
  arco_seda: W('arco_seda', 'Arco de Seda', 'arqueiro', 5, 240, 'raro', '+5 Ataque, +2 Fôlego. Corda de seda do Breu, braços de costela da Cripta.', { mp: 2 }),
  arco_sino: W('arco_sino', 'Arco do Sino', 'arqueiro', 6, 400, 'epico', '+6 Ataque. As pontas das flechas tilintam como o sino.'),
  arco_vigilia: W('arco_vigilia', 'Arco da Vigília', 'arqueiro', 9, 900, 'epico', '+9 Ataque, +2 Fôlego.', { mp: 2 }),
  // armas (focos) do clérigo
  maca_bento: W('maca_bento', 'Maça Benta', 'clerigo', 2, 40, 'comum', '+2 Ataque', { shop: true }),
  maca_ferro: W('maca_ferro', 'Maça de Ferro', 'clerigo', 4, 180, 'comum', '+4 Ataque', { shop: true }),
  relicario_osso: W('relicario_osso', 'Relicário de Osso', 'clerigo', 5, 240, 'raro', '+5 Ataque, +4 Graça. Um foco feito de costelas e pele do Breu.', { mp: 4 }),
  maca_sino: W('maca_sino', 'Maça do Sino', 'clerigo', 6, 400, 'epico', '+6 Ataque. Bate como um badalo.'),
  maca_vigilia: W('maca_vigilia', 'Maça da Vigília', 'clerigo', 9, 900, 'epico', '+9 Ataque, +4 Graça.', { mp: 4 }),
  // armas do assassino
  adaga_curta: W('adaga_curta', 'Adaga Curta', 'assassino', 2, 40, 'comum', '+2 Ataque', { shop: true }),
  adagas_gemeas: W('adagas_gemeas', 'Adagas Gêmeas', 'assassino', 4, 180, 'comum', '+4 Ataque', { shop: true }),
  adaga_seda: W('adaga_seda', 'Adaga de Seda', 'assassino', 5, 240, 'raro', '+5 Ataque, +2 Energia. Cabo trançado com seda do Breu.', { mp: 2 }),
  adaga_sino: W('adaga_sino', 'Adaga do Sino', 'assassino', 6, 400, 'epico', '+6 Ataque. Uma lasca do sino, afiada até cantar.'),
  adaga_vigilia: W('adaga_vigilia', 'Adaga da Vigília', 'assassino', 9, 900, 'epico', '+9 Ataque, +2 Energia.', { mp: 2 }),
  // armas (cetros) do necromante
  cetro_aprendiz: W('cetro_aprendiz', 'Cetro de Aprendiz', 'necromante', 2, 40, 'comum', '+2 Ataque', { shop: true }),
  cetro_ebano: W('cetro_ebano', 'Cetro de Ébano', 'necromante', 4, 180, 'comum', '+4 Ataque', { shop: true }),
  cetro_costela: W('cetro_costela', 'Cetro de Costelas', 'necromante', 5, 240, 'raro', '+5 Ataque, +4 Essência. Costelas da Cripta e um crânio que ainda sussurra.', { mp: 4 }),
  cetro_sino: W('cetro_sino', 'Cetro do Sino', 'necromante', 6, 400, 'epico', '+6 Ataque. O bronze do sino vibra quando um servo se ergue.'),
  cetro_vigilia: W('cetro_vigilia', 'Cetro da Vigília', 'necromante', 9, 900, 'epico', '+9 Ataque, +4 Essência.', { mp: 4 }),
  // armaduras
  tunica_arcana: { id: 'tunica_arcana', name: 'Túnica Arcana', slot: 'armadura', kind: 'equip', def: 1, price: 30, shop: true, rarity: 'comum', desc: '+1 Defesa' },
  cota_malha: { id: 'cota_malha', name: 'Cota de Malha', slot: 'armadura', kind: 'equip', def: 2, price: 60, shop: true, rarity: 'comum', desc: '+2 Defesa' },
  gibao_couro: { id: 'gibao_couro', name: 'Gibão de Couro', slot: 'armadura', kind: 'equip', def: 1, hp: 2, price: 40, shop: true, rarity: 'comum', desc: '+1 Defesa, +2 Vida' },
  veste_clerigo: { id: 'veste_clerigo', name: 'Veste de Clérigo', slot: 'armadura', kind: 'equip', def: 1, mp: 2, price: 40, shop: true, rarity: 'comum', desc: '+1 Defesa, +2 Graça' },
  manto_viajante: { id: 'manto_viajante', name: 'Manto de Viajante', slot: 'armadura', kind: 'equip', def: 2, hp: 4, price: 150, shop: true, rarity: 'comum', desc: '+2 Defesa, +4 Vida' },
  manto_ossos: { id: 'manto_ossos', name: 'Manto de Ossos', slot: 'armadura', kind: 'equip', def: 3, price: 260, rarity: 'raro', desc: '+3 Defesa' },
  couraca_escoria: { id: 'couraca_escoria', name: 'Couraça de Escória', slot: 'armadura', kind: 'equip', def: 5, hp: 8, price: 520, rarity: 'epico', desc: '+5 Defesa, +8 Vida. Pesada e ainda morna.' },
  // botas
  botas_couro: { id: 'botas_couro', name: 'Botas de Couro', slot: 'botas', kind: 'equip', def: 1, price: 70, shop: true, rarity: 'comum', desc: '+1 Defesa' },
  botas_batedor: { id: 'botas_batedor', name: 'Botas do Batedor', slot: 'botas', kind: 'equip', def: 1, hp: 4, webResist: 1, price: 300, rarity: 'raro', desc: '+1 Defesa, +4 Vida. Na teia você perde só 1 de movimento (em vez de 2).' },
  // acessórios
  anel_cobre: { id: 'anel_cobre', name: 'Anel de Cobre', slot: 'acessorio', kind: 'equip', mp: 4, price: 90, shop: true, rarity: 'comum', desc: '+4 Mana, Fé, Fôlego ou Graça' },
  talisma_musgo: { id: 'talisma_musgo', name: 'Talismã de Musgo', slot: 'acessorio', kind: 'equip', hp: 8, def: 1, price: 260, rarity: 'raro', desc: '+8 Vida, +1 Defesa. Musgo do Breu que não seca.' },
  amuleto_brasa: { id: 'amuleto_brasa', name: 'Amuleto de Brasa', slot: 'acessorio', kind: 'equip', atk: 3, price: 380, rarity: 'raro', desc: '+3 Ataque. Uma brasa da mina presa em vidro.' },
  anel_vigilia: { id: 'anel_vigilia', name: 'Anel da Vigília', slot: 'acessorio', kind: 'equip', mp: 2, ringMana: 8, price: 700, rarity: 'epico', desc: '+2 de recurso. Recupera 8 no primeiro ataque que acerta em cada encontro.' },
  amuleto_tecelao: { id: 'amuleto_tecelao', name: 'Amuleto Tecelão', slot: 'acessorio', kind: 'equip', hp: 4, webResist: 2, price: 280, rarity: 'raro', desc: '+4 Vida. A teia não prende você: anda o movimento inteiro mesmo enredado.' },
  broche_escolta: { id: 'broche_escolta', name: 'Broche de Escolta', slot: 'acessorio', kind: 'equip', def: 1, allyGuard: 6, price: 320, rarity: 'raro', desc: '+1 Defesa. Termine o movimento ao lado de um aliado e ganhe um escudo de 6.' },
  badalo_partido: { id: 'badalo_partido', name: 'Badalo Partido', slot: 'acessorio', kind: 'equip', atk: 3, hp: 8, def: 1, price: 900, rarity: 'epico', desc: '+3 Ataque, +8 Vida, +1 Defesa. O badalo que fez o sino tocar sozinho.' },
  insignia_fundicao: { id: 'insignia_fundicao', name: 'Insígnia da Fundição', slot: 'acessorio', kind: 'equip', def: 2, hp: 6, allyGuard: 10, price: 900, rarity: 'epico', desc: '+2 Defesa, +6 Vida. Ao lado de um aliado depois de andar: escudo de 10. Prêmio do Desafio da Fundição.' },
  // poções
  pocao_vida: { id: 'pocao_vida', name: 'Poção de Vida', slot: null, kind: 'potion', heal: 24, price: 20, shop: true, rarity: 'comum', desc: 'Recupera 24 de vida em combate (gasta a ação do turno).' },
  pocao_mana: { id: 'pocao_mana', name: 'Poção de Mana', slot: null, kind: 'potion', mana: 16, price: 25, shop: true, rarity: 'comum', desc: 'Recupera 16 de mana, fé, fôlego ou graça em combate (gasta a ação).' },
  // materiais (vendem na banca e alimentam a oficina)
  costela_antiga: { id: 'costela_antiga', name: 'Costela Antiga', slot: null, kind: 'material', price: 8, rarity: 'comum', desc: 'Material. Vende por 4 de ouro.' },
  cranio_runico: { id: 'cranio_runico', name: 'Crânio Rúnico', slot: null, kind: 'material', price: 60, rarity: 'raro', desc: 'Material raro. Vende por 30 de ouro.' },
  pele_lobo: { id: 'pele_lobo', name: 'Pele de Lobo', slot: null, kind: 'material', price: 12, rarity: 'comum', desc: 'Material. Vende por 6 de ouro.' },
  seda_aranha: { id: 'seda_aranha', name: 'Seda de Aranha', slot: null, kind: 'material', price: 16, rarity: 'comum', desc: 'Material. Vende por 8 de ouro.' },
  asa_morcego: { id: 'asa_morcego', name: 'Asa de Morcego', slot: null, kind: 'material', price: 12, rarity: 'comum', desc: 'Material. Vende por 6 de ouro.' },
  fragmento_escoria: { id: 'fragmento_escoria', name: 'Fragmento de Escória', slot: null, kind: 'material', price: 30, rarity: 'comum', desc: 'Material. Vende por 15 de ouro.' },
  cinza_espectral: { id: 'cinza_espectral', name: 'Cinza Espectral', slot: null, kind: 'material', price: 28, rarity: 'comum', desc: 'Material. Vende por 14 de ouro.' },
  lasca_eclipse: { id: 'lasca_eclipse', name: 'Lasca do Eclipse', slot: null, kind: 'material', price: 90, rarity: 'raro', desc: 'Material raro. Vende por 45 de ouro.' },
  bronze_partido: { id: 'bronze_partido', name: 'Bronze Partido', slot: null, kind: 'material', price: 70, rarity: 'raro', desc: 'Material da Fundição. Vende por 35 de ouro.' },
  // Bosque do Breu
  raiz_breu: { id: 'raiz_breu', name: 'Raiz do Breu', slot: null, kind: 'material', price: 8, rarity: 'comum', desc: 'Material do Bosque do Breu. Vende por 4 de ouro.' },
  esporo_luminoso: { id: 'esporo_luminoso', name: 'Esporo Luminoso', slot: null, kind: 'material', price: 12, rarity: 'comum', desc: 'Material do Bosque do Breu. Brilha violeta no escuro. Vende por 6 de ouro.' },
  ferrao_vespa: { id: 'ferrao_vespa', name: 'Ferrão de Vespa', slot: null, kind: 'material', price: 14, rarity: 'comum', desc: 'Material do Bosque do Breu. Vende por 7 de ouro.' },
  presa_javali: { id: 'presa_javali', name: 'Presa de Javali', slot: null, kind: 'material', price: 14, rarity: 'comum', desc: 'Material do Bosque do Breu. Vende por 7 de ouro.' },
  nucleo_breu: { id: 'nucleo_breu', name: 'Núcleo do Breu', slot: null, kind: 'material', price: 60, rarity: 'raro', desc: 'O coração seco do Ancião. Material raro. Vende por 30 de ouro.' },
  gibao_breu: { id: 'gibao_breu', name: 'Gibão do Batedor', slot: 'armadura', kind: 'equip', def: 2, hp: 3, price: 120, rarity: 'comum', desc: '+2 Defesa, +3 Vida. Couro de goblin remendado.' },
  manto_musgo: { id: 'manto_musgo', name: 'Manto de Musgo', slot: 'armadura', kind: 'equip', def: 2, hp: 8, webResist: 1, price: 220, rarity: 'raro', desc: '+2 Defesa, +8 Vida. Na gosma você perde só 1 de movimento.' },
  capuz_xama: { id: 'capuz_xama', name: 'Capuz do Xamã', slot: 'armadura', kind: 'equip', def: 1, mp: 6, price: 200, rarity: 'raro', desc: '+1 Defesa, +6 de recurso.' },
  botas_raiz: { id: 'botas_raiz', name: 'Botas de Raiz', slot: 'botas', kind: 'equip', def: 2, hp: 4, price: 200, rarity: 'raro', desc: '+2 Defesa, +4 Vida.' },
  // Cemitério dos Esquecidos
  po_osso: { id: 'po_osso', name: 'Pó de Osso', slot: null, kind: 'material', price: 16, rarity: 'comum', desc: 'Material do Cemitério dos Esquecidos. Vende por 8 de ouro.' },
  vela_funebre: { id: 'vela_funebre', name: 'Vela Fúnebre', slot: null, kind: 'material', price: 20, rarity: 'comum', desc: 'Material do Cemitério. A chama não se apaga com vento. Vende por 10 de ouro.' },
  ectoplasma: { id: 'ectoplasma', name: 'Ectoplasma', slot: null, kind: 'material', price: 22, rarity: 'comum', desc: 'Material do Cemitério. Frio e pegajoso. Vende por 11 de ouro.' },
  garra_carnical: { id: 'garra_carnical', name: 'Garra de Carniçal', slot: null, kind: 'material', price: 22, rarity: 'comum', desc: 'Material do Cemitério. Vende por 11 de ouro.' },
  lapide_runica: { id: 'lapide_runica', name: 'Lápide Rúnica', slot: null, kind: 'material', price: 90, rarity: 'raro', desc: 'Fragmento do Guardião, coberto de runas. Material raro. Vende por 45 de ouro.' },
  cota_escudeiro: { id: 'cota_escudeiro', name: 'Cota do Escudeiro', slot: 'armadura', kind: 'equip', def: 3, hp: 8, price: 260, rarity: 'comum', desc: '+3 Defesa, +8 Vida. Placas de osso costuradas em couro.' },
  manto_veu: { id: 'manto_veu', name: 'Manto do Véu', slot: 'armadura', kind: 'equip', def: 2, mp: 10, price: 340, rarity: 'raro', desc: '+2 Defesa, +10 de recurso. Tecido que nunca molha.' },
  botas_coveiro: { id: 'botas_coveiro', name: 'Botas do Coveiro', slot: 'botas', kind: 'equip', def: 3, hp: 8, price: 320, rarity: 'raro', desc: '+3 Defesa, +8 Vida. Sola de ferro para terra de cova.' },
  anel_ectoplasma: { id: 'anel_ectoplasma', name: 'Anel de Ectoplasma', slot: 'acessorio', kind: 'equip', atk: 2, mp: 6, price: 380, rarity: 'raro', desc: '+2 Ataque, +6 de recurso. Frio ao toque.' },
  amuleto_lapides: { id: 'amuleto_lapides', name: 'Amuleto das Lápides', slot: 'acessorio', kind: 'equip', atk: 2, hp: 12, def: 1, price: 520, rarity: 'epico', desc: '+2 Ataque, +12 Vida, +1 Defesa. Runas que esquentam perto dos mortos.' },
  // Deserto dos Reis Perdidos
  areia_real: { id: 'areia_real', name: 'Areia Real', slot: null, kind: 'material', price: 52, rarity: 'comum', desc: 'Material do Deserto dos Reis Perdidos: brilha como pó de ouro. Vende por 26 de ouro.' },
  linho_funerario: { id: 'linho_funerario', name: 'Linho Funerário', slot: null, kind: 'material', price: 54, rarity: 'comum', desc: 'Material do Deserto. Faixas que ainda cheiram a resina. Vende por 27 de ouro.' },
  ferrao_escorpiao: { id: 'ferrao_escorpiao', name: 'Ferrão de Escorpião', slot: null, kind: 'material', price: 58, rarity: 'comum', desc: 'Material do Deserto. A ponta ainda pinga veneno. Vende por 29 de ouro.' },
  escaravelho_ouro: { id: 'escaravelho_ouro', name: 'Escaravelho de Ouro', slot: null, kind: 'material', price: 104, rarity: 'raro', desc: 'Material raro do Deserto: às vezes mexe as patas. Vende por 52 de ouro.' },
  selo_farao: { id: 'selo_farao', name: 'Selo do Faraó', slot: null, kind: 'material', price: 240, rarity: 'raro', desc: 'O selo de um rei que ninguém lembra. Material raro. Vende por 120 de ouro.' },
  couraca_bronze: { id: 'couraca_bronze', name: 'Couraça de Bronze', slot: 'armadura', kind: 'equip', def: 7, hp: 16, price: 820, rarity: 'comum', desc: '+7 Defesa, +16 Vida. Bronze polido da guarda das tumbas.' },
  manto_sol: { id: 'manto_sol', name: 'Manto do Sol', slot: 'armadura', kind: 'equip', def: 6, mp: 20, price: 960, rarity: 'raro', desc: '+6 Defesa, +20 de recurso. Linho branco bordado com fios de ouro.' },
  sandalias_duna: { id: 'sandalias_duna', name: 'Sandálias das Dunas', slot: 'botas', kind: 'equip', def: 7, hp: 16, price: 900, rarity: 'raro', desc: '+7 Defesa, +16 Vida. Não afundam na areia.' },
  anel_escaravelho: { id: 'anel_escaravelho', name: 'Anel do Escaravelho', slot: 'acessorio', kind: 'equip', atk: 6, mp: 14, price: 1020, rarity: 'raro', desc: '+6 Ataque, +14 de recurso. O escaravelho do anel gira sozinho ao sol.' },
  ankh_farao: { id: 'ankh_farao', name: 'Ankh do Faraó', slot: 'acessorio', kind: 'equip', atk: 6, hp: 28, def: 5, price: 1400, rarity: 'epico', desc: '+6 Ataque, +28 Vida, +5 Defesa. A chave da vida de um rei sem nome.' },
  // Montanhas do Inverno Eterno
  gelo_eterno: { id: 'gelo_eterno', name: 'Gelo Eterno', slot: null, kind: 'material', price: 44, rarity: 'comum', desc: 'Material das Montanhas do Inverno Eterno: não derrete nem no fogo. Vende por 22 de ouro.' },
  pele_nevasca: { id: 'pele_nevasca', name: 'Pele da Nevasca', slot: null, kind: 'material', price: 46, rarity: 'comum', desc: 'Material das Montanhas. Pelo branco e grosso. Vende por 23 de ouro.' },
  lasca_glacial: { id: 'lasca_glacial', name: 'Lasca Glacial', slot: null, kind: 'material', price: 50, rarity: 'comum', desc: 'Material das Montanhas. Corta como vidro. Vende por 25 de ouro.' },
  coracao_nevasca: { id: 'coracao_nevasca', name: 'Coração da Nevasca', slot: null, kind: 'material', price: 92, rarity: 'raro', desc: 'Material raro das Montanhas: gira devagar, como uma tempestade presa. Vende por 46 de ouro.' },
  escama_wyrm: { id: 'escama_wyrm', name: 'Escama do Wyrm', slot: null, kind: 'material', price: 210, rarity: 'raro', desc: 'Uma escama do Wyrm de Gelo. Material raro. Vende por 105 de ouro.' },
  gibao_pele: { id: 'gibao_pele', name: 'Gibão de Pele', slot: 'armadura', kind: 'equip', def: 6, hp: 14, price: 700, rarity: 'comum', desc: '+6 Defesa, +14 Vida. Pele da nevasca forrada de lã.' },
  manto_aurora: { id: 'manto_aurora', name: 'Manto da Aurora', slot: 'armadura', kind: 'equip', def: 5, mp: 18, price: 840, rarity: 'raro', desc: '+5 Defesa, +18 de recurso. As dobras brilham verde e violeta no escuro.' },
  botas_crampom: { id: 'botas_crampom', name: 'Botas de Crampom', slot: 'botas', kind: 'equip', def: 6, hp: 14, price: 780, rarity: 'raro', desc: '+6 Defesa, +14 Vida. Garras de ferro na sola para o gelo.' },
  anel_geada: { id: 'anel_geada', name: 'Anel da Geada', slot: 'acessorio', kind: 'equip', atk: 5, mp: 12, price: 900, rarity: 'raro', desc: '+5 Ataque, +12 de recurso. Gela o dedo de quem não é dono.' },
  amuleto_wyrm: { id: 'amuleto_wyrm', name: 'Amuleto do Wyrm', slot: 'acessorio', kind: 'equip', atk: 5, hp: 24, def: 4, price: 1200, rarity: 'epico', desc: '+5 Ataque, +24 Vida, +4 Defesa. Um dente de gelo que nunca derrete.' },
  // Pântano da Corrupção
  lodo_corrompido: { id: 'lodo_corrompido', name: 'Lodo Corrompido', slot: null, kind: 'material', price: 34, rarity: 'comum', desc: 'Material do Pântano da Corrupção. Vende por 17 de ouro.' },
  seiva_podre: { id: 'seiva_podre', name: 'Seiva Podre', slot: null, kind: 'material', price: 38, rarity: 'comum', desc: 'Material do Pântano. Gruda nos dedos. Vende por 19 de ouro.' },
  escama_brejo: { id: 'escama_brejo', name: 'Escama do Brejo', slot: null, kind: 'material', price: 40, rarity: 'comum', desc: 'Material do Pântano. Vende por 20 de ouro.' },
  raiz_mandragora: { id: 'raiz_mandragora', name: 'Raiz de Mandrágora', slot: null, kind: 'material', price: 76, rarity: 'raro', desc: 'Material raro do Pântano: ainda resmunga. Vende por 38 de ouro.' },
  glandula_hidra: { id: 'glandula_hidra', name: 'Glândula da Hidra', slot: null, kind: 'material', price: 170, rarity: 'raro', desc: 'O veneno da Hidra Podre. Material raro. Vende por 85 de ouro.' },
  gibao_escamas: { id: 'gibao_escamas', name: 'Gibão de Escamas', slot: 'armadura', kind: 'equip', def: 5, hp: 12, price: 560, rarity: 'comum', desc: '+5 Defesa, +12 Vida. Escamas do brejo costuradas em couro.' },
  manto_brejo: { id: 'manto_brejo', name: 'Manto do Brejo', slot: 'armadura', kind: 'equip', def: 4, mp: 16, price: 680, rarity: 'raro', desc: '+4 Defesa, +16 de recurso. Tecido que a água não molha.' },
  botas_palafita: { id: 'botas_palafita', name: 'Botas de Palafita', slot: 'botas', kind: 'equip', def: 5, hp: 12, price: 620, rarity: 'raro', desc: '+5 Defesa, +12 Vida. Cano alto e sola de cortiça.' },
  anel_peconha: { id: 'anel_peconha', name: 'Anel da Peçonha', slot: 'acessorio', kind: 'equip', atk: 4, mp: 10, price: 720, rarity: 'raro', desc: '+4 Ataque, +10 de recurso. Uma gota verde presa na pedra.' },
  amuleto_hidra: { id: 'amuleto_hidra', name: 'Amuleto da Hidra', slot: 'acessorio', kind: 'equip', atk: 4, hp: 20, def: 3, price: 980, rarity: 'epico', desc: '+4 Ataque, +20 Vida, +3 Defesa. Um dente da Hidra num cordão.' },
  // Minas de Cristal
  cristal_bruto: { id: 'cristal_bruto', name: 'Cristal Bruto', slot: null, kind: 'material', price: 26, rarity: 'comum', desc: 'Material das Minas de Cristal. Vende por 13 de ouro.' },
  poeira_prismatica: { id: 'poeira_prismatica', name: 'Poeira Prismática', slot: null, kind: 'material', price: 30, rarity: 'comum', desc: 'Material das Minas. Brilha em sete cores no escuro. Vende por 15 de ouro.' },
  carapaca_quartzo: { id: 'carapaca_quartzo', name: 'Carapaça de Quartzo', slot: null, kind: 'material', price: 32, rarity: 'comum', desc: 'Material das Minas. Vende por 16 de ouro.' },
  nucleo_geodo: { id: 'nucleo_geodo', name: 'Núcleo de Geodo', slot: null, kind: 'material', price: 60, rarity: 'raro', desc: 'Material raro das Minas: ainda pulsa. Vende por 30 de ouro.' },
  coracao_quartzo: { id: 'coracao_quartzo', name: 'Coração de Quartzo', slot: null, kind: 'material', price: 140, rarity: 'raro', desc: 'O núcleo do Colosso. Material raro. Vende por 70 de ouro.' },
  couraca_quartzo: { id: 'couraca_quartzo', name: 'Couraça de Quartzo', slot: 'armadura', kind: 'equip', def: 4, hp: 10, price: 420, rarity: 'comum', desc: '+4 Defesa, +10 Vida. Placas de quartzo presas em couro.' },
  manto_prismatico: { id: 'manto_prismatico', name: 'Manto Prismático', slot: 'armadura', kind: 'equip', def: 3, mp: 14, price: 520, rarity: 'raro', desc: '+3 Defesa, +14 de recurso. O tecido decompõe a luz.' },
  botas_galeria: { id: 'botas_galeria', name: 'Botas de Galeria', slot: 'botas', kind: 'equip', def: 4, hp: 10, price: 480, rarity: 'raro', desc: '+4 Defesa, +10 Vida. Biqueira de ferro para pedra solta.' },
  anel_safira: { id: 'anel_safira', name: 'Anel de Safira', slot: 'acessorio', kind: 'equip', atk: 3, mp: 8, price: 560, rarity: 'raro', desc: '+3 Ataque, +8 de recurso. Uma safira que nunca esfria.' },
  amuleto_colosso: { id: 'amuleto_colosso', name: 'Amuleto do Colosso', slot: 'acessorio', kind: 'equip', atk: 3, hp: 16, def: 2, price: 760, rarity: 'epico', desc: '+3 Ataque, +16 Vida, +2 Defesa. Um lasco do coração do Colosso.' },
  amuleto_breu: { id: 'amuleto_breu', name: 'Amuleto do Breu', slot: 'acessorio', kind: 'equip', atk: 1, hp: 6, price: 320, rarity: 'epico', desc: '+1 Ataque, +6 Vida. Ainda pulsa, fraco, na mão.' },
  brasa_viva: { id: 'brasa_viva', name: 'Brasa Viva', slot: null, kind: 'material', price: 34, rarity: 'comum', desc: 'Material da Fundição. Vende por 17 de ouro.' },
}
export const SHOP_ITEMS = Object.values(ITEMS).filter((i) => i.shop).map((i) => i.id)
export const sellPrice = (id: string) => Math.floor((ITEMS[id]?.price ?? 0) / 2)
export const canEquip = (classe: Classe, id: string) => { const it = ITEMS[id]; return !!it?.slot && (!it.classes || it.classes.includes(classe)) }

// ------------------------------------------------------------------ criaturas
export type Behavior = 'melee' | 'flank' | 'web' | 'brood' | 'flyer' | 'charger' | 'guard' | 'archer' | 'warden' | 'slag' | 'spark' | 'bell'
  | 'ranged' | 'caster' | 'support' | 'defensive' | 'rooted' | 'summoner' | 'ancient' | 'tomb' | 'prism' | 'bile' | 'frost' | 'sun'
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
  fireproof?: boolean // não sofre com a descarga da Fundição
  hint: string
  drops: Drop[]
  // criaturas do catálogo (shared/catalog.ts): os atributos acima valem no nível de referência
  level?: number
  role?: Role
  res?: Partial<Record<Element, number>>
  zone?: ZoneId
  abilities?: string[]
  spells?: SpellId[]
  summon?: string
  elite?: boolean
}
export const ENEMIES: Record<string, EnemyDef> = {
  esqueleto: { id: 'esqueleto', name: 'Esqueleto Guerreiro', sprite: 'm_esqueleto', hp: 34, atk: 9, def: 2, mov: 3, xp: 40, gold: 6, attack: 'corte', behavior: 'melee', hint: 'Avança em fila pela ponte. Segure a passagem e acerte de longe quando estiverem juntos.', drops: [{ item: 'costela_antiga', chance: 0.4 }, { item: 'cranio_runico', chance: 0.05 }, { item: 'manto_ossos', chance: 0.04 }] },
  lobo: { id: 'lobo', name: 'Lobo do Breu', sprite: 'm_lobo', hp: 30, atk: 10, def: 1, mov: 4, xp: 45, gold: 7, attack: 'mordida', behavior: 'flank', hint: 'Rápido. Os lobos se dividem pelas duas rotas do tronco para cercar você.', drops: [{ item: 'pele_lobo', chance: 0.45 }] },
  aranha: { id: 'aranha', name: 'Aranha Tecelã', sprite: 'm_aranha', hp: 24, atk: 8, def: 1, mov: 3, xp: 40, gold: 6, attack: 'teia', behavior: 'web', hint: 'Atira teia de longe: preso, você perde 2 de movimento por 2 turnos.', drops: [{ item: 'seda_aranha', chance: 0.45 }] },
  aranha_mae: { id: 'aranha_mae', name: 'Aranha-Mãe', sprite: 'm_aranha_mae', hp: 62, atk: 11, def: 2, mov: 3, xp: 120, gold: 26, attack: 'teia_mae', behavior: 'brood', boss: true, hint: 'Lança uma rede em cruz que prende quem estiver junto. Afaste-se do grupo.', drops: [{ item: 'botas_batedor', chance: 0.35 }, { item: 'seda_aranha', chance: 1, qty: 2 }] },
  morcego: { id: 'morcego', name: 'Morcego de Fuligem', sprite: 'm_morcego', hp: 30, atk: 13, def: 1, mov: 5, xp: 45, gold: 5, attack: 'rasante', behavior: 'flyer', fly: true, hint: 'Voa por cima dos vagonetes: os corredores não o seguram.', drops: [{ item: 'asa_morcego', chance: 0.4 }] },
  golem: { id: 'golem', name: 'Golem de Escória', sprite: 'm_golem_escoria', hp: 120, atk: 19, def: 5, mov: 2, xp: 175, gold: 32, attack: 'pancada', behavior: 'charger', boss: true, hint: 'Marca uma linha vermelha e investe no turno seguinte. Saia da linha — ou congele-o.', drops: [{ item: 'couraca_escoria', chance: 0.35 }, { item: 'fragmento_escoria', chance: 0.8 }] },
  sentinela: { id: 'sentinela', name: 'Sentinela de Pedra', sprite: 'm_sentinela', hp: 56, atk: 12, def: 5, mov: 3, xp: 70, gold: 12, attack: 'escudada', behavior: 'guard', hint: 'Fica colada num arqueiro: arqueiro protegido sofre metade do dano.', drops: [{ item: 'fragmento_escoria', chance: 0.25 }] },
  arqueiro: { id: 'arqueiro', name: 'Arqueiro Espectral', sprite: 'm_arqueiro_espectral', hp: 32, atk: 13, def: 1, mov: 3, xp: 60, gold: 10, attack: 'flecha', behavior: 'archer', hint: 'Atira de longe, mas precisa de linha de visão: os pilares bloqueiam as flechas (e os seus disparos).', drops: [{ item: 'cinza_espectral', chance: 0.4 }] },
  vigia: { id: 'vigia', name: 'Vigia do Eclipse', sprite: 'm_vigia', hp: 118, atk: 16, def: 3, mov: 3, xp: 220, gold: 48, attack: 'eclipse', behavior: 'warden', boss: true, hint: 'Corta em cruz a até 4 casas, se enxergar o alvo. Use os pilares para quebrar a mira.', drops: [{ item: 'anel_vigilia', chance: 0.35 }, { item: 'lasca_eclipse', chance: 0.6 }] },
  escoria_viva: { id: 'escoria_viva', name: 'Escória Viva', sprite: 'm_escoria_viva', hp: 58, atk: 17, def: 4, mov: 3, xp: 90, gold: 14, attack: 'jato_escoria', behavior: 'slag', fireproof: true, hint: 'Metal derretido que anda. Não sofre com a descarga do piso: luta em cima dele sem medo.', drops: [{ item: 'brasa_viva', chance: 0.45 }] },
  fagulha: { id: 'fagulha', name: 'Fagulha de Bronze', sprite: 'm_fagulha', hp: 40, atk: 17, def: 2, mov: 4, xp: 80, gold: 12, attack: 'fagulha', behavior: 'spark', fly: true, hint: 'Voa e atira faíscas de longe. Frágil: derrube primeiro.', drops: [{ item: 'brasa_viva', chance: 0.35 }, { item: 'bronze_partido', chance: 0.12 }] },
  ...catalogEnemies(),
  sino_partido: { id: 'sino_partido', name: 'O Sino Partido', sprite: 'bell_golem', hp: 260, atk: 22, def: 5, mov: 2, xp: 420, gold: 90, attack: 'badalo', behavior: 'bell', boss: true, fireproof: true, hint: 'Couraça de bronze: só sofre dano cheio exposto pela alavanca. Prepara a Badalada (marca as casas em volta) e resiste à provocação enquanto prepara.', drops: [{ item: 'bronze_partido', chance: 1, qty: 2 }, { item: 'lasca_eclipse', chance: 0.4 }] },
}

// Lia acompanha o nível do herói (no nível 9 ela é a mesma Lia de antes: 60 de vida, 13 de ataque, 4 de defesa)
export const LIA = { name: 'Lia', sprite: 'warrior', attack: 'golpe' as SpellId }
export const liaStats = (level: number) => ({ hp: 24 + 4 * level, atk: 4 + level, def: 2 + Math.floor(level / 4), mov: 3, mp: 9 })

// ------------------------------------------------------------------ regiões
export type RegionId = Exclude<BuiltinMapId, 'vila'>
export interface FirstClear {
  items: Record<string, number>
  classItems?: Partial<Record<Classe, Record<string, number>>>
  learn?: Partial<Record<Classe, SpellId[]>>
  recipes?: string[]
  gold: number
}
export interface RegionDef {
  id: RegionId
  name: string
  levels: [number, number]
  discover: string
  blurb: string
  map: MapId
  next: RegionId | null
  creatures: string[] // ids de ENEMIES que aparecem
  firstClear: FirstClear
  stages?: number // encontros em sequência (Fundição: dois curtos e o chefe)
  goal: string // objetivo do capítulo nesta região (a pista da marca do sino)
  zone?: ZoneId // zona do mapa-múndi (shared/catalog.ts)
  arena?: string // "Arena 1 de 3", "Arena do chefe"
  spawns?: Spawn[] // encontro montado a partir de dados (arenas do catálogo)
  reveals?: RegionId[] // regiões que a primeira vitória também revela (além de next): o Coração abre o Cemitério
}
// uma criatura do encontro: casas preferidas, tamanho mínimo do grupo, chance e chance de vir como elite
// alt: criatura elite que toma o lugar desta (só ao repetir a arena), com a chance altChance
// editor de mundo: first (só na primeira vez), lv (faixa de nível própria), respawn (volta N rodadas depois de cair) e
// area (casas de onde a criatura não sai)
export interface Spawn { id: string; at: [number, number][]; party?: number; chance?: number; repeat?: boolean; elite?: number; alt?: string; altChance?: number; first?: boolean; lv?: [number, number]; respawn?: number; area?: [number, number][] }
export const REGIONS: Record<RegionId, RegionDef> = {
  cripta: {
    id: 'cripta', name: 'Cripta do Sino', levels: [1, 3], map: 'cripta', next: 'trilha',
    discover: 'Aberta desde o início.',
    blurb: 'A sala do sino, com o canal e a ponte de tábuas. Quem atravessa a ponte escolhe onde a luta acontece.',
    creatures: ['esqueleto'],
    // 30 de ouro: dá para a primeira poção da Odete
    firstClear: { items: {}, classItems: { mago: { cajado_sino: 1 }, paladino: { espada_sino: 1 }, arqueiro: { arco_sino: 1 }, clerigo: { maca_sino: 1 }, assassino: { adaga_sino: 1 }, necromante: { cetro_sino: 1 } }, learn: { mago: ['lanca_gelo'] }, gold: 30 },
    goal: 'Chegue até o sino da Cripta e veja a marca no bronze',
  },
  bosque: {
    id: 'bosque', name: 'Clareira das Teias', levels: [12, 14], map: 'bosque', next: 'mina', zone: 'breu', arena: 'Arena extra',
    discover: 'Revelada ao vencer o Ancião no Coração do Breu.',
    blurb: 'Clareira entre árvores com um tronco caído no meio. Duas rotas contornam o tronco.',
    creatures: ['lobo', 'aranha', 'aranha_mae'],
    firstClear: { items: { talisma_musgo: 1 }, gold: 40 },
    goal: 'Abra caminho pelas teias até o casulo marcado no fundo da clareira',
  },
  // Bosque do Breu (fase 5): três arenas e a arena do chefe, montadas a partir do catálogo
  trilha: {
    id: 'trilha', name: 'Trilha das Raízes', levels: [2, 4], map: 'trilha', next: 'charco', zone: 'breu', arena: 'Arena 1 de 3',
    discover: 'Revelada pela primeira vitória na Cripta do Sino.',
    blurb: 'Uma trilha de terra entre árvores retorcidas. Ratos andam em bando e cercam quem fica sozinho.',
    creatures: ['rato_breu', 'lodo_musgo', 'goblin_batedor', 'javali_breu'],
    firstClear: { items: { pocao_vida: 1 }, gold: 25 },
    goal: 'Atravesse a trilha',
    spawns: [
      { id: 'rato_breu', at: [[1, 1], [0, 2], [2, 0]] },
      { id: 'rato_breu', at: [[6, 1], [7, 2], [5, 0]] },
      { id: 'lodo_musgo', at: [[4, 1], [3, 2], [4, 2]] },
      { id: 'goblin_batedor', at: [[2, 2], [5, 2], [3, 1]], party: 2 },
      { id: 'javali_breu', at: [[3, 0], [4, 0]], repeat: true, chance: 0.4, elite: 0.1 },
      { id: 'rato_breu', at: [[1, 0], [0, 1]], party: 3 },
      { id: 'goblin_batedor', at: [[6, 0], [7, 1]], party: 4 },
    ],
  },
  charco: {
    id: 'charco', name: 'Charco dos Vaga-lumes', levels: [4, 7], map: 'charco', next: 'ninho', zone: 'breu', arena: 'Arena 2 de 3',
    discover: 'Revelado ao atravessar a Trilha das Raízes.',
    blurb: 'Lama funda corta o caminho; só as pranchas atravessam. Vespas voam por cima de tudo.',
    creatures: ['vespa_breu', 'cobra_musgo', 'lodo_musgo', 'cogumelo_esporo', 'rei_lodo'],
    firstClear: { items: { pocao_vida: 1, pocao_mana: 1 }, gold: 40 },
    goal: 'Cruze o charco',
    spawns: [
      { id: 'cobra_musgo', at: [[1, 1], [2, 0]] },
      { id: 'vespa_breu', at: [[6, 0], [6, 1]] },
      { id: 'lodo_musgo', at: [[4, 1], [3, 1]], elite: 0.1, alt: 'rei_lodo', altChance: 0.25 },
      { id: 'lodo_musgo', at: [[2, 1], [5, 1]], party: 2 },
      { id: 'cogumelo_esporo', at: [[4, 0], [2, 0]], repeat: true, chance: 0.45 },
      { id: 'vespa_breu', at: [[5, 0], [7, 1]], party: 3 },
      { id: 'cobra_musgo', at: [[0, 1], [1, 0]], party: 4 },
    ],
  },
  ninho: {
    id: 'ninho', name: 'Ninho de Espinhos', levels: [7, 9], map: 'ninho', next: 'coracao', zone: 'breu', arena: 'Arena 3 de 3',
    discover: 'Revelado ao cruzar o Charco dos Vaga-lumes.',
    blurb: 'Ruínas tomadas por espinheiros. Bocas enraizadas guardam a passagem e o xamã conjura de trás dos pilares.',
    creatures: ['boca_espinhos', 'raiz_viva', 'xama_breu', 'goblin_batedor', 'goblin_chefe'],
    firstClear: { items: { pocao_vida: 1 }, gold: 60 },
    goal: 'Abra caminho até o Coração',
    spawns: [
      { id: 'boca_espinhos', at: [[3, 1], [4, 1]] },
      { id: 'xama_breu', at: [[5, 0], [2, 0]] },
      { id: 'raiz_viva', at: [[5, 1], [2, 1], [6, 0]], party: 2 },
      { id: 'goblin_batedor', at: [[1, 2], [6, 2], [0, 2]], elite: 0.12, alt: 'goblin_chefe', altChance: 0.2 },
      { id: 'goblin_batedor', at: [[7, 2], [6, 2]], party: 3 },
      { id: 'boca_espinhos', at: [[0, 2], [1, 1]], party: 4 },
    ],
  },
  coracao: {
    id: 'coracao', name: 'Coração do Breu', levels: [10, 10], map: 'coracao', next: 'bosque', reveals: ['lapides'], zone: 'breu', arena: 'Arena do chefe',
    discover: 'Revelado ao atravessar o Ninho de Espinhos.',
    blurb: 'O tronco oco onde o Breu nasce. O Ancião esmaga as raízes em volta e chama brotos do chão.',
    creatures: ['anciao_breu', 'broto', 'cogumelo_esporo', 'raiz_viva'],
    firstClear: { items: { amuleto_breu: 1 }, learn: { mago: ['meteoro'], arqueiro: ['flecha_venenosa'] }, gold: 120 },
    goal: 'Derrote o Ancião do Breu',
    spawns: [
      { id: 'anciao_breu', at: [[3, 1], [4, 1], [4, 2]] },
      { id: 'broto', at: [[2, 2], [1, 2]] },
      { id: 'broto', at: [[5, 2], [6, 2]], party: 2 },
      { id: 'cogumelo_esporo', at: [[1, 1], [6, 1]], party: 3 },
      { id: 'raiz_viva', at: [[2, 1], [5, 1]], party: 4 },
    ],
  },
  // ---------------------------------------------------------------- Deserto dos Reis Perdidos (zona 6, níveis 51–60)
  dunas: {
    id: 'dunas', name: 'Dunas Escaldantes', levels: [51, 54], map: 'dunas', next: 'oasis', zone: 'deserto', arena: 'Arena 1 de 3',
    discover: 'Revelada pela vitória sobre o Wyrm, no Ninho do Wyrm.',
    blurb: 'Do outro lado das montanhas, o sol queima as dunas. Chacais cercam pelos lados e o lanceiro atira de trás das rochas.',
    creatures: ['chacal_areia', 'lanceiro_duna', 'guardiao_alado', 'escorpiao_gigante'],
    firstClear: { items: { pocao_vida: 2, pocao_mana: 1 }, gold: 330 },
    goal: 'Atravesse as dunas escaldantes',
    spawns: [
      { id: 'chacal_areia', at: [[1, 1], [0, 1], [1, 2]] },
      { id: 'chacal_areia', at: [[6, 1], [7, 1], [6, 2]] },
      { id: 'lanceiro_duna', at: [[4, 0], [3, 0], [5, 0]] },
      { id: 'guardiao_alado', at: [[2, 0], [5, 1]], party: 2 },
      { id: 'escorpiao_gigante', at: [[3, 2], [4, 2]], repeat: true, chance: 0.3, elite: 0.1 },
      { id: 'chacal_areia', at: [[0, 2], [7, 2]], party: 3 },
      { id: 'lanceiro_duna', at: [[1, 0], [6, 0]], party: 4 },
    ],
  },
  oasis: {
    id: 'oasis', name: 'Oásis Seco', levels: [54, 57], map: 'oasis', next: 'galeria', zone: 'deserto', arena: 'Arena 2 de 3',
    discover: 'Revelado ao atravessar as Dunas Escaldantes.',
    blurb: 'A última água do deserto, cercada de palmeiras. O anúbio guarda a margem, a múmia prende as pernas de quem passa e só se contorna o lago pelos lados.',
    creatures: ['sentinela_anubio', 'mumia', 'chacal_areia', 'minotauro_tumba', 'escorpiao_gigante', 'golem_arenito'],
    firstClear: { items: { pocao_vida: 2 }, gold: 380 },
    goal: 'Atravesse o oásis seco',
    spawns: [
      { id: 'sentinela_anubio', at: [[3, 1], [4, 1]], elite: 0.1, alt: 'golem_arenito', altChance: 0.25 },
      { id: 'chacal_areia', at: [[1, 1], [2, 1]] },
      { id: 'mumia', at: [[6, 1], [5, 1]] },
      { id: 'minotauro_tumba', at: [[6, 2], [7, 2]], repeat: true, chance: 0.2, elite: 0.1 },
      { id: 'escorpiao_gigante', at: [[0, 1], [7, 1]], party: 3 },
      { id: 'lanceiro_duna', at: [[1, 0], [6, 0]], party: 4 },
      { id: 'guardiao_alado', at: [[2, 0], [5, 0]], party: 4 },
    ],
  },
  galeria: {
    id: 'galeria', name: 'Galeria das Tumbas', levels: [57, 59], map: 'galeria', next: 'camara', zone: 'deserto', arena: 'Arena 3 de 3',
    discover: 'Revelada ao atravessar o Oásis Seco.',
    blurb: 'Debaixo da areia, uma galeria de sarcófagos corta um rio de areia movediça; só as lajes atravessam. O embalsamador cura os mortos e a alma real amaldiçoa de longe.',
    creatures: ['elemental_areia', 'embalsamador', 'alma_real', 'minotauro_tumba', 'chacal_areia', 'rainha_areias'],
    firstClear: { items: { pocao_vida: 2, pocao_mana: 1 }, gold: 430 },
    goal: 'Cruze a galeria das tumbas',
    spawns: [
      { id: 'elemental_areia', at: [[3, 2], [4, 2]] },
      { id: 'alma_real', at: [[5, 0], [2, 0]], elite: 0.1, alt: 'rainha_areias', altChance: 0.25 },
      { id: 'embalsamador', at: [[2, 1], [3, 1]] },
      { id: 'minotauro_tumba', at: [[6, 1], [7, 1]], repeat: true, chance: 0.25 },
      { id: 'chacal_areia', at: [[1, 1], [0, 1]], party: 2 },
      { id: 'chacal_areia', at: [[7, 2], [5, 2]], party: 3 },
      { id: 'alma_real', at: [[1, 0], [6, 0]], party: 4 },
    ],
  },
  camara: {
    id: 'camara', name: 'Câmara do Faraó', levels: [60, 60], map: 'camara', next: null, zone: 'deserto', arena: 'Arena do chefe',
    discover: 'Revelada ao cruzar a Galeria das Tumbas.',
    blurb: 'No fundo da pirâmide, entre obeliscos e o trono vazio, o Faraó Sem Nome acorda. Quando ergue o cetro, o sol negro corta as diagonais em volta dele: os obeliscos são o único abrigo.',
    creatures: ['farao_sem_nome', 'areia_viva', 'chacal_areia', 'lanceiro_duna', 'sentinela_anubio', 'embalsamador'],
    firstClear: { items: { ankh_farao: 1 }, gold: 640 },
    goal: 'Derrote o Faraó Sem Nome',
    spawns: [
      { id: 'farao_sem_nome', at: [[4, 2], [3, 1], [4, 1]] },
      { id: 'chacal_areia', at: [[1, 1], [0, 1]] },
      { id: 'lanceiro_duna', at: [[6, 1], [7, 1]], party: 2 },
      { id: 'sentinela_anubio', at: [[2, 1], [5, 1]], party: 3 },
      { id: 'embalsamador', at: [[0, 2], [7, 2]], party: 4 },
    ],
  },
  // ---------------------------------------------------------------- Montanhas do Inverno Eterno (zona 5, níveis 41–50)
  passo: {
    id: 'passo', name: 'Passo da Nevasca', levels: [41, 44], map: 'passo', next: 'fortim', zone: 'inverno', arena: 'Arena 1 de 3',
    discover: 'Revelado pela vitória sobre a Hidra, no Covil da Hidra.',
    blurb: 'A trilha sobe do pântano para a neve entre pinheiros soterrados. Lobos cercam pelos lados e o kobold atira de trás das rochas.',
    creatures: ['lobo_nevasca', 'kobold_geada', 'gargula_geleira', 'alce_montanha'],
    firstClear: { items: { pocao_vida: 2, pocao_mana: 1 }, gold: 220 },
    goal: 'Atravesse o passo da nevasca',
    spawns: [
      { id: 'lobo_nevasca', at: [[1, 1], [0, 1], [1, 2]] },
      { id: 'lobo_nevasca', at: [[6, 1], [7, 1], [6, 2]] },
      { id: 'kobold_geada', at: [[4, 0], [3, 0], [5, 0]] },
      { id: 'gargula_geleira', at: [[2, 0], [5, 1]], party: 2 },
      { id: 'alce_montanha', at: [[3, 2], [4, 2]], repeat: true, chance: 0.4, elite: 0.1 },
      { id: 'lobo_nevasca', at: [[0, 2], [7, 2]], party: 3 },
      { id: 'kobold_geada', at: [[1, 0], [6, 0]], party: 4 },
    ],
  },
  fortim: {
    id: 'fortim', name: 'Fortim Soterrado', levels: [44, 47], map: 'fortim', next: 'geleira', zone: 'inverno', arena: 'Arena 2 de 3',
    discover: 'Revelado ao atravessar o Passo da Nevasca.',
    blurb: 'As muralhas de um fortim velho, quase todo enterrado na neve. A sentinela ainda guarda o posto, o elemental sopra gelo e os braseiros são o único calor.',
    creatures: ['sentinela_congelada', 'elemental_nevasca', 'lobo_nevasca', 'tigre_neves', 'kobold_geada', 'golem_gelo'],
    firstClear: { items: { pocao_vida: 2 }, gold: 260 },
    goal: 'Atravesse o fortim soterrado',
    spawns: [
      { id: 'sentinela_congelada', at: [[3, 1], [4, 1]], elite: 0.1, alt: 'golem_gelo', altChance: 0.25 },
      { id: 'lobo_nevasca', at: [[4, 0], [3, 0]] },
      { id: 'elemental_nevasca', at: [[6, 1], [1, 1]] },
      { id: 'tigre_neves', at: [[6, 2], [1, 2]], repeat: true, chance: 0.4, elite: 0.1 },
      { id: 'lobo_nevasca', at: [[0, 1], [7, 1]], party: 3 },
      { id: 'kobold_geada', at: [[1, 0], [6, 0]], party: 4 },
      { id: 'gargula_geleira', at: [[2, 0], [5, 0]], party: 4 },
    ],
  },
  geleira: {
    id: 'geleira', name: 'Geleira Partida', levels: [47, 49], map: 'geleira', next: 'pico', zone: 'inverno', arena: 'Arena 3 de 3',
    discover: 'Revelada ao atravessar o Fortim Soterrado.',
    blurb: 'A geleira rachou de lado a lado; só as pontes de corda atravessam o vazio. O xamã cura quem sangra, a serpe voa por cima do abismo e o yeti espera do outro lado.',
    creatures: ['yeti', 'xama_geada', 'serpe_glacial', 'tigre_neves', 'lobo_nevasca', 'arauto_inverno'],
    firstClear: { items: { pocao_vida: 2, pocao_mana: 1 }, gold: 300 },
    goal: 'Cruze a geleira partida',
    spawns: [
      { id: 'yeti', at: [[3, 2], [4, 2]] },
      { id: 'serpe_glacial', at: [[4, 0], [5, 0]], elite: 0.1, alt: 'arauto_inverno', altChance: 0.25 },
      { id: 'xama_geada', at: [[2, 1], [3, 1]] },
      { id: 'tigre_neves', at: [[6, 1], [7, 1]], repeat: true, chance: 0.25 },
      { id: 'lobo_nevasca', at: [[1, 1], [0, 1]], party: 2 },
      { id: 'lobo_nevasca', at: [[6, 2], [7, 2]], party: 3 },
      { id: 'serpe_glacial', at: [[1, 0], [6, 0]], party: 4 },
    ],
  },
  pico: {
    id: 'pico', name: 'Ninho do Wyrm', levels: [50, 50], map: 'pico', next: null, reveals: ['dunas'], zone: 'inverno', arena: 'Arena do chefe',
    discover: 'Revelado ao cruzar a Geleira Partida.',
    blurb: 'No alto do pico, entre o portão em ruínas e os pilares de gelo, o Wyrm dorme enrolado. Quando abre as asas, a nevasca varre um anel em volta dele: os pilares e pinheiros são o único abrigo.',
    creatures: ['wyrm_gelo', 'gelo_vivo', 'kobold_geada', 'lobo_nevasca', 'sentinela_congelada', 'xama_geada'],
    firstClear: { items: { amuleto_wyrm: 1 }, gold: 480 },
    goal: 'Derrote o Wyrm de Gelo',
    spawns: [
      { id: 'wyrm_gelo', at: [[3, 1], [4, 1], [4, 2]] },
      { id: 'lobo_nevasca', at: [[1, 1], [0, 1]] },
      { id: 'kobold_geada', at: [[6, 1], [7, 1]], party: 2 },
      { id: 'sentinela_congelada', at: [[2, 2], [5, 2]], party: 3 },
      { id: 'xama_geada', at: [[0, 2], [7, 2]], party: 4 },
    ],
  },
  // ---------------------------------------------------------------- Pântano da Corrupção (zona 4, níveis 31–40)
  brejo: {
    id: 'brejo', name: 'Brejo das Febres', levels: [31, 34], map: 'brejo', next: 'mangue', zone: 'pantano', arena: 'Arena 1 de 3',
    discover: 'Revelado pela vitória sobre o Colosso, na Câmara do Colosso.',
    blurb: 'A saída das minas desce para um brejo de água parada e árvores mortas. Duendes saem da lama pelos lados e a larva cospe ácido.',
    creatures: ['duende_lodo', 'larva_brejo', 'abutre_carniceiro', 'tartaruga_musgosa'],
    firstClear: { items: { pocao_vida: 2, pocao_mana: 1 }, gold: 180 },
    goal: 'Atravesse o brejo das febres',
    spawns: [
      { id: 'duende_lodo', at: [[1, 1], [0, 1], [1, 0]] },
      { id: 'duende_lodo', at: [[6, 1], [7, 1], [5, 1]] },
      { id: 'larva_brejo', at: [[5, 0], [2, 0], [6, 2]] },
      { id: 'abutre_carniceiro', at: [[2, 2], [3, 2]], party: 2 },
      { id: 'tartaruga_musgosa', at: [[5, 2], [6, 2]], repeat: true, chance: 0.4, elite: 0.1 },
      { id: 'duende_lodo', at: [[6, 2], [0, 2]], party: 3 },
      { id: 'larva_brejo', at: [[1, 0], [2, 0]], party: 4 },
    ],
  },
  mangue: {
    id: 'mangue', name: 'Mangue Afogado', levels: [34, 37], map: 'mangue', next: 'fossa', zone: 'pantano', arena: 'Arena 2 de 3',
    discover: 'Revelado ao atravessar o Brejo das Febres.',
    blurb: 'Um canal largo de água preta corta o mangue; só as passarelas atravessam. A flor-cadáver vigia a margem e a alma afogada atira de trás das árvores.',
    creatures: ['flor_cadaver', 'alma_afogada', 'lagarto_brejo', 'tartaruga_musgosa', 'abutre_carniceiro', 'tronco_afogado'],
    firstClear: { items: { pocao_vida: 2 }, gold: 220 },
    goal: 'Cruze o mangue afogado',
    spawns: [
      { id: 'flor_cadaver', at: [[4, 1], [4, 2]] },
      { id: 'alma_afogada', at: [[4, 0], [3, 0]] },
      { id: 'lagarto_brejo', at: [[6, 1], [7, 1]] },
      { id: 'tartaruga_musgosa', at: [[2, 1], [0, 2]], repeat: true, chance: 0.3, elite: 0.1, alt: 'tronco_afogado', altChance: 0.25 },
      { id: 'duende_lodo', at: [[0, 1], [7, 0]], party: 3 },
      { id: 'larva_brejo', at: [[6, 2], [0, 0]], party: 4 },
      { id: 'abutre_carniceiro', at: [[1, 0], [6, 0]], party: 4 },
    ],
  },
  fossa: {
    id: 'fossa', name: 'Fossa Pestilenta', levels: [37, 39], map: 'fossa', next: 'covil', zone: 'pantano', arena: 'Arena 3 de 3',
    discover: 'Revelada ao cruzar o Mangue Afogado.',
    blurb: 'Poças que borbulham veneno entre totens de crânios. A mandrágora cura quem apodrece e o xamã lança pragas de longe.',
    creatures: ['bruto_charco', 'xama_podridao', 'mandragora', 'flor_cadaver', 'duende_lodo', 'sacerdote_corrupcao'],
    firstClear: { items: { pocao_vida: 2, pocao_mana: 1 }, gold: 260 },
    goal: 'Atravesse a fossa pestilenta',
    spawns: [
      { id: 'bruto_charco', at: [[3, 2], [5, 2]] },
      { id: 'xama_podridao', at: [[4, 0], [5, 0]], elite: 0.1, alt: 'sacerdote_corrupcao', altChance: 0.25 },
      { id: 'mandragora', at: [[5, 1], [4, 1]] },
      { id: 'flor_cadaver', at: [[6, 2], [7, 2]], repeat: true, chance: 0.5 },
      { id: 'duende_lodo', at: [[1, 1], [3, 1]], party: 2 },
      { id: 'duende_lodo', at: [[0, 1], [2, 0]], party: 3 },
      { id: 'xama_podridao', at: [[1, 0], [5, 0]], party: 4 },
    ],
  },
  covil: {
    id: 'covil', name: 'Covil da Hidra', levels: [40, 40], map: 'covil', next: null, reveals: ['passo'], zone: 'pantano', arena: 'Arena do chefe',
    discover: 'Revelado ao atravessar a Fossa Pestilenta.',
    blurb: 'A Hidra Podre dorme embaixo da palafita em ruínas. Quando acorda, golfa uma faixa de veneno à frente: as árvores mortas são o único abrigo.',
    creatures: ['hidra_podre', 'bolha_lodo', 'duende_lodo', 'tartaruga_musgosa', 'mandragora'],
    firstClear: { items: { amuleto_hidra: 1 }, gold: 400 },
    goal: 'Derrote a Hidra Podre',
    spawns: [
      { id: 'hidra_podre', at: [[3, 1], [4, 1], [4, 2]] },
      { id: 'duende_lodo', at: [[1, 1], [0, 1]] },
      { id: 'duende_lodo', at: [[6, 1], [7, 1]], party: 2 },
      { id: 'tartaruga_musgosa', at: [[2, 2], [5, 2]], party: 3 },
      { id: 'mandragora', at: [[0, 2], [7, 2]], party: 4 },
    ],
  },
  // ---------------------------------------------------------------- Minas de Cristal (zona 3, níveis 21–30)
  veios: {
    id: 'veios', name: 'Galeria dos Veios', levels: [21, 24], map: 'veios', next: 'fenda', zone: 'cristal', arena: 'Arena 1 de 3',
    discover: 'Revelada pela vitória sobre o Guardião, no Mausoléu.',
    blurb: 'Uma galeria escorada com madeira e cortada por trilhos. Kobolds cercam pelos lados e o fundibulário atira de trás dos cristais.',
    creatures: ['kobold_mineiro', 'kobold_atirador', 'morcego_prisma', 'tatu_quartzo'],
    firstClear: { items: { pocao_vida: 2, pocao_mana: 1 }, gold: 140 },
    goal: 'Atravesse a galeria dos veios',
    spawns: [
      { id: 'kobold_mineiro', at: [[1, 1], [0, 1], [1, 0]] },
      { id: 'kobold_mineiro', at: [[6, 1], [7, 1], [5, 0]] },
      { id: 'kobold_atirador', at: [[3, 0], [3, 1], [5, 2]] },
      { id: 'morcego_prisma', at: [[5, 1], [3, 2]], party: 2 },
      { id: 'tatu_quartzo', at: [[2, 2], [4, 1]], repeat: true, chance: 0.4, elite: 0.1 },
      { id: 'kobold_mineiro', at: [[7, 2], [0, 2]], party: 3 },
      { id: 'kobold_atirador', at: [[1, 0], [5, 0]], party: 4 },
    ],
  },
  fenda: {
    id: 'fenda', name: 'Fenda Prismática', levels: [24, 27], map: 'fenda', next: 'geodo', zone: 'cristal', arena: 'Arena 2 de 3',
    discover: 'Revelada ao atravessar a Galeria dos Veios.',
    blurb: 'Uma fenda sem fundo corta a caverna; só as tábuas atravessam. A drusa vigia a passagem e o lagarto marca a linha da corrida.',
    creatures: ['escorpiao_galeria', 'drusa_viva', 'lagarto_cristal', 'tatu_quartzo', 'morcego_prisma', 'golem_safira'],
    firstClear: { items: { pocao_vida: 2 }, gold: 170 },
    goal: 'Cruze a fenda prismática',
    spawns: [
      { id: 'drusa_viva', at: [[3, 2], [4, 2]] },
      { id: 'escorpiao_galeria', at: [[1, 0], [0, 1]] },
      { id: 'lagarto_cristal', at: [[6, 0], [5, 0]] },
      { id: 'tatu_quartzo', at: [[6, 1], [7, 2]], repeat: true, chance: 0.4, elite: 0.1, alt: 'golem_safira', altChance: 0.25 },
      { id: 'morcego_prisma', at: [[0, 2], [7, 1]], party: 2 },
      { id: 'escorpiao_galeria', at: [[5, 2], [0, 1]], party: 3 },
      { id: 'morcego_prisma', at: [[1, 0], [6, 0]], party: 4 },
    ],
  },
  geodo: {
    id: 'geodo', name: 'Lago do Geodo', levels: [27, 29], map: 'geodo', next: 'colosso', zone: 'cristal', arena: 'Arena 3 de 3',
    discover: 'Revelado ao cruzar a Fenda Prismática.',
    blurb: 'Um lago subterrâneo acende os cristais por baixo. O lapidador conserta quem racha e o elemental dispara de longe.',
    creatures: ['elemental_cristal', 'lapidador', 'minerador_corrompido', 'drusa_viva', 'kobold_mineiro', 'matriz_cristal'],
    firstClear: { items: { pocao_vida: 2, pocao_mana: 1 }, gold: 210 },
    goal: 'Atravesse a margem do lago',
    spawns: [
      { id: 'minerador_corrompido', at: [[4, 2], [3, 2]] },
      { id: 'elemental_cristal', at: [[6, 0], [5, 0]], elite: 0.1, alt: 'matriz_cristal', altChance: 0.25 },
      { id: 'lapidador', at: [[6, 1], [7, 1]] },
      { id: 'drusa_viva', at: [[3, 1], [7, 2]] },
      { id: 'kobold_mineiro', at: [[2, 2], [4, 1]], party: 2 },
      { id: 'kobold_mineiro', at: [[6, 2], [3, 0]], party: 3 },
      { id: 'elemental_cristal', at: [[5, 0], [7, 1]], party: 4 },
    ],
  },
  colosso: {
    id: 'colosso', name: 'Câmara do Colosso', levels: [30, 30], map: 'colosso', next: null, reveals: ['brejo'], zone: 'cristal', arena: 'Arena do chefe',
    discover: 'Revelada ao atravessar o Lago do Geodo.',
    blurb: 'O Colosso dorme ao lado do geodo gigante. Quando acorda, risca uma cruz de luz pelo chão: os cristais altos são o único abrigo.',
    creatures: ['colosso_quartzo', 'gosma_quartzo', 'kobold_mineiro', 'tatu_quartzo', 'lapidador'],
    firstClear: { items: { amuleto_colosso: 1 }, gold: 320 },
    goal: 'Derrote o Colosso de Quartzo',
    spawns: [
      { id: 'colosso_quartzo', at: [[3, 1], [4, 1], [4, 2]] },
      { id: 'kobold_mineiro', at: [[2, 1], [1, 1]] },
      { id: 'kobold_mineiro', at: [[5, 1], [6, 1]], party: 2 },
      { id: 'tatu_quartzo', at: [[2, 2], [5, 2]], party: 3 },
      { id: 'lapidador', at: [[0, 1], [7, 1]], party: 4 },
    ],
  },
  // ---------------------------------------------------------------- Cemitério dos Esquecidos (zona 2, níveis 11–20)
  lapides: {
    id: 'lapides', name: 'Campo das Lápides', levels: [11, 13], map: 'lapides', next: 'capela', zone: 'cemiterio', arena: 'Arena 1 de 3',
    discover: 'Revelado pela vitória sobre o Ancião, no Coração do Breu.',
    blurb: 'Fileiras de lápides tortas sob a névoa. Esqueletos se espalham para cercar e os morcegos bebem de quem sangra.',
    creatures: ['esqueleto_errante', 'morto_inquieto', 'morcego_sangue', 'escudeiro_ossos'],
    firstClear: { items: { pocao_vida: 2 }, gold: 80 },
    goal: 'Atravesse o campo das lápides',
    spawns: [
      { id: 'esqueleto_errante', at: [[1, 1], [0, 2], [1, 0]] },
      { id: 'esqueleto_errante', at: [[7, 1], [6, 2], [5, 0]] },
      { id: 'morto_inquieto', at: [[3, 1], [3, 2], [4, 2]] },
      { id: 'morcego_sangue', at: [[4, 0], [5, 1]], party: 2 },
      { id: 'escudeiro_ossos', at: [[3, 0], [2, 2]], repeat: true, chance: 0.4, elite: 0.1 },
      { id: 'morto_inquieto', at: [[5, 2], [7, 2]], party: 3 },
      { id: 'morcego_sangue', at: [[0, 1], [4, 1]], party: 4 },
    ],
  },
  capela: {
    id: 'capela', name: 'Capela Profanada', levels: [13, 16], map: 'capela', next: 'ossario', zone: 'cemiterio', arena: 'Arena 2 de 3',
    discover: 'Revelada ao atravessar o Campo das Lápides.',
    blurb: 'Bancos virados e um altar manchado. A cultista reza pelos mortos e o escudeiro não sai do lado dela.',
    creatures: ['cultista_veu', 'escudeiro_ossos', 'alma_penada', 'espectro', 'esqueleto_errante', 'cavaleiro_ossudo'],
    firstClear: { items: { pocao_vida: 1, pocao_mana: 1 }, gold: 100 },
    goal: 'Retome a capela',
    spawns: [
      { id: 'cultista_veu', at: [[1, 0], [6, 0]] },
      { id: 'escudeiro_ossos', at: [[2, 1], [5, 1]], elite: 0.1, alt: 'cavaleiro_ossudo', altChance: 0.25 },
      { id: 'alma_penada', at: [[6, 1], [7, 2]] },
      { id: 'espectro', at: [[4, 1], [3, 1]] },
      { id: 'esqueleto_errante', at: [[0, 2], [1, 1]], party: 2 },
      { id: 'alma_penada', at: [[2, 2], [7, 1]], party: 3 },
      { id: 'esqueleto_errante', at: [[5, 2], [0, 1]], party: 4 },
    ],
  },
  ossario: {
    id: 'ossario', name: 'Ossário', levels: [16, 19], map: 'ossario', next: 'mausoleu', zone: 'cemiterio', arena: 'Arena 3 de 3',
    discover: 'Revelado ao retomar a Capela Profanada.',
    blurb: 'Uma vala de ossos corta o caminho; só as tábuas atravessam. A gárgula vigia a passagem e o ossomante atira de trás.',
    creatures: ['ossomante', 'gargula', 'carnical', 'cultista_veu', 'morcego_sangue', 'sacerdote_necrofago'],
    firstClear: { items: { pocao_vida: 2 }, gold: 130 },
    goal: 'Cruze a vala até o mausoléu',
    spawns: [
      { id: 'ossomante', at: [[3, 0], [4, 0]] },
      { id: 'gargula', at: [[2, 2], [5, 2]] },
      { id: 'carnical', at: [[4, 1], [3, 1]] },
      { id: 'cultista_veu', at: [[1, 0], [6, 0]], elite: 0.1, alt: 'sacerdote_necrofago', altChance: 0.25 },
      { id: 'morcego_sangue', at: [[7, 1], [0, 1]], party: 2 },
      { id: 'esqueleto_errante', at: [[0, 2], [7, 2]], party: 3 },
      { id: 'gargula', at: [[5, 2], [4, 2]], party: 4 },
    ],
  },
  mausoleu: {
    id: 'mausoleu', name: 'Mausoléu do Guardião', levels: [20, 20], map: 'mausoleu', next: null, reveals: ['veios'], zone: 'cemiterio', arena: 'Arena do chefe',
    discover: 'Revelado ao cruzar o Ossário.',
    blurb: 'A porta do mausoléu está aberta. O Guardião marca o chão em volta de quem estiver na mira e ergue os mortos das covas.',
    creatures: ['guardiao_lapides', 'morto_inquieto', 'escudeiro_ossos', 'cultista_veu'],
    firstClear: { items: { amuleto_lapides: 1 }, gold: 220 },
    goal: 'Derrote o Guardião das Lápides',
    spawns: [
      { id: 'guardiao_lapides', at: [[3, 1], [4, 1], [4, 2]] },
      { id: 'morto_inquieto', at: [[2, 2], [1, 1]] },
      { id: 'morto_inquieto', at: [[5, 2], [6, 1]], party: 2 },
      { id: 'escudeiro_ossos', at: [[1, 1], [6, 1]], party: 3 },
      { id: 'cultista_veu', at: [[0, 1], [7, 1]], party: 4 },
    ],
  },
  mina: {
    id: 'mina', name: 'Mina das Cinzas', levels: [15, 18], map: 'mina', next: 'ruinas',
    discover: 'Revelada pela primeira vitória manual no Bosque do Breu.',
    blurb: 'Trilhos e vagonetes formam corredores estreitos. Bom para investidas — as do golem também.',
    creatures: ['morcego', 'golem'],
    firstClear: { items: { amuleto_brasa: 1 }, gold: 60 },
    goal: 'Vença sem ser atingido pela investida do golem',
  },
  ruinas: {
    id: 'ruinas', name: 'Ruínas da Vigília', levels: [19, 22], map: 'ruinas', next: null,
    discover: 'Reveladas pela primeira vitória manual na Mina das Cinzas.',
    blurb: 'Pátio de pilares partidos. Cada pilar corta a linha de visão: escolha o lado por onde contornar.',
    creatures: ['sentinela', 'arqueiro', 'vigia'],
    firstClear: { items: {}, classItems: { mago: { cajado_vigia: 1 }, paladino: { espada_vigilia: 1 }, arqueiro: { arco_vigilia: 1 }, clerigo: { maca_vigilia: 1 }, assassino: { adaga_vigilia: 1 }, necromante: { cetro_vigilia: 1 } }, gold: 90 },
    goal: 'Use os pilares: vença sem ser atingido pela Lâmina do Eclipse',
  },
  fundicao: {
    id: 'fundicao', name: 'Fundição do Sino Partido', levels: [23, 30], map: 'fundicao', next: null, stages: 3,
    discover: 'Revelada quando a oficina descobre de onde vem a marca do sino.',
    blurb: 'Pisos de fundição acendem uma rodada antes da descarga. Saia da área ou opere uma alavanca para abrir uma faixa segura. Dois encontros curtos e o chefe.',
    creatures: ['escoria_viva', 'fagulha', 'sino_partido'],
    firstClear: { items: { bronze_partido: 2 }, recipes: ['badalo_partido'], gold: 150 },
    goal: 'Derrote o Sino Partido',
  },
}
export const REGION_ORDER: RegionId[] = ['cripta', 'trilha', 'charco', 'ninho', 'coracao', 'lapides', 'capela', 'ossario', 'mausoleu', 'veios', 'fenda', 'geodo', 'colosso', 'brejo', 'mangue', 'fossa', 'covil', 'passo', 'fortim', 'geleira', 'pico', 'dunas', 'oasis', 'galeria', 'camara', 'bosque', 'mina', 'ruinas', 'fundicao']
export const BREU_ARENAS: RegionId[] = ['trilha', 'charco', 'ninho', 'coracao']
export const CEMITERIO_ARENAS: RegionId[] = ['lapides', 'capela', 'ossario', 'mausoleu']
export const CRISTAL_ARENAS: RegionId[] = ['veios', 'fenda', 'geodo', 'colosso']
export const PANTANO_ARENAS: RegionId[] = ['brejo', 'mangue', 'fossa', 'covil']
export const INVERNO_ARENAS: RegionId[] = ['passo', 'fortim', 'geleira', 'pico']
export const DESERTO_ARENAS: RegionId[] = ['dunas', 'oasis', 'galeria', 'camara']
// tudo o que a primeira vitória numa região revela
export const unlocksOf = (r: RegionId): RegionId[] => [...(REGIONS[r].next ? [REGIONS[r].next!] : []), ...(REGIONS[r].reveals ?? [])]
export const levelsLabel = (l: [number, number]) => (l[0] === l[1] ? 'Nível ' + l[0] : 'Níveis ' + l.join('–'))
// grupo do quadro de caças: prólogo, zona do mapa-múndi ou o capítulo do sino (regiões de antes da fase 5)
export const regionGroup = (r: RegionId) => {
  if (r === 'cripta') return 'Prólogo'
  const z = REGIONS[r].zone
  return z && REGIONS[r].arena !== 'Arena extra' ? `${ZONE_BY_ID[z].name} · ${levelsLabel(ZONE_BY_ID[z].levels)}` : 'Capítulo do Sino Partido'
}
export const PISTA_REGIONS: RegionId[] = ['cripta', 'bosque', 'mina', 'ruinas']
export const patrolKey = (r: RegionId) => `${r}_patrulha`
export const regionName = (id: string) => (id.endsWith('_patrulha') ? 'Patrulha: ' + (REGIONS[id.replace('_patrulha', '') as RegionId]?.name ?? id) : REGIONS[id as RegionId]?.name ?? id)
export const firstClearItems = (r: RegionId, classe: Classe) => ({ ...REGIONS[r].firstClear.items, ...(REGIONS[r].firstClear.classItems?.[classe] ?? {}) })
export const firstClearLearn = (r: RegionId, classe: Classe) => REGIONS[r].firstClear.learn?.[classe] ?? []

// o que o quadro de caças mostra como possível drop: a união das tabelas das criaturas da região
export function regionDrops(r: RegionId) {
  const out: { item: string; chance: number; from: string; qty: number }[] = []
  for (const eid of REGIONS[r].creatures) for (const d of ENEMIES[eid].drops) out.push({ item: d.item, chance: d.chance, from: ENEMIES[eid].name, qty: d.qty ?? 1 })
  return out
}
// onde conseguir um material: regiões cujas criaturas o derrubam
export function sourcesOf(item: string): { region: RegionId; from: string; chance: number }[] {
  const out: { region: RegionId; from: string; chance: number }[] = []
  for (const r of REGION_ORDER) for (const d of regionDrops(r)) if (d.item === item) out.push({ region: r, from: d.from, chance: d.chance })
  return out
}

// ------------------------------------------------------------------ oficina (receitas)
export interface Recipe { id: string; result: string; mats: Record<string, number>; gold: number; known: boolean; note?: string }
export const RECIPES: Recipe[] = [
  { id: 'cajado_costela', result: 'cajado_costela', mats: { costela_antiga: 4, seda_aranha: 2 }, gold: 30, known: true },
  { id: 'espada_runica', result: 'espada_runica', mats: { cranio_runico: 1, costela_antiga: 3 }, gold: 30, known: true },
  { id: 'arco_seda', result: 'arco_seda', mats: { seda_aranha: 3, costela_antiga: 2 }, gold: 30, known: true },
  { id: 'relicario_osso', result: 'relicario_osso', mats: { costela_antiga: 3, pele_lobo: 2 }, gold: 30, known: true },
  { id: 'adaga_seda', result: 'adaga_seda', mats: { seda_aranha: 2, pele_lobo: 2 }, gold: 30, known: true },
  { id: 'cetro_costela', result: 'cetro_costela', mats: { costela_antiga: 4, cranio_runico: 1 }, gold: 30, known: true },
  { id: 'amuleto_tecelao', result: 'amuleto_tecelao', mats: { seda_aranha: 3, costela_antiga: 2 }, gold: 40, known: true, note: 'Bom para o Bosque sozinho: as teias deixam de prender.' },
  { id: 'broche_escolta', result: 'broche_escolta', mats: { cranio_runico: 1, fragmento_escoria: 1, pele_lobo: 1 }, gold: 40, known: true, note: 'Bom em grupo: andar até um aliado vira escudo.' },
  { id: 'badalo_partido', result: 'badalo_partido', mats: { bronze_partido: 2, lasca_eclipse: 1, brasa_viva: 2 }, gold: 120, known: false, note: 'Receita da Fundição: liberada na primeira vitória sobre o Sino Partido.' },
  { id: 'insignia_fundicao', result: 'insignia_fundicao', mats: { bronze_partido: 1, fragmento_escoria: 2, brasa_viva: 2 }, gold: 120, known: false, note: 'Receita do Desafio da Fundição (2 a 4 jogadores).' },
]
export const RECIPE_BY_ID: Record<string, Recipe> = Object.fromEntries(RECIPES.map((r) => [r.id, r]))

// ------------------------------------------------------------------ atributos e talentos
export type Attr = 'poder' | 'vigor' | 'espirito'
export const ATTRS: Attr[] = ['poder', 'vigor', 'espirito']
export const ATTR_INFO: Record<Attr, { name: string; desc: string }> = {
  poder: { name: 'Poder', desc: '+1 de Ataque: aumenta o dano de todos os ataques.' },
  vigor: { name: 'Vigor', desc: '+4 de Vida máxima (paladino: +6).' },
  espirito: { name: 'Espírito', desc: '+2 do recurso da classe e +1 de Potência: curas e escudos ficam mais fortes.' },
}
export type Attrs = Record<Attr, number>
export const attrPointsAt = (level: number) => Math.max(0, level - 1)
export const talentPointsAt = (level: number) => Math.floor(level / 10)
export const TALENT_TIERS = [10, 20, 30]

export interface TalentDef { id: string; classe: Classe; tier: number; name: string; desc: string }
export const TALENTS: TalentDef[] = [
  { id: 'mago_tempestade_ampla', classe: 'mago', tier: 10, name: 'Tempestade Ampla', desc: 'A Tempestade cai num quadrado de 9 casas em vez da cruz de 5.' },
  { id: 'mago_estilhaco', classe: 'mago', tier: 10, name: 'Estilhaço', desc: 'A Lança de Gelo estilhaça: inimigos ao lado do alvo sofrem metade do dano.' },
  { id: 'mago_barreira_dupla', classe: 'mago', tier: 20, name: 'Barreira Dupla', desc: 'A Barreira também protege, com metade do escudo, quem estiver ao lado do alvo.' },
  { id: 'mago_foco', classe: 'mago', tier: 20, name: 'Foco Arcano', desc: 'Dardo Arcano: +2 de alcance e +2 de dano.' },
  { id: 'mago_congelar', classe: 'mago', tier: 30, name: 'Tempestade Gélida', desc: 'O inimigo no centro da Tempestade fica congelado.' },
  { id: 'mago_fluxo', classe: 'mago', tier: 30, name: 'Fluxo de Mana', desc: '+3 de mana recuperada por turno.' },
  { id: 'pal_escudo_partilhado', classe: 'paladino', tier: 10, name: 'Escudo Partilhado', desc: 'Erguer Escudo também protege os aliados colados no cavaleiro.' },
  { id: 'pal_provocacao_longa', classe: 'paladino', tier: 10, name: 'Brado Longo', desc: 'Provocar alcança 3 casas e dura 3 turnos.' },
  { id: 'pal_retaliacao', classe: 'paladino', tier: 20, name: 'Retaliação', desc: 'Com o escudo erguido, quem golpeia o cavaleiro de perto sofre 4 + Potência de dano.' },
  { id: 'pal_golpe_firme', classe: 'paladino', tier: 20, name: 'Golpe Firme', desc: 'Golpe de Espada causa +40% em inimigos provocados.' },
  { id: 'pal_bastiao', classe: 'paladino', tier: 30, name: 'Bastião', desc: 'Aliados colados no cavaleiro sofrem 25% menos dano.' },
  { id: 'pal_juramento', classe: 'paladino', tier: 30, name: 'Juramento', desc: 'Provocar também ergue um escudo de 8 + Potência no cavaleiro.' },
  { id: 'arq_disparo_preparado', classe: 'arqueiro', tier: 10, name: 'Disparo Preparado', desc: 'Tiro Perfurante: sem perda de dano pela fila e +2 de dano para cada inimigo a mais na linha.' },
  { id: 'arq_pes_leves', classe: 'arqueiro', tier: 10, name: 'Pés Leves', desc: 'Passo Ágil salta 3 casas, custa 2 e solta da teia.' },
  { id: 'arq_olho_falcao', classe: 'arqueiro', tier: 20, name: 'Olho de Falcão', desc: 'Disparo: +1 de alcance e +3 de dano em alvos a 4 casas ou mais.' },
  { id: 'arq_flecha_lacada', classe: 'arqueiro', tier: 20, name: 'Flecha Laçada', desc: 'Disparo prende o alvo: −2 de movimento no próximo turno dele.' },
  { id: 'arq_tiro_duplo', classe: 'arqueiro', tier: 30, name: 'Tiro Duplo', desc: 'Disparo também acerta, com metade do dano, um inimigo ao lado do alvo.' },
  { id: 'arq_folego', classe: 'arqueiro', tier: 30, name: 'Segundo Fôlego', desc: '+3 de fôlego recuperado por turno.' },
  { id: 'cle_cura_partilhada', classe: 'clerigo', tier: 10, name: 'Cura Partilhada', desc: 'A Cura se divide: o aliado mais ferido ao lado do alvo recupera metade.' },
  { id: 'cle_luz_ardente', classe: 'clerigo', tier: 10, name: 'Luz Ardente', desc: 'Raio de Luz: +1 de alcance e +2 de dano.' },
  { id: 'cle_selo_amplo', classe: 'clerigo', tier: 20, name: 'Selo Amplo', desc: 'O Selo cobre uma cruz de 13 casas (raio 2).' },
  { id: 'cle_selo_ardente', classe: 'clerigo', tier: 20, name: 'Selo Ardente', desc: 'Inimigo que começa o turno dentro do Selo sofre 4 + Potência de dano.' },
  { id: 'cle_graca', classe: 'clerigo', tier: 30, name: 'Graça', desc: 'A Cura também solta da teia e dá um escudo de 6.' },
  { id: 'cle_prece', classe: 'clerigo', tier: 30, name: 'Prece', desc: '+3 de graça por turno e curas +4.' },
  { id: 'ass_lamina_envenenada', classe: 'assassino', tier: 10, name: 'Lâmina Envenenada', desc: 'A Punhalada envenena: 3 de dano no início dos 2 próximos turnos do alvo.' },
  { id: 'ass_sombra_longa', classe: 'assassino', tier: 10, name: 'Sombra Longa', desc: 'Passo Sombrio alcança 6 casas e custa 4.' },
  { id: 'ass_execucao', classe: 'assassino', tier: 20, name: 'Execução', desc: 'Punhalada causa +50% em alvos abaixo de 35% da vida.' },
  { id: 'ass_marca_profunda', classe: 'assassino', tier: 20, name: 'Marca Profunda', desc: 'A Marca dura 3 turnos e o alvo marcado sofre 20% a mais de todo dano.' },
  { id: 'ass_evasao', classe: 'assassino', tier: 30, name: 'Reflexos', desc: 'Começa cada encontro com Evasão (esquiva do primeiro golpe).' },
  { id: 'ass_folego', classe: 'assassino', tier: 30, name: 'Fôlego das Sombras', desc: '+3 de energia recuperada por turno.' },
  { id: 'nec_servo_robusto', classe: 'necromante', tier: 10, name: 'Servo Robusto', desc: 'O Servo de Ossos tem +50% de vida e de ataque.' },
  { id: 'nec_dreno', classe: 'necromante', tier: 10, name: 'Dreno Profundo', desc: 'Toque Espectral devolve 60% do dano como vida (em vez de 30%).' },
  { id: 'nec_praga', classe: 'necromante', tier: 20, name: 'Praga', desc: 'A Maldição cai num quadrado de 9 casas e dura 3 turnos.' },
  { id: 'nec_ossos_eternos', classe: 'necromante', tier: 20, name: 'Ossos Eternos', desc: 'Erguer Servo custa 6 e alcança 3 casas.' },
  { id: 'nec_colheita', classe: 'necromante', tier: 30, name: 'Colheita', desc: 'Inimigo amaldiçoado que cai devolve 6 de essência ao necromante.' },
  { id: 'nec_pacto', classe: 'necromante', tier: 30, name: 'Pacto', desc: '+3 de essência recuperada por turno.' },
]
export const TALENT_BY_ID: Record<string, TalentDef> = Object.fromEntries(TALENTS.map((t) => [t.id, t]))

// ------------------------------------------------------------------ personagem
// tutorial de quem começa agora: portão → primeira caça na Cripta → banca da Odete. null = concluído
export type Tutorial = 'portao' | 'caca' | 'odete' | null
export const TUTORIAL_ORDER: Exclude<Tutorial, null>[] = ['portao', 'caca', 'odete']
// capítulo "O sino que toca sozinho": sino → Lia → oficina → pistas nas 4 regiões → Fundição → fim
export type ChapterStep = 'sino' | 'oficina' | 'pistas' | 'fundicao' | 'fim'
export interface Chapter { step: ChapterStep; pistas: RegionId[] }

export interface Character {
  name: string
  classe: Classe
  look: Look
  level: number
  xp: number
  gold: number
  hpMax: number // base do nível (atributos, talentos e equipamento entram em effectiveStats)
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
  attrs?: Attrs
  talents?: string[]
  hired?: string[] // auxiliares contratados (por enquanto, a Lia)
  recipes?: string[] // receitas descobertas além das conhecidas
  chapter?: Chapter | null
  tactics?: Tactics // como a IA joga pelo herói (modo semiautomático e patrulha)
  bestiary?: Record<string, number> // criaturas derrotadas por id (o bestiário abre aos poucos)
}

// ------------------------------------------------------------------ modo ocioso: tática da patrulha
// manual: você joga; semi: a IA luta esta caçada por você e para no fim; auto: patrulha (luta e repete)
export type IdleMode = 'manual' | 'semi' | 'auto'
export type TargetPref = 'perto' | 'fraco' | 'perigoso' | 'elite'
export type SkillUse = 'prioridade' | 'normal' | 'nunca'
export interface Tactics {
  mode: IdleMode
  potion: number // usar poção de vida abaixo desta fração da vida (0 = nunca)
  manaPotion: boolean // usar poção de recurso quando faltar para as habilidades
  heal: number // curar aliados abaixo desta fração da vida (Healer)
  reserve: number // guardar esta fração do recurso (habilidades só acima dela; curas não contam)
  target: TargetPref
  retreat: number // recuar da caçada abaixo desta fração da vida, sem poções (0 = nunca)
  repeat: boolean // patrulha repete as caçadas (desligado: para depois desta)
  skills: Partial<Record<SpellId, SkillUse>>
}
export const DEFAULT_TACTICS: Tactics = { mode: 'auto', potion: 0.35, manaPotion: true, heal: 0.6, reserve: 0, target: 'perto', retreat: 0, repeat: true, skills: {} }
export const TARGET_NAMES: Record<TargetPref, string> = { perto: 'O mais perto', fraco: 'O mais ferido', perigoso: 'Quem ataca de longe ou cura', elite: 'Elites e chefes primeiro' }
export const MODE_NAMES: Record<IdleMode, string> = { manual: 'Manual', semi: 'Semiautomática', auto: 'Automática' }
const clamp01 = (v: unknown, lo = 0, hi = 0.9) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v * 20) / 20)) : null)
// aceita só valores conhecidos (a tática vem do cliente)
export function sanitizeTactics(t: Partial<Tactics> | undefined): Tactics {
  const d = DEFAULT_TACTICS
  const o = t ?? {}
  const skills: Tactics['skills'] = {}
  for (const [k, v] of Object.entries(o.skills ?? {})) if (SPELLS[k as SpellId] && (v === 'prioridade' || v === 'normal' || v === 'nunca')) skills[k as SpellId] = v
  return {
    mode: o.mode === 'manual' || o.mode === 'semi' || o.mode === 'auto' ? o.mode : d.mode,
    potion: clamp01(o.potion) ?? d.potion,
    manaPotion: typeof o.manaPotion === 'boolean' ? o.manaPotion : d.manaPotion,
    heal: clamp01(o.heal, 0.2, 0.9) ?? d.heal,
    reserve: clamp01(o.reserve, 0, 0.8) ?? d.reserve,
    target: o.target && o.target in TARGET_NAMES ? o.target : d.target,
    retreat: clamp01(o.retreat, 0, 0.5) ?? d.retreat,
    repeat: typeof o.repeat === 'boolean' ? o.repeat : d.repeat,
    skills,
  }
}
// bestiário: 1 derrota revela a criatura; 5 mostram atributos e resistências; 10 mostram os drops
export const BESTIARY_STEPS = [1, 5, 10]
// criaturas de uma região: as fixas, as do encontro montado por dados, as elites que as substituem e as invocadas
export function regionCreatures(r: RegionId): string[] {
  const d = REGIONS[r]
  const ids = new Set<string>([...d.creatures, ...(d.spawns ?? []).flatMap((s) => [s.id, ...(s.alt ? [s.alt] : [])])])
  for (const id of [...ids]) { const sm = ENEMIES[id]?.summon; if (sm) ids.add(sm) }
  return [...ids].filter((id) => ENEMIES[id])
}
// bestiário em grupos (os mesmos do quadro de caças); o que não aparece em região nenhuma fica em "Outras"
export function bestiaryGroups(): { name: string; ids: string[] }[] {
  const out: { name: string; ids: string[] }[] = []
  const seen = new Set<string>()
  for (const r of REGION_ORDER) {
    const name = regionGroup(r)
    let g = out.find((x) => x.name === name)
    if (!g) out.push((g = { name, ids: [] }))
    for (const id of regionCreatures(r)) if (!seen.has(id)) { seen.add(id); g.ids.push(id) }
  }
  const rest = Object.keys(ENEMIES).filter((id) => !seen.has(id))
  if (rest.length) out.push({ name: 'Outras criaturas', ids: rest })
  return out.filter((g) => g.ids.length)
}

// atributos base por nível (o nível 10 reproduz o Zarathos aprovado: 52 vida, 36 mana, 14 ataque)
export function baseStats(level: number, classe: Classe = 'mago') {
  const d = CLASSES[classe] ?? CLASSES.mago
  return { hpMax: d.base.hp + d.grow.hp * (level - 1), mpMax: d.base.mp + d.grow.mp * (level - 1), atk: d.base.atk + d.grow.atk * (level - 1), def: d.base.def, mov: d.base.mov }
}

export function newCharacter(name: string, classe: Classe = 'mago', look: Look = 'violeta', level = 1): Character {
  const d = CLASSES[classe]
  const b = baseStats(level, classe)
  return {
    name, classe, look, level, xp: 0, gold: 60, ...b,
    equipment: { arma: d.equipment.arma, armadura: d.equipment.armadura, botas: null, acessorio: null },
    inventory: { pocao_vida: 2 },
    learned: [...d.start],
    prepared: d.start.slice(0, PREPARED_SLOTS),
    regions: ['cripta'],
    tutorial: 'portao',
    attrs: { poder: 0, vigor: 0, espirito: 0 },
    talents: [],
    hired: [],
    recipes: [],
    chapter: null,
  }
}

export function demoCharacter(name = 'Zarathos'): Character {
  return { ...newCharacter(name, 'mago', 'violeta', 10), xp: 860, gold: 120, inventory: { pocao_vida: 1 }, tutorial: null, chapter: { step: 'sino', pistas: [] }, hired: ['lia'] }
}

// saves antigos: espaços novos de equipamento, aparência, a vitória da versão anterior revelando o Bosque,
// e os campos desta versão (pontos vêm do nível; a Lia segue com quem já lutava ao lado dela)
export function normalizeCharacter(c: Character): boolean {
  let changed = false
  const eq = c.equipment as Partial<Record<Slot, string | null>>
  for (const s of SLOTS) if (!(s in eq)) { eq[s] = null; changed = true }
  if (!c.look) { c.look = 'violeta'; changed = true }
  if (!c.classe || !CLASSES[c.classe]) { c.classe = 'mago'; changed = true }
  if (!c.regions.includes('cripta')) { c.regions.unshift('cripta'); changed = true }
  // bestiário (fase 5): saves antigos já registram as criaturas das regiões que venceram
  if (!c.bestiary) {
    c.bestiary = {}
    for (const r of REGION_ORDER) if (c.regions.includes(patrolKey(r))) for (const id of REGIONS[r].creatures.concat((REGIONS[r].spawns ?? []).map((x) => x.id))) c.bestiary[id] ??= 1
    changed = true
  }
  // save de antes da fase 5 (a Cripta levava direto ao antigo Bosque): mantém a Clareira revelada
  if (c.regions.includes(patrolKey('cripta')) && !c.regions.includes('trilha') && !c.regions.includes('bosque')) { c.regions.push('bosque'); changed = true }
  for (const r of REGION_ORDER) for (const next of unlocksOf(r)) if (c.regions.includes(patrolKey(r)) && !c.regions.includes(next)) { c.regions.push(next); changed = true }
  // fase 5: quem já tinha chegado à Clareira (o antigo Bosque) ganha as arenas novas do Bosque do Breu abertas
  if (c.regions.includes('bosque')) for (const r of BREU_ARENAS) if (!c.regions.includes(r)) { c.regions.push(r); changed = true }
  // e os golpes que o Coração do Breu ensina, para quem já passou do nível dele
  if (c.level >= 10) for (const sp of REGIONS.coracao.firstClear.learn?.[c.classe] ?? []) if (!c.learned.includes(sp)) { c.learned.push(sp); changed = true }
  if (!c.attrs) { c.attrs = { poder: 0, vigor: 0, espirito: 0 }; changed = true }
  for (const a of ATTRS) if (typeof c.attrs[a] !== 'number' || c.attrs[a] < 0) { c.attrs[a] = 0; changed = true }
  if (!c.talents) { c.talents = []; changed = true }
  if (!c.recipes) { c.recipes = []; changed = true }
  if (!c.hired) {
    // heróis de antes desta versão sempre caçaram com a Lia: ela continua contratada, sem custo
    c.hired = !c.tutorial && (c.level > 1 || c.regions.some((r) => r.endsWith('_patrulha'))) ? ['lia'] : []
    changed = true
  }
  if (c.chapter === undefined) {
    // o capítulo começa depois do tutorial; regiões já vencidas contam como pistas encontradas
    c.chapter = c.tutorial ? null : { step: 'sino', pistas: PISTA_REGIONS.filter((r) => c.regions.includes(patrolKey(r))) }
    changed = true
  }
  return changed
}

export const MAX_LEVEL = 100
export const xpToNext = (level: number) => (level < 10 ? 60 * level : 100 * level)

export interface Stats { hpMax: number; mpMax: number; atk: number; def: number; mov: number; webResist: number; ringMana: number; allyGuard: number; pot: number }
// cálculo central: nível (base) + atributos + talentos + equipamento. Ficha, loja, oficina, prévias e combate usam este.
export function statsWith(c: Character, equipment: Record<Slot, string | null>, attrs: Attrs = c.attrs ?? { poder: 0, vigor: 0, espirito: 0 }): Stats {
  const a = attrs
  const s: Stats = {
    hpMax: c.hpMax + a.vigor * (c.classe === 'paladino' ? 6 : 4), mpMax: c.mpMax + a.espirito * 2, atk: c.atk + a.poder, def: c.def, mov: c.mov,
    webResist: 0, ringMana: 0, allyGuard: 0, pot: a.espirito,
  }
  for (const id of Object.values(equipment)) {
    const it = id ? ITEMS[id] : null
    if (!it) continue
    s.atk += it.atk ?? 0
    s.def += it.def ?? 0
    s.hpMax += it.hp ?? 0
    s.mpMax += it.mp ?? 0
    s.webResist += it.webResist ?? 0
    s.ringMana += it.ringMana ?? 0
    s.allyGuard = Math.max(s.allyGuard, it.allyGuard ?? 0)
  }
  return s
}
// atributos efetivos: é isso que entra no combate e nas prévias de dano
export const effectiveStats = (c: Character) => statsWith(c, c.equipment)

export function addXp(c: Character, xp: number): number {
  const g = (CLASSES[c.classe] ?? CLASSES.mago).grow
  let ups = 0
  c.xp += xp
  while (c.level < MAX_LEVEL && c.xp >= xpToNext(c.level)) {
    c.xp -= xpToNext(c.level)
    c.level++
    c.hpMax += g.hp
    c.mpMax += g.mp
    c.atk += g.atk
    ups++
  }
  return ups
}
