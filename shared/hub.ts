// Salas de jogo autoritativas: heróis por conta, vila (loja e equipamento), caças por região, patrulha
// e cooperativo. Roda no servidor (SQLite) e, sem servidor, dentro do navegador (prévia offline, só solo).
import {
  SPELLS, ITEMS, PREPARED_SLOTS, CLASSES, LOOKS, REGIONS, ENEMIES, SLOTS, addXp, demoCharacter, newCharacter, effectiveStats,
  normalizeCharacter, patrolKey, sellPrice, type Character, type SpellId, type Slot, type RegionId, type Classe, type Look, type Tutorial,
} from './data.ts'
import { inBounds } from './layout.ts'
import { MAPS } from './maps.ts'
import {
  type Battle, type Ev, type Unit, applyCast, applyMove, applyItem, applyTelegraph, applyCharge, advance, alive, animMs, checkEnd,
  createBattle, current, encounterFor, heroUnit, liaUnit, reachable, pathTo, key,
} from './rules.ts'
import { planFor, type Intent } from './ai.ts'

export interface Account { id: string; token: string }
export interface Player { id: string; accountId: string; roomId: string | null }
export interface Campaign { choices: Record<string, string> }
export interface ChatMsg { id: number; who: string; text: string; kind: 'player' | 'companion' | 'patrol' | 'system'; at: number; pid?: string }
export interface Mark { id: number; x: number; y: number; by: string; name: string; at: number }
export interface Reward { name: string; xp: number; gold: number; items: Record<string, number>; learned: SpellId[]; regions: string[]; levelUps: number; level: number; first: boolean; already?: boolean }
export interface PatrolSummary { incursions: number; wins: number; xp: number; gold: number; items: Record<string, number>; levelUps: number; reason?: string; region?: RegionId }
export interface RoomState {
  id: string
  code: string | null
  kind: 'solo' | 'coop'
  hostId: string
  guestId: string | null
  closed: boolean
  region: RegionId
  names: Record<string, string>
  online: Record<string, boolean>
  battle: Battle
  seq: number
  result: { status: 'victory' | 'defeat'; rewards: Record<string, Reward>; story: boolean; retreat?: boolean } | null
  patrol: { on: boolean; takeover: 'none' | 'pending' | 'manual'; stopAfter: boolean; summary: PatrolSummary | null; reason: string }
  patrolDone: PatrolSummary | null
  chat: ChatMsg[]
  marks: Mark[]
  msgSeq: number
  campaign: Campaign
  pendingGuest: boolean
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

export interface Conn { send(msg: unknown): void; pid?: string; roomId?: string; accountId?: string; invite?: string }

export type ClientMsg =
  | { t: 'hello'; token?: string; room?: string }
  | { t: 'select'; hero: string; room?: string }
  | { t: 'create'; name: string; classe: Classe; look: Look }
  | { t: 'switch' }
  | { t: 'hunt'; region: RegionId }
  | { t: 'leave' }
  | { t: 'retreat' }
  | { t: 'act'; a: Intent }
  | { t: 'next' }
  | { t: 'patrol'; cmd: 'start' | 'takeover' | 'resume' | 'stopAfter' | 'cancelStop' | 'dismiss' }
  | { t: 'equip'; item: string }
  | { t: 'unequip'; slot: Slot }
  | { t: 'buy'; item: string; qty: number }
  | { t: 'sell'; item: string; qty: number }
  | { t: 'prepare'; spells: SpellId[] }
  | { t: 'chat'; text: string }
  | { t: 'mark'; x: number; y: number }
  | { t: 'coop'; cmd: 'create' | 'join' | 'leave' | 'start'; code?: string; region?: RegionId }
  | { t: 'story'; choice: 'tocar' | 'silenciar' }
  | { t: 'rename'; name: string }
  | { t: 'report' }
  | { t: 'tutorial'; step: 'caca' | 'fim' | 'skip' }

export interface HubOptions { coop: boolean; rand?: () => number; delay?: (ms: number) => number; log?: (...a: unknown[]) => void }

const uid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36))
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const MAX_HEROES = 6

