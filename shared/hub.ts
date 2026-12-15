// Salas de jogo autoritativas: heróis por conta, vila (loja, oficina, pontos e talentos), caças por região,
// patrulha, capítulo do sino e cooperativo até 4. Roda no servidor (SQLite) e, sem servidor, dentro do
// navegador (prévia offline, só solo e solo com a Lia).
import {
  SPELLS, ITEMS, PREPARED_SLOTS, CLASSES, CLASS_ORDER, LOOKS, REGIONS, ENEMIES, SLOTS, ATTRS, LIA_PRICE, RECIPE_BY_ID, TALENT_BY_ID, PISTA_REGIONS,
  addXp, demoCharacter, sanitizeTactics, unlocksOf, type Tactics, newCharacter, effectiveStats, normalizeCharacter, patrolKey, sellPrice, canEquip, firstClearItems, firstClearLearn,
  attrPointsAt, talentPointsAt, spriteOf,
  type Character, type SpellId, type Slot, type RegionId, type Classe, type Look, type Tutorial, type Attrs, type ChapterStep,
} from './data.ts'
import { inBounds } from './layout.ts'
import { MAPS } from './maps.ts'
import { compile, migrate, regionOfMap, type MapDoc } from './mapdoc.ts'
import {
  type Battle, type Ev, type Unit, type XY, applyCast, applyMove, applyItem, applyTelegraph, applyCharge, applyRingMark, applyTombMark, applyPrismMark, applyBileMark, applyFrostMark, applySunMark, applyCall, canCall, applyRing, advance, alive, animMs, checkEnd,
  createBattle, current, encounterFor, heroUnit, liaUnit, reachable, pathTo, key,
} from './rules.ts'
import { planFor, type Intent } from './ai.ts'

export interface Account { id: string; token: string }
export interface Player { id: string; accountId: string; roomId: string | null }
export interface Campaign { choices: Record<string, string> }
export interface ChatMsg { id: number; who: string; text: string; kind: 'player' | 'companion' | 'patrol' | 'system'; at: number; pid?: string }
export interface Mark { id: number; x: number; y: number; by: string; name: string; at: number }
export interface Reward {
  name: string; xp: number; gold: number; items: Record<string, number>; learned: SpellId[]; regions: string[]; levelUps: number; level: number; first: boolean; already?: boolean
  recipes?: string[]; pista?: RegionId; chapter?: ChapterStep; goal?: 'done' | 'failed'
}
export interface PatrolSummary { incursions: number; wins: number; xp: number; gold: number; items: Record<string, number>; levelUps: number; reason?: string; region?: RegionId }
export type Party = 'solo' | 'lia'
export interface RoomState {
  id: string
  code: string | null
  kind: 'solo' | 'coop'
  variant?: 'normal' | 'desafio'
  hostId: string
  guests: string[] // convidados, na ordem em que entraram (até 3: a sala tem no máximo 4 heróis)
  guestId?: string | null // salas salvas antes do grupo de 4
  ready: Record<string, boolean>
  companion: Party // solo: vai sozinho ou com a Lia
  stage?: number // Fundição: encontro atual (1, 2 ou 3 = chefe)
  closed: boolean
  region: RegionId
  names: Record<string, string>
  online: Record<string, boolean>
  battle: Battle
  seq: number
  result: { status: 'victory' | 'defeat'; rewards: Record<string, Reward>; story: boolean; retreat?: boolean; stage?: number; stages?: number } | null
  patrol: { on: boolean; takeover: 'none' | 'pending' | 'manual'; stopAfter: boolean; summary: PatrolSummary | null; reason: string }
  patrolDone: PatrolSummary | null
  autoFight?: boolean // modo semiautomático: a IA luta só esta caçada pelo anfitrião
  chat: ChatMsg[]
  marks: Mark[]
  msgSeq: number
  campaign: Campaign
  pendingGuest: boolean
  // editor de mundo: teste administrativo de um rascunho (sem XP, ouro, itens nem gasto de poções; a sala não é salva)
  test?: boolean
  mapKey?: string // mapa usado no lugar do da região (o rascunho compilado)
  testFirst?: boolean // simula a primeira vitória (pontos "só na primeira vez")
}
export interface HeroCard { id: string; name: string; classe: Classe; look: Look; level: number; gold: number; tutorial: Tutorial; battle: { region: RegionId; patrol: boolean } | null }

export interface Store {
  accountByToken(token: string): Account | null
  createAccount(token: string): Account
  heroesOf(accountId: string): Player[]
  player(pid: string): Player | null
  createHero(accountId: string, c: Character): Player
  setRoom(pid: string, roomId: string | null): void
  loadCharacter(pid: string): Character | null
  saveCharacter(pid: string, c: Character): void
  loadCampaign(pid: string): Campaign
  saveCampaign(pid: string, c: Campaign): void
  /** aplica `mutate` ao personagem e grava, só se `key` nunca foi concedida a esse herói (atômico) */
  grantOnce(pid: string, key: string, mutate: (c: Character) => void): boolean
  loadRoom(id: string): RoomState | null
  roomByCode(code: string): RoomState | null
  saveRoom(r: RoomState): void
}

// testing: o administrador está testando um mapa de andar (loja, oficina e progresso ficam bloqueados)
export interface Conn { send(msg: unknown): void; pid?: string; roomId?: string; accountId?: string; invite?: string; testing?: boolean }

export type ClientMsg =
  | { t: 'hello'; token?: string; room?: string }
  | { t: 'select'; hero: string; room?: string }
  | { t: 'create'; name: string; classe: Classe; look: Look }
  | { t: 'switch' }
  | { t: 'hunt'; region: RegionId; party?: Party }
  | { t: 'leave' }
  | { t: 'retreat' }
  | { t: 'act'; a: Intent }
  | { t: 'next' }
  | { t: 'patrol'; cmd: 'start' | 'semi' | 'takeover' | 'resume' | 'stopAfter' | 'cancelStop' | 'dismiss' }
  | { t: 'tactics'; tactics: Partial<Tactics> }
  | { t: 'equip'; item: string }
  | { t: 'unequip'; slot: Slot }
  | { t: 'buy'; item: string; qty: number }
  | { t: 'sell'; item: string; qty: number }
  | { t: 'prepare'; spells: SpellId[] }
  | { t: 'chat'; text: string }
  | { t: 'mark'; x: number; y: number }
  | { t: 'coop'; cmd: 'create' | 'join' | 'leave' | 'start' | 'ready'; code?: string; region?: RegionId; variant?: 'normal' | 'desafio'; ready?: boolean }
  | { t: 'story'; choice: 'tocar' | 'silenciar' }
  | { t: 'rename'; name: string }
  | { t: 'report' }
  | { t: 'tutorial'; step: 'caca' | 'fim' | 'skip' }
  | { t: 'hire'; who: 'lia' }
  | { t: 'attrs'; attrs: Attrs }
  | { t: 'talents'; talents: string[] }
  | { t: 'craft'; recipe: string }
  | { t: 'chapter'; step: 'lia' | 'ivo' }
  | { t: 'editor'; op: 'test'; map: string; region?: string; first?: boolean }
  | { t: 'editor'; op: 'testing'; on: boolean }
  | { t: 'editor'; op: 'endTest' }

// turnLimit: no cooperativo, tempo (ms reais) que um jogador presente tem para agir antes da jogada automática
// editor de mundo (só no servidor): quem é administrador, os mapas publicados e assets importados que o cliente
// precisa ao entrar, e o rascunho de um mapa para o modo de teste
export interface WorldHooks {
  isAdmin(accountId: string): boolean
  published(): { maps: MapDoc[]; assets: unknown[] }
  draft(mapId: string): MapDoc | null
}
export interface HubOptions { coop: boolean; rand?: () => number; delay?: (ms: number) => number; log?: (...a: unknown[]) => void; turnLimit?: number; world?: WorldHooks }

const TEST_BLOCKED = new Set<string>(['buy', 'sell', 'craft', 'hire', 'chapter', 'tutorial', 'coop', 'story', 'rename', 'create'])
const uid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const MAX_HEROES = 6
export const MAX_PARTY = 4

const LIA_START: Record<RegionId, string[]> = {
  cripta: ['eles voltaram. Fico na ponte!', 'mais ossos… segura a ponte!', 'eu seguro a ponte, você cuida do resto.'],
  trilha: ['ratos! Não fica sozinho, eles cercam.', 'olha as raízes no chão… dá para usar as árvores de cobertura.', 'se o javali marcar uma linha, sai dela!'],
  charco: ['a lama não deixa passar: vai pelas pranchas.', 'a vespa voa por cima de tudo. Atenção!', 'derruba o cogumelo primeiro, ele cura os outros.'],
  ninho: ['a boca não sai do lugar: fica longe dela.', 'a raiz protege quem está colado nela.', 'o xamã está atrás dos pilares!'],
  coracao: ['é o Ancião. Quando ele marcar o chão, sai!', 'os brotos vão nos cercar. Fica perto de mim.', 'o coração do Breu… sente o pulso?'],
  lapides: ['os esqueletos vão te cercar pelos lados.', 'o morcego bebe de quem está ferido. Cuida da vida!', 'essa névoa gela até o osso.'],
  capela: ['a cultista cura os mortos: derruba ela primeiro!', 'o escudeiro protege quem está colado nele.', 'a alma atravessa os bancos. Não deixa ela chegar perto.'],
  ossario: ['a gárgula não sai do pedestal: fica longe dela.', 'só as tábuas atravessam a vala.', 'se o carniçal marcar uma linha, sai dela!'],
  mausoleu: ['é o Guardião. Quando o chão marcar em volta de alguém, sai do quadrado!', 'ele ergue mortos das covas. Fica perto de mim.', 'luz racha esses ossos. Usa o que tiver!'],
  veios: ['kobolds! Eles cercam pelos lados.', 'o fundibulário atira de trás dos cristais. Contorna!', 'cuidado com a cabeça, essas escoras são velhas.'],
  fenda: ['só as tábuas atravessam a fenda.', 'a drusa não sai do lugar: fica a três casas dela.', 'se o lagarto marcar uma linha, sai dela!'],
  geodo: ['derruba o lapidador primeiro, ele conserta os outros.', 'o elemental foge de quem chega perto.', 'que lago… parece que tem luz lá no fundo.'],
  colosso: ['é o Colosso. Quando a cruz de luz marcar o chão, sai da linha ou se esconde atrás de um cristal!', 'gosmas brotam dos cristais. Fica perto de mim.', 'raios racham o quartzo. Usa o que tiver!'],
  brejo: ['duendes na lama! Eles cercam pelos lados.', 'a larva cospe longe. Não fica parado na frente dela.', 'que cheiro… respira pela boca.'],
  mangue: ['só as passarelas atravessam o canal.', 'a flor não sai do lugar: fica a três casas dela.', 'se o lagarto marcar uma linha, sai dela!'],
  fossa: ['derruba a mandrágora primeiro, ela cura os outros.', 'o xamã foge de quem chega perto.', 'não encosta nessas poças. Nem olha muito.'],
  dunas: ['chacais nas dunas! Eles cercam pelos lados.', 'o lanceiro atira de trás das rochas. Contorna pelas palmeiras!', 'que calor… bebe água enquanto pode.'],
  oasis: ['o anúbio protege quem está colado nele.', 'as faixas da múmia prendem as pernas: não para perto dela.', 'só dá para contornar o lago pelos lados.'],
  galeria: ['só as lajes atravessam a areia movediça.', 'derruba o embalsamador primeiro, ele cura os mortos.', 'a alma voa por cima de tudo. Não corre atrás dela na beira!'],
  camara: ['é o Faraó. Quando ele erguer o cetro, sai das diagonais ou se esconde atrás de um obelisco!', 'cada golpe do sol negro cura ele. Não fica na linha!', 'luz queima o que sobrou dele. Usa o que tiver!'],
  passo: ['lobos na neve! Eles cercam pelos lados.', 'o kobold atira de trás das rochas. Contorna pelos pinheiros!', 'que frio… mexe os dedos para não congelar.'],
  fortim: ['a sentinela protege quem está colado nela.', 'o sopro do elemental gela as pernas: não para perto dele.', 'esse fortim caiu faz tempo. Cuidado onde pisa.'],
  geleira: ['só as pontes atravessam o vazio.', 'derruba o xamã primeiro, ele cura os outros.', 'a serpe voa por cima do abismo. Não corre atrás dela na beira!'],
  pico: ['é o Wyrm. Quando ele abrir as asas, cola nele, fica longe ou se esconde atrás de um pilar!', 'o gelo vivo brota da neve. Fica perto de mim.', 'fogo derrete essas escamas. Usa o que tiver!'],
  covil: ['é a Hidra. Quando uma faixa ficar vermelha na frente dela, sai pelo lado ou se esconde atrás de uma árvore!', 'bolhas sobem da água. Fica perto de mim.', 'fogo queima essa carne podre. Usa o que tiver!'],
  bosque: ['cuidado com as teias. Eu fico do seu lado.', 'os lobos vão tentar te cercar pelos dois lados do tronco!', 'o Breu está quieto demais…'],
  mina: ['se o golem marcar uma linha, sai dela!', 'os morcegos passam por cima dos vagonetes. Atenção!', 'cheiro de escória… ele está perto.'],
  ruinas: ['os pilares cortam a mira, deles e a sua.', 'a sentinela protege o arqueiro: contorna pelo outro lado!', 'a Vigília nunca dorme.'],
  fundicao: ['piso aceso é piso que queima no próximo turno!', 'a alavanca abre uma faixa segura. Alguém precisa puxar!', 'esse calor… o bronze ainda está vivo.'],
}
const LIA_WIN: Record<RegionId, string[]> = {
  cripta: ['a cripta é nossa.', 'ufa. Bom trabalho!', 'o sino ficou quieto… por enquanto.'],
  trilha: ['trilha limpa.', 'nenhum rato de pé.', 'segue o caminho, o charco é logo ali.'],
  charco: ['saímos da lama. Ufa.', 'o charco ficou quieto.', 'que nojo… mas vencemos.'],
  ninho: ['espinhos para todo lado, mas passamos.', 'o ninho caiu.', 'o Coração está logo em frente.'],
  coracao: ['o Ancião caiu. O Breu está respirando de novo.', 'o coração parou de pulsar.', 'conseguimos! O bosque está mais claro.'],
  lapides: ['o campo ficou quieto.', 'nenhum osso de pé.', 'a capela é logo ali, depois da névoa.'],
  capela: ['a capela é nossa de novo.', 'as velas apagaram… melhor assim.', 'o altar parou de sangrar.'],
  ossario: ['a vala ficou para trás.', 'aquela gárgula não vigia mais nada.', 'o mausoléu está aberto. Ele espera.'],
  mausoleu: ['o Guardião caiu. Os mortos voltaram a dormir.', 'acabou. As lápides ficaram em silêncio.', 'conseguimos! O cemitério respira.'],
  veios: ['galeria limpa.', 'nenhum kobold de pé.', 'a fenda é logo ali, depois dos trilhos.'],
  fenda: ['atravessamos a fenda.', 'aquela drusa não brilha mais.', 'não olha para baixo…'],
  geodo: ['o lago ficou quieto.', 'os cristais pararam de rachar.', 'a câmara do Colosso está aberta.'],
  colosso: ['o Colosso caiu. A mina ficou escura de novo.', 'acabou. Nunca vi tanto cristal partido.', 'conseguimos! Que brilho…'],
  brejo: ['brejo limpo.', 'nenhum duende de pé.', 'as passarelas do mangue são logo ali.'],
  mangue: ['atravessamos o mangue.', 'aquela flor não cheira mais.', 'minhas botas nunca mais vão secar…'],
  fossa: ['as poças pararam de borbulhar.', 'o xamã não lança mais nada.', 'o covil da Hidra está aberto.'],
  dunas: ['dunas limpas.', 'nenhum chacal de pé.', 'o oásis é logo ali. Finalmente água!'],
  oasis: ['o oásis é nosso.', 'o anúbio finalmente largou o posto.', 'a água é salgada… que decepção.'],
  galeria: ['atravessamos a galeria.', 'não pisa fora das lajes… já passou.', 'a câmara do Faraó está aberta.'],
  camara: ['o Faraó caiu. O sol voltou ao normal.', 'acabou. Nunca mais reclamo do frio das montanhas.', 'conseguimos! Ninguém vai lembrar o nome dele, mas vão lembrar o nosso.'],
  passo: ['passo limpo.', 'nenhum lobo de pé.', 'o fortim é logo ali, depois da curva.'],
  fortim: ['o fortim é nosso.', 'a sentinela finalmente descansou.', 'acende um braseiro desses antes de seguir?'],
  geleira: ['atravessamos a geleira.', 'não olha para baixo… já passou.', 'o ninho do Wyrm está aberto lá no alto.'],
  pico: ['o Wyrm caiu. A nevasca parou.', 'acabou. Nunca mais reclamo do calor da Fundição.', 'conseguimos! Dá para ver o mundo inteiro daqui.'],
  covil: ['a Hidra caiu. O pântano ficou quieto.', 'acabou. Nunca mais bebo água de pântano.', 'conseguimos! Vamos sair dessa lama.'],
  bosque: ['saímos da teia. Bom trabalho!', 'o Breu ficou para trás.', 'nenhum lobo de pé.'],
  mina: ['a mina esfriou.', 'aquele golem não levanta mais.', 'bom trabalho. Vamos sair antes do próximo desmoronamento.'],
  ruinas: ['a Vigília terminou.', 'pilares e paciência. Funcionou!', 'acabou. Que silêncio…'],
  fundicao: ['a fornalha baixou.', 'mais um passo para dentro da Fundição.', 'o bronze esfriou.'],
}

export class Hub {
  store: Store
  opts: HubOptions
  rooms = new Map<string, RoomState>()
  conns = new Set<Conn>()
  timers = new Map<string, ReturnType<typeof setTimeout>>()
  idle = new Map<string, ReturnType<typeof setTimeout>>()
  rand: () => number

  constructor(store: Store, opts: HubOptions) {
    this.store = store
    this.opts = opts
    this.rand = opts.rand ?? Math.random
  }

  // ------------------------------------------------------------ conexões
  connect(c: Conn) { this.conns.add(c) }

  disconnect(c: Conn) {
    this.conns.delete(c)
    if (!c.roomId || !c.pid) return
    const r = this.rooms.get(c.roomId)
    if (!r) return
    r.online[c.pid] = this.connsIn(r.id).some((o) => o.pid === c.pid)
    if (!this.connsIn(r.id).length) { this.clearTimer(r.id); this.clearIdle(r.id) }
    else { this.broadcast(r, []); this.pump(r) }
  }

  handle(c: Conn, msg: ClientMsg) {
    try {
      if (msg.t === 'hello') return this.hello(c, msg)
      if (!c.accountId) throw new Error('Sessão não iniciada')
      if (msg.t === 'select') return this.select(c, msg.hero, msg.room)
      if (msg.t === 'create') return this.createHero(c, msg)
      if (msg.t === 'switch') return this.switchHero(c)
      if (!c.pid) throw new Error('Escolha um personagem')
      const r = c.roomId ? this.room(c.roomId) : null
      const need = () => { if (!r) throw new Error('Você está na vila'); return r }
      if (msg.t === 'editor') return this.editor(c, r, msg)
      // teste administrativo: nada de economia, progresso ou cooperativo
      if ((c.testing || r?.test) && TEST_BLOCKED.has(msg.t)) throw new Error('Modo de teste do editor: loja, oficina, contratação e progresso ficam desativados')
      if (r?.test && msg.t === 'patrol') throw new Error('Modo de teste do editor: a patrulha fica desativada')
      if (c.testing && msg.t === 'hunt') return this.startTest(c, REGIONS[msg.region]?.map ?? '', msg.region, false)
      switch (msg.t) {
        case 'hunt': return this.hunt(c, msg.region, msg.party)
        case 'leave': return this.leave(c, need())
        case 'retreat': return this.retreat(c, need())
        case 'act': return this.act(c, need(), msg.a)
        case 'next': return this.next(c, need())
        case 'patrol': return this.patrolCmd(c, need(), msg.cmd)
        case 'equip': return this.equip(c, msg.item)
        case 'unequip': return this.unequip(c, msg.slot)
        case 'buy': return this.trade(c, 'buy', msg.item, msg.qty)
        case 'sell': return this.trade(c, 'sell', msg.item, msg.qty)
        case 'prepare': return this.prepare(c, msg.spells)
        case 'chat': return this.chat(c, need(), msg.text)
        case 'mark': return this.mark(c, need(), msg.x, msg.y)
        case 'coop': return this.coop(c, r, msg.cmd, msg)
        case 'story': return this.story(c, need(), msg.choice)
        case 'rename': return this.rename(c, r, msg.name)
        case 'tactics': return this.setTactics(c, r, msg.tactics)
        case 'report': return this.report(c)
        case 'tutorial': return this.tutorial(c, msg.step)
        case 'hire': return this.hire(c, msg.who)
        case 'attrs': return this.setAttrs(c, msg.attrs)
        case 'talents': return this.setTalents(c, msg.talents)
        case 'craft': return this.craft(c, msg.recipe)
        case 'chapter': return this.chapter(c, msg.step)
      }
    } catch (e) {
      c.send({ t: 'error', msg: (e as Error).message })
    }
  }

  // ------------------------------------------------------------ conta e heróis
  private hello(c: Conn, msg: { token?: string; room?: string }) {
    let a = msg.token ? this.store.accountByToken(msg.token) : null
    if (!a) a = this.store.createAccount(msg.token && /^[a-zA-Z0-9-]{16,64}$/.test(msg.token) ? msg.token : uid())
    c.accountId = a.id
    if (msg.room && this.opts.coop) c.invite = String(msg.room).toUpperCase().trim()
    if (c.pid) this.leaveConn(c, c.roomId ? this.room(c.roomId) : null)
    c.pid = undefined
    c.testing = false
    const w = this.opts.world
    const world = w ? w.published() : { maps: [], assets: [] }
    c.send({ t: 'welcome', token: a.token, heroes: this.heroCards(a.id), coop: this.opts.coop, classes: CLASS_ORDER, invite: c.invite ?? null, turnLimit: this.opts.turnLimit ?? 0, admin: !!w?.isAdmin(a.id), maps: world.maps, assets: world.assets })
  }