const LIA_START: Record<RegionId, string[]> = {
  cripta: ['eles voltaram. Fico na ponte!', 'mais ossos… segura a ponte!', 'eu seguro a ponte, você cuida dos raios.'],
  bosque: ['cuidado com as teias. Eu fico do seu lado.', 'os lobos vão tentar te cercar pelos dois lados do tronco!', 'o Breu está quieto demais…'],
  mina: ['se o golem marcar uma linha, sai dela!', 'os morcegos passam por cima dos vagonetes. Atenção!', 'cheiro de escória… ele está perto.'],
  ruinas: ['os pilares cortam a mira, deles e a sua.', 'a sentinela protege o arqueiro: contorna pelo outro lado!', 'a Vigília nunca dorme.'],
}
const LIA_WIN: Record<RegionId, string[]> = {
  cripta: ['a cripta é nossa.', 'ufa. Bom trabalho!', 'o sino ficou quieto… por enquanto.'],
  bosque: ['saímos da teia. Bom trabalho!', 'o Breu ficou para trás.', 'nenhum lobo de pé.'],
  mina: ['a mina esfriou.', 'aquele golem não levanta mais.', 'bom trabalho. Vamos sair antes do próximo desmoronamento.'],
  ruinas: ['a Vigília terminou.', 'pilares e paciência. Funcionou!', 'acabou. Que silêncio…'],
}

export class Hub {
  store: Store
  opts: HubOptions
  rooms = new Map<string, RoomState>()
  conns = new Set<Conn>()
  timers = new Map<string, ReturnType<typeof setTimeout>>()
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
    if (!this.connsIn(r.id).length) this.clearTimer(r.id)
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
      switch (msg.t) {
        case 'hunt': return this.hunt(c, msg.region)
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
        case 'coop': return this.coop(c, r, msg.cmd, msg.code, msg.region)
        case 'story': return this.story(c, need(), msg.choice)
        case 'rename': return this.rename(c, r, msg.name)
        case 'report': return this.report(c)
        case 'tutorial': return this.tutorial(c, msg.step)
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
    c.send({ t: 'welcome', token: a.token, heroes: this.heroCards(a.id), coop: this.opts.coop, classes: Object.keys(CLASSES), invite: c.invite ?? null })
  }

  private heroCards(accountId: string): HeroCard[] {
    return this.store.heroesOf(accountId).map((p) => {
      const ch = this.char(p.id)
      const r = this.activeRoomOf(p)
      return { id: p.id, name: ch.name, classe: ch.classe, look: ch.look, level: ch.level, gold: ch.gold, tutorial: ch.tutorial ?? null, battle: r ? { region: r.region ?? 'cripta', patrol: r.patrol.on } : null }
    })
  }