  private heroCards(accountId: string): HeroCard[] {
    return this.store.heroesOf(accountId).map((p) => {
      const ch = this.char(p.id)
      const r = this.activeRoomOf(p)
      return { id: p.id, name: ch.name, classe: ch.classe, look: ch.look, level: ch.level, gold: ch.gold, tutorial: ch.tutorial ?? null, battle: r ? { region: r.region ?? 'cripta', patrol: r.patrol.on } : null }
    })
  }

  private members(r: RoomState) { return [r.hostId, ...r.guests] }

  // sala com batalha em andamento (ou patrulha) desse herói: é o que vira "Retomar batalha"
  private activeRoomOf(p: Player): RoomState | null {
    if (!p.roomId) return null
    const r = this.room(p.roomId)
    if (!r || r.closed || !this.members(r).includes(p.id)) return null
    if (r.battle.status === 'active' || r.patrol.on || r.result?.story) return r
    if (r.kind === 'coop' && (r.battle.status === 'lobby' || r.result)) return r
    return null
  }

  private ownHero(c: Conn, hero: string): Player {
    const p = this.store.player(hero)
    if (!p || p.accountId !== c.accountId) throw new Error('Personagem não encontrado')
    return p
  }

  private select(c: Conn, hero: string, room?: string) {
    const p = this.ownHero(c, hero)
    if (c.pid && c.pid !== p.id) this.leaveConn(c, c.roomId ? this.room(c.roomId) : null)
    c.pid = p.id
    c.roomId = undefined
    const ch = this.char(p.id)
    c.send({ t: 'char', hero: p.id, character: ch, campaign: this.store.loadCampaign(p.id) })
    const code = room ? String(room).toUpperCase().trim() : c.invite
    c.invite = undefined
    if (code && this.opts.coop) {
      const byCode = this.roomByCode(code)
      if (!byCode || byCode.closed) c.send({ t: 'error', msg: `Sala ${code} não encontrada` })
      else {
        try { return this.attach(c, this.joinCoop(p.id, byCode)) } catch (e) { c.send({ t: 'error', msg: (e as Error).message }) }
      }
    }
    const active = this.activeRoomOf(p)
    if (active) return this.attach(c, active)
    this.toVillage(c, 'spawn')
  }

  private createHero(c: Conn, msg: { name: string; classe: Classe; look: Look }) {
    const name = String(msg.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 16)
    if (name.length < 2) throw new Error('Nome muito curto')
    if (!CLASSES[msg.classe]) throw new Error('Classe desconhecida')
    if (this.store.heroesOf(c.accountId!).length >= MAX_HEROES) throw new Error(`Limite de ${MAX_HEROES} personagens`)
    const p = this.store.createHero(c.accountId!, newCharacter(name, msg.classe, LOOKS[msg.look] ? msg.look : 'violeta', 1))
    c.send({ t: 'heroes', heroes: this.heroCards(c.accountId!), created: p.id })
    // “Começar aventura”: o herói novo já entra na praça, ao lado da Lia
    this.select(c, p.id)
  }

  // etapas do tutorial: só avançam para a frente; a vitória na Cripta (portão → caça → Odete) é marcada em finish()
  private tutorial(c: Conn, step: 'caca' | 'fim' | 'skip') {
    const ch = this.char(c.pid!)
    const now = ch.tutorial ?? null
    let next: Character['tutorial'] = now
    if (step === 'skip') next = null
    else if (step === 'caca' && now === 'portao') next = 'caca'
    else if (step === 'fim' && now === 'odete') next = null
    if (next === now) return
    ch.tutorial = next
    // fim do tutorial: o sino da vila começa a tocar sozinho (capítulo)
    if (next === null && !ch.chapter) ch.chapter = { step: 'sino', pistas: PISTA_REGIONS.filter((r) => ch.regions.includes(patrolKey(r))) }
    this.store.saveCharacter(c.pid!, ch)
    this.pushChar(c.pid!)
  }

  private switchHero(c: Conn) {
    if (c.pid) this.leaveConn(c, c.roomId ? this.room(c.roomId) : null)
    c.pid = undefined
    c.roomId = undefined
    c.send({ t: 'heroes', heroes: this.heroCards(c.accountId!) })
  }

  private toVillage(c: Conn, at: 'spawn' | 'gate', patrol?: PatrolSummary | null) {
    c.roomId = undefined
    this.store.setRoom(c.pid!, null)
    c.send({ t: 'village', at, patrol: patrol ?? null })
  }

  private attach(c: Conn, r: RoomState) {
    c.roomId = r.id
    if (!r.test) this.store.setRoom(c.pid!, r.id)
    r.online[c.pid!] = true
    const ch = this.store.loadCharacter(c.pid!)
    if (ch) r.names[c.pid!] = ch.name
    this.save(r)
    this.broadcast(r, [])
    this.pump(r)
  }

  private connsIn(roomId: string) { return [...this.conns].filter((c) => c.roomId === roomId) }

  // salas salvas por versões anteriores: região, um convidado só, Lia sempre junto
  private migrate(r: RoomState) {
    r.online = {}
    r.region ??= 'cripta'
    r.battle.map ??= 'cripta'
    // cópia de mapa de uma luta salva antes de reiniciar: volta ao mapa atual da região
    if (!MAPS[r.battle.map]) r.battle.map = MAPS[r.battle.map.split('~')[0]] ? r.battle.map.split('~')[0] : REGIONS[r.region]?.map ?? 'cripta'
    r.battle.region ??= 'cripta'
    if (!Array.isArray(r.guests)) r.guests = r.guestId ? [r.guestId] : []
    delete r.guestId
    r.ready ??= {}
    r.companion ??= r.kind === 'solo' && r.battle.units.some((u) => u.id === 'lia') ? 'lia' : 'solo'
    r.variant ??= 'normal'
    return r
  }
  private room(id: string): RoomState | null {
    let r = this.rooms.get(id) ?? null
    if (!r) {
      r = this.store.loadRoom(id)
      if (r) this.rooms.set(id, this.migrate(r))
    }
    return r
  }
  private roomByCode(code: string): RoomState | null {
    for (const r of this.rooms.values()) if (r.code === code) return r
    const r = this.store.roomByCode(code)
    if (r) this.rooms.set(r.id, this.migrate(r))
    return r
  }

  // heróis (e a Lia) nas vagas do mapa da região
  private party(r: RoomState): Unit[] {
    const m = MAPS[r.mapKey ?? REGIONS[r.region].map]
    const host = this.char(r.hostId)
    if (r.kind === 'solo') {
      const out = [heroUnit(r.hostId, host, m.hero[0], m.hero[1])]
      if (r.companion === 'lia' && host.hired?.includes('lia') && !host.tutorial) out.push(liaUnit(m.ally[0], m.ally[1], host.level))
      return out
    }
    return this.members(r).slice(0, MAX_PARTY).map((pid, i) => heroUnit(pid, pid === r.hostId ? host : this.char(pid), m.allies[i][0], m.allies[i][1]))
  }

  private blankRoom(id: string, kind: 'solo' | 'coop', hostId: string, region: RegionId, companion: Party = 'solo'): RoomState {
    const ch = this.char(hostId)
    const r: RoomState = {
      id, code: null, kind, variant: 'normal', hostId, guests: [], ready: {}, companion, closed: false, region, names: { [hostId]: ch.name }, online: {},
      battle: createBattle(id + '#0', 'lobby', [], [], region),
      seq: 0, result: null, patrol: { on: false, takeover: 'none', stopAfter: false, summary: null, reason: '' }, patrolDone: null,
      chat: [], marks: [], msgSeq: 0, campaign: this.store.loadCampaign(hostId), pendingGuest: false,
    }
    r.battle.units = this.party(r)
    r.battle.order = r.battle.units.map((u) => u.id)
    return r
  }

  // personagem com os saves antigos normalizados (campos novos; pontos vêm do nível, nunca se acumulam)
  private char(pid: string): Character {
    let ch = this.store.loadCharacter(pid)
    if (!ch) { ch = demoCharacter(); this.store.saveCharacter(pid, ch) }
    if (normalizeCharacter(ch)) this.store.saveCharacter(pid, ch)
    return ch
  }

  // ------------------------------------------------------------ caçar
  private hunt(c: Conn, region: RegionId, partyIn?: Party) {
    const def = REGIONS[region]
    if (!def) throw new Error('Região desconhecida')
    const ch = this.char(c.pid!)
    if (!ch.regions.includes(region)) throw new Error('Região ainda não descoberta')
    // o herói sempre pode ir sozinho; a Lia só depois de contratada (o tutorial é sempre solo)
    const party: Party = partyIn === 'lia' && !ch.tutorial ? 'lia' : 'solo'
    if (party === 'lia' && !ch.hired?.includes('lia')) throw new Error(`Contrate a Lia na praça antes (${LIA_PRICE} de ouro)`)
    if (ch.tutorial === 'portao') { ch.tutorial = 'caca'; this.store.saveCharacter(c.pid!, ch); this.pushChar(c.pid!) }
    const id = 'solo-' + c.pid
    let r = this.room(id)
    if (r && r.battle.status === 'active') return this.attach(c, r) // retoma
    if (!r) { r = this.blankRoom(id, 'solo', c.pid!, region, party); this.rooms.set(id, r) }
    if (c.roomId && c.roomId !== id) this.leaveConn(c, this.room(c.roomId))
    r.region = region
    r.companion = party
    r.stage = 1
    r.closed = false
    r.patrol = { on: false, takeover: 'none', stopAfter: false, summary: null, reason: '' }
    r.patrolDone = null
    r.result = null
    r.chat = []
    r.marks = []
    this.newEncounter(r)
    this.attach(c, r)
  }

  private newEncounter(r: RoomState): Ev[] {
    const host = this.char(r.hostId)
    const region = r.region ?? 'cripta'
    const first = r.test ? !!r.testFirst : !host.regions.includes(patrolKey(region))
    r.campaign = this.store.loadCampaign(r.hostId)
    // tutorial: perdeu a primeira caça? a nova tentativa vem com esqueletos mais fracos
    const retry = host.tutorial === 'caca' && region === 'cripta' && r.result?.status === 'defeat'
    const prev = r.battle
    const carry = region === 'fundicao' && (r.stage ?? 1) > 1 && r.result?.status === 'victory'
    const allies = this.party(r)
    const desafio = r.variant === 'desafio'
    const { kind, enemies, forge } = encounterFor(region, this.rand, {
      first, level: host.level, partyLevel: Math.max(host.level, ...allies.filter((u) => u.kind === 'hero').map((u) => u.level)), sino: r.campaign.choices.sino, easy: retry, party: allies.length, stage: r.stage ?? 1, desafio,
      map: r.mapKey ? MAPS[r.mapKey] : undefined,
    })
    // Fundição: entre os encontros, cada herói recupera um terço do que perdeu (a sequência pesa)
    if (carry) for (const u of allies) {
      const was = prev.units.find((p) => p.id === u.id)
      if (was) { u.hp = Math.max(1, Math.min(u.hpMax, was.hp + Math.round((u.hpMax - was.hp) / 3) + Math.round(u.hpMax * 0.15))); u.mp = Math.min(u.mpMax, was.mp + Math.round(u.mpMax * 0.4)) }
    }
    r.seq++
    // cópia do mapa antigo (publicado durante a luta anterior) não serve mais
    if (prev.map?.includes('~') && !r.mapKey) delete MAPS[prev.map]
    r.battle = createBattle(`${r.id}#${r.seq}`, kind, allies, enemies, region)
    if (r.mapKey) r.battle.map = r.mapKey
    if (forge) r.battle.forge = forge
    if (region === 'fundicao') { r.battle.stage = desafio ? 3 : r.stage ?? 1; r.battle.stages = desafio ? 1 : REGIONS.fundicao.stages }
    r.battle.goal = this.goalFor(r, host)
    r.result = null
    r.pendingGuest = false
    if (r.patrol.on && r.patrol.summary) r.patrol.summary.incursions++
    const evs: Ev[] = [{ k: 'start', encounter: kind }]
    if (r.test) evs.push(this.say(r, 'Editor', `Teste do mapa ${MAPS[r.mapKey ?? '']?.name ?? ''}: sem XP, ouro ou itens; poções não são gastas.`, 'system'))
    const lia = r.battle.units.find((u) => u.id === 'lia')
    const heroes = r.battle.units.filter((u) => u.kind === 'hero')
    if (lia) evs.push(this.say(r, 'Lia', kind === 'intro' ? 'segura a ponte!' : this.pickLine(LIA_START[region])))
    else if (retry) evs.push(this.say(r, 'Sala', 'Nova tentativa: os esqueletos voltaram mais rachados. Ataque de longe e use a ponte.', 'system'))
    else if (heroes.length > 1) evs.push(this.say(r, 'Sala', `Incursão ${r.seq}: ${heroes.map((u) => u.name).join(', ')} em ${REGIONS[region].name}${desafio ? ' (Desafio)' : ''}.`, 'system'))
    if (region === 'fundicao') evs.push(this.say(r, 'Sala', desafio ? 'Desafio da Fundição: o Sino Partido só sente o golpe quando uma alavanca o expõe. Combinem quem puxa e quem guarda.' : r.battle.stage === 3 ? 'Encontro 3 de 3: o Sino Partido.' : `Encontro ${r.battle.stage} de 3 na Fundição.`, 'system'))
    if (r.battle.goal) evs.push({ k: 'goal', text: r.battle.goal.text })
    evs.push({ k: 'turn', u: r.battle.order[0], round: 1 })
    return evs
  }

  // objetivo do capítulo nesta região (só enquanto a pista não foi achada; a caça livre continua igual)
  private goalFor(r: RoomState, host: Character): Battle['goal'] {
    const region = r.region
    const ch = host.chapter
    if (!ch || host.tutorial || r.test || r.kind !== 'solo' && r.variant === 'desafio') return null
    if (region === 'fundicao') return ch.step === 'fundicao' && (r.stage ?? 1) === 3 ? { region, kind: 'avoid', text: REGIONS.fundicao.goal, done: false, failed: false } : null
    if (!PISTA_REGIONS.includes(region) || ch.pistas.includes(region) || ch.step === 'fim') return null
    const text = REGIONS[region].goal
    if (region === 'cripta' || region === 'bosque') return { region, kind: 'reach', text, cells: MAPS[REGIONS[region].map].goal, done: false, failed: false }
    return { region, kind: 'avoid', avoid: region === 'mina' ? 'charge' : 'eclipse', text, done: false, failed: false }
  }

  private pickLine(lines: string[]) { return lines[Math.floor(this.rand() * lines.length)] }

  private say(r: RoomState, who: string, text: string, kind: ChatMsg['kind'] = 'companion', pid?: string): Ev {
    r.chat.push({ id: ++r.msgSeq, who, text, kind, at: Date.now(), pid })
    if (r.chat.length > 60) r.chat.splice(0, r.chat.length - 60)
    return { k: 'say', who, text, kind: kind === 'player' ? 'system' : kind }
  }

  // ------------------------------------------------------------ ações do jogador
  private act(c: Conn, r: RoomState, a: Intent) {
    const b = r.battle
    if (b.status !== 'active') throw new Error('Nenhuma batalha em andamento')
    const u = current(b)
    if (!u || u.owner !== c.pid) throw new Error('Não é o seu turno')
    if (this.autoControlled(r, u)) throw new Error('A patrulha está no controle. Use “Assumir no próximo turno”.')
    if (a.type === 'telegraph' || a.type === 'charge' || a.type === 'ring' || a.type === 'ringMark' || a.type === 'tombMark' || a.type === 'prismMark' || a.type === 'bileMark' || a.type === 'frostMark' || a.type === 'sunMark' || a.type === 'call') throw new Error('Ação inválida')
    const evs = this.apply(r, u, a)
    // o jogador agiu: cancela a jogada automática pendente (ausência ou tempo do turno)
    this.clearTimer(r.id)
    this.clearIdle(r.id)
    this.after(r, evs)
  }

  private apply(r: RoomState, u: Unit, a: Intent): Ev[] {
    const b = r.battle
    if (a.type === 'move') {
      if (!inBounds(a.x, a.y)) throw new Error('Casa inválida')
      return applyMove(b, u, a.x, a.y)
    }
    if (a.type === 'cast') {
      if (!SPELLS[a.spell]) throw new Error('Habilidade desconhecida')
      const evs = applyCast(b, u, a.spell, a.x, a.y)
      // ações livres (Passo Ágil) não passam a vez
      if (SPELLS[a.spell].free) return [...evs, ...this.reactions(r, evs)]
      return [...evs, ...this.reactions(r, evs), ...advance(b)]
    }
    if (a.type === 'item') {
      if (u.kind !== 'hero' || !u.owner) throw new Error('Só heróis usam poções')
      const evs = applyItem(b, u, a.item)
      // a poção sai da mochila na hora (o resultado da batalha não precisa devolver nada)
      const ch = this.char(u.owner)
      if (!r.test && (ch.inventory[a.item] ?? 0) > 0) {
        ch.inventory[a.item]--
        if (!ch.inventory[a.item]) delete ch.inventory[a.item]
        this.store.saveCharacter(u.owner, ch)
        this.pushChar(u.owner)
      }
      return [...evs, ...advance(b)]
    }
    if (a.type === 'telegraph') {
      const evs = applyTelegraph(b, u, a.dx, a.dy)
      return [...evs, ...this.reactions(r, evs), ...advance(b)]
    }
    if (a.type === 'charge') return [...applyCharge(b, u), ...advance(b)]
    if (a.type === 'ringMark') { const evs = applyRingMark(b, u); return [...evs, ...this.reactions(r, evs), ...advance(b)] }
    if (a.type === 'tombMark') { const evs = applyTombMark(b, u, a.x, a.y); return [...evs, ...this.reactions(r, evs), ...advance(b)] }
    if (a.type === 'prismMark') { const evs = applyPrismMark(b, u, a.x, a.y); return [...evs, ...this.reactions(r, evs), ...advance(b)] }
    if (a.type === 'bileMark') { const evs = applyBileMark(b, u, a.dx, a.dy); return [...evs, ...this.reactions(r, evs), ...advance(b)] }
    if (a.type === 'frostMark') { const evs = applyFrostMark(b, u); return [...evs, ...this.reactions(r, evs), ...advance(b)] }
    if (a.type === 'sunMark') { const evs = applySunMark(b, u); return [...evs, ...this.reactions(r, evs), ...advance(b)] }
    if (a.type === 'ring') return [...applyRing(b, u), ...advance(b)]
    if (a.type === 'call') { if (!canCall(b, u)) return advance(b); return [...applyCall(b, u), ...advance(b)] }
    return advance(b)
  }

  // falas contextuais da Lia (quando ela está junto)
  private reactions(r: RoomState, evs: Ev[]): Ev[] {
    const lia = r.battle.units.find((u) => u.id === 'lia')
    if (!lia || !alive(lia)) return []
    for (const e of evs) {
      if (e.k === 'telegraph') return [this.say(r, 'Lia', e.ring ? 'a Badalada! Saiam de perto do sino!' : this.pickLine(['linha vermelha! Sai da frente!', 'ele vai investir! Saia da linha!']))]
      if (e.k !== 'cast') continue
      if (e.spell === 'tempestade' && e.hits.length >= 2) return [this.say(r, 'Lia', this.pickLine(['belo raio!', 'isso! Pegou os dois!', 'que estrondo!']))]
      if (e.spell === 'tiro_perfurante' && e.hits.length >= 2) return [this.say(r, 'Lia', 'atravessou os dois!')]
      if (e.spell === 'provocar' && e.hits.some((h) => h.taunt)) return [this.say(r, 'Lia', 'agora eles só têm olhos para você!')]
      if (e.spell === 'lanca_gelo' && e.hits.some((h) => h.frozen)) return [this.say(r, 'Lia', r.battle.units.some((x) => x.id === e.hits[0].u && x.behavior === 'charger') ? 'congelou o golem! A investida acabou.' : 'congelou! Esse não sai do lugar.')]
      if ((e.spell === 'barreira' || e.spell === 'cura') && e.hits.some((h) => h.u === 'lia')) return [this.say(r, 'Lia', e.spell === 'cura' ? 'obrigada, já estou de pé!' : 'valeu pelo escudo!')]
      if (e.hits.some((h) => h.guarded)) return [this.say(r, 'Lia', 'a sentinela está cobrindo esse arqueiro. Contorna!')]
      if (e.hits.some((h) => h.webbed && r.battle.units.find((x) => x.id === h.u)?.kind === 'hero')) return [this.say(r, 'Lia', 'você está na teia! Anda menos por dois turnos.')]
      if (e.hits.some((h) => h.u === 'lia') && lia.hp < 25 && lia.hp > 0) return [this.say(r, 'Lia', 'preciso de cobertura aqui!')]
    }
    return []
  }

  private after(r: RoomState, evs: Ev[]) {
    const end = evs.find((e): e is Extract<Ev, { k: 'end' }> => e.k === 'end') ?? checkEnd(r.battle)
    if (end) {
      if (!evs.includes(end)) evs.push(end)
      evs.push(...this.finish(r))
    }
    this.save(r)
    this.broadcast(r, evs)
    this.lastAnim.set(r.id, animMs(evs))
    this.pump(r)
  }
  private lastAnim = new Map<string, number>()