  // sala com batalha em andamento (ou patrulha) desse herói: é o que vira "Retomar batalha"
  private activeRoomOf(p: Player): RoomState | null {
    if (!p.roomId) return null
    const r = this.room(p.roomId)
    if (!r || r.closed || (r.hostId !== p.id && r.guestId !== p.id)) return null
    if (r.battle.status === 'active' || r.patrol.on || r.result?.story) return r
    if (r.kind === 'coop' && r.battle.status === 'lobby') return r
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
      else return this.attach(c, this.joinCoop(p.id, byCode))
    }
    const active = this.activeRoomOf(p)
    if (active) return this.attach(c, active)
    this.toVillage(c, 'spawn')
  }

  private createHero(c: Conn, msg: { name: string; classe: Classe; look: Look }) {
    const name = String(msg.name ?? '').trim().replace(/\s+/g, ' ').slice(0, 16)
    if (name.length < 2) throw new Error('Nome muito curto')
    if (!CLASSES[msg.classe]) throw new Error('Classe sem combate implementado')
    if (this.store.heroesOf(c.accountId!).length >= MAX_HEROES) throw new Error(`Limite de ${MAX_HEROES} personagens`)
    const p = this.store.createHero(c.accountId!, newCharacter(name, msg.classe, LOOKS[msg.look] ? msg.look : 'violeta', 1))
    c.send({ t: 'heroes', heroes: this.heroCards(c.accountId!), created: p.id })
    // “Começar aventura”: o herói novo já entra na praça, ao lado da Lia
    this.select(c, p.id)
  }

  // etapas do tutorial: só avançam para a frente; a vitória na Cripta (portão → caça → Odete) é marcada em finish()
  private tutorial(c: Conn, step: 'caca' | 'fim' | 'skip') {
    if (!c.pid) throw new Error('Escolha um personagem')
    const ch = this.char(c.pid)
    const now = ch.tutorial ?? null
    let next: Character['tutorial'] = now
    if (step === 'skip') next = null
    else if (step === 'caca' && now === 'portao') next = 'caca'
    else if (step === 'fim' && now === 'odete') next = null
    if (next === now) return
    ch.tutorial = next
    this.store.saveCharacter(c.pid, ch)
    this.pushChar(c.pid)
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
    this.store.setRoom(c.pid!, r.id)
    r.online[c.pid!] = true
    const ch = this.store.loadCharacter(c.pid!)
    if (ch) r.names[c.pid!] = ch.name
    this.save(r)
    this.broadcast(r, [])
    this.pump(r)
  }

  private connsIn(roomId: string) { return [...this.conns].filter((c) => c.roomId === roomId) }

  private room(id: string): RoomState | null {
    let r = this.rooms.get(id) ?? null
    if (!r) {
      r = this.store.loadRoom(id)
      if (r) {
        r.online = {}
        r.region ??= 'cripta' // salas salvas antes das regiões
        r.battle.map ??= 'cripta'
        r.battle.region ??= 'cripta'
        this.rooms.set(id, r)
      }
    }
    return r
  }
  private roomByCode(code: string): RoomState | null {
    for (const r of this.rooms.values()) if (r.code === code) return r
    const r = this.store.roomByCode(code)
    if (r) { r.online = {}; r.region ??= 'cripta'; this.rooms.set(r.id, r) }
    return r
  }

  private blankRoom(id: string, kind: 'solo' | 'coop', hostId: string, region: RegionId): RoomState {
    const ch = this.char(hostId)
    const m = MAPS[REGIONS[region].map]
    return {
      id, code: null, kind, hostId, guestId: null, closed: false, region, names: { [hostId]: ch.name }, online: {},
      battle: createBattle(id + '#0', 'lobby', [heroUnit(hostId, ch, m.hero[0], m.hero[1]), liaUnit(m.ally[0], m.ally[1])], [], region),
      seq: 0, result: null, patrol: { on: false, takeover: 'none', stopAfter: false, summary: null, reason: '' }, patrolDone: null,
      chat: [], marks: [], msgSeq: 0, campaign: this.store.loadCampaign(hostId), pendingGuest: false,
    }
  }

  // personagem com os saves antigos normalizados (espaços novos, vitória da versão anterior revelando o Bosque)
  private char(pid: string): Character {
    let ch = this.store.loadCharacter(pid)
    if (!ch) { ch = demoCharacter(); this.store.saveCharacter(pid, ch) }
    if (normalizeCharacter(ch)) this.store.saveCharacter(pid, ch)
    return ch
  }

  // ------------------------------------------------------------ caçar
  private hunt(c: Conn, region: RegionId) {
    const def = REGIONS[region]
    if (!def) throw new Error('Região desconhecida')
    const ch = this.char(c.pid!)
    if (!ch.regions.includes(region)) throw new Error('Região ainda não descoberta')
    if (ch.tutorial === 'portao') { ch.tutorial = 'caca'; this.store.saveCharacter(c.pid!, ch); this.pushChar(c.pid!) }
    const id = 'solo-' + c.pid
    let r = this.room(id)
    if (r && r.battle.status === 'active') return this.attach(c, r) // retoma
    if (!r) { r = this.blankRoom(id, 'solo', c.pid!, region); this.rooms.set(id, r) }
    if (c.roomId && c.roomId !== id) this.leaveConn(c, this.room(c.roomId))
    r.region = region
    r.closed = false
    r.patrol = { on: false, takeover: 'none', stopAfter: false, summary: null, reason: '' }
    r.patrolDone = null
    r.chat = []
    r.marks = []
    this.newEncounter(r)
    this.attach(c, r)
  }

  private newEncounter(r: RoomState): Ev[] {
    const host = this.char(r.hostId)
    const region = r.region ?? 'cripta'
    const m = MAPS[REGIONS[region].map]
    const first = !host.regions.includes(patrolKey(region))
    r.campaign = this.store.loadCampaign(r.hostId)
    // tutorial: perdeu a primeira caça? a nova tentativa vem com esqueletos mais fracos e a Lia orientando
    const retry = host.tutorial === 'caca' && region === 'cripta' && r.result?.status === 'defeat'
    const { kind, enemies } = encounterFor(region, this.rand, { first, level: host.level, sino: r.campaign.choices.sino, easy: retry })
    const allies: Unit[] = [heroUnit(r.hostId, host, m.hero[0], m.hero[1])]
    if (r.kind === 'coop' && r.guestId) allies.push(heroUnit(r.guestId, this.char(r.guestId), m.ally[0], m.ally[1]))
    else allies.push(liaUnit(m.ally[0], m.ally[1]))
    r.seq++
    r.battle = createBattle(`${r.id}#${r.seq}`, kind, allies, enemies, region)
    r.result = null
    r.pendingGuest = false
    if (r.patrol.on && r.patrol.summary) r.patrol.summary.incursions++
    const evs: Ev[] = [{ k: 'start', encounter: kind }]
    const lia = r.battle.units.find((u) => u.id === 'lia')
    if (lia && retry) evs.push(this.say(r, 'Lia', 'de novo! Eles voltaram mais rachados. Eu seguro a ponte; você ataca de longe, atrás de mim.'))
    else if (lia && host.tutorial === 'caca' && region === 'cripta') evs.push(this.say(r, 'Lia', `fico na ponte, ${host.name}. Você acerta os esqueletos de longe!`))
    else if (lia) evs.push(this.say(r, 'Lia', kind === 'intro' ? 'segura a ponte!' : this.pickLine(LIA_START[region])))
    else evs.push(this.say(r, 'Sala', `Incursão ${r.seq}: ${r.battle.units.filter((u) => u.kind === 'hero').map((u) => u.name).join(' e ')} em ${REGIONS[region].name}.`, 'system'))
    evs.push({ k: 'turn', u: r.battle.order[0], round: 1 })
    return evs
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
    if (a.type === 'telegraph' || a.type === 'charge') throw new Error('Ação inválida')
    const evs = this.apply(r, u, a)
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
      return [...evs, ...this.reactions(r, evs), ...advance(b)]
    }
    if (a.type === 'item') {
      if (u.kind !== 'hero' || !u.owner) throw new Error('Só heróis usam poções')
      const evs = applyItem(b, u, a.item)
      // a poção sai da mochila na hora (o resultado da batalha não precisa devolver nada)
      const ch = this.char(u.owner)
      if ((ch.inventory[a.item] ?? 0) > 0) {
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
    if (a.type === 'charge') {
      const evs = applyCharge(b, u)
      return [...evs, ...advance(b)]
    }
    return advance(b)
  }

  // falas contextuais da Lia
  private reactions(r: RoomState, evs: Ev[]): Ev[] {
    const lia = r.battle.units.find((u) => u.id === 'lia')
    if (!lia || !alive(lia)) return []
    for (const e of evs) {
      if (e.k === 'telegraph') return [this.say(r, 'Lia', this.pickLine(['linha vermelha! Sai da frente!', 'ele vai investir! Saia da linha!']))]
      if (e.k !== 'cast') continue
      if (e.spell === 'tempestade' && e.hits.length >= 2) return [this.say(r, 'Lia', this.pickLine(['belo raio!', 'isso! Pegou os dois!', 'que estrondo!']))]
      if (e.spell === 'lanca_gelo' && e.hits.some((h) => h.frozen)) return [this.say(r, 'Lia', r.battle.units.some((x) => x.id === e.hits[0].u && x.behavior === 'charger') ? 'congelou o golem! A investida acabou.' : 'congelou! Esse não sai do lugar.')]
      if (e.spell === 'barreira' && e.hits.some((h) => h.u === 'lia')) return [this.say(r, 'Lia', 'valeu pelo escudo!')]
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
    const b = r.battle
    const region = r.region ?? 'cripta'
    const def = REGIONS[region]
    const evs: Ev[] = []
    const rewards: Record<string, Reward> = {}
    let story = false
    if (b.status === 'victory') {
      const dead = b.units.filter((u) => u.team === 'enemy')
      const bonus = region === 'cripta' && r.campaign.choices.sino === 'tocar' ? 1.25 : 1
      let xp = 0, gold = 0
      for (const u of dead) {
        const e = ENEMIES[u.enemy ?? 'esqueleto']
        const scale = Math.min(1, u.hpMax / e.hp) // esqueletos rachados (heróis novos) valem menos
        xp += Math.round(e.xp * scale * bonus)
        gold += Math.max(1, Math.round(e.gold * scale))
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
        const rw: Reward = { name: pre.name, xp, gold, items, learned: [], regions: [], levelUps: 0, level: pre.level, first: false }
        const ok = this.store.grantOnce(pid, 'enc:' + b.id, (ch) => {
          rw.levelUps = addXp(ch, xp)
          ch.gold += gold
          for (const [id, q] of Object.entries(items)) ch.inventory[id] = (ch.inventory[id] ?? 0) + q
          rw.level = ch.level
        })
        if (!ok) rw.already = true
        // primeira vitória manual na região: recompensa garantida, patrulha liberada e próxima região revelada
        const manual = !(r.patrol.on && pid === r.hostId)
        const first = manual && this.store.grantOnce(pid, 'first_win:' + region, (ch) => {
          for (const [id, q] of Object.entries(def.firstClear.items)) ch.inventory[id] = (ch.inventory[id] ?? 0) + q
          for (const s of def.firstClear.learn) if (!ch.learned.includes(s)) ch.learned.push(s)
          ch.gold += def.firstClear.gold
          if (!ch.regions.includes(patrolKey(region))) ch.regions.push(patrolKey(region))
          if (def.next && !ch.regions.includes(def.next)) ch.regions.push(def.next)
          if (region === 'cripta' && ch.tutorial === 'caca') ch.tutorial = 'odete' // próxima indicação: a banca da Odete
        })
        if (first) {
          rw.first = true
          for (const [id, q] of Object.entries(def.firstClear.items)) rw.items[id] = (rw.items[id] ?? 0) + q
          rw.learned.push(...def.firstClear.learn)
          rw.gold += def.firstClear.gold
          rw.regions.push(patrolKey(region))
          if (def.next) rw.regions.push(def.next)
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
    } else if (b.retreated) {
      evs.push(this.say(r, 'Sala', 'Você recuou. Nada foi perdido além das poções usadas.', 'system'))
    } else {
      evs.push(this.say(r, 'Sala', region === 'cripta' ? 'Derrota. Os mortos tomaram a ponte.' : `Derrota em ${def.name}. A vila fica a uma caminhada daqui.`, 'system'))
      if (r.patrol.on) r.patrol.stopAfter = true
      if (r.patrol.summary) r.patrol.summary.reason = 'O herói caiu em combate'
    }
    r.result = { status: b.status as 'victory' | 'defeat', rewards, story, retreat: !!b.retreated }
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
    if (r.kind === 'coop') return this.coop(c, r, 'leave')
    r.patrolDone = null
    this.save(r)
    this.leaveConn(c, r)
    this.toVillage(c, 'gate')
  }

  private retreat(c: Conn, r: RoomState) {
    const b = r.battle
    if (b.status !== 'active') throw new Error('Nenhuma batalha em andamento')
    if (r.hostId !== c.pid) throw new Error('Só o anfitrião decide recuar')
    if (r.patrol.on) throw new Error('Durante a patrulha use “Encerrar após esta incursão”')
    this.clearTimer(r.id)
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
      p.stopAfter = false
      p.summary = { incursions: r.battle.status === 'active' ? 1 : 0, wins: 0, xp: 0, gold: 0, items: {}, levelUps: 0, region: r.region }
      r.patrolDone = null
      const evs: Ev[] = [this.say(r, 'Patrulha', 'Patrulha iniciada. O herói decide sozinho; você pode assumir quando quiser.', 'patrol')]
      if (r.battle.status !== 'active') evs.push(...this.newEncounter(r))
      return this.after(r, evs)
    }
    if (!p.on) throw new Error('A patrulha não está ativa')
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
    this.say(r, 'Patrulha', `Patrulha encerrada: ${r.patrolDone.wins} vitórias, +${r.patrolDone.xp} XP.`, 'patrol')
    this.save(r)
    for (const c of this.connsIn(r.id)) { this.leaveConn(c, r); this.toVillage(c, 'gate', r.patrolDone) }
  }

  private autoControlled(r: RoomState, u: Unit) {
    if (!u.owner) return true
    if (r.kind === 'solo' && r.patrol.on && r.patrol.takeover !== 'manual' && u.owner === r.hostId) return true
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
    if (!auto) return
    const uid = u.id
    this.schedule(r, delay(wait + extra), () => {
      // o jogador ausente pode ter voltado durante a espera: devolve o turno a ele
      const cur = current(r.battle)
      if (!cur || cur.id !== uid) return
      if (!this.autoControlled(r, cur) && cur.owner && r.online[cur.owner]) return
      this.runAI(r)
    })
  }

  private schedule(r: RoomState, ms: number, fn: () => void) {
    this.timers.set(r.id, setTimeout(() => { this.timers.delete(r.id); fn() }, ms))
  }
  private clearTimer(id: string) {
    const t = this.timers.get(id)
    if (t) clearTimeout(t)
    this.timers.delete(id)
  }

  private runAI(r: RoomState) {
    const b = r.battle
    if (b.status !== 'active') return
    const u = current(b)
    if (!u) return
    const plan = planFor(b, u)
    const evs: Ev[] = []
    const away = u.kind === 'hero' && !this.autoControlled(r, u)
    if (away) evs.push(this.say(r, 'Sala', `${u.name} está ausente: ${plan.reason.toLowerCase()}`))
    else if (u.kind === 'hero') evs.push(this.say(r, 'Patrulha', plan.reason, 'patrol'))
    r.patrol.reason = u.kind === 'hero' ? plan.reason : r.patrol.reason
    for (const step of plan.steps) {
      try {
        evs.push(...this.apply(r, u, step))
      } catch (e) {
        this.opts.log?.('IA: jogada inválida', u.id, step, (e as Error).message)
        evs.push(...advance(b))
      }
      if (step.type !== 'move' || b.status !== 'active') break
    }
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
    if (!uniq.length || uniq.length > PREPARED_SLOTS) throw new Error(`Prepare de 1 a ${PREPARED_SLOTS} magias`)
    if (uniq.some((s) => !ch.learned.includes(s))) throw new Error('Magia ainda não aprendida')
    ch.prepared = uniq
    this.store.saveCharacter(c.pid!, ch)
    this.pushChar(c.pid!)
    this.refreshIdleHero(c.pid!)
  }

  // fora de combate (resultado/lobby), a ficha nova já aparece no herói do tabuleiro
  private refreshIdleHero(pid: string) {
    for (const r of this.rooms.values()) {
      if (r.battle.status === 'active') continue
      const u = r.battle.units.find((x) => x.owner === pid)
      if (!u) continue
      const ch = this.char(pid)
      const s = effectiveStats(ch)
      Object.assign(u, { atk: s.atk, def: s.def, spells: [...ch.prepared], hpMax: s.hpMax, mpMax: s.mpMax, name: ch.name, level: ch.level, webResist: s.webResist, ringMana: s.ringMana })
      this.save(r)
      this.broadcast(r, [])
    }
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

  // ------------------------------------------------------------ cooperativo
  private coop(c: Conn, r: RoomState | null, cmd: string, code?: string, region?: RegionId) {
    if (!this.opts.coop) throw new Error('Cooperativo precisa do servidor (npm run dev)')
    const pid = c.pid!
    if (cmd === 'create') {
      if (r?.kind === 'coop') throw new Error('Você já está numa sala')
      if (r && r.battle.status === 'active') throw new Error('Termine a batalha antes')
      const reg = region && REGIONS[region] ? region : 'cripta'
      if (!this.char(pid).regions.includes(reg)) throw new Error('Região ainda não descoberta')
      let newCode = ''
      do newCode = Array.from({ length: 6 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('')
      while (this.roomByCode(newCode))
      const room = this.blankRoom('coop-' + uid(), 'coop', pid, reg)
      room.code = newCode
      this.rooms.set(room.id, room)
      this.say(room, 'Sala', `Sala ${newCode} criada para ${REGIONS[reg].name}. Envie o convite; quem entrar ocupa a vaga da Lia.`, 'system')
      this.save(room)
      this.leaveConn(c, r)
      return this.attach(c, room)
    }
    if (cmd === 'join') {
      const room = this.roomByCode(String(code ?? '').toUpperCase().trim())
      if (!room || room.closed) throw new Error('Sala não encontrada')
      const joined = this.joinCoop(pid, room)
      this.leaveConn(c, r)
      return this.attach(c, joined)
    }
    if (!r) throw new Error('Você não está numa sala cooperativa')
    if (cmd === 'start') {
      if (r.kind !== 'coop' || r.hostId !== pid) throw new Error('Só o anfitrião começa')
      if (r.battle.status === 'active') throw new Error('Já há uma batalha')
      if (r.result?.story) throw new Error('Escolha o destino do sino antes')
      if (region && REGIONS[region] && this.char(pid).regions.includes(region)) r.region = region
      return this.after(r, this.newEncounter(r))
    }
    if (cmd === 'leave') {
      if (r.kind !== 'coop') throw new Error('Você não está numa sala cooperativa')
      const others = this.connsIn(r.id).filter((o) => o.pid !== pid)
      if (r.hostId === pid) {
        r.closed = true
        this.say(r, 'Sala', 'O anfitrião encerrou a sala.', 'system')
        this.clearTimer(r.id)
        this.save(r)
        for (const o of others) { o.send({ t: 'notice', msg: 'O anfitrião encerrou a sala. Voltando à vila.' }); this.leaveConn(o, r); this.toVillage(o, 'gate') }
      } else {
        r.guestId = null
        delete r.online[pid]
        this.say(r, 'Sala', `${r.names[pid] ?? 'Parceiro'} saiu. A Lia volta no próximo encontro.`, 'system')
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
    if (!this.connsIn(r.id).length && !(r.patrol.on && r.patrol.stopAfter)) this.clearTimer(r.id)
  }

  private joinCoop(pid: string, room: RoomState): RoomState {
    if (room.hostId === pid) return room
    if (room.guestId && room.guestId !== pid) throw new Error('A sala já tem dois jogadores')
    if (room.guestId === pid) return room
    room.guestId = pid
    const ch = this.char(pid)
    room.names[pid] = ch.name
    const m = MAPS[REGIONS[room.region ?? 'cripta'].map]
    if (room.battle.status === 'lobby' || (room.battle.status !== 'active' && !room.result)) {
      room.battle = createBattle(room.id + '#0', 'lobby', [heroUnit(room.hostId, this.char(room.hostId), m.hero[0], m.hero[1]), heroUnit(pid, ch, m.ally[0], m.ally[1])], [], room.region)
      this.say(room, 'Sala', `${ch.name} entrou com a própria ficha e ocupa a vaga da Lia.`, 'system')
    } else {
      room.pendingGuest = true
      this.say(room, 'Sala', `${ch.name} entrou. Ocupa a vaga da Lia a partir do próximo encontro.`, 'system')
    }
    this.save(room)
    return room
  }

  // ------------------------------------------------------------ envio
  private save(r: RoomState) { this.store.saveRoom(r) }

  broadcast(r: RoomState, events: Ev[]) {
    for (const c of this.connsIn(r.id)) c.send({ t: 'room', room: r, events, you: c.pid })
  }

  // usado pelos testes
  debugRoomOf(pid: string) { for (const r of this.rooms.values()) if (r.hostId === pid || r.guestId === pid) if (!r.closed) return r; return null }
}

export function reachPath(b: Battle, u: Unit, x: number, y: number) {
  return pathTo(reachable(b, u), x, y)
}
export { key }