  // ------------------------------------------------------------ fim de batalha e recompensas (uma única vez)
  private finish(r: RoomState): Ev[] {
    this.clearIdle(r.id)
    const b = r.battle
    const region = r.region ?? 'cripta'
    const def = REGIONS[region]
    const evs: Ev[] = []
    const rewards: Record<string, Reward> = {}
    let story = false
    const stage = r.stage ?? 1
    const stages = region === 'fundicao' && r.variant !== 'desafio' ? def.stages ?? 1 : 1
    const finalStage = stage >= stages
    if (r.test) {
      // teste administrativo: nenhuma recompensa, nenhum progresso
      evs.push(this.say(r, 'Editor', b.status === 'victory' ? 'Teste concluído: vitória. Nada foi concedido (XP, ouro e itens ficam de fora no teste).' : 'Teste concluído: derrota.', 'system'))
      r.result = { status: b.status as 'victory' | 'defeat', rewards: {}, story: false, retreat: !!b.retreated, stage, stages }
      r.autoFight = false
      r.stage = 1
      return evs
    }
    if (b.status === 'victory') {
      const dead = b.units.filter((u) => u.team === 'enemy')
      const bonus = region === 'cripta' && r.campaign.choices.sino === 'tocar' ? 1.25 : 1
      let xp = 0, gold = 0
      for (const u of dead) {
        const e = ENEMIES[u.enemy ?? 'esqueleto']
        const scale = Math.min(1, u.hpMax / e.hp) // esqueletos rachados (heróis novos) valem menos
        // criaturas do catálogo trazem a recompensa já escalada pelo nível da arena (e pela variante elite)
        xp += u.xp !== undefined ? Math.round(u.xp * bonus) : Math.round(e.xp * scale * bonus)
        gold += u.gold !== undefined ? u.gold : Math.max(1, Math.round(e.gold * scale))
      }
      for (const hero of b.units.filter((u) => u.kind === 'hero' && u.owner)) {
        const pid = hero.owner!
        // cada jogador rola os próprios drops, das mesmas tabelas que o quadro de caças mostra
        const items: Record<string, number> = {}
        for (const u of dead)
          for (const d of ENEMIES[u.enemy ?? 'esqueleto'].drops)
            if (this.rand() < d.chance) items[d.item] = (items[d.item] ?? 0) + (d.qty ?? 1)
        const pre = this.char(pid)
        const inTutorial = !!pre.tutorial
        const rw: Reward = { name: pre.name, xp, gold, items, learned: [], regions: [], levelUps: 0, level: pre.level, first: false, recipes: [] }
        const ok = this.store.grantOnce(pid, 'enc:' + b.id, (ch) => {
          ch.bestiary ??= {}
          for (const u of dead) if (u.enemy) ch.bestiary[u.enemy] = (ch.bestiary[u.enemy] ?? 0) + 1
          rw.levelUps = addXp(ch, xp)
          ch.gold += gold
          for (const [id, q] of Object.entries(items)) ch.inventory[id] = (ch.inventory[id] ?? 0) + q
          rw.level = ch.level
        })
        if (!ok) rw.already = true
        const manual = !((r.patrol.on || r.autoFight) && pid === r.hostId)
        // primeira vitória manual na região: recompensa garantida, patrulha liberada e próxima região revelada.
        // Na Fundição, só quando o chefe (último encontro) cai.
        const classe = pre.classe
        const fcItems = firstClearItems(region, classe)
        const fcLearn = firstClearLearn(region, classe)
        const fcRecipes = def.firstClear.recipes ?? []
        const opened: RegionId[] = []
        const first = manual && finalStage && r.variant !== 'desafio' && this.store.grantOnce(pid, 'first_win:' + region, (ch) => {
          for (const [id, q] of Object.entries(fcItems)) ch.inventory[id] = (ch.inventory[id] ?? 0) + q
          for (const s of fcLearn) if (!ch.learned.includes(s)) ch.learned.push(s)
          for (const rc of fcRecipes) if (!ch.recipes!.includes(rc)) ch.recipes!.push(rc)
          ch.gold += def.firstClear.gold
          if (!ch.regions.includes(patrolKey(region))) ch.regions.push(patrolKey(region))
          for (const nx of unlocksOf(region)) if (!ch.regions.includes(nx)) { ch.regions.push(nx); opened.push(nx) }
          if (region === 'cripta' && ch.tutorial === 'caca') {
            ch.tutorial = 'odete' // próxima indicação: a banca da Odete
            ch.chapter ??= { step: 'sino', pistas: [] } // na volta, o sino da praça toca sozinho
          }
          if (region === 'fundicao' && ch.chapter) ch.chapter.step = 'fim' // o sino da vila é refundido
        })
        if (first) {
          rw.first = true
          for (const [id, q] of Object.entries(fcItems)) rw.items[id] = (rw.items[id] ?? 0) + q
          rw.learned.push(...fcLearn)
          rw.recipes!.push(...fcRecipes)
          rw.gold += def.firstClear.gold
          rw.regions.push(patrolKey(region))
          rw.regions.push(...opened) // só avisa o que de fato abriu agora
          if (region === 'fundicao') rw.chapter = 'fim'
        }
        // Desafio da Fundição: recompensa própria, uma vez por herói
        if (r.variant === 'desafio' && this.store.grantOnce(pid, 'desafio:fundicao', (ch) => {
          if (!ch.recipes!.includes('insignia_fundicao')) ch.recipes!.push('insignia_fundicao')
          ch.inventory.bronze_partido = (ch.inventory.bronze_partido ?? 0) + 1
          ch.gold += 100
        })) { rw.first = true; rw.recipes!.push('insignia_fundicao'); rw.items.bronze_partido = (rw.items.bronze_partido ?? 0) + 1; rw.gold += 100 }
        // pista do capítulo: objetivo cumprido nesta região (vale para o anfitrião; no grupo, para cada um que tem o capítulo)
        const g = b.goal
        if (g && PISTA_REGIONS.includes(region)) {
          const got = g.kind === 'reach' ? g.done : !g.failed
          rw.goal = got ? 'done' : 'failed'
          if (got) this.store.grantOnce(pid, 'pista:' + region, (ch) => {
            if (!ch.chapter || ch.chapter.pistas.includes(region)) return
            ch.chapter.pistas.push(region)
            rw.pista = region
            if (ch.chapter.step === 'pistas' && PISTA_REGIONS.every((p) => ch.chapter!.pistas.includes(p))) {
              ch.chapter.step = 'fundicao'
              if (!ch.regions.includes('fundicao')) { ch.regions.push('fundicao'); rw.regions.push('fundicao') }
              rw.chapter = 'fundicao'
            }
          })
        }
        // escolha do sino: depois de uma vitória manual na Cripta, fora do tutorial (o tutorial leva direto de volta à vila)
        if (region === 'cripta' && manual && pid === r.hostId && !r.campaign.choices.sino && !inTutorial) story = true
        rewards[pid] = rw
        this.pushChar(pid)
        if (r.patrol.on && pid === r.hostId && r.patrol.summary && ok) {
          const s = r.patrol.summary
          s.wins++; s.xp += xp; s.gold += gold; s.levelUps += rw.levelUps
          for (const [id, q] of Object.entries(items)) s.items[id] = (s.items[id] ?? 0) + q
        }
      }
      const lia = b.units.find((u) => u.id === 'lia')
      if (lia) evs.push(this.say(r, 'Lia', this.pickLine(LIA_WIN[region])))
      if (region === 'fundicao' && !finalStage) evs.push(this.say(r, 'Sala', `Encontro ${stage} de ${stages} vencido. Siga para o próximo — a vida perdida volta só em parte.`, 'system'))
    } else if (b.retreated) {
      evs.push(this.say(r, 'Sala', 'Você recuou. Nada foi perdido além das poções usadas.', 'system'))
    } else {
      evs.push(this.say(r, 'Sala', region === 'cripta' ? 'Derrota. Os mortos tomaram a ponte.' : `Derrota em ${def.name}. A vila fica a uma caminhada daqui.`, 'system'))
      if (r.patrol.on) r.patrol.stopAfter = true
      if (r.patrol.summary) r.patrol.summary.reason = 'O herói caiu em combate'
    }
    r.result = { status: b.status as 'victory' | 'defeat', rewards, story, retreat: !!b.retreated, stage, stages }
    r.autoFight = false // o semiautomático vale só para a caçada em que foi ligado
    // Fundição: a vitória segue a sequência; a derrota deixa "Tentar de novo" repetir o mesmo encontro com a vida cheia
    // (voltar à vila recomeça do primeiro)
    r.stage = b.status === 'victory' ? (finalStage ? 1 : stage + 1) : b.status === 'defeat' && region === 'fundicao' && r.variant !== 'desafio' && !b.retreated ? stage : 1
    if (r.kind === 'coop') r.ready = {}
    if (r.kind === 'coop' && r.pendingGuest) r.pendingGuest = false
    return evs
  }

  private pushChar(pid: string) {
    const ch = this.store.loadCharacter(pid)
    for (const c of this.conns) if (c.pid === pid) c.send({ t: 'char', hero: pid, character: ch })
  }

  // ------------------------------------------------------------ voltar à vila / recuar
  private leave(c: Conn, r: RoomState) {
    if (r.patrol.on) throw new Error('Use “Encerrar após esta incursão” para terminar a patrulha')
    if (r.battle.status === 'active') throw new Error('A batalha ainda está em andamento. Use “Recuar” para voltar à vila.')
    if (r.result?.story) throw new Error('Escolha o destino do sino antes de sair')
    if (r.kind === 'coop') return this.coop(c, r, 'leave', {})
    r.patrolDone = null
    r.stage = 1
    this.save(r)
    this.leaveConn(c, r)
    if (r.test) { this.dropTest(r); c.roomId = undefined; c.send({ t: 'village', at: 'gate', patrol: null }); return }
    this.toVillage(c, 'gate')
  }

  private retreat(c: Conn, r: RoomState) {
    const b = r.battle
    if (b.status !== 'active') throw new Error('Nenhuma batalha em andamento')
    if (r.hostId !== c.pid) throw new Error('Só o anfitrião decide recuar')
    if (r.patrol.on) throw new Error('Durante a patrulha use “Encerrar após esta incursão”')
    this.clearTimer(r.id)
    this.clearIdle(r.id)
    b.status = 'defeat'
    b.retreated = true
    this.after(r, [{ k: 'end', status: 'defeat' }])
  }

  private report(c: Conn) {
    const p = this.store.player(c.pid!)
    const r = this.room(c.roomId ?? p?.roomId ?? 'solo-' + c.pid)
    c.send({ t: 'report', result: r?.result ?? null, patrol: r?.patrolDone ?? null, region: r?.region ?? null, battle: r?.battle.status ?? null })
  }

  // ------------------------------------------------------------ próxima incursão / patrulha
  private next(c: Conn, r: RoomState) {
    if (r.hostId !== c.pid) throw new Error('Só o anfitrião inicia a próxima incursão')
    if (r.battle.status === 'active') throw new Error('A batalha ainda está em andamento')
    if (r.result?.story) throw new Error('Escolha o destino do sino antes de seguir')
    if (r.kind === 'coop') this.checkStart(r)
    r.patrolDone = null
    this.after(r, this.newEncounter(r))
  }

  private patrolCmd(c: Conn, r: RoomState, cmd: string) {
    if (r.kind !== 'solo') throw new Error('A patrulha é do modo solo')
    if (r.hostId !== c.pid) throw new Error('Sala de outro jogador')
    const p = r.patrol
    if (cmd === 'dismiss') { r.patrolDone = null; return this.after(r, []) }
    if (cmd === 'start') {
      if (!this.char(c.pid).regions.includes(patrolKey(r.region ?? 'cripta'))) throw new Error('Vença esta região uma vez para liberar a patrulha')
      if (r.result?.story) throw new Error('Escolha o destino do sino antes de patrulhar')
      p.on = true
      p.takeover = 'none'
      // "repetir caçadas" desligado: a patrulha luta esta incursão e volta
      p.stopAfter = !sanitizeTactics(this.char(c.pid).tactics).repeat
      p.summary = { incursions: r.battle.status === 'active' ? 1 : 0, wins: 0, xp: 0, gold: 0, items: {}, levelUps: 0, region: r.region }
      r.patrolDone = null
      const evs: Ev[] = [this.say(r, 'Patrulha', `Patrulha iniciada. ${CLASSES[this.char(c.pid).classe].patrol}`, 'patrol')]
      if (r.battle.status !== 'active') evs.push(...this.newEncounter(r))
      return this.after(r, evs)
    }
    if (cmd === 'semi') {
      if (r.battle.status !== 'active') throw new Error('Comece uma caçada para a IA lutar por você')
      if (r.result?.story) throw new Error('Escolha o destino do sino antes')
      r.autoFight = true
      p.takeover = 'none'
      return this.after(r, [this.say(r, 'Patrulha', 'Semiautomático: a IA luta esta caçada pela sua tática e para no fim.', 'patrol')])
    }
    if (!p.on && !r.autoFight) throw new Error('A patrulha não está ativa')
    if (cmd === 'takeover') {
      const cur = current(r.battle)
      p.takeover = r.battle.status === 'active' && cur?.owner === c.pid && !this.timers.has(r.id) ? 'manual' : 'pending'
      if (p.takeover === 'manual') this.clearTimer(r.id)
      return this.after(r, [this.say(r, 'Patrulha', p.takeover === 'manual' ? 'Você assumiu este turno.' : 'Você assume no próximo turno do herói.', 'patrol')])
    }
    if (cmd === 'resume') {
      p.takeover = 'none'
      return this.after(r, [this.say(r, 'Patrulha', 'Controle devolvido à patrulha.', 'patrol')])
    }
    if (cmd === 'stopAfter') {
      p.stopAfter = true
      // entre incursões não há encontro para concluir: encerra já
      if (r.battle.status !== 'active') { this.clearTimer(r.id); return this.endPatrol(r) }
      return this.after(r, [this.say(r, 'Patrulha', 'A patrulha termina ao fim desta incursão e volta à vila.', 'patrol')])
    }
    if (cmd === 'cancelStop') { p.stopAfter = false; return this.after(r, []) }
  }

  // registra o resumo (fica salvo na sala para reabrir/reconectar) e leva o herói de volta à vila
  private endPatrol(r: RoomState) {
    const s = r.patrol.summary
    r.patrol = { on: false, takeover: 'none', stopAfter: false, summary: null, reason: '' }
    r.patrolDone = s ?? { incursions: 0, wins: 0, xp: 0, gold: 0, items: {}, levelUps: 0, region: r.region }
    r.stage = 1
    this.say(r, 'Patrulha', `Patrulha encerrada: ${r.patrolDone.wins} vitórias, +${r.patrolDone.xp} XP.`, 'patrol')
    this.save(r)
    for (const c of this.connsIn(r.id)) { this.leaveConn(c, r); this.toVillage(c, 'gate', r.patrolDone) }
  }

  private autoControlled(r: RoomState, u: Unit) {
    if (!u.owner) return true
    if (r.kind === 'solo' && (r.patrol.on || r.autoFight) && r.patrol.takeover !== 'manual' && u.owner === r.hostId) return true
    return false
  }

  // agenda a próxima jogada automática (IA, patrulha, ou próxima incursão da patrulha)
  pump(r: RoomState) {
    if (this.timers.has(r.id)) return
    const delay = (ms: number) => (this.opts.delay ? this.opts.delay(ms) : ms)
    const wait = (this.lastAnim.get(r.id) ?? 0) + 320
    const b = r.battle
    // a patrulha que pediu para encerrar conclui mesmo sem ninguém olhando
    if (b.status !== 'active' && r.patrol.on && r.result && (r.patrol.stopAfter || r.result.status === 'defeat'))
      return this.schedule(r, delay(wait + 900), () => this.endPatrol(r))
    if (!this.connsIn(r.id).length) return
    if (b.status !== 'active') {
      if (r.patrol.on && r.result)
        this.schedule(r, delay(wait + 2200), () => { if (r.patrol.on && r.battle.status !== 'active') this.after(r, this.newEncounter(r)) })
      return
    }
    const u = current(b)
    if (!u) return
    if (r.patrol.on && r.patrol.takeover === 'pending' && u.owner === r.hostId) {
      r.patrol.takeover = 'manual'
      this.say(r, 'Patrulha', 'Seu turno: você está no controle.', 'patrol')
      this.save(r)
      this.broadcast(r, [])
      return
    }
    let auto = this.autoControlled(r, u)
    let extra = 0
    if (!auto && u.owner && !r.online[u.owner]) { auto = true; extra = 5000 }
    if (!auto) {
      // cooperativo: jogador presente tem um tempo por turno; depois, a jogada automática age por ele
      if (r.kind === 'coop' && this.opts.turnLimit) this.armIdle(r, u)
      return
    }
    const uid = u.id
    this.schedule(r, delay(wait + extra), () => {
      // o jogador ausente pode ter voltado durante a espera: devolve o turno a ele
      const cur = current(r.battle)
      if (!cur || cur.id !== uid) return
      if (!this.autoControlled(r, cur) && cur.owner && r.online[cur.owner]) return
      this.runAI(r)
    })
  }

  private armIdle(r: RoomState, u: Unit) {
    this.clearIdle(r.id)
    const id = r.battle.id, uid = u.id, round = r.battle.round
    this.idle.set(r.id, setTimeout(() => {
      this.idle.delete(r.id)
      const cur = current(r.battle)
      if (r.battle.id !== id || r.battle.status !== 'active' || !cur || cur.id !== uid || r.battle.round !== round) return
      this.say(r, 'Sala', `${cur.name} demorou: a jogada automática agiu neste turno.`, 'system')
      this.clearTimer(r.id)
      this.runAI(r, true)
    }, this.opts.turnLimit))
  }
  private clearIdle(id: string) {
    const t = this.idle.get(id)
    if (t) clearTimeout(t)
    this.idle.delete(id)
  }

  private schedule(r: RoomState, ms: number, fn: () => void) {
    this.timers.set(r.id, setTimeout(() => { this.timers.delete(r.id); fn() }, ms))
  }
  private clearTimer(id: string) {
    const t = this.timers.get(id)
    if (t) clearTimeout(t)
    this.timers.delete(id)
  }

  private runAI(r: RoomState, timedOut = false) {
    const b = r.battle
    if (b.status !== 'active') return
    const u = current(b)
    if (!u) return
    const evs: Ev[] = []
    const away = u.kind === 'hero' && !this.autoControlled(r, u)
    // tática: recuar com vida baixa e sem poção (só quando a IA joga pelo herói)
    const tr = u.tactics?.retreat ?? 0
    if (u.kind === 'hero' && !away && tr > 0 && u.hp < u.hpMax * tr && !(u.potions?.pocao_vida ?? 0) && r.kind === 'solo') {
      this.clearTimer(r.id)
      b.status = 'defeat'
      b.retreated = true
      if (r.patrol.summary) r.patrol.summary.reason = 'Recuou com vida baixa (tática)'
      if (r.patrol.on) r.patrol.stopAfter = true
      return this.after(r, [this.say(r, 'Patrulha', `${u.name} recuou com vida baixa, como manda a tática.`, 'patrol'), { k: 'end', status: 'defeat' }])
    }
    // depois de uma ação livre (Passo Ágil) o herói replaneja do lugar novo, no mesmo turno
    for (let k = 0; k < 3 && b.status === 'active' && current(b)?.id === u.id; k++) {
      const plan = planFor(b, u)
      if (away && !timedOut) evs.push(this.say(r, 'Sala', `${u.name} está ausente: ${plan.reason.toLowerCase()}`))
      else if (u.kind === 'hero' && !away) evs.push(this.say(r, 'Patrulha', plan.reason, 'patrol'))
      if (u.kind === 'hero') r.patrol.reason = plan.reason
      let free = false
      for (const step of plan.steps) {
        const before = current(b)?.id
        try {
          evs.push(...this.apply(r, u, step))
        } catch (e) {
          this.opts.log?.('IA: jogada inválida', u.id, step, (e as Error).message)
          evs.push(...advance(b))
          break
        }
        // move e ações livres não passam a vez: segue o plano
        if (b.status !== 'active' || current(b)?.id !== before) break
        if (step.type === 'cast' && SPELLS[step.spell].free) { free = true; continue }
        if (step.type !== 'move') break
      }
      if (!free) break
    }
    // o plano pode terminar sem passar a vez (ex.: só um salto): passa agora
    if (b.status === 'active' && current(b)?.id === u.id && (b.moved || b.acted || b.dashed)) evs.push(...advance(b))
    // reação da Lia quando um esqueleto pisa na ponte
    const mv = evs.find((e) => e.k === 'move' && e.u.startsWith('e'))
    if ((b.map ?? 'cripta') === 'cripta' && mv && mv.k === 'move' && mv.path.some(([x, y]) => x === 4 && y === 4) && b.units.some((x) => x.id === 'lia' && alive(x))) evs.push(this.say(r, 'Lia', 'estão na ponte!'))
    this.after(r, evs)
  }

  // ------------------------------------------------------------ ficha, equipamentos, loja, grimório
  private inActiveBattle(pid: string) {
    const p = this.store.player(pid)
    const r = p?.roomId ? this.room(p.roomId) : null
    return !!r && !r.closed && r.battle.status === 'active' && r.battle.units.some((u) => u.owner === pid)
  }

  private equip(c: Conn, itemId: string) {
    const it = ITEMS[itemId]
    if (!it || !it.slot) throw new Error('Item não equipável')
    if (this.inActiveBattle(c.pid!)) throw new Error('Troque de equipamento fora da batalha')
    const ch = this.char(c.pid!)
    if (!(ch.inventory[itemId] > 0)) throw new Error('Você não tem esse item')
    if (!canEquip(ch.classe, itemId)) throw new Error(`${it.name} não serve para ${CLASSES[ch.classe].name}`)
    const slot = it.slot as Slot
    const prev = ch.equipment[slot]
    ch.inventory[itemId]--
    if (!ch.inventory[itemId]) delete ch.inventory[itemId]
    if (prev) ch.inventory[prev] = (ch.inventory[prev] ?? 0) + 1
    ch.equipment[slot] = itemId
    this.store.saveCharacter(c.pid!, ch)
    this.pushChar(c.pid!)
    this.refreshIdleHero(c.pid!)
  }

  private unequip(c: Conn, slot: Slot) {
    if (!SLOTS.includes(slot)) throw new Error('Espaço inválido')
    if (this.inActiveBattle(c.pid!)) throw new Error('Troque de equipamento fora da batalha')
    const ch = this.char(c.pid!)
    const prev = ch.equipment[slot]
    if (!prev) throw new Error('Nada equipado aqui')
    ch.equipment[slot] = null
    ch.inventory[prev] = (ch.inventory[prev] ?? 0) + 1
    this.store.saveCharacter(c.pid!, ch)
    this.pushChar(c.pid!)
    this.refreshIdleHero(c.pid!)
  }

  private trade(c: Conn, op: 'buy' | 'sell', itemId: string, qtyIn: number) {
    const it = ITEMS[itemId]
    const qty = Math.floor(Number(qtyIn))
    if (!it) throw new Error('Item desconhecido')
    if (!(qty >= 1 && qty <= 20)) throw new Error('Quantidade inválida')
    if (this.inActiveBattle(c.pid!)) throw new Error('A banca fica na vila')
    const ch = this.char(c.pid!)
    if (op === 'buy') {
      if (!it.shop) throw new Error('A Odete não vende esse item')
      const cost = it.price * qty
      if (ch.gold < cost) throw new Error(`Ouro insuficiente: faltam ${cost - ch.gold}`)
      ch.gold -= cost
      ch.inventory[itemId] = (ch.inventory[itemId] ?? 0) + qty
    } else {
      // só vende o que está na mochila: o que está equipado não aparece aqui
      if ((ch.inventory[itemId] ?? 0) < qty) throw new Error('Você não tem essa quantidade na mochila')
      ch.inventory[itemId] -= qty
      if (!ch.inventory[itemId]) delete ch.inventory[itemId]
      ch.gold += sellPrice(itemId) * qty
    }
    this.store.saveCharacter(c.pid!, ch)
    this.pushChar(c.pid!)
    c.send({ t: 'trade', op, item: itemId, qty, gold: ch.gold, have: ch.inventory[itemId] ?? 0 })
  }

  private prepare(c: Conn, spells: SpellId[]) {
    const ch = this.char(c.pid!)
    const uniq = [...new Set(spells)].filter((s) => CLASSES[ch.classe].spells.includes(s))
    if (!uniq.length || uniq.length > PREPARED_SLOTS) throw new Error(`Prepare de 1 a ${PREPARED_SLOTS} habilidades`)
    if (uniq.some((s) => !ch.learned.includes(s))) throw new Error('Habilidade ainda não aprendida')
    ch.prepared = uniq
    this.store.saveCharacter(c.pid!, ch)
    this.pushChar(c.pid!)
    this.refreshIdleHero(c.pid!)
  }

  // ------------------------------------------------------------ Lia, pontos, talentos, oficina, capítulo
  private hire(c: Conn, who: string) {
    if (who !== 'lia') throw new Error('Auxiliar desconhecido')
    const ch = this.char(c.pid!)
    if (ch.tutorial) throw new Error('Termine a primeira caça antes de contratar ajuda')
    if (ch.hired!.includes('lia')) throw new Error('A Lia já está contratada')
    if (ch.gold < LIA_PRICE) throw new Error(`Ouro insuficiente: faltam ${LIA_PRICE - ch.gold}`)
    // contratação única: grantOnce garante que o ouro sai uma vez só, mesmo com dois cliques ou duas abas
    const ok = this.store.grantOnce(c.pid!, 'hire:lia', (x) => {
      if (x.gold < LIA_PRICE) throw new Error(`Ouro insuficiente: faltam ${LIA_PRICE - x.gold}`)
      x.gold -= LIA_PRICE
      x.hired = [...(x.hired ?? []), 'lia']
    })
    if (!ok) throw new Error('A Lia já está contratada')
    this.pushChar(c.pid!)
    c.send({ t: 'hired', who: 'lia' })
  }

  private inVillage(pid: string) {
    if (this.inActiveBattle(pid)) throw new Error('Pontos e talentos se distribuem na vila, fora da batalha')
  }

  // distribuição completa dos pontos (redistribuir é só mandar outra): o total vem do nível, então nunca duplica
  private setAttrs(c: Conn, attrs: Attrs) {
    this.inVillage(c.pid!)
    const ch = this.char(c.pid!)
    const next = {} as Attrs
    let sum = 0
    for (const a of ATTRS) {
      const v = Math.floor(Number(attrs?.[a] ?? 0))
      if (!(v >= 0)) throw new Error('Valor inválido')
      next[a] = v
      sum += v
    }
    if (sum > attrPointsAt(ch.level)) throw new Error(`Você tem ${attrPointsAt(ch.level)} pontos no nível ${ch.level}`)
    ch.attrs = next
    this.store.saveCharacter(c.pid!, ch)
    this.pushChar(c.pid!)
    this.refreshIdleHero(c.pid!)
  }

  private setTalents(c: Conn, list: string[]) {
    this.inVillage(c.pid!)
    const ch = this.char(c.pid!)
    const uniq = [...new Set((list ?? []).map(String))]
    const tiers = new Set<number>()
    for (const id of uniq) {
      const t = TALENT_BY_ID[id]
      if (!t || t.classe !== ch.classe) throw new Error('Talento de outra classe')
      if (t.tier > ch.level) throw new Error(`${t.name} libera no nível ${t.tier}`)
      if (tiers.has(t.tier)) throw new Error('Escolha um talento por faixa (10, 20, 30)')
      tiers.add(t.tier)
    }
    if (uniq.length > talentPointsAt(ch.level)) throw new Error(`Você tem ${talentPointsAt(ch.level)} ponto(s) de talento`)
    ch.talents = uniq
    this.store.saveCharacter(c.pid!, ch)
    this.pushChar(c.pid!)
    this.refreshIdleHero(c.pid!)
  }

  // receita: consome materiais e ouro e entrega o item numa operação só
  private craft(c: Conn, recipeId: string) {
    const rc = RECIPE_BY_ID[recipeId]
    if (!rc) throw new Error('Receita desconhecida')
    if (this.inActiveBattle(c.pid!)) throw new Error('A oficina fica na vila')
    const ch = this.char(c.pid!)
    if (!rc.known && !ch.recipes!.includes(rc.id)) throw new Error('Receita ainda não descoberta')
    for (const [id, q] of Object.entries(rc.mats)) if ((ch.inventory[id] ?? 0) < q) throw new Error(`Falta ${ITEMS[id]?.name ?? id}: ${ch.inventory[id] ?? 0}/${q}`)
    if (ch.gold < rc.gold) throw new Error(`Ouro insuficiente: faltam ${rc.gold - ch.gold}`)
    for (const [id, q] of Object.entries(rc.mats)) { ch.inventory[id] -= q; if (!ch.inventory[id]) delete ch.inventory[id] }
    ch.gold -= rc.gold
    ch.inventory[rc.result] = (ch.inventory[rc.result] ?? 0) + 1
    // primeira peça feita: a oficina avança o capítulo, se estiver esperando por isso
    this.store.saveCharacter(c.pid!, ch)
    this.pushChar(c.pid!)
    c.send({ t: 'crafted', recipe: rc.id, item: rc.result })
  }

  // conversas do capítulo: Lia reconhece a marca (sino → oficina); Ivo manda procurar a marca nas regiões (oficina → pistas)
  private chapter(c: Conn, step: 'lia' | 'ivo') {
    const ch = this.char(c.pid!)
    const cp = ch.chapter
    if (!cp || ch.tutorial) throw new Error('O capítulo começa depois da primeira caça')
    if (step === 'lia' && cp.step === 'sino') cp.step = 'oficina'
    else if (step === 'ivo' && cp.step === 'oficina') {
      cp.step = 'pistas'
      // saves antigos já trazem as pistas das regiões vencidas: com as quatro, a Fundição abre na hora
      if (PISTA_REGIONS.every((r) => cp.pistas.includes(r))) {
        cp.step = 'fundicao'
        if (!ch.regions.includes('fundicao')) ch.regions.push('fundicao')
      }
    } else return
    this.store.saveCharacter(c.pid!, ch)
    this.pushChar(c.pid!)
  }

  // fora de combate (resultado/lobby), a ficha nova já aparece no herói do tabuleiro
  private refreshIdleHero(pid: string) {
    for (const r of this.rooms.values()) {
      if (r.battle.status === 'active') continue
      const u = r.battle.units.find((x) => x.owner === pid)
      if (!u) continue
      const ch = this.char(pid)
      const s = effectiveStats(ch)
      Object.assign(u, {
        atk: s.atk, def: s.def, spells: [...ch.prepared], hpMax: s.hpMax, mpMax: s.mpMax, name: ch.name, level: ch.level, webResist: s.webResist, ringMana: s.ringMana,
        allyGuard: s.allyGuard, pot: s.pot, talents: [...(ch.talents ?? [])], sprite: spriteOf(ch.classe, ch.look),
      })
      if (r.battle.status === 'lobby') { u.hp = s.hpMax; u.mp = s.mpMax }
      this.save(r)
      this.broadcast(r, [])
    }
  }

  // tática do modo ocioso: salva no herói e vale já na batalha em andamento
  private setTactics(c: Conn, r: RoomState | null, t: Partial<Tactics>) {
    const ch = this.char(c.pid!)
    ch.tactics = sanitizeTactics(t)
    this.store.saveCharacter(c.pid!, ch)
    this.pushChar(c.pid!)
    const u = r?.battle.units.find((x) => x.owner === c.pid && x.kind === 'hero')
    if (r && u) { u.tactics = ch.tactics; this.save(r) }
  }

  private rename(c: Conn, r: RoomState | null, name: string) {
    const n = String(name ?? '').trim().replace(/\s+/g, ' ').slice(0, 16)
    if (n.length < 2) throw new Error('Nome muito curto')
    const ch = this.char(c.pid!)
    ch.name = n
    this.store.saveCharacter(c.pid!, ch)
    this.pushChar(c.pid!)
    this.refreshIdleHero(c.pid!)
    if (r) { r.names[c.pid!] = n; this.broadcast(r, []) }
  }

  // ------------------------------------------------------------ chat, marcações, história
  private chat(c: Conn, r: RoomState, text: string) {
    const t = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
    if (!t) return
    if (r.kind !== 'coop') throw new Error('O chat de grupo funciona na sala cooperativa')
    const ev = this.say(r, r.names[c.pid!] ?? 'Jogador', t, 'player', c.pid)
    this.save(r)
    this.broadcast(r, [ev])
  }

  private mark(c: Conn, r: RoomState, x: number, y: number) {
    if (!inBounds(x, y)) throw new Error('Casa inválida')
    const name = r.names[c.pid!] ?? 'Jogador'
    r.marks.push({ id: ++r.msgSeq, x, y, by: c.pid!, name, at: Date.now() })
    if (r.marks.length > 6) r.marks.shift()
    this.save(r)
    this.broadcast(r, [{ k: 'mark', x, y, name }])
  }

  private story(c: Conn, r: RoomState, choice: 'tocar' | 'silenciar') {
    if (c.pid !== r.hostId) throw new Error('A história pertence à campanha do anfitrião')
    if (choice !== 'tocar' && choice !== 'silenciar') throw new Error('Escolha inválida')
    const camp = this.store.loadCampaign(r.hostId)
    if (camp.choices.sino) throw new Error('O destino do sino já foi decidido')
    camp.choices.sino = choice
    this.store.saveCampaign(r.hostId, camp)
    r.campaign = camp
    if (r.result) r.result.story = false
    const text = choice === 'tocar' ? 'O sino tocou. Mais mortos virão à ponte, e com mais recompensa.' : 'O sino foi silenciado. A cripta fica mais calma.'
    this.after(r, [this.say(r, 'Campanha', text, 'system')])
  }

  // ------------------------------------------------------------ cooperativo (até 4 jogadores reais)
  private checkStart(r: RoomState) {
    const n = this.members(r).length
    if (n > MAX_PARTY) throw new Error(`A sala comporta até ${MAX_PARTY} heróis`)
    if (r.variant === 'desafio' && n < 2) throw new Error('O Desafio da Fundição precisa de 2 a 4 jogadores')
    const waiting = r.guests.filter((g) => !r.ready[g])
    if (waiting.length) throw new Error(`Esperando ${waiting.map((g) => r.names[g] ?? 'jogador').join(', ')} marcar Pronto`)
  }

  private coop(c: Conn, r: RoomState | null, cmd: string, msg: { code?: string; region?: RegionId; variant?: 'normal' | 'desafio'; ready?: boolean }) {
    if (!this.opts.coop) throw new Error('Cooperativo precisa do servidor (npm run dev)')
    const pid = c.pid!
    if (cmd === 'create') {
      if (r?.kind === 'coop') throw new Error('Você já está numa sala')
      if (r && r.battle.status === 'active') throw new Error('Termine a batalha antes')
      const variant = msg.variant === 'desafio' ? 'desafio' : 'normal'
      const reg = variant === 'desafio' ? 'fundicao' : msg.region && REGIONS[msg.region] ? msg.region : 'cripta'
      if (!this.char(pid).regions.includes(reg)) throw new Error(variant === 'desafio' ? 'Descubra a Fundição do Sino Partido antes' : 'Região ainda não descoberta')
      let newCode = ''
      do newCode = Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('')
      while (this.roomByCode(newCode))
      const room = this.blankRoom('coop-' + uid(), 'coop', pid, reg)
      room.code = newCode
      room.variant = variant
      room.stage = 1
      this.rooms.set(room.id, room)
      this.say(room, 'Sala', variant === 'desafio'
        ? `Desafio da Fundição, sala ${newCode}: de 2 a 4 jogadores, sem auxiliares. Envie o convite.`
        : `Sala ${newCode} criada para ${REGIONS[reg].name}. Até ${MAX_PARTY} heróis; envie o convite.`, 'system')
      this.save(room)
      this.leaveConn(c, r)
      return this.attach(c, room)
    }
    if (cmd === 'join') {
      const room = this.roomByCode(String(msg.code ?? '').toUpperCase().trim())
      if (!room || room.closed) throw new Error('Sala não encontrada')
      const joined = this.joinCoop(pid, room)
      this.leaveConn(c, r)
      return this.attach(c, joined)
    }
    if (!r) throw new Error('Você não está numa sala cooperativa')
    if (cmd === 'ready') {
      if (r.kind !== 'coop') throw new Error('Você não está numa sala cooperativa')
      r.ready[pid] = msg.ready !== false
      this.save(r)
      return this.broadcast(r, [])
    }
    if (cmd === 'start') {
      if (r.kind !== 'coop' || r.hostId !== pid) throw new Error('Só o anfitrião começa')
      if (r.battle.status === 'active') throw new Error('Já há uma batalha')
      if (r.result?.story) throw new Error('Escolha o destino do sino antes')
      if (r.variant !== 'desafio' && msg.region && REGIONS[msg.region] && this.char(pid).regions.includes(msg.region) && msg.region !== r.region) { r.region = msg.region; r.stage = 1 }
      this.checkStart(r)
      r.ready[pid] = true
      return this.after(r, this.newEncounter(r))
    }
    if (cmd === 'leave') {
      if (r.kind !== 'coop') throw new Error('Você não está numa sala cooperativa')
      const others = this.connsIn(r.id).filter((o) => o.pid !== pid)
      if (r.hostId === pid) {
        r.closed = true
        this.say(r, 'Sala', 'O anfitrião encerrou a sala.', 'system')
        this.clearTimer(r.id)
        this.clearIdle(r.id)
        this.save(r)
        for (const o of others) { o.send({ t: 'notice', msg: 'O anfitrião encerrou a sala. Voltando à vila.' }); this.leaveConn(o, r); this.toVillage(o, 'gate') }
      } else {
        r.guests = r.guests.filter((g) => g !== pid)
        delete r.ready[pid]
        delete r.online[pid]
        // fora de combate, o herói sai do tabuleiro na hora; em combate, ele segue na jogada automática até o fim
        if (r.battle.status !== 'active') this.relobby(r)
        this.say(r, 'Sala', `${r.names[pid] ?? 'Parceiro'} saiu da sala.`, 'system')
        this.save(r)
        this.broadcast(r, [])
      }
      for (const o of this.connsIn(r.id).filter((o) => o.pid === pid)) { this.leaveConn(o, r); this.toVillage(o, 'gate') }
      return
    }
  }

  private leaveConn(c: Conn, r: RoomState | null) {
    if (!r) return
    c.roomId = undefined
    r.online[c.pid!] = this.connsIn(r.id).some((o) => o.pid === c.pid)
    if (!this.connsIn(r.id).length && !(r.patrol.on && r.patrol.stopAfter)) { this.clearTimer(r.id); this.clearIdle(r.id) }
  }

  // tabuleiro de espera com todos os heróis da sala nas vagas do mapa
  private relobby(r: RoomState) {
    r.battle = createBattle(r.id + '#0', 'lobby', this.party(r), [], r.region)
    r.result = null
  }

  private joinCoop(pid: string, room: RoomState): RoomState {
    if (room.kind !== 'coop') throw new Error('Sala não encontrada')
    if (room.hostId === pid || room.guests.includes(pid)) return room // reconexão: volta para a mesma vaga
    if (this.members(room).length >= MAX_PARTY) throw new Error(`A sala já está cheia (${MAX_PARTY} jogadores)`)
    room.guests.push(pid)
    room.ready[pid] = false
    const ch = this.char(pid)
    room.names[pid] = ch.name
    if (room.battle.status !== 'active') {
      this.relobby(room)
      this.say(room, 'Sala', `${ch.name} (${CLASSES[ch.classe].name}, nível ${ch.level}) entrou com a própria ficha.`, 'system')
    } else {
      room.pendingGuest = true
      this.say(room, 'Sala', `${ch.name} entrou. Joga a partir do próximo encontro.`, 'system')
    }
    this.save(room)
    return room
  }

  // ------------------------------------------------------------ envio
  private save(r: RoomState) { if (!r.test) this.store.saveRoom(r) }

  // ------------------------------------------------------------ editor de mundo
  // toda operação confere no servidor se a conta é administradora (a interface nunca basta)
  private editor(c: Conn, r: RoomState | null, msg: Extract<ClientMsg, { t: 'editor' }>) {
    if (!this.opts.world?.isAdmin(c.accountId!)) throw new Error('Acesso restrito à administração')
    if (msg.op === 'testing') { c.testing = !!msg.on; c.send({ t: 'testing', on: c.testing }); return }
    if (msg.op === 'endTest') {
      // fim do teste de arena (a qualquer momento): a sala de teste some sem resultado nem recompensa
      if (r?.test) this.dropTest(r)
      c.roomId = undefined
      c.send({ t: 'village', at: 'gate', patrol: null })
      return
    }
    if (msg.op === 'test') {
      if (r && r.battle.status === 'active' && !r.test) throw new Error('Termine a batalha em andamento antes de testar um mapa')
      return this.startTest(c, String(msg.map ?? ''), msg.region, !!msg.first)
    }
    throw new Error('Operação desconhecida')
  }
  private dropTest(r: RoomState) {
    this.clearTimer(r.id)
    this.clearIdle(r.id)
    r.closed = true
    this.rooms.delete(r.id)
    if (r.mapKey) delete MAPS[r.mapKey]
    for (const o of this.connsIn(r.id)) o.roomId = undefined
  }
  // sala de teste com o rascunho do mapa (ou o publicado, quando ele não tem rascunho)
  private startTest(c: Conn, mapId: string, regionIn: string | undefined, first: boolean) {
    const doc = this.opts.world!.draft(mapId)
    if (!doc) throw new Error('Mapa não encontrado')
    if (doc.kind !== 'arena') throw new Error('Mapas de andar são testados no próprio editor')
    const region = (regionIn && REGIONS[regionIn as RegionId] ? regionIn : doc.useFor ?? regionOfMap(doc.id) ?? 'trilha') as RegionId
    const key = '~teste-' + c.pid
    const m = compile(doc)
    m.id = key
    MAPS[key] = m
    c.send({ t: 'testMap', key, doc })
    const id = 'teste-' + c.pid
    if (c.roomId && c.roomId !== id) this.leaveConn(c, this.room(c.roomId))
    const ch = this.char(c.pid!)
    const r = this.blankRoom(id, 'solo', c.pid!, region, ch.hired?.includes('lia') && !ch.tutorial ? 'lia' : 'solo')
    r.test = true
    r.mapKey = key
    r.testFirst = first
    this.rooms.set(id, r)
    r.battle.units = this.party(r)
    this.newEncounter(r)
    this.attach(c, r)
  }

  // mapa publicado no editor enquanto alguém luta nele: essas lutas terminam no mapa antigo (cópia com chave própria);
  // a próxima luta já usa o novo
  pinMap(id: string) {
    const old = MAPS[id]
    if (!old) return 0
    let n = 0
    for (const r of this.rooms.values()) {
      if (r.test || r.closed || r.battle.status !== 'active' || r.battle.map !== id) continue
      const key = `${id}~${r.id}`
      const doc = old.doc ?? migrate(old)
      const m = compile(doc)
      m.id = key
      MAPS[key] = m
      r.battle.map = key
      this.save(r)
      for (const c of this.connsIn(r.id)) c.send({ t: 'mapKey', key, doc })
      this.broadcast(r, [])
      n++
    }
    return n
  }

  broadcast(r: RoomState, events: Ev[]) {
    for (const c of this.connsIn(r.id)) c.send({ t: 'room', room: r, events, you: c.pid })
  }

  // usado pelos testes
  debugRoomOf(pid: string) { for (const r of this.rooms.values()) if (this.members(r).includes(pid)) if (!r.closed) return r; return null }
}

export function reachPath(b: Battle, u: Unit, x: number, y: number) {
  return pathTo(reachable(b, u), x, y)
}
export type { XY }
export { key }
